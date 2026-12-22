import { Package } from "lucide-react";
import { cn } from "@/lib/utils";

/** Small product picture, or a plain box when there is none. */
export function ProductPhoto({ id, className }: { id?: string | null; className?: string }) {
  const box = cn("size-14 shrink-0 rounded-md border bg-muted", className);
  if (!id)
    return (
      <span className={cn(box, "flex items-center justify-center text-muted-foreground")} aria-hidden>
        <Package className="size-5" strokeWidth={1.6} />
      </span>
    );
  // Already small and cached for good: no need for the image optimizer.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/api/photos/${id}?s`} alt="" loading="lazy" className={cn(box, "object-cover")} />;
}

/** A dot of the colour, when its name is one we know. */
export function Swatch({ hex, className }: { hex: string | null; className?: string }) {
  if (!hex) return null;
  return <span aria-hidden className={cn("inline-block size-3.5 shrink-0 rounded-full border border-black/20 dark:border-white/30", className)} style={{ background: hex }} />;
}
