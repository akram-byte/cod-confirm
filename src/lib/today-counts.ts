import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { queueWhere } from "@/lib/confirmation";
import { getAbandoned } from "@/lib/drafts";
import { countRescue } from "@/lib/rescue";
import { priceFor } from "@/lib/variants";

// Totals shown by the menu and the order board.
// cache() runs each once per page load, so the layout and the page share one query.

const toCall = cache(() => db.order.aggregate({ where: queueWhere(), _count: { _all: true }, _sum: { total: true } }));

export const abandonedDrafts = cache(() => getAbandoned());

export const countToRescue = cache(() => countRescue());

/** Everyone waiting for a call: orders to confirm and people who left the order form. */
export async function countToCall() {
  const [orders, drafts] = await Promise.all([toCall(), abandonedDrafts()]);
  return orders._count._all + drafts.length;
}

export type StageTotal = { count: number; value: number };

/** Orders and money waiting in each stage, from the first call to the courier's payment. */
export async function stageTotals(): Promise<Record<"call" | "ship" | "road" | "money", StageTotal>> {
  const sum = { _count: { _all: true }, _sum: { total: true, deliveryFee: true, returnCost: true } } as const;
  const [orders, drafts, ship, road, delivered, returned] = await Promise.all([
    toCall(),
    abandonedDrafts(),
    db.order.aggregate({ where: { status: "CONFIRMED" }, ...sum }),
    db.order.aggregate({ where: { status: "SHIPPED" }, ...sum }),
    db.order.aggregate({ where: { status: "DELIVERED", payoutId: null }, ...sum }),
    db.order.aggregate({ where: { status: "RETURNED", payoutId: null }, ...sum }),
  ]);
  return {
    call: {
      count: orders._count._all + drafts.length,
      value: (orders._sum.total ?? 0) + drafts.reduce((s, d) => s + priceFor(d.product.price, d.product.offers, d.quantity), 0),
    },
    ship: { count: ship._count._all, value: ship._sum.total ?? 0 },
    road: { count: road._count._all, value: road._sum.total ?? 0 },
    // Same estimate as the courier money page: what was collected, minus delivery and return fees.
    money: {
      count: delivered._count._all + returned._count._all,
      value: (delivered._sum.total ?? 0) - (delivered._sum.deliveryFee ?? 0) - (returned._sum.returnCost ?? 0),
    },
  };
}
