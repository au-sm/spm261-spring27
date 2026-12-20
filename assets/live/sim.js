// sim.js -- the Live Match play engine. Identical play logic to the Matchday Replay page
// (engine/render_matchday_replay.py): real line-ups, score, scorers and goal minutes; the play between goals is
// generated deterministically from the match seed, so every viewer stepping the same match to the same time sees the
// same thing (that is what keeps the class broadcast in sync). Pitch model: x 0..105 along the length, y 0..68.
export const W = 105, H = 68, DT = 1/60;
export const ANIM = 120;                 // seconds of play for 90 minutes (about 2 minutes per match)
const MPS = 90 / ANIM;
const GOAL_Y0 = 30.34, GOAL_Y1 = 37.66;
const GOAL_AT = 0.45;

export function createSim(M, ev = () => {}) {
let M_ = M;
let R = Math.random, T, P, ball, st, flip = false;
/* ---------------- helpers ---------------- */
function rng(seed){ let s = (seed*2654435761)>>>0 || 1; return ()=>{ s^=s<<13; s>>>=0; s^=s>>>17; s^=s<<5; s>>>=0; return s/4294967296; }; }
const rr = (a,b)=> a + (b-a)*R();
const pick = arr => arr[Math.floor(R()*arr.length)];
const dist = (a,b)=> Math.hypot(a.x-b.x, a.y-b.y);
const clamp = (v,a,b)=> Math.max(a, Math.min(b, v));
const surname = n => { const p = (n||'').trim().split(/\s+/); return p.length > 1 ? p.slice(1).join(' ') : (p[0] || ''); };
function textOn(hex){ const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)); return (c[0]*.299+c[1]*.587+c[2]*.114) > 150 ? '#111' : '#fff'; }

/* ---------------- match state ---------------- */
function frame(t, x, y){ return t.side === 0 ? {x, y} : {x: W - x, y: H - y}; }   // team-attack frame -> model
function lineXs(n){ return n === 3 ? [23, 45, 66] : [21, 36, 50, 66]; }

function mkTeam(info, side){
  const t = {side, name: info.name, kit: info.kit, num: textOn(info.kit), players: []};
  const groups = [[],[],[],[]];
  info.xi.forEach(q => groups[{GK:0,DF:1,MF:2,FW:3}[q.p] ?? 2].push(q));
  const lines = groups.filter((g,i)=> i>0 && g.length);
  const xs = lineXs(lines.length);
  let num = 1;
  const add = (q, bx, by) => {
    const pos = frame(t, bx, by);
    t.players.push({team: t, id: q.i ?? null, name: q.n || '', short: surname(q.n) || ('#'+num), pos: q.p, num: num++, bx, by,
                    x: pos.x, y: pos.y, vx: 0, vy: 0, tx: pos.x, ty: pos.y, ov: null});
  };
  groups[0].forEach(q => add(q, 4.5, H/2));
  lines.forEach((g, li) => {
    const k = g.length, spread = k === 1 ? 0 : Math.min(56, 14*k + (li === 0 ? 8 : 4));
    g.forEach((q, j) => {
      const by = k === 1 ? H/2 : H/2 - spread/2 + spread*j/(k-1);
      const wing = (k >= 3 && (j === 0 || j === k-1)) ? (li === lines.length-1 ? -4 : 2) : 0;
      add(q, xs[li] + wing, by);
    });
  });
  t.gk = t.players[0];
  t.dir = side === 0 ? 1 : -1;
  return t;
}

function load(){
  R = rng(M.seed);
  T = [mkTeam(M.home, 0), mkTeam(M.away, 1)];
  P = T[0].players.concat(T[1].players);
  ball = {x: W/2, y: H/2, z: 0, owner: null, fl: null, last: T[0]};
  st = {clock: 0, half: 1, phase: 'pre', timer: 0, score: [0,0], gi: 0, script: null, poss: [1.5,1.5],
        shots: [0,0], ont: [0,0], kick: 0, hold: 0, chances: [3 + Math.floor(R()*4), 3 + Math.floor(R()*4)],
        celebrate: null, msgs: [], done: false, t: 0, lastGoal: null};
  flip = false;
  kickoffSetup(0);
  say(0, `Kick-off! ${M.home.name} (${M.home.form}) v ${M.away.name} (${M.away.form}).`, 'hl');
}
function esc(s){ return String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

/* ---------------- commentary ---------------- */
function say(min, text, cls){
  st.msgs.push({min, text, cls});
  ev('say', {min, text, cls});
}
const curMin = () => Math.max(1, Math.min(90, Math.ceil(st.clock)));

/* ---------------- positioning ---------------- */
function kickoffSetup(teamIdx){
  st.kick = teamIdx; st.phase = 'kickoff'; st.timer = 1.4; st.script = null;
  P.forEach(p => {
    p.ov = null;
    let x = p.bx * 0.92, y = p.by;
    if(p.team.side === teamIdx && p.pos === 'FW'){ x = 51.2; }
    const m = frame(p.team, Math.min(x, 51.5), y); p.tx = m.x; p.ty = m.y;
  });
  const kt = T[teamIdx];
  const fws = kt.players.filter(p => p.pos === 'FW');
  const taker = fws[0] || kt.players[kt.players.length-1];
  taker.ov = {x: W/2 - kt.dir*0.6, y: H/2};
  ball.fl = null; ball.owner = null; ball.x = W/2; ball.y = H/2; ball.z = 0; ball.taker = taker;
}

function teamTargets(){
  const att = ball.owner ? ball.owner.team : ball.last;
  const bx = ball.fl ? ball.fl.x1 : ball.x, by = ball.fl ? ball.fl.y1 : ball.y;
  for(const t of T){
    const inPoss = t === att;
    for(const p of t.players){
      if(p.ov){ p.tx = p.ov.x; p.ty = p.ov.y; continue; }
      if(st.phase === 'kickoff' || st.phase === 'reset' || st.phase === 'celebrate') continue;
      if(p === t.gk){
        const gx = t.side === 0 ? 3 : W - 3;
        const near = Math.abs(bx - (t.side===0?0:W)) < 30;
        p.tx = gx + t.dir * (near ? 1.5 : 3.5);
        p.ty = H/2 + (by - H/2) * (near ? 0.35 : 0.15);
        continue;
      }
      const shift = (bx - W/2) * 0.55 + t.dir * (inPoss ? 7 : -5);
      const base = frame(t, p.bx, p.by);
      p.tx = clamp(base.x + shift, 3, W - 3);
      p.ty = clamp(base.y + (by - H/2) * (inPoss ? 0.25 : 0.4) + Math.sin((st.clock*0.32) + p.num * 1.7) * 1.4, 2, H - 2);
    }
  }
  // the nearest defender presses the ball carrier
  if(ball.owner && st.phase === 'play'){
    const opp = T[1 - ball.owner.team.side];
    let best = null, bd = 1e9;
    for(const p of opp.players){ if(p === opp.gk || p.ov) continue; const d = dist(p, ball.owner); if(d < bd){ bd = d; best = p; } }
    if(best){ best.tx = ball.owner.x - opp.dir*-1.6; best.ty = ball.owner.y + 0.8; best.tx = ball.owner.x + opp.dir * -1.4; }
  }
  if(ball.fl && ball.fl.to && !ball.fl.to.ov){ ball.fl.to.tx = ball.fl.x1; ball.fl.to.ty = ball.fl.y1; }
}

function movePlayers(dt){
  const fast = st.phase === 'reset' || st.phase === 'kickoff';
  for(const p of P){
    const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy);
    const vmax = (p.ov && p.ov.sprint) ? 9.6 : fast ? 9 : 7;  // m/s: top sprint, jog back, normal play
    let ax = 0, ay = 0;
    if(d > 0.25){ const s = Math.min(vmax, (d - 0.2) * 1.8); ax = dx/d*s; ay = dy/d*s; }
    p.vx += (ax - p.vx) * Math.min(1, dt*3.2); p.vy += (ay - p.vy) * Math.min(1, dt*3.2);  // human acceleration, no instant turns
  }
  for(let i=0;i<P.length;i++) for(let j=i+1;j<P.length;j++){
    const a = P[i], b = P[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if(d > 0 && d < 1.6){ const f = (1.6 - d) * 2.5; a.vx -= dx/d*f; a.vy -= dy/d*f; b.vx += dx/d*f; b.vy += dy/d*f; }
  }
  for(const p of P){ p.x = clamp(p.x + p.vx*dt, -1, W + 1); p.y = clamp(p.y + p.vy*dt, -1, H + 1); }
}

/* ---------------- ball ---------------- */
function kickTo(x1, y1, dur, opts){
  opts = opts || {};
  const from = ball.owner || ball.taker && st.phase === 'kickoff' && ball.taker || null;
  if(from){ ball.last = from.team; ev('kick', {p: from, to: opts.to || null, x1, y1, peak: opts.peak || 0}); }
  ball.owner = null;
  ball.fl = {x0: ball.x, y0: ball.y, x1, y1, t: 0, dur, peak: opts.peak || 0, cx: opts.cx, cy: opts.cy,
             to: opts.to || null, end: opts.end || null, team: from ? from.team : ball.last};
}
function passTo(p, dur, opts){
  opts = opts || {};
  // lead the receiver: aim where they will be when the ball arrives
  const tx = p.ov ? p.ov.x : p.tx, ty = p.ov ? p.ov.y : p.ty;
  const d = Math.hypot(tx - p.x, ty - p.y), run = Math.min(d, 9 * dur);
  const ax = d > 0 ? p.x + (tx - p.x) / d * run : p.x, ay = d > 0 ? p.y + (ty - p.y) / d * run : p.y;
  kickTo(ax, ay, dur, {...opts, to: p, end: opts.end || (() => receive(p))});
}
function receive(p){ ball.owner = p; ball.last = p.team; st.hold = rr(0.35, 0.9); }
function updateBall(dt){
  if(ball.fl){
    const f = ball.fl; f.t += dt; const u = Math.min(1, f.t / f.dur);
    if(f.cx !== undefined){ const a = (1-u)*(1-u), b = 2*(1-u)*u, c = u*u; ball.x = a*f.x0 + b*f.cx + c*f.x1; ball.y = a*f.y0 + b*f.cy + c*f.y1; }
    else { ball.x = f.x0 + (f.x1 - f.x0)*u; ball.y = f.y0 + (f.y1 - f.y0)*u; }
    ball.z = 4 * f.peak * u * (1 - u);
    if(u >= 1){ ball.fl = null; ball.z = 0; if(f.end) f.end(); }
  } else if(ball.owner){
    const o = ball.owner, sp = Math.hypot(o.vx, o.vy);
    const ux = sp > 0.3 ? o.vx/sp : o.team.dir, uy = sp > 0.3 ? o.vy/sp : 0;
    ball.x = o.x + ux*0.75; ball.y = o.y + uy*0.75; ball.z = 0;
  }
  const t = ball.owner ? ball.owner.team : (ball.fl ? ball.fl.team : ball.last);
  if(t && (st.phase === 'play' || st.phase === 'script')) st.poss[t.side] += dt;
}

/* ---------------- open play ---------------- */
function goalX(t){ return t.side === 0 ? W : 0; }
function openPlay(dt){
  const o = ball.owner;
  if(!o || ball.fl) return;
  // dribble forward a little
  if(!o.ov){ o.tx = clamp(o.x + o.team.dir * 6, 2, W - 2); o.ty = o.y + (H/2 - o.y) * 0.1; }
  st.hold -= dt;
  if(st.hold > 0) return;
  const t = o.team, opp = T[1 - t.side];
  const dg = Math.abs(goalX(t) - o.x);
  const next = M.goals[st.gi];
  const goalSoon = next && (next.minute - st.clock) / MPS < 4.5;
  if(o === t.gk){ return passTo(pick(t.players.filter(p => p.pos === 'DF' || p.pos === 'MF')), 1.0, {peak: 3}); }
  if(dg < 28 && st.chances[t.side] > 0 && !goalSoon && R() < 0.22){ return chance(o); }
  // choose a pass: forward progress, open space, not too far
  let best = null, bs = -1e9;
  for(const p of t.players){
    if(p === o || p === t.gk) continue;
    const d = dist(p, o); if(d < 5 || d > 38) continue;
    let near = 1e9; for(const q of opp.players) near = Math.min(near, dist(q, p));
    const sc = (p.x - o.x) * t.dir * 0.55 + Math.min(near, 8) * 0.9 - d * 0.12 + R() * 6;
    if(sc > bs){ bs = sc; best = p; }
  }
  if(!best){ st.hold = 0.3; return; }
  const d = dist(best, o), dur = clamp(d / 26, 0.35, 1.3), lofted = d > 26 && R() < 0.6;
  if(!goalSoon && R() < 0.10 + d / 300){
    // intercepted
    let cut = null, cd = 1e9; const mx = (o.x + best.x)/2, my = (o.y + best.y)/2;
    for(const q of opp.players){ if(q === opp.gk) continue; const dd = Math.hypot(q.x - mx, q.y - my); if(dd < cd){ cd = dd; cut = q; } }
    if(cut){ return passTo(cut, dur * 0.7, {peak: lofted ? 2 : 0}); }
  }
  passTo(best, dur, {peak: lofted ? 3 : 0});
}

function chance(o){
  const t = o.team, opp = T[1 - t.side], gk = opp.gk;
  st.chances[t.side]--; st.shots[t.side]++;
  const onTarget = R() < 0.55, min = curMin();
  const ty = onTarget ? rr(GOAL_Y0 + 0.6, GOAL_Y1 - 0.6) : (R() < 0.5 ? rr(GOAL_Y0 - 5, GOAL_Y0 - 0.8) : rr(GOAL_Y1 + 0.8, GOAL_Y1 + 5));
  const gx = goalX(t);
  if(onTarget){
    st.ont[t.side]++;
    gk.ov = {x: gx - t.dir * 1.2, y: ty, sprint: true};
    ev('shot', {p: o, gk, onTarget: true, y: ty});
    kickTo(gx - t.dir * 1.0, ty, 0.42, {peak: R() < 0.4 ? 1.6 : 0.4, end: () => {
      gk.ov = null; ball.owner = gk; ball.last = opp; st.hold = 0.9;
      say(min, `${o.short} (${t.name}) tries a shot${Math.abs(gx - o.x) > 20 ? ' from distance' : ''} — saved by ${gk.short}.`);
    }});
  } else {
    ev('shot', {p: o, gk, onTarget: false, y: ty});
    kickTo(gx + t.dir * 2.5, ty, 0.45, {peak: R() < 0.5 ? 2.2 : 0.6, end: () => {
      say(min, `${o.short} (${t.name}) ${R() < .5 ? 'drags it wide' : 'fires over the bar'}.`, 'hl');
      // goal kick
      st.phase = 'dead'; st.timer = 0.9;
      st.after = () => { ball.x = goalX(t) - t.dir * 5.5; ball.y = rr(28, 40); ball.owner = gk; gk.x = ball.x - opp.dir*0.8; gk.y = ball.y; ball.last = opp; st.hold = 0.4; st.phase = 'play'; };
    }});
  }
  
}

/* ---------------- scripted goals ---------------- */
function A(t, x, y){ return frame(t, x, y); }            // attacking-frame position for team t
function role(t, pos, not){ const c = t.players.filter(p => p.pos === pos && !(not||[]).includes(p)); return c.length ? pick(c) : null; }
function findScorer(t, g){
  return t.players.find(p => p.name === g.scorer) || t.players.find(p => p.pos === g.pos && p !== t.gk) || t.players[t.players.length-1];
}
const LEAD = {"Strike": 3.0, "Header": 3.4, "Corner Kick": 5.4, "Penalty Kick": 4.9, "Free Kick": 5.0};  // measured build-up length (anim s)
function leadMin(g){ return (LEAD[g.type] || 4.4) * MPS; }

function startScript(g){
  const t = g.side === 'home' ? T[0] : T[1], opp = T[1 - t.side];
  const s = findScorer(t, g);
  const helpers = t.players.filter(p => p !== s && p !== t.gk);
  const mf = role(t, 'MF', [s]) || pick(helpers), fw = role(t, 'FW', [s, mf]) || pick(helpers.filter(p => p !== mf));
  const steps = [];
  const go = (fn) => steps.push(fn);
  const wait = (sec) => go(done => { st.wait = sec; st.waitDone = done; });
  const win = () => go(done => {
    if((ball.owner && ball.owner.team === t) || (ball.fl && ball.fl.to && ball.fl.to.team === t)) return done();
    let best = null, bd = 1e9; for(const p of t.players){ if(p === t.gk) continue; const d = dist(p, ball); if(d < bd){ bd = d; best = p; } }
    if(ball.fl) ball.fl = null;
    passTo(best, clamp(bd/24, 0.3, 0.9), {end: () => { receive(best); done(); }});
  });
  const pass = (p, dur, peak) => go(done => passTo(p, dur, {peak: peak || 0, end: () => { receive(p); st.hold = 9; done(); }}));
  const place = (p, x, y, sprint) => { const q = A(t, x, y); p.ov = {x: q.x, y: q.y, sprint: sprint !== false}; };
  const placeOpp = (p, x, y) => { const q = A(t, x, y); p.ov = {x: q.x, y: q.y, sprint: true}; };
  const corner = R() < 0.5 ? 0 : 1, sideY = (y) => corner ? H - y : y;
  const goalAim = () => { const left = R() < 0.5; return {y: left ? GOAL_Y0 + 0.7 : GOAL_Y1 - 0.7, gkY: left ? GOAL_Y1 - 1.5 : GOAL_Y0 + 1.5}; };
  const finish = (dur, peak, label) => go(done => {
    const aim = goalAim(), gpos = A(t, W + 1.3, aim.y), gkp = A(t, W - 1.4, aim.gkY);
    opp.gk.ov = {x: gkp.x, y: gkp.y, sprint: true};
    ev('shot', {p: s, gk: opp.gk, onTarget: true, goal: true, y: gpos.y});
    st.shots[t.side]++; st.ont[t.side]++;
    kickTo(gpos.x, gpos.y, dur, {peak: peak, end: () => { scoreGoal(t, s, g, label); done(); }});
  });

  if(g.type === 'Penalty Kick'){
    win(); pass(fw === s ? mf : fw, 0.7);
    go(done => { place(s, 86, sideY(26)); done(); });
    pass(s, 0.6);
    go(done => { place(s, 95, sideY(30)); const d = role(opp, 'DF') || opp.players[1]; const q = A(t, 95.8, sideY(31)); d.ov = {x: q.x, y: q.y, sprint: true}; st.wait = 0.8; st.waitDone = done; });
    go(done => { say(curMin(), `PENALTY to ${t.name}! ${s.short} is brought down in the box.`, 'hl'); st.phase = 'dead-script';
      // everyone out of the box, taker at the spot
      P.forEach(p => { if(p === s || p === opp.gk) return; const ang = (p.num + p.team.side*11) / 22 * Math.PI - Math.PI/2; place(p, 84 - Math.abs(Math.sin(ang))*6, H/2 + Math.cos(ang)*14 * (p.team === t ? 1 : -1)); });
      place(s, 92.2, H/2); placeOpp(opp.gk, W - 0.6, H/2);
      ball.owner = null; const q = A(t, W - 11, H/2); ball.fl = {x0: ball.x, y0: ball.y, x1: q.x, y1: q.y, t: 0, dur: 1.2, peak: 0, end: null, team: t};
      st.wait = 1.8; st.waitDone = done; });
    go(done => { place(s, W - 11.6, H/2); st.wait = 0.55; st.waitDone = () => { st.phase = 'script'; done(); }; });
    finish(0.28, 0.5, 'penalty');
  } else if(g.type === 'Free Kick'){
    const fy = rr(26, 42);
    win(); pass(mf === s ? fw : mf, 0.75);
    go(done => { const r = fw === s ? mf : fw; place(r, 79, fy); passTo(r, 0.7, {end: () => { receive(r); st.hold = 9; st.wait = 0.5; st.waitDone = done; }}); });
    go(done => { say(curMin(), `Foul — free kick to ${t.name} in a dangerous position.`, 'hl'); st.phase = 'dead-script';
      const bx = 80, by = fy, gxv = W - bx, gyv = H/2 - by, gl = Math.hypot(gxv, gyv), wx = bx + gxv/gl*9.15, wy = by + gyv/gl*9.15;
      const wall = opp.players.filter(p => p !== opp.gk).slice(0, 4);
      wall.forEach((p, k) => placeOpp(p, wx, wy + (k - 1.5) * 0.9 * (gxv/gl)));
      opp.players.filter(p => p !== opp.gk && !wall.includes(p)).forEach((p, k) => placeOpp(p, rr(90, 100), rr(22, 46)));
      t.players.filter(p => p !== t.gk && p !== s).forEach((p, k) => place(p, k < 4 ? rr(91, 99) : rr(62, 76), k < 4 ? rr(24, 44) : rr(14, 54)));
      place(s, bx - 2.2, by - 1.0); placeOpp(opp.gk, W - 1.2, H/2);
      ball.owner = null; const q = A(t, bx, by); ball.fl = {x0: ball.x, y0: ball.y, x1: q.x, y1: q.y, t: 0, dur: 0.8, peak: 0, end: null, team: t};
      st.wait = 1.8; st.waitDone = done; });
    go(done => { place(s, 79.4, fy - 0.4); st.wait = 0.5; st.waitDone = () => { st.phase = 'script'; done(); }; });
    go(done => {
      const aim = goalAim(), gpos = A(t, W + 1.2, aim.y), gkp = A(t, W - 1.3, aim.gkY), mid = A(t, (80 + W)/2, (fy + aim.y)/2 + (aim.y < H/2 ? 6 : -6));
      opp.gk.ov = {x: gkp.x, y: gkp.y, sprint: true}; st.shots[t.side]++; st.ont[t.side]++;
      kickTo(gpos.x, gpos.y, 0.62, {peak: 2.4, cx: mid.x, cy: mid.y, end: () => { scoreGoal(t, s, g, 'freekick'); done(); }});
    });
  } else if(g.type === 'Corner Kick'){
    const taker = (mf && mf !== s) ? mf : (fw !== s ? fw : helpers[0]);
    const box = fw !== s ? fw : (helpers.find(p => p !== taker && p !== s) || helpers[0]);
    win(); pass(taker === s ? box : taker, 0.75);
    go(done => { place(box, 90, sideY(20)); const q = ball.owner || box; passTo(box, 0.8, {end: () => { receive(box); st.hold = 9; done(); }}); });
    go(done => { st.shots[t.side]++; const blk = role(opp, 'DF') || opp.players[1]; const bq = A(t, 95, sideY(19)); blk.ov = {x: bq.x, y: bq.y, sprint: true};
      const out = A(t, W + 1.5, sideY(14)); kickTo(out.x, out.y, 0.55, {peak: 0.6, end: () => { blk.ov = null; done(); }}); });
    go(done => { say(curMin(), `${box.short}'s effort is blocked behind — corner to ${t.name}.`, 'hl'); st.phase = 'dead-script';
      const flag = A(t, W - 0.3, corner ? H - 0.3 : 0.3);
      place(taker, W - 1.2, corner ? H - 1.0 : 1.0);
      t.players.filter(p => p !== t.gk && p !== taker).forEach((p, k) => place(p, p === s ? 92 : (k < 5 ? rr(93, 100) : rr(66, 80)), p === s ? H/2 + rr(-6, 6) : (k < 5 ? rr(26, 42) : rr(16, 52))));
      opp.players.filter(p => p !== opp.gk).forEach((p, k) => placeOpp(p, k < 7 ? rr(94, 101) : rr(80, 88), k < 7 ? rr(27, 41) : rr(20, 48)));
      placeOpp(opp.gk, W - 1.0, H/2 + (corner ? 2 : -2));
      ball.owner = null; ball.fl = {x0: ball.x, y0: ball.y, x1: flag.x, y1: flag.y, t: 0, dur: 1.0, peak: 0, end: null, team: t};
      st.wait = 2.0; st.waitDone = done; });
    go(done => { place(s, 97.5, H/2 + rr(-4, 4)); st.phase = 'script'; const q = A(t, 97.5, s.ov ? (t.side === 0 ? s.ov.y : H - s.ov.y) : H/2);
      kickTo(s.ov.x, s.ov.y, 0.85, {peak: 3.4, to: s, end: () => { done(); }}); });
    finish(0.24, 0.8, 'corner');
  } else if(g.type === 'Header'){
    const wide = (fw && fw !== s) ? fw : (mf !== s ? mf : helpers[0]);
    win(); pass(mf === s || mf === wide ? helpers.find(p => p !== s && p !== wide) : mf, 0.75);
    go(done => { place(wide, 88, sideY(7)); place(s, 86, H/2 + rr(-6, 6)); passTo(wide, 0.95, {peak: 1.5, end: () => { receive(wide); st.hold = 9; st.wait = 0.45; st.waitDone = done; }}); });
    go(done => { place(s, 98, H/2 + rr(-4, 4)); const q = s.ov;
      kickTo(q.x, q.y, 0.8, {peak: 3.0, to: s, end: () => { done(); }}); });
    finish(0.26, 0.9, 'header');
  } else {   // Strike
    const a = mf === s ? helpers[0] : mf, b = (fw && fw !== s && fw !== a) ? fw : helpers.find(p => p !== s && p !== a);
    win(); pass(a, 0.7);
    go(done => { place(b, 80, H/2 + rr(-14, 14)); passTo(b, 0.8, {end: () => { receive(b); st.hold = 9; done(); }}); });
    go(done => { place(s, 93, H/2 + rr(-7, 7)); st.wait = 0.25; st.waitDone = done; });
    go(done => { passTo(s, 0.6, {end: () => { receive(s); st.hold = 9; st.wait = 0.2; st.waitDone = done; }}); });
    finish(0.3, R() < 0.3 ? 1.2 : 0.3, 'strike');
  }
  st.script = {g, steps, k: 0, t, s, el: 0, eta: LEAD[g.type] || 4.4};
  st.phase = 'script';
  nextStep();
}
function nextStep(){
  const sc = st.script; if(!sc) return;
  if(sc.k >= sc.steps.length){ st.script = null; return; }
  const f = sc.steps[sc.k++];
  f(() => nextStep());
}

function scoreGoal(t, s, g, kind){
  st.score[t.side]++; st.gi++;
  const how = {penalty: 'sends the keeper the wrong way from the spot', freekick: 'curls the free kick over the wall and in',
               corner: 'meets the corner and finishes', header: 'rises to head it home', strike: 'finishes clinically'}[kind] || 'scores';
  say(g.minute, `GOAL! ${s.name || s.short} (${t.name}) ${how}. ${M.home.name} ${st.score[0]}–${st.score[1]} ${M.away.name}.`, 'goal');
  st.lastGoal = {minute: g.minute, side: t.side, scorer: s, type: g.type};
  ev('goal', {minute: g.minute, side: t.side, scorer: s, team: t, type: g.type, score: st.score.slice()});
  (st.gclk = st.gclk || []).push([g.minute, +(st.clock + GOAL_AT).toFixed(2), g.type, st.script ? +st.script.el.toFixed(2) : -1]);
  st.clock = Math.max(st.clock, g.minute - GOAL_AT);
  st.phase = 'celebrate'; st.timer = 2.6; st.script = null; ball.owner = null; ball.fl = null;
  const flagq = A(t, W - 2, s.y < H/2 ? 3 : H - 3);
  P.forEach(p => { p.ov = null; });
  s.ov = {x: flagq.x, y: flagq.y, sprint: true};
  t.players.forEach(p => { if(p !== s && p !== t.gk && R() < 0.7) p.ov = {x: flagq.x + rr(-4, 4) - t.dir*rr(1, 6), y: flagq.y + rr(-4, 4), sprint: true}; });
  st.concede = 1 - t.side;
  
}

/* ---------------- main step ---------------- */
function step(dt){
  if(st.done) return;
  if(st.phase === 'pre'){ st.phase = 'kickoff'; }
  const clockRuns = st.phase === 'play' || st.phase === 'script' || st.phase === 'dead' || st.phase === 'dead-script';
  if(clockRuns){
    // the clock may never pass the next goal's real minute, and during a goal's
    // build-up it runs at whatever rate lands the goal exactly on that minute
    const halfEnd = st.half === 1 ? 45 : 90, ng = M.goals[st.gi];
    const cap = (ng && (st.half === 2 || ng.minute <= 45)) ? Math.min(halfEnd, ng.minute - GOAL_AT) : halfEnd;
    let rate = MPS;
    if(st.script){ st.script.el += dt; const left = Math.max(0.35, st.script.eta - st.script.el);
      rate = clamp((st.script.g.minute - GOAL_AT - st.clock) / left, 0.08 * MPS, 3 * MPS); }
    st.clock = Math.max(st.clock, Math.min(st.clock + dt * rate, cap));
  }

  if(st.wait !== undefined && st.wait !== null){ st.wait -= dt; if(st.wait <= 0){ const d = st.waitDone; st.wait = null; st.waitDone = null; if(d) d(); } }

  if(st.phase === 'kickoff'){
    st.timer -= dt;
    if(st.timer <= 0){
      const kt = T[st.kick], taker = ball.taker; taker.ov = null;
      ball.owner = taker; ball.last = kt; st.phase = 'play';
      const back = kt.players.filter(p => p.pos === 'MF'); passTo(pick(back.length ? back : kt.players.slice(1)), 0.7);
    }
  } else if(st.phase === 'celebrate'){
    st.timer -= dt;
    if(st.timer <= 0){ ev('kickoff_after_goal'); st.phase = 'reset'; st.timer = 1.3; P.forEach(p => p.ov = null); kickoffSetup(st.concede); st.phase = 'kickoff'; st.timer = 1.6; }
  } else if(st.phase === 'dead'){
    st.timer -= dt; if(st.timer <= 0 && st.after){ const a = st.after; st.after = null; a(); }
  } else if(st.phase === 'halftime'){
    st.timer -= dt;
    if(st.timer <= 0){ ev('second_half'); st.half = 2; st.clock = 45; flip = true; kickoffSetup(1); say(46, 'The second half is under way.', 'hl'); }
  } else if(st.phase === 'play'){
    const g = M.goals[st.gi];
    if(g && (st.half === 2 || g.minute <= 45) && st.clock >= g.minute - leadMin(g)) startScript(g);
    else if(st.half === 1 && st.clock >= 45 && !(g && g.minute <= 45)) halfTime();
    else if(st.half === 2 && st.clock >= 90 && !g) fullTime();
    else openPlay(dt);
  }
  teamTargets();
  movePlayers(dt);
  updateBall(dt);
}
function halfTime(){
  st.phase = 'halftime'; st.timer = 2.2; ball.fl = null; ball.owner = null;
  say(45, `Half-time: ${M.home.name} ${st.score[0]}–${st.score[1]} ${M.away.name}.`, 'hl');
  ev('half', {score: st.score.slice()});
  P.forEach(p => { p.ov = null; const m = frame(p.team, 20, H/2 + (p.num - 6)*2); p.tx = m.x; p.ty = m.y; });
}
function fullTime(){
  st.done = true; st.phase = 'fulltime';
  say(90, `Full-time: ${M.home.name} ${st.score[0]}–${st.score[1]} ${M.away.name}.`, 'goal');
  ev('full', {score: st.score.slice()});
}


load();
let acc = 0;
return {
  M, get st(){ return st; }, get P(){ return P; }, get T(){ return T; }, get ball(){ return ball; }, get flip(){ return flip; },
  step(dt){ step(dt); st.t += dt; },
  /** advance to simulated time t (seconds since kick-off) */
  advanceTo(t, maxSteps = 1e9){ let n = 0; while(!st.done && st.t + DT <= t && n < maxSteps){ step(DT); st.t += DT; n++; } return n; },
};
}
