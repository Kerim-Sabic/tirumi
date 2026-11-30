/**
 * Text from a PDF that has a text layer (a menu exported from Word, Canva, InDesign, a browser), without a
 * library: the objects are found by scanning, streams are inflated by the browser, each page's content
 * stream is read for the text-showing operators with their positions, and the characters are decoded
 * through the font's ToUnicode map (or as Latin-1 for a plain font). The result is lines of text in
 * reading order, with a wide gap kept as two spaces so a price column stays apart from its dish.
 *
 * It does not read: encrypted PDFs, scans (no text), fonts that have no way to map their codes to
 * letters. For those it says so (`unreadable`), and the owner is offered the photo reader instead.
 */
import { inflate } from './zip';

export interface PdfPage {
  number: number;
  lines: string[];
}

export interface PdfText {
  pages: PdfPage[];
  pageCount: number;
  encrypted: boolean;
  /** Pages with no text we could read (scanned, or fonts without a map). */
  unreadablePages: number;
}

interface PdfObject { num: number; dict: string; stream?: Uint8Array }

const MAX_STREAM = 30_000_000;

const toBinary = (bytes: Uint8Array): string => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
};
const toBytes = (s: string): Uint8Array => {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i) & 0xff;
  return out;
};

const refOf = (text: string | undefined | null): number | null => {
  const m = /(\d+)\s+\d+\s+R/.exec(text ?? '');
  return m ? Number(m[1]) : null;
};

/** The value of a key in a dictionary's text, up to the next key (a name, a number, a ref, an array or a nested dictionary). */
function valueOf(dict: string, key: string): string | null {
  const m = new RegExp(`/${key}(?![A-Za-z0-9])\\s*`).exec(dict);
  if (!m) return null;
  let i = m.index + m[0].length;
  const start = i;
  if (dict.startsWith('<<', i)) {
    let depth = 0;
    for (; i < dict.length; i += 1) {
      if (dict.startsWith('<<', i)) { depth += 1; i += 1; } else if (dict.startsWith('>>', i)) { depth -= 1; i += 1; if (depth === 0) { i += 1; break; } }
    }
    return dict.slice(start, i);
  }
  if (dict[i] === '[') {
    let depth = 0;
    for (; i < dict.length; i += 1) {
      if (dict[i] === '[') depth += 1;
      else if (dict[i] === ']') { depth -= 1; if (depth === 0) { i += 1; break; } }
    }
    return dict.slice(start, i);
  }
  const ref = /^\d+\s+\d+\s+R/.exec(dict.slice(i));
  if (ref) return ref[0];
  const tok = /^[^\s/<>\[\]()]+/.exec(dict.slice(i));
  return tok ? tok[0] : dict[i] === '/' ? (/^\/[^\s/<>\[\]()]*/.exec(dict.slice(i))?.[0] ?? null) : null;
}

async function decodeStream(obj: PdfObject): Promise<Uint8Array | null> {
  if (!obj.stream) return null;
  const filter = valueOf(obj.dict, 'Filter') ?? '';
  if (!filter) return obj.stream;
  if (/ASCII85Decode|LZWDecode|RunLengthDecode|DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode/.test(filter)) return null;
  if (!/FlateDecode|\/Fl\b/.test(filter)) return null;
  try {
    let out = await inflate(obj.stream, 'deflate', MAX_STREAM);
    // Object streams and some content streams carry a PNG predictor; only "no predictor" and PNG up are common.
    const predictor = Number(/\/Predictor\s+(\d+)/.exec(obj.dict)?.[1] ?? 1);
    if (predictor >= 10) out = unpredict(out, Number(/\/Columns\s+(\d+)/.exec(obj.dict)?.[1] ?? 1));
    return out;
  } catch {
    return null;
  }
}

/** Undoes PNG row predictors (None, Sub, Up, Average, Paeth) on a stream. */
function unpredict(data: Uint8Array, columns: number): Uint8Array {
  const row = columns + 1;
  const rows = Math.floor(data.length / row);
  const out = new Uint8Array(rows * columns);
  for (let r = 0; r < rows; r += 1) {
    const type = data[r * row];
    for (let c = 0; c < columns; c += 1) {
      const raw = data[r * row + 1 + c];
      const left = c > 0 ? out[r * columns + c - 1] : 0;
      const up = r > 0 ? out[(r - 1) * columns + c] : 0;
      const upLeft = r > 0 && c > 0 ? out[(r - 1) * columns + c - 1] : 0;
      let v = raw;
      if (type === 1) v = raw + left;
      else if (type === 2) v = raw + up;
      else if (type === 3) v = raw + ((left + up) >> 1);
      else if (type === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - upLeft);
        v = raw + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft);
      }
      out[r * columns + c] = v & 0xff;
    }
  }
  return out;
}

/** Every object of the file, including those packed inside object streams. */
async function readObjects(bytes: Uint8Array): Promise<Map<number, PdfObject>> {
  const text = toBinary(bytes);
  const objects = new Map<number, PdfObject>();
  const re = /(?:^|[\r\n\s])(\d+)\s+(\d+)\s+obj\b/g;
  let m: RegExpExecArray | null;
  const packed: PdfObject[] = [];
  while ((m = re.exec(text))) {
    const num = Number(m[1]);
    const bodyStart = m.index + m[0].length;
    const streamAt = text.indexOf('stream', bodyStart);
    const endAt = text.indexOf('endobj', bodyStart);
    if (endAt < 0) break;
    if (streamAt >= 0 && streamAt < endAt && /^\s*<<[\s\S]*>>\s*$/.test(text.slice(bodyStart, streamAt))) {
      let dataStart = streamAt + 6;
      if (text[dataStart] === '\r') dataStart += 1;
      if (text[dataStart] === '\n') dataStart += 1;
      const dict = text.slice(bodyStart, streamAt);
      const declared = Number(/\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict)?.[1] ?? NaN);
      let dataEnd = Number.isFinite(declared) && text.startsWith('endstream', dataStart + declared + (text[dataStart + declared] === '\r' ? 2 : text[dataStart + declared] === '\n' ? 1 : 0)) ? dataStart + declared : text.indexOf('endstream', dataStart);
      if (dataEnd < 0) dataEnd = endAt;
      const obj: PdfObject = { num, dict, stream: bytes.subarray(dataStart, dataEnd) };
      objects.set(num, obj);
      if (/\/Type\s*\/ObjStm/.test(dict)) packed.push(obj);
      re.lastIndex = Math.max(re.lastIndex, endAt);
    } else {
      objects.set(num, { num, dict: text.slice(bodyStart, endAt).trim() });
      re.lastIndex = endAt;
    }
  }
  for (const holder of packed) {
    const data = await decodeStream(holder);
    if (!data) continue;
    const s = toBinary(data);
    const n = Number(/\/N\s+(\d+)/.exec(holder.dict)?.[1] ?? 0);
    const first = Number(/\/First\s+(\d+)/.exec(holder.dict)?.[1] ?? 0);
    const header = s.slice(0, first).trim().split(/\s+/).map(Number);
    for (let i = 0; i < n; i += 1) {
      const num = header[i * 2];
      const offset = header[i * 2 + 1];
      if (!Number.isFinite(num) || !Number.isFinite(offset)) continue;
      const end = i + 1 < n ? first + header[(i + 1) * 2 + 1] : s.length;
      if (!objects.has(num)) objects.set(num, { num, dict: s.slice(first + offset, end).trim() });
    }
  }
  return objects;
}

// ----------------------------------------------------------------------------- fonts

interface FontMap {
  /** Bytes per character code: 2 for a composite font, 1 for a simple one. */
  width: 1 | 2;
  map: Map<number, string> | null;
  /** Advance of a character code in thousandths of the font size. */
  advance: (code: number) => number;
}

const hexToCode = (h: string): number => parseInt(h, 16);
const hexToText = (h: string): string => {
  let out = '';
  for (let i = 0; i + 3 < h.length + 1; i += 4) out += String.fromCharCode(parseInt(h.slice(i, i + 4), 16));
  return out;
};

/** A ToUnicode CMap: bfchar and bfrange sections. */
export function parseToUnicode(cmap: string): { map: Map<number, string>; width: 1 | 2 } {
  const map = new Map<number, string>();
  let width: 1 | 2 = 1;
  const space = /begincodespacerange([\s\S]*?)endcodespacerange/.exec(cmap);
  if (space && /<[0-9a-fA-F]{4}>/.test(space[1])) width = 2;
  for (const block of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) map.set(hexToCode(m[1]), hexToText(m[2]));
  }
  for (const block of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g)) {
      const lo = hexToCode(m[1]);
      const hi = hexToCode(m[2]);
      if (hi - lo > 65_535) continue;
      if (m[3].startsWith('[')) {
        const list = [...m[3].matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => hexToText(x[1]));
        list.forEach((t, i) => map.set(lo + i, t));
      } else {
        const start = hexToText(m[3].slice(1, -1));
        for (let c = lo; c <= hi; c += 1) {
          const last = start.charCodeAt(start.length - 1) + (c - lo);
          map.set(c, start.slice(0, -1) + String.fromCharCode(last));
        }
      }
    }
  }
  return { map, width };
}

// A few glyph names a Slavic menu needs when a plain font names them in /Differences.
const GLYPHS: Record<string, string> = {
  ccaron: 'č', Ccaron: 'Č', cacute: 'ć', Cacute: 'Ć', scaron: 'š', Scaron: 'Š', zcaron: 'ž', Zcaron: 'Ž', dcroat: 'đ', Dcroat: 'Đ', Dcaron: 'Đ',
  space: ' ', hyphen: '-', endash: '–', emdash: '—', period: '.', comma: ',', colon: ':', semicolon: ';', slash: '/', parenleft: '(', parenright: ')',
  euro: '€', Euro: '€', ampersand: '&', percent: '%', plus: '+', equal: '=', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
};

/** Reads the numbers of an array text such as "[ 250 [ 500 600 ] 3 5 400 ]" for the /W of a CID font. */
function cidWidths(text: string): Map<number, number> {
  const out = new Map<number, number>();
  const tokens = text.replace(/\[/g, ' [ ').replace(/\]/g, ' ] ').trim().split(/\s+/);
  let i = tokens[0] === '[' ? 1 : 0;
  while (i < tokens.length && tokens[i] !== ']') {
    const first = Number(tokens[i]);
    if (tokens[i + 1] === '[') {
      let c = first; i += 2;
      while (i < tokens.length && tokens[i] !== ']') { out.set(c, Number(tokens[i])); c += 1; i += 1; }
      i += 1;
    } else {
      const last = Number(tokens[i + 1]);
      const w = Number(tokens[i + 2]);
      if (Number.isFinite(first) && Number.isFinite(last) && last - first < 70_000) for (let c = first; c <= last; c += 1) out.set(c, w);
      i += 3;
    }
  }
  return out;
}

async function advanceOf(font: PdfObject, subtype: string, objects: Map<number, PdfObject>): Promise<(code: number) => number> {
  const resolve = (v: string | null): string | null => (v && !v.startsWith('<<') && !v.startsWith('[') && refOf(v) !== null ? objects.get(refOf(v) as number)?.dict ?? null : v);
  if (subtype === '/Type0') {
    let desc = resolve(valueOf(font.dict, 'DescendantFonts'));
    const ref = desc ? refOf(desc) : null;
    if (desc && ref !== null) desc = objects.get(ref)?.dict ?? null;
    if (!desc) return () => 1000;
    const dw = Number(valueOf(desc, 'DW') ?? 1000);
    const w = resolve(valueOf(desc, 'W'));
    const widths = w ? cidWidths(w) : new Map<number, number>();
    return (code) => widths.get(code) ?? dw;
  }
  const first = Number(valueOf(font.dict, 'FirstChar') ?? 0);
  const list = resolve(valueOf(font.dict, 'Widths'));
  const widths = list ? list.replace(/[\[\]]/g, ' ').trim().split(/\s+/).map(Number) : [];
  return (code) => widths[code - first] ?? 500;
}

async function loadFonts(resources: string, objects: Map<number, PdfObject>): Promise<Map<string, FontMap>> {
  const fonts = new Map<string, FontMap>();
  let fontDict = valueOf(resources, 'Font');
  if (fontDict && !fontDict.startsWith('<<')) fontDict = objects.get(refOf(fontDict) ?? -1)?.dict ?? null;
  if (!fontDict) return fonts;
  for (const m of fontDict.matchAll(/\/([A-Za-z0-9_.+-]+)\s+(\d+)\s+\d+\s+R/g)) {
    const obj = objects.get(Number(m[2]));
    if (!obj) continue;
    const subtype = valueOf(obj.dict, 'Subtype') ?? '';
    const toUni = refOf(valueOf(obj.dict, 'ToUnicode'));
    let map: Map<number, string> | null = null;
    let width: 1 | 2 = subtype === '/Type0' ? 2 : 1;
    if (toUni !== null) {
      const data = await decodeStream(objects.get(toUni) ?? { num: -1, dict: '' });
      if (data) {
        const parsed = parseToUnicode(toBinary(data));
        map = parsed.map;
        if (subtype !== '/Type0') width = parsed.width;
      }
    }
    if (!map && subtype !== '/Type0') {
      // A plain font with /Differences: codes to glyph names to letters.
      let enc = valueOf(obj.dict, 'Encoding');
      if (enc && !enc.startsWith('<<') && !enc.startsWith('/')) enc = objects.get(refOf(enc) ?? -1)?.dict ?? null;
      const diff = enc ? valueOf(enc, 'Differences') : null;
      if (diff) {
        map = new Map();
        let code = 0;
        for (const tok of diff.replace(/^\[|\]$/g, '').trim().split(/\s+/)) {
          if (/^\d+$/.test(tok)) code = Number(tok);
          else if (tok.startsWith('/')) { const g = GLYPHS[tok.slice(1)]; if (g) map.set(code, g); code += 1; }
        }
      }
    }
    if (subtype === '/Type0' && !map) continue; // codes cannot be turned into letters
    fonts.set(m[1], { width, map, advance: await advanceOf(obj, subtype, objects) });
  }
  return fonts;
}

// -------------------------------------------------------------------- content streams

interface Fragment { x: number; y: number; w: number; text: string; size: number }

type Operand = number | string | (number | string)[] | { name: string } | { hex: string };

function decodeBytes(codes: Uint8Array, font: FontMap | undefined): string {
  let out = '';
  if (font?.width === 2) {
    for (let i = 0; i + 1 < codes.length; i += 2) out += font.map?.get((codes[i] << 8) | codes[i + 1]) ?? '';
    return out;
  }
  for (const c of codes) out += font?.map?.get(c) ?? (c >= 0x20 && c !== 0x7f ? String.fromCharCode(c) : c === 0x09 ? ' ' : '');
  return out;
}

/** Walks one content stream, returning the text fragments with their positions. */
function readContent(content: string, fonts: Map<string, FontMap>): Fragment[] {
  const out: Fragment[] = [];
  const stack: Operand[] = [];
  let font: FontMap | undefined;
  let size = 10;
  let tm = [1, 0, 0, 1, 0, 0];
  let lm = [1, 0, 0, 1, 0, 0];
  let ctm = [1, 0, 0, 1, 0, 0];
  const saved: number[][] = [];
  let leading = 0;
  let charSpace = 0;
  let wordSpace = 0;
  let i = 0;
  const n = content.length;

  /** Draws a string at the text position and moves the position along by what it measures. */
  const show = (codes: Uint8Array) => {
    const text = decodeBytes(codes, font);
    const per = font?.width ?? 1;
    let units = 0;
    let chars = 0;
    for (let k = 0; k + per <= codes.length; k += per) {
      const code = per === 2 ? (codes[k] << 8) | codes[k + 1] : codes[k];
      units += font ? font.advance(code) : 500;
      chars += 1;
      if (per === 1 && code === 32) units += (wordSpace / size) * 1000;
    }
    const advance = (units / 1000) * size + chars * charSpace;
    const x = tm[4] * ctm[0] + tm[5] * ctm[2] + ctm[4];
    const y = tm[4] * ctm[1] + tm[5] * ctm[3] + ctm[5];
    const scale = Math.abs(tm[0] * ctm[0]) || 1;
    if (text) out.push({ x, y, w: advance * scale, text, size: size * (Math.abs(tm[3] * ctm[3]) || 1) });
    tm[4] += advance * tm[0];
  };
  const bytesOf = (v: Operand | undefined): Uint8Array | null => {
    if (typeof v === 'string') return toBytes(v);
    if (v && typeof v === 'object' && 'hex' in v) {
      const h = v.hex.replace(/\s+/g, '');
      const bytes = new Uint8Array(Math.ceil(h.length / 2));
      for (let k = 0; k < bytes.length; k += 1) bytes[k] = parseInt(h.slice(k * 2, k * 2 + 2).padEnd(2, '0'), 16);
      return bytes;
    }
    return null;
  };
  const move = (tx: number, ty: number) => {
    lm = [lm[0], lm[1], lm[2], lm[3], lm[4] + tx * lm[0] + ty * lm[2], lm[5] + tx * lm[1] + ty * lm[3]];
    tm = [...lm];
  };

  while (i < n) {
    const ch = content[i];
    if (ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t' || ch === '\f' || ch === '\0') { i += 1; continue; }
    if (ch === '%') { while (i < n && content[i] !== '\n' && content[i] !== '\r') i += 1; continue; }
    if (ch === '(') {
      let depth = 1;
      let s = '';
      i += 1;
      while (i < n && depth > 0) {
        const c = content[i];
        if (c === '\\') {
          const d = content[i + 1];
          if (d >= '0' && d <= '7') {
            let oct = d; let k = 2;
            while (k <= 3 && content[i + k] >= '0' && content[i + k] <= '7') { oct += content[i + k]; k += 1; }
            s += String.fromCharCode(parseInt(oct, 8) & 0xff); i += k;
          } else {
            const map: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
            if (d === '\n') i += 2;
            else if (d === '\r') i += content[i + 2] === '\n' ? 3 : 2;
            else { s += map[d] ?? d; i += 2; }
          }
        } else if (c === '(') { depth += 1; s += c; i += 1; }
        else if (c === ')') { depth -= 1; if (depth > 0) s += c; i += 1; }
        else { s += c; i += 1; }
      }
      stack.push(s);
      continue;
    }
    if (ch === '<' && content[i + 1] !== '<') {
      const end = content.indexOf('>', i);
      if (end < 0) break;
      stack.push({ hex: content.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    if (ch === '<' || ch === '>') { i += 2; continue; }
    if (ch === '[') {
      // An array of strings and numbers (TJ). Parse it flat.
      const arr: (number | string)[] = [];
      i += 1;
      while (i < n && content[i] !== ']') {
        const c = content[i];
        if (c === '(') {
          let depth = 1; let s = ''; i += 1;
          while (i < n && depth > 0) {
            const d = content[i];
            if (d === '\\') {
              const e = content[i + 1];
              if (e >= '0' && e <= '7') { let oct = e; let k = 2; while (k <= 3 && content[i + k] >= '0' && content[i + k] <= '7') { oct += content[i + k]; k += 1; } s += String.fromCharCode(parseInt(oct, 8) & 0xff); i += k; }
              else { const map: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }; if (e === '\n') i += 2; else if (e === '\r') i += content[i + 2] === '\n' ? 3 : 2; else { s += map[e] ?? e; i += 2; } }
            } else if (d === '(') { depth += 1; s += d; i += 1; }
            else if (d === ')') { depth -= 1; if (depth > 0) s += d; i += 1; }
            else { s += d; i += 1; }
          }
          arr.push(s);
        } else if (c === '<') {
          const end = content.indexOf('>', i);
          if (end < 0) break;
          const h = content.slice(i + 1, end).replace(/\s+/g, '');
          let s = '';
          for (let k = 0; k < h.length; k += 2) s += String.fromCharCode(parseInt(h.slice(k, k + 2).padEnd(2, '0'), 16));
          arr.push(s);
          i = end + 1;
        } else if (/[-+.\d]/.test(c)) {
          let k = i; while (k < n && /[-+.\d]/.test(content[k])) k += 1;
          arr.push(Number(content.slice(i, k))); i = k;
        } else i += 1;
      }
      i += 1;
      stack.push(arr);
      continue;
    }
    if (ch === '/') {
      let k = i + 1;
      while (k < n && !/[\s/<>\[\]()%]/.test(content[k])) k += 1;
      stack.push({ name: content.slice(i + 1, k) });
      i = k;
      continue;
    }
    // A number or an operator.
    let k = i;
    while (k < n && !/[\s/<>\[\]()%]/.test(content[k])) k += 1;
    const tok = content.slice(i, k);
    i = k;
    if (tok === '' ) { i += 1; continue; }
    if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(tok)) { stack.push(Number(tok)); continue; }
    const nums = stack.filter((v): v is number => typeof v === 'number');
    switch (tok) {
      case 'BT': tm = [1, 0, 0, 1, 0, 0]; lm = [1, 0, 0, 1, 0, 0]; break;
      case 'Tf': {
        const name = stack.find((v): v is { name: string } => typeof v === 'object' && v !== null && !Array.isArray(v) && 'name' in v);
        if (name) font = fonts.get(name.name);
        if (nums.length) size = nums[nums.length - 1];
        break;
      }
      case 'Td': if (nums.length >= 2) move(nums[nums.length - 2], nums[nums.length - 1]); break;
      case 'TD': if (nums.length >= 2) { leading = -nums[nums.length - 1]; move(nums[nums.length - 2], nums[nums.length - 1]); } break;
      case 'TL': if (nums.length) leading = nums[nums.length - 1]; break;
      case 'T*': move(0, -leading); break;
      case 'Tm': if (nums.length >= 6) { tm = nums.slice(-6); lm = [...tm]; } break;
      case 'Tj': { const b = bytesOf(stack[stack.length - 1]); if (b) show(b); break; }
      case "'": { move(0, -leading); const b = bytesOf(stack[stack.length - 1]); if (b) show(b); break; }
      case '"': { move(0, -leading); const b = bytesOf(stack[stack.length - 1]); if (b) show(b); break; }
      case 'TJ': {
        const arr = stack[stack.length - 1];
        if (Array.isArray(arr)) {
          for (const part of arr) {
            if (typeof part === 'number') tm[4] -= (part / 1000) * size * tm[0];
            else show(toBytes(part));
          }
        }
        break;
      }
      case 'Tc': if (nums.length) charSpace = nums[nums.length - 1]; break;
      case 'Tw': if (nums.length) wordSpace = nums[nums.length - 1]; break;
      case 'q': saved.push([...ctm]); break;
      case 'Q': { const back = saved.pop(); if (back) ctm = back; break; }
      case 'cm': if (nums.length >= 6) {
        const [a, b, c, d, e, f] = nums.slice(-6);
        ctm = [a * ctm[0] + b * ctm[2], a * ctm[1] + b * ctm[3], c * ctm[0] + d * ctm[2], c * ctm[1] + d * ctm[3], e * ctm[0] + f * ctm[2] + ctm[4], e * ctm[1] + f * ctm[3] + ctm[5]];
        break;
      }
      default: break;
    }
    stack.length = 0;
  }
  return out;
}

// ----------------------------------------------------------------------------- lines

/** Fragments of one page to lines of text, top to bottom; a two-column page is read column by column. */
export function fragmentsToLines(fragments: Fragment[]): string[] {
  if (!fragments.length) return [];
  const columns = splitColumns(fragments);
  return columns.flatMap((col) => linesOf(col));
}

function linesOf(fragments: Fragment[]): string[] {
  const sorted = [...fragments].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Fragment[][] = [];
  for (const f of sorted) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(line[0].y - f.y) <= Math.max(1.5, f.size * 0.4)) line.push(f);
    else lines.push([f]);
  }
  return lines.map((line) => {
    line.sort((a, b) => a.x - b.x);
    let text = '';
    let prevEnd = -Infinity;
    for (const f of line) {
      if (text) {
        const gap = f.x - prevEnd;
        if (gap > f.size * 1.6) text = `${text.trimEnd()}  `;
        else if (gap > f.size * 0.15 && !text.endsWith(' ')) text += ' ';
      }
      text += f.text;
      prevEnd = f.x + f.w;
    }
    return text.replace(/ {3,}/g, '  ').trim();
  }).filter(Boolean);
}

/**
 * One column, or two. Text in a column starts at the column's left edge: when the words that start a
 * piece of text pile up at two different x positions, far apart, each with a fifth or more of them, the
 * page is in two columns and is split just left of the second one. (The gap between a dish and its
 * price, and a title across the page, do not look like this.)
 */
function splitColumns(fragments: Fragment[]): Fragment[][] {
  const words = fragments.filter((f) => /^[A-Za-zÀ-žČĆŠŽĐčćšžđ]/.test(f.text));
  if (words.length < 12) return [fragments];
  const lo = Math.min(...fragments.map((f) => f.x));
  const hi = Math.max(...fragments.map((f) => f.x + f.w));
  const span = hi - lo;
  if (span < 200) return [fragments];
  const sizes = fragments.map((f) => f.size).sort((a, b) => a - b);
  const unit = Math.max(2, (sizes[Math.floor(sizes.length / 2)] || 10) * 0.8);
  const bins = new Map<number, { count: number; x: number }>();
  for (const w of words) {
    const key = Math.round(w.x / unit);
    const bin = bins.get(key) ?? { count: 0, x: w.x };
    bin.count += 1;
    bins.set(key, bin);
  }
  const peaks = [...bins.values()].filter((b) => b.count >= words.length * 0.2).sort((a, b) => a.x - b.x);
  if (peaks.length < 2) return [fragments];
  const first = peaks[0];
  const last = peaks[peaks.length - 1];
  if (last.x - first.x < span * 0.3) return [fragments];
  const cut = last.x - unit;
  const left = fragments.filter((f) => f.x < cut);
  const right = fragments.filter((f) => f.x >= cut);
  if (left.length < 5 || right.length < 5) return [fragments];
  return [left, right];
}

/** Pages of the document in order. */
function pageOrder(objects: Map<number, PdfObject>): PdfObject[] {
  const catalog = [...objects.values()].find((o) => /\/Type\s*\/Catalog/.test(o.dict));
  const root = refOf(catalog ? valueOf(catalog.dict, 'Pages') : null);
  const pages: PdfObject[] = [];
  const seen = new Set<number>();
  const walk = (num: number, inherited: string) => {
    const o = objects.get(num);
    if (!o || seen.has(num)) return;
    seen.add(num);
    const resources = valueOf(o.dict, 'Resources') ?? inherited;
    const kids = valueOf(o.dict, 'Kids');
    if (kids) for (const m of kids.matchAll(/(\d+)\s+\d+\s+R/g)) walk(Number(m[1]), resources);
    else if (/\/Type\s*\/Page(?![s\w])/.test(o.dict)) pages.push({ ...o, dict: o.dict.includes('/Resources') ? o.dict : `${o.dict} /Resources ${resources}` });
  };
  if (root !== null) walk(root, '');
  if (pages.length) return pages;
  return [...objects.values()].filter((o) => /\/Type\s*\/Page(?![s\w])/.test(o.dict));
}

export async function readPdfText(bytes: Uint8Array): Promise<PdfText> {
  const head = toBinary(bytes.subarray(0, Math.min(bytes.length, 1024)));
  if (!head.includes('%PDF')) throw new Error('This is not a PDF file');
  const tail = toBinary(bytes.subarray(Math.max(0, bytes.length - 4096)));
  if (/\/Encrypt\b/.test(tail) || /\/Encrypt\b/.test(head)) return { pages: [], pageCount: 0, encrypted: true, unreadablePages: 0 };
  const objects = await readObjects(bytes);
  const pages = pageOrder(objects);
  const result: PdfPage[] = [];
  let unreadable = 0;
  for (let p = 0; p < pages.length; p += 1) {
    const page = pages[p];
    let resources = valueOf(page.dict, 'Resources') ?? '';
    if (resources && !resources.startsWith('<<')) resources = objects.get(refOf(resources) ?? -1)?.dict ?? '';
    const fonts = await loadFonts(resources, objects);
    const contents = valueOf(page.dict, 'Contents') ?? '';
    const refs = contents.startsWith('[') ? [...contents.matchAll(/(\d+)\s+\d+\s+R/g)].map((m) => Number(m[1])) : [refOf(contents)].filter((r): r is number => r !== null);
    let text = '';
    for (const r of refs) {
      const data = await decodeStream(objects.get(r) ?? { num: -1, dict: '' });
      if (data) text += `${toBinary(data)}\n`;
    }
    const lines = fragmentsToLines(readContent(text, fonts));
    if (!lines.length) unreadable += 1;
    result.push({ number: p + 1, lines });
  }
  return { pages: result, pageCount: pages.length, encrypted: false, unreadablePages: unreadable };
}
