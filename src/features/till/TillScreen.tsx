/**
 * The till: every open table with what it owes on the left, the chosen
 * table's check on the right (one or the other on a phone), the shift on top.
 * At /till for the bar's tablet and in the admin at /admin/till.
 */
import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BellRing, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { OfflineBand, WaitingMark, projectedDue, useOfflineQueue } from '@/features/offline';
import { checkView, currentShift, openChecks, tillSettings } from './api';
import TablePicker from '@/features/waiter/TablePicker';
import { Plus } from 'lucide-react';
import CheckPanel from './CheckPanel';
import ShiftBar from './ShiftBar';
import { km } from './format';
import { TILL_KEYS } from './keys';


export default function TillScreen({ venueName }: { venueName: string }) {
  const qc = useQueryClient();
  const { items: waiting } = useOfflineQueue();
  const [selected, setSelected] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const checks = useQuery({ queryKey: TILL_KEYS.checks, queryFn: openChecks, refetchInterval: 10_000 });
  const shift = useQuery({ queryKey: TILL_KEYS.shift, queryFn: currentShift, refetchInterval: 30_000 });
  const settings = useQuery({ queryKey: TILL_KEYS.settings, queryFn: tillSettings, staleTime: 60_000 });
  const check = useQuery({
    queryKey: TILL_KEYS.check(selected ?? ''), queryFn: () => checkView(selected!), enabled: !!selected, refetchInterval: 10_000,
  });
  const refresh = useCallback(() => { void qc.invalidateQueries({ queryKey: ['till'] }); }, [qc]);
  const list = checks.data ?? [];

  return (
    <div className="mx-auto flex h-full max-w-6xl flex-col gap-3 p-3 sm:p-4">
      {/* Said at once: offline, cash, voids and discounts are kept on this till and sent once the
          connection is back; everything else waits for it (docs/offline.md). */}
      <OfflineBand device="till" />
      <ShiftBar shift={shift.data ?? null} tillOn={settings.data?.tillOn ?? false} onChanged={refresh} />
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <section aria-label="Open tables" className={cn('min-h-0 overflow-y-auto', selected && 'hidden lg:block')}>
          {/* A table and its first round from the till, through the waiter's order pad (kept through an internet drop). */}
          <Button variant="outline" className="mb-2 h-12 w-full rounded-2xl bg-card text-sm font-semibold" onClick={() => setPicking(true)}>
            <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Open a table
          </Button>
          {checks.isLoading ? (
            <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[72px] rounded-2xl" />)}</div>
          ) : list.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border p-6 text-center text-muted-foreground">No table is open.</p>
          ) : (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-1">
              {list.map((c) => {
                const waitingHere = waiting.some((i) => (i.status === 'queued' || i.status === 'sending') && i.scope.checkId === c.check_id);
                const due = projectedDue(c.due_minor, c.check_id, waiting);
                return (
                <li key={c.check_id}>
                  <button type="button" onClick={() => setSelected(c.check_id)} aria-current={selected === c.check_id}
                    className={cn('grid w-full min-h-[72px] grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-3 rounded-2xl border p-3 text-start transition-colors',
                      selected === c.check_id ? 'border-primary bg-primary/10' : 'border-border/70 bg-card hover:bg-muted')}>
                    <span className="flex items-center gap-1.5 font-serif text-xl font-bold leading-none">
                      {c.table_number}
                      {c.bill_requested && <BellRing className="h-4 w-4 text-accent" aria-label="Asked for the bill" />}
                    </span>
                    <span className={cn('text-base font-semibold tabular-nums', due === 0 && 'text-muted-foreground')}>
                      {due === 0 ? (c.gross_minor > 0 ? 'Paid' : '—') : km(due)}
                    </span>
                    {/* Its own line, the card's full width: beside the amount a phone showed "Amra K…". */}
                    <span className="col-span-2 mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="min-w-0 truncate">{c.waiter ?? c.guest_name ?? ''}</span>
                      {waitingHere && <WaitingMark className="ms-auto" />}
                    </span>
                  </button>
                </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-label="Check" className={cn('min-h-0 rounded-2xl border border-border/70 bg-background p-3 sm:p-4', !selected && 'hidden lg:block')}>
          {selected && (
            <Button variant="ghost" className="mb-2 h-11 px-2 lg:hidden" onClick={() => setSelected(null)}>
              <ArrowLeft className="mr-1 h-4 w-4" /> All tables
            </Button>
          )}
          {!selected ? (
            <p className="flex h-full min-h-[200px] items-center justify-center text-muted-foreground">Pick a table.</p>
          ) : check.isLoading || !settings.data ? (
            <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-muted-foreground" />
          ) : check.data ? (
            <CheckPanel check={check.data} settings={settings.data} openChecks={list} venueName={venueName}
              onChanged={refresh} onClosed={() => { setSelected(null); refresh(); }} />
          ) : (
            <p className="text-destructive">{(check.error as Error | null)?.message ?? 'Could not load this table.'}</p>
          )}
        </section>
      </div>
      <TablePicker open={picking} onOpenChange={setPicking} myWaiterId={null} returnTo={window.location.pathname} />
    </div>
  );
}
