/**
 * A pack's Android staff apps, as the Android build and make-assets.mjs need
 * them (README.md beside this folder says what the apps are).
 *
 * A pack lists its apps in restaurants/<id>/android/apps.json: per app its
 * kind (waiter or kitchen), its venue, its Android package name, its name
 * under the icon, and its look. The pack's apps.ts reads the same file, so
 * the web app knows the packages that open it. Each app opens one screen of
 * its venue's own website, whose address is in the pack's pack.ts (`sites`).
 * This puts the two together, per app:
 *
 *   flavour      its product flavour in app/build.gradle: the venue's slug in
 *                camelCase for the waiter app ("zelenaBasta"), with "Kitchen" after
 *                it for the kitchen app ("zelenaBastaKitchen")
 *   host         its venue's site, without https:// ("example.com")
 *   res          the folder of its icons and colours, which make-assets.mjs
 *                writes: restaurants/<id>/android/res/<flavour>/
 *
 *   node android/tools/pack-apps.mjs                the pack switched on (RESTAURANT, .restaurant, packs.json)
 *   node android/tools/pack-apps.mjs --pack <id>    another pack
 *
 * prints that as JSON. app/build.gradle runs it as it sets the build up.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, activePackId, packDir, packIds } from '../../scripts/pack/active.mjs';
import { importTs } from '../../scripts/pack/load-ts.mjs';

const KINDS = ['waiter', 'kitchen'];
const PACKAGE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const COLOUR = /^#[0-9A-Fa-f]{6}$/;

/** "zelena-basta" → "zelenaBasta": a name gradle can give a flavour and its tasks. */
const camel = (slug) => slug.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());

/** restaurants/<id>/android/apps.json, or no apps when the pack has none. */
export function appsFile(id = activePackId()) {
  return path.join(packDir(id), 'android', 'apps.json');
}

/**
 * The pack's apps with their flavour, host and folder. Throws a sentence that
 * names the mistake (a venue without a site, two apps with one flavour, a
 * package name Android refuses).
 */
export async function packApps(id = activePackId()) {
  if (!packIds().includes(id)) throw new Error(`No restaurant pack "${id}". Packs here: ${packIds().join(', ')}.`);
  const file = appsFile(id);
  const where = path.relative(ROOT, file).replace(/\\/g, '/');
  if (!existsSync(file)) return { pack: id, defaultVenue: null, apps: [] };
  const { default: pack } = await importTs(path.join(packDir(id), 'pack.ts'));
  const list = JSON.parse(readFileSync(file, 'utf8')).apps ?? [];
  const fail = (what) => { throw new Error(`${where}: ${what}`); };
  const flavours = new Set();
  const apps = list.map((app, i) => {
    const name = app.packageName ?? `app ${i + 1}`;
    if (!KINDS.includes(app.kind)) fail(`${name}: kind must be ${KINDS.join(' or ')}, not "${app.kind}"`);
    if (!pack.venues[app.venue]) fail(`${name}: "${app.venue}" is not a venue of the pack (${Object.keys(pack.venues).join(', ')})`);
    if (!PACKAGE.test(app.packageName ?? '')) fail(`${name}: the package name must look like com.example.waiter`);
    if (!String(app.label ?? '').trim()) fail(`${name}: an app needs a label, its name under the icon`);
    const site = pack.sites[app.venue];
    if (!site) fail(`${name}: its venue "${app.venue}" has no website of its own (sites in pack.ts), and the app opens one`);
    for (const key of ['colorPrimary', 'navigationColor', 'backgroundColor']) {
      if (!COLOUR.test(app.look?.[key] ?? '')) fail(`${name}: look.${key} must be a colour like #7E9B79`);
    }
    const flavour = camel(app.venue) + (app.kind === 'kitchen' ? 'Kitchen' : '');
    if (flavours.has(flavour)) fail(`${name}: two ${app.kind} apps for "${app.venue}"; a venue has one of each`);
    flavours.add(flavour);
    return {
      flavour,
      kind: app.kind,
      venue: app.venue,
      packageName: app.packageName,
      label: app.label,
      host: new URL(site.url).host,
      res: path.join(packDir(id), 'android', 'res', flavour),
      look: app.look,
    };
  });
  return { pack: id, defaultVenue: pack.defaultVenue, apps };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log('Prints the Android staff apps of a pack as JSON: node android/tools/pack-apps.mjs [--pack <id>]');
    process.exit(0);
  }
  const at = args.indexOf('--pack');
  try {
    console.log(JSON.stringify(await packApps(at === -1 ? undefined : args[at + 1]), null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
