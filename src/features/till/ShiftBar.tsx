/**
 * The cash drawer: open a shift with a float, take cash in or out with a
 * reason, see the X report, close with a count. One line at the top of the till.
 */
import { useState } from 'react';
import { Coins, FileText, Loader2, LockKeyhole, Unlock } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { cn } from '@/lib/utils';
import { closeShift, moveCash, openShift, reason, xReport, type Shift, type XReport } from './api';
import { km, parseAmount, timeOf } from './format';
import ReasonPicker from './ReasonPicker';
import TotalsView from './TotalsView';

type Dlg = null | 'open' | 'cash' | 'x' | 'close';

export default function ShiftBar({ shift, tillOn, onChanged }: { shift: Shift | null; tillOn: boolean; onChanged: () => void }) {
  const [dlg, setDlg] = useState<Dlg>(null);
  const [amount, setAmount] = useState('');
  const [kind, setKind] = useState<'pay_in' | 'pay_out' | 'drop'>('pay_out');
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [x, setX] = useState<XReport | null>(null);
  const [closed, setClosed] = useState<{ expected_cash_minor: number; counted_cash_minor: number; difference_minor: number } | null>(null);
  const [key, setKey] = useState(newIdempotencyKey);

  const open = async (d: Dlg) => {
    setDlg(d); setAmount(''); setWhy(''); setClosed(null); setKey(newIdempotencyKey());
    if ((d === 'x' || d === 'close') && shift) {
      try { setX(await xReport(shift.id)); } catch (e) { toast.error(reason(e)); }
    }
  };
  const run = async (fn: () => Promise<unknown>, msg: string, keepOpen = false) => {
    setBusy(true);
    try { await fn(); toast.success(msg); if (!keepOpen) setDlg(null); onChanged(); } catch (e) { toast.error(reason(e)); } finally { setBusy(false); }
  };
  const minor = parseAmount(amount);

  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5',
      shift ? 'border-border/70 bg-card' : tillOn ? 'border-accent bg-accent/10' : 'border-border/70 bg-muted/40')}>
      <p className="text-sm">
        {shift
          ? <><span className="font-semibold">Shift open</span> since {timeOf(shift.opened_at)} · float {km(shift.opening_float_minor)}</>
          : <><span className="font-semibold">No shift open.</span> {tillOn ? 'Open one to take payments.' : 'Open one to count the drawer at the end.'}</>}
      </p>
      <div className="flex flex-wrap gap-2">
        {shift ? (
          <>
            <Button variant="outline" className="h-11 rounded-xl" onClick={() => open('cash')}><Coins className="mr-1.5 h-4 w-4" />Cash in/out</Button>
            <Button variant="outline" className="h-11 rounded-xl" onClick={() => open('x')}><FileText className="mr-1.5 h-4 w-4" />X report</Button>
            <Button variant="outline" className="h-11 rounded-xl" onClick={() => open('close')}><LockKeyhole className="mr-1.5 h-4 w-4" />Close shift</Button>
          </>
        ) : (
          <Button className="h-11 rounded-xl" onClick={() => open('open')}><Unlock className="mr-1.5 h-4 w-4" />Open shift</Button>
        )}
      </div>

      <Dialog open={dlg === 'open'} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Open a shift</DialogTitle>
            <DialogDescription>Count the change in the drawer before the first guest.</DialogDescription>
          </DialogHeader>
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Float, e.g. 100.00" className="h-12 text-lg tabular-nums" aria-label="Float" />
          <DialogFooter>
            <Button className="h-12 w-full rounded-xl" disabled={busy || minor === null} onClick={() => run(() => openShift(minor ?? 0, key), 'Shift open')}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Open shift'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dlg === 'cash'} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cash in or out of the drawer</DialogTitle>
            <DialogDescription>Every movement is kept with its reason and your name.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-3 gap-2">
            {([['pay_out', 'Paid out'], ['pay_in', 'Put in'], ['drop', 'To the safe']] as const).map(([k, label]) => (
              <Button key={k} variant={kind === k ? 'default' : 'outline'} className="h-11 rounded-xl" onClick={() => setKind(k)}>{label}</Button>
            ))}
          </div>
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className="h-12 text-lg tabular-nums" aria-label="Amount" />
          <ReasonPicker value={why} onChange={setWhy} presets={kind === 'pay_out' ? ['Supplier', 'Ice', 'Small shopping'] : kind === 'pay_in' ? ['More change'] : ['Safe drop']} />
          <DialogFooter>
            <Button className="h-12 w-full rounded-xl" disabled={busy || !minor || !why.trim()} onClick={() => run(() => moveCash(shift!.id, kind, minor!, why, key), 'Recorded')}>
              Record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dlg === 'x'} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>X report</DialogTitle>
            <DialogDescription>This shift so far. Nothing is closed or reset. Not a fiscal document: the fiscal X report (presjek stanja) comes only from your fiscal device.</DialogDescription>
          </DialogHeader>
          {x ? <TotalsView totals={x} showCash /> : <Loader2 className="mx-auto h-6 w-6 animate-spin" />}
        </DialogContent>
      </Dialog>

      <Dialog open={dlg === 'close'} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Close the shift</DialogTitle>
            <DialogDescription>Count the cash in the drawer. The difference is reported, never corrected.</DialogDescription>
          </DialogHeader>
          {closed ? (
            <div className="space-y-1 rounded-2xl bg-muted/50 p-4 tabular-nums">
              <p>Expected: <b>{km(closed.expected_cash_minor)}</b></p>
              <p>Counted: <b>{km(closed.counted_cash_minor)}</b></p>
              <p className={cn('text-lg font-semibold', closed.difference_minor < 0 ? 'text-destructive' : closed.difference_minor > 0 ? 'text-accent' : 'text-primary')}>
                {closed.difference_minor === 0 ? 'The drawer is right.' : closed.difference_minor < 0 ? `Short by ${km(-closed.difference_minor)}` : `Over by ${km(closed.difference_minor)}`}
              </p>
            </div>
          ) : (
            <>
              {x && <p className="text-sm text-muted-foreground">Cash takings this shift: {km(x.payments.cash ?? 0)}</p>}
              <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Cash counted" className="h-12 text-lg tabular-nums" aria-label="Cash counted" />
              <Input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Note (optional)" className="h-11" aria-label="Note" />
              <DialogFooter>
                <Button className="h-12 w-full rounded-xl" disabled={busy || minor === null}
                  onClick={() => run(async () => setClosed(await closeShift(shift!.id, minor!, why || null, key)), 'Shift closed', true)}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Close shift'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
