# Tring example XML (test fixtures)

These files are **written by tirumi**. They are examples shaped after the structure described in Tring's integration documentation
(the programmer's manual v3.0.1 for Tring.Fiscal.Server 3.5.172, and the integration manual for Tring.Fiscal.Server 3.4.522): the same
element names, nesting and value types, and the quirks the adapter's tests rely on. No text, table or file of Tring's is copied here, and
every value is invented: a made-up buyer ("Test d.o.o.", JIB `4000000000000`, "Probna ulica 1"), a made-up device (IBFM `ZZ000001`),
made-up dishes, numbers and dates. Nothing here is executable.

They are used only by the tests in `supabase/tests/` (`i2-tring-adapter`, `i2-agent-commands`) to check that tirumi's `ba-fbih-tring`
adapter writes requests of the documented shape and reads answers of the documented shape. They prove nothing about how a real Tring
server or device behaves: real answers come from the emulator rehearsal (`research-2026-11-30/tring-emulator-rehearsal.md`, run by a
person against Tring.Fiscal.Server with `Emulator = True`). After that run, replace what differs with what the emulator really answers
(without any real customer data: the repository is public).

| Folder | What it holds | Quirks it keeps |
|---|---|---|
| `requests/` | requests of the 3.5 generation: receipt, refund, X / Z / periodic reports, duplicates by number, cash in and out, non-fiscal text | a `Datum` element; a buyer with ID, name, address, postal code and city; a cash row with `Iznos` 0 meaning "the rest"; refund names padded with spaces; a refund names the original receipt in `BrojRacuna` |
| `answers/` | answers (`KasaOdgovor`) to those requests, and the 3.5 status read (`oi.xml`) | the 3.4 refund answer has `BrojFiskalnogRacuna` only; the status read carries `ibfm`, `last_BF` / `last_RF` (also as `lastBF` / `lastRF`), `z_number`, the tax rates `tax_a` to `tax_m` (11111 = not set) |
| `v3.4-requests/` | the older generation's receipt, refund and Z request | no `BrojZahtjeva` in the receipt, item with `Grupa` and `PLU`, no buyer |

Two more shapes are written inside the tests themselves, from the manuals' descriptions: the 3.4 status answer (`IBFM`, `JIB`, `PIB`,
`NumberOfDailyReports`, `Linija1..5`, `_UkupnoPlaceno`, `_UkupnoReklamirano`) and the 3.5 refund answer in which `BrojReklamiranogRacuna` is the
refund's own number and `BrojFiskalnogRacuna` repeats the original's.

**Licence.** Tring's package carries no licence text and Tring's terms for third-party software are not published, so none of Tring's
files is kept in this repository. If Tring later agrees in writing, genuine answers from the emulator can be added here.
