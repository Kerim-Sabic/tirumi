/**
 * The take-away screens' words for guests, in the three languages a pack
 * speaks. A small typed dictionary, like src/features/menu-time/strings.ts:
 * a missing translation is a type error. Staff and admin screens are in
 * English, like the rest of the staff app.
 *
 * Bosnian is standard Bosnian (ijekavian). Times are "HH:MM" in Latin digits.
 * Payment is at pickup, in cash or by card on the restaurant's terminal: the
 * app never takes a card payment, and no sentence here says it does.
 */
import { useCallback } from 'react';
import { useLanguageStore, type Locale } from '@/lib/i18n';
import type { PickupErrorKey } from './model';

type Entry = Record<Locale, string>;

export const PICKUP_STRINGS = {
  title: { en: 'Take away', bs: 'Za ponijeti', ar: 'طلب سفري' },
  /** Under the title: how it works, in one line. */
  intro: {
    en: 'Order now, collect at the counter, pay when you pick it up.',
    bs: 'Naručite sada, preuzmite na šanku, platite pri preuzimanju.',
    ar: 'اطلب الآن، واستلم من الكاونتر، وادفع عند الاستلام.',
  },
  /** The link from the menu and the website. */
  entry: { en: 'Order to take away', bs: 'Naruči za ponijeti', ar: 'اطلب سفري' },
  entry_sub: { en: 'Pick a time, pay when you collect', bs: 'Izaberite vrijeme, platite pri preuzimanju', ar: 'اختر الوقت وادفع عند الاستلام' },
  ready_in: { en: 'Ready in about {n} min', bs: 'Gotovo za oko {n} min', ar: 'جاهز خلال {n} دقيقة تقريبًا' },
  next_time: { en: 'Next pickup time {time}', bs: 'Prvo slobodno vrijeme {time}', ar: 'أقرب وقت للاستلام {time}' },
  closed_today: { en: 'No more pickup times today.', bs: 'Danas više nema termina za preuzimanje.', ar: 'لا توجد أوقات استلام أخرى اليوم.' },
  off: { en: 'This restaurant does not take take-away orders here.', bs: 'Ovaj restoran ovdje ne prima narudžbe za ponijeti.', ar: 'هذا المطعم لا يستقبل طلبات السفري هنا.' },
  paused: {
    en: 'Not taking take-away orders until {time}. You can still look at the menu.',
    bs: 'Narudžbe za ponijeti ne primamo do {time}. Meni i dalje možete pregledati.',
    ar: 'لا نستقبل طلبات السفري حتى الساعة {time}. يمكنك تصفح القائمة.',
  },
  all_dishes: { en: 'Menu', bs: 'Meni', ar: 'القائمة' },
  add: { en: 'Add', bs: 'Dodaj', ar: 'أضف' },
  sold_out: { en: 'Sold out', bs: 'Rasprodano', ar: 'نفد' },
  view_order: { en: 'View order', bs: 'Pregled narudžbe', ar: 'عرض الطلب' },
  items_n: { en: '{n} items', bs: 'Stavki: {n}', ar: '{n} أصناف' },
  item_1: { en: '1 item', bs: '1 stavka', ar: 'صنف واحد' },

  // ---------------------------------------------------------------- checkout
  your_order: { en: 'Your order', bs: 'Vaša narudžba', ar: 'طلبك' },
  empty: { en: 'Nothing in your order yet.', bs: 'Narudžba je još prazna.', ar: 'طلبك فارغ حتى الآن.' },
  back_to_menu: { en: 'Back to the menu', bs: 'Nazad na meni', ar: 'العودة إلى القائمة' },
  add_more: { en: 'Add more', bs: 'Dodaj još', ar: 'أضف المزيد' },
  when: { en: 'When will you collect it?', bs: 'Kada ćete preuzeti?', ar: 'متى ستستلم طلبك؟' },
  asap: { en: 'As soon as possible', bs: 'Što prije', ar: 'في أقرب وقت' },
  asap_sub: { en: 'Ready at about {time}', bs: 'Gotovo oko {time}', ar: 'جاهز حوالي الساعة {time}' },
  asap_off: { en: 'Not available right now', bs: 'Trenutno nije moguće', ar: 'غير متاح الآن' },
  pick_time: { en: 'Pick a time', bs: 'Izaberite vrijeme', ar: 'اختر وقتًا' },
  full: { en: 'Full', bs: 'Popunjeno', ar: 'ممتلئ' },
  day_today: { en: 'Today', bs: 'Danas', ar: 'اليوم' },
  day_tomorrow: { en: 'Tomorrow', bs: 'Sutra', ar: 'غدًا' },
  pick_day: { en: 'Day', bs: 'Dan', ar: 'اليوم' },
  no_slots_day: { en: 'No pickup times left on this day.', bs: 'Za ovaj dan nema slobodnih termina.', ar: 'لا توجد أوقات استلام متاحة في هذا اليوم.' },
  no_slots: { en: 'No pickup times left today.', bs: 'Danas više nema slobodnih termina.', ar: 'لم تعد هناك أوقات استلام متاحة اليوم.' },
  your_details: { en: 'Your name and number', bs: 'Vaše ime i broj', ar: 'اسمك ورقمك' },
  name: { en: 'Name', bs: 'Ime', ar: 'الاسم' },
  name_hint: { en: 'We call it out at the counter', bs: 'Prozvat ćemo ga na šanku', ar: 'سننادي به عند الكاونتر' },
  phone: { en: 'Phone', bs: 'Telefon', ar: 'الهاتف' },
  phone_optional: { en: 'Phone (optional)', bs: 'Telefon (nije obavezno)', ar: 'الهاتف (اختياري)' },
  phone_hint: { en: 'Only if we need to reach you about this order', bs: 'Samo ako vas trebamo kontaktirati zbog ove narudžbe', ar: 'فقط إذا احتجنا للتواصل معك بشأن هذا الطلب' },
  privacy: {
    en: 'Your name and number are used only for this order and deleted after 90 days.',
    bs: 'Vaše ime i broj koristimo samo za ovu narudžbu i brišemo ih nakon 90 dana.',
    ar: 'نستخدم اسمك ورقمك لهذا الطلب فقط ونحذفهما بعد 90 يومًا.',
  },
  pay_at_pickup: { en: 'Pay when you collect', bs: 'Plaćate pri preuzimanju', ar: 'الدفع عند الاستلام' },
  pay_at_pickup_sub: { en: 'Cash or card at the counter.', bs: 'Gotovinom ili karticom na šanku.', ar: 'نقدًا أو بالبطاقة عند الكاونتر.' },
  total: { en: 'Total', bs: 'Ukupno', ar: 'المجموع' },
  confirm: { en: 'Place order · {total}', bs: 'Naruči · {total}', ar: 'أرسل الطلب · {total}' },
  sending: { en: 'Sending…', bs: 'Šaljemo…', ar: 'جارٍ الإرسال…' },
  missing_time: { en: 'Choose when you will collect it.', bs: 'Izaberite kada ćete preuzeti.', ar: 'اختر وقت الاستلام.' },
  missing_name: { en: 'Add your name.', bs: 'Upišite ime.', ar: 'أضف اسمك.' },
  missing_phone: { en: 'Check the phone number.', bs: 'Provjerite broj telefona.', ar: 'تحقق من رقم الهاتف.' },

  // ---------------------------------------------------------------- errors
  err_off: { en: 'Take-away is switched off right now.', bs: 'Narudžbe za ponijeti su trenutno isključene.', ar: 'طلبات السفري متوقفة الآن.' },
  err_paused: { en: 'Not taking take-away orders until {time}.', bs: 'Ne primamo narudžbe za ponijeti do {time}.', ar: 'لا نستقبل طلبات السفري حتى الساعة {time}.' },
  err_full: { en: '{time} just filled up. Pick another time.', bs: 'Termin {time} se upravo popunio. Izaberite drugo vrijeme.', ar: 'امتلأ موعد {time} للتو. اختر وقتًا آخر.' },
  err_slot: { en: 'That time is no longer available. Pick another one.', bs: 'To vrijeme više nije dostupno. Izaberite drugo.', ar: 'هذا الوقت لم يعد متاحًا. اختر وقتًا آخر.' },
  err_name: { en: 'Add your name.', bs: 'Upišite ime.', ar: 'أضف اسمك.' },
  err_phone: { en: 'Check the phone number.', bs: 'Provjerite broj telefona.', ar: 'تحقق من رقم الهاتف.' },
  err_too_many: {
    en: 'You already have 3 open orders. Collect one first, or call the restaurant.',
    bs: 'Već imate 3 otvorene narudžbe. Prvo preuzmite jednu ili nazovite restoran.',
    ar: 'لديك بالفعل 3 طلبات مفتوحة. استلم أحدها أولًا أو اتصل بالمطعم.',
  },
  err_unavailable: { en: 'Something in your order just sold out. It is marked below.', bs: 'Nešto iz narudžbe je upravo rasprodano. Označeno je ispod.', ar: 'نفد صنف من طلبك للتو. تجده مُعلَّمًا أدناه.' },
  err_prices: { en: 'A price changed. Check the total and send again.', bs: 'Cijena se promijenila. Provjerite ukupno i pošaljite ponovo.', ar: 'تغيّر سعر. تحقق من المجموع وأرسل مرة أخرى.' },
  err_ordering_paused: { en: 'The kitchen is not taking orders right now.', bs: 'Kuhinja trenutno ne prima narudžbe.', ar: 'المطبخ لا يستقبل الطلبات الآن.' },
  err_generic: { en: 'The order did not go through. Try again.', bs: 'Narudžba nije poslana. Pokušajte ponovo.', ar: 'لم يتم إرسال الطلب. حاول مرة أخرى.' },

  // ---------------------------------------------------------------- status
  order_number: { en: 'Order number', bs: 'Broj narudžbe', ar: 'رقم الطلب' },
  show_number: { en: 'Show this number at the counter', bs: 'Pokažite ovaj broj na šanku', ar: 'أظهر هذا الرقم عند الكاونتر' },
  st_received: { en: 'Received', bs: 'Primljeno', ar: 'تم الاستلام' },
  st_preparing: { en: 'Preparing', bs: 'Priprema se', ar: 'قيد التحضير' },
  st_ready: { en: 'Ready for pickup', bs: 'Spremno za preuzimanje', ar: 'جاهز للاستلام' },
  st_collected: { en: 'Collected', bs: 'Preuzeto', ar: 'تم الاستلام' },
  st_cancelled: { en: 'Cancelled', bs: 'Otkazano', ar: 'أُلغي' },
  head_received: { en: 'We have your order', bs: 'Primili smo narudžbu', ar: 'وصلنا طلبك' },
  head_scheduled: { en: 'We start it in time for {time}', bs: 'Počinjemo na vrijeme za {time}', ar: 'سنبدأ تحضيره في الوقت المناسب لـ {time}' },
  head_preparing: { en: 'Your order is being prepared', bs: 'Vaša narudžba se priprema', ar: 'طلبك قيد التحضير' },
  head_ready: { en: 'Ready! Come to the counter', bs: 'Spremno! Dođite na šanak', ar: 'جاهز! تعال إلى الكاونتر' },
  head_collected: { en: 'Enjoy your meal', bs: 'Prijatno', ar: 'بالهناء والشفاء' },
  head_cancelled: { en: 'This order was cancelled', bs: 'Ova narudžba je otkazana', ar: 'أُلغي هذا الطلب' },
  cancelled_sub: { en: 'Call the restaurant if you did not expect this.', bs: 'Nazovite restoran ako ovo niste očekivali.', ar: 'اتصل بالمطعم إذا لم تتوقع ذلك.' },
  pickup_at: { en: 'Pickup at {time}', bs: 'Preuzimanje u {time}', ar: 'الاستلام الساعة {time}' },
  pickup_asap: { en: 'As soon as possible, about {time}', bs: 'Što prije, oko {time}', ar: 'في أقرب وقت، حوالي الساعة {time}' },
  to_pay: { en: 'To pay at pickup', bs: 'Za platiti pri preuzimanju', ar: 'المبلغ المستحق عند الاستلام' },
  paid: { en: 'Paid', bs: 'Plaćeno', ar: 'مدفوع' },
  live: { en: 'This page updates by itself.', bs: 'Ova stranica se sama osvježava.', ar: 'تتحدث هذه الصفحة تلقائيًا.' },
  keep_link: { en: 'Keep this page open, or save its link.', bs: 'Ostavite ovu stranicu otvorenu ili sačuvajte link.', ar: 'أبقِ هذه الصفحة مفتوحة أو احفظ رابطها.' },
  not_found: { en: 'We could not find this order.', bs: 'Ne možemo pronaći ovu narudžbu.', ar: 'لم نتمكن من العثور على هذا الطلب.' },
  new_order: { en: 'New take-away order', bs: 'Nova narudžba za ponijeti', ar: 'طلب سفري جديد' },
} satisfies Record<string, Entry>;

export type PickupKey = keyof typeof PICKUP_STRINGS;

// Every error key has its sentence (a type error otherwise).
const _errors: Record<PickupErrorKey, Entry> = PICKUP_STRINGS;
void _errors;

/** The word in `locale`, with `{name}` filled in; English when a locale is unknown. */
export function pt(key: PickupKey, locale: Locale, vars?: Record<string, string | number>): string {
  const text = PICKUP_STRINGS[key][locale] ?? PICKUP_STRINGS[key].en;
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}

/** pt() in the guest's current language, re-rendering when it changes. */
export function usePickupT() {
  const locale = useLanguageStore((s) => s.locale);
  return useCallback((key: PickupKey, vars?: Record<string, string | number>) => pt(key, locale, vars), [locale]);
}
