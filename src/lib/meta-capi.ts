import "server-only";
import { createHash } from "node:crypto";
import { after } from "next/server";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";
import { getCommune, getWilaya } from "@/lib/algeria";
import { toInternational } from "@/lib/phone";
import { FB_PIXEL_RE } from "@/lib/pixels";

/*
 * Meta Conversions API: the Purchase is sent from the server when the seller confirms an
 * order by phone, not when the form is sent. Meta then optimizes ads for real buyers.
 * The browser pixel sends Lead at form time (src/components/pixels.tsx).
 *
 * Needs the Pixel ID and an access token (Events Manager → the pixel → Settings →
 * Conversions API → Generate access token), both in Settings. Free; no Meta app review.
 *
 * Only public form orders are sent (they come from the ads). To match the buyer to the ad
 * click we keep, while it is on: the _fbp / _fbc cookies (or ?fbclid=), IP, browser and page
 * address. Phone, names, commune, wilaya and customer id are SHA-256 hashed as Meta requires.
 * IP and browser are wiped once the Purchase is sent. Meta refuses events older than 7 days,
 * so the daily cron resends what failed for up to 6 days.
 */

const GRAPH = "https://graph.facebook.com/v25.0";
const RESEND_DAYS = 6;

export const META_TOKEN_RE = /^[A-Za-z0-9_-]{30,512}$/;
export const META_TEST_RE = /^TEST[A-Za-z0-9]{1,20}$/;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
/** Lowercase, no accents, no spaces or punctuation (Meta's format for city and state). */
const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

async function capiSettings() {
  const s = await db.settings.findUnique({ where: { id: 1 }, select: { fbPixelId: true, metaCapiToken: true, metaTestCode: true } });
  if (!s || !FB_PIXEL_RE.test(s.fbPixelId) || !s.metaCapiToken) return null;
  return { pixel: s.fbPixelId, token: s.metaCapiToken, testCode: s.metaTestCode };
}

/** Click data for a new public order, or {} when the Conversions API is off (nothing kept). */
export async function metaClickData(pageUrl: string) {
  if (!(await capiSettings())) return {};
  const [c, h] = await Promise.all([cookies(), headers()]);
  let url: URL | null = null;
  try {
    url = new URL(pageUrl);
  } catch {}
  const fbclid = url?.searchParams.get("fbclid");
  const fbp = c.get("_fbp")?.value;
  // _fbc is set by the pixel; without it, build it from the ad click id (Meta's own format).
  const fbc = c.get("_fbc")?.value || (fbclid ? `fb.1.${Date.now()}.${fbclid}` : undefined);
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || undefined;
  const short = (v: string | null | undefined, n: number) => (v ? v.slice(0, n) : null);
  return {
    fbp: short(fbp, 200),
    fbc: short(fbc, 500),
    clientIp: short(ip, 64),
    userAgent: short(h.get("user-agent"), 500),
    sourceUrl: url && /^https?:$/.test(url.protocol) ? short(url.href, 1000) : null,
  };
}

type Post = { ok: true } | { ok: false; message: string };

async function post(pixel: string, token: string, testCode: string, events: unknown[]): Promise<Post> {
  try {
    const res = await fetch(`${GRAPH}/${pixel}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Token in the body, not the URL, so it never lands in access logs.
      body: JSON.stringify({ data: events, access_token: token, ...(testCode && { test_event_code: testCode }) }),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (res.ok) return { ok: true };
    const j = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return { ok: false, message: `Meta HTTP ${res.status}: ${j?.error?.message ?? ""}`.slice(0, 300) };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Meta unreachable" };
  }
}

export type MetaSendResult = "sent" | "skipped" | "failed";

/** Sends the Purchase for one confirmed form order, once. Never throws. */
export async function sendMetaPurchase(orderId: string): Promise<MetaSendResult> {
  const s = await capiSettings();
  if (!s) return "skipped";
  const o = await db.order.findUnique({
    where: { id: orderId },
    include: { items: { select: { productId: true, quantity: true } } },
  });
  // Form orders only, confirmed, not sent yet, still inside Meta's 7-day window, with the browser data.
  if (!o || o.source !== "FORM" || !o.confirmedAt || o.metaSentAt || !o.userAgent || o.status === "CANCELLED") return "skipped";
  if (Date.now() - o.confirmedAt.getTime() > 7 * 86_400_000) return "skipped";

  const [first, ...rest] = o.customerName.trim().split(/\s+/);
  const commune = getCommune(o.wilayaCode, o.communeId);
  const wilaya = getWilaya(o.wilayaCode);
  const userData: Record<string, unknown> = {
    ph: [sha(toInternational(o.phone))],
    ...(first && { fn: [sha(first.toLowerCase())] }),
    ...(rest.length > 0 && { ln: [sha(rest.join(" ").toLowerCase())] }),
    ...(commune && { ct: [sha(plain(commune.nameFr))] }),
    ...(wilaya && { st: [sha(plain(wilaya.nameFr))] }),
    country: [sha("dz")],
    external_id: [sha(o.customerId)],
    client_user_agent: o.userAgent,
    ...(o.clientIp && { client_ip_address: o.clientIp }),
    ...(o.fbp && { fbp: o.fbp }),
    ...(o.fbc && { fbc: o.fbc }),
  };
  const event = {
    event_name: "Purchase",
    event_time: Math.floor(o.confirmedAt.getTime() / 1000),
    event_id: `purchase-${o.id}`,
    action_source: "website",
    ...(o.sourceUrl && { event_source_url: o.sourceUrl }),
    user_data: userData,
    custom_data: {
      currency: "DZD",
      value: o.total,
      content_type: "product",
      content_ids: o.items.map((i) => i.productId),
      num_items: o.items.reduce((n, i) => n + i.quantity, 0),
      order_id: String(o.number),
    },
  };

  const r = await post(s.pixel, s.token, s.testCode, [event]);
  if (!r.ok) {
    console.error("meta capi purchase failed", o.number, r.message);
    return "failed";
  }
  // Once only (guarded), and the IP / browser are no longer needed.
  await db.order.updateMany({ where: { id: o.id, metaSentAt: null }, data: { metaSentAt: new Date(), clientIp: null, userAgent: null } });
  return "sent";
}

/** Longer than the "Undo" button stays on screen: a Purchase sent to Meta cannot be taken back. */
const UNDO_WAIT_MS = 15_000;

/**
 * After the seller's click is answered: the call never waits for Meta. An order confirmed by
 * mistake and undone in time is no longer confirmed when this runs, so nothing is sent.
 * If the server stops during the wait, the daily cron sends it.
 */
export function sendMetaPurchaseLater(orderId: string) {
  after(async () => {
    try {
      if (!(await capiSettings())) return;
      await new Promise((r) => setTimeout(r, UNDO_WAIT_MS));
      await sendMetaPurchase(orderId);
    } catch (e) {
      console.error("meta capi failed", e);
    }
  });
}

/** Daily cron: confirmed form orders whose Purchase did not go out (Meta down, token fixed later). */
export async function resendMetaPurchases() {
  if (!(await capiSettings())) return { sent: 0, failed: 0 };
  const since = new Date(Date.now() - RESEND_DAYS * 86_400_000);
  const orders = await db.order.findMany({
    where: { source: "FORM", metaSentAt: null, userAgent: { not: null }, confirmedAt: { gte: since }, status: { not: "CANCELLED" } },
    select: { id: true },
    orderBy: { confirmedAt: "asc" },
    take: 200,
  });
  let sent = 0;
  let failed = 0;
  for (const o of orders) {
    const r = await sendMetaPurchase(o.id);
    if (r === "sent") sent++;
    if (r === "failed") failed++;
  }
  return { sent, failed };
}

/** Settings: checks that the token can send to this pixel (Meta reads the pixel's name). Nothing is sent. */
export async function checkMetaToken(pixel: string, token: string): Promise<Post> {
  try {
    const res = await fetch(`${GRAPH}/${pixel}?fields=id,name`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (res.ok) return { ok: true };
    const j = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return { ok: false, message: (j?.error?.message ?? `HTTP ${res.status}`).slice(0, 300) };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Meta unreachable" };
  }
}
