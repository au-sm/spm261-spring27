"""
Fan social-media posts for every played match (the Fan Zone feed).

Pure function of stored data (league_config, matches, players): the same
match always yields the same posts, so regenerating pages never changes
what fans "said". Variety comes from a per-match seeded RNG.

Each post: who posted (fan name, handle, which team they support), the
text, an optional "photo" (a drawing spec rendered by assets/fanzone.js
in the team's colours: crowd, scoreboard, celebration, scarf, stadium,
food, tifo), like/repost counts and a few replies. Posts by a club's fans
carry an "id"; that club's owner is required to reply to them on the
Fan Zone page (stored by the backend's fan_reply action).

Public-page rules: never mention forfeits, missing lineups, missing
ticket plans or any hidden boost. Matches forfeited by both sides get no
posts; a match without goal events gets score-only posts.
"""
import random

FIRST = ["Mia", "Jake", "Sofia", "Marcus", "Ava", "Liam", "Chloe", "Dev", "Nina", "Omar", "Tess", "Ray",
         "Jordan", "Priya", "Luis", "Hannah", "Kenji", "Zara", "Eli", "Grace", "Andre", "Lucy", "Theo",
         "Maya", "Sam", "Bianca", "Noah", "Ivy", "Carlos", "Rosa", "Drew", "Kayla", "Ben", "Aisha",
         "Frankie", "Lena", "Mateo", "Jess", "Victor", "Nora"]
LAST = ["P", "K", "R", "M", "T", "D", "S", "L", "B", "W", "G", "H", "C", "F", "V"]
HANDLE_TAILS = ["_fc", "_ultra", "_matchday", "_gameday", "_sb", "_til_i_die", "_northstand", "_terrace",
                "_onetouch", "_topbins", "_1990s", "_season_ticket", "_inthestands", "_scarfup"]
NEUTRAL_HANDLES = [("League Watch", "leaguewatch", "media"), ("Stats Corner", "statscorner", "media"),
                   ("Matchday Pod", "matchdaypod", "media"), ("Terrace Talk", "terracetalk", "media"),
                   ("The Groundhopper", "groundhopper_pa", "neutral"), ("Soccer Mom Sue", "soccermomsue", "neutral")]

TAGS = {
    "win": ["#ThreePoints", "#MatchdayMagic", "#WhatANight", "#UpTheTeam", "#HomeOfFootball"],
    "loss": ["#OnToTheNext", "#Frustrated", "#WeGoAgain", "#Regroup"],
    "draw": ["#APointIsAPoint", "#SharedSpoils", "#SoClose"],
}


def _rng(seed, m):
    return random.Random(f"{seed}-{m['round']}-{m['home_id']}-{m['away_id']}-{m.get('stage', 'regular')}")


def _short(name):
    w = [x for x in str(name).replace("-", " ").split() if x]
    if not w:
        return "FC"
    if len(w) == 1:
        return w[0][:3].upper()
    return "".join(x[0] for x in w[:3]).upper()


def _fan(rng, team_id, team_name):
    first = rng.choice(FIRST)
    tail = rng.choice(HANDLE_TAILS)
    base = _short(team_name).lower()
    handle = rng.choice([f"{first.lower()}{tail}", f"{base}{tail}", f"{first.lower()}_{base}",
                         f"{first.lower()}{rng.randint(2, 99)}"])
    return {"name": f"{first} {rng.choice(LAST)}.", "handle": handle, "team": team_id}


def _ord(n):
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def _table_before(matches, rnd, team_ids):
    """League positions using regular-season results from rounds before rnd."""
    t = {i: [0, 0, 0] for i in team_ids}  # pts, gd, gf
    for m in matches:
        if m.get("stage", "regular") != "regular" or m["round"] >= rnd:
            continue
        h, a, hg, ag = m["home_id"], m["away_id"], m["home_goals"], m["away_goals"]
        if h not in t or a not in t or m.get("forfeit") == "both":
            continue
        t[h][1] += hg - ag; t[h][2] += hg; t[a][1] += ag - hg; t[a][2] += ag
        if hg > ag: t[h][0] += 3
        elif hg < ag: t[a][0] += 3
        else: t[h][0] += 1; t[a][0] += 1
    order = sorted(team_ids, key=lambda i: (-t[i][0], -t[i][1], -t[i][2], i))
    return {tid: k + 1 for k, tid in enumerate(order)}


def _streak(matches, m, tid):
    """Consecutive W/L/D run for tid ending with match m."""
    games = sorted([x for x in matches if (x["home_id"] == tid or x["away_id"] == tid) and
                    (x["round"], x.get("stage") != "regular") <= (m["round"], m.get("stage") != "regular")],
                   key=lambda x: (x.get("stage") != "regular", x["round"]))
    def res(x):
        if x.get("forfeit") == "both":
            return "L"
        mine, theirs = (x["home_goals"], x["away_goals"]) if x["home_id"] == tid else (x["away_goals"], x["home_goals"])
        return "W" if mine > theirs else ("L" if mine < theirs else "D")
    seq = [res(x) for x in games]
    if not seq:
        return "", 0
    last, n = seq[-1], 0
    for r in reversed(seq):
        if r != last:
            break
        n += 1
    return last, n


def _facts(m, names, matches, positions):
    h, a, hg, ag = m["home_id"], m["away_id"], m["home_goals"], m["away_goals"]
    ev = sorted(m.get("goal_events") or [], key=lambda e: e["minute"])
    f = {"h": h, "a": a, "hn": names.get(h, f"Team {h}"), "an": names.get(a, f"Team {a}"),
         "hg": hg, "ag": ag, "score": f"{hg}-{ag}", "events": ev}
    f["winner"] = h if hg > ag else (a if ag > hg else None)
    f["loser"] = a if hg > ag else (h if ag > hg else None)
    f["margin"] = abs(hg - ag)
    sc = {}
    for e in ev:
        k = (e["side"], e["scorer"])
        sc[k] = sc.get(k, 0) + 1
    f["scorers"] = sc
    top = max(sc.items(), key=lambda kv: kv[1]) if sc else None
    f["top"] = {"side": top[0][0], "name": top[0][1], "n": top[1]} if top else None
    # comeback: winner trailed at some point
    run_h = run_a = 0
    trailed = {"home": False, "away": False}
    for e in ev:
        if e["side"] == "home": run_h += 1
        else: run_a += 1
        if run_h < run_a: trailed["home"] = True
        if run_a < run_h: trailed["away"] = True
    wside = "home" if f["winner"] == h else ("away" if f["winner"] == a else None)
    f["comeback"] = bool(wside and trailed[wside])
    last = ev[-1] if ev else None
    f["late_winner"] = bool(wside and f["margin"] == 1 and last and last["side"] == wside and last["minute"] >= 80)
    f["late_eq"] = bool(not wside and last and last["minute"] >= 80 and hg > 0)
    f["late_min"] = last["minute"] if last else None
    f["clean_sheet"] = bool(wside and min(hg, ag) == 0)
    ph, pa = positions.get(h), positions.get(a)
    f["upset"] = bool(m["round"] > 3 and wside and ph and pa and
                      ((wside == "home" and ph - pa >= 5) or (wside == "away" and pa - ph >= 5)))
    f["streak_h"] = _streak(matches, m, h)
    f["streak_a"] = _streak(matches, m, a)
    g = m.get("gate") or {}
    f["att"] = g.get("attendance")
    f["att_rate"] = g.get("attendance_rate")
    f["no_plan"] = bool(g.get("no_plan"))
    secs = g.get("sections") or {}
    f["club_rate"] = (secs.get("club") or {}).get("rate")
    f["suites_sold"] = (secs.get("suites") or {}).get("sold")
    f["ga_price"] = None if f["no_plan"] else (g.get("plan") or {}).get("ga")
    return f


def _pick(rng, xs):
    return rng.choice(xs)


def _home_fan_text(rng, f):
    hn, an, s = f["hn"], f["an"], f["score"]
    if f["winner"] == f["h"]:
        lines = [f"{s} at home. That's how you defend your ground. Proud of this {hn} side tonight.",
                 f"WHAT. A. NIGHT. {hn} {s} {an}. Sing it louder.",
                 f"Three points, home crowd buzzing, {an} sent packing. {hn} till I die.",
                 f"Walked in nervous, walking out singing. {s}! Love this club."]
        if f["comeback"]:
            lines += [f"Went behind and the whole stand went quiet. Then THAT comeback. {s}! Never stop believing in {hn}."]
        if f["late_winner"]:
            lines += [f"{f['late_min']}th minute winner!!! I've lost my voice and a shoe. {hn} {s}!"]
        if f["clean_sheet"]:
            lines += [f"Clean sheet AND three points. The back line was a brick wall tonight. {s}."]
    elif f["winner"] == f["a"]:
        lines = [f"Tough one to watch at home. {an} deserved it. We go again next week.",
                 f"{s} loss in front of our own fans. Not good enough, {hn}. We need answers.",
                 f"Paid for the ticket, sang for 90 minutes, got nothing. Still {hn} forever though.",
                 f"Disappointing night. {an} were sharper. Back in the stands next home game anyway."]
        if f["margin"] >= 3:
            lines += [f"{s}. I don't even want to talk about it. Long ride home."]
    else:
        lines = [f"{s} draw at home. Felt like we should have won that. One point it is.",
                 f"Honestly a fair result. {an} made it hard. A point is a point.",
                 f"Draw. Not the night we wanted but the atmosphere was class. {hn} fans showed up."]
        if f["late_eq"]:
            lines += [f"Late equaliser in the {f['late_min']}th minute and the place erupted. {s}! We take that."]
    return _pick(rng, lines)


def _away_fan_text(rng, f):
    hn, an = f["hn"], f["an"]
    s = f"{f['ag']}-{f['hg']}"
    if f["winner"] == f["a"]:
        lines = [f"Away day win!! {an} {s} at {hn}'s place. The away end was bouncing.",
                 f"Travelled all the way for this and it was WORTH IT. {s} win on the road!",
                 f"Silenced their stadium. {an} take three points home. Best away trip of the season.",
                 f"Road warriors. {s}. Somebody tell the bus driver we're singing all the way home."]
        if f["upset"]:
            lines += [f"Nobody gave us a chance at {hn}. Nobody. {s}. Screenshot this."]
    elif f["winner"] == f["h"]:
        lines = [f"Long trip home after that {s}. {hn} were better on the night, credit to them.",
                 f"Away days are tough. {s} at {hn}. Need to fix things before next week.",
                 f"We sang louder than their fans even at {s}. That's something. Back home next time."]
    else:
        lines = [f"Point on the road at {hn}. I'll take it. Good shift from the lads.",
                 f"{s} away draw. Their stadium is loud but our end was louder.",
                 f"Away point. Not pretty, but we leave {hn} with something."]
    return _pick(rng, lines)


def _scorer_text(rng, f):
    t = f["top"]
    team = f["hn"] if t["side"] == "home" else f["an"]
    n, nm = t["n"], t["name"]
    if n >= 3:
        return _pick(rng, [f"HAT-TRICK for {nm}!!! Somebody get this player a new contract. {team} legend.",
                           f"{nm} scored three tonight. Three! Matchball going straight on the shelf.",
                           f"Is there a better finisher in this league than {nm}? Hat-trick. Case closed."])
    if n == 2:
        return _pick(rng, [f"Brace for {nm} 🔥 Two goals, two celebrations, one happy {team} fanbase.",
                           f"{nm} with two tonight. That's the player we've been waiting for.",
                           f"Put {nm} on the team poster. Two goals and ran the whole game."])
    e = next((x for x in f["events"] if x["scorer"] == nm), None)
    kind = (e or {}).get("type", "goal").lower()
    minute = (e or {}).get("minute")
    return _pick(rng, [f"That {kind} from {nm} in the {minute}th minute... still replaying it in my head.",
                       f"{nm}! What a {kind}. Goal of the round? I think so.",
                       f"Shoutout to {nm} for the {kind}. Worth the ticket price alone."])


def _neutral_text(rng, f, rnd):
    hn, an, s = f["hn"], f["an"], f["score"]
    opts = []
    if f["upset"]:
        w = hn if f["winner"] == f["h"] else an
        opts.append(f"UPSET ALERT 🚨 {w} beat a team well above them in the table. {hn} {s} {an}.")
    for tid, (kind, n) in ((f["h"], f["streak_h"]), (f["a"], f["streak_a"])):
        nm = hn if tid == f["h"] else an
        if kind == "W" and n >= 3:
            opts.append(f"{nm} have now won {n} in a row. Is anyone stopping them? 📈")
        if kind == "L" and n >= 3:
            opts.append(f"{nm} have lost {n} straight. Big week ahead for that front office.")
    if f["margin"] >= 3:
        w = hn if f["winner"] == f["h"] else an
        opts.append(f"Statement result: {w} win by {f['margin']}. {hn} {s} {an} in Round {rnd}.")
    if f["hg"] + f["ag"] >= 5:
        opts.append(f"{f['hg'] + f['ag']} goals in {hn} vs {an}. Neutrals, this was the one to watch.")
    if f["hg"] == f["ag"] == 0:
        opts.append(f"{hn} 0-0 {an}. Both keepers will sleep well tonight.")
    if not opts:
        opts = [f"Full time, Round {rnd}: {hn} {s} {an}.",
                f"FT: {hn} {s} {an}. Your thoughts?",
                f"{hn} {s} {an}. What did we learn from this one?"]
    return _pick(rng, opts)


def _stadium_text(rng, f):
    hn = f["hn"]
    att, rate = f["att"], f["att_rate"] or 0
    lines = []
    if rate >= 0.55:
        lines += [f"{att:,} at the stadium tonight and it was ROCKING. Best atmosphere of the season.",
                  f"Packed house for {hn}! {att:,} fans. Couldn't hear myself think."]
    elif rate >= 0.25:
        lines += [f"Solid crowd of {att:,} tonight. Good energy in the home end.",
                  f"{att:,} fans out for {hn}. Bring a friend next time and let's fill it."]
    else:
        lines += [f"Only {att:,} in tonight. Plenty of empty seats. Come on {hn} fans, show up!",
                  f"Stadium felt half empty ({att:,}). The team needs us louder than this."]
    if f["suites_sold"] and f["suites_sold"] >= 14:
        lines.append(f"Suites were full tonight. Corporate crowd out in force for {hn}. Fancy.")
    if f["club_rate"] and f["club_rate"] >= 0.8:
        lines.append("Club seats sold out. Worth every penny for that view at midfield.")
    if f["ga_price"]:
        p = f["ga_price"]
        if p <= 20:
            lines.append(f"${p} tickets?? Front office, I love you. Bringing the whole family next time.")
        elif p >= 55:
            lines.append(f"${p} for general admission is steep. Great game but my wallet is crying.")
    return _pick(rng, lines)


REPLIES_POS = ["This!! 🙌", "Best night of the season", "Couldn't agree more", "Was there, can confirm 🔥",
               "Bring on next week", "Chills", "Ticket for next home game already bought"]
REPLIES_NEG = ["We need changes", "Same old story", "Fire the coach (I'm kidding... mostly)",
               "Front office has to do something", "Still proud of the effort", "It's a long season"]
REPLIES_NEU = ["Great game to watch", "Called it", "Wild", "Agree 100%", "Underrated result", "Interesting"]


def _replies(rng, mood, team_id, team_name):
    pool = REPLIES_POS if mood == "pos" else (REPLIES_NEG if mood == "neg" else REPLIES_NEU)
    k = rng.choice([0, 0, 1, 1, 2])
    out = []
    for _ in range(k):
        fan = _fan(rng, team_id, team_name)
        out.append({"name": fan["name"], "handle": fan["handle"], "team": fan["team"], "text": rng.choice(pool)})
    return out


def _counts(rng, base):
    likes = int(base * rng.uniform(0.6, 1.6))
    return {"likes": likes, "reposts": int(likes * rng.uniform(0.08, 0.3)), "replies": 0}


def posts_for_match(m, names, matches, seed, positions, date_label=""):
    if m.get("forfeit") == "both":
        return []
    rng = _rng(seed, m)
    f = _facts(m, names, matches, positions)
    rnd = m["round"]
    hot = 1 + 0.4 * f["margin"] + (0.8 if f["upset"] else 0) + (0.5 if f["late_winner"] or f["comeback"] else 0)
    mood = lambda tid: "pos" if f["winner"] == tid else ("neg" if f["loser"] == tid else "neu")
    hf = [_fan(rng, f["h"], f["hn"]) for _ in range(4)]
    af = [_fan(rng, f["a"], f["an"]) for _ in range(3)]
    posts = []

    def add(author, text, photo, mood_, base, minute):
        p = {"round": rnd, "stage": m.get("stage", "regular"), "home": f["h"], "away": f["a"],
             "score": f["score"], "author": author, "text": text, "photo": photo,
             "mins": minute, "date": date_label, "mood": mood_}
        if author.get("team") is not None:
            # a fan of one of the two clubs: that club's owner must answer it (assets/fanzone.js, backend fan_reply)
            p["id"] = f"{'R' if p['stage'] == 'regular' else 'P'}{rnd}.{f['h']}.{f['a']}.{len(posts)}.{author['team']}"
        p.update(_counts(rng, base * hot))
        if author.get("team") is None:  # media/neutral post: replies from either fanbase, neutral tone
            tid = rng.choice([f["h"], f["a"]])
            p["reply_list"] = _replies(rng, "neu", tid, f["hn"] if tid == f["h"] else f["an"])
        else:
            tid = author["team"]
            p["reply_list"] = _replies(rng, mood_, tid, f["hn"] if tid == f["h"] else f["an"])
        p["replies"] = len(p["reply_list"]) + int(p["likes"] * rng.uniform(0.02, 0.06))
        posts.append(p)

    hm, am = mood(f["h"]), mood(f["a"])
    # 1. home fan reaction with a crowd/celebration/scoreboard photo
    kind = "celebration" if hm == "pos" else ("scoreboard" if rng.random() < .5 else "crowd")
    add(hf[0], _home_fan_text(rng, f) + " " + rng.choice(TAGS["win" if hm == "pos" else ("loss" if hm == "neg" else "draw")]),
        {"kind": kind, "team": f["h"], "opp": f["a"], "hn": f["hn"], "an": f["an"],
         "hg": f["hg"], "ag": f["ag"], "seed": rng.randint(1, 10 ** 6)}, hm, 320, rng.randint(2, 12))
    # 2. away fan reaction (photo sometimes)
    ph = {"kind": rng.choice(["scarf", "crowd"]), "team": f["a"], "opp": f["h"], "hn": f["hn"], "an": f["an"],
          "hg": f["hg"], "ag": f["ag"], "seed": rng.randint(1, 10 ** 6), "away": True} if rng.random() < .55 else None
    add(af[0], _away_fan_text(rng, f), ph, am, 190, rng.randint(5, 25))
    # 3. scorer shout-out
    if f["top"]:
        side_team = f["h"] if f["top"]["side"] == "home" else f["a"]
        fan = hf[1] if side_team == f["h"] else af[1]
        ph = {"kind": "celebration", "team": side_team, "opp": f["a"] if side_team == f["h"] else f["h"],
              "hn": f["hn"], "an": f["an"], "hg": f["hg"], "ag": f["ag"], "seed": rng.randint(1, 10 ** 6),
              "player": f["top"]["name"]} if f["top"]["n"] >= 2 or rng.random() < .35 else None
        add(fan, _scorer_text(rng, f), ph, "pos", 260, rng.randint(15, 40))
    # 4. stadium / atmosphere (home match only, when a gate was recorded)
    if f["att"]:
        kind = rng.choice(["stadium", "tifo", "food"]) if (f["att_rate"] or 0) >= .25 else "stadium"
        add(hf[2], _stadium_text(rng, f),
            {"kind": kind, "team": f["h"], "opp": f["a"], "hn": f["hn"], "an": f["an"], "hg": f["hg"],
             "ag": f["ag"], "seed": rng.randint(1, 10 ** 6), "att": f["att"], "rate": f["att_rate"]},
            "pos" if (f["att_rate"] or 0) >= .25 else "neu", 150, rng.randint(30, 70))
    # 5. neutral / media account
    nm, nh, nk = rng.choice(NEUTRAL_HANDLES)
    add({"name": nm, "handle": nh, "team": None, "kind": nk}, _neutral_text(rng, f, rnd),
        {"kind": "scoreboard", "team": f["h"], "opp": f["a"], "hn": f["hn"], "an": f["an"], "hg": f["hg"],
         "ag": f["ag"], "seed": rng.randint(1, 10 ** 6)} if rng.random() < .3 else None, "neu", 420, rng.randint(1, 8))
    return posts


def build_feed(config, matches, round_dates=None):
    names = {t["team_id"]: t["name"] for t in config["teams"]}
    seed = config.get("season_seed", 0)
    team_ids = list(names)
    round_dates = round_dates or {}
    feed = []
    for m in sorted(matches, key=lambda x: (x.get("stage", "regular") != "regular", x["round"], x["home_id"])):
        pos = _table_before(matches, m["round"], team_ids)
        feed.extend(posts_for_match(m, names, matches, seed, pos, round_dates.get(m["round"], "")))
    return feed
