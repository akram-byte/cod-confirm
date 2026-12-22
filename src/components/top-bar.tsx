"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Plus, UserRound } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { AccountMenu } from "@/components/account-menu";
import { Wordmark } from "@/components/brand-mark";
import { pageFor } from "@/components/nav";
import { OrderSearch } from "@/components/order-search";
import { ThemeToggle } from "@/components/theme-toggle";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";

/**
 * Computer: the order search and "new order", on every screen.
 * Phone: where you are, with a way back from a page opened out of a list.
 */
export function TopBar({ storeName, caller = false }: { storeName: string; caller?: boolean }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const page = pageFor(pathname);
  const isNew = pathname === "/orders/new";
  const home = caller ? "/confirmation" : isNew ? "/todo" : page.href;
  const deep = pathname !== home && !(caller && pathname.startsWith("/confirmation"));
  const showNew = !isNew && (caller || !deep) && (caller || ["home", "today", "allOrders"].includes(page.key));

  return (
    <header data-phone-chrome className="sticky top-0 z-20 border-b bg-card">
      <div className="flex h-13 items-center gap-2 px-4 md:h-14 md:px-6 xl:px-8">
        {!caller && (
          <div className="flex-1 max-md:hidden">
            <Suspense fallback={<div className="h-9" />}>
              <OrderSearch />
            </Suspense>
          </div>
        )}
        <div className={cn("min-w-0 flex-1", !caller && "md:hidden")}>
          {deep ? (
            <Link href={home} className="-ms-1 flex h-11 w-fit max-w-full items-center gap-2 rounded-md px-1 text-[17px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <ArrowRight className="size-5 shrink-0 text-muted-foreground ltr:rotate-180" />
              <span className="truncate">{isNew ? t.orders.newOrder : caller ? t.nav.today : t.nav[page.key]}</span>
            </Link>
          ) : caller || page.key === "home" ? (
            <Wordmark className="h-[22px]" title={t.app.name} />
          ) : (
            <span className="block truncate text-lg font-semibold">{t.nav[page.key]}</span>
          )}
        </div>
        {/* The owner has it next to Settings; the caller has no menu. */}
        {caller && <ThemeToggle className="size-10 text-muted-foreground md:size-9 [&_svg]:size-5" />}
        <Link href="/orders/new" aria-label={t.orders.newOrder} className={cn(buttonVariants({ variant: "outline" }), "h-10 gap-1.5 px-3 text-[15px] text-primary md:h-9", !showNew && "max-md:hidden")}>
          <Plus className="size-4 max-[380px]:size-5" />
          {/* Small phones: the plus alone, so the page name keeps its place. */}
          <span className="max-[380px]:hidden">{t.orders.newOrder}</span>
        </Link>
        {caller && (
          <AccountMenu storeName={storeName} trigger={<Button variant="ghost" size="icon" className="size-10 text-muted-foreground" aria-label={t.header.account} title={t.header.account} />}>
            <UserRound className="size-5" />
          </AccountMenu>
        )}
      </div>
    </header>
  );
}
