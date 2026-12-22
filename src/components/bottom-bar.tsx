"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { NAV, tabFor } from "@/components/nav";
import { Count } from "@/components/top-bar";
import { cn } from "@/lib/utils";

/** Phone only: the four places in thumb reach. */
export function BottomBar({ toCall }: { toCall: number }) {
  const { t } = useI18n();
  const active = tabFor(usePathname()).group;
  return (
    <nav aria-label={t.nav.menu} className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid h-16 grid-cols-4">
        {NAV.map((n) => {
          const on = n.key === active;
          return (
            <li key={n.key}>
              <Link
                href={n.href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "flex h-full flex-col items-center justify-center gap-1 text-[13px] outline-none focus-visible:bg-muted",
                  on ? "font-semibold text-primary" : "text-muted-foreground",
                )}
              >
                <span className="relative">
                  <n.icon className="size-6" strokeWidth={on ? 2.2 : 1.8} />
                  {n.key === "orders" && toCall > 0 && <Count n={toCall} className="absolute -top-1.5 -end-4" />}
                </span>
                {t.nav[n.key]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
