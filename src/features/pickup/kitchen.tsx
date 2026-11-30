/**
 * Pickup on the kitchen display and its tickets: an order on the take-away
 * table shows PICKUP, the guest's name and the time they collect, instead of
 * "Table 0". KitchenDisplay reads the details for its orders with
 * useKitchenPickups() and hands them to the card and the ticket.
 */
import { ShoppingBag } from 'lucide-react';
import type { KitchenPickup } from './kitchen-pickups';

/** The card's heading for a pickup order, as big as "Table 7" is for a table. */
export function PickupKitchenLabel({ pickup }: { pickup: KitchenPickup }) {
  return (
    <span className="inline-flex min-w-0 items-baseline gap-2" data-testid="kitchen-pickup">
      <span className="inline-flex items-center gap-1 self-center rounded-md bg-foreground px-2 py-0.5 font-sans text-xs font-bold uppercase tracking-[0.08em] text-background">
        <ShoppingBag className="h-3.5 w-3.5" aria-hidden /> Pickup
      </span>
      <span className="truncate font-serif text-2xl font-bold tracking-tight text-foreground md:text-[32px] md:leading-9">{pickup.name ?? 'Guest'}</span>
      <span className="shrink-0 font-sans text-base font-semibold tabular-nums text-foreground">{pickup.asap ? `ASAP ${pickup.time}` : pickup.time}</span>
    </span>
  );
}
