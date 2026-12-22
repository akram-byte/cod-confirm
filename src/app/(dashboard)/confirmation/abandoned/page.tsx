import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { boardHref } from "../../board/types";

/** Moved: people who left the order form are in "To call". Kept for old links. */
export default async function AbandonedPage() {
  const role = await requireStaff();
  redirect(boardHref(role === "owner" ? "/todo" : "/confirmation", "call"));
}
