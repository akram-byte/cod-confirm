"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { CircleCheck, Loader2, PackageSearch } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { trackPath } from "@/lib/tracking";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/field";
import { LocationFields, feeFor, type Fees, type LocationValue } from "@/components/orders/location-fields";
import { QuantityInput } from "@/components/orders/quantity-input";
import { translateErrors, withoutError } from "@/components/orders/error-text";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { formatDZD } from "@/lib/money";
import type { WilayaOption } from "@/lib/wilaya-options";
import { PieceSelects } from "@/components/orders/piece-selects";
import { idsOf, pickOf, shortOf, type Choice, type Picks } from "@/components/orders/pieces";
import { ProductPhoto, Swatch } from "@/components/product-photo";
import { colorHex, colorsOf, priceFor, sizesOf, variantText, type Offer } from "@/lib/variants";
import { cn } from "@/lib/utils";
import { trackCheckoutStart, trackOrder, type PixelProduct } from "@/components/pixels";
import { normalizePhone } from "@/lib/phone";
import type { Upsell } from "@/lib/upsell";
import { savePublicDraft, submitPublicOrder, type PublicOrderState } from "./actions";

const EMPTY_LOCATION: LocationValue = { wilayaCode: "", communeId: "", deliveryType: "HOME", address: "" };

/** Random id kept in this browser, so the seller sees when one phone sends orders for many numbers. */
function deviceId() {
  try {
    let id = localStorage.getItem("cfm_device") ?? "";
    if (!/^[A-Za-z0-9]{16,64}$/.test(id)) {
      id = crypto.randomUUID().replace(/-/g, "");
      localStorage.setItem("cfm_device", id);
    }
    return id;
  } catch {
    return "";
  }
}

export type OrderFormProps = {
  product: PixelProduct;
  /** Sizes and colours; one empty choice for a product without them. */
  choices: Choice[];
  offers: Offer[];
  /** Second product, added to the order in one tap. */
  upsell: Upsell | null;
  onColor: (color: string) => void;
  wilayas: WilayaOption[];
  fees: Fees;
  /** Meta Conversions API on: the browser sends Lead, the server sends Purchase on confirmation. */
  purchaseOnConfirm?: boolean;
};

export function PublicOrderForm({ product, choices, offers, upsell, wilayas, fees, onColor, purchaseOnConfirm = false }: OrderFormProps) {
  const { t, locale } = useI18n();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<PublicOrderState | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [quantity, setQuantity] = useState(1);
  const sizes = sizesOf(choices);
  const colors = colorsOf(choices);
  const options = sizes.length > 0 || colors.length > 0;
  const [size, setSize] = useState(sizes.length === 1 ? sizes[0] : "");
  const [color, setColor] = useState(colors.length === 1 ? colors[0] : "");
  // Pieces after the first one, when they differ from it.
  const [others, setOthers] = useState<Picks>({});
  const [extraOn, setExtraOn] = useState(false);
  const [extraPick, setExtraPick] = useState(upsell?.choices.length === 1 ? upsell.choices[0].id : "");
  const [extraGone, setExtraGone] = useState(false);
  const [extraMissing, setExtraMissing] = useState(false);
  const extra = extraOn && !extraGone ? upsell : null;
  const [location, setLocation] = useState<LocationValue>(EMPTY_LOCATION);
  const started = useRef(false);
  // Fake-order signals: when the form was first touched.
  const startedAt = useRef(0);
  // One id per form visit, so the saved draft (abandoned order) is updated, not duplicated.
  const draftToken = useRef("");

  // Once the phone is valid, save what was typed (debounced). The seller can call back if no order follows.
  const validPhone = normalizePhone(phone);
  useEffect(() => {
    if (!validPhone || result?.ok) return;
    const id = setTimeout(() => {
      draftToken.current ||= crypto.randomUUID().replace(/-/g, "");
      savePublicDraft({
        token: draftToken.current,
        productId: product.id,
        phone: validPhone,
        customerName: name,
        wilayaCode: location.wilayaCode || null,
        communeId: location.communeId || null,
        quantity,
        pageUrl: window.location.href,
      }).catch(() => {});
    }, 1200);
    return () => clearTimeout(id);
  }, [validPhone, name, location.wilayaCode, location.communeId, quantity, product.id, result?.ok]);

  const clear = (...fields: string[]) => setResult((r) => withoutError(r, fields));
  const fee = feeFor(fees, location);
  const find = (s: string, c: string) => choices.find((v) => v.size === s && v.color === c);
  const first = options ? find(size, color) : choices[0];
  const picks: Picks = { ...others, 0: first?.id ?? "" };
  const ids = idsOf(picks, quantity);
  const short = shortOf(choices, ids);
  const subtotal = priceFor(product.price, offers, quantity) + (extra?.price ?? 0);

  function choose(nextSize: string, nextColor: string) {
    // The colour kept from another size may be sold out in this one.
    const c = nextColor && find(nextSize, nextColor)?.left === 0 ? "" : nextColor;
    setSize(nextSize);
    setColor(c);
    if (c && c !== color) onColor(c);
    clear("variantIds");
  }
  const errors = result && !result.ok ? translateErrors(t, result.errors) : {};
  const formError =
    result && !result.ok && result.error
      ? result.error === "tooMany"
        ? t.publicOrder.tooMany
        : result.error === "unavailable"
          ? t.publicOrder.unavailable
          : result.error === "soldOut"
            ? t.publicOrder.justSoldOut
            : result.error === "extraGone"
              ? t.publicOrder.extraGone
              : result.error === "refused"
                ? t.publicOrder.refused
                : t.common.error
      : null;

  if (result?.ok) {
    return (
      <div className="flex flex-col items-center py-6 text-center">
        <CircleCheck className="mb-3 size-14 text-positive" />
        <h2 className="text-xl font-semibold">{t.publicOrder.successTitle}</h2>
        <p className="mt-2 text-muted-foreground">{fill(t.publicOrder.successText, { number: `#${result.number}` })}</p>
        {result.track && (
          <>
            <Link href={trackPath(result.track)} className={buttonVariants({ className: "mt-6 h-11" })}>
              <PackageSearch className="size-4" />
              {t.publicOrder.track}
            </Link>
            <p className="mt-2 text-xs text-muted-foreground">{t.track.saveLink}</p>
          </>
        )}
        <Button
          variant="outline"
          className="mt-6 h-11"
          onClick={() => {
            setResult(null);
            setQuantity(1);
            setOthers({});
            setExtraOn(false);
            draftToken.current = "";
          }}
        >
          {t.publicOrder.another}
        </Button>
      </div>
    );
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Said next to the buttons, without waiting for the server.
    if (ids.some((id) => !id)) {
      setResult({ ok: false, errors: { variantIds: "variant" } });
      document.getElementById("options")?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    if (extra && !extraPick) {
      setExtraMissing(true);
      document.getElementById("extra")?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    const fd = new FormData(e.currentTarget);
    if (extra) {
      fd.set("extraId", extra.id);
      fd.set("extraVariantId", extraPick);
      // The price shown: the server refuses the add-on rather than charge another one.
      fd.set("extraPrice", String(extra.price));
    }
    fd.set("productId", product.id);
    fd.set("quantity", String(quantity));
    for (const id of ids) fd.append("variantId", id);
    fd.set("customerName", name);
    fd.set("phone", phone);
    fd.set("wilayaCode", location.wilayaCode);
    fd.set("communeId", location.communeId);
    fd.set("deliveryType", location.deliveryType);
    fd.set("address", location.deliveryType === "HOME" ? location.address : "");
    if (started.current) fd.set("fillMs", String(Math.round(e.timeStamp - startedAt.current)));
    fd.set("deviceId", deviceId());
    // The ad click id (?fbclid=…) is in the page address; the server uses it for the Meta Conversions API,
    // and the campaign name (?utm_campaign=…) for the profit per campaign.
    fd.set("pageUrl", window.location.href);
    startTransition(async () => {
      try {
        const res = await submitPublicOrder(fd);
        if (res.ok && res.id) trackOrder(product, { id: res.id, total: res.total, quantity }, purchaseOnConfirm);
        if (!res.ok && res.error === "extraGone") setExtraGone(true);
        setResult(res);
      } catch {
        setResult({ ok: false, error: "unknown" });
      }
    });
  }

  return (
    <form
      onSubmit={onSubmit}
      onFocusCapture={(e) => {
        if (started.current) return;
        started.current = true;
        startedAt.current = e.timeStamp;
        trackCheckoutStart(product);
      }}
      className="space-y-4"
      noValidate
    >
      {/* Honeypot: hidden from people, bots fill it. */}
      <div aria-hidden className="absolute -start-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input name="website" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      {options && (
        <div id="options" className="space-y-4">
          {sizes.length > 0 && (
            <Chips
              label={t.orderFields.size}
              chosen={size}
              values={sizes.map((s) => ({ value: s, off: choices.filter((c) => c.size === s).every((c) => c.left === 0) }))}
              onPick={(s) => choose(s, color)}
            />
          )}
          {colors.length > 0 && (
            <Chips
              label={t.orderFields.color}
              chosen={color}
              swatches
              // Before a size is chosen, a colour is off only when every size of it is gone.
              values={colors.map((c) => ({ value: c, off: choices.filter((v) => v.color === c && (!size || v.size === size)).every((v) => v.left === 0) }))}
              onPick={(c) => choose(size, c)}
            />
          )}
          {errors.variantIds && (
            <p role="alert" className="text-sm text-destructive">
              {errors.variantIds}
            </p>
          )}
          {first && first.left !== null && first.left > 0 && first.left <= 3 && short.length === 0 && (
            <p className="text-sm font-medium text-[var(--pill-warning-ink)]">{fill(t.publicOrder.fewLeft, { count: first.left })}</p>
          )}
        </div>
      )}

      <Field id="quantity" label={t.orderFields.quantity} error={errors.quantity}>
        {offers.length > 0 && (
          <div role="radiogroup" aria-label={t.publicOrder.offersLabel} className="mb-2 grid gap-2">
            {[{ quantity: 1, total: product.price }, ...offers].map((o) => {
              const saved = product.price * o.quantity - o.total;
              const on = o.quantity === quantity;
              return (
                <button
                  key={o.quantity}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setQuantity(o.quantity)}
                  className={cn(
                    "flex min-h-13 items-center gap-3 rounded-lg border px-3.5 py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    on ? "border-primary bg-hue-soft ring-1 ring-primary" : "border-input hover:bg-muted",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-medium">{o.quantity === 1 ? t.publicOrder.onePiece : fill(t.publicOrder.pieces, { count: o.quantity })}</span>
                    {saved > 0 && <span className="block text-sm text-positive tabular-nums">{fill(t.publicOrder.youSave, { amount: formatDZD(saved, locale) })}</span>}
                  </span>
                  <span className="shrink-0 text-base font-semibold tabular-nums">{formatDZD(o.total, locale)}</span>
                </button>
              );
            })}
          </div>
        )}
        <QuantityInput id="quantity" value={quantity} onChange={setQuantity} large />
      </Field>

      {options && quantity > 1 && pickOf(picks, 0) && (
        <div className="space-y-2">
          <p className="text-sm font-medium">{t.publicOrder.otherPieces}</p>
          <PieceSelects choices={choices} quantity={quantity} picks={picks} from={1} blockSoldOut large onChange={(p) => setOthers(p)} />
        </div>
      )}
      {short.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          {short.map((c) => (
            <span key={c.id} className="block">
              {variantText(c) && <><bdi>{variantText(c)}</bdi>: </>}
              {fill(t.publicOrder.fewLeft, { count: c.left! })}
            </span>
          ))}
        </p>
      )}

      <Field id="customerName" label={t.orderFields.name} error={errors.customerName}>
        <Input
          id="customerName"
          className="h-11 text-base"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            clear("customerName");
          }}
          autoComplete="name"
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
          className="h-11 text-base rtl:text-right"
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            clear("phone");
          }}
          placeholder={t.orderFields.phonePlaceholder}
          autoComplete="tel"
          maxLength={20}
          aria-invalid={!!errors.phone}
        />
      </Field>

      <LocationFields
        wilayas={wilayas}
        fees={fees}
        value={location}
        onChange={(p) => {
          setLocation((l) => ({ ...l, ...p }));
          clear(...Object.keys(p));
        }}
        errors={errors}
        large
      />

      {upsell && !extraGone && (
        <div id="extra" className={cn("rounded-lg border", extraOn ? "border-primary bg-hue-soft ring-1 ring-primary" : "border-dashed border-input")}>
          <label className="flex cursor-pointer items-center gap-3 p-3.5">
            <input type="checkbox" checked={extraOn} onChange={(e) => setExtraOn(e.target.checked)} className="size-5 shrink-0 accent-primary" />
            <ProductPhoto id={upsell.photo} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-muted-foreground">{t.publicOrder.extraTitle}</span>
              <span className="block text-base font-medium">
                <bdi>{upsell.name}</bdi>
              </span>
              <span className="block text-base font-semibold tabular-nums">
                + {formatDZD(upsell.price, locale)}
                {upsell.normalPrice > upsell.price && <s className="ms-2 text-sm font-normal text-muted-foreground">{formatDZD(upsell.normalPrice, locale)}</s>}
              </span>
              <span className="block text-sm text-positive">{t.publicOrder.extraNoFee}</span>
            </span>
          </label>
          {extraOn && upsell.choices.length > 1 && (
            <div className="px-3.5 pb-3.5">
              <PieceSelects
                choices={upsell.choices}
                quantity={1}
                picks={{ 0: extraPick }}
                blockSoldOut
                large
                invalid={extraMissing}
                onChange={(p) => {
                  setExtraPick(p[0] ?? "");
                  setExtraMissing(false);
                }}
              />
              {extraMissing && (
                <p role="alert" className="mt-1.5 text-sm text-destructive">
                  {t.publicOrder.extraChoose}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <dl className="space-y-2 rounded-lg bg-muted/60 p-4 text-sm">
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">{t.orderFields.subtotal}</dt>
          <dd className="tabular-nums">{formatDZD(subtotal, locale)}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">{t.orderFields.deliveryFee}</dt>
          <dd className="tabular-nums">{fee === null ? "—" : formatDZD(fee, locale)}</dd>
        </div>
        <div className="flex justify-between gap-2 border-t pt-2 text-base font-semibold">
          <dt>{t.orderFields.total}</dt>
          <dd className="tabular-nums">{formatDZD(subtotal + (fee ?? 0), locale)}</dd>
        </div>
      </dl>

      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}

      <Button type="submit" className="h-12 w-full text-base" disabled={pending || short.length > 0}>
        {pending && <Loader2 className="size-4 animate-spin" />}
        {pending ? t.publicOrder.submitting : t.publicOrder.submit}
      </Button>
    </form>
  );
}

/** Big buttons for a thumb. What is sold out stays visible, crossed out. */
function Chips({
  label,
  values,
  chosen,
  onPick,
  swatches = false,
}: {
  label: string;
  values: { value: string; off: boolean }[];
  chosen: string;
  onPick: (v: string) => void;
  swatches?: boolean;
}) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {values.map(({ value, off }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={value === chosen}
            disabled={off}
            onClick={() => onPick(value)}
            className={cn(
              "inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-lg border px-3.5 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              value === chosen ? "border-primary bg-hue-soft font-semibold ring-1 ring-primary" : "border-input hover:bg-muted",
              off && "text-muted-foreground line-through opacity-60 hover:bg-transparent",
            )}
          >
            {swatches && <Swatch hex={colorHex(value)} className="size-4" />}
            <bdi>{value}</bdi>
          </button>
        ))}
      </div>
    </div>
  );
}
