# tirumi marketing site (v1)

The marketing website for **tirumi** (always lowercase; “ti” = you, the guest, “mi” = we, the venue): QR ordering, kitchen and bar screens, waiter alerts and owner analytics for cafés and restaurants, built in Sarajevo. Design direction **H, “Soft Objects”** (`moodboard/README.md`, section H).

Part of the tirumi repository, in `website/site/`. Not deployed. No domain bought.

> **Domain:** `https://tirumi.app` is a **placeholder**. It is not bought (2026-11-29). It is set in two places: `src/brand.ts` (`brand.site`) and `astro.config.mjs` (`site`), plus the `SITE` constant in `scripts/check.mjs`. Change all three when the real domain exists.

## Run it

```sh
cd website/site
npm install
npm run dev          # http://localhost:4321
npm run build        # static site in dist/
npm run check        # SEO and quality checks on dist/ (run after build)
```

Other scripts (need a server: `npx astro preview --port 4329`):

| Script | What it does |
|---|---|
| `npm run shots` | Full-page screenshots of every page at 390×844 and 1440×900 into `_shots/` (uses installed Microsoft Edge via playwright-core). Optional regex filter: `npm run shots -- "^/bs/"` (in Git Bash set `MSYS_NO_PATHCONV=1`). |
| `npm run lighthouse` | Lighthouse mobile on key pages; JSON reports in `_shots/lighthouse/`. Pass paths to choose pages. |
| `npm run test:grader` | Unit tests of the website check (checks, robots.txt, SSRF guard, scoring, PageSpeed parsing, rate limit and cache). |
| `npm run grader -- <url…> [--speed] [--allow-private]` | Runs the website check from the command line and prints the report and score. |
| `node scripts/grader-serve.mjs --port 4400 [--allow-private] [--fake-speed]` | The built site plus the two API routes, without Netlify (needs `npm run build` first). `--fake-speed` answers the speed API from a fixture. |
| `node scripts/grader-shots.mjs` | Screenshots of the check (empty, error, results) at 390 and 1440 into `_shots/grader/`. |
| `npm run assets` | Re-makes the font subset, the demo screens and the hero crops (`scripts/prepare-assets.py`, needs Python with Pillow and fontTools). Only needed if a source changes. |
| `node scripts/icons.mjs` | Re-renders favicon PNGs and `logo-512.png` from `public/favicon.svg`. |

`_shots/` and `_work/` are git-ignored.

## How it is put together

- **Astro 7, static output**, no client JavaScript except one small island, the website check's form and results (`src/components/WebsiteCheck.astro`, 7.7 KB; header menus are `<details>`). CSS is inlined per page.
- `src/brand.ts`: name, tagline, placeholder domain, contact (Kerim, kerim@horalix.com, +387 62 340 020), colours, form name.
- `src/routes.ts`: every route, its slug per language, and helpers (`path`, `url`, `alternates`). hreflang, sitemap, language switch and checks all come from here.
- `src/content/types.ts` defines the copy; `en.ts` and `bs.ts` implement it. A missing string is a type error.
- `src/pages/[...path].astro` builds every route in every live language from `src/templates/*`.
- `src/components/Seo.astro`: title, description, absolute self canonical, reciprocal hreflang incl. `x-default` (English), Open Graph and Twitter per language, robots, JSON-LD.
- `src/lib/schema.ts`: JSON-LD `Organization`, `WebSite`, `SoftwareApplication` (no rating, no offers: there are no reviews and no prices), `WebPage`, `BreadcrumbList`, `FAQPage` (only on pages with a visible FAQ; the check verifies every question and answer is on the page).
- `src/pages/sitemap.xml.ts`, `robots.txt.ts`, `llms.txt.ts`: generated from routes and copy. `src/pages/og/[lang]/[id].jpg.ts`: a 1200×630 Open Graph image per page and language, rendered at build (satori + resvg).
- Fonts: Plus Jakarta Sans (OFL), variable 400–800, subset to Latin + Latin Extended-A (č ć š ž đ) in one 22 KB WOFF2, self-hosted and preloaded.
- Images: real product screens of the offline demo (Casa Demo, a fictional restaurant, sample data; taken with `node scripts/demo-screens.mjs` at the repository root, `docs/demo-mode.md`), labelled “Demo restaurant, sample data” wherever shown; AVIF and WebP with `srcset`. The home hero is the direction-H Blender render (generated; its QR code does not scan), preloaded. The demo has no dish photographs yet, so every guest screen shows a letter where a photo will go; the screens are taken again when the new photographs are in.
- `netlify.toml`: build settings and cache headers for Netlify (base directory `website/site/`). The demo form posts to **Netlify Forms** (`book-demo`), with a honeypot and the field “How did you hear about us?”.

## The free website check (`/tools/website-check/`)

A restaurant owner pastes a website address and gets a grade out of 100 with plain fixes (speed on phones, Google basics, restaurant details for Google and AI, phones, AI assistants, languages for tourists, security). It is a lead magnet and the SEO plan's “tools” page group. The page also explains how the grade is made (weights, scoring, limits) so assistants can cite the method.

- **Page and words:** `src/templates/Tool.astro`, `src/components/WebsiteCheck.astro`, copy in `src/content/tool-en.ts` and `tool-bs.ts`. The server returns check ids and numbers only; every sentence is on the page, in both languages.
- **Contract:** `src/grader/contract.ts` (check ids, weights, scoring), shared by the page and the functions.
- **Server:** two Netlify Functions in `netlify/functions/` (`/api/website-check` reads the page, robots.txt, sitemap and llms.txt; `/api/website-check/speed` calls Google PageSpeed Insights, mobile). Logic in `src/grader/` (`ssrf.ts`, `safe-fetch.ts`, `checks.ts`, `psi.ts`, `store.ts`, `service.ts`).
- **Safety:** http/https on ports 80/443 only; every address a name resolves to is checked against private, loopback, link-local, CGNAT, metadata and reserved ranges (IPv4 and IPv6), the socket connects only to the checked address, and every redirect (max 3) is checked again; 10 s timeout, 2 MB cap, user agent `tirumi-site-check`. Per visitor 10 fresh checks per hour, a daily cap for the whole tool, results cached 24 h per address. Keys are hashes; no raw IP or full URL is stored or logged. The test-only switch for checking `127.0.0.1` is a parameter of the core functions that only scripts and tests pass; the Netlify handlers never do.
- **Needs Netlify hosting.** The functions do not run on a static host. Set these in Netlify's environment:
  - `PSI_API_KEY` (optional but needed for real traffic): a free Google Cloud key with the PageSpeed Insights API enabled. Without it Google's shared quota is used up almost at once (checked 2026-11-29: HTTP 429), and the result then says speed could not be measured and is scored without it.
  - `GRADER_DAILY_CAP` (optional, default 500 fresh checks per UTC day) and `GRADER_SALT` (optional, extra salt for the hashed visitor key).
  - Results and limits are stored in Netlify Blobs (store `website-check`); where Blobs is missing the functions fall back to memory, which does not survive between requests.
- **Not yet confirmed on a real deploy:** that the nested route `/api/website-check/speed` is served by its own function (Netlify's docs show multi-segment paths; first deploy will tell), that Blobs works in production, and a live PageSpeed response (the parser is tested against a hand-made fixture of the documented shape). Netlify allows 60 s for a synchronous function; the speed function waits at most 45 s for Google.

## Languages

English at the root (`x-default`), Bosnian under `/bs/` with localized slugs. Croatian (`/hr/`) and Serbian Latin (`/sr/`, hreflang `sr-Latn`) are defined in `routes.ts` but switched off. To add one: add its slugs to each route, write `src/content/hr.ts` (written for that market, not machine-copied), set `live: true`.

The Bosnian copy (`src/content/bs.ts`) was written by an agent and **needs Kerim’s read**.

## Pages (per language)

Home; nine service pages (digital menu, menu in guests’ languages, ordering from the table, kitchen and bar display, waiter app and floor monitor, owner dashboard and analytics, reservations, website and search, till and fiscal printer); the free website check (`/tools/website-check/`, `/bs/alati/provjera-web-stranice/`); demo; book a demo (contact form); about; privacy; imprint; thank-you page (noindex). Plus `404.html`.

Not built in v1, on purpose: **pay at the table** (online card payment is not live), **pricing** (no prices decided), café / restaurant / hotel pages, compare pages, guides.

## Copy rules this site follows

From `docs/plans/website.md` and `docs/services.md`: never say or imply tirumi issues fiscal receipts or is “fully fiscalized”; no “pay on your phone”; never “first” or “only”; no invented customers, numbers, quotes or ratings; the honest limits are on each service page (“Good to know”) and in the FAQs. The till page says plainly that there is **no till (POS) link today** and that sending paid orders to a fiscal printer is planned, not built.

## Kerim to confirm

**Decided by Kerim, 2026-11-29** (passed on by Claude 3): the Bosnian hero line “Svaki sto dobija meni koji sluša.” stays; “We reply within one working day” stays; demos “in person in Sarajevo” stay; his mobile number +387 62 340 020 may be published on every page; the imprint company is **Horalix d.o.o., Sarajevo, Bosnia and Herzegovina** (what horalix.com publishes), with the site's contact email and phone.

**Still open:**

- **Imprint, missing details.** The page shows only what is known: Horalix d.o.o., Sarajevo, the contact. These are *not* on the page (no placeholder text) until Kerim supplies them, then add them to `imprint.fields` in `src/content/en.ts` and `bs.ts`: **street address**, **company ID number (ID broj / JIB)**, VAT number (PDV broj), court register entry, responsible person. Whether an imprint in Bosnia and Herzegovina must carry more than this is a question for Kerim or a lawyer; this README does not say.
- **“Ordering from the table is in daily use at a pilot café in Sarajevo”** (About page, no venue named, no date, no numbers). Confirm or cut. “Built by Kerim and the Horalix team” follows from the imprint decision but was not confirmed in words.
- **Fiscal term in Bosnian:** the copy says “fiskalni uređaj” everywhere (the legal term). “Fiskalni printer” would also be understood.
- **Privacy notice** is a draft: the 24-month retention period and the use of Netlify as form processor are proposals to confirm (with a lawyer if needed).
- **Domain**, Search Console, Bing Webmaster Tools, analytics (cookieless) once the site goes live.
