import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth";
import { getDictionary } from "@/i18n/server";
import { OrdersBoard } from "../board/orders-board";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.nav.today };
}

/** Every order that waits for something, from the first call to the courier's money. */
export default async function TodoPage({ searchParams }: PageProps<"/todo">) {
  const [, sp] = await Promise.all([requireOwner(), searchParams]);
  return <OrdersBoard sp={sp} />;
}
