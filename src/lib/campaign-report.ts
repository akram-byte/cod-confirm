import "server-only";
import { db } from "@/lib/db";
import { startOfDay } from "@/lib/format";
import type { DateRange } from "@/lib/stats";

/*
 * Real profit per ad campaign, for orders placed in the range.
 *
 *   margin  = what the delivered orders sold for − what the products cost
 *   returns = return costs of the returned orders
 *   ads     = ad spend entered for this campaign
 *   profit  = margin − returns − ads
 *
 * Orders without a campaign (typed by hand, or a link without utm_campaign) are in one row, last.
 */

const DAY_MS = 86_400_000;
/** Campaigns offered in the ad spend form: those seen in this many days. */
const RECENT_DAYS = 60;

type Totals = {
  orders: number;
  delivered: number;
  returned: number;
  cancelled: number;
  /** Still to call, to send or on the road: their result is not in the profit yet. */
  open: number;
  margin: number;
  returns: number;
};

/** noSpend: profit unknown until the spend is entered. early: most orders have no result yet. */
export type Verdict = "noSpend" | "early" | "winning" | "losing";

export type CampaignRow = Totals & {
  campaign: string; // "" = unknown
  ads: number;
  profit: number;
  adsPerDelivered: number | null;
  verdict: Verdict | null; // null for the unknown row
  /** Per ad of the campaign, best first. No spend: the seller enters it per campaign. */
  adList: (Totals & { name: string })[];
};

const empty = (): Totals => ({ orders: 0, delivered: 0, returned: 0, cancelled: 0, open: 0, margin: 0, returns: 0 });

function verdictOf(r: { orders: number; open: number; ads: number; profit: number }): Verdict {
  if (r.ads === 0) return "noSpend";
  if (r.profit > 0) return "winning"; // open orders can still add to it
  return r.open * 2 > r.orders ? "early" : "losing";
}

export async function getCampaignReport(range: Pick<DateRange, "from" | "to">): Promise<CampaignRow[]> {
  const start = startOfDay(range.from)!;
  const end = new Date(startOfDay(range.to)!.getTime() + DAY_MS);
  const [orders, spend] = await Promise.all([
    db.order.findMany({
      where: { createdAt: { gte: start, lt: end } },
      select: { campaign: true, adName: true, status: true, subtotal: true, returnCost: true, items: { select: { quantity: true, unitCost: true } } },
    }),
    db.campaignAdSpend.groupBy({
      by: ["campaign"],
      where: { date: { gte: new Date(`${range.from}T00:00:00Z`), lte: new Date(`${range.to}T00:00:00Z`) } },
      _sum: { amount: true },
    }),
  ]);

  const rows = new Map<string, { total: Totals; ads: number; byAd: Map<string, Totals> }>();
  const row = (campaign: string) => {
    let r = rows.get(campaign);
    if (!r) rows.set(campaign, (r = { total: empty(), ads: 0, byAd: new Map() }));
    return r;
  };

  for (const o of orders) {
    const r = row(o.campaign);
    const targets = [r.total];
    if (o.adName) {
      const ad = r.byAd.get(o.adName) ?? empty();
      r.byAd.set(o.adName, ad);
      targets.push(ad);
    }
    for (const x of targets) {
      x.orders++;
      if (o.status === "DELIVERED") {
        x.delivered++;
        x.margin += o.subtotal - o.items.reduce((n, i) => n + i.quantity * i.unitCost, 0);
      } else if (o.status === "RETURNED") {
        x.returned++;
        x.returns += o.returnCost;
      } else if (o.status === "CANCELLED") x.cancelled++;
      else x.open++;
    }
  }
  for (const s of spend) row(s.campaign).ads += s._sum.amount ?? 0;

  return [...rows]
    .map(([campaign, { total, ads, byAd }]) => {
      const profit = total.margin - total.returns - ads;
      return {
        ...total,
        campaign,
        ads,
        profit,
        adsPerDelivered: ads > 0 && total.delivered > 0 ? Math.round(ads / total.delivered) : null,
        verdict: campaign ? verdictOf({ ...total, ads, profit }) : null,
        adList: [...byAd].map(([name, x]) => ({ name, ...x })).sort((a, b) => b.margin - b.returns - (a.margin - a.returns)),
      };
    })
    .sort((a, b) => Number(!a.campaign) - Number(!b.campaign) || b.profit - a.profit || b.orders - a.orders);
}

/** Campaign names for the ad spend form, the latest first. */
export async function recentCampaigns(now = Date.now()) {
  const since = new Date(now - RECENT_DAYS * DAY_MS);
  const [orders, spend] = await Promise.all([
    db.order.groupBy({ by: ["campaign"], where: { campaign: { not: "" }, createdAt: { gte: since } }, _max: { createdAt: true } }),
    db.campaignAdSpend.groupBy({ by: ["campaign"], where: { date: { gte: since } }, _max: { date: true } }),
  ]);
  const last = new Map<string, number>();
  for (const [name, at] of [...orders.map((o) => [o.campaign, o._max.createdAt] as const), ...spend.map((s) => [s.campaign, s._max.date] as const)]) {
    last.set(name, Math.max(last.get(name) ?? 0, at?.getTime() ?? 0));
  }
  return [...last].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}
