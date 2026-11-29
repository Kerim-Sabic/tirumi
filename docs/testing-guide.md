# Testing guide

## The suites

| Suite | Command | Runtime | What it protects |
|---|---|---|---|
| Unit + SQL integration | `npm test` | ~3.5 min | Pricing helpers, tips, i18n, cart store, ticket rendering, payment badge semantics, analytics sanitisation, Monri payload parsing, the restaurant packs, the offline demo's backend, and the money rules against a **real PostgreSQL** |
| SQL integration alone | `npx vitest run supabase/tests/` | under a minute | The money rules, against a **real PostgreSQL** |
| End-to-end | `npm run test:e2e` | ~9 min with 8 workers | Guest, kitchen, waiter, owner and website screens in mobile Chrome, mobile Safari and desktop |
| Everything + gates | `npm run verify` | ~5 min | typecheck → lint → unit + integration → secret scan → production build |
| White-label: nothing left behind | `npm run leaks` | a few minutes | The `fixture` and `casademo` packs' sites show no trace of any other pack |

Totals on 2026-11-21, before the code was moved to this repository: **2,133
unit + integration tests** (166 files) and **30 browser spec files**, which
made 1,102 runs across the three browser projects, plus 120 for the second
site's own build. Run the suites for today's numbers.

---

## SQL integration tests — how they work

`scripts/db-harness.mjs` boots **PGlite** (PostgreSQL compiled to WASM),
applies `supabase/tests/harness/00_shim.sql` (a minimal stand-in for the
Supabase-managed pieces: the `anon`/`authenticated`/`service_role` roles, an
`auth.users` table, an `auth.uid()` that reads a settable claim, a `storage`
schema and the realtime publication), then applies **the schema in
`supabase/migrations`** (the baseline file, then any later migration in order).

That means the tests exercise the real triggers, the real PL/pgSQL, the real
constraints and the real planner — not a mock. No Docker, no network, no
Supabase project.

```bash
npx vitest run supabase/tests/payment-safety.test.ts          # 41 money tests
npx vitest run supabase/tests/merchandising-analytics.test.ts # 24 commerce tests
```

Impersonate a user inside a test with `actAs(db, userId)`; it sets
`request.jwt.claim.sub`, which the shim's `auth.uid()` reads — the same
mechanism `has_role()` and `is_staff_member()` depend on in production.

### What the money suite asserts

- A guest cannot influence the total, the unit price, or the tip cap.
- A sold-out item is refused, by name.
- Quantities are clamped; negative tips floor at zero.
- A card order is created `awaiting_payment`, has **no** ticket, and does not
  appear in any kitchen query.
- Pay-at-table orders are released immediately with exactly one ticket.
- An approved callback releases the order **once**; a duplicate is inert.
- A wrong-amount or wrong-currency callback does **not** release and does not
  mark paid.
- A late `pending` callback cannot un-pay a paid order.
- A declined callback parks the order in `payment_failed`, still out of the
  kitchen.
- The guest can switch a failed card order to pay-at-table — unless a payment is
  still in flight.
- Direct writes to `payment_status` / `total` are rejected.
- Illegal status transitions are rejected; the normal flow is allowed.
- Only staff can record payment; cash and POS terminal stay distinct.
- Only a manager can cancel a paid order or refund, and never more than was paid.
- Every financial action writes an audit row naming the actor.
- Exactly one device can claim a ticket print; a failed print re-queues.

### What the commerce suite asserts

- A sold-out item is never recommended, however high its priority.
- Nothing already in the cart is recommended.
- A burger does not suggest another burger — unless the admin typed it as
  `upgrade_to` or `add_on`.
- Time windows and language restrictions are honoured.
- After-meal suggestions never leak into the cart placement.
- The internal `margin_score` never appears in a guest-facing result.
- Search finds Bosnian names and shows sold-out matches as unavailable.
- Analytics drops unknown events, strips non-scalar props, caps batches, and is
  not directly writable by `anon`.
- Reconciliation keeps the three settlement channels separate, excludes
  `awaiting_payment` and `cancelled` orders from revenue, and surfaces money
  owed and rejected callbacks.

---

## End-to-end tests

```bash
npm run test:e2e                       # all three projects
npx playwright test --project=mobile-chrome
npx playwright test --ui               # interactive
```

First run needs browsers: `npx playwright install chromium webkit`.

The suite builds a restaurant pack (`restaurants/README.md`) and its specs are
written against the `fixture` pack: two made-up restaurants, Zelena Bašta and
Stari Mlin. `playwright.config.ts` and `vitest.config.ts` set
`RESTAURANT=fixture` unless you name another pack; a build you serve yourself
must be of the same pack (`RESTAURANT=fixture npx vite build --mode e2e`).

### On a port of your own

`npm run test:e2e` builds the site and serves it on port 4173. When that port
is taken, or several checkouts run at once, build and serve it yourself and
point the suite at it with `E2E_BASE_URL`:

```bash
RESTAURANT=fixture npx vite build --mode e2e --outDir .scratch/dist-e2e --emptyOutDir
npx vite preview --mode e2e --outDir .scratch/dist-e2e --port 4391 --strictPort &
E2E_BASE_URL=http://localhost:4391 npx playwright test --workers=8
```

### The second site of a pack

A pack may hold more than one restaurant, each with a site of its own. Two
specs (`e2e/second-venue-own-site.spec.ts`, `e2e/admin-roles.spec.ts`) test the
`fixture` pack's second site, Stari Mlin, and skip themselves in the ordinary
run. They need that site's build and `E2E_HOME_VENUE`:

```bash
RESTAURANT=fixture VITE_HOME_VENUE=stari-mlin npx vite build --mode e2e --outDir .scratch/dist-e2e-stari-mlin --emptyOutDir
RESTAURANT=fixture VITE_HOME_VENUE=stari-mlin npx vite preview --mode e2e --outDir .scratch/dist-e2e-stari-mlin --port 4392 --strictPort &
E2E_HOME_VENUE=stari-mlin E2E_BASE_URL=http://localhost:4392 \
  npx playwright test e2e/second-venue-own-site.spec.ts e2e/admin-roles.spec.ts
```

`e2e/look-shots.spec.ts` takes pictures rather than testing anything and runs
only when `LOOK_SHOTS` names a folder to put them in.

### Safety properties of the harness

The E2E suite **cannot** reach a real Supabase project or a real payment
endpoint, by construction:

1. The build runs with `--mode e2e`, loading `.env.e2e`, which points at
   `https://e2e.invalid`.
2. Every `/rest/v1/**` and `/functions/v1/**` request is intercepted in
   `e2e/fixtures.ts`.
3. The interception fixture is `auto: true` — Playwright fixtures are lazy, and
   a spec that forgot to destructure `state` would otherwise run with no stubs
   at all.
4. `serviceWorkers: 'block'` — the PWA worker would otherwise serve menu
   requests itself and bypass interception.

If an interception is ever missed, the request fails against a non-existent
host rather than quietly hitting production.

### What the E2E suite covers

**The guest:** discovery and search; the three payment methods; no preselected
tip; payment recovery (reload mid-payment, unresolved confirmation, decline,
switch to pay-at-table); paused ordering; suggestions and promotions; menu-only
restaurants; reservations; Arabic RTL direction and no horizontal overflow;
Bosnian `lang`; every interactive control having an accessible name; 44 px tap
targets; dialog semantics and Escape-to-close; reduced motion.

**The staff** (signed in through `e2e/staff-fixtures.ts`): the kitchen display
and its slow-down warnings, the waiter app, held orders, lock-screen alerts,
ticket printing, the end of the day.

**The owner:** the dashboard, payments, promotions, QR codes, roles, the menu's
delete and undo, the first-run tour.

**The sites:** each restaurant's website, the entry page that sends a guest to
the right restaurant, the TV menu in light and dark.

---

## Adding a test

**A money rule → SQL integration test.** If a rule can be stated as "the
database must never allow X", it belongs in `supabase/tests/`, because that is
the only layer an attacker cannot skip.

**A guest-visible behaviour → E2E.** Assert what a guest would notice, not the
implementation. `getByRole` over CSS selectors.

**A pure function → unit test.**

Do not test a money rule only in the UI. The UI is the least authoritative place
it is enforced.

---

## Continuous integration

`.github/workflows/ci.yml` runs on every push to `main` and on every pull
request:

```yaml
- run: npm ci
- run: npm run typecheck
- run: npm run lint
- run: npm test                        # unit and SQL integration
- run: npm run scan:secrets
- run: npm run leaks                   # the made-up restaurant shows no trace of another
- run: npm run build:demo              # the offline demo builds
```

One check stays on a developer's machine, to be run before a merge: the
browser suite, `npm run test:e2e`, and the second site's two specs above.

---

## Known gaps

- **The browser suite does not run in CI.** It runs on a developer's machine
  before a merge (see above).
- **The browser suite tests one pack.** Its specs name the `fixture` pack's
  dishes and restaurants; the `casademo` pack is checked by `npm run leaks`
  and the offline demo's own tests, not by the browser suite.
- **No visual regression testing.** Deliberate: screenshot diffs on a
  motion-heavy interface are mostly noise.
- **No load testing.** Worth doing before a busy weekend; the realistic
  bottleneck is Realtime fan-out on the kitchen screen, not the database.
- **The Monri sandbox has not been exercised** — no credentials exist yet. Every
  callback case is covered against real SQL, but the provider handshake itself
  is untested. See `docs/monri-go-live.md` §5.
