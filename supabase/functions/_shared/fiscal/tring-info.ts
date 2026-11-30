/**
 * The device's own status read (OsnovneInformacije / "Ostale informacije",
 * file oi.xml), used for four things that never print:
 *  1. identity: is this the device the connection was set up for (G12);
 *  2. a probe taken BEFORE every receipt and compared AFTER an unknown
 *     outcome, so "did it print?" is answered by the device's own counters
 *     and not by guessing (G9);
 *  3. the tax-group rates the device holds, compared with each receipt line;
 *  4. the health check (G14: /test prints a slip, this does not).
 *
 * Two shapes (see tring-xml.ts for the generations):
 *  - 3.5.x (manual v3.0.1 7.9.1): ibfm, first_BF, last_BF, first_RF, last_RF,
 *    cash, check, card, transfer_order, z_number, tax_a..tax_m (rate in
 *    hundredths of a percent, 11111 = not set), fw_version ... Names appear
 *    as "last_BF" and as "lastBF"; normKey treats them alike.
 *  - 3.4.x (manual 2010/11 7.9.1): IBFM, JIB, PIB, NumberOfDailyReports,
 *    Linija1..5 (obligor, sale point), _UkupnoPlaceno, _UkupnoReklamirano,
 *    _StanjeGotovine ... in KM. There is NO receipt number in it: only
 *    totals, so a printed receipt is recognised but its number must be read
 *    from the paper slip.
 *
 * UNVERIFIED ON A DEVICE: which of these fields each model fills, and whether
 * last_BF / last_RF count across Z reports. The emulator may not model them.
 */
import { answerValue, type KasaOdgovor, toMinor, toNumber, type TringArticle, type TringGeneration } from './tring-xml.ts';
import type { DeviceArticle, FiscalReceiptRequest } from './types.ts';

export type TaxGroup = 'A' | 'E' | 'J' | 'K' | 'M';

export interface TringInfo {
  ibfm: string | null;
  jib: string | null;
  pib: string | null;
  /** Linija1..Linija5 (3.4): obligor name, sale point name and address. */
  lines: string[];
  /** 3.5 only. */
  lastBF: number | null;
  lastRF: number | null;
  zNumber: number | null;
  /** 3.4 only: Z reports made so far (a Z resets the day's totals). */
  dailyReports: number | null;
  /** Minor units since the last Z (3.4). */
  paidMinor: number | null;
  reclaimedMinor: number | null;
  /** Cash and payment-type balances in the device, minor units (3.5: cash, check, card, transfer_order; 3.4: _Stanje*). */
  balances: { cash: number | null; check: number | null; card: number | null; transfer: number | null };
  /** Rate in basis points per group letter; null when the device does not define it (3.5 only). */
  taxRates: Record<TaxGroup, number | null>;
  firmware: string | null;
}

const minorOf = (v: string | null): number | null => {
  const n = toNumber(v);
  return n === null ? null : toMinor(n);
};

/** Parse an OK answer of the status read; fields a device does not send stay null. */
export function parseInfo(a: KasaOdgovor): TringInfo {
  const get = (...names: string[]) => answerValue(a, ...names);
  const rate = (g: string): number | null => {
    const n = toNumber(get(`tax_${g}`));
    return n === null || n === 11111 ? null : Math.round(n);
  };
  const lines = [1, 2, 3, 4, 5].map((i) => get(`Linija${i}`)).filter((x): x is string => x !== null && x !== '');
  return {
    ibfm: get('ibfm', 'IBFM')?.trim().toUpperCase() || null,
    jib: get('JIB', 'jib')?.trim() || null,
    pib: get('PIB', 'pib')?.trim() || null,
    lines,
    lastBF: toNumber(get('last_BF', 'lastBF')),
    lastRF: toNumber(get('last_RF', 'lastRF')),
    zNumber: toNumber(get('z_number', 'zNumber')),
    dailyReports: toNumber(get('NumberOfDailyReports')),
    paidMinor: minorOf(get('_UkupnoPlaceno')),
    reclaimedMinor: minorOf(get('_UkupnoReklamirano')),
    balances: {
      cash: minorOf(get('cash', '_StanjeGotovine')),
      check: minorOf(get('check', '_StanjeCeka')),
      card: minorOf(get('card', '_StanjeKartice')),
      transfer: minorOf(get('transfer_order')),
    },
    taxRates: { A: rate('a'), E: rate('e'), J: rate('j'), K: rate('k'), M: rate('m') },
    firmware: get('fw_version') || null,
  };
}

/** Does the answer carry counters a probe can use (3.5: last_BF and last_RF; 3.4: the paid and refunded totals)? */
export const infoHasCounters = (i: TringInfo): boolean =>
  (i.lastBF !== null && i.lastRF !== null) || (i.paidMinor !== null && i.reclaimedMinor !== null);

// ---------------------------------------------------------------- identity

/** What the connection says the device is (config.identity). */
export interface ExpectedIdentity {
  /** IBFM of the fiscal module, two letters and six digits ("ZZ000001"). Required. */
  ibfm?: string;
  /** JIB of the obligor, 13 digits (3.4 reports it; 3.5's status read does not). */
  jib?: string;
  /** Text that must appear in the device's header lines (3.4 Linija1..5): the sale point's name or address. */
  sale_point?: string;
}

const squash = (s: string): string => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Every difference between the device and the connection's identity; empty = same device. */
export function identityMismatches(info: TringInfo, expected: ExpectedIdentity | undefined): string[] {
  const out: string[] = [];
  const ibfm = expected?.ibfm?.trim().toUpperCase();
  if (!ibfm) return ['The connection has no device IBFM set (config.identity.ibfm): copy it from the device\'s service book'];
  if (info.ibfm === null) out.push('The device did not report its IBFM');
  else if (info.ibfm !== ibfm) out.push(`The device's IBFM is ${info.ibfm}, the connection expects ${ibfm}`);
  const jib = expected?.jib?.replace(/\D/g, '');
  if (jib && info.jib !== null && info.jib.replace(/\D/g, '') !== jib) out.push(`The device's JIB is ${info.jib}, the connection expects ${jib}`);
  const sp = expected?.sale_point ? squash(expected.sale_point) : '';
  if (sp && info.lines.length > 0 && !squash(info.lines.join(' ')).includes(sp)) {
    out.push(`The device's header lines do not mention the sale point "${expected?.sale_point}"`);
  }
  return out;
}

/** The first difference between each receipt line's VAT rate and the device's rate for its group (3.5 only; [] when unknown). */
export function taxMismatches(info: TringInfo, lines: { name: string; group: string; tax_rate_bp: number }[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const l of lines) {
    const g = l.group as TaxGroup;
    if (seen.has(g) || !(g in info.taxRates)) continue;
    const dev = info.taxRates[g];
    // Unknown (null): a 3.4 status read does not carry rates, so nothing can be compared.
    if (dev === null && info.lastBF === null) continue;
    seen.add(g);
    if (dev === null) out.push(`Tax group ${g} is not defined on the device (line "${l.name}")`);
    else if (dev !== l.tax_rate_bp) out.push(`Tax group ${g} is ${dev / 100} % on the device, the line "${l.name}" is ${l.tax_rate_bp / 100} %`);
  }
  return out;
}

// ------------------------------------------------------------------ probes

/** What the adapter stores before a receipt command is sent (the agent journals it). */
export interface Probe {
  generation: TringGeneration;
  kind: 'receipt' | 'refund';
  lastBF: number | null;
  lastRF: number | null;
  zNumber: number | null;
  dailyReports: number | null;
  paidMinor: number | null;
  reclaimedMinor: number | null;
  /** The receipt's total, minor units: what a 3.4 totals check expects to see added. */
  expectedMinor: number;
}

export function makeProbe(info: TringInfo, generation: TringGeneration, kind: 'receipt' | 'refund', expectedMinor: number): Probe {
  return {
    generation, kind, expectedMinor,
    lastBF: info.lastBF, lastRF: info.lastRF, zNumber: info.zNumber, dailyReports: info.dailyReports,
    paidMinor: info.paidMinor, reclaimedMinor: info.reclaimedMinor,
  };
}

export const isProbe = (v: unknown): v is Probe => {
  if (typeof v !== 'object' || v === null) return false;
  const p = v as Record<string, unknown>;
  return (p.kind === 'receipt' || p.kind === 'refund') && typeof p.expectedMinor === 'number' && (p.generation === '3.4' || p.generation === '3.5');
};

export type ProbeVerdict =
  /** The counters moved by exactly this receipt. `number` is known on 3.5 only. */
  | { verdict: 'printed'; number: string | null; detail: string }
  /** The counters did not move: the receipt was not printed. */
  | { verdict: 'not_printed'; detail: string }
  /** The counters moved in a way this receipt does not explain, or cannot be read. */
  | { verdict: 'unclear'; detail: string };

/**
 * Compare the counters after an unknown outcome with the probe from before the
 * receipt command. Only one writer talks to the device, so an exact match is
 * evidence; anything else is left to a person.
 */
export function judgeProbe(before: Probe, after: TringInfo): ProbeVerdict {
  const refund = before.kind === 'refund';
  if (before.lastBF !== null && after.lastBF !== null && before.lastRF !== null && after.lastRF !== null) {
    const dBF = after.lastBF - before.lastBF;
    const dRF = after.lastRF - before.lastRF;
    const own = refund ? dRF : dBF;
    const other = refund ? dBF : dRF;
    if (other !== 0) return { verdict: 'unclear', detail: `The ${refund ? 'sale' : 'refund'} counter moved by ${other} as well: something else used the device` };
    if (own === 1) return { verdict: 'printed', number: String(refund ? after.lastRF : after.lastBF), detail: `${refund ? 'last_RF' : 'last_BF'} went from ${refund ? before.lastRF : before.lastBF} to ${refund ? after.lastRF : after.lastBF}` };
    if (own === 0) return { verdict: 'not_printed', detail: `${refund ? 'last_RF' : 'last_BF'} did not move (${refund ? before.lastRF : before.lastBF})` };
    return { verdict: 'unclear', detail: `${refund ? 'last_RF' : 'last_BF'} moved by ${own}` };
  }
  if (before.paidMinor !== null && after.paidMinor !== null && before.reclaimedMinor !== null && after.reclaimedMinor !== null) {
    if (before.dailyReports !== null && after.dailyReports !== null && before.dailyReports !== after.dailyReports) {
      return { verdict: 'unclear', detail: 'A daily report (Z) was made in between, which resets the totals' };
    }
    const dPaid = after.paidMinor - before.paidMinor;
    const dRef = after.reclaimedMinor - before.reclaimedMinor;
    const own = refund ? dRef : dPaid;
    const other = refund ? dPaid : dRef;
    if (other !== 0) return { verdict: 'unclear', detail: 'The other total moved too' };
    if (own === 0) return { verdict: 'not_printed', detail: 'The device totals did not move' };
    if (own === before.expectedMinor) return { verdict: 'printed', number: null, detail: `The device totals moved by exactly ${before.expectedMinor / 100}` };
    return { verdict: 'unclear', detail: `The device totals moved by ${own / 100}, the receipt was ${before.expectedMinor / 100}` };
  }
  return { verdict: 'unclear', detail: 'The device does not report counters this check can use' };
}

// ---------------------------------------------------------------- articles

export interface ArticleDifference {
  code: string;
  fields: ('name' | 'unit' | 'price' | 'tax_group')[];
}

/** What the device holds against what tirumi expects, by article code (Sifra). Informational: it writes nothing. */
export function compareArticles(expected: DeviceArticle[], device: TringArticle[]): { missing: string[]; differs: ArticleDifference[]; extra: string[] } {
  const byCode = new Map(device.map((d) => [d.code, d]));
  const missing: string[] = [];
  const differs: ArticleDifference[] = [];
  for (const e of expected) {
    const d = byCode.get(e.code);
    if (!d) { missing.push(e.code); continue; }
    const fields: ArticleDifference['fields'] = [];
    if (squash(d.name) !== squash(e.name)) fields.push('name');
    if ((d.unit || '') !== (e.unit || '')) fields.push('unit');
    if (d.price_minor !== e.price_minor) fields.push('price');
    if (d.group !== e.tax_group) fields.push('tax_group');
    if (fields.length > 0) differs.push({ code: e.code, fields });
  }
  const want = new Set(expected.map((e) => e.code));
  const extra = device.filter((d) => d.code !== '' && !want.has(d.code)).map((d) => d.code);
  return { missing, differs, extra };
}

/** The total of a receipt in minor units after line discounts (what a 3.4 totals check expects). */
export const receiptTotalMinor = (req: Pick<FiscalReceiptRequest, 'lines'>): number =>
  req.lines.reduce((s, l) => s + Math.round(l.unit_price_minor * l.quantity) - (l.discount_minor || 0), 0);
