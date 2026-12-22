import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db";
import { telegramEnabled, sendLowStock } from "@/lib/telegram";
import type { Prisma, StockReason } from "@/generated/prisma/client";

/*
 * Stock of the seller, per size and colour.
 *
 *   on the shelf  = ProductVariant.stock: what the seller would count today
 *   reserved      = confirmed orders, not handed to the courier yet
 *   to sell       = on the shelf − reserved
 *   on the road   = with the courier: neither on the shelf nor sold yet
 *
 * Handing a parcel over takes its pieces off the shelf, a returned parcel puts them back. That part is
 * done by database triggers (migration 20261222120000_stock), so it holds for every way an order
 * changes. This file does what the seller does by hand: goods arrived, counted, lost.
 */

export type Level = {
  id: string;
  productId: string;
  size: string;
  color: string;
  active: boolean;
  shelf: number;
  reserved: number;
  road: number;
  /** On the shelf and not promised to anyone. Below 0: more confirmed orders than pieces. */
  left: number;
  /** Had stock at least once. A size never stocked is not a "sold out" to worry about. */
  ever: boolean;
};

/** The numbers of every size and colour, for some products or for all of them. */
export async function stockLevels(productIds?: string[]): Promise<Map<string, Level[]>> {
  const ofProducts = productIds ? { productId: { in: productIds } } : {};
  const inOrders = (status: "CONFIRMED" | "SHIPPED") =>
    db.orderItem.groupBy({ by: ["variantId"], where: { ...ofProducts, variantId: { not: null }, order: { status } }, _sum: { quantity: true } });
  const [variants, confirmed, shipped] = await Promise.all([
    db.productVariant.findMany({
      where: ofProducts,
      orderBy: [{ position: "asc" }, { id: "asc" }],
      select: { id: true, productId: true, size: true, color: true, active: true, stock: true, moves: { take: 1, select: { id: true } } },
    }),
    inOrders("CONFIRMED"),
    inOrders("SHIPPED"),
  ]);
  const count = (rows: typeof confirmed) => new Map(rows.map((r) => [r.variantId, r._sum.quantity ?? 0]));
  const reserved = count(confirmed);
  const road = count(shipped);
  const out = new Map<string, Level[]>();
  for (const { stock, moves, ...v } of variants) {
    const held = reserved.get(v.id) ?? 0;
    const level: Level = { ...v, shelf: stock, reserved: held, road: road.get(v.id) ?? 0, left: stock - held, ever: moves.length > 0 };
    out.set(v.productId, [...(out.get(v.productId) ?? []), level]);
  }
  return out;
}

/** Still sold, or no longer sold with pieces left on the shelf. */
export const shown = (l: Level) => l.active || l.shelf !== 0;

export type StockChange = { variantId: string; pieces: number };
export type HandReason = Extract<StockReason, "RECEIVED" | "COUNTED" | "LOST">;

/**
 * Goods arrived (adds), lost or damaged (removes), counted (the number becomes the shelf).
 * The first one starts the tracking of the product.
 */
export async function changeStock(productId: string, reason: HandReason, changes: StockChange[], note: string | null, cost?: number) {
  return db.$transaction(async (tx) => {
    // Locked: a parcel shipped at the same moment waits, so no piece is counted twice.
    const rows = await tx.$queryRaw<{ id: string; stock: number }[]>`
      SELECT "id", "stock" FROM "ProductVariant" WHERE "productId" = ${productId} ORDER BY "id" FOR UPDATE`;
    const now = new Map(rows.map((r) => [r.id, r.stock]));
    const moves: Prisma.StockMoveCreateManyInput[] = [];
    for (const { variantId, pieces } of changes) {
      const shelf = now.get(variantId);
      if (shelf === undefined) return false;
      const delta = reason === "COUNTED" ? pieces - shelf : reason === "LOST" ? -pieces : pieces;
      if (delta === 0) continue;
      await tx.productVariant.update({ where: { id: variantId }, data: { stock: { increment: delta } } });
      moves.push({ variantId, delta, stockAfter: shelf + delta, reason, note });
    }
    await tx.stockMove.createMany({ data: moves });
    await tx.product.update({ where: { id: productId }, data: { trackStock: true, ...(cost !== undefined && { cost }) } });
    return true;
  });
}

const SALES_DAYS = 14;
/** Under this many pieces sold, a daily pace would be a guess: none is given. */
const MIN_SOLD = 5;
const DAY_MS = 86_400_000;

/** Pieces sold per day (confirmed, not cancelled or returned since), over the last 14 days or since the product was added. 0 when too few to tell. */
export async function dailySales(products: { id: string; createdAt: Date }[]): Promise<Map<string, number>> {
  const now = Date.now();
  const rows = await db.orderItem.groupBy({
    by: ["productId"],
    where: {
      productId: { in: products.map((p) => p.id) },
      order: { confirmedAt: { gte: new Date(now - SALES_DAYS * DAY_MS) }, status: { in: ["CONFIRMED", "SHIPPED", "DELIVERED"] } },
    },
    _sum: { quantity: true },
  });
  const sold = new Map(rows.map((r) => [r.productId, r._sum.quantity ?? 0]));
  return new Map(
    products.map((p) => {
      const days = Math.min(SALES_DAYS, Math.max(3, (now - p.createdAt.getTime()) / DAY_MS));
      const pieces = sold.get(p.id) ?? 0;
      return [p.id, pieces < MIN_SOLD ? 0 : pieces / days];
    }),
  );
}

/** What the order page may know about each size: pieces left (20 at most), or null when nothing limits it. */
export async function publicStock(product: { id: string; trackStock: boolean; stopWhenOut: boolean }) {
  const levels = (await stockLevels([product.id])).get(product.id) ?? [];
  const limited = product.trackStock && product.stopWhenOut;
  return levels
    .filter((l) => l.active)
    .map((l) => ({ id: l.id, size: l.size, color: l.color, left: limited ? Math.min(20, Math.max(0, l.left)) : null }));
}

/**
 * Tells the seller on Telegram, once per size, that it is running out. A refilled size can warn again.
 * Runs after a confirmation and every evening.
 */
export async function checkLowStock() {
  if (!telegramEnabled()) return;
  const settings = await db.settings.findUnique({ where: { id: 1 }, select: { telegramChatId: true } });
  if (!settings?.telegramChatId) return;
  const products = await db.product.findMany({
    where: { trackStock: true, active: true },
    select: { id: true, name: true, lowStockAt: true, variants: { select: { id: true, lowAlertedAt: true } } },
  });
  if (products.length === 0) return;
  const levels = await stockLevels(products.map((p) => p.id));
  const refilled: string[] = [];
  const low: { id: string; name: string; size: string; color: string; left: number }[] = [];
  for (const p of products) {
    const alerted = new Map(p.variants.map((v) => [v.id, !!v.lowAlertedAt]));
    for (const l of levels.get(p.id) ?? []) {
      const isLow = l.active && l.ever && l.left <= p.lowStockAt;
      if (isLow && !alerted.get(l.id)) low.push({ id: l.id, name: p.name, size: l.size, color: l.color, left: l.left });
      if (!isLow && alerted.get(l.id)) refilled.push(l.id);
    }
  }
  if (refilled.length) await db.productVariant.updateMany({ where: { id: { in: refilled } }, data: { lowAlertedAt: null } });
  if (low.length === 0) return;
  // Marked first: two confirmations at the same second send one message.
  const marked = await db.productVariant.updateManyAndReturn({
    where: { id: { in: low.map((l) => l.id) }, lowAlertedAt: null },
    data: { lowAlertedAt: new Date() },
    select: { id: true },
  });
  const ids = new Set(marked.map((m) => m.id));
  const lines = low.filter((l) => ids.has(l.id));
  if (lines.length === 0) return;
  try {
    await sendLowStock(lines);
  } catch (e) {
    await db.productVariant.updateMany({ where: { id: { in: [...ids] } }, data: { lowAlertedAt: null } });
    throw e;
  }
}

/** After the reply: confirming an order never waits for the check. */
export function checkLowStockLater() {
  after(() => checkLowStock().catch((e) => console.error("low stock check failed", e)));
}
