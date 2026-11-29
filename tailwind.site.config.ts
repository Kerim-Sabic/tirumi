import type { Config } from "tailwindcss";
import base from "./tailwind.config";

/**
 * Utilities for the public website only (src/pages/site, src/components/site),
 * compiled into the website's lazily loaded stylesheet by the `@config` line in
 * src/pages/site/site.css. Same theme as the app.
 *
 * Scoped under `.site-root`: that stylesheet stays loaded after a visitor
 * moves on to the menu, and an unscoped `.px-5` arriving later in the cascade
 * would beat the menu's own `sm:px-6` on the same element.
 *
 * The website's colours (`ls-*`) are each venue's: the page sets them as
 * --ls-<name> (space-separated RGB) from the pack's palette
 * (restaurants/types-site.ts, ClassicPalette). Where it sets none, they are
 * the template's own cream, forest and sage, as written here.
 */
const SITE_COLOURS = {
  cream: "247 244 236",
  paper: "251 249 244",
  sand: "239 233 221",
  forest: "35 46 40",
  "forest-soft": "46 59 52",
  sage: "126 155 121",
  "sage-deep": "86 112 79",
  grey: "91 97 88",
};

const ls = Object.fromEntries(
  Object.entries(SITE_COLOURS).map(([name, rgb]) => [name, `rgb(var(--ls-${name}, ${rgb}) / <alpha-value>)`]),
);

export default {
  ...base,
  content: ["./src/components/site/**/*.{ts,tsx}", "./src/pages/site/**/*.{ts,tsx}"],
  important: ".site-root",
  corePlugins: { preflight: false },
  theme: {
    ...base.theme,
    extend: {
      ...base.theme?.extend,
      colors: { ...(base.theme?.extend?.colors as Record<string, unknown>), ls },
    },
  },
} satisfies Config;
