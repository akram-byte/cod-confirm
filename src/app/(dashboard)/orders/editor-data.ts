import "server-only";
import { db } from "@/lib/db";
import { feeTable } from "@/lib/orders";
import { shown, stockLevels } from "@/lib/stock";
import { wilayaOptions } from "@/lib/wilaya-options";
import { groupItems } from "@/lib/variants";
import type { Locale } from "@/i18n/config";
import type { EditorLine } from "./order-editor";

/** Products, wilayas and fees needed by the order editor. */
export async function editorData(locale: Locale, items: { productId: string | null }[] = []) {
  // A product no longer sold stays in the list for the orders that have it.
  const keep = items.flatMap((i) => i.productId ?? []);
  const [products, fees, levels] = await Promise.all([
    db.product.findMany({
      where: { OR: [{ active: true }, { id: { in: keep } }] },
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

type Item = { id: string; productId: string | null; productName: string; variantId: string | null; quantity: number; unitPrice: number };

/** The products of an order as the editor starts with them, and their price. */
export function editedItems(items: Item[], subtotal: number): { lines: EditorLine[]; subtotal: number } {
  return {
    subtotal,
    lines: groupItems(items).map((g) => ({
      ref: g[0].id,
      name: g[0].productName,
      productId: g[0].productId ?? "",
      quantity: g.reduce((n, i) => n + i.quantity, 0),
      variantIds: g.flatMap((i) => Array<string>(i.quantity).fill(i.variantId ?? "")),
      unitPrice: g[0].unitPrice,
    })),
  };
}
