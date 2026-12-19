import "server-only";
import { normName, type Courier, type CreateResult, type Desk, type ParcelState } from "./types";
import { homeWilayaCode, makeMatcher } from "./match";

/*
 * EcoTrack: one platform many Algerian couriers run on (DHD, Anderson, World Express, Golivri,
 * Negmar, Rocket, Speed Delivery…). Every courier has its own host (https://<name>.ecotrack.dz)
 * and gives the seller one API token in its EcoTrack dashboard. One adapter covers them all:
 *   ECOTRACK_URL   = the courier's host, e.g. https://dhd.ecotrack.dz
 *   ECOTRACK_TOKEN = the token (ask the courier to switch API access on if it is missing)
 *   ECOTRACK_NAME  = the courier's name shown in the app, e.g. "DHD"
 *
 * There is no official public API reference. Confirmed by two open-source clients:
 * Bearer auth, GET api/v1/get/wilayas, POST api/v1/create/order (fields below),
 * GET api/v1/get/order/label?tracking= (PDF bytes). NOT confirmed: the commune list and
 * the tracking endpoint, so their answers are read loosely. Check them on a real account
 * (Settings → Courier → Check connection, then one test parcel) before the first live shipment.
 *
 * EcoTrack still uses the 58-wilaya list; communes of the new 2026 wilayas are found by name
 * (see match.ts). There is no bulk create (one call per parcel) and no named stop desk list:
 * a desk parcel is sent to the desk's commune with stop_desk = 1, so our "desk" is a commune
 * the courier marks as having a stop desk (id "<courier wilaya id>:<commune name>").
 */

const CONCURRENCY = 3;

type EWilaya = { wilaya_id?: number | string; id?: number | string; wilaya_name?: string; name?: string; nom?: string };
type ECommune = { nom?: string; name?: string; commune_name?: string; wilaya_id?: number | string; code_wilaya?: number | string; has_stop_desk?: number | string | boolean };
type ECreate = { success?: boolean; message?: string; tracking?: string; data?: { tracking?: string }; order?: { tracking?: string } };
type EActivity = { status?: string; event?: string; event_key?: string; date?: string };
type ETracking = { status?: string; last_status?: string; activity?: EActivity[]; data?: { status?: string; activity?: EActivity[] } };

function config() {
  const url = process.env.ECOTRACK_URL?.trim().replace(/\/+$/, "");
  const token = process.env.ECOTRACK_TOKEN?.trim();
  if (!url || !token) throw new Error("ECOTRACK_URL / ECOTRACK_TOKEN are not set");
  if (!url.startsWith("https://")) throw new Error("ECOTRACK_URL must start with https://");
  return { url, token };
}

function courierName() {
  return process.env.ECOTRACK_NAME?.trim() || "EcoTrack";
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One API call. Retries once after a short pause when the courier says "too many requests". */
async function request(path: string, init: { method?: string; body?: unknown } = {}, retry = true): Promise<Response> {
  const { url, token } = config();
  const res = await fetch(`${url}/api/v1/${path}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(init.body !== undefined && { "Content-Type": "application/json" }) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  }).catch((e) => {
    throw new Error(`${courierName()}: connexion impossible à ${url} (vérifiez ECOTRACK_URL)`, { cause: e });
  });
  if (res.status === 429 && retry) {
    await sleep(2_000);
    return request(path, init, false);
  }
  return res;
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await request(path, init);
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}
  const name = courierName();
  if (res.status === 401 || res.status === 403) throw new Error(`${name}: token refusé (demandez à ${name} d'activer l'accès API)`);
  if (res.status === 429) throw new Error(`${name}: trop de requêtes, réessayez dans une minute`);
  if (!res.ok) {
    const m = (json as { message?: string } | null)?.message;
    throw new Error(`${name} HTTP ${res.status}: ${(m || text).slice(0, 200)}`);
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

// Reference lists change rarely: keep them for the life of the server process.
type CW = { id: number; code: number; name: string };
type CC = { id: string; name: string; wilayaId: number; desk: boolean };
let wilayasCache: Promise<CW[]> | null = null;
let communesCache: Promise<CC[]> | null = null;

function eWilayas() {
  wilayasCache ??= call<unknown>("get/wilayas")
    .then((j) =>
      rows<EWilaya>(j)
        .map((w) => ({ id: Number(w.wilaya_id ?? w.id), name: w.wilaya_name ?? w.name ?? w.nom ?? "" }))
        .filter((w) => Number.isInteger(w.id) && w.name)
        .map((w) => ({ ...w, code: w.id })),
    )
    .catch((e) => {
      wilayasCache = null;
      throw e;
    });
  return wilayasCache;
}

function eCommunes() {
  communesCache ??= call<unknown>("get/communes")
    .then((j) =>
      rows<ECommune>(j)
        .map((c) => {
          const name = c.nom ?? c.name ?? c.commune_name ?? "";
          const wilayaId = Number(c.wilaya_id ?? c.code_wilaya);
          return { id: `${wilayaId}:${name}`, name, wilayaId, desk: truthy(c.has_stop_desk) };
        })
        .filter((c) => c.name && Number.isInteger(c.wilayaId)),
    )
    .catch((e) => {
      communesCache = null;
      throw e;
    });
  return communesCache;
}

const match = makeMatcher<string, number>({ wilayas: eWilayas, communes: eCommunes });

/** Communes of one EcoTrack wilaya where the courier has a stop desk. The desk id is "<wilaya id>:<commune name>". */
async function desksIn(wilayaId: number): Promise<Desk[]> {
  const communes = await eCommunes();
  return communes
    .filter((c) => c.wilayaId === wilayaId && c.desk)
    .map((c) => ({ id: c.id, name: c.name, address: "" }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** "16:Bab Ezzouar" → the courier wilaya and commune the desk parcel is sent to. */
function parseDesk(id: string): { wilayaId: number; commune: string } | null {
  const i = id.indexOf(":");
  const wilayaId = Number(id.slice(0, i));
  const commune = id.slice(i + 1);
  return i > 0 && Number.isInteger(wilayaId) && commune ? { wilayaId, commune } : null;
}

/** Runs `fn` over the items a few at a time, keeping the order. */
async function pool<T, R>(items: T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  return out;
}

/** Final outcome from the courier's status text ("Livré", "Retourné au vendeur"…). "En retour" is not final. */
export function ecotrackOutcome(status: string): ParcelState["outcome"] {
  const key = normName(status);
  if (key.startsWith("livre") || key === "delivered" || key.startsWith("encaisse") || key.startsWith("paye")) return "DELIVERED";
  if (key.startsWith("retourne") || key === "returned" || key.startsWith("returnedto")) return "RETURNED";
  return null;
}

/** Path the app serves the label from (see delivery/courier-label). The courier's own URL needs the token. */
export function ecotrackLabelPath(tracking: string) {
  return `/delivery/courier-label/${encodeURIComponent(tracking)}`;
}

/** The courier's label PDF for one parcel. */
export async function ecotrackLabel(tracking: string): Promise<Uint8Array> {
  const res = await request(`get/order/label?tracking=${encodeURIComponent(tracking)}`);
  if (!res.ok) throw new Error(`${courierName()} label HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

export const ecotrackCourier: Courier = {
  name: "ecotrack",
  get label() {
    return courierName();
  },

  async createParcels(parcels) {
    const name = courierName();
    return pool(parcels, async (p): Promise<CreateResult> => {
      // A desk parcel goes to the desk's commune; the customer's own commune does not matter.
      const desk = p.stopDeskId !== null;
      const deskPlace = desk ? parseDesk(p.stopDeskId!) : null;
      if (desk && !deskPlace) return { orderId: p.orderId, ok: false, message: `Bureau inconnu chez ${name}: ${p.stopDeskId}` };
      const place = deskPlace ? null : await match.resolve(p.wilayaCode, p.wilayaName, p.communeName);
      if (!deskPlace && !place) return { orderId: p.orderId, ok: false, message: `Commune inconnue chez ${name}: ${p.communeName}` };
      try {
        const r = await call<ECreate>("create/order", {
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
        const tracking = r?.tracking ?? r?.data?.tracking ?? r?.order?.tracking;
        if (r?.success === false || !tracking) return { orderId: p.orderId, ok: false, message: r?.message || `Refusé par ${name}` };
        return { orderId: p.orderId, ok: true, tracking, labelUrl: ecotrackLabelPath(tracking) };
      } catch (e) {
        return { orderId: p.orderId, ok: false, message: e instanceof Error ? e.message : `${name} error` };
      }
    });
  },

  async getStates(parcels) {
    // One call per parcel; a parcel that fails to load is skipped and read again next time.
    const states = await pool(parcels, async (p): Promise<ParcelState | null> => {
      try {
        const r = await call<ETracking>(`get/tracking/info?tracking=${encodeURIComponent(p.tracking)}`);
        const activity = r?.activity ?? r?.data?.activity ?? [];
        const last = activity.at(-1);
        const status = r?.status ?? r?.last_status ?? r?.data?.status ?? last?.status ?? last?.event ?? "";
        return status ? { tracking: p.tracking, status, outcome: ecotrackOutcome(status) } : null;
      } catch (e) {
        console.error(`${courierName()} tracking failed`, p.tracking, e);
        return null;
      }
    });
    return states.filter((s): s is ParcelState => s !== null);
  },

  async getDesks(wilayaCode, wilayaName): Promise<Desk[]> {
    const out: Desk[] = [];
    for (const w of await match.wilayasFor(wilayaCode, wilayaName)) out.push(...(await desksIn(w.id)));
    return out;
  },

  async check() {
    const r = await match.check(async (w) => (await desksIn(w.id)).length, homeWilayaCode());
    return { courier: courierName(), ...r };
  },
};
