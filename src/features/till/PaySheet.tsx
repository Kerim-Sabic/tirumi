/**
 * Taking money for a check: everything, by item, by guest, split equally or an
 * amount; cash (with change), card terminal or another method. Used on the
 * till and mounted on the waiter phone (src/features/till/slots.tsx).
 */
import { useEffect, useMemo, useState } from 'react';
import { Banknote, CreditCard, Loader2, Minus, Plus, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useOnline } from '@/hooks/useOnline';
import { newIdempotencyKey } from '@/contracts/idempotency';
import type { PaymentMethod } from '@/contracts/payment';
import { cn } from '@/lib/utils';
import { recordPayment, reason, type TillCheck, type TillSettings } from './api';
import { km, parseAmount, METHOD_LABEL } from './format';
import { allocationsFor, change, guests, nextEqualShare, quickTenders, remainingQty, selectGuest, type Selection } from './split';
import { tillLines } from './lines';

export type PayMode = 'all' | 'items' | 'guests' | 'equal' | 'amount';
const MODES: { id: PayMode; label: string }[] = [
  { id: 'all', label: 'Everything' }, { id: 'items', label: 'By item' }, { id: 'guests', label: 'By guest' },
  { id: 'equal', label: 'Split equally' }, { id: 'amount', label: 'Amount' },
];


const Pill = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={cn('min-h-[44px] shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors',
      active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-muted')}
  >
    {children}
  </button>
);

const Stepper = ({ value, max, onChange, label }: { value: number; max: number; onChange: (n: number) => void; label: string }) => (
  <div className="flex items-center gap-1" role="group" aria-label={label}>
    <Button type="button" variant="outline" size="icon" className="h-11 w-11 rounded-full" disabled={value <= 0} onClick={() => onChange(value - 1)} aria-label={`Fewer ${label}`}>
      <Minus className="h-4 w-4" />
    </Button>
    <span className="w-8 text-center text-lg font-semibold tabular-nums">{value}</span>
    <Button type="button" variant="outline" size="icon" className="h-11 w-11 rounded-full" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`More ${label}`}>
      <Plus className="h-4 w-4" />
    </Button>
  </div>
);

export default function PaySheet({ check, settings, onPaid, initialMode = 'all' }: {
  check: TillCheck; settings: TillSettings; onPaid: (dueAfter: number) => void; initialMode?: PayMode;
}) {
  const lines = useMemo(() => tillLines(check), [check]);
  const due = check.due_minor;
  const [mode, setMode] = useState<PayMode>(initialMode);
  const [selection, setSelection] = useState<Selection>({});
  const [guest, setGuest] = useState<string | null>(null);
  const [people, setPeople] = useState(2);
  const [amountText, setAmountText] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [moreMethods, setMoreMethods] = useState(false);
  const [tenderedText, setTenderedText] = useState('');
  const [tipText, setTipText] = useState('');
  const [fiscal, setFiscal] = useState('');
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  // One intent, one key: a retry after a timeout sends the same key and records nothing twice.
  const [key, setKey] = useState(newIdempotencyKey);

  useEffect(() => { setSelection({}); setGuest(null); setKey(newIdempotencyKey()); }, [mode]);

  const guestList = useMemo(() => guests(lines), [lines]);
  const pick = useMemo(() => {
    if (mode === 'items') return allocationsFor(lines, selection);
    if (mode === 'guests') {
      const g = guestList.find((x) => x.label === guest);
      return g ? allocationsFor(lines, selectGuest(g.lines)) : { allocations: [], amount: 0 };
    }
    return { allocations: [], amount: 0 };
  }, [mode, lines, selection, guest, guestList]);

  const amount = mode === 'all' ? due
    : mode === 'equal' ? nextEqualShare(due, people)
    : mode === 'amount' ? Math.min(parseAmount(amountText) ?? 0, due)
    : pick.amount;

  const fiscalNeeded = settings.requireFiscalNumber && (settings.jurisdiction === 'ba-fbih' || settings.jurisdiction === 'ba-brcko');
  const isCard = method === 'pos_terminal';
  const tipAllowed = method === 'cash' || (isCard && settings.cardTips);
  const tip = tipAllowed ? parseAmount(tipText) ?? 0 : 0;
  const total = amount + tip;
  const tendered = parseAmount(tenderedText);
  const changeBack = method === 'cash' && tendered !== null ? change(tendered, total) : null;
  const ready = online && amount > 0 && !busy && (!fiscalNeeded || fiscal.trim().length > 0) && (changeBack === null || changeBack >= 0);

  async function submit() {
    if (!ready) return;
    setBusy(true);
    try {
      const r = await recordPayment({
        checkId: check.check_id, method, amountMinor: total, tipMinor: tip,
        allocations: mode === 'items' || mode === 'guests' ? pick.allocations : null,
        fiscalReceiptNumber: fiscalNeeded ? fiscal.trim() : null, key,
      });
      toast.success(`${km(total)} ${METHOD_LABEL[method].toLowerCase()} recorded${changeBack ? ` · change ${km(changeBack)}` : ''}`);
      setKey(newIdempotencyKey());
      setSelection({}); setGuest(null); setAmountText(''); setTenderedText(''); setTipText(''); setFiscal('');
      if (mode === 'equal' && people > 1) setPeople((p) => p - 1);
      onPaid(r.due_minor);
    } catch (e) {
      toast.error(reason(e));
    } finally {
      setBusy(false);
    }
  }

  if (due <= 0) {
    return <p className="rounded-2xl bg-primary/10 p-5 text-center font-semibold text-primary">Nothing left to pay on this table.</p>;
  }

  return (
    <div className="min-w-0 w-full space-y-5">
      {/* Wraps to two rows on a phone: in one scrolling row "Split equally" and "Amount" were cut off. */}
      <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-label="How to split">
        {MODES.map((m) => <Pill key={m.id} active={mode === m.id} onClick={() => setMode(m.id)}>{m.label}</Pill>)}
      </div>

      {mode === 'items' && (
        <ul className="divide-y divide-border/70 rounded-2xl border border-border/70 bg-card">
          {lines.filter((l) => remainingQty(l) > 0).map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <div className="min-w-0">
                <p className="truncate font-medium">{l.name}</p>
                <p className="text-xs text-muted-foreground tabular-nums">{remainingQty(l)} left · {km(l.unit_price_minor)} each</p>
              </div>
              <Stepper label={l.name} value={selection[l.id] ?? 0} max={remainingQty(l)} onChange={(n) => setSelection((s) => ({ ...s, [l.id]: n }))} />
            </li>
          ))}
        </ul>
      )}

      {mode === 'guests' && (
        guestList.length <= 1 && guestList[0]?.label === '—'
          ? <p className="text-sm text-muted-foreground">Nobody's name is on these lines. Use “By item” or “Split equally”.</p>
          : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {guestList.map((g) => (
                <button key={g.label} type="button" onClick={() => setGuest(g.label)} aria-pressed={guest === g.label}
                  className={cn('rounded-2xl border p-3 text-start transition-colors', guest === g.label ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-muted')}>
                  <span className="block truncate font-semibold">{g.label === '—' ? 'No name' : g.label}</span>
                  <span className="text-sm tabular-nums text-muted-foreground">{km(g.owes)}</span>
                </button>
              ))}
            </div>
          )
      )}

      {mode === 'equal' && (
        <div className="flex items-center justify-between rounded-2xl border border-border/70 bg-card px-4 py-3">
          <div>
            <p className="font-medium">People still to pay</p>
            <p className="text-sm text-muted-foreground tabular-nums">This share: {km(nextEqualShare(due, people))}</p>
          </div>
          <Stepper label="people" value={people} max={20} onChange={(n) => setPeople(Math.max(1, n))} />
        </div>
      )}

      {mode === 'amount' && (
        <label className="block">
          <span className="text-sm font-medium">Amount (up to {km(due)})</span>
          <Input inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder="0.00" className="mt-1 h-12 text-lg tabular-nums" />
        </label>
      )}

      <div>
        <p className="mb-2 text-sm font-medium">Paid with</p>
        <div className="grid min-w-0 grid-cols-3 gap-2">
          <Button type="button" variant={method === 'cash' ? 'default' : 'outline'} className="h-16 flex-col gap-1 rounded-2xl text-sm sm:h-14 sm:flex-row sm:gap-2 sm:text-base" onClick={() => setMethod('cash')}>
            <Banknote className="h-5 w-5" /> Cash
          </Button>
          <Button type="button" variant={isCard ? 'default' : 'outline'} className="h-16 flex-col gap-1 rounded-2xl text-sm sm:h-14 sm:flex-row sm:gap-2 sm:text-base" onClick={() => setMethod('pos_terminal')}>
            <CreditCard className="h-5 w-5" /> Card
          </Button>
          <Button type="button" variant={!['cash', 'pos_terminal'].includes(method) ? 'default' : 'outline'} className="h-16 min-w-0 flex-col gap-1 rounded-2xl text-sm sm:h-14 sm:flex-row sm:gap-2 sm:text-base" onClick={() => setMoreMethods((v) => !v)}>
            <Wallet className="h-5 w-5" /> {['cash', 'pos_terminal'].includes(method) ? 'Other' : METHOD_LABEL[method]}
          </Button>
        </div>
        {moreMethods && (
          <div className="mt-2 flex flex-wrap gap-2">
            {(['bank_transfer', 'voucher', 'on_account'] as PaymentMethod[]).map((m) => (
              <Pill key={m} active={method === m} onClick={() => { setMethod(m); setMoreMethods(false); }}>{METHOD_LABEL[m]}</Pill>
            ))}
          </div>
        )}
      </div>

      {method === 'cash' && amount > 0 && (
        <div>
          <p className="mb-2 text-sm font-medium">Received</p>
          <div className="flex flex-wrap gap-2">
            {quickTenders(total).map((t) => (
              <Pill key={t} active={tendered === t} onClick={() => setTenderedText((t / 100).toFixed(2))}>{t === total ? 'Exact' : km(t)}</Pill>
            ))}
          </div>
          <Input inputMode="decimal" value={tenderedText} onChange={(e) => setTenderedText(e.target.value)} placeholder="Or type what the guest gave" className="mt-2 h-11 tabular-nums" aria-label="Cash received" />
          {changeBack !== null && (
            <p className={cn('mt-2 text-lg font-semibold tabular-nums', changeBack < 0 ? 'text-destructive' : 'text-foreground')}>
              {changeBack < 0 ? `${km(-changeBack)} short` : `Change: ${km(changeBack)}`}
            </p>
          )}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-medium">Tip</span>
          <Input inputMode="decimal" value={tipText} disabled={!tipAllowed} onChange={(e) => setTipText(e.target.value)} placeholder="0.00" className="mt-1 h-11 tabular-nums" />
          {!tipAllowed && isCard && <span className="mt-1 block text-xs text-muted-foreground">Card tips are off for this restaurant.</span>}
        </label>
        {fiscalNeeded && (
          <label className="block">
            <span className="text-sm font-medium">Receipt number from the fiscal device</span>
            <Input inputMode="numeric" value={fiscal} onChange={(e) => setFiscal(e.target.value)} placeholder="e.g. 000123" className="mt-1 h-11 tabular-nums" />
          </label>
        )}
      </div>

      <Button type="button" className="h-14 w-full rounded-2xl text-base font-semibold" disabled={!ready} onClick={submit}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : !online ? 'Offline: cannot record yet' : amount > 0 ? `Record ${km(total)} · ${METHOD_LABEL[method]}` : 'Choose what is paid'}
      </Button>
      {fiscalNeeded && (
        <p className="text-center text-xs text-muted-foreground">Ring the sale up on the fiscal device first: tirumi does not issue fiscal receipts.</p>
      )}
    </div>
  );
}
