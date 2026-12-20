// players.js -- skinned, animated footballers for the Live Match page.
// Ported from the Owner Mode engine (owner-mode/src/characters.js, same author): Quaternius CC0 base body + hair,
// the UAL CC0 locomotion clips (trimmed to anims.glb), the procedural kit shader (shirt, shorts, socks, boots,
// collar/cuff trim, shirt numbers front and back), speed-matched walk/jog/sprint blending, and clips synthesized from
// the base set (kick, celebrate, goalkeeper ready). Units are metres.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const V3 = THREE.Vector3, Q = THREE.Quaternion;
const BASE = new URL('./', import.meta.url).href, VQ = new URL(import.meta.url).search;   // ?v=<site version>
export const PLAYER_H = 1.82;
const SKIN = [[1.18, 1.2, 1.25], [1, 1, 1], [.75, .70, .64], [.45, .37, .31], [.22, .16, .13]];
const HAIRC = [0x17110d, 0x2e1d12, 0x5a3820, 0x7a3a1e, 0xb08a58];
const HAIR_STYLES = [['Hair_SimpleParted'], ['Hair_Buzzed'], ['Hair_Buzzed', 'Hair_Beard'], ['Hair_SimpleParted', 'Hair_Beard'], ['Hair_Buzzed']];

const REGION_GLSL = /* glsl */`
uniform vec4 uL1; // shoulderX, wristX, neckY, waistY
uniform vec4 uL2; // kneeY, ankleY, armGuardY, H
uniform vec4 uF1; // sleeveX, legEndY, sockTopY, accent
uniform vec4 uF2; // -, -, glove, number(0 none)
struct OmR { float top, bottom, shoe, sock, acc, glove, arm, torso, sole; };
float omS(float e, float x){ return smoothstep(e - .003, e + .003, x); }
OmR omRegions(vec3 p){
  OmR r; float ax = abs(p.x);
  r.arm = omS(uL1.x, ax) * omS(uL2.z, p.y);
  float front = smoothstep(-.01, .02, p.z);
  float neck = uL1.z - .035 * front * (1. - smoothstep(0., .075, ax)) + .10 * smoothstep(.06, .13, ax);
  r.torso = (1. - r.arm) * omS(uL1.w, p.y) * (1. - omS(neck, p.y));
  float sleeve = r.arm * (1. - omS(uF1.x, ax));
  r.top = max(r.torso, sleeve);
  float legs = (1. - r.arm) * (1. - omS(uL1.w, p.y));
  r.shoe = legs * (1. - omS(uL2.y + .035, p.y));
  r.sole = r.shoe * (1. - omS(.012, p.y));
  r.sock = legs * (1. - r.shoe) * step(.001, uF1.z) * (1. - omS(uF1.z, p.y));
  r.bottom = legs * (1. - r.shoe) * (1. - r.sock) * omS(uF1.y, p.y);
  float collar = r.torso * omS(neck - .016, p.y);
  float cuff = sleeve * omS(uF1.x - .02, ax);
  r.acc = max(collar, cuff) * uF1.w;
  r.glove = r.arm * omS(uL1.y - .015, ax) * uF2.z;
  return r;
}`;

const NUMTEX = (() => {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 256; const g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let n = 1; n <= 16; n++) { g.font = '700 200px "Big Shoulders Display", "Arial Narrow", Arial, sans-serif'; g.fillStyle = '#fff'; g.fillText(String(n), (n - 1) * 128 + 64, 136, 120); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
})();

function bodyMaterial(T, look) {
  const src = T.bodyMat;
  const m = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, roughness: 1, metalness: 0 });
  if (src.normalScale) m.normalScale.copy(src.normalScale);
  const U = m.userData.u = {
    uL1: { value: T.L1 }, uL2: { value: T.L2 }, uF1: { value: new THREE.Vector4() }, uF2: { value: new THREE.Vector4() },
    uTop: { value: new THREE.Color() }, uBottom: { value: new THREE.Color() }, uShoe: { value: new THREE.Color() },
    uSock: { value: new THREE.Color() }, uAcc: { value: new THREE.Color() }, uGlove: { value: new THREE.Color() },
    uSkinMul: { value: new THREE.Vector3(1, 1, 1) }, uNumCol: { value: new THREE.Color() }, uNumTex: { value: NUMTEX },
  };
  applyLook(m, T, look);
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind;\n' + REGION_GLSL)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBind = position; { OmR r = omRegions(position);
        transformed += normal * (r.top * .014 + r.bottom * .02 - r.shoe * .012 + r.sock * .005 + r.glove * .008); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vBind; uniform vec3 uTop, uBottom, uShoe, uSock, uAcc, uGlove, uSkinMul, uNumCol; uniform sampler2D uNumTex;\n` + REGION_GLSL)
      .replace('#include <map_fragment>', `
        vec4 omTex = texture2D(map, vMapUv);
        OmR R = omRegions(vBind);
        float wv = .94 + .06 * sin(vBind.x * 1400.) * sin(vBind.y * 1400. + vBind.z * 900.);
        vec3 omC = omTex.rgb * uSkinMul;
        omC = mix(omC, uTop * wv, R.top);
        omC = mix(omC, uAcc, R.acc);
        omC = mix(omC, uBottom * wv, R.bottom);
        omC = mix(omC, uSock * wv, R.sock);
        omC = mix(omC, uShoe, R.shoe);
        omC = mix(omC, uGlove, R.glove);
        if (uF2.w > .5) {
          float y0 = uL1.w + .10, y1 = uL1.z - .07;
          vec2 nuv = vec2(vBind.x / .26 + .5, (vBind.y - y0) / (y1 - y0));
          float inB = R.torso * step(vBind.z, -.02) * step(0., nuv.x) * step(nuv.x, 1.) * step(0., nuv.y) * step(nuv.y, 1.);
          float nm = texture2D(uNumTex, vec2((uF2.w - 1. + 1. - nuv.x) / 16., nuv.y)).a * inB;
          vec2 cuv = vec2((vBind.x - .09) / .07 + .5, (vBind.y - (uL1.z - .13)) / .07 + .5);
          float inC = R.torso * step(.02, vBind.z) * step(0., cuv.x) * step(cuv.x, 1.) * step(0., cuv.y) * step(cuv.y, 1.);
          float cm = texture2D(uNumTex, vec2((uF2.w - 1. + cuv.x) / 16., cuv.y)).a * inC;
          omC = mix(omC, uNumCol, max(nm, cm));
        }
        float omCloth = clamp(R.top + R.bottom + R.sock + R.shoe + R.glove, 0., 1.);
        diffuseColor *= vec4(omC, omTex.a);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, .8, R.top + R.bottom + R.sock);
        roughnessFactor = mix(roughnessFactor, .38, R.shoe);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, omCloth * .95));`);
  };
  m.customProgramCacheKey = () => 'liveKit1';
  return m;
}
function applyLook(m, T, k) {
  const U = m.userData.u, L = T.lm;
  U.uF1.value.set(L.shoulderX + .5 * (L.elbowX - L.shoulderX), L.kneeY + .09, L.kneeY - .035, 1);
  U.uF2.value.set(0, 0, k.glove != null ? 1 : 0, k.number || 0);
  U.uTop.value.set(k.top); U.uBottom.value.set(k.bottom); U.uShoe.value.set(k.shoe ?? 0x1a1a1a);
  U.uSock.value.set(k.sock ?? k.bottom); U.uAcc.value.set(k.acc ?? 0xffffff); U.uGlove.value.set(k.glove ?? 0);
  U.uNumCol.value.set(k.num ?? 0xffffff); U.uSkinMul.value.fromArray(SKIN[k.skin ?? 1]);
}
const hairMats = new Map();
function hairMaterial(src, col) {
  const k = src.uuid + col; if (hairMats.has(k)) return hairMats.get(k);
  const m = src.clone(); m.color = new THREE.Color(col).multiplyScalar(1.15); m.roughness = .55; m.side = THREE.DoubleSide; m.alphaTest = m.alphaTest || .3;
  hairMats.set(k, m); return m;
}

/* ------------------------------------------------------------------ template: body, clips, synthesized clips */
let T = null; const HAIRG = {};
function prepClips(raw, ps) {
  const out = {};
  for (const c of raw) {
    const tr = [];
    for (const t of c.tracks) {
      const [bn, prop] = t.name.split('.');
      if (prop === 'scale' || /_leaf/.test(bn)) continue;
      if (prop === 'position') { if (bn !== 'pelvis') continue; const t2 = t.clone(); for (let i = 0; i < t2.values.length; i++) t2.values[i] *= ps; tr.push(t2); }
      else tr.push(t);
    }
    out[c.name] = new THREE.AnimationClip(c.name, c.duration, tr);
  }
  return out;
}
const _a = new V3(), _b = new V3(), _q = new Q(), _pq = new Q(), _wq = new Q(), _d = new V3();
function aimBone(root, bone, child, dir, w = 1) {
  if (w <= 0) return;
  const p0 = bone.getWorldPosition(_a), cur = child.getWorldPosition(_b).sub(p0).normalize();
  _d.copy(dir).normalize(); if (w < 1) _d.lerp(cur, 1 - w).normalize();
  _q.setFromUnitVectors(cur, _d); bone.getWorldQuaternion(_wq).premultiply(_q);
  bone.parent.getWorldQuaternion(_pq); bone.quaternion.copy(_pq.invert().multiply(_wq)); root.updateMatrixWorld(true);
}
function rotBone(root, bone, axis, ang) {
  _q.setFromAxisAngle(axis, ang); bone.getWorldQuaternion(_wq).premultiply(_q);
  bone.parent.getWorldQuaternion(_pq); bone.quaternion.copy(_pq.invert().multiply(_wq)); root.updateMatrixWorld(true);
}
function synth(t, name, dur, fps, bases, mod, opt = {}) {
  const rig = SkeletonUtils.clone(t.scene), mixer = new THREE.AnimationMixer(rig);
  const acts = bases.map(([n, w]) => { const a = mixer.clipAction(t.clips[n]); a.play(); a.setEffectiveWeight(w); return a; });
  const B = {}; rig.traverse(o => { if (o.isBone) B[o.name] = o; });
  const names = Object.keys(B).filter(n => !/_leaf/.test(n));
  const N = Math.round(dur * fps) + 1, times = new Float32Array(N), qv = {}, pv = new Float32Array(N * 3);
  names.forEach(n => qv[n] = new Float32Array(N * 4));
  const rest = names.map(n => B[n].quaternion.clone()), restP = B.pelvis.position.clone();
  for (let i = 0; i < N; i++) {
    const tt = i / fps, u = Math.min(1, tt / dur); times[i] = tt;
    names.forEach((n, k) => B[n].quaternion.copy(rest[k])); B.pelvis.position.copy(restP);
    acts.forEach(a => { const d = a.getClip().duration; a.time = opt.fixed != null ? opt.fixed * d : (u * d) % d; });
    mixer.update(0); rig.updateMatrixWorld(true);
    const pel = mod(B, u, tt, rig) || 0;
    names.forEach(n => B[n].quaternion.toArray(qv[n], i * 4));
    B.pelvis.position.toArray(pv, i * 3); pv[i * 3 + 2] += pel;
  }
  const tracks = names.map(n => new THREE.QuaternionKeyframeTrack(n + '.quaternion', times, qv[n]));
  tracks.push(new THREE.VectorKeyframeTrack('pelvis.position', times, pv));
  t.clips[name] = new THREE.AnimationClip(name, dur, tracks);
}
function synthAll(t) {
  const s = t.lm.sL, v = (x, y, z) => new V3(x, y, z), X = v(1, 0, 0), Z = v(0, 0, 1);
  const arms = (B, r, ul, ll, ur, lr, w = 1) => {
    aimBone(r, B.upperarm_l, B.lowerarm_l, v(s * ul[0], ul[1], ul[2]), w); aimBone(r, B.lowerarm_l, B.hand_l, v(s * ll[0], ll[1], ll[2]), w);
    aimBone(r, B.upperarm_r, B.lowerarm_r, v(-s * ur[0], ur[1], ur[2]), w); aimBone(r, B.lowerarm_r, B.hand_r, v(-s * lr[0], lr[1], lr[2]), w);
  };
  synth(t, 'cheer', 1, 30, [['Idle_Loop', 1]], (B, u, tt, r) => {
    const b = .5 - .5 * Math.cos(u * Math.PI * 2), p = .5 - .5 * Math.cos(u * Math.PI * 4);
    arms(B, r, [.42, .86 + .1 * p, .12], [.2, 1, .12 - .15 * p], [.42, .86 + .1 * (1 - p), .12], [.2, 1, .12 - .15 * (1 - p)]);
    rotBone(r, B.spine_02, X, -.08 * b); return .045 * b;
  });
  synth(t, 'dejected', 2.5, 12, [['Idle_Loop', 1]], (B, u, tt, r) => { rotBone(r, B.spine_02, X, .22); rotBone(r, B.Head, X, .38); });
  synth(t, 'celebrate', t.clips.Jog_Fwd_Loop.duration, 30, [['Jog_Fwd_Loop', 1]], (B, u, tt, r) => {
    arms(B, r, [.95, .22, -.12], [.95, .3, -.05], [.95, .22, -.12], [.95, .3, -.05]);
    rotBone(r, B.spine_03, Z, .12 * Math.sin(u * Math.PI * 2));
  });
  synth(t, 'gk_ready', 2.5, 12, [['Idle_Loop', .55], ['Crouch_Idle_Loop', .45]], (B, u, tt, r) => {
    arms(B, r, [.45, -.5, .72], [.25, -.15, .95], [.45, -.5, .72], [.25, -.15, .95], .85);
  });
  const K = [[0, v(0, -1, .05), v(0, -1, 0)], [.12, v(0, -.85, -.5), v(0, -.2, -.98)], [.26, v(0, -.55, .84), v(0, -.5, .87)],
             [.5, v(0, -.2, .98), v(0, -.12, .99)], [.8, v(0, -.9, .3), v(0, -.95, -.15)], [1, v(0, -1, .05), v(0, -1, 0)]];
  synth(t, 'kick', .62, 40, [['Idle_Loop', 1]], (B, u, tt, r) => {
    let i = 0; while (i < K.length - 2 && u > K[i + 1][0]) i++;
    const f = THREE.MathUtils.smoothstep((u - K[i][0]) / (K[i + 1][0] - K[i][0]), 0, 1);
    const env = Math.min(1, u / .08) * Math.min(1, (1 - u) / .2);
    aimBone(r, B.thigh_r, B.calf_r, K[i][1].clone().lerp(K[i + 1][1], f), env); aimBone(r, B.calf_r, B.foot_r, K[i][2].clone().lerp(K[i + 1][2], f), env);
    arms(B, r, [.85, -.15, .3], [.8, -.2, .4], [.4, -.7, -.55], [.2, -.8, -.4], env * .9);
    rotBone(r, B.spine_02, X, -.18 * env);
  }, { fixed: 0 });
  // goalkeeper dives to the player's left (dive_l) and right (dive_r)
  for (const [nm, d] of [['dive_l', 1], ['dive_r', -1]]) synth(t, nm, .9, 30, [['Jump_Loop', 1]], (B, u, tt, r) => {
    const e = Math.sin(Math.min(1, u * 1.3) * Math.PI * .5);
    arms(B, r, [1, .55, .1], [1, .45, .05], [.9, .65, .1], [.9, .55, .05], e);
    rotBone(r, B.pelvis, Z, d * s * 1.25 * e); return 0;
  }, { fixed: .2 });
}
function buildShoes(t) {
  const pos = t.body.geometry.attributes.position, bones = t.body.skeleton.bones, bi = n => bones.findIndex(b => b.name === n);
  const parts = [];
  for (const side of [1, -1]) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); if (y > t.lm.ankleY + .03 || Math.sign(x) !== side) continue; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const w = x1 - x0 + .02, d = z1 - z0 + .03, h = t.lm.ankleY + .03, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2 + .006;
    const up = new RoundedBoxGeometry(w, h, d, 2, .042); up.translate(cx, h / 2 + .012, cz);
    const so = new RoundedBoxGeometry(w + .01, .022, d + .012, 1, .01); so.translate(cx, .011, cz);
    const sideName = (side === t.lm.sL) ? 'l' : 'r', fI = bi('foot_' + sideName), bI = bi('ball_' + sideName);
    for (const [g, sole] of [[up, 0], [so, 1]]) {
      const P = g.attributes.position, n = P.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const z = P.getZ(i), y = P.getY(i), x = P.getX(i), u = THREE.MathUtils.clamp((z - cz) / (d / 2), -1, 1), toe = THREE.MathUtils.smoothstep(u, .05, 1);
        if (!sole) { const heel = THREE.MathUtils.smoothstep(-u, .3, 1); P.setY(i, .012 + (y - .012) * (1 - .62 * toe) * (1 - .1 * heel)); P.setX(i, cx + (x - cx) * (1 - .3 * toe * toe)); }
        else P.setX(i, cx + (x - cx) * (1 - .15 * toe * toe));
        const wb = THREE.MathUtils.smoothstep(u, .15, .55); si.set([fI, bI, 0, 0], i * 4); sw.set([1 - wb, wb, 0, 0], i * 4);
        col.set(sole ? [.28, .28, .28] : [1, 1, 1], i * 3);
      }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.computeVertexNormals(); parts.push(g);
    }
  }
  return mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g));
}
function measure(t) {
  const rig = SkeletonUtils.clone(t.scene), mixer = new THREE.AnimationMixer(rig); const fl = rig.getObjectByName('foot_l'), fr = rig.getObjectByName('foot_r');
  t.speed = {}; t.phase = {};
  for (const n of ['Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'celebrate']) {
    const c = t.clips[n], a = mixer.clipAction(c); a.play(); const S = 64, P = [];
    for (let i = 0; i <= S; i++) { a.time = c.duration * i / S; mixer.update(0); rig.updateMatrixWorld(true); P.push([fl.getWorldPosition(new V3()), fr.getWorldPosition(new V3())]); }
    a.stop(); const vs = []; let maxZ = -1e9, ph = 0;
    for (const k of [0, 1]) {
      let idx = [...Array(S).keys()].sort((i, j) => P[i][k].y - P[j][k].y).slice(0, S / 4).sort((i, j) => i - j);
      if (idx[idx.length - 1] - idx[0] > S / 2) idx = idx.map(i => i < S / 2 ? i + S : i);
      const tt = idx.map(i => i * c.duration / S), zz = idx.map(i => P[i % S][k].z), mt = tt.reduce((a, b) => a + b) / tt.length, mz = zz.reduce((a, b) => a + b) / zz.length;
      let num = 0, den = 0; tt.forEach((x, i) => { num += (x - mt) * (zz[i] - mz); den += (x - mt) ** 2; }); vs.push(-num / (den || 1));
      for (let i = 0; i < S; i++) if (k === 0 && P[i][k].z > maxZ) { maxZ = P[i][k].z; ph = i / S; }
    }
    t.speed[n] = Math.max(.5, (vs[0] + vs[1]) / 2 || 1.2); t.phase[n] = ph;
  }
}
export async function loadPlayers(onProgress) {
  if (T) return T;
  const L = new GLTFLoader(); const get = f => L.loadAsync(BASE + f + VQ);
  const files = ['male.glb', 'anims.glb', 'Hair_SimpleParted.glb', 'Hair_Buzzed.glb', 'Hair_Beard.glb'];
  let done = 0; const tick = r => { onProgress && onProgress(++done / (files.length + 1)); return r; };
  const mocapP = fetch(BASE + 'mocap.json' + VQ).then(r => { if (!r.ok) throw new Error('mocap.json ' + r.status); return r.json(); }).then(tick);
  const [g, an, ...hairs] = await Promise.all(files.map(f => get(f).then(tick)));
  const mocap = await mocapP;
  ['Hair_SimpleParted', 'Hair_Buzzed', 'Hair_Beard'].forEach((n, i) => HAIRG[n] = hairs[i]);
  const scene = g.scene; let body, eyes;
  scene.traverse(o => { if (o.isSkinnedMesh) { if (o.material.name === 'MI_Eyes') eyes = o; else if (/hero/i.test(o.name)) body = o; } });
  const sk = body.skeleton, bpos = n => { const i = sk.bones.findIndex(b => b.name === n); return new V3().setFromMatrixPosition(sk.boneInverses[i].clone().invert()); };
  body.geometry.computeBoundingBox(); const H = body.geometry.boundingBox.max.y;
  const sL = Math.sign(bpos('upperarm_l').x) || 1;
  const lm = { H, sL, shoulderX: Math.abs(bpos('upperarm_l').x) + .035, elbowX: Math.abs(bpos('lowerarm_l').x), wristX: Math.abs(bpos('hand_l').x),
    neckY: bpos('neck_01').y + .005, waistY: bpos('spine_01').y + .01, kneeY: bpos('calf_l').y, ankleY: bpos('foot_l').y };
  const t = { scene, body, eyes, H, lm, bodyMat: body.material,
    L1: new THREE.Vector4(lm.shoulderX, lm.wristX, lm.neckY, lm.waistY), L2: new THREE.Vector4(lm.kneeY, lm.ankleY, lm.waistY + .12, H) };
  t.shoeGeo = buildShoes(t);
  const pelZ = scene.getObjectByName('pelvis').position.z;
  t.clips = prepClips(an.animations, pelZ / .9167);
  // motion-captured football moves (Anderson Rohr, Free Mocap Pack 05: Soccer), already retargeted to this rig
  for (const [n, c] of Object.entries(mocap)) t.clips[n] = THREE.AnimationClip.parse(c);
  synthAll(t); measure(t);
  T = t; return t;
}

/* ------------------------------------------------------------------ one player */
export class Footballer {
  constructor(look) {
    const t = this.T = T; this.look = look;
    this.root = SkeletonUtils.clone(t.scene);
    const meshes = []; this.root.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
    this.body = meshes.find(m => /hero/i.test(m.name));
    const eyes = meshes.find(m => m.material.name === 'MI_Eyes'), brows = meshes.find(m => m !== this.body && m !== eyes);
    this.body.material = bodyMaterial(t, look);
    if (brows) brows.material = hairMaterial(brows.material, look.hairColor);
    this.extra = [];
    const bmap = new Map(this.body.skeleton.bones.map(b => [b.name, b]));
    for (const h of look.hair || []) {
      const g = HAIRG[h]; let src = null; g.scene.traverse(o => { if (o.isSkinnedMesh && !src) src = o; }); if (!src) continue;
      const hm = new THREE.SkinnedMesh(src.geometry, hairMaterial(src.material, look.hairColor));
      hm.bind(new THREE.Skeleton(src.skeleton.bones.map(b => bmap.get(b.name)), src.skeleton.boneInverses), src.bindMatrix);
      this.body.parent.add(hm); this.extra.push(hm);
    }
    const sm = new THREE.MeshStandardMaterial({ color: look.shoe, vertexColors: true, roughness: .55, metalness: 0 });
    const shoes = new THREE.SkinnedMesh(t.shoeGeo, sm); shoes.bind(this.body.skeleton, this.body.bindMatrix); this.body.parent.add(shoes); this.extra.push(shoes);
    this.meshes = [this.body, eyes, brows, ...this.extra].filter(Boolean);
    this.meshes.forEach(m => { m.castShadow = m === this.body || m === shoes; m.receiveShadow = true; m.frustumCulled = false; });
    this.scale = PLAYER_H / t.H * (look.hvar || 1);
    this.group = new THREE.Group(); this.group.add(this.root);
    this.root.scale.setScalar(this.scale); // the model faces +Z, the same way f.yaw points (no flip)
    this.mixer = new THREE.AnimationMixer(this.root); this.acts = {}; this.w = {}; this.tw = {};
    this.phi = Math.random(); this.speed = 0; this.over = null; this.overT = 0; this.state = look.state || null; this.celebrateRun = false;
  }
  act(n) {
    let a = this.acts[n]; if (a) return a; const c = this.T.clips[n]; if (!c) return null;
    a = this.acts[n] = this.mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); this.w[n] = 0; this.tw[n] = 0; return a;
  }
  play(n, dur, fade = .1, startAt = 0) {
    if (!this.act(n)) return; const len = this.T.clips[n].duration, st = Math.min(Math.max(0, startAt), len - .05);
    this.over = n; this.overT = dur ?? (len - st); this.overFade = fade; const a = this.acts[n]; a.reset(); a.play(); a.time = st; a.timeScale = 1;
    if (n.startsWith('m_')) this.celebrateRun = false;
  }
  update(dt) {
    const t = this.T, m = Math.max(0, this.speed / this.scale);
    const sW = t.speed.Walk_Loop, sJ = t.speed.Jog_Fwd_Loop, sR = t.speed.Sprint_Loop, ss = THREE.MathUtils.smoothstep;
    let wI = 1 - ss(m, .08 * sW, .55 * sW), rest = 1 - wI;
    const j = ss(m, 1.05 * sW, .95 * sJ), r = ss(m, 1.05 * sJ, .92 * sR);
    const wR = rest * r, wJ = rest * (1 - r) * j, wW = rest * (1 - r) * (1 - j);
    const tgt = { [this.state || 'Idle_Loop']: wI, Walk_Loop: wW, Jog_Fwd_Loop: wJ, Sprint_Loop: wR };
    if (this.celebrateRun && m > .3 * sJ) { tgt.celebrate = wJ + wR + wW; tgt.Jog_Fwd_Loop = tgt.Sprint_Loop = tgt.Walk_Loop = 0; }
    let ow = 0; if (this.over) { this.overT -= dt; if (this.overT <= 0) this.over = null; else ow = 1; }
    for (const k in tgt) tgt[k] *= 1 - ow;
    if (this.over) tgt[this.over] = (tgt[this.over] || 0) + ow;
    for (const k in this.tw) if (!(k in tgt)) this.tw[k] = 0;
    for (const k in tgt) if (tgt[k] > 0 || this.acts[k]) { this.act(k); this.tw[k] = tgt[k]; }
    const fk = 1 - Math.exp(-dt / Math.max(.05, this.over ? this.overFade : .14));
    let rate = 0, wsum = 0;
    for (const n of ['Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'celebrate']) { const w = this.tw[n] || 0; if (w > 0) { rate += w * THREE.MathUtils.clamp(m / t.speed[n], .55, 1.9) / t.clips[n].duration; wsum += w; } }
    if (wsum > 0) this.phi = (this.phi + dt * rate / wsum) % 1;
    for (const k in this.acts) {
      const a = this.acts[k]; this.w[k] += (this.tw[k] - this.w[k]) * fk; if (this.w[k] < .002 && this.tw[k] === 0) this.w[k] = 0;
      a.setEffectiveWeight(this.w[k]);
      if (k in t.speed) { a.timeScale = 0; a.time = ((this.phi + t.phase[k]) % 1) * t.clips[k].duration; }
      else if (k === this.over) { a.setLoop(/kick|dive|^m_/.test(k) ? THREE.LoopOnce : THREE.LoopRepeat); a.clampWhenFinished = true; }
    }
    this.mixer.update(dt);
  }
}

export function playerLook(rnd, kit, number, gk) {
  const pick = a => a[Math.floor(rnd() * a.length) % a.length];
  return { skin: Math.floor(rnd() * 5), hair: pick(HAIR_STYLES), hairColor: pick(HAIRC), hvar: .95 + rnd() * .08,
    top: kit.top, bottom: kit.bottom, sock: kit.sock, acc: kit.acc, num: kit.num, number, shoe: pick([0x111111, 0xf2f2f2, 0x1b2540, 0xd7263d, 0xffc857]),
    glove: gk ? 0xf4f4f0 : null, state: gk ? 'gk_ready' : null };
}
