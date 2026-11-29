/**
 * @vitest-environment node
 *
 * The app an admin adds to the Home Screen opens the admin, not the menu.
 *
 * "Add to Home Screen" reads the web manifest, name and icon from the HTML a
 * phone is sent, and an iPhone reads them once, before any code has run. The
 * app's index.html names the guests' manifest (start_url: the menu), so the
 * app added from /admin opened the menu, whatever VenueTheme swapped in
 * afterwards. Netlify now answers /admin and /admin/* with a first page of
 * its own, which names the Manager's (scripts/seo-prerender.ts, managerShell).
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { managerShell } from '../../../scripts/seo-prerender';
import { fillHead, hostingRules } from '../../../scripts/pack/site-plugin';
import { publicFile } from '../../../scripts/pack/active.mjs';
import { overlay } from '../../../scripts/pack/public-overlay.mjs';
import { missingBrandFiles, venueManifests } from '../../../scripts/pack/brand-assets.mjs';
import pack from '../../../restaurants/active/pack';
import hosting from '../../../restaurants/active/hosting';
import { PACK_ID } from '../../../restaurants/active/id';
import { VENUES } from '../venues';
import { APP_ROUTES, appRedirects, MANAGER_SHELL } from './static-pages';

const root = path.join(__dirname, '..', '..', '..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

/** A static file by its address on the site: the pack's, else the shared one (scripts/pack/active.mjs); null when neither has it. */
const publicPath = (address: string) => publicFile(address, PACK_ID) as string | null;

/** A venue's Manager manifest: its file, else the one the build makes for a pack that keeps none (scripts/pack/brand-assets.mjs). */
const managerManifest = (slug: string): Record<string, string> => {
  const file = publicPath(VENUES[slug].brand.managerManifest);
  return file ? JSON.parse(readFileSync(file, 'utf8')) : venueManifests(pack, slug).manager as unknown as Record<string, string>;
};

/** What the build hands managerShell: index.html as Vite writes it for the pack, with the PWA plugin's manifest link. */
const template = fillHead(read('index.html'), hosting.html).replace('</head>', '<link rel="manifest" href="/manifest.webmanifest"></head>');

describe.each(['zelena-basta', 'stari-mlin'] as const)('the admin’s first page for %s', (slug) => {
  const venue = VENUES[slug];
  const manifest = managerManifest(slug);
  const html = managerShell(template, venue, manifest.theme_color);

  it('names the Manager’s web manifest, which starts at /admin, and not the menu’s', () => {
    expect(html).toContain(`<link rel="manifest" href="${venue.brand.managerManifest}">`);
    expect(html).not.toContain(`href="${venue.brand.manifest}"`);
    expect(manifest.start_url).toBe('/admin');
    expect(manifest.id).toBe('/admin');
    expect(manifest.display).toBe('standalone');
    expect(manifest.scope).toBe('/');
  });

  it('names the Manager’s icon and name, in the admin’s colour', () => {
    expect(html).toContain(`<link rel="apple-touch-icon" href="${venue.brand.managerTouchIcon}"`);
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="Manager"');
    expect(html).toContain(`<meta name="theme-color" content="${manifest.theme_color}"`);
    expect(html).toContain(`<title>${venue.name} Manager</title>`);
    // The icon is a file of the pack's, or one the build draws for a pack that keeps none.
    const icon = publicPath(venue.brand.managerTouchIcon);
    if (icon) expect(readFileSync(icon).length).toBeGreaterThan(0);
    else expect(missingBrandFiles(pack).map((f) => f.path)).toContain(venue.brand.managerTouchIcon);
  });

  it('is the app, with none of the home page, and nobody’s search result', () => {
    expect(html).toContain('<div id="root"></div>');
    expect(html).toContain('<script type="module"');
    expect(html).not.toContain('data-prerender');
    expect(html).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(html).not.toMatch(/<meta (name|property)="(description|og:|twitter:)/);
    expect(html.match(/<title>/g)).toHaveLength(1);
  });
});

describe('the rules that serve it', () => {
  const rules = appRedirects().map((l) => l.split(/\s+/));

  it('answer the admin’s addresses with it, and every other address of the app with index.html', () => {
    for (const route of APP_ROUTES) {
      const admin = route === '/admin' || route.startsWith('/admin/');
      expect(rules).toContainEqual([route, admin ? MANAGER_SHELL : '/index.html', '200']);
    }
    expect(rules.filter(([, to]) => to === MANAGER_SHELL).map(([from]) => from)).toEqual(['/admin', '/admin/*']);
  });

  it('are the ones the site’s _redirects has (the pack’s rules, then the app’s)', () => {
    const own = hostingRules().redirects.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.trim().split(/\s+/));
    for (const route of ['/admin', '/admin/*']) expect(own).toContainEqual([route, MANAGER_SHELL, '200']);
  });
});

describe('the web manifests the site serves', () => {
  // What the build makes for a pack that keeps none of its own goes in as it does in the build (scripts/pack/site-plugin.ts).
  const made = new Map<string, string>(missingBrandFiles(pack).map((f) => [f.path.slice(1), '']));
  const headers = hostingRules(made).headers.split(/\r?\n/);
  const manifests = [...overlay(PACK_ID, made).keys()].filter((f) => /^manifest.*\.webmanifest$/.test(f));

  it('are each served as a manifest (Netlify answers application/octet-stream otherwise)', () => {
    expect(manifests.length).toBeGreaterThanOrEqual(7);
    for (const file of manifests) {
      const at = headers.findIndex((l) => l.trim() === `/${file}`);
      expect(at, `${file} has no entry in _headers`).toBeGreaterThanOrEqual(0);
      expect(headers[at + 1].trim()).toBe('Content-Type: application/manifest+json');
    }
  });

  it('and the admin’s first page is kept out of search by header too', () => {
    // The generated /manifest.webmanifest is Vite's, with the same header (first entry of _headers).
    expect(headers.map((l) => l.trim())).toContain('/manifest.webmanifest');
    const at = headers.findIndex((l) => l.trim() === MANAGER_SHELL);
    expect(at).toBeGreaterThanOrEqual(0);
    expect(headers[at + 1].trim()).toBe('X-Robots-Tag: noindex, nofollow');
  });
});
