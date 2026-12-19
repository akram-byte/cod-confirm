import type { Metadata } from "next";
import { Truck } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageIntro } from "@/components/page-intro";
import { db } from "@/lib/db";
import { DELIVERY_TABS, type DeliveryTab } from "@/lib/delivery";
import { risksFor } from "@/lib/customers";
import { formatAgo, formatDateTime } from "@/lib/format";
import { getCourier, syncInBackgroundIfStale } from "@/lib/courier";
import { getWilaya, wilayaLabel } from "@/lib/algeria";
import { Segmented } from "@/components/segmented";
import { getDictionary, getLocale } from "@/i18n/server";
import { ar } from "@/i18n/ar";
import { fr } from "@/i18n/fr";
import type { Locale } from "@/i18n/config";
import { whatsappUrl } from "@/lib/confirmation";
import { baseUrl } from "@/lib/base-url";
import { trackPath } from "@/lib/tracking";
import { formatDZD } from "@/lib/money";
import { DeliveryTable } from "./delivery-table";

const LIMIT = 500;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.pages.delivery.title };
}

const DATE_FIELD = {
  CONFIRMED: "confirmedAt",
  SHIPPED: "shippedAt",
  DELIVERED: "deliveredAt",
  RETURNED: "returnedAt",
} as const;

export default async function DeliveryPage({ searchParams }: PageProps<"/delivery">) {
  const sp = await searchParams;
  const tab: DeliveryTab = (DELIVERY_TABS as readonly string[]).includes(String(sp.tab)) ? (sp.tab as DeliveryTab) : "CONFIRMED";
  const field = DATE_FIELD[tab];

  const courier = await getCourier();
  const [t, locale, counts, orders, settings] = await Promise.all([
    getDictionary(),
    getLocale(),
    db.order.groupBy({ by: ["status"], where: { status: { in: [...DELIVERY_TABS] } }, _count: { _all: true } }),
    db.order.findMany({
      where: { status: tab },
      // To ship: oldest first. Others: most recent first.
      orderBy: { [field]: tab === "CONFIRMED" ? "asc" : "desc" },
      take: LIMIT,
      include: { items: { select: { productName: true, quantity: true } } },
    }),
    db.settings.findUnique({ where: { id: 1 }, select: { courierSyncedAt: true, storeName: true, whatsappTemplate: true } }),
  ]);

  const syncedAt = courier ? (settings?.courierSyncedAt ?? null) : null;
  if (courier) syncInBackgroundIfStale(syncedAt);
  // Delivery-day reminder goes to the customer: same language as the seller's WhatsApp template.
  const msgLocale: Locale = /[؀-ۿ]/.test(settings?.whatsappTemplate ?? "") || !settings?.whatsappTemplate ? "ar" : "fr";
  const remindTemplate = (msgLocale === "ar" ? ar : fr).delivery.remindWhatsapp;
  const base = await baseUrl();
  const countOf = (s: DeliveryTab) => counts.find((c) => c.status === s)?._count._all ?? 0;
  const risks = await risksFor(orders.map((o) => o.customerId));

  const rows = orders.map((o) => {
    const w = getWilaya(o.wilayaCode);
    const at = o[field];
    return {
      id: o.id,
      number: o.number,
      customerName: o.customerName,
      phone: o.phone,
      wilaya: w ? wilayaLabel(w, locale) : String(o.wilayaCode),
      deliveryType: o.deliveryType,
      products: o.items.map((i) => (i.quantity > 1 ? `${i.productName} ×${i.quantity}` : i.productName)).join("، "),
      total: o.total,
      returnCost: o.returnCost,
      tracking: o.trackingNumber ?? "",
      wilayaCode: o.wilayaCode,
      viaCourier: !!o.courier,
      courierStatus: o.courierStatus ?? "",
      labelUrl: o.labelUrl ?? "",
      stopDeskName: o.stopDeskName ?? "",
      date: at ? formatDateTime(at, locale) : "",
      risk: risks.get(o.customerId),
      remindHref:
        tab === "SHIPPED"
          ? whatsappUrl(o.phone, remindTemplate, {
              name: o.customerName,
              store: settings?.storeName ?? "",
              order: `#${o.number}`,
              product: o.items.map((i) => i.productName).join("، "),
              total: formatDZD(o.total, msgLocale),
              wilaya: w ? wilayaLabel(w, msgLocale) : String(o.wilayaCode),
              track: base + trackPath(o.trackToken),
            })
          : "",
    };
  });

  return (
    <>
      <PageIntro title={t.pages.delivery.title} description={t.pages.delivery.description} />

      <Segmented
        full
        className="mb-4"
        label={t.pages.delivery.title}
        value={tab}
        items={DELIVERY_TABS.map((s) => ({ key: s, label: t.delivery.tabs[s], count: countOf(s), href: `/delivery?tab=${s}` }))}
      />

      {rows.length === 0 ? (
        <EmptyState icon={Truck} title={t.delivery.emptyTitle} description={t.delivery.emptyText} />
      ) : (
        <DeliveryTable
          key={tab}
          tab={tab}
          rows={rows}
          total={countOf(tab)}
          courier={courier && { label: courier.label, syncedAgo: syncedAt ? formatAgo(syncedAt, locale) : null }}
        />
      )}
    </>
  );
}
