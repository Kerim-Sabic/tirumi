/**
 * What one table on the plan is, as one word, for the screens that draw the plan (floor monitor, till, waiter phone,
 * Floor tonight). The words are the staff screens' own (src/components/monitor/floor-state.ts) with two more the plan
 * needs, "Ordered" (the kitchen has an order for the table) and "Owes" (guests who have eaten and have not paid); the
 * colours are the staff tones (src/components/staff/status-tone.ts). Every state has its word on the table: colour is
 * never the only thing that says it.
 */
import { TONE } from '@/components/staff/status-tone';
import { formatMinutes } from '@/lib/timing';

export type PlanKind = 'calling' | 'bill' | 'ready' | 'late' | 'ordered' | 'owes' | 'seated' | 'free';

/** Loudest first: what a table shows when more than one is true. */
export const PLAN_ORDER: readonly PlanKind[] = ['calling', 'bill', 'ready', 'late', 'ordered', 'owes', 'seated', 'free'];

export const PLAN_WORD: Record<PlanKind, string> = {
  calling: 'Calling', bill: 'Wants bill', ready: 'Food up', late: 'Late', ordered: 'Ordered', owes: 'Owes', seated: 'Seated', free: 'Free',
};

/** On a small table: the same word, shorter where it is long. */
export const PLAN_SHORT: Record<PlanKind, string> = {
  calling: 'Calling', bill: 'Bill', ready: 'Food up', late: 'Late', ordered: 'Ordered', owes: 'Owes', seated: 'Seated', free: 'Free',
};

/** On the smallest tables, where even the short word does not fit. */
export const PLAN_TINY: Record<PlanKind, string> = {
  calling: 'Call', bill: 'Bill', ready: 'Food', late: 'Late', ordered: 'Order', owes: 'Owes', seated: 'Seat', free: 'Free',
};

/** The kinds that need someone now. */
export const PLAN_LOUD: readonly PlanKind[] = ['calling', 'bill', 'ready', 'late'];

export interface PlanFacts {
  seated: boolean;
  calling?: boolean;
  bill?: boolean;
  ready?: boolean;
  late?: boolean;
  /** Orders the kitchen is making for the table. */
  cooking?: number;
  /** What the table still owes, in whole currency units. */
  owed?: number;
}

/** The one state a table shows. A table with no guests is free whatever else is said. */
export function planKind(f: PlanFacts): PlanKind {
  if (!f.seated) return 'free';
  if (f.calling) return 'calling';
  if (f.bill) return 'bill';
  if (f.ready) return 'ready';
  if (f.late) return 'late';
  if ((f.cooking ?? 0) > 0) return 'ordered';
  if ((f.owed ?? 0) > 0) return 'owes';
  return 'seated';
}

/** Everything the plan draws on a table besides its number and place. */
export interface PlanTileInfo {
  kind: PlanKind;
  /** The word on the table when it is not the state's own ("Paid"). */
  word?: string;
  /** "4m": how long it has been so (the loud ones), or how long the guests have sat. */
  age?: string | null;
  /** The waiter's initials. */
  initials?: string | null;
  /** "24.00 KM", when the table owes. */
  owes?: string | null;
  /** The name the table is read out as ("Table 7, food up, 4m, Amra"); made from the above when not given. */
  label?: string;
  /** Only an interactive table is a button. */
  interactive?: boolean;
}

export const initialsOf = (name: string | null | undefined): string | null => {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  return parts.slice(0, 2).map((p) => Array.from(p)[0]!.toUpperCase()).join('');
};

/** "now" for the first minute, then "4m", "1h 05m": the age on a table. */
export const ageOf = (sinceMs: number | null | undefined, now: number): string | null =>
  sinceMs === null || sinceMs === undefined ? null : now - sinceMs < 60_000 ? 'now' : formatMinutes(Math.max(0, now - sinceMs));

export function tableLabel(number: number, info: PlanTileInfo): string {
  if (info.label) return info.label;
  return [`Table ${number}`, [info.word ?? PLAN_WORD[info.kind], info.age].filter(Boolean).join(', '), info.owes ? `owes ${info.owes}` : null, info.initials ? `waiter ${info.initials}` : null]
    .filter(Boolean).join('. ');
}

/**
 * How each state is drawn, by fill and border before colour (as the floor monitor's tiles are): free is an outline, dashed;
 * seated a solid stone tile; ordered and owes a soft tint with a border in their colour; the loud ones solid in the staff colour.
 */
export const PLAN_LOOK: Record<PlanKind, string> = {
  free: 'bg-transparent border-dashed border-[hsl(36_8%_62%)] text-foreground/75',
  seated: 'bg-[hsl(36_18%_84%)] border-[hsl(36_12%_56%)] text-foreground',
  ordered: `${TONE.preparing.surface} bg-[hsl(38_90%_50%/0.2)] text-foreground`,
  owes: `${TONE.new.surface} bg-[hsl(214_62%_46%/0.12)] text-foreground`,
  calling: `${TONE.calling.solid} border-transparent`,
  bill: `${TONE.bill.solid} border-transparent`,
  ready: `${TONE.ready.solid} border-transparent`,
  late: `${TONE.late.solid} border-transparent`,
};

export const isLoud = (k: PlanKind): boolean => PLAN_LOUD.includes(k);

/** A key for the colour legend. */
export const PLAN_LEGEND: readonly PlanKind[] = ['free', 'seated', 'ordered', 'ready', 'calling', 'bill', 'owes', 'late'];
