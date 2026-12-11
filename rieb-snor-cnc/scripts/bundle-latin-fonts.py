# Copies a chosen set of openly licensed English (Latin) fonts on this computer into the app, so English letters can
# be cut with exact outlines on every device, next to the Khmer fonts of scripts/bundle-fonts.py.
#
# Only the files named in PICK are considered, and only when the font's own licence record says SIL Open Font
# License or Apache 2.0 (the same rule as the Khmer fonts). The set favours shapes that cut well in foam: bold sans,
# condensed, slab and display faces, and a few joined scripts. Files are copied byte for byte.
#
#   pip install fonttools
#   python scripts/bundle-latin-fonts.py                     # reads C:\Windows\Fonts and the user's font folder
#   python scripts/bundle-latin-fonts.py path/to/folder ...
#
# Writes public/fonts/latin/*.ttf, public/fonts/latin/LICENSES.txt and src/features/text/font-catalog-latin.json.
import json
import os
import pathlib
import re
import shutil
import sys

from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "fonts" / "latin"
CATALOG = ROOT / "src" / "features" / "text" / "font-catalog-latin.json"
OFL_TEXT = ROOT / "node_modules" / "@fontsource" / "battambang" / "LICENSE"
DIRS = [pathlib.Path(p) for p in sys.argv[1:]] or [
    pathlib.Path(r"C:\Windows\Fonts"),
    pathlib.Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "Windows" / "Fonts",
]
MAX_BYTES = 1_000_000

# File name -> label in the app. The label is the font's family and style as people know it.
PICK = {
    # Sans
    "Montserrat-Regular.ttf": "Montserrat", "Montserrat-Bold.ttf": "Montserrat Bold", "Montserrat-Black.ttf": "Montserrat Black",
    "Roboto-Regular.ttf": "Roboto", "Roboto-Bold.ttf": "Roboto Bold", "Roboto-Black.ttf": "Roboto Black",
    "OpenSans-Regular.ttf": "Open Sans", "OpenSans-Bold.ttf": "Open Sans Bold",
    "Lato-Regular.ttf": "Lato", "Lato-Bold.ttf": "Lato Bold", "Lato-Black.ttf": "Lato Black",
    "NotoSans-Bold.ttf": "Noto Sans Bold", "SourceSansPro-Bold.ttf": "Source Sans Pro Bold", "Inter-Bold-slnt=0.ttf": "Inter Bold",
    "Rubik-Bold.ttf": "Rubik Bold", "Raleway-Bold.ttf": "Raleway Bold", "Quicksand-Bold.ttf": "Quicksand Bold",
    "Dosis-Bold.ttf": "Dosis Bold", "JosefinSans-Bold.ttf": "Josefin Sans Bold",
    # Condensed
    "Oswald-Regular.ttf": "Oswald", "Oswald-Bold.ttf": "Oswald Bold", "RobotoCondensed-Bold.ttf": "Roboto Condensed Bold",
    "BarlowCondensed-Bold.ttf": "Barlow Condensed Bold", "Teko-SemiBold.ttf": "Teko SemiBold",
    # Serif and slab
    "RobotoSlab-Bold.ttf": "Roboto Slab Bold", "ZillaSlab-Bold.ttf": "Zilla Slab Bold", "NotoSerif-Bold.ttf": "Noto Serif Bold",
    "Caladea-Bold.ttf": "Caladea Bold", "Cinzel-Black.ttf": "Cinzel Black", "MarcellusSC-Regular.ttf": "Marcellus SC",
    # Display
    "BlackOpsOne-Regular.ttf": "Black Ops One", "BowlbyOneSC-Regular.ttf": "Bowlby One SC", "RussoOne-Regular.ttf": "Russo One",
    "TitanOne-Regular.ttf": "Titan One", "CarterOne-Regular.ttf": "Carter One", "FugazOne-Regular.ttf": "Fugaz One",
    "SigmarOne-Regular.ttf": "Sigmar One", "Lemon-Regular.ttf": "Lemon", "Limelight-Regular.ttf": "Limelight",
    "Orbitron-Bold.ttf": "Orbitron Bold", "Shrikhand-Regular.ttf": "Shrikhand", "SpicyRice-Regular.ttf": "Spicy Rice",
    "WendyOne-Regular.ttf": "Wendy One", "Coiny-Regular.ttf": "Coiny",
    # Script and hand
    "GreatVibes-Regular.ttf": "Great Vibes", "Cookie-Regular.ttf": "Cookie", "Courgette-Regular.ttf": "Courgette",
    "Norican-Regular.ttf": "Norican", "Playball-Regular.ttf": "Playball", "LeckerliOne-Regular.ttf": "Leckerli One",
    "PermanentMarker.ttf": "Permanent Marker", "Caveat-Bold.ttf": "Caveat Bold", "Kalam-Bold.ttf": "Kalam Bold",
}


def licence(text):
    t = text.lower()
    if "open font license" in t or "scripts.sil.org/ofl" in t or re.search(r"\bofl\b", t):
        return "OFL-1.1"
    if "apache license" in t:
        return "Apache-2.0"
    return None


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


found = {}
for d in DIRS:
    if not d.is_dir():
        continue
    for p in d.iterdir():
        if p.name in PICK and p.name not in found:
            found[p.name] = p

catalog, notices, skipped = [], [], []
if OUT.exists():
    shutil.rmtree(OUT)
OUT.mkdir(parents=True)
for file, label in sorted(PICK.items(), key=lambda x: x[1].lower()):
    p = found.get(file)
    if not p or p.stat().st_size > MAX_BYTES:
        skipped.append(f"{label} (not found)" if not p else f"{label} (too large)")
        continue
    font = TTFont(p, lazy=True)
    get = lambda i: (font["name"].getDebugName(i) or "").strip()
    cmap = font.getBestCmap() or {}
    kind = licence(" ".join((get(0), get(13), get(14))))
    if not kind:
        skipped.append(f"{label} (no open licence)")
        continue
    if sum(1 for c in list(range(0x41, 0x5B)) + list(range(0x61, 0x7B)) if c in cmap) < 52:
        skipped.append(f"{label} (missing letters)")
        continue
    base = slug(label)
    name = f"{base}.ttf"
    shutil.copyfile(p, OUT / name)
    catalog.append({"id": f"en-{base}", "label": label, "file": f"fonts/latin/{name}", "licence": kind})
    notices.append("\n".join(x for x in (f"{label} ({name})", get(0), f"Licence: {kind}", get(13), get(14)) if x))

ofl = OFL_TEXT.read_text(encoding="utf-8")
ofl = ofl[ofl.index("SIL OPEN FONT LICENSE"):] if "SIL OPEN FONT LICENSE" in ofl else ofl
(OUT / "LICENSES.txt").write_text(
    "English (Latin) fonts included with the រៀបអក្សរ CNC app\n"
    "Each font is an unmodified copy. Its copyright and licence, as recorded in the font file itself, follow.\n\n"
    + "\n\n----------------------------------------------------------------------------------------\n\n".join(notices)
    + "\n\n========================================================================================\n\n"
    "Apache License 2.0: https://www.apache.org/licenses/LICENSE-2.0\n\n"
    "SIL Open Font License 1.1, for the fonts marked OFL-1.1:\n\n" + ofl,
    encoding="utf-8",
)
CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
size = sum((OUT / c["file"].split("/")[-1]).stat().st_size for c in catalog)
print(f"{len(catalog)} fonts, {size / 1e6:.1f} MB -> {OUT}")
for s in skipped:
    print("  skipped:", s)
