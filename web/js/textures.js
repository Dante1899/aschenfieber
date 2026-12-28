// Prozedurale PBR-Texturen (Farbe, Normalen, Rauheit), komplett im Code erzeugt.
// Dadurch braucht das Spiel keine Bilddateien und funktioniert offline.
import * as THREE from 'three';
import { G, clamp, lerp, smooth } from './state.js';

function mulberry32(a) {
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const N = 64;
function makeNoise(seed) {
  const rnd = mulberry32(seed), tab = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) tab[i] = rnd();
  // Kachelbares Value-Noise; px/py = Periode in Gitterzellen (<= 64)
  const noise = (x, y, px, py = px) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const x0 = ((ix % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((iy % py) + py) % py, y1 = (y0 + 1) % py;
    const a = tab[y0 * N + x0], b = tab[y0 * N + x1], c = tab[y1 * N + x0], d = tab[y1 * N + x1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const fbm = (u, v, f, oct) => { let s = 0, a = 0.5, t = 0; for (let o = 0; o < oct && f <= N; o++) { s += a * noise(u * f, v * f, f); t += a; a *= 0.5; f *= 2; } return s / t; };
  const hash = (i, j) => tab[(((j * 37 + 11) % N + N) % N) * N + (((i * 17 + 5) % N + N) % N)];
  return { noise, fbm, hash, rnd };
}

function dataTex(data, size, srgb) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = G.q ? G.q.aniso : 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function build(size, seed, fn, strength = 2) {
  const nz = makeNoise(seed);
  const col = new Uint8Array(size * size * 4), rgh = new Uint8Array(size * size * 4), hgt = new Float32Array(size * size);
  const o = { r: 0, g: 0, b: 0, h: 0.5, ro: 0.8 };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    o.h = 0.5; o.ro = 0.8;
    fn(x / size, y / size, o, nz);
    const i = (y * size + x) * 4;
    col[i] = clamp(o.r * 255, 0, 255); col[i + 1] = clamp(o.g * 255, 0, 255); col[i + 2] = clamp(o.b * 255, 0, 255); col[i + 3] = 255;
    const rr = clamp(o.ro * 255, 10, 255); rgh[i] = rgh[i + 1] = rgh[i + 2] = rr; rgh[i + 3] = 255;
    hgt[y * size + x] = o.h;
  }
  const nrm = new Uint8Array(size * size * 4), s = strength * size / 256;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const xl = (x + size - 1) % size, xr = (x + 1) % size, yd = (y + size - 1) % size, yu = (y + 1) % size;
    let nx = -(hgt[y * size + xr] - hgt[y * size + xl]) * s, ny = -(hgt[yu * size + x] - hgt[yd * size + x]) * s, nzv = 1;
    const l = Math.hypot(nx, ny, nzv); nx /= l; ny /= l; nzv /= l;
    const i = (y * size + x) * 4;
    nrm[i] = (nx * 0.5 + 0.5) * 255; nrm[i + 1] = (ny * 0.5 + 0.5) * 255; nrm[i + 2] = (nzv * 0.5 + 0.5) * 255; nrm[i + 3] = 255;
  }
  return { map: dataTex(col, size, true), normalMap: dataTex(nrm, size, false), roughnessMap: dataTex(rgh, size, false) };
}

const set = (o, r, g, b, k = 1) => { o.r = r * k; o.g = g * k; o.b = b * k; };

// Riss: dünne, gezackte Linie, die nur stückweise sichtbar ist (keine geschlossenen Schleifen)
const crackOf = (n, u, v, f, w, ou, ov) => { const m = smooth(0.5, 0.6, n.fbm(u + ov, v + ou, 2, 3)); if (m <= 0) return 0; const j = (n.noise(u * 48 + 7, v * 48 + 3, 48) - 0.5) * 0.012; return (1 - smooth(0, w, Math.abs(n.fbm(u + ou + j, v + ov - j, f, 5) - 0.5))) * m; };

// ---------- Materialrezepte ----------
const DEFS = {
  // Zweifarbig gestrichene Anstaltswand mit Abplatzern, Laufspuren und Rissen (v = Höhe)
  plaster(u, v, o, n) {
    const a = n.fbm(u, v, 4, 5), b = n.fbm(u + 0.37, v + 0.11, 8, 4), streak = n.noise(u * 32, v * 2 + 3, 32, 2);
    const lower = v < 0.36;
    let r = lower ? 0.2 : 0.6, g = lower ? 0.36 : 0.58, bl = lower ? 0.31 : 0.5, k = 0.62 + 0.45 * a;
    const peel = smooth(0.6, 0.66, b);
    r = lerp(r, 0.40, peel * 0.8); g = lerp(g, 0.38, peel * 0.8); bl = lerp(bl, 0.34, peel * 0.8);
    k *= 1 - smooth(0.55, 0.9, streak) * (lower ? 0.5 : 0.35) * (0.5 + a);
    k *= 1 - 0.55 * smooth(0.14, 0, v) * (0.5 + b) - 0.35 * smooth(0.85, 1, v) * (0.4 + a);
    const band = 1 - smooth(0, 0.012, Math.abs(v - 0.365)); k *= 1 - 0.5 * band;
    const crack = crackOf(n, u, v, 3, 0.003, 0.5, 0.5), gr = n.noise(u * 64, v * 64, 64); k *= (1 - 0.6 * crack) * (0.93 + 0.14 * gr);
    const st = smooth(0.7, 0.8, n.fbm(u + 0.9, v + 0.3, 4, 3)) * smooth(0.7, 0.2, v);
    r = lerp(r, 0.25, st * 0.7); g = lerp(g, 0.05, st * 0.7); bl = lerp(bl, 0.04, st * 0.7);
    set(o, r, g, bl, k); o.h = 0.5 + a * 0.25 - peel * 0.2 - crack * 0.35 - band * 0.1 + (gr - 0.5) * 0.1; o.ro = lower ? 0.5 + 0.3 * a : 0.9;
  },
  tiles(u, v, o, n) {
    const T = 6, tx = u * T, ty = v * T, ix = Math.floor(tx), iy = Math.floor(ty), fx = tx - ix, fy = ty - iy;
    const e = Math.min(fx, 1 - fx, fy, 1 - fy), grout = 1 - smooth(0.015, 0.04, e);
    const dark = (ix + iy) & 1, h = n.hash(ix, iy), dirt = n.fbm(u, v, 4, 5), crack = crackOf(n, u, v, 4, 0.004, 0.2, 0.6);
    let c = dark ? 0.16 + h * 0.05 : 0.5 + h * 0.1; const k = (0.55 + 0.6 * dirt) * (1 - 0.6 * crack);
    if (h > 0.93) c *= 0.5;
    set(o, lerp(c * 1.0, 0.1, grout), lerp(c * 0.97, 0.095, grout), lerp(c * (dark ? 0.95 : 0.86), 0.085, grout), k);
    const blood = smooth(0.74, 0.8, n.fbm(u + 0.4, v + 0.8, 4, 3));
    o.r = lerp(o.r, 0.2, blood * 0.8); o.g = lerp(o.g, 0.02, blood * 0.8); o.b = lerp(o.b, 0.02, blood * 0.8);
    o.h = 0.6 - grout * 0.35 - crack * 0.22 + dirt * 0.05; o.ro = lerp(0.22 + 0.5 * smooth(0.45, 0.8, dirt), 0.95, grout); if (blood > 0.5) o.ro = 0.15;
  },
  ceiling(u, v, o, n) {
    const a = n.fbm(u, v, 4, 5), b = n.fbm(u + 0.6, v + 0.2, 4, 3);
    const gr = n.noise(u * 64, v * 64, 64); let k = (0.3 + 0.25 * a) * (0.92 + 0.16 * gr); const stain = (1 - smooth(0, 0.01, Math.abs(b - 0.575))) * 0.2 + smooth(0.57, 0.64, b) * 0.42; // Wasserfleck mit dunklem Rand
    set(o, lerp(0.75, 0.42, stain), lerp(0.73, 0.33, stain), lerp(0.68, 0.2, stain), k);
    const crack = crackOf(n, u, v, 3, 0.003, 0.1, 0.3); o.r *= 1 - 0.6 * crack; o.g *= 1 - 0.6 * crack; o.b *= 1 - 0.6 * crack;
    o.h = 0.5 + a * 0.2 - crack * 0.3 + (gr - 0.5) * 0.14; o.ro = 0.95;
  },
  brick(u, v, o, n) {
    const R = 10, ty = v * R, iy = Math.floor(ty), tx = u * 5 + (iy & 1) * 0.5, ix = Math.floor(tx), fx = tx - ix, fy = ty - iy;
    const e = Math.min(fx * 2, (1 - fx) * 2, fy, 1 - fy), mortar = 1 - smooth(0.05, 0.13, e + (n.noise(u * 64, v * 64, 64) - 0.5) * 0.05);
    const h = n.hash(ix + iy * 7, iy), a = n.fbm(u, v, 8, 4), wet = smooth(0.4, 0.7, n.fbm(u + 0.3, v * 1 + 0.5, 4, 4));
    let r = 0.30 + h * 0.14, g = 0.15 + h * 0.06, b = 0.11 + h * 0.04; const k = (0.55 + 0.5 * a) * (1 - 0.45 * wet);
    const moss = smooth(0.5, 0.75, n.fbm(u + 0.8, v + 0.1, 8, 4)) * smooth(0.6, 0.0, v);
    r = lerp(r, 0.10, moss); g = lerp(g, 0.19, moss); b = lerp(b, 0.06, moss);
    set(o, lerp(r, 0.2, mortar), lerp(g, 0.19, mortar), lerp(b, 0.17, mortar), k);
    o.h = 0.55 + a * 0.15 - mortar * 0.4 + moss * 0.1; o.ro = lerp(0.9, 0.3, wet) + mortar * 0.1;
  },
  concrete(u, v, o, n) {
    const a = n.fbm(u, v, 4, 6), b = n.fbm(u + 0.5, v + 0.25, 4, 4), puddle = smooth(0.42, 0.36, b);
    const crack = crackOf(n, u, v, 3, 0.003, 0.7, 0.1), gr = n.noise(u * 64, v * 64, 64);
    const k = (0.2 + 0.22 * a) * (1 - 0.55 * puddle) * (1 - 0.6 * crack) * (0.9 + 0.2 * gr);
    set(o, 0.9, 0.95, 0.88, k); o.g += 0.02 * smooth(0.5, 0.8, a);
    o.h = puddle > 0.5 ? 0.4 : 0.45 + a * 0.3 - crack * 0.3 + (gr - 0.5) * 0.12; o.ro = lerp(0.85, 0.06, puddle);
  },
  panel(u, v, o, n) { // Laborwand: Metallpaneele mit Fugen, Nieten und Warnstreifen
    const px = u * 2, py = v * 2.5, fx = px - Math.floor(px), fy = py - Math.floor(py), e = Math.min(fx, 1 - fx, fy, 1 - fy);
    const seam = 1 - smooth(0.008, 0.02, e), a = n.fbm(u, v, 4, 5), scratch = n.noise(u * 64, v * 6, 64, 6);
    const rx = Math.min(fx, 1 - fx) - 0.06, ry = Math.min(fy, 1 - fy) - 0.07, rivet = 1 - smooth(0.012, 0.02, Math.hypot(rx, ry * 0.8));
    let c = 0.5 + 0.1 * a - 0.06 * smooth(0.6, 0.9, scratch); const k = 1 - 0.75 * seam;
    let r = c * 0.92, g = c * 0.96, b = c;
    if (v > 0.2 && v < 0.27) { const stripe = ((u * 16 + v * 16) % 1) < 0.5; r = stripe ? 0.55 : 0.06; g = stripe ? 0.42 : 0.06; b = stripe ? 0.04 : 0.06; }
    const grime = smooth(0.5, 0.8, n.fbm(u + 0.2, v + 0.4, 4, 4)) * smooth(0.5, 0, v) * 0.6;
    const blood = smooth(0.77, 0.82, n.fbm(u + 0.9, v + 0.6, 4, 3));
    r = lerp(r, 0.22, blood); g = lerp(g, 0.02, blood); b = lerp(b, 0.02, blood);
    set(o, r, g, b, k * (1 - grime)); o.h = 0.5 - seam * 0.5 + rivet * 0.4 + a * 0.03; o.ro = 0.35 + 0.3 * a + grime * 0.4;
  },
  labfloor(u, v, o, n) {
    const T = 4, fx = (u * T) % 1, fy = (v * T) % 1, e = Math.min(fx, 1 - fx, fy, 1 - fy), seam = 1 - smooth(0.01, 0.025, e);
    const dx = (u * 32) % 1 - 0.5, dy = (v * 32) % 1 - 0.5, stud = 1 - smooth(0.22, 0.3, Math.hypot(dx, dy)), a = n.fbm(u, v, 4, 5);
    const k = (0.1 + 0.08 * a + stud * 0.025) * (1 - 0.6 * seam);
    set(o, 0.9, 0.95, 1.05, k); o.h = 0.4 + stud * 0.25 - seam * 0.3; o.ro = 0.3 + 0.35 * a;
  },
  labceil(u, v, o, n) {
    const T = 2, fx = (u * T) % 1, fy = (v * T) % 1, e = Math.min(fx, 1 - fx, fy, 1 - fy), seam = 1 - smooth(0.01, 0.03, e);
    const slat = fx > 0.2 && fx < 0.8 && fy > 0.35 && fy < 0.65 ? ((fy * 40) % 1 < 0.5 ? 1 : 0) : 0, a = n.fbm(u, v, 8, 3);
    const k = (0.22 + 0.05 * a) * (1 - 0.7 * seam) * (1 - 0.7 * slat);
    set(o, 0.95, 0.97, 1, k); o.h = 0.5 - seam * 0.4 - slat * 0.4; o.ro = 0.6;
  },
  rock(u, v, o, n) {
    const a = n.fbm(u, v, 4, 6), b = Math.abs(n.fbm(u + 0.3, v + 0.7, 4, 5) - 0.5) * 2, ridge = 1 - b;
    const k = 0.1 + 0.22 * a * ridge, moss = smooth(0.55, 0.75, n.fbm(u + 0.5, v + 0.5, 8, 3)) * smooth(0.5, 0, v);
    set(o, lerp(0.8, 0.35, moss), lerp(0.85, 0.6, moss), lerp(0.95, 0.3, moss), k);
    o.h = a * 0.6 + ridge * ridge * 0.4; o.ro = 0.75 + 0.2 * a;
  },
  stone(u, v, o, n) { // Kapellenmauer aus Bruchstein
    const R = 7, ty = v * R, iy = Math.floor(ty), tx = u * 3 + n.hash(iy, 3) * 2, ix = Math.floor(tx), fx = tx - ix, fy = ty - iy;
    const e = Math.min(fx * 2.3, (1 - fx) * 2.3, fy, 1 - fy), mortar = 1 - smooth(0.04, 0.12, e + (n.noise(u * 64, v * 64, 64) - 0.5) * 0.06);
    const h = n.hash(ix * 3 + iy, iy * 5), a = n.fbm(u, v, 8, 4);
    const c = (0.2 + h * 0.14) * (0.6 + 0.6 * a);
    set(o, lerp(c, 0.07, mortar), lerp(c * 0.98, 0.07, mortar), lerp(c * 0.92, 0.06, mortar));
    const moss = smooth(0.55, 0.7, n.fbm(u + 0.2, v + 0.9, 8, 3)); o.r = lerp(o.r, 0.06, moss * 0.6); o.g = lerp(o.g, 0.11, moss * 0.6); o.b = lerp(o.b, 0.04, moss * 0.6);
    o.h = 0.5 + h * 0.2 + a * 0.2 - mortar * 0.5; o.ro = 0.85;
  },
  // Kopfsteinpflaster, regennass: versetzte Reihen gerundeter Steine in Grau und Rotbraun, Wasser in den Fugen und Senken
  // Granitpflaster eines Stadtplatzes: graue Kleinsteine in versetzten Reihen, helle Plattenbänder gliedern die Fläche in Felder
  cobble(u, v, o, n) {
    const b = n.fbm(u + 0.4, v + 0.7, 16, 3), a = n.fbm(u, v, 4, 5), gr = n.noise(u * 64, v * 64, 64), W = 0.085;
    if (u < W || v < W) { // Plattenband
      const alongU = v < W, t = alongU ? u : v, across = alongU ? v : u, jt = Math.abs(((t * 4 + 0.5) % 1) - 0.5) < 0.014 || across > W - 0.009 || across < 0.006 ? 1 : 0, hs = n.hash(Math.floor(t * 4 + 0.5) + (alongU ? 3 : 9), 5);
      const k = (0.84 + 0.12 * hs + 0.14 * b) * (0.95 + 0.1 * gr) * (1 - 0.5 * jt); set(o, 0.6, 0.585, 0.555, k); o.h = 0.64 - jt * 0.34 + (gr - 0.5) * 0.04; o.ro = 0.6 + 0.25 * b; return;
    }
    const R = 22, ty = v * R, iy = Math.floor(ty), tx = u * R + (iy & 1) * 0.5 + (n.hash(iy, 9) - 0.5) * 0.3, ix = Math.floor(tx), fx = tx - ix, fy = ty - iy;
    const dx = Math.abs(fx - 0.5) * 2, dy = Math.abs(fy - 0.5) * 2, e = 1 - Math.max(dx, dy), dome = 1 - (dx * dx + dy * dy) * 0.5, joint = 1 - smooth(0.05, 0.22, e + (n.noise(u * 64, v * 64, 64) - 0.5) * 0.09);
    const h = n.hash(ix * 5 + iy * 3, iy * 7 + ix), warm = n.hash(ix * 3 + 1, iy * 11 + 2), c = 0.37 + h * 0.15;
    const k = (0.8 + 0.3 * b) * (0.94 + 0.12 * gr) * (1 - 0.6 * joint) * (0.9 + 0.2 * a);
    set(o, c * (1 + warm * 0.07), c, c * (0.98 - warm * 0.06), k); o.h = 0.3 + dome * 0.36 * (1 - joint) + (b - 0.5) * 0.08; o.ro = lerp(lerp(0.55, 0.85, h), 0.95, joint);
  },
  // Verputzte Hauswand: heller Kalkputz mit leichten Wasserläufern; Fenster, Gesimse und Läden sitzen als eigene Bauteile davor
  facade(u, v, o, n) {
    const a = n.fbm(u, v, 4, 5), b = n.fbm(u + 0.3, v + 0.6, 16, 3), streak = n.noise(u * 32, v * 2 + 5, 32, 2), gr = n.noise(u * 64, v * 64, 64);
    let k = (0.86 + 0.16 * a) * (0.95 + 0.1 * gr); k *= 1 - smooth(0.62, 0.95, streak) * 0.13; k *= 1 - 0.1 * smooth(0.55, 0.8, b);
    set(o, 0.84, 0.82, 0.77, k); o.h = 0.5 + a * 0.06 + (gr - 0.5) * 0.1; o.ro = 0.93;
  },
  // Roter Mainsandstein: große Quader im Verband, lagig gebändert, an Wetterseiten dunkel verwittert
  sandstone(u, v, o, n) {
    const R = 7, ty = v * R, iy = Math.floor(ty), tx = u * 3 + (iy & 1) * 0.5, ix = Math.floor(tx), fx = tx - ix, fy = ty - iy, bx = ((ix % 3) + 3) % 3;
    const e = Math.min(fx * 2.3, (1 - fx) * 2.3, fy, 1 - fy), mortar = 1 - smooth(0.015, 0.06, e), hh = n.hash(bx * 3 + iy, iy * 5 + bx), a = n.fbm(u, v, 8, 4), bed = n.noise(u * 4, v * 64, 4, 64), gr = n.noise(u * 64, v * 64, 64);
    let k = (0.74 + 0.34 * a) * (0.92 + 0.16 * bed) * (0.94 + 0.12 * gr) * (1 - 0.34 * mortar); k *= 1 - 0.3 * smooth(0.62, 0.9, n.fbm(u + 0.5, v * 0.5 + 0.2, 4, 3));
    set(o, 0.6 + hh * 0.08, 0.33 + hh * 0.05, 0.26 + hh * 0.04, k); o.h = 0.5 + hh * 0.1 + a * 0.15 - mortar * 0.4; o.ro = 0.9;
  },
  // Dachdeckung in Reihen (Biberschwanz oder Schiefer): hell gehalten, die Farbe kommt vom Bauteil
  roof(u, v, o, n) {
    const R = 16, ty = v * R, iy = Math.floor(ty), tx = u * 12 + (iy & 1) * 0.5, ix = Math.floor(tx), fx = tx - ix, fy = ty - iy;
    const hh = n.hash((ix % 12) + iy * 7, iy * 3 + (ix % 12) * 5), a = n.fbm(u, v, 4, 4), gap = smooth(0.07, 0, Math.min(fx, 1 - fx)), lip = smooth(0.16, 0, fy), moss = smooth(0.66, 0.85, n.fbm(u + 0.2, v + 0.1, 8, 3));
    const k = (0.62 + 0.3 * hh + 0.16 * a) * (1 - 0.5 * gap) * (1 - 0.55 * lip) * (1 - 0.3 * moss);
    set(o, 0.74, 0.72 + moss * 0.05, 0.7, k); o.h = 0.3 + fy * 0.45 - gap * 0.25; o.ro = 0.78 + 0.15 * hh;
  },
  ground(u, v, o, n) {
    const a = n.fbm(u, v, 4, 6), b = n.fbm(u + 0.5, v + 0.5, 16, 3), grass = smooth(0.5, 0.62, n.fbm(u + 0.2, v + 0.8, 4, 4));
    const leaf = smooth(0.72, 0.8, n.noise(u * 64, v * 64, 64)), mud = smooth(0.42, 0.34, a);
    let r = 0.13 + 0.08 * a, g = 0.1 + 0.06 * a, bl = 0.06 + 0.03 * a;
    r = lerp(r, 0.07, grass); g = lerp(g, 0.13 + 0.06 * b, grass); bl = lerp(bl, 0.04, grass);
    r = lerp(r, 0.24, leaf * 0.7); g = lerp(g, 0.13, leaf * 0.7); bl = lerp(bl, 0.04, leaf * 0.7);
    set(o, r, g, bl, (0.5 + 0.7 * b) * (1 - 0.5 * mud)); o.h = a * 0.5 + b * 0.3 + leaf * 0.15 - mud * 0.2; o.ro = lerp(0.95, 0.3, mud);
  },
  wood(u, v, o, n) {
    const P = 4, px = u * P, ip = Math.floor(px), fx = px - ip, seam = 1 - smooth(0.01, 0.035, Math.min(fx, 1 - fx));
    const grain = n.noise(u * 32 + ip * 5, v * 3 + n.hash(ip, 1) * 9, 32, 3), fine = n.noise(u * 64, v * 8, 64, 8), a = n.fbm(u, v, 4, 4);
    const c = 0.2 + 0.12 * grain + 0.05 * fine + n.hash(ip, 2) * 0.06;
    set(o, c * 1.1, c * 0.72, c * 0.42, (0.6 + 0.5 * a) * (1 - 0.8 * seam));
    o.h = 0.5 + grain * 0.2 + fine * 0.1 - seam * 0.5; o.ro = 0.65 + 0.2 * a;
  },
  rust(u, v, o, n) {
    const a = n.fbm(u, v, 4, 6), b = n.fbm(u + 0.4, v + 0.6, 8, 4), rust = smooth(0.45, 0.62, a), px = (u * 2) % 1, seam = 1 - smooth(0.008, 0.02, Math.min(px, 1 - px));
    const rv = Math.hypot((u * 8) % 1 - 0.5, (v * 8) % 1 - 0.5), rivet = (Math.min(px, 1 - px) < 0.09 ? 1 : 0) * (1 - smooth(0.1, 0.16, rv));
    let r = lerp(0.16, 0.3, rust) + b * 0.06, g = lerp(0.19, 0.13, rust) + b * 0.03, bl = lerp(0.2, 0.05, rust);
    set(o, r, g, bl, (0.6 + 0.5 * b) * (1 - 0.7 * seam)); o.h = 0.5 + rust * 0.15 * b - seam * 0.4 + rivet * 0.5; o.ro = lerp(0.4, 0.92, rust);
  },
  barrel(u, v, o, n) {
    const a = n.fbm(u, v, 4, 5), chip = smooth(0.62, 0.7, n.fbm(u + 0.3, v + 0.3, 8, 4)), rib = 1 - smooth(0.0, 0.03, Math.min(Math.abs(v - 0.33), Math.abs(v - 0.66)));
    let r = 0.5, g = 0.05, b = 0.04;
    if (v > 0.42 && v < 0.58) { const s = ((u * 12 + v * 3) % 1) < 0.5; r = s ? 0.6 : 0.05; g = s ? 0.47 : 0.05; b = 0.04; }
    r = lerp(r, 0.2, chip); g = lerp(g, 0.11, chip); b = lerp(b, 0.07, chip);
    set(o, r, g, b, 0.55 + 0.5 * a); o.h = 0.5 + rib * 0.5 - chip * 0.1; o.ro = lerp(0.4, 0.85, chip);
  },
  skin(u, v, o, n) { // fahle, wächserne Haut: Poren, Totenflecken, wenige feine Adern, kleine verkrustete Stellen
    const a = n.fbm(u, v, 4, 5), b = n.fbm(u + 0.5, v + 0.2, 16, 3), pore = n.fbm(u + 0.21, v + 0.37, 48, 2), vein = 1 - smooth(0, 0.007, Math.abs(n.fbm(u + 0.7, v + 0.4, 5, 4) - 0.5));
    const bruise = smooth(0.56, 0.76, n.fbm(u + 0.33, v + 0.61, 3, 3)), sore = smooth(0.78, 0.86, n.fbm(u + 0.1, v + 0.9, 11, 3)), dirt = smooth(0.5, 0.8, n.fbm(u + 0.8, v + 0.05, 4, 4));
    let r = 0.62 + 0.08 * a, g = 0.585 + 0.075 * a, bl = 0.53 + 0.07 * a;
    r = lerp(r, 0.45, bruise * 0.45); g = lerp(g, 0.4, bruise * 0.45); bl = lerp(bl, 0.47, bruise * 0.45);
    const vv = vein * 0.3 * (0.4 + 0.6 * bruise); r = lerp(r, 0.3, vv); g = lerp(g, 0.27, vv); bl = lerp(bl, 0.36, vv);
    r = lerp(r, 0.33, dirt * 0.35); g = lerp(g, 0.28, dirt * 0.35); bl = lerp(bl, 0.22, dirt * 0.35);
    r = lerp(r, 0.31, sore * 0.85); g = lerp(g, 0.1, sore * 0.85); bl = lerp(bl, 0.09, sore * 0.85);
    set(o, r, g, bl, 0.86 + 0.2 * b + 0.1 * pore); o.h = 0.5 + b * 0.14 + (pore - 0.5) * 0.13 - sore * 0.06; o.ro = lerp(0.62, 0.5, sore) - bruise * 0.05 + (pore - 0.5) * 0.1;
  },
  cloth(u, v, o, n) {
    const weave = (Math.sin(u * 400) * Math.sin(v * 400)) * 0.5 + 0.5, a = n.fbm(u, v, 4, 5), blood = Math.max(smooth(0.52, 0.62, n.fbm(u + 0.3, v + 0.6, 4, 4)), smooth(0.6, 0.9, n.noise(u * 16, v * 2 + 1, 16, 2)) * smooth(0.45, 0.6, n.fbm(u + 0.6, v + 0.1, 2, 2)) * 0.8);
    let r = 0.6, g = 0.6, b = 0.56; r = lerp(r, 0.25, blood); g = lerp(g, 0.02, blood); b = lerp(b, 0.02, blood);
    const fold = n.noise(u * 5 + a * 1.5, v * 11 + a * 2, 64); // Falten
    set(o, r, g, b, (0.5 + 0.6 * a) * (0.96 + 0.04 * weave) * (0.86 + 0.28 * fold)); o.h = 0.5 + weave * 0.04 + a * 0.15 + (fold - 0.5) * 0.55; o.ro = lerp(0.95, 0.4, blood);
  },
  bark(u, v, o, n) {
    const ridge = Math.abs(n.noise(u * 16, v * 3, 16, 3) - 0.5) * 2, a = n.fbm(u, v, 8, 4);
    const c = 0.05 + 0.09 * ridge * (0.5 + a); set(o, c * 1.05, c * 0.9, c * 0.75); o.h = ridge * 0.8 + a * 0.2; o.ro = 0.95;
  },
};

// ---------- Fotomaterialien (CC0, Poly Haven): Farbe, Normalen und Rauheit aus Aufnahmen echter Oberflächen ----------
// Sie liegen als JPG in web/assets/tex (in der App eingebettet). Fehlt eine Datei, bleibt es bei der berechneten Textur.
const PHOTO = { sandstone: 'sandstone', cobble: 'cobble', facade: 'plaster', roof: 'rooftile', slate: 'slate', planks: 'planks', platanus: 'platanus', lawn: 'lawn',
  plaster: 'iplaster', tiles: 'tiles', ceiling: 'ceiling', brick: 'brick', concrete: 'concrete', panel: 'panel', labfloor: 'labfloor', labceil: 'labceil', ground: 'ground', rock: 'rock', stone: 'stone', wood: 'wood', rust: 'rust', bark: 'bark', asphalt: 'asphalt', gravel: 'gravel', sheet: 'sheet', shutter: 'shutter' };
const FALLBACK = { slate: 'roof', planks: 'wood', platanus: 'bark', lawn: 'ground', asphalt: 'concrete', gravel: 'ground', sheet: 'panel', shutter: 'rust' };
const photos = new Map(), users = new Map(); let photoP = null;
const loadImg = (name) => new Promise((res) => { try { const emb = globalThis.__ASSETS && globalThis.__ASSETS['tex/' + name], im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = emb ? 'data:image/jpeg;base64,' + emb : new URL(`../assets/tex/${name}.jpg`, import.meta.url).href; } catch (e) { res(null); } });
// Für die Stufen Hoch und Ultra: Farbe und Normalen der großen Flächen in doppelter Auflösung (2048 Pixel) und Höhenkarten für die Relieftiefe
const HIRES = ['sandstone', 'cobble', 'plaster', 'iplaster', 'brick', 'concrete', 'tiles', 'ground'];
const HEIGHT = { sandstone: 0.012, cobble: 0.022, brick: 0.012, stone: 0.014, rock: 0.028 }; // Relieftiefe als Anteil einer Kachel
const wantHi = () => !!(G.q && G.q.hires && (!G.touch || G.q.name === 'ultra'));
const fetchAll = (names) => Promise.all(names.map(async n => { if (photos.has(n)) return; const im = await loadImg(n); if (im) photos.set(n, im); }));
// Schon gebaute Werkstoffe auf den Stand der geladenen Bilder und der gewählten Bildqualität bringen
function refreshPhotos() {
  for (const [name, list] of users) { if (!photos.has(PHOTO[name] + '_d')) continue; const old = cache.get(name); cache.delete(name); const t = texSet(name);
    for (const m of list) { m.map = t.map; m.normalMap = t.normalMap; m.roughnessMap = t.roughnessMap; setPar(m, name); m.needsUpdate = true; }
    if (old) for (const k of ['map', 'normalMap', 'roughnessMap']) if (old[k] && old[k] !== t[k]) old[k].dispose(); }
}
let hiP = null;
export function loadPhotos() {
  if (!photoP) photoP = fetchAll([...new Set(Object.values(PHOTO))].flatMap(n => [n + '_d', n + '_n', n + '_r']).concat(['sky_day', 'sky_dusk', 'fx_flame', 'fx_flame2', 'fx_boom', 'fx_smoke'], Object.keys(HEIGHT).map(n => n + '_h'))).then(refreshPhotos);
  if (wantHi() && !hiP) hiP = photoP.then(() => fetchAll(HIRES.flatMap(n => [n + '_d2', n + '_n2']))).then(refreshPhotos);
  return wantHi() ? hiP : photoP;
}
// Nach einem Wechsel der Bildqualität: fehlende Bilder nachladen, Texturen in passender Auflösung neu anlegen
export function syncPhotos() { if (!photoP) return; for (const t of heights.values()) t.dispose(); heights.clear(); if (wantHi() && !hiP) loadPhotos(); else photoP.then(refreshPhotos); }
export const photoCount = () => photos.size;
function photoTex(name, srgb) {
  let im = (wantHi() && photos.get(name + '2')) || photos.get(name); if (!im) return null;
  if (G.q && G.q.name === 'low' && im.width > 512) { const cv = document.createElement('canvas'); cv.width = cv.height = 512; cv.getContext('2d').drawImage(im, 0, 0, 512, 512); im = cv; } // sparsame Stufe: halbe Auflösung
  const t = new THREE.Texture(im); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = G.q ? G.q.aniso : 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
// Relieftiefe (Parallaxe): Der Shader tastet eine Höhenkarte entlang des Blickstrahls ab und verschiebt die Texturen so, dass Fugen wirklich tiefer
// liegen und Steine einander verdecken. Nur auf Hoch und Ultra, und nur in der Nähe (blendet zwischen 7 und 12 m aus).
const heights = new Map();
function heightTex(name) { if (heights.has(name)) return heights.get(name); const im = photos.get(name + '_h'); if (!im) return null; const t = new THREE.Texture(im); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; heights.set(name, t); return t; }
const PAR_PARS = `
#ifdef USE_PAR
uniform sampler2D uHeight; uniform float uPar;
vec2 parOffset() {
  vec3 N = normalize(vNormal), V = normalize(vViewPosition); float nv = dot(V, N); if (nv <= 0.02) return vec2(0.0);
  float fade = clamp(1.0 - (length(vViewPosition) - 7.0) / 5.0, 0.0, 1.0); if (fade <= 0.0) return vec2(0.0);
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vMapUv), s1 = dFdy(vMapUv);
  vec3 q1p = cross(q1, N), q0p = cross(N, q0), T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
  float det = max(dot(T, T), dot(B, B)); if (det == 0.0) return vec2(0.0); float sc = inversesqrt(det); T *= sc; B *= sc;
  vec2 dir = vec2(dot(V, T), dot(V, B)) / max(nv, 0.32) * uPar * fade; // Verschiebung bei voller Tiefe
  float lod = clamp(log2(max(length(s0), length(s1)) * 512.0), 0.0, 6.0);
  const int STEPS = 12; float layer = 1.0 / float(STEPS), d = 0.0, h = 1.0 - textureLod(uHeight, vMapUv, lod).r, ph = h; vec2 duv = -dir * layer, uv = vMapUv;
  for (int i = 0; i < STEPS; i++) { if (d >= h) break; uv += duv; d += layer; ph = h; h = 1.0 - textureLod(uHeight, uv, lod).r; }
  float after = d - h, before = ph - (d - layer); uv -= duv * clamp(after / (after + before + 1e-5), 0.0, 1.0);
  return uv - vMapUv;
}
#endif
`;
function parallax(sh, m) {
  const C = THREE.ShaderChunk; Object.assign(sh.uniforms, m.userData.par);
  sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + PAR_PARS)
    .replace('#include <map_fragment>', '#ifdef USE_PAR\n\tvec2 pOff = parOffset();\n#else\n\tvec2 pOff = vec2( 0.0 );\n#endif\n' + C.map_fragment.replace(/vMapUv/g, '( vMapUv + pOff )'))
    .replace('#include <roughnessmap_fragment>', C.roughnessmap_fragment.replace(/vRoughnessMapUv/g, '( vRoughnessMapUv + pOff )'))
    .replace('#include <normal_fragment_maps>', C.normal_fragment_maps.replace(/vNormalMapUv/g, '( vNormalMapUv + pOff )'));
}
function setPar(m, name) {
  if (!m.userData.par) return; const h = G.q && G.q.parallax ? heightTex(PHOTO[name]) : null;
  if (h) { m.userData.par.uHeight.value = h; if (m.defines.USE_PAR === undefined) { m.defines.USE_PAR = ''; m.needsUpdate = true; } } else if (m.defines.USE_PAR !== undefined) { delete m.defines.USE_PAR; m.needsUpdate = true; }
}
// Himmelsaufnahme (Rundumbild, oberer Teil) für die Kuppel der Außenkapitel
// Bildfolgen für Flammen und Explosionen (Raster aus Einzelbildern): ohne Verkleinerungsstufen, damit Nachbarbilder nicht ineinanderlaufen
export function fxTex(name) { const im = photos.get(name); if (!im) return null; const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
export const fxImg = (name) => photos.get(name) || null;
export function skyTex(name) { const im = photos.get(name); if (!im) return null; const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }

const cache = new Map();
export function texSet(name) {
  if (cache.has(name)) return cache.get(name);
  if (PHOTO[name] && photos.has(PHOTO[name] + '_d')) { const p = PHOTO[name], t = { map: photoTex(p + '_d', true), normalMap: photoTex(p + '_n', false), roughnessMap: photoTex(p + '_r', false) }; cache.set(name, t); return t; }
  const big = G.q && G.q.texBig && ['plaster', 'tiles', 'brick', 'concrete', 'panel', 'labfloor', 'ground', 'rock', 'stone', 'cobble', 'facade', 'sandstone'].includes(name);
  const size = big ? 1024 : (G.q ? G.q.tex : 512);
  const t = build(size, 1000 + name.length * 77 + name.charCodeAt(0) * 13, DEFS[name] || DEFS[FALLBACK[name]], name === 'skin' || name === 'cloth' ? 1.5 : 2.4);
  cache.set(name, t); return t;
}
// Flächenleben: große Flächen wirken in echt nie gleichmäßig. Jede Wand-, Boden- und Deckenfläche bekommt im Weltraster
// weiche Helligkeitsflecken, wechselnden Glanz und – an Wänden – einen Schmutzrand über dem Boden. Klinikwände tragen
// zusätzlich den zweifarbigen Anstrich alter Krankenhäuser: unten glänzende Ölfarbe, darüber Kalkputz, dazwischen ein Strich.
//   v Stärke der Flecken, s Maßstab (1/m), g Schmutzrand, dado [r, g, b, Höhe in m]
const SURF = { asphalt: { v: 0.2, s: 0.22, g: 0.25 }, gravel: { v: 0.2, s: 0.1 }, cobble: { v: 0.2, s: 0.1 }, ground: { v: 0.24, s: 0.14 }, lawn: { v: 0.2, s: 0.16 }, concrete: { v: 0.2, s: 0.32, g: 0.3 }, tiles: { v: 0.13, s: 0.36 }, labfloor: { v: 0.1, s: 0.3 },
  plaster: { v: 0.15, s: 0.55, g: 0.45, dado: [0.6, 0.71, 0.62, 1.32] }, brick: { v: 0.16, s: 0.4, g: 0.35 }, panel: { v: 0.08, s: 0.45, g: 0.25 }, ceiling: { v: 0.16, s: 0.45 }, labceil: { v: 0.07, s: 0.4 },
  rock: { v: 0.16, s: 0.25, g: 0.25 }, stone: { v: 0.15, s: 0.3, g: 0.3 }, facade: { v: 0.1, s: 0.22, g: 0.35 }, sandstone: { v: 0.12, s: 0.26, g: 0.3 } };
const SURF_PARS = `
varying vec3 vWPos; varying vec3 vWN; uniform vec3 uSurf; uniform vec4 uDado; uniform sampler2D uSurfTex;
`;
const SURF_MAP = `
	float sWall = 1.0 - smoothstep(0.35, 0.75, abs(vWN.y)); vec2 sUv = mix(vWPos.xz, vec2(vWPos.x + vWPos.z, vWPos.y), sWall) * uSurf.y;
	vec4 sA = texture2D(uSurfTex, sUv * 0.125), sB = texture2D(uSurfTex, sUv * 0.029 + 0.37);
	float sN = sA.r * 0.62 + sB.g * 0.38, sRough = mix(0.84, 1.1, sA.b);
	diffuseColor.rgb *= 1.0 + (sN - 0.5) * 2.0 * uSurf.x;
	diffuseColor.rgb *= 1.0 - 0.55 * sWall * uSurf.z * smoothstep(1.0, 0.0, vWPos.y) * (0.4 + 0.95 * sB.a);
	if (uDado.w > 0.0 && sWall > 0.5) { float dl = vWPos.y - uDado.w; if (dl < 0.0) { diffuseColor.rgb *= uDado.rgb; sRough *= 0.6; } diffuseColor.rgb *= 1.0 - 0.45 * (1.0 - smoothstep(0.012, 0.03, abs(dl - 0.02))); }
`;
// Kachelbares Rauschen in vier unabhängigen Kanälen (zwei Oktaven), einmal berechnet
let surfTex = null;
function surfNoise() {
  if (surfTex) return surfTex; const N = 256, d = new Uint8Array(N * N * 4);
  const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const vn = (x, y, P, s) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = (a) => ((a % P) + P) % P; const a = hash(w(xi), w(yi), s), b = hash(w(xi + 1), w(yi), s), c = hash(w(xi), w(yi + 1), s), e = hash(w(xi + 1), w(yi + 1), s); return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let ch = 0; ch < 4; ch++) { const v = vn(x / 32, y / 32, 8, ch * 7 + 1) * 0.6 + vn(x / 12.8, y / 12.8, 20, ch * 7 + 3) * 0.28 + vn(x / 5.12, y / 5.12, 50, ch * 7 + 5) * 0.12; d[(y * N + x) * 4 + ch] = Math.round(255 * Math.max(0, Math.min(1, (v - 0.5) * 1.7 + 0.5))); }
  surfTex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); surfTex.wrapS = surfTex.wrapT = THREE.RepeatWrapping; surfTex.magFilter = THREE.LinearFilter; surfTex.minFilter = THREE.LinearMipmapLinearFilter; surfTex.generateMipmaps = true; surfTex.needsUpdate = true; return surfTex;
}
function surface(sh, m) {
  Object.assign(sh.uniforms, m.userData.surf);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN;')
    .replace('#include <project_vertex>', '#include <project_vertex>\n\t{ vec4 sP = vec4( transformed, 1.0 ); vec3 sNrm = objectNormal;\n#ifdef USE_INSTANCING\n\tsP = instanceMatrix * sP; sNrm = mat3( instanceMatrix ) * sNrm;\n#endif\n\tvWPos = ( modelMatrix * sP ).xyz; vWN = normalize( mat3( modelMatrix ) * sNrm ); }');
  sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + SURF_PARS)
    .replace('#include <map_fragment>', '#include <map_fragment>\n' + SURF_MAP).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = clamp( roughnessFactor * sRough, 0.04, 1.0 );');
}
const matCache = new Map();
export function mat(name, opts = {}) {
  const key = name + JSON.stringify(opts);
  if (matCache.has(key)) return matCache.get(key);
  const t = texSet(name);
  const m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 1, metalness: 0, ...opts });
  if (PHOTO[name]) { if (!users.has(name)) users.set(name, []); users.get(name).push(m); }
  const sf = !opts.transparent && SURF[name]; if (sf) m.userData.surf = { uSurf: { value: new THREE.Vector3(sf.v, sf.s, sf.g || 0) }, uDado: { value: new THREE.Vector4(...(sf.dado || [1, 1, 1, 0])) }, uSurfTex: { value: surfNoise() } };
  const par = HEIGHT[PHOTO[name]] && !opts.transparent; if (par) m.userData.par = { uHeight: { value: null }, uPar: { value: HEIGHT[PHOTO[name]] } };
  if (sf || par) { m.onBeforeCompile = (sh) => { if (sf) surface(sh, m); if (par) parallax(sh, m); }; m.customProgramCacheKey = () => (sf ? 's' : '') + (par ? 'p' : ''); if (par) setPar(m, name); }
  matCache.set(key, m); return m;
}

// ---------- Sprites und Decals (Canvas 2D) ----------
function canvasTex(size, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
const sprites = {};
export function sprite(name) {
  if (sprites[name]) return sprites[name];
  const R = mulberry32(name.length * 991 + name.charCodeAt(name.length - 1));
  let t;
  // Feuerball: viele überlagerte Glutnester mit ausgefranstem Rand statt einer glatten Scheibe
  if (name === 'fireball') t = canvasTex(256, (c, s) => {
    const h = s / 2; c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 70; i++) { const a = R() * 6.283, d = Math.pow(R(), 0.7) * h * 0.62, x = h + Math.cos(a) * d, y = h + Math.sin(a) * d, r = (0.1 + R() * 0.22) * s * (1 - d / h * 0.6), g = c.createRadialGradient(x, y, 0, x, y, r), k = 0.1 + R() * 0.16;
      g.addColorStop(0, `rgba(255,${200 + Math.floor(R() * 55)},${120 + Math.floor(R() * 90)},${k})`); g.addColorStop(0.5, `rgba(255,${110 + Math.floor(R() * 60)},30,${k * 0.6})`); g.addColorStop(1, 'rgba(120,20,0,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }
    c.globalCompositeOperation = 'destination-in'; const m = c.createRadialGradient(h, h, h * 0.3, h, h, h); m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(0.75, 'rgba(0,0,0,0.7)'); m.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = m; c.fillRect(0, 0, s, s);
  });
  // Druckwelle am Boden: weicher Ring
  if (name === 'ring') t = canvasTex(256, (c, s) => {
    const h = s / 2, g = c.createRadialGradient(h, h, h * 0.55, h, h, h); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,255,255,0.18)'); g.addColorStop(0.88, 'rgba(255,255,255,0.9)'); g.addColorStop(0.95, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, s, s);
  });
  // Einschuss in Blech: schwarzes Loch, blanker Rand, abgeplatzter Lack
  if (name === 'holem') t = canvasTex(64, (c, s) => {
    const h = s / 2, g = c.createRadialGradient(h, h, 2, h, h, h); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.2, 'rgba(0,0,0,1)'); g.addColorStop(0.26, 'rgba(215,218,222,0.95)'); g.addColorStop(0.36, 'rgba(120,124,128,0.8)'); g.addColorStop(0.52, 'rgba(40,40,42,0.35)'); g.addColorStop(1, 'rgba(30,30,32,0)');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 9; i++) { const a = R() * 6.28, l = 9 + R() * 9; c.fillStyle = `rgba(${150 + R() * 70 | 0},${150 + R() * 70 | 0},${155 + R() * 70 | 0},${0.5 + R() * 0.4})`; c.beginPath(); c.arc(h + Math.cos(a) * l, h + Math.sin(a) * l, 0.8 + R() * 2, 0, 6.28); c.fill(); }
    c.fillStyle = 'rgba(0,0,0,1)'; c.beginPath(); c.arc(h, h, 6.5, 0, 6.28); c.fill();
  });
  // Einschuss in Glas: kleines Loch, milchiger Hof, lange Sprünge
  if (name === 'crack') t = canvasTex(128, (c, s) => {
    const h = s / 2, g = c.createRadialGradient(h, h, 2, h, h, h * 0.42); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.2, 'rgba(235,240,244,0.85)'); g.addColorStop(0.55, 'rgba(225,232,238,0.3)'); g.addColorStop(1, 'rgba(225,232,238,0)');
    c.fillStyle = g; c.fillRect(0, 0, s, s); c.lineCap = 'round';
    for (let i = 0; i < 13; i++) { let a = i / 13 * 6.28 + R() * 0.35, x = h, y = h, l = 0; const L = 26 + R() * 36; c.strokeStyle = `rgba(240,245,250,${0.55 + R() * 0.4})`; c.lineWidth = 0.6 + R() * 0.8; c.beginPath(); c.moveTo(x, y); while (l < L) { const st = 5 + R() * 8; a += (R() - 0.5) * 0.5; x += Math.cos(a) * st; y += Math.sin(a) * st; l += st; c.lineTo(x, y); } c.stroke(); }
    for (let k = 0; k < 2; k++) { c.strokeStyle = 'rgba(240,245,250,0.35)'; c.lineWidth = 0.6; c.beginPath(); const rr = 12 + k * 13 + R() * 4; for (let i = 0; i <= 14; i++) { const a = i / 14 * 6.28, q = rr * (0.85 + R() * 0.3); i ? c.lineTo(h + Math.cos(a) * q, h + Math.sin(a) * q) : c.moveTo(h + Math.cos(a) * q, h + Math.sin(a) * q); } c.stroke(); }
    c.fillStyle = 'rgba(0,0,0,1)'; c.beginPath(); c.arc(h, h, 4, 0, 6.28); c.fill();
  });
  if (name === 'hole') t = canvasTex(64, (c, s) => {
    const g = c.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s / 2); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.25, 'rgba(8,7,6,0.95)'); g.addColorStop(0.5, 'rgba(30,28,25,0.5)'); g.addColorStop(1, 'rgba(40,38,35,0)');
    c.fillStyle = g; c.fillRect(0, 0, s, s); c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 1;
    for (let i = 0; i < 7; i++) { const a = R() * 6.28, l = 10 + R() * 18; c.beginPath(); c.moveTo(s / 2, s / 2); c.lineTo(s / 2 + Math.cos(a) * l, s / 2 + Math.sin(a) * l); c.stroke(); }
  });
  else if (name.startsWith('blood')) t = canvasTex(256, (c, s) => {
    for (let i = 0; i < 46; i++) {
      const a = R() * 6.28, d = Math.pow(R(), 1.6) * s * 0.42, r = (1 - d / (s * 0.5)) * (6 + R() * 26) + 1.5;
      c.fillStyle = `rgba(${70 + R() * 50 | 0},${R() * 6 | 0},${R() * 6 | 0},${0.75 + R() * 0.25})`;
      c.beginPath(); c.ellipse(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, r, r * (0.5 + R() * 0.6), a, 0, 6.29); c.fill();
    }
    c.fillStyle = 'rgba(40,0,0,0.6)'; c.beginPath(); c.arc(s / 2, s / 2, s * 0.13, 0, 6.29); c.fill();
  });
  else if (name === 'scorch') t = canvasTex(256, (c, s) => {
    const g = c.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2); g.addColorStop(0, 'rgba(0,0,0,0.95)'); g.addColorStop(0.5, 'rgba(5,4,3,0.7)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 30; i++) { const a = R() * 6.28, d = R() * s * 0.45; c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.arc(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, 4 + R() * 14, 0, 6.29); c.fill(); }
  });
  else if (name === 'acid') t = canvasTex(128, (c, s) => {
    for (let i = 0; i < 26; i++) { const a = R() * 6.28, d = Math.pow(R(), 1.5) * s * 0.4, r = 3 + R() * 14; c.fillStyle = `rgba(${90 + R() * 60 | 0},${160 + R() * 60 | 0},20,${0.6 + R() * 0.3})`; c.beginPath(); c.arc(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, r, 0, 6.29); c.fill(); }
  });
  else if (name === 'flash') t = canvasTex(256, (c, s) => {
    c.translate(s / 2, s / 2);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, s / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.15, 'rgba(255,235,170,0.95)'); g.addColorStop(0.4, 'rgba(255,150,40,0.45)'); g.addColorStop(1, 'rgba(255,80,0,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, s / 2, 0, 6.29); c.fill();
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28 + R() * 0.5, l = s * (0.3 + R() * 0.2), w = 9 + R() * 12; c.save(); c.rotate(a); const gg = c.createLinearGradient(0, 0, l, 0); gg.addColorStop(0, 'rgba(255,240,200,0.95)'); gg.addColorStop(1, 'rgba(255,120,20,0)'); c.fillStyle = gg; c.beginPath(); c.moveTo(0, -w); c.lineTo(l, 0); c.lineTo(0, w); c.fill(); c.restore(); }
  });
  else if (name === 'cookie') t = canvasTex(256, (c, s) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, s, s);
    const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, '#fff'); g.addColorStop(0.22, '#f4f0e4'); g.addColorStop(0.3, '#b9b4a6'); g.addColorStop(0.62, '#8d897c'); g.addColorStop(0.72, '#a9a496'); g.addColorStop(0.86, '#3c3a34'); g.addColorStop(1, '#000');
    c.fillStyle = g; c.beginPath(); c.arc(s / 2, s / 2, s / 2, 0, 6.29); c.fill();
    c.globalAlpha = 0.07; c.fillStyle = '#000'; for (let i = 0; i < 40; i++) { c.beginPath(); c.arc(R() * s, R() * s, 2 + R() * 9, 0, 6.29); c.fill(); }
  });
  else if (name === 'glow') t = canvasTex(64, (c, s) => {
    const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.4)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, s, s);
  });
  sprites[name] = t; return t;
}
