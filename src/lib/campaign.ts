/*
 * The ad that brought an order, read from the page address. The seller pastes one of the lines
 * below in the "URL parameters" field of the ad; Meta and TikTok fill in the names themselves.
 * No database here, so the browser can use it too.
 */

export type AdSource = { campaign: string; adName: string };
export const NO_AD: AdSource = { campaign: "", adName: "" };

export const META_PARAMS = "utm_source=facebook&utm_campaign={{campaign.name}}&utm_content={{ad.name}}";
export const TIKTOK_PARAMS = "utm_source=tiktok&utm_campaign=__CAMPAIGN_NAME__&utm_content=__CID_NAME__";

/** One spelling per name: spaces collapsed, cut at 120. A name the ad platform did not fill in is no name. */
export function cleanAdName(v: unknown) {
  const s = typeof v === "string" ? v.replace(/[\s\p{Cc}]+/gu, " ").trim().slice(0, 120).trim() : "";
  return /\{\{.*\}\}|^__[A-Z_]+__$/.test(s) ? "" : s;
}

/** Reads a full address, or a path with its query ("/products/x?utm_campaign=…", as Shopify sends it). */
export function adFromUrl(address: unknown): AdSource {
  if (typeof address !== "string" || !address) return NO_AD;
  try {
    const q = new URL(address.slice(0, 4000), "https://x.invalid").searchParams;
    const campaign = cleanAdName(q.get("utm_campaign"));
    return campaign ? { campaign, adName: cleanAdName(q.get("utm_content")) } : NO_AD;
  } catch {
    return NO_AD;
  }
}
