/**
 * The waiter screen's way to the counter's delivery list, with how many orders are open and how many need someone.
 * Nothing unless delivery orders are switched on (or orders that came before it was switched off are still open).
 */
import { Link } from 'react-router-dom';
import { Bike } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDeliveryBoard } from './api';
import { COUNTER_PATH, isAlarm, openCount } from './model';
import { useDeliveryText } from './strings';

export default function DeliveryWaiterLink() {
  const { say } = useDeliveryText();
  const { data } = useDeliveryBoard();
  const orders = data?.orders ?? [];
  const open = openCount(orders);
  const attention = orders.filter(isAlarm).length;
  if (!data || (!data.enabled && open === 0)) return null;
  return (
    <Button variant="ghost" asChild className="tap-sm relative min-h-[44px] min-w-[44px] px-2">
      <Link to={COUNTER_PATH} aria-label={say('waiter_link_aria', { open, attention })} data-testid="waiter-delivery-link">
        <Bike className="h-5 w-5 sm:mr-1" aria-hidden /><span className="hidden text-sm sm:inline">{say('waiter_link')}</span>
        {open > 0 && (
          <span className={`absolute -top-0.5 end-0 min-w-[18px] rounded-full px-1 text-center text-[11px] font-bold leading-[18px] tabular-nums ${attention ? 'bg-destructive text-destructive-foreground' : 'bg-muted text-foreground'}`}>{open}</span>
        )}
      </Link>
    </Button>
  );
}
