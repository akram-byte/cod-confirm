import "server-only";
import { WILAYAS, oldWilayaCode } from "@/lib/algeria";
import {
  courierLabelPath,
  normName,
  type Courier,
  type CourierCheck,
  type CreateResult,
  type Desk,
  type ParcelState,
} from "./types";
import { homeWilayaCode } from "./match";
import type { CourierConfig, CourierKeys } from "./config";

/*
 * Noest Express (Nord et Ouest), https://app.noest-dz.com, every path under /api/public.
 * Keys from the seller's Noest space: an API token and a user GUID (Settings → Delivery companies).
 *
 * There is no official public API reference. Endpoints and fields follow the open-source
 * dzcouriers client (MIT); check them on a real account (Settings → Delivery companies → Check connection,
 * then one test parcel) before the first live shipment.
 *
 * - A new parcel is a draft until a second call validates it (valid/order). We validate right
 *   after creating; if that fails we delete the draft so a new try never leaves two parcels.
 * - Noest uses the 58-wilaya list and gives no wilaya or commune list. Communes are sent by their
 *   French name, unchecked; the 2026 wilayas are sent under the wilaya they were split from.
 * - Stop desks (stations) have codes like "16A"; the desk id we store is that code.
 * - Keys go in the Bearer header and in every body or query string, as the client does.
 */

const BASE = "https://app.noest-dz.com/api/public";
const CONCURRENCY = 3;
const TRACK_CHUNK = 100;

type NCreate = { success?: boolean; tracking?: string; message?: string };
type NDesk = {
  code?: string;
  name?: string;
  address?: string;
  wilaya_id?: number | string;
};
type NActivity = {
  event_key?: string;
  status?: string;
  event?: string;
  date?: string;
  created_at?: string;
};
type NTrackRow = {
  tracking?: string;
  activity?: NActivity[];
  OrderInfo?: { tracking?: string };
};

function keys(c: CourierKeys) {
  const token = c.apiToken?.trim();
  const guid = c.userGuid?.trim();
  if (!token || !guid)
    throw new Error(
      "Noest: token / GUID manquants (Paramètres → Société de livraison)",
    );
  return { api_token: token, user_guid: guid };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One API call. Noest throttles hard: wait and retry once on "too many requests". */
async function request(
  c: CourierKeys,
  path: string,
  init: {
    method?: string;
    body?: Record<string, unknown>;
    query?: Record<string, string>;
  } = {},
  retry = true,
): Promise<Response> {
  const k = keys(c);
  const method = init.method ?? "GET";
  const q =
    method === "GET" ? `?${new URLSearchParams({ ...init.query, ...k })}` : "";
  const res = await fetch(`${BASE}/${path}${q}`, {
    method,
    headers: {
      Authorization: `Bearer ${k.api_token}`,
      Accept: "application/json",
      ...(method !== "GET" && { "Content-Type": "application/json" }),
    },
    body: method === "GET" ? undefined : JSON.stringify({ ...init.body, ...k }),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  }).catch((e) => {
    throw new Error("Noest: connexion impossible", { cause: e });
  });
  if (res.status === 429 && retry) {
    await sleep(3_000);
    return request(c, path, init, false);
  }
  return res;
}

async function call<T>(
  c: CourierKeys,
  path: string,
  init: Parameters<typeof request>[2] = {},
): Promise<T> {
  const res = await request(c, path, init);
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}
  if (res.status === 401 || res.status === 403)
    throw new Error("Noest: clés API refusées (vérifiez le token et le GUID)");
  if (res.status === 429)
    throw new Error("Noest: trop de requêtes, réessayez dans une minute");
  if (!res.ok) {
    const m = (json as { message?: string } | null)?.message;
    throw new Error(`Noest HTTP ${res.status}: ${(m || text).slice(0, 200)}`);
  }
  return json as T;
}

/** Lists come back as a plain array, as { data: [...] }, or as an object keyed by code / tracking. */
function entries<T>(json: unknown): [string, T][] {
  const src =
    json && typeof json === "object" && !Array.isArray(json) && "data" in json
      ? (json as { data: unknown }).data
      : json;
  if (Array.isArray(src)) return src.map((v, i) => [String(i), v as T]);
  if (src && typeof src === "object")
    return Object.entries(src).filter(
      ([, v]) => v && typeof v === "object",
    ) as [string, T][];
  return [];
}

// Stop desks change rarely: keep them for the life of the server process.
type CDesk = Desk & { wilaya: number };
let desksCache: Promise<CDesk[]> | null = null;

function allDesks(c: CourierKeys) {
  desksCache ??= call<unknown>(c, "desks")
    .then((j) =>
      entries<NDesk>(j)
        .map(([key, d]) => {
          const code = d.code ?? key;
          // Without wilaya_id the wilaya is the number at the start of the code ("16A" → 16).
          const wilaya = Number(d.wilaya_id ?? code.match(/^\d+/)?.[0]);
          return {
            id: code,
            name: d.name || code,
            address: d.address ?? "",
            wilaya,
          };
        })
        .filter((d) => d.id && Number.isInteger(d.wilaya)),
    )
    .catch((e) => {
      desksCache = null;
      throw e;
    });
  return desksCache;
}

async function desksIn(c: CourierKeys, wilaya: number): Promise<Desk[]> {
  return (await allDesks(c))
    .filter((d) => d.wilaya === wilaya)
    .map(({ id, name, address }) => ({ id, name, address }));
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

// Noest event keys (after normName). Returned = the parcel is handed back to the seller;
// "return asked…" and "return dispatched to warehouse" are still on the way back.
const DELIVERED = new Set(["livre", "livred"]);
const RETURNED = new Set([
  "returnvalidatedbypartener",
  "retourdispatchedtopartenaires",
  "returndispatchedtopartenaire",
  "colisretourtransmittopartner",
]);

export function noestOutcome(eventKey: string): ParcelState["outcome"] {
  const key = normName(eventKey);
  if (DELIVERED.has(key)) return "DELIVERED";
  if (RETURNED.has(key)) return "RETURNED";
  return null;
}

async function noestLabel(
  c: CourierKeys,
  tracking: string,
): Promise<Uint8Array> {
  const res = await request(c, "get/order/label", { query: { tracking } });
  if (!res.ok) throw new Error(`Noest label HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

export function noestCourier(cfg: CourierConfig): Courier {
  const k = cfg.keys;
  return {
    name: "noest",
    label: "Noest",

    async createParcels(parcels) {
      return pool(parcels, async (p): Promise<CreateResult> => {
        const desk =
          p.stopDeskId !== null
            ? (await allDesks(k).catch(() => [])).find(
                (d) => d.id === p.stopDeskId,
              )
            : null;
        if (p.stopDeskId !== null && !desk)
          return {
            orderId: p.orderId,
            ok: false,
            message: `Bureau inconnu chez Noest: ${p.stopDeskId}`,
          };
        let tracking: string;
        try {
          const r = await call<NCreate>(k, "create/order", {
            method: "POST",
            body: {
              reference: p.orderId,
              client: `${p.firstname} ${p.familyname}`.trim().slice(0, 255),
              phone: p.phone,
              adresse: (p.address || p.communeName).slice(0, 255),
              wilaya_id: desk ? desk.wilaya : oldWilayaCode(p.wilayaCode),
              commune: p.communeName,
              montant: p.amount,
              produit: p.products.slice(0, 255),
              type_id: 1, // 1 = delivery
              poids: 1,
              stop_desk: desk ? 1 : 0,
              ...(desk && { station_code: desk.id }),
              can_open: 0,
            },
          });
          if (r?.success === false || !r?.tracking)
            return {
              orderId: p.orderId,
              ok: false,
              message: r?.message || "Refusé par Noest",
            };
          tracking = r.tracking;
        } catch (e) {
          return {
            orderId: p.orderId,
            ok: false,
            message: e instanceof Error ? e.message : "Noest error",
          };
        }
        try {
          const v = await call<{ success?: boolean; message?: string }>(
            k,
            "valid/order",
            { method: "POST", body: { tracking } },
          );
          if (v?.success === false)
            throw new Error(v.message || "validation refusée");
        } catch (e) {
          // Not validated = never picked up. Delete the draft so the next try starts clean.
          await call(k, "delete/order", {
            method: "POST",
            body: { tracking },
          }).catch((d) =>
            console.error("Noest draft delete failed", tracking, d),
          );
          return {
            orderId: p.orderId,
            ok: false,
            message: `Noest: ${e instanceof Error ? e.message : "validation refusée"}`,
          };
        }
        return {
          orderId: p.orderId,
          ok: true,
          tracking,
          labelUrl: courierLabelPath(tracking),
        };
      });
    },

    async getStates(parcels) {
      const out: ParcelState[] = [];
      for (let i = 0; i < parcels.length; i += TRACK_CHUNK) {
        const trackings = parcels
          .slice(i, i + TRACK_CHUNK)
          .map((p) => p.tracking);
        const wanted = new Set(trackings);
        const j = await call<unknown>(k, "get/trackings/info", {
          method: "POST",
          body: { trackings },
        });
        for (const [key, row] of entries<NTrackRow>(j)) {
          const tracking = wanted.has(key)
            ? key
            : (row.tracking ?? row.OrderInfo?.tracking);
          if (!tracking || !wanted.has(tracking)) continue;
          const last = row.activity?.at(-1);
          const eventKey = last?.event_key ?? last?.status ?? "";
          if (!eventKey) continue;
          out.push({
            tracking,
            status: last?.event || eventKey,
            outcome: noestOutcome(eventKey),
          });
        }
      }
      return out;
    },

    async getDesks(wilayaCode): Promise<Desk[]> {
      return desksIn(k, oldWilayaCode(wilayaCode));
    },

    async check(): Promise<CourierCheck> {
      desksCache = null;
      const desks = await allDesks(k); // proves the keys work
      if (desks.length === 0) throw new Error("Noest: réponse vide, aucun bureau reçu");
      const communes = WILAYAS.reduce((n, w) => n + w.communes.length, 0);
      const home = WILAYAS.find(
        (w) => w.code === homeWilayaCode(cfg.fromWilaya),
      );
      const homeDesks = home
        ? desks.filter((d) => d.wilaya === oldWilayaCode(home.code)).length
        : null;
      return {
        courier: "Noest",
        courierWilayas: 58,
        communes,
        matched: communes,
        moved: 0,
        missing: [],
        homeWilaya: home
          ? `${String(home.code).padStart(2, "0")} ${home.nameFr}`
          : "",
        homeDesks,
        communesChecked: false,
      };
    },

    getLabel: (tracking) => noestLabel(k, tracking),
  };
}
