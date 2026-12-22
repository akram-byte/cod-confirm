import "server-only";
import { db } from "@/lib/db";

const DAYS = 60;
const MIN_CALLS = 60; // before that, the numbers say nothing
const MIN_IN_WINDOW = 15;
const MIN_GAIN = 0.1; // the window must beat the average by 10 points

export type CallHour = { hour: number; calls: number; answered: number };

/** The 2-hour window (8:00 to 22:00) when customers answer clearly more often, or null. */
export function bestWindow(hours: CallHour[]) {
  const calls = hours.reduce((s, h) => s + h.calls, 0);
  if (calls < MIN_CALLS) return null;
  const average = hours.reduce((s, h) => s + h.answered, 0) / calls;
  let best: { from: number; to: number; rate: number } | null = null;
  for (let from = 8; from <= 20; from++) {
    const window = hours.filter((h) => h.hour === from || h.hour === from + 1);
    const n = window.reduce((s, h) => s + h.calls, 0);
    if (n < MIN_IN_WINDOW) continue;
    const rate = window.reduce((s, h) => s + h.answered, 0) / n;
    if (rate >= average + MIN_GAIN && (!best || rate > best.rate)) best = { from, to: from + 2, rate };
  }
  return best;
}

/** When this shop's customers pick up, from its own calls of the last 60 days. */
export async function bestCallTime() {
  const since = new Date(Date.now() - DAYS * 86_400_000);
  const hours = await db.$queryRaw<CallHour[]>`
    SELECT EXTRACT(HOUR FROM "createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Africa/Algiers')::int AS "hour",
           COUNT(*)::int AS "calls",
           COUNT(*) FILTER (WHERE "outcome" <> 'NO_ANSWER'::"CallOutcome")::int AS "answered"
    FROM "CallLog" WHERE "createdAt" >= ${since} GROUP BY 1`;
  return bestWindow(hours);
}
