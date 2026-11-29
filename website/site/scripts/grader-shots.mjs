// Screenshots of the website check at 390 and 1440 wide: the empty tool page, a results page, an error.
//   node scripts/grader-serve.mjs --port 4400 --allow-private --fake-speed      (in another terminal; needs `npm run build` first)
//   node scripts/grader-shots.mjs [--base http://127.0.0.1:4400] [--site https://example.com] [--results good=URL,mid=URL,poor=URL]
// Writes site/_shots/grader/<name>--<lang>-<width>.png. --site is checked for real (one read-only request); by
// default the tirumi site itself is checked (the server needs --allow-private for that). --results shoots one
// results page per named address (with --fake-speed, a path containing "good" or "poor" gets matching speed).
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const BASE = opt('--base', 'http://127.0.0.1:4400');
const SITE = opt('--site', `${BASE}/`);
const RESULTS = opt('--results', '') ? opt('--results', '').split(',').map((x) => x.split('=')) : [['results', SITE]];
const OUT = path.resolve('_shots/grader');
fs.mkdirSync(OUT, { recursive: true });

const pages = [
  { lang: 'en', path: '/tools/website-check/' },
  { lang: 'bs', path: '/bs/alati/provjera-web-stranice/' },
];
const sizes = [{ w: 390, h: 844, mobile: true }, { w: 1440, h: 900, mobile: false }];
const browser = await chromium.launch({ channel: 'msedge' });
for (const s of sizes) {
  const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, isMobile: s.mobile, hasTouch: s.mobile });
  for (const p of pages) {
    const page = await ctx.newPage();
    await page.goto(`${BASE}${p.path}`, { waitUntil: 'networkidle' });
    await page.screenshot({ path: path.join(OUT, `tool--${p.lang}-${s.w}.png`), fullPage: true });
    // an error
    await page.fill('#wc-url', 'not a url');
    await page.click('[data-wc-submit]');
    await page.waitForSelector('[data-wc-error]:not([hidden])');
    await page.screenshot({ path: path.join(OUT, `error--${p.lang}-${s.w}.png`) });
    // results: the site report arrives first, the speed report a little later
    for (const [name, site] of RESULTS) {
      await page.fill('#wc-url', site);
      await page.click('[data-wc-submit]');
      await page.waitForSelector('[data-wc-results]:not([hidden])', { timeout: 60000 });
      await page.waitForFunction(() => !document.querySelector('[data-wc-submit]').disabled, null, { timeout: 90000 });
      await page.waitForTimeout(1400);
      await page.screenshot({ path: path.join(OUT, `${name}--${p.lang}-${s.w}.png`), fullPage: true });
      console.log(name, p.lang, s.w, await page.textContent('[data-wc-summary]'));
    }
    await page.close();
  }
  await ctx.close();
}
await browser.close();
