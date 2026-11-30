/**
 * Excel (.xlsx) without a library: its sheets as grids of strings. An .xlsx is a zip of XML parts; this
 * reads the workbook's sheet list, the shared strings and each sheet's cells, and nothing else (no
 * formulas are run: a formula cell gives the value Excel last saved). The old binary .xls is not
 * readable here: the owner is told to save it as .xlsx or CSV.
 */
import { listZip, readEntry, ZipError, type ZipEntry } from './zip';

export interface Sheet {
  name: string;
  hidden: boolean;
  rows: string[][];
}

const MAX_ROWS = 6000;
const MAX_COLS = 60;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeXml = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });

/** The text inside <t> elements of a fragment (a shared string or an inline string), runs joined. */
function textOf(xml: string): string {
  let out = '';
  for (const m of xml.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)) out += m[1] ?? '';
  return decodeXml(out);
}

const attr = (tag: string, name: string): string | null => {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag) ?? new RegExp(`\\b${name}='([^']*)'`).exec(tag);
  return m ? decodeXml(m[1]) : null;
};

/** "B3" -> column index 1. */
function columnIndex(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0);
    if (c >= 65 && c <= 90) n = n * 26 + (c - 64);
    else if (c >= 97 && c <= 122) n = n * 26 + (c - 96);
    else break;
  }
  return n - 1;
}

/** A number as the cell holds it, without the binary noise Excel's 17 digits add (4.9139999999999997 -> 4.914). */
const cleanNumber = (v: string): string => {
  const n = Number(v);
  return Number.isFinite(n) ? String(Number(n.toPrecision(12))) : v;
};

export async function readXlsx(bytes: Uint8Array): Promise<Sheet[]> {
  const entries = listZip(bytes);
  const byName = new Map<string, ZipEntry>(entries.map((e) => [e.name.replace(/^\//, ''), e]));
  const read = async (name: string): Promise<string | null> => {
    const entry = byName.get(name);
    return entry ? new TextDecoder().decode(await readEntry(bytes, entry)) : null;
  };

  const workbook = await read('xl/workbook.xml');
  if (!workbook) throw new ZipError('This does not look like an Excel workbook');
  const rels = (await read('xl/_rels/workbook.xml.rels')) ?? '';
  const target = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], 'Id');
    const to = attr(m[0], 'Target');
    if (id && to) target.set(id, to.startsWith('/') ? to.slice(1) : `xl/${to.replace(/^\.\//, '')}`);
  }

  const sharedXml = await read('xl/sharedStrings.xml');
  const shared: string[] = [];
  if (sharedXml) for (const m of sharedXml.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)) shared.push(textOf(m[1] ?? ''));

  const sheets: Sheet[] = [];
  const declared = [...workbook.matchAll(/<sheet\b[^>]*>/g)].map((m) => m[0]);
  for (let n = 0; n < declared.length; n += 1) {
    const tag = declared[n];
    const name = attr(tag, 'name') ?? `Sheet ${n + 1}`;
    const rid = attr(tag, 'r:id') ?? attr(tag, 'id');
    const path = (rid && target.get(rid)) || `xl/worksheets/sheet${n + 1}.xml`;
    const xml = await read(path);
    if (xml === null) continue;
    const rows: string[][] = [];
    for (const rowMatch of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      if (rows.length >= MAX_ROWS) break;
      const rowNumber = Number(attr(rowMatch[1], 'r') ?? NaN);
      const cells: string[] = [];
      for (const c of (rowMatch[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const type = attr(c[1], 't');
        const ref = attr(c[1], 'r');
        const col = ref ? columnIndex(ref) : cells.length;
        if (col < 0 || col >= MAX_COLS) continue;
        const inner = c[2] ?? '';
        let value = '';
        if (type === 'inlineStr') value = textOf(inner);
        else {
          const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1];
          if (v !== undefined) {
            const raw = decodeXml(v);
            if (type === 's') value = shared[Number(raw)] ?? '';
            else if (type === 'str' || type === 'e') value = type === 'e' ? '' : raw;
            else if (type === 'b') value = raw === '1' ? 'TRUE' : 'FALSE';
            else value = cleanNumber(raw);
          }
        }
        while (cells.length < col) cells.push('');
        cells[col] = value.trim();
      }
      // Rows are kept in place (an empty row is a gap the reader may use as a break), but not past the end.
      if (Number.isFinite(rowNumber)) while (rows.length < rowNumber - 1 && rows.length < MAX_ROWS) rows.push([]);
      rows.push(cells);
    }
    while (rows.length && rows[rows.length - 1].every((c) => c === '')) rows.pop();
    sheets.push({ name, hidden: /\bstate="(?:hidden|veryHidden)"/.test(tag), rows });
  }
  return sheets;
}
