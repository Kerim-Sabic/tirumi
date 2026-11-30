/**
 * "Order to take away": the way into /pickup from the guest menu (for a
 * visitor with no table) and from the restaurant's website. Draws nothing
 * unless the restaurant has switched take-away on.
 */
import { Link } from 'react-router-dom';
import { ChevronRight, ShoppingBag } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useGuestPickup } from './api';
import { PICKUP_PATH } from './model';
import { usePickupT } from './strings';

export default function PickupEntryLink({ className, tone = 'card' }: { className?: string; tone?: 'card' | 'onDark' }) {
  const say = usePickupT();
  const { data } = useGuestPickup();
  if (!data?.enabled) return null;
  return (
    <Link
      to={PICKUP_PATH}
      data-testid="pickup-entry"
      className={cn(
        'flex min-h-[56px] items-center gap-3 rounded-2xl border px-4 py-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        tone === 'card' ? 'border-border bg-card text-foreground hover:border-primary/40' : 'border-white/20 bg-black/25 text-white hover:bg-black/30',
        className,
      )}
    >
      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', tone === 'card' ? 'bg-primary/10 text-primary' : 'bg-white/15')}>
        <ShoppingBag className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-sans text-[15px] font-semibold">{say('entry')}</span>
        <span className={cn('block text-[13px] font-sans', tone === 'card' ? 'text-muted-foreground' : 'text-white/80')}>
          {say('entry_sub')}
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 opacity-60 rtl:rotate-180" aria-hidden />
    </Link>
  );
}
