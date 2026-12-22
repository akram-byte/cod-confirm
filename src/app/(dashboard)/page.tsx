import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronLeft } from "lucide-react";
import { DayCharts } from "@/components/stats/lazy-charts";
import { PageIntro } from "@/components/page-intro";
import { Segmented } from "@/components/segmented";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDZD } from "@/lib/money";
import { formatPercent } from "@/lib/format";
import { addDays, getStats, parseRange } from "@/lib/stats";
import { countToRescue, stageTotals } from "@/lib/today-counts";
import { telegramEnabled } from "@/lib/telegram";
import { envCourierName } from "@/lib/courier/config";
import { cn } from "@/lib/utils";
import { getDictionary, getLocale } from "@/i18n/server";
import { fill } from "@/i18n/config";
import { STAGES, boardHref } from "./board/types";
import { SetupList, type SetupStep } from "./setup-list";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.nav.home };
}

/** Steps of the get-started checklist, or null once it is hidden or finished. */
async function setupSteps(): Promise<SetupStep[] | null> {
  const s = await db.settings.findUnique({
    where: { id: 1 },
    select: { setupHidden: true, storeName: true, feesCheckedAt: true, courier: true, telegramChatId: true },
  });
  if (!s || s.setupHidden) return null;
  const [products, orders] = await Promise.all([db.product.count({ where: { active: true } }), db.order.count()]);
  const steps: SetupStep[] = [
    { key: "name", done: !!s.storeName, href: "/settings?s=name" },
    { key: "product", done: products > 0, href: "/products" },
    { key: "fees", done: !!s.feesCheckedAt, href: "/settings?s=fees" },
    { key: "courier", done: !!(s.courier || envCourierName()), href: "/settings?s=courier" },
    ...(telegramEnabled() ? [{ key: "telegram" as const, done: !!s.telegramChatId, href: "/settings?s=telegram" }] : []),
    { key: "order", done: orders > 0, href: "/orders/new" },
  ];
  return steps.every((x) => x.done) ? null : steps;
}

const RANGES = ["7d", "30d", "month"] as const;

/** What waits for the seller, then how the shop is doing. */
export default async function HomePage({ searchParams }: PageProps<"/">) {
  const [, sp] = await Promise.all([requireOwner(), searchParams]);
  // The order list was here before: old bookmarks and Telegram links still open it.
  if (typeof sp.stage === "string") {
    const kept = Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []));
    redirect(`/todo?${new URLSearchParams(kept)}`);
  }
  const range = parseRange({ range: sp.range });
  const length = Math.round((Date.parse(range.to) - Date.parse(range.from)) / 86_400_000) + 1;
  const before = { from: addDays(range.from, -length), to: addDays(range.from, -1) };
  const [t, locale, setup, totals, toRescue, now, past] = await Promise.all([
    getDictionary(),
    getLocale(),
    setupSteps(),
    stageTotals(),
    countToRescue(),
    getStats(range),
    getStats(before),
  ]);
  const h = t.home;
  const money = (n: number) => formatDZD(n, locale);
  const pct = (n: number | null) => formatPercent(n, locale);

  const figures: { label: string; value: string; change: number | null; bad?: boolean }[] = [
    { label: t.stats.profit, value: money(now.profit), change: past.profit > 0 ? (now.profit - past.profit) / past.profit : null, bad: now.profit < 0 },
    { label: t.stats.sales, value: money(now.sales), change: past.sales > 0 ? (now.sales - past.sales) / past.sales : null },
    // A rate against a rate: the difference in points, not a percentage of a percentage.
    { label: t.stats.confirmationRate, value: pct(now.confirmationRate), change: diff(now.confirmationRate, past.confirmationRate) },
    { label: t.stats.deliveryRate, value: pct(now.deliveryRate), change: diff(now.deliveryRate, past.deliveryRate) },
  ];

  return (
    <>
      <PageIntro title={t.nav.home} />
      {setup && <SetupList steps={setup} />}

      <ul className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
        {STAGES.map((key) => {
          const { count, value } = totals[key];
          // The first job of the day stands out: people waiting for a call.
          const lead = key === "call" && count > 0;
          const danger = key === "road" && toRescue > 0;
          return (
            <li key={key} className="flex">
              <Link
                href={boardHref("/todo", key)}
                className={cn(
                  "group flex w-full flex-col overflow-hidden rounded-lg border shadow-(--lift) outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  lead ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-input",
                )}
              >
                <span className="flex-1 px-3.5 pt-3 pb-2.5 md:px-4">
                  <span className={cn("block text-[15px]", !lead && "text-muted-foreground")}>{t.board.stages[key]}</span>
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="text-[28px] leading-9 font-semibold tabular-nums">{count}</span>
                    <span className={cn("text-sm tabular-nums", !lead && "text-muted-foreground")}>{money(value)}</span>
                  </span>
                </span>
                <span
                  className={cn(
                    "flex items-center justify-between gap-2 border-t px-3.5 py-2 text-sm font-medium md:px-4",
                    lead ? "border-primary-foreground/25" : danger ? "bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]" : "bg-muted text-primary",
                  )}
                >
                  <span>{danger ? fill(h.rescue, { count: toRescue }) : count > 0 ? h.next[key] : h.nothing}</span>
                  <ChevronLeft className="size-4 shrink-0 transition-transform duration-150 group-hover:-translate-x-0.5 ltr:rotate-180 ltr:group-hover:translate-x-0.5" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h2 className="text-lg font-semibold">{h.results}</h2>
        <Segmented
          label={t.stats.rangeLabel}
          className="max-md:w-full"
          full
          value={range.preset}
          items={RANGES.map((r) => ({ key: r, label: t.stats.ranges[r], href: `/?range=${r}` }))}
        />
      </div>
      <div className="grid gap-3 md:gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <DayCharts
          className="shadow-(--lift)"
          data={now.days.map(({ day, orders, confirmed, delivered, profit }) => ({ day, orders, confirmed, delivered, profit }))}
          empty={{ orders: now.orders === 0, profit: now.orders === 0 && now.adSpend === 0 }}
        />
        <section className="flex flex-col overflow-hidden rounded-lg border bg-card shadow-(--lift) max-lg:order-first">
          <h3 className="sr-only">{h.results}</h3>
          <dl className="grid flex-1 max-lg:grid-cols-2 lg:divide-y">
            {figures.map((f, i) => (
              <div key={f.label} className={cn("px-3.5 py-2.5 md:px-4", i > 1 && "max-lg:border-t", i % 2 === 1 && "max-lg:border-s")}>
                <dt className="text-sm text-muted-foreground">{f.label}</dt>
                <dd className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className={cn("text-xl leading-7 font-semibold tabular-nums", f.bad && "text-negative")}>{f.value}</span>
                  <Change value={f.change} text={formatPercent(Math.abs(f.change ?? 0), locale)} up={h.up} down={h.down} />
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex items-center justify-between gap-3 border-t bg-muted px-3.5 py-2 text-sm md:px-4">
            <span className="text-muted-foreground">{figures.some((f) => f.change !== null) && fill(h.compared, { days: length })}</span>
            <Link href={`/stats?range=${range.preset}`} className="shrink-0 rounded-md font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
              {h.details}
            </Link>
          </div>
        </section>
      </div>
    </>
  );
}

const diff = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);

function Change({ value, text, up, down }: { value: number | null; text: string; up: string; down: string }) {
  if (value === null || Math.abs(value) < 0.005) return null;
  const Icon = value > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-sm font-medium tabular-nums", value > 0 ? "text-positive" : "text-negative")}>
      <Icon className="size-3.5" aria-hidden />
      <span className="sr-only">{value > 0 ? up : down}</span>
      {text}
    </span>
  );
}
