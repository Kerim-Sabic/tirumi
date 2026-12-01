import { describe, expect, it } from 'vitest';
import { FEATURES, isLockedFeature } from '@/contracts/audit';
import {
  FEATURE_COPY, errorText, featureName, groupFeatures, needNotes, offConfirmation, type FeatureState,
} from './model';

const row = (feature: string, over: Partial<FeatureState> = {}): FeatureState => ({
  feature, enabled: true, default_on: false, locked: false, locked_reason: null, locked_note: null,
  needs: [], in_use: true, usage: {}, updated_at: null, ...over,
});

/** What admin_get_features() lists (20261217000200_feature_switches.sql feature_switches(), then the locked ones). */
const SWITCHABLE = ['waiter_ordering', 'shared_cart', 'pickup', 'delivery', 'courses', 'waitlist', 'dayparts', 'stock_86', 'till', 'crm', 'crm.whatsapp', 'crm.email',
  'loyalty', 'discount_codes', 'connector.pos_api'];

describe('the words for each feature', () => {
  it('names and describes every feature the server lists, and only features that exist', () => {
    for (const f of [...SWITCHABLE, 'card_tips', 'fiscal.hr', 'fiscal.rs_esir', 'fiscal.ba_srp_ofs', 'fiscal.ba_fbih_tring']) {
      expect(FEATURE_COPY[f]?.name, f).toBeTruthy();
      expect(FEATURE_COPY[f]?.does, f).toMatch(/\.$/);
    }
    for (const f of Object.keys(FEATURE_COPY)) expect(FEATURES, f).toContain(f);
    // The two that switch nothing today are not on the page.
    expect(FEATURE_COPY.modifiers).toBeUndefined();
    expect(FEATURE_COPY['crm.viber']).toBeUndefined();
  });

  it('never says the app issues a fiscal receipt itself', () => {
    for (const f of Object.keys(FEATURE_COPY).filter((k) => isLockedFeature(k as never))) {
      expect(FEATURE_COPY[f].does, f).not.toMatch(/tirumi issues|the app issues/i);
    }
  });

  it('falls back to the raw name for a feature this build does not know', () => {
    expect(featureName('stock_86')).toBe('Stock counts');
    expect(featureName('something.new')).toBe('something.new');
  });
});

describe('needNotes', () => {
  it('says what to set up first, with a link to where it is done', () => {
    expect(needNotes(row('stock_86', { needs: ['stock_count'] }))).toEqual([
      { need: 'stock_count', text: 'Count at least one dish first:', link: { label: 'Menu → Stock', path: '/admin/stock' } },
    ]);
    const wa = needNotes(row('crm.whatsapp', { needs: ['guest_list', 'whatsapp_number', 'live_sender'] }));
    expect(wa.map((n) => n.need)).toEqual(['guest_list', 'whatsapp_number', 'live_sender']);
    expect(wa[1].link?.path).toBe('/admin/crm?tab=privacy');
    expect(wa[2]).toMatchObject({ link: null, text: expect.stringMatching(/Test only/) });
    expect(needNotes(row('loyalty', { needs: ['stamp_card'] }))[0].link?.path).toBe('/admin/crm?tab=loyalty');
  });

  it('leaves out needs this build does not know', () => {
    expect(needNotes(row('x', { needs: ['menu_time', 'unknown' as never] })).map((n) => n.need)).toEqual(['menu_time']);
  });
});

describe('offConfirmation', () => {
  it('asks only when switching off something in use', () => {
    expect(offConfirmation(row('stock_86', { in_use: false }))).toBeNull();
    expect(offConfirmation(row('stock_86', { enabled: false }))).toBeNull();
    expect(offConfirmation(row('card_tips', { locked: true }))).toBeNull();
    expect(offConfirmation(row('stock_86', { usage: { counted: 3, at_zero: 0 } }))).toMatchObject({
      title: 'Switch off stock counts?', action: 'Switch off',
    });
  });

  it('says what will change, with the server\'s counts', () => {
    expect(offConfirmation(row('stock_86', { usage: { counted: 3, at_zero: 1, held_off: 1 } }))!.body)
      .toBe('3 counted dishes stop selling out by their count, and guests no longer see how many are left. Counts are kept. A dish already sold out at 0 stays sold out until you bring it back.');
    expect(offConfirmation(row('stock_86', { usage: { counted: 4, at_zero: 2, held_off: 2 } }))!.body)
      .toMatch(/ 2 dishes already sold out at 0 stay sold out until you bring them back\.$/);
    // At 0 but never sold out by the count (set while counting was off): it becomes orderable, so nothing is said.
    expect(offConfirmation(row('stock_86', { usage: { counted: 1, at_zero: 1, held_off: 0 } }))!.body).toMatch(/Counts are kept\.$/);
    expect(offConfirmation(row('stock_86', { usage: { counted: 1, at_zero: 0 } }))!.body)
      .toBe('1 counted dish stops selling out by its count, and guests no longer see how many are left. Counts are kept.');
    expect(offConfirmation(row('dayparts', { usage: { menu_times: 2, dishes: 5 } }))!.body).toMatch(/^5 dishes in your menu times can then be ordered whenever you are open/);
    expect(offConfirmation(row('waiter_ordering', { usage: { orders_30_days: 12 } }))!.body).toMatch(/^Waiters sent 12 orders/);
    expect(offConfirmation(row('shared_cart', { usage: { sent_30_days: 4, open_now: 2 } }))!.body).toMatch(/^2 tables have dishes in a shared cart right now/);
    expect(offConfirmation(row('till', { usage: { open_shifts: 1, shifts_30_days: 9 } }))!.body).toMatch(/1 shift is open now/);
    expect(offConfirmation(row('crm', { usage: { members: 40 } }))!.body).toMatch(/^40 members stay on your list/);
    expect(offConfirmation(row('crm.email', { usage: { consents: 1 } }))!.body).toMatch(/^1 member said yes to offers by e-mail/);
    expect(offConfirmation(row('discount_codes', { usage: { active_codes: 2 } }))!.body).toMatch(/^2 active codes stop working/);
    expect(offConfirmation(row('connector.pos_api', { usage: { connections: 1 } }))!.body).toMatch(/^1 connection stops/);
    expect(offConfirmation(row('pickup', { usage: { open_now: 3, later_days: 0 } }))!.body)
      .toMatch(/^3 take-away orders are open now\. Guests can no longer place new ones; the open orders stay on the counter list until they are collected or cancelled/);
    expect(offConfirmation(row('pickup', { usage: { open_now: 1, later_days: 1 } }))!.body).toMatch(/^1 take-away order is open now, 1 of them for a later day\./);
    expect(offConfirmation(row('pickup', { in_use: false, usage: { open_now: 0 } }))).toBeNull();
    expect(offConfirmation(row('delivery', { usage: { open_now: 2, attention: 1 } }))!.body).toMatch(/^2 delivery orders are open now, 1 of them waiting for someone\./);
    expect(offConfirmation(row('delivery', { in_use: false, usage: { open_now: 0 } }))).toBeNull();
  });
});

describe('groupFeatures', () => {
  it('groups the rows in the page\'s order and drops empty groups', () => {
    const groups = groupFeatures([row('connector.pos_api'), row('crm'), row('stock_86'), row('card_tips'), row('waiter_ordering')]);
    expect(groups.map((g) => [g.group.id, g.features.map((f) => f.feature)])).toEqual([
      ['ordering', ['waiter_ordering']], ['menu', ['stock_86']], ['payments', ['card_tips']], ['guests', ['crm']], ['connections', ['connector.pos_api']],
    ]);
    expect(groupFeatures([row('dayparts')]).map((g) => g.group.id)).toEqual(['menu']);
  });
});

describe('errorText', () => {
  it('says the database\'s refusal as it is, and a few in plain words', () => {
    expect(errorText(new Error('The card_tips setting is managed by tirumi, not by the restaurant'))).toBe('The card_tips setting is managed by tirumi, not by the restaurant');
    expect(errorText({ message: 'idempotency_conflict' })).toMatch(/Tap the switch again/);
    expect(errorText(new TypeError('Failed to fetch'))).toMatch(/No connection/);
    expect(errorText(null)).toBe('Something went wrong');
  });
});
