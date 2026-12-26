"""
Builds data/starter_packs.json -- the equal half of the draft.

Every roster has 18 slots: 2 GK, 6 DF, 6 MF, 4 FW (ROSTER_SLOTS). Before
Draft Day the league office gives every team the same-sized starter pack
of 9 players (PACK: 1 GK, 3 DF, 3 MF, 2 FW); the other 9 slots
(1 GK, 3 DF, 3 MF, 2 FW) stay empty and are filled in the live draft in
class, one player per round over 9 rounds.

Live draft order (live_order, one list of team ids per round):
1. Lottery: a random draw from season_seed puts the teams in slots 1..N
   (re-run this script to check it).
2. Rounds 1-6 are a snake: odd rounds go 1..N, even rounds N..1, so each
   pair of rounds adds up to the same for every team.
3. Rounds 7-9 use a balanced rotation, so that over all 9 rounds every
   team's pick numbers add up to exactly the same total (9 x (N+1)/2;
   72 with 15 teams). No team gets more early picks than another.

Fairness rules:
- The best players at each position (the top n_teams by OVR) are kept OUT
  of the packs, so every star is available in the live draft.
- Pack players come from the next band down at each position.
- Players are dealt position by position in a snake order, then swapped
  between teams (same position only) until every pack's total OVR and
  total salary are as close as possible.
- Packs are handed to teams in a random order drawn from season_seed, so
  the result can be re-checked by re-running this script.

Usage: python3 engine/build_starter_packs.py
"""
import csv
import json
import os
import random

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
POSITIONS = ["GK", "DF", "MF", "FW"]
ROSTER_SLOTS = {"GK": 2, "DF": 6, "MF": 6, "FW": 4}
PACK = {"GK": 1, "DF": 3, "MF": 3, "FW": 2}


def load_players():
    with open(os.path.join(BASE, "data", "players.csv"), newline="") as f:
        return list(csv.DictReader(f))


def spread(packs, key):
    totals = [sum(key(p) for p in pk) for pk in packs]
    return max(totals) - min(totals)


def cost(packs):
    ovr = [sum(int(p["ovr"]) for p in pk) for pk in packs]
    sal = [sum(int(p["salary"]) for p in pk) for pk in packs]
    mo, ms = sum(ovr) / len(ovr), sum(sal) / len(sal)
    # one OVR point counts the same as $50,000 of salary
    return sum((o - mo) ** 2 for o in ovr) + sum(((s - ms) / 50000) ** 2 for s in sal)


def build(config, players):
    n = len(config["teams"])
    rng = random.Random(int(config.get("season_seed", 1)) * 31 + 7)
    packs = [[] for _ in range(n)]
    for pos in POSITIONS:
        pool = sorted((p for p in players if p["position"] == pos), key=lambda p: (-int(p["ovr"]), int(p["player_id"])))
        need = PACK[pos] * n
        live_slots = (ROSTER_SLOTS[pos] - PACK[pos]) * n
        if len(pool) < need + live_slots:
            raise SystemExit(f"Not enough {pos}: {len(pool)} in the pool, {need + live_slots} needed")
        band = pool[n:n + need]          # keep the top n (the stars) for the live draft
        for i, p in enumerate(band):     # snake deal
            r, k = divmod(i, n)
            packs[k if r % 2 == 0 else n - 1 - k].append(p)
    # hill-climb: swap same-position players between two packs while it lowers the cost
    best = cost(packs)
    improved = True
    while improved:
        improved = False
        for a in range(n):
            for b in range(a + 1, n):
                for i, pa in enumerate(packs[a]):
                    for j, pb in enumerate(packs[b]):
                        if pa["position"] != pb["position"]:
                            continue
                        packs[a][i], packs[b][j] = pb, pa
                        c = cost(packs)
                        if c < best - 1e-9:
                            best, improved = c, True
                            pa, pb = packs[a][i], packs[b][j]
                        else:
                            packs[a][i], packs[b][j] = pa, pb
    order = list(range(n))
    rng.shuffle(order)
    teams = {}
    for k, t in zip(order, sorted(config["teams"], key=lambda t: t["team_id"])):
        pk = sorted(packs[k], key=lambda p: (POSITIONS.index(p["position"]), -int(p["ovr"])))
        teams[str(t["team_id"])] = {
            "players": [int(p["player_id"]) for p in pk],
            "total_ovr": sum(int(p["ovr"]) for p in pk),
            "avg_ovr": round(sum(int(p["ovr"]) for p in pk) / len(pk), 1),
            "salary": sum(int(p["salary"]) for p in pk),
        }
    return teams, packs


def balanced_order(base, rounds):
    """Pick order per round. base = lottery slots (slot 1 first).
    Snake for every round except the last 3 when the round count is odd;
    those 3 use slot positions a, b, c with a + b + c = 3(N+1)/2 for every
    slot, so all teams end with the same pick-number total."""
    n = len(base)
    if rounds % 2 == 0 or rounds < 3 or n % 2 == 0:
        return [[str(t) for t in (base if r % 2 == 0 else base[::-1])] for r in range(rounds)]
    snake_rounds = rounds - 3
    target = 3 * (n + 1) // 2
    # slot k picks k in round A; find b (a permutation) so c = target - k - b is also a permutation
    b = [None] * (n + 1)
    used_b, used_c = set(), set()

    def place(k):
        if k > n:
            return True
        for v in range(n, 0, -1):
            c = target - k - v
            if v in used_b or c < 1 or c > n or c in used_c:
                continue
            b[k] = v
            used_b.add(v); used_c.add(c)
            if place(k + 1):
                return True
            used_b.discard(v); used_c.discard(c)
        return False

    if not place(1):
        raise SystemExit("could not balance the last three rounds")
    order = [[str(t) for t in (base if r % 2 == 0 else base[::-1])] for r in range(snake_rounds)]
    slots = list(range(1, n + 1))
    for pos_of in (lambda k: k, lambda k: b[k], lambda k: target - k - b[k]):
        rnd = [None] * n
        for k in slots:
            rnd[pos_of(k) - 1] = str(base[k - 1])
        order.append(rnd)
    return order


def main():
    with open(os.path.join(BASE, "data", "league_config.json")) as f:
        config = json.load(f)
    players = load_players()
    teams, packs = build(config, players)
    out = {
        "roster_slots": ROSTER_SLOTS,
        "pack_slots": PACK,
        "live_slots": {p: ROSTER_SLOTS[p] - PACK[p] for p in POSITIONS},
        "salary_cap": config["salary_cap"],
        "note": "Equal starter packs from the league office; the empty slots are filled in the live draft.",
        "teams": teams,
    }
    live_rounds = sum(ROSTER_SLOTS.values()) - sum(PACK.values())
    base = sorted(t["team_id"] for t in config["teams"])
    random.Random(int(config.get("season_seed", 1)) * 53 + 11).shuffle(base)
    out["live_rounds"] = live_rounds
    out["lottery"] = [str(t) for t in base]
    out["live_order"] = balanced_order(base, live_rounds)
    sums = {}
    for rnd in out["live_order"]:
        for k, t in enumerate(rnd, 1):
            sums[t] = sums.get(t, 0) + k
    assert len(set(sums.values())) == 1, sums
    out["pick_number_total"] = next(iter(sums.values()))
    with open(os.path.join(BASE, "data", "starter_packs.json"), "w") as f:
        json.dump(out, f, indent=1)
    ovr = [t["total_ovr"] for t in teams.values()]
    sal = [t["salary"] for t in teams.values()]
    print(f"starter_packs.json OK: {len(teams)} packs of {sum(PACK.values())}; "
          f"total OVR {min(ovr)}-{max(ovr)} (spread {max(ovr) - min(ovr)}), "
          f"salary ${min(sal):,}-${max(sal):,} (spread ${max(sal) - min(sal):,})")


if __name__ == "__main__":
    main()
