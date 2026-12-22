import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { ArrowRight, ChevronLeft } from "lucide-react";
import { PageIntro } from "@/components/page-intro";
import { InstallSection } from "./install-section";
import { db } from "@/lib/db";
import { getDictionary, getLocale } from "@/i18n/server";
import { cn } from "@/lib/utils";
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

const GROUPS = [
  { key: "store", items: ["name"] },
  { key: "delivery", items: ["courier", "fees"] },
  { key: "messages", items: ["autoReply", "whatsapp", "telegram"] },
  { key: "ads", items: ["stores", "pixels", "capi"] },
  { key: "account", items: ["password", "caller", "install"] },
] as const;
const ITEMS = GROUPS.flatMap((g) => [...g.items]);

// One subject at a time: ?s=… A computer keeps the list beside it; a phone opens the list first,
// then the subject, like the phone's own settings.
export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const sp = await searchParams;
  // Old links said ?tab=…: they open the first subject of that group.
  const asked = ITEMS.find((k) => k === sp.s) ?? GROUPS.find((g) => g.key === sp.tab)?.items[0];
  const open = asked ?? "name";
  const [t, locale, h, settings, products, fees] = await Promise.all([
    getDictionary(),
    getLocale(),
    headers(),
    db.settings.findUnique({
      where: { id: 1 },
      select: {
        storeName: true,
        whatsappTemplate: true,
        fbPixelId: true,
        tiktokPixelId: true,
        metaCapiToken: true,
        metaTestCode: true,
        telegramChatId: true,
        telegramDaily: true,
        callerPasswordHash: true,
        shopifySecret: true,
        wooSecret: true,
        shopifyLastAt: true,
        wooLastAt: true,
      },
    }),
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
    <div>
      <PageIntro title={t.pages.settings.title} />
      <div className="md:grid md:grid-cols-[13rem_minmax(0,1fr)] md:items-start md:gap-8">
        <nav aria-label={t.pages.settings.title} className={cn(asked && "max-md:hidden")}>
          {GROUPS.map((g) => (
            <section key={g.key} className="mb-3">
              <h2 className="mb-1 px-3 text-[13px] text-muted-foreground">{t.settingsTabs[g.key]}</h2>
              <ul className="max-md:divide-y max-md:rounded-lg max-md:border max-md:bg-card">
                {g.items.map((k) => (
                  <li key={k}>
                    <Link
                      href={`/settings?s=${k}`}
                      aria-current={k === open ? "page" : undefined}
                      className={cn(
                        "flex h-11 items-center justify-between gap-2 rounded-lg px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-9 md:text-[15px]",
                        k === open ? "md:bg-hue-soft md:font-semibold md:text-hue-ink" : "md:text-muted-foreground md:hover:bg-muted md:hover:text-foreground",
                      )}
                    >
                      <span className="truncate">{t.settingsMenu[k]}</span>
                      <ChevronLeft className="size-5 shrink-0 text-muted-foreground ltr:rotate-180 md:hidden" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
        <div className={cn("md:max-w-3xl", !asked && "max-md:hidden")}>
          <Link href="/settings" className="mb-1 inline-flex h-10 items-center gap-1.5 text-[15px] text-muted-foreground md:hidden">
            <ArrowRight className="size-5 ltr:rotate-180" />
            {t.settingsMenu[open]}
          </Link>
          {open === "name" && <StoreNameSection name={settings?.storeName ?? ""} />}
          {open === "courier" && (
            <CourierPicker
              current={courierChoice}
              fromEnv={saved.courier === "" && envName !== null}
              fromWilaya={saved.courier === "" ? envFromWilaya() : saved.fromWilaya}
              wilayas={WILAYAS.map((w) => ({ code: w.code, label: wilayaLabel(w, locale) }))}
              fields={courierFieldStates}
              onRoad={Object.fromEntries(onRoad.map((r) => [r.courier!, r._count._all]))}
              activeLabel={activeCourier?.label ?? null}
            />
          )}
          {open === "fees" && (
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
          )}
          {open === "autoReply" && (
            <AutoReplySection
              store={settings?.storeName ?? ""}
              baseUrl={`${proto}://${host}`}
              products={products.filter((p) => p.active).map((p) => ({ name: p.name, slug: p.slug }))}
            />
          )}
          {open === "whatsapp" && (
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
          )}
          {open === "telegram" && <TelegramSection enabled={telegramEnabled()} connected={!!settings?.telegramChatId} daily={settings?.telegramDaily ?? true} />}
          {/* Only "connected" goes to the browser, never the secrets. */}
          {open === "stores" && (
            <OnlineStoresSection
              base={`${proto}://${host}`}
              shopify={{ on: !!settings?.shopifySecret, lastAt: settings?.shopifyLastAt ? formatDateTime(settings.shopifyLastAt, locale) : null }}
              woo={{ on: !!settings?.wooSecret, lastAt: settings?.wooLastAt ? formatDateTime(settings.wooLastAt, locale) : null }}
            />
          )}
          {open === "pixels" && <PixelsSection fb={settings?.fbPixelId ?? ""} tiktok={settings?.tiktokPixelId ?? ""} />}
          {/* Only "on / off" goes to the browser, never the token. */}
          {open === "capi" && <MetaCapiSection on={!!settings?.metaCapiToken} testCode={settings?.metaTestCode ?? ""} hasPixel={!!settings?.fbPixelId} />}
          {open === "password" && <PasswordSection />}
          {open === "caller" && <CallerSection enabled={!!settings?.callerPasswordHash} />}
          {open === "install" && <InstallSection />}
        </div>
      </div>
    </div>
  );
}
