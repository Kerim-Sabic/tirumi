import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { SiteReport } from '../../src/grader/contract.ts';
import { GraderError } from '../../src/grader/errors.ts';
import { clientIp, dailyCapFromEnv, handleCheck, toResponse, type ServiceDeps } from '../../src/grader/service.ts';
import { ipKey, MemoryKV } from '../../src/grader/store.ts';

const report = (url: string): SiteReport => ({ kind: 'site', url, finalUrl: url, checkedAt: '2026-11-29T10:00:00.000Z', cached: false, checks: [] });

function deps(over: Partial<ServiceDeps> = {}) {
  const store = new MemoryKV();
  let runs = 0;
  let clock = new Date('2026-11-29T10:15:00Z');
  const logs: string[] = [];
  const d: ServiceDeps = {
    store,
    run: async (u) => {
      runs++;
      return report(u);
    },
    now: () => clock,
    log: (m) => logs.push(m),
    ...over,
  };
  return { d, store, logs, runs: () => runs, setClock: (t: string) => (clock = new Date(t)) };
}

test('invalid and blocked URLs are refused before anything is counted', async () => {
  const { d, runs } = deps();
  assert.deepEqual((await handleCheck('site', null, '1.2.3.4', d)).body, { error: 'invalid_url' });
  assert.equal((await handleCheck('site', 'ftp://x.test', '1.2.3.4', d)).status, 400);
  const b = await handleCheck('site', 'localhost', '1.2.3.4', d);
  assert.deepEqual([b.status, b.body], [400, { error: 'blocked_address' }]);
  assert.equal(runs(), 0);
});

test('cache: a second request for the same normalised URL is served from cache, free, for 24 h', async () => {
  const t = deps();
  const a = await handleCheck('site', 'Example.com', '1.2.3.4', t.d);
  assert.equal(a.status, 200);
  assert.equal((a.body as SiteReport).cached, false);
  const b = await handleCheck('site', 'https://example.com/#x', '5.6.7.8', t.d);
  assert.equal((b.body as SiteReport).cached, true);
  assert.equal(t.runs(), 1);
  t.setClock('2026-11-30T10:16:00Z');
  const c = await handleCheck('site', 'example.com', '5.6.7.8', t.d);
  assert.equal((c.body as SiteReport).cached, false);
  assert.equal(t.runs(), 2);
});

test('per-visitor limit: 10 fresh checks per hour, then 429 with Retry-After to the next hour', async () => {
  const t = deps();
  for (let i = 0; i < 10; i++) assert.equal((await handleCheck('site', `site${i}.test`, '1.2.3.4', t.d)).status, 200);
  const r = await handleCheck('site', 'site10.test', '1.2.3.4', t.d);
  assert.equal(r.status, 429);
  assert.deepEqual(r.body, { error: 'rate_limited', retryAfter: 45 * 60 });
  assert.equal(r.retryAfter, 45 * 60);
  // another visitor is fine; a cached URL is fine; the speed counter is separate
  assert.equal((await handleCheck('site', 'site10.test', '9.9.9.9', t.d)).status, 200);
  assert.equal((await handleCheck('site', 'site0.test', '1.2.3.4', t.d)).status, 200);
  assert.equal((await handleCheck('speed', 'site11.test', '1.2.3.4', t.d)).status, 200);
  t.setClock('2026-11-29T11:00:01Z');
  assert.equal((await handleCheck('site', 'site12.test', '1.2.3.4', t.d)).status, 200);
});

test('daily cap: GRADER_DAILY_CAP fresh checks per UTC day, then 429 daily_cap until midnight', async () => {
  const t = deps({ dailyCap: 3, perIpHourly: 100 });
  for (let i = 0; i < 3; i++) assert.equal((await handleCheck('site', `s${i}.test`, `10.0.0.${i}`, t.d)).status, 200);
  const r = await handleCheck('site', 's3.test', '10.0.0.9', t.d);
  assert.equal(r.status, 429);
  assert.deepEqual(r.body, { error: 'daily_cap', retryAfter: 13 * 3600 + 45 * 60 });
  assert.equal(dailyCapFromEnv(undefined), 500);
  assert.equal(dailyCapFromEnv('120'), 120);
  assert.equal(dailyCapFromEnv('nonsense'), 500);
});

test('errors map to HTTP codes; speed errors become speed_unavailable; failures are not cached', async () => {
  const fail = (e: unknown) => deps({ run: async () => { throw e; } });
  let t = fail(new GraderError('http_error', 404));
  let r = await handleCheck('site', 'x.test', '1.1.1.1', t.d);
  assert.deepEqual([r.status, r.body], [422, { error: 'http_error', status: 404 }]);
  t = fail(new GraderError('timeout'));
  assert.deepEqual((await handleCheck('site', 'x.test', '1.1.1.1', t.d)).body, { error: 'timeout' });
  t = fail(new GraderError('blocked_address'));
  r = await handleCheck('site', 'x.test', '1.1.1.1', t.d);
  assert.deepEqual([r.status, r.body], [400, { error: 'blocked_address' }]);
  t = fail(new GraderError('unreachable'));
  r = await handleCheck('speed', 'x.test', '1.1.1.1', t.d);
  assert.deepEqual([r.status, r.body], [503, { error: 'speed_unavailable' }]);
  t = fail(new Error('boom with https://secret.test/ in it'));
  r = await handleCheck('site', 'x.test', '1.1.1.1', t.d);
  assert.deepEqual([r.status, r.body], [500, { error: 'server_error' }]);
  assert.deepEqual(t.logs, ['website-check site: server_error']); // no URL, no IP
});

test('nothing stored contains the raw IP or URL; IP keys change every day', async () => {
  const t = deps();
  await handleCheck('site', 'https://www.trattoria-lucca.test/', '203.0.113.77', t.d);
  const dump = JSON.stringify([...(t.store as unknown as { map: Map<string, string> }).map.keys()]);
  assert.ok(!dump.includes('203.0.113.77'));
  assert.ok(!dump.includes('trattoria'));
  assert.notEqual(ipKey('1.2.3.4', new Date('2026-11-29T00:00:00Z')), ipKey('1.2.3.4', new Date('2026-11-30T00:00:00Z')));
});

test('responses: JSON, no-store, Retry-After; client IP from context or headers', async () => {
  const res = toResponse({ status: 429, body: { error: 'rate_limited', retryAfter: 60 }, retryAfter: 60 });
  assert.equal(res.status, 429);
  assert.match(res.headers.get('content-type')!, /application\/json/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('retry-after'), '60');
  assert.deepEqual(await res.json(), { error: 'rate_limited', retryAfter: 60 });
  const req = new Request('https://tirumi.app/api/website-check?url=x', { headers: { 'x-nf-client-connection-ip': '7.7.7.7' } });
  assert.equal(clientIp(req, '8.8.8.8'), '8.8.8.8');
  assert.equal(clientIp(req), '7.7.7.7');
});

test('the Netlify handlers never enable the private-address switch', () => {
  for (const f of ['website-check.mts', 'website-check-speed.mts']) {
    const src = readFileSync(fileURLToPath(new URL(`../../netlify/functions/${f}`, import.meta.url)), 'utf8');
    assert.ok(!/allowPrivate\s*:/.test(src), f);
    assert.ok(!/connectOverride/.test(src), f);
    assert.ok(!/resolver\s*:/.test(src), f);
  }
});

test('the visitor key uses a random salt kept for one day, not a guessable hash of the IP', async () => {
  const t = deps();
  await handleCheck('site', 'example.com', '1.2.3.4', t.d);
  const keys = await t.store.list('rl/');
  assert.equal(keys.length, 1);
  // Without the day salt, hashing every IPv4 address would find the visitor; with it, it does not match.
  assert.ok(!keys[0].includes(ipKey('1.2.3.4', new Date('2026-11-29T10:15:00Z'), '')));
  assert.equal((await t.store.list('salt/')).length, 1);
});

test('retention: counters and salts go after 2 days, cached reports after 30 days, once a day', async () => {
  const t = deps();
  await handleCheck('site', 'old.test', '1.2.3.4', t.d);
  await handleCheck('speed', 'old.test', '1.2.3.4', t.d);
  t.setClock('2026-12-02T12:00:00Z');
  await handleCheck('site', 'new.test', '5.6.7.8', t.d);
  // 3 days later: the 29 Nov counters, caps and salt are gone; both reports are still kept.
  assert.equal((await t.store.list('rl/')).length, 1);
  assert.deepEqual(await t.store.list('cap/'), ['cap/site/2026-12-02']);
  assert.deepEqual(await t.store.list('salt/'), ['salt/2026-12-02']);
  assert.equal((await t.store.list('cache/')).length, 3);
  t.setClock('2026-12-30T12:00:00Z');
  await handleCheck('site', 'later.test', '5.6.7.8', t.d);
  // 31 days after the first check: its two reports are deleted; newer ones stay.
  const cache = await t.store.list('cache/');
  assert.equal(cache.length, 2);
});
