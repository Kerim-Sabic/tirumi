/**
 * One table's check on the waiter's phone: what is owed, every round with the state of
 * its lines, what the guests have in their cart but have not sent, and the three things a
 * waiter does from here: take an order, repeat the last round, take payment (workstream E's
 * pay sheet, mounted through the 'waiter.table.actions' slot).
 */
import { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CloudOff, Loader2, Plus, RefreshCw, RotateCcw, Send, ShoppingBag } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Slot } from '@/components/slots';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { useStaffDocument } from '@/components/staff/useStaffDocument';
import { orderStatusLabel } from '@/components/staff/order-status';
import { TONE, orderTone } from '@/components/staff/status-tone';
import { useStaffTables } from '@/lib/realtime';
import { formatClock } from '@/lib/timing';
import type { ModifierSnapshot } from '@/contracts/order';
import { placeStaffOrder, staffCartView, waiterCheck, WAITER_KEYS, type CartViewLine } from './api';
import { money, sendErrorMessage, shownOptions } from './model';

const optionWords = (mods: ModifierSnapshot[] | null | undefined, notes?: string | null) =>
  [...shownOptions(mods).map((m) => `${m.quantity > 1 ? `${m.quantity} × ` : ''}${m.name}`), ...(notes ? [notes] : [])].join(' · ');

const TableCheckPage = () => {
  const { checkId = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const check = useQuery({ queryKey: WAITER_KEYS.check(checkId), queryFn: () => waiterCheck(checkId), enabled: !!checkId, refetchInterval: 20_000 });
  const cart = useQuery({ queryKey: WAITER_KEYS.cart(checkId), queryFn: () => staffCartView(checkId), enabled: !!checkId, refetchInterval: 5_000 });
  const tableNumber = check.data?.table_number ?? null;
  useStaffDocument(tableNumber ? `Table ${tableNumber}` : 'Table', 'floor');

  // An order bumped in the kitchen, a payment at the till: this screen follows.
  const refetch = useCallback(() => { void check.refetch(); void cart.refetch(); }, [check, cart]);
  useStaffTables(['orders', 'order_items', 'table_sessions'], refetch);

  // One key per cart as it stands: pressing twice, or again after a dropped connection, sends it once.
  const [sendKey, setSendKey] = useState<{ rev: number; key: string } | null>(null);
  const [sending, setSending] = useState(false);
  const sendGuestCart = async (lines: CartViewLine[], rev: number) => {
    if (sending || lines.length === 0) return;
    const key = sendKey && sendKey.rev === rev ? sendKey.key : newIdempotencyKey();
    setSendKey({ rev, key });
    setSending(true);
    try {
      const order = await placeStaffOrder(checkId, lines.map((l) => l.line), key);
      toast.success(`Table ${tableNumber ?? ''}: the guests' order ${order.order_code} sent · ${money(order.total_minor)}`.replace('  ', ' '));
      setSendKey(null);
      void qc.invalidateQueries({ queryKey: ['till'] });
      refetch();
    } catch (err) {
      toast.error(sendErrorMessage(err), { duration: 8000 });
      refetch();
    } finally {
      setSending(false);
    }
  };

  const data = check.data;
  const orders = [...(data?.orders ?? [])].filter((o) => o.status !== 'cancelled').reverse();
  const cartLines = cart.data?.lines ?? [];
  const sendable = cartLines.filter((l) => !l.problem);
  const closed = data?.status === 'closed';

  return (
    <div className="min-h-screen bg-background pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center gap-1 px-2 py-2">
          <Button variant="ghost" className="h-11 w-11 shrink-0 px-0" aria-label="Back to my tables" onClick={() => navigate('/waiter')}>
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-serif text-[22px] font-bold leading-none tracking-tight">{tableNumber ? `Table ${tableNumber}` : 'Table'}</h1>
            {data && (
              <p className="mt-1 truncate text-sm text-muted-foreground">
                {[data.guest_name, `since ${formatClock(data.opened_at)}`, closed ? 'freed' : null].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-3 pt-3">
        {check.isError && (
          <div role="alert" className="flex items-center gap-3 rounded-xl border-2 border-destructive/40 bg-destructive/5 px-3 py-2 text-sm font-semibold">
            <CloudOff className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
            <span className="min-w-0 flex-1">{data ? 'Could not refresh: this may be out of date.' : 'This table could not be loaded.'}</span>
            <Button variant="outline" className="h-10 gap-1.5 bg-card" onClick={refetch}><RefreshCw className="h-4 w-4" aria-hidden /> Retry</Button>
          </div>
        )}

        {!data && check.isLoading && (
          <>
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-40 w-full rounded-2xl" />
          </>
        )}

        {data && (
          <>
            <section aria-label="What the table owes" className="rounded-2xl border border-border/80 bg-card p-4 shadow-lux">
              <p className="text-sm text-muted-foreground">{data.due_minor > 0 ? 'To pay' : data.gross_minor > 0 ? 'Paid in full' : 'Nothing ordered yet'}</p>
              <p className="font-sans text-[34px] font-semibold leading-tight tabular-nums">{money(data.due_minor)}</p>
              {(data.paid_minor > 0 || data.adjustments_minor > 0) && (
                <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">
                  Total {money(data.gross_minor)}
                  {data.adjustments_minor > 0 && <> · discounts {money(data.adjustments_minor)}</>}
                  {data.paid_minor > 0 && <> · paid {money(data.paid_minor)}</>}
                </p>
              )}
              {/* Workstream E's pay sheet (and anything else registered for a table's actions). */}
              {!closed && data.gross_minor > 0 && (
                <div className="mt-3 space-y-2">
                  <Slot name="waiter.table.actions" props={{ checkId, tableId: data.table_id, tableNumber: data.table_number }} />
                </div>
              )}
            </section>

            {cartLines.length > 0 && (
              <section aria-label="The guests' cart" className={`rounded-2xl border p-4 ${TONE.new.surface}`}>
                <div className="flex items-center gap-2">
                  <ShoppingBag className={`h-4 w-4 ${TONE.new.text}`} aria-hidden />
                  <h2 className="font-serif text-lg font-semibold">In the guests&rsquo; cart</h2>
                  <span className="ml-auto text-sm font-semibold tabular-nums">{money(cart.data?.total_minor)}</span>
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">Put together on their phones, not sent yet.</p>
                <ul className="mt-2 space-y-1.5">
                  {cartLines.map((l) => (
                    <li key={l.client_line_id} className="flex items-baseline gap-2 text-[15px]">
                      <span className={`w-7 shrink-0 tabular-nums ${l.quantity > 1 ? 'font-bold' : 'text-muted-foreground'}`}>{l.quantity}×</span>
                      <span className="min-w-0 flex-1">
                        <span className={l.problem ? 'text-muted-foreground line-through' : ''}>{l.name ?? 'Menu item'}</span>
                        {optionWords(l.modifiers, l.notes) && <span className="block text-[13px] text-muted-foreground">{optionWords(l.modifiers, l.notes)}</span>}
                        {l.problem && <span className="block text-[13px] font-semibold text-destructive">{l.problem === 'sold_out' ? 'Not available right now' : 'Its options changed'}</span>}
                      </span>
                      {l.guest_label && <span className="shrink-0 rounded-full bg-card px-2 py-0.5 text-[11px] font-semibold">{l.guest_label}</span>}
                    </li>
                  ))}
                </ul>
                {!closed && (
                  <Button className="mt-3 h-12 w-full rounded-xl text-sm font-semibold" disabled={sending || sendable.length === 0}
                    onClick={() => { void sendGuestCart(sendable, cart.data?.rev ?? 0); }}>
                    {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Send className="mr-2 h-4 w-4" aria-hidden />}
                    Send their cart to the kitchen
                  </Button>
                )}
              </section>
            )}

            <section aria-label="Rounds">
              <h2 className="mb-2 font-serif text-lg font-semibold">Ordered</h2>
              {orders.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border/60 bg-muted/30 px-4 py-8 text-center text-sm text-muted-foreground">
                  Nothing yet. Take the table&rsquo;s first order below.
                </p>
              ) : (
                <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/80 bg-card">
                  {orders.map((o) => {
                    const tone = orderTone(o.status as never);
                    const sum = o.lines.reduce((n, l) => n + Number(l.line_total_minor), 0);
                    return (
                      <article key={o.id} className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {o.created_at && <span className="text-sm font-semibold tabular-nums">{formatClock(o.created_at)}</span>}
                          {o.order_code && <span className="text-sm text-muted-foreground tabular-nums">#{o.order_code}</span>}
                          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone ? TONE[tone].chip : 'bg-muted text-muted-foreground'}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${tone ? TONE[tone].dot : 'bg-muted-foreground'}`} aria-hidden />
                            {orderStatusLabel(o.status)}
                          </span>
                          {o.payment_status === 'paid' && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">Paid</span>}
                          <span className="ml-auto text-[15px] font-semibold tabular-nums">{money(sum)}</span>
                        </div>
                        <ul className="mt-2 space-y-1.5">
                          {o.lines.map((l) => {
                            const gone = l.voided_quantity >= l.quantity;
                            return (
                              <li key={l.id} className="flex items-baseline gap-2 text-[15px]">
                                <span className={`w-7 shrink-0 tabular-nums ${l.quantity > 1 ? 'font-bold' : 'text-muted-foreground'}`}>{l.quantity - (gone ? 0 : l.voided_quantity)}×</span>
                                <span className="min-w-0 flex-1">
                                  <span className={gone ? 'text-muted-foreground line-through' : ''}>{l.name}</span>
                                  {optionWords(l.modifiers, l.notes) && <span className="block text-[13px] text-muted-foreground">{optionWords(l.modifiers, l.notes)}</span>}
                                  {gone && <span className="block text-[13px] text-muted-foreground">Voided</span>}
                                </span>
                                {l.guest_label && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold">{l.guest_label}</span>}
                                <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{money(l.line_total_minor)}</span>
                              </li>
                            );
                          })}
                        </ul>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Where a thumb is: order, and the last round again. */}
      {data && !closed && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-xl">
          <div className="mx-auto flex max-w-3xl gap-2">
            {orders.length > 0 && (
              <Button variant="outline" className="h-14 shrink-0 gap-1.5 rounded-2xl bg-card px-4 text-base font-semibold"
                onClick={() => navigate(`/waiter/table/${checkId}/order`, { state: { round: true } })}>
                <RotateCcw className="h-5 w-5" aria-hidden /> Another round
              </Button>
            )}
            <Button className="h-14 min-w-0 flex-1 gap-1.5 rounded-2xl text-base font-semibold" onClick={() => navigate(`/waiter/table/${checkId}/order`)}>
              <Plus className="h-5 w-5" aria-hidden /> Order
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default TableCheckPage;
