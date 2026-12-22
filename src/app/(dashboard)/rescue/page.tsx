import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { boardHref } from "../board/types";

/** Moved: parcels to save are at the top of "On the road". Kept for old links. */
export default async function RescuePage() {
  const role = await requireStaff();
  redirect(boardHref(role === "owner" ? "/todo" : "/confirmation", "road"));
}
