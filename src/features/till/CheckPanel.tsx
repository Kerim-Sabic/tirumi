/**
 * One table's check on the till: its rounds and lines, discounts, payments,
 * and the actions a waiter or manager takes on it. Every money action asks
 * for a reason where the database requires one, and carries one idempotency
 * key per intent.
 */
import { useMemo, useState } from 'react';
import { ArrowRightLeft, BadgePercent, Ban, Combine, CreditCard, Loader2, Plus, Printer, Receipt, RotateCcw, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { cn } from '@/lib/utils';
import { CURRENCY } from '@/lib/pack-locale';
import {
  applyAdjustment, closeCheck, mergeChecks, reason, recordRefund, transferLines, voidAdjustment, voidLine, voidPayment,
  type OpenCheck, type TillCheck, type TillSettings,
} from './api';
import { printBill } from './bill';
import { km, METHOD_LABEL, parseAmount, timeOf } from './format';
import PaySheet from './PaySheet';
import { tillLines } from './lines';
import ReasonPicker from './ReasonPicker';
import { remainingQty } from './split';
import FireCourseButton from '@/features/courses/FireCourseButton';
import { ONLINE_ONLY, WaitingMark, isWaiting, projectedDue, runOrQueue, useWaitingFor, waitingLineUse } from '@/features/offline';
import { useOnline } from '@/hooks/useOnline';

type Dlg = null | 'pay' | 'discount' | 'void' | 'move' | 'merge' | { refund: string } | { voidPayment: string } | { removeDiscount: string };

const VOID_REASONS = ['Mis-tap', 'Guest changed mind', 'Out of stock', 'Wrong table'];
const DISCOUNT_REASONS = ['Regular guest', 'Staff', 'Complaint', 'Happy hour'];
const REFUND_REASONS = ['Wrong item', 'Complaint', 'Charged twice'];

export default function CheckPanel({ check, settings, openChecks, venueName, onChanged, onClosed }: {
  check: TillCheck; settings: TillSettings; openChecks: OpenCheck[]; venueName: string; onChanged: () => void; onClosed: () => void;
}) {
  const [dlg, setDlg] = useState<Dlg>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [why, setWhy] = useState('');
  const [discountKind, setDiscountKind] = useState<'discount_percent' | 'discount_amount' | 'comp'>('discount_percent');
  const [target, setTarget] = useState<string | null>(null);
  const [key, setKey] = useState(newIdempotencyKey);
  const online = useOnline();
  const navigate = useNavigate();
  /** This till's changes to the check that the server has not confirmed (docs/offline.md). */
  const waiting = useWaitingFor({ checkId: check.check_id });
  const use = useMemo(() => waitingLineUse(check.check_id, waiting), [check.check_id, waiting]);
  // The check as this till sees it: its waiting voids and payments counted in.
  const lines = useMemo(() => tillLines(check).map((l) => ({
    ...l, voided_quantity: l.voided_quantity + (use.voided.get(l.id) ?? 0), paid_quantity: l.paid_quantity + (use.paid.get(l.id) ?? 0),
  })), [check, use]);
  const due = projectedDue(check.due_minor, check.check_id, waiting);
  const seen: TillCheck = { ...check, due_minor: due as TillCheck['due_minor'] };
  const selectedLines = lines.filter((l) => selected.has(l.id));
  /** What a discount comes to, as this till works it out (the server's figure wins when it arrives). */
  const discountGuess = (kind: 'discount_percent' | 'discount_amount' | 'comp', value: number) => {
    const base = selectedLines.length === 1 ? selectedLines[0].unit_price_minor * remainingQty(selectedLines[0]) : due;
    if (kind === 'discount_amount') return Math.min(value, base);
    if (kind === 'comp') return base;
    return Math.round((base * value) / 10000);
  };
  const tableLabel = `Table ${check.table_number}`;
  const kept = (what: string) => { toast.info(`${what}: saved on this till, sent when the connection is back`); setDlg(null); setSelected(new Set()); onChanged(); };

  const open = (d: Dlg) => { setDlg(d); setWhy(''); setText(''); setTarget(null); setKey(newIdempotencyKey()); };
  const done = (msg: string) => { toast.success(msg); setDlg(null); setSelected(new Set()); onChanged(); };
  const run = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try { await fn(); done(msg); } catch (e) { toast.error(reason(e)); } finally { setBusy(false); }
  };
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const others = openChecks.filter((c) => c.check_id !== check.check_id);
  const voidable = selectedLines.filter((l) => remainingQty(l) > 0);
  // Moving works by whole rounds: every line of each touched round goes along.
  const roundsOfSelection = [...new Set(selectedLines.map((l) => l.order_id))];
  const moveIds = lines.filter((l) => roundsOfSelection.includes(l.order_id)).map((l) => l.id);

  const printTheBill = () => printBill({
    venueName, tableNumber: check.table_number, openedAt: check.opened_at,
    lines: lines.filter((l) => l.quantity - l.voided_quantity > 0).map((l) => ({
      name: l.name, quantity: l.quantity - l.voided_quantity, unit_minor: l.unit_price_minor,
      total_minor: l.unit_price_minor * (l.quantity - l.voided_quantity),
      detail: l.modifiers?.map((m) => (m.quantity > 1 ? `${m.quantity}× ${m.name}` : m.name)).join(', ') || undefined,
    })),
    adjustments: check.adjustments.filter((a) => !a.voided_at).map((a) => ({ label: a.reason, amount_minor: a.amount_minor })),
    paidMinor: check.paid_minor, dueMinor: check.due_minor, currencyLabel: CURRENCY.label,
    jurisdiction: settings.jurisdiction, printedAt: new Date(),
  });

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif text-[26px] font-bold leading-none tracking-tight">Table {check.table_number}</h2>
            {/* Lines are added on the waiter's order pad; Send comes back here. */}
            <Button variant="outline" className="h-11 rounded-xl bg-card px-3 text-sm font-semibold"
              onClick={() => navigate(`/waiter/table/${check.check_id}/order`, { state: { back: window.location.pathname } })}>
              <Plus className="mr-1 h-4 w-4" aria-hidden /> Add items
            </Button>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {check.guest_name ? `${check.guest_name} · ` : ''}since {timeOf(check.opened_at)}{check.status === 'settling' ? ' · asked for the bill' : ''}
          </p>
        </div>
        <div className="text-end">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">To pay</p>
          <p className="text-3xl font-semibold tabular-nums">{km(due)}</p>
          {waiting.length > 0 && <WaitingMark className="mt-1" label={`${waiting.length} waiting`} />}
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto py-3">
        {check.orders.filter((o) => o.lines.length).map((o) => (
          <section key={o.id} aria-label={`Round ${o.order_code ?? ''}`} className={cn(o.status === 'cancelled' && 'opacity-50')}>
            <p className="mb-1 text-xs font-medium text-muted-foreground">
              {timeOf(o.created_at)}{o.order_code ? ` · #${o.order_code}` : ''}{o.status === 'cancelled' ? ' · cancelled' : ''}{o.payment_status === 'paid' ? ' · paid' : ''}
            </p>
            <ul className="divide-y divide-border/60 rounded-2xl border border-border/70 bg-card">
              {o.lines.map((l) => {
                const line = lines.find((x) => x.id === l.id)!;
                const left = line ? remainingQty(line) : 0;
                // Units voided on this till and waiting count as voided here, not as paid.
                const live = l.quantity - (line?.voided_quantity ?? l.voided_quantity);
                const isSel = selected.has(l.id);
                return (
                  <li key={l.id}>
                    <button type="button" onClick={() => toggle(l.id)} aria-pressed={isSel} disabled={o.status === 'cancelled'}
                      className={cn('flex w-full min-h-[52px] items-center justify-between gap-3 px-4 py-2 text-start', isSel && 'bg-primary/10')}>
                      <span className="min-w-0">
                        <span className="font-medium">
                          <span className="me-1.5 tabular-nums text-muted-foreground">{live}×</span>{l.name}
                        </span>
                        {(l.modifiers?.length ?? 0) > 0 && (
                          <span className="block text-[13px] text-muted-foreground">{l.modifiers.map((m) => m.name).join(', ')}</span>
                        )}
                        {(l.voided_quantity > 0 || left < live || l.guest_label) && (
                          <span className="block text-xs text-muted-foreground">
                            {[l.voided_quantity > 0 && `${l.voided_quantity} voided`, left < live && `${live - left} paid`, l.guest_label].filter(Boolean).join(' · ')}
                          </span>
                        )}
                        {(use.voided.has(l.id) || use.paid.has(l.id)) && (
                          <WaitingMark className="mt-0.5" label={use.voided.has(l.id) ? `Void ${use.voided.get(l.id)} · waiting` : `Paid ${use.paid.get(l.id)} · waiting`} />
                        )}
                      </span>
                      <span className={cn('shrink-0 tabular-nums', live === 0 && 'line-through text-muted-foreground')}>{km(l.line_total_minor)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        {waiting.length > 0 && (
          <section aria-label="Saved on this till">
            <p className="mb-1 text-xs font-medium text-muted-foreground">Saved on this till, not sent yet</p>
            <ul className="divide-y divide-border/60 rounded-2xl border border-border/70 bg-card">
              {waiting.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2" data-till-waiting={i.kind}>
                  <span className="min-w-0 truncate text-sm">{timeOf(new Date(i.createdAt).toISOString())} · {i.label.replace(`${tableLabel} · `, '')}</span>
                  <WaitingMark label={i.status === 'sending' ? 'Sending…' : 'Waiting'} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {check.adjustments.length > 0 && (
          <section aria-label="Discounts">
            <p className="mb-1 text-xs font-medium text-muted-foreground">Discounts</p>
            <ul className="divide-y divide-border/60 rounded-2xl border border-border/70 bg-card">
              {check.adjustments.map((a) => (
                <li key={a.id} className={cn('flex items-center justify-between gap-3 px-4 py-2', a.voided_at && 'opacity-50 line-through')}>
                  <span className="text-sm">{a.reason}{a.kind === 'discount_percent' ? ` (${a.value / 100}%)` : ''}</span>
                  <span className="flex items-center gap-2">
                    <span className="tabular-nums">−{km(a.amount_minor)}</span>
                    {!a.voided_at && (
                      <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Remove discount" title={online ? undefined : ONLINE_ONLY} disabled={!online} onClick={() => open({ removeDiscount: a.id })}>
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {check.payments.length > 0 && (
          <section aria-label="Payments">
            <p className="mb-1 text-xs font-medium text-muted-foreground">Payments</p>
            <ul className="divide-y divide-border/60 rounded-2xl border border-border/70 bg-card">
              {check.payments.map((p) => (
                <li key={p.id} className={cn('flex items-center justify-between gap-3 px-4 py-2', p.status === 'voided' && 'opacity-50 line-through')}>
                  <span className="text-sm">
                    {timeOf(p.created_at)} · {p.kind === 'refund' ? 'Refund' : METHOD_LABEL[p.method]}
                    {p.tip_minor > 0 ? ` · tip ${km(p.tip_minor)}` : ''}{p.fiscal_receipt_number ? ` · receipt ${p.fiscal_receipt_number}` : ''}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="tabular-nums">{p.kind === 'refund' ? '−' : ''}{km(p.amount_minor)}</span>
                    {p.kind === 'sale' && p.status === 'recorded' && (
                      <>
                        <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Void payment" title={online ? undefined : ONLINE_ONLY} disabled={!online} onClick={() => open({ voidPayment: p.id })}><Ban className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Refund" title={online ? undefined : ONLINE_ONLY} disabled={!online} onClick={() => open({ refund: p.id })}><RotateCcw className="h-4 w-4" /></Button>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {/* Pinned to the bottom of the screen while the check scrolls: on a 1280×800 till, Pay sat
          about 270 px below the fold of a long check. */}
      <div className="sticky bottom-0 z-10 -mx-1 space-y-2 border-t border-border/70 bg-background px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-3">
        <FireCourseButton checkId={check.check_id} source="till" className="h-12" />
        <p className="text-xs text-muted-foreground">
          {selected.size ? `${selected.size} line${selected.size > 1 ? 's' : ''} selected` : online ? 'Tap lines to void, discount or move them.' : 'Offline: cash, voids and discounts are kept on this till. Move, merge and freeing the table need the connection.'}
        </p>
        {/* Three across at every width: six in a row left "Discount" touching its border. */}
        <div className="grid grid-cols-3 gap-2">
          <Button variant="outline" className="h-12 rounded-xl px-1.5 text-[13px] sm:px-2 sm:text-sm" disabled={!voidable.length} onClick={() => open('void')}><Ban className="mr-1.5 h-4 w-4" />Void</Button>
          <Button variant="outline" className="h-12 rounded-xl px-1.5 text-[13px] sm:px-2 sm:text-sm" disabled={due <= 0} onClick={() => open('discount')}><BadgePercent className="mr-1.5 h-4 w-4" />Discount</Button>
          <Button variant="outline" className="h-12 rounded-xl px-1.5 text-[13px] sm:px-2 sm:text-sm" title={online ? undefined : ONLINE_ONLY} disabled={!online || !selected.size || !others.length} onClick={() => open('move')}><ArrowRightLeft className="mr-1.5 h-4 w-4" />Move</Button>
          <Button variant="outline" className="h-12 rounded-xl px-1.5 text-[13px] sm:px-2 sm:text-sm" title={online ? undefined : ONLINE_ONLY} disabled={!online || !others.length} onClick={() => open('merge')}><Combine className="mr-1.5 h-4 w-4" />Merge</Button>
          {/* A bill printed before this till's waiting changes are sent would show the old total. */}
          <Button variant="outline" className="h-12 rounded-xl px-1.5 text-[13px] sm:px-2 sm:text-sm" title={waiting.length ? 'Print it once the waiting changes are sent' : undefined} disabled={waiting.some(isWaiting) && waiting.some((i) => i.kind !== 'payment.record')} onClick={printTheBill}><Printer className="mr-1.5 h-4 w-4" />Bill</Button>
          {due > 0 ? (
            <Button className="col-span-3 h-12 rounded-xl text-base font-semibold sm:col-span-1" onClick={() => open('pay')}><CreditCard className="mr-1.5 h-4 w-4" />Pay</Button>
          ) : (
            <Button className="col-span-3 h-12 rounded-xl text-base font-semibold sm:col-span-1" disabled={busy || !online || waiting.length > 0}
              title={!online ? ONLINE_ONLY : waiting.length > 0 ? 'Free it once the waiting changes are sent' : undefined}
              onClick={() => run(async () => { const r = await closeCheck(check.check_id); if (!r.closed) throw new Error(`Still owes ${km(Math.round(r.outstanding * 100))}`); onClosed(); }, `Table ${check.table_number} is free`)}>
              <Receipt className="mr-1.5 h-4 w-4" />Free table
            </Button>
          )}
        </div>
      </div>

      <Dialog open={dlg === 'pay'} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto overflow-x-hidden rounded-2xl p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Table {check.table_number} · {km(due)}</DialogTitle>
            <DialogDescription>Record what the table paid.</DialogDescription>
          </DialogHeader>
          <PaySheet check={seen} lines={lines} settings={settings} onPaid={(dueAfter) => { onChanged(); if (dueAfter <= 0) setDlg(null); }} />
        </DialogContent>
      </Dialog>

      <Dialog open={dlg === 'void'} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Void {voidable.length > 1 ? `${voidable.length} lines` : voidable[0]?.name}</DialogTitle>
            <DialogDescription>Takes them off the check. Paid lines are refunded instead.</DialogDescription>
          </DialogHeader>
          <ReasonPicker value={why} onChange={setWhy} presets={VOID_REASONS} />
          <DialogFooter>
            <Button className="h-12 w-full rounded-xl" disabled={!why.trim() || busy}
              onClick={async () => {
                setBusy(true);
                let queued = 0;
                try {
                  // One intent per line, each with the key made now: kept through an internet drop (docs/offline.md).
                  for (const [i, l] of voidable.entries()) {
                    const k = `${key}-${i}`;
                    const qty = remainingQty(l);
                    const res = await runOrQueue(
                      { id: k, kind: 'line.void', label: `${tableLabel} · void ${qty}× ${l.name}`, args: { checkId: check.check_id, orderItemId: l.id, quantity: qty, reason: why, unitMinor: l.unit_price_minor }, scope: { checkId: check.check_id, tableNumber: check.table_number, itemIds: [l.id] } },
                      () => voidLine(l.id, qty, why, k),
                    );
                    if (res.queued) queued += 1;
                  }
                  if (queued > 0) kept('Void'); else done('Voided');
                } catch (e) { toast.error(reason(e)); } finally { setBusy(false); }
              }}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Void'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dlg === 'discount'} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Discount {selectedLines.length === 1 ? selectedLines[0].name : 'the whole table'}</DialogTitle>
            <DialogDescription>{selectedLines.length === 1 ? 'On the selected line.' : 'Select one line first to discount only that line.'}</DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            {(['discount_percent', 'discount_amount', 'comp'] as const).map((k) => (
              <Button key={k} variant={discountKind === k ? 'default' : 'outline'} className="h-11 flex-1 rounded-xl" onClick={() => { setDiscountKind(k); setText(''); }}>
                {k === 'discount_percent' ? '%' : k === 'discount_amount' ? CURRENCY.label : 'On the house'}
              </Button>
            ))}
          </div>
          {discountKind === 'discount_percent' && (
            <div className="flex flex-wrap gap-2">
              {[5, 10, 15, 20, 50].map((p) => (
                <Button key={p} variant={text === String(p) ? 'default' : 'outline'} className="h-11 rounded-full px-5" onClick={() => setText(String(p))}>{p}%</Button>
              ))}
            </div>
          )}
          {discountKind !== 'comp' && (
            <Input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder={discountKind === 'discount_percent' ? 'Percent' : '0.00'} className="h-11 tabular-nums" />
          )}
          <ReasonPicker value={why} onChange={setWhy} presets={DISCOUNT_REASONS} />
          <DialogFooter>
            <Button className="h-12 w-full rounded-xl" disabled={busy || !why.trim() || (discountKind !== 'comp' && !parseAmount(text))}
              onClick={async () => {
                const value = discountKind === 'discount_percent' ? Math.round(Number(text.replace(',', '.')) * 100)
                  : discountKind === 'discount_amount' ? parseAmount(text) ?? 0 : 0;
                const orderItemId = selectedLines.length === 1 ? selectedLines[0].id : null;
                const amountMinor = discountGuess(discountKind, value);
                setBusy(true);
                try {
                  const result = await runOrQueue(
                    {
                      id: key, kind: 'adjustment.apply', label: `${tableLabel} · discount ${km(amountMinor)}${orderItemId ? ` on ${selectedLines[0].name}` : ''}`,
                      args: { checkId: check.check_id, orderItemId, kind: discountKind, value, reason: why, amountMinor },
                      scope: { checkId: check.check_id, tableNumber: check.table_number, itemIds: orderItemId ? [orderItemId] : [] },
                    },
                    () => applyAdjustment({ checkId: check.check_id, orderItemId, kind: discountKind, value, reason: why, key }),
                  );
                  if (result.queued) kept('Discount'); else done('Discount applied');
                } catch (e) { toast.error(reason(e)); } finally { setBusy(false); }
              }}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Apply'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {(['move', 'merge'] as const).map((which) => (
        <Dialog key={which} open={dlg === which} onOpenChange={(o) => !o && setDlg(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{which === 'move' ? `Move ${roundsOfSelection.length > 1 ? `${roundsOfSelection.length} rounds` : 'the round'} to…` : `Put table ${check.table_number} on…`}</DialogTitle>
              <DialogDescription>{which === 'move' ? 'Whole rounds move together, with every line in them.' : 'Everything moves and this table is freed.'}</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {others.map((c) => (
                <Button key={c.check_id} variant={target === c.check_id ? 'default' : 'outline'} className="h-14 rounded-xl text-lg font-semibold" onClick={() => setTarget(c.check_id)}>
                  {c.table_number}
                </Button>
              ))}
            </div>
            <DialogFooter>
              <Button className="h-12 w-full rounded-xl" disabled={!target || busy}
                onClick={() => run(async () => {
                  if (which === 'move') await transferLines(check.check_id, target!, moveIds, key);
                  else { await mergeChecks(check.check_id, target!, key); onClosed(); }
                }, which === 'move' ? 'Moved' : 'Tables merged')}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : which === 'move' ? 'Move' : 'Merge'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ))}

      <Dialog open={!!dlg && typeof dlg === 'object'} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent>
          {dlg && typeof dlg === 'object' && 'refund' in dlg && (() => {
            const p = check.payments.find((x) => x.id === dlg.refund)!;
            return (
              <>
                <DialogHeader>
                  <DialogTitle>Refund · {METHOD_LABEL[p.method]} {km(p.amount_minor)}</DialogTitle>
                  <DialogDescription>Give the money back the same way it was paid.</DialogDescription>
                </DialogHeader>
                <Input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder={((p.amount_minor - p.tip_minor) / 100).toFixed(2)} className="h-11 tabular-nums" aria-label="Refund amount" />
                <ReasonPicker value={why} onChange={setWhy} presets={REFUND_REASONS} />
                <DialogFooter>
                  <Button className="h-12 w-full rounded-xl" disabled={busy || !why.trim() || !parseAmount(text || ((p.amount_minor - p.tip_minor) / 100).toFixed(2))}
                    onClick={() => run(() => recordRefund(p.id, parseAmount(text || ((p.amount_minor - p.tip_minor) / 100).toFixed(2))!, why, key), 'Refund recorded')}>
                    Refund
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
          {dlg && typeof dlg === 'object' && ('voidPayment' in dlg || 'removeDiscount' in dlg) && (
            <>
              <DialogHeader>
                <DialogTitle>{'voidPayment' in dlg ? 'Void this payment' : 'Remove this discount'}</DialogTitle>
                <DialogDescription>{'voidPayment' in dlg ? 'For a payment recorded by mistake. The table owes it again.' : 'The table owes the full amount again.'}</DialogDescription>
              </DialogHeader>
              <ReasonPicker value={why} onChange={setWhy} presets={['Recorded by mistake', 'Wrong table', 'Wrong method']} />
              <DialogFooter>
                <Button variant="destructive" className="h-12 w-full rounded-xl" disabled={busy || !why.trim()}
                  onClick={() => run(() => ('voidPayment' in dlg ? voidPayment(dlg.voidPayment, why, key) : voidAdjustment(dlg.removeDiscount, why, key)), 'Done')}>
                  {'voidPayment' in dlg ? 'Void payment' : 'Remove discount'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
