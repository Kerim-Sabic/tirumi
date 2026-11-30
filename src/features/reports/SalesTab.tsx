/**
 * Sales by dish, category and station for the chosen period, with what each price was made of: the dish at its
 * menu price, what a price for the day or a sale took off, what the options added, and the discounts on checks.
 */
import * as React from 'react';
import { BarChart3, Layers, UtensilsCrossed } from 'lucide-react';
import { AdminCard, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import { useSales } from './api';
import { errorText, groupSales, money, signedMoney, whole, type SalesView } from './model';
import { Chip, ChipRow, ErrorNote, NotFiscal, Pill, Rows, ShareBar, Tile, Tiles } from './parts';

const VIEWS: { id: SalesView; label: string }[] = [{ id: 'dish', label: 'Dishes' }, { id: 'category', label: 'Categories' }, { id: 'station', label: 'Stations' }];
const TOP = 15;

export default function SalesTab({ range }: { range: { from: string; to: string } }) {
  const [view, setView] = React.useState<SalesView>('dish');
  const [all, setAll] = React.useState(false);
  const sales = useSales(range.from, range.to);
  const s = sales.data;
  const rows = React.useMemo(() => (s ? groupSales(s.items, view) : []), [s, view]);
  const shown = all ? rows : rows.slice(0, TOP);
  const cur = s?.currency ?? 'BAM';
  const t = s?.totals;

  if (sales.isError) return <ErrorNote>Could not load the sales: {errorText(sales.error)}</ErrorNote>;
  if (sales.isLoading || !s || !t) return <Rows n={4} label="Loading the sales" />;

  return (
    <div className="max-w-5xl space-y-6">
      <Tiles label="Sales at a glance">
        <Tile testId="sales-net" label="Net sales" value={money(t.net_after_discounts_minor, cur)} hint="Items charged, less discounts on checks" />
        <Tile testId="sales-qty" label="Items sold" value={whole(t.quantity)} hint={`in ${whole(t.orders)} orders`} />
        <Tile testId="sales-discounts" label="Discounts" value={money(t.discounts_minor, cur)} hint="On checks, with a reason" />
        <Tile testId="sales-voided" label="Voided items" value={whole(t.voided_quantity)} hint="Not counted as sold" />
      </Tiles>

      {rows.length === 0 ? (
        <AdminCard><EmptyState icon={BarChart3} title="Nothing was sold in this period." hint="Pick another period, or come back once orders have been sold." className="py-12" /></AdminCard>
      ) : (
        <AdminCard aria-labelledby="sales-title">
          <AdminCardHeader
            icon={UtensilsCrossed}
            titleId="sales-title"
            title={view === 'dish' ? 'By dish' : view === 'category' ? 'By category' : 'By station'}
            description="Biggest sales first. The bar is the share of net sales."
            className="pb-3"
          />
          <ChipRow label="Group by">{VIEWS.map((v) => <Chip key={v.id} on={view === v.id} onClick={() => { setView(v.id); setAll(false); }}>{v.label}</Chip>)}</ChipRow>
          <ul className="border-t border-border/70" data-testid="sales-rows">
            {shown.map((r) => (
              <li key={r.key} data-sales-row={r.name} className="border-b border-border/70 px-5 py-3 last:border-b-0 sm:px-6">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 truncate text-sm font-sans font-semibold">{r.name}</p>
                  <p className="shrink-0 text-sm font-sans font-semibold tabular-nums">{money(r.net_minor, cur)}</p>
                </div>
                <div className="mt-1 flex items-center justify-between gap-3 text-xs font-sans text-muted-foreground">
                  <p className="min-w-0 truncate tabular-nums">
                    {r.quantity} sold{r.sub ? ` · ${r.sub}` : ''}
                    {r.options_minor !== 0 ? ` · options ${signedMoney(r.options_minor, cur)}` : ''}
                  </p>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {r.day_price_qty > 0 && <Pill tone="info">Day price × {r.day_price_qty}</Pill>}
                    {r.price_rule_minor > 0 && r.day_price_qty === 0 && <Pill tone="low">Sale {signedMoney(-r.price_rule_minor, cur)}</Pill>}
                    <span className="tabular-nums">{r.share_pct}%</span>
                  </span>
                </div>
                <ShareBar pct={r.share_pct} className="mt-2" />
              </li>
            ))}
          </ul>
          {rows.length > TOP && (
            <div className="border-t border-border/70 px-5 py-3 sm:px-6">
              <button type="button" onClick={() => setAll(!all)} className="min-h-[44px] text-sm font-sans font-medium text-primary-strong underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {all ? `Show the top ${TOP}` : `Show all ${rows.length}`}
              </button>
            </div>
          )}
        </AdminCard>
      )}

      {rows.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          <AdminCard aria-labelledby="price-title">
            <AdminCardHeader icon={Layers} titleId="price-title" title="How the prices add up" description="From the menu price to what was charged." />
            <dl className="border-t border-border/70 text-sm font-sans" data-testid="sales-price-build">
              <Line label="Dishes at their menu price" value={money(t.gross_minor, cur)} />
              <Line label="Price for the day or a sale" value={signedMoney(-t.price_rule_minor, cur)} />
              <Line label="Options and extras" value={signedMoney(t.options_minor, cur)} />
              <Line label="Charged for the items" value={money(t.net_minor, cur)} strong />
              <Line label="Discounts on checks" value={signedMoney(-t.discounts_minor, cur)} />
              <Line label="Net sales" value={money(t.net_after_discounts_minor, cur)} strong />
            </dl>
          </AdminCard>

          <AdminCard aria-labelledby="options-title">
            <AdminCardHeader icon={BarChart3} titleId="options-title" title="Options sold" description="Sizes, extras and choices guests added to a dish." />
            {s.options.length === 0 ? <p className="border-t border-border/70 px-5 py-6 text-sm font-sans text-muted-foreground sm:px-6">No options were chosen in this period.</p> : (
              <ul className="border-t border-border/70" data-testid="sales-options">
                {s.options.slice(0, 10).map((o) => (
                  <li key={`${o.group ?? ''}|${o.name}`} className="flex items-baseline justify-between gap-3 border-b border-border/70 px-5 py-2.5 last:border-b-0 sm:px-6">
                    <p className="min-w-0 truncate text-sm font-sans"><span className="font-semibold">{o.name}</span>{o.group ? <span className="text-muted-foreground"> · {o.group}</span> : null}</p>
                    <p className="shrink-0 text-xs font-sans tabular-nums text-muted-foreground">{o.quantity} × {o.revenue_minor !== 0 ? money(o.revenue_minor, cur) : 'free'}</p>
                  </li>
                ))}
              </ul>
            )}
          </AdminCard>
        </div>
      )}
      <NotFiscal />
    </div>
  );
}

const Line = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div className={strong ? 'flex items-baseline justify-between gap-3 border-b border-border/70 bg-muted/40 px-5 py-2.5 font-semibold last:border-b-0 sm:px-6' : 'flex items-baseline justify-between gap-3 border-b border-border/70 px-5 py-2.5 last:border-b-0 sm:px-6'}>
    <dt className={strong ? '' : 'text-muted-foreground'}>{label}</dt>
    <dd className="tabular-nums">{value}</dd>
  </div>
);
