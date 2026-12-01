import { CloudOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { WAITING_TITLE } from './strings';

/**
 * "Waiting": on anything this device did that the server has not confirmed yet (a round, a
 * started line, a payment). Gone once the server has it.
 */
export default function WaitingMark({ className, label = 'Waiting' }: { className?: string; label?: string }) {
  return (
    <span
      data-offline-waiting
      title={WAITING_TITLE}
      className={cn('inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground', className)}
    >
      <CloudOff className="h-3 w-3" aria-hidden />
      {label}
    </span>
  );
}
