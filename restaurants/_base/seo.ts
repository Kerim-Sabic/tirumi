/**
 * What search engines are told about a venue when its pack says nothing of
 * its own (restaurants/types-seo.ts): every title, description, question and
 * llms.txt line made from the venue's facts in restaurants/<id>/pack.ts, in
 * English, Bosnian and Arabic.
 *
 * Only what the facts say. No "halal", no "best", no year, award or cuisine
 * unless a pack writes it itself; the tagline and city are the owner's words,
 * the same in every language. Prices are described, not quoted: the menu
 * pages carry the real ones.
 */
import pack from '../active/pack';
import type { OpeningHours, RestaurantPack, Venue, Weekday } from '../types';
import type { Faq, MenuQuestion, PackSeo, SeoLocale, VenueSeo, Words } from '../types-seo';

const same = (text: string): Words => ({ en: text, bs: text, ar: text });

/** "Zelena Bašta — Garden Grill & Wine, Mostar", or less where a fact is missing. */
function titleOf(venue: Venue, sep: string): string {
  const where = venue.city ? `${sep}${venue.city}` : '';
  return venue.tagline ? `${venue.name} — ${venue.tagline}${where}` : `${venue.name}${where}`;
}

/** The questions the live menu answers, about this venue by name. */
function menuQuestions(name: string): Record<MenuQuestion, Record<SeoLocale, Faq>> {
  // Bosnian declines a name after "u"; "u restoranu <name>" leaves the name as it is.
  const u = `u restoranu ${name}`;
  return {
    kids: {
      en: { q: `Is there a kids’ menu at ${name}?`, a: 'Yes. The kids’ menu has {n} dishes, {range}, among them {names}.' },
      bs: { q: `Ima li dječiji meni ${u}?`, a: 'Ima. Dječiji meni ima {n} jela, {range}, među njima {names}.' },
      ar: { q: `هل توجد قائمة للأطفال في ${name}؟`, a: 'نعم. أسعار قائمة الأطفال {range}، ومنها {names}.' },
    },
    breakfast: {
      en: { q: `Does ${name} serve breakfast?`, a: 'Yes. There are {n} breakfast dishes on the menu, {range}, among them {names}.' },
      bs: { q: `Služi li se doručak ${u}?`, a: 'Da. Doručak je na meniju, {range}, među ostalim {names}.' },
      ar: { q: `هل يقدّم ${name} الفطور؟`, a: 'نعم. أطباق الفطور في القائمة {range}، منها {names}.' },
    },
    pizza: {
      en: { q: `Does ${name} serve pizza?`, a: 'Yes. There are {n} pizzas on the menu, {range}, among them {names}.' },
      bs: { q: `Ima li pizze ${u}?`, a: 'Ima. Pizze na meniju koštaju {range}, među njima {names}.' },
      ar: { q: `هل يقدّم ${name} البيتزا؟`, a: 'نعم. أسعار البيتزا في القائمة {range}، منها {names}.' },
    },
    burger: {
      en: { q: `How much is a burger at ${name}?`, a: 'The {n} burgers on the menu cost {range}, among them {names}.' },
      bs: { q: `Koliko košta burger ${u}?`, a: 'Burgeri na meniju koštaju {range}, među njima {names}.' },
      ar: { q: `كم سعر البرغر في ${name}؟`, a: 'أسعار البرغر في القائمة {range}، منها {names}.' },
    },
    coffee: {
      en: { q: `How much is a coffee at ${name}?`, a: 'Coffee costs {range}, among them {names}.' },
      bs: { q: `Koliko košta kafa ${u}?`, a: 'Kafa košta {range}, među ostalim {names}.' },
      ar: { q: `كم سعر القهوة في ${name}؟`, a: 'أسعار القهوة {range}، منها {names}.' },
    },
    cake: {
      en: { q: `How much is a dessert at ${name}?`, a: 'Desserts cost {range}, among them {names}.' },
      bs: { q: `Koliko koštaju deserti ${u}?`, a: 'Deserti koštaju {range}, među njima {names}.' },
      ar: { q: `كم سعر الحلويات في ${name}؟`, a: 'أسعار الحلويات {range}، منها {names}.' },
    },
    vegetarian: {
      en: { q: `Are there vegetarian dishes at ${name}?`, a: 'Yes. {n} dishes on the menu are marked vegetarian, among them {names}.' },
      bs: { q: `Ima li vegetarijanskih jela ${u}?`, a: 'Ima. Vegetarijanska jela na meniju su, među ostalim, {names}.' },
      ar: { q: `هل توجد أطباق نباتية في ${name}؟`, a: 'نعم. في القائمة أطباق موسومة بأنها نباتية، منها {names}.' },
    },
    signatures: {
      en: { q: `What should I try at ${name}?`, a: 'The house signatures: {names}.' },
      bs: { q: `Šta probati ${u}?`, a: 'Specijaliteti kuće: {names}.' },
      ar: { q: `ماذا أجرّب في ${name}؟`, a: 'أطباق البيت المميزة: {names}.' },
    },
  };
}

/** The defaults for one venue, from its facts alone. */
export function defaultVenueSeo(venue: Venue): VenueSeo {
  const { name } = venue;
  const city = venue.city || '';
  const en = city ? ` in ${city}` : '';
  const bs = city ? `, ${city}` : '';
  const ar = city ? ` في ${city}` : '';
  const arComma = city ? `، ${city}` : '';
  return {
    home: 'facts',
    words: {
      tagline: same(venue.tagline),
      city: same(city),
      visitSub: same(''),
      homeTitle: { en: titleOf(venue, ', '), bs: titleOf(venue, ', '), ar: titleOf(venue, '، ') },
      homeDescription: {
        en: `${name}${en}: the whole menu with prices on your phone. Order from your table.`,
        bs: `${name}${bs}: cijeli meni s cijenama na vašem telefonu. Naručite sa svog stola.`,
        ar: `${name}${ar}: القائمة كاملة مع الأسعار على هاتفك. اطلب من طاولتك.`,
      },
      homeDescriptionMenuOnly: {
        en: `${name}${en}: the whole menu with prices on your phone.`,
        bs: `${name}${bs}: cijeli meni s cijenama na vašem telefonu.`,
        ar: `${name}${ar}: القائمة كاملة مع الأسعار على هاتفك.`,
      },
      menuTitle: { en: `Menu — ${name}${bs}`, bs: `Meni — ${name}${bs}`, ar: `القائمة — ${name}${arComma}` },
      menuDescription: {
        en: `The whole ${name} menu${en}, with prices.`,
        bs: `Cijeli meni — ${name}${bs}, s cijenama.`,
        ar: `قائمة ${name} كاملة${ar}، مع الأسعار.`,
      },
      categoryTitle: { en: `{category} — ${name} menu${bs}`, bs: `{category} — ${name} meni${bs}`, ar: `{category} — قائمة ${name}${arComma}` },
      categoryDescription: {
        en: `{category} at ${name}${en}, with prices.`,
        bs: `{category} — ${name}${bs}, s cijenama.`,
        ar: `{category} في ${name}${ar}، مع الأسعار.`,
      },
      dishTitle: { en: `{dish} — {price} · ${name}${bs}`, bs: `{dish} — {price} · ${name}${bs}`, ar: `{dish} — {price} · ${name}${arComma}` },
      dishDescription: {
        en: `{dish} at ${name}${en}, {price}. {description}Order it from your table.`,
        bs: `{dish} — ${name}${bs}, {price}. {description}Naručite sa svog stola.`,
        ar: `{dish} في ${name}${ar}، {price}. {description}اطلبه من طاولتك.`,
      },
      dishDescriptionMenuOnly: {
        en: `{dish} at ${name}${en}, {price}. {description}`,
        bs: `{dish} — ${name}${bs}, {price}. {description}`,
        ar: `{dish} في ${name}${ar}، {price}. {description}`,
      },
    },
    menuFacts: { en: [], bs: [], ar: [] },
    slogan: null,
    llmsFacts: venue.tagline ? [`- What: ${venue.tagline}`] : [],
    llmsOrdering: {
      on: '- Ordering: scan the QR code on the table and order from the menu in Bosnian, English or Arabic',
      off: '- Menu: scan the QR code on the table to see the whole menu in Bosnian, English or Arabic',
    },
    llmsMenuNote: 'prices in KM',
    menuQuestions: menuQuestions(name),
    bsLocative: null,
    schema: { types: ['Restaurant'], servesCuisine: [], priceRange: null, logo: null, images: [], diets: [], payment: null, geoRegion: null },
    ogImage: null,
  };
}

const DAYS: Record<SeoLocale, Record<Weekday, string>> = {
  en: { Monday: 'Monday', Tuesday: 'Tuesday', Wednesday: 'Wednesday', Thursday: 'Thursday', Friday: 'Friday', Saturday: 'Saturday', Sunday: 'Sunday' },
  bs: { Monday: 'ponedjeljak', Tuesday: 'utorak', Wednesday: 'srijeda', Thursday: 'četvrtak', Friday: 'petak', Saturday: 'subota', Sunday: 'nedjelja' },
  ar: { Monday: 'الاثنين', Tuesday: 'الثلاثاء', Wednesday: 'الأربعاء', Thursday: 'الخميس', Friday: 'الجمعة', Saturday: 'السبت', Sunday: 'الأحد' },
};
const WEEK: Weekday[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const EVERY: Words = { en: 'Every day', bs: 'Svaki dan', ar: 'يوميًا' };

/** "Monday–Thursday", "Friday, Sunday", "Every day": the days of one run of hours, in a language. */
export function daysText(days: Weekday[], locale: SeoLocale): string {
  const sorted = WEEK.filter((d) => days.includes(d));
  if (sorted.length === 7) return EVERY[locale];
  const runs: Weekday[][] = [];
  for (const day of sorted) {
    const last = runs[runs.length - 1];
    if (last && WEEK.indexOf(day) === WEEK.indexOf(last[last.length - 1]) + 1) last.push(day);
    else runs.push([day]);
  }
  const name = (d: Weekday) => DAYS[locale][d];
  const text = runs.map((r) => (r.length >= 3 ? `${name(r[0])}–${name(r[r.length - 1])}` : r.map(name).join(locale === 'ar' ? '، ' : ', ')));
  const joined = text.join(locale === 'ar' ? '، ' : ', ');
  return locale === 'bs' ? joined.replace(/^./, (c) => c.toUpperCase()) : joined;
}

/** "Monday–Thursday 10:00–22:00; Friday–Sunday 10:00–24:00". */
export const hoursText = (hours: OpeningHours[], locale: SeoLocale): string =>
  hours.map((h) => `${daysText(h.days, locale)} ${h.opens}–${h.closes}`).join(locale === 'ar' ? '؛ ' : '; ');

const COUNTRIES: Record<string, Words> = {
  BA: { en: 'Bosnia and Herzegovina', bs: 'Bosna i Hercegovina', ar: 'البوسنة والهرسك' },
  HR: { en: 'Croatia', bs: 'Hrvatska', ar: 'كرواتيا' },
  RS: { en: 'Serbia', bs: 'Srbija', ar: 'صربيا' },
  ME: { en: 'Montenegro', bs: 'Crna Gora', ar: 'الجبل الأسود' },
  SI: { en: 'Slovenia', bs: 'Slovenija', ar: 'سلوفينيا' },
  MK: { en: 'North Macedonia', bs: 'Sjeverna Makedonija', ar: 'مقدونيا الشمالية' },
};

/** A country (ISO 3166-1 alpha-2) by its name in a language; the code where no name is known. */
export function countryName(code: string, locale: SeoLocale): string {
  if (COUNTRIES[code]) return COUNTRIES[code][locale];
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * The questions a venue's own page answers from its facts alone: where it
 * is, when it is open, ordering (or the menu on a phone), the languages, how
 * to reach it. `extra` (the amenities the owner confirmed, booking a table)
 * goes before the languages, as on the website.
 */
export function factsFaq(venue: Venue, locale: SeoLocale, ordering: boolean, extra: Faq[] = []): Faq[] {
  const { name } = venue;
  const where = [venue.address, venue.city, venue.country ? countryName(venue.country, locale) : ''].filter(Boolean)
    .join(locale === 'ar' ? '، ' : ', ');
  const out: Faq[] = [];
  if (where) {
    out.push({
      en: { q: `Where is ${name}?`, a: `${name} is at ${where}.` },
      bs: { q: `Gdje se nalazi ${name}?`, a: `${name} se nalazi na adresi ${where}.` },
      ar: { q: `أين يقع ${name}؟`, a: `يقع ${name} في ${where}.` },
    }[locale]);
  }
  if (venue.hours?.length) {
    const hours = hoursText(venue.hours, locale);
    out.push({
      en: { q: 'What are the opening hours?', a: `${hours}.` },
      bs: { q: 'Koje je radno vrijeme?', a: `${hours}.` },
      ar: { q: 'ما هي ساعات العمل؟', a: `${hours}.` },
    }[locale]);
  }
  out.push(...extra);
  out.push(ordering
    ? {
      en: { q: 'Can I order from my table?', a: 'Yes. Scan the QR code on your table, choose from the menu and send your order from your phone.' },
      bs: { q: 'Mogu li naručiti sa svog stola?', a: 'Da. Skenirajte QR kod na stolu, izaberite s menija i pošaljite narudžbu sa svog telefona.' },
      ar: { q: 'هل يمكنني الطلب من طاولتي؟', a: 'نعم. امسح رمز QR على طاولتك، واختر من القائمة، وأرسل طلبك من هاتفك.' },
    }[locale]
    : {
      en: { q: 'Can I see the menu on my phone?', a: 'Yes. Scan the QR code on your table to open the whole menu, with prices.' },
      bs: { q: 'Mogu li pogledati meni na telefonu?', a: 'Da. Skenirajte QR kod na stolu i otvorite cijeli meni, s cijenama.' },
      ar: { q: 'هل يمكنني تصفّح القائمة على هاتفي؟', a: 'نعم. امسح رمز QR على طاولتك لتفتح القائمة كاملة مع الأسعار.' },
    }[locale]);
  out.push({
    en: { q: 'Which languages is the menu in?', a: 'The menu can be read in Bosnian, English and Arabic.' },
    bs: { q: 'Na kojim jezicima je meni?', a: 'Meni se može čitati na bosanskom, engleskom i arapskom.' },
    ar: { q: 'بأي لغات تتوفر القائمة؟', a: 'يمكن قراءة القائمة بالبوسنية والإنجليزية والعربية.' },
  }[locale]);
  if (venue.phone) {
    out.push({
      en: { q: `How can I contact ${name}?`, a: `Call ${venue.phone}.` },
      bs: { q: `Kako kontaktirati ${name}?`, a: `Pozovite ${venue.phone}.` },
      ar: { q: `كيف يمكنني التواصل مع ${name}؟`, a: `اتصل على ${venue.phone}.` },
    }[locale]);
  }
  return out;
}

/** The seo part of `p` with nothing of its own: every venue's defaults. */
export function defaultSeo(p: RestaurantPack): PackSeo {
  return {
    venues: Object.fromEntries(Object.values(p.venues).map((venue) => [venue.slug, defaultVenueSeo(venue)])),
    citySameAs: {},
  };
}

export default defaultSeo(pack);
