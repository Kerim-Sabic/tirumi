/**
 * /pickup/checkout: the take-away order, when to collect it (as soon as
 * possible or one of today's times), the guest's name and phone number, and
 * the confirmation. Payment is at the counter when they collect it.
 *
 * The server decides everything that matters (guest_place_pickup_order): a
 * full slot, a pause, a dish that sold out, a price that changed. This screen
 * shows its answer in the guest's language and keeps the cart so they can fix
 * it and send again with the same checkout key.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, ArrowLeft, Banknote, Loader2, Minus, Plus, ShoppingBag, Zap } from 'lucide-react';
import { useCartStore } from '@/lib/cart-store';
import { getLocalizedName, useI18n, useLanguageStore } from '@/lib/i18n';
import { priceChanges, unavailableItemIds } from '@/lib/guest-api';
import SmartImage from '@/components/ui/SmartImage';
import { PriceTag } from '@/components/guest/PriceTag';
import LineOptions from '@/features/modifiers/LineOptions';
import { MENU_TIME_KEYS } from '@/features/menu-time/api';
import { PICKUP_KEYS, placePickupOrder, useGuestPickup } from './api';
import {
  clock, dayText, formProblems, normalizePhone, PICKUP_PATH, pickupDays, pickupErrorKey, pickupStatusPath, slotsByHour, toOrderLines,
  type FormProblem,
} from './model';
import { usePickupT } from './strings';

const CONTACT_KEY = 'tirumi:pickup-contact';
function savedContact(): { name: string; phone: string } {
  try {
    const raw = localStorage.getItem(CONTACT_KEY);
    const v = raw ? JSON.parse(raw) : null;
    return { name: typeof v?.name === 'string' ? v.name : '', phone: typeof v?.phone === 'string' ? v.phone : '' };
  } catch { return { name: '', phone: '' }; }
}

export default function PickupCheckoutPage() {
  const say = usePickupT();
  const { price } = useI18n();
  const locale = useLanguageStore((s) => s.locale);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const pickup = useGuestPickup();
  const items = useCartStore((s) => s.items);
  const unavailable = useCartStore((s) => s.unavailableIds);
  const { updateQuantity, beginCheckout, finishCheckout, clearCart, setUnavailable, applyServerPrices } = useCartStore.getState();
  const initial = useMemo(savedContact, []);
  const [name, setName] = useState(initial.name);
  const [phone, setPhone] = useState(initial.phone);
  const [when, setWhen] = useState<'asap' | string | null>(null);
  const [dayPick, setDayPick] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const state = pickup.data;
  const tz = state?.time_zone ?? 'Europe/Sarajevo';
  // Today's slots (not yet over) and, when the restaurant takes orders ahead, the coming days'.
  const days = pickupDays(state, tz).map((d) => ({ ...d, slots: d.slots.filter((s) => new Date(s.end).getTime() > Date.now() - 60_000) }))
    .filter((d) => d.slots.length > 0);
  const today = state?.today ?? days[0]?.date;
  const day = days.find((d) => d.date === dayPick) ?? days.find((d) => d.slots.some((s) => s.available)) ?? days[0];
  const slots = days.flatMap((d) => d.slots);
  const hours = slotsByHour((day?.slots ?? []).filter((s) => s.available || s.full), tz);
  const dayWords = { today: say('day_today'), tomorrow: say('day_tomorrow') };
  const asapOk = !!state?.asap?.available;
  const requirePhone = state?.require_phone !== false;
  const total = items.reduce((n, i) => n + i.price * i.quantity, 0);
  const count = items.reduce((n, i) => n + i.quantity, 0);
  const problems = formProblems({ name, phone, when }, requirePhone);
  const show = (p: FormProblem) => tried && problems.includes(p);
  const blocked = (id: string) => unavailable.includes(id);
  const hasBlocked = items.some((i) => blocked(i.menuItemId ?? i.id));

  // A chosen time that has since gone (filled, passed) is unchosen.
  const chosenGone = (when !== null && when !== 'asap' && !slots.some((s) => s.start === when && s.available))
    || (when === 'asap' && !asapOk && !!state);
  useEffect(() => { if (chosenGone && !busy.current) setWhen(null); }, [chosenGone]);

  const submit = async () => {
    setTried(true);
    if (busy.current || problems.length > 0 || items.length === 0 || hasBlocked) return;
    busy.current = true;
    setSending(true);
    setError(null);
    const clientOrderId = beginCheckout();
    const sentLineIds = items.map((i) => i.id);
    try {
      const placed = await placePickupOrder({
        items: toOrderLines(items), pickupAt: when === 'asap' ? null : when, name: name.trim(), phone: normalizePhone(phone), clientOrderId,
      });
      try { localStorage.setItem(CONTACT_KEY, JSON.stringify({ name: name.trim(), phone: phone.trim() })); } catch { /* private mode */ }
      finishCheckout();
      clearCart();
      toast.dismiss();
      navigate(pickupStatusPath(placed.status_token), { replace: true });
    } catch (err) {
      const changed = priceChanges(err);
      if (changed.length > 0) {
        applyServerPrices(changed, sentLineIds);
        void qc.invalidateQueries({ queryKey: MENU_TIME_KEYS.guest() });
      }
      const ids = unavailableItemIds(err);
      if (ids.length > 0) setUnavailable(ids);
      const { key, detail } = pickupErrorKey(err);
      if (key === 'err_full' || key === 'err_slot' || key === 'err_paused') {
        setWhen(null);
        void qc.invalidateQueries({ queryKey: PICKUP_KEYS.guest() });
      }
      setError(say(key, { time: detail ?? '' }));
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-muted"><ShoppingBag className="h-7 w-7 text-muted-foreground" aria-hidden /></div>
        <p className="font-serif text-lg font-semibold text-foreground">{say('empty')}</p>
        <Link to={PICKUP_PATH} className="mt-6 inline-flex min-h-[44px] items-center rounded-full border border-border px-6 font-sans text-sm font-medium">{say('back_to_menu')}</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-screen max-w-xl bg-background pb-36" data-testid="pickup-checkout">
      <header className="sticky top-0 z-30 glass">
        <div className="flex items-center gap-3 px-4 py-4">
          <button type="button" onClick={() => navigate(PICKUP_PATH)} aria-label={say('back_to_menu')}
            className="-ms-2 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full p-2.5 transition-colors hover:bg-muted">
            <ArrowLeft className="h-5 w-5 text-foreground rtl:rotate-180" aria-hidden />
          </button>
          <h1 className="font-serif text-[22px] font-semibold tracking-tight text-foreground">{say('your_order')}</h1>
          <span className="ms-auto rounded-full bg-primary/10 px-3 py-1 text-xs font-sans font-medium text-primary">{say('title')}</span>
        </div>
        <div className="h-px bg-gradient-to-r from-transparent via-primary/20 to-transparent" />
      </header>

      <ul className="mx-4 mt-4 divide-y divide-border/70 overflow-hidden rounded-3xl border border-border/70 bg-card">
        {items.map((item) => {
          const off = blocked(item.menuItemId ?? item.id);
          return (
            <li key={item.id} className={`flex items-center gap-3 px-4 py-3.5 ${off ? 'bg-destructive/5' : ''}`}>
              {item.image_url
                ? <SmartImage src={item.image_url} id={item.menuItemId ?? item.id} alt="" width={56} height={56} square sizes="56px" wrapperClassName={`h-14 w-14 shrink-0 rounded-xl ${off ? 'opacity-50' : ''}`} />
                : <div className="h-14 w-14 shrink-0 rounded-xl bg-muted" aria-hidden />}
              <div className="min-w-0 flex-1">
                <p className="font-sans text-[15px] font-semibold leading-snug text-foreground">{getLocalizedName(item, locale)}</p>
                <LineOptions item={item} />
                {off && <p className="mt-0.5 text-xs font-sans font-medium text-destructive">{say('sold_out')}</p>}
                <PriceTag price={item.price * item.quantity} regular={item.regularPrice != null ? item.regularPrice * item.quantity : null}
                  className="mt-1 block text-sm font-sans font-semibold text-foreground" />
              </div>
              <div className="flex shrink-0 items-center rounded-full border border-border">
                <button type="button" aria-label={`−1 ${getLocalizedName(item, locale)}`} onClick={() => updateQuantity(item.id, item.quantity - 1)}
                  className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted"><Minus className="h-4 w-4" aria-hidden /></button>
                <span className="w-6 text-center font-sans text-sm font-semibold tabular-nums" aria-live="polite">{item.quantity}</span>
                <button type="button" aria-label={`+1 ${getLocalizedName(item, locale)}`} onClick={() => updateQuantity(item.id, item.quantity + 1)}
                  className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted"><Plus className="h-4 w-4" aria-hidden /></button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="px-4 pt-2">
        <Link to={PICKUP_PATH} className="inline-flex min-h-[44px] items-center gap-1.5 font-sans text-sm font-medium text-primary">
          <Plus className="h-4 w-4" aria-hidden /> {say('add_more')}
        </Link>
      </div>

      <section className="px-4 pt-4" aria-labelledby="pickup-when">
        <h2 id="pickup-when" className="font-serif text-lg font-semibold text-foreground">{say('when')}</h2>
        <div role="radiogroup" aria-labelledby="pickup-when" className="mt-3 space-y-3">
          <button
            type="button" role="radio" aria-checked={when === 'asap'} disabled={!asapOk}
            onClick={() => setWhen('asap')} data-testid="pickup-asap"
            className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-3.5 text-start transition-colors disabled:opacity-50 ${
              when === 'asap' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border bg-card hover:border-primary/40'}`}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Zap className="h-5 w-5" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-sans text-[15px] font-semibold text-foreground">{say('asap')}</span>
              <span className="block text-[13px] font-sans text-muted-foreground">
                {asapOk ? say('asap_sub', { time: clock(state?.asap?.ready_by, tz) }) : say('asap_off')}
              </span>
            </span>
          </button>

          <div className={`rounded-2xl border bg-card px-4 py-3.5 ${when && when !== 'asap' ? 'border-primary ring-1 ring-primary' : 'border-border'}`}>
            <p className="font-sans text-[15px] font-semibold text-foreground">{say('pick_time')}</p>
            {days.length > 1 && today && (
              <div role="radiogroup" aria-label={say('pick_day')} className="mt-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" data-testid="pickup-days">
                {days.map((d) => {
                  const on = d.date === day?.date;
                  return (
                    <button key={d.date} type="button" role="radio" aria-checked={on} data-date={d.date} onClick={() => setDayPick(d.date)}
                      className={`min-h-[44px] shrink-0 rounded-full border px-4 font-sans text-sm font-medium transition-colors ${
                        on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:border-primary/50'}`}>
                      {dayText(d.date, today, locale, dayWords)}
                    </button>
                  );
                })}
              </div>
            )}
            {hours.length === 0 ? (
              <p className="mt-1 text-[13px] font-sans text-muted-foreground">{days.length > 1 ? say('no_slots_day') : say('no_slots')}</p>
            ) : (
              <div className="mt-3 space-y-3" data-testid="pickup-slots">
                {hours.map((h) => (
                  <div key={h.hour} className="grid grid-cols-4 gap-2">
                    {h.slots.map((s) => {
                      const label = clock(s.start, tz);
                      const chosen = when === s.start;
                      return (
                        <button
                          key={s.start} type="button" role="radio" aria-checked={chosen} disabled={!s.available}
                          onClick={() => setWhen(s.start)}
                          aria-label={s.full ? `${label} · ${say('full')}` : label}
                          className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl border font-sans tabular-nums transition-colors disabled:cursor-not-allowed ${
                            chosen ? 'border-primary bg-primary text-primary-foreground'
                              : s.available ? 'border-border bg-background text-foreground hover:border-primary/50'
                                : 'border-dashed border-border bg-muted/40 text-muted-foreground'}`}
                        >
                          <span className="text-[15px] font-semibold leading-none">{label}</span>
                          {s.full && <span className="mt-1 text-[10px] font-medium uppercase leading-none tracking-wide">{say('full')}</span>}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
          {show('time') && <p className="text-sm font-sans text-destructive" role="alert">{say('missing_time')}</p>}
        </div>
      </section>

      <section className="px-4 pt-6" aria-labelledby="pickup-details">
        <h2 id="pickup-details" className="font-serif text-lg font-semibold text-foreground">{say('your_details')}</h2>
        <div className="mt-3 space-y-3">
          <label className="block">
            <span className="text-sm font-sans font-medium text-foreground">{say('name')}</span>
            <input
              value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" maxLength={60} data-testid="pickup-name"
              aria-invalid={show('name')}
              className={`mt-1.5 block h-12 w-full rounded-xl border bg-card px-4 font-sans text-[16px] text-foreground outline-none focus:ring-2 focus:ring-primary/40 ${show('name') ? 'border-destructive' : 'border-border'}`}
            />
            <span className={`mt-1 block text-xs font-sans ${show('name') ? 'text-destructive' : 'text-muted-foreground'}`}>{show('name') ? say('missing_name') : say('name_hint')}</span>
          </label>
          <label className="block">
            <span className="text-sm font-sans font-medium text-foreground">{requirePhone ? say('phone') : say('phone_optional')}</span>
            <input
              value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" maxLength={24}
              placeholder="+387 6x xxx xxx" dir="ltr" data-testid="pickup-phone" aria-invalid={show('phone')}
              className={`mt-1.5 block h-12 w-full rounded-xl border bg-card px-4 font-sans text-[16px] text-foreground outline-none focus:ring-2 focus:ring-primary/40 ${show('phone') ? 'border-destructive' : 'border-border'}`}
            />
            <span className={`mt-1 block text-xs font-sans ${show('phone') ? 'text-destructive' : 'text-muted-foreground'}`}>{show('phone') ? say('missing_phone') : say('phone_hint')}</span>
          </label>
          <p className="text-xs font-sans text-muted-foreground">{say('privacy')}</p>
        </div>
      </section>

      <section className="mx-4 mt-6 flex items-start gap-3 rounded-2xl border border-border bg-muted/30 px-4 py-3.5">
        <Banknote className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
        <div>
          <p className="font-sans text-[15px] font-semibold text-foreground">{say('pay_at_pickup')}</p>
          <p className="text-[13px] font-sans text-muted-foreground">{say('pay_at_pickup_sub')}</p>
        </div>
      </section>

      {error && (
        <div className="mx-4 mt-4 flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5" role="alert" data-testid="pickup-error">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
          <p className="text-sm font-sans text-foreground">{error}</p>
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/95 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto max-w-xl">
          <div className="mb-2 flex items-baseline justify-between font-sans text-sm text-muted-foreground">
            <span>{count === 1 ? say('item_1') : say('items_n', { n: count })}</span>
            <span>{say('total')} <strong className="text-foreground tabular-nums">{price(total)}</strong></span>
          </div>
          <button
            type="button" onClick={submit} disabled={sending} data-testid="pickup-confirm"
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full bg-primary px-6 font-sans text-[16px] font-semibold text-primary-foreground shadow-lg shadow-primary/20 disabled:opacity-70"
          >
            {sending ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden /> {say('sending')}</> : say('confirm', { total: price(total) })}
          </button>
        </div>
      </div>
    </div>
  );
}
