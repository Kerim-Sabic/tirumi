/**
 * The waiter screen's way to the counter's pickup list, with how many orders
 * are waiting to be collected. Nothing unless take-away is switched on (or orders placed before it was switched off are still open).
 */
import { Link } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePickupBoard } from './api';
import { PICKUP_COUNTER_PATH } from './model';

export default function PickupWaiterLink() {
  const { data } = usePickupBoard();
  const open = (data?.orders ?? []).filter((o) => o.status !== 'collected' && o.status !== 'cancelled').length;
  const ready = (data?.orders ?? []).filter((o) => o.status === 'ready').length;
  // Switched off with orders still open: the counter list is still where they are collected.
  if (!data || (!data.enabled && open === 0)) return null;
  return (
    <Button variant="ghost" asChild className="tap-sm relative min-h-[44px] min-w-[44px] px-2">
      <Link to={PICKUP_COUNTER_PATH} aria-label={`Pickup orders: ${open} open${ready ? `, ${ready} ready` : ''}`} data-testid="waiter-pickup-link">
        <ShoppingBag className="h-5 w-5 sm:mr-1" aria-hidden /><span className="hidden text-sm sm:inline">Pickup</span>
        {open > 0 && (
          <span className={`absolute -top-0.5 end-0 min-w-[18px] rounded-full px-1 text-center text-[11px] font-bold leading-[18px] tabular-nums ${ready ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}>{open}</span>
        )}
      </Link>
    </Button>
  );
}
