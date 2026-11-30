/** @vitest-environment node */
/**
 * Workstream F, agent side: the OFS and Tring adapters against mocked devices,
 * the agent's journal and runner (a fiscal call whose outcome is unknown is
 * never repeated), the client's frame handling, and the cloud hub session.
 *
 * No real network anywhere: every device is a mocked fetch, every socket a
 * fake. Anything secret-looking is generated here, none is written down.
 */
import { appendFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAdapter } from '../../agent/src/adapters';
import { AgentClient, type SocketEvent, type SocketLike, type Timers } from '../../agent/src/client';
import { Journal } from '../../agent/src/journal';
import { createRunner } from '../../agent/src/runner';
import { createTringAdapter, parseKasaOdgovor, tringRequestNo } from '../functions/_shared/fiscal/ba-fbih-tring';
import { createOfsAdapter, OFS_LOOKUP_EMPTY } from '../functions/_shared/fiscal/ba-srp-ofs';
import { sufRequestId } from '../functions/_shared/fiscal/suf-invoice';
import {
  type AdapterDeps, type AdapterSettings, type FiscalAdapter, FiscalConfigError, type FiscalReceiptRequest, type FiscalResult,
} from '../functions/_shared/fiscal/types';
import { createHubSession, DEFAULT_POLL_MS, REPUSH_AFTER_MS } from '../functions/connector-agent/hub';
import {
  AGENT_PROTOCOL_VERSION, CLOSE_PROTOCOL, CLOSE_UNAUTHORIZED, type EventEnvelope, type FiscalJob, type HubFrame, HELLO_TIMEOUT_MS,
} from '../functions/connector-agent/protocol';

// ---------------------------------------------------------------- fixtures

/** A made-up secret, generated per run. */
const generated = (): string => `k${crypto.randomUUID().replace(/-/g, '')}`;
const API_KEY = generated();
const AGENT_TOKEN = `t${crypto.randomUUID().replace(/-/g, '')}${crypto.randomUUID().replace(/-/g, '')}`;

const DOC = '5b0c1d2e-0000-4000-8000-000000000001';
const VENUE = '5b0c1d2e-0000-4000-8000-0000000000aa';

function request(over: Partial<FiscalReceiptRequest> = {}): FiscalReceiptRequest {
  return {
    idempotency_key: 'payment-0001:receipt',
    venue_id: VENUE,
    payment_id: '5b0c1d2e-0000-4000-8000-0000000000bb',
    kind: 'receipt',
    currency: 'BAM',
    issued_at: '2026-12-01T10:00:00Z',
    cashier_label: 'Konobar 1',
    lines: [{ name: 'Kafa', quantity: 2, unit_price_minor: 250, tax_rate_bp: 1700, discount_minor: 0 }],
    payments: [{ method: 'cash', amount_minor: 500 }],
    ...over,
  };
}

function job(over: Partial<FiscalJob> = {}): FiscalJob {
  return {
    document_id: DOC,
    connector_id: '5b0c1d2e-0000-4000-8000-0000000000cc',
    adapter: 'ba-srp-ofs',
    mode: 'issue',
    jurisdiction: 'ba-srp',
    config: { environment: 'test', default_gtin: '12345678' },
    flag_enabled: true,
    legal_opinion_ref: null,
    request: request(),
    ...over,
  };
}

interface Call { url: string; method: string; headers: Record<string, string>; body?: string }

/** A fetch that records what it is asked and answers from `handler`. */
function mockFetch(handler: (call: Call, init?: RequestInit) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === 'string' ? init.body : undefined,
    };
    calls.push(call);
    return handler(call, init);
  }) as typeof fetch;
  return { fetch: fn, calls };
}

const hangUntilAborted = (init?: RequestInit) => new Promise<Response>((_, reject) => {
  init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' })));
});

const refused = () => Promise.reject(new TypeError('fetch failed: connect ECONNREFUSED 127.0.0.1:3566'));

const depsOf = (f: typeof fetch, timeoutMs = 2_000): AdapterDeps => ({ fetch: f, now: () => new Date('2026-12-01T10:00:00Z'), timeoutMs });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// ------------------------------------------------------------------- OFS

const OFS_STATUS = {
  gsc: ['0210'],
  currentTaxRates: { taxCategories: [{ taxRates: [{ rate: 17, label: 'A' }, { rate: 0, label: 'B' }] }] },
};
const OFS_INVOICE = {
  invoiceNumber: 'AB12CD34-AB12CD34-17',
  invoiceCounter: '17/17ПП',
  totalAmount: 5,
  sdcDateTime: '2026-12-01T10:00:01+01:00',
  verificationUrl: 'https://sandbox.example/v/AB12',
  verificationQRCode: 'QR-PAYLOAD',
};

const ofsSettings = (config: Record<string, unknown> = {}, over: Partial<AdapterSettings> = {}): AdapterSettings => ({
  adapter: 'ba-srp-ofs',
  jurisdiction: 'ba-srp',
  config: { environment: 'test', default_gtin: '12345678', ...config },
  legal_opinion_ref: null,
  flag_enabled: true,
  ...over,
});

/** A device that serves status and attention, and lets a test script the invoice routes. */
function ofsDevice(invoices: (call: Call, init?: RequestInit) => Response | Promise<Response>) {
  return mockFetch((call, init) => {
    if (call.url.endsWith('/api/status')) return json(OFS_STATUS);
    if (call.url.endsWith('/api/attention')) return new Response('', { status: 200 });
    return invoices(call, init);
  });
}

describe('ba-srp-ofs adapter', () => {
  it('issues: reads the labels, sends invoiceRequest with RequestId and the bearer key, answers issued', async () => {
    const dev = ofsDevice(() => json(OFS_INVOICE));
    const adapter = createOfsAdapter(ofsSettings(), depsOf(dev.fetch), { api_key: API_KEY });
    expect(adapter).toMatchObject({ id: 'ba-srp-ofs', jurisdictions: ['ba-srp'], runsIn: 'agent' });

    const res = await adapter.issue(request());

    expect(res).toMatchObject({ status: 'issued', receipt_number: OFS_INVOICE.invoiceNumber, verification_url: OFS_INVOICE.verificationUrl, qr: 'QR-PAYLOAD' });
    expect(dev.calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET http://127.0.0.1:3566/api/status',
      'POST http://127.0.0.1:3566/api/invoices',
    ]);
    const post = dev.calls[1];
    expect(post.headers.Authorization).toBe(`Bearer ${API_KEY}`);
    expect(post.headers['Content-Type']).toBe('application/json; charset=UTF-8');
    expect(post.headers.RequestId).toBe(await sufRequestId('payment-0001:receipt'));
    expect(post.headers.RequestId).toMatch(/^[0-9a-f]{32}$/);
    const body = JSON.parse(post.body as string);
    expect(body.print).toBe(true);
    expect(body.invoiceRequest).toMatchObject({
      invoiceType: 'Normal',
      transactionType: 'Sale',
      payment: [{ paymentType: 'Cash', amount: 5 }],
      items: [{ name: 'Kafa', gtin: '12345678', quantity: 2, unitPrice: 2.5, labels: ['A'], totalAmount: 5 }],
    });
  });

  it('uses configured tax labels instead of asking the device, and print can be switched off', async () => {
    const dev = ofsDevice(() => json(OFS_INVOICE));
    const adapter = createOfsAdapter(ofsSettings({ tax_labels: { '1700': 'E' }, print: false }), depsOf(dev.fetch), { api_key: API_KEY });
    await adapter.issue(request());
    expect(dev.calls).toHaveLength(1);
    const body = JSON.parse(dev.calls[0].body as string);
    expect(body.print).toBe(false);
    expect(body.invoiceRequest.items[0].labels).toEqual(['E']);
  });

  it('a refund carries the original number and time', async () => {
    const dev = ofsDevice(() => json(OFS_INVOICE));
    const adapter = createOfsAdapter(ofsSettings(), depsOf(dev.fetch), { api_key: API_KEY });
    await adapter.issue(request({ kind: 'refund', refund_of_receipt: 'ORIG-1', refund_of_issued_at: '2026-11-30T12:00:00Z' }));
    const sent = JSON.parse(dev.calls[1].body as string).invoiceRequest;
    expect(sent).toMatchObject({ transactionType: 'Refund', referentDocumentNumber: 'ORIG-1', referentDocumentDT: '2026-11-30T12:00:00Z' });
  });

  it('a 4xx answer is failed and not retryable: nothing was issued', async () => {
    const dev = ofsDevice(() => new Response('Invalid tax label', { status: 400 }));
    const res = await createOfsAdapter(ofsSettings(), depsOf(dev.fetch), { api_key: API_KEY }).issue(request());
    expect(res).toMatchObject({ status: 'failed', retryable: false });
    expect((res as { error: string }).error).toContain('400');
  });

  it('a timeout after sending is unknown, never failed', async () => {
    const dev = ofsDevice((_c, init) => hangUntilAborted(init));
    const res = await createOfsAdapter(ofsSettings(), depsOf(dev.fetch, 20), { api_key: API_KEY }).issue(request());
    expect(res.status).toBe('unknown');
    expect(dev.calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });

  it('5xx and an unreadable 200 are unknown too', async () => {
    const five = ofsDevice(() => new Response('device busy', { status: 503 }));
    expect((await createOfsAdapter(ofsSettings(), depsOf(five.fetch), { api_key: API_KEY }).issue(request())).status).toBe('unknown');
    const junk = ofsDevice(() => new Response('<html>', { status: 200 }));
    expect((await createOfsAdapter(ofsSettings(), depsOf(junk.fetch), { api_key: API_KEY }).issue(request())).status).toBe('unknown');
  });

  it('a refused connection is failed and retryable: the request never left', async () => {
    const dev = ofsDevice(() => refused());
    expect(await createOfsAdapter(ofsSettings(), depsOf(dev.fetch), { api_key: API_KEY }).issue(request()))
      .toMatchObject({ status: 'failed', retryable: true });
  });

  it('a tax rate the device has no label for is failed, and nothing is sent', async () => {
    const dev = ofsDevice(() => json(OFS_INVOICE));
    const odd = request({ lines: [{ name: 'Rakija', quantity: 1, unit_price_minor: 500, tax_rate_bp: 2500, discount_minor: 0 }], payments: [{ method: 'cash', amount_minor: 500 }] });
    const res = await createOfsAdapter(ofsSettings(), depsOf(dev.fetch), { api_key: API_KEY }).issue(odd);
    expect(res).toMatchObject({ status: 'failed', retryable: false });
    expect((res as { error: string }).error).toContain('No tax label');
    expect(dev.calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('status: an invoice body resolves to issued, by the same RequestId', async () => {
    const dev = ofsDevice(() => json(OFS_INVOICE));
    const res = await createOfsAdapter(ofsSettings(), depsOf(dev.fetch), { api_key: API_KEY }).status('payment-0001:receipt');
    expect(res).toMatchObject({ status: 'issued', receipt_number: OFS_INVOICE.invoiceNumber });
    expect(dev.calls[0].url).toBe(`http://127.0.0.1:3566/api/invoices/request/${await sufRequestId('payment-0001:receipt')}`);
  });

  it('status: an empty body or a 404 stays unknown and explains the 100-request memory; it is never failed', async () => {
    for (const answer of [() => new Response('', { status: 200 }), () => new Response('', { status: 404 })]) {
      const dev = ofsDevice(answer);
      const res = await createOfsAdapter(ofsSettings(), depsOf(dev.fetch), { api_key: API_KEY }).status('payment-0001:receipt');
      expect(res).toEqual({ status: 'unknown', error: OFS_LOOKUP_EMPTY });
    }
    expect(OFS_LOOKUP_EMPTY).toContain('last 100 requests');
    expect(OFS_LOOKUP_EMPTY).toContain('device journal');
  });

  it('status: an unreachable device is unknown, not failed', async () => {
    const dev = ofsDevice(() => refused());
    expect((await createOfsAdapter(ofsSettings(), depsOf(dev.fetch), { api_key: API_KEY }).status('k')).status).toBe('unknown');
  });

  it('health: ok when attention answers and status shows no fault; 1300 and 1500 are not ok', async () => {
    const ok = ofsDevice(() => json({}));
    expect(await createOfsAdapter(ofsSettings(), depsOf(ok.fetch), { api_key: API_KEY }).health()).toMatchObject({ ok: true });

    for (const [gsc, detail] of [[['0210', '1300'], 'security element missing'], [['1500'], 'PIN required']] as const) {
      const fetcher = mockFetch((call) => (call.url.endsWith('/api/status') ? json({ gsc }) : new Response('', { status: 200 })));
      expect(await createOfsAdapter(ofsSettings(), depsOf(fetcher.fetch), { api_key: API_KEY }).health()).toEqual({ ok: false, detail });
    }

    const down = mockFetch(() => refused());
    expect((await createOfsAdapter(ofsSettings(), depsOf(down.fetch), { api_key: API_KEY }).health()).ok).toBe(false);
  });

  it('refuses a non-local address, a production environment, another jurisdiction and a missing key', () => {
    const f = mockFetch(() => json({})).fetch;
    expect(() => createOfsAdapter(ofsSettings({ base_url: 'https://ofs.example.test:3566' }), depsOf(f), { api_key: API_KEY })).toThrow(FiscalConfigError);
    expect(() => createOfsAdapter(ofsSettings({ base_url: 'http://192.168.1.20:3566' }), depsOf(f), { api_key: API_KEY })).toThrow(/local/);
    expect(() => createOfsAdapter(ofsSettings({ environment: 'production' }), depsOf(f), { api_key: API_KEY })).toThrow(/test environment/);
    expect(() => createOfsAdapter(ofsSettings({ environment: undefined }), depsOf(f), { api_key: API_KEY })).toThrow(FiscalConfigError);
    expect(() => createOfsAdapter(ofsSettings({}, { jurisdiction: 'ba-fbih' }), depsOf(f), { api_key: API_KEY })).toThrow(FiscalConfigError);
    expect(() => createOfsAdapter(ofsSettings(), depsOf(f), {})).toThrow(/API key/);
    expect(() => createOfsAdapter(ofsSettings(), depsOf(f), { api_key: API_KEY })).not.toThrow();
    // A custom local address (another port, localhost) is allowed.
    expect(() => createOfsAdapter(ofsSettings({ base_url: 'http://localhost:4000/' }), depsOf(f), { api_key: API_KEY })).not.toThrow();
  });

  it('never puts the API key into an error text', async () => {
    const dev = ofsDevice(() => new Response('nope', { status: 401 }));
    const res = await createOfsAdapter(ofsSettings(), depsOf(dev.fetch), { api_key: API_KEY }).issue(request());
    expect(JSON.stringify(res)).not.toContain(API_KEY);
  });
});

// ----------------------------------------------------------------- Tring

const NS = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema"';
/** KasaOdgovor as the manual shows it. */
const kasa = (kind: 'OK' | 'Greska', answers: [string, string, string?][] = []) =>
  `<?xml version="1.0" encoding="utf-8"?><KasaOdgovor ${NS}><Odgovori>${answers.map(([n, v, t = 'xsd:string']) =>
    `<Odgovor><Naziv>${n}</Naziv><Vrijednost xsi:type="${t}">${v}</Vrijednost></Odgovor>`).join('')}</Odgovori><VrstaOdgovora>${kind}</VrstaOdgovora><BrojZahtjeva>0</BrojZahtjeva></KasaOdgovor>`;
/** The manual's answer to Inicijalizacija (7.1): an unnamed answer with 200. */
const INIT_OK = `<?xml version="1.0" encoding="utf-8"?><KasaOdgovor ${NS}><Odgovori><Odgovor><Naziv /><Vrijednost xsi:type="xsd:int">200</Vrijednost></Odgovor></Odgovori><VrstaOdgovora>OK</VrstaOdgovora></KasaOdgovor>`;
const receiptOk = (n: string) => kasa('OK', [
  ['OK', ''], ['BrojFiskalnogRacuna', n, 'xsd:long'], ['DatumFiskalnogRacuna', '9.1.11'], ['VrijemeFiskalnogRacuna', '13:20'], ['IznosFiskalnogRacuna', '0', 'xsd:int'],
]);
const xml = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/xml' } });

const tringSettings = (over: Partial<AdapterSettings> = {}, config: Record<string, unknown> = {}): AdapterSettings => ({
  adapter: 'ba-fbih-tring',
  jurisdiction: 'ba-fbih',
  config: { emulator: true, ...config },
  legal_opinion_ref: 'PU-OPINION-2026-0001',
  flag_enabled: true,
  ...over,
});

/** Tring.Fiscal.Server in emulator mode: answers Inicijalizacija and the receipt commands from `receipts`. */
function emulator(receipts: (call: Call, init?: RequestInit) => Response | Promise<Response>) {
  return mockFetch((call, init) => {
    if (call.url.endsWith('/inicijalizacija')) return xml(INIT_OK);
    if (call.url.endsWith('/test')) return xml('<Tring />');
    return receipts(call, init);
  });
}

describe('ba-fbih-tring adapter: locked until every condition holds', () => {
  const f = mockFetch(() => xml(INIT_OK)).fetch;
  const build = (settings: AdapterSettings) => () => createTringAdapter(settings, depsOf(f));

  it('builds when everything holds', () => {
    expect(createTringAdapter(tringSettings(), depsOf(f))).toMatchObject({ id: 'ba-fbih-tring', jurisdictions: ['ba-fbih'], runsIn: 'agent' });
  });

  it('refuses without legal_opinion_ref', () => {
    for (const ref of [undefined, null, '', '   ']) {
      expect(build(tringSettings({ legal_opinion_ref: ref as string | null | undefined }))).toThrow(FiscalConfigError);
    }
    expect(build(tringSettings({ legal_opinion_ref: null }))).toThrow(/opinion/);
  });

  it('refuses with the flag off', () => {
    expect(build(tringSettings({ flag_enabled: false }))).toThrow(/flag/);
  });

  it('refuses without emulator = true', () => {
    expect(build(tringSettings({}, { emulator: false }))).toThrow(/Emulator/);
    expect(build(tringSettings({}, { emulator: 'true' }))).toThrow(FiscalConfigError);
    expect(build({ ...tringSettings(), config: {} })).toThrow(FiscalConfigError);
  });

  it('refuses outside ba-fbih', () => {
    for (const jurisdiction of ['ba-srp', 'ba-brcko', 'hr', 'rs', 'none'] as const) {
      expect(build(tringSettings({ jurisdiction }))).toThrow(FiscalConfigError);
    }
  });

  it('refuses a non-local address', () => {
    expect(build(tringSettings({}, { base_url: 'http://fiscal.example.test:8085' }))).toThrow(/local/);
    expect(build(tringSettings({}, { base_url: 'http://10.0.0.5:8085' }))).toThrow(FiscalConfigError);
  });
});

describe('ba-fbih-tring adapter against a mocked emulator', () => {
  it('logs in once, sends StampatiFiskalniRacun as the manual shows it, and returns the parsed receipt number', async () => {
    const em = emulator(() => xml(receiptOk('35')));
    const adapter = createTringAdapter(tringSettings(), depsOf(em.fetch));

    const res = await adapter.issue(request());

    expect(res).toMatchObject({ status: 'issued', receipt_number: '35' });
    expect((res as { payload: unknown }).payload).toMatchObject({ number: '35', date: '9.1.11', time: '13:20', request_no: tringRequestNo('payment-0001:receipt') });
    expect(em.calls.map((c) => c.url)).toEqual(['http://localhost:8085/inicijalizacija', 'http://localhost:8085/stampatifiskalniracun']);
    for (const c of em.calls) {
      expect(c.method).toBe('POST');
      expect(c.headers['Content-Type']).toBe('text/xml');
    }
    const init = em.calls[0].body as string;
    expect(init).toContain('<Operator');
    expect(init).toContain('<BrojOperatora>0</BrojOperatora><Lozinka>0</Lozinka>');
    const body = em.calls[1].body as string;
    expect(body.startsWith('<?xml version="1.0" encoding="utf-8"?><RacunZahtjev')).toBe(true);
    expect(body).toContain('<VrstaZahtjeva>0</VrstaZahtjeva>');
    expect(body).toContain('<StavkeRacuna><RacunStavka><artikal>');
    expect(body).toContain('<Naziv>Kafa</Naziv>');
    expect(body).toContain('<Cijena>2.50</Cijena><Stopa>E</Stopa>');
    expect(body).toContain('<Kolicina>2</Kolicina><Rabat>0</Rabat>');
    expect(body).toContain('<VrstePlacanja><VrstaPlacanja><Oznaka>Gotovina</Oznaka><Iznos>5.00</Iznos></VrstaPlacanja></VrstePlacanja>');
    expect(body).toContain('<BrojRacuna>0</BrojRacuna>');
    expect(body).not.toContain('<Kupac>');

    // The second receipt does not log in again.
    await adapter.issue(request({ idempotency_key: 'payment-0002:receipt' }));
    expect(em.calls.map((c) => c.url.split('/').pop())).toEqual(['inicijalizacija', 'stampatifiskalniracun', 'stampatifiskalniracun']);
  });

  it('takes the operator password from the secrets argument, not from config', async () => {
    const em = emulator(() => xml(receiptOk('1')));
    const pw = generated();
    await createTringAdapter(tringSettings({}, { operator: 2 }), depsOf(em.fetch), { operator_password: pw }).issue(request());
    expect(em.calls[0].body).toContain(`<BrojOperatora>2</BrojOperatora><Lozinka>${pw}</Lozinka>`);
  });

  it('maps payments, tax groups, a buyer and a percentage discount', async () => {
    const em = emulator(() => xml(receiptOk('40')));
    const adapter = createTringAdapter(tringSettings({}, { tax_groups: { '1700': 'E', '0': 'K', '500': 'M' } }), depsOf(em.fetch));
    await adapter.issue(request({
      buyer_tax_id: '1234567890123',
      lines: [
        { name: 'Cevapi', quantity: 1.5, unit_price_minor: 1000, tax_rate_bp: 1700, discount_minor: 150 },
        { name: 'Knjiga', quantity: 1, unit_price_minor: 1000, tax_rate_bp: 0, discount_minor: 0 },
      ],
      payments: [{ method: 'pos_terminal', amount_minor: 1500 }, { method: 'cash', amount_minor: 850 }],
    }));
    const body = em.calls[1].body as string;
    expect(body).toContain('<Kupac><IDbroj>1234567890123</IDbroj></Kupac>');
    expect(body).toContain('<Kolicina>1.5</Kolicina><Rabat>10.00</Rabat>'); // 150 off 1500 is exactly 10 %
    expect(body).toContain('<Stopa>K</Stopa>');
    expect(body).toContain('<Oznaka>Kartica</Oznaka><Iznos>15.00</Iznos>');
    expect(body).toContain('<Oznaka>Gotovina</Oznaka><Iznos>8.50</Iznos>');
  });

  it('escapes names for XML and cuts them to the device length', async () => {
    const em = emulator(() => xml(receiptOk('41')));
    await createTringAdapter(tringSettings(), depsOf(em.fetch)).issue(request({
      lines: [{ name: 'Čaj <&> "limun" i jos mnogo dugacak naziv artikla', quantity: 1, unit_price_minor: 300, tax_rate_bp: 1700, discount_minor: 0 }],
      payments: [{ method: 'cash', amount_minor: 300 }],
    }));
    const body = em.calls[1].body as string;
    expect(body).toContain('<Naziv>Čaj &lt;&amp;&gt; &quot;limun&quot; i jos mnogo duga</Naziv>'); // the first 32 characters
    expect(body).not.toContain('<&>');
  });

  it('a refund is StampatiReklamiraniRacun with the original number and no payments', async () => {
    const em = emulator(() => xml(receiptOk('5')));
    const res = await createTringAdapter(tringSettings(), depsOf(em.fetch)).issue(request({ kind: 'refund', refund_of_receipt: '35' }));
    expect(res).toMatchObject({ status: 'issued', receipt_number: '5' });
    expect(em.calls[1].url).toBe('http://localhost:8085/stampatireklamiraniracun');
    const body = em.calls[1].body as string;
    expect(body).toContain('<VrstaZahtjeva>2</VrstaZahtjeva>');
    expect(body).toContain('<VrstePlacanja />');
    expect(body).toContain('<BrojRacuna>35</BrojRacuna>');
  });

  it('refuses what cannot be sent faithfully, before anything is sent', async () => {
    const em = emulator(() => xml(receiptOk('1')));
    const adapter = createTringAdapter(tringSettings(), depsOf(em.fetch));
    const line = { name: 'Kafa', quantity: 1, unit_price_minor: 333, tax_rate_bp: 1700, discount_minor: 0 };
    const cases: [string, FiscalReceiptRequest][] = [
      ['unknown rate', request({ lines: [{ ...line, tax_rate_bp: 777 }], payments: [{ method: 'cash', amount_minor: 333 }] })],
      ['refund without original', request({ kind: 'refund', lines: [line], payments: [{ method: 'cash', amount_minor: 333 }] })],
      ['payments differ from lines', request({ lines: [line], payments: [{ method: 'cash', amount_minor: 300 }] })],
      ['voucher has no Tring type', request({ lines: [line], payments: [{ method: 'voucher', amount_minor: 333 }] })],
      // 0.01 off 10000.00 is 0.0001 %, below Tring's 0.01 % step: the device would print the full price.
      ['discount not exact as a percent', request({ lines: [{ ...line, unit_price_minor: 1_000_000, discount_minor: 1 }], payments: [{ method: 'cash', amount_minor: 999_999 }] })],
      ['no lines', request({ lines: [], payments: [] })],
    ];
    for (const [label, req] of cases) {
      const res = await adapter.issue(req);
      expect(res, label).toMatchObject({ status: 'failed', retryable: false });
    }
    expect(em.calls).toHaveLength(0);
  });

  it('error answers: no paper is failed not retryable, a down printer link is failed retryable', async () => {
    for (const [code, name, retryable] of [[616, 'Nema papira !', false], [503, 'Nema_papira', false], [527, 'Problem_sa_terminalom_nema_odgovora', false],
      [529, 'Elektronski_zurnal_je_pun', false], [514, 'Prekoracenje_u_dnevnom_totalu', false], [412, 'Napravi_dnevni_izvjestaj', false],
      [400, 'Veza_sa_printerom_u_prekidu', true]] as const) {
      const em = emulator(() => xml(kasa('Greska', [[name, String(code), 'xsd:int']])));
      const res = await createTringAdapter(tringSettings(), depsOf(em.fetch)).issue(request());
      expect(res, String(code)).toMatchObject({ status: 'failed', retryable });
      expect((res as { error: string }).error).toContain(String(code));
    }
  });

  it('an error the device cannot explain is unknown, and so is OK without a receipt number', async () => {
    for (const answer of [kasa('Greska', [['Nepoznata_Greska', '507', 'xsd:int']]), kasa('Greska'), kasa('OK', [['OK', '']])]) {
      const em = emulator(() => xml(answer));
      expect((await createTringAdapter(tringSettings(), depsOf(em.fetch)).issue(request())).status).toBe('unknown');
    }
  });

  it('operator not logged in (401) logs in again and sends once more', async () => {
    let attempts = 0;
    const em = emulator(() => xml(++attempts === 1 ? kasa('Greska', [['Operator_nije_logiran', '401', 'xsd:int']]) : receiptOk('50')));
    const res = await createTringAdapter(tringSettings(), depsOf(em.fetch)).issue(request());
    expect(res).toMatchObject({ status: 'issued', receipt_number: '50' });
    expect(em.calls.map((c) => c.url.split('/').pop())).toEqual(['inicijalizacija', 'stampatifiskalniracun', 'inicijalizacija', 'stampatifiskalniracun']);
  });

  it('a timeout after the receipt was sent is unknown; a refused connection is failed and retryable', async () => {
    const slow = emulator((_c, init) => hangUntilAborted(init));
    expect((await createTringAdapter(tringSettings(), depsOf(slow.fetch, 20)).issue(request())).status).toBe('unknown');

    const down = mockFetch(() => refused());
    expect(await createTringAdapter(tringSettings(), depsOf(down.fetch)).issue(request())).toMatchObject({ status: 'failed', retryable: true });
  });

  it('a 5xx from the server is unknown', async () => {
    const em = emulator(() => new Response('boom', { status: 500 }));
    expect((await createTringAdapter(tringSettings(), depsOf(em.fetch)).issue(request())).status).toBe('unknown');
  });

  it('status() has no lookup: it is unknown and points staff to the device journal', async () => {
    const em = emulator(() => xml(receiptOk('1')));
    const res = await createTringAdapter(tringSettings(), depsOf(em.fetch)).status('payment-0001:receipt');
    expect(res.status).toBe('unknown');
    expect((res as { error: string }).error).toContain('device journal');
    expect(em.calls).toHaveLength(0);
  });

  it('health: GET /test', async () => {
    const em = emulator(() => xml(receiptOk('1')));
    expect(await createTringAdapter(tringSettings(), depsOf(em.fetch)).health()).toMatchObject({ ok: true });
    expect(em.calls[0]).toMatchObject({ method: 'GET', url: 'http://localhost:8085/test' });

    const down = mockFetch(() => refused());
    expect((await createTringAdapter(tringSettings(), depsOf(down.fetch)).health()).ok).toBe(false);
  });

  it('reads the manual\'s own answers', () => {
    expect(parseKasaOdgovor(INIT_OK)).toMatchObject({ kind: 'OK', answers: [{ name: '', value: '200' }] });
    const err = parseKasaOdgovor(kasa('Greska', [['Nedefiniran_Artikal', '510', 'xsd:int'], ['Kolicina_cijena_0_Displej_u_kvaru_Placanje_0', '512', 'xsd:int']]));
    expect(err).toMatchObject({ kind: 'Greska', answers: [{ name: 'Nedefiniran_Artikal', value: '510' }, { value: '512' }] });
    expect(parseKasaOdgovor('<html>nope</html>')).toBeNull();
  });
});

describe('the agent builds the adapter a job names', () => {
  const deps = depsOf(mockFetch(() => json({})).fetch);
  it('builds OFS with the key from the agent, and Tring under its guards', () => {
    expect(buildAdapter(job(), deps, { ofs_api_key: API_KEY }).id).toBe('ba-srp-ofs');
    expect(() => buildAdapter(job(), deps, {})).toThrow(/API key/);
    const tring = job({ adapter: 'ba-fbih-tring', jurisdiction: 'ba-fbih', config: { emulator: true }, legal_opinion_ref: 'PU-OPINION-2026-0001' });
    expect(buildAdapter(tring, deps, {}).id).toBe('ba-fbih-tring');
    expect(() => buildAdapter({ ...tring, legal_opinion_ref: null }, deps, {})).toThrow(FiscalConfigError);
  });

  it('refuses hr-cis on the agent with its own message, and cloud adapters', () => {
    expect(() => buildAdapter(job({ adapter: 'hr-cis', jurisdiction: 'hr' }), deps, {})).toThrow('hr-cis on the agent arrives in phase 2');
    expect(() => buildAdapter(job({ adapter: 'manual', jurisdiction: 'none' }), deps, {})).toThrow(FiscalConfigError);
  });
});

// -------------------------------------------------------- journal and runner

const ISSUED: FiscalResult = { status: 'issued', receipt_number: 'R-1', payload: {} };

function fakeAdapter(over: { issue?: (r: FiscalReceiptRequest) => Promise<FiscalResult>; status?: (k: string) => Promise<FiscalResult> } = {}) {
  const calls = { issue: 0, status: 0, statusKeys: [] as string[] };
  const adapter: FiscalAdapter = {
    id: 'ba-srp-ofs',
    jurisdictions: ['ba-srp'],
    runsIn: 'agent',
    issue: async (r) => { calls.issue += 1; return over.issue ? over.issue(r) : ISSUED; },
    status: async (k) => { calls.status += 1; calls.statusKeys.push(k); return over.status ? over.status(k) : { status: 'unknown', error: 'not found' }; },
    health: async () => ({ ok: true }),
  };
  return { adapter, calls };
}

describe('journal and runner: an unknown fiscal outcome is never issued twice', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'tirumi-agent-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('a job started but never finished becomes status() on restart; issue() ran exactly once in total', async () => {
    // First run: issue() starts and never returns (the process dies here).
    const first = fakeAdapter({ issue: () => new Promise<FiscalResult>(() => undefined) });
    const journalA = await Journal.open(dir);
    const runnerA = createRunner({ journal: journalA, adapterFor: () => first.adapter });
    void runnerA.runJob(job());
    await vi.waitFor(() => expect(first.calls.issue).toBe(1));
    expect(journalA.state(DOC)).toMatchObject({ started: true });
    expect(journalA.state(DOC)?.result).toBeUndefined();

    // Restart: a new process opens the same directory.
    const journalB = await Journal.open(dir);
    const unresolved = journalB.unresolved();
    expect(unresolved).toHaveLength(1);
    expect(unresolved[0]).toMatchObject({ document_id: DOC, mode: 'status' });

    const second = fakeAdapter({ status: async () => ({ status: 'issued', receipt_number: 'R-9', payload: {} }) });
    const runnerB = createRunner({ journal: journalB, adapterFor: () => second.adapter });
    const frames = await runnerB.recoverUnresolved();

    expect(frames).toEqual([{ type: 'fiscal_result', document_id: DOC, mode: 'status', result: { status: 'issued', receipt_number: 'R-9', payload: {} } }]);
    expect(second.calls).toMatchObject({ issue: 0, status: 1, statusKeys: ['payment-0001:receipt'] });
    expect(first.calls.issue + second.calls.issue).toBe(1);
    expect(journalB.unresolved()).toHaveLength(0);

    // The hub sends the same issue job again: answered from the journal, the device is not asked.
    const again = await runnerB.runJob(job());
    expect(again).toMatchObject({ mode: 'issue', result: { status: 'issued', receipt_number: 'R-9' } });
    expect(second.calls).toMatchObject({ issue: 0, status: 1 });
  });

  it('writes `started` to disk before issue() is called', async () => {
    let seenOnDisk = '';
    const { adapter } = fakeAdapter({
      issue: async () => {
        seenOnDisk = await readFile(join(dir, 'fiscal.jsonl'), 'utf8');
        return ISSUED;
      },
    });
    const runner = createRunner({ journal: await Journal.open(dir), adapterFor: () => adapter });
    await runner.runJob(job());
    expect(seenOnDisk).toContain('"t":"started"');
    expect(seenOnDisk).not.toContain('"t":"result"');
  });

  it('an issue job repeated for a started document runs status, not issue', async () => {
    const { adapter, calls } = fakeAdapter({
      issue: async () => ({ status: 'unknown', error: 'timeout after sending' }),
      status: async () => ({ status: 'issued', receipt_number: 'R-2', payload: {} }),
    });
    const runner = createRunner({ journal: await Journal.open(dir), adapterFor: () => adapter });

    const first = await runner.runJob(job());
    expect(first).toMatchObject({ mode: 'issue', result: { status: 'unknown' } });

    const repeat = await runner.runJob(job());
    expect(repeat).toMatchObject({ mode: 'status', result: { status: 'issued', receipt_number: 'R-2' } });
    expect(calls.issue).toBe(1);
    expect(calls.status).toBe(1);
  });

  it('a final result is answered from the journal without asking the device; a failed one stays failed', async () => {
    const failedResult: FiscalResult = { status: 'failed', retryable: true, error: 'no paper' };
    const { adapter, calls } = fakeAdapter({ issue: async () => failedResult });
    const runner = createRunner({ journal: await Journal.open(dir), adapterFor: () => adapter });
    await runner.runJob(job());
    const repeat = await runner.runJob(job());
    expect(repeat).toMatchObject({ mode: 'issue', result: failedResult });
    expect(await runner.runJob(job({ mode: 'status' }))).toMatchObject({ mode: 'status', result: failedResult });
    expect(calls).toMatchObject({ issue: 1, status: 0 });
  });

  it('a status job for a document this agent never saw just asks the device', async () => {
    const { adapter, calls } = fakeAdapter({ status: async () => ({ status: 'unknown', error: 'not found' }) });
    const runner = createRunner({ journal: await Journal.open(dir), adapterFor: () => adapter });
    expect(await runner.runJob(job({ mode: 'status' }))).toMatchObject({ mode: 'status', result: { status: 'unknown' } });
    expect(calls).toMatchObject({ issue: 0, status: 1 });
  });

  it('an issue() that throws is unknown, and is not asked again on restart', async () => {
    const { adapter } = fakeAdapter({ issue: async () => { throw new Error('socket hang up'); } });
    const journal = await Journal.open(dir);
    const frame = await createRunner({ journal, adapterFor: () => adapter }).runJob(job());
    expect(frame.result.status).toBe('unknown');
    expect((await Journal.open(dir)).unresolved()).toHaveLength(0);
  });

  it('a refused configuration is failed (issue) or unknown (status), leaves no document state, and is still queued to be sent', async () => {
    const journal = await Journal.open(dir);
    const runner = createRunner({ journal, adapterFor: () => { throw new FiscalConfigError('locked'); } });
    expect(await runner.runJob(job())).toMatchObject({ mode: 'issue', result: { status: 'failed', retryable: false } });
    expect(await runner.runJob(job({ mode: 'status' }))).toMatchObject({ mode: 'status', result: { status: 'unknown' } });
    expect(journal.state(DOC)).toBeUndefined();
    expect(journal.pending().map((p) => (p.frame as { result: FiscalResult }).result.status)).toEqual(['failed', 'unknown']);

    // Once the configuration is corrected the same document can still be issued.
    const { adapter, calls } = fakeAdapter();
    await createRunner({ journal, adapterFor: () => adapter }).runJob(job());
    expect(calls.issue).toBe(1);
  });

  it('a started document whose status check is refused stays unresolved for the next start', async () => {
    const first = fakeAdapter({ issue: () => new Promise<FiscalResult>(() => undefined) });
    const journal = await Journal.open(dir);
    void createRunner({ journal, adapterFor: () => first.adapter }).runJob(job());
    await vi.waitFor(() => expect(first.calls.issue).toBe(1));

    const reopened = await Journal.open(dir);
    const refusing = createRunner({ journal: reopened, adapterFor: () => { throw new FiscalConfigError('locked'); } });
    expect((await refusing.recoverUnresolved())[0]).toMatchObject({ mode: 'status', result: { status: 'unknown' } });
    expect(reopened.unresolved()).toHaveLength(1);
  });

  it('results wait in the journal until the socket has taken them, across a restart', async () => {
    const { adapter } = fakeAdapter();
    const journal = await Journal.open(dir);
    const frame = await createRunner({ journal, adapterFor: () => adapter }).runJob(job());
    expect(journal.pending()).toHaveLength(1);
    expect(journal.pending()[0].frame).toEqual(frame);
    expect(journal.depth()).toBe(1);

    const reopened = await Journal.open(dir);
    expect(reopened.pending()).toHaveLength(1);
    await reopened.markSent(reopened.pending()[0].id);
    expect(reopened.pending()).toHaveLength(0);
    expect((await Journal.open(dir)).pending()).toHaveLength(0);
  });

  it('jobs run one after the other', async () => {
    const order: string[] = [];
    const { adapter } = fakeAdapter({
      issue: async (r) => {
        order.push(`start ${r.idempotency_key}`);
        await new Promise((resolve) => setTimeout(resolve, 15));
        order.push(`end ${r.idempotency_key}`);
        return ISSUED;
      },
    });
    const runner = createRunner({ journal: await Journal.open(dir), adapterFor: () => adapter });
    await Promise.all([
      runner.runJob(job({ request: request({ idempotency_key: 'a' }) })),
      runner.runJob(job({ document_id: '5b0c1d2e-0000-4000-8000-000000000002', request: request({ idempotency_key: 'b' }) })),
    ]);
    expect(order).toEqual(['start a', 'end a', 'start b', 'end b']);
  });

  it('skips a torn last line (a power cut mid-write) and keeps appending cleanly', async () => {
    const { adapter } = fakeAdapter();
    const journal = await Journal.open(dir);
    await createRunner({ journal, adapterFor: () => adapter }).runJob(job());
    await appendFile(join(dir, 'fiscal.jsonl'), '{"t":"started","document_id":"torn');

    const reopened = await Journal.open(dir);
    expect(reopened.skippedLines).toBe(1);
    expect(reopened.state(DOC)).toMatchObject({ started: true });
    await createRunner({ journal: reopened, adapterFor: () => adapter }).runJob(job({ document_id: '5b0c1d2e-0000-4000-8000-000000000003' }));

    const again = await Journal.open(dir);
    expect(again.state('5b0c1d2e-0000-4000-8000-000000000003')?.result).toMatchObject({ status: 'issued' });
  });

  it('keeps deliveries and reports a repeat as already kept', async () => {
    const envelope: EventEnvelope = {
      event_id: 'e1', type: 'order.created', version: 1, venue_id: VENUE, occurred_at: '2026-12-01T10:00:00Z',
      idempotency_key: null, aggregate: { type: 'order', id: 'o1' }, payload: {},
    };
    const journal = await Journal.open(dir);
    expect(await journal.recordDelivery('d1', envelope)).toBe(true);
    expect(await journal.recordDelivery('d1', envelope)).toBe(false);
    expect(await (await Journal.open(dir)).recordDelivery('d1', envelope)).toBe(false);
  });
});

// ------------------------------------------------------------------ client

class FakeSocket implements SocketLike {
  readyState = 0;
  sent: string[] = [];
  private listeners: Record<string, ((e: SocketEvent) => void)[]> = {};
  addEventListener(type: string, l: (e: SocketEvent) => void) { (this.listeners[type] ??= []).push(l); }
  send(data: string) { this.sent.push(data); }
  close(code?: number) { this.readyState = 3; this.emit('close', { code }); }
  emit(type: string, e: SocketEvent = {}) { for (const l of this.listeners[type] ?? []) l(e); }
  open() { this.readyState = 1; this.emit('open'); }
  receive(frame: object) { this.emit('message', { data: JSON.stringify(frame) }); }
  frames() { return this.sent.map((s) => JSON.parse(s) as Record<string, unknown>); }
}

function fakeTimers() {
  const scheduled: { id: number; fn: () => void; ms: number }[] = [];
  let next = 1;
  const timers: Timers = {
    setTimeout: (fn, ms) => { const id = next++; scheduled.push({ id, fn, ms }); return id; },
    clearTimeout: (h) => { const i = scheduled.findIndex((s) => s.id === h); if (i >= 0) scheduled.splice(i, 1); },
  };
  return { timers, scheduled };
}

describe('agent client', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'tirumi-agent-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  async function setup(adapter: FiscalAdapter = fakeAdapter().adapter) {
    const journal = await Journal.open(dir);
    const runner = createRunner({ journal, adapterFor: () => adapter });
    const sockets: FakeSocket[] = [];
    const t = fakeTimers();
    const client = new AgentClient({
      hubUrl: 'wss://hub.example.test/functions/v1/connector-agent',
      token: AGENT_TOKEN, agentVersion: '9.9.9', journal, runner,
      timers: t.timers, random: () => 0.5, heartbeatMs: 30_000, backoffBaseMs: 1_000, backoffMaxMs: 8_000,
      connect: () => { const s = new FakeSocket(); sockets.push(s); return s; },
    });
    return { journal, client, sockets, t };
  }

  const welcome = { type: 'welcome', connector_id: 'c1', venue_id: VENUE, server_time: '2026-12-01T10:00:00Z', protocol: AGENT_PROTOCOL_VERSION };

  it('sends hello first, with the token in the frame and nowhere else', async () => {
    const { client, sockets } = await setup();
    client.start();
    expect(sockets).toHaveLength(1);
    sockets[0].open();
    expect(sockets[0].frames()).toEqual([{ type: 'hello', token: AGENT_TOKEN, agent_version: '9.9.9', protocol: AGENT_PROTOCOL_VERSION }]);
    client.stop();
  });

  it('on welcome flushes the queued frames and starts the heartbeat with queue_depth', async () => {
    const { client, sockets, journal, t } = await setup();
    await journal.enqueue({ type: 'ack', delivery_ids: ['d-old'] });
    client.start();
    sockets[0].open();
    sockets[0].receive(welcome);
    await vi.waitFor(() => expect(journal.pending()).toHaveLength(0));
    expect(sockets[0].frames()[1]).toEqual({ type: 'ack', delivery_ids: ['d-old'] });

    const beat = t.scheduled.find((s) => s.ms === 30_000);
    expect(beat).toBeDefined();
    beat?.fn();
    expect(sockets[0].frames().at(-1)).toEqual({ type: 'heartbeat', queue_depth: 0 });
    client.stop();
  });

  it('journals a delivery before it acknowledges it', async () => {
    const { client, sockets, journal } = await setup();
    client.start();
    sockets[0].open();
    sockets[0].receive(welcome);
    sockets[0].receive({
      type: 'deliveries',
      items: [{ delivery_id: 'd1', envelope: { event_id: 'e1', type: 'order.created', version: 1, venue_id: VENUE, occurred_at: '2026-12-01T10:00:00Z', idempotency_key: null, aggregate: { type: 'order', id: 'o1' }, payload: {} } }],
    });
    await vi.waitFor(() => expect(sockets[0].frames().some((f) => f.type === 'ack')).toBe(true));
    expect(await readFile(join(dir, 'inbox.jsonl'), 'utf8')).toContain('"delivery_id":"d1"');
    expect(sockets[0].frames().find((f) => f.type === 'ack')).toEqual({ type: 'ack', delivery_ids: ['d1'] });
    await vi.waitFor(() => expect(journal.pending()).toHaveLength(0));
    client.stop();
  });

  it('runs a fiscal job and reports its result; a repeat of the job does not call issue() again', async () => {
    const { adapter, calls } = fakeAdapter();
    const { client, sockets, journal } = await setup(adapter);
    client.start();
    sockets[0].open();
    sockets[0].receive(welcome);
    sockets[0].receive({ type: 'fiscal_jobs', jobs: [job()] });
    await vi.waitFor(() => expect(sockets[0].frames().filter((f) => f.type === 'fiscal_result')).toHaveLength(1));
    expect(sockets[0].frames().find((f) => f.type === 'fiscal_result')).toEqual({ type: 'fiscal_result', document_id: DOC, mode: 'issue', result: ISSUED });
    await vi.waitFor(() => expect(journal.pending()).toHaveLength(0));
    await new Promise((resolve) => setTimeout(resolve, 20)); // the job is no longer in flight

    sockets[0].receive({ type: 'fiscal_jobs', jobs: [job()] });
    await vi.waitFor(() => expect(sockets[0].frames().filter((f) => f.type === 'fiscal_result')).toHaveLength(2));
    expect(calls).toMatchObject({ issue: 1, status: 0 });
    client.stop();
  });

  it('reconnects with a growing backoff and resets it after a welcome', async () => {
    const { client, sockets, t } = await setup();
    client.start();
    sockets[0].close(1006);
    expect(t.scheduled.map((s) => s.ms)).toEqual([1_000]); // random 0.5 means no jitter
    t.scheduled.shift()?.fn();
    expect(sockets).toHaveLength(2);
    sockets[1].close(1006);
    expect(t.scheduled.map((s) => s.ms)).toEqual([2_000]);
    t.scheduled.shift()?.fn();
    sockets[2].open();
    sockets[2].receive(welcome);
    await vi.waitFor(() => expect(client.isReady()).toBe(true));
    sockets[2].close(1006);
    expect(t.scheduled.filter((s) => s.ms !== 30_000).map((s) => s.ms)).toEqual([1_000]);
    client.stop();
  });

  it('an error with no close after it (Node reports a connection that never opened that way) still reconnects, once', async () => {
    const { client, sockets, t } = await setup();
    client.start();
    sockets[0].emit('error');
    sockets[0].emit('close', { code: 1006 });
    expect(t.scheduled.map((s) => s.ms)).toEqual([1_000]);
    t.scheduled.shift()?.fn();
    expect(sockets).toHaveLength(2);
    client.stop();
  });

  it('a refused token (4401) keeps trying at the slowest pace; stop() ends it', async () => {
    const { client, sockets, t } = await setup();
    client.start();
    sockets[0].close(CLOSE_UNAUTHORIZED);
    expect(t.scheduled.map((s) => s.ms)).toEqual([8_000]);
    client.stop();
    expect(t.scheduled).toHaveLength(0);
  });
});

// --------------------------------------------------------------------- hub

describe('hub session', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const helloFrame = (token = AGENT_TOKEN) => JSON.stringify({ type: 'hello', token, agent_version: '0.1.0', protocol: AGENT_PROTOCOL_VERSION });
  const ENVELOPE: EventEnvelope = {
    event_id: 'e1', type: 'order.created', version: 1, venue_id: VENUE, occurred_at: '2026-12-01T10:00:00Z',
    idempotency_key: null, aggregate: { type: 'order', id: 'o1' }, payload: {},
  };

  function hub(rpcImpl: (name: string, args: Record<string, unknown>) => unknown, pollMs = 1_000) {
    const sent: HubFrame[] = [];
    const closes: [number, string | undefined][] = [];
    const rpcCalls: { name: string; args: Record<string, unknown> }[] = [];
    let clock = Date.parse('2026-12-01T10:00:00Z');
    const session = createHubSession({
      rpc: async (name, args) => { rpcCalls.push({ name, args }); return rpcImpl(name, args); },
      now: () => new Date(clock),
      send: (f) => { sent.push(f); },
      close: (code, reason) => { closes.push([code, reason]); },
      pollMs,
    });
    return { session, sent, closes, rpcCalls, advanceClock: (ms: number) => { clock += ms; } };
  }

  const okRpc = (pull: () => unknown = () => ({ deliveries: [], fiscal_jobs: [] })) => (name: string) => {
    if (name === 'connector_agent_hello') return { connector_id: 'c1', venue_id: VENUE };
    if (name === 'connector_agent_pull') return pull();
    return { ok: true };
  };

  it('closes with 4401 when no hello arrives within the timeout', async () => {
    const h = hub(okRpc());
    h.session.start();
    await vi.advanceTimersByTimeAsync(HELLO_TIMEOUT_MS - 1);
    expect(h.closes).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.closes).toEqual([[CLOSE_UNAUTHORIZED, 'hello timeout']]);
    expect(h.session.state()).toBe('closed');
    expect(h.rpcCalls).toEqual([]);
  });

  it('closes with 4401 on a bad token, and says nothing about why', async () => {
    const h = hub(() => { throw new Error('token not found in connectors'); });
    h.session.start();
    await h.session.onMessage(helloFrame());
    expect(h.closes).toEqual([[CLOSE_UNAUTHORIZED, 'unauthorized']]);
    expect(h.sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(h.rpcCalls.map((c) => c.name)).toEqual(['connector_agent_hello']); // no polling after a refusal
  });

  it('closes with 4401 when the first frame is not a hello, or the hello is malformed', async () => {
    for (const first of [JSON.stringify({ type: 'heartbeat', queue_depth: 0 }), 'not json', JSON.stringify({ type: 'hello', token: 'short', agent_version: '1', protocol: 1 })]) {
      const h = hub(okRpc());
      h.session.start();
      await h.session.onMessage(first);
      expect(h.closes[0][0]).toBe(CLOSE_UNAUTHORIZED);
    }
  });

  it('closes with 4400 on a hello for another protocol version', async () => {
    const h = hub(okRpc());
    h.session.start();
    await h.session.onMessage(JSON.stringify({ type: 'hello', token: AGENT_TOKEN, agent_version: '0.1.0', protocol: AGENT_PROTOCOL_VERSION + 1 }));
    expect(h.sent[0]).toMatchObject({ type: 'error', code: 'unsupported_protocol' });
    expect(h.closes[0][0]).toBe(CLOSE_PROTOCOL);
    expect(h.rpcCalls).toEqual([]);
  });

  it('good flow: welcome, then deliveries and fiscal jobs are pushed, and the hello timer is gone', async () => {
    const jobFrame = job();
    const h = hub(okRpc(() => ({ deliveries: [{ delivery_id: 'd1', envelope: ENVELOPE }], fiscal_jobs: [jobFrame] })));
    h.session.start();
    await h.session.onMessage(helloFrame());
    expect(h.rpcCalls[0]).toEqual({ name: 'connector_agent_hello', args: { _token: AGENT_TOKEN } });
    expect(h.sent[0]).toEqual({
      type: 'welcome', connector_id: 'c1', venue_id: VENUE, server_time: '2026-12-01T10:00:00.000Z', protocol: AGENT_PROTOCOL_VERSION,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.rpcCalls[1]).toEqual({ name: 'connector_agent_pull', args: { _token: AGENT_TOKEN, _limit: 50 } });
    expect(h.sent[1]).toEqual({ type: 'deliveries', items: [{ delivery_id: 'd1', envelope: ENVELOPE }] });
    expect(h.sent[2]).toEqual({ type: 'fiscal_jobs', jobs: [jobFrame] });

    await vi.advanceTimersByTimeAsync(HELLO_TIMEOUT_MS * 2);
    expect(h.closes).toEqual([]);
    expect(h.session.state()).toBe('ready');
  });

  it('polls every pollMs and does not push a pending item again until REPUSH_AFTER_MS has passed', async () => {
    const h = hub(okRpc(() => ({ deliveries: [{ delivery_id: 'd1', envelope: ENVELOPE }], fiscal_jobs: [] })), 1_000);
    h.session.start();
    await h.session.onMessage(helloFrame());
    await vi.advanceTimersByTimeAsync(3_000);
    expect(h.rpcCalls.filter((c) => c.name === 'connector_agent_pull').length).toBeGreaterThanOrEqual(3);
    expect(h.sent.filter((f) => f.type === 'deliveries')).toHaveLength(1);

    h.advanceClock(REPUSH_AFTER_MS);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(h.sent.filter((f) => f.type === 'deliveries')).toHaveLength(2);
    expect(DEFAULT_POLL_MS).toBe(3_000);
  });

  it('routes ack to connector_agent_ack with the token and the ids', async () => {
    const h = hub(okRpc());
    h.session.start();
    await h.session.onMessage(helloFrame());
    await h.session.onMessage(JSON.stringify({ type: 'ack', delivery_ids: ['d1', 'd2'] }));
    expect(h.rpcCalls.find((c) => c.name === 'connector_agent_ack')).toEqual({
      name: 'connector_agent_ack', args: { _token: AGENT_TOKEN, _delivery_ids: ['d1', 'd2'] },
    });
  });

  it('routes fiscal_result to connector_agent_fiscal_result with the right arguments', async () => {
    const h = hub(okRpc());
    h.session.start();
    await h.session.onMessage(helloFrame());
    const result: FiscalResult = { status: 'issued', receipt_number: 'R-77', payload: { total: 5 } };
    await h.session.onMessage(JSON.stringify({ type: 'fiscal_result', document_id: DOC, mode: 'status', result }));
    expect(h.rpcCalls.find((c) => c.name === 'connector_agent_fiscal_result')).toEqual({
      name: 'connector_agent_fiscal_result', args: { _token: AGENT_TOKEN, _document_id: DOC, _result: result, _mode: 'status' },
    });
    expect(h.sent.some((f) => f.type === 'error')).toBe(false);
  });

  it('a failing ack or result gets an error frame, the session stays open; a heartbeat needs no reply', async () => {
    const h = hub((name) => {
      if (name === 'connector_agent_hello') return { connector_id: 'c1', venue_id: VENUE };
      if (name === 'connector_agent_pull') return { deliveries: [], fiscal_jobs: [] };
      throw new Error('database is busy');
    });
    h.session.start();
    await h.session.onMessage(helloFrame());
    const before = h.sent.length;
    await h.session.onMessage(JSON.stringify({ type: 'heartbeat', queue_depth: 2 }));
    expect(h.sent).toHaveLength(before);
    await h.session.onMessage(JSON.stringify({ type: 'ack', delivery_ids: ['d1'] }));
    expect(h.sent.at(-1)).toMatchObject({ type: 'error', code: 'ack_failed' });
    expect(h.closes).toEqual([]);
  });

  it('a revoked token mid-session closes with 4401; a database hiccup while polling does not', async () => {
    let failure: unknown = new Error('connection reset');
    const h = hub((name) => {
      if (name === 'connector_agent_hello') return { connector_id: 'c1', venue_id: VENUE };
      throw failure;
    });
    h.session.start();
    await h.session.onMessage(helloFrame());
    await vi.advanceTimersByTimeAsync(3_000);
    expect(h.sent.filter((f) => f.type === 'error')).toHaveLength(1); // told once per streak
    expect(h.closes).toEqual([]);

    failure = Object.assign(new Error('invalid token'), { code: '28000' });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(h.closes[0][0]).toBe(CLOSE_UNAUTHORIZED);
  });

  it('answers a malformed frame with an error, and the third one closes with 4400', async () => {
    const h = hub(okRpc());
    h.session.start();
    await h.session.onMessage(helloFrame());
    const afterWelcome = h.sent.length;

    await h.session.onMessage('not json');
    await h.session.onMessage(JSON.stringify({ type: 'nope' }));
    expect(h.closes).toEqual([]);
    expect(h.sent.slice(afterWelcome).map((f) => f.type)).toEqual(['error', 'error']);

    await h.session.onMessage(JSON.stringify({ type: 'ack', delivery_ids: 'd1' }));
    expect(h.sent.slice(afterWelcome).map((f) => f.type)).toEqual(['error', 'error', 'error']);
    expect(h.closes).toEqual([[CLOSE_PROTOCOL, 'too many malformed frames']]);
    expect(h.session.state()).toBe('closed');

    // Nothing is handled after the close.
    await h.session.onMessage(JSON.stringify({ type: 'ack', delivery_ids: ['d1'] }));
    expect(h.rpcCalls.some((c) => c.name === 'connector_agent_ack')).toBe(false);
  });

  it('a second hello is a protocol violation, not a new login', async () => {
    const h = hub(okRpc());
    h.session.start();
    await h.session.onMessage(helloFrame());
    await h.session.onMessage(helloFrame());
    expect(h.rpcCalls.filter((c) => c.name === 'connector_agent_hello')).toHaveLength(1);
    expect(h.sent.at(-1)).toMatchObject({ type: 'error', code: 'bad_frame' });
  });
});
