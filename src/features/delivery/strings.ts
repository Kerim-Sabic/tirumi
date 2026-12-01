/**
 * The words of the delivery screens, in English, Bosnian (standard Bosnian, ijekavian) and Arabic.
 *
 * A small typed dictionary like src/features/print-safety/strings.ts: a missing translation is a type error. The staff
 * screens follow the device's chosen language. WOLT, GLOVO and KORPA are brand names and are never translated; PHONE and
 * DELIVERY are. Nothing here says a delivery order is paid or collected: this version takes no money and issues no receipt.
 */
import { useCallback } from 'react';
import { useLanguageStore, type Locale } from '@/lib/i18n';

type Entry = Record<Locale, string>;

export const DELIVERY_STRINGS = {
  title: { en: 'Delivery orders', bs: 'Narudžbe za dostavu', ar: 'طلبات التوصيل' },
  intro: {
    en: 'Orders from Wolt, Glovo, Korpa and the phone, on the one kitchen screen. The platform takes the guest\'s payment and pays you later: nothing is paid here.',
    bs: 'Narudžbe sa Wolta, Glova, Korpe i telefona, na jednom ekranu kuhinje. Platformu plaća gost, a vama ona isplaćuje kasnije: ovdje se ništa ne naplaćuje.',
    ar: 'طلبات من Wolt وGlovo وKorpa والهاتف على شاشة مطبخ واحدة. المنصة تستلم دفع الضيف وتدفع لك لاحقًا: لا يُدفع أي شيء هنا.',
  },
  // ---- channels (brand names stay as they are)
  ch_wolt: { en: 'WOLT', bs: 'WOLT', ar: 'WOLT' },
  ch_glovo: { en: 'GLOVO', bs: 'GLOVO', ar: 'GLOVO' },
  ch_korpa: { en: 'KORPA', bs: 'KORPA', ar: 'KORPA' },
  ch_zapp: { en: 'ZAPP', bs: 'ZAPP', ar: 'ZAPP' },
  ch_phone: { en: 'PHONE', bs: 'TELEFON', ar: 'هاتف' },
  ch_other: { en: 'DELIVERY', bs: 'DOSTAVA', ar: 'توصيل' },
  // ---- the list
  none: {
    en: 'No delivery orders yet. No platform is connected in this version, so none arrive by themselves.',
    bs: 'Još nema narudžbi za dostavu. U ovoj verziji nijedna platforma nije povezana, pa narudžbe ne stižu same.',
    ar: 'لا توجد طلبات توصيل بعد. لا توجد منصة متصلة في هذا الإصدار، لذا لا تصل الطلبات تلقائيًا.',
  },
  off: {
    en: 'Delivery orders are switched off. An owner can switch them on under Admin → Setup → Features.',
    bs: 'Narudžbe za dostavu su isključene. Vlasnik ih može uključiti u Admin → Postavke → Funkcije.',
    ar: 'طلبات التوصيل متوقفة. يمكن للمالك تشغيلها من الإدارة ← الإعداد ← الميزات.',
  },
  open_n: { en: '{n} open', bs: '{n} otvoreno', ar: '{n} مفتوح' },
  ready_n: { en: '{n} ready', bs: '{n} spremno', ar: '{n} جاهز' },
  earlier: { en: 'Done today', bs: 'Završeno danas', ar: 'تم اليوم' },
  more: { en: 'Show details', bs: 'Prikaži detalje', ar: 'عرض التفاصيل' },
  less: { en: 'Hide details', bs: 'Sakrij detalje', ar: 'إخفاء التفاصيل' },
  at_time: { en: 'Pick-up {time}', bs: 'Preuzimanje {time}', ar: 'الاستلام {time}' },
  for_later: { en: 'For {time}. The kitchen gets it at {fire}.', bs: 'Za {time}. Kuhinja je dobija u {fire}.', ar: 'لـ {time}. يصل المطبخ في {fire}.' },
  own_delivery: { en: 'Delivered by the restaurant', bs: 'Dostavlja restoran', ar: 'يوصّله المطعم' },
  owed: { en: 'Owed by the platform', bs: 'Duguje platforma', ar: 'مستحق على المنصة' },
  total: { en: 'Order total', bs: 'Ukupno za narudžbu', ar: 'إجمالي الطلب' },
  owed_note: { en: 'Not collected: nothing is paid here.', bs: 'Nije naplaćeno: ovdje se ništa ne plaća.', ar: 'غير محصّل: لا يُدفع شيء هنا.' },
  platform_note: { en: 'Platform fee, tip and its own discount are not the restaurant\'s sale.', bs: 'Naknada platforme, napojnica i njen popust nisu prodaja restorana.', ar: 'رسوم المنصة والبقشيش وخصمها ليست من مبيعات المطعم.' },
  not_on_menu: { en: 'Not on your menu', bs: 'Nije na vašem meniju', ar: 'غير موجود في قائمتك' },
  // ---- states
  st_received: { en: 'Received', bs: 'Primljeno', ar: 'تم الاستلام' },
  st_scheduled: { en: 'Waiting for its time', bs: 'Čeka svoje vrijeme', ar: 'بانتظار موعده' },
  st_ordered_in_kitchen: { en: 'In the kitchen', bs: 'U kuhinji', ar: 'في المطبخ' },
  st_ready: { en: 'Ready for the courier', bs: 'Spremno za kurira', ar: 'جاهز للمندوب' },
  st_handed_over: { en: 'Handed over', bs: 'Predato', ar: 'تم التسليم' },
  st_cancelled_by_platform: { en: 'Cancelled by the platform', bs: 'Otkazala platforma', ar: 'ألغته المنصة' },
  st_cancelled: { en: 'Cancelled', bs: 'Otkazano', ar: 'أُلغي' },
  st_needs_attention: { en: 'Needs you', bs: 'Treba vas', ar: 'يحتاج انتباهك' },
  st_needs_mapping: { en: 'Not sent: dishes to match', bs: 'Nije poslano: treba povezati jela', ar: 'لم يُرسل: اربط الأطباق' },
  // ---- alarms: what happened, in one sentence
  at_unavailable: {
    en: '{what} is sold out or short. The order is in the kitchen anyway.',
    bs: '{what} je rasprodano ili ga nema dovoljno. Narudžba je ipak u kuhinji.',
    ar: '{what} نفد أو غير كافٍ. الطلب في المطبخ على أي حال.',
  },
  at_menu_only: {
    en: 'This restaurant shows its menu only. The order is in the kitchen anyway.',
    bs: 'Ovaj restoran trenutno samo prikazuje meni. Narudžba je ipak u kuhinji.',
    ar: 'هذا المطعم يعرض قائمته فقط. الطلب في المطبخ على أي حال.',
  },
  at_unmapped_lines: {
    en: '{what}: not on your menu. The kitchen note names them. Match them to dishes below.',
    bs: '{what}: nema na vašem meniju. Napomena za kuhinju ih navodi. Povežite ih s jelima ispod.',
    ar: '{what}: غير موجود في قائمتك. ملاحظة المطبخ تذكره. اربطه بأطباق أدناه.',
  },
  at_kitchen_failed: {
    en: 'The kitchen did not get this order. Try again, or cook it from the platform\'s own screen.',
    bs: 'Kuhinja nije dobila ovu narudžbu. Pokušajte ponovo ili je pripremite sa ekrana platforme.',
    ar: 'لم يستلم المطبخ هذا الطلب. حاول مرة أخرى أو حضّره من شاشة المنصة.',
  },
  at_invalid_lines: {
    en: 'Some lines could not be read. Use the platform\'s own screen for this order.',
    bs: 'Neke stavke se nisu mogle pročitati. Za ovu narudžbu koristite ekran platforme.',
    ar: 'تعذّرت قراءة بعض البنود. استخدم شاشة المنصة لهذا الطلب.',
  },
  at_changed_by_platform: {
    en: 'The platform changed this order after it arrived. Check it on the platform\'s screen.',
    bs: 'Platforma je promijenila narudžbu nakon što je stigla. Provjerite je na ekranu platforme.',
    ar: 'غيّرت المنصة هذا الطلب بعد وصوله. تحقق منه على شاشة المنصة.',
  },
  at_cancelled_by_platform: {
    en: 'Cancelled by the platform. What is already cooked is yours to decide.',
    bs: 'Otkazala je platforma. Šta je već skuhano, vi odlučujete.',
    ar: 'ألغته المنصة. ما تم طهيه بالفعل قرارك.',
  },
  at_cancelled_after_handover: {
    en: 'The platform cancelled it after it was handed over. Check any receipt and refund with your accountant.',
    bs: 'Platforma ga je otkazala nakon predaje. Račun i povrat provjerite s knjigovođom.',
    ar: 'ألغته المنصة بعد التسليم. راجع أي إيصال واسترداد مع المحاسب.',
  },
  alarm_title: { en: '{channel} order {code} needs you', bs: 'Narudžba {channel} {code} traži pažnju', ar: 'طلب {channel} {code} يحتاج انتباهك' },
  alarm_title_1: { en: '1 delivery order needs you', bs: 'Jedna narudžba za dostavu traži pažnju', ar: 'طلب توصيل واحد يحتاج انتباهك' },
  alarm_title_n: { en: '{n} delivery orders need you', bs: 'Narudžbi za dostavu koje traže pažnju: {n}', ar: 'طلبات التوصيل التي تحتاج انتباهك: {n}' },
  alarm_more: { en: 'and {n} more', bs: 'i još {n}', ar: 'و{n} أخرى' },
  open_list: { en: 'Open the list', bs: 'Otvori listu', ar: 'افتح القائمة' },
  // ---- actions
  ack: { en: 'Got it', bs: 'Vidjeli smo', ar: 'تم الاطلاع' },
  retry: { en: 'Send to the kitchen', bs: 'Pošalji u kuhinju', ar: 'أرسل إلى المطبخ' },
  handover: { en: 'Handed to the courier', bs: 'Predano kuriru', ar: 'سُلّم للمندوب' },
  handover_wait: { en: 'Waiting for the kitchen to mark it ready', bs: 'Čeka da kuhinja označi spremno', ar: 'بانتظار أن يعلّمه المطبخ جاهزًا' },
  handover_note: { en: 'Only records that the courier has the bag. No payment, no receipt.', bs: 'Samo bilježi da kurir ima vreću. Bez naplate i bez računa.', ar: 'يسجّل فقط أن المندوب استلم الطلب. بلا دفع وبلا إيصال.' },
  map_title: { en: 'Match to a dish', bs: 'Poveži s jelom', ar: 'اربطه بطبق' },
  map_pick: { en: 'Pick a dish', bs: 'Izaberite jelo', ar: 'اختر طبقًا' },
  map_save: { en: 'Match', bs: 'Poveži', ar: 'اربط' },
  map_note: { en: 'The match is remembered for this platform. Dishes are never matched by name.', bs: 'Veza se pamti za ovu platformu. Jela se nikad ne povezuju po imenu.', ar: 'يُحفظ الربط لهذه المنصة. لا تُربط الأطباق بالاسم أبدًا.' },
  saving: { en: 'Saving…', bs: 'Spremanje…', ar: 'جارٍ الحفظ…' },
  failed: { en: 'That did not work. Try again.', bs: 'Nije uspjelo. Pokušajte ponovo.', ar: 'لم ينجح ذلك. حاول مرة أخرى.' },
  loading: { en: 'Loading…', bs: 'Učitavanje…', ar: 'جارٍ التحميل…' },
  waiter_link: { en: 'Delivery', bs: 'Dostava', ar: 'توصيل' },
  waiter_link_aria: { en: 'Delivery orders: {open} open, {attention} need you', bs: 'Narudžbe za dostavu: {open} otvoreno, {attention} traži pažnju', ar: 'طلبات التوصيل: {open} مفتوح، {attention} تحتاج انتباهك' },
  // ---- admin
  admin_switch: { en: 'Switch delivery orders on or off under Setup → Features.', bs: 'Dostavu uključite ili isključite u Postavke → Funkcije.', ar: 'شغّل طلبات التوصيل أو أوقفها من الإعداد ← الميزات.' },
  admin_features: { en: 'Open Features', bs: 'Otvori Funkcije', ar: 'افتح الميزات' },
  // ---- reports
  rep_title: { en: 'Delivery by channel', bs: 'Dostava po kanalu', ar: 'التوصيل حسب القناة' },
  rep_owed: { en: 'Owed by platforms (not collected)', bs: 'Duguju platforme (nije naplaćeno)', ar: 'مستحق على المنصات (غير محصّل)' },
  rep_note: {
    en: 'The products at the platform\'s prices less your own discounts. Not money received: no payout is recorded here, and this is not a fiscal document.',
    bs: 'Proizvodi po cijenama platforme umanjeni za vaše popuste. To nije primljen novac: isplate se ovdje ne bilježe, a ovo nije fiskalni dokument.',
    ar: 'المنتجات بأسعار المنصة بعد خصوماتك. ليست أموالًا مستلمة: لا تُسجَّل دفعات هنا، وهذه ليست وثيقة ضريبية.',
  },
  rep_total: { en: 'Order total', bs: 'Ukupno za narudžbe', ar: 'إجمالي الطلبات' },
  rep_orders: { en: 'Orders', bs: 'Narudžbe', ar: 'الطلبات' },
  rep_products: { en: 'Products', bs: 'Proizvodi', ar: 'المنتجات' },
  rep_discounts: { en: 'Your discounts', bs: 'Vaši popusti', ar: 'خصوماتك' },
  rep_cancelled: { en: 'Cancelled by platform', bs: 'Otkazala platforma', ar: 'ألغتها المنصة' },
  rep_attention: { en: 'Still need you', bs: 'Još traže pažnju', ar: 'لا تزال تحتاج انتباهك' },
  rep_empty: { en: 'No delivery orders in this period.', bs: 'Nema narudžbi za dostavu u ovom periodu.', ar: 'لا توجد طلبات توصيل في هذه الفترة.' },
} satisfies Record<string, Entry>;

export type DeliveryKey = keyof typeof DELIVERY_STRINGS;

/** The word in `locale`, `{name}` filled in; English when a locale is unknown. */
export function dt(locale: Locale, key: DeliveryKey, vars?: Record<string, string | number>): string {
  const text = DELIVERY_STRINGS[key][locale] ?? DELIVERY_STRINGS[key].en;
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}

/** The channel's word in `locale`: WOLT, GLOVO and KORPA as they are, PHONE and DELIVERY in the language. */
export function channelText(locale: Locale, channel: string): string {
  const key = `ch_${['wolt', 'glovo', 'korpa', 'zapp', 'phone'].includes(channel) ? channel : 'other'}` as DeliveryKey;
  return dt(locale, key);
}

/** dt() in the device's current language, re-rendering when it changes. */
export function useDeliveryText() {
  const locale = useLanguageStore((s) => s.locale);
  const say = useCallback((key: DeliveryKey, vars?: Record<string, string | number>) => dt(locale, key, vars), [locale]);
  const channel = useCallback((c: string) => channelText(locale, c), [locale]);
  return { say, channel, locale, dir: locale === 'ar' ? ('rtl' as const) : ('ltr' as const) };
}
