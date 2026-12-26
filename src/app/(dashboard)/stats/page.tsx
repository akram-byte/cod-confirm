import type { Metadata } from "next";
import { KpiStrip } from "@/components/stats/kpi-strip";
import { OrderJourney } from "@/components/stats/order-outcomes";
import { PageIntro } from "@/components/page-intro";
import { DayCharts } from "@/components/stats/lazy-charts";
import { PhoneTabs } from "@/components/phone-tabs";
import { Segmented } from "@/components/segmented";
import { RangePicker } from "@/components/stats/range-picker";
import { getStats, parseRange, todayKey } from "@/lib/stats";
import { formatDZD } from "@/lib/money";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getDictionary, getLocale } from "@/i18n/server";
import { fill } from "@/i18n/config";
import { wilayaLabel, getWilaya } from "@/lib/algeria";
import { BAD_RETURN_RATE, MIN_PARCELS, deskReturnRate, getWilayaReport, homeReturnRate, returnRate, suggestDeskOnly } from "@/lib/wilaya-report";
import { AdSpendCard } from "./ad-spend";
import { AdLinks } from "./ad-links";
import { Campaigns } from "./campaigns";
import { getCampaignReport, recentCampaigns } from "@/lib/campaign-report";
import { ProductCosts } from "./product-costs";
import { getProductReport } from "@/lib/product-report";
import { db } from "@/lib/db";
import { WilayaReturns, type WilayaReturnRow } from "./wilaya-returns";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.nav.stats };
}

/** One question per view, each on one screen: ?view=… */
const VIEWS = ["overview", "products", "wilayas", "ads"] as const;

export default async function StatsPage({ searchParams }: PageProps<"/stats">) {
  const sp = await searchParams;
  const range = parseRange(sp);
  const view = VIEWS.find((v) => v === sp.view) ?? "overview";
  const [t, locale, s, report, productReport, products, campaignRows, campaigns] = await Promise.all([
    getDictionary(),
    getLocale(),
    getStats(range),
    getWilayaReport(range),
    getProductReport(range),
    db.product.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], select: { id: true, name: true } }),
    view === "ads" ? getCampaignReport(range) : [],
    view === "ads" ? recentCampaigns() : [],
  ]);
  const wilayaRows: WilayaReturnRow[] = report.map((r) => {
    const w = getWilaya(r.wilayaCode);
    const rr = returnRate(r);
    return {
      wilayaCode: r.wilayaCode,
      label: w ? wilayaLabel(w, locale) : String(r.wilayaCode),
      delivered: r.delivered,
      returned: r.returned,
      returnRate: rr,
      homeRate: homeReturnRate(r),
      deskRate: deskReturnRate(r),
      loss: r.loss,
      net: r.net,
      deskOnly: r.deskOnly,
      hasFee: r.hasFee,
      suggest: suggestDeskOnly(r),
      bad: rr !== null && rr >= BAD_RETURN_RATE && r.delivered + r.returned >= MIN_PARCELS,
    };
  });
  const money = (n: number) => formatDZD(n, locale);
  const pct = (n: number | null) => formatPercent(n, locale);
  const chartDays = s.days.map(({ day, orders, confirmed, delivered, profit }) => ({
    day,
    orders,
    confirmed,
    delivered,
    profit,
  }));

  const breakdown = [
    { label: t.stats.sales, value: s.sales, sign: 1 },
    { label: t.stats.productCost, value: s.productCost, sign: -1 },
    { label: t.stats.deliveryFees, value: s.deliveryFees, sign: -1 },
    { label: t.stats.returnCosts, value: s.returnCosts, sign: -1 },
    { label: t.stats.adSpend, value: s.adSpend, sign: -1 },
  ];

  const rangeQuery = range.preset === "custom" ? `from=${range.from}&to=${range.to}` : `range=${range.preset}`;
  const key = `${range.from}-${range.to}`;
  const card = "rounded-lg border bg-card p-4";

  return (
    <div>
      <PageIntro title={t.nav.stats}>
        <Segmented
          label={t.pages.stats.title}
          className="max-md:w-full"
          full
          value={view}
          items={VIEWS.map((v) => ({ key: v, label: t.stats.views[v], href: `/stats?${rangeQuery}&view=${v}` }))}
        />
        <RangePicker key={key} from={range.from} to={range.to} preset={range.preset} />
      </PageIntro>

      {view === "overview" && (
        <>
          <KpiStrip
            className="mb-3 shrink-0"
            items={[
              { label: t.stats.profit, value: money(s.profit), tone: s.profit < 0 ? "bad" : undefined, lead: true },
              { label: t.stats.orders, value: String(s.orders), hint: fill(t.stats.pending, { count: s.pending }) },
              { label: t.stats.confirmationRate, value: pct(s.confirmationRate), formula: t.stats.confirmationHint },
              { label: t.stats.deliveryRate, value: pct(s.deliveryRate), hint: fill(t.stats.onTheRoad, { count: s.shipped }) },
              {
                label: t.stats.returnRate,
                value: pct(s.returnRate),
                formula: t.stats.returnHint,
                tone: s.returnRate !== null && s.returnRate > 0.25 ? "bad" : undefined,
              },
            ]}
          />
          <PhoneTabs
            label={t.pages.stats.title}
            labels={[t.stats.parts.charts, t.stats.parts.money, t.stats.parts.journey, t.stats.parts.reasons]}
            className="gap-4 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
          >
            <DayCharts data={chartDays} empty={{ orders: s.orders === 0, profit: s.orders === 0 && s.adSpend === 0 }} />
            <section className={card}>
              <h2 className="mb-1 text-base font-semibold">{t.stats.profitTitle}</h2>
              <dl className="text-[15px]">
                {breakdown.map((b) => (
                  <div key={b.label} className="flex justify-between gap-2 border-b border-rule py-1.5">
                    <dt className="text-muted-foreground">{b.label}</dt>
                    <dd className="tabular-nums">
                      {b.sign < 0 && b.value > 0 ? "− " : ""}
                      {money(b.value)}
                    </dd>
                  </div>
                ))}
                <div className="flex justify-between gap-2 pt-2.5 text-lg font-semibold">
                  <dt>{t.stats.profit}</dt>
                  <dd className={cn("tabular-nums", s.profit < 0 && "text-negative")}>{money(s.profit)}</dd>
                </div>
              </dl>
            </section>
            <OrderJourney
              t={t}
              locale={locale}
              data={{
                orders: s.orders,
                pending: s.pending,
                cancelled: s.cancelled,
                confirmed: s.confirmed,
                shipped: s.shipped,
                delivered: s.delivered,
                returned: s.returned,
              }}
            />
            {s.cancelled > 0 ? (
              <section className={card}>
                <h2 className="mb-3 text-base font-semibold">{t.stats.cancelReasonsTitle}</h2>
                <ul className="space-y-2.5 text-sm">
                  {s.cancelReasons.map(({ reason, count }) => (
                    <li key={reason ?? "none"}>
                      <div className="flex justify-between gap-2">
                        <span>{reason ? t.cancelReason[reason] : t.stats.cancelNoReason}</span>
                        <span className="tabular-nums">
                          <span className="font-medium">{count}</span> <span className="text-muted-foreground">({pct(count / s.cancelled)})</span>
                        </span>
                      </div>
                      <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn("h-full rounded-full", reason ? "bg-data" : "bg-muted-foreground/40")}
                          style={{ width: `${(count / s.cancelled) * 100}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </PhoneTabs>
        </>
      )}
      {view === "products" && (
        <div>
          <ProductCosts rows={productReport.rows} generalAds={productReport.generalAds} t={t} locale={locale} />
        </div>
      )}
      {view === "wilayas" && (
        <div>
          <WilayaReturns rows={wilayaRows} />
        </div>
      )}
      {view === "ads" && (
        <div className="w-full max-w-4xl space-y-4">
          <Campaigns rows={campaignRows} t={t} locale={locale} />
          <AdSpendCard key={key} today={todayKey()} entries={s.adEntries} products={products} campaigns={campaigns} />
          <AdLinks open={campaigns.length === 0} />
        </div>
      )}
      {view !== "ads" && <p className="mt-4 text-sm text-muted-foreground">{t.stats.basis}</p>}
    </div>
  );
}
