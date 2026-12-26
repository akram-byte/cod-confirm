"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner, requireStaff } from "@/lib/auth";
import {
  ORDER_STATUSES,
  createOrder,
  fieldErrors,
  findDuplicate,
  staffOrderSchema,
  setOrderStatus,
  updateOrder,
  type FieldErrors,
} from "@/lib/orders";

export type SaveOrderState =
  | { ok: true; id: string; number?: number }
  | { ok: false; errors?: FieldErrors & { deliveryFee?: string }; duplicateOf?: number; error?: "unknown" | "notFound" };

const feeSchema = z.coerce.number().int().min(0).max(100_000);

function parse(formData: FormData) {
  let lines: unknown = null;
  try {
    lines = JSON.parse(String(formData.get("lines")));
  } catch {} // refused below
  return staffOrderSchema.safeParse({
    lines,
    customerName: formData.get("customerName"),
    phone: formData.get("phone"),
    wilayaCode: formData.get("wilayaCode"),
    communeId: formData.get("communeId"),
    deliveryType: formData.get("deliveryType"),
    address: formData.get("address") ?? "",
    note: formData.get("note") ?? "",
  });
}

/** Create (id = null) or update an order from the dashboard. */
export async function saveOrder(id: string | null, formData: FormData, force: boolean): Promise<SaveOrderState> {
  // The caller login may add an order, or correct one still waiting for a call. Never one already
  // confirmed, shipped or closed.
  const callableOnly = (await requireStaff()) !== "owner";
  const parsed = parse(formData);
  const fee = feeSchema.safeParse(formData.get("deliveryFee"));
  if (!parsed.success || !fee.success) {
    return {
      ok: false,
      errors: { ...(parsed.success ? {} : fieldErrors(parsed.error)), ...(fee.success ? {} : { deliveryFee: "deliveryFee" }) },
    };
  }

  try {
    if (!id && !force) {
      const dup = await findDuplicate(parsed.data.phone, parsed.data.lines.map((l) => l.productId));
      if (dup) return { ok: false, duplicateOf: dup.number };
    }
    const result = id
      ? await updateOrder(id, parsed.data, fee.data, { callableOnly })
      : await createOrder(parsed.data, "MANUAL", { feeOverride: fee.data });
    if ("error" in result) {
      if (result.error === "notFound") return { ok: false, error: "notFound" };
      const field = result.error === "product" ? "productId" : result.error === "commune" ? "communeId" : "wilayaCode";
      return { ok: false, errors: { [field]: result.error } };
    }
    revalidatePath("/", "layout");
    return "number" in result ? { ok: true, id: result.id, number: result.number } : { ok: true, id: id! };
  } catch (e) {
    console.error("save order failed", e);
    return { ok: false, error: "unknown" };
  }
}

export async function changeOrderStatus(id: string, status: string) {
  await requireOwner();
  const parsed = z.enum(ORDER_STATUSES).safeParse(status);
  if (!parsed.success) return { ok: false };
  try {
    await setOrderStatus(id, parsed.data);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    console.error("change status failed", e);
    return { ok: false };
  }
}
