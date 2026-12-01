# Working through an internet drop (staff screens)

**Status:** built on branch `i4/offline` (2026-11-30). Replaces the line "offline queue (phase 2)" in
[architecture/phase1.md](architecture/phase1.md) section 3E and the risk "Till sold before it is
complete" in 5.2: the waiter phone, the kitchen and bar display and the till keep working through a
drop of a few minutes, and nothing a member of staff tapped is lost, sent twice or counted twice.

**The promise, in one sentence:** during an outage staff keep tapping; every tap that changes
something is kept on the device, marked on screen as "waiting", and sent in the order it was tapped
when the connection is back; the server applies each one exactly once, and anything it refuses (a
dish sold out meanwhile, a table freed by someone else, a payment that would pay twice) comes back
as a line the staff member sees and settles.

Café Wi-Fi and mobile data drop several times a night. The design target is a 1 to 10 minute
outage in the middle of service, with a reload or a phone restart inside it.

---

## 1. Scope, by risk

| Screen | Works offline (kept and sent later) | Stays online-only | Why it stays online |
|---|---|---|---|
| **Waiter phone** | Send a round (order pad); open a free table and send its first round in one go; another round (from the table's last round as this phone last saw it); send the guests' cart; "I'm going" and "Done" on calls and bill requests; mark an order served | The old "Paid" settle on the home screen (`record_table_payment`), take a table, free a table, covers, confirm or reject a held order | The settle path has no idempotency key (the pay sheet does: use it); freeing a table must see the bill the server holds; a held order is a question only the server can answer |
| **Kitchen and bar display** | Start, ready and served (tap or bump bar); undo of a bump that is still waiting on this device (it is simply taken out of the queue); sold out (86) and back on; stock steps | Void (cancel) an order; undo of a bump the server already has; reprint | Void is a manager's money decision; the server time-boxes undo (`kitchen_undo_seconds`); printing has its own resilience (docs/print-safety.md) and is not duplicated here |
| **Till** (`/till`) | Record a **cash** payment (everything, by item, by guest, equally or an amount; with tip and the fiscal device's receipt number where the venue requires one); void lines with a reason; discount with a reason; open a table and add lines (through the order pad, the same queue) | Card terminal, bank transfer, voucher and on-account payments; void a payment; refund; remove a discount; move or merge; free the table; shift open/close, cash in/out, X and Z reports, day close, accounting export | A card payment is only real once the terminal approved it, and the terminal needs its own connection; the rest are corrections, money movements or reports that must read the server's ledger |
| **Guest phone** | Nothing is ordered offline | Ordering, paying, calling | A guest's order must reach the kitchen or the guest must know it did not: the existing band tells them they are offline, that the order stays on their phone, and that they can tell it to the waiter |

**Fiscal receipts stay online-only.** tirumi never issues or requests a fiscal receipt offline:

- In FBiH and Brčko (manual mode) the sale is rung up on the venue's certified fiscal device, which
  works without the internet; the till asks for that device's receipt number exactly as it does
  online, and the payment carries it when it is sent.
- Where a fiscal adapter is switched on (`fiscal.*`, Croatia, Serbia, Republika Srpska), the
  receipt is requested by F's dispatcher from the `payment.recorded` event, and that event exists
  only once the payment reached the server. A payment recorded offline is therefore fiscalised
  after the sync. The pay sheet says so while offline, beside the cash choice (so a short till
  screen still shows it): "The fiscal receipt is issued once the payment is recorded, after the
  sync." In FBiH and Brčko it says "Ring the sale up on the fiscal device as usual: it works
  without the internet."; with no fiscal path, "Saved on this till. It is recorded when the
  connection is back." The button itself reads "Save 39.60 KM cash · sent when back online".

## 2. The queue (one per device and user)

**Where:** IndexedDB database `tirumi-offline`, store `intents`, on the device. Each intent belongs
to an *owner* (`venue|user id`). Only the owner's intents are sent, as that signed-in user.

**What an intent is:** one user action with everything needed to send it again:

```
{ id: <idempotency key>, owner, kind, args, label, scope, seq, createdAt,
  status: queued | sending | done | conflict | failed, attempts, nextAt, result?, conflict?, notice? }
```

**Exactly once, step by step**

1. **The key is made at the tap.** The idempotency key (a UUIDv4, contract 2.9) is created when the
   member of staff taps, and the intent is written to IndexedDB *before* the first request leaves
   the device (write-ahead). A two-step action (open a table, then send its round) carries both keys
   from the start.
2. **A retry sends the same key.** The server's `idem_begin` returns the stored answer of the first
   attempt (`replayed: true`): one order, one payment, one status change, however often the request
   is repeated. A request whose answer was lost in the outage is the same intent, sent again with
   the same key.
3. **Status `sending` is saved before the request.** A reload, a phone restart or an app update in
   the middle of a request finds the intent still there and sends it again with the same key.
4. **One sender per device.** The Web Locks API (`navigator.locks`, lock `tirumi-offline-queue`)
   lets only one tab replay; a second tab waits. If the server answers `idempotency_in_progress`
   the intent waits and is tried again.
5. **An intent leaves the queue only on an answer.** Success removes it (or keeps it with a notice
   the member of staff must read); a refusal turns it into a *conflict*; a dropped connection leaves
   it queued with the next try scheduled.
6. **A refused intent is never re-sent with a new key by itself.** Only a person, from the conflict
   card ("Send without the sold-out dish", "Record 4.00 instead"), makes a new intent, with a new key.
7. **Kitchen moves are forward-only on the server.** `offline_bump_items` and
   `offline_set_order_status` (migration `20261226000100_offline_replay.sql`) never move a line or an
   order backwards: a "start" replayed after another screen already marked the dish ready is answered
   `already`, not applied (the plain `staff_bump_order_item` would have walked it back inside the
   undo window).

**Order:** intents are sent strictly in the order they were tapped (`seq`). A dropped connection
stops the pass (everything after it waits, so a payment never overtakes the round it pays for); a
refusal does not stop it (the next intent is independent and the server checks it on its own).

**Backoff:** 1 s, 2 s, 4 s, 8 s, 16 s, 30 s, then every 60 s, each ±20 % so ten phones do not knock
at once; immediately when the browser says it is back online, when the screen comes back to the
foreground, and when the member of staff taps "Send now".

**Sign-out:** the sign-out button warns when actions are still waiting ("3 actions have not reached
the server. Signing out deletes them."). Any sign-out (`SIGNED_OUT`) deletes the queue, the read
cache and the offline pass of this device: a shared phone or the bar's tablet keeps nothing of the
last person.

## 3. What the server answers, and what the screen does with it

| Answer | Intent | Shown as | What staff can do |
|---|---|---|---|
| Success | any | removed; "3 actions sent" once all are through | nothing to do |
| Success, price changed | round | "Sent · the check says 25.00, you saw 24.00" | OK (the order is in at the menu's price; a discount at the till if the table was promised the old one) |
| Success, someone was quicker | "I'm going", "Done", kitchen moves | "Marko is already going to table 4" / "already ready" | OK |
| `Unavailable: …` (sold out, D's trigger) | round | "Not sent: Ćevapi is sold out" with the dish | Send without it (new key) · Discard |
| Table freed / check closed | round, payment, void, discount | "Not sent: table 7 was freed" | Open it again and send (round only) · Discard |
| `The check owes only X` (would pay twice) | payment | "Not recorded: the check owes only 4.00 now. Someone else took a payment." | Record X cash instead (new key) · Discard (give the money back) |
| Not allowed (`insufficient_privilege`) | void, discount | "Not allowed: ask a manager" | Discard |
| `idempotency_conflict` | any | "Changed after it was saved" (a bug if it ever shows) | Discard |
| Server error 5 times in a row | any | "Could not be sent" | Try again (same key) · Discard |

Nothing is ever dropped without a person seeing it. A conflict stays until it is resolved or
discarded; a dismissed conflict is written to the console log of the device for support.

## 4. The read cache

Each screen keeps a copy of what it needs to keep working, per owner, in the same IndexedDB
database (store `reads`):

| Screen | Kept | Refreshed |
|---|---|---|
| Order pad | the menu with prices, options and today's dish states (`waiter/menu`, `menu-time/guest`, combos), quick keys, the floor's tables | on every successful load; every 2 min online |
| Table page and pad | the check of each table opened on this phone | every successful load |
| Waiter home | tables, orders, calls and bill requests | every successful load |
| Kitchen and bar display | the open tickets, calls and bill requests | every successful load |
| Till | open checks, each check opened, the till settings and the shift | every successful load |
| Sold-out sheet | the board | every successful load |

What is on screen during an outage is the server's state at the last sync **plus this device's
waiting intents laid over it** (a round waiting to be sent, a line started, a payment taken). Every
such item carries a "Waiting" mark until the server confirms it. The band at the top says
**"Offline: 3 actions waiting · last sync 21:04"**.

On reconnect every screen refetches (the realtime module's reconnect and the polling fallback
already do this); the cache is rewritten from the fresh answers.

The till's "to pay" during an outage is the cached amount minus this device's waiting payments,
voids and discounts (`projectedDue`), so the till never offers to take the same money twice on one
device. Two devices taking the same money is caught by the server (`record_payment` refuses to pay
more than is owed) and shown as a conflict on the second one.

## 5. The app shell (service worker)

The PWA (vite-plugin-pwa, `registerType: 'prompt'`, applied at safe moments by
`src/lib/app-update.ts`) precaches the app's code, styles and fonts. Until now navigations to
`/waiter…` and `/kitchen…` were left to the network (`navigateFallbackDenylist`), so a reload during
an outage showed the browser's "no internet" page. They now get the cached app shell like every
other app address; only the admin (`/admin`, its own `manager-shell.html`) and the pack's download
pages (`/waiter-app/`, `/kitchen-app/`, `/manager-app/`, `/apps/`) stay network-only. `/till` was
never on the list. The admin's till (`/admin/till`) is therefore not available after a reload
offline: the bar's till runs at `/till`.

No API response is cached by the service worker beyond what it already did (the guest menu data,
NetworkFirst); everything staff screens need offline goes through the read cache above.

**Staff gate offline:** `StaffGate` asks the server whether the account is staff. During an outage
it lets a member of staff in when this device has an *offline pass*: a record written at the last
successful check (same user, less than 12 hours old). The pass is deleted at sign-out.

## 6. What it does not do

- It does not make the guest app order offline.
- It does not invent server state: a table opened offline has no number on its check until the
  server answers; the kitchen does not see a round until it is sent (the waiter is told "Waiting:
  the kitchen gets it when the connection is back").
- It does not print kitchen tickets for rounds still on the phone. A round reaches the printers
  when it reaches the server (print safety takes over from there).
- It does not keep more than about 12 hours of cached reads or replay an intent older than 24 hours
  without a person confirming it ("Saved 26 hours ago: send it now?").

## 7. Files

- `supabase/migrations/20261226000100_offline_replay.sql`: `offline_bump_items`,
  `offline_set_order_status`, `offline_alert` (keyed, forward-only wrappers; nothing replaced).
- `src/features/offline/`: `model.ts` (pure rules), `store.ts` (IndexedDB), `queue.ts` (the engine),
  `senders.ts` (one sender per intent kind), `read-cache.ts`, `runtime.ts` (owner, sign-out, hooks),
  `OfflineBand.tsx`, `OfflineSheet.tsx`, `WaitingMark.tsx`, `strings.ts`.
- Screens wired: `src/features/waiter/` (pad, table page, table picker), `src/pages/WaiterDashboard.tsx`,
  `src/pages/KitchenDisplay.tsx`, `src/features/menu-time/sold-out-data.ts`, `src/features/till/`
  (screen, check panel, pay sheet), `src/components/auth/StaffGate.tsx`, `vite.config.ts`.

## 8. How it is proved

- SQL (`supabase/tests/i4-offline.test.ts`): for every RPC used offline, the same key twice has one
  effect and the same key with a different request raises `idempotency_conflict`; the kitchen
  wrappers never move backwards.
- Unit (`src/features/offline/*.test.ts`): order, backoff, reload survival, a lost answer replayed
  with the same key, conflicts, sign-out wipe, one sender per device.
- Components: the band's states and the per-item marks.
- Browser (`e2e/i4-offline.spec.ts`, real PGlite backend behind Playwright's interception,
  `context.setOffline`): the waiter pad, the kitchen display and the till go offline mid-service,
  queue, reload, come back, and the database is checked for exactly one order, one payment and one
  status change; a dish sold out during the outage comes back as a conflict.
- Not in the offline demo: the demo's database runs inside the page, so there is no server
  connection to lose and an outage cannot be staged there honestly. The outage is shown in the
  fixture build instead (the browser test above, and screenshots of each offline state).
