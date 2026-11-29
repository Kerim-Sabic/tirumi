/**
 * The made-up restaurants offer all three languages the app has, English
 * first, so the tests see every language, Arabic's right-to-left layout
 * included. Their money and clock are Bosnian marks and Sarajevo's time.
 */
import { defineLocale } from '../types-look';

export default defineLocale({
  languages: ['en', 'bs', 'ar'],
  defaultLanguage: 'en',
  currency: { code: 'BAM', label: 'KM', position: 'after' },
  timeZone: 'Europe/Sarajevo',
});
