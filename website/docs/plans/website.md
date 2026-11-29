# Website plan (Proposal, 2026-11-29)

Built from `docs/services.md` (Catalog), `docs/research/seo-aeo-geo.md` (SEOScout) and the moodboard in `site/moodboard/`. Everything here is a **proposal** until Kerim decides.

## Goal and done
The marketing site for the platform: every real service listed, in Bosnian, Croatian, Serbian and English first, and built so Google, Bing and AI assistants (ChatGPT, Perplexity, Gemini, Copilot) find it, understand it and cite it. **Done** = live on its own domain; every page prerendered HTML; Lighthouse 95+ on mobile in all four categories; LCP ≤ 1.8 s, INP ≤ 150 ms, CLS ≤ 0.02; valid hreflang, canonicals and JSON-LD; indexed in Google and Bing; every claim backed by the product or a dated source; every page looked at on a phone and a desktop.

## Where we start (2026-11-29)
- Today's only landing page is the offline demo's hub: English, four sections, no SEO.
- Nobody in the market writes about BiH hospitality fiscalization; most rivals are menu-only; doXmenu has 989 URLs in 24 languages but no local law; RSS's site (rss.ba) renders its text by script and has no robots.txt or sitemap, so search engines see almost nothing of it (SEOScout, 2026-11-29, `docs/research/seo-aeo-geo.md`).
- AI answers today name QODY, XPay, ByteFlow, MenuForma and Sky Barman; we appear in none of 12 sampled prompts.

## Decisions needed (Kerim)
| # | Decision | Blocks | Recommendation |
|---|---|---|---|
| 1 | Design direction (A-I in `site/moodboard/`) | Visual build | C (Copper Counter) or the strongest of E-I |
| 2 | Brand name and domain | Domain, Search Console, Business Profile, social handles | Names round 2 running |
| 3 | Public pricing, in KM / EUR / RSD | Pricing page; AI answers quote prices | Publish (rivals do: doXmenu, Taplito, QuickMenu) |
| 4 | Allow AI training crawlers (GPTBot, ClaudeBot, Google-Extended) | robots.txt | Allow |
| 5 | Publish an honest "best QR ordering apps in BiH 2026" comparison | Compare pages | Yes, with the rules below |
| 6 | Lawyer review of the FBiH fiscalization guide; named author on guides | P0 guide | Yes; Kerim as author |
| 7 | The pilot café as a named case study | Proof page | Only with the owners' written yes |

## Site map (v1 launch: bs + en, then hr + sr in week 3)
English at the root (x-default), other languages in folders: `/bs/ /hr/ /sr/` now, `/sl/ /mk/ /sq/` later. Localized slugs from one `routes.ts`.

| Page | bs slug (example) | Content |
|---|---|---|
| Home | `/bs/` | See "Home page" below |
| Digital menu | `/bs/digitalni-meni/` | QR menu with no app, photos, allergens and diet filters, sold-out, promotions, TV menu board |
| Menu in guests' languages | `/bs/meni-na-vise-jezika/` | Bosnian, English, Arabic with right-to-left; automatic translation; tourists |
| Ordering from the table | `/bs/narucivanje-sa-stola/` | Order, running tab, call the waiter, ask for the bill, one relevant suggestion |
| Kitchen and bar display | `/bs/kuhinjski-ekran/` | Kitchen/bar split, allergens on tickets, late warnings, ticket printing |
| Waiter app and floor monitor | `/bs/aplikacija-za-konobare/` | Calls, ready plates, bills; floor monitor with urgency |
| Owner dashboard and analytics | `/bs/analitika-za-ugostitelje/` | Dashboard, "why sales moved", daily report, menu intelligence (looked at but not ordered), what the app earned, staff performance, audit log, both-venues view |
| Reservations | `/bs/rezervacije/` | Booking page, confirmations, WhatsApp messages (if the venue sets it up) |
| Website and Google for your restaurant | `/bs/web-stranica-za-restoran/` | Prerendered site with a page per dish in three languages, structured data |
| Works with your till and fiscal printer | `/bs/kasa-i-fiskalizacija/` | Honest: how orders reach the till and the fiscal device today; partners as they sign (see legal copy rule) |
| Pay at the table | (only when card payment is live) | Wording per the legal copy rule |
| Café / bar | `/bs/za-kafice/` | Workflow, set-up example |
| Restaurant | `/bs/za-restorane/` | Workflow, set-up example |
| Hotels and coast | `/bs/za-hotele-i-plaze/` | Workflow, multilingual guests, seasonality |
| Pricing | `/bs/cijene/` | Tiers in KM/EUR; what is included; payment and fiscal costs separate |
| Compare | `/bs/usporedba/` + one page per notable rival | Facts with the rival's page link and date; where they win |
| Guide (P0): Fiscalization in FBiH for hospitality | `/bs/vodic/fiskalizacija-fbih-ugostitelji/` | From the fact check; lawyer-reviewed; "last reviewed" date |
| Guide (P0): What a digital menu and ordering cost in BiH 2026 | `/bs/vodic/cijena-digitalnog-menija/` | Dated market price table |
| Guide (P0): Best QR ordering apps in BiH 2026 | `/bs/vodic/najbolje-aplikacije-za-narucivanje/` | Honest criteria, includes us |
| Demo | `/bs/demo/` | Link to the offline demo; video walkthrough with transcript |
| Contact / book a demo | `/bs/kontakt/` | Form with "How did you hear about us?" |
| About | `/bs/o-nama/` | Built in Sarajevo; who; method and sources |
| Legal | `/bs/privatnost/`, `/bs/uslovi/`, `/bs/impresum/` | Required |

Venue-type pages only where the workflow truly differs (no city × type matrix).

## Home page (all services visible on one page)
1. **Hero:** one line on what it does for the owner, a real product screen (demo restaurant, labelled), two buttons: try the demo, book a demo.
2. **One order, start to finish:** guest phone → kitchen screen → waiter phone → owner dashboard (the four moments the current demo landing already tells).
3. **Everything it does**, as six groups straight from `docs/services.md`: For guests · For the kitchen and bar · For waiters and the floor · For the owner · Setup and hardware · Integrations. Each item one plain line and a link to its page; only LIVE and honest PARTIAL items.
4. **Languages:** the menu in Bosnian, English, Arabic (more coming only when built).
5. **Works with what you have:** till and fiscal printer, said honestly (legal copy rule).
6. **Fiscalization, explained:** short summary of the FBiH guide with its last-reviewed date.
7. **Pricing teaser** (when Kerim decides on public prices).
8. **Questions owners ask** (visible FAQ, 6-8 one-sentence answers).
9. **Book a demo / try the demo.**

## Copy rules
- **Legal:** never say or imply the app issues FBiH fiscal receipts or is "fully fiscalized". Say it passes orders and payments to the venue's till or fiscal system, and what the law says. Croatia and Serbia claims checked separately.
- **No pay claim** until card payment is live at a venue (it is off today).
- No invented customers, figures, quotes or ratings; no rating markup until real reviews exist. Real product screens only, labelled "Demo restaurant, sample data".
- Never "the first" or "the only" (QODY, XPay, ByteFlow and others exist).
- Bosnian, Croatian and Serbian pages written for each market (vocabulary, currency, law, local examples), not machine copies.
- Tell customers the limits (`docs/services.md`, "Limits a customer must be told") on the relevant pages or in the FAQ.

## Technical spec (from SEOScout 4.4)
- **Astro, static output.** Brand (name, domain, colours, contact) in `site/src/brand.ts`; all routes and translation pairs in `site/src/routes.ts`.
- `<Seo>` component: title, description, canonical (absolute, self), hreflang cluster incl. `x-default`, Open Graph per language (1200×630 generated at build).
- JSON-LD from the brand config: `Organization`, `WebSite`, `SoftwareApplication` (no rating), `BreadcrumbList`, `Article`/`TechArticle` with author and dates on guides, `FAQPage` where a visible FAQ exists, `VideoObject` with transcript.
- Custom `sitemap.xml` from `routes.ts` with all alternates; robots.txt allowing search and answer crawlers (Googlebot, Bingbot, OAI-SearchBot, PerplexityBot, Claude-SearchBot, Applebot) and the user fetchers; training crawlers per decision 4; `llms.txt` and `.md` twins in week 4.
- Performance: < 50 KB JS on content pages; AVIF/WebP with sizes; hero preloaded; self-hosted fonts subset to Latin Extended (č ć š ž đ) and Cyrillic later; cookieless analytics (Plausible, Umami or Cloudflare Web Analytics).
- CI fails the build on: non-reciprocal hreflang, bad canonicals, missing or duplicate `<h1>`/title/description, invalid JSON-LD, broken internal links, stray `noindex`, images without size or alt; Lighthouse CI on 6 key pages.
- Hosting: Netlify or Cloudflare Pages; if Cloudflare, check its AI-bot settings do not block OAI-SearchBot, PerplexityBot or Claude-SearchBot.

## Build order
| Week | Work | Who |
|---|---|---|
| 1 | Kerim's decisions 1, 3, 4, 5. Astro skeleton, `brand.ts`, `routes.ts`, `<Seo>`, JSON-LD, sitemap, robots, CI checks; design system from the chosen direction | builder agent |
| 2 | Home and service pages in bs and en with real demo screens; pricing; contact; legal pages. Write the P0 FBiH guide and send it to the lawyer | builder + writer; Kerim (lawyer) |
| 3 | hr and sr versions (localised); compare hub and "best apps in BiH 2026"; café, restaurant, hotel/coast pages | writers + builder |
| 4 | Independent design and SEO review (an agent that did not build it), fixes, screenshots on phone and desktop. Go live when the domain exists: Search Console, Bing (AI Performance), IndexNow, bot access check, baseline prompt panel | reviewer; Kerim (accounts, domain) |
| 31-90 days | Croatia pillar and order-and-pay page; Serbia ESIR guide; fiscalization readiness check and cost calculator tools; six YouTube explainers with transcripts; LinkedIn posts from the legal research; sl, mk, sq; partner pages (Tring, Monri if signed); listings once real reviews exist | team |

## Measuring it
Search Console (incl. the generative AI report), Bing Webmaster AI Performance, AI referrers in analytics, AI crawler hits in host logs, a monthly 15-prompt panel in bs/hr/sr/en (baseline 0 of 12 on 2026-11-29), and "How did you hear about us?" on the contact form.
