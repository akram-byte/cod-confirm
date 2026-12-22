import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { getDictionary } from "@/i18n/server";
import { OrdersBoard } from "../board/orders-board";
import { boardHref } from "../board/types";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.nav.today };
}

/** The caller login's home. The owner's old links (Telegram, bookmarks) open the same order on "/todo". */
export default async function ConfirmationPage({ searchParams }: PageProps<"/confirmation">) {
  const [role, sp] = await Promise.all([requireStaff(), searchParams]);
  if (role === "owner") redirect(boardHref("/todo", "call", typeof sp.id === "string" ? sp.id : null));
  return <OrdersBoard sp={sp} caller />;
}
