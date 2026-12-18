"""Builds the brand board as a Design-canvas artboard (Main.dc.html). Usage: python3 build_board.py <svg-dir> <out.html>"""
import sys, re
SV, OUT = sys.argv[1], sys.argv[2]
def svg(name, style, label):
    s = open(f"{SV}/{name}.svg").read()
    s = re.sub(r' width="[\d.]+" height="[\d.]+"', f' role="img" aria-label="{label}" style="display:block;{style}"', s, 1)
    return s
CH, CR, GD, BL, CO = "#17191E", "#F5F1E8", "#D9B978", "#7896D4", "#E78B83"
MUT = "#5A5E67"
lab = f'font:600 12px/1 Manrope,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:{MUT}'
h2 = f'margin:0;font:700 34px/1.1 Manrope,sans-serif;letter-spacing:-.02em;color:{CH}'
p = f'margin:0;font:500 16px/1.55 Manrope,sans-serif;color:#3A3D45'
def card(bg, inner, h=260, extra=""):
    return f'<div style="background:{bg};border-radius:20px;height:{h}px;display:flex;align-items:center;justify-content:center;{extra}">{inner}</div>'
def concept(letter, title, sub, name_l, name_d, text, rec=False):
    badge = f'<span style="font:700 11px/1 Manrope,sans-serif;letter-spacing:.12em;text-transform:uppercase;background:{CH};color:{CR};padding:7px 10px;border-radius:99px">Recommended</span>' if rec else ''
    return f'''<div style="display:flex;flex-direction:column;gap:16px">
<div style="display:flex;align-items:center;justify-content:space-between;min-height:26px"><span style="{lab}">Concept {letter}</span>{badge}</div>
<h3 style="margin:0;font:700 24px/1.15 Manrope,sans-serif;letter-spacing:-.01em;color:{CH}">{title}</h3>
{card(CR, svg(name_l,"width:340px","Concept "+letter+" logo on light"),200,"border:1px solid #E3DCCB")}
{card(CH, svg(name_d,"width:340px","Concept "+letter+" logo on dark"),200)}
<p style="{p}">{text}</p></div>'''
def sw(name, hexv, role, fg):
    return f'<div style="flex:1;min-width:0"><div style="background:{hexv};height:150px;border-radius:16px;border:1px solid rgba(23,25,30,.12);display:flex;align-items:flex-end;padding:16px;box-sizing:border-box"><span style="font:700 15px/1 Manrope,sans-serif;color:{fg}">{hexv}</span></div><div style="font:700 16px/1.3 Manrope,sans-serif;color:{CH};margin-top:12px">{name}</div><div style="font:500 13px/1.4 Manrope,sans-serif;color:{MUT}">{role}</div></div>'
def v(bg, name, w, label, cap, h=170, border=False):
    b = "border:1px solid #E3DCCB;" if border else ""
    return f'<div style="display:flex;flex-direction:column;gap:10px">{card(bg, svg(name, f"width:{w}px", label), h, b)}<span style="font:600 13px/1 Manrope,sans-serif;color:{MUT}">{cap}</span></div>'
SEC = "padding:72px 80px;box-sizing:border-box;"
html = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>StreamSphere Brand Identity Board</title>
<script src="./support.js"></script></head>
<body><x-dc>
<helmet><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700;800&amp;display=swap" rel="stylesheet">
<style>body{{margin:0}}</style></helmet>
<div style="width:1600px;background:{CR};font-family:Manrope,sans-serif;color:{CH}">

<div style="{SEC}padding-bottom:56px;display:flex;justify-content:space-between;align-items:flex-end;gap:40px">
<div style="display:flex;flex-direction:column;gap:20px"><span style="{lab}">Brand identity board · Logo exploration &amp; final system</span>
<h1 style="margin:0;font:800 84px/1 Manrope,sans-serif;letter-spacing:-.035em">StreamSphere</h1>
<p style="margin:0;font:500 26px/1.3 Manrope,sans-serif;color:#3A3D45">Art that feels like you.</p></div>
<p style="{p};max-width:430px">Three directions explored, one refined. The recommendation is Concept B: an S built from two circle arcs that ends in a gold sphere.</p></div>

<div style="{SEC}padding-top:24px;background:#fff;border-top:1px solid #E3DCCB">
<div style="display:flex;flex-direction:column;gap:8px;margin-bottom:36px"><span style="{lab}">01 · Three concepts</span><h2 style="{h2}">Three genuinely different directions</h2></div>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:40px">
{concept("A","The Creative Sphere","Symbol-led","concepts/concept-A-light","concepts/concept-A-dark","A solid sphere is the world of ideas. A thin gold orbit circles it with a deliberate gap, and a coral spark sits in that gap: the moment an idea arrives. Calm and geometric, but the least ownable of the three, because a dot inside a ring is a common structure.")}
{concept("B","The Abstract Signature","Letterform-led","concepts/concept-B-light","concepts/concept-B-dark","The S is drawn from two stacked circles, one arc each, so a continuous stream passes through two spheres. Its top end becomes a solid gold sphere: Stream plus Sphere in one stroke. Reads at 32 px, and the monogram is ownable.",True)}
{concept("C","The Minimal Wordmark","Type-led","concepts/concept-C-light","concepts/concept-C-dark","Manrope ExtraBold with tight tracking, and one hairline gold orbit that sweeps under the name and ends in a coral spark. Most editorial of the three, but with no standalone symbol it cannot become a small profile icon.")}
</div></div>

<div style="{SEC}display:flex;flex-direction:column;gap:36px">
<div style="display:flex;flex-direction:column;gap:8px"><span style="{lab}">02 · Selected direction</span><h2 style="{h2}">Concept B, refined</h2>
<p style="{p};max-width:760px">Both arcs share one radius and the S joins at the exact midpoint, so the curves stay continuous. A round cap on the lower end echoes the sphere on the upper end. The gold sphere is the only accent, which keeps the mark simple and lets it work in one colour.</p></div>
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px">
{card(CR, svg("streamsphere-primary-color","width:640px","StreamSphere primary logo"),340,"border:1px solid #E3DCCB")}
{card(CH, svg("streamsphere-primary-color-reverse","width:640px","StreamSphere primary logo, reversed"),340)}</div>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px">
{v("#fff","streamsphere-horizontal-color",360,"Horizontal logo","Horizontal",170,True)}
{v("#fff","streamsphere-vertical-color",250,"Vertical logo","Vertical",270,True)}
{v(CR,"streamsphere-symbol-color",120,"Standalone symbol","Standalone symbol",270,True)}</div>
<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:24px">
{v("#fff","streamsphere-horizontal-black",250,"Black monochrome logo","Black monochrome",130,True)}
{v("#000","streamsphere-horizontal-white",250,"White monochrome logo","White monochrome",130)}
{v(CR,"streamsphere-horizontal-color",250,"Light background logo","Light background",130,True)}
{v(CH,"streamsphere-horizontal-color-reverse",250,"Dark background logo","Dark background",130)}</div></div>

<div style="{SEC}background:#fff;border-top:1px solid #E3DCCB;display:flex;flex-direction:column;gap:36px">
<div style="display:flex;flex-direction:column;gap:8px"><span style="{lab}">03 · Social &amp; packaging</span><h2 style="{h2}">Recognisable as a 32 px circle</h2></div>
<div style="display:grid;grid-template-columns:1.1fr 1fr 1fr;gap:24px">
<div style="background:{CR};border-radius:20px;padding:32px;height:380px;box-sizing:border-box;display:flex;flex-direction:column;gap:24px;border:1px solid #E3DCCB">
<span style="{lab}">Instagram profile</span>
<div style="display:flex;align-items:center;gap:24px"><div style="width:120px;height:120px;border-radius:50%;overflow:hidden;flex:none">{svg("streamsphere-instagram-icon-dark","width:120px","Instagram profile icon")}</div>
<div style="display:flex;flex-direction:column;gap:6px"><span style="font:700 22px/1.1 Manrope,sans-serif">StreamSphere</span><span style="font:500 15px/1.4 Manrope,sans-serif;color:#3A3D45">Art that feels like you.<br>Posters · Stickers · Custom art</span></div></div>
<div style="display:flex;align-items:flex-end;gap:20px;margin-top:auto"><div style="width:64px;height:64px;border-radius:50%;overflow:hidden">{svg("streamsphere-instagram-icon-dark","width:64px","Icon at 64 px")}</div><div style="width:40px;height:40px;border-radius:50%;overflow:hidden">{svg("streamsphere-instagram-icon-dark","width:40px","Icon at 40 px")}</div><div style="width:32px;height:32px;border-radius:50%;overflow:hidden">{svg("streamsphere-instagram-icon-dark","width:32px","Icon at 32 px")}</div><div style="width:64px;height:64px;border-radius:50%;overflow:hidden">{svg("streamsphere-instagram-icon-gold","width:64px","Gold icon")}</div><div style="width:64px;height:64px;border-radius:50%;overflow:hidden;border:1px solid #E3DCCB;box-sizing:border-box">{svg("streamsphere-instagram-icon-cream","width:64px","Cream icon")}</div></div></div>
<div style="background:{CH};border-radius:20px;height:380px;position:relative;overflow:hidden">
<div style="position:absolute;inset:0;background:{BL};opacity:.0"></div>
<div style="position:absolute;left:32px;top:32px;{lab};color:#B9BCC4">Post watermark</div>
<div style="position:absolute;left:48px;top:76px;right:48px;bottom:48px;border-radius:12px;background:{CO}"></div>
<div style="position:absolute;left:48px;top:76px;right:48px;bottom:48px;border-radius:12px;background:{GD};clip-path:circle(120px at 20% 90%)"></div>
<div style="position:absolute;right:64px;bottom:64px">{svg("streamsphere-horizontal-white","width:170px","Watermark")}</div></div>
<div style="background:#2B2E35;border-radius:20px;height:380px;position:relative;overflow:hidden">
<div style="position:absolute;left:32px;top:32px;{lab};color:#B9BCC4">Packaging sticker</div>
<div style="position:absolute;left:50%;top:56%;width:230px;height:230px;margin:-115px 0 0 -115px;border-radius:50%;background:#fff;transform:rotate(-8deg);display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 1px rgba(0,0,0,.08)">
<div style="width:206px;height:206px;border-radius:50%;background:{CH};display:flex;align-items:center;justify-content:center;flex-direction:column;gap:6px">{svg("streamsphere-symbol-color-reverse","width:92px","Sticker symbol")}<span style="font:700 17px/1 Manrope,sans-serif;color:{CR};letter-spacing:-.01em">StreamSphere</span></div></div></div>
</div></div>

<div style="{SEC}display:flex;flex-direction:column;gap:40px">
<div style="display:flex;flex-direction:column;gap:8px"><span style="{lab}">04 · Colour</span><h2 style="{h2}">Charcoal, cream and gold lead</h2></div>
<div style="display:flex;gap:24px">{sw("Charcoal",CH,"Primary · text, dark grounds",CR)}{sw("Warm Cream",CR,"Primary · light grounds",CH)}{sw("Soft Gold",GD,"Primary · the sphere, never small text",CH)}{sw("Muted Blue",BL,"Secondary accent",CH)}{sw("Soft Coral",CO,"Secondary accent",CH)}</div>
<p style="{p};max-width:900px">Logo colours: charcoal or cream plus gold. Blue and coral are for campaigns and graphics, not the logo. Charcoal on cream is 15.6:1 contrast. Gold is a shape colour only, since gold text on cream fails contrast.</p></div>

<div style="{SEC}background:{CH};color:{CR};display:grid;grid-template-columns:1.2fr 1fr;gap:64px;align-items:start">
<div style="display:flex;flex-direction:column;gap:20px"><span style="{lab};color:#B9BCC4">05 · Typography</span>
<div style="font:800 120px/1 Manrope,sans-serif;letter-spacing:-.04em">Aa</div>
<div style="font:700 44px/1.1 Manrope,sans-serif;letter-spacing:-.025em">StreamSphere</div>
<div style="font:500 24px/1.3 Manrope,sans-serif;color:#D8D4C8">Art that feels like you.</div></div>
<div style="display:flex;flex-direction:column;gap:18px;font:500 16px/1.55 Manrope,sans-serif;color:#D8D4C8">
<div><b style="color:{CR}">Typeface:</b> Manrope (SIL Open Font License, free for commercial use).</div>
<div><b style="color:{CR}">Wordmark:</b> Bold 700, tracking −1.8%, exact case "StreamSphere". Outlined in the SVG files, so no font install is needed.</div>
<div><b style="color:{CR}">Tagline:</b> Medium 500, +2% tracking, sentence case.</div>
<div><b style="color:{CR}">Headlines:</b> ExtraBold 800, tracking −3%. <b style="color:{CR}">Body:</b> Medium 500, line height 1.55.</div>
<div><b style="color:{CR}">Clear space:</b> keep one sphere diameter free on every side. <b style="color:{CR}">Minimum size:</b> symbol 16 px, horizontal logo 96 px wide.</div></div></div>
</div></x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":1600,"height":4200}}}}'>
class Component extends DCLogic {{ renderVals() {{ return {{}}; }} }}
</script></body></html>'''
open(OUT, "w").write(html); print(len(html))
