/** Custom sitemap from routes.ts: every indexable URL with all its language alternates. */
import type { APIRoute } from 'astro';
import { allPages, alternates, routes, url } from '../routes';

const lastmod = '2026-11-29';

export const GET: APIRoute = () => {
  const entries = allPages()
    .filter(({ id }) => routes[id].index)
    .map(({ id, lang }) => {
      const alts = alternates(id)
        .map((a) => `    <xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${a.href}"/>`)
        .join('\n');
      return `  <url>\n    <loc>${url(id, lang)}</loc>\n    <lastmod>${lastmod}</lastmod>\n${alts}\n  </url>`;
    })
    .join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
