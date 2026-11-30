/**
 * CSV and TSV as tills and spreadsheets save them: ";" in a Bosnian locale (the comma is the decimal
 * mark), "," elsewhere, a tab, quotes with "" inside, CRLF, a byte order mark, UTF-8 or the old
 * Windows-1250 code page. Pure: bytes or text in, a grid of strings out.
 */

/** Text from a file's bytes: UTF-16 or UTF-8 by its byte order mark, UTF-8 when it is valid, Windows-1250 otherwise. */
export function decodeText(bytes: Uint8Array): { text: string; encoding: string } {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'utf-16le' };
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'utf-16be' };
  const body = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(body), encoding: 'utf-8' };
  } catch {
    // A till's export from an older Windows program: č ć š ž đ in code page 1250.
    try {
      return { text: new TextDecoder('windows-1250').decode(body), encoding: 'windows-1250' };
    } catch {
      return { text: new TextDecoder('utf-8').decode(body), encoding: 'utf-8' };
    }
  }
}

const DELIMITERS = [';', ',', '\t', '|'] as const;

/** The delimiter used most, evenly, over the first lines (quoted text is not counted). */
export function detectDelimiter(text: string): string {
  const lines = text.split(/\r\n|\n|\r/).filter((l) => l.trim() !== '').slice(0, 12);
  let best = ',';
  let bestScore = 0;
  for (const d of DELIMITERS) {
    const counts = lines.map((l) => {
      let inQuotes = false;
      let n = 0;
      for (const ch of l) {
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === d && !inQuotes) n += 1;
      }
      return n;
    });
    const common = Math.max(...counts, 0);
    if (common === 0) continue;
    // How many lines have as many as the commonest count: a decimal comma appears on some lines only.
    const agree = counts.filter((c) => c === common).length;
    const score = agree * 10 + common;
    if (score > bestScore) { bestScore = score; best = d; }
  }
  return best;
}

/** Rows of cells. A trailing empty line and a fully empty row are dropped; cells are trimmed. */
export function parseCsv(text: string, delimiter = detectDelimiter(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const endCell = () => { row.push(cell.trim()); cell = ''; };
  const endRow = () => {
    endCell();
    if (row.some((c) => c !== '')) rows.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i += 1; } else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') inQuotes = true;
    else if (ch === delimiter) endCell();
    else if (ch === '\n') endRow();
    else if (ch === '\r') { if (src[i + 1] === '\n') i += 1; endRow(); }
    else cell += ch;
  }
  if (cell !== '' || row.length) endRow();
  return rows;
}
