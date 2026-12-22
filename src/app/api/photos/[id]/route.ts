import type { NextRequest } from "next/server";
import { db } from "@/lib/db";

/** GET /api/photos/<id> (add ?s for the small one). Public: the order page shows them. A photo never changes, so it is cached for good. */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/photos/[id]">) {
  const { id } = await params;
  const small = request.nextUrl.searchParams.has("s");
  const photo = await db.productPhoto.findUnique({ where: { id }, select: { type: true, data: !small, thumb: small } });
  const bytes = photo && (small ? photo.thumb : photo.data);
  if (!photo || !bytes) return new Response(null, { status: 404 });
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": photo.type,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
