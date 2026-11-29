/**
 * Tells Bing — and through it ChatGPT search and Copilot — Yandex, Seznam and
 * Naver that a site's pages are new or changed, through IndexNow, instead of
 * waiting for their crawlers to come round. Google takes no part; it reads
 * the sitemap.
 *
 *   npm run indexnow -- <venue>          one site of the restaurant pack switched on, by its venue's slug
 *   npm run indexnow -- https://<site>   the same, by its address
 *   npm run indexnow -- --all            every site of the pack that answers at its own address
 *   npm run indexnow -- --dry-run …      says what it would submit, and where the key is; no network
 *
 * Run it after a deploy that changed what the pages say (a new dish, new
 * prices, the address or hours filled in). It submits every address in the
 * live sitemap.xml. The key is public by design: the site serves it at
 * /<key>.txt, a file in the pack's public/ named by the key and holding it,
 * which is how the engines know the submission is the site's own. Every
 * site of the pack serves the same file.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { activePackId, packPublicDir } from './pack/active.mjs';
import { packSites } from './republish-check.mjs';

const KEY_FILE = /^([0-9a-f]{32})\.txt$/;

/** The pack's IndexNow key: the one <32 hex digits>.txt in its public/ whose content is its own name. */
export function indexNowKey(id = activePackId()) {
  const dir = packPublicDir(id);
  let names = [];
  try { names = readdirSync(dir); } catch { /* a pack without static files has no key */ }
  const keys = names.map((name) => KEY_FILE.exec(name)?.[1]).filter(Boolean)
    .filter((key) => readFileSync(path.join(dir, `${key}.txt`), 'utf8').trim() === key);
  if (keys.length !== 1) {
    throw new Error(keys.length
      ? `restaurants/${id}/public/ has ${keys.length} IndexNow keys (${keys.join(', ')}); keep one.`
      : `restaurants/${id}/public/ has no IndexNow key: a file <key>.txt holding the key, 32 lower-case hex digits (e.g. from openssl rand -hex 16).`);
  }
  return keys[0];
}

/** Which of the pack's sites the arguments name. */
function chosenSites(sites, args) {
  if (args.includes('--all')) return sites;
  const wanted = args.find((arg) => !arg.startsWith('--'));
  if (!wanted) return [];
  const site = sites.find((s) => s.venue === wanted || new URL(s.url).host === (URL.canParse(wanted) ? new URL(wanted).host : wanted));
  if (!site) throw new Error(`"${wanted}" is not a site of this restaurant pack. Its sites: ${sites.map((s) => `${s.venue} (${s.url})`).join(', ') || 'none yet'}.`);
  return [site];
}

/** Submits one site's sitemap; true when the engines took it. */
async function submit(site, key) {
  const keyLocation = new URL(`/${key}.txt`, site).href;

  // The engines fetch the key from the site; a deploy without it would be refused.
  const served = await fetch(keyLocation).then((r) => (r.ok ? r.text() : ''));
  if (served.trim() !== key) {
    console.error(`${keyLocation} does not serve the key yet: deploy first.`);
    return false;
  }

  const sitemap = await fetch(new URL('/sitemap.xml', site)).then((r) => r.text());
  const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
    .filter((u) => new URL(u).host === site.host);
  if (!urlList.length) {
    console.error(`No addresses in ${new URL('/sitemap.xml', site).href}.`);
    return false;
  }

  const res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: site.host, key, keyLocation, urlList }),
  });
  // 200: received. 202: received, the key is still being checked (the first time).
  const meaning = { 200: 'received', 202: 'received; the key is being checked', 400: 'malformed', 403: 'key not valid for this site', 422: 'addresses not on this site', 429: 'too many submissions — try later' };
  console.log(`${site.host}: ${urlList.length} addresses — ${res.status} ${meaning[res.status] ?? res.statusText}`);
  return res.ok;
}

async function main() {
  const args = process.argv.slice(2);
  const id = activePackId();
  const sites = await packSites(id);
  const chosen = chosenSites(sites, args);
  if (!chosen.length) {
    console.error(`Which site? e.g. npm run indexnow -- ${sites[0]?.venue ?? '<venue>'}, or --all. The sites of "${id}": ${sites.map((s) => `${s.venue} (${s.url})`).join(', ') || 'none yet'}.`);
    process.exit(1);
  }
  const key = indexNowKey(id);
  if (args.includes('--dry-run')) {
    for (const site of chosen) console.log(`${site.venue}: would submit the sitemap of ${site.url}, key at ${new URL(`/${key}.txt`, site.url).href}`);
    return;
  }
  let ok = true;
  for (const site of chosen) ok = (await submit(new URL(site.url), key)) && ok;
  process.exit(ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
