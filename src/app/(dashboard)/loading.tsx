import { Skeleton } from "@/components/ui/skeleton";

// Shown at once while a page loads: the order screen's shape.
export default function Loading() {
  return (
    <div aria-busy="true">
      <Skeleton className="mb-3 h-[86px] rounded-lg" />
      <div className="grid rounded-lg border bg-card md:grid-cols-[5fr_8fr]">
        <div className="divide-y md:border-e">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="space-y-2 px-4 py-3.5">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3.5 w-1/2" />
            </div>
          ))}
        </div>
        <div className="hidden space-y-4 p-6 md:block">
          <Skeleton className="h-7 w-1/3" />
          <Skeleton className="h-12" />
          <Skeleton className="h-32" />
        </div>
      </div>
    </div>
  );
}
