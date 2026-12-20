"""
Generates assets/heads/<player_id>.svg -- an original cartoon headshot for every
player, in the same flat illustration style as the Head Coach portraits
(engine/generate_coaches.py), but built to make every player look different:
face shape, skin tone, a dozen hair styles and colours, facial hair, brows,
eyes, nose, mouth, ears, freckles and a few accessories. Each look is seeded
from the player's NAME, so it never changes between builds; only the shirt
follows the player's current club colours (grey for an unsigned player).

Run by auto_resolve.regenerate_all_pages(), so a draft or a trade recolours
the shirt on the next build.  Usage: python3 engine/generate_headshots.py
"""
import csv
import os
import random

from generate_coaches import team_colors, shade

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

SKIN = ["#fbe0cf", "#f6d2bb", "#efc3a4", "#e7b48f", "#dca27a", "#cf9066", "#bf7e55",
        "#a96c45", "#94593a", "#7c4a30", "#653b27", "#4e2e1f"]
HAIR = ["#141011", "#231914", "#3a2618", "#5a3a22", "#7a4e2c", "#9b6a3b", "#c28f55",
        "#dcb77a", "#a5432a", "#c8642f"]
EYES = ["#2b1d14", "#3d2a1c", "#4b3621", "#2f4a63", "#3e6b4a", "#5a6f7a"]
STYLES = ["buzz", "crop", "fade_top", "side_part", "quiff", "curly_top", "afro", "twists",
          "cornrows", "long_tied", "bun", "spiky", "mohawk", "bald", "wavy", "fringe"]
BEARDS = ["none", "none", "none", "stubble", "stubble", "full", "goatee", "moustache", "chin_strap"]


def fnv(s):
    h = 2166136261
    for ch in s.encode("utf-8"):
        h ^= ch
        h = (h * 16777619) & 0xFFFFFFFF
    return h


def headshot(name, team_id, number=None):
    r = random.Random(fnv(name) * 31 + 7)
    if team_id in (None, ""):
        main, accent = "#4a5563", "#c3c8cf"
    else:
        main, accent = team_colors(int(team_id))
    skin = r.choice(SKIN)
    skin_d, skin_l = shade(skin, .84), shade(skin, 1.06)
    dark = SKIN.index(skin) >= 7
    hair = r.choice(HAIR[:6] if dark or r.random() < .55 else HAIR)
    style = r.choice(STYLES)
    if dark and r.random() < .45:
        style = r.choice(["afro", "twists", "cornrows", "buzz", "fade_top", "curly_top", "bald"])
    beard = r.choice(BEARDS)
    fw = r.choice([42, 44, 46, 48, 50])          # half face width
    jaw = r.choice([2, 6, 10, 14])               # jaw taper (square .. pointed)
    chin = r.choice([134, 137, 140, 143])        # chin height
    top = r.choice([48, 50, 52])
    ey = r.choice([94, 96, 98])                  # eye line
    gap = r.choice([16, 18, 19, 21])             # half distance between eyes
    eye_shape = r.choice(["round", "almond", "narrow", "big"])
    eye_c = r.choice(EYES[:3] if dark else EYES)
    brow = r.choice(["thin", "thick", "arched", "straight", "angled"])
    nose = r.choice(["line", "button", "wide", "long", "hook"])
    mouth = r.choice(["smile", "grin", "flat", "smirk", "open"])
    ear = r.choice([7, 8, 9])
    freckles = (not dark) and r.random() < .15
    band = r.random() < .08
    stroke = shade(skin, .62)
    hcol = hair
    o = []
    a = o.append
    a('<svg xmlns="http://www.w3.org/2000/svg" viewBox="22 30 156 156" role="img" aria-label="Player headshot">')
    a('<defs><clipPath id="c"><circle cx="100" cy="108" r="78"/></clipPath>'
      f'<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{shade(main, 1.4)}"/>'
      f'<stop offset="1" stop-color="{shade(main, .85)}"/></linearGradient></defs>')
    a(f'<g clip-path="url(#c)"><rect width="200" height="200" fill="url(#g)"/>')
    a(f'<circle cx="{r.choice([30, 165])}" cy="{r.choice([30, 45])}" r="58" fill="{accent}" opacity=".16"/>')
    # hair that sits behind the head
    if style == "afro":
        a(f'<ellipse cx="100" cy="{top + 30}" rx="{fw + 24}" ry="{52}" fill="{hcol}"/>')
    elif style == "long_tied":
        a(f'<path d="M{100 + fw - 4} 70 q22 30 8 70 q-6 -30 -14 -46 Z" fill="{hcol}"/>')
    elif style == "bun":
        a(f'<circle cx="100" cy="{top - 10}" r="17" fill="{hcol}"/>')
    elif style == "twists":
        for i in range(-4, 5):
            a(f'<path d="M{100 + i * fw / 4.2} {top + 8} q{i * 2} 30 {i * 4 + 2} 48" stroke="{hcol}" stroke-width="9" stroke-linecap="round" fill="none"/>')
    # neck + shirt (club colours, V collar, optional number)
    a(f'<path d="M{100 - 17} 120 h34 v36 h-34 Z" fill="{skin_d}"/>')
    a(f'<path d="M14 200 Q20 158 66 146 L100 166 L134 146 Q180 158 186 200 Z" fill="{main}"/>')
    a(f'<path d="M66 146 L100 176 L134 146 L126 143 L100 166 L74 143 Z" fill="{accent}"/>')
    a(f'<path d="M30 200 Q34 170 60 158" stroke="{shade(main, .7)}" stroke-width="3" fill="none"/>'
      f'<path d="M170 200 Q166 170 140 158" stroke="{shade(main, .7)}" stroke-width="3" fill="none"/>')
    if number is not None:
        a(f'<text x="146" y="192" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="17" fill="{accent}" text-anchor="middle">{int(number)}</text>')
    # ears
    for s in (-1, 1):
        a(f'<ellipse cx="{100 + s * (fw - 1)}" cy="{ey + 8}" rx="{ear}" ry="{ear + 4}" fill="{skin_d}"/>')
        a(f'<path d="M{100 + s * (fw + 1)} {ey + 3} q{s * 3} 5 0 10" stroke="{shade(skin, .7)}" stroke-width="1.5" fill="none"/>')
    # head
    a(f'<path d="M{100 - fw} 90 Q{100 - fw} {top} 100 {top} Q{100 + fw} {top} {100 + fw} 90 '
      f'Q{100 + fw - jaw} {chin - 8} 100 {chin} Q{100 - fw + jaw} {chin - 8} {100 - fw} 90 Z" fill="{skin}"/>')
    a(f'<ellipse cx="{100 - fw * .55}" cy="{ey + 20}" rx="7" ry="4" fill="#e0806a" opacity=".16"/>'
      f'<ellipse cx="{100 + fw * .55}" cy="{ey + 20}" rx="7" ry="4" fill="#e0806a" opacity=".16"/>')
    # hair on top of the head
    L, R_, T = 100 - fw, 100 + fw, top
    if style == "buzz":
        a(f'<path d="M{L} 84 Q{L} {T - 3} 100 {T - 3} Q{R_} {T - 3} {R_} 84 Q{R_ - 4} 66 100 64 Q{L + 4} 66 {L} 84 Z" fill="{hcol}" opacity=".78"/>')
    elif style == "crop":
        a(f'<path d="M{L - 1} 86 Q{L - 2} {T - 6} 100 {T - 7} Q{R_ + 2} {T - 6} {R_ + 1} 86 Q{R_ - 6} 64 100 62 Q{L + 6} 64 {L - 1} 86 Z" fill="{hcol}"/>')
    elif style == "fade_top":
        a(f'<path d="M{L + 6} 70 Q{L + 4} {T - 14} 100 {T - 15} Q{R_ - 4} {T - 14} {R_ - 6} 70 Q100 60 {L + 6} 70 Z" fill="{hcol}"/>'
          f'<path d="M{L} 88 Q{L} 70 {L + 8} 66 L{L + 8} 82 Z M{R_} 88 Q{R_} 70 {R_ - 8} 66 L{R_ - 8} 82 Z" fill="{hcol}" opacity=".45"/>')
    elif style == "side_part":
        a(f'<path d="M{L - 2} 92 Q{L - 6} {T - 10} 108 {T - 10} Q{R_ + 6} {T - 4} {R_ + 2} 88 Q{R_ - 8} 62 84 66 Q{L + 4} 72 {L - 2} 92 Z" fill="{hcol}"/>'
          f'<path d="M84 {T - 6} Q80 60 84 66" stroke="{shade(hcol, 1.5)}" stroke-width="1.6" fill="none"/>')
    elif style == "quiff":
        a(f'<path d="M{L - 2} 88 Q{L - 4} {T - 6} 92 {T - 22} Q122 {T - 26} {R_ + 2} {T - 2} Q{R_ + 4} 70 {R_ + 1} 88 Q{R_ - 6} 64 100 64 Q{L + 6} 66 {L - 2} 88 Z" fill="{hcol}"/>')
    elif style == "curly_top":
        for i in range(-3, 4):
            a(f'<circle cx="{100 + i * fw / 3.3}" cy="{T - 2 + abs(i) * 3}" r="{11 + (i % 2)}" fill="{hcol}"/>')
        a(f'<path d="M{L} 86 Q{L} 66 {L + 10} 62 L{R_ - 10} 62 Q{R_} 66 {R_} 86 Q100 66 {L} 86 Z" fill="{hcol}"/>')
    elif style == "afro":
        a(f'<path d="M{L - 4} 88 Q{L - 2} 70 {L + 10} 66 Q100 58 {R_ - 10} 66 Q{R_ + 2} 70 {R_ + 4} 88 Q{R_ + 14} 50 100 {T - 26} Q{L - 14} 50 {L - 4} 88 Z" fill="{hcol}"/>')
    elif style == "twists":
        a(f'<path d="M{L - 2} 86 Q{L - 4} {T - 8} 100 {T - 10} Q{R_ + 4} {T - 8} {R_ + 2} 86 Q{R_ - 6} 62 100 62 Q{L + 6} 62 {L - 2} 86 Z" fill="{hcol}"/>')
    elif style == "cornrows":
        a(f'<path d="M{L} 84 Q{L} {T - 3} 100 {T - 3} Q{R_} {T - 3} {R_} 84 Q{R_ - 4} 64 100 62 Q{L + 4} 64 {L} 84 Z" fill="{hcol}"/>')
        for i in range(-3, 4):
            a(f'<path d="M{100 + i * 9} 63 Q{100 + i * 11} {T + 2} {100 + i * 6} {T - 2}" stroke="{shade(hcol, 1.9)}" stroke-width="1.3" fill="none" opacity=".7"/>')
    elif style in ("long_tied", "bun", "wavy"):
        a(f'<path d="M{L - 2} 92 Q{L - 6} {T - 8} 100 {T - 9} Q{R_ + 6} {T - 8} {R_ + 2} 92 Q{R_ - 4} 66 112 62 Q100 70 88 62 Q{L + 4} 66 {L - 2} 92 Z" fill="{hcol}"/>')
        if style == "wavy":
            a(f'<path d="M{L - 3} 90 q-4 14 2 26 M{R_ + 3} 90 q4 14 -2 26" stroke="{hcol}" stroke-width="7" stroke-linecap="round" fill="none"/>')
    elif style == "spiky":
        pts = " ".join(f"{100 + i * fw / 3.5},{T - 16 - (i % 2) * 6}" for i in range(-3, 4))
        a(f'<path d="M{L - 1} 86 Q{L - 2} {T} {100 - fw * .9} {T - 6} L{pts.replace(" ", " L")} L{100 + fw * .9} {T - 6} Q{R_ + 2} {T} {R_ + 1} 86 Q{R_ - 6} 64 100 64 Q{L + 6} 64 {L - 1} 86 Z" fill="{hcol}"/>')
    elif style == "mohawk":
        a(f'<path d="M88 66 Q86 {T - 20} 100 {T - 24} Q114 {T - 20} 112 66 Q100 62 88 66 Z" fill="{hcol}"/>'
          f'<path d="M{L} 86 Q{L} 66 {L + 10} 62 L88 64 L88 80 Z M{R_} 86 Q{R_} 66 {R_ - 10} 62 L112 64 L112 80 Z" fill="{hcol}" opacity=".35"/>')
    elif style == "fringe":
        a(f'<path d="M{L - 2} 90 Q{L - 4} {T - 8} 100 {T - 8} Q{R_ + 4} {T - 8} {R_ + 2} 90 Q{R_ - 4} 76 {R_ - 14} 76 L{L + 14} 78 Q{L + 4} 76 {L - 2} 90 Z" fill="{hcol}"/>')
    elif style == "bald":
        a(f'<ellipse cx="{100 - fw * .35}" cy="{T + 12}" rx="12" ry="6" fill="#fff" opacity=".18"/>')
    if band:
        a(f'<path d="M{L} 78 Q100 64 {R_} 78 L{R_} 86 Q100 72 {L} 86 Z" fill="{accent}"/>')
    # brows
    bc = shade(hcol, .85) if style != "bald" else shade(skin, .5)
    bw = {"thin": 2.4, "thick": 5, "arched": 3.4, "straight": 3.8, "angled": 4}[brow]
    for s in (-1, 1):
        ex = 100 + s * gap
        y0 = ey - 12
        if brow == "arched":
            a(f'<path d="M{ex - 9} {y0 + 2} Q{ex} {y0 - 5} {ex + 9} {y0 + 2}" stroke="{bc}" stroke-width="{bw}" stroke-linecap="round" fill="none"/>')
        elif brow == "angled":
            a(f'<path d="M{ex - s * 9} {y0 - 2} L{ex + s * 9} {y0 + 3}" stroke="{bc}" stroke-width="{bw}" stroke-linecap="round"/>')
        else:
            a(f'<path d="M{ex - 9} {y0} L{ex + 9} {y0}" stroke="{bc}" stroke-width="{bw}" stroke-linecap="round"/>')
    # eyes
    for s in (-1, 1):
        ex = 100 + s * gap
        if eye_shape == "narrow":
            a(f'<path d="M{ex - 6} {ey} Q{ex} {ey - 4} {ex + 6} {ey} Q{ex} {ey + 2.5} {ex - 6} {ey} Z" fill="#fff"/>'
              f'<circle cx="{ex}" cy="{ey - .4}" r="2.4" fill="{eye_c}"/>')
        else:
            rx, ry = {"round": (5, 4.6), "almond": (6.2, 3.8), "big": (6.4, 5.4)}[eye_shape]
            a(f'<ellipse cx="{ex}" cy="{ey}" rx="{rx}" ry="{ry}" fill="#fff"/>'
              f'<circle cx="{ex}" cy="{ey}" r="{ry * .78:.1f}" fill="{eye_c}"/><circle cx="{ex}" cy="{ey}" r="{ry * .38:.1f}" fill="#111"/>'
              f'<circle cx="{ex + 1.3}" cy="{ey - 1.3}" r="1.1" fill="#fff"/>')
    # nose
    ny = ey + 20
    if nose == "line":
        a(f'<path d="M100 {ey + 2} Q95 {ny - 2} 99 {ny} Q103 {ny + 1} 106 {ny - 2}" stroke="{stroke}" stroke-width="2.2" stroke-linecap="round" fill="none"/>')
    elif nose == "button":
        a(f'<ellipse cx="100" cy="{ny - 2}" rx="5" ry="4" fill="{skin_d}"/>')
    elif nose == "wide":
        a(f'<path d="M92 {ny - 1} Q94 {ny + 4} 100 {ny + 3} Q106 {ny + 4} 108 {ny - 1}" stroke="{stroke}" stroke-width="2.2" stroke-linecap="round" fill="none"/>'
          f'<path d="M100 {ey + 4} L98 {ny - 4}" stroke="{skin_d}" stroke-width="3" stroke-linecap="round"/>')
    elif nose == "long":
        a(f'<path d="M100 {ey} L96 {ny + 1} Q100 {ny + 4} 105 {ny}" stroke="{stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>')
    else:
        a(f'<path d="M99 {ey} Q107 {ny - 6} 104 {ny} Q100 {ny + 2} 96 {ny - 1}" stroke="{stroke}" stroke-width="2.2" stroke-linecap="round" fill="none"/>')
    if freckles:
        for dx, dy in ((-24, 12), (-19, 16), (-28, 17), (24, 12), (19, 16), (28, 17)):
            a(f'<circle cx="{100 + dx}" cy="{ey + dy}" r="1.1" fill="{shade(skin, .72)}"/>')
    # facial hair
    fy = chin
    if beard == "stubble":
        a(f'<path d="M{L + 4} 102 Q{L + 6} {fy - 6} 100 {fy} Q{R_ - 6} {fy - 6} {R_ - 4} 102 Q{R_ - 10} {fy - 14} 100 {fy - 12} Q{L + 10} {fy - 14} {L + 4} 102 Z" fill="{hcol}" opacity=".28"/>')
    elif beard == "full":
        a(f'<path d="M{L + 2} 98 Q{L + 4} {fy + 2} 100 {fy + 6} Q{R_ - 4} {fy + 2} {R_ - 2} 98 Q{R_ - 10} {fy - 14} 100 {fy - 14} Q{L + 10} {fy - 14} {L + 2} 98 Z" fill="{hcol}"/>'
          f'<path d="M88 {ny + 6} Q100 {ny + 2} 112 {ny + 6} L110 {ny + 10} Q100 {ny + 7} 90 {ny + 10} Z" fill="{hcol}"/>')
    elif beard == "goatee":
        a(f'<path d="M90 {fy - 12} Q100 {fy - 15} 110 {fy - 12} Q108 {fy + 3} 100 {fy + 4} Q92 {fy + 3} 90 {fy - 12} Z" fill="{hcol}"/>'
          f'<path d="M89 {ny + 6} Q100 {ny + 2} 111 {ny + 6} L110 {ny + 9} Q100 {ny + 6} 90 {ny + 9} Z" fill="{hcol}"/>')
    elif beard == "moustache":
        a(f'<path d="M87 {ny + 7} Q100 {ny + 1} 113 {ny + 7} L111 {ny + 11} Q100 {ny + 7} 89 {ny + 11} Z" fill="{hcol}"/>')
    elif beard == "chin_strap":
        a(f'<path d="M{L + 2} 96 Q{L + 6} {fy} 100 {fy + 3} Q{R_ - 6} {fy} {R_ - 2} 96 L{R_ - 6} 98 Q{R_ - 10} {fy - 6} 100 {fy - 4} Q{L + 10} {fy - 6} {L + 6} 98 Z" fill="{hcol}"/>')
    # mouth
    my = ny + 16
    lip = "#7a3b2e" if not dark else "#4a241b"
    if mouth == "smile":
        a(f'<path d="M89 {my} Q100 {my + 8} 111 {my}" stroke="{lip}" stroke-width="3" stroke-linecap="round" fill="none"/>')
    elif mouth == "grin":
        a(f'<path d="M88 {my - 1} Q100 {my + 12} 112 {my - 1} Z" fill="#fff" stroke="{lip}" stroke-width="2.4" stroke-linejoin="round"/>')
    elif mouth == "flat":
        a(f'<path d="M91 {my + 2} H109" stroke="{lip}" stroke-width="3" stroke-linecap="round"/>')
    elif mouth == "smirk":
        a(f'<path d="M90 {my + 2} Q101 {my + 5} 111 {my - 2}" stroke="{lip}" stroke-width="3" stroke-linecap="round" fill="none"/>')
    else:
        a(f'<ellipse cx="100" cy="{my + 2}" rx="6" ry="4.4" fill="{lip}"/>')
    a('</g></svg>')
    return "".join(o)


def main():
    out = os.path.join(BASE, "assets", "heads")
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(BASE, "data", "players.csv")) as f:
        players = list(csv.DictReader(f))
    keep = set()
    for p in players:
        fn = f'{p["player_id"]}.svg'
        keep.add(fn)
        svg = headshot(p["name"], p.get("team_id"))
        path = os.path.join(out, fn)
        if not os.path.exists(path) or open(path).read() != svg:
            with open(path, "w") as f:
                f.write(svg)
    for fn in os.listdir(out):   # old photo headshots and players no longer in the pool
        if fn not in keep:
            os.remove(os.path.join(out, fn))
    print(f"headshots OK ({len(keep)} players) in assets/heads/")


if __name__ == "__main__":
    main()
