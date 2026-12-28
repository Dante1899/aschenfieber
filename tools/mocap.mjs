// Überträgt aufgenommene Bewegungen (Microsoft Rocketbox, MIT) auf das Bewegungsgerüst der Gegner und schreibt web/js/mocap.js.
// Je Bild und Gelenk entsteht die Drehung, die das Gerüst haben müsste, damit die Figur die aufgenommene Haltung einnimmt
// (dieselbe Rechnung wie in skinned.js, nur rückwärts). Dazu Hüftlage, Schrittweite und die Zeitpunkte, an denen ein Fuß aufsetzt.
//   node tools/mocap.mjs <Ordner mit den aus FBX umgewandelten GLB-Dateien> [Ordner mit den BVH-Dateien der CMU-Sammlung]
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import * as THREE from 'three';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), src = path.resolve(process.argv[2] || '.'), io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
// Kurzname im Spiel → Datei, höchstens so viele Sekunden
const CLIPS = { wb_m: ['m_walk_bruised'], wd_m: ['m_walk_drunk'], wi_f: ['f_walk_injured'], wb_f: ['f_walk_bruised'], wd_f: ['f_walk_drunk'], ws_m: ['m_walk_slow_01'], ri_m: ['m_run_injured'], ri_f: ['f_run_injured'],
  wn_m: ['m_walk_neutral'], rn_m: ['m_run_neutral'], id_1: ['m_idle_drunk_01', 9], id_2: ['m_idle_drunk_02', 9], id_3: ['f_idle_drunk_01', 9] };
// Gelenk des Gerüsts → Knochen, dessen Lage es bestimmt, und (bei Gliedmaßen) das Gelenk, das in der Ruhelage senkrecht darunter liegt
const KEYS = { H: ['Pelvis'], T: ['Spine2'], N: ['Head'], S0: ['R_UpperArm', 'R_Forearm'], S1: ['L_UpperArm', 'L_Forearm'], E0: ['R_Forearm', 'R_Hand'], E1: ['L_Forearm', 'L_Hand'],
  L0: ['R_Thigh', 'R_Calf'], L1: ['L_Thigh', 'L_Calf'], K0: ['R_Calf', 'R_Foot'], K1: ['L_Calf', 'L_Foot'], F0: ['R_Foot'], F1: ['L_Foot'] };
const FPS = 30, DOWN = new THREE.Vector3(0, -1, 0), nm = (s) => s.replace(/ /g, '_');

// Figur in Ruhelage: Knoten, Eltern, Ruhewerte
const av = await io.read(path.join(root, 'web', 'assets', 'scrubs.glb')), nodes = [], index = new Map();
const walk = (n, p) => { const i = nodes.length; nodes.push({ name: nm(n.getName()), p, t: n.getTranslation(), r: n.getRotation(), s: n.getScale() }); index.set(nm(n.getName()), i); n.listChildren().forEach(c => walk(c, i)); };
av.getRoot().listScenes()[0].listChildren().forEach(c => walk(c, -1));
const M = nodes.map(() => new THREE.Matrix4()), Q = nodes.map(() => new THREE.Quaternion()), P = nodes.map(() => new THREE.Vector3()), m = new THREE.Matrix4(), tv = new THREE.Vector3(), tq = new THREE.Quaternion(), ts = new THREE.Vector3();
// Weltlage aller Knoten; get(i) liefert für einen Knoten [Verschiebung, Drehung] oder nichts (dann Ruhelage)
function pose(get) {
  nodes.forEach((n, i) => { const g = get && get(n.name); tv.fromArray(g && g[0] || n.t); tq.fromArray(g && g[1] || n.r).normalize(); ts.fromArray(n.s); m.compose(tv, tq, ts);
    if (n.p < 0) { M[i].copy(m); Q[i].copy(tq); } else { M[i].multiplyMatrices(M[n.p], m); Q[i].multiplyQuaternions(Q[n.p], tq); } P[i].setFromMatrixPosition(M[i]); });
}
const B = (n) => { const i = index.get('Bip01_' + n); if (i === undefined) throw new Error('Knochen fehlt: ' + n); return i; };
pose(null);
const ref = {}; for (const k in KEYS) { const [b, c] = KEYS[k], q = Q[B(b)].clone(); if (c) q.premultiply(new THREE.Quaternion().setFromUnitVectors(P[B(c)].clone().sub(P[B(b)]).normalize(), DOWN)); ref[k] = q.invert(); }
const hipRest = (P[B('L_Thigh')].y + P[B('R_Thigh')].y) / 2, fwdAxis = 'z';
console.log('Hüfthöhe in Ruhe', hipRest.toFixed(3));

const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64'), out = {}, keys = Object.keys(KEYS);
// Gemeinsamer Abschluss: Schleife schließen (oder nicht, bei einmaligen Abläufen), Werte packen, Auftritte suchen
function finish(id, file, frames, D, hip, feet, { stride = 0, one = false, rest = hipRest, extra = {} } = {}) {
  const q = new Int16Array(frames * keys.length * 4); let gap = 0;
  if (!one) { // den Unterschied zwischen Ende und Anfang über die letzten Bilder verteilen
    const close = Math.min(Math.round(frames * 0.25), 10);
    keys.forEach((k, j) => { const a = D[j], first = a[0], last = a[frames - 1]; gap = Math.max(gap, 2 * Math.acos(Math.min(1, Math.abs(first.dot(last))))); for (let i = 0; i < close; i++) { const f = frames - close + i, u = (i + 1) / (close + 1); a[f].slerp(tq.copy(a[f]).slerp(first, 1), u * u * (3 - 2 * u)); } });
    for (let c = 0; c < 3; c++) { const d = hip[c] - hip[(frames - 1) * 3 + c]; for (let i = 0; i < close; i++) { const u = (i + 1) / (close + 1); hip[(frames - close + i) * 3 + c] += d * u * u * (3 - 2 * u); } }
  }
  keys.forEach((k, j) => D[j].forEach((v, f) => { if (f && v.dot(D[j][f - 1]) < 0) v.set(-v.x, -v.y, -v.z, -v.w); q.set([v.x, v.y, v.z, v.w].map(x => Math.round(x * 32767)), (f * keys.length + j) * 4); }));
  // Hüfte: seitlich und längs um den Mittelwert (einmalige Abläufe: ab dem ersten Bild), Höhe als Anteil der Ruhehöhe
  let mx = 0, mz = 0; for (let f = 0; f < frames; f++) { mx += hip[f * 3]; mz += hip[f * 3 + 2]; } mx /= frames; mz /= frames; if (one) { mx = hip[0]; mz = hip[2]; }
  const h16 = new Int16Array(frames * 3); for (let f = 0; f < frames; f++) h16.set([(hip[f * 3] - mx) * 10000, hip[f * 3 + 1] / rest * 10000, (hip[f * 3 + 2] - mz) * 10000].map(Math.round), f * 3);
  // Aufsetzen: ein Fuß kommt aus der Luft wieder an den Boden (mit Abstand zwischen den Schwellen, damit nichts flattert)
  const steps = [];
  if (!one) for (const s of [0, 1]) { let lo = 1e9; for (let f = 0; f < frames; f++) lo = Math.min(lo, feet[f * 4 + s * 2]); let up = feet[(frames - 1) * 4 + s * 2] > lo + 0.05;
    for (let f = 0; f < frames; f++) { const y = feet[f * 4 + s * 2]; if (up && y < lo + 0.025) { steps.push(+(f / frames).toFixed(3)); up = false; } else if (!up && y > lo + 0.05) up = true; } }
  out[id] = Object.assign({ n: frames, d: +(frames / FPS).toFixed(3), stride: +stride.toFixed(3), steps: steps.sort((a, b) => a - b), q: b64(q), hip: b64(h16) }, one ? { one: 1 } : {}, extra);
  console.log(id.padEnd(6), file.padEnd(18), `${frames} Bilder`, one ? 'einmalig ' + JSON.stringify(extra) : `Lücke ${(gap * 57.3).toFixed(1)}°  Weg je Durchlauf ${stride.toFixed(2)} m  Tempo ${(stride / (frames / FPS)).toFixed(2)} m/s`, `Hüfte ${(Math.min(...Array.from(h16).filter((_, i) => i % 3 === 1)) / 1e4).toFixed(2)}–${(Math.max(...Array.from(h16).filter((_, i) => i % 3 === 1)) / 1e4).toFixed(2)}`, one ? '' : 'Aufsetzen ' + steps.join(' '));
}

for (const [id, [file, maxS]] of Object.entries(CLIPS)) {
  const doc = await io.read(path.join(src, file + '.glb')), an = doc.getRoot().listAnimations()[0], tracks = new Map(); let dur = 0, mo = null;
  for (const ch of an.listChannels()) { const s = ch.getSampler(), n = nm(ch.getTargetNode().getName()), tp = ch.getTargetPath(), time = s.getInput().getArray(), val = s.getOutput().getArray(); dur = Math.max(dur, time[time.length - 1]);
    if (n === 'MotionExtractionHelper' && tp === 'translation') mo = { time, val }; if (tp !== 'rotation' && tp !== 'translation') continue; if (!tracks.has(n)) tracks.set(n, {}); tracks.get(n)[tp] = { time, val, n: tp === 'rotation' ? 4 : 3 }; }
  if (maxS) dur = Math.min(dur, maxS);
  const frames = Math.round(dur * FPS), hip = new Float32Array(frames * 3), feet = new Float32Array(frames * 4), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const sample = (tr, t) => { const { time, val, n } = tr; let i = 0; while (i < time.length - 2 && time[i + 1] <= t) i++; const u = Math.min(1, Math.max(0, (t - time[i]) / Math.max(1e-6, time[i + 1] - time[i])));
    if (n === 4) { qa.fromArray(val, i * 4); qb.fromArray(val, (i + 1) * 4); return qa.slerp(qb, u).toArray(); } return [0, 1, 2].map(j => val[i * 3 + j] + (val[(i + 1) * 3 + j] - val[i * 3 + j]) * u); };
  const D = keys.map(() => []);
  for (let f = 0; f < frames; f++) { const t = f / FPS;
    pose((name) => { const tr = tracks.get(name); if (!tr) return null; return [tr.translation ? sample(tr.translation, t) : null, tr.rotation ? sample(tr.rotation, t) : null]; });
    keys.forEach((k, j) => D[j].push(Q[B(KEYS[k][0])].clone().multiply(ref[k])));
    const lt = P[B('L_Thigh')], rt = P[B('R_Thigh')], lf = P[B('L_Foot')], rf = P[B('R_Foot')]; hip.set([(lt.x + rt.x) / 2, (lt.y + rt.y) / 2, (lt.z + rt.z) / 2], f * 3); feet.set([rf.y, rf.z - (lt.z + rt.z) / 2, lf.y, lf.z - (lt.z + rt.z) / 2], f * 4); }
  const moved = mo ? Math.hypot(mo.val[(mo.time.length - 1) * 3] - mo.val[0], mo.val[(mo.time.length - 1) * 3 + 1] - mo.val[1], mo.val[(mo.time.length - 1) * 3 + 2] - mo.val[2]) : 0;
  finish(id, file, frames, D, hip, feet, { stride: moved * (frames / FPS) / Math.max(1e-3, mo ? mo.time[mo.time.length - 1] : 1) });
}

// ---- Zweite Quelle: CMU Graphics Lab Motion Capture Database (BVH-Fassung von B. Hahne, frei nutzbar) ----
// Zombie-, Mumien- und Hinkgänge als Schleifen; Schläge, Stolpern und Stürze als einmalige Abläufe [Datei, Beginn, Ende in Sekunden].
const cmu = process.argv[3] ? path.resolve(process.argv[3]) : null;
const LOOPS = { zw_1: '104_41', zw_2: '20_08', zw_3: '91_05', zw_5: '104_03', lp_1: '77_19' };
const ONES = { at_1: ['76_01', 5.9, 7.3, 'hit'], at_2: ['76_05', 0.7, 2.1, 'hit'], at_3: ['76_05', 3.3, 4.7, 'hit'], st_1: ['22_12', 0.1, 1.9, 'place'], fl_b: ['90_18', 0.5, 1.9, 'fall'] };
const BK = { H: ['Hips'], T: ['Spine1'], N: ['Head'], S0: ['RightArm', 'RightForeArm'], S1: ['LeftArm', 'LeftForeArm'], E0: ['RightForeArm', 'RightHand'], E1: ['LeftForeArm', 'LeftHand'],
  L0: ['RightUpLeg', 'RightLeg'], L1: ['LeftUpLeg', 'LeftLeg'], K0: ['RightLeg', 'RightFoot'], K1: ['LeftLeg', 'LeftFoot'], F0: ['RightFoot'], F1: ['LeftFoot'] };
function readBvh(file) {
  const L = fs.readFileSync(file, 'utf8').split('\n'), J = [], stack = []; let i = 0, pend = -1;
  for (; !L[i].trim().startsWith('MOTION'); i++) { const t = L[i].trim().split(/\s+/);
    if (t[0] === 'ROOT' || t[0] === 'JOINT') { J.push({ name: t[1], p: stack.length ? stack[stack.length - 1] : -1, off: [0, 0, 0], ch: [], end: null }); pend = J.length - 1; }
    else if (t[0] === 'End') pend = -2; else if (t[0] === '{') stack.push(pend); else if (t[0] === '}') stack.pop();
    else if (t[0] === 'OFFSET') { const o = t.slice(1, 4).map(Number); if (pend >= 0) J[pend].off = o; else J[stack[stack.length - 2]].end = o; }
    else if (t[0] === 'CHANNELS') J[pend].ch = t.slice(2); }
  const n = +L[i + 1].trim().split(/\s+/)[1], ft = +L[i + 2].trim().split(/\s+/)[2], rows = []; for (let k = 0; k < n; k++) { const l = L[i + 3 + k]; if (l && l.trim()) rows.push(Float32Array.from(l.trim().split(/\s+/), Number)); }
  return { J, rows, ft, idx: Object.fromEntries(J.map((j, k) => [j.name, k])) };
}
const AX = { X: new THREE.Vector3(1, 0, 0), Y: new THREE.Vector3(0, 1, 0), Z: new THREE.Vector3(0, 0, 1) }, RAD = Math.PI / 180;
// Weltlage aller Gelenke für eine Zeile (oder die Nulllage); zwischen zwei Zeilen wird gemischt
function bvhPose(b, t, R, P) {
  const f = t === null ? 0 : Math.min(b.rows.length - 1.001, Math.max(0, t / b.ft)), i0 = Math.floor(f), u = f - i0, r0 = b.rows[i0], r1 = b.rows[Math.min(b.rows.length - 1, i0 + 1)], qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), ql = new THREE.Quaternion(); let k = 0;
  b.J.forEach((j, n) => { const pos = new THREE.Vector3().fromArray(j.off); qa.identity(); qb.identity();
    for (const c of j.ch) { if (t !== null) { if (c.endsWith('position')) pos['xyz'['XYZ'.indexOf(c[0])]] = r0[k] + (r1[k] - r0[k]) * u; else { qa.multiply(ql.setFromAxisAngle(AX[c[0]], r0[k] * RAD)); qb.multiply(ql.setFromAxisAngle(AX[c[0]], r1[k] * RAD)); } } k++; }
    qa.slerp(qb, u); if (j.p < 0) { R[n].copy(qa); P[n].copy(pos); } else { R[n].multiplyQuaternions(R[j.p], qa); P[n].copy(pos).applyQuaternion(R[j.p]).add(P[j.p]); } });
}
if (cmu) {
  const cache = {}, load = (f) => cache[f] || (cache[f] = readBvh(path.join(cmu, f + '.bvh')));
  const prep = (b) => { if (b.R) return b; b.R = b.J.map(() => new THREE.Quaternion()); b.P = b.J.map(() => new THREE.Vector3()); bvhPose(b, null, b.R, b.P); const I = b.idx;
    let ground = 1e9; b.J.forEach((j, n) => { ground = Math.min(ground, b.P[n].y + (j.end ? j.end[1] : 0)); }); b.rest = (b.P[I.LeftUpLeg].y + b.P[I.RightUpLeg].y) / 2 - ground; b.sc = hipRest / b.rest; b.ground = ground;
    b.al = {}; for (const k in BK) { const [a, c] = BK[k]; b.al[k] = c ? new THREE.Quaternion().setFromUnitVectors(DOWN, b.P[I[c]].clone().sub(b.P[I[a]]).normalize()) : new THREE.Quaternion(); } return b; };
  // Bilder eines Abschnitts: Gelenkdrehungen (noch mit Blickrichtung der Aufnahme), Hüfte, Füße, Hände – alles in Metern
  const grab = (b, t0, t1) => { const n = Math.round((t1 - t0) * FPS), I = b.idx, fr = [];
    for (let f = 0; f < n; f++) { bvhPose(b, t0 + f / FPS, b.R, b.P); const hp = b.P[I.LeftUpLeg].clone().add(b.P[I.RightUpLeg]).multiplyScalar(0.5); // der Boden der Aufnahme liegt bei 0
      fr.push({ q: keys.map(k => b.R[I[BK[k][0]]].clone().multiply(b.al[k])), hip: hp.multiplyScalar(b.sc), fw: new THREE.Vector3(0, 0, 1).applyQuaternion(b.R[I.Hips]),
        pts: ['RightFoot', 'LeftFoot', 'RightHand', 'LeftHand', 'Head'].map(nm2 => b.P[I[nm2]].clone().multiplyScalar(b.sc)) }); } return fr; };
  const wrap = (a) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); // Betrag eines Winkels, auf ±180° gebracht
  const yawQ = (x, z) => new THREE.Quaternion().setFromAxisAngle(AX.Y, -Math.atan2(x, z));
  const emit = (id, file, fr, Y, opt) => { const n = fr.length, D = keys.map((k, j) => fr.map(F => Y.clone().multiply(F.q[j]))), hip = new Float32Array(n * 3), feet = new Float32Array(n * 4), v = new THREE.Vector3();
    fr.forEach((F, f) => { v.copy(F.hip).applyQuaternion(Y); hip.set([v.x, v.y, v.z], f * 3); const z0 = v.z; const r = v.copy(F.pts[0]).applyQuaternion(Y), ry = r.y, rz = r.z - z0; const l = v.copy(F.pts[1]).applyQuaternion(Y); feet.set([ry, rz, l.y, l.z - z0], f * 4); });
    if (opt.detrend) for (const c of [0, 2]) { const a = hip[c], e = hip[(n - 1) * 3 + c]; for (let f = 0; f < n; f++) hip[f * 3 + c] -= a + (e - a) * f / (n - 1); }
    finish(id, file, n, D, hip, feet, opt); };
  for (const [id, file] of Object.entries(LOOPS)) { const b = prep(load(file)), dur = b.rows.length * b.ft, fr = grab(b, 0.3, dur - 0.1), n = fr.length;
    // Merkmale je Bild: Füße, Hände und Kopf relativ zur Hüfte, in Blickrichtung gedreht; daraus der beste Anfang und die beste Länge eines Doppelschritts
    const feat = fr.map(F => { const Y = yawQ(F.fw.x, F.fw.z); return F.pts.flatMap(p => p.clone().sub(F.hip).applyQuaternion(Y).toArray()); }), dist = (a, c) => { let s = 0; for (let k = 0; k < a.length; k++) s += (a[k] - c[k]) ** 2; return s; };
    let best = null; const all = []; // nur Abschnitte, in denen die Figur wirklich vorankommt
    for (let L = 24; L <= Math.min(110, n - 4); L++) for (let i = 1; i + L + 1 < n; i++) { const tx = fr[i + L].hip.x - fr[i].hip.x, tz = fr[i + L].hip.z - fr[i].hip.z; if (Math.hypot(tx, tz) < 0.45 || wrap(Math.atan2(fr[i].fw.x, fr[i].fw.z) - Math.atan2(tx, tz)) > 0.45 || wrap(Math.atan2(fr[i].fw.x, fr[i].fw.z) - Math.atan2(fr[i + L].fw.x, fr[i + L].fw.z)) > 0.2) continue; const c = dist(feat[i], feat[i + L]) + dist(feat[i + 1], feat[i + L + 1]) + dist(feat[i - 1], feat[i + L - 1]); all.push([c, i, L]); if (!best || c < best[0]) best = [c, i, L]; }
    let pickd = best; for (const a of all) if (a[0] <= best[0] * 1.6 + 0.004 && a[2] < pickd[2] * 0.7) pickd = a; // die kürzeste gute Schleife: ein Doppelschritt, nicht zwei
    const [cost, i0, L] = pickd, seg = fr.slice(i0, i0 + L), dx = seg[L - 1].hip.x - seg[0].hip.x, dz = seg[L - 1].hip.z - seg[0].hip.z, Y = yawQ(dx, dz), stride = Math.hypot(dx, dz) * L / (L - 1);
    const face = seg.reduce((s, F) => s + wrap(Math.atan2(F.fw.x, F.fw.z) - Math.atan2(dx, dz)), 0) / L;
    console.log(`  ${id}: Schleife ab ${(0.3 + i0 / FPS).toFixed(2)} s, ${L} Bilder, Abweichung ${cost.toFixed(4)}, Blick gegen Laufrichtung ${(face * 57.3).toFixed(0)}°`);
    emit(id, file, seg, Y, { stride, detrend: true, rest: hipRest }); }
  for (const [id, [file, t0, t1, kind]] of Object.entries(ONES)) { const b = prep(load(file)), fr = grab(b, t0, t1), n = fr.length, Y = yawQ(fr[0].fw.x, fr[0].fw.z), extra = {}, v = new THREE.Vector3();
    if (kind === 'hit') { let m = -1e9; fr.forEach((F, f) => { for (const h of [2, 3]) { const z = v.copy(F.pts[h]).sub(F.hip).applyQuaternion(Y).z; if (z > m) { m = z; extra.ev = +(f / n).toFixed(3); extra.arm = h - 2; } } }); }
    if (kind === 'fall') { extra.ev = 1; for (let f = 0; f < n; f++) if (fr[f].hip.y < hipRest * 0.3) { extra.ev = +(f / n).toFixed(3); break; } const E = v.copy(fr[n - 1].hip).sub(fr[0].hip).applyQuaternion(Y); extra.end = [+E.x.toFixed(2), +E.z.toFixed(2)];
      // Gestürzt wurde auf eine Matte: die Liegehöhe der Aufnahme (rund 25 cm) wird auf die eines Körpers am Boden gebracht
      const lie = fr[n - 1].hip.y, floor = 0.11; for (const F of fr) F.hip.y = F.hip.y > hipRest ? hipRest + (F.hip.y - hipRest) * 0.25 : Math.max(floor * 0.9, floor + (F.hip.y - lie) * (hipRest - floor) / (hipRest - lie)); } // ein Sprung der Vorlage wird zum kurzen Aufbäumen
    emit(id, file, fr, Y, { one: true, detrend: kind === 'place', rest: hipRest, extra }); }
}
const js = `// Erzeugt von tools/mocap.mjs – nicht von Hand ändern. Aufgenommene Bewegungen aus Microsoft Rocketbox (MIT-Lizenz) und der CMU Graphics Lab Motion Capture Database, siehe assets/LIZENZEN.md.\n// q: je Bild und Gelenk eine Drehung (vier Werte, ×32767); hip: Hüfte seitlich, Höhe (Anteil der Ruhehöhe), längs (×10000)\nexport const MOCAP_KEYS = ${JSON.stringify(Object.keys(KEYS))};\nexport const MOCAP = ${JSON.stringify(out)};\n`;
fs.writeFileSync(path.join(root, 'web', 'js', 'mocap.js'), js); console.log('web/js/mocap.js', (js.length / 1024).toFixed(0) + ' KB');
