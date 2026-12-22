"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, Menu, UserRound } from "lucide-react";
import { AccountMenu } from "@/components/account-menu";
import { Count } from "@/components/count";
import { PAGES, PHONE_KEYS, pageFor } from "@/components/nav";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ThemeToggle } from "@/components/theme-toggle";
import { useI18n } from "@/i18n/client";
import { cn } from "@/lib/utils";

/** Phone only: four places in thumb reach, and the rest behind "Menu". */
export function BottomBar({ storeName, toCall }: { storeName: string; toCall: number }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const active = pageFor(usePathname()).key;
  const main = PHONE_KEYS.map((k) => PAGES.find((p) => p.key === k)!);
  const rest = PAGES.filter((p) => !PHONE_KEYS.includes(p.key));
  const inMenu = !PHONE_KEYS.includes(active);
  const item = (on: boolean) =>
    cn(
      "flex h-full w-full flex-col items-center justify-center gap-1 text-xs outline-none focus-visible:bg-muted active:bg-muted",
      on ? "font-semibold text-primary" : "text-muted-foreground",
    );
  const line = "flex h-13 w-full items-center gap-3 px-1 text-base outline-none focus-visible:bg-muted active:bg-muted";

  return (
    <nav data-phone-chrome aria-label={t.nav.menu} className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid h-16 grid-cols-5">
        {main.map((n) => {
          const on = n.key === active;
          return (
            <li key={n.key}>
              <Link href={n.href} aria-current={on ? "page" : undefined} className={item(on)}>
                <span className="relative">
                  <n.icon className="size-[22px]" strokeWidth={on ? 2.3 : 1.9} />
                  {n.key === "today" && toCall > 0 && <Count n={toCall} className="absolute -top-1.5 -end-4" />}
                </span>
                {t.nav[n.key]}
              </Link>
            </li>
          );
        })}
        <li>
          <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} className={item(inMenu)}>
            <Menu className="size-[22px]" strokeWidth={inMenu ? 2.3 : 1.9} />
            {t.nav.more}
          </button>
        </li>
      </ul>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-auto bottom-0 max-w-none translate-y-0 gap-2 rounded-b-none pb-[calc(1rem+env(safe-area-inset-bottom))] sm:max-w-none data-open:slide-in-from-bottom-8 data-open:zoom-in-100">
          <DialogHeader>
            <DialogTitle>{t.nav.more}</DialogTitle>
          </DialogHeader>
          <ul className="divide-y">
            {rest.map((p) => (
              <li key={p.key} className="flex items-center">
                <Link href={p.href} onClick={() => setOpen(false)} aria-current={p.key === active ? "page" : undefined} className={cn(line, p.key === active && "font-semibold text-primary")}>
                  <p.icon className={cn("size-5 shrink-0", p.key !== active && "text-muted-foreground")} />
                  <span className="flex-1">{t.nav[p.key]}</span>
                  <ChevronLeft className="size-5 text-muted-foreground ltr:rotate-180" />
                </Link>
                {p.key === "settings" && <ThemeToggle className="ms-2 size-11 text-muted-foreground [&_svg]:size-5" />}
              </li>
            ))}
            <li>
              <AccountMenu storeName="" trigger={<button type="button" className={line} aria-label={t.header.account} />}>
                <UserRound className="size-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-start">
                  <bdi>{storeName || t.header.account}</bdi>
                </span>
                <ChevronLeft className="size-5 text-muted-foreground ltr:rotate-180" />
              </AccountMenu>
            </li>
          </ul>
        </DialogContent>
      </Dialog>
    </nav>
  );
}
