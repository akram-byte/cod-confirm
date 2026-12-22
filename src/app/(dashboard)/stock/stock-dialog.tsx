"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/field";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { VariantCells, type Cell } from "./variant-cells";
import { saveStock } from "./actions";

export type StockMode = "RECEIVED" | "COUNTED" | "LOST";
export type StockProduct = { id: string; name: string; cost: number; tracked: boolean; cells: Cell[] };

const MODES: StockMode[] = ["RECEIVED", "COUNTED", "LOST"];

/** One window for everything done by hand: goods arrived, counted, lost or damaged. */
export function StockDialog({ product, start, onClose }: { product: StockProduct | null; start: StockMode; onClose: () => void }) {
  return (
    <Dialog open={product !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        {product && <StockForm key={product.id + start} product={product} start={start} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function StockForm({ product, start, onClose }: { product: StockProduct; start: StockMode; onClose: () => void }) {
  const { t } = useI18n();
  const s = t.stock;
  const [saving, startSaving] = useTransition();
  const [mode, setMode] = useState<StockMode>(product.tracked ? start : "COUNTED");
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [cost, setCost] = useState(String(product.cost));

  const counting = mode === "COUNTED";
  const first = !product.tracked;
  const value = (c: Cell) => typed[c.id] ?? (counting && !first ? String(c.shelf) : "");
  const number = (c: Cell) => Number(value(c)) || 0;
  const total = product.cells.reduce((n, c) => n + number(c), 0);
  const tooMany = mode === "LOST" && product.cells.some((c) => number(c) > Math.max(0, c.shelf));
  const nothing = !counting && total === 0;

  function save() {
    const changes = product.cells
      // A count left as shown changes nothing, even if a parcel left the shelf in the meantime.
      .filter((c) => (counting ? first || (typed[c.id] !== undefined && typed[c.id] !== "") : number(c) > 0))
      .map((c) => ({ variantId: c.id, pieces: number(c) }));
    if (changes.length === 0) return onClose();
    startSaving(async () => {
      const res = await saveStock({ productId: product.id, reason: mode, changes, note, ...(mode === "RECEIVED" && cost !== "" && { cost: Number(cost) }) }).catch(() => ({ ok: false }));
      if (!res.ok) return void toast.error(t.common.error);
      toast.success(fill(s.done[mode], { count: total, name: product.name }));
      onClose();
    });
  }

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!nothing && !tooMany) save();
      }}
    >
      <DialogHeader>
        <DialogTitle className="pe-8 text-lg leading-6">
          <bdi>{product.name}</bdi>
        </DialogTitle>
      </DialogHeader>

      {!first && (
        <div role="radiogroup" aria-label={s.whatHappened} className="grid grid-cols-3 gap-1 rounded-lg bg-secondary p-1">
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={m === mode}
              onClick={() => {
                setMode(m);
                setTyped({});
              }}
              className={cn(
                "min-h-10 rounded-md px-2 text-[15px] leading-5 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                m === mode ? "bg-card ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {s.modes[m]}
            </button>
          ))}
        </div>
      )}
      <DialogDescription className="text-[15px]">{first ? s.firstCount : s.modeHints[mode]}</DialogDescription>

      <VariantCells
        cells={product.cells}
        render={(c, label) => (
          <label className="block">
            <span className="block truncate text-center text-[15px]">
              <bdi>{label || s.pieces}</bdi>
            </span>
            <Input
              inputMode="numeric"
              dir="ltr"
              className="mt-1 h-11 text-center text-lg tabular-nums md:text-lg"
              value={value(c)}
              placeholder="0"
              aria-invalid={mode === "LOST" && number(c) > Math.max(0, c.shelf)}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setTyped((v) => ({ ...v, [c.id]: e.target.value.replace(/\D/g, "").slice(0, 6) }))}
            />
            {!counting && <span className="mt-0.5 block text-center text-[13px] text-muted-foreground tabular-nums">{fill(s.shelfShort, { count: c.shelf })}</span>}
          </label>
        )}
      />
      {tooMany && <p className="text-sm text-destructive">{s.tooMany}</p>}

      {mode === "RECEIVED" && (
        <Field id="s-cost" label={s.costEach} hint={s.costHint}>
          <Input id="s-cost" className="h-10 w-32 rtl:text-right" inputMode="numeric" dir="ltr" value={cost} onChange={(e) => setCost(e.target.value.replace(/\D/g, "").slice(0, 8))} />
        </Field>
      )}
      {!first && (
        <Field id="s-note" label={s.note} optional={t.common.optional}>
          <Input id="s-note" className="h-10" maxLength={200} value={note} placeholder={s.notePlaceholder[mode]} onChange={(e) => setNote(e.target.value)} />
        </Field>
      )}

      <DialogFooter>
        <Button type="submit" className="h-11 px-4 text-[15px]" disabled={saving || nothing || tooMany}>
          {saving && <Loader2 className="animate-spin" />}
          {fill(s.save[mode], { count: total })}
        </Button>
      </DialogFooter>
    </form>
  );
}
