"""
Rulebook text for the league app (menus, Dashboard, Data, Win Predictions,
Betting Odds, Analysis Lab). Shared by engine/render_rulebook.py (web) and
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
        "Menus and links open in the same tab, except the AU Soccer League logo and the Lineup menu (Weekly "
        "Lineup, Tickets), which open a new window, and links to other websites, which open a new tab. Unsent form "
        "entries are kept if you leave, close or reload the page, except your PIN.",
    ], []),
    ("The menus", [], [
        "Home (My Team): your record, next match and lineup deadline, form, revenue and League news "
        "(latest results, trades and sponsorship signings).",
        "Lineup: Weekly Lineup (rename your team, your draft board, and the Weekly Lineup & Strategy form) "
        "and Tickets (your ticket plan for each home match; see Ticket Sales & Attendance). The lineup form "
        "tells you when a round is a home match.",
        "Dashboard: standings with the playoff qualification line, every front office's roster and salary "
        "cap, and the formations, strategy and money rules on one page.",
        "League: League Hub, Table & Results, Fan Zone (fan posts and photos after every match), Schedule, Match Replay (a 2D animated replay of every match: "
        "real lineups, score and goal minutes; the play between goals is illustrative), Player Stats, "
        "Scouting Report, Draft Board, Attendance (ticket revenue report), this Rulebook and the Match Engine walkthrough.",
        "Market: Sponsorship, TV Rights, Trade Center, Player Health Hub and Budget.",
        "AI: AI Coach, AI Sponsor Rep and AI TV Rep.",
        "Data: Data Dashboard, Win Predictions, Betting Odds and the Analysis Lab (below).",
    ]),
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
    ("Analysis Lab", [
        "Download the league data as a spreadsheet (CSV, opens in Excel or Google Sheets) and run your own "
        "models in the browser. Three datasets: Team match log (one row per team per match), Players, and "
        "Team season totals, filterable by team, round, venue or position. A data dictionary explains every "
        "variable.",
        "Build a model by choosing an outcome (Y) and one or more predictors (X). Linear regression (OLS) "
        "reports coefficients, standard errors, p-values, 95% confidence intervals, R-squared, adjusted "
        "R-squared and the F test; logistic regression (for a 0/1 outcome such as win) reports odds ratios, "
        "pseudo R-squared and accuracy. Text variables such as formation and strategy become dummy variables "
        "automatically. A correlation matrix, charts and a plain-English summary come with every model, and "
        "results can be downloaded.",
        "You can use any of these numbers as evidence in your decision rationale (Section 2).",
    ], []),
]

GLOSSARY_EXTRA = [
    ("Win probability", "The model's chance of a home win, draw or away win, from expected goals and a Poisson scoreline model"),
    ("Moneyline", "A bet on the match result (home win, draw or away win), shown in American odds"),
    ("Spread", "A goal handicap: the favorite must win by more than the line (for example -1.5) to cover"),
    ("Total (over/under)", "A line on the combined goals scored by both teams"),
    ("Implied probability", "1 divided by the decimal odds: the chance a price suggests, including the sportsbook margin"),
    ("Vig (margin)", "The sportsbook's built-in edge: both sides of a line add up to more than 100%"),
    ("Regression", "A model of how an outcome (Y) changes with one or more predictors (X)"),
    ("R-squared", "The share of the variation in Y that a linear model explains (0 to 1)"),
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
