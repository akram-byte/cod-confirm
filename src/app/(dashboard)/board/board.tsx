"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Ellipsis, FileSpreadsheet, Loader2, MessageCircle, Phone, Printer, RefreshCw } from "lucide-react";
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
import { CallbackDialog, CancelDialog } from "./call-dialogs";
import { OrderDetail, type Actions, type BoardEditor } from "./detail";
import { RowActions } from "./row-actions";
import { WaitTime, isFresh, useNow } from "./wait-time";
import { boardHref, joinText, spacedPhone, type BoardRow, type CourierInfo, type Section, type Stage } from "./types";

/** A second click this soon was meant for the order that just left, not for the next one. */
const DOUBLE_CLICK_MS = 500;
/** Lines of a group shown at first; the others are one click away. */
const PHONE_ROWS = 8;
const ROWS = 12;
/** New orders show up by themselves while the screen is in view. */
const REFRESH_MS = 60_000;
const SECTIONS: Section[] = ["urgent", "main", "drafts", "later"];

type Reply = { ok: boolean; error?: string };

/**
 * The list of a stage, with the next step of each order on its line. Everything is already loaded: opening an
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
  hint,
}: {
  rows: BoardRow[];
  stage: Exclude<Stage, "money">;
  base: string;
  caller: boolean;
  courier: CourierInfo;
  editor: BoardEditor | null;
  /** When customers answer best. */
  hint: string | null;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const [hidden, setHidden] = useState<ReadonlyMap<string, number>>(new Map());
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [saving, startSaving] = useTransition();
  const [ask, setAsk] = useState<{ title: string; text: string; run: () => void } | null>(null);
  const [askFor, setAskFor] = useState<{ row: BoardRow; kind: "callback" | "cancel" } | null>(null);
  const [goTo, setGoTo] = useState<string | null>(null);
  // Handled since this screen was opened: the phone shows how far the round of calls is.
  const [handled, setHandled] = useState(0);
  const [unfolded, setUnfolded] = useState<ReadonlySet<Section>>(new Set());
  const lastAct = useRef(0);
  const listY = useRef(0);

  // Hidden only while the row is as it was when clicked: a change saved on the server shows it again.
  const visible = useMemo(() => rows.filter((r) => hidden.get(r.id) !== r.v), [rows, hidden]);
  // The address follows a moment after an action, so the next order comes from `goTo` until then.
  const urlId = params.get("id");
  const chosen = visible.find((r) => r.id === urlId) ?? (urlId ? visible.find((r) => r.id === goTo) : undefined);
  const picked = visible.filter((r) => ticked.has(r.id));
  const canTick = !caller && stage !== "call";
  const now = useNow();
  // Just arrived: the best moment to call, so they are offered first although the list is oldest first.
  const fresh = now === null ? [] : visible.filter((r) => isFresh(r, now));

  // Calls: look for new orders every minute and when the seller comes back to the tab. Not in the middle of an action.
  const busy = saving || ask !== null || askFor !== null || params.get("edit") === "1";
  useEffect(() => {
    if (stage !== "call" || busy) return;
    let stopped = false;
    // A refresh that fails makes the browser leave the page (and a note being typed), so the connection is tried first.
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      const online = await fetch("/icon.svg", { method: "HEAD", cache: "no-store" }).then((r) => r.ok, () => false);
      if (online && !stopped) router.refresh();
    };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [stage, busy, router]);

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
      setHandled((n) => n + targets.length);
      navigator.vibrate?.(20);
      if (wasOpen) open(next?.id ?? null);
      startSaving(async () => {
        const reply = await save().catch(() => null);
        if (reply?.ok) return done(reply);
        if (reply?.error === "notCallable" || reply?.error === "notFound") {
          toast.info(t.confirm.notCallable);
          return router.refresh();
        }
        show(ids);
        setHandled((n) => Math.max(0, n - ids.length));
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
            setHandled((n) => Math.max(0, n - 1));
            toast.success(t.board.undone);
            // Back into the order when it was handled in its panel; from the list, the line simply returns.
            const inPanel = !!new URLSearchParams(window.location.search).get("id");
            router.push(boardHref(base, stage, inPanel || window.innerWidth < 768 ? backTo : null), { scroll: false });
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

  const [skip, previous] = useMemo(() => {
    if (!chosen || visible.length < 2) return [null, null];
    const at = visible.indexOf(chosen);
    const to = (step: number) => () => open(visible[(at + step + visible.length) % visible.length].id);
    return [to(1), to(-1)];
  }, [chosen, visible, open]);

  const back = useCallback(() => {
    open(null);
  }, [open]);

  // Computer: the order panel takes the focus, Escape closes it and the focus goes back to where it was.
  const sheet = useRef<HTMLDivElement>(null);
  const isOpen = !!chosen;
  useEffect(() => {
    if (!isOpen) return;
    const from = document.activeElement as HTMLElement | null;
    sheet.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if ((e.target as HTMLElement).closest("input, textarea, select, [role=menu], [role=dialog], [role=alertdialog]")) return;
      open(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      from?.focus({ preventScroll: true });
    };
  }, [isOpen, open]);

  if (visible.length === 0) {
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
    <div data-board data-open={chosen ? "" : undefined} className="rounded-lg border bg-card shadow-(--lift) max-md:data-open:rounded-none max-md:data-open:border-0">
      <div className={cn("min-w-0", chosen && "max-md:hidden")}>
        {stage === "call" && (
          <div className="flex items-center justify-between gap-4 border-b px-4 py-2.5">
            {fresh.length > 0 ? (
              <button
                type="button"
                onClick={() => open(fresh[0].id)}
                className="min-h-9 rounded-md text-start text-[15px] font-medium text-positive underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                {fill(t.board.fresh, { count: fresh.length })}
              </button>
            ) : (
              <p className="text-sm text-muted-foreground">{hint ?? t.board.howTo}</p>
            )}
            <Button className="h-9 px-3 max-md:hidden" onClick={() => open(visible[0].id)}>
              <Phone className="size-4" />
              {fill(t.board.startCalls, { count: visible.length })}
            </Button>
          </div>
        )}
        {canTick && (
          <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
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
                          if (!res.ok) return void toast.error(t.common.error);
                          toast.success(fill(t.courier.refreshed, { delivered: res.delivered, returned: res.returned }));
                          if (res.unreachable.length > 0) toast.warning(fill(t.courier.unreachable, { couriers: res.unreachable.join(", ") }));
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
                {(unfolded.has(section) ? list : list.slice(0, ROWS)).map((r, i) => (
                  <li
                    key={r.id}
                    className={cn(
                      "relative flex items-center border-b hover:bg-muted md:grid md:gap-x-4 md:px-4 md:py-2.5",
                      // Tablet and small laptop: the product goes under the name, the total under the phone.
                      canTick
                        ? "md:grid-cols-[1.125rem_minmax(0,1fr)_9.75rem_18.5rem] xl:grid-cols-[1.125rem_minmax(0,1fr)_9.75rem_minmax(0,1fr)_6rem_18.5rem]"
                        : "md:grid-cols-[minmax(0,1fr)_9.75rem_18.5rem] xl:grid-cols-[minmax(0,1fr)_9.75rem_minmax(0,1fr)_6rem_18.5rem]",
                      "md:max-xl:gap-x-3",
                      i >= PHONE_ROWS && !unfolded.has(section) && "max-md:hidden",
                      r.id === chosenId && "bg-hue-soft hover:bg-hue-soft",
                    )}
                  >
                    {canTick && (
                      <label className="relative z-[1] flex shrink-0 cursor-pointer items-center justify-center max-md:w-11 max-md:self-stretch">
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
                    {/* The whole line opens the order; the buttons sit above this. */}
                    <button
                      type="button"
                      onClick={() => open(r.id)}
                      aria-current={r.id === chosenId || undefined}
                      className={cn("min-w-0 flex-1 text-start outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset max-md:py-2.5 max-md:pe-3", !canTick && "max-md:ps-4")}
                    >
                      <span className="flex items-baseline justify-between gap-3">
                        <bdi className="truncate text-base font-semibold md:text-[15px]">{r.customerName || t.abandoned.noName}</bdi>
                        <span className="shrink-0 text-[15px] font-medium tabular-nums md:hidden">{formatDZD(r.total, locale)}</span>
                      </span>
                      <span className="mt-0.5 flex items-center justify-between gap-3 text-sm text-muted-foreground">
                        {/* dir="auto": a French name on the Arabic screen is cut at its end, not at its start. */}
                        <span dir="auto" className="truncate xl:hidden">
                          {joinText([...r.items.map(itemText), r.wilaya], locale)}
                        </span>
                        <span className="flex shrink-0 gap-2 tabular-nums">
                          {r.number !== null && <bdi className="max-xl:hidden">#{r.number}</bdi>}
                          <WaitTime row={r} now={now} />
                        </span>
                        {/* Computer: "choose the desk" is already the button of the line. */}
                        <span className="min-w-0 flex-1 max-xl:hidden">
                          <RowTag row={r} needDesk={false} />
                        </span>
                      </span>
                      <span className="xl:hidden">
                        <RowTag row={r} needDesk={stage === "ship" && !!courier && needsDesk(r)} />
                      </span>
                    </button>
                    <span className="relative z-[1] flex flex-wrap items-center max-md:hidden">
                      <a href={`tel:${r.phone}`} dir="ltr" className="rounded-md text-[15px] tabular-nums underline-offset-4 outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                        {spacedPhone(r.phone)}
                      </a>
                      <a href={r.whatsapp} target="_blank" rel="noreferrer" title={t.confirm.whatsapp} aria-label={`${t.confirm.whatsapp} ${r.customerName}`} className="ms-1 grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-secondary hover:text-primary focus-visible:ring-2 focus-visible:ring-ring">
                        <MessageCircle className="size-4" />
                      </a>
                      <span className="w-full text-[15px] font-semibold tabular-nums xl:hidden">{formatDZD(r.total, locale)}</span>
                    </span>
                    <span className="min-w-0 max-xl:hidden">
                      <span dir="auto" className="block truncate text-[15px] rtl:text-right">
                        {joinText(r.items.map(itemText), locale)}
                      </span>
                      <bdi className="block truncate text-start text-sm text-muted-foreground">{r.wilaya}</bdi>
                    </span>
                    <span className="text-end text-[15px] font-semibold tabular-nums max-xl:hidden">{formatDZD(r.total, locale)}</span>
                    <RowActions row={r} stage={stage} caller={caller} courier={courier} actions={actions} askFor={(row, kind) => setAskFor({ row, kind })} onOpen={() => open(r.id)} />
                    {(stage === "call" || section === "urgent") && (
                      <a href={`tel:${r.phone}`} aria-label={`${t.confirm.call} ${r.customerName}`} className="relative z-[1] me-3 grid size-11 shrink-0 place-items-center rounded-full bg-hue-soft text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-hue-track md:hidden">
                        <Phone className="size-5" />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
              {list.length > PHONE_ROWS && !unfolded.has(section) && (
                <button
                  type="button"
                  onClick={() => setUnfolded((s) => new Set([...s, section]))}
                  className={cn("h-12 w-full border-b text-[15px] font-medium text-primary outline-none hover:bg-muted focus-visible:bg-muted", list.length <= ROWS && "md:hidden")}
                >
                  {fill(t.common.showAll, { count: list.length })}
                </button>
              )}
            </section>
          );
        })}
        {/* Phone: one tap opens the first order, then each answer brings the next one. */}
        {stage === "call" && (
          <div className="sticky z-[2] bottom-[calc(var(--menu-height,0px)+env(safe-area-inset-bottom))] rounded-b-lg bg-card p-3 md:hidden">
            <Button className="h-12 w-full text-[17px] font-semibold" onClick={() => open(visible[0].id)}>
              <Phone className="size-5" />
              {fill(t.board.startCalls, { count: visible.length })}
            </Button>
          </div>
        )}
      </div>

      {chosen && (
        <>
          {/* Computer: the order opens over the list, at the edge of the window. Phone: it is the screen. */}
          <button type="button" tabIndex={-1} aria-label={t.common.close} onClick={back} className="fixed inset-0 z-30 cursor-default bg-foreground/15 max-md:hidden dark:bg-black/50" />
          <div ref={sheet} tabIndex={-1} className="sheet-in outline-none md:fixed md:inset-y-0 md:end-0 md:z-40 md:w-[min(32rem,100vw)] md:bg-card md:shadow-(--lift-panel)">
            {/* key: a fresh note for every order */}
            <OrderDetail
              key={chosen.id}
              row={chosen}
              stage={stage}
              base={base}
              caller={caller}
              courier={courier}
              editor={editor && editor.orderId === chosen.id && params.get("edit") === "1" ? editor : null}
              actions={actions}
              onSkip={skip}
              onPrevious={previous}
              progress={{ done: handled, total: handled + visible.length }}
              onBack={back}
            />
          </div>
        </>
      )}

      <CallbackDialog
        open={askFor?.kind === "callback"}
        onOpenChange={(o) => !o && setAskFor(null)}
        pending={false}
        onPick={(callbackAt) => {
          setAskFor(null);
          actions.call(askFor!.row, "CALLBACK", "", { callbackAt });
        }}
      />
      <CancelDialog
        open={askFor?.kind === "cancel"}
        onOpenChange={(o) => !o && setAskFor(null)}
        pending={false}
        onPick={(reason) => {
          setAskFor(null);
          actions.call(askFor!.row, "CANCELLED", "", { reason });
        }}
      />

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

const itemText = (i: BoardRow["items"][number]) => (i.quantity > 1 ? `${i.name} ×${i.quantity}` : i.name);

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
      dir="auto"
      className={cn(
        "inline-block max-w-full truncate rounded px-1.5 align-middle text-[13px] leading-5 font-medium max-xl:mt-1.5",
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
