/**
 * `ba-fbih-tring`: Federation of BiH, through Tring.Fiscal.Server (XML over
 * HTTP POST). Runs in the venue agent.
 *
 * LEGAL LINE. Nothing in tirumi issues FBiH fiscal receipts. This adapter
 * exists so the Tring route can be rehearsed against Tring.Fiscal.Server with
 * `Emulator = True` (the server then answers without sending commands to any
 * device) once a Porezna uprava opinion is on file (research
 * fiscal-fbih-round2.md). It stays locked until then: createTringAdapter()
 * throws a FiscalConfigError unless ALL of these hold:
 *   - settings.jurisdiction === 'ba-fbih'
 *   - settings.flag_enabled === true (the venue_features flag is on)
 *   - settings.legal_opinion_ref is a non-empty string (the opinion on file)
 *   - settings.config.emulator === true (never a live device in phase 1)
 *   - the base URL is the venue's own machine (isLocalUrl)
 * Test documents may be made only before a device is fiscalised (Pravilnik
 * Art 25(h)); never point this at a venue's live device.
 *
 * What it does (every command is documented in docs/connectors/tring-fiscal.md
 * with the Tring manual section it comes from; gaps G1..G23 in
 * research-2026-11-30/fiscal-adapter-gaps.md):
 *  - receipts and refunds (StampatiFiskalniRacun / StampatiReklamiraniRacun),
 *  - a status read that never prints (OsnovneInformacije): the device's
 *    identity is compared with the connection before every receipt, and its
 *    counters are recorded before the receipt command so that an unknown
 *    outcome is settled by what the device did, never by sending again,
 *  - device commands: X / Z / periodic reports, cash in and out, duplicates,
 *    non-fiscal text, cancel an open receipt, read and write articles.
 *
 * Two device generations speak different dialects (config.generation):
 *  '3.4'  devices made 2012 to 2021 (Tring.Fiscal.Server 3.4.x; the 2010/11 manual)
 *  '3.5'  "kripto" devices from 07/2021 (server 3.5.x; programmer's manual v3.0.1)
 * Default '3.4': the venues of the till vendors tirumi replaces mostly have
 * the older devices.
 *
 * EVERYTHING HERE IS UNVERIFIED ON A DEVICE. It is written from Tring's
 * published documents and example files; the rehearsal script
 * (research-2026-11-30/tring-emulator-rehearsal.md) says what to run on the
 * emulator, and the rest needs an unfiscalised test device from Tring.
 *
 * Protocol facts that shape the code:
 *  - POST the XML command to http://localhost:8085/<command>, Content-Type
 *    text/xml; the answer is a KasaOdgovor (VrstaOdgovora OK, Greska or
 *    Upozorenje).
 *  - Inicijalizacija is "OBAVEZNA" on 3.4 and optional on 3.5. The operator
 *    password is a device secret: it comes from the `secrets` argument,
 *    defaulting to the manual's "0" (the emulator's).
 *  - Money is a decimal with a point ("10.33"); Rabat is a PERCENT (0 to 99.99
 *    on 3.4, 0 to 100.00 on 3.5), not an amount. A discount that cannot be
 *    written as a percentage to the cent is refused rather than rounded.
 *  - Payment names are case sensitive: Gotovina, Cek, Kartica, Virman.
 *    Vouchers are "Cek" (Pravilnik Art 8(d): kuponi, bonovi, interne kartice).
 *  - A 3.4 refund returns cash only; payments sent with it count as customer
 *    surcharges. A 3.5 refund may go back to card, cheque or transfer: send
 *    cash 0 and the other method as a negative amount.
 *  - One writer only: one Tring.Fiscal.Server per device and one client at a
 *    time. Calls of one adapter are serialised.
 */
import {
  answerValue, esc, fnv1a, type KasaOdgovor, operatorXml, parseArticles, parseKasaOdgovor, racunZahtjevXml,
  tringRequestNo, type TringGeneration, XML_HEAD, XML_NS, zahtjevXml,
} from './tring-xml.ts';
import { CATEGORY_HINT, classifyTringError } from './tring-errors.ts';
import {
  compareArticles, type ExpectedIdentity, identityMismatches, infoHasCounters, isProbe, judgeProbe, makeProbe, parseInfo, type Probe,
  receiptTotalMinor, taxMismatches, type TringInfo,
} from './tring-info.ts';
import {
  type AdapterDeps, type AdapterSettings, type DeviceCommand, type DeviceCommandResult, type FiscalAdapter,
  type FiscalErrorCategory, type FiscalReceiptLine, type FiscalReceiptRequest, type FiscalResult, FiscalConfigError, fiscalHttp,
  type IssueContext, isLocalUrl, issued, type PaymentMethod, type StatusContext, unknown as unknownResult, decimal2, failed,
} from './types.ts';

export { parseKasaOdgovor, tringRequestNo };
export type { KasaOdgovor, TringGeneration };

/** The operator password of the device (the manual's default, "0", is the emulator's). */
export interface TringSecrets { operator_password?: string }

export const TRING_DEFAULT_BASE_URL = 'http://localhost:8085';

// -------------------------------------------------------------- settings

/** What config means to this adapter, after validation. */
export interface TringOptions {
  generation: TringGeneration;
  /** Whether the venue is in the VAT system: true = groups E and K (and J, M), false = group A only (Pravilnik Art 7). */
  vatPayer: boolean | null;
  taxGroups: Map<number, string>;
  /** Longest name, including the unit and its slash. */
  nameMax: number;
  maxLines: number;
  /** Largest discount percent the device takes: 99.99 on 3.4, 100 on 3.5. */
  maxDiscountBp: number;
  note: string;
  printOperator: boolean;
  operator: number;
  identity: ExpectedIdentity | undefined;
  /** Record the device's counters before each receipt (needed to settle an unknown outcome by counting). */
  verifyCounters: boolean;
  /** Per-command path overrides (rehearsal findings): { info: 'oi' }. */
  paths: Record<string, string>;
}

/** Tring's tax group letters a VAT payer may use; A is for venues outside VAT. */
const VAT_PAYER_GROUPS = new Set(['E', 'K', 'J', 'M']);
const DEFAULT_TAX_GROUPS: Record<string, string> = { '1700': 'E', '0': 'K' };

function taxGroupsFrom(v: unknown): Map<number, string> {
  const out = new Map<number, string>();
  for (const [k, g] of Object.entries(DEFAULT_TAX_GROUPS)) out.set(Number(k), g);
  if (v === undefined || v === null) return out;
  if (typeof v !== 'object' || Array.isArray(v)) throw new FiscalConfigError('ba-fbih-tring: config.tax_groups must be an object of rate (basis points) to group letter');
  for (const [k, g] of Object.entries(v as Record<string, unknown>)) {
    const bp = Number(k);
    if (!Number.isInteger(bp) || bp < 0 || typeof g !== 'string' || !/^[JKEM]$/.test(g)) {
      throw new FiscalConfigError(`ba-fbih-tring: config.tax_groups entry "${k}" must map a rate in basis points to E, K, J or M (A is chosen by config.vat_payer = false)`);
    }
    out.set(bp, g);
  }
  return out;
}

export function tringOptionsFrom(cfg: Record<string, unknown>): TringOptions {
  const generation = cfg.generation === undefined ? '3.4' : cfg.generation;
  if (generation !== '3.4' && generation !== '3.5') throw new FiscalConfigError('ba-fbih-tring: config.generation must be "3.4" or "3.5"');
  const posInt = (v: unknown): number | null => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : null);
  const identityRaw = cfg.identity;
  let identity: ExpectedIdentity | undefined;
  if (identityRaw !== undefined && identityRaw !== null) {
    if (typeof identityRaw !== 'object' || Array.isArray(identityRaw)) throw new FiscalConfigError('ba-fbih-tring: config.identity must be an object (ibfm, jib, sale_point)');
    const i = identityRaw as Record<string, unknown>;
    identity = {
      ibfm: typeof i.ibfm === 'string' ? i.ibfm : undefined,
      jib: typeof i.jib === 'string' ? i.jib : undefined,
      sale_point: typeof i.sale_point === 'string' ? i.sale_point : undefined,
    };
  }
  const paths: Record<string, string> = {};
  if (cfg.paths && typeof cfg.paths === 'object' && !Array.isArray(cfg.paths)) {
    for (const [k, v] of Object.entries(cfg.paths as Record<string, unknown>)) if (typeof v === 'string' && /^[A-Za-z0-9._-]{1,60}$/.test(v)) paths[k] = v;
  }
  return {
    generation,
    vatPayer: typeof cfg.vat_payer === 'boolean' ? cfg.vat_payer : null,
    taxGroups: taxGroupsFrom(cfg.tax_groups),
    nameMax: posInt(cfg.name_max) ?? (generation === '3.5' ? 64 : 32),
    maxLines: posInt(cfg.max_lines) ?? (generation === '3.5' ? 1500 : 95),
    maxDiscountBp: generation === '3.5' ? 10000 : 9999,
    note: typeof cfg.note === 'string' ? cfg.note : '',
    printOperator: cfg.print_operator === true,
    operator: Number.isInteger(cfg.operator) && (cfg.operator as number) >= 0 ? (cfg.operator as number) : 0,
    identity,
    verifyCounters: cfg.verify_counters !== false,
    paths,
  };
}

// ------------------------------------------------------------------ paths

/** Command paths and request codes. UNVERIFIED where marked: the manuals give file names, the examples give codes. */
const PATH = {
  login: 'inicijalizacija',
  sale: 'stampatifiskalniracun',
  refund: 'stampatireklamiraniracun',
  x: 'stampatipresjekstanja',
  z: 'stampatidnevniizvjestaj',
  periodic: 'stampatiperiodicniizvjestaj',
  cashIn: 'unosnovca',
  cashOut: 'povratnovca',
  text: 'stampatinefiskalnidokument',
  cancel: 'prekiniracun',
  articlesWrite: 'upisiartikle',
  articlesRead: 'citajartikle',
  dupLast: 'duplikat',
  dupReceipt: 'stampatiduplikatfiskalnogracuna',
  dupRefund: 'stampatiduplikatreklamiranogracuna',
  dupDaily: 'stampatiduplikatdnevnogizvjestaja',
  dupX: 'stampatiduplikatpresjekastanja',
  dupPeriodic: 'stampatiduplikatperiodicnogizvjestaja',
} as const;
/** The status read is called "OsnovneInformacije" (v3.0.1) and "OstaleInformacije" (2010/11), file oi.xml: try each until one answers. */
const INFO_PATHS = ['ostaleinformacije', 'osnovneinformacije', 'oi'];

// ------------------------------------------------------------ mapping

/** tirumi's payment methods as Tring's case-sensitive names; null when the device has no equivalent. */
export function tringPayment(m: PaymentMethod): string | null {
  switch (m) {
    case 'cash': return 'Gotovina';
    case 'pos_terminal':
    case 'card_online': return 'Kartica';
    case 'bank_transfer': return 'Virman';
    // Pravilnik Art 8(d): "cek" for coupons, vouchers, internal cards and similar instruments.
    case 'voucher': return 'Cek';
    default: return null;
  }
}

const SIMPLE_DIGITS = /^\d{1,50}$/;
const quantityText = (q: number): string => String(Math.round(q * 1000) / 1000);

/**
 * A line discount (an amount) as Tring's Rabat (a percent with 2 decimals),
 * or null when it cannot be written that way to the cent within the
 * generation's limit.
 */
export function rabatPercent(l: FiscalReceiptLine, maxBp = 9999): string | null {
  const gross = Math.round(l.unit_price_minor * l.quantity);
  const discount = l.discount_minor || 0;
  if (discount === 0) return '0';
  if (discount < 0 || gross <= 0 || discount > gross) return null;
  const bp = Math.round((discount * 10000) / gross); // hundredths of a percent
  if (bp < 1 || bp > maxBp) return null;
  // The device computes the line total from the percentage; it must equal ours.
  if (Math.round((gross * (10000 - bp)) / 10000) !== gross - discount) return null;
  return decimal2(bp);
}

type BuiltOk = { ok: true; path: string; code: number; xml: string; requestNo: number; warnings: string[]; refund: boolean; totalMinor: number; groups: { name: string; group: string; tax_rate_bp: number }[] };
type Built = BuiltOk | { ok: false; error: string };
/** Type guards: the app's typecheck runs without strictNullChecks, where a boolean-literal union does not narrow by itself. */
const isBuilt = (b: Built): b is BuiltOk => b.ok === true;

/** Group letter for a line, or a reason it cannot be had. */
function groupFor(l: FiscalReceiptLine, o: TringOptions): { group: string } | { error: string } {
  if (o.vatPayer === false) {
    if (l.tax_rate_bp !== 0) return { error: `"${l.name}" has ${l.tax_rate_bp / 100} % VAT but this venue is outside the VAT system (config.vat_payer = false): the device prints group A (0 %) only. Set the dish's and the venue's default tax rate to 0` };
    return { group: 'A' };
  }
  if (l.tax_label && /^[A-Z]$/.test(l.tax_label)) {
    if (!VAT_PAYER_GROUPS.has(l.tax_label)) return { error: `Tax group "${l.tax_label}" is not one a VAT payer may use (E, K, J, M) (line "${l.name}")` };
    return { group: l.tax_label };
  }
  const g = o.taxGroups.get(l.tax_rate_bp);
  return g ? { group: g } : { error: `No Tring tax group for ${l.tax_rate_bp / 100} % (line "${l.name}"); set config.tax_groups` };
}

/** Our request as a StampatiFiskalniRacun / StampatiReklamiraniRacun command, or the reason it cannot be sent. */
export function buildReceiptXml(req: FiscalReceiptRequest, o: TringOptions): Built {
  if (o.vatPayer === null) return { ok: false, error: 'The connection does not say whether the venue is in the VAT system (config.vat_payer true or false): the tax group depends on it' };
  if (req.lines.length === 0) return { ok: false, error: 'The receipt has no lines' };
  if (req.lines.length > o.maxLines) return { ok: false, error: `The receipt has ${req.lines.length} lines; the device takes at most ${o.maxLines}` };
  const refund = req.kind === 'refund';
  if (refund && !/^\d+$/.test(req.refund_of_receipt ?? '')) {
    return { ok: false, error: 'A refund needs the number of the original fiscal receipt (digits) in refund_of_receipt' };
  }

  const warnings: string[] = [];
  const items: string[] = [];
  const groups: { name: string; group: string; tax_rate_bp: number }[] = [];
  const codesByName = new Map<string, string>();
  for (const l of req.lines) {
    const g = groupFor(l, o);
    if ('error' in g) return { ok: false, error: g.error };
    if (!(l.unit_price_minor >= 1 && l.unit_price_minor <= 999_999_999)) {
      return { ok: false, error: `Line "${l.name}" has a price outside 0.01 to 9999999.99` };
    }
    if (!(l.quantity >= 0.01 && l.quantity <= 999_999.999)) {
      return { ok: false, error: `Line "${l.name}" has a quantity outside 0.01 to 999999.999` };
    }
    const rabat = rabatPercent(l, o.maxDiscountBp);
    if (rabat === null) {
      const gross = Math.round(l.unit_price_minor * l.quantity);
      return {
        ok: false,
        error: (l.discount_minor || 0) >= gross && o.generation === '3.4'
          ? `"${l.name}" is discounted 100 %: a 3.4 device takes at most 99.99 %. Leave the line off the receipt (and note it in the till), or use a 3.5 device`
          : `The discount on line "${l.name}" cannot be written as a percentage to the cent; the device would print a different total`,
      };
    }
    let code: string;
    if (l.article_code && SIMPLE_DIGITS.test(l.article_code)) code = l.article_code;
    else if (l.gtin && SIMPLE_DIGITS.test(l.gtin)) code = l.gtin;
    else {
      // The old path: a hash of the name. It burns a new article whenever a name changes (G2): the request builder always gives a code.
      code = String(fnv1a(`${l.name}|${g.group}`));
      warnings.push(`no article_code for "${l.name}": used a hash of the name`);
    }
    const unit = l.unit && l.unit.length <= 2 ? l.unit : '';
    if (l.unit && !unit) warnings.push(`unit "${l.unit}" is longer than 2 characters and was left off`);
    const room = Math.max(1, o.nameMax - (unit ? unit.length + 1 : 0));
    const naziv = [...l.name].slice(0, room).join('');
    const clash = codesByName.get(naziv);
    if (clash !== undefined && clash !== code) warnings.push(`two different articles print as "${naziv}"`);
    codesByName.set(naziv, code);
    groups.push({ name: l.name, group: g.group, tax_rate_bp: l.tax_rate_bp });
    items.push(
      '<RacunStavka><artikal>'
      + `<Sifra>${esc(code)}</Sifra><Naziv>${esc(naziv)}</Naziv>${unit ? `<JM>${esc(unit)}</JM>` : '<JM />'}`
      + `<Cijena>${decimal2(l.unit_price_minor)}</Cijena><Stopa>${g.group}</Stopa><Grupa>0</Grupa><PLU>0</PLU>`
      + `</artikal><Kolicina>${quantityText(l.quantity)}</Kolicina><Rabat>${rabat}</Rabat></RacunStavka>`,
    );
  }

  const total = receiptTotalMinor(req);
  // Merge payments by Tring name (two cash payments are one row).
  const byName = new Map<string, number>();
  for (const p of req.payments) {
    const name = tringPayment(p.method);
    if (!name) return { ok: false, error: `Tring has no payment type for "${p.method}" (Gotovina, Cek, Kartica, Virman only)` };
    // An amount of 0 means "the whole rest" to Tring; never send it by accident.
    if (!(p.amount_minor > 0)) return { ok: false, error: 'A payment amount must be above zero' };
    byName.set(name, (byName.get(name) ?? 0) + p.amount_minor);
  }
  const paid = [...byName.values()].reduce((s, v) => s + v, 0);
  if (total !== paid) return { ok: false, error: `Lines come to ${decimal2(total)} but payments to ${decimal2(paid)}` };
  const nonCash = (byName.get('Kartica') ?? 0) + (byName.get('Cek') ?? 0);
  if (nonCash > total) return { ok: false, error: 'Card and cheque together cannot be more than the receipt (only cash gives change)' };

  let payments = '<VrstePlacanja />';
  if (!refund) {
    const rows = [...byName].map(([name, amount]) => `<VrstaPlacanja><Oznaka>${name}</Oznaka><Iznos>${decimal2(amount)}</Iznos></VrstaPlacanja>`);
    payments = `<VrstePlacanja>${rows.join('')}</VrstePlacanja>`;
  } else {
    const others = [...byName].filter(([name]) => name !== 'Gotovina');
    if (others.length > 0) {
      if (o.generation === '3.5') {
        // v3.0.1 7.4: cash is sent as 0, every other method as a negative amount.
        const rows = ['<VrstaPlacanja><Oznaka>Gotovina</Oznaka><Iznos>0</Iznos></VrstaPlacanja>',
          ...others.map(([name, amount]) => `<VrstaPlacanja><Oznaka>${name}</Oznaka><Iznos>-${decimal2(amount)}</Iznos></VrstaPlacanja>`)];
        payments = `<VrstePlacanja>${rows.join('')}</VrstePlacanja>`;
      } else {
        warnings.push(`a 3.4 device returns refunds in cash only: this refund (${others.map(([n]) => n).join(', ')}) is printed as a cash return; pay the guest back the same way and keep the device's cash balance in step (UnosNovca)`);
      }
    }
  }

  let buyer = '';
  const b = req.buyer ?? (req.buyer_tax_id ? { tax_id: req.buyer_tax_id } : undefined);
  if (b) {
    if (!/^\d{13}$/.test(b.tax_id)) {
      // The driver itself leaves out a buyer whose identification number is wrong (manual 7.3).
      warnings.push('buyer tax id is not 13 digits; the receipt was sent without a buyer');
    } else if (o.generation === '3.5' && !(b.name && b.address)) {
      return { ok: false, error: 'A 3.5 device needs at least the buyer\'s ID, name and address on a receipt with a buyer (v3.0.1 7.3: the first three Kupac rows are mandatory)' };
    } else {
      const part = (tag: string, v: string | undefined, max: number) => (v ? `<${tag}>${esc([...v].slice(0, max).join(''))}</${tag}>` : '');
      const cityMax = o.generation === '3.5' ? 39 : 26;
      const longMax = o.generation === '3.5' ? 44 : 32;
      buyer = `<Kupac><IDbroj>${b.tax_id}</IDbroj>${b.vat_id && /^\d{12}$/.test(b.vat_id) ? `<PDVbroj>${b.vat_id}</PDVbroj>` : ''}`
        + `${part('Naziv', b.name, longMax)}${part('Adresa', b.address, longMax)}`
        + `${b.postal_code && /^\d{5}$/.test(b.postal_code) ? `<PostanskiBroj>${b.postal_code}</PostanskiBroj>` : ''}${part('Grad', b.city, cityMax)}</Kupac>`;
    }
  }

  const noteLines = [o.note, req.note, o.printOperator && req.cashier_label ? `Operater: ${req.cashier_label}` : ''].filter((x): x is string => !!x);
  const napomena = noteLines.length > 0 ? `<Napomena>${esc(noteLines.join('\n'))}</Napomena>` : '<Napomena />';

  const requestNo = tringRequestNo(req.idempotency_key);
  // The 3.5 schema lists Datum (the example sends 0001-01-01T00:00:00, meaning "now"); the 2010/11 examples omit it.
  const datum = o.generation === '3.5' ? '<Datum>0001-01-01T00:00:00</Datum>' : '';
  const inner = `${datum}${buyer}<StavkeRacuna>${items.join('')}</StavkeRacuna>${payments}${napomena}<BrojRacuna>${refund ? req.refund_of_receipt : 0}</BrojRacuna>`;
  return {
    ok: true, path: refund ? PATH.refund : PATH.sale, code: refund ? 2 : 0, xml: racunZahtjevXml(requestNo, refund ? 2 : 0, inner),
    requestNo, warnings, refund, totalMinor: total, groups,
  };
}

// --------------------------------------------------------------- answers

/** The receipt number in a successful answer: a refund's own number is BrojReklamiranogRacuna on 3.5 (BrojFiskalnogRacuna repeats the original's). */
function receiptNumberOf(a: KasaOdgovor, refund: boolean): string | null {
  const pick = (...n: string[]) => answerValue(a, ...n) || null;
  if (refund) return pick('BrojReklamiranogRacuna', 'ReclaimedReceiptNumber') ?? pick('BrojFiskalnogRacuna', 'FiscalReceiptNumber');
  return pick('BrojFiskalnogRacuna', 'FiscalReceiptNumber');
}

/** Cancelled at ERROR_FISCAL... : what the adapter makes of one answer to a receipt command. */
function answerToResult(a: KasaOdgovor, requestNo: number, generation: TringGeneration, refund: boolean): { result: FiscalResult; notLoggedIn?: boolean } {
  if (a.kind === 'OK' || a.kind === 'Upozorenje') {
    const number = receiptNumberOf(a, refund);
    if (!number) {
      return { result: unknownResult(`The device answered ${a.kind} without a receipt number (request ${requestNo}); compare with the device journal`) };
    }
    const pick = (...n: string[]) => answerValue(a, ...n);
    const warning = a.kind === 'Upozorenje' ? a.answers.map((x) => `${x.name} ${x.value}`.trim()).filter(Boolean) : undefined;
    return {
      result: issued(number, {
        number,
        date: pick('DatumFiskalnogRacuna', 'FiscalDate'),
        time: pick('VrijemeFiskalnogRacuna', 'FiscalTime'),
        amount: pick('IznosFiskalnogRacuna', 'ReceiptTotal'),
        original_number: refund ? pick('BrojFiskalnogRacuna') : undefined,
        request_no: requestNo,
        ...(warning && warning.length > 0 ? { device_warnings: warning } : {}),
      }),
    };
  }
  if (a.kind === 'Greska') {
    const c = classifyTringError(a, generation);
    if (c.outcome === 'unknown') {
      return { result: unknownResult(`The device reported an error it cannot explain: ${c.text} (request ${requestNo}); it may or may not have printed`) };
    }
    return {
      result: failed(`Tring error ${c.text}. ${CATEGORY_HINT[c.category]}`, c.retryable, c.category),
      notLoggedIn: c.category === 'login',
    };
  }
  return { result: unknownResult(`Unexpected answer type "${a.kind}" (request ${requestNo}); compare with the device journal`) };
}

// ----------------------------------------------------------------- adapter

/** Counters recorded before a receipt, by idempotency key, for status() when the agent passes no journal copy. */
const probeMemory = new Map<string, Probe>();
const rememberProbe = (key: string, p: Probe) => {
  probeMemory.set(key, p);
  if (probeMemory.size > 500) probeMemory.delete(probeMemory.keys().next().value as string);
};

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

  const opts = tringOptionsFrom(cfg);
  const gen = opts.generation;
  const password = secrets.operator_password ?? '0';

  // --------------------------------------------------------- transport

  type Exchange =
    | { t: 'not_sent'; error: string }
    | { t: 'no_answer'; error: string }
    | { t: 'http'; status: number }
    | { t: 'unreadable'; status: number }
    | { t: 'answer'; a: KasaOdgovor };

  /**
   * Time allowed for one call: the agent's fiscal_timeout_ms (default 15 s) times a factor. A login or a status read
   * takes 1; a receipt 2 plus one per 50 lines (the device prints before it answers; the first command after a
   * ZadnjiPLU = -1 also syncs the article base, "može trajati prilično dugo"); a report 4; an article sync 8.
   * A call that outlives its time is `unknown` for a command that may have run, never `failed` (G13).
   */
  const timed = (factor: number): AdapterDeps => ({ ...deps, timeoutMs: Math.round((deps.timeoutMs ?? 15_000) * factor) });

  async function exchange(path: string, xml: string, factor = 1): Promise<Exchange> {
    const r = await fiscalHttp(timed(factor), `${base}/${path}`, { method: 'POST', headers: { 'Content-Type': 'text/xml' }, body: xml });
    if (r.kind === 'not_sent') return { t: 'not_sent', error: r.error };
    if (r.kind === 'unknown') return { t: 'no_answer', error: r.error };
    if (r.status !== 200) return { t: 'http', status: r.status };
    const a = parseKasaOdgovor(r.text);
    return a ? { t: 'answer', a } : { t: 'unreadable', status: r.status };
  }
  const pathOf = (key: string, fallback: string): string => opts.paths[key] ?? fallback;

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
    const r = await exchange(pathOf('login', PATH.login), operatorXml(opts.operator, password));
    if (r.t === 'not_sent') return failed(`Tring.Fiscal.Server not reached; nothing was sent: ${r.error}`, true, 'link');
    if (r.t === 'no_answer') return failed(`Inicijalizacija got no answer (${r.error}); no receipt was sent`, true, 'link');
    if (r.t === 'http') return failed(`Inicijalizacija answered HTTP ${r.status}; no receipt was sent`, r.status >= 500, r.status >= 500 ? 'link' : 'data');
    if (r.t === 'unreadable') return failed('Inicijalizacija got an unreadable answer; no receipt was sent', true, 'link');
    if (r.a.kind !== 'OK') {
      const c = classifyTringError(r.a, gen);
      // Only a broken printer link (400) can clear by itself; a wrong operator or password cannot.
      return failed(`Inicijalizacija was refused: ${c.text}`, c.retryable && c.category === 'link', c.category === 'login' ? 'data' : c.category);
    }
    loggedIn = true;
    return null;
  }

  type InfoOk = { ok: true; info: TringInfo };
  type InfoFail = { ok: false; result: FiscalResult };
  type InfoRead = InfoOk | InfoFail;
  const infoFailed = (r: InfoRead | GuardRead): r is InfoFail => r.ok === false;
  /** The non-printing status read. A failure is a failed result with nothing printed. */
  async function readInfo(): Promise<InfoRead> {
    const candidates = opts.paths.info ? [opts.paths.info] : INFO_PATHS;
    let last: Exchange | null = null;
    for (const path of candidates) {
      // Tring's own example request for this command (oi.xml, in the 3.4.522 and the 3.5.172 packages) is an empty file, so the body is
      // empty first; if the server does not take that, the same read with an empty <Zahtjev> (the form its report reads use). A read
      // never prints, so asking twice is safe.
      for (const body of ['', `${XML_HEAD}<Zahtjev ${XML_NS}><Parametri /></Zahtjev>`]) {
        const r = await exchange(path, body);
        last = r;
        if (r.t === 'answer') {
          if (r.a.kind === 'Greska') {
            const c = classifyTringError(r.a, gen);
            if (body === '' && c.category === 'data') continue; // the body was not understood: try the XML form
            return { ok: false, result: failed(`The device's status read was refused: ${c.text}. ${CATEGORY_HINT[c.category]}`, c.retryable, c.category) };
          }
          return { ok: true, info: parseInfo(r.a) };
        }
        if (r.t === 'not_sent' || r.t === 'no_answer') break;
      }
      if (last?.t === 'not_sent' || last?.t === 'no_answer') break;
    }
    if (last?.t === 'not_sent') return { ok: false, result: failed(`Tring.Fiscal.Server not reached; nothing was sent: ${last.error}`, true, 'link') };
    if (last?.t === 'no_answer') return { ok: false, result: failed(`The device's status read got no answer (${last.error})`, true, 'link') };
    return { ok: false, result: failed('The device\'s status read was not understood (is the path right? set config.paths.info)', false, 'data') };
  }

  /** Before anything is sent to the device: log in, read the status, check identity and (receipts) tax rates. */
  type GuardRead = InfoOk | InfoFail;
  async function guard(forReceipt?: BuiltOk): Promise<GuardRead> {
    const early = await login();
    if (early) return { ok: false, result: early };
    const read = await readInfo();
    if (infoFailed(read)) return read;
    const bad = identityMismatches(read.info, opts.identity);
    if (bad.length > 0) return { ok: false, result: failed(`${bad.join('; ')}. ${CATEGORY_HINT.identity}`, false, 'identity') };
    if (forReceipt) {
      const tax = taxMismatches(read.info, forReceipt.groups);
      if (tax.length > 0) return { ok: false, result: failed(`${tax.join('; ')}. Nothing was sent`, false, 'data') };
    }
    return { ok: true, info: read.info };
  }

  // ----------------------------------------------------------- receipts

  /** After an unknown outcome: count what the device did. */
  async function settle(probe: Probe | undefined, key: string, why: string): Promise<FiscalResult> {
    if (!probe) return unknownResult(`${why}; compare with the device journal before anything is sent again`);
    const read = await readInfo();
    if (infoFailed(read)) return unknownResult(`${why}; the device could not be read to settle it (${read.result.status === 'failed' ? read.result.error : 'unreadable'})`);
    const v = judgeProbe(probe, read.info);
    if (v.verdict === 'printed') {
      if (v.number !== null) return issued(v.number, { number: v.number, settled_by: 'counters', detail: v.detail, request_no: tringRequestNo(key) });
      return unknownResult(`The device's totals show the receipt WAS printed (${v.detail}). Its number is not in the status read: type it from the paper slip (Admin → Connections → Check the device)`);
    }
    if (v.verdict === 'not_printed') {
      // Closed as failed: a person (or the till) asks for a new document. The same document is never sent again.
      return failed(`The receipt was not printed (${v.detail}). ${why}`, false, 'link');
    }
    return unknownResult(`${why}; the counters do not settle it (${v.detail}); compare with the device journal`);
  }

  async function issueLocked(req: FiscalReceiptRequest, ctx?: IssueContext): Promise<FiscalResult> {
    const built = buildReceiptXml(req, opts);
    if (!isBuilt(built)) return failed(built.error, false, 'data');
    const g = await guard(built);
    if (infoFailed(g)) return g.result;

    let probe: Probe | undefined;
    if (opts.verifyCounters) {
      if (!infoHasCounters(g.info)) {
        return failed('The device\'s status read carries no counters, so an unknown outcome could not be settled. Nothing was sent. Set config.verify_counters = false only after Tring confirms the model', false, 'data');
      }
      probe = makeProbe(g.info, gen, built.refund ? 'refund' : 'receipt', built.totalMinor);
      rememberProbe(req.idempotency_key, probe);
      try {
        // On disk (the agent's journal) before the device is touched.
        await ctx?.onBeforeSend?.(probe as unknown as Record<string, unknown>);
      } catch (e) {
        return failed(`The agent could not record the device counters, so nothing was sent: ${e instanceof Error ? e.message : String(e)}`, true, 'other');
      }
    }

    const send = async (): Promise<{ result: FiscalResult; notLoggedIn?: boolean }> => {
      const r = await exchange(built.path, built.xml, 2 + Math.ceil(req.lines.length / 50));
      if (r.t === 'not_sent') return { result: failed(`Tring.Fiscal.Server not reached; nothing was sent: ${r.error}`, true, 'link') };
      if (r.t === 'no_answer') return { result: await settle(probe, req.idempotency_key, `No answer from Tring.Fiscal.Server after sending (${r.error}); the receipt may have printed (request ${built.requestNo})`) };
      if (r.t === 'http' && r.status >= 500) return { result: await settle(probe, req.idempotency_key, `Tring.Fiscal.Server answered HTTP ${r.status} (request ${built.requestNo})`) };
      if (r.t === 'http') return { result: failed(`Tring.Fiscal.Server refused the command (HTTP ${r.status})`, false, 'data') };
      if (r.t === 'unreadable') return { result: await settle(probe, req.idempotency_key, `Unreadable answer from Tring.Fiscal.Server (request ${built.requestNo})`) };
      const out = answerToResult(r.a, built.requestNo, gen, built.refund);
      if (out.result.status === 'unknown') return { result: await settle(probe, req.idempotency_key, out.result.error) };
      return out;
    };

    let out = await send();
    if (out.notLoggedIn) {
      // "Operator not logged in": the device refused, nothing printed. Log in again and resend once.
      loggedIn = false;
      const again = await login();
      if (again) return again;
      out = await send();
    }
    if (out.result.status === 'issued' && built.warnings.length > 0) {
      const payload = (out.result.payload ?? {}) as Record<string, unknown>;
      return { ...out.result, payload: { ...payload, warnings: built.warnings } };
    }
    return out.result;
  }

  async function statusLocked(key: string, ctx?: StatusContext): Promise<FiscalResult> {
    const probe = isProbe(ctx?.probe) ? ctx?.probe as unknown as Probe : probeMemory.get(key);
    if (!probe) {
      return unknownResult(
        `No counters were recorded before this receipt (request number ${tringRequestNo(key)}), so the device cannot be asked whether it printed. Staff must compare with the device journal (the paper slips, or the server log log.txt) before anything is sent again.`,
      );
    }
    const login1 = await login();
    if (login1) return unknownResult(`The status check could not reach the device: ${login1.status === 'failed' ? login1.error : 'unreadable'}`);
    return settle(probe, key, 'Checked by status');
  }

  // ------------------------------------------------------- device commands

  const failedCmd = (error: string, category: FiscalErrorCategory, retryable = false): DeviceCommandResult => ({ status: 'failed', retryable, error, category });

  /** Send a command and turn the answer into a command result. */
  async function run(path: string, xml: string, okData?: (a: KasaOdgovor) => Record<string, unknown>, factor = 2): Promise<DeviceCommandResult> {
    const r = await exchange(path, xml, factor);
    if (r.t === 'not_sent') return failedCmd(`Tring.Fiscal.Server not reached; nothing was sent: ${r.error}`, 'link', true);
    if (r.t === 'no_answer') return { status: 'unknown', error: `No answer from Tring.Fiscal.Server after sending (${r.error}); the command may have run` };
    if (r.t === 'http') {
      return r.status >= 500
        ? { status: 'unknown', error: `Tring.Fiscal.Server answered HTTP ${r.status}; the command may have run` }
        : failedCmd(`Tring.Fiscal.Server refused the command (HTTP ${r.status})`, 'data');
    }
    if (r.t === 'unreadable') return { status: 'unknown', error: 'Unreadable answer from Tring.Fiscal.Server; the command may have run' };
    if (r.a.kind === 'Greska') {
      const c = classifyTringError(r.a, gen);
      if (c.outcome === 'unknown') return { status: 'unknown', error: `The device reported an error it cannot explain: ${c.text}` };
      return failedCmd(`Tring error ${c.text}. ${CATEGORY_HINT[c.category]}`, c.category, c.retryable);
    }
    return { status: 'ok', data: okData ? okData(r.a) : {} };
  }

  const infoData = (info: TringInfo): Record<string, unknown> => ({
    generation: gen, ibfm: info.ibfm, jib: info.jib, pib: info.pib, header: info.lines,
    last_bf: info.lastBF, last_rf: info.lastRF, z_number: info.zNumber, daily_reports: info.dailyReports,
    paid_minor: info.paidMinor, reclaimed_minor: info.reclaimedMinor, balances_minor: info.balances,
    tax_rates_bp: info.taxRates, firmware: info.firmware,
  });

  const dmy = (iso: string, end: boolean): string | null => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    return m ? `${Number(m[3])}.${Number(m[2])}.${m[1]} ${end ? '23:59:59' : '00:00:00'}` : null;
  };

  async function commandLocked(cmd: DeviceCommand): Promise<DeviceCommandResult> {
    // The status read: never prints, reports a mismatch instead of refusing, and clears nothing by itself.
    if (cmd.kind === 'device_info') {
      const early = await login();
      if (early) return early.status === 'failed' ? failedCmd(early.error, early.category ?? 'link', early.retryable) : { status: 'unknown', error: 'login' };
      const read = await readInfo();
      if (infoFailed(read)) return read.result.status === 'failed' ? failedCmd(read.result.error, read.result.category ?? 'link', read.result.retryable) : { status: 'unknown', error: 'status read' };
      const mismatches = identityMismatches(read.info, opts.identity);
      return { status: 'ok', data: { ...infoData(read.info), identity_ok: mismatches.length === 0, identity_mismatches: mismatches } };
    }

    // Every other command: log in, read the status, check identity first.
    const g = await guard();
    if (infoFailed(g)) return g.result.status === 'failed' ? failedCmd(g.result.error, g.result.category ?? 'other', g.result.retryable) : { status: 'unknown', error: 'guard' };
    const rn = tringRequestNo(`${cmd.kind}:${JSON.stringify(cmd)}:${deps.now().getTime()}`);

    switch (cmd.kind) {
      case 'report': {
        if (cmd.report === 'periodic') {
          const from = cmd.from ? dmy(cmd.from, false) : null;
          const to = cmd.to ? dmy(cmd.to, true) : null;
          if (!from || !to) return failedCmd('A periodic report needs from and to as dates (YYYY-MM-DD)', 'data');
          return run(pathOf('periodic', PATH.periodic), zahtjevXml(rn, 5, [['odDatuma', from], ['doDatuma', to]]), undefined, 4);
        }
        const res = await run(cmd.report === 'z' ? pathOf('z', PATH.z) : pathOf('x', PATH.x), zahtjevXml(rn, cmd.report === 'z' ? 4 : 3), undefined, 4);
        if (res.status !== 'ok') return res;
        // What the device holds afterwards (a Z resets the day).
        const after = await readInfo();
        return { status: 'ok', data: { report: cmd.report, ...(infoFailed(after) ? {} : { after: infoData(after.info) }) } };
      }
      case 'cash': {
        if (!(cmd.amount_minor > 0)) return failedCmd('A cash amount must be above zero', 'data');
        const name = tringPayment(cmd.method);
        if (!name) return failedCmd(`Tring has no payment type for "${cmd.method}"`, 'data');
        const out = cmd.direction === 'out';
        const body = `<Oznaka>${name}</Oznaka><Iznos>${decimal2(cmd.amount_minor)}</Iznos>`;
        // v3.0.1 examples: cash in is code 7, cash out 8 (the 2010/11 manual uses 7 for both).
        return run(out ? pathOf('cash_out', PATH.cashOut) : pathOf('cash_in', PATH.cashIn), racunZahtjevXml(rn, out && gen === '3.5' ? 8 : 7, body));
      }
      case 'duplicate': {
        const number = cmd.number?.trim();
        if (number && !/^\d{1,10}$/.test(number)) return failedCmd('A document number is digits', 'data');
        if (number && gen === '3.4') return failedCmd('A 3.4 device prints a copy of the LAST document only; leave the number out', 'data');
        const d = cmd.document;
        if (gen === '3.4') {
          // 2010/11 manual 7.8: one command (file Duplikat.xml), the LAST fiscal document. UNVERIFIED path.
          return run(pathOf('dup_last', PATH.dupLast), zahtjevXml(rn, 6));
        }
        if (d === 'receipt' || d === 'refund') {
          if (!number) return failedCmd('Say which receipt number to copy', 'data');
          return run(d === 'receipt' ? PATH.dupReceipt : PATH.dupRefund, zahtjevXml(rn, d === 'receipt' ? 3 : 4, [['BrojRacuna', number]]));
        }
        if (d === 'daily') {
          if (!number) return failedCmd('Say which daily report number to copy', 'data');
          return run(PATH.dupDaily, zahtjevXml(rn, 8, [['BrojDnevnogIzvjestaja', number]]));
        }
        return run(d === 'x' ? PATH.dupX : PATH.dupPeriodic, zahtjevXml(rn, d === 'x' ? 6 : 10));
      }
      case 'text': {
        const lines = cmd.text.split(/\r?\n/).flatMap((line) => {
          // TFS replaces runs of more than 5 of "-" or "=" (a fiscal-logo look-alike is forbidden) and the paper is 32 characters wide.
          const clean = line.replace(/([-=])\1{5,}/g, '$1$1$1$1$1');
          const out: string[] = [];
          for (let i = 0; i < clean.length; i += 32) out.push(clean.slice(i, i + 32));
          return out.length ? out : [''];
        });
        if (lines.join('').trim() === '') return failedCmd('There is no text to print', 'data');
        return run(pathOf('text', PATH.text), zahtjevXml(rn, 6, [['Text', lines.join('\n')]]));
      }
      case 'cancel':
        // PrekiniRacun: the manual names it and gives no body; the XSD is a plain Zahtjev. UNVERIFIED.
        return run(pathOf('cancel', PATH.cancel), zahtjevXml(rn, 0));
      case 'articles_read': {
        if (!(Number.isInteger(cmd.from) && Number.isInteger(cmd.to) && cmd.from >= 1 && cmd.to >= cmd.from && cmd.to - cmd.from < 1000)) {
          return failedCmd('Read at most 1000 articles at a time (PLU from..to)', 'data');
        }
        const xml = `${XML_HEAD}<ArrayOfDouble ${XML_NS}><double>${cmd.from}</double><double>${cmd.to}</double></ArrayOfDouble>`;
        const r = await fiscalHttp(timed(8), `${base}/${pathOf('articles_read', PATH.articlesRead)}`, { method: 'POST', headers: { 'Content-Type': 'text/xml' }, body: xml });
        if (r.kind === 'not_sent') return failedCmd(`Tring.Fiscal.Server not reached; nothing was sent: ${r.error}`, 'link', true);
        if (r.kind === 'unknown') return failedCmd(`The article read got no answer (${r.error}); it changes nothing and may be repeated`, 'link', true);
        if (r.status !== 200) return failedCmd(`Tring.Fiscal.Server answered HTTP ${r.status}`, 'data');
        const err = parseKasaOdgovor(r.text);
        if (err && err.kind === 'Greska') {
          const c = classifyTringError(err, gen);
          return failedCmd(`Tring error ${c.text}. ${CATEGORY_HINT[c.category]}`, c.category, c.retryable);
        }
        const articles = parseArticles(r.text);
        return {
          status: 'ok',
          data: { articles, count: articles.length, ...(cmd.expected ? { compare: compareArticles(cmd.expected, articles) } : {}) },
        };
      }
      case 'articles_write': {
        if (opts.operator !== 0) return failedCmd('Only operator 0 can add or change articles (manual 7.1): set config.operator to 0', 'data');
        if (cmd.items.length === 0 || cmd.items.length > 500) return failedCmd('Write between 1 and 500 articles at a time', 'data');
        const rows: string[] = [];
        for (const it of cmd.items) {
          if (!SIMPLE_DIGITS.test(it.code)) return failedCmd(`Article code "${it.code}" must be digits`, 'data');
          if (!/^[A-Z]$/.test(it.tax_group)) return failedCmd(`Article ${it.code}: tax group must be one letter`, 'data');
          if (!(it.price_minor >= 1 && it.price_minor <= 999_999_999)) return failedCmd(`Article ${it.code}: price outside 0.01 to 9999999.99`, 'data');
          const unit = it.unit && it.unit.length <= 2 ? it.unit : '';
          const room = Math.max(1, opts.nameMax - (unit ? unit.length + 1 : 0));
          rows.push(`<Artikal><Sifra>${esc(it.code)}</Sifra><Naziv>${esc([...it.name].slice(0, room).join(''))}</Naziv>${unit ? `<JM>${esc(unit)}</JM>` : '<JM />'}<Cijena>${decimal2(it.price_minor)}</Cijena><Stopa>${it.tax_group}</Stopa><Grupa>0</Grupa><PLU>${Math.max(0, Math.floor(it.plu ?? 0))}</PLU></Artikal>`);
        }
        // Manual 7.2.2: allowed in the allowed period only; the server moves a renamed article to a new PLU in the forbidden period.
        return run(pathOf('articles_write', PATH.articlesWrite), racunZahtjevXml(0, 0, `<Artikli>${rows.join('')}</Artikli>`), () => ({ written: cmd.items.length }), 8);
      }
    }
  }

  return {
    id: 'ba-fbih-tring',
    jurisdictions: ['ba-fbih'],
    runsIn: 'agent',

    issue: (req, ctx) => exclusive(() => issueLocked(req, ctx)),
    status: (key, ctx) => exclusive(() => statusLocked(key, ctx)),
    command: (cmd) => exclusive(() => commandLocked(cmd)),

    /** Never prints (GET /test does): the server answers its root, and the device answers a status read. */
    health: () => exclusive(async () => {
      const root = await fiscalHttp(deps, `${base}/`, { method: 'GET' });
      if (root.kind !== 'response') return { ok: false, detail: `Tring.Fiscal.Server not reachable: ${root.error}` };
      const read = await readInfo();
      if (infoFailed(read)) return { ok: false, detail: read.result.status === 'failed' ? read.result.error : 'The device did not answer' };
      const bad = identityMismatches(read.info, opts.identity);
      if (bad.length > 0) return { ok: false, detail: bad.join('; ') };
      return { ok: true, detail: `Tring.Fiscal.Server and the device answer (${gen}, IBFM ${read.info.ibfm ?? 'unknown'}; emulator)` };
    }),
  };
}
