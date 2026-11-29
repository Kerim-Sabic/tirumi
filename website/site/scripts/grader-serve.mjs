#!/usr/bin/env node
// Local end-to-end server for the site, without Netlify.
//   node scripts/grader-serve.mjs [--port 4400] [--allow-private] [--fake-speed]
// Serves site/dist statically (index.html for directories, 301 to a trailing slash,
// 404.html for misses) and answers /api/website-check and /api/website-check/speed
// with the same bodies and status codes as the Netlify functions, using the same core modules.
//   --allow-private  test-only switch: lets the checks reach 127.0.0.1 (so the site can check itself)
//   --fake-speed     answers the speed API from tests/grader/fixtures/psi-mobile.json after ~2 s
//                    (a path containing "good" or "poor" gets good or poor numbers, for screenshots)
//                    instead of calling PageSpeed Insights (no quota used)
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSiteCheck } from '../src/grader/site-check.ts';
import { runSpeedCheck, parsePsi } from '../src/grader/psi.ts';
import { clientIp, dailyCapFromEnv, handleCheck, toResponse } from '../src/grader/service.ts';
import { createStore } from '../src/grader/store.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '..', 'dist');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const port = Number(opt('--port', 4400));
const allowPrivate = flag('--allow-private');
const fakeSpeed = flag('--fake-speed');
const fixture = resolve(here, '..', 'tests', 'grader', 'fixtures', 'psi-mobile.json');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.pdf': 'application/pdf', '.webmanifest': 'application/manifest+json',
};

const store = createStore();
const dailyCap = dailyCapFromEnv(process.env.GRADER_DAILY_CAP);

// Fake speed profiles for screenshots: an address whose path contains "good" or "poor" gets
// matching numbers; anything else gets the fixture as it is (a middling site).
const PROFILES = {
  good: { cat: { performance: 0.96, accessibility: 0.98, 'best-practices': 1, seo: 1 }, field: { LARGEST_CONTENTFUL_PAINT_MS: 1800, CUMULATIVE_LAYOUT_SHIFT_SCORE: 2, INTERACTION_TO_NEXT_PAINT: 120 } },
  poor: { cat: { performance: 0.28, accessibility: 0.64, 'best-practices': 0.62, seo: 0.7 }, field: { LARGEST_CONTENTFUL_PAINT_MS: 6100, CUMULATIVE_LAYOUT_SHIFT_SCORE: 31, INTERACTION_TO_NEXT_PAINT: 640 } },
};
async function runFakeSpeed(url) {
  await new Promise((r) => setTimeout(r, 2000));
  const json = JSON.parse(readFileSync(fixture, 'utf8'));
  const profile = /good/.test(new URL(url).pathname) ? PROFILES.good : /poor|bad/.test(new URL(url).pathname) ? PROFILES.poor : null;
  if (profile) {
    for (const [k, v] of Object.entries(profile.cat)) json.lighthouseResult.categories[k].score = v;
    for (const [k, v] of Object.entries(profile.field)) json.loadingExperience.metrics[k].percentile = v;
  }
  return parsePsi(json, url);
}

async function api(req, res, kind, url, socketIp) {
  const result = await handleCheck(kind, url, clientIp(req, socketIp), {
    store,
    dailyCap,
    allowPrivate,
    salt: process.env.GRADER_SALT ?? '',
    run: kind === 'site'
      ? (u) => runSiteCheck(u, { allowPrivate })
      : fakeSpeed
        ? runFakeSpeed
        : (u) => runSpeedCheck(u, { allowPrivate, apiKey: process.env.PSI_API_KEY || undefined }),
  });
  const r = toResponse(result);
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(await r.text());
}

/** Resolves a request path inside dist/, or null if it would leave it. */
function filePath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const full = normalize(join(root, decoded));
  return full === root || full.startsWith(root + sep) ? full : null;
}

function send(res, status, file) {
  const headers = { 'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' };
  res.writeHead(status, headers);
  res.end(readFileSync(file));
}

function serveStatic(req, res, pathname) {
  const full = filePath(pathname);
  if (!full) return res.writeHead(400).end('bad path');
  const isFile = (p) => existsSync(p) && statSync(p).isFile();
  const isDir = (p) => existsSync(p) && statSync(p).isDirectory();
  if (isFile(full)) return send(res, 200, full);
  if (isDir(full)) {
    if (!pathname.endsWith('/')) {
      res.writeHead(301, { Location: pathname + '/' }).end();
      return;
    }
    if (isFile(join(full, 'index.html'))) return send(res, 200, join(full, 'index.html'));
  }
  const notFound = join(root, '404.html');
  if (isFile(notFound)) return send(res, 404, notFound);
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
}

if (!existsSync(root)) {
  console.error(`site/dist not found: run "npm run build" first (looked in ${root})`);
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const socketIp = req.socket.remoteAddress ?? '';
  if (url.pathname === '/api/website-check' || url.pathname === '/api/website-check/speed') {
    if (req.method !== 'GET') {
      res.writeHead(405, { Allow: 'GET', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end('{"error":"invalid_url"}');
    }
    const kind = url.pathname.endsWith('/speed') ? 'speed' : 'site';
    return api(req, res, kind, url.searchParams.get('url'), socketIp).catch((e) => {
      console.error('api error', e?.code ?? e?.message ?? e);
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end('{"error":"server_error"}');
    });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
  serveStatic(req, res, url.pathname);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`grader-serve on http://127.0.0.1:${port}/  (dist: ${root})`);
  console.log(`  allow-private: ${allowPrivate}   fake-speed: ${fakeSpeed}`);
});
