/**
 * Demo seed for the floor plan (i5/floor): Casa Demo's three sections drawn as rooms, so the plan is on every staff
 * screen the first time the demo opens: the terrace, the dining room with its bar, the garden with its tree.
 *
 * Called by seedPhase1() on the first seed and on every keepAlive, so it is idempotent: a section is drawn only while none
 * of its tables has a place yet (a manager's later change is theirs), and its shapes are replaced by the same ones.
 * Tables keep their numbers and QR codes; only where they stand (and how many they seat) is set.
 */
import type { SqlDb } from '../../backend/types';
import { RESTAURANT } from '../../brand';
import { SECTIONS, tableId } from '../restaurant';

const VENUE = RESTAURANT.dbId;

type Shape = 'round' | 'square' | 'long';
interface T { n: number; shape: Shape; x: number; y: number; w: number; h: number; seats: number }
interface Item { kind: 'wall' | 'bar' | 'door' | 'pillar'; x: number; y: number; w: number; h: number; label?: string }

export const PLANS: Record<string, { cols: number; rows: number; tables: T[]; items: Item[] }> = {
  // Outdoors: a railing along the front with the entrance in it.
  [SECTIONS[0].id]: {
    cols: 24, rows: 14,
    items: [{ kind: 'wall', x: 0, y: 13, w: 24, h: 1 }, { kind: 'door', x: 10, y: 13, w: 4, h: 1, label: 'Entrance' }],
    tables: [
      { n: 1, shape: 'round', x: 2, y: 2, w: 2, h: 2, seats: 2 },
      { n: 2, shape: 'round', x: 6, y: 2, w: 2, h: 2, seats: 2 },
      { n: 3, shape: 'round', x: 10, y: 2, w: 3, h: 3, seats: 4 },
      { n: 4, shape: 'long', x: 16, y: 2, w: 6, h: 2, seats: 6 },
      { n: 5, shape: 'square', x: 4, y: 7, w: 3, h: 3, seats: 4 },
    ],
  },
  // Inside: the bar at the back, the door at the front, one long table down the middle.
  [SECTIONS[1].id]: {
    cols: 24, rows: 16,
    items: [
      { kind: 'wall', x: 0, y: 0, w: 24, h: 1 }, { kind: 'wall', x: 0, y: 1, w: 1, h: 15 },
      { kind: 'bar', x: 17, y: 1, w: 6, h: 2, label: 'Bar' }, { kind: 'door', x: 9, y: 15, w: 4, h: 1, label: 'Door' },
    ],
    tables: [
      { n: 6, shape: 'square', x: 3, y: 3, w: 3, h: 3, seats: 4 },
      { n: 7, shape: 'square', x: 3, y: 8, w: 3, h: 3, seats: 4 },
      { n: 8, shape: 'round', x: 8, y: 3, w: 3, h: 3, seats: 4 },
      { n: 9, shape: 'long', x: 13, y: 3, w: 2, h: 6, seats: 6 },
      { n: 10, shape: 'long', x: 9, y: 10, w: 6, h: 2, seats: 8 },
    ],
  },
  // The garden: a fence, a gate and a tree.
  [SECTIONS[2].id]: {
    cols: 24, rows: 14,
    items: [{ kind: 'wall', x: 0, y: 0, w: 24, h: 1 }, { kind: 'door', x: 0, y: 6, w: 1, h: 3, label: 'Gate' }, { kind: 'pillar', x: 11, y: 6, w: 2, h: 2, label: 'Tree' }],
    tables: [
      { n: 11, shape: 'round', x: 3, y: 3, w: 3, h: 3, seats: 4 },
      { n: 12, shape: 'round', x: 8, y: 3, w: 3, h: 3, seats: 4 },
      { n: 13, shape: 'long', x: 14, y: 3, w: 6, h: 2, seats: 8 },
      { n: 14, shape: 'round', x: 6, y: 8, w: 3, h: 3, seats: 4 },
    ],
  },
};

export async function seedFloor(db: SqlDb, _now: Date): Promise<void> {
  // A database without the floor plan migration has nothing to seed into.
  const has = await db.query(`SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tables' AND column_name = 'plan_x'`);
  if (has.rows.length === 0) return;

  for (const section of SECTIONS) {
    const plan = PLANS[section.id];
    const placed = await db.query(`SELECT 1 FROM public.tables WHERE venue_id = $1 AND section_id = $2 AND plan_x IS NOT NULL LIMIT 1`, [VENUE, section.id]);
    if (placed.rows.length > 0) continue;
    await db.query(`UPDATE public.sections SET plan_cols = $2, plan_rows = $3 WHERE id = $1`, [section.id, plan.cols, plan.rows]);
    for (const t of plan.tables) {
      await db.query(
        `UPDATE public.tables SET plan_x = $2, plan_y = $3, plan_w = $4, plan_h = $5, plan_shape = $6, seats = $7 WHERE id = $1 AND venue_id = $8`,
        [tableId(t.n), t.x, t.y, t.w, t.h, t.shape, t.seats, VENUE]);
    }
    await db.query(`DELETE FROM public.floor_plan_items WHERE venue_id = $1 AND section_id = $2`, [VENUE, section.id]);
    for (const [i, item] of plan.items.entries()) {
      await db.query(
        `INSERT INTO public.floor_plan_items(venue_id, section_id, kind, x, y, w, h, label, sort_order) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [VENUE, section.id, item.kind, item.x, item.y, item.w, item.h, item.label ?? null, i]);
    }
  }
}
