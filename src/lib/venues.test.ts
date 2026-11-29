import { describe, expect, it } from 'vitest';
import { DEFAULT_VENUE, VENUES, menuBase, menuCategoryPath, menuHome, menuPath, ownSiteElsewhere, qrOrigin, venueByDbId, venueBySlug } from './venues';

describe('venues', () => {
  it('puts each restaurant’s menu under its own address', () => {
    expect(DEFAULT_VENUE).toBe('zelena-basta');
    expect(menuBase()).toBe('/menu/zelena-basta');
    expect(menuBase('stari-mlin')).toBe('/menu/stari-mlin');
  });

  it('gives every page its address with the trailing slash the host serves it at', () => {
    expect(menuPath()).toBe('/menu/zelena-basta/');
    expect(menuPath('stari-mlin')).toBe('/menu/stari-mlin/');
    expect(menuCategoryPath('food')).toBe('/menu/zelena-basta/food/');
  });

  it('keeps the table and token on the menu home, and drops an empty query', () => {
    expect(menuHome(new URLSearchParams({ table: '7', token: 'abc' }))).toBe('/menu/zelena-basta/?table=7&token=abc');
    expect(menuHome('?table=7')).toBe('/menu/zelena-basta/?table=7');
    expect(menuHome('')).toBe('/menu/zelena-basta/');
    expect(menuHome(null)).toBe('/menu/zelena-basta/');
  });

  it('only answers for restaurants that are live', () => {
    expect(venueBySlug('zelena-basta')?.name).toBe('Zelena Bašta');
    expect(VENUES['stari-mlin'].live).toBe(true);
    expect(venueBySlug('stari-mlin')?.name).toBe('Stari Mlin');
    expect(venueBySlug('drinks')).toBeNull();
    expect(venueBySlug(undefined)).toBeNull();
  });

  it('matches the database’s fixed restaurant ids', () => {
    expect(venueByDbId('a5000000-0000-4000-8000-000000000001')?.slug).toBe('zelena-basta');
    expect(venueByDbId('a5000000-0000-4000-8000-000000000002')?.slug).toBe('stari-mlin');
    expect(venueByDbId(null)).toBeNull();
  });
});

describe('a restaurant with a site of its own', () => {
  // This build is Zelena Bašta's (no VITE_HOME_VENUE), and shows no restaurant in place (no VITE_PREVIEW_VENUES).
  it('is shown on its own site: its pages are forwarded there, its QR codes carry its address', () => {
    expect(ownSiteElsewhere('stari-mlin')).toBe('https://starimlin.example');
    expect(qrOrigin('stari-mlin')).toBe('https://starimlin.example');
  });

  it('leaves Zelena Bašta, an unknown restaurant and an address naming none where they are', () => {
    expect(ownSiteElsewhere('zelena-basta')).toBeNull();
    expect(ownSiteElsewhere('drinks')).toBeNull();
    expect(ownSiteElsewhere(undefined)).toBeNull();
    expect(qrOrigin('zelena-basta')).toBe(location.origin);
  });
});
