import { cn } from "@/lib/utils";

export function Count({ n, className }: { n: number; className?: string }) {
  return (
    <span className={cn("min-w-5 rounded-full bg-primary px-1.5 text-center text-xs leading-5 font-semibold text-primary-foreground tabular-nums", className)}>
      {n > 99 ? "99+" : n}
    </span>
  );
}
