import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/auth";
import { boardHref } from "../board/types";

/** Moved to the order screen ("To send" and "On the road"). Kept for old links. */
export default async function DeliveryPage({ searchParams }: PageProps<"/delivery">) {
  await requireOwner();
  const { tab } = await searchParams;
  if (tab === "DELIVERED" || tab === "RETURNED") redirect(`/orders?status=${tab}`);
  redirect(boardHref("/todo", tab === "SHIPPED" ? "road" : "ship"));
}
