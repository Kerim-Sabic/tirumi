/** Open Graph image per page and language (1200x630 JPEG), rendered at build with satori + resvg. */
import type { APIRoute } from 'astro';
import fs from 'node:fs';
import path from 'node:path';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';
import { brand } from '../../../brand';
import { copy } from '../../../content';
import { pageInfo } from '../../../content/more';
import { allPages, routes, serviceIds, type Lang, type RouteId, type ServiceId } from '../../../routes';

const root = process.cwd();
const font500 = fs.readFileSync(path.join(root, 'scripts/fonts/PlusJakartaSans-500.ttf'));
const font800 = fs.readFileSync(path.join(root, 'scripts/fonts/PlusJakartaSans-800.ttf'));
const backdrop = `data:image/png;base64,${fs.readFileSync(path.join(root, 'src/assets/hero/og-backdrop.png')).toString('base64')}`;

export function getStaticPaths() {
  return allPages()
    .filter(({ id }) => routes[id].index)
    .map(({ id, lang }) => ({ params: { lang, id }, props: { id, lang } }));
}

function heading(id: RouteId, lang: Lang): { eyebrow: string; title: string } {
  const t = copy(lang);
  if (id === 'home') return { eyebrow: brand.tagline[lang] ?? brand.tagline.en, title: t.home.hero.h1.join('') };
  if ((serviceIds as readonly string[]).includes(id)) {
    const s = t.services[id as ServiceId];
    return { eyebrow: s.eyebrow, title: s.h1 };
  }
  const page = pageInfo(id, lang);
  return { eyebrow: page.eyebrow === page.h1 ? page.name : page.eyebrow, title: page.h1 };
}

const h = (type: string, style: Record<string, unknown>, children?: unknown) => ({ type, props: { style, children } });

export const GET: APIRoute = async ({ props }) => {
  const { id, lang } = props as { id: RouteId; lang: Lang };
  const { eyebrow, title } = heading(id, lang);
  const size = title.length > 60 ? 50 : title.length > 40 ? 58 : 68;
  const tree = h('div', { width: 1200, height: 630, display: 'flex', background: brand.colors.oat, fontFamily: 'Jakarta', position: 'relative' }, [
    { type: 'img', props: { src: backdrop, width: 1200, height: 630, style: { position: 'absolute', left: 300, top: 0, width: 1200, height: 630, opacity: 0.95 } } },
    h('div', { position: 'absolute', left: 0, top: 0, width: 760, height: 630, display: 'flex', backgroundImage: `linear-gradient(90deg, ${brand.colors.oat} 62%, rgba(237,226,214,0))` }),
    h('div', { position: 'absolute', left: 72, top: 64, width: 640, height: 502, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }, [
      h('div', { display: 'flex', alignItems: 'center', gap: 14 }, [
        h('div', { width: 40, height: 40, borderRadius: 12, background: brand.colors.tomato, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }, [
          h('div', { width: 12, height: 12, borderRadius: 6, background: brand.colors.cream }),
          h('div', { width: 12, height: 12, borderRadius: 6, background: brand.colors.butter }),
        ]),
        h('div', { fontSize: 40, fontWeight: 800, color: brand.colors.ink, letterSpacing: -2 }, brand.name),
      ]),
      h('div', { display: 'flex', flexDirection: 'column', gap: 18 }, [
        h('div', { display: 'flex', alignSelf: 'flex-start', background: brand.colors.mint, color: brand.colors.mintInk, fontSize: 22, fontWeight: 800, padding: '8px 18px', borderRadius: 999 }, eyebrow),
        h('div', { fontSize: size, fontWeight: 800, color: brand.colors.ink, lineHeight: 1.02, letterSpacing: -2.5 }, title),
      ]),
      h('div', { fontSize: 22, fontWeight: 500, color: brand.colors.slate }, brand.site.replace('https://', '')),
    ]),
  ]);
  const svg = await satori(tree as never, {
    width: 1200,
    height: 630,
    fonts: [
      { name: 'Jakarta', data: font500, weight: 500, style: 'normal' },
      { name: 'Jakarta', data: font800, weight: 800, style: 'normal' },
    ],
  });
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
  const jpg = await sharp(png).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpg), { headers: { 'Content-Type': 'image/jpeg' } });
};
