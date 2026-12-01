/**
 * @vitest-environment node
 *
 * The floor plan (supabase/migrations/20261227000100_floor_plan.sql), against a real PostgreSQL (PGlite): saved only by
 * admin_save_floor_plan (a manager of the restaurant, an idempotency key, an audit row), never for another
 * restaurant's section or tables, with the rules that keep a plan sane (it fits the room, tables do not overlap,
 * shapes match their size) and a guard on the position columns for anyone who tries to write them another way.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase, actAs } from '../../scripts/db-harness.mjs';

type Db = {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
  exec: (sql: string) => Promise<unknown>;
  close: () => Promise<void>;
};
let db: Db;

const VENUE = 'a5000000-0000-4000-8000-000000000001';
const OTHER_VENUE = 'a5000000-0000-4000-8000-000000000002';
const MANAGER = '33333333-3333-3333-3333-333333333333';
const WAITER = '22222222-2222-2222-2222-222222222222';
const OTHER_MANAGER = '55555555-5555-5555-5555-555555555555';
const TERRACE = '5ec70000-0000-4000-8000-000000000001';
const INSIDE = '5ec70000-0000-4000-8000-000000000002';
const OTHER_SECTION = '5ec70000-0000-4000-8000-000000000009';
const T = (n: number) => `dddddddd-0000-0000-0000-0000000000${String(n).padStart(2, '0')}`;
const OTHER_T = T(90);

let keyN = 0;
const key = () => `key-f-${(++keyN).toString().padStart(6, '0')}-${Math.random().toString(36).slice(2, 8)}`;

beforeAll(async () => { db = await createTestDatabase(); }, 120_000);
afterAll(async () => { await db?.close(); });

async function seed() {
  await actAs(db, null);
  await db.exec(`
    TRUNCATE public.floor_plan_items, public.idempotency_keys, public.audit_log, public.table_sessions, public.tables, public.sections
      RESTART IDENTITY CASCADE;
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    INSERT INTO auth.users(id, email) VALUES
      ('${MANAGER}', 'owner@zelenabasta.example'), ('${WAITER}', 'waiter@zelenabasta.example'), ('${OTHER_MANAGER}', 'owner@starimlin.example');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES
      ('${MANAGER}', 'admin', '${VENUE}'), ('${WAITER}', 'staff', '${VENUE}'), ('${OTHER_MANAGER}', 'admin', '${OTHER_VENUE}');
    INSERT INTO public.sections(id, name, color, sort_order, venue_id) VALUES
      ('${TERRACE}', 'Terrace', '#B0641F', 1, '${VENUE}'), ('${INSIDE}', 'Inside', '#5E7F5A', 2, '${VENUE}'),
      ('${OTHER_SECTION}', 'Hall', '#3F7C85', 1, '${OTHER_VENUE}');
    INSERT INTO public.tables(id, table_number, section_id, venue_id) VALUES
      ('${T(1)}', 1, '${TERRACE}', '${VENUE}'), ('${T(2)}', 2, '${TERRACE}', '${VENUE}'), ('${T(3)}', 3, '${TERRACE}', '${VENUE}'),
      ('${T(4)}', 4, '${INSIDE}', '${VENUE}'), ('${T(5)}', 5, NULL, '${VENUE}'),
      ('${OTHER_T}', 1, '${OTHER_SECTION}', '${OTHER_VENUE}');
  `);
}

beforeEach(seed);

type Json = Record<string, unknown> & { tables: Record<string, unknown>[]; items: Record<string, unknown>[] };
const tb = (id: string, x: number | null, y: number | null, w = 3, h = 3, shape = 'square', seats: number | null = 4) =>
  x === null ? { id, x: null, shape, seats } : { id, x, y, w, h, shape, seats };

async function save(user: string | null, section: string, plan: unknown, k = key()) {
  await actAs(db, user);
  try {
    const { rows } = await db.query<{ r: Json }>(`SELECT public.admin_save_floor_plan($1, $2::jsonb, $3) AS r`, [section, JSON.stringify(plan), k]);
    return rows[0].r;
  } finally {
    await actAs(db, null);
  }
}
const refused = (user: string | null, section: string, plan: unknown, k = key()) => save(user, section, plan, k).then(() => 'saved', (e: Error) => e.message);

const rowOf = async (id: string) =>
  (await db.query<Record<string, unknown>>(`SELECT table_number, plan_x, plan_y, plan_w, plan_h, plan_shape, seats, section_id FROM public.tables WHERE id = $1`, [id])).rows[0];

describe('who may save a floor plan', () => {
  const plan = { cols: 24, rows: 16, tables: [tb(T(1), 2, 2)], items: [] };

  it('lets a manager of the restaurant, and nobody else', async () => {
    const saved = await save(MANAGER, TERRACE, plan);
    expect(saved.tables.find((t) => t.id === T(1))).toMatchObject({ x: 2, y: 2, w: 3, h: 3, shape: 'square', seats: 4 });
    expect(await refused(WAITER, TERRACE, plan)).toMatch(/manager of this restaurant/);
    expect(await refused(null, TERRACE, plan)).toMatch(/Sign in first/);
    expect(await refused(OTHER_MANAGER, TERRACE, plan)).toMatch(/manager of this restaurant|not in this restaurant/);
  });

  it('refuses another restaurant\'s section and another restaurant\'s tables', async () => {
    expect(await refused(MANAGER, OTHER_SECTION, { cols: 24, rows: 16, tables: [], items: [] })).toMatch(/section is not in this restaurant/);
    expect(await refused(MANAGER, TERRACE, { cols: 24, rows: 16, tables: [tb(OTHER_T, 1, 1)], items: [] })).toMatch(/not in this restaurant/);
    expect((await rowOf(OTHER_T)).plan_x).toBeNull();
  });

  it('refuses a table of another section, a table twice, and the hidden take-away table', async () => {
    expect(await refused(MANAGER, TERRACE, { cols: 24, rows: 16, tables: [tb(T(4), 1, 1)], items: [] })).toMatch(/Table 4 is not in this section/);
    expect(await refused(MANAGER, TERRACE, { cols: 24, rows: 16, tables: [tb(T(1), 1, 1), tb(T(1), 6, 1)], items: [] })).toMatch(/Table 1 is in the plan twice/);
    // Only take-away itself makes this table; the test switches the guard off to have one.
    await db.exec(`SET session_replication_role = replica; INSERT INTO public.tables(id, table_number, section_id, venue_id, is_takeaway) VALUES ('${T(80)}', 0, '${TERRACE}', '${VENUE}', true); SET session_replication_role = origin;`);
    expect(await refused(MANAGER, TERRACE, { cols: 24, rows: 16, tables: [tb(T(80), 1, 1)], items: [] })).toMatch(/not in this restaurant/);
  });
});

describe('what a plan may hold', () => {
  const room = { cols: 24, rows: 16 };

  it('places tables with a shape, a size and seats, and keeps the number and the QR token', async () => {
    const { rows: [before] } = await db.query<{ qr_token: string }>(`SELECT qr_token FROM public.tables WHERE id = $1`, [T(2)]);
    await save(MANAGER, TERRACE, { ...room, tables: [tb(T(1), 1, 1, 3, 3, 'round', 4), tb(T(2), 6, 1, 6, 2, 'long', 8), tb(T(3), 14, 1, 2, 2, 'square', 2)], items: [] });
    expect(await rowOf(T(2))).toMatchObject({ table_number: 2, plan_x: 6, plan_y: 1, plan_w: 6, plan_h: 2, plan_shape: 'long', seats: 8 });
    expect((await db.query<{ qr_token: string }>(`SELECT qr_token FROM public.tables WHERE id = $1`, [T(2)])).rows[0].qr_token).toBe(before.qr_token);
  });

  it('refuses a table outside the room, an odd size, and a round table that is not round', async () => {
    expect(await refused(MANAGER, TERRACE, { ...room, tables: [tb(T(1), 22, 1, 3, 3)], items: [] })).toMatch(/Table 1 does not fit/);
    expect(await refused(MANAGER, TERRACE, { ...room, tables: [tb(T(1), 1, 15, 3, 3)], items: [] })).toMatch(/Table 1 does not fit/);
    expect(await refused(MANAGER, TERRACE, { ...room, tables: [tb(T(1), 1, 1, 13, 2, 'long')], items: [] })).toMatch(/place or the size is not right/);
    expect(await refused(MANAGER, TERRACE, { ...room, tables: [tb(T(1), -1, 1, 3, 3)], items: [] })).toMatch(/place or the size is not right/);
    expect(await refused(MANAGER, TERRACE, { ...room, tables: [tb(T(1), 1, 1, 4, 2, 'round')], items: [] })).toMatch(/as wide as it is long/);
    expect(await refused(MANAGER, TERRACE, { ...room, tables: [tb(T(1), 1, 1, 3, 3, 'long')], items: [] })).toMatch(/longer than it is wide/);
    expect(await refused(MANAGER, TERRACE, { ...room, tables: [tb(T(1), 1, 1, 3, 3, 'triangle')], items: [] })).toMatch(/round, square or long/);
    expect(await refused(MANAGER, TERRACE, { ...room, tables: [tb(T(1), 1, 1, 3, 3, 'square', 41)], items: [] })).toMatch(/seats are 1 to 40/);
    expect(await refused(MANAGER, TERRACE, { ...room, tables: [{ id: T(1), x: 'abc', y: 1, w: 3, h: 3 }], items: [] })).toMatch(/not a number/);
  });

  it('refuses two tables that overlap, and says which, and undoes the whole save', async () => {
    const msg = await refused(MANAGER, TERRACE, { ...room, tables: [tb(T(1), 1, 1, 3, 3), tb(T(2), 3, 3, 3, 3)], items: [] });
    expect(msg).toMatch(/Tables 1 and 2 overlap/);
    expect((await rowOf(T(1))).plan_x).toBeNull();
    // Touching is not overlapping.
    await save(MANAGER, TERRACE, { ...room, tables: [tb(T(1), 1, 1, 3, 3), tb(T(2), 4, 1, 3, 3)], items: [] });
    expect((await rowOf(T(2))).plan_x).toBe(4);
  });

  it('checks a table left as it was against the new one, and against a smaller room', async () => {
    await save(MANAGER, TERRACE, { ...room, tables: [tb(T(1), 1, 1, 3, 3)], items: [] });
    expect(await refused(MANAGER, TERRACE, { ...room, tables: [tb(T(2), 2, 2, 3, 3)], items: [] })).toMatch(/Tables 1 and 2 overlap/);
    expect(await refused(MANAGER, TERRACE, { cols: 8, rows: 6, tables: [], items: [{ kind: 'wall', x: 0, y: 0, w: 8, h: 1 }] }))
      .toBe('saved');
    await save(MANAGER, TERRACE, { ...room, tables: [tb(T(3), 18, 10, 3, 3)], items: [] });
    expect(await refused(MANAGER, TERRACE, { cols: 12, rows: 8, tables: [], items: [] })).toMatch(/outside the room/);
  });

  it('keeps the room between 8x6 and 60x40', async () => {
    expect(await refused(MANAGER, TERRACE, { cols: 7, rows: 16, tables: [], items: [] })).toMatch(/8 to 60 squares/);
    expect(await refused(MANAGER, TERRACE, { cols: 61, rows: 16, tables: [], items: [] })).toMatch(/8 to 60 squares/);
    expect(await refused(MANAGER, TERRACE, { cols: 24, rows: 41, tables: [], items: [] })).toMatch(/8 to 60 squares/);
    await save(MANAGER, TERRACE, { cols: 40, rows: 30, tables: [], items: [] });
    const { rows: [s] } = await db.query<{ plan_cols: number; plan_rows: number }>(`SELECT plan_cols, plan_rows FROM public.sections WHERE id = $1`, [TERRACE]);
    expect(s).toEqual({ plan_cols: 40, plan_rows: 30 });
  });

  it('un-places a table by saving it without a position, keeping its shape and seats', async () => {
    await save(MANAGER, TERRACE, { ...room, tables: [tb(T(1), 1, 1, 3, 3, 'round', 4)], items: [] });
    await save(MANAGER, TERRACE, { ...room, tables: [tb(T(1), null, null, 3, 3, 'round', 6)], items: [] });
    expect(await rowOf(T(1))).toMatchObject({ plan_x: null, plan_y: null, plan_w: null, plan_h: null, plan_shape: 'round', seats: 6 });
  });

  it('replaces the shapes that are not tables, and checks them', async () => {
    await save(MANAGER, TERRACE, { ...room, tables: [], items: [
      { kind: 'wall', x: 0, y: 0, w: 24, h: 1 }, { kind: 'bar', x: 18, y: 4, w: 5, h: 2, label: 'Bar' }, { kind: 'door', x: 10, y: 15, w: 3, h: 1 },
    ] });
    const { rows } = await db.query<{ kind: string; label: string | null }>(`SELECT kind, label FROM public.floor_plan_items WHERE section_id = $1 ORDER BY sort_order`, [TERRACE]);
    expect(rows).toEqual([{ kind: 'wall', label: null }, { kind: 'bar', label: 'Bar' }, { kind: 'door', label: null }]);
    await save(MANAGER, TERRACE, { ...room, tables: [], items: [{ kind: 'pillar', x: 5, y: 5, w: 1, h: 1 }] });
    expect((await db.query(`SELECT 1 FROM public.floor_plan_items WHERE section_id = $1`, [TERRACE])).rows).toHaveLength(1);

    expect(await refused(MANAGER, TERRACE, { ...room, tables: [], items: [{ kind: 'sofa', x: 1, y: 1, w: 1, h: 1 }] })).toMatch(/wall, a bar, a door or a pillar/);
    expect(await refused(MANAGER, TERRACE, { ...room, tables: [], items: [{ kind: 'wall', x: 20, y: 1, w: 8, h: 1 }] })).toMatch(/wall does not fit/);
    expect(await refused(MANAGER, TERRACE, { ...room, tables: [], items: [{ kind: 'bar', x: 1, y: 1, w: 2, h: 1, label: 'x'.repeat(41) }] })).toMatch(/at most 40/);
    // A refused save left the pillar.
    expect((await db.query<{ kind: string }>(`SELECT kind FROM public.floor_plan_items WHERE section_id = $1`, [TERRACE])).rows).toEqual([{ kind: 'pillar' }]);
  });

  it('keeps one section\'s shapes out of another\'s', async () => {
    await save(MANAGER, TERRACE, { ...room, tables: [], items: [{ kind: 'wall', x: 0, y: 0, w: 24, h: 1 }] });
    await save(MANAGER, INSIDE, { ...room, tables: [], items: [{ kind: 'bar', x: 0, y: 0, w: 4, h: 2 }] });
    const { rows } = await db.query<{ section_id: string; kind: string }>(`SELECT section_id, kind FROM public.floor_plan_items ORDER BY kind`);
    expect(rows).toEqual([{ section_id: INSIDE, kind: 'bar' }, { section_id: TERRACE, kind: 'wall' }]);
  });
});

describe('idempotency and audit', () => {
  const plan = { cols: 24, rows: 16, tables: [tb(T(1), 2, 2)], items: [{ kind: 'wall', x: 0, y: 0, w: 24, h: 1 }] };

  it('answers a replay of the same key with the same plan, once', async () => {
    const k = key();
    const first = await save(MANAGER, TERRACE, plan, k);
    const again = await save(MANAGER, TERRACE, plan, k);
    expect(again).toMatchObject({ replayed: true, section_id: TERRACE });
    expect(again.tables).toEqual(first.tables);
    expect((await db.query(`SELECT 1 FROM public.audit_log WHERE action = 'floor_plan.saved'`)).rows).toHaveLength(1);
    expect((await db.query(`SELECT 1 FROM public.floor_plan_items WHERE section_id = $1`, [TERRACE])).rows).toHaveLength(1);
  });

  it('refuses the same key for a different plan', async () => {
    const k = key();
    await save(MANAGER, TERRACE, plan, k);
    expect(await refused(MANAGER, TERRACE, { ...plan, tables: [tb(T(1), 5, 5)] }, k)).toMatch(/idempotency_conflict/);
    expect(await refused(MANAGER, TERRACE, plan, '')).toMatch(/idempotency key is required/);
  });

  it('writes an audit row with who, the section and the before and after', async () => {
    await save(MANAGER, TERRACE, plan);
    await save(MANAGER, TERRACE, { cols: 30, rows: 16, tables: [tb(T(1), 2, 2), tb(T(2), 7, 2)], items: [] });
    const { rows } = await db.query<{ actor_user_id: string; entity_id: string; reason: string; before_state: Record<string, unknown>; after_state: Record<string, unknown> }>(
      `SELECT actor_user_id, entity_id, reason, before_state, after_state FROM public.audit_log WHERE action = 'floor_plan.saved' ORDER BY created_at, id`);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ actor_user_id: MANAGER, entity_id: TERRACE, reason: 'Terrace' });
    expect(rows[1].before_state).toEqual({ cols: 24, rows: 16, placed: 1, items: 1 });
    expect(rows[1].after_state).toMatchObject({ cols: 30, rows: 16, placed: 2, items: 0 });
  });
});

describe('the other ways to change a table\'s place', () => {
  it('refuses an UPDATE of a position by signed-in staff, and leaves the other columns alone', async () => {
    await actAs(db, WAITER);
    try {
      await expect(db.query(`UPDATE public.tables SET plan_x = 1, plan_y = 1, plan_w = 3, plan_h = 3 WHERE id = $1`, [T(1)])).rejects.toThrow(/Save the floor plan/);
      await expect(db.query(`UPDATE public.tables SET seats = 6 WHERE id = $1`, [T(1)])).rejects.toThrow(/Save the floor plan/);
      await expect(db.query(`UPDATE public.sections SET plan_cols = 30 WHERE id = $1`, [TERRACE])).rejects.toThrow(/Save the floor plan/);
      await db.query(`UPDATE public.tables SET status = 'occupied' WHERE id = $1`, [T(1)]);
    } finally {
      await actAs(db, null);
    }
    expect((await rowOf(T(1))).plan_x).toBeNull();
  });

  it('lets the database itself (a seed, a migration) set positions, and holds a placed table together', async () => {
    await db.exec(`UPDATE public.tables SET plan_x = 2, plan_y = 2, plan_w = 3, plan_h = 3, plan_shape = 'round' WHERE id = '${T(1)}'`);
    expect(await rowOf(T(1))).toMatchObject({ plan_x: 2, plan_shape: 'round' });
    await expect(db.exec(`UPDATE public.tables SET plan_x = NULL WHERE id = '${T(1)}'`)).rejects.toThrow();
    await expect(db.exec(`UPDATE public.tables SET plan_w = 13 WHERE id = '${T(1)}'`)).rejects.toThrow();
  });
});

describe('who may read the plan', () => {
  it('shows staff their restaurant\'s shapes and never another\'s', async () => {
    await save(MANAGER, TERRACE, { cols: 24, rows: 16, tables: [], items: [{ kind: 'wall', x: 0, y: 0, w: 24, h: 1 }] });
    await db.exec(`INSERT INTO public.floor_plan_items(venue_id, section_id, kind, x, y, w, h) VALUES ('${OTHER_VENUE}', '${OTHER_SECTION}', 'bar', 0, 0, 4, 2)`);
    await actAs(db, WAITER);
    await db.exec('SET ROLE authenticated');
    try {
      const { rows } = await db.query<{ kind: string }>(`SELECT kind FROM public.floor_plan_items`);
      expect(rows).toEqual([{ kind: 'wall' }]);
      await expect(db.query(`INSERT INTO public.floor_plan_items(section_id, kind, x, y, w, h) VALUES ('${TERRACE}', 'wall', 0, 0, 1, 1)`)).rejects.toThrow();
    } finally {
      await db.exec('RESET ROLE');
      await actAs(db, null);
    }
    await actAs(db, OTHER_MANAGER);
    await db.exec('SET ROLE authenticated');
    try {
      expect((await db.query<{ kind: string }>(`SELECT kind FROM public.floor_plan_items`)).rows).toEqual([{ kind: 'bar' }]);
    } finally {
      await db.exec('RESET ROLE');
      await actAs(db, null);
    }
  });

  it('is not callable by a guest (no account)', async () => {
    await actAs(db, null);
    await db.exec(`SET ROLE anon`).catch(() => undefined);
    await expect(db.query(`SELECT public.admin_save_floor_plan('${TERRACE}', '{}'::jsonb, 'k')`)).rejects.toThrow();
    await db.exec(`RESET ROLE`).catch(() => undefined);
  });
});
