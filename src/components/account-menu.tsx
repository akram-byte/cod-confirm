"use client";

import { useTransition } from "react";
import { useTheme } from "next-themes";
import { Languages, LogOut, Moon, Sun } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useI18n } from "@/i18n/client";
import { setLocale } from "@/i18n/actions";
import { logout } from "@/app/login/actions";

/** Language, light or dark, sign out. `trigger` is the button that opens it. */
export function AccountMenu({ storeName, trigger, children }: { storeName: string; trigger: React.ReactElement; children: React.ReactNode }) {
  const { t, locale } = useI18n();
  const { resolvedTheme, setTheme } = useTheme();
  const [pending, startTransition] = useTransition();
  const other = locale === "ar" ? "fr" : "ar";
  const line = "h-10 gap-2.5 px-2.5 text-[15px]";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={trigger}>{children}</DropdownMenuTrigger>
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
  );
}
