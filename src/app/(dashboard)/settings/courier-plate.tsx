import Image from "next/image";
import { COURIER_LOGOS, type CourierId } from "@/lib/courier/fields";
import { cn } from "@/lib/utils";

/** Couriers without a logo file: their name in their own colour, dark enough to read on white. */
const COLORS: Partial<Record<CourierId, string>> = {
  guepex: "#b3202a",
  anderson: "#c01818",
  worldexpress: "#8f1d1d",
};

/** The courier's logo on a white plate, white in dark mode too: the logos are drawn for white. */
export function CourierPlate({ id, name, className }: { id: CourierId; name: string; className?: string }) {
  return (
    <span
      aria-hidden // the name is always written next to it
      className={cn("grid shrink-0 place-items-center overflow-hidden rounded-xl border bg-white px-3 text-center text-base leading-5 font-bold", className)}
      style={{ color: COLORS[id] ?? "#14233b" }}
    >
      {COURIER_LOGOS.includes(id) ? (
        <Image src={`/couriers/${id}.png`} alt="" width={160} height={56} unoptimized className="h-auto max-h-[70%] w-auto max-w-full object-contain" />
      ) : (
        <bdi>{name}</bdi>
      )}
    </span>
  );
}
