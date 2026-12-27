"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Field } from "@/components/field";
import { LocationFields, feeFor, type Fees, type LocationValue } from "@/components/orders/location-fields";
import { QuantityInput } from "@/components/orders/quantity-input";
import { PieceSelects } from "@/components/orders/piece-selects";
import { idsOf, picksFrom, shortOf, type Choice, type Picks } from "@/components/orders/pieces";
import { translateErrors, withoutError } from "@/components/orders/error-text";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { formatDZD } from "@/lib/money";
import { cn } from "@/lib/utils";
import { hasOptions, linesTotal, variantText, type Offer } from "@/lib/variants";
import type { WilayaOption } from "@/lib/wilaya-options";
import { saveOrder, type SaveOrderState } from "./actions";

export type EditorProduct = { id: string; name: string; price: number; active: boolean; choices: Choice[]; offers: Offer[] };
/** One product of the order. */
export type EditorLine = {
  /** Its first item on the saved order. */
  ref?: string;
  /** Name on the order, shown when the product was deleted since. */
  name?: string;
  productId: string;
  quantity: number;
  /** Size and colour of each piece, "" when not chosen. */
  variantIds?: string[];
  /** Price snapshot kept when the product is not changed. */
  unitPrice?: number;
};
type LineState = { key: number; productId: string; quantity: number; picks: Picks; was?: EditorLine };
const MAX_LINES = 10; // same as lib/orders.ts

export type EditorInitial = {
  lines: EditorLine[];
  customerName: string;
  phone: string;
  location: LocationValue;
  deliveryFee: number;
  note: string;
  /** Price of the products on this order (an offer, a store discount), kept while they stay as they are. */
  subtotal?: number;
};

export function OrderEditor({
  orderId,
  cancelHref,
  doneHref,
  products,
  wilayas,
  fees,
  initial,
}: {
  orderId: string | null;
  cancelHref: string;
  /** Where to go after saving. Default: the order's page. */
  doneHref?: string;
  products: EditorProduct[];
  wilayas: WilayaOption[];
  fees: Fees;
  initial: EditorInitial;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<SaveOrderState | null>(null);
  const [lines, setLines] = useState<LineState[]>(() =>
    (initial.lines.length ? initial.lines : [{ productId: "", quantity: 1 }]).map((was, key) => ({ key, productId: was.productId, quantity: was.quantity, picks: picksFrom(was.variantIds ?? []), was })),
  );
  const [nextKey, setNextKey] = useState(initial.lines.length + 1);
  const [name, setName] = useState(initial.customerName);
  const [phone, setPhone] = useState(initial.phone);
  const [location, setLocation] = useState(initial.location);
  const [fee, setFee] = useState(String(initial.deliveryFee));
  const [note, setNote] = useState(initial.note);

  const full = lines.map((l) => {
    const product = products.find((p) => p.id === l.productId);
    const options = !!product && hasOptions(product.choices);
    // A product without sizes has one choice, taken by itself.
    const ids = product ? (options ? idsOf(l.picks, l.quantity) : idsOf({ 0: product.choices[0]?.id ?? "" }, l.quantity)) : [];
    const sameProduct = !!l.was?.ref && l.was.productId === l.productId;
    const same = sameProduct && l.was!.quantity === l.quantity;
    // Pieces of a saved order are already counted as reserved: only a new choice is checked.
    const changed = !same || ids.join() !== (l.was?.variantIds ?? []).join();
    return {
      ...l,
      product,
      options,
      ids,
      same,
      unitPrice: (sameProduct ? l.was?.unitPrice : undefined) ?? product?.price ?? 0,
      offers: product?.offers ?? [],
      short: product && changed ? shortOf(product.choices, ids) : [],
    };
  });
  const subtotal = linesTotal(full, initial.subtotal === undefined ? undefined : { count: initial.lines.length, subtotal: initial.subtotal });
  const patchLine = (key: number, patch: Partial<LineState>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const feeNumber = Number(fee) || 0;
  const errors = state && !state.ok ? translateErrors(t, state.errors) : {};

  const clear = (...fields: string[]) => setState((st) => withoutError(st, fields));

  function updateLocation(patch: Partial<LocationValue>) {
    clear(...Object.keys(patch));
    const next = { ...location, ...patch };
    setLocation(next);
    // New wilaya or delivery type → refill the fee from the fee table.
    if (patch.wilayaCode !== undefined || patch.deliveryType !== undefined) {
      const auto = feeFor(fees, next);
      if (auto !== null) setFee(String(auto));
    }
  }

  function submit(force: boolean) {
    const fd = new FormData();
    // An added product left empty is not a product.
    const sent = full.filter((l) => l.productId || l.was?.ref || full.length === 1);
    fd.set("lines", JSON.stringify(sent.map((l) => ({ ref: l.was?.ref, productId: l.productId, quantity: l.quantity, variantIds: l.ids }))));
    fd.set("customerName", name);
    fd.set("phone", phone);
    fd.set("wilayaCode", location.wilayaCode);
    fd.set("communeId", location.communeId);
    fd.set("deliveryType", location.deliveryType);
    fd.set("address", location.deliveryType === "HOME" ? location.address : "");
    fd.set("deliveryFee", fee);
    fd.set("note", note);
    startTransition(async () => {
      let result: SaveOrderState;
      try {
        result = await saveOrder(orderId, fd, force);
      } catch {
        result = { ok: false, error: "unknown" };
      }
      setState(result);
      if (result.ok) {
        toast.success(result.number ? fill(t.orders.created, { number: `#${result.number}` }) : t.orders.updated);
        if (doneHref) router.replace(doneHref);
        else router.push(`/orders/${result.id}`);
      } else if (result.error) {
        toast.error(result.error === "notFound" ? t.orders.notFound : t.common.error);
      }
    });
  }

  const duplicateOf = state && !state.ok ? state.duplicateOf : undefined;

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
      className="space-y-3"
    >
      <section className="space-y-3 rounded-lg border bg-card p-4">
        {full.map((l, n) => {
          const id = n === 0 ? "productId" : `productId-${l.key}`;
          // On the product left empty, else on the first one.
          const empty = full.find((x) => !x.productId && !x.was?.ref) ?? full[0];
          const error = l === empty ? errors.productId : undefined;
          const gone = !l.productId && !!l.was?.ref; // deleted since: it can only be kept or removed
          return (
            <div key={l.key} className={cn("space-y-3", lines.length > 1 && "border-b pb-3")}>
              <div className={cn("grid gap-3", lines.length > 1 ? "max-sm:gap-1.5 sm:grid-cols-[minmax(0,1fr)_auto]" : "grid-cols-[minmax(0,1fr)_auto]")}>
                <Field id={id} label={lines.length > 1 ? `${t.orderFields.product} ${n + 1}` : t.orderFields.product} error={error}>
                  {gone ? (
                    <p id={id} className="flex h-8 items-center truncate text-sm">
                      <bdi>{l.was!.name}</bdi>
                    </p>
                  ) : (
                    <NativeSelect
                      id={id}
                      className="w-full"
                      value={l.productId}
                      onChange={(e) => {
                        const back = e.target.value === l.was?.productId;
                        patchLine(l.key, { productId: e.target.value, picks: back ? picksFrom(l.was?.variantIds ?? []) : {} });
                        clear("productId");
                      }}
                      aria-invalid={!!error}
                    >
                      <NativeSelectOption value="">—</NativeSelectOption>
                      {products.map((p) => (
                        <NativeSelectOption key={p.id} value={p.id} disabled={p.id !== l.productId && lines.some((x) => x.productId === p.id)}>
                          {`\u2068${p.name}\u2069 (${formatDZD((p.id === l.was?.productId ? l.was.unitPrice : undefined) ?? p.price, locale)})`} {!p.active ? t.orders.editor.inactiveProduct : ""}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  )}
                </Field>
                <Field id={`quantity-${l.key}`} label={t.orderFields.quantity} error={n === 0 ? errors.quantity : undefined}>
                  <div className="flex items-center gap-1">
                    {gone ? <span className="px-3 text-sm tabular-nums">×{l.quantity}</span> : <QuantityInput id={`quantity-${l.key}`} value={l.quantity} onChange={(quantity) => patchLine(l.key, { quantity })} />}
                    {lines.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground"
                        aria-label={fill(t.orders.editor.removeProduct, { n: n + 1 })}
                        title={fill(t.orders.editor.removeProduct, { n: n + 1 })}
                        onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                      >
                        <X className="size-4" />
                      </Button>
                    )}
                  </div>
                </Field>
              </div>

              {l.options && (
                <div className="space-y-1.5">
                  <p className="text-sm font-medium">{t.orderFields.option}</p>
                  <PieceSelects choices={l.product!.choices} quantity={l.quantity} picks={l.picks} onChange={(picks) => patchLine(l.key, { picks })} />
                </div>
              )}
              {l.short.length > 0 && (
                <p className="rounded-md bg-[var(--pill-warning-bg)] px-3 py-1.5 text-sm text-[var(--pill-warning-ink)]">
                  {l.short.map((c) => (
                    <span key={c.id} className="block">
                      {variantText(c) && <><bdi>{variantText(c)}</bdi>: </>}
                      {fill(t.stock.notEnough, { count: Math.max(0, c.left!) })}
                    </span>
                  ))}
                </p>
              )}
            </div>
          );
        })}
        {products.length > 1 && lines.length < MAX_LINES && (
          <Button
            type="button"
            variant="outline"
            className="h-10 gap-1.5 text-[15px] text-primary"
            onClick={() => {
              setLines([...lines, { key: nextKey, productId: "", quantity: 1, picks: {} }]);
              setNextKey(nextKey + 1);
            }}
          >
            <Plus className="size-4" />
            {t.orders.editor.addProduct}
          </Button>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field id="customerName" label={t.orderFields.name} error={errors.customerName}>
            <Input
              id="customerName"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                clear("customerName");
              }}
              maxLength={80}
              aria-invalid={!!errors.customerName}
            />
          </Field>
          <Field id="phone" label={t.orderFields.phone} error={errors.phone}>
            <Input
              id="phone"
              type="tel"
              inputMode="tel"
              dir="ltr"
              className="rtl:text-right"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                clear("phone");
              }}
              placeholder={t.orderFields.phonePlaceholder}
              maxLength={20}
              aria-invalid={!!errors.phone}
            />
          </Field>
        </div>

        <LocationFields wilayas={wilayas} fees={fees} value={location} onChange={updateLocation} errors={errors} />

        <div className="grid grid-cols-2 gap-3">
          <Field
            id="deliveryFee"
            label={t.orderFields.deliveryFee}
            error={errors.deliveryFee}
            hint={t.orders.editor.feeHint}
          >
            <Input
              id="deliveryFee"
              inputMode="numeric"
              dir="ltr"
              className="rtl:text-right"
              value={fee}
              onChange={(e) => {
                setFee(e.target.value.replace(/\D/g, ""));
                clear("deliveryFee");
              }}
              aria-invalid={!!errors.deliveryFee}
            />
          </Field>
          <Field id="note" label={t.orderFields.note} optional={t.common.optional}>
            <Textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          </Field>
        </div>
      </section>

      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-2">
          <Button type="submit" disabled={pending} className="min-w-28">
            {pending && <Loader2 className="size-4 animate-spin" />}
            {pending ? t.common.saving : t.common.save}
          </Button>
          <Link href={cancelHref} className={buttonVariants({ variant: "outline" })}>
            {t.common.cancel}
          </Link>
        </div>
        <p className="text-sm">
          <span className="text-muted-foreground">{t.orderFields.total}: </span>
          <span className="text-lg font-semibold tabular-nums">{formatDZD(subtotal + feeNumber, locale)}</span>
        </p>
      </div>

      <AlertDialog open={duplicateOf !== undefined} onOpenChange={(open) => !open && setState(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.orders.duplicate}</AlertDialogTitle>
            <AlertDialogDescription>
              {fill(t.orders.duplicateWarning, { number: `#${duplicateOf ?? ""}` })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setState(null);
                submit(true);
              }}
            >
              {t.orders.createAnyway}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
