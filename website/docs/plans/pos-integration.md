# POS integration plan (Proposal, 2026-11-29)

Built from `docs/research/pos-landscape.md` (POSScout), `docs/research/pos-integration-routes.md` and `_legal-notes-pos-integration.md` (BridgeLab), and our internal fact check of BiH fiscalization and payments (2026-11-29, not published). Everything here is a **proposal** until Kerim decides. Legal lines are the team's reading of the texts, **not legal advice**.

## The problem in one paragraph
At the first pilot, a café in Sarajevo, guests order on their phone, our kitchen display and waiter app see it at once, and then a waiter re-keys it into the till, RSS, so the fiscal printer prints the legal receipt. Our app never sees what is rung only into the till, so every figure covers QR orders only, and we cannot offer pay-at-table with a receipt. RSS (RSS d.o.o. Mostar, 7 employees per [CompanyWall](https://www.companywall.ba/firma/rss-doo-mostar/MMEB8PrY); its till "N1 Touch") advertises its own QR menu, call-waiter, waiter-phone ordering and kitchen screen on [rss.ba](https://rss.ba/), so it overlaps with us, and no public integration interface for it was found as of 2026-11-29 (`docs/research/pos-landscape.md`, section 2).

## The rules we work inside (FBiH)
1. **We may not drive the fiscal printer ourselves today.** Under ZFS 81/09 the POS that commands the printer must be a certified application (Pravilnik Art 5(1)(b)-(c), 9(1); ZFS Art 55(1)(n)); new certifications are barred from 12.2.2026 until the new law applies (ZFT 9/26 Art 89(4)); the certified application holds exclusive access through its IOSA (Pravilnik Art 24(4)). Art 24(2) points the other way, so one **paid Porezna uprava opinion (100 KM)** should settle: "does a POS that calls the maker's certified driver need its own certificate?" Until then, POSScout's "fiscal-printer bridge" (drive Tring directly) is **off**.
2. **Never tap the till-to-printer line.** Intercepting a data transmission without authorisation: KZ FBiH Art 393(2), up to 3 years.
3. **Under the new law we never issue receipts.** Receipt-issuing software is an ESET and needs RPZ approval (5 years, 1M KM guarantee, ISO; ZFT Art 32-33); unapproved receipt systems risk 90-day closure (Art 77, 79). We feed an approved ESET; the venue may have to register us (Art 54, scope disputed). Order documents (narudžbenice), if used, must reach the ESET in real time (Art 5, 10(4), 63).
4. **Reading the venue's own data needs the owner's written consent**, never bypasses a password, and a lawyer looks first.

## The plan in four tracks

### Track 1: The pilot café now, with no till link (weeks 0-4)
| # | What | Why | Done when |
|---|---|---|---|
| 1.1 | **Kerim does the 10-minute photo checklist** (top of `pos-integration-routes.md`) | Every other step depends on the fiscal device, printers, RSS version and contract | Photos filed with the research (not in this repository) |
| 1.2 | **Ring-up view** in the waiter app: each app order shown in RSS's own button order and groups, one tap "rung up" | Cuts re-keying time and errors without touching RSS | Waiters use it for a full service; time per order measured before and after |
| 1.3 | **Item codes on app tickets**, if RSS accepts typed or scanned codes (checklist item 4) | Turns re-keying into one scan | A scan adds the right items in RSS |
| 1.4 | **Daily fiscal total** typed (or photographed) at close | Shows what share of the café's sales goes through the app; the number every pitch needs | Two weeks of totals; app share known |
| 1.5 | **RSS report import**: owner forwards RSS's per-item sales report (Excel/PDF/e-mail); we parse it daily | We see everything sold, not only QR orders, with no technical link | Our analytics show all sales for the café |
| 1.6 | **Paid Porezna uprava opinion** on the POS certificate question, and a lawyer read of 1.5 and track 2 | Decides whether our own till or a direct fiscal bridge is ever possible before the new law | Written answer |

### Track 2: Reading what the till prints (months 1-3, at the pilot café)
- **Kitchen and bar print capture:** a small box (or the venue PC) poses as the kitchen/bar printer, reads each ticket and passes it on unchanged (the Epson TrueOrder pattern). Gives every waiter order in real time on our kitchen display and in analytics. Limit: drinks that print nothing are invisible. Legal risk low (it is the venue's own printer output to the venue's own device), still checked by the lawyer.
- **Database read (only with written consent and a lawyer's yes):** read-only, never bypassing a password.
- Output: a small "connector" agent (Windows service or Raspberry Pi) that sends events to our cloud. Same agent later hosts adapters for tills that cooperate.

### Track 3: Partners (start now, in this order)
| Order | Who | Offer | Ask |
|---|---|---|---|
| 0 | **Till census of 15-20 Sarajevo venues** (Kerim or a helper: note till logo, receipt footer, printer brand) | n/a | Tells us which vendor matters most; nobody publishes venue counts, so this is the first real measure |
| 1 | **Monri / Remaris** (acquiring + till + fiscal, in 8 countries; Taplito and dotyourspot already integrate) | Card volume: QR orders paid through Monri; co-marketing; we bring venues | Partner API to post orders to a Remaris check and read payment; sandbox; online merchant account for the pilot café |
| 2 | **SADEO (Sarajevo), XSOFT (Mostar)** and other small certified till makers | We write the adapter; free listing; referral share (terms to set) | An order-import hook |
| 3 | **RSS, through the pilot café as its paying customer** | Our open spec; we write the adapter; RSS keeps the till, fiscal link and customer | A documented order-import interface. Do not depend on it |
| 4 | **Tring** (fiscal device maker; "Partnerska rješenja" page) | Listing as a partner app | Which certified tills it recommends for venues that want to switch |
| 5 | **Serbia: Teron, SKY POS** (public APIs, approved ESIR); **Croatia: Remaris, Teya, Palion** | Standard partner application | When we enter those markets |

**Switching the pilot café's till** (owner: "maybe, if it costs nothing"): only to an already-certified till that cooperates (Remaris first). Ask the vendor to waive set-up and the first months; we handle the move.

### Track 4: Build the connector layer once, use it everywhere
- **Open "POS API" spec** (Qerko / Doshii pattern), published in the docs part of the website: a till vendor builds one small client and every venue on that till can use us.
  - Connection: WebSocket for desktop tills behind NAT, webhooks for cloud tills.
  - Calls: `menu.sync` (till → us: items, prices, availability), `check.open` / `check.get` (per table), `order.post` (us → till: items onto a table's check), `order.status`, `payment.report` (us → till: paid amount, method, reference), `fiscal.confirmed` (till → us: receipt number). Idempotency keys on every write; "outcome unknown" is a state, never a silent retry.
- **Adapters per country**, behind one interface:
  - FBiH today: the till does the receipt (partner adapters, print capture).
  - FBiH under 9/26: an approved ESET provider's API.
  - Republika Srpska: OFS P5 (accredited ESIR + LPFR, accepts third-party orders by API).
  - Croatia: cloud fiscalization with the venue's own certificate (no software accreditation).
  - Serbia: FiskalAPI / Teron (approved ESIR as a service) and NBS IPS QR for payment.

## What we will not do
- Drive a fiscal printer, relay or sniff its line, or install anything on it.
- Mimic RSS's handheld protocol or write into RSS's database.
- Say on the website or in sales that our app issues FBiH fiscal receipts.

## Decisions and actions for Kerim
1. Do the pilot café checklist (track 1.1).
2. Approve asking Porezna uprava for the paid opinion and a Bosnian tax lawyer for the read (1.6). The question list is in `pos-integration-routes.md`, end of file.
3. Approve contacting Monri about the partnership and the pilot café's online merchant account.
4. Ask the pilot café's owner to (a) forward RSS's daily item report, (b) ask RSS in writing for an order-import interface, (c) give written consent for any read of RSS data.

## Measures of success
- Re-keying time per app order at the pilot café (before and after 1.2/1.3).
- Share of the café's sales the app sees (1.4, then 1.5).
- Number of tills we can work with in Sarajevo, from the census.
- First partner integration live (target: Monri/Remaris or a small certified till) within 3 months.
