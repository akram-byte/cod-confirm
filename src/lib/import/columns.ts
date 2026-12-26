import { normalizePhone } from "@/lib/phone";
import { findWilaya, norm } from "@/lib/stores/parse";

/*
 * Reads a seller's own order sheet: which column is what, and phones and amounts as people type
 * them. No database here, so it can be tested on its own.
 */

/** What a column can hold, in the order shown on the import page. */
export const IMPORT_FIELDS = [
  "phone",
  "name",
  "firstName",
  "wilaya",
  "commune",
  "address",
  "delivery",
  "product",
  "size",
  "color",
  "quantity",
  "price",
  "fee",
  "total",
  "note",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
/** Column number of each field found in the sheet. */
export type Columns = Partial<Record<ImportField, number>>;

export type SheetRow = { line: number; cells: string[] };
export type SheetTab = { name: string; headers: string[]; rows: SheetRow[]; columns: Columns; cut: number };

/** Longest sheet read at once. */
export const MAX_ROWS = 2000;
/** Vercel refuses requests over 4.5 MB. */
export const MAX_FILE = 4 * 1024 * 1024;

// Tested in this order on the header after norm(): "Prix livraison" is a fee before it is a price,
// "Nom du produit" a product before it is a name.
const RULES: [ImportField | null, RegExp][] = [
  [null, /date|تاريخ|statut|status|^etat|حاله|tracking|suivi|تتبع|^n?(umero|um)?(de)?(la)?commande|^idcommande|رقمالطلب/],
  ["phone", /phone|^tel|tel$|telef|mobile|gsm|portable|whatsapp|هاتف|جوال|^numero(client)?$|^num$/],
  ["fee", /(frais|prix|tarif|cout|montant|fee|price|سعر|ثمن|مصاريف|تكلفه|حق).*(livraison|liv$|delivery|shipping|توصيل|شحن)|^frais|shipping/],
  ["address", /adres|address|عنوان/],
  ["quantity", /quant|qte|qty|كميه|عدد|nombre|^nb/],
  ["total", /total|montant|encaiss|^cod$|مجموع|مبلغ|اجمالي/],
  ["price", /prix|price|سعر|ثمن/],
  ["delivery", /livraison|delivery|stopdesk|توصيل/],
  ["product", /produit|product|article|منتج|منتوج|سلعه|designation|modele/],
  ["size", /taille|pointure|size|مقاس|قياس/],
  ["color", /couleur|colou?r|لون/],
  ["wilaya", /wilaya|ولايه|province/],
  ["commune", /commune|baladi|بلديه|city|ville|daira/],
  ["note", /note|remarque|comment|observation|ملاحظ/],
  ["firstName", /^prenom|^firstname|^اللقب/],
  ["name", /nom|name|client|customer|اسم|زبون|destinataire/],
];

function fieldOf(header: string): ImportField | null {
  const h = norm(header);
  return (h && RULES.find(([, re]) => re.test(h))?.[0]) || null;
}

/** Columns recognised by their title; the first one wins when two mean the same. */
export function matchHeaders(headers: string[]): Columns {
  const out: Columns = {};
  headers.forEach((h, i) => {
    const f = fieldOf(h);
    if (f && out[f] === undefined) out[f] = i;
  });
  return out;
}

const latinDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));

/** 0XXXXXXXXX from a cell: Excel drops the first 0, and some cells hold two numbers. */
export function readPhone(cell: string) {
  const text = latinDigits(cell);
  for (const part of [text, ...text.split(/[/,;|\n]|\s-\s|\s{2,}/)]) {
    const digits = part.replace(/[^\d+]/g, "");
    const phone = normalizePhone(/^[567]\d{8}$/.test(digits) ? `0${digits}` : digits.replace(/^(\+?|00)2130/, "0"));
    if (phone) return phone;
  }
  return null;
}

/** "2 900 DA", "2.900", "2900,00" → 2900. undefined: empty cell. null: not an amount. */
export function readMoney(cell: string): number | null | undefined {
  const text = latinDigits(cell).trim();
  if (!text) return undefined;
  const found = text.match(/\d[\d\s.,']*/);
  if (!found || text.startsWith("-")) return null;
  const n = Number(
    found[0]
      .replace(/[\s']/g, "")
      .replace(/[.,]+$/, "")
      .replace(/[.,]\d{1,2}$/, "")
      .replace(/[.,]/g, ""),
  );
  return n <= 10_000_000 ? n : null;
}

/** Pieces: empty = 1. null when it is not a number from 1 to 100. */
export function readQuantity(cell: string) {
  const text = latinDigits(cell).trim();
  if (!text) return 1;
  const n = Number(text.match(/\d+/)?.[0]);
  return n >= 1 && n <= 100 ? n : null;
}

/** Column where most of the first lines pass the test. */
function columnBy(rows: SheetRow[], width: number, test: (cell: string) => boolean) {
  const sample = rows.slice(0, 30);
  for (let i = 0; i < width; i++) {
    const filled = sample.filter((r) => r.cells[i]);
    if (filled.length > 0 && filled.filter((r) => test(r.cells[i])).length > filled.length / 2) return i;
  }
  return undefined;
}

/** One sheet of the file: finds the line with the titles, or guesses from the data when there is none. */
export function readTab(name: string, lines: SheetRow[]): SheetTab | null {
  const filled = lines.filter((r) => r.cells.some(Boolean));
  if (filled.length === 0) return null;
  const width = Math.min(40, Math.max(...filled.map((r) => r.cells.length)));
  const all = filled.map((r) => ({ line: r.line, cells: Array.from({ length: width }, (_, i) => (r.cells[i] ?? "").slice(0, 300)) }));

  let head = -1;
  let columns: Columns = {};
  for (let i = 0; i < Math.min(10, all.length); i++) {
    // A line with a phone in it is an order, even when a cell looks like a title.
    if (all[i].cells.some((c) => readPhone(c))) break;
    const found = matchHeaders(all[i].cells);
    if (Object.keys(found).length >= 2 && Object.keys(found).length > Object.keys(columns).length) [head, columns] = [i, found];
  }
  const data = all.slice(head + 1);
  const taken = () => Object.values(columns);
  columns.phone ??= columnBy(data, width, (c) => !!readPhone(c));
  if (columns.wilaya === undefined) {
    const w = columnBy(data, width, (c) => /\p{L}/u.test(c) && !!findWilaya(c));
    if (w !== undefined && !taken().includes(w)) columns.wilaya = w;
  }
  return {
    name,
    headers: head >= 0 ? all[head].cells : Array.from({ length: width }, () => ""),
    // The newest orders are at the bottom of a sheet.
    rows: data.slice(-MAX_ROWS),
    columns: JSON.parse(JSON.stringify(columns)),
    cut: Math.max(0, data.length - MAX_ROWS),
  };
}
