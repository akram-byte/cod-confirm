import { handleStoreWebhook } from "@/lib/stores/webhook";

/** POST /api/webhooks/shopify ← Shopify "Order creation" webhook (Settings → Notifications → Webhooks). */
export async function POST(request: Request) {
  return handleStoreWebhook("SHOPIFY", request);
}
