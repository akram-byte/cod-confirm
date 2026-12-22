import { Boxes, ChartNoAxesColumn, House, Package, PhoneCall, ReceiptText, Settings, Users, Wallet, type LucideIcon } from "lucide-react";

export type PageKey = "home" | "today" | "allOrders" | "customers" | "products" | "stock" | "stats" | "cash" | "settings";
export type NavItem = { key: PageKey; href: string; icon: LucideIcon };

/** The daily work first, then the shop, then the money. */
export const NAV: { label: "shop" | "money" | null; items: NavItem[] }[] = [
  {
    label: null,
    items: [
      { key: "home", href: "/", icon: House },
      { key: "today", href: "/todo", icon: PhoneCall },
    ],
  },
  {
    label: "shop",
    items: [
      { key: "allOrders", href: "/orders", icon: ReceiptText },
      { key: "customers", href: "/customers", icon: Users },
      { key: "products", href: "/products", icon: Package },
      { key: "stock", href: "/stock", icon: Boxes },
    ],
  },
  {
    label: "money",
    items: [
      { key: "stats", href: "/stats", icon: ChartNoAxesColumn },
      { key: "cash", href: "/cash", icon: Wallet },
    ],
  },
];
export const SETTINGS: NavItem = { key: "settings", href: "/settings", icon: Settings };
export const PAGES: NavItem[] = [...NAV.flatMap((g) => g.items), SETTINGS];

/** In thumb reach on a phone; the other pages are behind "Menu". */
export const PHONE_KEYS: PageKey[] = ["home", "today", "allOrders", "products"];

/** The menu entry a page belongs to. */
export function pageFor(pathname: string): NavItem {
  return PAGES.find((p) => p.href !== "/" && (pathname === p.href || pathname.startsWith(p.href + "/"))) ?? PAGES[0];
}
