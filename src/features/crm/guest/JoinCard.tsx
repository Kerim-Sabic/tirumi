/**
 * The join card, offered after the order is sent (never before): the guest's
 * number, then one separate, unticked box per marketing channel the
 * restaurant uses, each showing the exact wording it records. Joining works
 * with every box unticked; ordering never depends on it. Only the guest's own
 * phone can tick a box: the server records the tick with the table's session
 * token and this phone's own guest token, which staff never have.
 */
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Stamp } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { useLanguageStore } from '@/lib/i18n';
import { useCartStore } from '@/lib/cart-store';
import { grantConsent, joinGuest, type GuestCrmState, type MarketingChannel } from '../api';
import { plausibleEmail, plausiblePhone, rewardWords } from '../guest-model';
import { useCrmText, type CrmStringKey } from '../strings';

const CHANNEL_NAME = { whatsapp: 'channel_whatsapp', email: 'channel_email' } as const satisfies Record<MarketingChannel, CrmStringKey>;

export default function JoinCard({ state, sessionId, sessionToken, onJoined, onDismiss }: {
  state: GuestCrmState;
  sessionId: string;
  sessionToken: string;
  onJoined: (guestToken: string) => void;
  onDismiss?: () => void;
}) {
  const ct = useCrmText();
  const locale = useLanguageStore((s) => s.locale);
  const clientId = useCartStore((s) => s.clientId);
  const ids = useId();
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [ticked, setTicked] = useState<Partial<Record<MarketingChannel, boolean>>>({});
  const [busy, setBusy] = useState(false);
  const [phoneError, setPhoneError] = useState(false);
  const [emailError, setEmailError] = useState(false);

  const loyalty = state.loyalty;
  const drafts = Object.values(state.texts.marketing).some((t) => t?.legal_review_pending);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const badPhone = !plausiblePhone(phone);
    const badEmail = !!ticked.email && !plausibleEmail(email);
    setPhoneError(badPhone);
    setEmailError(badEmail);
    if (badPhone || badEmail) return;
    setBusy(true);
    try {
      const joined = await joinGuest({ sessionId, sessionToken, phone, language: locale, clientId });
      for (const channel of state.channels) {
        const text = state.texts.marketing[channel];
        if (!ticked[channel] || !text) continue;
        await grantConsent({
          sessionId, sessionToken, guestToken: joined.guest_token, channel, purpose: 'marketing', textId: text.id,
          ageConfirmed: true, email: channel === 'email' ? email : null,
        });
      }
      onJoined(joined.guest_token);
    } catch (err) {
      toast.error((err as Error).message || ct('error_generic'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-3xl border border-border/70 bg-card p-4 text-start shadow-[0_1px_2px_rgba(20,30,25,0.04)]" aria-labelledby={`${ids}-title`} data-crm-join>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary" aria-hidden>
          <Stamp className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 id={`${ids}-title`} className="font-serif text-lg font-semibold leading-tight text-foreground">{ct('join_title')}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {loyalty
              ? <>{ct('join_offer', { reward: rewardWords(loyalty, locale), n: loyalty.stamps_required - loyalty.head_start })}{' '}
                  {loyalty.head_start > 0 && ct('join_head_start', { head: loyalty.head_start })}</>
              : ct('join_no_loyalty')}
          </p>
        </div>
      </div>

      <form onSubmit={submit} className="mt-4 space-y-3" noValidate>
        <div>
          <label htmlFor={`${ids}-phone`} className="text-sm font-medium text-foreground">{ct('phone_label')}</label>
          <Input
            id={`${ids}-phone`} type="tel" inputMode="tel" autoComplete="tel" dir="ltr"
            placeholder={ct('phone_placeholder')} value={phone}
            onChange={(e) => { setPhone(e.target.value); setPhoneError(false); }}
            aria-invalid={phoneError} aria-describedby={phoneError ? `${ids}-phone-err` : `${ids}-notice`}
            className="mt-1 h-12 rounded-2xl text-base"
          />
          {phoneError && <p id={`${ids}-phone-err`} className="mt-1 text-sm text-destructive">{ct('phone_invalid')}</p>}
          <p id={`${ids}-notice`} className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            {ct('join_notice', { venue: state.venue_name })}{' '}
            <Link to="/guest/me" className="underline underline-offset-2">{ct('privacy_link')}</Link>
          </p>
        </div>

        {state.channels.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-muted-foreground">{ct('optional_offers')}</legend>
            {state.channels.map((channel) => {
              const text = state.texts.marketing[channel];
              if (!text) return null;
              const id = `${ids}-${channel}`;
              return (
                <div key={channel} className="rounded-2xl border border-border/70 p-3">
                  <div className="flex items-start gap-3">
                    <Checkbox
                      id={id} checked={!!ticked[channel]} className="mt-0.5 h-5 w-5"
                      onCheckedChange={(v) => setTicked((t) => ({ ...t, [channel]: v === true }))}
                      data-consent-channel={channel}
                    />
                    <label htmlFor={id} className="min-w-0 cursor-pointer text-sm leading-snug text-foreground">
                      <span className="font-medium">{ct(CHANNEL_NAME[channel])}:</span> {text.body}
                    </label>
                  </div>
                  {channel === 'email' && ticked.email && (
                    <div className="mt-2 ps-8">
                      <label htmlFor={`${ids}-email`} className="sr-only">{ct('email_label')}</label>
                      <Input
                        id={`${ids}-email`} type="email" inputMode="email" autoComplete="email" dir="ltr"
                        placeholder={ct('email_label')} value={email}
                        onChange={(e) => { setEmail(e.target.value); setEmailError(false); }}
                        aria-invalid={emailError} className="h-11 rounded-xl"
                      />
                      {emailError && <p className="mt-1 text-sm text-destructive">{ct('email_invalid')}</p>}
                    </div>
                  )}
                </div>
              );
            })}
            {drafts && <p className="text-[11px] text-muted-foreground">{ct('draft_note')}</p>}
          </fieldset>
        )}

        <Button type="submit" disabled={busy} className="h-12 w-full rounded-2xl font-semibold">
          {busy ? <><Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden />{ct('joining')}</> : ct('join_button')}
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p className="text-xs text-muted-foreground">{ct('no_service_change')}</p>
          {onDismiss && (
            <button type="button" onClick={onDismiss} className="min-h-[44px] rounded-xl px-2 text-sm font-medium text-muted-foreground hover:text-foreground">
              {ct('not_now')}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
