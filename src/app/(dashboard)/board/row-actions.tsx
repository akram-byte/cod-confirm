"use client";

import Link from "next/link";
import { Ellipsis } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import { cn } from "@/lib/utils";
import type { Actions } from "./detail";
import type { BoardRow, CourierInfo, Stage } from "./types";

export type AskFor = (row: BoardRow, kind: "callback" | "cancel") => void;
type More = { label: string; run: () => void; bad?: boolean };

/** Computer: the next step of an order, done from its line. The full order opens on a click beside. */
export function RowActions({
  row,
  stage,
  caller,
  courier,
  actions,
  askFor,
  onOpen,
}: {
  row: BoardRow;
  stage: Exclude<Stage, "money">;
  caller: boolean;
  courier: CourierInfo;
  actions: Actions;
  askFor: AskFor;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  const main = "h-9 px-3 text-sm border-hue-track bg-hue-soft text-hue-ink hover:bg-hue-track hover:text-hue-ink dark:bg-hue-soft dark:hover:bg-hue-track";
  const side = "h-9 px-3 text-sm";
  const button = (label: string, run: () => void, first = false) => (
    <Button variant="outline" className={first ? main : side} onClick={run}>
      {label}
    </Button>
  );

  let shown: React.ReactNode;
  let more: More[] = [];
  if (row.kind === "draft") {
    shown = (
      <>
        <Link href={`/orders/new?draft=${row.id}`} className={cn(buttonVariants({ variant: "outline" }), main)}>
          {t.abandoned.createOrder}
        </Link>
      </>
    );
    more = [
      { label: t.confirm.outcomes.NO_ANSWER, run: () => actions.draft(row, "NO_ANSWER") },
      { label: t.abandoned.notInterested, run: () => actions.draft(row, "DISMISSED"), bad: true },
    ];
  } else if (stage === "call") {
    shown = (
      <>
        {button(t.board.confirmShort, () => actions.call(row, "CONFIRMED", ""), true)}
        {button(t.confirm.outcomes.NO_ANSWER, () => actions.call(row, "NO_ANSWER", ""))}
      </>
    );
    more = [
      { label: t.board.later, run: () => askFor(row, "callback") },
      { label: t.board.cancelOrder, run: () => askFor(row, "cancel"), bad: true },
    ];
  } else if (stage === "ship") {
    const handOver = () => actions.move([row], "SHIPPED");
    if (courier && row.deliveryType === "DESK" && !row.stopDesk) shown = button(t.courier.chooseDesk, onOpen, true);
    else shown = courier ? button(fill(t.courier.send, { courier: courier.label }), () => actions.send([row]), true) : button(t.board.handedOver, handOver, true);
    if (courier) more = [{ label: t.board.handedOver, run: handOver }];
  } else if (row.section === "urgent") {
    shown = (
      <>
        {button(t.rescue.results.WILL_RECEIVE, () => actions.rescue(row, "WILL_RECEIVE", ""), true)}
        {button(t.rescue.results.NO_ANSWER, () => actions.rescue(row, "NO_ANSWER", ""))}
      </>
    );
    more = [
      ...(!caller && !row.viaCourier ? [{ label: t.delivery.markDelivered, run: () => actions.move([row], "DELIVERED") }] : []),
      { label: t.rescue.results.REFUSED, run: () => actions.rescue(row, "REFUSED", ""), bad: true },
      ...(!caller && !row.viaCourier ? [{ label: t.board.cameBack, run: () => actions.move([row], "RETURNED"), bad: true }] : []),
    ];
  } else {
    shown = (
      <>
        {button(t.delivery.markDelivered, () => actions.move([row], "DELIVERED"), !row.viaCourier)}
        {button(t.board.notDelivered, () => actions.failed([row]))}
      </>
    );
    more = [{ label: t.board.cameBack, run: () => actions.move([row], "RETURNED"), bad: true }];
  }

  return (
    <div className="relative z-[1] flex items-center justify-end gap-1.5 max-md:hidden">
      {shown}
      {more.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="size-9 text-muted-foreground" aria-label={fill(t.board.moreFor, { name: row.customerName || row.phone })} />}>
            <Ellipsis />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {more.map((m) => (
              <DropdownMenuItem key={m.label} variant={m.bad ? "destructive" : "default"} className="h-10 text-[15px]" onClick={m.run}>
                {m.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <span className="w-9" />
      )}
    </div>
  );
}
