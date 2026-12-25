#!/usr/bin/env python3
"""Builds the serif font files in assets/fonts/ from the Source Serif 4 variable font.

Why: the frames load Source Serif 4 from Google Fonts as a variable font
(`family=Source+Serif+4:opsz,wght@8..60,600`). Browsers then set the optical size axis
(`opsz`) to the font size, so a 24px title uses the opsz 24 design. A static TTF has one
fixed optical size (the @expo-google-fonts 600 file is opsz 14, 6 to 17% wider than the
frames). This script cuts the same designs from the same source file:

  - native (iOS, Android): one static TTF per serif size of the type scale, at wght 600 and
    opsz = that size. React Native gets each one as its own family name (src/theme/fonts.ts).
  - web: one variable woff2 with wght pinned at 600 and the opsz axis kept (8 to 60). The
    browser picks the optical size from the font size, exactly as in the frames.

The source is Source Serif 4 v4.004 from github.com/google/fonts at a pinned commit, checked by
SHA-256. Licence: SIL Open Font License 1.1 (assets/fonts/OFL.txt). The font's copyright
notice reserves the font name 'Source', and these files are Modified Versions (instanced and
subset), so their family names and file names are "Meshfolk Serif" and never contain "Source".
The copyright notice and licence fields stay in every file.

Run from the repo root (needs Python 3 with fonttools and brotli):

  python3 -m venv /tmp/mf-fonts && /tmp/mf-fonts/bin/pip install fonttools brotli
  /tmp/mf-fonts/bin/python scripts/build-fonts.py            # write assets/fonts/
  /tmp/mf-fonts/bin/python scripts/build-fonts.py --check    # fail if assets/fonts/ is stale

Change SERIF_SIZES when the type scale (src/theme/tokens.extended.ts) gets a new serif size, then run it.
"""

import argparse
import hashlib
import io
import sys
import urllib.request
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "fonts"

COMMIT = "7b203a635ebe80801c80f29633d4fc467cd1214e"  # google/fonts: "sourceserif4: v4.004 added."
SOURCE_URL = f"https://raw.githubusercontent.com/google/fonts/{COMMIT}/ofl/sourceserif4/SourceSerif4%5Bopsz%2Cwght%5D.ttf"
SOURCE_SHA256 = "97b2d4da6e3cb494b5a1e66ae176914d852ccabef49e0c02c0df25f3e39aca0b"
LICENSE_URL = "https://raw.githubusercontent.com/google/fonts/01aa15d05749e35be9167f3f44e6a243f00cd2fc/ofl/sourceserif4/OFL.txt"
LICENSE_SHA256 = "5f94c3fd3a23131a417ab5a0c8452de57e70c3cfb9f604d88241f7065ebf9fd9"

WEIGHT = 600
# Serif font sizes in src/theme/tokens.extended.ts (px). Each gets a static instance at opsz = size.
SERIF_SIZES = [24, 28, 34, 40]

FAMILY = "Meshfolk Serif"
PS_FAMILY = "MeshfolkSerif"


def fetch(url: str, sha256: str) -> bytes:
    with urllib.request.urlopen(url) as response:
        data = response.read()
    digest = hashlib.sha256(data).hexdigest()
    if digest != sha256:
        sys.exit(f"Checksum mismatch for {url}: {digest}")
    return data


def rename(font: TTFont, family: str, postscript: str, note: str) -> None:
    """Family names without the reserved name. Keeps copyright (0) and licence (13, 14)."""
    name = font["name"]
    keep = {0, 7, 8, 9, 11, 12, 13, 14}
    name.names = [n for n in name.names if n.nameID in keep or n.nameID >= 256]
    version = "Version 4.004"
    for name_id, value in {
        1: family,
        2: "Regular",
        3: f"4.004;MESHFOLK;{postscript}",
        4: f"{family}",
        5: f"{version}; {note}",
        6: postscript,
        10: f"Derived from Source Serif 4 4.004 by Meshfolk: {note}. Renamed as the font name 'Source' is reserved.",
    }.items():
        name.setName(value, name_id, 3, 1, 0x409)
        name.setName(value, name_id, 1, 0, 0)


def finish(font: TTFont, flavor: str | None) -> bytes:
    """Subset to every character of the source (no glyphs only reachable through features the
    browser does not turn on by default), drop hinting, save."""
    options = subset.Options()
    options.hinting = False
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]  # plus those fvar and STAT use
    options.name_languages = ["*"]
    options.notdef_outline = True
    options.glyph_names = False
    options.drop_tables += ["DSIG"]
    options.flavor = flavor
    # Round-trip first: subsetting a freshly instanced font in memory trips over gvar.
    staged = io.BytesIO()
    font.save(staged)
    font = TTFont(io.BytesIO(staged.getvalue()), recalcTimestamp=False)
    unicodes = list(font.getBestCmap().keys())
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=unicodes)
    subsetter.subset(font)
    for record in font["name"].names:
        if "Source" in str(record) and record.nameID not in (0, 7, 10):  # copyright, trademark, description
            sys.exit(f"name {record.nameID} still says {record}")
    font.flavor = flavor
    buffer = io.BytesIO()
    font.save(buffer)
    return buffer.getvalue()


def build() -> dict[str, bytes]:
    source = fetch(SOURCE_URL, SOURCE_SHA256)
    modified = TTFont(io.BytesIO(source))["head"].modified
    files: dict[str, bytes] = {"OFL.txt": fetch(LICENSE_URL, LICENSE_SHA256)}

    def load() -> TTFont:
        return TTFont(io.BytesIO(source), recalcTimestamp=False)

    # Web: one variable file, wght pinned, opsz kept.
    web = instancer.instantiateVariableFont(load(), {"wght": WEIGHT})
    web["fvar"].instances = []  # named instances carry the source's names; CSS does not use them
    rename(web, f"{FAMILY} SemiBold", f"{PS_FAMILY}-SemiBold", "wght 600, opsz axis 8-60")
    web["head"].modified = modified
    files["meshfolk-serif-600-opsz.woff2"] = finish(web, "woff2")

    # Native: one static file per size.
    for size in SERIF_SIZES:
        font = instancer.instantiateVariableFont(load(), {"wght": WEIGHT, "opsz": size})
        if "STAT" in font:
            del font["STAT"]
        rename(font, f"{FAMILY} {size} SemiBold", f"{PS_FAMILY}{size}-SemiBold", f"wght 600, opsz {size}")
        font["head"].modified = modified
        files[f"meshfolk-serif-600-opsz{size}.ttf"] = finish(font, None)
    return files


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true", help="fail if assets/fonts/ differs from a fresh build")
    args = parser.parse_args()

    files = build()
    stale = []
    for name, data in files.items():
        path = OUT / name
        if args.check:
            if not path.exists() or path.read_bytes() != data:
                stale.append(name)
        else:
            OUT.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            print(f"{name}  {len(data):>8} bytes")
    if args.check:
        extra = sorted(p.name for p in OUT.glob("meshfolk-serif-*") if p.name not in files)
        if stale or extra:
            sys.exit(f"assets/fonts is stale: {', '.join(stale + extra)}. Run scripts/build-fonts.py.")
        print("assets/fonts matches the build")


if __name__ == "__main__":
    main()
