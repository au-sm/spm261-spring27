"""
Renders fans-site/index.html -- the Fan Dashboard: fan satisfaction, fan
sentiment (six emotions), social media followers and jersey sales by player
and by team. Numbers come from engine/fan_metrics.py  and update after every played round.
The charts are drawn in the browser by assets/fans.js from the JSON below.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from site_nav import NAV_CSS, render_nav, BASE_PATH, APP_VERSION
import render_dashboard
import fan_metrics

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_json(name, default=None):
    path = os.path.join(BASE, "data", name)
    if not os.path.exists(path):
        return default
    with open(path) as f:
        return json.load(f)


def render(config, data):
    n = len(data["rounds"])
    status = (f"After {n} matchday{'s' if n != 1 else ''}" if n
              else "Season not started &mdash; every club shows its starting fan base until Round 1 is played")
    payload = json.dumps(data, separators=(",", ":")).replace("</", "<\\/")
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Fan Dashboard &middot; {config["league_name"]}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@600;700;800&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600&family=IBM+Plex+Mono:wght@400;500;600&display=swap">
<link rel="stylesheet" href="{BASE_PATH}assets/fans.css?v={APP_VERSION}">
<style>
{NAV_CSS}
</style></head>
<body>
{render_nav("fans")}
<div class="masthead"><div class="masthead-inner"><h1>Fan Dashboard</h1>
<p>{config["league_name"]} &middot; fan satisfaction, sentiment, social media and jersey sales &middot; updated after every round</p></div></div>
<main class="wrap viz-root" id="fans">
<div class="topbar"><span class="status">{status}</span>
<label class="pick">Club <select id="fd-team"></select></label></div>
<section class="tiles" id="fd-tiles" aria-live="polite"></section>

<section class="card"><h2>Fan satisfaction</h2><p class="lede">0&ndash;100 after every match. Your final satisfaction rank is worth 10 points of your Season Scorecard. Wins, goals, star players, fair ticket prices and full stands raise it; losses and losing streaks lower it. How the owner answers fans in the Fan Zone moves it too: good replies raise it, ignored or rude replies lower it.</p>
<div class="grid2"><div><h3 id="fd-sat-t">Satisfaction by round</h3><div class="chart" id="fd-sat"></div></div>
<div><h3>All clubs, latest</h3><div class="bars" id="fd-sat-all"></div></div></div>
<details><summary>Show as a table</summary><div id="fd-sat-tab"></div></details></section>

<section class="card"><h2>Fan sentiment</h2><p class="lede">How fans felt after each club's latest match: the share of six emotions, from the result, the score, the form and whether it was an upset.</p>
<div class="legend" id="fd-emo-leg"></div>
<div id="fd-emo"></div>
<h3 id="fd-emo-t2">Your club's mood by round</h3><div id="fd-emo-trend"></div>
<details><summary>Show as a table</summary><div id="fd-emo-tab"></div></details></section>

<section class="card"><h2>Social media followers</h2><p class="lede">Total followers across Instagram, TikTok and X. Every match adds followers; wins, goals, star players and happy fans add more.</p>
<div class="grid2"><div><h3 id="fd-fol-t">Followers by round</h3><div class="chart" id="fd-fol"></div><div id="fd-plat"></div></div>
<div><h3>All clubs, latest</h3><div class="bars" id="fd-fol-all"></div></div></div>
<details><summary>Show as a table</summary><div id="fd-fol-tab"></div></details></section>

<section class="card"><h2>Jersey sales</h2><p class="lede">Replica jerseys sold this season (${data["jersey_price"]} each). The money goes into your cash and counts as revenue. Clubs with more followers and happier fans sell more; stars, forwards and goal scorers sell the most.</p>
<div class="grid2"><div><h3>Top 10 players in the league</h3><div class="bars players" id="fd-jer-top"></div></div>
<div><h3>Clubs compared</h3><div class="bars" id="fd-jer-team"></div></div></div>
<h3 id="fd-jer-t3">Your club, by player</h3><div class="table-scroll" id="fd-jer-club"></div></section>

<p class="note">Jersey sales count as merchandise revenue and fan satisfaction is part of the Season Scorecard: see the Rulebook. Every number is rebuilt from the played matches after every round.</p>
</main>
<script>window.FANS = {payload};</script>
<script src="{BASE_PATH}assets/fans.js?v={APP_VERSION}"></script>
</body></html>'''


if __name__ == "__main__":
    config = load_json("league_config.json")
    players = render_dashboard.load_players()
    matches = load_json("matches.json", [])
    data = fan_metrics.compute(config, players, matches)
    out_dir = os.path.join(BASE, "fans-site")
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, "index.html"), "w") as f:
        f.write(render(config, data))
    print(f"Rendered -> {out_dir}/index.html")
