"""
Fan metrics for the Fan Dashboard: fan satisfaction, fan sentiment (emotions),
social media followers and jersey sales. Display only -- these numbers do not
change any team's money, standings or grade.

Everything is rebuilt from the played matches each time the site is rendered,
so the numbers are the same on every run (no randomness except a fixed
per-team starting point seeded by the season seed).

FAN SATISFACTION (0-100), after every match:
  sat = prev + result_effect + goal_diff_effect + star_effect + price_effect
              + crowd_effect + streak_effect - 0.2 * (prev - 60)
  result_effect: win +5, draw +1, loss -5
  goal_diff_effect: +/-1 per goal of margin, capped at 3
  star_effect: (starting XI avg Star Power - 55) * 0.05
  price_effect (home matches): cheaper tickets please fans, (30 - price) / 30 * 3
  crowd_effect (home matches): (attendance rate - 0.6) * 10
  streak_effect: 3 wins in a row +2, 3 losses in a row -3
  the last term (0.2 x the gap) pulls satisfaction back toward 60 (fans forgive and forget)

FAN SENTIMENT: six emotions scored from the same match facts and shown as shares
  of 100%: Joy, Excitement, Trust, Surprise, Frustration, Sadness.
  An "upset" is a result against the team whose starting XI was 3+ OVR stronger.

SOCIAL MEDIA FOLLOWERS: a starting audience from roster Star Power, then each
  match grows it by 0.4% + win 1.2% / draw 0.3% / loss -0.2% + 0.15% per goal
  scored + (XI Star Power - 55) * 0.04% + (satisfaction - 60) * 0.03%
  (+1% for a playoff match). Split across Instagram, TikTok and X with fixed
  per-team shares.

JERSEY SALES (units; $85 each): every match, the club sells
  followers * 0.6% * (0.6 + satisfaction / 100) jerseys, shared across the
  current roster by player appeal = (Star Power / 60)^2 x position factor
  (FW 1.3, MF 1.1, DF 0.9, GK 0.7), boosted for the match's goal scorers
  (+60% per goal) and starters (+15%).
"""
import random

JERSEY_PRICE = 85
POS_FACTOR = {"FW": 1.3, "MF": 1.1, "DF": 0.9, "GK": 0.7}
EMOTIONS = ["Joy", "Excitement", "Trust", "Surprise", "Frustration", "Sadness"]


def _avg(xs, d=55.0):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else d


def compute(config, players, matches):
    teams = config["teams"]
    seed = config.get("season_seed", 0)
    by_id = {str(p["player_id"]): p for p in players}
    roster = {}
    for p in players:
        tid = p.get("team_id")
        if tid not in (None, ""):
            roster.setdefault(int(tid), []).append(p)

    played = [m for m in matches if m.get("home_goals") is not None and m.get("away_goals") is not None]
    played.sort(key=lambda m: (0 if m.get("stage", "regular") == "regular" else 1, m.get("round", 0)))
    # round labels in play order (playoff rounds after the regular season)
    labels = []
    for m in played:
        lab = ("R" if m.get("stage", "regular") == "regular" else "P") + str(m.get("round"))
        if lab not in labels:
            labels.append(lab)

    T = {}
    for t in teams:
        tid = int(t["team_id"])
        rs = roster.get(tid, [])
        star = _avg([p["star_power"] for p in rs])
        rng = random.Random(f"{seed}-fans-{tid}")
        f0 = max(8000, round((20000 + 1500 * (star - 50)) * (0.85 + 0.3 * rng.random())))
        ig = 0.38 + 0.14 * rng.random()
        tk = 0.26 + 0.14 * rng.random()
        T[tid] = {"id": tid, "name": t["name"], "sat": 60 + (star - 50) * 0.2, "followers": float(f0),
                  "platforms": {"Instagram": round(ig, 3), "TikTok": round(tk, 3), "X": round(1 - ig - tk, 3)},
                  "hist": [], "res": [], "units": 0.0}
    units = {str(p["player_id"]): 0.0 for p in players}
    goals = {str(p["player_id"]): 0 for p in players}

    def xi_star(ids):
        return _avg([by_id[i]["star_power"] for i in ids if i in by_id])

    def xi_ovr(ids):
        return _avg([by_id[i]["ovr"] for i in ids if i in by_id], 60)

    for m in played:
        lab = ("R" if m.get("stage", "regular") == "regular" else "P") + str(m.get("round"))
        po = m.get("stage", "regular") != "regular"
        scorers = {}
        for g in m.get("goal_events") or []:
            sid = str(g.get("scorer_id") or "")
            if sid:
                scorers[sid] = scorers.get(sid, 0) + 1
                if sid in goals:
                    goals[sid] += 1
        for side, other in (("home", "away"), ("away", "home")):
            tid = int(m[f"{side}_id"])
            if tid not in T:
                continue
            S = T[tid]
            gf, ga = int(m[f"{side}_goals"]), int(m[f"{other}_goals"])
            gd = gf - ga
            res = "W" if gd > 0 else ("D" if gd == 0 else "L")
            xi = [str(x) for x in (m.get(f"{side}_starters") or [])]
            oxi = [str(x) for x in (m.get(f"{other}_starters") or [])]
            star = xi_star(xi) if xi else _avg([p["star_power"] for p in roster.get(tid, [])])
            gap = xi_ovr(oxi) - xi_ovr(xi) if xi and oxi else 0
            upset = (res == "W" and gap >= 3) or (res == "L" and gap <= -3)
            S["res"].append(res)
            last3 = S["res"][-3:]
            wstreak = len(last3) == 3 and all(r == "W" for r in last3)
            lstreak = len(last3) == 3 and all(r == "L" for r in last3)
            gate = m.get("gate") or {}
            price_eff = crowd = 0.0
            if side == "home" and gate:
                price_eff = (30 - float(gate.get("price", 30))) / 30 * 3
                crowd = (float(gate.get("attendance_rate", 0.6)) - 0.6) * 10
            prev = S["sat"]
            sat = prev + {"W": 5, "D": 1, "L": -5}[res] + max(-3, min(3, gd)) + (star - 55) * 0.05 \
                + price_eff + crowd + (2 if wstreak else 0) - (3 if lstreak else 0) \
                - 0.2 * (prev - 60)
            sat = max(5.0, min(98.0, sat))
            S["sat"] = sat
            emo = {
                "Joy": (5 if res == "W" else 1 if res == "D" else 0) + gf * 0.6,
                "Excitement": 0.5 + gf * 0.8 + (gf + ga) * 0.3 + star / 60 + (2 if res == "W" and gd >= 2 else 0),
                "Trust": 1 + max(0.0, sat - 50) / 8 + (1.5 if wstreak else 0),
                "Surprise": 0.5 + (4 if upset else 0) + (1.5 if abs(gd) >= 3 else 0),
                "Frustration": 0.5 + (4 if res == "L" else 0) + (1.5 if lstreak else 0)
                + (1.5 if res == "L" and price_eff < 0 else 0),
                "Sadness": 0.3 + (2.5 if res == "L" else 0) + (2 if gd <= -3 else 0) + (0.5 if res == "D" else 0),
            }
            tot = sum(emo.values())
            emo = {k: round(v / tot * 100, 1) for k, v in emo.items()}
            g = 0.004 + {"W": 0.012, "D": 0.003, "L": -0.002}[res] + gf * 0.0015 + (star - 55) * 0.0004 \
                + (sat - 60) * 0.0003 + (0.01 if po else 0)
            S["followers"] *= 1 + g
            # jerseys
            sold = S["followers"] * 0.006 * (0.6 + sat / 100)
            rs = roster.get(tid, [])
            w = {}
            for p in rs:
                pid = str(p["player_id"])
                a = (p["star_power"] / 60) ** 2 * POS_FACTOR.get(p["position"], 1.0)
                a *= 1 + 0.6 * scorers.get(pid, 0) + (0.15 if pid in xi else 0)
                w[pid] = a
            ws = sum(w.values()) or 1
            for pid, a in w.items():
                units[pid] += sold * a / ws
            S["units"] += sold
            S["hist"].append({"r": lab, "opp": next((t["name"] for t in teams if int(t["team_id"]) == int(m[f"{other}_id"])), ""),
                              "res": res, "score": f"{gf}-{ga}", "sat": round(sat, 1), "followers": round(S["followers"]),
                              "emo": emo, "jersey": round(sold)})

    out_teams = []
    for tid, S in T.items():
        out_teams.append({
            "id": tid, "name": S["name"], "sat": round(S["sat"], 1), "followers": round(S["followers"]),
            "platforms": S["platforms"], "jersey_units": round(S["units"]), "hist": S["hist"],
        })
    # starting points (before any match) for the trend lines
    for t in out_teams:
        rs = roster.get(t["id"], [])
        star = _avg([p["star_power"] for p in rs])
        rng = random.Random(f"{seed}-fans-{t['id']}")
        t["start"] = {"sat": round(60 + (star - 50) * 0.2, 1),
                      "followers": max(8000, round((20000 + 1500 * (star - 50)) * (0.85 + 0.3 * rng.random())))}
    out_players = []
    for p in players:
        pid = str(p["player_id"])
        if p.get("team_id") in (None, ""):
            continue
        out_players.append({"id": pid, "name": p["name"], "team_id": int(p["team_id"]), "pos": p["position"],
                            "star": p["star_power"], "units": round(units[pid]), "goals": goals[pid]})
    out_players.sort(key=lambda x: (-x["units"], -x["star"], x["name"]))
    return {"rounds": labels, "emotions": EMOTIONS, "jersey_price": JERSEY_PRICE,
            "teams": out_teams, "players": out_players}
