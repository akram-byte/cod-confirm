import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { closeDrafts } from "@/lib/drafts";
import { feeTable } from "@/lib/orders";
import { findWilaya, isDesk, matchPlace, matchVariant, norm, type Place } from "@/lib/stores/parse";
import { newStoreProduct } from "@/lib/stores";
import { getCommune, getWilaya, wilayaLabel } from "@/lib/algeria";
import { itemName, priceFor } from "@/lib/variants";
import { Prisma } from "@/generated/prisma/client";
import type { Locale } from "@/i18n/config";
import { IMPORT_FIELDS, MAX_ROWS, readMoney, readPhone, readQuantity, type ImportField } from "./columns";

/** "Add it as a new product", chosen for a name we don't know. */
export const NEW_PRODUCT = "new";

export const importSchema = z.object({
  rows: z.array(z.object({ line: z.number().int().min(1), cells: z.array(z.string().max(300)).max(40) })).max(MAX_ROWS),
  columns: z.partialRecord(z.enum(IMPORT_FIELDS), z.number().int().min(0).max(39)),
  /** Product of every line, when the sheet has no product column. */
  productId: z.string().max(40),
  /** What the seller chose for names we don't know, by the text in the sheet. */
  products: z.record(z.string(), z.string().max(40)),
  wilayas: z.record(z.string(), z.number().int()),
  /** Phones corrected on the page, by line. */
  phones: z.record(z.string(), z.string().max(40)),
});
export type ImportInput = z.infer<typeof importSchema>;

export type ImportProblem = "phone" | "wilaya" | "product" | "quantity" | "price";
export type ImportWarning = "commune" | "fee";

export type PreviewRow = {
  line: number;
  name: string;
  phone: string; // as in the sheet when it can't be read
  place: string;
  product: string;
  quantity: number;
  total: number;
  problems: ImportProblem[];
  warnings: ImportWarning[];
  /** Order number already here with this phone and product, or 0 when it is twice in the file. */
  duplicate: number | null;
};
export type Preview = {
  rows: PreviewRow[];
  /** Names we don't know, with what will be done with them ("" = the seller must choose). */
  products: { text: string; count: number; value: string }[];
  wilayas: { text: string; count: number; value: number | null }[];
};

const productSelect = {
  id: true,
  name: true,
  price: true,
  cost: true,
  offers: { select: { quantity: true, total: true } },
  variants: { select: { id: true, size: true, color: true, active: true } },
} satisfies Prisma.ProductSelect;
type Product = Prisma.ProductGetPayload<{ select: typeof productSelect }>;

const DAY_MS = 24 * 60 * 60 * 1000;
const dupKey = (phone: string, product: string) => `${phone}|${product}`;

/** Reads every line of the sheet with the seller's choices. Nothing is saved. */
async function read(input: ImportInput) {
  const [known, fees] = await Promise.all([db.product.findMany({ select: productSelect, orderBy: { name: "asc" } }), feeTable()]);
  const byId = new Map(known.map((p) => [p.id, p]));
  const byName = new Map(known.map((p) => [norm(p.name), p]));
  const products = new Map<string, { text: string; count: number; value: string }>();
  const wilayas = new Map<string, { text: string; count: number; value: number | null }>();
  const places = new Map<string, Place>(); // the same place comes back on many lines

  /** Our product for the text of a line: same name, else the seller's choice, else a product whose name is in the text. */
  function productFor(text: string): Product | typeof NEW_PRODUCT | null {
    if (input.columns.product === undefined || !text) return byId.get(input.productId) ?? null;
    const exact = byName.get(norm(text));
    if (exact) return exact;
    let u = products.get(text);
    if (!u) {
      const near = known.filter((p) => norm(p.name).length >= 4 && norm(text).includes(norm(p.name))).sort((a, b) => b.name.length - a.name.length)[0];
      const chosen = input.products[text];
      u = { text, count: 0, value: chosen === NEW_PRODUCT || byId.has(chosen) ? chosen : (near?.id ?? NEW_PRODUCT) };
      products.set(text, u);
    }
    u.count++;
    return u.value === NEW_PRODUCT ? NEW_PRODUCT : byId.get(u.value)!;
  }

  function placeFor(wilayaText: string, communeText: string) {
    const fix = getWilaya(input.wilayas[wilayaText]);
    const key = JSON.stringify([wilayaText, communeText]);
    let place = places.get(key);
    if (!place) places.set(key, (place = matchPlace(fix ? String(fix.code) : wilayaText, communeText, 16)));
    const unknown = !place.matched && !fix && !findWilaya(wilayaText);
    if (unknown || fix) {
      const u = wilayas.get(wilayaText) ?? { text: wilayaText, count: 0, value: fix?.code ?? null };
      u.count++;
      wilayas.set(wilayaText, u);
    }
    return { place, unknown };
  }

  const rows = input.rows.map(({ line, cells }) => {
    const cell = (f: ImportField) => {
      const i = input.columns[f];
      return i === undefined ? "" : (cells[i] ?? "").trim();
    };
    const problems: ImportProblem[] = [];
    const warnings: ImportWarning[] = [];

    const phoneText = input.phones[line] ?? cell("phone");
    const phone = readPhone(phoneText);
    if (!phone) problems.push("phone");

    const { place, unknown } = placeFor(cell("wilaya"), cell("commune"));
    if (unknown) problems.push("wilaya");
    else if (!place.matched) warnings.push("commune");

    const productText = cell("product").slice(0, 100);
    const product = productFor(productText);
    if (!product) problems.push("product");
    const known = product && product !== NEW_PRODUCT ? product : null;

    const quantity = readQuantity(cell("quantity"));
    if (!quantity) problems.push("quantity");
    const pieces = quantity ?? 1;

    const desk = isDesk([cell("delivery")]);
    const table = fees[place.wilayaCode];
    const [price, sheetFee, sheetTotal] = [readMoney(cell("price")), readMoney(cell("fee")), readMoney(cell("total"))];
    const fee = sheetFee ?? (table ? (desk ? table.desk : table.home) : 0);
    if (sheetFee === undefined && !table && !unknown) warnings.push("fee");
    // The total to collect says it all; else the price of a piece; else our own price.
    const subtotal =
      sheetTotal != null ? sheetTotal - fee : price != null ? price * pieces : known ? priceFor(known.price, known.offers, pieces) : 0;
    const badMoney = price === null || sheetFee === null || sheetTotal === null || subtotal < 0 || (product === NEW_PRODUCT && subtotal === 0);
    if (badMoney) problems.push("price");
    const unitPrice = price != null && price * pieces === subtotal ? price : known && sheetTotal == null ? known.price : Math.round(Math.max(0, subtotal) / pieces);

    const options = [cell("size"), cell("color")];
    const variant = known ? matchVariant(options, known.variants) : undefined;
    const productName = itemName(known?.name ?? productText, variant ?? { size: options[0], color: options[1] });
    const name = [cell("name"), cell("firstName")].filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 80);
    // What the sheet says and we could not match, kept for the call.
    const notes = [
      place.matched ? "" : `Excel: ${[cell("wilaya"), cell("commune")].filter(Boolean).join(" / ") || "—"}`,
      known && productText && norm(productText) !== norm(known.name) ? `Excel: ${productText}` : "",
      cell("note"),
    ];
    return {
      line,
      name: name || phone || "—",
      phone: phone ?? phoneText,
      place,
      address: cell("address").slice(0, 200),
      desk,
      product,
      productText,
      productName,
      variantId: variant?.id ?? null,
      quantity: pieces,
      unitPrice,
      fee,
      subtotal: Math.max(0, subtotal),
      note: notes.filter(Boolean).join("\n").slice(0, 500),
      problems,
      warnings,
    };
  });
  return { rows, products: [...products.values()], wilayas: [...wilayas.values()] };
}

export async function previewImport(input: ImportInput, locale: Locale): Promise<Preview> {
  const r = await read(input);
  // The same file sent twice: the phone already has this product in the last 30 days.
  const phones = [...new Set(r.rows.filter((x) => !x.problems.includes("phone")).map((x) => x.phone))];
  const existing = await db.order.findMany({
    where: { phone: { in: phones }, status: { not: "CANCELLED" }, createdAt: { gte: new Date(Date.now() - 30 * DAY_MS) } },
    select: { number: true, phone: true, items: { select: { productId: true } } },
  });
  const here = new Map(existing.flatMap((o) => o.items.map((i) => [dupKey(o.phone, i.productId ?? ""), o.number] as const)));
  const seen = new Set<string>();

  return {
    products: r.products,
    wilayas: r.wilayas,
    rows: r.rows.map((x) => {
      const key = dupKey(x.phone, x.product && x.product !== NEW_PRODUCT ? x.product.id : norm(x.productText));
      const duplicate = here.get(key) ?? (seen.has(key) ? 0 : null);
      seen.add(key);
      const w = getWilaya(x.place.wilayaCode)!;
      const c = x.place.matched ? getCommune(x.place.wilayaCode, x.place.communeId) : null;
      return {
        line: x.line,
        name: x.name,
        phone: x.phone,
        place: x.problems.includes("wilaya") ? "" : [wilayaLabel(w, locale), c && (locale === "ar" ? c.nameAr : c.nameFr)].filter(Boolean).join(locale === "ar" ? "، " : ", "),
        product: x.productName,
        quantity: x.quantity,
        total: x.subtotal + x.fee,
        problems: x.problems,
        warnings: x.warnings,
        duplicate,
      };
    }),
  };
}

/**
 * Saves the lines without a problem as new orders to call, in the order of the sheet.
 * `batch` names the file: a line sent twice (double click, lost connection) makes one order.
 */
export async function saveImport(input: ImportInput, batch: string) {
  const rows = (await read(input)).rows.filter((r) => r.problems.length === 0);
  const ids = rows.map((r) => `import:${batch}:${r.line}`);
  const saved = await db.order.findMany({ where: { source: "MANUAL", externalId: { in: ids } }, select: { externalId: true } });
  const done = new Set(saved.map((o) => o.externalId));
  const created = new Map<string, { id: string; cost: number }>();

  for (const [n, r] of rows.entries()) {
    if (done.has(ids[n])) continue;
    let product: { id: string; cost: number };
    if (r.product === NEW_PRODUCT) {
      const key = norm(r.productText);
      product = created.get(key) ?? (await newStoreProduct(r.productText, r.unitPrice));
      created.set(key, product);
    } else product = r.product!;
    try {
      const order = await db.order.create({
        data: {
          customer: { connectOrCreate: { where: { phone: r.phone }, create: { phone: r.phone, name: r.name } } },
          customerName: r.name,
          phone: r.phone,
          wilayaCode: r.place.wilayaCode,
          communeId: r.place.communeId,
          communeName: r.place.communeName,
          address: r.address || null,
          deliveryType: r.desk ? "DESK" : "HOME",
          deliveryFee: r.fee,
          subtotal: r.subtotal,
          total: r.subtotal + r.fee,
          source: "MANUAL",
          externalId: ids[n],
          addressCheck: !r.place.matched,
          note: r.note || null,
          items: {
            create: {
              productId: product.id,
              variantId: r.variantId,
              productName: r.productName,
              quantity: r.quantity,
              unitPrice: r.unitPrice,
              unitCost: product.cost,
            },
          },
        },
        select: { id: true },
      });
      await closeDrafts(db, r.phone, product.id, order.id, "MANUAL").catch((e) => console.error("close drafts failed", e));
    } catch (e) {
      // The same line saved by another request at the same moment.
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    }
  }
  return rows.length;
}
