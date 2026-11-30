/**
 * The persistent alert: a ticket did not print.
 *
 * Mounted at the top of the kitchen display, the waiter's phone and the manager's admin (slot 'staff.print-alert'). It
 * shows every ticket that needs a person, "Ticket for table 5 did not print: Reprint / Mark handled", and does not go
 * away until somebody reprints it or marks it handled. A new one sounds the existing three-beep call tone and buzzes
 * the phone; while any stays open the tone repeats every 75 seconds, as an unanswered waiter call does. It also says
 * when a printer is offline and where its tickets are going, before anything has failed.
 *
 * Nothing is rendered while all is well. On the Print safety page the same list is the page's own, so the bar keeps the
 * sound and the reminder there and draws nothing.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { AlertTriangle, Printer } from 'lucide-react';
import type { SlotProps } from '@/components/slots/types';
import { TONE } from '@/components/staff/status-tone';
import { playWaiterCallAlert, useReminderChime, vibrate } from '@/lib/kitchen-sounds';
import { useStaffSound } from '@/lib/staff-sound';
import { cn } from '@/lib/utils';
import { loudIds, sortFailures, stationNotices, type StationNotice } from './model';
import { usePrintState } from './api';
import FailureRow from './FailureRow';
import { usePrintText } from './strings';

/** How many tickets are listed before "and 3 more". Enough to act on; the rest are one tap away. */
const SHOWN = 3;

function NoticeRow({ notice }: { notice: StationNotice }) {
  const { say } = usePrintText();
  const printer = notice.printers.length ? notice.printers.join(', ') : say(notice.station === 'bar' ? 'station_bar' : 'station_kitchen');
  const text = notice.fallback
    ? say('offline_to_fallback', { printer, fallback: notice.fallback })
    : say('offline_waits', { printer });
  return (
    <li data-testid="print-offline" className={cn('flex items-center gap-2 px-3 py-2 font-sans text-xs font-semibold sm:px-4', TONE.preparing.text)}>
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
      <span>{text}</span>
    </li>
  );
}

export default function PrintAlertBar({ screen }: SlotProps['staff.print-alert']) {
  const { say, dir } = usePrintText();
  const { pathname } = useLocation();
  const { data: state } = usePrintState();
  const { soundOn } = useStaffSound('waiter');

  const failures = useMemo(() => sortFailures(state?.failures ?? []), [state]);
  const notices = useMemo(() => stationNotices(state), [state]);
  const loud = useMemo(() => loudIds(state), [state]);

  // A new failure rings once and buzzes. A phone's mute silences the tone but never the buzz (src/lib/staff-sound.ts);
  // the kitchen tablet has no mute of its own.
  const play = useCallback(() => {
    if (screen === 'kitchen' || soundOn) playWaiterCallAlert();
    vibrate([400, 150, 400, 150, 400]);
  }, [screen, soundOn]);
  const seen = useRef<Set<string>>(new Set());
  useEffect(() => {
    const fresh = loud.filter((id) => !seen.current.has(id));
    if (fresh.length === 0) return;
    fresh.forEach((id) => seen.current.add(id));
    play();
  }, [loud, play]);
  useReminderChime(loud.length > 0, play);

  // The Print safety page lists them itself.
  const onPage = pathname.startsWith('/admin/print-safety');
  if (onPage || (failures.length === 0 && notices.length === 0)) return null;

  const shown = failures.slice(0, SHOWN);
  return (
    <section
      data-testid="print-alert-bar"
      data-screen={screen}
      dir={dir}
      aria-label={say('page_title')}
      className={cn('overflow-hidden rounded-xl border-2 shadow-sm', screen === 'kitchen' && 'mx-4 mt-4', failures.length > 0 ? cn(TONE.late.border, 'bg-[hsl(0_72%_97%)]') : 'border-border bg-card')}
    >
      {failures.length > 0 && (
        <ul role="alert" aria-live="assertive" className="divide-y divide-border/60">
          {shown.map((f) => <FailureRow key={f.id} failure={f} compact />)}
          {failures.length > shown.length && (
            <li className={cn('flex items-center gap-2 px-3 py-2 font-sans text-xs font-bold sm:px-4', TONE.late.text)}>
              <Printer className="h-4 w-4" aria-hidden /> {say('more_alerts', { n: failures.length - shown.length })}
            </li>
          )}
        </ul>
      )}
      {notices.length > 0 && (
        <ul role="status" className={failures.length > 0 ? 'border-t border-border/60' : undefined}>
          {notices.map((n) => <NoticeRow key={n.station} notice={n} />)}
        </ul>
      )}
    </section>
  );
}
