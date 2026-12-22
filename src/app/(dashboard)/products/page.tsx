import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth";
import { baseUrl } from "@/lib/base-url";
import { db } from "@/lib/db";
import { getDictionary } from "@/i18n/server";
import { ProductsSection } from "../settings/products-section";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.nav.products };
}

export default async function ProductsPage() {
  await requireOwner();
  const [base, products] = await Promise.all([
    baseUrl(),
    db.product.findMany({ orderBy: [{ active: "desc" }, { createdAt: "asc" }], include: { _count: { select: { items: true } } } }),
  ]);
  return <ProductsSection baseUrl={base} products={products.map(({ _count, ...p }) => ({ ...p, orderCount: _count.items }))} />;
}
