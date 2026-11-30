import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseStaffVenue, rememberGuestVenue, venueFetch, venueForPath } from './current-venue';
import { activeVenue, menuHome, menuPath } from './venues';

describe('which restaurant a request is about', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => window.history.pushState({}, '', '/'));

  it('a menu page is its own restaurant’s', () => {
    expect(venueForPath('/menu/stari-mlin/')).toBe('stari-mlin');
    expect(venueForPath('/menu/zelena-basta/food/')).toBe('zelena-basta');
  });

  it('the rest of a guest’s visit is the restaurant of their table', () => {
    expect(venueForPath('/cart')).toBeNull();
    rememberGuestVenue('stari-mlin');
    expect(venueForPath('/cart')).toBe('stari-mlin');
    expect(venueForPath('/tab')).toBe('stari-mlin');
    expect(venueForPath('/table/7')).toBe('stari-mlin');
    // The website is Zelena Bašta's, whatever table the phone last sat at.
    expect(venueForPath('/')).toBeNull();
  });

  it('the TV board at the entrance is this site’s own restaurant’s, whatever table the device last sat at', () => {
    rememberGuestVenue('stari-mlin');
    expect(venueForPath('/tv')).toBe('zelena-basta');
    expect(venueForPath('/tv/')).toBe('zelena-basta');
    expect(venueForPath('/tvs')).toBeNull();
  });

  it('staff screens follow the owner’s pick, and nothing else', () => {
    rememberGuestVenue('stari-mlin');
    expect(venueForPath('/kitchen')).toBeNull();
    chooseStaffVenue('stari-mlin');
    expect(venueForPath('/admin/orders')).toBe('stari-mlin');
    expect(venueForPath('/waiter')).toBe('stari-mlin');
    expect(venueForPath('/till')).toBe('stari-mlin');
    chooseStaffVenue(null);
    expect(venueForPath('/admin')).toBeNull();
  });

  it('database requests carry it; edge functions and sign-in do not', async () => {
    const seen: (string | null)[] = [];
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      seen.push(new Headers(init?.headers).get('x-venue'));
      return new Response('[]');
    });
    window.history.pushState({}, '', '/menu/stari-mlin/');
    try {
      await venueFetch('https://x.supabase.co/rest/v1/menu_items?select=*', { headers: { apikey: 'k' } });
      await venueFetch('https://x.supabase.co/rest/v1/rpc/guest_search_menu', { method: 'POST' });
      await venueFetch('https://x.supabase.co/functions/v1/create-waiter', { method: 'POST' });
      await venueFetch('https://x.supabase.co/auth/v1/token', { method: 'POST' });
    } finally {
      spy.mockRestore();
    }
    expect(seen).toEqual(['stari-mlin', 'stari-mlin', null, null]);
  });

  it('keeps the headers the request already had', async () => {
    let headers: Headers | null = null;
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      headers = new Headers(init?.headers);
      return new Response('[]');
    });
    window.history.pushState({}, '', '/menu/zelena-basta/');
    try {
      await venueFetch('https://x.supabase.co/rest/v1/orders', { headers: { apikey: 'k', Authorization: 'Bearer t' } });
    } finally {
      spy.mockRestore();
    }
    expect(headers!.get('apikey')).toBe('k');
    expect(headers!.get('authorization')).toBe('Bearer t');
    expect(headers!.get('x-venue')).toBe('zelena-basta');
  });

  it('“back to the menu” returns a guest to their own restaurant', () => {
    expect(menuPath()).toBe('/menu/zelena-basta/');
    rememberGuestVenue('stari-mlin');
    expect(activeVenue()).toBe('stari-mlin');
    expect(menuPath()).toBe('/menu/stari-mlin/');
    expect(menuHome('table=7')).toBe('/menu/stari-mlin/?table=7');
    // Browsing a menu wins over the table they sat at.
    window.history.pushState({}, '', '/menu/zelena-basta/');
    expect(menuPath()).toBe('/menu/zelena-basta/');
  });

  it('a slug that is not a restaurant’s is never stored', () => {
    rememberGuestVenue('../evil');
    expect(venueForPath('/cart')).toBeNull();
    rememberGuestVenue('nowhere');
    expect(activeVenue()).toBe('zelena-basta');
  });
});
