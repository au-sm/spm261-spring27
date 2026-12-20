// player headshot <img> (assets/heads/<player_id>.svg); the site root is found from the shared stylesheet link
var AUL_HBASE = ((document.querySelector('link[href*="assets/app.css"]') || {}).href || '').replace(/assets\/app\.css.*$/, '');
function aulHead(id, cls) { return id == null || id === '' ? '' : '<img class="ph' + (cls ? ' ' + cls : '') + '" loading="lazy" alt="" src="' + AUL_HBASE + 'assets/heads/' + id + '.svg" onerror="this.style.visibility=\'hidden\'">'; }
// AU Soccer League -- shared submission frontend, mounted directly
// on Dashboard (Rename Team / Draft Board / Weekly Lineup), Sponsorship
// Marketplace (Sponsorship Deal), and TV Rights Marketplace (Local TV
// Deal) -- there is no separate Submit page anymore. Talks to backend.gs
// (Apps Script Web App) at BACKEND_URL (assets/config.js). PIN checks
// happen server-side in backend.gs; this file never embeds or checks
// PINs itself. Each host page loads this file, then calls only the
// init*Form() functions for the forms it actually has on the page.

let TEAMS = [];
let PLAYERS = [];
let SPONSOR_CATALOG = [];
let LOCAL_TV_BASE = {};
let EXISTING_SPONSORSHIP_DEALS = []; // {team_id, category, brand} -- no revenue, not other teams' business
let EXISTING_LOCAL_TV_DEALS = []; // {team_id} -- just "has negotiated"
let EXISTING_TRADE_PROPOSALS = []; // full proposal objects, status: pending/accepted/rejected -- public, same as deal data

async function loadPlayers() {
  // no-store: a tab left open (or a cached copy) must never show a roster
  // from before a trade -- one player can only ever be on one club.
  try {
    const res = await fetch('../players.json', { cache: 'no-store' });
    PLAYERS = await res.json();
  } catch (e) { /* offline with nothing cached: forms show an empty roster */ }
}

// The backend is "connected" once assets/config.js holds the real Apps
// Script /exec URL (https://...). Until then (placeholder URL) the forms
// show the friendly not-connected note instead of failing requests.
function backendOk() {
  return typeof BACKEND_URL === 'string' && /^https:\/\//.test(BACKEND_URL);
}

// Signed in through the app (team + PIN once -> session token): forms use
// the token instead of asking for the PIN again. See assets/app.js.
function hasToken() {
  return !!(window.AUL && window.AUL.hasToken && window.AUL.hasToken());
}

async function loadTeams() {
  if (!backendOk()) {
    document.querySelectorAll('.sub-backend-warning').forEach(el => {
      el.hidden = false;
      el.textContent = 'League opens soon -- team submissions switch on as soon as your instructor connects the league server.';
    });
    return;
  }
  try {
    const res = await fetch(BACKEND_URL);
    const data = await res.json();
    if (data.ok) TEAMS = data.teams;
  } catch (e) {
    document.querySelectorAll('.sub-backend-warning').forEach(el => {
      el.hidden = false;
      el.textContent = 'Could not reach the league server right now. Your entries are kept on this device; try again in a minute.';
    });
  }
}

async function loadCatalog() {
  if (!backendOk()) return;
  let data;
  try {
    const res = await fetch(BACKEND_URL + '?catalog=1');
    data = await res.json();
  } catch (e) { return; }
  if (data.ok) {
    SPONSOR_CATALOG = data.sponsor_catalog;
    LOCAL_TV_BASE = data.local_tv_base;
    EXISTING_SPONSORSHIP_DEALS = data.sponsorship_deals;
    EXISTING_LOCAL_TV_DEALS = data.local_tv_deals;
    EXISTING_TRADE_PROPOSALS = data.trade_proposals || [];
  }
  await loadVoidedProposals();
}

function populateTeamSelects() {
  document.querySelectorAll('.sub-team-select').forEach(sel => {
    sel.innerHTML = (sel.id === 'tp-partner' ? '<option value="">No partner -- free agents only</option>' : '') +
      TEAMS.map(t => `<option value="${t.id}">${t.name} (${t.owner})</option>`).join('');
  });
}

async function postSubmission(body) {
  const res = await fetch(BACKEND_URL, {
    method: 'POST',
    // Apps Script Web Apps don't handle a preflighted application/json
    // request from a cross-origin page well; text/plain avoids the
    // CORS preflight and Apps Script still reads e.postData.contents fine.
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(window.aulAuth ? window.aulAuth(body) : body),
  });
  return res.json();
}

// ---------------- Rename Your Team (Dashboard) ----------------
function initRenameForm() {
  const teamSel = document.getElementById('rn-team');
  const pinInput = document.getElementById('rn-pin');
  const nameInput = document.getElementById('rn-name');
  const btn = document.getElementById('rn-submit');
  const msg = document.getElementById('rn-msg');

  btn.addEventListener('click', async () => {
    const teamId = teamSel.value;
    const pin = pinInput.value.trim();
    const newName = nameInput.value.trim();
    if (!hasToken() && (!pin || pin.length !== 4)) { msg.textContent = 'Enter your 4-digit PIN.'; msg.className = 'sub-msg'; return; }
    if (!newName) { msg.textContent = 'Type your new team name.'; msg.className = 'sub-msg'; return; }

    btn.disabled = true;
    msg.textContent = 'Submitting...';
    msg.className = 'sub-msg';
    try {
      const result = await postSubmission({ type: 'rename_team', team_id: teamId, pin, new_name: newName });
      if (result.ok) {
        msg.textContent = `Saved -- your team is now "${result.name}".`;
        msg.className = 'sub-msg ok';
        pinInput.value = '';
        nameInput.value = '';
        await loadTeams();
        populateTeamSelects();
        teamSel.value = teamId;
      } else {
        msg.textContent = result.error || 'Something went wrong.';
        msg.className = 'sub-msg';
      }
    } catch (e) {
      msg.textContent = 'Could not reach the server -- check your connection and try again.';
      msg.className = 'sub-msg';
    }
    btn.disabled = false;
  });
}

// ---------------- Draft Board submission (Dashboard) ----------------
let boardPicks = []; // array of player objects, in ranked order

function renderBoard() {
  const list = document.getElementById('db-board');
  if (boardPicks.length === 0) {
    list.innerHTML = '<li class="sub-empty">Your ranked board is empty -- search below and add players.</li>';
  } else {
    list.innerHTML = boardPicks.map((p, i) => `
      <li>
        <span class="sub-rank">${i + 1}</span>
        <span class="sub-pos sub-pos-${p.position}">${p.position}</span>
        ${aulHead(p.id ?? p.player_id)}<span class="sub-name">${p.name}</span>
        <span class="sub-ovr">OVR ${p.ovr}</span>
        <button type="button" class="sub-up" data-i="${i}" ${i === 0 ? 'disabled' : ''}>&uarr;</button>
        <button type="button" class="sub-down" data-i="${i}" ${i === boardPicks.length - 1 ? 'disabled' : ''}>&darr;</button>
        <button type="button" class="sub-remove" data-i="${i}">remove</button>
      </li>`).join('');
  }
  document.getElementById('db-count').textContent =
    `${boardPicks.length} player${boardPicks.length === 1 ? '' : 's'} ranked (at least 25 recommended)`;

  list.querySelectorAll('.sub-up').forEach(b => b.addEventListener('click', () => {
    const i = parseInt(b.dataset.i, 10);
    [boardPicks[i - 1], boardPicks[i]] = [boardPicks[i], boardPicks[i - 1]];
    renderBoard();
  }));
  list.querySelectorAll('.sub-down').forEach(b => b.addEventListener('click', () => {
    const i = parseInt(b.dataset.i, 10);
    [boardPicks[i + 1], boardPicks[i]] = [boardPicks[i], boardPicks[i + 1]];
    renderBoard();
  }));
  list.querySelectorAll('.sub-remove').forEach(b => b.addEventListener('click', () => {
    boardPicks.splice(parseInt(b.dataset.i, 10), 1);
    renderBoard();
  }));
}

function renderSearchResults() {
  const q = document.getElementById('db-search').value.trim().toLowerCase();
  const posFilter = document.getElementById('db-pos-filter').value;
  const results = document.getElementById('db-results');
  if (!q && posFilter === 'ALL') { results.innerHTML = ''; return; }

  const pickedIds = new Set(boardPicks.map(p => p.id));
  const matches = PLAYERS.filter(p =>
    (posFilter === 'ALL' || p.position === posFilter) &&
    (!q || p.name.toLowerCase().includes(q)) &&
    !pickedIds.has(p.id)
  ).sort((a, b) => b.ovr - a.ovr).slice(0, 30);

  results.innerHTML = matches.map(p => `
    <li>
      <span class="sub-pos sub-pos-${p.position}">${p.position}</span>
      ${aulHead(p.id ?? p.player_id)}<span class="sub-name">${p.name}</span>
      <span class="sub-ovr">OVR ${p.ovr}</span>
      <button type="button" class="sub-add" data-id="${p.id}">add</button>
    </li>`).join('');

  results.querySelectorAll('.sub-add').forEach(b => b.addEventListener('click', () => {
    const player = PLAYERS.find(p => p.id === parseInt(b.dataset.id, 10));
    if (player) boardPicks.push(player);
    renderBoard();
    renderSearchResults();
  }));
}

function initDraftBoardForm() {
  document.getElementById('db-search').addEventListener('input', renderSearchResults);
  document.getElementById('db-pos-filter').addEventListener('change', renderSearchResults);
  renderBoard();

  document.getElementById('db-submit').addEventListener('click', async () => {
    const teamSel = document.getElementById('db-team');
    const pinInput = document.getElementById('db-pin');
    const msg = document.getElementById('db-msg');
    const btn = document.getElementById('db-submit');
    const pin = pinInput.value.trim();

    if (!hasToken() && (!pin || pin.length !== 4)) { msg.textContent = 'Enter your 4-digit PIN.'; msg.className = 'sub-msg'; return; }
    if (boardPicks.length === 0) { msg.textContent = 'Add at least one player to your board first.'; msg.className = 'sub-msg'; return; }

    btn.disabled = true;
    msg.textContent = 'Submitting...';
    msg.className = 'sub-msg';
    try {
      const result = await postSubmission({
        type: 'draft_board', team_id: teamSel.value, pin,
        player_ids: boardPicks.map(p => p.id),
      });
      if (result.ok) {
        msg.textContent = `Saved -- ${result.count} players ranked. You can keep editing and resubmit any time before Draft Day.`;
        msg.className = 'sub-msg ok';
        pinInput.value = '';
      } else {
        msg.textContent = result.error || 'Something went wrong.';
        msg.className = 'sub-msg';
      }
    } catch (e) {
      msg.textContent = 'Could not reach the server -- check your connection and try again.';
      msg.className = 'sub-msg';
    }
    btn.disabled = false;
  });
}

// ---------------- Local TV Deal (TV Rights Marketplace) ----------------
function initTvForm() {
  const teamSel = document.getElementById('tv-team');
  const pinInput = document.getElementById('tv-pin');
  const tierNote = document.getElementById('tv-tier-note');
  const modeSel = document.getElementById('tv-mode');
  const negotiateFields = document.getElementById('tv-negotiate-fields');
  const repSel = document.getElementById('tv-rep');
  const btn = document.getElementById('tv-submit');
  const msg = document.getElementById('tv-msg');

  repSel.innerHTML = TEAMS.map(t => `<option value="${t.id}">${t.name} (${t.owner})</option>`).join('');

  function updateTierNote() {
    const base = LOCAL_TV_BASE[teamSel.value];
    const already = EXISTING_LOCAL_TV_DEALS.some(d => String(d.team_id) === teamSel.value);
    if (!base) { tierNote.textContent = ''; return; }
    tierNote.textContent = already
      ? `This team's Local TV Deal is already negotiated -- it's a one-time deal, resubmitting will be rejected.`
      : `Market tier: ${base.tier} -- ${base.base_clause} clause. Base rate is not posted here -- your network rep tells you the number face to face.`;
  }
  function updateModeFields() {
    negotiateFields.hidden = modeSel.value !== 'negotiate';
  }
  teamSel.addEventListener('change', updateTierNote);
  modeSel.addEventListener('change', updateModeFields);
  updateTierNote();
  updateModeFields();

  btn.addEventListener('click', async () => {
    const pin = pinInput.value.trim();
    if (!hasToken() && (!pin || pin.length !== 4)) { msg.textContent = 'Enter your 4-digit PIN.'; msg.className = 'sub-msg'; return; }
    const body = { type: 'local_tv_deal', team_id: teamSel.value, pin, mode: modeSel.value };
    if (modeSel.value === 'negotiate') {
      const revenue = parseInt(document.getElementById('tv-revenue').value, 10);
      const clause = document.getElementById('tv-clause').value;
      if (!revenue) { msg.textContent = 'Enter the final agreed rate.'; msg.className = 'sub-msg'; return; }
      body.final_revenue = revenue;
      body.final_clause = clause;
      // LOCAL_TV_BASE no longer carries base_revenue client-side (the
      // backend deliberately strips it from ?catalog=1), so there's no
      // way to tell locally whether this lands exactly on base. Always
      // attach rep_team_id in negotiate mode -- backend.gs only actually
      // uses it (and only requires it) when the final rate truly differs
      // from the server-side base, so sending it when unneeded is harmless.
      body.rep_team_id = repSel.value;
    }

    btn.disabled = true;
    msg.textContent = 'Submitting...';
    msg.className = 'sub-msg';
    try {
      const result = await postSubmission(body);
      if (result.ok) {
        msg.textContent = `Saved -- $${result.final_revenue.toLocaleString()}/season, ${result.final_clause} clause` +
          (result.commission ? `. $${result.commission.toLocaleString()} commission credited to the rep.` : '.');
        msg.className = 'sub-msg ok';
        pinInput.value = '';
        await loadCatalog();
        updateTierNote();
      } else {
        msg.textContent = result.error || 'Something went wrong.';
        msg.className = 'sub-msg';
      }
    } catch (e) {
      msg.textContent = 'Could not reach the server -- check your connection and try again.';
      msg.className = 'sub-msg';
    }
    btn.disabled = false;
  });
}

// ---------------- Sponsorship Deal (Sponsorship Marketplace) ----------------
function initSponsorshipForm() {
  const teamSel = document.getElementById('sp-team');
  const pinInput = document.getElementById('sp-pin');
  const ownedNote = document.getElementById('sp-owned-note');
  const categorySel = document.getElementById('sp-category');
  const brandSel = document.getElementById('sp-brand');
  const modeSel = document.getElementById('sp-mode');
  const negotiateFields = document.getElementById('sp-negotiate-fields');
  const repSel = document.getElementById('sp-rep');
  const btn = document.getElementById('sp-submit');
  const msg = document.getElementById('sp-msg');

  repSel.innerHTML = TEAMS.map(t => `<option value="${t.id}">${t.name} (${t.owner})</option>`).join('');

  const categories = [...new Set(SPONSOR_CATALOG.map(b => b.category))];
  categorySel.innerHTML = categories.map(c => `<option value="${c}">${c}</option>`).join('');

  function slotsTaken(brandName) {
    return EXISTING_SPONSORSHIP_DEALS.filter(d => d.brand === brandName).length;
  }
  function updateBrands() {
    const brands = SPONSOR_CATALOG.filter(b => b.category === categorySel.value);
    brandSel.innerHTML = brands.map(b => {
      const taken = slotsTaken(b.name);
      const soldOut = taken >= b.qty;
      return `<option value="${b.name}" ${soldOut ? 'disabled' : ''}>${b.name} (${taken}/${b.qty} slots)${soldOut ? ' SOLD OUT' : ''}</option>`;
    }).join('');
  }
  function updateOwnedNote() {
    const owned = EXISTING_SPONSORSHIP_DEALS.filter(d => String(d.team_id) === teamSel.value);
    ownedNote.textContent = owned.length
      ? `Already signed: ${owned.map(d => `${d.category} (${d.brand})`).join(', ')}`
      : 'No sponsors signed yet.';
  }
  function updateModeFields() {
    negotiateFields.hidden = modeSel.value !== 'negotiate';
  }
  categorySel.addEventListener('change', updateBrands);
  teamSel.addEventListener('change', updateOwnedNote);
  modeSel.addEventListener('change', updateModeFields);
  updateBrands();
  updateOwnedNote();
  updateModeFields();

  btn.addEventListener('click', async () => {
    const pin = pinInput.value.trim();
    if (!hasToken() && (!pin || pin.length !== 4)) { msg.textContent = 'Enter your 4-digit PIN.'; msg.className = 'sub-msg'; return; }
    const body = { type: 'sponsorship_deal', team_id: teamSel.value, pin, brand: brandSel.value, mode: modeSel.value };
    if (modeSel.value === 'negotiate') {
      const revenue = parseInt(document.getElementById('sp-revenue').value, 10);
      const clause = document.getElementById('sp-clause').value;
      if (!revenue) { msg.textContent = 'Enter the final agreed revenue.'; msg.className = 'sub-msg'; return; }
      body.final_revenue = revenue;
      body.final_clause = clause;
      // SPONSOR_CATALOG no longer carries base_revenue client-side (the
      // backend deliberately strips it from ?catalog=1). Always attach
      // rep_team_id in negotiate mode -- backend.gs only actually uses it
      // (and only requires it) when the final revenue truly differs from
      // the server-side base, so sending it when unneeded is harmless.
      body.rep_team_id = repSel.value;
    }

    btn.disabled = true;
    msg.textContent = 'Submitting...';
    msg.className = 'sub-msg';
    try {
      const result = await postSubmission(body);
      if (result.ok) {
        msg.textContent = `Saved -- ${result.brand} (${result.category}): $${result.final_revenue.toLocaleString()}, ${result.final_clause} clause` +
          (result.commission ? `. $${result.commission.toLocaleString()} commission credited to the rep.` : '.') +
          (result.league_update === 'ok' ? ' Team Progress and budgets update in about 3 minutes.' : '');
        msg.className = 'sub-msg ok';
        pinInput.value = '';
        await loadCatalog();
        updateBrands();
        updateOwnedNote();
      } else {
        msg.textContent = result.error || 'Something went wrong.';
        msg.className = 'sub-msg';
      }
    } catch (e) {
      msg.textContent = 'Could not reach the server -- check your connection and try again.';
      msg.className = 'sub-msg';
    }
    btn.disabled = false;
  });
}

// ---------------- Weekly Lineup (Dashboard) ----------------
const SUB_FORMATIONS = {
  '4-4-2': { GK: 1, DF: 4, MF: 4, FW: 2 }, '4-3-3': { GK: 1, DF: 4, MF: 3, FW: 3 },
  '3-5-2': { GK: 1, DF: 3, MF: 5, FW: 2 }, '5-3-2': { GK: 1, DF: 5, MF: 3, FW: 2 },
  '4-5-1': { GK: 1, DF: 4, MF: 5, FW: 1 },
};

function initLineupForm() {
  const teamSel = document.getElementById('lu-team');
  const formationSel = document.getElementById('lu-formation');
  const roster_note = document.getElementById('lu-roster-note');
  const slotsEl = document.getElementById('lu-slots');
  const btn = document.getElementById('lu-submit');
  const msg = document.getElementById('lu-msg');

  function teamRoster() {
    return PLAYERS.filter(p => String(p.team_id) === teamSel.value);
  }
  function playerOptions(position) {
    const opts = teamRoster().filter(p => p.position === position)
      .map(p => `<option value="${p.name}">#${p.id} -- ${p.name} (OVR ${p.ovr})</option>`).join('');
    return opts || '<option value="" disabled selected>No players drafted at this position yet</option>';
  }
  function rebuildSlots() {
    const roster = teamRoster();
    roster_note.textContent = roster.length
      ? `${roster.length} players on this roster.`
      : 'No players drafted yet for this team -- the lineup form needs a completed draft first.';
    const counts = SUB_FORMATIONS[formationSel.value];
    slotsEl.innerHTML = ['GK', 'DF', 'MF', 'FW'].map(pos => {
      const n = counts[pos];
      const selects = Array.from({ length: n }, () =>
        `<select class="sub-lineup-slot" data-pos="${pos}">${playerOptions(pos)}</select>`
      ).join('');
      return `<div class="sub-slot-group"><h4>${pos} (${n})</h4>${selects}</div>`;
    }).join('');
    // start each slot on a different player (best first) instead of the same one
    ['GK', 'DF', 'MF', 'FW'].forEach(pos => {
      const sorted = teamRoster().filter(p => p.position === pos).sort((a, b) => b.ovr - a.ovr);
      slotsEl.querySelectorAll(`.sub-lineup-slot[data-pos="${pos}"]`).forEach((sel, i) => {
        if (sorted[i]) sel.value = sorted[i].name;
      });
    });
  }
  // Visual player cards: tap a card to put him in the XI (he replaces a
  // duplicate pick or the lowest-rated starter at his position); tap a
  // starter to swap in the best player on the bench at that position.
  // The select boxes below stay the real (and accessible) form fields, so
  // the submitted payload is exactly the same as before.
  const cardsHost = document.createElement('div');
  cardsHost.id = 'lu-cards';
  slotsEl.parentNode.insertBefore(cardsHost, slotsEl);
  const ORDER = ['GK', 'DF', 'MF', 'FW'];
  const attr = v => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  function renderCards() {
    const roster = teamRoster().slice().sort((a, b) => ORDER.indexOf(a.position) - ORDER.indexOf(b.position) || b.ovr - a.ovr);
    if (typeof renderPitch === 'function') renderPitch();
    if (!roster.length) { cardsHost.innerHTML = ''; return; }
    const chosen = new Set(Array.from(slotsEl.querySelectorAll('.sub-lineup-slot')).map(x => x.value));
    cardsHost.innerHTML = `<div class="aul-pcards-head"><b>Tap players to pick your XI</b><span aria-live="polite">${chosen.size} of 11 picked &middot; tap a starter to swap him for the best bench player</span></div>` +
      '<div class="aul-pcards" role="group" aria-label="Your squad">' + roster.map(p =>
        `<button type="button" class="aul-pcard" data-name="${attr(p.name)}" data-pos="${p.position}" aria-pressed="${chosen.has(p.name)}">` +
        `<span class="aul-pos aul-pos-${p.position}">${p.position}</span><span class="aul-ovr">${p.ovr}</span>${aulHead(p.id ?? p.player_id)}<span class="aul-nm">${attr(p.name)}</span>` +
        `<span class="aul-sal">$${(p.salary / 1e6).toFixed(2)}M</span></button>`).join('') + '</div>';
  }
  // Formation graphic: a pitch drawn from the chosen formation, attack at
  // the top, keeper at the bottom. Each spot shows the picked starter; tap
  // one to swap him for the best bench player at that position.
  const pitchHost = document.createElement('div');
  pitchHost.id = 'lu-pitch';
  cardsHost.parentNode.insertBefore(pitchHost, cardsHost);
  function renderPitch() {
    const counts = SUB_FORMATIONS[formationSel.value];
    const rows = ['FW', 'MF', 'DF', 'GK'].map(pos => {
      const picks = Array.from(slotsEl.querySelectorAll(`.sub-lineup-slot[data-pos="${pos}"]`)).map(x => x.value);
      const spots = Array.from({ length: counts[pos] }, (_, i) => {
        const name = picks[i] || '';
        const p = PLAYERS.find(q => q.name === name && String(q.team_id) === teamSel.value);
        const last = name ? name.split(' ').slice(-1)[0] : '';
        return p
          ? `<button type="button" class="aul-spot aul-pos-${pos}" data-name="${attr(name)}" data-pos="${pos}" title="${attr(name)} (OVR ${p.ovr}) - tap to swap">` +
            `<span class="aul-spot-dot">${p.ovr}</span><span class="aul-spot-nm">${attr(last)}</span></button>`
          : `<span class="aul-spot aul-spot-empty"><span class="aul-spot-dot">${pos}</span><span class="aul-spot-nm">Empty</span></span>`;
      }).join('');
      return `<div class="aul-pitch-row">${spots}</div>`;
    }).join('');
    pitchHost.innerHTML = `<div class="aul-pitch-head"><b>${formationSel.value}</b><span>${document.getElementById('lu-strategy') ? document.getElementById('lu-strategy').value : ''}</span></div>` +
      `<div class="aul-pitch" role="img" aria-label="${formationSel.value} formation on the pitch">` +
      '<i class="aul-pitch-half"></i><i class="aul-pitch-circle"></i><i class="aul-pitch-box aul-pitch-box-t"></i><i class="aul-pitch-box aul-pitch-box-b"></i>' +
      rows + '</div>';
  }
  pitchHost.addEventListener('click', e => {
    const spot = e.target.closest('button.aul-spot');
    if (!spot) return;
    const card = cardsHost.querySelector(`.aul-pcard[data-name="${CSS.escape(spot.dataset.name)}"]`);
    if (card) card.click();
  });
  const strategySel = document.getElementById('lu-strategy');
  if (strategySel) strategySel.addEventListener('change', renderPitch);
  function setSlot(sel, name) {
    sel.value = name;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }
  cardsHost.addEventListener('click', e => {
    const card = e.target.closest('.aul-pcard');
    if (!card) return;
    const name = card.dataset.name, pos = card.dataset.pos;
    const slots = Array.from(slotsEl.querySelectorAll(`.sub-lineup-slot[data-pos="${pos}"]`));
    if (!slots.length) return;
    const ovrOf = n => (PLAYERS.find(p => p.name === n) || { ovr: 0 }).ovr;
    const taken = slots.map(x => x.value);
    if (taken.includes(name)) {
      const bench = teamRoster().filter(p => p.position === pos && !taken.includes(p.name)).sort((a, b) => b.ovr - a.ovr)[0];
      if (bench) setSlot(slots[taken.indexOf(name)], bench.name);
    } else {
      const dup = slots.find((x, i) => taken.indexOf(x.value) !== i);
      const target = dup || slots.slice().sort((a, b) => ovrOf(a.value) - ovrOf(b.value))[0];
      setSlot(target, name);
    }
    renderCards();
    const again = cardsHost.querySelector(`.aul-pcard[data-name="${CSS.escape(name)}"]`);
    if (again) again.focus();
  });
  slotsEl.addEventListener('change', renderCards);

  teamSel.addEventListener('change', () => { rebuildSlots(); renderCards(); });

  // Ticket reminder: say whether the chosen round is a home match, since a
  // home match also needs a ticket plan on the Tickets page.
  const ticketNote = document.getElementById('lu-ticket-note');
  const roundIn = document.getElementById('lu-round');
  const homeOpp = () => {
    const hr = (typeof HOME_ROUNDS !== 'undefined' && HOME_ROUNDS[teamSel.value]) || {};
    return hr[String(parseInt(roundIn.value, 10))];
  };
  function updateTicketNote() {
    if (!ticketNote) return;
    const r = parseInt(roundIn.value, 10), opp = homeOpp();
    if (!teamSel.value || !r) {
      ticketNote.innerHTML = 'Home match? Also submit a ticket plan on the <a href="../tickets/">Tickets</a> page (Lineup menu). No plan means the visiting team gets your gate.';
      ticketNote.style.color = '';
    } else if (opp) {
      ticketNote.innerHTML = `<b>Round ${r} is a HOME match vs ${opp}.</b> Also submit your ticket plan on the <a href="../tickets/">Tickets</a> page, or the visiting team gets your whole gate.`;
      ticketNote.style.color = 'var(--bad, #b4472f)';
    } else {
      ticketNote.innerHTML = `Round ${r} is an away match: no ticket plan needed.`;
      ticketNote.style.color = '';
    }
  }
  teamSel.addEventListener('change', updateTicketNote);
  roundIn.addEventListener('input', updateTicketNote);
  updateTicketNote();

  // Head Coach meeting: the decision part of the form (formation, strategy,
  // lineup, rationale, submit) stays locked until the team has talked with
  // its Head Coach about the chosen round. The backend checks it again on
  // submit, so this is the visible half of the rule.
  const coachNote = document.getElementById('lu-coach-note');
  const decide = document.getElementById('lu-decide');
  const lockMsg = document.getElementById('lu-lock-msg');
  let coachTimer = null, coachSeq = 0;
  function setLocked(locked, text) {
    if (!decide) return;
    decide.classList.toggle('lu-locked', locked);
    decide.querySelectorAll('select,textarea,input,button').forEach(el => { el.disabled = locked; });
    decide.setAttribute('aria-disabled', locked ? 'true' : 'false');
    lockMsg.hidden = !locked;
    if (locked) lockMsg.innerHTML = text;
  }
  function coachText(r, met) {
    return met
      ? `<b>Step 1 done:</b> you've talked with your Head Coach about Round ${r}. <b>Step 2:</b> choose your formation, strategy and lineup, and write your rationale in your own words.`
      : `<b>Step 1:</b> talk with your <a href="../coach/">Head Coach</a> about Round ${r} first (Lineup &gt; Head Coach). <b>Step 2</b> unlocks after that: formation, strategy, lineup and your rationale.`;
  }
  function updateCoachNote() {
    if (!coachNote || !backendOk()) return;
    const r = parseInt(roundIn.value, 10);
    const pinNow = (document.getElementById('lu-pin') || {}).value || '';
    if (!r || !teamSel.value) {
      setLocked(true, '<b>Locked:</b> pick your team and the round number, then talk with your <a href="../coach/">Head Coach</a> about that round to unlock your formation, strategy, lineup and rationale.');
      return;
    }
    if (!hasToken() && pinNow.trim().length !== 4) {
      // app.js (the sign-in session) may not be ready yet: look again shortly
      if ((updateCoachNote.tries = (updateCoachNote.tries || 0) + 1) < 12) setTimeout(updateCoachNote, 300);
      setLocked(true, '<b>Locked:</b> enter your team PIN (or sign in on My Team) so we can check your Head Coach meeting for Round ' + r + '.');
      return;
    }
    clearTimeout(coachTimer);
    const seq = ++coachSeq;
    coachTimer = setTimeout(async () => {
      try {
        const res = await postSubmission({ type: 'coach_status', team_id: teamSel.value, pin: pinNow.trim(), round: r });
        if (seq !== coachSeq) return;
        if (!res.ok) { setLocked(true, '<b>Locked:</b> ' + (res.error || 'could not check your Head Coach meeting.')); return; }
        coachNote.classList.toggle('done', !!res.met);
        coachNote.innerHTML = coachText(r, res.met);
        if (res.met) setLocked(false);
        else setLocked(true, `<b>Locked until you meet your coach:</b> talk with your <a href="../coach/">Head Coach</a> about Round ${r} (at least one real message), then come back. This form will unlock by itself.`);
      } catch (e) { setLocked(false); /* offline: the backend still checks on submit */ }
    }, 400);
  }
  teamSel.addEventListener('change', updateCoachNote);
  roundIn.addEventListener('input', updateCoachNote);
  const luPin = document.getElementById('lu-pin');
  if (luPin) luPin.addEventListener('input', updateCoachNote);
  // re-check when the student comes back from the Head Coach tab/page
  document.addEventListener('visibilitychange', () => { if (!document.hidden) updateCoachNote(); });
  window.addEventListener('pageshow', updateCoachNote);
  window.addEventListener('load', updateCoachNote);  // app.js (sign-in session) may load after this file
  if (!roundIn.value && typeof NEXT_ROUND !== 'undefined') roundIn.value = NEXT_ROUND;
  updateCoachNote();
  formationSel.addEventListener('change', () => { rebuildSlots(); renderCards(); });
  rebuildSlots();
  renderCards();

  btn.addEventListener('click', async () => {
    const pinInput = document.getElementById('lu-pin');
    const pin = pinInput.value.trim();
    const round = parseInt(document.getElementById('lu-round').value, 10);
    if (!hasToken() && (!pin || pin.length !== 4)) { msg.textContent = 'Enter your 4-digit PIN.'; msg.className = 'sub-msg'; return; }
    if (!round || round < 1 || round > 17) { msg.textContent = 'Enter a valid round number (1-17).'; msg.className = 'sub-msg'; return; }

    const slots = Array.from(document.querySelectorAll('.sub-lineup-slot'));
    const chosen = slots.map(s => ({ pos: s.dataset.pos, name: s.value }));
    if (chosen.some(c => !c.name)) { msg.textContent = 'Fill every starting slot first.'; msg.className = 'sub-msg'; return; }
    const names = chosen.map(c => c.name);
    if (new Set(names).size !== names.length) { msg.textContent = 'The same player is selected in two slots.'; msg.className = 'sub-msg'; return; }

    // Re-check the live roster right before submitting: if a trade moved a
    // selected player to another club since this page loaded, refuse.
    try { await loadPlayers(); } catch (e) { /* keep the loaded roster */ }
    const rosterNow = new Set(teamRoster().map(p => p.name));
    const gone = names.filter(n => !rosterNow.has(n));
    if (gone.length) {
      rebuildSlots();
      renderCards();
      msg.textContent = `Not submitted: ${gone.join(', ')} ${gone.length > 1 ? 'are' : 'is'} no longer on your roster (traded or released). Your lineup slots have been refreshed with your current roster -- pick again and resubmit.`;
      msg.className = 'sub-msg';
      return;
    }

    const byPos = pos => chosen.filter(c => c.pos === pos).map(c => c.name);
    const rationale = document.getElementById('lu-rationale').value.trim();

    const body = {
      type: 'weekly_lineup', team_id: teamSel.value, pin, round,
      formation: formationSel.value, strategy: document.getElementById('lu-strategy').value,
      gk: byPos('GK')[0], df: byPos('DF'), mf: byPos('MF'), fw: byPos('FW'),
      ticket_price: '', rationale,
    };

    btn.disabled = true;
    msg.textContent = 'Submitting...';
    msg.className = 'sub-msg';
    try {
      const result = await postSubmission(body);
      if (result.ok) {
        msg.textContent = `Saved -- Round ${result.round} lineup submitted. You can resubmit any time before the deadline.`;
        if (homeOpp()) msg.innerHTML += ` <b>Next: this is a home match, so submit your <a href="../tickets/">ticket plan</a> too.</b>`;
        msg.className = 'sub-msg ok';
        pinInput.value = '';
      } else if (result.coach_required) {
        msg.innerHTML = `Not submitted: talk with your <a href="../coach/">Head Coach</a> about Round ${round} first, then come back and submit. Your entries are kept.`;
        msg.className = 'sub-msg';
      } else {
        msg.textContent = result.error || 'Something went wrong.';
        msg.className = 'sub-msg';
      }
    } catch (e) {
      msg.textContent = 'Could not reach the server -- check your connection and try again.';
      msg.className = 'sub-msg';
    }
    btn.disabled = false;
  });
}

// ---------------- Trade Center: Propose a Trade ----------------
// A trade only ever completes with BOTH teams' consent -- this form just
// sends the OFFER (status "pending" in the TradeProposals sheet); nothing
// moves until the receiving team accepts it in initTradeRespondForm()
// below. Roster ownership and the salary cap are re-checked for real by
// engine/resolve_trade.py once accepted -- this form can only check what
// the client already knows (roster membership, matching counts), so a
// proposal that looks fine here can still come back voided later (shown
// in the trade log) if something about the rosters changed in between.
let tradeGivePicks = []; // the 1 player from your own roster; .release = goes to the free-agent pool
let tradeWantPicks = []; // the 1 player from the partner's roster or the free-agent pool

// Players already tied up in a pending offer (either side) can't be put
// in a second deal -- if both were accepted, the second would be voided.
function playersInPendingOffers() {
  const ids = new Set();
  EXISTING_TRADE_PROPOSALS.filter(t => t.status === 'pending').forEach(t => {
    (t.players_out || []).forEach(p => ids.add(Number(p.id)));
    (t.players_in || []).filter(p => !p.fa).forEach(p => ids.add(Number(p.id)));
  });
  return ids;
}

function tradeTeamRoster(teamId) {
  const busy = playersInPendingOffers();
  return PLAYERS.filter(p => String(p.team_id) === String(teamId) && !busy.has(Number(p.id)));
}

// A free agent someone has already claimed (offer pending, or accepted and
// waiting for waivers) is taken -- hide him so no second team picks him.
// Claims the league office voided free the player up again.
let VOIDED_PROPOSAL_IDS = new Set();
async function loadVoidedProposals() {
  try {
    const res = await fetch('../data/trades.json', { cache: 'no-store' });
    const t = await res.json();
    VOIDED_PROPOSAL_IDS = new Set((t.voided || []).concat(t.applied || []).map(v => v.proposal_id));
  } catch (e) { /* keep hiding every claimed free agent */ }
}

function claimedFreeAgents() {
  const ids = new Set();
  EXISTING_TRADE_PROPOSALS
    .filter(t => (t.status === 'pending' || t.status === 'accepted') && !VOIDED_PROPOSAL_IDS.has(t.proposal_id))
    .forEach(t => (t.players_in || []).filter(p => p.fa).forEach(p => ids.add(Number(p.id))));
  return ids;
}

function freeAgentPool() {
  const taken = claimedFreeAgents();
  return PLAYERS.filter(p => (p.team_id === null || p.team_id === undefined || p.team_id === '') && !taken.has(Number(p.id)));
}

const isFreeAgent = p => p.team_id === null || p.team_id === undefined || p.team_id === '';

function renderTradeSide(listId, picks, countLabelId) {
  const list = document.getElementById(listId);
  if (picks.length === 0) {
    list.innerHTML = '<li class="sub-empty">None selected yet -- search below and add players.</li>';
  } else {
    list.innerHTML = picks.map((p, i) => `
      <li>
        <span class="sub-pos sub-pos-${p.position}">${p.position}</span>
        ${aulHead(p.id ?? p.player_id)}<span class="sub-name">${p.name}</span>
        <span class="sub-ovr">OVR ${p.ovr} &middot; $${p.salary.toLocaleString()}</span>
        ${listId === 'tp-give-list'
          ? `<select class="sub-dest" data-i="${i}"><option value="partner" ${p.release ? '' : 'selected'}>to partner</option><option value="release" ${p.release ? 'selected' : ''}>release to free agents</option></select>`
          : (isFreeAgent(p) ? '<span class="sub-ovr">free agent</span>' : '')}
        <button type="button" class="sub-remove" data-list="${listId}" data-i="${i}">remove</button>
      </li>`).join('');
  }
  document.getElementById(countLabelId).textContent = `${picks.length}/1 selected`;
}

function renderTradeSearch(resultsId, searchId, posFilterId, rosterFn, picks, listId, countLabelId) {
  const q = document.getElementById(searchId).value.trim().toLowerCase();
  const posFilter = document.getElementById(posFilterId).value;
  const results = document.getElementById(resultsId);
  const roster = rosterFn();
  const pickedIds = new Set(picks.map(p => p.id));
  const matches = roster.filter(p =>
    (posFilter === 'ALL' || p.position === posFilter) &&
    (!q || p.name.toLowerCase().includes(q)) &&
    !pickedIds.has(p.id)
  ).sort((a, b) => b.ovr - a.ovr).slice(0, 30);

  results.innerHTML = roster.length === 0
    ? '<li class="sub-empty">No roster yet -- this team has not been drafted.</li>'
    : matches.map(p => `
      <li>
        <span class="sub-pos sub-pos-${p.position}">${p.position}</span>
        ${aulHead(p.id ?? p.player_id)}<span class="sub-name">${p.name}</span>
        <span class="sub-ovr">OVR ${p.ovr} &middot; $${p.salary.toLocaleString()}</span>
        <button type="button" class="sub-add" data-id="${p.id}" ${picks.length >= 1 ? 'disabled' : ''}>add</button>
      </li>`).join('');

  results.querySelectorAll('.sub-add').forEach(b => b.addEventListener('click', () => {
    if (picks.length >= 1) return;
    const player = roster.find(p => p.id === parseInt(b.dataset.id, 10));
    if (player) picks.push(player);
    renderTradeSide(listId, picks, countLabelId);
    renderTradeSearch(resultsId, searchId, posFilterId, rosterFn, picks, listId, countLabelId);
  }));
}

function initTradeProposeForm() {
  const teamSel = document.getElementById('tp-team');
  const partnerSel = document.getElementById('tp-partner');
  const pinInput = document.getElementById('tp-pin');
  const btn = document.getElementById('tp-submit');
  const msg = document.getElementById('tp-msg');
  const wantSrc = document.getElementById('tp-want-src');

  function refreshGive() {
    if (!partnerSel.value) tradeGivePicks.forEach(p => { p.release = true; });
    renderTradeSide('tp-give-list', tradeGivePicks, 'tp-give-count');
    renderTradeSearch('tp-give-results', 'tp-give-search', 'tp-give-pos', () => tradeTeamRoster(teamSel.value), tradeGivePicks, 'tp-give-list', 'tp-give-count');
  }
  function refreshWant() {
    renderTradeSide('tp-want-list', tradeWantPicks, 'tp-want-count');
    renderTradeSearch('tp-want-results', 'tp-want-search', 'tp-want-pos',
      () => (wantSrc.value === 'fa' || !partnerSel.value) ? freeAgentPool() : tradeTeamRoster(partnerSel.value),
      tradeWantPicks, 'tp-want-list', 'tp-want-count');
  }
  function resetAndRebuild() {
    tradeGivePicks = [];
    tradeWantPicks = [];
    wantSrc.value = partnerSel.value ? 'partner' : 'fa';
    wantSrc.disabled = !partnerSel.value;
    document.getElementById('tp-give-search').value = '';
    document.getElementById('tp-want-search').value = '';
    refreshGive();
    refreshWant();
  }

  teamSel.addEventListener('change', resetAndRebuild);
  partnerSel.addEventListener('change', resetAndRebuild);
  document.getElementById('tp-give-search').addEventListener('input', refreshGive);
  document.getElementById('tp-give-pos').addEventListener('change', refreshGive);
  document.getElementById('tp-want-search').addEventListener('input', refreshWant);
  document.getElementById('tp-want-pos').addEventListener('change', refreshWant);
  wantSrc.addEventListener('change', refreshWant);
  document.getElementById('tp-give-list').addEventListener('change', (e) => {
    const s = e.target.closest('.sub-dest');
    if (!s) return;
    tradeGivePicks[parseInt(s.dataset.i, 10)].release = s.value === 'release';
  });

  // event delegation on the (stable) parent <ul> elements -- survives
  // innerHTML rebuilds in renderTradeSide, unlike binding on the buttons
  // themselves would.
  document.getElementById('tp-give-list').addEventListener('click', (e) => {
    const b = e.target.closest('.sub-remove');
    if (!b) return;
    tradeGivePicks.splice(parseInt(b.dataset.i, 10), 1);
    refreshGive();
  });
  document.getElementById('tp-want-list').addEventListener('click', (e) => {
    const b = e.target.closest('.sub-remove');
    if (!b) return;
    tradeWantPicks.splice(parseInt(b.dataset.i, 10), 1);
    refreshWant();
  });

  resetAndRebuild();

  btn.addEventListener('click', async () => {
    const pin = pinInput.value.trim();
    if (!hasToken() && (!pin || pin.length !== 4)) { msg.textContent = 'Enter your 4-digit PIN.'; msg.className = 'sub-msg'; return; }
    if (teamSel.value === partnerSel.value) { msg.textContent = 'Pick a different team to trade with.'; msg.className = 'sub-msg'; return; }
    if (!partnerSel.value) tradeGivePicks.forEach(p => { p.release = true; });
    if (tradeGivePicks.length === 0 || tradeGivePicks.length !== tradeWantPicks.length) {
      msg.textContent = `You're sending out ${tradeGivePicks.length} player(s) and bringing in ${tradeWantPicks.length} -- pick exactly 1 player each way.`;
      msg.className = 'sub-msg';
      return;
    }
    const toPartner = tradeGivePicks.filter(p => !p.release).length;
    const fromPartner = tradeWantPicks.filter(p => !isFreeAgent(p)).length;
    if (toPartner !== fromPartner) {
      msg.textContent = `${toPartner} of your player(s) go to the partner but you want ${fromPartner} of theirs -- these must match. Release one of your players for each free agent you sign.`;
      msg.className = 'sub-msg';
      return;
    }
    const rationale = document.getElementById('tp-rationale').value.trim();
    if (!rationale) { msg.textContent = 'Add a short rationale for this trade (this is graded).'; msg.className = 'sub-msg'; return; }

    const body = {
      type: 'trade_proposal', team_id: teamSel.value, pin,
      receiver_team_id: fromPartner > 0 ? partnerSel.value : '',
      players_out: tradeGivePicks.map(p => ({ id: p.id, name: p.name, fa: !!p.release })),
      players_in: tradeWantPicks.map(p => ({ id: p.id, name: p.name, fa: isFreeAgent(p) })),
      cash_from_proposer: parseInt(document.getElementById('tp-cash-give').value, 10) || 0,
      cash_from_receiver: parseInt(document.getElementById('tp-cash-want').value, 10) || 0,
      rationale,
    };

    btn.disabled = true;
    msg.textContent = 'Submitting...';
    msg.className = 'sub-msg';
    try {
      const result = await postSubmission(body);
      if (result.ok) {
        msg.textContent = result.status === 'accepted'
          ? 'Free-agent claim submitted -- it waits for waivers and is processed with the others, lowest-ranked team first.'
          : 'Trade proposed -- it now sits pending until the other team accepts or declines it below.';
        msg.textContent += ' To deal with another team, pick the next partner and send another proposal.';
        msg.className = 'sub-msg ok';
        pinInput.value = '';
        document.getElementById('tp-rationale').value = '';
        document.getElementById('tp-cash-give').value = '';
        document.getElementById('tp-cash-want').value = '';
        await loadCatalog();
        resetAndRebuild();
        renderTradeLog();
        renderTradeInbox();
      } else {
        msg.textContent = result.error || 'Something went wrong.';
        msg.className = 'sub-msg';
      }
    } catch (e) {
      msg.textContent = 'Could not reach the server -- check your connection and try again.';
      msg.className = 'sub-msg';
    }
    btn.disabled = false;
  });
}

// ---------------- Trade Center: Respond to a Trade ----------------
function renderTradeInbox() {
  const teamSel = document.getElementById('tr-team');
  const list = document.getElementById('tr-inbox');
  if (!teamSel || !list) return;
  const pending = EXISTING_TRADE_PROPOSALS.filter(p => String(p.receiver_team_id) === teamSel.value && p.status === 'pending');
  if (pending.length === 0) {
    list.innerHTML = '<li class="sub-empty">No pending trade offers for this team.</li>';
    return;
  }
  const teamName = id => (TEAMS.find(t => String(t.id) === String(id)) || {}).name || `Team ${id}`;
  list.innerHTML = pending.map(p => `
    <li class="sub-trade-offer">
      <p><b>${teamName(p.proposer_team_id)}</b> offers: ${p.players_out.filter(pl => !pl.fa).map(pl => pl.name).join(', ')}${p.cash_from_proposer ? ` + $${Number(p.cash_from_proposer).toLocaleString()}` : ''}
      &nbsp;&rarr;&nbsp; for &nbsp;&rarr;&nbsp;
      ${p.players_in.filter(pl => !pl.fa).map(pl => pl.name).join(', ')}${p.cash_from_receiver ? ` + $${Number(p.cash_from_receiver).toLocaleString()}` : ''}</p>
      <p class="sub-trade-rationale">&ldquo;${p.rationale}&rdquo;</p>
      <button type="button" class="sub-btn sub-trade-accept" data-id="${p.proposal_id}">Accept</button>
      <button type="button" class="sub-btn sub-trade-decline" data-id="${p.proposal_id}">Decline</button>
    </li>`).join('');

  list.querySelectorAll('.sub-trade-accept, .sub-trade-decline').forEach(b => b.addEventListener('click', async () => {
    const pinInput = document.getElementById('tr-pin');
    const msg = document.getElementById('tr-msg');
    const pin = pinInput.value.trim();
    if (!hasToken() && (!pin || pin.length !== 4)) { msg.textContent = 'Enter your 4-digit PIN first.'; msg.className = 'sub-msg'; return; }
    const decision = b.classList.contains('sub-trade-accept') ? 'accept' : 'reject';
    list.querySelectorAll('button').forEach(x => x.disabled = true);
    msg.textContent = 'Submitting...';
    msg.className = 'sub-msg';
    try {
      const result = await postSubmission({ type: 'trade_response', team_id: teamSel.value, pin, proposal_id: b.dataset.id, decision });
      if (result.ok) {
        msg.textContent = decision === 'accept'
          ? 'Accepted -- this trade will apply automatically once the next league-office check confirms rosters and cap room (usually within the hour).'
          : 'Declined.';
        msg.className = 'sub-msg ok';
        await loadCatalog();
        renderTradeInbox();
        renderTradeLog();
      } else {
        msg.textContent = result.error || 'Something went wrong.';
        msg.className = 'sub-msg';
        list.querySelectorAll('button').forEach(x => x.disabled = false);
      }
    } catch (e) {
      msg.textContent = 'Could not reach the server -- check your connection and try again.';
      msg.className = 'sub-msg';
      list.querySelectorAll('button').forEach(x => x.disabled = false);
    }
  }));
}

function initTradeRespondForm() {
  const teamSel = document.getElementById('tr-team');
  const list = document.getElementById('tr-inbox');
  const showBtn = document.getElementById('tr-show');
  const msg = document.getElementById('tr-msg');
  const prompt = () => { list.innerHTML = '<li class="sub-empty">Enter your PIN and click Show Trade Offers.</li>'; msg.textContent = ''; };
  teamSel.addEventListener('change', prompt);
  prompt();
  // pull the latest offers from the Sheet on every click, so nothing is stale
  showBtn.addEventListener('click', async () => {
    const pin = document.getElementById('tr-pin').value.trim();
    if (!hasToken() && pin.length !== 4) { msg.textContent = 'Enter your 4-digit PIN first.'; msg.className = 'sub-msg'; return; }
    showBtn.disabled = true;
    msg.textContent = '';
    list.innerHTML = '<li class="sub-empty">Loading the latest trade offers...</li>';
    try {
      await loadCatalog();
      renderTradeInbox();
    } catch (e) {
      list.innerHTML = '<li class="sub-empty">Could not load trade offers -- please try again.</li>';
    }
    showBtn.disabled = false;
  });
}

// ---------------- Trade Center: live pending/responded log ----------------
// Final APPLIED/VOIDED outcomes (after engine/resolve_trade.py's own
// roster + salary-cap re-check) are server-rendered separately, straight
// from data/trades.json, by engine/render_trade_site.py -- this table is
// only the live pending/accepted/declined status straight from the Sheet.
function renderTradeLog() {
  const el = document.getElementById('tp-live-log');
  if (!el) return;
  const teamName = id => id === '' || id === null || id === undefined ? 'Free-agent pool'
    : (TEAMS.find(t => String(t.id) === String(id)) || {}).name || `Team ${id}`;
  const tag = (pl, label) => pl.fa ? `${pl.name} (${label})` : pl.name;
  const rows = EXISTING_TRADE_PROPOSALS.slice().reverse();
  if (rows.length === 0) {
    el.innerHTML = '<tr><td colspan="4" class="sub-empty">No trades proposed yet.</td></tr>';
    return;
  }
  el.innerHTML = rows.map(p => `
    <tr>
      <td>${teamName(p.proposer_team_id)} &rarr; ${teamName(p.receiver_team_id)}</td>
      <td>${p.players_out.map(pl => tag(pl, 'released')).join(', ')} for ${p.players_in.map(pl => tag(pl, 'free agent')).join(', ')}</td>
      <td><span class="sub-status sub-status-${p.status}">${p.status}</span></td>
      <td>${(p.timestamp || '').slice(0, 10)}</td>
    </tr>`).join('');
}
