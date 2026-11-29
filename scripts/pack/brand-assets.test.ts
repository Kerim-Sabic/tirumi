// @vitest-environment node
/**
 * The icons and web manifests a pack is given when it keeps none of its own
 * (scripts/pack/brand-assets.mjs), checked against the made-up restaurant
 * restaurants (restaurants/fixture: two venues, neither with files of its own).
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import fixture from '../../restaurants/fixture/pack';
import {
  brandColours, brandFiles, contrast, firstLetter, generatedBrandFiles, loadPack, manifestJson, missingBrandFiles,
  venueIcons, venueManifests,
} from './brand-assets.mjs';

const SLUG = 'zelena-basta';
const ANOTHER_RESTAURANT = /casa demo|casademo/i;
const SECOND = 'stari-mlin';
/** The pictures inside an .ico file: [{ width, height, data }], read from its header. */
function icoPictures(ico: Buffer) {
  const count = ico.readUInt16LE(4);
  return Array.from({ length: count }, (_, i) => {
    const at = 6 + 16 * i;
    const size = ico.readUInt32LE(at + 8);
    const offset = ico.readUInt32LE(at + 12);
    return { width: ico.readUInt8(at) || 256, height: ico.readUInt8(at + 1) || 256, data: ico.subarray(offset, offset + size) };
  });
}

describe('brandFiles', () => {
  it('lists every address the made-up restaurant needs, once', () => {
    expect(brandFiles(fixture)).toEqual([
      { path: '/icons/icon-192.png', venue: SLUG, kind: 'icon-192' },
      { path: '/icons/icon-512.png', venue: SLUG, kind: 'icon-512' },
      { path: '/icons/maskable-512.png', venue: SLUG, kind: 'maskable-512' },
      { path: '/icons/apple-touch-icon.png', venue: SLUG, kind: 'apple-touch-icon' },
      { path: '/icons/manager-192.png', venue: SLUG, kind: 'manager-192' },
      { path: '/icons/manager-512.png', venue: SLUG, kind: 'manager-512' },
      { path: '/icons/manager-apple-touch-icon.png', venue: SLUG, kind: 'manager-apple-touch-icon' },
      { path: '/manifest.webmanifest', venue: SLUG, kind: 'manifest' },
      { path: '/manifest-waiter.webmanifest', venue: SLUG, kind: 'waiter-manifest' },
      { path: '/manifest-manager.webmanifest', venue: SLUG, kind: 'manager-manifest' },
      { path: '/manifest-tv-zelena-basta.webmanifest', venue: SLUG, kind: 'tv-manifest' },
      { path: '/brand/stari-mlin/icon-192.png', venue: SECOND, kind: 'icon-192' },
      { path: '/brand/stari-mlin/icon-512.png', venue: SECOND, kind: 'icon-512' },
      { path: '/brand/stari-mlin/maskable-512.png', venue: SECOND, kind: 'maskable-512' },
      { path: '/brand/stari-mlin/apple-touch-icon.png', venue: SECOND, kind: 'apple-touch-icon' },
      { path: '/brand/stari-mlin/manager-192.png', venue: SECOND, kind: 'manager-192' },
      { path: '/brand/stari-mlin/manager-512.png', venue: SECOND, kind: 'manager-512' },
      { path: '/brand/stari-mlin/manager-apple-touch-icon.png', venue: SECOND, kind: 'manager-apple-touch-icon' },
      { path: '/manifest-stari-mlin.webmanifest', venue: SECOND, kind: 'manifest' },
      { path: '/manifest-waiter-stari-mlin.webmanifest', venue: SECOND, kind: 'waiter-manifest' },
      { path: '/manifest-manager-stari-mlin.webmanifest', venue: SECOND, kind: 'manager-manifest' },
      { path: '/manifest-tv-stari-mlin.webmanifest', venue: SECOND, kind: 'tv-manifest' },
      { path: '/favicon.ico', venue: SLUG, kind: 'favicon' },
    ]);
  });

  it('makes the made-up restaurant everything but the manifest the build writes', () => {
    expect(missingBrandFiles(fixture).map((f) => f.path)).toEqual(
      brandFiles(fixture).map((f) => f.path).filter((p) => p !== '/manifest.webmanifest'),
    );
  });
});

describe('venueManifests', () => {
  const manifests = venueManifests(fixture, SLUG);

  it('are the made-up restaurant\'s own, with nothing of another restaurant', () => {
    expect(manifests.guest).toMatchObject({
      id: '/menu/zelena-basta/', start_url: '/menu/zelena-basta/', scope: '/', display: 'standalone',
      name: 'Zelena Bašta', short_name: 'Zelena Bašta', description: 'Zelena Bašta — order from your table',
      theme_color: '#b4532a', background_color: '#FBF5F2',
    });
    expect(manifests.waiter).toMatchObject({ id: '/waiter', start_url: '/waiter', name: 'Zelena Bašta Waiter', short_name: 'Waiter', theme_color: '#b4532a' });
    expect(manifests.manager).toMatchObject({
      id: '/admin', start_url: '/admin', name: 'Zelena Bašta Manager', short_name: 'Manager', theme_color: '#FAF8F5', background_color: '#FAF8F5',
    });
    expect(manifests.tv).toMatchObject({
      id: '/tv', start_url: '/tv', scope: '/tv', display: 'fullscreen', name: 'Zelena Bašta TV menu', short_name: 'Zelena Bašta TV', theme_color: '#b4532a',
    });
    expect(manifests.guest.icons).toEqual([
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ]);
    expect(manifests.manager.icons.map((icon) => icon.src)).toEqual(['/icons/manager-192.png', '/icons/manager-512.png', '/icons/manager-512.png']);
    expect(JSON.stringify(manifests)).not.toMatch(ANOTHER_RESTAURANT);
  });

  it('give the second restaurant its own addresses and icons', () => {
    const second = venueManifests(fixture, SECOND);
    expect(second.guest).toMatchObject({ id: '/menu/stari-mlin/', start_url: '/menu/stari-mlin/', name: 'Stari Mlin', theme_color: '#f4efe6' });
    expect(second.guest.icons.map((icon) => icon.src)).toEqual(['/brand/stari-mlin/icon-192.png', '/brand/stari-mlin/icon-512.png', '/brand/stari-mlin/maskable-512.png']);
    expect(second.tv).toMatchObject({ id: '/tv', name: 'Stari Mlin TV menu' });
    expect(JSON.stringify(second)).not.toMatch(/zelena/i);
  });
});

describe('venueIcons', () => {
  let icons: Map<string, Buffer>;
  const icon = async (address: string) => {
    icons ??= await venueIcons(fixture, SLUG);
    const data = icons.get(address);
    expect(data, address).toBeInstanceOf(Buffer);
    return data as Buffer;
  };

  it.each([
    ['/icons/icon-192.png', 192], ['/icons/icon-512.png', 512], ['/icons/maskable-512.png', 512],
    ['/icons/apple-touch-icon.png', 180], ['/icons/manager-192.png', 192], ['/icons/manager-512.png', 512],
    ['/icons/manager-apple-touch-icon.png', 180],
  ])('%s is a %i px PNG without transparency', async (address, size) => {
    const meta = await sharp(await icon(address)).metadata();
    expect(meta).toMatchObject({ format: 'png', width: size, height: size, hasAlpha: false });
  });

  it('draws a white mark on the theme colour, and the manager\'s in the theme colour on a light ground', async () => {
    const corner = async (address: string) => {
      const { data } = await sharp(await icon(address)).extract({ left: 4, top: 4, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
      return [...data];
    };
    expect(await corner('/icons/icon-512.png')).toEqual([0xb4, 0x53, 0x2a]);
    expect(await corner('/icons/manager-512.png')).toEqual([0xfa, 0xf8, 0xf5]);
    // Something white is drawn on the theme colour: the letter.
    const { channels } = await sharp(await icon('/icons/icon-512.png')).stats();
    expect(channels.map((c) => c.max)).toEqual([255, 255, 255]);
  });

  it('makes a favicon.ico of 16, 32 and 48 px pictures', async () => {
    const ico = await icon('/favicon.ico');
    expect([...ico.subarray(0, 4)]).toEqual([0, 0, 1, 0]);
    const pictures = icoPictures(ico);
    expect(pictures.map((p) => p.width)).toEqual([16, 32, 48]);
    for (const picture of pictures) {
      const meta = await sharp(picture.data).metadata();
      expect(meta).toMatchObject({ format: 'png', width: picture.width, height: picture.height });
    }
  });

  it('gives only the default venue the favicon', async () => {
    expect((await venueIcons(fixture, SECOND, { logo: null })).has('/favicon.ico')).toBe(false);
  });

  describe('from a logo', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'brand-assets-'));
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    it('centres the logo, in its own colours, on the theme colour', async () => {
      const logo = path.join(dir, 'logo.svg');
      writeFileSync(logo, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#123456"/></svg>');
      const made = await venueIcons(fixture, SLUG, { logo });
      const pixel = async (x: number, y: number) => {
        const { data } = await sharp(made.get('/icons/icon-512.png')).extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
        return [...data];
      };
      expect(await pixel(256, 256)).toEqual([0x12, 0x34, 0x56]);
      expect(await pixel(8, 8)).toEqual([0xb4, 0x53, 0x2a]);
      expect((await sharp(made.get('/icons/maskable-512.png')).metadata()).width).toBe(512);
    });
  });
});

describe('colours and letters', () => {
  it('takes the first letter as a reader sees it, in capitals', () => {
    expect(firstLetter('Zelena Bašta')).toBe('Z');
    expect(firstLetter('šipak')).toBe('Š');
    expect(firstLetter('Šipak')).toBe('Š');
    expect(firstLetter('  "ćevabdžinica"')).toBe('Ć');
    expect(firstLetter('7 Seas')).toBe('7');
  });

  it('keeps every mark readable on its ground', () => {
    for (const theme of ['#b4532a', '#7e9b79', '#f4efe6', '#e8c547', '#2b4c7e', '#ffffff', '#000000']) {
      const { app, manager } = brandColours(theme);
      expect(contrast(app.mark, app.ground), theme).toBeGreaterThanOrEqual(3);
      expect(contrast(manager.mark, manager.ground), theme).toBeGreaterThanOrEqual(3);
    }
    expect(brandColours('#f4efe6')).toMatchObject({ app: { mark: '#1F2925' }, background: '#f4efe6' });
    expect(brandColours('#b4532a').app.mark).toBe('#FFFFFF');
  });
});

describe('generatedBrandFiles', () => {
  it('makes every file the made-up restaurant lacks', async () => {
    const made = await generatedBrandFiles(fixture);
    expect([...made.keys()].sort()).toEqual(missingBrandFiles(fixture).map((f) => f.path).sort());
    expect(made.size).toBe(22);
    expect(made.has('/manifest.webmanifest')).toBe(false);
    for (const [address, content] of made) {
      if (address.endsWith('.webmanifest')) {
        expect(typeof content, address).toBe('string');
        expect(JSON.parse(content as string).name, address).toMatch(/^(Zelena Bašta|Stari Mlin)/);
        expect(content, address).not.toMatch(ANOTHER_RESTAURANT);
      } else {
        expect(Buffer.isBuffer(content), address).toBe(true);
      }
    }
  });
});

describe('loadPack', () => {
  it('reads a pack\'s TypeScript facts from a script', async () => {
    expect(await loadPack('fixture')).toEqual(fixture);
  });

  it('says so when there is no such pack', async () => {
    await expect(loadPack('no-such-pack')).rejects.toThrow('No restaurant pack "no-such-pack"');
  });
});
