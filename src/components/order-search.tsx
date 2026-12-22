"use client";

import { useEffect, useRef } from "react";
import Form from "next/form";
import { usePathname, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useI18n } from "@/i18n/client";

/** One order search for the whole app. "/" or Ctrl+K focuses it. */
export function OrderSearch() {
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
    <Form action="/orders" role="search" className="w-full max-w-md" key={pathname === "/orders" ? q : "search"}>
      <label className="relative block">
        <span className="sr-only">{t.header.searchLabel}</span>
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={input}
          name="q"
          type="search"
          defaultValue={pathname === "/orders" ? q : ""}
          placeholder={t.header.search}
          autoComplete="off"
          className="h-9 w-full rounded-md bg-muted ps-9 pe-3 text-[15px] text-ellipsis outline-none placeholder:text-muted-foreground hover:bg-secondary focus:bg-card focus:ring-2 focus:ring-ring [&::-webkit-search-cancel-button]:hidden"
        />
      </label>
    </Form>
  );
}
