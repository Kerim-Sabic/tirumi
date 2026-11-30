/**
 * Test helpers: files built in memory so no binary fixtures are committed. An .xlsx (a zip of XML, with
 * shared strings, numbers and inline strings), a CSV in UTF-8 or Windows-1250, and PDFs in the shapes
 * real exporters make: a plain font, a composite font with a ToUnicode map (what browsers and Word make),
 * compressed streams, and objects packed in an object stream. Used only by tests.
 */
import { deflateRawSync, deflateSync } from 'node:zlib';

// ----------------------------------------------------------------------------- zip / xlsx

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

const crc32 = (data: Uint8Array): number => {
  let c = 0xffffffff;
  for (const b of data) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const le16 = (n: number) => [n & 0xff, (n >> 8) & 0xff];
const le32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];

/** A zip file; `compress` deflates each entry (method 8), otherwise they are stored (method 0). */
export function makeZip(entries: Record<string, string>, compress = true): Uint8Array {
  const out: number[] = [];
  const central: number[] = [];
  let count = 0;
  for (const [name, text] of Object.entries(entries)) {
    const raw = new TextEncoder().encode(text);
    const data = compress ? new Uint8Array(deflateRawSync(raw)) : raw;
    const nameBytes = new TextEncoder().encode(name);
    const offset = out.length;
    const method = compress ? 8 : 0;
    const crc = crc32(raw);
    out.push(...le32(0x04034b50), ...le16(20), ...le16(0), ...le16(method), ...le16(0), ...le16(0x21), ...le32(crc), ...le32(data.length), ...le32(raw.length), ...le16(nameBytes.length), ...le16(0), ...nameBytes, ...data);
    central.push(...le32(0x02014b50), ...le16(20), ...le16(20), ...le16(0), ...le16(method), ...le16(0), ...le16(0x21), ...le32(crc), ...le32(data.length), ...le32(raw.length), ...le16(nameBytes.length), ...le16(0), ...le16(0), ...le16(0), ...le16(0), ...le32(0), ...le32(offset), ...nameBytes);
    count += 1;
  }
  const start = out.length;
  out.push(...central, ...le32(0x06054b50), ...le16(0), ...le16(0), ...le16(count), ...le16(count), ...le32(central.length), ...le32(start), ...le16(0));
  return new Uint8Array(out);
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = (i: number) => String.fromCharCode(65 + i);

export interface SheetSpec {
  name: string;
  /** Strings go into the shared strings table, numbers are stored as numbers, `{ inline }` as an inline string; null is an empty cell. */
  rows: (string | number | { inline: string } | null)[][];
  hidden?: boolean;
}

export function makeXlsx(sheets: SheetSpec[]): Uint8Array {
  const shared: string[] = [];
  const sharedIndex = (s: string) => {
    const at = shared.indexOf(s);
    if (at >= 0) return at;
    shared.push(s);
    return shared.length - 1;
  };
  const entries: Record<string, string> = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  };
  const sheetTags: string[] = [];
  const rels: string[] = [];
  sheets.forEach((sheet, n) => {
    const rowsXml = sheet.rows.map((row, r) => {
      const cells = row.map((v, c) => {
        if (v === null) return '';
        const ref = `${colName(c)}${r + 1}`;
        if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
        if (typeof v === 'object') return `<c r="${ref}" t="inlineStr"><is><t>${esc(v.inline)}</t></is></c>`;
        return `<c r="${ref}" t="s"><v>${sharedIndex(v)}</v></c>`;
      }).join('');
      return `<row r="${r + 1}">${cells}</row>`;
    }).join('');
    entries[`xl/worksheets/sheet${n + 1}.xml`] = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowsXml}</sheetData></worksheet>`;
    sheetTags.push(`<sheet name="${esc(sheet.name)}" sheetId="${n + 1}"${sheet.hidden ? ' state="hidden"' : ''} r:id="rId${n + 1}"/>`);
    rels.push(`<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n + 1}.xml"/>`);
  });
  entries['xl/workbook.xml'] = `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetTags.join('')}</sheets></workbook>`;
  entries['xl/_rels/workbook.xml.rels'] = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`;
  entries['xl/sharedStrings.xml'] = `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${shared.length}" uniqueCount="${shared.length}">${shared.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`;
  return makeZip(entries);
}

// ----------------------------------------------------------------------------- csv

/** A CSV as bytes: UTF-8 (with or without a byte order mark) or Windows-1250. */
export function csvBytes(text: string, encoding: 'utf-8' | 'utf-8-bom' | 'windows-1250' = 'utf-8'): Uint8Array {
  if (encoding === 'windows-1250') {
    // The code page 1250 letters a Bosnian file needs.
    const map: Record<string, number> = { 'č': 0xe8, 'ć': 0xe6, 'š': 0x9a, 'ž': 0x9e, 'đ': 0xf0, 'Č': 0xc8, 'Ć': 0xc6, 'Š': 0x8a, 'Ž': 0x8e, 'Đ': 0xd0 };
    return new Uint8Array([...text].map((ch) => (ch.charCodeAt(0) < 128 ? ch.charCodeAt(0) : map[ch] ?? 0x3f)));
  }
  const body = new TextEncoder().encode(text);
  return encoding === 'utf-8-bom' ? new Uint8Array([0xef, 0xbb, 0xbf, ...body]) : body;
}

// ----------------------------------------------------------------------------- pdf

export interface PdfSpec {
  /** One entry per page: the lines of text, top to bottom. Each line is [x, text] pieces drawn on one baseline. */
  pages: ([number, string][] | string)[][];
  /** Compress the content stream and the ToUnicode map with zlib. */
  flate?: boolean;
  /** A composite font (two-byte codes, Identity-H) with a ToUnicode map, as browsers and Word write; otherwise a plain Helvetica. */
  composite?: boolean;
  /** Put the catalog, the page tree, the pages and the fonts in an object stream. */
  objstm?: boolean;
  /** Flip the page the way browsers do: a matrix `1 0 0 -1 0 H cm` and positions measured from the top. */
  flipped?: boolean;
}

const hex4 = (n: number) => n.toString(16).padStart(4, '0');

/** A PDF in the shape the spec asks for. */
export function makePdf(spec: PdfSpec): Uint8Array {
  const pages = spec.pages.map((lines) => lines.map((l) => (typeof l === 'string' ? ([[50, l]] as [number, string][]) : l)));
  const chars = [...new Set(pages.flatMap((p) => p.flatMap((l) => l.flatMap(([, t]) => [...t]))))];
  const codeOf = new Map(chars.map((c, i) => [c, i + 1]));
  const encode = (t: string): string => (spec.composite ? `<${[...t].map((c) => hex4(codeOf.get(c) ?? 0)).join('')}>` : `(${t.replace(/[\\()]/g, (m) => `\\${m}`)})`);

  const cmap = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange ${chars.length} beginbfchar ${chars.map((c) => `<${hex4(codeOf.get(c)!)}> <${hex4(c.charCodeAt(0))}>`).join(' ')} endbfchar endcmap CMapName currentdict /CMap defineresource pop end end`;

  const pageContents = pages.map((lines) => {
    const ops: string[] = [];
    if (spec.flipped) ops.push('1 0 0 -1 0 842 cm');
    ops.push('BT /F1 12 Tf');
    lines.forEach((pieces, i) => {
      const y = spec.flipped ? 60 + i * 16 : 780 - i * 16;
      for (const [x, t] of pieces) ops.push(`1 0 0 ${spec.flipped ? -1 : 1} ${x} ${y} Tm ${encode(t)} Tj`);
    });
    ops.push('ET');
    return ops.join('\n');
  });

  const stream = (dict: string, body: string): Buffer => {
    const raw = Buffer.from(body, 'latin1');
    const data = spec.flate ? deflateSync(raw) : raw;
    return Buffer.concat([Buffer.from(`<< ${dict}${spec.flate ? ' /Filter /FlateDecode' : ''} /Length ${data.length} >>\nstream\n`, 'latin1'), data, Buffer.from('\nendstream', 'latin1')]);
  };

  // Object numbers: 1 catalog, 2 pages, then per page a page and a contents stream, then the font and its map.
  const n = pages.length;
  const pageNum = (i: number) => 3 + i * 2;
  const contentNum = (i: number) => 4 + i * 2;
  const fontNum = 3 + n * 2;
  const mapNum = fontNum + 1;
  const descNum = fontNum + 2;
  const packedNum = fontNum + 3;

  const catalog = '<< /Type /Catalog /Pages 2 0 R >>';
  const pagesObj = `<< /Type /Pages /Kids [${pages.map((_, i) => `${pageNum(i)} 0 R`).join(' ')}] /Count ${n} >>`;
  const pageObj = (i: number) => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contentNum(i)} 0 R /Resources << /Font << /F1 ${fontNum} 0 R >> >> >>`;
  const fontObj = spec.composite
    ? `<< /Type /Font /Subtype /Type0 /BaseFont /Test /Encoding /Identity-H /DescendantFonts [${descNum} 0 R] /ToUnicode ${mapNum} 0 R >>`
    : '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  const descObj = '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Test /DW 500 /W [1 [600 300]] /CIDToGIDMap /Identity >>';

  const objects = new Map<number, Buffer>();
  const plain = (num: number, body: string | Buffer) => objects.set(num, Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1'));
  pages.forEach((_, i) => plain(contentNum(i), stream('', pageContents[i])));
  if (spec.composite) { plain(mapNum, stream('', cmap)); }

  const packed: [number, string][] = [[1, catalog], [2, pagesObj], ...pages.map((_, i): [number, string] => [pageNum(i), pageObj(i)]), [fontNum, fontObj], ...(spec.composite ? [[descNum, descObj] as [number, string]] : [])];
  if (spec.objstm) {
    let offsets = '';
    let body = '';
    for (const [num, text] of packed) { offsets += `${num} ${body.length} `; body += `${text}\n`; }
    plain(packedNum, stream(`/Type /ObjStm /N ${packed.length} /First ${offsets.length}`, offsets + body));
  } else for (const [num, text] of packed) plain(num, text);

  const chunks: Buffer[] = [Buffer.from('%PDF-1.5\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  for (const [num, body] of [...objects.entries()].sort((a, b) => a[0] - b[0])) {
    chunks.push(Buffer.from(`${num} 0 obj\n`, 'latin1'), body, Buffer.from('\nendobj\n', 'latin1'));
  }
  chunks.push(Buffer.from('trailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1'));
  return new Uint8Array(Buffer.concat(chunks));
}
