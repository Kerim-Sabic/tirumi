/**
 * robots.txt. Search, answer and user-triggered crawlers are allowed; training crawlers are
 * allowed too (the lead's choice on 2026-11-29, decision 4 in docs/plans/website.md).
 */
import type { APIRoute } from 'astro';
import { brand } from '../brand';

const search = ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'PerplexityBot', 'Claude-SearchBot', 'Applebot', 'DuckDuckBot'];
const userFetchers = ['ChatGPT-User', 'Perplexity-User', 'Claude-User'];
const training = ['GPTBot', 'ClaudeBot', 'Google-Extended', 'Applebot-Extended', 'CCBot'];

const group = (title: string, agents: string[]) =>
  `# ${title}\n${agents.map((a) => `User-agent: ${a}`).join('\n')}\nAllow: /\nDisallow: /api/\n`;

export const GET: APIRoute = () => {
  const body = [
    `# robots.txt for ${brand.name} (${brand.site})`,
    '',
    group('Search and answer engines', search),
    group('Fetchers acting for a user (an assistant opening a link)', userFetchers),
    group('AI training crawlers: allowed on purpose', training),
    '# Everyone else',
    'User-agent: *',
    'Allow: /',
    '',
    `Sitemap: ${brand.site}/sitemap.xml`,
    '',
  ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
