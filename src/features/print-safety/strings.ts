/**
 * The words of Print safety, in English, Bosnian (standard Bosnian, ijekavian) and Arabic.
 *
 * Kept here, not in src/lib/i18n.ts, so this feature never edits the shared dictionary. The staff screens are English
 * by default (src/lib/i18n.ts isStaffPath); these strings follow the device's chosen language, so a phone set to Bosnian
 * reads the alert in Bosnian. The lock-screen alert is English (supabase/functions/_shared/print-alert.ts).
 */
import { useCallback } from 'react';
import { useLanguageStore, type Locale } from '@/lib/i18n';

type Entry = Record<Locale, string>;

export const PRINT_STRINGS = {
  // ---- the alert
  alert_title: {
    en: 'Ticket for table {table} did not print',
    bs: 'Tiket za sto {table} nije odštampan',
    ar: 'لم تتم طباعة تذكرة الطاولة {table}',
  },
  alert_title_no_table: { en: 'A ticket did not print', bs: 'Tiket nije odštampan', ar: 'لم تتم طباعة إحدى التذاكر' },
  /** A take-away order: its order code, then the guest's name and collection time: "Pickup order 047 (Amra, 12:30) did not print". */
  alert_title_pickup: {
    en: 'Pickup order {ref} did not print',
    bs: 'Narudžba za preuzimanje {ref} nije odštampana',
    ar: 'لم تتم طباعة طلب الاستلام {ref}',
  },
  alert_title_pickup_bare: { en: 'A pickup order did not print', bs: 'Narudžba za preuzimanje nije odštampana', ar: 'لم تتم طباعة طلب استلام' },
  pickup_asap: { en: 'ASAP', bs: 'što prije', ar: 'في أقرب وقت' },
  alert_order: { en: 'Order {code}', bs: 'Narudžba {code}', ar: 'الطلب {code}' },
  station_kitchen: { en: 'Kitchen', bs: 'Kuhinja', ar: 'المطبخ' },
  station_bar: { en: 'Bar', bs: 'Šank', ar: 'البار' },
  advice_printer_error: {
    en: 'The {station} printer reported a problem. Reprint it, or mark it handled.',
    bs: 'Štampač ({station}) je javio problem. Ponovo štampajte ili označite kao riješeno.',
    ar: 'أبلغت طابعة {station} عن مشكلة. أعد الطباعة أو علّمها كمعالَجة.',
  },
  advice_no_printer: {
    en: 'The {station} printer is offline. Reprint when it is back, or cook from the screen.',
    bs: 'Štampač ({station}) nije na mreži. Ponovo štampajte kad se vrati ili pripremajte sa ekrana.',
    ar: 'طابعة {station} غير متصلة. أعد الطباعة عند عودتها أو حضّر الطلب من الشاشة.',
  },
  advice_no_ack: {
    en: 'The {station} printer took it but did not confirm. It may have printed: look before you reprint.',
    bs: 'Štampač ({station}) je preuzeo tiket, ali nije potvrdio. Možda je odštampan: provjerite prije ponovne štampe.',
    ar: 'استلمت طابعة {station} التذكرة ولم تؤكد الطباعة. ربما طُبعت: تحقق قبل إعادة الطباعة.',
  },
  reprint: { en: 'Reprint', bs: 'Ponovo štampaj', ar: 'إعادة الطباعة' },
  reprinting: { en: 'Reprinting…', bs: 'Ponovna štampa…', ar: 'جارٍ إعادة الطباعة…' },
  mark_handled: { en: 'Mark handled', bs: 'Označi kao riješeno', ar: 'علّمها كمعالَجة' },
  more_alerts: { en: 'and {n} more', bs: 'i još {n}', ar: 'و{n} أخرى' },
  action_failed: { en: 'That did not work. Try again.', bs: 'Nije uspjelo. Pokušajte ponovo.', ar: 'لم ينجح ذلك. حاول مرة أخرى.' },
  reprint_sent: { en: 'Reprint sent', bs: 'Ponovna štampa poslana', ar: 'أُرسلت إعادة الطباعة' },
  already_printing: { en: 'It is already on its way to the printer', bs: 'Već je na putu do štampača', ar: 'إنها في طريقها إلى الطابعة' },
  sound_off: { en: 'Sound is off on this screen', bs: 'Zvuk je isključen na ovom ekranu', ar: 'الصوت مغلق على هذه الشاشة' },

  // ---- a printer that is not there
  offline_notice: { en: '{printer} is offline.', bs: '{printer} nije na mreži.', ar: '{printer} غير متصلة.' },
  offline_to_fallback: {
    en: '{printer} is offline. Tickets go to {fallback}.',
    bs: '{printer} nije na mreži. Tiketi idu na {fallback}.',
    ar: '{printer} غير متصلة. تذهب التذاكر إلى {fallback}.',
  },
  offline_waits: {
    en: '{printer} is offline. Tickets wait; you will be told if one does not print.',
    bs: '{printer} nije na mreži. Tiketi čekaju; bit ćete obaviješteni ako neki ne bude odštampan.',
    ar: '{printer} غير متصلة. تنتظر التذاكر وسيتم إعلامك إن لم تُطبع إحداها.',
  },

  // ---- the admin page
  page_title: { en: 'Print safety', bs: 'Sigurnost štampe', ar: 'أمان الطباعة' },
  page_intro: {
    en: 'Every kitchen and bar ticket is tracked. When a printer cannot print, tirumi retries, moves the ticket to a fallback printer if you set one, and always tells staff.',
    bs: 'Svaki tiket za kuhinju i šank se prati. Kad štampač ne može štampati, tirumi ponovo pokušava, premješta tiket na rezervni štampač ako ga postavite i uvijek obavijesti osoblje.',
    ar: 'تُتابَع كل تذكرة للمطبخ والبار. عندما لا تستطيع الطابعة الطباعة، يعيد tirumi المحاولة وينقل التذكرة إلى طابعة بديلة إن حددتها، ويُعلم الموظفين دائمًا.',
  },
  section_attention: { en: 'Needs attention', bs: 'Traži pažnju', ar: 'يحتاج إلى انتباه' },
  nothing_needs_you: { en: 'Every ticket printed. Nothing needs you.', bs: 'Svi tiketi su odštampani. Ništa ne traži vašu pažnju.', ar: 'طُبعت كل التذاكر. لا شيء يحتاج إليك.' },
  section_printers: { en: 'Printers', bs: 'Štampači', ar: 'الطابعات' },
  no_printers: {
    en: 'No network printer yet. Add one under Printing; tablets that print tickets are not watched here.',
    bs: 'Još nema mrežnog štampača. Dodajte ga u dijelu Štampanje; tableti koji štampaju tikete se ovdje ne prate.',
    ar: 'لا توجد طابعة شبكية بعد. أضف واحدة من قسم الطباعة؛ الأجهزة اللوحية التي تطبع التذاكر لا تُراقَب هنا.',
  },
  health_online: { en: 'Online', bs: 'Na mreži', ar: 'متصلة' },
  health_offline: { en: 'Offline', bs: 'Nije na mreži', ar: 'غير متصلة' },
  health_off: { en: 'Switched off', bs: 'Isključen', ar: 'متوقفة' },
  health_never: { en: 'Never connected', bs: 'Nikad povezan', ar: 'لم تتصل أبدًا' },
  last_seen: { en: 'Last seen {when}', bs: 'Posljednji put viđen {when}', ar: 'آخر ظهور {when}' },
  last_success: { en: 'Last printed {when}', bs: 'Posljednja štampa {when}', ar: 'آخر طباعة {when}' },
  nothing_printed: { en: 'Nothing printed yet', bs: 'Još ništa nije odštampano', ar: 'لم تُطبع أي تذكرة بعد' },
  failed_today: { en: 'Failed today: {n}', bs: 'Neuspjelo danas: {n}', ar: 'فشل اليوم: {n}' },
  waiting_n: { en: '{n} waiting', bs: '{n} čeka', ar: '{n} بالانتظار' },
  ago_now: { en: 'just now', bs: 'upravo sada', ar: 'الآن' },
  ago_min: { en: '{n} min ago', bs: 'prije {n} min', ar: 'قبل {n} د' },
  ago_hours: { en: '{n} h ago', bs: 'prije {n} h', ar: 'قبل {n} س' },
  test_page: { en: 'Print test page', bs: 'Štampaj probnu stranicu', ar: 'اطبع صفحة تجريبية' },
  test_sent: {
    en: 'Test page requested. It prints within a few seconds.',
    bs: 'Probna stranica je zatražena. Štampa se za nekoliko sekundi.',
    ar: 'طُلبت الصفحة التجريبية. ستُطبع خلال ثوانٍ.',
  },
  section_stations: { en: 'If a printer fails', bs: 'Ako štampač zakaže', ar: 'إذا تعطلت الطابعة' },
  fallback_label: { en: 'Fallback printer', bs: 'Rezervni štampač', ar: 'الطابعة البديلة' },
  fallback_none: { en: 'None: staff are alerted', bs: 'Nijedan: osoblje se obavještava', ar: 'لا شيء: يُنبَّه الموظفون' },
  fallback_hint: {
    en: 'After the retries, the ticket moves to this printer, once. A ticket that may already have printed is never moved.',
    bs: 'Nakon ponovnih pokušaja tiket se jednom premješta na ovaj štampač. Tiket koji je možda već odštampan se nikad ne premješta.',
    ar: 'بعد إعادة المحاولات تنتقل التذكرة إلى هذه الطابعة مرة واحدة. التذكرة التي ربما طُبعت لا تُنقل أبدًا.',
  },
  batch_label: { en: 'Batching window', bs: 'Prozor grupisanja', ar: 'نافذة التجميع' },
  batch_off: { en: 'Off: each order prints at once', bs: 'Isključeno: svaka narudžba se štampa odmah', ar: 'متوقف: تُطبع كل طلبية فورًا' },
  batch_seconds: { en: '{n} seconds', bs: '{n} sekundi', ar: '{n} ثانية' },
  batch_hint: {
    en: 'Orders for this station that arrive within the window print as one ticket. The board shows them at once; only the paper waits.',
    bs: 'Narudžbe za ovu stanicu koje stignu unutar prozora štampaju se kao jedan tiket. Ekran ih prikazuje odmah; čeka samo papir.',
    ar: 'الطلبات الواردة لهذه المحطة خلال النافذة تُطبع في تذكرة واحدة. تعرضها الشاشة فورًا؛ الورق وحده ينتظر.',
  },
  ack_label: { en: 'Wait for the printer to confirm', bs: 'Čekanje potvrde štampača', ar: 'انتظار تأكيد الطابعة' },
  ack_hint: {
    en: 'A ticket sent and not confirmed within this time counts as failed.',
    bs: 'Tiket koji je poslan, a nije potvrđen u ovom roku, smatra se neuspjelim.',
    ar: 'التذكرة المرسلة التي لا تُؤكَّد خلال هذه المدة تُعدّ فاشلة.',
  },
  retries_label: { en: 'Retries before the fallback', bs: 'Ponovni pokušaji prije rezervnog štampača', ar: 'إعادة المحاولات قبل البديلة' },
  retries_hint: {
    en: 'Only for a failure the printer itself reported. 15 seconds, then 45, then longer.',
    bs: 'Samo za grešku koju je štampač sam prijavio. Prvo 15 sekundi, zatim 45, pa duže.',
    ar: 'فقط للأخطاء التي أبلغت عنها الطابعة نفسها. 15 ثانية ثم 45 ثم أطول.',
  },
  save: { en: 'Save', bs: 'Sačuvaj', ar: 'حفظ' },
  saved: { en: 'Saved', bs: 'Sačuvano', ar: 'تم الحفظ' },
  station_no_printer: {
    en: 'No network printer for this station.',
    bs: 'Nema mrežnog štampača za ovu stanicu.',
    ar: 'لا توجد طابعة شبكية لهذه المحطة.',
  },
  how_title: { en: 'What happens when a printer dies', bs: 'Šta se desi kad štampač prestane raditi', ar: 'ماذا يحدث عندما تتعطل الطابعة' },
  how_1: {
    en: 'A ticket the printer does not confirm, or that no printer is online for, fails after the wait above.',
    bs: 'Tiket koji štampač ne potvrdi, ili za koji nema štampača na mreži, nakon gornjeg roka postaje neuspjeo.',
    ar: 'التذكرة التي لا تؤكدها الطابعة، أو التي لا توجد طابعة متصلة لها، تفشل بعد المدة أعلاه.',
  },
  how_2: {
    en: 'If the printer said it failed, it is retried. Then the fallback printer takes it, if you set one.',
    bs: 'Ako je štampač javio grešku, pokušava se ponovo. Zatim ga preuzima rezervni štampač, ako ga postavite.',
    ar: 'إذا أبلغت الطابعة عن الفشل تُعاد المحاولة. ثم تأخذها الطابعة البديلة إن حددتها.',
  },
  how_3: {
    en: 'If nothing prints it, every kitchen, waiter and manager screen shows an alert with a sound until someone reprints or marks it handled.',
    bs: 'Ako ga ništa ne odštampa, svaki ekran kuhinje, konobara i menadžera prikazuje upozorenje sa zvukom dok ga neko ponovo ne odštampa ili označi kao riješeno.',
    ar: 'إذا لم يطبعها شيء، تعرض كل شاشة للمطبخ والنادل والمدير تنبيهًا بصوت حتى يعيد أحدهم الطباعة أو يعلّمها كمعالَجة.',
  },

  // ---- the dashboard card
  card_title: { en: 'Tickets that did not print today', bs: 'Tiketi koji danas nisu odštampani', ar: 'تذاكر لم تُطبع اليوم' },
  card_none: { en: 'None today', bs: 'Nijedan danas', ar: 'لا شيء اليوم' },
  card_open: { en: '{n} still need you', bs: '{n} još traži vašu pažnju', ar: '{n} ما زالت تحتاج إليك' },
  card_all_done: { en: 'All handled', bs: 'Sve je riješeno', ar: 'تمت معالجة الكل' },
  card_open_page: { en: 'Open print safety', bs: 'Otvori sigurnost štampe', ar: 'افتح أمان الطباعة' },
  card_printed: { en: '{n} tickets printed today', bs: 'Danas odštampano tiketa: {n}', ar: 'طُبعت اليوم {n} تذكرة' },
} satisfies Record<string, Entry>;

export type PrintStringKey = keyof typeof PRINT_STRINGS;

/** "{table}" and friends. A missing value is left as it is, so a typo shows. */
export function fill(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in params ? String(params[key]) : whole));
}

export function printText(locale: Locale, key: PrintStringKey, params?: Record<string, string | number>): string {
  const entry: Entry = PRINT_STRINGS[key];
  return fill(entry[locale] ?? entry.en, params);
}

/** `say('reprint')` in the device's language. */
export function usePrintText(): { say: (key: PrintStringKey, params?: Record<string, string | number>) => string; locale: Locale; dir: 'rtl' | 'ltr' } {
  const locale = useLanguageStore((s) => s.locale);
  const say = useCallback((key: PrintStringKey, params?: Record<string, string | number>) => printText(locale, key, params), [locale]);
  return { say, locale, dir: locale === 'ar' ? 'rtl' : 'ltr' };
}

/** "just now", "4 min ago", "2 h ago": for a last-seen or last-printed time. */
export function agoText(say: (key: PrintStringKey, params?: Record<string, string | number>) => string, minutes: number | null): string {
  if (minutes === null) return '';
  if (minutes < 1) return say('ago_now');
  if (minutes < 120) return say('ago_min', { n: minutes });
  return say('ago_hours', { n: Math.floor(minutes / 60) });
}
