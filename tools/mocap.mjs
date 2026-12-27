// Überträgt aufgenommene Bewegungen (Microsoft Rocketbox, MIT) auf das Bewegungsgerüst der Gegner und schreibt web/js/mocap.js.
// Je Bild und Gelenk entsteht die Drehung, die das Gerüst haben müsste, damit die Figur die aufgenommene Haltung einnimmt
// (dieselbe Rechnung wie in skinned.js, nur rückwärts). Dazu Hüftlage, Schrittweite und die Zeitpunkte, an denen ein Fuß aufsetzt.
//   node tools/mocap.mjs <Ordner mit den aus FBX umgewandelten GLB-Dateien>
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

const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64'), out = {};
for (const [id, [file, maxS]] of Object.entries(CLIPS)) {
  const doc = await io.read(path.join(src, file + '.glb')), an = doc.getRoot().listAnimations()[0], tracks = new Map(); let dur = 0, mo = null;
  for (const ch of an.listChannels()) { const s = ch.getSampler(), n = nm(ch.getTargetNode().getName()), tp = ch.getTargetPath(), time = s.getInput().getArray(), val = s.getOutput().getArray(); dur = Math.max(dur, time[time.length - 1]);
    if (n === 'MotionExtractionHelper' && tp === 'translation') mo = { time, val }; if (tp !== 'rotation' && tp !== 'translation') continue; if (!tracks.has(n)) tracks.set(n, {}); tracks.get(n)[tp] = { time, val, n: tp === 'rotation' ? 4 : 3 }; }
  if (maxS) dur = Math.min(dur, maxS);
  const frames = Math.round(dur * FPS), keys = Object.keys(KEYS), q = new Int16Array(frames * keys.length * 4), hip = new Float32Array(frames * 3), feet = new Float32Array(frames * 4), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const sample = (tr, t) => { const { time, val, n } = tr; let i = 0; while (i < time.length - 2 && time[i + 1] <= t) i++; const u = Math.min(1, Math.max(0, (t - time[i]) / Math.max(1e-6, time[i + 1] - time[i])));
    if (n === 4) { qa.fromArray(val, i * 4); qb.fromArray(val, (i + 1) * 4); return qa.slerp(qb, u).toArray(); } return [0, 1, 2].map(j => val[i * 3 + j] + (val[(i + 1) * 3 + j] - val[i * 3 + j]) * u); };
  const D = keys.map(() => []);
  for (let f = 0; f < frames; f++) { const t = f / FPS;
    pose((name) => { const tr = tracks.get(name); if (!tr) return null; return [tr.translation ? sample(tr.translation, t) : null, tr.rotation ? sample(tr.rotation, t) : null]; });
    keys.forEach((k, j) => D[j].push(Q[B(KEYS[k][0])].clone().multiply(ref[k])));
    const lt = P[B('L_Thigh')], rt = P[B('R_Thigh')], lf = P[B('L_Foot')], rf = P[B('R_Foot')]; hip.set([(lt.x + rt.x) / 2, (lt.y + rt.y) / 2, (lt.z + rt.z) / 2], f * 3); feet.set([rf.y, rf.z - (lt.z + rt.z) / 2, lf.y, lf.z - (lt.z + rt.z) / 2], f * 4); }
  // Schleife schließen: den Unterschied zwischen Ende und Anfang über die letzten Bilder verteilen
  const close = Math.min(Math.round(frames * 0.25), 10); let gap = 0;
  keys.forEach((k, j) => { const a = D[j], first = a[0], last = a[frames - 1]; gap = Math.max(gap, 2 * Math.acos(Math.min(1, Math.abs(first.dot(last))))); for (let i = 0; i < close; i++) { const f = frames - close + i, u = (i + 1) / (close + 1); a[f].slerp(tq.copy(a[f]).slerp(first, 1), u * u * (3 - 2 * u)); } });
  for (let c = 0; c < 3; c++) { const d = hip[c] - hip[(frames - 1) * 3 + c]; for (let i = 0; i < close; i++) { const u = (i + 1) / (close + 1); hip[(frames - close + i) * 3 + c] += d * u * u * (3 - 2 * u); } }
  keys.forEach((k, j) => D[j].forEach((v, f) => { q.set([v.x, v.y, v.z, v.w].map(x => Math.round(x * 32767)), (f * keys.length + j) * 4); }));
  // Hüfte: seitlich und längs um den Mittelwert, Höhe als Anteil der Ruhehöhe
  let mx = 0, mz = 0; for (let f = 0; f < frames; f++) { mx += hip[f * 3]; mz += hip[f * 3 + 2]; } mx /= frames; mz /= frames;
  const h16 = new Int16Array(frames * 3); for (let f = 0; f < frames; f++) h16.set([(hip[f * 3] - mx) * 10000, hip[f * 3 + 1] / hipRest * 10000, (hip[f * 3 + 2] - mz) * 10000].map(Math.round), f * 3);
  // Aufsetzen: ein Fuß kommt aus der Luft wieder an den Boden (mit Abstand zwischen den Schwellen, damit nichts flattert)
  const steps = [];
  for (const s of [0, 1]) { let lo = 1e9; for (let f = 0; f < frames; f++) lo = Math.min(lo, feet[f * 4 + s * 2]); let up = feet[(frames - 1) * 4 + s * 2] > lo + 0.05;
    for (let f = 0; f < frames; f++) { const y = feet[f * 4 + s * 2]; if (up && y < lo + 0.025) { steps.push(+(f / frames).toFixed(3)); up = false; } else if (!up && y > lo + 0.05) up = true; } }
  // Weg je Durchlauf: was die Aufnahme tatsächlich zurücklegt (aus dem Bewegungshelfer der Vorlage)
  const moved = mo ? Math.hypot(mo.val[(mo.time.length - 1) * 3] - mo.val[0], mo.val[(mo.time.length - 1) * 3 + 1] - mo.val[1], mo.val[(mo.time.length - 1) * 3 + 2] - mo.val[2]) : 0, stride = moved * (frames / FPS) / Math.max(1e-3, mo ? mo.time[mo.time.length - 1] : 1);
  out[id] = { n: frames, d: +(frames / FPS).toFixed(3), stride: +stride.toFixed(3), steps: steps.sort((a, b) => a - b), q: b64(q), hip: b64(h16) };
  console.log(id.padEnd(6), file.padEnd(18), `${frames} Bilder`, `Lücke ${(gap * 57.3).toFixed(1)}°`, `Weg je Durchlauf ${stride.toFixed(2)} m`, `Tempo ${(stride / (frames / FPS)).toFixed(2)} m/s`, `Hüfte ${(Math.min(...Array.from(h16).filter((_, i) => i % 3 === 1)) / 1e4).toFixed(3)}–${(Math.max(...Array.from(h16).filter((_, i) => i % 3 === 1)) / 1e4).toFixed(3)}`, 'Aufsetzen', steps.join(' '));
}
const js = `// Erzeugt von tools/mocap.mjs – nicht von Hand ändern. Aufgenommene Bewegungen aus Microsoft Rocketbox (MIT-Lizenz), siehe assets/LIZENZEN.md.\n// q: je Bild und Gelenk eine Drehung (vier Werte, ×32767); hip: Hüfte seitlich, Höhe (Anteil der Ruhehöhe), längs (×10000)\nexport const MOCAP_KEYS = ${JSON.stringify(Object.keys(KEYS))};\nexport const MOCAP = ${JSON.stringify(out)};\n`;
fs.writeFileSync(path.join(root, 'web', 'js', 'mocap.js'), js); console.log('web/js/mocap.js', (js.length / 1024).toFixed(0) + ' KB');
