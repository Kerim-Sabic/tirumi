/**
 * Guests → Guests: the list, searched and cut by the four presets (crm-research 6.2 M8).
 * Phone numbers are shown exactly as the server sends them: masked unless the account may
 * export (crm.export). Nothing is unmasked here. A row opens the guest's sheet.
 */
import { useEffect, useState } from 'react';
import { ChevronRight, Search, Users, X } from 'lucide-react';
import { formatMoney } from '@/contracts/money';
import { AdminCard, EmptyState } from '@/components/admin/AdminCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useGuests, type GuestRow, type Segment } from '../api';
import { SEGMENT_PRESETS, agoText, plural, type PresetId } from './model';
import { ConsentChips, ErrorCard, Pill, RowsSkeleton } from './ui';
import { useCurrency } from './hooks';
import GuestDetailSheet from './GuestDetailSheet';

const PAGE = 50;

/** Waits until typing stops for a moment, so the list is not asked again on every letter. */
function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export const GuestRowItem = ({ g, currency, onOpen }: { g: GuestRow; currency: string; onOpen: () => void }) => {
  const name = g.first_name?.trim() || 'Guest';
  const anon = g.status === 'anonymised';
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full min-h-[64px] items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none sm:px-5"
        aria-label={`Open ${name}${g.phone_masked ? `, ${g.phone_masked}` : ''}`}
      >
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className={cn('min-w-0 break-words text-sm font-sans font-medium', anon ? 'text-muted-foreground' : 'text-foreground')}>{anon ? 'Erased guest' : name}</span>
            {g.phone_masked && <span className="whitespace-nowrap font-mono text-[13px] tabular-nums text-muted-foreground">{g.phone_masked}</span>}
            {!g.verified && !anon && <Pill tone="warn">Not confirmed</Pill>}
            {g.holdout && <Pill title="Held out of every campaign, to measure what campaigns change">Holdout</Pill>}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs font-sans text-muted-foreground tabular-nums">
            <span>{plural(g.visits, 'visit')}</span>
            <span aria-hidden>·</span>
            <span>last {agoText(g.last_visit_at)}</span>
            <span aria-hidden>·</span>
            <span>{formatMoney(g.total_minor, currency)}</span>
            {g.verified && <><span aria-hidden>·</span><span>{plural(g.stamps, 'stamp')}</span></>}
          </span>
          {!anon && <span className="mt-1.5 flex flex-wrap gap-1"><ConsentChips consents={g.consents} /></span>}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
    </li>
  );
};

const GuestsTab = () => {
  const currency = useCurrency();
  const [search, setSearch] = useState('');
  const [preset, setPreset] = useState<PresetId>('all');
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const term = useDebounced(search.trim());
  const segment: Segment = preset === 'all' ? {} : { preset };
  const q = useGuests({ search: term || undefined, segment, limit, offset: 0 });
  const rows = q.data?.rows ?? [];
  const total = q.data?.total ?? 0;
  const filtered = !!term || preset !== 'all';

  useEffect(() => { setLimit(PAGE); }, [term, preset]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative min-w-0 md:max-w-sm md:flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name or last digits of the number"
            aria-label="Search guests"
            className="h-11 ps-9 pe-10 md:h-10"
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} className="absolute end-0 top-0 grid h-11 w-11 place-items-center text-muted-foreground hover:text-foreground md:h-10 md:w-10" aria-label="Clear the search">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div role="radiogroup" aria-label="Which guests" className="grid grid-cols-4 gap-1 rounded-xl bg-muted p-1 md:inline-flex md:w-auto">
          {SEGMENT_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={preset === p.id}
              title={p.hint}
              onClick={() => setPreset(p.id)}
              className={cn(
                'min-h-[44px] min-w-0 rounded-lg px-2 text-sm font-sans font-medium transition-colors md:min-h-[36px] md:px-3.5',
                preset === p.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {p.label}{p.id === 'regular' && <span className="hidden text-muted-foreground sm:inline"> 3+</span>}
            </button>
          ))}
        </div>
      </div>

      {q.isLoading ? (
        <RowsSkeleton label="Loading guests" rows={5} />
      ) : q.error ? (
        <ErrorCard what="The guest list" error={q.error} onRetry={() => { void q.refetch(); }} />
      ) : rows.length === 0 ? (
        <AdminCard>
          {filtered ? (
            <EmptyState icon={Search} title="No guest matches" hint="Try fewer letters, the last digits of the number, or another group." />
          ) : (
            <EmptyState icon={Users} title="No guests yet" hint="Guests join on their phone after they send an order. They appear here as soon as they do." />
          )}
        </AdminCard>
      ) : (
        <AdminCard className="overflow-hidden">
          <p className="border-b border-border/70 px-4 py-2.5 text-[13px] font-sans text-muted-foreground sm:px-5" aria-live="polite">
            <span className="font-semibold text-foreground tabular-nums">{total.toLocaleString('en-GB')}</span> {total === 1 ? 'guest' : 'guests'}
            {preset !== 'all' && <> · {SEGMENT_PRESETS.find((p) => p.id === preset)?.hint.toLowerCase()}</>}
          </p>
          <ul className="divide-y divide-border/60" aria-label="Guests">
            {rows.map((g) => <GuestRowItem key={g.guest_id} g={g} currency={currency} onOpen={() => setOpen(g.guest_id)} />)}
          </ul>
          {rows.length < total && (
            <div className="border-t border-border/70 p-3 text-center">
              <Button variant="ghost" className="min-h-[44px] md:min-h-[38px]" disabled={q.isFetching} onClick={() => setLimit((l) => l + PAGE)}>
                Show more ({(total - rows.length).toLocaleString('en-GB')} left)
              </Button>
            </div>
          )}
        </AdminCard>
      )}

      <GuestDetailSheet guestId={open} onClose={() => setOpen(null)} />
    </div>
  );
};

export default GuestsTab;
