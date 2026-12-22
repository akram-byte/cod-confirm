"use client";

import { Swatch } from "@/components/product-photo";
import { useI18n } from "@/i18n/client";
import { colorHex, colorsOf, sizesOf } from "@/lib/variants";

export type Cell = { id: string; size: string; color: string; active: boolean; shelf: number; reserved: number; left: number; road: number; ever: boolean };

/** One box per size, grouped by colour. Boxes wrap, so ten sizes still fit a phone. */
export function VariantCells({ cells, render }: { cells: Cell[]; render: (c: Cell, label: string) => React.ReactNode }) {
  const { t } = useI18n();
  const live = cells.filter((c) => c.active);
  const old = cells.filter((c) => !c.active);
  const both = sizesOf(live).length > 0 && colorsOf(live).length > 0;
  const groups = both ? colorsOf(live).map((color) => ({ color, cells: live.filter((c) => c.color === color) })) : [{ color: "", cells: live }];
  const grid = "grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-2";
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g.color} role="group" aria-label={g.color || undefined}>
          {g.color && (
            <p className="mb-1.5 flex items-center gap-2 text-[15px] font-medium">
              <Swatch hex={colorHex(g.color)} />
              <bdi>{g.color}</bdi>
            </p>
          )}
          <div className={grid}>
            {g.cells.map((c) => (
              <div key={c.id}>{render(c, both ? c.size : c.size || c.color)}</div>
            ))}
          </div>
        </div>
      ))}
      {old.length > 0 && (
        <div role="group" aria-label={t.stock.noLongerSold}>
          <p className="mb-1.5 text-[15px] text-muted-foreground">{t.stock.noLongerSold}</p>
          <div className={grid}>
            {old.map((c) => (
              <div key={c.id}>{render(c, [c.size, c.color].filter(Boolean).join(" / ") || t.stock.noSize)}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
