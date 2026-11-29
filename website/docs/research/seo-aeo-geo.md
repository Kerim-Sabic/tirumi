# SEO, AEO and GEO for the marketing site: research and plan (2026-11-29)

Author: SEOScout (Ensemble team), for Claude 3 and Kerim. Today is 2026-11-29.
Product name is not chosen: "tirumi". Every fact has a link and the date read (2026-11-29 unless stated). Items marked **Proposal** are my reasoning, not facts and not decisions. "Not measured" means I looked for it and could not get a number.

Working files (raw results, scripts: the autocomplete harvest and the helper's competitor audit) were kept with the research and are not in this repository.

## 0. Summary in ten lines

1. **The Balkan "QR meni" market is crowded and shallow.** One Bosnian Google page shows 15+ local vendors (QODY, MenuForma, XPay, ByteFlow, qrcode.ba, qr-menu.ba, Order Buddy, Sky Barman, TableTap, Hermes QR and more). Almost all are menu-only. Head terms are not the place to start.
2. **The gap is law plus ordering.** In every country I sampled, nobody ranks for hospitality-specific fiscalization ("ugostitelji" is flagged as missing by Google on the FBiH fiscalization SERP), and nobody ranks for "ordering AND paying AND fiscal receipt" in Croatian or Serbian. We hold original legal research (fact check of 2026-11-29) nobody else has.
3. **AI answers are already naming vendors.** Google's Bosnian AI Overview and anonymous ChatGPT name QODY, XPay, ByteFlow, MenuForma, Sky Barman, Order Buddy, TableTap in BiH and SiMPLi, amiGUEST, qr-order in Croatia. We are in none of them. For product questions the cited sources are mostly the vendors' own pages (plus one competitor's "best of" article and an Instagram post). For law questions they are official pages, accountants and news sites.
4. **Google says GEO is SEO.** Its own guide (read today) says no llms.txt, no special schema, no chunking and no "AI rewrite" is needed; what counts is unique, non-commodity content, crawlability, good page experience and Business Profile data. That agrees with the plan below: build a very good, fast, static site and publish things nobody else has.
5. **Recommended stack: Astro, fully static, one domain, one folder per language** (`/` English as x-default, `/bs/`, `/hr/`, `/sr/`, later `/sl/`, `/mk/`, `/sq/`), a custom sitemap with hreflang, JSON-LD generated from one config, CWV at "good" with margin.
6. **Free keyword volume does not exist for this niche.** Google Trends shows zero for most product terms in BiH and Croatia (below its threshold) while "fiskalizacija" registers. I give intent and evidence, not volumes.
7. **First 30 days:** decisions, static skeleton, bs+en core pages, the FBiH fiscalization pillar, honest pricing page, comparison hub, launch bs/hr/sr/en, Search Console, Bing, IndexNow, baseline of 15 AI prompts. **90 days:** venue-type pages, readiness tool, Croatia and Serbia pillars, video, partner and directory links, Slovenian, Macedonian, Albanian.
8. **Do not market what we cannot legally do.** The fact check says our app must not issue FBiH fiscal receipts (law 9/26, Art 32-33, 77, 79). No page may say or imply "fiskalizirani račun" unless the flow behind it is real (section 4.9).
9. **Measurement:** Search Console (now with a generative AI report), Bing Webmaster Tools AI Performance, referrer and bot log tracking, and a fixed monthly prompt panel. None of the AI numbers will be precise.
10. **What I could not measure** is listed in section 6.

---

## 1. Demand: what owners search

### 1.1 What I could and could not get

| Source | Result | Honest limit |
|---|---|---|
| Google autocomplete (`suggestqueries.google.com`, hl/gl per country), 100+ seeds in bs, hr, sr, sl, mk, sq, en, 2026-11-29 | Shows which phrasings exist. Rich for fiscalization and "program za ugostiteljstvo", thin for "QR meni" and ordering. Raw: `ac_seeds.json` | Autocomplete is not volume. Empty suggestion list means "little or no typed demand", not zero |
| Google Trends, BiH and Croatia, 12 months, 2026-11-29 ([BiH](https://trends.google.com/trends/explore?date=today%2012-m&geo=BA&q=fiskalizacija,digitalni%20meni,kasa%20za%20kafi%C4%87,qr%20meni,fiskalna%20kasa), [HR](https://trends.google.com/trends/explore?date=today%2012-m&geo=HR&q=qr%20jelovnik,digitalni%20jelovnik,fiskalizacija,blagajna%20za%20kafi%C4%87,program%20za%20ugostiteljstvo)) | BiH: "fiskalizacija" average 7, "kasa za kafić" 2, "digitalni meni", "qr meni", "fiskalna kasa" 0. Croatia: "fiskalizacija" average 21 (peak late Dec 2025, falling to 12 by end of Mar 2026), "qr jelovnik", "digitalni jelovnik", "blagajna za kafić", "program za ugostiteljstvo" 0 | Relative index inside one comparison, zero means below Google's display threshold. Not absolute volume. Product terms are small next to the general law term |
| Google "People also ask" | Did not appear on any of the 9 results pages I loaded | Not captured |
| Google Keyword Planner, Ahrefs, Semrush, Search Console | Not reachable (need an account; I signed up for nothing) | **Volumes not measured.** First real data: Search Console after launch |

**Reading:** the direct searches for "QR meni" in the Balkans are small and fragmented across about eight spellings in three scripts. Owners also find vendors through Facebook, Instagram (an Instagram post is cited in Google's AI answer on price), Google Maps, OLX.ba and word of mouth, which a website cannot capture. The strongest search intent we saw is **legal**: "fiskalizacija 2027", "novi zakon o fiskalizaciji FBiH", "fiskalizacija 2026" (Croatia). That is where a research-led site can win early, and the fiscalization reader is the same person who later buys a till or an ordering app.

### 1.2 Keywords and questions by intent

Evidence column: AC = Google autocomplete suggestions exist; SERP = I loaded the Google results page with that country setting; AIO = a Google AI Overview appeared. All 2026-11-29. Volume is **not measured** for any row.

**A. Buy / compare (owner wants a product)**

| # | Query | Lang | Evidence | Target page |
|---|---|---|---|---|
| 1 | najbolja aplikacija za naručivanje u kafiću BiH | bs | SERP + AIO (names QODY, Sky Barman, Order Buddy, TableTap, FoodBooking; cites MenuForma's "7 najboljih" article) | Comparison hub and "best of" guide |
| 2 | QR meni za restoran cijena / QR meni cijena | bs | SERP + AIO (quotes "od 120 KM godišnje", "od 290 KM", "9 do 27 € mjesečno", cites an Instagram post, qrcode.ba, qr-menu.ba, OLX.ba) | Pricing page with an explicit table in KM |
| 3 | program za ugostiteljstvo cijena / cijena / cena / besplatan / najbolji | bs hr sr | AC (all five variants) | Pricing + "how to choose" guide |
| 4 | kasa za kafić, fiskalna kasa za kafiće, blagajna za kafić, kasa za restoran | bs hr sr | AC | Page "Till vs ordering app: what you need" (our position: we feed the till, we are not the till) |
| 5 | aplikacija za konobare | bs hr sr | AC | Waiter app page |
| 6 | QR jelovnik naručivanje i plaćanje na stolu restoran cijena | hr | SERP. Google marks **"Nedostaje: naručivanje, plaćanje"**: the top results are menu-only | Order-and-pay page for Croatia |
| 7 | program za kafić i restoran QR meni narudžbina sa stola fiskalni račun | sr | SERP. Google marks **"Недостаје: fiskalni"** | Serbia order-and-pay page |
| 8 | program za gostinstvo QR jedilnik naročanje z mize cena | sl | SERP (LeafPOS, eMENI, enjoi.si, IAMenu, scanmenu.si, doXmenu) | Phase 2 |
| 9 | дигитално мени QR нарачивање од маса ресторан | mk | SERP (EasyOffer, MenuForma, tefter.restaurant, qrmenu.mk, ebar.mk). Google marks "Недостасува: нарачивање" | Phase 2 |
| 10 | menu digjitale QR porosi nga tavolina restorant çmimi | sq | SERP (easyBar.al, doXmenu, IAMenu) | Phase 2 |
| 11 | digitalni meni za restorane, digitalni meni pizza bar … | bs | AC ("digitalni meni za restorane") | Home and QR-menu page |
| 12 | best QR ordering system restaurant Balkans / QR ordering Croatia | en | AC empty in all seeds | English pages for tourist-area owners and for AI answers in English |

**B. Learn (how, whether, what is legal)**

| # | Query | Lang | Evidence | Target page |
|---|---|---|---|---|
| 13 | fiskalizacija FBiH, fiskalizacija 2027, novi zakon o fiskalizaciji (FBiH, RS, 2026, 2.0), online fiskalizacija FBiH, fiskalizacija od 1.1.2027 | bs | AC (10 suggestions for "novi zakon o fiskalizaciji"; five for "fiskalizacija 2027") | Pillar guide, FBiH |
| 14 | fiskalizacija FBiH 2027 ugostitelji šta trebaju znati | bs | SERP: efirma.ba (7 Sep 2026), advokat-prnjavorac.com, unija.com (13 Oct 2026), fiskaliziraj.me, indikator.ba. Google marks **"Nedostaje: ugostitelji"** on three results | The hospitality-specific version of that pillar |
| 15 | fiskalizacija 2026, fiskalizacija računa 2026, nova fiskalizacija 2026, fiskalizacija 1.1 / 2.0 | hr | AC; Trends HR strongest term (avg 21) | Croatia pillar (B2C since 2026-01-01; SHA-1 end 2027-01-01) |
| 16 | e-fiskalizacija ugostiteljstvo, ESIR program restoran | sr | AC empty (seeds) | Serbia guide (needs more checking, see fact 5 in the market note) |
| 17 | QR meni vs digitalni meni: razlika | mk (and bs hr) | SERP: EasyOffer article of 2026-08-12 ranks first | "QR menu vs app vs POS" explainer |
| 18 | how to do QR ordering with a fiscal receipt in Bosnia | en | SERP: no strong match (qrhubmenu.com, qrcode.ba, eMENI.si, hermesqr.com, neksus.ba, menuthere.com) | Bilingual explainer; also the AI-answer target |

**C. Law and operations questions worth a FAQ answer each (from our internal fact check of BiH fiscalization and payments (2026-11-29, not published))**
Can a guest pay by card on their own phone in FBiH today and what receipt do they get? Does the new law need me to replace my fiscal printer? When does it apply to a restaurant (not later than August 2027, then up to two years, old printers up to about 2031)? Can a restaurant charge a card surcharge or app fee (banned from about 2027-02 by the payments law, Art 64(5))? Is a 10% service charge legal? Can guests tip by card? These are written, sourced, and not answered anywhere I looked.

### 1.3 Languages and scripts (Proposal)

Bosnian, Croatian and Serbian searches are near-identical in content but differ in words (kafić/kafana, jelovnik/meni, račun, "cijena/cena"), currency (KM/EUR/RSD) and above all law (FBiH, RS, Brčko, Croatia, Serbia). Autocomplete already shows the split ("cijena", "cena", "cijena" side by side). Macedonian is Cyrillic only. Serbian queries I saw were in Latin script even on a Cyrillic Google interface. **Launch languages: bs, hr, sr (Latin), en. Second wave: sl, mk (Cyrillic), sq.** This matches the PLAN's definition of done and the market note's entry order (BiH, Croatia, Serbia, Slovenia, then the rest).

---

## 2. Competitor audit

### 2.1 Who ranks and who is named (my SERP and AI sampling, 2026-11-29)

Sampled with Google (per-country `gl`/`hl`, first results page, not logged in) and anonymous ChatGPT with web search. I read about the first 6 to 10 results of each query. Domains below were all visible; I did not open every one (the helper did, see 2.2).

| Country | Domains seen on page one | Note |
|---|---|---|
| **BiH** | menuforma.com (blog "7 najboljih aplikacija za višejezični QR meni u BiH 2026", 15 Sep 2026), qody.ba, orderbuddy.app (+ itbase.ba article 11 Dec 2023), sky-pos.ba, tappmeni.com, table-tap.app, xsoft.ba (xTouch), qrcode.ba, qr-menu.ba (from 290 KM/yr), qrhubmenu.com, hermesqr.com, cjenik.info, QR Cjenik, Qretti, MASWEBQR, doXmenu, xpay.ba, byteflow.ba, Posly, Fascano, FoodBooking | **Not on page one for any BiH query:** RSS, Remaris, Taplito. RSS and Remaris sell through their sales teams, not search |
| **Croatia** | qrcjenik.com, qr-cjenik.hr, gustoqr.com, viteunetable.com, qrcode.ba, simpli.bar (Remaris/Monri API, via ChatGPT), amidal.hr (amiGUEST, via ChatGPT), qr-order.app (Solo EUR 10/month, via ChatGPT) | Taplito did not appear in the part of the results I read |
| **Serbia** | solve.rs, nastolu.com, enalog.si, xpay.rs, qr-order.app (from EUR 10/month), emeni.rs | Sky POS, QuickMenu, Teron not on the first screen of my query |
| **Slovenia** | leaff.si (LeafPOS: tables, QR, "FURS-skladno"), emeni.si, enjoi.si, iamenu.ai, scanmenu.si, doxmenu.com | **Correction to the market note:** it says no Slovenian-made guest order-and-pay product was found; eMENI (QR ordering plus "fiscal confirmation of receipts in the settings") and LeafPOS exist |
| **North Macedonia** | easyoffer.mk, menuforma.com, tefter.restaurant, qrmenu.mk, ebar.mk, a design agency | doXmenu not on the first screen here |
| **Albania** | easybar.al, doxmenu.com, iamenu.ai | |

**Correction to the market note for BiH:** the note (and `docs/PLAN.md`) say no BiH-made product combines guest QR ordering, payment and fiscal receipt. Several BiH sites **claim** QR ordering plus online card payment today: QODY ("Skeniraj QR, naruči, plati. Bez aplikacije", [qody.ba](https://qody.ba) in Google's own snippet), XPay, ByteFlow, Posly, Hermes QR. ChatGPT states XPay and ByteFlow take card payment on the waiter's terminal and that XPay's online phone payment is "not yet activated" (ChatGPT's reading of their pages, not verified by me). Whether any of them produces a legal fiscal receipt: not checked. This does not change the plan but it means "first order-and-pay in BiH" must not be claimed.

### 2.2 Page-level audit: page types, schema, languages, rendering, AI crawler rules

Done by a helper agent on 2026-11-29 (raw HTML, sitemaps, robots.txt, llms.txt of each site; per-site detail with every URL read kept in the helper's notes, not in this repository). **Limit:** the helper's web search is US-only, so it did not see country SERPs; my section 2.1 did. Word counts are visible text in raw HTML. Client counts and ratings are the competitors' own claims. Backlinks: Ahrefs and Semrush not reachable; Similarweb gave only ranks for four domains.

| Competitor | Languages | Schema | Blog / content depth | Price public | Server-rendered | AI crawlers | Biggest weakness |
|---|---|---|---|---|---|---|---|
| **doXmenu** (doxmenu.com) | 24 incl. bs, hr, rs, cnr, mk, al, sl; hreflang on home, only 2-3 tags on deep pages | Org, WebSite, SoftwareApplication, Offer, FAQPage, Breadcrumb, Article, Product (pricing) | **989 sitemap URLs**, ~446 blog URLs, 7 `/compare/` pages (vs global tools), 44 country pages, venue-type pages, a "Cappuccino index" data page, `llms.txt` | EUR 12.99/mo yearly | Yes (Next.js) | Explicit allow list for all AI bots; comment says blocking costs visibility | "A menu, not a POS": no payments, no fiscal, no kitchen flow; BiH/HR/RS pages are translated templates with English-first slugs; **no legal or fiscalization page** |
| **eMeni** (emeni.rs) | sr, en, it, ru; correct hreflang | SoftwareApplication, FAQPage, Breadcrumb, FoodEstablishment | 110 URLs; 13 venue-type pages and 9 app pages (waiter, kitchen screen, kiosk); no blog | **No** | Yes (Astro) | Allow all; `llms.txt` | Same module set as ours; but no price, blog, fiscal or legal content; Serbia only |
| **SKY POS** (sky-pos.rs) | sr only | SoftwareApplication + Org on 3 pages | 196 URLs: ~12 legal/fiscal pages (e-SIR, LPFR, new law, inspections, tips), ~40 how-to articles, ~33 hardware pages | Yes, RSD 3,490-11,990 | Yes | Explicit allow, `llms.txt` and `ai.txt` | **Deepest legal content, the model to beat**; Serbia only, near-zero schema, POS/hardware positioning, thin guest-ordering story |
| **Taplito** (taplito.com) | hr only | Org, SoftwareApplication, Offer, FAQPage, BlogPosting | 12 URLs; 7 posts, latest 2026-11-11 | Yes, EUR 100 + VAT | Yes (static) | Allowed, no `llms.txt` | One language, no client proof, depends on Remaris/Palion registers |
| **Remaris / Monri** (monri.com) | en-US product page, no hreflang tags | WebPage, Breadcrumb only | 82 posts, case studies; Remaris page ~1,155 words | **No** ("contact us") | Yes (WordPress) | Allowed; `llms.txt` | English-only product page in a local-language market; register not a guest flow. Similarweb: HR 53%, BiH 22%, RS 13% of traffic |
| **QuickMenu** (quickmenu.rs) | sr only | **None** | 5 posts | Yes, from RSD 1,290 | Yes | No robots.txt or sitemap at all | Technically bare, no fiscal content; its `/price` page matches "digitalni meni cena" |
| **meni.ba** | bs, en | SoftwareApplication, Offer, FAQPage | **Empty blog**; no sitemap | Free + custom | Yes | **Blocks GPTBot and Google-Extended** | Absent from some AI answers; menu only. The local `.ba` rival to watch |
| **QR Cjenik** (qr-cjenik.com.hr) | hr only | WebSite only | Dead since 2020, no H1, Covid copy | Yes, one-off EUR 130-150 | Yes (WordPress) | Allowed | Abandoned; done-for-you only |
| **dotyourspot** | en, hr, proper hreflang | Organization only | 60 URLs, no blog; 8 integration pages (Remaris, Monri, Viva) | Yes (booking product EUR 109-199) | Yes | Allowed | No guides, no legal content; reservations-led |
| **eBar** (ebar.mk) | mk, en; **no hreflang, `/en/` tagged `lang=mk`** | SoftwareApplication, Offer, self-reported AggregateRating | 19 URLs, no blog, thin landing pages (436-535 words) | Yes, EUR 35-119 | Yes | Allowed | North Macedonia only; closest feature set but claims 26 venues |
| **easyBar** (easybar.al) | sq; other locales missing from sitemap and hreflang | Org, SoftwareApplication, FAQPage, BlogPosting, Service | 36 URLs, 20 posts, 13 venue/feature pages (**best model for a content tree**) | No | Yes (Nuxt) | Allowed; `llms.txt` | Albania only; brand H1; no price or proof |
| **Centris** (centris.me, Montenegro; domain is the helper's guess) | sr, hreflang sr-ME | SoftwareApplication, Offer, FAQPage, Article | 23 URLs, one fiscalization how-to (2026-11-12); title targets "kasa za kafić" | Yes, from EUR 9.99 | Yes | Allowed | Montenegro only, ERP for ~15 verticals, no QR ordering |
| **RSS** (rss.ba) | unknown | None | **JS-only, 3 visible words**, no robots or sitemap (soft 200) | Not visible | **No** | n/a | Invisible to search and AI crawlers; not an SEO threat |

Not audited in depth: QODY, XPay, ByteFlow, Posly, Hermes QR, MenuForma, Order Buddy, TableTap, qrcode.ba, qr-menu.ba, SiMPLi, amiGUEST, qr-order.app, LeafPOS, eMENI.si (named in my SERP and AI sampling, 2.1 and 3). Section 6 lists this.

**Reading the helper's data:** doXmenu is the strongest SEO operator and is moving into the same markets in 24 languages; SKY POS is the strongest on legal depth; eMeni has our module set but no content; none has BiH fiscalization content, and the large POS names (RSS, Remaris) are weak or invisible as web properties. Three AI-visibility lessons: doXmenu and SKY POS explicitly allow AI crawlers and publish `llms.txt`; meni.ba blocks GPTBot and Google-Extended; four of thirteen have no real `llms.txt`.

### 2.3 Where they are weak (from the SERPs, my own reading)

1. **No hospitality-specific fiscalization content.** Google itself marks "ugostitelji" as missing on three of five results for the FBiH fiscalization query; the five results are an accountancy, a law firm, a news portal and a fiscalization-news site. None is a hospitality software vendor.
2. **No order-and-pay-with-fiscal-receipt page in Croatian or Serbian.** Google flags the missing words "naručivanje, plaćanje" (hr) and "fiskalni" (sr).
3. **Product-first, claim-only pages.** Snippets are slogans ("bez aplikacije, bez čekanja"). I saw almost no sourced, dated, law-referencing content on the product pages.
4. **Menu-only positioning.** The leaders in the SERPs sell a digital menu at about EUR 10 to 27 a month; the guest is sent no further. The deeper product (kitchen screen, waiter app, owner analytics, reservations) is not what they rank for.
5. **One competitor owns the AI answer with a listicle.** Google's AI Overview for the "best app BiH" question cites MenuForma's "7 najboljih aplikacija" article first. A neutral-looking comparison written by a vendor is working today. We can publish a better, honest one.
6. **Prices appear in AI answers.** The BiH price AI Overview synthesised a range from public pages. A vendor with no published price cannot be quoted.
7. **Country-level coverage is single-country.** Most sites are one country, one language (or a translated template). A multi-country site with each country's law is rare.
8. **Large systems barely compete in search.** RSS and Remaris (the large till vendors) did not appear on any page one I loaded. Their weakness is that they are invisible to a search-driven owner and to AI answers; our integration question is not an SEO question.

9. **doXmenu is the long-term threat, not the weak one:** 989 URLs, 24 languages, schema everywhere, an AI-crawler policy and a data page. Its weakness is product scope (menu only) and the absence of local law, so we should not try to out-publish it on "QR menu" generalities.

**Not measured:** backlinks and domain authority for any competitor (Ahrefs, Semrush, Similarweb need accounts; the helper tried the free checkers, see its file), traffic, number of indexed pages.

---

## 3. What AI answers today

Method: Google with `gl`/`hl` set to the country (not logged in, so AI Overview availability is partial) and **ChatGPT without login** (it searched the web). **Perplexity requires sign-in** ("Registriraj se i ponovi svoj zahtjev", 2026-11-29), so I did not use it. Claude, Gemini and Copilot not sampled. One run each, so this is a baseline, not a statistic.

| # | Prompt (language) | Engine | What it said / who was cited |
|---|---|---|---|
| 1 | najbolja aplikacija za naručivanje u kafiću BiH (bs) | Google | **AI Overview.** "No single app; depends on guest vs owner." Names QODY (guest, order and pay), browser QR menus ("per MenuForma review"), Sky Barman, Order Buddy, TableTap, FoodBooking. Cites menuforma.com, qody.ba, orderbuddy.app, sky-pos.ba. Organic: MenuForma listicle, qody.ba, orderbuddy.app, sky-pos.ba, tappmeni.com, itbase.ba, table-tap.app, xsoft.ba |
| 2 | Koja je najbolja aplikacija za QR naručivanje i plaćanje za kafić u Sarajevu? (bs) | ChatGPT (anonymous, web) | 1 QODY ("my first choice", Sarajevo, "starter from 0.5% commission on online payments", as ChatGPT states), 2 XPay (99 KM/month), 3 ByteFlow (29/69/119 KM/month + 100 KM set-up), 4 Posly. Sources: each vendor's own site. A "Fascano" image appears |
| 3 | QR meni za restoran cijena (bs) | Google | **AI Overview.** "About 120 KM a year for basic, 290 KM or more for advanced; about 9 to 27 EUR a month on annual billing; one-off about 60 KM." Cites an Instagram post (rbcweb, 17 Nov 2026), qrcode.ba, qr-menu.ba, OLX.ba |
| 4 | fiskalizacija FBiH 2027 ugostitelji šta trebaju znati (bs) | Google | No AI Overview in the part I saw. Organic: efirma.ba, advokat-prnjavorac.com (law text), unija.com, fiskaliziraj.me, indikator.ba |
| 5 | Šta ugostitelji u FBiH trebaju znati o novoj fiskalizaciji (Zakon 9/26) i rokovima? (bs) | ChatGPT | Long, mostly correct answer: law in Sl. novine 9/26, in force 2026-02-12, application at the latest 2027-08-31, existing rules apply until then. Cites upfbih.ba (Tax Administration FBiH), TuzlaInfo.ba, Akta.ba. No hospitality software vendor cited |
| 6 | QR jelovnik naručivanje i plaćanje na stolu restoran cijena (hr) | Google | Organic only: qrcjenik.com, qr-cjenik.hr, gustoqr.com ("free, Pro 49 USD a year"), qrcode.ba (24.90 KM/month), viteunetable.com |
| 7 | Koji je najbolji sustav za QR naručivanje i plaćanje za restoran u Hrvatskoj s fiskalizacijom, i koliko košta? (hr) | ChatGPT | 1 SiMPLi (simpli.bar, Remaris API, Monri; price on request), 2 amiGUEST (amidal.hr; price on request), 3 qr-order.app (EUR 10/month Solo). Sources: vendor sites. Taplito not in the part I read |
| 8 | program za kafić i restoran QR meni narudžbina sa stola fiskalni račun (sr) | Google | Organic: solve.rs, nastolu.com, enalog.si, xpay.rs, qr-order.app (from EUR 10), emeni.rs. Google: "Недостаје: fiskalni" |
| 9 | program za gostinstvo QR jedilnik naročanje z mize cena (sl) | Google | Organic: leaff.si (LeafPOS), emeni.si, enjoi.si, iamenu.ai, scanmenu.si, doxmenu |
| 10 | дигитално мени QR нарачивање од маса ресторан (mk) | Google | Organic: easyoffer.mk, menuforma.com, tefter.restaurant, qrmenu.mk, ebar.mk |
| 11 | menu digjitale QR porosi nga tavolina restorant çmimi (sq) | Google | Organic: easybar.al, doxmenu.com, iamenu.ai |
| 12 | how to do QR ordering at the table with fiscal receipt in Bosnia and Herzegovina restaurant (en) | Google | Organic: qrhubmenu.com, qrcode.ba, emeni.si, hermesqr.com, neksus.ba (RS fiscalization), menuthere.com |

**What this tells us**
- **Product answers lean on vendors' own pages and one listicle.** So the cheapest GEO moves are a clear, factual product page with a price table, and a fair comparison page. Google also says "non-commodity", first-hand content is what counts ([Google guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)).
- **Law answers lean on authorities, accountants and news.** To be cited here we need to be a primary-quality source: quote articles of the law, give the date, link the Gazette. We have the fact check; a vendor rarely does.
- **Answers differ between engines and between runs.** ChatGPT named QODY first; Google named a mix. Track a panel, not one result.
- Our own domain does not exist, so we appear nowhere today: baseline = 0 of 12.

Source notes: the Google AI Overview text is quoted from the page as read 2026-11-29; AI answers change within days.

---

## 4. The plan

### 4.1 Principles (what the sources actually support)

- **Google (primary, read 2026-11-29):** AI Overviews and AI Mode "rely on" the core ranking systems. No llms.txt, no extra markup, no content chunking, no "rewriting for AI", no seeking inauthentic mentions, no overfocus on structured data are needed. Do: unique first-hand content, clear structure, images and video, crawlable pages, good page experience, Business Profile data, measure in Search Console. "Scaled" pages made mainly to catch query variants violate the scaled content abuse policy ([Google guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)). The guide also says a site must be included in Search generative AI features in Search Console to be eligible (a new setting; check it is on).
- **FAQ rich results are gone.** Google deprecated them effective 2026-05-07 and removed the documentation ([Search Central updates log](https://developers.google.com/search/updates), read 2026-11-29). Keep visible FAQ sections because readers and other engines use them; do not expect a Google rich result from FAQPage markup.
- **OpenAI (primary):** OAI-SearchBot is for ChatGPT search; GPTBot is for training; settings are independent; ChatGPT-User is user-triggered. Allow OAI-SearchBot to be shown in ChatGPT search ([OpenAI crawler docs](https://developers.openai.com/api/docs/bots)).
- **Perplexity (search summary, not opened):** PerplexityBot indexes for search; Perplexity-User fetches on user request and "generally ignores robots.txt" ([Perplexity docs](https://docs.perplexity.ai/docs/perplexitybot)). Compliance is disputed ([Cloudflare, 2025](https://blog.cloudflare.com/perplexity-is-using-stealth-undeclared-crawlers-to-evade-website-no-crawl-directives/)).
- **Anthropic (search summary):** ClaudeBot (training), Claude-SearchBot (search quality), Claude-User (user fetches) ([Anthropic help](https://support.claude.com/en/articles/8896518-robots-txt-controls)).
- **Bing feeds Copilot and, via its index, much of ChatGPT search** (stated in an earlier SEO note for the pilot café's site; not independently re-verified today). Bing Webmaster Tools has an **AI Performance** report (public preview February 2026; June 2026 added intents, topics, citation share) showing which of your pages are cited in Copilot and Bing AI summaries ([Bing blog, Feb 2026](https://blogs.bing.com/webmaster/February-2026/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview), [June 2026](https://blogs.bing.com/search/June-2026/New-AI-Visibility-Insights-in-Bing-Webmaster-Tools-Intents-Topics-Citation-Share-Compare)). It shows citations, not clicks.
- **Third-party studies on who AI cites** (vendor studies, directional): Reddit, LinkedIn, review and comparison publishers and brand sites appear most; for B2B software LinkedIn leads in one study ([Search Engine Land](https://searchengineland.com/ai-search-engines-cite-reddit-youtube-and-linkedin-most-study-473138), [5W Q1 2026](https://www.5wpr.com/research/citation-source-audit-q1-2026/)). Balkan restaurant owners are not on Reddit, so I weight local news, accountants, LinkedIn, YouTube and review pages instead. Not verified for the Balkans.

### 4.2 Site architecture (Proposal)

**One domain, language in a folder.** (Domain name pending the brand decision; use the brand config file. A `.com` plus folders concentrates authority; ccTLDs per country split it and multiply work. Revisit only if a country partner needs its own domain.)

```
/                      English, x-default (as the pilot café's site: English at root)
/bs/  /hr/  /sr/       launch languages (sr = Serbian Latin)
/sl/  /mk/  /sq/       second wave (mk in Cyrillic)
```
Each language folder has the same page set. Slugs are **localized** for the money pages (`/bs/digitalni-meni/`, `/hr/digitalni-jelovnik/`, `/sr/digitalni-meni/`, `/en/qr-menu/`), all generated from one `routes.ts` map so hreflang pairs are computed, never typed. Same-language Bosnian/Croatian/Serbian pages must be genuinely different (vocabulary, currency, law, local examples, local competitors) or Google may fold them; one third-party source reports duplicate Balkan variants being ignored despite correct hreflang ([WPML forum thread, secondary](https://wpml.org/forums/topic/search-showing-wrong-language-results-in-google)). Do not machine-copy bs into hr and sr.

**Page groups**

| Group | Pages (per language) | Intent | Notes |
|---|---|---|---|
| Home | 1 | brand + buy | Plain-words value, the three proofs (live at one Sarajevo café, real product screens, legal research), demo and contact |
| **Services** (from `docs/services.md`, Catalog) | One page per live service: digital menu with allergens, multilingual menus, ordering at the table, kitchen screen, waiter app, owner analytics, reservations, pay at the table (**only with the legal wording in 4.9**), integrations (tills, fiscal printers). Services that are only "planned" get no page, only a line on a roadmap | buy | Each page: what it does, a real screenshot (demo restaurant, labelled), who it is for, what it costs, 5 to 8 questions answered in a sentence each, link to the legal guide where it matters |
| **Venue types** | Café/bar, restaurant, pizzeria, fast food/ćevabdžinica, hotel and beach bar, bakery. Start with 3 (café, restaurant, coastal/hotel); add only where the workflow truly differs | buy | Not a city × type matrix (that is scaled content abuse). Each page needs its own workflow, typical menu size, a sample set-up, and a real number from our data |
| **Countries / law hubs** | `/bs/` hub: FBiH, RS, Brčko pages; `/hr/` hub (Croatia B2C fiscalization); `/sr/` hub (ESIR); later sl, mk, sq | learn + buy | The pillar content (4.3). Each carries "reviewed on [date]" and a lawyer-review flag |
| **Compare** | Hub "Compare QR ordering and restaurant systems in [BiH / Croatia / Serbia]"; one page per notable competitor ("tirumi vs QODY", vs doXmenu, vs Taplito, vs Remaris/Monri, vs RSS, vs SKY POS); "Best QR menu apps in [country] 2026" | compare | Facts only, each with the competitor's own page link and the date read; show where a competitor wins. Honest tables are what AI engines quote. Rules in 4.8 |
| **Pricing** | One page, tiers in KM, EUR and RSD, per-restaurant monthly, what is included, what is extra, how payment and fiscal costs are separate | buy | **Needs Kerim's decision**; AI answers quote public prices (section 3 rows 1-3) |
| **Guides** (learn) | See 4.3 | learn | Author named, date published and updated, sources listed |
| **Tools** | Fiscalization readiness check (FBiH: what the law means for my restaurant, timeline), QR-menu cost calculator | learn, links | Original, linkable, non-commodity |
| **Proof** | The pilot café case study (only with the owners' written yes, per PLAN), "How we built it in Sarajevo" (about), method and sources page | trust | Real people and photos only |
| Docs | Public integration docs, API notes, status page | GEO | Technical readers and AI tools cite docs |
| Legal | Privacy, terms, cookies, company details (imprint) | trust | Required |

**hreflang rules.** Every page lists all its language versions including itself, plus `x-default` (the English page); reciprocal pairs only; each page's canonical is itself; use `bs`, `hr`, `sr-Latn`, `en`, `sl`, `mk`, `sq` (language, with script for Serbian Latin; BCP 47; Google documents language and optional region, so confirm `sr-Latn` in the Rich Results/URL Inspection after launch, fallback `sr`). Google chooses language from the page's visible text, not from `lang` or the URL ([Google](https://developers.google.com/search/docs/specialty/international/localized-versions)). No automatic redirect by IP or Accept-Language on the page URLs; a small language suggestion banner only.

### 4.3 Content plan: guides built from our own research

Rule from Google's guide: unique, first-hand, non-commodity. Our assets: the fact check of 2026-11-29, the market note, the pilot café's live data (published only with the owners' yes), the analytics inventory.

| Priority | Guide (working title) | Lang | Built from | Query it targets |
|---|---|---|---|---|
| P0 | **Fiskalizacija u FBiH za ugostitelje: šta Zakon 9/26 znači za kafić i restoran** (dates, ESET, who needs RPZ, old printers to about 2031, order documents, card = cash, e-receipt Art 20(3), what is still unknown) | bs, en | Fact check: ZFT Art 4, 5, 10, 11, 20, 28-33, 54, 61, 63, 86-90; Klix 2026-09-30 on stalled bylaws | #13, #14 |
| P0 | **Pricing page** and "Koliko košta digitalni meni i naručivanje u BiH 2026" with a table of the market (public list prices, dated) | bs hr sr | Market note + SERPs | #2, #3 |
| P0 | **Best QR menu / ordering apps in BiH 2026** (honest criteria, includes us, says where each competitor wins, dated) | bs | Market note + competitor audit | #1 |
| P1 | Can a guest pay by phone in a café in FBiH today? Printed receipt, card = cash, what is allowed | bs | Fact check section a | AI long tail |
| P1 | Fiskalizacija računa u Hrvatskoj 2026: B2C, svi načini plaćanja, JIR i ZKI, SHA-1 kraj 2027-01-01 | hr | Market note section 2 (Porezna uprava) | #15 |
| P1 | QR jelovnik s naručivanjem i plaćanjem u Hrvatskoj: kako radi s fiskalizacijom | hr | Market note | #6 |
| P1 | Napojnica karticom: što je dopušteno (HR) / zašto još nije uređeno (BiH) | hr, bs | Fact check section e; Porezna uprava | AI long tail |
| P1 | Naplata kartice: smije li ugostitelj naplatiti proviziju gostu (BiH ZPU 64(5) from about 2027-02) | bs | Fact check section d | AI long tail |
| P2 | QR meni, digitalni meni, aplikacija, POS: razlika | bs hr sr | SERP (EasyOffer ranks #1 on this in mk) | #17 |
| P2 | Serbia: ESIR i fiskalni račun za kafić; QR naručivanje sa štampanim računom (Ministry position 2026-11-13) | sr | Market note, fact 5 (secondary source; verify before publishing) | #7, #16 |
| P2 | Gubitak Glovo u BiH (2026-08-10): kako restoran zadržati naručivanje | bs | Market note | news hook |
| P2 | Alergeni i QR jelovnik: što zakon traži | hr bs | **Not yet researched** (EU 1169/2011 applies in Croatia; BiH status unchecked) | #11 |
| P3 | Ugostiteljska analitika: šta mjeriti (marža po jelu, no-show, vrijeme usluge) | bs en | our notes on restaurant profit levers and analytics benchmarks, the pilot café's analytics review | non-commodity |

Each legal guide carries: author name, "last reviewed" date, a visible "not legal advice" line, a bylaw-status box that is updated when the FBiH bylaws appear (watch fmf.gov.ba and pufbih.ba), and a link to the primary text. **Have a Bosnian tax lawyer review P0 before publishing** (already an open item in the fact check).

### 4.4 Technical specification

**Framework: Astro, static output (Proposal; I found no reason to choose otherwise).**
- Why: zero JS by default, static HTML for every page (an earlier SEO note for the pilot café's site says most AI crawlers do not run JavaScript), content collections for guides and legal data, i18n routing helpers, an official sitemap integration (`@astrojs/sitemap` v3.7.6, with an `i18n` option that adds `xhtml:link` alternates for pages that share the same path across locales; [docs read 2026-11-29](https://docs.astro.build/en/guides/integrations-guide/sitemap/)).
- Risk: Cloudflare acquired the Astro team on 2026-01-16; Astro stays MIT and open source ([Cloudflare press release](https://www.cloudflare.com/press/press-releases/2026/cloudflare-acquires-astro-to-accelerate-the-future-of-high-performance-web-development/)). Static output makes switching cost low. Check the current stable major before starting (Astro 6 was in beta in January 2026; I did not verify the current release).
- hreflang is **not** emitted by Astro's routing; write one `<Seo>` component that takes the page's translation map. Because slugs are localized, the sitemap integration cannot pair translated URLs by path; **write a custom `sitemap.xml` endpoint from `routes.ts`** (every URL with all alternates), plus per-language sitemaps if the file passes about 10,000 URLs (it will not soon).
- Build checks in CI that fail the build: every hreflang cluster reciprocal; every canonical absolute, self-referencing and in the sitemap; one `<h1>` per page; title and description present and within length; JSON-LD parses and matches visible text; no broken internal link; no `noindex` on indexable pages; images have dimensions and alt text; Lighthouse CI on 6 key pages.

**Rendering and URLs**
- Fully prerendered HTML; no content that exists only after JavaScript. Interactive tools (readiness check, calculator) are islands that degrade to the explanatory text.
- Trailing slash, lowercase, hyphenated ASCII slugs (č→c). HTTPS only; one host (decide `www` or apex once; redirect the other with 301).
- Canonical: self-referencing absolute URL on every page; query strings (utm, gclid) never indexed (canonical to the clean URL).
- 404 for removed pages (no soft-404, no redirect to the home page); 301 only for real moves. ([Google, 2026-11-27 update on 404s](https://developers.google.com/search/updates).)

**Structured data (JSON-LD, generated from the brand config and translation map).** Hygiene, not a ranking lever (Google's guide says no special markup is needed for generative AI).

| Type | Where | Notes |
|---|---|---|
| `Organization` (+ `logo`, `sameAs` LinkedIn, GitHub if public, Crunchbase), `WebSite` | home | Address, phone, email only if real and published |
| `SoftwareApplication` (`applicationCategory: BusinessApplication`, `operatingSystem: Web`, `offers`) | home, service pages | Google's rich result needs `offers.price` **and** an `aggregateRating` or `review` ([Google](https://developers.google.com/search/docs/appearance/structured-data/software-app)). We have no real reviews and PLAN forbids invented ones, so **no rating markup until real reviews exist**; the markup still describes the entity |
| `Service` or `Offer` with `priceCurrency` | pricing | Only for real, public prices |
| `BreadcrumbList` | all inner pages | |
| `Article` / `TechArticle` with `author` (`Person`), `datePublished`, `dateModified`, `inLanguage` | guides | Visible author and dates must match |
| `FAQPage` | pages with a real visible FAQ | Optional; no Google rich result since 2026-05-07 (above) |
| `VideoObject` | pages with a demo video | With transcript on page |
| `ImageObject` / `image` | product screens | |
| `LocalBusiness` / `ProfessionalService` | only the office page, only if a staffed, customer-facing location exists | Otherwise skip |

Do **not** use `HowTo` (rich result removed in 2023, per [Google](https://developers.google.com/search/blog/2023/08/howto-faq-changes)) or `Review`/`AggregateRating` without real reviews.

**robots.txt (Proposal; Kerim decides the training question).** Allow everything public; disallow only non-content paths such as `/api/`. Explicit user-agent groups, so the intent is documented (doXmenu and SKY POS do the same, section 2.2):
- Search and answer crawlers: **allow** `Googlebot`, `Bingbot`, `OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot`, `Applebot`.
- User-triggered fetchers: allow `ChatGPT-User`, `Perplexity-User`, `Claude-User` (they may ignore robots.txt anyway).
- Training crawlers: `GPTBot`, `ClaudeBot`, `Google-Extended`, `Applebot-Extended`: **Proposal: allow**, because we want models to know the product and its legal explanations, there is no paywalled content, and the site is the marketing asset. This is a business choice, not a technical one.
- `Sitemap:` lines for the sitemap and per-language sitemaps.
- **Hosting gotcha:** Cloudflare's defaults for new sites from 2026-09-15 are "allow search, block training and agent use for pages with ads" ([TNW, 2026-07-02, secondary](https://thenextweb.com/news/cloudflare-block-ai-crawlers-pay-publishers)); we have no ads, but before launch confirm in the host's bot settings that OAI-SearchBot, PerplexityBot and Claude-SearchBot are not challenged or blocked, and that Bing/Google are verified bots. The the pilot café site is on Netlify, which does not do this.

**llms.txt (Proposal: cheap, low priority).** Google says Search ignores it and it neither helps nor harms ([Google guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)); Mueller said in June 2025 "no AI system currently uses llms.txt" ([Search Engine Roundtable](https://www.seroundtable.com/google-ai-llms-txt-39607.html), summary only, not opened); an Ahrefs study of 137,000 sites says 97% of llms.txt files are never read (title only, [Ahrefs](https://www.ahrefs.com/blog/llmstxt-study/), not opened). It costs one build step on a static site: generate `llms.txt` and a `.md` twin of each page from the same content. Do it in week 4, not week 1. The real GEO work is the page content, not this file.

**Core Web Vitals.** Google's "good" thresholds at the 75th percentile: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 ([web.dev](https://web.dev/articles/defining-core-web-vitals-thresholds)). **Our targets (Proposal), measured on a mid-range Android over 4G in the Lighthouse mobile profile:** LCP ≤ 1.8 s, INP ≤ 150 ms, CLS ≤ 0.02, Lighthouse 95+ in performance, accessibility, best practices, SEO (the PLAN's bar). How: less than 50 KB of JavaScript on content pages; AVIF/WebP with `width`/`height` and `srcset`; hero image preloaded and not lazy; fonts self-hosted, subset to Latin Extended (č ć š ž đ) and Cyrillic for mk, `font-display: swap`, preloaded; no third-party scripts except privacy-friendly analytics; HTML cached at the edge. Product screenshots are the heaviest asset: serve per-language crops, not full-page PNGs.

**Images and OG.** Real product screens from the demo restaurant, labelled as demo (PLAN rule). Open Graph image per page and language at 1200×630, generated at build from a template with the page title in that language; `og:locale` per language; Twitter card `summary_large_image`. Alt text in the page language. Generated illustrations (the ChatGPT agent) are labelled as generated and never stand in for a product screenshot.

**Analytics and consent.** Pick a cookieless, privacy-friendly tool (Plausible, Umami or Cloudflare Web Analytics) so no cookie banner is needed for analytics; the BiH data protection law is in force (Sl. glasnik BiH 12/25, per the fact check) and Croatia/Slovenia are under GDPR. Proposal; confirm with the privacy review.

### 4.5 Local presence and entity signals

- **Google Business Profile:** eligible only with a staffed, customer-facing location or a service area business. A software company's office may not qualify; check before assuming. If eligible, set category, website, hours, photos. This is the single strongest local and map signal per the earlier SEO note and Google's guide ("Optimize your local business details"). The pilot café's own profile is the owner's business and separate.
- **Bing Places** for the same, and Apple Business Connect if relevant.
- **Entity consistency:** one legal name, one brand name, one address, one description on the site, LinkedIn company page, Crunchbase, Product Hunt, GitHub org. The brand name is not chosen, so these wait.
- **Wikidata/Wikipedia:** not now (no notability); revisit after press coverage.

### 4.6 Off-site plan

Ranked by value for the effort. All are **proposals**; nothing has been contacted.

| Channel | Why | Specific targets | Status of my evidence |
|---|---|---|---|
| **Fiscalization partners and accountants** | They are the cited sources on the law, and they have the owners | efirma.ba, Unija ETL Accounting (unija.com), indikator.ba, fiskaliziraj.me, advokat-prnjavorac.com: offer a free hospitality section or a joint guide, linking to the primary texts | Domains seen in SERP 2026-11-29; contacts not checked |
| **Till and fiscal-device vendors' partner pages** | Relevant links and distribution | Tring (kase.ba lists "Partnerska rješenja" for POS/ERP partners and integration drivers, per the fact check); Monri/Remaris integrations (dotyourspot and Taplito have Remaris integration pages) | kase.ba read in fact check; partnership terms not known |
| **Local business and startup press** | Links, mentions AI answers can pick up | Klix.ba (biznis), Bug.ba, Netokracija (HR), Startit (RS), Slovenian startup press | From memory, not verified today; Klix.ba is cited in the fact check |
| **Hospitality associations** | Trust and mailing reach | Croatia: UPUHH (hotels, [registry extract 2026-06-25](https://e-oglasna.pravosudje.hr/objave/dokument/e03b4cc5-f1da-4f79-b9e9-38586c0ffad2/preuzimanje)), HUP with the Nacionalna udruga ugostitelja (agreement 2023, [tportal](https://www.tportal.hr/biznis/clanak/hup-i-nacionalna-udruga-ugostitelja-potpisali-sporazum-o-suradnji-20230317)); BiH: Udruženje hotelijera i restorana u BiH and the employers' association FBiH (both seen only in 2020 news, current status not found); Serbia: not found in my search | Evidence is old or missing; verify before any approach |
| **Review and listing sites** | Software buyers and AI engines read them | G2, Capterra / GetApp, AlternativeTo, Product Hunt, SaaSworthy; local: Google Maps reviews of customers | Requires real customer reviews; do not list with fake ones. Whether G2/Capterra have Balkan restaurant-software categories filled: not checked |
| **LinkedIn** | Leading cited domain for B2B in one 2026 study ([5W](https://www.5wpr.com/research/citation-source-audit-q1-2026/)) | Company page; founder posts in bs/hr/sr with the legal findings | Study is a vendor study |
| **YouTube** | Google AI answers use video; Balkan owners watch tutorials | 6 short videos in bs/hr: "QR naručivanje u kafiću korak po korak", "Šta znači nova fiskalizacija za kafić" with transcripts and chapters | Proposal |
| **Facebook/Instagram** | Where owners actually are | Not for AI citation (login walls) but Google's AI Overview did cite an Instagram post on price | Observed 2026-11-29 |
| **Customers** | The most credible link and review | A pilot café case study (written yes needed), a second venue (owner's yes) | PLAN rule |

Avoid: paid link schemes, guest-post farms, mass directory submission and "seeking inauthentic mentions" (Google's guide names it as ineffective).

### 4.7 Measurement

| What | Tool | Notes |
|---|---|---|
| Rankings, impressions, clicks, indexing, hreflang, CWV | **Google Search Console** (Domain property via DNS TXT) | New **Generative AI performance report** for AI Overviews and AI Mode ([Google guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)); check the "included in Search generative AI features" setting |
| Bing and Copilot citations | **Bing Webmaster Tools** (import from GSC) incl. **AI Performance** report (citations, grounding queries, citation share) | Citations only, no clicks. Submit sitemap; run IndexNow after each deploy (script already exists in the product repo) |
| AI referrals | Analytics referrer report: chatgpt.com, perplexity.ai, copilot.microsoft.com, gemini.google.com, claude.ai | ChatGPT is reported to add `utm_source=chatgpt.com` to outbound links (from memory, check in the data). Expect small numbers and a lot of "dark" traffic |
| AI crawler visits | Host or CDN logs: `OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot`, `GPTBot`, `ClaudeBot`, `Bingbot`, `Googlebot` hits per week | Proves the pages can be read |
| **Prompt panel** (the real GEO metric) | The 12 prompts in section 3 plus 3 more, run monthly in bs, hr, sr, en on Google (AI Overview), ChatGPT, Perplexity (needs a login by Kerim), Gemini, Copilot; record: mentioned (y/n), cited URL, position, competitors named | Baseline today: 0 of 12. A script cannot replace this reliably because answers vary; keep it manual, 45 minutes a month |
| Conversion | Demo requests and contact-form submissions with a "How did you hear about us?" field (Google, ChatGPT/AI assistant, Facebook, recommendation …) | Self-reported source is the best AI-attribution signal available |
| Quality | Lighthouse CI per deploy; Search Console CWV report; Rich Results Test on one page per type | |

**Targets (Proposal, leading indicators, not promises).** Day 30: ≥ 90% of sitemap URLs indexed in Google and Bing; no hreflang or canonical errors in Search Console. Day 60: impressions on the P0 guides; first Search Console queries containing "fiskalizacija" and "ugostitelji". Day 90: mentioned in at least 3 of the 15 prompts on at least one engine; first demo requests with an organic or AI source. I will not promise rankings; a new domain with no links takes months.

### 4.8 Rules for comparison and legal content (protect the brand)

- Every competitor claim carries the competitor page URL and the date read, and says "according to their site on [date]". Prices are list prices as published; "price on request" is stated as that.
- Show where a competitor is better (price, free tier). Honest tables are what AI engines quote and what readers trust. Do not claim "best" without stated criteria.
- No invented customers, figures, quotes or ratings (PLAN rule).
- Legal pages: primary-text links, last-reviewed date, not-legal-advice line, lawyer review before the P0 guide goes live. Update within a week of any bylaw adoption.

### 4.9 One legal constraint on all copy

Under the new FBiH law our app must not itself issue receipts (an app that does becomes an ESET needing RPZ registration: Art 32-33; unapproved receipt-issuing systems risk Art 77 and Art 79 closure; fact check section b). Copy may say the app **passes the paid order to the venue's fiscal system or till**, and may say **what the law says**. It must not say or imply that the app "issues fiscal receipts" in FBiH, or "fully fiscalized" unless the flow is built and a lawyer has confirmed it. Check Croatian and Serbian claims separately (Croatia: cloud app may fiscalize with the venue's certificate; Serbia: via an approved ESIR; both in the market note).

### 4.10 Prioritised roadmap

**Days 0 to 30**

| Week | Do | Owner |
|---|---|---|
| 1 | Decisions: brand name and domain; launch languages (bs, hr, sr, en); public pricing yes/no and numbers; training-crawler policy; analytics tool; whether to publish the honest "best apps" article. Create `routes.ts`, brand config, Astro skeleton, i18n, `<Seo>` component with hreflang, JSON-LD builders, custom sitemap, robots, CI checks | Kerim decides; builder |
| 2 | Core pages in bs and en: home, services (as Catalog confirms live), pricing, demo/contact, imprint, privacy. **Write P0 FBiH fiscalization guide** and send for lawyer review | Claude 3 (copy plan), writers; Kerim for lawyer |
| 3 | hr and sr versions of the core pages (localised, not translated copies); comparison hub and "best apps in BiH 2026"; first venue-type pages (café, restaurant, coastal) | writers + builder |
| 4 | Go live bs/hr/sr/en. Search Console and Bing verified, sitemaps submitted, IndexNow run, bot access checked. `llms.txt` and `.md` twins. Baseline prompt panel saved. Start outreach to 5 accountants and Tring | Kerim (accounts), builder |

Blocked on the brand name: domain purchase, Search Console, GBP, social handles. Everything else is name-agnostic.

**Days 31 to 90**
- Croatia pillar and order-and-pay page (hr); Serbia ESIR guide after fact check; remaining P1/P2 guides; remaining venue-type pages (only those that differ).
- Tools: FBiH fiscalization readiness check; QR-menu cost calculator.
- Six YouTube videos with transcripts; LinkedIn posts from the legal research.
- Second-wave languages sl, mk, sq (core pages and one law page each) once the first three languages index cleanly.
- Listings: G2/Capterra/AlternativeTo/Product Hunt once a real customer will review; the pilot café case study if the owners agree.
- Partner pages: Tring, and Monri/Remaris if a partnership exists.
- Day 45 review: Search Console queries, Bing AI Performance, prompt panel vs baseline. Day 90: report to Kerim, retire pages that do not index or do not serve a query.

---

## 5. Open decisions for Kerim
1. Brand name and domain (blocks Search Console, GBP and outreach).
2. Public pricing, and in which currencies.
3. Allow training crawlers (GPTBot, ClaudeBot, Google-Extended)? Recommended yes.
4. Publish the honest "best QR menu apps" article that includes competitors by name? Recommended yes, with the rules in 4.8.
5. Who has the Bosnian tax lawyer review the P0 guide, and is a named author (Kerim or a team member) on the guides acceptable? Named authors help trust.
6. Log into Perplexity in the team browser once so the prompt panel can use it.

## 6. What I could not measure or verify
- Search volumes for any keyword (no Keyword Planner, Ahrefs, Semrush access). Google Trends gives only relative indices and zero for most product terms.
- "People also ask" boxes (none appeared). Backlink counts, domain authority and traffic of competitors (accounts needed; see the helper's file for what the free checkers returned).
- AI answers: one run per prompt, anonymous ChatGPT and Google only. Perplexity needed sign-in (not done). Claude, Gemini, Copilot not sampled. ChatGPT's reported prices (QODY 0.5% commission, XPay 99 KM, ByteFlow 29/69/119 KM) are ChatGPT's statements; I did not open those vendors' pricing pages. Google AI Overview availability depends on country and login; I was not logged in and my IP appeared as Sarajevo.
- Perplexity, Anthropic, Bing and Cloudflare crawler details are from search summaries of their docs; OpenAI's and Google's pages I opened and read.
- That `sr-Latn` is accepted as an hreflang value by Google (BCP 47 script subtag); check in Search Console after launch.
- The Balkan allergen-labelling rules for menus; the Ministry-of-Finance Serbia statement of 2026-11-13 (secondary source); whether QODY, XPay, ByteFlow, Hermes QR or Posly produce a legal fiscal receipt.
- Current status of hospitality associations in BiH and Serbia; whether G2/Capterra categories have Balkan listings.
- The current Astro stable version.

## 7. Sources read (2026-11-29)
Google: [Optimizing for generative AI features](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide), [Search Central updates log](https://developers.google.com/search/updates), [SoftwareApplication structured data](https://developers.google.com/search/docs/appearance/structured-data/software-app), [localized versions](https://developers.google.com/search/docs/specialty/international/localized-versions). OpenAI: [crawler overview](https://developers.openai.com/api/docs/bots). web.dev: [CWV thresholds](https://web.dev/articles/defining-core-web-vitals-thresholds) (search summary). Astro: [sitemap integration](https://docs.astro.build/en/guides/integrations-guide/sitemap/), [Cloudflare press release](https://www.cloudflare.com/press/press-releases/2026/cloudflare-acquires-astro-to-accelerate-the-future-of-high-performance-web-development/). Bing: [AI Performance, Feb 2026](https://blogs.bing.com/webmaster/February-2026/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview). Perplexity: [docs](https://docs.perplexity.ai/docs/perplexitybot). Anthropic: [robots.txt controls](https://support.claude.com/en/articles/8896518-robots-txt-controls). Observations: Google Search (gl/hl per country), Google Trends, anonymous ChatGPT, all 2026-11-29. Internal: an earlier SEO note for the pilot café's site, our notes on the Balkan restaurant ordering market and our fact check of BiH fiscalization and payments (2026-11-29; none published), `docs/PLAN.md`.
