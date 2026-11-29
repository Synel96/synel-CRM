"""
Betűkészlet-szűkítés: a Plus Jakarta Sans változtatható fontból csak azokat a
karaktereket és vastagságokat tartjuk meg, amelyeket a CRM ténylegesen
használ (magyar ábécé, írásjelek, 400–700 vastagság). Az eredmény két kis
woff2 az assets/fonts/ mappában – ezeket commitoljuk, a buildhez nem kell
Python.

Újragenerálás (csak ha bővül a karakterkészlet vagy cserélődik a font):
  pip install fonttools brotli
  python3 scripts/subset-fonts.py
"""

from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "node_modules/@fontsource-variable/plus-jakarta-sans/files"
OUT = ROOT / "assets/fonts"

# A Tailwind-osztályokban és a Markdown-előnézetben használt vastagságok:
# normal 400, medium 500, semibold 600, bold 700 (<strong>, címsorok).
WEIGHTS = (400, 700)

# Alap latin + Latin-1 (á, é, í, ó, ö, ú, ü, ×, ·), magyar idézőjelek („ ”),
# gondolatjel, három pont, euró, nyilak, mínuszjel.
MAIN = "U+0020-007E,U+00A0-00FF,U+2013-2014,U+2018-201E,U+2022,U+2026,U+20AC,U+2190-2193,U+2212"
# A magyar hosszú ő és ű – csak ezek hiányoznak a Latin-1-ből.
HU = "U+0150-0151,U+0170-0171"

JOBS = [
    ("plus-jakarta-sans-latin-wght-normal.woff2", MAIN, "plus-jakarta-sans-latin.woff2"),
    ("plus-jakarta-sans-latin-ext-wght-normal.woff2", HU, "plus-jakarta-sans-hu.woff2"),
]


def build(src: str, unicodes: str, out: str) -> None:
    font = TTFont(SRC / src)
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["kern", "liga", "calt", "locl", "mark", "mkmk", "ccmp", "tnum"]
    opts.name_IDs = ["*"]
    opts.notdef_glyph = False
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=subset.parse_unicodes(unicodes))
    sub.subset(font)
    # A vastagság-tengely szűkítése a szűkítés után (kevesebb glifán gyorsabb).
    font = instantiateVariableFont(font, {"wght": WEIGHTS})
    path = OUT / out
    font.flavor = "woff2"
    font.save(path)
    print(f"{out}: {path.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for job in JOBS:
        build(*job)
