/**
 * @vitest-environment node
 *
 * Casa Demo's live floor at four clock times (workstream D, dayparts): the
 * seed seats the floor and places its orders at whatever hour it runs, so a
 * dish limited to a daypart must not make a seated table fail. The clock is
 * tirumi.now (the menu's clock), set for each run.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { seedDemo } from '../../src/demo/seed';
import { ITEM } from '../../src/demo/seed/menu';
import { createDemoSchema } from '../../src/demo/testing/node-database';

const DAY = '2026-12-04';
const CLOCKS = ['08:30', '12:05', '20:00', '23:30'];

let db: PGlite | null = null;
afterEach(async () => { await db?.close(); db = null; });

describe('the demo\'s live floor', () => {
  for (const hour of CLOCKS) {
    it(`seats every table at ${hour} without a refused order`, async () => {
      db = await createDemoSchema();
      await db.exec(`SELECT set_config('tirumi.now', '${DAY} ${hour} Europe/Sarajevo', false)`);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      try {
        await seedDemo(db, new Date(`${DAY}T${hour}:00+01:00`));
        const refused = warn.mock.calls.filter((call) => String(call[0]).includes('could not seat table'));
        expect(refused).toEqual([]);
      } finally {
        warn.mockRestore();
      }
      const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.table_sessions WHERE is_active`);
      expect(rows[0].n).toBeGreaterThan(0);
    }, 240_000);
  }

  it('lets a guest order the dishes the demo walks through in the evening', async () => {
    db = await createDemoSchema();
    await db.exec(`SELECT set_config('tirumi.now', '${DAY} 20:00 Europe/Sarajevo', false)`);
    await seedDemo(db, new Date(`${DAY}T20:00:00+01:00`));
    const { rows } = await db.query<{ id: string; ok: boolean }>(
      `SELECT mi.id, public.menu_item_orderable(mi) AS ok FROM public.menu_items mi WHERE mi.id = ANY($1::uuid[])`,
      [[ITEM.casaBurger, ITEM.truffleRisotto, ITEM.fries, ITEM.burgerCombo]]);
    expect(rows.map((r) => [r.id, r.ok]).sort()).toEqual([
      [ITEM.casaBurger, true], [ITEM.truffleRisotto, true], [ITEM.fries, true], [ITEM.burgerCombo, true],
    ].sort());
  }, 240_000);
});
