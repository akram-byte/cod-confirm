"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { getWilaya } from "@/lib/algeria";
import { courierFor, getCourier, type CourierCheck } from "@/lib/courier";
import { existingKeys, savedCourier } from "@/lib/courier/config";
import { COURIER_CHOICES, COURIER_FIELDS, NEEDS_FROM_WILAYA, type CourierChoice } from "@/lib/courier/fields";

export type CourierCheckState = { ok: true; result: CourierCheck } | { ok: false; message: string };

/** Read-only: reads the courier's lists with the saved keys. Creates nothing at the courier. */
export async function checkCourierConnection(): Promise<CourierCheckState> {
  await requireOwner();
  const courier = await getCourier();
  if (!courier) return { ok: false, message: "COURIER" };
  try {
    return { ok: true, result: await courier.check() };
  } catch (e) {
    console.error("courier check failed", e);
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

export type SaveCourierResult =
  | { ok: true; label: string | null }
  | { ok: false; error: "missing" | "invalid"; field: string }
  | { ok: false; error: "fromWilaya" | "save" };

/**
 * Saves the courier the seller picked, with its keys. An empty secret field keeps the saved key
 * (secrets are never sent back to the browser). Keys of other couriers are kept for switching back.
 */
export async function saveCourier(input: { choice: string; fromWilaya: number; values: Record<string, string> }): Promise<SaveCourierResult> {
  await requireOwner();
  if (!(COURIER_CHOICES as readonly string[]).includes(input.choice)) return { ok: false, error: "save" };
  const choice = input.choice as CourierChoice;
  const saved = await savedCourier();
  const before = existingKeys(saved, choice);

  const keys: Record<string, string> = {};
  for (const f of COURIER_FIELDS[choice]) {
    const typed = String(input.values[f.id] ?? "").trim();
    const value = typed || (f.secret ? (before[f.id] ?? "") : "");
    if (!value) return { ok: false, error: "missing", field: f.id };
    if (!f.pattern.test(value)) return { ok: false, error: "invalid", field: f.id };
    keys[f.id] = value;
  }

  const fromWilaya = Number(input.fromWilaya) || 0;
  if (fromWilaya && !getWilaya(fromWilaya)) return { ok: false, error: "fromWilaya" };
  if (!fromWilaya && NEEDS_FROM_WILAYA.includes(choice)) return { ok: false, error: "fromWilaya" };

  try {
    await db.settings.update({
      where: { id: 1 },
      data: {
        courier: choice,
        courierKeys: COURIER_FIELDS[choice].length === 0 ? saved.keys : { ...saved.keys, [choice]: keys },
        courierFromWilaya: fromWilaya,
        courierSyncedAt: null, // the new courier's statuses are read on the next page load
      },
    });
    revalidatePath("/settings");
    revalidatePath("/", "layout");
    const label = choice === "none" ? null : courierFor({ name: choice, keys, fromWilaya }).label;
    return { ok: true, label };
  } catch (e) {
    console.error("save courier failed", e);
    return { ok: false, error: "save" };
  }
}
