# The tirumi open POS API

**Status:** phase 1, 2026-11-30. Machine-readable twins: [`pos-api.openapi.yaml`](pos-api.openapi.yaml) (HTTP calls and webhooks, OpenAPI 3.1) and [`pos-api.asyncapi.yaml`](pos-api.asyncapi.yaml) (the venue agent's WebSocket, AsyncAPI 3.0). Architecture: [`../architecture/phase1.md`](../architecture/phase1.md) sections 2.8, 2.9 and 3F.

tirumi takes orders at the table (guests' phones, waiters' phones), runs the kitchen display, and records payments. A restaurant usually also has a till. This API lets **any till vendor** connect to tirumi once, so every restaurant on that till can use both:

- **tirumi to the till:** every order, payment, void and day close arrives at the till as a signed webhook (cloud tills), or over the venue agent's WebSocket (tills on a PC in the restaurant).
- **the till to tirumi:** the till opens a table's check, reads it, posts a round to the kitchen, maps its items to tirumi's menu, and reports the receipt number its certified fiscal device printed.

Nothing here makes tirumi a fiscal device. In the Federation of BiH and in Brčko District the receipt always comes from the restaurant's own certified device; tirumi records its number. See [Fiscal receipts](#fiscal-receipts).

---

## 1. Getting connected

1. In **Admin → Connections**, a manager adds a till: a name and the till's webhook address (https only).
2. tirumi shows two values **once**: the **connection token** (the till sends it as `Authorization: Bearer …`) and the **webhook signing secret** (the till uses it to check `X-Tirumi-Signature`). tirumi keeps only a fingerprint of the token and the secret in its vault. "New token" makes a new one and the old one stops working.
3. The manager switches the connection on, and switches **Open POS API** on for the restaurant.

A till on a PC in the restaurant can skip webhooks: the manager adds a **venue agent** instead and the till talks to the agent (section 5).

## 2. Calls from the till (HTTP)

Base address: `https://<project>.supabase.co/functions/v1/connector-api`

| Rule | What it means |
|---|---|
| `Authorization: Bearer <connection token>` | On every call. A wrong or switched-off token is `401`. |
| `Idempotency-Key: <uuid>` | On every write. One key per intent (one round, one receipt), **kept across retries**. The same key with the same body returns the first answer (with `"replayed": true`); the same key with another body is `409 idempotency_conflict`. Keys are kept 7 days. |
| Money | Integers in minor units (`1850` = 18.50) and an ISO 4217 `currency`. Never floats. |
| Errors | `{"error": {"code", "message"}}`: `400` missing key or bad JSON, `401` token, `403` the restaurant switched the API off, `404` unknown check or item, `409` key conflict, still in progress, or **`unavailable`** (a dish is sold out), `422` invalid input, `500` ours (retry with the same key). |

### 2.1 `check.open` — `POST /v1/checks`

```json
{ "table_number": 8, "covers": 2 }
```
Returns `{ "check_id": "…", "table_number": 8, "opened": true }`. If the table already has an open check, that one is returned with `"opened": false`. A new check emits `check.opened` with `opened_by: "till"`.

### 2.2 `check.get` — `GET /v1/checks/{check_ref}`

`check_ref` is a check id or `table:<number>` (the table's open check). Returns the check: orders and lines (with options, voided quantities, who added them), payments, and `gross_minor`, `adjustments_minor`, `paid_minor`, `due_minor`, `currency`.

### 2.3 `order.post` — `POST /v1/orders`

```json
{
  "check_ref": "table:7",
  "items": [
    { "menu_item_id": "c0ffee00-…", "quantity": 2, "notes": "no onion", "guest_label": "Seat 2",
      "modifiers": [{ "option_id": "…" }], "client_line_id": "…" },
    { "external_id": "PLU-12", "quantity": 1 }
  ]
}
```
A line names a tirumi `menu_item_id`, or the till's own `external_id` once mapped with `menu.sync`. tirumi prices the round from its own menu (options included), refuses items that are sold out or not on this restaurant's menu, opens the table's check if there is none, sends the round to the kitchen display (unless the connection's `send_to_kitchen` is `false`), and emits `order.placed` with `added_via: "connector"`. Answer `201`: `{ "order_id", "order_code", "check_id", "total_minor", "currency", "sent_to_kitchen" }`.

**Sold-out dishes.** If a dish in the round is sold out (its portions are used up, or it is switched off), the whole round is refused and nothing is saved: `409` with `"error": {"code": "unavailable", "message": "Unavailable: House Burger", "item_ids": ["…"], "retryable": false}`. `item_ids` names the dishes to take off the round. The till must not send the same round again: it removes those dishes and sends a new round. The refused attempt did not use its Idempotency-Key, so the corrected round may reuse it. tirumi prices the round from its own menu (options included), refuses items that are sold out or not on this restaurant's menu, opens the table's check if there is none, sends the round to the kitchen display (unless the connection's `send_to_kitchen` is `false`), and emits `order.placed` with `added_via: "connector"`. Answer `201`: `{ "order_id", "order_code", "check_id", "total_minor", "currency", "sent_to_kitchen" }`.

### 2.4 `menu.sync` — `POST /v1/menu/sync`

```json
{ "items": [ { "external_id": "PLU-11", "name": "House Burger", "price_minor": 1900, "available": true, "gtin": "…", "menu_item_id": null } ] }
```
tirumi maps each item to its menu by `menu_item_id` or the exact name and keeps the map for `order.post`. **Nothing on tirumi's menu changes**: the answer lists `unmatched` items and `price_differences` for a person to review. Up to 5,000 items per call.

### 2.5 `fiscal.confirmed` — `POST /v1/payments/{payment_id}/fiscal`

```json
{ "receipt_number": "BF-0091" }
```
The till reports the number its certified fiscal device printed for a tirumi payment (the `id` of a `payment.recorded` event). tirumi stores it on the payment and emits `fiscal.issued` (adapter `manual`). A payment that already has a different number is `409`.

## 3. Events to the till (webhooks)

### 3.1 The envelope

Every event, whatever its type, arrives as:

```json
{
  "event_id": "8c1e…",            // unique; use it to drop duplicates
  "type": "payment.recorded",
  "version": 1,
  "venue_id": "a500…",
  "occurred_at": "2026-12-04T19:02:11.000Z",
  "idempotency_key": "6f1c…",     // the key of the write that caused it, when there was one
  "aggregate": { "type": "payment", "id": "…" },
  "payload": { }
}
```

### 3.2 Event types

| Type | Payload (money in minor units, `currency` on every money event) |
|---|---|
| `check.opened` | `check_id, table_id, table_number, opened_by ('guest'\|'waiter'\|'till'), covers` |
| `check.closed` | `check_id, gross_minor, adjustments_minor, paid_minor, currency` |
| `order.placed` | `order_id, check_id, order_code, added_via, lines[], total_minor, currency` (each line: `id, menu_item_id, name, quantity, unit_price_minor, line_total_minor, modifiers[], station, notes, guest_label, added_via`) |
| `order.cancelled` | `order_id, check_id, reason` |
| `line.voided` | `order_item_id, order_id, check_id, quantity, amount_minor, reason, by` |
| `adjustment.applied`, `adjustment.voided` | `adjustment_id, check_id, order_item_id, kind, amount_minor, reason` |
| `payment.recorded`, `refund.recorded` | the payment: `id, check_id, kind, method, amount_minor, tip_minor, currency, status, fiscal_receipt_number, external_ref, allocations[], created_at` |
| `payment.voided` | `payment_id, reason` |
| `shift.opened`, `shift.closed` | `shift_id, opening_float_minor` / `shift_id, expected_cash_minor, counted_cash_minor` |
| `day.closed` | `business_day, z_number, totals` |
| `menu.changed` | `menu_item_ids[]` (read the items again) |
| `item.availability_changed` | `menu_item_id, available, until, reason ('manual'\|'stock'\|'daypart')` |
| `fiscal.requested`, `fiscal.issued`, `fiscal.failed`, `fiscal.unknown` | `fiscal_document_id, payment_id, adapter`, and `receipt_number` or `error` |
| `guest.joined` | `guest_id, check_id` (never a phone number or a name) |
| `print.failed` | `ticket_id, station ('kitchen'\|'bar'), kind ('printer_error'\|'no_printer'\|'no_ack'), printer, table_number, order_code`: a kitchen or bar ticket needs a person (no guest data) |
| `waitlist.joined`, `waitlist.called`, `waitlist.seated`, `waitlist.left`, `waitlist.no_show` | `entry_id, party_size`, then `source, position` (joined), `again, waited_minutes` (called), `table_number, waited_minutes` (seated), `by, was, waited_minutes` (left), `called_minutes` (no_show): the walk-in queue; never a name, a note or a contact |
| `print.reprinted`, `print.recovered` | `ticket_id, station, previous_status` / `ticket_id, station, fallback`: a person printed it again / it printed after it had failed |

`order.status_changed` is reserved and not sent in phase 1. A connection can subscribe to a subset of types; by default it gets all of them. Guests' consent records never leave tirumi as events.

### 3.3 Delivery

- One `POST` per event to the connection's address, `Content-Type: application/json`, with headers `X-Tirumi-Signature`, `X-Tirumi-Event-Id`, `X-Tirumi-Event-Type`, `X-Tirumi-Delivery-Id`, `X-Tirumi-Attempt` and `Idempotency-Key` (= `event_id`).
- **Any 2xx** within 10 seconds is accepted. Anything else is tried again after 30 s, 1, 2, 4, 8, 16, 32, 64, 128 and 256 minutes and then every 6 hours, **12 attempts** in all (about 14½ hours). After that the event is a **dead letter**: the manager sees it on the dashboard and in Admin → Connections and can send it again.
- Delivery is **at least once** and **not ordered**: drop repeats by `event_id`, and read `occurred_at` and the check (`check.get`) when order matters.
- Redirects are not followed.
- **Webhook addresses.** The address must be `https://`. The dispatcher also refuses, before it sends anything, an address whose host is `localhost` (or `*.localhost`, `*.local`, `*.internal`), a single-label name, or a private, loopback, link-local or unique-local IP literal (127/8, 10/8, 172.16/12, 192.168/16, 169.254/16, 0.0.0.0/8, ::1, fc00::/7, fe80::/10, and the other reserved ranges; the full list is in `supabase/functions/connector-dispatch/target.ts`). A refused address is **not retried**: the event becomes a dead letter at once, with the reason "The webhook address is not a public https address", and the manager changes the address and sends the event again. The database also accepts only `https://` for a webhook, and `http://localhost` only for development.

### 3.4 Verifying a webhook

```
X-Tirumi-Signature: t=1796000000,v1=5f0c…e3
```
`v1` is the lower-case hex HMAC-SHA256 of `"<t>.<raw body>"` with the signing secret. To check it:

1. Read the raw body bytes before parsing JSON.
2. Split the header on `,`; take `t` and every `v1`.
3. Refuse when `|now − t| > 300` seconds (a replay).
4. Compute the HMAC and compare with each `v1` in constant time; any match is enough (two `v1` appear while a secret is being rotated).

```ts
// The reference implementation tirumi itself tests against (supabase/functions/connector-dispatch/signature.ts).
import { verifySignature } from './signature';
const ok = await verifySignature(secret, req.headers.get('X-Tirumi-Signature'), rawBody, Date.now() / 1000);
if (!ok.ok) return new Response(ok.reason, { status: 401 });
```

## 4. What "unknown" means

Every write carries an idempotency key, and an outcome tirumi cannot confirm is a state, **`unknown`**, never something it quietly tries again. This matters most for fiscal receipts: a receipt request that timed out after it was sent may have been printed. tirumi then asks the fiscal system for the status of that same request (`status()`), and if the fiscal system cannot say, a person checks the device's journal and records what they found (Admin → Connections → "Check the device"). A receipt is never requested twice for the same payment while one is pending, unknown or issued; the database enforces it.

## 5. The venue agent (WebSocket)

For tills and fiscal devices on the restaurant's own network. The agent is a small program on the restaurant's PC ([`agent/`](../../agent/README.md)); it dials **out** to `wss://<project>.supabase.co/functions/v1/connector-agent`, so no port is opened at the restaurant.

| Direction | Frame | Meaning |
|---|---|---|
| agent → tirumi | `hello {token, agent_version, protocol: 1}` | First frame, within 10 s. A wrong token closes the socket with `4401`. The token never travels in a URL. |
| tirumi → agent | `welcome {connector_id, venue_id, server_time, protocol}` | Accepted. |
| tirumi → agent | `deliveries {items: [{delivery_id, envelope}]}` | Events (same envelope as webhooks). |
| agent → tirumi | `ack {delivery_ids}` | Received and stored. Unacknowledged events are sent again after 60 s; after 12 sends they become dead letters. |
| tirumi → agent | `fiscal_jobs {jobs: [{document_id, adapter, mode: 'issue'\|'status', request, …}]}` | A receipt to issue (at most once per document) or a status to check. |
| agent → tirumi | `fiscal_result {document_id, mode, result}` | `issued` (with `receipt_number`), `failed` (with `retryable`, and a `category` saying what a person must do) or `unknown`. |
| tirumi → agent | `device_commands {commands: [{command_id, adapter, command: {kind, …}, …}]}` | Device commands that are not receipts: `device_info` (status read), `report` (X, Z, periodic), `cash` (in, out), `duplicate`, `text`, `cancel`, `articles_read`, `articles_write`. A command that changes the device is handed out once and runs at most once. |
| agent → tirumi | `command_result {command_id, result}` | `ok` (with `data`), `failed` (with `retryable`, `category`) or `unknown`. |
| agent → tirumi | `heartbeat {queue_depth}` | Every 30 s. |

Malformed frames get an `error` frame; three close the socket with `4400`. The agent keeps a journal on disk: it writes `started` before calling a fiscal device and `result` after, so after a crash it checks status instead of issuing again. For a Tring receipt it also writes `probe` (the device's own counters) before the receipt command is sent, so an unknown outcome is settled by counting what the device did. A device command is written as `cmd_started` before it runs and `cmd_result` after; one that started without a result is reported `unknown` at the next start and is never run again (`device_info` and `articles_read` change nothing and may be asked again).

## 6. Fiscal receipts

| Jurisdiction (`restaurant_settings.fiscal_jurisdiction`) | Adapter | Runs | Phase 1 |
|---|---|---|---|
| Federation of BiH (`ba-fbih`) | `manual`: staff ring the sale into the certified fiscal device and type its number; or the till reports it (`fiscal.confirmed`) | — | live (no tirumi receipt) |
| Federation of BiH | `ba-fbih-tring`: Tring.Fiscal.Server XML over HTTP on the restaurant's PC ([details and what is unverified](tring-fiscal.md)) | agent | **locked**: for Tring's emulator mode only (`Emulator = True`); cannot be switched on without a Porezna uprava opinion reference on file; never fiscalises real payments; makes no request by itself unless its settings say `auto_request` |
| Brčko District (`ba-brcko`) | `manual` | — | live (no tirumi receipt) |
| Republika Srpska (`ba-srp`) | `ba-srp-ofs`: an approved ESIR + L-PFR device such as OFS P5, local API `127.0.0.1:3566` | agent | not run against a device yet; for the test environment only, locked flag |
| Croatia (`hr`) | `hr-cis`: Porezna uprava's CIS, signed with the restaurant's own certificate (spec v2.7: RSA-SHA256, TLS ≥ 1.2) | cloud | not run against CIS yet; for the CIS test service only, locked flag |
| Serbia (`rs`, ISO code; never Republika Srpska) | `rs-esir-service`: an approved cloud ESIR (for example eFiskalizacija.cloud or FiskalAPI) | cloud | not run against a provider yet; for a sandbox only, locked flag |

- **What has been tested (2026-11-30):** the four automatic adapters are written from the published specifications and pass their tests against simulated responses. None has yet been run against the real test service, sandbox, test device or emulator it is meant for; that needs accounts and a demo certificate (Croatia: the wire details were checked on 2026-11-30 against the v2.7 specification PDF on porezna-uprava.gov.hr: SOAP 1.1 document-literal over UTF-8, the `RacunZahtjev` / `RacunOdgovor` / `Greske` elements, the ZKI (MD5 of an RSA-SHA256 signature), the XML signature methods and the test address `https://cistest.apis-it.hr:8449/FiskalizacijaServiceTest`. The SOAPAction strings are not printed in that specification; they match only a third-party copy of the WSDL, so they remain **unverified** until Porezna's own WSDL package is checked).
- Every automatic adapter sits behind a flag only tirumi can switch (`fiscal.hr`, `fiscal.rs_esir`, `fiscal.ba_srp_ofs`, `fiscal.ba_fbih_tring`), and only for a restaurant in its own jurisdiction. A restaurant manager cannot switch these flags. No pack or demo switches them on.
- In Serbia and Republika Srpska tirumi sends items and payments only; the approved ESIR composes, signs and numbers the receipt.
- In Croatia the restaurant's certificate signs every receipt. The certificate and its key live in the secret store (or on the agent), never in the connection's settings: the database refuses settings with a key that looks like a secret.
- A payment split without items cannot be itemised on a receipt; tirumi records that document as failed with the reason "split by item" and the till asks staff to split by item.
- Legal limits behind this table: `phase1.md` 5.3 and [`website/docs/plans/pos-integration.md`](../../website/docs/plans/pos-integration.md). Not legal advice.

## 7. Running the dispatcher (operators)

- Edge functions: `connector-dispatch` (outbox, every minute), `connector-api` (this API), `connector-agent` (the WebSocket hub). `connector-api` and `connector-agent` are called without a Supabase JWT (the token is checked in the database), so `supabase/config.toml` needs `verify_jwt = false` for both; `connector-dispatch` checks the service key itself.
- The migration schedules `tirumi-connector-dispatch` with pg_cron and pg_net where both exist. It reads the functions' base address and the service key from Vault, named `tirumi_functions_url` and `tirumi_service_key`; until they exist the job does nothing.
- Croatia's test service presents a FINA demo server certificate; the function that calls it must trust FINA's demo CA (a public certificate, given to the function as configuration).
- `CONNECTOR_ALLOW_LOCAL=1` lets the dispatcher call `http://` and local or private webhook addresses. It is for development and tests only and must never be set in production.
- **What the address check does not cover.** It reads the address as text and never resolves a name. A public DNS name that resolves to a private address (for example a name that points at `10.0.0.5`) passes the check. Blocking that needs a network restriction on the functions runtime's outbound traffic, which the operator must configure; tirumi does not do it in this version, and that has not been tested here.

## 8. Not in phase 1

Order status events (`order.status_changed`), pushing tirumi's menu to a till, B2B e-invoices (Croatia eRačun), the agent's installer and auto-update, `hr-cis` on the agent, and any production fiscal endpoint.
