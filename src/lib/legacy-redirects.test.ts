import { describe, expect, it } from 'vitest';
import { legacyRedirect, parseRedirects } from './legacy-redirects';

describe('old addresses, followed by the app', () => {
  // A phone that had opened the site before showed "Page not found" for an
  // old address: its service worker answered, not Netlify's redirects.
  it('follows the rules every site starts with: the photos folder is no page', () => {
    expect(legacyRedirect('/site')).toBe('/');
    expect(legacyRedirect('/site/')).toBe('/');
  });

  it('knows nothing else', () => {
    expect(legacyRedirect('/menu/zelena-basta/')).toBeNull();
    expect(legacyRedirect('/this-page-does-not-exist')).toBeNull();
  });

  it('reads only exact permanent redirects, never the app fallback or comments', () => {
    const map = parseRedirects('# note\n/old.html   /new/   301\n/*   /index.html   200\n\n/gone   /x   404\n');
    expect([...map]).toEqual([['/old.html', '/new/']]);
  });
});
