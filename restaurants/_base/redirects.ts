/**
 * The pack's own permanent redirects, as the text of a _redirects file: old
 * addresses that moved (a pack's restaurants/<id>/hosting/_redirects). A new
 * restaurant has none.
 *
 * The app reads them (src/lib/legacy-redirects.ts) so a phone whose service
 * worker answers every address still lands where Netlify would send it. The
 * build reads the file itself (scripts/pack/site-plugin.ts).
 */
export default '';
