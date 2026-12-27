"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSession, requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { clientIp, hit } from "@/lib/rate-limit";

export async function saveStoreName(name: string) {
  await requireOwner();
  const parsed = z.string().trim().min(1).max(60).safeParse(name);
  if (!parsed.success) return { ok: false };
  try {
    await db.settings.update({ where: { id: 1 }, data: { storeName: parsed.data } });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    console.error("save store name failed", e);
    return { ok: false };
  }
}

/** Whether the order form refuses customers on the blacklist. */
export async function setRefuseBlacklisted(on: boolean) {
  await requireOwner();
  const parsed = z.boolean().safeParse(on);
  if (!parsed.success) return { ok: false };
  try {
    await db.settings.update({ where: { id: 1 }, data: { refuseBlacklisted: parsed.data } });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    console.error("save blacklist setting failed", e);
    return { ok: false };
  }
}

const feeRow = z.object({
  wilayaCode: z.number().int().min(1).max(99),
  homeFee: z.number().int().min(0).max(100_000),
  deskFee: z.number().int().min(0).max(100_000),
  active: z.boolean(),
});

/** Saves only the rows the owner changed. */
export async function saveDeliveryFees(rows: z.input<typeof feeRow>[]) {
  await requireOwner();
  const parsed = z.array(feeRow).min(1).max(100).safeParse(rows);
  if (!parsed.success) return { ok: false };
  try {
    await db.$transaction([
      ...parsed.data.map((r) =>
        db.deliveryFee.upsert({
          where: { wilayaCode: r.wilayaCode },
          update: { homeFee: r.homeFee, deskFee: r.deskFee, active: r.active },
          create: r,
        }),
      ),
      // Ticks "Delivery fees" in the get-started checklist.
      db.settings.update({ where: { id: 1 }, data: { feesCheckedAt: new Date() } }),
    ]);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    console.error("save fees failed", e);
    return { ok: false };
  }
}

export type PasswordState = { ok: boolean; error?: "current" | "short" | "mismatch" | "tooMany" | "unknown" | "sameAsCaller" };

export async function changePassword(current: string, next: string, confirm: string): Promise<PasswordState> {
  await requireOwner();
  if (next.length < 8 || next.length > 200) return { ok: false, error: "short" };
  if (next !== confirm) return { ok: false, error: "mismatch" };
  if (await hit(`password:${await clientIp()}`, 5, 10 * 60 * 1000)) return { ok: false, error: "tooMany" };
  try {
    const settings = await db.settings.findUniqueOrThrow({ where: { id: 1 }, select: { passwordHash: true, callerPasswordHash: true } });
    if (!(await bcrypt.compare(current, settings.passwordHash))) return { ok: false, error: "current" };
    // Both logins share one password field: the same password would open the owner's account.
    if (settings.callerPasswordHash && (await bcrypt.compare(next, settings.callerPasswordHash))) return { ok: false, error: "sameAsCaller" };
    const passwordHash = await bcrypt.hash(next, 12);
    await db.settings.update({ where: { id: 1 }, data: { passwordHash } });
    // Other devices are signed out (their session points at the old password); keep this one signed in.
    await createSession(passwordHash);
    return { ok: true };
  } catch (e) {
    console.error("change password failed", e);
    return { ok: false, error: "unknown" };
  }
}

export type CallerState = { ok: boolean; error?: "short" | "sameAsOwner" | "unknown" };

/** Sets (or changes) the caller login's password. Changing it signs the caller out everywhere. */
export async function setCallerPassword(password: string): Promise<CallerState> {
  await requireOwner();
  if (password.length < 8 || password.length > 200) return { ok: false, error: "short" };
  try {
    const settings = await db.settings.findUniqueOrThrow({ where: { id: 1 }, select: { passwordHash: true } });
    if (await bcrypt.compare(password, settings.passwordHash)) return { ok: false, error: "sameAsOwner" };
    await db.settings.update({ where: { id: 1 }, data: { callerPasswordHash: await bcrypt.hash(password, 12) } });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    console.error("set caller password failed", e);
    return { ok: false, error: "unknown" };
  }
}

/** Turns the caller login off; its sessions stop working at once. */
export async function removeCallerPassword(): Promise<CallerState> {
  await requireOwner();
  try {
    await db.settings.update({ where: { id: 1 }, data: { callerPasswordHash: "" } });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    console.error("remove caller password failed", e);
    return { ok: false, error: "unknown" };
  }
}

/** Get-started checklist on the home page: the default fees are right, or hide the list for good. */
export async function updateSetup(change: "feesChecked" | "hide"): Promise<{ ok: boolean }> {
  await requireOwner();
  try {
    await db.settings.update({
      where: { id: 1 },
      data: change === "hide" ? { setupHidden: true } : { feesCheckedAt: new Date() },
    });
    revalidatePath("/");
    return { ok: true };
  } catch (e) {
    console.error("update setup failed", e);
    return { ok: false };
  }
}
