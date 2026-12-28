// Anatomie der Gegner: organisch geformte Körper aus Querschnittsringen, modellierter Schädel mit Gesicht,
// Haare aus Strähnenflächen, gemalte Wunden, die sich an den Körper schmiegen, Stümpfe und Einschüsse.
// Alle Geometrien, Texturen und Materialien entstehen einmal und werden von allen Gegnern geteilt.
import * as THREE from 'three';
import { G, rand, pick, clamp, lerp, smooth } from './state.js';
import { mat } from './textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2, PW = 2.4, EZ = 0.0745; // EZ: Tiefe der Augäpfel im Kopf
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
// Grundform verschieben, drehen, skalieren und einfärben
function P(geo, s, p, r = [0, 0, 0], col = [1, 1, 1]) {
  const g = geo.clone(); _m.compose(_p.set(p[0], p[1], p[2]), _q.setFromEuler(_e.set(r[0], r[1], r[2])), _s.set(s[0], s[1], s[2])); g.applyMatrix4(_m);
  const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set(col, i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
const M = (list) => { const g = mergeGeometries(list); for (const x of list) x.dispose(); return g; };
const I3 = [1, 1, 1];
export { P, M as mergeParts };
const sp = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
const hash = (i) => { const x = Math.sin(i * 91.17 + 3.1) * 43758.5453; return x - Math.floor(x); };
const Gs = (x, y, x0, y0, sx, sy) => Math.exp(-(((x - x0) / sx) ** 2) - (((y - y0) / sy) ** 2));

// ---------- Flächen ----------
function grid(rows, cols, fn) {
  const nv = (rows + 1) * (cols + 1), pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3).fill(1), idx = [], p = new THREE.Vector3(), t = [0, 0];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const k = j * (cols + 1) + i, c = fn(i, j, p, t); pos[k * 3] = p.x; pos[k * 3 + 1] = p.y; pos[k * 3 + 2] = p.z; uv[k * 2] = t[0]; uv[k * 2 + 1] = t[1]; if (c) col.set(c, k * 3);
    if (i < cols && j < rows) idx.push(k, k + cols + 1, k + 1, k + 1, k + cols + 1, k + cols + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
// Flächen nach außen drehen (weg vom Bezugspunkt)
function orient(g, ref) {
  const p = g.attributes.position, n = g.attributes.normal; let s = 0;
  if (!ref) { g.computeBoundingBox(); ref = g.boundingBox.getCenter(new THREE.Vector3()); }
  for (let i = 0; i < p.count; i++) s += n.getX(i) * (p.getX(i) - ref.x) + n.getY(i) * (p.getY(i) - ref.y) + n.getZ(i) * (p.getZ(i) - ref.z);
  if (s < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } g.computeVertexNormals(); }
  return g;
}
// Naht schließen: Normalen der ersten und letzten Spalte mitteln
function weld(g, rows, cols) {
  const n = g.attributes.normal;
  for (let j = 0; j <= rows; j++) { const a = j * (cols + 1), b = a + cols, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); }
  return g;
}
// Querschnitt bei Höhe y; ring = [y, Halbbreite, Halbtiefe, Versatz x, Versatz z]
function ringAt(rings, y) {
  for (let j = 0; j < rings.length - 1; j++) {
    const a = rings[j], b = rings[j + 1];
    if (y >= Math.min(a[0], b[0]) && y <= Math.max(a[0], b[0])) { const t = (y - a[0]) / ((b[0] - a[0]) || 1); return [y, lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3] || 0, b[3] || 0, t), lerp(a[4] || 0, b[4] || 0, t)]; }
  }
  const e = Math.abs(y - rings[0][0]) < Math.abs(y - rings[rings.length - 1][0]) ? rings[0] : rings[rings.length - 1]; return [y, e[1], e[2], e[3] || 0, e[4] || 0];
}
function surf(r, a, pw, grow, out) { const e = 2 / pw; out.x = (r[3] || 0) + (r[1] + grow) * sp(Math.sin(a), e); out.y = r[0]; out.z = (r[4] || 0) + (r[2] + grow) * sp(Math.cos(a), e); return out; }
// Schlauchkörper aus Ringen (Winkel 0 = vorn)
function loft(rings, o = {}) {
  const { seg = 14, pw = 2, grow = 0, col = null, vr = 1.5, ur = 1, jag = 0, jagEnd = 0 } = o, a = rings[0], b = rings[rings.length - 1], t = 0.0005 - grow;
  const R = [[a[0], t, t, a[3], a[4]], ...rings, [b[0], t, t, b[3], b[4]]];
  const g = grid(R.length - 1, seg, (i, j, p, uv) => { const an = i / seg * TAU, r = R[j]; surf(r, an, pw, grow, p); if (jag && j === 1) p.y += (hash(i % seg) - 0.5) * jag; if (jagEnd && j === R.length - 2) p.y += (hash(i % seg + 7) - 0.5) * jagEnd; uv[0] = i / seg * ur; uv[1] = r[0] * vr; return col ? col(an, r[0]) : null; });
  return weld(orient(g), R.length - 1, seg);
}
// Flicken, der sich an einen Schlauchkörper schmiegt (für Wunden)
function patch(rings, pw, ac, span, y0, y1, grow = 0.008) {
  const g = grid(5, 6, (i, j, p, uv) => { const y = lerp(y1, y0, j / 5); surf(ringAt(rings, y), ac + (i / 6 - 0.5) * span, pw, grow, p); uv[0] = i / 6; uv[1] = 1 - j / 5; return null; });
  return orient(g, new THREE.Vector3(0, (y0 + y1) / 2, 0));
}

// ---------- Maße ----------
const TORSO = [[0.0, 0.122, 0.084], [0.06, 0.14, 0.097, 0, 0.004], [0.16, 0.13, 0.093, 0, 0.008], [0.27, 0.147, 0.104, 0, 0.012], [0.38, 0.166, 0.117, 0, 0.014], [0.47, 0.178, 0.11, 0, 0.004], [0.525, 0.176, 0.092, 0, -0.004], [0.558, 0.126, 0.07, 0, -0.008], [0.588, 0.055, 0.052, 0, -0.008]];
const SHIRT = [[-0.11, 0.172, 0.127, 0, 0.004], [-0.03, 0.166, 0.12, 0, 0.004], [0.07, 0.15, 0.106, 0, 0.006], ...TORSO.slice(2)];
const PELVIS = [[0.1, 0.125, 0.088], [0.03, 0.156, 0.107], [-0.05, 0.164, 0.112], [-0.11, 0.125, 0.1], [-0.15, 0.05, 0.065]];
const NECK = [[-0.04, 0.064, 0.06, 0, -0.006], [0.0, 0.055, 0.054, 0, -0.003], [0.06, 0.047, 0.05, 0, 0.003], [0.105, 0.04, 0.046, 0, 0.008]];
const ARMU = [[0.035, 0.022, 0.024], [0.015, 0.045, 0.049], [-0.05, 0.052, 0.056], [-0.15, 0.045, 0.049], [-0.25, 0.038, 0.041], [-0.31, 0.035, 0.037]];
const SLEEVE = [[0.04, 0.03, 0.03], [0.018, 0.05, 0.053], [-0.05, 0.056, 0.06], [-0.17, 0.056, 0.061]];
const ARMF = [[0.02, 0.033, 0.035], [-0.05, 0.04, 0.043], [-0.15, 0.033, 0.034], [-0.23, 0.027, 0.021], [-0.27, 0.027, 0.019]];
const THIGH = [[0.07, 0.055, 0.065], [0.0, 0.086, 0.092], [-0.12, 0.082, 0.088], [-0.3, 0.064, 0.07], [-0.42, 0.054, 0.058], [-0.47, 0.05, 0.054]];
const SHIN = [[0.03, 0.048, 0.05], [-0.02, 0.054, 0.057, 0, 0.006], [-0.13, 0.05, 0.056, 0, -0.012], [-0.28, 0.036, 0.04, 0, -0.006], [-0.38, 0.03, 0.034], [-0.425, 0.03, 0.036]];
const HX = 0.076, HY = 0.108, HZ = 0.094, HC = 0.152, HO = 0.01; // Schädel: Halbachsen, Mittelpunkt über dem Halsgelenk, Versatz nach vorn

// ---------- Kopf ----------
// Eine Kugel wird zum Schädel verformt: schmaler Kiefer, flaches Gesicht, Augenhöhlen, Nase, Wangenknochen, Mund, Kinn.
// flay: an der linken Wange fehlt die Haut, das Gebiss liegt frei.
function headGeo(flay) {
  const rows = 72, cols = 96, TZ = 0.09;
  // Nase als Keil: wächst von der Nasenwurzel zur Spitze, bricht darunter kurz ab
  const nose = (x, y) => { if (y > 0.016 || y < -0.044) return 0; const t = smooth(0.016, -0.031, y), h = lerp(0.002, 0.023, t * (0.45 + 0.55 * t)) * smooth(-0.044, -0.035, y), wd = lerp(0.006, 0.0125, t), q = 1 - (x / wd) ** 2; return q > 0 ? h * Math.pow(q, 0.8) : 0; };
  const g = grid(rows, cols, (i, j, p, uv) => {
    // Winkel um die Hochachse (0 = vorn, Naht am Hinterkopf); zum Gesicht hin liegen die Punkte dichter
    const a0 = (i / cols - 0.5) * TAU, a = a0 - 0.55 * Math.sin(a0), th = j / rows * Math.PI, dy = Math.cos(th), h = Math.sin(th), ux = Math.sin(a), uz = Math.cos(a), t = Math.max(0, -dy);
    // Schädel: oben ein Ellipsoid, unten vorn ein kantiger Kiefer, hinten zum Nacken eingezogen
    const wf = smooth(-0.3, 0.3, uz), rad = dy >= 0 ? h : lerp(h * (1 - 0.25 * t), Math.pow(Math.max(0, 1 - Math.pow(t, 3.4)), 0.294), wf);
    let x = ux * rad * HX * (1 - 0.26 * smooth(0.1, 0.9, t)), y = dy * HY * (dy < 0 ? 1.12 : 1), z = uz * rad * HZ;
    const w = smooth(0.1, 0.5, uz), ax = Math.abs(x);
    let d = 0.005 * Gs(ax, y, 0.03, 0.031, 0.026, 0.007) - 0.014 * Gs(ax, y, 0.031, 0.012, 0.019, 0.0105) - 0.004 * Gs(x, y, 0, 0.013, 0.008, 0.008) // Brauen, Augenhöhlen, Nasenwurzel
      + nose(x, y) + 0.005 * Gs(ax, y, 0.0115, -0.034, 0.005, 0.0055)                                                                               // Nase, Nasenflügel
      + 0.005 * Gs(ax, y, 0.048, -0.012, 0.015, 0.011) - 0.008 * Gs(ax, y, 0.043, -0.06, 0.016, 0.022)                                              // Wangenknochen, eingefallene Wangen
      + 0.004 * Gs(x, y, 0, -0.054, 0.024, 0.006) + 0.004 * Gs(x, y, 0, -0.083, 0.02, 0.005) - 0.015 * Gs(x, y, 0, -0.068, 0.02, 0.0075)            // Lippen, offener Mund
      + 0.007 * Gs(x, y, 0, -0.106, 0.018, 0.013);                                                                                                   // Kinn
    let r = 1, gr = 1, b = 1; const mix = (k, cr, cg, cb) => { r = lerp(r, cr, k); gr = lerp(gr, cg, k); b = lerp(b, cb, k); };
    mix(0.3 * smooth(0.55, 1, t), 0.6, 0.55, 0.55);                                            // Schatten unter dem Kiefer
    mix(0.35 * Gs(ax, y, 0.04, -0.062, 0.02, 0.026) * w, 0.58, 0.5, 0.52);                    // eingefallene Wangen
    mix(0.3 * Gs(ax, y, 0.022, -0.05, 0.005, 0.014) * w, 0.55, 0.45, 0.46);                   // Falte von der Nase zum Mund
    mix(0.4 * Gs(x, y, 0, -0.068, 0.03, 0.016) * w, 0.56, 0.42, 0.46);                        // fahle Lippen
    mix(Math.min(1, 1.25 * Gs(ax, y, 0.031, 0.011, 0.021, 0.0155)) * w, 0.3, 0.19, 0.25);    // Augenhöhlen
    mix(Math.min(1, 1.6 * Gs(ax, y, 0.0062, -0.0405, 0.0036, 0.003)) * w, 0.06, 0.03, 0.03);  // Nasenlöcher
    mix(Math.min(1, 1.1 * Gs(x, y, 0.004, -0.094, 0.034, 0.03) * (0.5 + 0.5 * Math.sin(x * 300 + y * 170))) * w, 0.36, 0.045, 0.04); // Blut um Mund und Kinn
    mix(Math.min(1, 1.6 * Gs(x, y, 0, -0.068, 0.019, 0.007)) * w, 0.06, 0.01, 0.01);          // Mundhöhle
    if (flay) { const k = Math.min(1, 1.5 * Gs(x, y, -0.04, -0.062, 0.017, 0.02)) * smooth(-0.3, 0.3, uz); mix(k, 0.4, 0.05, 0.045); d -= 0.007 * k; x += 0.003 * k; }
    p.set(x, y + HC, z + d * w + HO); uv[0] = (a / TAU + 0.5) * 2; uv[1] = (1 - j / rows) * 1.5; return [r, gr, b];
  });
  weld(orient(g, new THREE.Vector3(0, HC, 0)), rows, cols);
  const nm = g.attributes.normal; for (let i = 0; i <= cols; i++) { nm.setXYZ(i, 0, 1, 0); nm.setXYZ(rows * (cols + 1) + i, 0, -1, 0); } // Pole glätten
  const box = new THREE.BoxGeometry(1, 1, 1), sph = new THREE.SphereGeometry(1, 12, 9), tooth = [1.12, 1.16, 1.2], parts = [g];
  for (let i = 0; i < 7; i++) { const x = (i - 3) * 0.0058; if (i !== 5) parts.push(P(box, [0.0052, 0.0095 + hash(i) * 0.002, 0.004], [x, HC - 0.0605, TZ - (x / HX) ** 2 * 0.03], [0, x * 6, hash(i + 9) * 0.16 - 0.08], tooth)); }
  for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 0.0056; if (i !== 1) parts.push(P(box, [0.0048, 0.0085 + hash(i + 3) * 0.002, 0.004], [x, HC - 0.0755, TZ - 0.002 - (x / HX) ** 2 * 0.03], [0, x * 6, hash(i + 5) * 0.16 - 0.08], tooth)); }
  // Ohren: Muschel und dunkle Höhlung
  for (const s of [-1, 1]) parts.push(P(sph, [0.0048, 0.023, 0.0135], [s * 0.0765, HC - 0.004, 0.004], [0, s * 0.5, s * -0.1], [0.9, 0.76, 0.74]), P(sph, [0.003, 0.013, 0.0075], [s * 0.0798, HC - 0.006, 0.0075], [0, s * 0.5, 0], [0.42, 0.27, 0.27]));
  // Lider: lassen von den Augen nur einen Spalt frei
  for (const s of [-1, 1]) { const droop = flay && s < 0 ? -0.003 : s * 0.0012; parts.push(P(sph, [0.0148, 0.0136, 0.0138], [s * 0.031, HC + 0.0178 - droop, EZ - 0.0006], [0, 0, s * -0.1], [0.62, 0.48, 0.5]), P(sph, [0.0142, 0.013, 0.0132], [s * 0.031, HC + 0.0028, EZ - 0.0012], [0, 0, 0], [0.58, 0.42, 0.45])); }
  return M(parts);
}
function hairGeo(len, top = 0) {
  const cols = 32, rows = 10, ts = len > 0 ? 0.5 : 1;
  const g = grid(rows, cols, (i, j, p, uv) => {
    const phi = i / cols * TAU, t = j / rows, f = (1 - Math.cos(phi)) / 2, thMax = lerp(0.8, 2.0, smooth(0.02, 0.55, f)), th = lerp(top, thMax, Math.min(1, t / ts)), k = 1.05;
    let x = Math.sin(th) * Math.sin(phi) * HX * k, y = Math.cos(th) * HY * k, z = Math.sin(th) * Math.cos(phi) * HZ * k - 0.003;
    if (t > ts) { const d = (t - ts) / (1 - ts), hang = len * lerp(0.13, lerp(0.55, 1, smooth(0.5, 0.9, f)), smooth(0.1, 0.42, f)) * (0.7 + 0.3 * hash(i % cols)), fl = 1 + 0.34 * d * smooth(0.25, 0.8, f); y -= hang * d; x *= fl; z *= fl; }
    p.set(x, y + HC + 0.004, z + HO); uv[0] = i / cols * 2; uv[1] = 1 - t * (len > 0 ? 1 : 0.6); return null;
  });
  return weld(orient(g, new THREE.Vector3(0, HC, 0)), rows, cols);
}

// ---------- Gemalte Texturen ----------
const canvas = (s) => { const c = document.createElement('canvas'); c.width = c.height = s; return c; };
const ctex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
function hairTex() {
  const c = canvas(256), x = c.getContext('2d');
  x.fillStyle = 'rgb(120,120,120)'; x.fillRect(0, 0, 256, 112);
  for (let i = 0; i < 560; i++) {
    const L = i < 220 ? rand(100, 170) : rand(150, 262) * (Math.random() < 0.75 ? 1 : 0.72), v = Math.floor(rand(70, 255)); let px = rand(-4, 260);
    x.strokeStyle = `rgb(${v},${v},${v})`; x.lineWidth = rand(1.2, 3.8); x.lineCap = 'round'; x.beginPath(); x.moveTo(px, -2);
    for (let y = 14; y <= L; y += 14) { px += rand(-2.2, 2.2); x.lineTo(px, y); } x.stroke();
  }
  const t = ctex(c); t.wrapS = THREE.RepeatWrapping; return t;
}
function woundTex(kind) {
  const S = kind === 'hole' ? 128 : 256, c = canvas(S), x = c.getContext('2d'), k = S / 256;
  const blob = (cx, cy, rx, ry, jag = 0.25, n = 24) => { const j = []; for (let i = 0; i < n; i++) j.push(1 + rand(-jag, jag)); x.beginPath(); for (let i = 0; i <= n; i++) { const a = i / n * TAU, r = j[i % n]; x[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r); } x.closePath(); };
  const halo = (cx, cy, r, col) => { const g = x.createRadialGradient(cx, cy, r * 0.25, cx, cy, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(60,15,35,0)'); x.fillStyle = g; x.fillRect(0, 0, S, S); };
  const drips = (x0, x1, y, n, col = '#430505') => { x.lineCap = 'round'; for (let i = 0; i < n; i++) { const sx = rand(x0, x1), L = rand(22, 92) * k, w = rand(2.5, 6.5) * k; x.strokeStyle = col; x.fillStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(sx, y); x.lineTo(sx + rand(-3, 3), Math.min(S - 8, y + L)); x.stroke(); x.beginPath(); x.arc(sx, Math.min(S - 8, y + L), w * 0.75, 0, TAU); x.fill(); } };
  if (kind === 'gash') {
    halo(128, 112, 118, 'rgba(78,22,48,0.6)'); drips(64, 192, 116, 6);
    x.save(); x.translate(128, 110); x.rotate(rand(-0.6, 0.6));
    blob(0, 0, 94, 24, 0.3); x.fillStyle = '#3c0606'; x.fill(); x.strokeStyle = '#7c1212'; x.lineWidth = 4; x.stroke();
    blob(0, 0, 80, 12, 0.4); x.fillStyle = '#110102'; x.fill();
    x.strokeStyle = 'rgba(255,190,180,0.3)'; x.lineWidth = 1.6; for (let i = 0; i < 7; i++) { const sx = rand(-75, 60); x.beginPath(); x.moveTo(sx, -15 + rand(-4, 4)); x.lineTo(sx + rand(8, 22), -15 + rand(-4, 4)); x.stroke(); }
    x.restore();
  } else if (kind === 'torn' || kind === 'ribs') {
    halo(128, 115, 124, 'rgba(78,22,48,0.65)'); drips(70, 190, 168, 6);
    blob(128, 115, 88, 76, 0.2, 28); x.fillStyle = '#4c0909'; x.fill(); x.strokeStyle = 'rgba(190,150,130,0.55)'; x.lineWidth = 2.5; x.stroke();
    x.save(); blob(128, 115, 75, 63, 0.18, 28); x.clip(); x.fillStyle = kind === 'ribs' ? '#150202' : '#5c0d0c'; x.fillRect(0, 0, 256, 256);
    if (kind === 'ribs') {
      for (let i = 0; i < 4; i++) {
        const y = 62 + i * 31, bow = (o, col, w) => { x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'butt'; x.beginPath(); x.moveTo(30, y + o + 5); x.quadraticCurveTo(128, y + o - 12, 226, y + o + 3); x.stroke(); };
        bow(7, '#040000', 15); bow(0, '#c9bf9e', 12); bow(-3, 'rgba(255,250,232,0.55)', 3);
        for (let s = 0; s < 5; s++) { x.fillStyle = 'rgba(105,12,10,0.55)'; x.beginPath(); x.ellipse(rand(50, 206), y + rand(-4, 4), rand(4, 14), rand(2, 5), 0, 0, TAU); x.fill(); }
      }
    } else {
      const a = rand(-0.5, 0.5); x.lineCap = 'butt';
      for (let i = 0; i < 46; i++) { const o = (i / 46 - 0.5) * 190; x.strokeStyle = pick(['#7e1613', '#5d0c0c', '#93261c', '#3a0505', '#6c1210']); x.lineWidth = rand(2.5, 6); x.beginPath(); x.moveTo(128 + o * Math.cos(a) - 110 * Math.sin(a), 115 + o * Math.sin(a) + 110 * Math.cos(a)); x.quadraticCurveTo(128 + o * Math.cos(a) + rand(-10, 10), 115 + o * Math.sin(a) + rand(-10, 10), 128 + o * Math.cos(a) + 110 * Math.sin(a), 115 + o * Math.sin(a) - 110 * Math.cos(a)); x.stroke(); }
      for (let i = 0; i < 3; i++) { blob(128 + rand(-40, 40), 115 + rand(-34, 34), rand(9, 20), rand(7, 15), 0.3, 12); x.fillStyle = '#100101'; x.fill(); }
      for (let i = 0; i < 6; i++) { blob(128 + rand(-52, 52), 115 + rand(-44, 44), rand(3, 7), rand(3, 6), 0.3, 9); x.fillStyle = 'rgba(205,172,118,0.6)'; x.fill(); }
    }
    x.restore(); blob(128, 115, 77, 65, 0.2, 28); x.strokeStyle = '#2c0404'; x.lineWidth = 9; x.stroke();
    x.fillStyle = 'rgba(255,200,190,0.28)'; for (let i = 0; i < 9; i++) { x.beginPath(); x.ellipse(128 + rand(-60, 60), 115 + rand(-50, 50), rand(1.5, 5), rand(1, 2.5), rand(3), 0, TAU); x.fill(); }
  } else if (kind === 'hole') {
    halo(64, 56, 54, 'rgba(70,18,40,0.6)'); drips(58, 70, 62, 2);
    blob(64, 56, 17, 17, 0.28, 14); x.fillStyle = '#3d0606'; x.fill(); x.strokeStyle = '#7a1010'; x.lineWidth = 1.5; x.stroke();
    blob(64, 56, 9, 9, 0.22, 12); x.fillStyle = '#050000'; x.fill();
    x.fillStyle = '#4a0606'; for (let i = 0; i < 16; i++) { const a = rand(TAU), r = rand(20, 46); x.beginPath(); x.arc(64 + Math.cos(a) * r, 56 + Math.sin(a) * r, rand(0.8, 3), 0, TAU); x.fill(); }
  } else { // 'soak': blutdurchtränkter Stoff
    const g = x.createRadialGradient(128, 90, 10, 128, 90, 105); g.addColorStop(0, 'rgba(52,4,4,0.92)'); g.addColorStop(0.75, 'rgba(62,7,6,0.8)'); g.addColorStop(1, 'rgba(34,3,3,0.88)');
    drips(60, 196, 120, 11, 'rgba(58,6,5,0.82)'); blob(128, 90, 96, 66, 0.26, 30); x.fillStyle = g; x.fill();
    blob(128 + rand(-20, 20), 86, 30, 20, 0.4, 14); x.fillStyle = 'rgba(16,1,1,0.75)'; x.fill();
  }
  return ctex(c);
}

// ---------- Materialien ----------
const S = (o) => new THREE.MeshStandardMaterial(o);
export const eyeMat = S({ color: 0xffffff, emissive: 0xd8d2bc, emissiveIntensity: 0.04, roughness: 0.42, vertexColors: true });
export const pustMat = S({ color: 0x401000, emissive: 0xff6a10, emissiveIntensity: 3, roughness: 0.3 });
export const acidMat = S({ color: 0x224400, emissive: 0x88ff22, emissiveIntensity: 3.5 });
const bellyMat = S({ color: 0x5c6a34, emissive: 0x2c4a0c, emissiveIntensity: 0.55, roughness: 0.22 });
const goreMat = S({ color: 0x6a0909, roughness: 0.12, vertexColors: true }), gutsMat = S({ color: 0x8a343a, roughness: 0.14 }), boneMat = S({ color: 0xd2c8aa, roughness: 0.45 });
const VC = { vertexColors: true };
const steelMat = S({ color: 0x9a9ca0, metalness: 0.7, roughness: 0.36, vertexColors: true, side: THREE.DoubleSide }), gripMat = S({ color: 0x1d1a17, roughness: 0.7 });
// Flächen aus Eckpunkten, kantig schattiert; col färbt je Eckpunkt (Blut an der Schneide)
function facets(tris) {
  const pos = [], col = []; for (const v of tris) { pos.push(v[0], v[1], v[2]); col.push(...(v[3] || [1, 1, 1])); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}

// Haut wirkt weniger wie Kunststoff: an den Rändern schimmert das Licht rötlich durch (wie durch Ohren oder Finger)
function soften(m) {
  if (m.userData.soft) return; m.userData.soft = true; m.normalScale = new THREE.Vector2(1.1, 1.1);
  m.onBeforeCompile = rimPatch;
  m.customProgramCacheKey = () => 'skin-soft';
}
function rimPatch(sh) { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'float rimS = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.5);\n outgoingLight += (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * vec3(0.95, 0.3, 0.2) * rimS * 0.9;\n#include <opaque_fragment>'); }

// Durchschuss: Der Rumpf hat eine eigene Oberfläche, aus der bis zu vier Schusskanäle ausgeschnitten werden.
// Man sieht durch den Körper hindurch; der Rand ist zerfetzt und blutig, die Innenseite zeigt rohes Fleisch, der Ausschuss ist größer als der Einschuss.
// Die übrigen Plätze sind Wunden kleinerer Kaliber: vorn ein Krater im Fleisch, hinten eine Austrittswunde, aus beiden läuft Blut.
export const HOLES = 8;
const HOLE_FN = `
float hHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float hNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hHash(i), hHash(i + vec3(1, 0, 0)), f.x), mix(hHash(i + vec3(0, 1, 0)), hHash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hHash(i + vec3(0, 0, 1)), hHash(i + vec3(1, 0, 1)), f.x), mix(hHash(i + vec3(0, 1, 1)), hHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`;
const HOLE_CUT = `float holeRim = 0.0, holeCore = 0.0, holeMeat = 0.0;
for (int i = 0; i < 2; i++) { // Schnitt: alles jenseits der Ebene ist weggerissen (Schädeldecke, Oberkörper), der Rand ist ausgefranst
  vec4 hc = uCut[i];
  if (dot(hc.xyz, hc.xyz) > 0.0) {
    float cd = dot(vHoleP, hc.xyz) - hc.w + 0.013 * sin(vHoleP.x * 55.0 + vHoleP.z * 31.0) + 0.009 * sin(vHoleP.z * 90.0 - vHoleP.x * 47.0 + vHoleP.y * 23.0);
    if (cd > 0.0) discard; holeRim = max(holeRim, smoothstep(-0.07, 0.0, cd));
  }
}
for (int i = 0; i < ${HOLES}; i++) {
  float hr = uHoleA[i].w;
  if (hr > 0.0) {
    vec3 hq = vHoleP - uHoleA[i].xyz, hx = uHoleD[i].xyz; float hl = dot(hq, hx); vec3 hp = hq - hx * hl;
    if (abs(hl) < 0.34) {
      vec3 hu = normalize(cross(hx, uUp) + vec3(1e-4, 0.0, 0.0)), hv = cross(hx, hu);
      float hd = length(hp), ha = atan(dot(hp, hv), dot(hp, hu)), hs = float(i) * 2.1;
      float rr = hr * (0.84 + 0.13 * sin(ha * 5.0 + hs) + 0.09 * sin(ha * 9.0 + 1.3 + hs) + 0.05 * sin(ha * 17.0 + hs * 3.0));
      float hdn = -dot(hq, uUp), hsd = dot(hp, hu) + 0.25 * rr * sin(hdn * 38.0 + hs); // Blut läuft aus der Wunde nach unten
      float drip = (1.0 - smoothstep(rr * 0.16, rr * 0.5, abs(hsd))) * smoothstep(0.0, rr * 0.6, hdn) * (1.0 - smoothstep(rr * 2.5, rr * (5.5 + 2.5 * sin(hs * 1.7)), hdn));
      holeRim = max(holeRim, drip * 0.8);
      if (uHoleD[i].w > 0.5) { // Durchschuss: ausschneiden, der Ausschuss ist größer
        rr *= 1.0 + 0.45 * smoothstep(-0.02, 0.1, hl);
        if (hd < rr) discard;
        holeRim = max(holeRim, 1.0 - smoothstep(rr, rr * 2.2, hd));
        holeMeat = max(holeMeat, 1.0 - smoothstep(rr * 1.12, rr * 1.5, hd));
      } else { // Wunde: der Einschuss ist ein aufgerissener Krater (ausgeschnitten, darin rohes Fleisch), auf der Rückseite sitzt die größere, zerfetzte Austrittswunde
        float wr = rr * (hl < 0.02 ? 1.0 : 1.55);
        if (hl < 0.02 && hd < wr * 0.56) discard;
        // Risse laufen sternförmig vom Krater in Haut und Stoff, um den Krater liegt ein Ring aus rohem, nassem Fleisch
        float tear = (1.0 - smoothstep(0.0, 0.22, abs(sin(ha * 2.5 + hs)))) * (1.0 - smoothstep(wr * 0.9, wr * 2.3, hd));
        holeRim = max(holeRim, max(1.0 - smoothstep(wr * 0.7, wr * 1.6, hd), tear));
        holeMeat = max(holeMeat, 1.0 - smoothstep(wr * 0.8, wr * 1.02, hd));
        if (hl >= 0.02) holeCore = max(holeCore, 1.0 - smoothstep(wr * 0.12, wr * 0.5, hd));
      }
    }
  }
}`;
// Leere Liste der Löcher und Wunden eines Körpers: A = Mitte und Radius, D = Richtung und Art (1 Loch, 0 Wunde)
export function holeState() { const H = { A: [], D: [], n: 0, w: 0, C: [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)], G: { value: 0 }, up: new THREE.Vector3(0, 1, 0) }; for (let i = 0; i < HOLES; i++) { H.A.push(new THREE.Vector4(0, 0, 0, 0)); H.D.push(new THREE.Vector4(0, 0, 1, 0)); } return H; }
export function holeMat(base, H) {
  const m = base.clone(), soft = !!base.userData.soft;
  m.side = THREE.DoubleSide; m.userData = { soft };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uHoleA = { value: H.A }; sh.uniforms.uHoleD = { value: H.D }; sh.uniforms.uCut = { value: H.C }; sh.uniforms.uGore = H.G; sh.uniforms.uUp = { value: H.up };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHoleP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHoleP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec4 uHoleA[${HOLES}]; uniform vec4 uHoleD[${HOLES}]; uniform vec4 uCut[2]; uniform float uGore; uniform vec3 uUp; varying vec3 vHoleP;` + HOLE_FN)
      .replace('#include <clipping_planes_fragment>', HOLE_CUT + '\n#include <clipping_planes_fragment>')
      .replace('#include <color_fragment>', '#include <color_fragment>\n if (uGore > 0.0) { vec3 gp = vHoleP * (vec3(9.0) - uUp * 5.5); float gn = hNoise(gp) * 0.5 + hNoise(gp * 2.7 + 3.1) * 0.3 + hNoise(gp * 7.3 + 9.2) * 0.2, gt = 0.92 - uGore * 0.42, gb = smoothstep(gt, gt + 0.16, gn); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.34, 0.03, 0.03) + vec3(0.03, 0.0, 0.0), gb * 0.92); holeRim = max(holeRim, gb * 0.35); }\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.004, 0.004), holeRim * sqrt(holeRim) * 0.96); if (holeMeat > 0.0) { float fl = hNoise(vHoleP * 70.0), fk = smoothstep(0.74, 0.9, fl) * 0.7; diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.3, 0.008, 0.008) * (0.55 + 0.9 * fl), vec3(0.5, 0.2, 0.15), fk), holeMeat); } diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.0, 0.0), holeCore * 0.92); if (!gl_FrontFacing) diffuseColor.rgb = vec3(0.14, 0.01, 0.01);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.16, max(max(holeRim, holeMeat), gl_FrontFacing ? 0.0 : 0.7));');
    if (soft) rimPatch(sh);
  };
  m.customProgramCacheKey = () => (soft ? 'hole-soft' : 'hole');
  return m;
}
let LIB = null;
export function lib() {
  if (LIB) return LIB;
  const sph = new THREE.SphereGeometry(1, 14, 10), cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 8), box = new THREE.BoxGeometry(1, 1, 1), cone = (r, l) => new THREE.ConeGeometry(r, l, 5);
  const dark = [0.05, 0.035, 0.035], nail = [0.34, 0.27, 0.27], gore = [0.55, 0.1, 0.08];
  const L = { acid: new THREE.SphereGeometry(0.12, 8, 8), quad: new THREE.PlaneGeometry(1, 1) };
  L.head = headGeo(false); L.headFlay = headGeo(true);
  L.eyes = M([-1, 1].flatMap(s => [P(sph, [0.0125, 0.0125, 0.0125], [s * 0.031, HC + 0.012, EZ], [0, 0, 0], [0.42, 0.31, 0.25]), P(sph, [0.0062, 0.0062, 0.003], [s * 0.0305, HC + 0.011, EZ + 0.0105], [0, 0, 0], [0.2, 0.2, 0.18]), P(sph, [0.0028, 0.0028, 0.0016], [s * 0.0305, HC + 0.011, EZ + 0.0128], [0, 0, 0], [0.06, 0.06, 0.06])]));
  L.neck = loft(NECK, { seg: 12 });
  L.hair = { long: hairGeo(0.27), mid: hairGeo(0.12), short: hairGeo(0), ring: hairGeo(0.05, 0.85) };
  // Rumpf: nackt mit Rippenschatten, oder als Hemd mit Saum
  const ribs = (a, y) => { const k = smooth(0.3, 0.85, Math.abs(Math.sin(a))) * smooth(0.2, 0.27, y) * smooth(0.44, 0.37, y) * (0.5 + 0.5 * Math.sin(y * 150)), c = 1 - 0.32 * k - 0.16 * Gs(Math.sin(a), y, 0, 0.3, 0.12, 0.12) * (Math.cos(a) > 0 ? 1 : 0); return [c, c * 0.97, c]; };
  // Verläufe über Scheitelfarben: Schmutz an Saum, Knien, Knöcheln; Blut an den Unterarmen; Schatten in Achseln und Schritt
  const tint = (k, c) => [lerp(1, c[0], k), lerp(1, c[1], k), lerp(1, c[2], k)];
  const shirtCol = (a, y) => { const k = Math.max(smooth(0.08, -0.11, y) * 0.55, smooth(0.5, 0.59, y) * 0.4, smooth(0.8, 1, Math.abs(Math.sin(a))) * smooth(0.3, 0.42, y) * smooth(0.52, 0.44, y) * 0.5, Gs(Math.sin(a), y, 0, 0.5, 0.3, 0.07) * (Math.cos(a) > 0 ? 0.45 : 0)); return tint(k, [0.42, 0.36, 0.33]); };
  L.torso = loft(TORSO, { seg: 22, pw: PW, col: ribs }); L.shirt = loft(SHIRT, { seg: 22, pw: PW, grow: 0.004, jag: 0.07, col: shirtCol });
  L.pelvis = loft(PELVIS, { seg: 18, pw: PW });
  L.armU = loft(ARMU, { seg: 10, ur: 0.4, col: (a, y) => tint(smooth(-0.2, -0.31, y) * 0.25, [0.6, 0.45, 0.42]) }); L.sleeve = loft(SLEEVE, { seg: 10, ur: 0.4, jagEnd: 0.05, col: (a, y) => tint(smooth(-0.08, -0.17, y) * 0.5, [0.42, 0.36, 0.33]) });
  L.armF = loft(ARMF, { seg: 10, ur: 0.4, col: (a, y) => tint(smooth(-0.07, -0.27, y) * 0.75, [0.56, 0.3, 0.27]) });
  L.thigh = loft(THIGH, { seg: 12, ur: 0.6, col: (a, y) => tint(Math.max(smooth(-0.3, -0.47, y) * 0.5, smooth(-0.02, 0.07, y) * 0.5), [0.45, 0.4, 0.36]) });
  L.shin = loft(SHIN, { seg: 12, ur: 0.5, col: (a, y) => tint(Math.max(smooth(-0.18, -0.42, y) * 0.7, smooth(-0.03, 0.03, y) * 0.3), [0.46, 0.36, 0.3]) });
  // Hände: Handfläche, vier gekrümmte Finger aus zwei Gliedern, Daumen; Fingerkuppen blutig
  const hand = (side) => {
    const dirty = [0.74, 0.5, 0.46], parts = [P(sph, [0.037, 0.046, 0.0135], [0, -0.048, 0], [0, 0, 0], dirty), P(sph, [0.027, 0.022, 0.0125], [0, -0.012, 0], [0, 0, 0])];
    // ein Fingerglied ab Punkt o, um th zur Handfläche gekrümmt und um fan gespreizt; liefert den Endpunkt
    const seg = (o, r, l, th, fan, col) => { const d = [Math.sin(fan), -Math.cos(fan) * Math.cos(th), Math.cos(fan) * Math.sin(th)]; parts.push(P(cap(r, l), I3, [o[0] + d[0] * l / 2, o[1] + d[1] * l / 2, o[2] + d[2] * l / 2], [-th, 0, fan], col)); return [o[0] + d[0] * l, o[1] + d[1] * l, o[2] + d[2] * l]; };
    const xs = [-0.027, -0.0092, 0.0092, 0.027], ls = [0.036, 0.042, 0.039, 0.03], curl = side > 0 ? [0.3, 0.42, 0.52, 0.66] : [0.62, 0.5, 0.4, 0.3];
    xs.forEach((x, i) => {
      const c = curl[i], fan = x * 4.5, th3 = c * 2.9; let o = [x, -0.089, 0.001]; parts.push(P(sph, [0.0088, 0.0085, 0.0082], o, [0, 0, 0], dirty));
      o = seg(o, 0.0074, ls[i], c * 0.6, fan, dirty); o = seg(o, 0.0066, ls[i] * 0.62, c * 1.7, fan, dirty); const tip = seg(o, 0.0058, ls[i] * 0.5, th3, fan, gore);
      parts.push(P(box, [0.0085, 0.014, 0.0028], [tip[0], tip[1] + Math.cos(th3) * 0.004 - Math.sin(th3) * 0.0052, tip[2] - Math.sin(th3) * 0.004 - Math.cos(th3) * 0.0052], [-th3, 0, fan], nail));
    });
    let t = seg([side * 0.03, -0.03, 0.006], 0.0095, 0.034, 0.45, side * 0.85, dirty); seg(t, 0.008, 0.026, 0.8, side * 0.5, gore);
    return M(parts);
  };
  L.handL = hand(-1); L.handR = hand(1);
  const toes = [-0.03, -0.015, 0, 0.015, 0.03].map((x) => P(sph, [0.011, 0.01, 0.018], [x, -0.04, 0.14 - Math.abs(x) * 0.5], [0, 0, 0], [0.8, 0.66, 0.66]));
  L.foot = M([P(sph, [0.042, 0.03, 0.1], [0, -0.03, 0.05]), P(sph, [0.035, 0.035, 0.04], [0, -0.02, -0.01]), ...toes]);
  L.shoe = M([P(sph, [0.05, 0.04, 0.125], [0, -0.025, 0.05]), P(box, [0.09, 0.02, 0.2], [0, -0.055, 0.045], [0, 0, 0], dark)]);
  // Stumpf: rohes Fleisch mit herabhängenden Fetzen; dazu ein gesplitterter Knochen
  const shreds = []; for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + rand(0.5), l = rand(0.03, 0.085); shreds.push(P(cone(rand(0.006, 0.012), l), [1, 1, 0.5], [Math.cos(a) * 0.034, -l / 2, Math.sin(a) * 0.034], [Math.PI + rand(-0.25, 0.25), a, rand(-0.25, 0.25)], [rand(0.5, 0.9), 0.5, 0.5])); }
  L.stump = M([P(sph, [0.047, 0.016, 0.047], [0, 0, 0]), P(sph, [0.03, 0.012, 0.03], [0.004, -0.008, 0], [0, 0, 0], [0.3, 0.25, 0.25]), ...shreds]);
  L.bone = M([P(new THREE.CylinderGeometry(0.011, 0.013, 0.06, 7), I3, [0, -0.03, 0]), P(cone(0.011, 0.03), I3, [0.002, -0.072, 0], [Math.PI, 0, 0.2])]);
  L.guts = M([P(new THREE.TorusGeometry(0.036, 0.015, 7, 12, Math.PI), I3, [-0.02, -0.01, 0.012], [0.3, 0, Math.PI]), P(new THREE.TorusGeometry(0.03, 0.014, 7, 12, Math.PI), I3, [0.03, -0.03, 0.018], [0.2, 0.4, Math.PI]), P(new THREE.TorusGeometry(0.024, 0.013, 7, 12, Math.PI * 1.2), I3, [0, -0.065, 0.024], [0.5, 0, Math.PI]), P(new THREE.TorusGeometry(0.03, 0.012, 7, 12, Math.PI), I3, [0.01, 0.02, 0.008], [-0.2, 0.3, 0.4])]);
  // Waffen der Befallenen: Stiel bzw. Griff liegt entlang z in der Faust, die Schneide zeigt nach -y
  { const red = [0.5, 0.055, 0.045], tx = 0.02, yb = 0.036, ye = -0.19, A = [-tx, yb, 0.42], B = [tx, yb, 0.42], C = [tx, yb, 0.51], D = [-tx, yb, 0.51], E = [0, ye, 0.36, red], F = [0, ye, 0.57, red];
    L.axeHead = facets([A, B, C, A, C, D, B, C, F, B, F, E, A, E, F, A, F, D, A, B, E, D, F, C]);
    L.axeHandle = P(new THREE.CylinderGeometry(0.016, 0.019, 0.68, 8), [1, 1, 1.3], [0, 0, 0.21], [Math.PI / 2, 0, 0]);
    const blade = []; for (const x of [-0.0016, 0.0016]) { const S0 = [x, 0.015, 0.058], S1 = [x, 0.015, 0.21], T = [0, 0.001, 0.285, red], E1 = [x * 0.3, -0.021, 0.2, red], E0 = [x * 0.3, -0.021, 0.058]; blade.push(S0, S1, T, S0, T, E1, S0, E1, E0); }
    L.knifeBlade = facets(blade); L.knifeHandle = M([P(box, [0.022, 0.03, 0.115], [0, -0.002, 0]), P(box, [0.026, 0.044, 0.01], [0, -0.003, 0.058])]);
  }
  // Wundstellen am Rumpf und an den Gliedmaßen
  L.slots = {
    chestL: patch(TORSO, PW, -0.6, 1.05, 0.31, 0.49), chestR: patch(TORSO, PW, 0.6, 1.05, 0.31, 0.49), sternum: patch(TORSO, PW, 0, 0.95, 0.27, 0.45), belly: patch(TORSO, PW, 0, 1.4, 0.05, 0.27),
    flankL: patch(TORSO, PW, -1.55, 0.95, 0.14, 0.36), flankR: patch(TORSO, PW, 1.55, 0.95, 0.14, 0.36), backU: patch(TORSO, PW, Math.PI + 0.25, 1.2, 0.32, 0.52), backL: patch(TORSO, PW, Math.PI - 0.3, 1.2, 0.08, 0.3),
    shoulderL: patch(TORSO, PW, -0.95, 0.8, 0.4, 0.54), shoulderR: patch(TORSO, PW, 0.95, 0.8, 0.4, 0.54),
    thigh: patch(THIGH, 2, 0.2, 1.9, -0.34, -0.08), shin: patch(SHIN, 2, 0, 2.2, -0.34, -0.08), armF: patch(ARMF, 2, 0.9, 1.7, -0.2, -0.04), armU: patch(ARMU, 2, 0.9, 1.6, -0.24, -0.07),
  };
  const wm = (kind, n, rough = 0.2) => Array.from({ length: n }, () => S({ map: woundTex(kind), transparent: true, depthWrite: false, roughness: rough, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  L.wm = { gash: wm('gash', 3), torn: wm('torn', 2), ribs: wm('ribs', 1), hole: wm('hole', 2), soak: wm('soak', 2, 0.42) };
  // Kontaktschatten unter den Füßen
  { const c = canvas(64), x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,0.78)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.42)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    L.blobMat = new THREE.MeshBasicMaterial({ map: ctex(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); }
  const ht = hairTex(); L.hairMats = [0x17120f, 0x6a655e, 0x4a371f, 0x26130b, 0x8a7a5a].map(c => S({ map: ht, color: c, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5 }));
  return (LIB = L);
}

// Stumpf mit Knochen an ein Gelenk setzen
export function sever(parent, y, k = 1, up = false) {
  const g = lib(), st = new THREE.Mesh(g.stump, goreMat); st.position.y = y; st.scale.set(k, 1, k); parent.add(st);
  const b = new THREE.Mesh(g.bone, boneMat); if (up) { b.rotation.x = Math.PI; b.position.y = -0.01; } st.add(b); return st;
}

export function buildBody(type, scale) {
  const g = lib(), sh = !!G.q.shadows, big = type === 'brute' || type === 'boss', thin = type === 'runner', clothed = type === 'shambler' || type === 'spitter';
  const skinC = { shambler: pick([0xe6e9e6, 0xd4d6cc, 0xc4d0c4, 0xdccfca, 0xb9b0a4, 0xc8c2d0]), runner: 0xdcc6be, spitter: 0xc4dca6, brute: 0xb4a6a6, boss: 0xd8aaaa }[type];
  const skin = mat('skin', { ...VC, color: skinC }); soften(skin);
  const top = clothed ? mat('cloth', { ...VC, color: type === 'spitter' ? 0x7f9a6a : pick([0xc4cfca, 0x8f9aa8, 0xb9b08f, 0x7f8f86, 0x9c8f8f]) }) : skin;
  const legM = type === 'boss' ? mat('skin', { ...VC, color: 0xa88686 }) : mat('cloth', { ...VC, color: type === 'shambler' ? pick([0x4a5058, 0x6a6258, 0x39424d, 0x5a5348]) : type === 'spitter' ? 0x4d5a40 : type === 'runner' ? 0x3a3a40 : 0x2f3338 });
  const root = new THREE.Group(); root.rotation.order = 'YXZ';
  // Jeder Körper ist etwas anders gebaut: schmaler oder breiter, kleiner oder größer
  const wv = big ? rand(0.97, 1.06) : rand(0.9, 1.1), tall = big ? 1 : rand(0.95, 1.05);
  const body = new THREE.Group(); body.scale.set(scale * wv, scale * tall, scale * wv); root.add(body);
  const blob = new THREE.Mesh(g.quad, g.blobMat); blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02; blob.scale.setScalar(scale * (big ? 1.7 : 1.15)); blob.renderOrder = 1; root.add(blob);
  const mk = (geo, m, parent, sx = 1, sy = 1, sz = 1, x = 0, y = 0, z = 0, cast = true) => { const o = new THREE.Mesh(geo, m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); o.castShadow = sh && cast; o.receiveShadow = true; parent.add(o); return o; };
  const tk = [big ? 1.4 : thin ? 0.88 : 1, big ? 1.4 : thin ? 0.9 : 1], lk = big ? 1.42 : thin ? 0.9 : 1;
  const hips = new THREE.Group(); hips.position.y = 0.92; body.add(hips);
  const torso = new THREE.Group(); hips.add(torso);
  const hole = holeState(), torsoMesh = mk(clothed ? g.shirt : g.torso, holeMat(top, hole), torso, tk[0], 1, tk[1]); mk(g.pelvis, legM, hips, big ? 1.3 : thin ? 0.92 : 1, 1, big ? 1.3 : thin ? 0.92 : 1);
  const neck = new THREE.Group(); neck.position.set(0, 0.588, -0.008); torso.add(neck);
  mk(g.neck, skin, neck, big ? 1.5 : 1, 1, big ? 1.5 : 1);
  const head = new THREE.Group(); head.scale.setScalar(big ? 1 : 1.05); neck.add(head);
  mk(Math.random() < 0.3 ? g.headFlay : g.head, skin, head); mk(g.eyes, eyeMat, head, 1, 1, 1, 0, 0, 0, false);
  // Haare je nach Typ: Befallene bunt gemischt, Hetzer kurz, Kolosse kahl, Probandin Null lang
  const hv = type === 'shambler' ? pick(['long', 'long', 'mid', 'mid', 'short', 'ring', null]) : type === 'runner' ? pick(['short', 'mid', null]) : type === 'spitter' ? pick(['ring', 'short', null]) : type === 'boss' ? 'long' : null;
  if (hv) mk(g.hair[hv], pick(g.hairMats), head, 1, 1, 1, 0, 0, 0, false);
  const stump = sever(neck, 0.1, big ? 1.5 : 1, true); stump.visible = false;
  const arms = [], legs = [];
  for (const s of [-1, 1]) {
    const k = big ? (s === 1 ? 1.85 : 1.5) : thin ? 0.85 : 1;
    const shd = new THREE.Group(); shd.position.set(s * 0.192 * tk[0] * (big ? 0.96 : 1), 0.494, 0); torso.add(shd);
    mk(g.armU, skin, shd, k, 1, k); if (clothed) mk(g.sleeve, top, shd, k, 1, k);
    const el = new THREE.Group(); el.position.y = -0.3; shd.add(el);
    mk(g.armF, skin, el, k, 1, k); const hand = mk(s < 0 ? g.handL : g.handR, skin, el, k * 1.12, 1.12, k * 1.12, 0, -0.262, 0, false);
    hand.rotation.y = Math.PI; // Handfläche nach hinten: hängt natürlich und zeigt bei gestrecktem Arm nach unten
    arms.push({ shd, el, s, k, hand });
    const lg = new THREE.Group(); lg.position.set(s * (big ? 0.13 : 0.092), 0, 0); hips.add(lg);
    mk(g.thigh, legM, lg, lk, 1, lk);
    const kn = new THREE.Group(); kn.position.y = -0.46; lg.add(kn);
    const bare = type === 'boss' || (type === 'shambler' && s === (root.id % 2 ? 1 : -1)) || (type === 'shambler' && root.id % 3 === 0);
    mk(g.shin, bare ? skin : legM, kn, lk * (bare ? 1 : 1.07), 1, lk * (bare ? 1 : 1.07));
    const shoe = type === 'brute' || type === 'runner' || type === 'spitter'; const foot = mk(shoe ? g.shoe : g.foot, shoe ? legM : skin, kn, lk, 1, 1.05, 0, -0.415, 0, false);
    legs.push({ lg, kn, s, bare, foot });
  }
  // ---------- Alte Wunden: jeder Gegner ist anders zugerichtet ----------
  const W = (geo, m, parent, sx = 1, sz = 1) => { const o = mk(geo, m, parent, sx, 1, sz, 0, 0, 0, false); o.renderOrder = 2; return o; };
  const names = ['chestL', 'chestR', 'sternum', 'belly', 'flankL', 'flankR', 'backU', 'backL', 'shoulderL', 'shoulderR'].sort(() => Math.random() - 0.5).slice(0, thin ? 3 : big ? 6 : 4);
  if (names.includes('sternum')) for (const n of ['chestL', 'chestR', 'belly']) { const i = names.indexOf(n); if (i >= 0 && Math.random() < 0.7) names.splice(i, 1); }
  for (const n of names) {
    const chest = n.startsWith('chest') || n.startsWith('flank');
    const kind = chest ? pick(['ribs', 'torn', 'gash', 'gash']) : n === 'belly' ? pick(['torn', 'torn', 'gash', clothed ? 'soak' : 'gash']) : pick(['gash', 'torn', clothed ? 'soak' : 'gash']);
    W(g.slots[n], pick(g.wm[kind]), torso, tk[0], tk[1]);
    if (n === 'belly' && kind === 'torn' && !thin && Math.random() < 0.7) mk(g.guts, gutsMat, torso, big ? 1.4 : 1, 1, 1, 0, 0.16, 0.097 * tk[1], false);
  }
  if (Math.random() < 0.6) { const l = pick(legs); W(g.slots.thigh, pick(g.wm[pick(['gash', 'torn'])]), l.lg, lk * l.s, lk); }
  for (const l of legs) if (l.bare && Math.random() < 0.5) W(g.slots.shin, pick(g.wm.gash), l.kn, lk, lk);
  for (const a of arms) { if (Math.random() < 0.45) W(g.slots.armF, pick(g.wm[pick(['gash', 'torn'])]), a.el, a.k * a.s, a.k); if (!clothed && Math.random() < 0.35) W(g.slots.armU, pick(g.wm.gash), a.shd, a.k * a.s, a.k); }
  if (!hv && Math.random() < 0.5) { const o = mk(g.quad, pick(g.wm.gash), head, 0.075, 0.075, 1, pick([-0.028, 0.03]), HC + 0.074, 0.083, false); o.rotation.set(-0.62, o.position.x * 9, rand(-0.6, 0.6)); o.renderOrder = 2; }
  if (!big && Math.random() < 0.22) { const a = pick(arms); a.el.visible = false; a.lost = true; sever(a.shd, -0.31, a.k * 0.9); } // abgerissener Unterarm
  // Bewaffnung: manche Befallene und Hetzer tragen ein Messer, Befallene und Kolosse auch eine Axt.
  // Die Hand dreht sich dafür nach innen, damit sich die Finger um den Griff schließen.
  let weapon = null;
  const wk = type === 'shambler' ? (Math.random() < 0.5 ? pick(['axe', 'knife', 'knife']) : null) : type === 'runner' ? (Math.random() < 0.4 ? 'knife' : null) : type === 'brute' ? (Math.random() < 0.6 ? 'axe' : null) : null;
  const wa = wk && (arms.find(a => a.s === 1 && !a.lost) || arms.find(a => !a.lost));
  if (wa) {
    const o = new THREE.Group(); o.scale.setScalar(big ? 1.5 : wk === 'knife' ? 1.15 : 1); o.position.set(-wa.s * 0.034 * wa.k, -0.4, 0); wa.hand.rotation.y = -wa.s * Math.PI / 2;
    if (wk === 'axe') { mk(g.axeHandle, mat('wood', { ...VC, color: 0xd9b88a }), o); mk(g.axeHead, steelMat, o); } else { mk(g.knifeHandle, gripMat, o); mk(g.knifeBlade, steelMat, o); }
    wa.el.add(o); weapon = { kind: wk, obj: o, arm: wa };
  }
  const belly = []; // leuchtende Säureblasen des Speiers
  if (type === 'spitter') { belly.push(mk(g.acid, bellyMat, torso, 1.35, 1.2, 1.0, 0, 0.19, 0.075), mk(g.acid, bellyMat, torso, 0.7, 0.6, 0.5, 0.09, 0.33, 0.1)); mk(g.acid, bellyMat, neck, 0.42, 0.34, 0.36, 0.012, 0.015, 0.04); }
  const pust = [];
  if (type === 'boss') {
    for (const [x, y, z, s] of [[-0.3, 0.6, -0.1, 1.5], [0.34, 0.52, -0.05, 1.2], [0.05, 0.42, -0.2, 1.8], [-0.15, 0.2, 0.17, 1.1], [0.2, 0.5, 0.14, 0.9], [-0.05, 0.56, -0.16, 1.3]]) pust.push(mk(g.acid, pustMat, torso, s, s, s, x, y, z));
    for (const s of [-1, 1]) { const ex = new THREE.Group(); ex.position.set(s * 0.22, 0.3, 0.1); torso.add(ex); mk(g.armF, skin, ex, 0.95, 1.5, 0.95); mk(s < 0 ? g.handL : g.handR, skin, ex, 1.05, 1.05, 1.05, 0, -0.4, 0, false); ex.rotation.x = -1.1; ex.rotation.z = s * 0.5; arms.push({ shd: ex, el: new THREE.Group(), s, k: 1, extra: true }); }
  }
  return { root, body, hips, torso, neck, head, stump, arms, legs, pust, tk, lk, weapon, blob, hv: tall, wounds: 0, torsoMesh, hole, belly };
}

// Einschuss sichtbar auf dem Körper hinterlassen (Rumpf, Kopf oder Bein)
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), ZA = new THREE.Vector3(0, 0, 1);
// Liegt der Punkt (im Raum des Rumpfnetzes) im Schusskanal oder an dessen Rand?
function nearHole(e, x, y, z, k) {
  const H = e.hole; if (!H) return false;
  for (let i = 0; i < H.n; i++) { const a = H.A[i], d = H.D[i], qx = x - a.x, qy = y - a.y, qz = z - a.z, l = qx * d.x + qy * d.y + qz * d.z; if (Math.hypot(qx - d.x * l, qy - d.y * l, qz - d.z * l) < a.w * k) return true; }
  return false;
}
// Schusskanal durch den Rumpf. point und dir im Weltraum, rad in Metern. Liefert true, wenn ein Loch entstanden oder gewachsen ist.
export function addHole(e, point, dir, rad) {
  const H = e.hole, m = e.torsoMesh; if (!H || !e.root.visible) return false;
  e.root.updateWorldMatrix(true, true);
  _a.copy(point); m.worldToLocal(_a); _b.copy(point).add(dir); m.worldToLocal(_b); _b.sub(_a); _b.y = clamp(_b.y, -0.5 * Math.hypot(_b.x, _b.z), 0.5 * Math.hypot(_b.x, _b.z)); if (_b.lengthSq() < 1e-9) return false; _b.normalize(); // Kanal in Schussrichtung: der Schütze sieht genau hindurch
  // Die Trefferzone ist ein grober Zylinder: den Kanal auf die Mitte des Rumpfs ziehen, damit er sicher durch Fleisch geht
  _a.addScaledVector(_b, -(_a.x * _b.x + _a.z * _b.z) / Math.max(_b.x * _b.x + _b.z * _b.z, 1e-4));
  _a.x = clamp(_a.x, -0.08, 0.08); _a.z = clamp(_a.z, -0.02, 0.03); _a.y = clamp(_a.y, e.type === 'spitter' ? 0.32 : 0.15, 0.44);
  const r = rad / (e.body.scale.x * e.tk[0]);
  for (let i = 0; i < H.n; i++) { const a = H.A[i]; if (Math.hypot(a.x - _a.x, a.y - _a.y) < Math.max(a.w, r) * 1.3) { a.w = Math.min(Math.max(a.w, r) * 1.12, 0.11); return true; } } // gleiche Stelle: das Loch reißt weiter auf
  let i = H.n; if (i < 4) H.n++; else { i = 0; for (let j = 1; j < 4; j++) if (H.A[j].w < H.A[i].w) i = j; if (H.A[i].w >= r) return false; }
  H.A[i].set(_a.x, _a.y, _a.z, r); H.D[i].set(_b.x, _b.y, _b.z, 1);
  for (const c of e.torso.children) if (c.renderOrder === 3 && nearHole(e, c.position.x / e.tk[0], c.position.y, c.position.z / e.tk[1], 2.3)) c.visible = false; // alte Wunden am Rand verschwinden mit dem Fleisch
  return true;
}
export function addWound(e, point, zone, big) {
  if (e.wounds >= 12 || !e.root.visible || (zone === 'head' && e.headless)) return;
  const g = lib(); let parent = e.torso; e.root.updateWorldMatrix(true, true);
  if (zone === 'head') parent = e.head;
  else if (zone === 'leg') { let bd = 1e9; for (const l of e.legs) { _a.copy(point); l.lg.worldToLocal(_a); if (Math.abs(_a.x) < bd) { bd = Math.abs(_a.x); parent = l.lg; } } }
  _a.copy(point); parent.worldToLocal(_a);
  if (zone === 'head') { const x = _a.x / HX, y = (_a.y - HC) / HY, z = (_a.z - HO) / HZ, l = Math.hypot(x, y, z) || 1; _a.set(x / l * HX, HC + y / l * HY, HO + z / l * HZ); _b.set(x / l / HX, y / l / HY, z / l / HZ).normalize(); _a.addScaledVector(_b, 0.006); }
  else {
    const leg = zone === 'leg', sx = leg ? e.lk : e.tk[0], sz = leg ? e.lk : e.tk[1], r = ringAt(leg ? THIGH : TORSO, leg ? clamp(_a.y, -0.42, -0.04) : clamp(_a.y, 0.05, 0.53)), pw = leg ? 2 : PW;
    const a = Math.atan2(sp((_a.x / sx - (r[3] || 0)) / r[1], pw / 2), sp((_a.z / sz - (r[4] || 0)) / r[2], pw / 2)); surf(r, a, pw, 0.008, _a);
    _b.set((_a.x - (r[3] || 0)) / (r[1] * r[1]) / sx, 0, (_a.z - (r[4] || 0)) / (r[2] * r[2]) / sz).normalize(); _a.x *= sx; _a.z *= sz;
    if (!leg && nearHole(e, _a.x / sx, _a.y, _a.z / sz, 2.3)) return; // dort ist nichts mehr, worauf eine Wunde sitzen könnte
  }
  const m = new THREE.Mesh(g.quad, pick(big ? g.wm.torn : g.wm.hole)), sc = big ? rand(0.085, 0.125) : rand(0.05, 0.075);
  m.position.copy(_a); m.quaternion.setFromUnitVectors(ZA, _b); m.scale.set(sc, sc, 1); m.renderOrder = 3; parent.add(m); e.wounds++;
}
