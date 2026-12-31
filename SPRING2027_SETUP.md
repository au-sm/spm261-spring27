# AU Soccer League: Spring 2027 setup

This repo is a clean copy of the Fall 2026 league (spm261.01_simul). It has no fall student data.
It has 14 placeholder teams, a fresh player pool, a 14-team schedule, and the phase set to pre-draft.

## Before the first class
1. **New Google Sheet and Apps Script.** Create a new Sheet. Open Extensions > Apps Script, paste in `backend.gs`, then Deploy > Web app.
2. **Web App URL.** Done 2026-12-17: the spring backend URL is in `assets/config.js` and `engine/pull_submissions.py`.
3. **Students.** Put each owner's name in `data/league_config.json`. Put owners and PINs in the Sheet's Teams tab. Don't type real PINs into `backend.gs`, because this repo is public.
4. **Season dates.** Done: Draft Jan 21, 2027; 14 teams, 13 rounds on Thursdays Jan 28 to Apr 29 (no byes); trade sessions close at Rounds 4, 7 and 10; clause check at Round 13 (top 5 / 8 / 13); spring break Mar 13-21 skipped; three trade sessions with Owners' Meetings Tue Feb 9, Mar 2, Mar 30 (in `data/season_calendar.json` and `data/deals.json`).
5. **Automatic updates.** Add the repo secrets the workflow needs, then re-enable the `schedule:` lines in `.github/workflows/auto-resolve.yml`. They are turned off for now.
6. The league was cut from 15 to 14 teams on 2026-12-31 (Team 15 removed; player pool kept). If the team count changes again, change `n_teams` in `data/league_config.json`. Then re-run `engine/generate_players.py`, `engine/generate_schedule.py` and `engine/generate_local_tv_deals.py --n-teams N`, and regenerate the pages.

## The app: install, login and the instructor page (new for Spring 2027)

The site is now an installable web app (PWA). Students open
`https://au-sm.github.io/spm261-spring27/team/`, pick their team, type their
4-digit PIN **once**, and stay signed in on that device until the end of the
semester. The device keeps only a random session token, never the PIN.
Every form then submits for the signed-in team automatically (the team and
PIN boxes are hidden). The old team + PIN boxes still work as a fallback
whenever a student is not signed in.

Until the real Web App URL is in `assets/config.js`, the app shows a calm
"League opens soon" screen instead of the login form.

### Switch it on (Google Apps Script)
1. Open the Sheet > Extensions > Apps Script. Replace ALL code with the current `backend.gs` and save.
2. Project Settings (gear icon) > Script Properties > Add script property:
   - `ADMIN_PIN` = a PIN only you know (for the instructor page). Never type it into this repo.
   - optional `SEMESTER_END` = e.g. `2027-05-15`. Student sign-ins expire at the end of that day
     (default: 2027-05-31).
   - keep `GEMINI_API_KEY` (AI Coach) as before.
3. Put each owner's real 4-digit PIN in the Sheet's **Teams** tab, column `pin`. Format that column as
   Plain text (Format > Number > Plain text) so PINs like 0427 keep the leading zero.
   A team with a blank PIN cannot sign in at all.
4. Deploy > Manage deployments > edit (pencil) > Version: **New version** > Deploy. The /exec URL stays
   the same. (First time only: Deploy > New deployment > Web app, Execute as **Me**, Who has access
   **Anyone**, then paste the URL into `assets/config.js` and `engine/pull_submissions.py`.)
5. The **Sessions** tab (token | team_id | created | expires | revoked) is created automatically on the
   first sign-in. Do not share it: the tokens in it are live sign-ins. Typing TRUE in `revoked` signs
   that device out (takes effect within 5 minutes).

### Security rules built in
- 5 wrong PINs for one team (login or any PIN form) lock that team for 15 minutes. Same for the admin PIN.
- Sessions are checked on the server for every submission; a token only works for its own team.
- The admin PIN lives only in Script Properties.

### Instructor page
**Any team as the instructor:** on the normal login page (`/team/`) or any team + PIN form, pick any team and type your `ADMIN_PIN` instead of the team PIN. You are then signed in as that team. Sign out to switch teams.

`https://au-sm.github.io/spm261-spring27/admin/` (not linked in the menus). Sign in with `ADMIN_PIN`.
It shows every team's lineup status for a round, how many devices are signed in, lockouts, and lets you
reset a team's PIN (this also signs that team's devices out) or sign all students out.

### Lineup deadline countdown
My Team counts down to the next match day in `data/season_calendar.json` (`match_day_schedule`). The
deadline time is `lineup_deadline_time` in that file if you add it (24-hour local time, e.g. `"09:30"`);
without it the app uses 08:00 on match day. Set it to match the time you actually resolve rounds.

### Notifications
In-app alerts (bell) and phone/desktop notifications fire only while the app is open or comes back to
the foreground (it re-checks the data every 3 minutes). There is no push server, so nothing arrives
while the app is closed.

### When you change the shell
If you edit `assets/app.css`, `assets/app.js`, `assets/myteam.js` or `sw.js`, bump `APP_VERSION` in
`engine/site_nav.py` and `VERSION` in `sw.js` to the same new value, then regenerate the pages. That
replaces the installed app's cached copy on students' phones.


## Admin key for the data-export workflow
In Script Properties add `ADMIN_KEY` with a new random value. Add the same value as the repo secret `ADMIN_KEY` in GitHub (Settings > Secrets > Actions). It is no longer written in backend.gs.
