import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { test, expect, seedSession } from './fixtures';
import { test as staffTest, anOrder } from './staff-fixtures';
import {
  ZONE, asMarko, installGuestMenuTimeStubs, installStaffMenuTimeStubs, newBoard, newStub, publishedToday, scrollWidth, type Board,
} from './d-menu-time-bar-fixtures';
import { localParts } from '../src/features/menu-time/model';

/**
 * Screenshots of workstream D's screens, on a phone (390 x 844, run by the mobile-chrome project) and
 * on a computer (1440 x 900, run by the desktop project), at twice the pixels, named <screen>-390.png /
 * <screen>-1440.png. They go to D_SHOTS_DIR (default: _shots, which git ignores). Only made-up data is
 * on them: the fixture pack's dishes have no photographs.
 *
 * At 390 each page is also asserted not to scroll sideways: the document is no wider than the screen.
 *
 * D_SHOTS_DIR=<dir> RESTAURANT=fixture npx playwright test e2e/d-menu-time-bar-shots.spec.ts --project=mobile-chrome --project=desktop
 */

const DIR = process.env.D_SHOTS_DIR ?? join(process.cwd(), '_shots');
mkdirSync(DIR, { recursive: true });

test.use({ deviceScaleFactor: 2 });
staffTest.use({ deviceScaleFactor: 2 });

const setLocale = (page: Page, locale: 'en' | 'bs' | 'ar') =>
  page.addInitScript((l) => localStorage.setItem('zb-lang', l as string), locale);

interface Screen { width: number; height: number; tag: '390' | '1440' }
const screenOf = (info: TestInfo): Screen | null =>
  info.project.name === 'mobile-chrome' ? { width: 390, height: 844, tag: '390' }
    : info.project.name === 'desktop' ? { width: 1440, height: 900, tag: '1440' } : null;

/** Sizes the page for this project and says which screen it is (null: this project takes no shots). */
async function frame(page: Page, info: TestInfo): Promise<Screen> {
  const screen = screenOf(info);
  test.skip(!screen, 'the shots are taken on the mobile-chrome (390) and desktop (1440) projects');
  await page.setViewportSize({ width: screen!.width, height: screen!.height });
  return screen!;
}

/** Waits for fonts and the page's own fade-ins, checks a phone page is not wider than the screen, and saves the shot. */
async function shoot(page: Page, screen: Screen, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  if (screen.tag === '390') {
    expect(await scrollWidth(page), `${name}: the page scrolls sideways`).toBeLessThanOrEqual(390);
  }
  await page.screenshot({ path: join(DIR, `${name}-${screen.tag}.png`) });
}

/** Brings a block to the top of the screen, a little below the edge. */
const toTop = (block: Locator, gap = 16) => block.evaluate((el, g) => {
  // Instant: the website scrolls smoothly, and a smooth scroll is cut short by the next one.
  el.scrollIntoView({ block: 'start', behavior: 'instant' });
  window.scrollBy({ top: -g, behavior: 'instant' });
}, gap);

// ------------------------------------------------------------------- guest

test.describe('guest and website shots', () => {
  test.beforeEach(async ({ page, state }) => {
    await setLocale(page, 'en');
    await seedSession(page);
    await installGuestMenuTimeStubs(page, state, newStub());
  });

  test('guest-menu-dayparts: a category with a dish out of its hours and a stock label', async ({ page }, info) => {
    const screen = await frame(page, info);
    await page.goto('/menu/food');
    await expect(page.getByText('Tomorrow from 07:00')).toBeVisible();
    await expect(page.getByText('Only 3 left')).toBeVisible();
    // Brunch Eggs at the top of the screen; the stew's label is further down a phone.
    if (screen.tag === '390') await toTop(page.getByRole('heading', { name: 'Brunch Eggs', exact: true }), 120);
    await shoot(page, screen, 'guest-menu-dayparts');

    // The part of the page the stock label and the sold-out dishes are on.
    if (screen.tag === '390') {
      await toTop(page.getByRole('heading', { name: 'Bean Stew', exact: true }), 260);
      await shoot(page, screen, 'guest-menu-stock-and-sold-out');
    }
  });

  test('guest-home-daily-menu: the daily menu on the menu home', async ({ page }, info) => {
    const screen = await frame(page, info);
    await page.goto('/menu');
    const menu = page.getByRole('region', { name: 'Set lunch' });
    await expect(menu).toBeVisible();
    await toTop(menu, 24);
    await shoot(page, screen, 'guest-home-daily-menu');
  });

  test('site-daily-menu: the daily menu on the restaurant website', async ({ page }, info) => {
    const screen = await frame(page, info);
    await page.goto('/');
    const block = page.getByRole('region', { name: 'Set lunch' });
    await expect(block).toBeVisible();
    await toTop(block, 0);
    await shoot(page, screen, 'site-daily-menu');
  });
});

// ------------------------------------------------------------------- admin

/** A menu time that runs now, so the list shows its "On now" tag at any hour (Lunch is moved to around now). */
function lunchRunningNow(board: Board) {
  const m = localParts(new Date(), ZONE).minutes;
  const hhmm = (x: number) => `${String(Math.floor(((x % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((x % 60) + 60) % 60).padStart(2, '0')}`;
  const lunch = board.dayparts.find((d) => d.id === 'dp-lunch')!;
  Object.assign(lunch, { days_of_week: null, starts_at: hhmm(m - 90), ends_at: hhmm(m + 150) });
}

staffTest.describe('admin shots', () => {
  let board: Board;
  staffTest.beforeEach(async ({ page, staff }) => {
    staff.orders = [];
    board = newBoard();
    lunchRunningNow(board);
    await installStaffMenuTimeStubs(page, board);
  });

  staffTest('admin-dayparts: the menu times', async ({ page }, info) => {
    const screen = await frame(page, info);
    await page.goto('/admin/menu-times');
    await expect(page.getByRole('button', { name: 'Edit Lunch' })).toBeVisible();
    await expect(page.getByText(/^On now/).first()).toBeVisible();
    await shoot(page, screen, 'admin-dayparts');

    // The editor, with its dishes: the form a phone fills in.
    await page.getByRole('button', { name: 'Edit Lunch' }).click();
    await expect(page.getByRole('dialog').getByLabel('Name in English')).toHaveValue('Lunch');
    await shoot(page, screen, 'admin-dayparts-editor');
  });

  staffTest('admin-daily-menu: a published daily menu', async ({ page }, info) => {
    const screen = await frame(page, info);
    publishedToday(board);
    await page.goto('/admin/daily-menu');
    await expect(page.getByTestId('daily-status')).toContainText('Published');
    await expect(page.getByRole('heading', { name: 'Dishes (3)' })).toBeVisible();
    await shoot(page, screen, 'admin-daily-menu');

    // The title and note in three languages, and the dishes in their order.
    await toTop(page.getByRole('heading', { name: 'Title and note' }), 16);
    await shoot(page, screen, 'admin-daily-menu-editor');
    await toTop(page.getByRole('heading', { name: 'Dishes (3)' }), 16);
    await shoot(page, screen, 'admin-daily-menu-dishes');
  });

  staffTest('admin-stock: counts and what is sold out', async ({ page }, info) => {
    const screen = await frame(page, info);
    await page.goto('/admin/stock');
    await expect(page.getByRole('button', { name: 'One less Bean Stew' })).toBeVisible();
    await shoot(page, screen, 'admin-stock');
  });
});

// ------------------------------------------------------ kitchen and waiter

staffTest.describe('kitchen and waiter shots', () => {
  let board: Board;
  staffTest.beforeEach(async ({ page }) => {
    board = newBoard();
    publishedToday(board);
    await installStaffMenuTimeStubs(page, board);
  });

  staffTest('kds-sold-out-sheet: the sheet on the kitchen display', async ({ page, staff }, info) => {
    const screen = await frame(page, info);
    staff.orders = [anOrder()];
    await page.goto('/kitchen');
    await page.getByRole('button', { name: 'Sold out / stock' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('listitem').filter({ hasText: 'Bean Stew' })).toContainText('running low');
    await shoot(page, screen, 'kds-sold-out-sheet');

    // One dish's choices open: the four ways to 86 it.
    await sheet.getByRole('button', { name: '86 Lamb Ribs' }).click();
    await expect(sheet.getByRole('group', { name: 'Sold out until, for Lamb Ribs' })).toBeVisible();
    await shoot(page, screen, 'kds-sold-out-sheet-choosing');
  });

  staffTest('waiter-sold-out-sheet: the sheet on the waiter phone', async ({ page }, info) => {
    const screen = await frame(page, info);
    test.skip(screen.tag !== '390', 'the waiter phone only needs the 390 shot');
    await asMarko(page);
    await page.goto('/waiter');
    // The phone's home, with the way into the sheet.
    await expect(page.getByRole('button', { name: /Sold out \/ stock/ })).toBeVisible();
    await shoot(page, screen, 'waiter-home');
    await page.getByRole('button', { name: /Sold out \/ stock/ }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('listitem').filter({ hasText: 'Bean Stew' })).toContainText('running low');
    await shoot(page, screen, 'waiter-sold-out-sheet');
  });
});
