"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { saveStockSettings } from "../actions";
import { PhoneTabs } from "@/components/phone-tabs";
import { StockDialog, type StockMode, type StockProduct } from "../stock-dialog";
import { VariantCells } from "../variant-cells";

export function StockDetail({
  product,
  lowStockAt,
  stopWhenOut,
  advice,
  history,
}: {
  product: StockProduct;
  lowStockAt: number;
  stopWhenOut: boolean;
  advice: string;
  history: React.ReactNode;
}) {
  const { t } = useI18n();
  const s = t.stock;
  const [mode, setMode] = useState<StockMode | null>(null);
  const [low, setLow] = useState(String(lowStockAt));
  const [pending, startTransition] = useTransition();
  const sum = (k: "shelf" | "reserved" | "road") => product.cells.reduce((n, c) => n + c[k], 0);
  const left = product.cells.reduce((n, c) => n + (c.active ? Math.max(0, c.left) : 0), 0);

  const missing = product.cells.reduce((n, c) => n + Math.max(0, -c.left), 0);

  const save = (input: Parameters<typeof saveStockSettings>[1]) =>
    startTransition(async () => {
      const res = await saveStockSettings(product.id, input).catch(() => ({ ok: false }));
      if (res.ok) toast.success(t.common.saved);
      else toast.error(t.common.error);
    });

  const dialog = <StockDialog product={mode && product} start={mode ?? "RECEIVED"} onClose={() => setMode(null)} />;

  if (!product.tracked)
    return (
      <section className="rounded-lg border bg-card p-4 sm:p-5">
        <h2 className="text-base font-semibold">{s.notCounted}</h2>
        <p className="mt-1 max-w-prose text-[15px] text-muted-foreground">{s.intro}</p>
        <Button className="mt-4 h-11 px-4 text-[15px]" onClick={() => setMode("COUNTED")}>
          {s.countNow}
        </Button>
        {dialog}
      </section>
    );

  const figures: [string, number, string][] = [
    [s.toSell, left, s.toSellHint],
    [s.reserved, sum("reserved"), s.reservedHint],
    [s.shelf, sum("shelf"), s.shelfHint],
    [s.road, sum("road"), s.roadHint],
  ];

  return (
    <>
      <PhoneTabs
        label={s.title}
        labels={[s.parts.pieces, s.parts.history, s.parts.alerts]}
        className="gap-3 md:grid md:flex-1 md:grid-cols-[minmax(0,5fr)_minmax(0,3fr)] md:grid-rows-[auto_1fr]"
      >
        <section className="rounded-lg border bg-card">
          <dl className="grid grid-cols-4 border-b">
            {figures.map(([label, value, hint], i) => (
              <div key={label} className={cn("min-w-0 px-2.5 py-2.5 sm:px-5", i > 0 && "border-s")}>
                <dt className="truncate text-[13px] font-medium sm:text-[15px]">{label}</dt>
                <dd className={cn("text-[26px] leading-8 font-semibold tabular-nums", i === 0 && value === 0 && "text-negative")}>{value}</dd>
                <dd className="text-[13px] leading-4 text-muted-foreground max-md:hidden">{hint}</dd>
              </div>
            ))}
          </dl>
          {product.cells.length > 1 && (
            <div className="border-b px-4 py-4 sm:px-5">
              <VariantCells
                cells={product.cells}
                render={(c, label) => (
                  <div
                    className={cn(
                      "h-full rounded-md border px-1 py-1.5 text-center",
                      c.active && (c.left < 0 || (c.ever && c.left === 0)) && "border-transparent bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]",
                      c.active && c.ever && c.left > 0 && c.left <= lowStockAt && "border-transparent bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]",
                    )}
                  >
                    <p className="truncate text-sm">
                      <bdi>{label}</bdi>
                    </p>
                    <p className="text-xl leading-7 font-semibold tabular-nums" dir="ltr">
                      {c.left}
                    </p>
                    {c.reserved > 0 && <p className="text-[13px] leading-4 tabular-nums">{fill(s.reservedShort, { count: c.reserved })}</p>}
                  </div>
                )}
              />
            </div>
          )}
          {missing > 0 && <p className="border-b px-4 py-3 text-[15px] text-negative sm:px-5">{fill(s.shortage, { count: missing })}</p>}
          {advice && <p className="border-b px-4 py-3 text-[15px] sm:px-5">{advice}</p>}
          <div className="flex flex-wrap gap-2 px-4 py-3 sm:px-5">
            <Button className="h-11 px-4 text-[15px] max-sm:w-full" onClick={() => setMode("RECEIVED")}>
              <Plus />
              {s.modes.RECEIVED}
            </Button>
            <Button variant="outline" className="h-11 px-4 text-[15px] max-sm:flex-1" onClick={() => setMode("COUNTED")}>
              {s.recount}
            </Button>
            <Button variant="outline" className="h-11 px-4 text-[15px] max-sm:flex-1" onClick={() => setMode("LOST")}>
              {s.modes.LOST}
            </Button>
          </div>
        </section>

        {history ? <div className="md:col-start-2 md:row-span-2 md:row-start-1">{history}</div> : null}

        <section className="self-start rounded-lg border bg-card px-4 text-[15px] sm:px-5">
          <form
            className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b py-3"
            onSubmit={(e) => {
              e.preventDefault();
              save({ lowStockAt: Number(low) || 0 });
            }}
          >
            <label htmlFor="s-low" className="min-w-0 flex-1 basis-52">
              {product.cells.length > 1 ? s.warnAtEach : s.warnAt}
            </label>
            <Input
              id="s-low"
              className="h-10 w-16 text-center"
              inputMode="numeric"
              dir="ltr"
              value={low}
              onChange={(e) => setLow(e.target.value.replace(/\D/g, "").slice(0, 3))}
            />
            <Button type="submit" variant="outline" className="h-10 px-3" disabled={pending || low === "" || Number(low) === lowStockAt}>
              {t.common.save}
            </Button>
          </form>
          <label className="flex min-h-14 items-center justify-between gap-3 border-b py-2">
            <span>
              {s.stopWhenOut}
              <span className="block text-sm text-muted-foreground">{s.stopWhenOutHint}</span>
            </span>
            <Switch checked={stopWhenOut} disabled={pending} onCheckedChange={(v) => save({ stopWhenOut: v })} />
          </label>
          <Button type="button" variant="link" className="h-11 px-0 text-[15px] text-muted-foreground" disabled={pending} onClick={() => save({ trackStock: false })}>
            {s.stopTracking}
          </Button>
        </section>
      </PhoneTabs>
      {dialog}
    </>
  );
}
