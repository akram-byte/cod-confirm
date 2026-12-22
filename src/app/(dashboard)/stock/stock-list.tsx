"use client";

import { useState } from "react";
import Link from "next/link";
import { Boxes, Plus, Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/empty-state";
import { PageIntro } from "@/components/page-intro";
import { ProductPhoto } from "@/components/product-photo";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { formatDZD } from "@/lib/money";
import { cn } from "@/lib/utils";
import { variantText } from "@/lib/variants";
import { Parts } from "../board/detail";
import { StockDialog, type StockMode } from "./stock-dialog";
import type { Cell } from "./variant-cells";

export type StockRow = {
  id: string;
  name: string;
  cost: number;
  active: boolean;
  tracked: boolean;
  photo: string | null;
  cells: Cell[];
  shelf: number;
  reserved: number;
  road: number;
  left: number;
  low: { id: string; size: string; color: string; left: number }[];
  /** At the pace of the last two weeks; null when nothing sells. */
  days: number | null;
};

export function StockList({ rows }: { rows: StockRow[] }) {
  const { t, locale } = useI18n();
  const s = t.stock;
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<{ row: StockRow; mode: StockMode } | null>(null);
  const tracked = rows.filter((r) => r.tracked);
  const pieces = tracked.reduce((n, r) => n + Math.max(0, r.shelf), 0);
  const value = tracked.reduce((n, r) => n + Math.max(0, r.shelf) * r.cost, 0);
  const found = rows.filter((r) => r.name.toLowerCase().includes(q.trim().toLowerCase()));

  if (rows.length === 0)
    return (
      <>
        <PageIntro title={s.title} />
        <EmptyState icon={Boxes} title={s.emptyTitle} description={s.emptyText}>
          <Link href="/products/new" className={cn(buttonVariants(), "h-10 px-4 text-[15px]")}>
            {t.products.add}
          </Link>
        </EmptyState>
      </>
    );

  return (
    <>
      <PageIntro title={s.title} description={tracked.length > 0 ? fill(s.summary, { count: pieces, value: formatDZD(value, locale) }) : s.intro}>
        {rows.length > 8 && (
          <label className="relative block w-64 max-w-full">
            <span className="sr-only">{s.search}</span>
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={s.search} className="h-10 ps-9 text-[15px] md:text-[15px]" />
          </label>
        )}
      </PageIntro>

      <ul className="rounded-lg border bg-card">
        {found.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-3 py-3 last:border-b-0 sm:px-4 md:flex-nowrap">
            <Link href={`/stock/${r.id}`} className="flex min-w-0 flex-1 basis-full items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring md:basis-0">
              <ProductPhoto id={r.photo} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <bdi className="truncate text-base font-semibold">{r.name}</bdi>
                  {!r.active && <span className="shrink-0 rounded bg-muted px-1.5 text-[13px] leading-5 text-muted-foreground">{t.products.inactive}</span>}
                </span>
                <span className="mt-0.5 block text-[15px] text-muted-foreground">
                  {!r.tracked ? (
                    s.notCounted
                  ) : r.low.length > 0 ? (
                    <span className={r.low.some((l) => l.left <= 0) ? "text-negative" : "text-[var(--pill-warning-ink)]"}>
                      <LowText row={r} />
                    </span>
                  ) : r.days !== null ? (
                    fill(r.days > 60 ? s.enoughLong : s.enoughFor, { days: r.days })
                  ) : (
                    s.noSales
                  )}
                </span>
              </span>
            </Link>
            {r.tracked && (
              <dl className="grid flex-1 grid-cols-3 gap-2 text-center md:w-72 md:flex-none">
                <Figure label={s.toSell} value={r.left} strong bad={r.left === 0} />
                <Figure label={s.reserved} value={r.reserved} />
                <Figure label={s.road} value={r.road} />
              </dl>
            )}
            <Button
              variant="outline"
              className={cn("h-10 px-3 text-[15px] md:w-44", !r.tracked && "max-md:w-full")}
              onClick={() => setOpen({ row: r, mode: r.tracked ? "RECEIVED" : "COUNTED" })}
            >
              {r.tracked && <Plus />}
              {r.tracked ? s.modes.RECEIVED : s.countNow}
            </Button>
          </li>
        ))}
        {found.length === 0 && <li className="px-4 py-8 text-center text-[15px] text-muted-foreground">{s.notFound}</li>}
      </ul>

      <StockDialog
        product={open && { id: open.row.id, name: open.row.name, cost: open.row.cost, tracked: open.row.tracked, cells: open.row.cells }}
        start={open?.mode ?? "RECEIVED"}
        onClose={() => setOpen(null)}
      />
    </>
  );
}

function Figure({ label, value, strong, bad }: { label: string; value: number; strong?: boolean; bad?: boolean }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className={cn("text-lg leading-6 tabular-nums", strong ? "font-semibold" : "text-muted-foreground", bad && "text-negative")}>{value}</dd>
    </div>
  );
}

/** "42 / Noir: 2 left, 43: sold out" */
function LowText({ row }: { row: StockRow }) {
  const { t } = useI18n();
  const s = t.stock;
  const state = (left: number) => (left > 0 ? fill(s.leftCount, { count: left }) : left < 0 ? fill(s.missing, { count: -left }) : s.soldOut);
  if (row.left === 0 && row.low.every((l) => l.left === 0)) return s.allSoldOut;
  if (row.cells.length === 1) return state(row.low[0].left);
  const more = row.low.length - 3;
  return (
    <>
      <Parts of={row.low.slice(0, 3).map((l) => `\u2068${variantText(l)}\u2069: ${state(l.left)}`)} />
      {more > 0 && ` ${fill(s.andMore, { count: more })}`}
    </>
  );
}
