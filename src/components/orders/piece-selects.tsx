"use client";

import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { variantText } from "@/lib/variants";
import { pickOf, type Choice, type Picks } from "./pieces";

/** One list per piece, "42 / Noir". `from`: first piece shown (the order page shows piece 1 with buttons). */
export function PieceSelects({
  choices,
  quantity,
  picks,
  onChange,
  from = 0,
  blockSoldOut = false,
  invalid = false,
  large = false,
}: {
  choices: Choice[];
  quantity: number;
  picks: Picks;
  onChange: (p: Picks) => void;
  from?: number;
  blockSoldOut?: boolean;
  invalid?: boolean;
  large?: boolean;
}) {
  const { t } = useI18n();
  const f = t.orderFields;
  return (
    <div className={cn("grid gap-2", quantity > 1 && !large && "sm:grid-cols-2")}>
      {Array.from({ length: Math.max(0, quantity - from) }, (_, i) => i + from).map((n) => (
        <label key={n} className="flex items-center gap-3">
          <span className={cn("shrink-0 text-sm", quantity > 1 ? "min-w-14 text-muted-foreground" : "sr-only")}>{quantity > 1 ? fill(f.pieceN, { n: n + 1 }) : f.option}</span>
          <NativeSelect
            className={cn("w-full", large && "[&_select]:h-11 [&_select]:text-base")}
            value={pickOf(picks, n)}
            aria-invalid={invalid && !pickOf(picks, n)}
            onChange={(e) => onChange({ ...picks, [n]: e.target.value })}
          >
            <NativeSelectOption value="">{f.chooseOption}</NativeSelectOption>
            {choices.map((c) => (
              <NativeSelectOption key={c.id} value={c.id} disabled={blockSoldOut && c.left === 0}>
                {`\u2068${variantText(c)}\u2069`}
                {c.left !== null && (c.left <= 0 ? ` (${t.stock.soldOut})` : !blockSoldOut || c.left <= 3 ? ` (${fill(t.stock.leftCount, { count: c.left })})` : "")}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      ))}
    </div>
  );
}
