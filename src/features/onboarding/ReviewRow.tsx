/**
 * One dish in the review: everything the owner may need to correct, in one row. On a phone it is a card
 * (name on top, then price and where it goes, then kitchen or bar); at a desk it is one line of a table
 * with the same fields in columns. Allergens and diet tags the app only SUGGESTS are shown as dashed
 * chips and are not part of the menu until the owner ticks them.
 */
import * as React from 'react';
import { Check, ChevronDown, EyeOff, RotateCcw, Sparkles } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  ALLERGENS, DIETARY_TAGS, MEAL_ROLES, type Allergen, type DietaryTag, type ImportRow, type MealRole, type Station,
} from './import/model';
import { minorToText, parseMoney } from './import/money';
import type { Flag } from './import/review';

const ALLERGEN_LABEL: Record<Allergen, string> = {
  gluten: 'Gluten', dairy: 'Milk', eggs: 'Eggs', fish: 'Fish', shellfish: 'Shellfish', nuts: 'Nuts', peanuts: 'Peanuts',
  soy: 'Soy', sesame: 'Sesame', celery: 'Celery', mustard: 'Mustard', sulphites: 'Sulphites',
};
const DIET_LABEL: Record<DietaryTag, string> = {
  vegetarian: 'Vegetarian', vegan: 'Vegan', spicy: 'Spicy', gluten_free: 'Gluten free', dairy_free: 'Dairy free', contains_nuts: 'Contains nuts',
};
const ROLE_LABEL: Record<MealRole, string> = {
  starter: 'Starter', main: 'Main', side: 'Side', dessert: 'Dessert', hot_drink: 'Hot drink', cold_drink: 'Cold drink',
};

export const confidenceWord = (c: number): 'Sure' | 'Likely' | 'Check' => (c >= 0.85 ? 'Sure' : c >= 0.6 ? 'Likely' : 'Check');

const field = 'h-11 rounded-lg bg-background px-3 text-base font-sans md:h-10 md:text-sm';

/** A tick that is an owner's decision (solid), a suggestion (dashed) or neither. */
function TagChip({ label, state, onClick }: { label: string; state: 'ticked' | 'suggested' | 'off'; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={state === 'ticked'}
      className={cn(
        'inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-sans font-medium transition-colors sm:min-h-[34px] sm:px-3',
        state === 'ticked' && 'border-primary bg-primary text-primary-foreground',
        state === 'suggested' && 'border-dashed border-accent/70 bg-accent/5 text-foreground hover:bg-accent/10',
        state === 'off' && 'border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground',
      )}
    >
      {state === 'ticked' && <Check className="h-3.5 w-3.5" aria-hidden />}
      {state === 'suggested' && <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden />}
      {label}
      {state === 'suggested' && <span className="text-[11px] font-normal text-muted-foreground">suggested</span>}
    </button>
  );
}

interface Props {
  row: ImportRow;
  index: number;
  flags: Flag[];
  selected: boolean;
  expanded: boolean;
  currencyLabel: string;
  categoryListId: string;
  onSelect: (id: string, on: boolean) => void;
  onChange: (id: string, patch: Partial<ImportRow>) => void;
  onExpand: (id: string) => void;
  onToggleAllergen: (id: string, a: Allergen) => void;
  onToggleDiet: (id: string, d: DietaryTag) => void;
  onTickSuggested: (id: string) => void;
}

function ReviewRowImpl({ row, index, flags, selected, expanded, currencyLabel, categoryListId, onSelect, onChange, onExpand, onToggleAllergen, onToggleDiet, onTickSuggested }: Props) {
  const errors = flags.filter((f) => f.level === 'error');
  const warns = flags.filter((f) => f.level === 'warn');
  const infos = flags.filter((f) => f.level === 'info');
  const left = !row.include;
  const word = confidenceWord(row.confidence);
  const idBase = `row-${row.id}`;

  // The price is typed as text and read on every keystroke; what cannot be read stays as typed and is flagged.
  const [priceText, setPriceText] = React.useState(() => (row.price_minor !== null ? minorToText(row.price_minor) : (row.price_text ?? '')));
  React.useEffect(() => {
    setPriceText(row.price_minor !== null ? minorToText(row.price_minor) : (row.price_text ?? ''));
    // Only when the row's price changes from outside (a bulk action), not on every keystroke here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.price_minor]);
  const commitPrice = (text: string) => {
    setPriceText(text);
    const money = parseMoney(text);
    onChange(row.id, money.ok ? { price_minor: money.minor, price_text: undefined } : { price_minor: null, price_text: text });
  };

  const unticked = row.suggested_allergens.filter((a) => !row.allergens.includes(a)).length + row.suggested_diet.filter((d) => !row.dietary_tags.includes(d)).length;
  const ticked = row.allergens.length + row.dietary_tags.length;

  return (
    <li
      data-testid="review-row"
      data-row-index={index}
      className={cn(
        'rounded-2xl border bg-card p-3 shadow-sm sm:p-4',
        errors.length ? 'border-destructive/50' : warns.length ? 'border-accent/50' : 'border-border/80',
        left && 'opacity-60',
        selected && 'ring-2 ring-primary/40',
      )}
    >
      {/* Line 1: select, name, price, where it is made */}
      <div className="flex items-start gap-1.5 sm:gap-2">
        <label className="flex h-11 w-11 shrink-0 items-center justify-center sm:h-10 sm:w-10" aria-label={`Select ${row.name || 'this dish'}`}>
          <Checkbox checked={selected} onCheckedChange={(v) => onSelect(row.id, v === true)} />
        </label>
        <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1fr)_8.5rem_auto]">
          <div className="min-w-0">
            <label htmlFor={`${idBase}-name`} className="sr-only">Name</label>
            <Input id={`${idBase}-name`} value={row.name} onChange={(e) => onChange(row.id, { name: e.target.value })} placeholder="Name of the dish" className={cn(field, 'font-medium')} aria-invalid={errors.some((f) => f.code === 'no_name')} />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:contents">
            <div className="relative">
              <label htmlFor={`${idBase}-price`} className="sr-only">Price in {currencyLabel}</label>
              <Input
                id={`${idBase}-price`} inputMode="decimal" value={priceText} onChange={(e) => commitPrice(e.target.value)}
                onBlur={() => { if (row.price_minor !== null) setPriceText(minorToText(row.price_minor)); }}
                placeholder="0.00" className={cn(field, 'pe-11 text-end tabular-nums')} aria-invalid={row.include && row.price_minor === null}
              />
              <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs font-sans text-muted-foreground" aria-hidden>{currencyLabel}</span>
            </div>
            <div role="group" aria-label={`${row.name || 'Dish'} is made at`} className="inline-flex h-11 overflow-hidden rounded-lg border border-border md:h-10">
              {(['kitchen', 'bar'] as Station[]).map((st) => (
                <button
                  key={st} type="button" aria-pressed={row.station === st}
                  title={row.station_guessed && row.station === st ? 'Guessed from the section: tap to confirm' : undefined}
                  onClick={() => onChange(row.id, { station: st, station_guessed: false })}
                  className={cn('px-3 text-[13px] font-sans font-medium', row.station === st ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:text-foreground')}
                >
                  {st === 'kitchen' ? 'Kitchen' : 'Bar'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Line 2: category, section, how sure, and what can be done with the row */}
      <div className="mt-2 grid gap-2 ps-11 sm:ps-12 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center">
        <div className="grid grid-cols-2 gap-2 md:contents">
          <div>
            <label htmlFor={`${idBase}-cat`} className="sr-only">Category</label>
            <Input id={`${idBase}-cat`} list={categoryListId} value={row.category} onChange={(e) => onChange(row.id, { category: e.target.value })} placeholder="Category" className={cn(field, 'h-10 text-[13px] md:h-9 md:text-[13px]')} />
          </div>
          <div>
            <label htmlFor={`${idBase}-sec`} className="sr-only">Section</label>
            <Input id={`${idBase}-sec`} value={row.section} onChange={(e) => onChange(row.id, { section: e.target.value })} placeholder="Section" className={cn(field, 'h-10 text-[13px] md:h-9 md:text-[13px]')} />
          </div>
        </div>
        <div className="flex items-center justify-between gap-1 md:justify-end md:gap-2">
          <span
            title={row.note ?? undefined}
            className={cn('inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-sans font-semibold', word === 'Sure' && 'bg-emerald-600/10 text-emerald-700 dark:text-emerald-400', word === 'Likely' && 'bg-muted text-muted-foreground', word === 'Check' && 'bg-accent/15 text-foreground')}
          >
            {word}
          </span>
          <div className="flex items-center">
            <button
              type="button" onClick={() => onChange(row.id, { include: left })}
              aria-label={left ? `Bring ${row.name || 'this dish'} back` : `Leave out ${row.name || 'this dish'}`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-sans font-medium text-muted-foreground hover:text-foreground md:min-h-[36px]"
            >
              {left ? <RotateCcw className="h-4 w-4" aria-hidden /> : <EyeOff className="h-4 w-4" aria-hidden />}
              {left ? 'Bring back' : 'Leave out'}
            </button>
            <button
              type="button" onClick={() => onExpand(row.id)} aria-expanded={expanded} aria-controls={`${idBase}-more`}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2.5 text-[13px] font-sans font-medium text-muted-foreground hover:text-foreground md:min-h-[36px]"
            >
              Details{ticked > 0 ? ` · ${ticked}` : ''}
              <ChevronDown className={cn('h-4 w-4 transition-transform motion-reduce:transition-none', expanded && 'rotate-180')} aria-hidden />
            </button>
          </div>
        </div>
      </div>

      {(errors.length > 0 || warns.length > 0 || infos.length > 0) && (
        <ul className="mt-2 space-y-0.5 ps-11 text-[12.5px] font-sans leading-snug sm:ps-12">
          {errors.map((f) => <li key={f.code} className="font-medium text-destructive-strong">{f.text}</li>)}
          {warns.map((f) => <li key={f.code} className="text-foreground">{f.text}</li>)}
          {infos.map((f) => <li key={f.code} className="text-muted-foreground">{f.text}</li>)}
          {flags.some((f) => f.code === 'dup_menu_differs') && (
            <li><button type="button" onClick={() => onChange(row.id, { on_duplicate: 'update' })} className="min-h-[44px] rounded-lg text-[13px] font-sans font-semibold text-primary underline-offset-2 hover:underline md:min-h-[32px]">Update the price to {minorToText(row.price_minor)}</button></li>
          )}
          {flags.some((f) => f.code === 'dup_menu_update') && (
            <li><button type="button" onClick={() => onChange(row.id, { on_duplicate: 'skip' })} className="min-h-[44px] rounded-lg text-[13px] font-sans font-semibold text-primary underline-offset-2 hover:underline md:min-h-[32px]">Keep the old price</button></li>
          )}
        </ul>
      )}

      {expanded && (
        <div id={`${idBase}-more`} className="mt-3 space-y-4 border-t border-border/70 pt-3 ps-11 sm:ps-12">
          {row.source && (row.source.row || row.source.line || row.source.page) && (
            <p className="text-[12.5px] font-sans text-muted-foreground">From {[row.source.sheet ? `sheet “${row.source.sheet}”` : null, row.source.page ? `page ${row.source.page}` : null, row.source.row ? `row ${row.source.row}` : null, !row.source.row && row.source.line ? `line ${row.source.line}` : null].filter(Boolean).join(', ')}.</p>
          )}
          <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div>
              <label htmlFor={`${idBase}-desc`} className="mb-1 block text-[12px] font-sans font-semibold text-foreground">Description</label>
              <Textarea id={`${idBase}-desc`} value={row.description} rows={2} onChange={(e) => onChange(row.id, { description: e.target.value })} placeholder="Ingredients, size, anything a guest should know" className="rounded-lg bg-background text-base font-sans md:text-sm" />
            </div>
            <div>
              <label htmlFor={`${idBase}-role`} className="mb-1 block text-[12px] font-sans font-semibold text-foreground">Kind of dish</label>
              <select
                id={`${idBase}-role`} value={row.meal_role ?? ''} onChange={(e) => onChange(row.id, { meal_role: (e.target.value || null) as MealRole | null })}
                className={cn(field, 'w-full border border-input')}
              >
                <option value="">Not set</option>
                {MEAL_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] font-sans font-semibold text-foreground">Allergens</p>
              {unticked > 0 && (
                <button type="button" onClick={() => onTickSuggested(row.id)} className="min-h-[44px] rounded-lg px-2 text-[12.5px] font-sans font-medium text-primary underline-offset-2 hover:underline md:min-h-[32px]">
                  Tick the {unticked} suggested
                </button>
              )}
            </div>
            <p className="mb-2 text-[12.5px] font-sans leading-snug text-muted-foreground">
              Dashed chips are the app’s guess from the dish’s name. They are <strong className="font-semibold text-foreground">not saved</strong> until you tick them: tick only what is true for your recipe.
            </p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Allergens">
              {ALLERGENS.map((a) => (
                <TagChip key={a} label={ALLERGEN_LABEL[a]} state={row.allergens.includes(a) ? 'ticked' : row.suggested_allergens.includes(a) ? 'suggested' : 'off'} onClick={() => onToggleAllergen(row.id, a)} />
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-[12px] font-sans font-semibold text-foreground">Diet</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Diet tags">
              {DIETARY_TAGS.map((d) => (
                <TagChip key={d} label={DIET_LABEL[d]} state={row.dietary_tags.includes(d) ? 'ticked' : row.suggested_diet.includes(d) ? 'suggested' : 'off'} onClick={() => onToggleDiet(row.id, d)} />
              ))}
            </div>
          </div>
        </div>
      )}
    </li>
  );
}

export const ReviewRow = React.memo(ReviewRowImpl);
