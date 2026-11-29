/**
 * Guest and consent record (docs/architecture/phase1.md 2.7). Workstream C owns
 * the tables; the shape is pinned. One venue, one guest list. Consent is an
 * append-only ledger: current state is the latest event per channel and purpose.
 */
export type GuestLanguage = 'bs' | 'en' | 'ar';

export interface GuestRef {
  guest_id: string;
  venue_id: string;
  first_name: string | null;
  language: GuestLanguage;
}

export type ConsentChannel = 'whatsapp' | 'viber' | 'sms' | 'email';
export const CONSENT_CHANNELS: readonly ConsentChannel[] = ['whatsapp', 'viber', 'sms', 'email'];

export type ConsentPurpose = 'marketing' | 'loyalty_service';
export const CONSENT_PURPOSES: readonly ConsentPurpose[] = ['marketing', 'loyalty_service'];

export interface ConsentEvent {
  guest_id: string;
  channel: ConsentChannel;
  purpose: ConsentPurpose;
  action: 'granted' | 'withdrawn';
  /** crm_consent_texts.id: the exact wording shown. */
  text_id: string;
  method: string;
  source_screen: string;
  occurred_at: string;
}

/** The current state, derived from the ledger (never stored). */
export function currentConsent(events: readonly ConsentEvent[], channel: ConsentChannel, purpose: ConsentPurpose): boolean {
  let latest: ConsentEvent | null = null;
  for (const e of events) {
    if (e.channel !== channel || e.purpose !== purpose) continue;
    if (!latest || e.occurred_at >= latest.occurred_at) latest = e;
  }
  return latest?.action === 'granted';
}
