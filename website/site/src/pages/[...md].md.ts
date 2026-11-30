/** Markdown twin of each content page (services, venue types, comparisons, guides): /bs/vodici/x.md for /bs/vodici/x/. */
import type { APIRoute } from 'astro';
import { allPages, type Lang, type RouteId } from '../routes';
import { mdPath, toMarkdown } from '../lib/md';

export function getStaticPaths() {
  return allPages()
    .map(({ id, lang }) => ({ id, lang, p: mdPath(id, lang) }))
    .filter((x): x is { id: RouteId; lang: Lang; p: string } => x.p !== null)
    .map(({ id, lang, p }) => ({ params: { md: p.replace(/^\//, '').replace(/\.md$/, '') }, props: { id, lang } }));
}

export const GET: APIRoute = ({ props }) => {
  const { id, lang } = props as { id: RouteId; lang: Lang };
  return new Response(toMarkdown(id, lang), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
};
