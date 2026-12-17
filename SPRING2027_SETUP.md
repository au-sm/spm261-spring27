# SPM261 Soccer League: Spring 2027 setup

This repo is a clean copy of the Fall 2026 league (spm261.01_simul). It has no fall student data.
It has 15 placeholder teams, a fresh player pool, a 15-team schedule, and the phase set to pre-draft.

## Before the first class
1. **New Google Sheet and Apps Script.** Create a new Sheet. Open Extensions > Apps Script, paste in `backend.gs`, then Deploy > Web app.
2. **Paste the Web App URL** in place of `PASTE_NEW_APPS_SCRIPT_WEB_APP_URL_HERE` in `assets/config.js` and in `engine/pull_submissions.py`.
3. **Students.** Put each owner's name in `data/league_config.json`. Put owners and PINs in the Sheet's Teams tab. Don't type real PINs into `backend.gs`, because this repo is public.
4. **Season dates.** Update `data/season_calendar.json`. The dates are still the fall ones.
5. **Automatic updates.** Add the repo secrets the workflow needs, then re-enable the `schedule:` lines in `.github/workflows/auto-resolve.yml`. They are turned off for now.
6. If the team count isn't 15, change `n_teams` in `data/league_config.json`. Then re-run `engine/generate_players.py`, `engine/generate_schedule.py` and `engine/generate_local_tv_deals.py --n-teams N`, and regenerate the pages.
