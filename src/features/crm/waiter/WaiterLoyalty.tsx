/**
 * On the waiter phone's table card ('waiter.table.actions'): "Guest card".
 * Shows whether the table's guest is a member (number masked, stamps) and
 * takes the code the guest shows: six digits = their reward (single use,
 * ten minutes), anything else = a discount code. Both go onto the check
 * through the till's adjustment ledger. The waiter never sees or sets the
 * guest's consent.
 */
import { useState } from 'react';
import { Loader2, Stamp, Ticket } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { formatMoney } from '@/contracts/money';
import type { SlotProps } from '@/components/slots';
import { newIdempotencyKey, redeemCode, redeemReward, useCheckGuest, useInvalidateCrm } from '../api';
import { isRewardCode, looksLikeDiscountCode } from '../guest-model';

export default function WaiterLoyalty({ checkId, tableNumber }: SlotProps['waiter.table.actions']) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [intent, setIntent] = useState<{ code: string; key: string } | null>(null);
  const guest = useCheckGuest(open ? checkId : null);
  const invalidate = useInvalidateCrm();
  const g = guest.data;
  const canTake = !!g && (g.codes_enabled || g.loyalty_enabled);

  const apply = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim();
    if (!isRewardCode(c) && !looksLikeDiscountCode(c)) return;
    const key = intent?.code === c.toLowerCase() ? intent.key : newIdempotencyKey();
    setIntent({ code: c.toLowerCase(), key });
    setBusy(true);
    try {
      const r = isRewardCode(c) ? await redeemReward(checkId, c, key) : await redeemCode(checkId, c, key);
      toast.success(`${r.label ?? c.toUpperCase()}: −${formatMoney(r.amount_minor)} · due ${formatMoney(r.due_minor)}`);
      setCode('');
      setIntent(null);
      void invalidate();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="outline" className="w-full min-h-[44px] rounded-xl" onClick={() => setOpen(true)} data-crm-waiter>
        <Stamp className="mr-1.5 h-4 w-4" /> Guest card
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="mx-auto max-h-[92dvh] max-w-3xl overflow-y-auto rounded-t-3xl">
          <SheetHeader className="mb-3 text-start">
            <SheetTitle>Table {tableNumber} · guest card</SheetTitle>
            <SheetDescription>Type the code the guest shows: a reward or a discount code.</SheetDescription>
          </SheetHeader>
          {guest.isLoading ? (
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
          ) : guest.error ? (
            <p className="text-sm text-destructive">{(guest.error as Error).message}</p>
          ) : g ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-border/70 p-3">
                {g.member ? (
                  <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-sm">
                    <dt className="text-muted-foreground">Guest</dt>
                    <dd className="font-medium">{g.first_name ?? 'Member'}{g.verified ? '' : ' (number not confirmed yet)'}</dd>
                    <dt className="text-muted-foreground">Phone</dt>
                    <dd dir="ltr" className="font-mono text-start">{g.phone_masked}</dd>
                    {g.loyalty_enabled && g.stamps_required != null && (
                      <>
                        <dt className="text-muted-foreground">Stamps</dt>
                        <dd className="tabular-nums">{g.stamps} of {g.stamps_required}{g.rewards_ready > 0 ? ` · ${g.rewards_ready} reward ready` : ''}</dd>
                      </>
                    )}
                  </dl>
                ) : (
                  <p className="text-sm text-muted-foreground">No guest card on this table. The guest can join from their phone after ordering; only they can choose what messages they get.</p>
                )}
              </div>
              {g.applied.length > 0 && (
                <ul className="space-y-1 text-sm" aria-label="Already on this bill">
                  {g.applied.map((a, i) => (
                    <li key={i} className="flex justify-between gap-3"><span className="truncate">{a.reason}</span><span className="tabular-nums">−{formatMoney(a.amount_minor)}</span></li>
                  ))}
                </ul>
              )}
              {canTake ? (
                <form onSubmit={apply} className="flex gap-2">
                  <label htmlFor={`crm-code-${checkId}`} className="sr-only">Code</label>
                  <Input id={`crm-code-${checkId}`} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Reward or code"
                    autoComplete="off" dir="ltr" maxLength={24} className="h-12 min-w-0 flex-1 rounded-xl text-base uppercase" />
                  <Button type="submit" disabled={busy || (!isRewardCode(code) && !looksLikeDiscountCode(code))} className="h-12 shrink-0 rounded-xl px-5">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Ticket className="mr-1.5 h-4 w-4" />Apply</>}
                  </Button>
                </form>
              ) : (
                <p className="text-sm text-muted-foreground">Rewards and codes are switched off for this restaurant.</p>
              )}
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
