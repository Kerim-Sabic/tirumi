/**
 * The waiter phone's and the floor monitor's way to the host's waitlist, with how many parties
 * are waiting. Draws nothing unless the restaurant has switched the waitlist on.
 */
import { Link } from 'react-router-dom';
import { ListOrdered } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SlotProps } from '@/components/slots';
import { useWaitlistBoard } from './api';
import { WAITLIST_STAFF_PATH } from './model';

export default function WaitlistQuickLink(_props: SlotProps['staff.quick-links']) {
  const { data } = useWaitlistBoard();
  if (!data?.enabled) return null;
  const waiting = data.parties.filter((p) => p.status === 'waiting').length;
  const called = data.parties.filter((p) => p.status === 'called').length;
  const late = data.parties.some((p) => p.overdue);
  const open = waiting + called;
  return (
    <Button variant="ghost" asChild className="tap-sm relative min-h-[44px] min-w-[44px] px-2">
      <Link
        to={WAITLIST_STAFF_PATH} data-testid="waitlist-link"
        aria-label={`Waitlist: ${waiting} waiting${called ? `, ${called} called${late ? ', one late' : ''}` : ''}`}
      >
        <ListOrdered className="h-5 w-5 sm:mr-1" aria-hidden /><span className="hidden text-sm sm:inline">Waitlist</span>
        {open > 0 && (
          <span className={`absolute -top-0.5 end-0 min-w-[18px] rounded-full px-1 text-center text-[11px] font-bold leading-[18px] tabular-nums ${late ? 'bg-destructive text-destructive-foreground' : called ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}>{open}</span>
        )}
      </Link>
    </Button>
  );
}
