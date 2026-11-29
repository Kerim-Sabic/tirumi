# tirumi website

Website, SEO/AEO/GEO and go-to-market work for our restaurant platform: QR menu, ordering and payment at the table, kitchen and waiter screens, owner analytics. Built in Sarajevo for the whole Balkans.

The product is called **tirumi** (always lowercase). The site keeps the name in one config file (`site/src/brand.ts`), so a rename is one change. The product app itself is at the root of this repository.

## What is here
| Path | What |
|---|---|
| `docs/PLAN.md` | The master plan: workstreams, order, decisions needed |
| `docs/research/` | Research reports (POS landscape, integration routes, SEO/AEO/GEO), each with sources and dates |
| `docs/plans/` | Build plans that follow from the research (POS integration, website) |
| `docs/services.md` | Every service and feature the product offers, and its status |
| `site/` | The marketing website (built after the design direction is chosen) |

## Rules
- Facts carry a source and a date; proposals are marked as proposals.
- No invented customers, figures or testimonials on the site.
- Never commit secrets or customer data.
