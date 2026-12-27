import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Banknote } from "lucide-react";
import { baseUrl } from "@/lib/base-url";
import { db } from "@/lib/db";
import { feeTable } from "@/lib/orders";
import { formatDZD } from "@/lib/money";
import { wilayaOptions } from "@/lib/wilaya-options";
import { getDictionary, getLocale } from "@/i18n/server";
import { LanguageToggle } from "@/components/language-toggle";
import { Pixels } from "@/components/pixels";
import { publicStock } from "@/lib/stock";
import { upsellOf } from "@/lib/upsell";
import { ProductView } from "./product-view";

const getProduct = cache((slug: string) =>
  db.product.findUnique({ where: { slug }, select: {
      id: true,
      name: true,
      description: true,
      price: true,
      active: true,
      trackStock: true,
      stopWhenOut: true,
      offers: { orderBy: { quantity: "asc" }, select: { quantity: true, total: true } },
      photos: { orderBy: { position: "asc" }, select: { id: true, color: true } },
    },
  }),
);

export async function generateMetadata({ params }: PageProps<"/order/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const [product, t] = await Promise.all([getProduct(slug), getDictionary()]);
  if (!product?.active) return { title: t.publicOrder.notFoundTitle, robots: { index: false } };
  // The picture shown when the link is sent on WhatsApp or Messenger.
  const images = product.photos[0] ? [`${await baseUrl()}/api/photos/${product.photos[0].id}`] : undefined;
  return {
    title: product.name,
    robots: { index: false },
    openGraph: { title: product.name, description: product.description ?? undefined, images },
  };
}

export default async function PublicOrderPage({ params }: PageProps<"/order/[slug]">) {
  const { slug } = await params;
  const [product, t, locale, settings] = await Promise.all([
    getProduct(slug),
    getDictionary(),
    getLocale(),
    db.settings.findUnique({ where: { id: 1 }, select: { storeName: true, fbPixelId: true, tiktokPixelId: true, metaCapiToken: true } }),
  ]);
  if (!product || !product.active) notFound();

  const [fees, choices, upsell] = await Promise.all([feeTable(), publicStock(product), upsellOf(product.id)]);
  const wilayas = wilayaOptions(locale, new Set(Object.keys(fees).map(Number)));
  const pixelProduct = { id: product.id, name: product.name, price: product.price };

  return (
    <main className="min-h-svh bg-muted/40 px-4 py-6 sm:py-10">
      <Pixels fb={settings?.fbPixelId ?? ""} tiktok={settings?.tiktokPixelId ?? ""} product={pixelProduct} />
      <div className="mx-auto w-full max-w-lg">
        <div className="mb-4 flex items-center justify-between gap-2">
          <p className="truncate font-semibold">{settings?.storeName}</p>
          <LanguageToggle />
        </div>
        <ProductView
          photos={product.photos}
          product={pixelProduct}
          choices={choices}
          offers={product.offers}
          upsell={upsell}
          wilayas={wilayas}
          fees={fees}
          // Only a yes/no reaches the browser, never the token.
          purchaseOnConfirm={!!settings?.fbPixelId && !!settings.metaCapiToken}
          soldOut={choices.every((c) => c.left === 0) ? t.publicOrder.soldOut : null}
          header={
          <div className="border-b p-5">
            <h1 className="text-xl font-semibold">{product.name}</h1>
            {product.description && <p className="mt-1 text-[15px] whitespace-pre-line text-muted-foreground">{product.description}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <span className="text-2xl font-bold tabular-nums">{formatDZD(product.price, locale)}</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--pill-positive-bg)] px-2.5 py-1 text-xs font-medium text-[var(--pill-positive-ink)]">
                <Banknote className="size-3.5" />
                {t.publicOrder.payOnDelivery}
              </span>
            </div>
          </div>
          }
        />
      </div>
    </main>
  );
}
