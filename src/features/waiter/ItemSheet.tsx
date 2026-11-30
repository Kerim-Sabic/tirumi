/**
 * A dish on the order pad that needs something said about it: its options (workstream A's
 * picker, the one the guest's dish sheet uses), a combo's parts, how many, a note.
 * Everything a thumb needs is at the bottom: quantity and Add.
 */
import { useEffect, useMemo, useState } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import OptionPicker from '@/features/modifiers/OptionPicker';
import { useItemModifiers } from '@/features/modifiers/api';
import {
  defaultSelection, missingGroups, selectionDeltaMinor, toCartModifiers, type ModifierSelection,
} from '@/features/modifiers/model';
import { useComboMap } from '@/lib/promotions-api';
import { fixedChoices, type ComboChoices } from '@/lib/promotions';
import { money, type AddOptions, type PadItem } from './model';

interface Props {
  item: PadItem | null;
  onClose: () => void;
  onAdd: (item: PadItem, opts: AddOptions) => void;
}

export default function ItemSheet({ item, onClose, onAdd }: Props) {
  return (
    <Sheet open={item !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] max-w-3xl overflow-y-auto rounded-t-3xl px-4 pb-0">
        {item && <Body key={item.id} item={item} onAdd={onAdd} />}
      </SheetContent>
    </Sheet>
  );
}

function Body({ item, onAdd }: { item: PadItem; onAdd: Props['onAdd'] }) {
  const { groups, ready } = useItemModifiers(item.id);
  const combo = useComboMap().get(item.id) ?? null;
  const [value, setValue] = useState<ModifierSelection[] | null>(null);
  const [choices, setChoices] = useState<ComboChoices>({});
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');

  // The sheet opens with each group's defaults, as the guest's does.
  useEffect(() => { if (ready && value === null) setValue(defaultSelection(groups)); }, [ready, groups, value]);
  useEffect(() => { if (combo) setChoices((c) => ({ ...fixedChoices(combo), ...c })); }, [combo]);

  const selection = useMemo(() => value ?? [], [value]);
  const missing = missingGroups(groups, selection);
  const openSlots = (combo?.slots ?? []).filter((s) => !choices[s.id]);
  const surcharge = (combo?.slots ?? []).reduce((sum, s) => {
    const o = s.options.find((x) => x.item_id === choices[s.id]);
    return sum + Math.round(Number(o?.surcharge ?? 0) * 100);
  }, 0);
  const unit = Math.max(item.price_minor + selectionDeltaMinor(groups, selection) + surcharge, 0);
  const blocked = !ready || missing.length > 0 || openSlots.length > 0;

  const add = () => {
    if (blocked) return;
    onAdd(item, {
      // The dish has options: what is ticked is sent as picked. No options: nothing is said.
      ...(groups.length > 0 ? { modifiers: toCartModifiers(groups, selection).map((m) => ({
        option_id: m.option_id, name: m.name, quantity: m.quantity, price_delta_minor: m.price_delta_minor, is_removal: m.is_removal,
      })) } : {}),
      ...(combo ? { choices: combo.slots.map((s) => ({ slot_id: s.id, item_id: choices[s.id] })), unit_minor: unit } : {}),
      notes: note,
      quantity,
    });
  };

  return (
    <>
      <SheetHeader className="mb-1 pe-10 text-start">
        <SheetTitle className="font-serif text-xl">{item.name}</SheetTitle>
        <SheetDescription>{money(item.price_minor)}</SheetDescription>
      </SheetHeader>

      {combo && combo.slots.filter((s) => s.options.length > 1).map((slot) => (
        <section key={slot.id} className="mt-4" aria-label={slot.label}>
          <h3 className="font-serif text-lg font-semibold">{slot.label}</h3>
          <div role="radiogroup" aria-label={slot.label} className="mt-2 grid gap-2">
            {slot.options.map((o) => {
              const on = choices[slot.id] === o.item_id;
              const extra = Math.round(Number(o.surcharge) * 100);
              return (
                <button
                  key={o.item_id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setChoices((c) => ({ ...c, [slot.id]: o.item_id }))}
                  className={`flex min-h-[52px] items-center gap-3 rounded-xl border px-3 py-2 text-start ${on ? 'border-primary bg-primary/5' : 'border-border bg-card'}`}
                >
                  <span aria-hidden className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-primary bg-primary' : 'border-muted-foreground/40'}`}>
                    {on && <span className="h-2 w-2 rounded-full bg-primary-foreground" />}
                  </span>
                  <span className="min-w-0 flex-1 text-[15px] font-medium">{o.name}</span>
                  {extra > 0 && <span className="shrink-0 text-sm font-semibold tabular-nums">+{money(extra)}</span>}
                </button>
              );
            })}
          </div>
        </section>
      ))}

      {/* Workstream A's picker: the same groups, rules and looks as on the guest's dish sheet. */}
      <OptionPicker item={{ id: item.id, price: item.price_minor / 100 }} value={selection} onChange={setValue} lang="en" />

      <label className="mt-5 block">
        <span className="text-sm font-semibold text-foreground">Note for the kitchen</span>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={200}
          placeholder="No ice, well done, allergy…"
          enterKeyHint="done"
          className="mt-1.5 h-12 w-full rounded-xl border border-border bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </label>

      <div className="sticky bottom-0 -mx-4 mt-5 flex items-center gap-3 border-t border-border/60 bg-background/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="flex items-center rounded-full border border-border bg-card" role="group" aria-label="How many">
          <button type="button" aria-label="One fewer" disabled={quantity <= 1} onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            className="grid h-12 w-12 place-items-center rounded-full disabled:opacity-40">
            <Minus className="h-4 w-4" aria-hidden />
          </button>
          <span className="min-w-[1.75rem] text-center text-lg font-semibold tabular-nums" aria-live="polite">{quantity}</span>
          <button type="button" aria-label="One more" onClick={() => setQuantity((q) => Math.min(q + 1, 50))}
            className="grid h-12 w-12 place-items-center rounded-full text-primary">
            <Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden />
          </button>
        </div>
        <Button className="h-14 min-w-0 flex-1 rounded-2xl text-base font-semibold" disabled={blocked} onClick={add}>
          {blocked && ready
            ? `Choose: ${missing[0]?.name ?? openSlots[0]?.label ?? ''}`
            : <><Check className="mr-1.5 h-4 w-4" aria-hidden />Add · {money(unit * quantity)}</>}
        </Button>
      </div>
    </>
  );
}
