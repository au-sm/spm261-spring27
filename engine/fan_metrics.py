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
  reply_effect: after every match some of your own fans post in the Fan Zone and expect the
    owner to answer. Each post scores its reply's tone (-2 rude .. +2 excellent, rated when
    sent) or -1 if ignored; reply_effect = 2.5 x the average over that match's posts
    (all ignored -2.5, all excellent +5, all rude -5). It lands on that match's value.

FAN SENTIMENT: six emotions scored from the same match facts and shown as shares
  of 100%: Joy, Excitement, Trust, Surprise, Frustration, Sadness.
  An "upset" is a result against the team whose starting XI was 3+ OVR stronger.

GRADE AND MONEY: jersey sales are booked as merch_revenue in team_finances.json
  (units x $85, recomputed by sync_finances() before every page build) and count in
  cash on hand and the Revenue part of the Season Scorecard. Final fan satisfaction is
  its own 10-point Scorecard part (engine/scorecard.py).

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
import os as _os
import sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import staff  # hired Owner Assistant: small Fan Satisfaction edge after every match
import random

JERSEY_PRICE = 85
POS_FACTOR = {"FW": 1.3, "MF": 1.1, "DF": 0.9, "GK": 0.7}
EMOTIONS = ["Joy", "Excitement", "Trust", "Surprise", "Frustration", "Sadness"]


def sync_finances(base=None):
    """Write each team's jersey money (merch_revenue), jersey units and current fan
    satisfaction into data/team_finances.json. Idempotent: values are SET from a full
    recompute, never added, so re-running never double-counts."""
    import json
    import os
    import sys
    base = base or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    sys.path.insert(0, os.path.join(base, "engine"))
    import render_dashboard

    def lj(name, default):
        p = os.path.join(base, "data", name)
        if not os.path.exists(p):
            return default
        with open(p) as f:
            return json.load(f)
    config = lj("league_config.json", None)
    fin_path = os.path.join(base, "data", "team_finances.json")
    fin = lj("team_finances.json", {"teams": {}})
    data = compute(config, render_dashboard.load_players(), lj("matches.json", []))
    changed = False
    for t in data["teams"]:
        rec = fin.setdefault("teams", {}).setdefault(str(t["id"]), {
            "ticket_revenue": 0, "sponsorship_revenue": 0, "tv_revenue": 0, "sponsors_owned": [], "local_tv_revenue": 0})
        new = {"merch_revenue": t["jersey_units"] * JERSEY_PRICE, "jersey_units": t["jersey_units"],
               "fan_satisfaction": t["sat"]}
        for k, v in new.items():
            if rec.get(k) != v:
                rec[k] = v
                changed = True
    if changed:
        with open(fin_path, "w") as f:
            json.dump(fin, f, indent=2)
    return data


def _avg(xs, d=55.0):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else d


def load_replies(base=None):
    import json
    import os
    base = base or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    p = os.path.join(base, "data", "fan_replies.json")
    if not os.path.exists(p):
        return []
    with open(p) as f:
        return json.load(f)


def owed_posts(config, matches):
    """{(team_id, round_label): [post_id, ...]} -- the fan posts each owner should answer."""
    import fan_posts
    owed = {}
    for p in fan_posts.build_feed(config, matches):
        if not p.get("id"):
            continue
        lab = p["id"].split(".")[0]
        owed.setdefault((int(p["author"]["team"]), lab), []).append(p["id"])
    return owed


def compute(config, players, matches, replies=None):
    replies = load_replies() if replies is None else replies
    tone_by_post = {(int(r["team_id"]), str(r["post_id"])): int(r.get("tone") or 0) for r in replies}
    owed = owed_posts(config, matches)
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
            due = owed.get((tid, lab), [])
            answered = [tone_by_post[(tid, pid)] for pid in due if (tid, pid) in tone_by_post]
            reply_eff = 2.5 * (sum(answered) - (len(due) - len(answered))) / len(due) if due else 0.0
            sat = max(5.0, min(98.0, sat + reply_eff + staff.fan_edge(tid)))  # hired Owner Assistant edge
            S["sat"] = sat
            emo = {
                "Joy": (5 if res == "W" else 1 if res == "D" else 0) + gf * 0.6,
                "Excitement": 0.5 + gf * 0.8 + (gf + ga) * 0.3 + star / 60 + (2 if res == "W" and gd >= 2 else 0),
                "Trust": 1 + max(0.0, sat - 50) / 8 + (1.5 if wstreak else 0) + max(0.0, reply_eff) * 0.6,
                "Surprise": 0.5 + (4 if upset else 0) + (1.5 if abs(gd) >= 3 else 0),
                "Frustration": 0.5 + (4 if res == "L" else 0) + (1.5 if lstreak else 0)
                + (1.5 if res == "L" and price_eff < 0 else 0) + max(0.0, -reply_eff) * 0.8,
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
                              "emo": emo, "jersey": round(sold),
                              "replies": {"due": len(due), "answered": len(answered),
                                          "tone": round(sum(answered) / len(answered), 2) if answered else None,
                                          "effect": round(reply_eff, 2)}})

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


if __name__ == "__main__":
    d = sync_finances()
    print("Fan metrics synced -> team_finances.json (merch_revenue, fan_satisfaction) for", len(d["teams"]), "teams")
