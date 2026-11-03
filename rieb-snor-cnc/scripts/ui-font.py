# Copies Khmer OS Content, the app's interface font for Khmer, into public/fonts as TTF and WOFF2.
#
# The font is not changed: the TTF is copied byte for byte and the WOFF2 is the same font, compressed.
#
#   pip install fonttools brotli
#   python scripts/ui-font.py                                  # reads C:\Windows\Fonts\KhmerOScontent.ttf
#   python scripts/ui-font.py path/to/KhmerOScontent.ttf
#
# Khmer OS Content is Copyright 2007 Danh Hong, GNU LGPL 2.1 or later.
import pathlib
import shutil
import sys

from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(r"C:\Windows\Fonts\KhmerOScontent.ttf")
OUT = ROOT / "public" / "fonts"
BASE = "KhmerOS-Content"

font = TTFont(SOURCE, recalcTimestamp=False)
if font["name"].getDebugName(1) != "Khmer OS Content":
    sys.exit(f"{SOURCE} is not Khmer OS Content")
OUT.mkdir(parents=True, exist_ok=True)
shutil.copyfile(SOURCE, OUT / f"{BASE}.ttf")
font.flavor = "woff2"
font.save(OUT / f"{BASE}.woff2", reorderTables=False)

check = TTFont(OUT / f"{BASE}.woff2")
for tag in ("GSUB", "GPOS", "GDEF", "cmap", "hmtx"):
    if tag in font and check.getTableData(tag) != TTFont(SOURCE).getTableData(tag):
        sys.exit(f"WOFF2 differs from the TTF in {tag}")
for ext in ("ttf", "woff2"):
    print(f"{BASE}.{ext}", (OUT / f"{BASE}.{ext}").stat().st_size, "bytes")
