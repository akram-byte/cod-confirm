"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { Segmented } from "@/components/segmented";

const PRESETS = ["today", "7d", "30d", "month"] as const;

export function RangePicker({ from, to, preset }: { from: string; to: string; preset: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const view = useSearchParams().get("view");
  const href = (range: string) => `${pathname}?${range}${view ? `&view=${view}` : ""}`;
  // The exact dates open on demand.
  const [dates, setDates] = useState(preset === "custom");
  const [a, setA] = useState(from);
  const [b, setB] = useState(to);

  return (
    <div className="flex flex-wrap items-center gap-2 max-md:w-full">
      <Segmented
        label={t.stats.rangeLabel}
        className="max-md:flex-1"
        value={preset}
        items={PRESETS.map((p) => ({ key: p, label: t.stats.ranges[p], href: href(`range=${p}`) }))}
      />
      <Button variant="outline" size="icon" className="size-11" aria-label={t.stats.ranges.custom} aria-expanded={dates} onClick={() => setDates(!dates)}>
        <CalendarDays className="size-5" />
      </Button>
      <form
        className={cn("flex items-center gap-1.5 max-md:w-full", !dates && "hidden")}
        onSubmit={(e) => {
          e.preventDefault();
          if (a && b) router.replace(href(`from=${a}&to=${b}`));
        }}
      >
        <Input type="date" value={a} onChange={(e) => setA(e.target.value)} className="h-10 min-w-0 flex-1 md:w-36" aria-label={t.orders.filters.from} />
        <span className="text-muted-foreground">–</span>
        <Input type="date" value={b} onChange={(e) => setB(e.target.value)} className="h-10 min-w-0 flex-1 md:w-36" aria-label={t.orders.filters.to} />
        <Button type="submit" className="h-10" variant={preset === "custom" ? "default" : "outline"}>
          {t.stats.apply}
        </Button>
      </form>
    </div>
  );
}
