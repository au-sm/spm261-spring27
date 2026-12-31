"""
Renders the printable/editable Word Rulebook from the SAME data sources
as engine/render_rulebook.py (data/league_config.json, data/deals.json,
scorecard.py, player_condition.py) -- so the Word version and the live
HTML Rulebook can never drift out of sync with each other, or with the
actual dashboard/scorecard numbers, the way the old hand-authored
SM_Owners_League_Rulebook.docx did (it still described fixed Local/
Regional/National sponsorship tiers and a bracket-style playoff system,
both replaced by the live negotiation marketplace and the flat
qualification bonus long before this script was written).

Run any time league_config.json or deals.json changes, then hand the
output to whoever needs a printable/editable copy -- never overwrite an
existing rulebook .docx in place, always save under a new filename (see
project memory on this).

Usage:
    python3 engine/render_rulebook_docx.py [output_path]
"""
import json
import os
import sys

from docx import Document
from docx.shared import Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH

sys.path.insert(0, os.path.dirname(__file__))
from scorecard import WEIGHTS, RANK_STEP, linear_rank_points, fan_rank_step
from rulebook_app import APP_TITLE, APP_SECTIONS, GLOSSARY_EXTRA
import rulebook_app
from player_condition import (
    TIERS as CONDITION_TIERS, INJURED_MULTIPLIER, INJURY_CHANCE_PER_START, INJURY_DURATION_RANGE,
)

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))



def _order_c_text(n):
    t = 3 * (n + 1) // 2
    if n % 2:
        return f"each team’s pick number is {t} minus its picks in A and B."
    return f"each team’s pick number is {t} or {t + 1} minus its picks in A and B (half the teams each)."


def _order_sum_text(n, total):
    t = 3 * (n + 1) // 2
    if n % 2:
        return f"So in every block of 3 rounds each team’s pick numbers add up to {t}, and over all 9 rounds to {total}. No team gets more early picks than another."
    return (f"So in every block of 3 rounds each team’s pick numbers add up to {t} or {t + 1}, and over all 9 rounds to {total}. "
            "With an even number of teams an exact tie is impossible, so this is the closest split: no team’s total is more than 1 away from any other’s.")

def load_json(name):
    with open(os.path.join(BASE, "data", name)) as f:
        return json.load(f)


def money(n):
    return f"${n:,}"


def add_table(doc, headers, rows, widths=None):
    table = doc.add_table(rows=1, cols=len(headers))
    table.style = "Light Grid Accent 1"
    hdr = table.rows[0].cells
    for i, h in enumerate(headers):
        hdr[i].text = str(h)
        for p in hdr[i].paragraphs:
            for r in p.runs:
                r.bold = True
    for row in rows:
        cells = table.add_row().cells
        for i, val in enumerate(row):
            cells[i].text = str(val)
    if widths:
        for i, w in enumerate(widths):
            for row in table.rows:
                row.cells[i].width = Inches(w)
    doc.add_paragraph()
    return table


def add_bullets(doc, items, numbered=False):
    style = "List Number" if numbered else "List Bullet"
    for item in items:
        doc.add_paragraph(item, style=style)
    doc.add_paragraph()


def add_callout(doc, text):
    p = doc.add_paragraph()
    run = p.add_run(text)
    run.italic = True
    p.paragraph_format.left_indent = Inches(0.3)


def build(config, deals, calendar=None, ltv_deals=None):
    tv = deals["tv_deal_formula"]
    ltv = deals["local_tv_deal_formula"]
    tr = deals["trade_rules"]
    po = deals["playoffs"]
    qualification_bonus = po["qualification_bonus"]
    ce = deals["clause_enforcement"]
    rt = ce["rank_threshold_by_clause"]

    condition_tier_rows = [(label, f"{mult:.2f}x", f"{weight}%") for label, mult, weight in CONDITION_TIERS]

    dummy_ranked = list(range(config["n_teams"]))
    worked_revenue_pts = linear_rank_points(dummy_ranked, WEIGHTS["revenue"])[dummy_ranked[2]]
    worked_rationale_pts = round(0.875 * WEIGHTS["rationale"], 2)
    worked_fan_pts = linear_rank_points(dummy_ranked, WEIGHTS["fan_satisfaction"], fan_rank_step(config))[dummy_ranked[1]]  # 2nd place
    worked_total = round(WEIGHTS["ranking"] + WEIGHTS["playoffs"] + worked_revenue_pts + worked_fan_pts + worked_rationale_pts, 2)
    last_ranking_pts = linear_rank_points(dummy_ranked, WEIGHTS["ranking"])[dummy_ranked[-1]]
    last_revenue_pts = linear_rank_points(dummy_ranked, WEIGHTS["revenue"])[dummy_ranked[-1]]

    doc = Document()

    title = doc.add_heading(f'{config["league_name"]} — Official Rulebook', level=0)
    sub = doc.add_paragraph(f'{config["season_label"]} · every rule, every formula, every point your grade is built from')
    sub.runs[0].italic = True
    doc.add_paragraph(
        "Numbers in this document are generated directly from data/league_config.json and data/deals.json — "
        "never hand-typed twice. See engine/render_rulebook_docx.py."
    ).runs[0].font.size = Pt(9)
    doc.add_page_break()

    # ---- Overview ----
    doc.add_heading("Overview", level=1)
    doc.add_paragraph(
        "You are not a player — you are the owner and general manager of a professional soccer club. "
        "Every decision a real front office makes — who to draft, how to line up, what to charge for "
        "tickets, which sponsor to sign, which trades to make, and how far you push for a championship — "
        "is yours to make, in writing, every round. Your grade is not just whether you win. It is whether "
        "you can run a sports business and explain why you made the calls you made."
    )

    # ---- 1. Season Scorecard ----
    doc.add_heading("1. The Season Scorecard — Your Grade", level=1)
    doc.add_paragraph(
        "100 points across five components. Ranking, Revenue and Fan Satisfaction are scored "
        f"relative to the rest of the league — 1st place earns full points, and every place below the one "
        f"above it costs a flat {RANK_STEP} point, not a fraction of the whole component spread evenly down "
        f"to zero. Finishing last still costs you real points relative to your classmates, but it does not "
        f"wipe out the entire component the way an even 1st-to-0 spread would."
    )
    add_table(doc, ["Component", "Points", "Question it answers", "How it's scored"], [
        ("Standings Rank", WEIGHTS["ranking"], "Did your team win?",
         f'1st = {WEIGHTS["ranking"]}, -{RANK_STEP} pt per place down (last of {config["n_teams"]} = {last_ranking_pts})'),
        ("Playoff Qualification", WEIGHTS["playoffs"], "Did you make the playoffs?",
         f'Flat: full {WEIGHTS["playoffs"]} pts for finishing in the top {config["playoff_teams"]}, 0 '
         f'otherwise — not tiered, since finishing 1st vs. {config["playoff_teams"]}th is already rewarded by Ranking'),
        ("Business Revenue", WEIGHTS["revenue"], "Did you run it as a business?",
         f'1st = {WEIGHTS["revenue"]}, -{RANK_STEP} pt per place down (last of {config["n_teams"]} = {last_revenue_pts}) '
         f'— ticket + sponsorship + national TV + local TV + jersey revenue'),
        ("Fan Satisfaction", WEIGHTS["fan_satisfaction"], "Do your fans love the club?",
         f'1st = {WEIGHTS["fan_satisfaction"]}, -{fan_rank_step(config):g} pt per place down (last of {config["n_teams"]} = {linear_rank_points(list(range(config["n_teams"])), WEIGHTS["fan_satisfaction"], fan_rank_step(config))[config["n_teams"] - 1]:g}) — final fan satisfaction on the Fan Dashboard'),
        ("Decision Rationale", WEIGHTS["rationale"], "Could you explain your calls?",
         f'Average grade on the written explanation you submit with your Weekly Lineup, as a % of {WEIGHTS["rationale"]}'),
    ])
    add_callout(doc,
        "A well-reasoned decision that loses to bad luck scores exactly as well, on Rationale, as one that "
        f"wins. A last-place team still earns {last_ranking_pts} of {WEIGHTS['ranking']} Ranking points and "
        f"{last_revenue_pts} of {WEIGHTS['revenue']} Revenue points just for being in the league, and a "
        "last-place team that runs a genuinely profitable franchise can still score well on Revenue. "
        "There is more than one way to earn a strong grade here."
    )
    doc.add_heading("Fan Satisfaction and Jersey Sales", level=2)
    doc.add_paragraph(
        "Both are on the Fan Dashboard and are rebuilt from the played matches after every round. Fan satisfaction "
        "(0-100, every club starts near 60) moves after every match: win +5, draw +1, loss -5; +/-1 per goal of margin "
        "(up to 3); a starting XI with more Star Power helps; at home, cheaper tickets and fuller stands help; 3 wins in a "
        "row +2, 3 losses in a row -3; and it drifts 20% of the way back toward 60 each match. Your replies to your own fans "
        "in the Fan Zone count too: each reply is rated -2 (rude) to +2 (respectful, answers what the fan said, honest and "
        "specific), an ignored post counts as -1, and that match's satisfaction moves by 2.5 x the average (all ignored "
        "-2.5, all excellent +5, all rude -5). The final value is ranked "
        "for the Fan Satisfaction points. Jersey sales ($85 each) come from your followers and how happy your fans are; "
        "stars, forwards and goal scorers sell the most. Jersey money is added to your cash and counts toward Business Revenue."
    )
    doc.add_heading("Worked Example", level=2)
    doc.add_paragraph(
        f'A team that wins the league ({WEIGHTS["ranking"]}/{WEIGHTS["ranking"]} — full ranking points), '
        f'qualifies for the playoffs by finishing top {config["playoff_teams"]} '
        f'({WEIGHTS["playoffs"]}/{WEIGHTS["playoffs"]}), finishes 3rd in league revenue out of '
        f'{config["n_teams"]} teams ({worked_revenue_pts} pts), 2nd in fan satisfaction ({worked_fan_pts} pts), and averages a strong rationale score '
        f'({worked_rationale_pts} of {WEIGHTS["rationale"]}) lands at '
        f'{WEIGHTS["ranking"]} + {WEIGHTS["playoffs"]} + {worked_revenue_pts} + {worked_fan_pts} + {worked_rationale_pts} = '
        f'{worked_total} out of 100.'
    )

    # ---- 2. Decision Rationale Rubric ----
    doc.add_heading("2. Decision Rationale Rubric", level=1)
    doc.add_paragraph(
        "Every round, your written rationale is scored against 4 criteria, 4 points each (16 possible; "
        "Business/Financial Reasoning is excluded on a plain lineup round with no trade/sponsorship attached, "
        "graded out of 12 instead). Your season average, as a percentage, becomes the 20-point Rationale "
        "component above."
    )
    add_table(doc, ["Criterion", "1 - Minimal", "2 - Developing", "3 - Proficient", "4 - Exemplary"], [
        ("Strategic Fit", "Unexplained or contradicts your own analysis", "Stated but the link to the opponent/roster is vague",
         "Clearly justified by a specific comparison", "Reflects a specific tactical read and anticipates a counter-response"),
        ("Use of Data", "No reference to ratings/stats/standings", "Mentions a stat without connecting it to the decision",
         "Cites specific ratings or standings/financial data", "Integrates multiple data points into one argument"),
        ("Business/Financial Reasoning", "No cap/budget/revenue consideration", "Acknowledges a cost without weighing it",
         "Weighs cost against benefit explicitly", "Frames it as a tradeoff among goals and states the priority"),
        ("Adaptability", "No reference to prior results", "Mentions a past result without changing the call",
         "Explicitly adjusts based on a prior outcome", "Names the signal, the lesson, and the causal link to this round"),
    ])
    doc.add_paragraph("Full descriptors: rubric/Decision_Rationale_Rubric.docx").runs[0].font.size = Pt(9)

    # ---- 3. League Structure ----
    doc.add_heading("3. League Structure", level=1)
    add_table(doc, ["Setting", "Value"], [
        ("Teams", f'{config["n_teams"]} (one per student — solo ownership, no co-owners)'),
        ("Roster size", f'{config["roster_size"]} players per team'),
        ("Starting budget", money(config["starting_budget"])),
        ("Salary cap", money(config["salary_cap"])),
        ("Sponsorship", f'{config.get("sponsorship_categories_required", 6)} categories, one brand each, mandatory — sponsors pay you'),
        ("Regular season", "Round-robin — every team plays every other team once"),
        ("Playoffs", f'Top {config["playoff_teams"]} teams by regular-season standings'),
    ])
    import render_rulebook as _rr
    _ct, _at = _rr._staff_tiers()
    doc.add_heading("Club Staff: Head Coach and Owner Assistant", level=2)
    for _t in _rr.STAFF_TEXT:
        doc.add_paragraph(_t)
    add_table(doc, ["Tier (coach / assistant)", "Coach salary", "Coach match edge", "Assistant salary", "Assistant Fan Satisfaction"], [
        (f'{_ct[k]["label"]} / {_at.get(k, {}).get("label", "")}', money(_ct[k]["salary"]), (f'+{round(_ct[k]["match_edge"] * 100)}% Attack & Defense' if _ct[k]["match_edge"] else "none"),
         money(_at.get(k, {}).get("salary", 0)), (f'+{_at.get(k, {}).get("fan_edge", 0)} per match' if _at.get(k, {}).get("fan_edge", 0) else "none")) for k in sorted(_ct)])
    doc.add_paragraph("6 coaches and 6 assistants in every tier. Salaries are paid once, at hiring.")

    # ---- 4. Player Ratings ----
    doc.add_heading("4. Player Ratings", level=1)
    doc.add_paragraph("Every player carries six ratings, 0-99 (the same convention as most sports video games):")
    add_table(doc, ["Rating", "What it measures"], [
        ("ATT", "Attack — finishing and creativity, the biggest input to scoring chances"),
        ("DEF", "Defense — tackling, positioning, shot-stopping"),
        ("PAC", "Pace — speed and recovery, a secondary contributor both ways"),
        ("PHY", "Physical — strength and stamina, a secondary contributor both ways"),
        ("OVR", "Overall — a quick-reference blend of the four above (NOT what the match engine uses directly)"),
        ("Star Power", "Marketability — deliberately independent of skill. Drives sponsorship eligibility and ticket demand."),
    ])
    doc.add_heading("Weekly Player Condition", level=2)
    doc.add_paragraph(
        "ATT and DEF above are a player's fixed BASE ratings — what actually goes into a match is scaled by "
        "that player's CONDITION for that specific round, redrawn every round for every player. A player who "
        "was excellent last week can be off this week, and vice versa — last week's lineup is not "
        "automatically this week's right call."
    )
    add_table(doc, ["Condition", "Multiplier", "Odds"], condition_tier_rows)
    doc.add_paragraph(
        "Condition is drawn once per player per round, from a fixed formula (your season seed + the round "
        "number + that player's ID) — not random in a way that can be gamed, and not knowable before the "
        "league office publishes it. It is published before that round's Weekly Lineup deadline, both on the "
        "live dashboard (each roster card shows a Condition badge per player) and as a standalone report "
        "(engine/generate_weekly_conditions.py) specifically so it's real information your starting XI and "
        "formation choice should account for, not a surprise revealed only in the result. A bench player in "
        "Excellent form can outperform a starter having a Poor week — reading the weekly report before you "
        "submit is part of the job."
    )
    doc.add_heading("Injuries", level=2)
    doc.add_paragraph(
        f"Every player who actually STARTS a match carries a {int(INJURY_CHANCE_PER_START*100)}% chance of "
        "picking up an injury that round — unlike the routine week-to-week Condition roll above, an injury "
        "is a CONSEQUENCE of playing, not a fresh dice roll every week, and it doesn't clear on its own "
        "until it runs its course."
    )
    add_table(doc, ["What", "Detail"], [
        ("Chance per start", f"{int(INJURY_CHANCE_PER_START*100)}%"),
        ("Duration", f"{INJURY_DURATION_RANGE[0]}-{INJURY_DURATION_RANGE[1]} rounds, randomly, once injured"),
        ("Effective multiplier while injured", f"{INJURED_MULTIPLIER:.2f}x"),
    ])
    doc.add_paragraph(
        'While injured, a player\'s Condition badge shows "Injured" (not one of the five routine tiers above) '
        "together with the round they come back (for example 'Injured · back Round 6') — visible on the dashboard and in the weekly report "
        "exactly like ordinary form, before you submit. An already-injured player who gets started anyway "
        "just keeps counting down; they cannot get newly hurt on top of an existing injury. Bench them, or "
        "play them at a real, known cost — that decision, and being able to see it coming, is the point."
    )
    import health
    doc.add_heading("5. Player Health Hub", level=1)
    doc.add_paragraph(
        f"From Round {health.START_ROUND}, owners can pay for treatment on the Player Health Hub page. Every "
        "treatment applies to the next round to be played and is paid from your team's cash on hand (shown on "
        "the Budget Dashboard). Spending reduces cash only; it does not reduce the Revenue component of the "
        "Season Scorecard."
    )
    add_table(doc, ["Treatment", "For", "Effect", "Cost"], [
        (t["label"], "Injured players" if t["kind"] == "injury" else "Healthy players", t["effect"], f"${t['cost']:,}")
        for t in health.CATALOG.values()
    ])
    doc.add_paragraph(
        f"Limit: {health.MAX_PER_ROUND} treatments per team per round, one per player. Condition cannot rise "
        "above Excellent. Requests are processed about every 30 minutes, and the weekly Player Condition report "
        "updates to show the effect before you submit your lineup. A request that fails a check (not enough "
        "cash, round already played, limit reached) is voided at no cost. Explain any treatment in that round's "
        "lineup rationale; it is scored under Business/Financial Reasoning."
    )
    doc.add_paragraph(
        "How to book: open the Player Health Hub page, choose your team, enter your team PIN, pick the player and "
        "the treatment, and submit. Book before you submit that round's Weekly Lineup, then check the Player "
        "Condition report to confirm the treatment took effect."
    )
    doc.add_paragraph(
        "Thinking like a general manager: treatment is an investment decision. Weigh the cost against what the "
        "player is worth to your result this round: a star forward back two rounds early in a tight playoff race "
        "is worth far more than a squad player in a match you are expected to win comfortably."
    )
    doc.add_heading("Weekly Training Plan", level=2)
    doc.add_paragraph(
        "On the Training Plan page (Lineup > Training Plan) each owner can set one team-wide week: a session for "
        "every day from MD+1 (the day after a match) to MD-1 (the day before the next one), plus a separate MD+1 "
        "choice for the reserves. Each day has its own menu of 8 to 10 sessions (22 in all), from rest, recovery, "
        "yoga and video work to heavy gym lifts, sprint intervals, small-sided games, pressing, build-up and "
        "transition drills, finishing, set pieces and pre-match activation. Some choices on each menu are traps, "
        "such as a hard session the day before the match. Reserves choose from five MD+1 sessions."
    )
    doc.add_paragraph(
        "The plan is optional. A saved plan applies from the next round to be played and carries over until you "
        "change it; a team with no plan trains a standard week (no edge, normal injury risk). A well-balanced week "
        "raises your team's attack and defense by up to +3% for the match; overloading close to match day costs "
        "sharpness, down to -2%. The week also sets your starters' chance of a new injury, from 0.8x normal for a "
        "well-recovered week up to 2x for a heavy one. The page's Coach's read shows what the staff like and what "
        "worries them as you plan. Your plan is private; explain it in your lineup rationale."
    )

    # ---- 5. The Draft ----
    doc.add_heading("6. The Draft", level=1)
    doc.add_paragraph("Before the season begins, every owner drafts a full roster from the shared player pool. Two hard rules apply:")
    add_bullets(doc, [
        f"Roster size is fixed at {config['roster_size']} players: 2 GK, 6 DF, 6 MF and 4 FW.",
        f"Total roster salary may never exceed the {money(config['salary_cap'])} salary cap — at draft time or afterward.",
    ])
    doc.add_paragraph("Undrafted players remain Free Agents, signable later in the season.")
    doc.add_heading("How the Draft Runs: Starter Pack + Live Draft", level=2)
    doc.add_paragraph(
        f"A full snake draft of {config['roster_size']} rounds would take hours, so every roster is half equal "
        "and half drafted live in class:"
    )
    _n = len(config["teams"])
    _sp_path = os.path.join(BASE, "data", "starter_packs.json")
    _total = json.load(open(_sp_path)).get("pick_number_total", "") if os.path.exists(_sp_path) else ""
    add_bullets(doc, [
        "Equal starter packs. Before Draft Day the league office gives every team the same 9-player starter pack "
        "(1 GK, 3 DF, 3 MF, 2 FW). Every pack has the same total rating and nearly the same salary. The best "
        "players at each position are kept out of the packs, so every star is in the live draft. Your pack is on "
        "your Draft Board (Home page and Live Draft page).",
        "Nine live rounds in class. You draft one player per round on the Live Draft page to fill your 9 empty "
        "slots (1 GK, 3 DF, 3 MF, 2 FW).",
        "Everyone picks at the same time. When the instructor opens a round, you have a few minutes to send up to "
        "5 ranked choices. You can change them until the timer ends.",
        "The pick order settles ties. When the round closes, the league office goes down that round's pick order. "
        "Each team gets its highest choice that is still free, fits an open position slot and keeps the payroll "
        "under the cap, with room left for the other open slots.",
        f"How the order is set. A computer lottery drawn from the season seed puts the teams in slots 1 to {_n}, and anyone can re-check it. Three pick orders repeat in a fixed cycle. Order A is the lottery order: slot 1 picks first. Order B is the same list started halfway down: slot {(_n + 3) // 2} picks first and slot {(_n + 1) // 2} picks last. Order C balances the other two: {_order_c_text(_n)} Rounds 1 to 3 use A, B, C; rounds 4 to 6 use B, C, A; rounds 7 to 9 use C, A, B. Each new block also moves the lottery list up {_n // 5} slots (slot {_n // 5 + 1} becomes slot 1), so 9 different teams pick first. {_order_sum_text(_n, _total)} Your pick in every round is on your Draft Board before Draft Day.",
        "Missed a round? The office uses your pre-draft Draft Board list, then an auto-pick of a mid-rated player "
        "at a position you need, never the best one left. Sending your own choices is always better.",
    ], numbered=True)

    # ---- 6. Weekly Operations ----
    doc.add_heading("7. Weekly Operations", level=1)
    doc.add_paragraph(
        "Every round, before the deadline, each owner submits a Weekly Lineup & Strategy form: formation, "
        "strategy, starting XI by name, and a 2-4 sentence rationale "
        "(graded — see the Decision Rationale Rubric above). Every submission must also include your team's "
        "4-digit PIN — a submission with a missing or incorrect PIN is rejected and treated as not "
        "submitted (see below), so a lineup can't be changed (by accident or on purpose) by anyone but that "
        "team's own owner."
    )
    doc.add_paragraph(
        "Check that round's Player Condition report first (see Player Ratings above) — it's published before "
        "the deadline specifically so your starting XI and formation choice can react to who's actually in "
        "form this week, not just who has the highest base rating."
    )
    doc.add_paragraph(
        "If you do not submit a complete Weekly Lineup — every field, including your decision rationale — by "
        "the deadline (or your submission is rejected for a wrong PIN), your team is penalized for that round "
        "and you earn no rationale credit."
    )

    # ---- 7. Formations & Strategy ----
    doc.add_heading("8. Formations & Strategy", level=1)
    add_table(doc, ["Formation", "GK", "DF", "MF", "FW"], [
        ("4-4-2", 1, 4, 4, 2), ("4-3-3", 1, 4, 3, 3), ("3-5-2", 1, 3, 5, 2),
        ("5-3-2", 1, 5, 3, 2), ("4-5-1", 1, 4, 5, 1),
    ])
    add_table(doc, ["Strategy", "Effect"], [
        ("Attacking", "ATT x1.08 / DEF x0.92"),
        ("Balanced", "no change"),
        ("Defensive", "ATT x0.92 / DEF x1.08"),
    ])

    # ---- 8. How Match Results Are Determined ----
    doc.add_heading("9. How Match Results Are Determined", level=1)
    doc.add_paragraph(
        "Results are not a coin flip, and not roster OVR alone — every result traces to the lineup, "
        "formation, and strategy you actually submitted:"
    )
    add_bullets(doc, [
        "Each starter's ATT/DEF is first scaled by their Weekly Player Condition for this round (see Player "
        "Ratings above), "
        "then your starting XI's (condition-adjusted) ATT/DEF become one Team Attack and one Team Defense "
        "score, weighted by formation.",
        "Your Strategy choice shifts that balance further.",
        "The home team gets a fixed +5% Attack bonus.",
        "Your weekly Training Plan (Section 5) moves your team's Attack and Defense by -2% to +3%.",
        "Your Head Coach's salary tier (Section 3) moves your team's Attack and Defense by +0% to +4%.",
        "Attack vs. opposing Defense produces an expected-goals (xG) number for each side — a big mismatch "
        "caps out rather than producing an unrealistic blowout.",
        "The actual score is drawn randomly around each side's xG — the deliberate \"luck\" every real match "
        "has. A stronger team is more likely to win, never guaranteed to.",
        "Every scored goal also carries a real minute, a goal type (Strike, Header, Corner Kick, Penalty "
        "Kick, or Free Kick), and a real scorer drawn from that team's actual starting XI — not just a final score.",
    ], numbered=True)
    doc.add_paragraph(
        "Every match's random draw is seeded from the season's fixed seed plus that exact matchup — any "
        "result can be independently re-verified after the fact, and nothing is adjustable after the fact by "
        "the league office."
    )

    # ---- 10. Ticket Sales & Attendance (text shared with the web rulebook) ----
    doc.add_heading(rulebook_app.TICKETS_TITLE, level=1)
    for x in rulebook_app.TICKETS_INTRO:
        doc.add_paragraph(x)
    add_table(doc, rulebook_app.TICKETS_TABLE_HEAD, rulebook_app.TICKETS_TABLE)
    for x in rulebook_app.TICKETS_AFTER:
        doc.add_paragraph(x)

    # ---- 10. Sponsorship ----
    doc.add_heading("11. Sponsorship Deals & Negotiation", level=1)
    n_categories = len(deals["sponsorship_categories"])
    doc.add_paragraph(
        f"Sponsors pay you — there is no cost to sign anything, matching how real sponsorship deals work. "
        f"Brands are grouped into {n_categories} categories (real clubs carry exactly one jersey sponsor, one "
        "kit manufacturer, one official airline — not an unlimited pile of deals), and every team MUST sign "
        "exactly one brand per category before the draft ends — this is mandatory, not optional. Multiple "
        "teams may hold the same brand (Nike sponsors many real clubs at once); the \"slots\" number on each "
        "brand is a league-wide cap, not an exclusivity lock."
    )
    doc.add_paragraph(
        f"On your turn (same turn-order format as the player draft, cycling through all {n_categories} "
        "categories), target an open brand in whichever category you're filling. Two separate things are on "
        "the table:"
    )
    doc.add_heading("Revenue", level=2)
    doc.add_paragraph(
        "Take the listed Base revenue exactly (guaranteed, zero risk), or Negotiate. Negotiating lands you "
        "anywhere from -10% to +10% of the brand's base revenue, set by your Negotiating Leverage (built from "
        "your roster's average Star Power, plus a standings bonus once the season starts): leverage 0 lands "
        "at -10%, leverage 50 lands exactly at base, leverage 100 lands at +10%. Negotiating is not risk-free "
        "the way taking Base is — a weak hand can genuinely land below base."
    )
    doc.add_paragraph(
        "The commission: whenever a negotiated deal lands away from base — in EITHER direction — that gap "
        "is ALSO credited as bonus revenue to whichever team's student played the sponsor rep in that "
        "negotiation. Land above base (good for the signing team) and the overage goes to the rep's team; "
        "talk the team down below base (good for the sponsor) and the savings goes to the rep's team "
        "instead. Landing exactly at base earns nobody a commission, since nothing was actually negotiated."
    )
    doc.add_paragraph(
        "AI Sponsor Rep: brands can also be negotiated one-on-one on the AI Sponsor Rep page. The same leverage "
        "rule sets how far each brand will go (a strong, data-backed pitch can add a little), the rep may walk "
        "away from owners who keep asking far more than it will pay, and no sponsor-rep commission is earned, "
        "since no student played the rep. Big brands choose contenders: Nike, Red Bull, Visa, Emirates, BMW "
        "and Samsung only negotiate with clubs at Negotiating Leverage 40+, and Adidas, Mastercard and Qatar "
        "Airways need 30+. With the AI rep, a clause request names the clause you want: one step looser than "
        "the brand's opening clause needs leverage 20+, two steps 50+, and strict to no clause 80+."
    )
    doc.add_heading("Clause", level=2)
    doc.add_paragraph(
        "A separate ask: push for a looser clause at Modest / Bold / Very Bold intensity, gated by the same "
        "leverage number. Ask beyond what your leverage supports and the brand walks away on the clause "
        "specifically — that costs you nothing on the revenue side, and you can simply not push the clause further."
    )
    for cat in deals["sponsorship_categories"]:
        doc.add_heading(cat["category"], level=3)
        add_table(doc, ["Brand", "Base Clause", "League-wide Slots"], [
            (b["name"], b["base_clause"], b["qty"]) for b in cat["brands"]
        ])
    doc.add_heading("What the Clause Actually Means", level=2)
    doc.add_paragraph(
        "The performance clause is not flavor text — it is real revenue at risk, and each clause level sets "
        f"its OWN rank threshold to keep the money. Checked ONCE, at the end of the season (Round "
        f'{ce["checkpoint_round"]}, the final round): if your team\'s FINAL rank misses that specific deal\'s '
        f"threshold, that deal claws back a flat {int(ce['penalty_pct']*100)}% of its revenue — the clause "
        "you negotiated sets how hard the bar is to clear, not how much you lose if you miss it:"
    )
    add_table(doc, ["Clause", "Required final rank", "Penalty if missed"], [
        ("Strict", f'Top {rt["strict"]}', f"{int(ce['penalty_pct']*100)}%"),
        ("Standard", f'Top {rt["standard"]}', f"{int(ce['penalty_pct']*100)}%"),
        ("Loose", f'Top {rt["loose"]}', f"{int(ce['penalty_pct']*100)}%"),
        ("None", "No requirement", "0%, ever"),
    ])
    doc.add_paragraph(
        "This is checked PER DEAL, off your one final rank — a team can clear a loose-clause deal's easy "
        "bar while missing a strict-clause deal's demanding one in the exact same season, whether those "
        "deals are both sponsors or one is a sponsor and the other your Local TV Deal (see TV / Broadcast "
        "Revenue below — Local TV deals carry a clause too, checked against this exact same table). A "
        "strict clause pays more up front for a real bet that you'll actually contend; a loose clause is "
        "the safer, lower-upside insurance policy. Checked exactly once, at season end — never applied "
        "twice to the same deal."
    )
    doc.add_paragraph(
        "Full live marketplace (open slots, who's signed what) and a negotiation simulator to rehearse your "
        "ask before your draft turn: see the separate Sponsorship Marketplace site."
    )

    # ---- 11. TV / Broadcast Revenue ----
    doc.add_heading("12. TV / Broadcast Revenue", level=1)
    doc.add_heading("League-Wide (National) TV Deal", level=2)
    doc.add_paragraph(f'Base: {money(tv["base_payment_per_team"])} per team.')
    doc.add_paragraph(f'Standings bonus: {tv["standings_bonus"]}')
    doc.add_paragraph(f'Star Power bonus: {tv["star_power_bonus"]}')
    doc.add_paragraph(f'Payout timing: {tv["midseason_split_timing"]}')
    doc.add_heading("Local TV Deals", level=2)
    doc.add_paragraph(ltv["description"])
    doc.add_paragraph(f'Market tiers: {ltv["market_tiers"]}')
    if ltv_deals:
        # Tier name + clause only, no dollar column -- same treatment as
        # the sponsorship brand table above. Real base rates are never
        # posted publicly; a network rep tells each team theirs face to face.
        add_table(doc, ["Market Tier", "Base Clause"], [
            (tier["tier"], tier["base_clause"]) for tier in ltv_deals["market_tiers"]
        ])
    doc.add_paragraph(f'Star Power modifier: {ltv["star_power_modifier"]}')
    doc.add_paragraph(f'Payout timing: {ltv["payout_timing"]}')
    doc.add_paragraph(ltv["salary_cap_note"])
    doc.add_heading("Local TV Rights Negotiation", level=2)
    doc.add_paragraph(ltv["negotiation"])
    doc.add_heading("Clause", level=2)
    doc.add_paragraph(
        "Exactly like Sponsorship, a Local TV Deal's clause is a separate ask from its rate: name the looser "
        "clause you want. One step looser than your market tier's base clause needs leverage 20+, two steps "
        "50+, and strict to no clause 80+. Asking never costs you revenue. See \"What the Clause Actually Means\" in the Sponsorship Deals & "
        f"Negotiation section above for the rank-threshold table — the same thresholds and the same {int(ce['penalty_pct']*100)}% penalty "
        "apply to a Local TV Deal's clause, checked once at season end off your one final rank."
    )

    # ---- 12. Trades ----
    doc.add_heading("13. Trades & Free Agency", level=1)
    doc.add_paragraph(f'Deadline: {tr["deadline"]}')
    doc.add_paragraph(f'How many players: {tr["player_limits"]}')
    doc.add_paragraph(f'Mandatory: {tr["voluntary"]}')
    doc.add_paragraph(f'Salary cap rule: {tr["salary_cap"]}')
    doc.add_paragraph(f'Cash considerations: {tr["cash_considerations"]}')
    doc.add_paragraph(f'Approval: {tr["approval"]}')
    doc.add_paragraph(f'Free-agent priority: {tr["free_agent_priority"]}')
    doc.add_heading("Owners' Meeting (Trade Day)", level=2)
    doc.add_paragraph(tr["mid_season_trade_day"])
    doc.add_paragraph(f'Owners\' Meeting (required): {tr["owners_meeting"]}')

    # ---- 13. Standings ----
    doc.add_heading("14. Standings", level=1)
    doc.add_paragraph("Win = 3 points, draw = 1 point, loss = 0 points. Ties broken first by goal difference, then total goals scored.")

    # ---- 14. Playoff Qualification ----
    doc.add_heading("15. Playoff Qualification", level=1)
    doc.add_paragraph(po["format"])
    add_table(doc, ["Stage", "Bonus"], [
        (f'Finish in the top {config["playoff_teams"]} of the final standings', money(qualification_bonus)),
    ])
    doc.add_paragraph(po["bonus_notes"])

    # ---- 16. Glossary ----
    doc.add_heading("16. Glossary", level=1)
    add_table(doc, ["Term", "Meaning"], [
        ("OVR", "Overall rating — a quick-reference blend of ATT/DEF/PAC/PHY"),
        ("ATT / DEF / PAC / PHY", "Attack / Defense / Pace / Physical — the four core skill ratings"),
        ("Star Power", "Marketability, independent of skill — drives sponsorship and attendance"),
        ("xG", "Expected goals — the engine's estimate before the random draw decides the actual score"),
        ("Salary cap", "The hard ceiling on total roster salary a team may carry"),
        ("Gate revenue", "Ticket sales revenue from a home match"),
        ("Free agent", "An undrafted player available for in-season signing"),
        ("Player Health Hub", "The page where owners pay for treatment: rehab to bring an injured player back sooner, or recovery to lift a healthy player's condition for the next round"),
        ("Rehab", "Paid treatment for an injured player that shortens the time out (Standard, Accelerated, or Elite Specialist Clinic)"),
        ("Medical spend", "Team cash spent on Health Hub treatments, shown on the Budget Dashboard"),
    ] + list(GLOSSARY_EXTRA))

    # ---- 17. The League App ----
    doc.add_heading("17. " + APP_TITLE, level=1)
    for h, paras, bullets in APP_SECTIONS:
        doc.add_heading(h, level=2)
        for para in paras:
            doc.add_paragraph(para)
        if bullets:
            add_bullets(doc, bullets)

    # ---- 18. Season Calendar ----
    if calendar:
        total_rounds = sum(len(d["rounds"]) for d in calendar["match_day_schedule"])
        doc.add_heading("18. Season Calendar", level=1)
        doc.add_paragraph(f'Draft Day: {calendar["draft_day"]}')
        doc.add_paragraph(f'Match days: {calendar["match_days"]}')
        doc.add_paragraph("Owners' Meetings (Trade Days, in class): " + ("; ".join(f'Session {m["session"]}: {m["date"]}' for m in calendar.get("owners_meetings", [])) or calendar["trade_day"]))
        doc.add_paragraph(f'Season ends: {calendar["season_end"]} (Round {total_rounds} of {total_rounds})')
        add_table(doc, ["Date", "Round(s)"], [
            (d["date"], f'Round {d["rounds"][0]}' if len(d["rounds"]) == 1
             else f'Rounds {d["rounds"][0]}-{d["rounds"][-1]}')
            for d in calendar["match_day_schedule"]
        ])

    return doc


if __name__ == "__main__":
    config = load_json("league_config.json")
    deals = load_json("deals.json")
    cal_path = os.path.join(BASE, "data", "season_calendar.json")
    calendar = load_json("season_calendar.json") if os.path.exists(cal_path) else None
    ltv_path = os.path.join(BASE, "data", "local_tv_deals.json")
    ltv_deals = load_json("local_tv_deals.json") if os.path.exists(ltv_path) else None
    doc = build(config, deals, calendar, ltv_deals)

    out_path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        BASE, f'{config["league_name"].replace(" ", "_").replace(".", "_")}_Rulebook.docx'
    )
    doc.save(out_path)
    print(f"Saved -> {out_path}")
