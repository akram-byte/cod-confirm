"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";
import type { ChartDay } from "./charts";

// The chart library loads after the screen is on view, so numbers and lists appear first.
// The box around the chart holds its height: nothing shifts when it lands.
const Placeholder = () => <div className="h-full w-full rounded-md bg-muted" />;
const OrdersChart = dynamic(() => import("./charts").then((m) => m.OrdersChart), { ssr: false, loading: Placeholder });
const ProfitChart = dynamic(() => import("./charts").then((m) => m.ProfitChart), { ssr: false, loading: Placeholder });

/** Orders or profit per day, one at a time in the same place. */
export function DayCharts({ data, empty, className }: { data: ChartDay[]; empty: { orders: boolean; profit: boolean }; className?: string }) {
  const { t } = useI18n();
  const [show, setShow] = useState<"orders" | "profit">("orders");
  return (
    <section className={cn("flex flex-col rounded-lg border bg-card p-4", className)}>
      <div className="mb-3 flex gap-4">
        {(["orders", "profit"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={show === k}
            onClick={() => setShow(k)}
            className={cn(
              "h-9 border-b-2 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
              show === k ? "border-primary font-semibold" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {k === "orders" ? t.stats.ordersChart : t.stats.profitChart}
          </button>
        ))}
      </div>
      {empty[show] ? (
        <p className="rounded-md border border-dashed px-3 py-2.5 text-sm text-muted-foreground">{t.stats.noData}</p>
      ) : (
        <div className="relative h-52 md:h-auto md:min-h-56 md:flex-1">
          {/* Absolute: the chart takes the room that is left and never pushes the card taller. */}
          <div className="absolute inset-0">{show === "orders" ? <OrdersChart data={data} className="h-full" /> : <ProfitChart data={data} className="h-full" />}</div>
        </div>
      )}
    </section>
  );
}
