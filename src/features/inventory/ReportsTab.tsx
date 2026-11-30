/**
 * Admin → Inventory → Reports: food cost % per dish and per category, what each ingredient did over a period
 * (received, used by sales, written off, found by counts), and the CSV files for your accountant.
 *
 * Stock records for your own control; your accountant keeps the books.
 */
import * as React from 'react';
import { BarChart3, Download, FileSpreadsheet, Layers } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AdminCard, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import { downloadCsv, exportCsv, useConsumption, useFoodCost } from './api';
import { errorText, periodRange, shareTone, type FoodCostDish, type PeriodId } from './model';
import { Chip, ErrorNote, Fact, Pill, Rows } from './parts';
import { formatQuantity, money, UNIT_LABEL } from './units';
import { cn } from '@/lib/utils';

const PERIODS: { id: PeriodId; label: string }[] = [
  { id: 'today', label: 'Today' }, { id: '7', label: 'Last 7 days' }, { id: '30', label: 'Last 30 days' }, { id: 'month', label: 'This month' },
];

export default function ReportsTab() {
  return (
    <div className="max-w-5xl space-y-8">
      <FoodCost />
      <Consumption />
      <Exports />
      <p className="max-w-3xl text-xs font-sans leading-relaxed text-muted-foreground">Stock records for your own control; your accountant keeps the books. Nothing here is an accounting or a fiscal document.</p>
    </div>
  );
}

const TONE = { unknown: 'muted', good: 'ok', watch: 'low', high: 'out' } as const;

function SharePill({ pct }: { pct: number | null }) {
  const tone = shareTone(pct);
  return tone === 'unknown' ? <Pill>No cost yet</Pill> : <Pill tone={TONE[tone]}>{pct}%</Pill>;
}

function FoodCost() {
  const [days, setDays] = React.useState(28);
  const [byShare, setByShare] = React.useState(false);
  const report = useFoodCost(days);
  const r = report.data;
  const dishes = React.useMemo(() => {
    const list = r?.dishes ?? [];
    return byShare ? [...list].filter((d) => d.cost_pct !== null).sort((a, b) => (b.cost_pct ?? 0) - (a.cost_pct ?? 0)) : list;
  }, [r, byShare]);

  return (
    <section aria-labelledby="rep-food-cost">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="rep-food-cost" className="font-serif text-xl font-semibold">Food cost</h2>
          <p className="text-[13px] font-sans text-muted-foreground">What a dish costs you as a share of its price without VAT, over what was sold.</p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Period of the food cost">
          {[7, 28, 90].map((d) => <Chip key={d} on={days === d} onClick={() => setDays(d)}>{d} days</Chip>)}
        </div>
      </div>
      {report.isError ? <ErrorNote>Could not load the food cost: {errorText(report.error)}</ErrorNote> : report.isLoading || !r ? <Rows label="Loading the food cost" n={3} /> : (
        <>
          <div className="mb-3 flex flex-wrap gap-2" aria-label="Food cost at a glance">
            <Fact tone={r.total.cost_pct !== null ? (shareTone(r.total.cost_pct) === 'good' ? 'ok' : shareTone(r.total.cost_pct) === 'watch' ? 'low' : 'out') : 'muted'}>
              {r.total.cost_pct !== null ? `${r.total.cost_pct}% of sales` : 'No share yet'}
            </Fact>
            <Fact>{r.coverage.with_cost} of {r.coverage.dishes} dishes have a cost</Fact>
            <Fact tone={r.coverage.with_recipe ? 'ok' : 'muted'}>{r.coverage.with_recipe} from a recipe</Fact>
          </div>

          <AdminCard className="mb-4" aria-labelledby="rep-categories">
            <AdminCardHeader icon={Layers} titleId="rep-categories" title="By category" description="Cost over sales without VAT, for the dishes that have a cost." />
            <ul className="border-t border-border/70" data-testid="food-cost-categories">
              {r.categories.map((c) => (
                <li key={c.category} className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-3 last:border-b-0 sm:px-6">
                  <div className="min-w-0">
                    <p className="text-sm font-sans font-semibold">{c.category}</p>
                    <p className="text-xs font-sans text-muted-foreground">{c.with_cost} of {c.dishes} dishes costed · {c.units} sold · sales {money(c.net_sales_minor)}</p>
                  </div>
                  <SharePill pct={c.cost_pct} />
                </li>
              ))}
            </ul>
          </AdminCard>

          <AdminCard aria-labelledby="rep-dishes">
            <AdminCardHeader icon={BarChart3} titleId="rep-dishes" title="By dish"
              action={<Chip on={byShare} onClick={() => setByShare(!byShare)}>Highest share first</Chip>} />
            {dishes.length === 0 ? <EmptyState icon={BarChart3} title="No dish has a cost yet." hint="Write a recipe for a dish, or type its food cost in the dish editor." className="pb-8" /> : (
              <ul className="border-t border-border/70" data-testid="food-cost-dishes">
                {dishes.map((d) => <DishLine key={d.menu_item_id} d={d} />)}
              </ul>
            )}
          </AdminCard>
        </>
      )}
    </section>
  );
}

function DishLine({ d }: { d: FoodCostDish }) {
  return (
    <li data-food-cost-row={d.name} className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-3 last:border-b-0 sm:px-6">
      <div className="min-w-0">
        <p className="text-sm font-sans font-semibold">{d.name}</p>
        <p className="text-xs font-sans tabular-nums text-muted-foreground">
          {d.food_cost !== null
            ? `Costs ${money(Math.round(d.food_cost * 100))} · sells for ${money(Math.round(d.net_price * 100))} without VAT · you keep ${money(Math.round((d.margin ?? 0) * 100))}`
            : `Sells for ${money(Math.round(d.net_price * 100))} without VAT`}
          {d.food_cost !== null ? (d.food_cost_source === 'recipe' ? ' · from the recipe' : ' · typed by hand') : ''}
          {d.units > 0 ? ` · ${d.units} sold` : ''}
        </p>
      </div>
      <SharePill pct={d.cost_pct} />
    </li>
  );
}

function Consumption() {
  const [period, setPeriod] = React.useState<PeriodId>('30');
  const range = React.useMemo(() => periodRange(period), [period]);
  const report = useConsumption(range.from, range.to);
  const rows = report.data?.ingredients ?? [];
  return (
    <section aria-labelledby="rep-use">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="rep-use" className="font-serif text-xl font-semibold">Used by ingredient</h2>
          <p className="text-[13px] font-sans text-muted-foreground">What came in, what the recipes say sales used, what was written off, and what counts found.</p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Period of the usage">
          {PERIODS.map((p) => <Chip key={p.id} on={period === p.id} onClick={() => setPeriod(p.id)}>{p.label}</Chip>)}
        </div>
      </div>
      {report.isError ? <ErrorNote>Could not load the usage: {errorText(report.error)}</ErrorNote> : report.isLoading ? <Rows n={3} label="Loading the usage" /> : rows.length === 0 ? (
        <AdminCard><EmptyState icon={BarChart3} title="Nothing moved in this period." hint="Deliveries, sales of dishes with a recipe, write-offs and counts all show here." className="py-10" /></AdminCard>
      ) : (
        <AdminCard>
          <ul data-testid="consumption-list">
            {rows.map((c) => {
              const u = UNIT_LABEL[c.unit];
              return (
                <li key={c.ingredient_id} data-consumption-row={c.name} className="border-b border-border/70 px-5 py-3.5 last:border-b-0 sm:px-6">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 text-[15px] font-sans font-semibold">{c.name}</p>
                    <p className="shrink-0 text-sm font-sans font-semibold tabular-nums">Used {formatQuantity(c.actual_use)} {u}<span className="ms-2 text-xs font-medium text-muted-foreground">{money(c.actual_use_minor)}</span></p>
                  </div>
                  <dl className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs font-sans tabular-nums text-muted-foreground sm:grid-cols-4">
                    <div><dt className="inline">Came in </dt><dd className="inline font-medium text-foreground">{formatQuantity(c.received)} {u}</dd></div>
                    <div><dt className="inline">Sales used </dt><dd className="inline font-medium text-foreground">{formatQuantity(c.used_by_sales)} {u}</dd></div>
                    <div><dt className="inline">Written off </dt><dd className="inline font-medium text-foreground">{formatQuantity(c.written_off)} {u}</dd></div>
                    <div><dt className="inline">Counts found </dt><dd className={cn('inline font-medium', c.count_difference < 0 ? 'text-destructive-strong' : c.count_difference > 0 ? 'text-primary-strong' : 'text-foreground')}>{c.count_difference > 0 ? '+' : ''}{formatQuantity(c.count_difference)} {u}</dd></div>
                  </dl>
                </li>
              );
            })}
          </ul>
        </AdminCard>
      )}
    </section>
  );
}

function Exports() {
  const [period, setPeriod] = React.useState<PeriodId>('month');
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const range = React.useMemo(() => periodRange(period), [period]);

  const get = async (kind: 'goods_in' | 'stock_list' | 'write_offs', name: string) => {
    setBusy(kind);
    setError(null);
    try {
      const text = await exportCsv(kind, kind === 'stock_list' ? null : range.from, kind === 'stock_list' ? null : range.to);
      downloadCsv(kind === 'stock_list' ? `tirumi-${name}-${range.to}.csv` : `tirumi-${name}-${range.from}-${range.to}.csv`, text);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="rep-export">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="rep-export" className="font-serif text-xl font-semibold">For your accountant</h2>
          <p className="text-[13px] font-sans text-muted-foreground">CSV files for a spreadsheet: semicolons, decimal commas, one row each. Count differences download from the count itself.</p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Period of the files">
          {PERIODS.filter((p) => p.id !== 'today').map((p) => <Chip key={p.id} on={period === p.id} onClick={() => setPeriod(p.id)}>{p.label}</Chip>)}
        </div>
      </div>
      <AdminCard>
        <ul className="divide-y divide-border/70">
          {([
            ['goods_in', 'goods-in', 'Goods in', 'Every delivery posted in the period, line by line, with prices, VAT and totals. Reversals are negative.'],
            ['stock_list', 'stock-list', 'Stock list', 'What is on hand now and what it is worth. The period does not matter.'],
            ['write_offs', 'write-offs', 'Write-offs', 'Everything written off in the period, with the reason and who had it.'],
          ] as const).map(([kind, name, title, text]) => (
            <li key={kind} className="flex flex-wrap items-center gap-3 px-5 py-4 sm:px-6">
              <div className="min-w-0 flex-1 basis-56">
                <p className="flex items-center gap-2 text-[15px] font-sans font-semibold"><FileSpreadsheet className="h-4 w-4 text-muted-foreground" aria-hidden />{title}</p>
                <p className="mt-0.5 text-xs font-sans leading-relaxed text-muted-foreground">{text}</p>
              </div>
              <Button variant="outline" className="min-h-[44px] gap-1.5" disabled={busy !== null} onClick={() => { void get(kind, name); }} aria-label={`Download ${title} as CSV`}>
                <Download className="h-4 w-4" aria-hidden />{busy === kind ? 'Preparing…' : 'Download CSV'}
              </Button>
            </li>
          ))}
        </ul>
        {error && <div className="px-5 pb-4 sm:px-6"><ErrorNote>Could not make the file: {error}</ErrorNote></div>}
      </AdminCard>
    </section>
  );
}
