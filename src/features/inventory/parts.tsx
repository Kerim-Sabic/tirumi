/**
 * Small parts the inventory screens share, drawn the way the admin's other forms are (the dish editor, Menu times,
 * the guest list): a field with its label and one line of help, a native select (the phone's own picker), chips,
 * pills, the editor dialog that is the whole screen on a phone with its buttons pinned, and the hook that keeps
 * one idempotency key for one intent.
 */
import * as React from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { shareTone } from './model';

export const INPUT = 'h-11 text-base md:h-10 md:text-sm';
export const SELECT = 'h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-10 md:text-sm';

/** A field's label, its control, and one line of help or of what is wrong. */
export const Field = ({ label, htmlFor, help, error, children, className }: {
  label: React.ReactNode; htmlFor?: string; help?: React.ReactNode; error?: string; children: React.ReactNode; className?: string;
}) => (
  <div className={className}>
    <Label htmlFor={htmlFor} className="text-[13px] font-sans font-medium text-foreground">{label}</Label>
    <div className="mt-1.5">{children}</div>
    {error
      ? <p id={htmlFor ? `${htmlFor}-error` : undefined} role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs font-sans font-medium leading-relaxed text-destructive"><AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />{error}</p>
      : help && <p className="mt-1.5 text-xs font-sans leading-relaxed text-muted-foreground">{help}</p>}
  </div>
);

export const ErrorNote = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <p role="alert" className={cn('flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2.5 text-sm font-sans text-destructive', className)}>
    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
    <span className="min-w-0">{children}</span>
  </p>
);

/** A filter chip with a 44 px target. */
export const Chip = ({ on, onClick, children, className }: { on: boolean; onClick: () => void; children: React.ReactNode; className?: string }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={on}
    className={cn(
      'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border px-3.5 text-[13px] font-sans font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground',
      className,
    )}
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

/** A state in words; the colour only repeats them. */
export const Pill = ({ tone = 'muted', children, className }: { tone?: PillTone; children: React.ReactNode; className?: string }) => (
  <span className={cn('inline-flex shrink-0 items-center rounded-full px-2 py-px text-[11px] font-sans font-semibold leading-[18px]', PILL[tone], className)}>{children}</span>
);

/** A food cost share as a pill: the number, and in words (for a screen reader) where it stands. */
export const SharePill = ({ pct }: { pct: number | null }) => {
  const tone = shareTone(pct);
  if (tone === 'unknown') return <Pill>No cost yet</Pill>;
  const word = tone === 'good' ? 'on target' : tone === 'watch' ? 'watch it' : 'high';
  return <Pill tone={tone === 'good' ? 'good' : tone === 'watch' ? 'low' : 'out'}>{pct}%<span className="sr-only"> of the price, {word}</span></Pill>;
};

/** One fact in a row of them under a page's title. */
export const Fact = ({ children, tone = 'muted' }: { children: React.ReactNode; tone?: 'muted' | 'low' | 'out' | 'ok' }) => (
  <span className={cn('rounded-full px-2.5 py-1 text-xs font-sans font-medium tabular-nums', tone === 'low' ? PILL.low : tone === 'out' ? PILL.out : tone === 'ok' ? PILL.ok : PILL.muted)}>{children}</span>
);

/**
 * The editor dialog: the whole screen on a phone (header, the form scrolling, the buttons pinned above the home
 * indicator), a centred sheet elsewhere. The classes are the dish editor's.
 */
export const FormDialog = ({ open, onOpenChange, title, description, footer, children, wide = false }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  footer: React.ReactNode;
  children: React.ReactNode;
  wide?: boolean;
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent
      className={cn(
        'flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:rounded-2xl max-sm:inset-0 max-sm:left-0 max-sm:top-0 max-sm:h-[100dvh] max-sm:max-h-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0 max-sm:data-[state=open]:slide-in-from-left-0 max-sm:data-[state=open]:slide-in-from-top-0 max-sm:data-[state=open]:zoom-in-100 max-sm:data-[state=closed]:slide-out-to-left-0 max-sm:data-[state=closed]:slide-out-to-top-0 max-sm:data-[state=closed]:zoom-out-100',
        wide ? 'max-w-3xl' : 'max-w-lg',
      )}
    >
      <DialogHeader className="shrink-0 space-y-1 border-b border-border px-5 pb-3 pe-14 pt-[calc(1rem+env(safe-area-inset-top))] text-start sm:pt-5">
        <DialogTitle className="font-serif text-xl">{title}</DialogTitle>
        {/* Always a description, so the dialog is announced with what it is for. */}
        <DialogDescription className="text-xs font-sans text-muted-foreground">{description ?? title}</DialogDescription>
      </DialogHeader>
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      <DialogFooter className="shrink-0 flex-col gap-2 border-t border-border bg-background px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:flex-col sm:space-x-0">
        {footer}
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

/** The label of a button that is working. */
export const Busy = ({ busy, children }: { busy: boolean; children: React.ReactNode }) => (
  <>{busy ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}{children}</>
);

/** The buttons of a form, stacked on a phone, in a row from sm up; the main one last. */
export const FooterButtons = ({ children, error }: { children: React.ReactNode; error?: string | null }) => (
  <>
    {error && <ErrorNote className="w-full">{error}</ErrorNote>}
    <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">{children}</div>
  </>
);

/** A page's loading skeleton rows. */
export const Rows = ({ n = 4, label }: { n?: number; label: string }) => (
  <div className="space-y-3" aria-busy="true" aria-label={label}>
    {Array.from({ length: n }, (_, i) => <div key={i} className="h-[68px] w-full animate-pulse rounded-2xl bg-muted/60 motion-reduce:animate-none" />)}
  </div>
);
