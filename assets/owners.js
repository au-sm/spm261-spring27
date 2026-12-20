/* Owners' Meeting room (owners-meeting/index.html). Reads posts from
   backend.gs (GET ?owners=1, public to the class) and posts with type
   "owners_post" (session token from My Team, or team + PIN). Posting is
   only offered while a trade session is open (OM_PAGE.open). */
(function () {
  'use strict';
  var P = OM_PAGE, $ = function (id) { return document.getElementById(id); };
  var A = window.AUL || {};
  var url = typeof BACKEND_URL !== 'undefined' ? BACKEND_URL : '';
  var KIND = { offer: 'Offering', need: 'Looking for', reply: 'Reply', note: 'Note' };
  var posts = [], attendance = {};
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function when(iso) {
    var d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  var teamSel = $('om-team'), filter = $('om-filter');
  teamSel.innerHTML = '<option value="">Select your team</option>' + P.teams.map(function (t) {
    return '<option value="' + esc(t.id) + '">' + esc(t.name) + (t.owner ? ' (' + esc(t.owner) + ')' : '') + '</option>';
  }).join('');
  filter.innerHTML = P.sessions.map(function (s, i) { return '<option value="' + i + '">' + esc(s.name) + '</option>'; }).join('') +
    '<option value="all">All sessions</option>';
  filter.value = String(P.show);

  var canPost = P.open !== null && P.open !== undefined;
  $('om-compose').hidden = !canPost;
  $('om-closed').hidden = canPost;

  function render() {
    var f = filter.value;
    var list = posts.filter(function (p) { return f === 'all' || String(p.session) === f; })
      .sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    $('om-posts').innerHTML = list.length ? list.map(function (p) {
      return '<div class="post"><div class="who"><b>' + esc(p.team_name) + '</b><span class="kind">' + esc(KIND[p.kind] || 'Note') + '</span>' +
        '<span>' + esc(P.sessions[p.session] ? P.sessions[p.session].name : '') + '</span><span>' + esc(when(p.at)) + '</span></div>' +
        '<p>' + esc(p.text) + '</p>' + (canPost ? '<button type="button" class="re" data-re="' + esc(p.team_name) + '">Reply</button>' : '') + '</div>';
    }).join('') : '<p class="muted">No posts yet' + (canPost ? '. Start the meeting: post a player you would move or a position you need.' : '.') + '</p>';
    $('om-posts').querySelectorAll('[data-re]').forEach(function (b) {
      b.onclick = function () {
        $('om-kind').value = 'reply';
        var t = $('om-text');
        t.value = '@' + b.dataset.re + ': ' + t.value;
        t.focus();
      };
    });
    // live "who has taken part" chips for the session shown at the top
    var took = {}, inClass = {};
    (attendance[String(P.show)] || []).forEach(function (id) { took[id] = inClass[id] = true; });
    posts.forEach(function (p) { if (String(p.session) === String(P.show) && String(p.text).trim().length >= 20) took[String(p.team_id)] = true; });
    document.querySelectorAll('#om-took .chip').forEach(function (c) {
      var id = c.dataset.team, yes = !!took[id];
      c.className = 'chip ' + (yes ? 'yes' : 'no');
      c.querySelector('i').textContent = inClass[id] ? 'in class' : yes ? 'online' : 'not yet';
    });
  }

  function load() {
    if (!url) { $('om-posts').innerHTML = '<p class="muted">The league server is not connected yet.</p>'; return; }
    fetch(url + '?owners=1').then(function (r) { return r.json(); }).then(function (r) {
      if (!r || !r.ok) throw new Error();
      posts = r.posts || []; attendance = r.attendance || {};
      render();
    }).catch(function () { $('om-posts').innerHTML = '<p class="muted">Could not load the room. Try again in a moment.</p>'; });
  }
  filter.addEventListener('change', render);

  $('om-send').addEventListener('click', function () {
    var msg = $('om-msg'), btn = $('om-send');
    var text = $('om-text').value.trim(), pin = $('om-pin').value.trim();
    var signed = !!(A.hasToken && A.hasToken());
    msg.className = 'msg';
    if (!teamSel.value) { msg.className = 'msg err'; msg.textContent = 'Pick your team.'; return; }
    if (!signed && !/^\d{4}$/.test(pin)) { msg.className = 'msg err'; msg.textContent = 'Enter your 4-digit PIN (or sign in on My Team).'; return; }
    if (text.length < 20) { msg.className = 'msg err'; msg.textContent = 'Write at least 20 characters: a player you would move, a position you need, or a reply.'; return; }
    var body = { type: 'owners_post', team_id: teamSel.value, pin: pin, session: P.open, kind: $('om-kind').value, text: text };
    if (A.auth) body = A.auth(body);
    btn.disabled = true; msg.textContent = 'Posting…';
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); }).then(function (r) {
        btn.disabled = false;
        if (r && r.ok) {
          $('om-text').value = ''; $('om-pin').value = '';
          msg.className = 'msg ok'; msg.textContent = 'Posted. Your team has taken part in this session\'s Owners\' Meeting.';
          load();
        } else { msg.className = 'msg err'; msg.textContent = (r && r.error) || 'Could not post.'; }
      }).catch(function () { btn.disabled = false; msg.className = 'msg err'; msg.textContent = 'Could not reach the league server.'; });
  });

  load();
  setInterval(function () { if (!document.hidden) load(); }, 45000);
})();
