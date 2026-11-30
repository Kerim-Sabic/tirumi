/**
 * Markdown twins (".md") of the content pages: services, venue types, comparisons and guides.
 * Built from the same copy as the HTML pages, for assistants and tools that prefer plain text.
 * Only indexable pages get a twin (legal guides waiting for review do not).
 */
import { brand } from '../brand';
import { copy } from '../content';
import { guide, guidesIn, more } from '../content/more';
import type { Block, Source } from '../content/types';
import { competitorRouteIds, guideIds, languages, langsOf, path, routes, serviceIds, url, venueIds, type GuideId, type Lang, type RouteId, type ServiceId } from '../routes';
import { formatDate } from './rich';

const TWINS: readonly RouteId[] = [...serviceIds, ...venueIds, 'compare', ...competitorRouteIds, 'guides', ...guideIds];

export function hasTwin(id: RouteId, lang: Lang): boolean {
  return TWINS.includes(id) && routes[id].index && langsOf(id).includes(lang);
}

/** "/bs/vodici/x.md" for a page "/bs/vodici/x/", or null if the page has no twin. */
export function mdPath(id: RouteId, lang: Lang): string | null {
  if (!hasTwin(id, lang)) return null;
  return `${path(id, lang).replace(/\/$/, '')}.md`;
}

/** Turn site-relative links in copy into absolute ones. */
const abs = (s: string) => s.replace(/\]\((\/[^)\s]*)\)/g, (_, p) => `](${brand.site}${p})`);

function sources(items: Source[], lang: Lang): string[] {
  const m = more(lang);
  return items.map((s, i) => {
    const read = m.ui.guide.read.replace('{date}', formatDate(s.read, m.ui.months, m.ui.dateFormat));
    return `${i + 1}. [${s.title}](${s.url})${s.publisher ? `, ${s.publisher}` : ''}${s.date ? `, ${s.date}` : ''} (${read})`;
  });
}

function blocks(bs: Block[]): string[] {
  const out: string[] = [];
  for (const b of bs) {
    if ('p' in b) out.push(abs(b.p), '');
    else if ('list' in b) out.push(...b.list.map((x) => `- ${abs(x)}`), '');
    else if ('steps' in b) out.push(...b.steps.map((x, i) => `${i + 1}. ${abs(x)}`), '');
    else if ('table' in b) {
      const esc = (c: string) => abs(c).replace(/\|/g, '\\|');
      out.push(`**${b.table.caption}**`, '', `| ${b.table.head.join(' | ')} |`, `| ${b.table.head.map(() => '---').join(' | ')} |`);
      out.push(...b.table.rows.map((r) => `| ${r.map(esc).join(' | ')} |`), '');
      if (b.table.note) out.push(`_${abs(b.table.note)}_`, '');
    } else out.push(`> ${abs(b.note)}`, '');
  }
  return out;
}

export function toMarkdown(id: RouteId, lang: Lang): string {
  const t = copy(lang);
  const m = more(lang);
  const fmt = (d: string) => formatDate(d, m.ui.months, m.ui.dateFormat);
  const L: string[] = [];
  const head = (title: string, lede: string) => L.push(`# ${title}`, '', lede, '', `Source page: ${url(id, lang)}`, '');
  const faq = (title: string, items: { q: string; a: string }[]) => {
    L.push(`## ${title}`, '');
    for (const f of items) L.push(`### ${f.q}`, '', abs(f.a), '');
  };

  if ((serviceIds as readonly string[]).includes(id)) {
    const v = t.services[id as ServiceId];
    head(v.h1, v.lede);
    const f = v.feature;
    L.push(`## ${f.h2}`, '', f.intro, '');
    if (f.kind === 'steps') f.steps.forEach((s, i) => L.push(`${i + 1}. **${s.title}.** ${s.text}`));
    else if (f.kind === 'flow') {
      f.steps.forEach((s, i) => L.push(`${i + 1}. **${s.title}** (${s.who === 'tirumi' ? f.laneTirumi : f.laneYours}). ${s.text}`));
      L.push('', f.planned);
    } else if (f.kind === 'anatomy') f.notes.forEach((n, i) => L.push(`${i + 1}. **${n.title}.** ${n.text}`));
    else if (f.kind === 'gallery') f.items.forEach((it) => L.push(`- **${it.title}.** ${it.text}`));
    else if (f.kind === 'pages') { f.items.forEach((it) => L.push(`- **${it.title}.** ${it.text}`)); L.push('', f.note); }
    else if (f.kind === 'languages') f.items.forEach((it) => L.push(`- ${it.label}`));
    L.push('', `## ${v.pointsTitle}`, '', ...v.points.map((p) => `- **${p.title}.** ${p.text}`), '');
    if (v.second) L.push(`## ${v.second.h2}`, '', v.second.text, '');
    for (const sec of v.sections ?? []) L.push(`## ${sec.h2}`, '', ...sec.paras.flatMap((p) => [p, '']));
    L.push(`## ${v.limitsTitle}`, '', ...v.limits.map((l) => `- ${l}`), '');
    faq(v.faqTitle, v.faq);
    L.push(`## ${t.ui.related}`, '', ...v.related.map((r) => `- [${t.services[r].name}](${url(r, lang)}): ${t.services[r].cardLine}`), '');
  } else if ((venueIds as readonly string[]).includes(id)) {
    const v = m.venues[id as (typeof venueIds)[number]];
    head(v.h1, v.lede);
    L.push(`## ${v.night.h2}`, '', v.night.intro, '');
    v.night.steps.forEach((s, i) => L.push(`${i + 1}. **${s.when}: ${s.title}.** ${s.text}`));
    L.push('', `## ${v.setup.h2}`, '', v.setup.intro, '');
    v.setup.items.forEach((s) => L.push(`- **${s.title}.** ${s.text}`));
    L.push('', v.setup.note, '', `## ${v.fits.h2}`, '');
    v.fits.points.forEach((p) => L.push(`- **${p.title}.** ${p.text}`));
    L.push('', `## ${v.limitsTitle}`, '', ...v.limits.map((l) => `- ${l}`), '');
    L.push(`## ${m.ui.venue.services}`, '', ...v.services.map((s) => `- [${t.services[s].name}](${url(s, lang)}): ${t.services[s].cardLine}`), '');
    faq(v.faqTitle, v.faq);
  } else if ((competitorRouteIds as readonly string[]).includes(id)) {
    const c = m.compare[id as (typeof competitorRouteIds)[number]];
    head(c.h1, c.lede);
    L.push(`_${m.ui.compare.checked.replace('{date}', fmt(c.checked))}_`, '', `## ${c.short.h2}`, '', ...c.short.points.map((p) => `- ${abs(p)}`), '');
    L.push(`## ${c.table.caption}`, '', `| ${m.ui.compare.criterion} | tirumi | ${c.competitor} |`, '| --- | --- | --- |');
    L.push(...c.table.rows.map((r) => `| ${r.label} | ${abs(r.us).replace(/\|/g, '\\|')} | ${abs(r.them).replace(/\|/g, '\\|')} |`), '');
    L.push(`## ${c.theyWin.h2}`, '', ...c.theyWin.points.map((p) => `- ${abs(p)}`), '');
    L.push(`## ${c.weDiffer.h2}`, '', ...c.weDiffer.points.map((p) => `- ${abs(p)}`), '');
    L.push(`## ${c.choose.h2}`, '', ...c.choose.paras.flatMap((p) => [abs(p), '']));
    faq(c.faqTitle, c.faq);
    L.push(`## ${m.ui.compare.sources}`, '', ...sources(c.sources, lang), '');
  } else if (id === 'compare') {
    const h = m.compareHub;
    head(h.h1, h.lede);
    L.push(`_${m.ui.compare.checked.replace('{date}', fmt(h.checked))}_`, '', `## ${h.table.caption}`, '');
    L.push(`| ${h.table.cols.join(' | ')} |`, `| ${h.table.cols.map(() => '---').join(' | ')} |`);
    L.push(...h.table.rows.map((r) => `| ${r.route ? `[${r.name}](${url(r.route, lang)})` : r.name} | ${r.cells.map((c) => abs(c).replace(/\|/g, '\\|')).join(' | ')} |`), '');
    L.push(`## ${h.method.h2}`, '', ...h.method.paras.flatMap((p) => [abs(p), '']));
    L.push(`## ${h.others.h2}`, '', ...h.others.paras.flatMap((p) => [abs(p), '']));
    faq(h.faqTitle, h.faq);
    L.push(`## ${m.ui.compare.sources}`, '', ...sources(h.sources, lang), '');
  } else if (id === 'guides') {
    const h = m.guidesHub;
    head(h.h1, h.lede);
    for (const g of guidesIn(lang)) {
      if (!routes[g].index) continue;
      const p = guide(g, lang);
      L.push(`- [${p.h1}](${url(g, lang)}): ${p.cardLine}`);
    }
    L.push('', h.legalNote, '');
  } else {
    const g = guide(id as GuideId, lang);
    head(g.h1, g.lede);
    L.push(`${m.ui.guide.by} ${brand.author.name}. ${m.ui.guide.published} ${fmt(g.published)}. ${m.ui.guide.reviewed} ${fmt(g.reviewed)}.`, '');
    if (g.kind === 'legal') L.push(`> ${m.ui.guide.notLegalAdvice}`, '');
    L.push(`## ${m.ui.guide.summary}`, '', ...g.summary.map((s) => `- ${abs(s)}`), '');
    for (const s of g.sections) L.push(`## ${s.h2}`, '', ...blocks(s.body));
    if (g.faq?.length) faq(g.faqTitle ?? '', g.faq);
    L.push(`## ${m.ui.guide.sources}`, '', ...sources(g.sources, lang), '');
  }
  L.push('---', '', `${brand.name} · ${languages[lang].label} · ${brand.site}`);
  return L.join('\n');
}
