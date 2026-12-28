// Baut aus den Kartendaten die 3D-Welt: Geometrie, Türen, Requisiten, Lampen, Pickups.
// Stellt außerdem Kollision, Strahltests und das Wegfeld für die Gegner bereit.
import * as THREE from 'three';
import { G, CELL, rand, pick, clamp, smooth, PIT, beacon } from './state.js';
import { mat, sprite, skyTex } from './textures.js';
import { FX } from './fx.js';
import { Grenades, GRENADE, grenadeMesh } from './grenade.js';
import { Audio } from './audio.js';
import { dress, carEnv } from './dressing.js';
import { buildReflection } from './reflect.js';
import { prop, hasProp, propSize } from './props.js';
import { Tasks } from './tasks.js';

const THEMES = {
  sanatorium: { H: 3.4, floorRep: 2, wall: 'plaster', wall2: 'plaster', floor: 'tiles', ceil: 'ceiling', door: 'wood', fog: 0x06080a, fogD: 0.052, hemi: [0x6f7c8c, 0x2a231c, 1.1], lamp: 0xffc58a, lampI: 34, env: 0.12, pAmb: 0.2, reverb: [2.4, 0.3], step: 'tile' },
  sewer:      { H: 3.2, wallRep: 2, ceilRep: 2, wall: 'brick', wall2: 'brick', floor: 'concrete', ceil: 'brick', door: 'rust', fog: 0x070d09, fogD: 0.06, hemi: [0x5a7a64, 0x1a2016, 1.0], lamp: 0xd6e89a, lampI: 30, env: 0.22, pAmb: 0.2, reverb: [3.6, 0.22], step: 'concrete', pipes: true },
  lab:        { H: 3.2, floorRep: 3, wall: 'panel', wall2: 'panel', floor: 'labfloor', ceil: 'labceil', door: 'rust', fog: 0x080a0e, fogD: 0.04, hemi: [0x8292ac, 0x22252c, 1.2], lamp: 0xcfe2ff, lampI: 40, env: 0.25, pAmb: 0.3, reverb: [1.6, 0.5], step: 'metal', pipes: true, metal: 0.3 },
  forest:     { H: 7, wall: 'rock', wall2: 'stone', floor: 'ground', ceil: null, door: 'rust', fog: 0x0a0f15, fogD: 0.043, hemi: [0x5a6e94, 0x1c2216, 1.7], lamp: 0xffb060, lampI: 46, env: 0.1, pAmb: 0.3, reverb: [1.2, 0.5], step: 'dirt', moon: true, rain: true },
  city:       { H: 10.5, sight: 26, wall: 'facade', wall2: 'sandstone', floor: 'cobble', ceil: null, door: 'planks', floorRep: 2, fog: 0x0b1018, fogD: 0.03, hemi: [0x6a7ea6, 0x231d18, 1.9], lamp: 0xffc070, lampI: 62, env: 0.16, pAmb: 0.32, reverb: [1.7, 0.42], step: 'concrete', moon: true, rain: true, city: true, post: 3.7,
    // Tageszeit wählbar: Tag mit Sonne und Wolken, Abenddämmerung mit tiefer Sonne und brennenden Laternen, Regennacht
    tod: {
      day:  { fog: 0xaebdcc, fogD: 0.0065, hemi: [0xbdd3f4, 0x7c7468, 1.05], env: 0.55, pAmb: 0.95, lampI: 0, rain: false, day: true, sunDir: [0.42, 0.741, 0.524], sunCol: 0xfff0da, sunI: 2.9, reverb: [1.4, 0.3],
              sky: { top: 0x2a68bd, hor: 0xb7cde4, sun: 0xfff3dc, cloud: 0xffffff, shade: 0x93a0b2, ground: 0x6a665e, cov: 0.5, I: 1, tex: 'sky_day', sunU: 0.5957, texI: 1.35 } },
      dusk: { fog: 0x4b4658, fogD: 0.013, hemi: [0x7480b4, 0x3c2e28, 0.85], env: 0.32, pAmb: 0.5, lampI: 44, rain: false, dusk: true, sunDir: [-0.78, 0.13, 0.6], sunCol: 0xffa060, sunI: 1.7, reverb: [1.5, 0.34],
              sky: { top: 0x1c2a5a, hor: 0xe2874e, sun: 0xff8438, cloud: 0xe08f66, shade: 0x3c3654, ground: 0x2c2826, cov: 0.56, I: 0.8, tex: 'sky_dusk', sunU: 0.6562, texI: 0.62 } },
      night: {},
    } },
};
// Anstrich der Altstadthäuser: je zwei Felder Hausbreite ein Farbton
const HOUSE = [[1, 0.9, 0.7], [0.95, 0.78, 0.7], [0.82, 0.9, 0.8], [0.8, 0.86, 0.95], [1, 0.97, 0.9], [0.9, 0.82, 0.62], [0.75, 0.75, 0.74]];
const AMMO = { a: ['pistol', 15, 'Pistolenmunition 9 mm'], h: ['shotgun', 6, 'Schrotpatronen Kal. 12'], m: ['smg', 30, 'MP-Munition 9 mm'], f: ['rifle', 30, 'Gewehrmunition 5,56 mm'], g: ['magnum', 6, 'Magnum-Patronen .44'] };
const GUNS = { S: 'shotgun', M: 'smg', A: 'rifle', X: 'magnum' };
const MARK = new THREE.Vector3();
const KEYNAME = { x: 'Rote Schlüsselkarte', y: 'Blaue Schlüsselkarte' }, KEYCOL = { x: 0xff2a1a, y: 0x2a7bff };
const isWallCh = (ch) => ch === '#' || ch === '%';

function acc() { return { pos: [], nor: [], uv: [], col: [], idx: [] }; }
function quad(a, P, n, UV, C) {
  const b = a.pos.length / 3;
  for (let i = 0; i < 4; i++) { a.pos.push(P[i][0], P[i][1], P[i][2]); a.nor.push(n[0], n[1], n[2]); a.uv.push(UV[i][0], UV[i][1]); const c = C[i]; if (c.length) a.col.push(c[0], c[1], c[2]); else a.col.push(c, c, c); }
  a.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
}
function toMesh(a, material) {
  if (!a.pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(a.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(a.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(a.col, 3)); g.setIndex(a.idx);
  const m = new THREE.Mesh(g, material); m.receiveShadow = true; return m;
}
// Genaue Trefferprüfung für Schüsse: Fahrzeuge gegen ihre echte Karosserie, Kisten gegen gedrehte Quader
const RC = new THREE.Raycaster(), RM = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), RH = [], RN = new THREE.Vector3();
function carRay(car, o, d, best) {
  RC.set(o, d); RC.near = 0; RC.far = best; RM.matrixWorld.copy(car.M); let hit = null;
  for (let i = 0; i < 2; i++) { const g = car.rg[i]; if (!g) continue; RM.geometry = g; RH.length = 0; RM.raycast(RC, RH); for (const h of RH) if (h.distance > 1e-4 && (!hit || h.distance < hit.distance)) { hit = h; hit.glass = !!i; } }
  if (hit) { RN.copy(hit.face.normal).transformDirection(car.M); if (RN.dot(d) > 0) RN.negate(); }
  return hit;
}
function rayOBB(o, d, b, best, N) { // b: { x, z, y0, y1, h, c, s } – Quader mit halber Kantenlänge h, um die Hochachse gedreht
  const ox = o.x - b.x, oz = o.z - b.z, lo = [b.c * ox - b.s * oz, o.y, b.s * ox + b.c * oz], ld = [b.c * d.x - b.s * d.z, d.y, b.s * d.x + b.c * d.z], mn = [-b.h, b.y0, -b.h], mx = [b.h, b.y1, b.h];
  let t0 = 0, t1 = best, ax = -1, sg = 0;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(ld[i]) < 1e-8) { if (lo[i] < mn[i] || lo[i] > mx[i]) return -1; continue; }
    let a = (mn[i] - lo[i]) / ld[i], c = (mx[i] - lo[i]) / ld[i], s = -1; if (a > c) { const k = a; a = c; c = k; s = 1; }
    if (a > t0) { t0 = a; ax = i; sg = s; } if (c < t1) t1 = c; if (t0 > t1) return -1;
  }
  if (ax < 0) return -1; const n = [0, 0, 0]; n[ax] = sg; N.x = b.c * n[0] + b.s * n[2]; N.y = n[1]; N.z = -b.s * n[0] + b.c * n[2]; return t0;
}
const BN = { x: 0, y: 0, z: 0 };
function rayBox(o, d, b) {
  let t0 = 0, t1 = 1e9;
  for (const ax of ['x', 'y', 'z']) {
    const lo = b['min' + ax], hi = b['max' + ax];
    if (Math.abs(d[ax]) < 1e-8) { if (o[ax] < lo || o[ax] > hi) return null; continue; }
    let a = (lo - o[ax]) / d[ax], c = (hi - o[ax]) / d[ax]; if (a > c) { const s = a; a = c; c = s; }
    if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) return null;
  }
  return t0;
}

// Gescannter Baum, drei Arten. Aus der Nähe die dichte Krone, dahinter die leichteren (16 Bäume kosten so rund ein Fünftel der Dreiecke)
const TREES = [['p_tree', 'p_tree2', 'p_tree3'], ['p_treeb', 'p_treeb2'], ['p_tree', 'p_tree2', 'p_tree3'], ['p_treec', 'p_treec2']];
function treeLod(kind, h, sort) {
  let names = TREES[sort % TREES.length].filter(hasProp); if (kind !== 'p_tree' && names.length > 1) names = names.slice(1); if (!names.length) names = [kind];
  if (names.length < 2) return prop(names[0], { h });
  const lod = new THREE.LOD(), dist = names.length > 2 ? [0, 26, 70] : [0, 30]; names.forEach((n, i) => lod.addLevel(prop(n, { h }), dist[i])); return lod;
}
// Lichtkegel unter Lampen: ein offener Kegel, der zum Rand und nach unten hin ausblendet
let CONE = null;
const coneGeo = () => CONE || (CONE = new THREE.CylinderGeometry(0.1, 1.9, 1, 24, 1, true));
function coneMat(color, fogD) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uI: { value: 0.2 }, uFogD: { value: fogD } },
    vertexShader: 'uniform float uFogD; varying vec3 vN; varying vec3 vV; varying float vH; varying float vFog; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; vH = uv.y; vFog = exp(-uFogD * uFogD * dot(mv.xyz, mv.xyz)); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uI; varying vec3 vN; varying vec3 vV; varying float vH; varying float vFog; void main(){ float f = abs(dot(normalize(vN), normalize(vV))); float a = f * f * pow(clamp(vH, 0.0, 1.0), 1.5) * uI * vFog * smoothstep(0.25, 1.6, length(vV)); gl_FragColor = vec4(uColor * a, 1.0); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

// Höchstes Hindernis, auf das ein Sprung führt (Scheitelhöhe des Sprungs 1,08 m plus Griffhöhe); Autos, Regale und Bäume bleiben Hindernisse
const JUMP_H = 1.15;
export class Level {
  constructor(def) {
    this.def = def; const tb = THEMES[def.theme]; this.tod = tb.tod ? (tb.tod[G.settings.tod] ? G.settings.tod : 'day') : null; this.theme = this.tod ? { ...tb, ...tb.tod[this.tod], tod: this.tod } : tb; if (def.over) this.theme = { ...this.theme, ...def.over }; this.gk = def.ground || null; this.H = this.theme.H; this.HOUSE = HOUSE;
    this.map = def.map.map(r => r.split('')); this.h = this.map.length; this.w = this.map[0].length;
    this.initGeo();
    this.doors = []; this.props = []; this.pickups = []; this.lamps = []; this.notes = []; this.spawns = {}; this.queue = []; this.boom = []; this.cars = [];
    this.flow = new Int16Array(this.w * this.h).fill(-1); this.flowCell = -1; this.flowDirty = true; this.flowT = 0;
    this.group = new THREE.Group(); this.objective = def.objectives.start; this.exit = null; this.bossAlive = false; this.start = { x: 0, z: 0 };
    this.fired = new Set(); this.denyT = 0; this.lightning = rand(5, 12); this.flashT = 0; this.pool = []; this.geos = [];
    this.build();
  }
  ch(c, r) { return (r < 0 || c < 0 || r >= this.h || c >= this.w) ? '#' : this.map[r][c]; }
  isWall(c, r) { return isWallCh(this.ch(c, r)); }
  isPit(c, r) { return this.ch(c, r) === '~'; }                                   // Schlossgraben: offen für Blick und Kugeln, aber nicht begehbar
  blocked(c, r) { const ch = this.ch(c, r); return isWallCh(ch) || ch === '~'; }
  navBlocked(c, r) { return this.blocked(c, r) || (!!this.gin && this.gin[r * this.w + c] === 1); } // Wegsuche: auch Felder, deren Mitte in einem Haus liegt
  solidWorld(x, z) { return this.navBlocked(Math.floor(x / CELL), Math.floor(z / CELL)); }
  // Trittgeräusch nach Bodenart (Werksgelände): auf Gras und Schotter klingt es nach Erde
  stepAt(x, z) { const row = this.gk && this.gk[Math.floor(z / CELL)], k = row ? row[Math.floor(x / CELL)] : ''; return k === 'g' || k === 'y' ? 'dirt' : this.theme.step; }
  // Vermessene Gebäude (Kapitel 1): Kollision an den echten Grundrisskanten statt an Rasterfeldern
  initGeo() {
    const g = this.def.geo; if (!g) return; const W = this.w, n = W * this.h, E = this.gEd = [], gE = this.gE = new Array(n), gin = this.gin = new Uint8Array(n);
    const reg = (x, z, id) => { const c = Math.floor(x / CELL), r = Math.floor(z / CELL); if (c < 0 || r < 0 || c >= W || r >= this.h) return; const ci = r * W + c, l = gE[ci] || (gE[ci] = []); if (l[l.length - 1] !== id) l.push(id); };
    for (const b of g.b) for (const f of b.f) {
      const m = f.length / 2; let ax = 1e9, az = 1e9, bx = -1e9, bz = -1e9;
      for (let i = 0; i < m; i++) { const x0 = f[2 * i], z0 = f[2 * i + 1], j = (i + 1) % m, x1 = f[2 * j], z1 = f[2 * j + 1], id = E.length / 5; E.push(x0, z0, x1, z1, b.t); ax = Math.min(ax, x0); az = Math.min(az, z0); bx = Math.max(bx, x0); bz = Math.max(bz, z0);
        const st = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.8)); for (let k = 0; k <= st; k++) { const x = x0 + (x1 - x0) * k / st, z = z0 + (z1 - z0) * k / st; for (const ox of [-0.7, 0.7]) for (const oz of [-0.7, 0.7]) reg(x + ox, z + oz, id); } }
      for (let r = Math.max(0, Math.floor(az / CELL)); r <= Math.min(this.h - 1, Math.floor(bz / CELL)); r++) for (let c = Math.max(0, Math.floor(ax / CELL)); c <= Math.min(W - 1, Math.floor(bx / CELL)); c++) {
        const x = (c + 0.5) * CELL, z = (r + 0.5) * CELL; let ins = false; for (let i = 0, j = m - 1; i < m; j = i++) { const xi = f[2 * i], zi = f[2 * i + 1], xj = f[2 * j], zj = f[2 * j + 1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins; } if (ins) gin[r * W + c] = 1; }
    }
  }
  geoCircle(ci, x, z, r) { const l = this.gE[ci]; if (!l) return this.gin[ci] === 1; const E = this.gEd, r2 = r * r;
    for (const id of l) { const o = id * 5, ax = E[o], az = E[o + 1], dx = E[o + 2] - ax, dz = E[o + 3] - az, ll = dx * dx + dz * dz, t = ll > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / ll)) : 0, ex = x - ax - t * dx, ez = z - az - t * dz; if (ex * ex + ez * ez < r2) return true; }
    return false; }
  // Strecke gegen die Hauskanten eines Felds: liefert den kleinsten Schnittparameter oder -1
  geoRay(ci, ox, oz, dx, dz, tmax, oy, dy, out) { const l = this.gE[ci]; if (!l) return -1; const E = this.gEd; let best = -1;
    for (const id of l) { const o = id * 5, ax = E[o], az = E[o + 1], ex = E[o + 2] - ax, ez = E[o + 3] - az, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
      const t = ((ax - ox) * ez - (az - oz) * ex) / den, u = ((ax - ox) * dz - (az - oz) * dx) / den; if (t <= 1e-4 || t >= tmax || u < 0 || u > 1) continue; const y = oy + dy * t; if (y > E[o + 4] || (best >= 0 && t >= best)) continue;
      best = t; if (out) { const el = Math.hypot(ex, ez) || 1, sgn = (dx * ez - dz * ex) > 0 ? -1 : 1; out.nx = sgn * ez / el; out.nz = -sgn * ex / el; } }
    return best; }
  isWater(x, z) { return this.ch(Math.floor(x / CELL), Math.floor(z / CELL)) === 'w'; }
  cx(c) { return (c + 0.5) * CELL; }

  build() {
    const T = this.theme, H = this.H, g = this.group, S = CELL, q = G.q;
    const floor = acc(), ceil = acc(), wA = acc(), wB = acc(), water = acc(), base = acc(), corn = acc(), lawn = acc(), asph = acc(), grav = acc(), conc = acc(), GK = this.gk;
    // Sockelleiste am Boden und Leiste unter der Decke: nehmen den Wänden das Kulissenhafte
    const TB = T.moon ? null : T.metal ? { h: 0.16, d: 0.03 } : T.pipes ? { h: 0.24, d: 0.05 } : { h: 0.16, d: 0.026 }, TC = T.moon || (T.pipes && !T.metal) ? null : T.metal ? { h: 0.1, d: 0.07 } : { h: 0.09, d: 0.04 };
    const trim = (P, n) => {
      const a = P[0], b = P[1], len = Math.hypot(b[0] - a[0], b[2] - a[2]) / S;
      if (TB) { const ox = n[0] * TB.d, oz = n[2] * TB.d, h = TB.h;
        quad(base, [[a[0] + ox, 0, a[2] + oz], [b[0] + ox, 0, b[2] + oz], [b[0] + ox, h, b[2] + oz], [a[0] + ox, h, a[2] + oz]], n, [[0, 0], [len, 0], [len, 0.06], [0, 0.06]], [0.6, 0.6, 1, 1]);
        quad(base, [[a[0] + ox, h, a[2] + oz], [b[0] + ox, h, b[2] + oz], [b[0], h, b[2]], [a[0], h, a[2]]], [0, 1, 0], [[0, 0.06], [len, 0.06], [len, 0.08], [0, 0.08]], [1.1, 1.1, 0.8, 0.8]); }
      if (TC) { const ox = n[0] * TC.d, oz = n[2] * TC.d, y = H - TC.h;
        quad(corn, [[a[0] + ox, y, a[2] + oz], [b[0] + ox, y, b[2] + oz], [b[0] + ox, H, b[2] + oz], [a[0] + ox, H, a[2] + oz]], n, [[0, 0.5], [len, 0.5], [len, 0.56], [0, 0.56]], [0.9, 0.9, 0.6, 0.6]);
        quad(corn, [[a[0], y, a[2]], [b[0], y, b[2]], [b[0] + ox, y, b[2] + oz], [a[0] + ox, y, a[2] + oz]], [0, -1, 0], [[0, 0.56], [len, 0.56], [len, 0.6], [0, 0.6]], [0.5, 0.5, 0.7, 0.7]); }
    };
    const GEO = !!this.def.geo, isW = (c, r) => { const ch = this.ch(c, r); return ch === '%' || (!GEO && ch === '#'); };
    const wallsAt = (gx, gz) => (isW(gx - 1, gz - 1) ? 1 : 0) + (isW(gx, gz - 1) ? 1 : 0) + (isW(gx - 1, gz) ? 1 : 0) + (isW(gx, gz) ? 1 : 0);
    const fr = T.floorRep || 1, macro = (gx, gz) => { const v = Math.sin(gx * 12.9898 + gz * 78.233) * 43758.5453; return T.city ? 0.9 + 0.17 * (v - Math.floor(v)) : 1; }; // große Platzflächen bekommen leichte Helligkeitsflecken
    const ao = (gx, gz) => (1 - 0.17 * wallsAt(gx, gz)) * macro(gx, gz), cr = (gx, gz) => (wallsAt(gx, gz) >= 3 ? 0.68 : 1);
    const vT = H / 3.4 > 1.5 ? H / 3.5 : 1; // Wandtextur wiederholt sich nur bei hohen Felswänden
    const wet = []; // Felder mit ebenem Boden: dort liegt die Spiegelschicht
    for (let r = 0; r < this.h; r++) for (let c = 0; c < this.w; c++) {
      const ch = this.map[r][c]; if (isWallCh(ch) && !(GEO && ch === '#')) continue;
      const x0 = c * S, x1 = x0 + S, z0 = r * S, z1 = z0 + S, x = x0 + S / 2, z = z0 + S / 2;
      const pit = ch === '~', fy = pit ? -PIT : 0, gk = GK ? GK[r][c] : '';
      if (gk === 's') { // Bach: betoniertes Gerinne, anderthalb Meter tief, darin flaches Wasser
        const D = 1.5, isS = (cc, rr) => cc < 0 || rr < 0 || cc >= this.w || rr >= this.h || GK[rr][cc] === 's', side = (cc, rr, P, n) => { if (!isS(cc, rr)) quad(conc, P, n, [[0, -D / 3], [1, -D / 3], [1, 0], [0, 0]], [0.5, 0.5, 0.85, 0.85]); };
        quad(conc, [[x0, -D, z1], [x1, -D, z1], [x1, -D, z0], [x0, -D, z0]], [0, 1, 0], [[c, -r - 1], [c + 1, -r - 1], [c + 1, -r], [c, -r]], [0.45, 0.45, 0.45, 0.45]);
        quad(water, [[x0, -D + 0.3, z1], [x1, -D + 0.3, z1], [x1, -D + 0.3, z0], [x0, -D + 0.3, z0]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1, 1]);
        side(c, r - 1, [[x0, -D, z0], [x1, -D, z0], [x1, 0, z0], [x0, 0, z0]], [0, 0, 1]); side(c, r + 1, [[x1, -D, z1], [x0, -D, z1], [x0, 0, z1], [x1, 0, z1]], [0, 0, -1]);
        side(c - 1, r, [[x0, -D, z1], [x0, -D, z0], [x0, 0, z0], [x0, 0, z1]], [1, 0, 0]); side(c + 1, r, [[x1, -D, z0], [x1, -D, z1], [x1, 0, z1], [x1, 0, z0]], [-1, 0, 0]); continue; }
      const bk = pit || gk === 'g' ? lawn : gk === 'a' ? asph : gk === 'y' ? grav : gk === 'k' ? conc : floor, f2 = bk === floor ? fr : bk === conc ? 0.5 : 1, gv = (gx, gz) => ao(gx, gz) * (0.93 + 0.1 * Math.sin(gx * 0.83 + 1.3) * Math.sin(gz * 0.61 + 0.4) + 0.05 * Math.sin(gx * 0.27 - gz * 0.33)); // große, weiche Flecken: der Hof ist nicht überall gleich hell
      quad(bk, [[x0, fy, z1], [x1, fy, z1], [x1, fy, z0], [x0, fy, z0]], [0, 1, 0], [[c * f2, (-r - 1) * f2], [(c + 1) * f2, (-r - 1) * f2], [(c + 1) * f2, -r * f2], [c * f2, -r * f2]], pit ? [macro(c, r + 1), macro(c + 1, r + 1), macro(c + 1, r), macro(c, r)] : gk ? [gv(c, r + 1), gv(c + 1, r + 1), gv(c + 1, r), gv(c, r)].map((v) => v * (gk === 'y' ? 0.62 : gk === 'k' ? 0.66 : gk === 'a' ? 0.8 : 1)) : [ao(c, r + 1), ao(c + 1, r + 1), ao(c + 1, r), ao(c, r)]);
      if (!pit && gk !== 'g' && gk !== 'y') wet.push([c, r]);
      if (ch === '#') continue; // Randfeld der vermessenen Stadt: nur Pflaster, die Häuser kommen aus den Geodaten
      if (pit) { // Grabenwände unter Platz, Brücke und Schloss
        const lo = (nb, P, n) => { if (nb !== '~') quad(wB, P, n, [[0, -PIT / 1.5], [2, -PIT / 1.5], [2, 0], [0, 0]], [0.62, 0.62, 0.92, 0.92]); };
        lo(this.ch(c, r - 1), [[x0, -PIT, z0], [x1, -PIT, z0], [x1, 0, z0], [x0, 0, z0]], [0, 0, 1]); lo(this.ch(c, r + 1), [[x1, -PIT, z1], [x0, -PIT, z1], [x0, 0, z1], [x1, 0, z1]], [0, 0, -1]);
        lo(this.ch(c - 1, r), [[x0, -PIT, z1], [x0, -PIT, z0], [x0, 0, z0], [x0, 0, z1]], [1, 0, 0]); lo(this.ch(c + 1, r), [[x1, -PIT, z0], [x1, -PIT, z1], [x1, 0, z1], [x1, 0, z0]], [-1, 0, 0]); }
      if (T.ceil) quad(ceil, [[x0, H, z0], [x1, H, z0], [x1, H, z1], [x0, H, z1]], [0, -1, 0], [[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]].map(p => [p[0] * (T.ceilRep || 1), p[1] * (T.ceilRep || 1)]), [ao(c, r), ao(c + 1, r), ao(c + 1, r + 1), ao(c, r + 1)].map(v => v * 0.9));
      if (ch === 'w') quad(water, [[x0, 0.07, z1], [x1, 0.07, z1], [x1, 0.07, z0], [x0, 0.07, z0]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1, 1]);
      const B = 0.72, Tp = 0.95;
      const wall = (nb, P, n, u0, u1, k0, k1) => {
        let C = [B * k0, B * k1, Tp * k1, Tp * k0];
        if (T.city) { u0 = 0; u1 = 1; if (nb === '#') { const wc = c - n[0], wr = r - n[2], t = HOUSE[((n[2] ? Math.floor(wc / 2) * 7 + wr * 13 : Math.floor(wr / 2) * 11 + wc * 5) + 700) % HOUSE.length]; C = C.map(k => [k * t[0] * 1.5, k * t[1] * 1.5, k * t[2] * 1.5]); } } // jedes Feld zeigt ein ganzes Fenster
        const wr = T.wallRep || 1; quad(nb === '%' ? wB : wA, P, n, [[u0 * wr, 0], [u1 * wr, 0], [u1 * wr, vT * wr], [u0 * wr, vT * wr]], C); trim(P, n);
      };
      let nb; const isW2 = (k) => k === '%' || (!GEO && k === '#');
      if (isW2(nb = this.ch(c, r - 1))) wall(nb, [[x0, 0, z0], [x1, 0, z0], [x1, H, z0], [x0, H, z0]], [0, 0, 1], c, c + 1, cr(c, r), cr(c + 1, r));
      if (isW2(nb = this.ch(c, r + 1))) wall(nb, [[x1, 0, z1], [x0, 0, z1], [x0, H, z1], [x1, H, z1]], [0, 0, -1], -c - 1, -c, cr(c + 1, r + 1), cr(c, r + 1));
      if (isW2(nb = this.ch(c - 1, r))) wall(nb, [[x0, 0, z1], [x0, 0, z0], [x0, H, z0], [x0, H, z1]], [1, 0, 0], -r - 1, -r, cr(c, r + 1), cr(c, r));
      if (isW2(nb = this.ch(c + 1, r))) wall(nb, [[x1, 0, z0], [x1, 0, z1], [x1, H, z1], [x1, H, z0]], [-1, 0, 0], r, r + 1, cr(c + 1, r), cr(c + 1, r + 1));

      // ---------- Objekte ----------
      if (ch === 'P') this.start = { x, z };
      else if ('zrsbB'.includes(ch)) this.enemyCells = (this.enemyCells || []).concat([{ t: ch, x, z }]);
      else if ('129'.includes(ch)) (this.spawns[ch] = this.spawns[ch] || []).push({ x, z });
      else if ('DRU'.includes(ch)) this.addDoor(c, r, ch === 'R' ? 'x' : ch === 'U' ? 'y' : null);
      else if (AMMO[ch] || ch === '+' || ch === '*' || KEYNAME[ch] || GUNS[ch]) this.addPickup(ch, x, z);
      else if (ch === 'n') this.addNote(x, z);
      else if (ch === 'E') this.addExit(x, z);
      else if ('Lle'.includes(ch)) this.addLamp(ch, x, z);
      else if ('coTptq'.includes(ch)) this.addProp(ch, x, z);
    }
    const vc = { vertexColors: true };
    const wallOpts = T.metal ? { ...vc, metalness: T.metal } : vc;
    const hof = { ...vc, name: 'hof', roughness: T.rain ? 0.6 : 1 }; // Werksgelände: eigene Werkstoffe, damit nasser Glanz nicht auf andere Kapitel abfärbt
    for (const m of [toMesh(floor, mat(T.floor, vc)), lawn.pos.length && toMesh(lawn, mat('lawn', vc)), asph.pos.length && toMesh(asph, mat('asphalt', hof)), grav.pos.length && toMesh(grav, mat('gravel', { ...vc, name: 'hof' })), conc.pos.length && toMesh(conc, mat('concrete', hof)), T.ceil && toMesh(ceil, mat(T.ceil, vc)), toMesh(wA, mat(T.wall, wallOpts)), toMesh(wB, mat(T.wall2, wallOpts))]) if (m) { g.add(m); this.geos.push(m.geometry); }
    const trimMat = T.metal ? mat('rust', { ...vc, metalness: 0.7, color: 0x7d848c }) : T.pipes ? mat('concrete', { ...vc, color: 0xb0b6a8 }) : mat('wood', { ...vc, color: 0xa08a6c });
    for (const m of [toMesh(base, trimMat), toMesh(corn, trimMat)]) if (m) { g.add(m); this.geos.push(m.geometry); }
    const wm = toMesh(water, new THREE.MeshStandardMaterial({ color: 0x0b1710, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.82, envMapIntensity: 3 }));
    if (wm) { g.add(wm); this.geos.push(wm.geometry); }
    // Kulissenbäume aus dem Luftbild (Werksgelände): je Baumart eine Instanzgruppe aus zwei gekreuzten Bildflächen
    const BT = this.def.geo && this.def.geo.trees, kinds = ['p_laub1', 'p_laub2', 'p_laub1', 'p_laub2', 'p_fir2', 'p_laub2', 'p_laub3'].filter(hasProp);
    if (BT && kinds.length) { const by = {}; BT.forEach((t, i) => { const k = kinds[(i * 7 + Math.abs(Math.round(t[0]))) % kinds.length]; (by[k] = by[k] || []).push(t); });
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), K = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
      for (const k in by) { const o = prop(k), sy = propSize(k).y, wide = k === 'p_laub2'; let ms = null; o.updateMatrixWorld(true); o.traverse((m) => { if (m.isMesh && !ms) ms = m; }); if (!ms) continue;
        const mt = ms.material.clone(); mt.color.multiply(new THREE.Color(T.day ? 0xb4bcb0 : 0x9aa49a)); const inst = new THREE.InstancedMesh(ms.geometry, mt, by[k].length);
        by[k].forEach(([x, z, h], i) => { const hh = k === 'p_laub3' ? h * 0.42 : wide ? h * 0.95 : h * 1.1, s = hh / sy; Q.setFromAxisAngle(UP, (x * 1.7 + z * 2.3) % 6.283); P.set(x, -0.15, z); K.set(s * (wide ? 0.8 : 1.15), s, s * (wide ? 0.8 : 1.15)); inst.setMatrixAt(i, M.compose(P, Q, K).multiply(ms.matrixWorld)); });
        inst.instanceMatrix.needsUpdate = true; inst.castShadow = false; inst.receiveShadow = false; inst.frustumCulled = false; g.add(inst); } }
    this.refl = buildReflection(this, wet); if (this.refl) g.add(this.refl);

    // Licht
    this.hemi = new THREE.HemisphereLight(T.hemi[0], T.hemi[1], T.hemi[2]); g.add(this.hemi);
    for (let i = 0; i < q.lights; i++) { const l = new THREE.PointLight(T.lamp, 0, 15, 2); g.add(l); this.pool.push(l); }
    // Die nächsten Deckenlampen werfen Schatten nach unten: Gegner und Möbel stehen dadurch sichtbar auf dem Boden
    this.shSlots = [];
    if (q.shadows && !T.moon) for (let i = 0; i < (q.name === 'high' ? 2 : 1); i++) {
      const s = new THREE.SpotLight(T.lamp, 0, 11, 1.2, 0.7, 1.4); s.castShadow = true; s.shadow.mapSize.set(q.shadowSize / 2, q.shadowSize / 2); s.shadow.camera.near = 0.3; s.shadow.camera.far = 9; s.shadow.bias = -0.002; s.shadow.normalBias = 0.04;
      g.add(s, s.target); s.shadow.autoUpdate = false; s.shadow.needsUpdate = true; this.shSlots.push({ L: s, lamp: null, k: 0 });
    }
    if (T.moon) {
      this.sunDir = new THREE.Vector3(...(T.sunDir || [22, 46, 14])).normalize(); this.sunI = T.sunI || 1.3;
      this.moon = new THREE.DirectionalLight(T.sunCol || 0x8ea6d6, this.sunI); this.moon.position.copy(this.sunDir).multiplyScalar(60); g.add(this.moon, this.moon.target);
      if (q.shadows) { this.moon.castShadow = true; const s = this.moon.shadow; { const n = Math.min(q.shadowSize * 2, 4096); s.mapSize.set(n, n); } const ext = T.sky ? 34 : 26; s.camera.left = s.camera.bottom = -ext; s.camera.right = s.camera.top = ext; s.camera.near = 8; s.camera.far = 150; s.bias = -0.0015; s.normalBias = 0.06; s.autoUpdate = false; s.needsUpdate = true; this.shR = new THREE.Vector3(0, 1, 0).cross(this.sunDir).normalize(); this.shU = new THREE.Vector3().crossVectors(this.sunDir, this.shR); this.shTex = 2 * ext / s.mapSize.x; }
      const ms = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprite('glow'), color: 0xcfdcff, fog: false, depthWrite: false, transparent: true })); ms.scale.set(46, 46, 1); ms.visible = !T.sky; this.moonSprite = ms; g.add(ms);
      // Geröll als Bodendetail
      if (!T.city) {
      const rg = new THREE.IcosahedronGeometry(0.22, 0), inst = new THREE.InstancedMesh(rg, mat('rock'), 90), M = new THREE.Object3D(); let n = 0;
      for (let i = 0; i < 400 && n < 90; i++) { const x = rand(S, (this.w - 1) * S), z = rand(S, (this.h - 1) * S); if (this.solidWorld(x, z)) continue; M.position.set(x, 0.02, z); M.rotation.set(rand(3), rand(3), rand(3)); const s = rand(0.3, 1.3); M.scale.set(s, s * 0.6, s); M.updateMatrix(); inst.setMatrixAt(n++, M.matrix); }
      inst.count = n; inst.receiveShadow = true; g.add(inst); this.geos.push(rg);
      }
    }
    if (T.pipes) {
      const pg = new THREE.CylinderGeometry(0.07, 0.07, S, 8), inst = new THREE.InstancedMesh(pg, mat('rust', { metalness: 0.5 }), 140), M = new THREE.Object3D(); let n = 0;
      for (let r = 0; r < this.h; r++) for (let c = 0; c < this.w; c++) {
        if (this.isWall(c, r) || n >= 138) continue; const x = this.cx(c), z = this.cx(r);
        if (this.isWall(c, r - 1) && (c * 7 + r * 3) % 3 !== 0) { M.position.set(x, H - 0.3, z - S / 2 + 0.14); M.rotation.set(0, 0, Math.PI / 2); M.scale.set(1, 1, 1); M.updateMatrix(); inst.setMatrixAt(n++, M.matrix); }
        if (this.isWall(c - 1, r) && (c * 5 + r * 11) % 4 === 0) { M.position.set(x - S / 2 + 0.16, H - 0.55, z); M.rotation.set(Math.PI / 2, 0, 0); M.scale.set(1.5, 1, 1.5); M.updateMatrix(); inst.setMatrixAt(n++, M.matrix); }
      }
      inst.count = n; inst.castShadow = true; inst.receiveShadow = true; g.add(inst); this.geos.push(pg);
    }
    this.dress = dress(this); // Einrichtung, Schmutz, Pflanzen, Tiere, Tropfwasser
    this.tasks = new Tasks(this, this.def.tasks); // Aufgaben über die Schlüsselkarten hinaus: Sicherungen, Schieber, Nester, Stellung halten, Flucht
    G.scene.add(g);
    G.scene.fog = new THREE.FogExp2(T.fog, T.fogD); G.scene.background = new THREE.Color(T.fog); G.scene.environmentIntensity = T.env;
    if (T.sky) this.makeSky(T.sky); G.scene.environment = this.envTex || G.envRoom;
    if (T.city) mat(T.floor, { vertexColors: true }).roughness = T.rain ? 0.55 : 1; // nasses Pflaster glänzt
    this.carProbe();
  }

  // Umgebungsaufnahme für den Autolack: ein Rundumbild des fertigen Levels (Himmel, Fassaden, Pflaster, Laternen) über einem Fahrzeug nahe dem Start.
  // In ihm spiegeln sich Blech und Scheiben aller Fahrzeuge; das allgemeine Umgebungslicht kennt nur den Himmel.
  carProbe() {
    carEnv(null); if (!this.cars.length || !G.renderer || window.__noProbe) return;
    const s = this.start; let c = this.cars[0], bd = 1e9; for (const k of this.cars) { const d = Math.hypot(k.x - s.x, k.z - s.z) + (k.burn ? 60 : 0); if (d < bd) { bd = d; c = k; } }
    try { const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false }), cam = new THREE.CubeCamera(0.4, 900, rt); cam.position.set(c.x, 2.9, c.z);
      const sp = this.sky ? this.sky.position.clone() : null; if (sp) { this.sky.position.set(c.x, sp.y, c.z); this.sky.updateMatrixWorld(true); } G.scene.updateMatrixWorld(true);
      cam.update(G.renderer, G.scene); if (sp) this.sky.position.copy(sp);
      const pm = new THREE.PMREMGenerator(G.renderer); this.carEnvTex = pm.fromCubemap(rt.texture).texture; pm.dispose(); rt.dispose(); G.renderer.setRenderTarget(null);
      carEnv(this.carEnvTex, this.theme.day ? 1 : 1.3);
    } catch (e) { carEnv(null); }
  }

  // Himmelskuppel mit Verlauf, Sonne und ziehenden Wolken; aus ihr entsteht auch das Umgebungslicht für Spiegelungen
  makeSky(s) {
    const col = (h) => ({ value: new THREE.Color(h) }), U = { uTop: col(s.top), uHor: col(s.hor), uSunCol: col(s.sun), uCloud: col(s.cloud), uShade: col(s.shade), uGround: col(s.ground), uSun: { value: this.sunDir }, uCov: { value: s.cov }, uI: { value: s.I }, uT: { value: 0 }, uDisc: { value: 0 }, uMap: { value: null }, uUse: { value: 0 }, uRot: { value: 0 } };
    const tex = s.tex && skyTex(s.tex); if (tex) { U.uMap.value = tex; U.uUse.value = 1; U.uI.value = s.texI; U.uRot.value = s.sunU - (Math.atan2(this.sunDir.z, this.sunDir.x) / (2 * Math.PI) + 0.5); this.skyTexture = tex; } // die Aufnahme so drehen, dass ihre Sonne zur Lichtrichtung passt
    const m = new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vDir; uniform vec3 uTop, uHor, uSunCol, uCloud, uShade, uGround, uSun; uniform float uCov, uI, uT, uDisc, uUse, uRot; uniform sampler2D uMap;
        float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1.0, 0.0)), f.x), mix(hs(i + vec2(0.0, 1.0)), hs(i + vec2(1.0, 1.0)), f.x), f.y); }
        float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * ns(p); p = p * 2.03 + vec2(13.7, 7.1); a *= 0.5; } return s; }
        void main(){
          vec3 d = normalize(vDir); float h = max(d.y, 0.0), sd = max(dot(d, uSun), 0.0);
          vec3 col = mix(uHor, uTop, pow(h, 0.42));
          col += uSunCol * (pow(sd, 5.0) * 0.1 + pow(sd, 48.0) * 0.3 + uDisc * smoothstep(0.9992, 0.9997, sd) * 9.0);
          if (d.y > 0.015) { vec2 p = d.xz / (d.y + 0.14) * 1.15 + uT * vec2(0.006, 0.0025); float n = fbm(p), c = smoothstep(1.0 - uCov, 1.0 - uCov + 0.3, n), n2 = fbm(p + uSun.xz * 0.16);
            vec3 cc = mix(uShade, uCloud, clamp((n - n2) * 3.0 + 0.62, 0.0, 1.0)) + uSunCol * pow(sd, 10.0) * 0.25; col = mix(col, cc, c * smoothstep(0.015, 0.16, d.y)); }
          if (uUse > 0.5) { float u = atan(d.z, d.x) * 0.15915494 + 0.5 + uRot, v = (0.5 - asin(clamp(d.y, -1.0, 1.0)) * 0.31830989) / 0.5625; col = texture2D(uMap, vec2(u, 1.0 - min(v, 0.998))).rgb; vec3 hz = texture2D(uMap, vec2(u, 1.0 - 0.875)).rgb; col = mix(col, hz, smoothstep(0.03, -0.02, d.y)); col += uSunCol * uDisc * smoothstep(0.9993, 0.9998, sd) * 6.0; }
          col = mix(col, uGround, smoothstep(-0.02, -0.14, d.y));
          gl_FragColor = vec4(col * uI, 1.0); }` });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), m); dome.frustumCulled = false; dome.renderOrder = -10; this.geos.push(dome.geometry);
    const sc = new THREE.Scene(); sc.add(dome); const pm = new THREE.PMREMGenerator(G.renderer); this.envTex = pm.fromScene(sc, 0.02, 1, 400).texture; pm.dispose();
    U.uDisc.value = 1; this.group.add(dome); this.sky = dome;
  }

  box(w, h, d, material, x, y, z, parent, shadow = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); m.position.set(x, y, z); m.castShadow = shadow && !!G.q.shadows; m.receiveShadow = true; (parent || this.group).add(m); this.geos.push(m.geometry); return m;
  }
  cyl(rt, rb, h, material, x, y, z, parent, seg = 12) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material); m.position.set(x, y, z); m.castShadow = !!G.q.shadows; m.receiveShadow = true; (parent || this.group).add(m); this.geos.push(m.geometry); return m;
  }
  glow(color, x, y, z, size = 0.9, op = 0.35) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprite('glow'), color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false })); s.position.set(x, y, z); s.scale.set(size, size, 1); return s;
  }

  addDoor(c, r, lock) {
    const x = this.cx(c), z = this.cx(r), alongX = this.isWall(c - 1, r) && this.isWall(c + 1, r), hd = Math.min(this.H, 3.4);
    const grp = new THREE.Group(); grp.position.set(x, 0, z); if (!alongX) grp.rotation.y = Math.PI / 2; this.group.add(grp);
    const slab = this.box(CELL - 0.02, hd, 0.16, mat(this.theme.door, this.theme.door === 'rust' ? { metalness: 0.6 } : {}), 0, hd / 2, 0, grp);
    this.box(CELL - 0.3, 0.1, 0.2, mat('rust', { metalness: 0.7 }), 0, 1.05 - hd / 2, 0, slab, false);
    const fm = this.theme.door === 'rust' ? mat('rust', { metalness: 0.7, color: 0x6e7379 }) : mat('wood', { color: 0x5a4433 });
    for (const s of [-1, 1]) this.box(0.14, hd, 0.26, fm, s * (CELL / 2 - 0.07), hd / 2, 0, grp, false); this.box(CELL, 0.14, 0.26, fm, 0, hd - 0.07, 0, grp, false); // Rahmen
    const col = lock ? KEYCOL[lock] : 0x35ff6a, sm = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: col, emissiveIntensity: lock ? 2.6 : 0.8 });
    for (const s of [-1, 1]) this.box(0.5, 0.07, 0.02, sm, 0, 1.75 - hd / 2, s * 0.09, slab, false);
    const hw = CELL / 2, th = 0.09; // so dick wie das Türblatt: Einschusslöcher sitzen auf der Fläche
    const D = { c, r, x, z, alongX, lock, open: 0, opening: false, slab, sm, hd, box: alongX ? { minx: x - hw, maxx: x + hw, miny: 0, maxy: hd, minz: z - th, maxz: z + th } : { minx: x - th, maxx: x + th, miny: 0, maxy: hd, minz: z - hw, maxz: z + hw } };
    this.doors.push(D);
  }
  doorAt(c, r) { for (const d of this.doors) if (d.c === c && d.r === r) return d; return null; }

  addPickup(ch, x, z, dropped = false) {
    const grp = new THREE.Group(); grp.position.set(x, 0, z); this.group.add(grp);
    const std = (o) => new THREE.MeshStandardMaterial(o); let color = 0xffe2a0, y = 0.16, label = '';
    if (AMMO[ch]) {
      const cols = { a: 0x7a6a3a, h: 0x8a1c14, m: 0x4a5058, f: 0x35502e, g: 0x2a2420 }, c = cols[ch];
      const b = this.box(0.24, 0.13, 0.15, std({ color: c, roughness: 0.6, emissive: c, emissiveIntensity: 0.35 }), 0, 0.07, 0, grp);
      this.box(0.245, 0.04, 0.155, std({ color: 0xd8c890, roughness: 0.6, emissive: 0xd8c890, emissiveIntensity: 0.3 }), 0, 0, 0, b, false); grp.rotation.y = rand(6); label = AMMO[ch][2];
    } else if (ch === '+') {
      const b = this.box(0.3, 0.2, 0.2, std({ color: 0xd8d8d0, roughness: 0.5, emissive: 0x888880, emissiveIntensity: 0.3 }), 0, 0.1, 0, grp), red = std({ color: 0xcc1111, emissive: 0xff1111, emissiveIntensity: 1.5 });
      this.box(0.14, 0.04, 0.005, red, 0, 0, 0.101, b, false); this.box(0.04, 0.14, 0.005, red, 0, 0, 0.101, b, false); this.box(0.14, 0.005, 0.04, red, 0, 0.101, 0, b, false); this.box(0.04, 0.005, 0.14, red, 0, 0.101, 0, b, false);
      color = 0xff5a5a; label = 'Verbandskasten';
    } else if (ch === '*') { // Handgranate auf einem Stück Stoff
      const m = grenadeMesh(true); m.scale.setScalar(1.7); m.position.y = 0.075; m.rotation.z = 0.25; grp.add(m); this.box(0.2, 0.012, 0.2, std({ color: 0x4d5238, roughness: 0.9, emissive: 0x4d5238, emissiveIntensity: 0.25 }), 0, 0.006, 0, grp, false); grp.rotation.y = rand(6); color = 0xc8e070; label = 'Handgranate';
    } else if (KEYNAME[ch]) {
      this.box(0.2, 0.012, 0.13, std({ color: 0x111111, emissive: KEYCOL[ch], emissiveIntensity: 3 }), 0, 1.0, 0, grp, false); color = KEYCOL[ch]; y = 1.0; label = KEYNAME[ch];
    } else if (GUNS[ch]) {
      const m = G.weapons.buildModel(GUNS[ch]); m.position.y = 0.95; m.rotation.z = 0.25; m.scale.setScalar(1.15); grp.add(m); y = 0.95; color = 0xfff0c0; label = G.weapons.defs[GUNS[ch]].name;
      this.cyl(0.22, 0.26, 0.75, mat('wood'), 0, 0.375, 0, grp, 8);
      // Lichtsäule: macht die Waffe über den Platz hinweg sichtbar
      for (const [r0, r1, h, op] of [[0.05, 0.11, 9, 0.5], [0.16, 0.42, 6.5, 0.1]]) { const beam = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); beam.position.y = 1.2 + h / 2; grp.add(beam); }
    }
    const halo = this.glow(color, 0, y + 0.05, 0, KEYNAME[ch] || GUNS[ch] ? 1.3 : 0.8, 0.3); grp.add(halo);
    this.pickups.push({ ch, x, z, grp, spin: !!(KEYNAME[ch] || GUNS[ch]), taken: false, label, dropped, t: rand(6) });
  }
  addNote(x, z) {
    const i = this.notes.length, m = this.box(0.3, 0.012, 0.4, new THREE.MeshStandardMaterial({ color: 0xe8e0c8, emissive: 0xe8e0c8, emissiveIntensity: 0.6, roughness: 0.9 }), x, 0.9, z);
    this.cyl(0.25, 0.3, 0.88, mat('wood'), x, 0.44, z, null, 8); m.rotation.y = rand(-0.5, 0.5); this.group.add(this.glow(0xfff0c0, x, 1.0, z, 1.0, 0.25));
    this.notes.push({ x, z, i, read: false });
  }
  addExit(x, z) {
    const m = new THREE.MeshStandardMaterial({ color: 0x0a200f, emissive: 0x22ff66, emissiveIntensity: 2.2 });
    this.box(1.2, 0.3, 0.06, m, x, 2.5, z, null, false); const ring = this.cyl(0.9, 0.9, 0.03, m, x, 0.02, z, null, 24); ring.castShadow = false;
    this.exit = { x, z, mat: m, glow: this.glow(0x22ff66, x, 1.2, z, 3, 0.25) }; this.group.add(this.exit.glow);
  }
  addLamp(ch, x, z) {
    const T = this.theme, H = this.H, red = ch === 'e', color = red ? 0xff2412 : T.lamp;
    const em = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: color, emissiveIntensity: 4 });
    let y = H - 0.5;
    if (T.moon) { const ph = T.post || 2.7; y = ph; this.cyl(0.05, 0.07, ph, mat('rust', { metalness: 0.6 }), x, ph / 2, z, null, 6); this.box(0.24, 0.3, 0.24, em, x, ph + 0.12, z, null, false); if (T.city) { this.box(0.34, 0.05, 0.34, mat('rust', { metalness: 0.6 }), x, ph + 0.3, z, null, false); this.cyl(0.09, 0.12, 0.5, mat('rust', { metalness: 0.6 }), x, 0.25, z, null, 8); } this.props.push({ kind: 'post', x, z, r: 0.15, h: ph + 0.1, solid: true }); }
    else if (red) { this.cyl(0.1, 0.13, 0.16, em, x, H - 0.08, z, null, 10).castShadow = false; y = H - 0.4; }
    else if (T.pipes && !T.metal) { this.cyl(0.11, 0.07, 0.2, em, x, H - 0.12, z, null, 8).castShadow = false; }
    else { this.box(1.3, 0.06, 0.24, mat('rust', { metalness: 0.5 }), x, H - 0.03, z, null, false); this.box(1.2, 0.05, 0.1, em, x, H - 0.08, z, null, false); }
    let cone = null;
    if (!red && G.q.name !== 'low' && !T.day) { // sichtbarer Lichtkegel im Dunst
      const top = T.moon ? y - 0.05 : H - 0.12, h = top - 0.15; cone = new THREE.Mesh(coneGeo(), coneMat(color, T.fogD)); cone.scale.set(T.moon ? 0.7 : 1, h, T.moon ? 0.7 : 1); cone.position.set(x, top - h / 2, z); cone.renderOrder = 4; this.group.add(cone);
    }
    this.lamps.push({ x, y, z, color, base: T.lampI * (red ? 0.7 : 1), flicker: ch === 'l', red, em, v: 1, ph: rand(10), dark: 0, cone, sk: 0 });
  }
  addProp(ch, x, z) {
    const T = this.theme, H = this.H; x += rand(-0.3, 0.3); z += rand(-0.3, 0.3);
    if (ch === 'c') {
      // Gescannte Munitionskisten als Stapel in den Maßen des alten Holzwürfels: zwei Lagen kreuzweise, obenauf eine flache Kiste
      const stack = (S, px, py, pz) => { if (!hasProp('p_crate2') || !hasProp('p_crate1')) return null; const g = new THREE.Group(), lh = 0.357 * S; g.position.set(px, py, pz);
        for (let l = 0; l < 2; l++) for (const o of [-0.215, 0.215]) { const k = prop('p_crate2', { w: 0.9 * S }); k.position.set(l ? 0 : o * S, l * lh, l ? o * S : 0); k.rotation.y = (l ? Math.PI / 2 : 0) + rand(-0.06, 0.06) + (Math.random() < 0.5 ? Math.PI : 0); g.add(k); }
        const top = prop('p_crate1', { w: 0.75 * S }); top.position.set(rand(-0.08, 0.08) * S, 2 * lh, rand(-0.08, 0.08) * S); top.rotation.y = rand(6.28); g.add(top); this.group.add(g); return g; };
      const m = stack(1, x, 0, z) || this.box(1, 1, 1, mat('wood'), x, 0.5, z); m.rotation.y = rand(3); const P = { kind: 'crate', x, z, r: 0.72, h: 1, solid: true, hp: 70, meshes: [m], boxes: [{ x, z, y0: 0, y1: 1, h: 0.5, c: Math.cos(m.rotation.y), s: Math.sin(m.rotation.y) }] };
      if (Math.random() < 0.45) { const x2 = x + rand(-0.1, 0.1), z2 = z + rand(-0.1, 0.1), m2 = stack(0.7, x2, 1.03, z2) || this.box(0.7, 0.7, 0.7, mat('wood'), x2, 1.35, z2); m2.rotation.y = rand(3); P.meshes.push(m2); P.h = 1.7; P.boxes.push({ x: m2.position.x, z: m2.position.z, y0: 1, y1: 1.7, h: 0.35, c: Math.cos(m2.rotation.y), s: Math.sin(m2.rotation.y) }); }
      this.props.push(P);
    } else if (ch === 'o') {
      let m = prop('p_barrel', { h: 1.05, w: 0.74, fit: true }); if (m) { m.position.set(x, 0, z); this.group.add(m); } else m = this.cyl(0.36, 0.36, 1.05, mat('barrel', { metalness: 0.4 }), x, 0.525, z, null, 16); m.rotation.y = rand(6);
      this.props.push({ kind: 'barrel', x, z, r: 0.42, rr: 0.36, h: 1.05, solid: true, hp: 25, meshes: [m] });
    } else if (ch === 'p') {
      const m = this.box(0.8, H, 0.8, mat(T.wall, T.metal ? { metalness: T.metal } : {}), x = Math.round(x / CELL - 0.5) * CELL + CELL / 2, H / 2, z = Math.round(z / CELL - 0.5) * CELL + CELL / 2);
      m.material = T.moon ? mat('stone') : m.material; this.props.push({ kind: 'pillar', x, z, r: 0.56, h: H, solid: true });
    } else if (ch === 'T') {
      const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = pick([0, Math.PI / 2]) + rand(-0.2, 0.2); this.group.add(grp);
      const steel = new THREE.MeshStandardMaterial({ color: 0x8a9098, metalness: 0.9, roughness: 0.35 });
      if (T.metal) { // Labortisch mit leuchtendem Monitor
        this.box(1.8, 0.06, 0.85, steel, 0, 0.9, 0, grp); for (const [a, b] of [[-0.8, -0.35], [0.8, -0.35], [-0.8, 0.35], [0.8, 0.35]]) this.cyl(0.03, 0.03, 0.9, steel, a, 0.45, b, grp, 6);
        this.box(0.5, 0.36, 0.05, new THREE.MeshStandardMaterial({ color: 0x050505, emissive: 0x3fbf9a, emissiveIntensity: 1.6 }), -0.4, 1.15, -0.2, grp, false); this.box(0.3, 0.2, 0.25, mat('rust'), 0.45, 1.03, 0, grp);
      } else { // Krankenliege mit blutigem Laken
        this.box(0.85, 0.12, 1.95, mat('cloth'), 0, 0.78, 0, grp); this.box(0.8, 0.04, 1.9, steel, 0, 0.7, 0, grp);
        for (const [a, b] of [[-0.36, -0.85], [0.36, -0.85], [-0.36, 0.85], [0.36, 0.85]]) this.cyl(0.025, 0.025, 0.7, steel, a, 0.35, b, grp, 6);
        if (Math.random() < 0.6) { const b = this.box(0.5, 0.22, 1.5, mat('cloth'), 0, 0.93, 0.1, grp); b.rotation.y = rand(-0.1, 0.1); }
      }
      this.props.push({ kind: 'table', x, z, r: 0.85, h: 1.05, solid: true });
    } else if (ch === 't' && T.city) { // Linde: glatter Stamm, runde Krone, Baumscheibe mit Gitter
      // Gescannter Baum (Poly Haven) bei mittlerer und hoher Bildqualität; sonst Stamm, auf den die Ausstattung Äste und Laub setzt
      const s = rand(0.85, 1.15), kind = G.q.tree && hasProp(G.q.tree) ? G.q.tree : null, th = 8.6 + (s - 0.85) * 6, sort = (Math.round(x) * 7 + Math.round(z) * 13) & 3, tr = kind ? treeLod(kind, sort & 1 ? th * 0.92 : th, sort) : this.cyl(0.15 * s, 0.25 * s, 4.4, mat('platanus'), x, 2.2, z, null, 10);
      tr.rotation.y = rand(6); if (kind) { if (!(sort & 1)) { tr.scale.x *= 1.3; tr.scale.z *= 1.3; } tr.position.set(x, 0, z); this.group.add(tr); this.scanTree = true; }
      const gr = this.cyl(0.9, 0.9, 0.03, mat('rust', { metalness: 0.6 }), x, 0.015, z, null, 12); gr.castShadow = false;
      this.props.push({ kind: 'tree', x, z, r: 0.34 * s, h: 4.4, solid: true });
    } else if (ch === 't') {
      const s = rand(0.8, 1.3), kind = pick(['p_fir1', 'p_fir1', 'p_fir2', 'p_fir2', 'p_fir3']), fir = prop(kind, { h: (kind === 'p_fir1' ? rand(13, 17) : rand(10, 13.5)) * (0.85 + s * 0.15), tint: 0xb0b8b0 });
      if (fir) { fir.position.set(x, -0.15, z); fir.rotation.y = rand(6.28); this.group.add(fir); // Tanne aus dem Scan als gekreuztes Baumbild; der untere Stamm ist zusätzlich ein echter Körper
        const tr = this.cyl(0.13 * s, 0.24 * s, 3.4, mat('bark', { color: 0x6a5a4a }), x, 1.7, z, null, 8); tr.rotation.y = rand(6); }
      else { const tr = this.cyl(0.2 * s, 0.38 * s, 8, mat('bark'), x, 4, z, null, 8), leaf = new THREE.MeshStandardMaterial({ color: 0x0a160d, roughness: 1 });
        tr.rotation.y = rand(6); tr.rotation.z = rand(-0.05, 0.05);
        for (let i = 0; i < 3; i++) { const cn = new THREE.Mesh(new THREE.ConeGeometry((2.6 - i * 0.6) * s, 2.8, 7), leaf); cn.position.set(x, 3.6 + i * 1.7, z); cn.rotation.y = rand(3); cn.castShadow = !!G.q.shadows; this.group.add(cn); this.geos.push(cn.geometry); } }
      this.props.push({ kind: 'tree', x, z, r: 0.42 * s, h: 8, solid: true });
    } else if (ch === 'q') {
      const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = rand(-0.25, 0.25); grp.rotation.z = rand(-0.08, 0.08); this.group.add(grp);
      if (Math.random() < 0.4) { this.box(0.16, 1.5, 0.14, mat('stone'), 0, 0.75, 0, grp); this.box(0.8, 0.16, 0.14, mat('stone'), 0, 1.1, 0, grp); }
      else { this.box(0.75, 1.0, 0.18, mat('stone'), 0, 0.5, 0, grp); const top = this.cyl(0.375, 0.375, 0.18, mat('stone'), 0, 1.0, 0, grp, 14); top.rotation.x = Math.PI / 2; }
      this.box(0.9, 0.12, 1.9, mat('ground'), 0, 0.04, 1.1, grp, false);
      this.props.push({ kind: 'grave', x, z, r: 0.42, h: 1.2, solid: true });
    }
  }

  // ---------- Spielstart: Gegner setzen ----------
  populate() {
    const D = G.diff;
    for (const e of this.enemyCells || []) {
      const type = { z: 'shambler', r: 'runner', s: 'spitter', b: 'brute', B: 'boss' }[e.t];
      if (type === 'boss') { this.boss = G.en.spawn('boss', e.x, e.z, { active: false }); this.bossAlive = true; this.bossMarks = { 70: false, 40: false }; continue; }
      if (D.count < 1 && type === 'shambler' && Math.random() > D.count + 0.1) continue;
      G.en.spawn(type, e.x, e.z, { active: false });
      if (D.count > 1 && type !== 'brute' && Math.random() < D.count - 1) G.en.spawn(type === 'spitter' ? 'shambler' : type, e.x + rand(-0.9, 0.9), e.z + rand(-0.9, 0.9), { active: false });
    }
  }
  trigger(name) {
    if (this.fired.has(name)) return; this.fired.add(name);
    if (this.def.objectives[name]) { this.objective = this.def.objectives[name]; G.ui.objective(this.objective, true); }
    this.tasks.fire(name);
    const groups = this.def.triggers[name]; if (!groups) return;
    const TY = { z: 'shambler', r: 'runner', s: 'spitter', b: 'brute' }, D = G.diff; let n = 0;
    for (const gi of groups) {
      const cells = this.spawns[gi] || [], list = this.def.groups[gi];
      cells.forEach((cell, i) => {
        const reps = 1 + (D.count > 1 && Math.random() < D.count - 1 ? 1 : 0) + (D.count > 1.5 ? 1 : 0);
        for (let k = 0; k < reps; k++) { let t = list[(i + k) % list.length]; if (k > 0 && t === 'b') t = 'r'; if (D.count < 1 && t === 'b') t = 'z'; this.queue.push({ t: 0.4 + n * 0.5, type: TY[t], x: cell.x + rand(-0.6, 0.6), z: cell.z + rand(-0.6, 0.6) }); n++; }
      });
    }
    if (n) { Audio.stinger(); G.ui.toast(name.startsWith('boss') ? 'Sie ruft die anderen!' : 'Sie kommen!', 'warn'); G.tension = 1; }
  }

  // ---------- Kollision und Strahlen ----------
  circleSolid(x, z, r) {
    const c0 = Math.floor((x - r) / CELL), c1 = Math.floor((x + r) / CELL), r0 = Math.floor((z - r) / CELL), r1 = Math.floor((z + r) / CELL);
    for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) { if (this.blocked(cc, rr)) return true; if (this.gin && cc >= 0 && rr >= 0 && cc < this.w && rr < this.h && this.geoCircle(rr * this.w + cc, x, z, r)) return true; }
    for (const d of this.doors) { if (d.open > 0.85) continue; const b = d.box; if (x + r > b.minx && x - r < b.maxx && z + r > b.minz && z - r < b.maxz) return true; }
    return false;
  }
  // Standhöhe an einer Stelle: der Boden, oder die Oberkante eines Hindernisses, das der Spieler im Sprung erreicht hat.
  // Das gilt für alles, was niedrig genug ist (Kisten, Fässer, Leitwände, Bänke, Sandsäcke, Tische): man springt darüber hinweg oder landet darauf.
  groundAt(x, z, y) { let g = 0; for (const p of this.props) if (p.solid && p.kind !== 'tree' && p.h <= JUMP_H && p.h <= y + 0.14 && Math.hypot(x - p.x, z - p.z) < p.r + 0.12) g = Math.max(g, p.h); return g; }
  moveCircle(p, dx, dz, r, y = 0) {
    let hit = 0;
    if (this.circleSolid(p.x + dx, p.z, r)) hit |= 1; else p.x += dx;
    if (this.circleSolid(p.x, p.z + dz, r)) hit |= 2; else p.z += dz;
    for (const pr of this.props) {
      if (!pr.solid || (y > 0 && pr.h <= JUMP_H && pr.h <= y + 0.14)) continue; const ddx = p.x - pr.x, ddz = p.z - pr.z, rr = r + pr.r, d2 = ddx * ddx + ddz * ddz;
      if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2), nx = pr.x + ddx / d * rr, nz = pr.z + ddz / d * rr; if (!this.circleSolid(nx, nz, r)) { p.x = nx; p.z = nz; } hit |= 4; }
    }
    return hit;
  }
  // exact: für Schüsse. Fahrzeuge und Kisten werden dann an ihrer wirklichen Form getroffen statt an der runden Hülle der Kollision.
  raycast(o, d, max = 100, exact = false) {
    let best = max, nx = 0, ny = 0, nz = 0, kind = null, prop = null, door = null, surf = null;
    if (d.y < -1e-5) { let t = -o.y / d.y; if (this.isPit(Math.floor((o.x + d.x * t) / CELL), Math.floor((o.z + d.z * t) / CELL))) t = (-PIT - o.y) / d.y; if (t < best) { best = t; ny = 1; kind = 'floor'; } }
    if (this.theme.ceil && d.y > 1e-5) { const t = (this.H - o.y) / d.y; if (t < best) { best = t; ny = -1; kind = 'ceil'; } }
    let cx = Math.floor(o.x / CELL), cz = Math.floor(o.z / CELL); const sx = d.x > 0 ? 1 : -1, sz = d.z > 0 ? 1 : -1;
    const tdx = d.x !== 0 ? CELL / Math.abs(d.x) : Infinity, tdz = d.z !== 0 ? CELL / Math.abs(d.z) : Infinity;
    let tx = d.x !== 0 ? (d.x > 0 ? (cx + 1) * CELL - o.x : o.x - cx * CELL) / Math.abs(d.x) : Infinity, tz = d.z !== 0 ? (d.z > 0 ? (cz + 1) * CELL - o.z : o.z - cz * CELL) / Math.abs(d.z) : Infinity;
    const GN = this.gin ? { nx: 0, nz: 0 } : null, geo = () => { if (cx < 0 || cz < 0 || cx >= this.w || cz >= this.h) return; const t = this.geoRay(cz * this.w + cx, o.x, o.z, d.x, d.z, best, o.y, d.y, GN); if (t >= 0) { best = t; nx = GN.nx; ny = 0; nz = GN.nz; kind = 'wall'; } };
    if (GN) geo();
    for (let i = 0; i < 160; i++) {
      if (GN && i) geo();
      if (tx < tz) { const t = tx; tx += tdx; cx += sx; if (t >= best) break; if (this.isWall(cx, cz)) { if (o.y + d.y * t <= this.H) { best = t; nx = -sx; ny = 0; nz = 0; kind = 'wall'; } break; } }
      else { const t = tz; tz += tdz; cz += sz; if (t >= best) break; if (this.isWall(cx, cz)) { if (o.y + d.y * t <= this.H) { best = t; nx = 0; ny = 0; nz = -sz; kind = 'wall'; } break; } }
    }
    for (const D of this.doors) { if (D.open > 0.85) continue; const t = rayBox(o, d, D.box); if (t !== null && t < best) { best = t; kind = 'door'; door = D; ny = 0; if (D.alongX) { nx = 0; nz = d.z > 0 ? -1 : 1; } else { nz = 0; nx = d.x > 0 ? -1 : 1; } } }
    const a = d.x * d.x + d.z * d.z;
    if (a > 1e-8) for (const p of this.props) {
      if (!p.solid || (exact && p.car)) continue; const pr = exact && p.rr ? p.rr : p.r, ox = o.x - p.x, oz = o.z - p.z, b = ox * d.x + oz * d.z, c = ox * ox + oz * oz - pr * pr, disc = b * b - a * c; if (disc < 0) continue;
      const t = (-b - Math.sqrt(disc)) / a; if (t < 0 || t >= best) continue; const y = o.y + d.y * t; if (y < 0 || y > p.h) continue;
      if (exact && p.boxes) { let bt = -1; for (const bx of p.boxes) { const q = rayOBB(o, d, bx, bt < 0 ? best : bt, BN); if (q >= 0) { bt = q; nx = BN.x; ny = BN.y; nz = BN.z; } } if (bt < 0) continue; best = bt; kind = 'prop'; prop = p; door = null; surf = null; continue; }
      best = t; nx = (ox + d.x * t) / pr; ny = 0; nz = (oz + d.z * t) / pr; kind = 'prop'; prop = p; door = null; surf = null;
    }
    if (exact) for (const car of this.cars) {
      const ox = o.x - car.x, oz = o.z - car.z, b = ox * d.x + oz * d.z, tt = a > 1e-8 ? -b / a : 0, px = ox + d.x * tt, pz = oz + d.z * tt; if (px * px + pz * pz > 12 || (a > 1e-8 && tt - 3.5 / Math.sqrt(a) > best)) continue;
      const h = carRay(car, o, d, best); if (h) { best = h.distance; nx = RN.x; ny = RN.y; nz = RN.z; kind = 'prop'; prop = car; door = null; surf = h.glass ? 'glass' : 'car'; }
    }
    if (!kind) return null;
    return { t: best, x: o.x + d.x * best, y: o.y + d.y * best, z: o.z + d.z * best, nx, ny, nz, kind, prop, door, surf };
  }
  los(x0, z0, x1, z1) {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz); if (len < 0.01) return true;
    const steps = Math.ceil(len / 0.7);
    for (let i = 1; i < steps; i++) { const x = x0 + dx * i / steps, z = z0 + dz * i / steps, c = Math.floor(x / CELL), r = Math.floor(z / CELL); if (this.isWall(c, r)) return false; if (this.gin && c >= 0 && r >= 0 && c < this.w && r < this.h && (this.geoRay(r * this.w + c, x0, z0, dx, dz, 1, 0, 0, null) >= 0 || (this.gin[r * this.w + c] === 1 && !this.gE[r * this.w + c]))) return false; const d = this.doorAt(c, r); if (d && d.open < 0.5) return false; }
    return true;
  }
  updateFlow(px, pz) {
    const W = this.w, pc = Math.floor(px / CELL), pr = Math.floor(pz / CELL), start = pr * W + pc; if (start === this.flowCell && !this.flowDirty) return;
    this.flowCell = start; this.flowDirty = false; const f = this.flow; f.fill(-1); if (this.blocked(pc, pr)) return;
    const q = [start]; f[start] = 0; // steht der Spieler dicht an einer Hauswand, zählt sein Feld trotzdem als Ziel
    for (let i = 0; i < q.length; i++) {
      const cur = q[i], c = cur % W, r = (cur - c) / W, d = f[cur] + 1;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = c + dc, nr = r + dr; if (this.navBlocked(nc, nr)) continue; const ni = nr * W + nc; if (f[ni] >= 0) continue;
        const door = this.doorAt(nc, nr); if (door && door.lock && door.open < 0.5) continue;
        f[ni] = d; q.push(ni);
      }
    }
  }
  flowAt(c, r) { return (c < 0 || r < 0 || c >= this.w || r >= this.h) ? -1 : this.flow[r * this.w + c]; }

  // ---------- Interaktion ----------
  openDoor(d, byPlayer) {
    if (d.opening || d.open > 0) return true;
    if (d.lock) {
      if (!byPlayer) return false;
      { const gm = this.tasks.lock(true); if (gm) { if (this.denyT <= 0) { this.denyT = 2.2; Audio.deny(); G.ui.toast(gm, 'warn'); } return false; } }
      if (!G.player.keys.has(d.lock)) { if (this.denyT <= 0) { this.denyT = 2.2; Audio.deny(); G.ui.toast(`Verriegelt. ${KEYNAME[d.lock]} benötigt.`, 'warn'); } return false; }
      G.ui.toast(`${KEYNAME[d.lock]} benutzt`); Audio.pickup('key');
    }
    d.opening = true; d.sm.emissive.set(0x35ff6a); Audio.door(d, this.theme.door === 'rust');
    if (d.lock) this.trigger('door:' + (d.lock === 'x' ? 'R' : 'U'));
    return true;
  }
  damageProp(p, dmg) {
    if (p.kind === 'car') { this.dress.hitCar(p, dmg); return; }
    if (!p.hp || p.hp <= 0) return; p.hp -= dmg; if (p.kind === 'nest') { FX.blood(new THREE.Vector3(p.x + rand(-0.4, 0.4), rand(0.4, 1), p.z + rand(-0.4, 0.4)), { x: rand(-1, 1), y: 1, z: rand(-1, 1) }, 8); if (Math.random() < 0.3) Audio.impact({ x: p.x, y: 0.6, z: p.z }, 'flesh'); } if (p.hp > 0) return;
    p.solid = false; for (const m of p.meshes) m.visible = false; if (p.decals) for (const m of p.decals) if (m.userData.owner === p) m.visible = false; // Einschusslöcher verschwinden mit dem Gegenstand
    if (p.onDead) { p.onDead(); return; }
    if (p.kind === 'barrel') this.blast(new THREE.Vector3(p.x, 0.6, p.z), { r: 6.5, dmg: 320, self: 75, src: 'barrel' });
    else { const pos = new THREE.Vector3(p.x, 0.6, p.z); for (let i = 0; i < 4; i++) FX.impact(pos.set(p.x + rand(-0.4, 0.4), rand(0.2, 1), p.z + rand(-0.4, 0.4)), { x: rand(-1, 1), y: 1, z: rand(-1, 1) }, 'wood'); Audio.impact({ x: p.x, y: 0.5, z: p.z }, 'wood'); if (Math.random() < 0.55) this.drop(p.x, p.z, true); }
  }
  // Explosion an einem Ort: Bild und Ton, Schaden an Gegnern und Spieler, Kettenreaktionen (Fässer, Kisten, Fahrzeuge).
  // o: r Radius, dmg Schaden im Zentrum, self Höchstschaden am Spieler, k Größe des Effekts, src Auslöser
  blast(pos, o = {}) {
    const r = o.r || 6.5, k = o.k || 1, x = pos.x, z = pos.z, pl = G.player; FX.explosion(pos, k); Audio.explosion(pos, k);
    const kills = G.en.explode(pos, r, o.dmg || 320);
    const d = Math.hypot(pl.pos.x - x, pl.pos.z - z), rs = r * 0.92; if (d < rs && this.los(x, z, pl.pos.x, pl.pos.z)) { pl.hurt((o.self || 75) * (1 - d / rs), pos, true); if (d > 0.05) { const kb = 7 * (1 - d / rs); pl.kx += (pl.pos.x - x) / d * kb; pl.kz += (pl.pos.z - z) / d * kb; } }
    if (d < r * 1.6) Audio.deafen(clamp(1.25 - d / (r * 1.3), 0.15, 1));
    G.en.noise(x, z, 12); this.dress.blast(x, z, r);
    for (const p of this.props) if (p.kind === 'barrel' && p.solid && Math.hypot(p.x - x, p.z - z) < r * 0.77) { p.solid = false; this.boom.push({ t: rand(0.12, 0.3), p }); }
    for (const p of this.props) if (p.kind === 'crate' && p.solid && Math.hypot(p.x - x, p.z - z) < r * 0.62) this.damageProp(p, 200);
    for (const p of this.props) if (p.kind === 'nest' && p.solid && Math.hypot(p.x - x, p.z - z) < r * 0.85) this.damageProp(p, 400);
    for (const c of this.cars) { const dc = Math.hypot(c.x - x, c.z - z); if (dc < r * 0.8 && c !== o.car) this.dress.hitCar(c, 520 * (1.1 - dc / (r * 0.8)), true); }
    // Viele Treffer auf einmal oder eine Explosion in nächster Nähe: kurze Zeitlupe
    if (G.settings.cine !== false && !pl.dead && (kills >= 3 || (kills >= 2 && o.src === 'grenade') || (o.src === 'car' && d < 16))) G.bt = 1.15;
    G.stats.blasts = (G.stats.blasts || 0) + 1; if (o.src === 'grenade') G.stats.grenadeKills = (G.stats.grenadeKills || 0) + kills;
    return kills;
  }
  explode(x, z) { return this.blast(new THREE.Vector3(x, 0.6, z), { r: 6.5, dmg: 320, self: 75, src: 'barrel' }); }
  // Nächstes Ziel für das Radar: die Karte zu einem verschlossenen Tor, dann das Tor selbst, dann die Endgegnerin oder der Ausgang
  goal() { const pl = G.player; { const g = this.tasks.goal(pl, 0); if (g) return g; }
    for (const lock of ['x', 'y']) { const d = this.doors.find(d => d.lock === lock && !d.opening && d.open === 0); if (!d) continue;
      if (!pl.keys.has(lock)) { const k = this.pickups.find(p => p.ch === lock && !p.taken); if (k) return { x: k.x, z: k.z, label: lock === 'x' ? 'Rote Karte' : 'Blaue Karte' }; continue; }
      if (this.tasks.lock(true)) { const g = this.tasks.goal(pl, 1); if (g) return g; } // das Tor geht erst auf, wenn die Aufgabe davor erledigt ist
      return { x: d.x, z: d.z, label: 'Tor' }; }
    { const g = this.tasks.goal(pl, 1); if (g) return g; }
    if (this.bossAlive && this.boss && !this.boss.dead) return { x: this.boss.pos.x, z: this.boss.pos.z, label: 'Probandin Null' };
    return this.exit ? { x: this.exit.x, z: this.exit.z, label: 'Ausgang' } : null; }
  // Radar: Ziel und wache Gegner in den Blickraum des Spielers drehen (rechts, voraus); alle paar Bilder neu gezeichnet
  radar(pl) { if (!G.ui.radar || (this.radT = (this.radT || 0) + 1) % 3) return; const sy = Math.sin(pl.yaw), cy = Math.cos(pl.yaw), rel = (x, z) => { const dx = x - pl.pos.x, dz = z - pl.pos.z; return [dx * cy - dz * sy, -dx * sy - dz * cy]; }, pts = [];
    for (const e of G.enemies) { if (e.dead || !e.active) continue; const [u, v] = rel(e.pos.x, e.pos.z); pts.push([u, v, e.type === 'brute' || e.type === 'boss' ? 2 : 1]); }
    const g = this.goal(); let go = null; if (g) { const [u, v] = rel(g.x, g.z); go = { u, v, d: Math.hypot(u, v), label: g.label }; }
    G.ui.radar(pl.yaw, pts, go, pl.pos.x, pl.pos.z); }
  // Bildschirmmarke für die nächste Waffe, die der Spieler noch nicht besitzt (bis 90 m); am Bildrand, wenn sie außerhalb des Blickfelds liegt
  markWeapon(pl) {
    let best = null, bd = 90; for (const p of this.pickups) { if (p.taken || !GUNS[p.ch] || G.weapons.state[GUNS[p.ch]].owned) continue; const d = Math.hypot(p.x - pl.pos.x, p.z - pl.pos.z); if (d < bd) { bd = d; best = p; } }
    if (!best || bd < 2.5 || !G.ui.mark) { G.ui.mark && G.ui.mark(null); return; }
    const cam = G.camera, v = MARK.set(best.x, 1.7, best.z).applyMatrix4(cam.matrixWorldInverse), behind = v.z > -0.1; v.applyMatrix4(cam.projectionMatrix); let x = v.x, y = v.y;
    if (behind) { x = -x; y = -y; } let edge = behind || Math.abs(x) > 0.9 || Math.abs(y) > 0.8;
    if (edge) { const k = Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.8, 1e-3); x /= k; y /= k; if (behind) y = Math.min(y, 0); }
    G.ui.mark(G.weapons.defs[GUNS[best.ch]].short, 50 + x * 50, 50 - y * 50, Math.round(bd), edge);
  }
  drop(x, z, generous) { // Beute: Munition für vorhandene Waffen oder selten ein Verbandskasten
    const own = G.weapons.owned().filter(id => id !== 'knife'), map = { pistol: 'a', shotgun: 'h', smg: 'm', rifle: 'f', magnum: 'g' };
    const q = Math.random(), ch = q < (generous ? 0.25 : 0.12) ? '+' : q > (generous ? 0.86 : 0.93) && Grenades.n < GRENADE.max ? '*' : map[pick(own)]; this.addPickup(ch, x + rand(-0.3, 0.3), z + rand(-0.3, 0.3), true);
  }
  collect(p) {
    const pl = G.player, ch = p.ch;
    if (p.task) p.task(p);
    else if (AMMO[ch]) { const [id, n, name] = AMMO[ch], amt = Math.max(1, Math.round(n * G.diff.ammo * (p.dropped ? 0.5 : 1))); G.weapons.addAmmo(id, amt); G.ui.toast(`+${amt} ${name}`); Audio.pickup('ammo'); }
    else if (ch === '*') { if (!Grenades.add(1)) return false; G.ui.toast('Handgranate aufgenommen'); Audio.pickup('ammo'); }
    else if (ch === '+') { if (pl.medkits >= 3) { if (pl.hp >= 100) return false; pl.heal(60); } else pl.medkits++; G.ui.toast('Verbandskasten aufgenommen'); Audio.pickup('med'); }
    else if (KEYNAME[ch]) { pl.keys.add(ch); G.ui.toast(`${KEYNAME[ch]} gefunden`, 'key'); Audio.pickup('key'); this.trigger('key:' + ch); }
    else if (GUNS[ch]) { G.weapons.give(GUNS[ch], true); G.ui.toast(`${p.label} aufgenommen`, 'key'); Audio.pickup('weapon'); }
    p.taken = true; this.group.remove(p.grp); return true;
  }
  // Nächstes Ziel für die Interaktionstaste (Dokument oder Ausgang)
  interactable() {
    const pl = G.player;
    for (const n of this.notes) if (Math.hypot(n.x - pl.pos.x, n.z - pl.pos.z) < 1.9) return { kind: 'note', n, label: 'Dokument lesen' };
    { const ti = this.tasks.interactable(pl); if (ti) return ti; }
    if (this.exit && Math.hypot(this.exit.x - pl.pos.x, this.exit.z - pl.pos.z) < 2.2) return this.bossAlive ? { kind: 'locked', label: 'Das Tor ist blockiert' } : this.tasks.lock() ? { kind: 'locked', label: 'Noch gesperrt', msg: this.tasks.lock() } : { kind: 'exit', label: this.def.id === 'garden' ? 'Kapelle verlassen' : this.def.id === 'works' ? 'Zum Bahndamm' : 'Weiter nach unten' };
    return null;
  }

  update(dt) {
    const pl = G.player, T = this.theme, t = G.time; this.denyT -= dt;
    for (const d of this.doors) {
      if (!d.opening && d.open === 0 && Math.abs(pl.pos.x - d.x) < 2.1 && Math.abs(pl.pos.z - d.z) < 2.1) this.openDoor(d, true);
      if (d.opening) { d.open = Math.min(1, d.open + dt / 0.9); d.slab.position.x = smooth(0, 1, d.open) * (CELL - 0.08); if (d.open >= 0.85) this.flowDirty = true; if (d.open >= 1) d.opening = false; }
    }
    this.markWeapon(pl); this.radar(pl); this.tasks.update(dt, pl);
    for (const p of this.pickups) {
      if (p.taken) continue; p.t += dt;
      if (p.spin) { p.grp.rotation.y += dt * 1.4; }
      if (Math.hypot(p.x - pl.pos.x, p.z - pl.pos.z) < 1.15) this.collect(p);
    }
    for (let i = this.queue.length - 1; i >= 0; i--) { const s = this.queue[i]; s.t -= dt; if (s.t <= 0) { this.queue.splice(i, 1); const e = G.en.spawn(s.type, s.x, s.z, { active: true }); FX.blood(new THREE.Vector3(s.x, 0.3, s.z), { x: 0, y: 1, z: 0 }, 6); if (e && Math.random() < 0.5) Audio.voice(e.pos, 'alert'); } }
    for (let i = this.boom.length - 1; i >= 0; i--) { const b = this.boom[i]; b.t -= dt; if (b.t <= 0) { this.boom.splice(i, 1); for (const m of b.p.meshes) m.visible = false; this.explode(b.p.x, b.p.z); } }
    this.updateLamps(dt, pl.pos.x, pl.pos.z); this.dress.update(dt);
    if (this.exit) { const on = !this.bossAlive && !this.tasks.lock(); this.exit.mat.emissiveIntensity = on ? 1.6 + Math.sin(t * 3) * 0.8 : 0.1; this.exit.glow.material.opacity = on ? 0.25 : 0.03; }
    if (T.moon) {
      // Das Schattenbild folgt dem Spieler in ganzen Bildpunkt-Schritten: so flimmern die Schattenkanten beim Gehen nicht
      const sd = this.sunDir, tp = this.moon.target.position.set(pl.pos.x, 0, pl.pos.z); if (this.shR) { const k = this.shTex, a = tp.dot(this.shR), b = tp.dot(this.shU); tp.addScaledVector(this.shR, Math.round(a / k) * k - a).addScaledVector(this.shU, Math.round(b / k) * k - b); }
      this.moon.position.set(tp.x + sd.x * 60, tp.y + sd.y * 60, tp.z + sd.z * 60); this.moonSprite.position.set(pl.pos.x + 130, 150, pl.pos.z + 85);
      if (this.sky) { this.sky.position.set(pl.pos.x, 1.6, pl.pos.z); this.sky.material.uniforms.uT.value = t; }
      this.lightning -= dt; if (T.rain && this.lightning <= 0) { this.lightning = rand(9, 22); this.flashT = 0.45; setTimeout(() => Audio.thunder(), rand(300, 1800)); }
      let f = 0; if (this.flashT > 0) { this.flashT -= dt; f = (this.flashT > 0.36 || (this.flashT < 0.26 && this.flashT > 0.16)) ? 1 : 0.15; }
      this.moon.intensity = this.sunI + f * 5; this.hemi.intensity = T.hemi[2] + f * 3.5;
    }
    this.flowT -= dt; if (this.flowT <= 0) { this.flowT = 0.2; this.updateFlow(pl.pos.x, pl.pos.z); }
    if (this.boss && this.bossAlive) {
      const hp = this.boss.hp / this.boss.maxHp * 100;
      for (const m of [70, 40]) if (hp <= m && !this.bossMarks[m]) { this.bossMarks[m] = true; this.trigger('boss:' + m); }
    }
  }
  // Lampen: flackern, und die nächstgelegenen bekommen echte Lichtquellen aus dem Pool
  updateLamps(dt, px, pz) {
    const t = G.time;
    // Schattenbilder abwechselnd erneuern: Sonne oder Mond in den geraden, Lampen in den ungeraden Bildern (Stufe Ultra: jedes Bild).
    // Die Welt steht still, nur Figuren bewegen sich – ihr Schatten läuft dann ein Bild nach, was nicht auffällt, aber viel Rechenzeit spart.
    { const n = this.shTick = (this.shTick || 0) + 1, all = !!G.q.shadowEvery || n < 4; if (this.moon && this.moon.castShadow) this.moon.shadow.needsUpdate = all || (n & 1) === 0; for (const s of this.shSlots) s.L.shadow.needsUpdate = all || (n & 1) === 1; }
    for (const l of this.lamps) {
      let v = 1;
      if (l.flicker) { l.dark -= dt; if (l.dark > 0) v = 0.05; else { v = 0.75 + 0.25 * Math.sin(t * 31 + l.ph) * Math.sin(t * 7.3 + l.ph); if (Math.random() < dt * 0.8) l.dark = rand(0.05, 0.5); } }
      if (l.red) v = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(t * 3.2 + l.ph), 2);
      if (l.blue) v = beacon(t, l.blue * 2 - 2) || beacon(t, l.blue * 2 - 1) ? 1 : 0.02; // Blaulicht: der Lichtschein blitzt im Takt des Balkens
      l.v = v; l.em.emissiveIntensity = (0.3 + 4 * v) * (this.theme.day ? 0.02 : 1); l.d = Math.hypot(l.x - px, l.z - pz); l.sk = 0; if (l.cone) l.cone.material.uniforms.uI.value = 0.2 * v;
    }
    const near = this.lamps.slice().sort((a, b) => a.d - b.d);
    const want = near.filter(l => !l.red && !l.blue).slice(0, this.shSlots.length);
    for (const s of this.shSlots) { // sanft umblenden, wenn eine andere Lampe näher rückt
      if (s.lamp && want.includes(s.lamp)) s.k = Math.min(1, s.k + dt * 3);
      else { s.k = Math.max(0, s.k - dt * 4); if (s.k === 0) s.lamp = want.find(l => !this.shSlots.some(o => o.lamp === l)) || null; }
      const l = s.lamp; if (!l) { s.L.intensity = 0; continue; }
      s.L.position.set(l.x, l.y - 0.05, l.z); s.L.target.position.set(l.x, 0, l.z); s.L.color.set(l.color); l.sk = s.k * smooth(12, 8, l.d); s.L.intensity = l.base * l.v * 1.5 * l.sk;
    }
    for (let i = 0; i < this.pool.length; i++) { const L = this.pool[i], l = near[i]; if (!l) { L.intensity = 0; continue; } L.position.set(l.x, l.y, l.z); L.color.set(l.color); L.intensity = l.base * l.v * smooth(30, 20, l.d) * (1 - 0.45 * l.sk); }
  }
  dispose() {
    G.scene.remove(this.group);
    for (const g of this.geos) g.dispose(); this.dress.dispose(); if (this.refl) this.refl.userData.free();
    if (this.moon && this.moon.shadow.map) this.moon.shadow.map.dispose();
    carEnv(null); if (this.carEnvTex) this.carEnvTex.dispose();
    if (this.sky) this.sky.material.dispose(); if (this.skyTexture) this.skyTexture.dispose(); if (this.envTex) { this.envTex.dispose(); if (G.scene.environment === this.envTex) G.scene.environment = G.envRoom; }
  }
}
