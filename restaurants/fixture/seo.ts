/**
 * What search engines are told of the made-up restaurants: the defaults
 * (restaurants/_base/seo.ts) and the one thing they cannot work out, how
 * Bosnian declines each name after "u" ("u Zelenoj Bašti").
 */
import pack from './pack';
import { defaultSeo } from '../_base/seo';
import type { PackSeo } from '../types-seo';

const base = defaultSeo(pack);
const LOCATIVE: Record<string, string> = { 'zelena-basta': 'Zelenoj Bašti', 'stari-mlin': 'Starom Mlinu' };

export default {
  ...base,
  venues: Object.fromEntries(Object.entries(base.venues).map(([slug, seo]) => [slug, { ...seo, bsLocative: LOCATIVE[slug] ?? null }])),
} satisfies PackSeo;
