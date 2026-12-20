"""
Head coach mood (see generate_coaches.py for the coaches themselves).

Mood is a whole number from -3 (Furious) to +3 (Delighted) and has two
parts, both shown to students on the Head Coach page:

  results: the team's last 3 regular-season results, +1 per win, -1 per
           loss, capped at -2..+2.
  talk:    how the owner has treated the coach in conversation, -2..+2.
           backend.gs scores each owner message -1/0/+1 and caps the net
           change at one step per round, so chatting more can't buy mood.
           Read from data/coach_talk.json (written from the Sheet's
           CoachMood tab by auto_resolve.py).

Match effect: Attack and Defense are scaled by 1 + mood * 2%/3, so the
range is 0.98x (Furious) to 1.02x (Delighted) -- applied in
resolve_round.py next to the Health Hub multiplier.
"""
import json
import os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LABELS = {-3: "Furious", -2: "Frustrated", -1: "Concerned", 0: "Steady", 1: "Positive", 2: "Happy", 3: "Delighted"}
MAX_EFFECT = 0.02


def _load(name, default):
    path = os.path.join(BASE, "data", name)
    if not os.path.exists(path):
        return default
    with open(path) as f:
        return json.load(f)


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def results_mood(team_id, matches):
    played = sorted((m for m in matches if m.get("stage", "regular") == "regular"
                     and team_id in (m["home_id"], m["away_id"])), key=lambda m: m["round"])[-3:]
    score = 0
    for m in played:
        gf, ga = (m["home_goals"], m["away_goals"]) if m["home_id"] == team_id else (m["away_goals"], m["home_goals"])
        score += 1 if gf > ga else -1 if gf < ga else 0
    return clamp(score, -2, 2)


def talk_mood(team_id, talk=None):
    talk = _load("coach_talk.json", {}) if talk is None else talk
    try:
        return clamp(int(round(float(talk.get(str(team_id), 0)))), -2, 2)
    except (TypeError, ValueError):
        return 0


def mood(team_id, matches=None, talk=None):
    matches = _load("matches.json", []) if matches is None else matches
    r, t = results_mood(team_id, matches), talk_mood(team_id, talk)
    total = clamp(r + t, -3, 3)
    return {"results": r, "talk": t, "total": total, "label": LABELS[total],
            "multiplier": round(1 + total * MAX_EFFECT / 3, 4)}


def multiplier(team_id, matches=None, talk=None):
    return mood(team_id, matches, talk)["multiplier"]


def write_talk(rows):
    """rows: the admin export's coach_mood list [{team_id, talk_mood}, ...]."""
    talk = {str(r["team_id"]): int(r.get("talk_mood") or 0) for r in rows or []
            if str(r.get("team_id", "")).lstrip("-").isdigit()}
    with open(os.path.join(BASE, "data", "coach_talk.json"), "w") as f:
        json.dump(talk, f, indent=1)
    return talk
