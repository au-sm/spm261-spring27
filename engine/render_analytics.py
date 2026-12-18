"""
Renders analytics/index.html -- the Data Analysis page (Dashboard,
Predictions, Analysis Lab) -- and data/analytics.json (the same data, for
anyone who wants the raw file).

Everything is recomputed from scratch on each run from public league data:
players.csv, league_config.json, schedule.json, matches.json,
condition_history.json and team_finances.json. The page's charts and the
regression tool run in the browser (assets/analytics.js) on this data.

PRIVACY: the public data deliberately leaves out who submitted a lineup,
any forfeit flags/reasons (forfeits must look like ordinary results on
every public page) and the Health Hub investment multiplier (hidden from
students). Lineup ratings below therefore use the starting XI and the
weekly condition only, never the health edge.

PREDICTIONS use the match engine's own formula (simulate.py):
  team Attack/Defense from the XI -> +5% home attack -> xG via
  expected_goals() -> independent Poisson scorelines -> P(home win/draw/away win).
  For upcoming fixtures each team's XI is its best available XI (highest
  OVR per slot, injured players left out) in the formation and strategy it
  used most recently (4-4-2 Balanced before Round 1).
"""
import json
import math
import os
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from site_nav import NAV_CSS, render_nav, APP_VERSION, BASE_PATH  # noqa: E402
import render_dashboard  # noqa: E402
from simulate import FORMATIONS, HOME_ADVANTAGE, team_ratings, expected_goals  # noqa: E402
from player_condition import TIERS  # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GOAL_TYPES = ["Strike", "Header", "Corner Kick", "Penalty Kick", "Free Kick"]
COND_MULT = {label: mult for label, mult, _w in TIERS}
COND_MULT["Injured"] = 0.55


def load_json(name, default=None):
    path = os.path.join(BASE, "data", name)
    if not os.path.exists(path):
        return default
    with open(path) as f:
        return json.load(f)


def _poisson_pmf(lam, k):
    return math.exp(-lam) * lam ** k / math.factorial(k)


def outcome_probs(h_xg, a_xg, max_goals=10):
    ph = [_poisson_pmf(h_xg, k) for k in range(max_goals + 1)]
    pa = [_poisson_pmf(a_xg, k) for k in range(max_goals + 1)]
    win = draw = loss = 0.0
    for i, x in enumerate(ph):
        for j, y in enumerate(pa):
            p = x * y
            if i > j:
                win += p
            elif i == j:
                draw += p
            else:
                loss += p
    s = win + draw + loss
    return win / s, draw / s, loss / s


def market_probs(h_xg, a_xg, max_goals=10):
    """Fair (no-margin) probabilities for the betting-odds board: 1X2,
    goal spread, over/under total goals, both teams to score -- same Poisson model."""
    ph = [_poisson_pmf(h_xg, k) for k in range(max_goals + 1)]
    pa = [_poisson_pmf(a_xg, k) for k in range(max_goals + 1)]
    out = {"p_home": 0.0, "p_draw": 0.0, "p_away": 0.0, "p_btts": 0.0}
    tot = 0.0
    for i, x in enumerate(ph):
        for j, y in enumerate(pa):
            p = x * y
            tot += p
            out["p_home" if i > j else "p_draw" if i == j else "p_away"] += p
            if i and j:
                out["p_btts"] += p
    # goal spread: the favourite gives L goals (half lines, so no pushes);
    # pick the line whose cover chance is closest to 50/50, like a sportsbook
    diff = {}
    for i, x in enumerate(ph):
        for j, y in enumerate(pa):
            diff[i - j] = diff.get(i - j, 0) + x * y / tot
    fav = "home" if out["p_home"] >= out["p_away"] else "away"
    sign = 1 if fav == "home" else -1
    best = None
    for L in (1.5, 2.5, 3.5):  # -0.5 would just repeat the moneyline
        cover = sum(p for d, p in diff.items() if sign * d > L)
        if best is None or abs(cover - 0.5) < abs(best[1] - 0.5):
            best = (L, cover)
    res = {k: round(v / tot, 4) for k, v in out.items()}
    res.update({"spread_fav": fav, "spread_line": best[0], "p_fav_cover": round(best[1], 4)})
    # total: the half-goal line closest to 50/50 over/under
    tot_d = {}
    for i, x in enumerate(ph):
        for j, y in enumerate(pa):
            tot_d[i + j] = tot_d.get(i + j, 0) + x * y / tot
    tb = None
    for T in (1.5, 2.5, 3.5, 4.5, 5.5, 6.5):
        po = sum(p for g, p in tot_d.items() if g > T)
        if tb is None or abs(po - 0.5) < abs(tb[1] - 0.5):
            tb = (T, po)
    res.update({"total_line": tb[0], "p_over": round(tb[1], 4)})
    return res


def lineup_from_ids(ids, by_id, formation):
    """Group a recorded starting XI by position; None if it doesn't fit the formation."""
    lineup = {"GK": [], "DF": [], "MF": [], "FW": []}
    for pid in ids:
        p = by_id.get(str(pid))
        if p:
            lineup[p["position"]].append(p)
    counts = FORMATIONS.get(formation)
    if not counts or any(len(lineup[k]) != n for k, n in counts.items()):
        return None
    return lineup


def best_xi(roster, formation, injured=()):
    counts = FORMATIONS[formation]
    lineup = {}
    for pos, n in counts.items():
        pool = sorted([p for p in roster if p["position"] == pos and str(p["player_id"]) not in injured],
                      key=lambda p: -p["ovr"])
        if len(pool) < n:  # not enough healthy players: fall back to everyone
            pool = sorted([p for p in roster if p["position"] == pos], key=lambda p: -p["ovr"])
        if len(pool) < n:
            return None
        lineup[pos] = pool[:n]
    return lineup


def xi_profile(lineup):
    ps = [p for pos in ("GK", "DF", "MF", "FW") for p in lineup.get(pos, [])]
    n = len(ps) or 1
    return {
        "xi_avg_ovr": round(sum(p["ovr"] for p in ps) / n, 2),
        "xi_avg_age": round(sum(p["age"] for p in ps) / n, 2),
        "xi_star_power": round(sum(p["star_power"] for p in ps) / n, 2),
        "xi_payroll_m": round(sum(p["salary"] for p in ps) / 1e6, 3),
    }


def build():
    config = load_json("league_config.json")
    players = render_dashboard.load_players()
    matches = [m for m in (load_json("matches.json", []) or []) if m.get("stage", "regular") == "regular"]
    schedule = load_json("schedule.json", []) or []
    cond_hist = load_json("condition_history.json", {}) or {}
    injuries = load_json("player_injuries.json", {}) or {}
    fin = (load_json("team_finances.json", {}) or {}).get("teams", {})

    teams = sorted(config["teams"], key=lambda t: t["team_id"])
    tname = {t["team_id"]: t["name"] for t in teams}
    by_id = {str(p["player_id"]): p for p in players}
    rosters = {t["team_id"]: [p for p in players if str(p.get("team_id", "")).strip() not in ("", "None")
                              and int(p["team_id"]) == t["team_id"]] for t in teams}

    # ---------- players ----------
    pstats = {pid: {"starts": 0, "goals": 0, "clean_sheets": 0, "goals_against": 0, **{t: 0 for t in GOAL_TYPES}}
              for pid in by_id}
    for m in matches:
        for side, ga in (("home", m["away_goals"]), ("away", m["home_goals"])):
            for pid in m.get(f"{side}_starters", []) or []:
                s = pstats.get(str(pid))
                if s is None:
                    continue
                s["starts"] += 1
                if by_id[str(pid)]["position"] == "GK":
                    s["goals_against"] += ga
                    if ga == 0:
                        s["clean_sheets"] += 1
        for ev in m.get("goal_events", []) or []:
            s = pstats.get(str(ev.get("scorer_id")))
            if s is None:
                continue
            s["goals"] += 1
            if ev.get("type") in GOAL_TYPES:
                s[ev["type"]] += 1

    player_rows = []
    for p in players:
        pid = str(p["player_id"])
        tid = p.get("team_id")
        tid = int(tid) if str(tid).strip() not in ("", "None") else None
        s = pstats[pid]
        player_rows.append({
            "player_id": int(pid), "name": p["name"], "team": tname.get(tid, "Free agent") if tid is not None else "Free agent",
            "team_id": tid, "position": p["position"], "age": p["age"], "att": p["att"], "def": p["def"],
            "pace": p["pace"], "phy": p["phy"], "ovr": p["ovr"], "star_power": p["star_power"],
            "salary_m": round(p["salary"] / 1e6, 3), "starts": s["starts"], "goals": s["goals"],
            "goals_per_start": round(s["goals"] / s["starts"], 3) if s["starts"] else 0,
            "clean_sheets": s["clean_sheets"] if p["position"] == "GK" else None,
            "goals_against": s["goals_against"] if p["position"] == "GK" else None,
            "strike_goals": s["Strike"], "header_goals": s["Header"],
            "set_piece_goals": s["Corner Kick"] + s["Free Kick"] + s["Penalty Kick"],
        })

    # ---------- team match log ----------
    log = []
    last_setup = {}
    for m in sorted(matches, key=lambda m: m["round"]):
        rnd = m["round"]
        conds = {pid: COND_MULT.get(lbl, 1.0) for pid, lbl in (cond_hist.get(str(rnd)) or {}).items()}
        conds_int = {}
        for pid, mult in conds.items():
            try:
                conds_int[int(pid)] = mult
                conds_int[str(pid)] = mult
            except ValueError:
                pass
        side_info = {}
        for side in ("home", "away"):
            form, strat = m.get(f"{side}_formation") or "4-4-2", m.get(f"{side}_strategy") or "Balanced"
            lu = lineup_from_ids(m.get(f"{side}_starters", []) or [], by_id, form)
            if lu:
                atk, dfn, _ = team_ratings(lu, form, strat, conds_int or None)
                prof = xi_profile(lu)
            else:
                atk = dfn = None
                prof = {"xi_avg_ovr": None, "xi_avg_age": None, "xi_star_power": None, "xi_payroll_m": None}
            side_info[side] = (form, strat, atk, dfn, prof)
            last_setup[m[f"{side}_id"]] = (form, strat)
        (hf, hs, ha, hd, hp), (af, as_, aa, ad, ap) = side_info["home"], side_info["away"]
        if None not in (ha, hd, aa, ad):
            ha_adj = ha * HOME_ADVANTAGE
            hxg, axg = expected_goals(ha_adj, ad), expected_goals(aa, hd)
            pw, pd, pl = outcome_probs(hxg, axg)
        else:
            ha_adj = hxg = axg = pw = pd = pl = None
        gate = m.get("gate") or {}
        for side in ("home", "away"):
            home = side == "home"
            me, op = (m["home_id"], m["away_id"]) if home else (m["away_id"], m["home_id"])
            gf, ga = (m["home_goals"], m["away_goals"]) if home else (m["away_goals"], m["home_goals"])
            form, strat, atk, dfn, prof = side_info[side]
            oform, ostrat, oatk, odfn, _ = side_info["away" if home else "home"]
            if home and atk is not None:
                atk = ha_adj
            if not home and oatk is not None:
                oatk = ha_adj
            r = lambda v, d=2: round(v, d) if v is not None else None
            res = "W" if gf > ga else ("D" if gf == ga else "L")
            log.append({
                "round": rnd, "team": tname.get(me, str(me)), "team_id": me, "opponent": tname.get(op, str(op)),
                "home": 1 if home else 0, "formation": form, "strategy": strat,
                "opp_formation": oform, "opp_strategy": ostrat,
                **prof,
                "attack": r(atk), "defense": r(dfn), "opp_attack": r(oatk), "opp_defense": r(odfn),
                # from the rounded values, so attack_edge = attack - opp_defense exactly
                "attack_edge": round(r(atk) - r(odfn), 2) if None not in (atk, odfn) else None,
                "model_xg": r(hxg if home else axg), "model_xg_against": r(axg if home else hxg),
                "model_win_prob": r(pw if home else pl, 3) if pw is not None else None,
                "model_draw_prob": r(pd, 3) if pd is not None else None,
                "goals_for": gf, "goals_against": ga, "goal_diff": gf - ga,
                "result": res, "win": 1 if res == "W" else 0, "points": {"W": 3, "D": 1, "L": 0}[res],
                "attendance": gate.get("attendance") if home else None,
                "ticket_price": gate.get("price") if home else None,
                "gate_revenue_m": round(gate["revenue"] / 1e6, 3) if home and gate.get("revenue") is not None else None,
            })

    # ---------- team season ----------
    season = []
    for t in teams:
        tid = t["team_id"]
        rows = [x for x in log if x["team_id"] == tid]
        n = len(rows)
        w = sum(x["result"] == "W" for x in rows)
        d = sum(x["result"] == "D" for x in rows)
        gf = sum(x["goals_for"] for x in rows)
        ga = sum(x["goals_against"] for x in rows)
        xg = [x["model_xg"] for x in rows if x["model_xg"] is not None]
        xga = [x["model_xg_against"] for x in rows if x["model_xg_against"] is not None]
        xpts = [3 * x["model_win_prob"] + x["model_draw_prob"] for x in rows if x["model_win_prob"] is not None]
        att = [x["attendance"] for x in rows if x["attendance"] is not None]
        ros = rosters[t["team_id"]]
        f = fin.get(str(tid), {})
        rev = {k: (f.get(k) or 0) for k in ("ticket_revenue", "sponsorship_revenue", "tv_revenue", "local_tv_revenue")}
        season.append({
            "team": t["name"], "team_id": tid, "played": n, "wins": w, "draws": d, "losses": n - w - d,
            "goals_for": gf, "goals_against": ga, "goal_diff": gf - ga, "points": 3 * w + d,
            "points_per_game": round((3 * w + d) / n, 3) if n else None,
            "goals_for_per_game": round(gf / n, 3) if n else None,
            "goals_against_per_game": round(ga / n, 3) if n else None,
            "avg_model_xg": round(sum(xg) / len(xg), 3) if xg else None,
            "avg_model_xg_against": round(sum(xga) / len(xga), 3) if xga else None,
            "expected_points": round(sum(xpts), 2) if xpts else None,
            "roster_size": len(ros),
            "roster_avg_ovr": round(sum(p["ovr"] for p in ros) / len(ros), 2) if ros else None,
            "payroll_m": round(sum(p["salary"] for p in ros) / 1e6, 3) if ros else None,
            "avg_home_attendance": round(sum(att) / len(att)) if att else None,
            "ticket_revenue_m": round(rev["ticket_revenue"] / 1e6, 3),
            "sponsorship_revenue_m": round(rev["sponsorship_revenue"] / 1e6, 3),
            "tv_revenue_m": round((rev["tv_revenue"] + rev["local_tv_revenue"]) / 1e6, 3),
            "total_revenue_m": round(sum(rev.values()) / 1e6, 3),
        })

    # ---------- strength + predictions ----------
    played_rounds = sorted({m["round"] for m in matches})
    last = played_rounds[-1] if played_rounds else 0
    upcoming = (last or 0) + 1
    injured = ({str(k) for k, v in injuries.items() if isinstance(v, (int, float)) and v >= upcoming}
               if isinstance(injuries, dict) else set())
    strength = []
    for t in teams:
        form, strat = last_setup.get(t["team_id"], ("4-4-2", "Balanced"))
        lu = best_xi(rosters[t["team_id"]], form, injured)
        if lu:
            atk, dfn, _ = team_ratings(lu, form, strat)
            strength.append({"team_id": t["team_id"], "team": t["name"], "formation": form, "strategy": strat,
                             "attack": round(atk, 2), "defense": round(dfn, 2)})
        else:
            strength.append({"team_id": t["team_id"], "team": t["name"], "formation": form, "strategy": strat,
                             "attack": None, "defense": None})
    st = {s["team_id"]: s for s in strength}
    next_round = next((r for r in schedule if r["round"] > last), None)
    fixtures = []
    if next_round:
        for fx in next_round["fixtures"]:
            h, a = st.get(fx["home_id"]), st.get(fx["away_id"])
            row = {"home": tname.get(fx["home_id"]), "away": tname.get(fx["away_id"]),
                   "home_id": fx["home_id"], "away_id": fx["away_id"]}
            if h and a and None not in (h["attack"], h["defense"], a["attack"], a["defense"]):
                hxg = expected_goals(h["attack"] * HOME_ADVANTAGE, a["defense"])
                axg = expected_goals(a["attack"], h["defense"])
                pw, pd, pl = outcome_probs(hxg, axg)
                row.update({"home_xg": round(hxg, 2), "away_xg": round(axg, 2),
                            "p_home": round(pw, 3), "p_draw": round(pd, 3), "p_away": round(pl, 3)})
            fixtures.append(row)

    # ---------- betting odds board: every game of the season ----------
    # played rounds: priced from the actual starting XIs (the closing line);
    # upcoming rounds: priced from each team's current best XI
    odds_rounds = []
    played_set = set(played_rounds)
    sched_rounds = sorted({r["round"] for r in schedule} | played_set)
    for rnd in sched_rounds:
        games = []
        if rnd in played_set:
            for x in log:
                if x["round"] != rnd or not x["home"]:
                    continue
                g = {"home": x["team"], "away": x["opponent"], "home_id": x["team_id"],
                     "home_goals": x["goals_for"], "away_goals": x["goals_against"]}
                if x["model_xg"] is not None:
                    g.update({"home_xg": x["model_xg"], "away_xg": x["model_xg_against"],
                              **market_probs(x["model_xg"], x["model_xg_against"])})
                games.append(g)
        else:
            sr = next((r for r in schedule if r["round"] == rnd), None)
            for fx in (sr or {}).get("fixtures", []):
                h, a = st.get(fx["home_id"]), st.get(fx["away_id"])
                g = {"home": tname.get(fx["home_id"]), "away": tname.get(fx["away_id"]), "home_id": fx["home_id"]}
                if h and a and None not in (h["attack"], h["defense"], a["attack"], a["defense"]):
                    hxg = expected_goals(h["attack"] * HOME_ADVANTAGE, a["defense"])
                    axg = expected_goals(a["attack"], h["defense"])
                    g.update({"home_xg": round(hxg, 2), "away_xg": round(axg, 2), **market_probs(hxg, axg)})
                games.append(g)
        odds_rounds.append({"round": rnd, "played": rnd in played_set, "games": games})

    return {
        "league_name": config.get("league_name", "AU Soccer League"),
        "season_label": config.get("season_label", ""),
        "phase": config.get("phase", ""),
        "rounds_played": len(played_rounds),
        "last_round": last,
        "next_round": next_round["round"] if next_round else None,
        "teams": [{"team_id": t["team_id"], "team": t["name"]} for t in teams],
        "players": player_rows,
        "team_matches": log,
        "team_season": season,
        "strength": strength,
        "fixtures": fixtures,
        "odds_rounds": odds_rounds,
        "model": {"home_advantage": HOME_ADVANTAGE, "xg_floor": 0.3, "xg_span": 3.3, "xg_scale": 12},
    }


def render(data, mode="analysis"):
    """mode "dashboard" -> data-dashboard/ (Dashboard menu); "analysis" -> analytics/ (Data menu: Predictions + Analysis Lab)."""
    payload = json.dumps(data, separators=(",", ":")).replace("</", "<\\/")
    B = BASE_PATH
    dash = mode == "dashboard"
    title = "Dashboard" if dash else "Data Analysis"
    nav_key = "datadash" if dash else "analytics"
    panes = "dashboard" if dash else "predict,odds,lab"
    tabs = "" if dash else ('<nav class="an-tabs" role="tablist" aria-label="Data analysis sections">\n'
        '<button role="tab" data-tab="predict" aria-selected="true">Predictions</button>\n'
        '<button role="tab" data-tab="odds" aria-selected="false">Betting Odds</button>\n'
        '<button role="tab" data-tab="lab" aria-selected="false">Analysis Lab</button>\n</nav>')
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title} &middot; {data["league_name"]}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@600;700;800&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600&family=IBM+Plex+Mono:wght@400;500;600&display=swap">
<link rel="stylesheet" href="{B}assets/analytics.css?v={APP_VERSION}">
<style>
{NAV_CSS}
</style></head>
<body class="an-body">
{render_nav(nav_key)}
<div class="masthead"><div class="masthead-inner"><h1>{title}</h1>
<p>{data["league_name"]} &middot; updated automatically after every simulated round</p></div></div>
{tabs}
<main class="wrap viz-root" id="an-app" data-nodraft data-panes="{panes}"><p class="an-loading">Loading data&hellip;</p></main>
<footer class="an-foot">Built from the league's public results. Lineup ratings use each starting XI and that week's player condition. Win % comes from the match engine's own formula (xG + Poisson); real results also depend on luck.</footer>
<script id="an-data" type="application/json">{payload}</script>
<script src="{B}assets/analytics.js?v={APP_VERSION}"></script>
</body></html>'''


if __name__ == "__main__":
    data = build()
    with open(os.path.join(BASE, "data", "analytics.json"), "w") as f:
        json.dump(data, f, separators=(",", ":"))
    for folder, mode in (("analytics", "analysis"), ("data-dashboard", "dashboard")):
        out_dir = os.path.join(BASE, folder)
        os.makedirs(out_dir, exist_ok=True)
        with open(os.path.join(out_dir, "index.html"), "w") as f:
            f.write(render(data, mode))
    print(f"Rendered -> analytics/ + data-dashboard/  (rounds played: {data['rounds_played']}, "
          f"players: {len(data['players'])}, team-match rows: {len(data['team_matches'])})")
