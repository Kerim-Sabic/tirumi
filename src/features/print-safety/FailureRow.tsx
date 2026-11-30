/**
 * One ticket that did not print, with what to do about it: "Ticket for table 5 did not print: Reprint / Mark handled".
 * Used by the persistent alert on every staff screen and by the Print safety page, so both say the same thing.
 */
import { Loader2, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { TONE } from '@/components/staff/status-tone';
import { cn } from '@/lib/utils';
import { isReprinting, pickupRef, type FailureInfo } from './model';
import { usePrintActions } from './api';
import { usePrintText, type PrintStringKey } from './strings';

const ADVICE: Record<FailureInfo['kind'], PrintStringKey> = {
  printer_error: 'advice_printer_error',
  no_printer: 'advice_no_printer',
  no_ack: 'advice_no_ack',
};

export default function FailureRow({ failure, compact = false }: { failure: FailureInfo; compact?: boolean }) {
  const { say } = usePrintText();
  const { reprint, handle } = usePrintActions();
  const reprinting = isReprinting(failure);
  const busy = reprint.isPending || handle.isPending;
  const station = say(failure.station === 'bar' ? 'station_bar' : 'station_kitchen');
  // A take-away order has no table (its table number is 0 or less): the alert then says only that a ticket did not print, with its code.
  const hasTable = failure.table_number != null && failure.table_number > 0;
  // A pickup order says what it is, with its guest and time: "Pickup order 047 (Amra, 12:30) did not print"; its code is then in the title.
  const ref = failure.is_pickup ? pickupRef(failure, say('pickup_asap')) : '';
  const title = failure.is_pickup
    ? (ref ? say('alert_title_pickup', { ref }) : say('alert_title_pickup_bare'))
    : hasTable ? say('alert_title', { table: failure.table_number as number }) : say('alert_title_no_table');

  const onReprint = async () => {
    try {
      const result = await reprint.mutateAsync({ ticketId: failure.ticket_id });
      toast(result.already_in_progress ? say('already_printing') : say('reprint_sent'));
    } catch {
      toast.error(say('action_failed'));
    }
  };
  const onHandled = async () => {
    try {
      await handle.mutateAsync({ failureId: failure.id });
    } catch {
      toast.error(say('action_failed'));
    }
  };

  return (
    <li
      data-testid="print-failure"
      data-kind={failure.kind}
      data-state={reprinting ? 'reprinting' : 'failed'}
      className={cn('flex flex-wrap items-center gap-x-3 gap-y-2', compact ? 'px-3 py-2.5 sm:px-4' : 'rounded-xl border px-4 py-3', !compact && TONE.late.surface)}
    >
      <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full', TONE.late.solid)} aria-hidden>
        {reprinting ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Printer className="h-4 w-4" />}
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <p className={cn('font-sans text-sm font-bold leading-snug', TONE.late.text)}>
          {title}
          {failure.order_code && !failure.is_pickup && <span className="ms-2 whitespace-nowrap font-semibold text-muted-foreground">{say('alert_order', { code: failure.order_code })}</span>}
        </p>
        <p className="mt-0.5 font-sans text-xs leading-snug text-foreground/80">
          {reprinting ? say('reprinting') : say(ADVICE[failure.kind], { station })}
        </p>
        {!reprinting && failure.reason && failure.kind === 'printer_error' && (
          <p className="mt-0.5 font-sans text-[11px] leading-snug text-muted-foreground">{failure.reason}</p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {!reprinting && (
          <Button type="button" size="sm" className="min-h-[44px] px-4" disabled={busy} onClick={onReprint}>
            {say('reprint')}
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" className="min-h-[44px] px-4" disabled={busy} onClick={onHandled}>
          {say('mark_handled')}
        </Button>
      </div>
    </li>
  );
}
