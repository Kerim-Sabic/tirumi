import type { Page } from '@playwright/test';
import { test, expect, anOrder } from './staff-fixtures';
import { floorWorld, installFloorStubs, iso, type FloorWorld } from './i5-floor-fixtures';

/**
 * The floor plan (supabase/migrations/20261227000100_floor_plan.sql, src/features/floor), end to end: a manager draws a
 * section (drag, snap, keys, undo, shape, seats, turn, walls) and saves it; the floor monitor, the waiter's phone and
 * Tonight's waiters show the same room with each table's state in words, and a tap does what the list does. Every
 * Supabase call is intercepted, as in the other specs; the stand-in in ./i5-floor-fixtures.ts keeps what is saved. The
 * till's plan is checked on the demo's real database (e2e/i5-floor-demo.spec.ts).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const noSideways = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

const table = (page: Page, n: number) => page.locator(`[data-plan-edit="table"][data-plan-table="${n}"]`);

/** Opens the editor and lets it settle: a key pressed in the first instant would go nowhere. */
async function openPlan(page: Page, url = '/admin/tables?view=plan') {
  await page.goto(url);
  await expect(page.getByTestId('plan-canvas')).toBeVisible();
  await page.waitForTimeout(100);
}

/** Drags an element by whole cells: with the mouse, or on a phone with the pointer events a finger makes. */
async function drag(page: Page, n: number, dx: number, dy: number, touch = false) {
  await table(page, n).scrollIntoViewIfNeeded();
  // The size of a square is read from the element as drawn right now (its width over its squares), not from an
  // earlier measure: the canvas fits itself to the screen, and on a busy machine that happens a moment late.
  const box = (await table(page, n).boundingBox())!;
  const cell = box.width / Number(await table(page, n).getAttribute('data-w'));
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  if (touch) {
    // Events a finger makes, a frame apart as a finger's are, so the screen has drawn between them.
    await table(page, n).evaluate(async (el, [px, py, mx, my]) => {
      const fire = (type: string, cx: number, cy: number) => el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, button: 0, clientX: cx, clientY: cy }));
      const frame = () => new Promise((r) => setTimeout(r, 40));
      fire('pointerdown', px, py);
      await frame();
      fire('pointermove', px + (mx - px) / 2, py + (my - py) / 2);
      await frame();
      fire('pointermove', mx, my);
      await frame();
      fire('pointerup', mx, my);
    }, [x, y, x + dx * cell, y + dy * cell]);
    return;
  }
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx * cell * 0.5, y + dy * cell * 0.5, { steps: 3 });
  await page.mouse.move(x + dx * cell, y + dy * cell, { steps: 4 });
  await page.mouse.up();
}

test.describe('admin: the floor plan editor', () => {
  let world: FloorWorld;

  test.beforeEach(async ({ page, staff }) => {
    staff.orders = [];
    world = floorWorld();
    await installFloorStubs(page, world);
  });

  test('is a tab of Admin → Tables, next to the list, and starts on the first section', async ({ page }) => {
    await page.goto('/admin/tables');
    await expect(page.getByTestId('tables-view-list')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('tables-view-plan').click();
    await expect(page).toHaveURL(/view=plan/);
    await expect(page.getByTestId('plan-tab')).toBeVisible();
    await expect(page.getByTestId('plan-section-Terrace')).toHaveAttribute('aria-pressed', 'true');
    await expect(table(page, 1)).toHaveAttribute('data-x', '2');
    await expect(table(page, 3)).toHaveAttribute('data-w', '6');
    // The table with no place waits in the tray; it is not on the canvas.
    await expect(page.locator('[data-tray-table="4"]')).toHaveAttribute('data-placed', 'false');
    await expect(table(page, 4)).toHaveCount(0);
    await expect(page.getByTestId('plan-save')).toBeDisabled();
    await page.getByTestId('plan-section-Inside').click();
    await expect(table(page, 5)).toBeVisible();
    await expect(page.locator('[data-plan-item="bar"]')).toContainText('Bar');
    await noSideways(page);
  });

  test('a table is dragged to the grid, snaps to a cell, and keeps where it was when it would stand on another', async ({ page, isMobile }) => {
    await openPlan(page);
    await drag(page, 1, 2, 1, isMobile);
    await expect(table(page, 1)).toHaveAttribute('data-x', '4');
    await expect(table(page, 1)).toHaveAttribute('data-y', '3');
    await expect(page.getByTestId('plan-save')).toBeEnabled();
    await expect(page.getByTestId('plan-note')).toContainText('not saved yet');

    // Table 2 stands at 7: three more squares to the right is onto it.
    await drag(page, 1, 3, 0, isMobile);
    await expect(table(page, 1)).toHaveAttribute('data-x', '4');
    await expect(page.getByTestId('plan-note')).toContainText('Tables cannot stand on each other.');
  });

  test('the arrow keys move a table, R turns a long one, Delete takes it off, and undo and redo walk back', async ({ page }) => {
    await openPlan(page);
    await table(page, 2).focus();
    await page.keyboard.press('ArrowRight');
    await expect(table(page, 2)).toHaveAttribute('data-x', '8');
    await page.keyboard.press('Shift+ArrowDown');
    await expect(table(page, 2)).toHaveAttribute('data-y', '5');
    await page.keyboard.press('Control+z');
    await expect(table(page, 2)).toHaveAttribute('data-y', '2');
    await page.keyboard.press('Control+z');
    await expect(table(page, 2)).toHaveAttribute('data-x', '7');
    await page.keyboard.press('Control+Shift+z');
    await expect(table(page, 2)).toHaveAttribute('data-x', '8');

    await table(page, 3).focus();
    await page.keyboard.press('r');
    await expect(table(page, 3)).toHaveAttribute('data-w', '2');
    await expect(table(page, 3)).toHaveAttribute('data-h', '6');

    await table(page, 1).focus();
    await page.keyboard.press('Delete');
    await expect(table(page, 1)).toHaveCount(0);
    await expect(page.locator('[data-tray-table="1"]')).toHaveAttribute('data-placed', 'false');
    await page.getByTestId('plan-undo').click();
    await expect(table(page, 1)).toHaveAttribute('data-x', '2');
  });

  test('places the table in the tray, makes it long with five seats, adds a bar, saves once with a key, and a reload shows it', async ({ page }) => {
    await openPlan(page);
    await page.getByTestId('plan-place-4').click();
    await expect(table(page, 4)).toBeVisible();
    await expect(page.getByTestId('plan-panel')).toContainText('Table 4');
    await page.getByTestId('plan-shape-long').click();
    await expect(table(page, 4)).toHaveAttribute('data-w', '6');
    await expect(table(page, 4)).toHaveAttribute('data-h', '2');
    await page.getByTestId('plan-seats-up').click();
    await expect(page.getByTestId('plan-seats')).toHaveText('5');
    await page.getByTestId('plan-add-bar').click();
    await expect(page.locator('[data-plan-edit="item"][data-kind="bar"]')).toHaveCount(1);

    await page.getByTestId('plan-save').click();
    await expect(page.getByTestId('plan-save')).toBeDisabled();
    await expect.poll(() => world.saves.length).toBe(1);
    const body = world.saves[0] as { _section_id: string; _idempotency_key: string; _plan: { cols: number; rows: number; tables: Record<string, unknown>[]; items: Record<string, unknown>[] } };
    expect(body._section_id).toBe('sec-1');
    expect(body._idempotency_key).toMatch(UUID);
    expect(body._plan.cols).toBe(24);
    expect(body._plan.tables).toHaveLength(4);
    expect(body._plan.tables.find((t) => t.id === 't4')).toMatchObject({ w: 6, h: 2, shape: 'long', seats: 5 });
    expect(body._plan.tables.find((t) => t.id === 't4')!.x).not.toBeNull();
    expect(body._plan.items.map((i) => i.kind).sort()).toEqual(['bar', 'wall']);
    // Nothing but this section's own shapes: Inside's bar is not in it.
    expect(body._plan.items.some((i) => i.label === 'Door')).toBe(false);

    await page.reload();
    await expect(table(page, 4)).toHaveAttribute('data-w', '6');
    await expect(page.locator('[data-tray-table="4"]')).toHaveAttribute('data-placed', 'true');
  });

  test('a refusal from the database is shown, and a retry of the same plan repeats its key', async ({ page, isMobile }) => {
    world.refuse = 'Tables 1 and 2 overlap';
    await openPlan(page);
    await drag(page, 1, 0, 6, isMobile);
    await page.getByTestId('plan-save').click();
    await expect(page.getByTestId('plan-error')).toContainText('Tables 1 and 2 overlap');
    await page.getByTestId('plan-save').click();
    await expect.poll(() => world.saves.length).toBe(2);
    expect((world.saves[1] as { _idempotency_key: string })._idempotency_key).toBe((world.saves[0] as { _idempotency_key: string })._idempotency_key);
    // Changed plan, new key.
    await drag(page, 1, 0, 1, isMobile);
    world.refuse = null;
    await page.getByTestId('plan-save').click();
    await expect.poll(() => world.saves.length).toBe(3);
    expect((world.saves[2] as { _idempotency_key: string })._idempotency_key).not.toBe((world.saves[0] as { _idempotency_key: string })._idempotency_key);
  });

  test('changes made in one section are kept when another is looked at, and Discard puts the saved plan back', async ({ page }) => {
    await openPlan(page);
    await table(page, 1).focus();
    await page.keyboard.press('ArrowRight');
    await page.getByTestId('plan-section-Inside').click();
    await expect(page.getByTestId('plan-section-Terrace').getByLabel('has unsaved changes')).toBeVisible();
    await page.getByTestId('plan-section-Terrace').click();
    await expect(table(page, 1)).toHaveAttribute('data-x', '3');
    await page.getByTestId('plan-discard').click();
    await expect(table(page, 1)).toHaveAttribute('data-x', '2');
    await expect(page.getByTestId('plan-save')).toBeDisabled();
  });

  test('works with the buttons alone: select, move, turn, resize, seats (a phone)', async ({ page }) => {
    await openPlan(page);
    await table(page, 3).click();
    await expect(page.getByTestId('plan-panel')).toContainText('Table 3');
    await page.getByTestId('plan-down').click();
    await expect(table(page, 3)).toHaveAttribute('data-y', '3');
    await page.getByTestId('plan-turn').click();
    await expect(table(page, 3)).toHaveAttribute('data-h', '6');
    await page.getByTestId('plan-shorter').click();
    await expect(table(page, 3)).toHaveAttribute('data-h', '5');
    await page.getByTestId('plan-seats-down').click();
    await expect(page.getByTestId('plan-seats')).toHaveText('5');
    for (const id of ['plan-up', 'plan-left', 'plan-longer', 'plan-turn']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(43.5);
      expect(box!.width).toBeGreaterThanOrEqual(43.5);
    }
    await noSideways(page);
  });

  test('the room can be made bigger, but not smaller than its tables', async ({ page }) => {
    await openPlan(page);
    await page.getByRole('button', { name: 'Make the room wider' }).click();
    await expect(page.getByTestId('plan-cols')).toHaveText('25 wide');
    for (let i = 0; i < 12; i += 1) await page.getByRole('button', { name: 'Make the room narrower' }).click();
    await expect(page.getByTestId('plan-note')).toContainText('outside the smaller room');
  });
});

test.describe('the floor, on every staff screen', () => {
  let world: FloorWorld;

  test.beforeEach(async ({ page, staff }) => {
    world = floorWorld();
    const t = (n: number) => ({ tables: { table_number: n } });
    staff.orders = [
      anOrder({ id: 'o5', status: 'ready', table_session_id: 'session-5', table_sessions: t(5), ready_at: iso(3) }),
      anOrder({ id: 'o1', status: 'preparing', table_session_id: 'session-1', table_sessions: t(1) }),
    ];
    staff.waiterCalls = [{ id: 'c2', status: 'pending', created_at: iso(2), table_session_id: 'session-2', acknowledged_by: null, acknowledged_at: null, table_sessions: t(2) }];
    staff.billRequests = [{ id: 'b3', status: 'pending', created_at: iso(4), table_session_id: 'session-3', acknowledged_by: null, acknowledged_at: null, table_sessions: t(3) }];
    await installFloorStubs(page, world, () => staff.orders);
  });

  test('the floor monitor shows the drawn room first, every table with its state in words, and a tap opens it', async ({ page }) => {
    await page.goto('/waiter/monitor');
    const plan = page.getByTestId('floor-plan');
    await expect(plan).toBeVisible();
    await expect(page.getByRole('button', { name: 'Plan', exact: true })).toHaveAttribute('aria-pressed', 'true');
    // The name of each table says its state in full; the table itself shows the word (a short one on a small table).
    for (const [n, word, shown] of [[5, 'Food up', /Food up/i], [2, 'Calling', /Calling/i], [3, 'Wants bill', /Bill/i], [1, 'Ordered', /Ordered/i], [6, 'Seated', /Seated/i], [7, 'Free', /Free/i]] as const) {
      const button = plan.getByRole('button', { name: new RegExp(`^Table ${n}\\. ${word}`) });
      await expect(button, `table ${n}`).toBeVisible();
      await expect(button).toContainText(shown);
    }
    // The table with no place yet is still there, in a row below the others.
    await expect(plan.getByRole('button', { name: /^Table 4\. Free/ })).toBeVisible();
    // Elapsed time and the waiter's initials.
    const t5 = plan.getByRole('button', { name: /^Table 5\./ });
    await expect(t5).toContainText('MP');
    await expect(t5).toContainText(/\d+m/);
    // A drawn room: the bar and the door.
    await expect(plan.locator('[data-plan-item="bar"]')).toBeVisible();

    await t5.click();
    await expect(page.getByRole('dialog')).toContainText('Table 5');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'By table', exact: true }).click();
    await expect(page.getByTestId('floor-plan')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Table 5 — Food up/ })).toBeVisible();
    await page.getByRole('button', { name: 'Plan', exact: true }).click();
    await expect(page.getByTestId('floor-plan')).toBeVisible();
    // It is remembered.
    await page.reload();
    await expect(page.getByRole('button', { name: 'Plan', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await noSideways(page);
  });

  test('a restaurant that never drew its room still has a floor: the list first, and the plan puts every table in a row', async ({ page }) => {
    world.tables = world.tables.map((t) => ({ ...t, plan_x: null, plan_y: null, plan_w: null, plan_h: null, plan_shape: null }));
    world.items = [];
    await page.goto('/waiter/monitor');
    await expect(page.getByRole('button', { name: 'By table', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Plan', exact: true }).click();
    const plan = page.getByTestId('floor-plan');
    for (let n = 1; n <= 7; n += 1) await expect(plan.locator(`[data-plan-table="${n}"]`)).toBeVisible();
    await expect(plan.getByRole('button', { name: /^Table 5\. Food up/ })).toBeVisible();
  });

  test('the waiter\'s phone has a Plan beside the list: my tables in their state, the others faint, a tap opens the same card', async ({ page }) => {
    await page.goto('/waiter');
    await page.getByRole('button', { name: /My tables/ }).click();
    await page.getByTestId('waiter-tables-view-plan').click();
    const plan = page.getByTestId('floor-plan');
    await expect(plan).toBeVisible();
    const t2 = plan.getByRole('button', { name: /^Table 2\. Calling/ });
    await expect(t2).toBeVisible();
    await expect(t2).toContainText(/Calling/i);
    // A table that is not mine (nobody sits there) is drawn, faint, and cannot be opened.
    await expect(plan.locator('[data-plan-table="4"]')).toHaveAttribute('data-state', 'other');
    // The other section is one tap away.
    await page.getByRole('button', { name: 'Inside', exact: true }).click();
    await expect(plan.getByRole('button', { name: /^Table 5\. Food up/ })).toBeVisible();
    await page.getByRole('button', { name: 'Terrace', exact: true }).click();
    await t2.click();
    const sheet = page.getByTestId('plan-table-sheet');
    await expect(sheet).toContainText('Table 2');
    await expect(sheet.getByRole('button', { name: /Free table/ })).toBeVisible();
    await expect(page.getByTestId('waiter-tables-view-list')).toBeVisible();
    await noSideways(page);
  });

  test('Tonight\'s waiters has the room too, with who covers each table and which have guests, and a tap picks the section\'s waiters', async ({ page }) => {
    await page.goto('/admin/tonight');
    await page.getByTestId('tonight-view-plan').click();
    const plan = page.getByTestId('floor-plan');
    await expect(plan).toBeVisible();
    const t1 = plan.getByRole('button', { name: /^Table 1\. Seated/ });
    await expect(t1).toContainText('MP');
    await expect(plan.getByRole('button', { name: /^Table 4\. Free/ })).toBeVisible();
    await t1.click();
    const picker = page.getByRole('dialog');
    await expect(picker).toBeVisible();
    await expect(picker).toContainText('Terrace');
    await expect(picker).toContainText('Marko Petrović');
    await picker.getByRole('button', { name: 'Done' }).click();
    await expect(picker).toHaveCount(0);
    await page.getByTestId('tonight-view-sections').click();
    await expect(page.getByTestId('floor-plan')).toHaveCount(0);
  });
});

// ------------------------------------------------------------- screenshots
// FLOOR_SHOTS=<folder> npx playwright test e2e/i5-floor --project=desktop -g "shots"
// writes the review pictures at 390x844 and 1440x900. Skipped otherwise.

const SHOTS = process.env.FLOOR_SHOTS;
const SIZES = [{ w: 390, h: 844 }, { w: 1440, h: 900 }] as const;

test.describe('shots: the floor plan', () => {
  test.skip(!SHOTS, 'only when FLOOR_SHOTS names a folder');
  for (const size of SIZES) {
    test(`shots ${size.w}`, async ({ page, staff }) => {
      const world = floorWorld();
      const t = (n: number) => ({ tables: { table_number: n } });
      staff.orders = [
        anOrder({ id: 'o5', status: 'ready', table_session_id: 'session-5', table_sessions: t(5), ready_at: iso(3) }),
        anOrder({ id: 'o1', status: 'preparing', table_session_id: 'session-1', table_sessions: t(1) }),
      ];
      staff.waiterCalls = [{ id: 'c2', status: 'pending', created_at: iso(2), table_session_id: 'session-2', acknowledged_by: null, acknowledged_at: null, table_sessions: t(2) }];
      staff.billRequests = [{ id: 'b3', status: 'pending', created_at: iso(4), table_session_id: 'session-3', acknowledged_by: null, acknowledged_at: null, table_sessions: t(3) }];
      await installFloorStubs(page, world, () => staff.orders);
      await page.setViewportSize({ width: size.w, height: size.h });
      const snap = async (name: string) => { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/${name}-${size.w}.png`, fullPage: true }); };

      await openPlan(page);
      await expect(page.getByTestId('plan-tab')).toBeVisible();
      await snap('editor');
      await table(page, 3).click();
      await snap('editor-selected');
      await page.getByTestId('plan-section-Inside').click();
      await snap('editor-inside');

      await page.goto('/waiter/monitor');
      await expect(page.getByTestId('floor-plan')).toBeVisible();
      await snap('monitor-plan');

      await page.goto('/waiter');
      await page.getByRole('button', { name: /My tables/ }).click();
      await page.getByTestId('waiter-tables-view-plan').click();
      await expect(page.getByTestId('floor-plan')).toBeVisible();
      await snap('waiter-plan');

      await page.goto('/admin/tonight');
      await page.getByTestId('tonight-view-plan').click();
      await expect(page.getByTestId('floor-plan')).toBeVisible();
      await snap('tonight-plan');
    });
  }
});
