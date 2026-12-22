"use client";

import { Fragment, useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronLeft, ChevronRight, Loader2, MessageCircle, Pencil, Phone, Printer, SkipForward, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { ProductPhoto } from "@/components/product-photo";
import { formatDZD } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { Fees } from "@/components/orders/location-fields";
import type { WilayaOption } from "@/lib/wilaya-options";
import type { CallOutcome, CancelReason } from "@/generated/prisma/enums";
import { OrderEditor, type EditorInitial, type EditorProduct } from "../orders/order-editor";
import { CallbackDialog, CancelDialog } from "./call-dialogs";
import { DeskPicker, TrackingField } from "./parcel-fields";
import { boardHref, spacedPhone, type BoardRow, type CourierInfo, type Stage } from "./types";

/** What the order form needs; only sent while an order is being edited. */
export type BoardEditor = { orderId: string; products: EditorProduct[]; wilayas: WilayaOption[]; fees: Fees; initial: EditorInitial };

export type Actions = {
  call: (row: BoardRow, outcome: CallOutcome, note: string, extra?: { callbackAt?: Date; reason?: CancelReason }) => void;
  draft: (row: BoardRow, result: "NO_ANSWER" | "DISMISSED") => void;
  rescue: (row: BoardRow, result: "WILL_RECEIVE" | "NO_ANSWER" | "REFUSED", note: string) => void;
  send: (rows: BoardRow[]) => void;
  move: (rows: BoardRow[], to: "SHIPPED" | "DELIVERED" | "RETURNED") => void;
  failed: (rows: BoardRow[]) => void;
};

const BIG = "h-13 w-full text-[17px] font-semibold";
const SIDE = "h-11 flex-1 text-[15px]";

/** One order: who, what, how much, and the next thing to do. */
export function OrderDetail({
  row,
  stage,
  base,
  caller,
  courier,
  editor,
  actions,
  onSkip,
  onPrevious,
  progress,
  onBack,
}: {
  row: BoardRow;
  stage: Exclude<Stage, "money">;
  base: string;
  caller: boolean;
  courier: CourierInfo;
  editor: BoardEditor | null;
  actions: Actions;
  onSkip: (() => void) | null;
  onPrevious: (() => void) | null;
  progress: { done: number; total: number };
  onBack: () => void;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [note, setNote] = useState("");
  const [dialog, setDialog] = useState<"callback" | "cancel" | null>(null);
  const [opening, startOpening] = useTransition();
  const money = (n: number) => formatDZD(n, locale);
  const href = boardHref(base, stage, row.id);
  const discount = row.items.reduce((n, i) => n + i.unitPrice * i.quantity, 0) + (row.deliveryFee ?? 0) - row.total;
  const isCall = row.kind === "order" && stage === "call";

  const answer = useCallback(
    (outcome: CallOutcome, extra?: { callbackAt?: Date; reason?: CancelReason }) => {
      setDialog(null);
      actions.call(row, outcome, note, extra);
    },
    [actions, row, note],
  );

  // Keyboard while calling: 1 to 4 for the result, S for the next order. Off while typing.
  useEffect(() => {
    if (!isCall || editor) return;
    function onKey(e: KeyboardEvent) {
      if (dialog || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable=true], [role=menu], [role=dialog], [role=alertdialog]")) return;
      if (e.key === "1") answer("CONFIRMED");
      else if (e.key === "2") answer("NO_ANSWER");
      else if (e.key === "3") setDialog("callback");
      else if (e.key === "4") setDialog("cancel");
      else if (e.key.toLowerCase() === "s") onSkip?.();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isCall, editor, dialog, answer, onSkip]);

  // Phone: a swipe turns to the next or the previous order, like a page.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swipe = {
    onTouchStart: (e: React.TouchEvent) => {
      const free = e.touches.length === 1 && !editor && !(e.target as HTMLElement).closest("input, textarea, select");
      touch.current = free ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const from = touch.current;
      touch.current = null;
      if (!from) return;
      const dx = e.changedTouches[0].clientX - from.x;
      const dy = e.changedTouches[0].clientY - from.y;
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return;
      // The next page is on the side the text runs to.
      const forward = document.documentElement.dir === "rtl" ? dx > 0 : dx < 0;
      (forward ? onSkip : onPrevious)?.();
    },
  };
  const turn = "size-11 text-muted-foreground";

  return (
    <article className="flex flex-col max-md:min-h-dvh md:h-full" aria-label={row.customerName || t.abandoned.noName}>
      <header className="sticky top-0 z-10 border-b bg-card">
        <div className="flex h-13 items-center gap-1 px-2">
          <Button variant="ghost" className="h-11 gap-1.5 px-2 text-[15px]" onClick={onBack}>
            <ArrowRight className="size-5 text-muted-foreground ltr:rotate-180 md:hidden" />
            <X className="size-5 text-muted-foreground max-md:hidden" />
            <span className="md:hidden">{t.board.back}</span>
            <span className="max-md:hidden">{t.common.close}</span>
          </Button>
          <span className="flex-1 text-center text-[15px] text-muted-foreground tabular-nums">{fill(t.board.progress, { done: progress.done, total: progress.total })}</span>
          <Button variant="ghost" size="icon" className={turn} disabled={!onPrevious} onClick={() => onPrevious?.()} aria-label={t.board.previousOrder}>
            <ChevronRight className="size-6 ltr:rotate-180" />
          </Button>
          <Button variant="ghost" size="icon" className={turn} disabled={!onSkip} onClick={() => onSkip?.()} aria-label={t.board.nextOrder}>
            <ChevronLeft className="size-6 ltr:rotate-180" />
          </Button>
        </div>
        {/* How far this round is: it fills with every answer. */}
        <div aria-hidden className="h-[3px] bg-muted">
          <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
        </div>
      </header>
      <div {...swipe} className="flex-1 px-4 pt-4 pb-4 [scrollbar-width:thin] sm:px-6 md:min-h-0 md:overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[22px] leading-8 font-semibold break-words">
              {row.customerId ? (
                <Link href={`/customers/${row.customerId}`} className="hover:underline">
                  <bdi>{row.customerName}</bdi>
                </Link>
              ) : (
                <bdi>{row.customerName || t.abandoned.noName}</bdi>
              )}
            </h2>
            {row.wilaya && (
              <p className="text-[15px]">
                <Parts of={[row.wilaya, row.commune]} />
              </p>
            )}
            {row.deliveryType && (
              <p className="text-[15px] text-muted-foreground">
                <Parts of={[t.deliveryType[row.deliveryType], row.address]} />
              </p>
            )}
          </div>
          {row.number !== null &&
            (caller ? (
              <bdi className="shrink-0 text-[15px] text-muted-foreground tabular-nums">#{row.number}</bdi>
            ) : (
              <Link href={`/orders/${row.id}`} title={t.confirm.open} className="shrink-0 text-[15px] text-muted-foreground tabular-nums underline-offset-4 hover:text-foreground hover:underline">
                <bdi>#{row.number}</bdi>
              </Link>
            ))}
        </div>

        <Warnings row={row} />

        <div className="mt-3 flex gap-2">
          <a href={`tel:${row.phone}`} className={cn(buttonVariants({ variant: "outline" }), "h-12 flex-1 text-[17px] font-semibold tabular-nums")}>
            <Phone className="size-5 text-primary" />
            <bdi dir="ltr">{spacedPhone(row.phone)}</bdi>
          </a>
          <a href={row.whatsapp} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline" }), "h-12 px-4 text-[15px]")}>
            <MessageCircle className="size-5 text-primary" />
            {t.confirm.whatsapp}
          </a>
        </div>

        {editor ? (
          <div className="mt-5">
            <OrderEditor
              orderId={row.id}
              cancelHref={href}
              doneHref={href}
              products={editor.products}
              wilayas={editor.wilayas}
              fees={editor.fees}
              initial={editor.initial}
            />
          </div>
        ) : (
          <>
            <dl className="mt-3 text-[15px]">
              {row.items.map((i, n) => (
                <div key={n} className="flex items-center justify-between gap-4 border-b py-2">
                  <dt className="flex min-w-0 items-center gap-3">
                    {i.photo && <ProductPhoto id={i.photo} className="size-12" />}
                    <span className="min-w-0">
                      <bdi>{i.name}</bdi>
                      {i.quantity > 1 && <span className="font-semibold tabular-nums"> ×{i.quantity}</span>}
                      {i.left !== null && (
                        <span className={cn("block text-sm", i.left < i.quantity ? "text-negative" : "text-muted-foreground")}>
                          {i.left > 0 ? fill(t.stock.leftCount, { count: i.left }) : t.stock.soldOut}
                        </span>
                      )}
                    </span>
                  </dt>
                  <dd className="shrink-0 tabular-nums">{money(i.unitPrice * i.quantity)}</dd>
                </div>
              ))}
              {discount > 0 && (
                <div className="flex justify-between gap-4 border-b py-2 text-positive">
                  <dt>{t.orderFields.discount}</dt>
                  <dd className="shrink-0 tabular-nums">−{money(discount)}</dd>
                </div>
              )}
              {row.deliveryFee !== null && (
                <div className="flex justify-between gap-4 border-b py-2 text-muted-foreground">
                  <dt>{t.orderFields.deliveryFee}</dt>
                  <dd className="shrink-0 tabular-nums">{money(row.deliveryFee)}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-4 pt-2.5 text-lg font-semibold">
                <dt>{t.orderFields.total}</dt>
                <dd className="shrink-0 tabular-nums">{money(row.total)}</dd>
              </div>
            </dl>

            {row.kind === "order" && !(caller && stage !== "call") && (
              <button
                type="button"
                disabled={opening}
                onClick={() =>
                  startOpening(() =>
                    stage === "call" ? router.replace(boardHref(base, stage, row.id, true), { scroll: false }) : router.push(`/orders/${row.id}/edit`),
                  )
                }
                className="mt-1 -ms-1 inline-flex h-10 items-center gap-1.5 rounded-lg px-1 text-[15px] font-medium text-primary underline-offset-4 hover:underline"
              >
                {opening ? <Loader2 className="size-4 animate-spin" /> : <Pencil className="size-4" />}
                {t.confirm.edit}
              </button>
            )}

            {row.note && <Quote label={t.orderFields.note}>{row.note}</Quote>}
            {row.rescueNote && <Quote label={t.board.lastRescueNote}>{row.rescueNote}</Quote>}

            <ParcelInfo row={row} stage={stage} courier={courier} caller={caller} />

            {(isCall || row.section === "urgent") && (
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={isCall ? t.confirm.notePlaceholder : t.rescue.notePlaceholder}
                aria-label={isCall ? t.confirm.notePlaceholder : t.rescue.notePlaceholder}
                maxLength={500}
                className="mt-3 h-10"
              />
            )}

            {row.calls.length > 0 && (
              <section className="mt-5">
                <h3 className="text-sm font-medium text-muted-foreground">{t.confirm.previousCalls}</h3>
                <ul className="mt-1 text-[15px]">
                  {row.calls.map((c) => (
                    <li key={c.id} className="flex flex-wrap justify-between gap-x-4 border-b py-1.5 last:border-b-0">
                      <span>{t.status[c.outcome]}</span>
                      <span className="text-sm text-muted-foreground tabular-nums">{c.at}</span>
                      {c.note && <span className="w-full text-sm text-muted-foreground">{c.note}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>

      {!editor && (
        <div className="sticky bottom-0 z-10 border-t bg-card px-4 py-3 sm:px-6 max-md:pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:static">
          {row.kind === "draft" ? (
            <>
              <Link href={`/orders/new?draft=${row.id}`} className={cn(buttonVariants(), BIG)}>
                {t.abandoned.createOrder}
              </Link>
              <div className="mt-2 flex gap-2">
                <Button variant="outline" className={SIDE} onClick={() => actions.draft(row, "NO_ANSWER")}>
                  {t.confirm.outcomes.NO_ANSWER}
                </Button>
                <Button variant="outline" className={cn(SIDE, "text-negative")} onClick={() => actions.draft(row, "DISMISSED")}>
                  {t.abandoned.notInterested}
                </Button>
              </div>
            </>
          ) : stage === "call" ? (
            <>
              <Button className={BIG} onClick={() => answer("CONFIRMED")}>
                {t.board.confirmOrder}
                <Key>1</Key>
              </Button>
              <div className="mt-2 flex gap-2">
                <Button variant="outline" className={SIDE} onClick={() => answer("NO_ANSWER")}>
                  {t.confirm.outcomes.NO_ANSWER}
                  <Key>2</Key>
                </Button>
                <Button variant="outline" className={SIDE} onClick={() => setDialog("callback")}>
                  {t.board.later}
                  <Key>3</Key>
                </Button>
                <Button variant="outline" className={cn(SIDE, "text-negative")} onClick={() => setDialog("cancel")}>
                  {t.board.cancelOrder}
                  <Key>4</Key>
                </Button>
                <Button variant="ghost" className="h-11 px-3 text-[15px] text-muted-foreground max-md:hidden" disabled={!onSkip} onClick={() => onSkip?.()}>
                  <SkipForward className="size-4 rtl:rotate-180" />
                  {t.confirm.skip}
                </Button>
              </div>
            </>
          ) : stage === "ship" ? (
            courier ? (
              <>
                <Button className={BIG} disabled={row.deliveryType === "DESK" && !row.stopDesk} onClick={() => actions.send([row])}>
                  {fill(t.courier.send, { courier: courier.label })}
                </Button>
                {row.deliveryType === "DESK" && !row.stopDesk && (
                  <p className="mt-2 text-sm text-muted-foreground">{t.courier.reasons.needDesk}</p>
                )}
                <Button variant="ghost" className="mt-1 h-10 w-full text-[15px] text-muted-foreground" onClick={() => actions.move([row], "SHIPPED")}>
                  {t.board.handedOver}
                </Button>
              </>
            ) : (
              <Button className={BIG} onClick={() => actions.move([row], "SHIPPED")}>
                {t.board.handedOver}
              </Button>
            )
          ) : row.section === "urgent" ? (
            <>
              <Button className={BIG} onClick={() => actions.rescue(row, "WILL_RECEIVE", note)}>
                {t.rescue.results.WILL_RECEIVE}
              </Button>
              <div className="mt-2 flex gap-2">
                <Button variant="outline" className={SIDE} onClick={() => actions.rescue(row, "NO_ANSWER", note)}>
                  {t.rescue.results.NO_ANSWER}
                </Button>
                <Button variant="outline" className={cn(SIDE, "text-negative")} onClick={() => actions.rescue(row, "REFUSED", note)}>
                  {t.rescue.results.REFUSED}
                </Button>
              </div>
              {!caller && !row.viaCourier && (
                <div className="mt-1 flex gap-2">
                  <Button variant="ghost" className="h-10 flex-1 text-[15px] text-muted-foreground" onClick={() => actions.move([row], "DELIVERED")}>
                    {t.delivery.markDelivered}
                  </Button>
                  <Button variant="ghost" className="h-10 flex-1 text-[15px] text-muted-foreground" onClick={() => actions.move([row], "RETURNED")}>
                    {t.board.cameBack}
                  </Button>
                </div>
              )}
            </>
          ) : (
            <>
              <Button className={BIG} variant={row.viaCourier ? "outline" : "default"} onClick={() => actions.move([row], "DELIVERED")}>
                {t.delivery.markDelivered}
              </Button>
              <div className="mt-2 flex gap-2">
                <Button variant="outline" className={SIDE} onClick={() => actions.failed([row])}>
                  {t.board.notDelivered}
                </Button>
                <Button variant="outline" className={cn(SIDE, "text-negative")} onClick={() => actions.move([row], "RETURNED")}>
                  {t.board.cameBack}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      <CallbackDialog open={dialog === "callback"} onOpenChange={(o) => setDialog(o ? "callback" : null)} pending={false} onPick={(callbackAt) => answer("CALLBACK", { callbackAt })} />
      <CancelDialog open={dialog === "cancel"} onOpenChange={(o) => setDialog(o ? "cancel" : null)} pending={false} onPick={(reason) => answer("CANCELLED", { reason })} />
    </article>
  );
}

/** "a, b" where each part keeps its own direction (a French product name next to an Arabic wilaya). */
export function Parts({ of }: { of: string[] }) {
  const { locale } = useI18n();
  return of.filter(Boolean).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && (locale === "ar" ? "، " : ", ")}
      <bdi>{part}</bdi>
    </Fragment>
  ));
}

function Key({ children }: { children: string }) {
  return <kbd className="ms-1 hidden rounded border border-current/30 px-1 font-sans text-[11px] leading-4 font-normal opacity-70 lg:inline">{children}</kbd>;
}

function Quote({ label, children }: { label: string; children: string }) {
  return (
    <p className="mt-3 rounded-md bg-muted px-3 py-2 text-[15px] whitespace-pre-line">
      <span className="text-muted-foreground">{label}: </span>
      {children}
    </p>
  );
}

/** What to know before calling, written out: a phone has no hover to explain a badge. */
function Warnings({ row }: { row: BoardRow }) {
  const { t } = useI18n();
  const h = row.history;
  const lines: { tone: "bad" | "warn" | "good"; text: string }[] = [];
  if (h.blacklisted) lines.push({ tone: "bad", text: t.risk.blacklistedHint });
  if (h.returned > 0) lines.push({ tone: "bad", text: fill(t.board.history.returned, { count: h.returned }) });
  if (h.cancelled > 1) lines.push({ tone: "warn", text: fill(t.board.history.cancelled, { count: h.cancelled }) });
  if (row.short) lines.push({ tone: "bad", text: row.status === "CONFIRMED" ? t.board.shortToSend : t.board.shortToCall });
  if (row.needsChoice) lines.push({ tone: "warn", text: t.board.needsChoiceHint });
  if (row.flags.duplicate) lines.push({ tone: "warn", text: `${t.orders.duplicate}: ${t.orders.duplicateHint}` });
  if (row.flags.addressCheck) lines.push({ tone: "warn", text: t.orders.addressCheckHint });
  if (row.flags.fastFill) lines.push({ tone: "warn", text: fill(t.orders.fastFillHint, { seconds: row.flags.fillSeconds }) });
  if (row.flags.sharedDevice) lines.push({ tone: "warn", text: t.orders.sharedDeviceHint });
  if (h.delivered > 0 && !h.blacklisted) lines.push({ tone: "good", text: fill(t.board.history.delivered, { count: h.delivered }) });
  if (lines.length === 0) return null;
  return (
    <ul className="mt-3 space-y-1">
      {lines.map((l) => (
        <li
          key={l.text}
          className={cn(
            "rounded-md px-3 py-1.5 text-sm",
            l.tone === "bad"
              ? "bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]"
              : l.tone === "warn"
                ? "bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]"
                : "bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]",
          )}
        >
          {l.text}
        </li>
      ))}
    </ul>
  );
}

function ParcelInfo({ row, stage, courier, caller }: { row: BoardRow; stage: Stage; courier: CourierInfo; caller: boolean }) {
  const { t, locale } = useI18n();
  if (row.kind === "draft" || stage === "call") return null;
  const line = "flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b py-1 last:border-b-0";
  const desk = row.deliveryType === "DESK" && row.wilayaCode !== null;
  return (
    <dl className="mt-4 text-[15px]">
      {desk && (row.stopDesk || (courier && stage === "ship")) && (
        <div className={line}>
          <dt className="text-muted-foreground">{t.courier.desk}</dt>
          <dd>{courier && stage === "ship" ? <DeskPicker id={row.id} wilayaCode={row.wilayaCode!} current={row.stopDesk} /> : row.stopDesk}</dd>
        </div>
      )}
      {stage === "road" && (row.courierStatus || row.viaCourier) && (
        <div className={line}>
          <dt className="text-muted-foreground">{t.board.courierSays}</dt>
          <dd>
            <bdi>{row.courierStatus || t.courier.waitingStatus}</bdi>
          </dd>
        </div>
      )}
      {(stage === "road" || !courier) && !caller && (
        <div className={line}>
          <dt className="text-muted-foreground">{t.delivery.tracking}</dt>
          <dd className="flex items-center gap-3">
            {row.viaCourier ? <bdi dir="ltr">{row.tracking}</bdi> : <TrackingField key={row.tracking} id={row.id} value={row.tracking} />}
            {row.labelUrl && (
              <a href={row.labelUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                <Printer className="size-4" />
                {t.courier.label}
              </a>
            )}
          </dd>
        </div>
      )}
      {row.section === "urgent" && row.deliveryFee !== null && (
        <div className={line}>
          <dt className="text-muted-foreground">{t.rescue.loss}</dt>
          <dd className="tabular-nums">{formatDZD(row.deliveryFee, locale)}</dd>
        </div>
      )}
    </dl>
  );
}
