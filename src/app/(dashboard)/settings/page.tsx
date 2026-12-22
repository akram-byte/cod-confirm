import type { Metadata } from "next";
import { headers } from "next/headers";
import { PageIntro } from "@/components/page-intro";
import { Segmented } from "@/components/segmented";
import { InstallSection } from "./install-section";
import { db } from "@/lib/db";
import { getDictionary, getLocale } from "@/i18n/server";
import { formatDZD } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import { WhatsappSection } from "./whatsapp-section";
import { AutoReplySection } from "./auto-reply-section";
import { PixelsSection } from "./pixels-section";
import { MetaCapiSection } from "./meta-capi-section";
import { TelegramSection } from "./telegram-section";
import { telegramEnabled } from "@/lib/telegram";
import { getCourier } from "@/lib/courier";
import { CourierPicker } from "./courier-picker";
import { OnlineStoresSection } from "./online-stores-section";
import { envCourierName, envFromWilaya, existingKeys, savedCourier } from "@/lib/courier/config";
import { COURIER_CHOICES, COURIER_FIELDS, type CourierChoice } from "@/lib/courier/fields";
import { CallerSection, DeliveryFeesSection, PasswordSection, StoreNameSection } from "./store-sections";
import { WILAYAS, wilayaLabel } from "@/lib/algeria";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.pages.settings.title };
}

const TABS = ["store", "delivery", "messages", "ads", "account"] as const;
type Tab = (typeof TABS)[number];

// One long page became five short ones: ?tab=… (the shop first).
export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const asked = (await searchParams).tab;
  const tab: Tab = TABS.find((k) => k === asked) ?? "store";
  const [t, locale, h, settings, products, fees] = await Promise.all([
    getDictionary(),
    getLocale(),
    headers(),
    db.settings.findUnique({ where: { id: 1 }, select: { storeName: true, whatsappTemplate: true, fbPixelId: true, tiktokPixelId: true, metaCapiToken: true, metaTestCode: true, telegramChatId: true, telegramDaily: true, callerPasswordHash: true, shopifySecret: true, wooSecret: true, shopifyLastAt: true, wooLastAt: true } }),
    db.product.findMany({ orderBy: [{ active: "desc" }, { createdAt: "asc" }], select: { name: true, slug: true, price: true, active: true } }),
    db.deliveryFee.findMany(),
  ]);
  const feeMap = new Map(fees.map((f) => [f.wilayaCode, f]));
  // Courier picker: secrets are never sent to the browser, only whether one is saved.
  const [saved, activeCourier, onRoad] = await Promise.all([
    savedCourier(),
    getCourier(),
    db.order.groupBy({ by: ["courier"], where: { status: "SHIPPED", courier: { not: null } }, _count: { _all: true } }),
  ]);
  const envName = envCourierName();
  const courierChoice: CourierChoice = (saved.courier || envName || "none") as CourierChoice;
  const courierFieldStates = Object.fromEntries(
    COURIER_CHOICES.map((name) => {
      const keys = existingKeys(saved, name);
      return [name, Object.fromEntries(COURIER_FIELDS[name].map((f) => [f.id, f.secret ? { saved: !!keys[f.id] } : { value: keys[f.id] ?? "" }]))];
    }),
  );
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");

  return (
    <>
      <PageIntro title={t.pages.settings.title} description={t.pages.settings.description} />
      <Segmented
        className="mb-6"
        label={t.pages.settings.title}
        value={tab}
        items={TABS.map((k) => ({ key: k, label: t.settingsTabs[k], href: `/settings?tab=${k}` }))}
      />
      <div className="space-y-6">
        {tab === "store" && <StoreNameSection name={settings?.storeName ?? ""} />}
        {tab === "messages" && (
          <>
            <AutoReplySection
              store={settings?.storeName ?? ""}
              baseUrl={`${proto}://${host}`}
              products={products.filter((p) => p.active).map((p) => ({ name: p.name, slug: p.slug }))}
            />
            <WhatsappSection
              template={settings?.whatsappTemplate ?? ""}
              sample={{
                name: locale === "ar" ? "محمد بن علي" : "Mohamed Benali",
                store: settings?.storeName ?? "",
                order: "#1024",
                product: products[0]?.name ?? "—",
                total: formatDZD(products[0] ? products[0].price + 400 : 0, locale),
                wilaya: locale === "ar" ? "16 - الجزائر" : "16 - Alger",
                track: `${proto}://${host}/track/…`,
              }}
            />
            <TelegramSection enabled={telegramEnabled()} connected={!!settings?.telegramChatId} daily={settings?.telegramDaily ?? true} />
          </>
        )}
        {tab === "delivery" && (
          <>
            <CourierPicker
              current={courierChoice}
              fromEnv={saved.courier === "" && envName !== null}
              fromWilaya={saved.courier === "" ? envFromWilaya() : saved.fromWilaya}
              wilayas={WILAYAS.map((w) => ({ code: w.code, label: wilayaLabel(w, locale) }))}
              fields={courierFieldStates}
              onRoad={Object.fromEntries(onRoad.map((r) => [r.courier!, r._count._all]))}
              activeLabel={activeCourier?.label ?? null}
            />
            <DeliveryFeesSection
              rows={WILAYAS.map((w) => {
                const f = feeMap.get(w.code);
                return {
                  wilayaCode: w.code,
                  label: wilayaLabel(w, locale),
                  homeFee: f?.homeFee ?? 0,
                  deskFee: f?.deskFee ?? 0,
                  active: f?.active ?? false,
                };
              })}
            />
          </>
        )}
        {tab === "ads" && (
          <>
            {/* Only "connected" goes to the browser, never the secrets. */}
            <OnlineStoresSection
              base={`${proto}://${host}`}
              shopify={{ on: !!settings?.shopifySecret, lastAt: settings?.shopifyLastAt ? formatDateTime(settings.shopifyLastAt, locale) : null }}
              woo={{ on: !!settings?.wooSecret, lastAt: settings?.wooLastAt ? formatDateTime(settings.wooLastAt, locale) : null }}
            />
            <PixelsSection fb={settings?.fbPixelId ?? ""} tiktok={settings?.tiktokPixelId ?? ""} />
            {/* Only "on / off" goes to the browser, never the token. */}
            <MetaCapiSection on={!!settings?.metaCapiToken} testCode={settings?.metaTestCode ?? ""} hasPixel={!!settings?.fbPixelId} />
          </>
        )}
        {tab === "account" && (
          <>
            <PasswordSection />
            <CallerSection enabled={!!settings?.callerPasswordHash} />
            <InstallSection />
          </>
        )}
      </div>
    </>
  );
}
