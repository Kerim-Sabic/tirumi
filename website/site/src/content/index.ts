import type { Lang } from '../routes';
import type { SiteCopy } from './types';
import { en } from './en';

// Every language file exports `<lang>: SiteCopy`. Missing files fall back to English
// only so a half-built tree still compiles; `npm run check` fails if a live language
// renders English copy (its <html lang> and h1 would not match).
const modules = import.meta.glob<Record<string, SiteCopy>>('./[a-z][a-z].ts', { eager: true });

export function copy(lang: Lang): SiteCopy {
  const mod = modules[`./${lang}.ts`];
  return (mod && mod[lang]) || en;
}

export type { SiteCopy };
