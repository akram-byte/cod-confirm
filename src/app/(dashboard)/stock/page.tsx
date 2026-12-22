import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { dailySales, shown, stockLevels } from "@/lib/stock";
import { getDictionary } from "@/i18n/server";
import { StockList, type StockRow } from "./stock-list";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.nav.stock };
}

export default async function StockPage() {
  await requireOwner();
  const [all, levels] = await Promise.all([
    db.product.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        cost: true,
        active: true,
        trackStock: true,
        lowStockAt: true,
        createdAt: true,
        photos: { orderBy: { position: "asc" }, take: 1, select: { id: true } },
      },
    }),
    stockLevels(),
  ]);
  // Products no longer sold stay while pieces are left.
  const products = all.filter((p) => p.active || (p.trackStock && (levels.get(p.id) ?? []).some((l) => l.shelf > 0)));
  const sales = await dailySales(products);

  const rows = products.map((p): StockRow => {
    const cells = (levels.get(p.id) ?? []).filter(shown);
    const sum = (k: "shelf" | "reserved" | "road") => cells.reduce((n, c) => n + c[k], 0);
    const left = cells.reduce((n, c) => n + (c.active ? Math.max(0, c.left) : 0), 0);
    const perDay = sales.get(p.id) ?? 0;
    const low = p.trackStock && p.active ? cells.filter((c) => c.active && (c.ever || left === 0 || c.left < 0) && c.left <= p.lowStockAt) : [];
    return {
      id: p.id,
      name: p.name,
      cost: p.cost,
      active: p.active,
      tracked: p.trackStock,
      photo: p.photos[0]?.id ?? null,
      cells,
      shelf: sum("shelf"),
      reserved: sum("reserved"),
      road: sum("road"),
      left,
      low: low.map((c) => ({ id: c.id, size: c.size, color: c.color, left: c.left })),
      days: perDay > 0 && left > 0 ? Math.floor(left / perDay) : null,
    };
  });
  // What needs the seller first: running out (soonest first), then the rest, then what was never counted.
  const rank = (r: StockRow) => (!r.tracked ? 2 : r.low.length > 0 ? 0 : 1);
  rows.sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? (a.days ?? (a.left > 0 ? 999 : -1)) - (b.days ?? (b.left > 0 ? 999 : -1)) : 0));

  return <StockList rows={rows} />;
}
