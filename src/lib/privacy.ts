/**
 * The privacy notice and ordering terms at /privacy/, in the app's three
 * languages, for the restaurant whose site this is (src/lib/home-venue.ts):
 * each restaurant's on its own site — its name and
 * how to reach it, never another's. The app shows it (src/pages/Trust.tsx);
 * the build writes the same words as plain HTML for crawlers that run no
 * JavaScript (scripts/seo-prerender.ts).
 *
 * Only the privacy page imports this, so only it downloads the words: the
 * pages every guest opens share src/lib/seo/static-pages.ts, and it does not.
 *
 * What it must say is set by law: the information a controller gives when it
 * collects data (BiH ZZLP 12/25 Art 15; GDPR Art 13 for Croatian venues):
 * who is responsible, purposes and legal basis, recipients, transfers,
 * retention, rights and the authority to complain to. Not legal advice: the
 * restaurant's lawyer should read it (research-2026-11-30/legal-compliance-register.md).
 *
 * Relative imports only: the build imports this module outside the app.
 */
import type { Locale } from './i18n';
import { siteT } from './site-copy';
import { CURRENCY } from './pack-locale';
import { menuPath, type Venue } from './venues';
import { absoluteUrl } from './seo/site-url';
import { escapeHtml } from './seo/static-pages';
import { PRIVACY_PATH } from './seo/structured-data';

export { PRIVACY_PATH };

type L = Record<Locale, string>;

export interface PrivacySection {
  /** Which icon the app shows beside it. */
  key: 'protected' | 'collect' | 'card' | 'sharing' | 'rights' | 'terms' | 'contact';
  title: L;
  body: L[];
}

export interface PrivacyCopy {
  heading: L;
  /** "Trust, Privacy & Terms — <venue name>": the page's title. */
  title: L;
  intro: L;
  sections: PrivacySection[];
  footnote: L;
}

/** When this notice's words last changed (shown at its foot; update with them). */
export const PRIVACY_UPDATED = '2026-11-30';

/**
 * Days after a visit that a typed name, a reservation's contact details and a
 * request to join a table are kept: the nightly job
 * supabase/migrations/20261218000100_legal_retention.sql removes them. Change
 * both together.
 */
export const TYPED_DETAILS_DAYS = 90;

/** The data-protection authority a guest may complain to, by the venue's country. */
const AUTHORITY: Record<string, L> = {
  BA: {
    en: 'the Personal Data Protection Agency of Bosnia and Herzegovina (azlp.ba)',
    bs: 'Agenciji za zaštitu ličnih podataka u Bosni i Hercegovini (azlp.ba)',
    ar: 'وكالة حماية البيانات الشخصية في البوسنة والهرسك (azlp.ba)',
  },
  HR: {
    en: 'the Croatian Personal Data Protection Agency (azop.hr)',
    bs: 'Agenciji za zaštitu osobnih podataka Republike Hrvatske (azop.hr)',
    ar: 'الوكالة الكرواتية لحماية البيانات الشخصية (azop.hr)',
  },
  RS: {
    en: 'Serbia’s Commissioner for Information of Public Importance and Personal Data Protection (poverenik.rs)',
    bs: 'Povjereniku za informacije od javnog značaja i zaštitu podataka o ličnosti Republike Srbije (poverenik.rs)',
    ar: 'مفوّض المعلومات ذات الأهمية العامة وحماية البيانات الشخصية في صربيا (poverenik.rs)',
  },
};

const dateIn = (iso: string, locale: Locale): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return locale === 'bs' ? `${d}. ${m}. ${y}.` : iso;
};

export function privacyCopy(venue: Venue): PrivacyCopy {
  const name = venue.name;
  const op = venue.operator ?? null;
  // Where to reach it, once the owner has given it (a venue's may not
  // have arrived). In Arabic the number is marked left-to-right, or it reads backwards.
  const reach = (phone: string) => [op?.address || venue.address, op?.email ?? '', venue.phone ? phone : '']
    .filter(Boolean).join(' · ');
  const en = reach(venue.phone);
  const ar = reach(`‎${venue.phone}`);
  const id = op?.idNumber ? `, ${op.idNumber}` : '';
  const who: L = op
    ? { en: `${op.legalName}${id}, which runs ${name},`, bs: `${op.legalName}${id}, koji vodi ${name},`, ar: `${op.legalName}${id}، التي تدير ${name}،` }
    : { en: name, bs: name, ar: name };
  const country = (venue.country || 'BA').toUpperCase();
  const authority = AUTHORITY[country] ?? AUTHORITY.BA;
  // No product analytics where they would need prior consent (src/lib/analytics.ts).
  const noAnalytics = country === 'HR' || country === 'RS';
  const days = TYPED_DETAILS_DAYS;
  const heading: L = { en: 'Trust, Privacy & Terms', bs: 'Povjerenje, privatnost i uslovi', ar: 'الثقة والخصوصية والشروط' };
  return {
    heading,
    title: { en: `${heading.en} — ${name}`, bs: `${heading.bs} — ${name}`, ar: `${heading.ar} — ${name}` },
    intro: {
      en: `${name} respects your privacy. This notice explains who is responsible for your data when you use this menu and ordering app, what is collected and why, how long it is kept, who else handles it, your rights, and the terms of ordering.`,
      bs: `${name} poštuje vašu privatnost. Ovo obavještenje objašnjava ko je odgovoran za vaše podatke kad koristite ovaj meni i aplikaciju za naručivanje, šta se prikuplja i zašto, koliko se čuva, ko još s podacima radi, koja su vaša prava i koji su uslovi naručivanja.`,
      ar: `تحترم ${name} خصوصيتك. يوضّح هذا الإشعار من المسؤول عن بياناتك عند استخدام هذه القائمة وتطبيق الطلب، وما الذي يُجمع ولماذا، ومدة الاحتفاظ به، ومن يتعامل معه أيضًا، وحقوقك، وشروط الطلب.`,
    },
    sections: [
      {
        key: 'contact',
        title: { en: 'Who is responsible', bs: 'Ko je odgovoran', ar: 'من المسؤول' },
        body: [{
          en: `${who.en} is responsible for your personal data (the controller)${en ? `. Contact: ${en}` : ''}.`,
          bs: `Za vaše lične podatke odgovara ${who.bs} kao kontrolor podataka${en ? `. Kontakt: ${en}` : ''}.`,
          ar: `${who.ar} هي المسؤولة عن بياناتك الشخصية (المتحكّم بالبيانات)${ar ? `. للتواصل: ${ar}` : ''}.`,
        }, {
          en: `The app is provided to ${name} by tirumi, which handles the data only on ${name}’s instructions (a processor).`,
          bs: `Aplikaciju za ${name} pruža tirumi, koji s podacima radi samo po uputama ${name} (obrađivač).`,
          ar: `يقدّم tirumi هذا التطبيق إلى ${name}، ولا يتعامل مع البيانات إلا وفق تعليمات ${name} (معالج البيانات).`,
        }],
      },
      {
        key: 'collect',
        title: { en: 'What is collected, why, and for how long', bs: 'Šta se prikuplja, zašto i koliko dugo', ar: 'ما الذي يُجمع ولماذا وإلى متى' },
        body: [{
          en: 'Your order: the dishes, choices and notes you send, your table, the times, and how the bill was paid. It is needed to prepare and serve your order and settle the bill. The restaurant keeps its sales records for as long as accounting and tax law requires.',
          bs: 'Vaša narudžba: jela, izbori i napomene koje pošaljete, vaš sto, vrijeme i način plaćanja računa. Potrebna je da se narudžba pripremi, posluži i naplati. Restoran svoju evidenciju prodaje čuva onoliko koliko to traže propisi o računovodstvu i porezima.',
          ar: 'طلبك: الأطباق والخيارات والملاحظات التي ترسلها، وطاولتك، والأوقات، وطريقة دفع الفاتورة. وهو ضروري لتحضير طلبك وتقديمه وتسوية الفاتورة. يحتفظ المطعم بسجلات مبيعاته طوال المدة التي تفرضها قوانين المحاسبة والضرائب.',
        }, {
          en: `A name, only if you type one, so staff can tell the orders at your table apart. It is removed ${days} days after your visit.`,
          bs: `Ime, samo ako ga upišete, da bi osoblje razlikovalo narudžbe za vašim stolom. Briše se ${days} dana nakon posjete.`,
          ar: `اسم، فقط إذا كتبته، ليميّز الطاقم بين الطلبات على طاولتك. يُحذف بعد ${days} يومًا من زيارتك.`,
        }, {
          en: 'A random code kept on this phone (no cookie, no account): it remembers your table, your cart and your language while you order, and lets the people at your table share one bill. It says nothing about who you are. “Forget what this phone has ordered” removes it.',
          bs: 'Nasumičan kod sačuvan na ovom telefonu (bez kolačića i bez korisničkog računa): pamti vaš sto, korpu i jezik dok naručujete i omogućava da ljudi za vašim stolom dijele jedan račun. Ne govori ništa o tome ko ste. „Zaboravi šta je ovaj telefon naručio“ ga briše.',
          ar: 'رمز عشوائي محفوظ على هذا الهاتف (بلا ملفات تعريف ارتباط وبلا حساب): يتذكّر طاولتك وسلتك ولغتك أثناء الطلب، ويتيح لمن على طاولتك مشاركة فاتورة واحدة. لا يكشف شيئًا عن هويتك. يحذفه خيار «انسَ ما طلبه هذا الهاتف».',
        }, ...(noAnalytics ? [] : [{
          en: 'How the menu is used: which pages and dishes are opened and which suggestions are shown, linked only to a random code for this visit, never to your name. The restaurant uses this in its legitimate interest of improving its menu and service. It is deleted after about 13 months.',
          bs: 'Kako se meni koristi: koje stranice i jela se otvaraju i koji prijedlozi se prikazuju, vezano samo za nasumičan kod ove posjete, nikad za vaše ime. Restoran to koristi u svom legitimnom interesu da poboljša meni i uslugu. Briše se nakon otprilike 13 mjeseci.',
          ar: 'كيفية استخدام القائمة: الصفحات والأطباق التي تُفتح والاقتراحات التي تُعرض، مرتبطة فقط برمز عشوائي لهذه الزيارة، وليس باسمك أبدًا. يستخدمها المطعم في إطار مصلحته المشروعة في تحسين قائمته وخدمته. تُحذف بعد نحو 13 شهرًا.',
        }]), {
          en: 'Suggestions are worked out from what is in your cart, the time of day and what other guests order. They build no profile of you and decide nothing that affects you.',
          bs: 'Prijedlozi se računaju iz onoga što je u vašoj korpi, doba dana i onoga što naručuju drugi gosti. Ne prave vaš profil i ne odlučuju ništa što utiče na vas.',
          ar: 'تُحسب الاقتراحات ممّا في سلتك ووقت اليوم وما يطلبه الضيوف الآخرون. لا تُنشئ ملفًا عنك ولا تقرّر أي شيء يمسّك.',
        }, {
          en: `Reservations: your name, phone number, party size and note, to manage your booking and message you about it. Removed ${days} days after the booked date. Ratings: the stars and any comment you leave, to improve the service.`,
          bs: `Rezervacije: vaše ime, broj telefona, broj osoba i napomena, da bi se rezervacija vodila i da biste o njoj dobili poruku. Brišu se ${days} dana nakon rezervisanog datuma. Ocjene: zvjezdice i komentar koji ostavite, radi bolje usluge.`,
          ar: `الحجوزات: اسمك ورقم هاتفك وعدد الأشخاص وملاحظتك، لإدارة حجزك ومراسلتك بشأنه. تُحذف بعد ${days} يومًا من الموعد المحجوز. التقييمات: النجوم وأي تعليق تتركه، لتحسين الخدمة.`,
        }, {
          en: 'Guest card, only if you join it: your phone number or e-mail, your stamps and the messages you agreed to. You can see, change or delete it on your guest page; a card unused for 24 months is deleted. Offers are sent only with your separate consent, and never to anyone under 16.',
          bs: 'Kartica gosta, samo ako joj se pridružite: vaš broj telefona ili e-mail, pečati i poruke na koje ste pristali. Možete je vidjeti, promijeniti ili obrisati na svojoj stranici gosta; kartica nekorištena 24 mjeseca se briše. Ponude se šalju samo uz vaš poseban pristanak, i nikad osobama mlađim od 16 godina.',
          ar: 'بطاقة الضيف، فقط إذا انضممت إليها: رقم هاتفك أو بريدك الإلكتروني، وأختامك، والرسائل التي وافقت عليها. يمكنك رؤيتها أو تغييرها أو حذفها في صفحتك؛ وتُحذف البطاقة غير المستخدمة لمدة 24 شهرًا. لا تُرسل العروض إلا بموافقتك المنفصلة، ولا تُرسل أبدًا لمن هم دون 16 عامًا.',
        }],
      },
      {
        key: 'protected',
        title: { en: 'How it is kept safe', bs: 'Kako se čuva', ar: 'كيف تُحفظ بأمان' },
        body: [{
          en: 'Your order is tied to your table’s session: only the people at your table and the restaurant’s staff can see it. Data travels over an encrypted connection, and each member of staff sees only what their work needs.',
          bs: 'Vaša narudžba je vezana za sesiju vašeg stola: vide je samo ljudi za vašim stolom i osoblje restorana. Podaci putuju šifrovanom vezom, a svaki zaposlenik vidi samo ono što mu treba za posao.',
          ar: 'طلبك مرتبط بجلسة طاولتك: لا يراه إلا من على طاولتك وطاقم المطعم. تنتقل البيانات عبر اتصال مشفّر، ولا يرى كل موظف إلا ما يحتاجه لعمله.',
        }],
      },
      {
        key: 'sharing',
        title: { en: 'Who else handles it', bs: 'Ko još radi s podacima', ar: 'من يتعامل معها أيضًا' },
        body: [{
          en: 'The restaurant does not sell your data or use it for advertising. Besides its staff, only these handle it for the restaurant: tirumi (the app provider) and Supabase (hosting and database, in a data centre in the European Union; its support staff outside the EU can reach it only under the EU standard contractual clauses).',
          bs: 'Restoran ne prodaje vaše podatke i ne koristi ih za oglašavanje. Osim osoblja, s njima za restoran rade samo: tirumi (pružalac aplikacije) i Supabase (hosting i baza podataka, u data centru u Evropskoj uniji; njegovo osoblje za podršku izvan EU može im pristupiti samo uz standardne ugovorne klauzule EU).',
          ar: 'لا يبيع المطعم بياناتك ولا يستخدمها للإعلانات. إلى جانب طاقمه، لا يتعامل معها نيابةً عن المطعم سوى: tirumi (مزوّد التطبيق) وSupabase (الاستضافة وقاعدة البيانات، في مركز بيانات داخل الاتحاد الأوروبي؛ ولا يصل إليها فريق الدعم لديه خارج الاتحاد إلا بموجب البنود التعاقدية القياسية للاتحاد الأوروبي).',
        }, {
          en: 'Only if you use them: Meta, for WhatsApp messages about your booking or guest card (under WhatsApp’s own terms, which can include processing outside the EU); the e-mail service that sends guest-card e-mails; and Monri, for card payment where the restaurant has switched it on. A review link takes you to Google’s own site.',
          bs: 'Samo ako ih koristite: Meta, za WhatsApp poruke o rezervaciji ili kartici gosta (po uslovima WhatsAppa, koji mogu uključivati obradu izvan EU); servis koji šalje e-mailove kartice gosta; i Monri, za plaćanje karticom gdje ga je restoran uključio. Link za recenziju vodi na Googleovu stranicu.',
          ar: 'فقط إذا استخدمتها: Meta، لرسائل واتساب بشأن حجزك أو بطاقة الضيف (وفق شروط واتساب، التي قد تشمل المعالجة خارج الاتحاد الأوروبي)؛ وخدمة البريد التي ترسل رسائل بطاقة الضيف؛ وMonri، للدفع بالبطاقة حيث فعّله المطعم. ينقلك رابط التقييم إلى موقع Google نفسه.',
        }],
      },
      {
        key: 'card',
        title: { en: 'Paying', bs: 'Plaćanje', ar: 'الدفع' },
        body: [{
          en: 'You pay the restaurant at your table, in cash or on its card terminal. Where the restaurant has switched on card payment in the app, you pay on the secure page of Monri, a card-payment company, and the money goes from your bank to the restaurant’s bank: neither the restaurant nor this app sees or stores your card details, and the app never holds your money. Paying by card costs you nothing extra.',
          bs: 'Restoranu plaćate za stolom, gotovinom ili na njegovom POS terminalu. Gdje je restoran uključio plaćanje karticom u aplikaciji, plaćate na sigurnoj stranici kompanije Monri, a novac ide s vaše banke na banku restorana: ni restoran ni ova aplikacija ne vide i ne čuvaju podatke vaše kartice, a aplikacija nikad ne drži vaš novac. Plaćanje karticom ne košta vas ništa dodatno.',
          ar: 'تدفع للمطعم على طاولتك، نقدًا أو عبر جهاز البطاقات الخاص به. وحيث فعّل المطعم الدفع بالبطاقة في التطبيق، تدفع على الصفحة الآمنة لشركة الدفع Monri، وينتقل المال من مصرفك إلى مصرف المطعم: لا يرى المطعم ولا هذا التطبيق بيانات بطاقتك ولا يحفظانها، ولا يحتفظ التطبيق بأموالك أبدًا. الدفع بالبطاقة لا يكلّفك شيئًا إضافيًا.',
        }],
      },
      {
        key: 'rights',
        title: { en: 'Your rights', bs: 'Vaša prava', ar: 'حقوقك' },
        body: [{
          en: 'You can ask the restaurant for a copy of your data, to correct or delete it, to limit or object to its use, or to receive it in a usable file, and you can withdraw any consent at any time (what was done before stays lawful). The restaurant answers within 30 days. Ask the staff or use the contact above. You never have to give a name or a phone number to order.',
          bs: 'Od restorana možete tražiti kopiju svojih podataka, njihovu ispravku ili brisanje, ograničenje obrade ili prigovor na nju, ili podatke u datoteci koju možete koristiti, i svaki pristanak možete povući kad god želite (ono što je urađeno prije ostaje zakonito). Restoran odgovara u roku od 30 dana. Pitajte osoblje ili se javite na kontakt iznad. Za naručivanje nikad ne morate dati ime ni broj telefona.',
          ar: 'يمكنك أن تطلب من المطعم نسخة من بياناتك، أو تصحيحها أو حذفها، أو تقييد استخدامها أو الاعتراض عليه، أو الحصول عليها في ملف قابل للاستخدام، ويمكنك سحب أي موافقة في أي وقت (يبقى ما تم قبل ذلك مشروعًا). يرد المطعم خلال 30 يومًا. اسأل الطاقم أو استخدم بيانات التواصل أعلاه. لا يلزمك أبدًا تقديم اسم أو رقم هاتف للطلب.',
        }, {
          en: `If you think your data is being mishandled, you can complain to ${authority.en}.`,
          bs: `Ako mislite da se s vašim podacima postupa nepravilno, možete podnijeti prigovor ${authority.bs}.`,
          ar: `إذا رأيت أن بياناتك تُعالج بشكل غير سليم، يمكنك تقديم شكوى إلى ${authority.ar}.`,
        }],
      },
      {
        key: 'terms',
        title: { en: 'Ordering terms', bs: 'Uslovi naručivanja', ar: 'شروط الطلب' },
        body: [{
          en: `Prices are in ${CURRENCY.label} (${CURRENCY.code}), include VAT where it is charged, and are confirmed before you order: the price you see is the price you pay. Orders go to the kitchen at once and cannot be cancelled in the app; ask your waiter. Tips are always optional.`,
          bs: `Cijene su u ${CURRENCY.label} (${CURRENCY.code}), uključuju PDV gdje se obračunava i potvrđuju se prije narudžbe: cijena koju vidite je cijena koju plaćate. Narudžbe odmah idu u kuhinju i ne mogu se otkazati u aplikaciji; obratite se konobaru. Napojnica nikad nije obavezna.`,
          ar: `الأسعار بالـ ${CURRENCY.label} (${CURRENCY.code})، وتشمل ضريبة القيمة المضافة حيث تُفرض، وتُؤكَّد قبل الطلب: السعر الذي تراه هو السعر الذي تدفعه. تُرسل الطلبات إلى المطبخ فورًا ولا يمكن إلغاؤها في التطبيق؛ اسأل النادل. الإكرامية اختيارية دائمًا.`,
        }, {
          en: 'The screens of this app and any printed pre-bill are not a fiscal receipt: the restaurant gives you the fiscal receipt from its fiscal till when you pay. If something is wrong with your order, tell the staff; your rights as a consumer are not affected.',
          bs: 'Ekrani ove aplikacije i odštampani predračun nisu fiskalni račun: fiskalni račun vam restoran daje iz svoje fiskalne kase kad platite. Ako nešto nije u redu s narudžbom, recite osoblju; vaša prava potrošača ostaju netaknuta.',
          ar: 'شاشات هذا التطبيق وأي فاتورة أولية مطبوعة ليست إيصالًا ضريبيًا: يسلّمك المطعم الإيصال الضريبي من جهازه الضريبي عند الدفع. إذا كان هناك خطأ في طلبك، فأخبر الطاقم؛ ولا تتأثر حقوقك كمستهلك.',
        }],
      },
    ],
    footnote: {
      en: `Last updated ${dateIn(PRIVACY_UPDATED, 'en')}. The restaurant may update this notice; the current version is always at this address.`,
      bs: `Posljednja izmjena: ${dateIn(PRIVACY_UPDATED, 'bs')} Restoran može izmijeniti ovo obavještenje; važeća verzija je uvijek na ovoj adresi.`,
      ar: `آخر تحديث ${dateIn(PRIVACY_UPDATED, 'ar')}. قد يحدّث المطعم هذا الإشعار؛ والنسخة السارية موجودة دائمًا على هذا العنوان.`,
    },
  };
}

/** Its structured data: a page of the website this build is (/#website, the venue's own). */
export function privacyGraph(venue: Venue, locale: Locale) {
  const url = absoluteUrl(PRIVACY_PATH);
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name: privacyCopy(venue).title[locale],
    inLanguage: locale,
    isPartOf: { '@id': absoluteUrl('/#website') },
  };
}

/** The page as plain HTML, in English: the language its address is read in without the app. */
export function privacyBody(venue: Venue): string {
  const copy = privacyCopy(venue);
  const h = escapeHtml;
  return [
    `<header><nav><a href="/">${h(venue.name)}</a> · <a href="${menuPath(venue.slug)}">${h(siteT('nav_menu', 'en'))}</a></nav></header>`,
    `<main><h1>${h(copy.heading.en)}</h1>`,
    `<p>${h(copy.intro.en)}</p>`,
    ...copy.sections.map((s) => `<section><h2>${h(s.title.en)}</h2>${s.body.map((p) => `<p>${h(p.en)}</p>`).join('')}</section>`),
    `<p>${h(copy.footnote.en)}</p>`,
    `</main>`,
  ].join('\n');
}
