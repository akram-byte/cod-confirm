import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db";
import { notifyNewOrder } from "@/lib/telegram";
import { parseShopify, parseWoo } from "./parse";
import { saveStoreOrder, validSignature, type StoreSource } from "./index";

/**
 * One webhook request from a store. Answers 401 to a bad signature, 200 to everything the
 * store should not resend (saved, already saved, not an order), 500 when saving failed so the
 * store tries again later (both stores retry failed deliveries).
 */
export async function handleStoreWebhook(source: StoreSource, request: Request) {
  const raw = await request.text();
  const h = request.headers;
  const signature = source === "SHOPIFY" ? h.get("x-shopify-hmac-sha256") : h.get("x-wc-webhook-signature");

  // WooCommerce checks the address with a "webhook_id=…" ping when the webhook is saved (no order in it).
  if (source === "WOOCOMMERCE" && /^webhook_id=\d+$/.test(raw.trim())) return Response.json({ ok: true });

  const s = await db.settings.findUnique({ where: { id: 1 }, select: { shopifySecret: true, wooSecret: true } });
  const secret = (source === "SHOPIFY" ? s?.shopifySecret : s?.wooSecret) ?? "";
  if (!secret) return Response.json({ error: "not connected" }, { status: 404 });
  if (!validSignature(raw, signature, secret)) return Response.json({ error: "bad signature" }, { status: 401 });

  const topic = source === "SHOPIFY" ? h.get("x-shopify-topic") : h.get("x-wc-webhook-topic");
  const wanted = source === "SHOPIFY" ? "orders/create" : "order.created";
  if (topic && topic !== wanted) return Response.json({ ok: true, ignored: topic });

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ ok: true, ignored: "not json" });
  }
  const order = source === "SHOPIFY" ? parseShopify(body) : parseWoo(body);
  if (!order) return Response.json({ ok: true, ignored: "no order id" });

  try {
    const saved = await saveStoreOrder(source, order);
    if (saved) {
      const base = new URL(request.url).origin;
      after(() => notifyNewOrder(saved.id, base).catch((e) => console.error("telegram alert failed", e)));
    }
    return Response.json({ ok: true, number: saved?.number ?? null });
  } catch (e) {
    console.error(`${source} order save failed`, e);
    return Response.json({ error: "save failed" }, { status: 500 });
  }
}
