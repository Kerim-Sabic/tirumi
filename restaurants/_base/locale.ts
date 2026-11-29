/**
 * The languages and money a pack has when it brings no locale.ts of its own:
 * the three languages the database has columns for, English first, and
 * prices in convertible marks, written "12.50 KM", on Bosnia and
 * Herzegovina's clock. A pack's locale.ts
 * replaces this file whole (restaurants/types-look.ts).
 */
import { defineLocale } from '../types-look';

export default defineLocale({
  languages: ['en', 'bs', 'ar'],
  defaultLanguage: 'en',
  currency: { code: 'BAM', label: 'KM', position: 'after' },
  timeZone: 'Europe/Sarajevo',
});
