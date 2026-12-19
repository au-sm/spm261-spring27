"""
Ticket pricing and attendance for the SM Owners League.

Every home match, a team sets a ticket price TIER (submitted on the same
weekly form as lineup/strategy). Attendance responds to that price plus
two things the owner has already earned on the field: recent form and
roster star power. Revenue = attendance x price -- the point is the
classic price-elasticity tradeoff: Premium pricing pays more per fan
but empties seats; Budget pricing fills the building but caps the
per-ticket upside. There is no single right answer, which is exactly
why it belongs in a business-management course.

FORMULA:
  attendance_rate = BASE_RATE
                     + PRICE_EFFECT[tier]
                     + (recent_win_rate - 0.5) * FORM_WEIGHT
                     + (avg_star_power - 50) / 50 * STAR_WEIGHT
  clamped to [MIN_RATE, MAX_RATE], then
  attendance = round(capacity * attendance_rate)
  revenue = attendance * PRICE_TIERS[tier]

recent_win_rate: win rate over the team's last 3 played matches (0.5 --
i.e. a neutral debut -- if fewer than 3 have been played yet).
avg_star_power: the team's STARTING XI average Star Power for that match
(not the whole roster) -- fans come to see who's actually playing.

AWAY GATE SHARE: the away team does not set a price (only the home team
does), but it still draws some of the live gate -- traveling fans, the
visiting team's own following -- scaled by the AWAY team's own recent
form and star power, not the home team's. This is a cut OF the home
gate (the home side's price tier still determines how big the total pie
is), not a separate revenue stream:

  away_share_rate = AWAY_SHARE_MIN
                     + (recent_win_rate - 0.5) * 2 * AWAY_FORM_WEIGHT
                     + (avg_star_power - 50) / 50 * AWAY_STAR_WEIGHT
  clamped to [AWAY_SHARE_MIN, AWAY_SHARE_MAX]
  away_revenue = home_gate_revenue * away_share_rate
  home_revenue = home_gate_revenue - away_revenue

A winless, zero-star-power away team earns the floor (5%); a team on a
hot streak full of star players earns the ceiling (15%). Home still
keeps the large majority of its own gate either way -- this models
"a popular visiting team bumps the gate a little," not an even split.
"""

CAPACITY = 20000

PRICE_TIERS = {"Budget": 15, "Standard": 30, "Premium": 50}
PRICE_EFFECT = {"Budget": 0.15, "Standard": 0.0, "Premium": -0.30}

BASE_RATE = 0.60
FORM_WEIGHT = 0.40   # +/- 20 points of attendance at the extremes of win rate
STAR_WEIGHT = 0.15   # +/- 15 points of attendance at the extremes of star power
# MIN_RATE is deliberately low (not a generous floor): Premium pricing on a
# team with no form and no star power must be allowed to crater below what
# Budget/Standard would draw, or the floor quietly rescues Premium's revenue
# and erases the price-elasticity lesson the whole mechanic exists to teach.
MIN_RATE = 0.05
MAX_RATE = 1.00

# Away gate share: a cut OF the home gate, scaled by the away team's own
# recent form and star power (see module docstring). Kept deliberately
# modest -- the home side hosted the match and set the price, so it keeps
# the large majority of its own gate regardless of who's visiting.
# A neutral away team (0.5 win rate, 50 star power) sits at the MIDPOINT
# of the range (10%); form and star power then swing it down toward
# AWAY_SHARE_MIN or up toward AWAY_SHARE_MAX at the extremes.
AWAY_SHARE_MIN = 0.05
AWAY_SHARE_MAX = 0.15
AWAY_SHARE_MID = (AWAY_SHARE_MIN + AWAY_SHARE_MAX) / 2
AWAY_FORM_WEIGHT = 0.08   # +/- 0.08 swing at the extremes of win rate
AWAY_STAR_WEIGHT = 0.02   # +/- 0.02 swing at the extremes of star power


def recent_win_rate(team_id, matches, upto_round, window=3):
    """Win rate over the team's last `window` played matches strictly
    before `upto_round`. Returns 0.5 (neutral) if fewer than 1 match played."""
    played = [
        m for m in matches
        if m["round"] < upto_round and team_id in (m["home_id"], m["away_id"])
    ]
    played = sorted(played, key=lambda m: -m["round"])[:window]
    if not played:
        return 0.5
    wins = 0
    for m in played:
        is_home = m["home_id"] == team_id
        gf, ga = (m["home_goals"], m["away_goals"]) if is_home else (m["away_goals"], m["home_goals"])
        if gf > ga:
            wins += 1
    return wins / len(played)


def compute_attendance(price_tier, recent_win_rate_val, avg_star_power, capacity=CAPACITY):
    if price_tier not in PRICE_TIERS:
        raise ValueError(f"unknown price tier: {price_tier}")
    rate = (
        BASE_RATE
        + PRICE_EFFECT[price_tier]
        + (recent_win_rate_val - 0.5) * FORM_WEIGHT
        + (avg_star_power - 50) / 50 * STAR_WEIGHT
    )
    rate = max(MIN_RATE, min(MAX_RATE, rate))
    attendance = round(capacity * rate)
    revenue = attendance * PRICE_TIERS[price_tier]
    return {
        "price_tier": price_tier,
        "price": PRICE_TIERS[price_tier],
        "attendance_rate": round(rate, 3),
        "attendance": attendance,
        "revenue": revenue,
    }


def compute_away_share(home_gate_revenue, away_recent_win_rate_val, away_avg_star_power):
    """Splits a home match's gate revenue into (home_revenue, away_revenue,
    detail_dict). The away team's cut is based on ITS OWN recent form and
    starting-XI star power, not the home team's -- see module docstring
    for the formula. home_gate_revenue is whatever compute_attendance()
    already produced for the home side; this just divides that pie, it
    does not change how big the pie is."""
    rate = (
        AWAY_SHARE_MID
        + (away_recent_win_rate_val - 0.5) * 2 * AWAY_FORM_WEIGHT
        + (away_avg_star_power - 50) / 50 * AWAY_STAR_WEIGHT
    )
    rate = max(AWAY_SHARE_MIN, min(AWAY_SHARE_MAX, rate))
    away_revenue = round(home_gate_revenue * rate)
    home_revenue = home_gate_revenue - away_revenue
    return home_revenue, away_revenue, {
        "away_share_rate": round(rate, 3),
        "home_revenue": home_revenue,
        "away_revenue": away_revenue,
    }


# ---------------------------------------------------------------------------
# TICKET PLANS (spring 2027): seat sections, set on the Tickets page.
#
# Every home match, the home team submits a ticket plan for four sections of
# the 20,000-seat stadium. Each section has its own buyers and its own
# demand curve, so the best price differs by section and moves with the
# team's form and starting-XI Star Power:
#
#   demand  = BASE_RATE + (win_rate - 0.5) * FORM_WEIGHT
#                       + (star - 50) / 50 * STAR_WEIGHT      (0.25 .. 0.95)
#   GA      rate = demand + 0.36 - 0.012 * GA price           (= demand at $30)
#   Group   rate = 0.30 + 0.60 * discount + (win_rate - 0.5) * 0.10
#                  - 0.006 * (GA price - 30)    price = GA price x (1 - discount)
#   Club    rate = 0.55 + (star - 50) / 50 * 0.25 + (win_rate - 0.5) * 0.20
#                  - 0.006 * (club price - 100)
#   Suites  rate = 0.50 + (star - 50) / 50 * 0.20 + (win_rate - 0.5) * 0.20
#                  - 0.00007 * (suite price - 5000)
#   each rate clamped to [SECTION_MIN_RATE, 1]; sold = round(seats x rate)
#   section revenue = sold x price; gate = sum of the four sections
#
# Group buyers (schools, youth clubs, companies) book ahead, so they care
# about the discount far more than about form. Club and suite buyers care
# most about Star Power. The away team's cut of the gate is unchanged
# (compute_away_share, 5-15%). A home team that submits a lineup but no
# ticket plan gets $0: the DEFAULT_PLAN gate is computed and paid in full
# to the away team (instructor's rule, 2026-12-19).
# ---------------------------------------------------------------------------

SECTIONS = {
    "ga":     {"label": "General Admission", "seats": 15180, "min": 10,   "max": 80,    "step": 1,   "default": 30},
    "group":  {"label": "Group Seating",     "seats": 4000,  "min": 0,    "max": 40,    "step": 5,   "default": 0},   # discount %
    "club":   {"label": "Club Seats",        "seats": 500,   "min": 60,   "max": 200,   "step": 5,   "default": 100},
    "suites": {"label": "Suites",            "seats": 20,    "min": 2000, "max": 12000, "step": 250, "default": 5000},
}
SUITE_GUESTS = 16
SECTION_MIN_RATE = 0.03
DEFAULT_PLAN = {k: s["default"] for k, s in SECTIONS.items()}
# capacity check: 15,180 + 4,000 + 500 + 20 x 16 = 20,000
assert sum(s["seats"] for k, s in SECTIONS.items() if k != "suites") + SECTIONS["suites"]["seats"] * SUITE_GUESTS == CAPACITY

# demand-curve coefficients (also embedded in the Tickets page for its estimate)
PLAN_COEF = {
    "ga_slope": 0.012, "ga_ref": 30,
    "group_base": 0.30, "group_disc": 0.60, "group_form": 0.10, "group_slope": 0.006,
    "club_base": 0.55, "club_star": 0.25, "club_form": 0.20, "club_slope": 0.006, "club_ref": 100,
    "suite_base": 0.50, "suite_star": 0.20, "suite_form": 0.20, "suite_slope": 0.00007, "suite_ref": 5000,
}


def clean_plan(raw):
    """Coerces a submitted plan into valid numbers, clamped to each
    section's range and snapped to its step. Missing values use the default."""
    plan = {}
    for k, s in SECTIONS.items():
        try:
            v = float((raw or {}).get(k, s["default"]))
        except (TypeError, ValueError):
            v = s["default"]
        v = max(s["min"], min(s["max"], v))
        plan[k] = int(round((v - s["min"]) / s["step"]) * s["step"] + s["min"])
    return plan


def base_demand(win_rate, star):
    return BASE_RATE + (win_rate - 0.5) * FORM_WEIGHT + (star - 50) / 50 * STAR_WEIGHT


def compute_plan_gate(plan, win_rate, star):
    """Gate for one home match under a ticket plan. Returns the section
    breakdown plus totals in the same keys compute_attendance() used, so
    every page that reads match["gate"] keeps working."""
    plan = clean_plan(plan)
    c = PLAN_COEF
    clamp = lambda r: max(SECTION_MIN_RATE, min(1.0, r))
    d = base_demand(win_rate, star)
    ga_p = plan["ga"]
    disc = plan["group"] / 100
    group_p = int(round(ga_p * (1 - disc)))
    rates = {
        "ga": clamp(d + c["ga_slope"] * c["ga_ref"] - c["ga_slope"] * ga_p),
        "group": clamp(c["group_base"] + c["group_disc"] * disc + (win_rate - 0.5) * c["group_form"]
                       - c["group_slope"] * (ga_p - c["ga_ref"])),
        "club": clamp(c["club_base"] + (star - 50) / 50 * c["club_star"] + (win_rate - 0.5) * c["club_form"]
                      - c["club_slope"] * (plan["club"] - c["club_ref"])),
        "suites": clamp(c["suite_base"] + (star - 50) / 50 * c["suite_star"] + (win_rate - 0.5) * c["suite_form"]
                        - c["suite_slope"] * (plan["suites"] - c["suite_ref"])),
    }
    prices = {"ga": ga_p, "group": group_p, "club": plan["club"], "suites": plan["suites"]}
    sections, revenue, fans = {}, 0, 0
    for k, s in SECTIONS.items():
        sold = round(s["seats"] * rates[k])
        rev = sold * prices[k]
        people = sold * (SUITE_GUESTS if k == "suites" else 1)
        sections[k] = {"seats": s["seats"], "sold": sold, "price": prices[k], "revenue": rev,
                       "rate": round(rates[k], 3), "fans": people}
        revenue += rev
        fans += people
    return {
        "plan": plan, "sections": sections,
        "price": ga_p, "attendance": fans, "attendance_rate": round(fans / CAPACITY, 3),
        "revenue": revenue, "demand": round(d, 3),
    }
