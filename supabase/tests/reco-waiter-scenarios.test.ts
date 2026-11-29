/**
 * @vitest-environment node
 *
 * "Would a good waiter at Zelena Bašta say this?" — on its whole menu.
 *
 * Zelena Bašta's test menu (166 dishes and drinks, 23 sections, with its
 * meal roles and house pairings: harness/fixture-menu.ts) is loaded into a
 * fresh database. There is no order history, which is the honest starting
 * point: what the engine says on its first night is what the guests meet.
 *
 * Each scenario is a table at a time of day — a cart before sending, a dish
 * page, the running tab while the food is coming, or the moment after the
 * main course — with what a head waiter would accept as the suggestion and
 * what they would never let through. Every row was read and judged; the
 * table it produces can be written with
 * WAITER_REPORT=<file> npx vitest run <this file>.
 *
 * The rows marked H come after: the same judgement once tables have shown
 * what they like. Learning may change which good suggestion leads; it may
 * never let a bad one through.
 */
import { writeFileSync } from 'node:fs';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { menuDatabase, MENU_TABLE, ZELENA_BASTA, type Db } from './harness/fixture-menu';

type Placement = 'cart' | 'item' | 'tab' | 'after_meal';
type Line = string | [string, number];

interface Scenario {
  /** Sarajevo time, on a Wednesday. */
  at: string;
  placement: Placement;
  /** In the cart (for `item`, the dish being looked at comes first). */
  cart?: Line[];
  /** Already ordered this visit. Served for `after_meal`, still coming for `tab`. */
  ordered?: Line[];
  /** The first suggestion must be one of these. */
  oneOf?: string[];
  /** None of the first three may be any of these. */
  never?: string[];
  /** Nothing is good enough: the card must stay empty. */
  empty?: boolean;
  /** How many of the first suggestion the card offers. */
  qty?: number;
}

const DRINKS_WITH_FOOD = [
  'Strawberry Lemonade', 'Peach Lemonade', 'Passion Fruit Lemonade', 'Classic Mojito', 'Mango Mojito',
  'Passion Fruit Mojito', 'Raspberry Mojito', 'Peach Mojito', 'Strawberry Mojito', 'Blue Mojito',
  'Lemon Iced Tea', 'Peach Iced Tea', 'Hibiscus Iced Tea', 'Strawberry Iced Tea', 'Coca-Cola', 'Coca-Cola Zero',
  'Fanta', 'Sprite', 'House Cola', 'House Cola Zero', 'Sparkling Water', 'Bottled Water', 'Lemon Mint Juice',
  'Fresh Orange Juice', 'Pina Colada', 'Citrus Cooler', 'Sunrise Cooler', 'Apple Juice', 'Cherry Juice',
  'Strawberry Juice', 'Peach Juice', 'Blueberry Juice',
];
const COFFEES = [
  'Espresso', 'Double Espresso', 'Cappuccino', 'Flat White', 'Honey Latte', 'Caffe Latte', 'Cortado',
  'Honey Cortado', 'Piccolo', 'Americano', 'Caffe Mocha',
];
const HOT = [...COFFEES, 'Hot Chocolate', 'Salted Caramel Hot Chocolate', 'Hot Caramel Macchiato', 'Lavender Latte',
  'Matcha Latte', 'Pumpkin Spice Latte', 'Turmeric Latte', 'Chai Latte', 'English Breakfast Tea', 'Green Tea',
  'Camomile Tea', 'Hibiscus Tea', 'Pour Over Hot', 'Bosnian Coffee with Milk', 'Bosnian Coffee'];
const SWEET = [
  'Tiramisu with Espresso', 'Baked Cheesecake', 'Lava Cake', 'Creme Brulee', 'Banana Pudding',
  'Tiramisu Cup', 'Chocolate Mousse Cup', 'Red Velvet Cup', 'Caramel Mousse Cup', 'Pistachio Chocolate Cup',
  'Tres Leches Cup', 'Pistachio Pudding', 'House Pudding', 'Churros', 'Apple Pie', 'Semolina Pudding',
  'Brownie with Ice Cream', 'Chocolate Dome', 'Tres Leches Cake', 'Sticky Toffee Pudding', 'Butter Croissant',
];
const FRIES = ['Regular Fries', 'House Fries', 'Truffle Fries', 'Cheese Fries', 'Loaded Fries'];
const MAINS = ['House Burger', 'Truffle Pasta', 'Poached Eggs on Yoghurt', 'Pesto Risotto', 'Slider Trio', 'Breakfast Platter'];
const NEVER_VOLUNTEERED = ['Red Bull', 'Blue Energy', 'Nescafe', 'Dessert Box Set', 'Breakfast Platter for Two'];
const SWEET_DRINKS = ['Cookie Frappe', 'Hazelnut Frappe', 'Pistachio Frappe', 'Vanilla Frappe', 'Avocado Smoothie',
  'Avocado Macchiato', 'Affogato'];

const SCENARIOS: Scenario[] = [
  // ---- Breakfast, 09:00 ----
  { at: '09:00', placement: 'cart', cart: ['Poached Eggs on Yoghurt'], oneOf: ['Cappuccino', 'Fresh Orange Juice', 'Flat White', 'Honey Latte'], never: [...SWEET, ...FRIES, 'Coca-Cola'] },
  { at: '09:00', placement: 'cart', cart: ['Avocado on Toast'], oneOf: [...HOT, 'Fresh Orange Juice', 'Lemon Mint Juice'], never: [...SWEET, ...FRIES, 'Classic Mojito'] },
  { at: '09:00', placement: 'cart', cart: ['French Toast', 'Cappuccino'], empty: true },
  { at: '09:00', placement: 'cart', cart: ['Breakfast Platter'], oneOf: ['Fresh Orange Juice', 'Cappuccino', 'Flat White', 'Honey Latte'], never: SWEET },
  { at: '09:00', placement: 'cart', cart: [['Shakshuka', 2]], oneOf: ['Fresh Orange Juice', 'Cappuccino', 'Flat White', 'Honey Latte'], qty: 2 },
  { at: '09:00', placement: 'item', cart: ['Granola Bowl'], oneOf: [...HOT, 'Fresh Orange Juice', 'Lemon Mint Juice'], never: [...SWEET, ...FRIES] },
  // Breakfast with its juice already chosen: no second drink, no cake.
  { at: '09:00', placement: 'item', cart: ['Truffle Eggs Benedict', 'Fresh Orange Juice'], empty: true },
  // A croissant with the morning coffee; a cake at 09:00 is not breakfast.
  { at: '09:00', placement: 'cart', cart: ['Cappuccino'], oneOf: ['Butter Croissant'], never: [...MAINS, 'Tiramisu Cup', 'Baked Cheesecake'] },
  { at: '09:00', placement: 'cart', cart: ['Fresh Orange Juice'], oneOf: ['Butter Croissant'], never: MAINS },
  { at: '09:00', placement: 'cart', cart: ['English Breakfast Tea'], oneOf: ['Butter Croissant'], never: MAINS },
  { at: '09:30', placement: 'after_meal', ordered: ['Poached Eggs on Yoghurt', 'Fresh Orange Juice'], oneOf: HOT, never: SWEET },
  { at: '09:30', placement: 'tab', ordered: ['Eggs Benedict', 'Avocado on Toast'], oneOf: [...HOT, 'Fresh Orange Juice', 'Lemon Mint Juice'], qty: 2 },

  // ---- Lunch, 13:00 ----
  { at: '13:00', placement: 'cart', cart: ['House Burger'], oneOf: DRINKS_WITH_FOOD, never: [...HOT, ...SWEET, ...SWEET_DRINKS, ...MAINS] },
  { at: '13:00', placement: 'cart', cart: ['House Burger', 'Coca-Cola'], oneOf: FRIES, never: [...DRINKS_WITH_FOOD, ...SWEET] },
  { at: '13:00', placement: 'cart', cart: ['House Burger', 'Regular Fries'], oneOf: DRINKS_WITH_FOOD, never: [...FRIES, ...SWEET] },
  // Burger, fries and a drink: the order is complete, and no "upgrade" to a second side.
  { at: '13:00', placement: 'cart', cart: ['House Burger', 'Regular Fries', 'Strawberry Lemonade'], empty: true },
  { at: '13:00', placement: 'cart', cart: ['Truffle Pasta'], oneOf: DRINKS_WITH_FOOD, never: [...FRIES, ...SWEET, ...HOT] },
  { at: '13:00', placement: 'cart', cart: ['Truffle Pasta', 'Lemon Iced Tea'], oneOf: ['Shopska Salad'], never: [...FRIES, ...SWEET] },
  { at: '13:00', placement: 'cart', cart: ['Truffle Risotto'], oneOf: DRINKS_WITH_FOOD, never: [...FRIES, ...SWEET, ...HOT] },
  { at: '13:00', placement: 'cart', cart: ['Caesar Salad'], oneOf: DRINKS_WITH_FOOD, never: [...FRIES, ...SWEET, ...HOT, ...MAINS] },
  { at: '13:00', placement: 'cart', cart: ['Mushroom Soup'], oneOf: DRINKS_WITH_FOOD, never: [...FRIES, ...SWEET, ...MAINS] },
  { at: '13:00', placement: 'cart', cart: ['Spicy Chicken Bites'], oneOf: DRINKS_WITH_FOOD, never: [...SWEET, ...MAINS] },
  { at: '13:00', placement: 'cart', cart: ['Slider Trio'], oneOf: [...DRINKS_WITH_FOOD, ...FRIES], never: [...SWEET, ...HOT] },
  { at: '13:00', placement: 'cart', cart: ['Chicken Strips'], oneOf: [...DRINKS_WITH_FOOD, ...FRIES], never: [...SWEET, ...HOT, ...SWEET_DRINKS] },
  { at: '13:00', placement: 'cart', cart: ['Chicken Burger Combo'], empty: true },
  { at: '13:00', placement: 'cart', cart: ['Regular Fries'], oneOf: DRINKS_WITH_FOOD, never: [...SWEET, ...MAINS] },
  { at: '13:00', placement: 'item', cart: ['Double Stack Burger'], oneOf: [...DRINKS_WITH_FOOD, ...FRIES], never: [...SWEET, ...HOT, ...MAINS] },
  { at: '13:00', placement: 'item', cart: ['Peach Lemonade'], empty: true },
  { at: '13:00', placement: 'cart', cart: ['Coca-Cola'], empty: true },
  { at: '13:00', placement: 'cart', cart: ['Poached Eggs on Yoghurt'], oneOf: ['Fresh Orange Juice', 'Cappuccino', 'Flat White', 'Honey Latte', ...DRINKS_WITH_FOOD], never: [...SWEET, ...FRIES] },
  { at: '13:00', placement: 'cart', cart: [['House Burger', 3]], oneOf: DRINKS_WITH_FOOD, qty: 3 },
  { at: '13:00', placement: 'cart', cart: [['Truffle Pasta', 2], 'Caesar Salad'], oneOf: DRINKS_WITH_FOOD, qty: 2 },
  { at: '13:15', placement: 'tab', ordered: ['House Burger', 'Truffle Pasta'], oneOf: DRINKS_WITH_FOOD, never: [...HOT, ...FRIES, ...SWEET], qty: 2 },
  { at: '13:15', placement: 'tab', ordered: ['House Burger', 'Coca-Cola'], empty: true },
  // After lunch the dessert that earns most leads; a coffee is right behind.
  { at: '14:00', placement: 'after_meal', ordered: ['House Burger', 'Coca-Cola'], oneOf: SWEET, never: [...MAINS, ...FRIES, ...DRINKS_WITH_FOOD] },
  { at: '14:00', placement: 'after_meal', ordered: ['Truffle Pasta', 'Lemon Iced Tea'], oneOf: [...SWEET, ...HOT], never: [...MAINS, ...FRIES, ...DRINKS_WITH_FOOD] },

  // ---- Afternoon, 16:00 ----
  { at: '16:00', placement: 'cart', cart: ['Cappuccino'], oneOf: SWEET, never: MAINS },
  { at: '16:00', placement: 'cart', cart: ['Iced Honey Latte'], oneOf: SWEET, never: [...MAINS, ...FRIES] },
  { at: '16:00', placement: 'cart', cart: ['Tiramisu Cup'], oneOf: [...HOT, 'Iced Latte', 'Iced Honey Latte'], never: [...SWEET, ...DRINKS_WITH_FOOD] },
  { at: '16:00', placement: 'cart', cart: ['Baked Cheesecake'], oneOf: HOT, never: [...SWEET, 'Coca-Cola'] },
  { at: '16:00', placement: 'cart', cart: ['Hot Chocolate'], oneOf: ['Churros', 'Butter Croissant'], never: MAINS },
  // A frappé is already dessert in a glass: nothing, not even the house pairing.
  { at: '16:00', placement: 'cart', cart: ['Cookie Frappe'], empty: true },
  { at: '16:00', placement: 'cart', cart: ['Matcha Latte'], oneOf: ['Churros', 'Butter Croissant'], never: MAINS },
  { at: '16:00', placement: 'cart', cart: ['Green Tea'], oneOf: ['Butter Croissant'], never: MAINS },
  { at: '16:00', placement: 'cart', cart: ['Avocado Smoothie'], never: [...MAINS, ...FRIES] },
  { at: '16:00', placement: 'item', cart: ['Lava Cake'], oneOf: [...HOT, 'Iced Latte', 'Iced Honey Latte'], never: [...SWEET, ...DRINKS_WITH_FOOD] },
  { at: '16:00', placement: 'cart', cart: ['Butter Croissant'], oneOf: [...HOT, 'Fresh Orange Juice'], never: SWEET },
  { at: '16:00', placement: 'cart', cart: ['Churros', 'Hot Chocolate'], empty: true },
  { at: '16:00', placement: 'cart', cart: ['Pour Over Hot'], oneOf: SWEET, never: MAINS },
  { at: '16:00', placement: 'cart', cart: ['Mango Mojito'], empty: true },
  { at: '16:00', placement: 'cart', cart: ['Iced Latte', 'Butter Croissant'], empty: true },

  // ---- Dinner, 20:00 ----
  { at: '20:00', placement: 'cart', cart: ['Chili Beef Burger'], oneOf: DRINKS_WITH_FOOD, never: [...HOT, ...SWEET, ...SWEET_DRINKS, ...MAINS] },
  { at: '20:00', placement: 'cart', cart: ['Pesto Risotto'], oneOf: DRINKS_WITH_FOOD, never: [...HOT, ...SWEET, ...FRIES] },
  { at: '20:00', placement: 'cart', cart: ['Pasta Arrabbiata', 'Sparkling Water'], oneOf: ['Shopska Salad'], never: [...SWEET, ...FRIES, ...DRINKS_WITH_FOOD] },
  { at: '20:00', placement: 'cart', cart: ['Caesar Salad with Chicken', 'Coca-Cola'], empty: true },
  { at: '20:00', placement: 'cart', cart: [['Double Stack Burger', 2], 'Slider Trio'], oneOf: DRINKS_WITH_FOOD, qty: 3 },
  { at: '20:00', placement: 'item', cart: ['Truffle Pasta', 'Coca-Cola'], oneOf: ['Shopska Salad'], never: [...SWEET, ...FRIES, ...DRINKS_WITH_FOOD] },
  { at: '20:00', placement: 'cart', cart: ['Shopska Salad', 'Truffle Pasta'], oneOf: DRINKS_WITH_FOOD, never: [...SWEET, ...HOT] },
  { at: '20:15', placement: 'tab', ordered: [['Mushroom Burger', 2]], oneOf: DRINKS_WITH_FOOD, never: [...HOT, ...FRIES, ...SWEET], qty: 2 },
  { at: '21:00', placement: 'after_meal', ordered: ['Double Stack Burger', 'Strawberry Lemonade'], oneOf: [...SWEET, ...HOT], never: [...MAINS, ...FRIES, ...DRINKS_WITH_FOOD] },
  { at: '21:00', placement: 'after_meal', ordered: ['Pesto Risotto', 'Sparkling Water'], oneOf: [...SWEET, ...HOT], never: [...MAINS, ...FRIES] },
  { at: '21:00', placement: 'after_meal', ordered: ['Chicken Burger', 'Apple Juice'], oneOf: [...SWEET, ...HOT], never: [...MAINS, ...FRIES] },
  { at: '20:00', placement: 'cart', cart: ['Mozzarella Sticks'], oneOf: [...DRINKS_WITH_FOOD, ...FRIES], never: [...SWEET, ...HOT] },

  // ---- Late, 23:30 ----
  { at: '23:30', placement: 'cart', cart: ['Smoky Slider'], oneOf: [...DRINKS_WITH_FOOD, ...FRIES], never: [...SWEET, ...HOT, ...MAINS] },
  // Late: something sweet with the espresso, but not a breakfast croissant.
  { at: '23:30', placement: 'cart', cart: ['Espresso'], oneOf: SWEET, never: [...MAINS, 'Butter Croissant'] },
  { at: '23:45', placement: 'after_meal', ordered: ['Smoky Slider', 'Coca-Cola'], oneOf: [...SWEET, ...HOT], never: [...MAINS, ...FRIES] },
  { at: '23:30', placement: 'cart', cart: ['Poached Eggs on Yoghurt'], never: [...SWEET, ...FRIES, 'Breakfast Platter', 'French Toast'] },
  { at: '23:30', placement: 'item', cart: ['Breakfast Platter'], never: [...SWEET, ...FRIES, ...MAINS] },
  { at: '23:30', placement: 'cart', cart: ['Pistachio Pudding'], oneOf: HOT, never: [...SWEET, ...DRINKS_WITH_FOOD] },
  { at: '23:30', placement: 'tab', ordered: ['Cheese Fries'], oneOf: DRINKS_WITH_FOOD, never: [...HOT, ...SWEET] },
];

let db: Db;
const ids = new Map<string, string>();
const names = new Map<string, string>();
const TABLE = MENU_TABLE;

const idOf = (name: string) => {
  const id = ids.get(name.toLowerCase());
  if (!id) throw new Error(`not on the menu: ${name}`);
  return id;
};
const line = (l: Line): [string, number] => (typeof l === 'string' ? [l, 1] : l);

interface Suggestion { id: string; recommendation_type: string; source_item_id: string | null; suggested_quantity: number }

async function run(s: Scenario) {
  await db.exec(`SET tirumi.reco_now = '2026-10-21 ${s.at}+02'`);
  const session = crypto.randomUUID();
  await db.query(
    `INSERT INTO public.table_sessions(id, table_id, token, is_active, last_heartbeat_at)
     VALUES ($1, '${TABLE}', $2, false, now())`, [session, `w-${session.slice(0, 8)}`]);
  if (s.ordered?.length) {
    const served = s.placement === 'after_meal';
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO public.orders(table_session_id, total, status, payment_status, payment_method, released_to_kitchen_at, created_at)
       VALUES ($1, 0, $2, 'unpaid', 'cash', now(), now() - interval '50 minutes') RETURNING id`,
      [session, served ? 'served' : 'preparing']);
    for (const l of s.ordered) {
      const [name, qty] = line(l);
      await db.query(
        `INSERT INTO public.order_items(order_id, menu_item_id, quantity, unit_price, status, served_at)
         SELECT $1, id, $3, price, $4, CASE WHEN $5 THEN now() - interval '25 minutes' END
           FROM public.menu_items WHERE id = $2`,
        [rows[0].id, idOf(name), qty, served ? 'served' : 'pending', served]);
    }
  }
  const cart = (s.cart ?? []).map(line);
  const { rows } = await db.query<Suggestion>(
    `SELECT id, recommendation_type, source_item_id, suggested_quantity
       FROM public.rank_recommendations($1::uuid[], $2, 'en', 3, $3::uuid, '{}'::text[], $4::int[])`,
    [cart.map(([n]) => idOf(n)), s.placement, session, cart.map(([, q]) => q)]);
  await db.exec(`RESET tirumi.reco_now`);
  return rows;
}

const describeRow = (s: Scenario) => {
  const lines = [...(s.cart ?? []), ...(s.ordered ?? [])].map(line)
    .map(([n, q]) => (q > 1 ? `${q}× ${n}` : n)).join(' + ');
  return `${s.at} ${s.placement}: ${lines}`;
};

beforeAll(async () => {
  // The baseline schema, with Zelena Bašta's menu in the state production will have it.
  db = await menuDatabase();
  const { rows } = await db.query<{ id: string; name: string }>(
    `SELECT id, btrim(name) AS name FROM public.menu_items WHERE venue_id = '${ZELENA_BASTA}'`);
  for (const r of rows) {
    ids.set(r.name.toLowerCase(), r.id);
    names.set(r.id, r.name);
  }
}, 240_000);
afterAll(async () => { await db?.close(); });

describe('a good waiter at Zelena Bašta, on its menu', () => {
  const report: string[] = [];

  for (const [i, s] of SCENARIOS.entries()) {
    it(`#${i + 1} ${describeRow(s)}`, async () => {
      const got = await run(s);

      if (process.env.WAITER_REPORT) {
        const cell = (r: Suggestion | undefined) => {
          if (!r) return '—';
          const qty = r.suggested_quantity > 1 ? `${r.suggested_quantity}× ` : '';
          const why = r.source_item_id ? ` (with ${names.get(r.source_item_id)})` : '';
          return `${qty}${names.get(r.id)} [${r.recommendation_type}]${why}`;
        };
        report.push(`| ${i + 1} | ${s.at} | ${s.placement} | ${describeRow(s).replace(/^[^:]+: /, '')} | ${cell(got[0])} | ${cell(got[1])} | ${cell(got[2])} |`);
      }

      judge(s, got);
    });
  }

  afterAll(() => {
    if (!process.env.WAITER_REPORT) return;
    writeFileSync(process.env.WAITER_REPORT, [
      '| # | time | where | on the table | 1st | 2nd | 3rd |',
      '|---|---|---|---|---|---|---|',
      ...report,
    ].join('\n') + '\n');
  });
});

/** What a head waiter would accept, and what they would never let through. */
function judge(s: Scenario, got: Suggestion[]) {
  const top = got.map((r) => names.get(r.id) ?? r.id);
  if (s.empty) {
    expect(top).toEqual([]);
    return;
  }
  expect(top.length).toBeGreaterThan(0);
  if (s.oneOf) expect(s.oneOf).toContain(top[0]);
  for (const bad of [...(s.never ?? []), ...NEVER_VOLUNTEERED]) expect(top).not.toContain(bad);
  if (s.qty) expect(got[0].suggested_quantity).toBe(s.qty);

  // Never what is already on the table this round.
  for (const [n] of (s.cart ?? []).map(line)) expect(top).not.toContain(n);
  // The tab and after the meal have narrow briefs.
  if (s.placement === 'tab') for (const n of top) expect([...DRINKS_WITH_FOOD, ...HOT]).toContain(n);
  if (s.placement === 'after_meal') for (const n of top) expect([...SWEET, ...HOT]).toContain(n);
}

/*
 * The same waiter, once tables have shown what they like. Each row starts
 * from a quiet month (thirty everyday tables, none of them with what the row
 * is about), adds the tables it describes — today, so the orders themselves
 * teach the engine, with no refresh — and asks. What tables chose may change
 * WHICH good suggestion comes first; it may never make a bad one appear.
 */
interface WithHistory extends Scenario {
  /** How many tables, each with these rounds. */
  history: Array<[number, string[][]]>;
}

const BURGERS_WITH_PEACH: Array<[number, string[][]]> = [
  'Chili Beef Burger', 'Classic Burger', 'Smash Burger', 'Crispy Chicken Burger', 'Spicy Chicken Burger',
].map((b) => [2, [[b, 'Peach Lemonade']]]);

const WITH_HISTORY: WithHistory[] = [
  // Ten tables had the House Burger with a Peach Lemonade: that is the drink now, not the house's.
  { history: [[10, [['House Burger', 'Peach Lemonade']]]],
    at: '13:00', placement: 'cart', cart: ['House Burger'], oneOf: ['Peach Lemonade'],
    never: [...HOT, ...SWEET, ...SWEET_DRINKS, ...MAINS] },
  // Two tables are not a trend.
  { history: [[2, [['House Burger', 'Peach Lemonade']]]],
    at: '13:00', placement: 'cart', cart: ['House Burger'], oneOf: ['Strawberry Lemonade'] },
  // Never a second drink for it: with a cola in the cart it is still fries.
  { history: [[10, [['House Burger', 'Peach Lemonade']]]],
    at: '13:00', placement: 'cart', cart: ['House Burger', 'Coca-Cola'], oneOf: FRIES, never: [...DRINKS_WITH_FOOD, ...SWEET] },
  // Burgers in general go with Peach Lemonade: a Mushroom Burger nobody has had yet inherits it, two for two.
  { history: BURGERS_WITH_PEACH,
    at: '20:15', placement: 'tab', ordered: [['Mushroom Burger', 2]], oneOf: ['Peach Lemonade'], never: [...HOT, ...FRIES, ...SWEET], qty: 2 },
  // Twelve tables had a cake in the same round as the burger: still no cake next to a burger...
  { history: [[12, [['House Burger', 'Tiramisu Cup']]]],
    at: '13:00', placement: 'cart', cart: ['House Burger'], oneOf: DRINKS_WITH_FOOD, never: [...SWEET, ...HOT, ...MAINS] },
  // ...after it, the cake those tables went on to have.
  { history: [[12, [['House Burger', 'Coca-Cola'], ['Lava Cake']]]],
    at: '14:00', placement: 'after_meal', ordered: ['House Burger', 'Coca-Cola'], oneOf: ['Lava Cake'], never: [...MAINS, ...FRIES, ...DRINKS_WITH_FOOD] },
  // An energy drink, a breakfast or a second main, however often they came with the burger: never volunteered.
  { history: [[12, [['House Burger', 'Red Bull']]], [12, [['House Burger', 'Poached Eggs on Yoghurt']]], [12, [['House Burger', 'Mushroom Burger']]]],
    at: '20:00', placement: 'cart', cart: ['House Burger'], oneOf: DRINKS_WITH_FOOD, never: ['Red Bull', 'Poached Eggs on Yoghurt', ...SWEET, ...HOT, ...MAINS] },
  // A breakfast regular's coffee stays a morning thing: at 09:00 yes, with a burger at lunch no.
  { history: [[12, [['Poached Eggs on Yoghurt', 'Flat White']]]],
    at: '09:00', placement: 'cart', cart: ['Poached Eggs on Yoghurt'], oneOf: ['Flat White'], never: [...SWEET, ...FRIES] },
];

const EVERYDAY: string[][] = [
  ['Avocado on Toast', 'Fresh Orange Juice'], ['Cappuccino', 'Butter Croissant'], ['Truffle Pasta', 'Lemon Iced Tea'],
  ['Caesar Salad', 'Sparkling Water'], ['Honey Latte', 'Tiramisu Cup'], ['Pesto Risotto', 'Hibiscus Iced Tea'],
];

describe('the same waiter, once tables have shown what they like', () => {
  const table = async (rounds: string[][]) => {
    const session = crypto.randomUUID();
    await db.query(
      `INSERT INTO public.table_sessions(id, table_id, token, is_active, last_heartbeat_at)
       VALUES ($1, '${TABLE}', $2, false, now())`, [session, `h-${session.slice(0, 8)}`]);
    for (const round of rounds) {
      // One round, one transaction: the order and its lines together, as the app writes them.
      await db.query(
        `WITH o AS (
           INSERT INTO public.orders(table_session_id, total, status, payment_status, payment_method,
                                     released_to_kitchen_at, created_at)
           VALUES ($1, 0, 'served', 'paid', 'cash', now(), now()) RETURNING id)
         INSERT INTO public.order_items(order_id, menu_item_id, quantity, unit_price, status)
         SELECT o.id, mi.id, 1, mi.price, 'served' FROM o, public.menu_items mi WHERE mi.id = ANY($2::uuid[])`,
        [session, round.map(idOf)]);
    }
  };

  for (const [i, s] of WITH_HISTORY.entries()) {
    const told = s.history.map(([n, rounds]) => `${n}× ${rounds.map((r) => r.join(' + ')).join(' then ')}`).join('; ');
    it(`H${i + 1} after ${told} — ${describeRow(s)}`, async () => {
      await db.exec(`TRUNCATE public.table_sessions, public.reco_learning, public.reco_learned_visits RESTART IDENTITY CASCADE`);
      for (let k = 0; k < 5; k += 1) for (const visit of EVERYDAY) await table([visit]);
      for (const [n, rounds] of s.history) for (let k = 0; k < n; k += 1) await table(rounds);
      judge(s, await run(s));
    });
  }
});
