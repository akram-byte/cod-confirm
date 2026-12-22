import "server-only";
import { db } from "@/lib/db";
import { baseUrl } from "@/lib/base-url";
import { getCommune, getWilaya, wilayaLabel } from "@/lib/algeria";
import { queueWhere } from "@/lib/confirmation";
import { statsFor } from "@/lib/customers";
import { formatAgo, formatDateTime } from "@/lib/format";
import { formatDZD } from "@/lib/money";
import { abandonedDrafts } from "@/lib/today-counts";
import { trackPath } from "@/lib/tracking";
import { whatsappUrl } from "@/lib/whatsapp";
import type { Prisma } from "@/generated/prisma/client";
import type { Locale } from "@/i18n/config";
import { ar } from "@/i18n/ar";
import { fr } from "@/i18n/fr";
import { joinText, type BoardRow, type Section, type Stage } from "./types";

const LIMIT = 300;

const include = {
  items: { orderBy: { id: "asc" } },
  calls: { orderBy: { createdAt: "desc" }, take: 5 },
  customer: { select: { blacklisted: true } },
} satisfies Prisma.OrderInclude;

type FullOrder = Prisma.OrderGetPayload<{ include: typeof include }>;
type Entry = { order: FullOrder; section: Section };

const time = (d: Date | null) => d?.getTime() ?? 0;

async function entriesFor(stage: Exclude<Stage, "money">, caller: boolean): Promise<Entry[]> {
  if (stage === "call") {
    const [due, later] = await Promise.all([
      db.order.findMany({ where: queueWhere(), include, orderBy: { createdAt: "asc" }, take: LIMIT }),
      db.order.findMany({ where: { status: "CALLBACK", callbackAt: { gt: new Date() } }, include, orderBy: { callbackAt: "asc" }, take: 50 }),
    ]);
    // Oldest first; a number that did not answer goes to the back; a call-back counts from its time.
    const key = (o: FullOrder) => time(o.status === "CALLBACK" ? o.callbackAt : o.status === "NO_ANSWER" ? o.updatedAt : o.createdAt);
    return [
      ...due.sort((a, b) => key(a) - key(b)).map((order) => ({ order, section: "main" as const })),
      ...later.map((order) => ({ order, section: "later" as const })),
    ];
  }
  if (stage === "ship") {
    const orders = await db.order.findMany({ where: { status: "CONFIRMED" }, include, orderBy: { confirmedAt: "asc" }, take: LIMIT });
    return orders.map((order) => ({ order, section: "main" }));
  }
  // On the road: parcels the courier could not deliver come first, "no answer" ones after the rest of them.
  const [urgent, others] = await Promise.all([
    db.order.findMany({ where: { status: "SHIPPED", rescueOpen: true }, include, orderBy: { failedAt: "asc" }, take: LIMIT }),
    caller ? [] : db.order.findMany({ where: { status: "SHIPPED", rescueOpen: false }, include, orderBy: { shippedAt: "desc" }, take: LIMIT }),
  ]);
  const last = (o: FullOrder) => Number(o.rescueResult === "NO_ANSWER");
  return [
    ...urgent.sort((a, b) => last(a) - last(b)).map((order) => ({ order, section: "urgent" as const })),
    ...others.map((order) => ({ order, section: "main" as const })),
  ];
}

/** Every line of one stage, complete: opening an order needs no other request. */
export async function loadRows(stage: Exclude<Stage, "money">, locale: Locale, caller: boolean): Promise<BoardRow[]> {
  const [entries, drafts, settings, base] = await Promise.all([
    entriesFor(stage, caller),
    stage === "call" ? abandonedDrafts() : [],
    db.settings.findUnique({ where: { id: 1 }, select: { storeName: true, whatsappTemplate: true } }),
    baseUrl(),
  ]);
  const stats = await statsFor([...new Set(entries.map((e) => e.order.customerId))]);

  // Messages go to the customer: same language as the seller's WhatsApp template.
  const template = settings?.whatsappTemplate ?? "";
  const msgLocale: Locale = !template || /[؀-ۿ]/.test(template) ? "ar" : "fr";
  const words = msgLocale === "ar" ? ar : fr;
  const store = settings?.storeName ?? "";
  const wilayaText = (code: number | null, l: Locale) => {
    const w = code ? getWilaya(code) : undefined;
    return w ? wilayaLabel(w, l) : code ? String(code) : "";
  };
  const communeText = (wilaya: number | null, id: number | null, fallback: string) => {
    const c = wilaya && id ? getCommune(wilaya, id) : undefined;
    return c ? (locale === "ar" ? c.nameAr : c.nameFr) : fallback;
  };

  const rows = entries.map(({ order: o, section }): BoardRow => {
    const s = stats.get(o.customerId);
    const message = section === "urgent" ? words.rescue.whatsapp : stage === "road" ? words.delivery.remindWhatsapp : stage === "call" ? template : "";
    const shownAt =
      section === "urgent" ? o.failedAt : stage === "ship" ? o.confirmedAt : stage === "road" ? o.shippedAt : o.createdAt;
    return {
      id: o.id,
      v: o.updatedAt.getTime(),
      kind: "order",
      section,
      number: o.number,
      customerId: caller ? null : o.customerId,
      customerName: o.customerName,
      phone: o.phone,
      wilayaCode: o.wilayaCode,
      wilaya: wilayaText(o.wilayaCode, locale),
      commune: communeText(o.wilayaCode, o.communeId, o.communeName),
      address: o.address ?? "",
      deliveryType: o.deliveryType,
      items: o.items.map((i) => ({ name: i.productName, quantity: i.quantity, unitPrice: i.unitPrice })),
      deliveryFee: o.deliveryFee,
      total: o.total,
      status: o.status,
      attempts: section === "urgent" ? o.rescueCalls : o.attempts,
      time: section === "later" && o.callbackAt ? formatDateTime(o.callbackAt, locale) : formatAgo(shownAt ?? o.createdAt, locale),
      createdAt: formatDateTime(o.createdAt, locale),
      note: o.note ?? "",
      flags: {
        duplicate: o.duplicate,
        fastFill: o.fastFill,
        sharedDevice: o.sharedDevice,
        addressCheck: o.addressCheck,
        fillSeconds: o.fillSeconds ?? 0,
      },
      history: {
        blacklisted: o.customer.blacklisted,
        delivered: s?.delivered ?? 0,
        returned: s?.returned ?? 0,
        cancelled: s?.cancelled ?? 0,
      },
      calls: o.calls.map((c) => ({ id: c.id, outcome: c.outcome, note: c.note ?? "", at: formatDateTime(c.createdAt, locale) })),
      whatsapp: whatsappUrl(o.phone, message, {
        name: o.customerName,
        store,
        order: `#${o.number}`,
        product: joinText(o.items.map((i) => (i.quantity > 1 ? `${i.productName} ×${i.quantity}` : i.productName)), msgLocale),
        total: formatDZD(o.total, msgLocale),
        wilaya: wilayaText(o.wilayaCode, msgLocale),
        track: base + trackPath(o.trackToken),
      }),
      tracking: o.trackingNumber ?? "",
      viaCourier: !!o.courier,
      courierStatus: o.courierStatus ?? "",
      labelUrl: o.labelUrl ?? "",
      stopDesk: o.stopDeskName ?? "",
      rescueNote: o.rescueNote ?? "",
    };
  });

  const draftRows = drafts.map((d): BoardRow => {
    const total = d.product.price * d.quantity;
    return {
      id: d.id,
      v: d.updatedAt.getTime(),
      kind: "draft",
      section: "drafts",
      number: null,
      customerId: null,
      customerName: d.customerName ?? "",
      phone: d.phone,
      wilayaCode: d.wilayaCode,
      wilaya: wilayaText(d.wilayaCode, locale),
      commune: communeText(d.wilayaCode, d.communeId, ""),
      address: "",
      deliveryType: null,
      items: [{ name: d.product.name, quantity: d.quantity, unitPrice: d.product.price }],
      deliveryFee: null,
      total,
      status: null,
      attempts: d.status === "NO_ANSWER" ? d.attempts : 0,
      time: formatAgo(d.updatedAt, locale),
      createdAt: formatDateTime(d.createdAt, locale),
      note: "",
      flags: { duplicate: false, fastFill: false, sharedDevice: false, addressCheck: false, fillSeconds: 0 },
      history: { blacklisted: false, delivered: 0, returned: 0, cancelled: 0 },
      calls: [],
      whatsapp: whatsappUrl(d.phone, words.abandoned.whatsapp, {
        name: d.customerName ?? "",
        store,
        order: "",
        product: d.quantity > 1 ? `${d.product.name} ×${d.quantity}` : d.product.name,
        total: formatDZD(total, msgLocale),
        wilaya: wilayaText(d.wilayaCode, msgLocale),
        track: "", // no order yet
      }),
      tracking: "",
      viaCourier: false,
      courierStatus: "",
      labelUrl: "",
      stopDesk: "",
      rescueNote: "",
    };
  });

  const later = rows.filter((r) => r.section === "later");
  return [...rows.filter((r) => r.section !== "later"), ...draftRows, ...later];
}
