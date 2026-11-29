/**
 * The parts of a pack the build reads to put its site on the internet: its
 * static files' extra rules, the page every address starts from, the app a
 * phone installs, and the Android staff apps it may have.
 *
 * Pure data and types, like restaurants/types.ts: no React, no browser, no
 * import from src/. scripts/pack/*.mjs, vite.config.ts and
 * scripts/seo-prerender.ts read these where neither exists.
 */

/** A web app manifest (developer.mozilla.org/docs/Web/Manifest), as the build writes it. */
export interface WebManifest {
  id?: string;
  name: string;
  short_name: string;
  description?: string;
  theme_color: string;
  background_color: string;
  display: 'standalone' | 'fullscreen' | 'minimal-ui' | 'browser';
  start_url: string;
  scope: string;
  icons: { src: string; sizes: string; type: string; purpose?: string }[];
}

/**
 * The head of index.html: what a browser, a link preview and a crawler that
 * runs no JavaScript see before the app starts. Every field has a default
 * made from the pack's default venue (restaurants/_base/hosting.ts).
 */
export interface HtmlHead {
  /** <title>, og:title and twitter:title. */
  title: string;
  /** description, og:description and twitter:description. */
  description: string;
  /** <meta name="author"> and og:site_name. */
  author: string;
  /** The toolbar colour, exactly as written ("#7E9B79"). */
  themeColor: string;
  /** The Home Screen name on an iPhone. */
  appTitle: string;
  appleTouchIcon: string;
  icon: string;
  /** The link preview's picture; none when the pack has no such picture. */
  ogImage: string | null;
  /** Font files the first paint needs, preloaded in this order. */
  fonts: string[];
  /** Hosts the page will fetch from soon ("//menu.example.com"), beyond the app's own. */
  dnsPrefetch: string[];
  /**
   * The website's first photograph, asked for on "/" only while the code
   * downloads (index.html says why): each a set of /site/<name>-<width>.webp
   * files for one media query. Empty: nothing is asked for ahead.
   */
  homePreload: PhotoPreload[];
}

/** One photograph in several widths, /site/<name>-<width>.webp, for screens matching `media`. */
export interface PhotoPreload {
  name: string;
  widths: number[];
  media: string;
}

/** The pack's hosting part, restaurants/<id>/hosting.ts. */
export interface PackHosting {
  /** index.html's head, for the pack's main site; a second site's pages are rebranded per venue. */
  html: HtmlHead;
  /**
   * Per venue slug, the photographs that venue's own home page asks for
   * ahead (in place of `html.homePreload`); left out: the same as `html.homePreload`.
   */
  homePreloadByVenue: Record<string, PhotoPreload[]>;
  /**
   * The installed app (the web manifest at /manifest.webmanifest), per venue
   * slug, for the site whose home that venue is. Left out: the file the
   * venue's `brand.manifest` names in the pack's public/, else one made from
   * its facts.
   */
  appManifests: Record<string, WebManifest>;
  /**
   * Static files the service worker keeps for offline use beyond the app's
   * code, by address without the leading "/" ("favicon.ico").
   */
  offlineAssets: string[];
}

/** One Android staff app (android/README.md): a full-screen window on the waiter or kitchen screen of one venue's site. */
export interface StaffApp {
  kind: 'waiter' | 'kitchen';
  /** The venue whose screen it opens. */
  venue: string;
  /** Its Android package name, "com.example.waiter". */
  packageName: string;
  /** Its name under the icon. */
  label: string;
}

/** The pack's Android apps, restaurants/<id>/apps.ts. A pack without any has no download pages and no rules for them. */
export interface PackApps {
  staffApps: StaffApp[];
}

/**
 * The pack's menu photographs that are built into files of its own
 * (restaurants/<id>/public/menu/<id>/), by dish id: the pack's photos part,
 * restaurants/<id>/photos.ts. Written by the pack's photo tools; `v` by
 * scripts/image-versions.mjs before every build.
 */
export type PhotoManifest = Record<string, {
  widths: number[];
  /** Square crops, sq-<n>.webp. */
  squares?: number[];
  blur: string;
  ext: string;
  /** The photo the files were made from. */
  src?: string;
  /** A short hash of the files: part of every address, so a replaced photo is fetched anew. */
  v?: string;
}>;
