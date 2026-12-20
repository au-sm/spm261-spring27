"""
Weekly Training Plan -- each team can set one team-wide training week:
a session for every day of the match week, counted from match day (MD+1
the day after a match ... MD-1 the day before the next one), plus a
separate MD+1 choice for the reserves. Each day offers its own menu of
sessions (DAY_OPTIONS): realistic choices for that day, plus a few that
a real staff would avoid there.

The plan is OPTIONAL. A team that never submits trains a plain standard
week: no edge, normal injury risk. A submitted plan carries over to
every later round until the team changes it.

What a plan does in the match engine (engine/resolve_round.py):

  * TEAM EDGE -- a well-periodised week multiplies the team's attack and
    defense for the round by up to +3% (EDGE_MAX). Overloading close to
    match day, a monotonous week or no tactical work costs sharpness, down
    to -2% (EDGE_MIN). It stacks with the Health Hub investment edge and
    the head coach's mood.
  * INJURY RISK -- multiplies every starter's chance of a new injury that
    round (player_condition.INJURY_CHANCE_PER_START), from 0.8x for a
    well-recovered week to 2.0x for a heavy one.

Every number here is deterministic: the same plan always gets the same
read, so students can learn the principles from the page's coach read.
assets/training.js evaluate() must match evaluate() below exactly.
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

# load: how hard the day is on the starters (0-5). tags drive the coach read.
SESSIONS = {
    "rest":        {"label": "Off day / full rest", "load": 0, "tags": ["rest"],
                    "detail": "Complete rest away from the facility, optional light treatment."},
    "pool":        {"label": "Pool recovery & stretching", "load": 1, "tags": ["recovery"],
                    "detail": "Pool walking and swimming, foam rolling, static stretching."},
    "flush":       {"label": "Flush jog, massage & ice bath", "load": 1, "tags": ["recovery"],
                    "detail": "Light 20-minute jog, massage, cold-water immersion."},
    "yoga":        {"label": "Yoga & mobility", "load": 1, "tags": ["recovery", "prevention"],
                    "detail": "Hip and hamstring mobility, breathing, balance."},
    "video":       {"label": "Video analysis & team meeting", "load": 0, "tags": ["mental"],
                    "detail": "Review the last match and study the next opponent; no field work."},
    "bonding":     {"label": "Team bonding day (off-site)", "load": 0, "tags": ["rest", "mental"],
                    "detail": "Team lunch, community visit or activity away from the training ground."},
    "upper":       {"label": "Upper-body & core gym", "load": 2, "tags": ["prevention"],
                    "detail": "Upper-body strength, core stability, light legs."},
    "prevention":  {"label": "Injury-prevention circuit", "load": 2, "tags": ["prevention"],
                    "detail": "Nordic curls, Copenhagen planks, landing and balance work."},
    "gym":         {"label": "Heavy lower-body strength", "load": 4, "tags": ["strength"],
                    "detail": "Squats, deadlifts, power cleans and plyometrics."},
    "hiit":        {"label": "High-intensity sprint intervals", "load": 4, "tags": ["conditioning", "speed"],
                    "detail": "Repeated sprints and shuttle runs at match pace or above."},
    "ssg":         {"label": "Small-sided games (3v3 to 7v7)", "load": 4, "tags": ["conditioning", "tactical"],
                    "detail": "Tight areas, high tempo, many duels and changes of direction."},
    "double":      {"label": "Double session (AM gym + PM pitch)", "load": 5, "tags": ["strength", "conditioning", "tactical"],
                    "detail": "Morning strength block and an afternoon full-pitch session."},
    "pressing":    {"label": "Pressing triggers & defensive shape", "load": 3, "tags": ["tactical"],
                    "detail": "When and how to press, compactness, cover and balance."},
    "buildup":     {"label": "Possession & build-up patterns", "load": 3, "tags": ["tactical"],
                    "detail": "Playing out from the back, third-man runs, switching play."},
    "transition":  {"label": "Transition drills", "load": 3, "tags": ["tactical", "conditioning"],
                    "detail": "Win it and go; lose it and counter-press within five seconds."},
    "rondo":       {"label": "Rondos & quick ball circulation", "load": 2, "tags": ["sharp", "technical"],
                    "detail": "One- and two-touch passing under pressure."},
    "finishing":   {"label": "Finishing & crossing", "load": 2, "tags": ["sharp", "technical"],
                    "detail": "Cut-backs, crosses, first-time finishes, keeper work."},
    "speed":       {"label": "Speed, agility & reaction", "load": 2, "tags": ["sharp", "speed"],
                    "detail": "Short accelerations, reaction starts, change of direction."},
    "setpieces":   {"label": "Set pieces (corners & free kicks)", "load": 1, "tags": ["sharp", "setpieces"],
                    "detail": "Attacking and defending routines, delivery practice."},
    "walkthrough": {"label": "Tactical walk-through", "load": 1, "tags": ["activation", "mental"],
                    "detail": "Shape and roles at walking pace against the next opponent's set-up."},
    "activation":  {"label": "Pre-match activation", "load": 1, "tags": ["activation"],
                    "detail": "45-60 minutes: dynamic mobility, short sprints, light finishing, travel if away."},
    "scrimmage11": {"label": "Full 11 v 11 scrimmage", "load": 4, "tags": ["conditioning", "tactical"],
                    "detail": "Full-pitch match play at game intensity."},
}

# what each day's menu offers (in menu order)
DAY_OPTIONS = {
    "md_p1": ["flush", "pool", "yoga", "rest", "video", "upper", "hiit", "ssg"],
    "md_m5": ["rest", "bonding", "pool", "yoga", "video", "upper", "prevention", "hiit", "ssg"],
    "md_m4": ["gym", "double", "ssg", "hiit", "transition", "pressing", "buildup", "prevention", "pool", "rest"],
    "md_m3": ["pressing", "buildup", "transition", "ssg", "scrimmage11", "double", "gym", "prevention", "rondo", "video"],
    "md_m2": ["finishing", "setpieces", "speed", "rondo", "buildup", "pressing", "video", "scrimmage11", "gym"],
    "md_m1": ["activation", "walkthrough", "setpieces", "video", "rest", "finishing", "speed", "ssg"],
}

RESERVE_SESSIONS = {
    "scrimmage": {"label": "Match-intensity scrimmage", "detail": "Reserves who did not play get a full match-like workout."},
    "topup":     {"label": "Conditioning top-up runs", "detail": "Interval runs to replace the minutes they missed."},
    "technical": {"label": "Technical & finishing work", "detail": "Light ball work; keeps touch but not match fitness."},
    "recovery":  {"label": "Recovery with the starters", "detail": "Same light day as the starters."},
    "rest":      {"label": "Day off", "detail": "No session for the reserves."},
}

# plans saved before the menus were expanded (2026-12-20) keep working
LEGACY = {"recovery": "flush", "strength": "double", "tactical": "pressing", "speed": "setpieces"}

EXAMPLE_PLAN = {"md_p1": "flush", "md_m5": "rest", "md_m4": "double", "md_m3": "pressing",
                "md_m2": "finishing", "md_m1": "activation", "reserves": "scrimmage"}

EDGE_MAX, EDGE_MIN = 3.0, -2.0        # percent
INJ_MIN, INJ_MAX = 0.8, 2.0           # multiplier on the per-start injury chance
GOOD_POINT = 0.4                      # percent per good-practice item


def clean_plan(plan):
    """Returns a valid plan dict, or None if anything is missing/unknown or not on that day's menu."""
    if not isinstance(plan, dict):
        return None
    out = {}
    for k in DAY_KEYS:
        v = plan.get(k)
        if v not in DAY_OPTIONS[k]:      # an old key (e.g. "strength") maps to its new session
            v = LEGACY.get(v, v)
        if v not in DAY_OPTIONS[k]:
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
    S = {k: SESSIONS[plan[k]] for k in DAY_KEYS}
    load = {k: S[k]["load"] for k in DAY_KEYS}
    has = lambda k, tag: tag in S[k]["tags"]
    total = sum(load.values())
    good, warn = [], []
    edge, inj = 0.0, 0.0

    low_day = any(has(k, "rest") or has(k, "recovery") for k in ("md_m5", "md_m4", "md_m3"))
    if has("md_p1", "recovery") or has("md_p1", "rest"):
        good.append("Starters recover the day after the match.")
    if low_day:
        good.append("A rest or recovery day early in the week.")
    if any(has(k, "strength") for k in ("md_m5", "md_m4", "md_m3")):
        good.append("Heavy strength work early in the week.")
    if any(has(k, "conditioning") for k in ("md_m4", "md_m3")):
        good.append("A high-intensity conditioning stimulus mid-week.")
    if any(has(k, "tactical") for k in ("md_m4", "md_m3", "md_m2")):
        good.append("Tactical work on the game model.")
    if has("md_m2", "sharp"):
        good.append("A short, sharp session two days out.")
    if has("md_m1", "activation") or plan["md_m1"] == "setpieces":
        good.append("Light activation the day before the match.")
    if any(has(k, "prevention") for k in DAY_KEYS):
        good.append("Injury-prevention work in the week.")
    if any(has(k, "mental") for k in DAY_KEYS):
        good.append("Video or team-meeting time to prepare the game plan.")
    if plan["reserves"] in ("scrimmage", "topup"):
        good.append("Reserves keep their match fitness.")
    edge += GOOD_POINT * len(good)

    back_to_back = any(load[a] >= 4 and load[b] >= 4 for a, b in zip(DAY_KEYS, DAY_KEYS[1:]))
    counts = {}
    for k in DAY_KEYS:
        if load[k] >= 2:
            counts[plan[k]] = counts.get(plan[k], 0) + 1
    if load["md_m1"] >= 3:
        warn.append("Heavy session the day before the match: tired legs on match day.")
        edge -= 1.5; inj += 0.4
    if load["md_m2"] >= 4:
        warn.append("Very hard session only two days out: not fully recovered by kickoff.")
        edge -= 0.5; inj += 0.2
    if load["md_p1"] >= 3:
        warn.append("Starters train hard the day after a match: high injury risk.")
        edge -= 0.5; inj += 0.4
    if not low_day and not (has("md_p1", "rest") or has("md_p1", "recovery")):
        warn.append("No rest or recovery day in the week: fatigue builds up.")
        inj += 0.3
    if back_to_back:
        warn.append("Two very hard days back to back.")
        inj += 0.25
    if total >= 18:
        warn.append(f"Very heavy week (load {total}): injury risk rises.")
        inj += 0.3
    if total >= 22:
        inj += 0.2
    if total <= 6:
        warn.append(f"Very light week (load {total}): the team is under-trained.")
        edge -= 1.0
    if not any(has(k, "tactical") for k in DAY_KEYS):
        warn.append("No tactical work all week: the team is unprepared for the opponent.")
        edge -= 0.5
    if max(counts.values(), default=0) >= 3:
        warn.append("The same hard session three times: a monotonous week.")
        edge -= 0.5

    recovered = ((has("md_p1", "recovery") or has("md_p1", "rest")) and low_day and total <= 16
                 and load["md_m1"] <= 1 and not back_to_back)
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
