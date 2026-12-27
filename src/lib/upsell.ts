import "server-only";
import { db } from "@/lib/db";
import { publicStock } from "@/lib/stock";

/**
 * The second product offered on the order page of `productId`, one piece at its own price.
 * Null when there is none, or when it is no longer sold or sold out. Never dearer than its normal price.
 */
export async function upsellOf(productId: string) {
  const row = await db.product.findUnique({
    where: { id: productId },
    select: {
      upsellPrice: true,
      upsell: {
        select: { id: true, name: true, price: true, active: true, trackStock: true, stopWhenOut: true, photos: { orderBy: { position: "asc" }, take: 1, select: { id: true } } },
      },
    },
  });
  const p = row?.upsell;
  if (!p?.active || !row?.upsellPrice || p.id === productId) return null;
  const choices = await publicStock(p);
  if (choices.every((c) => c.left === 0)) return null;
  return { id: p.id, name: p.name, price: Math.min(row.upsellPrice, p.price), normalPrice: p.price, photo: p.photos[0]?.id ?? null, choices };
}
export type Upsell = NonNullable<Awaited<ReturnType<typeof upsellOf>>>;
