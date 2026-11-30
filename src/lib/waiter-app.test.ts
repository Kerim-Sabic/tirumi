/**
 * @vitest-environment node
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { packDir, publicFile } from '../../scripts/pack/active.mjs';
import { packApps } from '../../android/tools/pack-apps.mjs';
import pack from '../../restaurants/active/pack';
import { PACK_ID } from '../../restaurants/active/id';
import { inKitchenApp, inWaiterApp, KITCHEN_APP_PACKAGES, WAITER_APP_PACKAGES } from './waiter-app';

/**
 * The Android staff apps (android/README.md: a waiter app and a kitchen app
 * for each restaurant of a pack that has them) and the websites must name
 * each other, or the app opens with a browser's address bar and its alerts
 * are the browser's, not its own:
 *
 *   - each app names its site (app/build.gradle: hostName, launchUrl, from
 *     the pack's list and its sites);
 *   - each site names every app and the key they are signed with
 *     (/.well-known/assetlinks.json in the pack's public/, served by each site).
 *
 * One wrong letter in either is silent until a tablet shows an address bar.
 * These run for the pack switched on; restaurants/zelena-basta/android/apps.test.ts
 * holds Zelena Bašta's and Stari Mlin's four apps to their exact names.
 */

interface App { flavour: string; kind: 'waiter' | 'kitchen'; venue: string; packageName: string; label: string; host: string; res: string }

const root = (...p: string[]) => resolve(__dirname, '..', '..', ...p);
const gradle = readFileSync(root('android', 'app', 'build.gradle'), 'utf8').replace(/\r\n/g, '\n');
const manifest = readFileSync(root('android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
const { apps: APPS } = (await packApps(PACK_ID)) as { apps: App[] };
/** A static file of the pack's site, by its address. */
const siteFile = (address: string) => publicFile(address, PACK_ID) as string | null;
const read = (address: string) => readFileSync(siteFile(address)!, 'utf8');
const linked = (page: string, pattern: RegExp) => [...page.matchAll(pattern)].map((m) => m[1]);
/** The site's response headers: the pack's own rules (restaurants/<id>/hosting/_headers) and every site's (public/_headers), which the build puts together. */
const headerRules = () => [resolve(packDir(PACK_ID), 'hosting', '_headers'), root('public', '_headers')]
  .filter((file) => existsSync(file)).map((file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).join('\n');

describe('the Android staff apps', () => {
  it('are the pack\'s: the web app knows exactly the packages of its list', () => {
    expect([...WAITER_APP_PACKAGES].sort()).toEqual(APPS.filter((a) => a.kind === 'waiter').map((a) => a.packageName).sort());
    expect([...KITCHEN_APP_PACKAGES].sort()).toEqual(APPS.filter((a) => a.kind === 'kitchen').map((a) => a.packageName).sort());
  });

  it.runIf(APPS.length > 0).each(APPS)("$label opens its own restaurant's $kind screen", ({ venue, host, packageName, kind }) => {
    expect(pack.sites[venue]?.url).toBe(`https://${host}`);
    expect(kind === 'kitchen' ? KITCHEN_APP_PACKAGES : WAITER_APP_PACKAGES).toContain(packageName);
    expect(kind === 'kitchen' ? WAITER_APP_PACKAGES : KITCHEN_APP_PACKAGES).not.toContain(packageName);
  });

  it('the build makes one flavour per app of the list, each opening its own site', () => {
    expect(gradle).toContain("commandLine(['node', 'android/tools/pack-apps.mjs']");
    const flavours = gradle.slice(gradle.indexOf('    productFlavors {'), gradle.indexOf('    sourceSets {'));
    expect(flavours).toContain('create(app.flavour) {');
    expect(flavours).toContain('applicationId app.packageName');
    expect(flavours).toContain("resValue 'string', 'launcherName', app.label");
    expect(flavours).toContain("resValue 'string', 'hostName', host");
    // The waiter app opens /waiter, the kitchen app /kitchen.
    expect(flavours).toContain("resValue 'string', 'launchUrl', 'https://' + host + '/' + app.kind");
    expect(flavours).toContain("resValue 'string', 'providerAuthority', app.packageName + '.fileprovider'");
    expect(flavours).toContain("resValue 'string', 'assetStatements', assetStatements(host)");
    // A preview site stands in only when asked for; left alone every app opens its own site.
    expect(gradle).toContain("def hostOf = { app -> previewHost && app.venue == previewVenue ? previewHost : app.host }");
    expect(gradle).toContain("def previewHost = project.findProperty('previewHost')");
  });

  it.runIf(APPS.length > 0)('the sites vouch for exactly these apps, signed with one key', () => {
    const links = JSON.parse(read('/.well-known/assetlinks.json')) as {
      relation: string[];
      target: { namespace: string; package_name: string; sha256_cert_fingerprints: string[] };
    }[];
    expect(links.map((l) => l.target.package_name).sort()).toEqual(APPS.map((a) => a.packageName).sort());
    for (const link of links) {
      expect(link.relation).toEqual(['delegate_permission/common.handle_all_urls']);
      expect(link.target.namespace).toBe('android_app');
      expect(link.target.sha256_cert_fingerprints).toHaveLength(1);
      // SHA-256 of the signing certificate: 32 bytes, upper-case hex, colon-separated.
      expect(link.target.sha256_cert_fingerprints[0]).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    }
    expect(new Set(links.map((l) => l.target.sha256_cert_fingerprints[0])).size).toBe(1);
  });

  it('is the waiter screen only: no shortcuts to the floor or the kitchen', () => {
    expect(manifest).not.toContain('android.app.shortcuts');
    for (const { res } of APPS) {
      expect(existsSync(resolve(res, 'xml', 'shortcuts.xml'))).toBe(false);
    }
  });

  it.runIf(APPS.length > 0).each(['waiter', 'kitchen'].filter((kind) => APPS.some((a) => a.kind === kind)))(
    'every %s app is on its site to download, with the page that says how',
    (kind) => {
      const page = read(`/${kind}-app/index.html`);
      expect(page).toContain('noindex');
      const apks = linked(page, new RegExp(`(/${kind}-app/[A-Za-z0-9._-]+\\.apk)`, 'g'));
      expect(new Set(apks).size).toBeGreaterThanOrEqual(APPS.filter((a) => a.kind === kind).length);
      for (const address of apks) {
        const apk = readFileSync(siteFile(address) ?? root('missing'));
        // A zip (what an APK is), and a whole one.
        expect(apk.subarray(0, 2).toString(), address).toBe('PK');
        expect(apk.length, address).toBeGreaterThan(1_000_000);
      }
    },
  );

  it.runIf(APPS.some((a) => a.kind === 'kitchen'))('the kitchen page shows the kitchen icons, and the sites keep both pages fresh', () => {
    const page = read('/kitchen-app/index.html');
    const icons = linked(page, /(\/kitchen-app\/[A-Za-z0-9._-]+\.png)/g);
    expect(icons.length).toBeGreaterThan(0);
    for (const icon of icons) expect(readFileSync(siteFile(icon)!).subarray(1, 4).toString(), icon).toBe('PNG');
    const headers = headerRules();
    for (const path of ['/waiter-app/*', '/kitchen-app/*']) {
      expect(headers).toContain(`${path}\n  Cache-Control: no-cache`);
    }
  });

  it('the Manager and "all apps" pages are files of their own: kept fresh, out of search, and left to the network', () => {
    if (siteFile('/manager-app/index.html')) {
      const headers = headerRules();
      for (const path of ['/manager-app/*', '/apps/*']) {
        expect(headers).toContain(`${path}\n  Cache-Control: no-cache\n  X-Robots-Tag: noindex, nofollow`);
      }
    }
    // The service worker answers every address with the app unless told not to: these are not the app.
    const config = readFileSync(root('vite.config.ts'), 'utf8');
    const denylist = /navigateFallbackDenylist: \[(.*)\]/.exec(config)?.[1] ?? '';
    const patterns = [...denylist.matchAll(/\/\^(.*?)\/(?=,|$)/g)].map((m) => new RegExp(`^${m[1]}`));
    expect(patterns.length).toBeGreaterThanOrEqual(3);
    const denied = (path: string) => patterns.some((p) => p.test(path));
    for (const path of ['/manager-app/', '/apps/', '/waiter-app/', '/kitchen-app/', '/admin']) expect(denied(path), path).toBe(true);
    // And the app's own pages are not, the staff screens included: a reload during an internet
    // drop opens them from the cache (docs/offline.md).
    for (const path of ['/', `/menu/${pack.defaultVenue}/`, '/reserve/', '/applications', '/waiter', '/waiter/login', '/waiter/table/x/order', '/kitchen', '/till']) {
      expect(denied(path), path).toBe(false);
    }
  });

  it.runIf(Boolean(siteFile('/manager-app/index.html')))('the Manager page names each restaurant\'s own manifest and icons, and they exist', () => {
    const page = read('/manager-app/index.html');
    const files = linked(page, /["'(](\/[A-Za-z0-9/._-]+\.(?:webmanifest|png))["')]/g);
    expect(files.some((f) => f.endsWith('.webmanifest'))).toBe(true);
    for (const file of files) expect(siteFile(file), file).not.toBeNull();
    expect(page).toContain("location.replace('/admin')");
    expect(page).toContain('noindex');
  });

  it.runIf(Boolean(siteFile('/apps/index.html')))('the "all apps" page links every download page and every screen, and their icons exist', () => {
    const page = read('/apps/index.html');
    for (const href of ['/manager-app/', '/waiter-app/', '/kitchen-app/', '/admin', '/waiter/login', '/kitchen', '/tv', '/reserve/', '/menu/']) {
      expect(page, href).toContain(`href="${href}"`);
    }
    const icons = linked(page, /["'(](\/[A-Za-z0-9/._-]+\.png)["')]/g);
    expect(icons.length).toBeGreaterThan(0);
    for (const icon of icons) expect(siteFile(icon), icon).not.toBeNull();
  });

  it('shows alerts as its own, and asks Android for leave to', () => {
    expect(manifest).toContain('android.permission.POST_NOTIFICATIONS');
    expect(manifest).toContain('android:name=".TableAlertService"');
    expect(manifest).toContain('android.support.customtabs.trusted.TRUSTED_WEB_ACTIVITY_SERVICE');
    expect(manifest).toContain('com.google.androidbrowserhelper.trusted.NotificationPermissionRequestActivity');
    expect(existsSync(root('android', 'app', 'src', 'main', 'res', 'raw', 'table_alert.wav'))).toBe(true);
  });

  it("has its bell as images: a vector reaches Chrome empty and the alert wears Chrome's icon", () => {
    expect(manifest).toContain('android:resource="@drawable/ic_notification"');
    for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
      const png = readFileSync(root('android', 'app', 'src', 'main', 'res', `drawable-${density}`, 'ic_notification.png'));
      expect(png.subarray(1, 4).toString(), density).toBe('PNG');
    }
    expect(existsSync(root('android', 'app', 'src', 'main', 'res', 'drawable', 'ic_notification.xml'))).toBe(false);
    // The service is in the namespace's package, so ".TableAlertService" names it.
    const namespace = /namespace '([a-z0-9_.]+)'/.exec(gradle)?.[1] ?? '';
    const javaDir = root('android', 'app', 'src', 'main', 'java', ...namespace.split('.'));
    expect(readdirSync(javaDir)).toContain('TableAlertService.java');
    const service = readFileSync(resolve(javaDir, 'TableAlertService.java'), 'utf8');
    expect(service).toContain(`package ${namespace};`);
    // With the app's own package: by bare id the icon is looked up in Chrome's resources.
    expect(service).toContain('builder.setSmallIcon(Icon.createWithResource(this, R.drawable.ic_notification))');
  });

  it("the kitchen apps do not answer for the site, so a waiter's alerts are always the waiter app's", () => {
    // On a tablet with both of a restaurant's apps, Chrome takes ONE app that opens the site's
    // root address and looks for the alert service in that one only. Seen on the emulator: it
    // took a kitchen app that still had the link filter, found no service, and showed Chrome's
    // own prompt and alerts. So the kitchen apps take the main manifest's link filter out.
    const kitchen = readFileSync(root('android', 'app', 'src', 'kitchen', 'AndroidManifest.xml'), 'utf8');
    const removedFilter = kitchen.slice(kitchen.indexOf('<intent-filter'), kitchen.indexOf('</intent-filter>'));
    expect(removedFilter).toContain('tools:node="remove"');
    // It must be the main manifest's filter exactly, or nothing is taken out.
    for (const part of ['android:autoVerify="true"', 'android.intent.action.VIEW', 'android.intent.category.DEFAULT', 'android.intent.category.BROWSABLE', 'android:host="@string/hostName"', 'android:scheme="https"']) {
      expect(removedFilter, part).toContain(part);
      expect(manifest, part).toContain(part);
    }
    for (const name of [
      'android.permission.POST_NOTIFICATIONS',
      // As the main manifest names it: relative to the namespace.
      '.TableAlertService',
      'com.google.androidbrowserhelper.trusted.NotificationPermissionRequestActivity',
    ]) {
      expect(kitchen).toMatch(new RegExp(`android:name="${name.replace(/\./g, '\\.')}"\\s+tools:node="remove"`));
    }
    // Every kitchen flavour takes this file; the waiter apps have none: theirs is the main manifest, whole.
    expect(gradle).toContain("if (app.kind == 'kitchen') manifest.srcFile 'src/kitchen/AndroidManifest.xml'");
    expect(gradle.match(/manifest\.srcFile/g)).toHaveLength(1);
  });

  it('answers for the whole site, so Chrome can find its alert service', () => {
    // Chrome looks the service up by the scope of the site's service worker, "/". An app that
    // opens only /waiter is not found, and every alert is then Chrome's own, on Chrome's channel.
    expect(manifest).toContain('android:host="@string/hostName"');
    expect(manifest).not.toContain('android:pathPrefix');
    expect(manifest).toContain('android:autoVerify="true"');
  });

  it('declares every screen the launcher switches on by name, or it stops as it opens', () => {
    expect(manifest).toContain('com.google.androidbrowserhelper.trusted.ManageDataLauncherActivity');
    expect(manifest).toContain('com.google.androidbrowserhelper.trusted.FocusActivity');
  });

  it('takes each app\'s icons and colours from the pack', () => {
    expect(gradle).toContain('res.srcDirs = [app.res]');
  });

  it.runIf(APPS.length > 0).each(APPS)('$label has its icon in every density, and its colours', ({ res }) => {
    for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
      for (const file of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
        expect(existsSync(resolve(res, `mipmap-${density}`, file)), `${res} ${density} ${file}`).toBe(true);
      }
    }
    expect(existsSync(resolve(res, 'drawable-nodpi', 'splash.png'))).toBe(true);
    expect(readFileSync(resolve(res, 'values', 'colors.xml'), 'utf8')).toContain('ic_launcher_background');
  });

  it('keeps the signing key out of the repository', () => {
    const ignore = readFileSync(root('android', '.gitignore'), 'utf8');
    for (const line of ['keystore.properties', '*.jks', '*.keystore']) expect(ignore).toContain(line);
    expect(gradle).not.toMatch(/storePassword\s+['"][^'"]+['"]/);
  });
});

const memory = () => {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
};
const [waiter, otherWaiter = waiter] = WAITER_APP_PACKAGES;
const [kitchenApp, otherKitchen = kitchenApp] = KITCHEN_APP_PACKAGES;
const site = Object.values(pack.sites)[0]?.url ?? 'https://example.com';

describe.runIf(WAITER_APP_PACKAGES.length > 0)('inside the waiter app', () => {
  it('is known from the page the app opened, and for the rest of the visit', () => {
    const visit = memory();
    expect(inWaiterApp(`android-app://${waiter}/`, visit)).toBe(true);
    // The next page of the same visit has an ordinary referrer.
    expect(inWaiterApp(`${site}/waiter/login`, visit)).toBe(true);
    expect(inWaiterApp(`android-app://${otherWaiter}`, memory())).toBe(true);
  });

  it('is not a browser tab, another app, or a lookalike package', () => {
    expect(inWaiterApp('', memory())).toBe(false);
    expect(inWaiterApp(`${site}/`, memory())).toBe(false);
    expect(inWaiterApp('android-app://com.android.chrome/', memory())).toBe(false);
    expect(inWaiterApp(`android-app://${waiter}.evil/`, memory())).toBe(false);
  });

  it('still knows on its first page with storage switched off', () => {
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(inWaiterApp(`android-app://${waiter}/`, blocked)).toBe(true);
    expect(inWaiterApp(`${site}/waiter`, blocked)).toBe(false);
  });
});

describe.runIf(KITCHEN_APP_PACKAGES.length > 0 && WAITER_APP_PACKAGES.length > 0)('inside the kitchen app', () => {
  it('is known from the page the app opened, and for the rest of the visit', () => {
    const visit = memory();
    expect(inKitchenApp(`android-app://${kitchenApp}/`, visit)).toBe(true);
    expect(inKitchenApp(`${site}/waiter/login?to=kitchen`, visit)).toBe(true);
    expect(inKitchenApp(`android-app://${otherKitchen}`, memory())).toBe(true);
  });

  it('is not the waiter app, and the waiter app is not it', () => {
    const visit = memory();
    expect(inKitchenApp(`android-app://${waiter}/`, visit)).toBe(false);
    expect(inWaiterApp(`android-app://${kitchenApp}/`, memory())).toBe(false);
    // One visit is one app: what the kitchen app's visit remembers says nothing of the waiter app.
    const kitchen = memory();
    expect(inKitchenApp(`android-app://${kitchenApp}/`, kitchen)).toBe(true);
    expect(inWaiterApp(`${site}/kitchen`, kitchen)).toBe(false);
    expect(inKitchenApp('', memory())).toBe(false);
    expect(inKitchenApp(`android-app://${kitchenApp}.evil/`, memory())).toBe(false);
  });
});

describe.runIf(WAITER_APP_PACKAGES.length === 0 && KITCHEN_APP_PACKAGES.length === 0)('a pack without apps', () => {
  it('is never inside one, whatever opened the page', () => {
    expect(inWaiterApp('android-app://com.example.waiter/', memory())).toBe(false);
    expect(inKitchenApp('android-app://com.example.kitchen/', memory())).toBe(false);
  });
});
