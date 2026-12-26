import "server-only";
import {
  courierLabelPath,
  normName,
  type Courier,
  type CreateResult,
  type Desk,
  type ParcelState,
} from "./types";
import { homeWilayaCode, makeMatcher } from "./match";
import type { CourierConfig, CourierKeys } from "./config";

/*
 * EcoTrack: one platform many Algerian couriers run on (DHD, Anderson, World Express, Golivri,
 * Negmar, Rocket, Speed Delivery…). Every courier has its own host (https://<name>.ecotrack.dz)
 * and gives the seller one API token in its EcoTrack dashboard. One adapter covers them all,
 * with three keys in Settings → Delivery companies:
 *   name  = the courier's name shown in the app, e.g. "DHD"
 *   url   = the courier's host, e.g. https://golivri.ecotrack.dz (known couriers: fields.ts)
 *   token = the token (ask the courier to switch API access on if it is missing)
 *
 * There is no official public API reference. Confirmed by two open-source clients:
 * Bearer auth, GET api/v1/get/wilayas, POST api/v1/create/order (fields below),
 * GET api/v1/get/order/label?tracking= (PDF bytes). NOT confirmed: the commune list and
 * the tracking endpoint, so their answers are read loosely. Check them on a real account
 * (Settings → Delivery companies → Check connection, then one test parcel) before the first live shipment.
 *
 * EcoTrack still uses the 58-wilaya list; communes of the new 2026 wilayas are found by name
 * (see match.ts). There is no bulk create (one call per parcel) and no named stop desk list:
 * a desk parcel is sent to the desk's commune with stop_desk = 1, so our "desk" is a commune
 * the courier marks as having a stop desk (id "<courier wilaya id>:<commune name>").
 */

const CONCURRENCY = 3;

type EWilaya = {
  wilaya_id?: number | string;
  id?: number | string;
  wilaya_name?: string;
  name?: string;
  nom?: string;
};
type ECommune = {
  nom?: string;
  name?: string;
  commune_name?: string;
  wilaya_id?: number | string;
  code_wilaya?: number | string;
  has_stop_desk?: number | string | boolean;
};
type ECreate = {
  success?: boolean;
  message?: string;
  tracking?: string;
  data?: { tracking?: string };
  order?: { tracking?: string };
};
type EActivity = {
  status?: string;
  event?: string;
  event_key?: string;
  date?: string;
};
type ETracking = {
  status?: string;
  last_status?: string;
  activity?: EActivity[];
  data?: { status?: string; activity?: EActivity[] };
};

type Conn = { url: string; token: string; name: string };

/** The courier's host, token and name from Settings → Delivery companies. */
function conn(k: CourierKeys): Conn {
  const name = k.name?.trim() || "EcoTrack";
  // DHD moved: its old address redirects, and a redirect drops the token.
  const url = k.url?.trim().replace(/\/+$/, "").replace(/^https:\/\/dhd\.ecotrack\.dz$/i, "https://platform.dhd-dz.com");
  const token = k.token?.trim();
  if (!url || !token)
    throw new Error(
      `${name}: adresse / token manquants (Paramètres → Société de livraison)`,
    );
  if (!url.startsWith("https://"))
    throw new Error(`${name}: l'adresse doit commencer par https://`);
  return { url, token, name };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One API call. Retries once after a short pause when the courier says "too many requests". */
async function request(
  c: Conn,
  path: string,
  init: { method?: string; body?: unknown } = {},
  retry = true,
): Promise<Response> {
  const res = await fetch(`${c.url}/api/v1/${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${c.token}`,
      Accept: "application/json",
      ...(init.body !== undefined && { "Content-Type": "application/json" }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  }).catch((e) => {
    throw new Error(
      `${c.name}: connexion impossible à ${c.url} (vérifiez l'adresse)`,
      { cause: e },
    );
  });
  if (res.status === 429 && retry) {
    await sleep(2_000);
    return request(c, path, init, false);
  }
  return res;
}

async function call<T>(
  c: Conn,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await request(c, path, init);
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}
  if (res.status === 401 || res.status === 403)
    throw new Error(
      `${c.name}: token refusé (demandez à ${c.name} d'activer l'accès API)`,
    );
  if (res.status === 404 && path.startsWith("get/"))
    throw new Error(`${c.name}: aucune plateforme EcoTrack à ${c.url} (vérifiez l'adresse)`);
  if (res.status === 429)
    throw new Error(`${c.name}: trop de requêtes, réessayez dans une minute`);
  if (!res.ok) {
    const m = (json as { message?: string } | null)?.message;
    throw new Error(
      `${c.name} HTTP ${res.status}: ${(m || text).slice(0, 200)}`,
    );
  }
  return json as T;
}

/** Lists come back as a plain array, as { data: [...] }, or as an object keyed by id. */
function rows<T>(json: unknown): T[] {
  if (Array.isArray(json)) return json as T[];
  if (json && typeof json === "object") {
    const d = (json as { data?: unknown }).data;
    if (Array.isArray(d)) return d as T[];
    return Object.values(json).filter((v) => v && typeof v === "object") as T[];
  }
  return [];
}

const truthy = (v: unknown) => v === true || v === 1 || v === "1";

// Reference lists change rarely: keep them for the life of the server process, per courier host
// (each EcoTrack courier has its own list).
type CW = { id: number; code: number; name: string };
type CC = { id: string; name: string; wilayaId: number; desk: boolean };
const wilayasCache = new Map<string, Promise<CW[]>>();
const communesCache = new Map<string, Promise<CC[]>>();

function cached<T>(
  map: Map<string, Promise<T>>,
  key: string,
  load: () => Promise<T>,
) {
  let p = map.get(key);
  if (!p) {
    p = load().catch((e) => {
      map.delete(key);
      throw e;
    });
    map.set(key, p);
  }
  return p;
}

function eWilayas(c: Conn) {
  return cached(wilayasCache, c.url, async () =>
    rows<EWilaya>(await call<unknown>(c, "get/wilayas"))
      .map((w) => ({
        id: Number(w.wilaya_id ?? w.id),
        name: w.wilaya_name ?? w.name ?? w.nom ?? "",
      }))
      .filter((w) => Number.isInteger(w.id) && w.name)
      .map((w) => ({ ...w, code: w.id })),
  );
}

function eCommunes(c: Conn) {
  return cached(communesCache, c.url, async () =>
    rows<ECommune>(await call<unknown>(c, "get/communes"))
      .map((r) => {
        const name = r.nom ?? r.name ?? r.commune_name ?? "";
        const wilayaId = Number(r.wilaya_id ?? r.code_wilaya);
        return {
          id: `${wilayaId}:${name}`,
          name,
          wilayaId,
          desk: truthy(r.has_stop_desk),
        };
      })
      .filter((r) => r.name && Number.isInteger(r.wilayaId)),
  );
}

/** Communes of one EcoTrack wilaya where the courier has a stop desk. The desk id is "<wilaya id>:<commune name>". */
async function desksIn(c: Conn, wilayaId: number): Promise<Desk[]> {
  const communes = await eCommunes(c);
  return communes
    .filter((r) => r.wilayaId === wilayaId && r.desk)
    .map((r) => ({ id: r.id, name: r.name, address: "" }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** "16:Bab Ezzouar" → the courier wilaya and commune the desk parcel is sent to. */
function parseDesk(id: string): { wilayaId: number; commune: string } | null {
  const i = id.indexOf(":");
  const wilayaId = Number(id.slice(0, i));
  const commune = id.slice(i + 1);
  return i > 0 && Number.isInteger(wilayaId) && commune
    ? { wilayaId, commune }
    : null;
}

/** Runs `fn` over the items a few at a time, keeping the order. */
async function pool<T, R>(
  items: T[],
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker),
  );
  return out;
}

/** Final outcome from the courier's status text ("Livré", "Retourné au vendeur"…). "En retour" is not final. */
export function ecotrackOutcome(status: string): ParcelState["outcome"] {
  const key = normName(status);
  if (
    key.startsWith("livre") ||
    key === "delivered" ||
    key.startsWith("encaisse") ||
    key.startsWith("paye")
  )
    return "DELIVERED";
  if (
    key.startsWith("retourne") ||
    key === "returned" ||
    key.startsWith("returnedto")
  )
    return "RETURNED";
  return null;
}

export function ecotrackCourier(cfg: CourierConfig): Courier {
  const label = cfg.keys.name?.trim() || "EcoTrack";
  const c = () => conn(cfg.keys);
  const match = makeMatcher<string, number>({
    wilayas: () => eWilayas(c()),
    communes: () => eCommunes(c()),
  });
  return {
    name: "ecotrack",
    label,

    async createParcels(parcels) {
      const name = label;
      return pool(parcels, async (p): Promise<CreateResult> => {
        // A desk parcel goes to the desk's commune; the customer's own commune does not matter.
        const desk = p.stopDeskId !== null;
        const deskPlace = desk ? parseDesk(p.stopDeskId!) : null;
        if (desk && !deskPlace)
          return {
            orderId: p.orderId,
            ok: false,
            message: `Bureau inconnu chez ${name}: ${p.stopDeskId}`,
          };
        const place = deskPlace
          ? null
          : await match.resolve(p.wilayaCode, p.wilayaName, p.communeName);
        if (!deskPlace && !place)
          return {
            orderId: p.orderId,
            ok: false,
            message: `Commune inconnue chez ${name}: ${p.communeName}`,
          };
        try {
          const r = await call<ECreate>(c(), "create/order", {
            method: "POST",
            body: {
              reference: p.orderId,
              nom_client: `${p.firstname} ${p.familyname}`.trim().slice(0, 255),
              telephone: p.phone,
              adresse: (p.address || p.communeName).slice(0, 255),
              code_wilaya: deskPlace ? deskPlace.wilayaId : place!.wilaya.id,
              commune: deskPlace ? deskPlace.commune : place!.commune.name,
              montant: p.amount,
              produit: p.products.slice(0, 255),
              type: 1, // 1 = delivery
              stop_desk: desk ? 1 : 0,
            },
          });
          const tracking =
            r?.tracking ?? r?.data?.tracking ?? r?.order?.tracking;
          if (r?.success === false || !tracking)
            return {
              orderId: p.orderId,
              ok: false,
              message: r?.message || `Refusé par ${name}`,
            };
          return {
            orderId: p.orderId,
            ok: true,
            tracking,
            labelUrl: courierLabelPath(tracking),
          };
        } catch (e) {
          return {
            orderId: p.orderId,
            ok: false,
            message: e instanceof Error ? e.message : `${name} error`,
          };
        }
      });
    },

    async getStates(parcels) {
      // One call per parcel; a parcel that fails to load is skipped and read again next time.
      // When every one fails, the courier is not answering: say so instead of "nothing changed".
      let errors = 0;
      let lastError: unknown;
      const states = await pool(
        parcels,
        async (p): Promise<ParcelState | null> => {
          try {
            const r = await call<ETracking>(
              c(),
              `get/tracking/info?tracking=${encodeURIComponent(p.tracking)}`,
            );
            const activity = r?.activity ?? r?.data?.activity ?? [];
            const last = activity.at(-1);
            const status =
              r?.status ??
              r?.last_status ??
              r?.data?.status ??
              last?.status ??
              last?.event ??
              "";
            return status
              ? {
                  tracking: p.tracking,
                  status,
                  outcome: ecotrackOutcome(status),
                }
              : null;
          } catch (e) {
            console.error(`${label} tracking failed`, p.tracking, e);
            errors++;
            lastError = e;
            return null;
          }
        },
      );
      if (parcels.length > 0 && errors === parcels.length) throw lastError;
      return states.filter((s): s is ParcelState => s !== null);
    },

    async getDesks(wilayaCode, wilayaName): Promise<Desk[]> {
      const out: Desk[] = [];
      for (const w of await match.wilayasFor(wilayaCode, wilayaName))
        out.push(...(await desksIn(c(), w.id)));
      return out;
    },

    async check() {
      wilayasCache.delete(c().url);
      communesCache.delete(c().url);
      const r = await match.check(
        async (w) => (await desksIn(c(), w.id)).length,
        homeWilayaCode(cfg.fromWilaya),
      );
      return { courier: label, ...r };
    },

    /** The courier's label PDF for one parcel (its URL needs the token, so the app serves it). */
    async getLabel(tracking) {
      const res = await request(
        c(),
        `get/order/label?tracking=${encodeURIComponent(tracking)}`,
      );
      if (!res.ok) throw new Error(`${label} label HTTP ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}
