"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronsUpDown, UserRound } from "lucide-react";
import { AccountMenu } from "@/components/account-menu";
import { BrandMark, Wordmark } from "@/components/brand-mark";
import { Count } from "@/components/count";
import { NAV, SETTINGS, pageFor, type NavItem } from "@/components/nav";
import { ThemeToggle } from "@/components/theme-toggle";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";

/** Computer only: every page one click away. Icons alone on a narrow window. */
export function SideBar({ storeName, toCall }: { storeName: string; toCall: number }) {
  const { t } = useI18n();
  const active = pageFor(usePathname()).key;
  const row = "flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:h-10 max-lg:justify-center max-lg:px-0";
  const link = (item: NavItem) => {
    const on = item.key === active;
    return (
      <Link
        key={item.key}
        href={item.href}
        title={t.nav[item.key]}
        aria-current={on ? "page" : undefined}
        className={cn(row, "relative", on ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground ring-1 ring-sidebar-border" : "text-foreground/80 hover:bg-secondary hover:text-foreground")}
      >
        <item.icon className={cn("size-[18px] shrink-0", !on && "text-muted-foreground")} />
        <span className="truncate max-lg:sr-only">{t.nav[item.key]}</span>
        {item.key === "today" && toCall > 0 && <Count n={toCall} className="ms-auto max-lg:absolute max-lg:-end-1 max-lg:-top-1" />}
      </Link>
    );
  };

  return (
    <aside className="sticky top-0 flex h-dvh w-16 shrink-0 flex-col overflow-y-auto border-e border-sidebar-border bg-sidebar px-2.5 pb-3 [scrollbar-width:none] max-md:hidden lg:w-56 lg:px-3">
      <Link href="/" title={t.app.name} className="flex h-14 shrink-0 items-center rounded-md px-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:justify-center max-lg:px-0">
        <Wordmark className="h-[21px] max-lg:hidden" title={t.app.name} />
        <BrandMark className="size-7 lg:hidden" />
      </Link>
      <nav aria-label={t.nav.menu} className="flex-1 pt-1">
        {NAV.map((g) => (
          <div key={g.label ?? "work"} className="mb-4 space-y-0.5">
            {g.label && <p className="px-2.5 pb-1 text-[13px] font-medium text-muted-foreground max-lg:hidden">{t.nav.groups[g.label]}</p>}
            {g.items.map(link)}
          </div>
        ))}
      </nav>
      <div className="space-y-0.5">
        <div className="flex items-center gap-1 max-lg:flex-col-reverse max-lg:gap-0.5">
          <div className="min-w-0 flex-1 max-lg:w-full">{link(SETTINGS)}</div>
          <ThemeToggle className="size-9 text-muted-foreground hover:bg-secondary max-lg:size-10 dark:hover:bg-secondary [&_svg]:size-[18px]" />
        </div>
        <AccountMenu
          storeName=""
          trigger={<button type="button" className={cn(row, "w-full text-foreground/80 hover:bg-secondary hover:text-foreground")} aria-label={t.header.account} title={t.header.account} />}
        >
          <UserRound className="size-[18px] shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-start max-lg:sr-only">
            <bdi>{storeName || t.header.account}</bdi>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground max-lg:hidden" />
        </AccountMenu>
      </div>
    </aside>
  );
}
