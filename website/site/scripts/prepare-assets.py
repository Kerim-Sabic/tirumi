"""Prepare source assets for the site (run once, or when a screen changes).

- Subsets Plus Jakarta Sans (variable, 400-800) to Latin + Latin Extended-A
  (č ć š ž đ) plus common punctuation, as one WOFF2 in public/fonts/.
- Makes static 500 and 800 TTF instances for the Open Graph image renderer.
- Copies the chosen demo screens (Casa Demo, sample data) into src/assets/screens/,
  scaled to the largest size the layout uses (Astro makes AVIF/WebP from them).
- Crops the direction-H hero render for the home page.

Usage:  python scripts/prepare-assets.py              fonts and screens
        python scripts/prepare-assets.py --screens    screens only

The screens are captured from the app's offline demo (the app at the
repository root: npm run build:demo, then
node scripts/demo-screens.mjs --out demo-pitch/screens, and for the features built
after phase 1 node website/site/scripts/feature-screens.mjs), so the site and the
app wear the same colours and type. The default folder is demo-pitch/screens at
the repository root; TIRUMI_SCREENS overrides it with one folder or several,
separated by os.pathsep (";" on Windows): each capture is taken from the first
folder that has it; a source written "<folder name>/<capture>" is taken from
that folder only. The site's screens (2026-12-01) are made with
TIRUMI_SCREENS="C:/Users/kerim/demo-pitch/screens-tirumi-v3;C:/Users/kerim/demo-pitch/screens-tirumi-v4"
v3 first; the features built after phase 1 exist only in v4 (taken after the UX
pass), and the daily menu's price for the day is pinned to v4. Note: 37 screens in
git were made from an earlier state of the v3 folder, which has been re-captured
since; a full re-run changes them (amounts, order numbers), so read every alt text
and caption that names a figure against the new picture before committing them.
"""
import os
import sys
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from PIL import Image

SITE = Path(__file__).resolve().parent.parent
SCREENS = [Path(p) for p in os.environ.get("TIRUMI_SCREENS", str(SITE.parent.parent / "demo-pitch" / "screens")).split(os.pathsep) if p]


def capture(name):
    """The capture file from the first folder in SCREENS that has it ("<folder>/<capture>": that folder only)."""
    if "/" in name:
        want, name = name.split("/", 1)
        folders = [f for f in SCREENS if f.name == want]
    else:
        folders = SCREENS
    for folder in folders:
        if (folder / f"{name}.png").exists():
            return folder / f"{name}.png"
    raise FileNotFoundError(f"{name}.png is in none of: {', '.join(map(str, SCREENS))}")
HERO_SRC = SITE / "moodboard" / "_src" / "H_comp.png"
FONT_SRC = SITE / "scripts" / "fonts" / "PlusJakartaSans[wght].ttf"

UNICODES = (
    "U+0020-007E,U+00A0-00FF,U+0100-017F,"  # Basic Latin, Latin-1, Latin Extended-A
    "U+0110,U+0111,U+2013,U+2014,U+2018,U+2019,U+201A,U+201C,U+201D,U+201E,"
    "U+2022,U+2026,U+20AC,U+2192,U+2190,U+00B7,U+2122"
)


def fonts():
    out = SITE / "public" / "fonts"
    out.mkdir(parents=True, exist_ok=True)
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["kern", "liga", "calt", "ss01", "tnum"]
    opts.name_IDs = ["*"]
    font = TTFont(FONT_SRC)
    # limit the weight axis to what the site uses
    font = instancer.instantiateVariableFont(font, {"wght": (400, 800)})
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=subset.parse_unicodes(UNICODES))
    sub.subset(font)
    font.flavor = "woff2"
    dest = out / "plus-jakarta-sans-latin-ext.woff2"
    font.save(dest)
    print("font", dest.name, dest.stat().st_size // 1024, "KB")

    og = SITE / "scripts" / "fonts"
    for w in (500, 800):
        f = TTFont(FONT_SRC)
        inst = instancer.instantiateVariableFont(f, {"wght": w})
        inst.save(og / f"PlusJakartaSans-{w}.ttf")


# id -> (source capture, crop box in 1440x900 CSS px of the capture or None, max width of the copy).
# Captures are 2x (phone 780 px wide, desktop 2880 px). Crops keep only the part the copy talks
# about. "<id>--m" entries are the phone-sized crops used below 720 px wide (Screen.astro).
PHONE = 780
SHOTS = {
    "guest-01-welcome": ("guest-01-welcome", None, PHONE),
    "guest-02-menu-home": ("guest-02-menu-home", None, PHONE),
    "guest-04-category-mains": ("guest-04-category-mains", None, PHONE),
    "guest-05-dish-detail": ("guest-05-dish-detail", None, PHONE),
    "guest-06-combo": ("guest-06-combo", None, PHONE),
    "guest-08-cart": ("guest-08-cart", None, PHONE),
    "guest-11-order-tracking": ("guest-11-order-tracking", None, PHONE),
    "guest-14-menu-bosnian": ("guest-14-menu-bosnian", None, PHONE),
    "guest-15-menu-arabic": ("guest-15-menu-arabic", None, PHONE),
    "guest-16-reserve": ("guest-16-reserve", None, PHONE),
    "waiter-01-attention": ("waiter-01-attention", None, PHONE),
    # full desktop screens, each with a phone-sized crop
    "kitchen-01-board": ("kitchen-01-board", None, 1600),
    "kitchen-01-board--m": ("kitchen-01-board", (490, 221, 950, 900), 920),
    "kitchen-03-bar": ("kitchen-03-bar", None, 1600),
    "kitchen-03-bar--m": ("kitchen-03-bar", (490, 259, 950, 754), 920),
    "floor-02-all-tables": ("floor-02-all-tables", None, 1600),
    "floor-02-all-tables--m": ("floor-02-all-tables", (10, 100, 720, 560), 1000),
    "admin-01-dashboard": ("admin-01-dashboard", None, 1600),
    "admin-01-dashboard--m": ("admin-01-dashboard", (280, 100, 850, 440), 1000),
    "admin-04-menu-intelligence": ("admin-04-menu-intelligence", None, 1600),
    "admin-04-menu-intelligence--m": ("admin-04-menu-intelligence", (280, 100, 850, 380), 1000),
    "admin-10-menu": ("admin-10-menu", None, 1600),
    "admin-10-menu--m": ("admin-10-menu", (280, 60, 860, 560), 1000),
    "admin-12-reservations": ("admin-12-reservations", (0, 0, 1030, 644), 1600),  # without the booking-link column (it shows the demo's local address)
    "admin-12-reservations--m": ("admin-12-reservations", (280, 15, 870, 520), 1000),  # without the booking-link column (it shows the demo's local address)
    # crops of one panel
    "admin-11-cash": ("admin-11-orders", (288, 610, 1408, 889), 1600),  # two orders owing cash / terminal; no online payment, no refund
    "admin-11-cash--m": ("admin-11-orders", (292, 610, 842, 889), 1000),
    "admin-03-flag": ("admin-03-reports-full", (276, 762, 1414, 962), 1600),  # "Needs attention before close" only (the page also shows card-online totals)
    "admin-03-flag--m": ("admin-03-reports-full", (276, 762, 950, 962), 1000),
    "admin-02-why": ("admin-02-analytics", (288, 230, 1410, 380), 1600),
    "admin-02-why--m": ("admin-02-analytics", (288, 222, 1030, 352), 1000),
    "admin-01-kpis": ("admin-01-dashboard", (288, 175, 1410, 440), 1600),
    "admin-01-kpis--m": ("admin-01-dashboard", (288, 175, 850, 440), 1000),
    "admin-04-tiles": ("admin-04-menu-intelligence", (288, 212, 1410, 404), 1600),
    "admin-04-tiles--m": ("admin-04-menu-intelligence", (288, 212, 850, 404), 1000),
    "kitchen-01-ticket": ("kitchen-01-board", (490, 221, 950, 900), 920),
    "floor-02-crop": ("floor-02-all-tables", (10, 100, 720, 560), 1200),
    "tv-02-board": ("tv-02-landscape", (467, 0, 973, 900), 1000),
    # phase-1 features (2026-11-30): phone captures, desktop screens with a phone-sized crop, and panels
    "guest-17-options": ("guest-17-options", None, PHONE),
    "guest-18-stamps-join": ("guest-18-stamps-join", None, PHONE),
    "guest-19-stamps-joined": ("guest-19-stamps-joined", None, PHONE),
    "guest-20-guest-page": ("guest-20-guest-page", None, PHONE),
    "waiter-03-table-check": ("waiter-03-table-check", None, PHONE),
    "waiter-04-order-pad": ("waiter-04-order-pad", None, PHONE),
    "waiter-05-pay": ("waiter-05-pay", None, PHONE),
    "till-01-check": ("till-01-check", None, 1600),
    "till-01-check--m": ("till-01-check", (640, 330, 1380, 720), 1000),
    "admin-23-guests": ("admin-23-guests", None, 1600),
    "admin-23-guests--m": ("admin-23-guests", (280, 255, 830, 650), 1000),
    "admin-29-daily-menu": ("admin-29-daily-menu", None, 1600),
    "admin-29-daily-menu--m": ("admin-29-daily-menu", (280, 345, 900, 700), 1000),
    "admin-31-connections": ("admin-31-connections", None, 1600),
    "admin-31-connections--m": ("admin-31-connections", (280, 290, 900, 600), 1000),
    "till-02-pay-panel": ("till-02-pay", (455, 100, 985, 800), 1000),
    "till-04-x-panel": ("till-04-x-report", (455, 205, 985, 690), 1000),
    "till-05-shift-panel": ("till-05-shift-close", (455, 315, 985, 585), 1000),
    "admin-28-times-panel": ("admin-28-menu-times", (280, 300, 1320, 640), 1600),
    "admin-30-stock-panel": ("admin-30-stock", (280, 370, 1415, 670), 1600),
    "kitchen-05-sold-out-panel": ("kitchen-05-sold-out", (384, 0, 1056, 900), 1000),
    "admin-31-fiscal-panel": ("admin-31-connections", (285, 535, 1410, 770), 1600),
    "admin-29-day-price-panel": ("screens-tirumi-v4/admin-29-daily-menu-full", (285, 1230, 1315, 1590), 1600),  # the dishes with their price for today
    # built after phase 1 (2026-12-01, scripts/feature-screens.mjs): stock and recipes, take-away, menu import, print safety
    "admin-32-inventory-stock": ("admin-32-inventory-stock", None, 1600),
    "admin-32-inventory-stock--m": ("admin-32-inventory-stock", (285, 150, 1045, 640), 1000),
    "admin-33-recipe-panel": ("admin-33b-recipe", (336, 36, 1104, 560), 1600),
    "admin-34-goods-in-panel": ("admin-34b-goods-in-note", (336, 206, 1104, 695), 1600),
    "admin-36-food-cost-panel": ("admin-36-inventory-reports-full", (286, 330, 1312, 892), 1600),
    "admin-36-accountant-panel": ("admin-36-inventory-reports-full", (286, 2800, 1312, 3170), 1600),
    "guest-24-pickup-menu": ("guest-24-pickup-menu", None, PHONE),
    "guest-25-pickup-checkout": ("guest-25-pickup-checkout", None, PHONE),
    "guest-26-pickup-status": ("guest-26-pickup-status", None, PHONE),
    "waiter-07-pickup-counter": ("waiter-07-pickup-counter", None, PHONE),
    "admin-37-capacity-panel": ("admin-37-pickup-full", (285, 905, 970, 1405), 1600),  # without the guests' link card (it shows the demo's local address)
    "admin-40-import-review": ("admin-40-import-review", None, 1600),
    "admin-40-import-review--m": ("admin-40-import-review", (690, 355, 1410, 900), 1000),
    "admin-40-review-panel": ("admin-40-import-review-full", (690, 965, 1410, 1516), 1600),
    "admin-38-get-ready-panel": ("admin-38-get-ready", (288, 155, 1056, 655), 1600),
    "admin-42-features-panel": ("admin-42-features", (288, 155, 1185, 610), 1600),
    "admin-43-print-safety": ("admin-43-print-safety-alert", None, 1600),
    "admin-43-print-safety--m": ("admin-43-print-safety-alert", (330, 145, 1030, 690), 1000),
    "admin-43-printers-panel": ("admin-43-print-safety-alert-full", (336, 275, 1360, 684), 1600),
    "admin-43-rules-panel": ("admin-43-print-safety-alert-full", (336, 712, 1360, 1384), 1600),
    "kitchen-06-alert-panel": ("kitchen-06-print-alert", (10, 620, 1430, 900), 1600),  # the alert and the board under it (the hold block above shows a take-away order as "Table 0")
}


def screens():
    out = SITE / "src" / "assets" / "screens"
    for old in out.glob("*.webp"):
        old.unlink()
    out.mkdir(parents=True, exist_ok=True)
    for name, (src, crop, maxw) in SHOTS.items():
        im = Image.open(capture(src)).convert("RGB")
        if crop:
            k = im.width / 1440
            im = im.crop(tuple(round(v * k) for v in crop))
        if im.width > maxw:
            im = im.resize((maxw, round(im.height * maxw / im.width)), Image.LANCZOS)
        im.save(out / f"{name}.webp", quality=90, method=6)
    print("screens", len(SHOTS))


def hero():
    out = SITE / "src" / "assets" / "hero"
    out.mkdir(parents=True, exist_ok=True)
    im = Image.open(HERO_SRC).convert("RGB")
    # the objects: table tent, phone, cup, receipt, spheres (right part of the 1920x1080 render)
    objects = im.crop((640, 96, 1920, 1056))  # 1280 x 960, 4:3
    objects.save(out / "hero-objects.webp", quality=92, method=6)
    # Open Graph backdrop (1200x630 = 40:21)
    og = im.crop((700, 160, 1920, 800)).resize((1200, 630), Image.LANCZOS)
    og.save(out / "og-backdrop.png", optimize=True)
    print("hero", objects.size)


if __name__ == "__main__":
    if "--screens" not in sys.argv:
        fonts()
    screens()
    # the hero and the OG backdrop are made by scripts/hero/build_hero.py
