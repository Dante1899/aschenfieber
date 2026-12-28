// Katze: das animierte Modell aus dem „Animal Pack Vol. 2“ von Quaternius (CC0) für das Spiel aufbereiten.
// Die Vorlage ist kantig und ohne Texturkoordinaten: hier werden die Punkte verschmolzen, das Netz zweimal unterteilt und geglättet (die Knochengewichte
// werden mitgeführt), glatte Normalen gerechnet und Texturkoordinaten für das Fellbild angelegt. Knochen und Bewegungen bleiben unverändert.
// Aufruf: node tools/katze.mjs <cat.glb aus FBX2glTF> [Ausgabe]
import path from 'path'; import { fileURLToPath } from 'url';
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { prune } from '@gltf-transform/functions';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), src = process.argv[2], out = process.argv[3] || path.join(root, 'web/assets/p_cat.glb');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(src), R = doc.getRoot(), mesh = R.listMeshes()[0], buf = R.listBuffers()[0];
// alle Teilnetze in ein gemeinsames Netz: Punkte nach Lage verschmelzen, je Dreieck das Material merken
let V = [], T = []; const key = new Map(), mats = mesh.listPrimitives().map(p => p.getMaterial());
mesh.listPrimitives().forEach((p, mi) => { const P = p.getAttribute('POSITION'), J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0'), I = p.getIndices(), n = I ? I.getCount() : P.getCount(), id = [];
  for (let i = 0; i < P.getCount(); i++) { const e = P.getElement(i, []), k = e.map(v => Math.round(v * 1e5)).join(','); let v = key.get(k); if (v === undefined) { const j = J.getElement(i, []), w = W.getElement(i, []), sk = new Map(); for (let q = 0; q < 4; q++) if (w[q] > 0) sk.set(j[q], (sk.get(j[q]) || 0) + w[q]); v = V.length; V.push({ p: e, sk }); key.set(k, v); } id.push(v); }
  for (let i = 0; i < n; i += 3) { const a = id[I ? I.getScalar(i) : i], b = id[I ? I.getScalar(i + 1) : i + 1], c = id[I ? I.getScalar(i + 2) : i + 2]; if (a !== b && b !== c && a !== c) T.push([a, b, c, mi]); } });
console.log('Vorlage:', V.length, 'Punkte,', T.length, 'Dreiecke');
const mix = (a, b) => { const m = new Map(); for (const [j, w] of a) m.set(j, w / 2); for (const [j, w] of b) m.set(j, (m.get(j) || 0) + w / 2); return m; };
function subdivide(beta) {
  const n0 = V.length, mid = new Map(), nb = V.map(() => new Set()), T2 = [];
  const m = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; let v = mid.get(k); if (v === undefined) { v = V.length; V.push({ p: V[a].p.map((x, i) => (x + V[b].p[i]) / 2), sk: mix(V[a].sk, V[b].sk) }); mid.set(k, v); nb[a].add(b); nb[b].add(a); } return v; };
  for (const [a, b, c, mi] of T) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); T2.push([a, ab, ca, mi], [ab, b, bc, mi], [ca, bc, c, mi], [ab, bc, ca, mi]); }
  // alte Punkte zum Mittel ihrer Nachbarn ziehen: rundet die Kanten ab (Näherung der Loop-Unterteilung)
  const np = []; for (let i = 0; i < n0; i++) { const s = [0, 0, 0]; for (const j of nb[i]) for (let q = 0; q < 3; q++) s[q] += V[j].p[q] / nb[i].size; np.push(V[i].p.map((x, q) => x * (1 - beta) + s[q] * beta)); }
  for (let i = 0; i < n0; i++) V[i].p = np[i]; T = T2;
}
subdivide(0.32); subdivide(0.22);
// glatte Normalen über das ganze Netz
const N = V.map(() => [0, 0, 0]); for (const [a, b, c] of T) { const A = V[a].p, B = V[b].p, C = V[c].p, u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const i of [a, b, c]) for (let q = 0; q < 3; q++) N[i][q] += n[q]; }
for (const n of N) { const l = Math.hypot(...n) || 1; for (let q = 0; q < 3; q++) n[q] /= l; }
const lo = [0, 1, 2].map(q => Math.min(...V.map(v => v.p[q]))), hi = [0, 1, 2].map(q => Math.max(...V.map(v => v.p[q]))), ax = [0, 1, 2].sort((a, b) => (hi[b] - lo[b]) - (hi[a] - lo[a])); // längste Achse = Körperlänge, zweitlängste = Höhe
console.log('Maße der Vorlage:', lo.map(v => +v.toFixed(4)), hi.map(v => +v.toFixed(4)), 'Achsen', ax);
// zurück in ein Teilnetz je Material
const prims = mesh.listPrimitives(); prims.forEach((p, mi) => { const idx = [], map = new Map(), P = [], Nn = [], U = [], J = [], W = [];
  for (const t of T) { if (t[3] !== mi) continue; for (let q = 0; q < 3; q++) { let i = map.get(t[q]); if (i === undefined) { i = map.size; map.set(t[q], i); const v = V[t[q]]; P.push(...v.p); Nn.push(...N[t[q]]);
      U.push((v.p[ax[0]] - lo[ax[0]]) / (hi[ax[0]] - lo[ax[0]]) * 3, (v.p[ax[1]] - lo[ax[1]]) / (hi[ax[0]] - lo[ax[0]]) * 3); // Fell läuft der Länge nach
      const s = [...v.sk].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = s.reduce((a, e) => a + e[1], 0) || 1; for (let k = 0; k < 4; k++) { J.push(s[k] ? s[k][0] : 0); W.push(s[k] ? s[k][1] / sum : 0); } } idx.push(i); } }
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
  p.setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(Nn))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(U))).setAttribute('JOINTS_0', acc('VEC4', new Uint16Array(J))).setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(W))).setIndices(acc('SCALAR', new Uint16Array(idx)));
  console.log('Teilnetz', mats[mi].getName(), idx.length / 3, 'Dreiecke,', map.size, 'Punkte'); });
for (const a of R.listAnimations()) a.setName(a.getName().replace(/^.*\|/, '').toLowerCase());
// keepAttributes: die Texturkoordinaten bleiben, auch wenn die Vorlage kein Bild trägt
await doc.transform(prune({ keepAttributes: true })); await io.write(out, doc); console.log('geschrieben:', out);
