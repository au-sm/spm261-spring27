/* AU Soccer League app shell (every page). Loaded from the shared header
   (engine/site_nav.py), BEFORE each page's own scripts, so it only defines
   things up front and touches the DOM after it is parsed.

   - session: team + session token from the login (backend.gs "login").
     The PIN is never stored; only the random token is, in localStorage.
   - aulAuth(body): adds the token to a submission body (used by every form)
   - logged-in forms: team select + PIN field are filled/hidden automatically
   - nav: desktop dropdown groups, phone bottom-sheet groups
   - service worker, install prompt (Android/desktop) and iOS hint
   - notification centre (bell) + browser Notification API while open
   - polls data/*.json every few minutes for new results / deadlines
   No trackers, no third-party code. */
(function () {
  'use strict';
  var BASE = '/spm261-spring27/';
  var SKEY = 'aul-session', NKEY = 'aul-notes', SEEN = 'aul-seen-round', STKEY = 'aul-status';
  var POLL_MS = 3 * 60 * 1000;
  var AUL = window.AUL = window.AUL || {};
  AUL.base = BASE;

  function ls(k, v) {
    try {
      if (arguments.length === 1) return JSON.parse(localStorage.getItem(k) || 'null');
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v));
    } catch (e) { return null; }
  }
  var esc = AUL.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  /* ---------------- backend ---------------- */
  // BACKEND_URL comes from assets/config.js (loaded later on most pages).
  // Until the instructor pastes the real Apps Script /exec URL it is a
  // placeholder, and the whole app shows a calm "League opens soon" state.
  AUL.backendUrl = function () {
    var u = (typeof BACKEND_URL !== 'undefined') ? BACKEND_URL : (window.AUL_BACKEND_URL || '');
    return /^https:\/\//.test(u || '') ? u : '';
  };
  AUL.backendReady = function () { return !!AUL.backendUrl(); };
  AUL.post = function (body) {
    var u = AUL.backendUrl();
    if (!u) return Promise.reject(new Error('backend not connected'));
    return fetch(u, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); });
  };

  /* ---------------- session ---------------- */
  AUL.session = function () {
    var s = ls(SKEY);
    if (!s || !s.token) return null;
    if (s.expires && Date.parse(s.expires) < Date.now()) { ls(SKEY, null); return null; }
    return s;
  };
  AUL.setSession = function (s) { ls(SKEY, s); };
  AUL.logout = function (opts) {
    var s = AUL.session();
    ls(SKEY, null); ls(STKEY, null);
    if (s && AUL.backendReady()) AUL.post({ type: 'logout', token: s.token }).catch(function () {});
    if (!opts || opts.redirect !== false) location.href = BASE + 'team/';
  };
  // Adds the session token to a submission body. Same payload as before,
  // plus "token"; when the token is used, the (empty) PIN is left out.
  window.aulAuth = AUL.auth = function (body) {
    var s = AUL.session();
    if (!s || !body) return body;
    if (body.team_id === undefined || body.team_id === null || body.team_id === '') body.team_id = s.team_id;
    if (String(body.team_id) !== String(s.team_id)) return body; // a different team: PIN path only
    body.token = s.token;
    if (!body.pin) delete body.pin;
    return body;
  };
  AUL.hasToken = function () { return !!AUL.session(); };

  /* ---------------- team badge ---------------- */
  function initials(name, id) {
    var w = String(name || ('Team ' + (Number(id) + 1))).replace(/[^A-Za-z0-9 ]/g, ' ').trim().split(/\s+/);
    var num = w[w.length - 1];
    if (w.length > 1 && /^\d+$/.test(num)) return (w[0][0] + num).toUpperCase().slice(0, 3); // "Team 14" -> T14
    if (w.length === 1) return w[0].slice(0, 2).toUpperCase();
    return (w[0][0] + w[1][0] + (w[2] && w.length === 3 && w[2].length > 2 ? w[2][0] : '')).toUpperCase().slice(0, 3);
  }
  AUL.teamColors = function (id) {
    var n = Number(id) || 0, h = (n * 137.508 + 210) % 360;
    return { a: 'hsl(' + h.toFixed(0) + ' 62% 34%)', b: 'hsl(' + ((h + 150) % 360).toFixed(0) + ' 85% 58%)' };
  };
  AUL.badge = function (id, name, size) {
    size = size || 40;
    var c = AUL.teamColors(id), v = (Number(id) || 0) % 3, ini = esc(initials(name, id));
    var pat = v === 0 ? '<path d="M6 46 58 18v10L8 56z" fill="' + c.b + '"/>'
      : v === 1 ? '<path d="M6 30 32 44 58 30v9L32 53 6 39z" fill="' + c.b + '"/>'
        : '<path d="M32 4h0V68C48 62 58 50 58 34V12z" fill="' + c.b + '" opacity=".9"/>';
    var fs = ini.length > 2 ? 17 : 21;
    return '<svg class="aul-badge-svg" width="' + size + '" height="' + Math.round(size * 1.125) + '" viewBox="0 0 64 72" role="img" aria-label="' + esc(name || 'Team') + ' badge">' +
      '<clipPath id="aulb' + id + '"><path d="M32 3 59 11v23c0 18-11 29-27 35C16 63 5 52 5 34V11z"/></clipPath>' +
      '<g clip-path="url(#aulb' + id + ')"><rect width="64" height="72" fill="' + c.a + '"/>' + pat + '</g>' +
      '<path d="M32 3 59 11v23c0 18-11 29-27 35C16 63 5 52 5 34V11z" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="3"/>' +
      '<text x="32" y="' + (ini.length > 2 ? 41 : 43) + '" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="' + fs +
      '" fill="#fff" stroke="rgba(0,0,0,.35)" stroke-width="1" paint-order="stroke">' + ini + '</text></svg>';
  };

  /* ---------------- live draft data + roster board ----------------
     Shared by My Team (assets/myteam.js) and the Live Draft page
     (assets/livedraft.js). Data: data/starter_packs.json (equal packs,
     slots, cap, pick order), data/players.csv, and the live picks from
     backend.gs (GET ?draft=1). */
  AUL.parseCsv = function (text) {
    var lines = String(text || '').trim().split(/\r?\n/), head = (lines.shift() || '').split(',');
    return lines.map(function (l) {
      var v = [], cur = '', q = false;
      for (var i = 0; i < l.length; i++) {
        var ch = l[i];
        if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
        else if (ch === '"') q = true; else if (ch === ',') { v.push(cur); cur = ''; } else cur += ch;
      }
      v.push(cur);
      var o = {}; head.forEach(function (h, i) { o[h] = v[i]; }); return o;
    });
  };
  AUL.draftLive = function () {
    var u = AUL.backendUrl();
    if (!u) return Promise.resolve(null);
    return fetch(u + '?draft=1&t=' + Date.now()).then(function (r) { return r.json(); })
      .then(function (d) { return d && d.ok ? d : null; }, function () { return null; });
  };
  AUL.draftData = function (live) {
    function ok(p) { return p.then(function (v) { return v; }, function () { return null; }); }
    return Promise.all([ok(AUL.json('data/starter_packs.json')),
      ok(fetch(BASE + 'data/players.csv', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return r.text(); })),
      live !== undefined ? Promise.resolve(live) : AUL.draftLive()
    ]).then(function (r) {
      if (!r[0] || !r[0].teams || !r[1]) return null;
      var byId = {}, minSal = Infinity;
      AUL.parseCsv(r[1]).forEach(function (p) { byId[String(p.player_id)] = p; if (+p.salary < minSal) minSal = +p.salary; });
      return { sp: r[0], players: byId, min_salary: minSal, live: r[2] || { state: { status: 'setup', round: 0, resolved: [] }, picks: [], wished: [] } };
    });
  };
  AUL.draftRoster = function (dd, tid) {
    tid = String(tid);
    var list = ((dd.sp.teams[tid] || {}).players || []).map(function (id) { return { p: dd.players[String(id)], how: 'pack' }; });
    (dd.live.picks || []).forEach(function (k) {
      if (String(k.team_id) === tid && dd.players[String(k.player_id)]) list.push({ p: dd.players[String(k.player_id)], how: 'live', round: k.round, why: k.how });
    });
    list = list.filter(function (x) { return x.p; });
    var count = {}, salary = 0, slots = dd.sp.roster_slots || { GK: 2, DF: 6, MF: 6, FW: 4 }, total = 0;
    list.forEach(function (x) { count[x.p.position] = (count[x.p.position] || 0) + 1; salary += Number(x.p.salary) || 0; });
    Object.keys(slots).forEach(function (k) { total += slots[k]; });
    return { list: list, count: count, salary: salary, slots: slots, total: total, open: total - list.length, cap: Number(dd.sp.salary_cap) };
  };
  AUL.draftTaken = function (dd) {
    var t = {};
    Object.keys(dd.sp.teams).forEach(function (tid) { dd.sp.teams[tid].players.forEach(function (id) { t[String(id)] = tid; }); });
    (dd.live.picks || []).forEach(function (k) { t[String(k.player_id)] = String(k.team_id); });
    return t;
  };
  // same rule as backend.gs draftBlock_: "" when this roster can take him
  AUL.draftBlock = function (dd, ro, taken, id) {
    var p = dd.players[String(id)];
    if (!p) return 'not in the pool';
    if (taken[String(id)] !== undefined) return 'taken';
    if ((ro.count[p.position] || 0) >= (ro.slots[p.position] || 0)) return p.position + ' slots full';
    if (ro.salary + Number(p.salary) + Math.max(0, ro.open - 1) * dd.min_salary > ro.cap) return 'over the cap';
    return '';
  };
  AUL.rosterBoard = function (dd, me, opts) {
    opts = opts || {};
    var ro = AUL.draftRoster(dd, me), st = dd.live.state || {};
    var money = function (n) { n = Number(n) || 0; var a = Math.abs(n); return (n < 0 ? '-' : '') + (a >= 1e6 ? '$' + (a / 1e6).toFixed(2) + 'M' : '$' + Math.round(a / 1e3) + 'K'); };
    var left = ro.cap - ro.salary;
    var names = { GK: 'Goalkeepers', DF: 'Defenders', MF: 'Midfielders', FW: 'Forwards' };
    var order = dd.sp.live_order || [], n = order[0] ? order[0].length : 0;
    var picks = order.map(function (ids, i) {
      var k = ids.indexOf(String(me)) + 1, rd = i + 1;
      var done = (st.resolved || []).indexOf(rd) > -1, now = st.status === 'open' && st.round === rd;
      return '<li' + (now ? ' class="now"' : '') + (done ? ' data-done="1"' : '') + '><b>R' + rd + '</b><span>Pick ' + k + '</span><small>of ' + n + '</small></li>';
    }).join('');
    var groups = ['GK', 'DF', 'MF', 'FW'].map(function (pos) {
      var have = ro.list.filter(function (x) { return x.p.position === pos; }), cells = [], need = Math.max(0, (ro.slots[pos] || 0) - have.length);
      for (var i = 0; i < (ro.slots[pos] || 0); i++) {
        var x = have[i];
        if (x) {
          var p = x.p;
          cells.push('<div class="db-slot" data-how="' + x.how + '"><div class="db-top"><span class="db-pos">' + pos + '</span><span class="db-ovr">' + esc(p.ovr) + '<small>OVR</small></span></div>' +
            '<div class="db-name">' + esc(p.name) + '</div><div class="db-meta">Age ' + esc(p.age) + ' &middot; ' + money(p.salary) + '</div>' +
            '<div class="db-attr"><span>ATT <b>' + esc(p.att) + '</b></span><span>DEF <b>' + esc(p.def) + '</b></span><span>PAC <b>' + esc(p.pace) + '</b></span><span>PHY <b>' + esc(p.phy) + '</b></span></div>' +
            '<div class="db-tag">' + (x.how === 'pack' ? 'Starter pack' : 'Round ' + esc(x.round) + ' &middot; ' + esc(x.why || 'live draft')) + '</div></div>');
        } else {
          cells.push('<div class="db-slot empty"><div class="db-top"><span class="db-pos">' + pos + '</span></div><div class="db-name">Open slot</div><div class="db-meta">To be drafted live</div></div>');
        }
      }
      return '<div class="db-group"><h3>' + names[pos] + ' <small>' + have.length + ' / ' + (ro.slots[pos] || 0) + '</small>' +
        (need ? ' <span class="db-need">' + need + ' to draft</span>' : ' <span class="db-need ok">full</span>') + '</h3><div class="db-grid">' + cells.join('') + '</div></div>';
    }).join('');
    return '<div class="aul-todo-head"><h2>' + esc(opts.title || 'Draft board') + '</h2><span>' + ro.list.length + ' / ' + ro.total + ' players</span></div>' +
      '<div class="db-money"><div><span>Salary cap</span><b>' + money(ro.cap) + '</b></div><div><span>Committed</span><b>' + money(ro.salary) + '</b></div>' +
      '<div class="hi"><span>Budget left</span><b>' + money(left) + '</b></div><div><span>Per open slot</span><b>' + (ro.open > 0 ? money(left / ro.open) : '&ndash;') + '</b></div></div>' +
      '<h3 class="db-sub">Still to draft</h3><div class="db-todraft">' + ['GK', 'DF', 'MF', 'FW'].map(function (pos) {
        var need = Math.max(0, (ro.slots[pos] || 0) - (ro.count[pos] || 0));
        return '<div' + (need ? '' : ' class="ok"') + '><b>' + need + '</b><span>' + pos + '</span></div>';
      }).join('') + '<div class="all"><b>' + ro.open + '</b><span>Total</span></div></div>' +
      (order.length ? '<h3 class="db-sub">Your pick in each live round</h3><ol class="db-order">' + picks + '</ol>' +
        '<p class="db-note">' + (String(dd.sp.pick_number_total || '').indexOf(' or ') >= 0 ? 'Every team\'s nine pick numbers add up to ' + esc(String(dd.sp.pick_number_total)) + ', the closest possible split with an even number of teams.' : 'Every team\'s nine pick numbers add up to the same total (' + esc(String(dd.sp.pick_number_total || '')) + '), so no team gets more early picks than another.') + ' <a href="' + BASE + 'draft/#how">How the order is set</a></p>' : '') +
      (opts.noSlots ? '' : groups) +
      (opts.noSlots ? '' : '<p class="db-note">Your first ' + ((dd.sp.teams[String(me)] || {}).players || []).length + ' players are an equal starter pack from the league office: every pack has the same total rating and nearly the same salary. The empty slots are filled one per round in the live draft.</p>');
  };

  /* ---------------- data helpers ---------------- */
  AUL.json = function (path) {
    return fetch(BASE + path, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(path + ' ' + r.status);
      return r.json();
    });
  };
  // Lineup deadline = the start of each match day at the calendar's
  // lineup_deadline_time (local time, "HH:MM"; default 08:00).
  AUL.nextDeadline = function (cal, now) {
    now = now || Date.now();
    if (!cal || !cal.match_day_schedule) return null;
    var hm = String(cal.lineup_deadline_time || '08:00').split(':');
    for (var i = 0; i < cal.match_day_schedule.length; i++) {
      var md = cal.match_day_schedule[i], p = String(md.date).split('-');
      var t = new Date(+p[0], +p[1] - 1, +p[2], +hm[0] || 0, +hm[1] || 0).getTime();
      if (t > now) return { at: t, date: md.date, rounds: md.rounds || [], round: (md.rounds || [])[0] };
    }
    return null;
  };
  AUL.latestRound = function (matches) {
    var r = 0;
    (matches || []).forEach(function (m) { if ((m.stage || 'regular') === 'regular' && m.round > r) r = m.round; });
    return r;
  };
  AUL.fetchStatus = function (round) {
    var s = AUL.session();
    if (!s || !AUL.backendReady()) return Promise.resolve(null);
    return AUL.post({ type: 'my_status', token: s.token, round: round || null }).then(function (r) {
      if (r && r.ok) { ls(STKEY, { at: Date.now(), round: round, data: r }); return r; }
      if (r && /session/i.test(r.error || '')) { ls(SKEY, null); }
      return null;
    }).catch(function () { return null; });
  };
  AUL.cachedStatus = function () { var s = ls(STKEY); return s && s.data; };

  /* ---------------- notifications ---------------- */
  function notes() { return ls(NKEY) || []; }
  function saveNotes(n) { ls(NKEY, n.slice(0, 40)); renderBadge(); }
  function renderBadge() {
    var n = notes().filter(function (x) { return !x.read; }).length;
    document.querySelectorAll('.aul-badge').forEach(function (b) {
      b.hidden = !n; b.textContent = n > 9 ? '9+' : String(n);
    });
    var bell = document.querySelector('.aul-bell');
    if (bell) bell.setAttribute('aria-label', 'Notifications' + (n ? ', ' + n + ' unread' : ''));
  }
  AUL.notify = function (id, title, body, href) {
    var list = notes();
    if (list.some(function (x) { return x.id === id; })) return false;
    list.unshift({ id: id, title: title, body: body || '', href: href || '', t: Date.now(), read: false });
    saveNotes(list);
    var bell = document.querySelector('.aul-bell');
    if (bell) { bell.classList.remove('ring'); void bell.offsetWidth; bell.classList.add('ring'); }
    // system notification only while the app is open / just foregrounded
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        var opts = { body: body || '', icon: BASE + 'assets/icons/icon-192.png', badge: BASE + 'assets/icons/icon-192.png', tag: id, data: { href: href } };
        if (navigator.serviceWorker && navigator.serviceWorker.controller) {
          navigator.serviceWorker.ready.then(function (reg) { reg.showNotification(title, opts); }).catch(function () {});
        } else { new Notification(title, opts); }
      }
    } catch (e) { /* not supported here */ }
    return true;
  };
  function openNotes(bell) {
    var p = document.getElementById('aul-notes');
    if (p) { p.remove(); bell.setAttribute('aria-expanded', 'false'); return; }
    p = document.createElement('div');
    p.id = 'aul-notes'; p.className = 'aul-notes'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Notifications');
    var list = notes();
    var canAsk = ('Notification' in window) && Notification.permission === 'default';
    p.innerHTML = '<header><b>Alerts</b><span>' +
      (canAsk ? '<button type="button" class="aul-mini" data-act="perm">Turn on alerts</button> ' : '') +
      '<button type="button" class="aul-mini" data-act="read">Mark read</button></span></header>' +
      (list.length ? list.map(function (n) {
        return '<div class="aul-note' + (n.read ? '' : ' unread') + '"><i></i><div><b>' + esc(n.title) + '</b><span>' + esc(n.body) +
          (n.href ? ' <a href="' + esc(n.href) + '">Open</a>' : '') + '</span><br><span>' + new Date(n.t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '</span></div></div>';
      }).join('') : '<p class="aul-empty">No alerts yet. Round results, deadlines and lineup reminders show up here while the app is open.</p>');
    document.body.appendChild(p);
    bell.setAttribute('aria-expanded', 'true');
    p.addEventListener('click', function (e) {
      var a = e.target.closest('[data-act]');
      if (!a) return;
      if (a.dataset.act === 'read') { saveNotes(notes().map(function (n) { n.read = true; return n; })); p.remove(); openNotes(bell); }
      if (a.dataset.act === 'perm') Notification.requestPermission().then(function () { p.remove(); openNotes(bell); });
    });
  }

  /* ---------------- polling: new results + deadlines ---------------- */
  var polling = false;
  AUL.poll = function () {
    if (polling || document.hidden) return Promise.resolve();
    polling = true;
    return Promise.all([AUL.json('data/matches.json'), AUL.json('data/season_calendar.json')]).then(function (res) {
      var matches = res[0], cal = res[1];
      var latest = AUL.latestRound(matches), seen = ls(SEEN);
      if (seen === null) ls(SEEN, latest);           // first visit: no back-catalogue of alerts
      else if (latest > seen) {
        AUL.notify('round-' + latest, 'Round ' + latest + ' results are in', 'Tap to watch the match-day reveal.', BASE + 'team/?reveal=' + latest);
        ls(SEEN, latest);
      }
      var dl = AUL.nextDeadline(cal);
      var s = AUL.session();
      if (dl && s) {
        var hrs = (dl.at - Date.now()) / 36e5;
        var st = AUL.cachedStatus();
        var submitted = st && st.round === dl.round && st.lineup_submitted;
        if (hrs <= 6 && hrs > 0 && !submitted) {
          AUL.notify('due6-' + dl.date, 'Lineup due in ' + Math.max(1, Math.round(hrs)) + ' h', 'Round ' + dl.round + ' lineup deadline. Submit it before kick-off.', BASE + 'dashboard/#lineup');
        } else if (hrs <= 24 && hrs > 6 && !submitted) {
          AUL.notify('due24-' + dl.date, 'Lineup due tomorrow', 'Round ' + dl.round + ' lineup is not in yet.', BASE + 'dashboard/#lineup');
        }
        if (hrs <= 48) AUL.fetchStatus(dl.round);
      }
      document.dispatchEvent(new CustomEvent('aul:data', { detail: { matches: matches, calendar: cal } }));
    }).catch(function () { /* offline: keep the cached view */ }).then(function () { polling = false; });
  };

  /* ---------------- logged-in forms ---------------- */
  // own-team selects and PIN inputs on every form page
  var TEAM_SEL = '.sub-team-select:not(#tp-partner),#co-team,#ng-team,#tr-team,#hh-team,#tk-team,#om-team,#tn-team';
  var PIN_SEL = 'input.sub-pin,#co-pin,#ng-pin,#tr-pin,#hh-pin,input[id$="-pin"]:not(#ad-pin)';
  // the element(s) to hide for a field: its .sub-field / small wrapper div,
  // else the control plus its <label for=...>
  function wrap(el) {
    var w = el.closest('.sub-field') || el.closest('label');
    if (w) return [w];
    var p = el.parentElement, lab = el.id ? document.querySelector('label[for="' + el.id + '"]') : null;
    if (p && p.tagName === 'DIV' && p.children.length <= 2 && lab && lab.parentElement === p) return [p];
    return lab ? [el, lab] : [el];
  }
  AUL.applySession = function () {
    var s = AUL.session();
    if (!s) return;
    document.querySelectorAll(TEAM_SEL).forEach(function (sel) {
      var has = [].some.call(sel.options, function (o) { return o.value === String(s.team_id); });
      if (!has) return;
      if (sel.value !== String(s.team_id)) {
        sel.value = String(s.team_id);
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      var ws = wrap(sel), w = ws[0];
      ws.forEach(function (x) { x.classList.add('aul-session-field'); });
      var host = sel.closest('.sub-card,.signin,section,form') || w.parentElement;
      if (host && !host.querySelector('.aul-session-chip')) {
        var chip = document.createElement('div');
        chip.className = 'aul-session-chip';
        chip.innerHTML = AUL.badge(s.team_id, s.team, 28) + '<span>Submitting as <b>' + esc(s.team) + '</b> (signed in)</span>';
        var anchor = w.closest('.sub-row') || w;
        anchor.parentNode.insertBefore(chip, anchor);
      }
    });
    document.querySelectorAll(PIN_SEL).forEach(function (pin) {
      wrap(pin).forEach(function (x) { x.classList.add('aul-session-field'); });
    });
    // AI pages: sign in automatically with the session
    if (!AUL.backendReady()) return;
    [['co-start', 'co-team'], ['ng-signin-btn', 'ng-team'], ['tr-signin-btn', 'tr-team']].forEach(function (p) {
      var b = document.getElementById(p[0]), sel = document.getElementById(p[1]);
      if (b && sel && !b.dataset.aulAuto && !b.closest('[hidden]') && sel.value === String(s.team_id)) {
        b.dataset.aulAuto = '1'; b.click();
      }
    });
  };

  /* ---------------- UI wiring ---------------- */
  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'aul-toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('show'); });
    setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove(); }, 300); }, 3200);
  }
  AUL.toast = toast;

  function wrapTables(root) {
    (root || document).querySelectorAll('table').forEach(function (t) {
      if (t.closest('.aul-tscroll,.aul-notes,details.aul-data')) return;
      var p = t.parentElement, cs = p && getComputedStyle(p);
      if (cs && /(auto|scroll)/.test(cs.overflowX)) return;
      var w = document.createElement('div');
      w.className = 'aul-tscroll';
      p.insertBefore(w, t); w.appendChild(t);
    });
  }

  function openSheet(grp) {
    var menu = document.getElementById('aul-m-' + grp);
    if (!menu) return;
    var scrim = document.createElement('div'), sheet = document.createElement('div');
    scrim.className = 'aul-scrim'; sheet.className = 'aul-sheet';
    sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-label', menu.dataset.title);
    sheet.innerHTML = '<h2>' + esc(menu.dataset.title) + '</h2>' + menu.innerHTML;
    document.body.appendChild(scrim); document.body.appendChild(sheet);
    requestAnimationFrame(function () { scrim.classList.add('show'); sheet.classList.add('show'); });
    var first = sheet.querySelector('a'); if (first) first.focus();
    function close() {
      scrim.classList.remove('show'); sheet.classList.remove('show');
      setTimeout(function () { scrim.remove(); sheet.remove(); }, 260);
      document.removeEventListener('keydown', key);
    }
    function key(e) { if (e.key === 'Escape') close(); }
    scrim.addEventListener('click', close);
    document.addEventListener('keydown', key);
  }

  function renderAccount() {
    var a = document.querySelector('.aul-acct');
    if (!a) return;
    var s = AUL.session();
    if (s) {
      a.classList.add('in');
      a.innerHTML = AUL.badge(s.team_id, s.team, 26) + '<span class="aul-acct-name">' + esc(s.team) + '</span>';
      a.setAttribute('aria-label', 'My Team: ' + s.team);
    } else {
      a.classList.remove('in');
      a.textContent = AUL.backendReady() ? 'Sign in' : 'Sign in';
    }
  }

  function isStandalone() {
    try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) { return false; }
  }
  AUL.isStandalone = isStandalone;

  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferredPrompt = e;
    document.querySelectorAll('.aul-install,[data-aul-install]').forEach(function (b) { b.hidden = false; });
  });
  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    document.querySelectorAll('.aul-install,[data-aul-install]').forEach(function (b) { b.hidden = true; });
    toast('AU League installed. Open it from your home screen.');
  });
  // Install: use the browser's own prompt when it offers one (Chrome/Edge/
  // Android); otherwise (Safari, Firefox, or Chrome after a dismissal) show
  // short steps for this browser.
  function installSteps() {
    var ua = navigator.userAgent, ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var android = /android/i.test(ua), edge = /edg\//i.test(ua), chrome = /chrome|crios/i.test(ua) && !edge;
    var safari = /safari/i.test(ua) && !chrome && !edge && !/crios|fxios|android/i.test(ua), firefox = /firefox|fxios/i.test(ua);
    if (ios) return ['Tap the <b>Share</b> button (the square with an arrow) at the bottom or top of Safari.', 'Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.', 'Open AU League from your home screen.'];
    if (android) return ['Tap the <b>&#8942;</b> menu at the top right of Chrome.', 'Tap <b>Install app</b> (or <b>Add to Home screen</b>), then <b>Install</b>.', 'Open AU League from your home screen.'];
    if (safari) return ['In the Safari menu bar, click <b>File</b>.', 'Click <b>Add to Dock&hellip;</b>, then <b>Add</b>.', 'Open AU League from your Dock.'];
    if (edge) return ['Click the <b>&middot;&middot;&middot;</b> menu at the top right of Edge.', 'Choose <b>Apps</b> &rarr; <b>Install this site as an app</b>.', 'If AU League is already installed, open it from your Start menu or Applications.'];
    if (chrome) return ['Click the <b>install icon</b> at the right end of the address bar, or the <b>&#8942;</b> menu &rarr; <b>Cast, save and share</b> &rarr; <b>Install page as app</b>.', 'Click <b>Install</b>.', 'If AU League is already installed, Chrome shows <b>Open in app</b> instead: use that.'];
    if (firefox) return ['Firefox can\'t install web apps on a computer. Open this page in <b>Chrome</b>, <b>Edge</b> or <b>Safari</b> to install it,', 'or keep using it here in the browser: everything works the same.'];
    return ['Open your browser menu and look for <b>Install app</b> or <b>Add to Home Screen</b>.'];
  }
  AUL.install = function () {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.finally(function () { deferredPrompt = null; });
      return;
    }
    var old = document.getElementById('aul-inst'); if (old) old.remove();
    var d = document.createElement('div'); d.id = 'aul-inst'; d.className = 'aul-inst';
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Install AU League');
    d.innerHTML = '<div class="aul-inst-box"><h2>Install AU League</h2><ol>' +
      installSteps().map(function (s) { return '<li>' + s + '</li>'; }).join('') +
      '</ol><p>It opens like an app and keeps you signed in.</p><button type="button" class="aul-btn">Got it</button></div>';
    document.body.appendChild(d);
    function close() { d.remove(); }
    d.addEventListener('click', function (e) { if (e.target === d || e.target.tagName === 'BUTTON') close(); });
    document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
    d.querySelector('button').focus();
  };

  function iosHint() {
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!ios || isStandalone()) return;
    var d = ls('aul-ios-hint');
    if (d && Date.now() - d < 14 * 864e5) return;
    var h = document.createElement('div');
    h.className = 'aul-ios-hint'; h.setAttribute('role', 'note');
    h.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3v12M8 7l4-4 4 4"/><rect x="5" y="10" width="14" height="11" rx="2"/></svg>' +
      '<p><b>Install AU League:</b> tap the Share button, then <b>Add to Home Screen</b>. It opens like an app and keeps you signed in.</p>' +
      '<button type="button" aria-label="Dismiss">&times;</button>';
    document.body.appendChild(h);
    h.querySelector('button').addEventListener('click', function () { ls('aul-ios-hint', Date.now()); h.remove(); });
  }

  function init() {
    renderAccount();
    renderBadge();
    wrapTables();
    // desktop dropdown groups
    document.querySelectorAll('.aul-grp').forEach(function (g) {
      var b = g.querySelector('button');
      function set(o) { g.classList.toggle('open', o); b.setAttribute('aria-expanded', o ? 'true' : 'false'); }
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var o = !g.classList.contains('open');
        document.querySelectorAll('.aul-grp.open').forEach(function (x) { x.classList.remove('open'); x.querySelector('button').setAttribute('aria-expanded', 'false'); });
        set(o);
      });
      g.addEventListener('keydown', function (e) { if (e.key === 'Escape') { set(false); b.focus(); } });
      g.addEventListener('focusout', function (e) { if (!g.contains(e.relatedTarget)) set(false); });
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.aul-grp')) document.querySelectorAll('.aul-grp.open').forEach(function (x) { x.classList.remove('open'); x.querySelector('button').setAttribute('aria-expanded', 'false'); });
      if (!e.target.closest('.aul-notes,.aul-bell')) { var p = document.getElementById('aul-notes'); if (p) { p.remove(); var bl = document.querySelector('.aul-bell'); if (bl) bl.setAttribute('aria-expanded', 'false'); } }
    });
    document.querySelectorAll('.aul-tab[data-sheet]').forEach(function (b) {
      b.addEventListener('click', function () { openSheet(b.dataset.sheet); });
    });
    var bell = document.querySelector('.aul-bell');
    if (bell) bell.addEventListener('click', function (e) { e.stopPropagation(); openNotes(bell); });
    document.querySelectorAll('.aul-install,[data-aul-install]').forEach(function (b) { b.addEventListener('click', AUL.install); if (!isStandalone()) b.hidden = false; });
    AUL.applySession();
    var pend;
    new MutationObserver(function () { clearTimeout(pend); pend = setTimeout(AUL.applySession, 60); })
      .observe(document.body, { childList: true, subtree: true });
    setTimeout(iosHint, 1500);
    AUL.poll();
    setInterval(AUL.poll, POLL_MS);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) AUL.poll(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  /* ---------------- service worker ---------------- */
  if ('serviceWorker' in navigator && location.pathname.indexOf(BASE) === 0) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register(BASE + 'sw.js', { scope: BASE }).catch(function () {});
    });
    navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.type === 'open' && e.data.href) location.href = e.data.href;
    });
  }
})();
