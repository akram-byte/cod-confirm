"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { cleanFbPixel, cleanTiktokPixel, FB_PIXEL_RE } from "@/lib/pixels";
import { checkMetaToken, META_TEST_RE, META_TOKEN_RE } from "@/lib/meta-capi";

export type MetaCapiResult =
  | { ok: true; on: boolean; testCode: string }
  | { ok: false; error: "needPixel" | "token" | "testCode" | "save" }
  | { ok: false; error: "refused"; message: string };

/**
 * Meta Conversions API. `token`: a new token, "" to switch off, or null to keep the saved one.
 * A new token is checked with Meta first (read-only: Meta reads the pixel's name).
 */
export async function saveMetaCapi(token: string | null, testCode: string): Promise<MetaCapiResult> {
  await requireOwner();
  const code = testCode.trim();
  if (code && !META_TEST_RE.test(code)) return { ok: false, error: "testCode" };
  const s = await db.settings.findUnique({ where: { id: 1 }, select: { fbPixelId: true, metaCapiToken: true } });
  const next = token === null ? (s?.metaCapiToken ?? "") : token.trim();
  if (next && !META_TOKEN_RE.test(next)) return { ok: false, error: "token" };
  if (next && !FB_PIXEL_RE.test(s?.fbPixelId ?? "")) return { ok: false, error: "needPixel" };
  if (token !== null && next) {
    const check = await checkMetaToken(s!.fbPixelId, next);
    if (!check.ok) return { ok: false, error: "refused", message: check.message };
  }
  try {
    await db.settings.update({ where: { id: 1 }, data: { metaCapiToken: next, metaTestCode: next ? code : "" } });
    revalidatePath("/settings");
    revalidatePath("/order/[slug]", "page");
    return { ok: true, on: !!next, testCode: next ? code : "" };
  } catch (e) {
    console.error("save meta capi failed", e);
    return { ok: false, error: "save" };
  }
}

/** Empty clears a pixel. Returns which field is invalid, if any. */
export async function savePixels(fb: string, tiktok: string) {
  await requireOwner();
  const fbId = fb.trim() ? cleanFbPixel(String(fb)) : "";
  const ttId = tiktok.trim() ? cleanTiktokPixel(String(tiktok)) : "";
  if (fbId === null) return { ok: false as const, field: "fb" as const };
  if (ttId === null) return { ok: false as const, field: "tiktok" as const };
  try {
    await db.settings.update({ where: { id: 1 }, data: { fbPixelId: fbId, tiktokPixelId: ttId } });
    revalidatePath("/settings");
    revalidatePath("/order/[slug]", "page");
    return { ok: true as const, fb: fbId, tiktok: ttId };
  } catch (e) {
    console.error("save pixels failed", e);
    return { ok: false as const, field: null };
  }
}
