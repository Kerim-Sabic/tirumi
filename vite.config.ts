import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";
import { demoBuild } from "./scripts/demo-build";
import { ensureActivePack } from "./scripts/pack/active.mjs";
import { importTs } from "./scripts/pack/load-ts.mjs";

/**
 * The offline demo (docs/demo-mode.md) is always Casa Demo's pack,
 * restaurants/casademo, whatever pack this checkout has switched on: a demo
 * built over a real restaurant's pack would carry that restaurant's names,
 * photographs and files. The mode is read from the command line here, before
 * the pack is switched on; `isDemo` below checks the result.
 */
const DEMO_PACK = "casademo";
const cliMode = (() => {
  const args = process.argv;
  const at = args.findIndex((arg) => arg === "--mode" || arg === "-m");
  if (at !== -1) return args[at + 1];
  return args.find((arg) => arg.startsWith("--mode="))?.slice("--mode=".length);
})();
const demoCommand = cliMode === "demo" || process.env.VITE_DEMO_MODE === "true";

/*
 * The values the offline demo and the end-to-end build need. They used to be
 * .env.demo and .env.e2e; they live here now, because the repository allows no
 * .env file but .env.example. Every value is deliberately fake: the hosts do
 * not exist, so a build of these modes can never reach a real project or a
 * payment endpoint. Vite gives process.env precedence over .env files, and a
 * variable already set in the shell still wins (??=), as it did before.
 */
const MODE_DEFAULTS: Record<string, Record<string, string>> = {
  demo: {
    // The offline demo: no Supabase project; src/demo answers every request in the browser.
    VITE_DEMO_MODE: "true",
    VITE_SUPABASE_URL: "https://demo.tirumi.invalid",
    VITE_SUPABASE_PROJECT_ID: "demo",
    VITE_SUPABASE_PUBLISHABLE_KEY: "demo-publishable-key-not-real",
    VITE_SENTRY_DSN: "",
  },
  e2e: {
    // Playwright intercepts every Supabase call (e2e/fixtures.ts); the host is a dead end if one is missed.
    VITE_SUPABASE_URL: "https://e2e.invalid",
    VITE_SUPABASE_PROJECT_ID: "e2e",
    VITE_SUPABASE_PUBLISHABLE_KEY: "e2e-anon-key-not-real",
    VITE_SENTRY_DSN: "",
    VITE_MONRI_ENABLED: "false",
    // The second venue's pages are shown on the first venue's site in the browser tests (src/lib/venues.ts, liveFromEnv).
    VITE_PREVIEW_VENUES: "stari-mlin",
  },
};
for (const [key, value] of Object.entries(MODE_DEFAULTS[cliMode ?? ""] ?? {})) process.env[key] ??= value;
/** The pack this checkout uses, to switch back to once a demo build is written. */
const checkoutPack = process.env.RESTAURANT;
if (demoCommand) process.env.RESTAURANT = DEMO_PACK;

// Every dev server and build is of the restaurant pack that is switched on (restaurants/README.md).
const activePack = ensureActivePack({ quiet: false });

/**
 * What reads the pack, loaded now that it is switched on (scripts/pack/load-ts.mjs
 * says why not with an import above): the pages written for search engines,
 * the pack's static files and hosting rules (scripts/pack/site-plugin.ts),
 * and the service worker's per-restaurant cache key.
 */
type BuildModules = typeof import("./scripts/pack/build-modules");
const { appManifests, hosting, homeOf, menuDataCacheKey, packSite, seoPrerender } = await (importTs("scripts/pack/build-modules.ts") as Promise<BuildModules>);

/**
 * The site's home venue: the pack's default, or VITE_HOME_VENUE for a second
 * site of the same pack (src/lib/home-venue.ts). Its installed app is the one
 * this build writes to /manifest.webmanifest.
 */
const homeVenue = (mode: string) => process.env.VITE_HOME_VENUE ?? loadEnv(mode, process.cwd(), "VITE_").VITE_HOME_VENUE;

/**
 * The offline demo (docs/demo-mode.md): `vite --mode demo`, or any mode with
 * VITE_DEMO_MODE=true in the environment. It starts from src/demo/entry.ts,
 * has no service worker and no search-engine pages, and builds to dist-demo.
 */
const isDemo = (mode: string) => mode === "demo" || process.env.VITE_DEMO_MODE === "true"
  || loadEnv(mode, process.cwd(), "VITE_").VITE_DEMO_MODE === "true";

/** A demo build over any other pack is refused, with a sentence (a mode whose .env file turns demo mode on is caught here). */
function demoPackCheck(mode: string) {
  if (isDemo(mode) && activePack !== DEMO_PACK) {
    throw new Error(`Demo mode is always built with the ${DEMO_PACK} pack, but ${activePack} is switched on. Run it as \`vite --mode demo\` (npm run dev:demo, npm run build:demo), or set RESTAURANT=${DEMO_PACK}.`);
  }
}

function switchBack() {
  if (checkoutPack === undefined) delete process.env.RESTAURANT; else process.env.RESTAURANT = checkoutPack;
  ensureActivePack({ quiet: false });
}

/** After a demo build, the checkout's own pack is switched back on, so its type check, tests and next build see it again. */
const restoreCheckoutPack = () => ({
  name: "tableflow-restore-checkout-pack",
  apply: "build" as const,
  // Also when the build fails, which skips closeBundle.
  buildEnd(error?: Error) { if (error) switchBack(); },
  closeBundle() { switchBack(); },
});

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => (demoPackCheck(mode), {
  // A constant in every build, so the normal build drops everything demo mode guards (src/lib/home-venue.ts).
  define: { __TABLEFLOW_DEMO_BUILD__: JSON.stringify(isDemo(mode)) },
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    // The pack's static files over public/, its hosting rules, and index.html's head.
    packSite(),
    react(),
    mode === "development" && componentTagger(),
    isDemo(mode) && demoBuild(),
    isDemo(mode) && demoCommand && restoreCheckoutPack(),
    // Real HTML for crawlers that run no JavaScript, robots.txt, sitemap.xml, llms.txt.
    !isDemo(mode) && seoPrerender(),
    !isDemo(mode) && VitePWA({
      // Registered and updated by src/lib/app-update.ts, which applies a new
      // version at a safe moment instead of leaving the old one on screen.
      registerType: "prompt",
      injectRegister: false,
      includeAssets: hosting.offlineAssets,
      manifest: appManifests[homeOf(homeVenue(mode))],
      workbox: {
        globPatterns: ["**/*.{js,css,html,woff2}"],
        // The menu's huge optimized image set is runtime-cached instead; the admin's first page is left to the network, as the admin is (navigateFallbackDenylist).
        globIgnores: ["**/menu/**", "**/manager-shell.html"],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        // Takes over from a version too old to take this one (public/sw-rescue.js);
        // shows waiters' lock-screen alerts and opens the waiter screen from one (public/sw-push.js).
        importScripts: ["sw-rescue.js", "sw-push.js"],
        navigateFallback: "index.html",
        // A pack's download pages are files of their own (/waiter-app/, /kitchen-app/, /manager-app/, /apps/): left to the network, not answered with the app.
        // The staff screens (/waiter…, /kitchen, /till) are answered with the app: a reload during an internet drop opens them from
        // the cache, with this device's kept copy and queue (docs/offline.md). The admin has its own first page (manager-shell.html).
        navigateFallbackDenylist: [/^\/admin/, /^\/(waiter|kitchen|manager)-app(\/|$)/, /^\/apps(\/|$)/],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/menu/") && url.pathname.endsWith(".webp"),
            handler: "CacheFirst",
            options: { cacheName: "menu-images", expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 30 } },
          },
          {
            urlPattern: ({ url }) => /\/rest\/v1\/(categories|subcategories|menu_items)/.test(url.pathname),
            handler: "NetworkFirst",
            options: {
              /*
               * One address, two menus: the database answers it for the
               * restaurant in the request's x-venue header. Kept per
               * restaurant (and per session) by menuDataCacheKey, so a slow
               * network never shows one restaurant's guests the other's menu.
               * A new name, so nothing cached under the address alone is
               * ever read again.
               */
              cacheName: "menu-data-by-venue",
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 },
              plugins: [{ cacheKeyWillBeUsed: menuDataCacheKey }],
            },
          },
          /*
           * No font CDN rule any more. The faces are self-hosted under
           * /fonts and are picked up by globPatterns above, so they are
           * precached with the rest of the shell rather than fetched from a
           * third party and cached on the way past.
           */
        ],
      },
      devOptions: { enabled: false },
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // The demo has no service worker: what registers one does nothing there.
      ...(isDemo(mode) ? { "virtual:pwa-register": path.resolve(__dirname, "./src/demo/pwa-register-stub.ts") } : {}),
    },
  },
  // The demo's database (PGlite) runs in a module worker and ships its own WebAssembly.
  ...(isDemo(mode) ? { worker: { format: "es" as const }, optimizeDeps: { exclude: ["@electric-sql/pglite"] } } : {}),
  build: {
    ...(isDemo(mode) ? { outDir: "dist-demo" } : {}),
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          const normalized = id.replace(/\\/g, "/");
          if (normalized.includes("/node_modules/@supabase/")) return "supabase-vendor";
          /*
           * Radix is deliberately NOT manually chunked.
           *
           * One "radix-vendor" blob made a guest browsing the menu download
           * every primitive the ADMIN uses. Splitting it per package went too
           * far the other way — forty sub-kilobyte chunks that compress badly
           * and cost round trips. Rollup's own splitting is usage-aware in a
           * way a path regex cannot be: it puts each primitive with the routes
           * that import it and hoists genuinely shared ones.
           */
          if (normalized.includes("/node_modules/framer-motion/")) return "motion-vendor";
          /*
           * Recharts is deliberately NOT manually chunked, for exactly the
           * reason Radix is not, one comment above.
           *
           * Naming it made Rollup hoist it to a static import of the entry, so
           * index.html carried a modulepreload for it and every guest fetched
           * 389 KB of charting library at high priority before the menu could
           * paint — to render a menu that has no charts. Removing this line
           * took the eager payload from 330 KB to 225 KB gzipped and put
           * recharts in the AdminAnalytics chunk, where it is actually used.
           */
          if (
            normalized.includes("/node_modules/react/") ||
            normalized.includes("/node_modules/react-dom/") ||
            normalized.includes("/node_modules/react-router/") ||
            normalized.includes("/node_modules/react-router-dom/") ||
            normalized.includes("/node_modules/@remix-run/router/") ||
            normalized.includes("/node_modules/@tanstack/react-query/") ||
            normalized.includes("/node_modules/scheduler/")
          ) return "react-vendor";
          return;
        },
      },
    },
  },
}));
