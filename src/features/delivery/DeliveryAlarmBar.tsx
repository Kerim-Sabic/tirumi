/**
 * The delivery alarm: an order needs a person and nobody has said so ("Got it"). Mounted with the print alert at the top
 * of the kitchen display, the waiter's phone and the manager's admin (slot 'staff.print-alert'). It names the order, says
 * what happened in a sentence, and does not go away until someone acknowledges the row on the counter list. A new alarm
 * rings the existing three-beep tone once and buzzes the phone; while any stays open the tone repeats every 75 seconds.
 *
 * Nothing is rendered while no row needs anyone (and nothing is asked of the server more than every two minutes while
 * delivery is off), so a restaurant that never takes delivery orders sees nothing of this.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import type { SlotProps } from '@/components/slots/types';
import { TONE } from '@/components/staff/status-tone';
import { playWaiterCallAlert, useReminderChime, vibrate } from '@/lib/kitchen-sounds';
import { useStaffSound } from '@/lib/staff-sound';
import { cn } from '@/lib/utils';
import { useDeliveryBoard } from './api';
import { alarmSentence } from './alarm-text';
import { alarms, COUNTER_PATH } from './model';
import { useDeliveryText } from './strings';

/** How many alarms are written out before "and 2 more". */
const SHOWN = 2;

export default function DeliveryAlarmBar({ screen }: SlotProps['staff.print-alert']) {
  const { say, channel, dir } = useDeliveryText();
  const { pathname } = useLocation();
  const { data } = useDeliveryBoard();
  const { soundOn } = useStaffSound('waiter');

  const open = useMemo(() => alarms(data?.orders ?? []), [data]);
  const ids = useMemo(() => open.map((o) => o.id), [open]);

  const play = useCallback(() => {
    if (screen === 'kitchen' || soundOn) playWaiterCallAlert();
    vibrate([400, 150, 400, 150, 400]);
  }, [screen, soundOn]);
  const seen = useRef<Set<string>>(new Set());
  useEffect(() => {
    const fresh = ids.filter((id) => !seen.current.has(id));
    if (fresh.length === 0) return;
    fresh.forEach((id) => seen.current.add(id));
    play();
  }, [ids, play]);
  useReminderChime(ids.length > 0, play);

  // The counter list shows the same rows in full.
  if (pathname.startsWith(COUNTER_PATH) || pathname.startsWith('/admin/delivery') || open.length === 0) return null;

  const shown = open.slice(0, SHOWN);
  return (
    <section
      data-testid="delivery-alarm-bar"
      data-screen={screen}
      dir={dir}
      aria-label={say('title')}
      className={cn('overflow-hidden rounded-xl border-2 bg-[hsl(0_72%_97%)] shadow-sm', TONE.late.border, screen === 'kitchen' && 'mx-4 mt-4')}
    >
      {/* An alert where someone cooks or serves; on the manager's admin pages it is announced politely (a status), so it never
          interrupts what the manager is reading. */}
      <ul role={screen === 'admin' ? 'status' : 'alert'} aria-live={screen === 'admin' ? 'polite' : 'assertive'} className="divide-y divide-border/60">
        {shown.map((o) => (
          <li key={o.id} className="flex items-start gap-3 px-3 py-2.5 sm:px-4" data-testid="delivery-alarm" data-channel={o.channel} data-code={o.display_code ?? ''}>
            <AlertTriangle className={cn('mt-0.5 h-5 w-5 shrink-0', TONE.late.text)} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className={cn('font-sans text-sm font-bold', TONE.late.text)}>
                {say('alarm_title', { channel: channel(o.channel), code: o.display_code ? `#${o.display_code}` : '' }).trim()}
              </p>
              <p className="font-sans text-sm text-foreground">{alarmSentence(o, say)}</p>
            </div>
            <Link to={COUNTER_PATH} className="flex min-h-[44px] shrink-0 items-center rounded-md border border-border bg-background px-3 font-sans text-sm font-semibold text-foreground hover:bg-muted">
              {say('open_list')}
            </Link>
          </li>
        ))}
        {open.length > shown.length && (
          <li className={cn('flex items-center gap-2 px-3 py-2 font-sans text-xs font-bold sm:px-4', TONE.late.text)}>
            <AlertTriangle className="h-4 w-4" aria-hidden /> {say('alarm_more', { n: open.length - shown.length })}
          </li>
        )}
      </ul>
    </section>
  );
}
