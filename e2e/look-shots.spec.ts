import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import pack from '../restaurants/active/pack';
import { defaultState, installSupabaseStubs } from './fixtures';
import { defaultStaffState, installStaffStubs, seedStaffSession } from './staff-fixtures';
import { installSecondVenueStubs } from './second-venue-fixtures';
import { WHATS_NEW_VERSION, whatsNewKey } from '../src/components/admin/nav/whats-new-version';

/**
 * Screenshots of the screens a restaurant's look reaches, for a person to look
 * at: the guest menu, a category, a dish, the cart, the table-number page,
 * the TV board, both staff sign-ins and one admin page, at a phone's width and
 * a laptop's.
 *
 * Not part of the suite: it runs only when LOOK_SHOTS names the folder to
 * write to, and asserts no more than that each page drew. The same run before
 * and after a change to the theme shows whether the change moved anything
 * (compare the two folders' PNGs pixel by pixel).
 *
 *   LOOK_SHOTS=../look-shots/after/stari-mlin LOOK_VENUE=stari-mlin E2E_BASE_URL=http://localhost:4481 \
 *     npx playwright test e2e/look-shots.spec.ts --project=desktop
 *
 * LOOK_VENUE picks the restaurant whose guest pages are shot (the pack's
 * default when left out). The TV board and the sign-ins belong to the site's
 * home restaurant, which a build sets (VITE_HOME_VENUE).
 */
const OUT = process.env.LOOK_SHOTS ?? '';
const SLUG = process.env.LOOK_VENUE || pack.defaultVenue;
const venue = pack.venues[SLUG];
const RISTORANTE = venue?.look === 'ristorante';
const PREFIX = pack.storagePrefix;

test.skip(!OUT, 'LOOK_SHOTS is not set');

/** A menu that names no restaurant, for the classic look. */
const SECTIONS = [
  { id: 'sub-grill', category_id: 'cat-food', name: 'From the grill', name_bs: 'Sa roštilja', name_ar: null, sort_order: 1 },
  { id: 'sub-salads', category_id: 'cat-food', name: 'Salads', name_bs: 'Salate', name_ar: null, sort_order: 2 },
  { id: 'sub-coffee', category_id: 'cat-drinks', name: 'Coffee', name_bs: 'Kafa', name_ar: 'قهوة', sort_order: 1 },
];
const dish = (id: string, subcategory_id: string, name: string, price: number, extra: Record<string, unknown> = {}) => ({
  id, subcategory_id, name, name_bs: null, name_ar: null,
  description: null, description_bs: null, description_ar: null, price, image_url: null, is_available: true,
  sort_order: 1, dietary_tags: [], merchandising_tags: [], allergens: [], portion_note: null, prep_minutes: null,
  category_name: 'Food', ...extra,
});
const MENU = [
  dish('item-cevapi', 'sub-grill', 'Ćevapi with kajmak', 14.5, {
    description: 'Ten grilled ćevapi in a warm somun, kajmak and onion', merchandising_tags: ['popular'],
    allergens: ['gluten', 'dairy'], portion_note: '10 pieces', prep_minutes: 15,
  }),
  dish('item-trout', 'sub-grill', 'Grilled river trout', 19, { description: 'Neretva trout, blitva, lemon', sort_order: 2 }),
  dish('item-shopska', 'sub-salads', 'Šopska salad', 7.5, { description: 'Tomato, cucumber, pepper, white cheese', dietary_tags: ['vegetarian'] }),
  dish('item-espresso', 'sub-coffee', 'Espresso', 2.5, { category_name: 'Drinks' }),
];

async function seat(page: Page) {
  await page.addInitScript(([prefix, slug]) => {
    localStorage.setItem(`${prefix}.guest-venue`, slug);
    if (localStorage.getItem(`${prefix}-cart`)) return;
    localStorage.setItem(`${prefix}-cart`, JSON.stringify({
      state: {
        items: [], tableNumber: 7, qrToken: 'qr-token-7', sessionToken: 'sess-token-7', sessionId: 'session-1',
        guestName: 'Amina', lastOrderTime: null, pendingPayment: null, tableSeenAt: Date.now(), clientId: 'e2e-device',
      },
      version: 0,
    }));
  }, [PREFIX, SLUG]);
}

async function guestStubs(page: Page) {
  const state = defaultState();
  state.menuItems = MENU;
  await installSupabaseStubs(page, state);
  if (RISTORANTE) {
    await installSecondVenueStubs(page);
  } else {
    await page.route('**/rest/v1/subcategories**', (route) => route.fulfill({
      status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(SECTIONS),
    }));
  }
}

/** Scroll once through the page so lazy photos load, then back up; let motion end. */
async function settle(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 80));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);
}

const WIDTHS = [
  { name: '390', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
  { name: '1440', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
];

for (const width of WIDTHS) {
  test.describe(`${SLUG} at ${width.name} px`, () => {
    test.use({ viewport: width.viewport, deviceScaleFactor: width.deviceScaleFactor, colorScheme: 'light', contextOptions: { reducedMotion: 'reduce' } });
    const dir = path.resolve(OUT);
    const shot = async (page: Page, name: string, fullPage = true) => {
      mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, `${name}-${width.name}.png`), fullPage, animations: 'disabled' });
    };
    const category = RISTORANTE ? 'primi' : 'food';
    const firstDish = RISTORANTE ? 'Tagliatelle ai Funghi' : 'Ćevapi with kajmak';

    test('guest menu, category, dish and cart', async ({ page }) => {
      await guestStubs(page);
      await seat(page);
      await page.goto(`/menu/${SLUG}/`);
      await expect(page.locator('html')).toHaveAttribute('data-venue', SLUG);
      await settle(page);
      await shot(page, '1-menu');

      await page.goto(`/menu/${SLUG}/${category}/`);
      await expect(page.getByText(firstDish).first()).toBeVisible();
      await settle(page);
      await shot(page, '2-category');

      await page.getByText(firstDish).first().click();
      const sheet = page.getByRole('dialog');
      await expect(sheet).toBeVisible();
      await page.waitForTimeout(900);
      await shot(page, '3-dish', false);

      await sheet.getByRole('button', { name: /add/i }).last().click();
      await page.keyboard.press('Escape');
      await page.goto('/cart');
      await settle(page);
      await shot(page, '4-cart');
    });

    test('table number', async ({ page }) => {
      await guestStubs(page);
      await page.addInitScript(([prefix, slug]) => localStorage.setItem(`${prefix}.guest-venue`, slug), [PREFIX, SLUG]);
      // The room's printed code: the page asks which table.
      await page.goto('/start?token=room-code');
      await expect(page.getByRole('textbox').or(page.getByRole('spinbutton')).first()).toBeVisible();
      await settle(page);
      await shot(page, '5-table-number');
    });

    test('tv board', async ({ page }) => {
      await guestStubs(page);
      await page.goto('/tv?every=600');
      await settle(page);
      await shot(page, '6-tv', false);
    });

    test('staff sign-in', async ({ page }) => {
      await guestStubs(page);
      await page.goto('/waiter/login');
      await settle(page);
      await shot(page, '7-waiter-login');
      await page.goto('/admin/login');
      await settle(page);
      await shot(page, '8-admin-login');
    });

    test('an admin page', async ({ page }) => {
      await installStaffStubs(page, defaultStaffState());
      await seedStaffSession(page);
      await page.addInitScript(([key, version]) => localStorage.setItem(key, version), [whatsNewKey('staff-user-1'), WHATS_NEW_VERSION]);
      await page.goto('/admin/menu');
      await settle(page);
      await shot(page, '9-admin-menu', false);
    });
  });
}
