/**
 * Admin → Menu → Stock: how many portions of each counted dish are left,
 * quick − / +, setting a count (and what it goes back to each day or service),
 * and "sold out until…" for any dish. Every state is said in words; colour
 * only repeats them.
 */
import * as React from 'react';
import { ChevronDown, Loader2, Minus, Package, Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { AdminPageHeader, AdminToolbar } from '@/components/admin/AdminPage';
import { AdminCard, EmptyState } from '@/components/admin/AdminCard';
import { useNowBucketed } from '@/lib/clock';
import { TIME_ZONE } from '@/lib/pack-locale';
import { cn } from '@/lib/utils';
import {
  useAdjustStock, useDayparts, useMenuTime, useSetItemAvailability, useSetStock, useStock, type StockRow,
} from './api';
import { useMenuDishes } from './admin-data';
import { SwitchOnButton } from '@/features/venue-features/SwitchOnButton';
import {
  RESET_POLICY_TEXT, businessDayEnd, createActionKey, errorText, fold, isHeldOff, serviceEnd, stockDraftErrors,
  stockDraftToInput, stockStatus, untilLabel, type PickerDish, type StockDraft, type StockLine,
} from './admin-model';
import { RESET_POLICIES, type Daypart, type SoldOutUntil } from './model';
import { Chip, ErrorNote, Field, FormDialog, StatePill } from './parts';

type Filter = 'watch' | 'all';

interface Line { dish: PickerDish; stock: StockRow | null; state: StockLine }

export default function StockPage() {
  const dishes = useMenuDishes();
  const stock = useStock();
  const dayparts = useDayparts();
  const menuTime = useMenuTime();
  const nowMs = useNowBucketed(30_000);
  const now = React.useMemo(() => new Date(nowMs), [nowMs]);
  const [filter, setFilter] = React.useState<Filter>('watch');
  const [query, setQuery] = React.useState('');
  const [editing, setEditing] = React.useState<Line | null>(null);

  const lines = React.useMemo<Line[]>(() => {
    const byId = new Map((stock.data ?? []).map((s) => [s.menu_item_id, s]));
    return (dishes.data ?? []).map((dish) => {
      const s = byId.get(dish.id) ?? null;
      return {
        dish,
        stock: s,
        state: {
          remaining: s?.remaining ?? null, low_threshold: s?.low_threshold ?? null, closed_by_stock: !!s?.closed_by_stock,
          is_available: dish.is_available, unavailable_until: dish.unavailable_until,
        },
      };
    }).sort((a, b) => a.dish.categoryOrder - b.dish.categoryOrder || a.dish.sectionOrder - b.dish.sectionOrder || a.dish.order - b.dish.order);
  }, [dishes.data, stock.data]);

  const counted = lines.filter((l) => l.state.remaining !== null);
  const low = lines.filter((l) => stockStatus(l.state, now, TIME_ZONE).tone === 'low');
  const off = lines.filter((l) => isHeldOff(l.state, now) || l.state.remaining === 0);
  const words = fold(query).split(/\s+/).filter(Boolean);
  const shown = lines.filter((l) => {
    if (words.length) return words.every((w) => fold(`${l.dish.name} ${l.dish.name_bs ?? ''} ${l.dish.section}`).includes(w));
    return filter === 'all' || l.state.remaining !== null || isHeldOff(l.state, now);
  });

  const loading = dishes.isLoading || stock.isLoading;
  const loadError = dishes.error ?? stock.error;
  const stockOff = menuTime.data && !menuTime.data.stock_enabled;

  return (
    <div className="max-w-5xl">
      <AdminPageHeader
        title="Stock"
        description="How many portions are left of the dishes you count, and what is sold out. At 0 a counted dish is sold out by itself; one more brings it back."
        loading={(stock.isFetching || dishes.isFetching) && !loading}
      >
        {!loading && !loadError && (
          <AdminToolbar aria-label="Stock at a glance" className="text-xs font-sans text-muted-foreground">
            <Fact>{counted.length} counted</Fact>
            <Fact tone={low.length ? 'low' : 'muted'}>{low.length} low</Fact>
            <Fact tone={off.length ? 'out' : 'muted'}>{off.length} sold out</Fact>
          </AdminToolbar>
        )}
      </AdminPageHeader>

      {stockOff && (
        <AdminCard className="mb-6 flex flex-col gap-3 border-accent/40 bg-accent/5 px-5 py-4 text-sm font-sans sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <p className="min-w-0">Counting is switched off for this restaurant: counts are kept, but no dish is sold out by its count. “Sold out until…” works as usual.</p>
          <SwitchOnButton feature="stock_86" />
        </AdminCard>
      )}

      {loadError ? (
        <ErrorNote>Could not load the stock: {errorText(loadError)}</ErrorNote>
      ) : loading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading the stock">
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-[260px] w-full rounded-2xl" />
        </div>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 basis-60">
              <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find any dish to count or sell out…"
                aria-label="Find a dish"
                className="h-12 rounded-xl bg-card ps-10 pe-12 text-base shadow-sm md:text-sm"
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label="Clear the search" className="absolute end-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground">
                  <X className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
            {!query && (
              <div className="flex gap-1.5" role="group" aria-label="Which dishes">
                <Chip on={filter === 'watch'} onClick={() => setFilter('watch')}>Counted or sold out</Chip>
                <Chip on={filter === 'all'} onClick={() => setFilter('all')}>All dishes</Chip>
              </div>
            )}
          </div>

          <AdminCard>
            {shown.length === 0 ? (
              <EmptyState
                icon={Package}
                title={query ? `No dish matches “${query.trim()}”.` : 'No dish is counted or sold out.'}
                hint={query ? 'Try another word, or a part of the name.' : 'Find a dish above, or show all dishes, to set a count or sell it out until later.'}
                className="py-10"
              />
            ) : (
              <ul data-testid="stock-list">
                {shown.map((l) => (
                  <StockItem
                    key={l.dish.id}
                    line={l}
                    now={now}
                    dayparts={dayparts.data ?? []}
                    onSetCount={() => setEditing(l)}
                  />
                ))}
              </ul>
            )}
          </AdminCard>
          <p className="mt-6 max-w-3xl text-xs font-sans leading-relaxed text-muted-foreground">
            Each order takes its portions from the count the moment it is placed; a cancelled order the kitchen had not started gives them back. “Sold out until…” ends by itself; “until I switch it back” waits for you.
          </p>
        </>
      )}

      <SetCountDialog line={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

/** One dish: where it stands, − / +, set count, and sold out until… or back on. */
function StockItem({ line, now, dayparts, onSetCount }: { line: Line; now: Date; dayparts: readonly Daypart[]; onSetCount: () => void }) {
  const { dish, state } = line;
  const adjust = useAdjustStock();
  const availability = useSetItemAvailability();
  const status = stockStatus(state, now, TIME_ZONE);
  const held = isHeldOff(state, now);
  const counted = state.remaining !== null;
  const nameId = `stock-name-${dish.id}`;

  const step = async (delta: number) => {
    try {
      await adjust.mutateAsync({ menuItemId: dish.id, delta });
    } catch (e) {
      toast.error(`Could not change ${dish.name}: ${errorText(e)}`);
    }
  };

  const setUntil = async (until: SoldOutUntil) => {
    try {
      const r = await availability.mutateAsync({ menuItemId: dish.id, until });
      if (until === 'on') {
        toast.success(state.remaining === 0
          ? `${dish.name} is back on. It is no longer counted: set a count to count it again.`
          : `${dish.name} is back on.`);
      } else {
        toast.success(r.until ? `${dish.name} is sold out ${untilLabel(r.until, new Date(), TIME_ZONE)}.` : `${dish.name} is sold out until you switch it back.`);
      }
    } catch (e) {
      toast.error(`Could not change ${dish.name}: ${errorText(e)}`);
    }
  };

  const options: { until: SoldOutUntil; label: string; detail: string }[] = [
    { until: 'service', label: 'End of service', detail: untilLabel(serviceEnd(dish.id, [...dayparts], now, TIME_ZONE), now, TIME_ZONE) },
    { until: 'day', label: 'End of the day', detail: untilLabel(businessDayEnd(now, TIME_ZONE), now, TIME_ZONE) },
    { until: 'tomorrow', label: 'Tomorrow too', detail: untilLabel(businessDayEnd(now, TIME_ZONE, 1), now, TIME_ZONE) },
    { until: 'manual', label: 'Until I switch it back', detail: 'stays off until someone brings it back' },
  ];

  const details = [
    dish.section,
    counted && line.stock?.reset_policy && line.stock.reset_policy !== 'none' && line.stock.reset_to !== null
      ? `back to ${line.stock.reset_to} ${line.stock.reset_policy === 'daily' ? 'each day' : 'each service'}` : null,
    counted && state.low_threshold !== null ? `low at ${state.low_threshold}` : null,
  ].filter(Boolean).join(' · ');

  return (
    <li
      data-stock-row={dish.name}
      aria-labelledby={nameId}
      className="flex flex-col gap-2.5 border-b border-border/70 px-4 py-3.5 last:border-b-0 sm:px-6 lg:flex-row lg:items-center lg:gap-4"
    >
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span id={nameId} className={cn('min-w-0 text-[15px] font-sans font-semibold', held && 'text-muted-foreground')}>{dish.name}</span>
          <StatePill tone={status.tone} className="text-[12px]">{status.text}</StatePill>
        </p>
        <p className="mt-0.5 truncate text-xs font-sans text-muted-foreground tabular-nums">{details}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {counted && (
          <div className="flex items-center rounded-xl border border-border bg-background" role="group" aria-label={`Count of ${dish.name}`}>
            <Button
              variant="ghost" size="icon" className="h-11 w-11 rounded-e-none rounded-s-xl"
              aria-label={`One less ${dish.name}`} disabled={state.remaining === 0 || adjust.isPending}
              onClick={() => { void step(-1); }}
            >
              <Minus className="h-4 w-4" aria-hidden />
            </Button>
            <output aria-live="polite" aria-label={`${dish.name}: ${state.remaining} left`} className="grid min-w-[2.75rem] place-items-center px-1 text-base font-sans font-semibold tabular-nums">
              {adjust.isPending ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden /> : state.remaining}
            </output>
            <Button
              variant="ghost" size="icon" className="h-11 w-11 rounded-e-xl rounded-s-none"
              aria-label={`One more ${dish.name}`} disabled={adjust.isPending}
              onClick={() => { void step(1); }}
            >
              <Plus className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        )}
        <Button variant="outline" className="min-h-[44px] px-3" onClick={onSetCount} aria-label={`${counted ? 'Change the count of' : 'Count'} ${dish.name}`}>
          {counted ? 'Set count' : 'Count it'}
        </Button>
        {held ? (
          <Button variant="outline" className="min-h-[44px] px-3 text-primary hover:text-primary" disabled={availability.isPending} onClick={() => { void setUntil('on'); }} aria-label={`Bring ${dish.name} back on`}>
            {availability.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null} Back on
          </Button>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="min-h-[44px] gap-1 px-3" disabled={availability.isPending} aria-label={`Sell out ${dish.name} until…`}>
                {availability.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null} Sold out until… <ChevronDown className="h-4 w-4 opacity-60" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[min(18rem,calc(100vw-2rem))]">
              <DropdownMenuLabel className="text-xs font-sans font-medium text-muted-foreground">{dish.name} is sold out until</DropdownMenuLabel>
              {options.map((o) => (
                <DropdownMenuItem key={o.until} className="min-h-[48px] flex-col items-start gap-0.5 py-2" onSelect={() => { void setUntil(o.until); }}>
                  <span className="text-sm font-sans font-medium">{o.label}</span>
                  <span className="text-xs font-sans text-muted-foreground">{o.detail}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </li>
  );
}

const emptyDraft = (s: StockRow | null): StockDraft => ({
  remaining: s?.remaining !== null && s?.remaining !== undefined ? String(s.remaining) : '',
  reset_to: s?.reset_to !== null && s?.reset_to !== undefined ? String(s.reset_to) : '',
  reset_policy: s?.reset_policy ?? 'none',
  low_threshold: s?.low_threshold !== null && s?.low_threshold !== undefined ? String(s.low_threshold) : '',
});

/** Set a dish's count, what it goes back to and when, and when it is low; or stop counting it. */
function SetCountDialog({ line, onClose }: { line: Line | null; onClose: () => void }) {
  const [draft, setDraft] = React.useState<StockDraft>(() => emptyDraft(null));
  const [tried, setTried] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState<'save' | 'stop' | null>(null);
  const key = React.useRef(createActionKey());
  const setStock = useSetStock();
  const open = !!line;
  const counted = line?.state.remaining !== null && line?.state.remaining !== undefined;

  React.useEffect(() => {
    if (!line) return;
    setDraft({ ...emptyDraft(line.stock), ...(line.state.remaining === null ? { remaining: '' } : {}) });
    setTried(false);
    setServerError(null);
    key.current = createActionKey();
    // Opened for a dish: start from its row, once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line?.dish.id]);

  const errors = tried ? stockDraftErrors(draft) : {};
  const set = <K extends keyof StockDraft>(k: K, v: StockDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const submit = async (stop: boolean) => {
    if (!line) return;
    setServerError(null);
    if (!stop) {
      setTried(true);
      const problems = stockDraftErrors(draft);
      const first = (['remaining', 'reset_to', 'low_threshold'] as const).find((f) => problems[f]);
      if (first) { document.getElementById(`stock-${first}`)?.focus(); return; }
    }
    const input = stop
      ? { menuItemId: line.dish.id, remaining: null, resetTo: null, resetPolicy: 'none' as const, lowThreshold: null }
      : { menuItemId: line.dish.id, ...stockDraftToInput(draft) };
    setPending(stop ? 'stop' : 'save');
    try {
      const r = await setStock.mutateAsync({ ...input, idempotencyKey: key.current.keyFor(input) });
      key.current.done();
      toast.success(stop
        ? `${line.dish.name} is no longer counted.`
        : `${line.dish.name}: ${r.remaining} left${r.remaining === 0 ? ', sold out' : ''}.`);
      onClose();
    } catch (e) {
      setServerError(errorText(e));
    } finally {
      setPending(null);
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title={line ? `Count ${line.dish.name}` : 'Count'}
      description="Each order takes its portions from the count. At 0 the dish is sold out by itself."
      footer={(
        <>
          {serverError && <ErrorNote className="w-full">Could not save: {serverError}</ErrorNote>}
          <div className="flex w-full flex-wrap gap-2 sm:justify-end">
            {counted && (
              <Button variant="ghost" className="min-h-[44px] flex-1 text-muted-foreground sm:me-auto sm:flex-none" disabled={!!pending} onClick={() => { void submit(true); }}>
                {pending === 'stop' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null} Stop counting
              </Button>
            )}
            <Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" onClick={onClose} disabled={!!pending}>Cancel</Button>
            <Button className="min-h-[44px] flex-[2] gap-2 sm:min-w-[140px] sm:flex-none" disabled={!!pending} onClick={() => { void submit(false); }}>
              {pending === 'save' ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Saving…</> : serverError ? 'Try again' : 'Save count'}
            </Button>
          </div>
        </>
      )}
    >
      <div className="space-y-6 px-5 pb-8 pt-5">
        <Field
          label="Left now"
          htmlFor="stock-remaining"
          error={errors.remaining}
          errorId="stock-remaining-error"
          help="How many portions you can still serve. 0 sells it out now."
        >
          <Input
            id="stock-remaining" inputMode="numeric" autoComplete="off" value={draft.remaining} onChange={(e) => set('remaining', e.target.value)}
            aria-invalid={!!errors.remaining} aria-describedby={errors.remaining ? 'stock-remaining-error' : undefined}
            className="h-11 w-32 text-base tabular-nums md:h-10 md:text-sm"
          />
        </Field>

        <fieldset>
          <legend className="text-[13px] font-sans font-medium text-foreground">Starts again</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label="When the count starts again">
            {RESET_POLICIES.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={draft.reset_policy === p}
                onClick={() => set('reset_policy', p)}
                className={cn(
                  'inline-flex min-h-[44px] items-center rounded-full border px-3.5 text-[13px] font-sans font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  draft.reset_policy === p ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground',
                )}
              >
                {RESET_POLICY_TEXT[p].label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground font-sans">{RESET_POLICY_TEXT[draft.reset_policy].hint}</p>
        </fieldset>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label={draft.reset_policy === 'none' ? 'Goes back to (optional)' : 'Goes back to'}
            htmlFor="stock-reset_to"
            error={errors.reset_to}
            errorId="stock-reset_to-error"
            help={draft.reset_policy === 'none' ? 'Kept for when it starts again.' : 'The count each time it starts again.'}
          >
            <Input
              id="stock-reset_to" inputMode="numeric" autoComplete="off" value={draft.reset_to} onChange={(e) => set('reset_to', e.target.value)}
              aria-invalid={!!errors.reset_to} aria-describedby={errors.reset_to ? 'stock-reset_to-error' : undefined}
              className="h-11 w-32 text-base tabular-nums md:h-10 md:text-sm"
            />
          </Field>
          <Field
            label="Low at (optional)"
            htmlFor="stock-low_threshold"
            error={errors.low_threshold}
            errorId="stock-low_threshold-error"
            help="At this many or fewer it shows as Low."
          >
            <Input
              id="stock-low_threshold" inputMode="numeric" autoComplete="off" value={draft.low_threshold} onChange={(e) => set('low_threshold', e.target.value)}
              aria-invalid={!!errors.low_threshold} aria-describedby={errors.low_threshold ? 'stock-low_threshold-error' : undefined}
              className="h-11 w-32 text-base tabular-nums md:h-10 md:text-sm"
            />
          </Field>
        </div>

        {counted && (
          <p className="text-xs leading-relaxed text-muted-foreground font-sans">
            Stop counting: the dish is then not counted and never sold out by a count. You can still sell it out until later.
          </p>
        )}
      </div>
    </FormDialog>
  );
}

const Fact = ({ children, tone = 'muted' }: { children: React.ReactNode; tone?: 'muted' | 'low' | 'out' }) => (
  <span className={cn(
    'rounded-full px-2.5 py-1 font-medium tabular-nums',
    tone === 'low' ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300' : tone === 'out' ? 'bg-destructive/10 text-destructive-strong' : 'bg-muted text-muted-foreground',
  )}
  >
    {children}
  </span>
);
