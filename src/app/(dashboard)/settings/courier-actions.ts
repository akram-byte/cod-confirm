"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { getWilaya } from "@/lib/algeria";
import { courierFor, type CourierCheck } from "@/lib/courier";
import { connectedCouriers, envCourierName, envFromWilaya, existingKeys, savedCourier, type SavedCourier } from "@/lib/courier/config";
import { courierFields, isCourierId, needsFromWilaya } from "@/lib/courier/fields";

export type CourierCheckState = { ok: true; result: CourierCheck } | { ok: false; message: string };

/** Read-only: reads the courier's lists with the saved keys. Creates nothing at the courier. */
export async function checkCourierConnection(id: string): Promise<CourierCheckState> {
  await requireOwner();
  const cfg = (await connectedCouriers()).find((c) => c.name === id);
  if (!cfg) return { ok: false, message: "COURIER" };
  try {
    return { ok: true, result: await courierFor(cfg).check() };
  } catch (e) {
    console.error("courier check failed", e);
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

/** What is saved, with the server environment's courier brought in: once Settings has a choice, the environment is ignored. */
async function savedOrEnv(): Promise<SavedCourier> {
  const saved = await savedCourier();
  const env = envCourierName();
  if (saved.courier || !env) return saved;
  return { courier: env, keys: { ...saved.keys, [env]: existingKeys(saved, env) }, fromWilaya: saved.fromWilaya || envFromWilaya() };
}

/** Saves the couriers. When the one that takes new parcels changes, offices picked for the old one are cleared. */
async function store(before: SavedCourier, next: SavedCourier) {
  await db.$transaction([
    db.settings.update({
      where: { id: 1 },
      data: {
        courier: next.courier || "none",
        courierKeys: next.keys,
        courierFromWilaya: next.fromWilaya,
        courierSyncedAt: null, // statuses are read on the next page load
      },
    }),
    ...(before.courier !== next.courier
      ? [db.order.updateMany({ where: { status: "CONFIRMED", courier: null, stopDeskId: { not: null } }, data: { stopDeskId: null, stopDeskName: null } })]
      : []),
  ]);
  revalidatePath("/", "layout");
}

export type ConnectResult =
  | { ok: true; result: CourierCheck }
  | { ok: false; error: "missing" | "invalid"; field: string }
  | { ok: false; error: "refused"; message: string }
  | { ok: false; error: "fromWilaya" | "save" };

/**
 * Connects a courier: signs in to the courier with the keys first (read-only), and saves them only
 * when it answers. An empty secret field keeps the saved key (secrets are never sent back to the
 * browser). The first courier connected takes the new parcels.
 */
export async function connectCourier(input: { id: string; fromWilaya: number; values: Record<string, string> }): Promise<ConnectResult> {
  await requireOwner();
  const id = input.id;
  if (!isCourierId(id)) return { ok: false, error: "save" };
  const known = existingKeys(await savedCourier(), id);

  const keys: Record<string, string> = {};
  for (const f of courierFields(id)) {
    const typed = String(input.values[f.id] ?? "").trim();
    const value = typed || (f.secret ? (known[f.id] ?? "") : "");
    if (!value) return { ok: false, error: "missing", field: f.id };
    if (!f.pattern.test(value)) return { ok: false, error: "invalid", field: f.id };
    keys[f.id] = value;
  }
  const fromWilaya = Number(input.fromWilaya) || 0;
  if (fromWilaya ? !getWilaya(fromWilaya) : needsFromWilaya(id)) return { ok: false, error: "fromWilaya" };

  let result: CourierCheck;
  try {
    result = await courierFor({ name: id, keys, fromWilaya }).check();
    // An address that answers with something else (a web page) gives empty lists.
    if (result.courierWilayas === 0 || result.matched === 0) throw new Error(`${result.courier}: réponse inattendue`);
  } catch (e) {
    console.error("courier connect failed", id, e instanceof Error ? e.message : e);
    return { ok: false, error: "refused", message: e instanceof Error ? e.message : String(e) };
  }

  try {
    const saved = await savedOrEnv(); // read after the check, which can take a minute
    const main = saved.courier && saved.courier !== "none" ? saved.courier : id;
    await store(saved, { courier: main, keys: { ...saved.keys, [id]: keys }, fromWilaya: fromWilaya || saved.fromWilaya });
    return { ok: true, result };
  } catch (e) {
    console.error("save courier failed", e);
    return { ok: false, error: "save" };
  }
}

/** New parcels go to this connected courier from now on. */
export async function setMainCourier(id: string): Promise<{ ok: boolean }> {
  await requireOwner();
  try {
    if (!(await connectedCouriers()).some((c) => c.name === id)) return { ok: false };
    const saved = await savedOrEnv();
    await store(saved, { ...saved, courier: id });
    return { ok: true };
  } catch (e) {
    console.error("switch courier failed", e);
    return { ok: false };
  }
}

/** Forgets the courier's keys. If it took the new parcels, another connected courier takes over (or none). */
export async function disconnectCourier(id: string): Promise<{ ok: boolean }> {
  await requireOwner();
  try {
    const next = (await connectedCouriers()).find((c) => c.name !== id)?.name ?? "none";
    const saved = await savedOrEnv();
    const keys = Object.fromEntries(Object.entries(saved.keys).filter(([name]) => name !== id));
    await store(saved, { ...saved, keys, courier: saved.courier === id ? next : saved.courier });
    return { ok: true };
  } catch (e) {
    console.error("disconnect courier failed", e);
    return { ok: false };
  }
}
