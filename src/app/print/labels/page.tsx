import type { Metadata } from "next";
import { courierConfig, savedCourier } from "@/lib/courier/config";
import QRCode from "qrcode";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { getCommune, getWilaya } from "@/lib/algeria";
import { baseUrl } from "@/lib/base-url";
import { code128 } from "@/lib/barcode";
import { formatDate } from "@/lib/format";
import { formatDZD } from "@/lib/money";
import { trackPath } from "@/lib/tracking";
import { getDictionary, getLocale } from "@/i18n/server";
import { FitSheets, PrintButton } from "./print-button";

/*
 * Shipping labels filled with each order's data, 4 per A4 sheet, for parcels that
 * have no label from a courier API (demo courier, or parcels handed over by hand).
 * Same reading order as the couriers' labels: sender, recipient with the wilaya in
 * big figures, barcode, content and the cash to collect.
 */

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.courier.labelsTitle };
}

type Label = {
  id: string;
  number: number;
  tracking: string;
  name: string;
  phone: string;
  address: string;
  commune: string;
  wilayaCode: number;
  wilaya: string;
  desk: boolean;
  deskName: string;
  products: string;
  cod: string;
  date: string;
  qr: string;
};

export default async function PrintLabelsPage({ searchParams }: PageProps<"/print/labels">) {
  await requireOwner();
  const sp = await searchParams;
  const ids = String(sp.ids ?? "").split(",").filter(Boolean).slice(0, 300);

  const [t, locale, settings, orders, origin] = await Promise.all([
    getDictionary(),
    getLocale(),
    db.settings.findUnique({ where: { id: 1 }, select: { storeName: true } }),
    db.order.findMany({
      where: { id: { in: ids } },
      include: { items: { select: { productName: true, quantity: true } } },
      orderBy: { number: "asc" },
    }),
    baseUrl(),
  ]);
  const s = t.courier.sheet;
  const name = (w: { nameAr: string; nameFr: string } | undefined) => (w ? (locale === "ar" ? w.nameAr : w.nameFr) : "");
  const from = getWilaya((await courierConfig())?.fromWilaya ?? (await savedCourier()).fromWilaya);

  const labels: Label[] = await Promise.all(
    orders.map(async (o) => {
      const w = getWilaya(o.wilayaCode);
      return {
        id: o.id,
        number: o.number,
        tracking: o.trackingNumber || `CFM-${o.number}`,
        name: o.customerName,
        phone: o.phone,
        address: o.address ?? "",
        commune: name(getCommune(o.wilayaCode, o.communeId)) || o.communeName,
        wilayaCode: o.wilayaCode,
        wilaya: name(w),
        desk: o.deliveryType === "DESK",
        deskName: o.stopDeskName ?? "",
        products: o.items.map((i) => (i.quantity > 1 ? `${i.productName} ×${i.quantity}` : i.productName)).join(" + "),
        cod: formatDZD(o.total, locale),
        date: formatDate(new Date(), locale),
        qr: await QRCode.toString(origin + trackPath(o.trackToken), { type: "svg", margin: 0, errorCorrectionLevel: "M" }),
      };
    }),
  );

  const sheets: Label[][] = [];
  for (let i = 0; i < labels.length; i += 4) sheets.push(labels.slice(i, i + 4));

  return (
    <div className="label-print min-h-screen bg-neutral-200 py-6 text-black print:bg-white print:py-0">
      <style>{`
        @page { size: A4; margin: 0; }
        @media print { html, body { background: #fff !important; } .no-print { display: none !important; } }
        .sheet { width: 210mm; height: 297mm; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; background: #fff; position: relative; break-after: page; }
        .sheet:last-child { break-after: auto; }
        @media screen { .sheet { zoom: var(--sheet-zoom, 1); } }
        .sheet::before, .sheet::after { content: ""; position: absolute; border: 0 dashed #9ca3af; }
        .sheet::before { left: 50%; top: 0; bottom: 0; border-left-width: 0.3mm; }
        .sheet::after { top: 50%; left: 0; right: 0; border-top-width: 0.3mm; }
      `}</style>

      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 px-2">
        <p className="text-sm text-neutral-700">{s.hint}</p>
        <PrintButton label={s.print} />
      </div>
      <FitSheets />

      {labels.length === 0 && <p className="no-print mx-auto max-w-[210mm] px-2 text-sm">{t.courier.labelsNone}</p>}

      <div className="flex flex-col items-center gap-6 print:block">
        {sheets.map((sheet, i) => (
          <section key={i} className="sheet shadow-md print:shadow-none">
            {sheet.map((l) => (
              <div key={l.id} className="p-[5mm]">
                <LabelCard l={l} s={s} store={settings?.storeName || t.app.name} from={from ? `${String(from.code).padStart(2, "0")} - ${name(from)}` : "—"} />
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

function LabelCard({ l, s, store, from }: { l: Label; s: Awaited<ReturnType<typeof getDictionary>>["courier"]["sheet"]; store: string; from: string }) {
  const bar = code128(l.tracking);
  return (
    <article className="flex h-full flex-col border-[0.4mm] border-black text-[8.5pt] leading-tight">
      {/* Sender, QR to the tracking page, delivery type */}
      <div className="flex items-stretch gap-[2mm] border-b-[0.4mm] border-black p-[2mm]">
        <div className="size-[19mm] shrink-0 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: l.qr }} />
        <div className="min-w-0 flex-1">
          <p className="text-[7pt] uppercase text-neutral-600">{s.sender}</p>
          <p className="truncate text-[10pt] font-bold">{store}</p>
          <p className="truncate">{from}</p>
          <p className="mt-[1mm] text-[7pt] text-neutral-600">
            {s.order} <bdi className="font-bold text-black">#{l.number}</bdi>
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end justify-between gap-[1mm]">
          <span className="rounded-[1mm] bg-black px-[2mm] py-[0.8mm] text-[8pt] font-bold uppercase tracking-wide text-white">COD</span>
          <span className={`rounded-[1mm] px-[2mm] py-[0.8mm] text-[9pt] font-extrabold ${l.desk ? "bg-black text-white" : "border-[0.4mm] border-black"}`}>
            {l.desk ? "SD" : s.home}
          </span>
        </div>
      </div>

      {/* Recipient and wilaya */}
      <div className="flex gap-[2mm] border-b-[0.4mm] border-black p-[2mm]">
        <div className="min-w-0 flex-1 space-y-[0.6mm]">
          <p className="text-[7pt] uppercase text-neutral-600">{s.recipient}</p>
          <p className="text-[11pt] font-bold">
            <bdi>{l.name}</bdi>
          </p>
          {l.desk ? <p className="font-semibold">{s.desk}{l.deskName && `: ${l.deskName}`}</p> : l.address && <p className="line-clamp-2">{l.address}</p>}
          <p>
            {l.commune}, {l.wilaya}
          </p>
          <p dir="ltr" className="text-[11pt] font-bold tabular-nums rtl:text-right">
            {l.phone}
          </p>
        </div>
        <div className="flex w-[26mm] shrink-0 flex-col items-center justify-center text-center">
          <span className="text-[38pt] font-extrabold leading-none tabular-nums">{String(l.wilayaCode).padStart(2, "0")}</span>
          <span className="mt-[1mm] text-[8.5pt] font-bold">{l.wilaya}</span>
          <span className="text-[7.5pt]">{l.commune}</span>
        </div>
      </div>

      {/* Barcode */}
      <div className="flex flex-col items-center border-b-[0.4mm] border-black px-[3mm] py-[2mm]">
        <svg viewBox={`0 0 ${bar.width} 40`} preserveAspectRatio="none" className="h-[13mm] w-full" aria-hidden>
          {bar.bars.map(([x, w]) => (
            <rect key={x} x={x} y={0} width={w} height={40} fill="#000" />
          ))}
        </svg>
        <p dir="ltr" className="mt-[1mm] font-mono text-[12pt] font-bold tracking-wider">
          {l.tracking}
        </p>
      </div>

      {/* Content, departure, cash to collect */}
      <div className="grid flex-1 grid-cols-[1fr_auto] border-b-[0.4mm] border-black">
        <div className="border-e-[0.4mm] border-black p-[2mm]">
          <p className="text-[7pt] uppercase text-neutral-600">{s.content}</p>
          <p className="line-clamp-4 font-medium">{l.products}</p>
        </div>
        <div className="flex w-[30mm] flex-col">
          <div className="border-b-[0.4mm] border-black p-[2mm]">
            <p className="text-[7pt] uppercase text-neutral-600">{s.departure}</p>
            <p className="truncate font-medium">{from}</p>
          </div>
          <div className="flex-1 p-[2mm]">
            <p className="text-[7pt] uppercase text-neutral-600">{s.cod}</p>
            <p className="text-[12pt] font-extrabold tabular-nums">{l.cod}</p>
          </div>
        </div>
      </div>

      {/* Date and signature */}
      <div className="flex items-end justify-between p-[2mm] text-[7.5pt]">
        <p>
          {s.date} {l.date}
        </p>
        <p className="w-[30mm] border-t-[0.3mm] border-black pt-[0.5mm] text-center font-semibold">{s.signature}</p>
      </div>
    </article>
  );
}
