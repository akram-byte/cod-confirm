import type { Metadata } from "next";
import { TopBar } from "@/components/top-bar";
import { SideBar } from "@/components/side-bar";
import { AccessBanner } from "@/components/access-banner";
import { BottomBar } from "@/components/bottom-bar";
import { requireStaff } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { db } from "@/lib/db";
import { countToCall } from "@/lib/today-counts";

// Installable on a phone.
export const metadata: Metadata = { manifest: "/manifest.webmanifest" };

export default async function DashboardLayout({ children }: LayoutProps<"/">) {
  // The login check runs alongside the reads (one database round trip instead of two);
  // nothing is shown until it passes.
  const [role, settings, toCall] = await Promise.all([
    requireStaff(),
    db.settings.findUnique({ where: { id: 1 }, select: { storeName: true } }),
    countToCall(),
  ]);
  // Owner-only pages are kept from the caller login by src/proxy.ts and requireOwner() in their actions.
  const caller = role === "caller";
  const storeName = settings?.storeName ?? "";

  return (
    // The page is the only thing that scrolls; the menu and the top line stay.
    <div data-shell className={cn("min-h-svh bg-background md:flex", !caller && "max-md:[--menu-height:4rem]")}>
      {!caller && <SideBar storeName={storeName} toCall={toCall} />}
      <div className="md:min-w-0 md:flex-1">
        <TopBar storeName={storeName} caller={caller} />
        <main className="px-4 pt-3 pb-[calc(var(--menu-height,0px)+env(safe-area-inset-bottom)+1.25rem)] md:px-6 md:pt-6 md:pb-10 xl:px-8">
          <AccessBanner />
          {children}
        </main>
      </div>
      {/* The caller has a single screen: no menu. */}
      {!caller && <BottomBar storeName={storeName} toCall={toCall} />}
    </div>
  );
}
