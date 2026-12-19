import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { COURIER_CHOICES, type CourierChoice } from "./fields";

/*
 * The courier the seller picked in Settings, with its keys. Installs made before the picker
 * existed have nothing saved ("") and keep using the server environment (COURIER, YALIDINE_*,
 * ZREXPRESS_*, ECOTRACK_*, NOEST_*, COURIER_FROM_WILAYA). Picking "none" in Settings overrides
 * the environment.
 */

export type CourierKeys = Record<string, string>;
export type CourierConfig = { name: Exclude<CourierChoice, "none">; keys: CourierKeys; fromWilaya: number };

export type SavedCourier = { courier: string; keys: Record<string, CourierKeys>; fromWilaya: number };

/** Keys set in the server environment, per courier (older installs). */
export function envCourierKeys(): Record<string, CourierKeys> {
  const e = process.env;
  return {
    yalidine: { apiId: e.YALIDINE_API_ID ?? "", apiToken: e.YALIDINE_API_TOKEN ?? "" },
    zrexpress: { apiKey: e.ZREXPRESS_API_KEY ?? "", tenantId: e.ZREXPRESS_TENANT_ID ?? "" },
    ecotrack: { url: e.ECOTRACK_URL ?? "", token: e.ECOTRACK_TOKEN ?? "", name: e.ECOTRACK_NAME ?? "" },
    noest: { apiToken: e.NOEST_API_TOKEN ?? "", userGuid: e.NOEST_USER_GUID ?? "" },
    demo: {},
  };
}

export function envFromWilaya() {
  return Number(process.env.COURIER_FROM_WILAYA) || 0;
}

function fromEnv(): CourierConfig | null {
  const keys = envCourierKeys();
  const name = process.env.COURIER as CourierConfig["name"];
  return name && name in keys ? { name, keys: keys[name], fromWilaya: envFromWilaya() } : null;
}

/** What is saved in Settings (keys of every courier the seller filled in). */
export async function savedCourier(): Promise<SavedCourier> {
  const s = await db.settings.findUnique({ where: { id: 1 }, select: { courier: true, courierKeys: true, courierFromWilaya: true } });
  const keys = s?.courierKeys && typeof s.courierKeys === "object" && !Array.isArray(s.courierKeys) ? (s.courierKeys as Record<string, CourierKeys>) : {};
  return { courier: s?.courier ?? "", keys, fromWilaya: s?.courierFromWilaya ?? 0 };
}

/** The courier in use: Settings first, else the server environment. Read once per request. */
export const courierConfig = cache(async (): Promise<CourierConfig | null> => {
  const s = await savedCourier();
  if (!s.courier) return fromEnv(); // nothing picked in the app yet
  if (s.courier === "none" || !(COURIER_CHOICES as readonly string[]).includes(s.courier)) return null;
  const name = s.courier as CourierConfig["name"];
  return { name, keys: s.keys[name] ?? {}, fromWilaya: s.fromWilaya };
});

/** The environment courier's name, so Settings can show it as the current choice. */
export function envCourierName() {
  return fromEnv()?.name ?? null;
}

/**
 * Keys to start from for one courier: saved in Settings, else the server env (so an older install
 * that switches to the Settings picker does not have to type its keys again).
 */
export function existingKeys(saved: SavedCourier, name: string): CourierKeys {
  return { ...(saved.courier === "" ? envCourierKeys()[name] : {}), ...saved.keys[name] };
}
