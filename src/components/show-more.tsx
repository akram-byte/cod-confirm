"use client";

import { Children, useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { cn } from "@/lib/utils";

/** A list card that shows its first lines, and the others on a click: the page stays short. */
export function ShowMoreList({ first, className, children }: { first: number; className?: string; children: React.ReactNode }) {
  const { t } = useI18n();
  const [all, setAll] = useState(false);
  const rows = Children.toArray(children);
  return (
    <div className="rounded-lg border bg-card">
      <ul className={cn("divide-y", className)}>{all ? rows : rows.slice(0, first)}</ul>
      {rows.length > first && !all && (
        <button type="button" onClick={() => setAll(true)} className="h-11 w-full rounded-b-lg border-t text-[15px] font-medium text-primary outline-none hover:bg-muted focus-visible:bg-muted">
          {fill(t.common.showAll, { count: rows.length })}
        </button>
      )}
    </div>
  );
}
