"use client";

import { Children, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Parts of one screen. Computer: all in view, placed by `className`. Phone: one at a time behind
 * tabs, so nothing sits far below. Every part stays mounted, so typed text is never lost.
 * Empty children (null, false) lose their tab.
 */
export function PhoneTabs({
  labels,
  label,
  value,
  onChange,
  className,
  children,
}: {
  labels: string[];
  label: string;
  /** Position among `labels`; leave out to let the tabs keep it. */
  value?: number;
  onChange?: (i: number) => void;
  className?: string;
  children: React.ReactNode;
}) {
  const [own, setOwn] = useState(0);
  // Children.map would drop the empty ones and shift the labels.
  const parts: React.ReactNode[] = [];
  Children.forEach(children, (c) => void parts.push(c));
  const tabs = labels.map((text, i) => ({ text, i })).filter(({ i }) => parts[i]);
  const wanted = value ?? own;
  const active = parts[wanted] ? wanted : (tabs[0]?.i ?? 0);
  return (
    <>
      {tabs.length > 1 && (
        <div role="tablist" aria-label={label} className="mb-3 flex gap-1 overflow-x-auto rounded-lg bg-secondary p-1 [scrollbar-width:none] md:hidden">
          {tabs.map(({ text, i }) => (
            <button
              key={text}
              type="button"
              role="tab"
              aria-selected={i === active}
              onClick={() => (setOwn(i), onChange?.(i))}
              className={cn(
                "h-10 flex-1 rounded-md px-2.5 text-[15px] font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring",
                i === active ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground",
              )}
            >
              {text}
            </button>
          ))}
        </div>
      )}
      <div className={className}>
        {parts.map((part, i) => part && <PhonePart key={i} hidden={i !== active}>{part}</PhonePart>)}
      </div>
    </>
  );
}

/** `contents`: on a computer the part itself is the grid item. */
function PhonePart({ hidden, children }: { hidden: boolean; children: React.ReactNode }) {
  return <div className={cn("contents", hidden && "max-md:hidden")}>{children}</div>;
}
