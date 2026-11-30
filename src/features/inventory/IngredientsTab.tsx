/**
 * Admin → Inventory → Ingredients: what you buy, in which unit, at what average cost, where it is kept and who
 * sells it; below it the places and suppliers, and two rules about how stock behaves.
 */
import * as React from 'react';
import { MapPin, Pencil, Plus, Search, Settings2, Store } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { AdminCard, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import {
  saveIngredient as saveIngredientCall, saveLocation as saveLocationCall, saveSettings as saveSettingsCall, saveSupplier as saveSupplierCall,
  useIngredients, useInventoryWrite, useLocations, useSettings, useSuppliers,
} from './api';
import {
  errorText, fold, ingredientErrors, ingredientPayload, type Ingredient, type IngredientDraft, type Supplier,
} from './model';
import { Busy, ErrorNote, Field, FooterButtons, FormDialog, INPUT, Pill, Rows, SELECT } from './parts';
import { useIntent } from './intent';
import { UNIT_NAME, UNITS, minorToInput, unitCost, withUnit, type Unit } from './units';

const blank = (): IngredientDraft => ({ id: null, name: '', unit: 'kg', cost: '', supplier_id: '', location_id: '', low_threshold: '', shelf_order: '', is_active: true });
const draftOf = (i: Ingredient): IngredientDraft => ({
  id: i.id, name: i.name, unit: i.unit, cost: minorToInput(i.cost_minor), supplier_id: i.supplier_id ?? '', location_id: i.location_id ?? '',
  low_threshold: i.low_threshold !== null ? String(i.low_threshold) : '', shelf_order: i.shelf_order ? String(i.shelf_order) : '', is_active: i.is_active,
});

export default function IngredientsTab() {
  const ingredients = useIngredients();
  const [query, setQuery] = React.useState('');
  const [editing, setEditing] = React.useState<IngredientDraft | null>(null);
  const list = React.useMemo(() => ingredients.data?.ingredients ?? [], [ingredients.data]);
  const words = fold(query).split(/\s+/).filter(Boolean);
  const shown = list.filter((i) => words.every((w) => fold(`${i.name} ${i.location_name ?? ''} ${i.supplier_name ?? ''}`).includes(w)));

  return (
    <div className="max-w-5xl">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-60">
          <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find an ingredient…" aria-label="Find an ingredient"
            className="h-12 rounded-xl bg-card ps-10 text-base shadow-sm md:text-sm" />
        </div>
        <Button className="min-h-[44px] gap-2" onClick={() => setEditing(blank())}><Plus className="h-4 w-4" aria-hidden />Add ingredient</Button>
      </div>

      {ingredients.isError ? (
        <ErrorNote>Could not load the ingredients: {errorText(ingredients.error)}</ErrorNote>
      ) : ingredients.isLoading ? (
        <Rows label="Loading the ingredients" />
      ) : list.length === 0 ? (
        <AdminCard><EmptyState icon={Store} title="No ingredients yet." hint="Add what you buy: coffee beans by the kilo, milk by the litre, bottles by the piece." className="py-10" /></AdminCard>
      ) : (
        <AdminCard>
          {shown.length === 0 ? <EmptyState icon={Store} title="Nothing matches." hint="Try another word." className="py-10" /> : (
            <ul data-testid="ingredient-list">
              {shown.map((i) => (
                <li key={i.id} data-ingredient-row={i.name} className="flex items-center gap-3 border-b border-border/70 px-4 py-3.5 last:border-b-0 sm:px-6">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="min-w-0 text-[15px] font-sans font-semibold">{i.name}</span>
                      {!i.is_active && <Pill>Switched off</Pill>}
                    </p>
                    <p className="mt-0.5 text-xs font-sans leading-relaxed text-muted-foreground">
                      {[`${unitCost(i.cost_minor)} per ${i.unit === 'piece' ? 'piece' : i.unit}`, i.location_name, i.supplier_name, i.low_threshold !== null ? `low at ${withUnit(i.low_threshold, i.unit)}` : null].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground hover:text-foreground" aria-label={`Edit ${i.name}`} onClick={() => setEditing(draftOf(i))}>
                    <Pencil className="h-4 w-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>
      )}

      <Places />
      <Suppliers />
      <Rules />
      <IngredientDialog draft={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function IngredientDialog({ draft: initial, onClose }: { draft: IngredientDraft | null; onClose: () => void }) {
  const locations = useLocations();
  const suppliers = useSuppliers();
  const { run, pending } = useInventoryWrite();
  const intent = useIntent();
  const [draft, setDraft] = React.useState<IngredientDraft>(blank);
  const [tried, setTried] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  React.useEffect(() => { if (initial) { setDraft(initial); setTried(false); setServerError(null); } }, [initial]);
  const set = (patch: Partial<IngredientDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const errors = tried ? ingredientErrors(draft) : {};
  const editing = !!initial?.id;
  const per = draft.unit === 'piece' ? 'piece' : draft.unit;

  const submit = async () => {
    setServerError(null);
    setTried(true);
    if (Object.keys(ingredientErrors(draft)).length) return;
    const payload = ingredientPayload(draft);
    const key = intent.keyFor(payload);
    try {
      await run(() => saveIngredientCall(payload, key));
      intent.done();
      toast.success(editing ? `${draft.name.trim()} is saved.` : `${draft.name.trim()} is added.`);
      onClose();
    } catch (e) {
      setServerError(errorText(e));
    }
  };

  return (
    <FormDialog
      open={!!initial}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title={editing ? 'Edit ingredient' : 'Add ingredient'}
      description="What you buy, counted in one unit. Deliveries keep the average cost up to date by themselves."
      footer={(
        <FooterButtons error={serverError ? `Could not save: ${serverError}` : null}>
          <Button variant="outline" className="min-h-[44px]" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button className="min-h-[44px] gap-2 sm:min-w-[140px]" onClick={() => { void submit(); }} disabled={pending}><Busy busy={pending}>{serverError ? 'Try again' : 'Save'}</Busy></Button>
        </FooterButtons>
      )}
    >
      <div className="space-y-5 px-5 pb-8 pt-5">
        <Field label="Name" htmlFor="ing-name" error={errors.name}>
          <Input id="ing-name" value={draft.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} aria-invalid={!!errors.name} className={INPUT} placeholder="e.g. Coffee beans" />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Counted in" htmlFor="ing-unit" error={errors.unit} help={editing ? 'Grams and kilograms can be swapped; a different kind only while there is no stock.' : 'Kilograms for coffee, litres for milk, pieces for bottles.'}>
            <select id="ing-unit" className={SELECT} value={draft.unit} onChange={(e) => set({ unit: e.target.value as Unit })}>
              {UNITS.map((u) => <option key={u} value={u}>{UNIT_NAME[u]}</option>)}
            </select>
          </Field>
          <Field label={`Average cost per ${per}`} htmlFor="ing-cost" error={errors.cost} help="What a delivery costs, without VAT. Deliveries update it.">
            <Input id="ing-cost" inputMode="decimal" value={draft.cost} onChange={(e) => set({ cost: e.target.value })} aria-invalid={!!errors.cost} className={`${INPUT} tabular-nums`} placeholder="e.g. 28" />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Kept in" htmlFor="ing-place" help="A count is taken one place at a time.">
            <select id="ing-place" className={SELECT} value={draft.location_id} onChange={(e) => set({ location_id: e.target.value })}>
              <option value="">Nowhere in particular</option>
              {(locations.data ?? []).filter((l) => l.is_active || l.id === draft.location_id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </Field>
          <Field label="Bought from" htmlFor="ing-supplier">
            <select id="ing-supplier" className={SELECT} value={draft.supplier_id} onChange={(e) => set({ supplier_id: e.target.value })}>
              <option value="">Not set</option>
              {(suppliers.data ?? []).filter((s) => s.is_active || s.id === draft.supplier_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={`Low at (${per}, optional)`} htmlFor="ing-low" error={errors.low_threshold} help="It shows as Low at this much or less.">
            <Input id="ing-low" inputMode="decimal" value={draft.low_threshold} onChange={(e) => set({ low_threshold: e.target.value })} aria-invalid={!!errors.low_threshold} className={`${INPUT} tabular-nums`} />
          </Field>
          <Field label="Place on the shelf (optional)" htmlFor="ing-shelf" error={errors.shelf_order} help="A count goes in this order: 1 first.">
            <Input id="ing-shelf" inputMode="numeric" value={draft.shelf_order} onChange={(e) => set({ shelf_order: e.target.value })} aria-invalid={!!errors.shelf_order} className={`${INPUT} tabular-nums`} />
          </Field>
        </div>
        {editing && (
          <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-4 rounded-xl border border-border/70 px-4 py-2.5">
            <span className="min-w-0 text-sm font-sans"><span className="block font-semibold">In use</span><span className="block text-xs text-muted-foreground">Switched off, it leaves the lists. It cannot be switched off while a recipe uses it.</span></span>
            <Switch checked={draft.is_active} onCheckedChange={(v) => set({ is_active: v })} aria-label="In use" />
          </label>
        )}
      </div>
    </FormDialog>
  );
}

/** Storage places: one list per restaurant. */
function Places() {
  const places = useLocations();
  const { run, pending } = useInventoryWrite();
  const intent = useIntent();
  const [edit, setEdit] = React.useState<{ id: string | null; name: string } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const save = async (value: { id: string | null; name: string }) => {
    setError(null);
    const body = { ...(value.id ? { id: value.id } : {}), name: value.name.trim() };
    const key = intent.keyFor(body);
    try {
      await run(() => saveLocationCall(body, key));
      intent.done();
      toast.success(`${body.name} is saved.`);
      setEdit(null);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const list = places.data ?? [];

  return (
    <AdminCard className="mt-8" aria-labelledby="inv-places">
      <AdminCardHeader icon={MapPin} titleId="inv-places" title="Where it is kept" description="Bar, kitchen, store room: a count is taken for one place at a time."
        action={<Button variant="outline" className="min-h-[44px] gap-1.5" onClick={() => { setError(null); setEdit({ id: null, name: '' }); }}><Plus className="h-4 w-4" aria-hidden />Add a place</Button>} />
      {list.length === 0 ? (
        <div className="border-t border-border/70 px-5 py-4 sm:px-6">
          <p className="text-sm font-sans text-muted-foreground">No places yet. Start with the usual ones:</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {['Bar', 'Kitchen', 'Store room'].map((n) => <Button key={n} variant="outline" className="min-h-[44px]" disabled={pending} onClick={() => { void save({ id: null, name: n }); }}>{n}</Button>)}
          </div>
        </div>
      ) : (
        <ul className="border-t border-border/70" data-testid="place-list">
          {list.map((l) => (
            <li key={l.id} className="flex items-center gap-3 border-b border-border/70 px-5 py-2 last:border-b-0 sm:px-6">
              <span className="min-w-0 flex-1 text-sm font-sans font-semibold">{l.name}{!l.is_active && <Pill className="ms-2">Switched off</Pill>}</span>
              <Button variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground" aria-label={`Rename ${l.name}`} onClick={() => { setError(null); setEdit({ id: l.id, name: l.name }); }}><Pencil className="h-4 w-4" aria-hidden /></Button>
            </li>
          ))}
        </ul>
      )}
      <NameDialog
        open={!!edit} title={edit?.id ? 'Rename place' : 'Add a place'} label="Name" value={edit?.name ?? ''} placeholder="e.g. Bar" error={error} pending={pending}
        onChange={(name) => setEdit((e) => (e ? { ...e, name } : e))} onClose={() => setEdit(null)} onSave={() => { if (edit && edit.name.trim()) void save(edit); }}
      />
    </AdminCard>
  );
}

function Suppliers() {
  const suppliers = useSuppliers();
  const { run, pending } = useInventoryWrite();
  const intent = useIntent();
  const [edit, setEdit] = React.useState<{ id: string | null; name: string } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const save = async (value: { id: string | null; name: string }) => {
    setError(null);
    const body = { ...(value.id ? { id: value.id } : {}), name: value.name.trim() };
    const key = intent.keyFor(body);
    try {
      await run(() => saveSupplierCall(body, key));
      intent.done();
      toast.success(`${body.name} is saved.`);
      setEdit(null);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const list: Supplier[] = suppliers.data ?? [];
  return (
    <AdminCard className="mt-6" aria-labelledby="inv-suppliers">
      <AdminCardHeader icon={Store} titleId="inv-suppliers" title="Suppliers" description="Who you buy from: they go on your deliveries."
        action={<Button variant="outline" className="min-h-[44px] gap-1.5" onClick={() => { setError(null); setEdit({ id: null, name: '' }); }}><Plus className="h-4 w-4" aria-hidden />Add a supplier</Button>} />
      {list.length === 0 ? <p className="border-t border-border/70 px-5 py-4 text-sm font-sans text-muted-foreground sm:px-6">No suppliers yet.</p> : (
        <ul className="border-t border-border/70" data-testid="supplier-list">
          {list.map((s) => (
            <li key={s.id} className="flex items-center gap-3 border-b border-border/70 px-5 py-2 last:border-b-0 sm:px-6">
              <span className="min-w-0 flex-1 text-sm font-sans font-semibold">{s.name}</span>
              <Button variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground" aria-label={`Rename ${s.name}`} onClick={() => { setError(null); setEdit({ id: s.id, name: s.name }); }}><Pencil className="h-4 w-4" aria-hidden /></Button>
            </li>
          ))}
        </ul>
      )}
      <NameDialog
        open={!!edit} title={edit?.id ? 'Rename supplier' : 'Add a supplier'} label="Name" value={edit?.name ?? ''} placeholder="e.g. Bosnia Coffee d.o.o." error={error} pending={pending}
        onChange={(name) => setEdit((e) => (e ? { ...e, name } : e))} onClose={() => setEdit(null)} onSave={() => { if (edit && edit.name.trim()) void save(edit); }}
      />
    </AdminCard>
  );
}

function NameDialog({ open, title, label, value, placeholder, error, pending, onChange, onClose, onSave }: {
  open: boolean; title: string; label: string; value: string; placeholder: string; error: string | null; pending: boolean;
  onChange: (v: string) => void; onClose: () => void; onSave: () => void;
}) {
  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title={title}
      footer={(
        <FooterButtons error={error ? `Could not save: ${error}` : null}>
          <Button variant="outline" className="min-h-[44px]" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button className="min-h-[44px] gap-2 sm:min-w-[120px]" onClick={onSave} disabled={pending || !value.trim()}><Busy busy={pending}>Save</Busy></Button>
        </FooterButtons>
      )}
    >
      <div className="px-5 pb-8 pt-5">
        <Field label={label} htmlFor="name-dialog-input">
          <Input id="name-dialog-input" value={value} maxLength={80} placeholder={placeholder} className={INPUT} autoFocus
            onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && value.trim()) onSave(); }} />
        </Field>
      </div>
    </FormDialog>
  );
}

/** How stock behaves: two switches, each saved as soon as it is switched. */
function Rules() {
  const settings = useSettings();
  const { run, pending } = useInventoryWrite();
  const intent = useIntent();
  const [error, setError] = React.useState<string | null>(null);
  const s = settings.data;

  const change = async (patch: { sold_out_on_ingredient?: boolean; cost_basis?: 'net' | 'gross' }, done: string) => {
    setError(null);
    const key = intent.keyFor(patch);
    try {
      const r = await run(() => saveSettingsCall(patch, key));
      intent.done();
      toast.success(r.dishes_changed ? `${done} ${r.dishes_changed} dish${r.dishes_changed === 1 ? '' : 'es'} changed.` : done);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <AdminCard className="mt-6" aria-labelledby="inv-rules">
      <AdminCardHeader icon={Settings2} titleId="inv-rules" title="How stock behaves" description="Both are off until you switch them on." />
      <div className="divide-y divide-border/70 border-t border-border/70">
        <label className="flex cursor-pointer items-start justify-between gap-4 px-5 py-4 sm:px-6">
          <span className="min-w-0 text-sm font-sans">
            <span className="block font-semibold">Mark a dish sold out when an ingredient runs out</span>
            <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
              Off: dishes keep selling and stock can go below zero until the next count, as in a real bar. On: a dish whose own recipe uses an ingredient at zero or below is marked sold out, and comes back when it is delivered or counted.
            </span>
          </span>
          <span className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center">
            <Switch checked={!!s?.sold_out_on_ingredient} disabled={!s || pending} aria-label="Mark a dish sold out when an ingredient runs out"
              onCheckedChange={(v) => { void change({ sold_out_on_ingredient: v }, v ? 'Dishes now go off when an ingredient runs out.' : 'Dishes no longer go off for an ingredient.'); }} />
          </span>
        </label>
        <label className="flex cursor-pointer items-start justify-between gap-4 px-5 py-4 sm:px-6">
          <span className="min-w-0 text-sm font-sans">
            <span className="block font-semibold">My purchase prices include VAT</span>
            <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
              Switch on if your restaurant is outside the VAT system and pays the VAT for good: the average cost then counts what you pay. Off, it counts the price without VAT. It applies to deliveries you post from now on.
            </span>
          </span>
          <span className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center">
            <Switch checked={s?.cost_basis === 'gross'} disabled={!s || pending} aria-label="My purchase prices include VAT"
              onCheckedChange={(v) => { void change({ cost_basis: v ? 'gross' : 'net' }, v ? 'Costs now count VAT.' : 'Costs now count prices without VAT.'); }} />
          </span>
        </label>
      </div>
      {error && <div className="px-5 pb-4 sm:px-6"><ErrorNote>Could not save: {error}</ErrorNote></div>}
    </AdminCard>
  );
}

