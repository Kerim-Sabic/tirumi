"""Puts a fresh capture of the guest menu home onto the phone in the hero render.

The hero (site/moodboard/_src/H_comp.png, 1920x1080) is a Blender render of a table tent, a phone,
a cup and a receipt. The phone's screen is not part of the render: the guest menu home
(guest-02-menu-home, 780x1688) was perspective-warped onto it as a straight paste (no shading, no
glare: the warped capture matches the composite to about 1 grey level), with rounded screen corners
and a 2x-supersampled, Lanczos-reduced edge. This script repeats that paste with a new capture.

How it works
  * The screen quad (where the capture's four corners land in the render) and the corner radius
    were found by matching SIFT features between the old capture and the composite
    (cv2.findHomography), refining the four corners by minimising the residual between the
    warped old capture and the composite, and fitting the radius on the rounded corners.
    They are the constants QUAD and RADIUS below.
  * Interior pixels become the warped new capture. On the one-pixel antialiased edge the old
    capture's contribution is replaced exactly (new = composite + alpha * (new - old)), so no old
    pixel and no halo is left, and the phone frame, its glints and everything outside the screen
    stay untouched.
  * The script always starts from the ORIGINAL composite and the ORIGINAL placeholder capture,
    both read from git (commit BASE_REV), never from the H_comp.png it wrote last time. So it can
    be run again with any other capture and gives a clean result each time.

Usage (from site/; Pillow, NumPy and git are needed):
    python scripts/hero/screen_swap.py C:/path/to/guest-02-menu-home.png
    python scripts/hero/build_hero.py          # rebuilds src/assets/hero/* and og-backdrop.png

Options
    --out FILE    where to write the composite (default moodboard/_src/H_comp.png)
    --base FILE   use this PNG as the original composite instead of git's copy
    --old FILE    use this image as the capture that is baked into --base

The capture is the phone capture from `node scripts/demo-screens.mjs` (780 px wide, 2x). A capture
of another size is resized to 780x1688 first.
"""
import argparse
import io
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

SITE = Path(__file__).resolve().parents[2]
COMP = SITE / "moodboard" / "_src" / "H_comp.png"

# the commit that added the composite with the placeholder-photo capture on the phone
BASE_REV = "ac0796e"
BASE_COMP_PATH = "website/site/moodboard/_src/H_comp.png"
BASE_CAPTURE_PATH = "website/site/src/assets/screens/guest-02-menu-home.webp"

# where the capture's corners (top-left, top-right, bottom-right, bottom-left) land in the render
QUAD = [(1289.29, 114.00), (1559.99, 122.80), (1542.40, 699.70), (1276.40, 692.50)]
RADIUS = 0.065  # screen corner radius as a fraction of the capture width
SIZE = (780, 1688)  # the capture size the quad was fitted for
SS = 2  # supersampling of the warp, as when the screen was first pasted


def git_blob(path):
    try:
        out = subprocess.run(["git", "show", f"{BASE_REV}:{path}"], cwd=SITE, check=True, capture_output=True)
    except (OSError, subprocess.CalledProcessError) as e:
        sys.exit(f"cannot read {path} at {BASE_REV} from git ({e}). Pass --base and --old instead.")
    return Image.open(io.BytesIO(out.stdout))


def warp(img, roi):
    """The capture as (rgb float32 HxWx3, alpha float32 HxW in 0..1) inside roi = (x0, y0, x1, y1)."""
    w, h = SIZE
    img = img.convert("RGBA")
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], radius=int(RADIUS * w), fill=255)
    img.putalpha(mask)
    dst = [(x - roi[0], y - roi[1]) for x, y in QUAD]
    src = [(0, 0), (w, 0), (w, h), (0, h)]
    rows, rhs = [], []
    for (x, y), (u, v) in zip(dst, src):
        rows.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); rhs.append(u)
        rows.append([0, 0, 0, x, y, 1, -v * x, -v * y]); rhs.append(v)
    co = np.linalg.solve(np.array(rows), np.array(rhs))
    for i in (0, 1, 3, 4, 6, 7):
        co[i] /= SS
    rw, rh = roi[2] - roi[0], roi[3] - roi[1]
    out = img.transform((rw * SS, rh * SS), Image.PERSPECTIVE, tuple(co), Image.BICUBIC).resize((rw, rh), Image.LANCZOS)
    a = np.asarray(out, dtype=np.float32)
    return a[:, :, :3], a[:, :, 3] / 255.0


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("capture", help="the new guest-02-menu-home capture (PNG)")
    ap.add_argument("--out", default=str(COMP))
    ap.add_argument("--base", help="the original composite (default: git %s)" % BASE_REV)
    ap.add_argument("--old", help="the capture baked into the original composite (default: git %s)" % BASE_REV)
    args = ap.parse_args()

    base = (Image.open(args.base) if args.base else git_blob(BASE_COMP_PATH)).convert("RGB")
    old = (Image.open(args.old) if args.old else git_blob(BASE_CAPTURE_PATH)).convert("RGB")
    new = Image.open(args.capture).convert("RGB")
    if old.size != SIZE:
        old = old.resize(SIZE, Image.LANCZOS)
    if new.size != SIZE:
        print("resizing the capture", new.size, "->", SIZE)
        new = new.resize(SIZE, Image.LANCZOS)

    xs, ys = zip(*QUAD)
    roi = (int(min(xs)) - 12, int(min(ys)) - 12, int(max(xs)) + 13, int(max(ys)) + 13)
    old_rgb, a = warp(old, roi)
    new_rgb, _ = warp(new, roi)

    comp = np.asarray(base, dtype=np.float32).copy()
    region = comp[roi[1]:roi[3], roi[0]:roi[2]]
    a3 = a[:, :, None]
    edge = region + a3 * (new_rgb - old_rgb)   # swaps the old capture's share of the edge pixels
    inside = (a >= 0.995)[:, :, None]
    region[:] = np.where(inside, new_rgb, np.where(a3 > 0, edge, region))
    Image.fromarray(np.clip(np.rint(comp), 0, 255).astype(np.uint8)).save(args.out)

    changed = int((a > 0).sum())
    print(f"phone screen replaced ({changed} px, {(a >= 0.995).sum()} fully) -> {args.out}")


if __name__ == "__main__":
    main()
