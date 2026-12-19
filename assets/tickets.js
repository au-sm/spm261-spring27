// Tickets page (tickets/index.html). Data comes from the TK_DATA blob the
// page generator embeds (engine/render_tickets_site.py), including the exact
// coefficients of engine/attendance.py compute_plan_gate, so the estimate
// here uses the same formula as match day. Plans go to backend.gs (type
// "ticket_plan"), one per (team, round); a resubmission replaces the old
// plan. Top-level names are tk- prefixed so nothing collides with other
// page scripts.
(function () {
  const D = TK_DATA, S = D.sections, C = D.coef;
  const $ = id => document.getElementById(id);
  const money = n => '$' + Math.round(Number(n)).toLocaleString('en-US');
  const short = n => n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : '$' + Math.round(n / 1000).toLocaleString('en-US') + 'K';
  const teamSel = $('tk-team'), pinIn = $('tk-pin'), roundSel = $('tk-round'), btn = $('tk-submit'), msg = $('tk-msg');
  const KEYS = ['ga', 'group', 'club', 'suites'];
  const HELP = {
    ga: 'Price per seat. Everyday fans: the higher the price, the fewer seats sell.',
    group: 'Discount off your GA price for schools, clubs and companies.',
    club: 'Price per club seat. Buyers follow Star Power.',
    suites: 'Price per suite for one match (' + D.suite_guests + ' guests each).',
  };
  let plan = Object.assign({}, D['default']);
  let saved = {};  // round -> plan the server has for the signed-in team

  function setMsg(text, cls) { msg.textContent = text; msg.className = 'msg ' + (cls || ''); }
  const fmtVal = (k, v) => k === 'group' ? v + '% off' : money(v);

  // --- controls -----------------------------------------------------------
  $('tk-ctls').innerHTML = KEYS.map(k => `
    <div class="ctl">
      <div class="ctl-head"><b>${S[k].label}</b><span class="ctl-val" id="tk-v-${k}"></span></div>
      <small>${HELP[k]}</small>
      <input type="range" id="tk-${k}" min="${S[k].min}" max="${S[k].max}" step="${S[k].step}" aria-label="${S[k].label}">
    </div>`).join('');
  KEYS.forEach(k => $('tk-' + k).addEventListener('input', e => { plan[k] = Number(e.target.value); update(); }));

  // --- seat chart: tap a section to jump to its price control -------------
  // Section colours are the series order used on the Data pages; the fill
  // shade shows the share of seats the current plan is estimated to sell.
  const COL = { ga: '#257de0', group: '#00a383', club: '#e0702c', suites: '#8a3b5c' };
  const R = (k, x, y, w, h, rx) => `<rect class="sec" data-sec="${k}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx || 3}" tabindex="-1"/>`;
  const suiteBoxes = Array.from({ length: 10 }, (_, i) => R('suites', 112 + i * 18, 228, 16, 12, 2)).join('') +
                     Array.from({ length: 10 }, (_, i) => R('suites', 112 + i * 18, 8, 16, 12, 2)).join('');
  $('tk-map').innerHTML = `
  <svg viewBox="0 0 400 248" role="img" aria-label="Stadium seat chart">
    <g>
      ${R('ga', 70, 26, 260, 44, 10)}
      ${R('ga', 70, 178, 72, 44, 10)}${R('ga', 258, 178, 72, 44, 10)}
      ${R('ga', 338, 74, 52, 100, 10)}
      ${R('group', 10, 74, 52, 100, 10)}
      ${R('club', 146, 178, 108, 44, 6)}
      ${suiteBoxes}
    </g>
    <rect x="70" y="76" width="260" height="96" rx="4" fill="#3f7a46"/>
    <g fill="none" stroke="rgba(255,255,255,.7)" stroke-width="1.2">
      <rect x="76" y="82" width="248" height="84"/><line x1="200" y1="82" x2="200" y2="166"/><circle cx="200" cy="124" r="14"/>
      <rect x="76" y="104" width="26" height="40"/><rect x="298" y="104" width="26" height="40"/>
    </g>
    <text x="200" y="128" text-anchor="middle" class="pl" font-size="9">PITCH</text>
    <text x="200" y="45" text-anchor="middle" class="lab">GENERAL ADMISSION</text>
    <text x="200" y="61" text-anchor="middle" class="lab2" id="tk-m-ga"></text>
    <text x="36" y="118" text-anchor="middle" class="lab">GROUP</text>
    <text x="36" y="134" text-anchor="middle" class="lab2" id="tk-m-group"></text>
    <text x="364" y="118" text-anchor="middle" class="lab">GA</text>
    <text x="364" y="134" text-anchor="middle" class="lab2" id="tk-m-ga2"></text>
    <text x="106" y="197" text-anchor="middle" class="lab">GA</text>
    <text x="294" y="197" text-anchor="middle" class="lab">GA</text>
    <text x="200" y="197" text-anchor="middle" class="lab">CLUB</text>
    <text x="200" y="213" text-anchor="middle" class="lab2" id="tk-m-club"></text>
  </svg>
  <div class="tk-legend" id="tk-m-suites"></div>
  <div class="tk-legend">${KEYS.map(k => `<span><i style="background:${COL[k]}"></i>${S[k].label}</span>`).join('')}<span>Darker = more seats sold</span></div>`;
  let current = null;
  function pick(k) {
    current = k;
    document.querySelectorAll('#tk-map .sec').forEach(el => el.classList.toggle('on', el.dataset.sec === k));
    document.querySelectorAll('.ctl').forEach(el => el.classList.toggle('on', el.dataset.sec === k));
    const ctl = $('tk-' + k);
    ctl.closest('.ctl').scrollIntoView({ behavior: 'smooth', block: 'center' });
    ctl.focus({ preventScroll: true });
  }
  document.querySelectorAll('#tk-map .sec').forEach(el => {
    el.addEventListener('click', () => pick(el.dataset.sec));
    el.style.fill = COL[el.dataset.sec];
    el.insertAdjacentHTML('afterbegin', `<title>${S[el.dataset.sec].label}</title>`);
  });
  KEYS.forEach(k => { const c = $('tk-' + k).closest('.ctl'); c.dataset.sec = k;
    $('tk-' + k).addEventListener('focus', () => { if (current !== k) { current = k;
      document.querySelectorAll('#tk-map .sec').forEach(el => el.classList.toggle('on', el.dataset.sec === k));
      document.querySelectorAll('.ctl').forEach(el => el.classList.toggle('on', el.dataset.sec === k)); } }); });

  function paintMap(g) {
    KEYS.forEach(k => {
      const s = g.sections[k], fill = s.sold / s.seats;
      document.querySelectorAll(`#tk-map .sec[data-sec="${k}"]`).forEach(el => { el.style.fillOpacity = (0.25 + 0.75 * fill).toFixed(2); });
    });
    const pct = k => Math.round(100 * g.sections[k].sold / g.sections[k].seats) + '% sold';
    $('tk-m-ga').textContent = `${money(plan.ga)} · ${pct('ga')}`;
    $('tk-m-ga2').textContent = money(plan.ga);
    $('tk-m-group').textContent = `${money(g.sections.group.price)}`;
    $('tk-m-club').textContent = `${money(plan.club)} · ${pct('club')}`;
    $('tk-m-suites').innerHTML = `<span><b>Suites</b> (small boxes, top and bottom): ${money(plan.suites)} each · ${g.sections.suites.sold} of ${S.suites.seats} sold</span>`;
  }

  function setControls() {
    KEYS.forEach(k => { $('tk-' + k).value = plan[k]; });
  }

  // --- the formula (mirror of attendance.compute_plan_gate) ---------------
  function gate(p, form, star) {
    const clamp = r => Math.max(D.min_rate, Math.min(1, r));
    const d = D.base_rate + (form - 0.5) * D.form_weight + (star - 50) / 50 * D.star_weight;
    const disc = p.group / 100, ga = p.ga;
    const rates = {
      ga: clamp(d + C.ga_slope * C.ga_ref - C.ga_slope * ga),
      group: clamp(C.group_base + C.group_disc * disc + (form - 0.5) * C.group_form - C.group_slope * (ga - C.ga_ref)),
      club: clamp(C.club_base + (star - 50) / 50 * C.club_star + (form - 0.5) * C.club_form - C.club_slope * (p.club - C.club_ref)),
      suites: clamp(C.suite_base + (star - 50) / 50 * C.suite_star + (form - 0.5) * C.suite_form - C.suite_slope * (p.suites - C.suite_ref)),
    };
    const prices = { ga: ga, group: Math.round(ga * (1 - disc)), club: p.club, suites: p.suites };
    const out = { sections: {}, revenue: 0, fans: 0 };
    KEYS.forEach(k => {
      const sold = Math.round(S[k].seats * rates[k]);
      const rev = sold * prices[k];
      out.sections[k] = { sold, seats: S[k].seats, price: prices[k], revenue: rev };
      out.revenue += rev;
      out.fans += sold * (k === 'suites' ? D.suite_guests : 1);
    });
    return out;
  }

  function update() {
    KEYS.forEach(k => { $('tk-v-' + k).textContent = fmtVal(k, plan[k]); });
    const t = D.teams[teamSel.value];
    const form = t ? t.form : 0.5, star = t ? t.star : 50;
    const g = gate(plan, form, star);
    paintMap(g);
    $('tk-total').textContent = short(g.revenue);
    $('tk-fans').textContent = g.fans.toLocaleString('en-US');
    const mid = (D.away_min + D.away_max) / 2;
    $('tk-share').textContent = short(g.revenue * (1 - mid));
    $('tk-mini').innerHTML = `Estimated gate <b>${short(g.revenue)}</b> · ${g.fans.toLocaleString('en-US')} fans`;
    $('tk-est').innerHTML = KEYS.map(k => {
      const s = g.sections[k], pct = Math.round(100 * s.sold / s.seats);
      const price = k === 'group' ? money(s.price) + ` <small>(${plan.group}% off)</small>` : money(s.price);
      return `<tr><td>${S[k].label}<div class="fill"><i style="width:${pct}%"></i></div></td>` +
             `<td class="num mono">${price}</td><td class="num mono">${s.sold.toLocaleString('en-US')} / ${s.seats.toLocaleString('en-US')}</td>` +
             `<td class="num mono">${money(s.revenue)}</td></tr>`;
    }).join('');
    $('tk-basis').textContent = t
      ? (t.played
          ? `Based on ${t.name}'s recent form (${Math.round(t.form * 100)}% wins in its last ${Math.min(3, t.played)} matches) and the Star Power of its best XI (${t.star}).`
          : `${t.name} has not played yet, so form counts as average (50%). Star Power of its best XI: ${t.star}.`)
      : 'Choose your team to base the estimate on its form and Star Power. Until then, an average team is assumed.';
  }

  // --- team / round pickers -----------------------------------------------
  function fillTeams(list) {
    teamSel.innerHTML = '<option value="">Select your team</option>' +
      list.map(t => `<option value="${t.id}">${t.name}${t.owner ? ' (' + t.owner + ')' : ''}</option>`).join('');
    const f = $('tk-filter');
    f.innerHTML = '<option value="">All teams</option>' + list.map(t => `<option value="${t.id}">${t.name}</option>`).join('');
  }

  function fillRounds() {
    const t = D.teams[teamSel.value];
    if (!t) { roundSel.innerHTML = '<option value="">Choose your team first</option>'; renderSaved(); update(); return; }
    roundSel.innerHTML = t.home.length
      ? t.home.map(h => `<option value="${h.round}">Round ${h.round} · Home vs ${h.opp}${h.date ? ' · ' + h.date : ''}${saved[h.round] ? ' ✓' : ''}</option>`).join('')
      : '<option value="">No home matches left this season</option>';
    loadRoundPlan();
    renderSaved();
  }

  function loadRoundPlan() {
    const p = saved[roundSel.value];
    plan = Object.assign({}, D['default'], p || {});
    setControls(); update();
  }

  function renderSaved() {
    const t = D.teams[teamSel.value], box = $('tk-saved');
    const s = window.AUL && AUL.session && AUL.session();
    if (!t || !s || String(s.team_id) !== String(teamSel.value)) {
      box.innerHTML = t ? '<span class="note">Sign in on the Home tab to see which home matches already have a plan.</span>' : '';
      return;
    }
    if (!t.home.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<b>Your upcoming home matches</b><ul>' + t.home.map(h => saved[h.round]
      ? `<li class="ok">Round ${h.round} vs ${h.opp}: plan saved (GA ${money(saved[h.round].ga)}, Group ${saved[h.round].group}% off, Club ${money(saved[h.round].club)}, Suite ${money(saved[h.round].suites)})</li>`
      : `<li class="miss">Round ${h.round} vs ${h.opp}: no plan yet</li>`).join('') + '</ul>';
  }

  function fetchSaved() {
    const s = window.AUL && AUL.session && AUL.session();
    if (!s || !AUL.backendReady || !AUL.backendReady()) return;
    AUL.post({ type: 'my_ticket_plans', token: s.token }).then(r => {
      if (!r || !r.ok) return;
      saved = {};
      r.plans.forEach(p => { saved[p.round] = { ga: Number(p.ga), group: Number(p.group), club: Number(p.club), suites: Number(p.suites) }; });
      if (String(teamSel.value) === String(s.team_id)) { const keep = roundSel.value; fillRounds(); if (keep) { roundSel.value = keep; loadRoundPlan(); } }
    }).catch(() => {});
  }

  teamSel.addEventListener('change', fillRounds);
  roundSel.addEventListener('change', loadRoundPlan);
  $('tk-reset').addEventListener('click', () => { plan = Object.assign({}, D['default']); setControls(); update(); setMsg(''); });

  $('tk-filter').addEventListener('change', e => {
    const v = e.target.value;
    document.querySelectorAll('#tk-log tr[data-teams]').forEach(tr => {
      tr.hidden = !!v && tr.dataset.teams.split(',').indexOf(v) < 0;
    });
  });

  btn.addEventListener('click', async () => {
    const tid = teamSel.value, pin = pinIn.value.trim(), rnd = Number(roundSel.value);
    if (!tid || (!pin && !(window.AUL && AUL.hasToken())) || !rnd) {
      setMsg('Choose your team, enter your PIN, and pick a home match.', 'err'); return;
    }
    btn.disabled = true; setMsg('Submitting…');
    try {
      const res = await fetch(BACKEND_URL, {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify((window.aulAuth || (b => b))({ type: 'ticket_plan', team_id: tid, pin, round: rnd,
          ga: plan.ga, group: plan.group, club: plan.club, suites: plan.suites })),
      });
      const r = await res.json();
      if (r.ok) {
        saved[rnd] = Object.assign({}, plan);
        const keep = roundSel.value; fillRounds(); roundSel.value = keep;
        setMsg(`Saved: your ticket plan for Round ${rnd}. You can change it any time before that round is played.`, 'ok');
        pinIn.value = '';
      } else {
        setMsg('Not accepted: ' + r.error, 'err');
      }
    } catch (e) {
      setMsg('Could not reach the league server. Please try again.', 'err');
    }
    btn.disabled = false;
  });

  const localTeams = () => Object.entries(D.teams).map(([id, t]) => ({ id, name: t.name }));
  if (typeof BACKEND_URL === 'undefined' || !/^https:\/\//.test(BACKEND_URL)) {
    document.querySelectorAll('.sub-backend-warning').forEach(el => el.hidden = false);
    btn.disabled = true;
    fillTeams(localTeams());
  } else {
    fetch(BACKEND_URL).then(r => r.json()).then(d => fillTeams(d.ok ? d.teams.map(t => ({ id: String(t.id), name: t.name, owner: t.owner })) : localTeams()))
      .catch(() => fillTeams(localTeams()))
      .then(fetchSaved);
  }
  fillRounds();
})();
