/**
 * Guests → Loyalty (crm-research 6.2 M6, M11; 6.6): the stamp card's rules with a live
 * preview of the guest's card, and the staff misuse report under it. Stamps come only
 * from paid orders (the server's crm_on_payment); this page sets the rules, never stamps.
 */
import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Gift, Loader2, Minus, Plus, ShieldAlert, Stamp } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { AdminOutletContext } from '@/components/admin/AdminLayout';
import { AdminCard, AdminCardContent, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import { AdminSection } from '@/components/admin/AdminPage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatMoney } from '@/contracts/money';
import { saveLoyalty, useCrmOverview, useLoyalty, useMisuse, type LoyaltyProgram } from '../api';
import { LOYALTY_DEFAULTS, checkLoyalty, dateTimeText, moneyInput, parseMoney, plural, rewardText } from './model';
import { ErrorCard, Field, INPUT, Pill, SELECT, SwitchRow } from './ui';
import { useCurrency, useWrite } from './hooks';

interface MenuItemLite { id: string; name: string }

/** The dishes and drinks a reward can be, read the way the other admin screens read the menu. */
function useMenuItems() {
  return useQuery({
    queryKey: ['crm', 'menu-items'],
    queryFn: async (): Promise<MenuItemLite[]> => {
      const { data, error } = await supabase.from('menu_items').select('id, name').order('name');
      if (error) throw new Error(error.message);
      return (data ?? []) as MenuItemLite[];
    },
    staleTime: 60_000,
  });
}

const Stepper = ({ id, value, min, max, onChange, label }: { id: string; value: number; min: number; max: number; onChange: (n: number) => void; label: string }) => (
  <div className="flex items-center gap-1.5">
    <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0 md:h-10 md:w-10" disabled={value <= min} aria-label={`${label}: one less`} onClick={() => onChange(Math.max(min, value - 1))}>
      <Minus className="h-4 w-4" />
    </Button>
    <Input
      id={id}
      inputMode="numeric"
      value={String(value)}
      onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '').slice(0, 3)); if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n))); }}
      className="h-11 w-16 text-center tabular-nums md:h-10"
    />
    <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0 md:h-10 md:w-10" disabled={value >= max} aria-label={`${label}: one more`} onClick={() => onChange(Math.min(max, value + 1))}>
      <Plus className="h-4 w-4" />
    </Button>
  </div>
);

/** The card as the guest sees it on their phone after joining. */
export const CardPreview = ({ p, reward, venue, currency }: { p: LoyaltyProgram; reward: string; venue: string; currency: string }) => {
  const slots = Math.max(2, Math.min(20, p.stamps_required));
  const filled = Math.min(p.head_start, slots - 1);
  return (
    <div className="mx-auto w-full max-w-sm rounded-2xl border border-border/80 bg-background p-4 shadow-lux" aria-label="Preview of the guest's card">
      <p className="text-[11px] font-sans font-semibold uppercase tracking-[0.14em] text-muted-foreground">{venue}</p>
      <p className="mt-1 font-serif text-lg font-semibold leading-snug text-foreground">{reward}</p>
      <p className="mt-0.5 text-[13px] font-sans text-muted-foreground">
        after {plural(slots - filled, 'visit')}{p.head_start > 0 ? `; you start with ${plural(filled, 'stamp')}` : ''}.
      </p>
      <div className="mt-3 grid grid-cols-6 gap-2" role="img" aria-label={`${filled} of ${slots} stamps filled`}>
        {Array.from({ length: slots }, (_, i) => {
          const last = i === slots - 1;
          const on = i < filled;
          return (
            <span key={i} className={cn('grid aspect-square place-items-center rounded-full border-2',
              on ? 'border-primary bg-primary text-primary-foreground' : last ? 'border-dashed border-accent text-accent' : 'border-dashed border-border text-muted-foreground/50')}>
              {last ? <Gift className="h-4 w-4" /> : on ? <Stamp className="h-3.5 w-3.5" /> : null}
            </span>
          );
        })}
      </div>
      <p className="mt-3 text-xs font-sans text-muted-foreground">
        One stamp per paid order{p.min_order_minor > 0 ? ` of ${formatMoney(p.min_order_minor, currency)} or more` : ''}, at most {plural(p.daily_cap, 'stamp')} a day.
        The reward is valid {plural(p.reward_valid_days, 'day')}.
      </p>
    </div>
  );
};

const ProgramForm = ({ initial, fresh }: { initial: LoyaltyProgram; fresh: boolean }) => {
  const venue = useOutletContext<AdminOutletContext | null>()?.venueName ?? 'Your restaurant';
  const currency = useCurrency();
  const items = useMenuItems();
  const loyaltyOn = useCrmOverview().data?.features.loyalty;
  const [p, setP] = useState<LoyaltyProgram>(initial);
  const [minOrder, setMinOrder] = useState(moneyInput(initial.min_order_minor));
  const [amount, setAmount] = useState(moneyInput(initial.reward_amount_minor));
  const [tried, setTried] = useState(false);
  const { run, busy } = useWrite();
  useEffect(() => { setP(initial); setMinOrder(moneyInput(initial.min_order_minor)); setAmount(moneyInput(initial.reward_amount_minor)); }, [initial]);

  const minOrderMinor = parseMoney(minOrder);
  const amountMinor = parseMoney(amount);
  const program: LoyaltyProgram = { ...p, min_order_minor: minOrderMinor ?? 0, reward_amount_minor: p.reward_kind === 'amount' ? amountMinor ?? 0 : 0, reward_item_id: p.reward_kind === 'item' ? p.reward_item_id : null };
  const problems = checkLoyalty(program);
  if (minOrderMinor === null) problems.unshift({ field: 'min_order', message: 'The minimum order is an amount, e.g. 5,00, or empty for none.' });
  if (p.reward_kind === 'amount' && amountMinor === null) problems.unshift({ field: 'reward_amount', message: 'The reward is an amount, e.g. 3,00.' });
  const of = (f: string) => (tried ? problems.find((x) => x.field === f)?.message ?? null : null);
  const itemName = items.data?.find((i) => i.id === p.reward_item_id)?.name ?? null;
  const set = (patch: Partial<LoyaltyProgram>) => setP((x) => ({ ...x, ...patch }));

  const save = async () => {
    setTried(true);
    if (problems.length) return;
    const payload = { ...program, reward_label: program.reward_label?.trim() || null, reward_label_bs: program.reward_label_bs?.trim() || null, reward_label_ar: program.reward_label_ar?.trim() || null };
    await run({
      intent: `loyalty:${JSON.stringify(payload)}`,
      work: (key) => saveLoyalty(payload, key),
      success: payload.is_active ? 'Saved. Guests see the new card from their next order.' : 'Saved. The card is not offered while it is off.',
      failure: 'Not saved',
    });
  };

  const unit = currency === 'BAM' ? 'KM' : currency;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <AdminCard>
        <AdminCardHeader icon={Stamp} title="The stamp card" description={fresh ? 'Not set up yet. These are the suggested starting rules: change them and save.' : 'Changes reach guests from their next order. Stamps already earned stay.'} />
        <AdminCardContent className="space-y-6">
          {loyaltyOn === false && (
            <p className="rounded-xl bg-muted/70 px-3.5 py-2.5 text-[13px] font-sans text-muted-foreground">The stamp card is switched off for this restaurant: you can prepare it here, but guests are not offered it.</p>
          )}
          <div className="grid grid-cols-1 gap-5 min-[480px]:grid-cols-2">
            <Field id="crm-l-stamps" label="Stamps on the card" problem={of('stamps_required')} help="The reward comes with the last one. 6 suits coffee.">
              <Stepper id="crm-l-stamps" label="Stamps on the card" value={p.stamps_required} min={2} max={20} onChange={(n) => set({ stamps_required: n, head_start: Math.min(p.head_start, n - 1) })} />
            </Field>
            <Field id="crm-l-head" label="Head start" problem={of('head_start')} help="Stamps given on joining. A card already begun is finished more often.">
              <Stepper id="crm-l-head" label="Head start" value={p.head_start} min={0} max={p.stamps_required - 1} onChange={(n) => set({ head_start: n })} />
            </Field>
            <Field id="crm-l-min" label={`Minimum order (${unit})`} problem={of('min_order')} help="A paid order below it earns no stamp. Empty for none.">
              <Input id="crm-l-min" inputMode="decimal" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} className={INPUT} placeholder="0,00" />
            </Field>
            <Field id="crm-l-cap" label="Most stamps per guest per day" problem={of('daily_cap')} help="Stops one phone collecting a card in an evening.">
              <Stepper id="crm-l-cap" label="Most stamps per day" value={p.daily_cap} min={1} max={10} onChange={(n) => set({ daily_cap: n })} />
            </Field>
          </div>

          <fieldset className="space-y-3">
            <legend className="text-[13px] font-sans font-medium text-foreground">The reward</legend>
            <div role="radiogroup" aria-label="Reward kind" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 sm:inline-grid">
              {([['item', 'A free dish or drink'], ['amount', 'An amount off']] as const).map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={p.reward_kind === k} onClick={() => set({ reward_kind: k })}
                  className={cn('min-h-[44px] rounded-lg px-3 text-sm font-sans font-medium transition-colors md:min-h-[36px]', p.reward_kind === k ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-5 min-[480px]:grid-cols-2">
              {p.reward_kind === 'item' ? (
                <Field id="crm-l-item" label="Dish or drink" problem={of('reward_item_id')}>
                  {items.isLoading ? <Skeleton className="h-11 w-full md:h-10" /> : (
                    <select id="crm-l-item" className={SELECT} value={p.reward_item_id ?? ''} onChange={(e) => set({ reward_item_id: e.target.value || null })}>
                      <option value="">Choose from the menu…</option>
                      {(items.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                    </select>
                  )}
                </Field>
              ) : (
                <Field id="crm-l-amount" label={`Amount off (${unit})`} problem={of('reward_amount')}>
                  <Input id="crm-l-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={INPUT} placeholder="3,00" />
                </Field>
              )}
              <Field id="crm-l-valid" label="Reward valid for (days)" problem={of('reward_valid_days')}>
                <Input id="crm-l-valid" inputMode="numeric" value={String(p.reward_valid_days)} onChange={(e) => set({ reward_valid_days: Number(e.target.value.replace(/\D/g, '').slice(0, 3)) || 0 })} className={INPUT} />
              </Field>
              <Field id="crm-l-label-en" label="What guests read (English)" optional help="Empty: worded from the dish or amount.">
                <Input id="crm-l-label-en" value={p.reward_label ?? ''} maxLength={60} onChange={(e) => set({ reward_label: e.target.value })} className={INPUT} placeholder={rewardText({ ...program, reward_label: null }, itemName, currency)} />
              </Field>
              <Field id="crm-l-label-bs" label="What guests read (Bosnian)" optional>
                <Input id="crm-l-label-bs" value={p.reward_label_bs ?? ''} maxLength={60} onChange={(e) => set({ reward_label_bs: e.target.value })} className={INPUT} placeholder="npr. Besplatna kafa" />
              </Field>
              <Field id="crm-l-label-ar" label="What guests read (Arabic)" optional help="Empty: Arabic guests read the English text.">
                <Input id="crm-l-label-ar" value={p.reward_label_ar ?? ''} maxLength={60} onChange={(e) => set({ reward_label_ar: e.target.value })} className={INPUT} dir="rtl" lang="ar" placeholder="مثلاً: قهوة مجانية" />
              </Field>
            </div>
          </fieldset>

          <div className="rounded-lg border border-border/70 px-3">
            <SwitchRow id="crm-l-active" title="Offer the card to guests" help="Off: no new stamps; rewards already earned can still be used." checked={p.is_active} onCheckedChange={(on) => set({ is_active: on })} />
          </div>

          {tried && problems.length > 0 && (
            <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-[13px] font-sans text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{problems[0].message}
            </p>
          )}
          <div className="flex justify-end">
            <Button className="min-h-[44px] w-full gap-2 sm:w-auto sm:min-w-[140px]" disabled={!!busy} onClick={() => { void save(); }}>
              {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</> : 'Save the card'}
            </Button>
          </div>
        </AdminCardContent>
      </AdminCard>

      <div className="space-y-3 lg:sticky lg:top-24 lg:self-start">
        <p className="text-center text-[11px] font-sans font-semibold uppercase tracking-[0.14em] text-muted-foreground">What guests see</p>
        <CardPreview p={program} reward={rewardText(program, itemName, currency)} venue={venue} currency={currency} />
      </div>
    </div>
  );
};

const MisuseReport = () => {
  const q = useMisuse(30);
  return (
    <AdminSection title="Staff report" description="Stamps, rewards and codes per member of staff, last 30 days. Stamps by hand and many stamps on one guest are what to look at.">
      {q.isLoading ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : q.error || !q.data ? (
        <ErrorCard what="The staff report" error={q.error} onRetry={() => { void q.refetch(); }} />
      ) : (
        <div className="space-y-4">
          {q.data.alerts.length > 0 && (
            <AdminCard className="border-destructive/40">
              <AdminCardHeader icon={ShieldAlert} tone="destructive" title="Many stamps on one guest" description="Three or more stamp events within 24 hours. It may be fine (a group paying separately); check who gave them." />
              <AdminCardContent>
                <ul className="divide-y divide-border/60 rounded-xl border border-border/70">
                  {q.data.alerts.map((a) => (
                    <li key={a.guest_id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-[13px] font-sans">
                      <span className="min-w-0 break-words font-medium text-foreground">{a.guest_label}</span>
                      <span className="text-muted-foreground tabular-nums"><Pill tone="bad">{a.stamp_events_24h} in 24 h</Pill> last {dateTimeText(a.last_at)}</span>
                    </li>
                  ))}
                </ul>
              </AdminCardContent>
            </AdminCard>
          )}
          {q.data.staff.length === 0 ? (
            <AdminCard><EmptyState icon={Stamp} title="Nothing to report" hint="No stamp, reward or code in the last 30 days." /></AdminCard>
          ) : (
            <AdminCard className="overflow-hidden">
              <div className="hidden grid-cols-[minmax(0,1fr)_repeat(4,6.5rem)] gap-2 border-b border-border/70 px-5 py-2.5 text-[11px] font-sans font-semibold uppercase tracking-wide text-muted-foreground md:grid">
                <span>Staff</span><span className="text-end">By hand</span><span className="text-end">Rewards</span><span className="text-end">Codes</span><span className="text-end">From payments</span>
              </div>
              <ul className="divide-y divide-border/60">
                {q.data.staff.map((s) => (
                  <li key={s.user_id ?? s.name} className="px-4 py-3 md:grid md:grid-cols-[minmax(0,1fr)_repeat(4,6.5rem)] md:items-center md:gap-2 md:px-5">
                    <p className="break-words text-sm font-sans font-medium text-foreground">{s.name}</p>
                    <dl className="mt-1.5 grid grid-cols-4 gap-1 text-xs font-sans md:contents">
                      {([['By hand', s.manual_stamps, s.manual_stamps > 0], ['Rewards', s.rewards_confirmed, false], ['Codes', s.codes_confirmed, false], ['Payments', s.stamps_from_payments, false]] as const).map(([k, v, flag]) => (
                        <div key={k} className="md:text-end">
                          <dt className="text-muted-foreground md:sr-only">{k}</dt>
                          <dd className={cn('font-semibold tabular-nums text-foreground', flag && 'text-amber-700 dark:text-amber-400')}>{v}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>
            </AdminCard>
          )}
        </div>
      )}
    </AdminSection>
  );
};

const LoyaltyTab = () => {
  const q = useLoyalty();
  const initial = useMemo(() => q.data ?? LOYALTY_DEFAULTS, [q.data]);
  return (
    <div className="space-y-10">
      {q.isLoading ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]"><Skeleton className="h-[560px] rounded-2xl" /><Skeleton className="h-64 rounded-2xl" /></div>
      ) : q.error ? (
        <ErrorCard what="The stamp card" error={q.error} onRetry={() => { void q.refetch(); }} />
      ) : (
        <ProgramForm initial={initial} fresh={!q.data} />
      )}
      <MisuseReport />
    </div>
  );
};

export default LoyaltyTab;
