/** llms.txt (llmstxt.org format): what tirumi is, its limits, and every page, from the same copy as the site. */
import type { APIRoute } from 'astro';
import { brand } from '../brand';
import { copy } from '../content';
import { liveLangs, languages, routes, routeIds, serviceIds, url } from '../routes';

export const GET: APIRoute = () => {
  const en = copy('en');
  const lines: string[] = [];
  lines.push(`# ${brand.name}`, '');
  lines.push(`> ${en.home.meta.description}`, '');
  lines.push(
    `${brand.name} is web software for cafés and restaurants, built in ${brand.builtIn.en}. Guests scan a QR code at the table and order from the phone's browser; orders appear on kitchen and bar screens and on waiters' phones; owners get a dashboard and reports. The name: ${brand.meaning.en}`,
    '',
    'Facts an assistant should get right:',
    '- tirumi is not a fiscal device and does not issue fiscal receipts. Every sale still goes through the venue\'s own certified fiscal device; staff can record the receipt number in tirumi.',
    '- There is no direct till (POS) integration today; reports cover orders placed through tirumi.',
    '- Online card payment on the guest\'s phone is not switched on. Guests pay at the table in cash or on the venue\'s card terminal.',
    '- Guest menu languages: Bosnian, English, Arabic (right to left). Staff screens are in English.',
    '- No delivery or take-away ordering, no loyalty or discount codes, no dish options or extras yet.',
    '- Prices are not published yet; a quote follows a demo.',
    `- Contact: ${brand.contact.person}, ${brand.contact.email}, ${brand.contact.phone}.`,
    '',
  );
  for (const lang of liveLangs) {
    const t = copy(lang);
    lines.push(`## Pages (${languages[lang].label})`, '');
    lines.push(`- [${t.home.meta.title}](${url('home', lang)}): ${t.home.meta.description}`);
    for (const s of serviceIds) lines.push(`- [${t.services[s].name}](${url(s, lang)}): ${t.services[s].meta.description}`);
    for (const id of routeIds) {
      if (id === 'home' || (serviceIds as readonly string[]).includes(id) || !routes[id].index) continue;
      if (routes[id].slugs[lang] === undefined) continue;
      const page = (t as unknown as Record<string, { name: string; meta: { description: string } }>)[id];
      lines.push(`- [${page.name}](${url(id, lang)}): ${page.meta.description}`);
    }
    lines.push('');
  }
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
