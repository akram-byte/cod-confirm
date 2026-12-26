/*
 * Sizes, colours and quantity offers. No database here: used by the order forms and the server.
 */

export type Variant = { id: string; size: string; color: string };
export type Offer = { quantity: number; total: number };

/** "42 / Noir", or "" for a product without sizes and colours. */
export const variantText = (v: { size: string; color: string }) => [v.size, v.color].filter(Boolean).join(" / ");

/** Name written on the order, the label and the courier's parcel: "Baskets (42 / Noir)". */
export function itemName(name: string, v?: { size: string; color: string } | null) {
  const text = v ? variantText(v) : "";
  return text ? `${name} (${text})` : name;
}

/** The product is sold in sizes or colours, so one must be picked. */
export const hasOptions = (variants: { size: string; color: string }[]) => variants.some((v) => v.size || v.color);

/** Different values in the order the seller wrote them. */
export const sizesOf = (variants: { size: string }[]) => [...new Set(variants.map((v) => v.size))].filter(Boolean);
export const colorsOf = (variants: { color: string }[]) => [...new Set(variants.map((v) => v.color))].filter(Boolean);

/**
 * Price of `quantity` pieces with the offers: the cheapest way to add them up.
 * 2 for 5000 and 2900 each → 3 pieces = 7900.
 */
export function priceFor(unitPrice: number, offers: Offer[], quantity: number) {
  const best = [0];
  for (let n = 1; n <= quantity; n++) {
    best[n] = best[n - 1] + unitPrice;
    for (const o of offers) if (o.quantity <= n) best[n] = Math.min(best[n], best[n - o.quantity] + o.total);
  }
  return best[quantity];
}

/** The products of an order: pieces of one product at one price go together. A product no longer sold stands alone. */
export function groupItems<T extends { id: string; productId: string | null; unitPrice: number }>(items: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const i of items) {
    const key = i.productId ? `${i.productId}|${i.unitPrice}` : i.id;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  return [...groups.values()];
}

/**
 * Price of all the products of an order. `saved`: the price it already has, for `count` products. While
 * those stay as they were (`same`), their price stays too, with its offer or store discount, and new
 * products are added to it.
 */
export function linesTotal(lines: { unitPrice: number; offers: Offer[]; quantity: number; same: boolean }[], saved?: { count: number; subtotal: number }) {
  const keep = !!saved && saved.count > 0 && lines.filter((l) => l.same).length === saved.count;
  return lines.reduce((n, l) => (keep && l.same ? n : n + priceFor(l.unitPrice, l.offers, l.quantity)), keep ? saved.subtotal : 0);
}

const COLORS: [RegExp, string][] = [
  [/noir|black|أسود|اسود|كحل/, "#111111"],
  [/blanc|white|أبيض|ابيض/, "#ffffff"],
  [/bordeaux|خمري|عنابي/, "#6d1f2f"],
  [/rouge|\bred\b|أحمر|احمر/, "#c62828"],
  [/marine|navy|نيلي/, "#1b2a4a"],
  [/ciel|سماوي/, "#8ec5e8"],
  [/bleu|blue|أزرق|ازرق/, "#1f5fbf"],
  [/kaki|khaki|كاكي/, "#6b6b3a"],
  [/vert|green|أخضر|اخضر/, "#2e7d4f"],
  [/jaune|yellow|أصفر|اصفر/, "#f0c419"],
  [/orange|برتقالي/, "#ef7d1a"],
  [/rose|pink|وردي|زهري/, "#e88fb0"],
  [/violet|mauve|purple|بنفسجي|موف/, "#7b4fa3"],
  [/marron|brown|بني/, "#6f4a2f"],
  [/beige|بيج/, "#dcc9a6"],
  [/camel|جملي/, "#b98a55"],
  [/gris|gr[ea]y|رمادي|قري/, "#8a8f94"],
  [/argent|silver|فضي/, "#c4c8cc"],
  [/dor[eé]|gold|ذهبي/, "#cda434"],
];

/** A swatch for the usual colour names in French, Arabic or English; null when we don't know it. */
export function colorHex(name: string) {
  const n = name.toLowerCase();
  return COLORS.find(([re]) => re.test(n))?.[1] ?? null;
}
