/**
 * Admin → Reports → Detailed reports (/admin/detailed-reports): when you are busy, what sold, what was voided or
 * discounted and by whom, tips, how long tables sit and what they spend, take-away against table, and the export
 * for your accountant. Seven tabs, each a screen of its own; ?tab=<id> opens one.
 *
 * Not fiscal documents: tirumi's own totals for the owner and the accountant. Everything is read through
 * src/features/reports/api.ts; the database checks that you manage this restaurant every time.
 */
import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import { AdminPageHeader } from '@/components/admin/AdminPage';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { addDays, periodProblem, periodRange, type PeriodId } from './model';
import { PeriodBar } from './parts';
import { isReportTab, REPORT_TABS, TAB_USES_PERIOD, type ReportTab } from './tabs';
import HeatTab from './HeatTab';
import SalesTab from './SalesTab';
import ExceptionsTab from './ExceptionsTab';
import TipsTab from './TipsTab';
import TablesTab from './TablesTab';
import ChannelsTab from './ChannelsTab';
import ExportTab from './ExportTab';

export default function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: ReportTab = isReportTab(raw) ? raw : 'heat';
  const listRef = React.useRef<HTMLDivElement>(null);
  // On a phone the row scrolls: keep the open tab in sight (a link to ?tab=export).
  React.useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[data-state="active"]');
    const list = listRef.current;
    if (el && list && list.scrollWidth > list.clientWidth) list.scrollTo({ left: el.offsetLeft - list.clientWidth / 2 + el.offsetWidth / 2, behavior: 'smooth' });
  }, [tab]);
  const go = (id: ReportTab) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (id === 'heat') next.delete('tab'); else next.set('tab', id);
    return next;
  });

  const [period, setPeriod] = React.useState<PeriodId>('7');
  const [custom, setCustom] = React.useState(() => ({ from: addDays(periodRange('today').to, -13), to: periodRange('today').to }));
  const problem = period === 'custom' ? periodProblem(custom.from, custom.to) : null;
  const range = React.useMemo(() => periodRange(period, undefined, custom), [period, custom]);
  const usesPeriod = TAB_USES_PERIOD(tab);

  return (
    <Tabs value={tab} onValueChange={(v) => go(v as ReportTab)} className="min-w-0">
      <AdminPageHeader
        title="Detailed reports"
        description="When you are busy, what sold, what was voided or discounted, tips, tables and take-away, and the export for your accountant. These are tirumi’s own totals, not fiscal documents."
      >
        <TabsList
          ref={listRef}
          aria-label="Detailed reports"
          className="relative h-auto w-full max-w-full justify-start gap-1 overflow-x-auto rounded-xl p-1 [scrollbar-width:none] sm:w-auto [&::-webkit-scrollbar]:hidden"
        >
          {REPORT_TABS.map((t) => (
            <TabsTrigger key={t.id} value={t.id} className="min-h-[44px] shrink-0 gap-1.5 rounded-lg px-3.5 font-sans sm:min-h-[40px] sm:px-4">{t.label}</TabsTrigger>
          ))}
        </TabsList>
      </AdminPageHeader>

      {usesPeriod && (
        <div className="mb-6 max-w-5xl">
          <PeriodBar period={period} onPeriod={setPeriod} custom={custom} onCustom={setCustom} />
          {!problem && <p data-testid="period-text" className="mt-2 text-xs font-sans text-muted-foreground">{range.from === range.to ? `Trading day ${range.from}` : `Trading days ${range.from} to ${range.to}`}, 05:00 to 05:00.</p>}
        </div>
      )}

      <TabsContent value={tab} className="mt-0 min-w-0 focus-visible:ring-offset-4">
        {usesPeriod && problem ? null : (
          <>
            {tab === 'heat' && <HeatTab />}
            {tab === 'sales' && <SalesTab range={range} />}
            {tab === 'exceptions' && <ExceptionsTab range={range} />}
            {tab === 'tips' && <TipsTab range={range} />}
            {tab === 'tables' && <TablesTab range={range} />}
            {tab === 'channels' && <ChannelsTab range={range} />}
            {tab === 'export' && <ExportTab range={range} />}
          </>
        )}
      </TabsContent>
    </Tabs>
  );
}
