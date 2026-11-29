/**
 * @vitest-environment node
 *
 * Stari Mlin's suggestions from the first night
 * (20261031090000_vera_suggestions.sql).
 *
 * Before it, Stari Mlin's guests were suggested nothing at all — not on the
 * first night and not after weeks of orders: everything had to pass La
 * Soul's café fit graph, and nothing on an Italian menu without drinks or
 * desserts did. Here, on the real migrations with Zelena Bašta's real menu, its
 * house pairings and a month of its orders beside Stari Mlin's:
 *
 *   - every pizza, pasta, risotto and the steak is suggested something a
 *     waiter there would say, from the first night;
 *   - the grilled chicken leads for pasta and risotto, unless the guest
 *     filtered for vegetarian dishes;
 *   - once Stari Mlin's own tables have a history, what they chose comes
 *     through;
 *   - no Zelena Bašta dish is ever offered at Stari Mlin, and Zelena Bašta's own
 *     suggestions are exactly what they were without this migration;
 *   - a Stari Mlin admin can neither read nor change Zelena Bašta's rules.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  actAs, loadStariMlinMenu, menuDatabase, MENU_TABLE, STARI_MLIN, STARI_MLIN_MENU, stariMlinDish, ZELENA_BASTA, type Db,
} from './harness/fixture-menu';

const L = ZELENA_BASTA;
const V = STARI_MLIN;
const OWNER = '10000000-0000-0000-0000-0000000000c1';
const STARI_ADMIN = '10000000-0000-0000-0000-0000000000c2';
const STARI_TABLE = 'dddddddd-0000-0000-0000-0000000000c2';
const TABLE: Record<string, string> = { [L]: MENU_TABLE, [V]: STARI_TABLE };

interface Dish { id: string; slug: string; name: string; section: string }
/** Stari Mlin's dishes, each with its section and its slug. */
const sectionOf = new Map(STARI_MLIN_MENU.subcategories.map((s) => [s.id as string, s.name as string]));
const slugOf = new Map(Object.entries(STARI_MLIN_MENU.slugs ?? {}).map(([slug, id]) => [id, slug] as [string, string]));
const STARI_DISHES: Dish[] = STARI_MLIN_MENU.menu_items.map((m) => ({
  id: m.id as string,
  slug: slugOf.get(m.id as string) ?? '',
  name: m.name as string,
  section: sectionOf.get(m.subcategory_id as string) ?? '',
}));
const inSection = (...names: string[]) => STARI_DISHES.filter((d) => names.includes(d.section));

const PIZZAS = inSection('Classiche', 'Speciali');
const PASTA_AND_RISOTTO = inSection('Pasta', 'Risotto');
const STEAK = inSection('Bistecca');
const CHICKEN = stariMlinDish('grilled-chicken');
const SALADS = [stariMlinDish('caprese'), stariMlinDish('grilled-vegetables')];
const STARTERS = [stariMlinDish('bruschetta'), stariMlinDish('feta-dip')];

type Placement = 'item' | 'cart' | 'tab' | 'after_meal';
interface Ask {
  at: string;
  placement: Placement;
  cart?: Array<[string, number]>;
  ordered?: string[];
  tags?: string[];
}
interface Row { id: string; recommendation_type: string; source_item_id: string | null; suggested_quantity: number }

/** One table: a session, what it already ordered, and the guest's own request, through the guest function. */
async function ask(d: Db, venue: string, day: string, a: Ask): Promise<Row[]> {
  await d.exec(`SET tirumi.reco_now = '${day} ${a.at} Europe/Sarajevo'`);
  const session = crypto.randomUUID();
  const token = `t-${session.slice(0, 12)}`;
  await d.query(
    `INSERT INTO public.table_sessions(id, table_id, token, is_active, last_heartbeat_at) VALUES ($1, $2, $3, true, now())`,
    [session, TABLE[venue], token]);
  if (a.ordered?.length) {
    const served = a.placement === 'after_meal';
    const { rows } = await d.query<{ id: string }>(
      `INSERT INTO public.orders(table_session_id, total, status, payment_status, payment_method, released_to_kitchen_at, created_at)
       VALUES ($1, 0, $2, 'unpaid', 'cash', now() - interval '50 minutes', now() - interval '50 minutes') RETURNING id`,
      [session, served ? 'served' : 'preparing']);
    for (const id of a.ordered) {
      await d.query(
        `INSERT INTO public.order_items(order_id, menu_item_id, quantity, unit_price, status, served_at)
         SELECT $1, id, 1, price, $3, CASE WHEN $4 THEN now() - interval '25 minutes' END FROM public.menu_items WHERE id = $2`,
        [rows[0].id, id, served ? 'served' : 'pending', served]);
    }
  }
  const cart = a.cart ?? [];
  // As the card sends it: portions only where the whole order is in view.
  const qty = a.placement === 'cart' || a.placement === 'tab' ? cart.map(([, q]) => q) : null;
  try {
    return (await d.query<Row>(
      `SELECT id, recommendation_type, source_item_id, suggested_quantity
         FROM public.guest_get_recommendations($1, $2, $3::uuid[], $4, 'en', 4, '{}'::text[], $5::text[], '{}'::uuid[], $6::int[])`,
      [session, token, cart.map(([id]) => id), a.placement, a.tags ?? [], qty])).rows;
  } finally {
    await d.query(`UPDATE public.table_sessions SET is_active = false WHERE id = $1`, [session]);
    await d.exec(`RESET tirumi.reco_now`);
  }
}

/** One finished visit, `daysAgo` before `day`, at dinner. */
async function visit(d: Db, venue: string, day: string, dishes: string[], daysAgo: number, minute: number) {
  const session = crypto.randomUUID();
  const at = `('${day} 19:00 Europe/Sarajevo'::timestamptz - make_interval(days => ${daysAgo}) + make_interval(mins => ${minute}))`;
  await d.query(
    `INSERT INTO public.table_sessions(id, table_id, token, is_active, last_heartbeat_at, opened_at)
     VALUES ($1, $2, $3, false, ${at}, ${at})`, [session, TABLE[venue], `h-${session.slice(0, 12)}`]);
  await d.query(
    `WITH o AS (
       INSERT INTO public.orders(table_session_id, total, status, payment_status, payment_method,
                                 released_to_kitchen_at, paid_at, created_at)
       VALUES ($1, 0, 'served', 'paid', 'cash', ${at}, ${at}, ${at}) RETURNING id)
     INSERT INTO public.order_items(order_id, menu_item_id, quantity, unit_price, status, served_at)
     SELECT o.id, mi.id, 1, mi.price, 'served', ${at} + interval '20 minutes'
       FROM o, public.menu_items mi WHERE mi.id = ANY($2::uuid[])`,
    [session, dishes]);
}

async function asOwner<T>(d: Db, run: () => Promise<T>) {
  await actAs(d, OWNER);
  try { return await run(); } finally { await actAs(d, null); }
}

/** Zelena Bašta's names → ids, its own dishes only (Stari Mlin has dishes of the same names). */
const zelenaIds = new Map<string, string>();
const zelena = (name: string) => {
  const id = zelenaIds.get(name.toLowerCase());
  if (!id) throw new Error(`not on Zelena Bašta's menu: ${name}`);
  return id;
};

/**
 * The baseline database with both menus: Zelena Bašta's (from the fixture
 * the harness loads) and Stari Mlin's with its house pairings. Suggestions
 * are on, with no holdout and no exploration.
 */
async function build(): Promise<Db> {
  const d = await menuDatabase();
  await loadStariMlinMenu(d);
  await d.exec(`
    GRANT USAGE ON SCHEMA public TO anon, authenticated;
    INSERT INTO auth.users(id) VALUES ('${OWNER}'), ('${STARI_ADMIN}');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES ('${OWNER}', 'admin', NULL), ('${STARI_ADMIN}', 'admin', '${V}');
    INSERT INTO public.tables(id, table_number, qr_token, venue_id) VALUES ('${STARI_TABLE}', 801, 'vs-stari', '${V}');
    UPDATE public.restaurant_settings SET recommendations_enabled = true, reco_holdout_pct = 0, reco_exploration = 0;
  `);
  return d;
}

let db: Db;
let DAY = '';
const offeredAtStariMlin: string[] = [];
/** Every answer at Stari Mlin, so the last test can check none of it was Zelena Bašta's. */
const atStariMlin = async (a: Ask) => {
  const rows = await ask(db, V, DAY, a);
  offeredAtStariMlin.push(...rows.map((r) => r.id));
  return rows;
};
const ids = (rows: Row[]) => rows.map((r) => r.id);

beforeAll(async () => {
  db = await build();
  DAY = (await db.query<{ d: string }>(`SELECT to_char(now() AT TIME ZONE 'Europe/Sarajevo', 'YYYY-MM-DD') AS d`)).rows[0].d;
  const { rows: own } = await db.query<{ id: string; name: string }>(
    `SELECT id, btrim(name) AS name FROM public.menu_items WHERE venue_id = '${L}'`);
  for (const r of own) zelenaIds.set(r.name.toLowerCase(), r.id);
  // A month of Zelena Bašta.
  const month: Array<[number, string[]]> = [
    [15, ['House Burger', 'Coca-Cola']], [10, ['Truffle Pasta', 'Lemon Iced Tea']],
    [10, ['Cappuccino', 'Butter Croissant']], [8, ['Lava Cake', 'Espresso']], [6, ['Pesto Risotto', 'Sparkling Water']],
  ];
  let k = 0;
  for (const [n, dishes] of month) for (let i = 0; i < n; i++) await visit(db, L, DAY, dishes.map(zelena), 1 + (k++ % 25), i % 60);
  await asOwner(db, () => db.query(`SELECT public.refresh_menu_intelligence()`));
}, 240_000);
afterAll(async () => { await db?.close(); });

describe('the Stari Mlin menu', () => {
  it('gives Stari Mlin its pairings, by section, as Stari Mlin\'s rules', async () => {
    const { rows } = await db.query<{ venue_id: string; n: number; sections: number }>(
      `SELECT r.venue_id, count(*)::int AS n, count(DISTINCT r.source_subcategory_id)::int AS sections
         FROM public.menu_item_recommendations r JOIN public.menu_items mi ON mi.id = r.recommended_item_id
        WHERE mi.venue_id = '${V}' GROUP BY 1`);
    // Pasta, Risotto, the two pizza sections and the steak.
    expect(rows).toEqual([{ venue_id: V, n: 15, sections: 5 }]);
  });

  it('reads Italian sections: the salads are salads, the chicken is an extra', async () => {
    const { rows } = await db.query<{ id: string; kind: string }>(
      `SELECT mi.id, public.reco_kind(mi.name, s.name, mi.meal_role, mi.station) AS kind
         FROM public.menu_items mi JOIN public.subcategories s ON s.id = mi.subcategory_id WHERE mi.venue_id = '${V}'`);
    const kind = Object.fromEntries(rows.map((r) => [STARI_DISHES.find((d) => d.id === r.id)?.slug, r.kind]));
    expect(kind).toMatchObject({
      caprese: 'salad', 'grilled-vegetables': 'salad', bruschetta: 'appetizer', 'feta-dip': 'appetizer',
      'grilled-chicken': 'extra', margherita: 'plate', 'truffle-pasta': 'plate', 'ribeye-platter': 'plate',
    });
  });
});

describe('Stari Mlin on its first night', () => {
  it('suggests the grilled chicken first with every pasta and risotto, on the dish and in the cart', async () => {
    for (const dish of PASTA_AND_RISOTTO) {
      for (const placement of ['item', 'cart'] as const) {
        const rows = await atStariMlin({ at: '20:00', placement, cart: [[dish.id, 1]] });
        expect(rows[0]?.id, `${placement}: ${dish.name}`).toBe(CHICKEN);
        expect(rows[0].recommendation_type).toBe('add_on');
        expect(rows[0].source_item_id).toBe(dish.id);
        // Then a salad, never another main.
        for (const r of rows.slice(1)) expect(SALADS).toContain(r.id);
      }
    }
  });

  it('the chicken still leads while the engine explores, as it does in production', async () => {
    // Exploration gives each dish a random lift per table (seeded by the
    // table): the salads' priorities are low enough that it never overtakes.
    await db.exec(`UPDATE public.restaurant_settings SET reco_exploration = 15 WHERE venue_id = '${V}'`);
    try {
      for (const dish of PASTA_AND_RISOTTO) {
        for (let i = 1; i <= 20; i++) {
          await db.exec('BEGIN');
          try {
            await db.query(`SELECT set_config('tirumi.venue', '${V}', true), set_config('tirumi.reco_now', $1, true)`,
              [`${DAY} 20:00 Europe/Sarajevo`]);
            const { rows } = await db.query<{ id: string }>(
              `SELECT id FROM public.rank_recommendations(ARRAY[$1::uuid], 'cart', 'en', 1, $2::uuid, '{}'::text[], NULL)`,
              [dish.id, `eeeeeeee-0000-4000-8000-${String(i).padStart(12, '0')}`]);
            expect(rows[0]?.id, `${dish.name}, table ${i}`).toBe(CHICKEN);
          } finally {
            await db.exec('ROLLBACK');
          }
        }
      }
    } finally {
      await db.exec(`UPDATE public.restaurant_settings SET reco_exploration = 0 WHERE venue_id = '${V}'`);
    }
  });

  it('a guest who filtered for vegetarian dishes is never offered the chicken, but still a salad', async () => {
    for (const dish of PASTA_AND_RISOTTO) {
      const rows = await atStariMlin({ at: '20:00', placement: 'cart', cart: [[dish.id, 1]], tags: ['vegetarian'] });
      expect(ids(rows), dish.name).not.toContain(CHICKEN);
      expect(SALADS).toContain(rows[0]?.id);
    }
  });

  it('with the chicken already in the cart, a salad', async () => {
    const rows = await atStariMlin({ at: '20:00', placement: 'cart', cart: [[stariMlinDish('truffle-pasta'), 1], [CHICKEN, 1]] });
    expect(SALADS).toContain(rows[0]?.id);
    expect(ids(rows)).not.toContain(CHICKEN);
  });

  it('suggests a salad or a starter to share with every pizza, never the chicken', async () => {
    for (const dish of PIZZAS) {
      for (const placement of ['item', 'cart'] as const) {
        const rows = await atStariMlin({ at: '20:00', placement, cart: [[dish.id, 1]] });
        expect([...SALADS, ...STARTERS], `${placement}: ${dish.name}`).toContain(rows[0]?.id);
        for (const r of rows) expect([...SALADS, ...STARTERS]).toContain(r.id);
      }
    }
    // The classics already have tomato and mozzarella: grilled vegetables, not a caprese.
    expect((await atStariMlin({ at: '20:00', placement: 'cart', cart: [[stariMlinDish('margherita'), 1]] }))[0].id)
      .toBe(stariMlinDish('grilled-vegetables'));
    expect((await atStariMlin({ at: '20:00', placement: 'cart', cart: [[stariMlinDish('truffle-pizza'), 1]] }))[0].id)
      .toBe(stariMlinDish('caprese'));
  });

  it('offers the rib-eye platter the caprese first, then a starter to share (as reco-quality.test.ts)', async () => {
    for (const placement of ['item', 'cart'] as const) {
      const rows = await atStariMlin({ at: '20:00', placement, cart: [[STEAK[0].id, 1]] });
      expect(rows[0]?.id, placement).toBe(stariMlinDish('caprese'));
      expect(STARTERS, placement).toContain(rows[1]?.id);
      expect(ids(rows)).not.toContain(CHICKEN);
    }
  });

  it('a pizza with a starter already chosen is offered a salad, not a second starter', async () => {
    const rows = await atStariMlin({ at: '20:00', placement: 'cart', cart: [[stariMlinDish('margherita'), 1], [stariMlinDish('bruschetta'), 1]] });
    expect(SALADS).toContain(rows[0]?.id);
    for (const r of rows) expect(STARTERS).not.toContain(r.id);
  });

  it('suggests nothing where nothing fits: a starter alone, the tab and after the meal', async () => {
    expect(await atStariMlin({ at: '20:00', placement: 'cart', cart: [[stariMlinDish('bruschetta'), 1]] })).toEqual([]);
    expect(await atStariMlin({ at: '20:00', placement: 'item', cart: [[stariMlinDish('caprese'), 1]] })).toEqual([]);
    // No drinks on the menu: nothing for the table while it waits.
    expect(await atStariMlin({ at: '20:15', placement: 'tab', ordered: [stariMlinDish('margherita'), stariMlinDish('truffle-pasta')] })).toEqual([]);
    // No desserts or coffee: nothing after the meal.
    expect(await atStariMlin({ at: '21:00', placement: 'after_meal', ordered: [stariMlinDish('truffle-pizza')] })).toEqual([]);
  });

  it('works for a guest exactly as for the database owner: the rules\' access rules are not in the way', async () => {
    const session = crypto.randomUUID();
    await db.query(`INSERT INTO public.table_sessions(id, table_id, token, is_active, last_heartbeat_at)
                    VALUES ($1, '${TABLE[V]}', 'anon-guest-token', true, now())`, [session]);
    await db.exec(`SET tirumi.reco_now = '${DAY} 20:00 Europe/Sarajevo'`);
    await db.exec('SET ROLE anon');
    try {
      const { rows } = await db.query<Row>(
        `SELECT id FROM public.guest_get_recommendations($1, 'anon-guest-token', ARRAY['${stariMlinDish('truffle-pasta')}']::uuid[], 'cart')`,
        [session]);
      expect(rows[0]?.id).toBe(CHICKEN);
    } finally {
      await db.exec('RESET ROLE');
      await db.exec('RESET tirumi.reco_now');
    }
  });
});

describe('Stari Mlin once its tables have a history', () => {
  beforeAll(async () => {
    const weeks: Array<[number, string[]]> = [
      [10, ['margherita', 'caprese']], [6, ['truffle-pizza', 'bruschetta']], [6, ['burrata-pizza', 'grilled-vegetables']],
      [8, ['truffle-pasta', 'grilled-chicken']], [5, ['alfredo-fettuccine', 'grilled-chicken']],
      [6, ['truffle-risotto', 'grilled-chicken']], [4, ['pesto-risotto', 'caprese']],
      [4, ['ribeye-platter', 'bruschetta']], [3, ['ribeye-platter', 'feta-dip']], [5, ['pepperoni']],
      [3, ['arrabbiata', 'grilled-chicken']],
    ];
    let k = 0;
    for (const [n, slugs] of weeks) {
      for (let i = 0; i < n; i++) await visit(db, V, DAY, slugs.map((s) => stariMlinDish(s)), 1 + (k++ % 14), (k * 7) % 120);
    }
    await asOwner(db, () => db.query(`SELECT public.refresh_menu_intelligence()`));
  }, 120_000);

  it('offers what its own tables chose, and says so', async () => {
    // Ten Margherita tables took the caprese: it now leads over the house pairing.
    const margherita = await atStariMlin({ at: '20:00', placement: 'cart', cart: [[stariMlinDish('margherita'), 1]] });
    expect(margherita[0].id).toBe(stariMlinDish('caprese'));
    expect(margherita[0].recommendation_type).toBe('frequently_bought_together');
    const truffle = await atStariMlin({ at: '20:00', placement: 'item', cart: [[stariMlinDish('truffle-pizza'), 1]] });
    expect(truffle[0].id).toBe(stariMlinDish('bruschetta'));
    expect(truffle[0].recommendation_type).toBe('frequently_bought_together');
    const { rows } = await db.query<{ e: { kind: string } }>(
      `SELECT public.suggestion_evidence($1, $2) AS e`, [stariMlinDish('margherita'), stariMlinDish('caprese')]);
    expect(['qualitative', 'quantified']).toContain(rows[0].e.kind);
  });

  it('still leads with the chicken for pasta and risotto', async () => {
    for (const dish of PASTA_AND_RISOTTO) {
      const rows = await atStariMlin({ at: '20:00', placement: 'cart', cart: [[dish.id, 1]] });
      expect(rows[0]?.id, dish.name).toBe(CHICKEN);
    }
  });

  it('never offers a Zelena Bašta dish, whichever source proposed it', () => {
    expect(offeredAtStariMlin.length).toBeGreaterThan(50);
    const ours = new Set(STARI_DISHES.map((d) => d.id));
    expect(offeredAtStariMlin.filter((id) => !ours.has(id))).toEqual([]);
  });
});

describe('suggestion rules belong to a restaurant', () => {
  const asUser = async <T>(user: string, venueHeader: string | null, run: () => Promise<T>) => {
    await actAs(db, user);
    await db.query(`SELECT set_config('request.headers', $1, false)`,
      [venueHeader ? JSON.stringify({ 'x-venue': venueHeader }) : '']);
    await db.exec('SET ROLE authenticated');
    try { return await run(); } finally {
      await db.exec('RESET ROLE');
      await db.query(`SELECT set_config('request.headers', '', false)`);
      await actAs(db, null);
    }
  };
  // The rules alone: joined to the menu, the menu's own lens would hide a leak.
  const ruleVenues = async () => (await db.query<{ v: string }>(
    `SELECT DISTINCT venue_id AS v FROM public.menu_item_recommendations ORDER BY 1`)).rows.map((r) => r.v);

  it('a Stari Mlin admin sees only Stari Mlin\'s rules, even asking for Zelena Bašta\'s', async () => {
    expect(await asUser(STARI_ADMIN, 'stari-mlin', ruleVenues)).toEqual([V]);
    expect(await asUser(STARI_ADMIN, 'zelena-basta', ruleVenues)).toEqual([V]);
    expect(await asUser(STARI_ADMIN, null, ruleVenues)).toEqual([V]);
  });

  it('a Stari Mlin admin cannot change, remove or add Zelena Bašta\'s rules', async () => {
    const before = (await db.query<{ id: string; priority: number; enabled: boolean }>(
      `SELECT id, priority, enabled FROM public.menu_item_recommendations WHERE venue_id = '${L}' ORDER BY id`)).rows;
    expect(before.length).toBeGreaterThan(0);
    await asUser(STARI_ADMIN, 'zelena-basta', async () => {
      const changed = await db.query(`UPDATE public.menu_item_recommendations SET priority = 1, enabled = false
                                       WHERE venue_id = '${L}' RETURNING id`);
      expect(changed.rows).toEqual([]);
      const removed = await db.query(`DELETE FROM public.menu_item_recommendations WHERE venue_id = '${L}' RETURNING id`);
      expect(removed.rows).toEqual([]);
      // A rule suggesting a Zelena Bašta dish is Zelena Bašta's, whatever the request says.
      await expect(db.query(
        `INSERT INTO public.menu_item_recommendations(source_item_id, recommended_item_id, recommendation_type, priority)
         VALUES ($1, $2, 'pair_with', 50)`, [zelena('House Burger'), zelena('Coca-Cola')])).rejects.toThrow();
      await expect(db.query(
        `INSERT INTO public.menu_item_recommendations(source_item_id, recommended_item_id, recommendation_type, priority, venue_id)
         VALUES ($1, $2, 'pair_with', 50, '${V}')`, [zelena('House Burger'), zelena('Coca-Cola')])).rejects.toThrow();
    });
    const after = (await db.query(
      `SELECT id, priority, enabled FROM public.menu_item_recommendations WHERE venue_id = '${L}' ORDER BY id`)).rows;
    expect(after).toEqual(before);
  });

  it('a Stari Mlin admin manages Stari Mlin\'s own, and a rule cannot mix the two restaurants', async () => {
    await asUser(STARI_ADMIN, 'stari-mlin', async () => {
      const { rows } = await db.query<{ venue_id: string }>(
        `INSERT INTO public.menu_item_recommendations(source_item_id, recommended_item_id, recommendation_type, priority)
         VALUES ($1, $2, 'pair_with', 40) RETURNING venue_id`, [stariMlinDish('pepperoni'), stariMlinDish('feta-dip')]);
      expect(rows).toEqual([{ venue_id: V }]);
      await db.query(`UPDATE public.menu_item_recommendations SET priority = 45 WHERE source_item_id = $1`, [stariMlinDish('pepperoni')]);
      // A Zelena Bašta dish as what it goes with: refused.
      await expect(db.query(
        `INSERT INTO public.menu_item_recommendations(source_item_id, recommended_item_id, recommendation_type, priority)
         VALUES ($1, $2, 'pair_with', 40)`, [zelena('House Burger'), stariMlinDish('bruschetta')])).rejects.toThrow(/Not available at this restaurant/);
      await db.query(`DELETE FROM public.menu_item_recommendations WHERE source_item_id = $1`, [stariMlinDish('pepperoni')]);
    });
    expect((await db.query(`SELECT 1 FROM public.menu_item_recommendations WHERE source_item_id = $1`, [stariMlinDish('pepperoni')])).rows)
      .toEqual([]);
  });

  it('the owner sees each restaurant\'s rules in that restaurant, one at a time', async () => {
    expect(await asUser(OWNER, 'stari-mlin', ruleVenues)).toEqual([V]);
    expect(await asUser(OWNER, 'zelena-basta', ruleVenues)).toEqual([L]);
  });

  it('a guest reads no rules at all', async () => {
    await db.exec('SET ROLE anon');
    try {
      await expect(db.query(`SELECT 1 FROM public.menu_item_recommendations LIMIT 1`)).rejects.toThrow(/permission denied/);
    } finally { await db.exec('RESET ROLE'); }
  });
});
