import type { Metadata } from "next";
import { getDictionary, getLocale } from "@/i18n/server";
import { BackLink } from "@/components/back-link";
import { requireOwner } from "@/lib/auth";
import { WILAYAS, wilayaLabel } from "@/lib/algeria";
import { db } from "@/lib/db";
import { ImportWizard } from "./import-wizard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.orders.import.title };
}

export default async function ImportOrdersPage() {
  await requireOwner();
  const [t, locale, products] = await Promise.all([
    getDictionary(),
    getLocale(),
    db.product.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], select: { id: true, name: true } }),
  ]);
  return (
    <div className="mx-auto w-full max-w-5xl">
      <BackLink href="/orders" label={t.nav.allOrders} />
      <h1 className="text-[22px] leading-7 font-semibold tracking-tight">{t.orders.import.title}</h1>
      <p className="mb-4 text-sm text-muted-foreground">{t.orders.import.intro}</p>
      <ImportWizard products={products} wilayas={WILAYAS.map((w) => ({ code: w.code, label: wilayaLabel(w, locale) }))} />
    </div>
  );
}
