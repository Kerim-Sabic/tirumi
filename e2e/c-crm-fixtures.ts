import type { Page, Route } from '@playwright/test';

/** Stubs of the guest card's calls (workstream C) for the e2e suite; shapes follow src/features/crm/api.ts. */

export const TOKEN = 'b'.repeat(64);
/**
 * The consent wording per language, as the baseline publishes it (20261205000100_c_crm_schema.sql)
 * with the venue's name filled in. Each language is its own text row with its own id: the id a
 * tick records says which wording, in which language, the guest was shown.
 */
export type Lang = 'en' | 'bs' | 'ar';
const text = (id: string, body: string) => ({ id, body, version: 1, legal_review_pending: true });
export const TEXTS: Record<Lang, { whatsapp: ReturnType<typeof text>; email: ReturnType<typeof text> }> = {
  bs: {
    whatsapp: text('text-wa-bs-1', 'Želim primati ponude i novosti od Zelena Bašta putem WhatsAppa. Imam najmanje 16 godina. Saglasnost mogu povući u svakom trenutku odgovorom STOP ili na svojoj stranici gosta.'),
    email: text('text-mail-bs-1', 'Želim primati ponude i novosti od Zelena Bašta e-mailom. Imam najmanje 16 godina. Saglasnost mogu povući u svakom trenutku putem linka u svakom e-mailu ili na svojoj stranici gosta.'),
  },
  en: {
    whatsapp: text('text-wa-en-1', 'I want to receive offers and news from Zelena Bašta on WhatsApp. I am 16 or older. I can withdraw at any time by replying STOP or on my guest page.'),
    email: text('text-mail-en-1', 'I want to receive offers and news from Zelena Bašta by e-mail. I am 16 or older. I can withdraw at any time with the link in every e-mail or on my guest page.'),
  },
  ar: {
    whatsapp: text('text-wa-ar-1', 'أرغب في تلقي العروض والأخبار من Zelena Bašta عبر واتساب. عمري 16 عامًا أو أكثر. يمكنني سحب موافقتي في أي وقت بالرد بكلمة STOP أو من صفحتي كضيف.'),
    email: text('text-mail-ar-1', 'أرغب في تلقي العروض والأخبار من Zelena Bašta عبر البريد الإلكتروني. عمري 16 عامًا أو أكثر. يمكنني سحب موافقتي في أي وقت عبر الرابط في كل رسالة أو من صفحتي كضيف.'),
  },
};
export const WA = TEXTS.bs.whatsapp;
export const MAIL = TEXTS.bs.email;
/** The reward's name as the venue wrote it in each language (loyalty_programs.reward_label, reward_label_bs, reward_label_ar). */
export const REWARD: Record<Lang, string> = { en: 'A free coffee', bs: 'Besplatna kafa', ar: 'قهوة مجانية' };
const loyalty = (lang: Lang) => ({ stamps_required: 6, head_start: 1, min_order_minor: 300, reward_kind: 'item', reward_amount_minor: 0, daily_cap: 2, reward_label: REWARD[lang], currency: 'BAM' });
export const LOYALTY = loyalty('bs');
/** The language a call asks for, the way crm_guest_state and crm_guest_page read _language: the card's (Bosnian) when none is named. */
const langOf = (body: Record<string, unknown>): Lang => (body._language === 'en' || body._language === 'ar' ? body._language : 'bs');

export interface CrmStub {
  member: null | { verified: boolean; stamps: number; rewards: { id: string; expires_at: string; code: string | null; code_expires_at: string | null }[]; marketing: boolean };
  joinOffered: boolean;
  calls: { fn: string; body: Record<string, unknown> }[];
}

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

function guestState(s: CrmStub, lang: Lang = 'bs') {
  return {
    enabled: true, venue_name: 'Zelena Bašta', currency: 'BAM', join_offered: s.joinOffered && !s.member, loyalty: loyalty(lang),
    codes_enabled: true, channels: ['whatsapp', 'email'], whatsapp_number: '38761000999',
    texts: { marketing: TEXTS[lang], service: null },
    member: s.member && {
      guest_id: 'guest-1', first_name: s.member.verified ? 'Amina' : null, language: 'bs', verified: s.member.verified,
      stamps: s.member.verified ? s.member.stamps : null, rewards: s.member.verified ? s.member.rewards : [],
      consents: { whatsapp: { marketing: s.member.marketing, loyalty_service: s.member.verified } },
      verification: s.member.verified ? null : { code: 'K7Q2XA', expires_at: new Date(Date.now() + 1_800_000).toISOString(), wa_link: 'https://wa.me/38761000999?text=Moj%20kod%3A%20K7Q2XA' },
    },
  };
}

/** The guest page of a card saved in Bosnian, worded in the language the call asks for. */
function guestPage(s: CrmStub, lang: Lang = 'bs') {
  return {
    verified: true, venue_name: 'Zelena Bašta', privacy_contact: 'privatnost@zelenabasta.example',
    guest: { guest_id: 'guest-1', first_name: 'Amina', language: 'bs', birthday_md: null, phone: '+38761000020', email: null, email_verified: false, created_at: '2026-11-01T10:00:00Z', holdout: false },
    consents: { whatsapp: { marketing: !!s.member?.marketing, loyalty_service: true }, email: { marketing: false } },
    consent_history: [{ channel: 'whatsapp', purpose: 'marketing', action: 'granted', method: 'checkbox', occurred_at: '2026-11-01T10:01:00Z', text_version: 1 }],
    stamps: s.member?.stamps ?? 0, loyalty: loyalty(lang), rewards: [],
    visits: [{ at: '2026-11-20T19:00:00Z', total_minor: 2350, stamp_status: 'earned' }],
    channels: ['whatsapp', 'email'], texts: { marketing: TEXTS[lang] },
  };
}

export async function installCrmStubs(page: Page, s: CrmStub) {
  await page.route('**/rest/v1/rpc/crm_*', async (route) => {
    const fn = route.request().url().split('/rpc/')[1]?.split('?')[0] ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    s.calls.push({ fn, body });
    switch (fn) {
      case 'crm_guest_state': return json(route, guestState(s, langOf(body)));
      case 'crm_join':
        s.member = { verified: false, stamps: 0, rewards: [], marketing: false };
        return json(route, { guest_id: 'guest-1', guest_token: TOKEN, existing: false, verified: false, verification: guestState(s).member!.verification });
      case 'crm_grant_consent':
        if (s.member) s.member.marketing = true;
        return json(route, { granted: true, changed: true });
      case 'crm_reward_code':
        return json(route, { code: '481516', code_expires_at: new Date(Date.now() + 600_000).toISOString() });
      case 'crm_guest_redeem_code':
        return json(route, { adjustment_id: 'adj-1', amount_minor: 235, due_minor: 2115, label: 'JESEN10' });
      case 'crm_guest_page': return json(route, guestPage(s, langOf(body)));
      case 'crm_guest_grant':
        if (s.member) s.member.marketing = true;
        return json(route, { granted: true, changed: true });
      case 'crm_withdraw':
        if (s.member) s.member.marketing = false;
        return json(route, { withdrawn: true, changed: true });
      case 'crm_guest_delete': return json(route, { erased: true });
      default: return json(route, null);
    }
  });
}

