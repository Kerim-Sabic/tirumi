"""Builds the home hero images from the direction-H render (site/moodboard/_src/H_comp.png).

1. Bosnian variant: the table-tent card text ("table 7", "scan to order", "call the waiter ·
   ask for the bill") is replaced with Bosnian, keeping the render's lighting: the card artwork
   (tex_qr.png) is aligned to the render with OpenCV ECC (align.py, H_tex2render.npy), the
   shading = render / artwork is inpainted under the old text, and new artwork x shading is put back.
2. Background: the render's backdrop is a grey gradient (about rgb 210-222). A smooth field is
   fitted to the empty backdrop and the image is divided by it and multiplied by the page oat
   (#EDE2D6), so the backdrop becomes exactly the page colour and shadows keep their depth.
3. Crops: wide (desktop, full frame) and square-ish (mobile: tent, phone, cup and receipt whole).

Usage: python scripts/hero/build_hero.py   (from site/)
Outputs: src/assets/hero/hero-{en,bs}-{wide,tall}.webp
"""
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

SITE = Path(__file__).resolve().parents[2]
SRC = SITE / 'moodboard' / '_src'
OUT = SITE / 'src' / 'assets' / 'hero'
OAT = np.array([237, 226, 214], np.float32)  # #EDE2D6, RGB
H = np.load(SITE / 'scripts' / 'hero' / 'H_tex2render.npy')

FONT_SEMI = 'C:/Windows/Fonts/seguisb.ttf'
FONT_REG = 'C:/Windows/Fonts/segoeui.ttf'


def card_texture(lines):
    """lines: (text, y_top, colour, font, size). Draws on a blank copy of tex_qr.png."""
    tex = Image.open(SRC / 'tex_qr.png').convert('RGB')
    a = np.array(tex)
    bg = tuple(int(v) for v in a[5, 5])
    d = ImageDraw.Draw(tex)
    # blank the old text zones (rows measured from tex_qr.png)
    for y0, y1 in [(95, 150), (960, 1045), (1085, 1140)]:
        d.rectangle([0, y0, 1000, y1], fill=bg)
    for text, ytop, colour, font, size in lines:
        f = ImageFont.truetype(font, size)
        while d.textlength(text, font=f) > 860:
            size -= 2
            f = ImageFont.truetype(font, size)
        w = d.textlength(text, font=f)
        bbox = d.textbbox((0, 0), text, font=f)
        d.text(((1000 - w) / 2, ytop - bbox[1]), text, font=f, fill=colour)
    return tex


def replace_card(img_bgr, new_tex):
    old = cv2.imread(str(SRC / 'tex_qr.png')).astype(np.float32)
    new = cv2.cvtColor(np.array(new_tex), cv2.COLOR_RGB2BGR).astype(np.float32)
    size = (img_bgr.shape[1], img_bgr.shape[0])
    w_old = cv2.warpPerspective(old, H, size, flags=cv2.INTER_LINEAR)
    w_new = cv2.warpPerspective(new, H, size, flags=cv2.INTER_LINEAR)
    # where the artwork changes (old text or new text), dilated
    diff = (np.abs(old - new).sum(2) > 20).astype(np.uint8) * 255
    zone = cv2.warpPerspective(diff, H, size, flags=cv2.INTER_LINEAR)
    zone = cv2.dilate((zone > 0).astype(np.uint8), np.ones((5, 5), np.uint8))
    # shading field from the card where the old artwork is plain background
    old_plain = (np.abs(old - old[5, 5]).sum(2) < 12).astype(np.uint8)
    plain = cv2.warpPerspective(old_plain, H, size, flags=cv2.INTER_NEAREST)
    plain = cv2.erode(plain, np.ones((3, 3), np.uint8))
    img = img_bgr.astype(np.float32)
    shade = img / np.maximum(w_old, 1)
    hole = ((zone > 0) & (plain == 0)).astype(np.uint8)
    out = img.copy()
    # the render's tone curve lifts dark ink: fit render/shade ~ a + b*artwork per channel on the card
    card = cv2.warpPerspective(np.ones(old.shape[:2], np.uint8), H, size, flags=cv2.INTER_NEAREST)
    card = cv2.erode(card, np.ones((15, 15), np.uint8)).astype(bool) & (zone == 0)
    s_plain = cv2.inpaint(np.clip(shade * 200, 0, 255).astype(np.uint8), (1 - plain).astype(np.uint8) * card.astype(np.uint8), 7, cv2.INPAINT_TELEA).astype(np.float32) / 200
    tone = []
    for c in range(3):
        x = w_old[:, :, c][card]; y = (img[:, :, c] / np.maximum(s_plain[:, :, c], 0.05))[card]
        tone.append(np.polyfit(x, y, 1))
    print('tone fit', [np.round(t, 3).tolist() for t in tone])
    ys, xs = np.where(zone > 0)
    y0, y1, x0, x1 = ys.min() - 20, ys.max() + 20, xs.min() - 20, xs.max() + 20
    for c in range(3):
        s = shade[y0:y1, x0:x1, c]
        s8 = np.clip(s * 200, 0, 255).astype(np.uint8)
        s_f = cv2.inpaint(s8, hole[y0:y1, x0:x1], 7, cv2.INPAINT_TELEA).astype(np.float32) / 200
        rep = np.polyval(tone[c], w_new[y0:y1, x0:x1, c]) * s_f
        z = zone[y0:y1, x0:x1] > 0
        out[y0:y1, x0:x1, c][z] = rep[z]
    return np.clip(out, 0, 255).astype(np.uint8)


def backdrop_field(img_rgb):
    """Robust 2D cubic fit of the backdrop per channel."""
    h, w, _ = img_rgb.shape
    small = cv2.resize(img_rgb, (w // 8, h // 8), interpolation=cv2.INTER_AREA).astype(np.float32)
    sh, sw, _ = small.shape
    yy, xx = np.mgrid[0:sh, 0:sw]
    X, Y = xx.ravel() / sw, yy.ravel() / sh
    A = np.stack([np.ones_like(X), X, Y, X * X, X * Y, Y * Y, X ** 3, X * X * Y, X * Y * Y, Y ** 3], 1)
    lum = small.mean(2).ravel()
    keep = np.ones_like(lum, bool)
    for _ in range(6):
        coef, *_ = np.linalg.lstsq(A[keep], lum[keep], rcond=None)
        res = lum - A @ coef
        keep = np.abs(res) < 2.5
    fields = []
    for c in range(3):
        coef, *_ = np.linalg.lstsq(A[keep], small[:, :, c].ravel()[keep], rcond=None)
        f = (A @ coef).reshape(sh, sw)
        fields.append(cv2.resize(f, (w, h), interpolation=cv2.INTER_CUBIC))
    print('backdrop pixels kept: %.0f%%' % (keep.mean() * 100))
    return np.stack(fields, 2)


def normalise(img_rgb, field):
    out = img_rgb.astype(np.float32) * (OAT / field)
    return np.clip(out, 0, 255).astype(np.uint8)


def main():
    base = cv2.imread(str(SRC / 'H_comp.png'))
    variants = {
        'en': base,
        'bs': replace_card(base, card_texture([
            ('sto 7', 103, (242, 100, 61), FONT_REG, 51),
            ('skeniraj i naruči', 973, (30, 42, 58), FONT_SEMI, 84),
            ('pozovi konobara · zatraži račun', 1092, (107, 114, 128), FONT_REG, 52),
        ])),
    }
    field = backdrop_field(cv2.cvtColor(base, cv2.COLOR_BGR2RGB))
    OUT.mkdir(parents=True, exist_ok=True)
    for lang, bgr in variants.items():
        rgb = normalise(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB), field)
        # drop the small butter sphere at the far right edge (it would be cut by the viewport)
        m = np.zeros(rgb.shape[:2], np.uint8)
        cv2.circle(m, (1880, 614), 56, 1, -1)
        cv2.ellipse(m, (1872, 668), (70, 26), 0, 0, 360, 1, -1)
        rgb = cv2.inpaint(rgb, m, 25, cv2.INPAINT_TELEA)
        im = Image.fromarray(rgb)
        im.save(OUT / f'hero-{lang}-wide.webp', quality=92, method=6)
        # mobile: tent, phone, cup, receipt and both small spheres whole
        im.crop((740, 70, 1830, 1070)).save(OUT / f'hero-{lang}-tall.webp', quality=92, method=6)
        if lang == 'en':
            im.crop((700, 160, 1920, 800)).resize((1200, 630), Image.LANCZOS).save(OUT / 'og-backdrop.png', optimize=True)
        print(lang, 'corners', [tuple(rgb[y, x]) for (x, y) in [(5, 5), (5, 1074), (1914, 5), (1914, 1074), (400, 540)]])


if __name__ == '__main__':
    main()
