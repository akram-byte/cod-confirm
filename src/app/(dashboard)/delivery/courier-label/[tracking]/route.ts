import { isOwner } from "@/lib/auth";
import { courierLabel } from "@/lib/courier";

/** GET /delivery/courier-label/<tracking> → the courier's label PDF, for couriers whose label URL needs our keys (EcoTrack, Noest). */
export async function GET(_request: Request, { params }: { params: Promise<{ tracking: string }> }) {
  if (!(await isOwner())) return new Response("Unauthorized", { status: 401 });
  const { tracking } = await params;
  try {
    const pdf = await courierLabel(tracking); // only parcels of this store
    if (!pdf) return new Response("Not found", { status: 404 });
    if (String.fromCharCode(...pdf.slice(0, 4)) !== "%PDF") throw new Error("not a PDF");
    return new Response(pdf as BodyInit, {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="label-${tracking}.pdf"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    console.error("courier label failed", tracking, e);
    return new Response("Label unavailable", { status: 502 });
  }
}
