/**
 * A small .xlsx writer with no dependency: an Excel workbook is a ZIP of XML files, and these sheets need only
 * text, whole numbers and money cells with a bold frozen header row, so the ZIP is written "stored" (no
 * compression) and the sheets use inline strings. Opens in Excel, LibreOffice and Numbers; numbers are real
 * numbers (a sum works), never text with a decimal comma.
 */

export type XlsxCell = string | number | null;
export type XlsxKind = 'text' | 'int' | 'money';

export interface XlsxColumn { header: string; kind: XlsxKind }
export interface XlsxSheet {
  name: string;
  columns: XlsxColumn[];
  rows: XlsxCell[][];
  /** A last row in bold (the totals), written after the data. */
  totals?: XlsxCell[];
  /** A line of text under everything, after a blank row (a note that travels with the sheet). */
  footer?: string;
}

// -------------------------------------------------------------------------------------------------- text

/** XML 1.0 forbids most control characters; a dish name pasted from elsewhere may hold one. */
// eslint-disable-next-line no-control-regex -- stripping control characters is the point
const clean = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
const esc = (s: string) => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A spreadsheet runs text that starts with = + - @ as a formula: keep the text a text. */
export const safeText = (s: string): string => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

/** Excel's limits on a sheet name: 31 characters, none of []:*?/\, not empty, unique. */
export function sheetName(raw: string, taken: string[] = []): string {
  const base = (raw.replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim() || 'Sheet').slice(0, 31);
  let name = base;
  for (let n = 2; taken.some((t) => t.toLowerCase() === name.toLowerCase()); n += 1) name = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
  return name;
}

/** "A", "B", … "Z", "AA" for a zero-based column. */
export const colName = (i: number): string => {
  let n = i;
  let s = '';
  do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
  return s;
};

// -------------------------------------------------------------------------------------------------- zip

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const utf8 = new TextEncoder();

interface ZipEntry { name: string; data: Uint8Array }

/** A ZIP with every file stored (method 0), UTF-8 names. */
export function zip(entries: ZipEntry[], when = new Date()): Uint8Array {
  const dosTime = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const dosDate = (Math.max(when.getFullYear() - 1980, 0) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = utf8.encode(e.name);
    const crc = crc32(e.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true);
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, e.data.length, true);
    local.setUint32(22, e.data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), name, e.data);

    const head = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x02014b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 20, true);
    head.setUint16(8, 0x0800, true);
    head.setUint16(10, 0, true);
    head.setUint16(12, dosTime, true);
    head.setUint16(14, dosDate, true);
    head.setUint32(16, crc, true);
    head.setUint32(20, e.data.length, true);
    head.setUint32(24, e.data.length, true);
    head.setUint16(28, name.length, true);
    head.setUint32(42, offset, true);
    central.push(new Uint8Array(head.buffer), name);
    offset += 30 + name.length + e.data.length;
  }
  const centralSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

// -------------------------------------------------------------------------------------------------- workbook

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

// cellXfs: 0 plain, 1 header (bold, grey, wrapped), 2 money 0.00, 3 whole number, 4 bold text, 5 bold money
const STYLES = `${XML}<styleSheet xmlns="${NS}">`
  + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
  + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
  + '<fill><patternFill patternType="solid"><fgColor rgb="FFEDE7DD"/><bgColor indexed="64"/></patternFill></fill></fills>'
  + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="6">'
  + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
  + '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
  + '<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
  + '<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
  + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  + '<xf numFmtId="2" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>'
  + '</cellXfs>'
  + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
  + '</styleSheet>';

const STYLE = { header: 1, money: 2, int: 3, bold: 4, boldMoney: 5 } as const;

function cellXml(ref: string, value: XlsxCell, kind: XlsxKind, bold = false): string {
  if (value === null || value === '') return '';
  if (typeof value === 'number' && Number.isFinite(value) && kind !== 'text') {
    const s = bold ? (kind === 'money' ? STYLE.boldMoney : STYLE.bold) : kind === 'money' ? STYLE.money : STYLE.int;
    return `<c r="${ref}" s="${s}"><v>${value}</v></c>`;
  }
  const text = safeText(String(value));
  return `<c r="${ref}" t="inlineStr"${bold ? ` s="${STYLE.bold}"` : ''}><is><t xml:space="preserve">${esc(text)}</t></is></c>`;
}

function sheetXml(sheet: XlsxSheet): string {
  const widths = sheet.columns.map((c, i) => {
    let w = Math.max(c.header.length * 0.9, 8);
    for (const r of sheet.rows) { const v = r[i]; if (v !== null && v !== undefined) w = Math.max(w, String(v).length + (c.kind === 'text' ? 1 : 3)); }
    return Math.min(Math.ceil(w) + 2, 60);
  });
  const rows: string[] = [];
  rows.push(`<row r="1" ht="32" customHeight="1">${sheet.columns.map((c, i) =>
    `<c r="${colName(i)}1" t="inlineStr" s="${STYLE.header}"><is><t xml:space="preserve">${esc(c.header)}</t></is></c>`).join('')}</row>`);
  sheet.rows.forEach((r, ri) => {
    rows.push(`<row r="${ri + 2}">${sheet.columns.map((c, i) => cellXml(`${colName(i)}${ri + 2}`, r[i] ?? null, c.kind)).join('')}</row>`);
  });
  if (sheet.totals) {
    const n = sheet.rows.length + 2;
    rows.push(`<row r="${n}">${sheet.columns.map((c, i) => cellXml(`${colName(i)}${n}`, sheet.totals![i] ?? null, c.kind, true)).join('')}</row>`);
  }
  if (sheet.footer) {
    const n = rows.length + 2;
    rows.push(`<row r="${n}">${cellXml(`A${n}`, sheet.footer, 'text')}</row>`);
  }
  const last = `${colName(Math.max(sheet.columns.length - 1, 0))}${rows.length + (sheet.footer ? 1 : 0)}`;
  return `${XML}<worksheet xmlns="${NS}" xmlns:r="${REL}">`
    + `<dimension ref="A1:${last}"/>`
    + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + '<sheetFormatPr defaultRowHeight="15"/>'
    + `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${rows.join('')}</sheetData>`
    + '</worksheet>';
}

/** The whole workbook as bytes: one sheet per entry, in order. */
export function buildXlsx(sheets: XlsxSheet[], when = new Date()): Uint8Array {
  const names: string[] = [];
  const named = sheets.map((s) => { const name = sheetName(s.name, names); names.push(name); return { ...s, name }; });
  const files: ZipEntry[] = [
    { name: '[Content_Types].xml', data: utf8.encode(`${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + named.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
      + '</Types>') },
    { name: '_rels/.rels', data: utf8.encode(`${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/>`
      + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
      + '</Relationships>') },
    { name: 'docProps/core.xml', data: utf8.encode(`${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`
      + `<dc:creator>tirumi</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${when.toISOString().replace(/\.\d+Z$/, 'Z')}</dcterms:created></cp:coreProperties>`) },
    { name: 'xl/workbook.xml', data: utf8.encode(`${XML}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>`
      + named.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')
      + '</sheets></workbook>') },
    { name: 'xl/_rels/workbook.xml.rels', data: utf8.encode(`${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + named.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${named.length + 1}" Type="${REL}/styles" Target="styles.xml"/>`
      + '</Relationships>') },
    { name: 'xl/styles.xml', data: utf8.encode(STYLES) },
    ...named.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: utf8.encode(sheetXml(s)) })),
  ];
  return zip(files, when);
}
