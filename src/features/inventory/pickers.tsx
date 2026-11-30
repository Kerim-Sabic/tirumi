/** Pickers the inventory forms share: an ingredient from the list, and a unit of the ingredient's own kind. */
import type { Ingredient } from './model';
import { UNIT_LABEL, unitsOfKind, type Unit } from './units';
import { SELECT } from './parts';
import { cn } from '@/lib/utils';

export function IngredientSelect({ id, ingredients, value, onChange, exclude = [], label, className }: {
  id?: string;
  ingredients: readonly Ingredient[];
  value: string;
  onChange: (id: string) => void;
  /** Ingredients already used elsewhere in the form (still shown for the line that holds them). */
  exclude?: readonly string[];
  label: string;
  className?: string;
}) {
  const shown = ingredients.filter((i) => i.is_active || i.id === value);
  return (
    <select id={id} aria-label={label} className={cn(SELECT, className)} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Pick an ingredient…</option>
      {shown.map((i) => (
        <option key={i.id} value={i.id} disabled={exclude.includes(i.id) && i.id !== value}>{i.name}{i.is_active ? '' : ' (switched off)'}</option>
      ))}
    </select>
  );
}

/** The units of the ingredient's kind (grams or kilograms for a weight), or the one unit of a count. Nothing picked yet: all of them. */
export function UnitSelect({ id, ingredientUnit, value, onChange, label, className }: {
  id?: string;
  ingredientUnit: Unit | null;
  value: Unit;
  onChange: (unit: Unit) => void;
  label: string;
  className?: string;
}) {
  const options: Unit[] = ingredientUnit ? unitsOfKind(ingredientUnit) : ['g', 'kg', 'ml', 'l', 'piece'];
  return (
    <select id={id} aria-label={label} className={cn(SELECT, className)} value={value} onChange={(e) => onChange(e.target.value as Unit)}>
      {options.map((u) => <option key={u} value={u}>{UNIT_LABEL[u]}</option>)}
    </select>
  );
}
