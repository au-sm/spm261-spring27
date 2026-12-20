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
        }).join('') + '</tbody></table><p class="aul-msg" id="ad-msg" role="status"></p></section>' +
        '<section class="aul-card aul-admin" id="ad-live" style="margin-top:12px"></section>' +
        '<section class="aul-card aul-admin" id="ad-om" style="margin-top:12px"></section>';
      livePanel();
      ownersPanel(r.teams);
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


  /* ---------- Live Match: start the synced class broadcast of a played round ---------- */
  function livePanel() {
    var box = document.getElementById('ad-live'); if (!box) return;
    var played = Number(P.played_round) || 0;
    function show(live, now) {
      var st = '';
      if (live) {
        var secs = Math.round((live.start_at - (now || Date.now())) / 1000);
        st = secs > 0 ? 'Round ' + live.round + ' kicks off in ' + secs + ' s.' : 'Round ' + live.round + ' is on air (kicked off ' + Math.round(-secs / 60) + ' min ago).';
      } else st = 'No broadcast on air.';
      box.innerHTML = '<h3 style="margin-top:0">Live Match broadcast</h3>' +
        '<p style="color:var(--muted);margin:0 0 10px">After you simulate a round, start the broadcast here. Every student on the Live Match page sees the same match clock (about 2 minutes per match), and goals appear as they happen.</p>' +
        '<label style="display:inline-grid;margin-bottom:10px"><span style="font-size:12px;font-weight:800;color:var(--muted)">ROUND</span><input id="ad-live-r" type="number" min="1" value="' + (live ? live.round : (played || 1)) + '" style="width:90px;padding:6px 10px;border:1.5px solid var(--line);background:var(--surface);color:var(--ink)"></label>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="aul-btn" type="button" data-live="60">Kick off in 1 minute</button>' +
        '<button class="aul-btn ghost" type="button" data-live="0">Kick off now</button>' +
        '<button class="aul-btn ghost" type="button" id="ad-live-stop">End broadcast</button>' +
        '<a class="aul-btn ghost" href="../live/">Open Live Match</a></div><p class="aul-msg" id="ad-live-msg" role="status">' + esc(st) + '</p>';
      var m = document.getElementById('ad-live-msg');
      box.querySelectorAll('[data-live]').forEach(function (b) {
        b.onclick = function () {
          var rd = Number(document.getElementById('ad-live-r').value);
          if (played && rd > played && !confirm('Round ' + rd + ' has not been simulated yet. Start anyway?')) return;
          m.className = 'aul-msg'; m.textContent = 'Starting…';
          A.post({ type: 'admin_live', admin_token: tok(), round: rd, delay_s: Number(b.dataset.live) }).then(function (x) {
            if (x && x.ok) show(x.live, x.now); else { m.className = 'aul-msg err'; m.textContent = (x && x.error) || 'Could not start.'; }
          }).catch(function () { m.className = 'aul-msg err'; m.textContent = 'Could not reach the league server.'; });
        };
      });
      document.getElementById('ad-live-stop').onclick = function () {
        A.post({ type: 'admin_live', admin_token: tok(), stop: true }).then(function (x) { if (x && x.ok) show(null); });
      };
    }
    box.innerHTML = '<p class="aul-msg">Loading Live Match&hellip;</p>';
    fetch(BACKEND_URL + '?live=1').then(function (r) { return r.json(); }).then(function (r) { show(r && r.live, r && r.now); })
      .catch(function () { show(null); });
  }

  /* ---------- Owners' Meeting: mark who was at the in-class meeting ---------- */
  function ownersPanel(teams) {
    var box = document.getElementById('ad-om'), sessions = P.sessions || [];
    if (!box || !sessions.length) return;
    var att = {}, posted = {};
    function draw(si) {
      var here = {}; (att[String(si)] || []).forEach(function (id) { here[id] = true; });
      box.innerHTML = '<h3 style="margin-top:0">Owners\' Meeting attendance (in class)</h3>' +
        '<p style="color:var(--muted);margin:0 0 10px">Tick every team at the live meeting, then Save. A team counts as taking part if it is ticked here or posted in the online room; a team with neither is fined $100,000 when the session closes.</p>' +
        '<label style="display:inline-grid;margin-bottom:10px"><span style="font-size:12px;font-weight:800;color:var(--muted)">SESSION</span><select id="ad-om-s" style="padding:6px 10px;border:1.5px solid var(--line);background:var(--surface);color:var(--ink)">' +
        sessions.map(function (n, i) { return '<option value="' + i + '"' + (i === si ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select></label>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px">' +
        teams.map(function (t) {
          var on = (posted[si] || {})[String(t.id)];
          return '<label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" data-om="' + esc(t.id) + '"' + (here[String(t.id)] ? ' checked' : '') + ' style="width:20px;height:20px">' +
            esc(t.name) + (on ? ' <span class="aul-pill yes" title="posted in the online room">online</span>' : '') + '</label>';
        }).join('') + '</div>' +
        '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="aul-btn" type="button" id="ad-om-save">Save attendance</button>' +
        '<button class="aul-btn ghost" type="button" id="ad-om-all">Tick all</button>' +
        '<a class="aul-btn ghost" href="../owners-meeting/">Open the room</a></div><p class="aul-msg" id="ad-om-msg" role="status"></p>';
      document.getElementById('ad-om-s').onchange = function () { draw(Number(this.value)); };
      document.getElementById('ad-om-all').onclick = function () { box.querySelectorAll('[data-om]').forEach(function (c) { c.checked = true; }); };
      document.getElementById('ad-om-save').onclick = function () {
        var ids = [].map.call(box.querySelectorAll('[data-om]:checked'), function (c) { return c.dataset.om; });
        var m = document.getElementById('ad-om-msg'); m.className = 'aul-msg'; m.textContent = 'Saving…';
        A.post({ type: 'admin_meeting_attendance', admin_token: tok(), session: si, team_ids: ids }).then(function (x) {
          if (x && x.ok) { att[String(si)] = ids; m.className = 'aul-msg ok'; m.textContent = ids.length + ' team(s) marked present for ' + sessions[si] + '.'; }
          else { m.className = 'aul-msg err'; m.textContent = (x && x.error) || 'Could not save.'; }
        }).catch(function () { m.className = 'aul-msg err'; m.textContent = 'Could not reach the league server.'; });
      };
    }
    box.innerHTML = '<p class="aul-msg">Loading Owners\' Meeting&hellip;</p>';
    fetch(BACKEND_URL + '?owners=1').then(function (r) { return r.json(); }).then(function (r) {
      att = (r && r.attendance) || {};
      ((r && r.posts) || []).forEach(function (p) { if (String(p.text).trim().length >= 20) (posted[p.session] = posted[p.session] || {})[String(p.team_id)] = true; });
      draw(P.open_session || 0);
    }).catch(function () { draw(P.open_session || 0); });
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
