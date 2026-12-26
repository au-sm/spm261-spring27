// Owner Assistant chat (assistant/index.html). Sign-in sends an
// "assistant_chat" hello to backend.gs, which checks the PIN (or the saved
// app session) and returns the team's live to-do list; every question then
// goes to the same type with the recent history. The model call, the
// rulebook and the to-do list all live server-side. Names are prefixed so
// this file can't collide with assets/submissions.js.
(function () {
  const $ = id => document.getElementById(id);
  const teamSel = $('co-team'), pinIn = $('co-pin'), startBtn = $('co-start'), signMsg = $('co-signin-msg');
  const chat = $('co-chat'), input = $('co-input'), sendBtn = $('co-send');
  const BASE = (window.location.pathname.split('/assistant')[0] || '') + '/';
  let session = null, history = [], busy = false;

  teamSel.innerHTML = '<option value="">Select your team</option>' +
    CO_TEAMS.map(t => `<option value="${t.id}">${esc(t.name)}${t.owner ? ' (' + esc(t.owner) + ')' : ''}</option>`).join('');

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // small markdown subset: **bold**, *italic*, "- " / "* " bullets, paragraphs
  function format(text) {
    const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>');
    let out = '', list = false;
    text.split('\n').forEach(line => {
      const m = line.match(/^\s*[-*•]\s+(.*)$/);
      if (m) {
        if (!list) { out += '<ul>'; list = true; }
        out += '<li>' + inline(m[1]) + '</li>';
      } else {
        if (list) { out += '</ul>'; list = false; }
        if (line.trim()) out += '<p>' + inline(line) + '</p>';
      }
    });
    return out + (list ? '</ul>' : '');
  }

  function bubble(role, text, extra) {
    const el = document.createElement('div');
    el.className = 'bubble ' + (role === 'assistant' ? 'coach' : 'user') + (extra ? ' ' + extra : '');
    if (role === 'assistant') el.dataset.who = 'Owner Assistant';
    el.innerHTML = role === 'assistant' ? format(text) : esc(text);
    chat.appendChild(el);
    chat.scrollTop = chat.scrollHeight;
    return el;
  }

  function prettyDue(d) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?/.exec(d || '');
    if (!m) return d || '';
    const dt = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
    const day = dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    return m[4] ? day + ', ' + dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : day + (d.length > 10 ? d.slice(10) : '');
  }

  function renderTodo(todo) {
    if (!todo) return;
    $('as-todo-title').textContent = 'Your to-do list · Round ' + todo.for_round;
    $('as-todo-due').textContent = todo.due ? 'Due ' + prettyDue(todo.due) + ' (ET)' : '';
    const icon = { done: '✓', todo: '!', optional: '·', info: 'i' };
    $('as-todo').innerHTML = (todo.items || []).map(it =>
      `<li data-s="${esc(it.status)}"><span class="tk" aria-hidden="true">${icon[it.status] || '·'}</span>` +
      `<span class="tl">${esc(it.label)}${it.status === 'done' ? ' <b>(done)</b>' : ''}` +
      `<span class="td">${it.due ? 'Due: ' + esc(prettyDue(it.due)) + ' · ' : ''}<a href="${BASE + esc(it.page)}">Open page</a></span></span></li>`
    ).join('') || '<li>Nothing to do right now.</li>';
  }

  async function post(body) {
    const base = { type: 'assistant_chat', team_id: session ? session.team_id : teamSel.value,
                   pin: session ? session.pin : pinIn.value.trim() };
    const res = await fetch(BACKEND_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(window.aulAuth ? aulAuth(Object.assign(base, body)) : Object.assign(base, body)),
    });
    return res.json();
  }

  function friendly(err) {
    if (/unknown submission type/i.test(err || '')) return 'The Owner Assistant isn\'t switched on yet. Your instructor still needs to connect it.';
    return err;
  }

  startBtn.addEventListener('click', async () => {
    if (!teamSel.value || (!pinIn.value.trim() && !(window.AUL && AUL.hasToken()))) { signMsg.textContent = 'Choose your team and enter your PIN.'; signMsg.className = 'co-msg err'; return; }
    startBtn.disabled = true; signMsg.textContent = 'Checking…'; signMsg.className = 'co-msg';
    try {
      const r = await post({ hello: true });
      if (!r.ok) { signMsg.textContent = friendly(r.error); signMsg.className = 'co-msg err'; startBtn.disabled = false; return; }
      session = { team_id: teamSel.value, pin: pinIn.value.trim() };
      $('co-signin').hidden = true; $('co-session').hidden = false;
      renderTodo(r.todo);
      const open = (r.todo && r.todo.items || []).filter(i => i.status === 'todo').length;
      bubble('assistant', `Hi, ${r.team_name} front office here. ` +
        (open ? `You have **${open}** item${open > 1 ? 's' : ''} still to do for Round ${r.todo.for_round}; they're marked in red above. ` : `You're all caught up for Round ${r.todo ? r.todo.for_round : ''}. `) +
        'Ask me about any rule, deadline or policy, or how to do something on the site.');
      input.focus();
    } catch (e) {
      signMsg.textContent = 'Could not reach the league server. Please try again.'; signMsg.className = 'co-msg err';
      startBtn.disabled = false;
    }
  });
  pinIn.addEventListener('keydown', e => { if (e.key === 'Enter') startBtn.click(); });

  async function send(text) {
    text = (text || '').trim();
    if (!text || busy || !session) return;
    busy = true; sendBtn.disabled = true; input.value = '';
    bubble('user', text);
    const wait = bubble('assistant', 'Checking…', 'thinking');
    try {
      // the free Gemini tier allows only so many answers a minute for the
      // whole class; when the backend says it was busy, retry quietly twice
      let r = await post({ message: text, history });
      for (let tries = 0; r.ok && r.retry && tries < 2; tries++) {
        wait.textContent = 'Lots of owners are asking right now. I\'ll answer in a few seconds…';
        await new Promise(res => setTimeout(res, 20000));
        r = await post({ message: text, history });
      }
      wait.remove();
      if (r.ok) {
        bubble('assistant', r.reply);
        if (r.todo) renderTodo(r.todo);
        if (!r.fallback) history.push({ role: 'user', text }, { role: 'assistant', text: r.reply });
        history = history.slice(-10);
      } else {
        bubble('assistant', friendly(r.error));
      }
    } catch (e) {
      wait.remove();
      bubble('assistant', 'I lost the connection to the league server. Try that again.');
    }
    busy = false; sendBtn.disabled = false; input.focus();
  }

  sendBtn.addEventListener('click', () => send(input.value));
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input.value); } });
  document.querySelectorAll('.co-chip').forEach(c => c.addEventListener('click', () => send(c.textContent)));
})();
