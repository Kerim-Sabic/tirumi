# Print safety: no kitchen or bar ticket is lost silently

At the pilot café a kitchen printer failure lost tickets without anyone knowing. This is what tirumi does now, and how a
ticket gets from an order to paper. It extends [printing.md](printing.md) (what to buy and how to connect it) and
[kitchen-and-printing.md](kitchen-and-printing.md) (the ticket lifecycle). Migration `20261224000100_print_safety.sql`;
code in `src/features/print-safety/`.

**Status 2026-12-01: built and tested against the database and the screens. Not tried on a real printer** (see the last section).

---

## 1. How a ticket goes from an order to paper (before and after this change)

```
guest or waiter places an order
  └─ guest_place_order / staff_place_order / the connector's order.post / a held order a waiter confirms
       └─ enqueue_station_tickets(order)            one row per station in order_ticket_events:  kitchen, bar
            (INSERT ... ON CONFLICT (order_id, ticket_type))      status 'queued', payload = the order as it was
            └─ [new] BEFORE INSERT trigger zz_print_hold: a station with a batching window holds the new ticket
                     (hold_until, batch_id) so the orders of one window travel together

a network printer polls every ~5 s   (Star CloudPRNT / Epson Server Direct Print: supabase/functions/cloudprnt)
  ├─ print_checkin(token)      [new]  heartbeat (printers.last_seen_at), then a sweep of the restaurant's whole queue (section 3)
  │                                    and "a printer that was silent has come back" (section 3, step 5)
  ├─ print_claim(token)        [new]  the next ticket this printer may have: its station's, or one moved to it as the fallback;
  │                                    not held, not waiting out a retry delay; plus every ticket of its batch  -> status 'claimed'
  ├─ the edge function renders the order(s) live from the database (ticket-layout.ts; print-batch.ts for a batch) and answers
  └─ print_report(token, ok)   [new]  the printer's own confirmation: 'printed' (print_verified) or 'failed' (+ its error text)

a kitchen tablet that prints (Bluetooth / USB / the browser's print dialog), only for a station no online network printer covers
  ├─ claim_ticket_print(order, device)   FROZEN: claimed by whoever asks first; the other loses
  └─ report_ticket_print(order, ok)      'printed' (unverified unless the device can answer) or 'failed'
       [new] a BEFORE UPDATE trigger (zy_print_track) makes a claim lose while the ticket is held for its batch or waits out a retry

staff screens
  ├─ kitchen board: "Did not print" + Reprint on the card;  Admin -> Printing -> Print queue: Retry   (requeue_ticket_print, unchanged)
  └─ [new] the persistent alert on every staff screen, the admin page, the dashboard count (sections 4 to 6)
```

The ticket table is `order_ticket_events`, one row per (order, station); its `status` is `queued → claimed → printed`, or `failed`, or
`cancelled`. "Sent" in this document is `claimed`: the printer or tablet has the ticket and has not yet said what happened.

### What was missing (and lost the tickets)

| Gap | What happened |
|---|---|
| A printer that dies cannot report itself | Its tickets stayed `queued`. Only an open kitchen screen showed "offline"; nobody was told. After 60 minutes the queue stopped offering them at all, so they aged out without a trace. |
| A ticket sent and never confirmed | Noticed only when the same printer came back, or by a kitchen screen's own sweep. |
| A failure was never retried or moved | A failed ticket waited for a person to find it on the board. |
| Nobody off the kitchen screen was told | No waiter or manager notice. |
| No batching, no count, no audit | Five orders in a minute meant five strips of paper; a failure left no audit row. |

## 2. Tracked states

| State | Meaning |
|---|---|
| `queued` | Waiting for a printer: held for its batching window, waiting out a retry delay, or just waiting its turn. |
| `claimed` ("sent") | A printer or tablet has it. If it does not confirm within the station's wait (default 90 s) it is treated as failed. |
| `printed` | Confirmed. `print_verified` says whether the printer itself confirmed (network printers do) or the bytes were only written to a device that cannot be asked. |
| `failed` | Did not print, or may not have. `failure_kind` says which (next table). |
| `cancelled` | The order was cancelled. |

`failure_kind` decides what may happen next, because **a ticket is never printed twice without a person asking**:

| `failure_kind` | What happened | Retried or moved on its own? |
|---|---|---|
| `printer_error` | The printer said it did not print (paper out, cover open, a bad format). | Yes: retried on the same printer, then moved to the fallback. |
| `no_printer` | No printer for the station was online; nothing was sent. | Yes: moved to the fallback at once if one is online; sent again when the printer comes back. |
| `no_ack` | Sent, and never confirmed. **It may have printed.** | **Never.** It raises the alert: "look before you reprint". |

## 3. What happens when a printer dies, step by step

1. **It stops polling.** `printers.last_seen_at` stops moving. After 60 seconds it is **offline** (Admin -> Print safety, the kitchen display's printer pill, and a notice on every staff screen: "Kitchen printer is offline. Tickets go to Bar printer." or "...Tickets wait; you will be told if one does not print.").
2. **Something notices.** A dead printer cannot report itself, so the *others* do: every poll of any printer of the restaurant, every read of the print state by an open staff screen (every 20 seconds, and on every ticket change), and a pg_cron job every minute run `print_sweep`. The first of them to run after the wait does this:
3. **A ticket it had taken and never confirmed** fails after the station's wait (default 90 s) as `no_ack`: an alert, no automatic retry.
4. **A ticket waiting for it** fails after the same wait as `no_printer`. The failure engine (`print_handle_failure`) then:
   1. if the station has a **fallback printer** that is online, moves the ticket there once (`route_printer_id`, `fallback_used`); the dead printer is never offered it again; an audit row `ticket.print_rerouted` is written; nobody is bothered;
   2. otherwise opens **one alert** for the ticket (`print_failures`), with an audit row `ticket.print_failed` and a `print.failed` event.
5. **The alert is loud and stays.** On the kitchen display, every waiter's phone and the admin, in the device's language: **"Ticket for table 5 did not print: Reprint / Mark handled"**. The existing three-beep call tone sounds once for a new one and again every 75 seconds while any is open (a muted phone stays silent but still buzzes); the phone also gets a lock-screen alert (the table's waiter and the admins' phones, once). It does not go away until somebody acts.
6. **A person acts.** *Reprint* queues the ticket again (idempotent, section 5). *Mark handled* closes the alert (they cooked from the screen, or looked and it had printed); the ticket stays as it was.
7. **The printer comes back.** Its first poll after the silence sends it the `no_printer` tickets it never received (those still open and younger than 20 minutes, for orders still being made), and they print once. When a ticket prints, its alert closes by itself (`print.recovered`).

A printer that **reports a failure** (paper out) takes a different road: the ticket is retried after 15 s, then 45 s (the station's *retries*, 2 by default), then moved to the fallback, then the alert. A tablet's failure report is treated the same way.

A restaurant that prints with a **tablet only** (no network printer) has no "printer offline" to notice. Its tickets are still never lost silently: a ticket nobody picked up within five waits (7.5 minutes by default) fails and raises the alert.

## 4. Settings (Admin -> Setup -> Print safety)

Per station (Kitchen, Bar); stored in `print_station_settings`; changed with `print_save_station` (admins; idempotent; audited as `print.settings_changed`).

| Setting | Default | Range | Meaning |
|---|---|---|---|
| Fallback printer | none | any enabled printer of the restaurant | Where a ticket goes once, when its printer cannot print it. None: the alert only. |
| Batching window | 0 = off | 0 to 60 s | Orders for the station that arrive within the window (counted from the first) print as **one ticket**. The board shows them at once; only the paper waits. |
| Wait for the printer to confirm | 90 s | 30 to 600 s | A ticket sent and not confirmed in this time counts as failed. |
| Retries before the fallback | 2 | 0 to 5 | Only for a failure the printer itself reported (15 s, 45 s, 135 s...). |

**Batching** works on network printers. A batch is one job: one strip with the header once, a band "3 ORDERS TOGETHER", then each order
exactly as it prints alone, divided by "ORDER 2 OF 3"; the printer confirms or fails the whole job; a failed batch is retried together.
A tablet printer prints each ticket by itself once the window ends. A reprint never waits for a window.

The page also lists every printer (online or offline, last seen, last print, failures today, tickets waiting) with **Print test page**,
and what needs attention.

## 5. Reprint, and "Mark handled"

* `print_reprint(ticket, idempotency_key)`: staff of the restaurant only. The same key answers the same without queuing again. A ticket **already on its way** (`queued` or `claimed`) is not queued a second time, whoever asks. A ticket that has printed prints again only because a person asked: it carries the REPRINT band with the original time, as before. A reprint goes at once (no window, no delay, the station's own printer).
* `print_failure_handle(failure, idempotency_key)`: closes the alert; audited as `print.failure_handled`.
* The older buttons (the board's *Reprint*, Admin -> Printing -> *Retry*, `requeue_ticket_print`) still work and are treated as a reprint.

## 6. Where staff see it

| Where | What |
|---|---|
| Kitchen display, waiter's phone, admin (slot `staff.print-alert`) | The persistent alert, the offline notice, the sound. Nothing is drawn while all is well. |
| Lock screen (notify-staff, source `print_failures`) | "Ticket did not print · Table 5 · #047" (a take-away order, with no table, reads "Ticket did not print · #052"): the table's waiter (or the waiters on shift) and the admin phones that have reservation alerts on, once. English, with a longer buzz. |
| Admin -> Setup -> Print safety | Health, settings, what needs attention. |
| Admin dashboard (slot `admin.dashboard.cards`) | "Tickets that did not print today": the count, red while some still need a person. |
| Audit log and events | `ticket.print_failed`, `ticket.print_rerouted`, `ticket.print_recovered`, `ticket.reprint_requested`, `print.failure_handled`, `print.printer_back`, `print.settings_changed`; events `print.failed`, `print.reprinted`, `print.recovered` (the outbox, for tills and webhooks). |

Staff screens are English by default; the print-safety words follow the device's language: English, Bosnian (standard, ijekavian) and
Arabic (right to left) (`strings.ts`). The lock-screen text is English.

### Take-away (pickup) orders

A take-away order (`src/features/pickup`) sits on the restaurant's hidden take-away table (table number 0 or below, `tables.is_takeaway`) and is
held until its fire time; when it is released it has its kitchen ticket like any other. Every print path shows it the same way:

```
          PICKUP 12:30 Amra          <- double size; "PICKUP ASAP 12:25 Kenan" for as soon as possible
              #047   12:11
```

* **Network printers** (`cloudprnt`): the endpoint reads the live order with its `pickup_orders` row (`_shared/ticket-order.ts`, a pure mapper that is unit-tested) and the shared layout prints PICKUP, the time on the restaurant's clock and the guest's name. A batched strip (`print-batch.ts`) keeps each order's own block, so a table order and a pickup order can share one strip. A reprint, and a ticket moved to the fallback printer, are rendered by the same endpoint, so they are the same.
* **The browser and tablet path** (`ticket-export.ts`, the kitchen display) already did this (Pickup, `kitchen-pickups.ts`).
* **No path prints "TABLE 0".** The shared layout (`ticket-layout.ts`) prints PICKUP for any table number of 0 or below, even when a guest's details cannot be read (the name is cleared by the 90-day retention job; a missing row leaves "PICKUP" alone).
* **Print safety applies as to any ticket**: tracked, retried, moved to the fallback, reprinted once. The alert names the order: **"Pickup order 047 (Amra, 12:30) did not print"** (with ASAP before the time of an as-soon-as-possible order), on the kitchen display, the waiter's phone, the admin and the lock screen, in English, Bosnian and Arabic. The details are read from Pickup's table by a trigger when the alert opens (`20261224000200_print_safety_pickup.sql`), and `print_state()` returns them.

## 7. Casa Demo

The demo control's **"The bar printer goes offline"** unplugs the simulated bar printer for 100 seconds and sends a table's drinks order to
it. The bar printer shows offline at once; 30 seconds later the ticket fails and the alert appears on the kitchen display, the waiter screen
and the admin; when the printer returns it prints by itself and the alert closes. Press *Reprint* meanwhile to see it queue (and fail again
while the printer is still away). The demo sets the bar's wait to 30 seconds for this.

## 8. Tests

* `supabase/tests/i3-print.test.ts` (31, real PostgreSQL): failure detected on timeout, retry then fallback then alert, no automatic retry of an unconfirmed ticket, a silent printer, tablets-only backstop, a printer coming back, idempotent reprint, wrong restaurant, permission denied, batching inside and outside the window, the screens' state, audit and events.
* `src/features/print-safety/*.test.*` (model, words in three languages, batch ticket, lock-screen alert, components, the demo scenario end to end).
* `e2e/i3-print.spec.ts` (kitchen display, waiter phone, admin, dashboard, languages) and `e2e/i3-print-shots.spec.ts` (screenshots).
* `supabase/tests/cloud-printers.test.ts` and `print-reliability.test.ts` now set `max_retries 0` in their seeds: they test the report and claim mechanics, and a reported failure is otherwise retried.

## 9. What needs a real printer to confirm

None of this has run against a real Star or Epson printer.

1. That a printer **confirms** each job promptly (Star: the DELETE with a 2xx code; Epson: SetResponse), so that 90 seconds is a generous wait. Time it on the first printer and set the station's wait accordingly.
2. What a printer sends when **paper runs out or the cover opens mid-job**: whether it reports a failure (`printer_error`, retried then moved) or goes quiet (`no_ack`, alert). Pull the paper mid-service, as [kitchen-and-printing.md](kitchen-and-printing.md) section 6 says.
3. That a printer **unplugged mid-job** shows as `no_ack` after the wait and as offline after a minute, and that a job it took may or may not have printed (the alert says so).
4. That a **batch** prints as one strip and the printer confirms it as one job; a batch of several orders on 58 mm paper.
5. That the fallback printer, with a different paper width, prints the other station's ticket legibly (the ticket is laid out per printer's paper width).
6. The **lock-screen alert**: needs the VAPID keys and a phone with alerts on (`npm run vapid:keys`; Admin phones are the ones that switched on "Alert this phone" in Admin -> Reservations).

## 10. Files

| | |
|---|---|
| `supabase/migrations/20261224000100_print_safety.sql` | tables, columns, triggers, the sweep, the failure engine, `print_checkin/claim/report`, the staff RPCs, the cron job. It also extends the `domain_events` type CHECK and replaces F's `connector_event_types()` (a plain list) with the same list plus `print.failed`, `print.reprinted`, `print.recovered`, appended at the end (agreed with the lead). |
| `src/contracts/events.ts`, `docs/connectors/pos-api.md`, `pos-api.openapi.yaml`, `scripts/provision/schedule.sql` | the three event types and the `tirumi-print-sweep` job, named where the contracts and the provisioning script list them |
| `supabase/functions/cloudprnt/index.ts`, `_shared/cloud-print.ts`, `_shared/print-batch.ts` | the printers' endpoint now calls the `print_*` functions and prints a batch as one ticket |
| `supabase/functions/notify-staff/index.ts`, `_shared/notify-staff.ts`, `_shared/print-alert.ts`, `public/sw-push.js` | the lock-screen alert |
| `src/features/print-safety/` | the alert, the admin page, the dashboard card, the words |
| `src/demo/seed/printers.ts`, `src/demo/ui/DemoControl.tsx` | the demo's outage |
