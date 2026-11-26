import type { Metadata } from "next";
import Link from "next/link";
import { Check, ChevronDown, MessageCircle, ShieldCheck } from "lucide-react";
import { Wordmark } from "@/components/brand-mark";
import { StatusBadge } from "@/components/status-badge";
import { LanguageToggle } from "@/components/language-toggle";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { getDictionary, getLocale } from "@/i18n/server";
import { fill } from "@/i18n/config";
import { formatDZD } from "@/lib/money";
import { normalizePhone, toInternational } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { FlaggedOrders, Frag, MONTH, PROFIT, PhoneScreen, QueueScreen, TelegramAlert, type FragProps } from "./fragments";
import { SavingsCalculator } from "./savings-calculator";
import { EXAMPLE_AD_COST, EXAMPLE_RETURN_FEE, MONTHLY_PRICE, SETUP_PRICE } from "./offer";
import "./landing.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: { absolute: t.landing.metaTitle }, description: t.landing.metaDescription };
}

/** wa.me link to CONTACT_WHATSAPP (any Algerian format) with the greeting filled in. */
function whatsappHref(text: string) {
  const raw = process.env.CONTACT_WHATSAPP?.trim() ?? "";
  const local = normalizePhone(raw);
  const number = local ? toInternational(local) : raw.replace(/\D/g, "");
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

const WRAP = "mx-auto w-full max-w-[1360px] px-4 sm:px-6 lg:px-10";
const H2 = "text-[clamp(30px,4vw,56px)] leading-[1.05] font-bold tracking-[-0.03em] text-balance";
const LEAD = "text-[17px] leading-relaxed md:text-lg";

function Contact({ href, label, className }: { href: string; label: string; className?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(buttonVariants({ size: "lg" }), "h-12 gap-2 px-5 text-base hover:-translate-y-px", className)}
    >
      <MessageCircle className="size-5" />
      {label}
    </a>
  );
}

const LEAKS = ["fake", "noAnswer", "risky", "failed"] as const;

export default async function LandingPage() {
  const t = await getDictionary();
  const locale = await getLocale();
  const L = t.landing;
  const p: FragProps = { t, locale };
  const wa = whatsappHref(L.whatsappText);
  const num = new Intl.NumberFormat(locale === "ar" ? "ar-DZ-u-nu-latn" : "fr-DZ", { maximumFractionDigits: 0 });
  const unit = locale === "ar" ? "د.ج" : "DA";
  const perReturn = EXAMPLE_RETURN_FEE + EXAMPLE_AD_COST;

  const ledger = [
    { label: t.stats.sales, v: MONTH.sales, sign: "" },
    { label: t.stats.productCost, v: MONTH.productCost, sign: "−" },
    { label: t.stats.deliveryFees, v: MONTH.deliveryFees, sign: "−" },
    { label: t.stats.returnCosts, v: MONTH.returnCosts, sign: "−" },
    { label: t.stats.adSpend, v: MONTH.adSpend, sign: "−" },
  ];

  return (
    <div className="min-h-svh overflow-x-clip bg-frame text-foreground">
      {/* ---------- Header ---------- */}
      <header className={cn(WRAP, "flex h-16 items-center justify-between gap-3")} id="top">
        <Link href="/landing" className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <Wordmark className="h-6 sm:h-7" title={t.app.name} />
        </Link>
        <nav aria-label={L.nav.label} className="hidden items-center gap-1 text-[15px] whitespace-nowrap xl:flex">
          {(
            [
              ["#leaks", L.nav.leaks],
              ["#calc", L.nav.calc],
              ["#price", L.nav.price],
              ["#faq", L.nav.faq],
            ] as const
          ).map(([href, label]) => (
            <a key={href} href={href} className="rounded-md px-3 py-2 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
              {label}
            </a>
          ))}
          <Link href="/login" className="rounded-md px-3 py-2 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
            {L.nav.login}
          </Link>
        </nav>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <LanguageToggle />
          <a href={wa} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ size: "lg" }), "ms-1 hidden sm:inline-flex")}>
            <MessageCircle />
            {L.nav.contact}
          </a>
        </div>
      </header>

      <main>
        {/* ---------- Hero: an order is not money until it is delivered ---------- */}
        <section className={cn(WRAP, "grid gap-10 pt-8 pb-24 md:pt-14 lg:grid-cols-12 lg:gap-x-10 lg:pb-36")}>
          <div className="lg:col-span-7 lg:pt-6">
            <h1 className="text-[8.2vw] leading-[1.04] font-bold tracking-[-0.035em] sm:text-[6.6vw] lg:text-[4.9vw] 2xl:text-[76px]">
              <span className="lp-line">
                <span>{L.hero.line1}</span>
              </span>
              <span className="lp-line">
                <span>
                  {L.hero.line2Before}{" "}
                  <StatusBadge
                    status="DELIVERED"
                    label={L.hero.line2Pill}
                    className="h-[0.92em] gap-[0.14em] px-[0.34em] align-[0.08em] text-[0.62em] font-bold tracking-[-0.02em] [&_svg]:size-[0.72em]"
                  />
                  {L.hero.line2After === "." ? "." : ` ${L.hero.line2After}`}
                </span>
              </span>
            </h1>
            <p className="lp-after mt-8 max-w-[36rem] text-lg leading-relaxed md:text-xl md:leading-relaxed">{L.hero.lead}</p>
            <div className="lp-after mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Contact href={wa} label={L.hero.cta} />
              <a href="#calc" className="rounded-md py-2 text-[15px] font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                {L.hero.secondary}
              </a>
            </div>
            <p className="lp-after mt-8 text-sm text-muted-foreground">{L.hero.facts}</p>
          </div>
          <Frag caption={L.hero.caption} className="lp-after-late lg:col-span-5">
            {/* Phone: the alert sits on top of the screen. Wider: it rests beside it, just over its edge. */}
            <div className="relative mx-auto flex max-w-[30rem] flex-col items-center sm:block">
              <TelegramAlert
                {...p}
                className="lp-float relative z-10 -mb-12 w-[16.5rem] shadow-lg sm:absolute sm:end-0 sm:top-28 sm:mb-0 lg:-end-4 xl:-end-12"
              />
              <div className="sm:ms-0 sm:w-fit">
                <PhoneScreen {...p} />
              </div>
            </div>
          </Frag>
        </section>

        {/* ---------- Where the money leaks, and what closes each leak ---------- */}
        <section id="leaks" aria-labelledby="leaks-title" className={cn(WRAP, "grid scroll-mt-4 gap-10 pb-24 lg:grid-cols-12 lg:gap-x-10 lg:pb-36")}>
          <div className="lg:col-span-4">
            <h2 id="leaks-title" className={cn(H2, "lp-reveal")}>
              {L.leaks.title}
            </h2>
            <p className={cn(LEAD, "lp-reveal2", "mt-6")}>{L.leaks.lead}</p>
            <Frag caption={L.leaks.title} className="lp-reveal3 mt-10 hidden lg:block">
              <FlaggedOrders {...p} />
            </Frag>
          </div>
          <ul className="grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:col-span-8">
            {LEAKS.map((k, i) => {
              const item = L.leaks.items[k];
              return (
                <li key={k} className={i % 2 ? "lp-reveal3" : "lp-reveal2"}>
                  <h3 className="text-[24px] leading-snug font-bold tracking-[-0.015em]">{item.title}</h3>
                  <p className="mt-2 text-[17px] leading-relaxed text-negative">{item.cost}</p>
                  <p className="mt-4 flex gap-3 text-[17px] leading-relaxed">
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-hue-soft text-data">
                      <Check className="size-4" strokeWidth={3} aria-hidden />
                    </span>
                    <span>{item.fix}</span>
                  </p>
                </li>
              );
            })}
          </ul>
        </section>

        {/* ---------- The live thing: the seller's own numbers ---------- */}
        <section id="calc" aria-labelledby="calc-title" className="scroll-mt-4 bg-hue-soft py-24 lg:py-36">
          <div className={WRAP}>
            <div className="grid gap-4 lg:grid-cols-12 lg:items-end">
              <h2 id="calc-title" className={cn(H2, "lp-reveal", "text-hue-ink lg:col-span-7")}>
                {L.calc.title}
              </h2>
              <p className={cn(LEAD, "lp-reveal2", "text-hue-ink lg:col-span-4 lg:col-start-9")}>{L.calc.lead}</p>
            </div>
            <div className="lp-reveal2 mt-12 lg:mt-16">
              <SavingsCalculator t={t} locale={locale} />
            </div>
          </div>
        </section>

        {/* ---------- One look at the app ---------- */}
        <section aria-labelledby="app-title" className={cn(WRAP, "grid gap-10 py-24 lg:grid-cols-12 lg:gap-x-10 lg:py-40")}>
          <div className="lg:col-span-4">
            <h2 id="app-title" className={cn(H2, "lp-reveal")}>
              {L.app.title}
            </h2>
            <p className={cn(LEAD, "lp-reveal2", "mt-6")}>{L.app.lead}</p>
            <ul className="lp-reveal3 mt-8 space-y-3 text-[16px]">
              {Object.values(L.app.points).map((pt) => (
                <li key={pt} className="flex gap-2.5">
                  <Check className="mt-1 size-4 shrink-0 text-data" strokeWidth={3} aria-hidden />
                  {pt}
                </li>
              ))}
            </ul>
          </div>
          <Frag caption={L.app.caption} className="lp-reveal2 lg:col-span-8">
            <QueueScreen {...p} />
          </Frag>
        </section>

        {/* ---------- Real profit ---------- */}
        <section aria-labelledby="profit-title" className="bg-card py-24 lg:py-36">
          <div className={cn(WRAP, "grid gap-10 lg:grid-cols-12 lg:gap-x-10")}>
            <div className="lg:col-span-5 lg:self-center">
              <h2 id="profit-title" className={cn(H2, "lp-reveal")}>
                {L.profit.title}
              </h2>
              <p className={cn(LEAD, "lp-reveal2", "mt-6")}>{L.profit.lead}</p>
            </div>
            <figure data-ui className="lp-reveal2 lg:col-span-6 lg:col-start-7">
              <figcaption className="mb-4 text-sm text-muted-foreground">
                {L.profit.period} · {unit}
              </figcaption>
              <dl className="space-y-1">
                {ledger.map((r) => (
                  <div key={r.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-4 py-1">
                    <dt className="text-[16px] text-muted-foreground">{r.label}</dt>
                    <dd dir="ltr" className="text-[clamp(26px,3.1vw,46px)] leading-none font-semibold tracking-[-0.02em] tabular-nums">
                      <span className="text-muted-foreground">{r.sign}</span>
                      {r.sign && " "}
                      {num.format(r.v)}
                    </dd>
                  </div>
                ))}
                <div className="!mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-4 rounded-xl bg-hue-soft px-4 py-4 text-hue-ink sm:-mx-4">
                  <dt className="text-[17px] font-semibold">{t.stats.profit}</dt>
                  <dd dir="ltr" className="text-[clamp(34px,4.2vw,64px)] leading-none font-bold tracking-[-0.03em] tabular-nums">
                    {num.format(PROFIT)}
                  </dd>
                </div>
              </dl>
            </figure>
          </div>
        </section>

        {/* ---------- Three steps; the bars climb the status ladder ---------- */}
        <section aria-labelledby="start-title" className={cn(WRAP, "pt-24 lg:pt-36")}>
          <h2 id="start-title" className={cn(H2, "lp-reveal")}>
            {L.start.title}
          </h2>
          <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-x-8 lg:mt-16">
            {(
              [
                ["send", "bg-hue-track"],
                ["setup", "bg-hue-mid"],
                ["daily", "bg-primary"],
              ] as const
            ).map(([id, bar], i) => (
              <li key={id} className={["lp-reveal", "lp-reveal2", "lp-reveal3"][i]}>
                <span aria-hidden className={cn("block h-2 rounded-full", bar)} />
                <h3 className="mt-6 text-[21px] leading-snug font-bold tracking-[-0.01em]">{L.start.steps[id].title}</h3>
                <p className="mt-2 max-w-[24rem] text-[17px] leading-relaxed">{L.start.steps[id].text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ---------- Price ---------- */}
        <section id="price" aria-labelledby="price-title" className={cn(WRAP, "grid scroll-mt-4 gap-10 py-24 lg:grid-cols-12 lg:gap-x-10 lg:py-40")}>
          <div className="lg:col-span-5">
            <h2 id="price-title" className={cn(H2, "lp-reveal")}>
              {L.pricing.title}
            </h2>
            <p className={cn(LEAD, "lp-reveal2", "mt-6")}>{L.pricing.lead}</p>
            <p className="lp-reveal3 mt-8 flex gap-3 rounded-xl bg-hue-soft p-5 text-[18px] leading-snug font-semibold text-hue-ink">
              <ShieldCheck className="mt-0.5 size-6 shrink-0" aria-hidden />
              {L.pricing.guarantee}
            </p>
            <p className="lp-reveal3 mt-6 text-[16px] leading-relaxed text-muted-foreground">
              {fill(L.pricing.math, {
                loss: formatDZD(perReturn, locale),
                price: formatDZD(MONTHLY_PRICE, locale),
                count: Math.ceil(MONTHLY_PRICE / perReturn),
              })}
            </p>
          </div>

          <div className="lp-reveal2 overflow-hidden rounded-2xl bg-card lg:col-span-7">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 bg-primary px-6 py-4 text-primary-foreground sm:px-8">
              <p className="text-[22px] font-bold">{L.pricing.trial}</p>
              <p className="text-[15px] opacity-90">{L.pricing.trialText}</p>
            </div>
            <div className="p-6 sm:p-8">
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
                <span className="text-[clamp(48px,6vw,88px)] leading-none font-bold tracking-[-0.04em] tabular-nums">
                  {formatDZD(MONTHLY_PRICE, locale)}
                </span>
                <span className="text-[18px] text-muted-foreground">{L.pricing.monthly}</span>
              </p>
              <p className="mt-4 text-[17px]">
                {fill(L.pricing.setup, { price: formatDZD(SETUP_PRICE, locale) })}{" "}
                <strong className="font-semibold text-data">{L.pricing.setupDeal}</strong>
              </p>

              <h3 className="mt-8 text-[17px] font-semibold">{L.pricing.includesTitle}</h3>
              <ul className="mt-3 grid gap-x-6 gap-y-3 text-[16px] sm:grid-cols-2">
                {Object.values(L.pricing.includes).map((it) => (
                  <li key={it} className="flex gap-2.5">
                    <Check className="mt-1 size-4 shrink-0 text-data" strokeWidth={3} aria-hidden />
                    {it}
                  </li>
                ))}
              </ul>
              <Contact href={wa} label={L.hero.cta} className="mt-8 w-full sm:w-auto" />
            </div>
          </div>
        </section>

        {/* ---------- FAQ ---------- */}
        <section id="faq" aria-labelledby="faq-title" className={cn(WRAP, "scroll-mt-4 pb-24 lg:pb-40")}>
          <h2 id="faq-title" className={cn(H2, "lp-reveal", "text-[clamp(34px,5.4vw,80px)] leading-[1.02]")}>
            {L.faq.title}
          </h2>
          <div className="mt-12 grid lg:mt-20 lg:grid-cols-12">
            <div className="space-y-2 lg:col-span-8 lg:col-start-5">
              {L.faq.items.map((item) => (
                <details key={item.q} className="lp-reveal2 group -mx-4 rounded-xl px-4 transition-colors open:bg-card sm:-mx-6 sm:px-6">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-xl py-5 text-[19px] font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:text-[22px] [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" aria-hidden />
                  </summary>
                  <p className="max-w-[52ch] pb-6 text-[16px] leading-relaxed md:text-[17px]">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* ---------- Closing: the idea again, inverted ---------- */}
      <footer className="bg-hue-ink text-white dark:text-[#04130c]">
        <div className={cn(WRAP, "pt-24 pb-10 lg:pt-36")}>
          <div className="grid gap-8 lg:grid-cols-12 lg:items-end lg:gap-x-10">
            <h2 className={cn(H2, "lp-reveal", "text-[clamp(34px,5.6vw,84px)] leading-[1.02] lg:col-span-8")}>{L.close.title}</h2>
            <div className="lp-reveal2 lg:col-span-4">
              <p className="text-lg leading-relaxed">{L.close.lead}</p>
              <Contact
                href={wa}
                label={L.hero.cta}
                className="mt-6 w-full bg-white text-[#0a4a34] hover:bg-white/90 sm:w-auto dark:bg-[#04130c] dark:text-hue-ink dark:hover:bg-[#04130c]/90"
              />
            </div>
          </div>
          <Wordmark className="lp-reveal3 mt-20 h-auto w-full lg:mt-32" title={t.app.name} />
          <div className="mt-10 flex flex-col gap-3 text-sm opacity-80 sm:flex-row sm:items-center sm:justify-between">
            <p>{L.footer.about}</p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Link href="/login" className="underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-white/50">
                {L.nav.login}
              </Link>
              <a href="#top" className="underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-white/50">
                {L.footer.top}
              </a>
              <span>
                {t.app.name} · {new Date().getFullYear()}
              </span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
