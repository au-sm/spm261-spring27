"""
Generates data/coaches.json and assets/coaches/coach_<team_id>.svg --
one fictional head coach per team: name, background, coaching
philosophy, personality and speaking voice (used by the Gemini head
coach in backend.gs), plus an original illustrated portrait in the
team's colors. Seeded from league_config.json season_seed, so a re-run
gives the same coaches. Names are built from generic first/last name
pools; no coach is modeled on a real person.

Usage: python3 engine/generate_coaches.py
"""
import colorsys
import json
import os
import random

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

FIRST = ["Marco", "Daniel", "Tomas", "Samuel", "Luca", "Rafael", "Andre", "Viktor", "Elias", "Mateo",
         "Jonas", "Felix", "Hugo", "Oscar", "Nico", "Adrian", "Kofi", "Idris", "Tariq", "Sami",
         "Erik", "Pavel", "Diego", "Rui", "Owen", "Callum", "Declan", "Ivo", "Leon", "Bruno",
         "Maria", "Elena", "Sofia", "Ines", "Hanna", "Clara", "Amara", "Nadia", "Grace", "Lena"]
LAST = ["Brandt", "Okafor", "Varela", "Lindqvist", "Moreau", "Castell", "Hadley", "Novak", "Sorensen",
        "Albers", "Quintero", "Mensah", "Doyle", "Ferraz", "Kowal", "Strand", "Abara", "Delgado",
        "Hartmann", "Ricci", "Teixeira", "Whitlock", "Barros", "Lund", "Okoye", "Marsh", "Vidal",
        "Esposito", "Kaya", "Rourke", "Haas", "Molina", "Achebe", "Pruitt", "Nygaard", "Szabo"]
NATIONS = ["Portugal", "Germany", "Spain", "Nigeria", "Sweden", "Argentina", "Ireland", "Brazil",
           "Netherlands", "Ghana", "Italy", "USA", "Denmark", "Croatia", "Scotland", "Mexico",
           "France", "Norway", "Uruguay", "Senegal"]

PHILOSOPHIES = [
    {"key": "press", "label": "High-press attacker", "formation": "4-3-3", "strategy": "Attacking",
     "belief": "wins the ball high up the pitch and attacks fast; hates sitting back"},
    {"key": "pragmatic", "label": "Pragmatic organizer", "formation": "4-4-2", "strategy": "Balanced",
     "belief": "keeps the shape tight, takes no silly risks and grinds out results"},
    {"key": "fortress", "label": "Defense-first", "formation": "5-3-2", "strategy": "Defensive",
     "belief": "builds from a clean sheet; a point away from home is never a bad result"},
    {"key": "control", "label": "Midfield controller", "formation": "3-5-2", "strategy": "Balanced",
     "belief": "wants to own the middle of the park and starve the other team of the ball"},
    {"key": "counter", "label": "Counter-attack specialist", "formation": "4-5-1", "strategy": "Defensive",
     "belief": "lets the opponent come on, then hits them on the break with pace"},
    {"key": "youth", "label": "Player developer", "formation": "4-3-3", "strategy": "Balanced",
     "belief": "trusts players, gives them minutes and judges them on effort as much as results"},
]

PERSONALITIES = [
    {"key": "fiery", "label": "Fiery",
     "voice": "passionate and blunt; short punchy sentences; gets heated after losses; uses football slang like 'the lads', 'the gaffer', 'the dressing room'; demands standards"},
    {"key": "calm", "label": "Calm analyst",
     "voice": "measured and thoughtful; talks in patterns and details; rarely raises their voice; dry sense of humor"},
    {"key": "warm", "label": "Players' coach",
     "voice": "warm and protective of the players; talks about confidence, belief and the group; encouraging but honest"},
    {"key": "demanding", "label": "Demanding",
     "voice": "high standards, no excuses; direct and businesslike; expects the owner to back the football department"},
    {"key": "showman", "label": "Showman",
     "voice": "confident, a bit theatrical, loves a big quote; talks about the fans, the atmosphere and big moments"},
]

SKIN = ["#f6d7c3", "#eac0a0", "#d9a27e", "#c68863", "#a8704c", "#8a5a3c", "#6b4430", "#4f3224"]
HAIR = ["#1c1612", "#3a2a1e", "#5b3e26", "#8a5a33", "#b8894f", "#d8c08a", "#7d7d7d", "#bdbdbd", "#e6e6e6"]


def team_colors(tid):
    # same formula as AUL.teamColors in assets/app.js
    h = (tid * 137.508 + 210) % 360
    def hsl(hh, s, l):
        r, g, b = colorsys.hls_to_rgb(hh / 360, l, s)
        return "#%02x%02x%02x" % (round(r * 255), round(g * 255), round(b * 255))
    return hsl(h, .62, .34), hsl((h + 150) % 360, .85, .58)


def shade(hex_color, f):
    r, g, b = (int(hex_color[i:i + 2], 16) for i in (1, 3, 5))
    return "#%02x%02x%02x" % tuple(max(0, min(255, round(c * f))) for c in (r, g, b))


def portrait(rng, tid, female, age):
    """Original flat-illustration head-and-shoulders portrait, 200x200."""
    main, accent = team_colors(tid)
    skin = rng.choice(SKIN)
    skin_d = shade(skin, .86)
    grey = age >= 54 and rng.random() < .7
    hair = rng.choice(HAIR[6:] if grey else HAIR[:6])
    face_w = rng.choice([46, 48, 50, 52])
    jaw = rng.choice([0, 4, 8])
    eye_y = 98
    bald = (not female) and rng.random() < .22
    beard = (not female) and rng.random() < .4
    glasses = rng.random() < .3
    brow_tilt = rng.choice([-3, 0, 2])
    smile = rng.choice(["smile", "flat", "smirk"])
    p = []
    p.append(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" role="img" aria-label="Head coach portrait">')
    p.append(f'<defs><linearGradient id="bg{tid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{shade(main, 1.35)}"/>'
             f'<stop offset="1" stop-color="{shade(main, .8)}"/></linearGradient>'
             f'<clipPath id="cl{tid}"><rect width="200" height="200" rx="100"/></clipPath></defs>')
    p.append(f'<g clip-path="url(#cl{tid})"><rect width="200" height="200" fill="url(#bg{tid})"/>')
    p.append(f'<circle cx="160" cy="40" r="60" fill="{accent}" opacity=".18"/>')
    # long hair behind the head
    if female and rng.random() < .65:
        p.append(f'<path d="M{100-face_w-8} 92 Q{100-face_w-14} 160 {100-face_w+4} 176 L{100+face_w-4} 176 Q{100+face_w+14} 160 {100+face_w+8} 92 Z" fill="{hair}"/>')
    # neck and shoulders: team tracksuit with collar stripe
    p.append(f'<rect x="84" y="128" width="32" height="30" fill="{skin_d}"/>')
    p.append(f'<path d="M22 200 Q26 156 70 146 L100 160 L130 146 Q174 156 178 200 Z" fill="{shade(main, .55)}"/>')
    p.append(f'<path d="M70 146 L100 176 L130 146 L122 143 L100 164 L78 143 Z" fill="{accent}"/>')
    p.append(f'<path d="M100 176 V200" stroke="{shade(main, .35)}" stroke-width="2.5"/>')
    p.append(f'<rect x="132" y="168" width="18" height="12" rx="2" fill="{accent}" opacity=".9"/>')
    # ears and head
    p.append(f'<ellipse cx="{100-face_w+2}" cy="{eye_y+6}" rx="7" ry="10" fill="{skin_d}"/>')
    p.append(f'<ellipse cx="{100+face_w-2}" cy="{eye_y+6}" rx="7" ry="10" fill="{skin_d}"/>')
    p.append(f'<path d="M{100-face_w} 92 Q{100-face_w} 46 100 46 Q{100+face_w} 46 {100+face_w} 92 '
             f'Q{100+face_w-jaw} 132 100 138 Q{100-face_w+jaw} 132 {100-face_w} 92 Z" fill="{skin}"/>')
    # hair on top
    if not bald:
        style = rng.choice(["short", "side", "crop", "swept"])
        if style == "short":
            p.append(f'<path d="M{100-face_w-2} 90 Q{100-face_w-4} 40 100 38 Q{100+face_w+4} 40 {100+face_w+2} 90 Q{100+face_w-6} 62 100 60 Q{100-face_w+6} 62 {100-face_w-2} 90 Z" fill="{hair}"/>')
        elif style == "side":
            p.append(f'<path d="M{100-face_w-2} 92 Q{100-face_w-6} 36 104 36 Q{100+face_w+6} 42 {100+face_w+2} 88 Q{100+face_w-10} 58 80 64 Q{100-face_w+4} 70 {100-face_w-2} 92 Z" fill="{hair}"/>')
        elif style == "crop":
            p.append(f'<path d="M{100-face_w} 82 Q{100-face_w} 44 100 44 Q{100+face_w} 44 {100+face_w} 82 Q100 58 {100-face_w} 82 Z" fill="{hair}"/>')
        else:
            p.append(f'<path d="M{100-face_w-3} 96 Q{100-face_w-10} 30 112 34 Q{100+face_w+8} 40 {100+face_w+3} 96 Q{100+face_w-2} 66 120 56 Q90 70 {100-face_w+2} 70 Z" fill="{hair}"/>')
    else:
        p.append(f'<path d="M{100-face_w} 96 Q{100-face_w-2} 78 {100-face_w+4} 72 L{100-face_w+8} 96 Z" fill="{hair}" opacity=".85"/>')
        p.append(f'<path d="M{100+face_w} 96 Q{100+face_w+2} 78 {100+face_w-4} 72 L{100+face_w-8} 96 Z" fill="{hair}" opacity=".85"/>')
    # brows, eyes, nose
    for side in (-1, 1):
        ex = 100 + side * 19
        p.append(f'<path d="M{ex-9} {eye_y-11+side*brow_tilt*0} L{ex+9} {eye_y-11-side*brow_tilt}" stroke="{shade(hair, .8) if not grey else "#8d8d8d"}" stroke-width="3.5" stroke-linecap="round"/>')
        p.append(f'<ellipse cx="{ex}" cy="{eye_y}" rx="5.5" ry="4" fill="#fff"/>')
        p.append(f'<circle cx="{ex}" cy="{eye_y}" r="3" fill="#2b2118"/>')
    p.append(f'<path d="M100 {eye_y+2} Q95 {eye_y+18} 99 {eye_y+20} Q103 {eye_y+21} 106 {eye_y+18}" fill="none" stroke="{shade(skin, .7)}" stroke-width="2.2" stroke-linecap="round"/>')
    if age >= 48:
        for side in (-1, 1):
            p.append(f'<path d="M{100+side*30} {eye_y+4} q{side*3} 4 {side*2} 8" stroke="{shade(skin, .8)}" stroke-width="1.4" fill="none"/>')
    # beard
    if beard:
        p.append(f'<path d="M{100-face_w+4} 104 Q{100-face_w+8} 140 100 142 Q{100+face_w-8} 140 {100+face_w-4} 104 Q{100+face_w-12} 128 100 128 Q{100-face_w+12} 128 {100-face_w+4} 104 Z" fill="{hair}" opacity=".9"/>')
    # mouth
    my = eye_y + 30
    if smile == "smile":
        p.append(f'<path d="M88 {my} Q100 {my+9} 112 {my}" fill="none" stroke="#7a3b2e" stroke-width="3" stroke-linecap="round"/>')
    elif smile == "smirk":
        p.append(f'<path d="M89 {my+2} Q101 {my+5} 111 {my-2}" fill="none" stroke="#7a3b2e" stroke-width="3" stroke-linecap="round"/>')
    else:
        p.append(f'<path d="M90 {my+2} H110" stroke="#7a3b2e" stroke-width="3" stroke-linecap="round"/>')
    if glasses:
        p.append('<g fill="none" stroke="#222" stroke-width="2.4">'
                 f'<rect x="69" y="{eye_y-9}" width="24" height="17" rx="5"/><rect x="107" y="{eye_y-9}" width="24" height="17" rx="5"/>'
                 f'<path d="M93 {eye_y-2} h14"/></g>')
    p.append('</g></svg>')
    return "".join(p)


def main():
    with open(os.path.join(BASE, "data", "league_config.json")) as f:
        config = json.load(f)
    rng = random.Random(int(config.get("season_seed", 1)) * 7 + 2027)
    out_dir = os.path.join(BASE, "assets", "coaches")
    os.makedirs(out_dir, exist_ok=True)
    used = set()
    coaches = {}
    for t in sorted(config["teams"], key=lambda t: t["team_id"]):
        tid = t["team_id"]
        female = rng.random() < .3
        pool = FIRST[30:] if female else FIRST[:30]
        while True:
            first, last = rng.choice(pool), rng.choice(LAST)
            if last not in used and first not in used:
                used.update((first, last))
                break
        age = rng.randint(39, 63)
        phil = PHILOSOPHIES[tid % len(PHILOSOPHIES)] if rng.random() < .5 else rng.choice(PHILOSOPHIES)
        pers = rng.choice(PERSONALITIES)
        years = rng.randint(4, max(5, age - 32))
        played = rng.choice(["a tough center-back in the second division",
                             "a midfielder who captained a top-flight club",
                             "a winger whose career ended early through injury",
                             "a goalkeeper who never quite made the first team",
                             "never a professional player; worked up from youth coaching",
                             "a striker who played abroad in four countries"])
        coaches[str(tid)] = {
            "team_id": tid, "name": f"{first} {last}", "pronoun": "she" if female else "he",
            "age": age, "nationality": rng.choice(NATIONS), "years_coaching": years,
            "playing_career": played,
            "philosophy": phil["label"], "philosophy_key": phil["key"], "belief": phil["belief"],
            "preferred_formation": phil["formation"], "preferred_strategy": phil["strategy"],
            "personality": pers["label"], "voice": pers["voice"],
            "portrait": f"assets/coaches/coach_{tid}.svg",
        }
        with open(os.path.join(out_dir, f"coach_{tid}.svg"), "w") as f:
            f.write(portrait(rng, tid, female, age))
    with open(os.path.join(BASE, "data", "coaches.json"), "w") as f:
        json.dump({"coaches": coaches}, f, indent=2)
    print(f"coaches.json OK ({len(coaches)} coaches) + portraits in assets/coaches/")


if __name__ == "__main__":
    main()
