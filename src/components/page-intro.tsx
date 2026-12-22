import { cn } from "@/lib/utils";

/**
 * The first line of a screen: its name, one line about the data, and its filters or actions.
 * On a phone the name is already in the top line, so only filters and actions take room;
 * `keep` also shows the description there (when it is a figure, not an explanation).
 */
export function PageIntro({ title, description, keep = false, children }: { title: string; description?: React.ReactNode; keep?: boolean; children?: React.ReactNode }) {
  const phoneText = keep && !!description;
  return (
    <div className={cn("flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 md:mb-4", (children || phoneText) && "mb-3")}>
      <div className="min-w-0 md:flex-1 md:basis-52">
        <h1 className="text-[22px] leading-7 font-semibold tracking-tight max-md:sr-only">{title}</h1>
        {description && <p className={cn("text-sm text-muted-foreground", !phoneText && "max-md:hidden")}>{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2 max-md:w-full">{children}</div>}
    </div>
  );
}
