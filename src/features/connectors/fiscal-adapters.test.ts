/**
 * @vitest-environment node
 *
 * Cloud fiscal adapters (supabase/functions/_shared/fiscal): Croatia's CIS
 * signing (SHA-256, F must-pass), the Serbian ESIR service, the manual
 * adapter and the registry's legal guards. No network: fetch is a fake, and
 * every key is generated here.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  ALG, CIS_TEST_URL, cisSignerFromPkcs8, createCisAdapter, parseCisAnswer, signedInfo, vatGroups, zagrebParts, zki,
} from '../../../supabase/functions/_shared/fiscal/hr-cis.ts';
import { md5Hex } from '../../../supabase/functions/_shared/fiscal/md5.ts';
import { buildAdapter } from '../../../supabase/functions/_shared/fiscal/registry.ts';
import { createEsirServiceAdapter } from '../../../supabase/functions/_shared/fiscal/rs-esir-service.ts';
import { labelsFromStatus, sufRequestId, toSufInvoice } from '../../../supabase/functions/_shared/fiscal/suf-invoice.ts';
import type { AdapterSettings, FiscalReceiptRequest } from '../../../supabase/functions/_shared/fiscal/types.ts';

const enc = new TextEncoder();
const b64 = (b: ArrayBuffer | Uint8Array) => Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString('base64');

async function testKeys() {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  // Not a real certificate: CIS is never called in these tests.
  const fakeCert = b64(enc.encode('test certificate placeholder'));
  return { pair, pkcs8, fakeCert };
}

const request = (over: Partial<FiscalReceiptRequest> = {}): FiscalReceiptRequest & { sequence_no: number } => ({
  idempotency_key: 'fiscal:pay-1:receipt', venue_id: 'v', payment_id: 'pay-1', kind: 'receipt', currency: 'EUR',
  issued_at: '2026-12-04T19:02:11.000Z', cashier_label: 'Amra',
  lines: [
    { name: 'House Burger', quantity: 2, unit_price_minor: 1850, tax_rate_bp: 2500, discount_minor: 0 },
    { name: 'Mineral water', quantity: 1, unit_price_minor: 300, tax_rate_bp: 1300, discount_minor: 50 },
  ],
  payments: [{ method: 'cash', amount_minor: 3950 }],
  sequence_no: 17,
  ...over,
});

const hrSettings = (over: Partial<AdapterSettings> = {}): AdapterSettings => ({
  adapter: 'hr-cis', jurisdiction: 'hr', flag_enabled: true, legal_opinion_ref: null,
  config: { environment: 'test', oib: '12345678903', premises: 'POSL1', device: '1' }, ...over,
});

type Call = { url: string; init: RequestInit };
function fakeFetch(answers: (call: Call) => Response | Error): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const call = { url: String(url), init };
    calls.push(call);
    const a = answers(call);
    if (a instanceof Error) throw a;
    return a;
  }) as unknown as typeof fetch;
  return { fetch: f, calls };
}
const deps = (f: typeof fetch) => ({ fetch: f, now: () => new Date('2026-12-04T19:02:12Z'), timeoutMs: 1000 });
const JIR = '12345678-1234-1234-1234-123456789012';
const jirAnswer = () => new Response(`<soap:Envelope><soap:Body><tns:RacunOdgovor><tns:Jir>${JIR}</tns:Jir></tns:RacunOdgovor></soap:Body></soap:Envelope>`, { status: 200 });

describe('MD5 (for the ZKI only)', () => {
  it('matches RFC 1321 vectors and node:crypto on every length around the block size', () => {
    expect(md5Hex(enc.encode(''))).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5Hex(enc.encode('abc'))).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(md5Hex(enc.encode('The quick brown fox jumps over the lazy dog'))).toBe('9e107d9d372bb6826bd81d3542a419d6');
    for (let n = 0; n < 200; n += 7) {
      const data = Uint8Array.from({ length: n }, (_, i) => (i * 31 + n) & 0xff);
      expect(md5Hex(data)).toBe(createHash('md5').update(data).digest('hex'));
    }
  });
});

describe('Croatia: hr-cis signs with SHA-256 (F must-pass)', () => {
  it('the ZKI is MD5 of the RSA-SHA256 signature over OIB, Zagreb time, number, premises, device and total', async () => {
    const { pair, pkcs8, fakeCert } = await testKeys();
    const signer = await cisSignerFromPkcs8(pkcs8, fakeCert, 'CN=Test CA', '1');
    const code = await zki(signer, { oib: '12345678903', issuedAt: '2026-12-04T19:02:11.000Z', number: '17', premises: 'POSL1', device: '1', total: '39.50' });
    // 19:02 UTC is 20:02 in Zagreb in December (CET).
    const text = '1234567890304.12.2026 20:02:11' + '17' + 'POSL1' + '1' + '39.50';
    const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, enc.encode(text)));
    expect(code).toBe(md5Hex(sig));
    expect(code).toMatch(/^[0-9a-f]{32}$/);
    expect(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', pair.publicKey, sig, enc.encode(text))).toBe(true);
    expect(zagrebParts('2026-07-04T19:02:11Z').HH).toBe('21'); // CEST in summer
  });

  it('the request is signed with rsa-sha256 over an exclusive-C14N SHA-256 digest; no SHA-1 anywhere', async () => {
    const { pair, pkcs8, fakeCert } = await testKeys();
    const signer = await cisSignerFromPkcs8(pkcs8, fakeCert, 'CN=Test CA', '1');
    const { fetch, calls } = fakeFetch(() => jirAnswer());
    const adapter = createCisAdapter(hrSettings(), deps(fetch), { signer, newMessageId: () => 'f81d4fae-7dec-11d0-a765-00a0c91e6bf6' });
    const r = await adapter.issue(request());
    expect(r).toMatchObject({ status: 'issued', receipt_number: '17/POSL1/1' });
    expect(r.status === 'issued' && r.verification_url).toBe(`https://porezna.gov.hr/rn?jir=${JIR}&datv=20261204_2002&izn=3950`);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(CIS_TEST_URL);
    const xml = String(calls[0].init.body);
    expect(xml).toContain(`<SignatureMethod Algorithm="${ALG.signature}">`);
    expect(xml).toContain(`<DigestMethod Algorithm="${ALG.digest}">`);
    expect(xml).not.toMatch(/sha1/i);
    expect(xml).toContain('<tns:NakDost>false</tns:NakDost>');
    expect(xml).toContain('<tns:NacinPlac>G</tns:NacinPlac>');
    expect(xml).toContain('<tns:IznosUkupno>39.50</tns:IznosUkupno>');

    // Verify as CIS would: digest of the request without its signature, then the signature over SignedInfo.
    const racun = /<tns:RacunZahtjev[\s\S]*<\/tns:RacunZahtjev>/.exec(xml)![0];
    const unsigned = racun.replace(/<Signature xmlns="http:\/\/www.w3.org\/2000\/09\/xmldsig#">[\s\S]*<\/Signature>/, '');
    const digest = b64(await crypto.subtle.digest('SHA-256', enc.encode(unsigned)));
    expect(xml).toContain(`<DigestValue>${digest}</DigestValue>`);
    const value = /<SignatureValue>([^<]+)<\/SignatureValue>/.exec(xml)![1];
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', pair.publicKey, Buffer.from(value, 'base64'), enc.encode(signedInfo(digest)));
    expect(ok).toBe(true);
    // The ZKI in the request is the one recomputed from its own fields.
    const code = /<tns:ZastKod>([0-9a-f]{32})<\/tns:ZastKod>/.exec(xml)![1];
    expect(code).toBe(await zki(signer, { oib: '12345678903', issuedAt: request().issued_at, number: '17', premises: 'POSL1', device: '1', total: '39.50' }));
  });

  it('VAT is split per rate from VAT-inclusive totals, to the cent', () => {
    expect(vatGroups(request(), 1)).toEqual([
      { rate: '25.00', base: '29.60', tax: '7.40' },
      { rate: '13.00', base: '2.21', tax: '0.29' },
    ]);
  });

  it('no answer -> unknown; status() delivers the SAME receipt again (NakDost, same number and ZKI), never a new one', async () => {
    const { pkcs8, fakeCert } = await testKeys();
    const signer = await cisSignerFromPkcs8(pkcs8, fakeCert, 'CN=Test CA', '1');
    let n = 0;
    const { fetch, calls } = fakeFetch(() => (n++ === 0 ? new Error('AbortError: timeout') : jirAnswer()));
    const req = request();
    const adapter = createCisAdapter(hrSettings(), deps(fetch), { signer, requestFor: (k) => (k === req.idempotency_key ? req : undefined) });
    expect((await adapter.issue(req)).status).toBe('unknown');
    const r = await adapter.status(req.idempotency_key);
    expect(r.status).toBe('issued');
    const [first, second] = calls.map((c) => String(c.init.body));
    const pick = (x: string, tag: string) => new RegExp(`<tns:${tag}>([^<]+)</tns:${tag}>`).exec(x)![1];
    expect(pick(second, 'NakDost')).toBe('true');
    for (const tag of ['BrOznRac', 'ZastKod', 'DatVrijeme', 'IznosUkupno']) expect(pick(second, tag)).toBe(pick(first, tag));
    // Without the original request at hand it stays unknown.
    expect((await adapter.status('another-key')).status).toBe('unknown');
  });

  it('CIS errors: s006 (their failure, no JIR) may be delivered again; s004 (bad signature) may not', async () => {
    expect(parseCisAnswer('<tns:Greske><tns:Greska><tns:SifraGreske>s004</tns:SifraGreske><tns:PorukaGreske>Neispravan digitalni potpis.</tns:PorukaGreske></tns:Greska></tns:Greske>'))
      .toEqual({ errors: [{ code: 's004', message: 'Neispravan digitalni potpis.' }] });
    const { pkcs8, fakeCert } = await testKeys();
    const signer = await cisSignerFromPkcs8(pkcs8, fakeCert, 'CN=Test CA', '1');
    const err = (code: string) => new Response(`<tns:SifraGreske>${code}</tns:SifraGreske><tns:PorukaGreske>x</tns:PorukaGreske>`, { status: 500 });
    expect(await createCisAdapter(hrSettings(), deps(fakeFetch(() => err('s006')).fetch), { signer }).issue(request()))
      .toMatchObject({ status: 'failed', retryable: true });
    expect(await createCisAdapter(hrSettings(), deps(fakeFetch(() => err('s004')).fetch), { signer }).issue(request()))
      .toMatchObject({ status: 'failed', retryable: false });
    expect(await createCisAdapter(hrSettings(), deps(fakeFetch(() => new Error('connect ECONNREFUSED')).fetch), { signer }).issue(request()))
      .toMatchObject({ status: 'failed', retryable: true });
  });

  it('refuses production, another country, a locked flag and a malformed OIB', async () => {
    const { pkcs8, fakeCert } = await testKeys();
    const signer = await cisSignerFromPkcs8(pkcs8, fakeCert, 'CN=Test CA', '1');
    const f = deps(fakeFetch(() => jirAnswer()).fetch);
    expect(() => createCisAdapter(hrSettings({ config: { ...hrSettings().config, environment: 'production' } }), f, { signer })).toThrow(/test service only/);
    expect(() => createCisAdapter(hrSettings({ config: { ...hrSettings().config, endpoint: 'https://cis.porezna-uprava.hr:8449/FiskalizacijaService' } }), f, { signer })).toThrow(/test service/);
    expect(() => createCisAdapter(hrSettings({ jurisdiction: 'rs' }), f, { signer })).toThrow(/Croatia/);
    expect(() => createCisAdapter(hrSettings({ flag_enabled: false }), f, { signer })).toThrow(/locked/);
    expect(() => createCisAdapter(hrSettings({ config: { environment: 'test', oib: '123', premises: 'P', device: '1' } }), f, { signer })).toThrow(/OIB/);
  });
});

describe('Serbia: rs-esir-service (sandbox)', () => {
  const settings = (over: Record<string, unknown> = {}): AdapterSettings => ({
    adapter: 'rs-esir-service', jurisdiction: 'rs', flag_enabled: true,
    config: { environment: 'test', base_url: 'https://sandbox.esir.example', tax_labels: { 2500: 'Ђ', 1300: 'Е' }, default_gtin: '00000000', lookup_path: '/api/v3/invoices/request/{requestId}', ...over },
  });
  const key = 'k'.repeat(24);

  it('sends items and payments with a RequestId derived from our key; an invoice number is issued', async () => {
    const { fetch, calls } = fakeFetch(() => new Response(JSON.stringify({ invoiceNumber: 'AB12CD34-AB12CD34-77', verificationUrl: 'https://sandbox.example/v/?vl=x', totalAmount: 39.5 }), { status: 200 }));
    const r = await createEsirServiceAdapter(settings(), deps(fetch), { api_key: key }).issue(request());
    expect(r).toMatchObject({ status: 'issued', receipt_number: 'AB12CD34-AB12CD34-77', verification_url: 'https://sandbox.example/v/?vl=x' });
    const h = calls[0].init.headers as Record<string, string>;
    expect(h.RequestId).toBe(await sufRequestId('fiscal:pay-1:receipt'));
    expect(h.RequestId).toMatch(/^[0-9a-f]{32}$/);
    expect(h.Authorization).toBe(`Bearer ${key}`);
    const body = JSON.parse(String(calls[0].init.body));
    expect(body).toMatchObject({ invoiceType: 'Normal', transactionType: 'Sale', cashier: 'Amra', payment: [{ paymentType: 'Cash', amount: 39.5 }] });
    expect(body.items[1]).toMatchObject({ name: 'Mineral water', labels: ['Е'], unitPrice: 3, totalAmount: 2.5, discountAmount: 0.5, gtin: '00000000' });
  });

  it('4xx is refused (not issued); 5xx and timeouts are unknown; an empty lookup stays unknown', async () => {
    const mk = (res: Response | Error) => createEsirServiceAdapter(settings(), deps(fakeFetch(() => res).fetch), { api_key: key });
    expect(await mk(new Response('bad label', { status: 400 })).issue(request())).toMatchObject({ status: 'failed', retryable: false });
    expect((await mk(new Response('oops', { status: 502 })).issue(request())).status).toBe('unknown');
    expect((await mk(new Error('AbortError')).issue(request())).status).toBe('unknown');
    expect((await mk(new Response('', { status: 404 })).status('fiscal:pay-1:receipt')).status).toBe('unknown');
    expect((await mk(new Response(JSON.stringify({ invoiceNumber: 'X-Y-1' }), { status: 200 })).status('fiscal:pay-1:receipt')).status).toBe('issued');
  });

  it('refuses production hosts, another country and a missing API key; a missing tax label fails before sending', async () => {
    const d = deps(fakeFetch(() => new Response('{}')).fetch);
    expect(() => createEsirServiceAdapter(settings({ base_url: 'https://api.efiskalizacija.cloud' }), d, { api_key: key })).toThrow(/production/);
    expect(() => createEsirServiceAdapter({ ...settings(), jurisdiction: 'ba-srp' }, d, { api_key: key })).toThrow(/Serbia/);
    expect(() => createEsirServiceAdapter(settings(), d, {})).toThrow(/API key/);
    const { fetch, calls } = fakeFetch(() => new Response('{}'));
    const r = await createEsirServiceAdapter(settings({ tax_labels: {} }), deps(fetch), { api_key: key }).issue(request());
    expect(r).toMatchObject({ status: 'failed', retryable: false });
    expect(calls).toHaveLength(0);
  });

  it('SUF mapping: labels come from the device status; amounts must add up; refunds need the original', () => {
    expect(labelsFromStatus({ currentTaxRates: { taxCategories: [{ taxRates: [{ rate: 17, label: 'E' }, { rate: 0, label: 'K' }] }] } }))
      .toEqual(new Map([[1700, 'E'], [0, 'K']]));
    const labels = new Map([[2500, 'A'], [1300, 'B']]);
    expect(toSufInvoice(request({ payments: [{ method: 'cash', amount_minor: 1 }] }), { labels, defaultGtin: '00000000' })).toMatchObject({ ok: false });
    expect(toSufInvoice(request({ kind: 'refund' }), { labels, defaultGtin: '00000000' })).toMatchObject({ ok: false });
    const refund = toSufInvoice(request({ kind: 'refund', refund_of_receipt: 'X-Y-1' }), { labels, defaultGtin: '00000000', refundOfIssuedAt: '2026-12-04T19:00:00.000Z' });
    expect(refund).toMatchObject({ ok: true, invoice: { transactionType: 'Refund', referentDocumentNumber: 'X-Y-1' } });
  });
});

describe('registry: the legal guards run again in code', () => {
  it('manual everywhere; never issues', async () => {
    const a = await buildAdapter({ adapter: 'manual', jurisdiction: 'ba-fbih', config: {}, flag_enabled: false }, deps(fakeFetch(() => new Response('')).fetch));
    expect(await a.issue(request())).toMatchObject({ status: 'failed', retryable: false });
  });

  it('refuses an adapter outside its jurisdiction or with its flag off; hr-cis needs its key from Vault', async () => {
    const d = deps(fakeFetch(() => new Response('')).fetch);
    await expect(buildAdapter({ adapter: 'hr-cis', jurisdiction: 'ba-fbih', config: {}, flag_enabled: true }, d)).rejects.toThrow(/does not apply/);
    await expect(buildAdapter({ adapter: 'rs-esir-service', jurisdiction: 'ba-srp', config: {}, flag_enabled: true }, d)).rejects.toThrow(/does not apply/);
    await expect(buildAdapter(hrSettings({ flag_enabled: false }), d)).rejects.toThrow(/locked/);
    await expect(buildAdapter(hrSettings(), d)).rejects.toThrow(/Vault/);
    const { pkcs8, fakeCert } = await testKeys();
    const a = await buildAdapter(hrSettings(), d, { secrets: { private_key_pkcs8: b64(pkcs8), certificate: fakeCert } });
    expect(a.id).toBe('hr-cis');
  });

  it('ba-fbih-tring cannot be built without legal_opinion_ref, without emulator mode, or outside FBiH', async () => {
    const d = deps(fakeFetch(() => new Response('')).fetch);
    const base: AdapterSettings = { adapter: 'ba-fbih-tring', jurisdiction: 'ba-fbih', flag_enabled: true, legal_opinion_ref: 'PU opinion ref (test)',
      config: { environment: 'test', emulator: true, base_url: 'http://localhost:8085' } };
    await expect(buildAdapter({ ...base, legal_opinion_ref: null }, d)).rejects.toThrow();
    await expect(buildAdapter({ ...base, legal_opinion_ref: '  ' }, d)).rejects.toThrow();
    await expect(buildAdapter({ ...base, config: { ...base.config, emulator: false } }, d)).rejects.toThrow();
    await expect(buildAdapter({ ...base, flag_enabled: false }, d)).rejects.toThrow(/locked/);
    await expect(buildAdapter({ ...base, jurisdiction: 'ba-brcko' }, d)).rejects.toThrow(/does not apply/);
    expect((await buildAdapter(base, d)).id).toBe('ba-fbih-tring');
  });
});
