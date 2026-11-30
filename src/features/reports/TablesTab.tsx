/**
 * Table turn time and spend: how long a sitting lasts and what a check and a guest spend. Table checks only;
 * take-away orders are in their own tab.
 */
import { Clock, TableProperties } from 'lucide-react';
import { AdminCard, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import { useTablesReport } from './api';
import { BUCKET_LABEL, errorText, minutesText, money, whole, WEEKDAYS_LONG } from './model';
import { ErrorNote, NotFiscal, Rows, ShareBar, Tile, Tiles } from './parts';

export default function TablesTab({ range }: { range: { from: string; to: string } }) {
  const report = useTablesReport(range.from, range.to);
  const r = report.data;
  if (report.isError) return <ErrorNote>Could not load the tables: {errorText(report.error)}</ErrorNote>;
  if (report.isLoading || !r) return <Rows n={3} label="Loading the tables" />;
  const s = r.summary;
  const cur = r.currency;
  const maxBucket = Math.max(...r.buckets.map((b) => b.checks), 1);

  return (
    <div className="max-w-5xl space-y-6">
      <Tiles label="Tables at a glance">
        <Tile testId="tables-turn" label="Average sitting" value={minutesText(s.avg_minutes)} hint={s.median_minutes !== null ? `Half stay under ${minutesText(s.median_minutes)}` : 'No closed checks yet'} />
        <Tile testId="tables-check" label="Spend per check" value={money(s.avg_spend_minor, cur)} hint={`over ${whole(s.checks)} checks`} />
        <Tile testId="tables-guest" label="Spend per guest" value={money(s.spend_per_guest_minor, cur)} hint={s.guests > 0 ? `${whole(s.guests)} guests on ${whole(s.checks_with_guests)} checks` : 'Staff enter guests when they open a check'} />
        <Tile testId="tables-open" label="Left open" value={whole(s.left_open)} hint="Open or closed after 8 hours: not in the times" tone={s.left_open > 0 ? 'warn' : undefined} />
      </Tiles>

      {s.checks === 0 ? (
        <AdminCard><EmptyState icon={TableProperties} title="No table checks with sales in this period." hint="Sittings and spend show here once tables have been served and closed." className="py-12" /></AdminCard>
      ) : (
        <>
          <AdminCard aria-labelledby="tables-lengths">
            <AdminCardHeader icon={Clock} titleId="tables-lengths" title="How long a sitting lasts" description={`${whole(s.turned)} sittings that closed within 8 hours${s.p90_minutes !== null ? `. Nine in ten were over within ${minutesText(s.p90_minutes)}` : ''}.`} />
            <ul className="border-t border-border/70" data-testid="tables-buckets">
              {r.buckets.map((b) => (
                <li key={b.label} className="px-5 py-3 sm:px-6">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm font-sans font-medium">{BUCKET_LABEL[b.label]}</p>
                    <p className="text-sm font-sans font-semibold tabular-nums">{b.checks}</p>
                  </div>
                  <ShareBar pct={(b.checks / maxBucket) * 100} className="mt-2" />
                </li>
              ))}
            </ul>
          </AdminCard>

          <div className="grid gap-6 lg:grid-cols-2">
            <AdminCard aria-labelledby="tables-by-table">
              <AdminCardHeader icon={TableProperties} titleId="tables-by-table" title="By table" description="Checks, how long they sat and what they spent." />
              <ul className="border-t border-border/70" data-testid="tables-by-table">
                {r.by_table.map((t) => (
                  <li key={t.table_number} className="flex items-baseline justify-between gap-3 border-b border-border/70 px-5 py-3 last:border-b-0 sm:px-6">
                    <div className="min-w-0">
                      <p className="text-sm font-sans font-semibold">Table {t.table_number}</p>
                      <p className="text-xs font-sans tabular-nums text-muted-foreground">{t.checks} {t.checks === 1 ? 'check' : 'checks'} · {minutesText(t.avg_minutes)}</p>
                    </div>
                    <p className="shrink-0 text-right text-sm font-sans font-semibold tabular-nums">{money(t.avg_spend_minor, cur)}<span className="block text-xs font-medium text-muted-foreground">{t.spend_per_guest_minor !== null ? `${money(t.spend_per_guest_minor, cur)} a guest` : 'per check'}</span></p>
                  </li>
                ))}
              </ul>
            </AdminCard>

            <AdminCard aria-labelledby="tables-by-day">
              <AdminCardHeader icon={Clock} titleId="tables-by-day" title="By weekday" description="Compare a Friday with a Friday." />
              <ul className="border-t border-border/70" data-testid="tables-by-weekday">
                {r.by_weekday.map((d) => (
                  <li key={d.weekday} className="flex items-baseline justify-between gap-3 border-b border-border/70 px-5 py-3 last:border-b-0 sm:px-6">
                    <div className="min-w-0">
                      <p className="text-sm font-sans font-semibold">{WEEKDAYS_LONG[d.weekday - 1]}</p>
                      <p className="text-xs font-sans tabular-nums text-muted-foreground">{d.checks} {d.checks === 1 ? 'check' : 'checks'} · {minutesText(d.avg_minutes)}</p>
                    </div>
                    <p className="shrink-0 text-sm font-sans font-semibold tabular-nums">{money(d.avg_spend_minor, cur)}</p>
                  </li>
                ))}
              </ul>
            </AdminCard>
          </div>
        </>
      )}
      <NotFiscal />
    </div>
  );
}
