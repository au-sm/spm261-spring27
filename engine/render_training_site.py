"""
Renders training-site/index.html -- the Weekly Training Plan page: the
session menu, the day-by-day planner (assets/training.js, which saves to
backend.gs type "training_plan"), a live coach read of the week, the rules,
and which teams have a plan on file. Rules and effects live in
engine/training.py; this page only displays them. Other teams' plans are
never shown here.
"""
import json
import os
import sys
from html import escape

sys.path.insert(0, os.path.dirname(__file__))
from site_nav import NAV_CSS, render_nav
import training

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_json(name, default=None):
    path = os.path.join(BASE, "data", name)
    if not os.path.exists(path):
        return default
    with open(path) as f:
        return json.load(f)


def render(config, n_rounds, plans):
    next_round = config.get("current_round", 0) + 1
    open_now = next_round <= n_rounds
    teams = sorted(config["teams"], key=lambda t: int(t["team_id"]))
    data = {"next_round": next_round, "open": open_now, "days": training.DAYS,
            "sessions": training.SESSIONS, "reserves": training.RESERVE_SESSIONS,
            "day_options": training.DAY_OPTIONS, "legacy": training.LEGACY,
            "teams": {str(t["team_id"]): {"name": t["name"]} for t in teams}}

    offered = {k: [off for key, _lab, off in training.DAYS if k in training.DAY_OPTIONS[key]]
               for k in training.SESSIONS}
    session_rows = "".join(
        f'<tr><td><b>{escape(s["label"])}</b></td><td>{escape(s["detail"])}</td>'
        f'<td class="mono">{", ".join(offered[k])}</td>'
        f'<td class="num mono">{s["load"]}</td></tr>'
        for k, s in sorted(training.SESSIONS.items(), key=lambda kv: (kv[1]["load"], kv[1]["label"])))
    reserve_rows = "".join(
        f'<li><b>{escape(s["label"])}</b>: {escape(s["detail"])}</li>' for s in training.RESERVE_SESSIONS.values())

    team_rows = []
    for t in teams:
        row = training.plan_for(t["team_id"], next_round, plans)
        status = (f'Plan on file (since Round {row["from_round"]})' if row else 'Standard week (no plan)')
        team_rows.append(f'<tr><td>{escape(t["name"])}</td><td>{status}</td></tr>')

    if open_now:
        status = (f'Plans saved now apply from <b>Round {next_round}</b> and carry over to every later round '
                  f'until you change them. No plan means a standard week: no edge, normal injury risk.')
    else:
        status = 'The regular season is over.'

    day_rows = "".join(
        f'<div class="tn-day"><div class="tn-day-lab"><span class="mono">{off}</span>{escape(lab)}'
        f'{" &middot; starters" if key == "md_p1" else ""}</div>'
        f'<select id="tn-{key}" data-day="{key}"></select><div class="tn-bar"><i id="tn-bar-{key}"></i></div></div>'
        + ('<div class="tn-day"><div class="tn-day-lab"><span class="mono">MD+1</span>Day after the match &middot; reserves</div>'
           '<select id="tn-reserves"></select><div class="tn-bar"></div></div>' if key == "md_p1" else "")
        for key, lab, off in training.DAYS)
    day_rows += ('<div class="tn-day tn-md"><div class="tn-day-lab"><span class="mono">MD</span>Match day</div>'
                 '<div class="tn-md-text">Morning activation walk, pre-game meal about 3.5 hours before, '
                 'arrive about 100 minutes before kickoff.</div><div></div></div>')

    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Training Plan</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@600;700;800&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600&family=IBM+Plex+Mono:wght@400;500;600&display=swap">
<style>
:root{{
  --paper:#eef2ea; --ink:#16201a; --muted:#5b6b5e; --line:#d6decd;
  --navy:#223a5e; --navy-ink:#eef2ea; --surface:#f7f9f4; --tr:#3d5a8a; --bad:#b4472f; --good:#2f7a4f; --warn:#a5791f;
  --shadow: 0 1px 2px rgba(22,32,26,.06), 0 4px 14px rgba(22,32,26,.05);
}}
@media (prefers-color-scheme: dark){{
  :root:not([data-theme="light"]){{
    --paper:#111611; --ink:#e7ece1; --muted:#93a091; --line:#2a352a;
    --navy:#4a6693; --navy-ink:#0d130e; --surface:#171d17; --tr:#7d9fd6; --bad:#e07a5c; --good:#4fae76; --warn:#d1a13e;
    --shadow: 0 1px 2px rgba(0,0,0,.3), 0 4px 18px rgba(0,0,0,.35);
  }}
}}
:root[data-theme="dark"]{{
    --paper:#111611; --ink:#e7ece1; --muted:#93a091; --line:#2a352a;
    --navy:#4a6693; --navy-ink:#0d130e; --surface:#171d17; --tr:#7d9fd6; --bad:#e07a5c; --good:#4fae76; --warn:#d1a13e;
    --shadow: 0 1px 2px rgba(0,0,0,.3), 0 4px 18px rgba(0,0,0,.35);
}}
*{{box-sizing:border-box;}}
body{{margin:0;background:var(--paper);color:var(--ink);font-family:"Source Serif 4",Georgia,serif;line-height:1.5;}}
.mono{{font-family:"IBM Plex Mono",ui-monospace,monospace;}}
h1,h2,h3{{font-family:"Big Shoulders Display",sans-serif;text-transform:uppercase;letter-spacing:.02em;margin:0;}}
.num{{font-variant-numeric:tabular-nums;text-align:right;}}
.masthead{{background:var(--navy);color:#fff;padding:28px clamp(16px,4vw,48px);}}
.masthead-inner{{max-width:1180px;margin:0 auto;}}
.masthead h1{{font-size:clamp(26px,4vw,38px);font-weight:800;}}
.masthead p{{font-family:"IBM Plex Mono",monospace;font-size:12.5px;opacity:.9;margin:6px 0 0;}}
.wrap{{max-width:1180px;margin:0 auto;padding:28px clamp(16px,4vw,48px) 70px;}}
section{{margin-bottom:34px;}}
.section-head{{border-bottom:2px solid var(--ink);padding-bottom:6px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:8px;}}
.section-head h2{{font-size:21px;}}
.note{{font-family:"IBM Plex Mono",monospace;font-size:12px;color:var(--muted);}}
.status{{background:var(--surface);border:1px solid var(--line);border-left:5px solid var(--tr);border-radius:4px;padding:12px 16px;box-shadow:var(--shadow);margin-bottom:18px;}}
.grid{{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:18px;align-items:start;}}
@media (max-width:860px){{.grid{{grid-template-columns:1fr;}}}}
.card{{background:var(--surface);border:1px solid var(--line);border-radius:4px;box-shadow:var(--shadow);padding:16px 18px;}}
.card h3{{margin-bottom:8px;}}
ul.rules{{margin:0;padding-left:20px;}} ul.rules li{{margin-bottom:6px;}}
table{{width:100%;border-collapse:collapse;font-size:13px;background:var(--surface);border:1px solid var(--line);box-shadow:var(--shadow);}}
thead th{{background:var(--navy);color:var(--navy-ink);text-align:left;padding:8px;font-family:"IBM Plex Mono",monospace;font-size:10px;letter-spacing:.04em;text-transform:uppercase;white-space:nowrap;}}
thead th.num{{text-align:right;}}
tbody td{{padding:7px 8px;border-top:1px solid var(--line);vertical-align:top;}}
.table-scroll{{overflow-x:auto;}}
label{{display:block;font-family:"IBM Plex Mono",monospace;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);margin:10px 0 4px;}}
select,input{{width:100%;padding:9px 10px;font-size:15px;border:1px solid var(--line);border-radius:4px;background:var(--paper);color:var(--ink);font-family:inherit;}}
.tn-days{{margin-top:12px;border-top:1px solid var(--line);}}
.tn-day{{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr) 60px;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line);}}
.tn-day-lab{{font-size:14px;}}
.tn-day-lab .mono{{display:inline-block;min-width:48px;font-weight:600;color:var(--tr);margin-right:6px;}}
.tn-day select{{padding:7px 8px;font-size:14px;}}
.tn-bar{{height:8px;background:var(--line);border-radius:4px;overflow:hidden;}}
.tn-bar i{{display:block;height:100%;width:0;background:var(--tr);border-radius:4px;transition:width .2s;}}
.tn-md .tn-md-text{{font-size:13px;color:var(--muted);}}
@media (max-width:520px){{.tn-day{{grid-template-columns:1fr 46px;}} .tn-day-lab{{grid-column:1/-1;}}}}
.tn-actions{{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px;}}
button{{background:var(--tr);color:#fff;border:0;border-radius:4px;padding:11px 18px;font-size:15px;font-weight:600;cursor:pointer;}}
button.ghost{{background:transparent;color:var(--tr);border:1px solid var(--tr);}}
button:disabled{{opacity:.5;cursor:not-allowed;}}
.tn-msg{{margin-top:10px;font-size:14px;}} .tn-msg.ok{{color:var(--good);}} .tn-msg.err{{color:var(--bad);}}
.tn-grade{{font-family:"Big Shoulders Display",sans-serif;font-size:30px;font-weight:800;text-transform:uppercase;}}
.tn-grade.g-Excellent,.tn-grade.g-Good{{color:var(--good);}} .tn-grade.g-Fair{{color:var(--warn);}} .tn-grade.g-Risky{{color:var(--bad);}}
.tn-load{{font-family:"IBM Plex Mono",monospace;font-size:12px;color:var(--muted);}}
.tn-list{{list-style:none;margin:8px 0 0;padding:0;font-size:14px;}}
.tn-list li{{padding:3px 0 3px 22px;position:relative;}}
.tn-list li::before{{position:absolute;left:0;font-weight:700;}}
.tn-list .ok::before{{content:"\\2713";color:var(--good);}}
.tn-list .bad::before{{content:"!";color:var(--bad);left:5px;}}
footer{{max-width:1180px;margin:0 auto;padding:0 clamp(16px,4vw,48px) 50px;color:var(--muted);font-size:12px;font-family:"IBM Plex Mono",monospace;}}
{NAV_CSS}
</style>
</head>
<body>
{render_nav("training")}
<header class="masthead"><div class="masthead-inner">
  <h1>Weekly Training Plan</h1>
  <p>{escape(config["league_name"])} &middot; plan your squad's week from match day to match day</p>
</div></header>
<div class="wrap">
  <div class="status">{status}</div>

  <section class="grid">
    <div class="card">
      <h3>Plan your week</h3>
      <p class="sub-backend-warning" hidden>Backend not configured &mdash; saving is disabled.</p>
      <label for="tn-team">Team</label><select id="tn-team"></select>
      <label for="tn-pin">Team PIN</label><input id="tn-pin" type="password" inputmode="numeric" autocomplete="off">
      <div class="tn-days">{day_rows}</div>
      <div class="tn-actions">
        <button id="tn-save" type="button">Save plan from Round {next_round}</button>
        <button id="tn-load" class="ghost" type="button">Load my saved plan</button>
      </div>
      <div class="tn-msg" id="tn-msg"></div>
    </div>
    <div class="card" aria-live="polite">
      <h3>Coach&rsquo;s read</h3>
      <div class="tn-grade" id="tn-grade">&mdash;</div>
      <div class="tn-load" id="tn-loadtxt"></div>
      <ul class="tn-list" id="tn-read"></ul>
    </div>
  </section>

  <section>
    <div class="section-head"><h2>Session menu</h2><span class="note">load = how hard the day is on the starters (0&ndash;5). Each day offers its own menu, and not every choice on a menu is a good one.</span></div>
    <div class="table-scroll"><table>
      <thead><tr><th>Session</th><th>Typical activities</th><th>Offered on</th><th class="num">Load</th></tr></thead>
      <tbody>{session_rows}</tbody>
    </table></div>
    <p class="note" style="margin-top:10px">Reserves on MD+1 (players who did not start):</p>
    <ul class="rules">{reserve_rows}</ul>
  </section>

  <section class="card">
    <h3>Rules</h3>
    <ul class="rules">
      <li>One plan per team: a session for each day from <b>MD+1</b> (the day after a match) to <b>MD-1</b> (the day before the next one), plus a separate MD+1 choice for the reserves.</li>
      <li>The plan is <b>optional</b>. A saved plan applies from the next round to be played and <b>carries over</b> to every later round until you save a new one.</li>
      <li>A well-balanced week gives your team up to <b>+3%</b> attack and defense for the match. Overloading close to match day costs sharpness (down to <b>-2%</b>).</li>
      <li>The week also sets your starters&rsquo; <b>injury risk</b>: from <b>0.8&times;</b> normal for a well-recovered week up to <b>2&times;</b> for a heavy one.</li>
      <li>The Coach&rsquo;s read updates as you plan. It shows what the staff like and what worries them, not the exact numbers.</li>
      <li>Your plan is private: other teams only see whether you have one on file. Explain your training choices in your lineup rationale.</li>
    </ul>
  </section>

  <section>
    <div class="section-head"><h2>Plans on file</h2><span class="note">for Round {next_round}</span></div>
    <div class="table-scroll"><table>
      <thead><tr><th>Team</th><th>Training</th></tr></thead>
      <tbody>{"".join(team_rows)}</tbody>
    </table></div>
  </section>
</div>
<footer>{escape(config["league_name"])} &middot; Training Plan &mdash; rules in engine/training.py</footer>
<script>const TN_DATA = {json.dumps(data)};</script>
<script src="../assets/config.js"></script>
<script src="../assets/training.js"></script>
</body>
</html>'''


if __name__ == "__main__":
    config = load_json("league_config.json")
    html = render(config, len(load_json("schedule.json", [])), training.load_plans())
    out_dir = os.path.join(BASE, "training-site")
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, "index.html"), "w") as f:
        f.write(html)
    print(f"Rendered -> {os.path.join(out_dir, 'index.html')}")
