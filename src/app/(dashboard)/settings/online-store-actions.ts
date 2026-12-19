"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";

export type StoreName = "shopify" | "woo";
export type SaveStoreResult = { ok: true; on: boolean } | { ok: false; error: "secret" | "save" };

// Shopify's signing key is a long hex string; a WooCommerce secret is whatever the seller typed there.
const SECRET_RE = /^\S{16,200}$/;

/** Saves the webhook secret of one online store ("" disconnects it). The secret never comes back to the browser. */
export async function saveStoreSecret(store: StoreName, secret: string): Promise<SaveStoreResult> {
  await requireOwner();
  const next = String(secret ?? "").trim();
  if (next && !SECRET_RE.test(next)) return { ok: false, error: "secret" };
  try {
    await db.settings.update({ where: { id: 1 }, data: store === "shopify" ? { shopifySecret: next } : { wooSecret: next } });
    revalidatePath("/settings");
    return { ok: true, on: !!next };
  } catch (e) {
    console.error("save store secret failed", e);
    return { ok: false, error: "save" };
  }
}
