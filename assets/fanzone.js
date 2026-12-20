/* Fan Zone feed: renders FZ_DATA.posts with drawn "photos" in team colours.
   Likes are kept on this device only (localStorage).
   Owner replies: every post by a club's own fans (posts with an "id") needs a reply from that club's owner.
   Replies are read from the backend (GET ?fan_replies=1) and sent with type "fan_reply" (team session or PIN). */
(function () {
  var D = (typeof FZ_DATA !== 'undefined' && FZ_DATA) || { teams: [], posts: [] };
  var NAME = {}; D.teams.forEach(function (t) { NAME[t.id] = t.name; });
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function col(id) {
    if (id == null) return { a: '#3b4252', b: '#ffd23f', h: 220 };
    var n = Number(id) || 0, h = (n * 137.508 + 210) % 360;
    return { a: 'hsl(' + h.toFixed(0) + ' 62% 34%)', b: 'hsl(' + ((h + 150) % 360).toFixed(0) + ' 85% 58%)', h: h };
  }
  function rnd(seed) { var t = seed >>> 0; return function () { t += 0x6D2B79F5; var r = Math.imul(t ^ t >>> 15, 1 | t); r ^= r + Math.imul(r ^ r >>> 7, 61 | r); return ((r ^ r >>> 14) >>> 0) / 4294967296; }; }
  function short(name) {
    var w = String(name || '').replace(/-/g, ' ').split(/\s+/).filter(Boolean);
    if (!w.length) return 'FC'; if (w.length === 1) return w[0].slice(0, 3).toUpperCase();
    return w.slice(0, 3).map(function (x) { return x[0]; }).join('').toUpperCase();
  }
  function k(n) { return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'K' : String(n); }

  /* ---------- photo drawings (all original, procedural) ---------- */
  var W = 600, H = 375;
  function sky(r, id) {
    return '<defs><linearGradient id="sk' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1330"/><stop offset="1" stop-color="#26335f"/></linearGradient>' +
      '<radialGradient id="gl' + id + '" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>' +
      '<rect width="' + W + '" height="' + H + '" fill="url(#sk' + id + ')"/>';
  }
  function lights(id, xs, y) { return xs.map(function (x) { return '<circle cx="' + x + '" cy="' + y + '" r="46" fill="url(#gl' + id + ')" opacity=".55"/><rect x="' + (x - 14) + '" y="' + (y - 6) + '" width="28" height="12" rx="2" fill="#f4f7ff"/>'; }).join(''); }
  function heads(r, c, y0, y1, dens, arms) {
    var s = '', skins = ['#f1c7a3', '#d9a27a', '#a8714f', '#7a4b31', '#f6d7bd', '#5d3a25'];
    for (var y = y0; y < y1; y += 22) {
      for (var x = -10; x < W + 10; x += 17 + r() * 8) {
        if (r() > dens) continue;
        var sh = r() < .65 ? c.a : (r() < .5 ? c.b : '#e9edf5'), sc = .8 + (y - y0) / (y1 - y0) * .5;
        s += '<g transform="translate(' + x.toFixed(0) + ' ' + y + ') scale(' + sc.toFixed(2) + ')">' +
          '<rect x="-9" y="6" width="18" height="18" rx="7" fill="' + sh + '"/>' +
          '<circle cx="0" cy="0" r="7" fill="' + skins[(r() * skins.length) | 0] + '"/>';
        if (arms && r() < .35) s += '<path d="M-8 9-15 -8M8 9 15 -8" stroke="' + sh + '" stroke-width="5" stroke-linecap="round"/>';
        if (r() < .12) s += '<rect x="-16" y="-18" width="32" height="7" rx="2" fill="' + c.b + '"/><rect x="-16" y="-18" width="8" height="7" fill="' + c.a + '"/><rect x="0" y="-18" width="8" height="7" fill="' + c.a + '"/>';
        s += '</g>';
      }
    }
    return s;
  }
  function caption(txt) {
    return '<rect x="0" y="' + (H - 46) + '" width="' + W + '" height="46" fill="#000" opacity=".45"/>' +
      '<text x="18" y="' + (H - 17) + '" fill="#fff" font-family="Arial,Helvetica,sans-serif" font-size="19" font-weight="700">' + esc(txt) + '</text>';
  }
  function pitch(y, id) {
    var s = '<rect x="0" y="' + y + '" width="' + W + '" height="' + (H - y) + '" fill="#1d7a3e"/>';
    for (var i = 0; i < 8; i++) if (i % 2) s += '<rect x="' + (i * W / 8) + '" y="' + y + '" width="' + (W / 8) + '" height="' + (H - y) + '" fill="#23884a"/>';
    return s;
  }
  var DRAW = {
    crowd: function (p, r, c, id) {
      return sky(r, id) + lights(id, [80, 300, 520], 40) +
        '<path d="M0 110 L600 90 L600 375 L0 375z" fill="#141a2e"/>' + heads(r, c, 120, 375, .92, true) +
        caption((p.away ? 'Away end' : 'Home end') + ' · ' + (NAME[p.team] || ''));
    },
    celebration: function (p, r, c, id) {
      var num = 2 + ((r() * 18) | 0), x = 300, y = 210;
      var s = sky(r, id) + lights(id, [100, 500], 36) + '<rect x="0" y="80" width="600" height="110" fill="#141a2e"/>' + heads(r, c, 92, 190, .95, true) + pitch(190, id);
      for (var i = 0; i < 40; i++) s += '<rect x="' + (r() * W).toFixed(0) + '" y="' + (r() * 200).toFixed(0) + '" width="6" height="10" fill="' + (r() < .5 ? c.b : '#fff') + '" transform="rotate(' + ((r() * 90) | 0) + ' 300 100)" opacity=".85"/>';
      s += '<ellipse cx="' + x + '" cy="' + (y + 132) + '" rx="60" ry="10" fill="#000" opacity=".25"/>' +
        '<path d="M' + (x - 26) + ' ' + (y + 70) + 'l-8 58h16l10-44 10 44h16l-8-58z" fill="#f4f6fa"/>' +
        '<path d="M' + (x - 34) + ' ' + (y + 2) + 'q34-12 68 0l4 72h-76z" fill="' + c.a + '"/>' +
        '<rect x="' + (x - 6) + '" y="' + (y) + '" width="12" height="74" fill="' + c.b + '"/>' +
        '<text x="' + x + '" y="' + (y + 50) + '" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="30" fill="#fff" stroke="' + c.a + '" stroke-width="1">' + num + '</text>' +
        '<path d="M' + (x - 30) + ' ' + (y + 8) + 'l-40-70M' + (x + 30) + ' ' + (y + 8) + 'l40-70" stroke="' + c.a + '" stroke-width="18" stroke-linecap="round"/>' +
        '<circle cx="' + (x - 72) + '" cy="' + (y - 66) + '" r="9" fill="#d9a27a"/><circle cx="' + (x + 72) + '" cy="' + (y - 66) + '" r="9" fill="#d9a27a"/>' +
        '<circle cx="' + x + '" cy="' + (y - 18) + '" r="20" fill="#c98f66"/><path d="M' + (x - 20) + ' ' + (y - 24) + 'q20-22 40 0" fill="#2b1b10"/>' +
        '<path d="M' + (x - 8) + ' ' + (y - 10) + 'q8 9 16 0" stroke="#5a2a14" stroke-width="3" fill="#7a2416"/>';
      return s + caption(p.player ? p.player + ' celebrates' : 'Goal celebration · ' + (NAME[p.team] || ''));
    },
    scoreboard: function (p, r, c, id) {
      var ch = col(p.team), ca = col(p.opp);
      var s = sky(r, id) + lights(id, [70, 530], 30) + '<rect x="0" y="250" width="600" height="125" fill="#141a2e"/>' + heads(r, c, 262, 375, .9, false);
      s += '<rect x="90" y="56" width="420" height="178" rx="10" fill="#05070d" stroke="#3a4560" stroke-width="6"/>' +
        '<rect x="282" y="230" width="36" height="24" fill="#3a4560"/>' +
        '<text x="300" y="88" text-anchor="middle" font-family="IBM Plex Mono,monospace" font-size="18" fill="#ffd23f" letter-spacing="4">FULL TIME</text>' +
        '<rect x="112" y="104" width="130" height="30" rx="4" fill="' + ch.a + '"/><rect x="358" y="104" width="130" height="30" rx="4" fill="' + ca.a + '"/>' +
        '<text x="177" y="126" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="19" fill="#fff">' + esc(short(p.hn)) + '</text>' +
        '<text x="423" y="126" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="19" fill="#fff">' + esc(short(p.an)) + '</text>' +
        '<text x="177" y="214" text-anchor="middle" font-family="IBM Plex Mono,monospace" font-weight="600" font-size="76" fill="#ff5a4e">' + p.hg + '</text>' +
        '<text x="423" y="214" text-anchor="middle" font-family="IBM Plex Mono,monospace" font-weight="600" font-size="76" fill="#ff5a4e">' + p.ag + '</text>' +
        '<text x="300" y="196" text-anchor="middle" font-family="IBM Plex Mono,monospace" font-size="44" fill="#ff5a4e">-</text>';
      return s + caption('Full time: ' + (p.hn || '') + ' ' + p.hg + '-' + p.ag + ' ' + (p.an || ''));
    },
    scarf: function (p, r, c, id) {
      var s = sky(r, id) + lights(id, [120, 480], 40) + '<rect x="0" y="90" width="600" height="285" fill="#141a2e"/>' + heads(r, c, 100, 375, .7, false);
      s += '<rect x="40" y="130" width="520" height="82" fill="' + c.a + '"/>';
      for (var i = 0; i < 6; i++) s += '<rect x="' + (40 + i * 20) + '" y="130" width="10" height="82" fill="' + c.b + '"/><rect x="' + (450 + i * 20) + '" y="130" width="10" height="82" fill="' + c.b + '"/>';
      s += '<text x="300" y="186" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="' + (String(NAME[p.team] || '').length > 14 ? 26 : 36) + '" fill="#fff" letter-spacing="2">' + esc(String(NAME[p.team] || '').toUpperCase()) + '</text>';
      for (var j = 0; j < 9; j++) s += '<path d="M' + (44 + j * 4) + ' 212v22M' + (556 - j * 4) + ' 212v22" stroke="' + c.b + '" stroke-width="2"/>';
      s += '<circle cx="34" cy="172" r="22" fill="#d9a27a"/><circle cx="566" cy="172" r="22" fill="#d9a27a"/>' +
        '<path d="M20 190 l-30 190M580 190l30 190" stroke="' + c.a + '" stroke-width="28"/>';
      return s + caption('Scarves up · ' + (NAME[p.team] || ''));
    },
    stadium: function (p, r, c, id) {
      var rate = Math.max(.05, Math.min(1, p.rate || .4));
      var s = sky(r, id);
      for (var i = 0; i < 60; i++) s += '<circle cx="' + (r() * W).toFixed(0) + '" cy="' + (r() * 70).toFixed(0) + '" r="1" fill="#fff" opacity=".6"/>';
      s += lights(id, [60, 220, 380, 540], 28) +
        '<path d="M0 120 Q300 60 600 120 L600 375 L0 375z" fill="#1a2140"/>' +
        '<path d="M70 210 Q300 160 530 210 L580 330 Q300 300 20 330z" fill="#1d7a3e"/>' +
        '<path d="M300 172v138M70 210 Q300 160 530 210 L580 330 Q300 300 20 330z" stroke="#e8f4ea" stroke-width="2" fill="none" opacity=".75"/>' +
        '<ellipse cx="300" cy="240" rx="40" ry="14" stroke="#e8f4ea" stroke-width="2" fill="none" opacity=".75"/>';
      // seats: lit dots = sold share
      for (var row = 0; row < 7; row++) {
        for (var x = 10; x < 590; x += 9) {
          var yy = 128 + row * 10 - Math.sin(x / 600 * Math.PI) * 44 + row * 0;
          if (yy > 200 - row) continue;
          s += '<rect x="' + x + '" y="' + yy.toFixed(0) + '" width="6" height="5" fill="' + (r() < rate ? (r() < .7 ? c.a : c.b) : '#2b3459') + '"/>';
        }
      }
      for (var x2 = 0; x2 < W; x2 += 9) if (r() < rate) s += '<rect x="' + x2 + '" y="' + (342 + ((r() * 24) | 0)) + '" width="6" height="5" fill="' + (r() < .7 ? c.a : c.b) + '"/>';
      return s + caption((p.att ? Number(p.att).toLocaleString() + ' fans' : 'Matchday') + ' · ' + (NAME[p.team] || '') + ' stadium');
    },
    food: function (p, r, c, id) {
      var s = '<rect width="600" height="375" fill="#2a2f3a"/>' + heads(r, c, 10, 150, .6, false) +
        '<rect x="0" y="150" width="600" height="225" fill="#6b4a2f"/><path d="M0 150h600" stroke="#4a321f" stroke-width="6"/>';
      for (var i = 0; i < 6; i++) s += '<path d="M0 ' + (180 + i * 34) + 'h600" stroke="#5e4029" stroke-width="2" opacity=".6"/>';
      s += '<rect x="90" y="200" width="260" height="120" rx="14" fill="#d23a2a"/><rect x="100" y="210" width="240" height="100" rx="8" fill="#f2ede3"/>' +
        '<rect x="120" y="236" width="200" height="50" rx="25" fill="#e6b26a"/><rect x="130" y="246" width="180" height="26" rx="13" fill="#a8452a"/>' +
        '<path d="M140 252q20-10 40 0t40 0 40 0 40 0" stroke="#f5c400" stroke-width="5" fill="none"/>' +
        '<path d="M400 170 l20 160 h80 l20-160z" fill="' + c.a + '"/><rect x="392" y="160" width="136" height="16" rx="5" fill="#f4f6fa"/>' +
        '<path d="M470 160l18-60" stroke="#f4f6fa" stroke-width="6"/>' +
        '<circle cx="460" cy="250" r="28" fill="' + c.b + '"/><text x="460" y="258" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="20" fill="' + c.a + '">' + esc(short(NAME[p.team])) + '</text>';
      return s + caption('Matchday fuel · ' + (NAME[p.team] || '') + ' concourse');
    },
    tifo: function (p, r, c, id) {
      var s = sky(r, id) + lights(id, [90, 510], 34) + '<path d="M0 90 L600 70 L600 375 L0 375z" fill="#141a2e"/>';
      s += '<g transform="skewY(-2)"><rect x="30" y="110" width="540" height="190" fill="' + c.a + '"/>';
      for (var i = 0; i < 9; i++) s += '<rect x="' + (30 + i * 60) + '" y="110" width="30" height="190" fill="' + c.b + '" opacity=".35"/>';
      s += '<text x="300" y="235" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="92" fill="#fff" letter-spacing="8">' + esc(short(NAME[p.team])) + '</text>' +
        '<text x="300" y="278" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="20" fill="' + c.b + '" letter-spacing="6">WE ARE ONE</text></g>' +
        heads(r, c, 300, 375, .95, true);
      return s + caption('Home end banner · ' + (NAME[p.team] || ''));
    }
  };
  var uid = 0;
  function photo(p) {
    var f = DRAW[p.kind]; if (!f) return '';
    var id = 'fz' + (uid++), r = rnd(p.seed || 1), c = col(p.team);
    return '<div class="fz-photo"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(p.kind + ' photo') + '">' + f(p, r, c, id) + '</svg></div>';
  }

  /* ---------- feed ---------- */
  var ICON = {
    reply: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>',
    repost: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg>',
    like: '<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.5-9.2C1 8.3 3.3 4.5 7 4.5c2 0 3.6 1.1 5 2.9 1.4-1.8 3-2.9 5-2.9 3.7 0 6 3.8 4.5 7.3C19.5 16.4 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>'
  };
  var LIKES = {}; try { LIKES = JSON.parse(localStorage.getItem('fz-likes') || '{}'); } catch (e) { }
  function key(p, i) { return p.round + ':' + p.home + ':' + p.away + ':' + i; }
  function avatar(a) {
    var c = col(a.team), ini = (a.name || '?').split(/\s+/).map(function (x) { return x[0]; }).join('').slice(0, 2).toUpperCase();
    var bg = a.team == null ? '#3b4252' : c.a;
    return '<span class="fz-av" style="background:' + bg + ';box-shadow:inset 0 0 0 3px ' + (a.team == null ? '#ffd23f' : c.b) + '">' + esc(ini) + '</span>';
  }
  function fmtText(t) { return esc(t).replace(/(^|\s)(#[A-Za-z]\w*)/g, '$1<span class="tag">$2</span>'); }
  function ago(m) { return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h'; }
  function badge(a) {
    if (a.team == null) return '<span class="fz-badge">' + (a.kind === 'media' ? 'Media' : 'Neutral') + '</span>';
    return '<span class="fz-badge" style="background:' + col(a.team).a + ';color:#fff">' + esc(short(NAME[a.team])) + ' fan</span>';
  }
  function post(p) {
    var i = p._i, kk = key(p, i), liked = !!LIKES[kk], a = p.author;
    var rep = (p.reply_list || []).map(function (r) {
      return '<div class="fz-reply">' + avatar(r) + '<div><b>' + esc(r.name) + '</b> <small>@' + esc(r.handle) + '</small><br>' + fmtText(r.text) + '</div></div>';
    }).join('');
    return '<article class="fz-post">' +
      '<div class="fz-head">' + avatar(a) + '<div class="fz-who"><b>' + esc(a.name) + '</b>' + badge(a) +
      '<small>@' + esc(a.handle) + ' · ' + (p.date ? esc(p.date) + ' · ' : '') + ago(p.mins) + ' after FT</small></div></div>' +
      '<p class="fz-text">' + fmtText(p.text) + '</p>' + (p.photo ? photo(p.photo) : '') +
      '<div class="fz-acts"><span class="fz-act" aria-label="replies">' + ICON.reply + k(p.replies) + '</span>' +
      '<span class="fz-act" aria-label="reposts">' + ICON.repost + k(p.reposts) + '</span>' +
      '<button class="fz-act' + (liked ? ' liked' : '') + '" data-k="' + kk + '" data-n="' + p.likes + '" aria-pressed="' + liked + '" aria-label="like">' + ICON.like + '<span>' + k(p.likes + (liked ? 1 : 0)) + '</span></button></div>' +
      (rep ? '<div class="fz-replies">' + rep + '</div>' : '') + ownerPart(p) + '</article>';
  }

  /* ---------- owner replies ---------- */
  var REPLIES = {}, OWNER = null, EDIT = {}, repliesLoaded = false;
  function postTeam(p) { return p.id ? String(p.author.team) : null; }
  function ownerPart(p) {
    if (!p.id) return '';
    var r = REPLIES[p.id], mine = OWNER && OWNER.team === postTeam(p);
    var out = '';
    if (r && !EDIT[p.id]) {
      out += '<div class="fz-own">' + '<span class="fz-av" style="background:' + col(p.author.team).a + ';box-shadow:inset 0 0 0 3px #ffd23f">' + esc(short(NAME[p.author.team])) + '</span>' +
        '<div><b>' + esc(NAME[p.author.team]) + '</b><span class="fz-owner-tag">OWNER</span>' +
        (mine ? '<button class="fz-edit" data-edit="' + esc(p.id) + '">Edit</button>' : '') + '<br>' + fmtText(r.text) + '</div></div>';
    } else if (mine) {
      out += '<div class="fz-ownbox"><textarea data-for="' + esc(p.id) + '" maxlength="280" placeholder="Reply to your fan as the owner of ' + esc(NAME[p.author.team]) + '…">' + esc(r ? r.text : '') + '</textarea>' +
        '<div class="fz-ownrow"><button data-send="' + esc(p.id) + '">' + (r ? 'Update reply' : 'Reply as owner') + '</button><small>10–280 characters</small></div></div>';
    } else if (repliesLoaded) {
      out += '<span class="fz-need">Needs owner reply</span>';
    }
    return out;
  }
  function latestRound() {
    var best = null; D.posts.forEach(function (p) { if (p.id && p.stage === 'regular' && (!best || p.round > best)) best = p.round; });
    return best;
  }
  function drawTracker() {
    var box = $('fz-track'), R = latestRound(); if (!box) return;
    if (R == null || !repliesLoaded) { box.hidden = true; return; }
    var need = {}, done = {};
    D.posts.forEach(function (p) { if (p.id && p.stage === 'regular' && p.round === R) { var t = postTeam(p); need[t] = (need[t] || 0) + 1; if (REPLIES[p.id]) done[t] = (done[t] || 0) + 1; } });
    var rows = D.teams.filter(function (t) { return need[String(t.id)]; }).map(function (t) {
      var n = need[String(t.id)], d = done[String(t.id)] || 0;
      return '<tr><td>' + esc(t.name) + '</td><td class="n ' + (d >= n ? 'done' : 'todo') + '">' + d + ' / ' + n + (d >= n ? ' ✓' : '') + '</td></tr>';
    }).join('');
    box.innerHTML = '<h2>Owner replies · Round ' + R + '</h2><table>' + rows + '</table>';
    box.hidden = false;
  }
  function ownerMsg(t, cls) { var m = $('fz-owner-msg'); if (m) { m.textContent = t; m.className = 'fz-owner-msg ' + (cls || ''); } }
  function ownerStatus() {
    if (!OWNER) return;
    var R = latestRound(), n = 0, d = 0;
    D.posts.forEach(function (p) { if (p.id && postTeam(p) === OWNER.team && p.round === R && p.stage === 'regular') { n++; if (REPLIES[p.id]) d++; } });
    ownerMsg(R == null ? 'No fan posts about your club yet.' : (d >= n ? 'All ' + n + ' of your fans’ posts from Round ' + R + ' have your reply. ✓' : 'Round ' + R + ': ' + d + ' of ' + n + ' fan posts answered. Reply to the rest below.'), d >= n ? 'ok' : '');
  }
  function backend() { return (window.AUL && AUL.backendUrl && AUL.backendUrl()) || ''; }
  function loadReplies() {
    var u = backend(); if (!u) return;
    fetch(u + '?fan_replies=1&_=' + Date.now()).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.ok) return; REPLIES = {};
      (j.replies || []).forEach(function (r) { REPLIES[r.post_id] = r; });
      repliesLoaded = true; drawTracker(); ownerStatus(); draw();
    }).catch(function () { });
  }
  function useOwner(team) {
    OWNER = { team: String(team) };
    $('fz-team').value = OWNER.team; sortMode = 'needs'; shown = 30;
    document.querySelectorAll('#fz-tabs .fz-chip').forEach(function (x) { x.setAttribute('aria-pressed', x.getAttribute('data-sort') === 'needs'); });
    ownerStatus(); draw();
  }
  D.posts.forEach(function (p, i) { p._i = i; });

  var rounds = [], seen = {};
  D.posts.forEach(function (p) { var kx = p.stage + ':' + p.round; if (!seen[kx]) { seen[kx] = 1; rounds.push({ k: kx, label: (p.stage === 'regular' ? 'Round ' + p.round : 'Playoffs R' + p.round) }); } });
  rounds.reverse();
  var rs = $('fz-round');
  rs.innerHTML = '<option value="all">All rounds</option>' + rounds.map(function (r) { return '<option value="' + r.k + '">' + r.label + '</option>'; }).join('');
  if (rounds.length) rs.value = rounds[0].k;
  var sortMode = 'match', shown = 30;

  function draw() {
    var feed = $('fz-feed'), rv = rs.value, tv = $('fz-team').value;
    if (!D.posts.length) { feed.innerHTML = '<div class="fz-empty"><b>No posts yet.</b><br>Fans start posting as soon as Round 1 is played. Check back after the first match day.</div>'; $('fz-count').textContent = ''; return; }
    var list = D.posts.filter(function (p) {
      return (rv === 'all' || p.stage + ':' + p.round === rv) && (tv === '' || String(p.home) === tv || String(p.away) === tv) && (sortMode !== 'photos' || p.photo) &&
        (sortMode !== 'needs' || (p.id && (!REPLIES[p.id] || EDIT[p.id]) && (!OWNER || postTeam(p) === OWNER.team)));
    });
    $('fz-count').textContent = list.length + ' posts';
    if (!list.length) { feed.innerHTML = '<div class="fz-empty">' + (sortMode === 'needs' ? 'Nothing waiting for an owner reply here. ✓' : 'No posts match these filters.') + '</div>'; return; }
    var html = '';
    if (sortMode === 'top') {
      list = list.slice().sort(function (a, b) { return b.likes - a.likes; });
      html = list.slice(0, shown).map(post).join('');
    } else {
      list = list.slice().sort(function (a, b) { return (b.round - a.round) || (a.home - b.home) || (a.mins - b.mins); });
      var last = '', n = 0;
      list.slice(0, shown).forEach(function (p) {
        var mk = p.stage + p.round + ':' + p.home + ':' + p.away;
        if (mk !== last) {
          last = mk; n++;
          html += '<div class="fz-match">R' + p.round + ' <b>' + esc(NAME[p.home]) + ' ' + esc(p.score.replace('-', '–')) + ' ' + esc(NAME[p.away]) + '</b></div>';
        }
        html += post(p);
      });
    }
    if (list.length > shown) html += '<button class="fz-more" id="fz-more">Show more posts (' + (list.length - shown) + ' left)</button>';
    feed.innerHTML = html;
    var more = $('fz-more'); if (more) more.onclick = function () { shown += 30; draw(); };
  }
  $('fz-feed').addEventListener('click', function (e) {
    var ed = e.target.closest('[data-edit]'); if (ed) { EDIT[ed.getAttribute('data-edit')] = 1; draw(); return; }
    var sb = e.target.closest('[data-send]');
    if (sb) {
      var id = sb.getAttribute('data-send'), ta = document.querySelector('textarea[data-for="' + id + '"]'), text = (ta.value || '').trim();
      if (text.length < 10) { ta.focus(); ownerMsg('Write at least a full sentence to your fan.', 'err'); return; }
      if (!backend()) { ownerMsg('The league server is not connected yet.', 'err'); return; }
      sb.disabled = true; sb.textContent = 'Sending…';
      var body = { type: 'fan_reply', team_id: OWNER.team, pin: ($('fz-owner-pin').value || '').trim(), post_id: id, text: text };
      AUL.post(window.aulAuth ? aulAuth(body) : body).then(function (r) {
        if (!r.ok) { sb.disabled = false; sb.textContent = 'Reply as owner'; ownerMsg('Not sent: ' + r.error, 'err'); return; }
        REPLIES[id] = { post_id: id, team_id: OWNER.team, text: r.text, tone: r.tone }; delete EDIT[id];
        drawTracker(); ownerStatus(); draw();
        if (r.tone_label) ownerMsg('Reply posted. ' + r.tone_label + (r.tone_reason && r.tone_reason !== 'not rated' ? ': ' + r.tone_reason : '') + '. This moves your Fan Satisfaction.', r.tone < 0 ? 'err' : 'ok');
      }).catch(function () { sb.disabled = false; sb.textContent = 'Reply as owner'; ownerMsg('Could not reach the league server. Please try again.', 'err'); });
      return;
    }
    var b = e.target.closest('button.fz-act'); if (!b) return;
    var kk = b.getAttribute('data-k'), n = +b.getAttribute('data-n');
    if (LIKES[kk]) delete LIKES[kk]; else LIKES[kk] = 1;
    try { localStorage.setItem('fz-likes', JSON.stringify(LIKES)); } catch (x) { }
    var on = !!LIKES[kk]; b.classList.toggle('liked', on); b.setAttribute('aria-pressed', on); b.querySelector('span').textContent = k(n + (on ? 1 : 0));
  });
  rs.onchange = function () { shown = 30; draw(); };
  $('fz-team').onchange = function () { shown = 30; draw(); };
  document.querySelectorAll('#fz-tabs .fz-chip').forEach(function (b) {
    b.onclick = function () {
      sortMode = b.getAttribute('data-sort'); shown = 30;
      document.querySelectorAll('#fz-tabs .fz-chip').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
      draw();
    };
  });
  // owner sign-in: a signed-in session fills the team automatically (AUL.applySession); otherwise team + PIN
  $('fz-owner-go').onclick = function () {
    var t = $('fz-owner-team').value, pin = ($('fz-owner-pin').value || '').trim();
    var signed = window.AUL && AUL.session && AUL.session() && String(AUL.session().team_id) === t;
    if (!t) { ownerMsg('Choose your team first.', 'err'); return; }
    if (!signed && !pin) { ownerMsg('Enter your team PIN (or sign in on the My Team page).', 'err'); return; }
    useOwner(t);
  };
  if (window.AUL && AUL.applySession) AUL.applySession();
  var ses = window.AUL && AUL.session && AUL.session();
  if (ses && $('fz-owner-team').value === String(ses.team_id)) useOwner(ses.team_id);
  draw(); loadReplies();
})();
