/**
 * Admin → Service → Take-away: switch it on, the guests' link and QR code, the
 * pause, slot length and capacity, lead and prep time, the weekly pickup hours,
 * and today's slots with how full each is. Every limit is enforced by the
 * server (guest_place_pickup_order); this page only sets it.
 */
import * as React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { CalendarClock, Check, Copy, Link2, Loader2, PauseCircle, PlayCircle, Plus, Save, ShoppingBag, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { AdminPageHeader } from '@/components/admin/AdminPage';
import { AdminCard, AdminCardContent, AdminCardHeader } from '@/components/admin/AdminCard';
import { SwitchOnButton } from '@/features/venue-features/SwitchOnButton';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { qrOrigin } from '@/lib/venues';
import { cn } from '@/lib/utils';
import { usePausePickup, useAdminPickup, useSavePickup } from './api';
import {
  AHEAD_CHOICES, aheadLabel, clock, copyDayToAll, fromWeekHours, hoursProblems, PAUSE_CHOICES, PICKUP_PATH, SLOT_LENGTHS, toWeekHours,
  type PickupSettings, type WeekHours,
} from './model';

const TZ = 'Europe/Sarajevo';
const DAYS = [
  [1, 'Monday'], [2, 'Tuesday'], [3, 'Wednesday'], [4, 'Thursday'], [5, 'Friday'], [6, 'Saturday'], [7, 'Sunday'],
] as const;

const errText = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong';
const numOrNull = (v: string): number | null => (v.trim() === '' ? null : Math.max(0, Math.round(Number(v))));

export default function PickupAdminPage() {
  const q = useAdminPickup();
  const save = useSavePickup();
  const pause = usePausePickup();
  const [settings, setSettings] = React.useState<PickupSettings | null>(null);
  const [week, setWeek] = React.useState<WeekHours | null>(null);
  const [copied, setCopied] = React.useState(false);
  const saveKey = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!q.data || settings) return;
    const s = q.data.settings;
    setSettings({ slot_minutes: s.slot_minutes, max_orders_per_slot: s.max_orders_per_slot, max_items_per_slot: s.max_items_per_slot,
      lead_minutes: s.lead_minutes, prep_minutes: s.prep_minutes, require_phone: s.require_phone, max_days_ahead: s.max_days_ahead ?? 0 });
    setWeek(toWeekHours(q.data.hours));
  }, [q.data, settings]);

  const data = q.data;
  const link = `${qrOrigin(data?.venue_slug ?? '')}${PICKUP_PATH}`;
  const problems = week ? hoursProblems(week) : [];
  const dirty = !!(data && settings && week) && (
    JSON.stringify(settings) !== JSON.stringify({ slot_minutes: data.settings.slot_minutes, max_orders_per_slot: data.settings.max_orders_per_slot,
      max_items_per_slot: data.settings.max_items_per_slot, lead_minutes: data.settings.lead_minutes, prep_minutes: data.settings.prep_minutes,
      require_phone: data.settings.require_phone, max_days_ahead: data.settings.max_days_ahead ?? 0 })
    || JSON.stringify(fromWeekHours(week)) !== JSON.stringify(data.hours));

  const onSave = async () => {
    if (!settings || !week || problems.length) return;
    saveKey.current ??= newIdempotencyKey();
    try {
      const r = await save.mutateAsync({ settings, hours: fromWeekHours(week), key: saveKey.current });
      saveKey.current = null;
      setWeek(toWeekHours(r.hours));
      toast.success('Take-away settings saved');
    } catch (e) { toast.error(`Not saved: ${errText(e)}`); }
  };
  const setPause = async (minutes: number) => {
    try {
      await pause.mutateAsync({ minutes });
      void q.refetch();
      toast.success(minutes === 0 ? 'Taking pickup orders again' : `Not taking pickup orders for ${minutes} min`);
    } catch (e) { toast.error(errText(e)); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard */ }
  };
  const upd = (patch: Partial<PickupSettings>) => setSettings((s) => (s ? { ...s, ...patch } : s));
  const setWin = (day: number, i: number, patch: Partial<{ opens_at: string; closes_at: string }>) =>
    setWeek((w) => (w ? { ...w, [day]: w[day].map((x, j) => (j === i ? { ...x, ...patch } : x)) } : w));

  return (
    <div className="max-w-5xl" data-testid="pickup-admin">
      <AdminPageHeader
        title="Take-away"
        description="Guests order from a take-away link or QR code, pick a time to collect, and pay when they collect it. Full times are refused by the server, not only on screen."
        loading={q.isFetching && !q.isLoading}
        actions={(
          <Button onClick={onSave} disabled={!dirty || save.isPending || problems.length > 0} className="h-11 gap-1.5 sm:h-10" data-testid="pickup-save">
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />} Save
          </Button>
        )}
      />

      {q.error && <p className="mb-4 text-sm text-destructive">{errText(q.error)}</p>}
      {q.isLoading && <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" aria-hidden />}

      {data && !data.enabled && (
        <AdminCard className="mb-6 flex flex-col gap-3 border-accent/40 bg-accent/5 px-5 py-4 text-sm font-sans sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <p className="text-foreground"><strong>Take-away is off.</strong> Guests who open the link see that you do not take take-away orders. Set the hours below, then switch it on.</p>
          <SwitchOnButton feature="pickup" />
        </AdminCard>
      )}

      {data && settings && week && (
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-6">
            <AdminCard>
              <AdminCardHeader icon={CalendarClock} title="Pickup hours" description="When guests can collect. A day with no window takes no orders for that day." />
              <AdminCardContent className="space-y-3">
                {DAYS.map(([day, label]) => (
                  <div key={day} className="flex flex-col gap-2 border-b border-border/60 pb-3 last:border-0 last:pb-0 sm:flex-row sm:items-start" data-testid={`pickup-day-${day}`}>
                    <p className="w-28 shrink-0 pt-2.5 font-sans text-sm font-semibold text-foreground">{label}</p>
                    <div className="flex-1 space-y-2">
                      {week[day].length === 0 && <p className="pt-2.5 text-sm font-sans text-muted-foreground">Closed for pickup</p>}
                      {week[day].map((w, i) => (
                        <div key={i} className="flex flex-wrap items-center gap-2">
                          <input type="time" value={w.opens_at} onChange={(e) => setWin(day, i, { opens_at: e.target.value })} aria-label={`${label} opens`}
                            className="h-11 rounded-md border border-border bg-background px-2 font-sans text-sm tabular-nums" />
                          <span className="text-muted-foreground">–</span>
                          <input type="time" value={w.closes_at} onChange={(e) => setWin(day, i, { closes_at: e.target.value })} aria-label={`${label} closes`}
                            className="h-11 rounded-md border border-border bg-background px-2 font-sans text-sm tabular-nums" />
                          <button type="button" aria-label={`Remove ${label} ${w.opens_at}–${w.closes_at}`}
                            onClick={() => setWeek((x) => (x ? { ...x, [day]: x[day].filter((_, j) => j !== i) } : x))}
                            className="flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"><Trash2 className="h-4 w-4" aria-hidden /></button>
                        </div>
                      ))}
                      {problems.some((p) => p.startsWith(`day:${day}:`)) && (
                        <p className="text-xs font-sans text-destructive">{problems.includes(`day:${day}:overlap`) ? 'Two windows overlap.' : 'A window must close after it opens.'}</p>
                      )}
                    </div>
                    <div className="flex gap-1 sm:pt-0.5">
                      <Button variant="ghost" className="h-11 gap-1 px-3" disabled={week[day].length >= 6}
                        onClick={() => setWeek((x) => (x ? { ...x, [day]: [...x[day], x[day].length ? { opens_at: '16:00', closes_at: '20:00' } : { opens_at: '08:00', closes_at: '14:00' }] } : x))}>
                        <Plus className="h-4 w-4" aria-hidden /> Window
                      </Button>
                      {week[day].length > 0 && (
                        <Button variant="ghost" className="h-11 px-3 text-xs" onClick={() => setWeek((x) => (x ? copyDayToAll(x, day) : x))}>Copy to all days</Button>
                      )}
                    </div>
                  </div>
                ))}
              </AdminCardContent>
            </AdminCard>

            <AdminCard>
              <AdminCardHeader icon={ShoppingBag} title="Times and capacity" description="How guests pick a time, and how much the kitchen takes on per time." />
              <AdminCardContent className="grid gap-4 sm:grid-cols-2">
                <Field label="Slot length" hint="Guests pick a time every …">
                  <select value={settings.slot_minutes} onChange={(e) => upd({ slot_minutes: Number(e.target.value) })}
                    className="h-11 w-full rounded-md border border-border bg-background px-3 font-sans text-sm">
                    {SLOT_LENGTHS.map((m) => <option key={m} value={m}>{m} minutes</option>)}
                  </select>
                </Field>
                <Field label="Order ahead" hint="How far ahead guests can pick a time. Each day uses its own hours and capacity.">
                  <select value={settings.max_days_ahead ?? 0} onChange={(e) => upd({ max_days_ahead: Number(e.target.value) })} data-testid="pickup-ahead"
                    className="h-11 w-full rounded-md border border-border bg-background px-3 font-sans text-sm">
                    {AHEAD_CHOICES.map((d) => <option key={d} value={d}>{aheadLabel(d)}</option>)}
                  </select>
                </Field>
                <Field label="Orders per slot" hint="Empty: no limit">
                  <input type="number" min={1} max={200} inputMode="numeric" value={settings.max_orders_per_slot ?? ''} data-testid="pickup-max-orders"
                    onChange={(e) => upd({ max_orders_per_slot: numOrNull(e.target.value) })} className="h-11 w-full rounded-md border border-border bg-background px-3 font-sans text-sm" />
                </Field>
                <Field label="Items per slot" hint="Empty: no limit. Counts every coffee and dish.">
                  <input type="number" min={1} max={1000} inputMode="numeric" value={settings.max_items_per_slot ?? ''}
                    onChange={(e) => upd({ max_items_per_slot: numOrNull(e.target.value) })} className="h-11 w-full rounded-md border border-border bg-background px-3 font-sans text-sm" />
                </Field>
                <Field label="Lead time (minutes)" hint="The earliest a guest can collect, from when they order.">
                  <input type="number" min={0} max={240} inputMode="numeric" value={settings.lead_minutes}
                    onChange={(e) => upd({ lead_minutes: numOrNull(e.target.value) ?? 0 })} className="h-11 w-full rounded-md border border-border bg-background px-3 font-sans text-sm" />
                </Field>
                <Field label="Kitchen starts (minutes before)" hint="An order for later prints this long before its time.">
                  <input type="number" min={0} max={120} inputMode="numeric" value={settings.prep_minutes}
                    onChange={(e) => upd({ prep_minutes: numOrNull(e.target.value) ?? 0 })} className="h-11 w-full rounded-md border border-border bg-background px-3 font-sans text-sm" />
                </Field>
                <label className="flex min-h-[44px] items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
                  <span>
                    <span className="block font-sans text-sm font-medium text-foreground">Ask for a phone number</span>
                    <span className="block text-xs font-sans text-muted-foreground">To call a guest about their order. Deleted after 90 days.</span>
                  </span>
                  <Switch checked={settings.require_phone} onCheckedChange={(v) => upd({ require_phone: v })} aria-label="Ask for a phone number" />
                </label>
              </AdminCardContent>
            </AdminCard>
          </div>

          <div className="space-y-6">
            <AdminCard>
              <AdminCardHeader icon={data.settings.paused_until ? PauseCircle : PlayCircle} tone={data.settings.paused_until ? 'accent' : 'primary'}
                title={data.settings.paused_until ? `Paused until ${clock(data.settings.paused_until, TZ)}` : 'Taking orders'}
                description={data.settings.paused_until ? 'Guests see when you take orders again.' : 'Staff can pause from the counter list too.'} />
              <AdminCardContent className="flex flex-wrap gap-2">
                {data.settings.paused_until ? (
                  <Button className="h-11 flex-1" onClick={() => setPause(0)} disabled={pause.isPending}>Take orders again</Button>
                ) : PAUSE_CHOICES.map((m) => (
                  <Button key={m} variant="outline" className="h-11 flex-1" onClick={() => setPause(m)} disabled={pause.isPending || !data.enabled}>Pause {m} min</Button>
                ))}
              </AdminCardContent>
            </AdminCard>

            <AdminCard>
              <AdminCardHeader icon={Link2} title="Guests' link" description="Put the QR code by the door and on the counter, or link it from your website." />
              <AdminCardContent>
                <div className="mx-auto w-fit rounded-xl border border-border bg-white p-3">
                  <QRCodeSVG value={link} size={168} level="M" aria-label="Take-away QR code" />
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-2 text-xs" title={link}>{link}</code>
                  <Button variant="outline" className="h-11 w-11 shrink-0 p-0" onClick={copy} aria-label="Copy the link">
                    {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                  </Button>
                </div>
              </AdminCardContent>
            </AdminCard>

            <AdminCard>
              <AdminCardHeader title="Today" description="Orders in each slot (cancelled ones free their place)." />
              <AdminCardContent>
                {data.today.length === 0 ? (
                  <p className="text-sm font-sans text-muted-foreground">No pickup hours today.</p>
                ) : (
                  <ul className="grid grid-cols-3 gap-1.5" data-testid="pickup-today">
                    {data.today.map((s) => (
                      <li key={s.start} className={cn('rounded-md border px-2 py-1.5 text-center font-sans',
                        s.full ? 'border-accent/50 bg-accent/10' : s.orders ? 'border-primary/30 bg-primary/5' : 'border-border')}>
                        <p className="text-xs font-semibold tabular-nums text-foreground">{clock(s.start, TZ)}</p>
                        <p className="text-[11px] tabular-nums text-muted-foreground">{s.full ? 'Full' : `${s.orders} order${s.orders === 1 ? '' : 's'}`}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </AdminCardContent>
            </AdminCard>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block font-sans text-sm font-medium text-foreground">{label}</span>
      <span className="mt-1.5 block">{children}</span>
      <span className="mt-1 block text-xs font-sans text-muted-foreground">{hint}</span>
    </label>
  );
}
