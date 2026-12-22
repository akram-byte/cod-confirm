import "server-only";
import { db } from "@/lib/db";
import { sendMetaPurchaseLater } from "@/lib/meta-capi";
import { checkLowStockLater } from "@/lib/stock";
import type { CallOutcome, CancelReason, Prisma } from "@/generated/prisma/client";

/** Orders that can still get a call outcome. */
export const CALLABLE = ["NEW", "NO_ANSWER", "CALLBACK"] as const;

/** Orders to call now: new, no answer, and call-backs that are due. */
export const queueWhere = (now = new Date()) =>
  ({ OR: [{ status: { in: ["NEW", "NO_ANSWER"] } }, { status: "CALLBACK", callbackAt: { lte: now } }] }) satisfies Prisma.OrderWhereInput;


/** Why an order is cancelled, in the order shown on the call screen (keys 1 to 6). */
export const CANCEL_REASONS = ["PRICE", "CHANGED_MIND", "WRONG_NUMBER", "DUPLICATE", "FAKE", "OTHER"] as const satisfies readonly CancelReason[];

/** A wrong click can be undone this long (the button shows for 10 seconds; the rest is for slow networks). */
const UNDO_MS = 60_000;

export type LogCallResult = { ok: true; callId: string } | { ok: false; error: "notFound" | "notCallable" | "callbackAt" };

/** Saves one call: log row + new status + attempt counter, in one transaction. */
export async function logCall(
  orderId: string,
  outcome: CallOutcome,
  note: string | null,
  callbackAt: Date | null,
  cancelReason: CancelReason | null = null,
): Promise<LogCallResult> {
  if (outcome === "CALLBACK" && (!callbackAt || isNaN(callbackAt.getTime()))) return { ok: false, error: "callbackAt" };
  const now = new Date();

  const result = await db.$transaction(async (tx) => {
    const prev = await tx.order.findUnique({ where: { id: orderId }, select: { status: true, callbackAt: true } });
    if (!prev) return { ok: false, error: "notFound" } as const;
    if (!(CALLABLE as readonly string[]).includes(prev.status)) return { ok: false, error: "notCallable" } as const;
    // Only update while the order is as we read it (protects against double clicks / two tabs).
    const updated = await tx.order.updateMany({
      where: { id: orderId, status: prev.status },
      data: {
        status: outcome,
        attempts: { increment: 1 },
        callbackAt: outcome === "CALLBACK" ? callbackAt : null,
        ...(outcome === "CONFIRMED" && { confirmedAt: now }),
        ...(outcome === "CANCELLED" && { cancelledAt: now, cancelReason }),
      },
    });
    if (updated.count === 0) return { ok: false, error: "notCallable" } as const;
    const call = await tx.callLog.create({
      data: { orderId, outcome, note, prevStatus: prev.status, prevCallbackAt: prev.callbackAt },
      select: { id: true },
    });
    return { ok: true, callId: call.id } as const;
  });
  // Confirmed by phone = a real buyer: tell Meta (after the reply, never blocks the call screen).
  if (result.ok && outcome === "CONFIRMED") {
    sendMetaPurchaseLater(orderId);
    checkLowStockLater();
  }
  return result;
}

/**
 * Takes back a call saved by mistake: the order returns to what it was and the call is deleted.
 * Only the order's last call, only for a minute, and only while nothing else changed the order.
 */
export async function undoCall(callId: string): Promise<{ ok: true; orderId: string } | { ok: false }> {
  return db.$transaction(async (tx) => {
    const call = await tx.callLog.findUnique({ where: { id: callId } });
    if (!call?.prevStatus || Date.now() - call.createdAt.getTime() > UNDO_MS) return { ok: false } as const;
    const last = await tx.callLog.findFirst({ where: { orderId: call.orderId }, orderBy: { createdAt: "desc" }, select: { id: true } });
    if (last?.id !== call.id) return { ok: false } as const;
    const restored = await tx.order.updateMany({
      where: { id: call.orderId, status: call.outcome },
      data: {
        status: call.prevStatus,
        callbackAt: call.prevCallbackAt,
        attempts: { decrement: 1 },
        ...(call.outcome === "CONFIRMED" && { confirmedAt: null }),
        ...(call.outcome === "CANCELLED" && { cancelledAt: null, cancelReason: null }),
      },
    });
    if (restored.count === 0) return { ok: false } as const;
    await tx.callLog.delete({ where: { id: call.id } });
    return { ok: true, orderId: call.orderId } as const;
  });
}
