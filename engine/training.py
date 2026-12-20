"""
Weekly Training Plan -- each team can set one team-wide training week:
a session type for every day of the match week, counted from match day
(MD+1 the day after a match ... MD-1 the day before the next one), plus
a separate MD+1 choice for the reserves.

The plan is OPTIONAL. A team that never submits trains a plain standard
week: no edge, normal injury risk. A submitted plan carries over to
every later round until the team changes it.

What a plan does in the match engine (engine/resolve_round.py):

  * TEAM EDGE -- a well-periodised week multiplies the team's attack and
    defense for the round by up to +3% (EDGE_MAX). Overloading close to
    match day costs sharpness, down to -2% (EDGE_MIN). It stacks with the
    Health Hub investment edge and the head coach's mood.
  * INJURY RISK -- multiplies every starter's chance of a new injury that
    round (player_condition.INJURY_CHANCE_PER_START), from 0.8x for a
    well-recovered week to 2.0x for a heavy one.

Every number here is deterministic: the same plan always gets the same
read, so students can learn the principles from the page's coach read.
"""
import json
import os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

DAYS = [  # (key, label, offset label)
    ("md_p1", "Day after the match", "MD+1"),
    ("md_m5", "Five days out", "MD-5"),
    ("md_m4", "Four days out", "MD-4"),
    ("md_m3", "Three days out", "MD-3"),
    ("md_m2", "Two days out", "MD-2"),
    ("md_m1", "Day before the match", "MD-1"),
]
DAY_KEYS = [d[0] for d in DAYS]

SESSIONS = {
    "rest": {"label": "Off day / rest", "load": 0,
             "detail": "Complete rest away from the facility, optional light treatment."},
    "recovery": {"label": "Active recovery", "load": 1,
                 "detail": "Light flush jog, mobility, massage, cold-water immersion."},
    "strength": {"label": "Strength & high-intensity conditioning", "load": 4,
                 "detail": "Heavy lower-body lifts, small-sided games (3v3 to 7v7), sprint intervals."},
    "tactical": {"label": "Tactical endurance & game model", "load": 3,
                 "detail": "Full-pitch patterns, pressing triggers, transitions, core and injury-prevention work."},
    "speed": {"label": "Speed of play & set pieces", "load": 2,
              "detail": "Short, sharp session: quick ball circulation, finishing, corners and free kicks."},
    "activation": {"label": "Pre-match activation", "load": 1,
                   "detail": "45-60 minute walk-through, dynamic mobility, light finishing, travel if away."},
}

RESERVE_SESSIONS = {
    "scrimmage": {"label": "High-intensity scrimmage / conditioning",
                  "detail": "Reserves who did not play get a match-like workout."},
    "recovery": {"label": "Recovery with the starters", "detail": "Same light day as the starters."},
    "rest": {"label": "Day off", "detail": "No session for the reserves."},
}

# the textbook week (Saturday-match cycle, shifted to our match days);
# shown on the page as the example, NOT applied to teams that don't submit
EXAMPLE_PLAN = {"md_p1": "recovery", "md_m5": "rest", "md_m4": "strength", "md_m3": "tactical",
                "md_m2": "speed", "md_m1": "activation", "reserves": "scrimmage"}

EDGE_MAX, EDGE_MIN = 3.0, -2.0        # percent
INJ_MIN, INJ_MAX = 0.8, 2.0           # multiplier on the per-start injury chance
GOOD_POINT = 0.5                      # percent per good-practice item


def clean_plan(plan):
    """Returns a valid plan dict, or None if anything is missing/unknown."""
    if not isinstance(plan, dict):
        return None
    out = {}
    for k in DAY_KEYS:
        v = plan.get(k)
        if v not in SESSIONS:
            return None
        out[k] = v
    r = plan.get("reserves")
    if r not in RESERVE_SESSIONS:
        return None
    out["reserves"] = r
    return out


def evaluate(plan):
    """{edge_pct, injury_mult, grade, good:[...], warnings:[...], load}.
    plan=None means the standard week (no submission)."""
    plan = clean_plan(plan) if plan is not None else None
    if plan is None:
        return {"edge_pct": 0.0, "injury_mult": 1.0, "grade": "Standard week",
                "good": [], "warnings": [], "load": None, "submitted": False}
    load = {k: SESSIONS[plan[k]]["load"] for k in DAY_KEYS}
    total = sum(load.values())
    good, warn = [], []
    edge, inj = 0.0, 0.0

    rest_day = any(plan[k] == "rest" for k in DAY_KEYS if k != "md_m1")
    if plan["md_p1"] in ("recovery", "rest"):
        good.append("Starters recover the day after the match.")
    if rest_day:
        good.append("A full rest day in the week.")
    if "strength" in (plan["md_m5"], plan["md_m4"]):
        good.append("Heavy strength and conditioning early in the week.")
    if "tactical" in (plan["md_m4"], plan["md_m3"]):
        good.append("Tactical game-model work mid-week.")
    if "speed" in (plan["md_m3"], plan["md_m2"]):
        good.append("A short, sharp speed and set-piece session close to the match.")
    if plan["md_m1"] == "activation":
        good.append("Light activation the day before the match.")
    if plan["reserves"] == "scrimmage":
        good.append("Reserves get a match-like workout and stay sharp.")
    edge += GOOD_POINT * len(good)

    if load["md_m1"] >= 3:
        warn.append("Heavy session the day before the match: tired legs on match day.")
        edge -= 1.5; inj += 0.4
    if plan["md_m2"] == "strength":
        warn.append("Heavy strength work only two days out: not fully recovered by kickoff.")
        edge -= 0.5; inj += 0.2
    if load["md_p1"] >= 3:
        warn.append("Starters train hard the day after a match: high injury risk.")
        edge -= 0.5; inj += 0.4
    if not rest_day:
        warn.append("No full rest day before the match: fatigue builds up.")
        inj += 0.3
    if total >= 16:
        warn.append(f"Very heavy week (load {total}): injury risk rises.")
        inj += 0.3
    if total <= 6:
        warn.append(f"Very light week (load {total}): the team is under-trained.")
        edge -= 1.0

    recovered = plan["md_p1"] in ("recovery", "rest") and rest_day and total <= 14 and load["md_m1"] <= 1
    inj_mult = 1.0 + inj - (0.2 if recovered else 0.0)
    edge = round(max(EDGE_MIN, min(EDGE_MAX, edge)), 2)
    inj_mult = round(max(INJ_MIN, min(INJ_MAX, inj_mult)), 2)

    if edge >= 2.5 and inj_mult <= 1.0:
        grade = "Excellent"
    elif edge >= 1.5 and inj_mult <= 1.3:
        grade = "Good"
    elif edge >= 0 and inj_mult <= 1.3:
        grade = "Fair"
    else:
        grade = "Risky"
    return {"edge_pct": edge, "injury_mult": inj_mult, "grade": grade, "good": good,
            "warnings": warn, "load": total, "submitted": True}


# ---- plans on file (written by auto_resolve.write_training_plans) ----

def load_plans():
    path = os.path.join(BASE, "data", "training_plans.json")
    if not os.path.exists(path):
        return {}
    with open(path) as f:
        return json.load(f)


def plan_for(team_id, round_num, plans=None):
    """The plan in force for a team in a round: the latest one submitted
    for that round or an earlier one (plans carry over). None = standard week."""
    plans = load_plans() if plans is None else plans
    best = None
    for row in plans.get(str(team_id), []):
        if int(row.get("from_round", 0)) <= int(round_num):
            key = (int(row["from_round"]), str(row.get("submitted_at", "")))
            if best is None or key > best[0]:
                best = (key, row)
    return best[1] if best else None


def team_effect(team_id, round_num, plans=None):
    row = plan_for(team_id, round_num, plans)
    ev = evaluate(row["plan"] if row else None)
    ev["from_round"] = row["from_round"] if row else None
    return ev


def multiplier(team_id, round_num, plans=None):
    return 1.0 + team_effect(team_id, round_num, plans)["edge_pct"] / 100.0


def plans_from_rows(rows):
    """Sheet export rows -> {team_id: [{from_round, plan, submitted_at}]},
    one entry per (team, from_round), latest submission wins."""
    by = {}
    for r in sorted(rows or [], key=lambda r: str(r.get("submitted_at", ""))):
        plan = r.get("plan")
        if isinstance(plan, str):
            try:
                plan = json.loads(plan)
            except ValueError:
                plan = None
        plan = clean_plan(plan)
        if plan is None:
            continue
        try:
            fr = int(r.get("from_round"))
        except (TypeError, ValueError):
            continue
        by.setdefault(str(r["team_id"]), {})[fr] = {"from_round": fr, "plan": plan,
                                                    "submitted_at": str(r.get("submitted_at", ""))}
    return {tid: [v[k] for k in sorted(v)] for tid, v in by.items()}
