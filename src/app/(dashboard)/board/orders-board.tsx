import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { closedAt, collectedOf, expectedOf, getUnpaid, isLate } from "@/lib/cash";
import { bestCallTime } from "@/lib/call-times";
import { getCourier, syncInBackgroundIfStale } from "@/lib/courier";
import { db } from "@/lib/db";
import { formatAgo, formatPercent } from "@/lib/format";
import { todayKey } from "@/lib/stats";
import { countToRescue, stageTotals } from "@/lib/today-counts";
import { getDictionary, getLocale } from "@/i18n/server";
import { fill } from "@/i18n/config";
import { UnpaidList } from "../cash/cash-list";
import { editorData } from "../orders/editor-data";
import { Board } from "./board";
import type { BoardEditor } from "./detail";
import { loadRows } from "./load";
import { StagePath } from "./stage-path";
import { CALLER_STAGES, STAGES, type CourierInfo, type Stage } from "./types";

type Search = Record<string, string | string[] | undefined>;

/** The order screen: four stages, the list of the chosen one, and one order open beside it. */
export async function OrdersBoard({ sp, caller = false }: { sp: Search; caller?: boolean }) {
  const allowed: readonly Stage[] = caller ? CALLER_STAGES : STAGES;
  const stage = allowed.find((s) => s === sp.stage) ?? "call";
  const base = caller ? "/confirmation" : "/";
  const [t, totals, toRescue] = await Promise.all([getDictionary(), stageTotals(), countToRescue()]);

  return (
    <>
      <h1 className="sr-only">{t.nav.orders}</h1>
      <StagePath
        base={base}
        current={stage}
        stages={allowed.map((key) => ({
          key,
          // The caller only sees the parcels to call about, and no money totals.
          count: caller && key === "road" ? toRescue : totals[key].count,
          value: caller ? null : totals[key].value,
          alert: key === "road" && !caller ? toRescue : 0,
        }))}
      />
      {stage === "money" ? <MoneyStage /> : <WorkStage stage={stage} sp={sp} caller={caller} base={base} />}
    </>
  );
}

async function WorkStage({ stage, sp, caller, base }: { stage: Exclude<Stage, "money">; sp: Search; caller: boolean; base: string }) {
  const locale = await getLocale();
  const [t, rows, courier, settings, best] = await Promise.all([
    getDictionary(),
    loadRows(stage, locale, caller),
    stage === "call" ? null : getCourier(),
    db.settings.findUnique({ where: { id: 1 }, select: { courierSyncedAt: true } }),
    stage === "call" ? bestCallTime() : null,
  ]);
  const syncedAt = settings?.courierSyncedAt ?? null;
  if (stage === "road") syncInBackgroundIfStale(syncedAt);
  const info: CourierInfo = courier && { label: courier.label, syncedAgo: syncedAt ? formatAgo(syncedAt, locale) : null };

  // ?edit=1: correct the order without leaving the call.
  let editor: BoardEditor | null = null;
  if (stage === "call" && sp.edit === "1" && typeof sp.id === "string") {
    const order = await db.order.findUnique({ where: { id: sp.id }, include: { items: { orderBy: { id: "asc" } } } });
    if (order && rows.some((r) => r.id === order.id)) {
      const item = order.items[0];
      editor = {
        orderId: order.id,
        ...(await editorData(locale, item?.productId ?? undefined)),
        initial: {
          productId: item?.productId ?? "",
          quantity: item?.quantity ?? 1,
          customerName: order.customerName,
          phone: order.phone,
          location: {
            wilayaCode: String(order.wilayaCode),
            communeId: String(order.communeId),
            deliveryType: order.deliveryType,
            address: order.address ?? "",
          },
          deliveryFee: order.deliveryFee,
          note: order.note ?? "",
          unitPrice: item?.unitPrice,
        },
      };
    }
  }

  return (
    <>
      {best && rows.length > 0 && (
        <p data-list-only className="mb-2 shrink-0 text-[15px] text-muted-foreground">
          {fill(t.board.bestTime, { from: `${best.from}:00`, to: `${best.to}:00`, pct: formatPercent(Math.round(best.rate * 100) / 100, locale) })}
        </p>
      )}
      <Board key={stage} rows={rows} stage={stage} base={base} caller={caller} courier={info} editor={editor} />
    </>
  );
}

/** Delivered and returned parcels the courier has not paid yet; one payment covers many of them. */
async function MoneyStage() {
  const [t, locale, { orders }] = await Promise.all([getDictionary(), getLocale(), getUnpaid()]);
  if (orders.length === 0) {
    return (
      <div className="rounded-lg border bg-card px-5 py-10 sm:px-6">
        <h2 className="text-lg font-semibold">{t.cash.emptyTitle}</h2>
        <p className="mt-1 max-w-prose text-[15px] text-muted-foreground">{t.cash.emptyText}</p>
        <Link href="/cash" className={`${buttonVariants({ variant: "outline" })} mt-4 h-10`}>
          {t.cash.payoutsTitle}
        </Link>
      </div>
    );
  }
  return (
    <>
      <UnpaidList
        today={todayKey()}
        rows={orders.map((o) => {
          const at = closedAt(o);
          return {
            id: o.id,
            number: o.number,
            customerName: o.customerName,
            returned: o.status === "RETURNED",
            tracking: o.trackingNumber ?? "",
            collected: collectedOf(o),
            expected: expectedOf(o),
            ago: at ? formatAgo(at, locale) : "",
            late: isLate(at),
          };
        })}
      />
      <Link href="/cash" className={`${buttonVariants({ variant: "ghost" })} mt-3 h-10 text-[15px]`}>
        {t.cash.payoutsTitle}
      </Link>
    </>
  );
}
