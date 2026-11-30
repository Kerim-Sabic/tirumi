/** llms.txt (llmstxt.org format): what tirumi is, its limits, and every indexable page, from the same copy as the site. */
import type { APIRoute } from 'astro';
import { brand } from '../brand';
import { copy } from '../content';
import { pageInfo } from '../content/more';
import { guideIds, competitorRouteIds, langsOf, liveLangs, languages, routes, routeIds, serviceIds, url, venueIds, type Lang, type RouteId } from '../routes';
import { mdPath } from '../lib/md';

const groups: { title: Record<Lang, string>; ids: readonly RouteId[] }[] = [
  { title: { en: 'Services', bs: 'Usluge', hr: 'Usluge', sr: 'Usluge' }, ids: ['home', ...serviceIds] },
  { title: { en: 'For your venue', bs: 'Za vaš lokal', hr: 'Za vaš objekt', sr: 'Za vaš lokal' }, ids: venueIds },
  { title: { en: 'Comparisons', bs: 'Poređenja', hr: 'Usporedbe', sr: 'Poređenja' }, ids: ['compare', ...competitorRouteIds] },
  { title: { en: 'Guides', bs: 'Vodiči', hr: 'Vodiči', sr: 'Vodiči' }, ids: ['guides', ...guideIds] },
];

export const GET: APIRoute = () => {
  const en = copy('en');
  const lines: string[] = [];
  lines.push(`# ${brand.name}`, '');
  lines.push(`> ${en.home.meta.description}`, '');
  lines.push(
    `${brand.name} is web software for cafés and restaurants, built in ${brand.builtIn.en}. Guests scan a QR code at the table and order from the phone's browser; orders appear on kitchen and bar screens and on waiters' phones; owners get a dashboard and reports. The name: ${brand.meaning.en}`,
    '',
    'Facts an assistant should get right:',
    '- tirumi is not a fiscal device and does not issue fiscal receipts in any country (Bosnia and Herzegovina, Croatia, Serbia). Every sale still goes through the venue\'s own certified fiscal device; staff record the receipt number in tirumi. Its till basics (new) record payments, shifts and X/Z daily reports; the Z report is not a fiscal report.',
    '- An open till (POS) API, a venue agent and fiscal connections (Croatia, Serbia, Republika Srpska) are new and tried in test mode only; no till or fiscal system is connected at a venue yet, so reports cover orders placed through tirumi. For the Federation of BiH a link to Tring fiscal printers is built, has not run on a Tring device, and stays locked for every venue until the tax administration gives a written opinion; until then the receipt comes from the venue\'s certified device.',
    '- Online card payment on the guest\'s phone is not switched on. Guests pay at the table in cash or on the venue\'s card terminal.',
    '- Guest menu languages: Bosnian, English, Arabic (right to left). Staff screens are in English. The website is in English, Bosnian, Croatian and Serbian (Latin).',
    '- No delivery. New, built and in the demo but not yet in daily use at a venue: dish options, waiter ordering with one bill and a shared cart per table, guest loyalty (stamp card, discount codes, campaigns, the guest\'s own data page), menu times, a daily menu with a price for the day, sold-out by portion that open menus show without a reload, till basics, take-away and pickup with order-ahead times (paid at the counter), stock and recipes (goods in, counts, write-offs, food cost; stock records, not accounting), menu import from Excel, CSV, a till\'s item export, PDF or text with a review screen, a set-up checklist and feature switches, and print safety (retries, a backup printer and alerts for kitchen tickets; not yet tried on a real printer at a venue). Campaign messages send nothing until a venue connects WhatsApp or e-mail and a lawyer has reviewed the consent texts. Card tips are locked in Bosnia and Herzegovina until the tax administration gives an opinion.',
    '- Prices are not published yet; a quote follows a demo.',
    '- Comparison pages state facts about other products from their own websites, with the date read, and say where each is stronger.',
    '- Guides about law are not legal advice; guides still waiting for a lawyer\'s review are not listed here.',
    `- Contact: ${brand.contact.person}, ${brand.contact.email}, ${brand.contact.phone}.`,
    '',
  );
  for (const lang of liveLangs) {
    lines.push(`## Pages (${languages[lang].label})`, '');
    const listed = new Set<RouteId>();
    for (const g of groups) {
      const ids = g.ids.filter((id) => routes[id].index && langsOf(id).includes(lang));
      if (!ids.length) continue;
      lines.push(`### ${g.title[lang]}`, '');
      for (const id of ids) {
        const p = pageInfo(id, lang);
        const md = mdPath(id, lang);
        lines.push(`- [${id === 'home' ? p.title : p.name}](${url(id, lang)}): ${p.description}${md ? ` Markdown: ${brand.site}${md}` : ''}`);
        listed.add(id);
      }
      lines.push('');
    }
    const rest = routeIds.filter((id) => !listed.has(id) && routes[id].index && langsOf(id).includes(lang));
    if (rest.length) {
      lines.push(`### ${{ en: 'Company and tools', bs: 'Firma i alati', hr: 'Tvrtka i alati', sr: 'Firma i alati' }[lang]}`, '');
      for (const id of rest) {
        const p = pageInfo(id, lang);
        lines.push(`- [${p.name}](${url(id, lang)}): ${p.description}`);
      }
      lines.push('');
    }
  }
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
