# Restaurant packs

This app is white-label. The code under `src/` names no restaurant. Everything
that makes it one particular restaurant's lives in one folder here, a **pack**:
`restaurants/<id>/`.

A pack is one customer: one database, and one or more restaurants ("venues")
in it. Most packs have one venue. `fixture`, the made-up pack the tests run
with, has two, Zelena Bašta and Stari Mlin, as if they shared an owner and a
database. `casademo` is the offline demo's restaurant and the default pack.

## A new restaurant

```
npm run new -- <id>
```

asks for a handful of facts (name, address, phone, hours, languages,
currency, colours, heading face, look) and writes the pack: `pack.ts`,
`locale.ts`, `setup.ts`, `theme.css` and the menu spreadsheet. Every fact is
also a flag, so it runs unattended (`scripts/pack/new.mjs` lists them).
**`docs/new-restaurant.md`** is the whole way from there to a live site:
the menu, a local look, the database, hosting, QR codes and staff, and the
checks before going live.

## Switching a pack on

```
npm run use              # which pack is on
npm run use <id>         # switch this checkout to restaurants/<id>/
npm run use -- --list    # every pack here
```

A hosting build sets `RESTAURANT=<id>` instead. The order is: the `RESTAURANT`
environment variable, then the `.restaurant` file `npm run use <id>` writes,
then `"default"` in `packs.json`.

A pack with several venues can have a website for each. The second site is
the same build with `VITE_HOME_VENUE=<slug>` set (see `src/lib/home-venue.ts`).

## How the code reads a pack

The code imports `restaurants/active/<part>`. That folder is generated
(`scripts/pack/active.mjs`) and never committed: one small file per part,
pointing at the pack's own file, or at `_base/<part>` when the pack has none.

```
restaurants/
  types.ts        the contract: what a pack's facts are (pure data, no React)
  types-ui.ts     the contract for a pack's screens (React)
  packs.json      the default pack
  _base/          the defaults every pack starts from, one file per part
  <id>/           a pack
    pack.ts       who it is: venues, addresses, phone, hours, brand   (required)
    theme.css     its colours and fonts, per venue                    (optional)
    chrome.css    the look of the product's own screens: admin,       (optional)
                  kitchen, sign-in. _base/chrome.css is tirumi's; an
                  empty one keeps the app's original staff look
    ui.tsx        its own screens, e.g. a bespoke website              (optional)
    public/       its static files, served at the site's root         (optional)
  active/         generated: the pack that is switched on
```

A **part** is a top-level `.ts`, `.tsx` or `.css` file in a pack folder. A pack
overrides a part by having a file of the same name as the one in `_base/`.
Sub-folders are the pack's own business and are not mirrored.

### Rules for code that reads a pack

- Import with a relative path, `../../restaurants/active/pack`, not an alias.
  The build's own scripts (`scripts/seo-prerender.ts`, `vite.config.ts`)
  import `src/lib` files too, and they run where no alias exists.
- `restaurants/types.ts` and every data part (`pack.ts` and the like) import
  nothing from `src/` and no React, for the same reason. Screens go in
  `ui.tsx`.
- Never write a restaurant's name, slug, address, colour or domain in `src/`,
  `scripts/` or `supabase/functions/`. If the code needs one, it is a field of
  the pack.
- Adding a part: put its type in `types.ts` (or a file beside it), a default
  in `_base/<part>.ts`, the real one in each pack that needs it, then import
  `restaurants/active/<part>`.

## Checking a pack

`definePack()` in `types.ts` checks a pack as it loads and stops the build
with a sentence when something is wrong (a slug with a space, two venues with
one database id, a default venue that does not exist).
