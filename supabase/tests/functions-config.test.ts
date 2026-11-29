/**
 * @vitest-environment node
 *
 * The server functions name no restaurant: what each needs to know comes from
 * its settings (supabase/functions/_shared/restaurant.ts, http.ts), and the
 * values a pack gives them come from scripts/provision/env.ts. These tests
 * pin that the two sides agree: a setting the tool writes is the one a
 * function reads.
 */
import { afterEach, describe, expect, it } from 'vitest';
import fixturePack from '../../restaurants/fixture/pack';
import fixtureSetup from '../../restaurants/fixture/setup';
import { STAFF_DOMAIN } from '../../scripts/provision/check';
import { functionSettings, slugKey } from '../../scripts/provision/env';
import { allowedOrigins, corsHeaders } from '../functions/_shared/http';
import {
  DEFAULT_STAFF_EMAIL_DOMAIN, isWaiterAddress, slugKey as functionSlugKey, staffEmail, venueSecret, waiterUsername,
} from '../functions/_shared/restaurant';

/** The functions read their settings from Deno.env; here they are given a pack's. */
function withSettings(settings: Record<string, string>) {
  (globalThis as { Deno?: unknown }).Deno = { env: { get: (name: string) => settings[name] } };
}
afterEach(() => { delete (globalThis as { Deno?: unknown }).Deno; });

const from = (origin: string) => new Request('https://project.example/functions/v1/x', { headers: { origin } });
const read = (settings: Record<string, string>) => (name: string) => settings[name];

describe('which sites may call the functions from a browser', () => {
  it('is the pack\'s own sites, once its settings are set', () => {
    withSettings(functionSettings(fixturePack, fixtureSetup));
    expect(allowedOrigins()).toEqual(['https://zelenabasta.example', 'https://starimlin.example']);
    expect(corsHeaders(from('https://zelenabasta.example'))['Access-Control-Allow-Origin']).toBe('https://zelenabasta.example');
    expect(corsHeaders(from('https://starimlin.example'))['Access-Control-Allow-Origin']).toBe('https://starimlin.example');
    // Another site is not let in: the answer names the pack's first one.
    expect(corsHeaders(from('https://elsewhere.example'))['Access-Control-Allow-Origin']).toBe('https://zelenabasta.example');
  });

  it('also lets in the addresses the setup names besides the sites (an old domain, a preview)', () => {
    withSettings(functionSettings(fixturePack, { ...fixtureSetup, functions: { extraOrigins: ['https://preview.starimlin.example'] } }));
    expect(allowedOrigins()).toEqual(['https://zelenabasta.example', 'https://starimlin.example', 'https://preview.starimlin.example']);
    expect(corsHeaders(from('https://preview.starimlin.example'))['Access-Control-Allow-Origin']).toBe('https://preview.starimlin.example');
  });

  it('is nobody\'s site until then: a developer\'s own machine only', () => {
    withSettings({});
    expect(allowedOrigins()).toEqual(['http://localhost:8080', 'http://localhost:5173']);
  });
});

describe('a waiter\'s sign-in address', () => {
  it('names no restaurant unless the setup names a domain of its own', () => {
    expect(staffEmail('amra', read(functionSettings(fixturePack, fixtureSetup)))).toBe(`amra@${DEFAULT_STAFF_EMAIL_DOMAIN}`);
    expect(DEFAULT_STAFF_EMAIL_DOMAIN).toBe('waiter.staff.local');
    const own = functionSettings(fixturePack, { ...fixtureSetup, functions: { staffEmailDomain: 'waiter.zelena-basta.local' } });
    expect(staffEmail('marko', read(own))).toBe('marko@waiter.zelena-basta.local');
  });

  it('is recognised by its shape, whatever the setting says now', () => {
    expect(waiterUsername('marko@waiter.zelena-basta.local')).toBe('marko');
    expect(waiterUsername('amra@waiter.staff.local')).toBe('amra');
    expect(isWaiterAddress('owner@zelenabasta.example')).toBe(false);
    expect(isWaiterAddress('someone@waiter.example.com')).toBe(false);
  });

  it('has one rule for a domain, in the pack\'s check and in the functions', () => {
    for (const domain of ['waiter.staff.local', 'waiter.zelena-basta.local', 'waiter.stari-mlin.local']) {
      expect(STAFF_DOMAIN.test(domain), domain).toBe(true);
      expect(staffEmail('a', read({ STAFF_EMAIL_DOMAIN: domain }))).toBe(`a@${domain}`);
    }
    for (const domain of ['zelenabasta.ba', 'waiter.local', 'staff.zelena.local']) {
      expect(STAFF_DOMAIN.test(domain), domain).toBe(false);
      expect(() => staffEmail('a', read({ STAFF_EMAIL_DOMAIN: domain }))).toThrow(/must look like waiter\.<name>\.local/);
    }
  });
});

describe('a venue\'s own settings', () => {
  it('are named by one rule on both sides', () => {
    for (const slug of ['zelena-basta', 'stari-mlin', 'cafe2', 'a-b-c']) expect(slugKey(slug)).toBe(functionSlugKey(slug));
    const settings = functionSettings(fixturePack, fixtureSetup);
    expect(venueSecret('TRANSLATE_ABOUT', 'zelena-basta', read(settings))).toBe('Zelena Bašta, a garden grill restaurant in Mostar');
    expect(venueSecret('TRANSLATE_NAMES', 'zelena-basta', read(settings))).toBe('Zelena Bašta, Ćevapi, Pljeskavica, Tufahija, Hurmašica');
    expect(venueSecret('TRANSLATE_ABOUT', 'stari-mlin', read(settings))).toBe('Stari Mlin, an Italian restaurant by the river in Travnik');
  });

  it('read a number set under the venue\'s own name', () => {
    expect(venueSecret('WHATSAPP_PHONE_ID', 'zelena-basta', read({ WHATSAPP_PHONE_ID_ZELENA_BASTA: '123' }))).toBe('123');
    expect(venueSecret('WHATSAPP_PHONE_ID', 'stari-mlin', read({ WHATSAPP_PHONE_ID_STARI_MLIN: '456' }))).toBe('456');
  });
});
