# Legal notes: POS integration with a fiscal printer (FBiH / BiH)

**Author:** LexBridge (Claude, Ensemble team), task t19 from BridgeLab
**Date of research:** 2026-11-29. Every source below was read on this date unless the row says otherwise.
**Status:** Research notes, **not legal advice**. Every reading marked *inferred* is mine. Confirm with a Bosnian tax lawyer before building on any of it. A binding opinion from Porezna uprava FBiH is possible (see the fact-check note).
**Scope:** Legal sub-questions A (fiscal chain), B (copyright and reverse engineering) and C (criminal offence) only. Nothing was sent to anyone. Nothing was bought or signed up for.
**Related:** our internal fact check of BiH fiscalization and payments (2026-11-29, not published) (an earlier check of another assistant's claims; corrections below).

## Bottom line

1. **A1, POS software.** Under ZFS 81/09 a POS that makes a fiscal printer print the receipt is a *softverska aplikacija*, which is a part of the fiscal system. The Pravilnik requires that such an application be **certified**. No text I read bans a third-party POS by name, but the penalty articles assume a certified application. New ZFS certifications are barred from 12.2.2026 until ZFT applies (ZFT Art 89(4)). *Inferred:* a new POS-to-printer certificate cannot be obtained today.
2. **A2, tapping and tampering.** I found no express ban on *passively reading* the POS-to-printer line. Reading the e-journal and fiscal memory through the device port is designed in (Pravilnik Art 11(3), 19(3)). But FBiH Criminal Code Art 393(2) makes **unauthorised interception of data transmission** an offence. Receipts from the app instead of the fiscal device are a clear violation (ZFS Art 4(1), 33(1)), with fines and closure risk.
3. **A3, ZFT transition.** Old devices may stay in use up to about 4 years after ZFT applies, if they meet the Pravilnik and were in use before application (ZFT Art 87(2)). The POS must not issue receipts (ZFT Art 77, 79(1)). The "other information systems" registration (ZFT Art 54) covers only the Art 29 categories. That corrects the fact-check note, which implied it applies to any POS. No ZFT bylaw was found published by 2026-11-29.
4. **B, copyright.** BiH has a decompilation-for-interoperability exception (ZASP Art 106) with three conditions. Contract terms that contradict it are void (Art 106(4), 105(6)). BiH also has a database-maker right (Art 141–146). The statutory user exceptions for databases are written for *published* databases, which leaves a gap for RSS's unpublished database. The accounting law requires the venue to keep its records, and the software that keeps them, available for inspection.
5. **C, criminal law.** FBiH KZ Art 393(2) and 397 are the relevant offences. The owner's consent helps with the venue's own sales data. It does not cover bypassing the vendor's protective measures or reading the vendor's programs. BiH's Criminal Code has no general computer-access offence for private persons (checked in an unofficial consolidated text).

## Correction to the fact-check note (2026-11-29)

- **ZFT Art 54 is narrower than the fact-check says.** The duty to register applies to "informacionim sistemima iz člana 29" that communicate with ESET (Art 54(1)). Art 29 covers self-service devices, accounting information systems, and "drugi informacijski sistemi koji se definiraju podzakonskim aktima" (other systems that a bylaw will define). So registration is not automatic for any POS. It depends on the bylaw class. *Inferred.*
- **Art 83(1)(c) dangling reference confirmed.** It refers to "članom 5. stavom (4)", but Art 5 has only paragraphs (1)–(3). This is true in both the transcription and the gazette scan.
- **Tring "certified drivers" (fact-check claim 4).** The Pravilnik does require a *certificirana softverska aplikacija* for the POS-to-printer link (Art 5(1)(b)–(c), 9(1)). So "certified" is a legal requirement, even though the Tring page does not say it.
- **Accounting-law retention figures.** The file the fact check used for the accounting law is the superseded 2009 text (Sl. novine FBiH 83/09, unofficial). Use the 2021 text cited in section B.

---

## A1. Does POS software need its own certification, and who may connect it?

**Answer (inferred from the texts).** The POS is part of the "fiscal system" when it sends commands to a fiscal printer, so it needs to be a certified application. The law restricts who may place such parts on the market and who may service them. It does not name third-party POS software as banned. A stand-alone POS needs a certificate that I could not find a procedure for in 2026.

**Evidence**
- **ZFS Art 2 (definitions):** "Softverska aplikacija izvršava se na nadređenom računaru i omogućava dvosmjernu komunikaciju nadređenog računara sa fiskalnim uređajem preko porta fiskalnog uređaja i naročito zadavanje komandi fiskalnom uređaju od nadređenog računara." The obligated person "zadaje komande fiskalnom uređaju pomoću softverske aplikacije." Fiscal products include "softverske aplikacije" (Art 2, Art 6(c)). Source: https://fuzip.gov.ba/wp-content/uploads/2022/09/Zakon_o_fiskalnim_sistemima_sl_novine_fbih_broj_81_2009-9.pdf (original 81/09; the copy has no diacritics, so quotes are as printed).
- **ZFS Art 13(1):** "Fiskalni sistem ili njegove dijelove može stavljati u promet samo registrovani proizvođač/zastupnik sa odobrenjem za taj tip fiskalnog sistema." Parts include the software application, so placing a POS application on the market requires that status. *Inferred.*
- **ZFS Art 17(1) and 19:** a certificate on functional characteristics is needed before a fiscal system is sold. The software application is a listed part.
- **ZFS Art 52(1)(a):** the obligated person must issue fiscal-device commands "pomoću softverske aplikacije" when it uses a superior computer. This is a penalty of 2,500–20,000 KM for the company.
- **ZFS Art 53(1)(d):** the authorised manufacturer is fined for changing the functional characteristics of a certified application type without a new certificate.
- **ZFS Art 55(1)(n):** the authorised service must check whether the obligated person "koristi softversku aplikaciju bez uvjerenja iz ovog zakona" (uses an application without a certificate) and report it. This is the clearest statement that an uncertified application is a problem.
- **Pravilnik o fiskalnim sistemima (original, July 2020, Broj 05-02-2-3683/20, applies from 1.1.2021), Art 5(1)(b)–(c) and 9(1):** the printer receives commands "kroz certificiranu softversku aplikaciju kao sastavnog dijela fiskalnog sistema preko porta fiskalnog štampača" (through a certified application, as part of the fiscal system, over the printer's port). Source: https://zppks.ba/wp-content/uploads/2025/12/Pravilnik-o-fiskalnim-sistemima.pdf
- **Pravilnik Art 24(1):** a software application may be (a) a complete sales package with fiscal printing, (b) a software module for communication with the printer, or (c) a driver module. A POS that prints fiscal receipts is therefore type (a) or (b). *Inferred:* a POS that uses the vendor's certified driver may not need its own certificate; this is not stated.
- **Pravilnik Art 24(2):** "Komunikacija softverske aplikacije sa fiskalnim uređajem nije ograničena dokle god fiskalni uređaj funkcioniše u skladu sa Zakonom i podzakonskim aktima." (Communication between the application and the device is not restricted, as long as the device works lawfully.) This is the closest the text comes to allowing third-party software.
- **Pravilnik Art 24(3)–(4):** the application must make the printer print every sold item and record it in operative memory. It must have an IOSA identifier, "nedostupna za prikaz i izmjenu neovlaštenim licima" (not viewable or changeable by unauthorised persons), used "za osiguravanje ekskluzivnog pristupa softverske aplikacije fiskalnom uređaju" (to ensure exclusive access by the application to the device).
- **Pravilnik Art 25(k)–(l):** the application must block further sales from the superior computer when the paper runs out or the device is faulty.
- **Pravilnik Art 39(1)(c):** the manufacturer must submit "odgovarajuću softversku aplikaciju ili softverski modul za upravljanje fiskalnim štampačem" for testing. Art 39(2): no retest for an application that already has a certificate.
- **ZFS Art 46(1), (5); Pravilnik Art 26 (servicing types):** servicing includes "radnje na hardveru ili softveru fiskalnog proizvoda", and "Servisiranje fiskalnog proizvoda vrši samo ovlašteni serviser." The Pravilnik lists "reinstalacija softverske aplikacije" (reinstalling the application) as a servicing type. *Inferred:* installing or changing the POS link is servicing reserved to an authorised servicer, so the venue or its contractor should not do it themselves.
- **Connection to the Tax Administration** is through the **terminal**, not the POS (ZFS Art 45(2); Pravilnik Art 33–36). The POS does not talk to PU directly.
- **ZFT Art 89(4):** "U periodu iz stava (1) ovog člana zabranjeno je certificiranje novih fiskalnih sistema u skladu s Poglavljem IV." (In the period from entry into force to application, certification of new fiscal systems under ZFS Chapter IV is banned.) Source: ZFT in Sl. novine FBiH 9/26, gazette scan https://ifc.ba/wp-content/uploads/2026/02/Sl-Novine-FBiH-09-26-04.02.2026.pdf and transcription https://advokat-prnjavorac.com/zakoni/Zakon-o-fiskalizaciji-transakcija-u-FBiH.pdf (both read 2026-11-29; the gazette matches the transcription).
- **Tring integration manual** (kase.ba, "Integracija softverskih rješenja sa Tring fiskalnim uređajima", 45 pp., undated; https://kase.ba/Download/7-uputstvo-za-integraciju.pdf, read 2026-11-29). Section 6 lists four ways for "partnerska rješenja" (partner solutions) to send commands: (1) Tring.Fiscal.Driver.dll (.NET), (2) COM TringFiscalDriver.tlb, (3) XML over HTTP POST to the server, (4) XML files in a watched folder. The server runs on the host (test page http://localhost:8085/test). Section 5 says the IOSA "mogu mijenjati samo ovlašteni serviseri" (only authorised servicers may change the IOSA). The manual does not say that partner software must be certified.
- **Tring partner list** (https://kase.ba/PartnerskaRjesenja, read 2026-11-29): POS PLUS, OnTouch POS (described as for hospitality), myStore POS, POS Caffe and others. The page says "Lista partnerskih rješenja nije konačna" (the list is not final). It does not describe any certification.

**What is unclear**
- Whether a POS that calls Tring's certified driver or Tring Fiscal Server is itself a "softverska aplikacija" needing its own certificate. The text points both ways (Pravilnik Art 24(1)(b)–(c)).
- Whether a new certificate for a POS application can be obtained at all before ZFT applies. ZFT Art 89(4) suggests not. The Ministry has not published a procedure that I could find.
- Whether the venue (not a manufacturer) may commission or own such an application. ZFS Art 13 refers to "stavljanje u promet" (placing on the market). Its scope for in-house or contractor software is not defined.

---

## A2. Sealing, servicing, tampering, reading data and penalties

**Answer.** (1) Passively reading the line is not expressly forbidden in ZFS or the Pravilnik. But FBiH KZ Art 393(2) makes unauthorised interception of data transmission a criminal offence, so a tap built without the owner's and vendor's authorisation is high-risk (*inferred*). (2) Reading the e-journal or fiscal memory through the device's port, or through the vendor's official tools, is designed in (*inferred as permitted*). (3) Issuing sales on anything other than the fiscal device is a violation (ZFS Art 4(1), 33(1), 52(1)(a), (e)).

**Evidence**
- **ZFS Art 8 and Pravilnik Art 11:** the device carries manufacturer, service, software, fiscal and other seals (ZFS Art 8(1)). Pravilnik Art 11(2)(a): the device must make "fizički pristup unutrašnjosti … elektronskom žurnalu bez skidanja servisne plombe" (physical access to the interior and e-journal impossible without removing the service seal).
- **Pravilnik Art 11(3)(b)–(c):** the device must allow reading the fiscal memory and the e-journal "preko porta fiskalnog uređaja na osnovu komandi primljenih preko porta" (through the device port, on commands received through that port). **Pravilnik Art 19(3):** "Sadržaj elektronskog žurnala se mora očitavati preko odgovarajućeg porta ili terminala ugrađenog u kućište fiskalnog uređaja." (The e-journal must be read through the appropriate port or the terminal built into the device.)
- **Pravilnik Art 33(1)(o):** the terminal must "onemogući korištenje WiFi tehnologije za direktan pristup fiskalnom uređaju" (disable WiFi for direct access to the device).
- **ZFS Art 21(1) and 27(2):** the manufacturer seal is not removed before fiscalisation. The obligated person must buy a device with an undamaged seal and sign a service contract with an authorised service.
- **ZFS Art 29 and 30(2):** fiscalisation is done in an authorised service with a PU official present. "Preuzimanje podataka iz fiskalne memorije se vrši u ovlaštenom servisu od strane ovlaštenog lica PU i ovlaštenog servisera." (Fiscal-memory data is retrieved only at an authorised service, with a PU official.)
- **ZFS Art 45(2):** the obligated person must read device data via the terminal and send it to the PU server, following the authorised manufacturer's instructions.
- **ZFS Art 46(9):** the obligated person may not take any action on a defective fiscal product and must report it within 24 hours.
- **ZFS Art 48:** a software-unblock reset may be done by the obligated person (48(2)–(3)). A reset that erases the operative memory, sales data or item base is a defect, and only an authorised serviser may do it (48(4)–(5)). Unauthorised resets are proven by expert opinion, at the obligated person's cost (48(6)–(7)).
- **ZFS Art 4(1):** "nezavisno od načina plaćanja (gotovina, ček, kartica, virman i slično)" (whatever the means of payment), every sale goes through the fiscal device.
- **ZFS Art 33(1):** if at least one working fiscal device is present, the obligated person must issue a fiscal receipt printed on it "bez obzira da li to klijent zahtijeva" (even if the client does not ask).
- **ZFS Art 44:** one daily-report book per device per year, daily reports printed at the end of the day. The book is a "vjerodostojna dokumentacija" (credible record) for tax (Art 43(4)).
- **Penalties (ZFS Chapter X, which stays in force for 4 years after ZFT applies: ZFT Art 89(3)):**
  - Art 52(1) (obligated person, incl. (a) no fiscal-device recording and no application for commands, (e) no fiscal receipt, (o) resets other than the software-unblock reset): **2,500–20,000 KM** legal person; **1,000–3,000 KM** responsible person; **3,000–10,000 KM** sole trader.
  - Art 52(4): repeating (a), (c), (k), (l) or (m) within 2 years means a **6–12 month closure** (zabrana obavljanja djelatnosti). Item (e) is not on the repeat list.
  - Art 53(1): authorised manufacturer, **5,000–30,000 KM** (e.g. (d) changing software-application functions without a new certificate).
  - Art 54(1)–(2): an unauthorised person who places a fiscal system or product on the market, **5,000–30,000 KM** and a **two-year ban** on placing such products on the market in FBiH.
  - Art 55(1): authorised service, **2,500–15,000 KM**, including (a) no service seal after fiscalisation, (i) no service seal after an intervention, (n) using an application without a certificate or unauthorised changes to a certified one, not reported.
  - Art 58(1): client, **50 KM** for not keeping the receipt within 20 m.
  - Art 57 lets the inspectorates start proceedings; Art 59 says closures are carried out under the PU law.

**What is unclear**
- Whether an unauthorised **passive tap** is "neovlašteno" (without authorisation) when the venue consents. ZFS has no express rule. The FBiH KZ offence turns on this (see C).
- Whether the venue itself is fined for using an **uncertified application**. ZFS Art 52 does not list it. Art 55(1)(n) penalises the service for failing to check. *Inferred:* the venue is at risk through Art 52(1)(a) only if it uses a superior computer without an application at all.
- Whether the IOSA "exclusive access" rule (Pravilnik Art 24(4)) bars a second program from sending commands. The text says so only for the certified application's IOSA.

---

## A3. ZFT 9/26: transition, the other-systems rule, and reading data out

**Answer.** (i) A POS that drives an existing old device can keep working during the transition if the device and its software meet the Pravilnik and were in use before ZFT applies (ZFT Art 87(2)), but it must not issue receipts. (ii) The Art 54 registration applies only to the Art 29 categories, so a POS is not automatically covered. (iii) ZFT is silent on reading data out of the fiscal system. The constraints are the archive rules (Art 26) and personal-data law.

**Evidence**
- **ZFT Art 86(1)(a), 87(1)–(2):** B2C obligations within 2 years of application. **Art 87(2):** "Iznimno od člana 86. stava (1) tačka a)" (as an exception to Art 86(1)(a)), old systems meeting Pravilnik 50/20, 92/20 and 28/21 may be used "najkasnije četiri godine od početka primjene" (up to four years from application), if they were in use before application.
- **ZFT Art 87(4):** servicing of those systems is by Art 37 persons, under ZFS Chapter VII.
- **ZFT Art 83(1)(r):** using fiscal devices contrary to Art 87 is an **8,000–30,000 KM** fine (legal person); (2) responsible person 3,000–10,000 KM; (3) individual 3,000–8,000 KM; (4) +50% for repeat within a year.
- **ZFT Art 89(1)–(4):** ZFS applies until ZFT applies. On application, ZFS Chapters I, II, IV, VIII and IX stop. Chapters III, V, VI, VII and X of ZFS stop 4 years later. (4) New ZFS certifications are banned in the interim.
- **ZFT Art 77:** "Obvezniku fiskalizacije zabranjeno je koristiti hardver ili softver sistema za izdavanje računa ukoliko proizvođač, zastupnik ili hardversko i/ili softversko rješenje nisu registrovani ili odobreni za stavljanje u promet" (The obligated person may not use hardware or software of a receipt-issuing system unless the manufacturer, representative or solution is registered or approved). Gazette wording verified.
- **ZFT Art 79(1)–(3):** if the inspector finds an ESET missing, or "informacioni sistem za izdavanje računa koji nema odobrenje", a **90-day closure**, sealed on the premises. 120 days for a repeat within one year. Gazette wording verified.
- **ZFT Art 28(4):** an ESET may run "na bilo kojem uređaju, uključujući računar, mobilni telefon, tablet, kasu i slično" (on any device, including a computer, phone, tablet or till).
- **ZFT Art 29 and 54(1)–(5):** Art 29 excludes from ESET the self-service devices, accounting information systems, and "drugi informacijski sistemi koji se definiraju podzakonskim aktima" (other systems defined by bylaw). Art 54(1): the obligated person must register "informacionim sistemima iz člana 29 koji komuniciraju sa ESET-om, najkasnije 48 sati prije početka korištenja ESET-a" (systems within Art 29 that talk to an ESET, 48 hours before use). Art 54(5) lets the Minister define the types. Gazette wording verified.
- **ZFT Art 80(1):** not issuing "račune, otpremnice i narudžbenice putem ESET-a u trenutku fiskalizacije transakcija" gives a **90-day closure**.
- **ZFT Art 5(3) and 10(4):** hospitality may issue *narudžbenice* (order documents) as proof of ordered services before the receipt. A narudžbenica must be fiscalised "najkasnije u trenutku kada gosti iskažu svoje potrebe" (by the time guests state what they want, Art 10(4)). ZFT Art 83(1)(c) refers to "članom 5. stavom (4)", a non-existent paragraph (see the correction above).
- **ZFT Art 37(1) and (4):** an approved ESET may be maintained only by an authorised ESET service. Art 83(1)(h): using ESET maintenance from an unauthorised person is an **8,000–30,000 KM** fine.
- **ZFT Art 26(1)–(5) (archive):** "Digitalni podaci o transakcijama moraju se arhivirati u cijelosti, nepromijenjeni i zaštićeni od neovlaštenog pristupa, isključivo na teritoriji Federacije." (Digital transaction data must be archived in full, unchanged, protected from unauthorised access, and only within the Federation.) Art 25: receipts kept per VAT and accounting rules; the PU keeps them 11 years.
- **ZFT Art 78(2):** the relationship between the client and an "intermediary, issuer or IT service provider acting as administrator and processor of personal data" is governed by data-protection law.
- **Bylaws:** ZFT Art 88 set 180 days for bylaws (≈ 11 Aug 2026). I found no FBiH bylaw under ZFT published by 2026-11-29 on fmf.gov.ba, pufbih.ba or in the news searches (WebSearch, standard mode, 2026-11-29). The fact-check note cites Klix, 30.9.2026, saying the bylaws are stalled; I did not re-read that article.

**What is unclear**
- Whether a POS that only sends orders is an "information system" that needs Art 54 registration at all, or is just a POS. Depends on how the Minister defines the Art 29(c) class.
- Whether dine-in QR ordering counts as an electronic-only sale under ZFT Art 20(3) (no printed receipt needed). ZFT Art 20(4) talks about "bez fizičkog kontakta" (no physical contact). Still open, as the fact-check says.
- Whether data reads from a fiscal device during the transition are covered by ZFS Art 44–45 or by ZFT at all. Likely ZFS until the 4-year cut-off.

---

## B. Copyright and reverse engineering (Zakon o autorskom i srodnim pravima, Sl. glasnik BiH 63/10)

**Source.** WIPO LEX copy of the gazette text, Sl. glasnik BiH 63/10 (issue dated 3 August 2010, Bosnian text), https://www.wipo.int/wipolex/en/text/477430 (read 2026-11-29). I found no later amendment in the search results; the current consolidated text is not verified.

**Answer.** (1) Yes, decompilation for interoperability is permitted under ZASP Art 106, with three conditions and use limits. (2) A "no reverse engineering" clause in a EULA is void to the extent it restricts those acts (Art 106(4), 105(6)), but the law leaves other contract duties intact (Art 108). (3) BiH has a database-maker right (Art 141–146). It could be asserted against extraction of a *substantial* part of RSS's database. The statutory exceptions for databases are written for *published* databases, which leaves a gap for an unpublished database. (4) The accounting law requires the venue to keep its books and the software that keeps them available for inspection, and it does not give a third party access.

**Evidence**
- **ZASP Art 104(1)(a)–(b):** the author of a computer program has exclusive rights to reproduce and to translate or adapt it.
- **ZASP Art 105(1), (3), (6):** the lawful user may correct errors and may "promatrati, proučavati ili testirati funkcioniranje programa" (observe, study or test the program's functioning) to find the ideas behind it. Art 105(6): contract terms restricting the lawful user's rights under paragraphs (2) and (3) "su ništave" (are void).
- **ZASP Art 106(1) (decompilation exception):** reproduction and translation of code is allowed without the rights-holder's permission, if "nužno za dobivanje informacija potrebnih za postizanje interoperabilnosti neovisno stvorenog programa s drugim programima" (necessary to get the information needed for interoperability of an independently created program with other programs), and only if:
  - (a) the actor "ima odobrenje za uporabu, ili druga osoba koja ima pravo koristiti primjerak programa, ili osoba koja je u njihovo ime ovlaštena to učiniti" (is licensed, or is authorised to act on the licensee's behalf); 
  - (b) "informacije potrebne za postizanje interoperabilnosti prethodno nisu bile izravno dostupne" (the information was not previously directly available to those persons); and
  - (c) the acts are limited to the parts of the program that interoperability needs.
- **ZASP Art 106(2):** the information may not be used for other purposes, passed to others except as needed, or used "za razvoj, proizvodnju ili marketing drugog programa bitno sličnog u svojem izrazu" (to develop, make or market another program substantially similar in its expression).
- **ZASP Art 106(4):** "Ugovorne odredbe oprečne odredbama ovoga članka su ništave." (Contract terms contrary to this article are void.)
- **ZASP Art 108:** other laws still apply, including trade secrets, competition and contractual obligations.
- **Database maker right, ZASP Art 141–146:**
  - Art 141(1): a database is a collection "pristupačna putem elektroničkih ili drugih sredstava" (accessible electronically or otherwise) into which a "znatno ulaganje" (substantial investment) was made. Art 141(2): the maker is the person who takes the initiative and risk.
  - Art 142(1): protection covers the whole database, any "kvalitativno ili kvantitativno znatan dio" (qualitatively or quantitatively substantial part), and repeated insubstantial extraction that conflicts with normal use. Art 142(2): no protection for "računalni programi korišteni za izradu baze podataka ili za rad s bazama podataka" (programs used to build or run the database).
  - Art 143: exclusive rights to reproduce, distribute and make available. Art 146(1): 15 years.
  - Art 144(1): "Ovlašteni korisnik objavljene baze podataka" (a lawful user of a *published* database) may use insubstantial parts for any purpose. Art 144(2): no acts contrary to normal use. Art 144(4): contrary contract terms are void.
  - Art 51(1)–(2) (copyright in databases): lawful user of a published database may reproduce it "ako je to potrebno radi pristupa njezinom sadržaju i redovitog korištenja tog sadržaja" (as needed to access the contents and use them regularly). Contrary terms are void.
- **Accounting law, Zakon o računovodstvu i reviziji u FBiH (Sl. novine FBiH 15/21, per a search snippet; the PDF I read has no gazette header), Art 139–140:** repeals the 2009 law (83/09) and applies from the 8th day after publication. Source: https://parlamentfbih.gov.ba/v2/userfiles/file/Usvojeni%20materijali_2021/Zakon%20o%20racunovodstvu%20i%20reviziji%20_bos.pdf (read 2026-11-29).
  - **Art 8(5):** "Pravno lice koje obrađuje podatke na računaru, dužno je koristiti računovodstveni softver koji omogućava funkcioniranje sistema internih računovodstvenih kontrola i onemogućava brisanje proknjiženih poslovnih događaja." (A company keeping data on a computer must use accounting software that supports internal controls and prevents deletion of posted events.)
  - **Art 48(1)–(3):** supporting documents are kept in original, electronic or microfilm form and are "dokazna osnova poslovnih knjiga" (the evidence for the books). They are kept at the company's premises. If the books are kept on a computer, "mora se osigurati i memoriranje aplikativnog softvera, kako bi podaci bili dostupni kontroli" (the application software must also be kept so the data stays available for inspection).
  - **Art 49(2)–(6):** general ledger and journal kept at least 10 years; subsidiary ledgers 5 years; supporting documents 10 years (journal and ledger) and 5 years (subsidiary); "prodajni i kontrolni blokovi" (sales and control blocks) 2 years.
- **ZFS Art 44:** a daily-report book per fiscal device per year, kept chronologically.

**What is unclear**
- Whether our integration is "interoperability of an independently created program" (ZASP 106(1)). The information may be available more simply from RSS's exports or reports. Condition (b) would then fail. It is a question of fact.
- Whether "osoba koja je u njihovo ime ovlaštena" (a person authorised on the licensee's behalf) covers a contractor writing the integration. *Inferred:* yes, with a written authority from the venue, but not confirmed.
- Whether RSS's database counts as "objavljena" (published). If not, the Art 51 and 144 user exceptions may not apply, and the position rests on the contract and on general law. Not resolved.
- Whether extracting the venue's own sales rows is "substantial" under Art 142. Unlikely, but not decided by any text I read.
- Trade-secret or unfair-competition rules in FBiH/BiH were not checked. Art 108 says they apply.

---

## C. Criminal offence for unauthorised access to a system

**One-line answer.** Yes, potentially. FBiH KZ Art 393(2) and 397 can reach unauthorised reading of data, programs or transmissions. The owner's consent is a strong defence for the venue's *own* sales data, but it does not cover bypassing the vendor's protective measures or reading the vendor's programs. *Inferred; not legal advice.*

**Evidence**
- **KZ FBiH, Glava XXXII (Krivična djela protiv sustava elektronske obrade podataka), unofficial consolidated text (advokat-prnjavorac.com, "Nesluzbeni precisceni tekst, stanje na dan 23.11.2026"; amendments listed through 58/2025). Read 2026-11-29:** https://advokat-prnjavorac.com:8443/zakoni/Krivicni_zakon_FBiH.pdf. The gazette text (Sl. novine FBiH 36/03 and later) was not checked against the official version.
  - **Art 393(1) (oštećenje računalnih podataka i programa):** a person who damages, alters or deletes "tuđe računalne podatke ili računalne programe" (someone else's data or programs) faces a fine or up to 1 year.
  - **Art 393(2):** "Ko unatoč zaštitnim mjerama neovlašteno pristupi računalnim podacima ili programima ili neovlašteno presreće njihov prijenos, kaznit će se novčanom kaznom ili kaznom zatvora do tri godine." (Whoever, despite protective measures, gains unauthorised access to computer data or programs, *or unauthorisedly intercepts their transmission*, faces a fine or up to 3 years.)
  - **Art 393(5):** making, obtaining, selling or possessing special devices, means, programs or data made or adapted to commit these offences is itself an offence (fine or up to 3 years). Relevant if we build tooling for RSS.
  - **Art 397(1):** "Ko se neovlašteno uključi u sistem ili mrežu elektronske obrade podataka kršenjem mjera zaštite, kaznit će se novčanom kaznom ili kaznom zatvora do jedne godine." (Whoever gets into a system or network without authorisation by breaching protective measures faces a fine or up to 1 year.) **Art 397(2):** using data obtained that way, up to 3 years.
- **KZ BiH (unofficial consolidated text, Sl. glasnik BiH amendments through 47/23; https://www.tuzilastvobih.gov.ba/files/docs/Krivicni_zakon_BiH_-_konsolidacija_2023_47_23.pdf, read 2026-11-29):** a search for computer-system and data offences found only Art 147a, which applies to officials in BiH institutions who intercept messages in a computer system, and secrecy and dual-use provisions. No general unauthorised-access offence for private persons. *Inferred:* the FBiH code is the relevant one for a Sarajevo venue.

**What is unclear**
- Whether "neovlašteno" is satisfied by the venue's consent when the data is "tuđe" (someone else's). Art 393(1) uses "tuđe" (others'). Art 393(2) does not repeat the word, so the reading is not settled.
- Whether a vendor's cloud or on-premise database counts as a "sistem" with "mjere zaštite" (protective measures).
- Whether the offence applies to a company that does this with the venue's written authority. Not decided by any text I read.

---

## What I could not find (or could not check)

1. **ZFT bylaws.** No bylaw under ZFT Art 29(c), 31, 54(5) or 86(3) was found published by 2026-11-29. The searches were WebSearch (standard) only; I did not search fmf.gov.ba or pufbih.ba directly, and did not read the Klix article of 30.9.2026.
2. **Pravilnik amendments.** The text read is the original July 2020 Pravilnik (zppks.ba copy). Amendments 92/20 and 28/21 (cited in ZFT Art 87(2)) were not read, and the current consolidated version is not confirmed.
3. **ZFS 81/09 official gazette.** Only the fuzip.gov.ba copy was read. It has no diacritics, so the Serbian/Bosnian quotes are as printed.
4. **Accounting law 15/21.** The gazette number is from a search snippet (Paragraf), not the PDF. The PDF read is the parliamentary text.
5. **KZ FBiH.** Read in an unofficial consolidated text (advokat-prnjavorac.com). Not compared with the official gazette or Paragraf.
6. **Copyright law 63/10.** Read from WIPO LEX (gazette text, 2010). Later amendments were not found or checked.
7. **Personal data law 12/25 (ZZLP).** Only the definition of processor (Art 4(k)) and processor contract rules (Art 30(3)–(4)) were read. Employee-data rules (Art 55 and related) and cross-border transfer rules were not read.
8. **Tring manual.** Undated. It says nothing about certification of partner software. Tring Fiscal Server licence terms were not read.
9. **Pravilnik Art 35–38** (command set, server access, file format for the terminal) and the authorised-servicer procedure were not read in full.
10. **Trade-secret, unfair-competition and consumer-law rules** (including Sarajevo Canton hospitality rules) were not checked.
11. **Case law and prosecutorial practice** on ZFS/ZFT penalties and on FBiH KZ Art 393/397 were not searched.
12. **Whether a POS certificate procedure** (Obrazac ISA, Pravilnik Art 39) is still open for applications after 12.2.2026. ZFT Art 89(4) suggests no, but I found no statement.
13. **Republika Srpska and Brčko.** Out of scope. See the fact-check for the RS (OFS, PURS) notes.

## Sources read (all 2026-11-29)

| Short name | What it is | Link |
|---|---|---|
| ZFS | Zakon o fiskalnim sistemima FBiH, Sl. novine FBiH 81/09 (no diacritics) | https://fuzip.gov.ba/wp-content/uploads/2022/09/Zakon_o_fiskalnim_sistemima_sl_novine_fbih_broj_81_2009-9.pdf |
| ZFT | Zakon o fiskalizaciji transakcija FBiH, Sl. novine FBiH 9/26 | gazette: https://ifc.ba/wp-content/uploads/2026/02/Sl-Novine-FBiH-09-26-04.02.2026.pdf; transcription: https://advokat-prnjavorac.com/zakoni/Zakon-o-fiskalizaciji-transakcija-u-FBiH.pdf; PU FBiH: https://pufbih.ba/v1/public/upload/zakoni/05022026Zakon%20o%20fiskalizaciji%20transakcija.pdf |
| Pravilnik | Pravilnik o fiskalnim sistemima, original 2020 (Broj 05-02-2-3683/20), applies from 1.1.2021 | https://zppks.ba/wp-content/uploads/2025/12/Pravilnik-o-fiskalnim-sistemima.pdf |
| ZASP | Zakon o autorskom i srodnim pravima BiH, Sl. glasnik BiH 63/10 (WIPO LEX copy) | https://www.wipo.int/wipolex/en/text/477430 |
| KZ FBiH | Krivični zakon FBiH, unofficial consolidated text, status 23.11.2026 | https://advokat-prnjavorac.com:8443/zakoni/Krivicni_zakon_FBiH.pdf |
| KZ BiH | Krivični zakon BiH, unofficial consolidated text (amendments through 47/23) | https://www.tuzilastvobih.gov.ba/files/docs/Krivicni_zakon_BiH_-_konsolidacija_2023_47_23.pdf |
| ZRR 2021 | Zakon o računovodstvu i reviziji FBiH (adopted text) | https://parlamentfbih.gov.ba/v2/userfiles/file/Usvojeni%20materijali_2021/Zakon%20o%20racunovodstvu%20i%20reviziji%20_bos.pdf |
| ZZLP | Zakon o zaštiti ličnih podataka BiH, Sl. glasnik BiH 12/25 | https://bhas.gov.ba/data/Dokumenti/pdf/Zakon_o_zastiti_licnih_podataka_12-25_BS.pdf |
| Tring manual | Tring "Integracija softverskih rješenja sa Tring fiskalnim uređajima" (vendor document) | https://kase.ba/Download/7-uputstvo-za-integraciju.pdf |
| Tring partners | Tring partner solutions list | https://kase.ba/PartnerskaRjesenja |

Local copies of the PDFs and text extractions were kept with the research (not part of this repo).
