/**
 * Busy hours: orders and revenue by hour of the day and weekday over the last whole weeks. Each cell is what that
 * weekday-hour took on an average such day, so a Friday is compared with a Friday; the darkest cell is the busiest.
 */
import * as React from 'react';
import { Flame } from 'lucide-react';
import { AdminCard, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import { useHeat } from './api';
import {
  errorText, heatGrid, heatLevel, hourLabel, money, WEEKDAYS, WEEKDAYS_LONG, type HeatMetric,
} from './model';
import { Chip, ChipRow, ErrorNote, NotFiscal, Rows, Tile, Tiles } from './parts';
import { cn } from '@/lib/utils';

const LEVEL = [
  'bg-muted/50 text-muted-foreground/60',
  'bg-primary/10 text-foreground',
  'bg-primary/25 text-foreground',
  'bg-primary/50 text-foreground',
  'bg-primary text-primary-foreground',
] as const;

/** What a cell says: orders as 4.5 or 12, revenue as whole currency units (the title carries the exact figure). */
const cellText = (v: number, metric: HeatMetric): string => {
  if (!(v > 0)) return '';
  if (metric === 'orders') return v < 10 ? (Math.round(v * 10) / 10).toLocaleString('en', { maximumFractionDigits: 1 }) : String(Math.round(v));
  const units = Math.round(v / 100);
  return units >= 1000 ? `${(units / 1000).toLocaleString('en', { maximumFractionDigits: 1 })}k` : String(units);
};

export default function HeatTab() {
  const [weeks, setWeeks] = React.useState(4);
  const [metric, setMetric] = React.useState<HeatMetric>('orders');
  const heat = useHeat(weeks);
  const h = heat.data;
  const grid = React.useMemo(() => (h ? heatGrid(h, metric) : null), [h, metric]);
  const currency = h?.currency ?? 'BAM';
  const totalOrders = h?.cells.reduce((n, c) => n + c.orders, 0) ?? 0;
  const totalRevenue = h?.cells.reduce((n, c) => n + c.revenue_minor, 0) ?? 0;
  const peak = grid?.peak ?? null;

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-semibold">When you are busy</h2>
          <p className="text-[13px] font-sans text-muted-foreground">
            {h ? `The ${h.weeks} whole weeks before today (${h.from} to ${h.to}). ` : ''}Each square is an average day: a Friday is compared with a Friday. Trading days run 05:00 to 05:00.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Weeks to look at">
          {[4, 8, 12].map((w) => <Chip key={w} on={weeks === w} onClick={() => setWeeks(w)}>{w} weeks</Chip>)}
        </div>
      </div>

      {heat.isError ? <ErrorNote>Could not load the busy hours: {errorText(heat.error)}</ErrorNote> : heat.isLoading || !h || !grid ? <Rows n={3} label="Loading the busy hours" /> : grid.hours.length === 0 ? (
        <AdminCard><EmptyState icon={Flame} title="No sales in these weeks yet." hint="Once orders have been sold, the hours you are busiest show here." className="py-12" /></AdminCard>
      ) : (
        <>
          <Tiles label="Busy hours at a glance">
            <Tile testId="heat-orders" label={`Orders in ${h.weeks} weeks`} value={totalOrders.toLocaleString('en')} hint="Sold orders, not cancelled" />
            <Tile testId="heat-revenue" label="Net sales" value={money(totalRevenue, currency)} hint="Less tips and refunds" />
            <Tile
              testId="heat-peak"
              label="Busiest hour"
              value={peak ? `${WEEKDAYS[peak.weekday - 1]} ${hourLabel(peak.hour)}` : '–'}
              hint={peak ? `${(peak.orders / Math.max(Number(h.days_per_weekday[String(peak.weekday)] ?? 1), 1)).toLocaleString('en', { maximumFractionDigits: 1 })} orders on an average ${WEEKDAYS_LONG[peak.weekday - 1]}` : undefined}
            />
          </Tiles>

          <AdminCard aria-labelledby="heat-title">
            <AdminCardHeader
              icon={Flame}
              titleId="heat-title"
              title={metric === 'orders' ? 'Orders by hour' : `Net sales by hour (${currency})`}
              description={metric === 'orders' ? 'Orders on an average day of the week, by the hour they were placed.' : 'Net sales on an average day of the week, by the hour they were placed.'}
              className="pb-3"
            />
            <ChipRow label="What to show">
              <Chip on={metric === 'orders'} onClick={() => setMetric('orders')}>Orders</Chip>
              <Chip on={metric === 'revenue'} onClick={() => setMetric('revenue')}>Revenue</Chip>
            </ChipRow>
            <div className="px-3 pb-5 sm:px-6 sm:pb-6">
              <table data-testid="heat-grid" className="w-full table-fixed border-separate border-spacing-[3px] text-center font-sans">
                <caption className="sr-only">{metric === 'orders' ? 'Average orders' : 'Average net sales'} by hour and weekday</caption>
                <thead>
                  <tr>
                    <th scope="col" className="w-12 sm:w-16"><span className="sr-only">Hour</span></th>
                    {WEEKDAYS.map((d, i) => <th key={d} scope="col" className="pb-1 text-[11px] font-semibold text-muted-foreground sm:text-xs"><abbr title={WEEKDAYS_LONG[i]} className="no-underline">{d}</abbr></th>)}
                  </tr>
                </thead>
                <tbody>
                  {grid.hours.map((hour, hi) => (
                    <tr key={hour}>
                      <th scope="row" className="pr-1 text-right text-[11px] font-medium tabular-nums text-muted-foreground sm:text-xs">{hourLabel(hour)}</th>
                      {WEEKDAYS.map((d, wi) => {
                        const v = grid.avg[hi][wi];
                        const level = heatLevel(v, grid.max);
                        const tip = `${WEEKDAYS_LONG[wi]} ${hourLabel(hour)}: ${grid.orders[hi][wi]} orders, ${money(Math.round(heat.data!.cells.find((c) => c.hour === hour && c.weekday === wi + 1)?.revenue_minor ?? 0), currency)} in ${h.weeks} weeks`;
                        return (
                          <td
                            key={d}
                            title={grid.orders[hi][wi] > 0 ? tip : undefined}
                            aria-label={grid.orders[hi][wi] > 0 ? tip : undefined}
                            data-level={level}
                            className={cn('h-9 rounded-md text-[11px] font-semibold tabular-nums sm:h-9 sm:text-xs', LEVEL[level])}
                          >
                            {cellText(v, metric)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-4 flex items-center justify-end gap-2 text-[11px] font-sans text-muted-foreground" aria-hidden>
                Quieter
                {[1, 2, 3, 4].map((l) => <span key={l} className={cn('h-3 w-6 rounded', LEVEL[l])} />)}
                Busier
              </div>
            </div>
          </AdminCard>
          <NotFiscal />
        </>
      )}
    </div>
  );
}
