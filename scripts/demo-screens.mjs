/**
 * demo-screens.mjs — a clean screenshot of every key screen of the demo.
 *
 * Opens the built demo (npm run build:demo) in a real browser, plays a guest
 * ordering at table 5 so the screens have something live on them, and saves a
 * PNG of each screen plus an index (README.md) saying what each one shows.
 *
 *   node scripts/demo-screens.mjs
 *   node scripts/demo-screens.mjs --out C:\somewhere --url http://localhost:8080 --scale 1 --only admin
 *
 * Phone screens are 390×844, desktop screens 1440×900, the TV board also in
 * its own portrait 1080×1920; all at --scale (2 by default, so a phone PNG is
 * 780×1688 pixels). Admin pages are saved twice: what fits the screen, and
 * the whole page (…-full.png).
 */
import path from 'node:path';
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { CONTEXT, demoServer, ensureDir, guestTablePath, options, quietDemo, settled } from './demo-lib.mjs';

const opts = options({ out: 'demo-pitch/screens', scale: '2' });
const OUT = ensureDir(path.resolve(String(opts.out)));
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

const server = await demoServer(opts.url);
const browser = await chromium.launch();
const context = await browser.newContext({ ...CONTEXT, viewport: DESKTOP, deviceScaleFactor: Number(opts.scale) || 2 });
await quietDemo(context);

const index = [];
const failures = [];
const wanted = (name) => !opts.only || String(opts.only).split(',').some((prefix) => name.startsWith(prefix));

async function shot(page, name, description, { fullPage = false } = {}) {
  // Sections that fade in as they scroll into view are only drawn once seen:
  // scroll the whole page through before a full-page picture.
  if (fullPage) {
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += 500) {
        window.scrollTo(0, y);
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(900);
  }
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage, animations: 'disabled' });
  index.push([`${name}.png`, description]);
  console.log(`  ${name}.png`);
}

/** Runs one step; a step that fails is reported and the rest carry on. */
async function step(name, work) {
  try { await work(); } catch (error) {
    failures.push(`${name}: ${String(error?.message ?? error).split('\n')[0]}`);
    console.log(`  ! ${name} failed: ${String(error?.message ?? error).split('\n')[0]}`);
  }
}

async function open(url, viewport) {
  const page = await context.newPage();
  await page.setViewportSize(viewport);
  await page.goto(server.url + url, { waitUntil: 'load' });
  await settled(page);
  return page;
}

const go = async (page, url) => { await page.goto(server.url + url, { waitUntil: 'load' }); await settled(page); };
/** Staff screens ask for one tap before they may play sounds; give it, so the reminder is not in the picture. */
const allowSound = async (page) => {
  await page.getByRole('button', { name: /Alerts are silent|Sound blocked|Tap to enable sound/ }).first().click({ timeout: 1500 }).catch(() => undefined);
  await page.waitForTimeout(400);
};
// demo mode is always the Casa Demo pack: its storagePrefix (restaurants/casademo/pack.ts) names the key
const setLanguage = (page, lang) => page.evaluate((l) => localStorage.setItem('casademo-lang', l), lang);

/** Casa Demo's Burger Combo (src/demo/seed/menu.ts, ITEM.burgerCombo). */
const COMBO = 'ca56673c-0329-4d5f-ba49-cb602e2cda71';
/** Waits for the little confirmations at the edge of the screen to go (they would cover the picture). */
const noToasts = (page) => page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 12_000 }).catch(() => undefined);
/** Today at a wall-clock time in Sarajevo (Casa Demo's zone). */
const atSarajevo = (hhmm) => {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sarajevo' }).format(new Date());
  const guess = new Date(`${day}T${hhmm}:00Z`);
  const local = new Date(guess.toLocaleString('en-US', { timeZone: 'Europe/Sarajevo' }));
  const utc = new Date(guess.toLocaleString('en-US', { timeZone: 'UTC' }));
  return new Date(guess.getTime() - (local.getTime() - utc.getTime()));
};
/** Runs SQL in the demo's own in-browser database (src/demo/runtime.ts); returns the rows. */
const demoSql = (page, sql) => page.evaluate(async (q) => {
  const runtime = await window.__TABLEFLOW_DEMO__?.runtime;
  if (!runtime) throw new Error('the demo database is not open in this page');
  return (await runtime.db.query(q)).rows;
}, sql);

console.log(`Demo: ${server.url}\nSaving to: ${OUT}`);

// ------------------------------------------------------------------ the demo's own pages
if (wanted('demo')) {
  await step('demo-hub', async () => {
    const page = await open('/', DESKTOP);
    await shot(page, 'demo-01-hub', 'The demo’s front page: every screen of the product, one tap away, each already signed in.');
    await shot(page, 'demo-01-hub-full', 'The demo’s front page, whole page: the live hero, every screen, a five-minute walkthrough, contact, reset.', { fullPage: true });
    await page.close();
  });
}

// ------------------------------------------------------------------ the guest, on a phone
const guest = await open(guestTablePath(5), PHONE);
if (wanted('guest')) {
  await step('guest-welcome', async () => {
    // The scan opens the menu at once: no name, no app, no account (the name is asked at the first send).
    await guest.waitForURL(/\/menu\//, { timeout: 60_000 });
    await settled(guest, 900);
    await shot(guest, 'guest-02-menu-home', 'Guest scans table 5 and the menu opens at once: featured dishes, today’s offers, search, call the waiter, language.');
    await guest.getByRole('heading', { name: 'Brunch' }).first().scrollIntoViewIfNeeded();
    await guest.mouse.wheel(0, 220);
    await settled(guest, 500);
    await shot(guest, 'guest-03-menu-categories', 'Menu home, further down: each category shown by photographs of its own dishes.');
    await shot(guest, 'guest-03-menu-home-full', 'Menu home, whole page: picks, offers, new dishes, six categories, jump-to sections, contact.', { fullPage: true });
  });
  await step('guest-category', async () => {
    await guest.getByRole('heading', { name: 'Mains' }).first().click();
    await settled(guest, 700);
    await shot(guest, 'guest-04-category-mains', 'A category page: sections, photos, prices, prep time, dietary icons, a lunch-deal price, one-tap add.');
    await guest.getByRole('button', { name: 'Truffle Risotto', exact: true }).click();
    await settled(guest, 700);
    await shot(guest, 'guest-05-dish-detail', 'Dish detail: large photo, description, allergens, portion, a note for the kitchen, quantity.');
    await guest.keyboard.press('Escape');
    await guest.waitForTimeout(500);
  });
  await step('guest-combo', async () => {
    // The combo is sold at lunch and dinner only (src/demo/seed/phase1/menu-time.ts). Outside those
    // hours this picture is taken at lunchtime, by a guest of its own (a browser of its own, so the
    // jump in time does not end table 5's visit): that phone's clock and the menu-time clock of its
    // demo database (tirumi.now, read by D's menu_time_now()) are set to 12:40 today.
    const lunchContext = await browser.newContext({ ...CONTEXT, viewport: PHONE, deviceScaleFactor: Number(opts.scale) || 2 });
    await quietDemo(lunchContext);
    try {
      const lunch = atSarajevo('12:40');
      // The first page of a browser holds the demo database's one session: the setting lives as
      // long as it stays open.
      const holder = await lunchContext.newPage();
      await holder.goto(server.url + '/menu/casademo/', { waitUntil: 'load' });
      await settled(holder);
      await holder.waitForTimeout(5000); // the demo's first write to its storage (see demo-smoke.spec.ts)
      await demoSql(holder, `SELECT set_config('tirumi.now', '${lunch.toISOString()}', false)`);
      const page = await lunchContext.newPage();
      await page.clock.install({ time: lunch });
      await page.clock.resume();
      await page.goto(server.url + guestTablePath(6), { waitUntil: 'load' });
      await settled(page);
      await page.waitForURL(/\/menu\//);
      await go(page, '/menu/casademo/mains/');
      await page.getByRole('button', { name: 'Choose what comes in Burger Combo' }).click();
      await settled(page, 600);
      await shot(page, 'guest-06-combo', 'A combo: choose the burger and the drink, with surcharges shown; the kitchen and bar each get their part.');
    } finally {
      await lunchContext.close();
    }
  });
  await step('guest-cart', async () => {
    await guest.getByRole('button', { name: 'Add Casa Burger to order' }).click();
    await guest.waitForTimeout(500);
    await guest.getByRole('button', { name: 'Add Truffle Risotto to order' }).click();
    await guest.waitForTimeout(900);
    await shot(guest, 'guest-07-order-bar', 'After adding two dishes: the running order bar with its total stays at the bottom of the menu.');
    await go(guest, '/cart');
    // The suggestion is fetched after the page settles; give it a moment.
    const suggestion = guest.getByRole('button', { name: /^Add .+ to order$/ }).last();
    await suggestion.waitFor({ timeout: 6000 }).catch(() => undefined);
    await guest.waitForTimeout(400);
    await shot(guest, 'guest-08-cart', 'The order before it is sent, with a suggestion chosen for what is in it (“often ordered with this”).');
    if (await suggestion.isVisible().catch(() => false)) {
      await suggestion.click();
      await guest.waitForTimeout(900);
    }
    await guest.getByRole('button', { name: /Send order/ }).click();
    await settled(guest, 600);
    await shot(guest, 'guest-09a-name-at-send', 'The first send asks one thing, the guest’s first name, in the same sheet as the send button; the phone remembers it.');
    await guest.getByRole('dialog').getByPlaceholder(/name/i).fill('Lejla');
    await guest.getByRole('dialog').getByRole('button', { name: /Send order/ }).click();
    await settled(guest, 600);
    await shot(guest, 'guest-09-checkout', 'How to pay: by card now, or at the table in cash or by terminal. (With card payment off, the order is sent in one tap and this sheet never opens.)');
    await guest.getByRole('button', { name: /^Cash/ }).click();
    await guest.getByText(/Order sent/i).first().waitFor({ timeout: 20_000 });
    await settled(guest, 600);
    await shot(guest, 'guest-10-order-sent', 'Order sent: its number, when it will be ready, and that it is coming to table 5.');
    await guest.getByRole('button', { name: /Track your order/ }).click();
    await settled(guest, 900);
    await shot(guest, 'guest-11-order-tracking', 'The table’s tab: live order progress (received, preparing, ready, served), split the bill, request the bill.');
    await guest.context().setOffline(true);
    await guest.locator('[data-offline-notice]').waitFor({ timeout: 5000 });
    await guest.waitForTimeout(500);
    await shot(guest, 'guest-23-offline', 'The phone loses its connection: every guest screen says so at once, and that the order stays on the phone until it can be sent.');
    await guest.context().setOffline(false);
    await guest.locator('[data-offline-notice]').waitFor({ state: 'detached', timeout: 5000 }).catch(() => undefined);
  });
  await step('guest-card', async () => {
    await go(guest, '/menu/casademo/desserts/');
    await guest.getByRole('button', { name: 'Add Basque Cheesecake to order' }).click();
    await guest.waitForTimeout(600);
    await go(guest, '/cart');
    await guest.getByRole('button', { name: /Send order/ }).click();
    await settled(guest, 500);
    await guest.getByRole('button', { name: /Pay now by card/ }).click();
    await guest.locator('[data-demo-card]').waitFor({ timeout: 20_000 });
    await settled(guest, 500);
    await shot(guest, 'guest-12-card-payment', 'Paying by card from the phone. In the demo the card is simulated and nothing is charged.');
    await guest.getByRole('button', { name: /Pay now/ }).click();
    await guest.getByText(/Payment received|paid|Order sent/i).first().waitFor({ timeout: 30_000 });
    await settled(guest, 900);
    await shot(guest, 'guest-13-card-paid', 'Card payment confirmed: only then does the order go to the kitchen.');
  });
  await step('guest-languages', async () => {
    await setLanguage(guest, 'bs');
    await go(guest, '/menu/casademo/');
    await shot(guest, 'guest-14-menu-bosnian', 'The same menu in Bosnian: every dish name and description is translated.');
    await setLanguage(guest, 'ar');
    await go(guest, '/menu/casademo/mains/');
    await shot(guest, 'guest-15-menu-arabic', 'The same menu in Arabic, right to left.');
    await setLanguage(guest, 'en');
  });
  await step('guest-reserve', async () => {
    await go(guest, '/reserve');
    await shot(guest, 'guest-16-reserve', 'Booking a table online: day, time and party size, no account needed.');
    await shot(guest, 'guest-16-reserve-full', 'Booking a table online, whole page.', { fullPage: true });
  });
}

// ------------------------------------------------------------------ the kitchen display
if (wanted('kitchen')) {
  await step('kitchen', async () => {
    const page = await open('/kitchen', DESKTOP);
    await allowSound(page);
    await shot(page, 'kitchen-01-board', 'Kitchen display: new, preparing and ready tickets with table, waiting time, allergens and notes; waiter calls and bill requests on top.');
    await page.getByRole('button', { name: 'All day' }).click();
    await settled(page, 500);
    await shot(page, 'kitchen-02-all-day', 'Kitchen “all day” view: how many of each dish are waiting, cooking and ready right now.');
    await page.getByRole('button', { name: 'Board', exact: true }).click();
    await page.getByRole('button', { name: 'Bar', exact: true }).click();
    await settled(page, 500);
    await shot(page, 'kitchen-03-bar', 'The bar’s view of the same board: only drinks, so each station sees its own work.');
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await page.getByRole('button', { name: 'History' }).click();
    await settled(page, 700);
    await shot(page, 'kitchen-04-history', 'Kitchen history: what has been served today, to reprint or check.');
    await page.close();
  });
}

// ------------------------------------------------------------------ the waiter's phone
if (wanted('waiter')) {
  await step('waiter', async () => {
    const page = await open('/waiter', PHONE);
    await allowSound(page);
    await shot(page, 'waiter-01-attention', 'Waiter’s phone: what needs her now — food ready to carry, a table calling, a bill request — and what is owed.');
    await shot(page, 'waiter-01-full', 'Waiter’s phone, whole page: attention needed, in the kitchen, and all her tables.', { fullPage: true });
    await page.locator('button:has-text("My tables")').first().click();
    await settled(page, 600);
    await shot(page, 'waiter-02-my-tables', 'Waiter’s tables: who is seated, what they owe, and taking payment in cash or by terminal.');
    await page.close();
  });
}

// ------------------------------------------------------------------ the floor monitor
if (wanted('floor')) {
  await step('floor', async () => {
    const page = await open('/waiter/monitor', DESKTOP);
    await allowSound(page);
    await shot(page, 'floor-01-waiters', 'Floor monitor at the pass: each waiter’s tables and alerts; a waiter taps their name and PIN to act.');
    await page.getByText('All Tables').first().click();
    await settled(page, 700);
    await shot(page, 'floor-02-all-tables', 'Floor monitor, all tables: free, seated, food up, calling, wants the bill — the whole room at a glance.');
    await page.close();
  });
}

// ------------------------------------------------------------------ the TV menu board
if (wanted('tv')) {
  await step('tv', async () => {
    const page = await open('/tv', { width: 1080, height: 1920 });
    await page.waitForTimeout(1500);
    await shot(page, 'tv-01-portrait', 'TV menu board at the entrance (portrait 1080×1920): rotating sections with photos, prices and a QR code.');
    await page.setViewportSize(DESKTOP);
    await page.waitForTimeout(1500);
    await shot(page, 'tv-02-landscape', 'The TV menu board on a landscape screen (1440×900).');
    await page.close();
  });
}

// ------------------------------------------------------------------ the admin
const ADMIN = [
  ['admin-01-dashboard', '/admin', 'Admin dashboard: today’s revenue, orders, tables and calls, and the three most valuable things to do next.'],
  ['admin-02-analytics', '/admin/analytics', 'Analytics: why sales moved against last week (tables, spend, party size), by daypart, by day and by category.'],
  ['admin-03-reports', '/admin/reports', 'Daily report: sales by payment method, what is still owed, and closing the day against the drawer and terminal.'],
  ['admin-04-menu-intelligence', '/admin/menu-intelligence', 'Menu intelligence: what is worth acting on, in KM per week — dishes looked at but not ordered, pairings to suggest, items sold out.'],
  ['admin-08-impact', '/admin/impact', 'What the app earned: suggestions measured against tables that were shown none, with a cautious monthly figure.'],
  ['admin-09-promotions', '/admin/promotions', 'Promotions: featured dishes, sale prices with a window, what is new, and combos.'],
  ['admin-10-menu', '/admin/menu', 'Menu editor: categories and dishes in three languages, photos, allergens, prices, 86 a dish in one tap.'],
  ['admin-11-orders', '/admin/orders', 'Orders: every order with its status, payment and fiscal receipt, searchable; refunds and cancellations.'],
  ['admin-12-reservations', '/admin/reservations', 'Reservations: requests waiting for an answer, tonight’s bookings, confirm or propose another time.'],
  ['admin-13-tonight', '/admin/tonight', 'Tonight’s waiters: who works which section this shift.'],
  ['admin-14-tables', '/admin/tables', 'Tables: the floor’s tables and sections, and which are occupied now.'],
  ['admin-15-qr-codes', '/admin/qr-codes', 'QR codes: a code per table and one for the door, to print; rotate a code if it leaks.'],
  ['admin-16-sections', '/admin/sections', 'Floor sections: terrace, dining room, garden — the areas waiters are assigned to.'],
  ['admin-17-waiters', '/admin/waiters', 'Waiters: accounts, floor PINs and the kitchen tablet’s sign-in.'],
  ['admin-18-team', '/admin/team', 'Team (owner only): who manages the restaurant and every sign-in that exists.'],
  ['admin-19-performance', '/admin/performance', 'Performance: each waiter’s tables, sales, speed and guest ratings.'],
  ['admin-20-printing', '/admin/printing', 'Printing: network ticket printers, their status, what is waiting, and the ticket layout.'],
  ['admin-21-service', '/admin/service', 'Ordering & service: pause ordering, card payments, kitchen delay, order holds, suggestion settings, reservations.'],
  ['admin-22-audit', '/admin/audit', 'Audit log: who cancelled, refunded, reprinted or changed what, and when.'],
];

if (wanted('admin')) {
  const page = await open('/admin', DESKTOP);
  for (const [name, url, description] of ADMIN) {
    await step(name, async () => {
      await go(page, url);
      await shot(page, name, description);
      await shot(page, `${name}-full`, `${description} (whole page)`, { fullPage: true });
      if (url === '/admin/menu-intelligence') {
        for (const [tab, file, text] of [
          ['Menu', 'admin-05-menu-engineering', 'Menu engineering: every dish as a star, plowhorse, puzzle or dog, from what it sells and what it earns.'],
          ['Suggestions', 'admin-06-suggestions', 'Suggestions: how often each suggestion is shown, taken and paid for, and the pairings the data supports.'],
          ['Kitchen', 'admin-07-prep-forecast', 'Kitchen: tomorrow’s prep forecast per dish from ten weeks of the same weekday, and real prep times.'],
        ]) {
          await page.getByRole('tab', { name: tab }).or(page.getByRole('button', { name: tab, exact: true })).first().click();
          await settled(page, 800);
          await shot(page, file, text);
          await shot(page, `${file}-full`, `${text} (whole page)`, { fullPage: true });
        }
      }
    });
  }
  await page.close();
}

// ------------------------------------------------------------------ phase 1: options, shared cart, guest card
/** A browser of its own (its own demo database), for a guest whose visit must not touch table 5's. */
async function freshPhone() {
  const own = await browser.newContext({ ...CONTEXT, viewport: PHONE, deviceScaleFactor: Number(opts.scale) || 2 });
  await quietDemo(own);
  const page = await own.newPage();
  await page.goto(server.url + '/menu/casademo/', { waitUntil: 'load' });
  await settled(page);
  await page.waitForTimeout(5000); // the demo's first write to its storage (see demo-smoke.spec.ts)
  return { own, page };
}
/** The first phone at a table goes straight to the menu; a phone joining one another phone opened gives its name. */
async function seat(page, table, name) {
  await go(page, guestTablePath(table));
  const box = page.getByPlaceholder(/Your name/i);
  await Promise.race([box.waitFor({ timeout: 60_000 }), page.waitForURL(/\/menu\//, { timeout: 60_000 })]).catch(() => undefined);
  if (await box.isVisible().catch(() => false)) {
    await box.fill(name);
    await page.getByRole('button', { name: /Ask to join|continue/i }).click();
  }
  await page.waitForURL(/\/menu\//);
  await settled(page, 700);
}

if (wanted('new-guest')) {
  await step('new-guest-options', async () => {
    const { own, page } = await freshPhone();
    try {
      await seat(page, 5, 'Lejla');
      await page.getByRole('heading', { name: 'Coffee & Tea' }).first().click();
      await settled(page, 700);
      await page.getByRole('button', { name: 'Flat White', exact: true }).click();
      await settled(page, 700);
      const dialog = page.getByRole('dialog');
      await dialog.getByText('Oat milk').first().click();
      await settled(page, 400);
      await dialog.getByText('Oat milk').first().scrollIntoViewIfNeeded();
      await settled(page, 400);
      await shot(page, 'guest-17-options', 'Dish options: milk, size and extras with their surcharges; the price and the kitchen ticket follow what was chosen.');
      await dialog.getByRole('button', { name: /^Add to order/ }).click();
      await settled(page, 600);
      await go(page, '/cart');
      await page.getByRole('button', { name: /Send order/ }).click();
      await settled(page, 600);
      await page.getByRole('dialog').getByPlaceholder(/name/i).fill('Lejla');
      await page.getByRole('dialog').getByRole('button', { name: /Send order/ }).click();
      await settled(page, 600);
      await page.getByRole('button', { name: /^Cash/ }).click();
      await page.getByText(/Order sent/i).first().waitFor({ timeout: 20_000 });
      await settled(page, 600);
      await shot(page, 'guest-10b-order-sent-stamps', 'Order sent, with the stamp card as one line under it: “Collect stamps · a free coffee after 5 visits ›”.');
      await page.locator('[data-crm-join-open]').click();
      await settled(page, 500);
      const join = page.getByRole('button', { name: 'Join', exact: true });
      await join.scrollIntoViewIfNeeded();
      await page.getByText('Collect stamps').first().scrollIntoViewIfNeeded();
      await settled(page, 400);
      await shot(page, 'guest-18-stamps-join', 'The stamp card opened from that line: a mobile number; each channel for offers is a separate box, unticked.');
      await page.getByPlaceholder(/06x/).fill('061 555 01');
      await join.click();
      await settled(page, 1500);
      await shot(page, 'guest-19-stamps-joined', 'Joined: one WhatsApp message with the code proves the number is the guest’s; stamps start then.');
      // The demo has no WhatsApp line: play the guest's confirming message into the demo database the
      // way the webhook (supabase/functions/crm-whatsapp-webhook) passes it on.
      const code = (await page.getByText('Your code').locator('..').innerText()).replace('Your code', '').replace(/\s+/g, '');
      const verified = await demoSql(page, `SELECT public.crm_verify_whatsapp('061 555 01', '${code}') AS r`);
      if (verified[0]?.r?.status !== 'verified') console.log(`  (WhatsApp confirmation in the demo: ${JSON.stringify(verified[0]?.r)})`);
      await page.waitForTimeout(6000); // the demo database writes to its storage lazily: let it, before a reload
      await go(page, '/guest/me');
      await settled(page, 800);
      await shot(page, 'guest-20-guest-page', 'The guest’s own page: stamps, rewards, codes, what they agreed to, and forget me.');
      await shot(page, 'guest-20-guest-page-full', 'The guest’s own page, whole page.', { fullPage: true });
    } finally {
      await own.close();
    }
  });
  await step('new-guest-join', async () => {
    const { own, page } = await freshPhone();
    try {
      // Table 2 was opened by another guest's phone (src/demo/seed/live.ts): this phone asks to join, by name.
      await go(page, guestTablePath(2));
      await page.getByPlaceholder(/Your name/i).waitFor({ timeout: 60_000 });
      await settled(page, 500);
      await shot(page, 'guest-22-join-table', 'A second phone at a table someone else opened: its name, so the table knows who it is letting in (the first phone is never asked here).');
    } finally {
      await own.close();
    }
  });
  await step('new-guest-shared-cart', async () => {
    const { own, page } = await freshPhone();
    try {
      await seat(page, 13, 'Amar');
      await go(page, '/cart');
      await settled(page, 1200);
      await page.getByRole('button', { name: 'View', exact: true }).first().click().catch(() => undefined);
      await settled(page, 1200);
      await noToasts(page);
      await shot(page, 'guest-21-shared-cart', 'Table 13’s shared cart: what Kenan and Lejla added on their own phones, sent once for the whole table.');
      await shot(page, 'guest-21-shared-cart-full', 'Table 13’s shared cart, whole page.', { fullPage: true });
    } finally {
      await own.close();
    }
  });
}

// ------------------------------------------------------------------ phase 1: the waiter's pad and check
if (wanted('new-waiter')) {
  await step('new-waiter', async () => {
    const page = await open('/waiter', PHONE);
    await allowSound(page);
    await page.getByRole('button', { name: 'New order' }).click();
    await page.getByRole('button', { name: /^Table 13,/ }).click();
    await page.waitForURL(/\/waiter\/table\/[^/]+\/order$/);
    const checkPath = new URL(page.url()).pathname.replace(/\/order$/, '');
    const key = page.locator('section[aria-label="Quick keys"] [data-pad-item]').first();
    await key.waitFor({ timeout: 30_000 });
    await key.click();
    await key.click();
    await settled(page, 500);
    await shot(page, 'waiter-04-order-pad', 'The waiter’s order pad: quick keys, the menu, options per line, and the round she is about to send.');
    await page.getByRole('button', { name: /^Send/ }).click();
    await page.waitForURL(new RegExp(`${checkPath}$`), { timeout: 30_000 });
    await settled(page, 900);
    await noToasts(page);
    await shot(page, 'waiter-03-table-check', 'Table 13 on the waiter’s phone: every round, the guests’ shared cart, another round, and what the table owes.');
    await shot(page, 'waiter-03-table-check-full', 'Table 13 on the waiter’s phone, whole page.', { fullPage: true });
    await page.getByRole('button', { name: /Pay or split/ }).first().click();
    await settled(page, 700);
    await shot(page, 'waiter-05-pay', 'Taking payment at the table from the waiter’s phone: the whole check, a split, cash or terminal.');
    await page.close();
  });
}

// ------------------------------------------------------------------ phase 1: the till and the day's close
if (wanted('till')) {
  await step('till', async () => {
    const page = await open('/admin/till', DESKTOP);
    await page.getByText('Shift open').waitFor({ timeout: 60_000 });
    await settled(page, 500);
    const owing = page.locator('section[aria-label="Open tables"] li button').filter({ hasText: /KM/ }).filter({ hasNotText: 'Paid' }).first();
    await owing.click();
    await page.getByText('To pay').first().waitFor();
    await settled(page, 600);
    await shot(page, 'till-01-check', 'The till: open tables on the left, the chosen table’s check with every line, void and discount with a reason.');
    await page.getByRole('button', { name: /^Pay$/ }).click();
    await settled(page, 600);
    await shot(page, 'till-02-pay', 'Paying a check at the till: cash with change, card terminal, or several payments.');
    await page.getByRole('button', { name: 'Split equally' }).click();
    await settled(page, 400);
    const round = page.getByRole('button', { name: /\d+\.00 KM$/ }).first();
    if (await round.count()) await round.click();
    await settled(page, 400);
    await shot(page, 'till-03-split', 'Splitting the check equally: each share paid on its own, with the change worked out.');
    await page.getByRole('button', { name: /^Record .* Cash$/ }).click();
    await settled(page, 900);
    await page.getByRole('button', { name: /^Record .* Cash$/ }).click();
    await page.getByRole('button', { name: /Free table/ }).waitFor({ timeout: 15_000 });
    await page.getByRole('button', { name: /Free table/ }).click();
    await settled(page, 600);
    await page.getByRole('button', { name: /X report/ }).click();
    await page.getByText('Cash expected in the drawer').waitFor();
    await settled(page, 500);
    await shot(page, 'till-04-x-report', 'X report during the shift: sales by payment method, VAT and waiter, and the cash expected in the drawer.');
    const expected = (/Cash expected in the drawer\s*([\d.,]+)/.exec(await page.getByRole('dialog').innerText()) ?? [])[1] ?? '0';
    await page.keyboard.press('Escape');
    await settled(page, 400);
    // The day closes only once every shift is closed: count the drawer (right to the mark) and close it.
    await page.getByRole('button', { name: 'Close shift' }).click();
    await page.getByLabel('Cash counted').fill(expected.replace(',', ''));
    await page.getByRole('dialog').getByRole('button', { name: 'Close shift' }).click();
    await page.getByText(/The drawer is right|Short by|Over by/).waitFor({ timeout: 15_000 });
    await settled(page, 500);
    await noToasts(page);
    await shot(page, 'till-05-shift-close', 'Closing the shift: the counted cash against what the drawer should hold; a difference is reported, never corrected.');
    await page.keyboard.press('Escape');
    await go(page, '/admin/reports');
    const card = page.getByText('Close the day (Z)').first();
    await card.waitFor();
    await settled(page, 1200);
    await card.evaluate((el) => { el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -140); });
    await settled(page, 500);
    await shot(page, 'till-06-day-close', 'Closing the day (Z) in the daily report: numbered daily totals from tirumi and the accountant’s export. Not a fiscal report.');
    await page.getByRole('button', { name: 'Close today' }).click();
    const z = page.getByRole('button', { name: /^Z \d+/ }).first();
    await z.waitFor({ timeout: 30_000 });
    await z.click();
    await settled(page, 700);
    await noToasts(page);
    await card.evaluate((el) => { el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -140); });
    await settled(page, 400);
    await shot(page, 'till-07-z-report', 'A Z report: the day’s numbered totals by payment method, VAT rate and waiter.');
    await shot(page, 'till-07-z-report-full', 'A Z report, whole page.', { fullPage: true });
    await page.close();
  });
}

// ------------------------------------------------------------------ phase 1: the kitchen's sold-out sheet
if (wanted('new-kitchen')) {
  await step('new-kitchen', async () => {
    const page = await open('/kitchen', DESKTOP);
    await allowSound(page);
    await page.getByRole('button', { name: 'Sold out / stock' }).click();
    await settled(page, 700);
    await shot(page, 'kitchen-05-sold-out', 'The kitchen’s sold-out sheet: sell a dish out until the end of service, the day or tomorrow, or count what is left.');
    await page.close();
  });
}

// ------------------------------------------------------------------ phase 1: the owner's new pages
const NEW_ADMIN = [
  ['admin-23-guests', '/admin/crm', null, 'Guests (CRM): members, returning guests, rewards, codes, messages, held-out guests and open data requests.'],
  ['admin-24-guests-list', '/admin/crm', 'Guests', 'Guests (CRM): the member list, with visits, stamps and what each agreed to.'],
  ['admin-25-guests-campaigns', '/admin/crm', 'Campaigns', 'Guests (CRM): campaigns to members who agreed, with a held-out group to measure the effect.'],
  ['admin-26-guests-loyalty', '/admin/crm', 'Loyalty', 'Guests (CRM): the stamp card and its reward.'],
  ['admin-27-guests-codes', '/admin/crm', 'Codes', 'Guests (CRM): discount codes and their use.'],
  ['admin-28-menu-times', '/admin/menu-times', null, 'Menu times: breakfast, lunch and dinner, and which dishes each one sells.'],
  ['admin-29-daily-menu', '/admin/daily-menu', null, 'Daily menu: today’s soup, main and dessert, published to the guest menu and the website.'],
  ['admin-30-stock', '/admin/stock', null, 'Stock: dishes counted or sold out, with the count left and when it resets.'],
  ['admin-31-connections', '/admin/connections', null, 'Connections: tills and venue agents, webhooks, and the fiscal receipt settings (off in the demo).'],
];

if (wanted('new-admin')) {
  const page = await open('/admin', DESKTOP);
  for (const [name, url, tab, description] of NEW_ADMIN) {
    await step(name, async () => {
      await go(page, url);
      if (tab) {
        await page.getByRole('tab', { name: tab }).or(page.getByRole('button', { name: tab, exact: true })).first().click();
        await settled(page, 800);
      }
      await shot(page, name, description);
      await shot(page, `${name}-full`, `${description} (whole page)`, { fullPage: true });
    });
  }
  await page.close();
}

// ------------------------------------------------------------------ side by side
if (wanted('demo')) {
  await step('demo-stage', async () => {
    const page = await open(`/demo/stage?phone=${encodeURIComponent('/tab')}&screen=${encodeURIComponent('/kitchen')}`, { width: 1920, height: 1080 });
    await page.waitForTimeout(4500);
    await shot(page, 'demo-02-stage-guest-kitchen', 'Side by side (1920×1080): the guest’s phone tracking the order next to the kitchen display, live.');
    await go(page, `/demo/stage?phone=${encodeURIComponent('/waiter')}&screen=${encodeURIComponent('/admin')}`);
    await page.waitForTimeout(4500);
    await shot(page, 'demo-03-stage-waiter-admin', 'Side by side (1920×1080): the waiter’s phone next to the owner’s dashboard.');
    await page.close();
  });
}

await guest.close();
await browser.close();
await server.stop();

index.sort((a, b) => a[0].localeCompare(b[0]));
if (!opts.only) {
  writeFileSync(path.join(OUT, 'README.md'), [
    '# Demo screenshots',
    '',
    `Taken by \`node scripts/demo-screens.mjs\` from the offline demo build on ${new Date().toISOString().slice(0, 10)}.`,
    `Phone screens are 390×844, desktop 1440×900, at ×${opts.scale} pixel density. \`-full\` files are the whole page.`,
    '',
    '| File | What it shows |',
    '|---|---|',
    ...index.map(([file, description]) => `| ${file} | ${description} |`),
    '',
  ].join('\n'));
}
console.log(`\n${index.length} screenshots in ${OUT}`);
if (failures.length) {
  console.log(`\n${failures.length} step(s) failed:\n  ${failures.join('\n  ')}`);
  process.exitCode = 1;
}
