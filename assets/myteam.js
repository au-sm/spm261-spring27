/* My Team home + team/PIN login (team/index.html, the app's start page).
   Reads only public data/*.json for the club view; the backend (via
   assets/app.js AUL.post) is used for login and this team's lineup status.
   Standings here follow the same rule as engine/render_scoreboard.py
   (points, goal difference, goals for, name). */
(function () {
  'use strict';
  var A = window.AUL, P = window.AUL_PAGE || { teams: [] };
  var app = document.getElementById('aul-app');
  var esc = A.esc, B = A.base;
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var tick = null, DATA = null;

  function money(n) {
    n = Number(n) || 0;
    var a = Math.abs(n), s = n < 0 ? '-' : '';
    if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M';
    if (a >= 1e3) return s + '$' + Math.round(a / 1e3) + 'K';
    return s + '$' + Math.round(a);
  }
  function teamName(id) {
    var src = (DATA && DATA.config && DATA.config.teams) || [];
    var t = src.find(function (x) { return String(x.team_id) === String(id); }) ||
      P.teams.find(function (x) { return String(x.id) === String(id); });
    return t ? t.name : 'Team ' + (Number(id) + 1);
  }
  function settle(p) { return p.then(function (v) { return v; }, function () { return null; }); }

  /* ---------- standings (same rule as render_scoreboard.py) ---------- */
  function standings(teams, matches, uptoRound) {
    var T = {};
    teams.forEach(function (t) { T[t.team_id] = { id: t.team_id, P: 0, W: 0, D: 0, L: 0, GF: 0, GA: 0, PTS: 0, form: [], ptsByRound: [] }; });
    matches.filter(function (m) { return (m.stage || 'regular') === 'regular' && (!uptoRound || m.round <= uptoRound); })
      .sort(function (a, b) { return a.round - b.round; })
      .forEach(function (m) {
        var H = T[m.home_id], X = T[m.away_id];
        if (!H || !X) return;
        H.P++; X.P++;
        if (m.forfeit === 'both') { H.L++; X.L++; H.form.push('L'); X.form.push('L'); }
        else {
          H.GF += m.home_goals; H.GA += m.away_goals; X.GF += m.away_goals; X.GA += m.home_goals;
          if (m.home_goals > m.away_goals) { H.W++; H.PTS += 3; X.L++; H.form.push('W'); X.form.push('L'); }
          else if (m.home_goals < m.away_goals) { X.W++; X.PTS += 3; H.L++; H.form.push('L'); X.form.push('W'); }
          else { H.D++; X.D++; H.PTS++; X.PTS++; H.form.push('D'); X.form.push('D'); }
        }
        H.ptsByRound.push([m.round, H.PTS]); X.ptsByRound.push([m.round, X.PTS]);
      });
    return Object.keys(T).map(function (k) { return T[k]; }).sort(function (a, b) {
      return (b.PTS - a.PTS) || ((b.GF - b.GA) - (a.GF - a.GA)) || (b.GF - a.GF) || teamName(a.id).localeCompare(teamName(b.id));
    });
  }

  /* ---------- login ---------- */
  function renderLogin(note) {
    stopTick();
    var ready = A.backendReady();
    var opts = P.teams.map(function (t) {
      return '<option value="' + esc(t.id) + '">' + esc(t.name) + (t.owner ? ' (' + esc(t.owner) + ')' : '') + '</option>';
    }).join('');
    app.innerHTML = '<section class="aul-login aul-in"><div class="aul-card">' +
      '<div class="crest-big">' + document.querySelector('.aul-crest').outerHTML + '</div>' +
      '<h1>' + esc(P.league) + '</h1><p class="tag">' + esc(P.season) + ' &middot; sign in to run your club</p>' +
      (ready ?
        '<form class="aul-form" id="aul-login" novalidate>' +
        '<label>Your team<select id="aul-team" required><option value="">Choose your team</option>' + opts + '</select></label>' +
        '<label><span id="aul-pin-label">Team PIN</span><input id="aul-pin" class="aul-pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="&bull;&bull;&bull;&bull;" required></label>' +
        '<button class="aul-btn" type="submit" id="aul-go">Sign in</button>' +
        '<p class="aul-msg" id="aul-login-msg" role="alert">' + esc(note || '') + '</p>' +
        '<p style="margin:0;font-size:13px;color:var(--muted)">You stay signed in on this device until the end of the semester. Your PIN is never saved on the device.</p>' +
        '</form>'
        :
        '<div class="aul-soon" id="aul-soon"><b>League opens soon</b>Sign-in switches on as soon as your instructor connects the league server. Until then you can look around the league.</div>' +
        '<div class="aul-links"><a href="' + B + 'scoreboard/">League table</a><a href="' + B + 'schedule/">Schedule</a><a href="' + B + 'rulebook/">Rulebook</a><a href="' + B + '">League hub</a></div>') +
      '<div style="text-align:center;margin-top:14px"><button type="button" class="aul-btn ghost" data-aul-install hidden>Install the app</button></div>' +
      '</div></section>';
    app.querySelectorAll('[data-aul-install]').forEach(function (b) { b.addEventListener('click', A.install); if (!(A.isStandalone && A.isStandalone())) b.hidden = false; });
    if (!ready) return;
    var f = document.getElementById('aul-login'), msg = document.getElementById('aul-login-msg');
    var pin = document.getElementById('aul-pin'), sel = document.getElementById('aul-team'), go = document.getElementById('aul-go');
    pin.addEventListener('input', function () { pin.value = pin.value.replace(/\D/g, '').slice(0, 4); });
    sel.addEventListener('change', function () {
      document.getElementById('aul-pin-label').textContent = sel.value === 'admin' ? 'Admin PIN' : 'Team PIN';
    });
    // live team names (renamed teams) from the backend, if it answers
    fetch(A.backendUrl()).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok || !d.teams) return;
      var v = sel.value;
      sel.innerHTML = '<option value="">Choose your team</option>' + d.teams.map(function (t) {
        return '<option value="' + esc(t.id) + '">' + esc(t.name) + (t.owner ? ' (' + esc(t.owner) + ')' : '') + '</option>';
      }).join('');
      sel.value = v;
    }).catch(function () {});
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!sel.value) { msg.className = 'aul-msg err'; msg.textContent = 'Choose your team.'; sel.focus(); return; }
      if (!/^\d{4}$/.test(pin.value)) { msg.className = 'aul-msg err'; msg.textContent = 'Enter your 4-digit PIN.'; pin.focus(); return; }
      go.disabled = true; msg.className = 'aul-msg'; msg.textContent = 'Checking…';
      if (sel.value === 'admin') {
        // instructor: same sign-in as the admin page, then open it in this window
        A.post({ type: 'admin_login', admin_pin: pin.value }).then(function (r) {
          pin.value = '';
          if (r && r.ok && r.admin_token) {
            try { sessionStorage.setItem('aul-admin-token', r.admin_token); } catch (x) { }
            location.href = B + 'admin/';
            return;
          }
          msg.className = 'aul-msg err'; msg.textContent = (r && r.error) || 'Sign-in failed. Try again.'; go.disabled = false;
        }).catch(function () {
          msg.className = 'aul-msg err'; msg.textContent = 'Could not reach the league server. Check your connection and try again.'; go.disabled = false;
        });
        return;
      }
      A.post({ type: 'login', team_id: sel.value, pin: pin.value }).then(function (r) {
        pin.value = '';
        if (r && r.ok && r.token) {
          A.setSession({ token: r.token, team_id: r.team_id, team: r.team_name, owner: r.owner || '', expires: r.expires });
          history.replaceState(null, '', B + 'team/');
          location.reload();
          return;
        }
        msg.className = 'aul-msg err';
        msg.textContent = (r && r.error) || 'Sign-in failed. Try again.';
        if (r && r.locked) go.textContent = 'Locked for now';
        else go.disabled = false;
        if (!r || !r.locked) pin.focus();
      }).catch(function () {
        msg.className = 'aul-msg err'; msg.textContent = 'Could not reach the league server. Check your connection and try again.';
        go.disabled = false;
      });
    });
  }

  /* ---------- charts (inline SVG, each with a data table) ---------- */
  function dataTable(caption, head, rows) {
    return '<details class="aul-data"><summary>Show the numbers</summary><table><caption class="aul-sr">' + esc(caption) + '</caption><thead><tr>' +
      head.map(function (h) { return '<th scope="col">' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table></details>';
  }
  function hbars(items, label) {
    var max = Math.max.apply(null, items.map(function (i) { return i.v; }).concat([1]));
    var h = items.length * 34 + 4;
    var svg = '<svg class="aul-chart" viewBox="0 0 340 ' + h + '" role="img" aria-label="' + esc(label) + '">' +
      items.map(function (it, i) {
        var w = Math.max(2, (it.v / max) * 190), y = i * 34 + 4;
        return '<text x="0" y="' + (y + 17) + '">' + esc(it.l) + '</text>' +
          '<rect x="100" y="' + (y + 4) + '" width="' + w.toFixed(1) + '" height="20" rx="5" fill="' + it.c + '"/>' +
          '<text class="v" x="' + (106 + w).toFixed(1) + '" y="' + (y + 19) + '">' + esc(money(it.v)) + '</text>';
      }).join('') + '</svg>';
    return svg + dataTable(label, ['Source', 'Amount'], items.map(function (i) { return [i.l, money(i.v)]; }));
  }
  function columns(points, label, fmt, color) {
    if (!points.length) return '<p class="aul-empty">No home matches played yet.</p>';
    var max = Math.max.apply(null, points.map(function (p) { return p[1]; }).concat([1]));
    var n = points.length, W = 340, H = 150, bw = Math.min(34, (W - 10) / n - 6);
    var svg = '<svg class="aul-chart" viewBox="0 0 ' + W + ' ' + (H + 22) + '" role="img" aria-label="' + esc(label) + '">' +
      points.map(function (p, i) {
        var x = 5 + i * ((W - 10) / n) + ((W - 10) / n - bw) / 2, hh = Math.max(2, (p[1] / max) * (H - 22)), y = H - hh;
        return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + hh.toFixed(1) + '" rx="4" fill="' + color + '"/>' +
          '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (H + 15) + '" text-anchor="middle">R' + p[0] + '</text>' +
          (n <= 10 ? '<text class="v" x="' + (x + bw / 2).toFixed(1) + '" y="' + (y - 4).toFixed(1) + '" text-anchor="middle">' + esc(fmt(p[1])) + '</text>' : '');
      }).join('') + '</svg>';
    return svg + dataTable(label, ['Round', 'Value'], points.map(function (p) { return ['Round ' + p[0], fmt(p[1])]; }));
  }
  function line(points, label) {
    if (!points.length) return '<p class="aul-empty">Points appear here after your first match.</p>';
    var W = 340, H = 140, maxX = Math.max.apply(null, points.map(function (p) { return p[0]; })), maxY = Math.max(3, Math.max.apply(null, points.map(function (p) { return p[1]; })));
    var xy = points.map(function (p) { return [10 + (p[0] - 1) / Math.max(1, maxX - 1) * (W - 20), H - 8 - p[1] / maxY * (H - 26)]; });
    if (points.length === 1) xy = [[W / 2, xy[0][1]]];
    var d = xy.map(function (q, i) { return (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join(' ');
    var svg = '<svg class="aul-chart" viewBox="0 0 ' + W + ' ' + (H + 16) + '" role="img" aria-label="' + esc(label) + '">' +
      '<path d="' + d + ' L' + xy[xy.length - 1][0].toFixed(1) + ' ' + (H - 8) + ' L' + xy[0][0].toFixed(1) + ' ' + (H - 8) + 'Z" fill="var(--accent)" opacity=".12"/>' +
      '<path d="' + d + '" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>' +
      xy.map(function (q) { return '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="3.5" fill="var(--accent)"/>'; }).join('') +
      '<text x="10" y="' + (H + 12) + '">R' + points[0][0] + '</text><text x="' + (W - 10) + '" y="' + (H + 12) + '" text-anchor="end">R' + maxX + '</text>' +
      '<text class="v" x="' + (W - 10) + '" y="12" text-anchor="end">' + points[points.length - 1][1] + ' pts</text></svg>';
    return svg + dataTable(label, ['Round', 'Points'], points.map(function (p) { return ['Round ' + p[0], p[1]]; }));
  }

  /* ---------- feed ---------- */
  function feed(d, myId) {
    var items = [];
    var latest = A.latestRound(d.matches);
    d.matches.filter(function (m) { return m.round >= latest - 1 && (m.stage || 'regular') === 'regular'; })
      .sort(function (a, b) { return b.round - a.round; })
      .forEach(function (m) {
        var mine = String(m.home_id) === String(myId) || String(m.away_id) === String(myId);
        items.push({ tag: 'result', k: 'Result', mine: mine, html: '<b>' + esc(teamName(m.home_id)) + ' ' + m.home_goals + '&ndash;' + m.away_goals + ' ' + esc(teamName(m.away_id)) + '</b>' +
          '<br><small>Round ' + m.round + '</small>' });
      });
    var tr = (d.trades && d.trades.applied) || [];
    tr.slice(-6).reverse().forEach(function (t) {
      var ins = (t.players_in || []).map(function (p) { return p.name; }).join(', ');
      var outs = (t.players_out || []).map(function (p) { return p.name; }).join(', ');
      var who = (t.receiver_team_id === '' || t.receiver_team_id == null) ? 'the free-agent pool' : teamName(t.receiver_team_id);
      items.push({ tag: 'trade', k: 'Trade', html: '<b>' + esc(teamName(t.proposer_team_id)) + '</b> &harr; <b>' + esc(who) + '</b>: ' + esc(outs) + ' for ' + esc(ins) +
        (t.applied_at ? '<br><small>' + esc(t.applied_at) + '</small>' : '') });
    });
    var fin = (d.finances && d.finances.teams) || {};
    Object.keys(fin).forEach(function (tid) {
      (fin[tid].sponsors_owned || []).forEach(function (s) {
        items.push({ tag: 'deal', k: 'Deal', html: '<b>' + esc(teamName(tid)) + '</b> signs <b>' + esc(s.sponsor) + '</b><br><small>' + esc(s.category || 'Sponsorship') + '</small>' });
      });
    });
    if (!items.length) return '<p class="aul-empty">League news shows up here: results, sponsorship deals and trades. Nothing yet this season.</p>';
    items.sort(function (a, b) { return (b.mine ? 1 : 0) - (a.mine ? 1 : 0); });
    return '<ul class="aul-feed">' + items.slice(0, 14).map(function (i) {
      return '<li><span class="tag ' + i.tag + '">' + i.k + '</span><p>' + i.html + '</p></li>';
    }).join('') + '</ul>';
  }

  /* ---------- countdown ---------- */
  function stopTick() { if (tick) clearInterval(tick); tick = null; }
  function startTick(at) {
    stopTick();
    var el = document.getElementById('aul-cd');
    if (!el) return;
    function f() {
      var ms = Math.max(0, at - Date.now()), s = Math.floor(ms / 1000);
      var parts = [Math.floor(s / 86400), Math.floor(s % 86400 / 3600), Math.floor(s % 3600 / 60), s % 60];
      el.innerHTML = ['days', 'hrs', 'min', 'sec'].map(function (u, i) { return '<div><b>' + String(parts[i]).padStart(2, '0') + '</b><span>' + u + '</span></div>'; }).join('');
      if (!ms) stopTick();
    }
    f(); tick = setInterval(f, 1000);
  }

  /* ---------- home ---------- */
  function load() {
    return Promise.all(['league_config', 'matches', 'schedule', 'season_calendar', 'team_finances', 'trades', 'staff'].map(function (n) {
      return settle(A.json('data/' + n + '.json'));
    })).then(function (r) {
      return { config: r[0] || { teams: [] }, matches: r[1] || [], schedule: r[2] || [], calendar: r[3] || {}, finances: r[4] || { teams: {} }, trades: r[5] || {}, staff: r[6] || { teams: {} } };
    });
  }

  function renderHome() {
    var s = A.session();
    if (!s) return renderLogin();
    load().then(function (d) {
      DATA = d;
      var me = String(s.team_id), cfg = d.config;
      var table = standings(cfg.teams || [], d.matches);
      var posIdx = table.findIndex(function (r) { return String(r.id) === me; });
      var row = table[posIdx] || { P: 0, W: 0, D: 0, L: 0, PTS: 0, GF: 0, GA: 0, form: [], ptsByRound: [] };
      var name = teamName(me);
      var latest = A.latestRound(d.matches);
      var fin = (d.finances.teams || {})[me] || {};
      var revenue = ['ticket_revenue', 'sponsorship_revenue', 'local_tv_revenue', 'tv_revenue', 'merch_revenue'].reduce(function (a, k) { return a + (fin[k] || 0); }, 0);
      var tradeCash = ((d.trades.team_cash_net || {})[me]) || 0;
      var st = (d.staff.teams || {})[me] || {}, staffCost = (st.coach_salary || 0) + (st.assistant_salary || 0);
      var budget = (cfg.starting_budget || P.starting_budget || 0) + revenue + tradeCash - staffCost;
      // next fixture
      var next = null;
      (d.schedule || []).filter(function (r) { return r.round > latest; }).some(function (r) {
        var fx = (r.fixtures || []).find(function (f) { return String(f.home_id) === me || String(f.away_id) === me; });
        if (fx) { next = { round: r.round, home: String(fx.home_id) === me, opp: String(fx.home_id) === me ? fx.away_id : fx.home_id }; return true; }
        return false;
      });
      var dl = A.nextDeadline(d.calendar);
      // home attendance + gate
      var att = d.matches.filter(function (m) { return String(m.home_id) === me && m.gate; })
        .sort(function (a, b) { return a.round - b.round; }).map(function (m) { return [m.round, m.gate.attendance || 0]; });
      var oppRow = next ? table.find(function (r) { return String(r.id) === String(next.opp); }) : null;
      var oppPos = oppRow ? table.indexOf(oppRow) + 1 : null;

      app.innerHTML =
        '<section class="aul-hero aul-in"><div class="aul-hero-row">' + A.badge(me, name, 76) +
        '<div style="min-width:0"><div class="kick">' + esc(cfg.season_label || P.season) + ' &middot; My Team</div><h1>' + esc(name) + '</h1>' +
        '<div class="own">Owner: ' + esc(s.owner || '') + ' &middot; <button type="button" class="aul-mini" id="aul-logout" style="background:none;border:1px solid rgba(255,255,255,.35);color:#fff;border-radius:8px;min-height:36px;padding:0 10px;cursor:pointer">Log out</button></div></div></div>' +
        '<div class="aul-stats">' +
        '<div class="aul-stat"><div class="l">Position</div><div class="v">' + (row.P ? (posIdx + 1) + '<small style="font-size:16px">/' + table.length + '</small>' : '&ndash;') + '</div></div>' +
        '<div class="aul-stat"><div class="l">Record W-D-L</div><div class="v">' + row.W + '-' + row.D + '-' + row.L + '</div></div>' +
        '<div class="aul-stat"><div class="l">Points</div><div class="v">' + row.PTS + '</div></div>' +
        '<div class="aul-stat"><div class="l">Budget</div><div class="v">' + money(budget) + '</div></div>' +
        '</div></section>' +
        '<div id="aul-lineup-alert"></div>' +
        '<div id="aul-draft"></div>' +
        '<section class="aul-card aul-in aul-todo-card" id="aul-todo" aria-live="polite"><div class="aul-todo-head"><h2>This week\'s to-do list</h2><span id="aul-todo-due"></span></div>' +
        '<p class="aul-empty" style="margin:0">Checking what you still need to do\u2026</p></section>' +
        '<div id="aul-reveal"></div>' +
        '<div class="aul-actions aul-in">' +
        '<a class="aul-action primary" href="' + B + 'dashboard/#lineup">Submit lineup</a>' +
        '<a class="aul-action" href="' + B + 'scoreboard/">League table</a>' +
        '<a class="aul-action" href="' + B + 'sponsorship/">Market</a>' +
        '<a class="aul-action" href="' + B + 'coach/">Ask the coach</a></div>' +
        '<div class="aul-grid two">' +
        '<section class="aul-card aul-in"><h2>Next match</h2>' +
        (next ? '<div class="aul-vs">' + A.badge(next.opp, teamName(next.opp), 52) + '<div><div class="sub">Round ' + next.round + ' &middot; ' + (next.home ? 'Home' : 'Away') + '</div><div class="nm">' + (next.home ? 'vs ' : 'at ') + esc(teamName(next.opp)) + '</div>' +
          (oppRow && oppRow.P ? '<div class="sub">' + oppPos + ordinal(oppPos) + ' &middot; ' + oppRow.PTS + ' pts &middot; form ' + (oppRow.form.slice(-5).join('') || '&ndash;') + '</div>' : '') + '</div></div>'
          : '<p class="aul-empty">No fixture left on the schedule.</p>') +
        '<h2 style="margin-top:16px">Lineup deadline</h2>' +
        (dl ? '<p style="margin:0;font-size:14px;color:var(--muted)">Round ' + esc(dl.rounds.join(' & ')) + ' &middot; ' + new Date(dl.at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '</p><div class="aul-count" id="aul-cd" role="timer" aria-live="off"></div>'
          : '<p class="aul-empty">Match-day dates for this season are not posted yet.</p>') +
        '</section>' +
        '<section class="aul-card aul-in"><h2>Form</h2><div class="aul-form-pills" aria-label="Last five results">' +
        (row.form.length ? row.form.slice(-5).map(function (f) { return '<span class="' + f + '" title="' + ({ W: 'Win', D: 'Draw', L: 'Loss' })[f] + '">' + f + '</span>'; }).join('') : '<span class="aul-empty" style="width:auto;color:var(--muted);padding:0">No matches yet</span>') +
        '</div><div style="margin-top:12px">' + line(row.ptsByRound, 'Points by round') + '</div></section>' +
        '</div>' +
        '<div class="aul-grid two">' +
        '<section class="aul-card aul-in"><h2>League news</h2>' + feed(d, me) + '</section>' +
        '<section class="aul-card aul-in"><h2>Revenue</h2>' + hbars([
          { l: 'Tickets', v: fin.ticket_revenue || 0, c: '#1f5eff' },
          { l: 'Sponsorship', v: fin.sponsorship_revenue || 0, c: '#b7791f' },
          { l: 'Local TV', v: fin.local_tv_revenue || 0, c: '#0b7a43' },
          { l: 'National TV', v: fin.tv_revenue || 0, c: '#6b3fd1' },
          { l: 'Jerseys', v: fin.merch_revenue || 0, c: '#c2410c' }], 'Revenue booked by source') +
        '<p style="font-size:12.5px;color:var(--muted);margin:8px 0 0">Budget = starting budget + revenue booked + trade cash &minus; staff salaries (Head Coach + Owner Assistant, paid at hiring). Medical spending and the full ledger are on the <a href="' + B + 'budget/">Budget page</a>.</p>' +
        '<h2 style="margin-top:16px">Home attendance</h2>' + columns(att, 'Home attendance by round', function (v) { return v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(v); }, '#0b7a43') +
        '</section></div>' +
        '<div style="text-align:center;margin:18px 0 4px"><button type="button" class="aul-btn ghost" data-aul-install hidden>Install the app</button></div>';

      document.getElementById('aul-logout').addEventListener('click', function () { A.logout(); });
      app.querySelectorAll('[data-aul-install]').forEach(function (b) { b.addEventListener('click', A.install); if (!(A.isStandalone && A.isStandalone())) b.hidden = false; });
      if (dl) startTick(dl.at);
      lineupAlert(dl, latest, d);
      weeklyTodo();
      if (!Number(cfg.current_round || 0)) draftBoard(me, cfg);
      revealBanner(latest, d);
    });
  }
  function ordinal(n) { return ({ 1: 'st', 2: 'nd', 3: 'rd' })[(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || 'th'; }

  function lineupAlert(dl, latest, d) {
    var box = document.getElementById('aul-lineup-alert');
    if (!box) return;
    if (!dl) { box.innerHTML = ''; return; }
    var round = dl.round;
    function show(st) {
      if (!st) {
        box.innerHTML = '<div class="aul-alert info aul-in">Lineup status for Round ' + esc(round) + ' is unavailable right now. <a href="' + B + 'dashboard/#lineup">Open the lineup form</a></div>';
        return;
      }
      box.innerHTML = st.lineup_submitted
        ? '<div class="aul-alert ok aul-in" role="status">Round ' + esc(round) + ' lineup submitted. You can resubmit any time before the deadline.</div>'
        : '<div class="aul-alert aul-in" role="alert"><span class="pulse" aria-hidden="true"></span><span>Lineup not submitted for Round ' + esc(round) + '. <a href="' + B + 'dashboard/#lineup">Submit it now</a></span></div>';
    }
    var cached = A.cachedStatus();
    if (cached && String(cached.round) === String(round)) show(cached);
    A.fetchStatus(round).then(function (st) {
      if (!A.session()) { renderLogin('Your session has ended. Please sign in again.'); return; }
      show(st);
    });
  }

  /* ---------- roster draft board (pre-season) ----------
     Drawn by AUL.rosterBoard (assets/app.js), the same board as the Live
     Draft page: starter pack + live picks so far, empty slots, budget left,
     and this team's pick number in each live round. */
  function draftBoard(me, cfg) {
    var box = document.getElementById('aul-draft');
    if (!box) return;
    A.draftData().then(function (dd) {
      if (!dd || !dd.sp.teams[me]) { box.innerHTML = ''; return; }
      box.innerHTML = '<section class="aul-card aul-in db-card">' + A.rosterBoard(dd, me, { title: 'Draft board' }) +
        '<p class="db-note"><a href="' + B + 'draft/">Open the Live Draft page</a> to see the player pool and send your picks when a round opens.</p></section>';
    });
  }

  /* ---------- weekly to-do list ----------
     Same live list as the Owner Assistant (backend.gs assistantTodo_, via an
     "assistant_chat" hello: no AI call, nothing logged). Built server-side
     from the Sheet + data/coach_context.json calendar and fixtures. */
  var TODO_KEY = 'aul-todo-cache';
  function prettyDue(dstr) {
    var m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?/.exec(dstr || '');
    if (!m) return dstr || '';
    var dt = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
    var day = dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    return m[4] ? day + ', ' + dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : day + (dstr.length > 10 ? dstr.slice(10) : '');
  }
  function drawTodo(todo) {
    var box = document.getElementById('aul-todo');
    if (!box) return;
    if (!todo) {
      box.innerHTML = '<div class="aul-todo-head"><h2>This week\'s to-do list</h2></div><p class="aul-empty" style="margin:0">Your to-do list isn\'t available right now. ' +
        'Check the <a href="' + B + 'schedule/">Schedule</a> and <a href="' + B + 'dashboard/#lineup">Weekly Lineup</a>, or try again in a minute.</p>';
      return;
    }
    var items = todo.items || [], open = items.filter(function (i) { return i.status === 'todo'; }).length;
    var icon = { done: '\u2713', todo: '!', optional: '\u00b7', info: 'i' };
    box.innerHTML = '<div class="aul-todo-head"><h2>Round ' + esc(todo.for_round) + ' to-do list</h2><span>' +
      (todo.due ? 'Due ' + esc(prettyDue(todo.due)) + ' (ET)' : '') + '</span></div>' +
      '<p class="aul-todo-sum" data-open="' + (open ? 1 : 0) + '">' + (open ? open + ' item' + (open > 1 ? 's' : '') + ' still to do' : 'All caught up for this round') + '</p>' +
      '<ul class="aul-todo">' + (items.map(function (it) {
        return '<li data-s="' + esc(it.status) + '"><span class="tk" aria-hidden="true">' + (icon[it.status] || '\u00b7') + '</span><span class="tl">' +
          esc(it.label) + (it.status === 'done' ? ' <b>(done)</b>' : it.status === 'todo' ? ' <b class="nd">(not done)</b>' : '') +
          '<span class="td">' + (it.due ? 'Due: ' + esc(prettyDue(it.due)) + ' &middot; ' : '') + '<a href="' + B + esc(it.page) + '">Open page</a></span></span></li>';
      }).join('') || '<li>Nothing to do right now.</li>') + '</ul>' +
      '<p class="aul-todo-foot">Questions about a task or a deadline? Ask your <a href="' + B + 'assistant/">Owner Assistant</a>.</p>';
  }
  function weeklyTodo() {
    var s = A.session();
    if (!s || !A.backendReady()) { drawTodo(null); return; }
    try {
      var c = JSON.parse(localStorage.getItem(TODO_KEY) || 'null');
      if (c && String(c.team_id) === String(s.team_id) && Date.now() - c.t < 6 * 3600 * 1000) drawTodo(c.todo);
    } catch (e) {}
    A.post(A.auth({ type: 'assistant_chat', team_id: s.team_id, hello: true })).then(function (r) {
      if (r && r.ok && r.todo) {
        drawTodo(r.todo);
        try { localStorage.setItem(TODO_KEY, JSON.stringify({ team_id: s.team_id, t: Date.now(), todo: r.todo })); } catch (e) {}
      } else if (!document.querySelector('#aul-todo .aul-todo')) drawTodo(null);
    }).catch(function () { if (!document.querySelector('#aul-todo .aul-todo')) drawTodo(null); });
  }

  /* ---------- match day reveal ---------- */
  function revealBanner(latest, d) {
    var box = document.getElementById('aul-reveal');
    if (!box || !latest) return;
    var want = Number(new URLSearchParams(location.search).get('reveal')) || 0;
    var done = Number(localStorage.getItem('aul-revealed') || 0);
    box.innerHTML = '<div class="aul-alert info aul-in"><span>' + (latest > done ? '<b>Round ' + latest + ' results are in.</b> ' : 'Round ' + latest + ' is the latest result. ') +
      '</span><button type="button" class="aul-btn" id="aul-md-go" style="margin-left:auto;min-height:44px">Watch match day</button></div>';
    document.getElementById('aul-md-go').addEventListener('click', function () { matchDay(latest, d); });
    if (want && want <= latest) { history.replaceState(null, '', B + 'team/'); matchDay(want, d); }
  }

  function matchDay(round, d) {
    var me = String(A.session() ? A.session().team_id : '');
    var fx = d.matches.filter(function (m) { return m.round === round && (m.stage || 'regular') === 'regular'; })
      .sort(function (a, b) { return (String(b.home_id) === me || String(b.away_id) === me) - (String(a.home_id) === me || String(a.away_id) === me); });
    var before = standings(d.config.teams || [], d.matches, round - 1), after = standings(d.config.teams || [], d.matches, round);
    var ov = document.createElement('div');
    ov.className = 'aul-md'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Round ' + round + ' match day');
    ov.innerHTML = '<button type="button" class="close" aria-label="Close match day">&times;</button>' +
      '<div class="kick" style="color:var(--aul-gold);font-weight:800;letter-spacing:.14em;font-size:12px">MATCH DAY</div><h2>Round ' + round + '</h2>' +
      '<div id="aul-md-clock" style="font-weight:800;font-size:15px;color:#c6d0e8">Kick-off</div>' +
      '<div class="aul-md-fx">' + fx.map(function (m, i) {
        var mine = String(m.home_id) === me || String(m.away_id) === me;
        return '<div class="aul-md-row' + (mine ? ' mine' : '') + '" data-i="' + i + '"><div class="t">' + A.badge(m.home_id, teamName(m.home_id), 26) + '<span>' + esc(teamName(m.home_id)) + '</span></div>' +
          '<div class="sc" aria-live="polite"><span class="h">0</span>&ndash;<span class="a">0</span></div>' +
          '<div class="t r"><span>' + esc(teamName(m.away_id)) + '</span>' + A.badge(m.away_id, teamName(m.away_id), 26) + '</div></div>';
      }).join('') + '</div>' +
      '<h2 style="font-size:26px;margin-top:20px">Table</h2><ol class="aul-md-tbl" id="aul-md-tbl">' + tableItems(before, me) + '</ol>';
    document.body.appendChild(ov);
    var goal = document.createElement('div'); goal.className = 'aul-goal'; goal.setAttribute('aria-hidden', 'true');
    document.body.appendChild(goal);
    var timers = [];
    function close() { timers.forEach(clearTimeout); ov.remove(); goal.remove(); document.removeEventListener('keydown', key); localStorage.setItem('aul-revealed', String(Math.max(round, Number(localStorage.getItem('aul-revealed') || 0)))); }
    function key(e) { if (e.key === 'Escape') close(); }
    ov.querySelector('.close').addEventListener('click', close);
    document.addEventListener('keydown', key);
    ov.querySelector('.close').focus();

    function finalScores() {
      fx.forEach(function (m, i) {
        var r = ov.querySelector('.aul-md-row[data-i="' + i + '"]');
        r.querySelector('.h').textContent = m.home_goals; r.querySelector('.a').textContent = m.away_goals;
      });
      document.getElementById('aul-md-clock').textContent = 'Full time';
      reorder(after, me);
    }
    if (reduced) { finalScores(); return; }
    // match clock: 90 minutes in ~6 s; goals land at their minute
    var DUR = 6000;
    fx.forEach(function (m, i) {
      var evs = (m.goal_events || []).slice().sort(function (a, b) { return a.minute - b.minute; });
      var h = 0, a = 0;
      if (!evs.length && (m.home_goals || m.away_goals)) { // forfeits: no events, show the score at full time
        timers.push(setTimeout(function () { var r = ov.querySelector('.aul-md-row[data-i="' + i + '"]'); r.querySelector('.h').textContent = m.home_goals; r.querySelector('.a').textContent = m.away_goals; }, DUR));
      }
      evs.forEach(function (e) {
        timers.push(setTimeout(function () {
          if (e.side === 'home') h++; else a++;
          var r = ov.querySelector('.aul-md-row[data-i="' + i + '"]');
          if (!r) return;
          r.querySelector('.h').textContent = h; r.querySelector('.a').textContent = a;
          var sc = r.querySelector('.sc');
          sc.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 400, easing: 'cubic-bezier(.2,.8,.2,1)' });
          if (r.classList.contains('mine') || fx.length === 1) {
            goal.innerHTML = '<b>Goal!</b><span>' + esc(e.minute) + '&prime; ' + esc(e.scorer || '') + ' &middot; ' + esc(teamName(e.side === 'home' ? m.home_id : m.away_id)) + '</span>';
            goal.classList.remove('show'); void goal.offsetWidth; goal.classList.add('show');
          }
        }, Math.min(e.minute, 90) / 90 * DUR));
      });
    });
    var clock = document.getElementById('aul-md-clock');
    for (var t = 15; t <= 90; t += 15) (function (t) { timers.push(setTimeout(function () { clock.textContent = t + '′'; }, t / 90 * DUR)); })(t);
    timers.push(setTimeout(finalScores, DUR + 600));
  }
  function tableItems(rows, me) {
    return rows.map(function (r, i) {
      return '<li data-id="' + r.id + '"' + (String(r.id) === me ? ' class="mine"' : '') + '><span class="p">' + (i + 1) + '</span><span class="n">' +
        A.badge(r.id, teamName(r.id), 22) + '<span>' + esc(teamName(r.id)) + '</span></span><span style="text-align:right;color:#c6d0e8">' + r.P + 'P</span><span class="pts">' + r.PTS + '</span></li>';
    }).join('');
  }
  // FLIP: measure, re-order, animate each row from its old spot
  function reorder(after, me) {
    var ol = document.getElementById('aul-md-tbl');
    if (!ol) return;
    var first = {};
    ol.querySelectorAll('li').forEach(function (li) { first[li.dataset.id] = li.getBoundingClientRect().top; });
    ol.innerHTML = tableItems(after, me);
    if (reduced) return;
    ol.querySelectorAll('li').forEach(function (li) {
      var dy = (first[li.dataset.id] || 0) - li.getBoundingClientRect().top;
      if (dy) li.animate([{ transform: 'translateY(' + dy + 'px)' }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
  }

  // refresh when app.js polling sees new data
  document.addEventListener('aul:data', function (e) {
    if (!A.session() || !DATA) return;
    if (A.latestRound(e.detail.matches) !== A.latestRound(DATA.matches)) renderHome();
  });

  if (A.session() && !/[?&]login=1/.test(location.search)) renderHome(); else renderLogin();
})();
