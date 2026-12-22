import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { Dictionary } from "@/i18n/ar";
import { fill } from "@/i18n/config";
import { cn } from "@/lib/utils";

/** The foot of a list: how many there are, and the way to the next page. */
export function Pager({ page, pages, count, href, t }: { page: number; pages: number; count: string; href: (page: number) => string; t: Dictionary }) {
  return (
    <div className="flex h-13 shrink-0 items-center gap-2 border-t bg-card px-3 text-sm text-muted-foreground max-md:rounded-b-lg md:px-4">
      <span className="me-auto truncate">{count}</span>
      {pages > 1 && (
        <>
          <span className="tabular-nums max-sm:sr-only">{fill(t.common.pageOf, { page, pages })}</span>
          <Step href={page > 1 ? href(page - 1) : null} label={t.common.previous}>
            <ChevronRight className="size-5 ltr:rotate-180" />
          </Step>
          <span aria-hidden className="tabular-nums sm:hidden" dir="ltr">
            {page}/{pages}
          </span>
          <Step href={page < pages ? href(page + 1) : null} label={t.common.next}>
            <ChevronLeft className="size-5 ltr:rotate-180" />
          </Step>
        </>
      )}
    </div>
  );
}

function Step({ href, label, children }: { href: string | null; label: string; children: React.ReactNode }) {
  const cls = cn(buttonVariants({ variant: "outline", size: "icon" }), "size-10 text-foreground md:size-9");
  if (!href) return <span aria-hidden className={cn(cls, "pointer-events-none opacity-40")}>{children}</span>;
  return (
    <Link href={href} className={cls} aria-label={label} title={label}>
      {children}
    </Link>
  );
}
