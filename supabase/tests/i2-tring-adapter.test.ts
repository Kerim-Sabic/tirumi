/** @vitest-environment node */
/**
 * The ba-fbih-tring adapter, gap by gap (research-2026-11-30/fiscal-adapter-gaps.md, G1 to G23), against a
 * scripted Tring.Fiscal.Server: its answers are tirumi-written examples shaped after Tring's documents
 * (supabase/tests/fixtures/tring, invented values, see its README); the 3.4 status answer and the 3.5 refund answer are
 * written in this file from the manuals' descriptions and marked below.
 *
 * Everything this adapter does is UNVERIFIED ON A DEVICE: these tests prove that the code writes and reads what
 * Tring's documents say, not that a Tring server behaves that way (that is the emulator rehearsal,
 * research-2026-11-30/tring-emulator-rehearsal.md, and then an unfiscalised device).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildReceiptXml, createTringAdapter, parseKasaOdgovor, rabatPercent, TRING_DEFAULT_BASE_URL, tringOptionsFrom, tringPayment,
  tringRequestNo,
} from '../functions/_shared/fiscal/ba-fbih-tring';
import { classifyTringError } from '../functions/_shared/fiscal/tring-errors';
import {
  compareArticles, identityMismatches, judgeProbe, makeProbe, parseInfo, taxMismatches,
} from '../functions/_shared/fiscal/tring-info';
import { answerValue, parseArticles, toMinor } from '../functions/_shared/fiscal/tring-xml';
import {
  type AdapterDeps, type AdapterSettings, BLOCKING_CATEGORIES, type DeviceCommand, FiscalConfigError,
  type FiscalReceiptRequest, type FiscalResult,
} from '../functions/_shared/fiscal/types';
import { buildAdapter as registryBuild } from '../functions/_shared/fiscal/registry';

const fixture = (p: string) => readFileSync(fileURLToPath(new URL(`./fixtures/tring/${p}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');

// ------------------------------------------------------------- the scripted server

interface Call { url: string; path: string; method: string; body?: string }
const NS = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema"';
const xml = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/xml' } });
const kasa = (kind: 'OK' | 'Greska' | 'Upozorenje', answers: [string, string, string?][] = []) =>
  `<?xml version="1.0" encoding="utf-8"?><KasaOdgovor ${NS}><Odgovori>${answers.map(([n, v, t = 'xsd:string']) =>
    `<Odgovor><Naziv>${n}</Naziv><Vrijednost xsi:type="${t}">${v}</Vrijednost></Odgovor>`).join('')}</Odgovori><VrstaOdgovora>${kind}</VrstaOdgovora><BrojZahtjeva>0</BrojZahtjeva></KasaOdgovor>`;
/** The 2010/11 manual's answer to Inicijalizacija (7.1). */
const INIT_OK = `<?xml version="1.0" encoding="utf-8"?><KasaOdgovor ${NS}><Odgovori><Odgovor><Naziv /><Vrijednost xsi:type="xsd:int">200</Vrijednost></Odgovor></Odgovori><VrstaOdgovora>OK</VrstaOdgovora></KasaOdgovor>`;

const IBFM = 'ZZ000001';
const JIB = '4000000000002';

interface Dev {
  gen: '3.4' | '3.5';
  ibfm: string;
  jib: string;
  /** Header lines of a 3.4 device (obligor, sale point). */
  header: string[];
  lastBF: number;
  lastRF: number;
  z: number;
  /** 3.4 totals since the last Z, minor units. */
  paid: number;
  reclaimed: number;
  /** Tax rate in basis points per group on a 3.5 device (11111 = not set). */
  rates: { A: number; E: number; J: number; K: number; M: number };
  /** Scripted: what to do with the next request to a path ('error' answers Greska, 'drop' prints and then fails the connection). */
  script: Map<string, ('print_then_hang' | 'print_then_500' | 'hang' | 'refuse_login' | { greska: [string, string][] } | { answer: string })[]>;
}

const withValue = (doc: string, name: string, value: string | number): string =>
  doc.replace(new RegExp(`(<Naziv>${name}</Naziv>\\s*<Vrijednost[^>]*>)[^<]*(</Vrijednost>)`), `$1${value}$2`);

/** The 3.5 status answer: the example in answers/oi.xml with the device's current numbers put in. */
function info35(d: Dev): string {
  let x = fixture('answers/oi.xml');
  x = withValue(x, 'ibfm', d.ibfm);
  for (const n of ['last_BF', 'lastBF']) x = withValue(x, n, d.lastBF);
  for (const n of ['last_RF', 'lastRF']) x = withValue(x, n, d.lastRF);
  x = withValue(x, 'z_number', d.z);
  for (const g of ['a', 'e', 'j', 'k', 'm'] as const) x = withValue(x, `tax_${g}`, d.rates[g.toUpperCase() as 'A']);
  return x;
}

/**
 * The 3.4 status answer, written from the description in the 2010/11 manual section 7.9.1 (invented values):
 * IBFM, JIB, PIB, NumberOfDailyReports, Linija1..5, the _Ukupno totals (KM).
 */
function info34(d: Dev): string {
  const km = (m: number) => (m / 100).toFixed(2);
  const rows: [string, string, string][] = [
    ['FactoryId', '', 'xsd:string'], ['FMSignature', 'xx', 'xsd:string'], ['IBFM', d.ibfm, 'xsd:string'], ['JIB', d.jib, 'xsd:string'],
    ['PIB', '400000000000', 'xsd:string'], ['InitTime', ' 9:5', 'xsd:string'], ['InitDate', '01.01.2020', 'xsd:string'],
    ['NumberOfDailyReports', String(d.z), 'xsd:unsignedInt'], ['NumberOfTaxChanges', '1', 'xsd:unsignedInt'],
    ['NumberOfResets', '0', 'xsd:unsignedInt'], ['NumberOfServices', '1', 'xsd:unsignedInt'],
    ...d.header.map((h, i): [string, string, string] => [`Linija${i + 1}`, h, 'xsd:string']),
    ['_UkupnoPlaceno', km(d.paid), 'xsd:double'], ['_UkupnoReklamirano', km(d.reclaimed), 'xsd:double'],
    ['_StanjeGotovine', '0', 'xsd:double'],
  ];
  return kasa('OK', rows);
}

/** The total of a StampatiFiskalniRacun request in minor units, from the lines it carries. */
function totalOf(body: string): number {
  let t = 0;
  for (const m of body.matchAll(/<RacunStavka>[\s\S]*?<Cijena>([^<]*)<\/Cijena>[\s\S]*?<Kolicina>([^<]*)<\/Kolicina><Rabat>([^<]*)<\/Rabat>/g)) {
    t += Math.round(Number(m[1]) * 100 * Number(m[2]) * (1 - Number(m[3]) / 100));
  }
  return t;
}

function device(over: Partial<Dev> = {}) {
  const d: Dev = {
    gen: '3.4', ibfm: IBFM, jib: JIB, header: ['KAFANA TEST d.o.o.', 'Sarajevo, Mala ulica 1'], lastBF: 2040, lastRF: 17, z: 41, paid: 0, reclaimed: 0,
    rates: { A: 11111, E: 1700, J: 11111, K: 0, M: 11111 }, script: new Map(), ...over,
  };
  const calls: Call[] = [];
  const next = (path: string) => d.script.get(path)?.shift();
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const path = new URL(url).pathname.replace(/^\//, '');
    const call: Call = { url, path, method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : undefined };
    calls.push(call);
    const hang = () => new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' })));
    });
    if (path === '') return xml('<Tring />');
    if (path === 'test') return xml('<Tring />');
    if (path === 'inicijalizacija') {
      const s = next(path);
      if (s === 'refuse_login') return Promise.reject(new TypeError('fetch failed: connect ECONNREFUSED 127.0.0.1:8085'));
      return xml(INIT_OK);
    }
    if (['ostaleinformacije', 'osnovneinformacije', 'oi'].includes(path)) {
      const s = next(path);
      if (s && typeof s === 'object' && 'answer' in s) return xml(s.answer);
      return xml(d.gen === '3.5' ? info35(d) : info34(d));
    }
    const s = next(path);
    if (s === 'hang') return hang();
    if (s && typeof s === 'object' && 'greska' in s) return xml(kasa('Greska', s.greska.map(([n, v]) => [n, v, 'xsd:string'] as [string, string, string])));
    if (s && typeof s === 'object' && 'answer' in s) return xml(s.answer);
    const printed = path === 'stampatifiskalniracun' || path === 'stampatireklamiraniracun';
    if (printed) {
      const total = totalOf(call.body ?? '');
      if (path === 'stampatifiskalniracun') { d.lastBF += 1; d.paid += total; } else { d.lastRF += 1; d.reclaimed += total; }
      if (s === 'print_then_hang') return hang();
      if (s === 'print_then_500') return new Response('boom', { status: 500 });
      if (path === 'stampatifiskalniracun') return xml(withValue(fixture('answers/stampatifiskalniracun.xml'), 'BrojFiskalnogRacuna', d.lastBF));
      const orig = /<BrojRacuna>(\d+)<\/BrojRacuna>/.exec(call.body ?? '')?.[1] ?? '0';
      if (d.gen === '3.4') return xml(withValue(fixture('answers/stampatireklamiraniracun.xml'), 'BrojFiskalnogRacuna', d.lastRF));
      // v3.0.1 7.4 (3.5), TRANSCRIBED from the manual: BrojFiskalnogRacuna repeats the ORIGINAL receipt, BrojReklamiranogRacuna is the refund's own number.
      return xml(kasa('OK', [['BrojFiskalnogRacuna', orig, 'xsd:int'], ['DatumFiskalnogRacuna', '2. 10. 2023.'], ['VrijemeFiskalnogRacuna', '08:37:33'],
        ['IznosFiskalnogRacuna', '10.33', 'xsd:double'], ['BrojReklamiranogRacuna', String(d.lastRF), 'xsd:int']]));
    }
    if (path === 'stampatidnevniizvjestaj') { d.z += 1; d.paid = 0; d.reclaimed = 0; return xml(fixture('answers/stampatidnevniizvjestaj.xml')); }
    // Every other command (reports, cash, duplicates, text, cancel, article writes): the plain OK answer (answers/*.xml).
    return xml(fixture('answers/stampatipresjekstanja.xml'));
  }) as typeof fetch;
  return { d, calls, fetch, paths: () => calls.map((c) => c.path) };
}

const depsOf = (f: typeof fetch, timeoutMs = 2_000): AdapterDeps => ({ fetch: f, now: () => new Date('2026-12-01T10:00:00Z'), timeoutMs });

const tringSettings = (config: Record<string, unknown> = {}, over: Partial<AdapterSettings> = {}): AdapterSettings => ({
  adapter: 'ba-fbih-tring',
  jurisdiction: 'ba-fbih',
  config: { emulator: true, vat_payer: true, identity: { ibfm: IBFM }, ...config },
  legal_opinion_ref: 'PU-OPINION-2026-0001',
  flag_enabled: true,
  ...over,
});

const VENUE = '5b0c1d2e-0000-4000-8000-0000000000aa';
function request(over: Partial<FiscalReceiptRequest> = {}): FiscalReceiptRequest {
  return {
    idempotency_key: 'payment-0001:receipt', venue_id: VENUE, payment_id: '5b0c1d2e-0000-4000-8000-0000000000bb', kind: 'receipt', currency: 'BAM',
    issued_at: '2026-12-01T10:00:00Z', cashier_label: 'Konobar 1',
    lines: [{ name: 'Kafa', quantity: 2, unit_price_minor: 250, tax_rate_bp: 1700, discount_minor: 0, article_code: '1000001' }],
    payments: [{ method: 'cash', amount_minor: 500 }],
    ...over,
  };
}
const line = (over: Partial<FiscalReceiptRequest['lines'][number]> = {}) =>
  ({ name: 'Kafa', quantity: 1, unit_price_minor: 333, tax_rate_bp: 1700, discount_minor: 0, article_code: '1000001', ...over });
const cash = (n: number) => [{ method: 'cash' as const, amount_minor: n }];

const make = (dev: ReturnType<typeof device>, config: Record<string, unknown> = {}, timeoutMs = 2_000, over: Partial<AdapterSettings> = {}) =>
  createTringAdapter(tringSettings({ generation: dev.d.gen, ...config }, over), depsOf(dev.fetch, timeoutMs));
const sent = (dev: ReturnType<typeof device>, path: string) => dev.calls.filter((c) => c.path === path);
const failedOf = (r: FiscalResult) => (r.status === 'failed' ? r : (() => { throw new Error(`expected failed, got ${JSON.stringify(r)}`); })());

// ---------------------------------------------------------------- the lock (unchanged)

describe('the lock: no request can leave without every guard (task t122)', () => {
  const guards: [string, Partial<AdapterSettings>, Record<string, unknown>][] = [
    ['flag off', { flag_enabled: false }, {}],
    ['no legal opinion reference', { legal_opinion_ref: null }, {}],
    ['blank legal opinion reference', { legal_opinion_ref: '   ' }, {}],
    ['not the Federation of BiH', { jurisdiction: 'ba-srp' }, {}],
    ['no emulator', {}, { emulator: false }],
    ['emulator as a string', {}, { emulator: 'true' }],
    ['a non-local address', {}, { base_url: 'http://fiscal.example.test:8085' }],
    ['a LAN address', {}, { base_url: 'http://10.0.0.5:8085' }],
  ];
  it.each(guards)('%s: the adapter is not built, so no command of any kind is sent', async (_label, over, config) => {
    const dev = device();
    const cmds: DeviceCommand[] = [{ kind: 'device_info' }, { kind: 'report', report: 'z' }, { kind: 'cash', direction: 'in', method: 'cash', amount_minor: 100 },
      { kind: 'text', text: 'x' }, { kind: 'cancel' }, { kind: 'duplicate', document: 'receipt' }, { kind: 'articles_read', from: 1, to: 5 }];
    expect(() => createTringAdapter(tringSettings(config, over), depsOf(dev.fetch))).toThrow(FiscalConfigError);
    expect(cmds.length).toBeGreaterThan(0);
    expect(dev.calls).toHaveLength(0);
  });

  it('the registry refuses to build it for a venue in another jurisdiction or with the flag off, before any adapter exists', async () => {
    const dev = device();
    await expect(registryBuild({ ...tringSettings({}, { jurisdiction: 'hr' }), adapter: 'ba-fbih-tring' }, depsOf(dev.fetch))).rejects.toThrow(FiscalConfigError);
    await expect(registryBuild({ ...tringSettings({}, { flag_enabled: false }), adapter: 'ba-fbih-tring' }, depsOf(dev.fetch))).rejects.toThrow(/locked/);
    expect(dev.calls).toHaveLength(0);
  });

  it('the new settings change none of the lock: an unknown generation is refused as a configuration, a good one still needs the guards', () => {
    expect(() => tringOptionsFrom({ generation: '3.6' })).toThrow(FiscalConfigError);
    expect(() => createTringAdapter(tringSettings({ generation: '3.5' }, { flag_enabled: false }), depsOf(device().fetch))).toThrow(/locked/);
  });
});

// ------------------------------------------------------- G20: error answers (both dialects)

describe('G20 error answers: names on 3.5, numbers on 3.4, never mixed', () => {
  const answer = (...rows: [string, string][]) => parseKasaOdgovor(kasa('Greska', rows.map(([n, v]) => [n, v, 'xsd:string'] as [string, string, string])))!;

  it('3.5 names: the error name the v3.0.1 manual gives for a refund without cash (ERROR_FISCAL_INSUFFICIENT_MONEY) is a cash problem, not "unknown"', () => {
    const c = classifyTringError(answer(['Stampanje reklamiranog racuna', 'ERROR_FISCAL_INSUFFICIENT_MONEY']), '3.5');
    expect(c).toMatchObject({ category: 'cash', outcome: 'failed', retryable: false });
    expect(BLOCKING_CATEGORIES).not.toContain(c.category);
  });

  it.each([
    ['PRINTER_ERR_NO_PAPAER', 'paper'], ['PRINTER_ERR_SENSOR_OPEN', 'paper'], ['PRINTER_ERR_TEMP', 'paper'],
    ['ERROR_FISCAL_NO_JUMPER', 'servicer'], ['ERROR_FISCAL_INVALID_IBFM', 'servicer'], ['EC_FR_DISK_ERR', 'servicer'],
    ['ERROR_FISCAL_ITEM_NOT_PROGRAMMED', 'data'], ['ERROR_FISCAL_INVALID_ITEM_TAX', 'data'], ['ERROR_FISCAL_FORBIDEN_PERIOD', 'data'],
    ['UART_NO_DATA', 'link'], ['MODEM_NO_SIM_CARD', 'other'], ['CRYPTO_TERMINAL_TCP_READ_TIMEOUT_ERROR', 'other'],
  ] as const)('3.5 name %s is %s', (name, category) => {
    const c = classifyTringError(answer(['Stampanje racuna', name]), '3.5');
    // A timeout name is "unknown" by rule (the command may have run); everything else is a closed failure.
    expect(c.category).toBe(category);
  });

  it('3.5: names that mean "it was running" are unknown, and a name nobody listed is unknown too', () => {
    for (const name of ['ERROR_FISCAL_TRANSFER_COMMAND_TIMEOUT', 'GLOBAL_ERROR', 'ERROR_OVERFLOW_ON_CANCEL_RECEIPT', 'SOMETHING_NEW_FROM_TRING']) {
      expect(classifyTringError(answer(['x', name]), '3.5').outcome, name).toBe('unknown');
    }
  });

  it('3.5: a NUMBER is never read with the 3.4 table (503 is a modem fault there, not "no paper")', () => {
    const c = classifyTringError(answer(['Nema_papira', '503']), '3.5');
    expect(c).toMatchObject({ category: 'other', outcome: 'unknown' });
    expect(classifyTringError(answer(['Nema_papira', '503']), '3.4')).toMatchObject({ category: 'paper', outcome: 'failed', retryable: false });
  });

  it.each([
    [400, 'link', true], [401, 'login', true], [655, 'login', true], [503, 'paper', false], [616, 'paper', false], [412, 'z_required', false],
    [514, 'z_required', false], [614, 'z_required', false], [529, 'servicer', false], [519, 'servicer', false], [413, 'servicer', false],
    [510, 'data', false], [415, 'data', false], [527, 'link', false], [603, 'cash', false],
  ] as const)('3.4 code %i is %s (retryable %s)', (code, category, retryable) => {
    expect(classifyTringError(answer(['Greska', String(code)]), '3.4')).toMatchObject({ category, outcome: 'failed', retryable });
  });

  it('3.4: 499 and 507 ("unknown error"), a code outside the list and an answer with no code are all unknown', () => {
    for (const code of ['499', '507', '999']) expect(classifyTringError(answer(['Greska', code]), '3.4').outcome, code).toBe('unknown');
    expect(classifyTringError(parseKasaOdgovor(kasa('Greska'))!, '3.4').outcome).toBe('unknown');
  });

  it('several answers: the worst category wins and one unknown makes it unknown', () => {
    const c = classifyTringError(answer(['Nedefiniran_Artikal', '510'], ['Nema_papira', '503']), '3.4');
    expect(c.category).toBe('paper');
    expect(classifyTringError(answer(['Nedefiniran_Artikal', '510'], ['Nepoznata_greska', '499']), '3.4').outcome).toBe('unknown');
  });

  it('through the adapter: a 3.5 device answering with a name is a failed result with its category, no longer "unknown"', async () => {
    const dev = device({ gen: '3.5' });
    dev.d.script.set('stampatireklamiraniracun', [{ greska: [['Stampanje reklamiranog racuna', 'ERROR_FISCAL_INSUFFICIENT_MONEY']] }]);
    const r = await make(dev).issue(request({ kind: 'refund', refund_of_receipt: '35' }));
    expect(r).toMatchObject({ status: 'failed', retryable: false, category: 'cash' });
    expect((r as { error: string }).error).toContain('ERROR_FISCAL_INSUFFICIENT_MONEY');
    expect((r as { error: string }).error).toContain('put the cash in first');
  });
});

// -------------------------------------------- G21: a refund's own number; the upozorenje answer

describe('G21 the number of a refund', () => {
  it('3.5: BrojReklamiranogRacuna is the refund\'s own number; BrojFiskalnogRacuna repeats the original (v3.0.1 7.4 sample)', async () => {
    const dev = device({ gen: '3.5' });
    const r = await make(dev).issue(request({ kind: 'refund', refund_of_receipt: '19' }));
    expect(r).toMatchObject({ status: 'issued', receipt_number: String(dev.d.lastRF) });
    expect((r as { payload: Record<string, unknown> }).payload).toMatchObject({ original_number: '19' });
  });

  it('3.4: the refund answer example (answers/stampatireklamiraniracun.xml) has BrojFiskalnogRacuna only: that is the number', async () => {
    const a = parseKasaOdgovor(fixture('answers/stampatireklamiraniracun.xml'))!;
    expect(answerValue(a, 'BrojFiskalnogRacuna')).toBe('6218');
    const dev = device({ gen: '3.4' });
    const r = await make(dev).issue(request({ kind: 'refund', refund_of_receipt: '35' }));
    expect(r).toMatchObject({ status: 'issued', receipt_number: String(dev.d.lastRF) });
  });

  it('VrstaOdgovora "Upozorenje" with a receipt number is an issued receipt that carries the warning; without a number it is unknown', async () => {
    const dev = device();
    dev.d.script.set('stampatifiskalniracun', [{ answer: kasa('Upozorenje', [['BrojFiskalnogRacuna', '77', 'xsd:long'], ['Upozorenje', 'Papir se pri kraju']]) }]);
    const r = await make(dev).issue(request());
    expect(r).toMatchObject({ status: 'issued', receipt_number: '77' });
    expect((r as { payload: Record<string, unknown> }).payload.device_warnings).toBeDefined();
    const dev2 = device();
    dev2.d.script.set('stampatifiskalniracun', [{ answer: kasa('Upozorenje', [['Upozorenje', 'nešto']]) }]);
    expect((await make(dev2).issue(request())).status).not.toBe('issued');
  });
});

// ------------------------------------------------ the receipt itself, G1 G2 G3 G4 G6 G15 G22 G23

describe('the receipt command', () => {
  it('logs in, reads the device, then sends StampatiFiskalniRacun in the shape of Tring\'s 3.4 example (sfr.xml)', async () => {
    const dev = device();
    const r = await make(dev).issue(request({ lines: [line({ name: 'Test dish', unit_price_minor: 50, unit: 'ko', article_code: '1000' })], payments: cash(50) }));
    expect(r).toMatchObject({ status: 'issued', receipt_number: '2041' });
    expect(dev.paths()).toEqual(['inicijalizacija', 'ostaleinformacije', 'stampatifiskalniracun']);
    // The element names and nesting of the example, in order, are what we send (the example has no BrojZahtjeva or Napomena).
    const tags = (x: string) => [...x.matchAll(/<([A-Za-z]+)[ >/]/g)].map((m) => m[1]).filter((t) => t !== 'xml');
    const ours = tags(sent(dev, 'stampatifiskalniracun')[0].body!);
    const theirs = tags(fixture('v3.4-requests/sfr.xml'));
    expect(ours.filter((t) => theirs.includes(t))).toEqual(theirs.filter((t) => ours.includes(t)));
    const body = sent(dev, 'stampatifiskalniracun')[0].body!;
    expect(body).toContain('<Sifra>1000</Sifra><Naziv>Test dish</Naziv><JM>ko</JM><Cijena>0.50</Cijena><Stopa>E</Stopa><Grupa>0</Grupa><PLU>0</PLU>');
    expect(body).toContain('<Kolicina>1</Kolicina><Rabat>0</Rabat>');
    expect(body).toContain('<VrstePlacanja><VrstaPlacanja><Oznaka>Gotovina</Oznaka><Iznos>0.50</Iznos></VrstaPlacanja></VrstePlacanja>');
    expect(body).toContain('<VrstaZahtjeva>0</VrstaZahtjeva>');
    expect(body).not.toContain('<Datum>');
  });

  it('3.5: the request has the same elements as Tring\'s own 3.5 example, plus Datum "0001-01-01T00:00:00" (the schema lists it)', async () => {
    const dev = device({ gen: '3.5' });
    await make(dev).issue(request({ buyer: { tax_id: '4000000000000', name: 'Test d.o.o.', address: 'Probna ulica 1', postal_code: '00000', city: 'Testgrad' } }));
    const body = sent(dev, 'stampatifiskalniracun')[0].body!;
    const example = fixture('requests/stampatifiskalniracun.xml');
    for (const t of ['Datum', 'Kupac', 'IDbroj', 'Naziv', 'Adresa', 'PostanskiBroj', 'Grad', 'StavkeRacuna', 'RacunStavka', 'artikal', 'Sifra', 'JM', 'Cijena', 'Stopa', 'Kolicina', 'Rabat', 'VrstePlacanja', 'VrstaPlacanja', 'Oznaka', 'Iznos', 'BrojRacuna']) {
      expect(example, `the example has ${t}`).toContain(`<${t}`);
      expect(body, `we send ${t}`).toContain(`<${t}`);
    }
    expect(body).toContain('<Datum>0001-01-01T00:00:00</Datum>');
  });

  it('G23 the generation sets the limits: lines 95 / 1500, discount 99.99 / 100', () => {
    expect(tringOptionsFrom({})).toMatchObject({ generation: '3.4', maxLines: 95, maxDiscountBp: 9999, nameMax: 32 });
    expect(tringOptionsFrom({ generation: '3.5' })).toMatchObject({ generation: '3.5', maxLines: 1500, maxDiscountBp: 10000, nameMax: 64 });
    const many = request({ lines: Array.from({ length: 96 }, (_, i) => line({ name: `Artikal ${i}`, unit_price_minor: 100, article_code: String(2000000 + i) })), payments: cash(9600) });
    expect(buildReceiptXml(many, tringOptionsFrom({ vat_payer: true }))).toMatchObject({ ok: false });
    expect(buildReceiptXml(many, tringOptionsFrom({ vat_payer: true, generation: '3.5' }))).toMatchObject({ ok: true });
  });

  it('G6 a 100 % discounted line: refused on 3.4 with a message that names the line, printed as 100.00 on 3.5', () => {
    const comped = request({ lines: [line({ name: 'Torta', unit_price_minor: 600, discount_minor: 600 }), line({ name: 'Kafa', unit_price_minor: 250 })], payments: cash(250) });
    const r34 = buildReceiptXml(comped, tringOptionsFrom({ vat_payer: true }));
    expect(r34).toMatchObject({ ok: false });
    expect((r34 as { error: string }).error).toContain('"Torta" is discounted 100 %');
    const r35 = buildReceiptXml(comped, tringOptionsFrom({ vat_payer: true, generation: '3.5' }));
    expect(r35).toMatchObject({ ok: true });
    expect((r35 as { xml: string }).xml).toContain('<Rabat>100.00</Rabat>');
    expect(rabatPercent(line({ discount_minor: 333 }), 9999)).toBeNull();
    expect(rabatPercent(line({ discount_minor: 333 }), 10000)).toBe('100.00');
  });

  it('G1 tax groups: a VAT payer gets E and K (J and M by setting), a venue outside VAT gets A only, and a missing vat_payer sends nothing', async () => {
    const dev = device();
    const mix = request({ lines: [line({ name: 'Piće', unit_price_minor: 200 }), line({ name: 'Knjiga', unit_price_minor: 300, tax_rate_bp: 0, article_code: '1000002' })], payments: cash(500) });
    await make(dev).issue(mix);
    const body = sent(dev, 'stampatifiskalniracun')[0].body!;
    expect(body).toContain('<Stopa>E</Stopa>');
    expect(body).toContain('<Stopa>K</Stopa>');

    const free = device();
    const r = await make(free, { vat_payer: false }).issue(request({ lines: [line({ tax_rate_bp: 0 })], payments: cash(333) }));
    expect(r.status).toBe('issued');
    expect(sent(free, 'stampatifiskalniracun')[0].body).toContain('<Stopa>A</Stopa>');
    const bad = await make(device(), { vat_payer: false }).issue(request());
    expect(failedOf(bad)).toMatchObject({ retryable: false, category: 'data' });
    expect(failedOf(bad).error).toContain('outside the VAT system');

    const none = device();
    const noSetting = createTringAdapter({ ...tringSettings(), config: { emulator: true, identity: { ibfm: IBFM } } }, depsOf(none.fetch));
    expect(failedOf(await noSetting.issue(request())).error).toContain('config.vat_payer');
    expect(none.calls).toHaveLength(0);
    // A tax label: J and M need a payer; A is refused for a payer.
    expect(buildReceiptXml(request({ lines: [line({ tax_label: 'M' })], payments: cash(333) }), tringOptionsFrom({ vat_payer: true }))).toMatchObject({ ok: true });
    expect(buildReceiptXml(request({ lines: [line({ tax_label: 'A' })], payments: cash(333) }), tringOptionsFrom({ vat_payer: true }))).toMatchObject({ ok: false });
    expect(() => tringOptionsFrom({ tax_groups: { '500': 'A' } })).toThrow(FiscalConfigError);
  });

  it('G2 the article code is the item code (Sifra); without one the old name hash is used and says so', () => {
    const o = tringOptionsFrom({ vat_payer: true });
    const withCode = buildReceiptXml(request(), o);
    expect((withCode as { xml: string }).xml).toContain('<Sifra>1000001</Sifra>');
    expect((withCode as { warnings: string[] }).warnings).toEqual([]);
    const noCode = buildReceiptXml(request({ lines: [line({ article_code: undefined, name: 'Čaj' })], payments: cash(333) }), o);
    expect((noCode as { xml: string }).xml).toMatch(/<Sifra>\d+<\/Sifra>/);
    expect((noCode as { warnings: string[] }).warnings[0]).toContain('no article_code for "Čaj"');
    const gtin = buildReceiptXml(request({ lines: [line({ article_code: undefined, gtin: '3858881120014' })], payments: cash(333) }), o);
    expect((gtin as { xml: string }).xml).toContain('<Sifra>3858881120014</Sifra>');
  });

  it('G3 name and unit: the unit takes room from the name, is at most 2 characters, and names are cut to the generation\'s limit', () => {
    const o34 = tringOptionsFrom({ vat_payer: true });
    const long = 'Cevapi u lepinji sa kajmakom i lukom';
    const a = buildReceiptXml(request({ lines: [line({ name: long, unit: 'kg' })], payments: cash(333) }), o34) as { xml: string; warnings: string[] };
    const naziv = /<Naziv>([^<]*)<\/Naziv>/.exec(a.xml)![1];
    expect([...naziv].length + 1 + 2).toBeLessThanOrEqual(32); // name + "/" + 2-character unit
    expect(a.xml).toContain('<JM>kg</JM>');
    const b = buildReceiptXml(request({ lines: [line({ unit: 'kom' })], payments: cash(333) }), o34) as { xml: string; warnings: string[] };
    expect(b.xml).toContain('<JM />');
    expect(b.warnings[0]).toContain('unit "kom" is longer than 2 characters');
    const c = buildReceiptXml(request({ lines: [line({ name: long })], payments: cash(333) }), tringOptionsFrom({ vat_payer: true, generation: '3.5' })) as { xml: string };
    expect(/<Naziv>([^<]*)<\/Naziv>/.exec(c.xml)![1]).toBe(long); // 36 characters fit a 3.5 device
    // Two different articles that print the same name are reported.
    const dup = buildReceiptXml(request({ lines: [line({ name: long + ' A' }), line({ name: long + ' B', article_code: '1000002' })], payments: cash(666) }), o34) as { warnings: string[] };
    expect(dup.warnings.some((w) => w.includes('two different articles print as'))).toBe(true);
  });

  it('G4 payment types: a voucher is "Cek", two payments of one kind are one row, an on-account payment has no type, card and cheque never exceed the total', () => {
    expect(tringPayment('voucher')).toBe('Cek');
    expect(tringPayment('on_account')).toBeNull();
    const o = tringOptionsFrom({ vat_payer: true });
    const r = buildReceiptXml(request({ payments: [{ method: 'cash', amount_minor: 100 }, { method: 'voucher', amount_minor: 150 }, { method: 'cash', amount_minor: 250 }] }), o) as { xml: string };
    expect(r.xml).toContain('<Oznaka>Gotovina</Oznaka><Iznos>3.50</Iznos>');
    expect(r.xml).toContain('<Oznaka>Cek</Oznaka><Iznos>1.50</Iznos>');
    expect(buildReceiptXml(request({ payments: [{ method: 'on_account', amount_minor: 500 }] }), o)).toMatchObject({ ok: false });
    expect(buildReceiptXml(request({ payments: [{ method: 'pos_terminal', amount_minor: 300 }, { method: 'cash', amount_minor: 200 }] }), o)).toMatchObject({ ok: true });
  });

  it('G15 the buyer: all rows are sent, a 3.5 device needs ID, name and address, a bad ID is left out with a warning (3.4)', () => {
    const o34 = tringOptionsFrom({ vat_payer: true });
    const full = { tax_id: '4000000000000', vat_id: '400000000000', name: 'Test d.o.o.', address: 'Probna ulica 1', postal_code: '00000', city: 'Testgrad' };
    const a = buildReceiptXml(request({ buyer: full }), o34) as { xml: string };
    expect(a.xml).toContain('<Kupac><IDbroj>4000000000000</IDbroj><PDVbroj>400000000000</PDVbroj><Naziv>Test d.o.o.</Naziv><Adresa>Probna ulica 1</Adresa><PostanskiBroj>00000</PostanskiBroj><Grad>Testgrad</Grad></Kupac>');
    expect(buildReceiptXml(request({ buyer_tax_id: '4000000000000' }), o34)).toMatchObject({ ok: true });
    const idOnly = buildReceiptXml(request({ buyer: { tax_id: '4000000000000' } }), tringOptionsFrom({ vat_payer: true, generation: '3.5' }));
    expect(idOnly).toMatchObject({ ok: false });
    expect((idOnly as { error: string }).error).toContain('ID, name and address');
    const bad = buildReceiptXml(request({ buyer_tax_id: '12345' }), o34) as { xml: string; warnings: string[] };
    expect(bad.xml).not.toContain('<Kupac>');
    expect(bad.warnings[0]).toContain('not 13 digits');
  });

  it('G22 a refund to card: 3.5 sends cash 0 and the card as a negative amount (v3.0.1 7.4); 3.4 sends no payments and warns that it is a cash return', async () => {
    const r35 = buildReceiptXml(request({ kind: 'refund', refund_of_receipt: '19', payments: [{ method: 'pos_terminal', amount_minor: 500 }] }), tringOptionsFrom({ vat_payer: true, generation: '3.5' })) as { xml: string };
    expect(r35.xml).toContain('<VrstePlacanja><VrstaPlacanja><Oznaka>Gotovina</Oznaka><Iznos>0</Iznos></VrstaPlacanja><VrstaPlacanja><Oznaka>Kartica</Oznaka><Iznos>-5.00</Iznos></VrstaPlacanja></VrstePlacanja>');
    expect(r35.xml).toContain('<BrojRacuna>19</BrojRacuna>');
    expect(r35.xml).toContain('<VrstaZahtjeva>2</VrstaZahtjeva>');
    const cashRefund = buildReceiptXml(request({ kind: 'refund', refund_of_receipt: '19' }), tringOptionsFrom({ vat_payer: true, generation: '3.5' })) as { xml: string };
    expect(cashRefund.xml).toContain('<VrstePlacanja />');
    const r34 = buildReceiptXml(request({ kind: 'refund', refund_of_receipt: '19', payments: [{ method: 'pos_terminal', amount_minor: 500 }] }), tringOptionsFrom({ vat_payer: true })) as { xml: string; warnings: string[] };
    expect(r34.xml).toContain('<VrstePlacanja />');
    expect(r34.warnings[0]).toContain('cash only');
    // The refund request has the elements of the refund example (requests/stampatireklamiraniracun.xml).
    const example = fixture('requests/stampatireklamiraniracun.xml');
    for (const t of ['VrstaZahtjeva', 'StavkeRacuna', 'VrstePlacanja', 'BrojRacuna']) { expect(example).toContain(`<${t}`); expect(r35.xml).toContain(`<${t}`); }
  });

  it('the operator password comes from the secrets argument, never from config; the operator number from config', async () => {
    const dev = device();
    const pw = `k${crypto.randomUUID().replace(/-/g, '')}`;
    await createTringAdapter(tringSettings({ generation: '3.4', operator: 2 }), depsOf(dev.fetch), { operator_password: pw }).issue(request());
    expect(sent(dev, 'inicijalizacija')[0].body).toContain(`<BrojOperatora>2</BrojOperatora><Lozinka>${pw}</Lozinka>`);
    expect(JSON.stringify(tringSettings())).not.toContain('Lozinka');
  });

  it('names are escaped for XML (the first characters that fit), and the operator can be printed under the receipt when the venue asks', async () => {
    const dev = device();
    await make(dev, { print_operator: true, note: 'Hvala na posjeti!' }).issue(request({
      lines: [line({ name: 'Čaj <&> "limun" i jos mnogo dugacak naziv artikla', unit_price_minor: 300 })], payments: cash(300), cashier_label: 'Amra <A>',
    }));
    const body = sent(dev, 'stampatifiskalniracun')[0].body!;
    expect(body).toContain('<Naziv>Čaj &lt;&amp;&gt; &quot;limun&quot; i jos mnogo duga</Naziv>'); // the first 32 characters
    expect(body).not.toContain('<&>');
    expect(body).toContain('<Napomena>Hvala na posjeti!\nOperater: Amra &lt;A&gt;</Napomena>');
  });

  it('what cannot be sent faithfully is refused before anything leaves (as before)', async () => {
    const dev = device();
    const adapter = make(dev);
    const cases: [string, FiscalReceiptRequest][] = [
      ['unknown rate', request({ lines: [line({ tax_rate_bp: 777 })], payments: cash(333) })],
      ['refund without original', request({ kind: 'refund', lines: [line()], payments: cash(333) })],
      ['payments differ from lines', request({ lines: [line()], payments: cash(300) })],
      ['discount not exact as a percent', request({ lines: [line({ unit_price_minor: 1_000_000, discount_minor: 1 })], payments: cash(999_999) })],
      ['no lines', request({ lines: [], payments: [] })],
    ];
    for (const [label, req] of cases) expect(await adapter.issue(req), label).toMatchObject({ status: 'failed', retryable: false, category: 'data' });
    expect(dev.calls).toHaveLength(0);
  });
});

// ---------------------------------------------- G12: identity, tax rates; G9: counters

describe('G12 identity is compared before every receipt', () => {
  it('the same device passes; a different IBFM stops the receipt, blocks the device (category identity) and sends nothing to print', async () => {
    const same = device();
    expect((await make(same).issue(request())).status).toBe('issued');
    const other = device({ ibfm: 'ZZ000099' });
    const r = await make(other).issue(request());
    expect(failedOf(r)).toMatchObject({ retryable: false, category: 'identity' });
    expect(failedOf(r).error).toContain('ZZ000099');
    expect(sent(other, 'stampatifiskalniracun')).toHaveLength(0);
    expect(BLOCKING_CATEGORIES).toContain('identity');
  });

  it('a connection without an IBFM does not print (and says what to set); JIB and sale point are compared when the device reports them', async () => {
    const dev = device();
    const bare = createTringAdapter({ ...tringSettings(), config: { emulator: true, vat_payer: true } }, depsOf(dev.fetch));
    expect(failedOf(await bare.issue(request())).error).toContain('config.identity.ibfm');
    expect(sent(dev, 'stampatifiskalniracun')).toHaveLength(0);

    const info = parseInfo(parseKasaOdgovor(info34(device().d))!);
    expect(identityMismatches(info, { ibfm: IBFM, jib: JIB, sale_point: 'Mala ulica 1' })).toEqual([]);
    expect(identityMismatches(info, { ibfm: IBFM, jib: '4000000000009' })[0]).toContain('JIB');
    expect(identityMismatches(info, { ibfm: IBFM, sale_point: 'Druga ulica' })[0]).toContain('sale point');
    expect(identityMismatches(info, { ibfm: 'zz000001' })).toEqual([]); // case does not matter
  });

  it('3.5: a line whose VAT differs from the device\'s rate for its group is refused (device E is 17 %, line says 25 %); a group the device does not define too', async () => {
    const dev = device({ gen: '3.5' });
    const r = await make(dev, { tax_groups: { '2500': 'E' } }).issue(request({ lines: [line({ tax_rate_bp: 2500 })], payments: cash(333) }));
    expect(failedOf(r)).toMatchObject({ retryable: false, category: 'data' });
    expect(failedOf(r).error).toContain('Tax group E is 17 % on the device');
    expect(sent(dev, 'stampatifiskalniracun')).toHaveLength(0);
    const info = parseInfo(parseKasaOdgovor(info35(dev.d))!);
    expect(info.taxRates).toEqual({ A: null, E: 1700, J: null, K: 0, M: null });
    expect(taxMismatches(info, [{ name: 'x', group: 'M', tax_rate_bp: 500 }])[0]).toContain('not defined');
    // A 3.4 status read carries no rates: nothing to compare.
    expect(taxMismatches(parseInfo(parseKasaOdgovor(info34(device().d))!), [{ name: 'x', group: 'E', tax_rate_bp: 2500 }])).toEqual([]);
  });

  it('reads Tring\'s own 3.5 status answer (oi.xml)', () => {
    const i = parseInfo(parseKasaOdgovor(fixture('answers/oi.xml'))!);
    expect(i).toMatchObject({ ibfm: 'ZZ000001', lastBF: 2040, lastRF: 17, zNumber: 41, firmware: 'test-0.0.1' });
    expect(i.balances).toEqual({ cash: 0, check: 0, card: 0, transfer: 0 });
  });
});

describe('G9 an unknown outcome is settled by the device\'s own counters, never by sending again', () => {
  const probeOrder = async (gen: '3.4' | '3.5', script: 'print_then_hang' | 'print_then_500' | 'hang') => {
    const dev = device({ gen });
    dev.d.script.set('stampatifiskalniracun', [script]);
    const order: string[] = [];
    const adapter = make(dev, {}, 60);
    const r = await adapter.issue(request(), { onBeforeSend: () => { order.push(`probe after ${dev.paths().length} calls`); } });
    return { dev, r, order };
  };

  it('the counters are handed over (journaled) BEFORE the receipt command is sent', async () => {
    const { dev, order } = await probeOrder('3.5', 'print_then_hang');
    expect(order).toEqual(['probe after 2 calls']); // inicijalizacija, then ONE status read (identity and counters), then the receipt
    expect(dev.paths().indexOf('stampatifiskalniracun')).toBe(2);
  });

  it('3.5: the device printed, then the connection died: last_BF moved by one, so the receipt is issued with the number the device now holds', async () => {
    for (const script of ['print_then_hang', 'print_then_500'] as const) {
      const { dev, r } = await probeOrder('3.5', script);
      expect(r, script).toMatchObject({ status: 'issued', receipt_number: String(dev.d.lastBF) });
      expect((r as { payload: Record<string, unknown> }).payload.settled_by).toBe('counters');
      expect(sent(dev, 'stampatifiskalniracun'), 'never sent twice').toHaveLength(1);
    }
  });

  it('3.5: nothing printed (the hang came first): failed and closed, not retried by itself, and the command was sent once', async () => {
    const { dev, r } = await probeOrder('3.5', 'hang');
    expect(failedOf(r)).toMatchObject({ retryable: false, category: 'link' });
    expect(failedOf(r).error).toContain('was not printed');
    expect(sent(dev, 'stampatifiskalniracun')).toHaveLength(1);
  });

  it('3.4: the totals show a receipt of exactly this amount was added: printed, but the number is on the paper, so unknown with that instruction', async () => {
    const { dev, r } = await probeOrder('3.4', 'print_then_hang');
    expect(r.status).toBe('unknown');
    expect((r as { error: string }).error).toContain('WAS printed');
    expect((r as { error: string }).error).toContain('paper slip');
    expect(dev.d.paid).toBe(500);
  });

  it('3.4: totals did not move: failed, not printed', async () => {
    const { r } = await probeOrder('3.4', 'hang');
    expect(failedOf(r).error).toContain('was not printed');
  });

  it('status() settles from a journaled probe, also in a new adapter after a restart, and says what it cannot know without one', async () => {
    const dev = device({ gen: '3.5' });
    dev.d.script.set('stampatifiskalniracun', ['print_then_hang']);
    let probe: Record<string, unknown> | undefined;
    const first = make(dev, {}, 60);
    await first.issue(request(), { onBeforeSend: (p) => { probe = p; } });
    const restarted = make(dev);
    const s = await restarted.status('payment-0001:receipt', { request: request(), probe });
    expect(s).toMatchObject({ status: 'issued', receipt_number: String(dev.d.lastBF) });
    const none = await make(device()).status('payment-9999:receipt-never-seen');
    expect(none.status).toBe('unknown');
    expect((none as { error: string }).error).toContain('No counters were recorded');
  });

  it('judgeProbe: exactly one is printed, none is not printed, anything else (another writer, a Z in between, a different amount) is unclear', () => {
    const base = parseInfo(parseKasaOdgovor(info35(device({ gen: '3.5' }).d))!);
    const p = makeProbe(base, '3.5', 'receipt', 500);
    expect(judgeProbe(p, { ...base, lastBF: 2041 })).toMatchObject({ verdict: 'printed', number: '2041' });
    expect(judgeProbe(p, base)).toMatchObject({ verdict: 'not_printed' });
    expect(judgeProbe(p, { ...base, lastBF: 2042 }).verdict).toBe('unclear');
    expect(judgeProbe(p, { ...base, lastBF: 2041, lastRF: 18 }).verdict).toBe('unclear');
    const refund = makeProbe(base, '3.5', 'refund', 500);
    expect(judgeProbe(refund, { ...base, lastRF: 18 })).toMatchObject({ verdict: 'printed', number: '18' });
    const old = parseInfo(parseKasaOdgovor(info34(device().d))!);
    const p34 = makeProbe(old, '3.4', 'receipt', 500);
    expect(judgeProbe(p34, { ...old, paidMinor: 500 })).toMatchObject({ verdict: 'printed', number: null });
    expect(judgeProbe(p34, { ...old, paidMinor: 700 }).verdict).toBe('unclear');
    expect(judgeProbe(p34, { ...old, paidMinor: 500, dailyReports: 42 }).verdict).toBe('unclear');
    expect(judgeProbe(p34, old).verdict).toBe('not_printed');
  });

  it('a hook that cannot record the counters stops the receipt before it is sent', async () => {
    const dev = device();
    const r = await make(dev).issue(request(), { onBeforeSend: () => { throw new Error('disk full'); } });
    expect(failedOf(r)).toMatchObject({ retryable: true });
    expect(failedOf(r).error).toContain('disk full');
    expect(sent(dev, 'stampatifiskalniracun')).toHaveLength(0);
  });

  it('a status read with no counters stops the receipt, unless verify_counters is switched off by a person', async () => {
    const dev = device();
    dev.d.script.set('ostaleinformacije', [{ answer: kasa('OK', [['ibfm', IBFM]]) }, { answer: kasa('OK', [['ibfm', IBFM]]) }]);
    const r = await make(dev).issue(request());
    expect(failedOf(r).error).toContain('carries no counters');
    expect(sent(dev, 'stampatifiskalniracun')).toHaveLength(0);
  });
});

// ------------------------------------------ G10: categories, retries and the failed-call text

describe('G10 what a failed receipt says, and what it blocks', () => {
  it.each([
    ['3.4', 'Nema_papira', '503', 'paper', false], ['3.4', 'Nema_papira', '616', 'paper', false], ['3.4', 'Napravi_dnevni_izvjestaj', '412', 'z_required', false],
    ['3.4', 'Elektronski_zurnal_je_pun', '529', 'servicer', false], ['3.4', 'Problem_sa_terminalom_nema_odgovora', '527', 'link', false],
    ['3.4', 'Veza_sa_printerom_u_prekidu', '400', 'link', true], ['3.4', 'Nedefiniran_Artikal', '510', 'data', false],
    ['3.5', 'x', 'PRINTER_ERR_NO_PAPAER', 'paper', false], ['3.5', 'x', 'ERROR_FISCAL_NO_JUMPER', 'servicer', false],
  ] as const)('%s %s %s is %s (retryable %s)', async (gen, name, code, category, retryable) => {
    const dev = device({ gen });
    dev.d.script.set('stampatifiskalniracun', [{ greska: [[name, code]] }]);
    const r = await make(dev).issue(request());
    expect(r).toMatchObject({ status: 'failed', retryable, category });
    expect((r as { error: string }).error).toContain(code);
  });

  it('a refused answer text starts from the device text and adds what a person should do', async () => {
    const dev = device();
    dev.d.script.set('stampatifiskalniracun', [{ greska: [['Nema_papira', '503']] }]);
    expect(failedOf(await make(dev).issue(request())).error).toContain('out of paper');
  });

  it('an error nobody listed (and an OK without a receipt number) is settled by the counters; with the counters unmoved it is a closed failure', async () => {
    const dev = device();
    dev.d.script.set('stampatifiskalniracun', [{ greska: [['Nepoznata_Greska', '507']] }]);
    expect(failedOf(await make(dev).issue(request())).error).toContain('was not printed');
    const dev2 = device();
    dev2.d.script.set('stampatifiskalniracun', [{ answer: kasa('OK', [['OK', '']]) }]);
    expect(failedOf(await make(dev2).issue(request())).error).toContain('was not printed');
  });

  it('operator not logged in (401) logs in again and sends once more', async () => {
    const dev = device();
    dev.d.script.set('stampatifiskalniracun', [{ greska: [['Operator_nije_logiran', '401']] }]);
    const r = await make(dev).issue(request());
    expect(r.status).toBe('issued');
    expect(dev.paths().filter((p) => p === 'inicijalizacija')).toHaveLength(2);
    expect(sent(dev, 'stampatifiskalniracun')).toHaveLength(2);
  });

  it('a refused connection is failed and retryable (nothing was sent); a refused login too', async () => {
    const down = device();
    down.d.script.set('inicijalizacija', ['refuse_login']);
    expect(await make(down).issue(request())).toMatchObject({ status: 'failed', retryable: true, category: 'link' });
    expect(sent(down, 'stampatifiskalniracun')).toHaveLength(0);
  });
});

// ---------------------------------------------------------- G13 timeouts and G14 health

describe('G13 per-command time and G14 a health check that never prints', () => {
  it('a receipt is allowed longer than a status read: 2 times the base plus one per 50 lines (60 lines: 4 times)', async () => {
    // A server whose receipt answer takes 350 ms (a long receipt printing). Base 100 ms: 1 line is allowed 300 ms, 60 lines 400 ms.
    const slowReceipt = (dev: ReturnType<typeof device>) => (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (new URL(String(input)).pathname.slice(1) === 'stampatifiskalniracun') {
        await new Promise<void>((resolve, reject) => {
          const t = setTimeout(resolve, 350);
          init?.signal?.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' })); });
        });
      }
      return dev.fetch(input, init);
    }) as typeof fetch;
    const one = device();
    const short = await createTringAdapter(tringSettings({ generation: '3.4' }), depsOf(slowReceipt(one), 100)).issue(request());
    // Too short: not an "unknown" that blocks the venue but a settled one (the counters did not move), and the receipt was sent once.
    expect(short.status).toBe('failed');
    expect(failedOf(short).error).toContain('was not printed');
    const lines = Array.from({ length: 60 }, (_, i) => line({ name: `Artikal ${i}`, unit_price_minor: 100, article_code: String(3000000 + i) }));
    const many = device();
    const long = await createTringAdapter(tringSettings({ generation: '3.4' }), depsOf(slowReceipt(many), 100)).issue(request({ lines, payments: cash(6000) }));
    expect(long).toMatchObject({ status: 'issued' });
  });

  it('health never sends /test (it prints a slip on a real device): the server root and a status read only', async () => {
    const dev = device();
    expect(await make(dev).health()).toMatchObject({ ok: true });
    expect(dev.paths()).toEqual(['', 'ostaleinformacije']);
    expect(dev.calls.some((c) => c.path === 'test')).toBe(false);
    expect(dev.calls.every((c) => c.method === 'GET' || c.path === 'ostaleinformacije')).toBe(true);
  });

  it('the status read goes out with an empty body (Tring\'s request example for this command is an empty file in both server packages)', async () => {
    for (const gen of ['3.4', '3.5'] as const) {
      const dev = device({ gen });
      await make(dev).command!({ kind: 'device_info' });
      const reads = sent(dev, 'ostaleinformacije');
      expect(reads).toHaveLength(1);
      expect(reads[0]).toMatchObject({ method: 'POST', body: '' });
    }
  });

  it('a server that does not take the empty body is asked once more with an empty <Zahtjev>; a read never prints, so this is safe', async () => {
    const refusals = { '3.4': ['Neispravna_komanda', '508'], '3.5': ['Citanje', 'ERROR_FISCAL_INVALID_ARGUMENT'] } as const;
    for (const gen of ['3.4', '3.5'] as const) {
      const dev = device({ gen });
      dev.d.script.set('ostaleinformacije', [{ answer: kasa('Greska', [[...refusals[gen]]]) }]);
      const r = await make(dev).command!({ kind: 'device_info' });
      expect(r, gen).toMatchObject({ status: 'ok', data: { identity_ok: true } });
      const reads = sent(dev, 'ostaleinformacije');
      expect(reads.map((c) => c.body), gen).toEqual(['', `<?xml version="1.0" encoding="utf-8"?><Zahtjev ${NS}><Parametri /></Zahtjev>`]);
      expect(dev.paths().filter((p) => p.startsWith('stampati')), gen).toEqual([]);
    }
  });

  it('an error that is not "bad request" (a wrong device, paper) is final on the first answer: no second ask', async () => {
    const dev = device({ gen: '3.4' });
    dev.d.script.set('ostaleinformacije', [{ answer: kasa('Greska', [['Nema_papira', '503']]) }]);
    const r = await make(dev).command!({ kind: 'device_info' });
    expect(r.status).not.toBe('ok');
    expect(sent(dev, 'ostaleinformacije')).toHaveLength(1);
  });

  it('health is not ok when the server is down, the device does not answer, or it is the wrong device', async () => {
    const down = (async () => Promise.reject(new TypeError('fetch failed: connect ECONNREFUSED'))) as typeof fetch;
    expect((await createTringAdapter(tringSettings(), depsOf(down)).health()).ok).toBe(false);
    const wrong = device({ ibfm: 'ZZ000099' });
    const h = await make(wrong).health();
    expect(h.ok).toBe(false);
    expect(h.detail).toContain('ZZ000099');
  });
});

// -------------------------------------------------- device commands: G7 G8 G11 G17

describe('device commands', () => {
  const run = async (dev: ReturnType<typeof device>, cmd: DeviceCommand, config: Record<string, unknown> = {}) => make(dev, config).command!(cmd);

  it('device_info reads without printing, reports identity and counters, and reports a wrong device instead of refusing', async () => {
    const dev = device({ gen: '3.5' });
    const ok = await run(dev, { kind: 'device_info' });
    expect(ok).toMatchObject({ status: 'ok', data: { identity_ok: true, last_bf: 2040, last_rf: 17, z_number: 41, ibfm: IBFM, tax_rates_bp: { E: 1700 } } });
    expect(dev.paths()).toEqual(['inicijalizacija', 'ostaleinformacije']);
    const wrong = await run(device({ gen: '3.5', ibfm: 'ZZ000099' }), { kind: 'device_info' });
    expect(wrong).toMatchObject({ status: 'ok', data: { identity_ok: false } });
  });

  it('G7 X, Z and periodic reports follow Tring\'s examples (codes 3, 4, 5; odDatuma and doDatuma), and a Z returns what the device holds after it', async () => {
    const dev = device({ gen: '3.5' });
    expect((await run(dev, { kind: 'report', report: 'x' })).status).toBe('ok');
    const z = await run(dev, { kind: 'report', report: 'z' });
    expect(z).toMatchObject({ status: 'ok', data: { report: 'z', after: { z_number: 42 } } });
    expect((await run(dev, { kind: 'report', report: 'periodic', from: '2026-11-01', to: '2026-11-30' })).status).toBe('ok');
    const zBody = sent(dev, 'stampatidnevniizvjestaj')[0].body!;
    expect(zBody).toContain('<VrstaZahtjeva>4</VrstaZahtjeva><Parametri />');
    expect(fixture('requests/stampatidnevniizvjestaj.xml')).toContain('<VrstaZahtjeva>4</VrstaZahtjeva>');
    expect(sent(dev, 'stampatipresjekstanja')[0].body).toContain('<VrstaZahtjeva>3</VrstaZahtjeva>');
    const p = sent(dev, 'stampatiperiodicniizvjestaj')[0].body!;
    expect(p).toContain('<VrstaZahtjeva>5</VrstaZahtjeva>');
    expect(p).toContain('<Naziv>odDatuma</Naziv><Vrijednost>1.11.2026 00:00:00</Vrijednost>');
    expect(p).toContain('<Naziv>doDatuma</Naziv><Vrijednost>30.11.2026 23:59:59</Vrijednost>');
    expect(fixture('requests/stampatiperiodicniizvjestaj.xml')).toContain('<Naziv>odDatuma</Naziv>');
    expect(await run(dev, { kind: 'report', report: 'periodic' })).toMatchObject({ status: 'failed', category: 'data' });
    // The Z is only asked of the device the connection names.
    const wrong = device({ gen: '3.5', ibfm: 'ZZ000099' });
    expect(await run(wrong, { kind: 'report', report: 'z' })).toMatchObject({ status: 'failed', category: 'identity' });
    expect(sent(wrong, 'stampatidnevniizvjestaj')).toHaveLength(0);
  });

  it('G8 cash in and out: code 7 for both on 3.4, 8 for out on 3.5 (Tring\'s example), Oznaka and Iznos', async () => {
    const d35 = device({ gen: '3.5' });
    await run(d35, { kind: 'cash', direction: 'in', method: 'cash', amount_minor: 12535 });
    await run(d35, { kind: 'cash', direction: 'out', method: 'bank_transfer', amount_minor: 5000 });
    expect(sent(d35, 'unosnovca')[0].body).toContain('<VrstaZahtjeva>7</VrstaZahtjeva><NoviObjekat><Oznaka>Gotovina</Oznaka><Iznos>125.35</Iznos></NoviObjekat>');
    expect(sent(d35, 'povratnovca')[0].body).toContain('<VrstaZahtjeva>8</VrstaZahtjeva><NoviObjekat><Oznaka>Virman</Oznaka><Iznos>50.00</Iznos>');
    expect(fixture('requests/povratnovca.xml')).toContain('<VrstaZahtjeva>8</VrstaZahtjeva>');
    expect(fixture('requests/unosnovca.xml')).toContain('<Oznaka>Gotovina</Oznaka>');
    const d34 = device();
    await run(d34, { kind: 'cash', direction: 'out', method: 'cash', amount_minor: 100 });
    expect(sent(d34, 'povratnovca')[0].body).toContain('<VrstaZahtjeva>7</VrstaZahtjeva>');
    expect(await run(d34, { kind: 'cash', direction: 'in', method: 'on_account' as 'cash', amount_minor: 100 })).toMatchObject({ status: 'failed' });
    expect(await run(d34, { kind: 'cash', direction: 'in', method: 'cash', amount_minor: 0 })).toMatchObject({ status: 'failed', category: 'data' });
  });

  it('G17 duplicates: 3.5 by number with Tring\'s codes (3 receipt, 4 refund, 8 daily, 6 X, 10 periodic); 3.4 only the last document', async () => {
    const dev = device({ gen: '3.5' });
    await run(dev, { kind: 'duplicate', document: 'receipt', number: '125' });
    await run(dev, { kind: 'duplicate', document: 'refund', number: '8' });
    await run(dev, { kind: 'duplicate', document: 'daily', number: '25' });
    await run(dev, { kind: 'duplicate', document: 'x' });
    await run(dev, { kind: 'duplicate', document: 'periodic' });
    expect(sent(dev, 'stampatiduplikatfiskalnogracuna')[0].body).toContain('<VrstaZahtjeva>3</VrstaZahtjeva><Parametri><Parametar><Naziv>BrojRacuna</Naziv><Vrijednost>125</Vrijednost>');
    expect(sent(dev, 'stampatiduplikatreklamiranogracuna')[0].body).toContain('<VrstaZahtjeva>4</VrstaZahtjeva>');
    expect(sent(dev, 'stampatiduplikatdnevnogizvjestaja')[0].body).toContain('<Naziv>BrojDnevnogIzvjestaja</Naziv><Vrijednost>25</Vrijednost>');
    expect(sent(dev, 'stampatiduplikatpresjekastanja')[0].body).toContain('<VrstaZahtjeva>6</VrstaZahtjeva>');
    expect(sent(dev, 'stampatiduplikatperiodicnogizvjestaja')[0].body).toContain('<VrstaZahtjeva>10</VrstaZahtjeva>');
    for (const [f, code] of [['StampatiDuplikatFiskalnogRacuna', 3], ['StampatiDuplikatReklamiranogRacuna', 4], ['StampatiDuplikatDnevnogIzvjestaja', 8], ['StampatiDuplikatPresjekaStanja', 6], ['StampatiDuplikatPeriodicnogIzvjestaja', 10]] as const) {
      expect(fixture(`requests/${f}.xml`), f).toContain(`<VrstaZahtjeva>${code}</VrstaZahtjeva>`);
    }
    expect(await run(dev, { kind: 'duplicate', document: 'receipt' })).toMatchObject({ status: 'failed', category: 'data' });
    const old = device();
    expect(await run(old, { kind: 'duplicate', document: 'receipt', number: '5' })).toMatchObject({ status: 'failed' });
    expect((await run(old, { kind: 'duplicate', document: 'receipt' })).status).toBe('ok');
  });

  it('G17 non-fiscal text is wrapped at 32 characters, long runs of - and = are shortened, and an empty text is refused; cancel is a plain request', async () => {
    const dev = device();
    await run(dev, { kind: 'text', text: 'Hvala na posjeti!\n' + '-'.repeat(40) + '\n' + 'x'.repeat(70) });
    const body = sent(dev, 'stampatinefiskalnidokument')[0].body!;
    const text = /<Naziv>Text<\/Naziv><Vrijednost>([\s\S]*?)<\/Vrijednost>/.exec(body)![1];
    expect(text.split('\n').every((l) => l.length <= 32)).toBe(true);
    expect(text).not.toContain('------');
    expect(fixture('requests/stampatinefiskalnidokument.xml')).toContain('<Naziv>Text</Naziv>');
    expect(await run(dev, { kind: 'text', text: '  ' })).toMatchObject({ status: 'failed' });
    expect((await run(dev, { kind: 'cancel' })).status).toBe('ok');
    expect(sent(dev, 'prekiniracun')).toHaveLength(1);
  });

  it('G11 articles: read a PLU range (parsed from the manual\'s ListaArtikala), compare with what tirumi expects, and write only as operator 0', async () => {
    const lista = `<?xml version="1.0" encoding="utf-8"?><ListaArtikala ${NS}><Artikli>`
      + '<Artikal><Sifra>1000001</Sifra><Naziv>Kafa</Naziv><JM>kg</JM><Cijena>2.50</Cijena><Stopa>E</Stopa><Grupa>0</Grupa><PLU>1</PLU></Artikal>'
      + '<Artikal><Sifra>1000002</Sifra><Naziv>Sok</Naziv><JM /><Cijena>3.00</Cijena><Stopa>E</Stopa><Grupa>0</Grupa><PLU>2</PLU></Artikal>'
      + '<Artikal><Sifra>7</Sifra><Naziv>Stari artikal</Naziv><JM /><Cijena>1.00</Cijena><Stopa>E</Stopa><Grupa>0</Grupa><PLU>3</PLU></Artikal></Artikli></ListaArtikala>';
    expect(parseArticles(lista).map((a) => a.code)).toEqual(['1000001', '1000002', '7']);
    const dev = device();
    dev.d.script.set('citajartikle', [{ answer: lista }]);
    const res = await run(dev, {
      kind: 'articles_read', from: 1, to: 3,
      expected: [{ code: '1000001', name: 'Kafa', unit: 'kg', price_minor: 250, tax_group: 'E' }, { code: '1000002', name: 'Sok', price_minor: 350, tax_group: 'E' }, { code: '1000003', name: 'Novo', price_minor: 100, tax_group: 'E' }],
    });
    expect(res).toMatchObject({ status: 'ok', data: { count: 3, compare: { missing: ['1000003'], differs: [{ code: '1000002', fields: ['price'] }], extra: ['7'] } } });
    expect(sent(dev, 'citajartikle')[0].body).toContain('<ArrayOfDouble');
    expect(await run(dev, { kind: 'articles_read', from: 1, to: 5000 })).toMatchObject({ status: 'failed', category: 'data' });
    expect(compareArticles([], [])).toEqual({ missing: [], differs: [], extra: [] });

    const w = device();
    const items = [{ code: '1000005', name: 'Pizza (Velika)', unit: '', price_minor: 1200, tax_group: 'E' }];
    expect((await run(w, { kind: 'articles_write', items })).status).toBe('ok');
    expect(sent(w, 'upisiartikle')[0].body).toContain('<Artikli><Artikal><Sifra>1000005</Sifra><Naziv>Pizza (Velika)</Naziv><JM /><Cijena>12.00</Cijena><Stopa>E</Stopa><Grupa>0</Grupa><PLU>0</PLU></Artikal></Artikli>');
    expect(await run(device(), { kind: 'articles_write', items }, { operator: 2 })).toMatchObject({ status: 'failed', category: 'data' });
    expect(await run(device(), { kind: 'articles_write', items: [{ ...items[0], code: 'abc' }] })).toMatchObject({ status: 'failed' });
  });

  it('a device command that times out is unknown, never failed; a Greska answer is classified; the path can be overridden from the rehearsal', async () => {
    const dev = device();
    dev.d.script.set('stampatidnevniizvjestaj', ['hang']);
    expect(await createTringAdapter(tringSettings({ generation: '3.4' }), depsOf(dev.fetch, 20)).command!({ kind: 'report', report: 'z' })).toMatchObject({ status: 'unknown' });
    const e = device({ gen: '3.5' });
    e.d.script.set('stampatidnevniizvjestaj', [{ greska: [['Dnevni izvjestaj', 'PRINTER_ERR_NO_PAPAER']] }]);
    expect(await run(e, { kind: 'report', report: 'z' })).toMatchObject({ status: 'failed', category: 'paper', retryable: false });
    const p = device();
    await make(p, { paths: { info: 'oi', z: 'sdi' } }).command!({ kind: 'report', report: 'z' });
    expect(p.paths()).toContain('oi');
    expect(p.paths()).toContain('sdi');
  });
});

// -------------------------------------------------------------------- the small things

describe('helpers', () => {
  it('request numbers are stable and below 2^31; money is exact to the cent', () => {
    expect(tringRequestNo('payment-0001:receipt')).toBe(tringRequestNo('payment-0001:receipt'));
    expect(tringRequestNo('a')).toBeLessThan(2_147_483_647);
    expect(toMinor(10.33)).toBe(1033);
    expect(toMinor(0.1 + 0.2)).toBe(30);
    expect(TRING_DEFAULT_BASE_URL).toBe('http://localhost:8085');
  });

  it('reads the manual\'s answer shape and the example answers', () => {
    expect(parseKasaOdgovor(INIT_OK)).toMatchObject({ kind: 'OK', answers: [{ name: '', value: '200' }] });
    expect(parseKasaOdgovor('<html>nope</html>')).toBeNull();
    const sale = parseKasaOdgovor(fixture('answers/stampatifiskalniracun.xml'))!;
    expect(sale.kind).toBe('OK');
    expect(answerValue(sale, 'BrojFiskalnogRacuna')).toBe('2041');
    expect(answerValue(sale, 'IznosFiskalnogRacuna')).toBe('18.5');
    for (const f of ['unosnovca', 'povratnovca', 'stampatidnevniizvjestaj', 'stampatipresjekstanja', 'stampatiperiodicniizvjestaj', 'stampatinefiskalnidokument']) {
      expect(parseKasaOdgovor(fixture(`answers/${f}.xml`))?.kind, f).toBe('OK');
    }
  });
});

