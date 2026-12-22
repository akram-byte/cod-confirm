"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { changeStock } from "@/lib/stock";

const schema = z.object({
  productId: z.string().min(1).max(40),
  reason: z.enum(["RECEIVED", "COUNTED", "LOST"]),
  changes: z.array(z.object({ variantId: z.string().max(40), pieces: z.number().int().min(0).max(100_000) })).min(1).max(300),
  note: z.string().trim().max(200),
  cost: z.number().int().min(0).max(10_000_000).optional(),
});

export async function saveStock(input: z.input<typeof schema>): Promise<{ ok: boolean }> {
  await requireOwner();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false };
  const { productId, reason, changes, note, cost } = parsed.data;
  try {
    // Before the first count we don't know the shelf, so nothing can be added to it.
    const product = await db.product.findUnique({ where: { id: productId }, select: { trackStock: true } });
    if (!product || (!product.trackStock && reason !== "COUNTED")) return { ok: false };
    const ok = await changeStock(productId, reason, changes, note || null, reason === "RECEIVED" ? cost : undefined);
    if (ok) revalidatePath("/", "layout");
    return { ok };
  } catch (e) {
    console.error("save stock failed", e);
    return { ok: false };
  }
}

const settingsSchema = z.object({
  lowStockAt: z.number().int().min(0).max(1000).optional(),
  stopWhenOut: z.boolean().optional(),
  /** Only off: counting turns it on. */
  trackStock: z.literal(false).optional(),
});

export async function saveStockSettings(productId: string, input: z.input<typeof settingsSchema>): Promise<{ ok: boolean }> {
  await requireOwner();
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false };
  try {
    await db.product.update({ where: { id: productId }, data: parsed.data });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    console.error("save stock settings failed", e);
    return { ok: false };
  }
}
