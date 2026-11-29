# Phase 1 architecture: me&u parity, guest CRM, waiter ordering, till core, connectors

**Status:** Proposal for the builders, 2026-11-29. Author: Developer (architect, task t48). Nothing here is built yet.
**Read with:** [order-state-machine.md](../order-state-machine.md) (the order contract this extends), [fiscalization-workflow.md](../fiscalization-workflow.md), and the research behind the scope:
`C:\Users\kerim\research-2026-11-29\` `feature-parity.md`, `replace-the-till.md`, `crm-research.md`, `till-legal-routes.md`, `rss-fiscal-and-makers.md`, and `tableflow-web/docs/plans/pos-integration.md`.

Phase 1 is about 4 to 6 weeks. It has **one foundation step (W0)**, then **six workstreams (A to F)** built in parallel, each by its own agent in its own git worktree, then one integration week.

---

## 0. What the code is today (the facts this design rests on)

- **The check is the table session.** `table_sessions` (one active per table, token-guarded) already holds every order of a visit; `guest_get_tab` and `session_outstanding` sum it. Phase 1 does **not** add a separate checks table: **`check_id` = `table_sessions.id`** everywhere.
- **Orders are rounds.** `orders` (one per send) → `order_items` (lines). Combos already exist (`menu_combo_slots/options`, line `components jsonb`, priced by `price_order_lines(_items jsonb)`).
- **Payment is per order and record-only.** `record_table_payment(order, cash|pos_terminal)` flips `orders.payment_status`. The guest split bill (`SplitBillSheet.tsx`) is arithmetic on screen only; nothing records who paid what.
- **Money is `numeric(10,2)`** in KM in every existing table and function (285 functions). Only `monri_*` uses minor units.
- **No VAT** on menu items, no currency setting, no per-permission rights (roles are `admin` | `staff`), no discounts, no item void, no shifts inside a day (`shift_closes` is one row per business day).
- **The database owns every money rule.** Money columns change only inside `SECURITY DEFINER` RPCs that set `tirumi.financial_ctx`; `enforce_order_integrity` rejects illegal transitions; `audit_log` is append-only through `write_audit()`.
- **One baseline migration** (`supabase/migrations/20261201000000_baseline.sql`). SQL tests boot PGlite with it (`scripts/db-harness.mjs`), and the offline demo runs the **same migrations** in the browser (`src/demo/backend/bootstrap.ts`), so every new migration must run on PGlite.
- `src/integrations/supabase/types.ts` is generated-style but has **no generator script** in the repo.
- `restaurants/active` is shared state per checkout (board note): never run two test or build commands at once in one worktree.

---

## 1. Workstreams

| WS | Name | Owner area (files it may change) | Can start |
|---|---|---|---|
| **W0** | Contracts and seams | the contracts migration, `src/contracts/**`, `src/features/index.ts` + stubs, slots, `scripts/gen-db-types.mjs` | **now**, 2-3 days, merges first |
| **A** | Menu modifiers and options | menu editor, dish sheet, cart line identity, kitchen tickets, pricing SQL | now (UI and SQL); rebase onto W0 |
| **B** | Waiter ordering, shared check, shared cart, another round | waiter app, running tab, join flow, shared cart | after W0 merges |
| **C** | Guest CRM: identity, consent, visits, segments, campaigns, loyalty, codes, review loop | `crm_*`/`guest*` tables, CRM admin, loyalty card, channel adapters | now (schema, admin UI); rebase onto W0 |
| **D** | Dayparts, daily menu, stock-based 86ing | availability SQL, daypart admin, daily menu, stock counters | now |
| **E** | Till core: split, void, discounts, shifts, cash drawer, X/Z, payment types, accounting export | payments RPCs, till screen, reports, day close | after W0 merges |
| **F** | Connectors: open POS API, fiscal adapter interface, country adapters | outbox dispatcher, edge functions, venue agent skeleton, connector docs | now (spec, interface); dispatcher after W0 |

I kept the split the brief proposed, with two changes the code asked for. First, a **W0** step: the shared tables that three or more workstreams write (payments, adjustments, events, idempotency, flags, permissions, VAT) must exist before B and E start, or each branch would create its own. Second, **printing stays where it is**: A extends the ticket layout for modifiers; nobody replaces `claim_ticket_print`.

---

## 2. Pinned contracts (W0 creates them; nobody else changes them in phase 1)

W0 lands as one migration, `20261202000100_phase1_contracts.sql`, and one TypeScript folder, `src/contracts/`. A change to anything in this section after W0 merges goes through the integrator (Claude 3), not a workstream branch.

### 2.1 Money

- **Every new column is an integer in minor units**: `bigint`, suffix `_minor`, never null for amounts (default 0). 12.50 KM = `1250`.
- **Currency** is per venue: `restaurant_settings.currency char(3) NOT NULL DEFAULT 'BAM'` (ISO 4217; `EUR` for Croatia, `RSD` for Serbia). A row that holds money in a table spanning venues carries its own `currency`.
- **Existing `numeric(10,2)` columns stay** in phase 1 (rewriting 285 functions is not a phase-1 job). W0 adds read-only bridges:
  - `orders.total_minor bigint GENERATED ALWAYS AS (round(total * 100)::bigint) STORED`
  - `order_items.unit_price_minor bigint GENERATED ALWAYS AS (round(unit_price * 100)::bigint) STORED`
  - SQL helpers `to_minor(numeric) → bigint` and `from_minor(bigint) → numeric(12,2)`, both `IMMUTABLE`.
- **Rule:** new code reads `*_minor`; it converts only at the boundary of an old function it calls. TypeScript: `type Minor = number & { readonly __minor: unique symbol }` with `toMinor()`, `fromMinor()` and `formatMoney(minor, currency, locale)` in `src/contracts/money.ts`. Never use floats for sums.
- **Rounding:** half away from zero, on the line total (unit price incl. modifiers × quantity), never on intermediate shares. Splits allocate the remainder minor unit to the first share (largest-remainder method, `allocate(total, weights)` in `money.ts`).

### 2.2 VAT and jurisdiction (needed by E's reports and every fiscal adapter)

- `menu_items.tax_rate_bp integer` (basis points: 1700 = 17 %; null = venue default) and `menu_items.tax_label text` (an adapter-specific label, e.g. OFS's tax label; null = derived).
- `restaurant_settings.default_tax_rate_bp integer NOT NULL DEFAULT 1700`.
- `restaurant_settings.fiscal_jurisdiction text NOT NULL DEFAULT 'ba-fbih'`, one of:
  `ba-fbih` (Federation of BiH) · `ba-srp` (Republika Srpska) · `ba-brcko` (Brčko District) · `hr` (Croatia) · `rs` (Serbia, ISO code) · `none`.
  **Never write "RS" for Republika Srpska**: `rs` is Serbia.
- Modifier options inherit their item's VAT rate in phase 1.

### 2.3 Order, check, line and modifier shapes

**Line input** (the JSON every placement RPC accepts; `guest_place_order`, B's `staff_place_order`, F's `connector_post_order`):

```ts
// src/contracts/order.ts
export interface OrderLineInput {
  menu_item_id: string;                       // uuid
  quantity: number;                           // 1..50, clamped by the server
  notes?: string;                             // ≤ 200 chars
  choices?: { slot_id: string; item_id: string }[];      // combos (existing)
  modifiers?: { option_id: string; quantity?: number }[]; // A; quantity default 1, ≤ option.max_quantity
  client_line_id?: string;                    // uuid, for idempotent merges of shared-cart lines
  guest_label?: string;                       // ≤ 40, who the line is for (split by guest)
}
```

Unknown keys are ignored by the server, so B and F can send `modifiers` before A merges.

**Line snapshot** (W0 adds the columns to `order_items`; A and B write them, everyone reads them):

| Column | Type | Meaning |
|---|---|---|
| `modifiers` | `jsonb NOT NULL DEFAULT '[]'` | `[{ group_id, group_name, option_id, name, name_bs, name_ar, quantity, price_delta_minor }]`, the menu as it was when ordered |
| `added_via` | `text NOT NULL DEFAULT 'guest'` | `guest` · `waiter` · `till` · `connector` |
| `added_by` | `uuid NULL` | staff user who entered the line (null for guests) |
| `guest_label` | `text NULL` | from the input |
| `client_line_id` | `uuid NULL` | unique per order when present |

`unit_price` (existing) **includes** the modifier deltas and combo surcharges; `regular_unit_price` stays the pre-sale price. E adds the void columns (2.6).

```ts
export interface OrderLineView {
  id: string; order_id: string; check_id: string; menu_item_id: string;
  name: string;                // joined from menu_items in the reader's locale
  quantity: number; unit_price_minor: Minor; line_total_minor: Minor;
  modifiers: ModifierSnapshot[]; components: unknown | null;   // combo, existing shape
  station: 'kitchen' | 'bar'; status: 'pending' | 'preparing' | 'ready' | 'served';
  notes: string | null; guest_label: string | null;
  added_via: 'guest' | 'waiter' | 'till' | 'connector';
  voided_quantity: number;     // 0 unless E voided some
}
export interface ModifierSnapshot {
  group_id: string; group_name: string; option_id: string;
  name: string; name_bs: string | null; name_ar: string | null;
  quantity: number; price_delta_minor: Minor;
}
export interface CheckView {   // = one table_sessions row and everything on it
  check_id: string; table_id: string; table_number: number; opened_at: string;
  status: 'open' | 'settling' | 'closed';
  orders: { id: string; order_code: string | null; status: string; lines: OrderLineView[] }[];
  adjustments: AdjustmentView[]; payments: PaymentView[];
  gross_minor: Minor; adjustments_minor: Minor; paid_minor: Minor; due_minor: Minor;
  currency: string;
}
```

`check_view(_check_id uuid) → jsonb` is the single reader of this shape (E writes it; until E merges, W0 ships a version without payments).

### 2.4 Payment record

W0 creates the tables; E writes the RPCs; B's waiter phone and F's connectors call E's RPCs only.

```sql
CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id uuid NOT NULL DEFAULT public.current_venue() REFERENCES public.venues(id),
  check_id uuid NOT NULL REFERENCES public.table_sessions(id),
  kind text NOT NULL CHECK (kind IN ('sale','refund')),
  method text NOT NULL CHECK (method IN ('cash','pos_terminal','card_online','bank_transfer','voucher','on_account')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),          -- always positive; kind says the direction
  tip_minor bigint NOT NULL DEFAULT 0 CHECK (tip_minor >= 0),
  currency char(3) NOT NULL,
  status text NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded','voided')),
  shift_id uuid NULL,                     -- E's shifts(id); FK added by E
  refund_of uuid NULL REFERENCES public.payments(id),
  external_ref text NULL,                 -- terminal slip, provider id, transfer reference
  fiscal_receipt_number text NULL,        -- typed by staff (FBiH) or written by F's adapter
  recorded_by uuid NULL, waiter_id uuid NULL,
  reason text NULL,                       -- required for refunds and voids
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (venue_id, idempotency_key)
);
CREATE TABLE public.payment_allocations (   -- which lines a payment covers (split by item or by guest)
  payment_id uuid NOT NULL REFERENCES public.payments(id),
  order_item_id uuid NOT NULL REFERENCES public.order_items(id),
  quantity numeric(8,3) NOT NULL CHECK (quantity > 0),             -- fractional for "split this pizza in 3"
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  venue_id uuid NOT NULL DEFAULT public.current_venue(),
  PRIMARY KEY (payment_id, order_item_id)
);
```

- An **equal split** or **pay an amount** has no allocations; the check's `due_minor` falls by the amount. A **split by item** allocates lines. The sum of allocations ≤ amount − tip.
- Money columns are writable only inside RPCs that set `tirumi.financial_ctx` (the same trigger pattern as `orders`).
- `orders.payment_status` stays the kitchen-facing summary: E keeps it in step (an order is `paid` when the check covers its lines or the check's balance reaches zero).

```ts
export type PaymentMethod = 'cash' | 'pos_terminal' | 'card_online' | 'bank_transfer' | 'voucher' | 'on_account';
export interface PaymentView {
  id: string; check_id: string; kind: 'sale' | 'refund'; method: PaymentMethod;
  amount_minor: Minor; tip_minor: Minor; currency: string; status: 'recorded' | 'voided';
  fiscal_receipt_number: string | null; external_ref: string | null;
  allocations: { order_item_id: string; quantity: number; amount_minor: Minor }[];
  recorded_by: string | null; created_at: string;
}
```

### 2.5 Adjustments (discounts, comps, codes): one table for E and C

```sql
CREATE TABLE public.check_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id uuid NOT NULL DEFAULT public.current_venue(),
  check_id uuid NOT NULL REFERENCES public.table_sessions(id),
  order_item_id uuid NULL REFERENCES public.order_items(id),      -- null = whole check
  kind text NOT NULL CHECK (kind IN ('discount_percent','discount_amount','comp','loyalty_reward','code')),
  value integer NOT NULL,                  -- basis points for percent, minor units otherwise
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),          -- what it actually takes off, computed by the RPC
  source_ref uuid NULL,                    -- C: discount_code_id or reward_id
  reason text NOT NULL,
  created_by uuid NULL, approved_by uuid NULL,
  voided_at timestamptz NULL, voided_by uuid NULL,
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (venue_id, idempotency_key)
);
```

E's `apply_adjustment(...)` is the **only writer**; C's code redemption and loyalty reward call it. There is no surcharge kind, by design (2.11).

### 2.6 Void (E adds; contract pinned so B and F can read it)

`order_items.voided_quantity integer NOT NULL DEFAULT 0`, `voided_at`, `voided_by`, `void_reason`. A void reduces the line before payment; after payment the same action is a **refund** (a `payments` row with `kind = 'refund'` and allocations). Reports subtract `voided_quantity × unit_price`.

### 2.7 Guest and consent record (C owns the tables; the shape is pinned because B shows the join card and E links payments)

Built from `crm-research.md` 6.7 and BiH ZZLP 12/25. One venue, one guest list: **no cross-venue profile in phase 1**.

```sql
crm_guests(id uuid PK, venue_id uuid NOT NULL, created_at, first_seen_source text, language text CHECK (language IN ('bs','en','ar')),
           first_name text NULL, birthday_md text NULL CHECK (birthday_md ~ '^\d{2}-\d{2}$'), status text CHECK (status IN ('active','anonymised')),
           holdout boolean NOT NULL)                                      -- fixed at enrolment by hash, for every campaign measure
crm_guest_identifiers(guest_id, venue_id, type text CHECK (type IN ('phone','email','device')), value text,   -- phone E.164; device = sha256 of the device token
           verified_at timestamptz NULL, verification_method text, UNIQUE (venue_id, type, value))
crm_consent_texts(id, venue_id NULL, channel, purpose, language, version int, body text, published_at)  -- immutable
crm_consent_events(id, guest_id, venue_id, channel text CHECK (channel IN ('whatsapp','viber','sms','email')),
           purpose text CHECK (purpose IN ('marketing','loyalty_service')), action text CHECK (action IN ('granted','withdrawn')),
           text_id uuid NOT NULL, method text, source_screen text, session_id uuid NULL, occurred_at timestamptz)  -- append-only
crm_suppressions(venue_id, identifier_hash text, channel, reason, at)     -- survives erasure, hashed
crm_visits(guest_id, venue_id, check_id, first_paid_at, total_minor, qualifying boolean)   -- one per check
```

- Current consent = the latest event per (guest, channel, purpose); nobody edits or deletes an event; `INSERT` only through C's RPCs; no staff role can grant consent for a guest (enforced: `crm_grant_consent` accepts only the guest's session token).
- **Erasure** anonymises `crm_guests`, deletes identifiers, keeps consent events reduced to the minimum proof and the hashed suppression.
- **No allergy, diet or religion field on a named profile** (special-category data).

```ts
export interface GuestRef { guest_id: string; venue_id: string; first_name: string | null; language: 'bs' | 'en' | 'ar' }
export type ConsentChannel = 'whatsapp' | 'viber' | 'sms' | 'email';
export type ConsentPurpose = 'marketing' | 'loyalty_service';
export interface ConsentEvent { guest_id: string; channel: ConsentChannel; purpose: ConsentPurpose;
  action: 'granted' | 'withdrawn'; text_id: string; method: string; source_screen: string; occurred_at: string }
```

The link from a check to a guest is `table_sessions.crm_guest_id uuid NULL` (W0 adds the column; C writes it).

### 2.8 Events (the outbox every connector reads)

```sql
CREATE TABLE public.domain_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  venue_id uuid NOT NULL,
  type text NOT NULL,                       -- from the list below, exactly
  version smallint NOT NULL DEFAULT 1,
  aggregate_type text NOT NULL, aggregate_id uuid NOT NULL,
  payload jsonb NOT NULL,
  idempotency_key text NULL,                -- the key of the write that caused it
  occurred_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz NULL, attempts int NOT NULL DEFAULT 0, last_error text NULL
);
-- emit_event(_type, _aggregate_type, _aggregate_id, _payload, _idempotency_key) → uuid   SECURITY DEFINER, W0
```

Writers call `emit_event()` **inside the same transaction** as the change. No triggers emit events (keeps replays and backfills explicit). Readers: F's dispatcher, C's automations. The demo ignores the outbox.

Envelope (what a connector receives, JSON):

```json
{ "event_id": "uuid", "type": "order.placed", "version": 1, "venue_id": "uuid",
  "occurred_at": "2026-12-04T19:02:11Z", "idempotency_key": "…",
  "aggregate": { "type": "order", "id": "uuid" }, "payload": { } }
```

| Type | Emitted by | Payload (all money in minor units, `currency` on every money event) |
|---|---|---|
| `check.opened` | B, (existing guest start via B) | `check_id, table_id, table_number, opened_by ('guest'\|'waiter'\|'till'), covers` |
| `check.closed` | E | `check_id, gross_minor, adjustments_minor, paid_minor, currency` |
| `order.placed` | A (`guest_place_order`), B (`staff_place_order`), F (`connector_post_order`) | `order_id, check_id, order_code, added_via, lines: OrderLineView[], total_minor, currency` |
| `order.status_changed` | nobody in phase 1 (F reads `orders` for status) | reserved |
| `order.cancelled` | E (`cancel_order`) | `order_id, check_id, reason` |
| `line.voided` | E | `order_item_id, order_id, check_id, quantity, amount_minor, reason, by` |
| `adjustment.applied` / `adjustment.voided` | E | `adjustment_id, check_id, order_item_id, kind, amount_minor, reason` |
| `payment.recorded` | E | `PaymentView` |
| `payment.voided` | E | `payment_id, reason` |
| `refund.recorded` | E | `PaymentView` (kind `refund`) |
| `shift.opened` / `shift.closed` | E | `shift_id, opening_float_minor` / `shift_id, expected_cash_minor, counted_cash_minor` |
| `day.closed` | E | `business_day, z_number, totals` |
| `menu.changed` | A (modifiers), D (dayparts), existing menu editor via D | `menu_item_ids[]` (receivers re-read) |
| `item.availability_changed` | D | `menu_item_id, available, until, reason ('manual'\|'stock'\|'daypart')` |
| `fiscal.requested` / `fiscal.issued` / `fiscal.failed` / `fiscal.unknown` | F | `fiscal_document_id, payment_id, adapter, receipt_number?, error?` |
| `guest.joined` | C | `guest_id, check_id` (**no phone, no name**: identifiers never leave in events) |

New types are added only through the integrator. Consent changes are **not** events: they stay in C's ledger and never reach a connector.

### 2.9 Idempotency

- Every staff, till and connector **write** RPC takes `_idempotency_key text` (a client-generated UUIDv4, one per user intent, kept across retries).
- W0's `idem_begin(_scope text, _key text, _request jsonb) → jsonb` returns the stored response for a replay, raises `idempotency_conflict` if the same key comes with a different request hash, or records a new attempt; `idem_finish(_scope, _key, _response jsonb)` stores the result. Table `idempotency_keys(venue_id, scope, key, request_hash, response jsonb, created_at)`, purged after 7 days.
- Guest ordering keeps its existing `_client_order_id` (same semantics). Shared-cart lines use `client_line_id`.
- Connectors: an outcome we cannot confirm (a fiscal print that timed out) is the state **`unknown`**, resolved by a status query, **never by a blind retry**.

### 2.10 Audit log entries

Reuse `write_audit()`. Rules:
- `action` = `<entity>.<verb>` in lowercase: `payment.recorded`, `payment.voided`, `refund.recorded`, `line.voided`, `adjustment.applied`, `adjustment.voided`, `shift.opened`, `shift.closed`, `cash.moved`, `day.closed`, `modifier_group.saved`, `daypart.saved`, `stock.set`, `guest.exported`, `guest.erased`, `campaign.sent`, `fiscal.issued`, `fiscal.failed`, `connector.enabled`, `connector.disabled`, `permission.granted`, `permission.revoked`, `feature.toggled`.
- `before_state` / `after_state` carry `*_minor` amounts and ids, never a guest's phone or email.
- `reason` is **required** for void, refund, discount, comp, cash pay-out, payment void and any manager override; the RPC raises if it is blank.
- `correlation_id` = the idempotency key.

### 2.11 Flags, permissions, and the legal guards in the schema

- `venue_features(venue_id, feature text, enabled boolean, config jsonb, updated_by, updated_at, PK (venue_id, feature))` and `feature_enabled(_venue uuid, _feature text) → boolean`. Phase-1 names: `modifiers`, `waiter_ordering`, `shared_cart`, `crm`, `crm.whatsapp`, `crm.viber`, `crm.email`, `loyalty`, `discount_codes`, `dayparts`, `stock_86`, `till`, `card_tips`, `connector.pos_api`, `fiscal.hr`, `fiscal.rs_esir`, `fiscal.ba_srp_ofs`, `fiscal.ba_fbih_tring`. Default: all off; packs may switch on product features in `setup.ts`; **fiscal and `card_tips` flags only by the integrator**.
- `staff_permissions(venue_id, user_id, permission, granted_by, granted_at)` and `has_permission(_venue, _perm) → boolean`: `admin` has all; `staff` has the defaults `order.take`, `payment.record`, `check.split`, `check.transfer`; grantable: `line.void`, `discount.apply`, `refund.record`, `payment.void`, `cash.move`, `shift.manage`, `report.view`, `crm.view`, `crm.export`, `crm.campaign`.
- **Legal guards enforced in SQL, not only in the UI:**
  - `payments.tip_minor > 0` with a card method raises unless `feature_enabled('card_tips')`; `card_tips` cannot be enabled for a venue whose jurisdiction starts with `ba-` unless `config->>'legal_opinion_ref'` is set (BiH card tips wait for a Porezna uprava opinion).
  - There is no surcharge, fee or "platform charge" kind anywhere; a service charge exists only as a priced menu item (FBiH payment law ZPU Art 64(5), card surcharge ban from about Feb 2027; price-list rule ZUD Art 11(5)).
  - In `ba-fbih` the only fiscal modes are `manual` (staff type the receipt number from the venue's certified device) and, behind `fiscal.ba_fbih_tring` with a `legal_opinion_ref`, the Tring adapter. **No code path issues a receipt in FBiH.**

### 2.12 Seams that keep branches out of each other's files (W0 builds them)

- **Feature folders.** `src/features/{modifiers,waiter,crm,menu-time,till,connectors}/` each with `routes.tsx` (exports route elements), `nav.ts` (admin nav entries), `slots.tsx` (slot registrations), `index.ts`. W0 creates them as empty stubs and wires `src/features/index.ts` into `App.tsx` and `admin-nav.ts` **once**. After W0, no workstream edits `App.tsx` or `admin-nav.ts`.
- **Slots.** `src/components/slots/Slot.tsx`: `<Slot name="…" props={…} />` renders every component registered for that name. W0 places these slots: `guest.order-sent.after`, `guest.tab.after-orders`, `guest.tab.footer`, `guest.dish.options`, `waiter.table.actions`, `waiter.table.header`, `admin.menu-item.panel`, `admin.menu.tabs`, `admin.reports.tabs`, `admin.dashboard.cards`.
- **Demo seed files.** `src/demo/seed/phase1/{modifiers,waiter,crm,menu-time,till,connectors}.ts`, each an empty exported function called by `src/demo/seed/index.ts`.
- **Pack menu format.** `restaurants/types-data.ts` gains optional `modifierGroups` and `dayparts` (types only); A and D write the provisioning modules `scripts/provision/modifiers.mjs` and `scripts/provision/dayparts.mjs`.
- **Types generator.** `scripts/gen-db-types.mjs` (`npm run db:types`): boots PGlite with `supabase/migrations/*`, reads the catalog and writes `src/integrations/supabase/types.ts` in the current file's shape (tables, views, functions, enums). Nobody hand-edits `types.ts` again.

---

## 3. The workstreams in detail

Each workstream: data model, SQL functions and RLS, TypeScript, events, UI, files owned. "Replaces" lists the **existing** functions it may `CREATE OR REPLACE`; no other workstream may replace those in phase 1.

### A. Menu modifiers and options

- **Tables:**
  - `modifier_groups(id, venue_id, name, name_bs, name_ar, min_select int ≥ 0, max_select int ≥ 1, sort_order, is_active, created_at)` (required ⇔ `min_select > 0`).
  - `modifier_options(id, group_id, venue_id, name, name_bs, name_ar, price_delta_minor bigint (may be negative, e.g. "no cheese −0.50"; line unit price never below 0), is_default bool, max_quantity smallint DEFAULT 1, is_available bool, kitchen_label text NULL, sort_order)`.
  - `menu_item_modifier_groups(menu_item_id, group_id, sort_order, PK(menu_item_id, group_id), venue_id)`.
- **SQL:** replaces `price_order_lines` (validates every modifier: option belongs to a group linked to the item, min/max per group, availability; adds deltas; writes the snapshot), `guest_place_order` (passes the snapshot into `order_items.modifiers`; emits `order.placed`). New `guest_get_modifiers(_item_ids uuid[])` (public read), `admin_save_modifier_group(_group jsonb, _idempotency_key)`.
- **RLS:** read for anon and staff on the venue's rows (like `menu_items`); write only through the admin RPC (`can_admin`).
- **TS:** `src/features/modifiers/` (types re-export `ModifierSnapshot`), option picker, cart line identity = item + sorted modifier option ids + choices (so two "latte, oat milk" lines merge and "latte, cow milk" does not), price preview with `money.ts`.
- **UI:** dish sheet option picker in slot `guest.dish.options` (required groups block "Add" until satisfied); cart and tab show options; admin modifier library in tab `admin.menu.tabs` and per-item linking in `admin.menu-item.panel`; kitchen card and printed tickets show options under the line (`kitchen_label` if set), with negative options ("no onion") emphasised.
- **Files owned:** `src/features/modifiers/**`, `src/components/guest/DishSheet.tsx`, `src/components/guest/MenuItemDetail.tsx`, `src/lib/cart-store.ts` (line identity only), `src/lib/order-components.ts`, `src/components/staff/KitchenOrderCard.tsx`, `supabase/functions/_shared/ticket-layout.ts`, `src/lib/ticket-export.ts`, `src/lib/station-lines.ts` (modifier lines), `scripts/provision/modifiers.mjs`, `src/demo/seed/phase1/modifiers.ts`, migrations `20261203*`.
- **Events:** `order.placed` (from `guest_place_order`), `menu.changed`.

### B. Waiter ordering, one shared check per table, another round, shared cart

- **Tables:**
  - `session_cart_lines(id, check_id, venue_id, client_line_id uuid UNIQUE, line jsonb (OrderLineInput), added_by_client text NULL, added_by_staff uuid NULL, guest_label text, created_at, updated_at)`: the table's shared cart. A line is removed when its order is placed.
  - `table_sessions` additions: `opened_via text DEFAULT 'guest'` (`guest` · `waiter` · `till`).
- **SQL:**
  - New `staff_open_check(_table_id, _covers, _idempotency_key) → check_id` (opens or returns the active session; emits `check.opened`).
  - New `staff_place_order(_check_id, _items jsonb, _idempotency_key, _guest_label text DEFAULT NULL) → jsonb`: `has_permission('order.take')`; prices with `price_order_lines`; creates a released pay-at-table order (`added_via = 'waiter'`, `added_by = auth.uid()`, `assigned_waiter_id` = the caller's waiter); enqueues tickets exactly as guest orders do; emits `order.placed`.
  - New `guest_cart_upsert_line / guest_cart_remove_line / guest_cart_place(_session_id, _token, _client_order_id)`: every phone joined to the session edits one cart; `guest_cart_place` sends the whole cart as one order through `guest_place_order`.
  - New `another_round(_check_id, _from_order_id uuid DEFAULT NULL) → OrderLineInput[]`: the last round's drinks (or any order's lines) as cart lines; unavailable items are reported, not dropped silently. Callable by guest (token) and staff.
  - Replaces `guest_get_tab` (adds cart lines, `guest_label`, modifiers, payments summary from `check_view` once E lands), `guest_request_join`, `guest_resolve_join_request`, `guest_auto_approve_join_request` (a late joiner sees the shared cart and the tab at once; join approval rules unchanged), `staff_take_table`.
- **RLS:** `session_cart_lines`: no direct access for anon; reads and writes only through the token-checked RPCs; staff read via `can_staff`. Realtime on `session_cart_lines` filtered by `check_id` (same pattern as orders).
- **TS:** `src/features/waiter/`: order entry (category grid, search, quick keys for the 12 most-sold items, modifier picker via A's component once merged, seat/guest label, "send" with idempotency key), table view of the check, "another round" button. `src/lib/shared-cart.ts` wraps `cart-store` (does not change its line identity).
- **UI:** waiter phone (new order-entry screen from the table card; actions in `waiter.table.actions`); guest tab (shared cart and "another round" in `guest.tab.after-orders`); floor monitor unchanged.
- **Files owned:** `src/features/waiter/**`, `src/pages/WaiterDashboard.tsx`, `src/lib/waiter-app.ts`, `src/pages/RunningTabPage.tsx`, `src/components/guest/RecentOrdersRow.tsx`, `TablePresence.tsx`, `src/lib/shared-cart.ts`, `src/demo/seed/phase1/waiter.ts`, migrations `20261204*`.
- **Events:** `check.opened`, `order.placed`.
- **Out of scope for B:** paying on the waiter phone beyond calling E's `record_payment` (E's component, mounted by B), SoftPOS, courses.

### C. Guest CRM

Phase-1 scope = the research's **MUST** tier (`crm-research.md` 6.2 M1-M11) plus discount codes (S1). Viber, birthday, wallet passes and gift cards are later.

- **Tables (beyond 2.7):**
  - `loyalty_programs(venue_id, stamps_required int, head_start int, min_order_minor, reward_kind ('item'|'amount'), reward_item_id, reward_amount_minor, daily_cap int DEFAULT 2, is_active)`.
  - `loyalty_stamp_events(id, guest_id, venue_id, check_id NULL, kind ('earned'|'manual'|'reversed'|'redeemed'), stamps int, by_staff uuid NULL, reason text NULL, at)`: append-only ledger; a balance is always recomputed.
  - `loyalty_rewards(id, guest_id, venue_id, code text, expires_at, redeemed_at, redeemed_check_id, redeemed_by)`: short-lived single-use code.
  - `discount_codes(id, venue_id, code text (unique per venue on lower(code); no citext, which the baseline and PGlite do not load), kind ('percent'|'amount'), value int, starts_at, ends_at, max_uses int, per_guest_limit int, min_order_minor, campaign_id NULL, is_active)` and `discount_code_uses(code_id, guest_id NULL, check_id, adjustment_id, at)`.
  - `crm_campaigns(id, venue_id, type ('one_off'|'welcome'|'winback'|'review_ask'), segment jsonb, channel, template_id, status, holdout_pct, created_by)`, `crm_message_sends(id, guest_id, campaign_id, channel, template, status, provider_message_id, price_minor, currency, sent_at, delivered_at, failed_reason)` (bodies not stored after 90 days), `crm_data_requests(guest_id, type, received_at, due_at, done_at)`.
- **SQL:**
  - Guest side (token-checked): `crm_join(_session_id, _token, _phone, _language) → guest_id` (after an order exists on the session; never before), `crm_verify_whatsapp(_code)` (handled by the webhook edge function), `crm_grant_consent(_session_id, _token, _channel, _purpose, _text_id)`, `crm_withdraw(_guest_token, _channel, _purpose)`, `crm_guest_page(_guest_token)` (see, correct, export, delete).
  - Stamps: `crm_on_payment(_event)` called by the event worker for `payment.recorded` / `refund.recorded` (earns on a paid check that meets the minimum, at most `daily_cap` per phone per day; reverses on refund).
  - Codes and rewards: `crm_redeem_code(_check_id, _code, _idempotency_key)` and `crm_redeem_reward(...)` validate and then call **E's `apply_adjustment`** (kind `code` / `loyalty_reward`).
  - Replaces `guest_forget_me` (also erases CRM rows), `guest_submit_visit_rating` (the review loop: one neutral on-screen Google review link for **every** rating, never filtered; an owner alert on a low rating), `refresh_guest_profiles`, `returning_guest_stats`.
- **RLS:** CRM tables are staff-readable only with `has_permission('crm.view')`; identifiers are masked in list views (`+387 6• ••• •20`) unless `crm.export`; anon has no table access; every export and erasure writes an audit entry.
- **Channel adapters** (`supabase/functions/crm-send/`): `interface ChannelAdapter { channel: ConsentChannel; send(msg: OutboundMessage): Promise<SendResult>; parseWebhook(req): InboundEvent[] }`, with WhatsApp Cloud API and email in phase 1. Before every send: current consent for (channel, purpose), suppression list, frequency cap (one automated marketing message per guest per 28 days), quiet hours, holdout. A missing consent is a hard stop, logged.
- **UI:** join card in `guest.order-sent.after` and `guest.tab.footer`; stamp balance and reward code on the guest's phone; waiter confirms a reward in `waiter.table.actions`; admin CRM pages (guests, segments, campaigns, loyalty settings, codes, consent texts, data requests, staff misuse report).
- **Files owned:** `src/features/crm/**`, `supabase/functions/crm-send/**`, `supabase/functions/crm-whatsapp-webhook/**`, `src/demo/seed/phase1/crm.ts`, migrations `20261205*`.
- **Events:** emits `guest.joined`; consumes `payment.recorded`, `refund.recorded`, `check.closed`.

### D. Dayparts, daily menu, stock-based 86ing

- **Tables:**
  - `menu_dayparts(id, venue_id, name, name_bs, name_ar, days_of_week smallint[] (1 = Monday … 7), starts_at time, ends_at time (may cross midnight), priority, is_active)` and `menu_item_dayparts(menu_item_id, daypart_id, venue_id)`: an item with no daypart rows is always on (today's behaviour); the existing `available_from/available_to` keep working.
  - `daily_menus(id, venue_id, day date, title, title_bs, title_ar, note, published bool)` and `daily_menu_entries(daily_menu_id, menu_item_id, price_override_minor NULL, sort_order)`: "dnevni meni"; the restaurant website shows the published one.
  - `menu_item_stock(menu_item_id PK, venue_id, remaining int NULL (null = not counted), reset_to int NULL, reset_policy ('none'|'daily'|'service'), low_threshold int NULL, updated_by, updated_at)`.
  - `menu_items.unavailable_until timestamptz NULL` ("sold out until end of service/day/tomorrow").
- **SQL:** replaces `menu_item_orderable` (adds daypart, daily-menu and stock checks) and `log_menu_item_availability`; new trigger `AFTER INSERT ON order_items` → decrement `remaining`; at 0 set unavailable with reason `stock` and emit `item.availability_changed`; `cancel_order` and E's void restore stock **through D's `stock_restore(_order_item_id, _quantity)`**, which E calls. Daily reset in the existing `tirumi-daily-maintenance` job via a new function `stock_daily_reset()` (D adds a call in its own migration by adding a new pg_cron job `tirumi-stock-reset`, not by editing the old job).
- **RLS:** read for anon (menu); writes through admin RPCs `admin_save_daypart`, `admin_set_stock`, `admin_publish_daily_menu`.
- **TS/UI:** `src/features/menu-time/`: daypart editor, daily menu editor, stock counters (quick +/− and "86 until end of service" from the kitchen display and the waiter app); guest menu hides out-of-daypart items or shows them "from 12:00" (pack setting); `src/lib/availability.ts` is D's.
- **Files owned:** `src/features/menu-time/**`, `src/lib/availability.ts`, `scripts/provision/dayparts.mjs`, `src/demo/seed/phase1/menu-time.ts`, site daily-menu block in `src/pages/site/**` only the new component file it adds, migrations `20261206*`.
- **Events:** `item.availability_changed`, `menu.changed`.
- **Not phase 1:** recipes (normativi), inventory counts, goods receipts. D's `menu_item_stock` is designed so phase 2 can derive `remaining` from recipe stock without changing the 86 path.

### E. Till core (legal everywhere; no fiscal receipt issuing in FBiH)

- **Tables:**
  - `shifts(id, venue_id, register_name text DEFAULT 'main', opened_at, opened_by, opening_float_minor, closed_at, closed_by, expected_cash_minor, counted_cash_minor, difference_minor, status ('open'|'closed'))`: one open shift per register.
  - `cash_movements(id, shift_id, venue_id, kind ('pay_in'|'pay_out'|'drop'), amount_minor, reason, by, at, idempotency_key)`.
  - `z_reports(id, venue_id, business_day, z_number int (per venue, gap-free), shift_ids uuid[], totals jsonb, created_by, created_at)`: immutable. `shift_closes` stays as written today; `close_shift` writes both until phase 2 retires it.
  - FK `payments.shift_id → shifts(id)`; void columns on `order_items` (2.6).
- **SQL (new):** `record_payment(_check_id, _method, _amount_minor, _tip_minor, _allocations jsonb, _external_ref, _fiscal_receipt_number, _idempotency_key)`, `void_payment(_payment_id, _reason, _idempotency_key)`, `record_refund(_payment_id, _amount_minor, _allocations, _reason, _idempotency_key)`, `void_order_line(_order_item_id, _quantity, _reason, _idempotency_key)` (before payment; manager after production; calls D's `stock_restore`), `apply_adjustment(_check_id, _order_item_id, _kind, _value, _reason, _source_ref, _idempotency_key)` / `void_adjustment(...)`, `transfer_lines(_from_check, _to_check, _order_item_ids, _idempotency_key)`, `merge_checks(...)`, `open_shift / close_shift_v2 / move_cash`, `x_report(_shift_id) → jsonb` (computed, prints nothing fiscal), `close_day(_day) → z_report` (gap-free number, totals by payment method, VAT rate, waiter, voids, discounts, refunds, tips, cash difference), `accounting_export(_from, _to, _format ('csv_daily'|'csv_lines')) → text`, `check_view(_check_id)`.
- **Replaces:** `record_table_payment` (becomes a wrapper: one payment for the order's outstanding amount), `cancel_order`, `record_order_refund` (wrapper over `record_refund`), `close_shift`, `shift_close_for`, `day_reconciliation` (reads `payments`, keeps its output shape plus new keys), `session_outstanding`, `staff_resolve_bill_request`, `close_settled_sessions`, `staff_close_session`. A new `net_sales` view; `completed_orders` stays frozen.
- **Rights:** each RPC checks `has_permission` (2.11) and writes the audit entry with a reason (2.10).
- **Legal behaviour by jurisdiction:** in `ba-fbih` (and `ba-brcko`), recording a sale **prompts for the fiscal receipt number from the venue's certified device** (venue setting `require_fiscal_number`), any printed bill says "Ovo nije fiskalni račun", and the Z report is called "Dnevni izvještaj (tirumi)", never "fiskalni". In `hr`, `rs`, `ba-srp` the payment triggers F's adapter when its flag is on.
- **TS/UI:** `src/features/till/`: till screen (check list, check view, split by item / by guest / equal / amount, pay with method and tendered/change, discount with reason, void with reason, transfer and merge), shift open/close with cash count, X report, day close with Z, export download. The pay sheet is a component B mounts on the waiter phone.
- **Files owned:** `src/features/till/**`, `src/pages/admin/AdminReports.tsx`, `src/lib/end-of-day.ts`, `src/lib/reporting.ts`, `src/lib/payments.ts`, `src/components/staff/PaymentConfirm.tsx`, `src/components/staff/EndOfDayTables.tsx`, `src/components/guest/SplitBillSheet.tsx` (to show recorded payments), `src/demo/seed/phase1/till.ts`, migrations `20261207*`.
- **Events:** `check.closed`, `order.cancelled`, `line.voided`, `adjustment.*`, `payment.*`, `refund.recorded`, `shift.*`, `day.closed`.
- **Not phase 1:** offline queue (phase 2, and the till cannot be sold as "works offline" until it exists), room posting, e-invoices (B2B eRačun in Croatia goes to F later).

### F. Connector layer

- **Deliverables:**
  1. **Open POS API spec** `docs/connectors/pos-api.md` + `docs/connectors/pos-api.openapi.yaml` + `pos-api.asyncapi.yaml`: webhooks (signed with HMAC-SHA256, `X-Tirumi-Signature`, retries with backoff, the event envelope of 2.8) for cloud tills, an outbound WebSocket for desktop tills and the venue agent; calls `menu.sync` (till → tirumi), `check.open` / `check.get`, `order.post` (tirumi → till), `payment.report`, `fiscal.confirmed` (till → tirumi). Every write carries `Idempotency-Key`.
  2. **Tables:** `connectors(id, venue_id, kind ('webhook'|'agent'|'fiscal'), adapter text, config jsonb (no secrets), secret_ref text (Supabase Vault id), enabled, created_by)`, `connector_deliveries(id, connector_id, event_id, status ('pending'|'delivered'|'failed'|'dead'), attempts, last_error, next_attempt_at)`, `fiscal_documents(id, venue_id, payment_id, adapter, kind ('receipt'|'refund'|'copy'), status ('requested'|'issued'|'failed'|'unknown'), receipt_number, receipt_payload jsonb, request jsonb, response jsonb, requested_at, completed_at, idempotency_key UNIQUE per venue)`.
  3. **SQL:** `connector_post_order(_connector_token, _check_ref, _items jsonb, _idempotency_key)`, `fiscal_record_result(...)` (service role; writes `fiscal_documents` and `payments.fiscal_receipt_number`, emits `fiscal.*`); replaces `set_order_fiscalization` (keeps the manual path, writes a `fiscal_documents` row with adapter `manual`).
  4. **Dispatcher:** edge function `supabase/functions/connector-dispatch/` run every minute by pg_cron plus a realtime nudge: claims undelivered `domain_events` with `FOR UPDATE SKIP LOCKED`, fans out to `connector_deliveries`, delivers, backs off; dead-letters after 12 attempts and alerts the owner.
  5. **Fiscal adapter interface** (`src/contracts/fiscal.ts`, implemented server-side in `supabase/functions/_shared/fiscal/` and in the agent):

```ts
export type FiscalJurisdiction = 'ba-fbih' | 'ba-srp' | 'ba-brcko' | 'hr' | 'rs' | 'none';
export type FiscalAdapterId = 'manual' | 'hr-cis' | 'rs-esir-service' | 'ba-srp-ofs' | 'ba-fbih-tring';
export interface FiscalReceiptRequest {
  idempotency_key: string; venue_id: string; payment_id: string; kind: 'receipt' | 'refund';
  refund_of_receipt?: string; currency: string; issued_at: string; cashier_label: string;
  lines: { name: string; quantity: number; unit_price_minor: number; tax_rate_bp: number; tax_label?: string;
           discount_minor: number; gtin?: string }[];
  payments: { method: PaymentMethod; amount_minor: number }[];
  buyer_tax_id?: string;
}
export type FiscalResult =
  | { status: 'issued'; receipt_number: string; verification_url?: string; qr?: string; payload: unknown }
  | { status: 'failed'; retryable: boolean; error: string }
  | { status: 'unknown'; error: string };        // must be resolved by status(), never by re-issuing
export interface FiscalAdapter {
  id: FiscalAdapterId; jurisdictions: FiscalJurisdiction[]; runsIn: 'cloud' | 'agent';
  issue(req: FiscalReceiptRequest): Promise<FiscalResult>;
  status(idempotency_key: string): Promise<FiscalResult>;
  health(): Promise<{ ok: boolean; detail?: string }>;
}
```

  6. **Adapters in phase 1** (all behind flags, all against test environments only):
     - `manual`: today's behaviour, the default everywhere and the only one allowed in `ba-fbih` without a legal opinion.
     - `rs-esir-service`: Serbia, through an approved cloud ESIR's API (eFiskalizacija.cloud or FiskalAPI, sandbox). Runs in the cloud.
     - `hr-cis`: Croatia B2C (ZKI/JIR, Tehnička specifikacija **v2.7, RSA-SHA256 and TLS ≥ 1.2** from the start, since SHA-1 and TLS 1.1 stop in production on 1.1.2027); the venue's own certificate stored in Vault (or on the agent); test CIS only.
     - `ba-srp-ofs`: Republika Srpska, OFS P5 local API (`127.0.0.1:3566`, `POST /api/invoices`), runs in the **agent**; built against OFS's test SUF environment.
     - `ba-fbih-tring`: **skeleton and emulator tests only** (`Tring.Fiscal.Server` with `Emulator = True`), flag locked until the Porezna uprava opinion arrives (`till-legal-routes.md` §7).
  7. **Venue agent skeleton** `agent/` (Node, single binary later): holds an outbound WebSocket to tirumi, runs agent-side adapters, keeps a local queue, never retries a fiscal call whose outcome is unknown. Phase 1 = protocol, OFS and Tring-emulator adapters, local queue; installer and auto-update are phase 2.
- **Files owned:** `src/features/connectors/**`, `src/contracts/fiscal.ts` *(W0 creates, F fills in the adapter list)*, `supabase/functions/connector-*/**`, `supabase/functions/_shared/fiscal/**`, `agent/**`, `docs/connectors/**`, `src/demo/seed/phase1/connectors.ts`, migrations `20261208*`.
- **Events:** consumes all of 2.8; emits `fiscal.*`.

---

## 4. Rules for parallel work

### 4.1 Branches and worktrees

- One worktree per workstream: `C:\Users\kerim\tirumi-wt\p1-<ws>` on branch `p1/<ws>` (`p1/w0-contracts`, `p1/a-modifiers`, `p1/b-waiter`, `p1/c-crm`, `p1/d-menu-time`, `p1/e-till`, `p1/f-connectors`), branched from `main` **after W0 is merged** (A, C, D, F may branch earlier and rebase onto W0).
- Commit locally; **never push**; the integrator (Claude 3) merges in the order of 4.4 and pushes.
- Write only in your owned files (section 3). Need a change elsewhere? Put it in your report as a request; do not make it.

### 4.2 Migrations

- **Never edit the baseline or any migration that is already on `main`.**
- **Timestamp ranges** (file name `YYYYMMDDHHMMSS_<ws>_<what>.sql`):

| WS | Range | Example |
|---|---|---|
| W0 | `20261202000000`–`20261202235959` | `20261202000100_w0_contracts.sql` |
| A | `20261203000000`–`20261203235959` | `20261203000100_a_modifier_tables.sql` |
| B | `20261204000000`–`20261204235959` | |
| C | `20261205000000`–`20261205235959` | |
| D | `20261206000000`–`20261206235959` | |
| E | `20261207000000`–`20261207235959` | |
| F | `20261208000000`–`20261208235959` | |
| Integration | `20261215000000` onward | written by the integrator only |

- **A migration may reference only the baseline, W0 and its own workstream's objects.** Then every merge order applies cleanly on a fresh database and on production. Where two workstreams meet (E calls D's `stock_restore`, C calls E's `apply_adjustment`, B reads E's `check_view`), the caller uses a **guarded call** in TypeScript or PL/pgSQL (`IF to_regproc('public.stock_restore(uuid,integer)') IS NOT NULL THEN …`) and the integrator removes the guard in an integration migration once both are on `main`.
- **Function ownership is exclusive** (the "Replaces" lists in section 3). Two branches replacing the same function would make the later timestamp silently drop the other's change: that is the main collision risk of this phase, and the reason for the lists. `enforce_order_integrity`, `write_audit`, `current_venue`, `can_staff`, `completed_orders`, `claim_ticket_print` and every `monri_*` function are frozen in phase 1.
- Every new table: `venue_id uuid NOT NULL DEFAULT public.current_venue()`, RLS enabled in the same migration, policies scoped with `current_venue()` + `can_staff()` (the baseline's pattern), grants explicit (`supabase/tests/migration-grants.test.ts` and `migration-privileges.test.ts` must pass), `SECURITY DEFINER` functions with `SET search_path TO 'public'`.
- Every migration must apply on **PGlite** (the demo and the SQL tests run it): no extensions beyond what the baseline uses; `pg_cron` and Vault calls wrapped so they no-op where absent (copy the baseline's pattern).

### 4.3 Types

- After adding SQL: `npm run db:types` regenerates `src/integrations/supabase/types.ts`. Commit the regenerated file.
- On a rebase conflict in `types.ts`: take either side, then run `npm run db:types` again. Never resolve it by hand.
- Shared shapes live in `src/contracts/*` (W0) and are imported, never copied.

### 4.4 Merge order

1. **W0** (blocks B and E; gives A, C, D, F their seams).
2. **D** and **A** (smallest surfaces, unblock the menu for everyone).
3. **E** (payments; unblocks B's pay sheet and C's codes and stamps).
4. **B**, then **C**.
5. **F** (reads everything; adapters stay flag-locked).
6. **Integration migration** (remove guards, cross-links), full `npm run verify`, `npm run test:e2e`, `npm run leaks`, demo smoke.

Before asking for a merge: rebase on `main`, run your full test bar (4.5) in a quiet worktree (nothing else running in it), and put the commands and their output in your report.

### 4.5 Test bar per workstream

| Bar | Command | Required |
|---|---|---|
| Types and lint | `npm run typecheck`, `npm run lint` | 0 errors |
| Unit | `npx vitest run src/features/<ws>/ src/lib/<your files>` | every new module has tests; money helpers 100 % branch coverage (W0) |
| SQL | `npx vitest run supabase/tests/<ws>-*.test.ts` on PGlite | every RPC: happy path, permission denied, wrong venue, idempotent replay, idempotency conflict, legal guard where relevant; every money RPC asserts the audit row and the event row |
| Whole suite | `npm test` | no regressions (2,076 passed, 0 failed when the public repo was prepared) |
| E2E | `npx playwright test e2e/<ws>-*.spec.ts` with `RESTAURANT=fixture` | the workstream's main flow on mobile Chrome and desktop |
| Demo | `npm run build:demo` and the demo smoke spec | the casademo pack shows the feature with seed data from `src/demo/seed/phase1/<ws>.ts`, and nothing else breaks |
| White-label | `npm run leaks` | 0 traces |
| Secrets | `npm run scan:secrets` | clean (connector secrets live in Vault, never in config) |

Workstream-specific must-pass cases:
- **A:** required group blocks the order on the server, not only in the UI; a removed option cannot be ordered from a stale cart; ticket shows options; modifier price change after ordering does not change the snapshot.
- **B:** two phones and a waiter add to one check at once with no lost line; a late joiner sees the cart and the tab; "another round" skips sold-out items with a message; a replayed `staff_place_order` creates one order.
- **C:** no send without a matching consent event; withdrawal blocks the next send; staff cannot create consent; erasure leaves only the hashed suppression and minimal proof; stamps capped per day and reversed on refund; holdout guests receive no campaign.
- **D:** an item outside its daypart is refused by `guest_place_order`; stock hits 0 → sold out and event; cancel restores; reset runs once per business day.
- **E:** split by item, by guest and equal sum exactly to the check (largest remainder); a payment on a closed shift is refused; void after payment becomes a refund; Z numbers are gap-free under concurrency; card tip refused in a `ba-*` venue without the opinion flag; FBiH printed bill carries "Ovo nije fiskalni račun"; `record_table_payment` (old API) still passes the existing `payment-safety` suite.
- **F:** a delivery outage leads to retries then dead-letter; `unknown` fiscal results are never re-issued; HMAC signatures verify; `ba-fbih-tring` cannot be enabled without `legal_opinion_ref`; Croatia adapter signs with SHA-256.

---

## 5. Order, dependencies, risks, legal limits

### 5.1 What can start now

- **W0** immediately (one builder, 2-3 days).
- **A, C, D** in parallel immediately on their own schema, SQL and UI, rebasing onto W0 when it lands (they need W0's seams, not its payment tables).
- **F**: the spec, the adapter interface and the sandbox research immediately; the dispatcher after W0.
- **B** and **E** start on W0's merge. E is the critical path (payments feed B, C and F).

```
week 1   W0 ─┬─ A ───────────── merge
             ├─ D ───────── merge
             ├─ C (schema, admin) ──────────────── merge
             ├─ F (spec, interface) ── dispatcher, adapters ── merge
             ├─ E ────────────────── merge
             └─ B ───────────────────────── merge
week 5-6 integration: guards removed, cross-flows (codes on the till, stamps from payments, fiscal from payments), full e2e
```

### 5.2 Risks

| Risk | Effect | Mitigation |
|---|---|---|
| Two branches replace the same SQL function | The later migration silently erases the other's logic | Exclusive "Replaces" lists; frozen functions; SQL tests per RPC catch a regression at merge |
| Money in two representations (old `numeric`, new `_minor`) | Off-by-a-cent reports, double conversions | Generated bridge columns; conversion only at old-function boundaries; E's reports read `payments` in minor units; a property test that every check's payments + adjustments + due = gross |
| E is the critical path | B, C and F wait | W0 pins the payment and adjustment tables first, so B, C, F build against the contract and guarded calls |
| PGlite gaps (Vault, pg_cron, extensions) | Demo or SQL tests break | No-op wrappers; demo seed per workstream; demo smoke in every bar |
| `types.ts` conflicts | Lost types | Generator script; never hand-merge |
| Scope of F (four adapters, an agent, a spec) | Slips past week 6 | Phase-1 bar is test environments only; Tring is a skeleton; agent installer is phase 2 |
| Shared cart realtime load and races | Lost or duplicated lines | `client_line_id` unique; server-side upsert; e2e with three clients |
| Till sold before it is complete | An owner leaves RSS and lacks stock, offline or a receipt | Sales copy: in FBiH tirumi is the front of the till and the receipt stays on the certified device; offline and stock/recipes are phase 2 and must ship before claiming "replaces your till" |
| Serbia and Republika Srpska: the authority may treat our UI as an ESIR | Adapter unusable without approval | Send only items and payments, let the approved ESIR compose and issue; ask PURS and Poreska uprava RS in writing before selling (`till-legal-routes.md` §3, §6) |
| CRM consent mistakes | BiH fines up to 40,000,000 KM or 4 % (ZZLP Art 113(5)) | Ledger-only consent, SQL-enforced send gate, lawyer review of texts and processor agreement before the first real send |
| Shared checkout state (`restaurants/active`) | A build bundles the wrong pack | One worktree per agent; never two commands at once in one worktree |

### 5.3 Legal limits the code must respect (not legal advice; sources in the research files)

1. **No fiscal receipt issuing in FBiH.** tirumi is not a fiscal device; every sale goes through the venue's certified device (ZFS 81/09 Art 4(1), 33(1)); new certifications are barred until the new law applies (ZFT 9/26 Art 89(4)); under ZFT, receipt-issuing software needs RPZ approval (Art 32-33, 77, 79). The Tring route stays locked until a written Porezna uprava opinion says a front-end calling the maker's certified module needs no certificate of its own. Brčko: same as FBiH today.
2. **No guest card surcharge or platform fee**, anywhere in the schema; in FBiH a surcharge for a payment instrument is banned from about 13 Feb 2027 (ZPU 59/26 Art 64(5)); a service charge is legal only as a priced item on the certified price list (ZUD Art 11(5)).
3. **Card tips only after a Porezna uprava opinion** in BiH (`card_tips` locked for `ba-*` without `legal_opinion_ref`); cash tips may be recorded. Card tips are lawful in Croatia.
4. **Consent records per BiH ZZLP 12/25:** provable, specific, separate from loyalty joining, unticked, as easy to withdraw as to give (Art 9), right to object announced in the first marketing message (Art 23), no marketing to under-16s, no special-category notes, venue as controller and tirumi as processor with an agreement (Art 30), data in the EU/EEA, breach notice to the venue within 24 hours (proposal) so it can meet 72 hours.
5. **Reviews:** one neutral review request to everyone; no filtering by rating, no reward for a review (Google policy).
6. **Croatia:** fiscalize with the venue's own certificate; SHA-256 signing and TLS ≥ 1.2 from 1.1.2027 (Porezna notice of 06.07.2026).

---

## 6. Builder briefs (one paragraph each)

**W0 — Contracts and seams.** Create branch `p1/w0-contracts` in a new worktree `C:\Users\kerim\tirumi-wt\p1-w0`. Write `supabase/migrations/20261202000100_w0_contracts.sql` with exactly the objects of section 2: money bridges and helpers, VAT and jurisdiction columns, `order_items` snapshot columns, `table_sessions.crm_guest_id`, `payments`, `payment_allocations`, `check_adjustments`, `domain_events` + `emit_event`, `idempotency_keys` + `idem_begin/idem_finish`, `venue_features` + `feature_enabled`, `staff_permissions` + `has_permission`, the card-tip and FBiH fiscal guards, a first `check_view` without payments; RLS and grants on all of it. Create `src/contracts/{money,order,payment,guest,events,fiscal,idempotency,audit}.ts` with the types of section 2 and tested helpers (`allocate`, `toMinor`, `formatMoney`). Build the seams of 2.12: feature folders with stubs wired once into `App.tsx` and `admin-nav.ts`, the `Slot` component and the ten slots, the empty demo seed files, the pack-type additions, and `scripts/gen-db-types.mjs` (`npm run db:types`) that reproduces today's `types.ts` exactly before your change (prove it with a diff). Tests: SQL tests for every helper, guard and RLS rule; `npm run verify`; demo build. Two to three days; merge first.

**A — Modifiers and options.** In `p1/a-modifiers`, migrations `20261203*`: add `modifier_groups`, `modifier_options`, `menu_item_modifier_groups`; replace `price_order_lines` and `guest_place_order` so modifiers are validated, priced and snapshotted into `order_items.modifiers` (shape 2.3), with `order.placed` emitted; add `guest_get_modifiers` and `admin_save_modifier_group`. Build the admin modifier library and per-item linking (slots `admin.menu.tabs`, `admin.menu-item.panel`), the guest option picker (slot `guest.dish.options`), cart line identity including options, and options on the kitchen card and printed tickets. Extend pack provisioning (`scripts/provision/modifiers.mjs`) and give Casa Demo realistic groups (milk, size, extras, "no onion") in `src/demo/seed/phase1/modifiers.ts`. Do not touch payments, waiter screens or availability. Test bar 4.5 plus A's must-pass cases.

**B — Waiter ordering and the shared check.** In `p1/b-waiter` after W0, migrations `20261204*`: add `session_cart_lines` and `table_sessions.opened_via`; add `staff_open_check`, `staff_place_order`, the `guest_cart_*` RPCs and `another_round`; replace the join and tab functions listed in section 3B so a late joiner sees the shared cart and the tab. Build the waiter order-entry screen (grid, search, quick keys, guest label, idempotent send), the table check view on the waiter phone, the shared cart across phones (realtime, `client_line_id`), and "another round" for guests and waiters. Use A's option picker through its exported component when it is on `main` (guard until then) and mount E's pay sheet in `waiter.table.actions` once E merges. Never write payments yourself. Test bar 4.5 plus B's must-pass cases, including a three-client e2e.

**C — Guest CRM.** In `p1/c-crm`, migrations `20261205*`: build the tables of 2.7 and 3C, the guest join flow after the order is sent (phone, separate unticked marketing boxes, WhatsApp confirmation), the append-only consent ledger and the guest page (see, correct, export, delete, withdraw), stamp-card loyalty earned from `payment.recorded` with the daily cap and refund reversal, reward and discount-code redemption through E's `apply_adjustment` (guarded until E merges), the three automations (welcome, win-back, neutral on-screen review ask) with a fixed per-guest holdout, segments, campaign sending through `crm-send` (WhatsApp Cloud API and email adapters) with the consent and suppression gate in SQL, masked identifiers in staff views, and the data-request and retention jobs. Read `crm-research.md` sections 6.1-6.8 first; the lawyer items there stay flagged in the UI copy as drafts. Test bar 4.5 plus C's must-pass cases.

**D — Dayparts, daily menu, stock 86.** In `p1/d-menu-time`, migrations `20261206*`: add `menu_dayparts`, `menu_item_dayparts`, `daily_menus`, `daily_menu_entries`, `menu_item_stock`, `menu_items.unavailable_until`; replace `menu_item_orderable` and `log_menu_item_availability`; add the stock-decrement trigger, `stock_restore` (for E), `stock_daily_reset` with its own pg_cron job, and the admin RPCs. Build the daypart and daily-menu editors, stock counters with "86 until end of service" from the kitchen display and the waiter app, guest-menu daypart behaviour, and a published daily menu on the restaurant website. Keep `menu_item_stock` ready for phase-2 recipes. Test bar 4.5 plus D's must-pass cases.

**E — Till core.** In `p1/e-till` after W0, migrations `20261207*`: add `shifts`, `cash_movements`, `z_reports`, the void columns and the RPCs of section 3E (`record_payment`, `void_payment`, `record_refund`, `void_order_line`, `apply_adjustment`, `transfer_lines`, `merge_checks`, shifts and cash, `x_report`, `close_day`, `accounting_export`, `check_view`); replace the functions in E's list, keeping `record_table_payment` and `record_order_refund` as wrappers that pass today's `payment-safety` tests. Build the till screen (checks, split by item, guest, equal or amount, pay with change, discount, void, transfer, merge), the pay sheet B mounts, shifts with cash count, X report, day close with Z and CSV export. Enforce permissions, reasons, audit and events on every money action, and the jurisdiction rules of 3E (FBiH: fiscal number from the device, "Ovo nije fiskalni račun"). Test bar 4.5 plus E's must-pass cases. E is the critical path: merge as early as the bar allows.

**F — Connector layer.** In `p1/f-connectors`, migrations `20261208*`: write the open POS API spec (`docs/connectors/`, OpenAPI and AsyncAPI, HMAC webhooks, agent WebSocket, the envelope and events of 2.8), the `connectors`, `connector_deliveries` and `fiscal_documents` tables, `connector_post_order`, `fiscal_record_result` and the replacement of `set_order_fiscalization`; build the outbox dispatcher edge function with retries and dead-lettering, the `FiscalAdapter` implementations `manual`, `rs-esir-service` (sandbox), `hr-cis` (test CIS, spec v2.7, SHA-256), `ba-srp-ofs` (agent, OFS test environment) and `ba-fbih-tring` as an emulator-only skeleton that stays locked, and the venue agent skeleton in `agent/` (WebSocket, local queue, no blind fiscal retries). Read `till-legal-routes.md` and `rss-fiscal-and-makers.md` §5.3 first. Never enable a fiscal flag in a pack or seed. Test bar 4.5 plus F's must-pass cases.
