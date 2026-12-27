import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { getDictionary } from "@/i18n/server";
import { BackLink } from "@/components/back-link";
import { ProductEditor } from "../product-editor";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.products.addTitle };
}

export default async function NewProductPage() {
  await requireOwner();
  const [t, others] = await Promise.all([
    getDictionary(),
    db.product.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, price: true, cost: true, active: true } }),
  ]);
  return (
    <div className="mx-auto w-full max-w-5xl">
      <BackLink href="/products" label={t.products.title} />
      <h1 className="mb-3 truncate text-[22px] leading-7 font-semibold tracking-tight">{t.products.addTitle}</h1>
      <ProductEditor product={null} others={others} />
    </div>
  );
}
