import { beforeEach, describe, expect, it } from 'vitest';
import {
  cleanName, forgetWaitlistToken, isGone, isOff, minutesBetween, newWaitlistToken, paceExplanation, rememberWaitlistToken,
  savedWaitlistToken, staffErrorText, waitedText, waitlistDevice, waitlistErrorKey, waitlistStatusPath, PARTY_CHOICES,
} from './model';
import { WAITLIST_STRINGS, wordingLocale, wt, type WaitlistKey } from './strings';

beforeEach(() => { localStorage.clear(); });

describe('the guest\'s token and device', () => {
  it('makes 64 hex characters from the browser\'s random source, a new one each time', () => {
    const a = newWaitlistToken();
    const b = newWaitlistToken();
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(b).not.toBe(a);
  });

  it('keeps the place in this browser, forgets it, and ignores a stored value that is not a token', () => {
    expect(savedWaitlistToken()).toBeNull();
    const t = newWaitlistToken();
    rememberWaitlistToken(t);
    expect(savedWaitlistToken()).toBe(t);
    const key = Object.keys(localStorage).find((k) => k.includes('waitlist-token'));
    expect(key).toBeTruthy();
    forgetWaitlistToken();
    expect(savedWaitlistToken()).toBeNull();
    localStorage.setItem(key!, 'not a token');
    expect(savedWaitlistToken()).toBeNull();
  });

  it('keeps one device id and makes it once', () => {
    const d = waitlistDevice();
    expect(d.length).toBeGreaterThanOrEqual(16);
    expect(waitlistDevice()).toBe(d);
  });

  it('puts the token in the status link', () => {
    expect(waitlistStatusPath('abc')).toBe('/waitlist/abc');
  });
});

describe('names and numbers', () => {
  it('trims a name, drops control characters and cuts it at 30', () => {
    expect(cleanName('  Ana \n\t Maria  ')).toBe('Ana Maria');
    expect(cleanName('x'.repeat(40))).toHaveLength(30);
    expect(cleanName('<b>Ana</b>')).toBe('<b>Ana</b>'); // kept as text; the screens never render it as markup
    expect(cleanName('  ')).toBe('');
  });

  it('counts minutes between two instants, never below 0', () => {
    const now = new Date('2026-12-04T19:30:00Z');
    expect(minutesBetween('2026-12-04T19:12:30Z', now)).toBe(17);
    expect(minutesBetween('2026-12-04T20:00:00Z', now)).toBe(0);
    expect(minutesBetween(null, now)).toBe(0);
    expect(minutesBetween('nope', now)).toBe(0);
  });

  it('writes a wait for the host', () => {
    expect(waitedText(0)).toBe('0 min');
    expect(waitedText(59)).toBe('59 min');
    expect(waitedText(65)).toBe('1 h 05 min');
  });

  it('offers party sizes from 1 up to the restaurant\'s largest', () => {
    expect(PARTY_CHOICES(4)).toEqual([1, 2, 3, 4]);
    expect(PARTY_CHOICES(0)).toEqual([1]);
    expect(PARTY_CHOICES(99)).toHaveLength(30);
  });
});

describe('what the server\'s refusals say', () => {
  it('maps each refusal to its sentence and carries the largest party', () => {
    expect(waitlistErrorKey({ message: 'Waitlist off' }).key).toBe('off');
    expect(waitlistErrorKey({ message: 'Waitlist closed' }).key).toBe('closed');
    expect(waitlistErrorKey({ message: 'Waitlist paused' }).key).toBe('paused');
    expect(waitlistErrorKey({ message: 'Waitlist full' }).key).toBe('full');
    expect(waitlistErrorKey({ message: 'Waitlist name required' }).key).toBe('err_name');
    expect(waitlistErrorKey({ message: 'Waitlist party size', details: '8' })).toEqual({ key: 'err_party', detail: '8' });
    expect(waitlistErrorKey({ message: 'Waitlist rate limited' }).key).toBe('err_rate');
    expect(waitlistErrorKey({ message: 'Waitlist already waiting' }).key).toBe('err_already');
    expect(waitlistErrorKey(new Error('network'))).toEqual({ key: 'err_generic', detail: null });
    expect(waitlistErrorKey(null).key).toBe('err_generic');
  });

  it('knows an entry that is gone and a waitlist that is off', () => {
    expect(isGone({ message: 'Waitlist entry not found' })).toBe(true);
    expect(isGone({ code: 'P0002' })).toBe(true);
    expect(isGone({ message: 'other' })).toBe(false);
    expect(isOff({ message: 'Waitlist off' })).toBe(true);
    expect(isOff(undefined)).toBe(false);
  });

  it('says staff errors in words', () => {
    expect(staffErrorText({ message: 'This party is no longer in the queue' })).toMatch(/no longer in the queue/);
    expect(staffErrorText({ message: 'Waitlist table unknown' })).toMatch(/no such table/);
    expect(staffErrorText({ message: 'something odd' })).toBe('something odd');
    expect(staffErrorText(undefined)).toBe('Something went wrong');
  });
});

describe('where the estimate comes from', () => {
  it('says it is measured when it is, and the default when it is not', () => {
    expect(paceExplanation({ basis: 'history', per_party_minutes: 5, avg_table_minutes: 60, tables: 12, checks: 40 }))
      .toBe('Each party ahead adds about 5 min: tables stay occupied about 60 min on average (40 checks in the last 21 days) across 12 tables.');
    expect(paceExplanation({ basis: 'default', per_party_minutes: 10, avg_table_minutes: null, tables: 12, checks: 3 }))
      .toBe('Each party ahead adds 10 min, the restaurant\'s default: there are too few closed checks in the last 21 days (3 of 8 needed) to measure it.');
    expect(paceExplanation(undefined)).toBe('');
  });
});

describe('the guest\'s words', () => {
  const LOCALES = ['en', 'bs', 'hr', 'sr', 'ar'] as const;

  it('has every sentence in English, Bosnian, Croatian, Serbian and Arabic, with the same {n} slots', () => {
    for (const [key, entry] of Object.entries(WAITLIST_STRINGS)) {
      const slots = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
      for (const l of LOCALES) {
        expect(entry[l], `${key} ${l}`).toBeTruthy();
        expect(slots(entry[l]), `${key} ${l} slots`).toBe(slots(entry.en));
      }
    }
  });

  it('says "about N min", never an exact promise, and "Your table is ready, please come to the host"', () => {
    expect(wt('estimate', 'en', { n: 20 })).toBe('About 20 min');
    expect(wt('estimate', 'bs', { n: 20 })).toBe('Oko 20 min');
    expect(wt('ahead_n', 'en', { n: 2 })).toBe('2 parties ahead of you');
    expect(wt('ready', 'en')).toBe('Your table is ready');
    expect(wt('ready_sub', 'en')).toBe('Please come to the host.');
    for (const l of LOCALES) {
      for (const k of ['estimate', 'estimate_note'] as WaitlistKey[]) expect(WAITLIST_STRINGS[k][l]).not.toMatch(/\b(guarantee|garant|sigurno)\b/i);
    }
  });

  it('never asks for a phone number or an e-mail, and says what is kept and for how long', () => {
    for (const l of LOCALES) {
      expect(WAITLIST_STRINGS.privacy[l]).toMatch(/24/);
      expect(WAITLIST_STRINGS.name[l]).not.toMatch(/phone|telefon|mail|هاتف/i);
    }
    expect(WAITLIST_STRINGS.intro.en).toMatch(/No phone number needed/);
  });

  it('gives a Croatian or Serbian phone its own wording unless the guest picked a language', () => {
    expect(wordingLocale('bs', 'hr-HR', false)).toBe('hr');
    expect(wordingLocale('bs', 'sr-Latn-RS', false)).toBe('sr');
    expect(wordingLocale('bs', 'bs-BA', false)).toBe('bs');
    expect(wordingLocale('bs', 'hr-HR', true)).toBe('bs');
    expect(wordingLocale('en', 'hr-HR', false)).toBe('en');
    expect(wordingLocale('ar', 'sr', false)).toBe('ar');
    expect(wt('ready', 'hr')).toBe('Vaš stol je spreman');
    expect(wt('ready', 'sr')).toBe('Vaš sto je spreman');
    expect(wt('ready', 'bs')).toBe('Vaš sto je spreman');
  });
});
