"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { baseUrl } from "@/lib/base-url";
import { notifyNewOrder } from "@/lib/telegram";
import { createOrder, fieldErrors, orderInputSchema, type FieldErrors } from "@/lib/orders";
import { clientIp, hit } from "@/lib/rate-limit";
import { normalizePhone } from "@/lib/phone";
import { refusesPhone } from "@/lib/customers";
import { saveDraft } from "@/lib/drafts";
import { metaClickData } from "@/lib/meta-capi";
import { adFromUrl } from "@/lib/campaign";
import { upsellOf } from "@/lib/upsell";
import { z } from "zod";

export type PublicOrderState =
  | { ok: true; number: number; id: string; total: number; track: string }
  | { ok: false; errors?: FieldErrors; error?: "tooMany" | "unavailable" | "soldOut" | "extraGone" | "refused" | "unknown" };

// 5 orders per device (IP) every 15 minutes.
const MAX_ORDERS = 5;
const WINDOW_MS = 15 * 60 * 1000;

export async function submitPublicOrder(formData: FormData): Promise<PublicOrderState> {
  // Honeypot: real people never see this field. Bots fill it — pretend it worked.
  if (String(formData.get("website") ?? "").trim() !== "") return { ok: true, number: 0, id: "", total: 0, track: "" };

  const parsed = orderInputSchema.safeParse({
    productId: formData.get("productId"),
    quantity: formData.get("quantity"),
    variantIds: formData.getAll("variantId"),
    customerName: formData.get("customerName"),
    phone: formData.get("phone"),
    wilayaCode: formData.get("wilayaCode"),
    communeId: formData.get("communeId"),
    deliveryType: formData.get("deliveryType"),
    address: formData.get("address") ?? "",
    note: "",
  });
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };

  if (await hit(`order:${await clientIp()}`, MAX_ORDERS, WINDOW_MS)) return { ok: false, error: "tooMany" };

  try {
    if (await refusesPhone(parsed.data.phone)) return { ok: false, error: "refused" };
    const fill = Number(formData.get("fillMs"));
    const device = String(formData.get("deviceId") ?? "");
    const { productId, quantity, variantIds, ...customer } = parsed.data;
    const lines = [{ productId, quantity, variantIds }];
    let prices: Record<string, number> | undefined;
    const extraId = String(formData.get("extraId") ?? "");
    if (extraId) {
      // Offer changed or sold out since the page was opened: said to the customer, never charged another price.
      const extra = await upsellOf(productId);
      const choice = extra?.choices.find((c) => c.id === formData.get("extraVariantId"));
      if (!extra || extra.id !== extraId || extra.price !== Number(formData.get("extraPrice")) || !choice || choice.left === 0) return { ok: false, error: "extraGone" };
      lines.push({ productId: extra.id, quantity: 1, variantIds: [choice.id] });
      prices = { [extra.id]: extra.price };
    }
    const result = await createOrder({ ...customer, lines }, "FORM", {
      prices,
      signals: {
        // Missing or odd values (no JavaScript, old page) give no signal rather than a false alarm.
        fillSeconds: Number.isFinite(fill) && fill > 0 && fill < 86_400_000 ? Math.round(fill / 1000) : null,
        deviceId: /^[A-Za-z0-9]{16,64}$/.test(device) ? device : null,
      },
      // Ad click data for the Meta Conversions API (nothing when it is off).
      meta: await metaClickData(String(formData.get("pageUrl") ?? "")).catch(() => ({})),
      ad: adFromUrl(formData.get("pageUrl")),
    });
    if ("error" in result) {
      if (result.error === "product") return { ok: false, error: "unavailable" };
      if (result.error === "soldOut") return { ok: false, error: "soldOut" };
      if (result.error === "variant") return { ok: false, errors: { variantIds: "variant" } };
      return { ok: false, errors: { [result.error === "commune" ? "communeId" : "wilayaCode"]: result.error } };
    }
    revalidatePath("/orders");
    // Telegram alert after the reply is sent: the customer never waits for it.
    const base = await baseUrl();
    after(() => notifyNewOrder(result.id, base).catch((e) => console.error("telegram alert failed", e)));
    return { ok: true, number: result.number, id: result.id, total: result.total, track: result.trackToken };
  } catch (e) {
    console.error("public order failed", e);
    return { ok: false, error: "unknown" };
  }
}

const draftSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
  productId: z.string().min(1).max(40),
  phone: z.string().max(20),
  customerName: z.string().trim().max(80),
  wilayaCode: z.coerce.number().int().min(1).max(99).nullable(),
  communeId: z.coerce.number().int().min(1).nullable(),
  quantity: z.coerce.number().int().min(1).max(99),
  pageUrl: z.string().max(4000).catch(""),
});

/** Saves what the customer typed once the phone is valid (abandoned orders). Silent: never blocks the form. */
export async function savePublicDraft(input: z.input<typeof draftSchema>): Promise<void> {
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) return;
  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return;
  // A form visit saves a few times while typing; 30 saves per device every 15 minutes is plenty.
  if (await hit(`draft:${await clientIp()}`, 30, WINDOW_MS)) return;
  try {
    // Nobody to call back: this order would be refused.
    if (await refusesPhone(phone)) return;
    const { pageUrl, ...draft } = parsed.data;
    await saveDraft({ ...draft, phone, customerName: draft.customerName || null, ad: adFromUrl(pageUrl) });
  } catch (e) {
    console.error("save draft failed", e);
  }
}
