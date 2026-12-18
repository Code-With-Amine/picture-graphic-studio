"""StreamSphere logo generator. Outputs outlined SVGs (no font dependency).
Usage: python3 build_logos.py <manrope-woff-dir> <out-dir>"""
import sys, math, os
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

FONTS, OUT = sys.argv[1], sys.argv[2]
CH, CR, GD, BL, CO = "#17191E", "#F5F1E8", "#D9B978", "#7896D4", "#E78B83"
BLACK, WHITE = "#000000", "#FFFFFF"

def text_path(txt, weight, size, tracking=0.0, x=0, y=0):
    f = TTFont(f"{FONTS}/manrope-latin-{weight}-normal.woff")
    gs, cmap, upm = f.getGlyphSet(), f.getBestCmap(), f["head"].unitsPerEm
    s = size / upm; cx = x; d = []
    for ch in txt:
        g = cmap[ord(ch)]; pen = SVGPathPen(gs)
        gs[g].draw(TransformPen(pen, (s, 0, 0, -s, cx, y)))
        d.append(pen.getCommands()); cx += gs[g].width * s + tracking * size
    return " ".join(d), cx - x - tracking * size

# ---------- SYMBOLS (viewBox 0 0 200 200) ----------
def sym_a(ink, orbit, spark, sphere=None):
    """Concept A: solid sphere, concentric orbit ring with a gap, spark in the gap."""
    sphere = sphere or ink
    R = 70; a0, a1 = math.radians(-62), math.radians(-18)   # gap in upper right
    p = lambda a: (100 + R*math.cos(a), 100 + R*math.sin(a))
    (x0, y0), (x1, y1) = p(a0), p(a1)
    sx, sy = p(math.radians(-40))
    return f'''<circle cx="100" cy="100" r="46" fill="{sphere}"/>
<path d="M{x1:.2f} {y1:.2f}A{R} {R} 0 1 1 {x0:.2f} {y0:.2f}" fill="none" stroke="{orbit}" stroke-width="6" stroke-linecap="round"/>
<circle cx="{sx:.2f}" cy="{sy:.2f}" r="11" fill="{spark}"/>'''

def sym_b(ink, spark):
    """Concept B / FINAL: S from two stacked circle arcs; terminal is a sphere."""
    r, c1, c2, w = 33, 67, 133, 23
    a = math.radians(-32)
    ex, ey = 100 + r*math.cos(a), c1 + r*math.sin(a)       # top terminal (hidden under sphere)
    bx, by = 100 - r*math.cos(a), c2 - r*math.sin(a)       # bottom terminal
    return f'''<path d="M{ex:.2f} {ey:.2f}A{r} {r} 0 1 0 100 100A{r} {r} 0 1 1 {bx:.2f} {by:.2f}" fill="none" stroke="{ink}" stroke-width="{w}" stroke-linecap="round"/>
<circle cx="{ex:.2f}" cy="{ey:.2f}" r="19" fill="{spark}"/>'''

def sym_icon(bg, ink, spark):
    """Instagram / app icon: filled disc + symbol."""
    return f'<circle cx="100" cy="100" r="100" fill="{bg}"/><g transform="translate(100 100) scale(.78) translate(-100 -100)">{sym_b(ink, spark)}</g>'

def svg(w, h, body, bg=None):
    r = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}" width="{w:g}" height="{h:g}">{r}{body}</svg>'

def wordmark(color, size, x, y, weight=700):
    d, w = text_path("StreamSphere", weight, size, -0.018, x, y)
    return f'<path d="{d}" fill="{color}"/>', w

def tagline(color, size, x, y, anchor_w=None, center=False):
    d, w = text_path("Art that feels like you.", 500, size, 0.02, 0, 0)
    if center: x = x - w/2
    d, w = text_path("Art that feels like you.", 500, size, 0.02, x, y)
    return f'<path d="{d}" fill="{color}"/>'

def lockups(ink, spark, wm=None, tag=None, symfn=None):
    wm = wm or ink; tag = tag or ink
    S = symfn or (lambda: sym_b(ink, spark))
    out = {}
    # primary (symbol left of stacked wordmark + tagline)
    w_, ww = wordmark(wm, 74, 0, 0)
    W = 200 + 36 + ww + 20
    out["primary"] = svg(W, 200, f'{S()}<g transform="translate(236 112)">{w_}</g><g transform="translate(240 150)">{tagline(tag, 17, 0, 0)}</g>')
    # horizontal (no tagline, tight)
    w2, ww2 = wordmark(wm, 64, 0, 0)
    out["horizontal"] = svg(150+24+ww2, 150, f'<g transform="scale(.75)">{S()}</g><g transform="translate(174 97)">{w2}</g>')
    # vertical
    w3, ww3 = wordmark(wm, 66, 0, 0)
    W3 = ww3 + 40
    out["vertical"] = svg(W3, 330, f'<g transform="translate({W3/2-90} 0) scale(.9)">{S()}</g><g transform="translate(20 260)">{w3}</g>{tagline(tag, 17, W3/2, 305, center=True)}')
    out["symbol"] = svg(200, 200, S())
    return out

variants = {
 "light":      dict(ink=CH, spark=GD, bg=CR),
 "dark":       dict(ink=CR, spark=GD, bg=CH),
 "black":      dict(ink=BLACK, spark=BLACK, bg=None),
 "white":      dict(ink=WHITE, spark=WHITE, bg=None),
 "color":      dict(ink=CH, spark=GD, bg=None),      # transparent, for light surfaces
 "color-reverse": dict(ink=CR, spark=GD, bg=None),   # transparent, for dark surfaces
}
os.makedirs(OUT, exist_ok=True)
for name, v in variants.items():
    for k, s in lockups(v["ink"], v["spark"]).items():
        if v["bg"]:
            vb = s.split('viewBox="0 0 ')[1].split('"')[0].split(); W, H = float(vb[0]), float(vb[1])
            pad = 40
            inner = s[s.index('>')+1:-6]
            s = svg(W+2*pad, H+2*pad, f'<g transform="translate({pad} {pad})">{inner}</g>', v["bg"])
        open(f"{OUT}/streamsphere-{k}-{name}.svg", "w").write(s)

# Instagram profile icons
open(f"{OUT}/streamsphere-instagram-icon-dark.svg","w").write(svg(200,200,sym_icon(CH,CR,GD)))
open(f"{OUT}/streamsphere-instagram-icon-cream.svg","w").write(svg(200,200,sym_icon(CR,CH,GD)))
open(f"{OUT}/streamsphere-instagram-icon-gold.svg","w").write(svg(200,200,sym_icon(GD,CH,CR)))
open(f"{OUT}/streamsphere-instagram-icon-black.svg","w").write(svg(200,200,sym_icon(BLACK,WHITE,WHITE)))

# Concept explorations
cdir = f"{OUT}/concepts"; os.makedirs(cdir, exist_ok=True)
def conc_a(ink, orb, spk, bg):
    w_, ww = wordmark(ink, 60, 0, 0, 700)
    return svg(150+24+ww+80, 230, f'<g transform="translate(40 40) scale(.75)">{sym_a(ink, orb, spk)}</g><g transform="translate(214 133)">{w_}</g>', bg)
def conc_b(ink, spk, bg):
    w_, ww = wordmark(ink, 60, 0, 0, 700)
    return svg(150+24+ww+80, 230, f'<g transform="translate(40 40) scale(.75)">{sym_b(ink, spk)}</g><g transform="translate(214 133)">{w_}</g>', bg)
def conc_c(ink, spk, bg):
    d, ww = text_path("StreamSphere", 800, 96, -0.03, 0, 0)
    W = ww + 120
    arc = f'<path d="M0 34Q{ww/2:.1f} 66 {ww:.1f} 34" fill="none" stroke="{spk}" stroke-width="4" stroke-linecap="round"/><circle cx="{ww:.1f}" cy="34" r="8" fill="{CO if spk==GD else spk}"/>'
    return svg(W, 230, f'<g transform="translate(60 115)"><path d="{d}" fill="{ink}"/>{arc}</g>', bg)
for nm, s in {"A-light":conc_a(CH,GD,CO,CR),"A-dark":conc_a(CR,GD,CO,CH),
              "B-light":conc_b(CH,GD,CR),"B-dark":conc_b(CR,GD,CH),
              "C-light":conc_c(CH,GD,CR),"C-dark":conc_c(CR,GD,CH)}.items():
    open(f"{cdir}/concept-{nm}.svg","w").write(s)
print("ok")
