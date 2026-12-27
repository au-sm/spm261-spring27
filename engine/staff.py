"""
Club staff: the Head Coach and Owner Assistant each owner hires before the
season (backend.gs tabs "Coach Choice" and "Assistant Choice", one team per
coach and per assistant, newest row per team wins).

data/staff.json (written by auto_resolve.py from the admin export):
  {"locked": bool, "teams": {tid: {"coach_id", "coach_name", "coach_salary",
   "coach_edge", "coach_by", "assistant_id", "assistant_name",
   "assistant_salary", "fan_edge", "assistant_by"}}}

Money: both salaries are paid ONCE, from the club budget, at the start of
the season (when the owner hires). Every budget figure on the site
subtracts staff_spend(). Changing your hire before Round 1 replaces the
salary (you only pay for the person you end up with).

Effects (small on purpose):
- coach_mult(tid): 1 + the coach's match edge (0% .. +4% Attack/Defense),
  applied in resolve_round.py next to the health and coach-mood multipliers.
- fan_edge(tid): Fan Satisfaction points added after every match
  (0 .. +1.0), applied in fan_metrics.py.

Hiring closes when Round 1 is simulated (lock=True). A team that has not
hired by then gets the cheapest staff still free (picked by the league
office, salary charged the same way).
"""
import json
import os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _load(name, default):
    path = os.path.join(BASE, "data", name)
    if not os.path.exists(path):
        return default
    with open(path) as f:
        return json.load(f)


def coach_pool():
    return _load("coach_pool.json", {"coaches": {}})["coaches"]


def assistant_pool():
    return _load("assistants.json", {"assistants": {}})["assistants"]


_STATE = None


def state(reload=False):
    global _STATE
    if _STATE is None or reload:
        _STATE = _load("staff.json", {"locked": False, "teams": {}})
    return _STATE


def team(tid):
    return state()["teams"].get(str(tid), {})


def staff_spend(tid):
    t = team(tid)
    return int(t.get("coach_salary", 0) or 0) + int(t.get("assistant_salary", 0) or 0)


def coach_mult(tid):
    return 1.0 + float(team(tid).get("coach_edge", 0) or 0)


def fan_edge(tid):
    return float(team(tid).get("fan_edge", 0) or 0)


def _newest(rows, key):
    """rows: [{team_id, <key>, chosen_at}] -> {tid: (id, chosen_at)} (newest per team)."""
    out = {}
    for r in sorted(rows or [], key=lambda r: str(r.get("chosen_at", ""))):
        tid, v = str(r.get("team_id", "")), str(r.get(key, "") or "")
        if tid != "" and v:
            out[tid] = (v, str(r.get("chosen_at", "")))
    return out


def _claim(by_team, pool):
    """First come, first served: earliest current hire keeps a contested person."""
    got, used = {}, set()
    for tid, (pid, _) in sorted(by_team.items(), key=lambda kv: (kv[1][1], kv[0])):
        if pid in pool and pid not in used:
            used.add(pid)
            got[tid] = pid
    return got, used


def update(export, config, lock=False):
    """Rebuild data/staff.json from the export. After the lock, assignments
    never change again."""
    prev = state(reload=True)
    if prev.get("locked"):
        return prev
    cp, ap = coach_pool(), assistant_pool()
    coach_by = _newest(export.get("coach_choice"), "coach_id")
    asst_by = _newest(export.get("assistant_choice"), "assistant_id")
    teams_out = {}
    got_c, used_c = _claim(coach_by, cp)
    got_a, used_a = _claim(asst_by, ap)
    tids = [str(t["team_id"]) for t in config["teams"]]
    for tid in tids:
        rec = {}
        if tid in got_c:
            rec.update(coach_id=got_c[tid], coach_by="owner")
        if tid in got_a:
            rec.update(assistant_id=got_a[tid], assistant_by="owner")
        teams_out[tid] = rec
    if lock:
        cheap_c = sorted(cp, key=lambda k: (cp[k]["salary"], int(k)))
        cheap_a = sorted(ap, key=lambda k: (ap[k]["salary"], int(k)))
        for tid in tids:
            rec = teams_out[tid]
            if "coach_id" not in rec:
                cid = next(k for k in cheap_c if k not in used_c)
                used_c.add(cid)
                rec.update(coach_id=cid, coach_by="league office")
            if "assistant_id" not in rec:
                aid = next(k for k in cheap_a if k not in used_a)
                used_a.add(aid)
                rec.update(assistant_id=aid, assistant_by="league office")
    for tid, rec in teams_out.items():
        if "coach_id" in rec:
            c = cp[rec["coach_id"]]
            rec.update(coach_name=c["name"], coach_salary=c["salary"], coach_edge=c["match_edge"], coach_tier=c["tier"])
        if "assistant_id" in rec:
            a = ap[rec["assistant_id"]]
            rec.update(assistant_name=a["name"], assistant_salary=a["salary"], fan_edge=a["fan_edge"], assistant_tier=a["tier"])
    out = {"locked": bool(lock), "teams": teams_out}
    with open(os.path.join(BASE, "data", "staff.json"), "w") as f:
        json.dump(out, f, indent=1)
    global _STATE
    _STATE = out
    return out
