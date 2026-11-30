/**
 * `ba-fbih-tring`: Federation of BiH, through Tring.Fiscal.Server (XML over
 * HTTP POST). Runs in the venue agent.
 *
 * LEGAL LINE. Nothing in tirumi issues FBiH fiscal receipts. This adapter
 * exists so the Tring route can be rehearsed against Tring.Fiscal.Server with
 * `Emulator = True` (the server then answers without sending commands to any
 * device) once a Porezna uprava opinion is on file (till-legal-routes.md
 * section 7). It stays locked until then: createTringAdapter() throws a
 * FiscalConfigError unless ALL of these hold:
 *   - settings.jurisdiction === 'ba-fbih'
 *   - settings.flag_enabled === true (the venue_features flag is on)
 *   - settings.legal_opinion_ref is a non-empty string (the opinion on file)
 *   - settings.config.emulator === true (never a live device in phase 1)
 *   - the base URL is the venue's own machine (isLocalUrl)
 * Test documents may be made only before a device is fiscalised (Pravilnik
 * Art 25(h)); never point this at a venue's live device.
 *
 * Protocol (Tring integration manual "Integracija softverskih rjesenja sa
 * Tring fiskalnim uredjajima", sections 6.1.3 and 7): POST the XML command to
 * http://localhost:8085/<command>, Content-Type text/xml; the answer is a
 * KasaOdgovor XML. Dialect notes:
 *  - Inicijalizacija is the mandatory first command (operator 0, password "0"
 *    by default). The operator password is a device secret: it comes from the
 *    `secrets` argument, defaulting to the manual's "0" (the emulator's).
 *  - Money is a decimal with a point ("10.33"); Rabat is a PERCENT (0 to
 *    99.99), not an amount. tirumi's discount is an amount on the line, so a
 *    discount that cannot be written as a percentage to the cent is refused
 *    rather than rounded (the receipt total would drift from the payment).
 *  - Payment names are case sensitive: Gotovina, Cek, Kartica, Virman.
 *  - A refund (StampatiReklamiraniRacun) carries the number of the original
 *    receipt in BrojRacuna; its VrstePlacanja are treated as customer
 *    surcharges, and the money goes back in cash only (manual 7.4). tirumi
 *    therefore sends no payments on a refund.
 *  - One writer only: one Tring.Fiscal.Server per device and one client at a
 *    time. Calls of one adapter are serialised.
 *
 * status(): the manual has NO lookup of a command by its request number, so
 * status() cannot resolve anything. It returns `unknown` and tells staff to
 * compare with the device journal (the server logs commands and answers to
 * log.txt when SprematiLogove = True; BrojZahtjeva, which the answer echoes,
 * is the key to look for). An `unknown` outcome is therefore resolved by a
 * person, never by sending the receipt again.
 *
 * health(): GET <base>/test (manual section 5). Against a real device this
 * prints a non-fiscal slip; with Emulator = True nothing is printed.
 *
 * Command map (research rss-fiscal-and-makers.md section 5.3, "the Tring adapter
 * as the template"; the right-hand column says what THIS skeleton does):
 *
 * | Need                          | Command / behaviour                                   | Manual  | Here            |
 * |-------------------------------|-------------------------------------------------------|---------|-----------------|
 * | Log in                        | Inicijalizacija at login (operator 0 writes articles) | 7.1     | yes, lazily     |
 * | Article sync (PLU database)   | CitajArtikle / UpisiArtikle; MenadzmentBazeArtikala,  | 4, 7.2  | no: the server  |
 * |                               | ValidacijaArtikalaPrijeProdaje; refuse sale on mismatch|        | manages articles|
 * | Receipt, buyer, payment type  | StampatiFiskalniRacun, number stored on our side      | 7.3     | yes             |
 * | Storno / refund               | StampatiReklamiraniRacun with BrojRacuna              | 7.4     | yes             |
 * | Cash in / out                 | UnosNovca, PovratNovca                                | 7.5     | no              |
 * | X, Z, periodic reports        | StampatiPresjekStanja, StampatiDnevniIzvjestaj,       | 7.6     | no (412 is      |
 * |                               | StampatiPeriodicniIzvjestaj; Z when 412 says required |         | reported)       |
 * | Block sales: paper, failure   | errors 503/616 no paper, 400 link down, 527 terminal, | 8       | yes, as failed  |
 * |                               | 529 journal full, 514 daily total -> hard block       |         | results         |
 * | Non-fiscal text, duplicates   | StampatiNefiskalniTekst, duplicate commands           | 7.7-7.8 | no              |
 * | On-screen follow-up           | every call logged and shown in the waiter/till view   | Art 25  | agent journal   |
 * | One writer only               | one server per device, one client at a time           | Art 24  | serialised      |
 * | Test documents                | only on an emulator server or an unfiscalised device  | 4       | enforced        |
 *
 * How a Greska answer becomes a FiscalResult (the device answered, so the
 * command was read; the driver cancels a receipt that fails while printing):
 *  - 400 (printer link down) and 401/655 (operator not logged in): failed,
 *    retryable. Nothing reached the printer; a 401/655 is answered once by a
 *    new Inicijalizacija and one resend inside this call.
 *  - every other code (503/616 no paper, 527 terminal, 529 journal full, 412 Z
 *    report required, 514 daily total, 510 undefined article, ...): failed,
 *    NOT retryable. Staff must act first; a blind retry would only repeat it.
 *  - 499 and 507 (Nepoznata greska) or a Greska without any code: unknown. The
 *    device cannot say whether it printed.
 *  - a timeout or reset after the command was sent, a 5xx, an unreadable
 *    answer, or OK without BrojFiskalnogRacuna: unknown.
 *  - a refused connection: failed, retryable (nothing was sent).
 */
import {
  type AdapterDeps, type AdapterSettings, type FiscalAdapter, type FiscalReceiptLine, type FiscalReceiptRequest, type FiscalResult,
  decimal2, failed, FiscalConfigError, fiscalHttp, isLocalUrl, issued, lineTotalMinor, type PaymentMethod, unknown as unknownResult,
} from './types.ts';

/** The operator password of the device (the manual's default, "0", is the emulator's). */
export interface TringSecrets { operator_password?: string }

export const TRING_DEFAULT_BASE_URL = 'http://localhost:8085';

/** Tring's tax groups for a VAT payer (manual 7.2): E 17 %, K 0 % (exempt). A is 0 % for businesses outside VAT. */
const DEFAULT_TAX_GROUPS: Record<string, string> = { '1700': 'E', '0': 'K' };

const XML_HEAD = '<?xml version="1.0" encoding="utf-8"?>';
const XML_NS = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema"';

/** Codes after which nothing reached the printer and a retry is the right thing. */
const RETRYABLE_CODES = new Set([400, 401, 655]);
const NOT_LOGGED_IN_CODES = new Set([401, 655]);
/** "Nepoznata greska": the device cannot say whether it printed. */
const AMBIGUOUS_CODES = new Set([499, 507]);

// ------------------------------------------------------------------ answer

export interface KasaOdgovor {
  /** VrstaOdgovora: 'OK' or 'Greska' (anything else is kept as sent). */
  kind: string;
  answers: { name: string; value: string }[];
  /** BrojZahtjeva, echoed (not always the one we sent: the manual's examples differ). */
  requestNo: string | null;
}

const unescapeXml = (s: string): string =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/**
 * Read a KasaOdgovor. A small reader for this one shape (no DOM parser exists
 * in every runtime this file runs in); null when the text is not one.
 */
export function parseKasaOdgovor(xml: string): KasaOdgovor | null {
  if (!/<KasaOdgovor[\s>]/.test(xml)) return null;
  const kind = /<VrstaOdgovora>([\s\S]*?)<\/VrstaOdgovora>/.exec(xml)?.[1]?.trim();
  if (!kind) return null;
  const answers: { name: string; value: string }[] = [];
  for (const m of xml.matchAll(/<Odgovor>([\s\S]*?)<\/Odgovor>/g)) {
    const body = m[1];
    const name = /<Naziv>([\s\S]*?)<\/Naziv>/.exec(body)?.[1] ?? '';
    const value = /<Vrijednost\b[^>]*?(?:\/>|>([\s\S]*?)<\/Vrijednost>)/.exec(body)?.[1] ?? '';
    answers.push({ name: unescapeXml(name.trim()), value: unescapeXml(value.trim()) });
  }
  const requestNo = /<BrojZahtjeva>([\s\S]*?)<\/BrojZahtjeva>/.exec(xml)?.[1]?.trim() ?? null;
  return { kind, answers, requestNo };
}

/** What the adapter makes of an answer to a receipt command. `notLoggedIn` asks the caller to log in again. */
function answerToResult(a: KasaOdgovor, requestNo: number): { result: FiscalResult; notLoggedIn?: boolean } {
  if (a.kind === 'OK') {
    const number = a.answers.find((x) => x.name === 'BrojFiskalnogRacuna')?.value;
    if (!number) {
      return { result: unknownResult(`The device answered OK without a receipt number (request ${requestNo}); compare with the device journal`) };
    }
    const pick = (n: string) => a.answers.find((x) => x.name === n)?.value ?? null;
    return {
      result: issued(number, {
        number,
        date: pick('DatumFiskalnogRacuna'),
        time: pick('VrijemeFiskalnogRacuna'),
        amount: pick('IznosFiskalnogRacuna'),
        request_no: requestNo,
      }),
    };
  }
  if (a.kind === 'Greska') {
    const codes = a.answers.map((x) => Number(x.value)).filter((n) => Number.isInteger(n));
    const text = a.answers.map((x) => `${x.name || 'Greska'} (${x.value})`).join(', ');
    if (codes.length === 0 || codes.some((c) => AMBIGUOUS_CODES.has(c))) {
      return { result: unknownResult(`The device reported an error it cannot explain${text ? `: ${text}` : ''} (request ${requestNo}); it may or may not have printed, compare with the device journal`) };
    }
    return {
      result: failed(`Tring error ${text}`, codes.every((c) => RETRYABLE_CODES.has(c))),
      notLoggedIn: codes.some((c) => NOT_LOGGED_IN_CODES.has(c)),
    };
  }
  return { result: unknownResult(`Unexpected answer type "${a.kind}" (request ${requestNo}); compare with the device journal`) };
}

// ----------------------------------------------------------------- request

/** FNV-1a, 32 bit: a stable number from a string (request numbers, article codes). */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** BrojZahtjeva: a number below 2^31 derived from our idempotency key, so a request can be found again in the server log. */
export const tringRequestNo = (idempotencyKey: string): number => fnv1a(idempotencyKey) % 2_147_483_647;

/** Escape text for an XML element, dropping characters XML 1.0 cannot carry. */
const esc = (s: string): string =>
  [...s].map((ch) => {
    const c = ch.codePointAt(0) as number;
    return (c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) || c === 0x7f ? ' ' : ch;
  }).join('')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** Quantity with up to 3 decimals, trimmed ("2", "0.5", "1.125"). */
const quantityText = (q: number): string => String(Math.round(q * 1000) / 1000);

/** tirumi's payment methods as Tring's case-sensitive names; null when the device has no equivalent. */
function tringPayment(m: PaymentMethod): string | null {
  switch (m) {
    case 'cash': return 'Gotovina';
    case 'pos_terminal':
    case 'card_online': return 'Kartica';
    case 'bank_transfer': return 'Virman';
    default: return null;
  }
}

/**
 * A line discount (an amount) as Tring's Rabat (a percent with 2 decimals),
 * or null when it cannot be written that way to the cent.
 */
function rabatPercent(l: FiscalReceiptLine): string | null {
  const gross = Math.round(l.unit_price_minor * l.quantity);
  const discount = l.discount_minor || 0;
  if (discount === 0) return '0';
  if (discount < 0 || gross <= 0 || discount >= gross) return null;
  const bp = Math.round((discount * 10000) / gross); // hundredths of a percent
  if (bp < 1 || bp > 9999) return null;
  // The device computes the line total from the percentage; it must equal ours.
  if (Math.round((gross * (10000 - bp)) / 10000) !== gross - discount) return null;
  return decimal2(bp);
}

interface TringOptions {
  taxGroups: Map<number, string>;
  unit: string;
  note: string;
  nameMax: number;
  maxLines: number;
}

type Built = { ok: true; command: string; xml: string; requestNo: number; warnings: string[] } | { ok: false; error: string };

/** Our request as a StampatiFiskalniRacun / StampatiReklamiraniRacun command, or the reason it cannot be sent. */
function buildReceiptXml(req: FiscalReceiptRequest, o: TringOptions): Built {
  if (req.lines.length === 0) return { ok: false, error: 'The receipt has no lines' };
  if (req.lines.length > o.maxLines) return { ok: false, error: `The receipt has ${req.lines.length} lines; the device takes at most ${o.maxLines}` };
  const refund = req.kind === 'refund';
  if (refund && !/^\d+$/.test(req.refund_of_receipt ?? '')) {
    return { ok: false, error: 'A refund needs the number of the original fiscal receipt (digits) in refund_of_receipt' };
  }

  const items: string[] = [];
  for (const l of req.lines) {
    const group = l.tax_label && /^[A-Z]$/.test(l.tax_label) ? l.tax_label : o.taxGroups.get(l.tax_rate_bp);
    if (!group) return { ok: false, error: `No Tring tax group for ${l.tax_rate_bp / 100} % (line "${l.name}"); set config.tax_groups` };
    if (!(l.unit_price_minor >= 1 && l.unit_price_minor <= 999_999_999)) {
      return { ok: false, error: `Line "${l.name}" has a price outside 0.01 to 9999999.99` };
    }
    if (!(l.quantity >= 0.01 && l.quantity <= 999_999.999)) {
      return { ok: false, error: `Line "${l.name}" has a quantity outside 0.01 to 999999.999` };
    }
    const rabat = rabatPercent(l);
    if (rabat === null) {
      return { ok: false, error: `The discount on line "${l.name}" cannot be written as a percentage to the cent; the device would print a different total` };
    }
    const sifra = l.gtin && /^\d{1,50}$/.test(l.gtin) ? l.gtin : String(fnv1a(`${l.name}|${group}`));
    const naziv = [...l.name].slice(0, o.nameMax).join('');
    items.push(
      '<RacunStavka><artikal>'
      + `<Sifra>${esc(sifra)}</Sifra><Naziv>${esc(naziv)}</Naziv>${o.unit ? `<JM>${esc(o.unit)}</JM>` : '<JM />'}`
      + `<Cijena>${decimal2(l.unit_price_minor)}</Cijena><Stopa>${group}</Stopa><Grupa>0</Grupa><PLU>0</PLU>`
      + `</artikal><Kolicina>${quantityText(l.quantity)}</Kolicina><Rabat>${rabat}</Rabat></RacunStavka>`,
    );
  }

  const total = req.lines.reduce((s, l) => s + lineTotalMinor(l), 0);
  const paid = req.payments.reduce((s, p) => s + p.amount_minor, 0);
  if (total !== paid) return { ok: false, error: `Lines come to ${decimal2(total)} but payments to ${decimal2(paid)}` };

  let payments = '<VrstePlacanja />';
  if (!refund) {
    const rows: string[] = [];
    for (const p of req.payments) {
      const name = tringPayment(p.method);
      if (!name) return { ok: false, error: `Tring has no payment type for "${p.method}" (Gotovina, Cek, Kartica, Virman only)` };
      // An amount of 0 means "the whole rest" to Tring; never send it by accident.
      if (!(p.amount_minor > 0)) return { ok: false, error: 'A payment amount must be above zero' };
      rows.push(`<VrstaPlacanja><Oznaka>${name}</Oznaka><Iznos>${decimal2(p.amount_minor)}</Iznos></VrstaPlacanja>`);
    }
    payments = `<VrstePlacanja>${rows.join('')}</VrstePlacanja>`;
  }

  const warnings: string[] = [];
  let buyer = '';
  if (req.buyer_tax_id) {
    if (/^\d{13}$/.test(req.buyer_tax_id)) buyer = `<Kupac><IDbroj>${req.buyer_tax_id}</IDbroj></Kupac>`;
    // The driver itself leaves out a buyer whose identification number is wrong (manual 7.3 g).
    else warnings.push('buyer_tax_id is not 13 digits; the receipt was sent without a buyer');
  }

  const requestNo = tringRequestNo(req.idempotency_key);
  const xml = XML_HEAD
    + `<RacunZahtjev ${XML_NS}><BrojZahtjeva>${requestNo}</BrojZahtjeva><VrstaZahtjeva>${refund ? 2 : 0}</VrstaZahtjeva>`
    + `<NoviObjekat>${buyer}<StavkeRacuna>${items.join('')}</StavkeRacuna>${payments}`
    + `${o.note ? `<Napomena>${esc(o.note)}</Napomena>` : '<Napomena />'}`
    + `<BrojRacuna>${refund ? req.refund_of_receipt : 0}</BrojRacuna></NoviObjekat></RacunZahtjev>`;
  return { ok: true, command: refund ? 'stampatireklamiraniracun' : 'stampatifiskalniracun', xml, requestNo, warnings };
}

// ----------------------------------------------------------------- adapter

function taxGroupsFrom(v: unknown): Map<number, string> {
  const out = new Map<number, string>();
  for (const [k, g] of Object.entries(DEFAULT_TAX_GROUPS)) out.set(Number(k), g);
  if (v === undefined || v === null) return out;
  if (typeof v !== 'object' || Array.isArray(v)) throw new FiscalConfigError('ba-fbih-tring: config.tax_groups must be an object of rate (basis points) to group letter');
  for (const [k, g] of Object.entries(v as Record<string, unknown>)) {
    const bp = Number(k);
    if (!Number.isInteger(bp) || bp < 0 || typeof g !== 'string' || !/^[A-Z]$/.test(g)) {
      throw new FiscalConfigError(`ba-fbih-tring: config.tax_groups entry "${k}" must map a rate in basis points to one capital letter`);
    }
    out.set(bp, g);
  }
  return out;
}

/**
 * Emulator-only. Throws FiscalConfigError unless every condition in the
 * header comment holds.
 */
export function createTringAdapter(settings: AdapterSettings, deps: AdapterDeps, secrets: TringSecrets = {}): FiscalAdapter {
  if (settings.jurisdiction !== 'ba-fbih') {
    throw new FiscalConfigError(`ba-fbih-tring serves the Federation of BiH (ba-fbih) only, not "${settings.jurisdiction}"`);
  }
  if (settings.flag_enabled !== true) {
    throw new FiscalConfigError('ba-fbih-tring is locked: its venue_features flag is off');
  }
  if (typeof settings.legal_opinion_ref !== 'string' || settings.legal_opinion_ref.trim() === '') {
    throw new FiscalConfigError('ba-fbih-tring is locked until a Porezna uprava opinion is on file (legal_opinion_ref)');
  }
  const cfg = settings.config ?? {};
  if (cfg.emulator !== true) {
    throw new FiscalConfigError('ba-fbih-tring runs against Tring.Fiscal.Server with Emulator = True only in phase 1 (config.emulator must be true)');
  }
  const base = (typeof cfg.base_url === 'string' && cfg.base_url ? cfg.base_url : TRING_DEFAULT_BASE_URL).replace(/\/+$/, '');
  if (!isLocalUrl(base)) {
    throw new FiscalConfigError(`ba-fbih-tring only talks to Tring.Fiscal.Server on the venue's own machine; "${base}" is not a local address`);
  }

  const operator = Number.isInteger(cfg.operator) && (cfg.operator as number) >= 0 ? (cfg.operator as number) : 0;
  const password = secrets.operator_password ?? '0';
  const options: TringOptions = {
    taxGroups: taxGroupsFrom(cfg.tax_groups),
    unit: typeof cfg.unit === 'string' ? cfg.unit : '',
    note: typeof cfg.note === 'string' ? cfg.note : '',
    nameMax: Number.isInteger(cfg.name_max) && (cfg.name_max as number) > 0 ? (cfg.name_max as number) : 32,
    maxLines: Number.isInteger(cfg.max_lines) && (cfg.max_lines as number) > 0 ? (cfg.max_lines as number) : 95,
  };

  const post = (command: string, xml: string) =>
    fiscalHttp(deps, `${base}/${command}`, { method: 'POST', headers: { 'Content-Type': 'text/xml' }, body: xml });

  // One writer only: the calls of this adapter run one after the other.
  let tail: Promise<unknown> = Promise.resolve();
  const exclusive = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(fn, fn);
    tail = run.catch(() => undefined);
    return run;
  };

  let loggedIn = false;

  /** Inicijalizacija, once per session. A failure here is a failed result with nothing sent for the receipt. */
  async function login(): Promise<FiscalResult | null> {
    if (loggedIn) return null;
    const xml = `${XML_HEAD}<Operator ${XML_NS}><BrojOperatora>${operator}</BrojOperatora><Lozinka>${esc(password)}</Lozinka></Operator>`;
    const r = await post('inicijalizacija', xml);
    if (r.kind === 'not_sent') return failed(`Tring.Fiscal.Server not reached; nothing was sent: ${r.error}`, true);
    if (r.kind === 'unknown') return failed(`Inicijalizacija got no answer (${r.error}); no receipt was sent`, true);
    if (r.status !== 200) return failed(`Inicijalizacija answered HTTP ${r.status}; no receipt was sent`, r.status >= 500);
    const a = parseKasaOdgovor(r.text);
    if (!a) return failed('Inicijalizacija got an unreadable answer; no receipt was sent', true);
    if (a.kind !== 'OK') {
      // Only a broken printer link (400) can clear by itself; a wrong operator or password cannot.
      const codes = a.answers.map((x) => Number(x.value)).filter((n) => Number.isInteger(n));
      const text = a.answers.map((x) => `${x.name || 'Greska'} (${x.value})`).join(', ');
      return failed(`Inicijalizacija was refused: ${text || a.kind}`, codes.length > 0 && codes.every((c) => c === 400));
    }
    loggedIn = true;
    return null;
  }

  /** Send one receipt command and read the answer. */
  async function submit(b: Extract<Built, { ok: true }>): Promise<{ result: FiscalResult; notLoggedIn?: boolean }> {
    const r = await post(b.command, b.xml);
    if (r.kind === 'not_sent') return { result: failed(`Tring.Fiscal.Server not reached; nothing was sent: ${r.error}`, true) };
    if (r.kind === 'unknown') {
      return { result: unknownResult(`No answer from Tring.Fiscal.Server after sending (${r.error}); the receipt may have printed (request ${b.requestNo}), compare with the device journal`) };
    }
    if (r.status >= 500) {
      return { result: unknownResult(`Tring.Fiscal.Server answered HTTP ${r.status} (request ${b.requestNo}); compare with the device journal`) };
    }
    if (r.status !== 200) return { result: failed(`Tring.Fiscal.Server refused the command (HTTP ${r.status})`, false) };
    const a = parseKasaOdgovor(r.text);
    if (!a) return { result: unknownResult(`Unreadable answer from Tring.Fiscal.Server (request ${b.requestNo}); compare with the device journal`) };
    return answerToResult(a, b.requestNo);
  }

  async function issueLocked(req: FiscalReceiptRequest): Promise<FiscalResult> {
    const built = buildReceiptXml(req, options);
    if ('error' in built) return failed(built.error, false);
    const early = await login();
    if (early) return early;

    let out = await submit(built);
    if (out.notLoggedIn) {
      // "Operator not logged in": the device refused, nothing printed. Log in again and resend once.
      loggedIn = false;
      const again = await login();
      if (again) return again;
      out = await submit(built);
    }
    if (out.result.status === 'issued' && built.warnings.length > 0) {
      const payload = out.result.payload as Record<string, unknown>;
      return { ...out.result, payload: { ...payload, warnings: built.warnings } };
    }
    return out.result;
  }

  return {
    id: 'ba-fbih-tring',
    jurisdictions: ['ba-fbih'],
    runsIn: 'agent',

    issue: (req) => exclusive(() => issueLocked(req)),

    async status(idempotencyKey): Promise<FiscalResult> {
      return unknownResult(
        `Tring.Fiscal.Server has no lookup of a receipt by request. Staff must compare with the device journal (the server log, log.txt, holds request number ${tringRequestNo(idempotencyKey)}) before anything is sent again.`,
      );
    },

    health: () => exclusive(async () => {
      const r = await fiscalHttp(deps, `${base}/test`, { method: 'GET' });
      if (r.kind !== 'response') return { ok: false, detail: `Tring.Fiscal.Server not reachable: ${r.error}` };
      return r.status === 200
        ? { ok: true, detail: 'Tring.Fiscal.Server answers (emulator)' }
        : { ok: false, detail: `Tring.Fiscal.Server /test answered HTTP ${r.status}` };
    }),
  };
}
