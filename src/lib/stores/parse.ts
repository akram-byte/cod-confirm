import { OLD_WILAYA, WILAYAS, type Wilaya } from "@/lib/algeria";
import { NO_AD, adFromUrl, cleanAdName, type AdSource } from "@/lib/campaign";
import { normalizePhone } from "@/lib/phone";

/*
 * Orders sent by an online store (Shopify, WooCommerce), read into one shape. No database here,
 * so it can be tested on its own. Store addresses are free text: the wilaya and commune are
 * matched by code or name (French or Arabic); when that fails the order is still saved, flagged
 * "check the address", because the caller confirms every order by phone anyway.
 */

/** options: the size and colour as the store names them, e.g. ["42", "Noir"]. */
export type StoreItem = { name: string; options: string[]; sku: string; quantity: number; unitPrice: number };

export type StoreOrder = {
  externalId: string;
  name: string;
  phone: string; // 0XXXXXXXXX when it could be read, else the raw text
  wilayaText: string;
  communeText: string;
  address: string;
  desk: boolean; // the shipping method looks like a stop desk
  shippingFee: number; // DZD
  total: number; // DZD
  items: StoreItem[];
  note: string;
  ad: AdSource;
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
/** "2900.00" → 2900. Store amounts are in the store currency, DZD for an Algerian store. */
const dzd = (v: unknown) => {
  const n = Number(str(v));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

/** Lowercase, no accents or harakat, one form of alef / ta marbuta / ya, letters and digits only. */
export function norm(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670]/g, "")
    .toLowerCase()
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^a-z0-9\u0621-\u064a]/g, "");
}

/**
 * Same, looser: no "el" / "al" words or Arabic article, "Ezzouar" = "El Zouar" (assimilated article),
 * double letters as one ("Annaba" = "Anaba"). "Bab El Oued" = "Bab Oued", "الشلف" = "شلف".
 */
function loose(s: string) {
  return norm(
    s
      .split(/[\s\-'’]+/)
      .filter((w) => !/^(el|al|e|l)$/i.test(w))
      .map((w) => w.replace(/^ال(?=..)/, "").replace(/^e([^aeiouy\s])\1/i, "$1"))
      .join(" "),
  ).replace(/(.)\1+/g, "$1");
}

const sameName = (a: string, b: string) => !!a && !!b && (norm(a) === norm(b) || loose(a) === loose(b));

/** Fields custom checkout apps add (Shopify note_attributes, WooCommerce meta_data), by what their name means. */
function extraField(rows: Obj[], words: string[], keyName: string, valueName: string) {
  for (const r of rows) {
    const key = norm(str(r[keyName]));
    if (key && words.some((w) => key.includes(w))) {
      const v = str(r[valueName]);
      if (v) return v;
    }
  }
  return "";
}

const WILAYA_WORDS = ["wilaya", "ولايه", "province", "state", "region"];
const COMMUNE_WORDS = ["commune", "بلديه", "baladia", "baladiya", "city", "ville", "daira"];
const PHONE_WORDS = ["phone", "tel", "mobile", "هاتف", "رقم"];
const ADDRESS_WORDS = ["address", "adresse", "عنوان"];
const DESK_WORDS = ["bureau", "desk", "stop", "agence", "relais", "pointderetrait", "مكتب"];

function readPhone(candidates: string[]) {
  for (const c of candidates) {
    const p = normalizePhone(c);
    if (p) return p;
  }
  return candidates.find(Boolean) ?? "";
}

export const isDesk = (titles: string[]) => titles.some((t) => DESK_WORDS.some((w) => norm(t).includes(w)));
const joinName = (...parts: string[]) => parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();

/** Shopify "orders/create" webhook body (Admin API order). */
export function parseShopify(body: unknown): StoreOrder | null {
  const o = obj(body);
  const id = str(o.id);
  if (!id) return null;
  const ship = obj(o.shipping_address);
  const bill = obj(o.billing_address);
  const cust = obj(o.customer);
  const attrs = list(o.note_attributes);
  const extra = (words: string[]) => extraField(attrs, words, "name", "value");
  const lines = list(o.shipping_lines);
  const shippingSet = obj(obj(o.total_shipping_price_set).shop_money).amount;

  return {
    externalId: id,
    name: joinName(str(ship.first_name), str(ship.last_name)) || str(ship.name) || joinName(str(bill.first_name), str(bill.last_name)) || joinName(str(cust.first_name), str(cust.last_name)),
    phone: readPhone([str(ship.phone), str(bill.phone), str(o.phone), str(cust.phone), extra(PHONE_WORDS)]),
    wilayaText: str(ship.province_code) || str(ship.province) || str(bill.province) || extra(WILAYA_WORDS),
    communeText: str(ship.city) || str(bill.city) || extra(COMMUNE_WORDS),
    address: joinName(str(ship.address1), str(ship.address2)) || extra(ADDRESS_WORDS),
    desk: isDesk(lines.map((l) => str(l.title) || str(l.code))),
    shippingFee: shippingSet !== undefined ? dzd(shippingSet) : lines.reduce((s, l) => s + dzd(l.price), 0),
    total: dzd(o.total_price),
    items: list(o.line_items).map((l) => ({
      name: str(l.title) || str(l.name),
      options: str(l.variant_title).split(" / ").map((s) => s.trim()).filter((s) => s && s !== "Default Title"),
      sku: str(l.sku),
      quantity: Math.max(1, Math.round(Number(l.quantity) || 1)),
      unitPrice: dzd(l.price),
    })),
    note: str(o.note),
    ad: adFromUrl(str(o.landing_site)), // first page of the visit, with its utm_…
  };
}

/** WooCommerce 8.5+ keeps the utm_… of the visit in the order's meta data ("Order attribution"). */
function wooAd(meta: Obj[]): AdSource {
  const of = (key: string) => cleanAdName(str(meta.find((m) => str(m.key) === `_wc_order_attribution_${key}`)?.value));
  const campaign = of("utm_campaign");
  return campaign ? { campaign, adName: of("utm_content") } : NO_AD;
}

/** WooCommerce "order.created" webhook body (REST API v3 order). */
export function parseWoo(body: unknown): StoreOrder | null {
  const o = obj(body);
  const id = str(o.id);
  if (!id) return null;
  const ship = obj(o.shipping);
  const bill = obj(o.billing);
  const meta = list(o.meta_data);
  const extra = (words: string[]) => extraField(meta, words, "key", "value");
  const lines = list(o.shipping_lines);

  return {
    externalId: id,
    name: joinName(str(ship.first_name), str(ship.last_name)) || joinName(str(bill.first_name), str(bill.last_name)),
    phone: readPhone([str(ship.phone), str(bill.phone), extra(PHONE_WORDS)]),
    wilayaText: str(ship.state) || str(bill.state) || extra(WILAYA_WORDS),
    communeText: str(ship.city) || str(bill.city) || extra(COMMUNE_WORDS),
    address: joinName(str(ship.address_1), str(ship.address_2)) || joinName(str(bill.address_1), str(bill.address_2)) || extra(ADDRESS_WORDS),
    desk: isDesk(lines.map((l) => str(l.method_title) || str(l.method_id))),
    shippingFee: dzd(o.shipping_total),
    total: dzd(o.total),
    items: list(o.line_items).map((l) => {
      const quantity = Math.max(1, Math.round(Number(l.quantity) || 1));
      // A variation is named "Baskets - 42, Noir"; the product's own name and the choices come apart.
      const options = Number(l.variation_id) > 0 ? list(l.meta_data).filter((m) => str(m.key) && !str(m.key).startsWith("_")).map((m) => str(m.display_value) || str(m.value)).filter(Boolean) : [];
      return { name: str(l.parent_name) || str(l.name), options, sku: str(l.sku), quantity, unitPrice: dzd(l.price) || Math.round(dzd(l.total) / quantity) };
    }),
    note: str(o.customer_note),
    ad: wooAd(meta),
  };
}

export type Place = { wilayaCode: number; communeId: number; communeName: string; matched: boolean };

/** Our size / colour for the options of a store line: every option must match one, in any order. */
export function matchVariant<V extends { size: string; color: string; active: boolean }>(options: string[], variants: V[]): V | undefined {
  const given = options.map(norm).filter(Boolean);
  const of = (v: V) => [v.size, v.color].filter(Boolean).map(norm);
  return variants.find((v) => v.active && of(v).every((x) => given.includes(x)) && (of(v).length > 0 || !variants.some((x) => x.active && of(x).length > 0)));
}

/** Wilaya code from "DZ-16", "16", "16 - Alger", or a wilaya name. */
export function findWilaya(text: string): Wilaya | undefined {
  const m = text.match(/(?:^|\D)(\d{1,2})(?:\D|$)/);
  if (m) {
    const w = WILAYAS.find((x) => x.code === Number(m[1]));
    if (w) return w;
  }
  const name = text.replace(/^[A-Z]{2}-/, "").replace(/^\d+\s*[-–.]\s*/, "");
  return WILAYAS.find((w) => sameName(name, w.nameFr) || sameName(name, w.nameAr));
}

function communeIn(w: Wilaya, text: string) {
  return w.communes.find((c) => sameName(text, c.nameFr) || sameName(text, c.nameAr));
}

/**
 * Our wilaya and commune for a store address. A commune now in one of the 2026 wilayas is found
 * even when the store still lists the old wilaya. Not matched → the wilaya's first commune (or
 * the fallback wilaya), and matched: false so the order is flagged for the call.
 */
export function matchPlace(wilayaText: string, communeText: string, fallbackWilaya: number): Place {
  const w = findWilaya(wilayaText);
  if (w && communeText) {
    const split = WILAYAS.filter((x) => OLD_WILAYA[x.code] === w.code);
    for (const x of [w, ...split]) {
      const c = communeIn(x, communeText);
      if (c) return { wilayaCode: x.code, communeId: c.id, communeName: c.nameAr, matched: true };
    }
  }
  if (!w && communeText) {
    // No wilaya given: a commune name found in one wilaya only is enough.
    const found = WILAYAS.flatMap((x) => {
      const c = communeIn(x, communeText);
      return c ? [{ x, c }] : [];
    });
    if (found.length === 1) return { wilayaCode: found[0].x.code, communeId: found[0].c.id, communeName: found[0].c.nameAr, matched: true };
  }
  const fw = w ?? WILAYAS.find((x) => x.code === fallbackWilaya) ?? WILAYAS.find((x) => x.code === 16)!;
  const first = fw.communes[0];
  return { wilayaCode: fw.code, communeId: first.id, communeName: first.nameAr, matched: false };
}
