"use client";

import { Suspense, useEffect, useRef, useTransition } from "react";
import Form from "next/form";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { Languages, LogOut, Moon, Search, Settings, Sun, UserRound } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Wordmark } from "@/components/brand-mark";
import { useI18n } from "@/i18n/client";
import { setLocale } from "@/i18n/actions";
import { logout } from "@/app/login/actions";
import { NAV, tabFor } from "@/components/nav";
import { cn } from "@/lib/utils";

/** The whole menu in one line: three places, the order search, settings and the account. */
export function TopBar({ storeName, toCall, caller = false }: { storeName: string; toCall: number; caller?: boolean }) {
  const { t, locale } = useI18n();
  const pathname = usePathname();
  const active = tabFor(pathname).group;
  const { resolvedTheme, setTheme } = useTheme();
  const [pending, startTransition] = useTransition();
  const other = locale === "ar" ? "fr" : "ar";
  const icon = cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-10 text-muted-foreground hover:text-foreground");
  const line = "h-10 gap-2.5 px-2.5 text-[15px]";

  return (
    <header className="sticky top-0 z-20 border-b bg-card">
      <div className="mx-auto flex h-14 w-full max-w-[1320px] items-center gap-2 px-4 md:px-8">
        <Link href={caller ? "/confirmation" : "/"} className="me-4 shrink-0 rounded outline-none focus-visible:ring-2 focus-visible:ring-ring lg:me-8">
          <Wordmark className="h-[22px]" title={t.app.name} />
        </Link>

        {!caller && (
          <nav aria-label={t.nav.menu} className="hidden h-full md:block">
            <ul className="flex h-full">
              {NAV.filter((n) => n.key !== "settings").map((n) => {
                const on = n.key === active;
                return (
                  <li key={n.key} className="h-full">
                    <Link
                      href={n.href}
                      aria-current={on ? "page" : undefined}
                      className={cn(
                        "relative flex h-full items-center gap-2 px-3.5 text-base outline-none focus-visible:bg-muted",
                        on
                          ? "font-semibold text-foreground after:absolute after:inset-x-3.5 after:-bottom-px after:h-[3px] after:bg-primary"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {t.nav[n.key]}
                      {n.key === "orders" && toCall > 0 && <Count n={toCall} />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}

        <div className="ms-auto flex items-center gap-1">
          {!caller && (
            <>
              <Suspense fallback={<div className="hidden w-64 md:block" />}>
                <OrderSearch />
              </Suspense>
              <Link href="/orders" className={cn(icon, "md:hidden")} aria-label={t.header.searchLabel}>
                <Search className="size-5" />
              </Link>
              <Link href="/settings" className={cn(icon, "hidden md:inline-flex", active === "settings" && "text-primary")} aria-label={t.nav.settings} title={t.nav.settings}>
                <Settings className="size-5" />
              </Link>
            </>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className={icon} aria-label={t.header.account} title={t.header.account} />}>
              <UserRound className="size-5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {storeName && (
                <>
                  <p className="truncate px-2.5 py-2 text-[15px] font-semibold">{storeName}</p>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem className={line} disabled={pending} onClick={() => startTransition(() => setLocale(other))}>
                <Languages className="size-4" />
                <span lang={other}>{other === "fr" ? "Français" : "العربية"}</span>
              </DropdownMenuItem>
              {/* Icon and label switch with CSS: the theme is unknown on the server. */}
              <DropdownMenuItem className={line} onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
                <Moon className="size-4 dark:hidden" />
                <Sun className="hidden size-4 dark:block" />
                <span className="dark:hidden">{t.header.dark}</span>
                <span className="hidden dark:inline">{t.header.light}</span>
              </DropdownMenuItem>
              <DropdownMenuItem className={line} onClick={() => startTransition(() => logout())}>
                <LogOut className="size-4 rtl:rotate-180" />
                {t.header.logout}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}

export function Count({ n, className }: { n: number; className?: string }) {
  return (
    <span className={cn("min-w-5 rounded-full bg-primary px-1.5 text-center text-xs leading-5 font-semibold text-primary-foreground tabular-nums", className)}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

/** One order search for the whole app. "/" or Ctrl+K focuses it. */
function OrderSearch() {
  const { t } = useI18n();
  const pathname = usePathname();
  const q = useSearchParams().get("q") ?? "";
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable=true]")) return;
      if (e.key === "/" || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Form action="/orders" role="search" className="hidden md:block" key={pathname === "/orders" ? q : "search"}>
      <label className="relative block w-48 lg:w-72">
        <span className="sr-only">{t.header.searchLabel}</span>
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={input}
          name="q"
          type="search"
          defaultValue={pathname === "/orders" ? q : ""}
          placeholder={t.header.search}
          autoComplete="off"
          className="h-10 w-full rounded-lg border border-transparent bg-muted ps-9 pe-3 text-[15px] text-ellipsis outline-none placeholder:text-muted-foreground hover:border-input focus:border-ring focus:bg-card focus:ring-3 focus:ring-ring/25 [&::-webkit-search-cancel-button]:hidden"
        />
      </label>
    </Form>
  );
}
