// Full-page screenshots of every page at 390x844 and 1440x900 into _shots/.
// Needs a server on BASE (default: npx astro preview --port 4329). Uses the installed Microsoft Edge.
// SHOTS_OUT sets the output folder (default _shots), an optional first argument limits it to matching paths.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE ?? 'http://localhost:4329';
const OUT = path.resolve(process.env.SHOTS_OUT ?? '_shots');
fs.mkdirSync(OUT, { recursive: true });
const xml = await (await fetch(`${BASE}/sitemap.xml`)).text();
const urls = [...xml.matchAll(/<loc>https:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1]);
urls.push('/thanks/', '/bs/hvala/', '/404.html');
const only = process.argv[2] ? new RegExp(process.argv[2]) : null;
const sizes = [
  { name: 'mobile', width: 390, height: 844, scale: 1, mobile: true },
  { name: 'desktop', width: 1440, height: 900, scale: 1, mobile: false },
];
const browser = await chromium.launch({ channel: 'msedge' });
for (const s of sizes) {
  const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.scale, isMobile: s.mobile, hasTouch: s.mobile });
  const page = await ctx.newPage();
  for (const u of urls) {
    if (only && !only.test(u)) continue;
    await page.goto(`${BASE}${u}`, { waitUntil: 'networkidle' });
    // load lazy images
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(300);
    const name = (u === '/' ? 'en-home' : u.replace(/^\/|\/$/g, '').replace(/\//g, '-').replace('.html', '')) || 'home';
    const file = path.join(OUT, `${name.startsWith('bs') || name.startsWith('en-') ? name : `en-${name}`}--${s.name}.png`);
    await page.screenshot({ path: file, fullPage: true });
    console.log(path.basename(file));
  }
  await ctx.close();
}
await browser.close();
