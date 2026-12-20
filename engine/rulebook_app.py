"""
Rulebook text for the league app (menus, Dashboard, Data, Win Predictions,
Betting Odds). Shared by engine/render_rulebook.py (web) and
engine/render_rulebook_docx.py (Word) so both say exactly the same thing.
Plain text only: each renderer escapes/format it itself.
"""

APP_TITLE = "The League App: Menus, Data & Betting Odds"

# (subheading, [paragraphs], [bullets])
APP_SECTIONS = [
    ("Signing in and installing", [
        "Open My Team (the Home tab) and sign in with your team and your 4-digit team PIN to see your team's "
        "page. Never share your PIN.",
        "On a phone you can install the league as an app (Add to Home Screen, or Install app in Chrome). "
        "Menus and links open in the same tab, except the AU Soccer League logo, which opens My Team in a new "
        "window, and links to other websites, which open a new tab. Unsent form "
        "entries are kept if you leave, close or reload the page, except your PIN.",
    ], []),
    ("The menus", [], [
        "Home (My Team): your record, next match and lineup deadline, form, revenue and League news "
        "(latest results, trades and sponsorship signings).",
        "Dashboard: standings with the playoff qualification line, every front office's roster and salary "
        "cap, and the formations, strategy and money rules on one page.",
        "Lineup: Weekly Lineup (rename your team, your draft board, and the Weekly Lineup & Strategy form), "
        "Tickets (your ticket plan for each home match; see Ticket Sales & Attendance), Training Plan (your "
        "team's weekly training week; see Player Health Hub) and Head Coach (talk "
        "with your coach before every lineup; see Your Head Coach). The lineup form tells you when a round is "
        "a home match.",
        "League: League Hub, Table & Results, Fan Zone (fan posts and photos after every match; owners must reply on the page to every post by their own club's fans before the next round is played), Schedule, 3D Match Broadcast (a 3D game replay of every played match with TV-style camera angles, "
        "about 2 minutes each), Match Replay (a 2D animated replay of every match: "
        "real lineups, score and goal minutes; the play between goals is illustrative), Player Stats, "
        "Scouting Report, Draft Board, Attendance (ticket revenue report), this Rulebook and the Match Engine walkthrough.",
        "Market: Sponsorship, TV Rights, Trade Center, Owners' Meeting, Player Health Hub and Budget.",
        "AI: Head Coach (also under Lineup), AI Sponsor Rep and AI TV Rep.",
        "Data: Data Dashboard, Win Predictions and Betting Odds (below).",
    ]),
    ("Your Head Coach", [
        "Every club has its own head coach, with a name, a background, a coaching philosophy (and a "
        "preferred formation), and a personality. Open Lineup > Head Coach and sign in to talk with your coach: "
        "ask about your form, your squad, your next opponent or the business side. Your coach answers in "
        "character, gives an opinion and may push back, but the lineup is always your call, and your coach "
        "will not write your decision rationale for you.",
        "Required every round: before you submit a Weekly Lineup, talk with your Head Coach about that round "
        "(at least one message of 20 characters or more, sent after the previous round was played). The lineup "
        "form stays locked (formation, strategy, lineup, rationale and Submit) until that meeting is done, "
        "then it unlocks by itself when you come back to the Lineup page. One meeting counts for the whole "
        "team (owner or GM), and each round needs a new one. Use the meeting to test your plan, then write "
        "the rationale in your own words.",
        "Your coach's mood runs from Furious (-3) to Delighted (+3) and has two parts, both shown on the Head "
        "Coach page. Recent results: your last 3 league matches, +1 for each win and -1 for each loss (at most "
        "+2 or -2). How you treat your coach: respect and backing can raise it, while rudeness, blame or threats "
        "lower it (at most +2 or -2, and at most one step up or down per round, so chatting more does not help). "
        "Flattery alone does not count.",
        "Mood affects matches a little: a Delighted coach adds 2% to your team's attack and defense, and a "
        "Furious coach takes 2% away. Each step of mood is worth about 0.67%.",
    ], []),
    ("Data Dashboard", [
        "Charts built from the league's public results, updated automatically after every round: league "
        "averages (goals per match, home win and draw rates, attendance), any team's numbers against the "
        "league average, points by round, the points table, attack vs defense, results vs the model "
        "(actual points minus the points the lineups were expected to earn), a player lookup with ratings "
        "against the position average, top scorers, salary vs overall rating, and points per game by "
        "formation and by strategy.",
    ], []),
    ("Win Predictions", [
        "The chance of a home win, draw or away win for every match in the next round, plus a head-to-head "
        "predictor for any two teams with the most likely scores. Predictions use the match engine's own "
        "formula (Section 9): each team's best healthy XI in the formation and strategy it used last, turned "
        "into expected goals and then into every possible scoreline. Actual lineups, weekly condition and "
        "luck will move the result. A chart shows how accurate the model has been so far.",
    ], []),
    ("Betting Odds", [
        "Sportsbook-style lines for every game of the season, priced from the same model. Upcoming rounds use "
        "each team's current best XI; finished rounds show the lines from the actual starting XIs and mark the "
        "winning side of each line. Odds can be shown in American (+150 / -120) or decimal (2.50) format.",
        "Betting Odds is for analysis and class discussion only. Nothing is wagered, no money or points change "
        "hands, and the odds do not affect match results or your Season Scorecard.",
    ], [
        "Moneyline: pick the result after 90 minutes: home win, draw or away win. +250 means a $100 stake "
        "would win $250; -150 means a $150 stake would win $100.",
        "Spread: the favorite gives a goal handicap. -1.5 covers only by winning by 2 or more; +1.5 covers by "
        "winning, drawing or losing by just 1. Bigger mismatches get bigger lines (-2.5, -3.5).",
        "Total: over or under the posted number of goals (for example 3.5), both teams combined. Each game gets "
        "the line closest to a 50/50 split.",
        "Implied probability = 1 / decimal odds. Both sides of a line add up to more than 100%; the extra is "
        "the sportsbook's margin (the vig): about 6% on the moneyline and 4.5% on spread and total.",
    ]),
]

GLOSSARY_EXTRA = [
    ("Win probability", "The model's chance of a home win, draw or away win, from expected goals and a Poisson scoreline model"),
    ("Moneyline", "A bet on the match result (home win, draw or away win), shown in American odds"),
    ("Spread", "A goal handicap: the favorite must win by more than the line (for example -1.5) to cover"),
    ("Total (over/under)", "A line on the combined goals scored by both teams"),
    ("Implied probability", "1 divided by the decimal odds: the chance a price suggests, including the sportsbook margin"),
    ("Vig (margin)", "The sportsbook's built-in edge: both sides of a line add up to more than 100%"),
]


# ---- Ticket Sales & Attendance (rulebook section 10), shared by web + Word ----
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.dirname(__file__))
import attendance as _A

_S = _A.SECTIONS
_D = _A.DEFAULT_PLAN
TICKETS_TITLE = "10. Ticket Sales & Attendance"
TICKETS_INTRO = [
    f"Every home match, you submit a ticket plan on the Tickets page (in the Lineup menu, right after Weekly Lineup). "
    f"The stadium holds {_A.CAPACITY:,} people in four sections, and you set a price for each one. You can plan "
    f"ahead for any upcoming home match and change a plan until that round is played. Tap a section on the "
    f"seat chart to set its price; the chart and a live estimate show how many seats your plan should sell "
    f"and what it will earn.",
]
TICKETS_TABLE_HEAD = ["Section", "Seats", "You set", "Who buys and what they care about"]
TICKETS_TABLE = [
    ("General Admission", f"{_S['ga']['seats']:,}", f"Price, ${_S['ga']['min']}-${_S['ga']['max']}",
     "Everyday fans. Price, recent form and Star Power. A higher price sells fewer seats."),
    ("Group Seating", f"{_S['group']['seats']:,}", f"Discount off GA, 0-{_S['group']['max']}%",
     "Schools, youth clubs and companies. They book ahead, so the discount matters far more than form."),
    ("Club Seats", f"{_S['club']['seats']:,}", f"Price, ${_S['club']['min']}-${_S['club']['max']}",
     "Fans who want the best view and food. Star Power most of all, then form."),
    ("Suites", f"{_S['suites']['seats']} suites x {_A.SUITE_GUESTS} guests", f"Price per suite, ${_S['suites']['min']:,}-${_S['suites']['max']:,}",
     "Companies hosting clients. Star Power and form."),
]
TICKETS_AFTER = [
    "Each section has its own buyers, so the best price is different in each one. Demand rises when your team "
    "is winning (your last 3 matches) and when your starting XI has high Star Power. A hot team can charge more. "
    "A struggling team may earn more with lower prices. There is no single right answer: read your own market "
    "every home match.",
    "Group Seating is priced as a discount off your General Admission price, so raising the GA price also raises "
    "the group price.",
    f"No plan, no gate. A home team that submits its lineup but no ticket plan earns $0 from that match. The gate "
    f"is sold at the default prices (GA ${_D['ga']}, no group discount, Club ${_D['club']}, Suites "
    f"${_D['suites']:,}) and the whole amount is paid to the visiting team.",
    f"Away gate share: the away team does not set prices, but it earns a cut of the home team's gate, "
    f"{round(_A.AWAY_SHARE_MIN*100)}% to {round(_A.AWAY_SHARE_MAX*100)}%, scaled by the away team's own recent form "
    f"and starting-XI Star Power. The home side keeps the rest.",
    "Explain your pricing in that round's lineup rationale; it is scored under Business/Financial Reasoning. "
    "The Attendance page reports every team's ticket revenue and every match's gate.",
]
