import type { NextRequest } from "next/server";
import { isOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { mergeLabels } from "@/lib/labels";
import { fill } from "@/i18n/config";
import { getDictionary, getLocale } from "@/i18n/server";

function escape(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

/** GET /delivery/labels?ids=a,b,c → every courier label in one PDF, ready to print. */
export async function GET(request: NextRequest) {
  if (!(await isOwner())) return new Response("Unauthorized", { status: 401 });

  const ids = (request.nextUrl.searchParams.get("ids") ?? "").split(",").filter(Boolean).slice(0, 300);
  const orders = await db.order.findMany({
    where: { id: { in: ids }, labelUrl: { not: null } },
    select: { number: true, labelUrl: true },
    orderBy: { number: "asc" },
  });

  const result =
    orders.length > 0 ? await mergeLabels(orders.map((o) => ({ number: o.number, url: o.labelUrl! })), request.nextUrl.origin) : null;

  if (result && "pdf" in result) {
    return new Response(result.pdf as BodyInit, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="labels-${new Date().toISOString().slice(0, 10)}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  }

  // Nothing to print, or the courier did not give a label back: say which orders, in the seller's language.
  const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
  const message = result ? fill(t.courier.labelsFailed, { numbers: result.failed.map((n) => `#${n}`).join(", ") }) : t.courier.labelsNone;
  const html = `<!doctype html><html lang="${locale}" dir="${locale === "ar" ? "rtl" : "ltr"}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(t.courier.labelsTitle)}</title><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;line-height:1.6"><p>${escape(message)}</p></body></html>`;
  return new Response(html, { status: result ? 502 : 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
