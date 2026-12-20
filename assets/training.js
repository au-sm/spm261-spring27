// Weekly Training Plan (training/index.html). Data comes from the TN_DATA blob
// the page generator embeds (engine/render_training_site.py). Saves go to
// backend.gs (type "training_plan"); "Load my saved plan" uses type
// "training_get", which only ever returns the signed-in team's own plans.
// evaluate() below MUST match engine/training.py evaluate() exactly.
(function () {
  const D = TN_DATA;
  const $ = id => document.getElementById(id);
  const DAY_KEYS = D.days.map(d => d[0]);
  const teamSel = $('tn-team'), pinIn = $('tn-pin'), saveBtn = $('tn-save'), loadBtn = $('tn-load'), msg = $('tn-msg');
  const resSel = $('tn-reserves');

  function setMsg(text, cls) { msg.textContent = text; msg.className = 'tn-msg ' + (cls || ''); }

  function evaluate(plan) {
    const L = {}; DAY_KEYS.forEach(k => { L[k] = D.sessions[plan[k]].load; });
    const total = DAY_KEYS.reduce((a, k) => a + L[k], 0);
    const good = [], warn = []; let edge = 0, inj = 0;
    const restDay = DAY_KEYS.some(k => k !== 'md_m1' && plan[k] === 'rest');
    if (plan.md_p1 === 'recovery' || plan.md_p1 === 'rest') good.push('Starters recover the day after the match.');
    if (restDay) good.push('A full rest day in the week.');
    if (plan.md_m5 === 'strength' || plan.md_m4 === 'strength') good.push('Heavy strength and conditioning early in the week.');
    if (plan.md_m4 === 'tactical' || plan.md_m3 === 'tactical') good.push('Tactical game-model work mid-week.');
    if (plan.md_m3 === 'speed' || plan.md_m2 === 'speed') good.push('A short, sharp speed and set-piece session close to the match.');
    if (plan.md_m1 === 'activation') good.push('Light activation the day before the match.');
    if (plan.reserves === 'scrimmage') good.push('Reserves get a match-like workout and stay sharp.');
    edge += 0.5 * good.length;
    if (L.md_m1 >= 3) { warn.push('Heavy session the day before the match: tired legs on match day.'); edge -= 1.5; inj += 0.4; }
    if (plan.md_m2 === 'strength') { warn.push('Heavy strength work only two days out: not fully recovered by kickoff.'); edge -= 0.5; inj += 0.2; }
    if (L.md_p1 >= 3) { warn.push('Starters train hard the day after a match: high injury risk.'); edge -= 0.5; inj += 0.4; }
    if (!restDay) { warn.push('No full rest day before the match: fatigue builds up.'); inj += 0.3; }
    if (total >= 16) { warn.push(`Very heavy week (load ${total}): injury risk rises.`); inj += 0.3; }
    if (total <= 6) { warn.push(`Very light week (load ${total}): the team is under-trained.`); edge -= 1.0; }
    const recovered = (plan.md_p1 === 'recovery' || plan.md_p1 === 'rest') && restDay && total <= 14 && L.md_m1 <= 1;
    let im = 1 + inj - (recovered ? 0.2 : 0);
    edge = Math.round(Math.max(-2, Math.min(3, edge)) * 100) / 100;
    im = Math.round(Math.max(0.8, Math.min(2, im)) * 100) / 100;
    let grade = 'Risky';
    if (edge >= 2.5 && im <= 1.0) grade = 'Excellent';
    else if (edge >= 1.5 && im <= 1.3) grade = 'Good';
    else if (edge >= 0 && im <= 1.3) grade = 'Fair';
    return { edge_pct: edge, injury_mult: im, grade, good, warnings: warn, load: total };
  }
  window.tnEvaluate = evaluate; // used by the engine-parity test

  function currentPlan() {
    const p = {}; DAY_KEYS.forEach(k => { p[k] = $('tn-' + k).value; }); p.reserves = resSel.value;
    return p;
  }
  function complete(p) { return DAY_KEYS.every(k => D.sessions[p[k]]) && D.reserves[p.reserves]; }

  function fillSelects() {
    const opts = '<option value="">Choose a session</option>' +
      Object.entries(D.sessions).map(([k, s]) => `<option value="${k}">${s.label}</option>`).join('');
    DAY_KEYS.forEach(k => { $('tn-' + k).innerHTML = opts; });
    resSel.innerHTML = '<option value="">Choose a session</option>' +
      Object.entries(D.reserves).map(([k, s]) => `<option value="${k}">${s.label}</option>`).join('');
  }

  function refresh() {
    const p = currentPlan();
    DAY_KEYS.forEach(k => {
      const s = D.sessions[p[k]];
      $('tn-bar-' + k).style.width = s ? (s.load / 4 * 100) + '%' : '0';
    });
    const g = $('tn-grade'), list = $('tn-read'), lt = $('tn-loadtxt');
    if (!complete(p)) {
      g.textContent = '—'; g.className = 'tn-grade';
      const left = DAY_KEYS.filter(k => !p[k]).length + (p.reserves ? 0 : 1);
      lt.textContent = `Choose a session for ${left} more day${left === 1 ? '' : 's'} to see the coach's read.`;
      list.innerHTML = '';
      return;
    }
    const ev = evaluate(p);
    g.textContent = ev.grade; g.className = 'tn-grade g-' + ev.grade;
    lt.textContent = `Weekly load ${ev.load}`;
    list.innerHTML = ev.good.map(t => `<li class="ok">${t}</li>`).join('') +
                     ev.warnings.map(t => `<li class="bad">${t}</li>`).join('');
  }

  function applyPlan(plan) {
    DAY_KEYS.forEach(k => { $('tn-' + k).value = plan[k] || ''; });
    resSel.value = plan.reserves || '';
    refresh();
  }

  function fillTeams(list) {
    teamSel.innerHTML = '<option value="">Select your team</option>' +
      list.map(t => `<option value="${t.id}">${t.name}${t.owner ? ' (' + t.owner + ')' : ''}</option>`).join('');
    if (window.AUL && AUL.applySession) AUL.applySession();
    autoLoad();
  }

  function authed() { return !!(window.AUL && AUL.hasToken && AUL.hasToken()); }
  async function post(body) {
    const res = await fetch(BACKEND_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify((window.aulAuth || (b => b))(body)) });
    return res.json();
  }

  async function loadSaved(quiet) {
    const tid = teamSel.value, pin = pinIn.value.trim();
    if (!tid || (!pin && !authed())) { if (!quiet) setMsg('Choose your team and enter your PIN first.', 'err'); return; }
    if (!quiet) setMsg('Loading…');
    try {
      const r = await post({ type: 'training_get', team_id: tid, pin });
      if (!r.ok) { if (!quiet) setMsg('Not accepted: ' + r.error, 'err'); return; }
      const rows = (r.plans || []).filter(x => Number(x.from_round) <= D.next_round)
        .sort((a, b) => (Number(a.from_round) - Number(b.from_round)) || String(a.submitted_at).localeCompare(String(b.submitted_at)));
      const latest = rows[rows.length - 1] || (r.plans || []).slice(-1)[0];
      if (!latest) { if (!quiet) setMsg('No saved plan yet: your team trains a standard week.', ''); return; }
      applyPlan(JSON.parse(latest.plan));
      setMsg(`Loaded your plan (in force from Round ${latest.from_round}).`, 'ok');
    } catch (e) {
      if (!quiet) setMsg('Could not reach the league server. Please try again.', 'err');
    }
  }

  let autoLoaded = false;
  function autoLoad() {
    if (autoLoaded || !authed() || !teamSel.value) return;
    autoLoaded = true; loadSaved(true);
  }

  DAY_KEYS.forEach(k => $('tn-' + k).addEventListener('change', refresh));
  resSel.addEventListener('change', refresh);
  teamSel.addEventListener('change', () => { autoLoaded = false; autoLoad(); });
  loadBtn.addEventListener('click', () => loadSaved(false));

  saveBtn.addEventListener('click', async () => {
    const tid = teamSel.value, pin = pinIn.value.trim(), plan = currentPlan();
    if (!tid || (!pin && !authed())) { setMsg('Choose your team and enter your PIN.', 'err'); return; }
    if (!complete(plan)) { setMsg('Choose a session for every day, including the reserves.', 'err'); return; }
    saveBtn.disabled = true; setMsg('Saving…');
    try {
      const r = await post({ type: 'training_plan', team_id: tid, pin, round: D.next_round, plan });
      if (r.ok) { setMsg(`Saved. Your plan applies from Round ${D.next_round} until you change it.`, 'ok'); pinIn.value = ''; }
      else setMsg('Not accepted: ' + r.error, 'err');
    } catch (e) {
      setMsg('Could not reach the league server. Please try again.', 'err');
    }
    saveBtn.disabled = !D.open;
  });

  fillSelects();
  refresh();
  if (!D.open) { saveBtn.disabled = true; setMsg('The season is over.'); }

  const local = Object.entries(D.teams).map(([id, t]) => ({ id, name: t.name }));
  if (typeof BACKEND_URL === 'undefined' || !/^https:\/\//.test(BACKEND_URL)) {
    document.querySelectorAll('.sub-backend-warning').forEach(el => el.hidden = false);
    saveBtn.disabled = true; loadBtn.disabled = true;
    fillTeams(local);
  } else {
    fetch(BACKEND_URL).then(r => r.json()).then(d => fillTeams(d.ok ? d.teams : local)).catch(() => fillTeams(local));
  }
  window.addEventListener('pageshow', autoLoad);
})();
