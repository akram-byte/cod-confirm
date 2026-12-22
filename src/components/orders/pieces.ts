import type { Variant } from "@/lib/variants";

/** `left`: pieces to sell, or null when the stock is not followed. */
export type Choice = Variant & { left: number | null };

/**
 * The choice made for each piece. A piece without its own choice follows the first one, so
 * "3 of the same" is one choice.
 */
export type Picks = Record<number, string>;

export const pickOf = (picks: Picks, n: number) => picks[n] ?? picks[0] ?? "";
export const picksFrom = (ids: string[]): Picks => Object.fromEntries(ids.map((id, n) => [n, id]));
export const idsOf = (picks: Picks, quantity: number) => Array.from({ length: quantity }, (_, n) => pickOf(picks, n));

/** Sizes asked for more pieces than are left. */
export function shortOf<C extends Choice>(choices: C[], ids: string[]) {
  return choices.filter((c) => c.left !== null && ids.filter((id) => id === c.id).length > c.left);
}
