"use client";

import { useSyncExternalStore } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { formatAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BoardRow } from "./types";

const TICK_MS = 15_000;
const MINUTE = 60_000;
/** The customer still has the phone in hand. */
const FRESH_MS = 15 * MINUTE;
const LATE_MS = 60 * MINUTE;

const subscribe = (tick: () => void) => {
  const timer = setInterval(tick, TICK_MS);
  return () => clearInterval(timer);
};

/** The time, moving every 15 seconds; null on the server and on the first render. */
export const useNow = () =>
  useSyncExternalStore<number | null>(
    subscribe,
    () => Math.floor(Date.now() / TICK_MS) * TICK_MS,
    () => null,
  );

export const isFresh = (row: BoardRow, now: number) => row.waitingSince !== null && now - row.waitingSince < FRESH_MS;

/** How long ago; for an order nobody has called yet it counts live: green, then orange, then red. */
export function WaitTime({ row, now }: { row: BoardRow; now: number | null }) {
  const { t, locale } = useI18n();
  if (row.waitingSince === null || now === null) return <span>{row.time}</span>;
  const waited = now - row.waitingSince;
  const time = formatAgo(new Date(row.waitingSince), locale, new Date(now));
  const label = fill(t.board.firstCall, { time });
  return (
    <span
      title={label}
      className={cn(
        "font-medium",
        waited < LATE_MS && "rounded px-1.5",
        waited < FRESH_MS
          ? "bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]"
          : waited < LATE_MS
            ? "bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]"
            : "text-negative",
      )}
    >
      <span aria-hidden>{time}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
