import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth";
import { getDictionary } from "@/i18n/server";
import { BackLink } from "@/components/back-link";
import { ProductEditor } from "../product-editor";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.products.addTitle };
}

export default async function NewProductPage() {
  await requireOwner();
  const t = await getDictionary();
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href="/products" label={t.products.title} />
      <h1 className="mb-5 text-2xl font-semibold tracking-tight">{t.products.addTitle}</h1>
      <ProductEditor product={null} />
    </div>
  );
}
