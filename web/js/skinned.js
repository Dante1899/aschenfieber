// Figuren aus Dateien (Microsoft Rocketbox, MIT-Lizenz) statt berechneter Körper.
// Das Skelett der Figur wird jedes Bild vom unsichtbaren Bewegungsgerüst des Gegners (anatomy.js / enemies.js) geführt:
// Gang, Trefferreaktionen, Angriffe und Tod bleiben dieselben, nur der sichtbare Körper ist ein anderer.
// Fehlt ein Modell oder lädt es nicht, erscheint der berechnete Körper.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { G, pick, clamp, rand } from './state.js';
import { sever, holeMat, holeState, HOLES } from './anatomy.js';
import { MOCAP, MOCAP_KEYS } from './mocap.js';

// ---------- Aufgenommene Bewegungen ----------
// Die Aufnahmen liegen als Drehungen der Gerüstgelenke vor (tools/mocap.mjs). Sie werden über die berechnete Haltung geblendet:
// voll beim Gehen und Stehen, gar nicht bei Angriff, Treffer, Sturz und Tod – dort führt weiter das Gerüst.
const CLIPS = {}, NK = MOCAP_KEYS.length, MQ = MOCAP_KEYS.map(() => new THREE.Quaternion()), MQI = MOCAP_KEYS.map(() => new THREE.Quaternion()), QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), MH = new THREE.Vector3(), MHI = new THREE.Vector3();
// Gewicht je Gelenk: 0 Rumpf und Beine, 1 rechter Arm, 2 linker Arm, 3 Kopf
const MGROUP = MOCAP_KEYS.map(k => k === 'S0' || k === 'E0' ? 1 : k === 'S1' || k === 'E1' ? 2 : k === 'N' ? 3 : 0);
export function mocapClip(id) {
  let c = CLIPS[id]; if (c) return c; const m = MOCAP[id]; if (!m) return null;
  const dec = (t) => { const b = atob(t), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return new Int16Array(a.buffer); };
  return (CLIPS[id] = { n: m.n, d: m.d, stride: m.stride, steps: m.steps, one: !!m.one, ev: m.ev || 0, arm: m.arm || 0, q: dec(m.q), hip: dec(m.hip) });
}
// Haltung eines Clips. ph: Anteil des Durchlaufs (Schleifen laufen um, einmalige Abläufe bleiben am Ende stehen); mir: seitenverkehrt
function mocapSample(c, ph, out, hip, mir = false) {
  const f = c.one ? Math.min(Math.max(ph, 0), 1) * (c.n - 1) : (((ph % 1) + 1) % 1) * c.n, i0 = Math.min(Math.floor(f), c.n - 1), i1 = c.one ? Math.min(i0 + 1, c.n - 1) : (i0 + 1) % c.n, u = f - Math.floor(f), q = c.q, h = c.hip, k = 1 / 32767;
  for (let j = 0; j < NK; j++) { const a = (i0 * NK + j) * 4, b = (i1 * NK + j) * 4; QA.set(q[a] * k, q[a + 1] * k, q[a + 2] * k, q[a + 3] * k); QB.set(q[b] * k, q[b + 1] * k, q[b + 2] * k, q[b + 3] * k); const o = out[mir ? MSWAP[j] : j].copy(QA).slerp(QB, u).normalize(); if (mir) o.set(o.x, -o.y, -o.z, o.w); }
  hip.set(h[i0 * 3] + (h[i1 * 3] - h[i0 * 3]) * u, h[i0 * 3 + 1] + (h[i1 * 3 + 1] - h[i0 * 3 + 1]) * u, h[i0 * 3 + 2] + (h[i1 * 3 + 2] - h[i0 * 3 + 2]) * u).multiplyScalar(1e-4); if (mir) hip.x = -hip.x;
}
// Spiegelpartner je Gelenk (rechts ↔ links) und Gewicht für Abläufe, die nur den Oberkörper führen (Angriffe)
const MSWAP = MOCAP_KEYS.map(k => { const m = /^([SELKF])([01])$/.exec(k); return m ? MOCAP_KEYS.indexOf(m[1] + (1 - +m[2])) : MOCAP_KEYS.indexOf(k); });
const MUP = MOCAP_KEYS.map(k => k[0] === 'S' || k[0] === 'E' ? 1 : k === 'T' ? 0.8 : k === 'N' ? 0.6 : k === 'H' ? 0.2 : 0);
const QT = new THREE.Quaternion(), QTI = new THREE.Quaternion(), EU = new THREE.Euler(), V4 = new THREE.Vector3();

// Welche Figuren ein Gegnertyp tragen kann
export const SKINS = { shambler: ['scrubs', 'doctor', 'nurse', 'patient'], runner: ['runner'], spitter: ['spitter'], brute: ['brute'] };
const MODELS = new Map();
const DOWN = new THREE.Vector3(0, -1, 0), V = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4();
// Geführte Knochen: wovon sie ihre Drehung bekommen und (bei Gliedmaßen) welches Gelenk in der Ruhelage senkrecht darunter liegt
const DRIVEN = {
  Pelvis: ['H'], Spine: ['H'], Spine1: ['HT'], Spine2: ['T'], Neck: ['TN'], Head: ['N'], L_Clavicle: ['T'], R_Clavicle: ['T'],
  L_UpperArm: ['S1', 'L_Forearm'], L_Forearm: ['E1', 'L_Hand'], R_UpperArm: ['S0', 'R_Forearm'], R_Forearm: ['E0', 'R_Hand'],
  L_Thigh: ['L1', 'L_Calf'], L_Calf: ['K1', 'L_Foot'], L_Foot: ['F1'], R_Thigh: ['L0', 'R_Calf'], R_Calf: ['K0', 'R_Foot'], R_Foot: ['F0'],
};

async function bytes(name) {
  const emb = globalThis.__ASSETS && globalThis.__ASSETS[name]; // in der App liegen die Modelle eingebettet vor
  if (emb) { const s = atob(emb), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a.buffer; }
  const r = await fetch(new URL(`../assets/${name}.glb`, import.meta.url)); if (!r.ok) throw new Error(name + ': ' + r.status); return r.arrayBuffer();
}

// Lädt eine GLB-Datei aus web/assets (oder aus dem eingebetteten Vorrat der App)
export async function loadGLB(name) { return new GLTFLoader().parseAsync(await bytes(name), ''); }

// Vorlage aus einer geladenen Figur: Knochenkette, Ruhelagen, Maße
function prepare(name, gltf) {
  const scene = gltf.scene; scene.updateMatrixWorld(true);
  const B = (n) => scene.getObjectByName('Bip01_' + n), wq = (o) => o.getWorldQuaternion(new THREE.Quaternion()), wp = (o) => o.getWorldPosition(new THREE.Vector3());
  for (const n in DRIVEN) if (!B(n)) throw new Error(name + ': Knochen fehlt: ' + n);
  const need = new Set(); for (const n in DRIVEN) for (let o = B(n); o && o !== scene; o = o.parent) need.add(o);
  const chain = []; scene.traverse(o => { if (need.has(o)) chain.push(o); });
  const T = { name, scene, chain: chain.map(o => o.name), parent: chain.map(o => chain.indexOf(o.parent)), drive: [], ref: [], mats: {} };
  chain.forEach((o, i) => {
    const key = o.name.replace('Bip01_', ''), d = DRIVEN[key]; T.drive[i] = d ? d[0] : null; if (!d) { T.ref[i] = null; return; }
    const q = wq(o); if (d[1]) q.premultiply(new THREE.Quaternion().setFromUnitVectors(wp(B(d[1])).sub(wp(o)).normalize(), DOWN)); T.ref[i] = q;
  });
  const th = wp(B('L_Thigh')), ca = wp(B('L_Calf')), fo = wp(B('L_Foot')), pel = B('Pelvis'), mid = th.clone().add(wp(B('R_Thigh'))).multiplyScalar(0.5); T.hipRest = mid.y;
  T.la = th.distanceTo(ca); T.lb = ca.distanceTo(fo); T.ak = fo.y; T.hipX = Math.abs(th.x);
  T.upper = wp(B('L_UpperArm')).distanceTo(wp(B('L_Forearm'))); T.fore = wp(B('L_Forearm')).distanceTo(wp(B('L_Hand')));
  T.pelOff = mid.sub(wp(pel)).applyQuaternion(wq(pel).invert()); T.pelParent = chain.indexOf(pel.parent); T.pelIndex = chain.indexOf(pel); T.ppPos = wp(pel.parent);
  T.headUp = wp(B('Head')).y + 0.1; T.headY = wp(B('Head')).y; T.top = new THREE.Box3().setFromObject(scene).max.y;
  T.neckLen = wp(B('Head')).y - wp(B('Neck')).y;
  // Vom Knochen in den Raum der unverformten Figur (dort sitzen Wunden und Löcher im Shader)
  let mesh = null; scene.traverse(o => { if (o.isSkinnedMesh) { mesh = mesh || o; T.mats[o.material.name] = o.material; o.material.side = THREE.FrontSide; } });
  T.bind = {}; mesh.skeleton.bones.forEach((b, i) => { T.bind[b.name] = mesh.skeleton.boneInverses[i].clone().invert(); });
  T.jaw = !!B('MJaw');
  return T;
}

let loading = null;
// Lädt alle Figuren. Fehlschläge sind kein Abbruch: der betreffende Typ behält seinen berechneten Körper.
export function loadModels(onProgress) {
  if (loading) return loading;
  const names = [...new Set([...Object.values(SKINS).flat(), 'hero'])], loader = new GLTFLoader(); let done = 0;
  loading = Promise.all(names.map(async (n) => {
    try { MODELS.set(n, prepare(n, await loader.parseAsync(await bytes(n), ''))); } catch (err) { console.warn('Modell nicht geladen:', n, err && err.message); }
    if (onProgress) onProgress(++done / names.length);
  })).then(() => MODELS.size);
  return loading;
}
export const modelCount = () => MODELS.size;
export const hasModel = (n) => MODELS.has(n);

// Hängt eine Figur an den Gegner. Liefert false, wenn es für den Typ keine gibt.
export function attachSkin(e, name) {
  const list = (SKINS[e.type] || []).filter(n => MODELS.has(n)), nm = name && MODELS.has(name) ? name : pick(list), T = MODELS.get(nm); if (!T) return false;
  const obj = cloneSkinned(T.scene), sh = !!G.q.shadows, H = holeState();
  { const u = H.up.setFromMatrixPosition(T.bind.Bip01_Head).sub(V.setFromMatrixPosition(T.bind.Bip01_Pelvis)), ax = Math.abs(u.x), ay = Math.abs(u.y), az = Math.abs(u.z); u.set(ax > ay && ax > az ? Math.sign(u.x) : 0, ay >= ax && ay >= az ? Math.sign(u.y) : 0, az > ax && az > ay ? Math.sign(u.z) : 0); } // welche Achse der unverformten Figur nach oben zeigt
  const mats = {};
  obj.traverse(o => {
    if (!o.isSkinnedMesh) return; const mn = o.material.name;
    if (mn === 'body' || mn === 'head') o.material = mats[mn] || (mats[mn] = holeMat(T.mats[mn], H));
    o.castShadow = sh; o.receiveShadow = true; o.frustumCulled = false;
  });
  e.body.traverse(o => { if (o.isMesh) o.visible = false; }); // das Bewegungsgerüst bleibt, seine Körperteile verschwinden
  e.body.add(obj); const wide = e.type === 'brute' ? 1.22 : 1; if (wide > 1) obj.scale.set(wide, 1, 1.15); // der Koloss ist breiter und massiger als die Vorlage
  const nodes = T.chain.map(n => obj.getObjectByName(n)), sock = {};
  nodes.forEach((o, i) => { if (!T.ref[i]) return; const s = new THREE.Object3D(); s.quaternion.copy(T.ref[i]).invert(); o.add(s); sock[T.chain[i].replace('Bip01_', '')] = s; });
  const sk = e.sk = { T, name: nm, obj, nodes, sock, wq: nodes.map(() => new THREE.Quaternion()), d: {}, pelPos: T.ppPos, mats, jaw: T.jaw ? obj.getObjectByName('Bip01_MJaw') : null };
  for (const k of ['H', 'T', 'N', 'HT', 'TN', 'S0', 'S1', 'E0', 'E1', 'L0', 'L1', 'K0', 'K1', 'F0', 'F1']) sk.d[k] = new THREE.Quaternion();
  if (sk.jaw) sk.jaw0 = sk.jaw.quaternion.clone();
  e.hole = H; e.LA = T.la; e.LB = T.lb; e.LM = T.la + T.lb; e.AK = T.ak; e.hipY = T.ak + e.LM - 0.02;
  for (const l of e.legs) l.lg.position.x = l.s * T.hipX * wide;
  // Waffe aus der Hand des Gerüsts in die Hand der Figur
  if (e.weapon) { const a = e.weapon.arm, o = e.weapon.obj; sock[(a.s > 0 ? 'L' : 'R') + '_Forearm'].add(o); o.position.set(-a.s * 0.025, -(T.fore + 0.085), 0.03); o.traverse(c => { if (c.isMesh) c.visible = true; }); }
  for (const a of e.arms) if (a.lost && !a.extra) skinCut(e, 'arm', a.s);
  if (e.belly) for (const b of e.belly) { sock.Spine1.add(b); b.visible = true; b.position.y -= 0.3; b.position.z += 0.03; b.scale.multiplyScalar(0.82); }
  return true;
}

// Bewegungsgerüst → Knochen. Jeder geführte Knochen bekommt die Drehung seines Gerüstgelenks, bezogen auf seine Ruhelage.
export function updateSkin(e) {
  const sk = e.sk, T = sk.T, d = sk.d, n = sk.nodes, wq = sk.wq;
  d.H.copy(e.hips.quaternion); d.T.multiplyQuaternions(d.H, e.torso.quaternion); d.N.multiplyQuaternions(d.T, e.neck.quaternion);
  for (const a of e.arms) { if (a.extra) continue; const i = a.s > 0 ? 1 : 0; d['S' + i].multiplyQuaternions(d.T, a.shd.quaternion); d['E' + i].multiplyQuaternions(d['S' + i], a.el.quaternion); }
  for (const l of e.legs) { const i = l.s > 0 ? 1 : 0; d['L' + i].multiplyQuaternions(d.H, l.lg.quaternion); d['K' + i].multiplyQuaternions(d['L' + i], l.kn.quaternion); d['F' + i].multiplyQuaternions(d['K' + i], l.foot.quaternion); }
  // Aufgenommene Bewegung darüberblenden (Gehen und Stehen)
  const mo = e.mo, hipP = V3.copy(e.hips.position);
  if (mo && (e.dead || e.crawl)) { mo.w *= 0.8; mo.wa[0] *= 0.8; mo.wa[1] *= 0.8; } // im Sturz und beim Kriechen übernimmt das Gerüst, ohne Sprung
  if (mo && mo.w > 0.004 && !globalThis.__noMocap) {
    const c = mocapClip(mo.c), ci = mo.a < 0.995 ? mocapClip(mo.i) : null; mocapSample(c, mo.ph, MQ, MH);
    if (ci) { mocapSample(ci, mo.ip, MQI, MHI); for (let j = 0; j < NK; j++) MQ[j].copy(MQI[j].slerp(MQ[j], mo.a)); MH.copy(MHI.lerp(MH, mo.a)); }
    for (let j = 0; j < NK; j++) { const g = MGROUP[j], w = g === 0 ? mo.w : g === 3 ? mo.w * 0.45 : mo.wa[g - 1]; if (w > 0.004) d[MOCAP_KEYS[j]].slerp(MQ[j], w); }
    MH.y *= T.hipRest; MH.y = Math.min(MH.y, e.hips.position.y + 0.06); hipP.lerp(MH, mo.w);
  }
  // Einmaliger Ablauf darüber: Angriff (nur Oberkörper), Stolpern, Sturz. Ganzkörper-Abläufe gelten im aufrechten Rahmen der Figur:
  // kippt das Gerüst im Sturz seine Wurzel, wird diese Neigung herausgerechnet, damit die Aufnahme nicht doppelt fällt.
  const o = mo && mo.o;
  if (o && o.w > 0.004 && !globalThis.__noMocap) {
    const c = mocapClip(o.c); mocapSample(c, o.t, MQ, MH, o.mir); MH.y *= T.hipRest;
    if (o.up) { for (let j = 0; j < NK; j++) { const w = o.w * MUP[j]; if (w > 0.004) d[MOCAP_KEYS[j]].slerp(MQ[j], w); } }
    else { QT.setFromEuler(EU.set(e.root.rotation.x, 0, e.root.rotation.z, 'YXZ')); QTI.copy(QT).invert();
      for (let j = 0; j < NK; j++) d[MOCAP_KEYS[j]].slerp(QB.copy(QTI).multiply(MQ[j]), o.w);
      if (o.pull > 0) { V4.copy(e.hips.position).applyQuaternion(QT); MH.x += (V4.x - MH.x) * o.pull; MH.z += (V4.z - MH.z) * o.pull; } // zum Aufschlag hin dorthin, wo das Gerüst liegen wird
      MH.y -= e.root.position.y; hipP.lerp(MH.applyQuaternion(QTI), o.w); }
  }
  d.HT.copy(d.H).slerp(d.T, 0.5); d.TN.copy(d.T).slerp(d.N, 0.5);
  for (let i = 0; i < n.length; i++) {
    const p = T.parent[i], k = T.drive[i];
    if (!k) { if (p < 0) wq[i].copy(n[i].quaternion); else wq[i].multiplyQuaternions(wq[p], n[i].quaternion); continue; }
    wq[i].multiplyQuaternions(d[k], T.ref[i]);
    if (p < 0) n[i].quaternion.copy(wq[i]); else n[i].quaternion.copy(wq[p]).invert().multiply(wq[i]);
  }
  // Becken so setzen, dass die Hüftgelenke dort liegen, wo das Gerüst sie hat
  const pi = T.pelIndex, pp = T.pelParent;
  V.copy(T.pelOff).applyQuaternion(wq[pi]); V2.copy(hipP).sub(V).sub(sk.pelPos); n[pi].position.copy(V2.applyQuaternion(Q.copy(wq[pp]).invert()));
  if (sk.jaw) { const open = e.dead ? 0.3 : 0.1 + 0.12 * Math.sin(G.time * 1.7 + e.ph) + (e.atk > 0 ? 0.3 : 0) + (e.doom > 0 ? 0.25 : 0); sk.jaw.quaternion.copy(sk.jaw0).multiply(Q.setFromAxisAngle(JAW, Math.max(0, open))); }
}
const JAW = new THREE.Vector3(0, 0, 1);

// Mitte des Kopfes im Weltraum (für die Trefferzone)
export function skinHead(e, out) { const h = e.sk.sock.Head; return out.set(0, 0.1, 0.02).applyMatrix4(h.matrixWorld); }

// Abtrennen: Die Knochen des Körperteils schrumpfen auf das Gelenk, dort sitzt ein Stumpf. Liefert den Stumpf; out bekommt die Stelle im Raum.
//   head   Kopf ab            skull  Schädeldecke weg (Schnitt im Shader)      torso  Oberkörper weg (Schnitt über dem Becken)
//   arm    lv: hand | elbow | shoulder                                         leg    lv: knee | hip
export function skinCut(e, part, s, lv, out) {
  const sk = e.sk, T = sk.T, side = s > 0 ? 'L' : 'R', B = (n) => sk.obj.getObjectByName('Bip01_' + n), H = e.hole;
  const gone = (n) => { const b = B(n); if (out) { e.root.updateWorldMatrix(true, true); b.getWorldPosition(out); } b.scale.setScalar(0.001); return b; };
  const hide = () => sk.obj.traverse(o => { if (o.isSkinnedMesh && o.material.name !== 'body' && o.material.name !== 'head') o.visible = false; }); // Haare, Stethoskop
  // Schnittebene im Raum der unverformten Figur: Punkt und Richtung im Sockel eines Knochens angeben
  const plane = (i, key, py, nx, nz) => { const so = sk.sock[key], bind = T.bind[so.parent.name]; V.set(0, py, 0).applyQuaternion(so.quaternion).applyMatrix4(bind); V2.set(nx, 1, nz).normalize().applyQuaternion(so.quaternion).transformDirection(bind); H.C[i].set(V2.x, V2.y, V2.z, V.dot(V2)); };
  // Stumpf an einem Gelenk, das an einem anderen Knochen hängt (Schulter, Hüfte): Stelle des Gelenks in dessen Sockel umrechnen
  const joint = (key, bone, k, rz) => { const h = new THREE.Object3D(); e.root.updateWorldMatrix(true, true); B(bone).getWorldPosition(V); sk.sock[key].worldToLocal(V); h.position.copy(V); h.rotation.z = rz; sk.sock[key].add(h); return sever(h, 0, k); };
  if (part === 'head') { gone('Head'); return sever(sk.sock.Neck, T.neckLen * 0.5, 1.05, true); }
  if (part === 'skull') { if (out) skinHead(e, out); plane(0, 'Head', rand(0.085, 0.125), rand(-0.45, 0.45), rand(-0.5, 0.3)); hide(); if (sk.jaw) sk.jaw = null; return sk.sock.Head; }
  if (part === 'torso') { if (out) { e.root.updateWorldMatrix(true, true); sk.sock.Spine2.getWorldPosition(out); } plane(1, 'Spine1', rand(-0.06, 0.02), rand(-0.3, 0.3), rand(-0.25, 0.25)); hide(); return sever(sk.sock.Spine, 0.12, 2.6, true); }
  if (part === 'arm') {
    if (lv === 'hand') { gone(side + '_Hand'); return sever(sk.sock[side + '_Forearm'], -T.fore + 0.015, 0.7); }
    if (lv === 'shoulder') { const st = joint('Spine2', side + '_UpperArm', 1.05, s * Math.PI / 2); gone(side + '_UpperArm'); return st; }
    gone(side + '_Forearm'); return sever(sk.sock[side + '_UpperArm'], -T.upper + 0.02, 0.95);
  }
  if (lv === 'hip') { const st = joint('Pelvis', side + '_Thigh', 1.55, 0); gone(side + '_Thigh'); return st; }
  gone(side + '_Calf'); return sever(sk.sock[side + '_Thigh'], -T.la + 0.02, 1.25);
}

// Wunde oder Durchschuss: Schusslinie in den Raum der unverformten Figur bringen. Der Shader färbt (Wunde) oder schneidet aus (Loch).
// rad in Metern. hole: durchgehendes Loch im Rumpf. Liefert true, wenn etwas entstanden ist.
export function skinWound(e, point, dir, zone, rad, hole) {
  const sk = e.sk, H = e.hole; if (!e.root.visible) return false;
  e.root.updateWorldMatrix(true, true);
  let key = 'Spine1', lx = 0.1, lz = 0.03, y0 = -0.16, y1 = 0.36;
  if (zone === 'head') { if (e.headless) return false; key = 'Head'; lx = 0.03; lz = 0.03; y0 = 0; y1 = 0.2; }
  else if (zone === 'leg') { V.copy(point); sk.sock.Pelvis.worldToLocal(V); key = (V.x > 0 ? 'L' : 'R') + '_Thigh'; lx = 0.02; lz = 0.02; y0 = -(sk.T.la + sk.T.lb); y1 = -0.03; }
  const s = sk.sock[key], bone = s.parent;
  V.copy(point); s.worldToLocal(V); V2.copy(point).add(dir); s.worldToLocal(V2); V2.sub(V);
  const hz = Math.hypot(V2.x, V2.z); V2.y = clamp(V2.y, -0.5 * hz, 0.5 * hz); if (V2.lengthSq() < 1e-9) return false; V2.normalize();
  V.addScaledVector(V2, -(V.x * V2.x + V.z * V2.z) / Math.max(V2.x * V2.x + V2.z * V2.z, 1e-4)); // auf die Körperachse ziehen: die Linie trifft sicher Fleisch
  if (hole) { lx = 0.085; y0 = -0.1; y1 = 0.3; }
  V.x = clamp(V.x, -lx, lx); V.z = clamp(V.z, -lz, lz); V.y = clamp(V.y, y0, y1);
  const bind = sk.T.bind[bone.name]; V.applyQuaternion(s.quaternion).applyMatrix4(bind); V2.applyQuaternion(s.quaternion).transformDirection(bind);
  const r = rad / e.body.scale.x;
  let i;
  if (hole) {
    for (i = 0; i < H.n; i++) { const a = H.A[i], ax = a.x - V.x, ay = a.y - V.y, az = a.z - V.z; if (ax * ax + ay * ay + az * az < (Math.max(a.w, r) * 1.3) ** 2) { a.w = Math.min(Math.max(a.w, r) * 1.12, 0.11); return true; } } // gleiche Stelle: reißt weiter auf
    if (H.n < 4) i = H.n++; else { i = 0; for (let j = 1; j < 4; j++) if (H.A[j].w < H.A[i].w) i = j; if (H.A[i].w >= r) return false; }
  } else { i = 4 + (H.w++ % (HOLES - 4)); }
  H.A[i].set(V.x, V.y, V.z, r); H.D[i].set(V2.x, V2.y, V2.z, hole ? 1 : 0);
  return true;
}

// Alte Wunden beim Erscheinen: jeder ist anders zugerichtet
export function skinScars(e) {
  const n = 1 + Math.floor(rand(3)), p = new THREE.Vector3(), d = new THREE.Vector3();
  e.root.updateWorldMatrix(true, true);
  for (let i = 0; i < n; i++) {
    const a = rand(6.28), leg = Math.random() < 0.3; d.set(-Math.sin(a), 0, -Math.cos(a));
    p.set(e.pos.x + Math.sin(a) * 0.5 + rand(-0.1, 0.1), (leg ? rand(0.3, 0.75) : rand(1.0, 1.4)) * e.body.scale.y, e.pos.z + Math.cos(a) * 0.5 + rand(-0.1, 0.1));
    skinWound(e, p, d, leg ? 'leg' : 'body', rand(0.045, 0.085), false);
  }
}
