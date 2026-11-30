/**
 * @vitest-environment node
 *
 * The demo seed of the floor plan: Casa Demo's three sections are drawn as rooms, every table has a place that fits and
 * stands on no other, a manager's later change is left alone, and running the seed again changes nothing.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { RESTAURANT } from '../../brand';
import { createDemoSchema } from '../../testing/node-database';
import { SECTIONS, seedRestaurant, tableId } from '../restaurant';
import { asRestore } from '../util';
import { blockedBy, inRoom, shapeFits, type PlanShape } from '../../../features/floor/model';
import { PLANS, seedFloor } from './floor';

let db: PGlite;
const now = new Date();

const plan = async () => (await db.query<{ table_number: number; plan_x: number | null; plan_y: number | null; plan_w: number | null; plan_h: number | null; plan_shape: string | null; seats: number | null; section_id: string }>(
  `SELECT table_number, plan_x, plan_y, plan_w, plan_h, plan_shape, seats, section_id FROM public.tables WHERE venue_id = $1 ORDER BY table_number`, [RESTAURANT.dbId])).rows;
const items = async () => (await db.query<{ section_id: string; kind: string; x: number; y: number; w: number; h: number; label: string | null }>(
  `SELECT section_id, kind, x, y, w, h, label FROM public.floor_plan_items WHERE venue_id = $1 ORDER BY section_id, sort_order`, [RESTAURANT.dbId])).rows;

beforeAll(async () => {
  db = await createDemoSchema();
  await asRestore(db, () => seedRestaurant(db, now));
  await seedFloor(db, now);
}, 240_000);
afterAll(async () => { await db?.close(); });

describe('Casa Demo\'s floor plan', () => {
  it('has a place for every one of its 14 tables, in its own section, with seats', async () => {
    const rows = await plan();
    expect(rows).toHaveLength(14);
    for (const r of rows) {
      expect(r.plan_x, `table ${r.table_number}`).not.toBeNull();
      expect(r.seats).toBeGreaterThan(0);
      expect(shapeFits(r.plan_shape as PlanShape, r.plan_w!, r.plan_h!)).toBe(true);
    }
  });

  it('fits each room, with no table on another table, a wall, the bar or a pillar', async () => {
    const rows = await plan();
    const its = await items();
    for (const s of SECTIONS) {
      const { cols, rows: rowsN } = PLANS[s.id];
      const mine = rows.filter((r) => r.section_id === s.id).map((r) => ({ id: String(r.table_number), x: r.plan_x!, y: r.plan_y!, w: r.plan_w!, h: r.plan_h! }));
      expect(mine.map((t) => Number(t.id)).sort((a, b) => a - b), s.name).toEqual([...s.tables]);
      const shapes = its.filter((i) => i.section_id === s.id).map((i) => ({ ...i, kind: i.kind as 'wall' | 'bar' | 'door' | 'pillar' }));
      for (const t of mine) {
        expect(inRoom(t, cols, rowsN), `${s.name} table ${t.id}`).toBe(true);
        expect(blockedBy(t, mine, shapes), `${s.name} table ${t.id}`).toBeNull();
      }
      for (const i of shapes) expect(inRoom(i, cols, rowsN), `${s.name} ${i.kind}`).toBe(true);
    }
  });

  it('draws the dining room\'s bar, a door in each room and the garden\'s tree', async () => {
    const its = await items();
    const of = (n: number) => its.filter((i) => i.section_id === SECTIONS[n].id);
    expect(of(1).find((i) => i.kind === 'bar')?.label).toBe('Bar');
    for (const n of [0, 1, 2]) expect(of(n).some((i) => i.kind === 'door'), SECTIONS[n].name).toBe(true);
    expect(of(2).some((i) => i.kind === 'pillar')).toBe(true);
  });

  it('is idempotent: seeding again changes nothing and adds no shape', async () => {
    const before = [await plan(), await items()];
    await seedFloor(db, now);
    await seedFloor(db, now);
    expect([await plan(), await items()]).toEqual(before);
  });

  it('leaves a manager\'s own plan alone', async () => {
    await db.query(`UPDATE public.tables SET plan_x = 20, plan_y = 10 WHERE id = $1`, [tableId(1)]);
    await db.query(`DELETE FROM public.floor_plan_items WHERE section_id = $1`, [SECTIONS[0].id]);
    await seedFloor(db, now);
    expect((await plan()).find((r) => r.table_number === 1)?.plan_x).toBe(20);
    expect((await items()).filter((i) => i.section_id === SECTIONS[0].id)).toEqual([]);
  });
});
