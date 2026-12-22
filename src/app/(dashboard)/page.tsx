import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth";
import { db } from "@/lib/db";
import { telegramEnabled } from "@/lib/telegram";
import { envCourierName } from "@/lib/courier/config";
import { getDictionary } from "@/i18n/server";
import { OrdersBoard } from "./board/orders-board";
import { SetupList, type SetupStep } from "./setup-list";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary();
  return { title: t.nav.orders };
}

/** Steps of the get-started checklist, or null once it is hidden or finished. */
async function setupSteps(): Promise<SetupStep[] | null> {
  const s = await db.settings.findUnique({
    where: { id: 1 },
    select: { setupHidden: true, storeName: true, feesCheckedAt: true, courier: true, telegramChatId: true },
  });
  if (!s || s.setupHidden) return null;
  const [products, orders] = await Promise.all([db.product.count({ where: { active: true } }), db.order.count()]);
  const steps: SetupStep[] = [
    { key: "name", done: !!s.storeName, href: "/settings?tab=store" },
    { key: "product", done: products > 0, href: "/products" },
    { key: "fees", done: !!s.feesCheckedAt, href: "/settings?tab=delivery" },
    { key: "courier", done: !!(s.courier || envCourierName()), href: "/settings?tab=delivery" },
    ...(telegramEnabled() ? [{ key: "telegram" as const, done: !!s.telegramChatId, href: "/settings?tab=messages" }] : []),
    { key: "order", done: orders > 0, href: "/orders/new" },
  ];
  return steps.every((x) => x.done) ? null : steps;
}

// The home screen is the work itself: every order, from the first call to the money.
export default async function HomePage({ searchParams }: PageProps<"/">) {
  await requireOwner();
  const [sp, setup] = await Promise.all([searchParams, setupSteps()]);
  return (
    <>
      {setup && <SetupList steps={setup} />}
      <OrdersBoard sp={sp} />
    </>
  );
}
