"""Builds the ORMA drawings for the website from Micha's Study 30H (Rev 11), page ORMA-04.

The four letter paths are taken unchanged from the study (Master 31 wordmark, placed on the rim).
Everything else is redrawn from the study's numbers: rim OD 633 mm, depth 45 mm, 20 spokes every 18 deg
(phase 9 deg), letter centreline radius 297.5 mm, letter height 30 mm, span +/-25.2 deg, valve at 180 deg.

Outputs (assets/img/web/):
  orma-construction.svg  numbered construction drawing (white ground)
  orma-rim-arc.svg       the top of the rim with the wordmark, dark rim, for a full-width band
Run: python3 tools/orma_drawings.py
"""
import math, re, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "tools/orma-letters.json"
OUT = ROOT / "assets/img/web"

# Page placement of the wheel in the study page (pt): centre and pt per mm
CX, CY, K = 375.448603, 452.059537, 0.93758
R_OUT, R_IN, R_HUB = 316.5, 271.5, 17
SPAN = 25.2

import json
letters = [(l["d"], l["transform"]) for l in json.loads(SRC.read_text())["letters"]]
assert len(letters) == 4, len(letters)
to_mm = f"matrix({1/K:.6f},0,0,{1/K:.6f},{-CX/K:.4f},{-CY/K:.4f})"

def letter_group(fill):
    return f'<g transform="{to_mm}" fill="{fill}">' + "".join(f'<path transform="{tr}" d="{d}"/>' for d, tr in letters) + "</g>"

def pt(r, deg):  # angle clockwise from top
    a = math.radians(deg)
    return r * math.sin(a), -r * math.cos(a)

def spokes(stroke, width):
    out = []
    for k in range(20):
        ang = 9 + 18 * k
        x0, y0 = pt(R_HUB, ang); x1, y1 = pt(R_IN, ang)
        out.append(f'<line x1="{x0:.2f}" y1="{y0:.2f}" x2="{x1:.2f}" y2="{y1:.2f}"/>')
    return f'<g stroke="{stroke}" stroke-width="{width}">' + "".join(out) + "</g>"

def arc(r, a0, a1):
    x0, y0 = pt(r, a0); x1, y1 = pt(r, a1)
    large = 1 if abs(a1 - a0) > 180 else 0
    return f"M {x0:.2f} {y0:.2f} A {r} {r} 0 {large} 1 {x1:.2f} {y1:.2f}"

def annulus(ro, ri):
    return (f"M {-ro} 0 A {ro} {ro} 0 1 1 {ro} 0 A {ro} {ro} 0 1 1 {-ro} 0 Z "
            f"M {-ri} 0 A {ri} {ri} 0 1 0 {ri} 0 A {ri} {ri} 0 1 0 {-ri} 0 Z")

def tick(r0, r1, deg):
    x0, y0 = pt(r0, deg); x1, y1 = pt(r1, deg)
    return f'<line x1="{x0:.2f}" y1="{y0:.2f}" x2="{x1:.2f}" y2="{y1:.2f}"/>'

def callout(n, x, y):
    return (f'<circle cx="{x:.1f}" cy="{y:.1f}" r="12" fill="#fff" stroke="#151515" stroke-width="1.1"/>'
            f'<text x="{x:.1f}" y="{y + 4.2:.1f}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="12" text-anchor="middle" fill="#151515">{n}</text>')

INK, LINE, CON = "#151515", "#b3b1b1", "#9a9a9a"

# ---------- 1. Construction drawing ----------
c = []
c.append(f'<path d="{annulus(R_OUT, R_IN)}" fill="#efefef" fill-rule="evenodd" stroke="{INK}" stroke-width="1.4"/>')
c.append(spokes(LINE, 1.1))
c.append(f'<circle r="{R_HUB}" fill="#fff" stroke="{INK}" stroke-width="1.4"/>')
c.append(f'<rect x="-3" y="{R_IN - 24}" width="6" height="24" fill="{INK}"/>')            # valve
c.append(letter_group(INK))
# construction lines: valve axis and wordmark limits
c.append(f'<g stroke="{CON}" stroke-width="0.9" stroke-dasharray="6 4" fill="none">'
         f'<line x1="0" y1="-352" x2="0" y2="352"/>' + tick(0, 352, -SPAN) + tick(0, 352, SPAN) + "</g>")
# 1 wordmark span: arc dimension outside the rim
c.append(f'<g stroke="{INK}" stroke-width="1.1" fill="none"><path d="{arc(338, -SPAN, SPAN)}"/>'
         + tick(332, 344, -SPAN) + tick(332, 344, SPAN) + "</g>")
# 2 letter height: radial dimension in the gap between R and M
c.append(f'<g stroke="{INK}" stroke-width="1.1"><line x1="0" y1="-312.5" x2="0" y2="-282.5"/>'
         f'<line x1="-6" y1="-312.5" x2="6" y2="-312.5"/><line x1="-6" y1="-282.5" x2="6" y2="-282.5"/></g>')
# 3 spoke pitch: arc between two spokes
c.append(f'<g stroke="{INK}" stroke-width="1.1" fill="none"><path d="{arc(175, 99, 117)}"/></g>')
# 5 rim depth: radial dimension at 3 o'clock
c.append(f'<g stroke="{INK}" stroke-width="1.1"><line x1="{R_IN}" y1="0" x2="{R_OUT}" y2="0"/>'
         f'<line x1="{R_IN}" y1="-6" x2="{R_IN}" y2="6"/><line x1="{R_OUT}" y1="-6" x2="{R_OUT}" y2="6"/></g>')
c.append(callout(1, 0, -366))
c.append(callout(2, 0, -252))
x3, y3 = pt(200, 108); c.append(callout(3, x3, y3))
c.append(callout(4, 0, 222))
c.append(callout(5, 294, 24))
svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-392 -392 784 784" role="img">'
       f'<title>ORMA wheel, construction of the wordmark</title>' + "".join(c) + "</svg>")
(OUT / "orma-construction.svg").write_text(svg)

# ---------- 2. Rim arc band ----------
b = []
b.append(f'<rect x="-340" y="-330" width="680" height="132" fill="#fff"/>')
b.append(spokes("#555555", 1.6))
b.append(f'<path d="{annulus(R_OUT, R_IN)}" fill="#202122" fill-rule="evenodd"/>')
b.append(letter_group("#c4c6c8"))
svg2 = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-340 -330 680 132" preserveAspectRatio="xMidYMin slice" role="img">'
        f'<title>ORMA wordmark on the rim</title>' + "".join(b) + "</svg>")
(OUT / "orma-rim-arc.svg").write_text(svg2)
print("written", OUT / "orma-construction.svg", OUT / "orma-rim-arc.svg")
