/**
 * Tring.Fiscal.Server XML: the pieces the adapter and its tests share.
 *
 * Sources (read 2026-11-30; see docs/connectors/tring-fiscal.md):
 *  - Tring's integration manual "Integracija softverskih rješenja sa Tring
 *    fiskalnim uređajima" (2010/11; devices up to 2021, server 3.4.x) and its
 *    current edition, the programmer's manual v3.0.1 inside the server package
 *    "Tring.Fiscal.Server v3.5.1xx CryptoFU" (devices from 07/2021, server
 *    3.5.x): https://kase.ba/Download/26-Tring.Fiscal.Server-CryptoFU.zip
 *  - tirumi's own example requests and answers, shaped after those documents
 *    (supabase/tests/fixtures/tring/, invented values only).
 *
 * Runtime-neutral (no Deno.*, no node:*): runs in the venue agent, in an edge
 * function and under vitest.
 */

export const XML_HEAD = '<?xml version="1.0" encoding="utf-8"?>';
export const XML_NS = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema"';

export type TringGeneration = '3.4' | '3.5';

// ------------------------------------------------------------------ writing

const unescapeXml = (s: string): string =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** Escape text for an XML element, dropping characters XML 1.0 cannot carry (keeps tab, LF and CR). */
export const esc = (s: string): string =>
  [...s].map((ch) => {
    const c = ch.codePointAt(0) as number;
    return (c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) || c === 0x7f ? ' ' : ch;
  }).join('')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** FNV-1a, 32 bit: a stable number from a string (request numbers, the fallback article code). */
export function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** BrojZahtjeva: a number below 2^31 derived from our idempotency key, so a request can be found again in the server log. */
export const tringRequestNo = (idempotencyKey: string): number => fnv1a(idempotencyKey) % 2_147_483_647;

/** <Operator> for Inicijalizacija (manual 7.1). */
export const operatorXml = (operator: number, password: string): string =>
  `${XML_HEAD}<Operator ${XML_NS}><BrojOperatora>${operator}</BrojOperatora><Lozinka>${esc(password)}</Lozinka></Operator>`;

/** <Zahtjev> with a request code and name/value parameters (reports, duplicates, text, cancel). */
export function zahtjevXml(requestNo: number, code: number, params: [string, string][] = []): string {
  const body = params.length === 0
    ? '<Parametri />'
    : `<Parametri>${params.map(([n, v]) => `<Parametar><Naziv>${esc(n)}</Naziv><Vrijednost>${esc(v)}</Vrijednost></Parametar>`).join('')}</Parametri>`;
  return `${XML_HEAD}<Zahtjev ${XML_NS}><BrojZahtjeva>${requestNo}</BrojZahtjeva><VrstaZahtjeva>${code}</VrstaZahtjeva>${body}</Zahtjev>`;
}

/** <RacunZahtjev> with one NoviObjekat (receipts, cash in/out, article writes). */
export const racunZahtjevXml = (requestNo: number, code: number, inner: string): string =>
  `${XML_HEAD}<RacunZahtjev ${XML_NS}><BrojZahtjeva>${requestNo}</BrojZahtjeva><VrstaZahtjeva>${code}</VrstaZahtjeva><NoviObjekat>${inner}</NoviObjekat></RacunZahtjev>`;

// ------------------------------------------------------------------ reading

export interface TringAnswer { name: string; value: string; type: string | null }

export interface KasaOdgovor {
  /** VrstaOdgovora: 'OK', 'Greska' or 'Upozorenje' (anything else is kept as sent). */
  kind: string;
  answers: TringAnswer[];
  /** BrojZahtjeva, echoed (not always the one we sent: the manual's examples differ). */
  requestNo: string | null;
}

/**
 * Read a KasaOdgovor. A small reader for this one shape (no DOM parser exists
 * in every runtime this file runs in); null when the text is not one.
 */
export function parseKasaOdgovor(xml: string): KasaOdgovor | null {
  if (!/<KasaOdgovor[\s>]/.test(xml)) return null;
  const kind = /<VrstaOdgovora>([\s\S]*?)<\/VrstaOdgovora>/.exec(xml)?.[1]?.trim();
  if (!kind) return null;
  const answers: TringAnswer[] = [];
  for (const m of xml.matchAll(/<Odgovor>([\s\S]*?)<\/Odgovor>/g)) {
    const body = m[1];
    const name = /<Naziv>([\s\S]*?)<\/Naziv>/.exec(body)?.[1] ?? '';
    const v = /<Vrijednost\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Vrijednost>)/.exec(body);
    const type = /xsi:type="([^"]*)"/.exec(v?.[1] ?? '')?.[1] ?? null;
    answers.push({ name: unescapeXml(name.trim()), value: unescapeXml((v?.[2] ?? '').trim()), type });
  }
  const requestNo = /<BrojZahtjeva>([\s\S]*?)<\/BrojZahtjeva>/.exec(xml)?.[1]?.trim() ?? null;
  return { kind, answers, requestNo };
}

/** A name compared without case, underscores or punctuation: "last_BF", "lastBF" and "LastBF" are one key. */
export const normKey = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The value of the first answer whose name matches one of `names` (compared with normKey), or null. */
export function answerValue(a: KasaOdgovor, ...names: string[]): string | null {
  const wanted = new Set(names.map(normKey));
  for (const x of a.answers) if (wanted.has(normKey(x.name))) return x.value;
  return null;
}

/** A device number ("2040", "136.35", "12,5") as a JS number, or null. */
export function toNumber(v: string | null | undefined): number | null {
  if (v === null || v === undefined || v.trim() === '') return null;
  const n = Number(v.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** KM (or any major unit) as minor units, to the cent, without float drift. */
export const toMinor = (v: number): number => Math.round(v * 100 + (v < 0 ? -1e-9 : 1e-9));

/** One article as CitajArtikal / CitajArtikle return it. */
export interface TringArticle {
  code: string;
  name: string;
  unit: string;
  /** Minor units. */
  price_minor: number;
  group: string;
  plu: number | null;
}

/** Read the <Artikal> elements of a CitajArtikal / CitajArtikle answer (root <Artikal> or <ListaArtikala>). */
export function parseArticles(xml: string): TringArticle[] {
  const out: TringArticle[] = [];
  const pick = (body: string, tag: string): string => unescapeXml(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(body)?.[1]?.trim() ?? '');
  for (const m of xml.matchAll(/<Artikal(?:\s[^>]*)?>([\s\S]*?)<\/Artikal>/g)) {
    const b = m[1];
    const price = toNumber(pick(b, 'Cijena'));
    out.push({
      code: pick(b, 'Sifra'), name: pick(b, 'Naziv'), unit: pick(b, 'JM'),
      price_minor: price === null ? 0 : toMinor(price), group: pick(b, 'Stopa'), plu: toNumber(pick(b, 'PLU')),
    });
  }
  return out;
}
