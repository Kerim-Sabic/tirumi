/**
 * The guest-facing words of the table's shared cart and "another round" (workstream B).
 * Kept here, not in src/lib/i18n.ts, so this branch never edits the shared dictionary.
 * Bosnian is standard Bosnian (ijekavian). The waiter's screens are in English, like the
 * rest of the staff app.
 */
import { useCallback } from 'react';
import { useLanguageStore, type Locale } from '@/lib/i18n';

type Entry = Record<Locale, string>;

export const TABLE_STRINGS = {
  /** The heading of the shared cart. */
  table_cart: { en: 'On the table\'s cart', bs: 'U korpi stola', ar: 'في سلة الطاولة' },
  table_cart_hint: {
    en: 'Everyone at the table adds from their own phone. One of you sends it all as one order.',
    bs: 'Svako za stolom dodaje sa svog telefona. Jedno od vas šalje sve kao jednu narudžbu.',
    ar: 'كل من على الطاولة يضيف من هاتفه، وأحدكم يرسل الكل كطلب واحد.',
  },
  /** Whose line it is. */
  you: { en: 'You', bs: 'Vi', ar: 'أنت' },
  guest: { en: 'Guest', bs: 'Gost', ar: 'ضيف' },
  waiter: { en: 'Your waiter', bs: 'Konobar', ar: 'النادل' },
  cart_total: { en: 'Cart total', bs: 'Ukupno u korpi', ar: 'مجموع السلة' },
  send_table: { en: 'Send for the whole table', bs: 'Pošalji za cijeli sto', ar: 'أرسل لكل الطاولة' },
  sending: { en: 'Sending…', bs: 'Šaljem…', ar: 'جارٍ الإرسال…' },
  /** After this phone sent the table's cart. */
  sent: { en: 'Sent to the kitchen · order {code}', bs: 'Poslano u kuhinju · narudžba {code}', ar: 'أُرسل إلى المطبخ · الطلب {code}' },
  sent_held: {
    en: 'Order {code} is with your waiter, who will confirm it',
    bs: 'Narudžba {code} je kod konobara, koji će je potvrditi',
    ar: 'الطلب {code} عند النادل وسيؤكده',
  },
  /** Somebody else pressed Send a moment earlier. */
  already_sent: { en: 'Already sent by {name} · order {code}', bs: 'Već poslano ({name}) · narudžba {code}', ar: 'أُرسل بالفعل ({name}) · الطلب {code}' },
  already_sent_anon: { en: 'Already sent · order {code}', bs: 'Već poslano · narudžba {code}', ar: 'أُرسل بالفعل · الطلب {code}' },
  /** This phone's lines went out with somebody else's send. */
  yours_sent: {
    en: '{name} sent the table\'s order with your dishes · order {code}',
    bs: 'Vaša jela su poslana s narudžbom stola ({name}) · narudžba {code}',
    ar: 'أُرسلت أطباقك مع طلب الطاولة ({name}) · الطلب {code}',
  },
  yours_sent_anon: {
    en: 'Your dishes went out with the table\'s order · order {code}',
    bs: 'Vaša jela su poslana s narudžbom stola · narudžba {code}',
    ar: 'أُرسلت أطباقك مع طلب الطاولة · الطلب {code}',
  },
  /** Somebody at the table took one of this phone's lines off. */
  removed_by_table: {
    en: 'Taken off the table\'s cart by someone at the table: {dish}',
    bs: 'Neko za stolom je uklonio iz korpe stola: {dish}',
    ar: 'أزال أحد الجالسين من سلة الطاولة: {dish}',
  },
  not_sent: { en: 'Not sent. Try again.', bs: 'Nije poslano. Pokušajte ponovo.', ar: 'لم يُرسل. حاول مرة أخرى.' },
  not_sent_unavailable: {
    en: 'Not sent: {dish} cannot be ordered right now. Take it off and send again.',
    bs: 'Nije poslano: {dish} trenutno nije moguće naručiti. Uklonite i pošaljite ponovo.',
    ar: 'لم يُرسل: {dish} غير متاح الآن. أزله وأرسل من جديد.',
  },
  sold_out_line: { en: 'Not available right now', bs: 'Trenutno nije u ponudi', ar: 'غير متاح الآن' },
  options_line: { en: 'Its options changed: add it again from the menu', bs: 'Opcije su se promijenile: dodajte ponovo iz menija', ar: 'تغيّرت خياراته: أضفه من جديد من القائمة' },
  remove_line: { en: 'Remove {dish}', bs: 'Ukloni {dish}', ar: 'إزالة {dish}' },
  /** A line somebody else added. */
  added_by: { en: 'for {name}', bs: 'za: {name}', ar: 'لـ {name}' },
  /** The tab's empty state when nothing was ordered yet but the cart has lines. */
  nothing_ordered_cart: {
    en: 'Nothing has been ordered yet. This is what the table has put together.',
    bs: 'Još ništa nije naručeno. Ovo je ono što je sto do sada odabrao.',
    ar: 'لم يُطلب شيء بعد. هذا ما اختارته الطاولة حتى الآن.',
  },
  /** Another round. */
  another_round: { en: 'Another round', bs: 'Još jedna runda', ar: 'جولة أخرى' },
  another_round_hint: { en: 'The same drinks again', bs: 'Ista pića još jednom', ar: 'نفس المشروبات مرة أخرى' },
  round_added: { en: 'Added to your cart: {list}', bs: 'Dodano u vašu korpu: {list}', ar: 'أُضيف إلى سلتك: {list}' },
  round_left_out: {
    en: 'Not available right now, left out: {list}',
    bs: 'Trenutno nije u ponudi, izostavljeno: {list}',
    ar: 'غير متاح الآن ولم يُضف: {list}',
  },
  round_nothing: { en: 'Nothing to order again yet', bs: 'Još nema šta da se ponovi', ar: 'لا شيء لإعادة طلبه بعد' },
  round_none_available: {
    en: 'Nothing from the last round is available right now: {list}',
    bs: 'Ništa iz posljednje runde trenutno nije u ponudi: {list}',
    ar: 'لا شيء من الجولة الأخيرة متاح الآن: {list}',
  },
  round_failed: { en: 'Could not load the last round. Try again.', bs: 'Posljednju rundu nije moguće učitati. Pokušajte ponovo.', ar: 'تعذّر تحميل الجولة الأخيرة. حاول مرة أخرى.' },
  open_cart: { en: 'Open your cart', bs: 'Otvori korpu', ar: 'افتح السلة' },
  /** What the till has recorded for the table. */
  paid_so_far: { en: 'Paid so far', bs: 'Plaćeno do sada', ar: 'المدفوع حتى الآن' },
  /** The floating note on the menu when others have lines in the table's cart. */
  pill: { en: 'Table\'s cart · {n}', bs: 'Korpa stola · {n}', ar: 'سلة الطاولة · {n}' },
  pill_label: { en: 'The table\'s cart: {n} from others at the table. Open the tab.', bs: 'Korpa stola: {n} od drugih za stolom. Otvori račun.', ar: 'سلة الطاولة: {n} من الآخرين. افتح الحساب.' },
  /** Somebody who has just sat down (a late joiner), told once what the table has already put together. */
  others_have: {
    en: 'Others at the table have {n} in the table\'s cart',
    bs: 'Drugi za stolom imaju {n} u korpi stola',
    ar: 'لدى الآخرين على الطاولة {n} في سلة الطاولة',
  },
  view: { en: 'View', bs: 'Pogledaj', ar: 'عرض' },
} satisfies Record<string, Entry>;

export type TableStringKey = keyof typeof TABLE_STRINGS;

/** One string in a language, with {placeholders} filled in. */
export function tableText(key: TableStringKey, locale: Locale, vars?: Record<string, string | number>): string {
  const entry: Entry = TABLE_STRINGS[key];
  let text = entry[locale] ?? entry.en;
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(String(v));
  return text;
}

/** `const tt = useTableText(); tt('send_table')`, in the guest's current language. */
export function useTableText() {
  const locale = useLanguageStore((s) => s.locale);
  return useCallback((key: TableStringKey, vars?: Record<string, string | number>) => tableText(key, locale, vars), [locale]);
}
