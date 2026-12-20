// players.js -- skinned, animated footballers for the 3D Match Broadcast page.
// Body: Mixamo "Shannon" (Adobe Mixamo, free for use in projects) with seven faces (Shannon, David, Leonard, Adam, Bryce,
// Remy, Brian) moved onto the same body and skeleton, rebuilt to one clean 65-bone skeleton (player.glb,
// centimetres) with separate shirt / shorts / socks / boots / body / hair meshes, so each team's colours tint the kit
// directly and the shirt number is printed on the back from a number atlas. Moves: Mixamo football set (mx_clips.json):
// walk / jog / sprint / dribble loops blended by speed, plus passes, shots, headers, keeper dives, catches and
// celebrations, timed by live.js so the foot or hands meet the ball on time.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const V3 = THREE.Vector3;
const BASE = new URL('./', import.meta.url).href, VQ = new URL(import.meta.url).search;   // ?v=<site version>
const P = 'mixamorig5';
export const PLAYER_H = 1.8;
// seven faces on the same body: [donor, average face skin colour (sRGB), has hair cards]
export const HEADS = [['Shannon', [160, 128, 111], 1], ['David', [115, 75, 46], 0], ['Leonard', [146, 118, 98], 1], ['Adam', [132, 101, 85], 1],
  ['Bryce', [171, 134, 114], 1], ['Remy', [203, 149, 132], 1], ['Brian', [178, 141, 124], 0]];
const HEAD_POOL = [0, 1, 2, 3, 4, 6];   // Remy (5) is left out: his hair does not convert cleanly
// body skin multiplier so the arms and legs match the face (the body texture carries Shannon's skin)
const SKINMUL = HEADS.map(h => h[1].map((v, i) => Math.pow(v / HEADS[0][1][i], 2.2)));
const HAIRC = [[1, 1, 1], [.75, .7, .68], [1.25, 1.1, .9], [.55, .5, .48]];
const LOOPS = ['Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Dribble_Loop'];
// clips the page asks for by role -> the Mixamo move that plays it
const ALIAS = { m_dive_l: 'gk_dive1', m_dive_r: 'gk_dive2', m_catch_l: 'gk_catch1', m_catch_r: 'gk_catch2', m_save_low: 'gk_scoop', celebrate: 'Jog_Fwd_Loop' };
const ONCE = /^(m_|gk_dive|gk_catch|gk_scoop)/;

// shirt numbers 1..40, one cell each, drawn once
const NCELLS = 40;
const NUMTEX = (() => {
  const c = document.createElement('canvas'); c.width = NCELLS * 96; c.height = 160; const g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let n = 1; n <= NCELLS; n++) { g.font = '700 150px "Big Shoulders Display", "Arial Narrow", Arial, sans-serif'; g.fillStyle = '#fff'; g.fillText(String(n), (n - 1) * 96 + 48, 86, 88); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; return t;
})();
// where the printed number sat on the original shirt texture (4096 px atlas), as a uv box
const NUMBOX = new THREE.Vector4((2264 - 200) / 4096, 1 - 3300 / 4096, (2264 + 200) / 4096, 1 - 2915 / 4096);

let T = null;
const tex = {};
function kitMaterial(part, color, look) {
  const m = new THREE.MeshStandardMaterial({ map: tex.d, normalMap: tex.n, roughnessMap: tex.r, roughness: 1, metalness: 0, color: new THREE.Color(color) });
  if (part === 'Shirt' && look.number) {
    const U = { uNumTex: { value: NUMTEX }, uNumBox: { value: NUMBOX }, uNum: { value: look.number }, uNumCol: { value: new THREE.Color(look.num ?? 0xffffff) } };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uNumTex; uniform vec4 uNumBox; uniform float uNum; uniform vec3 uNumCol;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          { vec2 q = (vMapUv - uNumBox.xy) / (uNumBox.zw - uNumBox.xy);
            if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) {
              float a = texture2D(uNumTex, vec2((uNum - 1. + q.x) / ${NCELLS}., q.y)).a;
              diffuseColor.rgb = mix(diffuseColor.rgb, uNumCol, a);
            } }`);
    };
    m.customProgramCacheKey = () => 'plShirtNum';
  }
  return m;
}
const cache = new Map();
function shared(key, make) { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); }
function kitTint(hex) { const c = new THREE.Color(hex); return c.multiplyScalar(1.22); }   // the base kit texture is light grey, not white

function measure(t) {
  const rig = SkeletonUtils.clone(t.scene), mixer = new THREE.AnimationMixer(rig);
  const fl = rig.getObjectByName(P + 'LeftFoot'), fr = rig.getObjectByName(P + 'RightFoot');
  t.speed = {}; t.phase = {};
  for (const n of LOOPS) {
    const c = t.clips[n], a = mixer.clipAction(c); a.play(); const S = 64, Pp = [];
    for (let i = 0; i <= S; i++) { a.time = c.duration * i / S; mixer.update(0); rig.updateMatrixWorld(true); Pp.push([fl.getWorldPosition(new V3()), fr.getWorldPosition(new V3())]); }
    a.stop(); const vs = []; let maxZ = -1e9, ph = 0;
    for (const k of [0, 1]) {
      let idx = [...Array(S).keys()].sort((i, j) => Pp[i][k].y - Pp[j][k].y).slice(0, S / 4).sort((i, j) => i - j);
      if (idx[idx.length - 1] - idx[0] > S / 2) idx = idx.map(i => i < S / 2 ? i + S : i);
      const tt = idx.map(i => i * c.duration / S), zz = idx.map(i => Pp[i % S][k].z), mt = tt.reduce((a, b) => a + b) / tt.length, mz = zz.reduce((a, b) => a + b) / zz.length;
      let num = 0, den = 0; tt.forEach((x, i) => { num += (x - mt) * (zz[i] - mz); den += (x - mt) ** 2; }); vs.push(-num / (den || 1));
      for (let i = 0; i < S; i++) if (k === 0 && Pp[i][k].z > maxZ) { maxZ = Pp[i][k].z; ph = i / S; }
    }
    t.speed[n] = Math.max(40, (vs[0] + vs[1]) / 2 || 120); t.phase[n] = ph;   // template units: cm per second
  }
  t.speed.celebrate = t.speed.Jog_Fwd_Loop; t.phase.celebrate = t.phase.Jog_Fwd_Loop;
}

export async function loadPlayers(onProgress) {
  if (T) return T;
  const jobs = 7 + HEAD_POOL.length * 2 + HEAD_POOL.filter(i => HEADS[i][2]).length * 2; let done = 0; const tick = r => { onProgress && onProgress(++done / jobs); return r; };
  const TL = new THREE.TextureLoader();
  const ltex = (f, srgb) => TL.loadAsync(BASE + f + VQ).then(t => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return tick(t); });
  const [g, clipsJ, d, n, r, hc, ha] = await Promise.all([
    new GLTFLoader().loadAsync(BASE + 'player.glb' + VQ).then(tick),
    fetch(BASE + 'mx_clips.json' + VQ).then(x => { if (!x.ok) throw new Error('mx_clips.json ' + x.status); return x.json(); }).then(tick),
    ltex('pl_body_d.jpg', true), ltex('pl_body_n.jpg'), ltex('pl_body_r.jpg'), null, null]);
  Object.assign(tex, { d, n, r });
  tex.heads = await Promise.all(HEADS.map((h, i) => !HEAD_POOL.includes(i) ? [] : Promise.all([ltex(`pl_head${i}_d.jpg`, true), ltex(`pl_head${i}_n.jpg`),
    h[2] ? ltex(`pl_hair${i}_c.jpg`, true) : null, h[2] ? ltex(`pl_hair${i}_a.jpg`) : null])));
  const scene = g.scene;
  // relaxed fingers become the rest pose (the clips carry no finger tracks)
  for (const [bn, q] of Object.entries(clipsJ._fingers || {})) { const b = scene.getObjectByName(bn); if (b) b.quaternion.fromArray(q); }
  delete clipsJ._fingers;
  scene.traverse(o => { if (o.isSkinnedMesh) o.geometry.computeVertexNormals(); });
  let H = 0; scene.traverse(o => { if (o.isSkinnedMesh && o.name === 'Body') { o.geometry.computeBoundingBox(); H = o.geometry.boundingBox.max.y - o.geometry.boundingBox.min.y; } });
  const t = { scene, H: H || 178, clips: {} };
  for (const [k, c] of Object.entries(clipsJ)) t.clips[k] = THREE.AnimationClip.parse(c);
  for (const [k, v] of Object.entries(ALIAS)) if (!t.clips[k] && t.clips[v]) t.clips[k] = t.clips[v];
  measure(t);
  T = t; return t;
}

/* ------------------------------------------------------------------ one player */
export class Footballer {
  constructor(look) {
    const t = this.T = T; this.look = look;
    this.root = SkeletonUtils.clone(t.scene);
    const h = look.head ?? 0, ht = tex.heads[h], tone = look.tone ?? 1, hair = HAIRC[look.hairTone ?? 0];
    const skin = SKINMUL[h].map(v => v * tone);
    const drop = []; this.root.traverse(o => { const m = /^H(\d+)_/.exec(o.name); if (m && +m[1] !== h) drop.push(o); }); drop.forEach(o => o.parent.remove(o));
    const kitKey = [look.top, look.bottom, look.sock, look.shoe].join('/');
    this.root.traverse(o => {
      if (!o.isSkinnedMesh) return;
      const part = o.name;
      if (part === 'Shirt') o.material = kitMaterial('Shirt', kitTint(look.top), look);
      else if (part === 'Shorts') o.material = shared('sh' + look.bottom, () => kitMaterial('Shorts', kitTint(look.bottom), look));
      else if (part === 'Socks') o.material = shared('so' + (look.sock ?? look.bottom), () => kitMaterial('Socks', kitTint(look.sock ?? look.bottom), look));
      else if (part === 'Shoes') o.material = shared('bo' + look.shoe, () => kitMaterial('Shoes', new THREE.Color(look.shoe ?? 0xffffff), look));
      else if (part === 'Body') o.material = shared('sk' + h + '/' + tone, () => new THREE.MeshStandardMaterial({ map: tex.d, normalMap: tex.n, roughnessMap: tex.r, roughness: 1, metalness: 0, color: new THREE.Color().fromArray(skin) }));
      else if (/_Face$/.test(part)) o.material = shared('fc' + h + '/' + tone, () => new THREE.MeshStandardMaterial({ map: ht[0], normalMap: ht[1], roughness: .62, metalness: 0, color: new THREE.Color(tone, tone, tone) }));
      else if (/_Hair$/.test(part)) o.material = shared('hr' + h + '/' + (look.hairTone ?? 0), () => new THREE.MeshStandardMaterial({ map: ht[2], alphaMap: ht[3], alphaTest: .4, side: THREE.DoubleSide, roughness: .6, metalness: 0, color: new THREE.Color().fromArray(hair) }));
      o.castShadow = !/_Hair$/.test(part); o.receiveShadow = true; o.frustumCulled = false;
    });
    this.scale = PLAYER_H / t.H * (look.hvar || 1);
    this.group = new THREE.Group(); this.group.add(this.root);
    this.root.scale.setScalar(this.scale);   // the model faces +Z, the same way f.yaw points
    this.mixer = new THREE.AnimationMixer(this.root); this.acts = {}; this.w = {}; this.tw = {};
    this.phi = Math.random(); this.speed = 0; this.over = null; this.overT = 0; this.state = look.state || null; this.celebrateRun = false; this.hasBall = false;
  }
  act(n) {
    let a = this.acts[n]; if (a) return a; const c = this.T.clips[n]; if (!c) return null;
    a = this.acts[n] = this.mixer.clipAction(c.name === n ? c : Object.assign(c.clone(), { name: n })); a.play(); a.setEffectiveWeight(0); this.w[n] = 0; this.tw[n] = 0; return a;
  }
  play(n, dur, fade = .1, startAt = 0) {
    if (!this.act(n)) return; const len = this.T.clips[n].duration, st = Math.min(Math.max(0, startAt), len - .05);
    this.over = n; this.overT = dur ?? (len - st); this.overFade = fade; const a = this.acts[n]; a.reset(); a.play(); a.time = st; a.timeScale = 1;
    a.setLoop(ONCE.test(n) ? THREE.LoopOnce : THREE.LoopRepeat); a.clampWhenFinished = true;
    if (n.startsWith('m_cel')) this.celebrateRun = false;
  }
  update(dt) {
    const t = this.T, m = Math.max(0, this.speed / this.scale);
    const sW = t.speed.Walk_Loop, sJ = t.speed.Jog_Fwd_Loop, sR = t.speed.Sprint_Loop, ss = THREE.MathUtils.smoothstep;
    const wI = 1 - ss(m, .08 * sW, .55 * sW), rest = 1 - wI;
    const j = ss(m, 1.05 * sW, .95 * sJ), r = ss(m, 1.05 * sJ, .92 * sR);
    const wR = rest * r, wJ = rest * (1 - r) * j, wW = rest * (1 - r) * (1 - j);
    const idle = this.state || 'Idle_Loop';
    const tgt = { [idle]: wI, Walk_Loop: wW, Jog_Fwd_Loop: wJ, Sprint_Loop: wR };
    if (this.hasBall && m > .5 * sW) { tgt.Dribble_Loop = wJ + wW + wR * .5; tgt.Jog_Fwd_Loop = tgt.Walk_Loop = 0; tgt.Sprint_Loop = wR * .5; }
    if (this.celebrateRun && m > .3 * sJ) { tgt.celebrate = wJ + wR + wW; tgt.Jog_Fwd_Loop = tgt.Sprint_Loop = tgt.Walk_Loop = 0; }
    let ow = 0; if (this.over) { this.overT -= dt; if (this.overT <= 0) this.over = null; else ow = 1; }
    for (const k in tgt) tgt[k] *= 1 - ow;
    if (this.over) tgt[this.over] = (tgt[this.over] || 0) + ow;
    for (const k in this.tw) if (!(k in tgt)) this.tw[k] = 0;
    for (const k in tgt) if (tgt[k] > 0 || this.acts[k]) { this.act(k); this.tw[k] = tgt[k]; }
    const fk = 1 - Math.exp(-dt / Math.max(.05, this.over ? this.overFade : .14));
    let rate = 0, wsum = 0;
    for (const n of [...LOOPS, 'celebrate']) { const w = this.tw[n] || 0; if (w > 0) { rate += w * THREE.MathUtils.clamp(m / t.speed[n], .55, 1.9) / t.clips[n].duration; wsum += w; } }
    if (wsum > 0) this.phi = (this.phi + dt * rate / wsum) % 1;
    for (const k in this.acts) {
      const a = this.acts[k]; this.w[k] += (this.tw[k] - this.w[k]) * fk; if (this.w[k] < .002 && this.tw[k] === 0) this.w[k] = 0;
      a.setEffectiveWeight(this.w[k]);
      if (k in t.speed) { a.timeScale = 0; a.time = ((this.phi + t.phase[k]) % 1) * t.clips[k].duration; }
    }
    this.mixer.update(dt);
  }
}

export function playerLook(rnd, kit, number, gk) {
  const pick = a => a[Math.floor(rnd() * a.length) % a.length];
  return { head: HEAD_POOL[Math.floor(rnd() * HEAD_POOL.length)], tone: .9 + rnd() * .2, hairTone: Math.floor(rnd() * HAIRC.length), hvar: .95 + rnd() * .08,
    top: kit.top, bottom: kit.bottom, sock: kit.sock, acc: kit.acc, num: kit.num, number,
    shoe: pick([0x9a9a9a, 0xffffff, 0x8fa6d8, 0xff8a8a, 0xffe08a]), state: gk ? 'gk_ready' : null };
}
