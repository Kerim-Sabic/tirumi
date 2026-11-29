// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { generatedBrandFiles } from '../../scripts/pack/brand-assets.mjs';
import pack from '../../restaurants/active/pack';
import { VENUES } from './venues';
import { PACK_ID } from '../../restaurants/active/id';

/**
 * The Manager app: the admin, added to a phone's Home Screen
 * (public/manifest-manager*.webmanifest, src/hooks/useVenue.ts). On iPhone it
 * is the only way a manager's phone rings for a reservation, so its
 * manifest, its icons and what each restaurant points at must all be there.
 */
const root = (...p: string[]) => resolve(__dirname, '..', '..', ...p);
/** A static file by its address: the restaurant pack's own (restaurants/<id>/public/), else the shared one; null when neither has it. */
const pub = (address: string) => {
  const rel = address.replace(/^\//, '');
  for (const file of [root('restaurants', PACK_ID, 'public', rel), root('public', rel)]) if (existsSync(file)) return file;
  return null;
};
/** What the build makes for a pack that keeps no brand files of its own (scripts/pack/brand-assets.mjs). */
let made = new Map<string, Buffer | string>();
beforeAll(async () => { made = await generatedBrandFiles(pack); }, 60_000);
/** A file the site serves at `address`: the pack's, the shared one, or the one the build makes. */
const served = (address: string): Buffer | string | undefined => {
  const file = pub(address);
  return file ? readFileSync(file) : made.get(address);
};
const png = (address: string) => Buffer.from(served(address) ?? '').subarray(1, 4).toString();

describe('the Manager app', () => {
  it.each(Object.values(VENUES))('$name has its own: named, opening the admin, with icons that exist', (venue) => {
    const manifest = JSON.parse(String(served(venue.brand.managerManifest))) as {
      id: string; name: string; short_name: string; start_url: string; scope: string; display: string;
      icons: { src: string; sizes: string; purpose?: string }[];
    };
    expect(manifest.name).toBe(`${venue.name} Manager`);
    expect(manifest.short_name).toBe('Manager');
    expect(manifest).toMatchObject({ id: '/admin', start_url: '/admin', scope: '/', display: 'standalone' });
    expect(manifest.icons.map((i) => i.sizes).sort()).toEqual(['192x192', '512x512', '512x512']);
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
    for (const icon of manifest.icons) expect(png(icon.src), icon.src).toBe('PNG');
    // iPhone takes the Home Screen icon from the page, not the manifest.
    expect(png(venue.brand.managerTouchIcon)).toBe('PNG');
  });

  it('is told apart from the guests\' app and the waiters\' app of the same restaurant', () => {
    for (const venue of Object.values(VENUES)) {
      const { manifest, waiterManifest, managerManifest, appleTouchIcon, managerTouchIcon } = venue.brand;
      expect(new Set([manifest, waiterManifest, managerManifest]).size).toBe(3);
      expect(managerTouchIcon).not.toBe(appleTouchIcon);
      expect(served(managerTouchIcon)).toBeTruthy();
    }
    expect(VENUES['zelena-basta'].brand.managerManifest).not.toBe(VENUES['stari-mlin'].brand.managerManifest);
  });
});

describe('the TV app', () => {
  it.each(Object.values(VENUES))("$name's opens the board, full screen, as an app of its own", (venue) => {
    const manifest = JSON.parse(String(served(`/manifest-tv-${venue.slug}.webmanifest`)));
    expect(manifest).toMatchObject({ id: '/tv', start_url: '/tv', scope: '/tv', display: 'fullscreen' });
    // What Chrome asks of an app it installs: a name and icons of 192 and 512 pixels.
    expect(manifest.name).toBeTruthy();
    expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
    for (const icon of manifest.icons) expect(png(icon.src), icon.src).toBe('PNG');
  });
});
