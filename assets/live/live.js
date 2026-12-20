// live.js -- 3D Match Broadcast page (broadcast/index.html): a game replay of every played match, with an original
// 3D stadium and TV-style graphics. Play engine: ./sim.js (same as the Matchday Replay). Players: ./players.js
// (ported from Owner Mode). Students pick a round and watch any match, about 2 minutes each.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSim, W, H, DT, ANIM } from 'aul/sim';   // versioned in the page's import map, so a new page never runs old cached modules
import { loadPlayers, Footballer, playerLook } from 'aul/players';

const D = window.LIVE_DATA, $ = id => document.getElementById(id);
const DBG = /[?&]dbg=1/.test(location.search);   // test hook: records kicker facing error
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
if (!D.matches.length) { $('app').hidden = true; $('empty').hidden = false; throw new Error('no matches'); }

/* ------------------------------------------------------------------ quality */
const coarse = matchMedia('(pointer: coarse)').matches || innerWidth < 820;
let QUALITY = localStorage.getItem('aul-live-q') || 'auto';
const HIGH = () => QUALITY === 'high' || (QUALITY === 'auto' && !coarse);
$('quality').value = QUALITY;
$('quality').onchange = e => { localStorage.setItem('aul-live-q', e.target.value); location.reload(); };

/* ------------------------------------------------------------------ renderer, scene, camera */
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: !HIGH(), powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, HIGH() ? 2 : 1.25));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .95;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 16 / 9, .5, 900);
camera.position.set(0, 24, 62);
let composer = null, baseFov = 28;
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; baseFov = w / h < 1.2 ? 44 : w / h < 1.6 ? 34 : 28; camera.fov = baseFov; camera.updateProjectionMatrix();
  if (composer) composer.setSize(w, h);
}

/* sky + image-based light */
const sun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 30), THREE.MathUtils.degToRad(215));
const sky = new Sky(); sky.scale.setScalar(4000);
Object.assign(sky.material.uniforms, {}); const su = sky.material.uniforms;
su.turbidity.value = 5; su.rayleigh.value = 1.1; su.mieCoefficient.value = .004; su.mieDirectionalG.value = .8; su.sunPosition.value.copy(sun);
scene.add(sky);
{ const pm = new THREE.PMREMGenerator(renderer); const sc = new THREE.Scene(); sc.add(sky.clone()); scene.environment = pm.fromScene(sc, .02).texture; scene.environmentIntensity = .75; }
new RGBELoader().load(new URL('./sky.hdr', import.meta.url).href, hdr => {
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(hdr).texture; scene.environmentIntensity = .6;
  scene.background = hdr; scene.backgroundIntensity = .85; scene.remove(sky); pm.dispose();
});
scene.fog = new THREE.Fog(0xb9c9d8, 260, 820);
const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x2c4a22, .35); scene.add(hemi);
const sunL = new THREE.DirectionalLight(0xfff1dc, 2.6); sunL.position.copy(sun).multiplyScalar(160); sunL.castShadow = true;
const S = sunL.shadow; S.mapSize.set(HIGH() ? 4096 : 2048, HIGH() ? 4096 : 2048); S.bias = -.0004; S.normalBias = .02;
Object.assign(S.camera, { left: -75, right: 75, top: 60, bottom: -60, near: 10, far: 420 }); S.camera.updateProjectionMatrix();
scene.add(sunL); scene.add(sunL.target);

/* ------------------------------------------------------------------ pitch */
const PX = HIGH() ? 4096 : 2048, MX = 120, MZ = 84, PPM = PX / MX;
function grassTexture() {
  const c = document.createElement('canvas'); c.width = PX; c.height = Math.round(MZ * PPM); const g = c.getContext('2d');
  const X = x => (x + MX / 2) * PPM, Z = z => (z + MZ / 2) * PPM;
  // mowed stripes along the length, checker cut across
  const n = 20, sw = (W + 15) / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < 6; j++) {
    const a = (i + (j % 2 ? 0 : 0)) % 2 ? 1 : 0, b = j % 2;
    const l = 40 + (a ? 4.5 : 0) + (b ? .8 : -.4);
    g.fillStyle = `hsl(${96 + (a ? 2 : 0)}, ${38 + (a ? 3 : 0)}%, ${l * .58}%)`;
    g.fillRect(X(-W / 2 - 7.5 + i * sw), Z(-MZ / 2 + j * MZ / 6), sw * PPM + 1, MZ / 6 * PPM + 1);
  }
  // wear in the goal mouths and the centre
  const wear = (x, z, r, a) => { const gr = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), r * PPM); gr.addColorStop(0, `rgba(122,104,62,${a})`); gr.addColorStop(1, 'rgba(122,104,62,0)'); g.fillStyle = gr; g.fillRect(X(x - r), Z(z - r), 2 * r * PPM, 2 * r * PPM); };
  wear(-W / 2 + 3, 0, 5, .35); wear(W / 2 - 3, 0, 5, .35); wear(-W / 2 + 11, 0, 3, .18); wear(W / 2 - 11, 0, 3, .18); wear(0, 0, 4, .12);
  // fine noise
  const id = g.getImageData(0, 0, c.width, c.height), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const k = (Math.random() - .5) * 6; d[i] += k * .6; d[i + 1] += k; d[i + 2] += k * .4; }
  g.putImageData(id, 0, 0);
  // markings
  g.strokeStyle = 'rgba(245,248,240,.92)'; g.fillStyle = 'rgba(245,248,240,.92)'; g.lineWidth = .12 * PPM;
  const rect = (x0, z0, x1, z1) => g.strokeRect(X(x0), Z(z0), (x1 - x0) * PPM, (z1 - z0) * PPM);
  rect(-W / 2, -H / 2, W / 2, H / 2);
  g.beginPath(); g.moveTo(X(0), Z(-H / 2)); g.lineTo(X(0), Z(H / 2)); g.stroke();
  g.beginPath(); g.arc(X(0), Z(0), 9.15 * PPM, 0, Math.PI * 2); g.stroke();
  const dot = (x, z) => { g.beginPath(); g.arc(X(x), Z(z), .2 * PPM, 0, Math.PI * 2); g.fill(); };
  dot(0, 0);
  for (const s of [-1, 1]) {
    const gx = s * W / 2;
    rect(Math.min(gx, gx - s * 16.5), -20.16, Math.max(gx, gx - s * 16.5), 20.16);
    rect(Math.min(gx, gx - s * 5.5), -9.16, Math.max(gx, gx - s * 5.5), 9.16);
    dot(gx - s * 11, 0);
    const a = Math.acos(5.5 / 9.15);
    g.beginPath(); if (s > 0) g.arc(X(gx - 11), Z(0), 9.15 * PPM, Math.PI - a, Math.PI + a); else g.arc(X(gx + 11), Z(0), 9.15 * PPM, -a, a); g.stroke();
  }
  for (const [cx, cz, a0] of [[-W / 2, -H / 2, 0], [W / 2, -H / 2, Math.PI / 2], [W / 2, H / 2, Math.PI], [-W / 2, H / 2, -Math.PI / 2]]) { g.beginPath(); g.arc(X(cx), Z(cz), PPM, a0, a0 + Math.PI / 2); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
}
function bladeBump() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); const id = g.createImageData(256, 256);
  for (let i = 0; i < id.data.length; i += 4) { const v = 110 + Math.random() * 145; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; }
  g.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(120, 84); return t;
}
const TL = new THREE.TextureLoader(), REP = HIGH() ? [70, 49] : [46, 32];
const grassDet = TL.load(new URL('./grass_color.jpg', import.meta.url).href), grassNor = TL.load(new URL('./grass_normal.jpg', import.meta.url).href);
for (const t of [grassDet, grassNor]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); }
grassDet.colorSpace = THREE.SRGBColorSpace; grassNor.repeat.set(REP[0], REP[1]);
const pitchMat = new THREE.MeshStandardMaterial({ map: grassTexture(), normalMap: grassNor, normalScale: new THREE.Vector2(.55, .55), roughness: .9, metalness: 0 });
pitchMat.onBeforeCompile = sh => {
  sh.uniforms.uDet = { value: grassDet }; sh.uniforms.uRep = { value: new THREE.Vector2(REP[0], REP[1]) };
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uDet; uniform vec2 uRep;')
    .replace('#include <map_fragment>', `#include <map_fragment>
      vec3 gd = texture2D(uDet, vMapUv * uRep).rgb / vec3(.128, .161, .036);   // photo grass, normalised to its mean colour
      vec3 gd2 = texture2D(uDet, vMapUv * uRep * .23 + .37).rgb / vec3(.128, .161, .036);
      diffuseColor.rgb *= mix(vec3(1.), clamp(gd * .55 + gd2 * .45, .35, 2.2), .75);`);
};
const pitch = new THREE.Mesh(new THREE.PlaneGeometry(MX, MZ), pitchMat);
pitch.rotation.x = -Math.PI / 2; pitch.receiveShadow = true; scene.add(pitch);
const apron = new THREE.Mesh(new THREE.PlaneGeometry(220, 170), new THREE.MeshStandardMaterial({ color: 0x24402a, roughness: .95 }));
apron.rotation.x = -Math.PI / 2; apron.position.y = -.02; apron.receiveShadow = true; scene.add(apron);

/* goals */
function netTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3;
  for (let i = 0; i <= 128; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const netMat = new THREE.MeshStandardMaterial({ map: netTexture(), transparent: true, alphaTest: .35, side: THREE.DoubleSide, roughness: .8, color: 0xf4f4f4 });
const postMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .35, metalness: .1 });
const goalNets = [];
for (const s of [-1, 1]) {
  const g = new THREE.Group(), gw = 7.32, gh = 2.44, dp = 2.2, r = .06;
  const post = (x, y, z, len, axis) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 14), postMat); m.position.set(x, y, z); if (axis === 'z') m.rotation.x = Math.PI / 2; if (axis === 'x') m.rotation.z = Math.PI / 2; m.castShadow = true; g.add(m); };
  post(0, gh / 2, -gw / 2, gh); post(0, gh / 2, gw / 2, gh); post(0, gh, 0, gw + r * 2, 'z');
  const net = (w, h, px, py, pz, rx, ry, rep) => { const geo = new THREE.PlaneGeometry(w, h); const m = new THREE.Mesh(geo, netMat.clone()); m.material.map = netMat.map.clone(); m.material.map.repeat.set(rep[0], rep[1]); m.material.map.needsUpdate = true; m.position.set(px, py, pz); m.rotation.set(rx, ry, 0); g.add(m); return m; };
  goalNets.push(net(gw, gh, s * dp, gh / 2 - .1, 0, 0, Math.PI / 2, [gw / .14, gh / .14]));   // back
  net(Math.hypot(dp, .1), gw, s * dp / 2, gh - .05, 0, -Math.PI / 2, 0, [dp / .14, gw / .14]).rotation.set(-Math.PI / 2, 0, 0);
  for (const z of [-gw / 2, gw / 2]) net(dp, gh, s * dp / 2, gh / 2, z, 0, 0, [dp / .14, gh / .14]);
  g.position.set(s * W / 2, 0, 0); scene.add(g);
}
/* corner flags */
for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
  const p = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, 1.5, 6), postMat); p.position.set(x * W / 2, .75, z * H / 2); scene.add(p);
  const f = new THREE.Mesh(new THREE.PlaneGeometry(.45, .3), new THREE.MeshStandardMaterial({ color: 0xd7263d, side: THREE.DoubleSide, roughness: .8 }));
  f.position.set(x * W / 2 + .22, 1.35, z * H / 2); scene.add(f);
}

/* ------------------------------------------------------------------ LED boards */
function boardTexture() {
  const c = document.createElement('canvas'); c.width = 4096; c.height = 96; const g = c.getContext('2d');
  const segs = [['AU SOCCER LEAGUE', '#0b1a3a', '#ffc857'], ['SPORT MANAGEMENT', '#d7263d', '#ffffff'], [((location.pathname.match(/spm(\d+)/i) || [])[1] ? 'SPM ' + location.pathname.match(/spm(\d+)/i)[1] : 'MATCH REPLAY'), '#101010', '#3ddc84'],
                ['ARCADIA KNIGHTS', '#ffc857', '#0b1a3a'], ['MATCHDAY', '#1c6fd1', '#ffffff'], ['GO AU', '#ffffff', '#d7263d'], ['SEASON 2027', '#2a1d5a', '#ffc857'], ['FAN ZONE', '#0f9d58', '#ffffff']];
  const w = c.width / segs.length;
  segs.forEach(([txt, bg, fg], i) => { g.fillStyle = bg; g.fillRect(i * w, 0, w, 96); g.fillStyle = fg; g.font = '900 58px "Big Shoulders Display", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, i * w + w / 2, 50, w - 30); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
const boardTex = boardTexture();
const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, emissive: 0xffffff, emissiveMap: boardTex, emissiveIntensity: .55, roughness: .5 });
const boards = new THREE.Group(); scene.add(boards);
const boardBack = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: .7 });
const boardTexes = [];
function board(len, x, z, ry) {
  const face = boardMat.clone(), t = boardTex.clone(); t.repeat.set(len / 60, 1); t.needsUpdate = true; face.map = face.emissiveMap = t; boardTexes.push(t);
  const m = new THREE.Mesh(new THREE.BoxGeometry(len, .95, .12), [boardBack, boardBack, boardBack, boardBack, face, boardBack]);
  m.position.set(x, .5, z); m.rotation.y = ry; m.castShadow = true; boards.add(m); return m;
}
const BX = W / 2 + 5, BZ = H / 2 + 4.5;
board(W + 6, 0, -BZ, 0); board(W + 6, 0, BZ, Math.PI); board(H + 2, -BX, 0, Math.PI / 2); board(H + 2, BX, 0, -Math.PI / 2);

/* ------------------------------------------------------------------ stands, crowd, roofs, floodlights */
const concrete = new THREE.MeshStandardMaterial({ color: 0x6d737c, roughness: .9 });
const seatMat = new THREE.MeshStandardMaterial({ color: 0x1e2a44, roughness: .55 });
const ROWS = HIGH() ? 22 : 14, ROWD = .82, ROWH = .5, GAP = HIGH() ? .56 : .72;
const fans = [];   // {x,y,z,ry}
function stand(len, cx, cz, ry, d0, roofed = true) {
  const g = new THREE.Group(); const steps = [], seats = [];
  for (let r = 0; r < ROWS; r++) {
    const b = new THREE.BoxGeometry(len, ROWH, ROWD); b.translate(0, 1.6 + r * ROWH - ROWH / 2, -(d0 + r * ROWD + ROWD / 2)); steps.push(b);
    const s = new THREE.BoxGeometry(len, .12, .32); s.translate(0, 1.6 + r * ROWH + .2, -(d0 + r * ROWD + .25)); seats.push(s);
    const n = Math.floor(len / GAP);
    for (let i = 0; i < n; i++) if (Math.random() < .9) fans.push({ lx: -len / 2 + (i + .5) * GAP + (Math.random() - .5) * .12, ly: 1.6 + r * ROWH, lz: -(d0 + r * ROWD + .42), g: [cx, cz, ry] });
  }
  const back = new THREE.BoxGeometry(len, ROWS * ROWH + 6, 1); back.translate(0, (ROWS * ROWH + 6) / 2, -(d0 + ROWS * ROWD + .5)); steps.push(back);
  const mesh = new THREE.Mesh(mergeGeometries(steps), concrete); mesh.receiveShadow = true; g.add(mesh);
  g.add(new THREE.Mesh(mergeGeometries(seats), seatMat));
  // roof canopy with a lit fascia
  if (roofed) {
  const top = 1.6 + ROWS * ROWH + 6, deep = ROWS * ROWD + 6;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(len + 2, .5, deep), new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: .6, metalness: .4 }));
  roof.position.set(0, top + 2, -(d0 + deep / 2 - 4)); roof.rotation.x = -.06; roof.castShadow = true; g.add(roof);
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(len + 2, 1.2, .3), new THREE.MeshStandardMaterial({ color: 0xe8edf3, roughness: .4, metalness: .3 }));
  fascia.position.set(0, top + 1.6, -(d0 - 4)); g.add(fascia);
  const lamps = new THREE.Mesh(new THREE.BoxGeometry(len - 4, .18, .2), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e0, emissiveIntensity: 2.2 }));
  lamps.position.set(0, top + .9, -(d0 - 4.1)); g.add(lamps);
  for (let x = -len / 2 + 6; x < len / 2; x += 12) { const col = new THREE.Mesh(new THREE.BoxGeometry(.6, top + 2, .6), new THREE.MeshStandardMaterial({ color: 0x3a3f47, metalness: .5, roughness: .5 })); col.position.set(x, (top + 2) / 2, -(d0 + deep - 3)); g.add(col); }
  }
  g.position.set(cx, 0, cz); g.rotation.y = ry; scene.add(g);
}
const SD = 9;   // gap from the pitch line to the first row
stand(W + 22, 0, -(H / 2), 0, SD);                    // far side (faces the TV camera)
stand(W + 22, 0, H / 2, Math.PI, SD, false);          // near side: the TV gantry stand, no roof
stand(H + 6, -(W / 2), 0, Math.PI / 2, SD + 1);       // ends
stand(H + 6, W / 2, 0, -Math.PI / 2, SD + 1);

/* crowd: two instanced meshes (shirts, heads) bobbing in the vertex shader; uExc rises on goals */
const crowdU = { uT: { value: 0 }, uExc: { value: .1 } };
function crowdMat(color) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: .85 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, crowdU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT, uExc;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float h = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453);
        float j = step(1. - uExc, h);
        transformed.y += (.02 + .05 * h) * sin(uT * (1.2 + h) + h * 30.) + j * max(0., sin(uT * 7. + h * 20.)) * .32;`);
  };
  return m;
}
{
  // seated fan: torso with shoulders and arms (shirt), legs (trousers), head (skin), hair
  const torso = new THREE.CylinderGeometry(.2, .15, .46, 7); torso.translate(0, .5, 0);
  const sh = new THREE.CylinderGeometry(.075, .075, .44, 5); sh.rotateZ(Math.PI / 2); sh.translate(0, .7, 0);
  const armL = new THREE.CylinderGeometry(.055, .05, .38, 5); armL.translate(-.21, .52, .04); const armR = armL.clone(); armR.translate(.42, 0, 0);
  const body = mergeGeometries([torso, sh, armL, armR]);
  const legs = new THREE.BoxGeometry(.32, .16, .44); legs.translate(0, .22, .16);
  const head = new THREE.SphereGeometry(.105, 10, 8); head.scale(1, 1.15, 1.05); head.translate(0, .88, 0);
  const hair = new THREE.SphereGeometry(.112, 10, 6, 0, Math.PI * 2, 0, Math.PI * .55); hair.translate(0, .9, -.012);
  const n = fans.length;
  const mb = new THREE.InstancedMesh(body, crowdMat(0xffffff), n), mh = new THREE.InstancedMesh(head, crowdMat(0xffffff), n);
  const ml = new THREE.InstancedMesh(legs, crowdMat(0xffffff), n), mr = new THREE.InstancedMesh(hair, crowdMat(0xffffff), n);
  // real crowds are mostly dark and neutral clothing, with home and away colours mixed in
  const SHIRTS = [0x1d2230, 0x2a2d33, 0x3b3f47, 0x55585e, 0x8a8d92, 0xd9d9d4, 0x1f2f4f, 0x3a4a63, 0x4b3a2f, 0x6a5440, 0x2f4a3a,
                  0xb3202f, 0xb3202f, 0x9e1c2a, 0xc9a23d, 0x1d4f9a, 0x1d4f9a, 0x14336a, 0xe6e6e1, 0x111111];
  const SKINS = [0xe8bf9f, 0xd3a07c, 0xb07a55, 0x8a5a3b, 0x5e3a24, 0x3e2416];
  const HAIRS = [0x1a1410, 0x2b1d14, 0x3d2a1c, 0x5a4029, 0x8a6a45, 0xb9a07a, 0x777777, 0x111111];
  const PANTS = [0x1c2330, 0x24272d, 0x30353d, 0x3c4a63, 0x4a4036, 0x15181e];
  const o = new THREE.Object3D(), col = new THREE.Color();
  fans.forEach((f, i) => {
    const [cx, cz, ry] = f.g, c = Math.cos(ry), s = Math.sin(ry);
    o.position.set(cx + f.lx * c + f.lz * s, f.ly, cz - f.lx * s + f.lz * c); o.rotation.set(0, ry, 0); o.scale.setScalar(.92 + Math.random() * .16); o.updateMatrix();
    const pk = a => a[Math.floor(Math.random() * a.length)];
    mb.setMatrixAt(i, o.matrix); mh.setMatrixAt(i, o.matrix); ml.setMatrixAt(i, o.matrix);
    mb.setColorAt(i, col.setHex(pk(SHIRTS)).multiplyScalar(.8 + Math.random() * .3)); mh.setColorAt(i, col.setHex(pk(SKINS)));
    ml.setColorAt(i, col.setHex(pk(PANTS)));
    if (Math.random() < .12) { o.scale.setScalar(0); o.updateMatrix(); }       // bald, or a hood up
    mr.setMatrixAt(i, o.matrix); mr.setColorAt(i, col.setHex(pk(HAIRS)));
  });
  for (const m of [mb, mh, ml, mr]) { m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; scene.add(m); }
}
/* floodlight pylons in the corners */
for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
  const g = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: .7, roughness: .35 });
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(.5, 1.1, 46, 10), steel); mast.position.y = 23; mast.castShadow = true; g.add(mast);
  const head = new THREE.Mesh(new THREE.BoxGeometry(9, 5, .8), steel); head.position.set(0, 47, 0); g.add(head);
  const lit = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 4.4), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff7e6, emissiveIntensity: 2.5 }));
  lit.position.set(0, 47, .45); g.add(lit);
  g.position.set(x * (W / 2 + 22), 0, z * (H / 2 + 24)); g.lookAt(0, 0, 0); g.rotation.x = 0; scene.add(g);
}
/* big screen above the left end */
const scrC = document.createElement('canvas'); scrC.width = 1024; scrC.height = 384;
const scrTex = new THREE.CanvasTexture(scrC); scrTex.colorSpace = THREE.SRGBColorSpace;
{ const sc = new THREE.Mesh(new THREE.PlaneGeometry(24, 9), new THREE.MeshStandardMaterial({ map: scrTex, emissive: 0xffffff, emissiveMap: scrTex, emissiveIntensity: .9, roughness: .4 }));
  const frame = new THREE.Mesh(new THREE.BoxGeometry(25, 10, .8), new THREE.MeshStandardMaterial({ color: 0x15181d, metalness: .5, roughness: .5 }));
  frame.position.set(-(W / 2 + SD + 1 + ROWS * ROWD * .55), 1.6 + ROWS * ROWH + 13, -14); frame.rotation.y = Math.PI / 2;
  sc.position.set(.45, 0, 0); sc.rotation.y = 0; sc.position.set(0, 0, .45); frame.add(sc); scene.add(frame); }
function drawScreen(m, st) {
  const g = scrC.getContext('2d'); g.fillStyle = '#05080f'; g.fillRect(0, 0, 1024, 384);
  g.fillStyle = '#ffc857'; g.font = '900 54px "Big Shoulders Display", Impact, sans-serif'; g.textAlign = 'center'; g.fillText('AU SOCCER LEAGUE', 512, 70);
  g.fillStyle = '#fff'; g.font = '800 64px "Big Shoulders Display", Impact, sans-serif';
  g.textAlign = 'right'; g.fillText(m.home.name.toUpperCase(), 400, 200, 380); g.textAlign = 'left'; g.fillText(m.away.name.toUpperCase(), 624, 200, 380);
  g.textAlign = 'center'; g.fillStyle = '#ffc857'; g.font = '900 120px "Big Shoulders Display", Impact, sans-serif'; g.fillText(`${st.score[0]}-${st.score[1]}`, 512, 230);
  g.fillStyle = '#8a97ab'; g.font = '600 40px "IBM Plex Mono", monospace'; g.fillText(clockText(st), 512, 330);
  scrTex.needsUpdate = true;
}

/* ball */
const ballTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#f7f7f7'; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#16181d'; for (let i = 0; i < 12; i++) { const x = (i % 6) * 44 + (i > 5 ? 22 : 0), y = i > 5 ? 90 : 38; g.beginPath(); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; g.lineTo(x + 11 * Math.cos(a), y + 11 * Math.sin(a)); } g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const ballM = new THREE.Mesh(new THREE.SphereGeometry(.13, 24, 16), new THREE.MeshStandardMaterial({ map: ballTex, roughness: .35 }));
ballM.castShadow = true; scene.add(ballM);

/* post-processing */
if (HIGH()) {
  const rt = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), .22, .45, .92));
  composer.addPass(new OutputPass());
}
resize(); addEventListener('resize', resize);

/* ------------------------------------------------------------------ kits */
const hex = h => parseInt(h.slice(1), 16);
const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return c[0] * .299 + c[1] * .587 + c[2] * .114; };
const cdist = (a, b) => { const x = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16)), y = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16)); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
function kitOf(top) { const light = lum(top) > 150; return { top: hex(top), bottom: light ? 0x1b2540 : 0xf4f4f0, sock: hex(top), acc: light ? 0x1b2540 : 0xffffff, num: light ? 0x111111 : 0xffffff }; }
function gkKit(a, b) { const c = ['#ffc857', '#7b5cd6', '#c6ff00', '#00bcd4', '#ff80ab'].sort((x, y) => Math.min(cdist(y, a), cdist(y, b)) - Math.min(cdist(x, a), cdist(x, b))); return { top: hex(c[0]), bottom: 0x14161c, sock: hex(c[0]), acc: 0x14161c, num: 0x14161c }; }

/* ------------------------------------------------------------------ rounds, sims, mode */
const byRound = {}; D.matches.forEach((m, i) => { m.i = i; (byRound[m.round] = byRound[m.round] || []).push(m); });
const rounds = Object.keys(byRound).map(Number).sort((a, b) => a - b);
$('pick').innerHTML = rounds.map(r => `<option value="${r}">Round ${r}</option>`).join('');
const myTeam = (() => { try { const s = JSON.parse(localStorage.getItem('aul-session') || 'null'); return s && s.team; } catch (e) { return null; } })();
let RND = null, sims = [], view = 0, roundT = 0, ff = false, playing = true, speed = 1;

function abbr(n) { const w = String(n).trim().split(/\s+/); return (w.length >= 2 ? w.map(x => x[0]).join('') : n.slice(0, 3)).slice(0, 3).toUpperCase(); }
function clockText(st) {
  if (!st) return '00:00';
  if (st.phase === 'halftime') return 'HT'; if (st.phase === 'fulltime' || st.done) return 'FT';
  const m = Math.floor(st.clock), s = Math.floor((st.clock - m) * 60); return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
function setRound(r) {
  RND = r; sims = byRound[r].map((m, k) => {
    const sim = createSim(m, (kind, e) => onEvent(k, kind, e)); return sim; });
  view = Math.max(0, byRound[r].findIndex(m => myTeam && (m.home.name === myTeam || m.away.name === myTeam)));
  roundT = 0; $('pick').value = String(r); drawScores(); buildView();
}

/* ------------------------------------------------------------------ the 22 + referee */
let rigs = [], ref = null, rigByP = new Map(), rigByKey = new Map(), squadSide = 0;
const rigRoot = new THREE.Group(); scene.add(rigRoot);
// the same player always gets the same face, here and in the headshots (assets/heads)
function nameSeed(n) { let h = 2166136261; for (const ch of String(n)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function seeded(s) { return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function buildView() {
  rigRoot.clear(); rigByP.clear(); rigByKey.clear(); rigs = [];
  const sim = sims[view], m = sim.M, kh = kitOf(m.home.kit), ka = kitOf(m.away.kit), gk = gkKit(m.home.kit, m.away.kit);
  const r = seeded(m.seed);
  sim.P.forEach(p => {
    const isGk = p === p.team.gk, kit = isGk ? gk : (p.team.side === 0 ? kh : ka);
    const f = new Footballer(playerLook(seeded(nameSeed(p.name || p.short || String(p.num))), kit, p.num, isGk)); f.p = p; f.yaw = p.team.side === 0 ? Math.PI / 2 : -Math.PI / 2; f.prev = null;
    rigRoot.add(f.group); rigs.push(f); rigByP.set(p, f); rigByKey.set(pkey(p), f);
  });
  const dark = lum(m.home.kit) < 60 || lum(m.away.kit) < 60;
  ref = new Footballer(playerLook(r, dark ? { top: 0xb8e34a, bottom: 0x141518, sock: 0x141518, acc: 0x141518, num: 0x141518 } : { top: 0x141518, bottom: 0x141518, sock: 0x141518, acc: 0xb8e34a, num: 0xb8e34a }, 0, false));
  ref.x = 0; ref.z = 8; ref.yaw = 0; rigRoot.add(ref.group);
  $('hn').textContent = abbr(m.home.name); $('an').textContent = abbr(m.away.name);
  $('hk').style.background = m.home.kit; $('ak').style.background = m.away.kit;
  squadSide = myTeam && m.away.name === myTeam ? 1 : 0;
  drawSquad(); rebuildFeed(); drawScores();
  [...$('scores').children].forEach((li, k) => li.classList.toggle('on', k === view));
  resetAhead();
}
const W2 = W / 2, H2 = H / 2;

/* ------------------------------------------------------------------ motion-captured moves, timed with a look-ahead copy
   The match is deterministic, so a second copy of the viewed match runs LEAD seconds ahead. Its passes, shots and saves
   are queued, and each real player starts the move early enough that the foot meets the ball exactly when the ball
   leaves, and the keeper is at full stretch when the ball arrives. */
const LEAD = 1.1;
const STRIKE = { m_pass: .417, m_shot_r1: .717, m_shot_r2: .467, m_shot_l: .717 };     // seconds into each clip
const REACH = { m_dive_l: 1.833, m_dive_r: 1.767, m_catch_l: .733, m_catch_r: .4, m_save_low: .767 };
function pkey(p) { return p ? p.team.side + ':' + p.num : ''; }
let ahead = null, plan = [];
function resetAhead() {
  plan = []; let lastShot = null; const m = byRound[RND][view];
  ahead = null; ahead = createSim(m, (kind, e) => {
    if (!ahead) return; const t = ahead.st.t;
    if (kind === 'shot') {
      lastShot = { t, who: pkey(e.p) };
      if (e.onTarget) plan.push({ at: t + .4, kind: 'save', who: pkey(e.gk), sx: e.p.x, sy: e.p.y, tx: e.gk.ov ? e.gk.ov.x : e.gk.x, ty: e.y });
    } else if (kind === 'kick' && e.p) {
      const shot = lastShot && lastShot.who === pkey(e.p) && t - lastShot.t < .05;
      plan.push({ at: t, kind: shot ? 'shot' : 'pass', who: pkey(e.p), x1: e.x1, y1: e.y1, num: e.p.num, side: e.p.team.side });
    }
  });
}
function runPlan(now) {
  if (!ahead) return;
  ahead.advanceTo(now + LEAD, 60 * 60 * 5);
  const sim = sims[view];
  for (let i = 0; i < plan.length; i++) {
    const it = plan[i], f = rigByKey.get(it.who); if (!f) { plan.splice(i--, 1); continue; }
    let clip;
    if (it.kind === 'save') {
      const [tx, tz] = world(sim, it.tx, it.ty), gp = f.group.position, [sx, sz] = world(sim, it.sx, it.sy);
      const face = Math.atan2(sx - gp.x, sz - gp.z), lat = (tx - gp.x) * Math.cos(face) - (tz - gp.z) * Math.sin(face);   // + = keeper's left
      clip = Math.abs(lat) < .9 ? 'm_save_low' : Math.abs(lat) < 2.2 ? (lat > 0 ? 'm_catch_l' : 'm_catch_r') : (lat > 0 ? 'm_dive_l' : 'm_dive_r');
      const clipT = REACH[clip] - (it.at - now); if (clipT < 0) continue;
      plan.splice(i--, 1); if (clipT > REACH[clip] + .3) continue;
      f.aimYaw = face; f.aimT = 1.6; f.play(clip, undefined, .12, clipT);
      if (DBG) (window.__moves = window.__moves || []).push([clip, +now.toFixed(2), +clipT.toFixed(2)]);
    } else {
      const lefty = (it.num * 7 + it.side * 3) % 5 === 0;
      clip = it.kind === 'pass' ? 'm_pass' : lefty ? 'm_shot_l' : (Math.floor(it.at * 10) % 2 ? 'm_shot_r1' : 'm_shot_r2');
      const clipT = STRIKE[clip] - (it.at - now); if (clipT < 0) continue;
      plan.splice(i--, 1); if (clipT > STRIKE[clip] + .25) continue;
      const [tx, tz] = world(sim, it.x1, it.y1), gp = f.group.position;
      if (Math.hypot(tx - gp.x, tz - gp.z) > .5) { f.aimYaw = Math.atan2(tx - gp.x, tz - gp.z); f.aimT = (it.at - now) + .45; }
      f.play(clip, undefined, .14, clipT);
      if (DBG) (window.__moves = window.__moves || []).push([clip, +now.toFixed(2), +clipT.toFixed(2)]);
    }
  }
}
function angDiff(a, b) { return ((a - b + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; }
function world(sim, x, y) { return sim.flip ? [W2 - x, H2 - y] : [x - W2, y - H2]; }

/* ------------------------------------------------------------------ HUD: squad strip, feed, scores, bar */
function posLabels(team) {
  const out = new Map(); const by = { GK: [], DF: [], MF: [], FW: [] };
  team.players.forEach(p => (by[p.pos] || by.MF).push(p));
  for (const k of ['DF', 'MF', 'FW']) {
    const g = by[k].slice().sort((a, b) => a.by - b.by), L = { DF: 'D', MF: 'M', FW: 'F' }[k];
    g.forEach((p, i) => out.set(p, g.length === 1 ? L + ' (C)' : `${L} (${i === 0 ? (team.side ? 'R' : 'L') : i === g.length - 1 ? (team.side ? 'L' : 'R') : 'C'})`));
  }
  by.GK.forEach(p => out.set(p, 'GK')); return out;
}
function shirtSvg(fill, numCol, n) { return `<svg width="26" height="24" viewBox="0 0 26 24" aria-hidden="true"><path d="M8 1 3 4 0 10l4 2 2-3v14h14V9l2 3 4-2-3-6-5-3c-1 2-3 3-5 3S9 3 8 1z" fill="${fill}" stroke="rgba(0,0,0,.35)"/><text x="13" y="18" text-anchor="middle" font-size="9" font-weight="800" font-family="Inter,sans-serif" fill="${numCol}">${n}</text></svg>`; }
function drawSquad() {
  const sim = sims[view], m = sim.M, team = sim.T[squadSide], labels = posLabels(team), info = squadSide ? m.away : m.home;
  const kit = kitOf(info.kit), gk = gkKit(m.home.kit, m.away.kit), toHex = n => '#' + n.toString(16).padStart(6, '0');
  $('squad').innerHTML = `<div class="lead"><b style="font-family:'Big Shoulders Display';font-size:18px;text-transform:uppercase">${esc(info.name)}</b><span style="font:600 11px 'IBM Plex Mono';color:var(--muted)">${esc(info.form)}</span>
    <div style="display:flex;gap:4px"><button data-side="0" class="${squadSide ? '' : 'on'}">${esc(abbr(m.home.name))}</button><button data-side="1" class="${squadSide ? 'on' : ''}">${esc(abbr(m.away.name))}</button></div></div>` +
    team.players.map((p, k) => { const g = p === team.gk, kk = g ? gk : kit; return `<div class="c" data-k="${k}"><div class="ps">${labels.get(p)}</div>${p.id != null ? `<img class="hs" loading="lazy" alt="" src="../assets/heads/${p.id}.svg" style="border-color:${toHex(kk.top)}" onerror="this.replaceWith(document.createRange().createContextualFragment(this.dataset.s))" data-s='${shirtSvg(toHex(kk.top), toHex(kk.num), p.num).replace(/'/g, '&#39;')}'>` : shirtSvg(toHex(kk.top), toHex(kk.num), p.num)}<div class="nm">${esc(p.short)}</div></div>`; }).join('');
  $('squad').querySelectorAll('[data-side]').forEach(b => b.onclick = () => { squadSide = +b.dataset.side; drawSquad(); });
}
let lastBall = null;
function markSquad(owner) {
  if (owner === lastBall) return; lastBall = owner;
  const team = sims[view].T[squadSide];
  $('squad').querySelectorAll('.c').forEach((c, k) => c.classList.toggle('ball', team.players[k] === owner));
}
function feedItem(m) { return `<li class="${m.cls || ''}"><span class="m">${m.min}'</span>${esc(m.text)}</li>`; }
function rebuildFeed() { $('feed').innerHTML = sims[view].st.msgs.slice().reverse().map(feedItem).join(''); }
function drawScores() {
  $('scoresH').textContent = `Scores · Round ${RND}`;
  $('scores').innerHTML = sims.map((s, k) => `<li data-k="${k}" class="${k === view ? 'on' : ''}"><span class="a">${esc(s.M.home.name)}</span><span class="s" id="s${k}">${s.st.score[0]} – ${s.st.score[1]}</span><span>${esc(s.M.away.name)}</span><span class="mn" id="m${k}">${clockText(s.st)}</span></li>`).join('');
  $('scores').querySelectorAll('li').forEach(li => li.onclick = () => { view = +li.dataset.k; buildView(); });
}
let barT = 0;
function bar(text, goal) { const b = $('bar'); b.textContent = text; b.classList.toggle('goal', !!goal); barT = goal ? 5 : 0; }
const surname = p => p.short || p.name;

/* ------------------------------------------------------------------ events from the sims */
let celebrate = 0, camFocus = null;
function onEvent(k, kind, e) {
  if (ff) return;
  if (kind === 'goal') {
    const el = $('s' + k); if (el) { el.textContent = `${e.score[0]} – ${e.score[1]}`; el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 2500); }
  }
  if (k !== view) return;
  const sim = sims[view];
  if (kind === 'say') { $('feed').insertAdjacentHTML('afterbegin', feedItem(e)); if (!/^Kick-off|second half|^GOAL/.test(e.text) && barT <= 0) bar(e.text.replace(/\s*\(.*?\)/, '')); }
  else if (kind === 'kick') {
    const f = rigByP.get(e.p);
    if (f) {
      // the kicker strikes toward where the ball is going: mostly turned already, the rest over the swing
      const [tx, tz] = world(sim, e.x1, e.y1), gp = f.group.position;
      if (Math.hypot(tx - gp.x, tz - gp.z) > .5) { f.aimYaw = Math.atan2(tx - gp.x, tz - gp.z); f.aimT = .7; f.yaw += angDiff(f.aimYaw, f.yaw) * .75; f.group.rotation.y = f.yaw; }
      if (DBG) { const a = f.aimYaw, r = f; setTimeout(() => (window.__kickErr = window.__kickErr || []).push(Math.abs(angDiff(r.yaw, a)) * 180 / Math.PI), 300 / speed); }
    }
    const rc = e.to && e.to.team === e.p.team && rigByP.get(e.to); if (rc) rc.watchT = 2.2;   // receiver opens up to the ball
    if (barT <= 0 && e.to) bar(e.to.team === e.p.team ? (e.peak >= 2.5 ? `${surname(e.p)} plays it long to ${surname(e.to)}` : `${surname(e.p)} passes the ball`) : `${surname(e.to)} intercepts the pass`);
  } else if (kind === 'shot') {
    if (barT <= 0) bar(`${surname(e.p)} shoots!`);
  } else if (kind === 'goal') {
    $('sc').textContent = `${e.score[0]} – ${e.score[1]}`; $('sc').classList.remove('pop'); void $('sc').offsetWidth; $('sc').classList.add('pop');
    $('bannerT').textContent = `${e.minute}'  ${e.scorer.name || e.scorer.short} · ${e.team.name}`; $('banner').style.setProperty('--k', e.team.kit); $('banner').classList.add('show');
    bar(`GOAL! ${e.scorer.name || e.scorer.short} scores for ${e.team.name}`, true);
    crowdU.uExc.value = .9; celebrate = 4; camFocus = e.scorer;
    rigs.forEach(f => { if (f.p.team === e.team && f.p !== f.p.team.gk) f.celebrateRun = true; else if (f.p.team !== e.team) f.state = f.p === f.p.team.gk ? 'dejected' : 'dejected'; });
    const sr = rigByP.get(e.scorer); if (sr) sr.play(['m_cel1', 'm_cel2', 'm_cel3'][e.minute % 3], undefined, .2);
    drawScreen(sim.M, sim.st);
  } else if (kind === 'kickoff_after_goal') {
    $('banner').classList.remove('show'); camFocus = null;
    rigs.forEach(f => { f.celebrateRun = false; f.state = f.p === f.p.team.gk ? 'gk_ready' : null; });
  } else if (kind === 'half') { showCover('HALF-TIME', `${e.score[0]} – ${e.score[1]}`, 'Second half starts in a moment', 2.5); }
  else if (kind === 'full') { showCover('FULL-TIME', `${e.score[0]} – ${e.score[1]}`, `${sim.M.home.name} v ${sim.M.away.name}`, 9999); }
}
let coverT = 0;
function showCover(k, b, p, t) { $('coverK').textContent = k; $('coverB').textContent = b; $('coverP').textContent = p; $('meter').parentElement.style.display = 'none'; $('cover').classList.remove('hide'); coverT = t; }

/* ------------------------------------------------------------------ cameras */
let camMode = 'tv'; const camPos = new THREE.Vector3(0, 24, 62), camLook = new THREE.Vector3(), TV_POS = new THREE.Vector3(0, 23, 66);
document.querySelectorAll('#cams .btn').forEach(b => b.onclick = () => { camMode = b.dataset.c; document.querySelectorAll('#cams .btn').forEach(x => x.classList.toggle('on', x === b)); });
function updateCamera(dt, bx, bz) {
  let tp, tl;
  const f = camFocus && rigByP.get(camFocus);
  if (f && celebrate > 0) { tp = new THREE.Vector3(f.group.position.x * .9, 7, f.group.position.z + 16); tl = new THREE.Vector3(f.group.position.x, 1.1, f.group.position.z); }
  else if (camMode === 'high') { tp = new THREE.Vector3(bx * .5, 62, 46); tl = new THREE.Vector3(bx * .6, 0, bz * .3); }
  else if (camMode === 'near') { tp = new THREE.Vector3(bx - 2, 8.5, bz + 22); tl = new THREE.Vector3(bx, .8, bz); }
  else { tp = TV_POS; tl = new THREE.Vector3(bx * .92, 0, bz * .6 - 3); }
  const k = 1 - Math.exp(-dt * (f && celebrate > 0 ? 2.2 : 3.2));
  camPos.lerp(tp, k); camLook.lerp(tl, 1 - Math.exp(-dt * (camMode === 'tv' ? 2.2 : 3.2))); camera.position.copy(camPos); camera.lookAt(camLook);
  // zoom: the TV camera keeps about 40-55 m of pitch in frame, wider near the goals
  let want = baseFov;
  if (camMode === 'tv' && !(f && celebrate > 0)) {
    const dist = camPos.distanceTo(camLook), span = 44 + Math.max(0, Math.abs(bx) - 25) * .45;
    want = THREE.MathUtils.radToDeg(2 * Math.atan(span / 2 / camera.aspect / dist));
  }
  camera.fov += (want - camera.fov) * Math.min(1, dt * 1.5); camera.updateProjectionMatrix();
}

/* ------------------------------------------------------------------ per-frame update of the rigs */
const tagEl = document.createElement('div'); tagEl.className = 'tag'; stage.appendChild(tagEl);
const _v = new THREE.Vector3();
function updateRigs(dt) {
  const sim = sims[view], st = sim.st, b = sim.ball;
  const [bx, bz] = world(sim, b.x, b.y);
  for (const f of rigs) {
    const p = f.p, [x, z] = world(sim, p.x, p.y);
    const prev = f.prev || [x, z]; const vx = (x - prev[0]) / Math.max(dt, 1e-4), vz = (z - prev[1]) / Math.max(dt, 1e-4); f.prev = [x, z];
    const sp = Math.hypot(vx, vz); f.speed += ((dt > 0 ? Math.min(sp, 11) : 0) - f.speed) * Math.min(1, dt * 8);
    let want = f.yaw;
    f.moving = sp > (f.moving ? 1.4 : 2.4);
    let turn = 7;
    if (f.aimT > 0) { f.aimT -= dt; want = f.aimYaw; turn = 18; }                       // passing or shooting
    else if (f.watchT > 0 && !b.owner) { f.watchT -= dt; want = Math.atan2(bx - x, bz - z); turn = 9; }   // waiting for a pass
    else { f.watchT = 0; want = f.moving ? Math.atan2(vx, vz) : Math.atan2(bx - x, bz - z); }
    f.yaw += angDiff(want, f.yaw) * Math.min(1, dt * turn);
    f.group.position.set(x, 0, z); f.group.rotation.y = f.yaw;
    f.hasBall = b.owner === p;
    f.update(dt);
  }
  // referee trails the play
  const rx = THREE.MathUtils.clamp(bx - 6 * Math.sign(bx || 1), -40, 40), rz = THREE.MathUtils.clamp(bz + 10, -28, 28);
  const dx = rx - ref.x, dz = rz - ref.z, dd = Math.hypot(dx, dz), v = Math.min(6.5, dd * 1.2);
  if (dd > .3) { ref.x += dx / dd * v * dt; ref.z += dz / dd * v * dt; }
  ref.speed += ((dd > .3 ? v : 0) - ref.speed) * Math.min(1, dt * 6);
  const rw = Math.atan2(bx - ref.x, bz - ref.z); ref.yaw += (((rw - ref.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 5);
  ref.group.position.set(ref.x, 0, ref.z); ref.group.rotation.y = ref.yaw; ref.update(dt);
  // ball
  const prevB = ballM.position.clone(); ballM.position.set(bx, .13 + b.z, bz);
  const mv = _v.subVectors(ballM.position, prevB); mv.y = 0; const dist = mv.length();
  if (dist > 1e-4 && dist < 5) { const ax = new THREE.Vector3(mv.z, 0, -mv.x).normalize(); ballM.rotateOnWorldAxis(ax, dist / .13); }
  // tag over the ball carrier (or the scorer while celebrating)
  const who = celebrate > 0 && camFocus ? camFocus : (b.owner || (b.fl && b.fl.to) || null);
  markSquad(b.owner || null);
  if (who && rigByP.get(who)) {
    const g = rigByP.get(who).group.position; _v.set(g.x, 2.2, g.z).project(camera);
    if (_v.z < 1) { tagEl.style.display = ''; tagEl.style.left = ((_v.x + 1) / 2 * stage.clientWidth) + 'px'; tagEl.style.top = ((1 - _v.y) / 2 * stage.clientHeight) + 'px'; tagEl.textContent = who.name ? who.name.replace(/^(\S)\S*\s+/, '$1. ') : who.short; tagEl.style.setProperty('--k', who.team.kit); }
  } else tagEl.style.display = 'none';
  return [bx, bz];
}

/* ------------------------------------------------------------------ controls */
$('fs').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else (stage.requestFullscreen || stage.webkitRequestFullscreen || (() => {})).call(stage); };
document.addEventListener('fullscreenchange', () => setTimeout(resize, 50));
$('pick').onchange = e => { setRound(+e.target.value); playing = true; };
$('restart').onclick = () => { setRound(RND); playing = true; $('play').innerHTML = '&#10073;&#10073; Pause'; };
$('play').onclick = () => { playing = !playing; $('play').innerHTML = playing ? '&#10073;&#10073; Pause' : '&#9654; Play'; };
document.querySelectorAll('#speeds .btn').forEach(b => b.onclick = () => { speed = +b.dataset.s; document.querySelectorAll('#speeds .btn').forEach(x => x.classList.toggle('on', x === b)); });

/* ------------------------------------------------------------------ boot + loop */
let last = 0, scrTick = 0;
function frame(ts) {
  const real = last ? Math.min(.1, (ts - last) / 1000) : 0; last = ts;
  const target = Math.max(0, roundT + (playing ? real * speed : 0));
  const before = sims[view].st.t, jump = target - before > .6;
  if (jump) ff = true;
  sims.forEach(s => s.advanceTo(target, 60 * 60 * 5));
  runPlan(target);
  if (jump) { ff = false; rebuildFeed(); const st = sims[view].st; $('sc').textContent = `${st.score[0]} – ${st.score[1]}`; drawScores(); rigs.forEach(f => f.prev = null); }
  roundT = target;
  const simDt = Math.max(0, sims[view].st.t - before);
  const [bx, bz] = updateRigs(jump ? real : simDt);
  if (celebrate > 0) celebrate -= real; crowdU.uExc.value += (.12 - crowdU.uExc.value) * Math.min(1, real * .35); crowdU.uT.value += real;
  if (barT > 0) barT -= real;
  if (coverT > 0) { coverT -= real; if (coverT <= 0) $('cover').classList.add('hide'); }
  const bo = (ts / 1000 * .012) % 1; boardTexes.forEach(t => t.offset.x = bo);
  updateCamera(real, bx, bz);
  const st = sims[view].st; $('clk').textContent = clockText(st);
  if (++scrTick % 30 === 0) { drawScreen(sims[view].M, st); sims.forEach((s, k) => { const m = $('m' + k); if (m) m.textContent = clockText(s.st); const sc = $('s' + k); if (sc && !sc.classList.contains('flash')) sc.textContent = `${s.st.score[0]} – ${s.st.score[1]}`; }); }
  if (composer) composer.render(); else renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
(async () => {
  let loaded = false;
  for (let attempt = 1; attempt <= 3 && !loaded; attempt++) {   // retry a dropped download before giving up
    try { await loadPlayers(p => { $('meter').style.width = Math.round(p * 100) + '%'; }); loaded = true; }
    catch (e) { console.error(e); if (attempt < 3) { $('coverP').textContent = 'Slow connection, trying again…'; await new Promise(r => setTimeout(r, 1500 * attempt)); } }
  }
  if (!loaded) { $('coverP').textContent = 'Could not load the 3D players. Check your connection and reload.'; return; }
  const want = rounds[rounds.length - 1];
  setRound(want);
  $('cover').classList.add('hide'); bar('Kick-off');
  drawScreen(sims[view].M, sims[view].st);
  requestAnimationFrame(frame);
})();
window.__bc = { get sims() { return sims; }, get view() { return view; }, renderer, scene, camera, set speed(v) { if (DBG) speed = v; }, set playing(v) { if (DBG) playing = v; } };
