# Working alongside a closed till: routes for a pilot café in Sarajevo (RSS)

tirumi. Author: BridgeLab (Claude Code, Ensemble team). Written 2026-11-29. Every web source was read on 2026-11-29 unless a different date is given.

> **Not legal advice.** Lines marked *inferred* are my own reading of the sources. Confirm them with a Bosnian tax lawyer, or get a paid binding opinion from Porezna uprava FBiH (100 KM, Pravilnik o mišljenjima, Sl. novine FBiH 32/24, per our internal fact check of BiH fiscalization and payments (2026-11-29, not published)), before anything touches the fiscal chain.
> **Proposal** marks my recommendations. Nothing here was tested on the café's hardware. No one was contacted and no live system was touched.

## Known about the pilot café (2026-11-29)

The first pilot venue is a café in Sarajevo whose till is RSS. What was known about its setup:

- RSS runs on a **Windows PC at the bar**.
- Waiters enter orders on **RSS handhelds or phones**, so RSS already has a LAN or cloud protocol between the handhelds and the PC.
- Unknown: fiscal printer model, how the kitchen and bar printers connect, the RSS fee and contract.
- Would the owner switch tills? "Maybe, if it costs nothing."

## On-site checklist for Kerim (about 10 minutes)

Take a photo of each item. Photos are enough; no one has to type anything.

1. **Fiscal device** (the sealed printer that prints the legal receipt): photograph the front, and the **label on the back or underneath** (maker, model, serial number, IBFU number). Note the brand: Tring, HCP, Tremol or other. *Unlocks: routes 2, 5 and 6.*
2. **How the fiscal device is connected to the bar PC:** photograph the cable at both ends. USB, serial (9-pin), or a network cable to the router? If a network cable, note the IP address on the device's info printout (Tring: hold the feed button while powering on, or ask the servicer). *Unlocks: route 2 (how RSS reaches it).*
3. **Bar PC, three screens** (Windows):
   - Start → type "Services" → open it → photograph the list sorted by name. We look for SQL Server, Firebird, MySQL or MariaDB, and anything with "RSS", "N1", "NumberONE" or "Tring" in the name.
   - Settings → Apps → photograph the installed programs (RSS, Tring.Fiscal.Server, TringFiscal, any print driver).
   - Settings → System → About → Windows version. *Unlocks: routes 1, 2 and 3b.*
4. **The RSS screen:**
   - Help → About (or the title bar): the **version number**.
   - Photograph the main hospitality screen with the item buttons, and one open table. *Unlocks: route 7.1 (we copy the button order).*
   - Try once: on an open table, can you **type or scan a code** to add an item (a barcode scanner or a numeric item code)? Yes or no. *Unlocks: route 7.2.*
   - Is there any **export, e-mail or report** menu? Can it save a per-item sales report as Excel, CSV or PDF? Does the pilot café use **RSS Gold** (the analytics app)? *Unlocks: route 3a.*
5. **Handhelds:** do the phones use an **RSS app** (name?) over the venue Wi-Fi, or open a web page? Photograph the app's login screen. *Unlocks: route 4 and our understanding of the LAN protocol.*
6. **Kitchen and bar printers:**
   - Does the **bar** print tickets at all, or only the kitchen? Is there an RSS **kitchen screen** (KDS)?
   - Photograph each printer's **label** (maker and model) and its cable: USB, or network cable. Print a self-test (hold FEED while powering on) and photograph it; a network printer's test page shows its IP address.
   - Photograph 3 or 4 real **RSS kitchen or bar tickets**, including one with a void or a reprint. *Unlocks: route 1.*
7. **Router:** photograph the router and any network switch (make and model; is the bar PC on a cable or on Wi-Fi?). *Unlocks: route 1 (a LAN printer proxy needs a free port).*
8. **Contract:** ask the owner for the RSS invoice or contract: monthly fee, the term, who the servicer is (name and phone), and any clause on the database or on other software. Also the **fiscal servicer's** name and phone. *Unlocks: routes 3, 4 and 6.*
9. **Ask the owner three questions:** (a) how many app orders a day, and how long does re-keying take? (b) Does the owner (or accountant) read RSS reports, and which? (c) If a new till cost nothing and removed the re-keying, would they switch, and by when? *Unlocks: the decision tree.*

The full question list with reasons is at the end of this file (Q1–Q13).

## The problem in one paragraph

Guests order on their phones. The order reaches our kitchen display and waiter app. A waiter then types it into RSS again, because RSS drives the certified fiscal printer that prints the legal receipt. RSS publishes no integration interface (none found as of 2026-11-29). So we pay twice: staff time on every app order, and blindness, because we never see what is rung up only in RSS (walk-ins, bar sales, voids). Three things would fix it: **(a) read** what RSS sells, **(b) write** our orders into the till or fiscal printer, or **(c) replace** RSS.

## What RSS is (checked)

- The vendor is RSS, "Really Simple Solution" ([rss.ba](https://rss.ba/), rendered in the team browser). Its hospitality product is **"N1 Touch"** (NumberONE): "TOUCH POS NAMIJENJEN UGOSTITELJIMA … prilagođen svim fiskalnim kasama" (a touch POS for hospitality … adapted to all fiscal tills). It also sells: **"NARUDŽBA PREKO MOBITELA"** (waiters take orders on their phones), **"POZOVI KONOBARA & DIGITALNI MENI … QR KODA"** (call-the-waiter and a QR digital menu), **"KUHINJSKI MONITOR (KDS)"**, "ROBNO I MATERIJALNO POSLOVANJE" (stock and materials accounting), **"RSS GOLD - ANALITIKA"** (daily, weekly, monthly and yearly turnover shown as charts) and "NAJAM PROGRAMERA" (developers for hire).
- **What follows from that** (*inferred*): RSS already sells a QR menu and waiter calling, so we compete with part of its product. It has its own waiter phone protocol and its own KDS, so the pilot café may not print kitchen tickets at all. RSS Gold probably syncs sales somewhere the owner can read them.
- **No API, SDK, integration page, database engine or EULA** is published on rss.ba. The company looks small: ZoomInfo lists 1–10 employees and the city is unclear ([zoominfo](https://www.zoominfo.com/c/really-simple-solutions/462983880), weak source).
- **The fiscal side is a standard, open ecosystem.** In FBiH, POS software talks to the certified fiscal printer through the maker's driver. Tring, the largest-listed maker, publishes its driver and server for anyone to download: Tring.Fiskal.Server v3.5.169 (6.11.2025) for the CryptoFU models AL–AP, v3.4.522 for FP1, T200, T260, FP1 Plus and T202, a Linux library, a C# sample and an integration manual ([kase.ba/downloads](https://kase.ba/downloads)). Tring also lists third-party POS partners ([kase.ba/PartnerskaRjesenja](https://kase.ba/PartnerskaRjesenja): POS PLUS, OnTouch POS, myStore POS, POS Caffe and others).
- **Independent POS products drive FBiH fiscal printers today:**
  - [F18 by bring.out](https://github.com/knowhow/F18_knowhow), open source, has drivers for TRING, HCP, TREMOL, FPRINT and FLINK.
  - [Caupo](https://github.com/DejanRados/Caupo), an open-source restaurant POS, uses Tring's .NET driver: `Inicijalizacija(ip, port, printerIndex, password)`, `StampatiFiskalniRacun`, `StampatiDuplikatFiskalnogRacuna`, `StampatiReklamiraniRacun`.
  - An Odoo add-on, `tring_fiscal` by inovado.ba, gives "Real-time fiscal receipts in Point of Sale" over the Tring.Fiscal.Server HTTP API ([apps.odoo.com](https://apps.odoo.com/apps/modules/18.0/tring_fiscal)).
  - Oracle's retail POS has a "Tring fiscal print service" ([docs.oracle.com](https://docs.oracle.com/cd/E67482_01/oscar/pdf/45/OnlineHelp_45/DvTringSvr.html)).
  - So writing to a Tring printer is ordinary engineering. The open question is only the law (route 5).

## Ranking at a glance

| # | Route | Gives | Effort / cost | Reliability | Legal risk | Verdict |
|---|---|---|---|---|---|---|
| 7 | **Manual bridges** (ring-up view, scannable till ticket, daily-total entry) | Faster re-keying; daily reconciliation | Days; 0–150 KM for a scanner | High | **Very low** | **Do now** |
| 1 | **Kitchen/bar print-stream capture** | Read (kitchen and bar items only) | 1–3 weeks; Pi or mini-PC ≈ 150–300 KM | Medium: breaks when the ticket format changes | Low | **Pilot if the pilot café prints tickets from RSS** |
| 3a | **RSS reports and exports** (Excel/PDF/e-mail, RSS Gold) | Read (daily, per item) | Days | High, but daily | Very low (owner's own data) | **Do now, if RSS can export** |
| 6 | **Switch to a till with an integration** (Remaris/Monri, Elsoft, Odoo + Tring) | Read + write | Weeks; vendor fees; retraining | High | Low | **Best long-term fix if the pilot café will switch** |
| 3b | **Read RSS's local database** (owner's written consent) | Read (everything) | 1–3 weeks once the engine is known | Medium: breaks on RSS updates | Medium: contract, database-maker right, and KZ FBiH Art 393(2) if any password or protection is bypassed | Fallback if exports fail; read-only, owner's own access only, never write, lawyer first |
| 2 | **Fiscal side** (read device reports or journal; tap the RSS→fiscal link) | Read (every fiscal sale) | 2–4 weeks | Medium | **High** for any relay or tap: KZ FBiH Art 393(2) (interception of transmission), the IOSA exclusive-access rule, and servicing reserved to the authorised servicer | Only official read-only reports, done by or with the authorised servicer; no relay, no tap |
| 4 | **Writing into RSS** (waiter-app protocol, UI automation, keyboard emulation) | Write | 2–6 weeks; fragile | Low–medium | Protocol mimicry: medium–high (ZASP Art 106 conditions, KZ Art 393(2) and 393(5)). Keyboard or scanner: very low | Keyboard/scanner input only (see 7); no protocol hacking |
| 5 | **Our own till on a certified fiscal printer** | Replace | 3–6 months for café grade | High once built | **High today**: a POS that drives a fiscal printer must be a certified application, and new ZFS certifications have been barred since 12.2.2026 (see law). **High after ZFT** if it issues receipts | **Closed for now.** Revisit only as a front-end to an approved ESET under ZFT, or via an already-certified POS (Route 6) |

The detail for each route follows, ordered by route number.

---

## Route 1: Kitchen and bar print-stream capture

**Idea.** RSS sends kitchen and bar tickets to a thermal printer, usually raw ESC/POS on TCP port 9100 or over USB. A small box poses as the printer, or sits in front of it. It keeps a copy of each ticket, parses it, and passes the bytes on unchanged, so the paper still prints.

**How, by connection type** (*inferred* engineering, standard techniques):
- **LAN printer (best case).** Give the real printer a new IP address. Give the box the old one. The box listens on 9100, forwards every byte to the printer and keeps a copy. RSS is not changed, or only its printer IP setting changes (a user setting). Status queries (DLE EOT) have to be passed through both ways so RSS still sees "paper out".
- **USB printer.** Either RSS prints through the Windows spooler, and a tee port monitor (e.g. RedMon-style redirection, or a second printer in a pool) copies the job. Or a Raspberry Pi in USB gadget mode plays the printer (the Linux `g_printer` gadget) and forwards to the real printer on its USB host port. Both work, and both are more fragile than LAN.
- **RSS KDS instead of printers.** Then there is no print stream to capture. Ask first (question Q4).

**Who does this commercially.** **Epson TrueOrder KDS** does exactly this: it "will respond the same as an Epson printer to the POS", needs "no modification or development work … on the POS", and needs a per-POS **parser**. Epson builds a parser free in 1–2 weeks from byte-exact sample jobs and says customers used it with "over 55 different POS vendors". Its limits: text jobs only (no raster), a cut command at the end of each job, and some POS "may not have the ability to send void orders or append to an existing order" ([Epson TrueOrder parsers guide r3.36](https://files.support.epson.com/pdf/pos/kds/111-56-urm-009_r3.36_trueorder_kds_parsers_guide.pdf), [API spec r3.40](https://files.support.epson.com/pdf/pos/kds/111-56-urm-010_r3.40_trueorder_kds_api_specification.pdf), [epson.com/kds](https://epson.com/kds)). Others: KMEE KDS (Brazil) takes orders on port 9100 ([kmee.com.br](https://kmee.com.br/en/products/kds/)); TabKDS for Windows "mimics" kitchen printers ([Microsoft Store](https://apps.microsoft.com/detail/9nfxpjpw08f0)). Open-source pieces exist: escpos-netprinter takes jobs on 9100 and shows them as HTML ([github](https://gh.hhj520.top/gilbertfl/escpos-netprinter)); python-escpos is an ESC/POS library. I found **no** off-the-shelf "transparent tee + parser" box. We would build it, which is about a week for a working prototype (*inferred*).

**What it yields.**
- Kitchen and bar lines with time, table and waiter, as far as RSS prints them.
- Usually no prices and no payment. Voids and moves only if RSS prints them.
- **The big gap at a café:** drinks the barman rings and makes himself often print **no ticket at all**. Print capture may see only food. So it fixes the kitchen's view, not the sales total.

**Reliability.** The parser is tied to RSS's ticket layout, and an RSS update can change it. Codepage and diacritics have to be handled. If the box fails, tickets stop printing, unless it fails open (a watchdog that gives the IP back to the printer). Keep a manual bypass: a cable straight to the printer.

**Cost** (*inferred*, Oct–Nov 2026 market):
- Hardware: a Raspberry Pi 5 with case, PSU and SD card ≈ 150–200 KM, or a fanless mini-PC ≈ 250–400 KM. A USB printer adds a USB-OTG-capable Pi.
- Build: 1–3 weeks including the parser for RSS's format.
- Epson TrueOrder hardware is sold in the US. I found no BiH price.

**Legal.** Low risk (*inferred*). Kitchen and bar tickets are not fiscal documents. The printer and LAN belong to the pilot café, and we act with the owner's written consent. Reading the program's *output* is not copying the program. We do not modify RSS. Changing a printer IP in RSS settings is ordinary use. Check RSS's licence for any ban on "connecting third-party devices" (question Q9). Waiter names on tickets are personal data, so we need a processing agreement with the pilot café under Zakon o zaštiti ličnih podataka, Sl. glasnik BiH 12/25 (per the fact-check).

**Ask to know if it works:** Q3, Q4, Q5 (printer models and connections; does RSS print bar tickets; a few sample tickets photographed).

---

## Route 2: The fiscal side (device reports, journal, POS-to-printer stream)

**Three variants, from safest to riskiest:**
1. **Official read-only reports through the maker's tools.** Fiscal printers keep an article database and fiscal memory (ZFS Art 32 item database; Art 44 daily report book, per the fact-check). Tring's driver issues the **X report (presjek stanja)**, the **Z report (zaključenje dana)** and the **periodic report**. The Elsoft manual lists exactly these as "direktne komande ka fiskalnom uređaju" (direct commands to the fiscal device) ([elsoft.ba/restpomoc.html](https://www.elsoft.ba/restpomoc.html)). They give totals by VAT rate and payment type. Whether a per-article (PLU) report exists on the pilot café's model is not documented publicly (question Q6).
   - **Never issue a Z report from our side.** It closes the fiscal day.
   - A second client talking to Tring.Fiscal.Server while RSS prints may collide with RSS.
2. **Copy the RSS → Tring.Fiscal.Server request.** RSS sends each receipt to the fiscal server: over TCP/HTTP in current versions (Caupo and Odoo connect by IP and port), or as XML files in a folder in older setups (F18: `c:\tring\xml\odgovori`, [F18 fiscal_tring.prg](https://github.com/knowhow/F18_knowhow/blob/HEAD/common_legacy/fiscal_tring.prg)). A relay or file watcher on the PC could copy every receipt: items, prices, payment, receipt number. Technically it is the **best read source**: complete and fiscal-grade.
3. **Hardware tap** on the serial, USB or LAN line between the PC and the sealed printer. **Do not.** It is physically at the fiscal device, invites a tampering accusation and gains nothing over variant 2.

**Legal.** See "Law on the fiscal chain" below (LexBridge findings). The short version (*inferred*):
- Variant 1 with the servicer's agreement is defensible. Reading the e-journal and fiscal memory through the device port is designed into the rulebook (Pravilnik Art 11(3), 19(3)).
- Variant 2: **no, unless the authorised servicer installs it and a lawyer approves.** The rulebook gives the certified application **exclusive access** to the device through its IOSA identifier (Pravilnik Art 24(4)). Changing or reinstalling the application is servicing reserved to the authorised servicer (ZFS Art 46(5)). And intercepting a data transmission without authorisation is a crime (KZ FBiH Art 393(2), up to 3 years). The owner's consent may not count as authorisation for a vendor's data stream.
- Variant 3: no.
- The Tring manual itself documents four ways for partner software to talk to the server: the .NET DLL, COM, XML over HTTP POST, and XML files in a watched folder. The test page is `http://localhost:8085/test` ([Tring integration manual](https://kase.ba/Download/7-uputstvo-za-integraciju.pdf), undated). Those interfaces are meant for the **certified** application, not for a second listener.

**Ask:** Q6, Q7, Q8 (fiscal device make and model; how RSS connects to it: TFS over LAN, file exchange, or a direct driver; who the authorised servicer is).

---

## Route 3: RSS's own data (reports, exports, database)

**3a. Reports, exports, e-mail, RSS Gold.** RSS advertises "FISKALNI RAČUNI I IZVJEŠTAJI" and RSS Gold analytics ([rss.ba](https://rss.ba/)). If the owner can export a per-item sales report (Excel, CSV or PDF) or receives one by e-mail, the owner can forward it to a tirumi address, and we parse it daily. That gives a full daily picture (app share of sales, items, hours) with no integration at all. The owner logging into RSS Gold and reading their own figures is plainly lawful. **Automated** scraping of RSS Gold with the owner's login is a contract question (RSS terms, not seen), so prefer exports.

**3b. The local database.** POS products of RSS's type usually keep a database on the venue's PC (common engines: MS SQL Server Express, Firebird, MySQL or MariaDB, SQLite). The engine is **unknown**. The owner can see it, without touching anything, in Windows "Services" or installed programs (question Q2). With the owner's written consent, a read-only agent could:
- open a read-only connection, or better, read a nightly backup copy;
- map the tables by observing data (no decompiling: we look at the data, not the program);
- push sales to our app.

**Never write to RSS's database.** It can corrupt RSS, its links to the fiscal printer, or its stock figures.

**The venue's right to its own data.** The pilot café owns its sales records. It must keep business records under accounting and tax law, and ZFS requires daily fiscal reports to be kept (Art 44). *Inferred:* reading the venue's own data with the owner's consent is defensible. The risks are contractual (an RSS licence clause against "accessing the database" or "reverse engineering"), copyright (the schema, or RSS's database as a protected database) and support (RSS may refuse support). LexBridge's findings on the BiH copyright law and decompilation are under "Law on copyright and data" below.

**Ask:** Q1, Q2, Q9, Q10 (RSS version; DB engine; licence or contract copy; which reports export).

---

## Route 4: Writing into RSS

| Way | Technically | Honest risk |
|---|---|---|
| **Mimic RSS's waiter-phone protocol** on the LAN ("narudžba preko mobitela") | Feasible: capture the traffic from RSS's own app and replay the order calls | It needs a user login. RSS can change the protocol in any update. It is the move most likely to read as "hacking" to RSS and to a court. If the copyright exception applies at all, it covers only interoperability under strict conditions (see the law section). A mistake creates wrong open bills that become wrong fiscal receipts. **Not recommended.** |
| **UI automation** (Windows UI Automation or AutoHotkey clicking RSS's touch screen) | Feasible on a Windows PC, but brittle: it breaks on layout changes, it fights with the waiter for the screen, and screen coordinates change with the menu | No copyright issue (it is like a user). Operationally risky. **Pilot only, with a person confirming before payment.** |
| **Keyboard input**: a barcode scanner, or a small USB device that types article codes | Many POS accept article codes or barcodes typed or scanned. N1 POS mentions barcodes ("težinski bar-kodovi", weighed-item barcodes) for retail. Whether N1 Touch accepts code entry on the hospitality screen is **unknown** (Q11) | Very low. It is the same as a person typing. The waiter still sees the bill in RSS and takes payment, and RSS plus the certified device still issue the receipt. **Best write route if RSS accepts codes.** See route 7. |
| **Import files** | Nothing public (no integration interface found as of 2026-11-29) | n/a |

---

## Route 5: Our own till driving a certified fiscal printer

**Technically.** Proven by others (see "What RSS is"). We already have tables, orders, waiter app, kitchen display and printing. A **fiscal bridge** on the venue PC calls Tring.Fiscal.Server or the HCP driver, and the receipt number comes back through `set_order_fiscalization(...)`. That path is already designed in the app's `docs/fiscalization-bih.md` and `docs/fiscalization-workflow.md`.

**Minimum features to replace RSS at a café like the pilot** (*inferred* from RSS's and Elsoft's feature lists and ZFS Art 32–44 per the fact-check):

| Must have | Notes |
|---|---|
| Article list synced to the fiscal device (PLU, VAT group, price) | ZFS Art 32. Price changes have to reach the device |
| Tables, open bills, move or split bill, merge tables | We have most of this |
| Waiter login (PIN), per-waiter shift | |
| Payments: cash, card (external terminal), mixed, virman (company invoice with JIB) | |
| Discounts and staff meals per item or bill | Must appear on the fiscal receipt |
| **Storno / void** (ZFS Art 34) and **refund receipt** (reklamirani račun, Art 37) | |
| Duplicate receipt | |
| **X report and Z report**, cash deposit and withdrawal, shift close with cash count | |
| Works **offline** when the internet drops (local server next to the printer) | A cloud-only till stops selling |
| Handwritten-receipt procedure when the device fails (ZFS Art 35) | Process, not code |
| Kitchen and bar routing (we have it) | |
| Export for the accountant (daily sales, VAT, payment types) | |
| **Likely hidden must-have:** stock and recipes (normativi), if the pilot café uses RSS "robno-materijalno" | Ask (Q12). This is the item that turns weeks into months |

**Build time** (*inferred*, one to two developers): café-grade till without stock ≈ **3–4 months**, including a fiscal-printer test with the servicer; with stock and recipes **+2–3 months**. Shortcut: Odoo POS with the existing `tring_fiscal` add-on (inovado.ba) is a working FBiH till today. We could run it as the pilot café's till and connect our ordering to Odoo's API in weeks instead of months. The cost is Odoo hosting and licences plus the add-on (prices not checked).

**The legal crux (now answered, see the law section).** Under today's law the Pravilnik requires a **certified** application for the POS-to-printer link, and ZFT Art 89(4) has barred new ZFS certifications since 12.2.2026. So *today* we cannot lawfully put our own till on the pilot café's fiscal printer unless the authorised servicer or a lawyer confirms that a POS calling Tring's certified driver needs no certificate of its own. The text points both ways (Pravilnik Art 24(1)(b)–(c)), and that is the one question worth a paid PU opinion. Odoo + `tring_fiscal` carries the same question: whether that add-on holds a certificate is unknown. *Earlier framing, kept for context:* The answer is in "Law on the fiscal chain" below. In short: *today*, does POS software that drives a certified device need its own certification? And *after ZFT applies*, our till is an ESET if it issues receipts, so it needs RPZ approval (Art 32–33: 5 years' registered seat, ISO 9001/27001/37001, 10 service contracts, a 1,000,000 KM guarantee, per the fact-check). A start-up cannot meet that. Under ZFT a tirumi till can only be a **front-end** feeding an approved ESET (an "information system that communicates with the ESET", registered by the venue under Art 54). It can never be the receipt issuer.

---

## Route 6: Switch the pilot café to a till that integrates

| Till | Integration path | Evidence | Notes |
|---|---|---|---|
| **Remaris (Monri/Payten)** | Partner integration, no public API | dotyourspot "Sync online and in-house orders" ([dotyourspot.com](https://www.dotyourspot.com/en/integrations/remaris)); Taplito integrates (market note); Remaris has a Wolt integration on the till ([docs.monri.com, 2026-11-20](https://docs.monri.com/docs/wolt-korisni%C4%8Dke-upute-za-rad-na-blagajni.md)); its e-invoicing provider uses an API token ([eposlovanje.hr PDF, ~2026-03](https://eposlovanje.hr/wp-content/uploads/2026/03/REMARIS_ePoslovanje-provider-setup.pdf)) | One partnership covers 8 countries plus acquiring. Needs a Monri talk (Kerim's approval, already an open item). Quote-only pricing |
| **Elsoft RestoranPOS** (BiH) | Built-in LAN "API za mobilnu aplikaciju" for its own Android waiter app, at e.g. `http://192.168.1.50:5000`; drives a Tring printer; X, Z and periodic reports | [elsoft.ba/restpomoc.html](https://www.elsoft.ba/restpomoc.html) | The API is not documented for third parties. Small vendor, so ask whether they would open it |
| **Odoo POS + `tring_fiscal`** | Full open API (we control it) | [apps.odoo.com](https://apps.odoo.com/apps/modules/18.0/tring_fiscal) | Becomes "our own till" without writing the fiscal part. The add-on vendor carries the fiscal integration |
| **Tring partner POS** (POS PLUS, OnTouch, myStore POS, POS Caffe…) | Unknown, ask each | [kase.ba/PartnerskaRjesenja](https://kase.ba/PartnerskaRjesenja) | Local vendors who might take a partnership |
| **SKY POS** | "Sky API" REST in Serbia (market note) | sky-pos.ba blocks scripts and the browser (fact-check) | BiH status unverified |
| **RS venues: OFS P5** | Documented REST API, accredited ESIR + LPFR | [api.ofs.ba](https://api.ofs.ba/) (updated 18.10.2025) | Only for Republika Srpska, not the pilot café |

**Cost to the pilot café:** new till licence or rent, possibly a compatible fiscal printer (existing Tring devices work with many tills), retraining, and leaving RSS (contract term unknown, Q9). **Legal risk: low.** It is a normal vendor switch, and the new vendor carries the fiscal integration.

---

## Route 7: Manual bridges that cut re-keying with no integration

1. **"Ring-up" view in our waiter app.** Every app order shown in **RSS's button order**: same categories, same names, same sequence as the N1 Touch screen, with an "Upisano u kasu" (rung in) tick and the fiscal receipt number field we already have. It cuts hunting for items. It needs one sitting to copy the pilot café's RSS menu layout.
2. **Scannable till ticket** (*Proposal*, needs Q11). If RSS accepts article codes, our bar printer (or the waiter's phone screen) shows one **barcode per line** carrying RSS's article code. The waiter scans each line into the open RSS bill: about 2 seconds a line, no typing errors. A USB keyboard-wedge scanner costs roughly 50–150 KM (*inferred*). This is legally clean: RSS and the certified device still issue the receipt, and a person confirms it.
3. **Daily figure entry.** At close, the manager types (or photographs) the fiscal **daily report totals** (cash, card, gross) into Admin → Daily Report. We show the app's share of sales and flag gaps. This is already an open item for Kerim: two weeks of daily totals to measure the app's share.
4. **Owner-forwarded RSS export** (route 3a), parsed automatically.

**Legal risk: very low** throughout. This is the documented compliant flow in `fiscalization-bih.md`: the certified device stays the only receipt issuer.

---

## Law on the fiscal chain (routes 2 and 5)

Source: LexBridge's notes, `docs/research/_legal-notes-pos-integration.md`, which have full quotes and links. All texts were read 2026-11-29. *Not legal advice; the readings are inferred.*

**Today (ZFS 81/09 and Pravilnik o fiskalnim sistemima 2020, applying from 1.1.2021):**
- **The POS is part of the fiscal system.**
  - ZFS Art 2: the "softverska aplikacija" (software application) runs on the host computer and gives commands to the fiscal device.
  - Pravilnik Art 5(1)(b)–(c) and 9(1): the printer takes commands "kroz certificiranu softversku aplikaciju kao sastavnog dijela fiskalnog sistema" (through a certified application, as part of the fiscal system). See [zppks.ba copy](https://zppks.ba/wp-content/uploads/2025/12/Pravilnik-o-fiskalnim-sistemima.pdf).
  - ZFS Art 55(1)(n): the servicer must report a venue that uses an application "bez uvjerenja" (without a certificate). See [ZFS](https://fuzip.gov.ba/wp-content/uploads/2022/09/Zakon_o_fiskalnim_sistemima_sl_novine_fbih_broj_81_2009-9.pdf).
- **Third-party software is not banned by name.**
  - Pravilnik Art 24(2): "Komunikacija softverske aplikacije sa fiskalnim uređajem nije ograničena" (communication is not restricted) as long as the device works lawfully.
  - Art 24(1): an application can be a full sales package, a communication module, or a **driver module**. So a POS that calls Tring's certified driver *might* need no certificate of its own. That is not stated anywhere. **This is the question to put to Porezna uprava FBiH.**
- **No new certificates now.** ZFT Art 89(4) bans certifying new fiscal systems under ZFS Chapter IV from entry into force (12.2.2026) until ZFT applies.
- **Exclusive access and servicing.** The certified application holds an IOSA identifier "za osiguravanje ekskluzivnog pristupa" (for exclusive access to the device). Only authorised servicers may change it (Pravilnik Art 24(4); Tring manual §5). Servicing, including "reinstalacija softverske aplikacije" (reinstalling the application), is reserved to the authorised servicer (ZFS Art 46(5), Pravilnik Art 26).
- **Seals and data.**
  - The e-journal is behind the service seal (Pravilnik Art 11(2)(a)).
  - The e-journal and fiscal memory may be read **through the device port by command** (Art 11(3), 19(3)).
  - Fiscal-memory downloads happen only at an authorised service with a PU official (ZFS Art 30(2)).
- **Clearly forbidden:**
  - Selling without the fiscal device, or giving an app "receipt" instead of the printed fiscal one (ZFS Art 4(1), 33(1)).
  - Memory-erasing resets (Art 48(4)–(5)).
  - Touching a defective device (Art 46(9)).
  - Breaking seals.
- **Penalties (ZFS Chapter X, which stays in force 4 years after ZFT applies, ZFT Art 89(3)):**
  - Venue (Art 52(1)): 2,500–20,000 KM for the company, 1,000–3,000 KM for the responsible person. 6–12 months' closure for some repeats within 2 years (Art 52(4)).
  - Unauthorised person placing a fiscal product on the market (Art 54): 5,000–30,000 KM and a 2-year ban.
- **Criminal law:**
  - KZ FBiH Art 393(2): accessing data or programs "unatoč zaštitnim mjerama" (despite protective measures), **or intercepting their transmission**, without authorisation. Up to 3 years.
  - Art 393(5): making or possessing tools for this.
  - Art 397: breaking into a system or network.
  - Source: [unofficial consolidated text, status 23.11.2026](https://advokat-prnjavorac.com:8443/zakoni/Krivicni_zakon_FBiH.pdf).
  - *Inferred:* this is what makes a tap or relay on the RSS→fiscal line dangerous even with the owner's consent.

**Under ZFT 9/26 (application ≤ Aug 2027; hospitality within 2 years after that):**
- Software or hardware that issues receipts must be registered or approved (Art 77). Otherwise: a 90-day closure (Art 79), and 8,000–30,000 KM for using devices contrary to Art 87 (Art 83(1)(r)).
- **RPZ** (the producer register, Art 32–33) applies to anyone placing an ESET on the market. Our app never issues receipts.
- **Old devices** stay usable up to about 4 years after application, if they meet the Pravilnik and were in use before (Art 87(2)).
- **Art 54 registration** applies only to the Art 29 categories: self-service devices, accounting systems, and systems a bylaw will define. Whether an ordering app falls in that class depends on a bylaw not yet published (LexBridge found none by 2026-11-29). This **corrects** the fact-check note, which implied every system that talks to an ESET must be registered.
- **Narudžbenice** (order documents), if the venue uses them, must be fiscalised by the time guests state their order (Art 5(3), 10(4)). Not doing so: a 90-day closure (Art 80).

## Law on copyright and data (routes 3 and 4)

Source: LexBridge's notes (same file). *Not legal advice; the readings are inferred.*

- **Decompilation for interoperability is lawful under conditions.** Zakon o autorskom i srodnim pravima BiH, Sl. glasnik BiH 63/10 ([WIPO LEX](https://www.wipo.int/wipolex/en/text/477430)), Art 106(1) allows it if:
  - (a) it is done by the licensee, or by someone **authorised on the licensee's behalf** (so the pilot café's written authority to us is needed);
  - (b) the information was **not already readily available**;
  - (c) it is limited to the parts needed.
  - Art 106(2): the information may not be used to build a substantially similar program.
  - Art 106(4): contrary contract terms "su ništave" (are void).
  - Art 105(3), (6): observing and testing how the program works is always allowed, and contrary terms are void.
  - *Inferred:* condition (b) fails if RSS offers exports or reports that already give the data. So **ask for exports first** (route 3a); that also strengthens any later route 3b.
- **Database-maker right (Art 141–146).** It protects against extracting a substantial part of a database made with substantial investment. The user exceptions (Art 51, 144) are written for **published** databases, and RSS's local database probably is not one. *Inferred:* extracting only the pilot café's own sales rows is unlikely to be "substantial", but this is not settled. The contract and general law decide.
- **Criminal law.** KZ FBiH Art 393(2) and 397 hit access "despite protective measures". *Inferred:* reading a database with credentials the owner legitimately holds, or reading the owner's own backup or export, is far safer than cracking a password or bypassing any protection. Never bypass.
- **The venue must keep its records.** The accounting law (Zakon o računovodstvu i reviziji u FBiH, 2021, [adopted text](https://parlamentfbih.gov.ba/v2/userfiles/file/Usvojeni%20materijali_2021/Zakon%20o%20racunovodstvu%20i%20reviziji%20_bos.pdf)) says:
  - accounting software must prevent deletion of posted events (Art 8(5));
  - the application software must be kept so the data stays "dostupni kontroli" (available for inspection) (Art 48(3));
  - books are kept 10 years, subsidiary ledgers 5 years (Art 49).
  - This supports the pilot café's claim to its own data. It gives **no right to third-party access**.
- **EULA:** RSS's terms are not public (Q9). A "no reverse engineering" clause cannot override Art 105–106, but other contract duties remain (Art 108).
- **Personal data:** waiter names in tickets and in the database make us the pilot café's processor. We need a processor contract (Zakon o zaštiti ličnih podataka, Sl. glasnik BiH 12/25, Art 30).

---

## Decision tree for the pilot café (Proposal)

```
Will the pilot café switch tills in the next 3–6 months?
   (Kerim: "maybe, if it costs nothing". So Route 6 must be offered at no cost to the venue:
    a vendor that wants the tirumi channel may waive the till fee. Ask Monri and the Tring-partner POS vendors.)
├─ YES → Route 6: pick a till with a partner path (Remaris via Monri, a Tring-partner POS,
│        or Odoo + tring_fiscal). Integrate there. Done.
└─ NO (stays on RSS)
   ├─ Always, now: Route 7.1 ring-up view + 7.3 daily totals.
   ├─ Does RSS accept article codes / barcodes on the touch screen?  (Q11)
   │   ├─ YES → Route 7.2 scannable ticket = near-zero re-keying, legally clean.
   │   └─ NO  → stay on 7.1; consider UI automation only as a supervised pilot.
   ├─ Can the owner export or e-mail a per-item report from RSS / RSS Gold?  (Q10)
   │   ├─ YES → Route 3a daily read. Full picture, next morning.
   │   └─ NO  → Is the DB engine readable and does the RSS contract allow it?  (Q2, Q9)
   │            ├─ YES → Route 3b read-only DB reader with written owner consent.
   │            └─ NO  → Route 1 if RSS prints kitchen/bar tickets on LAN/USB (Q4, Q5).
   └─ Want live, complete sales?  → Not via the fiscal line (KZ Art 393(2), IOSA exclusivity). Only official
      read-only device reports through the servicer, or switch tills (Route 6).

Replace RSS with our own till?
   → Today: effectively closed. A POS that drives the printer must be a certified application, and new
     ZFS certifications have been barred since 12.2.2026. Only if a PU opinion says a POS calling the
     maker's certified driver needs no certificate of its own;
     use a certified printer via the maker's driver, or start from Odoo + tring_fiscal.
   → Once ZFT applies to hospitality (≤ Aug 2027 + up to 2 years): never as receipt issuer;
     only as a front-end feeding an approved ESET (Art 54 registration only if the bylaw puts
     our kind of system in the Art 29 class; that bylaw is not out).
```

## Recommended sequence (Proposal)

**Now (December 2026):**
1. Ask the pilot café questions Q1–Q12 (one visit, about 30 minutes, photos of the PC, printers, fiscal device label and RSS menu screen).
2. Build route 7.1 (ring-up view in RSS order) and 7.3 (daily total entry). Both are small changes in our app.
3. If RSS takes codes: route 7.2 scannable ticket. If RSS exports: route 3a parser.
4. Ask a Bosnian tax lawyer the fiscal-chain questions in the law section, together with the fact-check questions a–f. One paid opinion request to Porezna uprava FBiH covers the core one: "Does POS software that drives a certified fiscal printer through the maker's driver need its own certification?"

**In 3 months (March 2027):**
5. If the owner still re-keys a lot and RSS offers no codes or exports: pilot route 1 (print capture) on the kitchen printer, or route 3b (read-only DB) with written consent and a lawyer's OK on the RSS contract.
6. Open the Monri/Remaris partnership talk (already waiting for Kerim's approval) and one Tring-partner POS. Offer the pilot café a switch, with tirumi integration as the reason.
7. Only if the PU opinion says a POS calling the maker's certified driver needs no certificate of its own (the current reading says it does): prototype our fiscal bridge on a **test** Tring device or emulator (Tring ships an emulator library, [kase.ba/downloads](https://kase.ba/downloads)) with the authorised servicer. Not at the pilot café until the servicer signs off.

**When ZFT applies (application ≤ Aug 2027; hospitality must comply within 2 years under the schedule bylaw; old devices usable to about 2030–31, per the fact-check):**
8. Do not become an ESET. Integrate with one or more approved ESET producers that have an API. Each venue registers tirumi under Art 54 if the Minister's bylaw puts our kind of system in the Art 29 class (LexBridge: Art 54 covers only Art 29 systems, a correction to the fact-check note). App orders go to the ESET as **narudžbenice** (order documents) in real time if the venue uses them (Art 5, 10(4), 63).
9. RSS itself has to become an approved ESET, or partner with one, to stay legal. Watch whether RSS gets RPZ approval. If it does not, the pilot café must switch anyway, and route 6 becomes forced.

## Questions for Kerim and the pilot café

| # | Question | Why |
|---|---|---|
| Q1 | Which RSS product and version (N1 Touch?), how many PCs and terminals, which Windows version? | All routes |
| Q2 | Is there a database service on the RSS PC (Services list: "SQL Server", "Firebird", "MySQL"…)? Photo of installed programs | Route 3b |
| Q3 | Kitchen and bar ticket printers: make, model, **LAN or USB**? | Route 1 |
| Q4 | Does RSS print bar tickets, or only kitchen tickets? Does the pilot café use RSS's KDS? | Route 1 yield |
| Q5 | Photos of 3–4 RSS kitchen and bar tickets, including a void or reprint | Route 1 parser |
| Q6 | Fiscal device make and **model** (label photo) and year | Routes 2 and 5 |
| Q7 | How RSS reaches it: Tring Fiscal Server on the PC (which port), file exchange, or a direct driver? | Route 2 |
| Q8 | Who is the authorised fiscal servicer (name, contact)? | Routes 2 and 5 |
| Q9 | A copy of the RSS licence or contract: term, monthly fee, clauses on database access, reverse engineering, third-party devices | Routes 1, 3, 4 and 6 |
| Q10 | Can RSS export or e-mail a per-item sales report (Excel, CSV, PDF)? Does the pilot café have RSS Gold? | Route 3a |
| Q11 | Can an item be added on the RSS touch screen by typing or scanning a code (šifra or barcode)? | Route 7.2 |
| Q12 | Does the pilot café use RSS stock and recipes (robno-materijalno, normativi), or does the accountant use another system? | Route 5 and 6 scope |
| Q13 | Would the owner consider switching tills if it removed re-keying? At what cost? | Route 6 |

## What I could not settle

- RSS's database engine, protocol, EULA and export features. None are public, and contacting RSS was out of scope.
- Whether the pilot café's fiscal model has a per-article (PLU) report readable through the driver.
- Tring.Fiscal.Server's exact wire format. LexBridge read the manual: DLL, COM, XML over HTTP POST, or XML files in a watched folder.
- Whether a POS that calls a maker's certified driver needs its own certificate, and whether any certificate can be issued before ZFT applies. Needs a PU opinion or a lawyer.
- Pravilnik amendments 92/20 and 28/21, the official KZ FBiH gazette text and case law (LexBridge read the 2020 Pravilnik and an unofficial KZ consolidation).
- BiH prices for Tring devices and for Epson TrueOrder KDS.
- SKY POS BiH (the site blocks access).
- The official list of FBiH-certified device makers: Porezna uprava / FMF publish no list I could find. The fiscal-requirements.com overview is paywalled. Verified from vendor and code sources: **Tring** (FP1, FP1 Plus, T200, T202, T260, FK2, CryptoFU models AL–AP), plus **HCP, Tremol, FPrint and FLINK**, which have drivers in F18. Brand-level only.

## Sources (all read 2026-11-29)

- RSS: [rss.ba](https://rss.ba/) (team browser); [ZoomInfo profile](https://www.zoominfo.com/c/really-simple-solutions/462983880)
- Tring: [kase.ba/downloads](https://kase.ba/downloads), [kase.ba/PartnerskaRjesenja](https://kase.ba/PartnerskaRjesenja)
- Third-party FBiH fiscal integrations: [F18_knowhow](https://github.com/knowhow/F18_knowhow) (drivers TRING, HCP, TREMOL, FPRINT, FLINK in `pos/pos_fiskalni_racun.prg`); [Caupo FederationFiscalClient.cs](https://github.com/DejanRados/Caupo/blob/HEAD/Fiscal/Federation/FederationFiscalClient.cs); [Odoo tring_fiscal](https://apps.odoo.com/apps/modules/18.0/tring_fiscal); [Oracle Tring fiscal print service](https://docs.oracle.com/cd/E67482_01/oscar/pdf/45/OnlineHelp_45/DvTringSvr.html)
- Print-stream KDS: [Epson TrueOrder parsers guide](https://files.support.epson.com/pdf/pos/kds/111-56-urm-009_r3.36_trueorder_kds_parsers_guide.pdf), [API spec](https://files.support.epson.com/pdf/pos/kds/111-56-urm-010_r3.40_trueorder_kds_api_specification.pdf), [epson.com/kds](https://epson.com/kds); [KMEE KDS](https://kmee.com.br/en/products/kds/); [TabKDS](https://apps.microsoft.com/detail/9nfxpjpw08f0); [escpos-netprinter](https://gh.hhj520.top/gilbertfl/escpos-netprinter)
- Tills: [Elsoft RestoranPOS help](https://www.elsoft.ba/restpomoc.html); [dotyourspot × Remaris](https://www.dotyourspot.com/en/integrations/remaris); [Remaris Wolt guide](https://docs.monri.com/docs/wolt-korisni%C4%8Dke-upute-za-rad-na-blagajni.md); [Remaris ePoslovanje setup](https://eposlovanje.hr/wp-content/uploads/2026/03/REMARIS_ePoslovanje-provider-setup.pdf); [OFS P5 API](https://api.ofs.ba/)
- Law and earlier checks: our internal fact check of BiH fiscalization and payments (2026-11-29, not published) (ZFS 81/09, ZFT 9/26, ZPU 59/26); LexBridge notes `docs/research/_legal-notes-pos-integration.md`
- Product docs (the app's `docs/`): fiscalization-bih.md, fiscalization-workflow.md, kitchen-and-printing.md, printing.md, monri-payments-architecture.md
