/**
 * feature-screens.mjs: screenshots of the features built after phase 1 (stock and recipes, take-away and pickup,
 * menu import and the "Get ready to open" checklist, print safety, feature switches), for the website.
 *
 * The app's own scripts/demo-screens.mjs has no steps for these screens yet; this script uses the same helpers
 * (scripts/demo-lib.mjs at the repository root), the same sizes (phone 390x844, desktop 1440x900, x2) and the
 * same names' numbering, so its pictures sit next to demo-screens.mjs's in one folder.
 *
 * Needs the app's dependencies and the built demo at the repository root (npm ci; npm run build:demo). Then:
 *
 *   node website/site/scripts/feature-screens.mjs --out C:\Users\kerim\demo-pitch\screens-tirumi-v4 [--only admin-3,guest-2]
 *
 * It appends what it took to the folder's README.md (one row per file) and never deletes anything.
 */
import path from 'node:path';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const { CONTEXT, demoServer, ensureDir, options, quietDemo, settled } = await import(new URL(`file:///${path.join(ROOT, 'scripts', 'demo-lib.mjs').replace(/\\/g, '/')}`).href);
const { chromium } = await import(new URL(`file:///${path.join(ROOT, 'node_modules', 'playwright', 'index.mjs').replace(/\\/g, '/')}`).href);

const opts = options({ out: path.join(ROOT, 'demo-pitch', 'screens'), scale: '2' });
const OUT = ensureDir(path.resolve(String(opts.out)));
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const wanted = (name) => !opts.only || String(opts.only).split(',').some((prefix) => name.startsWith(prefix));

const server = await demoServer(opts.url);
const browser = await chromium.launch();
const index = [];
const failures = [];

async function newContext(viewport, { control = false } = {}) {
  const context = await browser.newContext({ ...CONTEXT, viewport, deviceScaleFactor: Number(opts.scale) || 2 });
  if (!control) await quietDemo(context);
  return context;
}

async function shot(page, name, description, { fullPage = false } = {}) {
  if (!wanted(name)) return;
  await page.waitForFunction(() => !document.querySelector('[data-sonner-toast]'), null, { timeout: 12_000 }).catch(() => undefined);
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

async function step(name, work) {
  try { await work(); } catch (error) {
    failures.push(`${name}: ${String(error?.message ?? error).split('\n')[0]}`);
    console.log(`  ! ${name} failed: ${String(error?.message ?? error).split('\n')[0]}`);
  }
}

const go = async (page, url, extra) => { await page.goto(server.url + url, { waitUntil: 'load' }); await settled(page, extra); };
const allowSound = async (page) => {
  await page.getByRole('button', { name: /Alerts are silent|Sound blocked|Tap to enable sound/ }).first().click({ timeout: 1500 }).catch(() => undefined);
  await page.waitForTimeout(400);
};

// ------------------------------------------------------------------ the owner's new pages (one browser, one demo database)
const admin = await newContext(DESKTOP);
const page = await admin.newPage();
await go(page, '/admin');
await page.waitForTimeout(5000); // the demo's first write to its storage (demo-smoke.spec.ts): later navigations keep the same data

const ADMIN = [
  ['admin-32-inventory-stock', '/admin/inventory', 'Inventory, Stock: what the kitchen and bar hold, low items first, write-offs with a reason.'],
  ['admin-33-inventory-recipes', '/admin/inventory?tab=recipes', 'Inventory, Recipes (normativi): what one portion of each dish uses, and its food cost.'],
  ['admin-34-inventory-goods-in', '/admin/inventory?tab=goods-in', 'Inventory, Goods in (primka): deliveries from the supplier’s note, drafts and posted.'],
  ['admin-35-inventory-counts', '/admin/inventory?tab=counts', 'Inventory, Counts (popis): counts by place, and what each found.'],
  ['admin-36-inventory-reports', '/admin/inventory?tab=reports', 'Inventory, Reports: food cost by category and dish, use by ingredient, CSV files for the accountant.'],
  ['admin-37-pickup', '/admin/pickup', 'Take-away settings: the guests’ link and QR code, pause, slot length and capacity, lead and prep time, pickup hours, today’s slots.'],
  ['admin-38-get-ready', '/admin/get-ready', '“Get ready to open”: the steps from an empty restaurant to its first order, and where each stands.'],
  ['admin-41-print-safety', '/admin/print-safety', 'Print safety: each printer’s health, the fallback printer, batching, the wait for a confirmation, and what needs attention.'],
  ['admin-42-features', '/admin/features', 'Features: switch on what the restaurant uses (take-away, menu times, stock counts, the guest list…); locked ones say why.'],
];
for (const [name, url, description] of ADMIN) {
  if (!wanted(name)) continue;
  await step(name, async () => {
    await go(page, url, 900);
    await shot(page, name, description);
    await shot(page, `${name}-full`, `${description} (whole page)`, { fullPage: true });
  });
}

// A recipe open: what one portion uses.
await step('admin-33b-recipe', async () => {
  if (!wanted('admin-33b-recipe')) return;
  await go(page, '/admin/inventory?tab=recipes', 900);
  await page.getByRole('button', { name: /Casa Burger|Flat White|Cappuccino/ }).first().click();
  await settled(page, 900);
  await shot(page, 'admin-33b-recipe', 'A recipe (normativ): what one portion uses, its food cost from the average purchase cost, and the options that change it.');
});

// A posted delivery open.
await step('admin-34b-goods-in-note', async () => {
  if (!wanted('admin-34b-goods-in-note')) return;
  await go(page, '/admin/inventory?tab=goods-in', 900);
  await page.getByText(/^(KP|ST)-\d+/).first().click();
  await settled(page, 900);
  await shot(page, 'admin-34b-goods-in-note', 'A posted delivery (primka): the supplier, document number, each line with quantity and price without VAT, and the total.');
});

// Menu import: the start screen, then text pasted and read, on the review screen.
await step('admin-39-import', async () => {
  if (!wanted('admin-39') && !wanted('admin-40')) return;
  await go(page, '/admin/menu?tab=onboarding.import', 900);
  const tab = page.getByRole('tab', { name: 'Import menu' });
  if (await tab.isVisible().catch(() => false)) { await tab.click(); await settled(page, 700); }
  await shot(page, 'admin-39-import-menu', 'Import menu: a file (Excel, a till’s item list, CSV, PDF), a photo (when switched on), or text to paste.');
  await page.getByRole('button', { name: 'Paste text' }).click();
  await page.getByTestId('import-paste').fill([
    'DORUČAK',
    'Omlet sa sirom i povrćem ........ 7,50 KM',
    'Tost sa šunkom i sirom 6,00 KM',
    '',
    'GLAVNA JELA',
    'Piletina na žaru s povrćem 14,50 KM',
    'Teleći gulaš s njokama 16,00 KM',
    'Rižoto s gljivama 13,00 KM',
    '',
    'PIĆA',
    'Espresso 2,00 KM',
    'Kafa s mlijekom 2,50 KM',
    'Domaća limunada 3,50 KM',
  ].join('\n'));
  await page.getByRole('button', { name: 'Read the text' }).click();
  await settled(page, 1500);
  await shot(page, 'admin-40-import-review', 'Import menu, review: every dish found, with its section, price, station and suggested allergens, to fix before anything is saved.');
  await shot(page, 'admin-40-import-review-full', 'Import menu, review (whole page).', { fullPage: true });
});
await page.close();
await admin.close();

// ------------------------------------------------------------------ take-away: the guest's phone and the counter
if (wanted('guest-2') || wanted('waiter-0')) {
  const phone = await newContext(PHONE);
  const p = await phone.newPage();
  await go(p, '/pickup');
  await p.waitForTimeout(5000);
  await step('guest-24-pickup-menu', async () => {
    await go(p, '/pickup', 900);
    await shot(p, 'guest-24-pickup-menu', 'Take-away on the guest’s phone: when the next pickup time is, the menu, and pay when you collect.');
  });
  await step('guest-25-pickup-checkout', async () => {
    await go(p, '/pickup', 600);
    // Mains sell all evening (brunch has its own menu time), so the order can be placed whenever this runs.
    const mains = p.locator('section').filter({ has: p.getByRole('heading', { name: 'Mains', exact: true }) }).last();
    const rows = mains.getByTestId('pickup-dish').filter({ has: p.locator('[aria-label^="Add "]') });
    for (let i = 0, added = 0; i < 6 && added < 2; i += 1) {
      await rows.nth(i).scrollIntoViewIfNeeded();
      await rows.nth(i).click();
      await p.waitForTimeout(800);
      const dialog = p.getByRole('dialog');
      const add = dialog.getByRole('button', { name: /^Add/ }).last();
      if (await add.isEnabled().catch(() => false)) { await add.click(); added += 1; }
      await p.waitForTimeout(600);
      if (await dialog.isVisible().catch(() => false)) await p.keyboard.press('Escape');
      await p.waitForTimeout(400);
    }
    await p.getByRole('button', { name: /View order/ }).first().click();
    await settled(p, 900);
    await p.getByTestId('pickup-slots').locator('button:not([disabled])').nth(1).click();
    await p.getByTestId('pickup-name').fill('Lejla');
    await p.getByTestId('pickup-phone').fill('+387 61 000 000'); // the demo asks for a number; this one is made up
    await p.waitForTimeout(400);
    await p.evaluate(() => window.scrollTo(0, 0));
    await shot(p, 'guest-25-pickup-checkout', 'Take-away checkout: as soon as possible or a pickup time (full times shown as full), name and number, pay when you collect.');
    await shot(p, 'guest-25-pickup-checkout-full', 'Take-away checkout (whole page).', { fullPage: true });
    await p.getByTestId('pickup-confirm').click();
    await p.waitForTimeout(2500);
    const problem = await p.getByTestId('pickup-error').textContent().catch(() => null);
    if (problem) throw new Error(`the order was refused: ${problem}`);
    if (!/\/pickup\/order\//.test(p.url())) await p.screenshot({ path: path.join(OUT, '_debug-pickup.png'), fullPage: true });
    await p.waitForURL(/\/pickup\/order\//, { timeout: 30_000 });
    await settled(p, 1200);
    await shot(p, 'guest-26-pickup-status', 'The guest’s take-away order, live: the number to show at the counter, the four steps, what to pay when collecting.');
  });
  await step('waiter-07-pickup-counter', async () => {
    await go(p, '/waiter/pickup', 1200);
    await allowSound(p);
    await shot(p, 'waiter-07-pickup-counter', 'The counter’s take-away list: ready orders first, then what the kitchen is making, then later; ready, take payment, collected.');
  });
  await p.close();
  await phone.close();
}

// ------------------------------------------------------------------ print safety: the bar printer goes offline
if (wanted('kitchen-06') || wanted('waiter-08') || wanted('admin-43')) {
  const desk = await newContext(DESKTOP, { control: true });
  const k = await desk.newPage();
  await go(k, '/kitchen');
  await k.waitForTimeout(5000);
  await allowSound(k);
  await step('print-outage', async () => {
    await k.getByRole('button', { name: 'Open the demo controls' }).click();
    await k.getByRole('button', { name: /The bar printer goes offline/ }).click();
    await k.waitForTimeout(800);
    await k.getByRole('button', { name: 'Close the demo controls' }).click().catch(() => undefined);
    await k.addStyleTag({ content: '[data-demo-control]{display:none!important}' });
    await k.getByText(/did not print/i).first().waitFor({ timeout: 90_000 });
    await k.waitForTimeout(1500);
    await shot(k, 'kitchen-06-print-alert', 'Kitchen display while the bar printer is offline: the notice, and “Ticket for table N did not print: Reprint / Mark handled”.');
    const a = await desk.newPage();
    await go(a, '/admin/print-safety', 900);
    await a.addStyleTag({ content: '[data-demo-control]{display:none!important}' });
    await shot(a, 'admin-43-print-safety-alert', 'Print safety while the bar printer is offline: the printer’s state and the ticket that needs a person.');
    await shot(a, 'admin-43-print-safety-alert-full', 'Print safety while the bar printer is offline (whole page).', { fullPage: true });
    await a.close();
  });
  await k.close();
  const ph = await desk.browser().newContext({ ...CONTEXT, viewport: PHONE, deviceScaleFactor: Number(opts.scale) || 2 });
  await ph.close();
  await desk.close();
}

await browser.close();
await server.stop();

if (index.length) {
  const readme = path.join(OUT, 'README.md');
  const had = existsSync(readme) ? readFileSync(readme, 'utf8') : '';
  const rows = index.filter(([file]) => !had.includes(`| ${file} |`)).map(([file, d]) => `| ${file} | ${d} |`);
  if (rows.length) appendFileSync(readme, `${had.endsWith('\n') ? '' : '\n'}${rows.join('\n')}\n`);
}
console.log(`\n${index.length} screenshots in ${OUT}`);
if (failures.length) {
  console.log(`\n${failures.length} step(s) failed:\n  ${failures.join('\n  ')}`);
  process.exitCode = 1;
}
