/** Inline links in copy: "text [label](url) text" -> segments. Nothing else is parsed. */
export type Seg = { text: string; href?: string };

export function segments(s: string): Seg[] {
  const out: Seg[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (const m of s.matchAll(re)) {
    if (m.index! > last) out.push({ text: s.slice(last, m.index) });
    out.push({ text: m[1], href: m[2] });
    last = m.index! + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

/** The same text without link markup (for JSON-LD, meta and markdown-free contexts). */
export function plain(s: string): string {
  return s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1');
}

/** Format an ISO date with the language's month names and pattern from copy. */
export function formatDate(iso: string, months: string[], pattern: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return pattern
    .replace('{d}', String(d))
    .replace('{month}', months[m - 1])
    .replace('{m}', String(m))
    .replace('{y}', String(y));
}
