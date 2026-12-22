"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { useI18n } from "@/i18n/client";
import { formatDZD } from "@/lib/money";

export type ChartDay = { day: string; orders: number; confirmed: number; delivered: number; profit: number };

const label = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/**
 * Orders per day: confirmed is a part of received, and delivered a part of confirmed, so the three
 * areas sit inside each other. One or two days have no line to draw: bars. Time runs left to right.
 */
export function OrdersChart({ data, className }: { data: ChartDay[]; className?: string }) {
  const { t } = useI18n();
  const config = {
    // One blue, deeper at each step: delivered orders (the money) are the strongest.
    orders: { label: t.stats.series.orders, color: "var(--chart-4)" },
    confirmed: { label: t.stats.series.confirmed, color: "var(--chart-2)" },
    delivered: { label: t.stats.series.delivered, color: "var(--data)" },
  } satisfies ChartConfig;
  const axes = [
    <CartesianGrid key="grid" vertical={false} stroke="var(--grid)" />,
    <XAxis key="x" dataKey="day" tickFormatter={label} tickLine={false} axisLine={false} minTickGap={24} />,
    <YAxis key="y" allowDecimals={false} tickLine={false} axisLine={false} width={40} />,
    <ChartTooltip key="tip" content={<ChartTooltipContent labelFormatter={(v) => label(String(v))} />} />,
    <ChartLegend key="legend" itemSorter={null} content={<ChartLegendContent />} />,
  ];
  const series = ["orders", "confirmed", "delivered"] as const;
  return (
    <div dir="ltr" className={className}>
      <ChartContainer config={config} className="aspect-auto h-full w-full">
        {data.length > 2 ? (
          <AreaChart data={data} margin={{ left: -20, right: 8, top: 4 }}>
            {axes}
            {series.map((k) => (
              <Area key={k} dataKey={k} type="linear" fill={`var(--color-${k})`} fillOpacity={1} stroke={`var(--color-${k})`} strokeWidth={1.5} isAnimationActive={false} />
            ))}
          </AreaChart>
        ) : (
          <BarChart data={data} margin={{ left: -20, right: 8, top: 4 }}>
            {axes}
            {series.map((k) => (
              <Bar key={k} dataKey={k} fill={`var(--color-${k})`} radius={[2, 2, 0, 0]} maxBarSize={48} isAnimationActive={false} />
            ))}
          </BarChart>
        )}
      </ChartContainer>
    </div>
  );
}

/** Profit per day: green above zero, red below. */
export function ProfitChart({ data, className }: { data: ChartDay[]; className?: string }) {
  const { t, locale } = useI18n();
  const config = { profit: { label: t.stats.series.profit, color: "var(--chart-1)" } } satisfies ChartConfig;
  return (
    <div dir="ltr" className={className}>
      <ChartContainer config={config} className="aspect-auto h-full w-full">
        <BarChart data={data} margin={{ left: 8, right: 4, top: 4 }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis dataKey="day" tickFormatter={label} tickLine={false} axisLine={false} minTickGap={16} />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={56}
            tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
          />
          <ReferenceLine y={0} stroke="var(--foreground)" strokeOpacity={0.35} />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(v) => label(String(v))}
                formatter={(value) => <span className="font-medium tabular-nums">{formatDZD(Number(value), locale)}</span>}
              />
            }
          />
          <Bar dataKey="profit" radius={[2, 2, 0, 0]} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.day} fill={d.profit < 0 ? "var(--negative)" : "var(--color-profit)"} />
            ))}
          </Bar>
        </BarChart>
      </ChartContainer>
    </div>
  );
}
