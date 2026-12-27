"""
Generates data/coach_pool.json and assets/coaches/pool_<id>.svg -- the 30
Head Coach candidates an owner can hire on the /coach/ page (one team per
coach, first come first served, before Round 1).

Each candidate has a name, pronouns, age, nationality, years coaching,
playing career, coaching philosophy (preferred formation + strategy),
personality and speaking voice (used by the Gemini head coach in
backend.gs), a salary tier and the small match edge that tier buys.

Fairness by design:
- 5 salary tiers x 6 coaches. Every tier has all 6 coaching philosophies,
  so any style can be hired at any price.
- The salary is paid once, from the club budget, when the owner hires
  (the start of the season). A pricier coach gives a small Attack/Defense
  edge in every match: +0% (tier 5) up to +4% (tier 1).

All coaches are fictional and not modeled on real people. The list is
fixed (not seeded), so a re-run gives the same files.

Usage: python3 engine/generate_coach_pool.py
"""
import json
import os
import random
import sys

sys.path.insert(0, os.path.dirname(__file__))
from generate_coaches import PHILOSOPHIES, PERSONALITIES, portrait  # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# tier -> (salary paid once at hiring, match edge on Attack/Defense)
TIERS = {
    1: (1_500_000, 0.04),
    2: (1_200_000, 0.03),
    3: (900_000, 0.02),
    4: (600_000, 0.01),
    5: (350_000, 0.00),
}
TIER_LABEL = {1: "Elite", 2: "Proven", 3: "Established", 4: "Rising", 5: "Newcomer"}
YEARS = {1: (20, 30), 2: (15, 21), 3: (10, 15), 4: (6, 10), 5: (2, 5)}

# name, pronoun, nationality -- six per tier, tier 1 first
PEOPLE = [
    ("Viktor Delgado", "he", "Spain"), ("Elena Ferraz", "she", "Portugal"), ("Bruno Okoye", "he", "Nigeria"),
    ("Grace Pruitt", "she", "England"), ("Hartmut Brandt", "he", "Germany"), ("Lena Teixeira", "she", "Brazil"),
    ("Tariq Hadley", "he", "Netherlands"), ("Amara Nygaard", "she", "Norway"), ("Kofi Vidal", "he", "Ghana"),
    ("Sami Barros", "he", "Croatia"), ("Ines Molina", "she", "Argentina"), ("Declan Rourke", "he", "Ireland"),
    ("Marco Haas", "he", "Austria"), ("Hanna Strand", "she", "Sweden"), ("Callum Kaya", "he", "Scotland"),
    ("Nadia Achebe", "she", "Nigeria"), ("Erik Novak", "he", "Czech Republic"), ("Rui Quintero", "he", "Uruguay"),
    ("Idris Kowal", "he", "Senegal"), ("Clara Esposito", "she", "Italy"), ("Mateo Lund", "he", "Denmark"),
    ("Sofia Albers", "she", "Belgium"), ("Owen Whitlock", "he", "Wales"), ("Rowan Abara", "they", "Canada"),
    ("Elias Sorensen", "he", "Denmark"), ("Maria Castell", "she", "Mexico"), ("Felix Ricci", "he", "Switzerland"),
    ("Jonas Mensah", "he", "Ghana"), ("Leah Szabo", "she", "Hungary"), ("Diego Marsh", "he", "USA"),
]

CAREERS = [
    "a tough center-back in the second division",
    "a midfielder who captained a top-flight club",
    "a winger whose career ended early through injury",
    "a goalkeeper who never quite made the first team",
    "never a professional player; worked up from youth coaching",
    "a striker who played abroad in four countries",
    "a full-back who won two national cups",
    "a college player who became a video analyst before coaching",
]

TIER_NOTE = {
    1: "has managed in a top division and won trophies",
    2: "has a long record of promotions and steady seasons",
    3: "a solid first-team coach with several full seasons in charge",
    4: "an up-and-coming coach after a strong spell as an assistant",
    5: "a first-time head coach, hungry to prove themselves",
}


def main():
    out_dir = os.path.join(BASE, "assets", "coaches")
    os.makedirs(out_dir, exist_ok=True)
    pool = {}
    for i, (name, pron, nation) in enumerate(PEOPLE):
        cid = i + 1
        tier = i // 6 + 1
        rng = random.Random(9000 + cid)
        phil = PHILOSOPHIES[i % len(PHILOSOPHIES)]               # all 6 styles in every tier
        pers = PERSONALITIES[(i + i // 6) % len(PERSONALITIES)]
        lo, hi = YEARS[tier]
        years = rng.randint(lo, hi)
        age = max(30, min(69, years + rng.randint(30, 38)))
        salary, edge = TIERS[tier]
        female = pron == "she" or (pron == "they" and rng.random() < .5)
        pool[str(cid)] = {
            "id": str(cid), "name": name, "pronoun": pron, "age": age, "nationality": nation,
            "years_coaching": years, "playing_career": CAREERS[(i * 3) % len(CAREERS)],
            "record": TIER_NOTE[tier],
            "philosophy": phil["label"], "philosophy_key": phil["key"], "belief": phil["belief"],
            "preferred_formation": phil["formation"], "preferred_strategy": phil["strategy"],
            "personality": pers["label"], "voice": pers["voice"],
            "tier": tier, "tier_label": TIER_LABEL[tier], "salary": salary, "match_edge": edge,
            "portrait": f"assets/coaches/pool_{cid}.svg",
        }
        with open(os.path.join(out_dir, f"pool_{cid}.svg"), "w") as f:
            f.write(portrait(rng, 40 + cid * 7, female, age))
    with open(os.path.join(BASE, "data", "coach_pool.json"), "w") as f:
        json.dump({"tiers": {str(k): {"salary": v[0], "match_edge": v[1], "label": TIER_LABEL[k]} for k, v in TIERS.items()},
                   "coaches": pool}, f, indent=2)
    print(f"coach_pool.json OK ({len(pool)} coaches) + portraits assets/coaches/pool_*.svg")


if __name__ == "__main__":
    main()
