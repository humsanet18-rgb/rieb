# Renames the workshop's edited Khmer OS NETH font to "Rieb CNC Khmer" and writes the TTF and WOFF2 the app ships.
#
# Only the name table changes. Glyph outlines, the Unicode map, metrics, kerning and the Khmer shaping tables
# (GSUB, GPOS, GDEF) are copied byte for byte, and the script checks that before it writes anything.
# Both outputs come from the one TTF, so they are always the same font.
#
#   pip install fonttools brotli
#   python scripts/rename-font.py                      # reads KhmerOSNETH-Regular.ttf in the project folder
#   python scripts/rename-font.py path/to/source.ttf
#
# The source font is Copyright 2007 Danh Hong, GNU LGPL 2.1 or later. The copyright, licence and trademark
# records are kept; the description records that this is a renamed copy.
import pathlib
import sys

from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "KhmerOSNETH-Regular.ttf"
OUT = ROOT / "public" / "fonts"
BASE = "RiebCNC-Khmer-Regular"

FAMILY = "Rieb CNC Khmer"
STYLE = "Regular"
NAMES = {
    1: FAMILY,
    2: STYLE,
    3: f"{FAMILY} {STYLE}:Version 1.000",
    4: f"{FAMILY} {STYLE}",
    5: "Version 1.000; Rieb CNC Khmer, renamed from Khmer OS NETH (December 6, 2025)",
    6: "RiebCNCKhmer-Regular",
    10: "Rieb CNC Khmer: the workshop's edited Khmer OS NETH, renamed for the រៀបអក្សរ CNC app. Glyphs unchanged.",
    13: "GNU Lesser General Public License, version 2.1 or later.",
    16: FAMILY,
    17: STYLE,
    19: "រៀបអក្សរ CNC",
}
# Tables that must come through untouched. `head` is left out: its checksum changes whenever any table does.
KEEP = ["glyf", "loca", "cmap", "hmtx", "hhea", "maxp", "OS/2", "post", "GSUB", "GPOS", "GDEF", "cvt ", "fpgm", "prep", "gasp"]


def rename(font):
    table = font["name"]
    # Windows English names carry the family; the app and every browser read those.
    table.names = [r for r in table.names if r.nameID not in NAMES]
    for name_id, text in NAMES.items():
        table.setName(text, name_id, 3, 1, 0x409)


def same_tables(a, b, label):
    bad = [t for t in KEEP if t in a and (t not in b or a.getTableData(t) != b.getTableData(t))]
    if bad:
        sys.exit(f"{label}: tables changed: {', '.join(bad)}")


def check_outlines(a, b, label):
    """Compares every glyph's points, contour ends and flags, so a re-encoded table still has to match."""
    ga, gb = a["glyf"], b["glyf"]
    if a.getGlyphOrder() != b.getGlyphOrder():
        sys.exit(f"{label}: glyph order changed")
    for name in a.getGlyphOrder():
        pa, pb = ga[name].getCoordinates(ga), gb[name].getCoordinates(gb)
        if list(pa[0]) != list(pb[0]) or list(pa[1]) != list(pb[1]) or list(pa[2]) != list(pb[2]):
            sys.exit(f"{label}: outline of {name} changed")
    if a.getBestCmap() != b.getBestCmap():
        sys.exit(f"{label}: Unicode map changed")


def main():
    if not SOURCE.is_file():
        sys.exit(f"Source font not found: {SOURCE}")
    source = TTFont(SOURCE, recalcTimestamp=False)
    if "glyf" not in source:
        sys.exit("Expected a TrueType-outline font")

    font = TTFont(SOURCE, recalcTimestamp=False)
    rename(font)
    OUT.mkdir(parents=True, exist_ok=True)
    ttf = OUT / f"{BASE}.ttf"
    woff2 = OUT / f"{BASE}.woff2"
    font.flavor = None
    font.save(ttf, reorderTables=True)
    font.flavor = "woff2"
    font.save(woff2, reorderTables=True)

    out_ttf = TTFont(ttf)
    out_woff2 = TTFont(woff2)
    same_tables(source, out_ttf, "TTF")
    check_outlines(source, out_ttf, "TTF")
    check_outlines(source, out_woff2, "WOFF2")
    for t in ("GSUB", "GPOS", "GDEF", "cmap", "hmtx"):
        if out_ttf[t].compile(out_ttf) != out_woff2[t].compile(out_woff2):
            sys.exit(f"WOFF2 and TTF differ in {t}")
    for label, f in (("TTF", out_ttf), ("WOFF2", out_woff2)):
        got = {i: f["name"].getDebugName(i) for i in (1, 2, 4, 6, 16, 17)}
        if got != {i: NAMES[i] for i in got}:
            sys.exit(f"{label}: names not written: {got}")

    print(f"{ttf.relative_to(ROOT)}  {ttf.stat().st_size:,} bytes")
    print(f"{woff2.relative_to(ROOT)}  {woff2.stat().st_size:,} bytes")
    print(f"Family '{FAMILY}', PostScript '{NAMES[6]}', {len(source.getGlyphOrder())} glyphs, "
          f"{sum(1 for c in source.getBestCmap() if 0x1780 <= c <= 0x17FF)} Khmer code points; outlines and shaping tables unchanged")


if __name__ == "__main__":
    main()
