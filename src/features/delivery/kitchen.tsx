/**
 * Delivery on the kitchen display and its tickets: an order from Wolt, Glovo, Korpa or the phone shows its channel
 * (WOLT, GLOVO, KORPA, PHONE), the platform's short code, the guest's first name and the pick-up time, instead of
 * "Table 0". KitchenDisplay reads the details for its orders with useKitchenDeliveries() and hands them to the card and
 * the ticket (the same way as src/features/pickup/kitchen.tsx).
 */
import { Bike } from 'lucide-react';
import { useDeliveryText } from './strings';
import type { KitchenDelivery } from './model';

/** The card's heading for a delivery order, as big as "Table 7" is for a table. */
export function DeliveryKitchenLabel({ delivery }: { delivery: KitchenDelivery }) {
  const { channel, dir } = useDeliveryText();
  return (
    <span className="inline-flex min-w-0 items-baseline gap-2" data-testid="kitchen-delivery" data-channel={delivery.channel} dir={dir}>
      <span className="inline-flex items-center gap-1 self-center rounded-md bg-foreground px-2 py-0.5 font-sans text-xs font-bold uppercase tracking-[0.08em] text-background">
        <Bike className="h-3.5 w-3.5" aria-hidden /> {channel(delivery.channel)}
      </span>
      <span className="shrink-0 font-serif text-2xl font-bold tracking-tight text-foreground md:text-[32px] md:leading-9">{delivery.code ? `#${delivery.code}` : ''}</span>
      {delivery.name && <span className="truncate font-sans text-base font-semibold text-foreground">{delivery.name}</span>}
      {delivery.time && <span className="shrink-0 font-sans text-base font-semibold tabular-nums text-foreground">{delivery.time}</span>}
    </span>
  );
}
