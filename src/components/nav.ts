import { Boxes, ChartNoAxesColumn, Package, ReceiptText, Settings, type LucideIcon } from "lucide-react";

export type GroupKey = "orders" | "products" | "stock" | "profit" | "settings";
export type TabKey = "today" | "allOrders" | "customers" | "products" | "stock" | "stats" | "cash" | "settings";

/** Four places and the settings. Pages that belong together are tabs inside one place. */
export const NAV: { key: GroupKey; href: string; icon: LucideIcon; tabs: { key: TabKey; href: string }[] }[] = [
  {
    key: "orders",
    href: "/",
    icon: ReceiptText,
    tabs: [
      { key: "today", href: "/" },
      { key: "allOrders", href: "/orders" },
      { key: "customers", href: "/customers" },
    ],
  },
  { key: "products", href: "/products", icon: Package, tabs: [{ key: "products", href: "/products" }] },
  { key: "stock", href: "/stock", icon: Boxes, tabs: [{ key: "stock", href: "/stock" }] },
  {
    key: "profit",
    href: "/stats",
    icon: ChartNoAxesColumn,
    tabs: [
      { key: "stats", href: "/stats" },
      { key: "cash", href: "/cash" },
    ],
  },
  { key: "settings", href: "/settings", icon: Settings, tabs: [{ key: "settings", href: "/settings" }] },
];

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + "/");

/** The menu place and the tab a page belongs to. */
export function tabFor(pathname: string): { group: GroupKey; tab: TabKey } {
  for (const g of NAV) {
    for (const t of g.tabs) if (t.href !== "/" && under(pathname, t.href)) return { group: g.key, tab: t.key };
  }
  return { group: "orders", tab: "today" };
}
