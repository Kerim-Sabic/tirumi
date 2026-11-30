/**
 * "New order" on the waiter's phone: which table? Every table of the restaurant as a big
 * number. An open table goes straight to its order pad; a free one is opened first
 * (staff_open_check: the waiter who opens a table is its waiter).
 */
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { floorTables, openCheck, WAITER_KEYS, type FloorTable } from './api';
import { sendErrorMessage } from './model';
import { isRetryable } from '@/features/offline';
import { pendingCheckId } from './offline';

export default function TablePicker({ open, onOpenChange, myWaiterId, returnTo }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** This phone's waiter (waiters.id), to mark their own tables. */
  myWaiterId: string | null;
  /** Where the pad goes back to after Send (the till), instead of the table's page. */
  returnTo?: string;
}) {
  const padState = returnTo ? { state: { back: returnTo } } : undefined;
  const navigate = useNavigate();
  const qc = useQueryClient();
  // Loaded once with the home screen too (not only when the sheet opens), so this phone has the
  // restaurant's tables when an internet drop comes (docs/offline.md).
  const tables = useQuery({ queryKey: WAITER_KEYS.floor, queryFn: floorTables, refetchInterval: open ? 10_000 : false });
  const [opening, setOpening] = useState<string | null>(null);
  // One key per table per visit to this sheet: a second tap while the first is on its way opens nothing twice.
  const keys = useRef(new Map<string, string>());

  const pick = async (table: FloorTable) => {
    if (opening) return;
    if (table.check_id) {
      onOpenChange(false);
      navigate(`/waiter/table/${table.check_id}/order`, padState);
      return;
    }
    // Offline (docs/offline.md): take the order now; the table is opened with its first round
    // when the connection is back.
    const offlineOpen = () => {
      onOpenChange(false);
      navigate(`/waiter/table/${pendingCheckId(table.id)}/order`, padState);
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { offlineOpen(); return; }
    const key = keys.current.get(table.id) ?? newIdempotencyKey();
    keys.current.set(table.id, key);
    setOpening(table.id);
    try {
      const check = await openCheck(table.id, null, key);
      keys.current.delete(table.id);
      void qc.invalidateQueries({ queryKey: WAITER_KEYS.floor });
      onOpenChange(false);
      navigate(`/waiter/table/${check.check_id}/order`, padState);
    } catch (err) {
      if (isRetryable(err)) { offlineOpen(); return; }
      toast.error(sendErrorMessage(err).replace(/^Not sent: /, ''));
    } finally {
      setOpening(null);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[88dvh] max-w-3xl overflow-y-auto rounded-t-3xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <SheetHeader className="mb-3 pe-10 text-start">
          <SheetTitle className="font-serif text-xl">Which table?</SheetTitle>
          <SheetDescription>A free table is opened as yours.</SheetDescription>
        </SheetHeader>
        {tables.isLoading ? (
          <div className="grid place-items-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading tables" /></div>
        ) : tables.isError ? (
          <div className="py-6 text-center">
            <p className="text-sm font-semibold">The tables could not be loaded.</p>
            <Button variant="outline" className="mt-3 h-11" onClick={() => { void tables.refetch(); }}>Try again</Button>
          </div>
        ) : (tables.data ?? []).length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No tables have been set up yet (Admin → Tables).</p>
        ) : (
          <ul className="grid grid-cols-4 gap-2" aria-label="Tables">
            {(tables.data ?? []).map((t) => {
              const mine = !!t.check_id && !!myWaiterId && t.waiter_id === myWaiterId;
              const state = !t.check_id ? 'Free' : mine ? 'Yours' : 'Open';
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    disabled={opening !== null}
                    onClick={() => { void pick(t); }}
                    aria-label={`Table ${t.table_number}, ${state.toLowerCase()}`}
                    className={`flex h-[68px] w-full flex-col items-center justify-center rounded-xl border text-center transition-colors active:scale-[0.98] ${
                      !t.check_id ? 'border-border bg-card' : mine ? 'border-primary bg-primary/5' : 'border-border bg-muted/60'}`}
                  >
                    {opening === t.id
                      ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden />
                      : <span className="font-serif text-2xl font-bold leading-none tabular-nums">{t.table_number}</span>}
                    <span className={`mt-1 text-[11px] font-semibold uppercase tracking-[0.06em] ${mine ? 'text-primary' : 'text-muted-foreground'}`}>{state}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </SheetContent>
    </Sheet>
  );
}
