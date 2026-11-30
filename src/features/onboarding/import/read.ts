/**
 * Reading what the owner has: a file's bytes (or pasted text) to a ParsedMenu, by what the file is.
 * Excel, CSV, a PDF with text and plain text are read here, in the browser, deterministically: nothing
 * leaves the device. A photo or a scanned PDF cannot be read here: `classify` says so and the screen
 * offers the photo reader (ai.ts), which asks the server.
 */
import { decodeText, parseCsv } from './csv';
import { type ParsedMenu } from './model';
import { readPdfText } from './pdf';
import { parseTable } from './table';
import { parseText, parseTextLines, type TextLine } from './text';
import { readXlsx } from './xlsx';

export type FileKind = 'xlsx' | 'xls' | 'csv' | 'pdf' | 'photo' | 'text' | 'unsupported';

export const MAX_FILE_BYTES = 12 * 1024 * 1024;

const ext = (name: string) => (/\.([a-z0-9]+)$/i.exec(name.trim())?.[1] ?? '').toLowerCase();

/** What a file is, by its name and type. */
export function classify(file: { name: string; type?: string }): FileKind {
  const e = ext(file.name);
  const t = (file.type ?? '').toLowerCase();
  if (e === 'xlsx' || e === 'xlsm' || t.includes('spreadsheetml')) return 'xlsx';
  if (e === 'xls' || t === 'application/vnd.ms-excel') return 'xls';
  if (e === 'csv' || e === 'tsv' || t === 'text/csv' || t === 'text/tab-separated-values') return 'csv';
  if (e === 'pdf' || t === 'application/pdf') return 'pdf';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif'].includes(e) || t.startsWith('image/')) return 'photo';
  if (e === 'txt' || e === 'text' || e === 'md' || t.startsWith('text/')) return 'text';
  return 'unsupported';
}

export interface ReadOutcome {
  menu: ParsedMenu | null;
  /** The first lines of the source as text, for the review to show beside the dishes (not for photos). */
  preview?: string[];
  /** Why there is no menu, in the owner's words, and what to do next. */
  problem?: { code: 'xls' | 'scan' | 'encrypted' | 'empty' | 'unsupported' | 'too_large' | 'broken'; message: string };
}

const fail = (code: NonNullable<ReadOutcome['problem']>['code'], message: string): ReadOutcome => ({ menu: null, problem: { code, message } });

/** A till sometimes saves an HTML table with an .xls name. */
export function htmlTableGrid(html: string): string[][] {
  const rows: string[][] = [];
  const strip = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/\s+/g, ' ').trim();
  for (const tr of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...tr[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => strip(c[1]));
    if (cells.some(Boolean)) rows.push(cells);
  }
  return rows;
}

/** Joins what several sheets gave into one menu. */
export function mergeMenus(kind: ParsedMenu['kind'], parts: ParsedMenu[], notes: string[]): ParsedMenu | null {
  const rows = parts.flatMap((p) => p.rows);
  if (!rows.length) return null;
  const currencies = new Set(parts.map((p) => p.currency).filter(Boolean));
  const bs = parts.filter((p) => p.language === 'bs').length;
  return {
    kind, rows, notes: [...notes, ...parts.flatMap((p) => p.notes)].filter((n, i, all) => all.indexOf(n) === i),
    currency: currencies.size === 1 ? ([...currencies][0] as string) : undefined,
    language: bs >= parts.length / 2 ? 'bs' : 'en',
  };
}

export async function readBytes(name: string, type: string, bytes: Uint8Array): Promise<ReadOutcome> {
  const kind = classify({ name, type });
  if (bytes.length > MAX_FILE_BYTES) return fail('too_large', 'This file is larger than 12 MB. Send the menu in parts, or export only the columns for the name, the price and the group.');
  try {
    if (kind === 'xlsx') {
      const sheets = await readXlsx(bytes);
      const parts: ParsedMenu[] = [];
      const notes: string[] = [];
      for (const sheet of sheets) {
        if (sheet.hidden) { notes.push(`The hidden sheet “${sheet.name}” was skipped.`); continue; }
        const parsed = parseTable(sheet.rows, { kind: 'xlsx', sheetName: sheet.name });
        if (parsed) parts.push(parsed);
        else if (sheet.rows.length > 1) notes.push(`The sheet “${sheet.name}” has no names and prices that could be read: skipped.`);
      }
      const menu = mergeMenus('xlsx', parts, notes);
      const first = sheets.find((sh) => !sh.hidden && sh.rows.length);
      return menu ? { menu, preview: (first?.rows ?? []).slice(0, 40).map((r) => r.join(' | ')) } : fail('empty', 'No dishes with a name and a price were found in this workbook. Check that the sheet has a header row with the name and the price.');
    }
    if (kind === 'xls') {
      const head = bytes.subarray(0, 8);
      const isOle = head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0;
      if (isOle) return fail('xls', 'This is an old Excel file (.xls). Open it and choose Save As → Excel Workbook (.xlsx) or CSV, then upload that. (Or take a photo of the printout.)');
      // An .xls that is really text or an HTML table.
      const { text } = decodeText(bytes);
      const grid = /<table\b/i.test(text) ? htmlTableGrid(text) : parseCsv(text);
      const menu = parseTable(grid, { kind: 'csv' }) ?? parseText(text, { kind: 'csv' });
      return menu ? { menu, preview: splitLines(text).slice(0, 40) } : fail('empty', 'No dishes with a name and a price were found in this file.');
    }
    if (kind === 'csv' || kind === 'text') {
      const { text } = decodeText(bytes);
      const grid = parseCsv(text);
      const table = grid.length >= 2 && Math.max(...grid.slice(0, 20).map((r) => r.length)) >= 2 ? parseTable(grid, { kind: 'csv' }) : null;
      const menu = table ?? parseText(text, { kind: kind === 'csv' ? 'csv' : 'text' });
      return menu ? { menu, preview: splitLines(text).slice(0, 40) } : fail('empty', 'No dishes with a name and a price were found. A CSV needs a header row (for example Naziv; Cijena; Grupa), or paste the menu as text.');
    }
    if (kind === 'pdf') {
      const pdf = await readPdfText(bytes);
      if (pdf.encrypted) return fail('encrypted', 'This PDF is protected with a password. Open it, print it to a new PDF (or take photos of the pages) and upload that.');
      const lines: TextLine[] = pdf.pages.flatMap((p) => p.lines.map((text, i) => ({ text, page: p.number, line: i + 1 })));
      if (!lines.length) return fail('scan', 'This PDF is a scan or a picture: it has no text to read. Use “Read a photo”: it reads pictures and scanned PDFs.');
      const menu = parseTextLines(lines, { kind: 'pdf' });
      if (!menu) return fail('empty', 'No dishes with a price were found in this PDF’s text. If it is a picture of a menu, use “Read a photo”.');
      if (pdf.unreadablePages > 0) menu.notes.push(`${pdf.unreadablePages} of ${pdf.pageCount} pages had no readable text and were skipped.`);
      return { menu, preview: pdf.pages.flatMap((p) => p.lines).slice(0, 40) };
    }
    if (kind === 'photo') return fail('scan', 'A photo is read by the photo reader, not here.');
    return fail('unsupported', 'This kind of file cannot be read. Upload an Excel (.xlsx), CSV or PDF file, a photo of the menu, or paste the text.');
  } catch (error) {
    return fail('broken', error instanceof Error && error.message ? `${error.message}.`.replace(/\.\.$/, '.') : 'This file could not be read. Try saving it again, or paste the menu as text.');
  }
}

export async function readFile(file: File): Promise<ReadOutcome> {
  return readBytes(file.name, file.type, new Uint8Array(await file.arrayBuffer()));
}

const splitLines = (text: string): string[] => text.split(/\r\n|\n|\r/);

