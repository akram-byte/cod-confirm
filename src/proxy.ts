import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, callerMayOpen, verifySession } from "@/lib/session-token";
import { getAccess } from "@/lib/access";

const ACCESS_ENDED_PATH = "/access-ended";

// Optimistic check only (signature + expiry). The real check, against the
// database, is requireOwner() in the dashboard layout and server actions.
// The login page redirects signed-in owners itself (avoids a redirect loop
// when an old cookie survives a password change).
const PUBLIC_PATHS = ["/login", "/order", "/track", "/landing"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));
  if (isPublic) return NextResponse.next();

  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  if (!session) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  // Trial or paid period over: lock the dashboard (pages, exports and server actions).
  // The public order form above stays open.
  if (getAccess().state === "ended" && pathname !== ACCESS_ENDED_PATH) {
    return NextResponse.redirect(new URL(ACCESS_ENDED_PATH, request.url));
  }
  // The caller login only sees the calling screens (no money, stats or settings).
  // Server actions check the role again on their own.
  if (session.role === "caller" && pathname !== ACCESS_ENDED_PATH && !callerMayOpen(pathname)) {
    return NextResponse.redirect(new URL("/confirmation", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
