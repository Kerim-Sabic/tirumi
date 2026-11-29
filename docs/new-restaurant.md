# A new restaurant, from nothing to live

This is the whole way, in order, for someone who was not in this project.
Each step says what to run and how to tell it worked. Every command is run
from the repository's root folder.

A restaurant here is a **pack**: one folder, `restaurants/<id>/`, that holds
everything that makes the app that restaurant's (its name, address, colours,
menu). The code itself names no restaurant. `restaurants/README.md` says how
packs work, if you want to know; you do not need it to follow this page.

Written on 21 November 2026 and tried on that day with Node 22.18 on Windows,
up to and including step 4 and the checks in step 8. Steps 5 to 7 use real
accounts and were not run for this page (see "What has not been tried").

## What you need

- This repository (GitHub `Kerim-Sabic/tirumi`, or your own fork of it) and Node 22. Once:
  `npm install`.
- From the restaurant: its name, address, phone, opening hours, which
  languages its guests read, its colours (a hex code like `#2f5d50`, from its
  logo or sign), its logo if it has one, and its menu.
- Later, for steps 5 and 6: a Supabase account (the database) and a Netlify
  account (the website). Step 5 lists the rest.

## 1. Make the pack

```
npm run new -- <id>
```

`<id>` is a short name for the folder and the web address of its menu:
lowercase letters, digits and hyphens, 2 to 40 of them, like `kafana-most`.
It cannot be changed once the restaurant is open, so choose it well.

In a terminal it asks one question at a time; Enter takes the suggestion in
[brackets]:

| Question | Example | If you press Enter |
| --- | --- | --- |
| The restaurant's name | `Kafana Most` | (needed) |
| A few words under the name | `Grill & Wine` | none |
| Its city | `Mostar` | (needed) |
| Its country, two letters | `BA` | `BA` |
| Its street and number | `Onešćukova 2` | (needed) |
| Its phone, as guests should read it | `+387 36 555 010` | (needed) |
| Opening hours | `Mon-Thu 10:00-22:00; Fri-Sun 10:00-24:00` or `daily 8-23` | none yet: the website shows no hours until you add them |
| Languages guests may read: `en`, `bs`, `ar`; the first is the default | `bs, en` | all three, English first |
| Its currency | `BAM` | `BAM` (prices shown as "12.50 KM") |
| Its colour, for buttons, links and the band on the menu | `#2f5d50` | (needed) |
| A second colour, for allergens, "popular" and warnings | `#b0412e` | a warm ochre |
| The headings' face | `lora`, `cormorant`, `playfair`, `fraunces` or `outfit` | `lora` |
| Its look | `classic` (a café: cards, round corners) or `ristorante` (a printed menu: ivory, ink, square corners) | `classic` |
| Its website's address | `https://kafanamost.ba` | `https://<id>.netlify.app`, until the domain is known |
| How many tables, numbered from 1 | `14` | 10 |
| Its logo, an SVG or PNG file | `C:\Users\me\Downloads\logo.svg` | none: the app icons show its first letter |

Every question is also a flag, so it runs without a terminal (a script, an
agent, CI): `--name`, `--tagline`, `--city`, `--country`, `--address`,
`--phone`, `--hours`, `--languages`, `--currency`, `--primary`, `--accent`,
`--font`, `--look`, `--url`, `--tables`, `--logo`. Add `--yes` to take the
suggestion for everything not given. For example:

```
npm run new -- kafana-most --name "Kafana Most" --tagline "Grill & Wine" --city Mostar --address "Onešćukova 2" --phone "+387 36 555 010" --hours "Mon-Thu 10:00-22:00; Fri-Sun 10:00-24:00" --languages bs,en --primary "#1d4e5f" --font fraunces --yes
```

A few more for those who need them are listed at the top of
`scripts/pack/new.mjs` (reservations, "menu only", a menu file that is
ready, a different time zone).

**It worked when** it ends with `Made restaurants/<id>/ for …`, lists the
files and prints the next steps. It checks every answer before it writes a
thing: a colour too pale to carry white text, an id that is taken or a time
that is not a time is refused with a sentence saying why, and nothing is
written. It never overwrites a pack that is there.

What it wrote:

| File | What it is | Change it by |
| --- | --- | --- |
| `pack.ts` | Who the restaurant is: name, address, phone, hours, website address, colour | editing it; `restaurants/types.ts` says what each line means |
| `locale.ts` | Its languages, money and time zone | editing it |
| `setup.ts` | How its database starts: taking orders, its tables, its menu | editing it, before step 5; afterwards in the admin |
| `theme.css` | Its colours and heading face, every text checked to be readable (WCAG AA) | running the colour step below again, not by hand |
| `menu/<id>.csv` | The menu as a spreadsheet: five example dishes to replace | step 3 |
| `menu/<id>.json` | The menu the database is given, made from the spreadsheet | step 3 |
| `brand/logo.svg` or `.png` | The logo, when you gave one | step 2 |

## 2. Logo, colours and photographs

All of this is optional. A pack with no logo and no photographs looks
finished: the website and the menu are set in type, in its colours, and the
menu lists its courses by name where photographs would be.

**The logo.** Put it at `restaurants/<id>/brand/logo.svg` (or `logo.png`, at
least 512 px wide, transparent background). The build draws the app icons,
the browser tab's icon and the "Add to Home Screen" icons from it, on the
restaurant's colour. To see and keep those files instead of having the build
make them:

```
node scripts/pack/brand-assets.mjs --pack <id>
```

It worked when it says `<id>: icons from restaurants/<id>/brand/logo.svg` and
lists each file it wrote (`wrote restaurants/<id>/public/icons/icon-192.png
192x192 …`). Open them to look.

The name at the top of the menu stays set in the heading face. To show the
logo's own lettering there instead, a developer adds a `brand.ts` to the
pack (what it can hold: `VenueMarks` in `restaurants/types-look.ts`; the
default it overrides: `restaurants/_base/brand.ts`).

**Other colours or another face.** Run the generator again with the new
choices; it rewrites only that restaurant's part of `theme.css`:

```
node scripts/pack/theme.mjs --pack <id> --venue <id> --primary "#2f5d50" --accent "#b0412e" --font playfair --look classic
```

Then put the same primary colour in `pack.ts` (`brand.themeColor`, the phone's
toolbar and the icons) and, if you changed the face, the file it prints in
`brand.headingFont`. It worked when it says `Wrote restaurants/<id>/theme.css`.
A note under it saying a colour was "darkened in its own hue" is normal: the
colour was too light for white text and was made just dark enough.

**Photographs.**

- *Dishes*: uploaded by the owner in the admin (Menu → Dishes, each dish's
  photo) once the site is live, or given in the spreadsheet's `image` column
  as a full `https://` address. A dish without one shows none.
- *The website's photographs* (a hero, the room) and *the menu's category
  pictures* are a developer's job for now: a recipe in
  `restaurants/<id>/site/`, `node scripts/site-images.mjs`, and a `site.ts`
  that places them. `restaurants/_base/site.ts` says how a pack's own
  `site.ts` starts.
- *The picture a link shows when shared* (WhatsApp, Facebook): a
  1200 × 630 image in `restaurants/<id>/public/`, named in a `hosting.ts`
  (`ogImage`; see step 6). Without it a shared link shows the title and
  description only.

## 3. The menu

Open `restaurants/<id>/menu/<id>.csv` in Excel, Numbers or Google Sheets.
Replace the five example rows with the real menu, one dish per row, and save
it as CSV (in Excel: "CSV UTF-8", so that č, ć, š and Arabic survive).
`scripts/provision/templates/README.md` explains every column; only
`category`, `section`, `name` and `price` must be filled in. Bosnian and
Arabic names may be left empty: the admin's translator fills them in later.

Then turn it into the file the database is given:

```
node scripts/provision/cli.mjs menu-import restaurants/<id>/menu/<id>.csv --out restaurants/<id>/menu/<id>.json
```

**It worked when** it prints `restaurants/<id>/menu/<id>.json: 3 courses, 6
sections, 11 dishes …`. When something is wrong it writes nothing and says
what, one sentence a row: `Row 7 (Ćevapi): the price is missing.` Correct
the spreadsheet and run it again.

Then check the whole pack as the database tools see it:

```
node scripts/provision/cli.mjs check <id>
```

It worked when it says `restaurants/<id>: ready` and counts your tables and
dishes. If it says `note: … still the example dishes`, the menu has not been
imported yet.

## 4. Look at it on your computer

```
npm run use <id>
npm run dev
```

Open http://localhost:8080. **It worked when** the website at `/` has the
restaurant's name, address, hours and colours. The menu at `/menu/<id>/`
says "Couldn't load this" until the restaurant has its database (step 5):
the dishes live there, not in the website. To see the menu before that, the
database guide's last part, "Trying it on this computer first", runs a whole
database on this computer (it needs Docker).

A `.env` file in this folder belongs to one restaurant's database. If one is
there from another restaurant, the new restaurant's pages talk to that
restaurant's database: move it aside while you look.

`npm run use <id>` switches this copy of the repository to that restaurant
until you switch again (`npm run use` alone says which is on). Switch back to
the pack you were working on (for example `npm run use casademo`, the default)
before working on anything else.

## 5. The database

Each restaurant gets its own Supabase project: its own database, accounts
and server functions, shared with no one. `docs/new-restaurant-database.md`
is the guide for this step; follow it from "2. Create the project". In
short, it:

1. creates the project and ties this checkout to it (`supabase link`);
2. applies the schema (`supabase db push --remote`);
3. writes the restaurant into it: `node scripts/provision/cli.mjs sql <id> --project-ref <ref>`
   makes the SQL from the pack, `supabase db query --remote --file …` applies it;
4. tells the server functions about the restaurant
   (`supabase secrets set --env-file supabase/provision/<id>/functions.env`)
   and deploys them (`supabase functions deploy --use-api`);
5. makes the first owner's account:
   `node scripts/provision/cli.mjs owner --project-ref <ref> --email <their email>`.

**It worked when** `scripts/provision/verify.sql` shows the restaurant and its
tables and dishes, and the owner signs in at `/admin/login` (step 6 puts the
site up).

## 6. Hosting: the website

The site is built by Netlify from this repository, one Netlify site per
restaurant. The pack must be in the repository first: commit
`restaurants/<id>/` on a branch, push it and ask for it to be merged (merges
to `main` are the repository owner's call).

In Netlify: **Add new site → Import an existing project → GitHub →** this
repository, then:

| Setting | Value |
| --- | --- |
| Branch to deploy | `main` |
| Build command | `npm run build` |
| Publish directory | `dist` |
| Environment variables | `RESTAURANT` = `<id>`; `VITE_SUPABASE_URL` = `https://<ref>.supabase.co`; `VITE_SUPABASE_PROJECT_ID` = `<ref>`; `VITE_SUPABASE_PUBLISHABLE_KEY` = the project's anon key; `NODE_VERSION` = `22`; optionally `VITE_SENTRY_DSN` for error reports |
| Site name | `<id>`, so the address is `https://<id>.netlify.app`, the one the pack starts with |

The three Supabase values are public (they reach every browser); the
database guide's step 8 says where to find them. Never put a secret key here.

**It worked when** the deploy is marked Published and
`https://<id>.netlify.app/` shows the website, `/menu/<id>/` the dishes, and
`/admin/login` takes the owner's email and password.

**The pack's hosting part** is optional. Without it, the page title,
description, icons and installed app are made from the pack's facts. A pack
that wants more adds:

- `restaurants/<id>/hosting.ts`: its own title and description for search
  results and shared links, the link-preview picture (`ogImage`), photographs
  to load first (`restaurants/types-hosting.ts` says what it holds;
  `restaurants/_base/hosting.ts` holds the defaults);
- `restaurants/<id>/hosting/_redirects` and `_headers`: old addresses that
  must keep working (an earlier website's pages, a menu link already printed),
  in Netlify's format. The build merges them with the app's own.

**Its own domain** (say `kafanamost.ba`):

1. In Netlify: Domain management → Add a domain, make it the primary domain,
   and point the DNS at Netlify as Netlify shows.
2. In `restaurants/<id>/pack.ts`, `sites` → `url`: the new address. Commit it
   and let it deploy: search engines, the sitemap and the QR codes then name
   the domain.
3. Tell the server functions the new address, or card payment and the menu
   translator refuse calls from it:
   `node scripts/provision/cli.mjs sql <id> --project-ref <ref>`, then
   `npx supabase@latest secrets set --env-file supabase/provision/<id>/functions.env`.

It worked when `https://<domain>/` is the website with a padlock, and the
browser's address bar keeps the domain on every page.

## 7. In the admin: QR codes and staff

The owner (or you, signed in as the owner) at `https://<site>/admin`:

1. **Setup → Tables** and **Floor sections**: check the tables the pack
   started with; rename, add or remove.
2. **Setup → QR codes**: one code per table, to print and put on the tables.
   Print them only once the site has its final address (step 6): the code
   holds the address. It worked when scanning a printed code with a phone
   opens that table's menu, "Table 4" at the top.
3. **Setup → Waiters**: an account for each waiter, and one for the kitchen
   tablet. They sign in at `/waiter/login`; the kitchen tablet then opens
   `/kitchen`.
4. **Setup → Team** (owner only): more owners, and managers for the
   restaurant.
5. **Setup → Ordering & service**: when orders are taken, paying at the
   table, menu only. **Setup → Printing**: the kitchen and bar printers
   (`docs/printing.md`).
6. **Menu → Dishes → Translate**, if guests read more than one language and
   the names were left empty: it needs the translator's three secrets
   (database guide, step 5).

`docs/restaurant-staff-training.md` (and `.bs.md` in Bosnian) is the
training for the staff, and `docs/demo-guide.md` has a role-by-role script
that doubles as a rehearsal. `docs/demo-reset.md` frees every table after it.

## 8. Before going live

Run these with the pack switched on (`npm run use <id>`):

| Command | It worked when |
| --- | --- |
| `npm run leaks -- --pack <id>` | `<id>: 0 traces of another restaurant`. It builds the site and searches every file for another pack's names, addresses and domains. |
| `npm run typecheck` | it prints nothing after its command line |
| `node scripts/provision/cli.mjs check <id>` | `ready`, the right number of tables and dishes, and no note about example dishes |
| `npm run build` | it ends with `✓ built in …` and the PWA lines |

Then, on the live site, the rehearsal: scan a table's code with a phone,
order something, see it on the kitchen screen and on the printer, mark it
served, and see it in the admin's daily report.

## What still needs a person, and whose

| What | Who | Why |
| --- | --- | --- |
| The Supabase project (an organisation to create it in, its database password) | whoever holds the Supabase account | a new project is created in an account and may cost money on a paid plan |
| The Netlify site and the domain's DNS | whoever holds the Netlify account, and the restaurant's domain registrar | an account and the restaurant's domain |
| The menu translator's key (`TRANSLATE_API_KEY` and two more) | whoever pays for the AI provider | an AI provider's account; without it the owner types the translations |
| Card payments | the restaurant, with Monri | their own contract and keys: `docs/monri-go-live.md` |
| WhatsApp messages about reservations | the restaurant, with Meta | their own business account: `docs/whatsapp-messages.md` |
| Lock-screen alerts for waiters | anyone, once per project | `npm run vapid:keys` makes the keys; set them as secrets |
| Merging the pack into `main` | the repository owner | `main` is what the hosting builds |

## What the setup cannot change yet

Prices on kitchen tickets and bills say KM, the business day and reports run
on Sarajevo's clock, the menu has room for English, Bosnian and Arabic and no
other language, and the database refuses alcohol on the menu. `npm run new`
lets you choose another currency or time zone for the guest's screens and
says so when you do, but the database keeps these. The full list, and where
each is built in: `docs/new-restaurant-database.md`, "What is fixed, and not
a setting yet". Do not promise a restaurant otherwise.

## What has not been tried

On 21 November 2026 a made-up restaurant (none of the packs in this repository, not the
test pack) went through steps 1 to 4 and the checks of step 8: the wizard,
its own menu imported from a filled-in spreadsheet, `leaks` (0 traces in 263
files), `typecheck` and `build`, and its website and menu looked at on a
phone's and a laptop's screen with no photographs, in both looks. Steps 5 to
7 need the accounts above and were not run for this page; the database
guide says what of its part was tried.
