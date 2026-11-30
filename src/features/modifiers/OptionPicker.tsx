/**
 * The dish sheet's options (slot 'guest.dish.options'): one section per group, in the dish's
 * order. A single-choice group is a radio group, a multi-choice group a set of checkboxes that
 * stops at max_select; an option the guest may take more than once (extra shot) gets a small
 * stepper once ticked. Built on the combo chooser's rows in MenuItemDetail so it looks like it.
 *
 * The sheet owns the selection (value / onChange) and the price; this only draws and edits it.
 */
import { useRef, type KeyboardEvent } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import type { Locale } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import type { SlotProps } from '@/components/slots';
import { useItemModifiers } from './api';
import {
  canPickMore, isRequired, isSingleChoice, localized, missingGroups, pickedIn, setOptionQuantity, toggleOption,
  type ModifierGroup, type ModifierOption, type ModifierSelection,
} from './model';
import { modifierText } from './strings';
import { useGuestModifierState } from './guest-state';
import { useDeltaLabel } from './useDeltaLabel';

function groupHint(group: ModifierGroup, locale: Locale): string {
  if (isSingleChoice(group)) return modifierText('choose_one', locale);
  if (group.min_select > 1 && group.min_select < group.max_select) {
    return modifierText('choose_between', locale, { min: group.min_select, max: group.max_select });
  }
  return modifierText('choose_up_to', locale, { n: group.max_select });
}

const OptionPicker = ({ item, value, onChange, lang }: SlotProps['guest.dish.options']) => {
  const { groups } = useItemModifiers(item.id);
  const attempted = useGuestModifierState((s) => s.attemptedFor === item.id);
  if (groups.length === 0) return null;
  const missing = new Set(missingGroups(groups, value).map((g) => g.id));
  return (
    <div className="mt-5 space-y-6" data-modifier-picker>
      {groups.map((group) => (
        <GroupSection
          key={group.id}
          group={group}
          groups={groups}
          value={value}
          onChange={onChange}
          locale={lang}
          flagged={attempted && missing.has(group.id)}
        />
      ))}
    </div>
  );
};

function GroupSection({ group, groups, value, onChange, locale, flagged }: {
  group: ModifierGroup;
  groups: ModifierGroup[];
  value: ModifierSelection[];
  onChange: (value: ModifierSelection[]) => void;
  locale: Locale;
  flagged: boolean;
}) {
  const single = isSingleChoice(group);
  const required = isRequired(group);
  const picked = pickedIn(group, value);
  const satisfied = picked >= group.min_select;
  const full = !single && !canPickMore(group, value);
  const headingId = `modgroup-${group.id}`;
  const listRef = useRef<HTMLDivElement>(null);

  const isOn = (o: ModifierOption) => value.some((s) => s.option_id === o.id);
  const qtyOf = (o: ModifierOption) => value.find((s) => s.option_id === o.id)?.quantity ?? 0;

  const tap = (o: ModifierOption) => {
    if (!single && !isOn(o) && full) { haptic('tick'); return; }
    haptic('tick');
    onChange(toggleOption(groups, value, o.id));
  };

  // A radio group is one tab stop; the arrows move and choose, as a native radio group does.
  const onRadioKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const keys: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    let step = keys[e.key];
    if (!step) return;
    e.preventDefault();
    // In right-to-left text the horizontal arrows swap, as the eye reads.
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && document.documentElement.dir === 'rtl') step = -step;
    const n = group.options.length;
    const next = (index + step + n) % n;
    const target = group.options[next];
    if (!isOn(target)) onChange(toggleOption(groups, value, target.id));
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  };
  const radioTabStop = Math.max(0, group.options.findIndex((o) => isOn(o)));

  return (
    <section
      aria-labelledby={headingId}
      data-modifier-group={group.id}
      data-missing={!satisfied || undefined}
      className={`rounded-2xl transition-colors scroll-mt-4 scroll-mb-28 ${flagged ? 'ring-2 ring-destructive/60 ring-offset-4 ring-offset-card' : ''}`}
    >
      {/* The badge sits beside the name, on the start side, and the row keeps the end side clear:
          the sheet's close button (end-3, 44 px) is drawn over the top of the scrolled sheet. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 pe-14">
        <h3 id={headingId} className="min-w-0 break-words font-serif text-lg font-semibold text-foreground leading-snug">{localized(group, locale)}</h3>
        {required ? (
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-sans font-semibold whitespace-nowrap ${
            satisfied ? 'bg-primary/10 text-primary-strong' : flagged ? 'bg-destructive text-destructive-foreground' : 'bg-muted text-foreground'}`}
          >
            {satisfied
              ? <><Check className="inline w-3 h-3 -mt-0.5 me-0.5" aria-hidden />{modifierText('required', locale)}</>
              : modifierText('required', locale)}
          </span>
        ) : (
          <span className="shrink-0 text-xs font-sans font-medium text-muted-foreground">{modifierText('optional', locale)}</span>
        )}
      </div>
      <p className="text-[13px] font-sans text-muted-foreground mt-0.5" aria-live="polite">
        {groupHint(group, locale)}
        {full && <> · {modifierText('group_full', locale)}</>}
      </p>
      <div
        ref={listRef}
        role={single ? 'radiogroup' : 'group'}
        aria-labelledby={headingId}
        aria-required={single && required ? true : undefined}
        className="mt-2 grid gap-2"
      >
        {group.options.map((o, index) => (
          <OptionRow
            key={o.id}
            option={o}
            single={single}
            on={isOn(o)}
            quantity={qtyOf(o)}
            blocked={full && !isOn(o)}
            locale={locale}
            tabIndex={single ? (index === radioTabStop ? 0 : -1) : 0}
            onTap={() => tap(o)}
            onKeyDown={single ? (e) => onRadioKey(e, index) : undefined}
            onQuantity={(q) => { haptic('tick'); onChange(setOptionQuantity(groups, value, o.id, q)); }}
          />
        ))}
      </div>
    </section>
  );
}

function OptionRow({ option, single, on, quantity, blocked, locale, tabIndex, onTap, onKeyDown, onQuantity }: {
  option: ModifierOption;
  single: boolean;
  on: boolean;
  quantity: number;
  /** The group is full: greyed, still readable, not tickable. */
  blocked: boolean;
  locale: Locale;
  tabIndex: number;
  onTap: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLButtonElement>) => void;
  onQuantity: (q: number) => void;
}) {
  const deltaLabel = useDeltaLabel();
  const name = localized(option, locale);
  const stepper = on && option.max_quantity > 1;
  // What this option adds to one dish: per unit, times how many when there are several.
  const delta = deltaLabel(option.price_delta_minor * Math.max(quantity, 1));
  return (
    <div
      className={`flex items-stretch rounded-xl border transition-colors ${
        on ? 'border-primary bg-primary/5' : 'border-border bg-card'} ${blocked ? 'bg-muted/40' : ''}`}
    >
      <button
        type="button"
        role={single ? 'radio' : 'checkbox'}
        aria-checked={on}
        aria-disabled={blocked || undefined}
        tabIndex={tabIndex}
        onClick={onTap}
        onKeyDown={onKeyDown}
        className={`flex flex-1 min-w-0 items-center gap-3 px-3 py-2 min-h-[52px] rounded-xl text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          blocked ? 'cursor-not-allowed' : on ? '' : 'hover:bg-muted/50'}`}
      >
        <span
          aria-hidden
          className={`w-5 h-5 shrink-0 border-2 flex items-center justify-center ${single ? 'rounded-full' : 'rounded-md'} ${
            on ? 'border-primary bg-primary' : blocked ? 'border-muted-foreground/25' : 'border-muted-foreground/40'}`}
        >
          {on && (single
            ? <span className="w-2 h-2 rounded-full bg-primary-foreground" />
            : <Check className="w-3.5 h-3.5 text-primary-foreground" strokeWidth={3} />)}
        </span>
        <span className={`flex-1 min-w-0 break-words text-[15px] font-sans font-medium leading-snug ${blocked ? 'text-muted-foreground' : 'text-foreground'}`}>
          {name}
        </span>
        {delta && !stepper && (
          // Isolated left-to-right, or Arabic reads it as "KM 0.50+".
          <span dir="ltr" className={`shrink-0 text-sm font-sans font-semibold tabular-nums whitespace-nowrap ${blocked ? 'text-muted-foreground' : 'text-foreground'}`}>{delta}</span>
        )}
      </button>
      {stepper && (
        <div className="flex shrink-0 items-center gap-1 pe-2">
          {delta && <span dir="ltr" className="me-1 text-sm font-sans font-semibold tabular-nums whitespace-nowrap text-foreground">{delta}</span>}
          <div className="flex items-center rounded-full bg-card border border-border" role="group" aria-label={name}>
            <button
              type="button"
              onClick={() => onQuantity(quantity - 1)}
              aria-label={modifierText('decrease', locale, { name })}
              className="w-11 h-11 rounded-full flex items-center justify-center text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Minus className="w-4 h-4" aria-hidden />
            </button>
            <span className="min-w-[1.25rem] text-center text-[15px] font-sans font-semibold tabular-nums" aria-live="polite">{quantity}</span>
            <button
              type="button"
              onClick={() => onQuantity(quantity + 1)}
              disabled={quantity >= option.max_quantity}
              aria-label={modifierText('increase', locale, { name })}
              className="w-11 h-11 rounded-full flex items-center justify-center text-primary disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="w-4 h-4" strokeWidth={2.5} aria-hidden />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default OptionPicker;
