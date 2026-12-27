"""
The unattended orchestrator. Run on a schedule (see
.github/workflows/auto-resolve.yml, every 30 minutes) with no human
involved: pulls live submissions, decides the ONE thing (if anything)
that's due to happen, does it, regenerates every page, and exits.
Idempotent -- running it again with nothing new due is a clean no-op.

Decision order each run:
  1. Always sync team names from the Sheet (cheap, safe, no side effects
     beyond that one field).
  2. If the season is still pre-draft AND today >= draft_day: resolve
     the draft, exactly once (phase flips to "draft" right after so a
     later run never re-drafts).
  3. Else, find the next round whose match day has arrived and that
     hasn't been resolved yet; resolve it (using whatever lineups were
     actually submitted -- resolve_round.py's own fallback already
     auto-lineups anyone who didn't submit, same as it always has).
     Loops until caught up to today in case a run was missed (a
     doubleheader match day, or the workflow didn't fire for a while).

Prints a plain summary of what it did (or "nothing due") -- that's
what shows up in the GitHub Actions log, the only place this run's
story lives since no human is watching it happen.
"""
import datetime
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

import pull_submissions


def load_json(name):
    with open(os.path.join(BASE, "data", name)) as f:
        return json.load(f)


def save_json(name, data):
    with open(os.path.join(BASE, "data", name), "w") as f:
        json.dump(data, f, indent=2)


def run(cmd):
    print("  $", " ".join(cmd))
    result = subprocess.run(cmd, cwd=BASE, capture_output=True, text=True)
    print(result.stdout)
    if result.returncode != 0:
        print(result.stderr, file=sys.stderr)
        raise SystemExit(f"command failed: {' '.join(cmd)}")


def regenerate_all_pages():
    print("Regenerating all pages...")
    run(["python3", "engine/generate_headshots.py"])  # cartoon headshot per player (shirt follows the current club)
    run(["python3", "engine/fan_metrics.py"])  # books jersey money + fan satisfaction first, so every page and the scorecard see it
    run(["python3", "engine/render_home.py"])
    run(["python3", "engine/render_budget_site.py"])
    run(["python3", "engine/render_rulebook.py"])
    run(["python3", "engine/render_sponsorship_site.py"])
    run(["python3", "engine/render_tv_site.py"])
    run(["python3", "engine/render_attendance_site.py"])
    run(["python3", "engine/render_matchday_replay.py"])
    run(["python3", "engine/render_broadcast_site.py"])
    run(["python3", "engine/render_draftboard_site.py"])
    run(["python3", "engine/render_schedule_site.py"])
    run(["python3", "engine/render_scoreboard.py"])
    run(["python3", "engine/render_trade_site.py"])
    run(["python3", "engine/render_owners_meeting_site.py"])
    run(["python3", "engine/render_scouting_site.py"])
    run(["python3", "engine/render_player_stats.py"])
    run(["python3", "engine/render_analytics.py"])  # writes analytics/ + data-dashboard/ + data/analytics.json directly
    run(["python3", "engine/render_health_site.py"])
    run(["python3", "engine/render_training_site.py"])
    run(["python3", "engine/render_tickets_site.py"])
    run(["python3", "engine/render_fanzone_site.py"])
    run(["python3", "engine/render_fans_site.py"])
    run(["python3", "engine/build_coach_context.py"])  # reads rulebook/index.html, so after render_rulebook
    run(["python3", "engine/render_coach_site.py"])
    run(["python3", "engine/render_assistant_site.py"])
    run(["python3", "engine/render_negotiate_site.py"])
    run(["python3", "engine/render_tvrep_site.py"])
    run(["python3", "engine/generate_players_json.py"])
    run(["python3", "engine/render_app_pages.py"])  # team/ (My Team + login) and admin/
    # dashboard has no __main__ CLI entry -- render inline exactly like every
    # manual regenerate this project has done all along
    script = '''
import sys, os, json
sys.path.insert(0, "engine")
import render_dashboard
def load(name):
    with open(os.path.join("data", name)) as f:
        return json.load(f)
config = load("league_config.json")
players = render_dashboard.load_players()
deals = load("deals.json")
matches = load("matches.json")
schedule = load("schedule.json")
calendar = load("season_calendar.json")
injuries = load("player_injuries.json") if os.path.exists("data/player_injuries.json") else {}
html = render_dashboard.render(players, config, deals, matches, schedule, calendar, injuries)
render_dashboard.write_both(html)  # dashboard/ (Lineup) + league-dashboard/ (Dashboard menu)
print("dashboard OK")
'''
    result = subprocess.run(["python3", "-c", script], cwd=BASE, capture_output=True, text=True)
    print(result.stdout)
    if result.returncode != 0:
        print(result.stderr, file=sys.stderr)
        raise SystemExit("dashboard regeneration failed")

    # copy every generated index.html into its GitHub Pages path
    mapping = {
        "home/index.html": "index.html",
        "dashboard/index.html": "dashboard/index.html",
        "budget-site/index.html": "budget/index.html",
        "rulebook/index.html": "rulebook/index.html",
        "sponsorship-site/index.html": "sponsorship/index.html",
        "tv-site/index.html": "tv/index.html",
        "attendance-site/index.html": "attendance/index.html",
        "matchday-replay/index.html": "matchday-replay/index.html",
        "draftboard-site/index.html": "draftboard/index.html",
        "schedule-site/index.html": "schedule/index.html",
        "scoreboard-site/index.html": "scoreboard/index.html",
        "trade-site/index.html": "trade/index.html",
        "owners-meeting-site/index.html": "owners-meeting/index.html",
        "scouting-site/index.html": "scouting/index.html",
        "player-stats-site/index.html": "player-stats/index.html",
        "fans-site/index.html": "fans/index.html",
        "health-site/index.html": "health/index.html",
        "training-site/index.html": "training/index.html",
        "broadcast-site/index.html": "broadcast/index.html",
        "tickets-site/index.html": "tickets/index.html",
        "fanzone-site/index.html": "fanzone/index.html",
        "coach-site/index.html": "coach/index.html",
        "assistant-site/index.html": "assistant/index.html",
        "negotiate-site/index.html": "negotiate/index.html",
        "tv-rep-site/index.html": "tv-rep/index.html",
    }
    for src, dst in mapping.items():
        src_path = os.path.join(BASE, src)
        dst_path = os.path.join(BASE, dst)
        os.makedirs(os.path.dirname(dst_path), exist_ok=True)
        with open(src_path) as f:
            content = f.read()
        with open(dst_path, "w") as f:
            f.write(content)

    sys.path.insert(0, os.path.join(BASE, "engine"))
    import site_nav
    # hand-authored pages: refresh the shared head tags + header between
    # their <!--AUL_HEAD--> / <!--AUL_NAV--> markers
    for folder, key in (("walkthrough", "walkthrough"), ("submit", "dashboard")):
        wt = os.path.join(BASE, folder, "index.html")
        with open(wt) as f:
            page = f.read()
        for tag, html in (("AUL_HEAD", site_nav.HEAD_TAGS), ("AUL_NAV", site_nav.render_nav(key))):
            start = page.index(f"<!--{tag}-->") + len(f"<!--{tag}-->")
            end = page.index(f"<!--/{tag}-->")
            page = page[:start] + html + page[end:]
        with open(wt, "w") as f:
            f.write(page)


def find_date_for_round(calendar, round_num):
    for entry in calendar["match_day_schedule"]:
        if round_num in entry["rounds"]:
            return entry["date"]
    return None


def total_rounds(calendar):
    return sum(len(e["rounds"]) for e in calendar["match_day_schedule"])


def inject_pins(team_pin_by_id):
    """Writes real PINs into data/league_config.json ON DISK, temporarily,
    so the resolve_draft.py / resolve_round.py subprocesses (which read
    league_config.json fresh off disk themselves) can validate against
    them. MUST be paired with strip_pins() before this process exits --
    the committed file this repo tracks never carries pins, since this
    repo is public. See inject/strip calls in main()'s try/finally."""
    config = load_json("league_config.json")
    for t in config["teams"]:
        pin = team_pin_by_id.get(str(t["team_id"]))
        if pin:
            t["pin"] = pin
    save_json("league_config.json", config)


def strip_pins():
    """Undoes inject_pins() -- always call this before the process exits,
    success or failure, so a committed league_config.json never carries a
    real PIN. See main()'s try/finally."""
    config = load_json("league_config.json")
    for t in config["teams"]:
        t.pop("pin", None)
    save_json("league_config.json", config)


def resolve_draft_now():
    print("\n=== Resolving the draft ===")
    run(["python3", "engine/resolve_draft.py"])
    config = load_json("league_config.json")
    config["phase"] = "draft"
    save_json("league_config.json", config)
    return "resolved the draft"


def resolve_round_now(round_num, team_name_by_id, team_pin_by_id, lineups, ticket_plans=None):
    print(f"\n=== Resolving round {round_num} ===")
    csv_path, n_submitted = pull_submissions.write_lineup_csv(lineups, round_num, team_name_by_id, team_pin_by_id)
    print(f"  {n_submitted} lineup submission(s) found for round {round_num}")
    tickets_path, n_plans = pull_submissions.write_ticket_plans(ticket_plans, round_num)
    print(f"  {n_plans} ticket plan(s) found for round {round_num}")
    run(["python3", "engine/resolve_round.py", "--round", str(round_num), "--csv", csv_path,
         "--tickets", tickets_path])
    return f"resolved round {round_num}"


def resolve_sponsorship_deals(sheet_sponsorship_deals):
    """Applies every Sheet sponsorship_deal row not yet reflected in
    team_finances.json's sponsors_owned. Sponsorship can be negotiated any
    time after the draft (no match-day gate the way round resolution has),
    so this runs unconditionally every cycle once a team has a roster.
    The Sheet already resolved base-vs-negotiate into concrete final_revenue
    / final_clause numbers at submission time, so this only ever needs
    --live -- there is no separate base/negotiate branch here."""
    actions = []
    for d in pull_submissions.unapplied_sponsorship_deals(sheet_sponsorship_deals):
        print(f"\n=== Applying sponsorship deal: team {d['team_id']} / {d['brand']} ===")
        cmd = [
            "python3", "engine/resolve_sponsorship_pick.py",
            "--team", str(d["team_id"]), "--brand", d["brand"],
            "--live", "--final-revenue", str(int(d["final_revenue"])),
            "--final-clause", d["final_clause"],
        ]
        if d.get("rep_team_id") not in (None, "", "null"):
            cmd += ["--sponsor-rep-team", str(d["rep_team_id"])]
        run(cmd)
        # resolve_sponsorship_pick.py prints its refusals and exits 0, so
        # check the deal actually landed before reporting it as signed
        if pull_submissions.unapplied_sponsorship_deals([d]):
            print(f"!!! sponsorship deal NOT applied: team {d['team_id']} / {d['brand']} -- see output above", file=sys.stderr)
            continue
        actions.append(f"sponsorship: team {d['team_id']} signed {d['brand']} ({d['category']})")
    return actions


def resolve_local_tv_deals(sheet_local_tv_deals):
    """Applies every Sheet local_tv_deal row not yet reflected as
    'negotiated' in data/local_tv_deals.json. Same no-gate reasoning as
    resolve_sponsorship_deals -- runs unconditionally once a team has a
    roster, since Local TV negotiation isn't tied to a round date either.
    The Sheet already resolved base-vs-negotiate into concrete
    final_revenue / final_clause numbers at submission time (see
    backend.gs's local_tv_deal handler), so this only ever needs
    --live -- same as resolve_sponsorship_deals, there is no separate
    base/negotiate branch here."""
    actions = []
    for d in pull_submissions.unapplied_local_tv_deals(sheet_local_tv_deals):
        print(f"\n=== Applying local TV deal: team {d['team_id']} ===")
        cmd = [
            "python3", "engine/resolve_local_tv_pick.py",
            "--team", str(d["team_id"]), "--live",
            "--final-revenue", str(int(d["final_revenue"])),
            "--final-clause", str(d["final_clause"]),
        ]
        if d.get("rep_team_id") not in (None, "", "null"):
            cmd += ["--network-rep-team", str(d["rep_team_id"])]
        run(cmd)
        actions.append(f"local TV: team {d['team_id']} negotiated a rate")
    return actions


def resolve_health_treatments(rows):
    """Applies Player Health Hub requests (engine/health.py) for the next
    unplayed round. Runs every cycle like sponsorship/trades, so a request
    lands within one cycle and the Dashboard condition report reflects it
    before the lineup deadline."""
    if not rows:
        return []
    import health
    import render_dashboard
    import resolve_trade
    config = load_json("league_config.json")
    finances = load_json("team_finances.json")
    trades_state = resolve_trade.load_trades_state()
    injuries_path = os.path.join(BASE, "data", "player_injuries.json")
    injuries = load_json("player_injuries.json") if os.path.exists(injuries_path) else {}

    def cash_before_medical(tid):
        return resolve_trade.team_available_cash(finances, config, trades_state, tid) + health.team_spend(tid)

    _state, actions = health.apply_requests(rows, config, render_dashboard.load_players(),
                                            injuries, cash_before_medical)
    if actions:
        save_json("player_injuries.json", injuries)
    return actions


def resolve_trades(trade_proposals):
    """Writes the current trade_proposals export to a temp file and lets
    resolve_trade.py do the real work (roster ownership, the salary cap,
    the 3-player season limit, and the Round 6 deadline -- see that
    script's own docstring for why none of that can happen in
    backend.gs). Runs unconditionally every cycle, same as sponsorship/
    local TV, since it needs to catch newly-accepted trades AND
    re-check anything still sitting accepted-but-unapplied against
    today's deadline."""
    # runs even with no proposals so a closed session's missed-move fines are assessed
    proposals_path = os.path.join(BASE, "_pulled_trade_proposals.json")
    with open(proposals_path, "w") as f:
        json.dump(trade_proposals, f)

    trades_path = os.path.join(BASE, "data", "trades.json")
    before = load_json("trades.json") if os.path.exists(trades_path) else {"applied": [], "voided": []}
    before_ids = {t["proposal_id"] for t in before.get("applied", [])} | {t["proposal_id"] for t in before.get("voided", [])}

    # free-agent claims wait for waivers: processed on an explicit request,
    # and always right before a round is simulated so none are stranded
    waivers = os.environ.get("PROCESS_WAIVERS") == "1" or os.environ.get("RESOLVE_ROUNDS") == "1"
    run(["python3", "engine/resolve_trade.py", "--proposals-file", proposals_path]
        + (["--process-waivers"] if waivers else []))

    after = load_json("trades.json")
    actions = []
    for t in after.get("applied", []):
        if t["proposal_id"] not in before_ids:
            actions.append(f"trade applied: team {t['proposer_team_id']} <-> team {t['receiver_team_id']}")
    for t in after.get("voided", []):
        if t["proposal_id"] not in before_ids:
            actions.append(f"trade voided: {t.get('void_reason', '')}")
    for key, label in (("missed_move_fines", "missed-move fine"), ("missed_meeting_fines", "missed Owners' Meeting fine")):
        for sess, fines in after.get(key, {}).items():
            for tid in fines:
                if tid not in before.get(key, {}).get(sess, {}):
                    actions.append(f"{label}: team {tid}, session {int(sess) + 1}")
    return actions


def write_owners_meeting(data):
    """Owners' Meeting room posts + in-class attendance from the Sheet ->
    data/owners_meeting.json (read by resolve_trade.py for the meeting fine
    and by the Owners' Meeting page). Skipped if the backend predates it."""
    if not isinstance(data, dict):
        return
    out = {"posts": [{"session": p.get("session"), "team_id": p.get("team_id"), "text": p.get("text", ""),
                      "kind": p.get("kind", ""), "at": p.get("at", "")} for p in data.get("posts", [])],
           "attendance": {str(k): [str(t) for t in v] for k, v in (data.get("attendance") or {}).items()}}
    with open(os.path.join(BASE, "data", "owners_meeting.json"), "w") as f:
        json.dump(out, f, indent=1)


def write_fan_replies(rows):
    """FanReplies tab -> data/fan_replies.json (no reply text, which stays on the Fan Zone page):
    who answered which fan post, and how fans took it (tone -2..+2, rated by the backend).
    engine/fan_metrics.py turns this into the Fan Satisfaction reply effect."""
    if rows is None:
        return
    out = [{"team_id": int(r["team_id"]), "post_id": str(r["post_id"]),
            "tone": 0 if r.get("tone") in (None, "") else max(-2, min(2, int(r["tone"])))}
           for r in rows if str(r.get("team_id", "")).lstrip("-").isdigit() and r.get("post_id")]
    with open(os.path.join(BASE, "data", "fan_replies.json"), "w") as f:
        json.dump(out, f, indent=1)


def write_training_plans(rows):
    """TrainingPlans tab -> data/training_plans.json (engine/training.py
    reads it when a round resolves). Skipped if the backend predates it."""
    if rows is None:
        return
    import training
    with open(os.path.join(BASE, "data", "training_plans.json"), "w") as f:
        json.dump(training.plans_from_rows(rows), f, indent=1)


def main():
    print(f"auto_resolve.py run at {datetime.datetime.utcnow().isoformat()}Z")
    export = pull_submissions.fetch_admin_export()
    sheet_teams = export["teams"]
    names_changed = pull_submissions.sync_team_names(sheet_teams)
    pull_submissions.write_draft_boards(export["draft_boards"])
    import coach_mood  # head coach talk mood from the Sheet's CoachMood tab
    coach_mood.write_talk(export.get("coach_mood", []))
    write_owners_meeting(export.get("owners_meeting"))
    write_training_plans(export.get("training_plans"))
    write_fan_replies(export.get("fan_replies"))
    team_name_by_id = {str(t["id"]): t["name"] for t in sheet_teams}
    team_pin_by_id = {str(t["id"]): t["pin"] for t in sheet_teams}

    # PINs go onto disk ONLY for the duration of this try block, so
    # resolve_draft.py / resolve_round.py (which read league_config.json
    # fresh off disk) can validate them -- strip_pins() in `finally`
    # guarantees they're gone again before this process exits, success
    # or failure, since the file this writes is committed to a PUBLIC repo.
    inject_pins(team_pin_by_id)
    try:
        config = load_json("league_config.json")
        calendar = load_json("season_calendar.json")
        today = datetime.date.today().isoformat()

        actions = []
        if names_changed:
            actions.append("synced renamed team(s) from the Sheet")

        # Head Coach + Owner Assistant hires (engine/staff.py): salaries are
        # paid from the budget at hiring; hiring closes when Round 1 is played
        import staff
        _staff_before = json.dumps(staff.state(reload=True), sort_keys=True)
        staff.update(export, config, lock=config.get("current_round", 0) >= 1)
        if json.dumps(staff.state(), sort_keys=True) != _staff_before:
            actions.append("updated club staff hires (Head Coach / Owner Assistant)")

        if config["phase"] == "pre-draft" and os.path.exists(os.path.join(BASE, "data", "starter_packs.json")):
            # live draft (starter packs + rounds in class): only finalize once the
            # instructor has closed the last round on the Live Draft page
            import finalize_live_draft
            done, msg = finalize_live_draft.finalize(export.get("live_draft"))
            print(("" if done else "NOOP: ") + msg)
            if done:
                config = load_json("league_config.json")
                config["phase"] = "draft"
                save_json("league_config.json", config)
                actions.append("finalized the live draft")
        elif config["phase"] == "pre-draft":
            if today >= calendar["draft_day"]:
                actions.append(resolve_draft_now())
                config = load_json("league_config.json")  # re-read post-draft state
            else:
                print(f"NOOP: today ({today}) is before draft day ({calendar['draft_day']})")

        # Sponsorship and Local TV negotiation aren't tied to a round date --
        # a team can submit either any time after it has a drafted roster --
        # so these run unconditionally every cycle rather than being gated
        # by today's date the way draft/round resolution are. They run BEFORE
        # any round is resolved, so Health Hub requests (and trades) submitted
        # ahead of a simulation apply to that round instead of being voided as
        # "already played" (bug hit SPM261 Round 5 on 2026-10-29).
        if config["phase"] != "pre-draft":
            actions.extend(resolve_sponsorship_deals(export.get("sponsorship_deals", [])))
            actions.extend(resolve_local_tv_deals(export.get("local_tv_deals", [])))
            actions.extend(resolve_trades(export.get("trade_proposals", [])))
            actions.extend(resolve_health_treatments(export.get("health_treatments", [])))
            config = load_json("league_config.json")

        # Match results stay hidden until the instructor explicitly asks for a
        # simulation: scheduled runs never resolve rounds. A manual run with
        # RESOLVE_ROUNDS=1 resolves exactly the next round, regardless of date.
        manual = os.environ.get("RESOLVE_ROUNDS") == "1"
        if config["phase"] in ("draft", "season") and manual:
            next_round = config.get("current_round", 0) + 1
            if next_round <= total_rounds(calendar):
                if next_round == 1:
                    staff.update(export, config, lock=True)   # hiring closes; unhired teams get the cheapest free staff
                actions.append(resolve_round_now(next_round, team_name_by_id, team_pin_by_id, export["lineups"],
                                               export.get("ticket_plans", [])))
                config = load_json("league_config.json")
                # the round just played may have closed a trade session
                actions.extend(resolve_trades([]))
        elif config["phase"] in ("draft", "season"):
            print("Round resolution is manual-only: skipping (set RESOLVE_ROUNDS=1).")

        if False:
            rounds_total = total_rounds(calendar)
            # loop in case more than one due round is unresolved (a missed
            # scheduled run, or a doubleheader match day)
            while True:
                next_round = config.get("current_round", 0) + 1
                if next_round > rounds_total:
                    break
                target_date = find_date_for_round(calendar, next_round)
                if not target_date or today < target_date:
                    break
                actions.append(resolve_round_now(next_round, team_name_by_id, team_pin_by_id, export["lineups"],
                                               export.get("ticket_plans", [])))
                config = load_json("league_config.json")


        if actions:
            regenerate_all_pages()
            print("\nACTIONS TAKEN:")
            for a in actions:
                print(" -", a)
        else:
            print("\nNOOP: nothing due this run.")
    finally:
        strip_pins()

    # keep the Google Sheet "Players per Team" tab in sync (non-fatal)
    try:
        import push_roster_tab
        print("Roster tab:", push_roster_tab.push(os.environ.get("ADMIN_KEY", "")))
    except Exception as exc:
        print("Roster tab sync skipped:", exc)

    # instructor-only "Forfeits" tab in the Google Sheet (non-fatal; never on the public site)
    try:
        import push_forfeit_tab
        print("Forfeits tab:", push_forfeit_tab.push(os.environ.get("ADMIN_KEY", "")))
    except Exception as exc:
        print("Forfeits tab sync skipped:", exc)

    # write a marker file the workflow uses to decide whether to commit
    with open(os.path.join(BASE, "_auto_resolve_actions.txt"), "w") as f:
        f.write("\n".join(actions))


if __name__ == "__main__":
    main()
