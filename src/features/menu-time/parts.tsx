/**
 * Small parts the three D screens share, drawn the way the dish editor
 * (src/components/admin/MenuItemDialog.tsx) draws them: a field with its
 * label and one line of help, the three-language rows, chips, the
 * full-screen-on-a-phone dialog with Save pinned, and the dish picker.
 */
import * as React from 'react';
import { AlertCircle, Search, X } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { moneyKM } from '@/components/admin/admin-format';
import { cn } from '@/lib/utils';
import { groupDishes, namesList, type PickerDish, type StockTone } from './admin-model';

/** A field's label, its control, and one line of help or of what is wrong. */
export const Field = ({ label, htmlFor, help, error, errorId, children, className }: {
  label: React.ReactNode; htmlFor?: string; help?: React.ReactNode; error?: string; errorId?: string; children: React.ReactNode; className?: string;
}) => (
  <div className={className}>
    <Label htmlFor={htmlFor} className="text-[13px] font-sans font-medium text-foreground">{label}</Label>
    <div className="mt-1.5">{children}</div>
    {error
      ? <p id={errorId} className="mt-1.5 flex items-start gap-1.5 text-xs font-sans font-medium leading-relaxed text-destructive"><AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />{error}</p>
      : help && <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground font-sans">{help}</p>}
  </div>
);

/** A group of a form, with a serif title and a hint, as in the dish editor. */
export const FormGroup = ({ id, title, hint, children }: { id: string; title: string; hint?: React.ReactNode; children: React.ReactNode }) => (
  <section aria-labelledby={`${id}-title`} className="space-y-4">
    <div>
      <h3 id={`${id}-title`} className="font-serif text-base font-semibold text-foreground">{title}</h3>
      {hint && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground font-sans">{hint}</p>}
    </div>
    {children}
  </section>
);

/** The three languages of one text, each marked, Arabic right to left. */
export const LANGS = [
  { key: 'en', tag: 'EN', name: 'English' },
  { key: 'bs', tag: 'BS', name: 'Bosnian' },
  { key: 'ar', tag: 'AR', name: 'Arabic' },
] as const;
export type LangKey = typeof LANGS[number]['key'];

export const LangTag = ({ tag }: { tag: string }) => (
  <span aria-hidden className="grid h-11 w-10 shrink-0 place-items-center rounded-md bg-muted text-[11px] font-sans font-semibold tracking-wide text-muted-foreground md:h-10">
    {tag}
  </span>
);

/** One text in English, Bosnian and Arabic, as the dish editor asks for a name. */
export const ThreeLanguages = ({ legend, idPrefix, values, onChange, placeholders, errors, maxLength, multiline = false }: {
  legend: string;
  idPrefix: string;
  values: Record<LangKey, string>;
  onChange: (lang: LangKey, value: string) => void;
  placeholders: Record<LangKey, string>;
  errors?: Partial<Record<LangKey, string>>;
  maxLength?: number;
  /** A longer text (a note of up to a few hundred characters) in a box that wraps, as the dish editor's description, not one line that hides it. */
  multiline?: boolean;
}) => (
  <fieldset>
    <legend className="text-[13px] font-sans font-medium text-foreground">{legend}</legend>
    <div className="mt-1.5 space-y-2">
      {LANGS.map((l) => (
        <div key={l.key}>
          <div className={cn('flex gap-2', multiline ? 'items-start' : 'items-center')}>
            <LangTag tag={l.tag} />
            {multiline ? (
              <Textarea
                id={`${idPrefix}-${l.key}`}
                aria-label={`${legend} in ${l.name}`}
                aria-invalid={!!errors?.[l.key]}
                aria-describedby={errors?.[l.key] ? `${idPrefix}-${l.key}-error` : undefined}
                placeholder={placeholders[l.key]}
                value={values[l.key]}
                maxLength={maxLength}
                rows={3}
                onChange={(e) => onChange(l.key, e.target.value)}
                dir={l.key === 'ar' ? 'rtl' : undefined}
                className="min-w-0 flex-1 resize-y"
              />
            ) : (
              <Input
                id={`${idPrefix}-${l.key}`}
                aria-label={`${legend} in ${l.name}`}
                aria-invalid={!!errors?.[l.key]}
                aria-describedby={errors?.[l.key] ? `${idPrefix}-${l.key}-error` : undefined}
                placeholder={placeholders[l.key]}
                value={values[l.key]}
                maxLength={maxLength}
                onChange={(e) => onChange(l.key, e.target.value)}
                dir={l.key === 'ar' ? 'rtl' : undefined}
                className="h-11 text-base md:h-10 md:text-sm"
              />
            )}
          </div>
          {errors?.[l.key] && (
            <p id={`${idPrefix}-${l.key}-error`} className="mt-1 ps-12 text-xs font-sans font-medium text-destructive">{errors[l.key]}</p>
          )}
        </div>
      ))}
    </div>
  </fieldset>
);

export const Chip = ({ on, onClick, children, label, className, id }: {
  on: boolean; onClick: () => void; children: React.ReactNode; label?: string; className?: string; id?: string;
}) => (
  <button
    id={id}
    type="button"
    onClick={onClick}
    aria-pressed={on}
    aria-label={label}
    className={cn(
      'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border px-3.5 text-[13px] font-sans font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground',
      className,
    )}
  >
    {children}
  </button>
);

/** What went wrong on the server, said in the dialog beside Save. */
export const ErrorNote = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <p role="alert" className={cn('flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2.5 text-sm font-sans text-destructive', className)}>
    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
    <span className="min-w-0">{children}</span>
  </p>
);

/**
 * The editor dialog: the whole screen on a phone (header, the form scrolling,
 * the buttons pinned above the home indicator), a centred sheet elsewhere.
 * The classes are the dish editor's.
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
        wide ? 'max-w-2xl' : 'max-w-lg',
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

const TONE: Record<StockTone, string> = {
  ok: 'bg-primary/10 text-primary-strong',
  low: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  out: 'bg-destructive/10 text-destructive-strong',
  off: 'bg-destructive/10 text-destructive-strong',
  uncounted: 'bg-muted text-muted-foreground',
};

/** A dish's state as a pill: the words carry it, the colour only repeats them. */
export const StatePill = ({ tone, children, className }: { tone: StockTone; children: React.ReactNode; className?: string }) => (
  <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-px text-[11px] font-sans font-semibold leading-[18px]', TONE[tone], className)}>
    {(tone === 'out' || tone === 'off' || tone === 'low') && <span className={cn('h-1.5 w-1.5 rounded-full', tone === 'low' ? 'bg-amber-600' : 'bg-destructive')} aria-hidden />}
    {children}
  </span>
);

/**
 * The dishes of the menu, searchable and grouped by category, to tick.
 * Each row is its checkbox's label, 48 px tall, so a thumb can hit it anywhere.
 */
export function DishPicker({ idPrefix, dishes, selected, onToggle, label, note, summary = false }: {
  idPrefix: string;
  dishes: readonly PickerDish[];
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  label: string;
  /** A word after the dish's price (where it is limited, already chosen…). */
  note?: (dish: PickerDish) => React.ReactNode;
  /** Say which dishes are chosen, under the search, so they need not be scrolled for. */
  summary?: boolean;
}) {
  const [query, setQuery] = React.useState('');
  const [onlyChosen, setOnlyChosen] = React.useState(false);
  const groups = React.useMemo(() => groupDishes(dishes, query, onlyChosen ? selected : undefined), [dishes, query, onlyChosen, selected]);
  const count = groups.reduce((n, g) => n + g.dishes.length, 0);
  const chosen = React.useMemo(
    () => (summary ? groupDishes(dishes, '', selected).flatMap((g) => g.dishes.map((d) => d.name)) : []),
    [summary, dishes, selected],
  );

  return (
    <div role="group" aria-label={label}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-52">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            id={`${idPrefix}-search`}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a dish…"
            aria-label="Find a dish"
            className="h-11 ps-9 pe-11 text-base md:h-10 md:text-sm"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Clear the search" className="absolute end-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground md:h-10">
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
        <Chip on={onlyChosen} onClick={() => setOnlyChosen((v) => !v)}>Chosen only ({selected.size})</Chip>
      </div>
      {summary && (
        <p className="mt-2 text-xs font-sans leading-relaxed text-muted-foreground">
          {chosen.length ? <><span className="font-medium text-foreground">Chosen:</span> {namesList(chosen, 4)}</> : 'None chosen yet.'}
        </p>
      )}
      <p className="sr-only" aria-live="polite">{count === 1 ? '1 dish shown' : `${count} dishes shown`}</p>

      {count === 0 ? (
        <p className="mt-3 rounded-lg bg-muted px-3 py-3 text-sm font-sans text-muted-foreground">
          {onlyChosen && selected.size === 0 ? 'No dish is chosen yet.' : query ? `No dish matches “${query.trim()}”.` : 'The menu has no dishes yet.'}
        </p>
      ) : (
        <div className="mt-3 space-y-4">
          {groups.map((g) => (
            <div key={g.category}>
              <p className="mb-1 text-[11px] font-sans font-semibold uppercase tracking-[0.12em] text-muted-foreground">{g.category}</p>
              <ul className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/80 bg-card">
                {g.dishes.map((d) => {
                  const id = `${idPrefix}-dish-${d.id}`;
                  const on = selected.has(d.id);
                  return (
                    <li key={d.id}>
                      <label htmlFor={id} className={cn('flex min-h-[48px] cursor-pointer items-center gap-3 px-3 py-2 transition-colors hover:bg-muted/50', on && 'bg-primary/[0.04]')}>
                        <Checkbox id={id} checked={on} onCheckedChange={() => onToggle(d.id)} className="h-5 w-5" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-sans font-medium text-foreground">{d.name}</span>
                          <span className="block truncate text-xs font-sans text-muted-foreground tabular-nums">
                            {d.section} · {moneyKM(d.price)}{note?.(d)}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
