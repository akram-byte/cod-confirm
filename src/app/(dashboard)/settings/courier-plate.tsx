import type { CourierId } from "@/lib/courier/fields";
import { cn } from "@/lib/utils";

/** Each courier's own colour, dark enough to read on white. */
const COLORS: Partial<Record<CourierId, string>> = {
  yalidine: "#d0101c",
  zrexpress: "#8a6500",
  noest: "#17365d",
  guepex: "#b3202a",
  dhd: "#b84300",
  anderson: "#c01818",
  worldexpress: "#8f1d1d",
  ecotrack: "#1f4e8c",
};

/** The courier's name on a white plate, white in dark mode too. */
export function CourierPlate({ id, name, className }: { id: CourierId; name: string; className?: string }) {
  return (
    <span
      className={cn("grid shrink-0 place-items-center overflow-hidden rounded-md border bg-white px-2 text-center text-base leading-5 font-bold", className)}
      style={{ color: COLORS[id] ?? "#14233b" }}
    >
      <bdi>{name}</bdi>
    </span>
  );
}
