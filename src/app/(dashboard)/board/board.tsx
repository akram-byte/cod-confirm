"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Ellipsis, FileSpreadsheet, Loader2, Printer, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { formatDZD } from "@/lib/money";
import { cn } from "@/lib/utils";
import { recordCall, undoLastCall } from "../confirmation/actions";
import { saveDraftResult } from "../confirmation/abandoned/actions";
import { moveDeliveryOrders, refreshCourierStatuses, sendOrdersToCourier, undoHandOver } from "../delivery/actions";
import { markFailedAttempt, saveRescue } from "../rescue/actions";
import { OrderDetail, Parts, type Actions, type BoardEditor } from "./detail";
import { boardHref, joinText, type BoardRow, type CourierInfo, type Section, type Stage } from "./types";

/** A second click this soon was meant for the order that just left, not for the next one. */
const DOUBLE_CLICK_MS = 500;
const SECTIONS: Section[] = ["urgent", "main", "drafts", "later"];

type Reply = { ok: boolean; error?: string };

/**
 * The list of a stage and the chosen order beside it. Everything is already loaded: opening an
 * order is instant, and a result moves on at once while it is saved (the order comes back if it fails).
 * The chosen order is in the address (?id=), so the phone's back button returns to the list.
 */
export function Board({
  rows,
  stage,
  base,
  caller,
  courier,
  editor,
}: {
  rows: BoardRow[];
  stage: Exclude<Stage, "money">;
  base: string;
  caller: boolean;
  courier: CourierInfo;
  editor: BoardEditor | null;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const [hidden, setHidden] = useState<ReadonlyMap<string, number>>(new Map());
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [saving, startSaving] = useTransition();
  const [ask, setAsk] = useState<{ title: string; text: string; run: () => void } | null>(null);
  const [goTo, setGoTo] = useState<string | null>(null);
  const lastAct = useRef(0);
  const listY = useRef(0);

  // Hidden only while the row is as it was when clicked: a change saved on the server shows it again.
  const visible = useMemo(() => rows.filter((r) => hidden.get(r.id) !== r.v), [rows, hidden]);
  // The address follows a moment after an action, so the next order comes from `goTo` until then.
  const urlId = params.get("id");
  const chosen = visible.find((r) => r.id === urlId) ?? (urlId ? visible.find((r) => r.id === goTo) : undefined);
  const current = chosen ?? visible[0];
  const picked = visible.filter((r) => ticked.has(r.id));
  const canTick = !caller && stage !== "call";

  const open = useCallback(
    (id: string | null) => {
      const href = boardHref(base, stage, id);
      if (id && !new URLSearchParams(window.location.search).get("id")) listY.current = window.scrollY;
      // From the list to an order is one step forward; from order to order is not.
      if (id && !new URLSearchParams(window.location.search).get("id")) window.history.pushState(null, "", href);
      else window.history.replaceState(null, "", href);
    },
    [base, stage],
  );

  // Phone: an order opens at its top, and the list comes back where it was.
  const chosenId = chosen?.id;
  useLayoutEffect(() => {
    if (window.innerWidth < 768) window.scrollTo(0, chosenId ? 0 : listY.current);
  }, [chosenId]);

  const show = useCallback((ids: string[]) => {
    setHidden((h) => {
      const next = new Map(h);
      for (const id of ids) next.delete(id);
      return next;
    });
  }, []);

  /** Moves on to the next order at once, then saves. */
  const act = useCallback(
    <R extends Reply>(targets: BoardRow[], save: () => Promise<R>, done: (reply: R) => void) => {
      const now = Date.now();
      if (targets.length === 0 || now - lastAct.current < DOUBLE_CLICK_MS) return;
      lastAct.current = now;
      const ids = targets.map((r) => r.id);
      const leaving = new Set(ids);
      const wasOpen = !!new URLSearchParams(window.location.search).get("id");
      const at = visible.findIndex((r) => leaving.has(r.id));
      const next = visible.slice(at).find((r) => !leaving.has(r.id)) ?? visible.slice(0, at).findLast((r) => !leaving.has(r.id));
      setHidden((h) => new Map([...h, ...targets.map((r) => [r.id, r.v] as const)]));
      setTicked((s) => new Set([...s].filter((id) => !leaving.has(id))));
      setGoTo(next?.id ?? null);
      if (wasOpen) open(next?.id ?? null);
      startSaving(async () => {
        const reply = await save().catch(() => null);
        if (reply?.ok) return done(reply);
        if (reply?.error === "notCallable" || reply?.error === "notFound") {
          toast.info(t.confirm.notCallable);
          return router.refresh();
        }
        show(ids);
        toast.error(
          targets.length === 1 ? fill(t.board.notSaved, { name: targets[0].customerName || targets[0].phone }) : t.common.error,
          targets.length === 1 ? { action: { label: t.common.open, onClick: () => open(ids[0]) }, duration: 10_000 } : undefined,
        );
      });
    },
    [visible, open, show, router, t],
  );

  const undoToast = useCallback(
    (message: string, undo: () => Promise<{ ok: boolean }>, backTo: string | null) =>
      toast.success(message, {
        duration: 10_000,
        // Easy to hit with a thumb.
        actionButtonStyle: { height: 36, padding: "0 14px", fontSize: 14 },
        action: {
          label: t.confirm.undo,
          onClick: async () => {
            const undone = await undo().catch(() => ({ ok: false }));
            if (!undone.ok) return void toast.error(t.confirm.undoFailed);
            toast.success(t.board.undone);
            router.push(boardHref(base, stage, backTo));
          },
        },
      }),
    [t, router, base, stage],
  );

  const send = useCallback(
    (targets: BoardRow[]) => {
      const label = courier?.label ?? "";
      act(
        targets,
        () => sendOrdersToCourier(targets.map((r) => r.id)),
        (res) => {
          if (!res.ok) return;
          const failed = new Set(res.failed.map((f) => f.number));
          const sent = targets.filter((r) => !failed.has(r.number!));
          show(targets.filter((r) => failed.has(r.number!)).map((r) => r.id));
          if (res.sent > 0) {
            toast.success(fill(t.courier.sent, { count: res.sent, courier: label }), {
              duration: 15_000,
              actionButtonStyle: { height: 36, padding: "0 14px", fontSize: 14 },
              action: {
                label: t.board.printThem,
                onClick: () => window.open(`/delivery/labels?ids=${sent.map((r) => r.id).join(",")}`, "_blank", "noopener"),
              },
            });
          }
          if (res.failed.length > 0) {
            toast.warning(fill(t.courier.notSent, { count: res.failed.length }), {
              description: joinText(
                res.failed.slice(0, 6).map((f) => `#${f.number}: ${f.reason === "courier" ? f.message : t.courier.reasons[f.reason]}`),
                locale,
              ),
              duration: 15_000,
            });
          }
        },
      );
    },
    [act, courier, show, t, locale],
  );

  const move = useCallback(
    (targets: BoardRow[], to: "SHIPPED" | "DELIVERED" | "RETURNED") => {
      const ids = targets.map((r) => r.id);
      act(
        targets,
        () => moveDeliveryOrders(ids, to),
        (res) => {
          if (!res.ok) return;
          if (res.skipped > 0) toast.info(fill(t.delivery.skipped, { count: res.skipped }));
          if (res.count === 0) return;
          undoToast(
            targets.length === 1 ? `#${targets[0].number}: ${t.status[to]}` : fill(t.delivery.updated, { count: res.count }),
            () => (to === "SHIPPED" ? undoHandOver(ids) : moveDeliveryOrders(ids, "SHIPPED")),
            targets.length === 1 ? ids[0] : null,
          );
        },
      );
    },
    [act, undoToast, t],
  );

  const actions = useMemo<Actions>(
    () => ({
      call: (row, outcome, note, extra) =>
        act(
          [row],
          () =>
            recordCall({
              orderId: row.id,
              outcome,
              note,
              callbackAt: extra?.callbackAt?.toISOString() ?? null,
              cancelReason: extra?.reason ?? null,
            }) as Promise<{ ok: boolean; error?: string; callId?: string }>,
          (res) => undoToast(fill(t.confirm.done[outcome], { number: `#${row.number}` }), () => undoLastCall(res.callId!), row.id),
        ),
      draft: (row, result) =>
        act(
          [row],
          () => saveDraftResult({ id: row.id, result }),
          () => toast.success(result === "NO_ANSWER" ? t.abandoned.doneNoAnswer : t.abandoned.doneDismissed),
        ),
      rescue: (row, result, note) =>
        act(
          [row],
          () => saveRescue({ orderId: row.id, result, note }),
          () => toast.success(fill(t.rescue.done[result], { number: `#${row.number}` })),
        ),
      failed: (targets) =>
        act(
          targets,
          () => markFailedAttempt(targets.map((r) => r.id)),
          (res) => toast.success(fill(t.board.markedFailed, { count: res.count })),
        ),
      send,
      move,
    }),
    [act, undoToast, send, move, t],
  );

  const skip = useMemo(() => {
    if (!current || visible.length < 2) return null;
    const next = visible[(visible.indexOf(current) + 1) % visible.length];
    return () => open(next.id);
  }, [current, visible, open]);

  const back = useCallback(() => {
    open(null);
  }, [open]);

  if (!current) {
    return (
      <div className="rounded-lg border bg-card px-5 py-10 sm:px-6">
        <h2 className="text-lg font-semibold">{t.board.empty[stage].title}</h2>
        <p className="mt-1 max-w-prose text-[15px] text-muted-foreground">{t.board.empty[stage].text}</p>
      </div>
    );
  }

  // The bar works on the ticked orders, or on the whole list when none is ticked.
  const scope = picked.length > 0 ? picked : visible;
  // Left out of "send all": no pickup desk chosen, no size chosen, or not enough pieces on the shelf.
  const ready = scope.filter((r) => !(courier && needsDesk(r)) && !r.needsChoice && !r.short);
  const waiting = scope.length - ready.length;
  const ids = (list: BoardRow[]) => list.map((r) => r.id).join(",");
  const courierLabels = scope.filter((r) => r.labelUrl);
  const ownLabels = scope.filter((r) => !r.labelUrl);
  const exportHref = (format: "xlsx" | "csv") =>
    `/delivery/export?${new URLSearchParams({ status: stage === "ship" ? "CONFIRMED" : "SHIPPED", format, ...(picked.length > 0 && { ids: ids(picked) }) })}`;
  const confirmBulk = (title: string, text: string, run: () => void) => setAsk({ title, text, run });

  return (
    <div data-board data-open={chosen ? "" : undefined} className="rounded-lg border bg-card md:grid md:min-h-0 md:flex-1 md:grid-cols-[minmax(280px,5fr)_minmax(0,8fr)] md:grid-rows-[minmax(0,1fr)] md:overflow-hidden">
      <div className={cn("min-w-0 [scrollbar-width:thin] md:overflow-y-auto md:border-e", chosen && "max-md:hidden")}>
        {canTick && (
          <div className="flex flex-wrap items-center gap-2 border-b bg-card px-4 py-2.5 md:sticky md:top-0 md:z-[1]">
            <label className="flex h-9 items-center gap-2.5 text-[15px]">
              <input
                type="checkbox"
                className="size-[18px] accent-primary"
                checked={picked.length === visible.length}
                onChange={() => setTicked(picked.length === visible.length ? new Set() : new Set(visible.map((r) => r.id)))}
              />
              {picked.length > 0 ? fill(t.delivery.selected, { count: picked.length }) : t.delivery.selectAll}
            </label>
            <div className="ms-auto flex items-center gap-1.5">
              {stage === "ship" && (
                <Button
                  className="h-9 px-3"
                  disabled={ready.length === 0}
                  onClick={() =>
                    courier
                      ? confirmBulk(
                          fill(t.courier.send, { courier: courier.label }),
                          fill(t.board.sendAllText, { count: ready.length, courier: courier.label }) +
                            (waiting > 0 ? " " + fill(t.board.sendAllWaiting, { count: waiting }) : ""),
                          () => send(ready),
                        )
                      : confirmBulk(t.board.handedOver, fill(t.board.handOverText, { count: ready.length }) + (waiting > 0 ? " " + fill(t.board.sendAllWaiting, { count: waiting }) : ""), () => move(ready, "SHIPPED"))
                  }
                >
                  {fill(picked.length > 0 ? t.board.sendTicked : t.board.sendAll, { count: ready.length })}
                </Button>
              )}
              {stage === "road" && picked.length > 0 && (
                <Button
                  className="h-9 px-3"
                  onClick={() => confirmBulk(t.delivery.markDelivered, fill(t.board.deliveredText, { count: picked.length }), () => move(picked, "DELIVERED"))}
                >
                  {t.delivery.markDelivered}
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button variant="outline" size="icon" className="size-9" aria-label={t.board.more} title={t.board.more} />}
                >
                  {saving ? <Loader2 className="animate-spin" /> : <Ellipsis />}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  {stage === "road" && courier && (
                    <DropdownMenuItem
                      className="h-10 text-[15px]"
                      onClick={() =>
                        startSaving(async () => {
                          const res = await refreshCourierStatuses().catch(() => ({ ok: false as const }));
                          if (res.ok) toast.success(fill(t.courier.refreshed, { delivered: res.delivered, returned: res.returned }));
                          else toast.error(t.common.error);
                        })
                      }
                    >
                      <RefreshCw className="size-4" />
                      {t.courier.refresh}
                    </DropdownMenuItem>
                  )}
                  {stage === "road" && picked.length > 0 && (
                    <>
                      <DropdownMenuItem className="h-10 text-[15px]" onClick={() => actions.failed(picked)}>
                        {t.board.notDelivered}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        className="h-10 text-[15px]"
                        onClick={() => confirmBulk(t.board.cameBack, fill(t.board.returnedText, { count: picked.length }), () => move(picked, "RETURNED"))}
                      >
                        {t.board.cameBack}
                      </DropdownMenuItem>
                    </>
                  )}
                  {courierLabels.length > 0 && (
                    <DropdownMenuItem className="h-10 text-[15px]" render={<a href={`/delivery/labels?ids=${ids(courierLabels)}`} target="_blank" rel="noreferrer" />}>
                      <Printer className="size-4" />
                      {fill(courier ? t.board.courierLabels : t.courier.printLabels, { count: courierLabels.length })}
                    </DropdownMenuItem>
                  )}
                  {ownLabels.length > 0 && (
                    <DropdownMenuItem className="h-10 text-[15px]" render={<a href={`/print/labels?ids=${ids(ownLabels)}`} target="_blank" rel="noreferrer" />}>
                      <Printer className="size-4" />
                      {fill(t.courier.printLabels, { count: ownLabels.length })}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem className="h-10 text-[15px]" render={<a href={exportHref("xlsx")} download />}>
                    <FileSpreadsheet className="size-4" />
                    {t.delivery.exportExcel}
                  </DropdownMenuItem>
                  <DropdownMenuItem className="h-10 text-[15px]" render={<a href={exportHref("csv")} download />}>
                    <FileSpreadsheet className="size-4" />
                    {t.board.exportCsv}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            {stage === "road" && courier?.syncedAgo && (
              <p className="w-full text-sm text-muted-foreground">{fill(t.courier.syncedAgo, { time: courier.syncedAgo })}</p>
            )}
          </div>
        )}

        {SECTIONS.map((section) => {
          const list = visible.filter((r) => r.section === section);
          if (list.length === 0) return null;
          // One group alone needs no title, except parcels in danger.
          const titled = section !== "main" || visible.some((r) => r.section === "urgent");
          return (
            <section key={section}>
              {titled && (
                <h2 className={cn("border-b bg-muted px-4 py-1.5 text-sm font-medium", section === "urgent" ? "text-negative" : "text-muted-foreground")}>
                  {t.board.sections[section]}
                </h2>
              )}
              <ul>
                {list.map((r) => (
                  <li key={r.id} className={cn("flex border-b", r.id === current.id && "md:bg-hue-soft")}>
                    {canTick && (
                      <label className="flex w-11 shrink-0 cursor-pointer items-start justify-center pt-4">
                        <input
                          type="checkbox"
                          className="size-[18px] accent-primary"
                          checked={ticked.has(r.id)}
                          onChange={() =>
                            setTicked((s) => {
                              const next = new Set(s);
                              if (!next.delete(r.id)) next.add(r.id);
                              return next;
                            })
                          }
                          aria-label={fill(t.board.tick, { name: r.customerName })}
                        />
                      </label>
                    )}
                    <button
                      type="button"
                      onClick={() => open(r.id)}
                      aria-current={r.id === current.id || undefined}
                      className={cn(
                        "min-w-0 flex-1 py-3 pe-4 text-start outline-none focus-visible:bg-muted",
                        !canTick && "ps-4",
                        r.id !== current.id && "hover:bg-muted",
                      )}
                    >
                      <span className="flex items-baseline justify-between gap-3">
                        <bdi className="truncate text-base font-semibold">{r.customerName || t.abandoned.noName}</bdi>
                        <span className="shrink-0 text-[15px] font-medium tabular-nums">{formatDZD(r.total, locale)}</span>
                      </span>
                      <span className="mt-0.5 flex items-baseline justify-between gap-3 text-sm text-muted-foreground">
                        <span className="truncate">
                          <Parts of={[...r.items.map((i) => (i.quantity > 1 ? `${i.name} ×${i.quantity}` : i.name)), r.wilaya]} />
                        </span>
                        <span className="shrink-0 tabular-nums">{r.time}</span>
                      </span>
                      <RowTag row={r} needDesk={stage === "ship" && !!courier && needsDesk(r)} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <div className={cn("min-w-0", !chosen && "max-md:hidden")}>
          {/* key: a fresh note for every order */}
          <OrderDetail
            key={current.id}
            row={current}
            stage={stage}
            base={base}
            caller={caller}
            courier={courier}
            editor={editor && editor.orderId === current.id && params.get("edit") === "1" ? editor : null}
            actions={actions}
            onSkip={skip}
            onBack={back}
          />
      </div>

      <AlertDialog open={ask !== null} onOpenChange={(o) => !o && setAsk(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{ask?.title}</AlertDialogTitle>
            <AlertDialogDescription>{ask?.text}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                ask?.run();
                setAsk(null);
              }}
            >
              {ask?.title}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** The courier needs the exact pickup desk. */
const needsDesk = (r: BoardRow) => r.deliveryType === "DESK" && !r.stopDesk;

/** At most one short reason per line: the one that changes how you handle the order. */
function RowTag({ row, needDesk }: { row: BoardRow; needDesk: boolean }) {
  const { t } = useI18n();
  const h = row.history;
  const f = row.flags;
  const tag: { tone: "bad" | "warn" | "good"; text: string } | null = h.blacklisted
    ? { tone: "bad", text: t.risk.blacklisted }
    : row.short || row.needsChoice
      ? row.short
        ? { tone: "bad", text: row.status === "CONFIRMED" ? t.board.short : t.stock.soldOut }
        : { tone: "warn", text: t.board.needsChoice }
      : needDesk
      ? { tone: "warn", text: t.courier.chooseDesk }
      : h.returned > 0
        ? { tone: "bad", text: fill(t.board.history.returned, { count: h.returned }) }
        : f.duplicate
          ? { tone: "warn", text: t.orders.duplicate }
          : f.fastFill || f.sharedDevice
            ? { tone: "warn", text: t.board.maybeFake }
            : f.addressCheck
              ? { tone: "warn", text: t.orders.addressCheck }
              : row.section === "urgent" && row.courierStatus
                ? { tone: "warn", text: row.courierStatus }
                : row.status === "CALLBACK" && row.section === "main"
                  ? { tone: "warn", text: t.board.callbackDue }
                  : row.attempts > 0 && row.status !== "CONFIRMED" && row.section !== "later"
                    ? { tone: "warn", text: fill(t.rescue.noAnswerTimes, { count: row.attempts }) }
                    : h.delivered > 0
                      ? { tone: "good", text: fill(t.board.history.delivered, { count: h.delivered }) }
                      : null;
  if (!tag) return null;
  return (
    <span
      className={cn(
        "mt-1.5 inline-block max-w-full truncate rounded px-2 text-[13px] leading-6 font-medium",
        tag.tone === "bad"
          ? "bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]"
          : tag.tone === "warn"
            ? "bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]"
            : "bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]",
      )}
    >
      {tag.text}
    </span>
  );
}
