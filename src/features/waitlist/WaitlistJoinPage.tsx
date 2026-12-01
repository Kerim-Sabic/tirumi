/**
 * /waitlist: the guest at the door joins the queue on their own phone. A first name and a party
 * size, nothing else: no phone number is asked for or kept. The place is the guest's token (made
 * here, kept in this browser, in the status link); the server limits what one device and one
 * restaurant can join, the queue's length and the largest party.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock3, Loader2, Minus, Plus, ShieldCheck, Users } from 'lucide-react';
import { useLanguageStore } from '@/lib/i18n';
import { usePageMeta } from '@/lib/seo/page-meta';
import LanguageSelector from '@/components/guest/LanguageSelector';
import { joinWaitlist, useWaitlistInfo } from './api';
import {
  cleanName, newWaitlistToken, rememberWaitlistToken, savedWaitlistToken, waitlistErrorKey, waitlistStatusPath, WAITLIST_PATH,
  type WaitlistErrorKey,
} from './model';
import { useWaitlistT, type WaitlistKey } from './strings';

const ERROR_TEXT: Record<WaitlistErrorKey, WaitlistKey> = {
  off: 'off', closed: 'closed', paused: 'paused', full: 'full', err_name: 'err_name', err_party: 'err_party',
  err_rate: 'err_rate', err_already: 'err_already', err_generic: 'err_generic',
};

export default function WaitlistJoinPage() {
  const navigate = useNavigate();
  const { say } = useWaitlistT();
  const locale = useLanguageStore((s) => s.locale);
  const info = useWaitlistInfo();
  const data = info.data;
  const [name, setName] = useState('');
  const [party, setParty] = useState(2);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  // One token per attempt, kept across retries of the same tap: the same token is the same place.
  const token = useRef<string | null>(null);
  usePageMeta({ title: say('title'), description: say('intro'), path: WAITLIST_PATH, locale, alternates: null });

  // A guest who already has a place goes back to it (the status page forgets it once it is over).
  useEffect(() => {
    const saved = savedWaitlistToken();
    if (saved) navigate(waitlistStatusPath(saved), { replace: true });
  }, [navigate]);

  const max = data?.max_party_size ?? 8;
  useEffect(() => { setParty((p) => Math.min(p, max)); }, [max]);

  const closedKey: WaitlistKey | null = !data ? null
    : !data.enabled ? 'off' : data.paused ? 'paused' : !data.open ? 'closed' : data.full ? 'full' : null;
  const nameOk = cleanName(name).length > 0;

  const submit = async () => {
    setTouched(true);
    if (!nameOk || sending) return;
    setSending(true);
    setError(null);
    token.current ??= newWaitlistToken();
    try {
      const { token: t } = await joinWaitlist({ name: cleanName(name), party, token: token.current });
      rememberWaitlistToken(t);
      navigate(waitlistStatusPath(t), { replace: true });
    } catch (e) {
      const { key, detail } = waitlistErrorKey(e);
      // A refusal is final for this token; a failed network call keeps it for the retry.
      if (key !== 'err_generic') token.current = null;
      setError(say(ERROR_TEXT[key], { n: detail ?? max }));
      setSending(false);
      void info.refetch();
    }
  };

  return (
    <div className="mx-auto min-h-screen max-w-xl bg-background pb-12" data-testid="waitlist-join">
      <header className="flex items-center gap-3 px-4 pt-4">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-sans font-medium uppercase tracking-[0.14em] text-muted-foreground">{data?.venue_name ?? ''}</p>
          <h1 className="font-serif text-[26px] font-semibold leading-tight tracking-tight text-foreground">{say('title')}</h1>
        </div>
        <LanguageSelector />
      </header>

      {info.isLoading && <div className="flex justify-center pt-24"><Loader2 className="h-7 w-7 animate-spin text-muted-foreground" aria-hidden /></div>}

      {data && closedKey && (
        <div className="mx-4 mt-6 rounded-3xl border border-border/70 bg-card px-5 py-6 text-center" data-testid="waitlist-closed" role="status">
          <Clock3 className="mx-auto h-7 w-7 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-serif text-lg font-semibold text-foreground">{say(closedKey)}</p>
        </div>
      )}

      {data && !closedKey && (
        <form className="px-4" onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate>
          <p className="mt-2 font-sans text-[15px] leading-relaxed text-muted-foreground">{say('intro')}</p>

          <section className="mt-5 rounded-3xl border border-border/70 bg-card px-4 py-4">
            <label className="block">
              <span className="font-sans text-sm font-medium text-foreground">{say('name')}</span>
              <input
                value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" maxLength={30} data-testid="waitlist-name"
                aria-invalid={touched && !nameOk} enterKeyHint="done"
                className={`mt-1.5 block h-12 w-full rounded-xl border bg-background px-4 font-sans text-[16px] text-foreground outline-none focus:ring-2 focus:ring-primary/40 ${touched && !nameOk ? 'border-destructive' : 'border-border'}`}
              />
              <span className={`mt-1 block text-xs font-sans ${touched && !nameOk ? 'text-destructive' : 'text-muted-foreground'}`}>
                {touched && !nameOk ? say('err_name') : say('name_hint')}
              </span>
            </label>

            <div className="mt-5">
              <p id="waitlist-party-label" className="font-sans text-sm font-medium text-foreground">{say('party')}</p>
              <div className="mt-2 flex items-center justify-between rounded-2xl border border-border bg-background px-2 py-1.5">
                <button type="button" aria-label="−1" onClick={() => setParty((p) => Math.max(1, p - 1))} disabled={party <= 1}
                  className="flex h-12 w-12 items-center justify-center rounded-full hover:bg-muted disabled:opacity-40" data-testid="waitlist-party-minus">
                  <Minus className="h-5 w-5" aria-hidden />
                </button>
                <span className="flex items-center gap-2 font-sans text-xl font-semibold tabular-nums text-foreground" aria-live="polite" aria-labelledby="waitlist-party-label" data-testid="waitlist-party">
                  <Users className="h-5 w-5 text-muted-foreground" aria-hidden /> {party}
                </span>
                <button type="button" aria-label="+1" onClick={() => setParty((p) => Math.min(max, p + 1))} disabled={party >= max}
                  className="flex h-12 w-12 items-center justify-center rounded-full hover:bg-muted disabled:opacity-40" data-testid="waitlist-party-plus">
                  <Plus className="h-5 w-5" aria-hidden />
                </button>
              </div>
              <p className="mt-1.5 text-xs font-sans text-muted-foreground">{say('party_up_to', { n: max })}</p>
            </div>
          </section>

          <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 font-sans text-sm text-muted-foreground" data-testid="waitlist-guide">
            <span>{say('waiting_now', { n: data.waiting ?? 0 })}</span>
            {data.estimate_minutes != null && <span>{say('est_join', { n: data.estimate_minutes })}</span>}
          </p>

          {error && (
            <p className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 font-sans text-sm text-foreground" role="alert" data-testid="waitlist-error">{error}</p>
          )}

          <button
            type="submit" disabled={sending} data-testid="waitlist-submit"
            className="mt-5 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full bg-primary px-6 font-sans text-[16px] font-semibold text-primary-foreground shadow-lg shadow-primary/20 disabled:opacity-70"
          >
            {sending ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden /> {say('joining')}</> : say('join')}
          </button>

          <p className="mt-4 flex items-start gap-2 font-sans text-xs leading-relaxed text-muted-foreground" data-testid="waitlist-privacy">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /> <span>{say('privacy')}</span>
          </p>
        </form>
      )}
    </div>
  );
}
