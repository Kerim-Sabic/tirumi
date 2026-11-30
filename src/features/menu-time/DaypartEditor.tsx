/**
 * Add or change one menu time (daypart): its name in three languages, the
 * days and hours it runs, its priority, whether it is on, and the dishes that
 * can be ordered only while it runs. Saves through admin_save_daypart with
 * one idempotency key per press (kept when the same save is tried again).
 */
import * as React from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useDeleteDaypart, useSaveDaypart } from './api';
import {
  DAYPART_FIELD_ORDER, WEEKDAY_LONG, WEEKDAY_SHORT, createActionKey, daypartDraftErrors, draftFromDaypart, draftToForm,
  emptyDaypartDraft, errorText, hoursHint, type DaypartDraft, type DaypartDraftField, type PickerDish,
} from './admin-model';
import { WEEKDAYS, type Daypart, type Weekday } from './model';
import { Chip, DishPicker, ErrorNote, Field, FormDialog, FormGroup, ThreeLanguages, type LangKey } from './parts';

/** Where each field's problem sends the focus. */
const FIELD_ID: Record<DaypartDraftField, string> = {
  name: 'daypart-name-en', name_bs: 'daypart-name-bs', name_ar: 'daypart-name-ar', days_of_week: 'daypart-day-1',
  starts_at: 'daypart-starts', ends_at: 'daypart-ends', priority: 'daypart-priority', item_ids: 'daypart-dishes-search',
};

const QUICK_DAYS: { label: string; days: Weekday[] }[] = [
  { label: 'Every day', days: [...WEEKDAYS] },
  { label: 'Mon–Fri', days: [1, 2, 3, 4, 5] },
  { label: 'Sat, Sun', days: [6, 7] },
];

const sameSet = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x) => b.includes(x));

export function DaypartEditor({ open, daypart, dayparts, dishes, onClose }: {
  open: boolean;
  /** The one being changed; null for a new one. */
  daypart: Daypart | null;
  /** Every menu time, to say which others a dish is in. */
  dayparts: readonly Daypart[];
  dishes: readonly PickerDish[];
  onClose: () => void;
}) {
  const [draft, setDraft] = React.useState<DaypartDraft>(emptyDaypartDraft);
  const [tried, setTried] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const saveKey = React.useRef(createActionKey());
  const deleteKey = React.useRef(createActionKey());
  const save = useSaveDaypart();
  const remove = useDeleteDaypart();

  React.useEffect(() => {
    if (!open) return;
    setDraft(daypart ? draftFromDaypart(daypart) : emptyDaypartDraft());
    setTried(false);
    setServerError(null);
    saveKey.current = createActionKey();
    deleteKey.current = createActionKey();
  }, [open, daypart]);

  const errors = tried ? daypartDraftErrors(draft) : {};
  const set = <K extends keyof DaypartDraft>(key: K, value: DaypartDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const selected = React.useMemo(() => new Set(draft.item_ids), [draft.item_ids]);
  const otherNames = React.useMemo(() => {
    const map = new Map<string, string[]>();
    for (const dp of dayparts) {
      if (dp.id === daypart?.id || !dp.is_active) continue;
      for (const id of dp.item_ids) map.set(id, [...(map.get(id) ?? []), dp.name]);
    }
    return map;
  }, [dayparts, daypart]);

  const toggleDay = (day: Weekday) =>
    set('days', draft.days.includes(day) ? draft.days.filter((d) => d !== day) : [...draft.days, day].sort((a, b) => a - b));
  const toggleDish = (id: string) =>
    set('item_ids', selected.has(id) ? draft.item_ids.filter((x) => x !== id) : [...draft.item_ids, id]);

  const onSave = async () => {
    setTried(true);
    setServerError(null);
    const problems = daypartDraftErrors(draft);
    const first = DAYPART_FIELD_ORDER.find((f) => problems[f]);
    if (first) {
      document.getElementById(FIELD_ID[first])?.focus();
      return;
    }
    const form = draftToForm(draft);
    try {
      const saved = await save.mutateAsync({ form, idempotencyKey: saveKey.current.keyFor(form) });
      saveKey.current.done();
      toast.success(daypart ? `${saved.name} saved` : `${saved.name} added`);
      onClose();
    } catch (e) {
      setServerError(errorText(e));
    }
  };

  const onDelete = async () => {
    if (!daypart) return;
    setServerError(null);
    try {
      await remove.mutateAsync({ daypartId: daypart.id, idempotencyKey: deleteKey.current.keyFor({ id: daypart.id }) });
      deleteKey.current.done();
      toast.success(`${daypart.name} deleted. Its dishes can be ordered all day unless another menu time limits them.`);
      onClose();
    } catch (e) {
      setServerError(errorText(e));
    }
  };

  const names: Record<LangKey, string> = { en: draft.name, bs: draft.name_bs, ar: draft.name_ar };
  const busy = save.isPending || remove.isPending;
  const noDay = draft.days.length === 0;

  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title={daypart ? `Edit ${daypart.name}` : 'New menu time'}
      description="Dishes in a menu time can be ordered only while it runs. A dish in no menu time can be ordered whenever you are open."
      wide
      footer={(
        <>
          {serverError && <ErrorNote className="w-full">Could not save: {serverError}</ErrorNote>}
          <div className="flex w-full gap-2 sm:justify-end">
            <Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button className="min-h-[44px] flex-[2] gap-2 sm:min-w-[160px] sm:flex-none" onClick={() => { void onSave(); }} disabled={busy}>
              {save.isPending ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Saving…</> : serverError ? 'Try again' : daypart ? 'Save changes' : 'Add menu time'}
            </Button>
          </div>
        </>
      )}
    >
      <div className="space-y-9 px-5 pb-10 pt-5">
        <FormGroup id="daypart-about" title="Name" hint="As guests see it on the menu. Bosnian and Arabic can stay empty: guests then see the English name.">
          <ThreeLanguages
            legend="Name"
            idPrefix="daypart-name"
            values={names}
            maxLength={60}
            onChange={(lang, value) => set(lang === 'en' ? 'name' : lang === 'bs' ? 'name_bs' : 'name_ar', value)}
            placeholders={{ en: 'e.g. Lunch', bs: 'npr. Ručak', ar: 'الغداء' }}
            errors={{ en: errors.name, bs: errors.name_bs, ar: errors.name_ar }}
          />
        </FormGroup>

        <FormGroup id="daypart-when" title="When it runs" hint="On the restaurant’s clock.">
          <fieldset aria-describedby="daypart-days-help">
            <legend className="text-[13px] font-sans font-medium text-foreground">Days</legend>
            <div className="mt-1.5 grid grid-cols-7 gap-1.5">
              {WEEKDAYS.map((day) => (
                <Chip
                  key={day}
                  id={`daypart-day-${day}`}
                  on={draft.days.includes(day)}
                  onClick={() => toggleDay(day)}
                  label={WEEKDAY_LONG[day]}
                  className="w-full px-0"
                >
                  <span aria-hidden>{WEEKDAY_SHORT[day]}</span>
                </Chip>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Quick choice of days">
              {QUICK_DAYS.map((q) => (
                <Chip key={q.label} on={sameSet(draft.days, q.days)} onClick={() => set('days', q.days)}>{q.label}</Chip>
              ))}
            </div>
            {errors.days_of_week
              ? <p className="mt-1.5 text-xs font-sans font-medium text-destructive">{errors.days_of_week}</p>
              : (
                <p id="daypart-days-help" className={noDay ? 'mt-1.5 rounded-lg bg-accent/10 px-3 py-2 text-xs font-sans font-medium leading-relaxed text-accent' : 'mt-1.5 text-xs leading-relaxed text-muted-foreground font-sans'}>
                  {noDay
                    ? 'No day chosen: its dishes can then be ordered only on a day they are on the published daily menu.'
                    : 'Tap a day to add or take it off.'}
                </p>
              )}
          </fieldset>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts" htmlFor="daypart-starts" error={errors.starts_at} errorId="daypart-starts-error">
              <Input
                id="daypart-starts" type="time" value={draft.starts_at} onChange={(e) => set('starts_at', e.target.value)}
                aria-invalid={!!errors.starts_at} aria-describedby={errors.starts_at ? 'daypart-starts-error' : 'daypart-hours-help'}
                className="h-11 min-w-0 text-base tabular-nums md:h-10 md:text-sm"
              />
            </Field>
            <Field label="Ends" htmlFor="daypart-ends" error={errors.ends_at} errorId="daypart-ends-error">
              <Input
                id="daypart-ends" type="time" value={draft.ends_at} onChange={(e) => set('ends_at', e.target.value)}
                aria-invalid={!!errors.ends_at} aria-describedby={errors.ends_at ? 'daypart-ends-error' : 'daypart-hours-help'}
                className="h-11 min-w-0 text-base tabular-nums md:h-10 md:text-sm"
              />
            </Field>
          </div>
          <p id="daypart-hours-help" aria-live="polite" className="-mt-1 text-xs leading-relaxed text-muted-foreground font-sans">
            {hoursHint({ starts_at: draft.starts_at, ends_at: draft.ends_at })}
          </p>

          <Field
            label="Priority"
            htmlFor="daypart-priority"
            error={errors.priority}
            errorId="daypart-priority-error"
            help="Where menu times overlap, the higher number is listed first. 0 is fine for most."
          >
            <Input
              id="daypart-priority" type="text" inputMode="numeric" value={draft.priority} onChange={(e) => set('priority', e.target.value)}
              aria-invalid={!!errors.priority} aria-describedby={errors.priority ? 'daypart-priority-error' : undefined}
              className="h-11 w-28 text-base tabular-nums md:h-10 md:text-sm"
            />
          </Field>

          <div className={`rounded-xl border ${draft.is_active ? 'border-primary/40 bg-primary/[0.03]' : 'border-border bg-card'}`}>
            {/* The whole row is the switch's label, so a thumb can hit it anywhere. */}
            <label htmlFor="daypart-active" className="flex min-h-[56px] cursor-pointer items-center gap-3 px-3.5 py-3">
              <span className="min-w-0 flex-1">
                <span id="daypart-active-label" className="block text-sm font-sans font-semibold text-foreground">{draft.is_active ? 'Switched on' : 'Switched off'}</span>
                <span id="daypart-active-help" className="mt-0.5 block text-xs leading-relaxed text-muted-foreground font-sans">
                  {draft.is_active
                    ? 'Its dishes can be ordered only while it runs.'
                    : 'Off, it limits nothing: its dishes can be ordered all day, unless another menu time limits them.'}
                </span>
              </span>
              <Switch id="daypart-active" checked={draft.is_active} onCheckedChange={(on) => set('is_active', on)} aria-labelledby="daypart-active-label" aria-describedby="daypart-active-help" />
            </label>
          </div>
        </FormGroup>

        <FormGroup
          id="daypart-dishes"
          title={`Dishes (${draft.item_ids.length})`}
          hint="Tick the dishes that can be ordered only during this menu time. A dish in no menu time is always on; a dish in several can be ordered while any of them runs."
        >
          {errors.item_ids && <p className="text-xs font-sans font-medium text-destructive">{errors.item_ids}</p>}
          <DishPicker
            idPrefix="daypart-dishes"
            label="Dishes in this menu time"
            dishes={dishes}
            selected={selected}
            onToggle={toggleDish}
            summary
            note={(d) => {
              const others = otherNames.get(d.id);
              return others ? ` · also ${others.join(', ')}` : null;
            }}
          />
        </FormGroup>

        {daypart && (
          <section aria-label="Delete this menu time" className="border-t border-border pt-6">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" disabled={busy} className="min-h-[44px] gap-2 text-destructive hover:border-destructive/40 hover:text-destructive">
                  <Trash2 className="h-4 w-4" aria-hidden /> Delete {daypart.name}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete {daypart.name}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    {daypart.item_ids.length === 0
                      ? 'It has no dishes, so nothing on the menu changes.'
                      : `Its ${daypart.item_ids.length === 1 ? 'dish' : `${daypart.item_ids.length} dishes`} can then be ordered all day, unless another menu time limits them. To keep them for later, switch it off instead.`}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="min-h-[44px]">Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => { void onDelete(); }} className="min-h-[44px] bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </section>
        )}
      </div>
    </FormDialog>
  );
}
