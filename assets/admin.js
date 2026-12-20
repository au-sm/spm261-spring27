/* Instructor page (admin/index.html). Sign in with the admin PIN that is
   stored ONLY in Apps Script Script Properties (ADMIN_PIN). The server
   returns a 12-hour instructor token, kept in sessionStorage for this tab
   only. Shows every team's lineup status for a round, active sessions and
   lockouts; resets a team PIN; signs a team's devices out. */
(function () {
  'use strict';
  var A = window.AUL, P = window.AUL_PAGE || {}, esc = A.esc;
  var app = document.getElementById('aul-app');
  var KEY = 'aul-admin-token';

  function tok() { try { return sessionStorage.getItem(KEY); } catch (e) { return null; } }
  function setTok(t) { try { if (t) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY); } catch (e) { } }

  function login(note) {
    if (!A.backendReady()) {
      app.innerHTML = '<section class="aul-login"><div class="aul-card"><h1>Instructor</h1><div class="aul-soon"><b>Backend not connected</b>Paste the Apps Script Web App URL into assets/config.js first (see SPRING2027_SETUP.md).</div></div></section>';
      return;
    }
    app.innerHTML = '<section class="aul-login"><div class="aul-card"><h1>Instructor</h1><p class="tag">League office sign-in</p>' +
      '<form class="aul-form" id="ad-form"><label>Admin PIN<input id="ad-pin" type="password" autocomplete="off" inputmode="numeric" required></label>' +
      '<button class="aul-btn" type="submit">Sign in</button><p class="aul-msg" id="ad-msg" role="alert">' + esc(note || '') + '</p></form></div></section>';
    document.getElementById('ad-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var pin = document.getElementById('ad-pin'), msg = document.getElementById('ad-msg');
      msg.className = 'aul-msg'; msg.textContent = 'Checking…';
      A.post({ type: 'admin_login', admin_pin: pin.value }).then(function (r) {
        pin.value = '';
        if (r && r.ok) { setTok(r.admin_token); overview(); }
        else { msg.className = 'aul-msg err'; msg.textContent = (r && r.error) || 'Sign-in failed.'; }
      }).catch(function () { msg.className = 'aul-msg err'; msg.textContent = 'Could not reach the league server.'; });
    });
  }

  function overview(round) {
    if (!tok()) return login();
    var rIn = round;
    var go = function (cal) {
      var dl = A.nextDeadline(cal);
      if (!rIn) rIn = dl ? dl.round : 1;
      return A.post({ type: 'admin_overview', admin_token: tok(), round: rIn });
    };
    A.json('data/season_calendar.json').catch(function () { return null; }).then(go).then(function (r) {
      if (!r || !r.ok) { setTok(null); return login(r && r.error); }
      var done = r.teams.filter(function (t) { return t.lineup_submitted; }).length;
      app.innerHTML = '<section class="aul-card aul-admin aul-in"><h2>League office</h2>' +
        '<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:end;margin-bottom:12px">' +
        '<label class="aul-form" style="display:grid"><span style="font-size:12px;font-weight:800;color:var(--muted)">ROUND</span><input id="ad-round" type="number" min="1" max="40" value="' + esc(r.round) + '" style="width:110px;padding:0 10px;border:1.5px solid var(--line);background:var(--surface);color:var(--ink)"></label>' +
        '<button class="aul-btn ghost" id="ad-refresh" type="button">Refresh</button>' +
        '<button class="aul-btn ghost" id="ad-revoke-all" type="button">Sign out all students</button>' +
        '<button class="aul-btn ghost" id="ad-out" type="button">Leave</button>' +
        '<p style="margin:0 0 0 auto;font-weight:800">' + done + ' / ' + r.teams.length + ' lineups in for Round ' + esc(r.round) + '</p></div>' +
        '<table><thead><tr><th>Team</th><th>Lineup</th><th>Devices</th><th>PIN</th><th>Actions</th></tr></thead><tbody>' +
        r.teams.map(function (t) {
          return '<tr><td><div style="display:flex;gap:8px;align-items:center">' + A.badge(t.id, t.name, 28) + '<div><b>' + esc(t.name) + '</b><br><small>' + esc(t.owner) + '</small></div>' +
            '<button class="aul-btn" type="button" data-view="' + esc(t.id) + '" style="min-height:40px;font-size:13px;margin-left:auto">View</button></div></td>' +
            '<td>' + (t.lineup_submitted ? '<span class="aul-pill yes">In</span><br><small>' + esc(String(t.submitted_at || '').slice(0, 16).replace('T', ' ')) + '</small>' : '<span class="aul-pill no">Missing</span>') + '</td>' +
            '<td>' + t.active_sessions + (t.locked ? ' <span class="aul-pill no">Locked</span>' : '') + '</td>' +
            '<td>' + (t.pin_set ? 'set' : '<span class="aul-pill no">not set</span>') + '</td>' +
            '<td><div style="display:flex;gap:6px;flex-wrap:wrap"><input aria-label="New PIN for ' + esc(t.name) + '" data-pin="' + esc(t.id) + '" inputmode="numeric" maxlength="4" placeholder="new PIN" style="width:96px;padding:0 8px;border:1.5px solid var(--line);background:var(--surface);color:var(--ink)">' +
            '<button class="aul-btn ghost" type="button" data-reset="' + esc(t.id) + '" style="min-height:44px;font-size:13px">Reset PIN</button>' +
            '<button class="aul-btn ghost" type="button" data-revoke="' + esc(t.id) + '" style="min-height:44px;font-size:13px">Sign out</button></div></td></tr>';
        }).join('') + '</tbody></table><p class="aul-msg" id="ad-msg" role="status"></p></section>';
      var msg = document.getElementById('ad-msg');
      document.getElementById('ad-refresh').onclick = function () { overview(Number(document.getElementById('ad-round').value) || null); };
      document.getElementById('ad-out').onclick = function () { setTok(null); login(); };
      document.getElementById('ad-revoke-all').onclick = function () {
        if (!confirm('Sign every student device out? They will need their PIN again.')) return;
        A.post({ type: 'admin_revoke', admin_token: tok(), team_id: 'all' }).then(function (x) { msg.textContent = x.ok ? x.sessions_revoked + ' sessions signed out.' : x.error; });
      };
      app.querySelectorAll('[data-reset]').forEach(function (b) {
        b.onclick = function () {
          var id = b.dataset.reset, inp = app.querySelector('[data-pin="' + id + '"]'), pin = inp.value.trim();
          if (!/^\d{4}$/.test(pin)) { msg.className = 'aul-msg err'; msg.textContent = 'A PIN is exactly 4 digits.'; return; }
          A.post({ type: 'admin_reset_pin', admin_token: tok(), team_id: id, new_pin: pin }).then(function (x) {
            inp.value = '';
            msg.className = 'aul-msg' + (x.ok ? ' ok' : ' err');
            msg.textContent = x.ok ? 'PIN reset. ' + x.sessions_revoked + ' device(s) signed out. Tell the owner the new PIN in person.' : x.error;
          });
        };
      });
      app.querySelectorAll('[data-view]').forEach(function (b) {
        b.onclick = function () { detail(b.dataset.view, r.round); };
      });
      app.querySelectorAll('[data-revoke]').forEach(function (b) {
        b.onclick = function () {
          A.post({ type: 'admin_revoke', admin_token: tok(), team_id: b.dataset.revoke }).then(function (x) {
            msg.className = 'aul-msg' + (x.ok ? ' ok' : ' err');
            msg.textContent = x.ok ? x.sessions_revoked + ' device(s) signed out.' : x.error;
          });
        };
      });
    }).catch(function () { app.innerHTML = '<p class="aul-msg err">Could not reach the league server.</p>'; });
  }


  /* ---------- one team, everything: public data + every Sheet row about it ---------- */
  var TAB_TITLES = {
    'DraftBoards': 'Draft board', 'Lineups': 'Lineups', 'SponsorshipDeals': 'Sponsorship deals',
    'LocalTVDeals': 'Local TV deal', 'TradeProposals': 'Trades', 'HealthTreatments': 'Health treatments',
    'Coach Log': 'Head Coach conversations', 'Negotiations': 'AI Sponsor Rep + AI TV Rep negotiations'
  };
  function money(n) { n = Number(n) || 0; return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US'); }
  function cell(v, pname) {
    var s = v == null ? '' : String(v);
    if (/^\[[\d,\s]*\]$/.test(s)) {                       // a JSON list of player ids
      try { s = JSON.parse(s).map(function (id) { return pname[id] || ('#' + id); }).join(', '); } catch (e) { }
    } else if (/^\d{4}-\d\d-\d\dT/.test(s)) { s = s.slice(0, 16).replace('T', ' '); }
    if (s.length > 160) return '<details><summary>' + esc(s.slice(0, 140)) + '&hellip;</summary>' + esc(s) + '</details>';
    return esc(s);
  }
  function tabTable(name, t, pname) {
    var n = t && t.rows ? t.rows.length : 0;
    var body = !n ? '<p style="color:var(--muted);margin:4px 0 0">Nothing yet.</p>' :
      '<div style="overflow-x:auto"><table><thead><tr>' + t.header.map(function (h) { return '<th>' + esc(h.replace(/_/g, ' ')) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + t.rows.map(function (row) {
        return '<tr>' + row.map(function (c) { return '<td style="vertical-align:top;max-width:420px">' + cell(c, pname) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
    return '<details class="aul-card aul-admin" style="margin-top:12px"' + (n ? ' open' : '') + '><summary style="cursor:pointer;font-weight:900;font-size:18px">' +
      esc(TAB_TITLES[name] || name) + ' <span class="aul-pill' + (n ? ' yes' : '') + '">' + n + '</span></summary>' + body + '</details>';
  }
  function detail(id, round) {
    if (!tok()) return login();
    app.innerHTML = '<section class="aul-card aul-admin"><p class="aul-msg">Loading team&hellip;</p></section>';
    Promise.all([
      A.post({ type: 'admin_team_detail', admin_token: tok(), team_id: id }),
      A.json('players.json').catch(function () { return []; }),
      A.json('data/team_finances.json').catch(function () { return {}; })
    ]).then(function (res) {
      var r = res[0], players = res[1] || [], fin = ((res[2] || {}).teams || {})[String(id)] || {};
      if (!r || !r.ok) { if (r && r.session_expired) { setTok(null); return login(r.error); } app.innerHTML = '<p class="aul-msg err">' + esc((r && r.error) || 'Could not load the team.') + '</p>'; return; }
      var pname = {}; players.forEach(function (p) { pname[p.id] = p.name + ' (' + p.position + ')'; });
      var roster = players.filter(function (p) { return String(p.team_id) === String(id); })
        .sort(function (a, b) { return 'GKDFMFFW'.indexOf(a.position) - 'GKDFMFFW'.indexOf(b.position) || b.ovr - a.ovr; });
      var payroll = roster.reduce(function (s, p) { return s + (Number(p.salary) || 0); }, 0);
      var tm = r.team;
      var moneyRows = [['Ticket revenue', fin.ticket_revenue], ['Sponsorship revenue', fin.sponsorship_revenue], ['National TV revenue', fin.tv_revenue],
                       ['Local TV revenue', fin.local_tv_revenue], ['Payroll (current roster)', payroll]];
      app.innerHTML =
        '<section class="aul-card aul-admin aul-in"><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">' + A.badge(tm.id, tm.name, 44) +
        '<div><h2 style="margin:0">' + esc(tm.name) + '</h2><small>' + esc(tm.owner) + '</small></div>' +
        '<button class="aul-btn ghost" id="ad-back" type="button" style="margin-left:auto">&larr; All teams</button></div>' +
        '<p style="color:var(--muted);margin:10px 0 0">To use this team\'s own screens, sign in on the My Team page with this team and your admin PIN.</p></section>' +
        '<section class="aul-card aul-admin" style="margin-top:12px"><h3 style="margin-top:0">Money</h3><table><tbody>' +
        moneyRows.map(function (m) { return '<tr><td>' + m[0] + '</td><td style="text-align:right;font-weight:800">' + money(m[1]) + '</td></tr>'; }).join('') +
        '<tr><td>Sponsors owned</td><td style="text-align:right">' + esc((fin.sponsors_owned || []).join(', ') || 'none') + '</td></tr></tbody></table></section>' +
        '<details class="aul-card aul-admin" style="margin-top:12px"' + (roster.length ? ' open' : '') + '><summary style="cursor:pointer;font-weight:900;font-size:18px">Roster <span class="aul-pill' + (roster.length ? ' yes' : '') + '">' + roster.length + '</span></summary>' +
        (roster.length ? '<div style="overflow-x:auto"><table><thead><tr><th>Player</th><th>Pos</th><th>OVR</th><th>Salary</th></tr></thead><tbody>' +
          roster.map(function (p) { return '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.position) + '</td><td>' + esc(p.ovr) + '</td><td>' + money(p.salary) + '</td></tr>'; }).join('') +
          '</tbody></table></div>' : '<p style="color:var(--muted);margin:4px 0 0">No players yet (before the draft).</p>') + '</details>' +
        Object.keys(TAB_TITLES).map(function (k) { return tabTable(k, r.tabs[k], pname); }).join('');
      document.getElementById('ad-back').onclick = function () { overview(round); };
      window.scrollTo(0, 0);
    }).catch(function () { app.innerHTML = '<p class="aul-msg err">Could not reach the league server.</p>'; });
  }

  if (tok()) overview(); else login();
})();
