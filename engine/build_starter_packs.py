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
2. Three orders repeat in a fixed cycle: A = lottery order, B = the same
   list started halfway down, C = the balancing order (each team's pick is
   3(N+1)/2 minus its A and B picks). Rounds 1-3 = A,B,C; 4-6 = B,C,A;
   7-9 = C,A,B. Every block of 3 rounds adds up to 3(N+1)/2 for every team
   (24 with 15 teams), and all 9 rounds to 72. Each new block moves the
   lottery list up N // 5 slots, so 9 different teams pick first.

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


def _balanced_order_even(base, rounds):
    """Even team count: an exact tie is impossible (each block of 3 rounds
    would have to add up to 3(n + 1)/2, which is not a whole number), so each
    block adds up to lo = 3(n + 1)//2 for half the teams and lo + 1 for the
    other half. A: slot s picks s. B: slot s picks ((s - 1 + m) mod n) + 1,
    m = n/2. Slots s and s + m then share the same A + B, and C gives one of
    them lo - (A + B) and the other lo + 1 - (A + B), so C is a full order.
    Which slot of each pair gets the higher sum is chosen per block so every
    team gets it once or twice in 3 blocks: over 9 rounds every team's pick
    numbers add up to 3*lo + 1 or 3*lo + 2 (67 or 68 with 14 teams)."""
    import itertools
    n = len(base)
    m, lo = n // 2, 3 * (n + 1) // 2
    step = max(1, n // 5)
    blocks = rounds // 3
    pb = lambda s: ((s - 1 + m) % n) + 1
    choices = list(itertools.product([0, 1], repeat=m))   # 0: slot a high, 1: slot a + m high

    def hi_slots(ch):
        return {(a + 1) + m * c for a, c in enumerate(ch)}

    def act(s, blk):
        return ((s - 1 - step * blk) % n) + 1

    best = None
    for combo in itertools.product(choices, repeat=blocks):
        his = [hi_slots(ch) for ch in combo]
        cnt = [sum(act(s, b) in his[b] for b in range(blocks)) for s in range(1, n + 1)]
        if max(cnt) - min(cnt) <= 1:
            best = his
            break
    assert best is not None
    order = []
    for r in range(rounds):
        blk, k = divmod(r, 3)
        f = (k + blk) % 3
        rnd = [None] * n
        for s in range(1, n + 1):
            a = act(s, blk)
            if f == 0:
                pick = a
            elif f == 1:
                pick = pb(a)
            else:
                pick = lo + (1 if a in best[blk] else 0) - a - pb(a)
            rnd[pick - 1] = str(base[s - 1])
        assert None not in rnd
        order.append(rnd)
    return order


def balanced_order(base, rounds):
    """Pick order per round. base = lottery slots (slot 1 first).
    Three orders repeat in a fixed cycle (n odd, rounds a multiple of 3):
      A: lottery order, slot s picks s
      B: the same list started halfway down, slot s picks ((s - 1 + m) mod n) + 1, m = (n - 1) / 2
      C: the balancing order, slot s picks 3(n + 1)/2 - A - B
    Rounds 1-3 = A, B, C; 4-6 = B, C, A; 7-9 = C, A, B. Each new block also
    moves the lottery list up by step = n // 5 slots (slot 1 + step becomes
    slot 1), so 9 different teams pick first and 9 different teams pick last.
    Every block of three rounds adds up to 3(n + 1)/2 for every team."""
    n = len(base)
    if rounds % 3:
        return [[str(t) for t in (base if r % 2 == 0 else base[::-1])] for r in range(rounds)]
    if n % 2 == 0:
        return _balanced_order_even(base, rounds)
    m, target = (n - 1) // 2, 3 * (n + 1) // 2
    pa = lambda s: s
    pb = lambda s: ((s - 1 + m) % n) + 1
    pc = lambda s: target - pa(s) - pb(s)
    pats = [pa, pb, pc]
    order = []
    step = max(1, n // 5)                 # 3 with 15 teams, 2 with 11
    for r in range(rounds):
        blk, k = divmod(r, 3)
        f = pats[(k + blk) % 3]
        rnd = [None] * n
        for s in range(1, n + 1):
            # each new block moves the list up: slot 1 + step*blk acts as slot 1
            act = ((s - 1 - step * blk) % n) + 1
            rnd[f(act) - 1] = str(base[s - 1])
        assert None not in rnd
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
    vals = sorted(set(sums.values()))
    assert vals[-1] - vals[0] <= (0 if len(base) % 2 else 1), sums
    out["pick_number_total"] = vals[0] if len(vals) == 1 else f"{vals[0]} or {vals[-1]}"
    with open(os.path.join(BASE, "data", "starter_packs.json"), "w") as f:
        json.dump(out, f, indent=1)
    ovr = [t["total_ovr"] for t in teams.values()]
    sal = [t["salary"] for t in teams.values()]
    print(f"starter_packs.json OK: {len(teams)} packs of {sum(PACK.values())}; "
          f"total OVR {min(ovr)}-{max(ovr)} (spread {max(ovr) - min(ovr)}), "
          f"salary ${min(sal):,}-${max(sal):,} (spread ${max(sal) - min(sal):,})")


if __name__ == "__main__":
    main()
