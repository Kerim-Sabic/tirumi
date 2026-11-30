import type { Page, Route } from '@playwright/test';

/**
 * Inventory (phase 2, workstream I2) for the e2e suite: a small in-memory stand-in for the database's inventory
 * functions and tables, so a spec can add an ingredient, write a recipe, post a goods-in and enter a count and
 * see the screens follow what the "server" holds. Shapes follow supabase/migrations/20261221*_inventory_*.sql as
 * src/features/inventory/model.ts reads them. The real arithmetic is tested against Postgres
 * (supabase/tests/i2-inventory.test.ts); the stand-in only does what the screens need to be driven.
 */

export interface InvIngredient {
  id: string; name: string; unit: 'g' | 'kg' | 'ml' | 'l' | 'piece'; is_active: boolean;
  location_id: string | null; location_name: string | null; supplier_id: string | null; supplier_name: string | null;
  on_hand: number; cost_minor: number; value_minor: number; low_threshold: number | null; low: boolean; negative: boolean; shelf_order: number;
}

export interface InvDish {
  menu_item_id: string; name: string; category: string; section: string; price: number; net_price: number;
  food_cost: number | null; food_cost_source: 'manual' | 'recipe'; has_recipe: boolean; lines: number; cost_pct: number | null;
}

export interface InvCall { fn: string; body: Record<string, unknown> }

interface StoredReceipt {
  id: string; supplier_id: string | null; document_number: string | null; document_date: string; kind: 'receipt'; status: 'draft' | 'posted';
  reversal_of: null; reversed_by: null; reason: null; note: string | null; net_minor: number; vat_minor: number; gross_minor: number;
  posted_at: string | null; created_at: string;
  lines: { id: string; ingredient_id: string; quantity: number; unit: InvIngredient['unit']; unit_cost_minor: number; vat_rate_bp: number; net_minor: number; vat_minor: number; gross_minor: number; sort_order: number }[];
}

interface StoredCount {
  id: string; status: 'open' | 'posted' | 'cancelled'; name: string | null; location_id: string | null; business_day: string;
  started_at: string; posted_at: string | null; counted: Record<string, { counted: number; unit: InvIngredient['unit'] }>; uncounted: 'skip' | 'zero' | null;
  /** What the count found, as it was when posted: a posted count keeps its differences whatever the stock does next. */
  snapshot?: ReturnType<typeof countJson>;
}

export interface InventoryState {
  ingredients: InvIngredient[];
  dishes: InvDish[];
  locations: { id: string; name: string; sort_order: number; is_active: boolean }[];
  suppliers: { id: string; name: string; contact: null; note: null; is_active: boolean }[];
  recipes: Record<string, { portions: number; lines: { ingredient_id: string; quantity: number; unit: InvIngredient['unit']; waste_pct: number; sort_order: number }[] }>;
  receipts: StoredReceipt[];
  counts: StoredCount[];
  /** Every inventory write the screens made, in order. */
  calls: InvCall[];
  seq: number;
}

const ing = (over: Partial<InvIngredient> & Pick<InvIngredient, 'id' | 'name' | 'unit'>): InvIngredient => ({
  is_active: true, location_id: null, location_name: null, supplier_id: null, supplier_name: null, on_hand: 0, cost_minor: 0, value_minor: 0,
  low_threshold: null, low: false, negative: false, shelf_order: 0, ...over,
});

export const BEANS = ing({ id: 'ing-beans', name: 'Coffee beans', unit: 'kg', on_hand: 12.5, cost_minor: 2800, value_minor: 35000, location_id: 'loc-bar', location_name: 'Bar', supplier_id: 'sup-kp', supplier_name: 'Kafa Plus', shelf_order: 1 });
export const MILK = ing({ id: 'ing-milk', name: 'Cow milk', unit: 'l', on_hand: 30, cost_minor: 190, value_minor: 5700, location_id: 'loc-bar', location_name: 'Bar', shelf_order: 2 });
export const BUNS = ing({ id: 'ing-buns', name: 'Burger bun', unit: 'piece', on_hand: 195, cost_minor: 45, value_minor: 8775, location_id: 'loc-kitchen', location_name: 'Kitchen', shelf_order: 1 });

export const inventoryState = (): InventoryState => ({
  ingredients: [{ ...BEANS }, { ...MILK }, { ...BUNS }],
  dishes: [
    { menu_item_id: 'dish-cappuccino', name: 'Cappuccino', category: 'Coffee & Tea', section: 'drinks', price: 3.5, net_price: 2.99, food_cost: null, food_cost_source: 'manual', has_recipe: false, lines: 0, cost_pct: null },
    { menu_item_id: 'dish-burger', name: 'Garden Burger', category: 'Mains', section: 'food', price: 18, net_price: 15.38, food_cost: 4.2, food_cost_source: 'manual', has_recipe: false, lines: 0, cost_pct: 27.3 },
  ],
  locations: [{ id: 'loc-bar', name: 'Bar', sort_order: 1, is_active: true }, { id: 'loc-kitchen', name: 'Kitchen', sort_order: 2, is_active: true }],
  suppliers: [{ id: 'sup-kp', name: 'Kafa Plus', contact: null, note: null, is_active: true }],
  recipes: {},
  receipts: [],
  counts: [],
  calls: [],
  seq: 0,
});

const FACTOR: Record<InvIngredient['unit'], number> = { g: 1, kg: 1000, ml: 1, l: 1000, piece: 1 };
const round = (n: number) => (n < 0 ? -Math.round(-n) : Math.round(n));
const iso = (d = new Date()) => d.toISOString().slice(0, 10);
const reply = (route: Route, body: unknown, status = 200) => route.fulfill({
  status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body),
});

function refresh(i: InvIngredient) {
  i.value_minor = round(Math.max(i.on_hand, 0) * i.cost_minor);
  i.low = i.low_threshold !== null && i.on_hand <= i.low_threshold;
  i.negative = i.on_hand < 0;
}

function countJson(s: InventoryState, c: StoredCount): Record<string, unknown> & { lines: { ingredient_id: string; counted: number | null }[]; lines_counted: number; shortage_minor: number; surplus_minor: number } {
  if (c.snapshot) return c.snapshot;
  const scope = s.ingredients.filter((i) => i.is_active && (c.location_id === null || i.location_id === c.location_id));
  const lines = scope.sort((a, b) => a.shelf_order - b.shelf_order || a.name.localeCompare(b.name)).map((i) => {
    const t = c.counted[i.id];
    const counted = t ? (t.counted * FACTOR[t.unit]) / FACTOR[i.unit] : null;
    const difference = counted === null ? null : counted - i.on_hand;
    return {
      ingredient_id: i.id, name: i.name, unit: i.unit, location_name: i.location_name, expected: i.on_hand, counted, difference,
      difference_minor: difference === null ? null : round(difference * i.cost_minor),
    };
  });
  const counted = lines.filter((l) => l.counted !== null);
  return {
    id: c.id, status: c.status, name: c.name, location_id: c.location_id, location_name: s.locations.find((l) => l.id === c.location_id)?.name ?? null,
    business_day: c.business_day, started_at: c.started_at, posted_at: c.posted_at, counted_lines: counted.length, total_lines: lines.length,
    lines_counted: counted.length,
    shortage_minor: -counted.reduce((sum, l) => sum + Math.min(l.difference_minor ?? 0, 0), 0),
    surplus_minor: counted.reduce((sum, l) => sum + Math.max(l.difference_minor ?? 0, 0), 0),
    uncounted: c.uncounted, lines,
  };
}

/**
 * Answers the inventory functions and tables from `state`. Registered after the staff fixtures' own routes, so it
 * wins (Playwright tries the last registered route first); anything it does not know goes on to them.
 */
export async function installInventoryStubs(page: Page, state: InventoryState) {
  const remember = (fn: string, body: Record<string, unknown>) => state.calls.push({ fn, body });
  const stockReport = (includeInactive: boolean, location: string | null) => {
    const rows = state.ingredients.filter((i) => (includeInactive || i.is_active) && (!location || i.location_id === location));
    return { currency: 'KM', ingredients: rows, total_value_minor: rows.reduce((sum, i) => sum + i.value_minor, 0) };
  };

  await page.route('**/rest/v1/rpc/**', async (route) => {
    const fn = route.request().url().split('/rpc/')[1]?.split('?')[0] ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    switch (fn) {
      case 'admin_inventory_overview':
        return reply(route, {
          currency: 'KM', settings: { sold_out_on_ingredient: false, cost_basis: 'net' }, ingredients: state.ingredients.length,
          stock_value_minor: state.ingredients.reduce((sum, i) => sum + i.value_minor, 0), negative: 0,
          low_count: state.ingredients.filter((i) => i.low).length, low: [], open_counts: state.counts.filter((c) => c.status === 'open').length,
          goods_in_drafts: state.receipts.filter((r) => r.status === 'draft').length, last_count: null,
        });
      case 'admin_stock_report':
        return reply(route, stockReport(body._include_inactive === true, (body._location_id as string | null) ?? null));
      case 'admin_recipes_overview':
        return reply(route, { currency: 'KM', dishes: state.dishes });
      case 'admin_food_cost_report':
        return reply(route, { currency: 'KM', days: 28, dishes: [], categories: [], coverage: { dishes: state.dishes.length, with_cost: 0, with_recipe: 0 }, total: { units: 0, net_sales_minor: 0, cost_minor: 0, cost_pct: null } });
      case 'admin_consumption_report':
        return reply(route, { currency: 'KM', from: body._from, to: body._to, ingredients: [] });

      case 'admin_save_ingredient': {
        remember(fn, body);
        const input = body._ingredient as Record<string, unknown>;
        const existing = state.ingredients.find((i) => i.id === input.id);
        const row = existing ?? ing({ id: `ing-new-${(state.seq += 1)}`, name: String(input.name), unit: input.unit as InvIngredient['unit'] });
        Object.assign(row, {
          name: String(input.name), unit: input.unit, cost_minor: Number(input.cost_minor ?? 0), supplier_id: input.supplier_id ?? null,
          location_id: input.location_id ?? null, low_threshold: input.low_threshold ?? null, shelf_order: Number(input.shelf_order ?? 0), is_active: input.is_active !== false,
        });
        row.location_name = state.locations.find((l) => l.id === row.location_id)?.name ?? null;
        row.supplier_name = state.suppliers.find((s) => s.id === row.supplier_id)?.name ?? null;
        refresh(row);
        if (!existing) state.ingredients.push(row);
        return reply(route, { id: row.id });
      }

      case 'admin_save_recipe': {
        remember(fn, body);
        const recipe = body._recipe as { menu_item_id: string; portions: number; lines: { ingredient_id: string; quantity: number; unit: InvIngredient['unit']; waste_pct: number }[] };
        const dish = state.dishes.find((d) => d.menu_item_id === recipe.menu_item_id);
        state.recipes[recipe.menu_item_id] = { portions: recipe.portions, lines: recipe.lines.map((l, n) => ({ ...l, sort_order: n })) };
        if (dish) {
          const cost = recipe.lines.reduce((sum, l) => {
            const i = state.ingredients.find((x) => x.id === l.ingredient_id);
            return sum + (i ? (l.quantity * FACTOR[l.unit] / FACTOR[i.unit]) * i.cost_minor * (1 + l.waste_pct / 100) : 0);
          }, 0) / recipe.portions;
          dish.has_recipe = recipe.lines.length > 0;
          dish.lines = recipe.lines.length;
          dish.food_cost = recipe.lines.length ? round(cost) / 100 : null;
          dish.food_cost_source = recipe.lines.length ? 'recipe' : 'manual';
          dish.cost_pct = dish.food_cost !== null && dish.net_price > 0 ? Math.round((dish.food_cost / dish.net_price) * 1000) / 10 : null;
        }
        return reply(route, { menu_item_id: recipe.menu_item_id, portions: recipe.portions, lines: recipe.lines });
      }

      case 'admin_save_goods_receipt': {
        remember(fn, body);
        const input = body._receipt as { id?: string; supplier_id: string | null; document_number: string; document_date: string; note: string | null; lines: { ingredient_id: string; quantity: number; unit: InvIngredient['unit']; unit_cost_minor: number; vat_rate_bp: number }[] };
        let net = 0; let vat = 0;
        const lines = input.lines.map((l, n) => {
          const i = state.ingredients.find((x) => x.id === l.ingredient_id);
          const lineNet = round(l.quantity * l.unit_cost_minor);
          const lineVat = round((lineNet * l.vat_rate_bp) / 10000);
          net += lineNet; vat += lineVat;
          return { id: `rl-${(state.seq += 1)}-${i?.id ?? n}`, ...l, net_minor: lineNet, vat_minor: lineVat, gross_minor: lineNet + lineVat, sort_order: n };
        });
        const existing = state.receipts.find((r) => r.id === input.id);
        const row: StoredReceipt = existing ?? { id: `rcp-${(state.seq += 1)}`, kind: 'receipt', reversal_of: null, reversed_by: null, reason: null, posted_at: null, created_at: new Date().toISOString(), status: 'draft', supplier_id: null, document_number: null, document_date: iso(), note: null, net_minor: 0, vat_minor: 0, gross_minor: 0, lines: [] };
        Object.assign(row, { supplier_id: input.supplier_id, document_number: input.document_number, document_date: input.document_date, note: input.note, net_minor: net, vat_minor: vat, gross_minor: net + vat, lines });
        if (!existing) state.receipts.push(row);
        return reply(route, { ...row, supplier_name: null });
      }

      case 'admin_post_goods_receipt': {
        remember(fn, body);
        const r = state.receipts.find((x) => x.id === body._receipt_id);
        if (!r) return reply(route, { message: 'That goods-in does not exist.' }, 400);
        r.status = 'posted';
        r.posted_at = new Date().toISOString();
        for (const l of r.lines) {
          const i = state.ingredients.find((x) => x.id === l.ingredient_id);
          if (!i) continue;
          const qty = (l.quantity * FACTOR[l.unit]) / FACTOR[i.unit];
          const perUnit = (l.unit_cost_minor * FACTOR[i.unit]) / FACTOR[l.unit];
          // Weighted average cost: what was on hand at its cost plus what came in at its price.
          const before = Math.max(i.on_hand, 0);
          i.cost_minor = before + qty > 0 ? (before * i.cost_minor + qty * perUnit) / (before + qty) : perUnit;
          i.on_hand += qty;
          refresh(i);
        }
        return reply(route, { ...r, supplier_name: null });
      }

      case 'admin_start_stock_count': {
        remember(fn, body);
        const c: StoredCount = { id: `cnt-${(state.seq += 1)}`, status: 'open', name: (body._name as string | null) ?? null, location_id: (body._location_id as string | null) ?? null, business_day: iso(), started_at: new Date().toISOString(), posted_at: null, counted: {}, uncounted: null };
        state.counts.push(c);
        return reply(route, countJson(state, c));
      }
      case 'admin_stock_count': {
        const c = state.counts.find((x) => x.id === body._count_id);
        return c ? reply(route, countJson(state, c)) : reply(route, { message: 'That count does not exist.' }, 400);
      }
      case 'admin_save_count_lines': {
        remember(fn, body);
        const c = state.counts.find((x) => x.id === body._count_id);
        if (!c) return reply(route, { message: 'That count does not exist.' }, 400);
        for (const l of body._lines as { ingredient_id: string; counted: number | null; unit: InvIngredient['unit'] }[]) {
          if (l.counted === null) delete c.counted[l.ingredient_id]; else c.counted[l.ingredient_id] = { counted: l.counted, unit: l.unit };
        }
        return reply(route, countJson(state, c));
      }
      case 'admin_post_stock_count': {
        remember(fn, body);
        const c = state.counts.find((x) => x.id === body._count_id);
        if (!c) return reply(route, { message: 'That count does not exist.' }, 400);
        const posted = countJson(state, c);
        for (const l of posted.lines) {
          const i = state.ingredients.find((x) => x.id === l.ingredient_id);
          if (i && l.counted !== null) { i.on_hand = l.counted; refresh(i); }
        }
        c.status = 'posted';
        c.posted_at = new Date().toISOString();
        c.uncounted = body._uncounted as 'skip' | 'zero';
        c.snapshot = { ...posted, status: 'posted', posted_at: c.posted_at, uncounted: c.uncounted };
        return reply(route, c.snapshot);
      }

      case 'admin_inventory_export':
        remember(fn, body);
        return reply(route, 'document;date;net\n');

      default:
        return route.fallback();
    }
  });

  const table = (name: string, rows: () => unknown) => page.route(`**/rest/v1/${name}**`, (route) => (route.request().method() === 'GET' ? reply(route, rows()) : route.fallback()));
  await table('inventory_locations', () => state.locations);
  await table('inventory_suppliers', () => state.suppliers);
  await table('inventory_settings', () => [{ sold_out_on_ingredient: false, cost_basis: 'net' }]);
  await table('stock_write_offs', () => []);
  await table('goods_receipts', () => state.receipts.map(({ lines: _lines, ...r }) => r));
  await table('stock_counts', () => state.counts.map((c) => {
    const j = countJson(state, c);
    return { id: c.id, status: c.status, name: c.name, location_id: c.location_id, business_day: c.business_day, started_at: c.started_at, posted_at: c.posted_at, lines_counted: j.lines_counted, shortage_minor: j.shortage_minor, surplus_minor: j.surplus_minor };
  }));
  await page.route('**/rest/v1/goods_receipt_lines**', (route) => {
    const id = new URL(route.request().url()).searchParams.get('receipt_id')?.replace('eq.', '');
    return reply(route, state.receipts.find((r) => r.id === id)?.lines ?? []);
  });
  await page.route('**/rest/v1/recipes**', (route) => {
    const id = new URL(route.request().url()).searchParams.get('menu_item_id')?.replace('eq.', '') ?? '';
    const r = state.recipes[id];
    return reply(route, r ? [{ portions: r.portions, note: null }] : []);
  });
  await page.route('**/rest/v1/recipe_lines**', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const id = params.get('menu_item_id')?.replace('eq.', '');
    return reply(route, id ? state.recipes[id]?.lines ?? [] : []);
  });
  await page.route('**/rest/v1/menu_items**', (route) => {
    const id = new URL(route.request().url()).searchParams.get('id') ?? '';
    if (!id.startsWith('eq.')) return route.fallback();
    const dish = state.dishes.find((d) => d.menu_item_id === id.slice(3));
    return reply(route, dish ? [{ food_cost: dish.food_cost, food_cost_source: dish.food_cost_source }] : []);
  });
}
