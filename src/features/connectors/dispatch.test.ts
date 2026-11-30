/**
 * @vitest-environment node
 *
 * The dispatcher run, webhook signatures (F must-pass: HMAC signatures
 * verify) and the open POS API router, with a fake database and fake network.
 */
import { describe, expect, it } from 'vitest';
import { backoffSeconds, MAX_ATTEMPTS, runDispatch, type ClaimedDelivery, type ClaimedFiscalJob } from '../../../supabase/functions/connector-dispatch/dispatch.ts';
import { hmacSha256Hex, signPayload, verifySignature } from '../../../supabase/functions/connector-dispatch/signature.ts';
import { handleApi, mapError } from '../../../supabase/functions/connector-api/router.ts';
import { TARGET_REFUSED } from '../../../supabase/functions/connector-dispatch/target.ts';

const SECRET = 'whsec-test-' + 'a1b2c3'.repeat(8);

describe('webhook signatures (HMAC-SHA256)', () => {
  it('matches the HMAC-SHA256 test vector of RFC 4231 case 2', async () => {
    expect(await hmacSha256Hex('Jefe', 'what do ya want for nothing?'))
      .toBe('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
  });

  it('a signed body verifies; a changed body, another secret or an old timestamp does not', async () => {
    const body = JSON.stringify({ event_id: 'e1', type: 'order.placed' });
    const now = 1_796_000_000;
    const header = await signPayload(SECRET, body, now);
    expect(header).toMatch(/^t=1796000000,v1=[0-9a-f]{64}$/);
    expect(await verifySignature(SECRET, header, body, now + 10)).toEqual({ ok: true, timestamp: now });
    expect(await verifySignature(SECRET, header, body.replace('e1', 'e2'), now)).toEqual({ ok: false, reason: 'mismatch' });
    expect(await verifySignature('another-secret', header, body, now)).toEqual({ ok: false, reason: 'mismatch' });
    expect(await verifySignature(SECRET, header, body, now + 301)).toEqual({ ok: false, reason: 'stale' });
    expect(await verifySignature(SECRET, 'v1=abc', body, now)).toEqual({ ok: false, reason: 'malformed' });
    expect(await verifySignature(SECRET, null, body, now)).toEqual({ ok: false, reason: 'malformed' });
    // During a rotation two signatures may come; either one is enough.
    const other = (await signPayload('old-secret', body, now)).split(',')[1];
    expect((await verifySignature(SECRET, `${header},${other}`, body, now)).ok).toBe(true);
  });

  it('the backoff curve matches the database: 30 s doubling, capped at 6 hours, dead after 12', () => {
    expect([1, 2, 3, 4, 5].map(backoffSeconds)).toEqual([30, 60, 120, 240, 480]);
    expect(backoffSeconds(11)).toBe(21600);
    expect(backoffSeconds(50)).toBe(21600);
    expect(MAX_ATTEMPTS).toBe(12);
  });
});

function fakeDb(claim: { deliveries?: ClaimedDelivery[]; fiscal_jobs?: ClaimedFiscalJob[] }) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  return {
    calls,
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (fn === 'connector_dispatch_claim') return { published: 1, marked_unknown: 0, dead: 0, deliveries: [], fiscal_jobs: [], ...claim };
      return { ok: true };
    },
  };
}
const delivery = (over: Partial<ClaimedDelivery> = {}): ClaimedDelivery => ({
  delivery_id: 'd1', connector_id: 'c1', attempt: 1, url: 'https://till.example/hooks', secret_ref: 'vault-1',
  envelope: { event_id: 'e1', type: 'payment.recorded', version: 1, payload: { amount_minor: 1850 } }, ...over,
});

describe('runDispatch', () => {
  it('posts each delivery signed, with the event headers, and reports the answer', async () => {
    const db = fakeDb({ deliveries: [delivery(), delivery({ delivery_id: 'd2', url: 'https://down.example/hooks' })] });
    const seen: { url: string; headers: Record<string, string>; body: string }[] = [];
    const fetch = (async (url: string, init: RequestInit) => {
      seen.push({ url, headers: init.headers as Record<string, string>, body: String(init.body) });
      return new Response(null, { status: url.includes('down') ? 503 : 204 });
    }) as unknown as typeof globalThis.fetch;
    const now = new Date('2026-12-04T19:02:11Z');
    const summary = await runDispatch({ rpc: db.rpc, fetch, now: () => now, readSecret: async (ref) => (ref === 'vault-1' ? SECRET : null) });
    expect(summary).toMatchObject({ delivered: 1, failed: 1 });
    const ok = seen.find((s) => s.url.includes('till'))!;
    expect(ok.headers['X-Tirumi-Event-Type']).toBe('payment.recorded');
    expect(ok.headers['Idempotency-Key']).toBe('e1');
    // The receiver's check passes on exactly what was sent.
    expect((await verifySignature(SECRET, ok.headers['X-Tirumi-Signature'], ok.body, now.getTime() / 1000)).ok).toBe(true);
    const results = db.calls.filter((c) => c.fn === 'connector_delivery_result').map((c) => c.args);
    expect(results).toEqual(expect.arrayContaining([
      { _delivery_id: 'd1', _ok: true, _error: null, _http_status: 204 },
      { _delivery_id: 'd2', _ok: false, _error: 'HTTP 503', _http_status: 503 },
    ]));
  });

  it('a network error or a missing secret is a failed attempt, not a crash', async () => {
    const db = fakeDb({ deliveries: [delivery(), delivery({ delivery_id: 'd3', secret_ref: null })] });
    const fetch = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof globalThis.fetch;
    const s = await runDispatch({ rpc: db.rpc, fetch, now: () => new Date(), readSecret: async () => SECRET });
    expect(s.failed).toBe(2);
    expect(db.calls.filter((c) => c.fn === 'connector_delivery_result').map((c) => c.args._error))
      .toEqual(expect.arrayContaining(['TypeError: fetch failed', 'The webhook has no signing secret in Vault']));
  });

  it('a fiscal job runs its adapter once and records the result; a misconfigured one fails before sending', async () => {
    const manualJob: ClaimedFiscalJob = {
      document_id: 'doc-1', connector_id: 'f1', adapter: 'manual', mode: 'issue', jurisdiction: 'hr', config: {}, secret_ref: null,
      flag_enabled: false, legal_opinion_ref: null,
      request: { idempotency_key: 'fiscal:p:receipt', venue_id: 'v', payment_id: 'p', kind: 'receipt', currency: 'EUR', issued_at: '2026-12-04T19:00:00Z', cashier_label: 'x', lines: [], payments: [] },
    };
    const lockedJob: ClaimedFiscalJob = { ...manualJob, document_id: 'doc-2', adapter: 'hr-cis', flag_enabled: false };
    const statusJob: ClaimedFiscalJob = { ...lockedJob, document_id: 'doc-3', mode: 'status' };
    const db = fakeDb({ fiscal_jobs: [manualJob, lockedJob, statusJob] });
    let network = 0;
    const fetch = (async () => { network++; return new Response(''); }) as unknown as typeof globalThis.fetch;
    await runDispatch({ rpc: db.rpc, fetch, now: () => new Date(), readSecret: async () => null });
    expect(network).toBe(0);
    const recorded = db.calls.filter((c) => c.fn === 'fiscal_record_result').map((c) => c.args);
    expect(recorded.map((r) => [r._fiscal_document_id, (r._result as { status: string }).status, r._mode])).toEqual([
      ['doc-1', 'failed', 'issue'], ['doc-2', 'failed', 'issue'],
      // A status query that cannot even start leaves the document unknown: never turned into a failure that would allow re-issuing.
      ['doc-3', 'unknown', 'status'],
    ]);
  });
});

describe('the open POS API router', () => {
  const rpcOk = (data: unknown) => {
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    return { calls, rpc: async (fn: string, args: Record<string, unknown>) => { calls.push({ fn, args }); return { data, error: null }; } };
  };
  const req = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    new Request(`https://project.example/functions/v1/connector-api${path}`, {
      method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: { authorization: 'Bearer ' + 't'.repeat(64), 'idempotency-key': '6f1c2d40-8f5e-4b8a-9a77-0b1c2d3e4f50', ...headers },
    });

  it('routes each call to its database function with the token and the Idempotency-Key', async () => {
    const db = rpcOk({ order_id: 'o1' });
    const r = await handleApi(req('POST', '/v1/orders', { check_ref: 'table:7', items: [{ menu_item_id: 'x', quantity: 1 }] }), db.rpc);
    expect(r.status).toBe(201);
    expect(db.calls[0]).toEqual({ fn: 'connector_post_order', args: {
      _connector_token: 't'.repeat(64), _check_ref: 'table:7', _items: [{ menu_item_id: 'x', quantity: 1 }], _idempotency_key: '6f1c2d40-8f5e-4b8a-9a77-0b1c2d3e4f50' } });
    await handleApi(req('GET', '/v1/checks/table%3A7'), db.rpc);
    expect(db.calls[1]).toMatchObject({ fn: 'connector_get_check', args: { _check_ref: 'table:7' } });
    await handleApi(req('POST', '/v1/checks', { table_number: 8, covers: 2 }), db.rpc);
    expect(db.calls[2]).toMatchObject({ fn: 'connector_open_check', args: { _table_number: 8, _covers: 2 } });
    await handleApi(req('POST', '/v1/menu/sync', { items: [] }), db.rpc);
    expect(db.calls[3].fn).toBe('connector_menu_sync');
    await handleApi(req('POST', '/v1/payments/6f1c2d40-8f5e-4b8a-9a77-0b1c2d3e4f50/fiscal', { receipt_number: '42' }), db.rpc);
    expect(db.calls[4]).toMatchObject({ fn: 'connector_fiscal_confirmed', args: { _receipt_number: '42' } });
  });

  it('refuses a write without an Idempotency-Key, a call without a token, and bad bodies', async () => {
    const db = rpcOk({});
    expect((await handleApi(req('POST', '/v1/orders', { check_ref: 'table:7', items: [] }, { 'idempotency-key': '' }), db.rpc)).status).toBe(400);
    expect((await handleApi(new Request('https://p.example/functions/v1/connector-api/v1/checks/table:7'), db.rpc)).status).toBe(401);
    expect((await handleApi(req('POST', '/v1/orders', { items: [] }), db.rpc)).status).toBe(422);
    expect((await handleApi(req('POST', '/v1/checks', { table_number: -1 }), db.rpc)).status).toBe(422);
    expect((await handleApi(req('POST', '/v1/nowhere', {}), db.rpc)).status).toBe(404);
    expect(db.calls).toHaveLength(0);
  });

  it('maps database errors to HTTP answers a till can act on', async () => {
    expect(mapError({ code: '28000', message: 'Invalid connector token' }).status).toBe(401);
    expect(mapError({ code: '0A000', message: 'switched off' }).status).toBe(403);
    expect(mapError({ code: 'P0002', message: 'Unknown item' }).status).toBe(404);
    expect(mapError({ code: '23505', message: 'idempotency_conflict' }).status).toBe(409);
    expect(mapError({ code: '22023', message: 'bad' }).status).toBe(422);
    const r = mapError({ code: 'XX000', message: 'secret internals' });
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain('secret internals');
  });
});

describe('a sold-out round answers 409 with the dish ids (never retried)', () => {
  it('maps the menu\'s stock refusal to 409 unavailable with item_ids from DETAIL', () => {
    const ids = ['c0000000-0000-0000-0000-000000000001', 'not-a-uuid'];
    const r = mapError({ code: 'P0002', message: 'Unavailable: House Burger', details: JSON.stringify(ids) });
    expect(r.status).toBe(409);
    return r.json().then((body: { error: { code: string; item_ids: string[]; retryable: boolean } }) => {
      expect(body.error).toMatchObject({ code: 'unavailable', item_ids: [ids[0]], retryable: false });
    });
  });

  it('a refusal without a readable DETAIL still says sold out, with no ids', () => {
    const r = mapError({ code: 'P0002', message: 'Unavailable: Soup', details: null });
    return r.json().then((body: { error: { item_ids: string[] } }) => expect(body.error.item_ids).toEqual([]));
  });
});

describe('a webhook to a refused address is not sent and not retried', () => {
  const refusedCase = async (url: string) => {
    const db = fakeDb({ deliveries: [delivery({ url })] });
    let network = 0;
    const fetch = (async () => { network++; return new Response(null, { status: 204 }); }) as unknown as typeof globalThis.fetch;
    const s = await runDispatch({ rpc: db.rpc, fetch, now: () => new Date(), readSecret: async () => SECRET });
    return { db, network, s };
  };

  it('localhost, a private IP and a plain http address: no request, the refusal RPC (dead at once), counted as failed', async () => {
    for (const url of ['http://localhost:8787/hook', 'https://10.0.0.5/hook', 'http://till.example/hook']) {
      const { db, network, s } = await refusedCase(url);
      expect(network, url).toBe(0);
      expect(s.failed, url).toBe(1);
      const refuse = db.calls.filter((c) => c.fn === 'connector_delivery_refuse');
      expect(refuse.map((c) => c.args), url).toEqual([{ _delivery_id: 'd1', _error: TARGET_REFUSED }]);
      // Not the retrying result call: a refusal is never retried.
      expect(db.calls.filter((c) => c.fn === 'connector_delivery_result'), url).toEqual([]);
    }
  });

  it('the secret is not even read for a refused address', async () => {
    const db = fakeDb({ deliveries: [delivery({ url: 'https://127.0.0.1/hook' })] });
    let reads = 0;
    await runDispatch({ rpc: db.rpc, fetch: (async () => new Response(null)) as unknown as typeof globalThis.fetch,
      now: () => new Date(), readSecret: async () => { reads++; return SECRET; } });
    expect(reads).toBe(0);
  });

  it('with allowLocalTargets (CONNECTOR_ALLOW_LOCAL=1) the same address is sent and recorded as a normal result', async () => {
    const db = fakeDb({ deliveries: [delivery({ url: 'http://localhost:8787/hook' })] });
    let network = 0;
    const fetch = (async () => { network++; return new Response(null, { status: 204 }); }) as unknown as typeof globalThis.fetch;
    const s = await runDispatch({ rpc: db.rpc, fetch, now: () => new Date(), readSecret: async () => SECRET, allowLocalTargets: true });
    expect(network).toBe(1);
    expect(s.delivered).toBe(1);
    expect(db.calls.filter((c) => c.fn === 'connector_delivery_refuse')).toEqual([]);
    expect(db.calls.filter((c) => c.fn === 'connector_delivery_result')).toHaveLength(1);
  });
});
