"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { ThemeProvider, useTheme } from "next-themes";
import { DirectionProvider } from "@/components/ui/direction";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { I18nProvider } from "@/i18n/client";
import { dirOf, type Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ar";

/** The phone's status bar takes the colour of the theme chosen in the app, not the phone's own setting. */
function StatusBarColor() {
  const { resolvedTheme } = useTheme();
  const pathname = usePathname();
  useEffect(() => {
    const color = resolvedTheme === "dark" ? "#18191b" : "#ffffff";
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", color));
  }, [resolvedTheme, pathname]);
  return null;
}

export function Providers({
  locale,
  t,
  children,
}: {
  locale: Locale;
  t: Dictionary;
  children: React.ReactNode;
}) {
  const dir = dirOf(locale);
  return (
    <ThemeProvider attribute="class" defaultTheme="light" disableTransitionOnChange>
      <StatusBarColor />
      <DirectionProvider direction={dir}>
        <I18nProvider locale={locale} t={t}>
          <TooltipProvider>
            {children}
            {/* The bottom of the screen holds the call buttons: messages come from the top. */}
            <Toaster position="top-center" richColors />
          </TooltipProvider>
        </I18nProvider>
      </DirectionProvider>
    </ThemeProvider>
  );
}
