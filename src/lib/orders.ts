import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { closeDrafts, draftAd } from "@/lib/drafts";
import { normalizePhone } from "@/lib/phone";
import { getCommune, getWilaya } from "@/lib/algeria";
import { sendMetaPurchaseLater } from "@/lib/meta-capi";
import { CALLABLE } from "@/lib/confirmation";
import { checkLowStockLater, publicStock } from "@/lib/stock";
import { NO_AD, type AdSource } from "@/lib/campaign";
import { hasOptions, itemName, priceFor } from "@/lib/variants";
import type { OrderStatus, Prisma } from "@/generated/prisma/client";

export const ORDER_STATUSES = [
  "NEW",
  "CONFIRMED",
  "NO_ANSWER",
  "CALLBACK",
  "CANCELLED",
  "SHIPPED",
  "DELIVERED",
  "RETURNED",
] as const satisfies readonly OrderStatus[];

const DAY_MS = 24 * 60 * 60 * 1000;

// Shared by the public form and the dashboard form.
export const orderInputSchema = z.object({
  productId: z.string().min(1, "product"),
  quantity: z.coerce.number().int().min(1, "quantity").max(20, "quantity"),
  /** Size and colour of each piece; "" (or missing) = not chosen yet. */
  variantIds: z.array(z.string().max(40)).max(20).optional().default([]),
  customerName: z.string().trim().min(2, "name").max(80, "name"),
  phone: z
    .string()
    .transform((v) => normalizePhone(v) ?? "")
    .pipe(z.string().min(1, "phone")),
  wilayaCode: z.coerce
    .number()
    .int()
    .refine((c) => !!getWilaya(c), "wilaya"),
  communeId: z.coerce.number().int().min(1, "commune"),
  deliveryType: z.enum(["HOME", "DESK"]),
  address: z.string().trim().max(200).optional().default(""),
  note: z.string().trim().max(500).optional().default(""),
});

export type OrderInput = z.infer<typeof orderInputSchema>;
export type FieldErrors = Partial<Record<keyof OrderInput, string>>;

export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path[0] as keyof OrderInput;
    if (key && !out[key]) out[key] = issue.message;
  }
  return out;
}

/** Fee charged to the customer, or null when we don't deliver there (wilaya off, or home delivery off). */
export async function deliveryFeeFor(wilayaCode: number, type: "HOME" | "DESK") {
  const fee = await db.deliveryFee.findUnique({ where: { wilayaCode } });
  if (!fee || !fee.active) return null;
  if (type === "HOME" && fee.deskOnly) return null;
  return type === "HOME" ? fee.homeFee : fee.deskFee;
}

/** Active wilaya fees as a plain object, for the client-side forms. */
export async function feeTable(): Promise<Record<number, { home: number; desk: number; deskOnly: boolean }>> {
  const fees = await db.deliveryFee.findMany({ where: { active: true } });
  return Object.fromEntries(
    fees.map((f) => [f.wilayaCode, { home: f.homeFee, desk: f.deskFee, deskOnly: f.deskOnly }]),
  );
}

/** Same phone ordered the same product in the last 24h (ignoring `excludeId`). */
export async function findDuplicate(phone: string, productId: string, excludeId?: string) {
  return db.order.findFirst({
    where: {
      phone,
      id: excludeId ? { not: excludeId } : undefined,
      createdAt: { gte: new Date(Date.now() - DAY_MS) },
      items: { some: { productId } },
    },
    select: { id: true, number: true },
    orderBy: { createdAt: "desc" },
  });
}

/** "variant": a size or colour is not chosen. "soldOut": not enough pieces left (order page only). */
type SaveError = "product" | "commune" | "wilaya" | "variant" | "soldOut";

type FullProduct = Prisma.ProductGetPayload<{ include: { variants: true; offers: true } }>;

/** One order line per size and colour, from the choice made for each piece. */
function linesFor(product: FullProduct, input: OrderInput) {
  const options = hasOptions(product.variants.filter((v) => v.active));
  const plain = options ? undefined : product.variants.find((v) => !v.size && !v.color);
  const lines = new Map<string, { variant: FullProduct["variants"][number] | null; quantity: number }>();
  for (let i = 0; i < input.quantity; i++) {
    const variant = plain ?? product.variants.find((v) => v.id === input.variantIds[i]) ?? null;
    const key = variant?.id ?? "";
    const line = lines.get(key);
    if (line) line.quantity++;
    else lines.set(key, { variant, quantity: 1 });
  }
  return [...lines.values()];
}

/** Public form sent faster than this (seconds) is unlikely to be a person. */
export const FAST_FILL_SECONDS = 8;
/** A browser that sent orders for this many different phones in 7 days is suspicious. */
export const SHARED_DEVICE_PHONES = 3;

export type FormSignals = { fillSeconds: number | null; deviceId: string | null };
/** Ad click data kept for the Meta Conversions API (empty when it is off). */
export type MetaClick = Partial<Record<"fbp" | "fbc" | "clientIp" | "userAgent" | "sourceUrl", string | null>>;

/** Fake-order signals for a public form order. Never blocks the order, only warns. */
async function fakeSignals(phone: string, s: FormSignals) {
  const fastFill = s.fillSeconds !== null && s.fillSeconds < FAST_FILL_SECONDS;
  let sharedDevice = false;
  if (s.deviceId) {
    const others = await db.order.findMany({
      where: { deviceId: s.deviceId, phone: { not: phone }, createdAt: { gte: new Date(Date.now() - 7 * DAY_MS) } },
      distinct: ["phone"],
      select: { phone: true },
      take: SHARED_DEVICE_PHONES,
    });
    sharedDevice = others.length + 1 >= SHARED_DEVICE_PHONES;
  }
  return { fillSeconds: s.fillSeconds, deviceId: s.deviceId, fastFill, sharedDevice };
}

/** Checks product, commune and delivery fee. Returns the computed values or an error key. */
async function resolve(input: OrderInput, opts: { allowInactiveProduct?: boolean; feeOverride?: number }) {
  const commune = getCommune(input.wilayaCode, input.communeId);
  if (!commune) return { error: "commune" as SaveError };
  const [product, autoFee] = await Promise.all([
    db.product.findUnique({ where: { id: input.productId }, include: { variants: { orderBy: { position: "asc" } }, offers: true } }),
    deliveryFeeFor(input.wilayaCode, input.deliveryType),
  ]);
  if (!product || (!product.active && !opts.allowInactiveProduct)) return { error: "product" as SaveError };
  if (autoFee === null && opts.feeOverride === undefined) return { error: "wilaya" as SaveError };
  const deliveryFee = opts.feeOverride ?? autoFee ?? 0;
  return { product, commune, deliveryFee, lines: linesFor(product, input) };
}

export async function createOrder(
  input: OrderInput,
  source: "FORM" | "MANUAL",
  opts: { feeOverride?: number; signals?: FormSignals; meta?: MetaClick; ad?: AdSource } = {},
): Promise<{ error: SaveError } | { id: string; number: number; trackToken: string; total: number; duplicate: boolean }> {
  const [r, dup, signals, ad] = await Promise.all([
    resolve(input, { feeOverride: opts.feeOverride }),
    findDuplicate(input.phone, input.productId),
    opts.signals ? fakeSignals(input.phone, opts.signals) : null,
    // Ordered later or saved by phone: the ad is the one of the form left unfinished.
    opts.ad?.campaign ? opts.ad : draftAd(input.phone, input.productId).catch(() => NO_AD),
  ]);
  if ("error" in r) return { error: r.error! };
  const { product, commune, deliveryFee, lines } = r;
  const subtotal = priceFor(product.price, product.offers, input.quantity);
  const total = subtotal + deliveryFee;
  const duplicate = !!dup;

  // The customer must choose, among what is left. The seller may leave it open and ask during the call.
  if (source === "FORM") {
    if (lines.some((l) => !l.variant?.active)) return { error: "variant" };
    const left = new Map((await publicStock(product)).map((v) => [v.id, v.left]));
    if (lines.some((l) => (left.get(l.variant!.id) ?? Infinity) < l.quantity)) return { error: "soldOut" };
  }

  // One nested write: finds or creates the customer by phone, then the order + item.
  const order = await db.order.create({
    data: {
      customer: {
        connectOrCreate: {
          where: { phone: input.phone },
          create: { phone: input.phone, name: input.customerName },
        },
      },
      customerName: input.customerName,
      phone: input.phone,
      wilayaCode: input.wilayaCode,
      communeId: commune.id,
      communeName: commune.nameAr,
      address: input.address || null,
      deliveryType: input.deliveryType,
      deliveryFee,
      subtotal,
      total,
      source,
      duplicate,
      ...signals,
      ...opts.meta,
      ...ad,
      note: input.note || null,
      items: {
        create: lines.map(({ variant, quantity }) => ({
          productId: product.id,
          variantId: variant?.id ?? null,
          productName: itemName(product.name, variant),
          quantity,
          unitPrice: product.price,
          unitCost: product.cost,
        })),
      },
    },
    select: { id: true, number: true, trackToken: true },
  });
  // The customer (or the seller, from an abandoned form) made the order: no longer abandoned.
  await closeDrafts(db, input.phone, product.id, order.id, source).catch((e) => console.error("close drafts failed", e));
  return { ...order, total, duplicate };
}

/** The lines of the first product (one per size and colour), and those of other products. */
export function splitItems<T extends { productId: string | null; unitPrice: number }>(items: T[]) {
  const first = items[0];
  const isMain = (i: T) => i === first || (!!first.productId && i.productId === first.productId && i.unitPrice === first.unitPrice);
  return { main: items.filter(isMain), others: items.filter((i) => !isMain(i)) };
}

/** Dashboard edit. Keeps the price snapshot when the product does not change. */
export async function updateOrder(id: string, input: OrderInput, feeOverride: number, opts: { callableOnly?: boolean } = {}) {
  // Same line order as the edit page, which shows the first line.
  const existing = await db.order.findUnique({ where: { id }, include: { items: { orderBy: { id: "asc" } } } });
  if (!existing) return { error: "notFound" as const };
  if (opts.callableOnly && !(CALLABLE as readonly string[]).includes(existing.status)) return { error: "notFound" as const };
  const r = await resolve(input, { allowInactiveProduct: true, feeOverride });
  if ("error" in r) return { error: r.error! };
  const { product, commune, deliveryFee, lines } = r;

  // The form edits the first product (all its sizes and colours). A store order can hold more
  // products and a store discount: the others stay, and so does the subtotal while the number of
  // pieces does not change.
  const { main, others } = splitItems(existing.items);
  const old = main[0];
  const sameProduct = old?.productId === product.id;
  const unitPrice = sameProduct ? old.unitPrice : product.price;
  const unitCost = sameProduct ? old.unitCost : product.cost;
  const pieces = main.reduce((n, i) => n + i.quantity, 0);
  const subtotal =
    sameProduct && pieces === input.quantity
      ? existing.subtotal
      : priceFor(unitPrice, product.offers, input.quantity) + others.reduce((t, i) => t + i.unitPrice * i.quantity, 0);
  // A name we can't rebuild (a size typed in the store that we don't know) is kept while nothing is chosen.
  const nameOf = (variant: (typeof lines)[number]["variant"]) =>
    (sameProduct && main.find((i) => i.variantId === (variant?.id ?? null))?.productName) || itemName(product.name, variant);
  const wanted = lines.map(({ variant, quantity }) => ({
    productId: product.id,
    variantId: variant?.id ?? null,
    productName: nameOf(variant),
    quantity,
    unitPrice,
    unitCost,
  }));

  await db.$transaction(async (tx) => {
    const customer = await tx.customer.upsert({
      where: { phone: input.phone },
      update: { name: input.customerName },
      create: { phone: input.phone, name: input.customerName },
    });
    await tx.order.update({
      // Checked again here: the order may have been confirmed or shipped in the meantime.
      where: { id, ...(opts.callableOnly && { status: { in: [...CALLABLE] } }) },
      data: {
        customerId: customer.id,
        customerName: input.customerName,
        phone: input.phone,
        wilayaCode: input.wilayaCode,
        communeId: commune.id,
        communeName: commune.nameAr,
        address: input.address || null,
        deliveryType: input.deliveryType,
        deliveryFee,
        subtotal,
        total: subtotal + deliveryFee,
        note: input.note || null,
        addressCheck: false, // the seller checked the order while editing it
      },
    });
    // Lines are changed in place: the stock of a shipped order moves only for what really changed.
    for (const [n, line] of wanted.entries()) {
      if (main[n]) await tx.orderItem.update({ where: { id: main[n].id }, data: line });
      else await tx.orderItem.create({ data: { ...line, orderId: id } });
    }
    const extra = main.slice(wanted.length).map((i) => i.id);
    if (extra.length) await tx.orderItem.deleteMany({ where: { id: { in: extra } } });
  });
  return { ok: true as const };
}

/** Manual status change from the order page. Sets the matching timestamp. */
export async function setOrderStatus(id: string, status: OrderStatus) {
  const now = new Date();
  const data: Prisma.OrderUpdateInput = { status };
  if (status === "CONFIRMED") data.confirmedAt = now;
  if (status === "CANCELLED") data.cancelledAt = now;
  if (status === "SHIPPED") data.shippedAt = now;
  if (status === "DELIVERED") data.deliveredAt = now;
  if (status === "RETURNED") data.returnedAt = now;
  if (status !== "CALLBACK") data.callbackAt = null;
  if (status !== "CANCELLED") data.cancelReason = null;
  await db.order.update({ where: { id }, data });
  if (status === "CONFIRMED") {
    sendMetaPurchaseLater(id);
    checkLowStockLater();
  }
}
