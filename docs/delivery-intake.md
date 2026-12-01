# Delivery orders (phase A): Wolt, Glovo, Korpa and the phone on one kitchen screen

Round 6, branch `i6/delivery`. Design and the reasons for every limit below:
`research-2026-11-30/delivery-intake-review.md` (review t144, sections 3 to 9). This page is what was built.

**What phase A is.** Plumbing that can be switched on for a restaurant and is off by default: an intake table, a
service-side function that takes an order and puts it in the kitchen, the channel label on the kitchen card, the ticket
and the counter list, an alarm for what needs a person, and report numbers. **No platform is connected**, nothing records a
platform payment, nothing issues a fiscal receipt or calls a fiscal adapter, no platform is contacted, nothing is
scraped, and no till token can set its own prices. Phases B to D (payment and receipt, settlement matching, the Wolt and
Glovo adapters) are not built; they wait on the answers in section 9 of the review.

## The rule: an accepted order is never lost

`external_order_ingest(venue, order)` (service role only, `supabase/migrations/20261228000100_delivery_intake.sql`) writes
the row first. Then it tries to make the kitchen order. Where the kitchen order would be refused (a dish sold out or short
of stock, a menu-only restaurant, a stale session, five orders in a minute, a database error) the order is **still made**
and the row says why, with an alarm. The only rows with no kitchen order are those with **no dish the menu knows**
(`needs_mapping`) and lines that could not be read (`invalid_lines`); the counter list shows them with what to do.

| Row state | Meaning |
| --- | --- |
| `received` | stored, kitchen step not yet run (a moment) |
| `scheduled` | an order for later; the kitchen gets it at the pick-up time minus the prep time |
| `ordered_in_kitchen` / `ready` | in the kitchen / the kitchen marked it ready |
| `handed_over` | staff recorded that the courier has the bag (nothing else) |
| `needs_attention` | in the kitchen, with a reason and an alarm: `unavailable`, `menu_only`, `unmapped_lines`, `kitchen_failed`, `changed_by_platform`, `cancelled_by_platform`, `cancelled_after_handover` |
| `needs_mapping` | no line matches a dish of the restaurant: no kitchen order until a person matches one |
| `cancelled_by_platform` / `cancelled` | the platform's cancel (the kitchen order is left as it was) / the kitchen's own cancel |

A redelivery is never a second order: the natural key is `(venue, channel, platform order id)` and does not expire. A newer
`version` is applied monotonically (a cancel is final, a stale update is ignored, a changed line list after the order
arrived raises `changed_by_platform`). Dishes are matched **by a person** (`staff_external_map_item`), by the platform's
dish id, never by name.

## The flag, and the three triggers that honour it

Three existing functions refuse an order. They now also check `external_intake_on()`:

| Function (owner) | Under the flag | Without it |
| --- | --- | --- |
| `refuse_when_menu_only` (baseline) | does not refuse | unchanged |
| `enforce_order_limits` (baseline) | no session or rate limit | unchanged |
| `take_menu_item_stock` (D) | takes what is there, never below 0, closes the dish at 0 | unchanged, still `Unavailable: <dish>` |

The flag is the setting `tirumi.external_intake`, set per transaction by `external_intake_enter()`, and its value must be
`md5(secret || ':' || txid)`. The secret is a row in `external_intake_secret` that no role but `service_role` can read;
`external_intake_*` and the intake functions are granted to `service_role` only. A guest, a member of staff or a till token
cannot read the secret, cannot call the functions, and writing the setting name with any other value does nothing
(`supabase/tests/i6-delivery.test.ts`, "the refusing triggers"). `connector_post_order` (the till API) never sets it.

## Money: owed, not collected

A platform collects the guest's payment as the restaurant's agent and pays out later, net. The row stores
`items_minor` (lines at the platform's prices), `merchant_discount_minor` (your own discounts), `owed_minor` (the first
less the second: what the **platform owes** for the products) and, for information only, the platform's fee, tip and its
own discount. Only a platform channel (Wolt, Glovo, Korpa, Zapp) owes anything; a phone order shows an order total.
Reports say "Owed by platforms (not collected)" and never "paid" or "collected"; settlements are not tracked.

## Personal data

A display name; a phone number and an address only when the restaurant delivers the order itself. The platform's payload
copy has name, phone, address, courier and company stripped. Events and audit rows carry none of it. The 90-day retention
sweep (`legal_retention_sweep`, one more block) clears name, phone, address and payload of intake rows. Platform guests never
enter the guest list, loyalty or marketing.

## What changed outside this feature

* **Replaced functions** (each starts from the original body; only the named change): `feature_switches` (+ `delivery`),
  `feature_switch_state` (+ a `delivery` usage branch for the Features page), `legal_retention_sweep` (+ intake rows),
  `reports_channels` (a third channel, `delivery`), `reports_exceptions`, `reports_tables`, `reports_accountant`
  (a delivery check is channel `delivery`, and is no longer counted as a table's), `till_sync_orders` (see below), and the
  three triggers above.
* **`till_sync_orders`**: it wrote `pos_terminal` on `orders.payment_method` for every method that was not cash, terminal or
  online card, so a transfer, a voucher or a sale on account showed in the old reports and badges as a card-terminal sale.
  The label now names the real method (`orders_payment_method_check` allows `bank_transfer`, `voucher`, `on_account`) and
  `PaymentBadge` says them.
* **Fiscal adapters**: Croatia (`hr-cis.ts`) and Serbia (`suf-invoice.ts`) refuse a payment method that has no code
  (`on_account`, a method not known yet) with a clear, non-retryable error before anything is signed or sent. They coded it
  `O` / `Other` by default. Tring already refused. Mapped methods are coded as before.
* **Feature switch** `delivery` (off by default, Admin → Setup → Features). `venue_features_feature_check` and
  `src/contracts/audit.ts` list it.
* **Casa Demo** has the switch on and two sample orders (Wolt in the kitchen, Glovo needing attention) so the screens can be shown.
* **pg_cron** `tirumi-external-release` (every minute) releases scheduled orders; also in `scripts/provision/schedule.sql`.

## Screens

* Kitchen card and ticket: `WOLT #4F2A Frank L 20:00` (`PHONE`, `GLOVO`, `KORPA`, `ZAPP`; `DELIVERY` for another channel)
  instead of "Table 0" or PICKUP: `src/features/delivery/kitchen.tsx`, `ticket-layout.ts`, `ticket-order.ts`, `ticket-export.ts`.
  PHONE and DELIVERY are translated on the card (en, bs, ar); the printed ticket is English like the rest of it.
* Counter list `/waiter/delivery` (and Admin → Service → Delivery orders): one group per channel, what needs a person first,
  "Got it" (acknowledge), "Send to the kitchen" (retry), "Handed to the courier", matching a platform dish to a dish.
* Alarm: `staff.print-alert` slot, above the kitchen display, the waiter's phone and the admin; rings the existing tone once,
  repeats every 75 seconds while any row is unanswered.
* Reports → Take-away vs table: a Delivery channel, and "Delivery by channel" with "Owed by platforms (not collected)".

## Known gaps (not phase A)

* The print-failure alert still says "Pickup order … did not print" for a delivery order (its code is shown).
* No source of orders: only the intake function (service role) and the Casa Demo seed create them.

## Blocked on the review's section 9 (for Kerim)

1. The fiscal moment for a platform-prepaid order, and the payment code, per jurisdiction (accountant, then the tax
   administrations in writing). Blocks phase B (handover with a payment and a receipt).
2. The VAT base when the platform funds a discount (accountant). Blocks phase B reports.
3. Platform account managers' view on persist-first and accept-inline, only after Kerim approves any contact. Blocks phase D.
4. Wolt integrator terms, Glovo API terms and fees, the semantics of Wolt's replace and refund calls (not public). Blocks phase D.
5. The official text of FBiH 9/26 and its bylaws (only a law-firm copy was read). Blocks phase B in FBiH.
6. Processor terms that name platform orders, lawyer-reviewed. Blocks any live intake.

## Tests

`supabase/tests/i6-delivery.test.ts` (intake, redelivery, versions, every refusal path stores the order, the flag, mapping,
counter list, 90 days, reports, switch, legacy payment label), `supabase/tests/i6-delivery-demo-seed.test.ts`,
`src/features/delivery/*.test.ts(x)` (model, words in three languages, ticket line, screens, fiscal refusal),
`e2e/i6-delivery.spec.ts` (`DELIVERY_SHOTS=<folder>` writes the review pictures).
