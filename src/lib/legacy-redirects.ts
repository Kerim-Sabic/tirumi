/**
 * The permanent redirects of the pack's hosting rules, followed by the app itself.
 *
 * Netlify answers them on a first visit. A phone that has opened the site
 * before is answered by the service worker instead, which serves the app for
 * every address and never asks Netlify — so an old printed QR code or an old
 * link to the site landed on "Page not found". The app reads the very same
 * rules (restaurants/<id>/hosting/_redirects, through the pack's redirects
 * part), so there is one list.
 */
import rules from '../../restaurants/active/redirects';

/** `from → to` for every exact-path permanent redirect in a _redirects file. */
export function parseRedirects(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of text.split('\n')) {
    const [from, to, status] = line.trim().split(/\s+/);
    if (!from || from.startsWith('#') || from.includes('*') || !to) continue;
    if (!/^30[1278]$/.test(status ?? '')) continue;
    map.set(from, to);
  }
  return map;
}

/** The photos' folder is no page: home (PHOTO_FOLDER in ./seo/static-pages.ts, which every site's rules start with). */
const APP_RULES = ['/site / 301', '/site/ / 301'];

const REDIRECTS = parseRedirects([rules, ...APP_RULES].join('\n'));

/** Where an old address lives now, or null. */
export const legacyRedirect = (pathname: string): string | null => REDIRECTS.get(pathname) ?? null;
