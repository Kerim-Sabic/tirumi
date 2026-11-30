"""Rebuilds the product screens in docs/screens/ (repository root) from the demo captures.

Each docs screen is the capture of the same name, reduced by half: desktop 2880x1800 becomes
1440x900, the phone captures (780 px wide) become 480x1039. WebP, quality 90, as before.

Usage (from site/):
    python scripts/docs-screens.py                      captures from TIRUMI_SCREENS, else demo-pitch/screens
    python scripts/docs-screens.py C:/path/to/captures  captures from this folder

The captures come from `node scripts/demo-screens.mjs --out <folder>` (see docs/demo-mode.md),
the same folder prepare-assets.py reads for the website.
"""
import os
import sys
from pathlib import Path

from PIL import Image

SITE = Path(__file__).resolve().parent.parent
ROOT = SITE.parent.parent
OUT = ROOT / "docs" / "screens"

DESKTOP = (1440, 900)
PHONE = (480, 1039)
SHOTS = {
    "admin-01-dashboard": DESKTOP,
    "admin-02-analytics": DESKTOP,
    "demo-01-hub": DESKTOP,
    "kitchen-01-board": DESKTOP,
    "guest-02-menu-home": PHONE,
    "guest-11-order-tracking": PHONE,
    "guest-15-menu-arabic": PHONE,
    "waiter-01-attention": PHONE,
}


def main():
    src = Path(sys.argv[1] if len(sys.argv) > 1 else os.environ.get("TIRUMI_SCREENS", ROOT / "demo-pitch" / "screens"))
    OUT.mkdir(parents=True, exist_ok=True)
    for name, size in SHOTS.items():
        im = Image.open(src / f"{name}.png").convert("RGB")
        if im.size != size:
            im = im.resize(size, Image.LANCZOS)
        dest = OUT / f"{name}.webp"
        im.save(dest, quality=90, method=6)
        print(f"{name}.webp {size[0]}x{size[1]} {dest.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
