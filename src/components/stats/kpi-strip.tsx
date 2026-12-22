import { cn } from "@/lib/utils";

export type Kpi = {
  label: string;
  value: string;
  hint?: string;
  /** How the figure is worked out: computer only. */
  formula?: string;
  tone?: "good" | "bad";
  /** The figure that answers the screen's question: larger and bold (money only). */
  lead?: boolean;
};

/**
 * One container split by 1px dividers: label over value, no icons, no tiles.
 * The column count follows the strip's own width (container query), not the window's,
 * so it never squeezes five figures beside an open sidebar. The dividers are the 1px
 * gaps between cells, so they are right for any number of rows.
 */
export function KpiStrip({ items, className }: { items: Kpi[]; className?: string }) {
  const odd = items.length % 2 === 1;
  // On two columns one of an odd number takes the full row instead of leaving a hole: the main figure if it is first.
  const wide = items[0]?.lead ? 0 : items.length - 1;
  return (
    <div className={cn("@container", className)}>
      <div
        className={cn(
          "grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-border ring-1 ring-border",
          items.length === 3 && "@xl:grid-cols-3",
          items.length === 4 && "@2xl:grid-cols-4",
          items.length >= 5 && "@4xl:grid-cols-5",
        )}
      >
        {items.map((k, i) => (
          <div
            key={k.label}
            className={cn(
              "min-w-0 bg-card px-3.5 py-2 md:px-4 md:py-3",
              odd && i === wide && "col-span-2 @4xl:col-span-1",
              odd && items.length === 3 && i === wide && "@xl:col-span-1",
            )}
          >
            <p className="text-sm text-muted-foreground">{k.label}</p>
            <p
              className={cn(
                "whitespace-nowrap tabular-nums",
                k.lead ? "text-[22px] leading-8 font-bold md:text-[26px]" : "text-xl leading-8 font-semibold md:text-[22px]",
                k.tone === "good" && "text-positive",
                k.tone === "bad" && "text-negative",
              )}
            >
              {k.value}
            </p>
            {k.formula && (
              <p className="truncate text-[13px] text-muted-foreground max-md:hidden" title={k.formula}>
                {k.formula}
              </p>
            )}
            {k.hint && <p className="truncate text-[13px] text-muted-foreground" title={k.hint}>{k.hint}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}
