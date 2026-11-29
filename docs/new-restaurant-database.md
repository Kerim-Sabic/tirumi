# A new restaurant's database

From "I have a pack" (`restaurants/<pack>/`) to "the owner signs in to the
admin". A pack is made with `npm run new -- <pack>`; `docs/new-restaurant.md`
is the whole way, of which this is step 5. One restaurant pack gets one Supabase project of its own: its own
database, its own accounts, its own functions. Nothing is shared with any
other customer.

Written against Supabase CLI 3.2.0 on 19 November 2026. Every command is run
from the repository root. `<pack>` is the pack's folder name, `<ref>` the
project's ref (the letters before `.supabase.co` in its address).

The short version, once the pack is ready:

```
node scripts/provision/cli.mjs check <pack>
npx supabase@latest login
npx supabase@latest link --project-ref <ref>
npx supabase@latest db push --remote
node scripts/provision/cli.mjs sql <pack> --project-ref <ref>
npx supabase@latest db query --remote --file supabase/provision/<pack>/provision.sql
npx supabase@latest db query --remote --file scripts/provision/verify.sql
npx supabase@latest secrets set --env-file supabase/provision/<pack>/functions.env
npx supabase@latest functions deploy --use-api
node scripts/provision/cli.mjs owner --project-ref <ref> --email <the owner's email>
```

The rest of this page says what each line does, what to expect, and what to
do when it says no.

## How it works, and why

The schema has one source: the files in `supabase/migrations`. The first
is one baseline, `supabase/migrations/20261201000000_baseline.sql`, that holds the whole
schema; later changes come as new migrations after it. Applied to an empty
project, the baseline leaves two placeholder venue rows ("Restaurant 1" and
"Restaurant 2", slugs `venue-1` and `venue-2`, with the ids above), their
settings rows and the general suggestion rules. It holds no menu, no floor and
no accounts. Provisioning takes these two rows over for the pack's own venues.

A new project therefore takes two steps:

1. **The schema**, exactly as it is (the baseline file). Nothing in it is changed or
   skipped, so every project has the same schema, the same functions and the
   same access rules, and every migration that arrives later applies to
   every customer the same way.
2. **The provisioning script**, made from the pack by `scripts/provision`.
   On a database nobody has used yet it takes the placeholder venue rows over
   and writes the pack's venues, settings, floor and menu. It is one SQL
   statement: it happens whole or not at all.

Why the script and not a copy of the schema per customer: with two sources
for one schema, sooner or later a customer runs on a schema nobody tested.
What the baseline leaves behind is small and known, the script replaces it
mechanically, and `supabase/tests/provisioning.test.ts` fails if anything of
another restaurant is left in any column of any table.

The script is safe to run again and safe to run by mistake:

- Run twice, it changes nothing the second time.
- On a database that is this pack's already, it only adds what is missing: a
  venue the pack gained, a floor where there is none, a menu where there is
  none. Settings, floor and menu that exist are the restaurant's own by then
  (edited in the admin) and are never touched.
- On a database that belongs to another restaurant and has been used (it has
  orders, staff, tables or reservations), it stops before changing anything:
  `This database is already a restaurant's ... Nothing was changed.`

## 1. The pack's part

A pack says who it is in `pack.ts` (`restaurants/types.ts`). How its
database starts is its second part, `setup.ts` (`restaurants/types-data.ts`):

```ts
import { defineSetup } from '../types-data';
import menu from './menu/<venue>.json';

export default defineSetup({
  venues: {
    '<venue slug>': {
      mode: 'ordering',                      // or 'menu-only'
      printHeader: 'Name on the tickets',    // left out: the venue's name
      printFooter: 'Hvala / Thank you',
      orderingHours: { open: '09:00', close: '23:00' },   // left out: whenever the doors are open
      reservations: { open: '12:00', close: '21:00', maxParty: 8 },   // left out: off
      floor: [
        { name: 'Terrace', tables: [1, 2, 3, 4] },
        { name: 'Dining room', tables: [5, 6, 7, 8, 9, 10] },
      ],
      menu,
      translation: { about: '<Name>, a grill restaurant in <city>', keepNames: ['<Name>', 'Ćevapi'] },
    },
  },
});
```

Every field can be left out. A pack with no `setup.ts` at all gets its venues
by name, ordering on, no floor and no menu, and the owner draws the floor and
enters the menu in the admin. `restaurants/fixture/setup.ts` is a complete
small example.

Two rules the check enforces:

- The pack's default venue has `dbId: 'a5000000-0000-4000-8000-000000000001'`.
  The database gives that row to a request that names no restaurant
  (`default_venue()` in `supabase/migrations/20261201000000_baseline.sql`).
  A second venue may use `a5000000-0000-4000-8000-000000000002`; further ones
  any UUID of their own.
- A venue's slug is 2 to 40 lowercase letters, digits and hyphens.

### The menu

The menu is a JSON file in the pack, `restaurants/<pack>/menu/<venue>.json`.
Someone who does not write code fills in a spreadsheet instead:
`scripts/provision/templates/README.md` explains the columns, and

```
node scripts/provision/cli.mjs menu-import the-menu.csv --out restaurants/<pack>/menu/<venue>.json
```

turns it into the pack's file, or says what is wrong, one sentence a row:

```
the-menu.csv: 3 things to put right before this menu can be loaded:
  - Row 2 (Burger): the price is missing.
  - Row 3 (Salad): "lactose" is not an allergen the app knows (did you mean "dairy"?). Use: gluten, dairy, ...
  - Row 4 (burger): this name is on the menu twice (first: Row 2 (Burger)). ...
```

Names and descriptions in Bosnian and Arabic may be left empty; Admin → Menu
→ Translate fills them in once the translator is set up (step 7). Photos are
paths on the site or full addresses; a dish without one shows none.

### Check it

```
node scripts/provision/cli.mjs check <pack>
```

```
restaurants/fixture: ready
  Zelena Bašta (zelena-basta): takes orders, reservations on, 10 tables in 2 sections
    menu: 3 courses, 5 sections, 11 dishes; 11 without a photo; 5 without a cost (the owner can add costs in Admin → Menu)
```

## 2. Create the project

In the Supabase dashboard (New project), or:

```
npx supabase@latest login
npx supabase@latest projects create "<restaurant name>" --org-id <org id> --region eu-central-1 --db-password "<a long password>"
```

Keep the database password in a password manager; it is asked for below.
Note the project's ref. Then tie this checkout to it:

```
npx supabase@latest link --project-ref <ref>
```

The link is kept in `supabase/.temp/` (not committed). Before working on
another customer's project, link again: every `--remote` command below goes
to the project that is linked.

In the dashboard, Authentication → Sign In / Providers: turn **Allow new
users to sign up** off. The app never signs anyone up from the browser:
owners and admins are appointed, waiters are created in Admin → Waiters.

## 3. The schema

```
npx supabase@latest db push --remote
```

It lists the migrations it will apply (the baseline, and any added after it)
and asks before it does. In CLI 3.x `db push` goes to the local stack unless
`--remote` is given.

## 4. The restaurant

```
node scripts/provision/cli.mjs sql <pack> --project-ref <ref>
```

```
supabase/provision/fixture/provision.sql  (22 KB)
  Zelena Bašta: 10 tables in 2 sections, 11 dishes in 3 courses
  the database's own calls go to https://<ref>.supabase.co/functions/v1/
supabase/provision/fixture/functions.env  (what the functions are told; no secret in it)
```

Both files are written to `supabase/provision/<pack>/` (not committed). The
project's ref is needed because the database calls two of its own functions
(lock-screen alerts, WhatsApp messages about a reservation) and the script
aims those calls at this project. Apply it:

```
npx supabase@latest db query --remote --file supabase/provision/<pack>/provision.sql
```

It answers `DO`. If it answers with a sentence instead, nothing was changed;
the sentence says why. The dashboard's SQL editor takes the same file (paste
it whole and run), and so does `psql -f`.

What the script writes:

| | |
| --- | --- |
| `venues` | One row per venue of the pack (slug, name, live or not). A venue row of another restaurant is removed with everything of its. |
| `restaurant_settings` | One row per venue: ticket header and footer, ordering or menu only, pay at the table, ordering hours, reservations. Everything else starts at the schema's defaults. The room code is drawn by the database. |
| `sections`, `tables` | The floor. Each table draws its own QR token in the database as it is made: no token is in the script, and no two projects share one. |
| `categories`, `subcategories`, `menu_items` | The menu: names and descriptions in English, Bosnian and Arabic, price, cost, station, kind of dish, allergens, dietary tags, photo, preparation time, portion, featured dishes. |
| `staff_push_url()`, `reservation_messages_url()` | The two addresses the database calls (alerts and WhatsApp messages). A fresh database has them as NULL, so it calls nothing; the script aims them at this project. |
| `pg_net` | Switched on, where the server offers it: it sends those calls. |
| `restaurant_settings.print_header`'s default | Made empty, so a settings row made later carries no restaurant's name. |

### Check it

```
npx supabase@latest db query --remote --file scripts/provision/verify.sql
```

One row, which changes nothing:

| Column | Should be |
| --- | --- |
| `venues`, `ticket_headers` | The pack's venues and nothing else. |
| `tables`, `dishes` | What `check` said. |
| `owners` | 0 until step 8, then 1. |
| `database_calls_functions_at` | `https://<ref>.supabase.co/functions/v1/notify-staff`, this project's ref. |
| `pg_net_on` | true. If false: Dashboard → Database → Extensions → pg_net, then apply `provision.sql` again. |
| `scheduled_jobs` | 5. If 0, pg_cron was not there when the schema was applied: switch it on (Dashboard → Database → Extensions → pg_cron) and run `npx supabase@latest db query --remote --file scripts/provision/schedule.sql`. |
| `photo_bucket` | true: the `menu-images` storage bucket the admin uploads dish photos to. |

## 5. Secrets

"Secrets" is Supabase's word for what a project's functions are told. Most
of these are not secret at all and come from the pack:

```
npx supabase@latest secrets set --env-file supabase/provision/<pack>/functions.env
```

| Name | What it is for | When it is not set |
| --- | --- | --- |
| `ALLOWED_ORIGINS` | The sites that may call the payment and translation functions from a browser: the pack's `sites`, plus `functions.extraOrigins` in `setup.ts`. | Only `http://localhost:8080` and `:5173`: card payment is refused from the real site. |
| `STAFF_EMAIL_DOMAIN` | The domain of a new waiter's made-up sign-in address. Only a pack that sets `functions.staffEmailDomain` has it. | `waiter.staff.local`. Any `waiter.<name>.local` address is recognised as a waiter's. |
| `TRANSLATE_ABOUT_<VENUE>` | One line about the venue for the menu translator. | `<name>, a restaurant`. |
| `TRANSLATE_NAMES_<VENUE>` | Names on the menu that stay names in every language. | The venue's name and a general list of product names. |

`<VENUE>` is the venue's slug in capitals with every other character as `_`
(`zelena-basta` → `ZELENA_BASTA`).

The real secrets are never in a pack and never written by a script. Set each
one by hand, only for the feature that needs it:

```
npx supabase@latest secrets set NAME="value" OTHER_NAME="value"
```

| Feature | Secrets | Where they come from |
| --- | --- | --- |
| Menu translation (Admin → Menu → Translate) | `TRANSLATE_API_URL` (the full address of an OpenAI-compatible chat completions endpoint), `TRANSLATE_API_KEY`, `TRANSLATE_MODEL`. All three. | The AI provider's console. Without them the button answers "Translation is not set up" and names these three. A project on Lovable needs none: `LOVABLE_API_KEY` is used when these are not set. |
| Lock-screen alerts for waiters | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | `npm run vapid:keys` prints a new pair. One pair per project. |
| Card payments | `MONRI_MERCHANT_KEY`, `MONRI_AUTHENTICITY_TOKEN`, `MONRI_ENVIRONMENT` (`test` or `production`), `MONRI_CALLBACK_URL` (`https://<ref>.functions.supabase.co/monri-webhook`), optional `MONRI_CURRENCY` | The restaurant's own Monri contract: `docs/monri-go-live.md`. Until they are set the card button cannot be switched on. |
| WhatsApp messages about reservations | `WHATSAPP_TOKEN`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_PHONE_ID` (or `WHATSAPP_PHONE_ID_<VENUE>` for a venue with a number of its own) | The restaurant's own Meta business: `docs/whatsapp-messages.md`. Until they are set nothing is sent and nothing fails. |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are given
to the functions by Supabase itself.

## 6. The functions

```
npx supabase@latest functions deploy --use-api
```

All eleven, with the sign-in rules in `supabase/config.toml` (which function
checks a Supabase sign-in at the door and which checks its caller itself).
`--use-api` builds them on Supabase's side; without it the CLI needs Docker.
No Lovable is involved anywhere on this page.

## 7. The owner

The first account, an admin of every venue in the database:

```
node scripts/provision/cli.mjs owner --project-ref <ref> --email <the owner's email>
```

It asks for two things and shows neither as it is typed:

- the project's `service_role` key (Dashboard → Project Settings → API keys,
  or `npx supabase@latest projects api-keys --reveal`), used once to create
  the account and its role;
- a password for the owner, at least 10 characters.

The key and the password are held in memory for that one run. They are not
written to a file, not printed and not kept. (For a script, the same two can
be given as the environment variables `SUPABASE_SERVICE_ROLE_KEY` and
`OWNER_PASSWORD` of that one command.) Run again for the same address, it
finds the account, leaves its password alone and says `It is the owner
already.`

Without the tool: Dashboard → Authentication → Users → Add user (with "Auto
Confirm User" on), then run what this prints in the SQL editor:

```
node scripts/provision/cli.mjs owner --email <the owner's email>
```

Everyone else is appointed from the admin: more owners and each venue's
admins in Admin → Team, waiters and the kitchen tablet in Admin → Waiters.

## 8. The site

The site build needs three values, all public:

```
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_PROJECT_ID=<ref>
VITE_SUPABASE_PUBLISHABLE_KEY=<the anon / publishable key>
```

The key is the one called `anon` (or "publishable") in
`npx supabase@latest projects api-keys`. Set the three in the site's hosting
settings together with `RESTAURANT=<pack>` (`.env.example` lists them), build
and publish. The owner then signs in at `https://<the site>/admin/login`.

## Later

- **A migration arrives** (a new file in `supabase/migrations`): `npx
  supabase@latest db push --remote` for each customer's project, linked one
  at a time. The provisioning script is not needed again.
- **The menu file was wrong, before opening**: correct it and
  `node scripts/provision/cli.mjs sql <pack> --project-ref <ref> --replace-menu <venue slug>`,
  then apply the file. The venue's menu is taken out and loaded again. Once
  the venue has taken an order this is refused, and the menu is edited in
  Admin → Menu.
- **The pack gains a venue**: add it to `pack.ts` and `setup.ts`, make the
  script again and apply it. The new venue is added; the open one is not
  touched.
- **Settings and floor after the first run** are the restaurant's own: change
  them in Admin → Service and Admin → Tables. Running the script again does
  not write them.
- **A venue's slug** is how the script knows a database is this pack's. Do
  not change it for a restaurant that is open.

## Trying it on this computer first

With Docker running, a whole Supabase stack on this computer (it applies the
schema as it starts):

```
npx supabase@latest start -x studio,imgproxy,logflare,vector,supavisor,mailpit,realtime
node scripts/provision/cli.mjs sql <pack> --project-url http://host.docker.internal:54321
npx supabase@latest db query --file supabase/provision/<pack>/provision.sql
npx supabase@latest db query --file scripts/provision/verify.sql
npx supabase@latest functions serve --env-file supabase/provision/<pack>/functions.env
node scripts/provision/cli.mjs owner --project-url http://127.0.0.1:54321 --email you@example.com
npx supabase@latest stop
```

`npx supabase@latest status` prints the local keys. The site then runs
against it with `VITE_SUPABASE_URL=http://127.0.0.1:54321` and the local
anon key.

## What is fixed, and not a setting yet

Do not promise a customer otherwise. Each of these is built into the schema
or the functions, not chosen per restaurant.

| What | Where it is fixed |
| --- | --- |
| **Three languages: English, Bosnian, Arabic.** They are columns (`name`, `name_bs`, `name_ar`, and the same for descriptions and notes), not rows. English is the source; the translator writes the other two. Another language is a schema change and a change to every screen. | `categories`, `subcategories`, `menu_items` in `supabase/migrations`; `supabase/functions/translate-menu/index.ts` (the prompt); `src/lib/i18n.ts` |
| **The currency is the convertible mark (KM, BAM).** Prices are plain numbers; "KM" is printed and shown beside them, settings are named for it (`hold_first_order_km`, `hold_unpaid_km`), and card payments default to BAM. | `supabase/functions/_shared/ticket-layout.ts`; `supabase/functions/monri-create-payment/index.ts:37`; `restaurant_settings` in `supabase/migrations/20261201000000_baseline.sql` |
| **The time zone is Europe/Sarajevo.** The business day, reports, reservations, tickets and WhatsApp messages all use it. The scheduled jobs run at fixed UTC times chosen for it. | `business_day()` in `supabase/migrations/20261201000000_baseline.sql` and about fifty more places in it; `supabase/functions/_shared/ticket-layout.ts`; `supabase/functions/_shared/reservation-messages.ts` |
| **The trading day ends at 05:00**, not at midnight: an order at 01:30 belongs to the evening before. | `business_day()` in `supabase/migrations/20261201000000_baseline.sql` |
| **Fiscal rules are Bosnia and Herzegovina's.** The app does not fiscalise: staff ring each order into the certified fiscal device and mark it done. | `docs/fiscalization-bih.md`, `docs/fiscalization-workflow.md`; the `fiscalized` columns of `orders` in `supabase/migrations/20261201000000_baseline.sql` |
| **No alcohol on the menu.** The database refuses a dish of the kind "alcohol" (the menu check says so before it gets there). | `menu_items_no_alcohol` in `supabase/migrations/20261201000000_baseline.sql` |
| **Phone numbers without a country code are taken as Bosnian (+387)** when a WhatsApp message is addressed. | `supabase/functions/_shared/whatsapp.ts:159` |
| **Card payments are Monri's**, and WhatsApp messages are Meta's Cloud API. | `supabase/functions/_shared/monri.ts`, `supabase/functions/_shared/whatsapp.ts` |
| **The first venue's row id is the same in every database**, and a pack's default venue must use it. | `default_venue()` in `supabase/migrations/20261201000000_baseline.sql` |
| **The product's name is in inner names nobody sees**: the database's session settings (`tirumi.venue`, `tirumi.financial_ctx` and others), its lock names and its five scheduled jobs (`tirumi-close-tables` and others; two functions look their job up by that name). They are never shown to a guest or to staff and say nothing about whose database it is. | `supabase/migrations/20261201000000_baseline.sql`; `supabase/tests/provisioning.test.ts` |
| **A settings row of a taken-over venue starts from the schema's defaults**, which were tuned for a café (when a first order is held for a waiter, how long a table may sit idle, cost shares by kind of dish). They are sensible starting values, and all are in Admin → Service. | `restaurant_settings` in `supabase/migrations` |
| **The allergens, dietary tags and kinds of dish are fixed lists.** | `restaurants/types-data.ts`; `src/components/admin/MenuItemDialog.tsx`, `src/lib/dietary.ts` |

## What has been tried, and what has not

Tried on 19 November 2026, on the 105 migrations that were later squashed
into the baseline (the tests below now run on the baseline):

- In an in-process PostgreSQL with the schema applied
  (`supabase/tests/provisioning.test.ts`, 21 tests): the fixture pack ends
  as the only restaurant; no column of any table, no column default and no
  function names another restaurant; a guest
  reads the menu and orders through the app's own functions and the kitchen
  sees it; a second run changes nothing; a used database is refused.
- On a local Supabase stack (Docker; PostgreSQL 17.12, PostgREST, Auth,
  Storage, pg_cron, pg_net, the edge runtime): the schema and the
  fixture pack's script through `supabase db query --file`; the menu and an
  order through the real API with the anon key; the owner made by the tool
  and signed in through Auth; a dish photo uploaded; the five scheduled jobs;
  a waiter created and signed in through the deployed-style functions; the
  database's own call reaching this stack's `notify-staff`.

Not tried:

- **A hosted Supabase project.** No command on this page was run with
  `--remote`: `link`, `db push --remote`, `db query --remote`, `secrets set`,
  `functions deploy` and `projects create` are written from the CLI's own
  help, not from a run. Whether a hosted project lets the schema switch
  pg_cron on by themselves is the likeliest surprise; `verify.sql` shows it
  (`scheduled_jobs`), and `schedule.sql` is the remedy.
- **The sites allowed to call the functions** on a real gateway. The local
  gateway answers every origin itself, so the functions' own list was tested
  in `supabase/tests/functions-config.test.ts`, not through HTTP.
- **Translation, card payments, WhatsApp and lock-screen alerts end to end**:
  each needs a real account with its provider.
