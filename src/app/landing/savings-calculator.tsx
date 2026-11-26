"use client";

import { useId, useState } from "react";
import { fill, type Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ar";
import { formatDZD } from "@/lib/money";
import { cn } from "@/lib/utils";
import { EXAMPLE_AD_COST, EXAMPLE_RETURN_FEE, MONTHLY_PRICE } from "./offer";

type Key = "orders" | "rate" | "fee" | "ad" | "avoided";

const FIELDS: { key: Key; min: number; max: number; step: number; start: number; unit: "count" | "percent" | "dzd" }[] = [
  { key: "orders", min: 5, max: 200, step: 5, start: 20, unit: "count" },
  { key: "rate", min: 5, max: 50, step: 1, start: 25, unit: "percent" },
  { key: "fee", min: 200, max: 1000, step: 50, start: EXAMPLE_RETURN_FEE, unit: "dzd" },
  { key: "ad", min: 0, max: 2000, step: 50, start: EXAMPLE_AD_COST, unit: "dzd" },
  { key: "avoided", min: 10, max: 50, step: 5, start: 20, unit: "percent" },
];

/** Works out what returns cost a seller each month, and what avoiding some of them is worth. All on the device. */
export function SavingsCalculator({ t, locale }: { t: Dictionary; locale: Locale }) {
  const C = t.landing.calc;
  const id = useId();
  const [v, setV] = useState<Record<Key, number>>(
    () => Object.fromEntries(FIELDS.map((f) => [f.key, f.start])) as Record<Key, number>,
  );

  const num = new Intl.NumberFormat(locale === "ar" ? "ar-DZ-u-nu-latn" : "fr-DZ", { maximumFractionDigits: 1 });
  const pct = (n: number) => (locale === "ar" ? `${num.format(n)}%` : `${num.format(n)} %`);
  const show = (unit: (typeof FIELDS)[number]["unit"], n: number) =>
    unit === "dzd" ? formatDZD(n, locale) : unit === "percent" ? pct(n) : num.format(n);

  const returns = Math.round((v.orders * 30 * v.rate) / 100);
  const perReturn = v.fee + v.ad;
  const loss = returns * perReturn;
  const saved = Math.round((loss * v.avoided) / 100);
  const times = Math.floor((saved / MONTHLY_PRICE) * 10) / 10;
  const price = formatDZD(MONTHLY_PRICE, locale);

  const labels: Record<Key, string> = {
    orders: C.ordersPerDay,
    rate: C.returnRate,
    fee: C.returnFee,
    ad: C.adCost,
    avoided: C.avoided,
  };

  return (
    <div className="grid gap-10 lg:grid-cols-12 lg:gap-x-10">
      <fieldset className="min-w-0 space-y-7 lg:col-span-6">
        <legend className="sr-only">{C.legend}</legend>
        {FIELDS.map((f) => (
          <div key={f.key} className={cn(f.key === "avoided" && "rounded-xl bg-card p-4 sm:-mx-4")}>
            <div className="flex items-baseline justify-between gap-4">
              <label htmlFor={`${id}-${f.key}`} className="text-[17px] font-medium">
                {labels[f.key]}
              </label>
              <output
                htmlFor={`${id}-${f.key}`}
                className="text-[22px] font-bold tracking-[-0.01em] tabular-nums"
              >
                {show(f.unit, v[f.key])}
              </output>
            </div>
            <input
              id={`${id}-${f.key}`}
              type="range"
              min={f.min}
              max={f.max}
              step={f.step}
              value={v[f.key]}
              onChange={(e) => setV((s) => ({ ...s, [f.key]: Number(e.target.value) }))}
              className="mt-3 h-8 w-full cursor-pointer accent-primary"
            />
          </div>
        ))}
      </fieldset>

      <div aria-live="polite" className="rounded-2xl bg-card p-6 sm:p-8 lg:col-span-6">
        <p className="text-[17px]">{fill(C.returnsPerMonth, { count: num.format(returns), amount: formatDZD(perReturn, locale) })}</p>

        <p className="mt-8 text-[16px] text-muted-foreground">{C.monthlyLoss}</p>
        <p className="mt-1 text-[clamp(40px,5vw,72px)] leading-none font-bold tracking-[-0.03em] text-negative tabular-nums">
          {formatDZD(loss, locale)}
        </p>

        <div className="mt-8 rounded-xl bg-hue-soft p-5 text-hue-ink">
          <p className="text-[16px]">{fill(C.youSave, { percent: pct(v.avoided) })}</p>
          <p className="mt-1 text-[clamp(34px,4vw,56px)] leading-none font-bold tracking-[-0.03em] tabular-nums">
            {formatDZD(saved, locale)}
          </p>
        </div>

        <p className="mt-6 text-[17px] font-semibold">
          {saved >= MONTHLY_PRICE ? fill(C.pays, { price, times: num.format(times) }) : fill(C.notYet, { price })}
        </p>
        <p className="mt-4 text-sm text-muted-foreground">{C.note}</p>
      </div>
    </div>
  );
}
