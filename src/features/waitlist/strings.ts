/**
 * The walk-in waitlist's words for guests: English, Bosnian, Croatian, Serbian and Arabic.
 * A small typed dictionary, like src/features/pickup/strings.ts: a missing translation is a
 * type error. Staff and admin screens are English, like the rest of the staff app.
 *
 * The app's guest languages are en, bs and ar (src/lib/i18n.ts). A phone set to Croatian or
 * Serbian gets Bosnian there; on these pages it gets its own wording instead, unless the guest
 * chose a language on purpose (wordingLocale). Serbian is in Latin script. Bosnian is standard
 * Bosnian (ijekavian): "sto", "mjesto". Croatian: "stol", "mjesto". Serbian: "sto", "mesto".
 *
 * Wording rules: a wait is always "about N min" and never a promise; the page says what is kept
 * (a first name and a party size, 24 hours) and never asks for a phone number.
 */
import { useCallback } from 'react';
import { useLanguageStore, type Locale } from '@/lib/i18n';
import { storageKey } from '@/lib/pack-storage';

export type WaitlistLocale = Locale | 'hr' | 'sr';
type Entry = Record<WaitlistLocale, string>;

export const WAITLIST_STRINGS = {
  title: { en: 'Join the waitlist', bs: 'Lista čekanja', hr: 'Lista čekanja', sr: 'Lista čekanja', ar: 'قائمة الانتظار' },
  intro: {
    en: 'No table free right now? Add your name and follow your place here, on your phone. No phone number needed.',
    bs: 'Nema slobodnog stola? Upišite ime i svoje mjesto pratite ovdje, na telefonu. Broj telefona nije potreban.',
    hr: 'Nema slobodnog stola? Upišite ime i svoje mjesto pratite ovdje, na mobitelu. Broj telefona nije potreban.',
    sr: 'Nema slobodnog stola? Upišite ime i svoje mesto pratite ovde, na telefonu. Broj telefona nije potreban.',
    ar: 'لا توجد طاولة شاغرة الآن؟ أضف اسمك وتابع دورك هنا على هاتفك. لا حاجة لرقم هاتف.',
  },
  name: { en: 'Your first name', bs: 'Vaše ime', hr: 'Vaše ime', sr: 'Vaše ime', ar: 'اسمك الأول' },
  name_hint: {
    en: 'Or a nickname. We call it out when your table is ready.',
    bs: 'Ili nadimak. Prozvat ćemo ga kad vaš sto bude spreman.',
    hr: 'Ili nadimak. Prozvat ćemo ga kad vaš stol bude spreman.',
    sr: 'Ili nadimak. Prozvaćemo ga kad vaš sto bude spreman.',
    ar: 'أو لقبًا. سننادي به عندما تصبح طاولتك جاهزة.',
  },
  party: { en: 'How many of you?', bs: 'Koliko vas je?', hr: 'Koliko vas je?', sr: 'Koliko vas je?', ar: 'كم عددكم؟' },
  party_of: { en: 'Party of {n}', bs: 'Grupa od {n}', hr: 'Grupa od {n}', sr: 'Grupa od {n}', ar: 'مجموعة من {n}' },
  party_up_to: {
    en: 'Up to {n} people here. For a bigger group, please ask at the door.',
    bs: 'Ovdje do {n} osoba. Za veću grupu pitajte na ulazu.',
    hr: 'Ovdje do {n} osoba. Za veću grupu pitajte na ulazu.',
    sr: 'Ovde do {n} osoba. Za veću grupu pitajte na ulazu.',
    ar: 'حتى {n} أشخاص هنا. للمجموعات الأكبر اسأل عند الباب.',
  },
  join: { en: 'Join the waitlist', bs: 'Stavite me na listu', hr: 'Stavite me na listu', sr: 'Stavite me na listu', ar: 'سجّلني في القائمة' },
  joining: { en: 'Joining…', bs: 'Prijavljujem…', hr: 'Prijavljujem…', sr: 'Prijavljujem…', ar: 'جارٍ التسجيل…' },
  waiting_now: { en: 'Waiting now: {n}', bs: 'Trenutno čeka: {n}', hr: 'Trenutno čeka: {n}', sr: 'Trenutno čeka: {n}', ar: 'ينتظر الآن: {n}' },
  est_join: { en: 'A party joining now waits about {n} min.', bs: 'Ko se sada prijavi čeka oko {n} min.', hr: 'Tko se sada prijavi čeka oko {n} min.', sr: 'Ko se sada prijavi čeka oko {n} min.', ar: 'من ينضم الآن ينتظر حوالي {n} دقيقة.' },
  privacy: {
    en: 'We keep only your first name and party size, to run this queue, and delete them within 24 hours.',
    bs: 'Čuvamo samo vaše ime i veličinu grupe, za ovu listu, i brišemo ih u roku od 24 sata.',
    hr: 'Čuvamo samo vaše ime i veličinu grupe, za ovu listu, i brišemo ih u roku od 24 sata.',
    sr: 'Čuvamo samo vaše ime i veličinu grupe, za ovu listu, i brišemo ih u roku od 24 sata.',
    ar: 'نحتفظ باسمك الأول وعدد مجموعتك فقط لإدارة هذه القائمة، ونحذفهما خلال 24 ساعة.',
  },

  // ---------------------------------------------------------------- not available
  off: {
    en: 'This restaurant does not have a waitlist right now.',
    bs: 'Ovaj restoran trenutno nema listu čekanja.',
    hr: 'Ovaj restoran trenutno nema listu čekanja.',
    sr: 'Ovaj restoran trenutno nema listu čekanja.',
    ar: 'لا توجد قائمة انتظار في هذا المطعم حاليًا.',
  },
  closed: {
    en: 'The waitlist opens when the restaurant does.',
    bs: 'Lista čekanja se otvara kad i restoran.',
    hr: 'Lista čekanja otvara se kad i restoran.',
    sr: 'Lista čekanja se otvara kad i restoran.',
    ar: 'تفتح قائمة الانتظار عندما يفتح المطعم.',
  },
  paused: {
    en: 'The waitlist is not taking new guests right now. Please ask at the door.',
    bs: 'Lista čekanja trenutno ne prima nove goste. Pitajte na ulazu.',
    hr: 'Lista čekanja trenutno ne prima nove goste. Pitajte na ulazu.',
    sr: 'Lista čekanja trenutno ne prima nove goste. Pitajte na ulazu.',
    ar: 'قائمة الانتظار لا تستقبل ضيوفًا جددًا الآن. اسأل عند الباب.',
  },
  full: {
    en: 'The waitlist is full right now. Please ask at the door.',
    bs: 'Lista čekanja je trenutno puna. Pitajte na ulazu.',
    hr: 'Lista čekanja je trenutno puna. Pitajte na ulazu.',
    sr: 'Lista čekanja je trenutno puna. Pitajte na ulazu.',
    ar: 'قائمة الانتظار ممتلئة الآن. اسأل عند الباب.',
  },
  err_name: { en: 'Add your first name.', bs: 'Upišite ime.', hr: 'Upišite ime.', sr: 'Upišite ime.', ar: 'أضف اسمك الأول.' },
  err_party: {
    en: 'We seat up to {n} people here. Please ask at the door.',
    bs: 'Ovdje primamo do {n} osoba. Pitajte na ulazu.',
    hr: 'Ovdje primamo do {n} osoba. Pitajte na ulazu.',
    sr: 'Ovde primamo do {n} osoba. Pitajte na ulazu.',
    ar: 'نستقبل هنا حتى {n} أشخاص. اسأل عند الباب.',
  },
  err_rate: {
    en: 'Too many tries from this phone. Please ask at the door.',
    bs: 'Previše pokušaja s ovog telefona. Pitajte na ulazu.',
    hr: 'Previše pokušaja s ovog mobitela. Pitajte na ulazu.',
    sr: 'Previše pokušaja sa ovog telefona. Pitajte na ulazu.',
    ar: 'محاولات كثيرة من هذا الهاتف. اسأل عند الباب.',
  },
  err_already: {
    en: 'This phone already has a place in the queue.',
    bs: 'Ovaj telefon već ima mjesto na listi.',
    hr: 'Ovaj mobitel već ima mjesto na listi.',
    sr: 'Ovaj telefon već ima mesto na listi.',
    ar: 'لهذا الهاتف دور في القائمة بالفعل.',
  },
  err_generic: {
    en: 'Something went wrong. Please try again, or ask at the door.',
    bs: 'Nešto nije u redu. Pokušajte ponovo ili pitajte na ulazu.',
    hr: 'Nešto nije u redu. Pokušajte ponovno ili pitajte na ulazu.',
    sr: 'Nešto nije u redu. Pokušajte ponovo ili pitajte na ulazu.',
    ar: 'حدث خطأ. حاول مرة أخرى أو اسأل عند الباب.',
  },

  // ---------------------------------------------------------------- your place
  your_place: { en: 'Your place', bs: 'Vaše mjesto', hr: 'Vaše mjesto', sr: 'Vaše mesto', ar: 'دورك' },
  ahead_0: { en: 'You are next', bs: 'Vi ste sljedeći', hr: 'Vi ste sljedeći', sr: 'Vi ste sledeći', ar: 'أنت التالي' },
  ahead_1: { en: '1 party ahead of you', bs: 'Ispred vas: 1', hr: 'Ispred vas: 1', sr: 'Ispred vas: 1', ar: 'أمامك مجموعة واحدة' },
  ahead_n: { en: '{n} parties ahead of you', bs: 'Ispred vas: {n}', hr: 'Ispred vas: {n}', sr: 'Ispred vas: {n}', ar: 'أمامك {n} مجموعات' },
  estimate: { en: 'About {n} min', bs: 'Oko {n} min', hr: 'Oko {n} min', sr: 'Oko {n} min', ar: 'حوالي {n} دقيقة' },
  estimate_soon: { en: 'Should be soon', bs: 'Uskoro', hr: 'Uskoro', sr: 'Uskoro', ar: 'قريبًا' },
  estimate_note: {
    en: 'An estimate, not a promise. It changes as tables free up.',
    bs: 'Procjena, ne obećanje. Mijenja se kako se stolovi oslobađaju.',
    hr: 'Procjena, ne obećanje. Mijenja se kako se stolovi oslobađaju.',
    sr: 'Procena, ne obećanje. Menja se kako se stolovi oslobađaju.',
    ar: 'تقدير وليس وعدًا. يتغير مع تفرّغ الطاولات.',
  },
  keep_open: {
    en: 'Keep this page open. It updates by itself and tells you the moment your table is ready.',
    bs: 'Ostavite ovu stranicu otvorenu. Sama se osvježava i javit će vam čim vaš sto bude spreman.',
    hr: 'Ostavite ovu stranicu otvorenu. Sama se osvježava i javit će vam čim vaš stol bude spreman.',
    sr: 'Ostavite ovu stranicu otvorenu. Sama se osvežava i javiće vam čim vaš sto bude spreman.',
    ar: 'أبقِ هذه الصفحة مفتوحة. تتحدث تلقائيًا وتخبرك فور جاهزية طاولتك.',
  },
  leave: { en: 'Leave the queue', bs: 'Napusti listu', hr: 'Napusti listu', sr: 'Napusti listu', ar: 'غادر القائمة' },
  leave_ask: {
    en: 'Leave the waitlist? You will lose your place.',
    bs: 'Napustiti listu čekanja? Izgubit ćete mjesto.',
    hr: 'Napustiti listu čekanja? Izgubit ćete mjesto.',
    sr: 'Napustiti listu čekanja? Izgubićete mesto.',
    ar: 'هل تغادر قائمة الانتظار؟ ستفقد دورك.',
  },
  leave_yes: { en: 'Yes, leave', bs: 'Da, napusti', hr: 'Da, napusti', sr: 'Da, napusti', ar: 'نعم، غادر' },
  leave_no: { en: 'Stay in the queue', bs: 'Ostani na listi', hr: 'Ostani na listi', sr: 'Ostani na listi', ar: 'ابقَ في القائمة' },

  // ---------------------------------------------------------------- called, and the ends
  ready: { en: 'Your table is ready', bs: 'Vaš sto je spreman', hr: 'Vaš stol je spreman', sr: 'Vaš sto je spreman', ar: 'طاولتك جاهزة' },
  ready_sub: {
    en: 'Please come to the host.',
    bs: 'Molimo javite se domaćinu.',
    hr: 'Molimo javite se domaćinu.',
    sr: 'Molimo javite se domaćinu.',
    ar: 'تفضّل بالحضور إلى المضيف.',
  },
  ready_hold: {
    en: 'We hold it for about {n} min.',
    bs: 'Držimo ga oko {n} min.',
    hr: 'Držimo ga oko {n} min.',
    sr: 'Držimo ga oko {n} min.',
    ar: 'نحتفظ بها حوالي {n} دقيقة.',
  },
  seated: { en: 'Enjoy your meal', bs: 'Prijatno', hr: 'Prijatno', sr: 'Prijatno', ar: 'بالهناء والشفاء' },
  seated_sub: { en: 'You have been seated.', bs: 'Smješteni ste.', hr: 'Smješteni ste.', sr: 'Smešteni ste.', ar: 'تم إجلاسك.' },
  left: { en: 'You left the waitlist', bs: 'Napustili ste listu čekanja', hr: 'Napustili ste listu čekanja', sr: 'Napustili ste listu čekanja', ar: 'غادرتَ قائمة الانتظار' },
  removed: {
    en: 'You are no longer on the waitlist.',
    bs: 'Više niste na listi čekanja.',
    hr: 'Više niste na listi čekanja.',
    sr: 'Više niste na listi čekanja.',
    ar: 'لم تعد في قائمة الانتظار.',
  },
  no_show: {
    en: 'We called you and you did not come, so your place went to the next party. You can join again.',
    bs: 'Zvali smo vas, a niste došli, pa je mjesto otišlo sljedećima. Možete se ponovo prijaviti.',
    hr: 'Zvali smo vas, a niste došli, pa je mjesto otišlo sljedećima. Možete se ponovno prijaviti.',
    sr: 'Zvali smo vas, a niste došli, pa je mesto otišlo sledećima. Možete se ponovo prijaviti.',
    ar: 'ناديناك ولم تحضر، فانتقل دورك إلى المجموعة التالية. يمكنك التسجيل من جديد.',
  },
  join_again: { en: 'Join again', bs: 'Prijavi se ponovo', hr: 'Prijavi se ponovno', sr: 'Prijavi se ponovo', ar: 'سجّل من جديد' },
  not_found: {
    en: 'We could not find your place. Entries are deleted after 24 hours, or when you leave.',
    bs: 'Ne možemo pronaći vaše mjesto. Unosi se brišu nakon 24 sata ili kad napustite listu.',
    hr: 'Ne možemo pronaći vaše mjesto. Unosi se brišu nakon 24 sata ili kad napustite listu.',
    sr: 'Ne možemo da pronađemo vaše mesto. Unosi se brišu posle 24 sata ili kad napustite listu.',
    ar: 'لم نجد دورك. تُحذف الإدخالات بعد 24 ساعة أو عند مغادرتك.',
  },
  live: { en: 'Updates by itself', bs: 'Osvježava se samo', hr: 'Osvježava se samo', sr: 'Osvežava se sama', ar: 'يتحدث تلقائيًا' },
} satisfies Record<string, Entry>;

export type WaitlistKey = keyof typeof WAITLIST_STRINGS;

/**
 * The language of the wording: the guest's app language, except that a phone set to Croatian
 * or Serbian that has not chosen a language on purpose reads its own (the app maps those
 * phones to Bosnian).
 */
export function wordingLocale(locale: Locale, deviceLanguage?: string, chosen?: boolean): WaitlistLocale {
  if (locale !== 'bs' || chosen) return locale;
  const device = (deviceLanguage ?? (typeof navigator !== 'undefined' ? navigator.language : '')).toLowerCase();
  if (/^hr(-|$)/.test(device)) return 'hr';
  if (/^sr(-|$)/.test(device)) return 'sr';
  return 'bs';
}

const hasChosenLanguage = (): boolean => {
  try { return localStorage.getItem(storageKey('lang')) !== null; } catch { return false; }
};

/** The word in `locale`, with `{n}` filled in; English when a locale is unknown. */
export function wt(key: WaitlistKey, locale: WaitlistLocale, vars?: Record<string, string | number>): string {
  const text = WAITLIST_STRINGS[key][locale] ?? WAITLIST_STRINGS[key].en;
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}

/** wt() in the guest's current wording language, re-rendering when it changes. */
export function useWaitlistT() {
  const locale = useLanguageStore((s) => s.locale);
  const wording = wordingLocale(locale, undefined, hasChosenLanguage());
  const say = useCallback((key: WaitlistKey, vars?: Record<string, string | number>) => wt(key, wording, vars), [wording]);
  return { say, wording };
}
