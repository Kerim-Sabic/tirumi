/**
 * Component tests for Admin → Inventory: the tabs as a person uses them, with the api layer replaced by a small
 * in-memory stand-in. What is checked is what the screens send (the body and the idempotency key) and what they
 * refuse to send, not the database (that is supabase/tests/i2-inventory.test.ts).
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Count, FoodCostDish, Ingredient, Receipt, RecipeDish } from './model';

const h = vi.hoisted(() => ({
  keys: 0,
  calls: [] as { fn: string; args: unknown[] }[],
  ingredients: [] as Ingredient[],
  locations: [] as { id: string; name: string; sort_order: number; is_active: boolean }[],
  suppliers: [] as { id: string; name: string; contact: string | null; note: string | null; is_active: boolean }[],
  receipts: [] as unknown[],
  receiptLines: [] as unknown[],
  counts: [] as unknown[],
  count: null as unknown,
  recipes: [] as RecipeDish[],
  recipe: null as unknown,
  foodCost: null as unknown,
  fail: null as string | null,
}));

const { ok, record } = vi.hoisted(() => ({
  ok: <T,>(data: T) => ({ data, isLoading: false, isError: false, error: null, refetch: () => Promise.resolve({ data }) }),
  record: (fn: string) => vi.fn(async (...args: unknown[]) => {
    h.calls.push({ fn, args });
    if (h.fail) throw new Error(h.fail);
    return { id: `${fn}-id`, gross_minor: 0, ...(typeof args[0] === 'object' && args[0] ? args[0] : {}) };
  }),
}));


vi.mock('./api', () => ({
  newKey: () => `key-${(h.keys += 1)}`,
  useInventoryWrite: () => ({ run: <T,>(fn: () => Promise<T>) => fn(), pending: false }),
  useIngredients: () => ok({ currency: 'KM', ingredients: h.ingredients, total_value_minor: 0 }),
  useStockReport: () => ok({ currency: 'KM', ingredients: h.ingredients, total_value_minor: 0 }),
  useOverview: () => ok(null),
  useLocations: () => ok(h.locations),
  useSuppliers: () => ok(h.suppliers),
  useSettings: () => ok({ sold_out_on_ingredient: false, cost_basis: 'net' }),
  useWriteOffs: () => ok([]),
  useStockCard: () => ok(null),
  useRecipes: () => ok({ currency: 'KM', dishes: h.recipes }),
  useRecipe: (dish: string | null) => (dish ? ok(h.recipe) : { ...ok(undefined), data: undefined }),
  useDishOptions: () => ok([]),
  useReceipts: () => ok(h.receipts),
  useReceiptLines: (id: string | null) => (id ? ok(h.receiptLines) : { ...ok(undefined), data: undefined }),
  useCounts: () => ok(h.counts),
  useCount: (id: string | null) => (id ? ok(h.count) : { ...ok(undefined), data: undefined }),
  useFoodCost: () => ok(h.foodCost),
  useConsumption: () => ok({ currency: 'KM', from: '2026-12-01', to: '2026-12-07', ingredients: [] }),
  saveIngredient: record('saveIngredient'),
  saveLocation: record('saveLocation'),
  saveSupplier: record('saveSupplier'),
  saveSettings: record('saveSettings'),
  saveRecipe: record('saveRecipe'),
  saveOptionRecipe: record('saveOptionRecipe'),
  saveReceipt: record('saveReceipt'),
  postReceipt: record('postReceipt'),
  deleteReceipt: record('deleteReceipt'),
  reverseReceipt: record('reverseReceipt'),
  fetchReceiptLines: vi.fn(async () => h.receiptLines),
  startCount: record('startCount'),
  saveCountLines: record('saveCountLines'),
  postCount: record('postCount'),
  cancelCount: record('cancelCount'),
  writeOff: record('writeOff'),
  exportCsv: vi.fn(async () => 'a;b\n'),
  downloadCsv: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import IngredientsTab from './IngredientsTab';
import RecipesTab from './RecipesTab';
import GoodsInTab from './GoodsInTab';
import CountsTab from './CountsTab';
import StockTab from './StockTab';
import ReportsTab from './ReportsTab';
import { downloadCsv, exportCsv } from './api';

// jsdom has no layout: dialogs and lists scroll things into view.
Element.prototype.scrollIntoView ??= vi.fn();

const ing = (over: Partial<Ingredient> & Pick<Ingredient, 'id' | 'name' | 'unit'>): Ingredient => ({
  is_active: true, location_id: null, location_name: null, supplier_id: null, supplier_name: null, on_hand: 0, cost_minor: 0, value_minor: 0,
  low_threshold: null, low: false, negative: false, shelf_order: 0, ...over,
});

const BEANS = ing({ id: 'i-beans', name: 'Coffee beans', unit: 'kg', on_hand: 12.5, cost_minor: 2800, value_minor: 35000, location_id: 'l-bar', location_name: 'Bar', supplier_id: 's-kp', supplier_name: 'Kafa Plus' });
const MILK = ing({ id: 'i-milk', name: 'Cow milk', unit: 'l', on_hand: 3, cost_minor: 190, value_minor: 570, low_threshold: 5, low: true, location_id: 'l-bar', location_name: 'Bar' });
const BUN = ing({ id: 'i-bun', name: 'Burger bun', unit: 'piece', on_hand: -4, cost_minor: 45, negative: true, location_id: 'l-kitchen', location_name: 'Kitchen' });

const dish = (over: Partial<RecipeDish> & Pick<RecipeDish, 'menu_item_id' | 'name'>): RecipeDish => ({
  category: 'Coffee & Tea', section: 'drinks', price: 3.5, net_price: 2.99, food_cost: null, food_cost_source: 'manual', has_recipe: false, lines: 0, cost_pct: null, ...over,
});

beforeEach(() => {
  h.keys = 0;
  h.calls = [];
  h.fail = null;
  h.ingredients = [BEANS, MILK, BUN];
  h.locations = [{ id: 'l-bar', name: 'Bar', sort_order: 1, is_active: true }, { id: 'l-kitchen', name: 'Kitchen', sort_order: 2, is_active: true }];
  h.suppliers = [{ id: 's-kp', name: 'Kafa Plus', contact: null, note: null, is_active: true }];
  h.receipts = [];
  h.receiptLines = [];
  h.counts = [];
  h.count = null;
  h.recipes = [];
  h.recipe = null;
  h.foodCost = null;
});
afterEach(() => { vi.clearAllMocks(); });

const sent = (fn: string) => h.calls.filter((c) => c.fn === fn);

// ------------------------------------------------------------------ stock

describe('the stock list', () => {
  it('shows what is low or below zero, and filters to those', () => {
    render(<StockTab onOpen={vi.fn()} />);
    const list = screen.getByTestId('stock-list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(within(within(list).getByText('Cow milk').closest('li') as HTMLElement).getByText('Low')).toBeInTheDocument();
    expect(within(within(list).getByText('Burger bun').closest('li') as HTMLElement).getByText('Below zero')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Low or below zero' }));
    const filtered = within(screen.getByTestId('stock-list')).getAllByRole('listitem');
    expect(filtered.map((li) => li.getAttribute('data-stock-row'))).toEqual(['Cow milk', 'Burger bun']);
  });

  it('says it is stock records for your own control, never an accounting system', () => {
    render(<StockTab onOpen={vi.fn()} />);
    expect(screen.getByText(/Stock records for your own control; your accountant keeps the books\./)).toBeInTheDocument();
    expect(screen.queryByText(/accounting system/i)).toBeNull();
  });

  it('sends a new user to add ingredients when there are none', () => {
    h.ingredients = [];
    const onOpen = vi.fn();
    render(<StockTab onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add ingredients' }));
    expect(onOpen).toHaveBeenCalledWith('ingredients');
  });
});

// ------------------------------------------------------------ ingredients

describe('ingredients', () => {
  it('finds an ingredient by name, ignoring accents and case', () => {
    h.ingredients = [BEANS, ing({ id: 'i-cevapi', name: 'Ćevapi mix', unit: 'kg' })];
    render(<IngredientsTab />);
    fireEvent.change(screen.getByLabelText('Find an ingredient'), { target: { value: 'cevap' } });
    expect(within(screen.getByTestId('ingredient-list')).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('Ćevapi mix')).toBeInTheDocument();
  });

  it('says what to fix instead of saving, then saves one ingredient with one key', async () => {
    render(<IngredientsTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Add ingredient' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add ingredient' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText(/name/i, { selector: 'p' })).toBeInTheDocument();
    expect(sent('saveIngredient')).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Oat milk' } });
    fireEvent.change(within(dialog).getByLabelText('Counted in'), { target: { value: 'l' } });
    fireEvent.change(within(dialog).getByLabelText(/Average cost per l/), { target: { value: '3,40' } });
    fireEvent.change(within(dialog).getByLabelText('Kept in'), { target: { value: 'l-bar' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(sent('saveIngredient')).toHaveLength(1));
    const [body, key] = sent('saveIngredient')[0].args as [Record<string, unknown>, string];
    expect(body).toMatchObject({ name: 'Oat milk', unit: 'l', cost_minor: 340, location_id: 'l-bar', supplier_id: null, is_active: true });
    expect(key).toBe('key-1');
  });

  it('keeps the same key when the same save is retried after a failure, and a new one when it changed', async () => {
    h.fail = 'The server is busy';
    render(<IngredientsTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Add ingredient' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add ingredient' });
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Sugar' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent('saveIngredient')).toHaveLength(1));
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(sent('saveIngredient')).toHaveLength(2));
    expect(sent('saveIngredient')[1].args[1]).toBe(sent('saveIngredient')[0].args[1]);

    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Brown sugar' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(sent('saveIngredient')).toHaveLength(3));
    expect(sent('saveIngredient')[2].args[1]).not.toBe(sent('saveIngredient')[0].args[1]);
  });
});

// ---------------------------------------------------------------- recipes

describe('recipes', () => {
  beforeEach(() => {
    h.recipes = [dish({ menu_item_id: 'm-cap', name: 'Cappuccino', price: 3.5, net_price: 2.99 })];
    h.recipe = { menu_item_id: 'm-cap', portions: 1, note: null, food_cost: null, food_cost_source: 'manual', cost_minor: null, lines: [] };
  });

  it('previews the cost of a portion as lines are typed, and saves them in the unit they were typed in', async () => {
    render(<RecipesTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Add the recipe of Cappuccino' }));
    const dialog = await screen.findByRole('dialog', { name: 'Recipe: Cappuccino' });
    expect(within(dialog).getByTestId('recipe-cost')).toHaveTextContent('–');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Add ingredient' }));
    fireEvent.change(within(dialog).getByLabelText('Ingredient 1'), { target: { value: 'i-beans' } });
    fireEvent.change(within(dialog).getByLabelText('Quantity 1'), { target: { value: '18' } });
    // 18 g of coffee at 28.00 KM a kilogram is 0.504 KM, shown as 0.50 KM.
    await waitFor(() => expect(within(dialog).getByTestId('recipe-cost')).toHaveTextContent('0.50 KM'));

    fireEvent.click(within(dialog).getByRole('button', { name: 'Save recipe' }));
    await waitFor(() => expect(sent('saveRecipe')).toHaveLength(1));
    const [body, key] = sent('saveRecipe')[0].args as [{ menu_item_id: string; portions: number; lines: Record<string, unknown>[] }, string];
    expect(body.menu_item_id).toBe('m-cap');
    expect(body.portions).toBe(1);
    expect(body.lines).toEqual([expect.objectContaining({ ingredient_id: 'i-beans', quantity: 18, unit: 'g', waste_pct: 0 })]);
    expect(key).toMatch(/^key-/);
  });

  it('refuses a line with no quantity instead of saving it', async () => {
    render(<RecipesTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Add the recipe of Cappuccino' }));
    const dialog = await screen.findByRole('dialog', { name: 'Recipe: Cappuccino' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add ingredient' }));
    fireEvent.change(within(dialog).getByLabelText('Ingredient 1'), { target: { value: 'i-beans' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save recipe' }));
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(sent('saveRecipe')).toHaveLength(0);
  });
});

// --------------------------------------------------------------- goods in

describe('goods in', () => {
  it('asks for a document number and a line before posting, then saves the draft and posts it, in that order', async () => {
    render(<GoodsInTab />);
    fireEvent.click(screen.getByRole('button', { name: 'New goods-in' }));
    const dialog = await screen.findByRole('dialog', { name: 'New goods-in' });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Post goods-in' }));
    expect((await within(dialog).findAllByRole('alert')).length).toBeGreaterThan(0);
    expect(sent('saveReceipt')).toHaveLength(0);
    expect(screen.queryByRole('alertdialog')).toBeNull();

    fireEvent.change(within(dialog).getByLabelText('Supplier'), { target: { value: 's-kp' } });
    fireEvent.change(within(dialog).getByLabelText('Document number'), { target: { value: 'KP-2501' } });
    fireEvent.change(within(dialog).getByLabelText('Ingredient 1'), { target: { value: 'i-beans' } });
    fireEvent.change(within(dialog).getByLabelText('Quantity 1'), { target: { value: '5' } });
    fireEvent.change(within(dialog).getByLabelText('Price per unit 1'), { target: { value: '34' } });
    // 5 kg at 34.00 KM is 170.00 KM without VAT, 28.90 KM of VAT at 17 %, 198.90 KM in all.
    expect(within(dialog).getByTestId('goods-totals')).toHaveTextContent('170.00 KM');
    expect(within(dialog).getByTestId('goods-totals')).toHaveTextContent('28.90 KM');
    expect(within(dialog).getByTestId('goods-totals')).toHaveTextContent('198.90 KM');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Post goods-in' }));
    const confirm = await screen.findByRole('alertdialog');
    expect(confirm).toHaveTextContent('Post KP-2501?');
    expect(sent('postReceipt')).toHaveLength(0);
    fireEvent.click(within(confirm).getByRole('button', { name: 'Post it' }));

    await waitFor(() => expect(sent('postReceipt')).toHaveLength(1));
    expect(h.calls.map((c) => c.fn)).toEqual(['saveReceipt', 'postReceipt']);
    const [receipt] = sent('saveReceipt')[0].args as [Record<string, unknown>];
    expect(receipt).toMatchObject({
      supplier_id: 's-kp', document_number: 'KP-2501',
      lines: [{ ingredient_id: 'i-beans', quantity: 5, unit: 'kg', unit_cost_minor: 3400, vat_rate_bp: 1700 }],
    });
    expect(sent('postReceipt')[0].args[0]).toBe('saveReceipt-id');
  });

  it('never offers to edit a posted document, only to reverse it, and asks why', async () => {
    const posted: Omit<Receipt, 'lines'> = {
      id: 'r-1', supplier_id: 's-kp', supplier_name: 'Kafa Plus', document_number: 'KP-2418', document_date: '2026-11-06', kind: 'receipt', status: 'posted',
      reversal_of: null, reversed_by: null, reason: null, note: null, net_minor: 17000, vat_minor: 2890, gross_minor: 19890, posted_at: '2026-11-06T09:00:00Z',
    };
    h.receipts = [posted];
    h.receiptLines = [{ id: 'rl-1', ingredient_id: 'i-beans', ingredient_name: 'Coffee beans', quantity: 5, unit: 'kg', unit_cost_minor: 3400, vat_rate_bp: 1700, net_minor: 17000, vat_minor: 2890, gross_minor: 19890 }];
    render(<GoodsInTab />);
    fireEvent.click(screen.getByRole('button', { name: /^Open KP-2418/ }));
    const dialog = await screen.findByRole('dialog', { name: 'KP-2418' });
    expect(within(dialog).queryByRole('button', { name: /save/i })).toBeNull();
    expect(within(dialog).getByTestId('receipt-lines')).toHaveTextContent('5 kg at 34.00 KM per kg');

    fireEvent.click(within(dialog).getByRole('button', { name: /Reverse…/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reverse it' }));
    expect(await within(dialog).findByText('Say why you are reversing it.')).toBeInTheDocument();
    expect(sent('reverseReceipt')).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText('Why are you reversing it?'), { target: { value: 'Delivered to the wrong restaurant' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reverse it' }));
    await waitFor(() => expect(sent('reverseReceipt')).toHaveLength(1));
    expect(sent('reverseReceipt')[0].args.slice(0, 2)).toEqual(['r-1', 'Delivered to the wrong restaurant']);
  });
});

// ----------------------------------------------------------------- counts

describe('counts', () => {
  const openCount = (): Count => ({
    id: 'c-1', status: 'open', name: null, location_id: 'l-bar', location_name: 'Bar', business_day: '2026-12-04', started_at: '2026-12-04T08:00:00Z', posted_at: null,
    counted_lines: 0, total_lines: 2, lines_counted: null, shortage_minor: null, surplus_minor: null, uncounted: null,
    lines: [
      { ingredient_id: 'i-beans', name: 'Coffee beans', unit: 'kg', location_name: 'Bar', expected: 12.5, counted: null, difference: null, difference_minor: null },
      { ingredient_id: 'i-milk', name: 'Cow milk', unit: 'l', location_name: 'Bar', expected: 30, counted: null, difference: null, difference_minor: null },
    ],
  });

  it('starts a count of one place', async () => {
    render(<CountsTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Start a count' }));
    const dialog = await screen.findByRole('dialog', { name: 'Start a count' });
    fireEvent.change(within(dialog).getByLabelText('What are you counting'), { target: { value: 'l-bar' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Start counting' }));
    await waitFor(() => expect(sent('startCount')).toHaveLength(1));
    expect(sent('startCount')[0].args[0]).toBe('l-bar');
  });

  it('shows what the books say next to each box, the difference as it is typed, and saves what was typed when leaving the box', async () => {
    h.count = openCount();
    h.counts = [{ id: 'c-1', status: 'open', name: null, location_id: 'l-bar', business_day: '2026-12-04', started_at: '2026-12-04T08:00:00Z', posted_at: null }];
    render(<CountsTab />);
    fireEvent.click(screen.getByRole('button', { name: /Continue counting/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Count of Bar' });
    const rows = within(dialog).getByTestId('count-lines');
    const beans = within(rows).getByLabelText(/^Coffee beans/);
    expect(within(dialog).getByText(/Books say 12\.5 kg/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Review and post' })).toBeDisabled();

    fireEvent.change(beans, { target: { value: '11,8' } });
    expect(await within(dialog).findByText('Short 0.7 kg')).toBeInTheDocument();
    expect(within(dialog).getByTestId('count-progress')).toHaveTextContent('1 of 2 counted');
    fireEvent.blur(beans);
    await waitFor(() => expect(sent('saveCountLines')).toHaveLength(1));
    expect(sent('saveCountLines')[0].args[0]).toBe('c-1');
    expect(sent('saveCountLines')[0].args[1]).toEqual([{ ingredient_id: 'i-beans', counted: 11.8, unit: 'kg' }]);
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Review and post' })).toBeEnabled());
  });

  it('refuses a quantity that is not a number, in the box, before anything is posted', async () => {
    h.count = openCount();
    h.counts = [{ id: 'c-1', status: 'open', name: null, location_id: 'l-bar', business_day: '2026-12-04', started_at: '2026-12-04T08:00:00Z', posted_at: null }];
    render(<CountsTab />);
    fireEvent.click(screen.getByRole('button', { name: /Continue counting/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Count of Bar' });
    fireEvent.change(within(dialog).getByLabelText(/^Cow milk/), { target: { value: 'a lot' } });
    expect(await within(dialog).findByText('Enter a number, like 4 or 4,5.')).toBeInTheDocument();
    expect(sent('postCount')).toHaveLength(0);
  });

  it('posts a reviewed count: the review shows the shortage, and nothing is posted until the button is pressed', async () => {
    const counted = openCount();
    counted.lines[0] = { ...counted.lines[0], counted: 11.8, difference: -0.7, difference_minor: -1960 };
    counted.counted_lines = 1;
    h.count = counted;
    h.counts = [{ id: 'c-1', status: 'open', name: null, location_id: 'l-bar', business_day: '2026-12-04', started_at: '2026-12-04T08:00:00Z', posted_at: null }];
    render(<CountsTab />);
    fireEvent.click(screen.getByRole('button', { name: /Continue counting/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Count of Bar' });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Review and post' })).toBeEnabled());
    fireEvent.click(within(dialog).getByRole('button', { name: 'Review and post' }));

    const review = await within(dialog).findByTestId('count-review');
    expect(review).toHaveTextContent('Short (manjak)');
    expect(review).toHaveTextContent('19.60 KM');
    expect(review).toHaveTextContent('1 ingredient was not counted');
    expect(sent('postCount')).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Post the count' }));
    await waitFor(() => expect(sent('postCount')).toHaveLength(1));
    expect(sent('postCount')[0].args.slice(0, 2)).toEqual(['c-1', 'skip']);
  });
});

// ---------------------------------------------------------------- reports

describe('the food cost report', () => {
  const dishes = (n: number): FoodCostDish[] => Array.from({ length: n }, (_, i) => ({
    menu_item_id: `m-${i}`, name: `Dish ${i + 1}`, category: 'Mains', section: 'food', price: 10, net_price: 8.55, food_cost: 2 + i * 0.1, food_cost_source: 'recipe' as const,
    cost_pct: 20 + i, margin: 6, units: 10, net_sales_minor: 8550, cost_minor: 2000,
  }));

  it('lists the ten dishes that cost the most of their price, and the rest on request', () => {
    h.foodCost = {
      currency: 'KM', days: 28, dishes: dishes(14), categories: [], coverage: { dishes: 14, with_cost: 14, with_recipe: 14 },
      total: { units: 140, net_sales_minor: 119700, cost_minor: 28000, cost_pct: 23.4 },
    };
    render(<ReportsTab />);
    const list = screen.getByTestId('food-cost-dishes');
    expect(within(list).getAllByRole('listitem')).toHaveLength(10);
    // Highest share first: Dish 14 has the highest.
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('Dish 14');
    fireEvent.click(screen.getByRole('button', { name: 'Show all 14 dishes' }));
    expect(within(screen.getByTestId('food-cost-dishes')).getAllByRole('listitem')).toHaveLength(14);
  });

  it('keeps the accountant line and downloads the CSV files for the accountant', async () => {
    h.foodCost = {
      currency: 'KM', days: 28, dishes: [], categories: [], coverage: { dishes: 0, with_cost: 0, with_recipe: 0 },
      total: { units: 0, net_sales_minor: 0, cost_minor: 0, cost_pct: null },
    };
    render(<ReportsTab />);
    expect(screen.getByText(/your accountant keeps the books/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Download Stock list as CSV' }));
    await waitFor(() => expect(downloadCsv).toHaveBeenCalledTimes(1));
    expect(exportCsv).toHaveBeenCalledWith('stock_list', null, null);
    expect(vi.mocked(downloadCsv).mock.calls[0][0]).toMatch(/^tirumi-stock-list-\d{4}-\d{2}-\d{2}\.csv$/);

    fireEvent.click(screen.getByRole('button', { name: 'Download Goods in as CSV' }));
    await waitFor(() => expect(downloadCsv).toHaveBeenCalledTimes(2));
    expect(vi.mocked(exportCsv).mock.calls[1][0]).toBe('goods_in');
    expect(vi.mocked(exportCsv).mock.calls[1][1]).toMatch(/^\d{4}-\d{2}-01$/);
  });
});
