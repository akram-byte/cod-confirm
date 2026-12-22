import "server-only";
import { db } from "@/lib/db";
import { feeTable, splitItems } from "@/lib/orders";
import { shown, stockLevels } from "@/lib/stock";
import { wilayaOptions } from "@/lib/wilaya-options";
import type { Locale } from "@/i18n/config";

/** Products, wilayas and fees needed by the order editor. */
export async function editorData(locale: Locale, keepProductId?: string) {
  const [products, fees, levels] = await Promise.all([
    db.product.findMany({
      where: keepProductId ? { OR: [{ active: true }, { id: keepProductId }] } : { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, price: true, active: true, trackStock: true, offers: { select: { quantity: true, total: true } } },
    }),
    feeTable(),
    stockLevels(),
  ]);
  return {
    products: products.map(({ trackStock, ...p }) => ({
      ...p,
      choices: (levels.get(p.id) ?? []).filter(shown).map((l) => ({ id: l.id, size: l.size, color: l.color, left: trackStock ? l.left : null })),
    })),
    fees,
    wilayas: wilayaOptions(locale),
  };
}

/** The product, pieces and price of an order as the editor starts with them. */
export function editedItems(items: { productId: string | null; variantId: string | null; quantity: number; unitPrice: number }[], orderSubtotal: number) {
  if (items.length === 0) return { productId: "", quantity: 1 };
  const { main, others } = splitItems(items);
  return {
    productId: main[0].productId ?? "",
    quantity: main.reduce((n, i) => n + i.quantity, 0),
    variantIds: main.flatMap((i) => Array<string>(i.quantity).fill(i.variantId ?? "")),
    unitPrice: main[0].unitPrice,
    subtotal: orderSubtotal - others.reduce((n, i) => n + i.unitPrice * i.quantity, 0),
  };
}
