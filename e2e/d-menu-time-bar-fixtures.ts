import type { Page, Route } from '@playwright/test';
import {
  localParts, zonedToUtc, type DailyMenu, type Daypart, type GuestDaypart, type ItemTimeState, type MenuTimeState,
} from '../src/features/menu-time/model';
import { businessDayOf, endOfBusinessDay } from '../src/features/menu-time/sold-out-model';

/**
 * Dayparts, the daily menu and stock-based sold-out (phase 1, workstream D) for the "bar" specs:
 * the main flow of each screen, on a phone and on a computer (e2e/d-menu-time-bar.spec.ts) and
 * the screenshots (e2e/d-menu-time-bar-shots.spec.ts).
 *
 * One small made-up menu serves every surface: the guest menu (guest_get_menu_time and the
 * dish rows), the restaurant's website (public_get_daily_menu), the kitchen display and the
 * waiter phone's sold-out sheet, and the admin's three pages. Shapes follow
 * supabase/migrations/20261206000100_d_menu_time.sql as src/features/menu-time/model.ts parses
 * them. Dish images are null on purpose: the fixture pack shows no photograph of any kind.
 *
 * Times are the restaurant's (Europe/Sarajevo) and are built from "now", so a spec passes at any
 * time of day: the labels it checks are "Tomorrow from 07:00" and "<weekday> from 09:00", which
 * do not depend on the hour the suite happens to run at.
 */

export const ZONE = 'Europe/Sarajevo';
export const VENUE_ID = 'a5000000-0000-4000-8000-000000000001';
export const UUID = /^[0-9a-f-]{36}$/;

// ------------------------------------------------------------------ clock

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

/** The restaurant's wall clock, `minutes` after midnight on the day `days` from today, as an ISO instant. */
export function atLocal(days: number, minutes: number, from: Date = new Date()): string {
  const t = localParts(from, ZONE);
  const d = new Date(Date.UTC(t.year, t.month - 1, t.day + days));
  return zonedToUtc(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), minutes, ZONE).toISOString();
}

/** The weekday name of an instant on the restaurant's clock, as the English label says it. */
export const weekdayOf = (iso: string): string => WEEKDAYS[localParts(new Date(iso), ZONE).isoDow - 1];

/** Today's business day (it ends at 05:00), as the admin's "today". */
export const businessDay = (at: Date = new Date()): string => businessDayOf(at, ZONE);

// ------------------------------------------------------------------ dishes

export const D = {
  eggs: 'item-eggs', platter: 'item-platter', ribs: 'item-ribs', stew: 'item-stew', trout: 'item-trout',
  soup: 'item-soup', chicken: 'item-chicken', cake: 'item-cake', tufahija: 'item-tufahija', pudding: 'item-pudding',
  lemonade: 'item-lemonade', coffee: 'item-coffee',
} as const;

interface DishSpec {
  id: string; name: string; name_bs: string; price: number; sub: string; description: string;
  /** Not on the guest's food list (the guest specs read the food category). */
  drink?: boolean;
}

const SPECS: DishSpec[] = [
  { id: D.eggs, name: 'Brunch Eggs', name_bs: 'Doručak s jajima', price: 9.5, sub: 'sub-breakfast', description: 'Two poached eggs, toast and greens.' },
  { id: D.platter, name: 'Brunch Platter', name_bs: 'Doručak za dvoje', price: 16, sub: 'sub-breakfast', description: 'Eggs, cheese, cured meat, bread and jam.' },
  { id: D.ribs, name: 'Lamb Ribs', name_bs: 'Janjeća rebarca', price: 22, sub: 'sub-mains', description: 'Slow-roasted, with potatoes and rosemary.' },
  { id: D.stew, name: 'Bean Stew', name_bs: 'Grah', price: 11, sub: 'sub-mains', description: 'Beans cooked all morning with smoked beef.' },
  { id: D.trout, name: 'Grilled Trout', name_bs: 'Pastrmka sa žara', price: 19, sub: 'sub-mains', description: 'Whole trout with chard and garlic.' },
  { id: D.soup, name: 'Chicken Soup', name_bs: 'Pileća čorba', price: 4.5, sub: 'sub-mains', description: 'Clear soup with thin noodles.' },
  { id: D.chicken, name: 'Roast Chicken', name_bs: 'Pečena piletina', price: 12, sub: 'sub-mains', description: 'Half a chicken with roast vegetables.' },
  { id: D.cake, name: 'Chocolate Cake', name_bs: 'Čokoladna torta', price: 6.5, sub: 'sub-desserts', description: 'Dark chocolate sponge and cream.' },
  { id: D.tufahija, name: 'Tufahija', name_bs: 'Tufahija', price: 5, sub: 'sub-desserts', description: 'Baked apple filled with walnuts.' },
  { id: D.pudding, name: 'Rice Pudding', name_bs: 'Sutlijaš', price: 3.5, sub: 'sub-desserts', description: 'Cold rice pudding with cinnamon.' },
  { id: D.lemonade, name: 'Lemonade', name_bs: 'Limunada', price: 4, sub: 'sub-drinks', description: 'Fresh lemon and mint.', drink: true },
  { id: D.coffee, name: 'Turkish Coffee', name_bs: 'Domaća kafa', price: 2.5, sub: 'sub-drinks', description: 'Served in a džezva.', drink: true },
];

const SUBS = [
  { id: 'sub-breakfast', category_id: 'cat-food', name: 'Breakfast', name_bs: 'Doručak', sort_order: 1 },
  { id: 'sub-mains', category_id: 'cat-food', name: 'Mains', name_bs: 'Glavna jela', sort_order: 2 },
  { id: 'sub-desserts', category_id: 'cat-food', name: 'Desserts', name_bs: 'Deserti', sort_order: 3 },
];

/** A dish row as menu_items returns it to the guest menu. */
const guestRow = (s: DishSpec, order: number, over: Record<string, unknown> = {}) => ({
  id: s.id, name: s.name, name_bs: s.name_bs, name_ar: null,
  description: s.description, description_bs: null, description_ar: null,
  price: s.price, image_url: null, dietary_tags: [], merchandising_tags: [], allergens: [],
  portion_note: null, prep_minutes: 10, is_available: true, available_from: null, available_to: null, unavailable_until: null,
  subcategory_id: s.sub, sort_order: order, category_name: 'Food',
  ...over,
});

/** The food dishes as the guest menu reads them: the sold-out ones as the database has them in their rows. */
export function guestDishes(now: Date = new Date()): Record<string, unknown>[] {
  const off: Record<string, Record<string, unknown>> = {
    [D.trout]: { is_available: false },
    [D.cake]: { is_available: false },
    [D.tufahija]: { unavailable_until: atLocal(1, 5 * 60, now) },
  };
  return SPECS.filter((s) => !s.drink).map((s, i) => guestRow(s, i + 1, off[s.id] ?? {}));
}

// ----------------------------------------------------- guest_get_menu_time

const item = (menu_item_id: string, orderable: boolean, over: Partial<ItemTimeState> = {}): ItemTimeState => ({
  menu_item_id, orderable, reason: null, until: null, available_from: null, remaining: null, low_stock: false, on_daily_menu: false, ...over,
});

/** The entries of the published daily menu: `price_minor` is what the guest is charged. */
const dailyEntries = () => ([
  [D.soup, 450], [D.chicken, 1200], [D.pudding, 350],
] as const).map(([id, price_minor], i) => {
  const s = SPECS.find((x) => x.id === id)!;
  return { menu_item_id: id as string, sort_order: i + 1, name: s.name, name_bs: s.name_bs, description: s.description, price_minor };
});

/** Today's published daily menu, in the three languages, as guest_get_menu_time and public_get_daily_menu return it. */
export function dailyMenu(over: Partial<DailyMenu> = {}, now: Date = new Date()): DailyMenu {
  return {
    id: 'dm-today', venue_id: VENUE_ID, day: businessDay(now),
    title: 'Set lunch', title_bs: 'Ručak dana', title_ar: 'غداء اليوم',
    note: 'Soup, a main and a dessert, cooked this morning.',
    note_bs: 'Juha, glavno jelo i desert, pripremljeno jutros.',
    note_ar: 'شوربة وطبق رئيسي وحلوى، طُهيت هذا الصباح.',
    published: true, published_at: new Date(now.getTime() - 3 * 3_600_000).toISOString(), currency: 'BAM',
    entries: dailyEntries(),
    ...over,
  };
}

const daypartRow = (id: string, name: string, name_bs: string, name_ar: string, starts_at: string, ends_at: string,
  days: Daypart['days_of_week'], priority: number, item_ids: string[]): Daypart => ({
  id, venue_id: VENUE_ID, name, name_bs, name_ar, days_of_week: days, starts_at, ends_at, priority, is_active: true, item_ids,
});

/** The restaurant's menu times, as the admin lists them. */
export const DAYPARTS: Daypart[] = [
  daypartRow('dp-breakfast', 'Breakfast', 'Doručak', 'الفطور', '07:00', '11:00', null, 2, [D.eggs, D.platter].sort()),
  daypartRow('dp-lunch', 'Lunch', 'Ručak', 'الغداء', '11:30', '16:00', [1, 2, 3, 4, 5], 1, [D.ribs, D.stew].sort()),
  daypartRow('dp-dinner', 'Dinner', 'Večera', 'العشاء', '17:00', '23:00', null, 0, [D.trout].sort()),
];

/** What guest_get_menu_time answers: breakfast dishes are past their hours, the stew is nearly gone, the cake is gone. */
export function guestMenuTime(over: Partial<MenuTimeState> = {}, now: Date = new Date()): MenuTimeState {
  const guestDaypart = (d: Daypart, on: boolean): GuestDaypart => ({
    ...d, on_now: on, current_ends_at: on ? atLocal(0, 16 * 60, now) : null, next_starts_at: on ? atLocal(1, 11 * 60 + 30, now) : atLocal(1, 7 * 60, now),
  });
  return {
    venue_id: VENUE_ID,
    now: now.toISOString(),
    business_day: businessDay(now),
    time_zone: ZONE,
    dayparts_enabled: true,
    stock_enabled: true,
    dayparts: [guestDaypart(DAYPARTS[0], false), guestDaypart(DAYPARTS[1], true)],
    items: [
      // Past its hours: back tomorrow at 07:00.
      item(D.eggs, false, { reason: 'daypart', available_from: atLocal(1, 7 * 60, now) }),
      // A weekend dish, three days away: the label names the weekday.
      item(D.platter, false, { reason: 'daypart', available_from: atLocal(3, 9 * 60, now) }),
      // Inside its running daypart: orderable.
      item(D.ribs, true),
      // Counted, three left and low: "Only 3 left".
      item(D.stew, true, { remaining: 3, low_stock: true }),
      // Switched off by a person.
      item(D.trout, false, { reason: 'manual' }),
      // Counted down to none.
      item(D.cake, false, { reason: 'stock', remaining: 0, low_stock: true }),
      // Sold out until tomorrow morning: "back tomorrow".
      item(D.tufahija, false, { reason: 'until', until: atLocal(1, 5 * 60, now) }),
      // On the daily menu: orderable all day.
      item(D.soup, true, { on_daily_menu: true }),
      item(D.chicken, true, { on_daily_menu: true }),
      item(D.pudding, true, { on_daily_menu: true }),
    ],
    daily_menu: dailyMenu({}, now),
    ...over,
  };
}

// ------------------------------------------------------------- the routes

const json = (body: unknown, status = 200) => ({
  status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body),
});

/** What a spec can change, and what the pages asked of the database. */
export interface MenuTimeStub {
  /** What guest_get_menu_time answers now (a function: its `now` is the time of the call). */
  guest: () => MenuTimeState | null;
  /** What public_get_daily_menu answers. */
  publicDaily: DailyMenu | null;
  /** The RPCs this stub answered, in order, with their bodies. */
  calls: { fn: string; body: Record<string, unknown> }[];
}

export const newStub = (): MenuTimeStub => ({ guest: () => guestMenuTime(), publicDaily: dailyMenu(), calls: [] });

/**
 * The guest side: the menu's food dishes (in three sections), D's state of them and the
 * published daily menu. Registered after the fixtures' own routes, so it wins.
 */
export async function installGuestMenuTimeStubs(page: Page, state: { menuItems: Record<string, unknown>[] }, stub: MenuTimeStub) {
  state.menuItems = guestDishes();
  await page.route('**/rest/v1/subcategories**', (route: Route) => route.fulfill(json(SUBS)));
  await page.route('**/rest/v1/rpc/guest_get_menu_time', (route: Route) => {
    stub.calls.push({ fn: 'guest_get_menu_time', body: route.request().postDataJSON() ?? {} });
    return route.fulfill(json(stub.guest()));
  });
  await page.route('**/rest/v1/rpc/public_get_daily_menu', (route: Route) => {
    stub.calls.push({ fn: 'public_get_daily_menu', body: route.request().postDataJSON() ?? {} });
    return route.fulfill(json(stub.publicDaily));
  });
  await page.route('**/rest/v1/rpc/guest_search_menu', (route: Route) => {
    const q = String((route.request().postDataJSON() as { _query?: string } | null)?._query ?? '').toLowerCase();
    const hits = q.length >= 2 ? (state.menuItems as { name: string }[]).filter((m) => m.name.toLowerCase().includes(q)) : [];
    return route.fulfill(json(hits));
  });
}

/** The cart as the page keeps it in localStorage (the fixtures' zb-cart key). */
export const cartLines = (page: Page) => page.evaluate(() => {
  const raw = localStorage.getItem('zb-cart');
  return raw ? (JSON.parse(raw).state.items as { id: string; name: string; menuItemId?: string; quantity: number }[]) : [];
});

/**
 * guest_place_order refuses with the menu's own sold-out error, as the database raises it (no_data_found = P0002,
 * the dish's id in DETAIL). Returns the request bodies it was sent, so a spec can see the guest did try.
 */
export async function refuseOrder(page: Page, dishName: string, dishId: string, hint: string | null = null) {
  const sent: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/rpc/guest_place_order', (route: Route) => {
    sent.push((route.request().postDataJSON() ?? {}) as Record<string, unknown>);
    return route.fulfill(json({ code: 'P0002', message: `Unavailable: ${dishName}`, details: JSON.stringify([dishId]), hint }, 400));
  });
  return sent;
}

// ------------------------------------------------------------ staff screens

interface BoardDish {
  id: string; name: string; name_bs: string; name_ar: string | null; price: number; sort_order: number;
  is_available: boolean; unavailable_until: string | null; deleted_at: string | null;
}

export interface StockRowFixture {
  menu_item_id: string; remaining: number | null; reset_to: number | null; reset_policy: 'none' | 'daily' | 'service';
  low_threshold: number | null; closed_by_stock: boolean; last_reset_day: string | null; updated_at: string;
}

/** The restaurant's menu, counts, menu times and daily menus as the staff screens read them, and as the stubbed RPCs change them. */
export interface Board {
  categories: { id: string; name: string; sort_order: number; deleted_at: null; subcategories: { id: string; name: string; sort_order: number; deleted_at: null; menu_items: BoardDish[] }[] }[];
  stock: StockRowFixture[];
  dayparts: Daypart[];
  /** Saved daily menus, one per day. */
  dailyMenus: DailyMenu[];
  calls: { fn: string; body: Record<string, unknown> }[];
  /** Fail the next call of this function with a database error (one shot). */
  failNext: Record<string, string>;
}

export function newBoard(now: Date = new Date()): Board {
  const dishes = SPECS.map((s, i): BoardDish & { sub: string } => ({
    id: s.id, name: s.name, name_bs: s.name_bs, name_ar: null, price: s.price, sort_order: i + 1,
    is_available: s.id !== D.trout && s.id !== D.cake,
    // "Until end of day": the end of today's business day, which is 05:00 today before five and 05:00 tomorrow after.
    unavailable_until: s.id === D.tufahija ? endOfBusinessDay(businessDay(now), ZONE).toISOString() : null,
    deleted_at: null, sub: s.sub,
  }));
  const sub = (id: string, name: string, order: number) => ({
    id, name, sort_order: order, deleted_at: null as null,
    menu_items: dishes.filter((d) => d.sub === id).map(({ sub: _sub, ...d }) => d),
  });
  const stock = (menu_item_id: string, remaining: number | null, over: Partial<StockRowFixture> = {}): StockRowFixture => ({
    menu_item_id, remaining, reset_to: null, reset_policy: 'none', low_threshold: null, closed_by_stock: false,
    last_reset_day: null, updated_at: now.toISOString(), ...over,
  });
  return {
    categories: [
      { id: 'cat-food', name: 'Food', sort_order: 1, deleted_at: null, subcategories: [sub('sub-breakfast', 'Breakfast', 1), sub('sub-mains', 'Mains', 2), sub('sub-desserts', 'Desserts', 3)] },
      { id: 'cat-drinks', name: 'Drinks', sort_order: 2, deleted_at: null, subcategories: [sub('sub-drinks', 'Drinks', 1)] },
    ],
    stock: [
      stock(D.stew, 3, { reset_to: 12, reset_policy: 'daily', low_threshold: 5 }),
      stock(D.soup, 8, { reset_to: 12, reset_policy: 'daily', low_threshold: 4 }),
      stock(D.cake, 0, { reset_to: 10, reset_policy: 'daily', low_threshold: 3, closed_by_stock: true }),
      stock(D.pudding, 14),
    ],
    dayparts: DAYPARTS.map((d) => ({ ...d })),
    dailyMenus: [],
    calls: [],
    failNext: {},
  };
}

const allDishes = (board: Board) => board.categories.flatMap((c) => c.subcategories.flatMap((s) => s.menu_items));

/** menu_time_stock_json(): what staff_adjust_stock returns. */
function stockJson(board: Board, id: string) {
  const dish = allDishes(board).find((d) => d.id === id)!;
  const s = board.stock.find((r) => r.menu_item_id === id);
  return {
    menu_item_id: id, remaining: s?.remaining ?? null, reset_to: s?.reset_to ?? null, reset_policy: s?.reset_policy ?? 'none',
    low_threshold: s?.low_threshold ?? null, closed_by_stock: s?.closed_by_stock ?? false,
    is_available: dish.is_available, unavailable_until: dish.unavailable_until,
    low_stock: !!s && s.remaining !== null && s.low_threshold !== null && s.remaining <= s.low_threshold,
    orderable: dish.is_available && !(dish.unavailable_until && Date.parse(dish.unavailable_until) > Date.now()),
    updated_at: s?.updated_at ?? null,
  };
}

/**
 * The staff side of D: the menu tree and counts the sold-out sheet and the admin pages read, the
 * staff and admin RPCs that change them, and guest_get_menu_time. Registered after the staff
 * fixtures' own routes (the last registered wins).
 */
export async function installStaffMenuTimeStubs(page: Page, board: Board) {
  const body = (route: Route) => (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
  /** Records the call and answers; a one-shot failure first when the spec asked for one. */
  const rpc = (fn: string, answer: (b: Record<string, unknown>) => unknown) =>
    page.route(`**/rest/v1/rpc/${fn}`, (route: Route) => {
      const b = body(route);
      board.calls.push({ fn, body: b });
      const failure = board.failNext[fn];
      if (failure) {
        delete board.failNext[fn];
        return route.fulfill(json({ code: 'P0001', message: failure, details: null, hint: null }, 400));
      }
      return route.fulfill(json(answer(b)));
    });

  await page.route('**/rest/v1/categories**', (route: Route) => route.fulfill(json(board.categories)));
  await page.route('**/rest/v1/menu_item_stock**', (route: Route) => route.fulfill(json(board.stock)));
  await page.route('**/rest/v1/menu_dayparts**', (route: Route) =>
    route.fulfill(json(board.dayparts.map(({ item_ids: _ids, ...d }) => ({ ...d, starts_at: `${d.starts_at}:00`, ends_at: `${d.ends_at}:00` })))));
  await page.route('**/rest/v1/menu_item_dayparts**', (route: Route) =>
    route.fulfill(json(board.dayparts.flatMap((d) => d.item_ids.map((menu_item_id) => ({ menu_item_id, daypart_id: d.id }))))));
  await page.route('**/rest/v1/daily_menus**', (route: Route) =>
    route.fulfill(json(board.dailyMenus.map(({ entries: _entries, currency: _currency, ...m }) => m))));
  await page.route('**/rest/v1/daily_menu_entries**', (route: Route) =>
    route.fulfill(json(board.dailyMenus.flatMap((m) => m.entries.map((e) => ({
      daily_menu_id: m.id, menu_item_id: e.menu_item_id, sort_order: e.sort_order, price_override_minor: e.price_override_minor ?? null,
    }))))));
  await page.route('**/rest/v1/rpc/guest_get_menu_time', (route: Route) => route.fulfill(json({
    ...guestMenuTime(),
    daily_menu: board.dailyMenus.find((m) => m.published && m.day === businessDay()) ?? null,
  })));

  await rpc('staff_set_item_availability', (b) => {
    const dish = allDishes(board).find((d) => d.id === b._menu_item_id)!;
    const until = String(b._until);
    // 'service' ends two hours from now (a dish in a running menu time), 'day' at 05:00, 'tomorrow' a day later.
    const later = localParts(new Date(), ZONE).minutes >= 5 * 60 ? 1 : 0;
    const at: string | null = until === 'service' ? new Date(Date.now() + 2 * 3_600_000).toISOString()
      : until === 'day' ? atLocal(later, 5 * 60)
        : until === 'tomorrow' ? atLocal(later + 1, 5 * 60) : null;
    dish.is_available = until !== 'manual';
    dish.unavailable_until = at;
    const s = board.stock.find((r) => r.menu_item_id === dish.id);
    if (s) { s.closed_by_stock = false; if (until === 'on' && s.remaining !== null && s.remaining <= 0) s.remaining = null; }
    return { menu_item_id: dish.id, available: until === 'on', until: at, reason: 'manual', orderable: until === 'on' };
  });

  await rpc('staff_adjust_stock', (b) => {
    const s = board.stock.find((r) => r.menu_item_id === b._menu_item_id)!;
    const dish = allDishes(board).find((d) => d.id === s.menu_item_id)!;
    s.remaining = Math.max(0, (s.remaining ?? 0) + Number(b._delta));
    if (s.remaining > 0 && s.closed_by_stock) { dish.is_available = true; s.closed_by_stock = false; }
    if (s.remaining === 0 && dish.is_available) { dish.is_available = false; s.closed_by_stock = true; }
    return stockJson(board, s.menu_item_id);
  });

  await rpc('admin_set_stock', (b) => {
    const id = String(b._menu_item_id);
    const row = board.stock.find((r) => r.menu_item_id === id);
    const next: StockRowFixture = {
      menu_item_id: id, remaining: b._remaining as number | null, reset_to: b._reset_to as number | null,
      reset_policy: b._reset_policy as StockRowFixture['reset_policy'], low_threshold: b._low_threshold as number | null,
      closed_by_stock: false, last_reset_day: null, updated_at: new Date().toISOString(),
    };
    if (row) Object.assign(row, next); else board.stock.push(next);
    return stockJson(board, id);
  });

  await rpc('admin_save_daypart', (b) => {
    const form = b._daypart as Omit<Daypart, 'venue_id'> & { id?: string };
    const saved = { ...form, id: form.id ?? `dp-${board.dayparts.length + 1}`, venue_id: VENUE_ID } as Daypart;
    const at = board.dayparts.findIndex((d) => d.id === saved.id);
    if (at >= 0) board.dayparts[at] = saved; else board.dayparts.push(saved);
    return saved;
  });

  await rpc('admin_delete_daypart', (b) => {
    board.dayparts = board.dayparts.filter((d) => d.id !== b._daypart_id);
    return { id: b._daypart_id, deleted: true };
  });

  const saveDaily = (publish: boolean) => (b: Record<string, unknown>) => {
    const m = b._menu as Record<string, unknown> & { entries?: { menu_item_id: string; sort_order?: number; price_override_minor?: number | null }[] };
    const day = String(m.day);
    const before = board.dailyMenus.find((x) => x.day === day);
    const published = publish ? true : typeof m.published === 'boolean' ? m.published : before?.published ?? false;
    const saved: DailyMenu = {
      id: before?.id ?? `dm-${board.dailyMenus.length + 1}`, venue_id: VENUE_ID, day,
      title: String(m.title ?? 'Daily menu'), title_bs: (m.title_bs as string | null) ?? null, title_ar: (m.title_ar as string | null) ?? null,
      note: (m.note as string | null) ?? null, note_bs: (m.note_bs as string | null) ?? null, note_ar: (m.note_ar as string | null) ?? null,
      published, published_at: published ? before?.published_at ?? new Date().toISOString() : null, currency: 'BAM',
      entries: (m.entries ?? []).map((e, i) => ({
        menu_item_id: e.menu_item_id, sort_order: e.sort_order ?? i + 1,
        price_minor: Math.round((SPECS.find((s) => s.id === e.menu_item_id)?.price ?? 0) * 100),
        price_override_minor: e.price_override_minor ?? null,
      })),
    };
    board.dailyMenus = [...board.dailyMenus.filter((x) => x.day !== day), saved];
    return saved;
  };
  await rpc('admin_save_daily_menu', saveDaily(false));
  await rpc('admin_publish_daily_menu', saveDaily(true));
}

/** A published daily menu for today in the board (the admin's page shows it as published, the sheet tags its dishes). */
export function publishedToday(board: Board, now: Date = new Date()): DailyMenu {
  const menu = dailyMenu({ id: 'dm-today' }, now);
  board.dailyMenus = [menu];
  return menu;
}

/** Marko, with tables 7 and 6 (the waiter phone, as e2e/waiter-speed.spec.ts sets it up). */
export async function asMarko(page: Page) {
  const iso = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
  await page.route('**/rest/v1/waiters**', (route: Route) => route.fulfill(json(
    route.request().url().includes('user_id=eq')
      ? { id: 'waiter-1', user_id: 'staff-user-1', display_name: 'Marko' }
      : [{ id: 'waiter-1', user_id: 'staff-user-1', display_name: 'Marko' }],
  )));
  await page.route('**/rest/v1/table_sessions**', (route: Route) => route.fulfill(json(
    route.request().url().includes('assigned_waiter_id=is.null') ? [] : [
      { id: 'session-1', opened_at: iso(40), guest_name: 'Amina', table_id: 't7', tables: { table_number: 7, section_id: 'sec-1' } },
      { id: 'session-6', opened_at: iso(70), guest_name: 'Haris', table_id: 't6', tables: { table_number: 6, section_id: 'sec-1' } },
    ],
  )));
}

/** The document's width: it does not scroll sideways while this is no wider than the screen. */
export const scrollWidth = (page: Page) => page.evaluate(() => document.scrollingElement?.scrollWidth ?? 0);
