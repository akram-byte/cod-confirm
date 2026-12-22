import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { colorsOf, sizesOf } from "@/lib/variants";
import { getDictionary } from "@/i18n/server";
import { BackLink } from "@/components/back-link";
import { ProductEditor } from "../product-editor";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.products.editTitle };
}

export default async function EditProductPage({ params }: PageProps<"/products/[id]">) {
  await requireOwner();
  const { id } = await params;
  const [t, p] = await Promise.all([
    getDictionary(),
    db.product.findUnique({
      where: { id },
      include: {
        variants: { where: { active: true }, orderBy: { position: "asc" } },
        offers: { orderBy: { quantity: "asc" }, select: { quantity: true, total: true } },
        photos: { orderBy: { position: "asc" }, select: { id: true, color: true } },
      },
    }),
  ]);
  if (!p) notFound();
  return (
    <div className="mx-auto w-full max-w-5xl">
      <BackLink href="/products" label={t.products.title} />
      <h1 className="mb-3 truncate text-[22px] leading-7 font-semibold tracking-tight">
        <bdi>{p.name}</bdi>
      </h1>
      <ProductEditor
        product={{
          id: p.id,
          name: p.name,
          slug: p.slug,
          description: p.description ?? "",
          price: p.price,
          cost: p.cost,
          active: p.active,
          sizes: sizesOf(p.variants),
          colors: colorsOf(p.variants),
          offers: p.offers,
          photos: p.photos,
        }}
      />
    </div>
  );
}
