import type { Metadata } from "next";
import { TopBar } from "@/components/top-bar";
import { AccessBanner } from "@/components/access-banner";
import { SectionTabs } from "@/components/section-tabs";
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

  return (
    <div className={cn("min-h-svh bg-background", !caller && "[--menu-height:4rem]")}>
      <TopBar storeName={settings?.storeName ?? ""} toCall={toCall} caller={caller} />
      {/* The order screen ([data-board]) fills the window on a computer: its two sides scroll on their own. */}
      <main className="mx-auto w-full max-w-[1320px] px-4 pt-3 pb-24 md:px-8 md:pt-4 md:pb-12 md:has-data-board:flex md:has-data-board:h-[calc(100dvh-3.5rem)] md:has-data-board:min-h-[560px] md:has-data-board:flex-col md:has-data-board:pb-5">
        <AccessBanner />
        <SectionTabs caller={caller} />
        {children}
      </main>
      {/* The caller has a single screen: no menu. */}
      {!caller && <BottomBar toCall={toCall} />}
    </div>
  );
}
