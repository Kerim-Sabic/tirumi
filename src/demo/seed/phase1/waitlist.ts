/**
 * Demo seed for the walk-in waitlist (i7/waitlist): Casa Demo has it switched on, open at any
 * hour (so the demo never shows "opens when the restaurant does"), with three parties in the
 * queue: Selma (2, joined from her own phone: the demo's guest link below opens her place),
 * Haris (4, added by the host, with a note) and Lejla (3, added by the host and already called,
 * so the host's list and the guest page both show a called party).
 *
 * Called by seedPhase1() on the first seed and on every keepAlive, so it is idempotent: the
 * switch and settings only when the restaurant has none (an admin's later change is theirs), and
 * each party keyed by the business day (a replay of the same key changes nothing, so a demo
 * visitor who seats everyone does not see them come back within the day). The made-up names and
 * the fixed token hold nothing real; entries are deleted after 24 hours like any other.
 */
import { DemoBackend } from '../../backend/router';
import type { Identity, SqlDb } from '../../backend/types';
import { ACCOUNTS, RESTAURANT } from '../../brand';

const VENUE = RESTAURANT.dbId;
const WAITER: Identity = { role: 'authenticated', sub: ACCOUNTS.waiter.id, email: ACCOUNTS.waiter.email };
const GUEST: Identity = { role: 'anon', sub: null, email: null };
const HEADERS = { 'x-venue': RESTAURANT.slug };

/** Selma's place: the guest page of the demo opens at /waitlist/<this>. 64 hex characters, made up for the demo. */
export const DEMO_WAITLIST_TOKEN = 'de3a17157a11de3a17157a11de3a17157a11de3a17157a11de3a17157a11c0de';
export const demoWaitlistPath = () => `/waitlist/${DEMO_WAITLIST_TOKEN}`;

export async function seedWaitlist(db: SqlDb, _now: Date): Promise<void> {
  // A database without the waitlist migration has nothing to seed into.
  const ready = await db.query<{ ok: boolean }>(`SELECT to_regprocedure('public.staff_waitlist_add(text,integer,text,integer,text)') IS NOT NULL AS ok`);
  if (!ready.rows[0]?.ok) return;

  await db.query(
    `INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ($1::text::uuid, 'waitlist', true)
     ON CONFLICT (venue_id, feature) DO NOTHING`, [VENUE]);
  await db.query(
    `INSERT INTO public.waitlist_settings(venue_id, only_when_open) VALUES ($1::text::uuid, false)
     ON CONFLICT (venue_id) DO NOTHING`, [VENUE]);

  const backend = new DemoBackend(db);
  const must = async <T>(name: string, args: Record<string, unknown>, who: Identity): Promise<T> => {
    const { data, error } = await backend.rpc<T>(name, args, who, HEADERS);
    if (error) throw new Error(`${name}: ${error.message}${error.details ? ` (${error.details})` : ''}`);
    return data as T;
  };

  try {
    const day = (await db.query<{ day: string }>(`SELECT public.business_day(public.menu_time_now())::text AS day`)).rows[0]?.day ?? '';
    const key = (n: number) => `demo-waitlist-${n}-${day}`;
    const seeded = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.idempotency_keys WHERE scope = 'staff_waitlist_add' AND key LIKE $1`, [`demo-waitlist-%-${day}`]);
    if ((seeded.rows[0]?.n ?? 0) > 0) return;

    // Selma, from her own phone (the guest's own call, with the demo's fixed token).
    const selmaId = async () => (await db.query<{ id: string }>(`SELECT id FROM public.waitlist_entries WHERE token_hash = public.waitlist_hash($1)`, [DEMO_WAITLIST_TOKEN])).rows[0]?.id;
    if (!(await selmaId())) {
      await must('guest_join_waitlist', { _name: 'Selma', _party_size: 2, _device: 'casa-demo-device-selma-0001', _token: DEMO_WAITLIST_TOKEN }, GUEST);
    }
    const haris = await must<{ id: string }>('staff_waitlist_add', { _name: 'Haris', _party_size: 4, _note: 'Terrace if one frees up', _quote_minutes: null, _idempotency_key: key(2) }, WAITER);
    const lejla = await must<{ id: string }>('staff_waitlist_add', { _name: 'Lejla', _party_size: 3, _note: null, _quote_minutes: null, _idempotency_key: key(3) }, WAITER);
    await must('staff_waitlist_call', { _id: lejla.id, _idempotency_key: `demo-waitlist-call-${day}` }, WAITER);
    // They have been waiting a while: Lejla longest (and called 3 minutes ago), then Selma, then Haris.
    await db.query(
      `UPDATE public.waitlist_entries SET joined_at = public.menu_time_now() - make_interval(mins => v.waited),
              called_at = CASE WHEN id = $4::uuid THEN public.menu_time_now() - interval '3 minutes' ELSE called_at END
         FROM (VALUES ($1::uuid, 12), ($2::uuid, 7), ($3::uuid, 21)) AS v(id, waited)
        WHERE waitlist_entries.id = v.id`,
      [await selmaId(), haris.id, lejla.id, lejla.id]);
  } catch (error) {
    // The demo opens without the sample queue rather than not at all.
    console.warn('[demo] could not seed the waitlist', error);
  }
}
