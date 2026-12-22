import "server-only";
import { getWilaya } from "@/lib/algeria";
import { normName, type Courier, type CreateResult, type Desk, type ParcelState } from "./types";
import { homeWilayaCode, makeMatcher } from "./match";
import type { CourierConfig, CourierKeys } from "./config";

/*
 * Yalidine API v1 (https://api.yalidine.app/v1), keys from yalidine.app → Développement
 * (Settings → Connectors: API ID + API token, and the wilaya the seller ships from).
 * Field names follow the official API as used by the community SDKs; check them
 * against a real account before the first live shipment.
 *
 * Money: `price` is what the courier collects. We send the order total (product +
 * delivery fee the customer was quoted) with `freeshipping: true`, so the courier
 * collects exactly that amount and takes its fee out of the seller's payout.
 */

const BASE = "https://api.yalidine.app/v1";
const CHUNK = 50;

type Page<T> = { has_more: boolean; data: T[] };
type YWilaya = { id: number; name: string };
type YCommune = { id: number; name: string; wilaya_id: number };
type YCenter = { center_id: number; name: string; address: string; wilaya_id: number };
type YCreate = Record<string, { success: boolean; order_id: string; tracking: string | null; label: string | null; message?: string }>;
type YParcel = { tracking: string; last_status: string };

function headers(k: CourierKeys) {
  if (!k.apiId || !k.apiToken) throw new Error("Yalidine: API ID / API token manquants (Paramètres → Société de livraison)");
  return { "X-API-ID": k.apiId, "X-API-TOKEN": k.apiToken, "Content-Type": "application/json" };
}

async function call<T>(k: CourierKeys, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { ...init, headers: headers(k), signal: AbortSignal.timeout(20_000), cache: "no-store" });
  if (res.status === 401 || res.status === 403) throw new Error("Yalidine: clés API refusées");
  if (res.status === 429) {
    // Also how Yalidine says "API access disabled due to repeated quota violations".
    const why = ((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message;
    throw new Error(`Yalidine: trop de requêtes, réessayez dans une minute${why ? ` (${why.slice(0, 120)})` : ""}`);
  }
  if (!res.ok) throw new Error(`Yalidine HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<T>;
}

async function all<T>(k: CourierKeys, path: string, params: Record<string, string | number>): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; page <= 20; page++) {
    const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([key, v]) => [key, String(v)])), page: String(page), page_size: "1000" });
    const r = await call<Page<T>>(k, `${path}?${q}`);
    out.push(...r.data);
    if (!r.has_more) break;
  }
  return out;
}

// Reference lists change rarely and are the same for every account: keep them for the life of the server process.
// All communes come in one paged call (about 1,500 rows), so matching needs no call per wilaya.
let wilayasCache: Promise<YWilaya[]> | null = null;
let communesCache: Promise<YCommune[]> | null = null;

function yWilayas(k: CourierKeys) {
  wilayasCache ??= all<YWilaya>(k, "/wilayas/", {}).catch((e) => {
    wilayasCache = null;
    throw e;
  });
  return wilayasCache;
}

function yCommunes(k: CourierKeys) {
  communesCache ??= all<YCommune>(k, "/communes/", {}).catch((e) => {
    communesCache = null;
    throw e;
  });
  return communesCache;
}

const DELIVERED = new Set(["livre"]);
const RETURNED = new Set(["retourneauvendeur"]);

export function yalidineCourier(cfg: CourierConfig): Courier {
  const k = cfg.keys;
  const match = makeMatcher<number, number>({
    wilayas: () => yWilayas(k),
    communes: async () => (await yCommunes(k)).map((c) => ({ id: c.id, name: c.name, wilayaId: c.wilaya_id })),
  });

  async function desksIn(wilayaId: number): Promise<Desk[]> {
    const centers = await all<YCenter>(k, "/centers/", { wilaya_id: wilayaId });
    return centers.map((c) => ({ id: String(c.center_id), name: c.name, address: c.address }));
  }

  return {
    name: "yalidine",
    label: "Yalidine",

    async createParcels(parcels) {
      const from = getWilaya(cfg.fromWilaya);
      if (!from) throw new Error("Yalidine: choisissez la wilaya d'expédition (Paramètres → Société de livraison)");
      const fromY = await match.wilayaFor(from.code, from.nameFr);

      const results: CreateResult[] = [];
      for (let i = 0; i < parcels.length; i += CHUNK) {
        const chunk = parcels.slice(i, i + CHUNK);
        const body = [];
        const sendable: typeof chunk = [];
        for (const p of chunk) {
          const place = await match.resolve(p.wilayaCode, p.wilayaName, p.communeName);
          if (!place) {
            results.push({ orderId: p.orderId, ok: false, message: `Commune inconnue chez Yalidine: ${p.communeName}` });
            continue;
          }
          sendable.push(p);
          body.push({
            order_id: p.orderId,
            from_wilaya_name: fromY?.name ?? from.nameFr,
            firstname: p.firstname,
            familyname: p.familyname,
            contact_phone: p.phone,
            address: p.address || p.communeName,
            to_commune_name: place.commune.name,
            to_wilaya_name: place.wilaya.name,
            product_list: p.products,
            price: p.amount,
            do_insurance: false,
            declared_value: p.amount,
            length: 10,
            width: 10,
            height: 10,
            weight: 1,
            freeshipping: true,
            is_stopdesk: p.stopDeskId !== null,
            ...(p.stopDeskId !== null && { stopdesk_id: Number(p.stopDeskId) }),
            has_exchange: false,
          });
        }
        if (sendable.length === 0) continue;
        try {
          const res = await call<YCreate>(k, "/parcels/", { method: "POST", body: JSON.stringify(body) });
          for (const p of sendable) {
            const r = res[p.orderId];
            results.push(
              r?.success && r.tracking
                ? { orderId: p.orderId, ok: true, tracking: r.tracking, labelUrl: r.label ?? null }
                : { orderId: p.orderId, ok: false, message: r?.message || "Refusé par Yalidine" },
            );
          }
        } catch (e) {
          const message = e instanceof Error ? e.message : "Yalidine error";
          for (const p of sendable) results.push({ orderId: p.orderId, ok: false, message });
        }
      }
      return results;
    },

    async getStates(parcels) {
      const out: ParcelState[] = [];
      for (let i = 0; i < parcels.length; i += CHUNK) {
        const trackings = parcels.slice(i, i + CHUNK).map((p) => p.tracking);
        const rows = await all<YParcel>(k, "/parcels/", { tracking: trackings.join(","), fields: "tracking,last_status" });
        for (const r of rows) {
          const key = normName(r.last_status ?? "");
          out.push({
            tracking: r.tracking,
            status: r.last_status,
            outcome: DELIVERED.has(key) ? "DELIVERED" : RETURNED.has(key) ? "RETURNED" : null,
          });
        }
      }
      return out;
    },

    async getDesks(wilayaCode, wilayaName): Promise<Desk[]> {
      const out: Desk[] = [];
      for (const w of await match.wilayasFor(wilayaCode, wilayaName)) out.push(...(await desksIn(w.id)));
      return out;
    },

    async check() {
      wilayasCache = communesCache = null;
      const r = await match.check(async (w) => (await desksIn(w.id)).length, homeWilayaCode(cfg.fromWilaya));
      return { courier: "Yalidine", ...r };
    },
  };
}
