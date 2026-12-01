/**
 * The counter's delivery list: orders from Wolt, Glovo, Korpa and the phone, one group per channel. What needs a person
 * is at the top of each group and in the alarm bar (DeliveryAlarmBar): a platform cancel, a dish that is sold out, a
 * platform dish that is not on the menu. "Got it" stops the alarm and leaves the order alone.
 *
 * Phase A: no payment, no receipt. The only close-out is "Handed to the courier", which records that the bag left.
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { AlertTriangle, Bike, Check, ChevronDown, Loader2, Phone, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TONE } from '@/components/staff/status-tone';
import { cn } from '@/lib/utils';
import {
  useDeliveryAck, useDeliveryBoard, useDeliveryHandover, useDeliveryRetry, useDishChoices, useMapItem,
} from './api';
import {
  alarms, canHandOver, canRetry, clock, groupByChannel, isAlarm, isClosed, money, openCount, readyCount, unmappedLines,
  type AttentionReason, type DeliveryOrder,
} from './model';
import { useDeliveryText, type DeliveryKey } from './strings';

type Say = (key: DeliveryKey, vars?: Record<string, string | number>) => string;

/** What happened, in one sentence, for the row's alarm. */
export function alarmSentence(o: DeliveryOrder, say: Say): string {
  const reason: AttentionReason | null = o.attention_reason;
  if (!reason) return '';
  const names = (list: { name: string }[] | undefined) => (list ?? []).map((l) => l.name).join(', ');
  switch (reason) {
    case 'unavailable': return say('at_unavailable', { what: names(o.attention_detail?.unavailable) || '…' });
    case 'unmapped_lines': return say('at_unmapped_lines', { what: names(o.attention_detail?.unmapped) || '…' });
    case 'menu_only': return say('at_menu_only');
    case 'kitchen_failed': return say('at_kitchen_failed');
    case 'invalid_lines': return say('at_invalid_lines');
    case 'changed_by_platform': return say('at_changed_by_platform');
    case 'cancelled_by_platform': return say('at_cancelled_by_platform');
    case 'cancelled_after_handover': return say('at_cancelled_after_handover');
    default: return '';
  }
}

const errText = (e: unknown, say: Say) => (e as { message?: string })?.message || say('failed');

export function ChannelBadge({ channel, className }: { channel: string; className?: string }) {
  const { channel: word } = useDeliveryText();
  return (
    <span
      data-testid="delivery-channel"
      className={cn('inline-flex items-center gap-1 rounded-md bg-foreground px-2 py-0.5 font-sans text-xs font-bold uppercase tracking-[0.08em] text-background', className)}
    >
      <Bike className="h-3.5 w-3.5" aria-hidden /> {word(channel)}
    </span>
  );
}

function MapLine({ o, line }: { o: DeliveryOrder; line: DeliveryOrder['lines'][number] }) {
  const { say } = useDeliveryText();
  const dishes = useDishChoices(true);
  const map = useMapItem();
  const [dish, setDish] = useState('');
  if (!line.external_id) {
    return <li className="font-sans text-sm text-muted-foreground"><span className="font-semibold tabular-nums">{line.quantity}×</span> {line.name}</li>;
  }
  const save = async () => {
    try {
      await map.mutateAsync({ channel: o.channel, externalId: line.external_id!, menuItemId: dish });
      toast.success(line.name);
    } catch (e) { toast.error(errText(e, say)); }
  };
  return (
    <li className="space-y-1.5 rounded-xl border border-dashed border-border bg-muted/30 p-2.5" data-testid="delivery-map-line">
      <p className="font-sans text-sm font-semibold text-foreground"><span className="tabular-nums">{line.quantity}×</span> {line.name}</p>
      <div className="flex gap-2">
        <label className="sr-only" htmlFor={`map-${o.id}-${line.external_id}`}>{say('map_title')}</label>
        <select
          id={`map-${o.id}-${line.external_id}`}
          value={dish}
          onChange={(e) => setDish(e.target.value)}
          className="h-11 min-w-0 flex-1 rounded-md border border-input bg-background px-2 font-sans text-sm text-foreground"
          data-testid="delivery-map-select"
        >
          <option value="">{say('map_pick')}</option>
          {(dishes.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <Button className="h-11 shrink-0" disabled={!dish || map.isPending} onClick={save} data-testid="delivery-map-save">
          {map.isPending ? say('saving') : say('map_save')}
        </Button>
      </div>
    </li>
  );
}

export function DeliveryCard({ o }: { o: DeliveryOrder }) {
  const { say, channel } = useDeliveryText();
  const ack = useDeliveryAck();
  const retry = useDeliveryRetry();
  const handover = useDeliveryHandover();
  const [open, setOpen] = useState(false);
  const closed = isClosed(o);
  const alarm = isAlarm(o);
  const unmapped = unmappedLines(o);
  const act = async (fn: () => Promise<unknown>) => {
    try { await fn(); } catch (e) { toast.error(errText(e, say)); }
  };
  const when = o.pickup_eta ? clock(o.pickup_eta) : '';

  return (
    <li
      className={cn(
        'rounded-2xl border bg-card p-4',
        alarm ? cn(TONE.late.border, 'border-2 bg-[hsl(0_72%_97%)]') : o.state === 'ready' ? 'border-primary ring-1 ring-primary/40' : 'border-border',
        closed && 'opacity-70',
      )}
      data-testid="delivery-order"
      data-channel={o.channel}
      data-code={o.display_code ?? ''}
      data-state={o.state}
      data-alarm={alarm ? 'true' : 'false'}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-[72px] rounded-xl bg-muted px-2 py-1.5 text-center">
          <p className="text-[10px] font-sans font-semibold uppercase tracking-wider text-muted-foreground">{channel(o.channel)}</p>
          <p className="font-sans text-2xl font-bold tabular-nums leading-none text-foreground">{o.display_code ? `#${o.display_code}` : '—'}</p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-sans text-base font-semibold text-foreground">{o.guest_name ?? '—'}</p>
          <p className="font-sans text-sm text-muted-foreground">
            {o.state === 'scheduled' && o.pickup_eta
              ? say('for_later', { time: when, fire: clock(o.fire_at) })
              : when ? say('at_time', { time: when }) : say(`st_${o.state}` as DeliveryKey)}
            {o.own_delivery && ` · ${say('own_delivery')}`}
          </p>
        </div>
        <span
          className={cn(
            'shrink-0 rounded-full px-2.5 py-1 font-sans text-xs font-semibold',
            alarm ? TONE.late.solid : o.state === 'ready' ? 'bg-primary text-primary-foreground' : o.state.startsWith('cancelled') ? 'bg-destructive/10 text-destructive' : 'bg-muted text-foreground',
          )}
        >
          {say(`st_${o.state}` as DeliveryKey)}
        </span>
      </div>

      {alarm && (
        <div role="alert" className={cn('mt-3 flex items-start gap-2 font-sans text-sm font-semibold', TONE.late.text)} data-testid="delivery-alarm-text">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p>{alarmSentence(o, say)}</p>
        </div>
      )}

      {unmapped.length > 0 && !closed && (
        <div className="mt-3 space-y-2">
          <p className="font-sans text-xs font-semibold uppercase tracking-wider text-muted-foreground">{say('not_on_menu')}</p>
          <ul className="space-y-2">{unmapped.map((l, i) => <MapLine key={`${l.external_id ?? 'x'}-${i}`} o={o} line={l} />)}</ul>
          <p className="font-sans text-xs text-muted-foreground">{say('map_note')}</p>
        </div>
      )}

      <ul className="mt-3 space-y-0.5 font-sans text-sm text-foreground">
        {o.lines.filter((l) => l.mapped).map((l, i) => (
          <li key={i}>
            <span className="font-semibold tabular-nums">{l.quantity}×</span> {l.name}
            {l.notes && <span className="text-muted-foreground"> · {l.notes}</span>}
          </li>
        ))}
      </ul>

      <div className="mt-3 flex items-center gap-2 border-t border-border/70 pt-3 font-sans text-sm">
        <span className="flex-1 text-muted-foreground">{say('owed')}: <span className="font-semibold text-foreground tabular-nums">{money(o.owed_minor, o.currency)}</span></span>
        {!closed && o.own_delivery && o.guest_phone && (
          <a href={`tel:${o.guest_phone}`} aria-label={o.guest_name ?? o.guest_phone}
            className="flex h-11 w-11 items-center justify-center rounded-md border border-border hover:bg-muted"><Phone className="h-4 w-4" aria-hidden /></a>
        )}
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={open ? say('less') : say('more')}
          className="flex h-11 w-11 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-muted"
        >
          <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} aria-hidden />
        </button>
      </div>

      {open && (
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 font-sans text-sm" data-testid="delivery-details">
          <dt className="text-muted-foreground">{say('rep_products')}</dt><dd className="tabular-nums">{money(o.items_minor, o.currency)}</dd>
          <dt className="text-muted-foreground">{say('rep_discounts')}</dt><dd className="tabular-nums">{money(o.merchant_discount_minor, o.currency)}</dd>
          <dt className="font-semibold">{say('owed')}</dt><dd className="font-semibold tabular-nums">{money(o.owed_minor, o.currency)}</dd>
          <dd className="col-span-2 text-xs text-muted-foreground">{say('owed_note')} {say('platform_note')}</dd>
          {o.own_delivery && o.delivery_address && (<><dt className="text-muted-foreground">{say('own_delivery')}</dt><dd className="text-end">{o.delivery_address}</dd></>)}
        </dl>
      )}

      {!closed && (
        <div className="mt-3 flex flex-wrap gap-2">
          {alarm && (
            <Button variant="outline" className="h-11 flex-1 gap-1.5" disabled={ack.isPending}
              onClick={() => act(() => ack.mutateAsync({ id: o.id }))} data-testid="delivery-ack">
              <Check className="h-4 w-4" aria-hidden /> {say('ack')}
            </Button>
          )}
          {canRetry(o) && (
            <Button className="h-11 flex-1 gap-1.5" disabled={retry.isPending}
              onClick={() => act(() => retry.mutateAsync({ id: o.id }))} data-testid="delivery-retry">
              <RotateCw className="h-4 w-4" aria-hidden /> {say('retry')}
            </Button>
          )}
          {o.order_id && (
            canHandOver(o) ? (
              <Button className="h-11 flex-1 gap-1.5" disabled={handover.isPending}
                onClick={() => act(() => handover.mutateAsync({ id: o.id }))} data-testid="delivery-handover">
                <Bike className="h-4 w-4" aria-hidden /> {say('handover')}
              </Button>
            ) : (
              <p className="flex-1 self-center font-sans text-xs text-muted-foreground">{say('handover_wait')}</p>
            )
          )}
        </div>
      )}
    </li>
  );
}

export function DeliveryCounter({ embedded = false }: { embedded?: boolean }) {
  const { say, channel, dir } = useDeliveryText();
  const board = useDeliveryBoard();
  const data = board.data;
  const groups = useMemo(() => groupByChannel(data?.orders ?? []), [data]);
  const urgent = useMemo(() => alarms(data?.orders ?? []), [data]);

  return (
    <div className={embedded ? '' : 'min-h-screen bg-background pb-16'} data-testid="delivery-counter" dir={dir}>
      {!embedded && (
        <header className="sticky top-0 z-30 border-b border-border/60 bg-background/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
            <Link to="/waiter" aria-label="Back to tables" className="-ms-2 flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted">
              <span aria-hidden className="text-xl">←</span>
            </Link>
            <h1 className="font-serif text-[22px] font-semibold text-foreground">{say('title')}</h1>
            {board.isFetching && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />}
          </div>
        </header>
      )}

      <div className="mx-auto max-w-5xl px-4">
        <p className="mt-4 font-sans text-sm text-muted-foreground">{say('intro')}</p>
        {data && !data.enabled && (
          <p className="mt-4 rounded-2xl border border-border bg-muted/40 px-4 py-3 font-sans text-sm text-muted-foreground" data-testid="delivery-off">{say('off')}</p>
        )}
        {board.error && <p className="mt-4 font-sans text-sm text-destructive">{errText(board.error, say)}</p>}
        {board.isLoading && <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-muted-foreground" aria-hidden />}

        {data && urgent.length > 0 && (
          <p className={cn('mt-4 flex items-center gap-2 font-sans text-sm font-bold', TONE.late.text)} role="status" data-testid="delivery-attention">
            <AlertTriangle className="h-4 w-4" aria-hidden /> {say('alarm_title_n', { n: urgent.length })}
          </p>
        )}

        {data && data.orders.length === 0 && data.enabled && (
          <p className="mt-6 rounded-2xl border border-dashed border-border px-4 py-4 font-sans text-sm text-muted-foreground">{say('none')}</p>
        )}

        {groups.map((g) => (
          <section key={g.channel} className="mt-6" aria-labelledby={`delivery-${g.channel}`} data-testid={`delivery-section-${g.channel}`}>
            <h2 id={`delivery-${g.channel}`} className="mb-2 flex flex-wrap items-center gap-2 font-sans text-sm font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              <ChannelBadge channel={g.channel} />
              <span className="sr-only">{channel(g.channel)}</span>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs normal-case tabular-nums text-foreground">{say('open_n', { n: openCount(g.open) })}</span>
              {readyCount(g.open) > 0 && <span className="rounded-full bg-primary px-2 py-0.5 text-xs normal-case tabular-nums text-primary-foreground">{say('ready_n', { n: readyCount(g.open) })}</span>}
            </h2>
            {g.open.length > 0 && (
              <ul className="grid gap-3 md:grid-cols-2">{g.open.map((o) => <DeliveryCard key={o.id} o={o} />)}</ul>
            )}
            {g.closed.length > 0 && (
              <>
                <h3 className="mb-2 mt-4 font-sans text-xs font-semibold uppercase tracking-wider text-muted-foreground">{say('earlier')}</h3>
                <ul className="grid gap-3 md:grid-cols-2">{g.closed.map((o) => <DeliveryCard key={o.id} o={o} />)}</ul>
              </>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
