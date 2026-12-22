"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { boardHref, type Stage } from "./types";

export type StageCell = { key: Stage; count: number; alert: number };

/** The road of an order, as tabs: how many wait at each step. */
export function StagePath({ stages, current, base }: { stages: StageCell[]; current: Stage; base: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [chosen, setChosen] = useState<Stage | null>(null);
  const active = pending && chosen ? chosen : current;

  return (
    <nav data-list-only aria-label={t.board.stagesLabel} aria-busy={pending || undefined} className="mb-4 border-b max-md:-mx-4 max-md:-mt-3">
      <ol className="flex md:gap-2">
        {stages.map((s) => {
          const on = s.key === active;
          const href = boardHref(base, s.key);
          return (
            <li key={s.key} className="max-md:flex-1">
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
                  "-mb-px flex h-full items-center border-b-2 outline-none focus-visible:bg-muted max-md:h-14 max-md:flex-col max-md:justify-center md:h-11 md:gap-2 md:px-3",
                  on ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="text-[13px] whitespace-nowrap md:text-[15px]">{t.board.stages[s.key]}</span>
                <span className={cn("text-base leading-5 font-semibold tabular-nums md:rounded-full md:px-2 md:text-[13px]", on ? "md:bg-hue-soft" : "max-md:text-foreground md:bg-secondary")}>
                  {s.count}
                  {s.alert > 0 && <span aria-hidden className="ms-1 inline-block size-1.5 -translate-y-1 rounded-full bg-negative md:hidden" />}
                </span>
                {s.alert > 0 && <span className="text-sm font-medium text-negative max-md:sr-only">{fill(t.board.atRisk, { count: s.alert })}</span>}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
