import { handleStoreWebhook } from "@/lib/stores/webhook";

/** POST /api/webhooks/woocommerce ← WooCommerce "Order created" webhook (Settings → Advanced → Webhooks). */
export async function POST(request: Request) {
  return handleStoreWebhook("WOOCOMMERCE", request);
}
