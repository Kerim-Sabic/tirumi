/**
 * The Vite plugin that makes a build (and the dev server) the pack's site:
 *
 *   - its static files over the shared ones (./public-overlay.mjs): the pack's
 *     restaurants/<id>/public/ wins over public/;
 *   - what the pack lacks and the build can make from its facts: its web
 *     manifests and icons (./brand-assets.mjs, when a pack ships none);
 *   - its hosting rules: _redirects and _headers, the pack's own
 *     (restaurants/<id>/hosting/) merged with the app's (src/lib/seo/static-pages.ts);
 *   - index.html's head, filled in from the pack's hosting part (fillHead).
 *
 * Loaded by vite.config.ts through ./load-ts.mjs, after the pack is switched
 * on, so it always reads the pack the build is of.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Plugin } from 'vite';
import pack from '../../restaurants/active/pack';
import hosting from '../../restaurants/active/hosting';
import { PACK_ID } from '../../restaurants/active/id';
import type { RestaurantPack } from '../../restaurants/types';
import type { HtmlHead, PhotoPreload, WebManifest } from '../../restaurants/types-hosting';
import { siteHeaders, siteRedirects } from '../../src/lib/seo/static-pages';
import { ROOT, packDir, publicFile } from './active.mjs';
import { mergedPublicDir, overlay, packPublicMiddleware, SHARED_PUBLIC } from './public-overlay.mjs';

export { hosting, pack };

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The calls index.html's preload helper makes on "/" for these photographs. */
export const preloadCalls = (photos: PhotoPreload[]) =>
  photos.map((p) => `preload('${p.name}', [${p.widths.join(', ')}], '${p.media}');`);

/**
 * index.html with the pack's head filled in: every %PACK_…% placeholder, in
 * the file's own line endings and indentation. A placeholder alone on its
 * line becomes as many lines as it has values, or none.
 */
export function fillHead(html: string, head: HtmlHead): string {
  const eol = html.includes('\r\n') ? '\r\n' : '\n';
  const lines = (name: string, values: string[]) => (text: string) =>
    text.replace(new RegExp(`^([ \\t]*)%PACK_${name}%\\r?\\n`, 'm'), (_all, indent: string) =>
      values.map((v) => `${v ? indent + v : ''}${eol}`).join(''));
  const meta = [
    `<title>${escape(head.title)}</title>`,
    `<meta name="description" content="${escape(head.description)}" />`,
    `<meta name="author" content="${escape(head.author)}" />`,
    '',
    '<meta property="og:type" content="website" />',
    `<meta property="og:site_name" content="${escape(head.author)}" />`,
    ...(head.ogImage ? [
      `<meta property="og:image" content="${escape(head.ogImage)}" />`,
      '<meta property="og:image:width" content="1200" />',
      '<meta property="og:image:height" content="630" />',
    ] : []),
    `<meta property="og:title" content="${escape(head.title)}" />`,
    `<meta property="og:description" content="${escape(head.description)}" />`,
    '',
    `<meta name="twitter:card" content="${head.ogImage ? 'summary_large_image' : 'summary'}" />`,
    ...(head.ogImage ? [`<meta name="twitter:image" content="${escape(head.ogImage)}" />`] : []),
    `<meta name="twitter:title" content="${escape(head.title)}" />`,
    `<meta name="twitter:description" content="${escape(head.description)}" />`,
  ];
  const steps = [
    // The note at the top of index.html is for whoever edits it, not for the page.
    (text: string) => text.replace(/<!--\s*Every %PACK_[\s\S]*?-->\r?\n/, ''),
    (text: string) => text
      .replace(/%PACK_THEME_COLOR%/g, escape(head.themeColor))
      .replace(/%PACK_APP_TITLE%/g, escape(head.appTitle))
      .replace(/%PACK_APPLE_TOUCH_ICON%/g, escape(head.appleTouchIcon))
      .replace(/%PACK_ICON%/g, escape(head.icon)),
    lines('FONT_PRELOADS', head.fonts.map((f) => `<link rel="preload" as="font" type="font/woff2" href="${escape(f)}" crossorigin />`)),
    lines('DNS_PREFETCH', head.dnsPrefetch.map((h) => `<link rel="dns-prefetch" href="${escape(h)}" />`)),
    lines('HOME_PRELOAD', preloadCalls(head.homePreload)),
    lines('META', meta),
  ];
  return steps.reduce((text, step) => step(text), html);
}

interface BrandAssets {
  generatedBrandFiles(pack: RestaurantPack, options?: { logo?: string }): Promise<Map<string, Buffer | string>>;
  venueManifests(pack: RestaurantPack, slug: string): { guest: WebManifest };
}

/** scripts/pack/brand-assets.mjs, loaded as it is (plain JavaScript, run by Node itself). */
export const brandAssets = (): Promise<BrandAssets> =>
  import(pathToFileURL(path.join(ROOT, 'scripts', 'pack', 'brand-assets.mjs')).href) as Promise<BrandAssets>;

/** The pack's source logo for generated icons, restaurants/<id>/brand/logo.svg or .png, if it has one. */
function packLogo(): string | undefined {
  return ['svg', 'png'].map((ext) => path.join(packDir(PACK_ID), 'brand', `logo.${ext}`)).find((file) => existsSync(file));
}

/** A file of the pack's hosting rules, restaurants/<id>/hosting/<name>, or null. */
function packRules(name: '_redirects' | '_headers'): string | null {
  const file = path.join(packDir(PACK_ID), 'hosting', name);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

/**
 * The installed app of the site whose home is `home` (vite-plugin-pwa writes
 * it to /manifest.webmanifest): the pack's own (hosting.appManifests), else
 * the file its brand names, else one made from its facts.
 */
export async function appManifest(home: string): Promise<WebManifest> {
  const own = hosting.appManifests[home];
  if (own) return own;
  const venue = pack.venues[home];
  const file = venue.brand.manifest === '/manifest.webmanifest' ? null : publicFile(venue.brand.manifest, PACK_ID);
  if (file) return JSON.parse(readFileSync(file, 'utf8')) as WebManifest;
  return (await brandAssets()).venueManifests(pack, home).guest;
}

/**
 * public/sw-push.js as the build writes it: with each venue's alert icon, by
 * its name and slug in lower case, and the default venue's for an alert
 * that names none.
 */
export function swPush(shared: string = readFileSync(path.join(SHARED_PUBLIC, 'sw-push.js'), 'utf8')): string {
  const icons: Record<string, string> = {};
  for (const venue of Object.values(pack.venues)) {
    icons[venue.name.trim().toLowerCase()] = venue.brand.icon;
    icons[venue.slug] = venue.brand.icon;
  }
  return shared
    .replace(/^const VENUE_ICONS = \{\};/m, `const VENUE_ICONS = ${JSON.stringify(icons)};`)
    .replace(/^const DEFAULT_ICON = '[^']*';/m, `const DEFAULT_ICON = ${JSON.stringify(pack.venues[pack.defaultVenue].brand.icon).replace(/"/g, "'")};`);
}

/**
 * The site's hosting rules as the build writes them, _redirects and _headers:
 * the pack's own merged with the app's. `made`: what else the build makes
 * (its manifests are served as manifests too).
 */
export function hostingRules(made: Map<string, Buffer | string> = new Map()): { redirects: string; headers: string } {
  const addresses = [...overlay(PACK_ID, made).keys()].map((rel) => `/${rel}`);
  const manifests = [...new Set([...addresses.filter((a) => a.endsWith('.webmanifest')), '/manifest.webmanifest'])];
  return {
    redirects: siteRedirects(packRules('_redirects')),
    headers: siteHeaders(packRules('_headers'), readFileSync(path.join(SHARED_PUBLIC, '_headers'), 'utf8'), manifests),
  };
}

/**
 * Every address the build makes rather than copies: the pack's missing
 * icons and manifests, and the merged hosting rules.
 */
export async function generatedFiles(): Promise<Map<string, Buffer | string>> {
  const made = new Map<string, Buffer | string>(await (await brandAssets()).generatedBrandFiles(pack, { logo: packLogo() }));
  const rules = hostingRules(made);
  made.set('/_redirects', rules.redirects);
  made.set('/_headers', rules.headers);
  made.set('/sw-push.js', swPush());
  return made;
}

/** The plugin; see the top of this file. */
export function packSite(): Plugin {
  let generated = new Map<string, Buffer | string>();
  return {
    name: 'tableflow-pack-site',
    async config(_config, { command }) {
      generated = await generatedFiles();
      // The build copies the merged folder; the dev server keeps public/ and asks the middleware first.
      if (command === 'build') return { publicDir: mergedPublicDir(PACK_ID, generated) };
      return undefined;
    },
    configureServer(server) {
      server.middlewares.use(packPublicMiddleware(PACK_ID, () => generated));
    },
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => fillHead(html, hosting.html),
    },
  };
}
