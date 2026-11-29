// Lighthouse (mobile, default throttling) on key pages; prints the four category scores.
// Needs a server on BASE (default http://127.0.0.1:4329, e.g. npx astro preview --port 4329).
// Uses the installed Microsoft Edge unless CHROME_PATH is set.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4329';
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const pages = process.argv.slice(2).length ? process.argv.slice(2) : ['/', '/qr-menu/', '/kitchen-display/', '/bs/', '/bs/narucivanje-sa-stola/', '/book-a-demo/'];
const out = path.resolve('_shots/lighthouse');
fs.mkdirSync(out, { recursive: true });
const cli = path.resolve('node_modules/lighthouse/cli/index.js');
const rows = [];
for (const p of pages) {
  const name = p === '/' ? 'home' : p.replace(/^\/|\/$/g, '').replace(/\//g, '-');
  const file = path.join(out, `${name}.json`);
  execFileSync(process.execPath, [cli, `${BASE}${p}`, '--quiet', '--output=json', `--output-path=${file}`,
    '--chrome-flags=--headless=new --no-first-run', '--only-categories=performance,accessibility,best-practices,seo'],
    { env: { ...process.env, CHROME_PATH: CHROME }, stdio: 'inherit' });
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  const c = r.categories;
  const a = r.audits;
  rows.push({ page: p, perf: Math.round(c.performance.score * 100), a11y: Math.round(c.accessibility.score * 100),
    bp: Math.round(c['best-practices'].score * 100), seo: Math.round(c.seo.score * 100),
    lcp: a['largest-contentful-paint'].displayValue, cls: a['cumulative-layout-shift'].displayValue, tbt: a['total-blocking-time'].displayValue });
}
console.table(rows);
