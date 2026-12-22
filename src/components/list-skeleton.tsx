import { Skeleton } from "@/components/ui/skeleton";

/** A list screen while it loads: the final layout with flat grey bars at their real sizes. */
export function ListSkeleton({ rows = 9 }: { rows?: number }) {
  return (
    <div aria-busy="true">
      <div className="mb-3 flex items-center justify-between gap-4 md:mb-4">
        <Skeleton className="h-7 w-40 max-md:hidden" />
        <Skeleton className="h-10 w-full md:w-96" />
      </div>
      <div className="overflow-hidden rounded-lg border bg-card">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-b px-4 py-3.5">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="hidden h-4 w-28 sm:block" />
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}
