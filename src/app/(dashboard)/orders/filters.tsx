"use client";

import { useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Count } from "@/components/count";
import { useI18n } from "@/i18n/client";

const KEYS = ["status", "product", "wilaya", "from", "to"] as const;

/**
 * Filters live in the URL (?status=NEW&…) so the page stays server-rendered and shareable.
 * Computer: one line beside the title. Phone: the search, and the rest in a sheet from the bottom.
 */
export function OrderFilters({
  statuses,
  products,
  wilayas,
}: {
  statuses: { value: string; label: string }[];
  products: { id: string; name: string }[];
  wilayas: { code: number; label: string }[];
}) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const qRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const active = KEYS.filter((k) => params.get(k)).length;
  const f = t.orders.filters;

  function set(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    router.replace(`${pathname}?${next}`);
  }

  const clear = (active > 0 || params.get("q")) && (
    <Button variant="ghost" className="h-10 px-3 text-[15px]" onClick={() => router.replace(pathname)}>
      <X className="size-4" />
      {t.common.reset}
    </Button>
  );

  const select = (key: "status" | "product" | "wilaya", options: { value: string; label: string }[]) => (
    <NativeSelect
      aria-label={f[key]}
      className="w-full md:w-36 [&_select]:h-10 [&_select]:text-[15px]"
      value={params.get(key) ?? ""}
      onChange={(e) => set(key, e.target.value)}
    >
      <NativeSelectOption value="">{f[key]}</NativeSelectOption>
      {options.map((o) => (
        <NativeSelectOption key={o.value} value={o.value}>
          {o.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
  const date = (key: "from" | "to") => (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      <span className="shrink-0 max-md:w-8">{f[key]}</span>
      <Input type="date" className="h-10 w-full md:w-36" value={params.get(key) ?? ""} onChange={(e) => set(key, e.target.value)} />
    </label>
  );
  const fields = (
    <>
      {select("status", statuses)}
      {select(
        "product",
        products.map((p) => ({ value: p.id, label: p.name })),
      )}
      {select(
        "wilaya",
        wilayas.map((w) => ({ value: String(w.code), label: w.label })),
      )}
      {date("from")}
      {date("to")}
    </>
  );

  return (
    <>
      {/* From lg the menu has the same search. */}
      <form
        className="relative flex-1 md:w-56 md:flex-none lg:hidden"
        onSubmit={(e) => {
          e.preventDefault();
          set("q", qRef.current?.value.trim() ?? "");
        }}
      >
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={qRef}
          key={params.get("q") ?? ""}
          name="q"
          type="search"
          enterKeyHint="search"
          defaultValue={params.get("q") ?? ""}
          placeholder={t.orders.searchPlaceholder}
          className="h-11 ps-9 md:h-10"
          aria-label={t.common.search}
        />
      </form>
      <Button variant="outline" className="h-11 px-3 text-[15px] md:hidden" onClick={() => setOpen(true)}>
        <SlidersHorizontal className="size-4" />
        {t.common.filters}
        {active > 0 && <Count n={active} />}
      </Button>
      <div className="flex flex-wrap items-center gap-2 max-md:hidden">
        {fields}
        {clear}
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="gap-0 rounded-t-2xl pb-[env(safe-area-inset-bottom)]">
          <SheetHeader>
            <SheetTitle>{t.common.filters}</SheetTitle>
          </SheetHeader>
          <div className="grid gap-3 px-4 pb-4">
            {fields}
            <div className="mt-1 flex gap-2">
              {clear}
              <Button className="h-12 flex-1 text-base" onClick={() => setOpen(false)}>
                {t.common.showResults}
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
