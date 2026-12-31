/* Live Draft page (draft/index.html).
   Owners: see their roster board, the player pool, this round's pick
   order, and send up to 5 ranked choices while a round is open
   (backend.gs "draft_wish"). Everyone: live results, polled from
   GET ?draft=1. Projector view: ?view=projector. Instructor: sign in with
   the admin PIN (same as the Instructor page) to open, extend, close,
   undo or reset rounds (backend.gs "admin_draft"). The picks themselves
   are settled on the server, never here. */
(function () {
  'use strict';
  var A = window.AUL, esc = A.esc, B = A.base;
  var app = document.getElementById('aul-app');
  var MAX = 5, AKEY = 'aul-admin-token';
  var projector = /(^|[?&])view=projector/.test(location.search);
  var dd = null, me = null, choices = [], saved = [], filter = { pos: 'need', q: '', sort: 'ovr' }, timer = null, poll = null, lastSig = '';
  var adminInfo = null;

  function atok() { try { return sessionStorage.getItem(AKEY); } catch (e) { return null; } }
  function setAtok(t) { try { if (t) sessionStorage.setItem(AKEY, t); else sessionStorage.removeItem(AKEY); } catch (e) { } }
  function money(n) { n = Number(n) || 0; var a = Math.abs(n); return a >= 1e6 ? '$' + (a / 1e6).toFixed(2) + 'M' : '$' + Math.round(a / 1e3) + 'K'; }
  function teamName(id) {
    var t = (window.AUL_PAGE.teams || []).find(function (x) { return String(x.id) === String(id); });
    return t ? t.name : 'Team ' + (Number(id) + 1);
  }
  function st() { return (dd && dd.live && dd.live.state) || { status: 'setup', round: 0, resolved: [] }; }
  function nextRound() { var s = st(); return s.status === 'open' ? s.round : (s.resolved || []).length + 1; }

  /* ---------- layout ---------- */
  function shell() {
    app.innerHTML =
      '<section class="aul-card ld-head" id="ld-head"></section>' +
      (projector ? '' : '<div id="ld-admin"></div>') +
      '<section class="aul-card" id="ld-order"></section>' +
      (projector ? '' : '<div class="ld-cols"><div id="ld-mine"></div><div id="ld-pool"></div></div>') +
      '<section class="aul-card" id="ld-results"></section>' +
      (projector ? '' : '<section class="aul-card ld-how" id="how">' + howText() + '</section>');
  }

  function howText() {
    var sp = dd ? dd.sp : {}, n = sp.lottery ? sp.lottery.length : 15, rounds = sp.live_rounds || 9;
    var pack = sp.pack_slots || {}, live = sp.live_slots || {};
    return '<h2>How the draft works</h2>' +
      '<ol class="ld-steps">' +
      '<li><b>Equal starter packs.</b> Before Draft Day the league office gives every team ' + Object.values(pack).reduce(function (a, b) { return a + b; }, 0) +
      ' players (' + ['GK', 'DF', 'MF', 'FW'].map(function (k) { return (pack[k] || 0) + ' ' + k; }).join(', ') + '). Every pack has the same total rating and nearly the same salary. The best players at each position are kept out of the packs, so all the stars are in the live draft.</li>' +
      '<li><b>' + rounds + ' live rounds in class.</b> You draft one player per round to fill your empty slots (' + ['GK', 'DF', 'MF', 'FW'].map(function (k) { return (live[k] || 0) + ' ' + k; }).join(', ') + ').</li>' +
      '<li><b>Everyone picks at the same time.</b> When the instructor opens a round, you have a few minutes to send up to ' + MAX + ' ranked choices. You can change them until the timer ends.</li>' +
      '<li><b>The pick order settles ties.</b> When the round closes, the league office goes down that round\'s pick order. Each team gets its highest choice that is still free, fits an open position slot and keeps the payroll under the salary cap (with room left for your other open slots).</li>' +
      '<li><b>How the order is set.</b> A computer lottery drawn from the season seed puts the teams in slots 1 to ' + n + ', and anyone can re-check it. Three pick orders repeat in a fixed cycle. Order A is the lottery order: slot 1 picks first. Order B is the same list started halfway down: slot ' + ((n + 3) / 2) + ' picks first and slot ' + ((n + 1) / 2) + ' picks last. Order C balances the other two: each team’s pick number is ' + (n % 2 ? Math.floor(3 * (n + 1) / 2) : Math.floor(3 * (n + 1) / 2) + ' or ' + (Math.floor(3 * (n + 1) / 2) + 1)) + ' minus its picks in A and B' + (n % 2 ? '' : ' (half the teams each)') + '. Rounds 1 to 3 use A, B, C; rounds 4 to 6 use B, C, A; rounds 7 to 9 use C, A, B. Each new block also moves the lottery list up ' + Math.floor(n / 5) + ' slots (slot ' + (Math.floor(n / 5) + 1) + ' becomes slot 1), so 9 different teams pick first. So in every block of 3 rounds each team’s pick numbers add up to ' + (n % 2 ? Math.floor(3 * (n + 1) / 2) : Math.floor(3 * (n + 1) / 2) + ' or ' + (Math.floor(3 * (n + 1) / 2) + 1)) + ', and over all 9 rounds to <b>' + esc(String(sp.pick_number_total || '')) + '</b>. ' + (n % 2 ? 'No team gets more early picks than another.' : 'With an even number of teams an exact tie is impossible, so this is the closest split: no team’s total is more than 1 away from any other’s.') + ' Your pick in every round is on your Draft Board.</li>' +
      '<li><b>Missed a round?</b> The office uses your pre-draft Draft Board, then an auto-pick of a mid-rated player at a position you need (never the best one left). Sending your own choices is always better.</li>' +
      '</ol>';
  }

  /* ---------- header + countdown ---------- */
  function renderHead() {
    var s = st(), el = document.getElementById('ld-head'), rounds = dd.sp.live_rounds || 9;
    var txt = s.status === 'open' ? 'Round ' + s.round + ' of ' + rounds + ' is open'
      : s.status === 'done' ? 'The draft is complete'
        : s.status === 'between' ? 'Round ' + (s.resolved || []).slice(-1)[0] + ' settled. Round ' + nextRound() + ' opens soon'
          : 'The live draft has not started';
    el.innerHTML = '<div class="ld-head-row"><div><div class="ld-kick">Live Draft &middot; ' + esc(window.AUL_PAGE.league || '') + '</div><h1>' + txt + '</h1>' +
      (me ? '<div class="ld-sub">Signed in as ' + esc(teamName(me)) + '</div>' : (projector ? '' : '<div class="ld-sub"><a href="' + B + 'team/">Sign in on Home</a> to send your picks.</div>')) + '</div>' +
      (s.status === 'open' ? '<div class="ld-clock" id="ld-clock" role="timer" aria-live="off"></div>' : '') + '</div>' +
      (s.status === 'open' ? '<div class="ld-sent">' + (dd.live.wished || []).length + ' of ' + (dd.sp.lottery || []).length + ' teams have sent choices</div>' : '');
    tick();
  }
  function tick() {
    var c = document.getElementById('ld-clock'), s = st();
    if (!c || s.status !== 'open' || !s.closes_at) return;
    var skew = dd.live.now ? dd.live.now - dd.live.fetchedAt : 0;
    var ms = Math.max(0, s.closes_at - (Date.now() + skew)), m = Math.floor(ms / 60000), sec = Math.floor(ms / 1000) % 60;
    c.textContent = ms ? m + ':' + String(sec).padStart(2, '0') : 'Closing…';
    c.classList.toggle('low', ms < 30000);
  }

  /* ---------- this round's order ---------- */
  function renderOrder() {
    var el = document.getElementById('ld-order'), r = Math.min(nextRound(), dd.sp.live_rounds || 9), order = (dd.sp.live_order || [])[r - 1] || [];
    var wished = dd.live.wished || [], s = st();
    el.innerHTML = '<h2>Round ' + r + ' pick order</h2><ol class="ld-order">' + order.map(function (tid, i) {
      var cls = (String(tid) === String(me) ? ' me' : '') + (s.status === 'open' && wished.indexOf(String(tid)) > -1 ? ' sent' : '');
      return '<li class="' + cls.trim() + '"><b>' + (i + 1) + '</b><span>' + esc(teamName(tid)) + '</span></li>';
    }).join('') + '</ol>' + (s.status === 'open' ? '<p class="db-note">A check mark means that team has sent its choices.</p>' : '') + allRounds(r);
  }
  // every round at once: one row per team (in Round 1 order), its pick number in each round, and the total
  function allRounds(cur) {
    var lo = dd.sp.live_order || [];
    if (!lo.length) return '';
    var done = st().resolved || [];
    var head = lo.map(function (x, i) { return '<th scope="col"' + (i + 1 === cur ? ' class="cur"' : '') + '>R' + (i + 1) + '</th>'; }).join('');
    var rows = lo[0].map(function (tid) {
      var tot = 0;
      var cells = lo.map(function (ids, i) {
        var k = ids.indexOf(String(tid)) + 1; tot += k;
        var cl = [];
        if (i + 1 === cur) cl.push('cur');
        if (done.indexOf(i + 1) > -1) cl.push('done');
        return '<td' + (cl.length ? ' class="' + cl.join(' ') + '"' : '') + '>' + k + '</td>';
      }).join('');
      return '<tr' + (String(tid) === String(me) ? ' class="me"' : '') + '><th scope="row">' + esc(teamName(tid)) + '</th>' + cells + '<td class="tot">' + tot + '</td></tr>';
    }).join('');
    return '<h3 class="db-sub" style="margin-top:16px">Pick order for all ' + lo.length + ' rounds</h3>' +
      '<div class="ld-allord"><table><thead><tr><th scope="col">Team</th>' + head + '<th scope="col">Total</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="db-note">Each number is that team\'s pick in the round (1 = first). ' + (String(dd.sp.pick_number_total || '').indexOf(' or ') >= 0 ? 'Every row adds up to ' + esc(String(dd.sp.pick_number_total)) + ', the closest possible split with an even number of teams.' : 'Every row adds up to the same total, ' + esc(String(dd.sp.pick_number_total || '')) + '.') + ' <a href="#how">How the order is set</a></p>';
  }

  /* ---------- my board + choices ---------- */
  function renderMine() {
    var el = document.getElementById('ld-mine');
    if (!el) return;
    if (!me || !dd.sp.teams[me]) { el.innerHTML = '<section class="aul-card"><h2>Your roster</h2><p class="aul-empty"><a href="' + B + 'team/">Sign in on Home</a> to see your draft board and send picks.</p></section>'; return; }
    var s = st(), open = s.status === 'open';
    var ro = A.draftRoster(dd, me), taken = A.draftTaken(dd);
    var ch = choices.map(function (id, i) {
      var p = dd.players[id], why = p ? A.draftBlock(dd, ro, taken, id) : 'gone';
      return '<li' + (why ? ' class="bad"' : '') + '><b>' + (i + 1) + '</b><span class="nm">' + esc(p ? p.name : id) + ' <small>' + esc(p ? p.position + ' · ' + p.ovr + ' OVR · ' + money(p.salary) : '') + (why ? ' · ' + esc(why) : '') + '</small></span>' +
        '<button type="button" data-up="' + i + '" aria-label="Move up"' + (i ? '' : ' disabled') + '>&uarr;</button>' +
        '<button type="button" data-down="' + i + '" aria-label="Move down"' + (i < choices.length - 1 ? '' : ' disabled') + '>&darr;</button>' +
        '<button type="button" data-rm="' + i + '" aria-label="Remove">&times;</button></li>';
    }).join('');
    var dirty = choices.join(',') !== saved.join(',');
    el.innerHTML = '<section class="aul-card ld-choices"><div class="aul-todo-head"><h2>' + (open ? 'Your Round ' + s.round + ' choices' : 'Your choices') + '</h2><span>' + choices.length + ' / ' + MAX + '</span></div>' +
      (open ? '' : '<p class="aul-empty" style="margin:0 0 8px">Choices open when the instructor starts a round. You can line up players now.</p>') +
      (choices.length ? '<ol class="ld-ch">' + ch + '</ol>' : '<p class="aul-empty" style="margin:0">Tap <b>Add</b> next to players in the pool. Rank up to ' + MAX + '.</p>') +
      '<button type="button" class="aul-btn" id="ld-send"' + (open && choices.length ? '' : ' disabled') + '>' + (dirty || !saved.length ? 'Send my choices' : 'Choices sent ✓') + '</button>' +
      '<p class="sub-msg" id="ld-msg">' + (saved.length && !dirty ? 'Saved. You can change them until the timer ends.' : '') + '</p></section>' +
      '<section class="aul-card db-card">' + A.rosterBoard(dd, me, { title: 'Your draft board' }) + '</section>';
    el.querySelectorAll('[data-up]').forEach(function (b) { b.onclick = function () { var i = +b.dataset.up; choices.splice(i - 1, 0, choices.splice(i, 1)[0]); renderMine(); }; });
    el.querySelectorAll('[data-down]').forEach(function (b) { b.onclick = function () { var i = +b.dataset.down; choices.splice(i + 1, 0, choices.splice(i, 1)[0]); renderMine(); }; });
    el.querySelectorAll('[data-rm]').forEach(function (b) { b.onclick = function () { choices.splice(+b.dataset.rm, 1); renderMine(); renderPool(); }; });
    var send = document.getElementById('ld-send');
    if (send) send.onclick = sendChoices;
  }

  function sendChoices() {
    var msg = document.getElementById('ld-msg'), btn = document.getElementById('ld-send');
    btn.disabled = true; msg.textContent = 'Sending…'; msg.className = 'sub-msg';
    A.post(A.auth({ type: 'draft_wish', team_id: me, round: st().round, player_ids: choices })).then(function (r) {
      if (r.ok) { saved = r.player_ids.slice(); choices = saved.slice(); renderMine(); refresh(); }
      else { msg.textContent = r.session_expired ? 'Your session ended. Sign in again on Home.' : r.error; msg.className = 'sub-msg err'; btn.disabled = false; }
    }).catch(function () { msg.textContent = 'Could not reach the league server. Try again.'; msg.className = 'sub-msg err'; btn.disabled = false; });
  }

  /* ---------- player pool ---------- */
  function renderPool() {
    var el = document.getElementById('ld-pool');
    if (!el) return;
    var taken = A.draftTaken(dd), ro = me && dd.sp.teams[me] ? A.draftRoster(dd, me) : null;
    var need = ro ? ['GK', 'DF', 'MF', 'FW'].filter(function (k) { return (ro.count[k] || 0) < (ro.slots[k] || 0); }) : ['GK', 'DF', 'MF', 'FW'];
    var q = filter.q.toLowerCase();
    var rows = Object.keys(dd.players).map(function (id) { return dd.players[id]; }).filter(function (p) {
      if (taken[String(p.player_id)] !== undefined && filter.pos !== 'taken') return false;
      if (filter.pos === 'taken') return taken[String(p.player_id)] !== undefined && !dd.sp.teams[taken[String(p.player_id)]].players.map(String).includes(String(p.player_id));
      if (filter.pos === 'need' && need.indexOf(p.position) < 0) return false;
      if (['GK', 'DF', 'MF', 'FW'].indexOf(filter.pos) > -1 && p.position !== filter.pos) return false;
      return !q || p.name.toLowerCase().indexOf(q) > -1;
    }).sort(function (a, b) {
      var k = filter.sort;
      return k === 'salary' ? a.salary - b.salary : k === 'age' ? a.age - b.age : (b[k] - a[k]) || (b.ovr - a.ovr);
    });
    var tabs = [['need', 'Positions I need'], ['GK', 'GK'], ['DF', 'DF'], ['MF', 'MF'], ['FW', 'FW'], ['all', 'All'], ['taken', 'Drafted']];
    el.innerHTML = '<section class="aul-card ld-pool"><div class="aul-todo-head"><h2>Player pool</h2><span>' + rows.length + ' players</span></div>' +
      '<div class="ld-tabs" role="tablist">' + tabs.map(function (t) { return '<button type="button" data-pos="' + t[0] + '" aria-pressed="' + (filter.pos === t[0]) + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      '<div class="ld-tools"><input type="search" id="ld-q" placeholder="Search by name" value="' + esc(filter.q) + '"><select id="ld-sort">' +
      [['ovr', 'Sort: OVR'], ['att', 'ATT'], ['def', 'DEF'], ['pace', 'PAC'], ['phy', 'PHY'], ['salary', 'Salary (low first)'], ['age', 'Age (young first)']]
        .map(function (o) { return '<option value="' + o[0] + '"' + (filter.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
      '<div class="ld-table-wrap"><table class="ld-table"><thead><tr><th>Player</th><th>Pos</th><th>Age</th><th>OVR</th><th>ATT</th><th>DEF</th><th>PAC</th><th>PHY</th><th>Salary</th><th></th></tr></thead><tbody>' +
      rows.slice(0, 120).map(function (p) {
        var id = String(p.player_id), owner = taken[id], why = ro ? A.draftBlock(dd, ro, taken, id) : '', inCh = choices.indexOf(id) > -1;
        var act = owner !== undefined ? '<span class="ld-own">' + esc(teamName(owner)) + '</span>'
          : !ro ? '' : inCh ? '<span class="ld-in">#' + (choices.indexOf(id) + 1) + '</span>'
            : why ? '<span class="ld-why">' + esc(why) + '</span>'
              : '<button type="button" class="ld-add" data-add="' + id + '"' + (choices.length >= MAX ? ' disabled' : '') + '>Add</button>';
        return '<tr' + (why && owner === undefined ? ' class="dim"' : '') + '><td class="nm">' + esc(p.name) + '</td><td>' + esc(p.position) + '</td><td>' + esc(p.age) + '</td><td class="ovr">' + esc(p.ovr) + '</td><td>' + esc(p.att) + '</td><td>' + esc(p.def) + '</td><td>' + esc(p.pace) + '</td><td>' + esc(p.phy) + '</td><td>' + money(p.salary) + '</td><td>' + act + '</td></tr>';
      }).join('') + '</tbody></table></div>' + (rows.length > 120 ? '<p class="db-note">Showing the first 120. Use the filters or search to see more.</p>' : '') + '</section>';
    el.querySelectorAll('[data-pos]').forEach(function (b) { b.onclick = function () { filter.pos = b.dataset.pos; renderPool(); }; });
    el.querySelectorAll('[data-add]').forEach(function (b) { b.onclick = function () { if (choices.length < MAX) { choices.push(b.dataset.add); renderMine(); renderPool(); } }; });
    var qi = document.getElementById('ld-q');
    qi.oninput = function () { filter.q = qi.value; var pos = qi.selectionStart; renderPool(); var n = document.getElementById('ld-q'); n.focus(); n.setSelectionRange(pos, pos); };
    document.getElementById('ld-sort').onchange = function (e) { filter.sort = e.target.value; renderPool(); };
  }

  /* ---------- results ---------- */
  function renderResults() {
    var el = document.getElementById('ld-results'), picks = (dd.live.picks || []).slice();
    if (!picks.length) { el.innerHTML = '<h2>Draft results</h2><p class="aul-empty">Picks appear here as soon as each round closes.</p>'; return; }
    var byRound = {};
    picks.forEach(function (k) { (byRound[k.round] = byRound[k.round] || []).push(k); });
    el.innerHTML = '<h2>Draft results</h2>' + Object.keys(byRound).map(Number).sort(function (a, b) { return b - a; }).map(function (r) {
      return '<h3 class="db-sub">Round ' + r + '</h3><ol class="ld-res">' + byRound[r].sort(function (a, b) { return a.pick - b.pick; }).map(function (k) {
        return '<li' + (String(k.team_id) === String(me) ? ' class="me"' : '') + '><b>' + k.pick + '</b><span class="t">' + esc(teamName(k.team_id)) + '</span><span class="p">' + esc(k.player) + ' <small>' + esc(k.position) + ' · ' + esc(k.ovr) + ' OVR · ' + money(k.salary) + '</small></span><span class="h">' + esc(k.how) + '</span></li>';
      }).join('') + '</ol>';
    }).join('');
  }

  /* ---------- instructor controls ---------- */
  function renderAdmin() {
    var el = document.getElementById('ld-admin');
    if (!el) return;
    var wantAdmin = /(^|[?&])admin=1/.test(location.search) || atok();
    if (!wantAdmin) { el.innerHTML = ''; return; }
    if (!atok()) {
      el.innerHTML = '<section class="aul-card ld-admin"><h2>Instructor controls</h2><form id="ld-alog" class="ld-arow"><input type="password" inputmode="numeric" id="ld-apin" placeholder="Admin PIN" autocomplete="off"><button class="aul-btn" type="submit">Sign in</button></form><p class="sub-msg" id="ld-amsg"></p></section>';
      document.getElementById('ld-alog').onsubmit = function (e) {
        e.preventDefault();
        A.post({ type: 'admin_login', admin_pin: document.getElementById('ld-apin').value }).then(function (r) {
          if (r.ok) { setAtok(r.admin_token); adminCall('status'); } else document.getElementById('ld-amsg').textContent = r.error;
        });
      };
      return;
    }
    var s = st(), info = adminInfo, nr = nextRound(), rounds = dd.sp.live_rounds || 9;
    el.innerHTML = '<section class="aul-card ld-admin"><div class="aul-todo-head"><h2>Instructor controls</h2><span><a href="?view=projector" target="_blank" rel="noopener">Projector view</a> &middot; <button type="button" class="ld-link" id="ld-aout">Sign out</button></span></div>' +
      '<div class="ld-arow">' +
      (s.status === 'open'
        ? '<button class="aul-btn" data-a="close">Close Round ' + s.round + ' now and settle picks</button><button class="aul-btn ghost" data-a="extend" data-m="1">+1 min</button><button class="aul-btn ghost" data-a="extend" data-m="2">+2 min</button>'
        : nr <= rounds ? '<label>Minutes <input type="number" id="ld-min" min="1" max="60" value="3"></label><button class="aul-btn" data-a="open">Open Round ' + nr + '</button>' : '<b>All rounds are done.</b>') +
      ((s.resolved || []).length && s.status !== 'open' ? '<button class="aul-btn ghost" data-a="undo">Undo Round ' + s.resolved.slice(-1)[0] + '</button>' : '') +
      '<button class="aul-btn ghost" data-a="refresh_data">Reload player data</button>' +
      '<button class="aul-btn ghost danger" data-a="reset">Reset draft</button></div>' +
      '<p class="sub-msg" id="ld-amsg"></p>' +
      (info ? '<div class="ld-table-wrap"><table class="ld-table"><thead><tr><th>Team</th><th>Owner</th><th>Players</th><th>Payroll</th><th>' + (s.status === 'open' ? 'Round ' + s.round + ' choices' : 'Open slots') + '</th></tr></thead><tbody>' +
        info.teams.map(function (t) {
          return '<tr><td class="nm">' + esc(t.name) + '</td><td>' + esc(t.owner || '') + '</td><td>' + t.players + ' / 18</td><td>' + money(t.salary) + '</td><td>' +
            (s.status === 'open' ? (t.submitted ? '<b class="ok">✓ ' + t.choices + ' sent</b>' : '<span class="ld-why">waiting</span>') : t.open) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '') + '</section>';
    el.querySelectorAll('[data-a]').forEach(function (b) {
      b.onclick = function () {
        var a = b.dataset.a, extra = {};
        if (a === 'open') extra = { round: nr, minutes: Number((document.getElementById('ld-min') || {}).value) || 3 };
        if (a === 'extend') extra = { minutes: Number(b.dataset.m) };
        if (a === 'undo' && !confirm('Undo Round ' + s.resolved.slice(-1)[0] + '? Its picks are deleted and the round can be run again.')) return;
        if (a === 'reset') { var c = prompt('This deletes every live pick and choice. Type RESET to confirm.'); if (c !== 'RESET') return; extra = { confirm: 'RESET' }; }
        if (a === 'close' && !confirm('Close Round ' + s.round + ' now? Teams without choices get their Draft Board or an auto-pick.')) return;
        adminCall(a, extra);
      };
    });
    document.getElementById('ld-aout').onclick = function () { setAtok(null); adminInfo = null; renderAdmin(); };
  }
  function adminCall(action, extra) {
    var m = document.getElementById('ld-amsg');
    if (m) m.textContent = 'Working…';
    A.post(Object.assign({ type: 'admin_draft', admin_token: atok(), action: action }, extra || {})).then(function (r) {
      if (r.session_expired) { setAtok(null); renderAdmin(); return; }
      if (!r.ok) { if (m) m.textContent = r.error; return; }
      adminInfo = r;
      refresh(true);
    }).catch(function () { if (m) m.textContent = 'Could not reach the league server.'; });
  }

  /* ---------- data loop ---------- */
  function draw(full) {
    renderHead(); renderOrder(); renderResults();
    if (full) { renderMine(); renderPool(); }
    renderAdmin();
  }
  function refresh(force) {
    return A.draftLive().then(function (live) {
      if (!live) return;
      live.fetchedAt = Date.now();
      var prev = st(), sig = JSON.stringify([live.state, (live.picks || []).length, (live.wished || []).length]);
      dd.live = live;
      if (prev.status === 'open' && live.state.status !== 'open') { choices = []; saved = []; }
      if (live.state.status === 'open' && (prev.status !== 'open' || prev.round !== live.state.round)) loadSaved();
      var changed = sig !== lastSig;
      lastSig = sig;
      if (changed || force) draw(true); else { renderHead(); }
      if (atok() && (changed || force) && !force) adminCall('status');
      schedule();
    });
  }
  function schedule() {
    clearTimeout(poll);
    poll = setTimeout(refresh, st().status === 'open' ? 4000 : 12000);
  }
  function loadSaved() {
    if (!me) return;
    A.post(A.auth({ type: 'draft_wish', team_id: me, get: true })).then(function (r) {
      if (r && r.ok) { saved = (r.player_ids || []).map(String); if (!choices.length) choices = saved.slice(); renderMine(); renderPool(); }
    }).catch(function () { });
  }

  var s0 = A.session();
  me = s0 ? String(s0.team_id) : null;
  if (projector) document.body.classList.add('ld-projector');
  A.draftData().then(function (d) {
    if (!d) { app.innerHTML = '<section class="aul-card"><h2>Live Draft</h2><p class="aul-empty">The draft data is not published yet.</p></section>'; return; }
    dd = d; dd.live.fetchedAt = Date.now();
    shell();
    lastSig = JSON.stringify([st(), (dd.live.picks || []).length, (dd.live.wished || []).length]);
    draw(true);
    if (st().status === 'open') loadSaved();
    if (atok()) adminCall('status');
    schedule();
    timer = setInterval(tick, 500);
  });
})();
