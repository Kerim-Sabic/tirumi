/**
 * Admin → Inventory → Recipes (normativi): what each dish uses, per portion, and what an option adds or replaces
 * (oat milk instead of cow milk, an extra shot). The recipe gives the dish a real food cost at the current average
 * cost, which menu engineering then uses instead of an estimate; each sale takes the recipe out of stock.
 */
import * as React from 'react';
import { BookOpen, ChevronRight, Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AdminCard, EmptyState } from '@/components/admin/AdminCard';
import { AdminToolbar } from '@/components/admin/AdminPage';
import {
  saveOptionRecipe as saveOptionRecipeCall, saveRecipe as saveRecipeCall, useDishOptions, useIngredients, useInventoryWrite, useRecipe, useRecipes, type DishOption,
} from './api';
import {
  errorText, fold, lineCostMinor, recipeCostMinor, shareTone, type Ingredient, type RecipeDish, type RecipeLine,
} from './model';
import { Busy, Chip, ErrorNote, Fact, Field, FooterButtons, FormDialog, INPUT, Pill, Rows, SELECT } from './parts';
import { useIntent } from './intent';
import { IngredientSelect, UnitSelect } from './pickers';
import { formatQuantity, money, parseNumber, unitCost, withUnit, type Unit } from './units';
import { cn } from '@/lib/utils';

type Filter = 'all' | 'with' | 'without';

interface LineDraft { key: number; ingredient_id: string; quantity: string; unit: Unit; waste: string; replaces: string }

const toDraft = (l: RecipeLine, key: number): LineDraft => ({
  key, ingredient_id: l.ingredient_id, quantity: formatQuantity(l.quantity, 4), unit: l.unit, waste: l.waste_pct ? formatQuantity(l.waste_pct, 2) : '', replaces: l.replaces_ingredient_id ?? '',
});

/** The lines a form holds as the database takes them, or what is wrong with them. */
function readLines(lines: readonly LineDraft[], byId: ReadonlyMap<string, Ingredient>, withReplace: boolean): { lines: RecipeLine[] } | { problem: string } {
  const out: RecipeLine[] = [];
  const seen = new Set<string>();
  for (const l of lines) {
    const name = byId.get(l.ingredient_id)?.name;
    if (!l.ingredient_id) return { problem: 'Pick an ingredient on every line, or remove the empty one.' };
    if (seen.has(l.ingredient_id)) return { problem: `${name}: it is here twice. Use one line.` };
    seen.add(l.ingredient_id);
    const q = parseNumber(l.quantity);
    if (q === null || q <= 0) return { problem: `${name}: enter how much, more than zero.` };
    const w = l.waste.trim() ? parseNumber(l.waste) : 0;
    if (w === null || w > 90) return { problem: `${name}: waste is a number from 0 to 90.` };
    out.push({ ingredient_id: l.ingredient_id, quantity: q, unit: l.unit, waste_pct: w, ...(withReplace ? { replaces_ingredient_id: l.replaces || null } : {}) });
  }
  return { lines: out };
}

export default function RecipesTab() {
  const recipes = useRecipes();
  const [query, setQuery] = React.useState('');
  const [filter, setFilter] = React.useState<Filter>('all');
  const [open, setOpen] = React.useState<RecipeDish | null>(null);
  const dishes = React.useMemo(() => recipes.data?.dishes ?? [], [recipes.data]);
  const withRecipe = dishes.filter((d) => d.has_recipe).length;
  const words = fold(query).split(/\s+/).filter(Boolean);
  const shown = dishes.filter((d) => {
    if (filter === 'with' && !d.has_recipe) return false;
    if (filter === 'without' && d.has_recipe) return false;
    return words.every((w) => fold(`${d.name} ${d.category} ${d.section}`).includes(w));
  });
  // Grouped by category, in the menu's order (the list comes ordered).
  const groups = shown.reduce<{ category: string; items: RecipeDish[] }[]>((acc, d) => {
    const last = acc[acc.length - 1];
    if (last && last.category === d.category) last.items.push(d); else acc.push({ category: d.category, items: [d] });
    return acc;
  }, []);

  return (
    <div className="max-w-5xl">
      {!recipes.isLoading && !recipes.isError && (
        <AdminToolbar aria-label="Recipes at a glance" className="mb-4">
          <Fact tone={withRecipe ? 'ok' : 'muted'}>{withRecipe} of {dishes.length} dishes have a recipe</Fact>
          <Fact>{dishes.filter((d) => d.food_cost !== null).length} have a food cost</Fact>
        </AdminToolbar>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-60">
          <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a dish…" aria-label="Find a dish"
            className="h-12 rounded-xl bg-card ps-10 text-base shadow-sm md:text-sm" />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Which dishes">
          <Chip on={filter === 'all'} onClick={() => setFilter('all')}>All dishes</Chip>
          <Chip on={filter === 'with'} onClick={() => setFilter('with')}>With a recipe</Chip>
          <Chip on={filter === 'without'} onClick={() => setFilter('without')}>Without</Chip>
        </div>
      </div>

      {recipes.isError ? (
        <ErrorNote>Could not load the dishes: {errorText(recipes.error)}</ErrorNote>
      ) : recipes.isLoading ? (
        <Rows label="Loading the dishes" />
      ) : groups.length === 0 ? (
        <AdminCard><EmptyState icon={BookOpen} title="No dish matches." hint="Try another word, or show all dishes." className="py-10" /></AdminCard>
      ) : (
        groups.map((g) => (
          <section key={g.category} className="mb-5" aria-label={g.category}>
            <h2 className="mb-2 px-1 font-serif text-base font-semibold">{g.category}</h2>
            <AdminCard>
              <ul data-testid="recipe-list">
                {g.items.map((d) => <DishRow key={d.menu_item_id} dish={d} onOpen={() => setOpen(d)} />)}
              </ul>
            </AdminCard>
          </section>
        ))
      )}
      <p className="mt-4 max-w-3xl text-xs font-sans leading-relaxed text-muted-foreground">
        A dish with a recipe takes its food cost from it, at your current average cost; a dish without one keeps the cost you typed in the dish editor. The share is the food cost over the price without VAT.
      </p>
      <RecipeDialog dish={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function CostPill({ pct }: { pct: number | null }) {
  const tone = shareTone(pct);
  if (tone === 'unknown') return <Pill>No cost yet</Pill>;
  return <Pill tone={tone === 'good' ? 'ok' : tone === 'watch' ? 'low' : 'out'}>{pct}% of the price</Pill>;
}

function DishRow({ dish: d, onOpen }: { dish: RecipeDish; onOpen: () => void }) {
  return (
    <li data-recipe-row={d.name}>
      <button type="button" onClick={onOpen} aria-label={`${d.has_recipe ? 'Edit' : 'Add'} the recipe of ${d.name}`}
        className="flex min-h-[64px] w-full items-center gap-3 border-b border-border/70 px-4 py-3 text-start transition-colors last:border-b-0 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 text-[15px] font-sans font-semibold">{d.name}</span>
            {d.has_recipe ? <Pill tone="info">Recipe · {d.lines} ingredient{d.lines === 1 ? '' : 's'}</Pill> : <Pill>No recipe</Pill>}
          </span>
          <span className="mt-0.5 block text-xs font-sans text-muted-foreground">
            {money(Math.round(d.price * 100))}{d.food_cost !== null ? ` · costs ${money(Math.round(d.food_cost * 100))}${d.food_cost_source === 'recipe' ? ' from the recipe' : ', typed by hand'}` : ''}
          </span>
        </span>
        <CostPill pct={d.cost_pct} />
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
    </li>
  );
}

/** One dish's recipe: its yield and lines, and what each of its options uses. */
function RecipeDialog({ dish, onClose }: { dish: RecipeDish | null; onClose: () => void }) {
  const ingredients = useIngredients();
  const recipe = useRecipe(dish?.menu_item_id ?? null);
  const options = useDishOptions(dish?.menu_item_id ?? null);
  const { run, pending } = useInventoryWrite();
  const intent = useIntent();
  const list = React.useMemo(() => ingredients.data?.ingredients ?? [], [ingredients.data]);
  const byId = React.useMemo(() => new Map(list.map((i) => [i.id, i])), [list]);
  const [portions, setPortions] = React.useState('1');
  const [lines, setLines] = React.useState<LineDraft[]>([]);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [tried, setTried] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);
  const [optionFor, setOptionFor] = React.useState<DishOption | null>(null);
  const next = React.useRef(1);
  const loadedFor = React.useRef<string | null>(null);

  // Start from the saved recipe, once per dish opened.
  React.useEffect(() => {
    if (!dish) { loadedFor.current = null; return; }
    if (!recipe.data || loadedFor.current === dish.menu_item_id) return;
    loadedFor.current = dish.menu_item_id;
    setPortions(formatQuantity(recipe.data.portions, 3));
    setLines(recipe.data.lines.map((l) => toDraft(l, next.current++)));
    setServerError(null);
    setTried(false);
  }, [dish, recipe.data]);

  const parsedPortions = parseNumber(portions);
  const read = readLines(lines, byId, false);
  const shownLines = 'lines' in read ? read.lines : [];
  const costMinor = recipeCostMinor(shownLines, byId, parsedPortions && parsedPortions > 0 ? parsedPortions : 1);
  const costMajor = Math.round(costMinor) / 100;
  const share = dish && shownLines.length && dish.net_price > 0 ? Math.round((costMajor / dish.net_price) * 1000) / 10 : null;
  const problem = tried ? ('problem' in read ? read.problem : parsedPortions === null || parsedPortions <= 0 || parsedPortions > 1000 ? 'The recipe makes between 0 and 1000 portions.' : null) : null;

  const set = (key: number, patch: Partial<LineDraft>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const add = () => setLines((ls) => [...ls, { key: next.current++, ingredient_id: '', quantity: '', unit: 'g', waste: '', replaces: '' }]);

  const save = async (removeAll: boolean) => {
    if (!dish) return;
    setServerError(null);
    setTried(true);
    let body: { menu_item_id: string; portions: number; lines: RecipeLine[] };
    if (removeAll) {
      body = { menu_item_id: dish.menu_item_id, portions: 1, lines: [] };
    } else {
      if ('problem' in read || parsedPortions === null || parsedPortions <= 0 || parsedPortions > 1000) return;
      body = { menu_item_id: dish.menu_item_id, portions: parsedPortions, lines: read.lines };
    }
    const key = intent.keyFor(body);
    try {
      await run(() => saveRecipeCall(body, key));
      intent.done();
      toast.success(removeAll ? `The recipe of ${dish.name} is removed.` : `The recipe of ${dish.name} is saved.`);
      onClose();
    } catch (e) {
      setServerError(errorText(e));
    }
  };

  const optionsList = options.data ?? [];
  const dishLines = shownLines;

  return (
    <>
      <FormDialog
        open={!!dish}
        onOpenChange={(o) => { if (!o) onClose(); }}
        title={dish ? `Recipe: ${dish.name}` : 'Recipe'}
        description="What one portion uses. Each sale takes it out of stock; the food cost follows your average purchase cost."
        wide
        footer={(
          <FooterButtons error={serverError ? `Could not save: ${serverError}` : problem}>
            {dish?.has_recipe && <Button variant="ghost" className="min-h-[44px] text-destructive hover:text-destructive sm:me-auto" onClick={() => setRemoving(true)} disabled={pending}>Remove the recipe</Button>}
            <Button variant="outline" className="min-h-[44px]" onClick={onClose} disabled={pending}>Cancel</Button>
            <Button className="min-h-[44px] gap-2 sm:min-w-[140px]" onClick={() => { void save(false); }} disabled={pending || lines.length === 0}><Busy busy={pending}>{serverError ? 'Try again' : 'Save recipe'}</Busy></Button>
          </FooterButtons>
        )}
      >
        <div className="space-y-5 px-5 pb-8 pt-5">
          {recipe.isError || ingredients.isError ? <ErrorNote>Could not load the recipe: {errorText(recipe.error ?? ingredients.error)}</ErrorNote> : null}
          {list.length === 0 && !ingredients.isLoading && (
            <ErrorNote>Add your ingredients first (Inventory → Ingredients), then come back to write the recipe.</ErrorNote>
          )}

          <div className="rounded-xl bg-muted/50 px-4 py-3 text-sm font-sans" aria-live="polite" data-testid="recipe-cost">
            <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <span className="text-muted-foreground">Cost of one portion</span>
              <span className="text-lg font-semibold tabular-nums">{shownLines.length ? money(Math.round(costMinor)) : '–'}</span>
            </p>
            <p className="mt-0.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>Price {money(Math.round((dish?.price ?? 0) * 100))}, {money(Math.round((dish?.net_price ?? 0) * 100))} without VAT</span>
              {share !== null && <CostPill pct={share} />}
            </p>
          </div>

          <Field label="This recipe makes (portions)" htmlFor="recipe-portions" help="A pot of soup for 20 bowls: 20. Quantities below are for all of them.">
            <Input id="recipe-portions" inputMode="decimal" value={portions} onChange={(e) => setPortions(e.target.value)} className={cn(INPUT, 'w-32 tabular-nums')} />
          </Field>

          <fieldset className="space-y-3">
            <legend className="text-[13px] font-sans font-medium">Ingredients</legend>
            {lines.length === 0 && <p className="text-sm font-sans text-muted-foreground">Nothing yet. Add what goes into the dish.</p>}
            {lines.map((l, idx) => {
              const ing = byId.get(l.ingredient_id);
              const lineCost = ing && parseNumber(l.quantity) ? lineCostMinor({ quantity: parseNumber(l.quantity) as number, unit: l.unit, waste_pct: parseNumber(l.waste) ?? 0 }, ing) : 0;
              return (
                <div key={l.key} className="space-y-2 rounded-xl border border-border/70 p-3" data-recipe-line={idx}>
                  <div className="flex gap-2">
                    <IngredientSelect label={`Ingredient ${idx + 1}`} ingredients={list} value={l.ingredient_id} exclude={lines.map((x) => x.ingredient_id)} className="min-w-0 flex-1"
                      onChange={(id) => set(l.key, { ingredient_id: id, unit: unitFor(byId.get(id), l.unit) })} />
                    <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground" aria-label={`Remove line ${idx + 1}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><X className="h-4 w-4" aria-hidden /></Button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Input inputMode="decimal" aria-label={`Quantity ${idx + 1}`} placeholder="How much" value={l.quantity} onChange={(e) => set(l.key, { quantity: e.target.value })} className="h-11 w-28 text-base tabular-nums md:h-10 md:text-sm" />
                    <UnitSelect label={`Unit ${idx + 1}`} ingredientUnit={ing?.unit ?? null} value={l.unit} onChange={(u) => set(l.key, { unit: u })} className="w-40 flex-1" />
                    <Input inputMode="decimal" aria-label={`Waste ${idx + 1}, percent`} placeholder="Waste %" value={l.waste} onChange={(e) => set(l.key, { waste: e.target.value })} className="h-11 w-24 text-base tabular-nums md:h-10 md:text-sm" />
                  </div>
                  {ing && <p className="text-xs font-sans text-muted-foreground">{unitCost(ing.cost_minor)} per {ing.unit === 'piece' ? 'piece' : ing.unit}{lineCost ? ` · this line ${money(Math.round(lineCost / (parsedPortions && parsedPortions > 0 ? parsedPortions : 1)))} a portion` : ''}</p>}
                </div>
              );
            })}
            <Button variant="outline" className="min-h-[44px] gap-1.5" onClick={add}><Plus className="h-4 w-4" aria-hidden />Add ingredient</Button>
          </fieldset>

          {optionsList.length > 0 && (
            <section aria-labelledby="recipe-options" className="space-y-2">
              <div>
                <h3 id="recipe-options" className="font-serif text-base font-semibold">Options</h3>
                <p className="text-xs font-sans text-muted-foreground">What a choice adds or replaces. Saved on its own, apart from the recipe above.</p>
              </div>
              <ul className="divide-y divide-border/70 rounded-xl border border-border/70">
                {optionsList.map((o) => (
                  <li key={o.option_id} className="flex items-center gap-3 px-4 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-sans font-semibold">{o.group_name}: {o.name}{o.is_default && <Pill className="ms-2">Comes with it</Pill>}</p>
                      <p className="text-xs font-sans text-muted-foreground">{optionSummary(o.lines, byId)}</p>
                    </div>
                    <Button variant="outline" className="min-h-[44px] shrink-0 px-3" onClick={() => setOptionFor(o)} aria-label={`What ${o.name} uses`}>{o.lines.length ? 'Edit' : 'Set'}</Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </FormDialog>

      <AlertDialog open={removing} onOpenChange={setRemoving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the recipe of {dish?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Sales stop taking its ingredients out of stock. The food cost stays as it was, as a cost you can change by hand again.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-[44px]">Keep it</AlertDialogCancel>
            <AlertDialogAction className="min-h-[44px] bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => { void save(true); }}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <OptionDialog option={optionFor} dishName={dish?.name ?? ''} ingredients={list} dishLines={dishLines} onClose={() => setOptionFor(null)} />
    </>
  );
}

const unitFor = (ingredient: Ingredient | undefined, current: Unit): Unit => {
  if (!ingredient) return current;
  const kinds: Unit[] = ingredient.unit === 'kg' || ingredient.unit === 'g' ? ['g', 'kg'] : ingredient.unit === 'l' || ingredient.unit === 'ml' ? ['ml', 'l'] : ['piece'];
  return kinds.includes(current) ? current : kinds[0];
};

/** "Adds 7 g Coffee beans" / "200 ml Oat milk instead of Cow milk". */
function optionSummary(lines: readonly RecipeLine[], byId: ReadonlyMap<string, Ingredient>): string {
  if (lines.length === 0) return 'Uses nothing extra.';
  return lines.map((l) => {
    const name = byId.get(l.ingredient_id)?.name ?? 'an ingredient';
    const what = withUnit(l.quantity, l.unit);
    return l.replaces_ingredient_id ? `${what} ${name} instead of ${byId.get(l.replaces_ingredient_id)?.name ?? 'an ingredient'}` : `adds ${what} ${name}`;
  }).join(' · ');
}

/** What an option uses: lines that add an ingredient, or take the place of one of the dish's own. */
function OptionDialog({ option, dishName, ingredients, dishLines, onClose }: {
  option: DishOption | null; dishName: string; ingredients: readonly Ingredient[]; dishLines: readonly RecipeLine[]; onClose: () => void;
}) {
  const { run, pending } = useInventoryWrite();
  const intent = useIntent();
  const byId = React.useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients]);
  const [lines, setLines] = React.useState<LineDraft[]>([]);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [tried, setTried] = React.useState(false);
  const next = React.useRef(1);
  React.useEffect(() => {
    if (!option) return;
    setLines(option.lines.map((l) => toDraft(l, next.current++)));
    setServerError(null);
    setTried(false);
  }, [option]);

  const read = readLines(lines, byId, true);
  const problem = tried && 'problem' in read ? read.problem : null;
  const set = (key: number, patch: Partial<LineDraft>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const replaceable = dishLines.map((l) => byId.get(l.ingredient_id)).filter((i): i is Ingredient => !!i);

  const save = async () => {
    if (!option) return;
    setServerError(null);
    setTried(true);
    if ('problem' in read) return;
    const body = { option_id: option.option_id, lines: read.lines };
    const key = intent.keyFor(body);
    try {
      await run(() => saveOptionRecipeCall(body, key));
      intent.done();
      toast.success(`What ${option.name} uses is saved.`);
      onClose();
    } catch (e) {
      setServerError(errorText(e));
    }
  };

  return (
    <FormDialog
      open={!!option}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title={option ? `${option.name}: what it uses` : 'Option'}
      description={`Per ${option?.name ?? 'option'} ordered on ${dishName}. It can add an ingredient or take the place of one the dish already uses.`}
      footer={(
        <FooterButtons error={serverError ? `Could not save: ${serverError}` : problem}>
          <Button variant="outline" className="min-h-[44px]" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button className="min-h-[44px] gap-2 sm:min-w-[140px]" onClick={() => { void save(); }} disabled={pending}><Busy busy={pending}>{serverError ? 'Try again' : 'Save'}</Busy></Button>
        </FooterButtons>
      )}
    >
      <div className="space-y-3 px-5 pb-8 pt-5">
        {lines.length === 0 && <p className="text-sm font-sans text-muted-foreground">It uses nothing extra. Add a line if it does.</p>}
        {lines.map((l, idx) => {
          const ing = byId.get(l.ingredient_id);
          return (
            <div key={l.key} className="space-y-2 rounded-xl border border-border/70 p-3" data-option-line={idx}>
              <div className="flex gap-2">
                <IngredientSelect label={`Ingredient ${idx + 1}`} ingredients={ingredients} value={l.ingredient_id} exclude={lines.map((x) => x.ingredient_id)} className="min-w-0 flex-1"
                  onChange={(id) => set(l.key, { ingredient_id: id, unit: unitFor(byId.get(id), l.unit) })} />
                <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground" aria-label={`Remove line ${idx + 1}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><X className="h-4 w-4" aria-hidden /></Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Input inputMode="decimal" aria-label={`Quantity ${idx + 1}`} placeholder="How much" value={l.quantity} onChange={(e) => set(l.key, { quantity: e.target.value })} className="h-11 w-28 text-base tabular-nums md:h-10 md:text-sm" />
                <UnitSelect label={`Unit ${idx + 1}`} ingredientUnit={ing?.unit ?? null} value={l.unit} onChange={(u) => set(l.key, { unit: u })} className="w-40 flex-1" />
                <Input inputMode="decimal" aria-label={`Waste ${idx + 1}, percent`} placeholder="Waste %" value={l.waste} onChange={(e) => set(l.key, { waste: e.target.value })} className="h-11 w-24 text-base tabular-nums md:h-10 md:text-sm" />
              </div>
              <label className="block text-xs font-sans text-muted-foreground">
                Instead of
                <select aria-label={`Instead of, line ${idx + 1}`} className={cn(SELECT, 'mt-1')} value={l.replaces} onChange={(e) => set(l.key, { replaces: e.target.value })}>
                  <option value="">Nothing: it is added to the dish</option>
                  {replaceable.filter((r) => r.id !== l.ingredient_id).map((r) => <option key={r.id} value={r.id}>{r.name} (the dish’s own)</option>)}
                </select>
              </label>
            </div>
          );
        })}
        <Button variant="outline" className="min-h-[44px] gap-1.5" onClick={() => setLines((ls) => [...ls, { key: next.current++, ingredient_id: '', quantity: '', unit: 'g', waste: '', replaces: '' }])}><Plus className="h-4 w-4" aria-hidden />Add a line</Button>
        {replaceable.length === 0 && <p className="text-xs font-sans text-muted-foreground">To replace an ingredient, first save the dish’s own recipe with it.</p>}
      </div>
    </FormDialog>
  );
}
