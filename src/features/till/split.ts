/**
 * The till's arithmetic, kept pure so it is tested once: equal shares, what a
 * selection of lines comes to, guests' lines, cash change and quick amounts.
 * Money is in minor units throughout (src/contracts/money.ts).
 */
import { allocate, lineTotal, type Minor } from '@/contracts/money';

export interface TillLine {
  id: string;
  order_id: string;
  name: string;
  quantity: number;
  voided_quantity: number;
  paid_quantity: number;
  unit_price_minor: number;
  guest_label: string | null;
  modifiers?: { name: string; quantity: number }[];
}

/** What is left to pay on a line, in whole units (a fraction paid by an equal split counts as paid). */
export const remainingQty = (l: TillLine): number => Math.max(0, Math.floor(l.quantity - l.voided_quantity - l.paid_quantity + 1e-9));

/**
 * The next equal share when `people` still have to pay `due`: the first share
 * of a largest-remainder split, so the shares always add up to the check
 * (2200 over 3 → 734, then 1466 over 2 → 733, 733).
 */
export function nextEqualShare(due: number, people: number): Minor {
  if (due <= 0) return 0 as Minor;
  return allocate(due, Array.from({ length: Math.max(1, Math.floor(people)) }, () => 1))[0];
}

/** Every share of an equal split, for showing "3 × 7.34" before anyone pays. */
export const equalShares = (due: number, people: number): Minor[] =>
  due <= 0 ? [] : allocate(due, Array.from({ length: Math.max(1, Math.floor(people)) }, () => 1));

export type Selection = Record<string, number>;

/** The allocations record_payment takes, and what they come to (rounded per line, as the database does). */
export function allocationsFor(lines: TillLine[], selection: Selection): { allocations: { order_item_id: string; quantity: number }[]; amount: Minor } {
  const allocations: { order_item_id: string; quantity: number }[] = [];
  let amount = 0;
  for (const l of lines) {
    const q = Math.min(selection[l.id] ?? 0, remainingQty(l));
    if (q <= 0) continue;
    allocations.push({ order_item_id: l.id, quantity: q });
    amount += lineTotal(l.unit_price_minor, q);
  }
  return { allocations, amount: amount as Minor };
}

export const NO_NAME = '—';

/** Lines grouped by who they are for (guest_label), with what each guest still owes. */
export function guests(lines: TillLine[]): { label: string; lines: TillLine[]; owes: Minor }[] {
  const map = new Map<string, TillLine[]>();
  for (const l of lines) {
    if (remainingQty(l) <= 0) continue;
    const k = l.guest_label?.trim() || NO_NAME;
    map.set(k, [...(map.get(k) ?? []), l]);
  }
  return [...map.entries()]
    .map(([label, ls]) => ({ label, lines: ls, owes: ls.reduce((s, l) => s + lineTotal(l.unit_price_minor, remainingQty(l)), 0) as Minor }))
    .sort((a, b) => (a.label === NO_NAME ? 1 : b.label === NO_NAME ? -1 : a.label.localeCompare(b.label)));
}

/** Select every remaining unit of a guest's lines. */
export const selectGuest = (guestLines: TillLine[]): Selection =>
  Object.fromEntries(guestLines.map((l) => [l.id, remainingQty(l)]));

/** Change to give back; negative means the guest has not given enough. */
export const change = (tendered: number, toPay: number): number => tendered - toPay;

/**
 * The notes a guest is likely to hand over for `amount`: exact, then the next
 * round 5, 10, 20, 50, 100 and 200 above it (in minor units), without repeats.
 */
export function quickTenders(amount: number): number[] {
  if (amount <= 0) return [];
  const out = new Set<number>([amount]);
  for (const step of [500, 1000, 2000, 5000, 10000, 20000]) {
    const next = Math.ceil(amount / step) * step;
    if (next > amount) out.add(next);
    if (out.size >= 5) break;
  }
  return [...out].sort((a, b) => a - b);
}
