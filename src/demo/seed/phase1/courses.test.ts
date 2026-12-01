/**
 * @vitest-environment node
 *
 * The demo seed of courses: Casa Demo serves in courses, and table 11 has its soups cooking and its mains held.
 * Built on the demo's own schema and restaurant, without the weeks of history.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { DemoBackend } from '../../backend/router';
import type { Identity } from '../../backend/types';
import { ACCOUNTS, RESTAURANT } from '../../brand';
import { createDemoSchema } from '../../testing/node-database';
import { seedRestaurant } from '../restaurant';
import { asRestore } from '../util';
import { seedMenuTime } from './menu-time';
import { seedModifiers } from './modifiers';
import { DEMO_COURSES_TABLE, seedCourses } from './courses';

let db: PGlite;
const now = new Date();
const WAITER: Identity = { role: 'authenticated', sub: ACCOUNTS.waiter.id, email: ACCOUNTS.waiter.email };

const lines = async () => (await db.query<{ name: string; course: number | null; held: boolean | null; status: string; check_id: string }>(
  `SELECT mi.name, oi.course, oi.course_held AS held, oi.status::text AS status, o.table_session_id AS check_id
     FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id JOIN public.menu_items mi ON mi.id = oi.menu_item_id
     JOIN public.table_sessions s ON s.id = o.table_session_id JOIN public.tables t ON t.id = s.table_id
    WHERE t.table_number = $1 AND s.is_active ORDER BY oi.course, mi.name`, [DEMO_COURSES_TABLE])).rows;

beforeAll(async () => {
  db = await createDemoSchema();
  await asRestore(db, () => seedRestaurant(db, now));
  await seedModifiers(db, now);
  await seedMenuTime(db, now);
  await seedCourses(db, now);
}, 240_000);
afterAll(async () => { await db?.close(); });

describe('Casa Demo: courses', () => {
  it('has courses on, and table 11 with its soups cooking and its mains held', async () => {
    const got = await lines();
    expect(got.map((l) => [l.name, l.course, l.held, l.status])).toEqual([
      ['Mint Lemonade', 1, false, 'preparing'],
      ['Wild Mushroom Soup', 2, false, 'preparing'],
      ['Casa Burger', 3, true, 'pending'],
      ['Truffle Risotto', 3, true, 'pending'],
    ].map(([name, ...rest]) => [expect.stringContaining(String(name).split(' ')[0]), ...rest]));
    const backend = new DemoBackend(db);
    const { data, error } = await backend.rpc<{ next: { name: string } }>('staff_check_courses', { _check_id: got[0].check_id }, WAITER, { 'x-venue': RESTAURANT.slug });
    expect(error).toBeNull();
    expect(data!.next.name).toBe('Mains');
  });

  it('changes nothing on a second run', async () => {
    const before = await lines();
    await seedCourses(db, new Date(now.getTime() + 60_000));
    expect(await lines()).toEqual(before);
  });
});
