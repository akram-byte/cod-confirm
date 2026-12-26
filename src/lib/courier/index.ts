import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db";
import { getWilaya } from "@/lib/algeria";
import { moveOrders } from "@/lib/delivery";
import { demoCourier } from "./demo";
import { yalidineCourier } from "./yalidine";
import { zrexpressCourier } from "./zrexpress";
import { ecotrackCourier } from "./ecotrack";
import { noestCourier } from "./noest";
import { connectedCouriers, courierConfig, type CourierConfig } from "./config";
import { ECOTRACK_COMPANIES } from "./fields";
import { isFailedAttempt, type Courier, type Desk, type ParcelInput } from "./types";
import { notifyFailedAttempts } from "@/lib/telegram";

export type { CourierCheck, Desk } from "./types";

/** Builds the courier for a config (Settings, or the server env for older installs). */
export function courierFor(cfg: CourierConfig): Courier {
  switch (cfg.name) {
    case "yalidine":
      return yalidineCourier(cfg);
    case "guepex":
      return yalidineCourier(cfg, "guepex");
    case "zrexpress":
      return zrexpressCourier(cfg);
    case "ecotrack":
      return ecotrackCourier(cfg);
    case "noest":
      return noestCourier(cfg);
    case "demo":
      return demoCourier(cfg);
    default: {
      // DHD, Anderson…: EcoTrack with the address already known.
      const { label, url } = ECOTRACK_COMPANIES[cfg.name];
      return { ...ecotrackCourier({ ...cfg, keys: { ...cfg.keys, name: label, url } }), name: cfg.name };
    }
  }
}

/** The courier that takes the new parcels, or null when the seller exports Excel by hand. */
export async function getCourier(): Promise<Courier | null> {
  const cfg = await courierConfig();
  return cfg ? courierFor(cfg) : null;
}

/** A courier's label PDF for one of our parcels, read with the keys of the courier that has it. Null when there is none. */
export async function courierLabel(tracking: string): Promise<Uint8Array | null> {
  const order = await db.order.findFirst({ where: { trackingNumber: tracking, courier: { not: null } }, select: { courier: true } });
  const cfg = order && (await connectedCouriers()).find((c) => c.name === order.courier);
  return (cfg && (await courierFor(cfg).getLabel?.(tracking))) ?? null;
}

export type SendResult = {
  sent: number;
  failed: { number: number; reason: "needDesk" | "alreadySent" | "notConfirmed" | "courier"; message?: string }[];
};

/** Creates parcels for confirmed orders and moves them to SHIPPED with their tracking number. */
export async function sendToCourier(ids: string[]): Promise<SendResult> {
  const courier = await getCourier();
  if (!courier) throw new Error("No courier configured");
  const orders = await db.order.findMany({
    where: { id: { in: ids } },
    include: { items: { select: { productName: true, quantity: true } } },
    orderBy: { number: "asc" },
  });

  const result: SendResult = { sent: 0, failed: [] };
  const inputs: ParcelInput[] = [];
  for (const o of orders) {
    if (o.status !== "CONFIRMED") result.failed.push({ number: o.number, reason: "notConfirmed" });
    else if (o.courier) result.failed.push({ number: o.number, reason: "alreadySent" });
    else if (o.deliveryType === "DESK" && o.stopDeskId === null) result.failed.push({ number: o.number, reason: "needDesk" });
    else {
      const [first, ...rest] = o.customerName.trim().split(/\s+/);
      const w = getWilaya(o.wilayaCode);
      const commune = w?.communes.find((c) => c.id === o.communeId);
      inputs.push({
        orderId: o.id,
        firstname: first,
        familyname: rest.join(" ") || first,
        phone: o.phone,
        address: o.address ?? "",
        wilayaCode: o.wilayaCode,
        wilayaName: w?.nameFr ?? String(o.wilayaCode),
        communeName: commune?.nameFr ?? o.communeName,
        products: o.items.map((i) => (i.quantity > 1 ? `${i.productName} x${i.quantity}` : i.productName)).join(", "),
        amount: o.total,
        stopDeskId: o.deliveryType === "DESK" ? o.stopDeskId : null,
      });
    }
  }
  if (inputs.length === 0) return result;

  const created = await courier.createParcels(inputs);
  const numberOf = new Map(orders.map((o) => [o.id, o.number]));
  const now = new Date();
  for (const r of created) {
    if (!r.ok) {
      result.failed.push({ number: numberOf.get(r.orderId)!, reason: "courier", message: r.message });
      continue;
    }
    // Guarded on CONFIRMED + no courier yet, so a double click never ships twice in our records.
    const u = await db.order.updateMany({
      where: { id: r.orderId, status: "CONFIRMED", courier: null },
      data: {
        status: "SHIPPED",
        shippedAt: now,
        courier: courier.name,
        trackingNumber: r.tracking,
        labelUrl: r.labelUrl,
        courierStatus: null,
      },
    });
    result.sent += u.count;
  }
  return result;
}

type SyncResult = { delivered: number; returned: number };

/**
 * Reads the status of every parcel on the road, at each connected courier, and closes the ones
 * delivered or returned. One courier that does not answer never stops the others: its name comes
 * back in `unreachable`. Throws when none answered.
 */
export async function syncCourier(): Promise<SyncResult & { unreachable: string[] }> {
  const couriers = (await connectedCouriers()).map(courierFor);
  const out = { delivered: 0, returned: 0, unreachable: [] as string[] };
  if (couriers.length === 0) return out;
  let lastError: unknown;
  for (const courier of couriers) {
    try {
      const r = await syncOne(courier);
      out.delivered += r.delivered;
      out.returned += r.returned;
    } catch (e) {
      console.error(`courier sync failed: ${courier.name}`, e);
      lastError = e;
      out.unreachable.push(courier.label);
    }
  }
  if (out.unreachable.length === couriers.length) throw lastError;
  await db.settings.update({ where: { id: 1 }, data: { courierSyncedAt: new Date() } });
  return out;
}

async function syncOne(courier: Courier): Promise<SyncResult> {
  const orders = await db.order.findMany({
    where: { status: "SHIPPED", courier: courier.name, trackingNumber: { not: null } },
    select: { id: true, trackingNumber: true, shippedAt: true, updatedAt: true, courierStatus: true },
  });
  if (orders.length === 0) return { delivered: 0, returned: 0 };
  const byTracking = new Map(orders.map((o) => [o.trackingNumber!, o]));
  const states = await courier.getStates(orders.map((o) => ({ tracking: o.trackingNumber!, sentAt: o.shippedAt ?? o.updatedAt })));

  const delivered: string[] = [];
  const returned: string[] = [];
  const failed: string[] = [];
  for (const s of states) {
    const o = byTracking.get(s.tracking);
    if (!o) continue;
    if (s.status !== o.courierStatus) {
      // A new failed try puts the parcel back in the "Save the parcel" queue.
      const fail = isFailedAttempt(s.status, s.outcome);
      const u = await db.order.updateMany({
        where: { id: o.id, status: "SHIPPED" },
        data: { courierStatus: s.status, ...(fail && { failedAt: new Date(), rescueOpen: true, rescueResult: null }) },
      });
      if (fail && u.count > 0) failed.push(o.id);
    }
    if (s.outcome === "DELIVERED") delivered.push(o.id);
    if (s.outcome === "RETURNED") returned.push(o.id);
  }
  const [d, r] = await Promise.all([moveOrders(delivered, "DELIVERED"), moveOrders(returned, "RETURNED")]);
  if (failed.length > 0) await notifyFailedAttempts(failed).catch((e) => console.error("telegram failed-attempt alert failed", e));
  return { delivered: d, returned: r };
}

export async function desksFor(wilayaCode: number): Promise<Desk[]> {
  const courier = await getCourier();
  const w = getWilaya(wilayaCode);
  if (!courier || !w) return [];
  return courier.getDesks(w.code, w.nameFr);
}

/** Saves the courier office for a DESK order (checked against the courier's own list). */
export async function setStopDesk(orderId: string, deskId: string): Promise<boolean> {
  const order = await db.order.findUnique({ where: { id: orderId }, select: { wilayaCode: true, status: true } });
  if (!order || order.status !== "CONFIRMED") return false;
  const desk = (await desksFor(order.wilayaCode)).find((d) => d.id === deskId);
  if (!desk) return false;
  await db.order.update({ where: { id: orderId }, data: { stopDeskId: desk.id, stopDeskName: desk.name } });
  return true;
}

const AUTO_SYNC_MS = 10 * 60_000;

/** Statuses refresh on their own at most every 10 minutes, after the page is sent (no waiting). */
export function syncInBackgroundIfStale(syncedAt: Date | null) {
  if (syncedAt && Date.now() - syncedAt.getTime() < AUTO_SYNC_MS) return;
  // syncCourier does nothing when no courier is set.
  after(() => syncCourier().catch((e) => console.error("auto courier sync failed", e)));
}
