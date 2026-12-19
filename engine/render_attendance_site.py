"""
Renders attendance-site/index.html -- the standalone Attendance &
Ticket Sales page, same sibling pattern as sponsorship-site/index.html
and tv-site/index.html: a status page plus a client-side simulator that
mirrors engine/attendance.py's formula exactly.

Unlike Sponsorship and TV, there's no "deal" here to negotiate or
sign -- ticket price is a per-round choice every home team makes on the
Weekly Lineup form, so this page is pure formula explainer + simulator
+ cumulative ticket revenue standing, not a live marketplace of open
slots.

Reads data/team_finances.json for each team's ticket revenue booked so
far (all zero pre-season) and data/league_config.json for team names.

Run after any resolve_round.py call, then republish.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from site_nav import GH_BASE, NAV_CSS, render_nav
from attendance import CAPACITY, PRICE_TIERS, PRICE_EFFECT, BASE_RATE, FORM_WEIGHT, STAR_WEIGHT, MIN_RATE, MAX_RATE

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_json(name):
    with open(os.path.join(BASE, "data", name)) as f:
        return json.load(f)


def money(n):
    return f"${n:,}"


def short_money(n):
    if n >= 1_000_000:
        return f"${n/1_000_000:.2f}M"
    if n >= 1_000:
        return f"${n/1_000:.0f}K"
    return f"${n:,}"


def render_per_match(config, matches):
    """Team x round grid of ticket revenue earned in each match (home gate
    share or away cut), plus a full gate log. Built from the per-match
    "gate" that resolve_round.py stores on every match record."""
    name_by_id = {t["team_id"]: t["name"] for t in config["teams"]}
    gated = sorted([m for m in matches if "gate" in m], key=lambda m: (m.get("stage", "regular") != "regular", m["round"]))
    if not gated:
        return ('<p class="empty-note">No matches played yet &mdash; each team&rsquo;s ticket revenue for every match '
                'appears here automatically as soon as each round is played.</p>', "")

    cols = []
    for m in gated:
        key = (m["round"], m.get("stage", "regular"))
        if key not in cols:
            cols.append(key)
    col_label = lambda k: f"R{k[0]}" if k[1] == "regular" else f"{k[1][:2].upper()} R{k[0]}"
    cells = {}  # (team_id, col) -> (revenue, "H"/"A", match)
    for m in gated:
        key = (m["round"], m.get("stage", "regular"))
        g = m["gate"]
        cells[(m["home_id"], key)] = (g["home_revenue"], "H", m)
        cells[(m["away_id"], key)] = (g["away_revenue"], "A", m)

    totals = {t["team_id"]: sum(v[0] for (tid, _), v in cells.items() if tid == t["team_id"]) for t in config["teams"]}
    best = max(v[0] for v in cells.values()) if cells else 0
    head = "".join(f'<th class="num">{col_label(k)}</th>' for k in cols)
    rows = []
    for t in sorted(config["teams"], key=lambda t: -totals[t["team_id"]]):
        tid = t["team_id"]
        tds = []
        for k in cols:
            c = cells.get((tid, k))
            if not c:
                tds.append('<td class="num pm-none">&ndash;</td>')
                continue
            rev, ha, m = c
            opp = name_by_id.get(m["away_id"] if ha == "H" else m["home_id"], "")
            tier = pricing_label(m["gate"])
            tip = f'{"Home" if ha == "H" else "Away"} vs {opp} &middot; {tier} &middot; {m["gate"]["attendance"]:,} fans'
            cls = " pm-top" if rev and rev == best else ""
            tds.append(f'<td class="num pm-{ha}{cls}" title="{tip}">{money(rev)}<small>{ha}</small></td>')
        rows.append(f'<tr><td class="pm-team">{t["name"]}</td>{"".join(tds)}<td class="num pm-total">{money(totals[tid])}</td></tr>')
    grid = (f'<div class="pm-scroll"><table class="pm"><thead><tr><th>Team</th>{head}<th class="num">Total</th></tr></thead>'
            f'<tbody>{"".join(rows)}</tbody></table></div>'
            '<p class="pm-legend"><b>H</b> = home match (your share of your own gate) &middot; <b>A</b> = away match (your cut of the '
            'home team&rsquo;s gate) &middot; hover a cell for opponent, price tier, and attendance &middot; highlighted = best single-match haul</p>')

    log_rows = []
    for m in reversed(gated):
        g = m["gate"]
        rl = f'Round {m["round"]}' if m.get("stage", "regular") == "regular" else f'{m["stage"].title()} R{m["round"]}'
        if g["price_tier"]:
            log_rows.append(
                f'<tr><td>{rl}</td><td>{name_by_id.get(m["home_id"], "")}</td><td>{name_by_id.get(m["away_id"], "")}</td>'
                f'<td>{pricing_label(g)}</td><td class="num">{g["attendance"]:,} <small>({g["attendance_rate"]*100:.0f}%)</small></td>'
                f'<td class="num"><b>{money(g["revenue"])}</b></td><td class="num">{money(g["home_revenue"])}</td>'
                f'<td class="num">{money(g["away_revenue"])} <small>({g["away_share_rate"]*100:.1f}%)</small></td></tr>')
        else:
            log_rows.append(
                f'<tr><td>{rl}</td><td>{name_by_id.get(m["home_id"], "")}</td><td>{name_by_id.get(m["away_id"], "")}</td>'
                f'<td colspan="3" class="pm-none">no ticket price submitted</td>'
                f'<td class="num">{money(g["home_revenue"])}</td><td class="num">{money(g["away_revenue"])}</td></tr>')
    log = (f'<div class="pm-scroll"><table><thead><tr><th>Round</th><th>Home</th><th>Away</th><th>Pricing</th>'
           f'<th class="num">Attendance</th><th class="num">Total Gate</th><th class="num">Home Share</th><th class="num">Away Cut</th></tr></thead>'
           f'<tbody>{"".join(log_rows)}</tbody></table></div>')
    return grid, log


def pricing_label(g):
    """Short description of how a gate was priced: a ticket plan (spring
    2027 seat sections), a missing plan, or an old Budget/Standard/Premium tier."""
    if g.get("no_plan"):
        return "No ticket plan &mdash; gate to visitor"
    if g.get("sections"):
        return f'GA ${g["price"]} &middot; Group {g["plan"]["group"]}% off &middot; Club ${g["sections"]["club"]["price"]} &middot; Suite ${g["sections"]["suites"]["price"]:,}'
    if g.get("price_tier"):
        return f'{g["price_tier"]} (${g["price"]})'
    return "no price set"


def render(config, finances, matches=None):
    owner_by_id = {t["team_id"]: t.get("owner", "") for t in config["teams"]}
    name_by_id = {t["team_id"]: t["name"] for t in config["teams"]}
    per_match_grid, gate_log = render_per_match(config, matches or [])
    gate_log_section = ("""<section>
    <div class="section-head">
      <h2>Match Gate Log</h2>
      <span class="section-note">every match&rsquo;s attendance and how the gate was split, newest first</span>
    </div>
    """ + gate_log + "\n  </section>") if gate_log else ""

    team_rows = []
    for t in sorted(config["teams"], key=lambda t: t["team_id"]):
        tid = t["team_id"]
        rec = finances["teams"].get(str(tid), {})
        revenue = rec.get("ticket_revenue", 0)
        owner = owner_by_id.get(tid, "")
        label = t["name"] + (f" ({owner})" if owner else "")
        team_rows.append(f'<tr><td>{label}</td><td class="num">{money(revenue)}</td></tr>')
    team_rows_html = "".join(team_rows)

    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Attendance &amp; Ticket Sales</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@600;700;800&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600&family=IBM+Plex+Mono:wght@400;500;600&display=swap">
<style>
:root{{
  --paper:#eef2ea; --ink:#16201a; --muted:#5b6b5e; --line:#d6decd;
  --accent:#b8811f; --accent-ink:#3a2a08; --pitch:#2f5233; --pitch-ink:#eef2ea;
  --navy:#223a5e; --navy-ink:#eef2ea; --surface:#f7f9f4;
  --win:#2f7a4f; --loss:#b4472f; --draw:#a5791f;
  --shadow: 0 1px 2px rgba(22,32,26,.06), 0 4px 14px rgba(22,32,26,.05);
}}
@media (prefers-color-scheme: dark){{
  :root:not([data-theme="light"]){{
    --paper:#111611; --ink:#e7ece1; --muted:#93a091; --line:#2a352a;
    --accent:#d9a44a; --accent-ink:#1c1404; --pitch:#4c7a52; --pitch-ink:#0d130e;
    --navy:#4a6693; --navy-ink:#0d130e; --surface:#171d17;
    --win:#4fae76; --loss:#e07a5c; --draw:#d1a13e;
    --shadow: 0 1px 2px rgba(0,0,0,.3), 0 4px 18px rgba(0,0,0,.35);
  }}
}}
:root[data-theme="dark"]{{
    --paper:#111611; --ink:#e7ece1; --muted:#93a091; --line:#2a352a;
    --accent:#d9a44a; --accent-ink:#1c1404; --pitch:#4c7a52; --pitch-ink:#0d130e;
    --navy:#4a6693; --navy-ink:#0d130e; --surface:#171d17;
    --win:#4fae76; --loss:#e07a5c; --draw:#d1a13e;
    --shadow: 0 1px 2px rgba(0,0,0,.3), 0 4px 18px rgba(0,0,0,.35);
}}
*{{box-sizing:border-box;}}
body{{margin:0;background:var(--paper);color:var(--ink);font-family:"Source Serif 4",Georgia,serif;line-height:1.5;}}
.mono{{font-family:"IBM Plex Mono",ui-monospace,monospace;}}
h1,h2,h3{{font-family:"Big Shoulders Display",sans-serif;text-transform:uppercase;letter-spacing:.02em;text-wrap:balance;margin:0;}}
.num{{font-variant-numeric:tabular-nums;text-align:right;}}

.masthead{{background:var(--pitch);color:var(--pitch-ink);padding:28px clamp(16px,4vw,48px);}}
.masthead-inner{{max-width:1180px;margin:0 auto;}}
.masthead h1{{font-size:clamp(26px,4vw,38px);font-weight:800;}}
.masthead p{{font-family:"IBM Plex Mono",monospace;font-size:12.5px;opacity:.85;margin:6px 0 0;letter-spacing:.03em;}}

.wrap{{max-width:1180px;margin:0 auto;padding:28px clamp(16px,4vw,48px) 70px;}}
section{{margin-bottom:36px;}}
.section-head{{display:flex;justify-content:space-between;align-items:baseline;border-bottom:2px solid var(--ink);padding-bottom:6px;margin-bottom:16px;}}
.section-head h2{{font-size:21px;}}
.section-note{{font-family:"IBM Plex Mono",monospace;font-size:12px;color:var(--muted);}}

.how-it-works{{background:var(--surface);border:1px solid var(--line);border-radius:4px;box-shadow:var(--shadow);padding:18px 22px;}}
.how-it-works ul{{margin:8px 0 0;padding-left:20px;}}
.how-it-works li{{margin-bottom:6px;}}
.ticket-cta{{background:var(--paper);border:1px solid var(--accent);border-radius:4px;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin:0 0 16px;}}
.ticket-cta-btn{{flex-shrink:0;font-family:"IBM Plex Mono",monospace;font-size:12px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;background:var(--accent);color:var(--accent-ink);border-radius:3px;padding:8px 14px;text-decoration:none;white-space:nowrap;}}
.ticket-cta-btn:hover{{opacity:.85;}}
.asks-grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-top:14px;}}
.ask-chip{{background:var(--paper);border:1px solid var(--line);border-radius:3px;padding:8px 12px;font-size:13px;}}
.ask-chip b{{display:block;font-family:"IBM Plex Mono",monospace;font-size:11px;color:var(--accent);text-transform:uppercase;letter-spacing:.04em;margin-bottom:3px;}}

table{{width:100%;border-collapse:collapse;font-size:13.5px;background:var(--surface);border:1px solid var(--line);border-radius:3px;box-shadow:var(--shadow);margin-bottom:16px;}}
thead th{{background:var(--navy);color:var(--navy-ink);text-align:left;padding:9px 10px;font-family:"IBM Plex Mono",monospace;font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;}}
thead th.num{{text-align:right;}}
tbody td{{padding:7px 10px;border-top:1px solid var(--line);}}

.sim{{background:var(--surface);border:1px solid var(--line);border-radius:4px;box-shadow:var(--shadow);padding:20px 22px;}}
.sim-grid{{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px;}}
@media (max-width:640px){{.sim-grid{{grid-template-columns:1fr;}}}}
.field label{{display:block;font-family:"IBM Plex Mono",monospace;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);margin-bottom:5px;}}
.field select, .field input[type=range]{{width:100%;}}
select{{font-family:"Source Serif 4",serif;font-size:14px;background:var(--paper);color:var(--ink);border:1px solid var(--line);border-radius:2px;padding:6px 8px;}}
input[type=range]{{accent-color:var(--accent);}}
.sim-readout{{display:flex;gap:16px;flex-wrap:wrap;margin-bottom:14px;font-family:"IBM Plex Mono",monospace;font-size:13px;}}
.sim-readout .stat{{background:var(--paper);border:1px solid var(--line);border-radius:3px;padding:8px 14px;}}
.sim-readout .stat b{{display:block;font-size:20px;font-family:"Big Shoulders Display",sans-serif;}}
.pitch-meter{{height:22px;border-radius:11px;background:var(--paper);border:1px solid var(--line);overflow:hidden;margin-bottom:16px;position:relative;}}
.pitch-meter-fill{{height:100%;background:var(--accent);transition:width .15s ease;}}
.pitch-meter-label{{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-family:"IBM Plex Mono",monospace;font-size:11px;font-weight:600;color:var(--ink);mix-blend-mode:difference;}}

.pm-scroll{{overflow-x:auto;margin-bottom:10px;}}
.pm{{min-width:640px;}} .pm td,.pm th{{white-space:nowrap;}}
.pm td.pm-team{{font-weight:600;}}
.pm td small{{display:inline-block;margin-left:4px;font-family:"IBM Plex Mono",monospace;font-size:9.5px;color:var(--muted);}}
.pm td.pm-H{{background:color-mix(in srgb,var(--win) 9%,transparent);}}
.pm td.pm-top{{background:color-mix(in srgb,var(--accent) 28%,transparent);font-weight:700;}}
.pm td.pm-total{{font-weight:700;background:color-mix(in srgb,var(--navy) 10%,transparent);}}
.pm-none{{color:var(--muted);}}
.pm-legend{{font-family:"IBM Plex Mono",monospace;font-size:11.5px;color:var(--muted);margin:4px 0 0;}}
.empty-note{{background:var(--surface);border:1px dashed var(--line);border-radius:4px;padding:14px 16px;color:var(--muted);font-family:"IBM Plex Mono",monospace;font-size:13px;}}
td small{{color:var(--muted);font-family:"IBM Plex Mono",monospace;font-size:10.5px;}}

footer{{max-width:1180px;margin:0 auto;padding:0 clamp(16px,4vw,48px) 50px;color:var(--muted);font-size:12px;font-family:"IBM Plex Mono",monospace;}}
{NAV_CSS}
</style>
</head>
<body>
{render_nav("attendance")}
<div class="masthead">
  <div class="masthead-inner">
    <h1>Attendance &amp; Ticket Sales</h1>
    <p>{config["league_name"]} &middot; ticket revenue for every team and every match</p>
  </div>
</div>

<div class="wrap">
  <section>
    <p class="ticket-cta">Ticket prices are set on the <strong>Tickets</strong> page: one ticket plan for each home match,
    with prices for General Admission, Group Seating, Club Seats and Suites and a live revenue estimate.
    This page reports what every team has earned. <a href="{GH_BASE}/tickets/" class="ticket-cta-btn">Go to Tickets &rarr;</a></p>
  </section>

  <section>
    <div class="section-head">
      <h2>Ticket Revenue by Team</h2>
      <span class="section-note">live: booked as each home round is resolved</span>
    </div>
    <table>
      <thead><tr><th>Team</th><th class="num">Ticket Revenue Booked</th></tr></thead>
      <tbody>{team_rows_html}</tbody>
    </table>
  </section>

  <section>
    <div class="section-head">
      <h2>Ticket Revenue by Match</h2>
      <span class="section-note">what each team earned in every match &middot; updates after each round</span>
    </div>
    {per_match_grid}
  </section>

  {gate_log_section}

</div>

<footer>{config["league_name"]} &middot; ticket revenue report &mdash; prices are set on the Tickets page</footer>

</body>
</html>'''


if __name__ == "__main__":
    config = load_json("league_config.json")
    finances = load_json("team_finances.json")
    matches = load_json("matches.json")
    html = render(config, finances, matches)
    out_dir = os.path.join(BASE, "attendance-site")
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, "index.html")
    with open(out_path, "w") as f:
        f.write(html)
    print(f"Rendered -> {out_path}")
