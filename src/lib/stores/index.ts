import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { findDuplicate } from "@/lib/orders";
import { Prisma } from "@/generated/prisma/client";
import { itemName } from "@/lib/variants";
import { matchPlace, matchVariant, norm, type StoreItem, type StoreOrder } from "./parse";

export type StoreSource = "SHOPIFY" | "WOOCOMMERCE";

/** Both stores sign the raw body: base64 of HMAC-SHA256 with the shared secret. */
export function validSignature(raw: string, signature: string | null, secret: string) {
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(raw, "utf8").digest();
  const given = Buffer.from(signature, "base64");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function slugFor(name: string) {
  const s = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${s.length >= 3 ? s : "p"}-${randomBytes(3).toString("hex")}`;
}

const productSelect = {
  id: true,
  name: true,
  slug: true,
  cost: true,
  variants: { select: { id: true, size: true, color: true, active: true } },
} satisfies Prisma.ProductSelect;

/** A product we don't know, from a store or an imported sheet. Inactive: it gets no public order form. */
export function newStoreProduct(name: string, price: number) {
  return db.product.create({
    data: { name: name.slice(0, 100) || "—", slug: slugFor(name), price, active: false, variants: { create: {} } },
    select: productSelect,
  });
}

/**
 * Our product for a store line: same slug as the store SKU, or same name. A product we don't
 * know is added (inactive, so it gets no public order form) with the store price, so stats
 * and profit work; the seller can set its cost in Settings.
 */
async function productFor(item: StoreItem, known: Prisma.ProductGetPayload<{ select: typeof productSelect }>[]) {
  const sku = item.sku.toLowerCase();
  const found = known.find((p) => (sku && p.slug === sku) || norm(p.name) === norm(item.name));
  if (found) return found;
  const created = await newStoreProduct(item.name, item.unitPrice);
  known.push(created);
  return created;
}

/**
 * Saves one store order as a NEW order for the confirmation queue. Returns null when this store
 * order was already saved (stores resend a webhook until they get an answer).
 */
export async function saveStoreOrder(source: StoreSource, o: StoreOrder) {
  const existing = await db.order.findUnique({ where: { source_externalId: { source, externalId: o.externalId } }, select: { id: true } });
  if (existing) return null;

  const settings = await db.settings.findUnique({ where: { id: 1 }, select: { courierFromWilaya: true } });
  const place = matchPlace(o.wilayaText, o.communeText, settings?.courierFromWilaya || 16);
  const known = await db.product.findMany({ select: productSelect });
  const items = o.items.length > 0 ? o.items : [{ name: "—", options: [], sku: "", quantity: 1, unitPrice: Math.max(0, o.total - o.shippingFee) }];
  const lines = [];
  for (const i of items) lines.push({ item: i, product: await productFor(i, known) });

  const deliveryFee = o.shippingFee;
  const itemsSum = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
  const total = o.total || itemsSum + deliveryFee;
  const subtotal = Math.max(0, total - deliveryFee); // after the store's discounts
  const dup = o.phone ? await findDuplicate(o.phone, lines[0].product.id) : null;
  const storeLabel = source === "SHOPIFY" ? "Shopify" : "WooCommerce";
  // What the customer typed, kept for the call when it could not be matched.
  const placeNote = place.matched ? "" : `${storeLabel}: ${[o.wilayaText, o.communeText].filter(Boolean).join(" / ") || "—"}`;
  const name = o.name || o.phone || storeLabel;

  try {
    const order = await db.order.create({
      data: {
        customer: { connectOrCreate: { where: { phone: o.phone || `${source}-${o.externalId}` }, create: { phone: o.phone || `${source}-${o.externalId}`, name } } },
        customerName: name.slice(0, 80),
        phone: o.phone || "",
        wilayaCode: place.wilayaCode,
        communeId: place.communeId,
        communeName: place.communeName,
        address: o.address.slice(0, 200) || null,
        deliveryType: o.desk ? "DESK" : "HOME",
        deliveryFee,
        subtotal,
        total,
        source,
        externalId: o.externalId,
        ...o.ad,
        addressCheck: !place.matched,
        duplicate: !!dup,
        note: [placeNote, o.note].filter(Boolean).join("\n").slice(0, 500) || null,
        items: {
          create: lines.map(({ item, product }) => ({
            productId: product.id,
            // Not matched: the caller sees what the customer chose and picks the size during the call.
            variantId: matchVariant(item.options, product.variants)?.id ?? null,
            productName: itemName(item.name || product.name, { size: item.options.join(" / "), color: "" }),
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            unitCost: product.cost,
          })),
        },
      },
      select: { id: true, number: true },
    });
    await db.settings.update({ where: { id: 1 }, data: source === "SHOPIFY" ? { shopifyLastAt: new Date() } : { wooLastAt: new Date() } });
    return order;
  } catch (e) {
    // The same webhook arriving twice at once: the second one hits the unique (source, externalId).
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null;
    throw e;
  }
}
