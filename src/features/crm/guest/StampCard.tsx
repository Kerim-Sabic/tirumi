/**
 * The guest's card on their phone: while the number is unconfirmed, the code
 * to send on WhatsApp; once confirmed, the stamps, and any reward with its
 * short-lived single-use code for the waiter.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, Gift, Loader2, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { formatMoney } from '@/contracts/money';
import { useLanguageStore } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { rewardCode, type GuestCrmState, type GuestMember } from '../api';
import { minutesUntil, rewardWords, shortDate, stampSlots, stampsLeft } from '../guest-model';
import { useCrmText } from '../strings';

const panel = 'rounded-3xl border border-border/70 bg-card p-4 text-start shadow-[0_1px_2px_rgba(20,30,25,0.04)]';

export function ConfirmCard({ member }: { member: GuestMember }) {
  const ct = useCrmText();
  const v = member.verification;
  return (
    <section className={panel} data-crm-confirm aria-live="polite">
      <h2 className="font-serif text-lg font-semibold text-foreground">{ct('confirm_title')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{ct('confirm_body')}</p>
      {v && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-muted/60 px-4 py-3">
          <span className="text-xs text-muted-foreground">{ct('confirm_code')}</span>
          <span dir="ltr" className="font-mono text-xl font-semibold tracking-[0.25em] text-foreground" data-crm-code>{v.code}</span>
        </div>
      )}
      {v?.wa_link ? (
        <Button asChild className="mt-3 h-12 w-full rounded-2xl font-semibold">
          <a href={v.wa_link} target="_blank" rel="noopener noreferrer"><MessageCircle className="me-2 h-4 w-4" aria-hidden />{ct('confirm_button')}</a>
        </Button>
      ) : null}
      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> {ct('confirm_waiting')}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{ct('confirm_no_whatsapp')}</p>
    </section>
  );
}

function RewardRow({ reward, token, label }: { reward: GuestMember['rewards'][number]; token: string; label: string }) {
  const ct = useCrmText();
  const locale = useLanguageStore((s) => s.locale);
  const [code, setCode] = useState<{ code: string; until: string } | null>(
    reward.code && reward.code_expires_at ? { code: reward.code, until: reward.code_expires_at } : null);
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!code) return;
    const id = window.setInterval(() => tick((n) => n + 1), 15_000);
    return () => window.clearInterval(id);
  }, [code]);
  const left = code ? minutesUntil(code.until) : 0;
  const show = async () => {
    setBusy(true);
    try {
      const r = await rewardCode(token, reward.id);
      setCode({ code: r.code, until: r.code_expires_at });
    } catch (e) {
      toast.error((e as Error).message || ct('error_generic'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 rounded-2xl border border-primary/30 bg-primary/5 p-3" data-crm-reward>
      <div className="flex items-center gap-3">
        <Gift className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">{ct('reward_ready')}: {label}</p>
          <p className="text-xs text-muted-foreground">{ct('reward_expires', { date: shortDate(reward.expires_at, locale) })}</p>
        </div>
      </div>
      {code && left > 0 ? (
        <div className="mt-3 text-center">
          <p dir="ltr" className="font-mono text-3xl font-semibold tracking-[0.3em] text-foreground" data-crm-reward-code>{code.code}</p>
          <p className="mt-1 text-xs text-muted-foreground">{ct('reward_code_help', { min: left })}</p>
        </div>
      ) : (
        <Button onClick={show} disabled={busy} className="mt-3 h-11 w-full rounded-xl font-semibold">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : ct('reward_show')}
        </Button>
      )}
    </div>
  );
}

export default function StampCard({ state, member, token, compact = false }: {
  state: GuestCrmState;
  member: GuestMember;
  token: string;
  compact?: boolean;
}) {
  const ct = useCrmText();
  const locale = useLanguageStore((s) => s.locale);
  const loyalty = state.loyalty;
  if (!member.verified) return <ConfirmCard member={member} />;
  const stamps = member.stamps ?? 0;
  const label = loyalty ? rewardWords(loyalty, locale) : '';
  return (
    <section className={panel} data-crm-card aria-label={ct('card_title')}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-serif text-lg font-semibold text-foreground">
          {member.first_name ? `${ct('card_title')} · ${member.first_name}` : ct('card_title')}
        </h2>
        {loyalty && <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">{ct('card_progress', { stamps, n: loyalty.stamps_required })}</span>}
      </div>
      {loyalty && (
        <>
          <ol className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(loyalty.stamps_required, 6)}, minmax(0, 2.75rem))` }} aria-hidden>
            {stampSlots(stamps, loyalty.stamps_required).map((on, i) => (
              <li key={i} className={cn('flex aspect-square items-center justify-center rounded-full border-2 transition-colors',
                on ? 'border-primary bg-primary text-primary-foreground' : 'border-dashed border-border bg-background')}>
                {on ? <Check className="h-4 w-4" /> : i === loyalty.stamps_required - 1 ? <Gift className="h-4 w-4 text-muted-foreground" /> : null}
              </li>
            ))}
          </ol>
          <p className="mt-2 text-sm text-muted-foreground">{ct('card_left', { left: stampsLeft(stamps, loyalty.stamps_required), reward: label })}</p>
          {!compact && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {ct('card_rules', { min: formatMoney(loyalty.min_order_minor, loyalty.currency as 'BAM', locale), cap: loyalty.daily_cap })}
            </p>
          )}
        </>
      )}
      {member.rewards.map((r) => <RewardRow key={r.id} reward={r} token={token} label={label} />)}
      {!compact && (
        <Link to="/guest/me" className="mt-3 flex min-h-[44px] items-center justify-between rounded-xl text-sm font-medium text-foreground hover:text-primary">
          {ct('my_data')} <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden />
        </Link>
      )}
    </section>
  );
}
