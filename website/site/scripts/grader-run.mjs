#!/usr/bin/env node
// Run the website check from the command line, without Netlify, caching or rate limits.
//   node scripts/grader-run.mjs <url...> [--speed] [--allow-private] [--json]
// --allow-private lets the check reach localhost/private addresses (for the site served
// locally); it exists only here and in tests, never in the Netlify functions.
// --speed also asks PageSpeed Insights (PSI_API_KEY from the environment if set).
import { runSiteCheck } from '../src/grader/site-check.ts';
import { runSpeedCheck } from '../src/grader/psi.ts';
import { GraderError } from '../src/grader/errors.ts';
import { scoreOf } from '../src/grader/contract.ts';

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const urls = args.filter((a) => !a.startsWith('--'));
if (!urls.length) {
  console.error('usage: node scripts/grader-run.mjs <url...> [--speed] [--allow-private] [--json]');
  process.exit(2);
}
const allowPrivate = flags.has('--allow-private');
const asJson = flags.has('--json');

const fmt = (c) =>
  `  ${c.status.padEnd(8)} ${c.id.padEnd(21)} ${c.value !== undefined ? c.value + (c.unit ? ' ' + c.unit : '') : ''}${
    c.items?.length ? '  [' + c.items.join(', ') + ']' : ''
  }`;

for (const url of urls) {
  console.log(`\n=== ${url}`);
  const checks = [];
  try {
    const site = await runSiteCheck(url, { allowPrivate });
    checks.push(...site.checks);
    if (asJson) console.log(JSON.stringify(site, null, 2));
    else {
      console.log(`final: ${site.finalUrl}`);
      site.checks.forEach((c) => console.log(fmt(c)));
    }
  } catch (e) {
    console.log(`site error: ${e instanceof GraderError ? e.code + (e.status ? ' ' + e.status : '') : e}`);
  }
  if (flags.has('--speed')) {
    const t0 = Date.now();
    try {
      const speed = await runSpeedCheck(url, { allowPrivate, apiKey: process.env.PSI_API_KEY || undefined });
      checks.push(...speed.checks);
      if (asJson) console.log(JSON.stringify(speed, null, 2));
      else {
        console.log(`speed (${Math.round((Date.now() - t0) / 1000)} s, fieldData=${speed.fieldData}): ${JSON.stringify(speed.scores)}`);
        speed.checks.forEach((c) => console.log(fmt(c)));
      }
    } catch (e) {
      console.log(`speed error: ${e instanceof GraderError ? e.code + (e.status ? ' ' + e.status : '') : e} (${Math.round((Date.now() - t0) / 1000)} s)`);
    }
  }
  if (checks.length) {
    const s = scoreOf(checks);
    console.log(`score: ${s.total} grade ${s.grade}  categories ${JSON.stringify(s.categories)}  missing ${JSON.stringify(s.missing)}`);
  }
}
