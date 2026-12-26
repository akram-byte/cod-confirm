import type { Locale } from "@/i18n/config";
import type { CallOutcome, OrderStatus } from "@/generated/prisma/enums";

/** The road of an order, from the first call to the courier's money. */
export const STAGES = ["call", "ship", "road", "money"] as const;
export type Stage = (typeof STAGES)[number];
/** What the caller login works on: calls only, no shipping and no money. */
export const CALLER_STAGES: Stage[] = ["call", "road"];

/** Groups inside a stage's list, in the order they are shown. */
export type Section = "urgent" | "main" | "drafts" | "later";

export type BoardRow = {
  id: string;
  /** Last change in the database: a row hidden after a click shows again once this moves. */
  v: number;
  kind: "order" | "draft";
  section: Section;
  number: number | null;
  customerId: string | null;
  customerName: string;
  phone: string;
  wilayaCode: number | null;
  wilaya: string;
  commune: string;
  address: string;
  deliveryType: "HOME" | "DESK" | null;
  items: {
    name: string;
    quantity: number;
    unitPrice: number;
    photo: string | null;
    /** Pieces to sell of this size and colour; null when the stock is not followed or no longer matters. */
    left: number | null;
  }[];
  /** A size or colour still has to be asked. */
  needsChoice: boolean;
  /** Fewer pieces than ordered (to send: after the orders confirmed before this one). */
  short: boolean;
  deliveryFee: number | null;
  total: number;
  status: OrderStatus | null;
  attempts: number;
  /** Short time for the list ("3 h", or the call-back time). */
  time: string;
  /** When a new order came in, while nobody has called yet; null once there was a call. */
  waitingSince: number | null;
  createdAt: string;
  note: string;
  flags: { duplicate: boolean; fastFill: boolean; sharedDevice: boolean; addressCheck: boolean; fillSeconds: number };
  history: { blacklisted: boolean; delivered: number; returned: number; cancelled: number };
  calls: { id: string; outcome: CallOutcome; note: string; at: string }[];
  whatsapp: string;
  tracking: string;
  viaCourier: boolean;
  courierStatus: string;
  labelUrl: string;
  stopDesk: string;
  rescueNote: string;
};

export type CourierInfo = { label: string; syncedAgo: string | null } | null;

/** Joins "wilaya, commune" with the comma of the language on screen. */
export const joinText = (parts: (string | null | undefined)[], locale: Locale) => parts.filter(Boolean).join(locale === "ar" ? "، " : ", ");

/** 0551 23 45 67 */
export const spacedPhone = (phone: string) => phone.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, "$1 $2 $3 $4");

/** Link to a stage, and to one order in it. `base` is "/todo" for the owner, "/confirmation" for the caller. */
export function boardHref(base: string, stage: Stage, id?: string | null, edit = false) {
  const p = new URLSearchParams({ stage });
  if (id) p.set("id", id);
  if (id && edit) p.set("edit", "1");
  return `${base}?${p}`;
}
