/**
 * Small parts the report screens share, drawn like the rest of the admin: filter chips with a 44 px target, state
 * pills, the loading rows, the error line, a figure tile, a bar that shows a share, and the period bar.
 */
import * as React from 'react';
import { AlertCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { PERIODS, periodProblem, type PeriodId } from './model';

export const Chip = ({ on, onClick, children, className, ...rest }: { on: boolean; onClick: () => void; children: React.ReactNode; className?: string } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'children' | 'className'>) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={on}
    className={cn(
      'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border px-3.5 text-[13px] font-sans font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground',
      className,
    )}
    {...rest}
  >
    {children}
  </button>
);

type PillTone = 'ok' | 'good' | 'low' | 'out' | 'muted' | 'info';
const PILL: Record<PillTone, string> = {
  ok: 'bg-primary/10 text-primary-strong',
  good: 'bg-emerald-600/10 text-emerald-700 dark:text-emerald-400',
  low: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  out: 'bg-destructive/10 text-destructive-strong',
  muted: 'bg-muted text-muted-foreground',
  info: 'bg-accent/15 text-foreground',
};
export const Pill = ({ tone = 'muted', children, className }: { tone?: PillTone; children: React.ReactNode; className?: string }) => (
  <span className={cn('inline-flex shrink-0 items-center rounded-full px-2 py-px text-[11px] font-sans font-semibold leading-[18px]', PILL[tone], className)}>{children}</span>
);

export const ErrorNote = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <p role="alert" className={cn('flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2.5 text-sm font-sans text-destructive', className)}>
    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
    <span className="min-w-0">{children}</span>
  </p>
);

/** A page's loading skeleton rows. */
export const Rows = ({ n = 4, label }: { n?: number; label: string }) => (
  <div className="space-y-3" aria-busy="true" aria-label={label}>
    {Array.from({ length: n }, (_, i) => <div key={i} className="h-[68px] w-full animate-pulse rounded-2xl bg-muted/60 motion-reduce:animate-none" />)}
  </div>
);

/** A row of figure tiles: two across on a phone, as many as fit from sm up. */
export const Tiles = ({ children, className, label }: { children: React.ReactNode; className?: string; label: string }) => (
  <div role="group" aria-label={label} className={cn('grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] [&>*:last-child:nth-child(odd)]:col-span-2 sm:[&>*:last-child:nth-child(odd)]:col-span-1', className)}>{children}</div>
);

/** One figure: a small label, the number, a line that explains it. */
export const Tile = ({ label, value, hint, testId, tone }: { label: React.ReactNode; value: React.ReactNode; hint?: React.ReactNode; testId?: string; tone?: 'warn' }) => (
  <div data-testid={testId} className="flex min-w-0 flex-col rounded-2xl border border-border/80 bg-card p-4 shadow-lux">
    <p className="text-[13px] font-sans font-medium leading-snug text-muted-foreground">{label}</p>
    <p className={cn('mt-2 font-sans text-[22px] font-semibold leading-none tracking-tight tabular-nums sm:text-[26px]', tone === 'warn' ? 'text-destructive-strong' : 'text-foreground')}>{value}</p>
    {hint && <p className="mt-2 text-xs font-sans leading-snug text-muted-foreground">{hint}</p>}
  </div>
);

/** The filter chips of a card, in a row of their own under its header so the title keeps the width. */
export const ChipRow = ({ children, label, className }: { children: React.ReactNode; label: string; className?: string }) => (
  <div role="group" aria-label={label} className={cn('flex flex-wrap gap-1.5 px-5 pb-4 sm:px-6', className)}>{children}</div>
);

/** A bar that shows a share of the biggest, with a number beside it. */
export const ShareBar = ({ pct, className, tone = 'primary' }: { pct: number; className?: string; tone?: 'primary' | 'accent' }) => (
  <span className={cn('block h-1.5 w-full overflow-hidden rounded-full bg-muted', className)} aria-hidden>
    <span className={cn('block h-full rounded-full', tone === 'primary' ? 'bg-primary' : 'bg-accent')} style={{ width: `${Math.min(Math.max(pct, 0), 100)}%` }} />
  </span>
);

/** The words under a report that say what it is not. */
export const NotFiscal = ({ className }: { className?: string }) => (
  <p data-testid="not-fiscal" className={cn('max-w-3xl text-xs font-sans leading-relaxed text-muted-foreground', className)}>
    Not a fiscal document. These are tirumi’s own totals for your control and your accountant; the fiscal daily report comes only from your fiscal device.
  </p>
);

/** The period every tab but the busy hours reads: quick chips and, for "Pick dates", two date fields. */
export function PeriodBar({ period, onPeriod, custom, onCustom, className }: {
  period: PeriodId;
  onPeriod: (p: PeriodId) => void;
  custom: { from: string; to: string };
  onCustom: (c: { from: string; to: string }) => void;
  className?: string;
}) {
  const problem = period === 'custom' ? periodProblem(custom.from, custom.to) : null;
  return (
    <div className={cn('space-y-3', className)} data-testid="period-bar">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Period">
        {PERIODS.map((p) => <Chip key={p.id} on={period === p.id} onClick={() => onPeriod(p.id)}>{p.label}</Chip>)}
      </div>
      {period === 'custom' && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-[13px] font-sans font-medium">
            From
            <Input type="date" value={custom.from} onChange={(e) => onCustom({ ...custom, from: e.target.value })} className="mt-1.5 h-11 w-44 text-base md:h-10 md:text-sm" />
          </label>
          <label className="text-[13px] font-sans font-medium">
            To
            <Input type="date" value={custom.to} onChange={(e) => onCustom({ ...custom, to: e.target.value })} className="mt-1.5 h-11 w-44 text-base md:h-10 md:text-sm" />
          </label>
          {problem && <p role="alert" className="pb-3 text-xs font-sans font-medium text-destructive">{problem}</p>}
        </div>
      )}
    </div>
  );
}
