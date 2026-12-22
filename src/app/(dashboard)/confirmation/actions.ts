"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { CANCEL_REASONS, logCall, undoCall, type LogCallResult } from "@/lib/confirmation";

const schema = z.object({
  orderId: z.string().min(1),
  outcome: z.enum(["CONFIRMED", "NO_ANSWER", "CALLBACK", "CANCELLED"]),
  note: z.string().trim().max(500),
  callbackAt: z.string().nullable(),
  cancelReason: z.enum(CANCEL_REASONS).nullable(),
});

export async function recordCall(input: z.input<typeof schema>): Promise<LogCallResult | { ok: false; error: "unknown" }> {
  await requireStaff();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "unknown" };
  const { orderId, outcome, note, callbackAt, cancelReason } = parsed.data;
  try {
    const result = await logCall(orderId, outcome, note || null, callbackAt ? new Date(callbackAt) : null, cancelReason);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (e) {
    console.error("record call failed", e);
    return { ok: false, error: "unknown" };
  }
}

/** "Undo" on the message shown after a call outcome. */
export async function undoLastCall(callId: string): Promise<{ ok: true; orderId: string } | { ok: false }> {
  await requireStaff();
  const parsed = z.string().min(1).max(64).safeParse(callId);
  if (!parsed.success) return { ok: false };
  try {
    const result = await undoCall(parsed.data);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (e) {
    console.error("undo call failed", e);
    return { ok: false };
  }
}
