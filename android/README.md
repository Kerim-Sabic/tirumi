# The waiter and kitchen apps for Android

One project makes every staff app of a restaurant pack: a waiter app and a
kitchen app for each of its restaurants, or only one of the two. A pack
without apps has none, and its screens work in the browser as they are.

Each app is one screen and nothing else. A waiter signs in, works the shift
and signs out; the kitchen's tablet stays on the kitchen screen.

Which apps a pack has is the pack's: `restaurants/<id>/android/apps.json`
(below). Its `README.md` beside that file lists them with their packages and
download pages (the pack that ships with the repository has one to copy).

Tablets get them from the restaurant's own site, at `/waiter-app/` and
`/kitchen-app/` (pages in the pack's `public/`). The manager's phone has no
app file: the admin added to the Home Screen is its app, and `/manager-app/`
says how. `/apps/` lists all three and every link.

## What the app is

A Trusted Web Activity: the app opens `https://<site>/waiter` (or `/kitchen`)
full screen in Chrome, with no address bar. It is the same web app the browser
shows, so a new version of the screen reaches every tablet by itself; the APK
only changes when something in this folder, or in the pack's list, does.

What the waiter APK adds to a browser tab:

- **Alerts with the screen off.** New orders, guest calls and bill requests
  are web push notifications (`supabase/functions/notify-staff`,
  `public/sw-push.js`). Chrome hands each one to the app
  (`TableAlertService.java`), which shows it on its own channel, **Orders,
  calls and bills**: high importance, on the lock screen, with the app's own
  chime (three rising notes, twice) and a long vibration.
- **No double ringing.** While the waiter screen is open and in front, the
  page rings itself and marks its notification silent; the app shows that one
  on a second, soundless channel.
- **Only the waiter screen.** Inside the app the floor monitor button and the
  manager's sign-in link are hidden, and a kitchen account is sent back
  (`src/lib/waiter-app.ts`).

The kitchen app:

- **The kitchen screen, full screen.** Its icon is the restaurant's mark on a
  dark ground, so it is told apart from the waiter app.
- **Rings by itself, stays on.** The kitchen screen plays its own chime for a
  new order (and repeats it) and keeps the tablet's screen on while it is
  showing. That is the page's sound, so it follows the tablet's **media**
  volume, not the notification volume.
- **Only the kitchen screen.** Inside the app every sign-in goes on to the
  kitchen screen, and the manager's links are hidden (`src/lib/waiter-app.ts`).
- **No notifications, and no claim on the site's links.** The kitchen apps
  leave out the alert service, the notification permission and the link
  filter (`app/src/kitchen/AndroidManifest.xml`). To show an alert, Chrome
  takes one installed app that opens the site's root address and looks for
  the alert service in that one only; on the emulator, a kitchen app that
  still had the link filter was the one taken, and the waiter's alerts became
  Chrome's own. Without the filter the kitchen app is never taken, so on a
  tablet with both of a restaurant's apps a waiter's alerts are always the
  waiter app's (tried in both orders of opening).

The site and the app name each other, or the app shows an address bar and its
alerts are Chrome's:

- the app names its site (`app/build.gradle`: `hostName`, `launchUrl`, from
  the pack's `sites`);
- the site names every app of the pack and the key they are signed with
  (`/.well-known/assetlinks.json` in the pack's `public/`, served by each of
  its sites).

`src/lib/waiter-app.test.ts` holds the two to each other.

## Giving a pack its apps

1. **The list.** `restaurants/<id>/android/apps.json`, one entry per app:

   ```json
   {
     "apps": [
       {
         "kind": "waiter",
         "venue": "<venue slug>",
         "packageName": "com.example.waiter",
         "label": "Example Waiter",
         "look": {
           "icon": "/icons/maskable-512.png",
           "colorPrimary": "#7E9B79",
           "navigationColor": "#F7F4EC",
           "backgroundColor": "#F7F4EC"
         }
       }
     ]
   }
   ```

   `kind` is `waiter` or `kitchen`. The venue must have a site of its own
   (`sites` in the pack's `pack.ts`): the app opens it. `look.icon` is a
   square icon by its address on the site (the pack's `public/`); a kitchen
   app adds `"redrawn": { "ground": "#1F2925", "mark": "#FFFFFF" }`, the two
   colours its mark is redrawn in. The package name is the app's identity on
   every tablet: never change it once an app is handed out.
2. **The part.** `restaurants/<id>/apps.ts` gives the web app the same list
   (copy the apps.ts of a pack that has apps), so the screens know when an app opened
   them.
3. **The icons.** `node android/tools/make-assets.mjs` draws each app's icons,
   splash and colours into `restaurants/<id>/android/res/<flavour>/`. Commit
   them.
4. **The key and the site.** Make a signing key (below), put its fingerprint
   and every package in the pack's `public/.well-known/assetlinks.json`, and
   the download pages and APKs in its `public/waiter-app/` and
   `public/kitchen-app/`.

Each app is a product flavour in `app/build.gradle`, named after its
restaurant: the venue's slug in camelCase for the waiter app (`zelenaBasta`),
with `Kitchen` after it for the kitchen app (`zelenaBastaKitchen`).
`node android/tools/pack-apps.mjs` prints what the build will make.

## Setting up a tablet

1. Update **Chrome** (Play Store) and make it the default browser.
2. Open the site's `/waiter-app/` page in Chrome, tap **Download the app**,
   then **Open**. The first time, allow Chrome to install apps (**Settings →
   Allow from this source**), go back and tap **Install**.
3. **Wait a minute with the tablet online**, then open the app and sign in
   as the waiter. Android checks the app's link to the site in that minute
   (Settings → Apps → the app → **Open by default** then says *1 verified
   link*), and Chrome hands alerts to the app only once it has.
4. Turn on **Alerts on lock screen**, tap **Allow**, then **Send a test** and
   lock the screen: it rings within 10 seconds. The question must be
   Android's own, *Allow <the app's name> to send you notifications?* If it
   is the site asking instead (*<the site> wants to send you notifications*),
   press Back, close the app, check **Open by default** (if it says no
   verified links, tap **Add link** and tick the site), and open the app
   again.
5. Settings → Apps → the app → **Battery → Unrestricted**. The same for
   Chrome. On Samsung also add both to **Never sleeping apps**.
6. Notification volume up; Do Not Disturb off during service. A tablet that
   stays in one place stays on its charger.

If the app shows an address bar at the top, Chrome could not check the site's
`assetlinks.json`: the tablet was offline the first time, or the file on the
site does not name this key. Open the app again with the tablet online.

### The kitchen's tablet

1. Update **Chrome** and make it the default browser.
2. Open the site's `/kitchen-app/` page in Chrome, **Download the app**,
   **Open**, **Install**.
3. Open the app and sign in with the kitchen account.
4. Pick the station, tap **Test sound**; if it says **Sound blocked — tap to
   enable**, tap it.
5. Media volume all the way up. The tablet stays on its charger with the app
   open: the screen stays on by itself.
6. Settings → Apps → the app → **Battery → Unrestricted**, and the same for
   Chrome.

## Building

Needs Android Studio (its JDK and the Android SDK), Node.js with `npm ci`
done at the repository root (the build reads the pack through
`tools/pack-apps.mjs`), and the pack's signing key.

```bash
cd android
JAVA_HOME="C:/Program Files/Android/Android Studio/jbr" \
WAITER_KEYSTORE_PROPERTIES="C:/Users/<you>/Documents/waiter-app-signing/keystore.properties" \
./gradlew assembleRelease
```

It builds the apps of the pack switched on in the repository (`npm run use`);
`-Ppack=<id>` builds another's. The APKs land in
`app/build/outputs/apk/<flavour>/release/`. To put them on the sites, copy
them over the APKs in the pack's `public/waiter-app/` and
`public/kitchen-app/` and deploy.

For every APK handed out, raise `versionCode` and `versionName` in
`app/build.gradle` first (and the version on the download pages): Android
refuses to install a lower `versionCode` over a higher one.

The icons, the splash image, the colours and the chime are made from the
pack's brand files by `node android/tools/make-assets.mjs` and committed;
run it again only when the brand changes.

`namespace` in `app/build.gradle` is the Java package of
`TableAlertService.java` and of the generated `R` class, not any app's
identity (that is each app's package name, from the pack). It stays as it is.

## The signing key

The key is **not** in this repository: each pack's apps are signed with the
key of whoever builds them for that restaurant, kept on that computer
(`keystore.properties` names the key file and holds its password). The pack's
`android/README.md` says where its key is.

Keep a copy of the key somewhere safe. Every update of any of the apps must be
signed with it: Android refuses an update signed with another key, and the
sites vouch for this key's fingerprint only. If it is lost, the apps must be
uninstalled from every tablet and installed again under a new key, and the
pack's `public/.well-known/assetlinks.json` changed to the new fingerprint.

A new key:

```bash
keytool -genkeypair -v -keystore waiter-apps.jks -alias waiter-apps -keyalg RSA -keysize 2048 -validity 10000
keytool -list -v -keystore waiter-apps.jks -alias waiter-apps   # the SHA-256 line is the fingerprint
```

`local.properties` (where the Android SDK is) and `keystore.properties` are
ignored by git.

## Testing before a release

A pull request's preview site serves the same `assetlinks.json`, so the whole
hand-off can be tried before a merge. `-PpreviewHost` points the apps of the
pack's main restaurant (its default venue; `-PpreviewVenue=<slug>` for
another) at the preview:

```bash
./gradlew assemble<Flavour>Release -PpreviewHost=deploy-preview-NN--<netlify-site>.netlify.app
adb install -r app/build/outputs/apk/<flavour>/release/app-<flavour>-release.apk
```

Never hand such a build to a waiter: it opens the preview site. The same
switch works for the kitchen app (`assemble<Flavour>KitchenRelease`).

What to check on a tablet or an emulator with Chrome:

- the app opens the waiter sign-in with **no address bar**;
- turning alerts on shows **Android's** permission prompt, not Chrome's;
- an alert appears under the app's name on **Orders, calls and bills**
  (`adb shell dumpsys notification --noredact`, look for the package and
  `channel=table_alerts`);
- `adb shell dumpsys deviceidle force-idle`, then a waiter call: it still
  rings.

After installing a test build, run `adb shell pm verify-app-links --re-verify
<package>` and wait until `adb shell pm get-app-links <package>` says
`verified` before opening the app: opened sooner, Chrome does not find the
app's alert service and asks for notifications itself.
