/**
 * The card on the admin home for a restaurant that is not live yet: how far along it is, and one button to
 * the next step. Gone once the restaurant is live (the page stays in Admin → Setup).
 */
import * as React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Rocket } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AdminCard } from '@/components/admin/AdminCard';
import { cn } from '@/lib/utils';
import type { SlotProps } from '@/components/slots';
import { useOnboarding } from './api';
import { buildChecklist } from './checklist';

export default function SetupCard(_props: SlotProps['admin.dashboard.cards']) {
  const query = useOnboarding();
  const data = query.data;
  const list = React.useMemo(() => (data ? buildChecklist(data) : null), [data]);
  if (!data || !list || data.venue.is_live) return null;
  const next = list.next;
  const pct = Math.round((list.done / Math.max(1, list.total)) * 100);

  return (
    <AdminCard className="mb-6 overflow-hidden border-primary/30" data-testid="setup-card">
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex min-w-0 items-start gap-3.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary" aria-hidden><Rocket className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h2 className="font-serif text-lg font-semibold leading-snug">Get ready to open</h2>
            <p className="mt-0.5 text-[13.5px] font-sans leading-snug text-muted-foreground" data-testid="setup-card-next">
              {next ? <>Next: <strong className="font-semibold text-foreground">{next.title}</strong>. {next.summary}.</> : 'Everything is ready.'}
            </p>
            <div className="mt-3 flex items-center gap-3">
              <div className="h-2 w-full max-w-[16rem] overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={list.total} aria-valuenow={list.done} aria-label="Setup progress">
                <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
              </div>
              <span className="text-[12.5px] font-sans font-semibold tabular-nums" data-testid="setup-card-count">{list.done} of {list.total}</span>
            </div>
            <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Steps">
              {list.steps.filter((s) => s.status !== 'optional' || s.id === 'features').slice(0, 9).map((s) => (
                <li key={s.id} className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] font-sans', s.status === 'done' ? 'border-emerald-600/30 bg-emerald-600/10 text-foreground' : 'border-border text-muted-foreground')}>
                  {s.status === 'done' && <Check className="h-3 w-3 text-emerald-700 dark:text-emerald-400" aria-hidden />}{s.title}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <Button asChild className="min-h-[48px] w-full shrink-0 gap-2 rounded-xl px-5 font-sans sm:w-auto" data-testid="setup-card-continue">
          <Link to="/admin/get-ready">{next ? 'Continue' : 'Open the checklist'} <ArrowRight className="h-4 w-4" aria-hidden /></Link>
        </Button>
      </div>
    </AdminCard>
  );
}
