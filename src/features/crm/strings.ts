/**
 * The guest-facing words of the guest card (workstream C). Kept here, not in
 * src/lib/i18n.ts, so this branch never edits the shared dictionary.
 * Bosnian is standard Bosnian (ijekavian; kafa, sedmica, hiljada, uslovi).
 * Wording about data and consent is a draft until a lawyer has reviewed it
 * (crm-research.md 6.5, [LAWYER]); the screens say so where it is shown.
 */
import { useCallback } from 'react';
import { useLanguageStore, type Locale } from '@/lib/i18n';

type Entry = Record<Locale, string>;

export const CRM_STRINGS = {
  // The join card
  join_title: { en: 'Collect stamps', bs: 'Skupljajte pečate', ar: 'اجمع الأختام' },
  join_offer: {
    en: '{reward} after {n} visits.',
    bs: '{reward} nakon {n} posjeta.',
    ar: '{reward} بعد {n} زيارات.',
  },
  join_head_start: {
    en: 'Your first paid visit gives you {head} extra.',
    bs: 'Prva plaćena posjeta donosi vam {head} pečat više.',
    ar: 'تمنحك زيارتك الأولى المدفوعة {head} ختمًا إضافيًا.',
  },
  join_no_loyalty: {
    en: 'Join to be recognised next time and keep your choices in one place.',
    bs: 'Pridružite se da vas idući put prepoznamo i da svoje izbore imate na jednom mjestu.',
    ar: 'انضم ليتم التعرف عليك في المرة القادمة وتبقى اختياراتك في مكان واحد.',
  },
  phone_label: { en: 'Your mobile number', bs: 'Vaš broj mobitela', ar: 'رقم هاتفك المحمول' },
  // A format, not a number that could be somebody's.
  phone_placeholder: { en: '06x xxx xxx', bs: '06x xxx xxx', ar: '06x xxx xxx' },
  phone_invalid: { en: 'Please check the number.', bs: 'Provjerite broj.', ar: 'يرجى التحقق من الرقم.' },
  email_invalid: { en: 'Please check the e-mail address.', bs: 'Provjerite e-mail adresu.', ar: 'يرجى التحقق من البريد الإلكتروني.' },
  join_notice: {
    en: '{venue} uses your number only to count your stamps and to message you about them. {venue} is responsible for your data.',
    bs: '{venue} vaš broj koristi samo za brojanje pečata i poruke o njima. Za vaše podatke odgovara {venue}.',
    ar: 'يستخدم {venue} رقمك فقط لعدّ أختامك ومراسلتك بشأنها. {venue} مسؤول عن بياناتك.',
  },
  // The channels by name: as a label ("E-mail: I want…") and inside a sentence ("Offers on e-mail").
  channel_whatsapp: { en: 'WhatsApp', bs: 'WhatsApp', ar: 'واتساب' },
  channel_email: { en: 'E-mail', bs: 'E-mail', ar: 'البريد الإلكتروني' },
  channel_email_in: { en: 'e-mail', bs: 'e-mail', ar: 'البريد الإلكتروني' },
  privacy_link: { en: 'Privacy and your data', bs: 'Privatnost i vaši podaci', ar: 'الخصوصية وبياناتك' },
  optional_offers: { en: 'Optional, and you can change it any time:', bs: 'Neobavezno, i možete promijeniti kad god želite:', ar: 'اختياري، ويمكنك تغييره في أي وقت:' },
  email_label: { en: 'Your e-mail address', bs: 'Vaša e-mail adresa', ar: 'بريدك الإلكتروني' },
  join_button: { en: 'Join', bs: 'Pridruži se', ar: 'انضم' },
  joining: { en: 'Joining…', bs: 'Pridružujem…', ar: 'جارٍ الانضمام…' },
  not_now: { en: 'Not now', bs: 'Ne sada', ar: 'ليس الآن' },
  no_service_change: {
    en: 'Ordering works the same whether you join or not.',
    bs: 'Naručivanje radi isto, pridružili se ili ne.',
    ar: 'الطلب يعمل بنفس الطريقة سواء انضممت أم لا.',
  },
  draft_note: {
    en: 'Draft wording, pending legal review.',
    bs: 'Nacrt teksta, čeka pravnu provjeru.',
    ar: 'صيغة مسودة، بانتظار المراجعة القانونية.',
  },

  // Confirming the number
  confirm_title: { en: 'One more tap', bs: 'Još jedan dodir', ar: 'نقرة أخرى' },
  confirm_body: {
    en: 'Send us the code on WhatsApp to confirm the number is yours. Your stamps show here as soon as it arrives.',
    bs: 'Pošaljite nam kod na WhatsAppu da potvrdite da je broj vaš. Pečati se ovdje pojave čim poruka stigne.',
    ar: 'أرسل لنا الرمز عبر واتساب لتأكيد أن الرقم لك. تظهر أختامك هنا فور وصول الرسالة.',
  },
  confirm_button: { en: 'Confirm on WhatsApp', bs: 'Potvrdi na WhatsAppu', ar: 'التأكيد عبر واتساب' },
  confirm_code: { en: 'Your code', bs: 'Vaš kod', ar: 'رمزك' },
  confirm_no_whatsapp: {
    en: 'No WhatsApp? Your waiter can help.',
    bs: 'Nemate WhatsApp? Konobar vam može pomoći.',
    ar: 'لا يوجد واتساب؟ يمكن للنادل مساعدتك.',
  },
  confirm_waiting: { en: 'Waiting for your message…', bs: 'Čekamo vašu poruku…', ar: 'بانتظار رسالتك…' },
  joined_toast: { en: 'You joined. Welcome!', bs: 'Pridružili ste se. Dobro došli!', ar: 'لقد انضممت. أهلاً بك!' },

  // The stamp card
  card_title: { en: 'Your stamp card', bs: 'Vaša kartica s pečatima', ar: 'بطاقة أختامك' },
  card_progress: { en: '{stamps} of {n} stamps', bs: '{stamps} od {n} pečata', ar: '{stamps} من {n} أختام' },
  card_left: { en: '{left} more to your reward: {reward}', bs: 'Još {left} do nagrade: {reward}', ar: 'تبقى {left} للحصول على {reward}' },
  card_rules: {
    en: 'One stamp per paid visit from {min}, up to {cap} a day.',
    bs: 'Jedan pečat po plaćenoj posjeti od {min}, najviše {cap} dnevno.',
    ar: 'ختم واحد لكل زيارة مدفوعة من {min}، بحد أقصى {cap} يوميًا.',
  },
  reward_ready: { en: 'A reward is waiting for you', bs: 'Čeka vas nagrada', ar: 'مكافأة بانتظارك' },
  reward_show: { en: 'Use it now', bs: 'Iskoristi sada', ar: 'استخدمها الآن' },
  reward_code_help: {
    en: 'Show this code to your waiter. It works once, for {min} minutes.',
    bs: 'Pokažite ovaj kod konobaru. Vrijedi jednom, {min} minuta.',
    ar: 'اعرض هذا الرمز على النادل. يعمل مرة واحدة لمدة {min} دقائق.',
  },
  reward_expires: { en: 'Valid until {date}', bs: 'Vrijedi do {date}', ar: 'صالحة حتى {date}' },
  reward_generic: { en: 'A reward', bs: 'Nagrada', ar: 'مكافأة' },
  reward_amount: { en: '{amount} off', bs: '{amount} popusta', ar: 'خصم {amount}' },
  my_data: { en: 'My data and choices', bs: 'Moji podaci i izbori', ar: 'بياناتي واختياراتي' },

  // Codes
  code_title: { en: 'Have a code?', bs: 'Imate kod?', ar: 'هل لديك رمز؟' },
  code_placeholder: { en: 'Code', bs: 'Kod', ar: 'الرمز' },
  code_apply: { en: 'Apply', bs: 'Primijeni', ar: 'تطبيق' },
  code_applied: { en: '{label}: {amount} off your bill', bs: '{label}: {amount} manje na računu', ar: '{label}: خصم {amount} من فاتورتك' },

  // The review ask: the same words for every guest, never chosen by rating, no reward.
  review_title: { en: 'Enjoyed your visit?', bs: 'Kako vam je bilo?', ar: 'هل استمتعت بزيارتك؟' },
  review_body: {
    en: 'A review on Google helps other guests find {venue}. Every opinion is welcome.',
    bs: 'Recenzija na Googleu pomaže drugim gostima da pronađu {venue}. Svako mišljenje je dobrodošlo.',
    ar: 'تساعد المراجعة على Google الضيوف الآخرين في العثور على {venue}. كل رأي مرحب به.',
  },
  review_button: { en: 'Write a review', bs: 'Napišite recenziju', ar: 'اكتب مراجعة' },

  // The guest's own page
  page_title: { en: 'Your guest card', bs: 'Vaša kartica gosta', ar: 'بطاقة الضيف الخاصة بك' },
  page_intro: {
    en: 'Everything {venue} keeps about you, in one place. You can correct it, download it, or delete it.',
    bs: 'Sve što {venue} čuva o vama, na jednom mjestu. Možete ga ispraviti, preuzeti ili izbrisati.',
    ar: 'كل ما يحتفظ به {venue} عنك في مكان واحد. يمكنك تصحيحه أو تنزيله أو حذفه.',
  },
  page_no_card: {
    en: 'This phone has no guest card here. Join from your order screen next time.',
    bs: 'Ovaj telefon ovdje nema karticu gosta. Pridružite se idući put s ekrana narudžbe.',
    ar: 'لا يوجد لهذا الهاتف بطاقة ضيف هنا. انضم من شاشة الطلب في المرة القادمة.',
  },
  page_unverified: {
    en: 'Confirm your number on WhatsApp first: until then this page shows nothing about you.',
    bs: 'Prvo potvrdite broj na WhatsAppu: do tada ova stranica ne prikazuje ništa o vama.',
    ar: 'أكّد رقمك عبر واتساب أولاً: حتى ذلك الحين لا تعرض هذه الصفحة شيئًا عنك.',
  },
  section_details: { en: 'Your details', bs: 'Vaši podaci', ar: 'بياناتك' },
  first_name: { en: 'First name', bs: 'Ime', ar: 'الاسم الأول' },
  language: { en: 'Language', bs: 'Jezik', ar: 'اللغة' },
  birthday: { en: 'Birthday (day and month, optional)', bs: 'Rođendan (dan i mjesec, neobavezno)', ar: 'تاريخ الميلاد (اليوم والشهر، اختياري)' },
  birthday_day: { en: 'Day', bs: 'Dan', ar: 'اليوم' },
  birthday_month: { en: 'Month', bs: 'Mjesec', ar: 'الشهر' },
  phone: { en: 'Phone', bs: 'Telefon', ar: 'الهاتف' },
  email: { en: 'E-mail', bs: 'E-mail', ar: 'البريد الإلكتروني' },
  save: { en: 'Save', bs: 'Sačuvaj', ar: 'حفظ' },
  saved: { en: 'Saved', bs: 'Sačuvano', ar: 'تم الحفظ' },
  email_code_label: { en: 'Code from the e-mail', bs: 'Kod iz e-maila', ar: 'الرمز من البريد الإلكتروني' },
  email_code_confirm: { en: 'Confirm e-mail', bs: 'Potvrdi e-mail', ar: 'تأكيد البريد الإلكتروني' },
  email_confirmed: { en: 'E-mail confirmed', bs: 'E-mail potvrđen', ar: 'تم تأكيد البريد الإلكتروني' },
  section_choices: { en: 'Messages you agreed to', bs: 'Poruke na koje ste pristali', ar: 'الرسائل التي وافقت عليها' },
  offers_on: { en: 'Offers on {channel}', bs: 'Ponude na {channel}', ar: 'العروض عبر {channel}' },
  stamps_on: { en: 'Stamp messages on WhatsApp', bs: 'Poruke o pečatima na WhatsAppu', ar: 'رسائل الأختام عبر واتساب' },
  turned_off: { en: 'Turned off', bs: 'Isključeno', ar: 'تم الإيقاف' },
  turned_on: { en: 'Turned on', bs: 'Uključeno', ar: 'تم التشغيل' },
  unsubscribed_banner: {
    en: 'Done: you will get no more offers on {channel}.',
    bs: 'Gotovo: više nećete primati ponude na {channel}.',
    ar: 'تم: لن تتلقى المزيد من العروض عبر {channel}.',
  },
  section_history: { en: 'History of your choices', bs: 'Historija vaših izbora', ar: 'سجل اختياراتك' },
  granted: { en: 'agreed', bs: 'pristanak', ar: 'موافقة' },
  withdrawn: { en: 'withdrawn', bs: 'povučeno', ar: 'سحب' },
  section_visits: { en: 'Visits', bs: 'Posjete', ar: 'الزيارات' },
  no_visits: { en: 'No paid visits yet.', bs: 'Još nema plaćenih posjeta.', ar: 'لا توجد زيارات مدفوعة بعد.' },
  section_rights: { en: 'Your rights', bs: 'Vaša prava', ar: 'حقوقك' },
  rights_body: {
    en: 'You can see, correct, download and delete your data, and object to offers at any time, free of charge. Requests are answered within 30 days.',
    bs: 'Svoje podatke možete vidjeti, ispraviti, preuzeti i izbrisati, te u svakom trenutku besplatno prigovoriti ponudama. Na zahtjeve se odgovara u roku od 30 dana.',
    ar: 'يمكنك رؤية بياناتك وتصحيحها وتنزيلها وحذفها، والاعتراض على العروض في أي وقت ومجانًا. يتم الرد على الطلبات خلال 30 يومًا.',
  },
  contact: { en: 'Contact for privacy: {contact}', bs: 'Kontakt za privatnost: {contact}', ar: 'جهة الاتصال للخصوصية: {contact}' },
  download: { en: 'Download my data', bs: 'Preuzmi moje podatke', ar: 'تنزيل بياناتي' },
  delete: { en: 'Delete my guest card', bs: 'Izbriši moju karticu gosta', ar: 'حذف بطاقة الضيف' },
  delete_confirm: {
    en: 'Your number, name and stamps are deleted. A coded record that you once agreed or said no stays as proof, and your number will not be messaged again. This cannot be undone.',
    bs: 'Vaš broj, ime i pečati se brišu. Kao dokaz ostaje šifrovan zapis da ste nekad pristali ili odbili, a vaš broj više neće dobijati poruke. Ovo se ne može poništiti.',
    ar: 'سيتم حذف رقمك واسمك وأختامك. يبقى سجل مشفر بموافقتك أو رفضك كدليل، ولن تتم مراسلة رقمك مرة أخرى. لا يمكن التراجع عن ذلك.',
  },
  delete_yes: { en: 'Delete', bs: 'Izbriši', ar: 'حذف' },
  cancel: { en: 'Cancel', bs: 'Odustani', ar: 'إلغاء' },
  deleted: { en: 'Your guest card is deleted.', bs: 'Vaša kartica gosta je izbrisana.', ar: 'تم حذف بطاقة الضيف.' },
  error_generic: { en: 'That did not work. Please try again.', bs: 'Nije uspjelo. Pokušajte ponovo.', ar: 'لم ينجح ذلك. حاول مرة أخرى.' },
  back_to_menu: { en: 'Back to the menu', bs: 'Nazad na meni', ar: 'العودة إلى القائمة' },
} satisfies Record<string, Entry>;

export type CrmStringKey = keyof typeof CRM_STRINGS;

/** One string in a language, with {placeholders} filled in. */
export function crmText(key: CrmStringKey, locale: Locale, vars?: Record<string, string | number>): string {
  const entry: Entry = CRM_STRINGS[key];
  let text = entry[locale] ?? entry.en;
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(String(v));
  return text;
}

/** `const ct = useCrmText(); ct('join_title')`, in the guest's current language. */
export function useCrmText() {
  const locale = useLanguageStore((s) => s.locale);
  return useCallback((key: CrmStringKey, vars?: Record<string, string | number>) => crmText(key, locale, vars), [locale]);
}
