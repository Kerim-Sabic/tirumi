import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, scoreOf, type CheckId } from '../../src/grader/contract.ts';
import { GraderError } from '../../src/grader/errors.ts';
import { parsePsi, psiRequestUrl, runSpeedCheck } from '../../src/grader/psi.ts';
import type { Resolver } from '../../src/grader/ssrf.ts';
import { fixture } from './helpers.ts';

const SPEED_IDS = (Object.keys(CHECKS) as CheckId[]).filter((id) => CHECKS[id].source === 'speed');
const psi = () => JSON.parse(fixture('psi-mobile.json'));
const byId = (checks: { id: string }[]) => Object.fromEntries(checks.map((c) => [c.id, c])) as Record<string, any>;
const publicResolver: Resolver = async () => [{ address: '93.184.215.14', family: 4 }];

test('field data (CrUX p75) is preferred over the lab run', () => {
  const r = parsePsi(psi(), 'https://www.trattoria-lucca.test/');
  assert.equal(r.kind, 'speed');
  assert.deepEqual(r.scores, { performance: 47, accessibility: 86, bestPractices: 96, seo: 92 });
  assert.equal(r.fieldData, true);
  assert.deepEqual(r.checks.map((c) => c.id).sort(), [...SPEED_IDS].sort());
  const c = byId(r.checks);
  assert.deepEqual(c['speed-score'], { id: 'speed-score', status: 'fail', value: 47, unit: 'score' });
  assert.deepEqual(c['speed-lcp'], { id: 'speed-lcp', status: 'improve', value: 3.1, unit: 's' }); // field 3120 ms, not lab 5.2 s
  assert.deepEqual(c['speed-cls'], { id: 'speed-cls', status: 'improve', value: 0.12 }); // CrUX 12 = 0.12
  assert.deepEqual(c['speed-responsiveness'], { id: 'speed-responsiveness', status: 'pass', value: 180, unit: 'ms' }); // INP
  assert.deepEqual(c.accessibility, { id: 'accessibility', status: 'improve', value: 86, unit: 'score' });
  assert.deepEqual(c['best-practices'], { id: 'best-practices', status: 'pass', value: 96, unit: 'score' });
});

test('without field data the lab values are used, TBT stands in for INP', () => {
  const j = psi();
  delete j.loadingExperience;
  const r = parsePsi(j, 'https://x.test/');
  assert.equal(r.fieldData, false);
  const c = byId(r.checks);
  assert.deepEqual(c['speed-lcp'], { id: 'speed-lcp', status: 'fail', value: 5.2, unit: 's' });
  assert.deepEqual(c['speed-cls'], { id: 'speed-cls', status: 'pass', value: 0.04 });
  assert.deepEqual(c['speed-responsiveness'], { id: 'speed-responsiveness', status: 'improve', value: 456, unit: 'ms' });
});

test('thresholds at the edges', () => {
  const j = psi();
  delete j.loadingExperience;
  j.lighthouseResult.categories.performance.score = 0.9;
  j.lighthouseResult.categories.accessibility.score = 0.69;
  j.lighthouseResult.categories['best-practices'].score = 0.7;
  j.lighthouseResult.audits['largest-contentful-paint'].numericValue = 2500;
  j.lighthouseResult.audits['cumulative-layout-shift'].numericValue = 0.25;
  j.lighthouseResult.audits['total-blocking-time'].numericValue = 601;
  const c = byId(parsePsi(j, 'https://x.test/').checks);
  assert.equal(c['speed-score'].status, 'pass');
  assert.equal(c.accessibility.status, 'fail');
  assert.equal(c['best-practices'].status, 'improve');
  assert.equal(c['speed-lcp'].status, 'pass');
  assert.equal(c['speed-cls'].status, 'improve');
  assert.equal(c['speed-responsiveness'].status, 'fail');
});

test('failed Lighthouse runs and missing scores are speed_unavailable', () => {
  const j = psi();
  j.lighthouseResult.runtimeError = { code: 'FAILED_DOCUMENT_REQUEST', message: 'x' };
  assert.throws(() => parsePsi(j, 'u'), (e) => e instanceof GraderError && e.code === 'speed_unavailable');
  const k = psi();
  k.lighthouseResult.categories.performance.score = null;
  assert.throws(() => parsePsi(k, 'u'), (e) => e instanceof GraderError && e.code === 'speed_unavailable');
  assert.throws(() => parsePsi({}, 'u'), (e) => e instanceof GraderError && e.code === 'speed_unavailable');
});

test('request URL: mobile, four categories, key only when set', () => {
  const u = new URL(psiRequestUrl('https://x.test/', 'KEY'));
  assert.equal(u.origin + u.pathname, 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  assert.equal(u.searchParams.get('strategy'), 'mobile');
  assert.deepEqual(u.searchParams.getAll('category'), ['PERFORMANCE', 'ACCESSIBILITY', 'BEST_PRACTICES', 'SEO']);
  assert.equal(u.searchParams.get('key'), 'KEY');
  assert.equal(new URL(psiRequestUrl('https://x.test/')).searchParams.has('key'), false);
});

test('runSpeedCheck: quota (429) and network failures become speed_unavailable; success parses', async () => {
  const quota = (async () => new Response('{"error":{"code":429}}', { status: 429 })) as typeof fetch;
  await assert.rejects(runSpeedCheck('x.test', { fetchImpl: quota, resolver: publicResolver }), (e) => e instanceof GraderError && e.code === 'speed_unavailable');
  const down = (async () => {
    throw new TypeError('fetch failed');
  }) as typeof fetch;
  await assert.rejects(runSpeedCheck('x.test', { fetchImpl: down, resolver: publicResolver }), (e) => e instanceof GraderError && e.code === 'speed_unavailable');
  let asked = '';
  const ok = (async (u: string) => {
    asked = u;
    return new Response(fixture('psi-mobile.json'), { headers: { 'Content-Type': 'application/json' } });
  }) as unknown as typeof fetch;
  const r = await runSpeedCheck('X.test', { fetchImpl: ok, resolver: publicResolver });
  assert.equal(new URL(asked).searchParams.get('url'), 'https://x.test/');
  assert.equal(r.url, 'https://x.test/');
  const s = scoreOf(r.checks);
  assert.deepEqual(s.missing, ['restaurant', 'google', 'ai', 'languages']);
});
