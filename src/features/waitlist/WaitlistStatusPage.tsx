/**
 * /waitlist/:token: the guest's place in the queue, live. "2 parties ahead of you" and about how
 * long, the restaurant's name; it flips to "Your table is ready, please come to the host" the
 * moment staff call the party (waitlist_signals, with a timed read as the floor). The guest can
 * leave. The token in the link is the only way in: nobody else's entry is ever shown here.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BellRing, Check, DoorOpen, Loader2, SearchX, Users, XCircle } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useLanguageStore } from '@/lib/i18n';
import { usePageMeta } from '@/lib/seo/page-meta';
import LanguageSelector from '@/components/guest/LanguageSelector';
import { leaveWaitlist, useWaitlistStatus, WAITLIST_KEYS } from './api';
import { forgetWaitlistToken, isGone, isOff, rememberWaitlistToken, WAITLIST_PATH, type WaitlistGuestView } from './model';
import { useWaitlistT } from './strings';

export default function WaitlistStatusPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { say } = useWaitlistT();
  const locale = useLanguageStore((s) => s.locale);
  const q = useWaitlistStatus(token);
  const v = q.data;
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  usePageMeta({ title: say('title'), description: say('intro'), path: WAITLIST_PATH, locale, alternates: null });

  // The link keeps working on another browser: this browser remembers the place while it is live,
  // and forgets it once it is over or gone, so the join page never sends the guest back to a dead link.
  useEffect(() => {
    if (!token) return;
    if (v && (v.status === 'waiting' || v.status === 'called')) rememberWaitlistToken(token);
    else if (v || isGone(q.error) || isOff(q.error)) forgetWaitlistToken();
  }, [token, v, q.error]);

  // The moment the table is ready: the phone buzzes if it can, and the tab title says so.
  const previous = useRef<WaitlistGuestView['status'] | null>(null);
  useEffect(() => {
    const now = v?.status ?? null;
    if (now === 'called' && previous.current && previous.current !== 'called') {
      try { navigator.vibrate?.([200, 100, 200, 100, 400]); } catch { /* not every phone can */ }
    }
    previous.current = now;
    if (typeof document !== 'undefined') document.title = now === 'called' ? `${say('ready')} · ${v?.venue_name ?? ''}` : `${say('title')}${v?.venue_name ? ` · ${v.venue_name}` : ''}`;
  }, [v?.status, v?.venue_name, say]);

  const onLeave = async () => {
    if (!token || leaving) return;
    setLeaving(true);
    try {
      const next = await leaveWaitlist(token);
      qc.setQueryData(WAITLIST_KEYS.status(token), next);
      forgetWaitlistToken();
    } catch { /* the page shows what the server says on its next read */ } finally {
      setLeaving(false);
      setAsking(false);
      void q.refetch();
    }
  };

  if (q.isLoading) {
    return <div className="flex min-h-screen items-center justify-center bg-background"><Loader2 className="h-7 w-7 animate-spin text-muted-foreground" aria-hidden /></div>;
  }
  if (!v) {
    const off = isOff(q.error);
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6 text-center" data-testid="waitlist-gone">
        <SearchX className="h-8 w-8 text-muted-foreground" aria-hidden />
        <p className="mt-3 max-w-sm font-serif text-lg font-semibold text-foreground">{off ? say('off') : say('not_found')}</p>
        {!off && (
          <button type="button" onClick={() => { forgetWaitlistToken(); navigate(WAITLIST_PATH); }}
            className="mt-6 inline-flex min-h-[44px] items-center rounded-full border border-border px-6 font-sans text-sm font-medium">{say('join_again')}</button>
        )}
      </div>
    );
  }

  const waiting = v.status === 'waiting';
  const called = v.status === 'called';
  const ended = !waiting && !called;
  const ahead = v.ahead ?? 0;
  const aheadText = ahead === 0 ? say('ahead_0') : ahead === 1 ? say('ahead_1') : say('ahead_n', { n: ahead });
  const estimate = v.estimate_minutes == null ? null : v.estimate_minutes === 0 ? say('estimate_soon') : say('estimate', { n: v.estimate_minutes });

  return (
    <div className="mx-auto min-h-screen max-w-xl bg-background pb-16" data-testid="waitlist-status" data-status={v.status}>
      <header className="flex items-center gap-3 px-4 pt-4">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-sans font-medium uppercase tracking-[0.14em] text-muted-foreground" data-testid="waitlist-venue">{v.venue_name}</p>
          <p className="font-serif text-lg font-semibold text-foreground">{say('title')}</p>
        </div>
        <LanguageSelector />
      </header>

      <section
        aria-live="assertive"
        className={`mx-4 mt-4 rounded-[28px] border px-5 pb-6 pt-5 text-center transition-colors ${
          called ? 'border-primary bg-primary text-primary-foreground shadow-xl shadow-primary/25' : 'border-border/70 bg-card'}`}
      >
        {waiting && (
          <>
            <p className="text-xs font-sans font-semibold uppercase tracking-[0.16em] text-muted-foreground">{say('your_place')}</p>
            <p className="mt-1 font-sans text-[88px] font-bold leading-none tracking-tight tabular-nums text-foreground" data-testid="waitlist-position">{v.position}</p>
            <p className="mt-3 font-serif text-[22px] font-semibold leading-snug text-foreground" data-testid="waitlist-ahead">{aheadText}</p>
            {estimate && <p className="mt-1 font-sans text-lg font-medium text-foreground" data-testid="waitlist-estimate">{estimate}</p>}
            <p className="mt-2 text-xs font-sans text-muted-foreground">{say('estimate_note')}</p>
          </>
        )}
        {called && (
          <>
            <BellRing className="mx-auto h-9 w-9" aria-hidden />
            <p className="mt-3 font-serif text-[30px] font-semibold leading-tight" data-testid="waitlist-ready">{say('ready')}</p>
            <p className="mt-2 font-sans text-lg text-primary-foreground/95">{say('ready_sub')}</p>
            <p className="mt-3 text-sm font-sans text-primary-foreground/80">{say('ready_hold', { n: v.call_timeout_minutes })}</p>
          </>
        )}
        {v.status === 'seated' && (
          <>
            <Check className="mx-auto h-9 w-9 text-primary" aria-hidden />
            <p className="mt-3 font-serif text-[26px] font-semibold text-foreground">{say('seated')}</p>
            <p className="mt-1 font-sans text-sm text-muted-foreground">{say('seated_sub')}</p>
          </>
        )}
        {v.status === 'left' && (
          <>
            <DoorOpen className="mx-auto h-9 w-9 text-muted-foreground" aria-hidden />
            <p className="mt-3 font-serif text-[24px] font-semibold text-foreground">{say('left')}</p>
            <p className="mt-1 font-sans text-sm text-muted-foreground">{say('removed')}</p>
          </>
        )}
        {v.status === 'no_show' && (
          <>
            <XCircle className="mx-auto h-9 w-9 text-destructive" aria-hidden />
            <p className="mx-auto mt-3 max-w-xs font-sans text-[15px] leading-relaxed text-foreground">{say('no_show')}</p>
          </>
        )}
      </section>

      <div className="mx-4 mt-5 flex items-center justify-center gap-2 font-sans text-sm text-muted-foreground" data-testid="waitlist-who">
        <Users className="h-4 w-4" aria-hidden />
        {/* The guest's own name, as plain text: React escapes it. */}
        <span className="min-w-0 truncate">{v.name} · {say('party_of', { n: v.party_size })}</span>
      </div>

      {!ended && (
        <p className="mx-4 mt-4 text-center text-xs font-sans text-muted-foreground">{say('keep_open')}</p>
      )}

      {!ended && !asking && (
        <div className="mt-5 text-center">
          <button type="button" onClick={() => setAsking(true)} data-testid="waitlist-leave"
            className="inline-flex min-h-[44px] items-center rounded-full border border-border px-6 font-sans text-sm font-medium text-foreground hover:bg-muted">{say('leave')}</button>
        </div>
      )}
      {!ended && asking && (
        <div className="mx-4 mt-5 rounded-2xl border border-border bg-card px-4 py-4 text-center" role="alertdialog" aria-label={say('leave_ask')}>
          <p className="font-sans text-sm text-foreground">{say('leave_ask')}</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => setAsking(false)} className="min-h-[48px] flex-1 rounded-full border border-border font-sans text-sm font-medium">{say('leave_no')}</button>
            <button type="button" onClick={() => void onLeave()} disabled={leaving} data-testid="waitlist-leave-yes"
              className="min-h-[48px] flex-1 rounded-full bg-destructive font-sans text-sm font-semibold text-destructive-foreground disabled:opacity-70">{say('leave_yes')}</button>
          </div>
        </div>
      )}
      {ended && (
        <div className="mt-6 text-center">
          <Link to={WAITLIST_PATH} onClick={() => forgetWaitlistToken()}
            className="inline-flex min-h-[44px] items-center rounded-full border border-border px-6 font-sans text-sm font-medium">{say('join_again')}</Link>
        </div>
      )}
    </div>
  );
}
