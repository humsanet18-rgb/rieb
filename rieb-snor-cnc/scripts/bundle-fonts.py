# Copies the openly licensed Khmer fonts on this computer into the app, so they give exact outlines on every device.
#
# Only fonts whose own licence record says SIL Open Font License, GNU (L)GPL or Apache 2.0 are copied. Fonts with
# no licence, "All rights reserved", "free for home use" or Microsoft licences are left out: the app is a public
# website, and copying them there would be redistributing them. Those fonts can still be used on the computer they
# are installed on, through the browser's local font access (see docs/FONT.md).
#
# Files are copied byte for byte. Fonts whose glyphs are the same as a font already chosen (renamed copies) are skipped.
#
#   pip install fonttools
#   python scripts/bundle-fonts.py                     # reads C:\Windows\Fonts and the user's font folder
#   python scripts/bundle-fonts.py path/to/folder ...
#
# Writes public/fonts/khmer/*.ttf, public/fonts/khmer/LICENSES.txt and src/features/text/font-catalog.json.
import hashlib
import json
import os
import pathlib
import re
import shutil
import sys

from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "fonts" / "khmer"
CATALOG = ROOT / "src" / "features" / "text" / "font-catalog.json"
OFL_TEXT = ROOT / "node_modules" / "@fontsource" / "battambang" / "LICENSE"
DIRS = [pathlib.Path(p) for p in sys.argv[1:]] or [
    pathlib.Path(r"C:\Windows\Fonts"),
    pathlib.Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "Windows" / "Fonts",
]
# Fonts the app already ships in public/fonts; their glyphs are not copied a second time.
ALREADY = [ROOT / "public" / "fonts" / "RiebCNC-Khmer-Regular.ttf", ROOT / "public" / "fonts" / "KhmerOS-Content.ttf"]
# Ids used by earlier versions, kept so saved drafts and text items find their font again.
# Keyed by the label this script gives the font.
LEGACY_IDS = {"Battambang": "battambang-400", "Battambang Bold": "battambang-700", "Moul": "moul-400"}
WEIGHTS = {100: "Thin", 200: "ExtraLight", 300: "Light", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black"}
MAX_BYTES = 4_000_000
MIN_KHMER = 60  # code points in U+1780–U+17FF; fewer means a symbol or partial font


def names(font):
    n = font["name"]
    return lambda i: (n.getDebugName(i) or "").strip()


def licence(text):
    t = text.lower()
    if "open font license" in t or "scripts.sil.org/ofl" in t or re.search(r"\bofl\b", t):
        return "OFL-1.1"
    if "lesser general public" in t or "lgpl" in t:
        return "LGPL-2.1-or-later"
    if "general public license" in t or re.search(r"\bgpl\b", t):
        return "GPL"
    if "apache license" in t:
        return "Apache-2.0"
    return None


def glyph_hash(font):
    h = hashlib.sha1()
    for tag in ("glyf", "CFF ", "GSUB", "GPOS"):
        if tag in font:
            h.update(font.reader[tag])
    return h.hexdigest()


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


seen_glyphs = {glyph_hash(TTFont(p, lazy=True)) for p in ALREADY if p.exists()}
candidates = []
for d in DIRS:
    if not d.is_dir():
        continue
    for p in sorted(d.iterdir(), key=lambda x: x.name.lower()):
        if p.suffix.lower() not in (".ttf", ".otf") or " - Copy" in p.name or p.stat().st_size > MAX_BYTES:
            continue
        try:
            font = TTFont(p, lazy=True)
            get = names(font)
            cmap = font.getBestCmap() or {}
        except Exception:  # a damaged file; the browser would reject it too
            continue
        if sum(1 for c in cmap if 0x1780 <= c <= 0x17FF) < MIN_KHMER or "GSUB" not in font:
            continue
        kind = licence(" ".join((get(0), get(13), get(14))))
        if not kind:
            continue
        family, ps = get(16) or get(1), get(6) or p.stem
        family = re.sub(r"\s+(Regular|Normal)$", "", family)
        # The style comes from the weight and italic flags, as some fonts' style names are wrong ("Nokora Regular" for the bold).
        os2 = font["OS/2"] if "OS/2" in font else None
        style = " ".join(x for x in (WEIGHTS.get(round((os2.usWeightClass if os2 else 400) / 100) * 100, ""), "Italic" if os2 and os2.fsSelection & 1 else "") if x)
        label = family if not style or style.lower() in family.lower() else f"{family} {style}"
        if "diagnostic" in label.lower():  # a test build of Khmer Busra, not meant for text
            continue
        candidates.append({"path": p, "ps": ps, "label": label, "glyphs": glyph_hash(font), "licence": kind, "copyright": get(0), "licenceText": get(13), "licenceUrl": get(14)})

# Renamed copies have the same glyphs; the original Khmer OS name is kept where there is one.
picked = []
for f in sorted(candidates, key=lambda x: (not x["label"].startswith("Khmer OS"), x["label"].lower())):
    if f["glyphs"] not in seen_glyphs:
        seen_glyphs.add(f["glyphs"])
        picked.append(f)

# Labels must tell fonts apart in the list.
counts = {}
for f in picked:
    counts[f["label"]] = counts.get(f["label"], 0) + 1
for f in picked:
    if counts[f["label"]] > 1:
        f["label"] = f"{f['label']} ({f['path'].stem})"

if OUT.exists():
    shutil.rmtree(OUT)
OUT.mkdir(parents=True)
catalog, notices, used = [], [], set()
for f in sorted(picked, key=lambda x: x["label"].lower()):
    base = slug(f["ps"]) or slug(f["path"].stem)
    while base in used:
        base += "-2"
    used.add(base)
    name = f"{base}.ttf"
    shutil.copyfile(f["path"], OUT / name)
    catalog.append({"id": LEGACY_IDS.get(f["label"], f"kh-{base}"), "label": f["label"], "file": f"fonts/khmer/{name}", "licence": f["licence"]})
    notices.append("\n".join(x for x in (
        f"{f['label']} ({name})",
        f["copyright"],
        f"Licence: {f['licence']}",
        f["licenceText"],
        f["licenceUrl"],
    ) if x))

ofl = OFL_TEXT.read_text(encoding="utf-8")
ofl = ofl[ofl.index("SIL OPEN FONT LICENSE"):] if "SIL OPEN FONT LICENSE" in ofl else ofl
(OUT / "LICENSES.txt").write_text(
    "Khmer fonts included with the រៀបអក្សរ CNC app\n"
    "Each font is an unmodified copy. Its copyright and licence, as recorded in the font file itself, follow.\n\n"
    + "\n\n----------------------------------------------------------------------------------------\n\n".join(notices)
    + "\n\n========================================================================================\n\n"
    "GNU Lesser General Public License 2.1: https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html\n"
    "GNU General Public License: https://www.gnu.org/licenses/\n"
    "Apache License 2.0: https://www.apache.org/licenses/LICENSE-2.0\n\n"
    "SIL Open Font License 1.1, for the fonts marked OFL-1.1:\n\n" + ofl,
    encoding="utf-8",
)
CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
size = sum((OUT / c["file"].split("/")[-1]).stat().st_size for c in catalog)
print(f"{len(catalog)} fonts, {size / 1e6:.1f} MB -> {OUT}")
for k in sorted({c['licence'] for c in catalog}):
    print(f"  {k}: {sum(1 for c in catalog if c['licence'] == k)}")
