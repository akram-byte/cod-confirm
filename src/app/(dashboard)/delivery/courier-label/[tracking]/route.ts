import { isOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { ecotrackLabel } from "@/lib/courier/ecotrack";

/** GET /delivery/courier-label/<tracking> → the EcoTrack courier's label PDF (its URL needs our token). */
export async function GET(_request: Request, { params }: { params: Promise<{ tracking: string }> }) {
  if (!(await isOwner())) return new Response("Unauthorized", { status: 401 });
  const { tracking } = await params;
  // Only parcels of this store.
  const order = await db.order.findFirst({ where: { trackingNumber: tracking, courier: "ecotrack" }, select: { id: true } });
  if (!order) return new Response("Not found", { status: 404 });
  try {
    const pdf = await ecotrackLabel(tracking);
    if (String.fromCharCode(...pdf.slice(0, 4)) !== "%PDF") throw new Error("not a PDF");
    return new Response(pdf as BodyInit, {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="label-${tracking}.pdf"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    console.error("courier label failed", tracking, e);
    return new Response("Label unavailable", { status: 502 });
  }
}
