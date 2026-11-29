/**
 * A complete website for any venue, written from its facts alone (its name,
 * tagline, city, address, phone, hours, amenities and socials).
 *
 * The rule: if the pack does not say it, the site does not say it. No
 * "halal", no "since 19xx", no awards, no "best in town", no chef, no dish it
 * may not serve, no promise about how fast anyone answers. A line with
 * nothing true to say is '' and the page leaves it out; a section with
 * nothing to show (a story, a promise, photographs) is switched off.
 *
 * Bosnian declines names ("u Mostaru"), and a city or a restaurant name from
 * a pack cannot be declined by rule, so the Bosnian lines are written so that
 * a name stands in the nominative ("Zelena Bašta, Mostar", "Adresa: …").
 * Arabic keeps the names as the pack writes them.
 *
 * Pure data: no React, no browser, no import from src/.
 */
import type {
  ClassicCopy, ClassicKey, ClassicLine, ClassicSite, RistoranteMenuKey, RistoranteSite, RistoranteSiteKey, SiteFacts,
  VenueWebsite, Words,
} from '../../types-site';
import { classicPalette, ristorantePalette } from './palette';

type Amenity = 'terrace' | 'parking' | 'childFriendly' | 'wifi' | 'takeaway' | 'delivery';

const same = (s: string): Words => ({ en: s, bs: s, ar: s });
const none: Words = { en: '', bs: '', ar: '' };

/** "{name}" and the like filled in, in every language. */
function fill(words: Words, vars: Record<string, string>): Words {
  const one = (s: string) => Object.entries(vars).reduce((out, [k, v]) => out.split(`{${k}}`).join(v), s);
  return { en: one(words.en), bs: one(words.bs), ar: one(words.ar) };
}

/** The country, as each language names it; '' where this file does not know it. */
const COUNTRIES: Record<string, Words> = {
  BA: { en: 'Bosnia and Herzegovina', bs: 'Bosna i Hercegovina', ar: 'البوسنة والهرسك' },
  HR: { en: 'Croatia', bs: 'Hrvatska', ar: 'كرواتيا' },
  RS: { en: 'Serbia', bs: 'Srbija', ar: 'صربيا' },
  ME: { en: 'Montenegro', bs: 'Crna Gora', ar: 'الجبل الأسود' },
  SI: { en: 'Slovenia', bs: 'Slovenija', ar: 'سلوفينيا' },
  MK: { en: 'North Macedonia', bs: 'Sjeverna Makedonija', ar: 'مقدونيا الشمالية' },
  AT: { en: 'Austria', bs: 'Austrija', ar: 'النمسا' },
  DE: { en: 'Germany', bs: 'Njemačka', ar: 'ألمانيا' },
  TR: { en: 'Türkiye', bs: 'Turska', ar: 'تركيا' },
};
export const countryName = (code: string): Words => COUNTRIES[code.toUpperCase()] ?? none;

/** "@handle" from an Instagram address; '' when there is none. */
export function instagramHandle(url: string | null | undefined): string {
  const m = url?.match(/instagram\.com\/([A-Za-z0-9._]+)/);
  return m ? `@${m[1]}` : '';
}

/**
 * What the owner has confirmed the place offers, in the order a guest asks:
 * a short fact for the hero strip and the footer, and a pair (title, line)
 * for "Good to know". Only what is true in the pack's `amenities`.
 */
const AMENITIES: Record<Amenity, { fact: Words; body: Words }> = {
  terrace: {
    fact: { en: 'Terrace', bs: 'Terasa', ar: 'تراس' },
    body: { en: 'Tables outside, in the open air.', bs: 'Stolovi vani, na svježem zraku.', ar: 'طاولات في الهواء الطلق.' },
  },
  parking: {
    fact: { en: 'Parking', bs: 'Parking', ar: 'موقف سيارات' },
    body: { en: 'Parking for guests who come by car.', bs: 'Parking za goste koji dolaze autom.', ar: 'موقف للضيوف القادمين بالسيارة.' },
  },
  childFriendly: {
    fact: { en: 'Children welcome', bs: 'Djeca su dobrodošla', ar: 'الأطفال مرحَّب بهم' },
    body: { en: 'Come with the whole family.', bs: 'Dođite s cijelom porodicom.', ar: 'تعالوا مع العائلة كلها.' },
  },
  wifi: {
    fact: { en: 'Wi-Fi', bs: 'Wi-Fi', ar: 'واي فاي' },
    body: { en: 'Wi-Fi for guests.', bs: 'Wi-Fi za goste.', ar: 'واي فاي للضيوف.' },
  },
  takeaway: {
    fact: { en: 'Takeaway', bs: 'Za ponijeti', ar: 'طلبات خارجية' },
    body: { en: 'Order to take with you.', bs: 'Naručite i ponesite sa sobom.', ar: 'اطلب طعامك لتأخذه معك.' },
  },
  delivery: {
    fact: { en: 'Delivery', bs: 'Dostava', ar: 'توصيل' },
    body: { en: 'Ask about delivery when you call.', bs: 'Pitajte za dostavu kad nazovete.', ar: 'اسأل عن التوصيل عند اتصالك.' },
  },
};

/** The amenities the owner confirmed, in the order above. */
export function confirmedAmenities(venue: Pick<SiteFacts, 'amenities'>): Amenity[] {
  const a = venue.amenities;
  if (!a) return [];
  return (Object.keys(AMENITIES) as Amenity[]).filter((k) => a[k] === true);
}

/**
 * The words of the 'classic' website. `{address}`, `{phone}`, `{opens}`,
 * `{closes}`, `{year}`, `{category}`, `{dish}`, `{price}`, `{description}` and
 * `{name}` in menu_open stay for the page to fill, as in every pack's copy.
 */
function classicWords(): Record<ClassicKey, Words> {
  return {
    // Header and navigation
    skip_to_content: { en: 'Skip to content', bs: 'Preskoči na sadržaj', ar: 'انتقل إلى المحتوى' },
    home_label: { en: '{venue} — home', bs: '{venue} — početna', ar: '{venue} — الصفحة الرئيسية' },
    nav_label: { en: 'Main', bs: 'Glavna navigacija', ar: 'التنقل الرئيسي' },
    nav_menu: { en: 'Menu', bs: 'Meni', ar: 'القائمة' },
    nav_story: { en: 'About', bs: 'O nama', ar: 'من نحن' },
    nav_visit: { en: 'Visit', bs: 'Posjetite nas', ar: 'زورونا' },
    header_cta: { en: 'View menu', bs: 'Pogledaj meni', ar: 'عرض القائمة' },
    header_reserve: { en: 'Reserve', bs: 'Rezervacija', ar: 'احجز' },
    reserve_eyebrow: { en: 'Reservations', bs: 'Rezervacije', ar: 'الحجوزات' },
    reserve_title: { en: 'Book a table', bs: 'Rezervišite sto', ar: 'احجز طاولتك' },
    reserve_sub: {
      en: 'Pick a day and a time online, and we will confirm your table.',
      bs: 'Izaberite dan i vrijeme online, a mi ćemo vam potvrditi sto.',
      ar: 'اختر اليوم والوقت عبر الإنترنت، وسنؤكّد لك طاولتك.',
    },
    // How fast a request is answered is the restaurant's to promise, not ours.
    reserve_fact_fast: none,
    reserve_fact_free: { en: 'Free to reserve', bs: 'Rezervacija je besplatna', ar: 'الحجز مجاني' },
    reserve_or_call: { en: 'or call {phone}', bs: 'ili pozovite {phone}', ar: 'أو اتصل على {phone}' },

    // Hero: the name is the headline; what it is and where, under it.
    tagline: same('{tagline}'),
    city: same('{city}'),
    hero_title: same('{venue}'),
    hero_sub: {
      en: '{tagline} at {street}, {city}. See the menu before you come, and order from your table once you are here.',
      bs: '{tagline} · {street}, {city}. Pogledajte meni prije dolaska, a kad stignete, naručite direktno sa svog stola.',
      // An Arabic sentence that opens with a Latin name breaks its punctuation apart: it opens in Arabic.
      ar: 'تجدوننا في {street}، {city}. تصفّح القائمة قبل أن تأتي، واطلب من طاولتك حين تصل.',
    },
    hero_sub_menu: {
      en: '{tagline} at {street}, {city}. See the whole menu before you come.',
      bs: '{tagline} · {street}, {city}. Pogledajte cijeli meni prije dolaska.',
      ar: 'تجدوننا في {street}، {city}. تصفّح القائمة كاملة قبل أن تأتي.',
    },
    hero_cta: { en: 'View the menu', bs: 'Pogledajte meni', ar: 'تصفّح القائمة' },
    hero_find: { en: 'Find us', bs: 'Pronađite nas', ar: 'كيف تصل إلينا' },
    hero_alt: none,

    // Facts, story and promise: only the pack can say these.
    fact_halal: none,
    fact_alcohol: none,
    fact_fresh: none,
    story_eyebrow: { en: 'About us', bs: 'O nama', ar: 'من نحن' },
    story_title: none,
    story_p1: none,
    story_p2: none,
    story_cake_alt: none,
    story_burger_alt: none,

    // Signatures: what the restaurant highlights in the admin.
    sig_eyebrow: { en: 'From the menu', bs: 'Iz menija', ar: 'من القائمة' },
    sig_title: { en: 'Picked from the menu', bs: 'Izdvojeno iz menija', ar: 'مختارات من القائمة' },
    sig_sub: {
      en: 'A few dishes to start with. Tap one to find it on the menu.',
      bs: 'Nekoliko jela za početak. Dodirnite jelo da ga pronađete u meniju.',
      ar: 'بعض الأطباق للبداية. اضغط على أي طبق لتجده في القائمة.',
    },
    sig_all: { en: 'See the full menu', bs: 'Pogledajte cijeli meni', ar: 'شاهد القائمة كاملة' },
    sig_new: { en: 'New', bs: 'Novo', ar: 'جديد' },
    sig_featured: { en: 'Featured', bs: 'Izdvojeno', ar: 'مختار' },

    // The menu
    cat_drinks: { en: 'Drinks', bs: 'Pića', ar: 'المشروبات' },
    cat_food: { en: 'Food', bs: 'Hrana', ar: 'الطعام' },
    cat_desserts: { en: 'Desserts', bs: 'Deserti', ar: 'الحلويات' },
    cat_drinks_desc: none,
    cat_food_desc: none,
    cat_desserts_desc: none,
    menu_eyebrow: { en: 'The menu', bs: 'Meni', ar: 'القائمة' },
    menu_title: same('{tagline}'),
    menu_sub: {
      en: 'The whole menu, with prices, on your phone. Open it here or from the code on your table.',
      bs: 'Cijeli meni, s cijenama, na vašem telefonu. Otvorite ga ovdje ili preko koda na stolu.',
      ar: 'القائمة كاملة مع الأسعار على هاتفك. افتحها من هنا أو من الرمز على طاولتك.',
    },
    menu_open: { en: 'Open {name}', bs: 'Otvori: {name}', ar: 'افتح {name}' },

    // Order from your table: how the app works, true wherever it is switched on.
    order_eyebrow: { en: 'At your table', bs: 'Za vašim stolom', ar: 'على طاولتك' },
    order_title: { en: 'Order from your table', bs: 'Naručite sa svog stola', ar: 'اطلب من طاولتك' },
    order_sub: {
      en: 'Scan the code on your table and your phone becomes the menu.',
      bs: 'Skenirajte kod na stolu i vaš telefon postaje meni.',
      ar: 'امسح الرمز على طاولتك ليصبح هاتفك هو القائمة.',
    },
    step1_title: { en: 'Scan', bs: 'Skenirajte', ar: 'امسح الرمز' },
    step1_body: {
      en: 'Point your phone’s camera at the QR code on your table.',
      bs: 'Usmjerite kameru telefona na QR kod na stolu.',
      ar: 'وجّه كاميرا هاتفك نحو رمز QR الموجود على طاولتك.',
    },
    step2_title: { en: 'Order', bs: 'Naručite', ar: 'اطلب' },
    step2_body: {
      en: 'Choose from the full menu. Your order goes straight to the kitchen.',
      bs: 'Birajte iz cijelog menija. Narudžba ide pravo u kuhinju.',
      ar: 'اختر من القائمة كاملة، ويصل طلبك مباشرةً إلى المطبخ.',
    },
    step3_title: { en: 'Enjoy', bs: 'Uživajte', ar: 'استمتع' },
    step3_body: {
      en: 'We bring it to your table.',
      bs: 'Donosimo vam je za sto.',
      ar: 'نُحضره إلى طاولتك.',
    },
    order_note: {
      en: 'You can browse the menu from anywhere. Ordering opens when you scan the code at your table.',
      bs: 'Meni možete pregledati s bilo kojeg mjesta. Naručivanje je moguće kada skenirate kod na stolu.',
      ar: 'يمكنك تصفّح القائمة من أي مكان، ويُتاح الطلب عند مسح الرمز على طاولتك.',
    },
    order_alt: none,

    // Good to know: what the owner confirmed (`promises`, from the amenities).
    promise_eyebrow: { en: 'Good to know', bs: 'Dobro je znati', ar: 'معلومات تهمّك' },
    promise_title: { en: 'Before you come', bs: 'Prije nego što dođete', ar: 'قبل أن تأتي' },
    promise_halal_title: none,
    promise_halal_body: none,
    promise_alcohol_title: none,
    promise_alcohol_body: none,
    promise_fresh_title: none,
    promise_fresh_body: none,
    promise_allergens_title: none,
    promise_allergens_body: none,
    promise_alt: none,

    // Visit
    visit_eyebrow: { en: 'Visit', bs: 'Posjetite nas', ar: 'زورونا' },
    visit_title: { en: 'Come and find us', bs: 'Dođite kod nas', ar: 'يسعدنا أن تزورنا' },
    visit_sub: { en: 'We look forward to seeing you.', bs: 'Radujemo se vašoj posjeti.', ar: 'يسعدنا استقبالكم.' },
    visit_address: { en: 'Address', bs: 'Adresa', ar: 'العنوان' },
    visit_phone: { en: 'Phone', bs: 'Telefon', ar: 'الهاتف' },
    visit_hours: { en: 'Opening hours', bs: 'Radno vrijeme', ar: 'ساعات العمل' },
    visit_follow: { en: 'Follow us', bs: 'Pratite nas', ar: 'تابعونا' },
    visit_directions: { en: 'Directions', bs: 'Kako do nas', ar: 'الاتجاهات' },
    visit_call: { en: 'Call us', bs: 'Pozovite nas', ar: 'اتصل بنا' },
    new_tab: { en: '(opens in a new tab)', bs: '(otvara se u novoj kartici)', ar: '(يفتح في علامة تبويب جديدة)' },
    visit_alt: none,

    // Footer
    footer_nav: { en: 'Footer', bs: 'Podnožje', ar: 'تذييل الصفحة' },
    footer_privacy: { en: 'Privacy', bs: 'Privatnost', ar: 'الخصوصية' },
    footer_menu: { en: 'Menu', bs: 'Meni', ar: 'القائمة' },
    footer_rights: same('© {year} {venue}'),
    hours_every_day: { en: 'Every day', bs: 'Svaki dan', ar: 'يوميًا' },

    // Questions guests ask: only those the facts answer.
    faq_eyebrow: { en: 'Good to know', bs: 'Dobro je znati', ar: 'معلومات تهمّك' },
    faq_title: { en: 'Questions, answered', bs: 'Odgovori na vaša pitanja', ar: 'إجابات على أسئلتكم' },
    faq_halal_q: none,
    faq_halal_a: none,
    faq_alcohol_q: none,
    faq_alcohol_a: none,
    faq_where_q: { en: 'Where is {venue}?', bs: 'Gdje se nalazi {venue}?', ar: 'أين يقع {venue}؟' },
    faq_where_a: {
      en: '{venue} is at {address}, {city}{country_en}.',
      bs: 'Adresa: {address}, {city}{country_bs}.',
      ar: 'يقع {venue} في {address}، {city}{country_ar}.',
    },
    faq_hours_q: { en: 'What are your opening hours?', bs: 'Koje je vaše radno vrijeme?', ar: 'ما هي ساعات العمل؟' },
    faq_hours_a: {
      en: 'Every day from {opens} to {closes}.',
      bs: 'Svaki dan od {opens} do {closes}.',
      ar: 'يوميًا من الساعة {opens} حتى الساعة {closes}.',
    },
    faq_order_q: { en: 'Can I order from my table?', bs: 'Mogu li naručiti sa svog stola?', ar: 'هل يمكنني الطلب من طاولتي؟' },
    faq_order_a: {
      en: 'Yes. Scan the QR code on your table, choose from the menu, and your order goes straight to the kitchen.',
      bs: 'Da. Skenirajte QR kod na stolu, izaberite s menija i narudžba ide pravo u kuhinju.',
      ar: 'نعم. امسح رمز QR على طاولتك واختر من القائمة، فيصل طلبك مباشرةً إلى المطبخ.',
    },
    faq_order_q_menu: { en: 'Can I see the menu on my phone?', bs: 'Mogu li pogledati meni na telefonu?', ar: 'هل يمكنني تصفّح القائمة على هاتفي؟' },
    faq_order_a_menu: {
      en: 'Yes. Scan the QR code on your table to open the full menu, with prices. Your waiter takes your order.',
      bs: 'Da. Skenirajte QR kod na stolu i otvorite cijeli meni, s cijenama. Narudžbu prima vaš konobar.',
      ar: 'نعم. امسح رمز QR على طاولتك لتفتح القائمة كاملة مع الأسعار. ويأخذ النادل طلبك.',
    },
    faq_languages_q: none,
    faq_languages_a: none,
    faq_menu_q: none,
    faq_menu_a: none,
    faq_contact_q: { en: 'How can I contact {venue}?', bs: 'Kako vas mogu kontaktirati?', ar: 'كيف يمكنني التواصل مع {venue}؟' },
    faq_contact_a: {
      en: 'Call {phone}{instagram_en}.',
      bs: 'Pozovite {phone}{instagram_bs}.',
      ar: 'اتصل على {phone}{instagram_ar}.',
    },

    // Search engines and link previews
    seo_menu_title: { en: 'Menu — {venue}, {city}', bs: 'Meni — {venue}, {city}', ar: 'القائمة — {venue}، {city}' },
    seo_menu_description: {
      en: 'The full menu of {venue}, {tagline} in {city}, with prices.',
      bs: 'Cijeli meni — {venue}, {tagline}, {city}. S cijenama.',
      ar: 'قائمة {venue} كاملة، {tagline} في {city}، مع الأسعار.',
    },
    seo_category_title: {
      en: '{category} — {venue} menu, {city}',
      bs: '{category} — meni, {venue}, {city}',
      ar: '{category} — قائمة {venue}، {city}',
    },
    seo_category_description: {
      en: '{category} at {venue} in {city}, with prices.',
      bs: '{category} — {venue}, {city}. S cijenama.',
      ar: '{category} في {venue} في {city}، مع الأسعار.',
    },
    seo_dish_title: {
      en: '{dish} — {price} · {venue}, {city}',
      bs: '{dish} — {price} · {venue}, {city}',
      ar: '{dish} — {price} · {venue}، {city}',
    },
    seo_dish_description: {
      en: '{dish} at {venue} in {city}, {price}. {description}Order it from your table.',
      bs: '{dish} — {venue}, {city}, {price}. {description}Naručite sa svog stola.',
      ar: '{dish} في {venue} في {city}، {price}. {description}اطلبه من طاولتك.',
    },
    seo_dish_description_menu: {
      en: '{dish} at {venue} in {city}, {price}. {description}',
      bs: '{dish} — {venue}, {city}, {price}. {description}',
      ar: '{dish} في {venue} في {city}، {price}. {description}',
    },
    seo_title: { en: '{venue} — {tagline}, {city}', bs: '{venue} — {tagline}, {city}', ar: '{venue} — {tagline}، {city}' },
    seo_description: {
      en: '{venue}: {tagline} at {street}, {city}. See the menu and order from your table.',
      bs: '{venue}: {tagline} · {street}, {city}. Pogledajte meni i naručite sa svog stola.',
      ar: '{venue}: {tagline} في {street}، {city}. تصفّح القائمة واطلب من طاولتك.',
    },
    seo_description_menu: {
      en: '{venue}: {tagline} at {street}, {city}. See the full menu with prices.',
      bs: '{venue}: {tagline} · {street}, {city}. Pogledajte cijeli meni s cijenama.',
      ar: '{venue}: {tagline} في {street}، {city}. تصفّح القائمة كاملة مع الأسعار.',
    },
  };
}

/** The venue's own facts that the words above name. */
function factVars(venue: SiteFacts): Record<string, string> {
  const country = countryName(venue.country);
  const handle = instagramHandle(venue.instagram);
  return {
    venue: venue.name,
    tagline: venue.tagline,
    city: venue.city,
    street: venue.address,
    country_en: country.en ? `, ${country.en}` : '',
    country_bs: country.bs ? `, ${country.bs}` : '',
    // A comma inside an Arabic sentence is the Arabic one.
    country_ar: country.ar ? `، ${country.ar}` : '',
    instagram_en: handle ? `, or find us on Instagram as ${handle}` : '',
    instagram_bs: handle ? ` ili nas pronađite na Instagramu kao ${handle}` : '',
    // The handle keeps its own left-to-right run inside the Arabic sentence.
    instagram_ar: handle ? `، أو تابعنا على إنستغرام: ‎${handle}` : '',
  };
}

/** A line with nothing true to say leaves its whole sentence out: a tagline-less venue has no "{tagline} at …". */
function words(venue: SiteFacts): ClassicCopy {
  const vars = factVars(venue);
  const all = classicWords();
  const out = {} as ClassicCopy;
  for (const key of Object.keys(all) as ClassicKey[]) {
    let w = all[key];
    // A venue without a tagline: the sentences that open with it open with its name instead.
    if (!venue.tagline.trim()) {
      w = { en: w.en.replace('{tagline} at', '{venue} is at'), bs: w.bs.replace('{tagline} · ', '{venue} · '), ar: w.ar.replace('{tagline} في', '{venue} في') };
      if (key === 'menu_title') w = { en: 'See what we serve', bs: 'Pogledajte šta služimo', ar: 'اكتشف ما نقدّمه' };
    }
    out[key] = fill(w, vars);
  }
  return out;
}

export function classicDefaults(venue: SiteFacts): ClassicSite {
  const amenities = confirmedAmenities(venue);
  const facts: ClassicLine[] = amenities.slice(0, 3).map((a) => AMENITIES[a].fact);
  const promises = amenities.map((a) => ({ title: AMENITIES[a].fact, body: AMENITIES[a].body }));
  return {
    copy: words(venue),
    sections: {
      // No story without the owner's own words.
      story: false,
      signatures: true,
      menu: true,
      reserve: true,
      order: true,
      promise: promises.length > 0,
      faq: true,
      visit: true,
    },
    facts,
    promises,
    menuCards: [],
    signatures: [],
    photoBase: '/site',
    photos: {},
    marks: {},
    palette: classicPalette(venue.brand.themeColor),
  };
}

/* ------------------------------------------------------------------ */

function ristoranteWords(venue: SiteFacts): { menu: Record<RistoranteMenuKey, Words>; site: Record<RistoranteSiteKey, Words> } {
  const vars = factVars(venue);
  const tagline = venue.tagline.trim();
  const menu: Record<RistoranteMenuKey, Words> = {
    tagline: same(tagline),
    menu: { en: 'The menu', bs: 'Meni', ar: 'القائمة' },
    menuTitle: { en: 'Menu — {venue}, {city}', bs: 'Meni — {venue}, {city}', ar: 'القائمة — {venue}، {city}' },
    menuDescription: tagline
      ? { en: 'The menu of {venue}, {tagline} in {city}.', bs: 'Meni — {venue}, {tagline}, {city}.', ar: 'قائمة {venue}، {tagline} في {city}.' }
      : { en: 'The menu of {venue} in {city}.', bs: 'Meni — {venue}, {city}.', ar: 'قائمة {venue} في {city}.' },
    courses: { en: 'Courses', bs: 'Jela', ar: 'الأطباق' },
    specialita: { en: 'House specialities', bs: 'Specijaliteti kuće', ar: 'أطباق البيت' },
  };
  const site: Record<RistoranteSiteKey, Words> = {
    seoTitle: tagline
      ? { en: '{venue} — {tagline}, {city}', bs: '{venue} — {tagline}, {city}', ar: '{venue} — {tagline}، {city}' }
      : { en: '{venue}, {city}', bs: '{venue}, {city}', ar: '{venue}، {city}' },
    seoDescription: {
      en: '{venue}{tagline_en} at {street}, {city}. See the menu before you come.',
      bs: '{venue}{tagline_bs} · {street}, {city}. Pogledajte meni prije dolaska.',
      ar: '{venue}{tagline_ar} في {street}، {city}. تصفّح القائمة قبل أن تأتي.',
    },
    place: tagline ? { en: '{tagline} · {city}', bs: '{tagline} · {city}', ar: '{tagline} · {city}' } : same('{city}'),
    // The street is in the welcome and the visit already; under the name it would be a third time.
    heroLine: none,
    viewMenu: { en: 'View the menu', bs: 'Pogledajte meni', ar: 'عرض القائمة' },
    openingSoon: { en: 'Opening soon', bs: 'Uskoro otvaramo', ar: 'نفتتح قريبًا' },
    welcome: { en: 'Welcome', bs: 'Dobro došli', ar: 'أهلًا بكم' },
    intro: tagline
      ? { en: '{tagline}, at {street} in {city}.', bs: '{tagline} — {street}, {city}.', ar: 'تجدوننا في {street}، {city}.' }
      : { en: '{venue}, at {street} in {city}.', bs: '{venue} — {street}, {city}.', ar: 'تجدوننا في {street}، {city}.' },
    introRoom: {
      en: 'See the menu before you come, then come and find us.',
      bs: 'Pogledajte meni prije dolaska, a onda nas posjetite.',
      ar: 'تصفّح القائمة قبل أن تأتي، ثم تعال لزيارتنا.',
    },
    apart: none,
    fromKitchen: { en: 'From the kitchen', bs: 'Iz kuhinje', ar: 'من المطبخ' },
    signatures: { en: 'Picked from the menu', bs: 'Izdvojeno iz menija', ar: 'مختارات من القائمة' },
    oven: none,
    ovenTitle: none,
    ovenBody: none,
    ovenAlt: none,
    menuTitle: { en: 'The menu', bs: 'Meni', ar: 'القائمة' },
    menuCaps: tagline ? same('{tagline}') : { en: 'Menu', bs: 'Meni', ar: 'القائمة' },
    room: none,
    roomTitle: none,
    roomBody: none,
    heroAlt: none,
    roomAlt: none,
    visit: { en: 'Visit us', bs: 'Posjetite nas', ar: 'زورونا' },
    visitSoon: none,
  };
  const v = {
    ...vars,
    tagline_en: tagline ? `, ${tagline},` : '',
    tagline_bs: tagline ? ` — ${tagline}` : '',
    tagline_ar: tagline ? `، ${tagline}،` : '',
  };
  const filled = <K extends string>(r: Record<K, Words>) =>
    Object.fromEntries(Object.entries(r).map(([k, w]) => [k, fill(w as Words, v)])) as Record<K, Words>;
  return { menu: filled(menu), site: filled(site) };
}

export function ristoranteDefaults(venue: SiteFacts): RistoranteSite {
  const { menu, site } = ristoranteWords(venue);
  const vars = factVars(venue);
  return {
    place: {
      city: same(venue.city),
      // Bosnian declines the city ("u Sarajevu"); a pack's city cannot be declined by rule, so it stands alone.
      inCity: { en: `in ${venue.city}`, bs: `· ${venue.city}`, ar: `في ${venue.city}` },
      country: countryName(venue.country),
    },
    atVenue: fill({ en: 'at {venue} in {city},', bs: '— {venue}, {city},', ar: '— {venue}، {city}،' }, vars),
    menu,
    site,
    courses: {},
    tavola: [],
    sections: { tavola: false, signatures: true, feature: false, courses: true, room: false, visit: true },
    photoBase: '/site',
    photos: {},
    marks: {},
    palette: ristorantePalette(venue.brand.themeColor),
  };
}

/** Both websites of a venue, from its facts. */
export function defaultWebsite(venue: SiteFacts): VenueWebsite {
  return { classic: classicDefaults(venue), ristorante: ristoranteDefaults(venue) };
}
