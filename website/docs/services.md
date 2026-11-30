# Service and feature inventory — tirumi

Built from the product itself (the app's code, read only) by Catalog, task t17, **read 2026-11-29**.
Purpose: the marketing site may list only what is below, with the status below.

## How to read this

**Status** (one of four):
- **LIVE**: the code is on `main` and runs in production at a pilot café in Sarajevo, with no known blocker. Evidence of production use is an internal review of the pilot's live data on 2026-11-21 ("live review", not published) unless said otherwise.
- **PARTIAL**: on `main`, but switched off, not connected, needs a purchase or setup the venue must do, or only part of it exists.
- **BUILT**: finished on a branch or in a worktree, not on `main` / not in production.
- **BUILT (in the demo)**: on `main`, tested and running in the offline demo (section 8), but not yet in daily use at any venue. The website calls these "new".
- **PLANNED**: only in docs, no code.

**Evidence** is a path in the app (the root of this repository) unless it starts with another root. `docs/` = the app's docs. "Audit" = `docs/master-product-audit.md` (2026-07-31 baseline, findings later marked fixed in its summary table).

**Screenshots** are the offline demo's PNG captures (`node scripts/demo-screens.mjs`, `docs/demo-mode.md`; taken 2026-11-30 from the demo, whose dishes carry generated photographs; each capture folder has an index `README.md`). **They show the offline demo of a fictional restaurant ("Casa Demo") with generated sample data, not a real customer.** Say so wherever they are used. Some of the same screens are in `docs/screens/` as `.webp`. Where there is no screenshot the cell says "none".

**Branches.** The statuses describe the earlier private repository on 2026-11-29, where some features were still on branches (marked BUILT). This repository was made later from the white-label code, so check the code here for the current state.

---

## 1. For guests

| # | Service | What it does for the venue | Status | Evidence | Best screenshot |
|---|---|---|---|---|---|
| G1 | Scan the QR, no app, no account | A guest opens the menu from the table's QR code; the only question is their name. | LIVE | `src/pages/TableEntry.tsx`, `TableNumberEntry.tsx`; README "What it does" | guest-01-welcome.png |
| G2 | Menu with photos, allergens, dietary tags, prep time, portion | Guests see what a dish is, what is in it and how long it takes, so waiters answer fewer questions. | LIVE | `src/pages/GuestMenu.tsx`, `CategoryPage.tsx`; Audit P2-24 (allergens, portion, prep time added; no modifiers) | guest-04-category-mains.png |
| G3 | Menu in Bosnian, English and Arabic (right to left) | The same menu reads naturally for locals, tourists and Arabic-speaking guests. | LIVE | `src/lib/i18n.ts` (`Locale = 'en' \| 'bs' \| 'ar'`); screens guest-14, guest-15. Arabic card form falls back to English (Audit P2-25) | guest-15-menu-arabic.png, guest-14-menu-bosnian.png |
| G4 | Search the whole menu | A guest who wants "water" or "baklava" finds it without guessing the category; sold-out dishes show, labelled. | LIVE | Audit P2-23 (fixed); `docs/growth-and-merchandising.md` items 1, 9 | guest-02-menu-home.png |
| G5 | A page and a link for every dish | Each dish has its own address to share or find through search. | LIVE | `src/pages/DishLink.tsx`; routes `/menu/:venue/dish/:dishSlug` in `src/App.tsx`; `scripts/seo-prerender.ts` | guest-05-dish-detail.png |
| G6 | Featured dishes, offers, "new", combos on the menu | Management pushes what it wants to sell; a combo lets the guest choose burger and drink with surcharges, and each station gets its own part. | LIVE | `src/pages/admin/AdminPromotions.tsx`; `docs/growth-and-merchandising.md` (merchandising tags) | guest-06-combo.png |
| G7 | Order from the phone, with a note for the kitchen | The guest builds and sends the order; running total stays in view; removing a dish can be undone. | LIVE | `src/pages/CartPage.tsx`; growth item 8 (undo) | guest-07-order-bar.png, guest-08-cart.png |
| G8 | One relevant suggestion in the cart, dismissible | Suggests the one thing that goes with the order (side, drink); never preselected, never sold out, never repeats a dismissed one. | LIVE | `docs/growth-and-merchandising.md` (hard rules); Audit P1-27; in use at the pilot (live review) | guest-08-cart.png |
| G9 | "Something to finish with?" after the meal | After food is served and before the bill is asked, offers coffee or dessert. | LIVE | growth item 3; Audit P1-28. A sharper version ("suggestions that earn") is BUILT, see G22 | guest-11-order-tracking.png |
| G10 | Order confirmation with a short order code, then live tracking | The guest quotes "#047" to staff and sees received, preparing, ready, served. | LIVE | Audit P1-20, P1-21; `src/pages/RunningTabPage.tsx`. A real ETA is **not** modelled (growth item 10, "Partly") | guest-10-order-sent.png, guest-11-order-tracking.png |
| G11 | Pay at the table, in cash or by card terminal | The waiter brings the terminal; the app records which method was used. | LIVE | in use at the pilot (live review); Audit P1-15 | guest-09-checkout.png |
| G12 | Pay by card on the phone (3-D Secure, Monri) | Guest pays online; the order reaches the kitchen only after the payment is confirmed. | **PARTIAL** | Built, but off in production: `docs/monri-go-live.md` ("disabled and must stay disabled"); live review "card online is off (Monri not connected)". Needs a Monri online merchant account | guest-12-card-payment.png, guest-13-card-paid.png (demo card is simulated) |
| G13 | Optional tip | Guest chooses 0, 5, 10 or 15 %; nothing is preselected. | LIVE | Audit P1-22; `src/pages/CartPage.tsx` | guest-09-checkout.png |
| G14 | Call the waiter, ask for the bill | One tap from the table; shows on the waiter's phone, the floor monitor and the kitchen board. | LIVE | `src/pages/RunningTabPage.tsx`, `WaiterDashboard.tsx` | guest-11-order-tracking.png |
| G15 | Split the bill | Guests at one table split the tab between them. | LIVE | `src/components/guest/SplitBillSheet.tsx`; README | guest-11-order-tracking.png |
| G16 | Rate the waiter and the visit | Collects a rating that feeds the waiter performance page. | LIVE | `src/components/guest/ServerRatingStep.tsx`, `ReviewPrompt.tsx`; in use at the pilot (live review). Open proposal: the card appears when the bill is asked, before the food arrives (internal note, 2026-11-16) | none |
| G17 | Book a table online | Guest picks day, time and party size and leaves a name and phone; the venue confirms or declines; a request is a request until a person answers. | LIVE | `docs/reservations.md`; `src/pages/ReservePage.tsx`. Switched on at the pilot (live review) | guest-16-reserve.png |
| G18 | Reservation status page, calendar add, cancel | The guest sees the answer within seconds on their own private link and can cancel until the time. | LIVE | `src/pages/ReservationPage.tsx`; `docs/reservations.md` | none |
| G19 | Privacy notice in three languages | Explains what is stored; required for trust. | LIVE | `src/pages/Trust.tsx`; routes `/privacy`, `/bs/privacy`, `/ar/privacy` | none |
| G20 | Ordering paused / menu-only mode | The menu stays visible while ordering is off; the guest is told why. | LIVE | Audit "Ordering is paused"; `docs/reservations.md` and `docs/restaurant-staff-training.md` ("Menu only") | admin-21-service.png |
| G21 | Table session safety | A phone that comes back a week later cannot send an order to someone else's table (3 h idle expiry). | LIVE | Audit P1-37 | none |
| G22 | First-visit guide and "suggestions that earn" | A one-time guide that says the guest can order from the phone; suggestions ranked by the margin a take adds, failing pairs give way. | BUILT | A branch of the earlier private repository (`release/guide-and-suggestions`, `src/components/guest/FirstVisitGuide.tsx`); not in this repository as of 2026-11-29 | none |

## 2. For the kitchen and bar

| # | Service | What it does for the venue | Status | Evidence | Best screenshot |
|---|---|---|---|---|---|
| K1 | Kitchen display, live | New, preparing and ready tickets appear the moment an order is sent, with table, waiting time, allergens and notes; calls and bill requests on top. | LIVE | `src/pages/KitchenDisplay.tsx`; `docs/kitchen-and-printing.md` | kitchen-01-board.png |
| K2 | Kitchen and bar stations | Each station sees only its own items; a combo splits into its kitchen and bar parts. | LIVE | `docs/kitchen-and-printing.md` §2; `menu_items.station` | kitchen-03-bar.png |
| K3 | "All day" count | Shows how many of each dish are waiting, cooking and ready, computed in the database so it stays right past 300 rows. | LIVE | `docs/kitchen-and-printing.md` §4 | kitchen-02-all-day.png |
| K4 | Item-level status and time-boxed undo | Cooks mark lines; a mis-tap can be undone for 90 s by default (0 to 300 s). | LIVE | `docs/kitchen-and-printing.md` §1, §3; `docs/order-state-machine.md` | kitchen-01-board.png |
| K5 | Kitchen history and reprint | See what was served today; reprint a ticket. | LIVE | `src/pages/KitchenDisplay.tsx`; Audit P1-8 | kitchen-04-history.png |
| K6 | Live / Reconnecting / Offline indicator | The screen tells staff when it has gone stale and polls every 15 s. | LIVE | Audit P1-10 (fixed); `docs/restaurant-staff-training.md` | kitchen-01-board.png |
| K7 | Sound and sound test | A chime for new tickets. | LIVE | `src/lib/kitchen-sounds.ts`; `docs/demo-guide.md` ("Test sound") | none |
| K8 | Tickets on a network thermal printer, printed once | New orders print at the right station by themselves (Epson Server Direct Print, Star CloudPRNT, 80 or 58 mm); claim in the database so a ticket never prints twice. | **PARTIAL** | On `main`: `supabase/functions/cloudprnt`, `docs/printing.md`, Audit P1-8. The pilot's printer was down during the live review; the venue must buy and connect the printer (about 500 to 700 KM each per `docs/printing.md`, prices checked 25 Oct 2026) | admin-20-printing.png |
| K9 | Print from a tablet (Bluetooth or USB) | A fallback when there is no network printer. | **PARTIAL** | `docs/printing.md` ("Or print from a tablet"); `src/lib/printer-direct.ts`. Needs a tablet kept on with the kitchen screen open | admin-20-printing.png |
| K10 | Kitchen slow-down switch and order holds | The manager tells the system the kitchen is slow, and orders outside service hours wait for a waiter to confirm. | LIVE | admin-21 "kitchen delay, order holds"; `docs/demo-guide.md` step 5; tests in `src/lib/held-orders.ts` | admin-21-service-full.png |
| K11 | Android kitchen app | The kitchen screen as an installable tablet app. | **PARTIAL** | `android/README.md`; whether it is installed at the pilot is not documented | none |

## 3. For waiters and the floor

| # | Service | What it does for the venue | Status | Evidence | Best screenshot |
|---|---|---|---|---|---|
| W1 | Waiter phone: what needs me now | Food to carry, a table calling, a bill request, what each table owes. | LIVE | `src/pages/WaiterDashboard.tsx` | waiter-01-attention.png |
| W2 | My tables and recording how a table paid | The waiter marks cash or terminal; the day can then be reconciled. | LIVE | Audit P1-15, P2-19 | waiter-02-my-tables.png |
| W3 | Floor monitor | Every table at a glance: free, seated, food up, calling, wants the bill. Waiters act by name and PIN. | LIVE | `src/pages/WaiterMonitor.tsx` | floor-02-all-tables.png, floor-01-waiters.png |
| W4 | Who covers which section tonight | The manager assigns waiters to sections per shift, so alerts reach the right person. | LIVE | `src/pages/admin/AdminFloorTonight.tsx`. Per-day task; without it tables show "No waiter yet" (it was skipped on some days at the pilot, live review) | admin-13-tonight.png |
| W5 | Lock-screen alerts to waiters | A locked phone still gets "table 5 ordered / is calling" (Web Push). | **PARTIAL** | `supabase/functions/notify-staff`; needs the VAPID keys set and each waiter to allow alerts (`docs/new-restaurant.md`, `npm run vapid:keys`) | none |
| W6 | Waiter sign-in by login card; floor PINs | Owner or admin creates a waiter in under a minute; a card shows address, username, password and PIN once. | LIVE | `supabase/functions/create-waiter`, `waiter-login`; `docs/demo-guide.md` | admin-17-waiters.png |
| W7 | Waiter screen as a home-screen app | The phone page installs like an app. | LIVE | `docs/restaurant-staff-training.md` ("Add to Home Screen") | none |
| W8 | Android waiter app | A waiter app for Android. | **PARTIAL** | `android/README.md` (same project as K11) | none |

## 4. For the owner and manager

| # | Service | What it does for the venue | Status | Evidence | Best screenshot |
|---|---|---|---|---|---|
| O1 | Dashboard | Today's revenue, orders, tables and calls, and the three most valuable things to do next. | LIVE | `src/pages/admin/AdminDashboard.tsx`. Note: "revenue" is defined differently on different screens (internal note 2026-11-16) | admin-01-dashboard.png |
| O2 | Analytics: why sales moved | Compares with last week by tables, spend per table and party size; by daypart, day and category. | LIVE | `src/pages/admin/AdminAnalytics.tsx` | admin-02-analytics.png |
| O3 | Daily report and closing the day | Sales by payment method, what is still owed, close against drawer and terminal. | LIVE | `src/pages/admin/AdminReports.tsx`; Audit P1-17 | admin-03-reports.png |
| O4 | Menu intelligence | Lists, in KM per week, dishes looked at but never ordered, pairings to suggest, items sold out. | LIVE | `src/pages/admin/AdminMenuIntelligence.tsx`; `docs/growth-and-merchandising.md` | admin-04-menu-intelligence.png |
| O5 | Menu engineering: star, plowhorse, puzzle, dog | Classifies every dish by what it sells and earns. | PARTIAL | `AdminMenuIntelligence.tsx`; works only as an estimate until the venue enters a cost per dish (the pilot had not entered costs at the time of the live review) | admin-05-menu-engineering.png |
| O6 | Suggestion results | How often each suggestion is shown, taken and paid, and which pairings the data supports; weak pairs retire themselves. | LIVE | `docs/growth-and-merchandising.md`; `docs/measuring-upsell.md` | admin-06-suggestions.png |
| O7 | "What the app earned" with a holdout | Compares tables shown suggestions with tables shown none; reports itself "not reliable" under 100 orders per side. Holdout is off by default. | LIVE | `src/pages/admin/AdminImpact.tsx`; `docs/measuring-upsell.md` | admin-08-impact.png |
| O8 | Tomorrow's prep forecast | A per-dish prep estimate from the same weekday of past weeks; shown only when it beats "same as last week". | PARTIAL | Card is on the Daily report page (the screens index wrongly says admin-07). It counts the weeks before a venue started as zero, so it needs several weeks of trading first (live review) | admin-03-reports.png (the card), admin-07-prep-forecast.png |
| O9 | Promotions | Featured dishes, sale prices with a time window, "new", combos. | LIVE | `src/pages/admin/AdminPromotions.tsx` | admin-09-promotions.png |
| O10 | Menu editor in three languages | Prices, photos, allergens, categories, sold out in one tap. | LIVE | `src/pages/admin/AdminMenu.tsx` | admin-10-menu.png |
| O11 | Machine-translate the menu | Fills in Bosnian and Arabic from the English text; a field a person has edited is never overwritten. | LIVE | `supabase/functions/translate-menu/index.ts` (uses an OpenAI-compatible AI endpoint or Lovable's gateway; needs one configured). Quality of the Arabic and Bosnian output is untested here | admin-10-menu.png |
| O12 | Orders: search, cancel, refund record | Find any order by code; cancel with a recorded reason. | PARTIAL | `src/pages/admin/AdminOrders.tsx`; Audit P2-18: cancellation complete; refunds are **recorded internally, no call to the payment provider, no refund screen** | admin-11-orders.png |
| O13 | Reservations desk | Requests waiting, tonight's bookings, confirm or propose another time, with rules (first and last time, largest group, notice). | LIVE | `src/pages/admin/AdminReservations.tsx`; `docs/reservations.md` | admin-12-reservations.png |
| O14 | Waiter performance | Each waiter's tables, sales, speed and guest ratings. | LIVE | `src/pages/admin/AdminPerformance.tsx`; live review (times not normalised for section) | admin-19-performance.png |
| O15 | Append-only audit log | Who cancelled, refunded, reprinted or changed what, and when. | LIVE | `src/pages/admin/AdminAudit.tsx`; Audit P1-9 | admin-22-audit.png |
| O16 | Staff and manager accounts | Owner appoints a restaurant admin, resets passwords, sees every sign-in. | LIVE | `src/pages/admin/AdminTeam.tsx`, `supabase/functions/manage-admins`; `docs/demo-guide.md` | admin-18-team.png |
| O17 | Two (or more) restaurants side by side | One owner login sees all restaurants; each restaurant's staff see only their own; nothing crosses. | LIVE | `docs/demo-guide.md`; "Both restaurants" page (`AdminOverview.tsx`, owner only) | none (hidden in the demo) |
| O18 | Ordering and service controls | Accept orders on/off, pay at the table on/off, service hours, kitchen delay, suggestions, reservations switches. | LIVE | `src/pages/admin/AdminService.tsx` | admin-21-service.png |
| O19 | Cash vs card-terminal reconciliation | Staff record how each table paid, so the drawer and the terminal batch can be matched to orders. | LIVE | Audit P1-15; live review | admin-03-reports.png |
| O20 | Fiscal receipt number kept per order | Staff record the receipt number from the venue's own fiscal device; the day report can flag orders not recorded. **The app is not a fiscal device.** | PARTIAL | `docs/fiscalization-workflow.md` ("This application is not a certified fiscal device"); `set_order_fiscalization(...)` | admin-11-orders.png |
| O21 | Manager's phone app | The admin added to the home screen. | LIVE | `src/lib/manager-app.test.ts`; `android/README.md` ("/manager-app/") | none |
| O22 | One-minute tour and page search | Ctrl K finds any page by name; "What's new" tour on first open. | LIVE | `src/components/admin/nav/admin-nav.ts`; `docs/demo-guide.md` | none |

## 5. Setup and hardware

| # | Service | What it does for the venue | Status | Evidence | Best screenshot |
|---|---|---|---|---|---|
| S1 | QR codes, per table and one for the door | Print a code per table or a single venue code; rotate a code in one click if it leaks. With the single code the table number is guest-declared (a guest can claim a different table; accepted, as with a paper menu). | LIVE | `src/pages/admin/AdminQRCodes.tsx`; Audit P1-36 | admin-15-qr-codes.png |
| S2 | Tables and floor sections | "How many tables?" generates them; group into terrace, inside, garden. | LIVE | `AdminTables.tsx`, `AdminSections.tsx`; `docs/demo-guide.md` | admin-14-tables.png, admin-16-sections.png |
| S3 | TV menu board | A portrait or landscape TV at the entrance rotates sections with photos, prices and a QR code. | LIVE | `src/pages/TvMenu.tsx`; route `/tv` (answered on the pilot's site, checked 2026-11-29). Prices on the TV are bare numbers by design | tv-01-portrait.png, tv-02-landscape.png |
| S4 | Ticket printers and tablets (see K8, K9, K11) | Any tablet or phone with a browser runs the kitchen and waiter screens; printers are the only hardware the venue must buy. | PARTIAL | `docs/printing.md` | admin-20-printing.png |
| S5 | A website for each restaurant, in three languages | Home, menu, every category, every dish and the booking page as real HTML at its own address, in each language. | LIVE | `scripts/seo-prerender.ts`; `src/lib/seo/` | none |
| S6 | Found by search engines and AI assistants | Structured data (restaurant, menu, FAQ, reservations), sitemap, `llms.txt`, a page per dish, FAQ answers. | LIVE | `src/lib/seo/`; `scripts/seo-prerender.ts` | none |
| S7 | Venue's own domain | The site answers at the venue's own domain. | LIVE | `docs/new-restaurant.md` ("Its own domain") | none |
| S8 | White-label packs: each restaurant is a folder of its own facts, colours, words, files | The same code serves different restaurants with their own look, languages, currency and clock; a built-in check proves no customer's name leaks into another's site. | PARTIAL | `restaurants/_base`, `restaurants/casademo`, `restaurants/fixture`, `restaurants/README.md`; `npm run leaks` (on 2026-11-29 Casa Demo and the leaks check were still on a branch of the private repository) | demo-01-hub.png |
| S9 | `npm run new`: a new restaurant from a handful of facts | Scaffolds a pack and a guide "from nothing to a live restaurant". Developer work today, not a self-service sign-up. | BUILT | on a branch of the private repository on 2026-11-29; `docs/new-restaurant.md`, `docs/new-restaurant-database.md` (one Supabase project per customer) | none |
| S10 | Offline demo, no server | The whole product runs in a browser with sample data; an order placed on the guest tab appears on the kitchen tab. | BUILT | `docs/demo-mode.md`; `src/demo/`. Public hosting not decided | demo-01-hub.png, demo-02-stage-guest-kitchen.png |
| S11 | Staff training and demo script | Training sheets for waiters, kitchen and managers (English and Bosnian), a role-by-role demo script and a reset for after a rehearsal. | LIVE | `docs/restaurant-staff-training.md`, `.bs.md`, `docs/demo-guide.md`, `docs/demo-reset.md` | none |
| S12 | Sites republish themselves after a switch | Turning reservations or menu-only on or off updates search-engine data within the hour. | PARTIAL | `docs/reservations.md`; `.github/workflows/republish.yml` is switched off in the product repo and meant to run in each restaurant's deploy repo | none |

## 6. Integrations

| # | Service | What it does for the venue | Status | Evidence | Best screenshot |
|---|---|---|---|---|---|
| I1 | Monri card payments (Components) | Online card payment with the card form hosted by Monri; the webhook verifies the signature, amount and currency, ignores replays, and releases the order to the kitchen once. | **PARTIAL** | `supabase/functions/monri-create-payment`, `monri-webhook`; `docs/monri-payments-architecture.md`; Audit P0-1 to P0-6 (fixed). Not run against a live Monri account; needs sandbox credentials and an online merchant account (`docs/monri-go-live.md`) | guest-12-card-payment.png (simulated) |
| I2 | Monri / any physical card terminal | The app records "card terminal" as how a table paid; it does **not** talk to the terminal. | LIVE (record only) | Audit P1-15; in use at the pilot (live review) | waiter-02-my-tables.png |
| I3 | WhatsApp messages about reservations | The guest gets "request received / confirmed / declined / cancelled" in their language from the restaurant's own WhatsApp Business number; the restaurant can be alerted on any WhatsApp number. | **PARTIAL** | `supabase/functions/reservation-messages`; `docs/whatsapp-messages.md`. Not connected at the pilot at the time of the live review; needs a Meta business account, a number and a card; per-message cost is Meta's ("a few cents at most", not verified here) | none |
| I4 | "Tell the guest" by WhatsApp, Viber or text | One tap from the admin's own phone, free; works with no setup. | LIVE | `docs/whatsapp-messages.md` | admin-12-reservations.png |
| I5 | Network printers: Epson (Server Direct Print), Star (CloudPRNT) | See K8. | PARTIAL | `docs/printing.md` | admin-20-printing.png |
| I6 | Web Push alerts | See W5. | PARTIAL | `supabase/functions/notify-staff` | none |
| I7 | Fiscal: record the receipt number, flag the unrecorded | See O20. | PARTIAL | `docs/fiscalization-workflow.md` | admin-11-orders.png |
| I8 | Fiscal: drive the venue's existing certified fiscal printer automatically (a "bridge", e.g. Tring) | Orders marked paid would be sent to the fiscal printer and the receipt number written back. | PLANNED | `docs/fiscalization-bih.md` ("Automatic fiscalization, step 1"): needs the printer's make and model and the distributor's documentation; no code | none |
| I9 | Connect to an approved fiscal system under the new FBiH law (ESET) | Would sign and report orders. The app itself will **not** become the issuer (certification needs a 1,000,000 KM bank guarantee and ISO certificates; law 9/2026 Art. 33). | PLANNED | `docs/fiscalization-bih.md` | none |
| I10 | Direct connection to the venue's cash register (POS) | Orders would arrive in the till. | PLANNED | Not in the product. Market research in `docs/research/pos-integration-routes.md` (BridgeLab). The pilot café's till is RSS ([rss.ba](https://rss.ba/)); no public integration interface for it was found as of 2026-11-29 (`docs/research/pos-landscape.md`, section 2) | none |

## 7. Languages and markets

| # | Service | What it does for the venue | Status | Evidence | Best screenshot |
|---|---|---|---|---|---|
| L1 | Guest languages: Bosnian, English, Arabic | Three languages, chosen by the guest's phone or by hand; Arabic is right to left. | LIVE | `src/lib/i18n.ts`; `restaurants/_base/locale.ts` (`languages: ['en','bs','ar']`) | guest-14-menu-bosnian.png |
| L2 | Prices in KM (convertible mark, BAM), Sarajevo clock | The default for every pack: "12.50 KM", `Europe/Sarajevo`. A pack's `locale.ts` can replace it; card payment is coded for BAM. | PARTIAL | `restaurants/_base/locale.ts`; `docs/monri-go-live.md` (`MONRI_CURRENCY=BAM`). Other currencies are not tested here | none |
| L3 | Bosnian market rules (FBiH fiscal regime, Monri, local printers) | Built around Sarajevo's rules. Republika Srpska and Brčko District regimes are not covered. | PARTIAL | `docs/fiscalization-workflow.md` ("Republika Srpska ... separate regime ... this document does not transfer") | none |

---

## 8. New in phase 1 (2026-11-30)

Added by WebFeatures (task t109) from the phase-1 architecture (`docs/architecture/phase1.md`), the team's notes on what was merged, and the demo captures in `demo-pitch/screens-tirumi-v3` (2026-11-30). All of it is on `main` (merged 2026-11-30, main `03a0605`), passed the full test bar there, and runs in the offline demo; **none of it is in daily use at a venue yet**. Status for all rows: **BUILT (in the demo)**. The website marks each as "new" and never presents it as proven at a venue.

| # | Service | What it does for the venue | Status | Evidence | Best screenshot |
|---|---|---|---|---|---|
| N1 | Dish options and extras (modifiers) | Required and optional choices per dish (milk, size, extras, "no onion") with surcharges; required groups block "Add" until chosen; shown on the cart, the tab, the kitchen card and printed tickets. | BUILT (in the demo) | `src/features/modifiers/`; migrations `20261203*`; phase1.md §3A | guest-17-options.png |
| N2 | Waiter ordering on the phone | Order pad with quick keys for the most-sold items, search, options per line; the round goes to the kitchen like a guest order. | BUILT (in the demo) | `src/features/waiter/`; `staff_place_order` (migration `20261204000100`) | waiter-04-order-pad.png |
| N3 | One bill per table, shared cart, another round | Guest and waiter orders on one check; every phone at the table edits one shared cart that is sent once; "another round" re-adds the last round's drinks and names anything sold out. | BUILT (in the demo) | `guest_cart_*`, `another_round`; phase1.md §3B | waiter-03-table-check.png, guest-21-shared-cart.png |
| N4 | Guest CRM: join after ordering, stamp card, rewards | A guest joins with a mobile number only after an order exists; the number is confirmed by a code sent to the venue's WhatsApp Business number; stamps on paid checks above a minimum, daily cap per phone, reward as a dish or an amount. | BUILT (in the demo) | `src/features/crm/`; migrations `20261205*`; phase1.md §3C | guest-18-stamps-join.png, guest-19-stamps-joined.png, admin-26-guests-loyalty.png |
| N5 | Consent per channel and the guest's own data page | Offers are a separate unticked box per channel (WhatsApp, e-mail); the guest page shows stamps, rewards, codes and consents, and lets the guest correct, download, withdraw or delete. Consent texts are lawyer **drafts**. | BUILT (in the demo) | `crm_guest_page`, `guest_forget_me` (C's version); `/guest/me` | guest-20-guest-page.png |
| N6 | Discount codes | Percent or amount off, dates, use limits, minimum order; applied to the check through the till's adjustment ledger. | BUILT (in the demo) | `crm_redeem_code` → `apply_adjustment` | admin-27-guests-codes.png |
| N7 | Campaigns with a held-out group | Welcome, win-back, one-off messages to members who consented, with a holdout. **Sends nothing**: the sender (`crm-send`) is sandbox-only, no WhatsApp or e-mail channel is connected anywhere, and the consent texts await a lawyer. | BUILT (in the demo), sending OFF | `supabase/functions/crm-send` (sandbox only) | admin-25-guests-campaigns.png |
| N8 | Review request for every rating | One neutral review link for every rating (never filtered by score); a low rating alerts the owner. | BUILT (in the demo) | `guest_submit_visit_rating` (C's version) | none |
| N9 | Menu times (dayparts) | Breakfast, lunch, dinner by day and hour, by the venue's clock; a dish with no menu time sells whenever the venue is open. | BUILT (in the demo) | `src/features/menu-time/`; migration `20261206000100` | admin-28-menu-times.png |
| N10 | Daily menu ("dnevni meni") | Today's dishes published to the top of the guest menu and the venue's website. The stored special price is **not charged** (dishes sell at their menu price). | BUILT (in the demo) | `admin_publish_daily_menu`, `public_get_daily_menu` | admin-29-daily-menu.png |
| N11 | Sold out until… and portion counting | Kitchen, waiter or manager sells a dish out until end of service, day, tomorrow or manual; counted portions go down with each order and sell out at 0; unstarted cancelled lines give portions back. Counting cannot be switched on from the admin yet (we switch it per venue); a sold-out reaches open guest menus within about 30 s. | BUILT (in the demo) | `staff_set_item_availability`, `admin_set_stock`, order_items trigger | kitchen-05-sold-out.png, admin-30-stock.png |
| N12 | Till basics: checks, payments, split | Till screen with open checks; pay whole, by item, by guest, equally or by amount; cash with change, card terminal (recorded), several payments. | BUILT (in the demo) | `src/features/till/`; migrations `20261207*`; phase1.md §3E | till-01-check.png, till-02-pay.png, till-03-split.png, waiter-05-pay.png |
| N13 | Void, discount and refund with a reason | Each needs a permission and a reason and writes the audit log; refunds are recorded against the payment (money moves on the terminal or in cash). | BUILT (in the demo) | `void_order_line`, `apply_adjustment`, `record_refund` | till-01-check.png |
| N14 | Shifts, cash drawer, X and Z reports, export | Shift with float, cash in/out, close against counted cash (difference reported, never corrected); X report during the shift; Z closes the day with a gap-free number and totals by payment method, VAT rate and waiter; CSV export. The Z is "tirumi's daily report", **not a fiscal report**. | BUILT (in the demo) | `open_shift`, `close_shift_v2`, `x_report`, `close_day`, `accounting_export` | till-04-x-report.png, till-05-shift-close.png, till-06-day-close.png |
| N15 | Open till (POS) API and venue agent | Documented API (`docs/connectors/pos-api.md`, OpenAPI and AsyncAPI): signed webhooks with retries, check open/get, post a round, menu mapping, report the fiscal receipt number; a venue agent for tills on a PC. No till maker has connected yet. | BUILT (in the demo), test mode | `supabase/functions/connector-*`, `agent/` | admin-31-connections.png |
| N16 | Fiscal adapters | Croatia (CIS test environment), Serbia (an approved cloud ESIR's sandbox), Republika Srpska (OFS test environment); FBiH Tring adapter is emulator-only. **All flags locked off for every venue; no pack or seed may switch them on.** In FBiH no code path issues a receipt. | BUILT, test mode only | `supabase/functions/_shared/fiscal/`, `src/contracts/fiscal.ts`; phase1.md §3F | admin-31-connections.png |

Rows above that this section supersedes: G15 (split now also by item, by guest, equally or amount at the till), O12 (refunds now recorded per payment with a reason), I8 (Tring adapter exists, emulator only, locked), I10 (open POS API exists, not connected anywhere).

---

## Limits a customer must be told

Each is a fact in the product today, not a roadmap.

1. **Not a fiscal device.** The app issues no fiscal receipts and must not be shown to an inspector as a fiscal system. Every sale still goes through the venue's certified fiscal device; the app only stores the receipt number. Evidence: `docs/fiscalization-workflow.md` ("Read this part first"); `docs/fiscalization-bih.md`.
2. **No cash-register (POS) connected anywhere.** An open till API exists (N15) but no till maker has connected; orders do not flow into any till. At the pilot café, "sales rung only into the fiscal till are invisible", so every revenue, best-seller and waiter figure describes **QR orders only**. Evidence: internal note 2026-11-16 (finding 1); live review 2026-11-21.
3. **Online card payment is not switched on at the pilot café and needs a merchant account.** It stays off until Monri issues an online merchant account (a physical terminal's account does not cover e-commerce) and sandbox cases pass. A physical terminal can be used at the table and is only recorded, not connected. Evidence: `docs/monri-go-live.md`; live review ("Monri not connected").
4. **Refunds are records only.** Cancelling is complete; a refund is recorded against the payment with a reason (N13), with no call to any payment provider: the money moves on the card terminal or in cash. Evidence: Audit P2-18; `record_refund`.
5. **Three guest languages: Bosnian, English, Arabic.** No other language exists in the code. Staff and admin screens are in English only (training sheets also in Bosnian). Evidence: `src/lib/i18n.ts`; `docs/restaurant-staff-training.md` ("The staff screens are in English"); `docs/restaurant-staff-training.bs.md`.
6. **Prices in KM (BAM) by default.** Other currencies are a pack setting but are not tested or sold here. Evidence: `restaurants/_base/locale.ts`.
7. **Arabic card form is in English.** The Monri card sheet falls back to English for Arabic guests. Evidence: Audit P2-25.
8. **A table QR can be misused.** With one venue-wide QR the table number is typed by the guest; per-table codes avoid that. Evidence: Audit P1-36 ("accepted").
9. **The kitchen printer is a purchase, and tickets can fail.** Network printers (Epson TM-m30III, Star TSP143IV LAN class) cost about 500 to 700 KM each (prices checked 25 Oct 2026); the budget path needs a tablet left on. Evidence: `docs/printing.md`; live review.
10. **WhatsApp reservation messages need setup.** The venue needs a Meta business account, its own WhatsApp number and a card. Guests without WhatsApp get no automatic message but see the answer on their page. Evidence: `docs/whatsapp-messages.md`.
11. **No promised order time.** The guest sees status steps; a real ETA is not modelled. Evidence: `docs/growth-and-merchandising.md` item 10.
12. **Menu engineering and margins are estimates** until the venue enters a food cost for each dish; the forecast needs several weeks of sales. Evidence: live review (no dish costs entered; forecast warning).
13. **No delivery or take-away ordering.** Loyalty, discount codes and dish options now exist but are new (section 8, BUILT in the demo). Combos and sale prices exist. Evidence: `docs/growth-and-merchandising.md` ("Recommended as experiments, not shipped"); Audit P2-24, P3-31. I found no delivery or take-away code in the routes of `src/App.tsx`.
14. **Automatic "how much did the app earn" is an upper bound** unless the holdout is switched on. Evidence: `docs/measuring-upsell.md`; live review (holdout off).
15. **Real-world results are small so far.** Ordering from the table runs at one pilot café in Sarajevo; at the time of the review the first service on real phones, kitchen tablet and printer was still being proved. Do not publish customer numbers without Kerim's approval. Evidence: live review.
16. **New features are not proven at a venue.** Everything in section 8 is built, tested and in the demo, not in daily use anywhere. Say "new"; never present it as proven.
17. **Card payment from the guest's phone stays off** (see 3), also for the new waiter pay sheet: the terminal is recorded, not connected.
18. **Campaigns send nothing** until a venue connects WhatsApp or e-mail **and** a lawyer has reviewed the consent and processor texts (drafts today). The stamp card needs the venue's WhatsApp Business number, because guests confirm their number there.
19. **Fiscal connections are test-mode only** and locked off for every venue. **tirumi never issues FBiH fiscal receipts**; in FBiH and Brčko staff type the receipt number from the venue's certified device, and tirumi's Z report is not a fiscal report.
20. **Card tips are locked in BiH** until a written opinion of the tax administration (Porezna uprava); cash tips can be recorded. No surcharge or platform fee exists anywhere.
21. **The till has no offline mode yet**; it needs an internet connection.
22. **Daily-menu special prices are not charged**, and portion counting has no admin switch yet.

---

## Proposed headline per group (Proposal, not approved; no figures, no customers)

| Group | Proposal |
|---|---|
| For guests | "Scan, order, pay. No app, no waiting for the bill." |
| For the kitchen and bar | "Every order on the right screen the moment it is sent." |
| For waiters and the floor | "Know which table needs you before they wave." |
| For the owner | "See what sold, what was only looked at, and what to change." |
| Setup and hardware | "A QR code, a tablet and a printer. Running the same day." (Check before use: no doc states a setup time; an internal note says the "live in days" claim is not backed by any repo doc.) |
| Integrations | "Works beside your till and your card terminal, not instead of them." |
| Languages and markets | "Menus in Bosnian, English and Arabic, built for Bosnia and Herzegovina." |

---

## Where the facts came from (all read 2026-11-29)

`docs/master-product-audit.md` (baseline 2026-07-31), `docs/growth-and-merchandising.md`, `docs/demo-guide.md`, `README.md`, `src/App.tsx` (routes), `src/components/admin/nav/admin-nav.ts` (20 admin pages), `supabase/functions/` (cloudprnt, create-waiter, delete-waiter, manage-admins, migrate-images, monri-create-payment, monri-webhook, notify-staff, reservation-messages, translate-menu, waiter-login), `docs/reservations.md`, `docs/printing.md`, `docs/kitchen-and-printing.md`, `docs/monri-payments-architecture.md`, `docs/monri-go-live.md`, `docs/fiscalization-bih.md`, `docs/fiscalization-workflow.md`, `docs/whatsapp-messages.md`, the demo screenshots' index; an internal project note and the 2026-11-21 review of the pilot café's live data (neither published). Live checks on 2026-11-29: the pilot's `/tv` and `/reserve/` pages answered HTTP 200; `/reserve/` carried a `noindex` tag, which the reservations doc says means reservations were off when the page was last published, while the 2026-11-21 live review says they were on, so **the live reservation switch needs one look in the admin before the site claims it**.

## Not checked

- No screen of the production admin was opened today; "LIVE" for a feature rests on the code being on `main` and on the 2026-11-21 review, not on a fresh click-through.
- Whether the Android apps are installed anywhere, whether push alerts reach waiters' phones, and whether the pilot café's printer has worked since the review are not documented.
- No claim here has been tested against a real customer other than the pilot café.
