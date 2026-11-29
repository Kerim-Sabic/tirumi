/**
 * @vitest-environment node
 *
 * The halal rule: the menu holds no alcohol. menu_items_no_alcohol refuses a
 * dish classed as alcohol, whether it is added that way or changed to it
 * later, so nothing downstream (suggestions, the guest menu) ever has to
 * filter one out.
 */
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase } from '../../scripts/db-harness.mjs';

type Db = {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
  exec: (sql: string) => Promise<unknown>;
  close: () => Promise<void>;
};

const CAT = 'aaaaaaaa-0000-0000-0000-0000000000c1';
const SUB = 'bbbbbbbb-0000-0000-0000-0000000000c1';
const SALAD = 'cccccccc-0000-4000-8000-0000000000c1';

let db: Db;

async function seed() {
  await db.exec(`
    TRUNCATE public.order_items, public.orders, public.menu_items, public.subcategories, public.categories
      RESTART IDENTITY CASCADE;
    INSERT INTO public.categories(id, name, sort_order) VALUES ('${CAT}', 'Food', 1);
    INSERT INTO public.subcategories(id, category_id, name, sort_order) VALUES ('${SUB}', '${CAT}', 'All', 1);
    INSERT INTO public.menu_items(id, subcategory_id, name, price, is_available, meal_role)
      VALUES ('${SALAD}', '${SUB}', 'Shopska Salad', 13, true, 'starter');
  `);
}

describe('the halal rule', () => {
  beforeAll(async () => { db = await createTestDatabase({ quiet: true }); }, 180_000);
  afterAll(async () => { await db?.close(); });
  beforeEach(seed);

  it('refuses to make a dish an alcohol item', async () => {
    await expect(db.exec(`UPDATE public.menu_items SET meal_role = 'alcohol' WHERE id = '${SALAD}'`))
      .rejects.toThrow(/menu_items_no_alcohol/);
  });

  it('refuses a new alcohol item', async () => {
    await expect(db.exec(`
      INSERT INTO public.menu_items(subcategory_id, name, price, is_available, station, meal_role)
      VALUES ('${SUB}', 'House Red', 9, true, 'bar', 'alcohol')`))
      .rejects.toThrow(/menu_items_no_alcohol/);
  });
});
