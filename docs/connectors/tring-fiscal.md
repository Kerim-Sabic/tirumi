# The Tring fiscal adapter (`ba-fbih-tring`)

**Status 2026-11-30: a locked rehearsal, unverified on any device.** Nothing in tirumi issues FBiH fiscal receipts. This adapter exists so
the Tring route can be rehearsed against Tring.Fiscal.Server with `Emulator = True`, and later driven for a venue, once (1) Porezna uprava's
written opinion that a front-end may command a certified printer through the maker's certified module is on file, and (2) Tring's written terms
for third-party software are known. Until then: the flag `fiscal.ba_fbih_tring` is switched on by tirumi only, with a `legal_opinion_ref`,
the connection must say `emulator: true`, and the adapter refuses to build otherwise (`ba-fbih-tring.ts`, header; `guard_connector`,
`20261208000200`). **Not legal advice.** The legal picture is in `research-2026-11-30/fiscal-fbih-round2.md`; the gaps this work closes in
`research-2026-11-30/fiscal-adapter-gaps.md` (G1 to G23).

## What it does

The venue agent calls Tring.Fiscal.Server on the restaurant's PC (`http://localhost:8085/<command>`, `Content-Type: text/xml`, answer `KasaOdgovor`).

| Need | Command (path, lower case) | tirumi |
|---|---|---|
| Log in | `inicijalizacija` (required on 3.4, optional on 3.5) | once per adapter |
| Status read, never prints | `ostaleinformacije` (also `osnovneinformacije`, `oi`; first that answers), **empty body** (Tring's own `oi.xml` request example is an empty file in both the 3.4.522 and the 3.5.172 package); if the server answers "bad request", once more with an empty `<Zahtjev>` | before every receipt (identity, counters, tax rates), health check, `device_info` |
| Receipt / refund | `stampatifiskalniracun` / `stampatireklamiraniracun` | one per payment, or one per settled check |
| X / Z / periodic report | `stampatipresjekstanja` / `stampatidnevniizvjestaj` / `stampatiperiodicniizvjestaj` | device command `report` |
| Cash in / out | `unosnovca` / `povratnovca` | device command `cash` |
| Copies | `stampatiduplikat…` (3.5, by number) / `duplikat` (3.4, the last document) | device command `duplicate` |
| Non-fiscal text | `stampatinefiskalnidokument` | device command `text` |
| Abort an open receipt | `prekiniracun` (the manuals give no body; the XSD is a plain `Zahtjev`) | device command `cancel` |
| Articles | `citajartikle`, `upisiartikle` | device commands `articles_read` (with a compare), `articles_write` (operator 0 only) |

## Two device generations (`config.generation`)

| | `'3.4'` (default) | `'3.5'` |
|---|---|---|
| Devices | made 2012 to 2021 (serials AF, AE, AD, AJ, AH): FP1, FP1 Plus, FP2, T200, T260, T202, Partner, Favourite (Plus) | made from 07/2021 ("kripto" devices): FP1 C, T202 C, FP4 C ... |
| Server | Tring.Fiscal.Server 3.4.x | 3.5.x (current: 3.5.172 "CryptoFU") |
| Manual | 2010/11 integration manual | programmer's manual v3.0.1 (in the server package) |
| Errors | numeric codes (`Nema_papira = 503`) | the error's name (`ERROR_FISCAL_INSUFFICIENT_MONEY`); numbers mean other things |
| Lines per receipt, discount | 95, 0 to 99.99 % | 1500, 0 to 100 % |
| Refund back to | cash only | cash, card, cheque or transfer (cash 0 and the other method negative) |
| A refund's number | `BrojFiskalnogRacuna` | `BrojReklamiranogRacuna` (`BrojFiskalnogRacuna` repeats the original) |
| Buyer | the ID alone is accepted | the first three rows (ID, name, address) are mandatory |
| "Did it print?" | the totals (`_UkupnoPlaceno`, `_UkupnoReklamirano`): printed or not, but not the number | `last_BF` / `last_RF`: printed or not, and the number |

The default is `'3.4'` because the venues of the till vendors tirumi replaces mostly have the older devices (the RSS servicer list covers only older types).
Read the generation off the device label (serial prefix) at the census.

## The connection's settings (`connectors.config`, checked by `guard_tring_config`)

| Setting | Meaning | Default |
|---|---|---|
| `emulator` | must be `true` (the lock) | — |
| `generation` | `'3.4'` or `'3.5'` | `'3.4'` |
| `vat_payer` | `true`: groups E (17 %), K (0 %), J and M by `tax_groups`; `false` (outside VAT): group A only and every line must be 0 % | **required** to print |
| `identity` | `{ ibfm, jib, sale_point }`: the device this connection is for. `ibfm` (two letters, six digits, from the service book) is compared before **every** receipt and command; JIB and the sale point when the device reports them | `ibfm` **required** to print |
| `receipt_mode` | `'check'`: one receipt for a settled check (`check.closed`), one payment row per method; `'payment'`: one per payment (needs items per payment) | `'check'` for Tring |
| `auto_request` | `false`: nothing is asked of the device unless a person asks (`fiscal_request_check`, `fiscal_request_refund`); `true`: the dispatcher asks | `false` |
| `operator` | the device operator (articles need 0) | 0 |
| `tax_groups`, `name_max`, `max_lines`, `note`, `print_operator`, `verify_counters`, `paths` | tax rate (basis points) to J/M/E/K; longest name (32 on 3.4, 64 on 3.5, unit included); line limit; text under the receipt; "Operater: name"; the counters check (leave on); path overrides found in the rehearsal | see `tringOptionsFrom` |

The operator password is a device secret: it comes from the agent's `tring_operator_password_file`, never from the connection.

## One receipt per settled check

`fiscal_request_check_internal` builds one request for all sale payments of a check that have no live fiscal document (net of tips), with one payment row per
method, and the lines not already on a live document (a check settled, reopened and settled again gets a second receipt with only the new lines). The lines must
add up to the payments or no request is made. `fiscal_document_payments` links a document to its payments; a payment belongs to one **live** document, so nothing is
fiscalised twice. A closed (failed) document frees its payments. Idempotency key: the check and the settlement (`check.closed` event id), or the staff request's key.
A refund of one payment of such a check needs its items (`record_refund` with allocations); the original receipt number is found through the link.

## Article codes

Each dish **and option or price variant** has a stable code (`fiscal_articles`, 7 digits from 1,000,000, never reused), assigned on first use and sent as the device's item code
(`Sifra`). A rename, a tax change or a different price (daily menu, an option) is a new code: a device may not rename or re-tax an article after the day's first receipt,
and an alternating price would rewrite one flash cell all day. The printed name carries the chosen options ("Pizza (Large, Cheese)"). Without a code (an old request) the adapter falls back to a hash of the name and says so
in the receipt's `warnings`.

## A blocked device

A failed answer with category `paper`, `z_required`, `servicer`, `link` or `identity` blocks the connection (`fiscal_device_state`): the next request is a closed document that says why and goes nowhere, and Admin → Connections shows what to do. A **successful receipt** or a **status read that passes** clears it
(`z_required` only when the device's Z counter has moved or a Z report succeeded; a wrong device is `identity` until a read matches). `data` and `cash` failures (our request was wrong; no cash for a refund) do not block.

## An unknown outcome

A receipt command that may have run (timeout, a 5xx, an unreadable or unexplained answer) is settled straight away from the device's counters, read before the command was sent (the agent journals them first):
exactly one more receipt means it printed (3.5: with its number), no change means it did not (a closed failure), anything else is `unknown` for a person. The command is never sent twice.

## Unverified on a device: what only the emulator or Tring can confirm

Everything above is written from Tring's published documents (the manuals, and the package's schemas and examples, read and not copied); no Tring server or device has run it.

1. The command paths (`ostaleinformacije` etc.), whether the server takes the empty status-read body, the request codes (3 X, 4 Z, 5 periodic, 6 text, 7 and 8 cash, the duplicate codes), the `prekiniracun` body and the 3.4 duplicate path: the manuals mix names; use `config.paths` after the rehearsal.
2. Whether each model fills the status read (`last_BF`, `last_RF`, `_UkupnoPlaceno` ...), whether those counters run across Z reports, and what the emulator models of them.
3. The error names of the 3.5 devices (the classification is by pattern) and which errors arrive after a receipt was already fiscalised.
4. Whether a 3.4 device accepts the settings the code assumes (`KoristiTringFiscalZaMenadzmentBazeArtikala` and `ValidacijaArtikalaPrijeProdaje` on; name length 32 including the unit).
5. Paper-out, real counters, the IOSA and seals: need an unfiscalised test device from Tring.
6. Whether a card refund on 3.5 needs cash 0 first (the manual's example shows only the negative row and is malformed).

The step-by-step script for a person is `research-2026-11-30/tring-emulator-rehearsal.md`. The example requests and answers used by the tests are written by tirumi, with invented values, shaped after Tring's documents; they are in `supabase/tests/fixtures/tring/` (see its README).
