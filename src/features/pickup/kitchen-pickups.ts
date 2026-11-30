/**
 * Pickup details for the kitchen display and its tickets (see kitchen.tsx).
 */
import { useCallback, useMemo } from 'react';
import { usePickupInfo } from './api';
import { clock } from './model';

const TZ = 'Europe/Sarajevo';

/** What a card and a ticket print for a pickup order. `time` is "12:15" on the restaurant's clock. */
export interface KitchenPickup { name: string | null; time: string; asap: boolean }

/** The take-away table is number 0 (or below, if 0 was taken): no real table is. */
export const isPickupTable = (tableNumber: number | null | undefined) => tableNumber != null && tableNumber <= 0;

/**
 * For a list of kitchen orders: a function giving each its pickup details,
 * null for a table's order (or when the details cannot be read), and
 * undefined while they are still being read, so a ticket can wait for them.
 */
export function useKitchenPickups(orders: readonly { id: string; table_number: number }[]) {
  const key = orders.filter((o) => isPickupTable(o.table_number)).map((o) => o.id).sort().join(',');
  const ids = useMemo(() => (key ? key.split(',') : []), [key]);
  const info = usePickupInfo(ids);
  const { data, isError } = info;
  return useCallback((orderId: string): KitchenPickup | null | undefined => {
    const row = data?.get(orderId);
    if (row) return { name: row.guest_name, time: clock(row.pickup_at, TZ), asap: row.asap };
    // This list's details not read yet (a new order changes the list): wait, unless reading failed.
    if (!data && !isError && ids.includes(orderId)) return undefined;
    return null;
  }, [data, isError, ids]);
}

