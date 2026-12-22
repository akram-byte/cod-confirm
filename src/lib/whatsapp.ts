import { toInternational } from "@/lib/phone";

// {track} is the full link to the customer's tracking page ("" where there is no order yet).
export const TEMPLATE_PLACEHOLDERS = ["name", "store", "order", "product", "total", "wilaya", "track"] as const;

/** wa.me link with the template filled in. */
export function whatsappUrl(phone: string, template: string, values: Record<(typeof TEMPLATE_PLACEHOLDERS)[number], string>) {
  const text = template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? values[k as keyof typeof values] : m));
  return `https://wa.me/${toInternational(phone)}${text.trim() ? `?text=${encodeURIComponent(text)}` : ""}`;
}
