/**
 * @vitest-environment node
 *
 * Offers on WhatsApp and e-mail wait for a lawyer's review of the consent
 * wording (supabase/migrations/20261218000200_legal_consent_and_tip_gates.sql):
 * the refusal, the review that lifts it (service role only, with an audit
 * row), what the Features list says before anyone taps, the guest-facing
 * "draft" flag, and the rule that new wording cannot be published while the
 * channel is on. BiH ZZLP 12/25 Art 9: consent is informed and provable.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase } from '../../scripts/db-harness.mjs';
import { MANAGER, VENUE, WAITER, as, audits, key, seedMenuTime, type Db } from './d-harness';

let db: Db;

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  await seedMenuTime(db);
  await db.exec(`
    DELETE FROM public.venue_features;
    UPDATE public.restaurant_settings SET fiscal_jurisdiction = 'ba-fbih';
    ALTER TABLE public.crm_consent_texts DISABLE TRIGGER ab_crm_consent_text;
    DELETE FROM public.crm_consent_text_reviews;
    DELETE FROM public.crm_consent_texts WHERE venue_id IS NOT NULL;
    ALTER TABLE public.crm_consent_texts ENABLE TRIGGER ab_crm_consent_text;
    DELETE FROM public.audit_log;`);
});

interface FeatureRow { feature: string; enabled: boolean; locked: boolean; locked_reason: string | null; locked_note: string | null }
const getFeatures = (who: string | null) =>
  as<{ features: FeatureRow[] }>(db, who, `SELECT public.admin_get_features() AS r`);
const row = async (feature: string) => (await getFeatures(MANAGER)).data!.features.find((f) => f.feature === feature)!;
const setFeature = (who: string | null, feature: string, enabled: boolean) =>
  as<FeatureRow>(db, who, `SELECT public.admin_set_feature($1, $2, $3) AS r`, [feature, enabled, key()]);

/** Every text a channel needs: marketing (and loyalty service for WhatsApp) in bs, en and ar. */
const channelTexts = async (channel: string) =>
  (await db.query<{ id: string }>(
    `SELECT id FROM public.crm_consent_texts
      WHERE venue_id IS NULL AND channel = $1 AND purpose IN ('marketing', 'loyalty_service')`, [channel])).rows.map((r) => r.id);
const review = (id: string, by = 'Advokat Test', ref = 'MIS-2026-014', on = '2026-11-30') =>
  db.query(`SELECT public.crm_mark_text_reviewed($1, $2, $3, $4::date) AS r`, [id, by, ref, on]);
const reviewChannel = async (channel: string) => { for (const id of await channelTexts(channel)) await review(id); };
const draftFlag = async (channel: string) =>
  (await db.query<{ p: boolean }>(
    `SELECT (public.crm_text_json(public.crm_current_text($1, $2, 'marketing', 'bs'), $1)->>'legal_review_pending')::boolean AS p`,
    [VENUE, channel])).rows[0].p;

describe('switching offers on', () => {
  it('is refused while the channel\'s consent texts are drafts, by the admin and by anyone else', async () => {
    const viaAdmin = await setFeature(MANAGER, 'crm.whatsapp', true);
    expect(viaAdmin.error?.message).toMatch(/cannot be switched on until the consent texts have been reviewed by a lawyer/);
    await expect(db.query(
      `INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ('${VENUE}', 'crm.email', true)`))
      .rejects.toThrow(/consent texts have been reviewed/);
    expect((await db.query(`SELECT 1 FROM public.venue_features WHERE feature LIKE 'crm.%'`)).rows).toHaveLength(0);
    // Switching off, and the CRM itself, are not gated.
    expect((await setFeature(MANAGER, 'crm', true)).error).toBeNull();
    expect((await setFeature(MANAGER, 'crm.email', false)).error).toBeNull();
  });

  it('works once every current text of that channel is reviewed, and only for that channel', async () => {
    await reviewChannel('whatsapp');
    expect((await setFeature(MANAGER, 'crm.whatsapp', true)).data).toMatchObject({ enabled: true });
    // WhatsApp's reviews do not clear e-mail.
    expect((await setFeature(MANAGER, 'crm.email', true)).error?.message).toMatch(/reviewed by a lawyer/);
    await reviewChannel('email');
    expect((await setFeature(MANAGER, 'crm.email', true)).data).toMatchObject({ enabled: true });
  });

  it('needs all of the channel\'s texts: one language or the service text left as a draft keeps it locked', async () => {
    const ids = await channelTexts('whatsapp');
    expect(ids).toHaveLength(6);
    for (const id of ids.slice(1)) await review(id);
    expect((await setFeature(MANAGER, 'crm.whatsapp', true)).error?.message).toMatch(/reviewed by a lawyer/);
    await review(ids[0]);
    expect((await setFeature(MANAGER, 'crm.whatsapp', true)).error).toBeNull();
  });
});

describe('the Features list', () => {
  it('says up front that the consent texts need a review, instead of an error after a tap', async () => {
    for (const f of ['crm.whatsapp', 'crm.email']) {
      expect(await row(f)).toMatchObject({
        enabled: false, locked: true, locked_reason: 'consent_review',
        locked_note: 'Consent texts need a lawyer\'s review before messages can be switched on.',
      });
    }
    // Not locked once reviewed; the other locked features keep their own reasons.
    await reviewChannel('email');
    expect(await row('crm.email')).toMatchObject({ locked: false, locked_reason: null, locked_note: null });
    expect(await row('crm.whatsapp')).toMatchObject({ locked: true, locked_reason: 'consent_review' });
    expect(await row('card_tips')).toMatchObject({ locked: true, locked_reason: 'legal_opinion' });
    expect(await row('stock_86')).toMatchObject({ locked: false });
  });

  it('never shows a switched-on channel as locked (it can still be switched off)', async () => {
    await reviewChannel('whatsapp');
    await setFeature(MANAGER, 'crm.whatsapp', true);
    expect(await row('crm.whatsapp')).toMatchObject({ enabled: true, locked: false });
    expect((await setFeature(MANAGER, 'crm.whatsapp', false)).data).toMatchObject({ enabled: false });
  });
});

describe('recording a review', () => {
  it('is tirumi\'s alone: no signed-in user and no guest can call it', async () => {
    const [id] = await channelTexts('email');
    const asWaiter = await as(db, WAITER, `SELECT public.crm_mark_text_reviewed($1, 'x', 'y', CURRENT_DATE) AS r`, [id]);
    expect(asWaiter.error?.message).toMatch(/permission denied|Only tirumi/);
    const asManager = await as(db, MANAGER, `SELECT public.crm_mark_text_reviewed($1, 'x', 'y', CURRENT_DATE) AS r`, [id]);
    expect(asManager.error?.message).toMatch(/permission denied|Only tirumi/);
    await db.exec('SET ROLE anon');
    try {
      await expect(db.query(`SELECT public.crm_mark_text_reviewed('${id}', 'x', 'y', CURRENT_DATE)`)).rejects.toThrow(/permission denied/);
    } finally { await db.exec('RESET ROLE'); }
    expect((await db.query(`SELECT 1 FROM public.crm_consent_text_reviews`)).rows).toHaveLength(0);
  });

  it('keeps who, the document reference and the date, and writes an audit row', async () => {
    const [id] = await channelTexts('email');
    const first = (await review(id, 'Advokat Test', 'MIS-2026-014', '2026-11-29')).rows[0] as { r: { changed: boolean } };
    expect(first.r).toMatchObject({ changed: true });
    const stored = (await db.query<{ reviewed_by: string; reference: string; reviewed_on: string }>(
      `SELECT reviewed_by, reference, to_char(reviewed_on, 'YYYY-MM-DD') AS reviewed_on FROM public.crm_consent_text_reviews`)).rows;
    expect(stored).toEqual([{ reviewed_by: 'Advokat Test', reference: 'MIS-2026-014', reviewed_on: '2026-11-29' }]);
    const log = await audits(db, 'consent_text.reviewed');
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ entity_id: id });
    const after = (await db.query<{ after_state: Record<string, unknown>; actor_label: string }>(
      `SELECT after_state, actor_label FROM public.audit_log WHERE action = 'consent_text.reviewed'`)).rows[0];
    expect(after.actor_label).toBe('tirumi');
    expect(after.after_state).toMatchObject({
      channel: 'email', purpose: 'marketing', reviewed_by: 'Advokat Test', reference: 'MIS-2026-014', reviewed_on: '2026-11-29',
    });
    // Twice changes nothing and writes nothing more.
    expect(((await review(id)).rows[0] as { r: { changed: boolean } }).r.changed).toBe(false);
    expect(await audits(db, 'consent_text.reviewed')).toHaveLength(1);
  });

  it('refuses a review without who or a reference, a future date and an unknown text', async () => {
    const [id] = await channelTexts('email');
    await expect(review(id, ' ', 'ref')).rejects.toThrow(/who reviewed it/);
    await expect(review(id, 'Advokat', '')).rejects.toThrow(/document reference/);
    await expect(review(id, 'Advokat', 'ref', '2999-01-01')).rejects.toThrow(/future/);
    await expect(review('00000000-0000-4000-8000-0000000000ff')).rejects.toThrow(/No such consent text/);
    expect((await db.query(`SELECT 1 FROM public.crm_consent_text_reviews`)).rows).toHaveLength(0);
  });
});

describe('the guest\'s "Draft wording, pending legal review." line', () => {
  it('shows while the text is a draft and never once it is reviewed', async () => {
    expect(await draftFlag('whatsapp')).toBe(true);
    await reviewChannel('whatsapp');
    expect(await draftFlag('whatsapp')).toBe(false);
    expect(await draftFlag('email')).toBe(true);
  });

  it('is reported by the admin\'s text list from the review too', async () => {
    await reviewChannel('whatsapp');
    await db.exec(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ('${VENUE}', 'crm', true) ON CONFLICT DO NOTHING`);
    const list = await as<{ channel: string; legal_review_pending: boolean }[]>(
      db, MANAGER, `SELECT public.admin_crm_consent_texts() AS r`);
    expect(list.error).toBeNull();
    const byChannel = (c: string) => list.data!.filter((t) => t.channel === c);
    expect(byChannel('whatsapp').every((t) => t.legal_review_pending === false)).toBe(true);
    expect(byChannel('email').every((t) => t.legal_review_pending === true)).toBe(true);
  });
});

describe('publishing new wording', () => {
  const publish = (channel: string) => as<{ text_id: string; version: number }>(
    db, MANAGER,
    `SELECT public.admin_crm_publish_consent_text($1, 'marketing', 'bs', 'Želim ponude od {venue}. Imam najmanje 16 godina.', $2) AS r`,
    [channel, key()]);

  it('is refused while that channel is switched on: new wording would be a draft in front of guests', async () => {
    await reviewChannel('email');
    await setFeature(MANAGER, 'crm.email', true);
    expect((await publish('email')).error?.message).toMatch(/Switch offers on email off before publishing new wording/);
  });

  it('with the channel off, makes a draft that must be reviewed before the channel can be switched on again', async () => {
    await reviewChannel('email');
    await setFeature(MANAGER, 'crm', true);
    const done = await publish('email');
    expect(done.error).toBeNull();
    expect(done.data).toMatchObject({ version: 2 });
    expect(await draftFlag('email')).toBe(true);
    expect((await setFeature(MANAGER, 'crm.email', true)).error?.message).toMatch(/reviewed by a lawyer/);
    await review(done.data!.text_id);
    expect((await setFeature(MANAGER, 'crm.email', true)).data).toMatchObject({ enabled: true });
    expect(await draftFlag('email')).toBe(false);
  });
});
