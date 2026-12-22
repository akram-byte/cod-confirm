"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { NAV, tabFor } from "@/components/nav";
import { cn } from "@/lib/utils";

/** The pages inside one menu place, and "New order" wherever orders are. The caller has one page, so only the button. */
export function SectionTabs({ caller = false }: { caller?: boolean }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const { group, tab } = tabFor(pathname);
  const tabs = caller ? [] : (NAV.find((g) => g.key === group)?.tabs ?? []);
  const isNew = pathname === "/orders/new";
  const canAdd = group === "orders" && !isNew;
  if (tabs.length < 2 && !canAdd) return null;

  return (
    <div data-list-only className="mb-3 flex shrink-0 items-center gap-2">
      {tabs.length > 1 && (
        <nav aria-label={t.nav.sections} className="-ms-3 min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] max-sm:-ms-2">
          <ul className="flex">
            {tabs.map((it) => {
              const on = it.key === tab && !isNew;
              return (
                <li key={it.key}>
                  <Link
                    href={it.href}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "flex h-10 items-center rounded-lg px-2 text-[15px] whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3",
                      on ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t.nav[it.key]}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      {canAdd && (
        <Link href="/orders/new" aria-label={t.orders.newOrder} className={cn(buttonVariants({ variant: "outline" }), "ms-auto h-10 text-[15px] max-sm:w-10 sm:px-3")}>
          <Plus className="size-4" />
          <span className="max-sm:hidden">{t.orders.newOrder}</span>
        </Link>
      )}
    </div>
  );
}
