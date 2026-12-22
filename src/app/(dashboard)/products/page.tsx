import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth";
import { baseUrl } from "@/lib/base-url";
import { db } from "@/lib/db";
import { stockLevels } from "@/lib/stock";
import { colorsOf, sizesOf } from "@/lib/variants";
import { getDictionary } from "@/i18n/server";
import { ProductList } from "./product-list";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.nav.products };
}

export default async function ProductsPage() {
  await requireOwner();
  const [base, levels, products] = await Promise.all([
    baseUrl(),
    stockLevels(),
    db.product.findMany({
      orderBy: [{ active: "desc" }, { createdAt: "desc" }],
      include: {
        _count: { select: { items: true } },
        variants: { where: { active: true }, orderBy: { position: "asc" } },
        offers: { orderBy: { quantity: "asc" }, select: { quantity: true, total: true } },
        photos: { orderBy: { position: "asc" }, take: 1, select: { id: true } },
      },
    }),
  ]);
  return (
    <ProductList
      baseUrl={base}
      products={products.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        price: p.price,
        cost: p.cost,
        active: p.active,
        photo: p.photos[0]?.id ?? null,
        sizes: sizesOf(p.variants),
        colors: colorsOf(p.variants),
        offers: p.offers,
        hasOrders: p._count.items > 0,
        left: p.trackStock ? (levels.get(p.id) ?? []).filter((l) => l.active).reduce((n, l) => n + Math.max(0, l.left), 0) : null,
      }))}
    />
  );
}
