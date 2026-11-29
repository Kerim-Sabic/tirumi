# tirumi

**tirumi** (always lowercase: “ti” is you, the guest; “mi” is we, the venue) is
QR ordering, kitchen and bar display, floor service and back office for cafés
and restaurants, built in Sarajevo by Horalix d.o.o.

Guests scan the QR code on the table and order from the phone’s browser, in
Bosnian, English or Arabic (right to left): no app, no account. Orders land on
the kitchen and bar screens and on the waiters’ phones; the owner gets the
day’s numbers, analytics, menu engineering, reservations and the day close.

It is **white-label**: one codebase, and every restaurant is a *pack*, a folder
of its own facts, colours, words and files (`restaurants/<id>/`). The code
under `src/` names no restaurant.

> What tirumi deliberately does not do is written down too: it is not a fiscal
> device ([docs/fiscalization-workflow.md](docs/fiscalization-workflow.md)), and
> online card payment stays off until a payment provider issues the merchant
> account ([docs/monri-go-live.md](docs/monri-go-live.md)).

## Folder layout

```
/                   the product app (React + Vite + Supabase)
  src/              the app: guest menu, kitchen, waiter, floor monitor, admin, restaurant websites
  restaurants/      one folder per restaurant ("pack"), the defaults in _base/, and the pack contract
    casademo/       Casa Demo, a fictional restaurant: the offline demo (the default pack)
    fixture/        two made-up restaurants the tests run against
  supabase/         the database (one baseline migration, the source of truth), edge functions, SQL tests
  scripts/          build tools, pack tools, provisioning, demo capture
  e2e/              browser tests (Playwright)
  docs/             how things work and how to run them
website/            the marketing website (Astro), with the free website check
  site/             the site itself (en + bs), its Netlify functions and their tests
  docs/             the website plan and the market research behind it
```

## Try the app in two minutes: the offline demo

No server, no database, no account: the demo runs the whole product in the
browser, with Casa Demo’s menu and ten weeks of sample trading.

```bash
npm install
npm run dev:demo          # http://localhost:8080
npm run build:demo        # a static demo in dist-demo/
```

Open `/`: every screen is one tap away and already signed in. Keep the tabs in
one browser and an order placed on the guest tab appears on the kitchen tab.
[docs/demo-mode.md](docs/demo-mode.md) explains how it works.

## Run the website

```bash
cd website/site
npm install
npm run dev               # http://localhost:4321
npm run build && npm run check
npm run test:grader       # unit tests of the website check
```

The website check (`/tools/website-check/`) needs Netlify Functions for real
traffic, and a free Google PageSpeed Insights key (`PSI_API_KEY`) for speed
results; [website/site/README.md](website/site/README.md) has the details.

## A restaurant of your own

```bash
npm run new -- <id>       # scaffold restaurants/<id>/ from a handful of facts
npm run use <id>          # switch this checkout to it
npm run dev               # needs a Supabase project: see .env.example
```

[docs/new-restaurant.md](docs/new-restaurant.md) is the whole path: the menu,
the database ([docs/new-restaurant-database.md](docs/new-restaurant-database.md),
one Supabase project per customer), hosting, QR codes and staff.
[restaurants/README.md](restaurants/README.md) is the pack contract.

## Commands (app)

| Command | What it does |
|---|---|
| `npm run dev` / `npm run dev:demo` | Dev server for the pack that is switched on / the offline demo |
| `npm run build` / `npm run build:demo` | Production build / static demo build |
| `npm run use [<id>]` | Show or switch the pack; `-- --list` lists them |
| `npm run typecheck` · `npm run lint` · `npm test` | TypeScript, ESLint, unit and SQL tests (on the fixture pack) |
| `npm run test:e2e` | Browser tests ([docs/testing-guide.md](docs/testing-guide.md)) |
| `npm run scan:secrets` | Fails on anything that looks like a committed credential |
| `npm run verify` | typecheck, lint, tests, secret scan, build |

## Documentation

| | |
|---|---|
| [docs/demo-mode.md](docs/demo-mode.md), [docs/demo-guide.md](docs/demo-guide.md) | The offline demo, and how to walk someone through it |
| [docs/new-restaurant.md](docs/new-restaurant.md), [docs/new-restaurant-database.md](docs/new-restaurant-database.md) | A new restaurant, step by step; its database, functions and first owner |
| [restaurants/README.md](restaurants/README.md) | Packs: the contract |
| [docs/order-state-machine.md](docs/order-state-machine.md) | What an order may do, enforced in the database |
| [docs/kitchen-and-printing.md](docs/kitchen-and-printing.md), [docs/printing.md](docs/printing.md) | Kitchen display and ticket printers |
| [docs/reservations.md](docs/reservations.md), [docs/whatsapp-messages.md](docs/whatsapp-messages.md) | Reservations and their messages |
| [docs/measuring-upsell.md](docs/measuring-upsell.md), [docs/suggestions-and-timing.md](docs/suggestions-and-timing.md), [docs/growth-and-merchandising.md](docs/growth-and-merchandising.md) | Suggestions and how they are measured |
| [docs/fiscalization-bih.md](docs/fiscalization-bih.md), [docs/fiscalization-workflow.md](docs/fiscalization-workflow.md) | Fiscal law in the Federation of BiH, and how the app sits beside a fiscal device |
| [docs/monri-payments-architecture.md](docs/monri-payments-architecture.md), [docs/monri-go-live.md](docs/monri-go-live.md) | Online card payment (built, switched off) |
| [docs/product-metrics.md](docs/product-metrics.md), [docs/master-product-audit.md](docs/master-product-audit.md) | What the analytics record; a product audit |
| [docs/restaurant-staff-training.md](docs/restaurant-staff-training.md) ([bosanski](docs/restaurant-staff-training.bs.md)), [docs/demo-reset.md](docs/demo-reset.md) | Training staff; resetting tables after a demo |
| [docs/testing-guide.md](docs/testing-guide.md) | The test suites |

## Licence

Proprietary. © Horalix d.o.o. All rights reserved. The source is published for
reading; using it needs Horalix’s permission. The fonts are under their own open
licences (`public/fonts/LICENSES.md`, `restaurants/_base/fonts/LICENSE.md`,
`website/site/scripts/fonts`).
