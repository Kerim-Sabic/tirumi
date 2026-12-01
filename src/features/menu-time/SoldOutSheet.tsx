/**
 * Workstream D: the "Sold out / stock" sheet. One component for the kitchen
 * display and the waiter phone (SoldOutButton opens it). Every dish is a row
 * with its state in words, a one-tap 86 (until end of service, end of day,
 * tomorrow, or until staff switch it back on), Back on, and − / + for a
 * counted dish. The header and search stay put; the list scrolls inside the
 * screen. Built from the existing dialog, buttons and input.
 */
import { useEffect, useState } from 'react';
import WaitingMark from '@/features/offline/WaitingMark';
import { useQueryClient } from '@tanstack/react-query';
import { Ban, Loader2, Minus, Plus, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { TONE } from '@/components/staff/status-tone';
import { useCoalesced, useStaffTables } from '@/lib/realtime';
import { useMenuTimeSignal } from './menu-time-signal';
import type { SoldOutUntil } from './model';
import {
  clockFor, contextFor, SOLD_OUT_BOARD_KEY, useSoldOutBoard, type SoldOutActions, type SoldOutBoard, type TrackedChange,
} from './sold-out-data';
import {
  canStep, describeStatus, filterDishes, projectDish, rowActions, type Clock, type DishChange, type DishInput, type DishStatus,
  type StatusLine,
} from './sold-out-model';

type TimedOption = Exclude<SoldOutUntil, 'on'>;

const OPTIONS: { until: TimedOption; label: string }[] = [
  { until: 'service', label: 'Until end of service' },
  { until: 'day', label: 'Until end of day' },
  { until: 'tomorrow', label: 'Tomorrow' },
  { until: 'manual', label: 'Until I switch it back on' },
];

/** The view of one dish: what it is, how it stands once pending changes land, and what is still on its way or failed. */
interface Row {
  dish: DishInput;
  status: DishStatus;
  line: StatusLine;
  pending: TrackedChange[];
  failed: TrackedChange[];
}

/** The minute-ish clock the sheet's times are read on. */
function useNowMs(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}

export interface SoldOutSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tracked: TrackedChange[];
  actions: SoldOutActions;
}

export function SoldOutSheet({ open, onOpenChange, tracked, actions }: SoldOutSheetProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-1.5rem)] max-w-xl flex-col gap-0 overflow-hidden p-0 sm:w-full sm:max-w-2xl"
        // Not the search box, which comes first: on a phone or tablet that raises the keyboard over the list
        // before the cook has asked to search. Focus stays inside the sheet; Tab reaches the search box first.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
      >
        {/* Mounted only while open: the board is fetched on open and the sheet listens only while it is on screen. */}
        {open && <SoldOutBody tracked={tracked} actions={actions} />}
      </DialogContent>
    </Dialog>
  );
}

function SoldOutBody({ tracked, actions }: { tracked: TrackedChange[]; actions: SoldOutActions }) {
  const queryClient = useQueryClient();
  const board = useSoldOutBoard(true);
  const refresh = useCoalesced(() => { void queryClient.invalidateQueries({ queryKey: SOLD_OUT_BOARD_KEY }); });
  // A sale takes portions off a counted dish (an order line), and it is on the live feed.
  useStaffTables(['orders', 'order_items'], refresh);
  // Another device sold a dish out, brought it back or counted it to 0: the restaurant's live signal.
  useMenuTimeSignal(board.data?.venueId, refresh);

  const nowMs = useNowMs(30_000);
  const [query, setQuery] = useState('');
  const [choosing, setChoosing] = useState<string | null>(null);

  const data = board.data;
  const clock: Clock | null = data ? clockFor(data, nowMs) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DialogHeader className="space-y-1 px-5 pt-5 pr-14 text-left">
        <DialogTitle className="font-serif text-2xl">Sold out / stock</DialogTitle>
        <DialogDescription className="text-sm">
          86 a dish to stop orders for it until the time you pick. Counted dishes take a portion off with − and +.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-2 border-b border-border/60 px-5 pb-3 pt-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dishes"
            aria-label="Search dishes"
            className="h-12 pl-10 text-base"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-6">
        {!data && board.isPending && (
          <p role="status" className="px-2 py-6 text-center font-sans text-sm text-muted-foreground">Loading today&apos;s dishes…</p>
        )}
        {!data && board.isError && (
          <div role="alert" className="flex flex-col items-center gap-3 px-2 py-6 text-center font-sans">
            <p className="text-base font-semibold text-foreground">Could not load the dishes.</p>
            <Button type="button" className="min-h-[48px]" onClick={() => { void board.refetch(); }}>Try again</Button>
          </div>
        )}
        {data && board.isError && (
          <p role="alert" className="mx-2 mt-2 rounded-lg bg-destructive/10 px-3 py-2 font-sans text-sm text-destructive">
            Could not refresh. Showing the last state we had.
          </p>
        )}
        {data && clock && <DishList board={data} clock={clock} query={query} tracked={tracked} actions={actions} choosing={choosing} setChoosing={setChoosing} />}
      </div>
    </div>
  );
}

interface DishListProps {
  board: SoldOutBoard;
  clock: Clock;
  query: string;
  tracked: TrackedChange[];
  actions: SoldOutActions;
  choosing: string | null;
  setChoosing: (id: string | null) => void;
}

function DishList({ board, clock, query, tracked, actions, choosing, setChoosing }: DishListProps) {
  if (board.dishes.length === 0) {
    return <p className="px-2 py-6 text-center font-sans text-sm text-muted-foreground">This menu has no dishes yet.</p>;
  }

  const rowFor = new Map<string, Row>();
  for (const dish of board.dishes) {
    const mine = tracked.filter((t) => t.menuItemId === dish.id);
    const pending: DishChange[] = mine.filter((t) => t.status === 'pending').map((t) => t.change);
    const status = projectDish(dish, pending, clock, contextFor(board, dish.id));
    rowFor.set(dish.id, {
      dish,
      status,
      line: describeStatus(status, clock),
      pending: mine.filter((t) => t.status === 'pending'),
      failed: mine.filter((t) => t.status === 'failed'),
    });
  }

  const groups = filterDishes(board.dishes, query);
  if (groups.length === 0) {
    return <p role="status" className="px-2 py-6 text-center font-sans text-sm text-muted-foreground">No dish matches “{query.trim()}”.</p>;
  }

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <section key={group.categoryId} aria-label={group.categoryName}>
          <h3 className="px-2 pb-1 pt-3 font-sans text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.categoryName}</h3>
          <ul className="divide-y divide-border/60">
            {group.dishes.map((dish) => {
              const row = rowFor.get(dish.id);
              if (!row) return null;
              return (
                <DishRow
                  key={dish.id}
                  row={row}
                  actions={actions}
                  choosing={choosing === dish.id}
                  onChoose={(open) => setChoosing(open ? dish.id : null)}
                />
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function DishRow({ row, actions, choosing, onChoose }: {
  row: Row;
  actions: SoldOutActions;
  choosing: boolean;
  onChoose: (open: boolean) => void;
}) {
  const { dish, status, line, pending, failed } = row;
  const controls = rowActions(status);
  const remaining = status.remaining;
  const saving = pending.length > 0;
  /** Kept on this device through an internet drop (docs/offline.md), not "saving" in front of you. */
  const waiting = saving && pending.every((p) => p.queued);

  return (
    <li className="px-2 py-2.5">
      <div className="flex min-h-[56px] flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-44">
          <p className="break-words font-sans text-base font-semibold text-foreground">
            {dish.name}
            {status.dailyMenu && (
              <span className="ml-2 whitespace-nowrap rounded-full bg-muted px-2 py-0.5 align-middle font-sans text-xs font-medium text-muted-foreground">Daily menu</span>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-x-2 font-sans text-sm">
            <span className={`font-medium ${TONE[line.tone].text}`}>{line.text}</span>
            {waiting ? <WaitingMark /> : saving && (
              <span role="status" className="inline-flex items-center gap-1 text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Saving…
              </span>
            )}
          </div>
        </div>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {controls.stepper && remaining !== null && (
            <>
              <Button
                type="button"
                variant="outline"
                className="h-12 w-12 min-h-[48px] min-w-[48px] p-0"
                disabled={!canStep(remaining, -1)}
                onClick={() => actions.step(dish.id, -1)}
                aria-label={`Take one portion of ${dish.name}`}
              >
                <Minus className="h-5 w-5" aria-hidden />
              </Button>
              <span aria-live="polite" className="min-w-[4.5rem] text-center font-sans text-base font-semibold tabular-nums text-foreground">
                {remaining} left
              </span>
              <Button
                type="button"
                variant="outline"
                className="h-12 w-12 min-h-[48px] min-w-[48px] p-0"
                onClick={() => actions.step(dish.id, 1)}
                aria-label={`Add one portion of ${dish.name}`}
              >
                <Plus className="h-5 w-5" aria-hidden />
              </Button>
            </>
          )}
          {controls.backOn && (
            <Button
              type="button"
              className="h-12 min-h-[48px] px-5 text-base"
              onClick={() => actions.backOn(dish.id)}
              aria-label={`Back on: ${dish.name}`}
            >
              Back on
            </Button>
          )}
          {controls.eightySix && (
            <Button
              type="button"
              variant="outline"
              className="h-12 min-h-[48px] min-w-[4.5rem] px-4 text-base font-semibold"
              aria-expanded={choosing}
              onClick={() => onChoose(!choosing)}
              aria-label={`86 ${dish.name}`}
            >
              86
            </Button>
          )}
        </div>
      </div>

      {choosing && (
        <div role="group" aria-label={`Sold out until, for ${dish.name}`} className="mt-2 grid grid-cols-2 gap-2">
          {OPTIONS.map((option) => (
            <Button
              key={option.until}
              type="button"
              variant="outline"
              className="h-auto min-h-[48px] whitespace-normal px-3 py-2 text-base"
              onClick={() => { actions.eightySix(dish.id, option.until); onChoose(false); }}
            >
              {option.label}
            </Button>
          ))}
          <Button type="button" variant="ghost" className="col-span-2 min-h-[48px] text-base" onClick={() => onChoose(false)}>
            Cancel
          </Button>
        </div>
      )}

      {failed.map((change) => (
        <div key={change.id} role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-3 py-2 font-sans">
          <p className="min-w-0 flex-1 text-sm font-medium text-destructive">{change.error}</p>
          <Button type="button" className="min-h-[48px] px-4" onClick={() => actions.retry(change.id)}>Try again</Button>
          <Button type="button" variant="ghost" className="min-h-[48px] px-3" onClick={() => actions.dismiss(change.id)}>Dismiss</Button>
        </div>
      ))}
    </li>
  );
}
