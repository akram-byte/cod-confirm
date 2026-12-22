import { NextResponse, type NextRequest } from "next/server";
import { sendDailySummary } from "@/lib/telegram";
import { deleteOldDrafts } from "@/lib/drafts";
import { cleanRateLimits } from "@/lib/rate-limit";
import { resendMetaPurchases } from "@/lib/meta-capi";
import { checkLowStock } from "@/lib/stock";

// Evening summary on Telegram, plus daily cleanup. Vercel Cron calls this (see vercel.json) with
// "Authorization: Bearer $CRON_SECRET". On a VPS, call it the same way from crontab.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  // Abandoned order forms are customer data: delete them after 30 days.
  await deleteOldDrafts().catch((e) => console.error("delete old drafts failed", e));
  await cleanRateLimits().catch((e) => console.error("clean rate limits failed", e));
  // Purchases Meta did not receive (down, token fixed later), inside its 7-day window.
  await resendMetaPurchases().catch((e) => console.error("meta capi resend failed", e));
  await checkLowStock().catch((e) => console.error("low stock check failed", e));
  try {
    const sent = await sendDailySummary(req.nextUrl.origin);
    return NextResponse.json({ ok: true, sent });
  } catch (e) {
    console.error("daily summary failed", e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
