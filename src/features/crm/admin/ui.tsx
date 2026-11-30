/**
 * Small pieces the CRM tabs share: chips, notes, the loading and error cards, a labelled
 * field, and useWrite (one idempotency key per intent, a toast, everything read again).
 * Built from the admin's own parts (AdminCard, Button, Switch) so the tabs look like the rest.
 */
import type { ReactNode } from 'react';
import { AlertTriangle, FlaskConical, RefreshCw, Scale } from 'lucide-react';
import { AdminCard } from '@/components/admin/AdminCard';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import type { ConsentChannel } from '@/contracts/guest';
import { CHANNEL_LABEL, errorText } from './model';

export type PillTone = 'muted' | 'primary' | 'good' | 'warn' | 'bad';

const PILL: Record<PillTone, string> = {
  muted: 'bg-muted text-muted-foreground',
  primary: 'bg-primary/10 text-primary-strong',
  good: 'bg-emerald-600/10 text-emerald-800 dark:text-emerald-400',
  warn: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  bad: 'bg-destructive/10 text-destructive-strong',
};

export const Pill = ({ tone = 'muted', children, className, title }: { tone?: PillTone; children: ReactNode; className?: string; title?: string }) => (
  <span title={title} className={cn('inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-px text-[11px] font-sans font-semibold leading-4', PILL[tone], className)}>
    {children}
  </span>
);

/** One chip per channel the guest has a current answer on: ticked in green, not ticked struck through. */
export const ConsentChips = ({ consents, channels }: { consents: Partial<Record<ConsentChannel, boolean>>; channels?: readonly ConsentChannel[] }) => {
  const list = (channels ?? (['whatsapp', 'email', 'viber', 'sms'] as ConsentChannel[])).filter((c) => consents[c] !== undefined && consents[c] !== null);
  if (!list.length) return <Pill>No offers consent</Pill>;
  return (
    <>
      {list.map((c) => (
        <Pill key={c} tone={consents[c] ? 'good' : 'muted'} title={consents[c] ? `Agreed to offers on ${CHANNEL_LABEL[c]}` : `No offers on ${CHANNEL_LABEL[c]}`}>
          <span className={cn(!consents[c] && 'line-through decoration-1')}>{CHANNEL_LABEL[c]}</span>
          <span className="sr-only">{consents[c] ? ': agreed to offers' : ': no offers'}</span>
        </Pill>
      ))}
    </>
  );
};

/** For [LAWYER] items of the research: what the app does is a draft until a lawyer confirms it. */
export const DraftBadge = ({ className }: { className?: string }) => (
  <Pill tone="warn" className={className}><Scale className="h-3 w-3" aria-hidden />Draft — pending lawyer review</Pill>
);

export const LawyerNote = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn('rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-3.5 py-3 text-[13px] font-sans leading-relaxed text-foreground', className)}>
    <DraftBadge className="mb-1.5" />
    <div>{children}</div>
  </div>
);

export const SandboxNote = ({ className, children }: { className?: string; children?: ReactNode }) => (
  <p className={cn('flex items-start gap-2 rounded-xl bg-muted/70 px-3.5 py-2.5 text-[13px] font-sans leading-relaxed text-muted-foreground', className)}>
    <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
    <span><span className="font-semibold text-foreground">Sandbox: nothing is sent yet.</span> {children ?? 'WhatsApp and e-mail sending is not connected in this version: messages are counted and checked against consent, but no guest receives them.'}</span>
  </p>
);

export const ErrorCard = ({ what, error, onRetry }: { what: string; error: unknown; onRetry?: () => void }) => (
  <AdminCard className="p-4 sm:p-5">
    <div role="alert" className="flex items-start gap-3">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-sans font-medium text-foreground">{what} could not be loaded.</p>
        <p className="mt-0.5 break-words text-[13px] font-sans text-muted-foreground">{errorText(error)}</p>
        {onRetry && (
          <Button variant="outline" className="mt-3 min-h-[44px] gap-1.5 md:min-h-[36px]" onClick={onRetry}>
            <RefreshCw className="h-4 w-4" /> Try again
          </Button>
        )}
      </div>
    </div>
  </AdminCard>
);

export const RowsSkeleton = ({ rows = 4, label }: { rows?: number; label: string }) => (
  <AdminCard className="divide-y divide-border/60 overflow-hidden" aria-busy="true" aria-label={label}>
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
        <div className="flex-1 space-y-2"><Skeleton className="h-4 w-40 max-w-full" /><Skeleton className="h-3 w-56 max-w-full" /></div>
        <Skeleton className="h-5 w-14 rounded-full" />
      </div>
    ))}
  </AdminCard>
);

/** A label, the control, a line of help and the problem, if any. */
export const Field = ({ id, label, help, problem, optional, children, className }: {
  id: string; label: ReactNode; help?: ReactNode; problem?: string | null; optional?: boolean; children: ReactNode; className?: string;
}) => (
  <div className={cn('min-w-0', className)}>
    <Label htmlFor={id} className="text-[13px] font-sans font-medium text-foreground">
      {label}{optional && <span className="font-normal text-muted-foreground"> (optional)</span>}
    </Label>
    <div className="mt-1.5">{children}</div>
    {help && <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground font-sans">{help}</p>}
    {problem && <p className="mt-1 text-xs font-sans text-destructive">{problem}</p>}
  </div>
);

export const INPUT = 'h-11 md:h-10';
export const SELECT = 'h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base text-foreground md:h-10 md:text-sm';

/** A labelled switch on a row of its own (as in the options editor). */
export const SwitchRow = ({ id, title, help, checked, onCheckedChange, disabled }: {
  id: string; title: string; help?: ReactNode; checked: boolean; onCheckedChange: (on: boolean) => void; disabled?: boolean;
}) => (
  <div className="flex min-h-[44px] items-center gap-3 py-1.5">
    <div className="min-w-0 flex-1">
      <Label htmlFor={id} className="text-[13px] font-sans font-medium text-foreground">{title}</Label>
      {help && <p className="text-xs leading-relaxed text-muted-foreground font-sans">{help}</p>}
    </div>
    <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
  </div>
);

/** A dialog that is the whole screen on a phone and a centred sheet above it (as the options editor). */
export const FULL_DIALOG = 'flex max-h-[92dvh] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:rounded-2xl max-sm:inset-0 max-sm:left-0 max-sm:top-0 max-sm:h-[100dvh] max-sm:max-h-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0 max-sm:data-[state=open]:slide-in-from-left-0 max-sm:data-[state=open]:slide-in-from-top-0 max-sm:data-[state=open]:zoom-in-100 max-sm:data-[state=closed]:slide-out-to-left-0 max-sm:data-[state=closed]:slide-out-to-top-0 max-sm:data-[state=closed]:zoom-out-100';
export const FULL_DIALOG_HEADER = 'shrink-0 space-y-1 border-b border-border px-5 pb-3 pe-14 pt-[calc(1rem+env(safe-area-inset-top))] text-start sm:pt-5';
export const FULL_DIALOG_FOOTER = 'shrink-0 flex-col gap-2 border-t border-border bg-background px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:flex-col';
