/**
 * /waiter/pickup: the counter's take-away list. Ready orders first (the guest
 * may be standing there), then what the kitchen is making, then later today,
 * then done. Per order: Ready, Take payment (the till's own pay sheet, so cash
 * and card-terminal payments go through record_payment with the fiscal number
 * where the venue requires it), Collected, call the guest, cancel with a reason.
 * At the top, the pause: "not taking pickup orders for 30 min".
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, Check, CreditCard, Loader2, PackageCheck, PauseCircle, Phone, PlayCircle, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { checkView, tillSettings } from '@/features/till/api';
import { TILL_KEYS } from '@/features/till/keys';
import { km } from '@/features/till/format';
import PaySheet from '@/features/till/PaySheet';
import { PICKUP_KEYS, usePausePickup, usePickupBoard, usePickupCancel, usePickupCollect, usePickupReady } from './api';
import { clock, counterSection, PAUSE_CHOICES, whenText, type CounterSection, type PickupStaffOrder } from './model';

const TZ = 'Europe/Sarajevo';
const SECTIONS: { id: CounterSection; title: string; empty: string }[] = [
  { id: 'ready', title: 'Ready for pickup', empty: 'Nothing waiting at the counter.' },
  { id: 'now', title: 'In the kitchen', empty: 'Nothing being made.' },
  { id: 'later', title: 'Later', empty: 'No orders for later.' },
  { id: 'done', title: 'Done today', empty: 'None yet.' },
];
const STATUS_LABEL: Record<string, string> = {
  received: 'Received', preparing: 'Preparing', ready: 'Ready', collected: 'Collected', cancelled: 'Cancelled',
};

const errText = (e: unknown) => {
  const err = e as { message?: string; details?: string | null };
  if (err?.message === 'Pickup not paid') return `Take payment first: ${km(Number(err.details ?? 0))} still due.`;
  return err?.message ?? 'Something went wrong';
};

export function PickupCounter({ embedded = false }: { embedded?: boolean }) {
  const board = usePickupBoard();
  const pause = usePausePickup();
  const [paying, setPaying] = useState<PickupStaffOrder | null>(null);
  const [cancelling, setCancelling] = useState<PickupStaffOrder | null>(null);
  const data = board.data;
  const pausedUntil = data?.paused_until ?? null;

  const grouped = useMemo(() => {
    const m: Record<CounterSection, PickupStaffOrder[]> = { ready: [], now: [], later: [], done: [] };
    for (const o of data?.orders ?? []) m[counterSection(o)].push(o);
    m.done.reverse();
    return m;
  }, [data]);

  const setPause = async (minutes: number) => {
    try {
      await pause.mutateAsync({ minutes });
      toast.success(minutes === 0 ? 'Taking pickup orders again' : `Not taking pickup orders for ${minutes} min`);
    } catch (e) { toast.error(errText(e)); }
  };

  return (
    <div className={embedded ? '' : 'min-h-screen bg-background pb-16'} data-testid="pickup-counter">
      {!embedded && (
        <header className="sticky top-0 z-30 border-b border-border/60 bg-background/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
            <Link to="/waiter" aria-label="Back to tables" className="-ms-2 flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted">
              <ArrowLeft className="h-5 w-5" aria-hidden />
            </Link>
            <h1 className="font-serif text-[22px] font-semibold text-foreground">Pickup</h1>
            {board.isFetching && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />}
          </div>
        </header>
      )}

      <div className="mx-auto max-w-5xl px-4">
        {data && !data.enabled && (
          <p className="mt-4 rounded-2xl border border-border bg-muted/40 px-4 py-3 text-sm font-sans text-muted-foreground">
            Take-away is switched off. A manager switches it on in Admin → Setup → Features.
          </p>
        )}
        <div className={`mt-4 flex flex-wrap items-center gap-2 rounded-2xl border px-4 py-3 ${pausedUntil ? 'border-accent/40 bg-accent/10' : 'border-border bg-card'}`}>
          {pausedUntil ? (
            <>
              <PauseCircle className="h-5 w-5 text-accent" aria-hidden />
              <p className="flex-1 font-sans text-sm font-semibold text-foreground">Paused until {clock(pausedUntil, TZ)}: guests cannot order take-away.</p>
              <Button onClick={() => setPause(0)} disabled={pause.isPending} className="h-11 gap-1.5"><PlayCircle className="h-4 w-4" aria-hidden /> Take orders again</Button>
            </>
          ) : (
            <>
              <p className="flex-1 min-w-[180px] font-sans text-sm text-muted-foreground">Too busy? Stop new pickup orders for a while.</p>
              {PAUSE_CHOICES.map((m) => (
                <Button key={m} variant="outline" onClick={() => setPause(m)} disabled={pause.isPending} className="h-11">
                  <PauseCircle className="me-1.5 h-4 w-4" aria-hidden /> {m} min
                </Button>
              ))}
            </>
          )}
        </div>

        {board.error && <p className="mt-4 text-sm text-destructive">{errText(board.error)}</p>}
        {board.isLoading && <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-muted-foreground" aria-hidden />}

        {data && SECTIONS.map((s) => (
          <section key={s.id} className="mt-6" aria-labelledby={`pickup-${s.id}`} data-testid={`pickup-section-${s.id}`}>
            <h2 id={`pickup-${s.id}`} className="mb-2 flex items-center gap-2 font-sans text-sm font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              {s.title} <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-foreground">{grouped[s.id].length}</span>
            </h2>
            {grouped[s.id].length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border px-4 py-4 text-sm font-sans text-muted-foreground">{s.empty}</p>
            ) : (
              <ul className="grid gap-3 md:grid-cols-2">
                {grouped[s.id].map((o) => (
                  <OrderCard key={o.pickup_id} o={o} onPay={() => setPaying(o)} onCancel={() => setCancelling(o)} />
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <PaySheetFor order={paying} onClose={() => setPaying(null)} />
      <CancelSheet order={cancelling} onClose={() => setCancelling(null)} />
    </div>
  );
}

function OrderCard({ o, onPay, onCancel }: { o: PickupStaffOrder; onPay: () => void; onCancel: () => void }) {
  const ready = usePickupReady();
  const collect = usePickupCollect();
  const closed = o.status === 'collected' || o.status === 'cancelled';
  const due = o.due_minor > 0;
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast.success(ok); } catch (e) { toast.error(errText(e)); }
  };
  return (
    <li
      className={`rounded-2xl border bg-card p-4 ${o.status === 'ready' ? 'border-primary ring-1 ring-primary/40' : 'border-border'} ${closed ? 'opacity-70' : ''}`}
      data-testid="pickup-order"
      data-pickup-number={o.pickup_number}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-[64px] rounded-xl bg-muted px-2 py-1.5 text-center">
          <p className="text-[10px] font-sans font-semibold uppercase tracking-wider text-muted-foreground">Pickup</p>
          <p className="font-sans text-2xl font-bold tabular-nums leading-none text-foreground">#{o.pickup_number}</p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-sans text-base font-semibold text-foreground">{o.guest_name ?? 'Guest'}</p>
          <p className="font-sans text-sm text-muted-foreground">
            {o.asap ? `ASAP · ~${clock(o.pickup_at, TZ)}` : `For ${whenText(o.pickup_at, TZ, undefined)}`}
            {o.scheduled && !closed && ` · kitchen gets it at ${whenText(o.fire_at, TZ, undefined)}`}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-sans font-semibold ${
          o.status === 'ready' ? 'bg-primary text-primary-foreground' : o.status === 'cancelled' ? 'bg-destructive/10 text-destructive' : 'bg-muted text-foreground'}`}>
          {o.scheduled && !closed ? 'Scheduled' : STATUS_LABEL[o.status]}
        </span>
      </div>
      <ul className="mt-3 space-y-0.5 font-sans text-sm text-foreground">
        {o.lines.map((l, i) => (
          <li key={i}><span className="font-semibold tabular-nums">{l.quantity}×</span> {l.name}
            {(l.modifiers ?? []).length > 0 && <span className="text-muted-foreground"> · {(l.modifiers ?? []).map((m) => m.name).join(', ')}</span>}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center gap-2 border-t border-border/70 pt-3 font-sans text-sm">
        <span className="text-muted-foreground">{km(o.total_minor)}</span>
        <span className={`flex-1 font-semibold ${due && !closed ? 'text-foreground' : 'text-primary'}`}>
          {o.status === 'cancelled' ? 'Cancelled' : due ? `· ${km(o.due_minor)} to pay` : '· Paid'}
        </span>
        {!closed && o.guest_phone && (
          <a href={`tel:${o.guest_phone}`} aria-label={`Call ${o.guest_name ?? 'the guest'}`}
            className="flex h-11 w-11 items-center justify-center rounded-md border border-border hover:bg-muted"><Phone className="h-4 w-4" aria-hidden /></a>
        )}
        {!closed && (
          <button type="button" onClick={onCancel} aria-label={`Cancel #${o.pickup_number}`}
            className="flex h-11 w-11 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-muted"><X className="h-4 w-4" aria-hidden /></button>
        )}
      </div>
      {!closed && (
        <div className="mt-3 flex gap-2">
          {o.status !== 'ready' && (
            <Button variant="outline" className="h-11 flex-1 gap-1.5" disabled={ready.isPending}
              onClick={() => act(() => ready.mutateAsync({ pickupId: o.pickup_id }), `#${o.pickup_number} is ready`)}>
              <PackageCheck className="h-4 w-4" aria-hidden /> Ready
            </Button>
          )}
          {due ? (
            <Button className="h-11 flex-1 gap-1.5" onClick={onPay} disabled={o.scheduled}>
              <CreditCard className="h-4 w-4" aria-hidden /> Take payment
            </Button>
          ) : (
            <Button className="h-11 flex-1 gap-1.5" disabled={collect.isPending}
              onClick={() => act(() => collect.mutateAsync({ pickupId: o.pickup_id }), `#${o.pickup_number} collected`)}>
              <Check className="h-4 w-4" aria-hidden /> Collected
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/** The till's pay sheet for this order's check: the payment is recorded exactly as at a table. */
function PaySheetFor({ order, onClose }: { order: PickupStaffOrder | null; onClose: () => void }) {
  const qc = useQueryClient();
  const collect = usePickupCollect();
  const checkId = order?.check_id ?? '';
  const check = useQuery({ queryKey: TILL_KEYS.check(checkId), queryFn: () => checkView(checkId), enabled: !!order });
  const settings = useQuery({ queryKey: TILL_KEYS.settings, queryFn: tillSettings, enabled: !!order, staleTime: 60_000 });
  return (
    <Sheet open={!!order} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] max-w-3xl overflow-y-auto rounded-t-3xl">
        <SheetHeader className="mb-3 text-start">
          <SheetTitle>Pickup #{order?.pickup_number}{order?.guest_name ? ` · ${order.guest_name}` : ''}{check.data ? ` · ${km(check.data.due_minor)}` : ''}</SheetTitle>
          <SheetDescription>Record what the guest paid, in cash or on the card terminal. Then hand over the order.</SheetDescription>
        </SheetHeader>
        {check.data && settings.data && order ? (
          <PaySheet check={check.data} settings={settings.data} onPaid={(due) => {
            void qc.invalidateQueries({ queryKey: ['till'] });
            void qc.invalidateQueries({ queryKey: PICKUP_KEYS.all });
            void check.refetch();
            if (due <= 0) {
              onClose();
              void collect.mutateAsync({ pickupId: order.pickup_id })
                .then(() => toast.success(`#${order.pickup_number} paid and collected`))
                .catch((e) => toast.error(errText(e)));
            }
          }} />
        ) : check.error ? (
          <p className="text-destructive">{errText(check.error)}</p>
        ) : (
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
        )}
      </SheetContent>
    </Sheet>
  );
}

const REASONS = ['Not collected', 'Guest called to cancel', 'Duplicate order', 'Kitchen cannot make it'];

function CancelSheet({ order, onClose }: { order: PickupStaffOrder | null; onClose: () => void }) {
  const cancel = usePickupCancel();
  const [reason, setReason] = useState('');
  const submit = async (r: string) => {
    if (!order || !r.trim()) return;
    try {
      await cancel.mutateAsync({ pickupId: order.pickup_id, reason: r.trim() });
      toast.success(`#${order.pickup_number} cancelled`);
      setReason('');
      onClose();
    } catch (e) { toast.error(errText(e)); }
  };
  return (
    <Sheet open={!!order} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="bottom" className="mx-auto max-w-xl rounded-t-3xl">
        <SheetHeader className="mb-3 text-start">
          <SheetTitle>Cancel pickup #{order?.pickup_number}?</SheetTitle>
          <SheetDescription>The guest sees it as cancelled. The reason is recorded against you.</SheetDescription>
        </SheetHeader>
        <div className="grid gap-2 sm:grid-cols-2">
          {REASONS.map((r) => (
            <Button key={r} variant="outline" className="h-11 justify-start" disabled={cancel.isPending} onClick={() => submit(r)}>{r}</Button>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Other reason" maxLength={200}
            className="h-11 flex-1 rounded-md border border-border bg-background px-3 text-base" />
          <Button className="h-11" disabled={!reason.trim() || cancel.isPending} onClick={() => submit(reason)}>Cancel order</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export default function PickupCounterPage() {
  return <PickupCounter />;
}

