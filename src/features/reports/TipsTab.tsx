/**
 * Tips recorded at the till: by method, by waiter and by day. In Bosnia and Herzegovina a tip on a card payment is
 * refused by the server, so what is recorded there is cash.
 */
import { Coins, Users } from 'lucide-react';
import { AdminCard, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import { useTips } from './api';
import { dayText, errorText, methodLabel, money, pct, whole } from './model';
import { ErrorNote, NotFiscal, Rows, ShareBar, Tile, Tiles } from './parts';

export default function TipsTab({ range }: { range: { from: string; to: string } }) {
  const report = useTips(range.from, range.to);
  const r = report.data;
  if (report.isError) return <ErrorNote>Could not load the tips: {errorText(report.error)}</ErrorNote>;
  if (report.isLoading || !r) return <Rows n={3} label="Loading the tips" />;
  const cur = r.currency;
  const maxDay = Math.max(...r.by_day.map((d) => d.tips_minor), 1);

  return (
    <div className="max-w-5xl space-y-6">
      <p data-testid="tips-rule" className="max-w-3xl rounded-xl border border-border/80 bg-muted/40 px-4 py-3 text-[13px] font-sans leading-relaxed text-muted-foreground">
        {r.card_tips_allowed
          ? 'Tips recorded at the till, by how the guest paid.'
          : 'Tips are recorded as cash. Card tips are not taken in Bosnia and Herzegovina, and the till refuses them.'}
      </p>

      <Tiles label="Tips at a glance">
        <Tile testId="tips-total" label="Tips recorded" value={money(r.totals.tips_minor, cur)} hint={`on ${whole(r.totals.payments)} of ${whole(r.totals.payments_in_period)} payments`} />
        <Tile testId="tips-cash" label="Cash tips" value={money(r.totals.cash_minor, cur)} hint="Money handed over at the table" />
        <Tile testId="tips-avg" label="Average tip" value={pct(r.totals.avg_tip_pct)} hint="Of the bill without the tip" />
      </Tiles>

      {r.totals.payments === 0 ? (
        <AdminCard><EmptyState icon={Coins} title="No tips recorded in this period." hint="When staff enter a tip with a payment at the till, it shows here by waiter and by day." className="py-12" /></AdminCard>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <AdminCard aria-labelledby="tips-waiters">
            <AdminCardHeader icon={Users} titleId="tips-waiters" title="By waiter" description="The tip is credited to the waiter who took the payment." />
            <ul className="border-t border-border/70" data-testid="tips-waiters">
              {r.by_waiter.map((w) => (
                <li key={w.waiter} className="flex items-baseline justify-between gap-3 border-b border-border/70 px-5 py-3 last:border-b-0 sm:px-6">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-sans font-semibold">{w.waiter}</p>
                    <p className="text-xs font-sans tabular-nums text-muted-foreground">{w.payments} {w.payments === 1 ? 'tip' : 'tips'} · {money(w.avg_tip_minor, cur)} on average</p>
                  </div>
                  <p className="shrink-0 text-sm font-sans font-semibold tabular-nums">{money(w.tips_minor, cur)}</p>
                </li>
              ))}
            </ul>
          </AdminCard>

          <AdminCard aria-labelledby="tips-days">
            <AdminCardHeader icon={Coins} titleId="tips-days" title="By day" description="Trading days, 05:00 to 05:00." />
            <ul className="border-t border-border/70" data-testid="tips-days">
              {r.by_day.map((d) => (
                <li key={d.day} className="border-b border-border/70 px-5 py-3 last:border-b-0 sm:px-6">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm font-sans font-medium">{dayText(d.day)}</p>
                    <p className="text-sm font-sans font-semibold tabular-nums">{money(d.tips_minor, cur)}</p>
                  </div>
                  <ShareBar pct={(d.tips_minor / maxDay) * 100} className="mt-2" />
                </li>
              ))}
              {r.by_method.length > 0 && (
                <li className="bg-muted/40 px-5 py-3 text-xs font-sans text-muted-foreground sm:px-6">
                  {r.by_method.map((m) => `${methodLabel(m.method)} ${money(m.tips_minor, cur)}`).join(' · ')}
                </li>
              )}
            </ul>
          </AdminCard>
        </div>
      )}
      <NotFiscal />
    </div>
  );
}
