/**
 * Croatia (B2C receipts): the Porezna uprava fiscalisation service (CIS),
 * built to "Fiskalizacija – Tehnička specifikacija za korisnike" v2.7
 * (21.07.2026; read 2026-11-30 from the PDF on porezna-uprava.gov.hr):
 *
 *  - ZKI (chapter 12): MD5, as 32 lower-case hex digits, of the RSA-SHA256
 *    signature of  OIB + 'dd.MM.yyyy HH:mm:ss' + receipt number + premises
 *    mark + device mark + total ('1245.56', decimal point), UTF-8.
 *  - The request (RacunZahtjev, namespace http://www.apis-it.hr/fin/2012/types/f73)
 *    is signed with XML-DSig: exclusive C14N, rsa-sha256, digest sha256,
 *    enveloped signature over Id="RacunZahtjev" (section 7). SHA-1 and TLS 1.1
 *    are refused in test since 1.7.2026 and in production from 1.1.2027.
 *  - Test service: https://cistest.apis-it.hr:8449/FiskalizacijaServiceTest
 *    (section 6.1). Production is refused in this version.
 *  - An answer with a JIR is a fiscalised receipt. With no answer, the receipt
 *    (already given to the guest with its ZKI) is delivered again later with
 *    NakDost = true (subsequent delivery): status() does exactly that with
 *    the same number, time and ZKI, so it can never create a second receipt.
 *
 * Signing uses the restaurant's own certificate (FINA or another qualified
 * provider); its private key comes from Vault (or the venue agent), never
 * from the repository or the connector config.
 *
 * Verification of the wire details (read-only, 2026-11-30):
 *  - Primary: the v2.7 specification PDF, linked from Porezna's notice
 *    https://porezna-uprava.gov.hr/hr/obavijest-obveznicima-fiskalizacije-u-krajnjoj-potrosnji-tehnicka-unapredjenja-u-sustavu-fiskalizacije-u-krajnjoj-potrosnji/8769
 *    ("Tehnička specifikacija za korisnike", file "Fiskalizacija - Tehnicka specifikacija za
 *    korisnike_v2.7 (21.07.2026.).pdf", text extracted with pdftotext). Confirmed there: the namespace,
 *    the RacunZahtjev / RacunOdgovor / Greske / Greska element names (2.1, 9.3, 9.5), the ZKI
 *    (chapter 12: MD5 of the RSA-SHA256 signature), the XML signature URIs and the Reference URI
 *    (chapter 7), SOAP 1.1 document-literal over UTF-8 (3.3), the test URL (6.1), EchoRequest (2.4).
 *  - NOT in the specification: the SOAPAction strings. They follow a third-party copy of Porezna's
 *    WSDL (https://codeberg.org/alchemydoo/fiskal-hr, testdata/ws/wsdl/FiskalizacijaService.wsdl,
 *    read 2026-11-30; the repository calls it a demo WSDL updated 2026-01-08, so it predates v2.7).
 *    Porezna's own WSDL/XSD package for v2.7 was not reachable from the pages we could read. Until it
 *    is checked, the SOAPAction values stay UNVERIFIED against the primary source.
 */
import { md5Hex } from './md5.ts';
import {
  type AdapterDeps, type AdapterSettings, decimal2, failed, type FiscalAdapter, FiscalConfigError, fiscalHttp,
  type FiscalReceiptRequest, type FiscalResult, isLocalUrl, issued, lineTotalMinor, unknown,
} from './types.ts';

export const CIS_TEST_URL = 'https://cistest.apis-it.hr:8449/FiskalizacijaServiceTest';
export const CIS_NS = 'http://www.apis-it.hr/fin/2012/types/f73';
/**
 * SOAPAction values (UNVERIFIED against Porezna's own WSDL): the specification
 * does not print them. They match a third-party copy of the WSDL
 * (codeberg.org/alchemydoo/fiskal-hr, testdata/ws/wsdl/FiskalizacijaService.wsdl,
 * read 2026-11-30): <soap:operation soapAction=".../FiskalizacijaService/racuni"> and ".../echo".
 * Confirm against the WSDL in Porezna's technical package before any test-environment run.
 */
const SOAP_ACTION = 'http://e-porezna.porezna-uprava.hr/fiskalizacija/2012/services/FiskalizacijaService';
const DSIG_NS = 'http://www.w3.org/2000/09/xmldsig#';
export const ALG = {
  c14n: 'http://www.w3.org/2001/10/xml-exc-c14n#',
  signature: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256',
  digest: 'http://www.w3.org/2001/04/xmlenc#sha256',
  enveloped: 'http://www.w3.org/2000/09/xmldsig#enveloped-signature',
} as const;

/** What signs: the restaurant's certificate. */
export interface CisSigner {
  /** RSASSA-PKCS1-v1_5 with SHA-256 over the bytes. */
  sign(data: Uint8Array): Promise<Uint8Array>;
  /** The certificate, DER as base64 (X509Certificate). */
  certificateBase64: string;
  issuerName: string;
  serialNumber: string;
}

/** A signer from a PKCS#8 RSA private key (DER) held in Vault, through WebCrypto. */
export async function cisSignerFromPkcs8(pkcs8Der: Uint8Array, certificateBase64: string, issuerName: string, serialNumber: string): Promise<CisSigner> {
  const key = await crypto.subtle.importKey('pkcs8', pkcs8Der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  return {
    sign: async (data) => new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, data)),
    certificateBase64, issuerName, serialNumber,
  };
}

export interface CisConfig {
  oib: string;
  premises: string;
  device: string;
  operatorOib: string;
  inVat: boolean;
  /** 'P' numbering per premises, 'N' per device. */
  sequence: 'P' | 'N';
  endpoint: string;
}

export function cisConfig(config: Record<string, unknown>): CisConfig {
  const oib = String(config.oib ?? '');
  if (!/^[0-9]{11}$/.test(oib)) throw new FiscalConfigError('hr-cis needs the restaurant\'s OIB (11 digits) in config.oib');
  const premises = String(config.premises ?? '');
  if (!/^[0-9A-Za-z]{1,20}$/.test(premises)) throw new FiscalConfigError('hr-cis needs the premises mark (config.premises, up to 20 letters or digits)');
  const device = String(config.device ?? '');
  if (!/^[0-9]{1,20}$/.test(device)) throw new FiscalConfigError('hr-cis needs the device mark (config.device, digits)');
  const operatorOib = String(config.operator_oib ?? oib);
  if (!/^[0-9]{11}$/.test(operatorOib)) throw new FiscalConfigError('config.operator_oib must be 11 digits');
  const endpoint = String(config.endpoint ?? CIS_TEST_URL);
  if (endpoint !== CIS_TEST_URL && !isLocalUrl(endpoint)) {
    throw new FiscalConfigError('hr-cis talks only to the CIS test service in this version');
  }
  return {
    oib, premises, device, operatorOib, endpoint,
    inVat: config.in_vat !== false,
    sequence: config.sequence === 'N' ? 'N' : 'P',
  };
}

// ------------------------------------------------------------------- time

interface Parts { yyyy: string; MM: string; dd: string; HH: string; mm: string; ss: string }
/** Wall-clock time in Zagreb, where the receipt is issued. */
export function zagrebParts(iso: string): Parts {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Zagreb', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const p = Object.fromEntries(f.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { yyyy: p.year, MM: p.month, dd: p.day, HH: p.hour, mm: p.minute, ss: p.second };
}
const xmlTime = (p: Parts) => `${p.dd}.${p.MM}.${p.yyyy}T${p.HH}:${p.mm}:${p.ss}`;
const zkiTime = (p: Parts) => `${p.dd}.${p.MM}.${p.yyyy} ${p.HH}:${p.mm}:${p.ss}`;

// -------------------------------------------------------------------- ZKI

const utf8 = (s: string) => new TextEncoder().encode(s);
const b64 = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

/** The issuer's protective code (ZKI), chapter 12 of the specification. */
export async function zki(signer: CisSigner, f: { oib: string; issuedAt: string; number: string; premises: string; device: string; total: string }): Promise<string> {
  const text = f.oib + zkiTime(zagrebParts(f.issuedAt)) + f.number + f.premises + f.device + f.total;
  return md5Hex(await signer.sign(utf8(text)));
}

// -------------------------------------------------------------------- XML

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#xD;');
const el = (name: string, body: string) => `<tns:${name}>${body}</tns:${name}>`;

export interface CisReceipt {
  messageId: string;
  issuedAt: string;
  number: string;
  zki: string;
  total: string;
  subsequent: boolean;
}

/** VAT groups (rate, base, tax) from lines priced with VAT, to the cent per group. */
export function vatGroups(req: FiscalReceiptRequest, sign: 1 | -1): { rate: string; base: string; tax: string }[] {
  const byRate = new Map<number, number>();
  for (const l of req.lines) byRate.set(l.tax_rate_bp, (byRate.get(l.tax_rate_bp) ?? 0) + lineTotalMinor(l));
  return [...byRate.entries()].sort((a, b) => b[0] - a[0]).map(([bp, gross]) => {
    const base = Math.round((gross * 10000) / (10000 + bp));
    return { rate: decimal2(bp), base: decimal2(sign * base), tax: decimal2(sign * (gross - base)) };
  });
}

/** The CIS payment code of the methods the till records that have one. A method not listed has none: it is refused (never coded 'O' by default). */
const CIS_MARK: Partial<Record<string, 'G' | 'K' | 'T'>> = { cash: 'G', pos_terminal: 'K', card_online: 'K', bank_transfer: 'T' };

/** The first payment method of the receipt that has no CIS code (a voucher, a sale on account, a method not known yet), or null. */
export function unmappedPaymentMethod(req: FiscalReceiptRequest): string | null {
  for (const p of req.payments) if (!CIS_MARK[p.method]) return String(p.method);
  return null;
}

/** NacinPlac of a receipt whose methods all have a code; 'O' only for a receipt that mixes mapped methods. */
export function paymentMark(req: FiscalReceiptRequest): 'G' | 'K' | 'T' | 'O' {
  const marks = new Set(req.payments.map((p) => CIS_MARK[p.method]));
  if (marks.size !== 1) return 'O';
  const [m] = [...marks];
  return m ?? 'O';
}

/** RacunZahtjev in canonical (exclusive C14N) form, without its signature. */
export function racunZahtjev(cfg: CisConfig, req: FiscalReceiptRequest, r: CisReceipt): string {
  const sign: 1 | -1 = req.kind === 'refund' ? -1 : 1;
  const t = zagrebParts(r.issuedAt);
  const pdv = cfg.inVat
    ? el('Pdv', vatGroups(req, sign).map((g) => el('Porez', el('Stopa', g.rate) + el('Osnovica', g.base) + el('Iznos', g.tax))).join(''))
    : '';
  const racun = el('Oib', cfg.oib) + el('USustPdv', String(cfg.inVat)) + el('DatVrijeme', xmlTime(t)) + el('OznSlijed', cfg.sequence)
    + el('BrRac', el('BrOznRac', esc(r.number)) + el('OznPosPr', esc(cfg.premises)) + el('OznNapUr', esc(cfg.device)))
    + pdv + el('IznosUkupno', r.total) + el('NacinPlac', paymentMark(req)) + el('OibOper', cfg.operatorOib)
    + el('ZastKod', r.zki) + el('NakDost', String(r.subsequent));
  const now = zagrebParts(new Date().toISOString());
  return `<tns:RacunZahtjev xmlns:tns="${CIS_NS}" Id="RacunZahtjev">`
    + el('Zaglavlje', el('IdPoruke', r.messageId) + el('DatumVrijeme', xmlTime(now)))
    + el('Racun', racun)
    + `</tns:RacunZahtjev>`;
}

async function sha256b64(s: string): Promise<string> {
  return b64(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(s))));
}

/** SignedInfo in canonical form (as the verifier recomputes it, with its namespace). */
export function signedInfo(digestB64: string): string {
  return `<SignedInfo xmlns="${DSIG_NS}">`
    + `<CanonicalizationMethod Algorithm="${ALG.c14n}"></CanonicalizationMethod>`
    + `<SignatureMethod Algorithm="${ALG.signature}"></SignatureMethod>`
    + `<Reference URI="#RacunZahtjev"><Transforms>`
    + `<Transform Algorithm="${ALG.enveloped}"></Transform><Transform Algorithm="${ALG.c14n}"></Transform>`
    + `</Transforms><DigestMethod Algorithm="${ALG.digest}"></DigestMethod><DigestValue>${digestB64}</DigestValue></Reference>`
    + `</SignedInfo>`;
}

/** The signed request, ready for the SOAP body. */
export async function signRacunZahtjev(unsigned: string, signer: CisSigner): Promise<string> {
  const digest = await sha256b64(unsigned);
  const si = signedInfo(digest);
  const value = b64(await signer.sign(utf8(si)));
  const signature = `<Signature xmlns="${DSIG_NS}">${si.replace(` xmlns="${DSIG_NS}"`, '')}`
    + `<SignatureValue>${value}</SignatureValue><KeyInfo><X509Data><X509Certificate>${signer.certificateBase64}</X509Certificate>`
    + `<X509IssuerSerial><X509IssuerName>${esc(signer.issuerName)}</X509IssuerName>`
    + `<X509SerialNumber>${esc(signer.serialNumber)}</X509SerialNumber></X509IssuerSerial></X509Data></KeyInfo></Signature>`;
  return unsigned.replace(/<\/tns:RacunZahtjev>$/, `${signature}</tns:RacunZahtjev>`);
}

export const soapEnvelope = (body: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body>${body}</soapenv:Body></soapenv:Envelope>`;

/** JIR, or the service's error codes, from the answer. */
export function parseCisAnswer(xml: string): { jir: string } | { errors: { code: string; message: string }[] } | null {
  const jir = /<(?:[\w-]+:)?Jir>\s*([0-9a-fA-F-]{36})\s*<\//.exec(xml);
  if (jir) return { jir: jir[1] };
  const codes = [...xml.matchAll(/<(?:[\w-]+:)?SifraGreske>([^<]+)<\/(?:[\w-]+:)?SifraGreske>\s*<(?:[\w-]+:)?PorukaGreske>([^<]*)</g)];
  if (codes.length) return { errors: codes.map((m) => ({ code: m[1].trim(), message: m[2].trim() })) };
  return null;
}

/** The link printed as the receipt's QR code (section 2.7). */
export function verificationUrl(jir: string, issuedAt: string, totalMinor: number): string {
  const t = zagrebParts(issuedAt);
  return `https://porezna.gov.hr/rn?jir=${jir}&datv=${t.yyyy}${t.MM}${t.dd}_${t.HH}${t.mm}&izn=${totalMinor}`;
}

export interface CisOptions {
  signer: CisSigner;
  /** The request a document was issued with (status() re-delivers exactly that receipt). */
  requestFor?: (idempotencyKey: string) => FiscalReceiptRequest | undefined;
  /** A message id per send (tests pass a fixed one). */
  newMessageId?: () => string;
}

export function createCisAdapter(settings: AdapterSettings, deps: AdapterDeps, opts: CisOptions): FiscalAdapter {
  if (settings.jurisdiction !== 'hr') throw new FiscalConfigError('hr-cis is for restaurants in Croatia');
  if (!settings.flag_enabled) throw new FiscalConfigError('hr-cis is locked: the fiscal.hr flag is off');
  if (settings.config.environment !== 'test') throw new FiscalConfigError('hr-cis runs against the CIS test service only in this version');
  const cfg = cisConfig(settings.config);
  const newId = opts.newMessageId ?? (() => crypto.randomUUID());

  async function send(req: FiscalReceiptRequest, subsequent: boolean): Promise<FiscalResult> {
    const seq = (req as FiscalReceiptRequest & { sequence_no?: number }).sequence_no;
    if (!Number.isInteger(seq) || (seq as number) < 1) return failed('The receipt has no sequence number', false);
    if (req.lines.length === 0) return failed('The receipt has no lines', false);
    const noCode = unmappedPaymentMethod(req);
    if (noCode) return failed(`CIS has no payment code set for "${noCode}" (cash, card and transfer only): the receipt was not sent`, false, 'data');
    const totalMinor = (req.kind === 'refund' ? -1 : 1) * req.lines.reduce((s, l) => s + lineTotalMinor(l), 0);
    const number = String(seq);
    const total = decimal2(totalMinor);
    const code = await zki(opts.signer, { oib: cfg.oib, issuedAt: req.issued_at, number, premises: cfg.premises, device: cfg.device, total });
    const unsigned = racunZahtjev(cfg, req, { messageId: newId(), issuedAt: req.issued_at, number, zki: code, total, subsequent });
    const body = soapEnvelope(await signRacunZahtjev(unsigned, opts.signer));
    const res = await fiscalHttp(deps, cfg.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `${SOAP_ACTION}/racuni` },
      body,
    });
    if (res.kind === 'not_sent') return failed(res.error, true);
    if (res.kind === 'unknown') return unknown(res.error);
    const answer = parseCisAnswer(res.text);
    if (answer && 'jir' in answer) {
      const receipt = `${number}/${cfg.premises}/${cfg.device}`;
      return issued(receipt, { jir: answer.jir, zki: code, subsequent }, { verification_url: verificationUrl(answer.jir, req.issued_at, totalMinor) });
    }
    if (answer && 'errors' in answer) {
      const msg = answer.errors.map((e) => `${e.code} ${e.message}`).join('; ');
      // s006 is the service's own failure: no JIR was given, so the same receipt may be delivered again.
      return failed(msg, answer.errors.every((e) => e.code === 's006'));
    }
    return res.status >= 500 ? unknown(`CIS answered ${res.status} without a JIR`) : failed(`CIS answered ${res.status} without a JIR`, false);
  }

  return {
    id: 'hr-cis',
    jurisdictions: ['hr'],
    runsIn: 'cloud',
    issue: (req) => send(req, false),
    async status(key) {
      const req = opts.requestFor?.(key);
      if (!req) return unknown('The original receipt is not at hand to deliver again');
      // Subsequent delivery of the same receipt (same number, time and ZKI), as the specification prescribes.
      return send(req, true);
    },
    async health() {
      const echo = `<tns:EchoRequest xmlns:tns="${CIS_NS}">tirumi</tns:EchoRequest>`;
      const res = await fiscalHttp(deps, cfg.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: `${SOAP_ACTION}/echo` },
        body: soapEnvelope(echo),
      });
      return res.kind === 'response' && res.status === 200 && res.text.includes('tirumi')
        ? { ok: true }
        : { ok: false, detail: res.kind === 'response' ? `HTTP ${res.status}` : res.error };
    },
  };
}
