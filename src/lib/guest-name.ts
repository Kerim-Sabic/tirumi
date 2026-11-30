/**
 * The guest's first name, asked once (when they first send an order, not before the menu)
 * and remembered on their own phone so the next visit does not ask again.
 *
 * Kept on the phone only, under the pack's storage prefix; the server keeps the name a
 * table session and an order carry, and forgets it with them (legal retention, 90 days).
 * A table opened without a name is stored as "Guest" by guest_start_table_session: that
 * placeholder is never treated as the guest's name here.
 */
import { storageKey } from '@/lib/pack-storage';
import { useCartStore } from '@/lib/cart-store';
import { startTableSession } from '@/lib/guest-api';

const KEY = storageKey('guest-name');
/** What guest_start_table_session stores when it is given no name. */
const SERVER_PLACEHOLDER = 'Guest';

/** The longest name the server keeps for a session (guest_start_table_session: left(…, 80)); the box allows 50. */
export const GUEST_NAME_MAX = 50;

/** A real name, or null for nothing / the server's placeholder. */
export function realGuestName(name: string | null | undefined): string | null {
  const trimmed = (name ?? '').trim();
  if (!trimmed || trimmed === SERVER_PLACEHOLDER) return null;
  return trimmed.slice(0, GUEST_NAME_MAX);
}

/** The name this phone last gave, if any. */
export function rememberedGuestName(): string | null {
  try { return realGuestName(localStorage.getItem(KEY)); } catch { return null; }
}

export function rememberGuestName(name: string): void {
  const real = realGuestName(name);
  if (!real) return;
  try { localStorage.setItem(KEY, real); } catch { /* private mode: asked again next visit */ }
}

/** "Forget this device": the remembered name goes with everything else. */
export function forgetGuestName(): void {
  try { localStorage.removeItem(KEY); } catch { /* nothing kept */ }
}

/**
 * The guest has just told us their name (at their first send): keep it for the order, on this
 * phone for next time, and on the table's session for the waiter and the till. The session is
 * renamed through guest_start_table_session, which renames it when this phone opened the table
 * (a joiner gave their name when they asked to join). The store has the name at once; ordering never waits for the session's rename.
 */
export async function saveGuestName(name: string): Promise<void> {
  const real = realGuestName(name);
  if (!real) return;
  rememberGuestName(real);
  const store = useCartStore.getState();
  store.setGuestName(real);
  if (store.tableNumber == null || !store.qrToken) return;
  await startTableSession(store.tableNumber, store.qrToken, store.clientId, real).catch(() => undefined);
}
