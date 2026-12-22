import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { dailySales, shown, stockLevels } from "@/lib/stock";
import { variantText } from "@/lib/variants";
import { getDictionary, getLocale } from "@/i18n/server";
import { fill } from "@/i18n/config";
import { BackLink } from "@/components/back-link";
import { ProductPhoto } from "@/components/product-photo";
import { cn } from "@/lib/utils";
import { StockDetail } from "./stock-detail";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.nav.stock };
}

const MOVES = 60;
const PLAN_DAYS = 30;

export default async function StockProductPage({ params }: PageProps<"/stock/[id]">) {
  await requireOwner();
  const { id } = await params;
  const [t, locale, p, levels, moves] = await Promise.all([
    getDictionary(),
    getLocale(),
    db.product.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        cost: true,
        trackStock: true,
        lowStockAt: true,
        stopWhenOut: true,
        createdAt: true,
        photos: { orderBy: { position: "asc" }, take: 1, select: { id: true } },
      },
    }),
    stockLevels([id]),
    db.stockMove.findMany({
      where: { variant: { productId: id } },
      orderBy: { createdAt: "desc" },
      take: MOVES,
      include: { variant: { select: { size: true, color: true } }, order: { select: { id: true, number: true } } },
    }),
  ]);
  if (!p) notFound();
  const s = t.stock;
  const cells = (levels.get(id) ?? []).filter(shown);
  const perDay = (await dailySales([p])).get(id) ?? 0;
  const left = cells.reduce((n, c) => n + (c.active ? Math.max(0, c.left) : 0), 0);
  const order = Math.ceil(perDay * PLAN_DAYS - left);
  const pace =
    perDay === 0
      ? s.noSales
      : perDay >= 1
        ? fill(s.paceDay, { count: Math.round(perDay) })
        : fill(s.paceWeek, { count: Math.max(1, Math.round(perDay * 7)) });

  return (
    <div className="mx-auto max-w-3xl">
      <BackLink href="/stock" label={s.title} />
      <div className="mb-5 flex items-center gap-3">
        <ProductPhoto id={p.photos[0]?.id} />
        <div className="min-w-0">
          <h1 className="text-2xl leading-8 font-semibold tracking-tight">
            <bdi>{p.name}</bdi>
          </h1>
          <Link href={`/products/${p.id}`} className="text-[15px] text-primary underline-offset-4 hover:underline">
            {s.editProduct}
          </Link>
        </div>
      </div>

      <StockDetail
        product={{ id: p.id, name: p.name, cost: p.cost, tracked: p.trackStock, cells }}
        lowStockAt={p.lowStockAt}
        stopWhenOut={p.stopWhenOut}
        advice={p.trackStock ? [pace, perDay > 0 && order > 0 ? fill(s.toOrder, { days: PLAN_DAYS, count: order }) : ""].filter(Boolean).join(" ") : ""}
      />

      {moves.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 text-base font-semibold">{s.history}</h2>
          <ul className="rounded-lg border bg-card text-[15px]">
            {moves.map((m) => (
              <li key={m.id} className="flex items-baseline gap-3 border-b px-4 py-2.5 last:border-b-0">
                <span className={cn("w-12 shrink-0 font-semibold tabular-nums", m.delta > 0 ? "text-positive" : "text-foreground")} dir="ltr">
                  {m.delta > 0 ? "+" : "−"}
                  {Math.abs(m.delta)}
                </span>
                <span className="min-w-0 flex-1">
                  <span>{s.reasons[m.reason]}</span>
                  {m.order && (
                    <>
                      {" "}
                      <Link href={`/orders/${m.order.id}`} className="text-primary tabular-nums hover:underline">
                        <bdi>#{m.order.number}</bdi>
                      </Link>
                    </>
                  )}
                  {variantText(m.variant) && (
                    <span className="text-muted-foreground">
                      {" "}
                      <bdi className="inline-block">({variantText(m.variant)})</bdi>
                    </span>
                  )}
                  {m.note && (
                    <span className="block text-sm text-muted-foreground">
                      <bdi>{m.note}</bdi>
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-end text-sm text-muted-foreground tabular-nums">
                  <span className="block">{formatDateTime(m.createdAt, locale)}</span>
                  <span className="block">{fill(s.after, { count: m.stockAfter })}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
