"""
Vendor and subset the app's webfonts.

Run:  python scripts/build-fonts.py                      (rebuild every face)
      python scripts/build-fonts.py --only playfair,outfit   (rebuild just those)
      python scripts/build-fonts.py --css-only               (rebuild none, rewrite the two generated files)

--only builds the named faces and leaves every other .woff2 on disk untouched.
Use it to add or change one face: the files already shipped stay byte for byte
as they are, which a full run cannot promise. The same font encodes to
different bytes under a different fontTools version and, measured, even from
one run to the next with the same version (a few dozen to a hundred bytes; the
glyphs are the same). src/fonts.css and src/lib/heading-fonts.json are always
written whole, from the face list below.

WHY THIS EXISTS

The fonts used to load from fonts.googleapis.com through a render-blocking
<link> in index.html. Three reasons that was wrong for this app:

  1. Two extra DNS + TLS handshakes before a single word could paint, on
     restaurant wifi, for a guest whose whole visit is one page load. The
     service worker cached them, which helps the second visit — and a guest who
     scans a QR at a table only ever has a first.
  2. It sent every guest's IP to a third party before the page rendered, while
     /privacy tells them the app is first-party with no cross-visit identity.
     Whatever BiH law requires, the page should not claim one thing while the
     markup does another.
  3. A third-party outage took the typography with it.

WHY VARIABLE FONTS

Every family is kept variable, with the weight axis intact. One file covers
every weight the UI uses instead of four or more static ones — fewer requests,
less total weight, and adding a weight later costs nothing.

A NOTE ON THE SOURCE FILE, LEARNED THE HARD WAY

Do NOT subset Google's per-subset woff2 files. Google splits a face into
`latin` (U+0000-00FF) and `latin-ext` (U+0100 upward) as SEPARATE files. Taking
the latin-ext file and asking for Basic Latin yields a font with 31 glyphs — no
lowercase, no digits — which renders as a silent fallback everywhere and looks
almost right in a screenshot. Always subset from the full font.
"""
import argparse
import io
import json
import os
import sys
import urllib.request

from fontTools import subset as ft_subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'fonts')
CACHE = os.path.join(ROOT, 'node_modules', '.cache', 'fonts-src')

# Order matters: it is the order of the @font-face blocks in src/fonts.css and
# of the entries in src/lib/heading-fonts.json. Append new faces at the end.
SOURCES = {
    'lora': 'https://github.com/google/fonts/raw/main/ofl/lora/Lora%5Bwght%5D.ttf',
    'inter': 'https://github.com/google/fonts/raw/main/ofl/inter/Inter%5Bopsz,wght%5D.ttf',
    # Heading faces a restaurant's theme can choose (restaurants/<id>/theme.css
    # sets --font-serif). A browser downloads a face only when text on the page
    # uses it, so a face nobody picks is never fetched.
    'cormorant': 'https://github.com/google/fonts/raw/main/ofl/cormorantgaramond/CormorantGaramond%5Bwght%5D.ttf',
    'cormorant-italic': 'https://github.com/google/fonts/raw/main/ofl/cormorantgaramond/CormorantGaramond-Italic%5Bwght%5D.ttf',
    'playfair': 'https://github.com/google/fonts/raw/main/ofl/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf',
    'fraunces': 'https://github.com/google/fonts/raw/main/ofl/fraunces/Fraunces%5BSOFT,WONK,opsz,wght%5D.ttf',
    'outfit': 'https://github.com/google/fonts/raw/main/ofl/outfit/Outfit%5Bwght%5D.ttf',
}

# The CSS family and style of each file.
FAMILY = {
    'lora': 'Lora', 'inter': 'Inter',
    'cormorant': 'Cormorant Garamond', 'cormorant-italic': 'Cormorant Garamond',
    'playfair': 'Playfair Display', 'fraunces': 'Fraunces', 'outfit': 'Outfit',
}
STYLE = {'cormorant-italic': 'italic'}

# The faces a theme may choose for headings, written to src/lib/heading-fonts.json.
# Inter is the body font and is not on the list. `files` are the entries of
# SOURCES that belong to the family, upright first; `weights` comes from the
# first file's WEIGHT_RANGE below.
HEADING_FONTS = [
    {'id': 'lora', 'files': ['lora'], 'character': 'soft book serif', 'fallback': 'Georgia, serif'},
    {'id': 'cormorant', 'files': ['cormorant', 'cormorant-italic'], 'character': 'elegant high-contrast serif, with italic', 'fallback': 'Georgia, serif'},
    {'id': 'playfair', 'files': ['playfair'], 'character': 'high-contrast display serif', 'fallback': 'Georgia, serif'},
    {'id': 'fraunces', 'files': ['fraunces'], 'character': 'soft modern serif', 'fallback': 'Georgia, serif'},
    {'id': 'outfit', 'files': ['outfit'], 'character': 'geometric sans', 'fallback': 'ui-sans-serif, system-ui, sans-serif'},
]

# Google's latin-ext covers all of Central and Eastern Europe — Polish ogoneks,
# Romanian commas, Hungarian double acutes, Turkish dotless i. The menu is
# Bosnian, English and Arabic. Keep what is rendered, drop the rest.
#
# Arabic is deliberately absent: none of these faces has Arabic glyphs, so the
# `ar` locale renders in the system Arabic font, exactly as before.
UNICODES = ','.join([
    'U+0020-007E',   # Basic Latin
    'U+00A0-00FF',   # Latin-1 Supplement
    'U+0106-0107',   # C c with acute
    'U+010C-010D',   # C c with caron
    'U+0110-0111',   # D d with stroke
    'U+0160-0161',   # S s with caron
    'U+017D-017E',   # Z z with caron
    'U+2010-2015',   # hyphens and dashes
    'U+2018-201A',   # curly single quotes
    'U+201C-201E',   # curly double quotes
    'U+2020-2022',   # dagger, bullet
    'U+2026',        # ellipsis
    'U+2030',        # per mille
    'U+2039-203A',   # guillemets
    'U+20AC',        # euro
    'U+2122',        # trademark
    'U+2190-2193',   # arrows used in staff copy
    'U+2212',        # minus sign
    'U+2713-2717',   # ticks and crosses
])

# Axes nothing varies are pinned, which shrinks the file. Inter carries an
# optical-size axis; nothing in the UI varies optical size. Fraunces has three
# extra axes: optical size at 72 (the display cut, made for large headings),
# SOFT at 50 (half-rounded terminals) and WONK at 0 (the plain, not the leaning,
# h m n s forms).
PIN_AXES = {
    'inter': {'opsz': 16},
    'lora': {}, 'cormorant': {}, 'cormorant-italic': {},
    'playfair': {}, 'outfit': {},
    'fraunces': {'opsz': 72, 'SOFT': 50, 'WONK': 0},
}

# Kept as a range so one file serves every weight. Inter's axis runs 100-900,
# but the UI only ever asks for 400 through 700, and clamping the range lets
# the instancer drop the deltas outside it. Cormorant's display sizes use its
# light 300. Playfair Display runs to 900; its black is not used.
WEIGHT_RANGE = {
    'lora': (400, 700), 'inter': (400, 700),
    'cormorant': (300, 700), 'cormorant-italic': (300, 600),
    'playfair': (400, 800), 'fraunces': (400, 700), 'outfit': (400, 700),
}

# Where the weight axis rests when no weight is asked for. Only needed when the
# file's own default lies outside the range kept: google/fonts' Fraunces has its
# default master at weight 900 (with optical size 9 and WONK 1), so clamping to
# 400-700 alone would move the default to 700. Set it to 400 instead.
WEIGHT_DEFAULT = {'fraunces': 400}

# Layout features kept in every subset, and extras for particular faces.
#   lnum: Cormorant's default figures are old-style (a '2' at x-height, a '5'
#         below the line); prices in a heading face want lining ones.
#   rvrn: substitutions that depend on a variation axis. Outfit swaps its Đ for
#         a different drawing from about weight 600 up, and when the instancer
#         pins Fraunces' WONK to 0 it folds the plain h m n s (instead of the
#         leaning ones) into this feature. Dropping it would show the wrong
#         glyphs without any error. Lora has an rvrn too, but it only touches a
#         Cyrillic letter outside the subset, and the shipped lora.woff2 was
#         built without it and must stay byte for byte as it is.
LAYOUT_FEATURES = ['kern', 'liga', 'calt', 'tnum', 'lnum']
EXTRA_FEATURES = {'fraunces': ['rvrn'], 'outfit': ['rvrn']}


def fetch(name, url):
    os.makedirs(CACHE, exist_ok=True)
    dst = os.path.join(CACHE, name + '.ttf')
    if os.path.exists(dst):
        return dst
    print('downloading ' + name + '...')
    req = urllib.request.Request(url, headers={'User-Agent': 'tableflow-font-build'})
    with urllib.request.urlopen(req, timeout=120) as r, open(dst, 'wb') as f:
        f.write(r.read())
    return dst


def build(name, src, dst):
    """Instance, subset and write one face as WOFF2."""
    lo, hi = WEIGHT_RANGE[name]

    font = TTFont(src)

    # Pin the axes nothing varies, and clamp weight to the range the UI
    # asks for. `wght: (lo, hi)` keeps it an axis; a bare number would
    # freeze it and give us back a static font.
    limits = dict(PIN_AXES[name])
    limits['wght'] = (lo, WEIGHT_DEFAULT[name], hi) if name in WEIGHT_DEFAULT else (lo, hi)
    font = instancer.instantiateVariableFont(font, limits, updateFontNames=False)

    # Round-trip through a buffer before subsetting. The instancer leaves
    # some tables lazily bound to the original file, and the subsetter then
    # trips over a cmap entry whose glyph it cannot resolve (uni00A0 is the
    # one that shows up first). Saving and reopening materialises them.
    buf = io.BytesIO()
    font.save(buf)
    font.close()
    buf.seek(0)
    font = TTFont(buf)

    subsetter = ft_subset.Subsetter(options=ft_subset.Options(
        layout_features=LAYOUT_FEATURES + EXTRA_FEATURES.get(name, []),
        drop_tables=['DSIG'],
        notdef_outline=True,
    ))
    subsetter.populate(unicodes=ft_subset.parse_unicodes(UNICODES))
    subsetter.subset(font)

    font.flavor = 'woff2'
    font.save(dst)
    font.close()


def write_text(path, text):
    """Write `text` (written with LF) keeping the line endings the file has.

    A checkout on Windows has CRLF files and git turns them back to LF on
    commit; a regenerated file must not flip between the two. A new file gets
    the platform's own."""
    newline = os.linesep
    if os.path.exists(path):
        with open(path, 'rb') as f:
            newline = '\r\n' if b'\r\n' in f.read() else '\n'
    with open(path, 'w', encoding='utf-8', newline='') as f:
        f.write(text.replace('\n', newline))


def parse_only(arg):
    if arg is None:
        return list(SOURCES)
    names = [n.strip() for n in arg.split(',') if n.strip()]
    unknown = [n for n in names if n not in SOURCES]
    if unknown or not names:
        sys.exit('--only: unknown face %s. Faces: %s' % (', '.join(unknown) or '(none given)', ', '.join(SOURCES)))
    # Keep the order of SOURCES, whatever order the names came in.
    return [n for n in SOURCES if n in names]


def font_face(name):
    lo, hi = WEIGHT_RANGE[name]
    return (
        "@font-face {\n"
        "  font-family: '" + FAMILY[name] + "';\n"
        "  font-style: " + STYLE.get(name, 'normal') + ";\n"
        "  font-weight: " + str(lo) + " " + str(hi) + ";\n"
        "  font-display: swap;\n"
        "  src: url('/fonts/" + name + ".woff2') format('woff2');\n"
        "}"
    )


def heading_fonts():
    out = []
    for h in HEADING_FONTS:
        lo, hi = WEIGHT_RANGE[h['files'][0]]
        out.append({
            'id': h['id'],
            'family': FAMILY[h['files'][0]],
            'character': h['character'],
            'files': ['/fonts/' + n + '.woff2' for n in h['files']],
            'weights': str(lo) + ' ' + str(hi),
            'italic': any(STYLE.get(n) == 'italic' for n in h['files']),
            'fallback': h['fallback'],
        })
    return out


def main():
    ap = argparse.ArgumentParser(description="Vendor and subset the app's webfonts.")
    ap.add_argument('--only', metavar='NAME,NAME', help='rebuild just these faces (' + ', '.join(SOURCES) + '); every other .woff2 is left as it is')
    ap.add_argument('--css-only', action='store_true', help='rebuild no font; rewrite src/fonts.css and src/lib/heading-fonts.json from the .woff2 files on disk')
    args = ap.parse_args()
    if args.css_only and args.only:
        ap.error('--only and --css-only do not go together')
    build_names = [] if args.css_only else parse_only(args.only)

    os.makedirs(OUT, exist_ok=True)

    # A face not in SOURCES that is still on disk would ship in dist/ unused.
    stray = sorted(f for f in os.listdir(OUT) if f.endswith('.woff2') and f[:-len('.woff2')] not in SOURCES)
    for f in stray:
        print('warning: public/fonts/' + f + ' is not in SOURCES (left alone)')

    total_src = total_out = 0

    for name, url in SOURCES.items():
        src = fetch(name, url)
        dst = os.path.join(OUT, name + '.woff2')

        if name in build_names:
            # Remove only what is being rebuilt, so a failed run cannot leave
            # a stale file that looks fresh.
            if os.path.exists(dst):
                os.remove(dst)
            build(name, src, dst)
            print('%4d KB  %s.woff2' % (os.path.getsize(dst) // 1024, name))
        elif not os.path.exists(dst):
            sys.exit('public/fonts/' + name + '.woff2 is missing: build it with --only ' + name)

        # Totals count every face, rebuilt or not, from the files on disk.
        total_src += os.path.getsize(src)
        total_out += os.path.getsize(dst)

    header = (
        "/*\n"
        " * Self-hosted, subset webfonts. GENERATED — edit scripts/build-fonts.py.\n"
        " *\n"
        " * These used to come from fonts.googleapis.com via a render-blocking <link>,\n"
        " * which cost two extra handshakes before any text could paint and sent every\n"
        " * guest's IP to a third party while /privacy promised otherwise.\n"
        " *\n"
        " * Variable fonts with the weight axis kept, so one file per face covers every\n"
        " * weight the UI uses. Inter (body) and Lora (headings) are the app's default\n"
        " * look. The others are heading faces a restaurant's theme can choose\n"
        " * (restaurants/<id>/theme.css sets --font-serif): Cormorant Garamond,\n"
        " * Playfair Display, Fraunces and Outfit. A browser downloads a face only on\n"
        " * pages whose text uses it.\n"
        " *\n"
        " * Subset to Latin plus the Bosnian diacritics and the punctuation actually\n"
        " * rendered. Arabic is in none of them — the ar locale uses the system\n"
        " * Arabic font, as before.\n"
        " *\n"
        " * " + str(total_src // 1024) + " KB of source font -> "
        + str(total_out // 1024) + " KB shipped.\n"
        " */\n"
    )
    write_text(os.path.join(ROOT, 'src', 'fonts.css'),
               header + '\n' + '\n\n'.join(font_face(n) for n in SOURCES) + '\n')

    # The faces a theme may choose for headings: one entry per family.
    os.makedirs(os.path.join(ROOT, 'src', 'lib'), exist_ok=True)
    # One entry per line: short enough to read and to diff.
    entries = ',\n'.join('  ' + json.dumps(e, ensure_ascii=False) for e in heading_fonts())
    write_text(os.path.join(ROOT, 'src', 'lib', 'heading-fonts.json'), '[\n' + entries + '\n]\n')

    print('\n%d KB source -> %d KB shipped (all %d faces)' % (total_src // 1024, total_out // 1024, len(SOURCES)))
    print('wrote src/fonts.css and src/lib/heading-fonts.json')


if __name__ == '__main__':
    main()
