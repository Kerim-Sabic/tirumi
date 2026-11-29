# Master plan (started 2026-11-29)

Goal, in Kerim's words (2026-11-29): integrate with the POS systems, improve the landing page and list all services on it, design everything, be the best on SEO, AEO and GEO, "so we become best in Balkan". The first pilot, a café in Sarajevo, runs RSS ([rss.ba](https://rss.ba/)) as its till; no public integration interface for RSS was found as of 2026-11-29 (`docs/research/pos-landscape.md`, section 2).

Status labels: **todo** · **running** · **done** · **blocked (on whom)**.

## Workstream 1: POS integration

Why it matters: without a link to the till, our app sees only QR orders, waiters re-key every order into the till, and we cannot offer pay-at-table with a fiscal receipt. me&u (70+ POS integrations) and Qerko (~30) won by sitting on top of the till. Source: our own market note on order-and-pay at the table, 2026-11-29 (not published).

What we already know (research of 2026-11-29):
- Our app must not issue FBiH fiscal receipts itself under the new law 9/26 (Art 32-33: receipt-issuing software needs RPZ registration: 5 years in FBiH, 1M KM guarantee, ISO certificates). Feeding the venue's fiscal software looks allowed (Art 29(c), Art 54: the venue registers our app 48 h before use). The new law applies by Aug 2027 at the latest; hospitality then has up to 2 years; existing fiscal printers can be used for 3-4 more years.
- Monri/Payten (acquiring + Remaris POS + fiscal) is in 8 Balkan countries; Croatian rivals (Taplito, dotyourspot) integrate with Remaris.
- Our own till on a venue's existing fiscal printer is closed today too: under 81/09 the POS that drives the printer must be a certified application, and new certifications are barred since 12.2.2026 (ZFT Art 89(4)); see `docs/research/pos-integration-routes.md`, law section (inferred, not legal advice).
- BiH is not empty: QODY, XPay, ByteFlow, Posly and Hermes QR claim QR ordering, some with card payment (`docs/research/seo-aeo-geo.md`). Never claim to be the first.
- Croatia: a cloud app may fiscalize with the venue's own certificate, no software accreditation. Serbia: fiscal receipts as an API (FiskalAPI). RS: OFS P5 accepts orders from third-party software by API.

| Step | Who | Output | Status |
|---|---|---|---|
| 1a. Vendors: every POS that matters in BiH, Croatia, Serbia (owner, size, fiscal devices, API, partner programme); RSS in depth; how Omnivore, Deliverect, Otter, Doshii, me&u, Qerko integrate with closed tills | POSScout | `docs/research/pos-landscape.md` | done |
| 1b. Routes for a till with no integration interface: print-stream capture, fiscal journal, the venue's own database, writing into the till, our own till on a certified fiscal printer, switching tills, manual bridges; each judged on effort, reliability and BiH law; decision tree for the pilot café | BridgeLab | `docs/research/pos-integration-routes.md` | done |
| 1c. Facts about the pilot café's setup: the 10-minute photo checklist at the top of `docs/research/pos-integration-routes.md` (fiscal device label and cable, bar PC services and apps, till version and exports, handheld app, printers and tickets, router, till contract) | Kerim | photos | blocked (Kerim) |
| 1d. Integration plan: which route for the pilot café now, which vendors to approach in what order and with what offer, what to build first | Claude 3 | `docs/plans/pos-integration.md` | done (proposal; pilot facts still to come) |
| 1e. Lawyer check of the chosen route (fiscal chain, copyright/EULA, new law Art 54) | Kerim + a Bosnian tax lawyer | written opinion | todo |

## Workstream 2: Website (landing page, all services, SEO / AEO / GEO)

Before this site, the only landing page was the offline demo's hub (English only, four sections, no SEO). The new site is a separate, static, multilingual marketing site in `site/`.

| Step | Who | Output | Status |
|---|---|---|---|
| 2a. Every service the product offers, with status (live / built / partial / planned) and evidence | Catalog | `docs/services.md` | done |
| 2b. SEO, AEO, GEO: what owners search in each language, competitors' sites, what AI assistants answer today, site architecture, technical spec, off-site plan, measurement | SEOScout | `docs/research/seo-aeo-geo.md` | done |
| 2c. Visual directions (hero + services section each) using the real product screens | ChatGPT | `site/moodboard/` | done (A-I) |
| 2d. Kerim picks a direction | Kerim | choice | done (H, "Soft Objects") |
| 2e. Site plan: pages, copy outline per page and language, design system, components | Claude 3 | `docs/plans/website.md` | done (proposal) |
| 2f. Build: static prerendered pages (Astro), languages with hreflang, schema.org, sitemaps, llms.txt, real product screens, brand in one config file | team | `site/` | v1 built (`site/README.md`) |
| 2g. Checks: Lighthouse and Core Web Vitals, schema validation, hreflang and canonicals, every page rendered and looked at on phone and desktop, independent design review | reviewer who did not build it | report | todo |
| 2h. Launch: domain, hosting, Search Console, Bing, Google Business Profile | Kerim + Claude 3 | live site | blocked (domain) |

## Workstream 3: Name

The product is called **tirumi** (always lowercase; "ti" = you, the guest, "mi" = we, the venue). The domain is not bought yet; the site and the app keep the name in one place.

## Definition of done
- POS: a written plan with a chosen route for the pilot café that a lawyer has checked, and the first integration working there (orders reach the till or fiscal printer without re-keying, or till sales reach our app).
- Website: live on its domain in at least Bosnian, Croatian, Serbian and English; every page prerendered; Lighthouse 95+ on mobile for performance, accessibility, SEO; valid schema; indexed in Google and Bing; every claim on the site backed by the product or a source.

## Rules
- No invented customers, figures or quotes on the site. Real product screens only (demo restaurant, labelled).
- A pilot venue's own photos and name appear only with the owners' written yes.
- Nothing that touches a live till, fiscal device or customer data without Kerim's go-ahead and the venue's written consent.
