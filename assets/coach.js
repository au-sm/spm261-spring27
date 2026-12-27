// Head Coach chat (coach/index.html). Sign-in sends a "coach_chat" hello to
// backend.gs, which checks the PIN and returns the team snapshot; every
// question then goes to the same type with the recent history. The model
// call and the team briefing both live server-side. Top-level names are
// co-prefixed so this file can't collide with assets/submissions.js.
(function () {
  const $ = id => document.getElementById(id);
  const money = n => '$' + Number(n).toLocaleString('en-US');
  const ordinal = n => n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || 'th');
  const teamSel = $('co-team'), pinIn = $('co-pin'), startBtn = $('co-start'), signMsg = $('co-signin-msg');
  const chat = $('co-chat'), input = $('co-input'), sendBtn = $('co-send');
  let session = null, history = [], busy = false, coach = null, hiringOpen = false, taken = {}, tierShown = 0, greeted = false;
  const POOL = (typeof CO_POOL !== 'undefined' && CO_POOL) || [];
  const BYID = {}; POOL.forEach(c => { BYID[c.id] = c; });
  const PRON = { she: 'she/her', he: 'he/him', they: 'they/them' };
  const pay = n => '$' + (n / 1e6).toFixed(2) + 'M';
  const edgeTxt = e => e > 0 ? '+' + Math.round(e * 100) + '% match edge' : 'no match edge';
  const coachName = () => (coach && coach.name) || 'Coach';
  function showMood(m) {
    const el = $('co-mood');
    if (!el || !m) return;
    el.dataset.m = m.total > 0 ? 'pos' : m.total < 0 ? 'neg' : 'mid';
    el.textContent = 'Mood: ' + m.label;
    const sign = n => (n > 0 ? '+' : '') + n;
    $('co-mood-why').textContent = `Recent results ${sign(m.results)}, how you treat your coach ${sign(m.talk)}. Team strength ${m.total ? sign(Math.round(m.total * 2 / 3 * 10) / 10) + '%' : 'unchanged'}.`;
  }
  function showMeet(round, met) {
    const el = $('co-meet');
    if (!el || !round) return;
    el.hidden = false;
    el.classList.toggle('done', !!met);
    el.innerHTML = met
      ? `<b>Round ${round} meeting done.</b> You can now submit your <a href="../dashboard/#lineup">Weekly Lineup</a>: formation, strategy and your own rationale.`
      : `<b>Round ${round} coach meeting:</b> talk your plan through with your coach (one message of 20+ characters) before you submit your <a href="../dashboard/#lineup">Weekly Lineup</a>.`;
  }
  function renderCoach(c, m) {
    coach = c;
    const host = $('co-coach');
    if (!c) { host.hidden = true; return; }
    host.innerHTML = `<img src="../${c.portrait}" alt="Portrait of ${esc(c.name)}"><div><div class="role">Head Coach</div><h2>${esc(c.name)}</h2>` +
      `<div class="facts">${esc(c.age)} &middot; ${esc(c.nationality)} &middot; ${esc(c.years_coaching)} years coaching</div>` +
      `<div class="facts"><b>${esc(c.philosophy)}</b>, likes a ${esc(c.preferred_formation)} ${esc(c.preferred_strategy)} &middot; ${esc(c.personality)}</div>` +
      (c.salary !== undefined ? `<div class="pay">${esc(c.tier_label || '')} &middot; salary ${pay(c.salary)} (paid once) &middot; ${edgeTxt(c.match_edge || 0)}</div>` : '') +
      `<span class="hc-mood" id="co-mood" data-m="mid"></span><div class="hc-why" id="co-mood-why"></div>` +
      (hiringOpen ? '<button type="button" class="change" id="co-change">Change coach</button>' : '') + '</div>';
    showMood(m);
    const ch = $('co-change');
    if (ch) ch.addEventListener('click', () => showPicker());
  }

  /* ---------- hiring ---------- */
  function showPicker(note) {
    $('co-session').hidden = true; $('co-picker').hidden = false;
    $('co-picker-note').textContent = note || (coach ? 'Current: ' + coach.name + ' (' + pay(coach.salary) + ')' : 'No coach hired yet');
    const tiers = [...new Set(POOL.map(c => c.tier))].sort();
    $('co-tiers').innerHTML = '<button type="button" data-t="0" aria-pressed="' + (!tierShown) + '">All</button>' + tiers.map(t => {
      const c = POOL.find(x => x.tier === t);
      return `<button type="button" data-t="${t}" aria-pressed="${tierShown === t}">${esc(c.tier_label)} &middot; ${pay(c.salary)}</button>`;
    }).join('');
    $('co-tiers').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { tierShown = Number(b.dataset.t); showPicker(note); }));
    $('co-grid').innerHTML = POOL.filter(c => !tierShown || c.tier === tierShown).map(c => {
      const mine = coach && coach.id === c.id, by = taken[c.id], off = (by && !mine) || !hiringOpen;
      return `<button type="button" class="pick" data-id="${esc(c.id)}" aria-pressed="${!!mine}"${off ? ' disabled' : ''}>` +
        `<img src="../${esc(c.portrait)}" alt="" loading="lazy"><span class="pn">${esc(c.name)}</span>` +
        `<span class="pm">${esc(c.age)} · ${esc(PRON[c.pronoun] || c.pronoun)} · ${esc(c.nationality)} · ${esc(c.years_coaching)} yrs</span>` +
        `<span class="pt">${esc(c.tier_label)} · <b>${pay(c.salary)}</b></span><span class="pe">${edgeTxt(c.match_edge)}</span>` +
        `<span class="ps">${esc(c.philosophy)} · ${esc(c.preferred_formation)} ${esc(c.preferred_strategy)}</span>` +
        `<span class="pc">${esc(c.personality)}. ${esc(c.record.charAt(0).toUpperCase() + c.record.slice(1))}.</span>` +
        (mine ? '<span class="tk" style="color:var(--good)">Your coach</span>' : by ? `<span class="tk">Hired by ${esc(by)}</span>` : '') + '</button>';
    }).join('');
    $('co-grid').querySelectorAll('.pick:not(:disabled)').forEach(b => b.addEventListener('click', () => hire(b.dataset.id, b)));
  }

  async function hire(id, btn) {
    if (busy) return;
    const c = BYID[id];
    if (!c || (coach && coach.id === id)) { if (coach) enterSession(lastHello); return; }
    if (!confirm(`Hire ${c.name} for ${pay(c.salary)}? The salary is paid once from your club budget.` + (coach ? ` ${coach.name} leaves and you no longer pay their salary.` : ''))) return;
    busy = true;
    $('co-grid').querySelectorAll('.pick').forEach(b => { b.disabled = true; });
    btn.querySelector('.ps').textContent = 'Hiring…';
    try {
      const r = await post({ choose_coach: id });
      busy = false;
      if (!r.ok) { if (r.taken) taken = r.taken; if (r.hiring_open !== undefined) hiringOpen = r.hiring_open; showPicker(friendly(r.error)); return; }
      const changed = coach && coach.id !== id;
      if (changed) history = [];
      greeted = !changed && greeted;
      enterSession(r);
    } catch (e) {
      busy = false;
      showPicker('Could not save your hire. Try again.');
    }
  }

  let lastHello = null;
  function enterSession(r) {
    lastHello = r;
    taken = r.taken || taken; hiringOpen = !!r.hiring_open;
    $('co-s-name').textContent = r.team_name;
    $('co-s-pos').textContent = r.position + ' / ' + CO_TEAMS.length;
    $('co-s-rec').textContent = r.record + ' · ' + r.points + ' pts';
    $('co-s-cash').textContent = money(r.cash);
    $('co-s-next').textContent = 'Next: ' + r.next;
    $('co-signin').hidden = true;
    if (!r.coach) { coach = null; showPicker(); return; }
    $('co-picker').hidden = true; $('co-session').hidden = false;
    renderCoach(Object.assign({}, BYID[r.coach_id] || {}, r.coach), r.mood);
    showMeet(r.for_round, r.met);
    if (!greeted) {
      greeted = true;
      const greet = !r.mood || r.mood.total === 0 ? 'Come in, sit down.' : r.mood.total > 0 ? 'Boss! Good to see you, come in.' : 'You wanted to see me. Let\'s talk.';
      bubble('coach', `${greet} We're ${ordinal(r.position)} with ${r.points} points right now. What's on your mind: the squad, the next match, or the business side?`);
    }
    input.focus();
  }

  teamSel.innerHTML = '<option value="">Select your team</option>' +
    CO_TEAMS.map(t => `<option value="${t.id}">${t.name}${t.owner ? ' (' + t.owner + ')' : ''}</option>`).join('');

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
    el.className = 'bubble ' + role + (extra ? ' ' + extra : '');
    if (role === 'coach') el.dataset.who = coachName();
    el.innerHTML = role === 'coach' ? format(text) : esc(text);
    chat.appendChild(el);
    chat.scrollTop = chat.scrollHeight;
    return el;
  }

  async function post(body) {
    const res = await fetch(BACKEND_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(window.aulAuth ? aulAuth(Object.assign({ type: 'coach_chat', team_id: session ? session.team_id : teamSel.value,
                                           pin: session ? session.pin : pinIn.value.trim() }, body)) : Object.assign({ type: 'coach_chat', team_id: session ? session.team_id : teamSel.value,
                                           pin: session ? session.pin : pinIn.value.trim() }, body)),
    });
    return res.json();
  }

  function friendly(err) {
    if (/unknown submission type/i.test(err || '')) return 'The head coach chat isn\'t switched on yet. Your instructor still needs to connect it.';
    return err;
  }

  startBtn.addEventListener('click', async () => {
    if (!teamSel.value || (!pinIn.value.trim() && !(window.AUL && AUL.hasToken()))) { signMsg.textContent = 'Choose your team and enter your PIN.'; signMsg.className = 'co-msg err'; return; }
    startBtn.disabled = true; signMsg.textContent = 'Checking…'; signMsg.className = 'co-msg';
    try {
      const r = await post({ hello: true });
      if (!r.ok) { signMsg.textContent = friendly(r.error); signMsg.className = 'co-msg err'; startBtn.disabled = false; return; }
      session = { team_id: teamSel.value, pin: pinIn.value.trim() };
      enterSession(r);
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
    const wait = bubble('coach', 'Thinking…', 'thinking');
    try {
      // free-tier Gemini allows only so many answers a minute across the
      // whole class; when the backend says the model was busy, wait and
      // retry quietly (twice) instead of making the student resend
      let r = await post({ message: text, history });
      for (let tries = 0; r.ok && r.retry && tries < 2; tries++) {
        wait.textContent = 'Lots of teams are asking right now. Your coach will answer in a few seconds…';
        await new Promise(res => setTimeout(res, 20000));
        r = await post({ message: text, history });
      }
      wait.remove();
      if (r.ok) {
        bubble('coach', r.reply);
        if (r.mood) showMood(r.mood);
        if (r.for_round) showMeet(r.for_round, r.met);
        if (!r.fallback) history.push({ role: 'user', text }, { role: 'coach', text: r.reply });
        history = history.slice(-10);
      } else {
        bubble('coach', friendly(r.error));
      }
    } catch (e) {
      wait.remove();
      bubble('coach', 'I lost the connection to the league server. Try that again.');
    }
    busy = false; sendBtn.disabled = false; input.focus();
  }

  sendBtn.addEventListener('click', () => send(input.value));
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input.value); } });
  document.querySelectorAll('.co-chip').forEach(c => c.addEventListener('click', () => send(c.textContent)));
})();
