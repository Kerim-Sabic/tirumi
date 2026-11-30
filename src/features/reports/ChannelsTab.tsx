/**
 * Take-away against table: orders, net sales, the average order and each one's share, by day, and how take-away
 * orders were placed (as soon as possible or for a time, and for a later day).
 */
import { ShoppingBag, TableProperties } from 'lucide-react';
import { AdminCard, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import { useChannels } from './api';
import { dayText, errorText, money, pct, whole } from './model';
import { ErrorNote, NotFiscal, Rows, Tile, Tiles } from './parts';

const NAME = { table: 'Table', pickup: 'Take-away' } as const;

export default function ChannelsTab({ range }: { range: { from: string; to: string } }) {
  const report = useChannels(range.from, range.to);
  const r = report.data;
  if (report.isError) return <ErrorNote>Could not load the take-away split: {errorText(report.error)}</ErrorNote>;
  if (report.isLoading || !r) return <Rows n={3} label="Loading the take-away split" />;
  const cur = r.currency;
  const table = r.channels.find((c) => c.channel === 'table');
  const pickup = r.channels.find((c) => c.channel === 'pickup');
  const total = (table?.orders ?? 0) + (pickup?.orders ?? 0);
  const maxDay = Math.max(...r.by_day.map((d) => d.table_minor + d.pickup_minor), 1);

  return (
    <div className="max-w-5xl space-y-6">
      {total === 0 && (r.pickup.cancelled === 0) ? (
        <AdminCard><EmptyState icon={ShoppingBag} title="No orders in this period." hint="Table and take-away orders are compared here once they have been sold." className="py-12" /></AdminCard>
      ) : (
        <>
          <Tiles label="Take-away against table">
            {(['table', 'pickup'] as const).map((k) => {
              const c = r.channels.find((x) => x.channel === k);
              return <Tile key={k} testId={`channel-${k}`} label={`${NAME[k]} net sales`} value={money(c?.net_minor ?? 0, cur)} hint={`${whole(c?.orders ?? 0)} orders · ${pct(c?.share_pct ?? 0)} of sales`} />;
            })}
            <Tile testId="channel-avg-table" label="Average table order" value={money(table?.avg_order_minor ?? 0, cur)} hint={`${whole(table?.items ?? 0)} items`} />
            <Tile testId="channel-avg-pickup" label="Average take-away order" value={money(pickup?.avg_order_minor ?? 0, cur)} hint={`${whole(pickup?.items ?? 0)} items`} />
          </Tiles>

          <AdminCard aria-labelledby="channel-split">
            <AdminCardHeader icon={ShoppingBag} titleId="channel-split" title="Share of net sales" description="Net sales: less tips and refunds." />
            <div className="px-5 pb-5 sm:px-6 sm:pb-6">
              <div className="flex h-4 overflow-hidden rounded-full bg-muted" role="img" aria-label={`Table ${pct(table?.share_pct ?? 0)}, take-away ${pct(pickup?.share_pct ?? 0)}`} data-testid="channel-bar">
                <span className="h-full bg-primary" style={{ width: `${table?.share_pct ?? 0}%` }} />
                <span className="h-full bg-primary/35" style={{ width: `${pickup?.share_pct ?? 0}%` }} />
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs font-sans text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-primary" aria-hidden />Table {pct(table?.share_pct ?? 0)}</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-primary/35" aria-hidden />Take-away {pct(pickup?.share_pct ?? 0)}</span>
              </div>
            </div>
          </AdminCard>

          <div className="grid gap-6 lg:grid-cols-2">
            <AdminCard aria-labelledby="channel-days">
              <AdminCardHeader icon={TableProperties} titleId="channel-days" title="By day" description="Net sales of each trading day, table and take-away." />
              <ul className="border-t border-border/70" data-testid="channel-days">
                {r.by_day.map((d) => (
                  <li key={d.day} className="border-b border-border/70 px-5 py-3 last:border-b-0 sm:px-6">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-sm font-sans font-medium">{dayText(d.day)}</p>
                      <p className="text-xs font-sans tabular-nums text-muted-foreground">
                        Table {money(d.table_minor, cur)} · Take-away {money(d.pickup_minor, cur)}
                      </p>
                    </div>
                    <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <span className="h-full bg-primary" style={{ width: `${(d.table_minor / maxDay) * 100}%` }} />
                      <span className="h-full bg-primary/35" style={{ width: `${(d.pickup_minor / maxDay) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </AdminCard>

            <AdminCard aria-labelledby="channel-pickup">
              <AdminCardHeader icon={ShoppingBag} titleId="channel-pickup" title="How take-away orders came in" description="As soon as possible, or for a time the guest picked." />
              <dl className="border-t border-border/70 text-sm font-sans" data-testid="channel-pickup-facts">
                <Fact label="As soon as possible" value={whole(r.pickup.asap)} />
                <Fact label="For a time the guest picked" value={whole(r.pickup.ahead)} />
                <Fact label="Ordered for a later day" value={whole(r.pickup.placed_for_later_day)} />
                <Fact label="Cancelled before collection" value={`${whole(r.pickup.cancelled)}${r.pickup.cancelled_minor ? ` · ${money(r.pickup.cancelled_minor, cur)}` : ''}`} />
              </dl>
            </AdminCard>
          </div>
        </>
      )}
      <NotFiscal />
    </div>
  );
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-baseline justify-between gap-3 border-b border-border/70 px-5 py-2.5 last:border-b-0 sm:px-6">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="font-semibold tabular-nums">{value}</dd>
  </div>
);
