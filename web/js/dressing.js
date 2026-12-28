// Ausstattung der Schauplätze: Möbel, Wanddetails, Schmutz, Pflanzen und alles, was sich in der Umgebung von selbst bewegt
// (Ratten, Krähen, Fliegen, Tropfwasser, Dampf, Funken, schwingende Ketten und Kabel, Gras im Wind).
// Die Karten bleiben unverändert: Die Ausstattung wird je Schauplatz automatisch an Wänden, auf Böden und unter Decken verteilt.
// Feste Teile werden je Material und Kartenabschnitt zu einem einzigen Netz verschmolzen, das kostet kaum Zeichenaufrufe.
import * as THREE from 'three';
import { G, CELL, PIT, rand, clamp, beacon } from './state.js';
import { mat, sprite } from './textures.js';
import { FX } from './fx.js';
import { Audio } from './audio.js';
import { prop, propSize, catModel } from './props.js';

const rng = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const tplOf = (g) => { const n = g.index ? g.toNonIndexed() : g; return { p: n.attributes.position.array, n: n.attributes.normal.array, u: n.attributes.uv.array }; };
const TPL = {
  box: tplOf(new THREE.BoxGeometry(1, 1, 1)), c6: tplOf(new THREE.CylinderGeometry(1, 1, 1, 6)), c10: tplOf(new THREE.CylinderGeometry(1, 1, 1, 10)), sph: tplOf(new THREE.SphereGeometry(1, 8, 6)), sph2: tplOf(new THREE.SphereGeometry(1, 16, 11)),
  quad: tplOf(new THREE.PlaneGeometry(1, 1)), cone: tplOf(new THREE.ConeGeometry(1, 1, 7)), tor: tplOf(new THREE.TorusGeometry(1, 0.09, 5, 14)),
  c8: tplOf(new THREE.CylinderGeometry(1, 1, 1, 8)), c16: tplOf(new THREE.CylinderGeometry(1, 1, 1, 16)),
};
// Seitenriss -> Körper: der Umriss liegt in Länge (x, vorn = negativ) und Höhe (y) und wird über die Breite 1 ausgezogen; im Bauteil zeigt vorn nach +z
const ext = (pts, bevel = 0.04, depth = 1) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))), { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4 }); g.translate(0, 0, -(depth - 2 * bevel) / 2); g.rotateY(Math.PI / 2); return tplOf(g); };
const arch = (cx, r, y0) => [0, 1, 2, 3, 4, 5, 6].map(i => [cx + Math.cos(i / 6 * Math.PI) * r, y0 + Math.sin(i / 6 * Math.PI) * r * 0.95]);
const CARB = [[2.1, 0.26], ...arch(1.36, 0.37, 0.26), ...arch(-1.36, 0.37, 0.26), [-2.12, 0.26], [-2.16, 0.52], [-2.08, 0.74]];
Object.assign(TPL, {
  gable: ext([[-0.4, 0], [3.0, 0], [3.0, 2.63]], 0),                                                              // Giebeldreieck unter der Dachschräge
  ped: tplOf(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]), { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5)), // Dreiecksgiebel
  dome: tplOf(new THREE.LatheGeometry([[4.55, 0], [4.5, 0.35], [4.15, 1.1], [3.4, 1.9], [2.5, 2.6], [1.85, 3.2], [1.55, 3.8], [1.45, 4.3], [1.5, 4.6]].map(p => new THREE.Vector2(p[0], p[1])), 8)), // welsche Haube
});
// ---------- Fahrzeuge ----------
// Die Karosserie ist ein Schalenkörper aus Querschnitten entlang der Fahrzeuglänge (vorn = +z): Dachlinie, Gürtellinie, Breite und Dachbreite
// stehen als Stützpunkte in Tabellen, die Radhäuser sind in die Unterkante geschnitten. Aus demselben Netz entstehen Blech, Scheiben,
// Fugen (Türspalte, B-Säule) und ein Streifen auf der Flanke (für die Lackierung von Einsatzwagen).
function carTpl(S) {
  const lin = (T, z) => { if (z >= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (z >= T[i][0]) { const a = T[i - 1], b = T[i]; return b[1] + (a[1] - b[1]) * (z - b[0]) / (a[0] - b[0]); } return T[T.length - 1][1]; };
  const KS = [[-0.1, 1], [-0.05, 2], [0, 3], [0.05, 2], [0.1, 1]], tab = (T, z) => { let v = 0; for (const [d, w] of KS) v += w * lin(T, z + d); return v / 9; }; // Stützpunkte weich verrundet: keine Knicke im Blech
  const zA = S.top[0][0], zB = S.top[S.top.length - 1][0], zs = [zB];
  for (let z = zA; z > zB; z -= 0.06) zs.push(z);
  for (const T of [S.top, S.belt, S.half, S.roofW]) for (const q of T) zs.push(q[0]);
  for (const r of S.side) zs.push(r[0], r[0] - 0.035, r[1] + 0.035, r[1]); for (const r of [S.wind, S.rear]) zs.push(r[0], r[1]);
  for (const z of S.seams) zs.push(z + 0.007, z - 0.007); for (const zc of S.wheels) for (let a = 0; a <= 12; a++) zs.push(zc + S.R * Math.cos(a * Math.PI / 12));
  const zq = zs.filter(z => z <= zA && z >= zB).sort((a, b) => b - a), Z = zq.filter((z, i) => i === 0 || zq[i - 1] - z > 0.005);
  // Querschnitt (halbe Seite, von der Bodenmitte über Schweller, Flanke, Schulter und Scheibe zur Dachmitte): 13 Punkte.
  // Am Radlauf steht das Blech bis zur Kante fast senkrecht (scharfe Radlaufkante), am Schweller ist es eingezogen.
  const at = (z) => ({ yt: tab(S.top, z), yb: Math.min(tab(S.belt, z), tab(S.top, z) - 0.02), wm: tab(S.half, z), wt: Math.min(tab(S.roofW, z), tab(S.half, z) - 0.03) });
  const ring = (z) => { const { yt, yb, wm, wt } = at(z), cab = yt - yb, y0 = lin(S.base, z); let ya = y0;
    for (const zc of S.wheels) { const dz = Math.abs(z - zc); if (dz < S.R) ya = Math.max(ya, S.axle + Math.sqrt(S.R * S.R - dz * dz)); }
    const k = Math.min(1, Math.max(0, (ya - y0) / 0.12)), ym = Math.min(Math.max(yb * 0.62, ya + 0.05), yb - 0.12);
    const h = [[0, ya], [wm * (0.86 + 0.115 * k), ya], [wm * (0.955 + 0.033 * k), Math.min(ya + 0.035 - 0.023 * k, ym - 0.02)], [wm * (0.99 + 0.006 * k), Math.min(ya + 0.11 - 0.08 * k, ym - 0.01)], [wm, ym], [wm * 0.992, Math.max(ym + 0.01, yb - 0.13)], [wm * 0.972, yb - 0.04], [wm * 0.945, yb],
      [wt + (wm * 0.945 - wt) * 0.14, yb + cab * 0.86], [wt * 0.9, yb + cab * 0.995], [wt * 0.62, yt + 0.008], [wt * 0.3, yt + 0.014], [0, yt + 0.016]];
    const r = h.map(q => [q[0], q[1], z]); let arc = 0; r.forEach((q, j) => { if (j) arc += Math.hypot(q[0] - r[j - 1][0], q[1] - r[j - 1][1]); q.uv = [z * 5, arc * 5]; }); // Flockenmuster: fünf Kacheln je Meter
    for (let j = 11; j >= 1; j--) { const q = [-h[j][0], h[j][1], z]; q.uv = r[j].uv; r.push(q); } r.yc = (ya + yt) / 2; return r; };
  const P = Z.map(ring), M = 24, n = Z.length, N = [];
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  for (let i = 0; i < n; i++) { N.push([]); for (let j = 0; j < M; j++) { let v = unit(cross(sub3(P[i][(j + 1) % M], P[i][(j + M - 1) % M]), sub3(P[Math.min(i + 1, n - 1)][j], P[Math.max(i - 1, 0)][j]))); if (v[0] * P[i][j][0] + v[1] * (P[i][j][1] - P[i].yc) < 0) v = [-v[0], -v[1], -v[2]]; N[i].push(v); } }
  const mk = () => ({ p: [], n: [], u: [] }), out = { body: mk(), glass: mk(), trim: mk(), band: mk() }, U0 = [0, 0];
  const tri = (o, a, na, b, nb, c, nc) => { const f = cross(sub3(b, a), sub3(c, a)); if (f[0] * (na[0] + nb[0] + nc[0]) + f[1] * (na[1] + nb[1] + nc[1]) + f[2] * (na[2] + nb[2] + nc[2]) < 0) { const t = b, tn = nb; b = c; nb = nc; c = t; nc = tn; } o.p.push(...a, ...b, ...c); o.n.push(...na, ...nb, ...nc); o.u.push(...(a.uv || U0), ...(b.uv || U0), ...(c.uv || U0)); };
  const within = (z, r) => z < r[0] && z > r[1];
  for (let i = 0; i < n - 1; i++) { const zm = (Z[i] + Z[i + 1]) / 2, seam = S.seams.some(z => Math.abs(zm - z) < 0.007), sg = S.side.find(r => within(zm, r)), sideG = sg && zm < sg[0] - 0.035 && zm > sg[1] + 0.035;
    const post = !sg && S.side.some((r, q) => q > 0 && zm < S.side[q - 1][1] && zm > r[0]), topG = within(zm, S.wind) || within(zm, S.rear), band = S.band && within(zm, S.band); // post: schwarze Säule zwischen zwei Seitenscheiben
    for (let j = 0; j < M; j++) { const k = j < 12 ? j : 23 - j, j1 = (j + 1) % M;
      const o = k === 7 ? (sideG ? out.glass : sg || post ? out.trim : out.body) : k >= 9 && topG ? out.glass : k <= 1 ? out.trim : seam && k <= 6 ? out.trim : band && k === 4 ? out.band : out.body;
      tri(o, P[i][j], N[i][j], P[i + 1][j], N[i + 1][j], P[i + 1][j1], N[i + 1][j1]); tri(o, P[i][j], N[i][j], P[i + 1][j1], N[i + 1][j1], P[i][j1], N[i][j1]); } }
  for (const [i, nz] of [[0, 1], [n - 1, -1]]) { const cN = [0, 0, nz], cP = [0, P[i].yc, Z[i]]; for (let j = 0; j < M; j++) tri(out.body, cP, cN, P[i][j], cN, P[i][(j + 1) % M], cN); } // Bug und Heck
  out.S = { ...S, wm: Math.max(...S.half.map(q => q[1])), at, zf: zA, zr: zB }; return out;
}
// Mittelklassewagen, 4,5 m lang, 1,8 m breit, Radstand 2,7 m
const SEDAN = { top: [[2.25, 0.66], [2.18, 0.75], [2.0, 0.83], [1.0, 0.96], [0.9, 0.99], [0.15, 1.4], [-0.3, 1.45], [-1.0, 1.41], [-1.65, 1.08], [-1.75, 1.05], [-2.17, 1.0], [-2.25, 0.9]], belt: [[2.25, 0.63], [1.0, 0.93], [0.9, 0.955], [-1.65, 1.02], [-1.75, 1.03], [-2.25, 0.88]],
  half: [[2.25, 0.64], [2.17, 0.79], [1.9, 0.87], [1.5, 0.9], [-1.5, 0.9], [-1.9, 0.87], [-2.17, 0.8], [-2.25, 0.67]], roofW: [[2.25, 0.5], [2.0, 0.74], [1.0, 0.8], [0.9, 0.78], [0.15, 0.6], [-1.0, 0.6], [-1.65, 0.74], [-2.17, 0.72], [-2.25, 0.56]],
  base: [[2.25, 0.34], [2.1, 0.2], [-2.1, 0.22], [-2.25, 0.36]], wheels: [1.38, -1.32], R: 0.39, axle: 0.33, side: [[0.66, -0.3], [-0.38, -1.05], [-1.13, -1.5]], wind: [0.9, 0.15], rear: [-1.0, -1.65], seams: [0.98, -0.34, -1.09], band: [1.95, -1.95] };
Object.assign(TPL, {
  tyre: tplOf(new THREE.TorusGeometry(0.8, 0.2, 8, 22)),
  tyre2: tplOf(new THREE.LatheGeometry([[0.62, -0.5], [0.7, -0.5], [0.93, -0.46], [0.985, -0.38], [1, -0.28], [1, 0.28], [0.985, 0.38], [0.93, 0.46], [0.7, 0.5], [0.62, 0.5]].map(q => new THREE.Vector2(q[0], q[1])), 28)), // Reifen: flache Lauffläche, runde Schultern (Achse y)
  sedan: carTpl(SEDAN),
  kombi: carTpl({ ...SEDAN, top: [[2.25, 0.66], [2.18, 0.75], [2.0, 0.83], [1.0, 0.96], [0.9, 0.99], [0.15, 1.4], [-0.3, 1.46], [-1.75, 1.43], [-2.12, 1.02], [-2.18, 0.95], [-2.25, 0.85]], belt: [[2.25, 0.63], [1.0, 0.93], [0.9, 0.955], [-2.12, 1.0], [-2.25, 0.82]],
    roofW: [[2.25, 0.5], [2.0, 0.74], [1.0, 0.8], [0.9, 0.78], [0.15, 0.6], [-1.75, 0.61], [-2.12, 0.72], [-2.25, 0.56]], side: [[0.66, -0.3], [-0.38, -1.05], [-1.13, -1.72]], rear: [-1.75, -2.12] }),
  van: carTpl({ top: [[2.8, 0.75], [2.7, 0.96], [2.1, 1.16], [2.0, 1.2], [1.35, 2.1], [1.1, 2.38], [0.85, 2.45], [-2.72, 2.45], [-2.8, 2.3]], belt: [[2.8, 0.72], [2.0, 1.17], [1.9, 1.25], [-2.8, 1.25]],
    half: [[2.8, 0.8], [2.65, 0.95], [2.2, 1.0], [-2.7, 1.0], [-2.8, 0.94]], roofW: [[2.8, 0.7], [2.0, 0.9], [1.35, 0.84], [0.85, 0.86], [-2.8, 0.86]], base: [[2.8, 0.42], [2.6, 0.3], [-2.65, 0.32], [-2.8, 0.42]],
    wheels: [1.82, -1.85], R: 0.45, axle: 0.36, side: [[1.3, 0.62]], wind: [2.0, 1.35], rear: [-9, -9.1], seams: [1.95, 0.55, -0.2], band: [2.6, -2.7] }),
});


// ---------- Bildtafel: Schmutz, Schilder, Pflanzen, Lichtflecken (8 × 8 Felder zu 256 Pixeln) ----------
const TILES = ['stain', 'drips', 'crack', 'mold', 'smear', 'trail', 'paper', 'papers', 'leaves', 'cobweb', 'scratch', 'hazard', 'vent', 'grate', 'chain', 'ivy', 'grass', 'fern', 'shaft', 'patch', 'pane', 'chart', 'rubble', 'moss', 'rustst', 'wire', 'clock', 'picture', 'screen', 'leds', 'sA', 'sB', 'sC', 'sD', 'sK', 'sG', 'sBio', 'sSek', 'sDek', 'gr1', 'gr2', 'arrow', 'num', 'slime', 'flame', 'glassf', 'lit', 'halo', 'cross', 'tape', 'sBak', 'sApo', 'sCafe', 'sBuch', 'sQ', 'sHalt', 'crown', 'sHalle', 'sStr', 'plates', 'lamps'];
const UV = {}; TILES.forEach((n, i) => { const p = 4 / 2048; UV[n] = [(i % 8) / 8 + p, 1 - (Math.floor(i / 8) + 1) / 8 + p, 1 / 8 - 2 * p, 1 / 8 - 2 * p]; });
// Ausschnitte aus einer Kachel (Bildpunkte von links oben): vier Kennzeichen untereinander, Scheinwerfer und Rückleuchte je einmal und gespiegelt
{ const part = (n, x, y, w, h, flip) => { const i = TILES.indexOf(n), u = (i % 8) / 8 + x / 2048, v = 1 - Math.floor(i / 8) / 8 - (y + h) / 2048; return flip ? [u + w / 2048, v, -w / 2048, h / 2048] : [u, v, w / 2048, h / 2048]; };
  for (let k = 0; k < 4; k++) UV['plate' + k] = part('plates', 4, 4 + k * 62, 248, 53); UV.lampF = part('lamps', 4, 4, 248, 100); UV.lampFm = part('lamps', 4, 4, 248, 100, true); UV.lampR = part('lamps', 4, 132, 248, 100); UV.lampRm = part('lamps', 4, 132, 248, 100, true); }
let ATLAS = null;
function atlas() {
  if (ATLAS) return ATLAS;
  const cv = document.createElement('canvas'); cv.width = cv.height = 2048; const c = cv.getContext('2d'), R = rng(7741), r = (a, b) => a + R() * (b - a);
  const blob = (x, y, rad, col) => { const g = c.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2); };
  const streaks = (col, n = 10) => { for (let i = 0; i < n; i++) { const x = r(14, 236), w = r(3, 11), l = r(70, 236), g = c.createLinearGradient(0, 0, 0, l); g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); c.fillStyle = g; c.fillRect(x, 4, w, l); } };
  const box = (x, y, w, h, rad) => { c.beginPath(); c.moveTo(x + rad, y); c.arcTo(x + w, y, x + w, y + h, rad); c.arcTo(x + w, y + h, x, y + h, rad); c.arcTo(x, y + h, x, y, rad); c.arcTo(x, y, x + w, y, rad); c.closePath(); };
  const sign = (bg, fg, lines, o = {}) => {
    const y0 = o.tall ? 14 : 70, h = o.tall ? 228 : 116; c.fillStyle = bg; c.fillRect(8, y0, 240, h); c.strokeStyle = o.border || fg; c.lineWidth = 5; c.strokeRect(14, y0 + 6, 228, h - 12);
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; lines.forEach((t, i) => { c.font = `bold ${o.size || 36}px "Helvetica Neue", Arial, sans-serif`; c.fillText(t, 128, y0 + h * (i + 1) / (lines.length + 1), 212); });
    c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 50; i++) { c.fillStyle = `rgba(0,0,0,${r(0.2, 0.7)})`; c.fillRect(r(8, 244), r(y0, y0 + h), r(1, 5), r(1, 4)); } c.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 5; i++) blob(r(20, 236), r(y0, y0 + h), r(14, 40), 'rgba(40,22,8,0.3)');
  };
  const D = {
    stain() { for (let i = 0; i < 16; i++) blob(128 + r(-60, 60), 128 + r(-60, 60), r(26, 64), 'rgba(8,7,5,0.3)'); },
    drips() { c.fillStyle = 'rgba(18,13,8,0.4)'; c.fillRect(8, 4, 240, 7); streaks('rgba(20,14,8,0.55)', 11); },
    crack() { c.strokeStyle = 'rgba(8,6,5,0.9)'; c.lineCap = 'round'; const br = (x, y, a, l, w) => { for (let i = 0; i < l; i++) { const nx = x + Math.cos(a) * r(9, 20), ny = y + Math.sin(a) * r(9, 20); c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(nx, ny); c.stroke(); x = nx; y = ny; a += r(-0.6, 0.6); if (x < 10 || x > 246 || y < 10 || y > 246) return; if (w > 1.2 && R() < 0.22) br(x, y, a + r(-1.2, 1.2), l * 0.5, w * 0.6); } }; br(r(90, 160), 12, 1.57, 16, 3.4); },
    mold() { for (let k = 0; k < 4; k++) { const cx = r(50, 206), cy = r(50, 206); for (let i = 0; i < 150; i++) { const a = R() * 6.28, d = Math.pow(R(), 0.7) * 70; c.fillStyle = `rgba(${r(8, 24) | 0},${r(22, 40) | 0},${r(8, 18) | 0},${r(0.2, 0.5)})`; c.beginPath(); c.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r(2, 7), 0, 6.29); c.fill(); } } },
    smear() { c.fillStyle = 'rgba(74,5,5,0.88)'; c.beginPath(); c.ellipse(128, 74, 30, 34, 0, 0, 6.29); c.fill(); for (let i = 0; i < 5; i++) { const x = 92 + i * 18, y = 34 + Math.abs(i - 2) * 9 + (i === 0 ? 26 : 0); c.beginPath(); c.ellipse(x, y, 6.5, 19, (i - 2) * 0.14, 0, 6.29); c.fill(); const g = c.createLinearGradient(0, 60, 0, 250); g.addColorStop(0, 'rgba(70,4,4,0.75)'); g.addColorStop(1, 'rgba(60,3,3,0)'); c.fillStyle = g; c.fillRect(x - 6 + r(-3, 3), 60, r(7, 13), r(110, 190)); c.fillStyle = 'rgba(74,5,5,0.88)'; } },
    trail() { for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(${r(46, 78) | 0},3,3,${r(0.25, 0.6)})`; c.beginPath(); c.ellipse(r(20, 236), 128 + r(-34, 34) * R(), r(18, 60), r(4, 13), r(-0.08, 0.08), 0, 6.29); c.fill(); } },
    paper() { c.fillStyle = '#c9c2ac'; c.fillRect(44, 14, 168, 228); c.fillStyle = 'rgba(30,30,34,0.75)'; c.fillRect(60, 32, 90, 9); for (let y = 56; y < 220; y += 13) { c.fillStyle = `rgba(40,40,44,${r(0.35, 0.6)})`; c.fillRect(60, y, r(60, 136), 4); } blob(180, 200, 50, 'rgba(70,40,10,0.4)'); },
    papers() { for (let i = 0; i < 5; i++) { c.save(); c.translate(r(60, 196), r(60, 196)); c.rotate(r(0, 6.28)); c.fillStyle = `rgb(${r(170, 205) | 0},${r(165, 196) | 0},${r(140, 172) | 0})`; c.fillRect(-34, -46, 68, 92); c.fillStyle = 'rgba(40,40,44,0.5)'; for (let y = -34; y < 40; y += 9) c.fillRect(-26, y, r(24, 52), 3); c.restore(); } blob(128, 128, 90, 'rgba(20,12,6,0.22)'); },
    leaves() { for (let i = 0; i < 46; i++) { c.save(); c.translate(r(20, 236), r(20, 236)); c.rotate(r(0, 6.28)); c.fillStyle = `rgb(${r(48, 96) | 0},${r(30, 52) | 0},${r(8, 20) | 0})`; c.beginPath(); c.ellipse(0, 0, r(7, 13), r(3.5, 6), 0, 0, 6.29); c.fill(); c.strokeStyle = 'rgba(20,12,6,0.6)'; c.lineWidth = 1; c.beginPath(); c.moveTo(-10, 0); c.lineTo(10, 0); c.stroke(); c.restore(); } },
    cobweb() { c.strokeStyle = 'rgba(210,210,200,0.42)'; c.lineWidth = 1.2; const n = 9, a = []; for (let i = 0; i < n; i++) { a.push(i / (n - 1) * 1.5708); c.beginPath(); c.moveTo(4, 4); c.lineTo(4 + Math.cos(a[i]) * 246, 4 + Math.sin(a[i]) * 246); c.stroke(); } for (let k = 1; k < 8; k++) { const d = k * 31 + r(-5, 5); c.beginPath(); for (let i = 0; i < n; i++) { const x = 4 + Math.cos(a[i]) * d, y = 4 + Math.sin(a[i]) * d; if (!i) c.moveTo(x, y); else { const m = (a[i] + a[i - 1]) / 2; c.quadraticCurveTo(4 + Math.cos(m) * d * 0.9, 4 + Math.sin(m) * d * 0.9, x, y); } } c.stroke(); } blob(30, 30, 60, 'rgba(200,200,190,0.2)'); },
    scratch() { c.lineCap = 'round'; for (let i = 0; i < 4; i++) { const x = 70 + i * 34; c.strokeStyle = 'rgba(190,185,170,0.5)'; c.lineWidth = 9; c.beginPath(); c.moveTo(x, 30 + i * 6); c.quadraticCurveTo(x + 26, 128, x + 8, 228 - i * 12); c.stroke(); c.strokeStyle = 'rgba(12,9,7,0.9)'; c.lineWidth = 5; c.stroke(); } },
    hazard() { c.fillStyle = '#b8960f'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#0f0f10'; for (let x = -256; x < 256; x += 64) { c.beginPath(); c.moveTo(x, 256); c.lineTo(x + 32, 256); c.lineTo(x + 288, 0); c.lineTo(x + 256, 0); c.fill(); } c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(0,0,0,${r(0.2, 0.9)})`; c.fillRect(r(0, 256), r(0, 256), r(2, 16), r(1, 6)); } c.globalCompositeOperation = 'source-over'; },
    vent() { c.fillStyle = '#17191b'; c.fillRect(6, 6, 244, 244); c.fillStyle = '#3d4246'; for (let y = 22; y < 236; y += 19) c.fillRect(20, y, 216, 7); c.strokeStyle = '#555b60'; c.lineWidth = 9; c.strokeRect(10, 10, 236, 236); for (let i = 0; i < 6; i++) blob(r(30, 226), r(30, 226), r(20, 50), 'rgba(5,5,5,0.4)'); },
    grate() { c.fillStyle = '#2b2622'; for (let x = 12; x < 244; x += 30) c.fillRect(x, 6, 10, 244); c.fillRect(6, 6, 244, 12); c.fillRect(6, 238, 244, 12); c.fillRect(6, 120, 244, 10); },
    chain() { c.strokeStyle = '#4d463d'; c.lineWidth = 9; for (let i = 0; i < 6; i++) { const y = 22 + i * 43; if (i % 2) { c.fillStyle = '#3a342d'; c.fillRect(123, y - 22, 10, 44); } else { c.beginPath(); c.ellipse(128, y, 17, 25, 0, 0, 6.29); c.stroke(); } } },
    ivy() { for (let k = 0; k < 6; k++) { let x = r(30, 226), y = 252; while (y > r(6, 90)) { x = clamp(x + r(-12, 12), 14, 242); y -= r(5, 10); for (let j = 0; j < 2; j++) { c.save(); c.translate(x + r(-14, 14), y + r(-6, 6)); c.rotate(r(0, 6.28)); c.fillStyle = `rgb(${r(14, 34) | 0},${r(40, 74) | 0},${r(14, 28) | 0})`; c.beginPath(); c.moveTo(0, -10); c.bezierCurveTo(11, -10, 11, 6, 0, 11); c.bezierCurveTo(-11, 6, -11, -10, 0, -10); c.fill(); c.restore(); } } } },
    grass() { for (let i = 0; i < 30; i++) { const x = r(16, 240), h = r(110, 246), bend = r(-46, 46), w = r(4, 8); c.fillStyle = `rgb(${r(26, 60) | 0},${r(48, 84) | 0},${r(14, 30) | 0})`; c.beginPath(); c.moveTo(x - w, 256); c.quadraticCurveTo(x + bend * 0.3, 256 - h * 0.6, x + bend, 256 - h); c.quadraticCurveTo(x + bend * 0.4, 256 - h * 0.5, x + w, 256); c.fill(); } },
    fern() { c.strokeStyle = '#2c2116'; c.lineCap = 'round'; const br = (x, y, a, l, w) => { if (w < 1.6) return; const nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(nx, ny); c.stroke(); br(nx, ny, a + r(0.25, 0.6), l * 0.74, w * 0.72); br(nx, ny, a - r(0.25, 0.6), l * 0.74, w * 0.72); }; for (let i = 0; i < 4; i++) br(128 + r(-22, 22), 254, -1.57 + r(-0.5, 0.5), r(44, 62), 6.5); },
    shaft() { const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); c.globalCompositeOperation = 'destination-in'; const h = c.createLinearGradient(0, 0, 256, 0); h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.3, 'rgba(0,0,0,1)'); h.addColorStop(0.7, 'rgba(0,0,0,1)'); h.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = h; c.fillRect(0, 0, 256, 256); c.globalCompositeOperation = 'source-over'; },
    patch() { c.save(); c.translate(128, 128); c.scale(1, 0.8); const g = c.createRadialGradient(0, 0, 10, 0, 0, 124); g.addColorStop(0, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(-128, -160, 256, 320); c.restore(); c.globalCompositeOperation = 'destination-out'; c.fillStyle = 'rgba(0,0,0,0.85)'; for (const y of [70, 122, 176]) c.fillRect(0, y + r(-6, 6), 256, r(14, 22)); c.globalCompositeOperation = 'source-over'; },
    pane() { c.fillStyle = '#050810'; c.fillRect(4, 4, 248, 248); for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) { const g = c.createLinearGradient(0, 8 + j * 82, 0, 84 + j * 82); g.addColorStop(0, '#5f86c2'); g.addColorStop(1, '#1d3558'); c.fillStyle = R() < 0.2 ? '#0a1220' : g; c.fillRect(12 + i * 120, 12 + j * 80, 112, 72); } for (let i = 0; i < 12; i++) blob(r(10, 246), r(10, 246), r(20, 60), 'rgba(0,0,0,0.5)'); },
    chart() { c.fillStyle = '#cfc9b6'; c.fillRect(40, 10, 176, 236); c.strokeStyle = 'rgba(60,80,110,0.35)'; c.lineWidth = 1; for (let y = 50; y < 230; y += 14) { c.beginPath(); c.moveTo(52, y); c.lineTo(204, y); c.stroke(); } c.strokeStyle = '#8a1410'; c.lineWidth = 2.5; c.beginPath(); let y = 190; c.moveTo(52, y); for (let x = 62; x < 204; x += 10) { y = clamp(y - r(-8, 18), 56, 220); c.lineTo(x, y); } c.stroke(); c.fillStyle = 'rgba(30,30,34,0.8)'; c.fillRect(52, 22, 80, 9); c.fillRect(52, 36, 120, 4); },
    rubble() { for (let i = 0; i < 70; i++) { const x = 128 + r(-104, 104) * R(), y = 128 + r(-104, 104) * R(), s = r(3, 13), g = r(70, 150) | 0; c.fillStyle = `rgb(${g},${g - 6},${g - 14})`; c.beginPath(); c.moveTo(x + s, y); for (let a = 1; a < 6; a++) c.lineTo(x + Math.cos(a * 1.05) * s * r(0.5, 1), y + Math.sin(a * 1.05) * s * r(0.5, 1)); c.fill(); } blob(128, 128, 120, 'rgba(120,115,100,0.18)'); },
    moss() { for (let i = 0; i < 34; i++) blob(r(20, 236), r(20, 236), r(16, 46), `rgba(${r(24, 44) | 0},${r(54, 84) | 0},${r(16, 30) | 0},0.5)`); },
    rustst() { c.fillStyle = 'rgba(96,44,14,0.5)'; c.fillRect(30, 4, 196, 8); streaks('rgba(108,50,16,0.55)', 9); },
    wire() { c.lineCap = 'round'; for (let i = 0; i < 7; i++) { const x = r(50, 206), l = r(80, 244); c.strokeStyle = i % 3 ? '#0b0b0c' : '#3a1210'; c.lineWidth = r(4, 7); c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + r(-40, 40), l * 0.4, x + r(-50, 50), l * 0.7, x + r(-30, 30), l); c.stroke(); } },
    clock() { c.fillStyle = '#16171a'; c.beginPath(); c.arc(128, 128, 124, 0, 6.29); c.fill(); c.fillStyle = '#d3ccb6'; c.beginPath(); c.arc(128, 128, 108, 0, 6.29); c.fill(); c.strokeStyle = '#1b1b1d'; c.lineCap = 'round'; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; c.lineWidth = i % 3 ? 3 : 7; c.beginPath(); c.moveTo(128 + Math.sin(a) * 86, 128 - Math.cos(a) * 86); c.lineTo(128 + Math.sin(a) * 100, 128 - Math.cos(a) * 100); c.stroke(); } const hand = (a, l, w) => { c.lineWidth = w; c.beginPath(); c.moveTo(128, 128); c.lineTo(128 + Math.sin(a) * l, 128 - Math.cos(a) * l); c.stroke(); }; hand(2.23 / 12 * 6.283, 52, 8); hand(14 / 60 * 6.283, 84, 5); blob(90, 170, 70, 'rgba(60,40,10,0.3)'); },
    picture() { const g = c.createLinearGradient(0, 30, 0, 226); g.addColorStop(0, '#6b6046'); g.addColorStop(0.55, '#8a7a58'); g.addColorStop(1, '#2a2418'); c.fillStyle = g; c.fillRect(8, 30, 240, 196); c.fillStyle = '#1d1a12'; c.beginPath(); c.moveTo(8, 190); c.quadraticCurveTo(70, 130, 140, 170); c.quadraticCurveTo(200, 150, 248, 180); c.lineTo(248, 226); c.lineTo(8, 226); c.fill(); c.fillRect(96, 112, 86, 60); c.fillRect(124, 88, 28, 30); c.fillStyle = '#b8a370'; for (let i = 0; i < 4; i++) c.fillRect(104 + i * 19, 126, 8, 13); blob(128, 128, 150, 'rgba(0,0,0,0.3)'); },
    screen() { c.fillStyle = '#020403'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#2fd28a'; c.fillRect(14, 14, 228, 16); for (let y = 44; y < 150; y += 15) c.fillRect(14, y, r(40, 200), 6); c.strokeStyle = '#7dffbe'; c.lineWidth = 3; c.beginPath(); c.moveTo(14, 200); for (let x = 20; x < 242; x += 6) c.lineTo(x, 200 + (x % 60 < 12 ? r(-44, 30) : r(-4, 4))); c.stroke(); c.fillStyle = '#d24a2f'; c.fillRect(190, 150, 46, 18); },
    leds() { c.fillStyle = '#000'; c.fillRect(0, 0, 256, 256); for (let j = 0; j < 2; j++) for (let i = 0; i < 18; i++) { if (R() < 0.3) continue; c.fillStyle = R() < 0.7 ? '#28ff68' : R() < 0.7 ? '#ffb020' : '#ff3020'; c.fillRect(12 + i * 13, 26 + j * 112, 6, 86); } },
    sA() { sign('#1f4a3a', '#d8d6c8', ['STATION C  ▸'], { size: 40 }); }, sB() { sign('#cfcabb', '#8a1410', ['ISOLIERSTATION', 'KEIN ZUTRITT'], { size: 28 }); }, sC() { sign('#1c3350', '#d8d6c8', ['◂  RÖNTGEN'], { size: 40 }); },
    sD() { sign('#c4bea8', '#23303a', ['HYGIENE', 'RETTET', 'LEBEN', '', 'Hände', 'desinfizieren'], { tall: true, size: 30, border: '#23303a' }); },
    sK() { sign('#b89a12', '#111', ['KANAL 7', 'SCHACHT 12'], { size: 34 }); }, sG() { sign('#b89a12', '#111', ['⚠ GEFAHR', 'FAULGAS'], { size: 34 }); },
    sBio() { sign('#c2a010', '#0e0e0e', ['BIOGEFÄHRDUNG', 'STUFE 4'], { size: 28 }); }, sSek() { sign('#14181d', '#cfd6dc', ['SEKTOR B-04'], { size: 38 }); }, sDek() { sign('#d0d4d2', '#17563c', ['DEKONTAMINATION', '▸ ▸ ▸'], { size: 26 }); },
    gr1() { c.fillStyle = 'rgba(84,6,6,0.9)'; c.textAlign = 'center'; ['SIE ATMEN', 'NOCH'].forEach((t, j) => { [...t].forEach((ch, i) => { c.save(); c.translate(128 + (i - (t.length - 1) / 2) * 25, 92 + j * 74 + r(-7, 7)); c.rotate(r(-0.16, 0.16)); c.font = `bold ${r(40, 52) | 0}px "Comic Sans MS", "Marker Felt", cursive, sans-serif`; c.fillText(ch, 0, 0); c.restore(); }); }); for (let i = 0; i < 6; i++) { const x = r(40, 216), g = c.createLinearGradient(0, 150, 0, 250); g.addColorStop(0, 'rgba(84,6,6,0.8)'); g.addColorStop(1, 'rgba(84,6,6,0)'); c.fillStyle = g; c.fillRect(x, r(90, 170), 4, r(40, 90)); } },
    gr2() { c.fillStyle = 'rgba(16,14,12,0.88)'; c.textAlign = 'center'; ['NICHT', 'ÖFFNEN'].forEach((t, j) => { [...t].forEach((ch, i) => { c.save(); c.translate(128 + (i - (t.length - 1) / 2) * 34, 70 + j * 62 + r(-5, 5)); c.rotate(r(-0.12, 0.12)); c.font = `bold ${r(46, 56) | 0}px "Comic Sans MS", "Marker Felt", cursive, sans-serif`; c.fillText(ch, 0, 0); c.restore(); }); }); c.strokeStyle = 'rgba(16,14,12,0.85)'; c.lineWidth = 5; for (let i = 0; i < 9; i++) { const x = 44 + i * 19 + (i > 4 ? 14 : 0); c.beginPath(); c.moveTo(x, 190); c.lineTo(x + r(-3, 3), 238); c.stroke(); } c.beginPath(); c.moveTo(36, 226); c.lineTo(128, 200); c.stroke(); },
    arrow() { c.fillStyle = '#b8960f'; c.beginPath(); c.moveTo(128, 16); c.lineTo(214, 120); c.lineTo(160, 120); c.lineTo(160, 240); c.lineTo(96, 240); c.lineTo(96, 120); c.lineTo(42, 120); c.fill(); c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 240; i++) { c.fillStyle = `rgba(0,0,0,${r(0.3, 1)})`; c.fillRect(r(0, 256), r(0, 256), r(2, 14), r(1, 6)); } c.globalCompositeOperation = 'source-over'; },
    num() { c.fillStyle = '#c9cdc8'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'bold 150px "Arial Narrow", Arial, sans-serif'; c.fillText('0' + (1 + (R() * 8 | 0)), 128, 134, 230); c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(0,0,0,${r(0.3, 1)})`; c.fillRect(r(0, 256), r(0, 256), r(2, 14), r(1, 5)); } c.globalCompositeOperation = 'source-over'; },
    slime() { c.fillStyle = 'rgba(52,96,26,0.6)'; c.fillRect(50, 4, 156, 10); streaks('rgba(58,108,30,0.62)', 9); for (let i = 0; i < 8; i++) blob(r(60, 196), r(10, 90), r(14, 34), 'rgba(40,80,20,0.5)'); },
    flame() { c.save(); c.translate(128, 150); c.scale(0.55, 1); const g = c.createRadialGradient(0, 20, 4, 0, 0, 100); g.addColorStop(0, 'rgba(255,250,220,1)'); g.addColorStop(0.3, 'rgba(255,190,70,0.8)'); g.addColorStop(1, 'rgba(255,90,10,0)'); c.fillStyle = g; c.fillRect(-128, -150, 256, 256); c.restore(); },
    lit() { const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#ffdc98'); g.addColorStop(1, '#b87830'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); c.fillStyle = 'rgba(60,24,8,0.75)'; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(70, 120, 26, 256); c.lineTo(0, 256); c.fill(); c.beginPath(); c.moveTo(256, 0); c.quadraticCurveTo(186, 120, 230, 256); c.lineTo(256, 256); c.fill(); c.fillStyle = '#0a0806'; c.fillRect(123, 0, 10, 256); c.fillRect(0, 84, 256, 9); blob(128, 150, 120, 'rgba(0,0,0,0.25)'); },
    halo() { const g = c.createRadialGradient(128, 128, 0, 128, 128, 124); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); },
    cross() { c.fillStyle = '#d6d4ca'; c.fillRect(20, 20, 216, 216); c.fillStyle = '#a81410'; c.fillRect(98, 44, 60, 168); c.fillRect(44, 98, 168, 60); for (let i = 0; i < 5; i++) blob(r(30, 226), r(30, 226), r(20, 50), 'rgba(40,22,8,0.25)'); },
    tape() { c.fillStyle = '#c8c6bc'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#a81410'; for (let x = -256; x < 256; x += 64) { c.beginPath(); c.moveTo(x, 256); c.lineTo(x + 32, 256); c.lineTo(x + 288, 0); c.lineTo(x + 256, 0); c.fill(); } },
    sBak() { sign('#3a2618', '#d8c8a0', ['BÄCKEREI'], { size: 40 }); }, sApo() { sign('#d0cdc2', '#a81410', ['APOTHEKE'], { size: 40 }); }, sCafe() { sign('#1c3a30', '#d8c8a0', ['CAFÉ AM SCHLOSS'], { size: 30 }); }, sBuch() { sign('#1c2a40', '#cfd0c8', ['BUCHHANDLUNG'], { size: 32 }); },
    sQ() { sign('#c2a010', '#0e0e0e', ['SPERRZONE', 'QUARANTÄNE'], { size: 32 }); }, sHalt() { sign('#cfcabb', '#8a1410', ['HALT', 'KONTROLLPUNKT'], { size: 30 }); },
    sHalle() { sign('#2a2e32', '#e2ded2', ['STADTHALLE', 'AM SCHLOSS'], { size: 34, border: '#2a2e32' }); }, sStr() { sign('#1c3f8c', '#f0f0ea', ['Schlossplatz'], { size: 34, border: '#f0f0ea' }); },
    crown() { for (let i = 0; i < 170; i++) { const a = r(0, 6.283), dd = Math.pow(R(), 0.6) * 114, l = r(105, 240) | 0; c.save(); c.translate(128 + Math.cos(a) * dd, 128 + Math.sin(a) * dd * 0.92); c.rotate(r(0, 6.283)); c.fillStyle = `rgb(${l},${l},${l * 0.86 | 0})`; c.beginPath(); c.ellipse(0, 0, r(6, 10), r(10, 16), 0, 0, 6.29); c.fill(); c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, -11); c.lineTo(0, 11); c.stroke(); c.restore(); } },
    glassf() { for (let i = 0; i < 40; i++) { const x = r(20, 236), y = r(20, 236), s = r(4, 14); c.fillStyle = `rgba(${r(150, 210) | 0},${r(190, 230) | 0},${r(180, 220) | 0},${r(0.35, 0.8)})`; c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s * r(0.3, 1), y + s * r(0.2, 1)); c.lineTo(x - s * r(0.3, 1), y + s * r(0.1, 0.8)); c.fill(); } },
    // Deutsche Kennzeichen: Euro-Feld mit Sternenkranz und D, Kreiskürzel, Plaketten, Erkennungsnummer (alle Nummern erfunden)
    plates() { const P = [['AB', 'KL 4172', '#2f8f4e'], ['AB', 'MZ 903', '#d98a1e'], ['MSP', 'RS 58', '#2a62b8'], ['AB', 'E 6610', '#c8b21e']];
      P.forEach(([kr, nr, hu], k) => { const y = 4 + k * 62; c.fillStyle = '#0b0b0c'; box(4, y, 248, 53, 6); c.fill(); c.fillStyle = '#ecebe4'; box(6.5, y + 2.5, 243, 48, 4.5); c.fill();
        c.save(); box(6.5, y + 2.5, 243, 48, 4.5); c.clip(); c.fillStyle = '#143c9e'; c.fillRect(6, y + 2, 25, 50); c.restore();
        c.fillStyle = '#f2c81e'; for (let i = 0; i < 12; i++) { c.beginPath(); c.arc(18.5 + Math.cos(i * 0.5236) * 7, y + 17 + Math.sin(i * 0.5236) * 7, 1.15, 0, 6.29); c.fill(); }
        c.fillStyle = '#f4f4f0'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'bold 15px "Helvetica Neue", Arial, sans-serif'; c.fillText('D', 18.5, y + 40);
        c.fillStyle = '#0e0e10'; c.textAlign = 'left'; c.font = 'bold 45px "DIN Condensed", "DIN Alternate", "Arial Narrow", "Helvetica Neue", Arial, sans-serif'; let x = 37; const wk = kr.length * 21; c.fillText(kr, x, y + 29, wk); x += wk + 5;
        c.fillStyle = hu; c.beginPath(); c.arc(x + 7, y + 15.5, 6.6, 0, 6.29); c.fill(); c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.arc(x + 7, y + 15.5, 2.6, 0, 6.29); c.fill();
        c.fillStyle = '#c9c5b6'; c.beginPath(); c.arc(x + 7, y + 37, 7.2, 0, 6.29); c.fill(); c.strokeStyle = '#55524a'; c.lineWidth = 1; c.stroke(); c.fillStyle = '#3a5a8c'; c.fillRect(x + 3.5, y + 33.5, 7, 7); x += 19;
        c.fillStyle = '#0e0e10'; c.fillText(nr, x, y + 29, 243 - x); for (let i = 0; i < 4; i++) blob(r(20, 240), y + r(8, 46), r(10, 26), 'rgba(60,46,30,0.2)'); for (const sx of [70, 190]) { c.fillStyle = '#8a8c8e'; c.beginPath(); c.arc(sx, y + 46.5, 1.6, 0, 6.29); c.fill(); } }); },
    // Scheinwerfer (oben) und Rückleuchte (unten), außen jeweils rechts: Gehäuse, Linse mit Chromring, Reflektor, Leuchtband, Blinker, Glanz der Abdeckscheibe
    lamps() { const disc = (x, y, rad, g0, stops) => { const g = c.createRadialGradient(g0[0], g0[1], 0, x, y, rad); stops.forEach(([t, col]) => g.addColorStop(t, col)); c.fillStyle = g; c.beginPath(); c.arc(x, y, rad, 0, 6.29); c.fill(); };
      c.save(); c.translate(4, 4); const shape = () => { c.beginPath(); c.moveTo(4, 36); c.lineTo(58, 10); c.lineTo(232, 4); c.quadraticCurveTo(245, 5, 245, 18); c.lineTo(240, 82); c.quadraticCurveTo(238, 96, 224, 96); c.lineTo(22, 92); c.quadraticCurveTo(4, 90, 4, 74); c.closePath(); };
      shape(); let g = c.createLinearGradient(0, 0, 0, 100); g.addColorStop(0, '#3a3e43'); g.addColorStop(1, '#0a0b0c'); c.fillStyle = g; c.fill(); c.save(); shape(); c.clip();
      blob(150, 36, 130, 'rgba(206,216,224,0.6)'); disc(98, 50, 34, [98, 50], [[0, '#8a9299'], [0.8, '#aeb6bc'], [0.9, '#f2f5f7'], [1, '#5a6268']]); disc(98, 50, 27, [90, 41], [[0, '#ffffff'], [0.22, '#d4e8f4'], [0.62, '#5c7c94'], [1, '#111b22']]);
      c.fillStyle = 'rgba(255,255,255,0.75)'; c.beginPath(); c.ellipse(88, 38, 8, 4.5, -0.6, 0, 6.29); c.fill();
      disc(178, 46, 30, [178, 46], [[0, '#8a9299'], [0.82, '#b4bcc2'], [0.92, '#f2f5f7'], [1, '#5a6268']]); disc(178, 46, 24, [172, 40], [[0, '#ffffff'], [0.3, '#d2d9de'], [1, '#56606a']]);
      for (let i = 0; i < 18; i++) { c.strokeStyle = i % 2 ? 'rgba(255,255,255,0.4)' : 'rgba(20,26,32,0.28)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(178 + Math.cos(i * 0.349) * 6, 46 + Math.sin(i * 0.349) * 6); c.lineTo(178 + Math.cos(i * 0.349) * 23, 46 + Math.sin(i * 0.349) * 23); c.stroke(); }
      disc(178, 46, 6, [176, 44], [[0, '#ffffff'], [1, '#9aa6b0']]); c.shadowColor = '#d8efff'; c.shadowBlur = 7; c.fillStyle = '#f6fcff'; box(24, 79, 196, 8, 4); c.fill(); c.shadowBlur = 0;
      c.fillStyle = '#e28c16'; box(216, 18, 22, 52, 6); c.fill(); c.fillStyle = 'rgba(60,30,0,0.3)'; for (let y = 22; y < 68; y += 5) c.fillRect(216, y, 22, 1.5);
      g = c.createLinearGradient(40, 0, 150, 100); g.addColorStop(0.3, 'rgba(255,255,255,0)'); g.addColorStop(0.47, 'rgba(255,255,255,0.3)'); g.addColorStop(0.6, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 248, 100); c.restore();
      shape(); c.strokeStyle = '#a4acb2'; c.lineWidth = 2.5; c.stroke(); c.restore();
      c.save(); c.translate(4, 132); const shr = () => { box(3, 4, 242, 92, 16); }; shr(); g = c.createLinearGradient(0, 0, 0, 100); g.addColorStop(0, '#c21a10'); g.addColorStop(0.55, '#8c0a06'); g.addColorStop(1, '#4a0403'); c.fillStyle = g; c.fill(); c.save(); shr(); c.clip();
      c.fillStyle = 'rgba(30,0,0,0.35)'; for (let y = 6; y < 96; y += 4) c.fillRect(0, y, 248, 1.2); c.shadowColor = '#ff4a30'; c.shadowBlur = 8; c.strokeStyle = '#ff6048'; c.lineWidth = 5; box(96, 16, 138, 68, 14); c.stroke(); box(116, 32, 98, 36, 9); c.stroke(); c.shadowBlur = 0;
      c.fillStyle = '#e6e2d6'; box(14, 16, 66, 30, 6); c.fill(); c.fillStyle = '#e08a18'; box(14, 54, 66, 30, 6); c.fill(); c.fillStyle = 'rgba(0,0,0,0.22)'; for (let x = 16; x < 80; x += 5) c.fillRect(x, 16, 1.5, 68);
      g = c.createLinearGradient(60, 0, 170, 100); g.addColorStop(0.3, 'rgba(255,255,255,0)'); g.addColorStop(0.46, 'rgba(255,255,255,0.28)'); g.addColorStop(0.6, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 248, 100); c.restore();
      shr(); c.strokeStyle = '#2a0403'; c.lineWidth = 2.5; c.stroke(); c.restore(); },
  };
  TILES.forEach((n, i) => { c.save(); c.translate((i % 8) * 256, Math.floor(i / 8) * 256); c.beginPath(); c.rect(0, 0, 256, 256); c.clip(); D[n](); c.restore(); });
  ATLAS = new THREE.CanvasTexture(cv); ATLAS.colorSpace = THREE.SRGBColorSpace; ATLAS.anisotropy = 4; return ATLAS;
}

// ---------- Werkstoffe ----------
let MATS = null;
// Schlauchkörper für Tiere (Rumpf, Beine, Schwanz): Stützpunkte [Höhe, Länge, halbe Breite, halbe Dicke] längs einer Linie in der
// Hochebene, weich nachgezogen und mit geglätteten Normalen; kf(t, oben, seite) gibt die Helligkeit je Punkt (Fellzeichnung)
function tube(st, o = {}) {
  const seg = o.seg || 14, sub = o.sub || 4, us = o.uv || 6, Q = [], cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < st.length - 1; i++) { const a = st[Math.max(0, i - 1)], b = st[i], c = st[i + 1], d = st[Math.min(st.length - 1, i + 2)]; for (let k = 0; k < sub; k++) Q.push([0, 1, 2, 3].map(m => cr(a[m], b[m], c[m], d[m], k / sub))); }
  Q.push(st[st.length - 1].slice(0, 4)); const n = Q.length, P = [], T = [], vt = Math.max(1, Math.round(Q.reduce((a, q) => a + q[2] + q[3], 0) / n * 3.1416 * us)); let len = 0; // vt: ganze Kacheln um den Umfang, damit das Fellbild nicht gestaucht wird
  for (let i = 0; i < n; i++) { const a = Q[Math.max(0, i - 1)], b = Q[Math.min(n - 1, i + 1)], q = Q[i]; let ty = b[0] - a[0], tz = b[1] - a[1]; const tl = Math.hypot(ty, tz) || 1; ty /= tl; tz /= tl; T.push([ty, tz]); if (i) len += Math.hypot(q[0] - Q[i - 1][0], q[1] - Q[i - 1][1]);
    const ring = []; for (let j = 0; j <= seg; j++) { const th = j / seg * 6.2832, cs = Math.cos(th), sn = Math.sin(th), pt = [cs * Math.max(q[2], 0.0004), q[0] + sn * Math.max(q[3], 0.0004) * tz, q[1] - sn * Math.max(q[3], 0.0004) * ty]; pt.uv = [len * us, j / seg * vt]; pt.k = (o.kf ? o.kf(i / (n - 1), sn, cs) : 1) * (0.93 + 0.14 * Math.abs(Math.sin(i * 12.9898 + (j % seg) * 78.233) * 43758.5453 % 1)); ring.push(pt); } P.push(ring); }
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], out = { p: [], n: [], u: [], k: [] };
  for (let i = 0; i < n; i++) for (let j = 0; j <= seg; j++) { const pt = P[i][j], v = cross(sub3(P[i][(j + 1) % seg], P[i][(j + seg - 1) % seg]), sub3(P[Math.min(n - 1, i + 1)][j], P[Math.max(0, i - 1)][j])), l = Math.hypot(v[0], v[1], v[2]) || 1, sg = v[0] * pt[0] + v[1] * (pt[1] - Q[i][0]) + v[2] * (pt[2] - Q[i][1]) < 0 ? -1 : 1; pt.n = [v[0] / l * sg, v[1] / l * sg, v[2] / l * sg]; }
  const tri = (a, b, c) => { const f = cross(sub3(b, a), sub3(c, a)); if (f[0] * (a.n[0] + b.n[0] + c.n[0]) + f[1] * (a.n[1] + b.n[1] + c.n[1]) + f[2] * (a.n[2] + b.n[2] + c.n[2]) < 0) { const t = b; b = c; c = t; } for (const q of [a, b, c]) { out.p.push(q[0], q[1], q[2]); out.n.push(...q.n); out.u.push(...q.uv); out.k.push(q.k); } };
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { tri(P[i][j], P[i + 1][j], P[i + 1][j + 1]); tri(P[i][j], P[i + 1][j + 1], P[i][j + 1]); }
  for (const [i, sg] of [[0, -1], [n - 1, 1]]) { const c0 = [0, Q[i][0], Q[i][1]]; c0.n = [0, T[i][0] * sg, T[i][1] * sg]; c0.uv = P[i][0].uv; c0.k = P[i][0].k; for (let j = 0; j < seg; j++) tri(c0, P[i][j], P[i][j + 1]); }
  return out;
}
// Wohin blickt ein gescanntes Tier? Ratte: der schwere Körper liegt vor dem dünnen Schwanz; sitzende Katze: der Kopf (oberes Drittel) ragt nach vorn.
// Ergebnis: Drehung um die Hochachse, die das Modell nach vorn (+z) ausrichtet. Je Modell einmal berechnet.
const FACE = {};
function faceYaw(name, m, top) { if (FACE[name] !== undefined) return FACE[name]; m.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(m), v = new THREE.Vector3(), lim = box.min.y + (box.max.y - box.min.y) * 0.68; let ax = 0, az = 0, an = 0, tx = 0, tz = 0, tn = 0;
  m.traverse((o) => { if (!o.isMesh) return; const pa = o.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); ax += v.x; az += v.z; an++; if (v.y > lim) { tx += v.x; tz += v.z; tn++; } } });
  const dx = top ? tx / (tn || 1) - ax / (an || 1) : ax / (an || 1) - (box.min.x + box.max.x) / 2, dz = top ? tz / (tn || 1) - az / (an || 1) : az / (an || 1) - (box.min.z + box.max.z) / 2; return (FACE[name] = -Math.atan2(dx, dz)); }
// Fellbild: tausende kurze Haarstriche in Wuchsrichtung (längs des Körpers), hell und dunkel gemischt; dient zugleich als Relief
function furTex() { const n = 256, cv = document.createElement('canvas'); cv.width = cv.height = n; const c = cv.getContext('2d'), R = rng(8123); c.fillStyle = '#b4b4b4'; c.fillRect(0, 0, n, n); c.lineCap = 'round';
  for (let i = 0; i < 9000; i++) { const x = R() * n, y = R() * n, l = 6 + R() * 12, a = (R() - 0.5) * 0.5, v = 110 + R() * 145 | 0; c.strokeStyle = `rgba(${v},${v},${v},${0.35 + R() * 0.4})`; c.lineWidth = 0.6 + R() * 0.9;
    for (const ox of [0, -n, n]) for (const oy of [0, -n, n]) { if (x + ox < -20 || x + ox > n + 20 || y + oy < -20 || y + oy > n + 20) continue; c.beginPath(); c.moveTo(x + ox, y + oy); c.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); c.stroke(); } }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
// Metallic-Flocken: winzige, zufällig gekippte Plättchen als Normalenbild (aus der Ferne mittelt es sich zu glattem Lack)
function flakes() { const n = 256, cv = document.createElement('canvas'); cv.width = cv.height = n; const c = cv.getContext('2d'), im = c.createImageData(n, n), R = rng(5519);
  for (let i = 0; i < n * n; i++) { const a = R() * 6.283, t = R() < 0.3 ? R() * 0.9 : R() * 0.3; im.data[i * 4] = 128 + Math.cos(a) * t * 127; im.data[i * 4 + 1] = 128 + Math.sin(a) * t * 127; im.data[i * 4 + 2] = 255; im.data[i * 4 + 3] = 255; }
  c.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
// Umgebungsaufnahme des Levels für Lack und Scheiben der Fahrzeuge (null: wieder das allgemeine Umgebungslicht)
export function carEnv(tex, k = 1) { const M = mats(); for (const [n, f] of [['car', 1], ['lack', 1], ['cglass', 1.5]]) { M[n].envMap = tex; M[n].envMapIntensity = k * f; M[n].needsUpdate = true; } }
function mats() {
  if (MATS) return MATS;
  const A = atlas(), V = { vertexColors: true }, std = (o) => new THREE.MeshStandardMaterial({ ...V, ...o }), bas = (o) => new THREE.MeshBasicMaterial({ ...V, ...o });
  const addM = () => bas({ map: A, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  MATS = {
    paint: std({ roughness: 0.55, metalness: 0.15 }), steel: std({ roughness: 0.32, metalness: 0.9 }), matte: std({ roughness: 0.95 }), mirror: std({ roughness: 0.06, metalness: 1 }),
    glass: std({ transparent: true, opacity: 0.2, roughness: 0.04, metalness: 0.1, envMapIntensity: 2.5, depthWrite: false }), liquid: bas({ transparent: true, opacity: 0.4, depthWrite: false }),
    water: std({ roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.85, envMapIntensity: 3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    wood: mat('wood', V), rust: mat('rust', { ...V, metalness: 0.6 }), cloth: mat('cloth', V), stone: mat('stone', V), concrete: mat('concrete', V), bark: mat('bark', V), ground: mat('ground', V),
    pane: std({ roughness: 0.05, metalness: 0.4, envMapIntensity: 1.15 }), car: new THREE.MeshPhysicalMaterial({ ...V, roughness: 0.38, metalness: 0.6, clearcoat: 1, clearcoatRoughness: 0.035, side: THREE.DoubleSide, normalMap: flakes(), normalScale: new THREE.Vector2(0.55, 0.55) }), // Metallic-Lack: raue Flockenschicht unter glattem Klarlack
    lack: new THREE.MeshPhysicalMaterial({ ...V, roughness: 0.5, metalness: 0.02, clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide }), // Uni-Lack
    leaf: std({ map: A, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.82 }),
    decal: std({ map: A, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, roughness: 0.9 }),
    cut: std({ map: A, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 }),
    add: addM(), addA: addM(), addB: addM(), addC: addM(), bl0: addM(), bl1: addM(), bl2: addM(), bl3: addM(), glow: bas({}),
    fur: (() => { const ft = furTex(); return new THREE.MeshPhysicalMaterial({ ...V, map: ft, roughness: 0.92, metalness: 0, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.3, 0.28, 0.25) }); })(),
    cglass: std({ transparent: true, opacity: 0.8, roughness: 0.02, metalness: 0, depthWrite: false }), char: std({ roughness: 0.95, side: THREE.DoubleSide }), // Autoscheiben (getönt, durchsichtig) und verkohltes Blech
  };
  // Gras wiegt sich im Wind: die Halme werden oben seitlich ausgelenkt, jeder Büschel mit eigener Phase
  const g = MATS.grass = std({ map: A, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.95 }); g.userData.t = { value: 0 };
  g.onBeforeCompile = (sh) => { sh.uniforms.uT = g.userData.t; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\n float gw = instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 1.3; transformed.x += position.y * (0.1 * sin(uT * 1.6 + gw) + 0.04 * sin(uT * 4.3 + gw * 2.0)); transformed.z += position.y * 0.05 * sin(uT * 1.1 + gw * 0.7);\n#endif'); };
  // Werkstoffe der Stadt erst anlegen, wenn sie gebraucht werden (Fotomaterialien, sonst berechnet)
  for (const k of ['sandstone', 'facade', 'roof', 'slate', 'planks', 'platanus', 'lawn', 'sheet', 'shutter', 'brick', 'asphalt']) Object.defineProperty(MATS, k, { configurable: true, get() { const v = mat(k, V); Object.defineProperty(MATS, k, { value: v }); return v; } });
  return MATS;
}
const FUR = 'fur'; // Fell: gezeichnete Haarstruktur mit weichem Randschimmer, eingefärbt je Tier
const NOSHADOW = new Set(['decal', 'add', 'addA', 'addB', 'addC', 'bl0', 'bl1', 'bl2', 'bl3', 'glow', 'glass', 'cglass', 'liquid', 'water', 'cut']);

export function dress(L) {
  const T = L.theme, H = L.H, S = CELL, th = L.def.theme, R = rng(L.def.id.length * 7919 + L.def.id.charCodeAt(0) * 131 + L.w), q = G.q, low = q.name === 'low', M = mats();
  // Ohne eigenen Himmel (Wald, Innenräume) gibt es für die glatte Pfütze nichts zu spiegeln außer dem Glanzlicht der Lampen,
  // und das färbte die ganze Fläche grellweiß. Dort ist sie deshalb ein dunkler, nasser Fleck; das Spiegelbild liefert der Boden.
  M.water.envMapIntensity = L.envTex ? 3 : 0.3; M.water.roughness = L.envTex ? 0.04 : 0.6; M.water.metalness = L.envTex ? 0.3 : 0;
  const rr = (a, b) => a + R() * (b - a), ri = (n) => Math.floor(R() * n), pk = (a) => a[ri(a.length)], chance = (p) => R() < p;
  const wicks = []; let wickFl = null; // Kerzenflammen: Fußpunkte, daraus entsteht ein gemeinsames Flammengitter
  const root = new THREE.Group(), geos = [], chunks = new Map(), fliesAt = [], drips = [], vents = [], beams = [], sparkers = [], sway = [], floaters = [], puddles = [], candles = [], critters = [], fires = [];
  let BATCH = new Map(), SLOT = new THREE.Matrix4(), CH = '0', SHADE = 1;
  const O = new THREE.Object3D(), MX = new THREE.Matrix4(), N3 = new THREE.Matrix3(), C = new THREE.Color(), V = new THREE.Vector3(), V2 = new THREE.Vector3();

  // ---------- Bauteile in die Sammelnetze schreiben ----------
  function put(key, t, sx, sy, sz, x, y, z, col = 0xffffff, rx = 0, ry = 0, rz = 0, uv = null) {
    O.position.set(x, y, z); O.rotation.set(rx, ry, rz); O.scale.set(sx, sy, sz); O.updateMatrix(); MX.multiplyMatrices(SLOT, O.matrix);
    const id = CH + '|' + key; let b = BATCH.get(id); if (!b) BATCH.set(id, b = { key, ch: CH, p: [], n: [], u: [], c: [] });
    N3.getNormalMatrix(MX); if (typeof col === 'number') C.setHex(col); else C.setRGB(col[0], col[1], col[2]); // Zahl: Farbwert; Liste: linearer Faktor, darf über 1 liegen
    const cr = C.r * SHADE, cg = C.g * SHADE, cb = C.b * SHADE, e = MX.elements, ne = N3.elements, P = t.p, Nn = t.n, U = t.u, Kv = t.k;
    for (let i = 0, j = 0; i < P.length; i += 3, j += 2) {
      const px = P[i], py = P[i + 1], pz = P[i + 2], nx = Nn[i], ny = Nn[i + 1], nz = Nn[i + 2];
      b.p.push(e[0] * px + e[4] * py + e[8] * pz + e[12], e[1] * px + e[5] * py + e[9] * pz + e[13], e[2] * px + e[6] * py + e[10] * pz + e[14]);
      const a = ne[0] * nx + ne[3] * ny + ne[6] * nz, bb = ne[1] * nx + ne[4] * ny + ne[7] * nz, cc = ne[2] * nx + ne[5] * ny + ne[8] * nz, l = Math.hypot(a, bb, cc) || 1; b.n.push(a / l, bb / l, cc / l);
      if (uv) b.u.push(uv[0] + U[j] * uv[2], uv[1] + U[j + 1] * uv[3]); else b.u.push(U[j], U[j + 1]);
      if (Kv) { const f = Kv[i / 3]; b.c.push(cr * f, cg * f, cb * f); } else b.c.push(cr, cg, cb);
    }
  }
  const b = (k, w, h, d, x, y, z, col, ry = 0, rx = 0, rz = 0) => put(k, TPL.box, w, h, d, x, y, z, col, rx, ry, rz);
  const c = (k, r, h, x, y, z, col, ax = 'y', seg = 10) => put(k, seg === 6 ? TPL.c6 : TPL.c10, r, h, r, x, y, z, col, ax === 'z' ? Math.PI / 2 : 0, 0, ax === 'x' ? Math.PI / 2 : 0);
  const s = (k, a, bb, cc, x, y, z, col, ry = 0) => put(k, TPL.sph, a, bb, cc, x, y, z, col, 0, ry, 0);
  const s2 = (k, a, bb, cc, x, y, z, col, rx = 0) => put(k, TPL.sph2, a, bb, cc, x, y, z, col, rx, 0, 0); // feiner gerundet, für Tiere
  const tor = (k, r, x, y, z, col, ry = 0, rx = 0) => put(k, TPL.tor, r, r, r, x, y, z, col, rx, ry, 0);
  const d = (tile, w, h, x, y, col = 0xffffff, rz = 0, z = 0.008, key = 'decal') => put(key, TPL.quad, w, h, 1, x, y, z, col, 0, 0, rz, UV[tile]);   // an der Wand
  const f = (tile, w, h, x, z, col = 0xffffff, a = 0, y = 0.012, key = 'decal') => put(key, TPL.quad, w, h, 1, x, y, z, col, -Math.PI / 2, 0, a, UV[tile]); // auf dem Boden
  const ce = (tile, w, h, x, z, col = 0xffffff, a = 0) => put('decal', TPL.quad, w, h, 1, x, H - 0.012, z, col, Math.PI / 2, 0, a, UV[tile]);                // unter der Decke
  const CS = L.def.id === 'works' ? 30 : 15; // Kantenlänge der Ausstattungsblöcke: auf dem weitläufigen Werksgelände größer, das spart dort zwei Drittel der Zeichenaufrufe
  const slot = (x, z, a) => { SLOT.makeRotationY(a).setPosition(x, 0, z); CH = Math.floor(x / CS) + ',' + Math.floor(z / CS); SHADE = rr(0.82, 1.08); };
  let curCar = null, depth = 0, gapN = 0; // das Fahrzeug, das gerade gebaut wird: seine Kollisionskörper gehören zu ihm
  // Wird in einem Platz ein Fahrzeug gebaut, merkt es sich, welche Abschnitte der Sammelnetze zu ihm gehören: brennt es aus, werden genau diese ausgeblendet
  const sub = (x, z, a, fn) => { const keep = SLOT.clone(), snap = depth ? null : new Map([...BATCH].map(([id, bt]) => [id, bt.p.length / 3])); O.position.set(x, 0, z); O.rotation.set(0, a, 0); O.scale.set(1, 1, 1); O.updateMatrix(); SLOT.multiply(O.matrix); depth++; fn(); depth--;
    if (!depth) { if (curCar && !curCar.blown && snap) { curCar.parts = []; for (const [id, bt] of BATCH) { const a0 = snap.get(id) || 0, n = bt.p.length / 3 - a0; if (n > 0) curCar.parts.push({ bt, a: a0, n }); } } curCar = null; } SLOT.copy(keep); };
  const world = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(SLOT), wdir = (x, y, z) => new THREE.Vector3(x, y, z).transformDirection(SLOT);
  // Gescanntes Modell an eine Stelle des Feldes setzen; liefert false, wenn die Datei fehlt
  // Gescannte Kleinteile auf dem Werksgelände blockweise sammeln: jenseits von 85 m werden sie nicht gezeichnet (dort sind sie nur noch wenige Bildpunkte groß)
  const scanG = new Map(), scanHome = (m) => { if (CS === 15) return root; const a = Math.floor(m.position.x / 30), bb = Math.floor(m.position.z / 30), k = a + ',' + bb; let g = scanG.get(k); if (!g) { g = new THREE.Group(); g.userData = { x: a * 30 + 15, z: bb * 30 + 15 }; scanG.set(k, g); root.add(g); } return g; };
  const scan = (name, x, y, z, o = {}) => { const m = prop(name, o); if (!m) return false; m.rotation.y = o.rot !== undefined ? o.rot : rr(0, 6.283); if (o.tilt) m.rotation.z = o.tilt; m.position.set(x, y, z); m.updateMatrix(); m.applyMatrix4(SLOT); scanHome(m).add(m); return true; };
  // Drehung, mit der die lange Seite eines Scans an der Wand entlangläuft, und Höhe seiner Oberkante bei gegebener Breite
  const lng = (name) => { const S = propSize(name); return S && S.z > S.x ? Math.PI / 2 : 0; }, topW = (name, w) => { const S = propSize(name); return S ? S.y * w / Math.max(S.x, S.z) : 0; };
  const solid = (x, z, r, h = 1, kind = 'table') => { const p = world(x, 0, z), P = { kind, x: p.x, z: p.z, r, h, solid: true }; if (curCar) P.car = curCar; L.props.push(P); };
  const row = (w, depth, h, kind) => { const r = clamp(depth * 0.55, 0.2, 0.42), n = Math.max(1, Math.round(w / (1.5 * r))); for (let i = 0; i < n; i++) solid((i - (n - 1) / 2) * (w / n), depth - r, r, h, kind); };
  function meshes(map, parentOf) {
    for (const bt of map.values()) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(bt.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(bt.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(bt.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(bt.c, 3));
      const m = new THREE.Mesh(g, M[bt.key]); m.castShadow = !!q.shadows && !NOSHADOW.has(bt.key); m.receiveShadow = !NOSHADOW.has(bt.key) || bt.key === 'decal'; if (bt.key === 'decal' || bt.key === 'water') m.renderOrder = 1; if (bt.key.startsWith('add') || bt.key === 'glass' || bt.key === 'liquid') m.renderOrder = 3;
      geos.push(g); bt.g = g; parentOf(bt).add(m);
    }
  }
  // bewegliches Einzelteil: wird um den Ursprung gebaut und als eigene Gruppe zurückgegeben
  function dyn(fn) { const kb = BATCH, ks = SLOT.clone(), kc = CH, kh = SHADE; BATCH = new Map(); SLOT.identity(); CH = 'd'; fn(); const g = new THREE.Group(); meshes(BATCH, () => g); BATCH = kb; SLOT.copy(ks); CH = kc; SHADE = kh; root.add(g); return g; }

  // ---------- Einrichtungsstücke (Ursprung: Wandmitte am Boden, +z zeigt in den Raum, x läuft an der Wand entlang) ----------
  const grime = () => { const n = 1 + ri(2); for (let i = 0; i < n; i++) { const t = pk(th === 'sewer' ? ['drips', 'moss', 'rustst', 'stain', 'crack', 'slime'] : th === 'lab' ? ['drips', 'stain', 'rustst', 'scratch'] : th === 'forest' ? ['moss', 'crack', 'drips', 'moss'] : ['drips', 'stain', 'crack', 'mold', 'mold', 'scratch']), w = rr(0.8, 1.7), top = t === 'drips' || t === 'rustst' || t === 'slime'; d(t, w, top ? rr(1, 2) : w, rr(-0.9, 0.9), top ? Math.min(H, 3.4) - rr(0.5, 1) : rr(0.5, Math.min(H, 3.2) - 0.6), 0xffffff, top ? 0 : rr(0, 6.28)); } };
  const cobweb = () => { const sd = chance(0.5) ? 1 : -1, hh = Math.min(H, 3.4); put('decal', TPL.quad, sd * 0.9, 0.9, 1, sd * 1.05, hh - 0.47, 0.02, 0xffffff, 0, 0, 0, UV.cobweb); };
  const bloodWall = () => { d('smear', 0.5, 0.5, rr(-0.8, 0.8), rr(0.9, 1.4), 0xffffff, rr(-0.5, 0.5)); f('trail', 2.2, 0.7, rr(-0.3, 0.3), 0.9, 0xffffff, 1.57 + rr(-0.4, 0.4)); };
  const I = {
    // ----- Sanatorium -----
    radiator() { for (let i = 0; i < 10; i++) b('paint', 0.055, 0.58, 0.1, -0.34 + i * 0.075, 0.47, 0.085, 0xb5ae98); b('paint', 0.76, 0.03, 0.1, 0, 0.775, 0.085, 0xa9a28c); c('paint', 0.018, 0.2, 0.42, 0.1, 0.085, 0x8a8472); c('paint', 0.018, 0.9, 0.46, 0.25, 0.03, 0x8a8472, 'x'); d('rustst', 0.7, 0.5, 0, 0.2); },
    board() { b('wood', 1.16, 0.86, 0.035, 0, 1.55, 0.018, 0x7a5c3e); b('matte', 1.06, 0.76, 0.02, 0, 1.55, 0.03, 0x8a6b46); for (let i = 0; i < 5; i++) d(pk(['paper', 'paper', 'chart']), 0.24, 0.3, rr(-0.38, 0.38), 1.55 + rr(-0.2, 0.2), 0xffffff, rr(-0.25, 0.25), 0.045 + i * 0.001); if (chance(0.5)) f('papers', 0.9, 0.9, rr(-0.3, 0.3), 0.45, 0xffffff, rr(0, 6)); },
    picture() { const rz = rr(-0.22, 0.22), w = rr(0.6, 0.9); b('wood', w + 0.1, w * 0.78 + 0.1, 0.04, 0, 1.75, 0.02, 0x3c2c1c, 0, 0, rz); d('picture', w, w, 0, 1.75, 0xffffff, rz, 0.045); },
    clock() { c('paint', 0.19, 0.05, 0, 2.3, 0.025, 0x1c1c1e, 'z'); d('clock', 0.36, 0.36, 0, 2.3, 0xffffff, 0, 0.055); },
    sink() { b('paint', 0.52, 0.17, 0.4, 0, 0.82, 0.2, 0xcfcbbc); b('matte', 0.42, 0.012, 0.3, 0, 0.908, 0.2, 0x3a3d3f); c('steel', 0.014, 0.16, 0, 0.98, 0.05, 0xc0c4c8); c('steel', 0.012, 0.13, 0, 1.05, 0.1, 0xc0c4c8, 'z'); c('steel', 0.028, 0.74, 0, 0.37, 0.12, 0x9aa0a4); b('mirror', 0.46, 0.62, 0.015, 0, 1.55, 0.012, 0x9db0b6); b('paint', 0.5, 0.66, 0.01, 0, 1.55, 0.005, 0x5a5850); d('crack', 0.44, 0.58, 0, 1.55, 0xffffff, rr(0, 3), 0.024); d('drips', 0.5, 0.7, 0, 0.4); row(0.5, 0.4, 0.95); drips.push({ p: world(0, 0.97, 0.16), fy: 0.915, T: rr(1.2, 3.5) }); },
    extinguisher() { if (chance(0.5) && scan('p_ext', rr(-0.4, 0.4), 0, 0.2, { h: 0.55 })) { b('paint', 0.22, 0.22, 0.008, 0, 1.7, 0.006, 0x94120e); b('paint', 0.1, 0.14, 0.004, 0, 1.7, 0.012, 0xd8d4c6); return; } c('paint', 0.075, 0.44, 0, 1.0, 0.1, 0x94120e); c('paint', 0.03, 0.09, 0, 1.26, 0.1, 0x1a1a1a); b('paint', 0.1, 0.03, 0.03, 0.04, 1.31, 0.1, 0x1a1a1a); b('steel', 0.18, 0.04, 0.02, 0, 1.08, 0.02, 0x7a7e82); b('paint', 0.22, 0.22, 0.008, 0, 1.7, 0.006, 0x94120e); b('paint', 0.1, 0.14, 0.004, 0, 1.7, 0.012, 0xd8d4c6); },
    cabinet() { b('paint', 0.74, 0.94, 0.26, 0, 1.6, 0.13, 0xc7cac2); b('matte', 0.33, 0.84, 0.01, 0.18, 1.6, 0.262, 0x090909); for (let i = 0; i < 5; i++) c('paint', 0.024, 0.09, 0.06 + rr(0, 0.24), 1.28 + ri(3) * 0.27, 0.22, pk([0x5a3a1a, 0x1c4a2e, 0x8a8468, 0x24344a])); b('paint', 0.35, 0.86, 0.02, 0.5, 1.6, 0.4, 0xbfc2ba, -1.15); b('paint', 0.35, 0.86, 0.02, -0.18, 1.6, 0.268, 0xbfc2ba); b('paint', 0.12, 0.03, 0.005, -0.18, 1.82, 0.28, 0x94120e); b('paint', 0.03, 0.12, 0.005, -0.18, 1.82, 0.28, 0x94120e); },
    bench() { const miss = ri(4); for (let i = 0; i < 3; i++) { if (i === miss) continue; const x = (i - 1) * 0.5; b('paint', 0.44, 0.04, 0.4, x, 0.45, 0.32, 0x3b5852); b('paint', 0.44, 0.34, 0.035, x, 0.72, 0.12, 0x3b5852, 0, -0.12); } b('steel', 1.5, 0.04, 0.05, 0, 0.41, 0.3, 0x7d8388); for (const x of [-0.66, 0.66]) { c('steel', 0.02, 0.42, x, 0.21, 0.3, 0x7d8388); b('steel', 0.04, 0.02, 0.42, x, 0.01, 0.3, 0x7d8388); } row(1.5, 0.52, 0.8); },
    wheelchair() { sub(rr(-0.4, 0.4), 0.62, rr(-0.9, 0.9), () => { if (scan('p_wheel', 0, 0, 0, { h: 0.95, rot: 0, tilt: chance(0.2) ? 1.5 : 0 })) { solid(0, 0, 0.36, 0.9); return; } for (const x of [-0.29, 0.29]) { tor('matte', 0.29, x, 0.3, -0.05, 0x101012, Math.PI / 2); tor('steel', 0.2, x, 0.3, -0.05, 0x8a9096, Math.PI / 2); c('matte', 0.06, 0.03, x * 0.86, 0.07, 0.36, 0x101012, 'x'); }
      b('matte', 0.46, 0.04, 0.42, 0, 0.5, 0.05, 0x1a2a30); b('matte', 0.46, 0.44, 0.03, 0, 0.78, -0.17, 0x1a2a30, 0, -0.08); for (const x of [-0.25, 0.25]) { c('steel', 0.014, 0.9, x, 0.6, -0.2, 0x8a9096); b('steel', 0.03, 0.03, 0.4, x, 0.68, 0.02, 0x8a9096); c('steel', 0.012, 0.42, x * 0.8, 0.28, 0.3, 0x8a9096); b('steel', 0.14, 0.015, 0.12, x * 0.62, 0.1, 0.36, 0x70767c); } solid(0, 0.05, 0.36, 0.95); }); },
    ivstand() { sub(rr(-0.7, 0.7), 0.42, rr(0, 6), () => { c('steel', 0.013, 1.85, 0, 0.93, 0, 0xb0b6ba, 'y', 6); for (let i = 0; i < 2; i++) b('steel', 0.46, 0.025, 0.04, 0, 0.03, 0, 0x8a9096, i * 1.57); b('steel', 0.24, 0.012, 0.012, 0, 1.84, 0, 0xb0b6ba); b('paint', 0.11, 0.17, 0.035, 0.1, 1.68, 0, 0xa8b49c); c('matte', 0.004, 0.7, 0.1, 1.25, 0, 0xc8c8b8, 'y', 6); solid(0, 0, 0.15, 1.85); }); },
    trolley() { sub(rr(-0.4, 0.4), 0.5, rr(-0.4, 0.4), () => { b('steel', 0.72, 0.025, 0.46, 0, 0.86, 0, 0xa8aeb2); b('steel', 0.72, 0.025, 0.46, 0, 0.32, 0, 0x90969a); for (const [x, z] of [[-0.33, -0.2], [0.33, -0.2], [-0.33, 0.2], [0.33, 0.2]]) { c('steel', 0.014, 0.82, x, 0.47, z, 0xa8aeb2, 'y', 6); c('matte', 0.035, 0.03, x, 0.035, z, 0x121212, 'x', 6); }
      c('steel', 0.1, 0.035, -0.18, 0.89, 0.05, 0xb8bec2); b('paint', 0.16, 0.1, 0.12, 0.2, 0.92, -0.08, 0xd0cdc0); for (let i = 0; i < 3; i++) c('paint', 0.022, 0.1, rr(-0.05, 0.3), 0.92, rr(0.05, 0.18), pk([0x5a3a1a, 0x1c4a2e, 0x7a1410])); b('cloth', 0.4, 0.03, 0.3, 0, 0.345, 0, 0xb8b4a4); solid(0, 0, 0.4, 0.95); }); },
    bodybag() { sub(rr(-0.2, 0.2), 0.48, 1.57 + rr(-0.25, 0.25), () => { s('matte', 0.3, 0.15, 0.92, 0, 0.13, 0, 0x121416); s('matte', 0.2, 0.16, 0.2, 0, 0.16, 0.7, 0x121416); s('matte', 0.2, 0.13, 0.2, 0, 0.13, -0.78, 0x121416); for (const z of [-0.4, 0.15, 0.55]) b('matte', 0.62, 0.02, 0.05, 0, 0.26, z, 0x2c3034); b('steel', 0.02, 0.012, 1.5, 0.02, 0.285, 0, 0x6a7076); f('trail', 1.6, 0.9, 0.2, 0, 0xffffff, rr(0, 6)); fliesAt.push(world(0, 0.5, 0)); }); },
    window() { b('wood', 1.46, 1.46, 0.05, 0, 1.9, 0.025, 0x3a2e22); d('pane', 1.3, 1.3, 0, 1.9, 0x8fa6c8, 0, 0.055, 'addC'); for (let i = 0; i < 4; i++) b('wood', 1.56, rr(0.13, 0.19), 0.03, rr(-0.04, 0.04), 1.38 + i * 0.36 + rr(-0.04, 0.04), 0.085, 0x6a5238, 0, 0, rr(-0.09, 0.09)); b('wood', 1.56, 0.06, 0.12, 0, 1.15, 0.06, 0x4a3c2c);
      // Lichtbahn durch die Ritzen: drei gefächerte Flächen statt einer, damit sie auch von der Seite Tiefe hat; darin treibt Staub
      for (const [xo, ry, col] of [[0, 0, 0x4a68a4], [-0.3, 0.3, 0x2c4068], [0.3, -0.3, 0x2c4068]]) put('addC', TPL.quad, 1.1, 2.7, 1, xo, 1.05, 0.95, col, -0.62, ry, 0, UV.shaft);
      f('patch', 1.5, 2.2, 0, 1.75, 0x3a5278, 0, 0.014, 'addC'); beams.push({ a: world(0, 2.15, 0.2), b: world(0, 0.15, 1.75), s: wdir(1, 0, 0), t: 0 }); },
    conduit() { const x = rr(-0.9, 0.9), hh = Math.min(H, 3.4); c('steel', 0.02, hh, x, hh / 2, 0.03, 0x7d8388, 'y', 6); c('steel', 0.016, hh, x + 0.07, hh / 2, 0.028, 0x6d7378, 'y', 6); b('paint', 0.26, 0.34, 0.1, x + 0.03, 1.45, 0.05, 0x5d635d); b('paint', 0.05, 0.02, 0.02, x + 0.03, 1.5, 0.105, 0x1a1a1a); if (chance(0.4)) { put('cut', TPL.quad, 0.4, 0.5, 1, x + 0.05, 1.06, 0.07, 0xffffff, 0, 0, 0, UV.wire); sparkers.push({ p: world(x + 0.05, 0.86, 0.1), t: rr(2, 9) }); } },
    screen() { for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.56, a = (i % 2 ? 1 : -1) * 0.32; b('cloth', 0.56, 1.36, 0.012, x, 1.0, 0.3, 0xa8b2a4, a); for (const sx of [-0.28, 0.28]) c('steel', 0.012, 1.7, x + sx * Math.cos(a), 0.85, 0.3 - sx * Math.sin(a), 0x9aa0a4, 'y', 6); } if (chance(0.5)) d('smear', 0.5, 0.5, rr(-0.5, 0.5), 1.1, 0xffffff, rr(-0.5, 0.5), 0.39); row(1.6, 0.42, 1.7); },
    shelf() { b('wood', 1.3, 2.0, 0.04, 0, 1.0, 0.02, 0x4a3828); for (const x of [-0.65, 0.65]) b('wood', 0.04, 2.0, 0.36, x, 1.0, 0.18, 0x5a4634); for (let i = 0; i < 5; i++) { const y = 0.08 + i * 0.47; b('wood', 1.3, 0.035, 0.36, 0, y, 0.18, 0x5a4634); if (i < 4) { let x = -0.58; while (x < 0.5) { const w = rr(0.04, 0.09), hh = rr(0.26, 0.38); if (chance(0.8)) b('matte', w, hh, 0.26, x + w / 2, y + 0.02 + hh / 2, 0.17, pk([0x3a2a1c, 0x5a1c14, 0x1c2e3a, 0x6a6248, 0x2a3a2a]), 0, 0, chance(0.12) ? 0.3 : 0); x += w + 0.008; } } } f('papers', 1, 1, rr(-0.3, 0.3), 0.7, 0xffffff, rr(0, 6)); row(1.3, 0.38, 2); },
    signS() { d(pk(['sA', 'sB', 'sC']), 1.0, 1.0, 0, 2.2, 0xffffff, 0, 0.012); }, poster() { d('sD', 0.6, 0.6, rr(-0.6, 0.6), 1.6, 0xffffff, rr(-0.05, 0.05), 0.012); },
    graffiti() { d(pk(['gr1', 'gr2']), 1.5, 1.5, rr(-0.4, 0.4), 1.5, 0xffffff, rr(-0.1, 0.1)); },
    // ----- Kanalisation -----
    valve() { const x = rr(-0.8, 0.8); c('rust', 0.075, H, x, H / 2, 0.12, 0x9a8a78); for (const y of [0.5, 1.9]) c('rust', 0.1, 0.05, x, y, 0.12, 0x80705e); c('steel', 0.02, 0.2, x, 1.2, 0.24, 0x70767c, 'z', 6); tor('paint', 0.17, x, 1.2, 0.33, 0x86160e); for (let i = 0; i < 2; i++) b('paint', 0.32, 0.022, 0.022, x, 1.2, 0.33, 0x86160e, 0, 0, i * 1.57 + 0.4); d('rustst', 0.5, 1.2, x, 0.9); if (chance(0.6)) vents.push({ p: world(x, 1.9, 0.2), d: wdir(rr(-0.4, 0.4), -0.2, 1), t: rr(2, 9) }); },
    outlet() { const x = rr(-0.6, 0.6); c('matte', 0.27, 0.04, x, 0.75, 0.03, 0x030303, 'z'); tor('concrete', 0.3, x, 0.75, 0.05, 0x9a9a8e); for (let i = -1; i < 2; i++) c('rust', 0.016, 0.54, x + i * 0.13, 0.75, 0.07, 0x7a6a58, 'y', 6); d('slime', 0.7, 0.75, x, 0.37); f('stain', 1.4, 1.4, x, 0.6, 0x9ab08a); drips.push({ p: world(x, 0.5, 0.1), fy: 0.02, T: rr(0.5, 1.4) }); },
    cables() { for (let i = 0; i < 3; i++) b('matte', S, 0.026, 0.026, 0, 2.5 - i * 0.07, 0.035 + i * 0.004, 0x0c0c0d, 0, 0, rr(-0.012, 0.012)); for (const x of [-1.2, 0, 1.2]) b('rust', 0.05, 0.26, 0.05, x, 2.43, 0.03, 0x70675c); },
    sacks() { sub(rr(-0.3, 0.3), 0.5, rr(-0.3, 0.3), () => { for (let i = 0; i < 6; i++) s('cloth', 0.32, 0.12, 0.2, (i % 2 ? 0.2 : -0.2) + rr(-0.05, 0.05), 0.11 + Math.floor(i / 2) * 0.2, rr(-0.08, 0.08), pk([0x7a6c52, 0x6a5e48, 0x857658]), rr(-0.4, 0.4)); solid(0, 0, 0.46, 0.7, 'crate'); }); },
    drum() { sub(rr(-0.6, 0.6), 0.45, rr(0, 6), () => { if (!scan('p_barrel', 0, 0, 0, { h: 0.9, w: 0.62, fit: true })) { c('rust', 0.3, 0.9, 0, 0.45, 0, pk([0x6a5642, 0x3a4a56, 0x5a5a3a])); for (const y of [0.02, 0.3, 0.6, 0.88]) c('rust', 0.315, 0.035, 0, y, 0, 0x4a3e30); if (chance(0.5)) c('matte', 0.28, 0.01, 0, 0.9, 0, 0x06090a); } solid(0, 0, 0.34, 0.9); }); },
    pallet() { sub(rr(-0.3, 0.3), 0.75, rr(-0.2, 0.2), () => { for (let i = 0; i < 5; i++) b('wood', 1.1, 0.025, 0.14, 0, 0.13, -0.44 + i * 0.22, 0x8a7458); for (const x of [-0.5, 0, 0.5]) b('wood', 0.09, 0.09, 1.0, x, 0.06, 0, 0x6a5840); if (chance(0.5)) b('wood', 0.5, 0.36, 0.4, rr(-0.2, 0.2), 0.33, rr(-0.2, 0.2), 0x7a664c, rr(0, 1)); solid(0, 0, 0.5, 0.2, 'crate'); }); },
    ladder() { const x = rr(-0.5, 0.5); for (const sx of [-0.21, 0.21]) b('rust', 0.045, H + 0.2, 0.045, x + sx, H / 2, 0.3, 0x8a7a66, 0, -0.15); for (let i = 0; i < 9; i++) { const y = 0.3 + i * (H - 0.5) / 9; c('rust', 0.016, 0.42, x, y, 0.3 + (H / 2 - y) * 0.15, 0x8a7a66, 'x', 6); }
      c('rust', 0.5, 0.07, x, H - 0.035, 0.55, 0x5a5046); c('matte', 0.4, 0.074, x, H - 0.036, 0.55, 0x020202); for (let i = 0; i < 2; i++) put('add', TPL.quad, 0.75, H, 1, x, H / 2, 0.55, 0x4c5a48, 0, i * 1.57, 0, UV.shaft); f('patch', 1.3, 1.3, x, 0.55, 0x39463a, 0, 0.014, 'add'); solid(x, 0.12, 0.2, 1.2); },
    signK() { b('paint', 0.74, 0.44, 0.02, 0, 1.9, 0.01, 0x3a342a); d(pk(['sK', 'sG']), 0.9, 0.9, 0, 1.9, 0xffffff, rr(-0.04, 0.04), 0.024); },
    waterline() { d('stain', S, 0.8, 0, 0.3, 0x8a9a7a); d('moss', S * 0.8, 0.6, rr(-0.3, 0.3), 0.25); },
    // ----- Labor -----
    rack() { const n = 1 + ri(2); for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * 0.66; b('paint', 0.62, 2.0, 0.72, x, 1.0, 0.36, 0x17191d); for (let i = 0; i < 8; i++) { const y = 0.22 + i * 0.225; b('steel', 0.54, 0.19, 0.01, x, y, 0.722, 0x2c3036); if (chance(0.75)) d('leds', 0.46, 0.09, x, y + 0.03, 0xffffff, 0, 0.732, pk(['addA', 'addB', 'add'])); } d('vent', 0.5, 0.12, x, 1.93, 0xffffff, 0, 0.724); } row(n * 0.66, 0.74, 2); },
    tank() { sub(rr(-0.3, 0.3), 0.52, 0, () => { c('steel', 0.42, 0.26, 0, 0.13, 0, 0x6a7076); c('steel', 0.42, 0.22, 0, 2.3, 0, 0x6a7076); c('steel', 0.05, Math.max(0.1, H - 2.4), 0.2, (H + 2.4) / 2, -0.2, 0x8a9096, 'y', 6); c('paint', 0.03, 0.26, 0.36, 0.2, 0.2, 0xb8960f, 'y', 6);
      if (chance(0.72)) { c('liquid', 0.33, 1.9, 0, 1.24, 0, pk([0x3fae7a, 0x4a9ab0, 0x8aa83a])); s('matte', 0.13, 0.4, 0.11, 0, 1.15, 0, 0x0c0e0b); s('matte', 0.1, 0.12, 0.1, 0.02, 1.68, 0.02, 0x0c0e0b); for (const sx of [-1, 1]) s('matte', 0.04, 0.3, 0.04, sx * 0.17, 1.2, 0.02, 0x0c0e0b); c('glass', 0.36, 1.94, 0, 1.24, 0, 0xb8dccc); }
      else { c('glass', 0.36, 0.3, 0, 0.4, 0, 0xb8dccc); f('glassf', 1.6, 1.6, 0, 0.5, 0xffffff, rr(0, 6)); f('stain', 2.2, 2.2, 0.2, 0.7, 0x7fd0a0); f('slime', 1.2, 1.4, 0, 1.2, 0xffffff, 3.14); }
      solid(0, 0, 0.44, 2.4); }); },
    monitor() { b('paint', 0.86, 0.56, 0.09, 0, 1.52, 0.045, 0x121417); d('screen', 0.76, 0.46, 0, 1.52, 0xffffff, 0, 0.095, pk(['addB', 'add'])); b('paint', 0.76, 0.03, 0.26, 0, 1.06, 0.13, 0x24272b); b('matte', 0.42, 0.02, 0.15, -0.1, 1.085, 0.14, 0x0a0a0b); b('paint', 0.05, 0.2, 0.05, 0, 1.16, 0.03, 0x121417); },
    lockers() { for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.42, col = pk([0x46545e, 0x4e5c66, 0x3e4a54]); b('paint', 0.4, 1.9, 0.44, x, 0.95, 0.22, col); if (chance(0.25)) { b('matte', 0.34, 1.8, 0.01, x, 0.95, 0.442, 0x060606); b('paint', 0.36, 1.84, 0.02, x + 0.33, 0.95, 0.58, col, -1.2); } else { b('paint', 0.36, 1.84, 0.012, x, 0.95, 0.446, col); d('vent', 0.26, 0.12, x, 1.66, 0xffffff, 0, 0.456); b('steel', 0.02, 0.1, 0.02, x + 0.13, 1.0, 0.46, 0x9aa0a4); } } row(1.26, 0.46, 1.9); },
    gas() { if (chance(0.4)) scan('p_propane', pk([-1, 1]) * rr(0.75, 0.95), 0, rr(0.2, 0.35), { h: 0.55 }); const n = 2 + ri(2); for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.27, col = pk([0x74160e, 0x264470, 0x66662a, 0x3a3e42]); c('paint', 0.115, 1.25, x, 0.625, 0.17, col); s('paint', 0.115, 0.1, 0.115, x, 1.25, 0.17, col); c('steel', 0.03, 0.12, x, 1.39, 0.17, 0x9a8a4a, 'y', 6); } b('steel', n * 0.27 + 0.1, 0.02, 0.015, 0, 0.95, 0.3, 0x8a9096); row(n * 0.27, 0.3, 1.4); },
    shower() { const x = rr(-0.6, 0.6); c('paint', 0.025, 2.25, x, 1.125, 0.06, 0xb8960f, 'y', 6); c('paint', 0.022, 0.55, x, 2.25, 0.32, 0xb8960f, 'z', 6); c('paint', 0.13, 0.05, x, 2.2, 0.58, 0xb8960f); b('paint', 0.16, 0.02, 0.02, x + 0.12, 1.55, 0.1, 0xb8960f); c('steel', 0.004, 0.6, x + 0.2, 1.85, 0.1, 0x9aa0a4, 'y', 6); f('hazard', 1.1, 1.1, x, 0.6); d('sDek', 0.8, 0.8, x, 2.6, 0xffffff, 0, 0.012); drips.push({ p: world(x, 2.16, 0.58), fy: 0.02, T: rr(1.5, 4) }); },
    signL() { d(pk(['sBio', 'sSek', 'sDek']), 1.0, 1.0, 0, 2.0, 0xffffff, 0, 0.012); },
    wallvent() { d('vent', 0.7, 0.4, 0, 2.55, 0xffffff, 0, 0.012); b('steel', 0.76, 0.03, 0.04, 0, 2.77, 0.02, 0x4a5056); d('drips', 0.7, 1.2, 0, 1.75); vents.push({ p: world(0, 2.55, 0.1), d: wdir(0, -0.25, 1), t: rr(3, 10) }); },
    boxes() { sub(rr(-0.4, 0.4), 0.42, rr(-0.3, 0.3), () => { if (scan('p_box', 0, 0, 0, { h: 0.42, rot: rr(-0.3, 0.3) })) { scan('p_box', rr(-0.05, 0.05), 0.42, 0, { h: 0.34, rot: rr(-0.5, 0.5) }); if (chance(0.5)) scan('p_box', 0.55, 0, 0.1, { h: 0.3 }); solid(0, 0, 0.36, 0.75, 'crate'); return; } const col = [0x7a6040, 0x6e5638, 0x866a46]; b('matte', 0.5, 0.4, 0.4, 0, 0.2, 0, pk(col)); b('matte', 0.42, 0.32, 0.36, rr(-0.05, 0.05), 0.56, 0, pk(col), rr(-0.3, 0.3)); if (chance(0.5)) b('matte', 0.36, 0.3, 0.3, 0.5, 0.15, 0.1, pk(col), rr(0, 1)); b('paint', 0.5, 0.002, 0.05, 0, 0.401, 0, 0x9a8a5a); solid(0, 0, 0.36, 0.75, 'crate'); }); },
    // ----- Garten -----
    // Gescannte Einrichtung (Poly Haven). Fehlt eine Datei, bleibt die Stelle leer.
    bedframe() { sub(rr(-0.2, 0.2), 0.58, rr(-0.07, 0.07), () => { if (!scan('p_bed', 0, 0, 0, { w: 2.0, rot: lng('p_bed') })) return; solid(-0.5, 0, 0.48, 0.55); solid(0.5, 0, 0.48, 0.55); if (chance(0.45)) scan('p_crutch', pk([-1, 1]) * 1.2, 0, -0.42, { h: 1.3, rot: rr(-0.3, 0.3) }); f('stain', 1.2, 0.8, rr(-0.3, 0.3), 0.2, 0x2a0606, rr(0, 6)); }); },
    crutches() { const x = rr(-0.8, 0.8); scan('p_crutch', x, 0, 0.16, { h: 1.3, rot: rr(-0.3, 0.3) }); if (chance(0.6)) scan('p_medbox', x + pk([-1, 1]) * rr(0.5, 0.9), 0, 0.3, { w: 0.46, rot: rr(-0.5, 0.5) }); },
    wetsign() { sub(rr(-0.7, 0.7), rr(0.7, 1.1), rr(-0.6, 0.6), () => { if (scan('p_sign', 0, 0, 0, { h: 0.62, rot: 0, tilt: chance(0.3) ? 1.45 : 0 })) f('stain', 1.4, 1.0, 0, 0.5, 0x20262a, rr(0, 6)); }); },
    steelshelf() { if (!scan('p_shelf', 0, 0, 0.32, { w: 1.9, rot: lng('p_shelf') })) return; row(1.9, 0.6, 1.9); if (chance(0.5)) scan('p_medbox', rr(-0.5, 0.5), 0, 0.95, { w: 0.46, rot: rr(-0.5, 0.5) }); },
    desk() { const lab = th === 'lab'; sub(rr(-0.25, 0.25), 0.45, 0, () => { if (!scan('p_desk', 0, 0, 0, { w: 1.5, rot: lng('p_desk') })) return; const top = topW('p_desk', 1.5); solid(-0.4, 0, 0.42, top); solid(0.4, 0, 0.42, top);
      scan('p_micro', rr(-0.55, -0.25), top, rr(-0.1, 0.1), { h: 0.42, rot: rr(2.6, 3.7) }); if (lab || chance(0.4)) scan('p_chem', rr(0.15, 0.4), top, rr(-0.12, 0.05), { w: 0.62, rot: lng('p_chem') }); else scan('p_medbox', rr(0.2, 0.45), top, 0, { w: 0.4, rot: rr(-0.4, 0.4) });
      if (scan('p_stool', rr(-0.3, 0.3), 0, rr(0.6, 0.8), { h: 0.56, tilt: chance(0.25) ? 1.5 : 0 })) solid(0, 0.7, 0.22, 0.5); }); },
    drawers() { sub(rr(-0.5, 0.5), 0.34, 0, () => { if (!scan('p_drawer', 0, 0, 0, { w: 0.95, rot: lng('p_drawer') })) return; const top = topW('p_drawer', 0.95); solid(0, 0, 0.45, top); if (chance(0.6)) scan('p_medbox', rr(-0.15, 0.15), top, 0, { w: 0.42, rot: rr(-0.4, 0.4) }); }); },
    cart() { sub(rr(-0.4, 0.4), rr(0.5, 0.7), rr(-0.25, 0.25), () => { if (!scan('p_cart', 0, 0, 0, { w: 1.1, rot: lng('p_cart') })) return; solid(-0.28, 0, 0.36, 0.9, 'crate'); solid(0.28, 0, 0.36, 0.9, 'crate'); if (chance(0.5)) scan('p_box', pk([-1, 1]) * 0.95, 0, rr(-0.1, 0.2), { h: 0.36 }); }); },
    handtruck() { const x = rr(-0.6, 0.6); if (!scan('p_truck', x, 0, 0.3, { h: 1.25, rot: rr(-0.2, 0.2) })) return; solid(x, 0.3, 0.3, 1.2); scan('p_box', x + pk([-1, 1]) * rr(0.65, 0.8), 0, 0.36, { h: 0.4 }); },
    generator() { sub(rr(-0.3, 0.3), 0.55, rr(-0.2, 0.2), () => { if (!scan('p_gen', 0, 0, 0, { w: 0.95, rot: lng('p_gen') })) return; solid(0, 0, 0.5, 0.7, 'crate'); scan('p_propane', pk([-1, 1]) * rr(0.75, 0.95), 0, rr(-0.1, 0.2), { h: 0.55 }); f('stain', 1.3, 1.0, rr(-0.2, 0.2), 0.3, 0x0c0c0c, rr(0, 6)); }); },
    // Jungtannen, Brennnesseln und Unkraut
    saplings() { const n = 1 + ri(2); for (let i = 0; i < n; i++) scan('p_firs', rr(-1.0, 1.0), -0.03, rr(0.3, 1.0), { h: rr(1.5, 2.6), tint: 0x9aa89a }); },
    nettles() { for (let i = 0; i < 3; i++) scan(pk(['p_nettle', 'p_nettle', 'p_weed', 'p_shrub2']), rr(-1.2, 1.2), 0, rr(0.2, 0.9), { h: rr(0.5, 1.0), tint: 0x9aa89a }); },
    weeds() { for (let i = 0; i < 2 + ri(2); i++) scan(pk(['p_weed', 'p_weed', 'p_nettle']), rr(-1.3, 1.3), 0, rr(0.08, 0.3), { h: rr(0.25, 0.55) }); },
    stump() { const x = rr(-0.6, 0.6), z = rr(-0.2, 0.3); if (scan('p_stump', x, -0.04, z, { w: rr(1.1, 1.5), tint: 0x9a9a92 })) { solid(x, z, 0.4, 0.5); for (let i = 0; i < 2; i++) scan('p_fern', x + rr(-0.9, 0.9), 0, z + rr(-0.5, 0.5), { w: rr(0.7, 1.1), tint: 0x9aa89a }); } },
    ferns() { for (let i = 0; i < 4; i++) scan('p_fern', rr(-1.2, 1.2), 0, rr(-0.4, 0.8), { w: rr(0.8, 1.6), tint: 0x9aa89a }); },
    boulder() { const x = rr(-0.5, 0.5), z = rr(-0.1, 0.4), w = rr(0.9, 1.5); if (scan('p_rock', x, -0.06, z, { w, tint: 0x8a8a8a })) solid(x, z, w * 0.3, w * 0.4); },
    snag() { const z = rr(0.1, 0.5); if (scan('p_log', 0, -0.03, z, { w: rr(2.4, 3.2), rot: rr(-0.3, 0.3), tint: 0x9a958e })) for (const px of [-0.8, 0, 0.8]) solid(px, z, 0.3, 0.3); },
    barrier() { const a = rr(-0.25, 0.25); if (scan('p_barrier', -0.75, 0, 0.2, { h: 0.85, rot: a })) { solid(-0.75, 0.2, 0.55, 0.85); if (chance(0.6)) { scan('p_barrier', 0.75, 0, 0.2 + rr(-0.1, 0.1), { h: 0.85, rot: a + rr(-0.2, 0.2) }); solid(0.75, 0.2, 0.55, 0.85); } if (chance(0.5)) scan('p_bag', rr(-0.2, 0.4), 0, 0.75, { h: 0.4 }); } },
    bush() { const x = rr(-0.7, 0.7); if (scan('p_fern', x, 0, 0.45, { w: rr(1.2, 1.8), tint: 0x9aa89a })) { for (let i = 0; i < 2; i++) scan('p_fern', x + rr(-1.1, 1.1), 0, 0.5 + rr(-0.2, 0.5), { w: rr(0.8, 1.3), tint: 0x9aa89a }); scan('p_shrub', x + rr(-0.6, 0.6), 0, 0.3, { w: rr(1.1, 1.6), tint: 0x9aa89a }); return; } for (let i = 0; i < 5; i++) { const r = rr(0.28, 0.56); s('matte', r, r * rr(0.7, 0.95), r, x + rr(-0.5, 0.5), r * 0.7, 0.35 + rr(-0.12, 0.25), pk([0x0c1a0e, 0x10200f, 0x0a150c])); } for (let i = 0; i < 2; i++) put('cut', TPL.quad, 1.5, 1.1, 1, x, 0.6, 0.45, 0x8a9a80, 0, i * 1.57 + 0.4, 0, UV.fern); },
    ivy() { for (let i = 0; i < 2; i++) put('cut', TPL.quad, rr(1.4, 2.2), rr(2.2, 3.6), 1, rr(-0.7, 0.7), rr(1.3, 2.0), 0.04 + i * 0.02, 0xffffff, 0, 0, rr(-0.15, 0.15), UV.ivy); },
    log() { sub(rr(-0.3, 0.3), 0.45, rr(-0.25, 0.25), () => { c('bark', 0.2, 2.3, 0, 0.2, 0, 0x8a7a66, 'x'); c('bark', 0.07, 0.5, 0.5, 0.4, 0.1, 0x8a7a66, 'z', 6); c('matte', 0.17, 0.01, 1.155, 0.2, 0, 0x8a7448, 'x'); d('moss', 1.6, 0.4, 0, 0.36, 0xffffff, 0, 0.14); solid(-0.6, 0, 0.26, 0.42, 'tree'); solid(0.6, 0, 0.26, 0.42, 'tree'); solid(0, 0, 0.26, 0.42, 'tree'); }); },
    stonebench() { b('stone', 1.5, 0.13, 0.46, 0, 0.47, 0.36, 0xb8b4a8); for (const x of [-0.55, 0.55]) b('stone', 0.2, 0.42, 0.4, x, 0.21, 0.36, 0xa8a498); d('moss', 1.2, 0.5, 0, 0.3, 0xffffff, 0, 0.6); row(1.5, 0.56, 0.55); critters.push({ perch: world(rr(-0.5, 0.5), 0.54, 0.36) }); },
    fence() { for (let i = -3; i <= 3; i++) { const x = i * 0.45; b('steel', 0.035, 1.5, 0.035, x, 0.75, 0.1, 0x1a1b1c, 0, rr(-0.03, 0.03), rr(-0.03, 0.03)); put('steel', TPL.cone, 0.035, 0.14, 0.035, x, 1.57, 0.1, 0x1a1b1c); } for (const y of [0.3, 1.3]) b('steel', S, 0.04, 0.03, 0, y, 0.1, 0x1a1b1c); },
  };

  // zusätzliche Lichtquelle (Baustrahler, Brand): reiht sich in die Lampen des Kapitels ein
  const lampAt = (p, color, base, flicker) => L.lamps.push({ x: p.x, y: p.y, z: p.z, color, base, flicker, red: false, em: new THREE.MeshStandardMaterial(), v: 1, ph: rr(0, 10), dark: 0, cone: null, sk: 0 });
  // Ausgebrannter Wagen: die Abschnitte des Wagens in den Sammelnetzen (Lack, Scheiben, Reifen, Leuchten, Kennzeichen) werden auf einen Punkt unter dem Boden
  // zusammengezogen und sind damit unsichtbar; an ihre Stelle tritt das vorbereitete verkohlte Ebenbild ohne Scheiben.
  const burnOut = (car) => { if (!car.husk || !car.parts) return; for (const { bt, a, n } of car.parts) { if (!bt.g) continue; const pa = bt.g.attributes.position; for (let i = a; i < a + n; i++) pa.setXYZ(i, car.x, -30, car.z); pa.needsUpdate = true; } car.husk.visible = true; car.parts = null; if (car.beacon) car.beacon.base = 0; };
  // Lichthof um einen Brand: ein weiches, schwaches Leuchten, das die Luft um die Flammen aufhellt
  const fireGlow = (sps, o, w, h, op) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprite('glow'), transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false })); sp.material.color.setRGB(2.4, 0.9, 0.2); sp.position.copy(o); root.add(sp); sps.push({ sp, w, h, op, ph: rand(0, 6) }); };
  const halo = (key, x, y, z, col, sz = 0.9) => { for (let i = 0; i < 2; i++) put(key, TPL.quad, sz, sz, 1, x, y, z, col, 0, i * 1.5708, 0, UV.halo); };
  const DAY = !!T.day, DUSK = !!T.dusk, LITP = DAY ? 0 : DUSK ? 0.3 : 0.14, C2 = new THREE.Color(), lin = (r, g, bb) => C2.setRGB(r, g, bb).getHex(), dim = (hex) => (DAY ? C2.setHex(hex).multiplyScalar(0.35).getHex() : hex);
  // Blaulichtbalken eines Einsatzwagens: schwarzer Sockel, zwei blaue Hauben, darin Leuchtfelder nach vorn, hinten, zur Seite und nach oben.
  // Die Hälften blitzen im Wechsel (Doppelblitz, siehe beacon); dazu ein Lichtkranz, der Widerschein auf dem Boden und eine blaue Lichtquelle,
  // die Wagen, Boden und Umgebung im selben Takt anstrahlt. set: 0 Streifenwagen, 1 Rettungswagen.
  const lightbar = (set, w, y, z) => { b('paint', w, 0.035, 0.26, 0, y, z, 0x202328); b('paint', 0.07, 0.08, 0.2, 0, y + 0.05, z, 0xd8dcdf); const led = 0x6c92ff;
    for (const sx of [-1, 1]) { const k = 'bl' + (set * 2 + (sx > 0 ? 1 : 0)), x = sx * w * 0.265, lw = w * 0.45;
      b('pane', lw, 0.08, 0.2, x, y + 0.055, z, 0x12287c);
      for (const sz of [-1, 1]) put(k, TPL.quad, lw * 1.1, 0.16, 1, x, y + 0.055, z + sz * 0.104, led, 0, sz > 0 ? 0 : Math.PI, 0, UV.halo);
      put(k, TPL.quad, 0.3, 0.16, 1, x + sx * (lw / 2 + 0.004), y + 0.055, z, led, 0, sx * 1.5708, 0, UV.halo); put(k, TPL.quad, lw * 1.1, 0.3, 1, x, y + 0.098, z, led, -Math.PI / 2, 0, 0, UV.halo);
      halo(k, x, y + 0.08, z, DAY ? 0x1c3a9c : 0x2a5cff, DAY ? 0.9 : 2.0); put(k, TPL.quad, 9, 9, 1, x * 3, 0.03, z, DAY ? 0x060b20 : 0x0e2060, -Math.PI / 2, 0, 0, UV.halo); }
    const p = world(0, y + 0.45, z), lamp = { x: p.x, y: p.y, z: p.z, color: 0x2f5cff, base: DAY ? 18 : 60, flicker: false, red: false, blue: set + 1, em: new THREE.MeshStandardMaterial(), v: 1, ph: 0, dark: 0, cone: null, sk: 0 }; L.lamps.push(lamp); if (curCar) curCar.beacon = lamp; };
  // Rad: Reifen mit runder Schulter, Felge mit sechs Speichen, Bremsscheibe und Nabe
  const wheel = (x, z, r, burnt) => { const sx = Math.sign(x), rim = burnt ? 'matte' : 'steel', rc = burnt ? 0x1c1714 : 0xb8bec4;
    put('matte', TPL.tyre2, r, 0.21, r, x, r, z, burnt ? 0x100e0d : 0x0c0c0d, 0, 0, Math.PI / 2); put('matte', TPL.c16, r * 0.64, 0.17, r * 0.64, x, r, z, 0x101112, 0, 0, Math.PI / 2); // Reifen, Felgenbett
    put(rim, TPL.c16, r * 0.655, 0.02, r * 0.655, x + sx * 0.08, r, z, rc, 0, 0, Math.PI / 2); put('matte', TPL.c16, r * 0.57, 0.022, r * 0.57, x + sx * 0.083, r, z, 0x0e0f10, 0, 0, Math.PI / 2); // Felgenhorn, dahinter das dunkle Felgenbett
    put(rim, TPL.c16, r * 0.44, 0.012, r * 0.44, x + sx * 0.05, r, z, burnt ? 0x15110f : 0x7a7e82, 0, 0, Math.PI / 2); // Bremsscheibe
    for (let k = 0; k < 5; k++) { const a = k * 1.2566 + z, cy = Math.cos(a), cz = Math.sin(a); for (const d of [-0.035, 0.035]) b(rim, 0.028, r * 0.5, 0.03, x + sx * 0.09, r + cy * r * 0.33 - cz * d, z + cz * r * 0.33 + cy * d, rc, 0, a); } // fünf Doppelspeichen
    put(rim, TPL.c8, r * 0.16, 0.06, r * 0.16, x + sx * 0.088, r, z, rc, 0, 0, Math.PI / 2); };
  // Fahrzeug aus einer Schablone: Blech, Scheiben, Fugen, Flankenstreifen, Radkästen mit Radlaufkante, Räder und ein Innenraum, den man durch die Scheiben sieht
  const vehicle = (T, col, o = {}) => { const S = T.S, m = o.burnt ? 'char' : o.solid ? 'lack' : 'car';
    put(m, T.body, 1, 1, 1, 0, 0, 0, col); if (!o.burnt) put('cglass', T.glass, 1, 1, 1, 0, 0, 0, 0x121a1e); put('matte', T.trim, 1, 1, 1, 0, 0, 0, 0x08080a); put(o.band ? 'paint' : m, T.band, 1, 1, 1, 0, 0, 0, o.band || col);
    for (const zc of S.wheels) { b('matte', 2 * S.wm - 0.14, S.R + 0.16, 2 * S.R - 0.03, 0, S.axle + 0.16, zc, 0x040404); for (const sx of [-1, 1]) { wheel(sx * (S.wm - 0.125), zc, o.burnt ? S.axle * 0.8 : S.axle, o.burnt);
        for (let a = 0; a < 8; a++) { const t = (a + 0.5) * Math.PI / 8; b(m, 0.03, 0.04, S.R * 0.41, sx * (S.wm * 0.985 + 0.004), S.axle + (S.R + 0.012) * Math.sin(t), zc + (S.R + 0.012) * Math.cos(t), col, 0, Math.PI / 2 - t); } } } // Radlaufkante
    // Innenraum: Boden, Türverkleidungen, Armaturenbrett mit Lenkrad, Sitze mit Kopfstützen, Dachhimmel
    const van = S.rear[0] < -8, zF = S.wind[0] - 0.04, zR = van ? S.side[S.side.length - 1][1] - 0.12 : S.rear[1] + 0.05, zm = (zF + zR) / 2, len = zF - zR, A = S.at(zm), yF = S.at(zF).yb, sy = A.yb - 0.4, ic = o.burnt ? 0x070606 : 0x0d0d0f, sm = o.burnt ? 'matte' : 'cloth', sc = o.burnt ? 0x0a0807 : pk([0x1c1d20, 0x28241f, 0x3c382f, 0x17191c, 0x4c453a]);
    b('matte', 2 * A.wm - 0.16, sy - 0.37, len, 0, (sy + 0.23) / 2, zm, ic); for (const sx of [-1, 1]) b('matte', 0.05, yF - 0.33, len, sx * (A.wm * 0.945 - 0.07), (yF + 0.27) / 2, zm, o.burnt ? 0x0a0908 : 0x141517);
    b('matte', 2 * A.wm * 0.9 - 0.12, 0.24, 0.42, 0, yF - 0.11, zF - 0.19, o.burnt ? 0x080707 : 0x101113); c('matte', 0.022, 0.3, 0.36, yF - 0.01, zF - 0.42, 0x0a0a0b, 'z', 6); put('matte', TPL.tyre, 0.185, 0.185, 0.185, 0.36, yF + 0.05, zF - 0.56, 0x09090a, -0.42, 0, 0);
    const zs1 = zF - 0.98; for (const sx of [-1, 1]) { b(sm, 0.5, 0.14, 0.5, sx * 0.37, sy, zs1, sc); b(sm, 0.48, 0.56, 0.11, sx * 0.37, sy + 0.33, zs1 - 0.3, sc, 0, -0.2); b(sm, 0.25, 0.17, 0.09, sx * 0.37, sy + 0.7, zs1 - 0.39, sc); }
    if (len > 2) { const zs2 = zs1 - 0.8; b(sm, 1.32, 0.14, 0.48, 0, sy, zs2, sc); b(sm, 1.32, 0.5, 0.11, 0, sy + 0.3, zs2 - 0.28, sc, 0, -0.26); for (const sx of [-1, 1]) b(sm, 0.24, 0.15, 0.09, sx * 0.4, sy + 0.6, zs2 - 0.36, sc); }
    if (van) b('matte', 2 * A.wm - 0.2, A.yt - 0.55, 0.05, 0, (A.yt + 0.35) / 2, zR + 0.03, ic); // Trennwand hinter dem Fahrerhaus
    const h0 = S.wind[1] - 0.05, h1 = van ? zR : S.rear[0] + 0.05, Ah = S.at((h0 + h1) / 2); b('matte', 2 * Ah.wt - 0.06, 0.03, h0 - h1, 0, Ah.yt - 0.05, (h0 + h1) / 2, o.burnt ? 0x080707 : 0x34353a);
    // für Schüsse: die Karosserie selbst wird getroffen (Einschusslöcher sitzen auf dem Blech), und das Fahrzeug hält nur begrenzt viel aus
    const rg = T.rg || (T.rg = [T.body, T.glass].map(o => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; })); // Dreiecke der Karosserie und der Scheiben, nur zum Treffen
    if (o.ghost) return; // ausgebranntes Ebenbild eines vorhandenen Wagens: kein neuer Eintrag
    const c0 = world(0, 0, 0); curCar = { kind: 'car', T, M: SLOT.clone(), rg, x: c0.x, z: c0.z, hp: o.burnt ? 0 : 420, hp0: 420, burn: !!o.burnt, blown: !!o.burnt, st: 0 }; L.cars.push(curCar); }; // ausgebrannte Wracks gehen nicht mehr hoch
  // Türme: die Mauerfelder rund um jeden Turmkern
  // Fernsicht über den Dächern: zwei Kirchtürme der Altstadt (gotischer Spitzhelm, barocke Haube) und Dachfirste dahinter
  const skyline = () => { SHADE = 1; const W = L.w * S, D = L.h * S;
    slot(W + 34, D + 6, 0.3); bw('sandstone', 8, 34, 8, 0, 17, 0, [0.95, 0.93, 0.92]); for (const y of [12, 22, 31]) bw('facade', 8.5, 0.5, 8.5, 0, y, 0, STONE2); for (let a = 0; a < 4; a++) sub(0, 0, a * 1.5708, () => { b('matte', 1.3, 4.2, 0.2, 0, 26.6, 4.0, 0x15171a); put('facade', TPL.ped, 2.6, 3.2, 0.3, 0, 34, 3.9, STONE); });
    put('slate', TPL.cone, 5.4, 19, 5.4, 0, 43.5, 0, 0xffffff, 0, 0.7854, 0); c('steel', 0.06, 2.4, 0, 54, 0, 0x8a7a3a, 'y', 6); bw('sandstone', 13, 17, 30, -4, 8.5, 20, [0.9, 0.88, 0.87]); bw('slate', 13.6, 0.4, 16.6, -7.6, 20.8, 20, 0xffffff, 2.4, 0, 0, 0.84); bw('slate', 13.6, 0.4, 16.6, -0.4, 20.8, 20, 0xffffff, 2.4, 0, 0, -0.84);
    slot(-36, D - 20, -0.2); bw('facade', 7, 27, 7, 0, 13.5, 0, onPl(0xe2dccb, 0.9)); for (const y of [9, 18, 26.6]) bw('facade', 7.5, 0.45, 7.5, 0, y, 0, STONE); for (let a = 0; a < 4; a++) sub(0, 0, a * 1.5708, () => b('matte', 1.1, 3.6, 0.2, 0, 22.4, 3.5, 0x15171a));
    put('slate', TPL.c8, 4.2, 2.6, 4.2, 0, 28.3, 0, 0xffffff, 0, 0.3927, 0); put('slate', TPL.dome, 0.93, 1.15, 0.93, 0, 29.6, 0, 0xffffff); put('facade', TPL.c8, 1.2, 2.6, 1.2, 0, 35.6, 0, onPl(0xe2dccb, 0.9), 0, 0.3927, 0); put('slate', TPL.dome, 0.33, 0.5, 0.33, 0, 36.9, 0, 0xffffff); c('steel', 0.05, 2.2, 0, 40.2, 0, 0x8a7a3a, 'y', 6);
    for (const [x, z, w, d, hh, ry] of [[-20, -8, 46, 12, 13, 0.1], [W / 2, D + 22, 90, 12, 15, 0], [W + 20, 20, 12, 60, 14, 0], [-22, D + 4, 14, 40, 13, 0]]) { slot(x, z, ry); bw('facade', w, hh, d, 0, hh / 2, 0, onPl(0xd6cfbd, 0.85)); const lw = Math.min(w, d), ln = Math.max(w, d), rot = w >= d ? 0 : 1.5708; sub(0, 0, rot, () => { for (const sx of [-1, 1]) bw('roof', ln + 0.6, 0.3, lw * 0.72, 0, hh + lw * 0.2, sx * lw * 0.26, [0.82, 0.74, 0.7], 3, 0, sx * 0.66); }); } };
  const HT = new Set(); if (th === 'city') for (let r = 0; r < L.h; r++) for (let cc = 0; cc < L.w; cc++) if (L.ch(cc, r) === 'J') for (let a = -1; a < 2; a++) for (let bb = -1; bb < 2; bb++) HT.add((cc + a) + ',' + (r + bb));
  const TRIM = 0x9d5b4a, TRIM2 = 0x87493b, SLATE = 0x414750, BEAM = 0x2b1d15;
  const SK = 0.2, onPl = (hex, k = 1) => { C2.setHex(hex); return [C2.r / 0.407 * k, C2.g / 0.366 * k, C2.b / 0.352 * k]; }; // Farbton auf dem hellen Putz/Glattstein
  const STONE = onPl(0xb26b57), STONE2 = onPl(0x9a5847), WOODW = 0xe9e6dc;
  // Quader mit Textur im Weltmaß (eine Kachel je `tile` Meter): zusammengesetzte Wandflächen laufen nahtlos durch
  const bw = (key, w, h, d, x, y, z, col = 0xffffff, tile = 3, ry = 0, rx = 0, rz = 0) => {
    if (key === 'sandstone' && tile === 3) tile = 1.5; // Quader des Schlosses: rund 40 cm hohe Lagen
    put(key, TPL.box, w, h, d, x, y, z, col, rx, ry, rz); const U = BATCH.get(CH + '|' + key).u, P = TPL.box.p, N = TPL.box.n; let j = U.length - 72;
    for (let i = 0; i < 108; i += 3, j += 2) { const px = x + P[i] * w, py = y + P[i + 1] * h, pz = z + P[i + 2] * d; if (Math.abs(N[i]) > 0.5) { U[j] = pz / tile; U[j + 1] = py / tile; } else if (Math.abs(N[i + 1]) > 0.5) { U[j] = px / tile + 0.5; U[j + 1] = pz / tile; } else { U[j] = px / tile + 0.5; U[j + 1] = py / tile; } }
  };
  // Wandschale vor der Mauer, mit rechteckigen Öffnungen: so sitzen die Fenster wirklich in einer Laibung
  const skin = (key, y0, y1, holes, col) => {
    const ys = [y0, y1]; for (const h of holes) ys.push(h.y - h.h / 2, h.y + h.h / 2); ys.sort((a, bb) => a - bb);
    for (let i = 0; i < ys.length - 1; i++) { const a = Math.max(ys[i], y0), bb = Math.min(ys[i + 1], y1); if (bb - a < 1e-3) continue; const ym = (a + bb) / 2, act = holes.filter(h => ym > h.y - h.h / 2 && ym < h.y + h.h / 2).sort((p, q) => p.x - q.x); let x = -S / 2;
      for (const h of act) { const hx = h.x - h.w / 2; if (hx - x > 1e-3) bw(key, hx - x, bb - a, SK, (x + hx) / 2, ym, SK / 2, col); x = h.x + h.w / 2; }
      if (S / 2 - x > 1e-3) bw(key, S / 2 - x, bb - a, SK, (x + S / 2) / 2, ym, SK / 2, col); }
  };
  // Fenster in der Laibung: Scheiben je Flügel (leicht verkippt, jede spiegelt anders), Holzrahmen, Kämpfer, Sohlbank;
  // wahlweise steinernes Fensterkreuz, Gewände, Giebel, Gitter, Läden, Vorhänge, Licht
  const winDeep = (x, y, w, h, o = {}) => {
    const fc = o.frame || STONE, wood = o.wood || WOODW, tr = h > 1.7 || o.kreuz ? y + h * 0.18 : null, lo = y - h / 2, hi = y + h / 2;
    const rows = tr === null ? [[y, h]] : [[(lo + tr) / 2, tr - lo], [(tr + hi) / 2, hi - tr]];
    for (const sx of [-1, 1]) for (const [py, ph] of rows) b('pane', w / 2, ph, 0.012, x + sx * w / 4, py, 0.03, 0x202a33, rr(-0.014, 0.014), rr(-0.014, 0.014));
    if (o.lit) put('addC', TPL.quad, w, h, 1, x, y, 0.046, o.lit, 0, 0, 0, UV.lit); else if (o.curt) for (const sx of [-1, 1]) b('matte', w * 0.2, h * 0.96, 0.006, x + sx * w * 0.39, y, 0.043, o.curt);
    const fw = 0.055; b('paint', w, fw, 0.05, x, hi - fw / 2, 0.07, wood); b('paint', w, fw, 0.05, x, lo + fw / 2, 0.07, wood); for (const sx of [-1, 1]) b('paint', fw, h, 0.05, x + sx * (w / 2 - fw / 2), y, 0.07, wood);
    if (o.kreuz) { bw('facade', 0.13, h, SK - 0.03, x, y, 0.03 + (SK - 0.03) / 2, fc); bw('facade', w, 0.13, SK - 0.03, x, tr, 0.03 + (SK - 0.03) / 2, fc); for (const sx of [-1, 1]) b('paint', 0.03, tr - lo, 0.03, x + sx * w / 4, (lo + tr) / 2, 0.06, wood); }
    else { b('paint', 0.075, h, 0.06, x, y, 0.075, wood); if (tr !== null) b('paint', w, 0.07, 0.06, x, tr, 0.075, wood); if (o.sprossen) for (const sx of [-1, 1]) b('paint', w / 2, 0.025, 0.03, x + sx * w / 4, (lo + (tr === null ? hi : tr)) / 2, 0.06, wood); }
    bw('facade', w + 0.22, 0.08, SK + 0.1, x, lo, (SK + 0.1) / 2, fc);
    if (o.surround) { const t = o.t || 0.14, zc = SK + 0.02; bw('facade', w + 2 * t, t, 0.04, x, hi + t / 2, zc, fc); for (const sx of [-1, 1]) bw('facade', t, h, 0.04, x + sx * (w / 2 + t / 2), y, zc, fc); }
    if (o.ped) { bw('facade', w + 0.5, 0.1, 0.16, x, hi + 0.2, SK + 0.08, fc); put('facade', TPL.ped, w + 0.44, 0.38, 0.1, x, hi + 0.25, SK + 0.05, fc); }
    if (o.bars) { for (let i = 0; i < 4; i++) b('matte', 0.03, h, 0.03, x - w / 2 + (i + 0.5) * w / 4, y, SK - 0.04, 0x141414); b('matte', w, 0.03, 0.03, x, y, SK - 0.04, 0x141414); }
    if (o.shut) for (const sx of [-1, 1]) { const px = x + sx * (w * 0.75 + 0.03 + (o.surround ? o.t || 0.14 : 0)); bw('planks', w * 0.5, h, 0.04, px, y, SK + 0.02, o.shut, 1.2); for (const fy of [-0.33, 0.33]) b('matte', w * 0.5, 0.05, 0.015, px, y + fy * h, SK + 0.045, 0x1a1a1a); }
  };
  // Fenster als Bauteil: Scheibe, Gewände, Sohlbank, Sprossen; wahlweise steinernes Fensterkreuz, Giebel, Gitter, Läden, Vorhänge, Licht
  const win = (x, y, w, h, o = {}) => {
    const fc = o.frame || 0xd9d5c9, t = o.t || 0.1, z0 = o.z || 0;
    b('pane', w, h, 0.02, x, y, z0 + 0.012, 0x202a33, rr(-0.012, 0.012), rr(-0.012, 0.012));
    if (o.lit) put('addC', TPL.quad, w, h, 1, x, y, z0 + 0.027, o.lit, 0, 0, 0, UV.lit);
    else if (o.curt) for (const sx of [-1, 1]) b('matte', w * 0.24, h * 0.95, 0.008, x + sx * w * 0.37, y, z0 + 0.025, o.curt);
    b('matte', w + 2 * t, t, 0.08, x, y + h / 2 + t / 2, z0 + 0.04, fc); b('matte', w + 2 * t + 0.14, 0.07, 0.15, x, y - h / 2 - 0.035, z0 + 0.075, fc); for (const sx of [-1, 1]) b('matte', t, h, 0.08, x + sx * (w / 2 + t / 2), y, z0 + 0.04, fc);
    if (o.kreuz) { b('matte', 0.09, h, 0.06, x, y, z0 + 0.03, fc); b('matte', w, 0.09, 0.06, x, y + h * 0.17, z0 + 0.03, fc); }
    else { b('matte', 0.04, h, 0.035, x, y, z0 + 0.03, 0xe6e2d6); b('matte', w, 0.035, 0.035, x, y + h * 0.2, z0 + 0.03, 0xe6e2d6); }
    if (o.ped) { b('matte', w + 2 * t + 0.24, 0.09, 0.16, x, y + h / 2 + t + 0.045, z0 + 0.08, fc); put('matte', TPL.ped, w + 2 * t + 0.2, 0.36, 0.1, x, y + h / 2 + t + 0.09, z0 + 0.05, fc); }
    if (o.bars) { for (let i = 0; i < 4; i++) b('matte', 0.028, h, 0.028, x - w / 2 + (i + 0.5) * w / 4, y, z0 + 0.085, 0x121212); b('matte', w, 0.028, 0.028, x, y, z0 + 0.085, 0x121212); }
    if (o.shut) for (const sx of [-1, 1]) { const px = x + sx * (w / 2 + t + w * 0.25 + 0.012); b('matte', w * 0.5, h, 0.035, px, y, z0 + 0.03, o.shut); for (const fy of [-0.25, 0.25]) b('matte', w * 0.38, h * 0.36, 0.012, px, y + fy * h, z0 + 0.052, C2.setHex(o.shut).multiplyScalar(0.72).getHex()); }
  };
  const portal = () => { // Schlossportal: Pilaster, Gebälk, Dreiecksgiebel, Wappen
    for (const sx of [-1, 1]) { bw('facade', 0.5, 4.2, 0.32, sx * 1.78, 2.1, SK + 0.16, STONE); bw('facade', 0.62, 0.3, 0.4, sx * 1.78, 0.15, SK + 0.2, STONE2); bw('facade', 0.62, 0.22, 0.4, sx * 1.78, 4.2, SK + 0.2, STONE2); }
    bw('facade', 4.4, 0.5, 0.46, 0, 4.56, SK + 0.23, STONE); bw('facade', 4.6, 0.12, 0.56, 0, 4.87, SK + 0.28, STONE2); put('facade', TPL.ped, 4.2, 1.2, 0.36, 0, 4.93, SK + 0.18, STONE);
    bw('facade', 0.74, 0.62, 0.1, 0, 5.52, SK + 0.4, STONE2); put('facade', TPL.ped, 0.74, 0.36, 0.1, 0, 5.21, SK + 0.35, STONE2, 0, 0, Math.PI); bw('facade', 0.54, 0.48, 0.05, 0, 5.52, SK + 0.46, onPl(0xd9d2c0)); b('paint', 0.54, 0.16, 0.02, 0, 5.52, SK + 0.5, 0x8a2318); c('facade', 0.1, 0.9, 0, 5.9, SK + 0.42, STONE, 'x', 6); d('sHalt', 1.15, 1.15, 2.7, 2.0, 0xffffff, 0, SK + 0.02);
  };
  // Eine Wandfläche der Stadt. nz: die Wand läuft in x-Richtung; base: Fußpunkt (im Graben tiefer). Vor die Mauer kommt eine Schale mit
  // Fensteröffnungen. Für Bürgerhäuser liefert die Funktion eine zweite, die das Erdgeschoss fertigstellt, sobald klar ist, ob ein Laden oder
  // eine Haustür davor sitzt.
  const GD = L.def.geo || null;
  const FAR = GD ? 210 : T.day ? 170 : T.dusk ? 120 : 54; // Sichtweite der Ausstattung: bei Tag und Dämmerung reicht der Blick über den ganzen Platz
  const HALL = L.def.hall || null, isHall = (wc, wr) => !!HALL && wr >= HALL.r && wc >= HALL.c0 && wc <= HALL.c1;
  const cityWall = (schloss, wc, wr, nz, base = 0, isDoor = false) => {
    const keepS = SHADE; SHADE = 1; let ground = null;
    const lit = () => (!DAY && chance(LITP) ? pk([0xb08a58, 0x9a7848, 0xb89a68]) : 0), curt = () => (chance(0.45) ? pk([0xd8d4c8, 0xc8c2b0, 0xb8b0a0, 0xa89a8a]) : 0), idx = nz ? wc : wr;
    if (HT.has(wc + ',' + wr)) { // Turmsockel: der Schaft geht darüber weiter
      skin('sandstone', base, H, [{ x: 0, y: 2.5, w: 1.0, h: 1.35 }, { x: 0, y: 7.0, w: 1.1, h: 2.1 }], 0xffffff); if (!base) bw('facade', S, 0.9, 0.08, 0, 0.45, SK + 0.04, STONE2);
      winDeep(0, 2.5, 1.0, 1.35, { kreuz: 1, surround: 1, t: 0.13, bars: 1 }); winDeep(0, 7.0, 1.1, 2.1, { kreuz: 1, surround: 1, lit: lit(), curt: curt() });
    } else if (schloss) { // Schlossflügel: Sockel, drei Fensterreihen mit Steinkreuzen, Gesimse, Obergeschoss, steiles Schieferdach, Zwerchhäuser mit Schweifgiebel
      const HS = H + 3.5, holes = [{ x: 0, y: 11.4, w: 1.25, h: 2.3 }]; if (!isDoor) holes.push({ x: 0, y: 2.5, w: 1.0, h: 1.35 }, { x: 0, y: 7.0, w: 1.25, h: 2.5 });
      b('sandstone', S, 3.5, 0.3, 0, H + 1.75, -0.15, 0xffffff); skin('sandstone', isDoor ? 4.4 : base, HS, holes, 0xffffff);
      if (!isDoor) { if (!base) bw('facade', S, 0.9, 0.08, 0, 0.45, SK + 0.04, STONE2); winDeep(0, 2.5, 1.0, 1.35, { kreuz: 1, surround: 1, t: 0.13, bars: 1 }); winDeep(0, 7.0, 1.25, 2.5, { kreuz: 1, surround: 1, t: 0.16, ped: 1, lit: lit(), curt: curt() }); }
      winDeep(0, 11.4, 1.25, 2.3, { kreuz: 1, surround: 1, t: 0.16, lit: lit(), curt: curt() });
      bw('facade', S, 0.22, 0.1, 0, 4.85, SK + 0.05, STONE); bw('facade', S, 0.22, 0.1, 0, 9.4, SK + 0.05, STONE); bw('facade', S, 0.4, 0.6, 0, HS - 0.1, 0.3, STONE); bw('facade', S, 0.14, 0.82, 0, HS + 0.15, 0.41, STONE2);
      bw('slate', S, 0.14, 6.4, 0, HS + 2.5, -1.25, 0xffffff, 2.4, 0, 0.94);
      if (((idx % 7) + 7) % 7 === 3) { const y0 = HS + 0.2, zf = SK;
        bw('sandstone', 2.9, 3.4, 2.8, 0, y0 + 1.7, zf - 1.4, 0xffffff); win(0, y0 + 1.65, 1.1, 2.0, { frame: 0xb26b57, kreuz: 1, t: 0.14, lit: lit(), z: zf }); bw('facade', 3.1, 0.2, 2.9, 0, y0 + 3.5, zf - 1.4, STONE);
        bw('sandstone', 1.9, 2.0, 2.8, 0, y0 + 4.6, zf - 1.4, 0xffffff); win(0, y0 + 4.55, 0.8, 1.2, { frame: 0xb26b57, kreuz: 1, t: 0.12, z: zf }); bw('facade', 2.1, 0.16, 2.9, 0, y0 + 5.68, zf - 1.4, STONE);
        bw('sandstone', 1.0, 1.1, 2.8, 0, y0 + 6.3, zf - 1.4, 0xffffff); put('facade', TPL.ped, 1.3, 0.7, 2.9, 0, y0 + 6.85, zf - 1.4, STONE); put('facade', TPL.cone, 0.1, 0.9, 0.1, 0, y0 + 7.95, zf - 0.15, STONE2);
        for (const sx of [-1, 1]) { c('facade', 0.5, 0.3, sx * 1.2, y0 + 3.95, zf - 0.15, STONE, 'z'); c('facade', 0.34, 0.3, sx * 0.72, y0 + 5.98, zf - 0.15, STONE, 'z'); put('facade', TPL.cone, 0.08, 0.7, 0.08, sx * 1.4, y0 + 3.75, zf - 0.05, STONE2); }
      } else if (chance(0.3)) { bw('slate', 0.9, 0.9, 1.0, 0, HS + 1.75, -0.6, 0xffffff, 2.4); win(0, HS + 1.75, 0.5, 0.5, { frame: 0x5a5e66, t: 0.06, z: -0.1 }); }
    } else if (HALL && wr >= HALL.r && wc >= HALL.c0 && wc <= HALL.c1) { // Stadthalle gegenüber dem Schloss: Pfeilerreihe mit Glasfront, Sandsteinverkleidung mit hohen Fensterschlitzen, Flachdach mit Staffelgeschoss
      const foyer = nz && wr === HALL.r && wc >= HALL.f0 && wc <= HALL.f1, CLAD = [1.13, 1.1, 1.08], BAND = onPl(0xc4927f), dk = 0x24282c, zinc = 0x3a3f44, p0 = world(0, 0, 0), p1 = world(1, 0, 0), sg = (nz ? p1.x - p0.x : p1.z - p0.z) > 0 ? 1 : -1;
      if (foyer) { const gh = H - 0.7; b('pane', S, gh, 0.02, 0, gh / 2, 0.05, 0x18202a); for (const x of [-1.5, -0.5, 0.5, 1.5]) b('matte', 0.07, gh, 0.1, x, gh / 2, 0.09, dk); for (let y = 0.06; y < gh; y += 1.22) b('matte', S, 0.06, 0.1, 0, y, 0.09, dk);
        for (const x of [-1, 0, 1]) b('steel', 0.03, 0.5, 0.05, x - 0.42, 1.1, 0.15, 0xb4bac0); bw('facade', S, 0.7, SK + 0.3, 0, H - 0.35, (SK + 0.3) / 2, BAND); b('steel', S, 0.12, 2.0, 0, 3.72, 1.0, zinc); b('matte', S, 0.3, 0.06, 0, 3.52, 1.97, dk);
        if (wc === HALL.f0 + 1) d('sHalle', 3.2, 3.2, sg * 1.5, 4.55, 0xffffff, 0, 2.01); }
      else { b('pane', S, 3.5, 0.02, 0, 2.05, 0.04, 0x18202a); for (const x of [-0.75, 0.75]) b('matte', 0.06, 3.5, 0.08, x, 2.05, 0.07, dk); b('matte', S, 0.06, 0.08, 0, 2.8, 0.07, dk); bw('facade', S, 0.3, 0.14, 0, 0.15, 0.07, STONE2);
        for (const sx of [-1, 1]) bw('sandstone', 0.3, 3.8, 0.44, sx * 1.35, 1.9, 0.22, CLAD); bw('facade', S, 0.7, SK + 0.14, 0, 4.15, (SK + 0.14) / 2, BAND);
        const holes = [-0.75, 0.75].map(x => ({ x, y: 7.35, w: 0.8, h: 3.7 })); skin('sandstone', 4.5, H, holes, CLAD); for (const o of holes) winDeep(o.x, o.y, o.w, o.h, { wood: 0x2a2e32, frame: STONE2, lit: lit() }); }
      b('steel', S, 0.3, 1.1, 0, H + 0.15, 0.3, zinc); b('matte', S, 0.1, 3.2, 0, H + 0.02, -1.6, 0x2c2e30); bw('facade', S, 1.7, 0.3, 0, H + 1.15, -1.5, onPl(0xd6d0c2)); b('pane', S * 0.92, 0.95, 0.02, 0, H + 1.2, -1.34, 0x18202a); b('steel', S, 0.12, 2.4, 0, H + 2.06, -1.7, zinc);
    } else { // Bürgerhaus, je drei Felder (9 m) breit, traufständig: Putz in gedeckten Tönen, Fenstergewände aus rotem Sandstein, Ziegeldach mit Gauben
      const unit = Math.floor(idx / 3), pos = ((idx % 3) + 3) % 3, hid = (nz ? unit * 7 + wr * 13 : unit * 11 + wc * 5) + 700, hr = rng(hid * 977 + 13), h = []; for (let i = 0; i < 11; i++) h.push(hr());
      const tint = onPl([0xe9e3d3, 0xe0d2a8, 0xdcbba2, 0xd3d5cf, 0xe8dcc0, 0xcfa890, 0xf0ece2, 0xd8c9a4, 0xe4d9c6][Math.floor(h[7] * 9)], 0.9), dark = [tint[0] * 0.6, tint[1] * 0.6, tint[2] * 0.6];
      const two = h[0] < 0.55, timber = h[4] < 0.12, fk = h[1] < 0.62 ? 1 : h[1] < 0.82 ? 0 : 2, frame = timber ? [0.5, 0.42, 0.36] : [onPl(0xe2ded2), STONE, onPl(0xb9b3a5)][fk], shut = !two && !timber && h[2] < 0.28 ? [[0.42, 0.62, 0.46], [0.9, 0.42, 0.36], [0.5, 0.6, 0.72], [0.8, 0.74, 0.6]][Math.floor(h[3] * 4)] : 0, extra = h[5] < 0.3, slate = h[6] < 0.18, roofC = slate ? 0xffffff : [[1, 1, 1], [0.88, 0.82, 0.8], [0.76, 0.68, 0.64]][Math.floor(h[6] * 3)], stoneGF = !timber && h[9] < 0.45;
      const nF = extra ? 4 : 3, He = H + (extra ? 3.5 : 0), p0 = world(0, 0, 0), p1 = world(1, 0, 0), along = nz ? p1.x - p0.x : p1.z - p0.z, sg = along > 0 ? 1 : -1, bs = pos === 0 ? -sg : pos === 2 ? sg : 0;
      const xs = two ? [-0.74, 0.74] : [0], w = two ? 0.84 : timber ? 0.95 : 1.08, wh = 1.78, wo = (lt) => ({ frame, surround: !timber, t: 0.12, lit: lt, curt: curt(), shut, sprossen: h[1] < 0.5, wood: timber ? 0xd8d2c2 : WOODW }), holes = [];
      for (let k = 1; k < nF; k++) for (const x of xs) holes.push({ x, y: 3.5 * k + 1.85, w, h: wh });
      if (extra) b('facade', S, 3.5, 0.3, 0, H + 1.75, -0.15, tint);
      skin('facade', 3.5, He, holes, tint); for (const o of holes) winDeep(o.x, o.y, o.w, o.h, wo(lit()));
      if (timber) { const bm = [0.5, 0.42, 0.36], zt = SK + 0.02; for (let k = 1; k <= nF; k++) bw('planks', S, 0.2, 0.05, 0, 3.5 * k - (k === nF ? 0.1 : 0), zt, bm, 1.5);
        for (let k = 1; k < nF; k++) { const yc = 3.5 * k + 1.75; for (const sx of [-1.41, 1.41]) bw('planks', 0.18, 3.3, 0.05, sx, yc, zt, bm, 1.5); if (!two) for (const sx of [-0.72, 0.72]) bw('planks', 0.14, 3.3, 0.045, sx, yc, zt, bm, 1.5); bw('planks', S, 0.13, 0.04, 0, yc - 0.95, zt, bm, 1.5); if (!two) for (const sx of [-1, 1]) bw('planks', 0.13, 2.2, 0.04, sx * 1.07, yc + 0.5, zt, bm, 1.5, 0, 0, sx * 0.24); } }
      else { bw('facade', S, 0.16, 0.07, 0, 3.52, SK + 0.035, fk === 1 ? STONE : dark); if (fk === 1 && h[10] < 0.5) for (let k = 2; k < nF; k++) bw('facade', S, 0.1, 0.05, 0, 3.5 * k + 0.82, SK + 0.025, STONE); } // Gurtgesims, teils Sohlbankgesims
      if (bs) { const bx = bs * 1.38; if (extra) bw('facade', 0.24, 3.5, 3.1, bx, H + 1.75, -1.55, tint); put('facade', TPL.gable, 0.24, 1, 1, bx, He, 0, tint); if (!timber) bw('facade', 0.26, He, 0.05, bs * 1.37, He / 2, SK + 0.025, dark); } // Brandwand und Lisene an der Hausgrenze
      bw('facade', S, 0.22, 0.42, 0, He - 0.11, SK + 0.21, fk === 1 ? STONE : dark); b('matte', S, 0.1, 0.56, 0, He + 0.03, 0.28, 0x3a3632); c('steel', 0.065, S, 0, He - 0.02, 0.6, 0x50565a, 'x', 6); bw(slate ? 'slate' : 'roof', S, 0.12, 4.62, 0, He + 1.3, -1.12, roofC, slate ? 2.4 : 3, 0, 0.658);
      if (h[8] < 0.62) { bw('facade', 1.1, 1.15, 1.3, 0, He + 1.6, -0.45, tint); win(0, He + 1.62, 0.66, 0.74, { frame: 0xd9d5c9, t: 0.07, z: 0.2, lit: lit() }); bw(slate ? 'slate' : 'roof', 1.4, 0.08, 1.6, 0, He + 2.24, -0.5, roofC, 3); } // Gaube in jeder Fensterachse
      if (pos === 1 && h[10] < 0.6) { bw('sandstone', 0.55, 1.6, 0.55, 0.6, He + 2.7, -2.3, [0.8, 0.8, 0.8], 1.5); b('matte', 0.65, 0.08, 0.65, 0.6, He + 3.52, -2.3, 0x2c2a28); }
      if (pos === 0) { c('steel', 0.045, He, bs * 1.2, He / 2, SK + 0.1, 0x50565a, 'y', 6); if (T.rain) { d('drips', 0.6, 1.4, bs * 1.2, 0.8, 0xffffff, 0, SK + 0.01); drips.push({ p: world(bs * 1.2, 0.3, SK + 0.16), fy: 0.02, T: rr(0.2, 0.5) }); } }
      if (pos === 2 && h[2] > 0.7) d('sStr', 0.95, 0.95, -bs * 0.75, 2.9, 0xffffff, 0, SK + 0.02);
      ground = (kind) => { const ks = SHADE; SHADE = 1; const gc = stoneGF ? STONE : tint;
        if (kind === 'shop') skin('facade', 0, 3.5, [{ x: 0, y: 1.39, w: 2.72, h: 2.78 }], gc);        // Laden: Schaufenster in einer Wandöffnung
        else if (kind === 'housedoor') skin('facade', 0, 3.5, [{ x: 0, y: 1.36, w: 1.56, h: 2.72 }], gc); // Haustür in der Laibung
        else { const gh = xs.map(x => ({ x, y: 1.95, w, h: 1.55 })); skin('facade', 0, 3.5, gh, gc); for (const o of gh) winDeep(o.x, o.y, o.w, o.h, { ...wo(lit()), frame: stoneGF ? STONE2 : frame }); }
        bw('facade', S, 0.55, 0.05, 0, 0.275, SK + 0.025, stoneGF ? STONE2 : dark); SHADE = ks; };
    }
    SHADE = keepS; return ground;
  };
  Object.assign(I, {
    shop() { const col = pk([0x7a1c14, 0x1c4a34, 0x1c2e56, 0x8a6a1c, 0x3a3a3a]); b('stone', 2.7, 0.5, 0.07, 0, 0.25, 0.035, 0x9a6a5a); b('paint', 2.5, 1.75, 0.05, 0, 1.42, 0.025, 0x151310); b('pane', 2.3, 1.55, 0.02, 0, 1.42, 0.055, 0x1d262e); if (!DAY && chance(0.45)) d('lit', 2.2, 1.5, 0, 1.42, 0x4a3a22, 0, 0.07, 'addC'); else if (chance(0.5)) d('crack', 1.6, 1.4, rr(-0.3, 0.3), 1.42, 0xffffff, rr(0, 6), 0.07);
      for (let i = 0; i < 8; i++) b('cloth', 0.325, 0.03, 1.2, -1.14 + i * 0.325, 2.52, 0.6, i % 2 ? col : 0xc8c2b0, 0, 0.32); b('cloth', 2.6, 0.2, 0.02, 0, 2.22, 1.17, col); for (const sx of [-1.3, 1.3]) c('steel', 0.012, 1.2, sx, 2.5, 0.6, 0x4a4e52, 'z', 6);
      d(pk(['sBak', 'sApo', 'sCafe', 'sBuch']), 1.9, 1.9, 0, 3.3, 0xffffff, 0, SK + 0.03); if (chance(0.5)) f('glassf', 1.6, 1.2, rr(-0.4, 0.4), 0.6, 0xffffff, rr(0, 6)); },
    housedoor() { const col = pk([0x2e2016, 0x1a3226, 0x3a1612, 0x1c2434]); b('stone', 1.5, 0.16, 0.5, 0, 0.08, 0.25, 0xa87868); b('stone', 1.34, 2.5, 0.12, 0, 1.4, 0.06, 0xb06a58); b('wood', 1.0, 2.1, 0.08, 0, 1.2, 0.1, col); for (const y of [0.7, 1.6]) b('wood', 0.7, 0.6, 0.02, 0, y, 0.145, col); c('steel', 0.025, 0.05, 0.38, 1.2, 0.16, 0xa89a5a, 'z', 6); b('pane', 0.8, 0.26, 0.02, 0, 2.42, 0.12, 0x1d262e); if (!DAY && chance(0.3)) d('lit', 0.8, 0.26, 0, 2.42, 0x7a6040, 0, 0.135, 'addC'); b('paint', 0.1, 0.14, 0.02, 0.8, 1.4, 0.01, 0x9a9484); if (chance(0.3)) d('smear', 0.5, 0.5, rr(-0.2, 0.2), 1.3, 0xffffff, rr(-0.5, 0.5), 0.15); },
    bikes() { for (const st of [-0.75, -0.25, 0.25, 0.75]) c('steel', 0.02, 0.8, st, 0.4, 0.5, 0x8a9096, 'y', 6); b('steel', 1.7, 0.03, 0.03, 0, 0.8, 0.5, 0x8a9096);
      for (const bx of [-0.5, 0.45]) { if (chance(0.25)) continue; const col = pk([0x7a1c14, 0x1c3a6a, 0x2a2a2a, 0x1c5a3a, 0xa8a8a0]); sub(bx, 0.62, 1.5708 + rr(-0.12, 0.12), () => { for (const wx of [-0.52, 0.52]) tor('matte', 0.33, wx, 0.34, 0, 0x0c0c0c); b('paint', 0.62, 0.03, 0.03, -0.02, 0.84, 0, col, 0, 0, 0.06); b('paint', 0.66, 0.03, 0.03, 0.1, 0.6, 0, col, 0, 0, -0.85); b('paint', 0.55, 0.03, 0.03, -0.3, 0.58, 0, col, 0, 0, 1.15); b('paint', 0.56, 0.025, 0.025, 0.46, 0.62, 0, col, 0, 0, 1.3); b('matte', 0.22, 0.05, 0.1, -0.3, 0.92, 0, 0x0a0a0a); b('steel', 0.03, 0.03, 0.5, 0.4, 0.98, 0, 0x8a9096); }); }
      row(1.7, 0.95, 1); },
    bin() { const x = rr(-0.8, 0.8), got = scan('p_bin', x, 0, 0.33, { h: 0.82 }); if (!got) { c('paint', 0.22, 0.72, x, 0.5, 0.3, 0x24382a); c('matte', 0.2, 0.02, x, 0.87, 0.3, 0x050505); c('steel', 0.03, 0.2, x, 0.07, 0.3, 0x5a5e62, 'y', 6); } for (let i = 0; i < 3; i++) if (!scan('p_bag', x + rr(0.4, 0.8) * pk([-1, 1]), 0, rr(0.25, 0.5), { h: rr(0.34, 0.46) })) s('matte', rr(0.2, 0.3), rr(0.16, 0.24), rr(0.2, 0.28), x + rr(0.3, 0.75) * pk([-1, 1]), 0.15, rr(0.2, 0.5), pk([0x0c0c0e, 0x14161a, 0x1a2430])); f('papers', 1.2, 1.2, x, 0.8, 0xffffff, rr(0, 6)); solid(x, 0.3, 0.27, 0.9); if (chance(0.5)) fliesAt.push(world(x, 0.7, 0.4)); },
    planter() { b('concrete', 1.3, 0.46, 0.48, 0, 0.23, 0.32, 0xb0aea4); b('ground', 1.2, 0.04, 0.38, 0, 0.47, 0.32, 0x8a8070); for (let i = 0; i < 3; i++) { const r2 = rr(0.2, 0.34); s('matte', r2, r2 * 0.9, r2, -0.4 + i * 0.4, 0.5 + r2 * 0.6, 0.32, pk([0x0e1c10, 0x12220f])); } put('cut', TPL.quad, 1.2, 0.9, 1, 0, 0.95, 0.32, 0x9a9a8a, 0, 0, 0, UV.fern); row(1.3, 0.56, 0.9); },
    cafe() { sub(rr(-0.3, 0.3), 0.75, rr(0, 6), () => { c('steel', 0.36, 0.03, 0, 0.73, 0, 0xa8aeb2); c('steel', 0.03, 0.72, 0, 0.36, 0, 0x6a7076, 'y', 6); c('steel', 0.22, 0.03, 0, 0.015, 0, 0x6a7076); c('paint', 0.04, 0.07, 0.1, 0.78, 0.05, 0xd0cdc0, 'y', 6);
      for (const [cx, lie] of [[0.62, false], [-0.66, chance(0.6)]]) { const col = 0x3a3e42; if (lie) { b('paint', 0.4, 0.4, 0.03, cx, 0.2, 0.1, col); b('paint', 0.4, 0.03, 0.42, cx, 0.02, -0.1, col); } else { b('paint', 0.4, 0.03, 0.4, cx, 0.45, 0, col); b('paint', 0.03, 0.42, 0.4, cx + Math.sign(cx) * 0.19, 0.68, 0, col); for (const [a, bb] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) c('steel', 0.012, 0.45, cx + a, 0.225, bb, 0x6a7076, 'y', 6); } }
      solid(0, 0, 0.42, 0.75); solid(0.62, 0, 0.26, 0.9); }); c('wood', 0.025, 2.3, 1.1, 1.15, 0.5, 0x6a5840, 'y', 6); put('cloth', TPL.cone, 0.14, 1.3, 0.14, 1.1, 1.75, 0.5, pk([0x7a1c14, 0xc8c2b0, 0x1c4a34]), Math.PI); c('concrete', 0.2, 0.12, 1.1, 0.06, 0.5, 0x9a9a90); solid(1.1, 0.5, 0.2, 2.3); },
    parkbench() { for (let i = 0; i < 4; i++) b('wood', 1.7, 0.03, 0.09, 0, 0.46, 0.2 + i * 0.105, 0x6a4a30); for (let i = 0; i < 3; i++) b('wood', 1.7, 0.09, 0.03, 0, 0.6 + i * 0.12, 0.13 - i * 0.02, 0x6a4a30); for (const sx of [-0.75, 0.75]) { b('paint', 0.05, 0.46, 0.46, sx, 0.23, 0.33, 0x121416); b('paint', 0.05, 0.5, 0.05, sx, 0.68, 0.12, 0x121416); } row(1.7, 0.6, 0.9); critters.push({ perch: world(rr(-0.6, 0.6), 0.9, 0.1) }); if (chance(0.3)) { s('matte', 0.2, 0.16, 0.3, 0.3, 0.6, 0.36, 0x2a3a4a); f('trail', 1.6, 0.7, 0.3, 0.9, 0xffffff, 1.57); } },
    notice() { for (let i = 0; i < 3; i++) d(pk(['sQ', 'sHalt', 'paper', 'chart']), rr(0.5, 0.9), rr(0.5, 0.9), rr(-0.9, 0.9), rr(1.2, 1.9), 0xffffff, rr(-0.15, 0.15), 0.012 + i * 0.002); },
    postbox() { const x = rr(-0.8, 0.8); b('paint', 0.46, 0.6, 0.28, x, 1.25, 0.14, 0xb89a12); b('matte', 0.3, 0.03, 0.01, x, 1.42, 0.285, 0x050505); b('paint', 0.5, 0.06, 0.32, x, 1.57, 0.15, 0xa88a0c); b('paint', 0.2, 0.14, 0.005, x, 1.2, 0.283, 0xd8d4c6); },
    luggage() { sub(rr(-0.5, 0.5), 0.6, rr(0, 6), () => { for (let i = 0; i < 3; i++) { const w = rr(0.4, 0.65), hh = rr(0.22, 0.45), dd = rr(0.25, 0.45), col = pk([0x2a1c14, 0x1c2a3a, 0x3a3a3a, 0x5a1c14, 0x1c3a2a]); b('paint', w, hh, dd, rr(-0.4, 0.4), hh / 2, rr(-0.3, 0.3), col, rr(0, 3)); } f('papers', 1.2, 1.2, 0.3, 0.3, 0xffffff, rr(0, 6)); solid(0, 0, 0.42, 0.5, 'crate'); }); },
    // am Schloss
    floodlight() { const x = rr(-0.5, 0.5); c('steel', 0.022, 2.1, x, 1.05, 0.7, 0x9aa0a4, 'y', 6); for (let i = 0; i < 3; i++) c('steel', 0.014, 0.9, x + Math.cos(i * 2.094) * 0.28, 0.3, 0.7 + Math.sin(i * 2.094) * 0.28, 0x9aa0a4, 'y', 6); b('paint', 0.46, 0.3, 0.12, x, 2.18, 0.72, 0xb89a12); if (!DAY) { put('addC', TPL.quad, 0.4, 0.24, 1, x, 2.18, 0.785, 0xfff4e0, 0, 0, 0, UV.halo); halo('addC', x, 2.18, 0.85, 0x8a8470, 1.6); } else b('pane', 0.4, 0.24, 0.01, x, 2.18, 0.785, 0x8a9098); b('paint', 0.6, 0.42, 0.4, x + 0.7, 0.21, 0.4, 0x8a1c14); c('matte', 0.015, 1.0, x + 0.3, 0.02, 0.55, 0x0a0a0a, 'x', 6); solid(x, 0.7, 0.3, 2.2); solid(x + 0.7, 0.4, 0.34, 0.45); lampAt(world(x, 2.1, 1.1), 0xe8ecff, DAY ? 0 : 70, false); },
    banner() { b('cloth', 1.8, 2.8, 0.02, 0, 4.4, 0.1, 0xb8b4a4); d('sQ', 1.7, 1.7, 0, 4.6, 0xffffff, 0, 0.115); c('steel', 0.02, 2.0, 0, 5.82, 0.1, 0x5a5e62, 'x', 6); },
  });
  const SP = {
    C() { sub(rr(-0.3, 0.3), rr(-0.3, 0.3), rr(0, 6.28), () => {
      const police = chance(0.45), kombi = police ? chance(0.6) : chance(0.5), col = police ? 0xb9bdc2 : pk([0x16223c, 0x5e1410, 0x232527, 0x8e8e88, 0x183226, 0xa9a59b, 0x33251a, 0x0e0e10, 0x6c7378]), T0 = kombi ? TPL.kombi : TPL.sedan, zr = -2.2;
      vehicle(T0, col, { band: police ? 0x1a44a0 : 0 });
      const zf = T0.S.zf, zb = T0.S.zr, yh = 0.6, yt2 = kombi ? 0.9 : 0.93;
      // Bug: Scheinwerfer als gezeichnete Einsätze unter einer Abdeckscheibe, um die Ecke gezogen; Kühlergrill mit Chromspange, Lufteinlass, Nebelleuchten, Kennzeichen im Halter
      const lampe = (uv, w, h, x, y, z, ry) => { put('decal', TPL.quad, w, h, 1, x, y, z, 0xffffff, 0, ry, 0, uv); }, np = ri(4), np2 = np; // vorn und hinten dasselbe Kennzeichen
      for (const sx of [-1, 1]) { b('matte', 0.35, 0.145, 0.03, sx * 0.47, yh, zf - 0.006, 0x0a0b0c, sx * 0.1); lampe(sx > 0 ? UV.lampF : UV.lampFm, 0.34, 0.137, sx * 0.47, yh, zf + 0.012, sx * 0.1);
        b('matte', 0.2, 0.09, 0.02, sx * 0.44, 0.4, zf + 0.002, 0x09090a); c('steel', 0.032, 0.02, sx * 0.47, 0.4, zf + 0.01, 0xcfd6da, 'z'); }
      b('matte', 0.56, 0.105, 0.02, 0, yh, zf + 0.004, 0x070708); for (let i = 0; i < 4; i++) b('matte', 0.54, 0.006, 0.02, 0, yh - 0.04 + i * 0.027, zf + 0.012, 0x1c1d1f); c('steel', 0.034, 0.012, 0, yh, zf + 0.018, 0xc4cace, 'z'); c('matte', 0.022, 0.014, 0, yh, zf + 0.018, 0x15181c, 'z'); b('steel', 0.56, 0.01, 0.02, 0, yh + 0.055, zf + 0.01, 0xb8bec4);
      b('matte', 0.62, 0.09, 0.02, 0, 0.4, zf + 0.004, 0x070708); b('matte', 0.54, 0.13, 0.016, 0, 0.495, zf + 0.008, 0x0b0b0c); put('decal', TPL.quad, 0.52, 0.111, 1, 0, 0.495, zf + 0.018, 0xffffff, 0, 0, 0, UV['plate' + np]);
      // Heck: breite Rückleuchten als gezeichnete Einsätze mit Stück um die Ecke, Kennzeichen in der Mulde, dunkler Stoßfängereinsatz, Rückstrahler, Auspuff, dritte Bremsleuchte
      for (const sx of [-1, 1]) { b('matte', 0.35, 0.145, 0.03, sx * 0.47, yt2 - 0.12, zb + 0.006, 0x1a0403); lampe(sx > 0 ? UV.lampRm : UV.lampR, 0.34, 0.137, sx * 0.47, yt2 - 0.12, zb - 0.012, Math.PI);
        b('paint', 0.03, 0.1, 0.12, sx * 0.672, yt2 - 0.12, zb + 0.062, 0x8e0c06, sx * -0.6); b('paint', 0.1, 0.03, 0.02, sx * 0.5, 0.47, zb - 0.004, 0x7a0a06); }
      b('matte', 0.56, 0.14, 0.02, 0, 0.66, zb - 0.002, 0x0c0c0d); put('decal', TPL.quad, 0.52, 0.111, 1, 0, 0.66, zb - 0.014, 0xffffff, 0, Math.PI, 0, UV['plate' + np2]); b('matte', 0.84, 0.07, 0.02, 0, 0.41, zb - 0.002, 0x070708);
      c('steel', 0.032, 0.14, -0.46, 0.3, zb + 0.03, 0x70767a, 'z', 6); c('matte', 0.026, 0.142, -0.46, 0.3, zb + 0.03, 0x060606, 'z', 6);
      // Außenspiegel auf Fuß, Türgriffe, Scheibenwischer, Tankklappe, Dachantenne
      for (const sx of [-1, 1]) { b('matte', 0.1, 0.03, 0.05, sx * 0.88, 1.0, 0.74, 0x0a0a0b); b('car', 0.15, 0.095, 0.065, sx * 0.965, 1.03, 0.74, col, sx * 0.12); b('pane', 0.13, 0.075, 0.01, sx * 0.965, 1.03, 0.705, 0x8a9aa4, sx * 0.12);
        for (const pz of [-0.16, -0.9]) { b('car', 0.022, 0.03, 0.16, sx * 0.888, 0.875, pz, col); b('matte', 0.012, 0.012, 0.11, sx * 0.884, 0.862, pz, 0x060607); }
        b('matte', 0.4, 0.012, 0.014, sx * 0.21 - 0.12, 0.985, 0.9, 0x060607, 0.1); b('matte', 0.03, 0.02, 0.1, sx * 0.21 - 0.3, 0.975, 0.95, 0x060607); }
      c('matte', 0.07, 0.006, -0.9, 0.82, -1.62, 0x0a0a0b, 'x'); b('matte', 0.035, 0.04, 0.15, 0, kombi ? 1.455 : 1.44, kombi ? -1.45 : -0.82, 0x0a0a0b, 0, 0.22);
      if (!kombi) b('paint', 0.3, 0.02, 0.02, 0, 1.3, -1.06, 0x5a0806); else { b('paint', 0.3, 0.02, 0.03, 0, 1.4, -1.79, 0x5a0806); b('matte', 0.3, 0.012, 0.014, 0.1, 1.08, -2.07, 0x060607, 0.05, -0.85); }
      if (police) lightbar(0, 0.98, 1.485, -0.2);
      if (chance(0.45)) { b('car', 0.045, 0.62, 1.0, 0.9 + 0.37, 0.63, 0.5, col, 0.85); b('matte', 0.03, 0.56, 0.94, 0.9 + 0.355, 0.63, 0.49, 0x141517, 0.85); b('cglass', 0.02, 0.4, 0.9, 0.9 + 0.37, 1.15, 0.5, 0x1a262c, 0.85); b('matte', 0.035, 0.03, 0.95, 0.9 + 0.37, 1.36, 0.5, 0x08080a, 0.85); f('trail', 2.2, 0.8, 1.6, 0.4, 0xffffff, rr(0, 0.5)); } if (chance(0.5)) f('glassf', 1.8, 1.8, rr(-1, 1), rr(-1, 1), 0xffffff, rr(0, 6));
      for (const pz of [-1.35, 0, 1.35]) solid(0, pz, 0.95, 1.45); }); },
    V() { sub(0, 0, rr(0, 6.28), () => { const w = 2.0, col = 0xd6d4ca, zr = -2.8;
      vehicle(TPL.van, col, { band: 0xb01c10, solid: true });
      for (const sx of [-1, 1]) { b('matte', 0.37, 0.16, 0.03, sx * 0.6, 0.9, 2.8, 0x0a0b0c, sx * 0.1); put('decal', TPL.quad, 0.36, 0.15, 1, sx * 0.6, 0.9, 2.818, 0xffffff, 0, sx * 0.1, 0, sx > 0 ? UV.lampF : UV.lampFm); s('car', 0.11, 0.14, 0.07, sx * 1.1, 1.5, 1.62, col); b('matte', 0.1, 0.03, 0.04, sx * 1.0, 1.42, 1.64, 0x0a0a0b); b('steel', 0.02, 0.025, 0.14, sx * 0.995, 1.12, 1.0, 0x9aa0a6); }
      b('matte', 0.9, 0.16, 0.03, 0, 0.92, 2.8, 0x09090a); b('matte', 1.3, 0.1, 0.03, 0, 0.56, 2.8, 0x09090a); b('matte', 0.54, 0.13, 0.016, 0, 0.7, 2.806, 0x0b0b0c); put('decal', TPL.quad, 0.52, 0.111, 1, 0, 0.7, 2.816, 0xffffff, 0, 0, 0, UV.plate2);
      lightbar(1, 1.2, 2.48, 1.0);
      for (const sx of [-1, 1]) put('decal', TPL.quad, 0.9, 0.9, 1, sx * (w / 2 + 0.012), 1.85, -0.9, 0xffffff, 0, sx * 1.5708, 0, UV.cross);
      // offenes Heck mit Trage
      b('matte', 1.7, 1.86, 0.04, 0, 1.4, zr - 0.012, 0x07080a); for (const sx of [-1, 1]) { b('car', 0.9, 1.9, 0.05, sx * 1.36, 1.4, zr - 0.4, col, sx * 1.0); b('paint', 0.24, 0.3, 0.06, sx * 0.86, 1.0, zr - 0.02, 0x7c0a06); }
      b('steel', 0.6, 0.04, 1.9, 0.2, 0.55, -4.5, 0xa8aeb2, 0.2); s('matte', 0.26, 0.14, 0.85, 0.2, 0.7, -4.5, 0x121416, 0.2); for (const pz of [-3.7, -5.3]) c('steel', 0.015, 0.55, 0.2, 0.28, pz, 0x8a9096, 'y', 6); f('trail', 2.4, 0.9, 0.3, -5.5, 0xffffff, 1.57);
      for (const pz of [-1.9, -0.6, 0.7, 1.9]) solid(0, pz, 1.1, 2.4); solid(0.2, -4.5, 0.5, 0.8); fliesAt.push(world(0.2, 1.1, -4.5)); }); },
    W() { sub(0, 0, rr(0, 6.28), () => { vehicle(TPL.sedan, 0x14100e, { burnt: true }); b('rust', 1.5, 0.02, 1.2, 0, 0.9, 1.5, 0x6a5a50, 0, 0.14); f('stain', 6, 6, 0, 0, 0x101010); f('stain', 4, 4, 0.5, 0.3, 0x000000); f('glassf', 2.6, 2.6, 0, 1.4, 0xffffff);
      for (const pz of [-1.35, 0, 1.35]) solid(0, pz, 0.95, 1.3); const p = world(0, 1.0, 0.6); lampAt(new THREE.Vector3(p.x, 1.6, p.z), 0xff7a2a, 55, true); const sps = [], it = []; for (let i = 0; i < 10; i++) { const big = i < 4, o = world(rr(-0.5, 0.5), big ? rr(0.45, 0.8) : rr(0.5, 1.0), rr(-0.7, 1.7)), hh = big ? rr(1.7, 2.5) : rr(0.8, 1.3); it.push([o.x, o.y, o.z, hh * (big ? 0.625 : 0.5), hh, big ? 1 : 0]); } // vier große Flammen, sechs kleine am Rand
      fireGlow(sps, world(0, 1.0, 0.6), 3.2, 2.4, DAY ? 0.08 : 0.2); fires.push({ p, sps, t: 0, s: 0, fl: FX.fire(root, it, { heat: 1.0, p, smoke: 0.55 }), age: 9, sm: 0.5 }); }); },
    K() { sub(0, 0, rr(-0.35, 0.35) + (chance(0.25) ? 1.5708 : 0), () => { b('concrete', 2.7, 0.42, 0.62, 0, 0.21, 0, 0xb4b2a8); b('concrete', 2.7, 0.5, 0.26, 0, 0.66, 0, 0xb4b2a8); for (const sz of [-1, 1]) put('cut', TPL.quad, 2.7, 0.22, 1, 0, 0.72, sz * 0.136, 0xffffff, 0, sz > 0 ? 0 : Math.PI, 0, UV.tape); c('paint', 0.07, 0.16, 1.0, 0.99, 0, 0xb8960f, 'y', 6); halo('addA', 1.0, 1.02, 0, 0xff9a10, 0.7); for (const px of [-0.9, 0, 0.9]) solid(px, 0, 0.45, 0.95); }); },
    // ----- Werksgelände (Kapitel 6) -----
    i() { sub(rr(-0.15, 0.15), rr(-0.15, 0.15), pk([0, 1.5708]) + rr(-0.05, 0.05), () => { // Rohrstapel: Gussrohre auf Kanthölzern
      const col = pk([0x5a2a20, 0x5a2a20, 0x242628, 0x3c4044]), rad = pk([0.055, 0.075, 0.1]), n0 = Math.max(4, Math.floor(1.2 / (2 * rad))), Lr = 2.7; let y = 0.1 + rad, top = 0;
      for (const x of [-0.95, 0, 0.95]) b('wood', 0.1, 0.1, 1.36, x, 0.05, 0, 0x7a6648);
      for (let ly = 0, n = n0; ly < 5 && n > 2; ly++, n--, y += rad * 1.74) { for (let k = 0; k < n; k++) { const z = (k - (n - 1) / 2) * 2 * rad, dx = rr(-0.05, 0.05); c('paint', rad, Lr, dx, y, z, col, 'x'); for (const e of [-1, 1]) c('matte', rad * 0.82, 0.012, dx + e * Lr / 2, y, z, 0x0a0a0a, 'x'); } top = y + rad; }
      for (const x of [-0.9, 0, 0.9]) solid(x, 0, 0.62, top); }); },
    j() { sub(rr(-0.2, 0.2), rr(-0.2, 0.2), pk([0, 1.5708]) + rr(-0.08, 0.08), () => { // Gitterboxen mit Gussteilen, gestapelt
      const box = (x, y, z) => { const fc = 0x70767c, w = 1.24, d = 0.84, h = 0.97;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b('steel', 0.045, h, 0.045, x + sx * w / 2, y + h / 2, z + sz * d / 2, fc);
        for (const yy of [0.14, h]) { for (const sz of [-1, 1]) b('steel', w, 0.04, 0.04, x, y + yy, z + sz * d / 2, fc); for (const sx of [-1, 1]) b('steel', 0.04, 0.04, d, x + sx * w / 2, y + yy, z, fc); }
        for (const yy of [0.35, 0.56, 0.77]) { for (const sz of [-1, 1]) b('steel', w, 0.012, 0.012, x, y + yy, z + sz * d / 2, fc); for (const sx of [-1, 1]) b('steel', 0.012, 0.012, d, x + sx * w / 2, y + yy, z, fc); }
        for (let k = 0; k < 5; k++) for (const sz of [-1, 1]) b('steel', 0.012, h - 0.14, 0.012, x - w / 2 + (k + 1) * w / 6, y + 0.14 + (h - 0.14) / 2, z + sz * d / 2, fc);
        b('wood', w - 0.06, 0.03, d - 0.06, x, y + 0.15, z, 0x6a5840);
        const fill = rr(0.25, 0.75), fcol = pk([0x4a4e54, 0x6a3428, 0x5a6066, 0x34363a]); b('matte', w - 0.1, fill, d - 0.1, x, y + 0.16 + fill / 2, z, fcol);
        for (let k = 0; k < 4; k++) c('paint', rr(0.05, 0.09), rr(0.2, 0.45), x + rr(-0.4, 0.4), y + 0.2 + fill, z + rr(-0.25, 0.25), fcol, pk(['x', 'z']), 6); };
      const cols = chance(0.6) ? [-0.66, 0.66] : [0]; let top = 0;
      for (const x of cols) { const n = 1 + ri(3); for (let k = 0; k < n; k++) box(x, k * 0.99, 0); top = Math.max(top, n * 0.99); }
      for (const x of cols) solid(x, 0, 0.62, top); }); },
    k() { sub(rr(-0.2, 0.2), rr(-0.2, 0.2), rr(0, 6.28), () => { // Absetzmulde, halb voll mit Schrott
      const col = pk([0x9a4a18, 0x1e4670, 0x5a5e58, 0x7a3a20]);
      b('paint', 2.0, 1.2, 1.75, 0, 0.68, 0, col); for (const e of [-1, 1]) b('paint', 0.9, 1.3, 1.75, e * 1.25, 0.72, 0, col, 0, 0, -e * 0.5);
      for (const sz of [-1, 1]) { b('steel', 2.9, 0.06, 0.08, 0, 1.3, sz * 0.88, 0x3a3a3a); for (const x of [-0.6, 0, 0.6]) b('paint', 0.08, 1.1, 0.05, x, 0.72, sz * 0.89, col); for (const e of [-1, 1]) c('steel', 0.045, 0.16, e * 0.8, 1.02, sz * 0.95, 0x2a2a2a, 'z', 6); }
      b('rust', 2.6, 0.04, 1.6, 0, 1.2, 0, 0x6a5444); for (let n = 0; n < 9; n++) b('rust', rr(0.2, 0.8), rr(0.04, 0.2), rr(0.1, 0.5), rr(-1.1, 1.1), 1.25 + rr(0, 0.18), rr(-0.6, 0.6), pk([0x9a6a4c, 0x7a6a5c, 0xa87a50, 0x5c5c60]), rr(0, 3), rr(-0.4, 0.4), rr(-0.4, 0.4));
      for (const x of [-1.05, 0, 1.05]) solid(x, 0, 0.92, 1.35); }); },
    u() { sub(rr(-0.2, 0.2), rr(-0.2, 0.2), rr(0, 6.28), () => { // Schrotthaufen
      const cols = [0x9a6a4c, 0x7a6a5c, 0xa87a50, 0x5c5c60, 0xb0825a]; s('rust', 1.9, 0.95, 1.6, 0, 0.05, 0, 0x6a5444);
      for (let n = 0; n < 38; n++) { const ro = Math.pow(rr(0, 1), 0.7) * 1.9, a = rr(0, 6.283), hm = 1.25 * (1 - ro / 2.1), x = Math.cos(a) * ro, z = Math.sin(a) * ro * 0.85;
        if (n % 3) b('rust', rr(0.25, 0.95), rr(0.03, 0.22), rr(0.15, 0.6), x, hm * rr(0.7, 1.05) + 0.05, z, pk(cols), rr(0, 3), rr(-0.6, 0.6), rr(-0.6, 0.6)); else c('rust', rr(0.05, 0.14), rr(0.5, 1.3), x, hm * rr(0.7, 1.05) + 0.08, z, pk(cols), pk(['x', 'z']), 6); }
      solid(0, 0, 1.45, 1.1); solid(0.9, 0, 0.8, 0.6); solid(-0.9, 0, 0.8, 0.6); }); },
    v() { sub(rr(-0.2, 0.2), rr(-0.2, 0.2), pk([0, 1.5708]) + rr(-0.1, 0.1), () => { // Paletten mit verpackter Ware
      const cols = chance(0.55) ? [-0.68, 0.68] : [0]; let top = 0;
      for (const x of cols) { let y = 0; const n = 1 + ri(2); for (let k = 0; k < n; k++) { for (const z of [-0.33, 0, 0.33]) { b('wood', 1.2, 0.022, 0.14, x, y + 0.13, z, 0x8a7458); b('wood', 1.2, 0.022, 0.1, x, y + 0.011, z, 0x7a664c); } for (const xx of [-0.52, 0, 0.52]) b('wood', 0.14, 0.09, 0.8, x + xx, y + 0.07, 0, 0x6a5840);
          const h = rr(0.55, 1.05), wrap = chance(0.5); b(wrap ? 'paint' : 'matte', 1.14, h, 0.76, x, y + 0.145 + h / 2, 0, wrap ? pk([0xc8ccd0, 0xb8bcc0, 0x2a2c30]) : pk([0x8a6a48, 0x7a5c3c, 0x94744e])); if (!wrap) for (const yy of [0.33, 0.66]) b('matte', 1.15, 0.012, 0.77, x, y + 0.145 + h * yy, 0, 0x5a4630); y += 0.145 + h; } top = Math.max(top, y); }
      for (const x of cols) solid(x, 0, 0.6, top); }); },
    d() { sub(rr(-0.12, 0.12), rr(-0.12, 0.12), pk([0, 1.5708]) + rr(-0.05, 0.05), () => { // Formkästen: rostige Stahlrahmen, hoch gestapelt
      let top = 0; for (const x of [-0.6, 0.6]) { const n = 2 + ri(4), w = 1.08, dd = rr(0.9, 1.3), fh = pk([0.24, 0.3, 0.36]); let y = 0.08; for (const z of [-0.3, 0.3]) b('wood', w, 0.08, 0.1, x, 0.04, z, 0x5a4a38);
        for (let k = 0; k < n; k++) { const col = pk([0x9a6a50, 0x8a5a44, 0xa87858, 0x6e5244]), ox = x + rr(-0.03, 0.03);
          for (const sz of [-1, 1]) b('rust', w, fh, 0.05, ox, y + fh / 2, sz * (dd / 2 - 0.025), col); for (const sx of [-1, 1]) { b('rust', 0.05, fh, dd, ox + sx * (w / 2 - 0.025), y + fh / 2, 0, col); for (const sz of [-1, 1]) b('rust', 0.1, 0.06, 0.1, ox + sx * (w / 2 + 0.03), y + fh - 0.05, sz * (dd / 2 - 0.2), col); }
          y += fh + 0.01; }
        b('matte', w - 0.1, 0.02, dd - 0.1, x, y - 0.12, 0, 0x2a211c); top = Math.max(top, y); }
      for (const x of [-0.6, 0.6]) solid(x, 0, 0.62, top); }); },
    G() { sub(0, 0, pk([0, 1.5708, 3.1416]) + rr(-0.15, 0.15), () => { const ca = pk([0x8a1c14, 0x1c4a34, 0x1c2e56]); b('wood', 2.5, 0.05, 1.05, 0, 0.86, 0, 0x7a6448); for (const [px, pz] of [[-1.2, -0.48], [1.2, -0.48], [-1.2, 0.48], [1.2, 0.48]]) c('wood', 0.03, 2.35, px, 1.175, pz, 0x6a5840, 'y', 6); b('wood', 2.5, 0.5, 0.03, 0, 0.5, 0.5, 0x6a5840);
      for (let i = 0; i < 8; i++) b('cloth', 0.33, 0.025, 1.7, -1.155 + i * 0.33, 2.42, 0.1, i % 2 ? ca : 0xc8c2b0, 0, 0.16); b('cloth', 2.64, 0.2, 0.02, 0, 2.2, 0.93, ca);
      for (let i = 0; i < 4; i++) { const px = -0.9 + i * 0.6, col = pk([0x8a1410, 0x9a5a10, 0x3a5a1c, 0x8a7a1c]); if (chance(0.25)) continue; b('wood', 0.5, 0.16, 0.36, px, 0.97, rr(-0.15, 0.15), 0x8a7458, rr(-0.2, 0.2)); for (let j = 0; j < 7; j++) s('paint', 0.05, 0.05, 0.05, px + rr(-0.18, 0.18), 1.08, rr(-0.14, 0.14), col); }
      const col2 = pk([0x8a1410, 0x9a5a10, 0x3a5a1c]); b('wood', 0.5, 0.36, 0.16, rr(-0.6, 0.6), 0.18, 1.1, 0x8a7458, rr(0, 1), 0.3); for (let j = 0; j < 10; j++) s('paint', 0.05, 0.05, 0.05, rr(-1.2, 1.2), 0.05, rr(0.9, 2.0), col2); if (chance(0.5)) f('trail', 2.2, 0.8, rr(-0.5, 0.5), 1.5, 0xffffff, rr(0, 6));
      for (const px of [-0.75, 0.75]) solid(px, 0, 0.62, 1.0); critters.push({ perch: world(rr(-1, 1), 2.5, 0.1) }); }); },
    Z() { for (const [px, pz] of [[-1.42, -1.42], [1.42, -1.42], [-1.42, 1.42], [1.42, 1.42]]) { c('steel', 0.03, 2.3, px, 1.15, pz, 0xa8aeb2, 'y', 6); solid(px, pz, 0.12, 2.3); } put('cloth', TPL.cone, 2.2, 1.0, 2.2, 0, 2.8, 0, 0xc4c2b6, 0, 0.449, 0); for (let i = 0; i < 4; i++) sub(0, 0, i * 1.5708, () => { b('cloth', 2.9, 0.34, 0.02, 0, 2.2, 1.45, 0xc4c2b6); put('cut', TPL.quad, 0.3, 0.3, 1, 0, 2.2, 1.47, 0xffffff, 0, 0, 0, UV.cross); }); b('cloth', 2.9, 2.0, 0.02, 0, 1.0, -1.45, 0xb4b2a6);
      b('steel', 1.6, 0.03, 0.6, -0.4, 0.8, -1.0, 0xa8aeb2); for (const px of [-1.1, 0.3]) c('steel', 0.015, 0.8, px, 0.4, -1.0, 0x8a9096, 'y', 6); b('paint', 0.34, 0.22, 0.24, -0.8, 0.93, -1.0, 0xd0cdc0); b('paint', 0.1, 0.03, 0.005, -0.8, 0.93, -0.878, 0xa81410); b('paint', 0.03, 0.1, 0.005, -0.8, 0.93, -0.878, 0xa81410); b('paint', 0.3, 0.2, 0.22, -0.1, 0.92, -1.0, 0x2a3a2e); solid(-0.4, -1.0, 0.45, 0.9); solid(-1.0, -1.0, 0.3, 0.9);
      b('steel', 0.7, 0.04, 1.9, 0.9, 0.4, 0.2, 0x7a8086); b('cloth', 0.66, 0.06, 1.85, 0.9, 0.45, 0.2, 0x8a9a8a); s('matte', 0.26, 0.14, 0.85, 0.9, 0.6, 0.2, 0x121416); solid(0.9, 0.2, 0.42, 0.7); solid(0.9, -0.5, 0.36, 0.7); fliesAt.push(world(0.9, 1.0, 0.2)); lampAt(world(0, 2.1, 0), 0xfff0d0, DAY ? 0 : 30, true); if (!DAY) halo('addC', 0, 2.15, 0, 0x8a8060, 0.8);
      for (let i = 0; i < 4; i++) sub(-3 + rr(-0.1, 0.1), -1.2 + i * 0.85, 1.5708 + rr(-0.12, 0.12), () => { s('matte', 0.3, 0.15, 0.92, 0, 0.13, 0, 0x121416); s('matte', 0.2, 0.16, 0.2, 0, 0.16, 0.7, 0x121416); b('steel', 0.02, 0.012, 1.5, 0.02, 0.285, 0, 0x6a7076); }); fliesAt.push(world(-3, 0.6, 0)); f('trail', 2.6, 1.2, -3, 0.2, 0xffffff, 1.57); },
    F() { c('stone', 1.55, 0.2, 0, 0.1, 0, 0xc0b8a8); tor('stone', 1.38, 0, 0.5, 0, 0xc8a090, 0, Math.PI / 2); c('stone', 1.42, 0.5, 0, 0.3, 0, 0xb09080); c('water', 1.3, 0.02, 0, 0.55, 0, 0x16201c); c('stone', 0.22, 1.5, 0, 0.95, 0, 0xc0a090); c('stone', 0.75, 0.1, 0, 1.65, 0, 0xc0a090); c('water', 0.68, 0.02, 0, 1.71, 0, 0x16201c); s('stone', 0.2, 0.26, 0.2, 0, 1.95, 0, 0xc0a090); d('moss', 1.2, 0.5, 0, 0.3, 0xffffff, 0, 1.43); solid(0, 0, 1.5, 0.75);
      puddles.push({ x: world(0, 0, 0).x, z: world(0, 0, 0).z, r: 1.2, y: 0.57 }); drips.push({ p: world(0.7, 1.64, 0), fy: 0.57, T: 0.35 }); drips.push({ p: world(-0.5, 1.64, 0.5), fy: 0.57, T: 0.5 }); critters.push({ perch: world(0, 2.2, 0) }); },
    // Eckturm des Schlosses: quadratischer Schaft, Umgang mit Balustrade, achteckiges Obergeschoss, welsche Haube mit Laterne
    J() { SHADE = 1; const n = 6, top = H + n * 3.5, tl = () => (!DAY && chance(0.25) ? 0xb08a58 : 0);
      for (let a = 0; a < 4; a++) sub(0, 0, a * 1.5708, () => sub(0, 4.5 + SK, 0, () => { for (let k = 0; k < n; k++) { bw('sandstone', 9 + 2 * SK, 3.5, 0.3, 0, H + 3.5 * k + 1.75, -0.15, 0xffffff); win(0, H + 3.5 * k + 1.75, 1.1, 2.0, { frame: 0xb26b57, kreuz: 1, t: 0.14, lit: tl() }); }
        bw('facade', 10.4, 0.14, 0.2, 0, top + 1.5, 0.6, STONE); for (let i = 0; i < 17; i++) c('facade', 0.075, 0.95, -4.8 + i * 0.6, top + 0.92, 0.6, STONE, 'y', 6); bw('facade', 0.3, 1.3, 0.3, 5.1, top + 1.05, 0.6, STONE2); }));
      for (const k of [2, 4]) bw('facade', 9.65, 0.2, 9.65, 0, H + 3.5 * k, 0, STONE); bw('facade', 10.0, 0.35, 10.0, 0, top - 0.18, 0, STONE2); bw('facade', 10.9, 0.4, 10.9, 0, top + 0.2, 0, STONE);
      const oy = top + 0.4, oh = 5.6, ap = 3.9;
      for (let a = 0; a < 8; a++) sub(0, 0, a * 0.7854, () => sub(0, ap, 0, () => { bw('sandstone', 3.3, oh, 0.3, 0, oy + oh / 2, -0.15, 0xffffff); win(0, oy + 2.9, 1.0, 2.3, { frame: 0xb26b57, kreuz: 1, t: 0.13, lit: tl() }); }));
      put('facade', TPL.c8, 4.6, 0.45, 4.6, 0, oy + oh + 0.2, 0, STONE, 0, 0.3927, 0); const dy = oy + oh + 0.42;
      put('paint', TPL.dome, 1, 1, 1, 0, dy, 0, SLATE, 0, 0.3927, 0); put('facade', TPL.c8, 1.35, 2.4, 1.35, 0, dy + 5.8, 0, STONE, 0, 0.3927, 0); for (let a = 0; a < 8; a++) sub(0, 0, a * 0.7854, () => b('pane', 0.55, 1.5, 0.05, 0, dy + 5.8, 1.24, 0x0a0c0e));
      put('facade', TPL.c8, 1.6, 0.2, 1.6, 0, dy + 7.1, 0, STONE2, 0, 0.3927, 0); put('paint', TPL.dome, 0.36, 0.42, 0.36, 0, dy + 7.2, 0, SLATE, 0, 0.3927, 0); put('paint', TPL.cone, 0.14, 3.0, 0.14, 0, dy + 10.6, 0, SLATE); s('paint', 0.2, 0.2, 0.2, 0, dy + 9.25, 0, 0xb8963c); },
    '~'(cc, r) { SHADE = 1;
      for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { if (L.blocked(cc + dx, r + dz)) continue; const bridge = L.isPit(cc + 2 * dx, r + 2 * dz);
        sub(dx * S / 2, dz * S / 2, Math.atan2(-dx, -dz), () => { bw('sandstone', S, 1.0, 0.34, 0, 0.5, 0.19, 0xffffff); bw('facade', S, 0.1, 0.48, 0, 1.05, 0.19, STONE); bw('sandstone', 0.44, 1.22, 0.44, -1.5, 0.61, 0.19, [0.92, 0.92, 0.92]); bw('facade', 0.54, 0.1, 0.54, -1.5, 1.27, 0.19, STONE2);
          if (bridge) { put('facade', TPL.c16, 1.5, 0.06, 1.5, 0, -PIT + 0.9, 0.01, STONE, Math.PI / 2, 0, 0); put('matte', TPL.c16, 1.25, 0.08, 1.25, 0, -PIT + 0.9, 0.02, 0x0b0a09, Math.PI / 2, 0, 0); } }); }
      if (chance(0.22)) { const px = rr(-1, 1), pz = rr(-1, 1), n = low ? 8 : 16; for (let i = 0; i < n; i++) put('leaf', TPL.quad, rr(0.9, 1.4), rr(0.9, 1.4), 1, px + rr(-0.5, 0.5), -PIT + rr(0.35, 0.9), pz + rr(-0.5, 0.5), pk([0x3a5a22, 0x4d6e2c, 0x2f4c1c]), rr(-0.6, 0.6), rr(0, 6.283), rr(0, 6.283), UV.crown); } },
    // Platzbaum: Äste und eine Krone aus vielen Laubflächen auf dem Stamm, den das Kapitel schon gesetzt hat
    t() { const sc = rr(0.9, 1.2), cy = 6.3 + sc * 0.3, n = low ? 46 : 92, cols = [0x4d6e2c, 0x405f25, 0x5a7c34, 0x37551f, 0x62803a], scan = !!L.scanTree; // steht ein gescannter Baum da, entfallen Äste und Krone (die Zufallsfolge bleibt dieselbe)
      for (let i = 0; i < 5; i++) { const a = i * 1.257 + rr(-0.3, 0.3), len = rr(1.9, 2.7) * sc, tilt = rr(0.45, 0.95); if (!scan) sub(0, 0, a, () => put('platanus', TPL.c6, 0.075 * sc, len, 0.075 * sc, 0, 4.1 + Math.cos(tilt) * len / 2, Math.sin(tilt) * len / 2, 0xffffff, tilt, 0, 0)); }
      if (!scan) s('matte', 1.7 * sc, 1.35 * sc, 1.7 * sc, 0, cy, 0, 0x18240f);
      for (let i = 0; i < n; i++) { const u = rr(-1, 1), a = rr(0, 6.283), q2 = Math.sqrt(1 - u * u), k = rr(0.6, 1), ox = q2 * Math.cos(a), oz = q2 * Math.sin(a), sz = rr(1.5, 2.3) * sc, c0 = pk(cols), r1 = rr(-0.9, 0.9), r2 = rr(0, 6.283), r3 = rr(0, 6.283); if (scan) continue;
        put('leaf', TPL.quad, sz, sz, 1, ox * 2.7 * sc * k, cy + u * 2.0 * sc * k, oz * 2.7 * sc * k, c0, r1, r2, r3, UV.crown);
        const bt = BATCH.get(CH + '|leaf'), wn = wdir(ox, u * 0.8 + 0.45, oz); for (let j = bt.n.length - 18; j < bt.n.length; j += 3) { bt.n[j] = wn.x; bt.n[j + 1] = wn.y; bt.n[j + 2] = wn.z; } } // Laub wird wie eine runde Krone beleuchtet
      f('leaves', 2.6, 2.6, rr(-0.5, 0.5), rr(-0.5, 0.5), 0xffffff, rr(0, 6)); critters.push({ perch: world(rr(-1, 1), cy + 1.7, rr(-1, 1)) }); },
  };

  // ---------- Verteilung ----------
  const door = (cc, r) => 'DRU'.includes(L.ch(cc, r)), doorNear = (cc, r) => door(cc, r) || door(cc + 1, r) || door(cc - 1, r) || door(cc, r + 1) || door(cc, r - 1);
  const WORKS = L.def.id === 'works';
  const LIST = {
    sanatorium: [[5, 'radiator'], [4, 'board'], [5, 'picture'], [2, 'clock'], [4, 'sink', 1], [3, 'extinguisher'], [4, 'cabinet'], [4, 'bench', 1], [3, 'wheelchair', 1], [3, 'ivstand', 1], [4, 'trolley', 1], [3, 'bodybag', 1], [5, 'window'], [4, 'conduit'], [3, 'screen', 1], [4, 'shelf', 1], [3, 'signS'], [2, 'poster'], [3, 'graffiti'], [3, 'bedframe', 1], [2, 'crutches'], [2, 'wetsign', 1], [3, 'steelshelf', 1], [3, 'desk', 1], [3, 'drawers', 1]],
    sewer: [[6, 'valve'], [5, 'outlet'], [6, 'cables'], [4, 'sacks', 1], [5, 'drum', 1], [4, 'pallet', 1], [3, 'ladder', 1], [3, 'signK'], [6, 'waterline'], [2, 'graffiti'], [2, 'conduit'], [3, 'generator', 1], [3, 'handtruck', 1], [2, 'cart', 1]],
    lab: [[6, 'rack', 1], [5, 'tank', 1], [6, 'monitor'], [5, 'lockers', 1], [4, 'gas', 1], [2, 'shower'], [5, 'signL'], [4, 'wallvent'], [4, 'boxes', 1], [3, 'conduit'], [3, 'extinguisher'], [4, 'desk', 1], [3, 'cart', 1], [3, 'steelshelf', 1], [2, 'generator', 1]],
    forest: [[7, 'bush'], [5, 'ivy'], [3, 'log', 1], [2, 'stonebench', 1], [4, 'fence'], [5, 'ferns'], [4, 'stump', 1], [3, 'boulder', 1], [2, 'snag', 1], [4, 'saplings'], [4, 'nettles']],
    city: [[7, 'shop'], [6, 'housedoor'], [3, 'bikes', 1], [4, 'bin', 1], [3, 'planter', 1], [3, 'cafe', 1], [3, 'parkbench', 1], [4, 'notice'], [2, 'postbox'], [3, 'luggage', 1], [2, 'graffiti'], [2, 'sacks', 1], [2, 'bodybag', 1], [2, 'weeds']],
  }[th] || [], LIST3 = [[4, 'bikes', 1], [4, 'bin', 1], [4, 'planter', 1], [4, 'parkbench', 1], [3, 'notice'], [2, 'luggage', 1], [2, 'bodybag', 1]], LIST2 = [[5, 'sacks', 1], [4, 'barrier', 1], [4, 'floodlight', 1], [4, 'banner'], [3, 'bodybag', 1], [3, 'notice'], [3, 'fence'], [2, 'luggage', 1]], dens = ({ sanatorium: 0.6, sewer: 0.5, lab: 0.55, forest: 0.5, city: 0.75 }[th] || 0.4) * (low ? 0.6 : 1);
  let last = '';
  const pickItem = (wide, list = LIST) => { const ok = list.filter(e => (!e[2] || wide) && e[1] !== last); let tot = 0; for (const e of ok) tot += e[0]; let v = R() * tot; for (const e of ok) { v -= e[0]; if (v <= 0) return e; } return ok[0]; };
  const corr = (cc, r) => !L.isWall(cc, r) && (L.isWall(cc - 1, r) && L.isWall(cc + 1, r) ? 1 : L.isWall(cc, r - 1) && L.isWall(cc, r + 1) ? 2 : 0); // 1: Gang läuft in z, 2: in x
  for (let r = 0; r < L.h; r++) for (let cc = 0; cc < L.w; cc++) {
    const ch = L.ch(cc, r); if (L.isWall(cc, r)) continue; const x = L.cx(cc), z = L.cx(r), plain = ch === '.', dn = doorNear(cc, r), isDoor = door(cc, r), water = ch === 'w';
    // ----- Wände -----
    let hasSolid = false;
    if (!isDoor) for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      if (!L.isWall(cc + dx, r + dz)) continue; slot(x + dx * S / 2, z + dz * S / 2, Math.atan2(-dx, -dz));
      const schloss = th === 'city' && L.ch(cc + dx, r + dz) === '%';
      if (th === 'city' && ch === 'J') continue; // Turmkern: von außen nicht zu sehen
      if (GD && !schloss) continue;              // Rand der vermessenen Stadt: dort stehen die Häuser aus den Geodaten
      const groundFloor = th === 'city' ? cityWall(schloss, cc + dx, r + dz, dz !== 0, ch === '~' ? -PIT : 0) : null; let cover = false;
      if (th !== 'city' && chance(0.55)) grime(); if (T.ceil && chance(0.16)) cobweb();
      if (plain && !dn && ch !== '~') { if (th !== 'forest' && th !== 'city' && chance(0.07)) bloodWall();
        if (chance(dens)) { const wide = !hasSolid && !L.isWall(cc - dx, r - dz) && !door(cc - dx, r - dz), it = pickItem(wide, schloss ? LIST2 : isHall(cc + dx, r + dz) ? LIST3 : LIST); if (it) { last = it[1]; if (it[2]) hasSolid = true; cover = it[1] === 'shop' || it[1] === 'housedoor'; if (th === 'city' && !cover) sub(0, SK, 0, I[it[1]]); else I[it[1]](); } } } // vor der Wandschale aufstellen
      if (groundFloor) groundFloor(cover ? last : '');
    }
    slot(x, z, 0);
    // ----- Decke -----
    if (T.ceil && !isDoor) {
      const k = corr(cc, r);
      if (th === 'sewer' || th === 'lab') { // Rippen quer über den Gängen, im Labor zusätzlich ein Lüftungskanal
        const key = th === 'lab' ? 'steel' : 'concrete', bw = th === 'lab' ? 0.14 : 0.32, bh = th === 'lab' ? 0.2 : 0.28, col = th === 'lab' ? 0x4a5056 : 0xa8a89c;
        if (k === 1 && corr(cc, r + 1) === 1) { b(key, S, bh, bw, 0, H - bh / 2, S / 2, col); if (th === 'sewer') for (const sx of [-1, 1]) b(key, 0.16, H, bw, sx * (S / 2 - 0.08), H / 2, S / 2, col); }
        if (k === 2 && corr(cc + 1, r) === 2) { b(key, bw, bh, S, S / 2, H - bh / 2, 0, col); if (th === 'sewer') for (const sz of [-1, 1]) b(key, bw, H, 0.16, S / 2, H / 2, sz * (S / 2 - 0.08), col); }
        if (th === 'lab' && k === 1) { b('steel', 0.5, 0.26, S, 0.95, H - 0.19, 0, 0x7a8086); b('steel', 0.56, 0.03, 0.06, 0.95, H - 0.04, 0, 0x4a5056); }
        if (th === 'lab' && k === 2) { b('steel', S, 0.26, 0.5, 0, H - 0.19, 0.95, 0x7a8086); b('steel', 0.06, 0.03, 0.56, 0, H - 0.04, 0.95, 0x4a5056); }
      }
      if (plain) {
        const v = R();
        if (v < 0.1) ce('vent', 0.6, 0.6, rr(-0.8, 0.8), rr(-0.8, 0.8));
        else if (v < 0.16) { const px = rr(-1, 1), pz = rr(-1, 1); ce(th === 'sewer' ? 'moss' : 'stain', 1.5, 1.5, px, pz, th === 'sewer' ? 0xffffff : 0xb09a70, rr(0, 6)); f('stain', 1.2, 1.2, px, pz, th === 'lab' ? 0xffffff : 0x8a8a70, rr(0, 6)); drips.push({ p: world(px, H - 0.03, pz), fy: 0.02, T: rr(0.9, 3.2) }); // undichte Stelle: es tropft von der Decke
          if (th === 'sanatorium' && chance(0.3)) { c('paint', 0.15, 0.26, px, 0.13, pz, pk([0x4a6a7a, 0x6a6a62, 0x7a5a4a])); c('water', 0.135, 0.01, px, 0.2, pz, 0x20302a); L.props.push({ kind: 'table', x: x + px, z: z + pz, r: 0.17, h: 0.3, solid: true }); drips[drips.length - 1].fy = 0.2; } }
        else if (v < 0.22 && th !== 'sewer') { const px = rr(-0.9, 0.9), pz = rr(-0.9, 0.9), len = rr(0.6, 1.3), g = dyn(() => { c('matte', 0.012, len, 0, -len / 2, 0, 0x0a0a0b, 'y', 6); c('matte', 0.01, len * 0.7, 0.03, -len * 0.35, 0.02, 0x3a1210, 'y', 6); b('paint', 0.03, 0.05, 0.03, 0, -len, 0, 0x8a6a2a); }); g.position.set(x + px, H, z + pz); ce('vent', 0.5, 0.5, px, pz, 0x555555); sway.push({ g, w: rr(0.8, 1.5), a: rr(0.05, 0.14), ph: rr(0, 6) }); if (chance(0.6)) sparkers.push({ p: new THREE.Vector3(x + px, H - len, z + pz), t: rr(2, 9) }); }
        else if (v < 0.26 && th === 'sewer') { const px = rr(-1, 1), pz = rr(-1, 1), n = 1 + ri(2), g = dyn(() => { for (let j = 0; j < n; j++) for (let i = 0; i < 2; i++) for (let k2 = 0; k2 < 2; k2++) put('cut', TPL.quad, 0.2, 0.8, 1, j * 0.3, -0.4 - i * 0.8, 0, 0xffffff, 0, k2 * 1.57, 0, UV.chain); c('rust', 0.03, 0.05, 0, -0.02, 0, 0x6a5a48, 'y', 6); }); g.position.set(x + px, H, z + pz); sway.push({ g, w: rr(0.7, 1.2), a: rr(0.04, 0.1), ph: rr(0, 6), chain: true }); }
      }
    }
    // ----- Boden -----
    if (isDoor) continue;
    if (SP[ch] && (th === 'city' || ch === 'F')) { SP[ch](cc, r); continue; }
    if (WORKS && plain && !dn) for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { const ci = (r + dz) * L.w + cc + dx; if (L.ch(cc + dx, r + dz) !== '#' || !(L.gin[ci] || L.gE[ci]) || !chance(0.13)) continue; // steht an einer Halle
      slot(x + dx * 0.55, z + dz * 0.55, Math.atan2(-dx, -dz)); I[pk(['pallet', 'pallet', 'pallet', 'drum', 'drum', 'sacks', 'boxes', 'gas', 'gas', 'generator', 'handtruck', 'cart', 'bin', 'weeds'])](); slot(x, z, 0); break; }
    if (water) { if (chance(0.3)) { const g = dyn(() => { if (chance(0.5)) b('wood', rr(0.6, 1.1), 0.05, 0.18, 0, 0, 0, 0x6a5840); else if (chance(0.5)) c('paint', 0.045, 0.24, 0, 0.01, 0, pk([0x1c4a2e, 0x5a3a1a]), 'x'); else c('rust', 0.3, 0.86, 0, 0.1, 0, 0x5a4a3a, 'x'); }); g.position.set(x + rr(-1, 1), 0.08, z + rr(-1, 1)); g.rotation.y = rr(0, 6); floaters.push({ g, ph: rr(0, 6) }); } if (chance(0.3)) drips.push({ p: world(rr(-1, 1), H - 0.03, rr(-1, 1)), fy: 0.08, T: rr(0.6, 2.4) }); continue; }
    const fx = () => rr(-1.1, 1.1);
    if (th === 'sanatorium') { if (chance(0.3)) f(pk(['papers', 'paper', 'papers']), rr(0.5, 1.1), rr(0.5, 1.1), fx(), fx(), 0xffffff, rr(0, 6)); if (chance(0.3)) f('stain', rr(1.2, 2.4), rr(1.2, 2.4), fx(), fx(), 0xffffff, rr(0, 6)); if (chance(0.14)) { const px = fx(), pz = fx(); f('rubble', 1.4, 1.4, px, pz, 0xffffff, rr(0, 6)); for (let i = 0; i < 5; i++) b('matte', rr(0.05, 0.16), rr(0.03, 0.07), rr(0.05, 0.14), px + rr(-0.4, 0.4), 0.02, pz + rr(-0.4, 0.4), 0xa8a290, rr(0, 3), rr(-0.3, 0.3)); } if (chance(0.06)) f('trail', 2.4, 0.8, fx(), fx(), 0xffffff, rr(0, 6)); }
    else if (th === 'sewer') { if (chance(0.4)) f(pk(['stain', 'moss', 'stain']), rr(1.2, 2.6), rr(1.2, 2.6), fx(), fx(), 0xffffff, rr(0, 6)); if (chance(0.16)) { const px = fx(), pz = fx(); f('rubble', 1.3, 1.3, px, pz, 0xb08a70, rr(0, 6)); for (let i = 0; i < 6; i++) b('rust', 0.2, 0.07, 0.1, px + rr(-0.4, 0.4), 0.035 + (i > 3 ? 0.07 : 0), pz + rr(-0.4, 0.4), 0x9a5a40, rr(0, 3)); if (chance(0.4)) fliesAt.push(world(px, 0.4, pz)); } }
    else if (th === 'lab') { if (chance(0.2)) f(pk(['papers', 'paper']), rr(0.5, 1), rr(0.5, 1), fx(), fx(), 0xffffff, rr(0, 6)); if (chance(0.22)) f('stain', rr(1.2, 2.4), rr(1.2, 2.4), fx(), fx(), 0xffffff, rr(0, 6)); if (plain && chance(0.07)) f(pk(['arrow', 'num']), 1.1, 1.1, 0, 0, 0xffffff, ri(4) * 1.5708); if (chance(0.05)) f('trail', 2.4, 0.8, fx(), fx(), 0xffffff, rr(0, 6)); if (chance(0.07)) f('glassf', 1.2, 1.2, fx(), fx(), 0xffffff, rr(0, 6)); }
    else if (th === 'forest') { if (chance(0.55)) f('leaves', rr(1.4, 2.6), rr(1.4, 2.6), fx(), fx(), 0xffffff, rr(0, 6)); if (plain && chance(0.16)) { const px = fx() * 0.7, pz = fx() * 0.7, pr = rr(0.5, 1.05); put('water', TPL.c10, pr, 0.004, pr * rr(0.6, 1), px, 0.012, pz, 0x1a2420, 0, rr(0, 3), 0); puddles.push({ x: x + px, z: z + pz, r: pr * 0.7 }); } if (chance(0.3)) for (let i = 0; i < 2; i++) put('cut', TPL.quad, 0.9, 0.8, 1, fx(), 0.4, fx(), 0x9a9a8a, 0, i * 1.57 + rr(0, 1), 0, UV.fern); }
    else if (th === 'city') { if (chance(0.22)) f(pk(['papers', 'paper', 'leaves', 'papers']), rr(0.6, 1.6), rr(0.6, 1.6), fx(), fx(), 0xffffff, rr(0, 6)); if (chance(0.2)) f('stain', rr(1.4, 2.6), rr(1.4, 2.6), fx(), fx(), 0xffffff, rr(0, 6)); if (chance(0.07)) f('trail', 2.6, 0.9, fx(), fx(), 0xffffff, rr(0, 6));
      if (plain && T.rain && chance(0.13)) { const px = fx() * 0.7, pz = fx() * 0.7, pr = rr(0.5, 1.1); if (!G.q.refl || globalThis.__noRefl) put('water', TPL.c10, pr, 0.004, pr * rr(0.6, 1), px, 0.012, pz, 0x1a2228, 0, rr(0, 3), 0); puddles.push({ x: x + px, z: z + pz, r: pr * 0.7 }); }
      if (plain && !dn && chance(0.035)) { const px = fx() * 0.6, pz = fx() * 0.6; sub(px, pz, rr(0, 6), () => { const w = rr(0.4, 0.6); b('paint', w, 0.24, 0.4, 0, 0.12, 0, pk([0x2a1c14, 0x1c2a3a, 0x5a1c14])); if (chance(0.5)) s('matte', 0.24, 0.2, 0.26, 0.5, 0.17, 0.2, 0x14161a); solid(0, 0, 0.3, 0.3, 'crate'); }); } }
    // umgekippter Stuhl mitten im Raum (nur wo ringsum Platz ist)
    if (plain && !dn && (th === 'sanatorium' || th === 'lab') && chance(0.06) && !L.isWall(cc - 1, r) && !L.isWall(cc + 1, r) && !L.isWall(cc, r - 1) && !L.isWall(cc, r + 1)) sub(fx() * 0.6, fx() * 0.6, rr(0, 6), () => { const col = th === 'lab' ? 0x1c1e22 : 0x6a5238, k = th === 'lab' ? 'paint' : 'wood'; b(k, 0.42, 0.04, 0.42, 0, 0.22, 0, col, 0, 0, 1.5708); b(k, 0.04, 0.42, 0.42, 0.21, 0.02, 0, col); for (const [a, bb] of [[-0.18, -0.18], [-0.18, 0.18], [0.18, 0.18], [0.18, -0.18]]) c('steel', 0.016, 0.44, -0.22, 0.22 + a, bb, 0x8a9096, 'x', 6); solid(0, 0, 0.3, 0.45); });
  }
  // Markierungen und abgetretener Boden vor Türen; unter freiem Himmel bekommt jedes Tor einen Sturz, sonst klafft darüber eine Lücke in der Mauer
  for (const D of L.doors) { slot(D.x, D.z, D.alongX ? 0 : Math.PI / 2);
    if (!T.ceil) { SHADE = 1; const top = 3.4, sch = th === 'city' && (L.ch(D.c - 1, D.r) === '%' || L.ch(D.c, D.r - 1) === '%');
      if (L.def.id === 'works') { // Werkstor im Zaun: zwei Stahlpfosten, Querholm, Warnleuchte
        for (const sx of [-1, 1]) b('steel', 0.22, 4.1, 0.22, sx * (S / 2 + 0.11), 2.05, 0, 0x4a4f54); b('steel', S + 0.44, 0.2, 0.2, 0, 4.0, 0, 0x4a4f54); b('paint', 1.3, 0.34, 0.05, 0, 3.7, 0.13, 0xd8d4c4); b('paint', 1.3, 0.34, 0.05, 0, 3.7, -0.13, 0xd8d4c4); }
      else if (th === 'city') { bw('facade', S, 1.0, S + 2 * SK + 0.1, 0, top + 0.5, 0, STONE); for (let y = top + 1; y < H - 0.1; y += 3.5) b(sch ? 'sandstone' : 'facade', S, Math.min(3.5, H - y), S, 0, y + Math.min(3.5, H - y) / 2, 0, 0xffffff); for (const a of [0, Math.PI]) sub(0, 0, a, () => sub(0, S / 2, 0, () => { cityWall(sch, D.c, D.r, D.alongX, 0, true); if (sch) portal(); })); }
      else b('stone', S, H - top, S * 0.8, 0, (H + top) / 2, 0, 0xa8a8a0); } for (const sgn of [-1, 1]) { if (th === 'lab') f('hazard', 2.7, 0.3, 0, sgn * 0.52); else f('stain', 2.4, 1.3, 0, sgn * 0.8, 0xffffff, rr(0, 0.4)); } if (th === 'sanatorium' && chance(0.4)) f('trail', 2.2, 0.7, rr(-0.3, 0.3), 0, 0xffffff, 1.57 + rr(-0.2, 0.2)); }
  // Gräber: Kerzen, Schaufel, Erdhügel; Krähen sitzen auf den Steinen
  if (th === 'forest') for (const p of L.props.slice()) {
    if (p.kind !== 'grave') continue; slot(p.x, p.z, rr(0, 6));
    if (chance(0.55)) for (let i = 0; i < 3; i++) { const cx = rr(-0.3, 0.3), cz = 0.5 + rr(-0.15, 0.15), hh = rr(0.06, 0.16); c('paint', 0.022, hh, cx, hh / 2, cz, 0xc8c2a8, 'y', 6); const fl = world(cx, hh + 0.05, cz), sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprite('glow'), color: 0xffa040, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false })); sp.position.copy(fl); sp.scale.set(0.2, 0.24, 1); root.add(sp); candles.push({ sp, ph: rr(0, 6) }); const wk = world(cx, hh + 0.004, cz); wicks.push([wk.x, wk.y, wk.z, 0.03, 0.06]); }
    if (chance(0.35)) { c('wood', 0.018, 1.1, 0.6, 0.6, 0.3, 0x7a6448, 'y', 6); b('steel', 0.2, 0.26, 0.015, 0.6, 0.1, 0.3, 0x4a4e52); s('ground', 0.6, 0.22, 0.45, 0.2, 0.02, 1.4, 0x8a8070); }
    if (chance(0.6)) critters.push({ perch: new THREE.Vector3(p.x, p.h + 0.02, p.z) });
  }
  // ---------- Vermessene Stadt (Kapitel 1): Häuser aus dem amtlichen 3D-Gebäudemodell ----------
  // Jede Wandfläche der Vermessung wird in Fensterachsen geteilt; nahe Wände bekommen Laibungen, ferne flache Fenster. Dächer und Giebel sind die echten Flächen.
  const geoCity = () => {
    const lit = () => (!DAY && chance(LITP) ? pk([0xb08a58, 0x9a7848, 0xb89a68]) : 0), curt = () => (chance(0.45) ? pk([0xd8d4c8, 0xc8c2b0, 0xb8b0a0, 0xa89a8a]) : 0);
    const coarse = (x, z) => CS === 15 ? (Math.floor(x / 45) * 3 + 1) + ',' + (Math.floor(z / 45) * 3 + 1) : (Math.floor(x / 60) * 2) + ',' + (Math.floor(z / 60) * 2); // Häuser in 45-m-Blöcken sammeln: weniger Zeichenaufrufe
    const PAL = [0xe9e3d3, 0xe0d2a8, 0xdcbba2, 0xd3d5cf, 0xe8dcc0, 0xcfa890, 0xf0ece2, 0xd8c9a4, 0xe4d9c6], CLAD = [1.13, 1.1, 1.08];
    const poly = (key, f, col, tile = 3, up = false) => {
      const m = f.length / 3; if (m < 3) return; let nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < m; i++) { const a = i * 3, bb = ((i + 1) % m) * 3; nx += (f[a + 1] - f[bb + 1]) * (f[a + 2] + f[bb + 2]); ny += (f[a + 2] - f[bb + 2]) * (f[a] + f[bb]); nz += (f[a] - f[bb]) * (f[a + 1] + f[bb + 1]); }
      const l = Math.hypot(nx, ny, nz); if (l < 1e-6) return; nx /= l; ny /= l; nz /= l; if (up && ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      let ux = 1, uz = 0; if (Math.abs(ny) < 0.95) { const hl = Math.hypot(nx, nz); ux = -nz / hl; uz = nx / hl; }
      const vx = -uz * ny, vy = uz * nx - ux * nz, vz = ux * ny, pts = []; for (let i = 0; i < m; i++) pts.push(new THREE.Vector2(f[i * 3] * ux + f[i * 3 + 2] * uz, f[i * 3] * vx + f[i * 3 + 1] * vy + f[i * 3 + 2] * vz));
      const id = CH + '|' + key; let bt = BATCH.get(id); if (!bt) BATCH.set(id, bt = { key, ch: CH, p: [], n: [], u: [], c: [] });
      if (typeof col === 'number') C.setHex(col); else C.setRGB(col[0], col[1], col[2]); const cr = C.r * SHADE, cg = C.g * SHADE, cb = C.b * SHADE;
      for (const t of THREE.ShapeUtils.triangulateShape(pts, [])) { let i0 = t[0], i1 = t[1], i2 = t[2]; if (i0 >= m || i1 >= m || i2 >= m) continue;
        const ax = f[i1 * 3] - f[i0 * 3], ay = f[i1 * 3 + 1] - f[i0 * 3 + 1], az = f[i1 * 3 + 2] - f[i0 * 3 + 2], bx = f[i2 * 3] - f[i0 * 3], by = f[i2 * 3 + 1] - f[i0 * 3 + 1], bz = f[i2 * 3 + 2] - f[i0 * 3 + 2];
        if ((ay * bz - az * by) * nx + (az * bx - ax * bz) * ny + (ax * by - ay * bx) * nz < 0) { const k = i1; i1 = i2; i2 = k; }
        for (const i of [i0, i1, i2]) { bt.p.push(f[i * 3], f[i * 3 + 1], f[i * 3 + 2]); bt.n.push(nx, ny, nz); bt.u.push(pts[i].x / tile, pts[i].y / tile); bt.c.push(cr, cg, cb); } }
    };
    // Werkshallen (Eisenwerk Laufach): Trapezblech oder Putz über Betonsockel, Lichtband unter der Traufe, Rolltore und Stahltüren;
    // die alten Hallen sind aus Ziegel mit hohen Sprossenfenstern. Alles flach vor der vermessenen Wandfläche.
    const SHEET = [[1.05, 1.05, 1.02], [0.98, 0.93, 0.82], [0.84, 0.9, 0.86], [0.8, 0.86, 0.94], [0.66, 0.68, 0.7], [1.02, 1.0, 0.94]], GATE = [[0.55, 0.6, 0.66], [0.3, 0.42, 0.56], [0.62, 0.62, 0.6], [0.28, 0.4, 0.3], [0.6, 0.3, 0.22]];
    const worksWall = (bi, K, mx, mz, a, Lw, y0, he, fl, tint, hh2) => {
      const hh = he - y0, sn = Math.sin(a), cs = Math.cos(a), wr = rng((bi * 613 + Math.round(mx * 7 + mz * 3)) | 0), brick = K === 'brick', near = fl === 2, far = fl === 0, Z = SK + 0.012;
      SLOT.makeRotationY(a); SLOT.setPosition(mx - sn * SK, 0, mz - cs * SK); SHADE = 1;
      if (y0 < 0.3) bw('concrete', Lw, 0.7, near ? 0.1 : 0.03, 0, y0 + 0.35, SK + (near ? 0.05 : 0.015), [0.62, 0.62, 0.6]);
      if (near) { b('steel', Lw, 0.16, 0.26, 0, he + 0.02, SK + 0.1, 0x4c5156); for (const x of [-Lw / 2 + 0.25, Lw / 2 - 0.25]) if (Lw > 6) c('steel', 0.05, hh, x, y0 + hh / 2, SK + 0.07, 0x666a6e, 'y', 6); }
      const nb = Math.max(1, Math.round(Lw / (far ? 6 : 3))), bwid = Lw / nb, gates = new Set(), gh = Math.min(4.2, hh - 0.7), band = wr() < (brick ? 0.9 : 0.62), doorAt = wr() < 0.5 ? Math.floor(wr() * nb) : -1;
      if (y0 < 0.3 && Lw >= 7.5 && hh >= 4.2) for (let g = Math.floor(wr() * 4) + 1; g < nb - 1; g += 5 + Math.floor(wr() * 4)) if (wr() < 0.7) gates.add(g);
      const gcol = GATE[Math.floor(wr() * GATE.length)], lamp = () => { const lt = lit(); if (lt) put('addC', TPL.quad, 0.5, 0.3, 1, 0, 0, 0, lt, 0, 0, 0, UV.lit); };
      for (let j = 0; j < nb; j++) { const x = -Lw / 2 + (j + 0.5) * bwid;
        if (gates.has(j)) { // Rolltor mit Stahlzarge und Anfahrschutz
          const gw = Math.min(3.6, bwid * 1.15); b('shutter', gw, gh, 0.05, x, y0 + gh / 2, Z + 0.02, [gcol[0] * 1.5, gcol[1] * 1.5, gcol[2] * 1.5]);
          if (near) { for (const sx of [-1, 1]) { b('steel', 0.14, gh + 0.14, 0.12, x + sx * (gw / 2 + 0.07), y0 + gh / 2 + 0.07, Z + 0.05, 0x3c4044); c('paint', 0.07, 0.9, x + sx * (gw / 2 + 0.3), y0 + 0.45, SK + 0.35, 0xd0a010, 'y', 8); } b('steel', gw + 0.28, 0.3, 0.2, x, y0 + gh + 0.15, Z + 0.08, 0x3c4044); }
          const lt = lit(); if (lt) put('addC', TPL.quad, 0.7, 0.22, 1, x, y0 + gh + 0.55, Z + 0.06, lt, 0, 0, 0, UV.lit); continue; }
        if (j === doorAt && !far && y0 < 0.3 && hh > 2.6) { b('paint', 1.06, 2.14, 0.05, x, y0 + 1.07, Z + 0.02, 0x4a5258); if (near) { b('steel', 1.2, 0.08, 0.1, x, y0 + 2.2, Z + 0.04, 0x33373a); b('steel', 0.1, 0.03, 0.06, x + 0.38, y0 + 1.05, Z + 0.07, 0x9a9ea2); } continue; }
        if (!band) continue;
        if (brick) { // hohes Sprossenfenster im Ziegel, darüber ein Sturz
          const wh = Math.min(2.6, hh - 2.2), wy = y0 + 1.3 + wh / 2; if (wh < 1.1) continue; const lt = lit();
          b('paint', 1.5, wh + 0.1, 0.03, x, wy, Z, 0x2c3136); b('pane', 1.36, wh - 0.04, 0.03, x, wy, Z + 0.012, 0x1a232b);
          if (near) { for (const k of [-1, 1]) b('paint', 0.035, wh - 0.04, 0.02, x + k * 0.23, wy, Z + 0.032, 0x2c3136); for (let k = 1; k < 4; k++) b('paint', 1.36, 0.035, 0.02, x, wy - wh / 2 + (wh * k) / 4, Z + 0.032, 0x2c3136); bw('concrete', 1.7, 0.22, 0.08, x, wy + wh / 2 + 0.16, SK + 0.04, [0.7, 0.68, 0.64]); }
          if (lt) put('addC', TPL.quad, 1.36, wh - 0.04, 1, x, wy, Z + 0.05, lt, 0, 0, 0, UV.lit);
          if (hh > 8.5) { const y2 = wy + wh + 1.3; b('paint', 1.5, 1.5, 0.03, x, y2, Z, 0x2c3136); b('pane', 1.36, 1.36, 0.03, x, y2, Z + 0.012, 0x1a232b); }
        } else if (hh >= 4.6) { // Lichtband unter der Traufe
          const wh = hh > 9 ? 1.8 : 1.15, wy = he - 0.75 - wh / 2, lt = lit();
          b('paint', bwid + 0.02, wh + 0.12, 0.03, x, wy, Z, 0x5a6066); b('pane', bwid - 0.1, wh, 0.03, x, wy, Z + 0.012, 0x24313a);
          if (near) b('paint', 0.05, wh, 0.02, x, wy, Z + 0.032, 0x5a6066);
          if (lt) put('addC', TPL.quad, bwid - 0.1, wh, 1, x, wy, Z + 0.05, lt, 0, 0, 0, UV.lit);
        } else { const lt = lit(); b('paint', 1.3, 1.16, 0.03, x, y0 + 1.75, Z, 0xd8d8d2); b('pane', 1.18, 1.04, 0.03, x, y0 + 1.75, Z + 0.012, 0x1c262e); if (lt) put('addC', TPL.quad, 1.18, 1.04, 1, x, y0 + 1.75, Z + 0.05, lt, 0, 0, 0, UV.lit); }
      }
    };
    GD.b.forEach((B, bi) => {
      const hr = rng(bi * 977 + 131), h = []; for (let i = 0; i < 10; i++) h.push(hr());
      const f0 = B.f[0]; let cx = 0, cz = 0; for (let i = 0; i < f0.length; i += 2) { cx += f0[i]; cz += f0[i + 1]; } cx /= f0.length / 2; cz /= f0.length / 2;
      const K = B.k, WK = K === 'works' || K === 'brick', stoneB = K === 'hall' || K === 'wall' || (K === 'public' && h[0] < 0.35) || (K === 'church' && h[0] < 0.5), wkey = K === 'brick' ? 'brick' : K === 'works' && h[4] < 0.7 ? 'sheet' : stoneB ? 'sandstone' : 'facade';
      const tint = K === 'brick' ? [1.5 + h[5] * 0.3, 1.38 + h[5] * 0.25, 1.3 + h[5] * 0.2] : K === 'works' ? (wkey === 'sheet' ? SHEET[Math.floor(h[5] * SHEET.length)] : onPl([0xe2dfd6, 0xd6d2c4, 0xcfd3d2][Math.floor(h[5] * 3)], 0.9)) : stoneB ? (K === 'hall' ? CLAD : [0.98, 0.96, 0.95]) : K === 'church' ? onPl([0xe6dfd0, 0xd9cdb8, 0xe9e3d6][bi % 3], 0.92) : K === 'public' ? onPl([0xe4dccb, 0xd9d0bd, 0xe9e5da][Math.floor(h[1] * 3)], 0.9) : K === 'house' ? onPl(PAL[Math.floor(h[7] * 9)], 0.9) : onPl(0xb9b3a5, 0.85);
      const dark = [tint[0] * 0.6, tint[1] * 0.6, tint[2] * 0.6], fk = K !== 'house' || h[1] < 0.62 ? 1 : h[1] < 0.82 ? 0 : 2, frame = [onPl(0xe2ded2), STONE, onPl(0xb9b3a5)][stoneB ? 0 : fk], frameHex = stoneB || fk !== 1 ? 0xd6d2c6 : 0xa66551;
      const shut = K === 'house' && h[2] < 0.22 ? [[0.42, 0.62, 0.46], [0.9, 0.42, 0.36], [0.5, 0.6, 0.72], [0.8, 0.74, 0.6]][Math.floor(h[3] * 4)] : 0, stoneGF = K === 'house' && h[9] < 0.4;
      const slate = K === 'church' || (K === 'public' && h[2] < 0.35) || h[6] < 0.1, roofC = slate ? [0.5, 0.52, 0.58] : [[1, 1, 1], [0.88, 0.82, 0.8], [0.76, 0.68, 0.64]][Math.floor(h[6] * 3)], sh0 = K === 'house' ? 0.93 + h[8] * 0.12 : 1;
      slot(cx, cz, 0); CH = coarse(cx, cz); SHADE = sh0;
      const RC = B.rc || null; B.r.forEach((r, ri) => { if (RC && RC[ri]) { poly('matte', r, RC[ri], 3, true); return; } let lo = 1e9, hi = -1e9; for (let i = 1; i < r.length; i += 3) { lo = Math.min(lo, r[i]); hi = Math.max(hi, r[i]); } if (hi - lo < 0.2 || K === 'hall') poly(K === 'hall' ? 'steel' : 'matte', r, K === 'hall' ? 0x3a3f44 : 0x47484a, 3, true); else poly(slate ? 'slate' : 'roof', r, roofC, slate ? 2.4 : 3, true); });
      for (const p of B.p) poly(wkey, p, tint, stoneB ? 1.5 : 3);
      for (const [mx, mz, a, Lw, y0, he, fl0] of B.w) {
        const fl = low && fl0 === 2 ? 1 : fl0, hh = he - y0, sn = Math.sin(a), cs = Math.cos(a), x0 = mx - cs * Lw / 2, z0 = mz + sn * Lw / 2, x1 = mx + cs * Lw / 2, z1 = mz - sn * Lw / 2;
        if (WK) { SHADE = sh0; poly(wkey, [x0, y0, z0, x1, y0, z1, x1, he, z1, x0, he, z0], tint, 3); if (hh >= 2.4 && (fl !== 0 || (Lw >= 9 && hh >= 5))) worksWall(bi, K, mx, mz, a, Lw, y0, he, fl, tint); continue; }
        SHADE = sh0; if (fl !== 2 || K === 'shed' || K === 'wall') poly(wkey, [x0, y0, z0, x1, y0, z1, x1, he, z1, x0, he, z0], tint, stoneB ? 1.5 : 3);
        if (fl === 0 || K === 'shed' || K === 'wall' || hh < 2.3) continue;
        const nb = Math.max(1, Math.round(Lw / 3)), bwid = Lw / nb, tall = K === 'church', gH = tall || hh < 6 ? hh : K === 'hall' ? 4.5 : 3.5, nU = gH < hh ? Math.max(1, Math.round((hh - gH) / 3.15)) : 0, sH = nU ? (hh - gH) / nU : 0;
        const flatW = (x, yc, w, wh) => { b('paint', w + 0.14, wh + 0.14, 0.02, x, yc, SK + 0.008, frameHex); b('pane', w, wh, 0.02, x, yc, SK + 0.018, 0x202a33); const lt = lit(); if (lt) put('addC', TPL.quad, w, wh, 1, x, yc, SK + 0.034, lt, 0, 0, 0, UV.lit); };
        for (let j = 0; j < nb; j++) {
          const s = -Lw / 2 + (j + 0.5) * bwid, hsh = rng((bi * 131 + j * 17 + Math.round(mx * 3 + mz)) | 0)(), big = j % 2 === 0 || nb < 3;
          SLOT.makeRotationY(a); SLOT.scale(V.set(bwid / 3, 1, 1)); SLOT.setPosition(mx + cs * s - sn * SK, 0, mz - sn * s - cs * SK); SHADE = sh0;
          if (fl === 1) { // ferne Wand: flache Fenster vor der Wandfläche
            if (tall) { if (big) flatW(0, y0 + hh * 0.55, 1.15, Math.min(6, hh * 0.45)); }
            else if (K === 'hall') { if (nU) { b('pane', 2.7, gH - 0.9, 0.02, 0, y0 + gH / 2 - 0.2, SK + 0.014, 0x18202a); for (const x of [-0.75, 0.75]) flatW(x, y0 + gH + (hh - gH) / 2, 0.8, (hh - gH) * 0.72); } else b('pane', 2.6, hh * 0.7, 0.02, 0, y0 + hh * 0.5, SK + 0.014, 0x18202a); }
            else if (!nU) flatW(0, y0 + hh * 0.55, 1.0, Math.min(1.6, hh * 0.45));
            else { flatW(0, y0 + 1.95, 1.05, 1.5); for (let k = 0; k < nU; k++) flatW(0, y0 + gH + sH * (k + 0.52), 1.05, Math.min(1.7, sH * 0.55)); }
            continue; }
          const wo = () => ({ frame, surround: !stoneB || K === 'public', t: 0.12, lit: lit(), curt: curt(), shut, sprossen: h[1] < 0.5, wood: WOODW });
          if (tall) { const hs = big ? [{ x: 0, y: y0 + hh * 0.55, w: 1.15, h: Math.min(6, hh * 0.45) }] : []; skin(wkey, y0, he, hs, tint); for (const o of hs) winDeep(o.x, o.y, o.w, o.h, { frame: STONE, surround: 1, t: 0.16, kreuz: 1, lit: lit() }); bw('facade', S, 0.7, 0.06, 0, y0 + 0.35, SK + 0.03, STONE2); }
          else if (K === 'hall') { // Stadthalle: Glasfront hinter Sandsteinpfeilern, darüber Verkleidung mit hohen Fensterschlitzen
            if (nU) { b('pane', S, gH - 0.7, 0.02, 0, y0 + (gH - 0.7) / 2, 0.05, 0x18202a); for (const x of [-0.75, 0.75]) b('matte', 0.06, gH - 0.7, 0.08, x, y0 + (gH - 0.7) / 2, 0.08, 0x24282c); b('matte', S, 0.06, 0.08, 0, y0 + 2.6, 0.08, 0x24282c);
              bw('sandstone', 0.34, gH - 0.7, 0.5, -1.33, y0 + (gH - 0.7) / 2, 0.25, CLAD); bw('facade', S, 0.7, SK + 0.12, 0, y0 + gH - 0.35, (SK + 0.12) / 2, onPl(0xc4927f));
              const uh = hh - gH, hs = uh > 2.2 ? [-0.75, 0.75].map(x => ({ x, y: y0 + gH + uh * 0.5, w: 0.8, h: uh * 0.74 })) : []; skin('sandstone', y0 + gH, he, hs, CLAD); for (const o of hs) winDeep(o.x, o.y, o.w, o.h, { wood: 0x2a2e32, frame: STONE2, lit: lit() }); }
            else { const hs = [{ x: 0, y: y0 + hh * 0.5, w: 2.3, h: hh * 0.66 }]; skin('sandstone', y0, he, hs, CLAD); b('pane', 2.3, hh * 0.66, 0.02, 0, y0 + hh * 0.5, 0.05, 0x18202a); b('matte', 0.06, hh * 0.66, 0.08, 0, y0 + hh * 0.5, 0.08, 0x24282c); }
            b('steel', S, 0.3, 0.9, 0, he + 0.15, SK + 0.2, 0x3a3f44); continue; }
          else if (!nU) { const hs = [{ x: 0, y: y0 + hh * 0.55, w: 1.05, h: Math.min(1.6, hh * 0.45) }]; skin(wkey, y0, he, hs, tint); winDeep(0, hs[0].y, hs[0].w, hs[0].h, wo()); }
          else { const kind = y0 > 0.3 ? '' : K === 'house' ? (hsh < 0.3 ? 'shop' : hsh < 0.46 ? 'housedoor' : '') : hsh < 0.1 ? 'housedoor' : '', gc = stoneGF ? STONE : tint, gk = stoneGF ? 'facade' : wkey;
            if (kind === 'shop') { skin(gk, y0, y0 + gH, [{ x: 0, y: 1.39, w: 2.72, h: 2.78 }], gc); I.shop(); }
            else if (kind === 'housedoor') { skin(gk, y0, y0 + gH, [{ x: 0, y: 1.36, w: 1.56, h: 2.72 }], gc); I.housedoor(); }
            else { const g1 = { x: 0, y: y0 + 1.95, w: 1.08, h: 1.55 }; skin(gk, y0, y0 + gH, [g1], gc); winDeep(g1.x, g1.y, g1.w, g1.h, { ...wo(), frame: stoneGF ? STONE2 : frame, shut: 0 }); }
            bw('facade', S, 0.5, 0.05, 0, y0 + 0.25, SK + 0.025, stoneGF || stoneB ? STONE2 : dark);
            const hs = []; for (let k = 0; k < nU; k++) hs.push({ x: 0, y: y0 + gH + sH * (k + 0.52), w: 1.08, h: Math.min(1.75, sH * 0.56) }); skin(wkey, y0 + gH, he, hs, tint); for (const o of hs) winDeep(o.x, o.y, o.w, o.h, wo());
            bw('facade', S, 0.16, 0.07, 0, y0 + gH + 0.02, SK + 0.035, fk === 1 ? STONE : dark); }
          bw('facade', S, 0.22, 0.4, 0, he - 0.11, SK + 0.2, fk === 1 ? STONE : dark); b('matte', S, 0.08, 0.5, 0, he + 0.02, SK + 0.22, 0x3a3632); // Traufgesims
        }
      }
    });
    // Absperrung am Rand des Spielfelds: Betonleitwand mit Bauzaun, wo kein Haus steht
    SHADE = 1; const walk = (c, r) => { const ch = L.ch(c, r); return ch !== '#' && ch !== '%' && ch !== '~'; };
    // An Hauswänden steht keine Absperrung. Liegt in einem gesperrten Feld aber nur eine Hausecke, bliebe daneben eine Lücke, die offen aussieht und doch gesperrt ist:
    // im Werk wird deshalb je Feldkante geprüft, ob dort wirklich ein Haus steht (fünf Messpunkte knapp hinter der Kante), sonst wird der Zaun gezogen.
    const FP = L.def.id === 'works' ? GD.b.flatMap(bb => bb.f.map(f => { let ax = 1e9, az = 1e9, bx = -1e9, bz = -1e9; for (let i = 0; i < f.length; i += 2) { ax = Math.min(ax, f[i]); bx = Math.max(bx, f[i]); az = Math.min(az, f[i + 1]); bz = Math.max(bz, f[i + 1]); } return { f, ax, az, bx, bz }; })) : null;
    const inHouse = (x, z) => { for (const { f, ax, az, bx, bz } of FP) { if (x < ax || x > bx || z < az || z > bz) continue; const m = f.length / 2; let ins = false; for (let i = 0, j = m - 1; i < m; j = i++) { const xi = f[2 * i], zi = f[2 * i + 1], xj = f[2 * j], zj = f[2 * j + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins; } if (ins) return true; } return false; };
    for (let r = 0; r < L.h; r++) for (let cc = 0; cc < L.w; cc++) { if (L.ch(cc, r) !== '#') continue; const house = L.gin[r * L.w + cc] || L.gE[r * L.w + cc]; if (house && !FP) continue;
      for (const [dx, dz, a] of [[1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2], [0, 1, 0], [0, -1, Math.PI]]) { if (!walk(cc + dx, r + dz)) continue;
        if (house) { let free = 0; for (const t of [-1.2, -0.6, 0, 0.6, 1.2]) if (!inHouse((cc + 0.5 + dx * 0.4) * S + (dz ? t : 0), (r + 0.5 + dz * 0.4) * S + (dx ? t : 0))) free++; if (free < 2) continue; gapN++; }
        slot((cc + 0.5 + dx * 0.5) * S, (r + 0.5 + dz * 0.5) * S, a); CH = coarse(cc * S, r * S); SHADE = 1; const z = -0.3;
        bw('facade', S, 0.85, 0.5, 0, 0.425, z, [0.62, 0.62, 0.62]); bw('facade', S, 0.12, 0.62, 0, 0.06, z, [0.55, 0.55, 0.55]); for (const x of [-1.45, 0, 1.45]) c('steel', 0.03, 1.9, x, 1.8, z, 0x6a6e72, 'y', 6); for (const y of [0.95, 2.7]) b('steel', S, 0.04, 0.04, 0, y, z, 0x6a6e72);
        for (let i = 0; i < 12; i++) b('steel', 0.014, 1.75, 0.014, -1.38 + i * 0.25, 1.83, z, 0x74787c); for (let i = 0; i < 4; i++) b('steel', S, 0.012, 0.012, 0, 1.2 + i * 0.4, z, 0x74787c);
        if (chance(0.22)) d('sQ', 1.5, 1.5, 0, 1.9, 0xffffff, 0, z + 0.04); else if (chance(0.12)) d('sHalt', 1.4, 1.4, 0, 1.9, 0xffffff, 0, z + 0.04); } }
    if (GD.road) { // Hauptstraße: glattes Asphaltband über der Mittellinie, Leitlinie und Randsteine
      const RD = GD.road, hw = 3.6; SHADE = 1; let run = 0;
      for (let i = 0; i < RD.length - 1; i++) { const [xa, za] = RD[i], [xb, zb] = RD[i + 1], len = Math.hypot(xb - xa, zb - za), ang = Math.atan2(-(zb - za), xb - xa), n = Math.ceil(len / 12);
        for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = xa + (xb - xa) * t, z = za + (zb - za) * t, sl = len / n; slot(x, z, ang); CH = coarse(x, z);
          bw('asphalt', sl + 0.3, 0.05, hw * 2, 0, 0.012, 0, [0.62, 0.62, 0.64], 4);
          for (const sz of [-1, 1]) { bw('concrete', sl + 0.3, 0.14, 0.16, 0, 0.07, sz * (hw + 0.08), [0.7, 0.7, 0.68]); b('matte', sl + 0.3, 0.012, 0.12, 0, 0.04, sz * (hw - 0.3), 0xa8a8a2); } }
        for (let dsh = 4.5 - (run % 9); dsh < len; dsh += 9) { const t = dsh / len, x = xa + (xb - xa) * t, z = za + (zb - za) * t; slot(x, z, ang); CH = coarse(x, z); b('matte', 3, 0.012, 0.12, 0, 0.04, 0, 0xb4b4ae); } run += len; } }
    if (L.def.id === 'works') { // Kranbahn über dem Formkastenlager (Lage und Maße aus dem Luftbild): Stützen, zwei Schienenträger, Querriegel, eine Kranbrücke mit Lastmagnet
      const x0 = 83.2 * S, x1 = 88.1 * S, z0 = 45.1 * S, z1 = 52.3 * S, hy = 7.2, GR = 0x5e7466, zm = (z0 + z1) / 2, xm = (x0 + x1) / 2, span = x1 - x0; SHADE = 1;
      for (const x of [x0, x1]) { slot(x, zm, 0); CH = coarse(x, zm); b('steel', 0.34, 0.5, z1 - z0 + 0.8, 0, hy, 0, GR); b('steel', 0.09, 0.07, z1 - z0 + 0.8, 0, hy + 0.28, 0, 0x2c2c2e);
        for (const zc of [45.2, 47.9, 50.4, 52.2]) { slot(x, zc * S, 0); CH = coarse(x, zc * S); b('steel', 0.3, hy, 0.3, 0, hy / 2, 0, GR); b('concrete', 0.8, 0.45, 0.8, 0, 0.22, 0, 0x9a9a94); for (const e of [-1, 1]) b('steel', 0.07, 2.4, 0.07, 0, hy - 1.0, e * 0.72, GR, 0, e * 0.62, 0); solid(0, 0, 0.42, hy); } }
      for (const zc of [45.2, 47.9, 50.4]) { slot(xm, zc * S, 0); CH = coarse(xm, zc * S); b('steel', span, 0.3, 0.22, 0, hy - 0.45, 0, GR); }
      const zb = 46.6 * S, tx = span * 0.16; slot(xm, zb, 0); CH = coarse(xm, zb);
      for (const dz of [-0.7, 0.7]) b('paint', span + 1.0, 0.7, 0.28, 0, hy + 0.66, dz, 0xb08a18); for (const e of [-1, 1]) b('paint', 0.5, 0.5, 2.2, e * span / 2, hy + 0.56, 0, 0x8a6c14);
      b('paint', 1.5, 0.6, 1.7, tx, hy + 1.3, 0, GR); for (const dx of [-0.25, 0.25]) c('steel', 0.012, 3.4, tx + dx, hy - 0.7, 0, 0x1c1c1c, 'y', 6); c('steel', 0.62, 0.28, tx, hy - 2.54, 0, 0x3a3a3c); c('steel', 0.2, 0.3, tx, hy - 2.26, 0, 0x2a2a2a);
    }
    // Boden jenseits des Rasters
    const W = L.w * S, D = L.h * S; dyn(() => { SHADE = 1; for (const [x, z, w, dd] of [[-200, D / 2, 400, D + 800], [W + 200, D / 2, 400, D + 800], [W / 2, -200, W, 400], [W / 2, D + 200, W, 400]]) poly('matte', [x - w / 2, -0.04, z - dd / 2, x - w / 2, -0.04, z + dd / 2, x + w / 2, -0.04, z + dd / 2, x + w / 2, -0.04, z - dd / 2], 0x5a5a56, 3, true); });
  };
  if (GD) geoCity();
  meshes(BATCH, (bt) => { let g = chunks.get(bt.ch); if (!g) { g = new THREE.Group(); const [a, bb] = bt.ch.split(',').map(Number); g.userData = { x: a * CS + CS / 2, z: bb * CS + CS / 2 }; chunks.set(bt.ch, g); root.add(g); } return g; });

  // ---------- Gras (Garten): viele Büschel als eine Instanzgruppe ----------
  if (th === 'forest') {
    const gg = new THREE.BufferGeometry(), u = UV.grass, P = [], Uu = [], Nn = []; for (const a of [0, 1.0472, 2.0944]) { const cx = Math.cos(a) * 0.5, sz = Math.sin(a) * 0.5; for (const [k, y, uu, vv] of [[-1, 0, 0, 0], [1, 0, 1, 0], [1, 1, 1, 1], [-1, 0, 0, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) { P.push(cx * k, y, sz * k); Uu.push(u[0] + uu * u[2], u[1] + vv * u[3]); Nn.push(0, 1, 0); } }
    gg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(Uu, 2)); gg.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(54).fill(1), 3));
    const n = low ? 260 : q.name === 'high' ? 900 : 560, inst = new THREE.InstancedMesh(gg, M.grass, n); let k = 0;
    for (let i = 0; i < n * 6 && k < n; i++) { const x = rr(S, (L.w - 1) * S), z = rr(S, (L.h - 1) * S), cc = Math.floor(x / S), r = Math.floor(z / S), ch = L.ch(cc, r); if (L.isWall(cc, r) || ch === 'w' || door(cc, r)) continue; const edge = L.isWall(cc - 1, r) || L.isWall(cc + 1, r) || L.isWall(cc, r - 1) || L.isWall(cc, r + 1); if (!edge && R() < 0.45) continue; const sc = rr(0.5, 1.1) * (edge ? 1.25 : 1); O.position.set(x, 0, z); O.rotation.set(0, rr(0, 6), 0); O.scale.set(sc, sc * rr(0.5, 0.9), sc); O.updateMatrix(); inst.setMatrixAt(k++, O.matrix); }
    inst.count = k; inst.frustumCulled = false; inst.receiveShadow = true; root.add(inst); geos.push(gg);
  }

  // ---------- Fliegen: schwirrende Punkte über Leichensäcken und Unrat ----------
  let flies = null;
  if (fliesAt.length) {
    const n = fliesAt.length * 16, P = new Float32Array(n * 3), Sd = new Float32Array(n * 4); fliesAt.forEach((p, i) => { for (let j = 0; j < 16; j++) { const k = i * 16 + j; P.set([p.x, p.y, p.z], k * 3); Sd.set([rr(2, 6), rr(2, 6), rr(2, 6), rr(0, 6.28)], k * 4); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('seed', new THREE.BufferAttribute(Sd, 4));
    flies = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uS: { value: 600 } }, transparent: true, depthWrite: false,
      vertexShader: 'attribute vec4 seed; uniform float uT; uniform float uS; varying float vA; void main(){ vec3 p = position + vec3(sin(uT * seed.x + seed.w), sin(uT * seed.y + seed.w * 1.7) * 0.55, cos(uT * seed.z + seed.w * 2.3)) * 0.38; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; float d = -mv.z; gl_PointSize = clamp(0.016 * uS / d, 1.0, 5.0); vA = smoothstep(26.0, 6.0, d); }',
      fragmentShader: 'varying float vA; void main(){ if (length(gl_PointCoord - 0.5) > 0.5) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, 0.85 * vA); }' }));
    flies.frustumCulled = false; root.add(flies); geos.push(g);
  }

  // ---------- Tropfen und Wellenringe ----------
  const dropG = new THREE.SphereGeometry(1, 5, 4), ringG = new THREE.RingGeometry(0.86, 1, 20), dropM = new THREE.MeshBasicMaterial({ color: 0x8fa5a0, transparent: true, opacity: 0.7 }); geos.push(dropG, ringG); ringG.rotateX(-Math.PI / 2);
  const drops = [], rings = []; for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(dropG, dropM); m.scale.set(0.012, 0.03, 0.012); m.visible = false; root.add(m); drops.push({ m, v: 0, fy: 0, on: false }); }
  for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: 0x9fb5b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; m.renderOrder = 2; root.add(m); rings.push({ m, t: 0, r: 0.3 }); }
  const ring = (x, y, z, r) => { const o = rings.find(o => o.t <= 0); if (!o) return; o.t = 1; o.r = r; o.m.position.set(x, y, z); o.m.visible = true; };
  for (const dp of drips) dp.t = rr(0, dp.T);

  // ---------- Nebelschwaden dicht über dem Boden ----------
  const wisps = [];
  if (th === 'city' && !GD) dyn(skyline); // eigene Gruppe: bleibt aus jeder Entfernung sichtbar
  if (!low && (th === 'forest' || th === 'sewer' || (th === 'city' && !DAY))) for (let i = 0; i < 16; i++) { const x = rr(S, (L.w - 1) * S), z = rr(S, (L.h - 1) * S); if (L.solidWorld(x, z)) continue; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprite('glow'), color: th === 'sewer' ? 0x6a8a6a : 0x8090b0, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending })); sp.scale.set(rr(5, 8), rr(1.2, 2), 1); sp.position.set(x, rr(0.4, 0.8), z); root.add(sp); wisps.push({ sp, x, z, ph: rr(0, 6) }); }

  // ---------- Ratten und Krähen ----------
  const rats = [], crows = [];
  if (th !== 'forest') {
    const cells = []; for (let r = 0; r < L.h; r++) for (let cc = 0; cc < L.w; cc++) if (L.ch(cc, r) === '.' && Math.hypot(L.cx(cc) - L.start.x, L.cx(r) - L.start.z) > 7) cells.push([cc, r]);
    const n = Math.min(cells.length, { sanatorium: 6, sewer: 9, lab: 4, city: 6 }[th] || 4);
    for (let i = 0; i < n; i++) { const [cc, r] = cells.splice(ri(cells.length), 1)[0], sc = rr(0.62, 0.86);
      // Wanderratte: durchgehend geformter Körper von der spitzen Schnauze bis zum runden Hinterteil, runde nackte Ohren, Knopfaugen, rosa Pfoten, langer nackter Schwanz am Boden
      const scanRat = prop('p_rat', { h: 0.105, tint: pk([0xffffff, 0xd8d0c8, 0xb8b0a8, 0xe8dccc]) }); // gescannte Wanderratte (Poly Haven), in vier Fellhelligkeiten
      const g = scanRat ? (() => { const w = new THREE.Group(); scanRat.rotation.y = faceYaw('p_rat', scanRat, false); w.add(scanRat); root.add(w); return w; })() : dyn(() => { const col = pk([0x4a4036, 0x3a332c, 0x5a4e42, 0x66584a]), skin = 0x9a6c64;
        put(FUR, tube([[0.036, -0.096, 0.006, 0.006], [0.046, -0.076, 0.03, 0.032], [0.052, -0.02, 0.04, 0.044], [0.048, 0.05, 0.032, 0.034], [0.046, 0.098, 0.023, 0.024], [0.044, 0.126, 0.021, 0.021], [0.039, 0.162, 0.011, 0.011], [0.037, 0.186, 0.004, 0.004]], { kf: (t, up) => 1 - 0.22 * up, uv: 14 }), 1, 1, 1, 0, 0, 0, col);
        s2('matte', 0.0052, 0.0052, 0.0052, 0, 0.037, 0.188, skin); b('matte', 0.06, 0.0015, 0.0015, 0, 0.037, 0.172, 0xcfcac0);
        for (const sx of [-1, 1]) { s2('matte', 0.0105, 0.012, 0.004, sx * 0.018, 0.067, 0.106, 0x7a5a54); s2('paint', 0.0042, 0.0042, 0.0042, sx * 0.0155, 0.053, 0.14, 0x050505);
          for (const sz of [0.065, -0.05]) { s2('matte', 0.0065, 0.0042, 0.013, sx * 0.02, 0.0042, sz + 0.007, skin); c(FUR, 0.0065, 0.022, sx * 0.02, 0.015, sz, col, 'y', 6); } }
        put('matte', tube([[0.03, 0.01, 0.0075, 0.0075], [0.012, -0.03, 0.0065, 0.0065], [0.008, -0.1, 0.005, 0.005], [0.007, -0.17, 0.0032, 0.0032], [0.006, -0.215, 0.0012, 0.0012]], { seg: 6, sub: 3 }), 1, 1, 1, 0, 0, -0.088, skin, 0, rr(-0.35, 0.35)); });
      g.scale.setScalar(scanRat ? sc * 1.25 : sc); if (!scanRat) g.traverse(m => { if (m.isMesh) m.receiveShadow = false; }); const o = { g, x: L.cx(cc) + rr(-1.2, 1.2), z: L.cx(r) + rr(-1.2, 1.2), yaw: rr(0, 6), st: 0, t: rr(1, 4), tx: 0, tz: 0, dead: false }; g.position.set(o.x, 0, o.z); rats.push(o); }
  }
  for (const cr of critters.slice(0, 7)) {
    const g = dyn(() => { s('matte', 0.06, 0.065, 0.12, 0, 0.09, 0, 0x08080a); s('matte', 0.04, 0.04, 0.045, 0, 0.16, 0.09, 0x08080a); put('matte', TPL.cone, 0.012, 0.06, 0.012, 0, 0.155, 0.15, 0x1a1a1c, Math.PI / 2); b('matte', 0.07, 0.01, 0.12, 0, 0.07, -0.15, 0x08080a, 0, 0.3); for (const sx of [-1, 1]) c('matte', 0.004, 0.06, sx * 0.02, 0.03, 0, 0x2a2a2a, 'y', 6); });
    const wings = [-1, 1].map(sx => { const w = dyn(() => { b('matte', 0.26, 0.008, 0.13, sx * 0.13, 0, 0, 0x0a0a0c); b('matte', 0.14, 0.006, 0.09, sx * 0.3, 0, -0.02, 0x0a0a0c); }); g.add(w); w.position.set(sx * 0.03, 0.12, 0); w.rotation.z = sx * -1.35; return w; });
    g.position.copy(cr.perch); g.rotation.y = rr(0, 6); crows.push({ g, wings, st: 0, t: rr(1, 4), vx: 0, vy: 0, vz: 0, dead: false });
  }
  const flee = (o, fromX, fromZ) => { // Ratte sucht ein Ziel weg von der Gefahr, das sie auf gerader Linie erreicht
    const away = Math.atan2(o.x - fromX, o.z - fromZ);
    for (let i = 0; i < 10; i++) { const a = away + rand(-1.3, 1.3), dist = rand(4, 9), tx = o.x + Math.sin(a) * dist, tz = o.z + Math.cos(a) * dist; if (!L.circleSolid(tx, tz, 0.2) && L.los(o.x, o.z, tx, tz)) { o.tx = tx; o.tz = tz; o.st = 1; if (Math.random() < 0.6) Audio.squeak({ x: o.x, y: 0.1, z: o.z }); else Audio.scurry({ x: o.x, y: 0.1, z: o.z }); return; } }
    o.t = 0.6;
  };
  const takeoff = (o, fromX, fromZ) => { const a = Math.atan2(o.g.position.x - fromX, o.g.position.z - fromZ) + rand(-0.6, 0.6); o.st = 1; o.vx = Math.sin(a) * rand(3, 5); o.vz = Math.cos(a) * rand(3, 5); o.vy = rand(2.6, 3.6); o.g.rotation.y = a; Audio.flap(o.g.position); if (Math.random() < 0.8) Audio.caw(o.g.position); };

  // ---------- Weitere Tiere: Tauben, kreisende Vögel, Fledermäuse, Katzen, Fuchs und Rehe ----------
  const sm = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }, pit = (x, z) => L.isPit(Math.floor(x / S), Math.floor(z / S));
  const open = []; for (let r = 1; r < L.h - 1; r++) for (let cc = 1; cc < L.w - 1; cc++) if (L.ch(cc, r) === '.' && !L.circleSolid(L.cx(cc), L.cx(r), 1.1) && Math.hypot(L.cx(cc) - L.start.x, L.cx(r) - L.start.z) > 10) open.push([L.cx(cc), L.cx(r)]);
  const spot = () => (open.length ? open.splice(ri(open.length), 1)[0] : null);
  // Tauben: Schwärme am Boden, picken und trippeln, fliegen gemeinsam auf und landen an anderer Stelle
  const flocks = [], pigeons = [];
  if (th === 'city') for (let f = 0; f < (low ? 1 : 3); f++) { const c0 = spot(); if (!c0) break; const fl = { x: c0[0], z: c0[1], birds: [], st: 0, coo: rr(2, 8) }; flocks.push(fl);
    for (let i = 0, n = 5 + ri(4); i < n; i++) { const col = pk([0x6f7480, 0x5c606c, 0x8a8c92, 0x4a4c56]), hc = pk([0x4a5a5c, 0x555a66]);
      const g = dyn(() => { s('matte', 0.05, 0.052, 0.09, 0, 0.085, 0, col); s('matte', 0.03, 0.032, 0.034, 0, 0.15, 0.065, hc); put('matte', TPL.cone, 0.008, 0.03, 0.008, 0, 0.148, 0.105, 0x2a2a2c, Math.PI / 2); b('matte', 0.05, 0.008, 0.09, 0, 0.075, -0.11, 0x3a3c44, 0, 0.2); for (const sx of [-1, 1]) c('matte', 0.004, 0.045, sx * 0.018, 0.022, 0, 0x9a4a4a, 'y', 6); });
      const wings = [-1, 1].map(sx => { const w = dyn(() => { b('matte', 0.17, 0.006, 0.09, sx * 0.085, 0, 0, col); b('matte', 0.1, 0.005, 0.06, sx * 0.2, 0, -0.015, 0x3a3c44); }); g.add(w); w.position.set(sx * 0.025, 0.1, 0); w.rotation.z = sx * -1.35; return w; });
      g.scale.setScalar(rr(0.9, 1.1)); const o = { g, wings, fl, x: fl.x + rr(-1.4, 1.4), z: fl.z + rr(-1.4, 1.4), yaw: rr(0, 6), st: 0, t: rr(0.5, 4), tx: 0, tz: 0, u: 0, T: 1, sx: 0, sz: 0, ex: 0, ez: 0, H: 5, del: 0, loop: 0, ph: rr(0, 6), dead: false };
      g.position.set(o.x, 0, o.z); g.rotation.y = o.yaw; fl.birds.push(o); pigeons.push(o); } }
  const scatter = (fl, fromX, fromZ) => { if (fl.st) return; const away = Math.atan2(fl.x - fromX, fl.z - fromZ), pp = G.player.pos, x0 = fl.x, z0 = fl.z; let tx = 0, tz = 0, H = rand(4.5, 7), found = false;
    for (let i = 0; i < 14 && !found; i++) { const a = away + rand(-1.4, 1.4), d = rand(12, 26); tx = x0 + Math.sin(a) * d; tz = z0 + Math.cos(a) * d; found = !L.circleSolid(tx, tz, 1.3) && !pit(tx, tz) && L.los(x0, z0, tx, tz) && Math.hypot(tx - pp.x, tz - pp.z) > 9; }
    if (!found) { tx = x0; tz = z0; H = rand(9, 12); } // kein freier Platz in Sicht: eine enge Runde hoch über der Stelle und zurück
    const d = Math.max(10, Math.hypot(tx - x0, tz - z0)); fl.st = 1; fl.x = tx; fl.z = tz;
    for (const o of fl.birds) { if (o.dead) continue; o.st = 1; o.u = 0; o.del = rand(0, 0.45); o.sx = o.x; o.sz = o.z; o.ex = tx + rand(-1.5, 1.5); o.ez = tz + rand(-1.5, 1.5); if (L.circleSolid(o.ex, o.ez, 0.2)) { o.ex = tx; o.ez = tz; } o.T = d / rand(6.5, 8) + 1.3; o.H = H * rand(0.8, 1.15); o.loop = found ? 0 : rand(1.2, 2) * (Math.random() < 0.5 ? -1 : 1); }
    const P = { x: x0, y: 0.5, z: z0 }; Audio.flap(P); Audio.clatter(P); };
  // Silhouetten aus zwei Flügeln und einem Rumpf: hoch kreisende Vögel bei Tag und Dämmerung, Fledermäuse um die Lampen bei Nacht und im Kanal
  const flyG = new THREE.BufferGeometry(); flyG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.1, 0, 0, -0.1, 0.5, 0, -0.05, 0, 0, 0.1, 0.5, 0, -0.05, 0.3, 0, 0.09], 3)); flyG.computeVertexNormals();
  const flyB = new THREE.BoxGeometry(1, 1, 1), skyM = new THREE.MeshBasicMaterial({ color: 0x101012, side: THREE.DoubleSide, fog: false }), batM = new THREE.MeshBasicMaterial({ color: 0x050506, side: THREE.DoubleSide }); geos.push(flyG, flyB);
  const flyer = (m, sc) => { const g = new THREE.Group(), body = new THREE.Mesh(flyB, m); body.scale.set(0.07, 0.05, 0.4); g.add(body); const w = [1, -1].map(sx => { const p = new THREE.Group(), me = new THREE.Mesh(flyG, m); me.scale.x = sx; p.add(me); g.add(p); return p; }); g.scale.setScalar(sc); root.add(g); return { g, w }; };
  const gliders = [], bats = [];
  if (th === 'city' && (DAY || DUSK)) for (let i = 0; i < (low ? 2 : 5); i++) gliders.push({ ...flyer(skyM, rr(1.1, 1.6)), cx: L.w * S / 2 + rr(-18, 18), cz: L.h * S / 2 + rr(-18, 18), r: rr(14, 32), h: rr(26, 42), a: rr(0, 6.28), av: rr(0.12, 0.22) * (chance(0.5) ? 1 : -1), ph: rr(0, 6) });
  if (th === 'sewer' || (th === 'city' && !DAY)) for (let i = 0; i < (low ? 3 : 8); i++) { const o = { ...flyer(batM, rr(0.2, 0.28)), l: null, x: 0, y: 0, z: 0, w1: rr(1.6, 2.6), ph: rr(0, 6), p2: rr(0, 6) }; o.g.visible = false; bats.push(o); }
  let batInit = false;
  // Vierbeiner: Katzen in der Stadt, Fuchs und Rehe im Garten. Rumpf, Kopf und vier Beine als eigene Teile, damit sie laufen und sich umsehen können
  const BEAST = { cat: { l: 0.4, w: 0.08, leg: 0.17, hd: 0.058, R: 5.5, sp: 6.2, r: 0.22 }, fox: { l: 0.46, w: 0.1, leg: 0.24, hd: 0.07, R: 8.5, sp: 6.8, r: 0.28 }, deer: { l: 0.8, w: 0.17, leg: 0.56, hd: 0.09, R: 11, sp: 8.2, r: 0.42 } };
  const beasts = [], sitMats = [], furCats = {}; let furSit = null;
  // Fell der laufenden Katze: das Haarbild in feiner Teilung, bei getigerten Tieren mit dunklen, unregelmäßigen Querstreifen (kachelbar)
  const furCat = (tabby) => { const k = tabby ? 't' : 'u'; if (furCats[k]) return furCats[k]; const n = 512, cv = document.createElement('canvas'); cv.width = cv.height = n; const c = cv.getContext('2d'), im = MATS.fur.map.image;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) c.drawImage(im, i * n / 2, j * n / 2, n / 2, n / 2);
    if (tabby) { c.globalCompositeOperation = 'multiply'; c.filter = 'blur(5px)'; for (let b = 0; b < 2; b++) for (const ox of [-n, 0, n]) { c.beginPath(); const x0 = (b + 0.3) * n / 2 + ox, wv = (y) => Math.sin(y / n * 6.283 * (1 + b) + b * 2) * 22 + Math.sin(y / n * 6.283 * 3 + b) * 9, th = (y) => 26 + Math.sin(y / n * 6.283 * 2 + b * 3) * 11;
        for (let y = -8; y <= n + 8; y += 8) c.lineTo(x0 + wv(y) - th(y), y); for (let y = n + 8; y >= -8; y -= 8) c.lineTo(x0 + wv(y) + th(y), y); c.closePath(); c.fillStyle = 'rgba(40,34,28,0.82)'; c.fill(); } c.filter = 'none'; c.globalCompositeOperation = 'source-over'; }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.repeat.set(2.75, 2.75); furCats[k] = t; return t; };
  // Augen der Katze: Abstand als Anteil des Ohrenabstands, Höhe als Anteil der Strecke von der Nasenspitze zum Ohransatz, Größe als Anteil der Körperlänge
  const TPL_EYE = new THREE.SphereGeometry(1, 12, 8), eyeS = 0.46, eyeU = 0.4, eyeR = 0.0135; geos.push(TPL_EYE);
  const beast = (kind, x, z) => { const K = BEAST[kind], { l, w, leg, hd } = K, by = leg + w * 0.8, lr = w * 0.28;
    const col = kind === 'cat' ? pk([0x18181a, 0x6a6a6e, 0xb06a2a, 0x3a3028, 0xc8c4bc]) : kind === 'fox' ? 0xa8521c : pk([0x6a4a30, 0x7a5636]), dk = C2.setHex(col).multiplyScalar(0.55).getHex(), nl = kind === 'deer' ? 0.34 : 0;
    const cat = kind === 'cat', fur = FUR, pat = cat ? ri(4) : 0, wh = 0xd4d0c8, paw = pat >= 2 ? wh : col, eye = pk([0x8a9a3a, 0xa8882a, 0x6a8a58]); // Fell der Katze: 0 einfarbig, 1 getigert, 2 weiße Brust und Pfoten, 3 dazu weiße Schnauze und Schwanzspitze
    const hy = kind === 'deer' ? by + nl * 0.9 + hd * 0.2 : by + w * 0.45, hz = kind === 'deer' ? l / 2 + nl * 0.42 : l / 2 + hd * 0.55, tab = (t, up) => (pat === 1 && up > -0.35 && Math.sin(t * 46 + 1) > 0.35 ? 0.5 : 1); // Tigerstreifen quer über Rücken und Flanken
    const g = dyn(() => {
      // Rumpf in einem Stück: Hinterteil, Kruppe, Taille, Brustkorb, Schulter, Halsansatz; Bauch heller als der Rücken
      const T = [[by - w * 0.2, -l / 2 - w * 0.12, w * 0.15, w * 0.18], [by, -l / 2 + w * 0.3, w * 0.72, w * 0.84], [by + w * 0.06, -l * 0.28, w * 0.96, w * 1.08], [by, -l * 0.03, w * 0.86, w * 0.94], [by + w * 0.03, l * 0.22, w * 0.93, w * 1.1], [by + w * 0.14, l * 0.4, w * 0.74, w * 0.9]];
      if (cat) { T.length = 0; T.push([by - 0.01, -l / 2 - 0.005, 0.012, 0.014], [by + 0.002, -l / 2 + 0.03, 0.046, 0.055], [by + 0.006, -l * 0.27, 0.056, 0.066], [by + 0.006, -l * 0.02, 0.05, 0.056], [by - 0.002, l * 0.22, 0.054, 0.068], [by + 0.006, l * 0.38, 0.046, 0.06], [by + 0.022, l * 0.47, 0.036, 0.042], [hy - hd * 0.15, hz - hd * 0.3, hd * 0.55, hd * 0.58]); }
      else if (kind === 'deer') T.push([by + w * 0.3, l / 2 + w * 0.15, w * 0.35, w * 0.4]); else T.push([by + w * 0.3, l / 2 - w * 0.05, w * 0.52, w * 0.6], [hy - hd * 0.15, hz - hd * 0.3, hd * 0.6, hd * 0.62]);
      put(fur, tube(T, { sub: 6, kf: (t, up) => (1 - 0.16 * up) * tab(t, up) }), 1, 1, 1, 0, 0, 0, col);
      if (kind === 'deer') { put(fur, TPL.c10, w * 0.5, nl, w * 0.5, 0, by + nl * 0.42, l / 2 + nl * 0.16, col, 0.5); s2(fur, w * 0.75, w * 0.7, 0.08, 0, by + 0.03, -l / 2 + 0.02, 0xd8d0c0); }
      else if (kind === 'fox') { put(fur, tube([[by + 0.01, -l / 2 + 0.04, 0.02, 0.02], [by - 0.01, -l / 2 - 0.05, 0.045, 0.045], [by - 0.03, -l / 2 - 0.16, 0.055, 0.055], [by - 0.04, -l / 2 - 0.25, 0.04, 0.04], [by - 0.045, -l / 2 - 0.31, 0.008, 0.008]], { kf: (t) => (t > 0.8 ? 2.2 : 1) }), 1, 1, 1, 0, 0, 0, col); s2(fur, w * 0.7, w * 0.6, 0.08, 0, by - w * 0.4, l / 2 - 0.1, 0xe0dcd0); }
      else if (pat >= 2) s2(fur, w * 0.66, w * 0.74, 0.05, 0, by - w * 0.3, l * 0.4, wh); });
    // Schwanz der Katze als eigenes Teil (er pendelt): lang, entweder hoch getragen oder tief mit aufgebogener Spitze
    let tail = null; if (cat) { const up = chance(0.5), n = 7, len = 0.047, Q = []; let y = 0, z = 0, a = up ? 0.85 : -0.6; for (let k = 0; k <= n; k++) { const r = k === n ? 0.0045 : 0.0125 - k * 0.0007; Q.push([y, z, r, r]); y += Math.sin(a) * len; z -= Math.cos(a) * len; a += up ? (k < 3 ? 0.2 : -0.14) : 0.23; }
      tail = dyn(() => put(fur, tube(Q, { seg: 8, kf: (t) => (pat === 3 && t > 0.82 ? 3 : tab(t * 0.8, 1)) }), 1, 1, 1, 0, 0, 0, col)); g.add(tail); tail.position.set(0, by + 0.02, -l / 2 + 0.035); }
    const head = cat ? dyn(() => { const mz = pat === 3 ? wh : col, e = hd * 0.5; // Katzenkopf: rund, kurze Schnauze mit Backen, große aufrechte Ohren, Augen mit Schlitzpupille, Schnurrhaare
      s2(fur, hd * 0.95, hd * 0.85, hd * 0.95, 0, 0, 0, col); s2(fur, hd * 0.3, hd * 0.24, hd * 0.3, 0, -hd * 0.3, hd * 0.8, mz); s2('matte', hd * 0.075, hd * 0.05, hd * 0.05, 0, -hd * 0.2, hd * 1.07, 0x6a3a38);
      for (const sx of [-1, 1]) { s2(fur, hd * 0.4, hd * 0.34, hd * 0.38, sx * hd * 0.38, -hd * 0.34, hd * 0.5, mz); s2('paint', hd * 0.15, hd * 0.14, hd * 0.07, sx * hd * 0.38, hd * 0.1, hd * 0.82, eye); s2('paint', hd * 0.035, hd * 0.12, hd * 0.03, sx * hd * 0.385, hd * 0.1, hd * 0.868, 0x050505);
        put(fur, TPL.cone, e, e * 1.8, e * 0.5, sx * hd * 0.6, hd * 0.95, -hd * 0.1, col, 0, 0, sx * -0.3); put('matte', TPL.cone, e * 0.62, e * 1.3, e * 0.2, sx * hd * 0.6, hd * 0.92, -hd * 0.1 + e * 0.32, 0x7a5650, 0, 0, sx * -0.3);
        for (const k of [-1, 0, 1]) b('matte', hd * 0.8, 0.0016, 0.0016, sx * hd * 0.72, -hd * 0.3 + k * hd * 0.06, hd * 0.74, 0xe8e6e0, sx * 0.35, 0, sx * k * 0.2); } })
    : dyn(() => { s2(fur, hd, hd * 0.95, hd * 1.15, 0, 0, 0, col); s2(fur, hd * 0.5, hd * 0.45, hd * 0.95, 0, -hd * 0.25, hd * 1.25, kind === 'fox' ? 0xe0dcd0 : dk); s2('matte', hd * 0.16, hd * 0.14, hd * 0.14, 0, -hd * 0.2, hd * 2.1, 0x0a0a0a);
      const e = hd * (kind === 'deer' ? 0.42 : 0.36); for (const sx of [-1, 1]) { put(fur, TPL.cone, e, e * (kind === 'deer' ? 2.6 : 2), e * 0.5, sx * hd * 0.62, hd * (kind === 'deer' ? 1.0 : 1.05), -hd * 0.25, kind === 'fox' ? 0x2a1c14 : col, 0, 0, sx * (kind === 'deer' ? -0.7 : -0.2)); s2('paint', hd * 0.13, hd * 0.13, hd * 0.08, sx * hd * 0.5, hd * 0.2, hd * 0.85, 0x0a0a0a); } });
    g.add(head); head.position.set(0, hy, hz); head.userData.y0 = head.position.y;
    // Beine in einem Stück: kräftiger Oberschenkel, schlanker Lauf, Pfote; die Hinterläufe mit dem Knick im Sprunggelenk
    const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => { const lg = dyn(() => {
      const F = sz > 0 ? [[lr * 0.9, 0, lr * 0.95, lr * 1.2], [-leg * 0.25, lr * 0.15, lr * 0.95, lr * 1.2], [-leg * 0.55, 0, lr * 0.68, lr * 0.76], [-leg * 0.85, lr * 0.1, lr * 0.55, lr * 0.58], [-leg + lr * 0.55, lr * 0.3, lr * 0.62, lr * 0.78], [-leg + lr * 0.04, lr * 0.5, lr * 0.5, lr * 0.62]]
        : [[lr * 1.3, 0, lr * 1.15, lr * 1.8], [-leg * 0.22, lr * 0.5, lr * 1.15, lr * 1.8], [-leg * 0.5, lr * 0.45, lr * 0.78, lr * 1.0], [-leg * 0.68, -lr * 0.6, lr * 0.55, lr * 0.62], [-leg * 0.9, -lr * 0.25, lr * 0.5, lr * 0.55], [-leg + lr * 0.55, lr * 0.2, lr * 0.62, lr * 0.78], [-leg + lr * 0.04, lr * 0.45, lr * 0.5, lr * 0.62]];
      if (cat) { F.length = 0; if (sz > 0) F.push([0.06, 0, 0.008, 0.012], [0.03, 0, 0.016, 0.022], [-leg * 0.25, 0.002, 0.016, 0.02], [-leg * 0.55, 0, 0.0115, 0.013], [-leg * 0.85, 0.002, 0.0095, 0.0105], [-leg + 0.012, 0.006, 0.0115, 0.015], [-leg + 0.001, 0.01, 0.009, 0.012]);
        else F.push([0.06, 0, 0.01, 0.02], [0.02, 0.004, 0.02, 0.034], [-leg * 0.22, 0.012, 0.02, 0.032], [-leg * 0.5, 0.012, 0.013, 0.017], [-leg * 0.68, -0.012, 0.0095, 0.011], [-leg * 0.9, -0.005, 0.009, 0.01], [-leg + 0.012, 0.004, 0.0115, 0.015], [-leg + 0.001, 0.009, 0.009, 0.012]); }
      put(fur, tube(F, { seg: 10, sub: 3, kf: (t) => (cat ? (pat >= 2 && t > 0.86 ? 4 : 1) : t > 0.55 ? 0.55 : 1) }), 1, 1, 1, 0, 0, 0, col); }); g.add(lg); lg.position.set(sx * w * (cat ? 0.45 : 0.55), leg, sz * (l / 2 - lr * 1.6)); return lg; });
    g.traverse(m => { if (m.isMesh) m.receiveShadow = false; }); // das Schattenbild ist für so kleine Körper zu grob (dunkle Streifen am Fell)
    // Sitzende Katze: die gescannte Figur (Poly Haven) mit Fell in der Farbe des Tiers statt Stein; ihr Relief bleibt als Fellstruktur erhalten.
    // Im Sitzen ist nur sie zu sehen, im Laufen nur die berechnete Figur.
    let sitM = null; const parts = g.children.slice(); if (cat) { sitM = prop('p_catst', { h: rr(0.4, 0.45) }); if (sitM) { if (!furSit) { furSit = MATS.fur.map.clone(); furSit.repeat.set(14, 14); furSit.needsUpdate = true; }
        sitM.traverse((m) => { if (!m.isMesh) return; const fm = new THREE.MeshPhysicalMaterial({ map: furSit, color: new THREE.Color(col).multiplyScalar(pat === 1 ? 0.8 : 1), normalMap: m.material.normalMap, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.92, metalness: 0, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.3, 0.28, 0.25) }); m.material = fm; sitMats.push(fm); });
        sitM.rotation.y = faceYaw('p_catst', sitM, true); sitM.visible = false; g.add(sitM); } }
    // Laufende Katze: Modell mit Skelett (Gehen, Stehen) statt der berechneten Figur. Fell in der Farbe des Tiers, Brust und Pfoten bei gescheckten Tieren weiß.
    let mix = null, walk = null; const cm = cat ? catModel() : null;
    if (cm) { const R = cm.root, box = new THREE.Box3(), nose = new THREE.Vector3(), v = new THREE.Vector3(); let nn = 0, headB = null, pinkM = null;
      const ft = furCat(pat === 1), coat = new THREE.MeshPhysicalMaterial({ map: ft, bumpMap: ft, bumpScale: 1.2, color: new THREE.Color(col).multiplyScalar(pat === 1 ? 1.15 : 1.25), roughness: 0.92, metalness: 0, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.3, 0.28, 0.25) }), bib = pat >= 2 ? coat.clone() : coat; if (pat >= 2) bib.color.set(0xd8d4cc);
      const skin = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x8a5c58).lerp(new THREE.Color(col), 0.45), roughness: 0.8 }); sitMats.push(coat, skin); if (bib !== coat) sitMats.push(bib);
      // Maße am bewegten Netz nehmen (die Knochen der Vorlage tragen einen eigenen Maßstab, das ruhende Netz allein sagt nichts über die Größe)
      R.updateMatrixWorld(true); R.traverse((m) => { if (!m.isMesh) return; const nm = m.material.name; m.material = nm === 'Pink' ? skin : nm === 'White' ? bib : coat; m.castShadow = !!q.shadows; m.receiveShadow = false; m.frustumCulled = false; if (m.skeleton) m.skeleton.update();
        const pa = m.geometry.attributes.position, sw = m.geometry.attributes.skinWeight, si = m.geometry.attributes.skinIndex, w = {}; for (let i = 0; i < pa.count; i++) { m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld); box.expandByPoint(v); if (nm === 'Pink') { nose.add(v); nn++; for (let j = 0; j < 4; j++) w[si.getComponent(i, j)] = (w[si.getComponent(i, j)] || 0) + sw.getComponent(i, j); } }
        if (nm === 'Pink') { pinkM = m; headB = m.skeleton.bones[+Object.keys(w).sort((a, bb) => w[bb] - w[a])[0]]; } });
      const sz = box.getSize(new THREE.Vector3()), L0 = Math.max(sz.x, sz.z), k = 0.5 / L0, ctr = box.getCenter(new THREE.Vector3());
      // Ohren und Nase (rosa Teilnetz) liegen am Kopf: daraus ergibt sich die Blickrichtung des Modells
      nose.multiplyScalar(1 / (nn || 1)); let eyes = 0;
      // Augen: zwei glänzende Kugeln am Kopfknochen. Ihr Platz wird am Modell gesucht: Nasenspitze und Ohren (rosa Teilnetz) geben Höhe und Abstand,
      // ein Strahl von vorn trifft die Kopfoberfläche, dort sitzt das Auge halb versenkt.
      if (headB && pinkM) { const f = new THREE.Vector3(nose.x - ctr.x, 0, nose.z - ctr.z).normalize(), sd = new THREE.Vector3(f.z, 0, -f.x), tip = new THREE.Vector3(), earL = new THREE.Vector3(), earR = new THREE.Vector3(); let best = -1e9, nl = 0, nr = 0, earY = 1e9; const pa = pinkM.geometry.attributes.position, pts = [];
        for (let i = 0; i < pa.count; i++) { const pnt = pinkM.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(pinkM.matrixWorld); pts.push(pnt); const d = pnt.dot(f) - pnt.y * 0.8; if (d > best) { best = d; tip.copy(pnt); } }
        for (const pnt of pts) { if (pnt.distanceTo(tip) < 0.035 * L0) continue; earY = Math.min(earY, pnt.y); if (pnt.clone().sub(ctr).dot(sd) > 0) { earR.add(pnt); nr++; } else { earL.add(pnt); nl++; } }
        if (nl && nr) { earL.multiplyScalar(1 / nl); earR.multiplyScalar(1 / nr); const mid = earL.clone().add(earR).multiplyScalar(0.5), half = earL.distanceTo(earR) / 2, ray = new THREE.Raycaster(), skins = []; R.traverse(m => { if (m.isSkinnedMesh) skins.push(m); });
          const em = new THREE.MeshStandardMaterial({ color: pk([0x8f7c26, 0x6c8434, 0x97701c]), roughness: 0.12, metalness: 0 }), pm = new THREE.MeshStandardMaterial({ color: 0x040404, roughness: 0.15 }); sitMats.push(em, pm);
          for (const sx of [-1, 1]) { const from = mid.clone().addScaledVector(sd, sx * half * eyeS).addScaledVector(f, 0.3 * L0); from.y = tip.y + (earY - tip.y) * eyeU; ray.set(from, f.clone().negate()); ray.far = 0.5 * L0; const hit = ray.intersectObjects(skins, false)[0]; if (!hit) continue;
            const out = f.clone().addScaledVector(sd, sx * 0.3).normalize(), r = eyeR * L0, wp = hit.point.clone().addScaledVector(f, -r * 0.62), a0 = headB.worldToLocal(wp.clone()), a1 = headB.worldToLocal(wp.clone().add(out)), e = new THREE.Mesh(TPL_EYE, em), pu = new THREE.Mesh(TPL_EYE, pm);
            e.position.copy(a0); e.scale.setScalar(r * a1.clone().sub(a0).length()); e.lookAt(a1); pu.scale.set(0.5, 0.5, 0.3); pu.position.set(0, 0, 0.76); e.add(pu); headB.add(e); eyes++; } } }
      // erst jetzt wird das Modell verschoben und verkleinert: die Augen oben sind im unverschobenen Raum gemessen
      const yaw0 = -Math.atan2(nose.x - ctr.x, nose.z - ctr.z), W = new THREE.Group(); R.position.set(-ctr.x, -box.min.y, -ctr.z); W.add(R); W.scale.setScalar(k); W.rotation.y = yaw0; W.userData.fit = [+L0.toFixed(3), +sz.y.toFixed(3), eyes];
      for (const pq of parts) g.remove(pq); parts.length = 0; parts.push(W); g.add(W); if (sitM) { g.remove(sitM); g.add(sitM); }
      mix = new THREE.AnimationMixer(R); const ci = cm.clips.find(c => /idle/i.test(c.name)), cw = cm.clips.find(c => /walk/i.test(c.name)); if (ci) mix.clipAction(ci).play(); if (cw) { walk = mix.clipAction(cw); walk.play(); walk.setEffectiveWeight(0); } mix.update(Math.random() * 2); }
    const o = { kind, K, g, head, legs, tail, sitM, parts, mix, walk, ww: 0, idle: 9, x, z, yaw: rr(0, 6), st: 0, t: rr(1, 5), tx: 0, tz: 0, ph: 0, look: 0, lookT: 0, graze: 0, hp: 0, dead: false, fall: 0, side: 1 }; g.position.set(x, 0, z); g.rotation.y = o.yaw; beasts.push(o); return o; };
  if (!low || th === 'forest') { const list = th === 'city' ? ['cat', 'cat'] : th === 'forest' ? ['deer', 'deer', 'fox'] : []; let last = null;
    for (const kind of list) { let c0 = spot(); if (!c0) break; if (kind === 'deer' && last) { const x = last.x + rr(-2.5, 2.5), z = last.z + rr(-2.5, 2.5); if (!L.circleSolid(x, z, 0.6) && Math.hypot(x - last.x, z - last.z) > 1.2) c0 = [x, z]; } const o = beast(kind, c0[0], c0[1]); if (kind === 'deer') last = o; } }
  // Flucht: ein Ziel weg von der Gefahr, das auf gerader Linie frei erreichbar ist
  const bolt = (o, fromX, fromZ) => { const away = Math.atan2(o.x - fromX, o.z - fromZ);
    for (let i = 0; i < 18; i++) { const a = away + rand(-1.2, 1.2) * (i < 10 ? 1 : 2.4), d = i < 6 ? rand(7, 14) : rand(2.5, 8), tx = o.x + Math.sin(a) * d, tz = o.z + Math.cos(a) * d; if (!L.circleSolid(tx, tz, o.K.r + 0.1) && !pit(tx, tz) && L.los(o.x, o.z, tx, tz)) { if (o.st !== 1) { const P = { x: o.x, y: 0.4, z: o.z }; if (o.kind === 'cat') Audio.hiss(P); else Audio.hoofs(P); } o.tx = tx; o.tz = tz; o.st = 1; o.graze = 0; return; } }
    o.st = 0; o.t = 0.7; };
  const perches = critters.filter(cr => cr.perch.y > 2).map(cr => cr.perch);

  L.group.add(root); const UPV = { x: 0, y: 0.8, z: 0 };
  let cullT = 0, rainT = 0, amb = rand(4, 9), amb2 = rand(2, 5);
  return {
    beams, // Lichtbahnen an Fenstern (für Prüfbilder)
    counts: { gaps: gapN, fires: fires.length, parts: [...chunks.values()].reduce((a, g) => a + g.children.length, 0), chunks: chunks.size, rats: rats.length, crows: crows.length, pigeons: pigeons.length, beasts: beasts.length, bats: bats.length, gliders: gliders.length, drips: drips.length, vents: vents.length, sparks: sparkers.length, sway: sway.length, flies: fliesAt.length, puddles: puddles.length },
    // Lärm (Schüsse, Explosionen) schreckt Tiere auf
    animals: { flocks, pigeons, beasts, bats, gliders, rats },
    // Druckwelle: kleine Tiere im Kern sterben, alle anderen flüchten
    blast(x, z, r) { const P = new THREE.Vector3();
      const kill = (p, y, an) => { if (an.dead || Math.hypot(p.x - x, p.z - z) > r * 0.6) return; an.dead = true; an.g.visible = false; P.set(p.x, y, p.z); FX.blood(P, { x: 0, y: 1, z: 0 }, 8, 0.7); FX.gibs(P, 2, 3, { x: 0, y: 1, z: 0 }, 0.3); };
      for (const a of rats) kill(a, 0.07, a); for (const a of crows) if (a.st < 2) kill(a.g.position, a.g.position.y, a); for (const a of pigeons) kill(a.g.position, a.g.position.y + 0.08, a);
      for (const a of beasts) if (!a.dead && Math.hypot(a.x - x, a.z - z) < r * 0.6) { a.dead = true; a.side = Math.random() < 0.5 ? 1 : -1; FX.pool(a.x, a.z, a.K.l * 2); }
      this.noise(x, z, r * 2.5); },
    noise(x, z, r) { for (const fl of flocks) if (fl.st === 0 && Math.hypot(fl.x - x, fl.z - z) < r * 1.6) scatter(fl, x, z); for (const o of beasts) if (!o.dead && o.st !== 1 && Math.hypot(o.x - x, o.z - z) < r * 2) bolt(o, x, z);
      for (const o of rats) if (!o.dead && o.st === 0 && Math.hypot(o.x - x, o.z - z) < r * 0.8) flee(o, x, z); for (const o of crows) if (!o.dead && o.st === 0 && Math.hypot(o.g.position.x - x, o.g.position.z - z) < r * 2) takeoff(o, x, z); },
    // Schuss trifft ein Tier?
    // Beschuss: erst qualmt die Motorhaube, dann fängt der Wagen Feuer
    hitCar(car, dmg, raw) { // raw: Explosionsschaden, ohne die Deckelung für einzelne Geschosse
      if (car.burn) { if (raw && dmg > 150 && !car.blown && car.fuel > 0.7) car.fuel = rand(0.25, 0.7); return; } car.hp -= raw ? dmg : Math.min(dmg, 70); if (car.hp > 0) return; car.burn = true; car.fuel = raw ? rand(1.2, 2.6) : rand(7, 11); // Zeit, bis der Tank hochgeht // ein einzelner Treffer zählt höchstens 70: auch der Revolver braucht eine Trommel
      const p = new THREE.Vector3(0, 1.0, 0.9).applyMatrix4(car.M), sps = [];
      const it = []; for (let i = 0; i < 15; i++) { const big = i < 8, q = new THREE.Vector3(rand(-0.6, 0.6), big ? rand(0.4, 0.95) : rand(0.5, 1.25), big ? -1.5 + i * 0.47 + rand(-0.2, 0.2) : rand(-1.9, 2.2)).applyMatrix4(car.M), hh = big ? rand(2.5, 3.7) : rand(0.9, 1.6); it.push([q.x, q.y, q.z, hh * (big ? 0.625 : 0.5), hh, big ? 1 : 0]); } // acht große Flammen über die Länge des Wagens, kleine an den Rändern
      fireGlow(sps, new THREE.Vector3(0, 1.2, 0.3).applyMatrix4(car.M), 5.5, 3.6, DAY ? 0.09 : 0.22);
      // ausgebranntes Ebenbild schon jetzt bauen und verstecken: nach der Explosion ersetzt es den Wagen ohne Ruckler
      if (car.parts && car.T) { car.husk = dyn(() => { SLOT.copy(car.M); vehicle(car.T, 0x14100e, { burnt: true, ghost: true }); }); car.husk.visible = false; }
      fires.push({ p, sps, t: 0, s: 0, big: true, car, fl: FX.fire(root, it, { heat: 1.4, p, smoke: 1 }), age: 0, sm: 0.8, cool: 0 }); L.lamps.push({ x: p.x, y: 1.7, z: p.z, color: 0xff7a2a, base: 55, flicker: true, red: false, em: new THREE.MeshStandardMaterial(), v: 1, ph: rand(0, 10), dark: 0, cone: null, sk: 0 });
      FX.decal('scorch', car.x, 0.012, car.z, 0, 1, 0, 5); Audio.ignite(p); for (let i = 0; i < 16; i++) FX.ember(V.set(p.x + rand(-0.9, 0.9), p.y + rand(0, 0.7), p.z + rand(-0.9, 0.9))); G.en.noise(car.x, car.z, 10);
    },
    shoot(o, dir, maxT) {
      let hit = false;
      const test = (p, y, r, an) => { const ox = o.x - p.x, oy = o.y - y, oz = o.z - p.z, bq = ox * dir.x + oy * dir.y + oz * dir.z, cq = ox * ox + oy * oy + oz * oz - r * r, disc = bq * bq - cq; if (disc < 0) return false; const t = -bq - Math.sqrt(disc); if (t < 0 || t > maxT) return false; V.set(p.x, y, p.z); FX.blood(V, { x: 0, y: 1, z: 0 }, 10, 0.7); FX.gibs(V, 2, 2.2, dir, 0.3); FX.decal('blood1', p.x, 0.01, p.z, 0, 1, 0, 0.4); Audio.impact(V, 'flesh'); an.dead = true; an.g.visible = false; G.stats.critters = (G.stats.critters || 0) + 1; return hit = true; };
      for (const a of rats) if (!a.dead) test(a, 0.07, 0.15, a); for (const a of crows) if (!a.dead && a.st < 2) test(a.g.position, a.g.position.y + 0.1, 0.17, a); for (const a of pigeons) if (!a.dead) test(a.g.position, a.g.position.y + 0.08, 0.14, a);
      // Größere Tiere verschwinden nicht, sie brechen zusammen und bleiben liegen
      for (const a of beasts) { if (a.dead) continue; const K = a.K, y = K.leg + K.w * 0.8, r = Math.max(K.l * 0.45, 0.15), ox = o.x - a.x, oy = o.y - y, oz = o.z - a.z, bq = ox * dir.x + oy * dir.y + oz * dir.z, disc = bq * bq - (ox * ox + oy * oy + oz * oz - r * r); if (disc < 0) continue; const tt = -bq - Math.sqrt(disc); if (tt < 0 || tt > maxT) continue;
        V.set(a.x, y, a.z); FX.blood(V, { x: 0, y: 1, z: 0 }, 12, 0.8); FX.pool(a.x, a.z, K.l * 2); Audio.impact(V, 'flesh'); a.dead = true; a.side = Math.random() < 0.5 ? 1 : -1; G.stats.critters = (G.stats.critters || 0) + 1; hit = true; }
      return hit;
    },
    update(dt) {
      const t = G.time, pl = G.player.pos;
      cullT -= dt; if (cullT <= 0) { cullT = 0.3; for (const g of chunks.values()) g.visible = Math.hypot(g.userData.x - pl.x, g.userData.z - pl.z) < FAR; for (const g of scanG.values()) g.visible = Math.hypot(g.userData.x - pl.x, g.userData.z - pl.z) < 85 + 21; }
      for (let i = 0; i < 4; i++) M['bl' + i].color.setScalar(beacon(t, i) ? 1 : 0.025);
      M.addA.color.setScalar(Math.sin(t * 6.5) > -0.3 ? 1 : 0.15); M.addB.color.setScalar(((Math.floor(t * 3.7) * 7919) % 7) > 1 ? 1 : 0.3); M.addC.color.setScalar(0.85 + 0.15 * Math.sin(t * 0.7) * Math.sin(t * 1.9));
      M.grass.userData.t.value = t; if (flies) { flies.material.uniforms.uT.value = t; flies.material.uniforms.uS.value = (G.renderSize || [0, G.renderer.domElement.height])[1]; }
      for (const o of sway) { o.g.rotation.x = Math.sin(t * o.w + o.ph) * o.a; o.g.rotation.z = Math.cos(t * o.w * 0.83 + o.ph) * o.a * 0.7; }
      for (const o of floaters) { o.g.position.y = 0.075 + Math.sin(t * 1.3 + o.ph) * 0.018; o.g.rotation.z = Math.sin(t * 0.9 + o.ph) * 0.07; }
      for (const o of wisps) { o.sp.position.x = o.x + Math.sin(t * 0.11 + o.ph) * 2.2; o.sp.position.z = o.z + Math.cos(t * 0.09 + o.ph) * 2.2; o.sp.material.opacity = 0.035 + 0.02 * Math.sin(t * 0.3 + o.ph); }
      if (wicks.length && !wickFl) wickFl = FX.fire(root, wicks, { calm: 0.82 });
      for (const o of candles) { const k = 0.85 + 0.15 * Math.sin(t * 11 + o.ph) * Math.sin(t * 6.3 + o.ph * 2); o.sp.material.opacity = 0.3 * k; o.sp.scale.set(0.2 * k, 0.26 * k, 1); }
      // Tropfwasser
      for (const dp of drips) { dp.t -= dt; if (dp.t > 0) continue; dp.t = dp.T * rand(0.7, 1.4); if (Math.hypot(dp.p.x - pl.x, dp.p.z - pl.z) > 16) continue; const o = drops.find(o => !o.on); if (!o) continue; o.on = true; o.v = 0; o.fy = dp.fy; o.m.position.copy(dp.p); o.m.visible = true; }
      for (const o of drops) { if (!o.on) continue; o.v += 9.8 * dt; o.m.position.y -= o.v * dt; if (o.m.position.y <= o.fy) { o.on = false; o.m.visible = false; const p = o.m.position; p.y = o.fy; ring(p.x, o.fy + 0.012, p.z, rand(0.14, 0.26)); FX.splash(p); if (Math.hypot(p.x - pl.x, p.z - pl.z) < 9) Audio.drip(p); } }
      for (const o of rings) { if (o.t <= 0) continue; o.t -= dt * 1.7; const k = 1 - o.t; o.m.scale.setScalar(0.03 + k * o.r); o.m.material.opacity = Math.max(0, o.t) * 0.5; if (o.t <= 0) o.m.visible = false; }
      // Regen fällt in die Pfützen
      if (puddles.length) { rainT -= dt; if (rainT <= 0) { rainT = 0.07; const p = puddles[Math.floor(Math.random() * puddles.length)]; if (Math.hypot(p.x - pl.x, p.z - pl.z) < 15) { const a = rand(6.28), d2 = Math.sqrt(Math.random()) * p.r; ring(p.x + Math.cos(a) * d2, p.y || 0.02, p.z + Math.sin(a) * d2, rand(0.08, 0.16)); } } }
      // Dampfstöße aus Ventilen und Lüftungen
      for (const bm of beams) { bm.t -= dt; if (bm.t > 0) continue; bm.t = 0.14; if (Math.hypot(bm.a.x - pl.x, bm.a.z - pl.z) < 10) FX.mote(bm.a, bm.b, bm.s); }
      for (const v of vents) { v.t -= dt; if (v.on > 0) { v.on -= dt; if (v.near) FX.steam(v.p, v.d); if (v.on <= 0) v.t = rand(5, 14); } else if (v.t <= 0) { v.on = rand(0.9, 1.8); v.near = Math.hypot(v.p.x - pl.x, v.p.z - pl.z) < 15; if (v.near && Math.hypot(v.p.x - pl.x, v.p.z - pl.z) < 11) Audio.steam(v.p, v.on); } }
      // Brände: Flammen züngeln, Funken und Rauch steigen auf
      for (const fi of fires) { fi.age += dt; if (fi.car && fi.car.blown) fi.cool += dt; // nach der Explosion brennt der Wagen in einer halben Minute zu einem Schwelbrand herunter
        const up = Math.min(1, 0.12 + fi.age / 1.6) * (fi.car ? Math.max(0.42, 1 - fi.cool / 30) : 1); if (fi.fl && fi.fl.k !== up) fi.fl.k = up; // ein frischer Brand schlägt in anderthalb Sekunden hoch
        if (fi.fl && fi.fl.sm) fi.fl.setSmoke(fi.sm * Math.min(1, fi.age / 3) * (fi.car ? Math.max(0.6, 1 - fi.cool / 60) : 1), DAY ? 0.5 : 1);
        for (const o of fi.sps) { const k = 0.85 + 0.15 * Math.sin(t * 9 + o.ph) * Math.sin(t * 5.3 + o.ph * 2); o.sp.scale.set(o.w * k * up, o.h * k * up, 1); o.sp.material.opacity = o.op * (0.8 + 0.2 * Math.sin(t * 13 + o.ph)); }
        // Funken und Flammenfetzen; Rauch aus Teilchen nur, wenn es keine Rauchsäule gibt (Bildfolge fehlt)
        const dd = Math.hypot(fi.p.x - pl.x, fi.p.z - pl.z); if (dd > 110) continue; fi.t -= dt; if (fi.t <= 0) { fi.t = 0.09; V.set(fi.p.x + rand(-0.6, 0.6), fi.p.y + rand(0, 0.5), fi.p.z + rand(-0.9, 0.9)); if (dd < 45) { FX.ember(V); if (Math.random() < 0.35) FX.flame(V.set(fi.p.x, fi.p.y + 0.5, fi.p.z), fi.big ? 0.8 : 0.5); } if (!(fi.fl && fi.fl.sm && fi.fl.sm.visible)) { if (fi.big) { if (dd < 45 || Math.random() < 0.6) FX.smoke(V.set(fi.p.x, fi.p.y + 0.9, fi.p.z), 1.2); } else if (dd < 40 && Math.random() < 0.6) FX.smoke(V.set(fi.p.x, fi.p.y + 1.3, fi.p.z), 0.7); } } fi.s -= dt; if (fi.s <= 0 && dd < 16) { fi.s = rand(0.15, 0.6); Audio.crackle(fi.p); } }
      // Brennende Wagen: nach einigen Sekunden geht der Tank hoch
      for (const car of L.cars) if (car.burn && !car.blown && car.fuel !== undefined) { car.fuel -= dt; if (car.fuel <= 0) { car.blown = true; burnOut(car); L.blast(new THREE.Vector3(car.x, 0.8, car.z), { r: 8, dmg: 380, self: 85, k: 1.5, src: 'car', car }); G.stats.carBlasts = (G.stats.carBlasts || 0) + 1; } }
      for (const car of L.cars) { if (car.burn || car.hp > car.hp0 * 0.55) continue; car.st -= dt; if (car.st <= 0) { car.st = 0.13; V.set(rand(-0.35, 0.35), 0.95, 1.4).applyMatrix4(car.M); if (Math.hypot(V.x - pl.x, V.z - pl.z) < 40) FX.steam(V, UPV, 1.5 + 1.5 * (1 - car.hp / car.hp0)); } } // angeschossene Wagen qualmen aus der Haube
      // lose Kabel sprühen Funken
      for (const sp of sparkers) { sp.t -= dt; if (sp.t > 0) continue; sp.t = rand(2.5, 9); const dd = Math.hypot(sp.p.x - pl.x, sp.p.z - pl.z); if (dd > 17) continue; FX.sparks(sp.p, 8 + Math.floor(rand(8))); if (dd < 12) Audio.zap(sp.p); }
      // ab und zu klirrt eine Kette
      amb -= dt; if (amb <= 0) { amb = rand(5, 12); const ch = sway.filter(o => o.chain && Math.hypot(o.g.position.x - pl.x, o.g.position.z - pl.z) < 12); if (ch.length) Audio.clink(ch[Math.floor(Math.random() * ch.length)].g.position); }
      // Ratten: schnuppern, huschen ein Stück, fliehen vor dem Spieler
      for (const o of rats) {
        if (o.dead) continue; const dd = Math.hypot(o.x - pl.x, o.z - pl.z); if (dd > 30) continue;
        if (o.st === 0) { o.t -= dt; o.g.rotation.y = o.yaw + Math.sin(t * 7 + o.x) * 0.12; if (dd < 4.2) flee(o, pl.x, pl.z); else if (o.t <= 0) { o.t = rand(1.5, 5); const a = rand(6.28), tx = o.x + Math.sin(a) * rand(0.6, 2), tz = o.z + Math.cos(a) * rand(0.6, 2); if (!L.circleSolid(tx, tz, 0.2)) { o.tx = tx; o.tz = tz; o.st = 2; } } }
        else { const dx = o.tx - o.x, dz = o.tz - o.z, l = Math.hypot(dx, dz), sp = o.st === 1 ? 5.2 : 1.6; if (l < 0.15) { o.st = 0; o.t = rand(1, 4); continue; } o.yaw = Math.atan2(dx, dz); const nx = o.x + dx / l * sp * dt, nz = o.z + dz / l * sp * dt; if (L.circleSolid(nx, nz, 0.12)) { o.st = 0; o.t = rand(0.5, 2); continue; } o.x = nx; o.z = nz; o.g.position.set(o.x, Math.abs(Math.sin(t * 22 + o.z)) * 0.018, o.z); o.g.rotation.y = o.yaw; }
      }
      // Krähen: sitzen, rucken mit dem Kopf, fliegen auf, wenn man näher kommt
      for (const o of crows) {
        if (o.dead || o.st === 2) continue; const p = o.g.position;
        if (o.st === 0) { o.t -= dt; if (o.t <= 0) { o.t = rand(1, 4); o.g.rotation.y += rand(-0.8, 0.8); } if (Math.hypot(p.x - pl.x, p.z - pl.z) < 6.5) takeoff(o, pl.x, pl.z); }
        else { p.x += o.vx * dt; p.y += o.vy * dt; p.z += o.vz * dt; o.vy += 0.6 * dt; const fl = Math.sin(t * 17 + p.x) * 0.9; o.wings[0].rotation.z = fl; o.wings[1].rotation.z = -fl; o.g.rotation.x = -0.35; if (p.y > 13) { o.st = 2; o.g.visible = false; } }
      }
      // Tauben
      for (const fl of flocks) { if (fl.st === 0) { const dd = Math.hypot(fl.x - pl.x, fl.z - pl.z); if (dd < 5.5) scatter(fl, pl.x, pl.z); else if (dd < 22 && (fl.coo -= dt) <= 0) { fl.coo = rand(5, 12); Audio.coo({ x: fl.x, y: 0.2, z: fl.z }); } } else if (!fl.birds.some(o => !o.dead && o.st === 1)) fl.st = 0; }
      for (const o of pigeons) { if (o.dead) continue; const g = o.g;
        if (o.st === 0) { o.t -= dt; g.rotation.set(Math.pow(Math.max(0, Math.sin(t * 5 + o.ph)), 6) * 0.7, o.yaw, 0); if (o.t <= 0) { o.t = rand(1, 4.5); const tx = o.fl.x + rand(-1.6, 1.6), tz = o.fl.z + rand(-1.6, 1.6); if (!L.circleSolid(tx, tz, 0.15)) { o.tx = tx; o.tz = tz; o.st = 2; } } }
        else if (o.st === 2) { const dx = o.tx - o.x, dz = o.tz - o.z, l = Math.hypot(dx, dz); if (l < 0.08) { o.st = 0; continue; } o.yaw = Math.atan2(dx, dz); o.x += dx / l * 0.5 * dt; o.z += dz / l * 0.5 * dt; g.position.set(o.x, 0, o.z); g.rotation.set(Math.sin(t * 13 + o.ph) * 0.12, o.yaw, 0); }
        else { if (o.del > 0) { o.del -= dt; continue; } o.u += dt / o.T; const u = Math.min(o.u, 1), e = sm(u); let x = o.sx + (o.ex - o.sx) * e, z = o.sz + (o.ez - o.sz) * e; if (o.loop) { const a = u * 6.283; x += (1 - Math.cos(a)) * Math.abs(o.loop); z += Math.sin(a) * o.loop; }
          const arc = 4 * u * (1 - u), y = o.H * Math.pow(arc, 0.8) + Math.sin(t * 3 + o.ph) * 0.15 * arc, mx = x - o.x, mz = z - o.z; if (mx * mx + mz * mz > 1e-7) o.yaw = Math.atan2(mx, mz); o.x = x; o.z = z;
          const fb = u > 0.72 && u < 0.92 ? -0.35 : Math.sin(t * 26 + o.ph); o.wings[0].rotation.z = fb; o.wings[1].rotation.z = -fb; g.position.set(x, y, z); g.rotation.set(-0.45 + 0.7 * u, o.yaw, 0);
          if (o.u >= 1) { o.st = 0; o.t = rand(0.5, 3); o.x = o.ex; o.z = o.ez; g.position.set(o.x, 0, o.z); o.wings[0].rotation.z = 1.35; o.wings[1].rotation.z = -1.35; } } }
      // Kreisende Vögel hoch über dem Platz
      for (const o of gliders) { o.a += o.av * dt; const sg = Math.sign(o.av), ca = Math.cos(o.a), sa = Math.sin(o.a); o.g.position.set(o.cx + ca * o.r, o.h + Math.sin(t * 0.13 + o.ph) * 2.5, o.cz + sa * o.r); o.g.rotation.set(0, Math.atan2(-sa * sg, ca * sg), -sg * 0.3);
        const fb = Math.sin(t * 0.4 + o.ph) > 0.75 ? Math.sin(t * 8 + o.ph) * 0.45 : 0.1; o.w[0].rotation.z = fb; o.w[1].rotation.z = -fb; }
      // Fledermäuse: flattern in unruhigen Bahnen um eine Lampe
      if (bats.length) { if (!batInit) { batInit = true; const ls = L.lamps.filter(l => !l.red && !l.dark), pickd = []; for (let i = 0; i < 3 && ls.length; i++) pickd.push(ls.splice(Math.floor(Math.random() * ls.length), 1)[0]); bats.forEach((o, i) => { o.l = pickd.length ? pickd[i % pickd.length] : null; }); }
        const R0 = T.ceil ? 1.0 : 2.4;
        for (const o of bats) { const l = o.l; if (!l || Math.hypot(l.x - pl.x, l.z - pl.z) > 42) { o.g.visible = false; continue; }
          const x = l.x + Math.sin(t * o.w1 + o.ph) * R0 + Math.sin(t * o.w1 * 2.7 + o.p2) * R0 * 0.35, z = l.z + Math.cos(t * o.w1 * 0.87 + o.p2) * R0 + Math.cos(t * o.w1 * 2.3 + o.ph) * R0 * 0.35, y = T.ceil ? clamp(l.y - 0.5 + Math.sin(t * o.w1 * 1.7 + o.ph) * 0.3, 1.3, H - 0.3) : l.y + 0.5 + Math.sin(t * o.w1 * 1.7 + o.ph) * 0.9;
          if (L.solidWorld(x, z)) continue; const mx = x - o.x, mz = z - o.z; o.g.visible = true; o.g.position.set(x, y, z); if (mx * mx + mz * mz > 1e-7) o.g.rotation.set(0, Math.atan2(mx, mz), 0); o.x = x; o.y = y; o.z = z; const fb = Math.sin(t * 40 + o.ph) * 0.9; o.w[0].rotation.z = fb; o.w[1].rotation.z = -fb; } }
      // Katzen, Fuchs, Rehe: stehen, sehen sich um, äsen, schlendern, flüchten
      for (const o of beasts) { const g = o.g, K = o.K, hd = o.head, lg = o.legs;
        if (o.sitM) { o.idle = o.st === 0 && !o.dead ? o.idle + dt : 0; const sit = o.idle > 1.2; if (sit !== o.sitM.visible) { o.sitM.visible = sit; for (const q of o.parts) q.visible = !sit; } }
        if (o.mix && !o.dead && g.visible) { const mv = o.st !== 0, sp0 = mv ? (o.st === 1 ? K.sp : K.sp * 0.15) : 0; o.ww += ((mv ? 1 : 0) - o.ww) * Math.min(1, dt * 8); if (o.walk) { o.walk.setEffectiveWeight(o.ww); o.walk.timeScale = clamp(sp0 / 0.34, 0.8, 4.2); } o.mix.update(dt); } // Schrittfolge im Tempo der Fortbewegung; auf der Flucht so schnell, wie die Gehbewegung es hergibt
        if (o.dead) { if (o.fall < 1) { o.fall = Math.min(1, o.fall + dt * 2.6); const e = o.fall * o.fall; g.rotation.set(0, o.yaw, e * 1.5 * o.side); g.position.y = e * K.w * 0.95; for (let i = 0; i < 4; i++) lg[i].rotation.x = (i < 2 ? 0.35 : -0.3) * e; hd.rotation.set(0.3 * e, 0, 0); } continue; }
        const dd = Math.hypot(o.x - pl.x, o.z - pl.z); if (dd > 60) { g.visible = false; continue; } g.visible = true; let sp = 0, gx = 0;
        if (o.st === 0) { o.t -= dt; o.graze -= dt; if (dd < K.R) bolt(o, pl.x, pl.z); else if (o.t <= 0) { o.t = rand(2.5, 7); o.lookT = rand(-0.9, 0.9); if (Math.random() < 0.5) { const a = rand(6.28), d = rand(1.5, 4), tx = o.x + Math.sin(a) * d, tz = o.z + Math.cos(a) * d; if (!L.circleSolid(tx, tz, K.r + 0.1) && !pit(tx, tz) && L.los(o.x, o.z, tx, tz)) { o.tx = tx; o.tz = tz; o.st = 2; } } else if (o.kind === 'deer') o.graze = rand(2, 4.5); } }
        if (o.st !== 0) { const dx = o.tx - o.x, dz = o.tz - o.z, l = Math.hypot(dx, dz); sp = o.st === 1 ? K.sp : K.sp * 0.15;
          if (l < 0.25) { if (o.st === 1 && dd < K.R * 1.6) bolt(o, pl.x, pl.z); else { o.st = 0; o.t = rand(1.5, 4); } sp = 0; }
          else { const ty = Math.atan2(dx, dz); let da = ty - o.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); o.yaw += da * Math.min(1, dt * 12); const nx = o.x + dx / l * sp * dt, nz = o.z + dz / l * sp * dt; if (L.circleSolid(nx, nz, K.r) || pit(nx, nz)) { if (o.st === 1) bolt(o, pl.x, pl.z); else { o.st = 0; o.t = rand(1, 3); } sp = 0; } else { o.x = nx; o.z = nz; } } }
        const run = o.st === 1 && sp > 0, amp = sp > 0 ? (run ? 0.85 : 0.42) : 0, k = Math.min(1, dt * 14); if (sp > 0) o.ph += dt * sp / (K.leg * (run ? 4.6 : 2.3)) * 6.283;
        for (let i = 0; i < 4; i++) { const off = run ? (i < 2 ? 0 : Math.PI) + (i & 1) * 0.5 : (i === 0 || i === 3 ? 0 : Math.PI); lg[i].rotation.x += (Math.sin(o.ph + off) * amp - lg[i].rotation.x) * k; }
        if (run) gx = Math.sin(o.ph) * 0.09; g.position.set(o.x, run ? Math.abs(Math.sin(o.ph)) * K.leg * 0.22 : 0, o.z); g.rotation.set(gx, o.yaw, 0);
        // Katze: pendelt mit dem Schwanz
        if (o.tail) { o.tail.rotation.y = Math.sin(t * 1.3 + o.x) * 0.24 + Math.sin(t * 3.1 + o.z) * 0.07; o.tail.rotation.x = Math.sin(t * 0.9 + o.z) * 0.08; }
        const gz = o.graze > 0 && o.st === 0; hd.rotation.x += ((gz ? 0.9 : run ? -0.15 : 0) - hd.rotation.x) * Math.min(1, dt * 4); hd.rotation.y += ((o.st === 0 && !gz ? o.lookT : 0) - hd.rotation.y) * Math.min(1, dt * 3); hd.position.y = hd.userData.y0 - (o.kind === 'deer' ? hd.rotation.x * 0.42 : 0); }
      // Stimmen: Vogelgezwitscher aus den Bäumen bei Tag, Käuzchen im Garten, Fledermäuse
      amb2 -= dt; if (amb2 <= 0) { amb2 = rand(3, 8);
        if (th === 'city' && (DAY || DUSK) && perches.length) { const p = perches[Math.floor(Math.random() * perches.length)]; if (Math.hypot(p.x - pl.x, p.z - pl.z) < 38) Audio.chirp(p); else amb2 = 0.8; }
        else if (th === 'forest' && Math.random() < 0.3) { const a = rand(6.28); Audio.owl({ x: pl.x + Math.sin(a) * 18, y: 5, z: pl.z + Math.cos(a) * 18 }); }
        if (bats.length && Math.random() < 0.6) { const o = bats.find(o => o.g.visible && Math.hypot(o.x - pl.x, o.z - pl.z) < 12); if (o) Audio.batsq(o); } }
    },
    dispose() { skyM.dispose(); batM.dispose(); for (const fi of fires) if (fi.fl) fi.fl.dispose(); if (wickFl) wickFl.dispose(); for (const m of sitMats) m.dispose(); if (furSit) furSit.dispose(); for (const g of geos) g.dispose(); for (const o of rings) o.m.material.dispose(); for (const o of [...candles, ...wisps, ...fires.flatMap(fi => fi.sps)]) o.sp.material.dispose(); if (flies) flies.material.dispose(); },
  };
}
