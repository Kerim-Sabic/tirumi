# POS landscape and integration playbook (BiH, Croatia, Serbia, rest of the Balkans)

tirumi. Research done 2026-11-29 by POSScout. Nothing was signed up for, nobody was contacted, no money was spent. Every fact carries a link and "read 2026-11-29" unless another date is given. "Not found" means I searched and did not find it. Items marked **Proposal** are my reasoning, not facts.

Reading guide: section 1 = vendor tables, section 2 = RSS profile, section 3 = playbook (how aggregators connect to POS), section 4 = what this means for us (Proposal), section 5 = what I could not find.

---

## 0. Answers in short

1. **RSS is a small vendor, on the numbers I could find.** It is RSS d.o.o. Mostar (registered 2015-06-17, 7 employees, total revenue about KM 599k in 2025 and KM 771k in 2024, all products incl. ERP, hotel, gym, web shop) selling an ERP called NumberONE. Its hospitality product is "N1 Touch" (café/restaurant POS "adapted to all fiscal cash registers"). It already sells its own QR menu, call-waiter, waiter-phone ordering and kitchen screen, so it overlaps with us. No public API, no partner page, no client list, no third-party integration found. Whether it is the BiH leader by number of venues: **not verifiable**, no venue count is public. Sources in section 2.
2. **The only vendors with public APIs or partner programmes that matter for us:** Teron and SKY POS (Serbia), Monri/Remaris (Croatia and BiH, no public API but partners such as Taplito and dotyourspot are integrated, and a Wolt integration guide was published 2026-11-20), plus a long tail of small cloud POS vendors that list on Wolt's integrator page.
3. **In FBiH the fiscal printer is separate from the POS software.** Tring's fiscal server has an HTTP interface already used by Odoo and Oracle Simphony. That is an integration surface that does not need RSS's consent (section 4, route C).

---

## 1. Vendors by country

Conventions: "venues" = any evidence of installed base, always labelled as vendor claim unless independent. Prices are list prices if public. "Fiscal" = how the product fiscalizes. Contact = the public partner or sales route I saw; I did not use any of them.

### 1.1 Bosnia and Herzegovina (FBiH, Republika Srpska, Brčko)

Context for the table: FBiH today uses certified fiscal devices (printer/register) under law 81/09; the new law 9/2026 moves to certified software (ESET) but application starts at the latest around August 2027 and bylaws were not published in autumn 2026 (this repo's `docs/fiscalization-bih.md`, checked 2026-10-25). Republika Srpska already moved to software fiscalization under Law 15/2022 with an operator register (search summary of [paragraf.ba](https://www.paragraf.ba/propisi/republika-srpska/zakon-o-fiskalizaciji.html), read 2026-11-29, not opened in full). I found no list of certified restaurant software for either entity.

| Vendor (owner) | Product and technology | Venues / position (evidence) | Fiscal devices | API / partner / integrations | Price | Contact and source |
|---|---|---|---|---|---|---|
| **RSS d.o.o. Mostar** (owner Davor Knezović, director Anes Rahimić per CompanyWall) | NumberONE ERP; N1 Touch café/restaurant POS with waiter phone orders, QR menu and call-waiter, kitchen display (KDS); N1 POS, hotel, gym, web shop modules. Desktop POS ("works on all types of desktop, touch screen and all-in-one computers"); full profile in section 2 | No venue count or client list public. Company: 7 employees, revenue KM 598.9k (2025) | "adapted to all fiscal cash registers" (vendor text) | None found. Own web shop orders flow into its ERP (vendor text) | Not found | rss@rss.ba, +387 63 226 244, Dubrovačka 11a, 88000 Mostar. [rss.ba](https://rss.ba), [site content feed](https://rss-api.top/api/PageContent), [CompanyWall](https://www.companywall.ba/firma/rss-doo-mostar/MMEB8PrY) |
| **Remaris** (Monri Payments, Payten group) | Cloud hospitality register, kitchen screen, Orderman/Sunmi waiter handhelds with card payment, loyalty, back office; docs in Croatian | Monri: 10,000+ active cash registers across all its products ([Monri, 2026-01-19](https://monri.com/new-remaris-system-and-ai-powered-reports-2026/)); BiH case studies: Hari ćevapi, Travnik (2025-06-10), Kawa, Sarajevo (2025) via [Monri blog](https://monri.com/hari-cevapi-monri-remaris-handheld-terminals-2025/). BiH venue count: not found | Fiscal register as part of the product ([Remaris page](https://monri.com/products/remaris)) | Page lists integrations with Bolt, Wolt, Glovo, wholesale, cameras, webshop, "pass systems", drink-pouring systems. Wolt user guide for Remaris published 2026-11-20 ([docs.monri.com](https://docs.monri.com/docs/integracije-3.md)). No public API found. QR rivals Taplito and dotyourspot integrate with it (earlier research notes, not in this repository) | Quote only | [Monri contact](https://monri.com/products/remaris) (country sites rs si ro mk hr bih) |
| **SADEO** (Sarajevo) | POS for fiscal cash register, invoices, warehouse, finance; hospitality module; sister apps (web accounting, HR, bookings, cargo). "Keep it simple"; custom adaptation offered | Reference list shows about 10 caffe bars/restaurants among 30+ names (Caffe bar Aşık, Moment'um, Mambo, Restoran Brajlović, Infinity, Modus...). "More than a decade" in business | "supports all fiscal cash registers in BiH" (vendor claim via search summary) | No API found. Offers to adapt solutions to the client | Not found | info@sadeo.ba, +387 61 233 786. [sadeo.ba](https://sadeo.ba/) |
| **XSOFT d.o.o. Mostar** | xTouch café/restaurant ordering: touch screen, Android app for staff, owner reports; ERP, retail xPOS, web shop | Not found. xTouch page dated 2020-09-22 (may be stale) | Connected to a fiscal cash register for receipt printing (vendor text) | None found | Not found | [xsoft.ba xTouch](https://xsoft.ba/caffe-restaurant-xtouch/) |
| **Unitrade Soft** (Brčko) | unitradePOS KASA for retail; no hospitality functions seen | Reference clients are all retail (via search summary of vendor brochure, not opened) | Configures LPFR/VPFR (Serbian-style fiscal devices) and prints on 57 to 80 mm rolls | Not found | Not found | [brochure](https://unitradesoft.mojweb.ba/file/brosura-unitradepos-kasa/52) |
| **TRIO d.o.o.** and other fiscal-device resellers | Sell and service fiscal registers and printers of brands Tring, Config, Best BA; some hospitality POS equipment | Not found | Tring, Config, Best BA | Not found | Not found | [OLX shop page](https://olx.ba/shops/TrioDoo/onama) (search summary) |
| **Tring** (fiscal printer maker, FBiH) | Fiscal printers driven by Tring.Fiscal.Server (HTTP API) | Used by Oracle MICROS Simphony (driver "Tring fiscal print service (Bosnia Herzegovina)") and an Odoo module `tring_fiscal` by inovado.ba (commercial, OPL-1) | is the device | HTTP API exists; endpoint documentation not found publicly | n/a | [Oracle help](https://docs.oracle.com/cd/E67482_01/oscar/pdf/45/OnlineHelp_45/DvTringSvr.html), [Odoo app](https://apps.odoo.com/apps/modules/19.0/tring_fiscal) |
| Other BiH names found | Aduro ideja d.o.o. "AiKasa" (cloud invoicing app, Croatian regulatory text), Orderman handhelds (Austrian hardware used in Remaris installs) | Not found | | | | [AiKasa App Store](https://apps.apple.com/dk/app/aikasa/id6478492065) |

Delivery and payments around the till in BiH:
- Glovo left BiH on 2026-08-10 (losses of nearly KM 15 million in five years) ([n1info](https://n1info.rs/biznis/glovo-odlazi-iz-bih-za-pet-godina-napravili-minus-od-15-miliona-maraka/), [biznis.rs](https://biznis.rs/vesti/region/glovo-prestaje-sa-radom-u-bosni-i-hercegovini/)). I found no announcement that Wolt is entering BiH. Korpa and Zapp remain; neither a Korpa nor a Zapp POS integration or API was found.
- Monri is the main card gateway and Remaris's owner (see Remaris row and `Knowledge/Markets/Balkan restaurant ordering market.md` in the vault).

### 1.2 Croatia

Fiscal: B2C receipts are signed by the venue's own FINA certificate and sent to Porezna uprava in real time; no software certification for B2C receipt software; Fiskalizacija 2.0 is B2B e-invoicing ([Porezna uprava](https://porezna-uprava.gov.hr/hr/fiskalizacija-racuna-u-krajnjoj-potrosnji-b2c-poslovanje-azurirano-5-1-2026/8033); detail in the vault market note). So Croatian POS vendors are cloud-first.

| Vendor (owner) | Product | Venues / position (evidence) | Integrations / API | Price | Source |
|---|---|---|---|---|---|
| **Remaris** (Monri/Payten) | See 1.1 | 10,000+ registers across Monri products (2026-01-19) | Taplito, dotyourspot integrate; Wolt/Glovo/Bolt; no public API found | Quote | [Monri](https://monri.com/products/remaris) |
| **eKonobar** | ERP for hospitality: register, Orderman and smart watch, kitchen screens, stock, accounting, HR, PMS with Booking/Airbnb channels, **guest QR ordering and payment at the table**, Wolt/Glovo settlement | Testimonials only; count not found | Minimax, ePoslovanje, Moj-eRačun, Booking, Airbnb, Wolt, Glovo, Platko, Stripe. Has a "partner programme" for accountants, service firms and sales partners (nav link; page not opened) | Fiscal register package from EUR 19/month excl. VAT | [ekonobar.hr](https://www.ekonobar.hr/) |
| **FISKO Ugostiteljstvo** (olis.hr) | POS, Android ordering, kitchen monitor, cloud admin | "15+ years, 300+ users" (vendor claim) | Not found | Price list not read | [olis.hr](https://www.olis.hr/) |
| **POS Sector** via mojaKasa/MEMI | POS program plus equipment, mobile ordering, card payment | "30+ years", "hundreds of registers in operation" (vendor claim) | Not found | Quote | [mojakasa.hr](https://mojakasa.hr/) |
| **Bit REST** (Bitverus) | Modular hospitality software: back office plus fiscal till | Not found | Not found | Price list download | [bitverus.hr](https://www.bitverus.hr/bitrest) |
| **ISB "Barlov"** | Hospitality POS, offline mode, cloud backup, e-reports to accountant | "Clients" page not read | Accounting export | Pricing page not read | [programi.isb.hr](https://www.programi.isb.hr/index-en) |
| **w-Blagajna** (epospro.si, SI+HR) | Cloud POS with FINA/FURS fiscalization, KDS, QR menu | Not found | Lab4Pay, Besteron, Minimax, Pantheon; no public API | Negotiated | [wblagajna.eu](https://wblagajna.eu/?lang=en) |
| **Taplito**, **dotyourspot** | QR order-and-pay rivals, not POS | Not found | Both plug into Remaris; Taplito also Teya, Palion | Taplito EUR 100 + VAT per month | see vault market note |
| Hoteligy, 9POS, Infrasys (Shiji) in hotels | Hotel QR ordering; café POS; hotel F&B POS (Bluesun, 2023) | 9POS: 407 installs on myPOS marketplace | | | [Total Croatia / search summaries](https://blog.slantco.com/types-of-pos-systems-used-in-restaurants-in-croatia/) |

No independent ranking of Croatian restaurant POS by installed base was found. Remaris is the gatekeeper in the sense that rival QR products integrate with it, which is an observation about integrations, not about share.

### 1.3 Serbia

Fiscal: an approved ESIR application plus a PFR (local LPFR or the virtual V-PFR) and a security element; the approved-software register is at [purs.gov.rs](https://www.purs.gov.rs/eFiskalizacija/registar-odobrenih-elemenata-efu.html). 30+ vendors are approved (vault note `Knowledge/Markets/Balkan restaurant ordering market.md`).

| Vendor | Product | Venues / position (evidence) | API / integrations | Price | Source |
|---|---|---|---|---|---|
| **Teron** | ESIR, LPFR, cloud POS, "Self Order" for hospitality, middleware for POS/ERP/webshop | "78,000+ active devices, 700M+ fiscal receipts, 120+ partners" (vendor claim) | REST API, docs updated 2026-11-11, with invoice issuing, articles, search | Through distributors | [api.teron.rs](https://api.teron.rs/), [teron.rs](https://www.teron.rs/) |
| **SKY POS** (Sky Barman/Touch/Ros/Kitchen/Tablet) | Hospitality, retail and bakery POS, cloud, Windows/macOS/Linux/Android, waiter at table, QR order | "More than 4,000 clients in the region" (vendor claim) | REST "Sky API", accounting, delivery and payment integrations (earlier research) | Plans Start 3,490, Standard 5,990, Pro 6,990, All-in-One 11,990 (currency unlabelled) | [sky-pos.rs](https://www.sky-pos.rs/), [prices](https://www.sky-pos.rs/cene) |
| **Konty** | Cloud POS for hospitality and retail, works offline, hotel-room billing link, English UI | "10,000+ active business locations in Serbia and Montenegro", "14+ years" (vendor claim) | "Integrations" menu (not opened); hotel system integration in a testimonial | "from EUR 12 per month" (page); an earlier search summary showed 25/30/50 per month, unreconciled | [konty.com](https://konty.com/us) |
| **Halkom** | ESIR hospitality package | Not found | Not found | 1,990 to 2,490 RSD + VAT per month | [halkom.rs](https://halkom.rs/halkom-esir-ugostiteljstvo/) |
| **Cheers** | ESIR cash register app with kitchen display and waiter app | Not found | Not found | Not read | [cheers.rs](https://cheers.rs/) |
| **Syrve** (via partner in Serbia) | International restaurant POS | Not found | Delivery integrations | Not found | [syrve.rs](https://syrve.rs/en/) |
| UniSoft POS, BokaPOS, Tezga eKasa, BKC Soft, 30+ others | Approved ESIR vendors | Not found | FiskalAPI sells an approved ESIR as REST (9 RSD per receipt for the first 100 a month) | | [fiskalapi.rs](https://fiskalapi.rs/), vault note |

### 1.4 Rest of the Balkans (brief)

| Country | Vendors found | Evidence | Notes and source |
|---|---|---|---|
| Slovenia | Birokrat (Gostinec), Datalab Pantheon via Telekom Slovenije "Mobilna blagajna", Shopsy, w-Blagajna, FURS free Mini blagajna, Remaris/Monri (listed as a market in the 2025 catalogue) | Fragmented, accounting-software vendors; EUR 10 to 45 a month; none publish API docs except Birokrat mentions an API page | earlier research notes (not in this repository); [Telekom](https://www.telekom.si/poslovni/it-in-oblacne-storitve/storitve-v-oblaku/mobilna-blagajna); [FURS](https://www.fu.gov.si/nadzor/podrocja/davcne_blagajne_in_vezane_knjige_racunov_vkr) |
| Montenegro | Centris Cafe Pro (EUR 19.99/month, "over 1,000 users" all customer types), Sekas ARIA (EUR 25 to 50), Mtel m:fiskal (EUR 20.99, unverified), Konty | Cheap, already fiscalizing; integration only on Sekas premium | earlier research notes (not in this repository); [centris.me](https://www.centris.me/program-za-ugostiteljstvo/) |
| North Macedonia | B&G Soft "BarResto" (local restaurant platform, listed on Wolt's integrator page). Hardware fiscal-device regime | No pricing or counts found | [Wolt integrators](https://developer.wolt.com/integration-partners) |
| Albania | devPOS ("most used sales and fiscalization system in Albania", vendor claim, Wolt partner), fature.al (Wolt orders into POS, auto fiscalized), SoftExpres shpk | Counts not found | [Wolt integrators](https://developer.wolt.com/integration-partners) |
| Kosovo | Nothing specific found; "Logical" (POS and fiscalization, country not stated) is on Wolt's list | Not found | [Wolt integrators](https://developer.wolt.com/integration-partners) |

Wolt's own integrator catalogue (read 2026-11-29) lists "100+ integrations" and a "Become Wolt's integrator" call to POS providers; of the Balkan names, only IDEASOFT d.o.o. (PosBoss, country not stated), devPOS, fature.al, B&G Soft, SoftExpres and Logical appear. Remaris, RSS, SKY POS, Teron and Konty are not on that page (Remaris's Wolt integration is documented on Monri's side instead).

---

## 2. RSS profile

### 2.1 What the company is

| Fact | Value | Source (read 2026-11-29) | Confidence |
|---|---|---|---|
| Legal name | RSS d.o.o. Mostar (site schema: "Really Simple Solution d.o.o."), JIB 4227859230007, MBS 58-01-0057-15 | [CompanyWall](https://www.companywall.ba/firma/rss-doo-mostar/MMEB8PrY); site name in the page source of [rss.ba](https://rss.ba) | High: phone 063226244 on CompanyWall matches +387 63 226 244 on rss.ba |
| Founded | 2015-06-17 | CompanyWall | High (register data) |
| Address and contact | Dubrovačka 11 (site says 11a), 88000 Mostar; rss@rss.ba; +387 63 226 244 | rss.ba page source | High |
| Activity code | J 62.01 computer programming | CompanyWall | High |
| Owner and director | Owner Davor Knezović, director Anes Rahimić | CompanyWall (aggregates register data; I did not open the court register itself) | Medium: aggregator |
| Size | 7 employees. Total revenue KM 720.2k (2023), 770.6k (2024), 598.9k (2025); net profit about KM 193k, 265k, 233k; capital KM 461k (2025); "small" company class; no blocked accounts; bidder in public procurement | [CompanyWall financials](https://www.companywall.ba/firma/rss-doo-mostar/MMEB8PrY/financijski-podaci) (source stated there: FIA, APIF, Brčko finance directorate; last digits masked) | Medium: aggregator, masked digits |
| Not the same as | "RSS" Bijeljina (a 2021 entity with different owners), SourceForge's US "RSS" | CompanyWall; search summaries | n/a |

Reading the numbers: revenue of KM 0.6 to 0.77 million (EUR 0.3 to 0.4 million) across all its products and a 7-person team describe a small vendor. **Inference, not fact:** if most revenue were hospitality licences and support at a few hundred KM per venue a year, that would imply low thousands of venues at most; the real figure is unknown. ZoomInfo lists the firm at 1 to 10 employees and "RSS doo Mostar" ([ZoomInfo](https://www.zoominfo.com/c/really-simple-solutions/462983880)), consistent with CompanyWall.

### 2.2 Products (from the company's own site content feed)

The rss.ba page is a script-rendered Angular app; its text comes from a public content feed it calls itself (`https://rss-api.top/api/PageContent`, plain GET, no login). I kept a copy with the research (not in this repository). Product list: N1 Touch (hospitality), N1 POS and POS Petrol (retail and petrol stations), Robno materijalno (goods and materials ERP), RSS Gold (mobile analytics for owners), Hoteli (hotel management), Teretana (gym memberships), Web Shop (rented web shops integrated into the ERP), "Najam programera" (developers for hire). Meta keywords: "N1 touch, N1 Pos Petrol, Rss Gold, Web Shop, Robno materijalno, NumberONE, NumberONE ERP".

Hospitality product, quoted in translation: "NumberONE, one of the most popular programs for catering on our market. For cafés, restaurants, clubs, adapted to all fiscal cash registers." It markets: **ordering from a mobile phone** by the waiter ("from any mobile device the waiter creates the order at the table"), **"call the waiter and digital menu by scanning a QR code"**, and a **kitchen monitor (KDS)** claimed to speed kitchen delivery by up to 30%. (English page also names "Orderman" as the waiter-phone feature.) All vendor claims.

**Consequence for us:** RSS already sells a QR menu and call-waiter feature and waiter ordering, so a guest-ordering product competes with part of its roadmap. I found no public statement from RSS about integrations and no integration interface (as of 2026-11-29).

### 2.3 Technology (what is known, what is not)

| Question | Answer | Basis |
|---|---|---|
| Desktop or cloud? | POS runs on "desktop, touch screen and all-in-one computers" so a desktop client; waiter app on "any mobile device"; RSS Gold on a phone; web shops hosted by RSS. Whether the till is Windows, whether the DB is local SQL Server, Firebird, or something else: **not found** | rss.ba feed |
| Android handhelds? | Mobile ordering exists; native Android app listing under RSS or "N1": **not found** in Google Play search | Search 2026-11-29 |
| Fiscal link | Drives fiscal cash registers ("adapted to all fiscal cash registers"); which brands and protocol: not found | rss.ba feed |
| API / SDK / docs | None found: no developer page, no GitHub, no Swagger for the product (the site's own content feed is a CMS, not a product API) | Searches, rss.ba |
| Web shop to ERP | Orders from the rented web shop are "integrated into goods and materials business" so RSS already ingests orders from an outside channel into its own system | rss.ba feed |

### 2.4 Clients, integrations, third parties

- Client list or case studies: **none found** on the site, in search, in app stores or in job ads. Search for RSS in hospitality news in Sarajevo and Mostar returned nothing.
- Integrations with anyone (Wolt, Korpa, Monri, hotel PMS, accounting): **none found**. Not on Wolt's integrator page ([Wolt](https://developer.wolt.com/integration-partners)), not on Monri's pages.
- Any third party that integrated with RSS: **none found**.
- Two claims heard in conversation, that RSS is the market leader in BiH and that it does not allow integrations: neither could be confirmed from public sources. No public integration interface was found as of 2026-11-29. Treat both as unverified until a venue census (section 4) or a conversation tests them.

---

## 3. Playbook: how companies on top of many POS systems integrate

Researched by PlaybookScout (sub-agent), spot-checked by me (Deliverect FAQ quote and Qerko docs re-read 2026-11-29). Full notes with every URL and the "(snippet)" markers for pages seen only in search summaries were kept with the research (not in this repository). All dates "read 2026-11-29".

**Headline: nobody in this list gets into a POS by scraping or reverse engineering.** Every one says or shows that it goes through an API the POS vendor allows. The "agent on the till" (Omnivore) is a local bridge to the POS's own licensed API. The only documented no-consent route is read-only print-stream capture.

### 3.1 Company by company

| Company | How it connects | What it says about unsupported POS | How POS vendors were brought in | Who pays | Source |
|---|---|---|---|---|---|
| **Omnivore** (Olo, bought 2022-03-04, about $49.4M cash per Olo's 10-Q; snippet) | One normalised API over 12 POS (Aloha, Brink, Simphony, POSitouch, Squirrel, XPIENT...). On-prem tills get a local "POS Agent" (outbound only) that calls the POS's own API, e.g. Oracle Transaction Services | No "we will build it" offer; access via Olo partnerships and certification | Oracle PartnerNetwork Gold member, joint announcement 2018 (snippet); the venue must buy the POS vendor's API licence (Oracle Guest-Facing Transaction Services, Aloha Connect) | Venue buys the POS licence; Omnivore reportedly charges the app vendor $34.99 per location per month (a 7shifts statement) | [Olo](https://www.olo.com/omnivoreapi), [Simphony handbook](https://omnivoreapi.zendesk.com/hc/en-us/articles/13624009138587-Simphony-Install-Handbook), [7shifts](https://kb.7shifts.com/hc/en-us/articles/4417513859987) |
| **Deliverect** | Two paths, both API: the POS vendor builds to Deliverect's POS API, or Deliverect builds to the POS's API. On-prem POS: a firewall port or reverse proxy so the cloud reaches the till | Public "Request a New Integration" form, no fee or timeline. FAQ: "Deliverect doesn't scrape data... all integrations through APIs" | The venue asks its POS account manager to "activate API access" and passes credentials | Venue pays Deliverect (no public rate); one POS vendor reportedly adds $199 onboarding plus $75 a month (snippet) | [FAQ](https://deliverect.com/en/faq), [partner page](https://www.deliverect.com/become-a-partner), [network guide](https://help.deliverect.com/en/articles/7979112-guidelines-on-pos-network-integration) |
| **Otter** | Menu sync with 1:1 item matching so orders post as normal checks; otherwise tablet plus printer | Unlisted POS: the tablet is the fallback | Partner form, staging key, certification checklist (snippet; page 403) | Not found | [Otter help](https://helpdesk.tryotter.com/hc/en-us/articles/14384991378579-Otter-and-Point-of-Sale-POS-Integration) |
| **Doshii** (AU) | Middleware. POS vendors build to its POS API (WebSocket per venue for on-prem tills, webhooks for cloud); apps build to the partner API; certification in 1-hour sessions plus pilot | Site has "I'm a POS developer, how can I partner" FAQ, no terms | Pitch: Doshii "reduces development, maintenance and support expenses" with 24/7 monitoring; signed three POS in April 2021; 2019 reciprocal deal with Omnivore. POS vendor still does work (SwiftPOS needs a version and a support-enabled sync queue) | Venue pays AUD 89 or 129 a month, no order fees; app or POS partner charges may apply; no revenue share found | [docs](https://support.doshii.com/developer-support/hc/en-us/articles/360018043674-getting-started-with-doshii-pos-api), [pricing](https://doshii.com/en-au/pricing), [AusFoodNews](https://www.ausfoodnews.com.au/2021/04/15/doshii-signs-up-three-new-pos-partners.html), [SwiftPOS](https://help.swiftpos.com.au/doshii) |
| **Checkmate** | Two-way POS APIs, claims 50+ POS | Not found | Not found | Developer terms: no upfront or dev fees, "$0.12 per transaction, capped at $0.15 a month per location" (UNCERTAIN, the cap reads like a typo); restaurant price reported $85 to $100 a month (snippet) | [developers](https://itsacheckmate.com/marketplace/developers) |
| **Chowly** | "POS-native across 50+ systems"; for some POS it rides Omnivore | Not found | Via Omnivore | Not found | [Chowly](https://chowly.com/pos/), [Olo partners](https://partners.olo.com/partners/chowly/) |
| **me&u** | 70+ integrated POS; for any other POS a "POS Connector API" sends orders and guest data to the POS or printers; Doshii as middleware partner | The answer for a closed POS is "use the Connector API: your POS vendor or a developer builds it". No public docs found | Direct partnerships with Toast, Lightspeed, Square (vault note `Knowledge/Cases/me&u.md`) | Not found | [me&u](https://www.meandu.com/order-and-pay), [Doshii page](https://www.meandu.com/gb/integrations/doshii) |
| **Qerko** (CZ) | Reversed model: the POS vendor builds to Qerko's public docs. Three modes: **WebSocket for desktop POS behind NAT**, long-polling, webhooks for cloud POS. Calls: getTableList, getTableContents, getBill, paymentStart/Processed/Closed | "Are you a POS and want to support Qerko?" with Basic (pay), Extended (receive orders) and e-shop APIs | Certification by video call, then a production Pos-Id; sold through POS vendors' consultants (Septim partner page). No fee mentioned | Not found | [docs](https://docs.qerko.com/docs/introduction), [POS page](https://qerko.com/pos) |
| **sunday** | Official partner APIs and marketplaces: Lightspeed K-Series, Toast (needs Toast Partner Integrations), Silverware, NCR Aloha white-label "pay-at-table powered by sunday" (May 2024); US long tail through Omnivore | Not found | Partner programmes of each POS | Not found | [Olo partners](https://partners.olo.com/partners/sunday), [help centre](https://intercom.help/sundayapp-help/fr/articles/16889100) |
| **Toast, Lightspeed, Clover** (the POS side) | Partner API only after application, certification and a signed agreement (Toast). Single-customer "custom API" is read-only, priced per location, not resellable (Lightspeed) | n/a | n/a | Clover: developer keeps 70%, Clover 30% (secondary); Toast partner fees not public | [Toast](https://doc.toasttab.com/doc/devguide/apiPartnerIntegrationOverview.html), [Lightspeed PDF](https://files.cdn.thinkific.com/file_uploads/966438/attachments/a5a/a77/1d9/Custom_API_Access.pdf), [katalystos](https://www.katalystos.com/blog/pos-api-access-and-what-integrations-cost) |

### 3.2 The no-vendor-consent routes that exist

- **Print-stream capture (best documented).** Epson TrueOrder KDS pretends to be a TM-T88 receipt printer; the POS "prints" a kitchen ticket to it and the KDS parses the ESC/POS job. Parsers for about 55 named POS. For an unsupported POS Epson asks for byte-exact captures of every print job type; formats can change, and it is read-only (tickets in, nothing back). [Epson parsers guide](https://files.support.epson.com/pdf/pos/kds/111-56-urm-009_r3.36_trueorder_kds_parsers_guide.pdf)
- **Order to printer.** CloudWaitress and me&u's "Printer Gateway" print online orders to any ESC/POS printer. Staff re-key into the till. [CloudWaitress](https://cloudwaitress.com/?p=1324) (marketing; it says orders are "transmitted to your POS", unclear)
- **Customer-credentialed database reads** (BarTrack reads a local MSSQL with a read-only login the venue's IT creates; Restaurant365 polls the back office; snippets). Data out, not orders in.
- **Not found:** any documented case of injecting orders into a POS by reading its database or driving its screen, without a vendor agreement. CSV menu import as a standalone method: not found.

### 3.3 How reluctant POS vendors were persuaded (what the sources support)

1. **Customer pressure through a gated door.** Deliverect: the venue asks its own POS account manager to switch API access on. Omnivore: the venue buys the POS vendor's API licence, so the POS vendor earns from the integration.
2. **Make it cheap and certified for the POS vendor.** Doshii sells "less development, maintenance and support cost" and does certification in 1-hour sessions; Qerko publishes its docs and certifies by video call.
3. **Reciprocity and big-vendor partnerships.** Omnivore and Oracle (Gold partner), Omnivore and Doshii, sunday and NCR Aloha (white label).
4. **Revenue share is rarely public.** The only figures: Clover 70/30 (secondary), a 2019 Toast 30% report the source calls outdated, Checkmate per-transaction fee, Omnivore's $34.99 per location. No evidence in these sources of a closed vendor being talked round with a revenue share.

### 3.4 Legal and contract points
EU Software Directive 2009/24/EC Art 6 allows decompilation only narrowly (lawful licensee, indispensable for interoperability, information not otherwise available) ([legislation.gov.uk copy](https://www.legislation.gov.uk/eudr/2009/24/article/6/data.html)). BiH is not in the EU; I did not check whether BiH law mirrors it, nor any RSS licence terms. API licences carry resale limits (Lightspeed, Toast). Parsing a printout on a device the venue owns is not decompilation, but a licence may still forbid it: **UNCERTAIN, not legal advice, no EULA read.**

---

## 4. What this means for us (Proposal)

Everything here is **Proposal**: my reasoning from the facts above, not a decision and not tested.

### 4.1 Four observations that shape the plan

1. **The market is more open than it first looks.** The BiH hospitality vendors I found are small (RSS: 7 staff; SADEO and XSOFT are small local shops) and several advertise customisation. Only Remaris (Monri/Payten) is a large player, and its partner route runs through a payments company we may deal with anyway.
2. **In FBiH the legal receipt comes from the fiscal printer, not from the POS software.** Tring's fiscal server has an HTTP interface already used by Oracle Simphony and an Odoo module. So the legal receipt can be automated without the till vendor's consent (route C below), while the till's own books are a separate question.
3. **RSS overlaps with us** (QR menu, call-waiter, waiter-phone ordering, KDS) and is the venue's vendor, so the leverage is the pilot café as its paying customer, not us.
4. **Qerko's model fits RSS-type desktop tills exactly.** Its WebSocket mode is designed for "POS systems running on local hardware behind a NAT, such as a desktop application in the restaurant". The POS vendor builds a small client to a published spec; the sources show nothing the POS vendor has to give up.

### 4.2 Three routes that could work for us

| Route | What it is | Works when | Limits |
|---|---|---|---|
| **A. Publish an open "tirumi POS API" and make it easy to adopt** (Qerko and Doshii pattern) | Documented calls to read open checks per table, post new items to a check, report payment; connection modes WebSocket (desktop till), webhook (cloud till). We also offer to write the adapter ourselves against whatever hook the vendor exposes (file drop, local REST, DB table with written venue consent) | The POS vendor agrees; venue pressure helps | Needs a willing vendor. RSS, Remaris: unknown |
| **B. Fiscal-printer bridge** (Tring first) | A local agent next to the fiscal printer sends receipt lines and payment type to the device and writes the receipt number back (already designed in this repo's `docs/fiscalization-bih.md`). The legal receipt no longer needs re-keying | The venue's printer has a documented server (Tring: existence confirmed, endpoint docs not found) | Solves the legal receipt, not the till's own records. **Risk to test:** if the till does not see sales we fiscalize directly, its daily totals, stock and cashier reports will not match the fiscal device. Needs a test with a service technician |
| **C. Read-only print-stream capture of the till's receipt or kitchen printer** (Epson TrueOrder pattern) | A virtual or network printer receives what the till prints and our agent parses it to see rung-up sales and close the loop on our orders | The till can print to a network or virtual ESC/POS printer | One-way (cannot inject our orders into RSS), needs raw captures per till, formats drift, licence terms unchecked |

Baseline when none of these is ready: today's flow (order printed in kitchen, waiter re-keys), with the "fiscalized" toggle already designed. That is the CloudWaitress / me&u Printer Gateway level and the sources confirm it is a common fallback.

### 4.3 Who to approach first, and with what offer

Offer principles: we do not sell a till, a fiscal register or ERP, so we are a channel that sends the vendor's venues paid orders and (optionally) card payments; the vendor keeps till, stock, fiscal and the customer. Cost to the vendor should be as near zero as we can make it, because that is what Qerko and Doshii sell. No fee amounts are proposed here; Omnivore ($34.99 per location a month, charged to the app vendor), Doshii (AUD 89 to 129 a month, charged to the venue) and Checkmate (per transaction) show the range of who-pays models.

| Order | Target | Why | Offer |
|---|---|---|---|
| 0 (this week, free) | **Till census in Sarajevo**: note which till and fiscal printer each of 15 to 20 target venues uses (logo on the screen, receipt footer, printer brand) | Nobody has published venue counts, including for RSS. This shows which vendors actually lead and how many venues each route unlocks | n/a, no contact with vendors needed |
| 1 | **Monri / Remaris** | Biggest installed base found (10,000+ registers across Monri products), present in BiH (Hari ćevapi, Kawa), rival QR products already integrate, Wolt guide published 2026-11-20, and Monri is a payments company with a commercial reason to want card volume (if Monri is or becomes our gateway; see `docs/monri-payments-architecture.md` in the app repo, not read by me) | Partner-API access for order injection; in return, card payments of QR orders through Monri and co-marketing. Ask for sandbox and certification route |
| 2 | **SADEO (Sarajevo) and XSOFT (Mostar)** | Small, local, offer customisation, café/restaurant references (SADEO), likely to answer; each is a reference integration we can show others | We write the adapter; they expose an order-import hook; free listing in our product plus a referral arrangement (terms to decide) |
| 3 (parallel, via the pilot café) | **RSS** | Unknown share, no public API; but the pilot café is its customer and RSS already takes orders from its own web shop into its ERP, so an ingest path exists inside its product | The pilot café's owner asks RSS for a documented order-import interface; we supply the Qerko-style spec and write the adapter; RSS keeps the till, fiscal link and customer, and gets venue goodwill. Do not depend on it; keep route B and the baseline running |
| 4 (Serbia, when we go there) | **Teron and SKY POS** | Both publish APIs or have a partner route (Teron REST docs updated 2026-11-11; SKY POS REST API and 4,000+ clients claimed), and they also solve fiscalization via ESIR | Standard partner application. Konty (10,000+ locations claimed, English UI) is a candidate once its integrations page is read |
| 5 (Croatia) | **Remaris again; eKonobar is a competitor, not a partner** (it has its own guest QR order-and-pay) | Croatian fiscalization needs no certification, so cloud POS is open | Same as 1; also check Teya, Palion integrations that Taplito lists |

### 4.4 Things to check before any approach (still open)
- The RSS licence terms the venue signed (resale, third-party access, data ownership). I did not see any.
- What RSS's till can export or import today (CSV, file drop, local DB). Ask the pilot café's staff to look at the admin menus and the printer settings; no vendor contact is needed.
- Which fiscal printer the pilot café has and whether its server is installed (`docs/fiscalization-bih.md` assumes a Tring-type device; not confirmed for the pilot café).
- Legal review of routes A (DB write) and C in BiH. Nothing in this file is legal advice.

---

## 5. What I could not find

- RSS: any client list, venue count, price, product screenshot, technology facts (OS, database, protocol to fiscal printer), integration or API statement, app-store listing, job ads, court-register extract (I used the CompanyWall aggregator; the official FBiH business register search needs a form post I did not use).
- BiH: venue counts for any POS; any list of certified restaurant software for FBiH or Republika Srpska; Brčko hospitality vendors; Korpa/Zapp integration or API; whether Wolt will enter BiH.
- Croatia/Serbia/others: installed-base rankings; partner contacts and partner programme terms for Remaris, Teron, SKY POS, eKonobar; Kosovo vendors; Monri Remaris API documentation.
- Tring: the HTTP API endpoint list (only existence via Oracle and Odoo pages).
- Playbook: any public price or timeline for a closed or unsupported POS from Omnivore, Otter, Chowly, Checkmate, sunday or me&u (Deliverect only has a request form); time to build one connector; what POS vendors pay or earn per integration; me&u Connector API docs; Orderbird, Tabit and Posist partner terms; any documented case of order injection without a vendor agreement; any POS-vendor lawsuit over a third-party integration; BiH law on interoperability.
- Playbook caveats: several playbook facts are from search summaries and are marked "(snippet)" in the helper's notes (kept with the research, not in this repository); Qerko lists 26 POS on its Czech page, not the "~30" claimed.
