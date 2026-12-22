import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Computer only: on a phone the top line has the way back. */
export function BackLink({ href, label, className }: { href: string; label: string; className?: string }) {
  return (
    <Link href={href} className={cn("mb-2 inline-flex w-fit shrink-0 items-center gap-1 text-[15px] text-muted-foreground hover:text-foreground max-md:hidden", className)}>
      <ArrowRight className="size-4 ltr:rotate-180" />
      {label}
    </Link>
  );
}
