"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { formatDZD } from "@/lib/money";
import { cn } from "@/lib/utils";
import { boardHref, type Stage } from "./types";

export type StageCell = { key: Stage; count: number; /** null for the caller login: no money totals. */ value: number | null; alert: number };

/** The road of an order. Each stage shows how many wait there and how much money they hold. */
export function StagePath({ stages, current, base }: { stages: StageCell[]; current: Stage; base: string }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [chosen, setChosen] = useState<Stage | null>(null);
  const active = pending && chosen ? chosen : current;

  return (
    <nav data-list-only aria-label={t.board.stagesLabel} aria-busy={pending || undefined} className="mb-3 shrink-0 overflow-hidden rounded-lg border bg-card">
      <ol className="grid" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}>
        {stages.map((s) => {
          const on = s.key === active;
          const href = boardHref(base, s.key);
          return (
            <li key={s.key} className="border-s first:border-s-0">
              <a
                href={href}
                aria-current={on ? "step" : undefined}
                onMouseEnter={() => router.prefetch(href)}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                  e.preventDefault();
                  setChosen(s.key);
                  startTransition(() => router.push(href, { scroll: false }));
                }}
                className={cn(
                  "flex h-full flex-col border-b-[3px] px-3 pt-2.5 pb-2 outline-none focus-visible:bg-muted sm:px-4",
                  on ? "border-primary bg-hue-soft text-hue-ink" : "border-transparent hover:bg-muted",
                )}
              >
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="text-[13px] leading-5 font-medium sm:text-[15px]">{t.board.stages[s.key]}</span>
                  {s.alert > 0 && (
                    <span className="text-xs leading-5 font-medium text-negative sm:text-sm">{fill(t.board.atRisk, { count: s.alert })}</span>
                  )}
                </span>
                <span className="mt-auto flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="text-2xl leading-8 font-semibold tabular-nums sm:text-[28px]">{s.count}</span>
                  {s.value !== null && (
                    <span className={cn("hidden text-sm tabular-nums sm:inline", !on && "text-muted-foreground")}>{formatDZD(s.value, locale)}</span>
                  )}
                </span>
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
