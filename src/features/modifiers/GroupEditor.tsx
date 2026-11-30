/**
 * Edit one option group with all its options (Admin → Menu → Options).
 *
 * Laid out like the dish editor (MenuItemDialog): on a phone the whole screen, the form
 * scrolling between a header and a footer whose Save is always in reach; on a wider screen
 * a centred sheet. Each option is one row that opens to edit, so a group of ten options
 * still fits a phone.
 *
 * Save sends the whole group (admin_save_modifier_group) with one idempotency key per press,
 * the same key again when the same group is sent again after a failure (contract 2.9).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, Loader2, Minus, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { CURRENCY, withCurrency } from '@/lib/pack-locale';
import { cn } from '@/lib/utils';
import { newIdempotencyKey, saveGroup, type AdminGroup } from './api';
import {
  LIMITS, checkGroup, deltaLabel, errorText, keyFor, move, newGroupDraft, newOptionDraft, optionKeysWithProblems,
  parseDeltaKm, plural, retryOnce, ruleSentence, toDraft, toPayload, type GroupDraft, type OptionDraft, type Problem,
} from './admin-model';

/** Three languages of one name, each marked, Arabic right to left (as in the dish editor). */
const LANGS = [
  { key: 'name', tag: 'EN', name: 'English' },
  { key: 'name_bs', tag: 'BS', name: 'Bosnian' },
  { key: 'name_ar', tag: 'AR', name: 'Arabic' },
] as const;

const LangTag = ({ tag }: { tag: string }) => (
  <span aria-hidden className="grid h-11 w-10 shrink-0 place-items-center rounded-md bg-muted text-[11px] font-sans font-semibold tracking-wide text-muted-foreground md:h-10">
    {tag}
  </span>
);

const FieldError = ({ id, problems }: { id: string; problems: Problem[] }) =>
  problems.length ? (
    <div id={id} className="mt-1.5 space-y-0.5">
      {problems.map((p) => <p key={p.message} className="text-xs font-sans text-destructive">{p.message}</p>)}
    </div>
  ) : null;

/** A whole number with − and + buttons a thumb can hit; typed digits count once they are a number in range. */
const Stepper = ({ id, value, min, max, onChange, label, invalid }: {
  id: string; value: number; min: number; max: number; onChange: (n: number) => void; label: string; invalid?: boolean;
}) => {
  const [text, setText] = useState(String(value));
  const [typing, setTyping] = useState(false);
  useEffect(() => { if (!typing) setText(String(value)); }, [value, typing]);
  return (
  <div className="flex items-center gap-1.5">
    <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0 md:h-10 md:w-10" disabled={value <= min} aria-label={`${label}: one less`} onClick={() => onChange(Math.max(min, value - 1))}>
      <Minus className="h-4 w-4" />
    </Button>
    <Input
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={text}
      aria-invalid={invalid}
      onFocus={() => setTyping(true)}
      onBlur={() => { setTyping(false); setText(String(value)); }}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
        setText(digits);
        if (digits !== '') onChange(Math.min(max, Math.max(min, Number(digits))));
      }}
      className="h-11 w-16 text-center tabular-nums md:h-10"
    />
    <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0 md:h-10 md:w-10" disabled={value >= max} aria-label={`${label}: one more`} onClick={() => onChange(Math.min(max, value + 1))}>
      <Plus className="h-4 w-4" />
    </Button>
  </div>
  );
};

/** A labelled switch on a row of its own; the whole row is the label. */
const SwitchRow = ({ id, title, help, checked, onCheckedChange }: {
  id: string; title: string; help?: string; checked: boolean; onCheckedChange: (on: boolean) => void;
}) => (
  <div className="flex min-h-[44px] items-center gap-3">
    <div className="min-w-0 flex-1">
      <Label htmlFor={id} className="text-[13px] font-sans font-medium text-foreground">{title}</Label>
      {help && <p className="text-xs leading-relaxed text-muted-foreground font-sans">{help}</p>}
    </div>
    <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
  </div>
);

const OptionRow = ({
  option, index, count, open, onToggleOpen, onChange, onMove, onRemove, problems,
}: {
  option: OptionDraft;
  index: number;
  count: number;
  open: boolean;
  onToggleOpen: () => void;
  onChange: (patch: Partial<OptionDraft>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  problems: Problem[];
}) => {
  const id = (field: string) => `mod-opt-${option.key}-${field}`;
  const of = (field: string) => problems.filter((p) => p.field === `${option.key}:${field}`);
  const title = option.name.trim() || `Option ${index + 1}`;
  const delta = parseDeltaKm(option.price);
  const facts = [
    delta ? withCurrency(deltaLabel(delta), ' ') : 'No price change',
    option.is_default && 'Selected at the start',
    option.max_quantity > 1 && `Up to ${option.max_quantity}×`,
    option.kitchen_label.trim() && `Ticket: ${option.kitchen_label.trim()}`,
    option.is_removal && 'Takes away',
    !option.is_available && 'Off',
  ].filter(Boolean) as string[];

  return (
    <li className={cn('rounded-xl border bg-card', problems.length ? 'border-destructive/60' : 'border-border')} data-option-row>
      <div className="flex items-center gap-1 ps-3 pe-1">
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={open}
          aria-controls={id('body')}
          className="flex min-h-[56px] min-w-0 flex-1 items-center gap-2 py-2 text-start"
        >
          <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden />
          <span className="min-w-0 flex-1">
            <span className={cn('block break-words text-sm font-sans font-medium', option.is_available ? 'text-foreground' : 'text-muted-foreground line-through')}>{title}</span>
            <span className="block text-xs text-muted-foreground font-sans tabular-nums">{facts.join(' · ')}</span>
          </span>
          {problems.length > 0 && <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-label="Has a problem" />}
        </button>
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground md:h-9 md:w-9" disabled={index === 0} aria-label={`Move ${title} up`} onClick={() => onMove(-1)}>
          <ArrowUp className="h-4 w-4" />
        </Button>
        <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground md:h-9 md:w-9" disabled={index === count - 1} aria-label={`Move ${title} down`} onClick={() => onMove(1)}>
          <ArrowDown className="h-4 w-4" />
        </Button>
      </div>

      {open && (
        <div id={id('body')} className="space-y-4 border-t border-border/70 px-3 pb-3 pt-3">
          <fieldset>
            <legend className="text-[13px] font-sans font-medium text-foreground">Name</legend>
            <div className="mt-1.5 space-y-2">
              {LANGS.map((l) => (
                <div key={l.key} className="flex items-center gap-2">
                  <LangTag tag={l.tag} />
                  <Input
                    id={id(l.key)}
                    aria-label={`Name of option ${index + 1} in ${l.name}`}
                    aria-invalid={of(l.key).length > 0}
                    aria-describedby={of(l.key).length ? id(`${l.key}-error`) : undefined}
                    placeholder={l.key === 'name' ? 'e.g. Oat milk' : `Name (${l.tag})`}
                    value={option[l.key]}
                    maxLength={LIMITS.nameLength}
                    onChange={(e) => onChange({ [l.key]: e.target.value } as Partial<OptionDraft>)}
                    dir={l.key === 'name_ar' ? 'rtl' : undefined}
                    className="h-11 min-w-0 md:h-10"
                  />
                </div>
              ))}
            </div>
            {LANGS.map((l) => <FieldError key={l.key} id={id(`${l.key}-error`)} problems={of(l.key)} />)}
          </fieldset>

          <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
            <div>
              <Label htmlFor={id('price')} className="text-[13px] font-sans font-medium text-foreground">Price change ({CURRENCY.label})</Label>
              {/* Text, not number: a number field drops "0,50" and "-0,50" without a word. */}
              <Input
                id={id('price')}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0,00"
                value={option.price}
                onChange={(e) => onChange({ price: e.target.value })}
                aria-invalid={of('price').length > 0}
                aria-describedby={id('price-help')}
                className="mt-1.5 h-11 tabular-nums md:h-10"
              />
              <p id={id('price-help')} className="mt-1.5 text-xs leading-relaxed text-muted-foreground font-sans">
                Added to the dish's price. Empty for none; a minus takes it off, e.g. -0,50.
              </p>
              <FieldError id={id('price-error')} problems={of('price')} />
            </div>
            <div>
              <Label htmlFor={id('qty')} className="text-[13px] font-sans font-medium text-foreground">Most a guest can add</Label>
              <div className="mt-1.5">
                <Stepper id={id('qty')} label={`Most of ${title}`} value={option.max_quantity} min={1} max={LIMITS.maxQuantity} invalid={of('max_quantity').length > 0} onChange={(n) => onChange({ max_quantity: n })} />
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground font-sans">2 lets a guest take it twice, like a double shot.</p>
              <FieldError id={id('qty-error')} problems={of('max_quantity')} />
            </div>
          </div>

          <div>
            <Label htmlFor={id('kitchen')} className="text-[13px] font-sans font-medium text-foreground">Kitchen label <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <Input
              id={id('kitchen')}
              placeholder="e.g. OAT"
              value={option.kitchen_label}
              maxLength={LIMITS.kitchenLabelLength}
              onChange={(e) => onChange({ kitchen_label: e.target.value })}
              aria-invalid={of('kitchen_label').length > 0}
              aria-describedby={id('kitchen-help')}
              className="mt-1.5 h-11 md:h-10"
            />
            <p id={id('kitchen-help')} className="mt-1.5 text-xs leading-relaxed text-muted-foreground font-sans">What the ticket prints instead of the name. Empty prints the name.</p>
            <FieldError id={id('kitchen-error')} problems={of('kitchen_label')} />
          </div>

          <div className="divide-y divide-border/60 rounded-lg border border-border/70 px-3">
            <SwitchRow id={id('default')} title="Selected at the start" help="Already ticked when the guest opens the dish." checked={option.is_default} onCheckedChange={(on) => onChange({ is_default: on })} />
            <SwitchRow id={id('available')} title="Available" help="Off: guests don't see it, e.g. when the oat milk runs out." checked={option.is_available} onCheckedChange={(on) => onChange({ is_available: on })} />
            <SwitchRow id={id('removal')} title="Takes something away" help="Like “No onion”: the kitchen ticket shows it emphasised." checked={option.is_removal} onCheckedChange={(on) => onChange({ is_removal: on })} />
          </div>

          <div className="flex justify-end">
            <Button type="button" variant="ghost" className="min-h-[44px] gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive md:min-h-[36px]" onClick={onRemove}>
              <Trash2 className="h-4 w-4" /> Delete option
            </Button>
          </div>
        </div>
      )}
    </li>
  );
};

/** The input a problem is about, to scroll to and focus. */
const OPTION_INPUT: Record<string, string> = { name: 'name', name_bs: 'name_bs', name_ar: 'name_ar', price: 'price', max_quantity: 'qty', kitchen_label: 'kitchen' };
function elementFor(field: string): string {
  if (field.includes(':')) {
    const [key, f] = field.split(':');
    return `mod-opt-${key}-${OPTION_INPUT[f] ?? 'name'}`;
  }
  return field === 'rule' ? 'mod-group-min' : field === 'options' ? 'mod-group-options' : `mod-group-${field}`;
}

export interface GroupEditorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The group to edit; null for a new one. */
  group: AdminGroup | null;
  /** Where a new group goes in the library. */
  sortOrder: number;
  onSaved: (group: AdminGroup) => void;
}

const GroupEditor = ({ open, onOpenChange, group, sortOrder, onSaved }: GroupEditorProps) => {
  const [draft, setDraft] = useState<GroupDraft>(() => (group ? toDraft(group) : newGroupDraft(sortOrder)));
  const [openRows, setOpenRows] = useState<Set<string>>(new Set());
  /** Problems are shown once Save has been pressed, then kept up to date as the owner fixes them. */
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  /** The last attempt that failed: sent again unchanged, it keeps its idempotency key. */
  const lastFailed = useRef<{ key: string; body: string } | null>(null);
  const listEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const d = group ? toDraft(group) : newGroupDraft(sortOrder);
    setDraft(d);
    // A new group opens its first option; an existing one starts folded.
    setOpenRows(new Set(group ? [] : d.options.map((o) => o.key)));
    setTried(false);
    setSaving(false);
    setServerError(null);
    lastFailed.current = null;
  }, [open, group, sortOrder]);

  const problems = useMemo(() => checkGroup(draft), [draft]);
  const shown = tried ? problems : [];
  const of = (field: string) => shown.filter((p) => p.field === field);
  const optionProblems = (key: string) => shown.filter((p) => p.field.startsWith(`${key}:`));

  const set = (patch: Partial<GroupDraft>) => { setServerError(null); setDraft((d) => ({ ...d, ...patch })); };
  const setOption = (key: string, patch: Partial<OptionDraft>) =>
    set({ options: draft.options.map((o) => (o.key === key ? { ...o, ...patch } : o)) });
  const toggleRow = (key: string) => setOpenRows((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const addOption = () => {
    const o = newOptionDraft();
    set({ options: [...draft.options, o] });
    setOpenRows((s) => new Set(s).add(o.key));
    setTimeout(() => {
      listEnd.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
      document.getElementById(`mod-opt-${o.key}-name`)?.focus({ preventScroll: true });
    }, 50);
  };

  const save = async () => {
    setTried(true);
    if (problems.length) {
      // Open every option with a problem and go to the first one.
      const bad = optionKeysWithProblems(problems);
      setOpenRows((s) => new Set([...s, ...bad]));
      setTimeout(() => {
        const target = document.getElementById(elementFor(problems[0].field));
        target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        if (target instanceof HTMLInputElement) target.focus({ preventScroll: true });
      }, 50);
      return;
    }
    const payload = toPayload(draft);
    const attempt = keyFor(JSON.stringify(payload), lastFailed.current, newIdempotencyKey);
    setSaving(true);
    setServerError(null);
    try {
      const saved = await retryOnce(() => saveGroup(payload, attempt.key));
      lastFailed.current = null;
      setSaving(false);
      toast.success(draft.id ? `${payload.name} saved` : `${payload.name} added`);
      onSaved(saved);
      onOpenChange(false);
    } catch (error) {
      lastFailed.current = attempt;
      setSaving(false);
      setServerError(errorText(error));
    }
  };

  const n = draft.options.length;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!saving) onOpenChange(o); }}>
      <DialogContent
        className="flex max-h-[92dvh] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:rounded-2xl max-sm:inset-0 max-sm:left-0 max-sm:top-0 max-sm:h-[100dvh] max-sm:max-h-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0 max-sm:data-[state=open]:slide-in-from-left-0 max-sm:data-[state=open]:slide-in-from-top-0 max-sm:data-[state=open]:zoom-in-100 max-sm:data-[state=closed]:slide-out-to-left-0 max-sm:data-[state=closed]:slide-out-to-top-0 max-sm:data-[state=closed]:zoom-out-100"
      >
        <DialogHeader className="shrink-0 space-y-1 border-b border-border px-5 pb-3 pe-14 pt-[calc(1rem+env(safe-area-inset-top))] text-start sm:pt-5">
          <DialogTitle className="font-serif text-xl">{draft.id ? 'Edit group' : 'New group'}</DialogTitle>
          <DialogDescription className="text-xs font-sans text-muted-foreground">
            Choices guests make on a dish, like milk or size. Changes reach guests as soon as you save.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="space-y-9 px-5 pb-10 pt-5">
            <section aria-labelledby="mod-group-title" className="space-y-4">
              <h3 id="mod-group-title" className="font-serif text-base font-semibold text-foreground">The group</h3>
              <fieldset>
                <legend className="text-[13px] font-sans font-medium text-foreground">Name</legend>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground font-sans">What guests read above the choices. Bosnian and Arabic can stay empty: guests then see the English.</p>
                <div className="mt-1.5 space-y-2">
                  {LANGS.map((l) => (
                    <div key={l.key} className="flex items-center gap-2">
                      <LangTag tag={l.tag} />
                      <Input
                        id={`mod-group-${l.key}`}
                        aria-label={`Group name in ${l.name}`}
                        aria-invalid={of(l.key).length > 0}
                        placeholder={l.key === 'name' ? 'e.g. Milk' : `Name (${l.tag})`}
                        value={draft[l.key]}
                        maxLength={LIMITS.nameLength}
                        onChange={(e) => set({ [l.key]: e.target.value } as Partial<GroupDraft>)}
                        autoFocus={l.key === 'name' && !draft.id}
                        dir={l.key === 'name_ar' ? 'rtl' : undefined}
                        className="h-11 min-w-0 md:h-10"
                      />
                    </div>
                  ))}
                </div>
                {LANGS.map((l) => <FieldError key={l.key} id={`mod-group-${l.key}-error`} problems={of(l.key)} />)}
              </fieldset>

              <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
                <div>
                  <Label htmlFor="mod-group-min" className="text-[13px] font-sans font-medium text-foreground">Guests must choose</Label>
                  <div className="mt-1.5">
                    <Stepper id="mod-group-min" label="Guests must choose" value={draft.min_select} min={0} max={LIMITS.options} invalid={of('rule').length > 0} onChange={(v) => set({ min_select: v, max_select: Math.max(draft.max_select, v, 1) })} />
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground font-sans">0 makes the group optional.</p>
                </div>
                <div>
                  <Label htmlFor="mod-group-max" className="text-[13px] font-sans font-medium text-foreground">Guests may choose up to</Label>
                  <div className="mt-1.5">
                    <Stepper id="mod-group-max" label="Guests may choose up to" value={draft.max_select} min={1} max={LIMITS.options} invalid={of('rule').length > 0} onChange={(v) => set({ max_select: v, min_select: Math.min(draft.min_select, v) })} />
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground font-sans">1 means one of them, like a size.</p>
                </div>
              </div>
              <p className="rounded-lg bg-muted/60 px-3 py-2 text-[13px] font-sans text-foreground" aria-live="polite">{ruleSentence(draft.min_select, draft.max_select)}</p>
              <FieldError id="mod-group-rule-error" problems={of('rule')} />

              <div className="rounded-lg border border-border/70 px-3">
                <SwitchRow
                  id="mod-group-active"
                  title="Offered to guests"
                  help="Off hides the group on every dish that has it, without removing it."
                  checked={draft.is_active}
                  onCheckedChange={(on) => set({ is_active: on })}
                />
              </div>
            </section>

            <section aria-labelledby="mod-group-options-title" className="space-y-3">
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <h3 id="mod-group-options-title" className="font-serif text-base font-semibold text-foreground">Options</h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground font-sans">Tap an option to change it. Guests see them in this order.</p>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground font-sans tabular-nums">{n} of {LIMITS.options}</span>
              </div>
              <div id="mod-group-options" tabIndex={-1}>
                <FieldError id="mod-group-options-error" problems={of('options')} />
              </div>
              {n > 0 && (
                <ul className="space-y-2" aria-label="Options">
                  {draft.options.map((o, i) => (
                    <OptionRow
                      key={o.key}
                      option={o}
                      index={i}
                      count={n}
                      open={openRows.has(o.key)}
                      onToggleOpen={() => toggleRow(o.key)}
                      onChange={(patch) => setOption(o.key, patch)}
                      onMove={(dir) => set({ options: move(draft.options, i, dir) })}
                      onRemove={() => set({ options: draft.options.filter((x) => x.key !== o.key) })}
                      problems={optionProblems(o.key)}
                    />
                  ))}
                </ul>
              )}
              <div ref={listEnd}>
                <Button type="button" variant="outline" className="min-h-[44px] w-full gap-1.5 sm:w-auto md:min-h-[38px]" disabled={n >= LIMITS.options} onClick={addOption}>
                  <Plus className="h-4 w-4" /> Add option
                </Button>
              </div>
            </section>
          </div>
        </div>

        <DialogFooter className="shrink-0 flex-col gap-2 border-t border-border bg-background px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:flex-col">
          {(serverError || shown.length > 0) && (
            <div role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-[13px] font-sans text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 break-words">
                {serverError
                  ? <>Not saved: {serverError}</>
                  : shown.length === 1 ? shown[0].message : `${plural(shown.length, 'thing')} to fix before saving. The first: ${shown[0].message}`}
              </span>
            </div>
          )}
          <div className="flex flex-row gap-2 sm:justify-end">
            <Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" disabled={saving} onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button className="min-h-[44px] flex-[2] gap-2 sm:min-w-[140px] sm:flex-none" onClick={() => { void save(); }} disabled={saving}>
              {saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</> : serverError ? 'Try again' : draft.id ? 'Save changes' : 'Add group'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default GroupEditor;
