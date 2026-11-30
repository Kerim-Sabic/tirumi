import type { Page, Route } from '@playwright/test';

/** Stubs of the guest card's calls (workstream C) for the e2e suite; shapes follow src/features/crm/api.ts. */

export const TOKEN = 'b'.repeat(64);
export const WA = { id: 'text-wa-1', body: 'Želim primati ponude i novosti od Zelena Bašta putem WhatsAppa. Imam najmanje 16 godina.', version: 1, legal_review_pending: true };
export const MAIL = { id: 'text-mail-1', body: 'Želim primati ponude i novosti od Zelena Bašta e-mailom. Imam najmanje 16 godina.', version: 1, legal_review_pending: true };
export const LOYALTY = { stamps_required: 6, head_start: 1, min_order_minor: 300, reward_kind: 'item', reward_amount_minor: 0, daily_cap: 2, reward_label: 'Besplatna kafa', currency: 'BAM' };

export interface CrmStub {
  member: null | { verified: boolean; stamps: number; rewards: { id: string; expires_at: string; code: string | null; code_expires_at: string | null }[]; marketing: boolean };
  joinOffered: boolean;
  calls: { fn: string; body: Record<string, unknown> }[];
}

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

function guestState(s: CrmStub) {
  return {
    enabled: true, venue_name: 'Zelena Bašta', currency: 'BAM', join_offered: s.joinOffered && !s.member, loyalty: LOYALTY,
    codes_enabled: true, channels: ['whatsapp', 'email'], whatsapp_number: '38761000999',
    texts: { marketing: { whatsapp: WA, email: MAIL }, service: null },
    member: s.member && {
      guest_id: 'guest-1', first_name: s.member.verified ? 'Amina' : null, language: 'bs', verified: s.member.verified,
      stamps: s.member.verified ? s.member.stamps : null, rewards: s.member.verified ? s.member.rewards : [],
      consents: { whatsapp: { marketing: s.member.marketing, loyalty_service: s.member.verified } },
      verification: s.member.verified ? null : { code: 'K7Q2XA', expires_at: new Date(Date.now() + 1_800_000).toISOString(), wa_link: 'https://wa.me/38761000999?text=Moj%20kod%3A%20K7Q2XA' },
    },
  };
}

function guestPage(s: CrmStub) {
  return {
    verified: true, venue_name: 'Zelena Bašta', privacy_contact: 'privatnost@zelenabasta.example',
    guest: { guest_id: 'guest-1', first_name: 'Amina', language: 'bs', birthday_md: null, phone: '+38761000020', email: null, email_verified: false, created_at: '2026-11-01T10:00:00Z', holdout: false },
    consents: { whatsapp: { marketing: !!s.member?.marketing, loyalty_service: true }, email: { marketing: false } },
    consent_history: [{ channel: 'whatsapp', purpose: 'marketing', action: 'granted', method: 'checkbox', occurred_at: '2026-11-01T10:01:00Z', text_version: 1 }],
    stamps: s.member?.stamps ?? 0, loyalty: LOYALTY, rewards: [],
    visits: [{ at: '2026-11-20T19:00:00Z', total_minor: 2350, stamp_status: 'earned' }],
    channels: ['whatsapp', 'email'], texts: { marketing: { whatsapp: WA, email: MAIL } },
  };
}

export async function installCrmStubs(page: Page, s: CrmStub) {
  await page.route('**/rest/v1/rpc/crm_*', async (route) => {
    const fn = route.request().url().split('/rpc/')[1]?.split('?')[0] ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    s.calls.push({ fn, body });
    switch (fn) {
      case 'crm_guest_state': return json(route, guestState(s));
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
      case 'crm_guest_page': return json(route, guestPage(s));
      case 'crm_withdraw':
        if (s.member) s.member.marketing = false;
        return json(route, { withdrawn: true, changed: true });
      case 'crm_guest_delete': return json(route, { erased: true });
      default: return json(route, null);
    }
  });
}

