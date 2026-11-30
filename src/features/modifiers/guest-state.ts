/**
 * Small guest-side state the options picker shares with the pages it is mounted in, without
 * widening the slot contract:
 *
 * - `attemptedFor`: the dish whose sheet tried to Add with a required group unanswered. The
 *   picker marks the missing groups for it (the dish sheet scrolls to the first one).
 * - `staleDishes`: dishes the server refused because an option on the line was removed or
 *   switched off ('Unavailable: <dish> (<option>)' / 'Invalid options: <dish> (<group>)').
 *   The cart says so under the line, next to the usual "no longer available" mark.
 */
import { create } from 'zustand';
import type { Locale } from '@/lib/i18n';
import { modifierText } from './strings';

interface GuestModifierState {
  attemptedFor: string | null;
  setAttempted: (itemId: string | null) => void;
  staleDishes: string[];
  setStaleDishes: (ids: string[]) => void;
}

export const useGuestModifierState = create<GuestModifierState>((set) => ({
  attemptedFor: null,
  setAttempted: (attemptedFor) => set({ attemptedFor }),
  staleDishes: [],
  setStaleDishes: (staleDishes) => set({ staleDishes }),
}));

/** The server's refusal of a line for its options, as raised by price_line_modifiers. */
export function isOptionError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e || e.code !== 'P0002') return false;
  const message = e.message ?? '';
  // 'Unavailable: <dish> (<option>)' — a plain 'Unavailable: <dish>' is a sold-out dish.
  return /^Invalid options:/.test(message) || /^Unavailable: .*\(.+\)\s*$/.test(message);
}

/** The dish ids in the refusal's DETAIL (a JSON array), or none. */
function detailIds(err: unknown): string[] {
  const details = (err as { details?: string | null } | null)?.details;
  if (!details) return [];
  try {
    const ids = JSON.parse(details);
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * For a refused order: when the server refused it because of an option, remember which dishes
 * (the cart explains it under each) and return the guest's message; otherwise null and the
 * page shows its usual one. The page still marks the lines through its own unavailable list.
 */
export function noteOptionError(err: unknown, locale: Locale): string | null {
  if (!isOptionError(err)) return null;
  useGuestModifierState.getState().setStaleDishes(detailIds(err));
  return modifierText('options_changed_toast', locale);
}
