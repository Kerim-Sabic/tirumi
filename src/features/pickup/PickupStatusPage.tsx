/**
 * /pickup/order/:token: the guest's take-away order, live. The order number is
 * big enough to hold up at the counter; the four steps (received, preparing,
 * ready for pickup, collected) follow the kitchen within a second or two
 * (pickup_signals), with a timed read as the floor.
 */
import { Link, useParams } from 'react-router-dom';
import { Check, ChefHat, Clock3, Loader2, PackageCheck, ShoppingBag, XCircle } from 'lucide-react';
import { formatMoney } from '@/contracts/money';
import { getLocalizedName, useLanguageStore } from '@/lib/i18n';
import { usePageMeta } from '@/lib/seo/page-meta';
import LanguageSelector from '@/components/guest/LanguageSelector';
import { usePickupStatus } from './api';
import { PICKUP_PATH, STATUS_STEPS, statusIndex, whenText, type PickupStatus } from './model';
import { usePickupT, type PickupKey } from './strings';

const ICONS = { received: Clock3, preparing: ChefHat, ready: PackageCheck, collected: Check } as const;
const STEP_KEY: Record<Exclude<PickupStatus, 'cancelled'>, PickupKey> = {
  received: 'st_received', preparing: 'st_preparing', ready: 'st_ready', collected: 'st_collected',
};

export default function PickupStatusPage() {
  const { token } = useParams<{ token: string }>();
  const say = usePickupT();
  const locale = useLanguageStore((s) => s.locale);
  const q = usePickupStatus(token);
  const o = q.data;
  const tz = 'Europe/Sarajevo';
  usePageMeta({ title: `${say('title')}${o ? ` #${o.pickup_number}` : ''}`, description: say('intro'), path: '/pickup/order', locale, alternates: null });

  if (q.isLoading) {
    return <div className="flex min-h-screen items-center justify-center bg-background"><Loader2 className="h-7 w-7 animate-spin text-muted-foreground" aria-hidden /></div>;
  }
  if (!o) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6 text-center">
        <ShoppingBag className="h-8 w-8 text-muted-foreground" aria-hidden />
        <p className="mt-3 font-serif text-lg font-semibold text-foreground">{say('not_found')}</p>
        <Link to={PICKUP_PATH} className="mt-6 inline-flex min-h-[44px] items-center rounded-full border border-border px-6 font-sans text-sm font-medium">{say('new_order')}</Link>
      </div>
    );
  }

  // "12:15" today; "Tomorrow 12:15" or "Sat 6 Dec 12:15" for an order placed ahead.
  const at = whenText(o.pickup_at, tz, undefined, locale, { today: say('day_today'), tomorrow: say('day_tomorrow') });
  const idx = statusIndex(o.status);
  const ready = o.status === 'ready';
  const head: string = o.status === 'cancelled' ? say('head_cancelled')
    : o.status === 'collected' ? say('head_collected')
      : ready ? say('head_ready')
        : o.status === 'preparing' ? say('head_preparing')
          : o.scheduled ? say('head_scheduled', { time: at }) : say('head_received');
  const when = o.asap ? say('pickup_asap', { time: at }) : say('pickup_at', { time: at });
  const money = (minor: number) => formatMoney(minor, (o.currency || 'BAM') as 'BAM', locale);

  return (
    <div className="min-h-screen bg-background pb-16" data-testid="pickup-status" data-status={o.status}>
      <header className="flex items-center gap-3 px-4 pt-4">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-sans font-medium uppercase tracking-[0.14em] text-muted-foreground">{o.venue_name}</p>
          <p className="font-serif text-lg font-semibold text-foreground">{say('title')}</p>
        </div>
        <LanguageSelector />
      </header>

      <section
        aria-live="polite"
        className={`mx-4 mt-4 rounded-[28px] border px-5 pb-6 pt-5 text-center transition-colors ${
          ready ? 'border-primary bg-primary text-primary-foreground shadow-xl shadow-primary/25'
            : o.status === 'cancelled' ? 'border-destructive/30 bg-destructive/5' : 'border-border/70 bg-card'}`}
      >
        <p className={`text-xs font-sans font-semibold uppercase tracking-[0.16em] ${ready ? 'text-primary-foreground/80' : 'text-muted-foreground'}`}>{say('order_number')}</p>
        <p className="mt-1 font-sans text-[88px] font-bold leading-none tracking-tight tabular-nums" data-testid="pickup-number">
          {o.pickup_number}
        </p>
        <p className={`mt-3 font-serif text-[22px] font-semibold leading-snug ${ready ? '' : 'text-foreground'}`}>{head}</p>
        {o.status === 'cancelled'
          ? <p className="mt-1 text-sm font-sans text-muted-foreground">{say('cancelled_sub')}</p>
          : o.status !== 'collected' && <p className={`mt-1 text-sm font-sans ${ready ? 'text-primary-foreground/85' : 'text-muted-foreground'}`}>{ready ? say('show_number') : when}</p>}
      </section>

      {o.status !== 'cancelled' && (
        <ol className="mx-4 mt-5 grid grid-cols-4 gap-1" aria-label={head}>
          {STATUS_STEPS.map((s, i) => {
            const Icon = ICONS[s as keyof typeof ICONS];
            const done = i <= idx;
            const current = i === idx;
            return (
              <li key={s} className="flex flex-col items-center text-center" aria-current={current ? 'step' : undefined}>
                <span className="flex w-full items-center">
                  <span className={`h-0.5 flex-1 ${i === 0 ? 'opacity-0' : done ? 'bg-primary' : 'bg-border'}`} />
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 ${
                    done ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground'} ${current && !ready ? 'ring-4 ring-primary/15' : ''}`}>
                    <Icon className="h-[18px] w-[18px]" aria-hidden />
                  </span>
                  <span className={`h-0.5 flex-1 ${i === STATUS_STEPS.length - 1 ? 'opacity-0' : i < idx ? 'bg-primary' : 'bg-border'}`} />
                </span>
                <span className={`mt-1.5 text-[11px] font-sans leading-tight ${done ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>{say(STEP_KEY[s as keyof typeof STEP_KEY])}</span>
              </li>
            );
          })}
        </ol>
      )}
      {o.status === 'cancelled' && (
        <p className="mx-4 mt-4 flex items-center justify-center gap-2 text-sm font-sans text-destructive"><XCircle className="h-4 w-4" aria-hidden /> {say('st_cancelled')}</p>
      )}

      <section className="mx-4 mt-6 overflow-hidden rounded-3xl border border-border/70 bg-card">
        <p className="border-b border-border/70 px-4 py-3 text-sm font-sans font-semibold text-foreground">{o.guest_name ? `${say('your_order')} · ${o.guest_name}` : say('your_order')}</p>
        <ul className="divide-y divide-border/70">
          {o.lines.map((l, i) => (
            <li key={i} className="flex items-start gap-3 px-4 py-3 font-sans text-sm">
              <span className="w-7 shrink-0 font-semibold tabular-nums text-foreground">{l.quantity}×</span>
              <span className="min-w-0 flex-1 text-foreground">
                {getLocalizedName(l, locale)}
                {(l.modifiers ?? []).length > 0 && (
                  <span className="block text-xs text-muted-foreground">{(l.modifiers ?? []).map((m) => getLocalizedName(m, locale)).join(', ')}</span>
                )}
              </span>
              <span className="shrink-0 tabular-nums text-foreground">{money(l.line_total_minor)}</span>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between border-t border-border/70 bg-muted/30 px-4 py-3 font-sans">
          <span className="text-sm text-muted-foreground">{o.paid ? say('paid') : say('to_pay')}</span>
          <span className="text-base font-semibold tabular-nums text-foreground">{money(o.total_minor)}</span>
        </div>
      </section>

      {o.status !== 'collected' && o.status !== 'cancelled' && (
        <p className="mx-4 mt-4 text-center text-xs font-sans text-muted-foreground">{say('live')} {say('keep_link')}</p>
      )}
      {(o.status === 'collected' || o.status === 'cancelled') && (
        <div className="mt-6 text-center">
          <Link to={PICKUP_PATH} className="inline-flex min-h-[44px] items-center rounded-full border border-border px-6 font-sans text-sm font-medium">{say('new_order')}</Link>
        </div>
      )}
    </div>
  );
}
