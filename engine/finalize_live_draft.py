"""
Finalizes the live draft into data/players.csv.

Inputs: data/starter_packs.json (the equal 9-player packs) and the live
picks from the backend's admin export (live_draft: {state, picks}, the
"Live Draft Picks" tab). Every pack player and every live pick gets its
team_id written into players.csv; everyone else stays a free agent.
Also writes data/live_draft.json (the full pick log, public).

Called by auto_resolve.py while the league is pre-draft. It does nothing
until the instructor has closed the last live round (state "done"), so a
half-finished draft is never written.

Usage (normally via auto_resolve.py):
    python3 engine/finalize_live_draft.py live_draft_export.json
"""
import csv
import json
import os
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def finalize(live):
    state = (live or {}).get("state") or {}
    picks = (live or {}).get("picks") or []
    with open(os.path.join(BASE, "data", "starter_packs.json")) as f:
        sp = json.load(f)
    rounds = sp.get("live_rounds", 9)
    if state.get("status") != "done" or len(state.get("resolved", [])) < rounds:
        return False, f"live draft not finished ({len(state.get('resolved', []))}/{rounds} rounds settled)"
    owner = {}
    for tid, t in sp["teams"].items():
        for pid in t["players"]:
            owner[str(pid)] = str(tid)
    for k in picks:
        pid = str(k["player_id"])
        if pid in owner:
            raise SystemExit(f"player {pid} is on two rosters: check the Live Draft Picks tab")
        owner[pid] = str(k["team_id"])
    path = os.path.join(BASE, "data", "players.csv")
    with open(path, newline="") as f:
        rows = list(csv.DictReader(f))
        fields = list(rows[0].keys())
    per = {}
    for r in rows:
        r["team_id"] = owner.get(str(r["player_id"]), "")
        if r["team_id"]:
            per[r["team_id"]] = per.get(r["team_id"], 0) + 1
    bad = {t: n for t, n in per.items() if n != sum(sp["roster_slots"].values())}
    if bad or len(per) != len(sp["teams"]):
        raise SystemExit(f"roster sizes are wrong after the live draft: {per}")
    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)
    with open(os.path.join(BASE, "data", "live_draft.json"), "w") as f:
        json.dump({"state": state, "picks": picks}, f, indent=1)
    return True, f"live draft finalized: {len(picks)} live picks + packs written to players.csv"


if __name__ == "__main__":
    with open(sys.argv[1]) as f:
        ok, msg = finalize(json.load(f))
    print(msg)
