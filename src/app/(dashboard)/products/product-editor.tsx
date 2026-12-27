"use client";

import { PhoneTabs } from "@/components/phone-tabs";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Field } from "@/components/field";
import { Swatch } from "@/components/product-photo";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { formatDZD } from "@/lib/money";
import { resizePhoto } from "@/lib/resize-photo";
import { cn } from "@/lib/utils";
import { colorHex, type Offer } from "@/lib/variants";
import { addPhoto, saveProduct, type ProductErrors } from "./actions";

const MAX_PHOTOS = 8;
const SIZE_SETS = [
  ["S", "M", "L", "XL", "XXL"],
  ["36", "37", "38", "39", "40", "41"],
  ["40", "41", "42", "43", "44", "45"],
];

export type EditedProduct = {
  id: string;
  name: string;
  slug: string;
  description: string;
  price: number;
  cost: number;
  active: boolean;
  sizes: string[];
  colors: string[];
  offers: Offer[];
  upsell: { productId: string; price: number } | null;
  photos: { id: string; color: string }[];
};

/** `file`: chosen but not saved yet. */
type Photo = { key: string; id?: string; url: string; color: string; file?: { photo: Blob; thumb: Blob } };

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 8);

export function ProductEditor({
  product,
  others,
}: {
  product: EditedProduct | null;
  /** Products that can be offered with this one. */
  others: { id: string; name: string; price: number; cost: number; active: boolean }[];
}) {
  const { t, locale } = useI18n();
  const p = t.products;
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const [errors, setErrors] = useState<ProductErrors>({});
  // Set once saved: if a photo fails after that, saving again changes this product, not a second one.
  const [savedId, setSavedId] = useState(product?.id ?? null);
  const [name, setName] = useState(product?.name ?? "");
  const [price, setPrice] = useState(product ? String(product.price) : "");
  const [cost, setCost] = useState(product ? String(product.cost) : "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [slug, setSlug] = useState(product?.slug ?? "");
  const [active, setActive] = useState(product?.active ?? true);
  const [sizes, setSizes] = useState(product?.sizes ?? []);
  const [colors, setColors] = useState(product?.colors ?? []);
  const [offers, setOffers] = useState((product?.offers ?? []).map((o) => ({ quantity: String(o.quantity), total: String(o.total) })));
  const [upsellId, setUpsellId] = useState(product?.upsell?.productId ?? "");
  const [upsellPrice, setUpsellPrice] = useState(product?.upsell ? String(product.upsell.price) : "");
  const [photos, setPhotos] = useState<Photo[]>((product?.photos ?? []).map((x) => ({ key: x.id, id: x.id, url: `/api/photos/${x.id}`, color: x.color })));
  const [reading, setReading] = useState(false);
  const [part, setPart] = useState(0);
  const picker = useRef<HTMLInputElement>(null);

  const money = (n: number) => formatDZD(n, locale);
  const unit = Number(price) || 0;
  const unitCost = Number(cost) || 0;
  const second = others.find((o) => o.id === upsellId);
  const secondPrice = Math.min(Number(upsellPrice) || 0, second?.price ?? 0);
  const err = (k: keyof ProductErrors) => (errors[k] ? p.errors[errors[k]!] : undefined);
  const clear = (k: keyof ProductErrors) => setErrors((e) => ({ ...e, [k]: undefined }));

  async function pick(files: FileList | null) {
    if (!files?.length) return;
    setReading(true);
    const room = MAX_PHOTOS - photos.length;
    if (files.length > room) toast.info(fill(p.photosMax, { count: MAX_PHOTOS }));
    for (const f of [...files].slice(0, room)) {
      try {
        const file = await resizePhoto(f);
        setPhotos((list) => [...list, { key: crypto.randomUUID(), url: URL.createObjectURL(file.photo), color: "", file }]);
      } catch {
        toast.error(fill(p.photoUnreadable, { name: f.name }));
      }
    }
    setReading(false);
    if (picker.current) picker.current.value = "";
  }

  function save() {
    startSaving(async () => {
      const filled = offers.filter((o) => o.quantity || o.total);
      const res = await saveProduct(savedId, {
        name,
        slug,
        price,
        cost: cost || 0,
        description,
        active,
        sizes,
        colors,
        offers: filled,
        upsell: upsellId ? { productId: upsellId, price: upsellPrice } : null,
        photos: photos.flatMap((x, position) => (x.id ? [{ id: x.id, color: colors.includes(x.color) ? x.color : "", position }] : [])),
      }).catch(() => ({ ok: false as const, error: "unknown" as const, errors: undefined }));
      if (!res.ok) {
        setErrors(res.errors ?? {});
        // Phone: open the part that has the mistake.
        const wrong = Object.keys(res.errors ?? {});
        if (wrong.length > 0) setPart(wrong.every((k) => k === "options") ? 2 : wrong.every((k) => k === "offers" || k === "upsell") ? 3 : 0);
        toast.error(res.errors ? p.checkFields : t.common.error);
        return;
      }
      setErrors({});
      setSavedId(res.id);
      let failed = 0;
      for (const [position, x] of photos.entries()) {
        if (!x.file) continue;
        const fd = new FormData();
        fd.set("photo", x.file.photo);
        fd.set("thumb", x.file.thumb);
        fd.set("color", colors.includes(x.color) ? x.color : "");
        fd.set("position", String(position));
        const up = await addPhoto(res.id, fd).catch(() => ({ ok: false as const }));
        if (up.ok) setPhotos((list) => list.map((y) => (y.key === x.key ? { ...y, id: up.id, file: undefined } : y)));
        else failed++;
      }
      if (failed > 0) return void toast.error(fill(p.photosFailed, { count: failed }));
      const count = { label: p.countStock, onClick: () => router.push(`/stock/${res.id}`) };
      if (res.toCount) toast.warning(p.newSizesToCount, { duration: 12_000, action: count });
      else toast.success(t.common.saved, product ? undefined : { duration: 12_000, action: count });
      router.push("/products");
    });
  }

  const section = "space-y-3 rounded-lg border bg-card p-4";
  const title = "text-base font-semibold";

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <PhoneTabs
        label={p.title}
        labels={[p.parts.info, p.parts.photos, p.parts.options, p.parts.offers]}
        value={part}
        onChange={setPart}
        className="gap-3 lg:grid lg:grid-cols-2 lg:grid-rows-[auto_auto_1fr] md:max-lg:space-y-3"
      >
        <div className="space-y-3 lg:row-span-3">
          <section className={section}>
            <Field id="p-name" label={p.name} error={err("name")}>
              <Input
                id="p-name"
                className="h-10"
                value={name}
                maxLength={100}
                autoFocus={!product}
                aria-invalid={!!errors.name}
                onChange={(e) => (setName(e.target.value), clear("name"))}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field id="p-price" label={p.price} error={err("price")}>
                <Input
                  id="p-price"
                  className="h-10 rtl:text-right"
                  inputMode="numeric"
                  dir="ltr"
                  value={price}
                  aria-invalid={!!errors.price}
                  onChange={(e) => (setPrice(digits(e.target.value)), clear("price"))}
                />
              </Field>
              <Field id="p-cost" label={p.cost} error={err("cost")}>
                <Input
                  id="p-cost"
                  className="h-10 rtl:text-right"
                  inputMode="numeric"
                  dir="ltr"
                  value={cost}
                  aria-invalid={!!errors.cost}
                  onChange={(e) => (setCost(digits(e.target.value)), clear("cost"))}
                />
              </Field>
            </div>
            {unit > 0 && unitCost > 0 && (
              <p className={cn("text-[15px]", unit <= unitCost && "text-negative")}>
                {fill(unit > unitCost ? p.marginPerPiece : p.marginNone, { amount: money(unit - unitCost) })}
              </p>
            )}
            <Field id="p-description" label={p.descriptionField} optional={t.common.optional} hint={p.descriptionHint}>
              <Textarea id="p-description" rows={3} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
          </section>
          <section className={section}>
            <Field id="p-slug" label={p.slug} error={err("slug")} hint={p.slugHint} optional={product ? undefined : t.common.optional}>
              <div className="flex items-center rounded-lg border border-input focus-within:ring-3 focus-within:ring-ring/50" dir="ltr">
                <span className="ps-2.5 text-[15px] text-muted-foreground">/order/</span>
                <input
                  id="p-slug"
                  value={slug}
                  maxLength={60}
                  onChange={(e) => (setSlug(e.target.value), clear("slug"))}
                  className="h-10 min-w-0 flex-1 bg-transparent pe-2.5 text-[15px] outline-none"
                  aria-invalid={!!errors.slug}
                />
              </div>
            </Field>
            <label className="flex min-h-10 items-center justify-between gap-3">
              <span>
                <span className="block text-[15px] font-medium">{p.onSale}</span>
                <span className="block text-sm text-muted-foreground">{p.onSaleHint}</span>
              </span>
              <Switch checked={active} onCheckedChange={setActive} />
            </label>
          </section>
        </div>
        <section className={cn(section, "lg:col-start-2")}>
          <div>
            <h2 className={title}>{p.photos}</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{p.photosHint}</p>
          </div>
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-4">
            {photos.map((x, i) => (
              <li key={x.key} className="min-w-0">
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={x.url} alt={fill(p.photoN, { n: i + 1 })} className="aspect-square w-full rounded-md border bg-muted object-cover" />
                  <button
                    type="button"
                    aria-label={fill(p.removePhoto, { n: i + 1 })}
                    onClick={() => setPhotos((list) => list.filter((y) => y.key !== x.key))}
                    className="absolute end-1 top-1 inline-flex size-8 items-center justify-center rounded-md bg-black/65 text-white hover:bg-black/80"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                {i === 0 ? (
                  <p className="flex h-8 items-center text-sm font-medium">{p.mainPhoto}</p>
                ) : (
                  <button
                    type="button"
                    className="h-8 text-sm text-primary hover:underline"
                    onClick={() => setPhotos((list) => [x, ...list.filter((y) => y.key !== x.key)])}
                  >
                    {p.makeMain}
                  </button>
                )}
                {colors.length > 0 && (
                  <NativeSelect
                    className="w-full"
                    aria-label={fill(p.photoColor, { n: i + 1 })}
                    value={colors.includes(x.color) ? x.color : ""}
                    onChange={(e) => setPhotos((list) => list.map((y) => (y.key === x.key ? { ...y, color: e.target.value } : y)))}
                  >
                    <NativeSelectOption value="">{p.anyColor}</NativeSelectOption>
                    {colors.map((c) => (
                      <NativeSelectOption key={c} value={c}>
                        {c}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                )}
              </li>
            ))}
            {photos.length < MAX_PHOTOS && (
              <li>
                <button
                  type="button"
                  disabled={reading}
                  onClick={() => picker.current?.click()}
                  className="flex aspect-square w-full flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-input text-[15px] text-primary outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {reading ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
                  {p.addPhotos}
                </button>
              </li>
            )}
          </ul>
          <input ref={picker} type="file" accept="image/*" multiple hidden data-photos onChange={(e) => pick(e.target.files)} />
        </section>
        <section className={cn(section, "lg:col-start-2")}>
          <div>
            <h2 className={title}>{p.options}</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{p.optionsHint}</p>
          </div>
          <ValuesField id="p-sizes" label={p.sizes} placeholder={p.sizesPlaceholder} values={sizes} onChange={setSizes}>
            {sizes.length === 0 &&
              SIZE_SETS.map((set) => (
                <Suggestion key={set[0]} onClick={() => setSizes(set)}>
                  <bdi dir="ltr">
                    {set[0]} – {set[set.length - 1]}
                  </bdi>
                </Suggestion>
              ))}
          </ValuesField>
          <ValuesField id="p-colors" label={p.colors} placeholder={p.colorsPlaceholder} values={colors} onChange={setColors} swatches>
            {p.commonColors
              .filter((c) => !colors.includes(c))
              .slice(0, 8)
              .map((c) => (
                <Suggestion key={c} onClick={() => setColors([...colors, c])}>
                  <Swatch hex={colorHex(c)} />
                  {c}
                </Suggestion>
              ))}
          </ValuesField>
          {errors.options && <p className="text-sm text-destructive">{err("options")}</p>}
        </section>
        <section className={cn(section, "lg:col-start-2 lg:self-start")}>
          <div>
            <h2 className={title}>{p.offers}</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{p.offersHint}</p>
          </div>
          {offers.map((o, i) => {
            const q = Number(o.quantity) || 0;
            const total = Number(o.total) || 0;
            const saved = unit * q - total;
            const set = (patch: Partial<typeof o>) => (setOffers(offers.map((x, n) => (n === i ? { ...x, ...patch } : x))), clear("offers"));
            return (
              <div key={i}>
                <div className="flex items-center gap-2 text-[15px]">
                  <Input
                    aria-label={p.offerQuantity}
                    className="h-10 w-14 text-center"
                    inputMode="numeric"
                    dir="ltr"
                    value={o.quantity}
                    onChange={(e) => set({ quantity: digits(e.target.value).slice(0, 2) })}
                  />
                  <span className="shrink-0">{p.offerPieces}</span>
                  <Input
                    aria-label={p.offerTotal}
                    className="h-10 w-28 rtl:text-right"
                    inputMode="numeric"
                    dir="ltr"
                    value={o.total}
                    onChange={(e) => set({ total: digits(e.target.value) })}
                  />
                  <span className="shrink-0">{p.currency}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="ms-auto size-10 text-muted-foreground"
                    aria-label={p.removeOffer}
                    onClick={() => setOffers(offers.filter((_, n) => n !== i))}
                  >
                    <X />
                  </Button>
                </div>
                {q > 1 && total > 0 && unit > 0 && (
                  <p className={cn("mt-1 text-sm text-muted-foreground", saved <= 0 && "text-negative")}>
                    {saved > 0
                      ? fill(unitCost > 0 ? p.offerSavesMargin : p.offerSaves, { saved: money(saved), margin: money(total - unitCost * q) })
                      : fill(p.offerTooHigh, { total: money(unit * q) })}
                  </p>
                )}
              </div>
            );
          })}
          {errors.offers && <p className="text-sm text-destructive">{err("offers")}</p>}
          {offers.length < 5 && (
            <Button
              type="button"
              variant="outline"
              className="h-10 px-3 text-[15px]"
              onClick={() => setOffers([...offers, { quantity: String(Math.min(20, (Number(offers.at(-1)?.quantity) || 1) + 1)), total: "" }])}
            >
              <Plus />
              {p.addOffer}
            </Button>
          )}
          {others.length > 0 && (
            <div className="space-y-3 border-t pt-4">
              <div>
                <h2 className={title}>{p.upsell}</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">{p.upsellHint}</p>
              </div>
              <NativeSelect
                aria-label={p.upsell}
                className="w-full [&_select]:h-10 [&_select]:text-[15px]"
                value={upsellId}
                onChange={(e) => {
                  setUpsellId(e.target.value);
                  setUpsellPrice(String(others.find((o) => o.id === e.target.value)?.price ?? ""));
                  clear("upsell");
                }}
              >
                <NativeSelectOption value="">{p.upsellNone}</NativeSelectOption>
                {others.map((o) => (
                  <NativeSelectOption key={o.id} value={o.id}>
                    {`\u2068${o.name}\u2069 (${money(o.price)})`}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {second && (
                <div>
                  <label className="flex items-center gap-2 text-[15px]">
                    <span className="shrink-0">{p.upsellPrice}</span>
                    <Input
                      className="h-10 w-28 rtl:text-right"
                      inputMode="numeric"
                      dir="ltr"
                      value={upsellPrice}
                      aria-invalid={!!errors.upsell}
                      onChange={(e) => {
                        setUpsellPrice(digits(e.target.value));
                        clear("upsell");
                      }}
                    />
                    <span className="shrink-0">{p.currency}</span>
                  </label>
                  {!second.active ? (
                    <p className="mt-1 text-sm text-negative">{p.upsellStopped}</p>
                  ) : (
                    secondPrice > 0 && (
                      <p className={cn("mt-1 text-sm text-muted-foreground", second.cost > secondPrice && "text-negative")}>
                        {Number(upsellPrice) > second.price
                          ? fill(p.upsellTooHigh, { price: money(second.price) })
                          : second.cost > secondPrice
                            ? fill(p.upsellLoss, { cost: money(second.cost) })
                            : second.cost > 0
                              ? fill(p.upsellMargin, { margin: money(secondPrice - second.cost) })
                              : fill(p.upsellNormal, { price: money(second.price) })}
                      </p>
                    )
                  )}
                </div>
              )}
              {errors.upsell && <p className="text-sm text-destructive">{err("upsell")}</p>}
            </div>
          )}
        </section>
      </PhoneTabs>

      <div className="sticky bottom-[calc(var(--menu-height,0px)+env(safe-area-inset-bottom))] z-10 mt-3 flex gap-2 border-t bg-background py-3 max-md:-mx-4 max-md:-mb-5 max-md:bg-card max-md:px-4 md:-bottom-5">
        <Button type="submit" disabled={saving || reading} className="h-11 min-w-36 px-4 text-[15px] max-sm:flex-1">
          {saving && <Loader2 className="animate-spin" />}
          {saving ? t.common.saving : t.common.save}
        </Button>
        <Link href="/products" className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4 text-[15px]")}>
          {t.common.cancel}
        </Link>
      </div>
      <LeaveGuard on={photos.some((x) => x.file)} />
    </form>
  );
}

/** Chosen photos live only in this page until they are saved. */
function LeaveGuard({ on }: { on: boolean }) {
  useEffect(() => {
    if (!on) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [on]);
  return null;
}

function Suggestion({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-dashed border-input px-2.5 text-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {children}
    </button>
  );
}

/** Type a value and press Enter (or a comma, or leave the field). */
function ValuesField({
  id,
  label,
  placeholder,
  values,
  onChange,
  swatches,
  children,
}: {
  id: string;
  label: string;
  placeholder: string;
  values: string[];
  onChange: (v: string[]) => void;
  swatches?: boolean;
  children?: React.ReactNode;
}) {
  const { t } = useI18n();
  const [text, setText] = useState("");

  function add(raw: string) {
    const next = [...values];
    for (const v of raw.split(/[,،;\n]/).map((s) => s.trim().slice(0, 30))) {
      if (v && !next.some((x) => x.toLowerCase() === v.toLowerCase())) next.push(v);
    }
    if (next.length > values.length) onChange(next);
    setText("");
  }

  return (
    <Field id={id} label={label}>
      <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-input p-1 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
        {values.map((v) => (
          <span key={v} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-secondary ps-2.5 text-[15px]">
            {swatches && <Swatch hex={colorHex(v)} />}
            <bdi>{v}</bdi>
            <button
              type="button"
              aria-label={fill(t.products.removeValue, { name: v })}
              onClick={() => onChange(values.filter((x) => x !== v))}
              className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={text}
          placeholder={values.length ? "" : placeholder}
          enterKeyHint="done"
          autoComplete="off"
          onChange={(e) => (/[,،;]/.test(e.target.value) ? add(e.target.value) : setText(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(text);
            } else if (e.key === "Backspace" && !text && values.length) onChange(values.slice(0, -1));
          }}
          onBlur={() => text && add(text)}
          className="h-8 min-w-24 flex-1 bg-transparent px-1.5 text-base outline-none placeholder:text-muted-foreground md:text-[15px]"
        />
      </div>
      {children && <div className="flex flex-wrap gap-1.5 pt-1">{children}</div>}
    </Field>
  );
}
