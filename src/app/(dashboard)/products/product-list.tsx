"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Copy, Ellipsis, ExternalLink, Eye, EyeOff, Package, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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
import { EmptyState } from "@/components/empty-state";
import { PageIntro } from "@/components/page-intro";
import { ProductPhoto } from "@/components/product-photo";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { formatDZD } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { Offer } from "@/lib/variants";
import { deleteProduct, setProductActive } from "./actions";

export type ProductRow = {
  id: string;
  name: string;
  slug: string;
  price: number;
  cost: number;
  active: boolean;
  photo: string | null;
  sizes: string[];
  colors: string[];
  offers: Offer[];
  hasOrders: boolean;
  /** Pieces to sell, or null when the stock is not followed. */
  left: number | null;
};

export function ProductList({ products, baseUrl }: { products: ProductRow[]; baseUrl: string }) {
  const { t, locale } = useI18n();
  const [deleting, setDeleting] = useState<ProductRow | null>(null);
  const [pending, startTransition] = useTransition();
  const p = t.products;

  async function copy(slug: string) {
    try {
      await navigator.clipboard.writeText(`${baseUrl}/order/${slug}`);
      toast.success(t.common.copied);
    } catch {
      toast.error(t.common.error);
    }
  }

  const add = (
    <Link href="/products/new" className={cn(buttonVariants(), "h-11 px-4 text-[15px] max-md:w-full md:h-10")}>
      <Plus className="size-4" />
      {p.add}
    </Link>
  );

  return (
    <div>
      <PageIntro title={p.title} description={p.description}>
        {products.length > 0 && add}
      </PageIntro>
      {products.length === 0 ? (
        <EmptyState icon={Package} title={p.emptyTitle} description={p.empty}>
          {add}
        </EmptyState>
      ) : (
        <ul className="rounded-lg border bg-card">
          {products.map((it) => (
            <li key={it.id} className="flex items-center gap-2 border-b py-2 pe-1.5 last:border-b-0 sm:gap-3 sm:pe-3">
              <Link href={`/products/${it.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-md ps-3 outline-none focus-visible:ring-2 focus-visible:ring-ring sm:ps-4">
                <ProductPhoto id={it.photo} className={cn("max-md:size-11", !it.active && "opacity-50")} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <bdi className={cn("truncate text-base font-semibold", !it.active && "text-muted-foreground")}>{it.name}</bdi>
                    {!it.active && <span className="shrink-0 rounded bg-muted px-1.5 text-[13px] leading-5 text-muted-foreground">{p.inactive}</span>}
                  </span>
                  <span className="mt-0.5 flex flex-wrap gap-x-4 text-[15px] text-muted-foreground">
                    <span className="font-medium text-foreground tabular-nums">{formatDZD(it.price, locale)}</span>
                    <span className="tabular-nums max-md:hidden">{fill(p.marginText, { amount: formatDZD(it.price - it.cost, locale) })}</span>
                    {it.sizes.length > 0 && <span className="max-md:hidden">{fill(p.sizesCount, { count: it.sizes.length })}</span>}
                    {it.colors.length > 0 && <span className="max-md:hidden">{fill(p.colorsCount, { count: it.colors.length })}</span>}
                    {it.offers.length > 0 && (
                      <span className="tabular-nums max-md:hidden">{fill(p.offerText, { count: it.offers[0].quantity, total: formatDZD(it.offers[0].total, locale) })}</span>
                    )}
                    {it.left !== null && (
                      <span className={cn("tabular-nums", it.left === 0 && "text-negative")}>{it.left === 0 ? t.stock.soldOut : fill(t.stock.leftCount, { count: it.left })}</span>
                    )}
                  </span>
                </span>
              </Link>
              <Button variant="outline" className="h-10 text-[15px] max-sm:w-10 sm:px-3" onClick={() => copy(it.slug)} aria-label={p.copyLink}>
                <Copy className="size-4" />
                <span className="max-sm:hidden">{p.copyLink}</span>
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="size-10" aria-label={fill(p.moreFor, { name: it.name })} disabled={pending} />}>
                  <Ellipsis />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuItem className="h-10 text-[15px]" render={<a href={`/order/${it.slug}`} target="_blank" rel="noreferrer" />}>
                    <ExternalLink className="size-4" />
                    {p.openPage}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="h-10 text-[15px]"
                    onClick={() =>
                      startTransition(async () => {
                        const res = await setProductActive(it.id, !it.active).catch(() => ({ ok: false }));
                        if (!res.ok) toast.error(t.common.error);
                      })
                    }
                  >
                    {it.active ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    {it.active ? p.stopSelling : p.sellAgain}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    className="h-10 text-[15px]"
                    onClick={() => (it.hasOrders ? toast.info(p.cantDelete) : setDeleting(it))}
                  >
                    <Trash2 className="size-4" />
                    {t.common.delete}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
      )}

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{p.deleteTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              <bdi>{deleting?.name}</bdi>. {p.deleteText}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const it = deleting!;
                setDeleting(null);
                startTransition(async () => {
                  const res = await deleteProduct(it.id).catch(() => ({ ok: false, error: "unknown" as const }));
                  if (res.ok) toast.success(p.deleted);
                  else toast.error(res.error === "hasOrders" ? p.cantDelete : t.common.error);
                });
              }}
            >
              {t.common.delete}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
