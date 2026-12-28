// Effekte: Partikel (Blut, Funken, Rauch, Staub), Decals, Hülsen, Fleischbrocken, Leuchtspuren, Blitzlichter, Regen.
import * as THREE from 'three';
import { G, rand, clamp, pick } from './state.js';
import { sprite, mat, fxTex, fxImg } from './textures.js';
import { lib, sever } from './anatomy.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const VS = `
attribute vec4 pcolor; attribute float psize; attribute vec2 paux; varying vec4 vC; varying float vTex, vRot, vSoft;
uniform float uScale, uAmbient, uFlash, uFogD; uniform int uMode;
void main(){
  vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
  float d = max(-mv.z, 0.05); gl_PointSize = min(psize * uScale / d, 640.0);
  vec3 dir = normalize(mv.xyz); float cone = smoothstep(0.84, 0.97, -dir.z) * uFlash * min(1.0, 26.0/(d*d+1.0));
  float lit = uMode==1 ? 1.0 : (uMode==2 ? cone : (uMode==3 ? min(uAmbient + cone*1.1, 1.25) : min(uAmbient + cone*1.6, 1.35)));
  float fog = exp(-uFogD*uFogD*d*d);
  float near = uMode==2 ? smoothstep(0.9, 2.6, d) : (paux.x > 0.5 ? smoothstep(0.25, 1.1, d) : 1.0); // Schwaden blenden dicht vor der Kamera aus, statt das Bild zu verdecken
  vC = vec4(pcolor.rgb*lit, pcolor.a*fog*near); vTex = paux.x; vRot = paux.y; vSoft = paux.x > 0.5 ? clamp(psize * 0.55, 0.12, 1.4) : 0.0;
}`;
// Schwaden (Rauch, Dampf, Staub, Flammen) tragen eine Wolkenform aus dem Atlas, drehen sich und blenden an Boden und Wänden weich aus
// (Vergleich mit der Szenentiefe des vorigen Bildes aus der Umgebungsverschattung). Tropfen und Funken bleiben runde Punkte.
const FS = `
varying vec4 vC; varying float vTex, vRot, vSoft; uniform float uHard, uSoft, uNear, uFar; uniform sampler2D uTex, uDepth; uniform vec2 uRes2;
float lin(float z){ return uNear * uFar / (uFar - z * (uFar - uNear)); }
void main(){
  float a; vec3 c = vC.rgb;
  if (vTex < 0.5) { float r = length(gl_PointCoord-0.5)*2.0; a = smoothstep(1.0,mix(0.25,0.8,uHard),r)*vC.a; }
  else {
    vec2 p = gl_PointCoord - 0.5; float sn = sin(vRot), cs = cos(vRot); p = vec2(cs*p.x - sn*p.y, sn*p.x + cs*p.y); if (dot(p,p) > 0.25) discard;
    float k = vTex - 1.0; vec4 t = texture2D(uTex, (p + 0.5 + vec2(mod(k, 2.0), floor(k * 0.5))) * 0.5);
    a = min(1.0, t.a * 1.7) * vC.a; c *= 0.62 + 0.6 * t.r;
    if (uSoft > 0.5) a *= clamp((lin(texture2D(uDepth, gl_FragCoord.xy / uRes2).x) - lin(gl_FragCoord.z)) / vSoft, 0.0, 1.0);
  }
  if(a<0.004) discard; gl_FragColor = vec4(c*a, a);
}`;
// Wolkenformen: vier Varianten in einem Atlas. Alpha = Dichte mit ausgefranstem Rand, Rot = Helligkeit im Inneren
let cloudTex = null;
function clouds() {
  if (cloudTex) return cloudTex; const N = 128, S = N * 2, data = new Uint8Array(S * S * 4);
  const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const vn = (x, y, s) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
  const fbm = (x, y, s) => vn(x, y, s) * 0.5 + vn(x * 2.1, y * 2.1, s + 7) * 0.27 + vn(x * 4.3, y * 4.3, s + 13) * 0.15 + vn(x * 8.7, y * 8.7, s + 29) * 0.08;
  for (let cell = 0; cell < 4; cell++) { const ox = (cell & 1) * N, oy = (cell >> 1) * N, sd = 11 + cell * 37;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N - 0.5, v = y / N - 0.5, n = fbm(u * 5 + 20, v * 5 + 20, sd), r = Math.hypot(u, v) * 2 + (fbm(u * 3 + 50, v * 3 + 50, sd + 3) - 0.5) * 0.7; // Rand vom Rauschen verbeult
      const edge = Math.max(0, Math.min(1, (0.92 - r) / 0.55)), dens = Math.max(0, Math.min(1, (n * 1.9 - 0.45))) * edge * edge * (3 - 2 * edge), i = ((oy + y) * S + ox + x) * 4;
      data[i] = Math.round(255 * Math.max(0, Math.min(1, 0.25 + fbm(u * 7 + 80, v * 7 + 80, sd + 5) * 1.1))); data[i + 1] = data[i]; data[i + 2] = data[i]; data[i + 3] = Math.round(255 * dens); } }
  cloudTex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat); cloudTex.magFilter = THREE.LinearFilter; cloudTex.minFilter = THREE.LinearMipmapLinearFilter; cloudTex.generateMipmaps = true; cloudTex.needsUpdate = true; return cloudTex;
}

class PSys {
  constructor(max, mode) {
    this.max = max; this.cur = 0;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max);
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max); this.drag = new Float32Array(max); this.grow = new Float32Array(max); this.a0 = new Float32Array(max); this.flag = new Uint8Array(max); this.aux = new Float32Array(max * 2); this.spin = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 4)); g.setAttribute('psize', new THREE.BufferAttribute(this.size, 1)); g.setAttribute('paux', new THREE.BufferAttribute(this.aux, 2));
    this.uniforms = { uScale: { value: 500 }, uAmbient: { value: 0.3 }, uFlash: { value: 1 }, uFogD: { value: 0.04 }, uMode: { value: mode }, uHard: { value: mode === 3 ? 1 : 0 }, uTex: { value: clouds() }, uDepth: { value: null }, uRes2: { value: new THREE.Vector2(1, 1) }, uSoft: { value: 0 }, uNear: { value: 0.08 }, uFar: { value: 220 } }; this.soft = false;
    // Vormultipliziertes Alpha: eine Formel für normale und additive Partikel
    const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: mode === 1 || mode === 2 ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = 5; this.geo = g;
    // Die Szenentiefe gilt nur für die Hauptkamera – in der Spiegelung und anderen Nebenbildern ohne weiches Ausblenden
    this.points.onBeforeRender = (r, sc, cam) => { const v = this.soft && cam === G.camera ? 1 : 0; if (this.uniforms.uSoft.value !== v) { this.uniforms.uSoft.value = v; m.uniformsNeedUpdate = true; } };
  }
  // tex: 0 runder Punkt, 1 Wolkenform, -1 selbst entscheiden (alles, was wächst und nicht winzig ist, gilt als Schwade)
  spawn(x, y, z, vx, vy, vz, life, size, r, g, b, a, grav = 0, drag = 0, grow = 0, flag = 0, tex = -1) {
    const i = this.cur; this.cur = (i + 1) % this.max; const puff = tex < 0 ? (grow > 0 && size >= 0.04 && !flag) : tex > 0; this.aux[i * 2] = puff ? 1 + (i & 3) : 0; this.aux[i * 2 + 1] = Math.random() * 6.283; this.spin[i] = puff ? (Math.random() - 0.5) * 1.1 : 0;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = this.maxLife[i] = life; this.size[i] = size; this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = a; this.a0[i] = a;
    this.grav[i] = grav; this.drag[i] = drag; this.grow[i] = grow; this.flag[i] = flag;
  }
  update(dt) {
    const { pos, vel, life, maxLife, size, col } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt; if (life[i] <= 0) { size[i] = 0; col[i * 4 + 3] = 0; continue; }
      const j = i * 3; vel[j + 1] -= this.grav[i] * dt; const dr = Math.max(0, 1 - this.drag[i] * dt); vel[j] *= dr; vel[j + 1] *= dr; vel[j + 2] *= dr;
      pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt; size[i] = Math.max(0, size[i] + this.grow[i] * dt); this.aux[i * 2 + 1] += this.spin[i] * dt;
      col[i * 4 + 3] = this.a0[i] * Math.min(1, life[i] / maxLife[i] * 2.5);
      if (this.flag[i] && pos[j + 1] < 0.03) { if (this.flag[i] === 1 && Math.random() < 0.3) FX.decal('blood' + (1 + (i % 3)), pos[j], 0.012, pos[j + 2], 0, 1, 0, rand(0.15, 0.5)); life[i] = 0; size[i] = 0; col[i * 4 + 3] = 0; }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.pcolor.needsUpdate = true; this.geo.attributes.psize.needsUpdate = true; this.geo.attributes.paux.needsUpdate = true;
  }
  clear() { this.life.fill(0); this.size.fill(0); }
}

const V = new THREE.Vector3(), V2 = new THREE.Vector3(), Qt = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
let lit, add, dust, drops, decals = [], decalCur = 0, decalMats = {}, pools = [], shells = [], gibs = [], gibGeos = [], limbs = [], tracers = [], muzzleL, boomL, rain = null, rainPos = null, group, balls = [], rings = [], debris = [], burns = [], lensEl = null, lensN = 0;

// Untergrund: Staubmenge und Farbe
const DUST = { tiles: [0.5, 0.6, 0.57, 0.5], concrete: [0.25, 0.42, 0.42, 0.39], labfloor: [0.1, 0.6, 0.6, 0.6], ground: [1.25, 0.5, 0.4, 0.27], cobble: [0.8, 0.66, 0.61, 0.52] }; // heller als der Boden: aufgewirbelter Staub fängt das Licht


// Flammen: Flächen, die sich um die Hochachse zur Kamera drehen. Sie zeigen eine Bildfolge aus einer Feuersimulation (80 bzw. 64 Einzelbilder,
// CC0, siehe LIZENZEN.md); jede Fläche läuft mit eigenem Versatz und eigenem Tempo, zwischen zwei Bildern wird überblendet.
// Fehlt die Bildfolge und für ruhige Flammen (Kerzen) entsteht die Form aus aufsteigendem Rauschen.
const FLV = `
attribute vec3 aC; attribute vec2 aS; uniform float uT, uK, uFogD; varying vec2 vUv; varying float vPh, vFog;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0); vec3 toC = cameraPosition - w.xyz; vec3 r = normalize(vec3(toC.z, 0.0, -toC.x) + vec3(1e-5, 0.0, 0.0));
  float lean = sin(uT * 1.3 + aC.z * 40.0) * 0.07 * aC.y;
  w.xyz += r * (aC.x + lean) * aS.x * uK + vec3(0.0, aC.y * aS.y * uK, 0.0);
  vUv = vec2(aC.x + 0.5, aC.y); vPh = aC.z; vec4 mv = viewMatrix * w; vFog = exp(-uFogD * uFogD * mv.z * mv.z); gl_Position = projectionMatrix * mv;
}`;
const FLF = `
uniform float uT, uCalm, uSoft, uNear, uFar, uHas; uniform sampler2D uDepth, uFlip; uniform vec2 uRes2; uniform vec3 uGrid; varying vec2 vUv; varying float vPh, vFog;
vec3 cell(float i, vec2 uv){ float c = mod(i, uGrid.x), r = floor(i / uGrid.x + 0.001); return texture2D(uFlip, vec2((c + uv.x) / uGrid.x, 1.0 - (r + 1.0 - uv.y) / uGrid.y)).rgb; }
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < OCT; i++) { s += a * vn(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }
float lin(float z){ return uNear * uFar / (uFar - z * (uFar - uNear)); }
void main(){
  float soft = uSoft > 0.5 ? clamp((lin(texture2D(uDepth, gl_FragCoord.xy / uRes2).x) - lin(gl_FragCoord.z)) / 0.3, 0.0, 1.0) : 1.0;
  if (uHas > 0.5) { // Bildfolge
    vec2 uv = clamp(vec2(fract(vPh * 13.0) > 0.5 ? 1.0 - vUv.x : vUv.x, vUv.y), 0.012, 0.988);
    float fi = mod(uT * (22.0 + 9.0 * fract(vPh * 7.3)) + vPh * uGrid.z, uGrid.z), i0 = floor(fi), i1 = mod(i0 + 1.0, uGrid.z);
    vec3 c = mix(cell(i0, uv), cell(i1, uv), fi - i0); float l = max(c.r, max(c.g, c.b));
    float e = smoothstep(0.0, 0.06, vUv.y) * smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x) * smoothstep(1.0, 0.94, vUv.y) * vFog * soft;
    if (l * e < 0.004) discard;
    gl_FragColor = vec4(c * vec3(1.2, 0.95, 0.72) * (1.3 + 2.2 * l * l) * e, min(1.0, l * 1.9) * 0.74 * e); return; // helle Stellen überstrahlen, dunkle Ränder bleiben durchscheinend
  }
  float x = (vUv.x - 0.5) * 2.0, y = vUv.y, wild = 1.0 - uCalm, t = uT * (0.85 + 0.4 * fract(vPh * 7.3)) + vPh * 31.0;
  // seitliches Züngeln, nach oben stärker
  x += (fbm(vec2(x * 1.3 + vPh * 9.0, y * 1.7 - t * 1.5)) - 0.47) * (0.12 + 0.95 * y) * mix(0.35, 1.15, wild);
  // Grundform: am Fuß bauchig, nach oben spitz
  float wid = mix(0.6 * pow(1.0 - y, 0.7) * smoothstep(-0.02, 0.16, y), 1.45 * pow(y, 0.4) * pow(1.0 - y, 0.8), uCalm) + 0.02, core = 1.0 - abs(x) / wid; // ruhige Flamme: Tropfenform
  // aufsteigendes Rauschen frisst Löcher hinein und reißt oben Zungen ab
  float n = fbm(vec2(x * 2.7 + vPh * 3.0, y * 3.3 - t * 3.0)), n2 = fbm(vec2(x * 6.5 - vPh, y * 7.5 - t * 5.0));
  float f = core * 1.25 - ((0.55 - n) * (0.35 + 1.7 * y) + (0.5 - n2) * 0.3) * wild - y * y * 0.3;
  if (OCT > 3) f -= (0.5 - fbm(vec2(x * 13.0 + vPh * 5.0, y * 12.0 - t * 7.5))) * 0.22 * wild; // feine Fransen am Rand
  float a = smoothstep(0.0, 0.14 + 0.3 * y, f); if (a < 0.004) discard; // zur Spitze hin durchscheinender
  // Hitze: im Inneren und am Fuß am größten, nach oben und zum Rand hin kühler; das feine Rauschen zeichnet dunklere Schlieren hinein
  float h = clamp(f * (1.0 - 0.62 * y * wild) - (0.54 - n2) * 0.95 * wild + 0.06 * sin(t * 9.0), 0.0, 1.3);
  vec3 col = mix(vec3(0.75, 0.07, 0.005), vec3(1.55, 0.36, 0.02), smoothstep(0.02, 0.3, h));
  col = mix(col, vec3(2.1, 0.95, 0.1), smoothstep(0.3, 0.7, h)); col = mix(col, vec3(2.5, 1.75, 0.6), smoothstep(0.75, 1.15, h));
  col = mix(col, vec3(0.25, 0.4, 1.3), uCalm * smoothstep(0.16, 0.0, y) * 0.55); // ruhige Flamme (Kerze): bläulicher Fuß am Docht
  a *= vFog * soft;
  gl_FragColor = vec4(col * a, a * 0.55); // überwiegend leuchtend, deckt den Hintergrund aber leicht ab: so bleibt die Flamme auch vor hellem Tageshimmel sichtbar
}`;
const FT = { value: 0 }, flameSet = new Set(); let burnFl = [];
// Bildfolgen: große Flammen (16 × 5 Bilder), kleine Flammen (16 × 4); die Texturen kommen, sobald die Bilder geladen sind
const FLIP = { big: { name: 'fx_flame', tex: { value: null }, has: { value: 0 }, grid: new THREE.Vector3(16, 5, 80), asp: 0.625 }, small: { name: 'fx_flame2', tex: { value: null }, has: { value: 0 }, grid: new THREE.Vector3(16, 4, 64), asp: 0.5 }, none: { tex: { value: null }, has: { value: 0 }, grid: new THREE.Vector3(1, 1, 1) } };
function flameMesh(items, calm = 0, kind = 'small') { const F = calm > 0 ? FLIP.none : FLIP[kind];
  const n = items.length, P = new Float32Array(n * 12), C = new Float32Array(n * 12), S = new Float32Array(n * 8), I = []; let cx = 0, cy = 0, cz = 0, R = 0;
  items.forEach(([x, y, z, w, h], i) => { const ph = Math.random(); cx += x / n; cy += y / n; cz += z / n;
    for (let k = 0; k < 4; k++) { const o = i * 4 + k; P.set([x, y, z], o * 3); C.set([k & 1 ? 0.5 : -0.5, k & 2 ? 1 : 0, ph], o * 3); S.set([w, h], o * 2); } I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3); });
  for (const [x, y, z, w, h] of items) R = Math.max(R, Math.hypot(x - cx, y - cy, z - cz) + Math.hypot(w, h));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aC', new THREE.BufferAttribute(C, 3)); g.setAttribute('aS', new THREE.BufferAttribute(S, 2)); g.setIndex(I); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), R);
  const u = add.uniforms, U = { uT: FT, uK: { value: 1 }, uCalm: { value: calm }, uFlip: F.tex, uHas: F.has, uGrid: { value: F.grid }, uFogD: u.uFogD, uDepth: u.uDepth, uRes2: u.uRes2, uNear: u.uNear, uFar: u.uFar, uSoft: { value: 0 } };
  const m = new THREE.ShaderMaterial({ vertexShader: FLV, fragmentShader: FLF, uniforms: U, defines: { OCT: G.q.name === 'low' ? 3 : 4 }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 2;
  mesh.onBeforeRender = (r, sc, cam) => { const v = add.soft && cam === G.camera ? 1 : 0; if (U.uSoft.value !== v) { U.uSoft.value = v; m.uniformsNeedUpdate = true; } };
  return mesh;
}
// Explosion als Bildfolge (25 Bilder: Feuerball, der aufquillt, zerreißt und zu dunklem Rauch wird). Links im Bild die Farbe, rechts die Deckkraft.
const BOV = `uniform float uS; varying vec2 vUv; varying float vFog; uniform float uFogD;
void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * uS; vFog = exp(-uFogD * uFogD * mv.z * mv.z); gl_Position = projectionMatrix * mv; }`;
const BOF = `uniform sampler2D uFlip, uDepth; uniform float uF, uA, uSoft, uNear, uFar, uMir; uniform vec2 uRes2; varying vec2 vUv; varying float vFog;
float lin(float z){ return uNear * uFar / (uFar - z * (uFar - uNear)); }
vec4 cell(float i, vec2 uv){ float c = mod(i, 5.0), r = floor(i / 5.0 + 0.001); vec2 p = vec2((c + uv.x) / 5.0, 1.0 - (r + 1.0 - uv.y) / 5.0); return vec4(texture2D(uFlip, vec2(p.x * 0.5, p.y)).rgb, texture2D(uFlip, vec2(p.x * 0.5 + 0.5, p.y)).r); }
void main(){
  vec2 uv = clamp(vec2(uMir > 0.5 ? 1.0 - vUv.x : vUv.x, vUv.y), 0.01, 0.99); float i0 = min(floor(uF), 24.0), i1 = min(i0 + 1.0, 24.0);
  vec4 c = mix(cell(i0, uv), cell(i1, uv), clamp(uF - i0, 0.0, 1.0)); float l = max(c.r, max(c.g, c.b)), k = uA * vFog;
  if (uSoft > 0.5) k *= clamp((lin(texture2D(uDepth, gl_FragCoord.xy / uRes2).x) - lin(gl_FragCoord.z)) / 0.6, 0.0, 1.0);
  if (c.a * k < 0.004) discard;
  gl_FragColor = vec4(c.rgb * (0.9 + 3.2 * l * l * l) * k, c.a * k); // Glut weit heller als Weiß, Rauch bleibt dunkel
}`;
let booms = []; const BOOM = { tex: { value: null } };

// Rauchsäule: Rauchballen aus einer Simulation (64 Einzelbilder, CC0), die über einem Brand aufsteigen, wachsen, vom Wind abgetrieben werden und sich auflösen.
// Jeder Ballen durchläuft diesen Weg immer wieder mit eigenem Versatz; Lage und Größe rechnet das Vertexprogramm aus der Zeit, es gibt keine einzelnen Teilchen.
const SMV = `
attribute vec3 aC; attribute vec3 aR; uniform float uT, uK, uFogD, uLife; uniform vec2 uWind; varying vec2 vUv; varying float vA, vF, vHot, vFog;
void main(){
  float age = fract(uT / uLife + aC.z), h = age * uLife;
  vec3 c = vec3(0.0); c.y = (2.5 * h - 0.085 * h * h) * (0.8 + 0.4 * aR.x);
  c.xz = uWind * h * (0.55 + 0.09 * h) + (aR.yz - 0.5) * (0.5 + 0.3 * h) + vec2(sin(h * 0.6 + aR.x * 6.283), cos(h * 0.5 + aR.y * 6.283)) * 0.12 * h;
  float size = (0.9 + 0.8 * h) * (0.75 + 0.5 * aR.z) * uK, ang = aR.x * 6.283 + h * 0.35 * (aR.y - 0.5), cs = cos(ang), sn = sin(ang);
  vec4 mv = viewMatrix * (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0) + vec4(c * uK, 0.0)); vec2 q = aC.xy * size; mv.xy += vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y);
  vUv = aC.xy + 0.5; vA = smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(0.5, 1.0, age)); vF = mod(h * 9.0 + aR.z * 64.0, 64.0); vHot = exp(-h * 1.5);
  vFog = exp(-uFogD * uFogD * mv.z * mv.z); gl_Position = projectionMatrix * mv;
}`;
const SMF = `
uniform sampler2D uFlip, uDepth; uniform float uDens, uAmbient, uSoft, uNear, uFar, uGlow; uniform vec2 uRes2; varying vec2 vUv; varying float vA, vF, vHot, vFog;
float lin(float z){ return uNear * uFar / (uFar - z * (uFar - uNear)); }
vec2 cell(float i, vec2 uv){ float c = mod(i, 8.0), r = floor(i / 8.0 + 0.001); vec2 p = vec2((c + uv.x) / 8.0, 1.0 - (r + 1.0 - uv.y) / 8.0); return vec2(texture2D(uFlip, vec2(p.x * 0.5, p.y)).r, texture2D(uFlip, vec2(p.x * 0.5 + 0.5, p.y)).r); }
void main(){
  vec2 uv = clamp(vUv, 0.015, 0.985); float i0 = floor(vF), i1 = mod(i0 + 1.0, 64.0); vec2 t = mix(cell(i0, uv), cell(i1, uv), vF - i0);
  float a = min(1.0, t.y * 1.6) * vA * uDens * vFog; if (uSoft > 0.5) a *= clamp((lin(texture2D(uDepth, gl_FragCoord.xy / uRes2).x) - lin(gl_FragCoord.z)) / 0.7, 0.0, 1.0);
  if (a < 0.004) discard;
  // dunkler, rußiger Rauch: vom Umgebungslicht aufgehellt, dicht über den Flammen von unten angeglüht
  vec3 col = vec3(0.05, 0.048, 0.047) * (0.35 + 1.5 * t.x) * min(uAmbient, 1.35) + vec3(1.6, 0.42, 0.06) * vHot * vHot * uGlow * (0.3 + 0.7 * t.x);
  gl_FragColor = vec4(col * a, a);
}`;
const SMOKE = { tex: { value: null } };
function smokeMesh(n, k) {
  const P = new Float32Array(n * 12), C = new Float32Array(n * 12), R = new Float32Array(n * 12), I = [];
  for (let i = 0; i < n; i++) { const ph = (i + Math.random() * 0.6) / n, r = [Math.random(), Math.random(), Math.random()]; for (let j = 0; j < 4; j++) { const o = i * 4 + j; C.set([j & 1 ? 0.5 : -0.5, j & 2 ? 0.5 : -0.5, ph], o * 3); R.set(r, o * 3); } I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aC', new THREE.BufferAttribute(C, 3)); g.setAttribute('aR', new THREE.BufferAttribute(R, 3)); g.setIndex(I);
  const u = add.uniforms, U = { uT: FT, uK: { value: k }, uDens: { value: 0 }, uLife: { value: 9 }, uWind: { value: new THREE.Vector2(0.5, 0.22) }, uGlow: { value: 1 }, uFlip: SMOKE.tex, uAmbient: lit.uniforms.uAmbient, uFogD: u.uFogD, uDepth: u.uDepth, uRes2: u.uRes2, uNear: u.uNear, uFar: u.uFar, uSoft: { value: 0 } };
  const m = new THREE.ShaderMaterial({ vertexShader: SMV, fragmentShader: SMF, uniforms: U, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.visible = false;
  mesh.onBeforeRender = (r, sc, cam) => { const v = add.soft && cam === G.camera ? 1 : 0; if (U.uSoft.value !== v) { U.uSoft.value = v; m.uniformsNeedUpdate = true; } };
  return mesh;
}
// Rauch- und Staubwölkchen der Teilchen: vier Rauchballen aus derselben Bildfolge ersetzen die berechneten Wolkenformen (Rot = Helligkeit, Alpha = Dichte).
// Leuchtende Teilchen (Flammenfetzen, Glut) behalten die weichen berechneten Formen.
function smokeAtlas(im) {
  const N = 128, cv = document.createElement('canvas'); cv.width = 2 * N; cv.height = 4 * N; const c = cv.getContext('2d', { willReadFrequently: true }), fr = [3, 21, 38, 55], w = im.width / 16, hh = im.height / 8;
  fr.forEach((f, i) => { const cx = f % 8, cy = Math.floor(f / 8); c.drawImage(im, cx * w, cy * hh, w, hh, (i & 1) * N, (i >> 1) * N, N, N); c.drawImage(im, im.width / 2 + cx * w, cy * hh, w, hh, (i & 1) * N, 2 * N + (i >> 1) * N, N, N); });
  const L = c.getImageData(0, 0, 2 * N, 2 * N).data, A = c.getImageData(0, 2 * N, 2 * N, 2 * N).data, data = new Uint8Array(4 * N * N * 4);
  for (let i = 0; i < 4 * N * N; i++) { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = L[i * 4]; data[i * 4 + 3] = Math.round(A[i * 4] * 0.62); }
  const t = new THREE.DataTexture(data, 2 * N, 2 * N, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

export const FX = {
  init(scene) {
    group = new THREE.Group(); scene.add(group);
    const pm = G.q.particles;
    lit = new PSys(Math.floor(1400 * pm), 0); add = new PSys(Math.floor(700 * pm), 1); dust = new PSys(160, 2); drops = new PSys(Math.floor(1100 * pm), 3);
    group.add(lit.points, add.points, dust.points, drops.points);
    // Vorrat an Flammen für den Nachbrand von Explosionen
    burnFl = []; for (let i = 0; i < 5; i++) { const it = []; for (let j = 0; j < 8; j++) { const a = rand(6.283), r = rand(0, 1.0), hh = rand(0.9, 1.9) * (1.15 - r * 0.5); it.push([Math.cos(a) * r, rand(-0.08, 0.05), Math.sin(a) * r, hh * 0.5, hh]); } const m = flameMesh(it); m.visible = false; group.add(m); burnFl.push(m); }
    booms = []; { const u = add.uniforms, pg2 = new THREE.PlaneGeometry(1, 1); for (let i = 0; i < 4; i++) { const U = { uFlip: BOOM.tex, uS: { value: 1 }, uF: { value: 0 }, uA: { value: 1 }, uMir: { value: 0 }, uFogD: u.uFogD, uDepth: u.uDepth, uRes2: u.uRes2, uNear: u.uNear, uFar: u.uFar, uSoft: { value: 0 } };
      const mt = new THREE.ShaderMaterial({ vertexShader: BOV, fragmentShader: BOF, uniforms: U, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), m = new THREE.Mesh(pg2, mt); m.frustumCulled = false; m.visible = false; m.renderOrder = 3;
      m.onBeforeRender = (r, sc, cam) => { const v = add.soft && cam === G.camera ? 1 : 0; if (U.uSoft.value !== v) { U.uSoft.value = v; mt.uniformsNeedUpdate = true; } }; group.add(m); booms.push({ m, U, life: 0, max: 1, vy: 0 }); } }
    const pg = new THREE.PlaneGeometry(1, 1);
    const dm = (name, o) => (decalMats[name] = new THREE.MeshStandardMaterial({ map: sprite(name), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, ...o }));
    dm('hole', { roughness: 0.9 }); dm('holem', { roughness: 0.45, metalness: 0.5 }); dm('crack', { roughness: 0.35, color: 0x9aa4ad, opacity: 0.9 }); dm('scorch', { roughness: 1 }); dm('acid', { roughness: 0.2, emissive: 0x335500, emissiveIntensity: 0.5 });
    for (const b of ['blood1', 'blood2', 'blood3']) dm(b, { roughness: 0.58, color: 0xaa9999, envMapIntensity: 0.12 }); // nasser Glanz, aber keine grelle Spiegelung der Umgebung
    for (let i = 0; i < G.q.decals; i++) { const m = new THREE.Mesh(pg, decalMats.hole); m.visible = false; m.receiveShadow = true; group.add(m); decals.push(m); }
    const brass = new THREE.MeshStandardMaterial({ color: 0xb08d3c, metalness: 1, roughness: 0.3 }), hull = new THREE.MeshStandardMaterial({ color: 0x8a1410, roughness: 0.5 });
    const sg = new THREE.CylinderGeometry(0.006, 0.006, 0.022, 6);
    for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(sg, brass); m.visible = false; group.add(m); shells.push({ m, v: new THREE.Vector3(), life: 0, brass, hull, rot: new THREE.Vector3(), hit: false, kind: '' }); }
    // Fleischbrocken: unregelmäßige Klumpen aus rohem Fleisch mit Fett und Sehnen, dazu Knochensplitter
    const flesh = new THREE.MeshStandardMaterial({ roughness: 0.34, vertexColors: true, envMapIntensity: 0.25 }), hs = (a, b, c) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); };
    gibGeos.length = 0;
    for (let k = 0; k < 4; k++) {
      let g = new THREE.IcosahedronGeometry(0.075, 1); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-4);
      const P = g.attributes.position, col = new Float32Array(P.count * 3), sx = 0.7 + hs(k, 1, 0) * 0.9, sy = 0.45 + hs(k, 2, 0) * 0.5, sz = 0.6 + hs(k, 3, 0) * 0.8;
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i), n = hs(Math.round(x * 400), Math.round(y * 400) + k * 7, Math.round(z * 400)), d = 0.62 + n * 0.75, f = hs(i, k, 5);
        P.setXYZ(i, x * d * sx, y * d * sy, z * d * sz);
        const c = f > 0.9 ? [0.46, 0.36, 0.22] : f > 0.74 ? [0.24, 0.045, 0.04] : n < 0.3 ? [0.05, 0.003, 0.004] : [0.13, 0.01, 0.011]; col.set(c, i * 3); // Fett, helles Fleisch, geronnenes Blut, Muskel
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); gibGeos.push(g);
    }
    { const g = new THREE.ConeGeometry(0.014, 0.13, 5), n = g.attributes.position.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set(g.attributes.position.getY(i) < -0.03 ? [0.32, 0.03, 0.03] : [0.8, 0.76, 0.62], i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv'); gibGeos.push(g); }
    for (let i = 0; i < 64; i++) { const m = new THREE.Mesh(gibGeos[i % gibGeos.length], flesh); m.visible = false; m.castShadow = true; group.add(m); gibs.push({ m, v: new THREE.Vector3(), life: 0, rot: new THREE.Vector3() }); }
    // Abgerissene Glieder: Unterarm mit Hand, ganzer Arm, Unterschenkel mit Schuh, ganzes Bein, Kopf. Sie fliegen, schlagen auf und bleiben liegen.
    const L = lib(), skin = new THREE.MeshStandardMaterial({ color: 0x7a806c, roughness: 0.66, vertexColors: true }), hair = new THREE.MeshStandardMaterial({ color: 0x2a221c, roughness: 0.9, vertexColors: true }), shoe = new THREE.MeshStandardMaterial({ color: 0x4a4640, roughness: 0.7, vertexColors: true });
    limbs.length = 0;
    for (let i = 0; i < 12; i++) {
      const g = new THREE.Group(), cloth = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.85, vertexColors: true }), mk = (geo, m, par, y = 0) => { const o = new THREE.Mesh(geo, m); o.position.y = y; o.castShadow = true; par.add(o); return o; };
      const arm = new THREE.Group(), armU = new THREE.Group(), leg = new THREE.Group(), legU = new THREE.Group(), head = new THREE.Group();
      mk(L.armF, cloth, arm, 0.14); mk(L.handL, skin, arm, -0.14); sever(arm, 0.15, 0.85, true);                       // Unterarm, Schnitt oben
      mk(L.armU, cloth, armU, 0.3); const a2 = new THREE.Group(); a2.position.y = -0.01; a2.rotation.x = -0.5; armU.add(a2); mk(L.armF, cloth, a2, 0); mk(L.handL, skin, a2, -0.28); sever(armU, 0.3, 1, true);
      mk(L.shin, cloth, leg, 0.22); mk(L.shoe, shoe, leg, -0.22); sever(leg, 0.23, 1.2, true);
      mk(L.thigh, cloth, legU, 0.46); const l2 = new THREE.Group(); l2.position.y = -0.01; l2.rotation.x = 0.4; legU.add(l2); mk(L.shin, cloth, l2, 0); mk(L.shoe, shoe, l2, -0.425); sever(legU, 0.46, 1.5, true);
      mk(L.head, skin, head, -0.15); mk(L.hair.short, hair, head, -0.15); mk(L.eyes, skin, head, -0.15); sever(head, -0.13, 1.05);
      g.add(arm, armU, leg, legU, head); g.visible = false; group.add(g);
      limbs.push({ g, kinds: { arm, armU, leg, legU, head }, cloth, v: new THREE.Vector3(), rot: new THREE.Vector3(), life: 0, rest: false, r: 0.05, drip: 0 });
    }
    const tg = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.1, 1.1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.visible = false; group.add(m); tracers.push({ m, life: 0 }); }
    muzzleL = new THREE.PointLight(0xffb45a, 0, 18, 2); boomL = new THREE.PointLight(0xff8a30, 0, 34, 2); scene.add(muzzleL, boomL);
    // Explosionen: Feuerbälle (Sprites, heller als Weiß, damit sie überstrahlen), Druckwellenringe am Boden, Trümmer
    balls.length = rings.length = debris.length = burns.length = 0;
    for (let i = 0; i < 28; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprite('fireball'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); sp.visible = false; group.add(sp); balls.push({ sp, life: 0, max: 1, s0: 1, s1: 2, v: new THREE.Vector3(), hot: 1 }); }
    const rg = new THREE.PlaneGeometry(1, 1); rg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ map: sprite('ring'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(1.6, 1.3, 1.0) })); m.visible = false; group.add(m); rings.push({ m, life: 0, r: 1 }); }
    const dmat = [new THREE.MeshStandardMaterial({ color: 0x2c2a28, roughness: 0.9 }), new THREE.MeshStandardMaterial({ color: 0x6a6258, roughness: 0.85 }), new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.5, metalness: 0.6 })], dgeo = [new THREE.BoxGeometry(1, 0.6, 0.8), new THREE.TetrahedronGeometry(0.7), new THREE.BoxGeometry(1.4, 0.18, 0.7)];
    for (let i = 0; i < 44; i++) { const m = new THREE.Mesh(dgeo[i % 3], dmat[i % 3]); m.visible = false; m.castShadow = true; group.add(m); debris.push({ m, v: new THREE.Vector3(), rot: new THREE.Vector3(), life: 0, rest: false, s: 0.1, trail: 0 }); }
    lensEl = typeof document !== 'undefined' ? document.getElementById('lens') : null;
  },
  reset() {
    lit.clear(); add.clear(); dust.clear(); drops.clear(); pools = [];
    for (const d of decals) d.visible = false; for (const s of shells) { s.m.visible = false; s.life = 0; } for (const g of gibs) { g.m.visible = false; g.life = 0; } for (const l of limbs) { l.g.visible = false; l.life = 0; } for (const t of tracers) { t.m.visible = false; t.life = 0; }
    muzzleL.intensity = 0; boomL.intensity = 0; this.setRain(false);
    for (const b of balls) { b.life = 0; b.sp.visible = false; } for (const r of rings) { r.life = 0; r.m.visible = false; } for (const d of debris) { d.life = 0; d.m.visible = false; } burns.length = 0; for (const m of burnFl) m.visible = false; for (const b of booms) { b.life = 0; b.m.visible = false; } if (lensEl) { lensEl.textContent = ''; lensN = 0; } G.wave = null; G.flashFx = G.blastFx = 0;
  },
  setRain(on) {
    if (rain) { group.remove(rain); rain.geometry.dispose(); rain = null; }
    if (!on) return;
    const n = Math.floor(700 * G.q.particles); rainPos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) { rainPos[i * 6] = rand(-16, 16); rainPos[i * 6 + 1] = rand(0, 12); rainPos[i * 6 + 2] = rand(-16, 16); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x8fa3b8, transparent: true, opacity: 0.32, depthWrite: false })); rain.frustumCulled = false; group.add(rain);
  },

  blood(p, dir, n = 10, power = 1) {
    n = Math.ceil(n * 1.5 * G.q.particles);
    for (let i = 0; i < n; i++) {
      const s = rand(1.5, 5.5) * power, r = rand(0.16, 0.3);
      drops.spawn(p.x, p.y, p.z, dir.x * s * rand(0.2, 1) + rand(-1.4, 1.4), dir.y * s * 0.5 + rand(0, 2.8), dir.z * s * rand(0.2, 1) + rand(-1.4, 1.4), rand(0.5, 1.1), i % 5 ? rand(0.012, 0.03) : rand(0.03, 0.055), r, 0.004, 0.004, 0.97, 11, 0.6, 0, 1);
    }
    for (let i = 0; i < 2; i++) lit.spawn(p.x, p.y, p.z, rand(-0.4, 0.4) + dir.x, rand(0, 0.5), rand(-0.4, 0.4) + dir.z, rand(0.2, 0.38), rand(0.08, 0.14), 0.2, 0.006, 0.006, 0.34, 1, 2.5, 0.45);
  },
  spray(p, n = 4) { for (let i = 0; i < n; i++) drops.spawn(p.x, p.y, p.z, rand(-1, 1), rand(1.5, 4.2), rand(-1, 1), rand(0.5, 0.9), rand(0.014, 0.04), rand(0.18, 0.3), 0.004, 0.004, 0.97, 10, 0.3, 0, 1); },
  impact(p, n, kind = 'stone') {
    if (kind === 'glass') { // Scheibe: Splitter statt Staub, ein Sprung im Glas
      for (let i = 0; i < 9; i++) lit.spawn(p.x, p.y, p.z, n.x * rand(0.5, 3) + rand(-1.5, 1.5), n.y * rand(0.5, 3) + rand(-0.5, 2.5), n.z * rand(0.5, 3) + rand(-1.5, 1.5), rand(0.35, 0.7), rand(0.012, 0.03), 0.75, 0.82, 0.85, 1, 12, 0, 0, 2);
      return this.decal('crack', p.x, p.y, p.z, n.x, n.y, n.z, rand(0.2, 0.34));
    }
    const c = kind === 'wood' ? [0.26, 0.19, 0.12] : kind === 'dirt' ? [0.16, 0.13, 0.09] : kind === 'car' ? [0.2, 0.2, 0.2] : [0.3, 0.3, 0.28], sheet = kind === 'car' || kind === 'metal';
    // Staub: viele dünne Schwaden, die sich ausdehnen und verwehen, statt weniger dichter Ballen
    const many = this.impT === G.time ? ++this.impN : (this.impT = G.time, this.impN = 0); // Schrot: viele Einschläge im selben Bild, also weniger Staub je Einschlag
    for (let i = 0; i < (many > 1 ? 2 : kind === 'car' ? 3 : 7); i++) lit.spawn(p.x, p.y, p.z, n.x * rand(0.3, 1.8) + rand(-0.6, 0.6), n.y * rand(0.3, 1.8) + rand(-0.1, 0.7), n.z * rand(0.3, 1.8) + rand(-0.6, 0.6), rand(0.6, 1.4), rand(0.06, 0.12), c[0], c[1], c[2], 0.13, 0.25, 2.2, 1.1);
    for (let i = 0; i < 4; i++) lit.spawn(p.x, p.y, p.z, n.x * 2 + rand(-2, 2), n.y * 2 + rand(0, 3), n.z * 2 + rand(-2, 2), rand(0.3, 0.6), rand(0.02, 0.04), c[0] * 0.7, c[1] * 0.7, c[2] * 0.7, 1, 12, 0, 0, 2);
    if (kind !== 'wood' && kind !== 'dirt') for (let i = 0; i < (sheet ? 9 : 3); i++) add.spawn(p.x, p.y, p.z, n.x * rand(1, 5) + rand(-3, 3), n.y * rand(1, 5) + rand(-1, 4), n.z * rand(1, 5) + rand(-3, 3), rand(0.12, 0.35), rand(0.02, 0.035), 3, 1.8, 0.6, 1, 9, 1);
    return kind === 'dirt' ? null : sheet ? this.decal('holem', p.x, p.y, p.z, n.x, n.y, n.z, rand(0.095, 0.14)) : this.decal('hole', p.x, p.y, p.z, n.x, n.y, n.z, rand(0.09, 0.14));
  },
  decal(name, x, y, z, nx, ny, nz, size) {
    if (!decals.length) return null;
    const m = decals[decalCur]; decalCur = (decalCur + 1) % decals.length; if (m.parent !== group) group.add(m); m.userData.owner = null; // war an einer Tür oder Kiste befestigt
    m.material = decalMats[name]; m.visible = true; const off = 0.012 + (decalCur % 7) * 0.0012;
    m.position.set(x + nx * off, y + ny * off, z + nz * off); V.set(nx, ny, nz); Qt.setFromUnitVectors(Z, V); m.quaternion.copy(Qt); m.rotateZ(rand(0, 6.28)); m.scale.set(size, size, 1);
    return m;
  },
  pool(x, z, size = 1.5) { const m = this.decal(pick(['blood1', 'blood2', 'blood3']), x, 0.006, z, 0, 1, 0, 0.3); if (m) pools.push({ m, s: 0.3, target: size * rand(0.8, 1.2) }); },
  wallSplat(from, dir, maxDist = 3.5) { // Blutspritzer auf Wand oder Boden hinter dem Treffer
    const L = G.level; if (!L) return; const h = L.raycast(from, dir, maxDist);
    if (h) this.decal(pick(['blood1', 'blood2', 'blood3']), h.x, h.y, h.z, h.nx, h.ny, h.nz, rand(0.5, 1.2));
    else this.decal(pick(['blood1', 'blood2', 'blood3']), from.x + dir.x * 1.2, 0.008, from.z + dir.z * 1.2, 0, 1, 0, rand(0.5, 1.1));
  },
  shell(pos, vel, kind) {
    const s = shells.find(s => s.life <= 0) || shells[0]; s.m.visible = true; s.m.position.copy(pos); s.v.copy(vel); s.life = 4; s.hit = false; s.kind = kind;
    s.m.material = kind === 'shotgun' ? s.hull : s.brass; const sc = kind === 'shotgun' ? 2.6 : kind === 'rifle' ? 1.6 : kind === 'magnum' ? 1.5 : 1; s.m.scale.set(sc, sc * (kind === 'rifle' ? 1.5 : 1), sc); s.rot.set(rand(-20, 20), rand(-20, 20), rand(-20, 20));
  },
  // Fleischbrocken; dir lenkt sie in Schussrichtung, big macht sie größer
  gibs(pos, n = 8, power = 5, dir = null, big = 1) {
    for (let i = 0; i < n; i++) {
      const g = gibs.find(g => g.life <= 0) || gibs[Math.floor(rand(gibs.length))]; g.m.geometry = gibGeos[Math.floor(rand(gibGeos.length))]; g.m.visible = true;
      g.m.position.set(pos.x + rand(-0.15, 0.15), Math.max(0.1, pos.y + rand(-0.2, 0.2)), pos.z + rand(-0.15, 0.15)); g.v.set(rand(-1, 1) * power, rand(0.3, 1.2) * power, rand(-1, 1) * power);
      if (dir) { g.v.multiplyScalar(0.55); g.v.x += dir.x * power * rand(0.5, 1.3); g.v.z += dir.z * power * rand(0.5, 1.3); }
      g.life = rand(7, 12); const s = rand(0.45, 1.5) * big; g.m.scale.set(s, s, s); g.m.rotation.set(rand(6), rand(6), rand(6)); g.rot.set(rand(-12, 12), rand(-12, 12), rand(-12, 12));
    }
  },
  // Abgerissenes Glied: kind = arm | armU | leg | legU | head, color = Farbe von Ärmel oder Hosenbein, scale = Größe der Figur
  limb(kind, pos, dir, color = 0x8f957f, scale = 1, power = 4) {
    const l = limbs.find(l => l.life <= 0) || limbs.reduce((a, b) => (a.life < b.life ? a : b)); for (const k in l.kinds) l.kinds[k].visible = k === kind;
    l.cloth.color.set(color); l.g.visible = true; l.g.scale.setScalar(scale); l.g.position.copy(pos); l.g.rotation.set(rand(6), rand(6), rand(6));
    l.v.set((dir ? dir.x : 0) * power * rand(0.5, 1.1) + rand(-1.6, 1.6), rand(2.2, 4.6), (dir ? dir.z : 0) * power * rand(0.5, 1.1) + rand(-1.6, 1.6)); l.rot.set(rand(-9, 9), rand(-6, 6), rand(-9, 9));
    l.life = 22; l.rest = false; l.r = (kind === 'head' ? 0.11 : kind.startsWith('leg') ? 0.07 : 0.05) * scale; l.drip = 3; l.kind = kind; return l;
  },
  tracer(a, b) {
    const t = tracers.find(t => t.life <= 0) || tracers[0]; const len = a.distanceTo(b); if (len < 1.5) return;
    t.m.visible = true; t.m.position.copy(a).lerp(b, 0.5); t.m.lookAt(b); t.m.scale.set(0.014, 0.014, len); t.life = 0.055; t.m.material.opacity = 0.55;
  },
  muzzle(pos, dir, power = 1) {
    muzzleL.position.copy(pos); muzzleL.intensity = 55 * power; muzzleL.userData.t = 0.06;
    for (let i = 0; i < 3; i++) lit.spawn(pos.x + dir.x * 0.3, pos.y + dir.y * 0.3, pos.z + dir.z * 0.3, dir.x * rand(0.5, 2) + rand(-0.3, 0.3), rand(0.1, 0.6), dir.z * rand(0.5, 2) + rand(-0.3, 0.3), rand(0.6, 1.2), rand(0.08, 0.14), 0.13, 0.13, 0.13, 0.05, -0.3, 2, 0.3);
    for (let i = 0; i < 4 * power; i++) add.spawn(pos.x + dir.x * 0.4, pos.y + dir.y * 0.4, pos.z + dir.z * 0.4, dir.x * rand(4, 12) + rand(-2, 2), dir.y * rand(4, 12) + rand(-1, 2), dir.z * rand(4, 12) + rand(-2, 2), rand(0.05, 0.16), 0.02, 3, 1.6, 0.5, 1, 5, 2);
  },
  // Explosion in Schichten: Blitz, Feuerball, Druckwelle, Funken, Trümmer, Rauchsäule, Nachbrand, Staub von der Decke.
  // k = Stärke (1 = Fass oder Handgranate, 1.5 = Fahrzeug)
  explosion(pos, k = 1) {
    boomL.position.set(pos.x, pos.y + 0.8, pos.z); boomL.intensity = boomL.userData.pk = 1400 * k; boomL.userData.t = 0.6;
    const pm = G.q.particles, L = G.level, cam = G.camera.position, dist = cam.distanceTo(pos), seen = !L || L.los(pos.x, pos.z, cam.x, cam.z);
    // Feuerball: heller Kern, der aufquillt und nach oben steigt, dann dunkle Glut
    const ball = (dx, dy, dz, s0, s1, life, hot, vy) => { const b = balls.find(b => b.life <= 0) || balls[0]; b.life = b.max = life; b.s0 = s0; b.s1 = s1; b.hot = hot; b.v.set(rand(-0.5, 0.5), vy, rand(-0.5, 0.5)); b.sp.position.set(pos.x + dx, pos.y + dy, pos.z + dz); b.sp.material.rotation = rand(6.28); b.sp.visible = true; };
    ball(0, 0.5, 0, 0.6 * k, 4.6 * k, 0.5, 2.2, 1.2);
    const bo = BOOM.tex.value ? booms.find(b => b.life <= 0) || booms[0] : null; // Bildfolge der Explosion; ohne sie bleiben die Leuchtkugeln allein
    if (bo) { bo.life = bo.max = 1.7 * Math.sqrt(k); bo.vy = 1.1 * k; bo.U.uS.value = 7.5 * k; bo.U.uMir.value = Math.random() < 0.5 ? 1 : 0; bo.m.position.set(pos.x, pos.y + 1.3 * k, pos.z); bo.m.visible = true; }
    for (let i = 0; i < Math.round((bo ? 2 : 7) * k); i++) ball(rand(-0.9, 0.9) * k, rand(0.2, 1.5) * k, rand(-0.9, 0.9) * k, rand(0.4, 0.9) * k, rand(2.0, 3.4) * k, rand(0.55, 1.0), rand(1.0, 1.6), rand(1.2, 3.2));
    for (let i = 0; i < Math.round((bo ? 1 : 3) * k); i++) ball(rand(-0.4, 0.4), rand(1.2, 2.2) * k, rand(-0.4, 0.4), 1.2 * k, rand(3, 4.2) * k, rand(1.1, 1.6), 0.55, rand(2.6, 4.2)); // aufsteigender Pilz
    // Druckwelle: Ring am Boden und Staub, der flach nach außen gefegt wird
    const rg = rings.find(r => r.life <= 0) || rings[0]; rg.life = 0.45; rg.r = 11 * k; rg.m.position.set(pos.x, 0.05, pos.z); rg.m.visible = true;
    for (let i = 0; i < 34 * pm; i++) { const a = rand(6.283), sp = rand(7, 15) * k; lit.spawn(pos.x + Math.cos(a) * 0.6, rand(0.05, 0.35), pos.z + Math.sin(a) * 0.6, Math.cos(a) * sp, rand(0.1, 1.1), Math.sin(a) * sp, rand(0.8, 1.7), rand(0.5, 1.1), 0.42, 0.39, 0.34, 0.4, -0.2, 3.2, 1.4); }
    G.wave = { p: new THREE.Vector3(pos.x, pos.y + 0.6, pos.z), t: 0, k: clamp(1.3 - dist / 30, 0.25, 1) * k }; // Verzerrung im Bild, siehe main.js
    // Blitz im Bild: je näher, desto stärker; hinter einer Wand nur schwach
    G.flashFx = Math.max(G.flashFx || 0, clamp(1.1 - dist / 13, 0, 1) * (seen ? 0.6 : 0.15) * Math.min(1.3, k)); G.blastFx = Math.max(G.blastFx || 0, clamp(1.15 - dist / 12, 0, 1) * (seen ? 1 : 0.4));
    if (dist < 7 * k && seen) this.lens('dirt', Math.round(clamp(9 - dist, 3, 8)));
    // Trümmer: Brocken und Blechfetzen mit Rauchfahne
    let n = Math.round(16 * k * Math.min(1, pm + 0.2));
    for (const d of debris) { if (!n) break; if (d.life > 0 && !d.rest) continue; n--; d.life = rand(5, 9); d.rest = false; d.s = rand(0.035, 0.12) * k; d.trail = Math.random() < 0.45 ? rand(0.5, 1.1) : 0; d.m.scale.setScalar(d.s); d.m.position.set(pos.x + rand(-0.4, 0.4), pos.y + rand(0.1, 0.8), pos.z + rand(-0.4, 0.4)); const a = rand(6.283), sp = rand(3, 13) * k; d.v.set(Math.cos(a) * sp, rand(4, 13) * k, Math.sin(a) * sp); d.rot.set(rand(-14, 14), rand(-14, 14), rand(-14, 14)); d.m.visible = true; }
    // Nachbrand: ein paar Sekunden Flammen und Rauch am Boden
    { const b = { x: pos.x, y: Math.max(0.1, pos.y - 0.4), z: pos.z, t: 4.5 * k, k, e: 0, m: burnFl.find(m => !m.visible) || null }; if (b.m) { b.m.position.set(b.x, b.y - 0.05, b.z); b.m.rotation.y = rand(6.283); b.m.visible = true; b.m.material.uniforms.uK.value = 0.01; } burns.push(b); }
    // Staub rieselt von der Decke
    if (L && L.theme.ceil) for (let i = 0; i < 46 * pm; i++) { const a = rand(6.283), r = rand(0.5, 7); lit.spawn(pos.x + Math.cos(a) * r, L.H - 0.05, pos.z + Math.sin(a) * r, rand(-0.2, 0.2), rand(-2.4, -0.6), rand(-0.2, 0.2), rand(1.2, 2.6), rand(0.1, 0.3), 0.5, 0.47, 0.42, 0.45, 1.5, 0.8, 0.4); }
    for (let i = 0; i < 26 * pm; i++) add.spawn(pos.x + rand(-0.5, 0.5), pos.y + rand(0, 1), pos.z + rand(-0.5, 0.5), rand(-4, 4), rand(0, 6), rand(-4, 4), rand(0.3, 0.75), rand(0.6, 1.6), 3.2, rand(0.8, 1.6), 0.25, 0.85, -2, 2, 2);
    for (let i = 0; i < 40 * pm; i++) add.spawn(pos.x, pos.y + 0.5, pos.z, rand(-14, 14), rand(0, 14), rand(-14, 14), rand(0.4, 1.1), rand(0.03, 0.06), 4, 2.2, 0.6, 1, 12, 0.5);
    for (let i = 0; i < 22 * pm; i++) lit.spawn(pos.x + rand(-1, 1), pos.y + rand(0, 1.5), pos.z + rand(-1, 1), rand(-2, 2), rand(0.5, 3), rand(-2, 2), rand(1.6, 3.6), rand(0.9, 1.8), 0.12, 0.11, 0.1, 0.55, -0.4, 1.2, 0.9);
    this.decal('scorch', pos.x, 0.01, pos.z, 0, 1, 0, 4.5 * k); G.shake = Math.max(G.shake, clamp(1.6 - dist / 14, 0.3, 1.4));
  },
  // Aufgewirbelter Staub vom Boden. Menge und Farbe hängen vom Untergrund ab: viel auf Erde und Pflaster, wenig auf
  // feuchtem Beton und glattem Laborboden; im Wasser spritzt es stattdessen, bei Regen bleibt der Staub fast liegen.
  // k Stärke (0,3 = Schritt, 1 = Sprint oder Landung, 2 = schwerer Sturz), vx/vz Richtung, in die der Staub mitgerissen wird
  dust(x, z, k = 1, vx = 0, vz = 0, y = 0.03) {
    const L = G.level; if (!L) return; const cam = G.camera.position; if ((x - cam.x) * (x - cam.x) + (z - cam.z) * (z - cam.z) > 1300) return;
    if (L.isWater(x, z)) { const n = Math.round(2 + 4 * k); for (let i = 0; i < n; i++) drops.spawn(x + rand(-0.12, 0.12), 0.03, z + rand(-0.12, 0.12), rand(-1, 1) * k + vx * 0.4, rand(0.8, 2.4) * Math.sqrt(k), rand(-1, 1) * k + vz * 0.4, rand(0.3, 0.55), rand(0.012, 0.024), 0.55, 0.62, 0.6, 0.7, 9, 0);
      lit.spawn(x, 0.08, z, vx * 0.3, 0.4, vz * 0.3, 0.5, 0.16 * Math.sqrt(k), 0.6, 0.66, 0.66, 0.1, 0.4, 2, 1); return; }
    const D = DUST[L.theme.floor] || DUST.cobble, amt = D[0] * (L.theme.rain ? 0.15 : 1) * k * 8 * Math.min(1, G.q.particles + 0.2), n = Math.floor(amt) + (Math.random() < amt % 1 ? 1 : 0), sk = Math.sqrt(Math.min(k, 2.5));
    for (let i = 0; i < n; i++) { const a = rand(6.283), sp = rand(0.15, 0.9) * sk, sh = rand(0.85, 1.15);
      lit.spawn(x + Math.cos(a) * 0.1 * sk, y + rand(0, 0.08), z + Math.sin(a) * 0.1 * sk, Math.cos(a) * sp + vx, rand(0.12, 0.6) * sk, Math.sin(a) * sp + vz, rand(0.9, 1.9), rand(0.12, 0.26) * sk, D[1] * sh, D[2] * sh, D[3] * sh, rand(0.2, 0.34), 0.06, 2.3, 1.3); }
  },
  // Staubkranz, der flach nach außen läuft: Landung nach einem Sprung, ein Körper schlägt auf
  dustRing(x, z, k = 1) {
    const L = G.level; if (!L) return; if (L.isWater(x, z)) { for (let i = 0; i < 3; i++) this.dust(x + rand(-0.3, 0.3), z + rand(-0.3, 0.3), k); return; }
    const D = DUST[L.theme.floor] || DUST.cobble, n = Math.round(D[0] * (L.theme.rain ? 0.15 : 1) * k * 13 * Math.min(1, G.q.particles + 0.2)), sk = Math.sqrt(Math.min(k, 2.5));
    for (let i = 0; i < n; i++) { const a = i / n * 6.283 + rand(-0.25, 0.25), sp = rand(1.3, 3.2) * sk, sh = rand(0.85, 1.15);
      lit.spawn(x + Math.cos(a) * 0.2, rand(0.03, 0.12), z + Math.sin(a) * 0.2, Math.cos(a) * sp, rand(0.1, 0.5), Math.sin(a) * sp, rand(0.9, 1.7), rand(0.14, 0.26) * sk, D[1] * sh, D[2] * sh, D[3] * sh, rand(0.1, 0.19), 0.05, 2.8, 1.4); }
  },
  fuse(p) { lit.spawn(p.x, p.y + 0.03, p.z, rand(-0.1, 0.1), rand(0.2, 0.5), rand(-0.1, 0.1), rand(0.4, 0.8), rand(0.03, 0.06), 0.6, 0.6, 0.58, 0.35, -0.2, 1, 0.3); },
  // Dreck oder Blut auf der Linse: Flecken, die langsam verlaufen und verblassen
  lens(kind, n = 5) {
    if (!lensEl || (G.settings && G.settings.cine === false)) return;
    for (let i = 0; i < n && lensN < 26; i++) { const e = document.createElement('i'), s = kind === 'blood' ? rand(3, 11) : rand(2, 8), x = rand(2, 98), y = rand(4, 96); if (Math.abs(x - 50) < 14 && Math.abs(y - 50) < 14) continue;
      e.className = kind; e.style.cssText = `left:${x}%;top:${y}%;width:${s}vmin;height:${s * rand(0.7, 1.3)}vmin;transform:translate(-50%,-50%) rotate(${Math.floor(rand(360))}deg);animation-duration:${rand(3.5, 7).toFixed(1)}s`; lensN++; e.addEventListener('animationend', () => { e.remove(); lensN--; }); lensEl.appendChild(e); }
  },
  acid(pos, n = 10) {
    for (let i = 0; i < n; i++) add.spawn(pos.x, pos.y, pos.z, rand(-2.5, 2.5), rand(0, 3.5), rand(-2.5, 2.5), rand(0.3, 0.7), rand(0.05, 0.12), 0.5, 1.5, 0.1, 0.9, 10, 0.5, 0, 2);
  },
  acidTrail(pos) { add.spawn(pos.x, pos.y, pos.z, rand(-0.3, 0.3), rand(-0.3, 0.3), rand(-0.3, 0.3), 0.35, 0.16, 0.35, 1.1, 0.08, 0.7, 2, 1, -0.3); },
  // Umgebung: Dampfstoß aus einem Rohr, Funkenregen eines losen Kabels, Wasserspritzer eines Tropfens
  // Schwarzer Rauch eines Brandes. Unter einer Decke kurze Schwaden; im Freien eine Säule, die mit dem Wind abdriftet, breiter und blasser wird
  smoke(p, k = 1) {
    const L = G.level; if (L && L.theme.ceil) { for (let i = 0; i < 2; i++) lit.spawn(p.x + rand(-0.3, 0.3), p.y, p.z + rand(-0.3, 0.3), rand(-0.3, 0.3), rand(1.2, 2.2), rand(-0.3, 0.3), rand(2.2, 3.6), rand(0.16, 0.26) * k, 0.06, 0.06, 0.065, 0.3, -0.35, 1.9, 0.6); return; }
    const g = rand(0.04, 0.085); lit.spawn(p.x + rand(-0.35, 0.35), p.y, p.z + rand(-0.35, 0.35), 0.5 + rand(-0.25, 0.3), rand(1.9, 2.9), 0.22 + rand(-0.25, 0.25), rand(7, 10.5), rand(0.5, 0.75) * k, g, g, g * 1.05, 0.5, -0.1, 0.16, rand(0.42, 0.62) * k, 0, 1);
  },
  // Brand aufstellen. items: [x, y, z, Breite, Höhe] je Flamme (Fußpunkt); heat: Größe des Hitzeflimmerns in Metern (0 = keines), p: Mittelpunkt, calm: ruhige Flamme (Kerze)
  fire(parent, items, { heat = 0, p = null, calm = 0, smoke = 0 } = {}) { const ms = []; for (const kind of ['big', 'small']) { const it = items.filter(i => (i[5] ? 'big' : 'small') === kind); if (it.length) { const m = flameMesh(it, calm, kind); parent.add(m); ms.push(m); } }
    const c0 = p || ms[0].geometry.boundingSphere.center.clone(), ceil = G.level && G.level.theme.ceil, sm = smoke > 0 && !ceil ? smokeMesh(smoke > 0.7 ? 40 : 22, smoke) : null; if (sm) { sm.position.set(c0.x, c0.y + 0.6, c0.z); parent.add(sm); }
    // k: Größe der Flammen (0…1); smoke: Dichte der Rauchsäule (0…1), folgt träge, weil der Rauch erst aufsteigen muss
    const h = { ms, sm, heat, p: c0, kk: 1, smoke: 0, set k(v) { h.kk = v; for (const m of ms) { m.material.uniforms.uK.value = v; m.visible = v > 0.01; } }, get k() { return h.kk; },
      setSmoke(d, glow = 1) { h.smoke = d; if (sm) { sm.material.uniforms.uDens.value = d; sm.material.uniforms.uGlow.value = glow; sm.visible = d > 0.01 && !!SMOKE.tex.value; } },
      dispose() { flameSet.delete(h); for (const m of sm ? ms.concat(sm) : ms) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); m.material.dispose(); } } }; flameSet.add(h); return h; },
  // Wärmequellen für das Hitzeflimmern im Bild (main.js): [x, y, z, Größe, Stärke]
  heat() { const out = []; for (const h of flameSet) if (h.heat > 0 && h.k > 0.05) out.push([h.p.x, h.p.y, h.p.z, h.heat, Math.min(1, h.k)]); for (const b of burns) out.push([b.x, b.y, b.z, 1.1 * b.k, Math.min(1, b.t / 2.5)]); return out; },
  // Flammen: helle Schwaden, die aufsteigen, schrumpfen und von Gelb nach Rot verlöschen
  flame(p, k = 1) { for (let i = 0; i < 2; i++) { const h = Math.random(); add.spawn(p.x + rand(-0.45, 0.45) * k, p.y + rand(-0.1, 0.25), p.z + rand(-0.6, 0.6) * k, rand(-0.25, 0.25), rand(1.3, 2.6), rand(-0.25, 0.25), rand(0.4, 0.75), rand(0.4, 0.7) * k, 2.4 + h, 0.75 + h * 0.6, 0.12 + h * 0.2, 0.5, -0.6, 0.6, -0.45 * k, 0, 1); } },
  // Staub in einer Lichtbahn: ein winziges, schwach leuchtendes Korn irgendwo zwischen Fenster (a) und Boden (b), seitlich versetzt (s); es sinkt kaum merklich
  mote(a, b, s) { const u = Math.random(), o = rand(-0.48, 0.48); add.spawn(a.x + (b.x - a.x) * u + s.x * o, a.y + (b.y - a.y) * u + rand(-0.12, 0.12), a.z + (b.z - a.z) * u + s.z * o, rand(-0.02, 0.02), rand(-0.025, 0.005), rand(-0.02, 0.02), rand(2.5, 4.5), rand(0.005, 0.009), 0.42, 0.52, 0.7, 0.24, 0, 0, 0, 0, 0); },
  steam(p, d, k = 1) { for (let i = 0; i < 3; i++) lit.spawn(p.x, p.y, p.z, d.x * rand(1.4, 2.6) + rand(-0.25, 0.25), d.y * rand(1.4, 2.6) + rand(0, 0.5), d.z * rand(1.4, 2.6) + rand(-0.25, 0.25), rand(0.9, 1.7), rand(0.06, 0.1) * k, 0.62, 0.64, 0.62, 0.16, -0.5, 1.6, 1.5); },
  sparks(p, n = 10) { for (let i = 0; i < n; i++) add.spawn(p.x, p.y, p.z, rand(-1.6, 1.6), rand(-0.5, 2.2), rand(-1.6, 1.6), rand(0.25, 0.7), rand(0.012, 0.028), 4, 2.6, 0.9, 1, 9, 0.4); },
  splash(p) { for (let i = 0; i < 3; i++) drops.spawn(p.x, p.y + 0.02, p.z, rand(-0.5, 0.5), rand(0.5, 1.2), rand(-0.5, 0.5), 0.3, rand(0.012, 0.02), 0.32, 0.36, 0.34, 0.55, 9, 0, 0, 0); },
  ember(pos, c = [3, 0.6, 0.15]) { add.spawn(pos.x, pos.y, pos.z, rand(-0.4, 0.4), rand(0.3, 1.2), rand(-0.4, 0.4), rand(0.5, 1.2), rand(0.03, 0.06), c[0], c[1], c[2], 0.9, -0.5, 0.5); },

  update(dt, camera, flashOn) {
    FT.value += dt;
    for (const F of [FLIP.big, FLIP.small]) if (!F.tex.value) { const t = fxTex(F.name); if (t) { F.tex.value = t; F.has.value = 1; } } if (!BOOM.tex.value) BOOM.tex.value = fxTex('fx_boom');
    if (!SMOKE.tex.value) { const t = fxTex('fx_smoke'); if (t) { SMOKE.tex.value = t; try { const at = smokeAtlas(fxImg('fx_smoke')); for (const s of [lit, dust, drops]) s.uniforms.uTex.value = at; this.puffs = at; } catch (e) { /* ohne Zeichenfläche bleiben die berechneten Wolkenformen */ } } }
    // Explosionen: die Bildfolge läuft anfangs schnell und wird langsamer, der Ball steigt und verblasst am Ende zu Rauch
    for (const b of booms) if (b.life > 0) { b.life -= dt; if (b.life <= 0) { b.m.visible = false; continue; } const q = 1 - b.life / b.max; b.U.uF.value = 24 * (1 - Math.pow(1 - q, 1.7)); b.U.uA.value = Math.min(1, (1 - q) * 3.5); b.U.uS.value += dt * 1.2; b.m.position.y += b.vy * dt * (1 - q * 0.6); }
    // Kontaktschatten: wo die Qualitätsstufe keine echten Schatten rechnet, liegt unter jeder Figur ein weicher dunkler Fleck – sie schwebt dann nicht über dem Boden
    if (!G.q.shadows || this.blobs) {
      if (!this.blobs) { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c2 = cv.getContext('2d'), gr = c2.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,0.62)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c2.fillStyle = gr; c2.fillRect(0, 0, 64, 64);
        const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2); const mt = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
        this.blobs = []; for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(geo, mt); m.visible = false; m.renderOrder = -4; group.add(m); this.blobs.push(m); } }
      let n = 0; const on = !G.q.shadows, cx = camera.position.x, cz = camera.position.z;
      if (on) for (const e of G.enemies || []) { if (n >= this.blobs.length) break; if (!e.root || !e.root.visible || e.pos.y < -0.2 || Math.hypot(e.pos.x - cx, e.pos.z - cz) > 32) continue; const m = this.blobs[n++], k = (e.dead ? 1.7 : 1.05) * (e.def && e.def.scale || 1); m.position.set(e.pos.x, 0.03, e.pos.z); m.scale.set(k, 1, k); m.visible = true; }
      for (; n < this.blobs.length; n++) this.blobs[n].visible = false;
    }
    const L = G.level, rs = G.renderSize || [G.renderer.domElement.width, G.renderer.domElement.height], scale = rs[1] / (2 * Math.tan(camera.fov * Math.PI / 360)); // Punktgrößen in Bildpunkten der Rechenauflösung
    const gt = G.gtao, dep = gt && gt.enabled && gt.normalRenderTarget ? gt.normalRenderTarget.depthTexture : null;
    for (const s of [lit, add, dust, drops]) { s.soft = !!dep; s.uniforms.uDepth.value = dep; s.uniforms.uRes2.value.set(rs[0], rs[1]); s.uniforms.uNear.value = camera.near; s.uniforms.uFar.value = camera.far; s.uniforms.uScale.value = scale; s.uniforms.uFlash.value = flashOn ? 1 : 0; if (L) { s.uniforms.uAmbient.value = L.theme.pAmb; s.uniforms.uFogD.value = L.theme.fogD; } s.update(dt); }
    // Staub im Lampenkegel
    const pp = camera.position; // Schwebstaub im Lampenkegel: sehr fein und blass, dicht vor der Kamera ausgeblendet, damit keine hellen Scheiben durchs Bild ziehen
    if (Math.random() < 0.7) dust.spawn(pp.x + rand(-7, 7), pp.y + rand(-1.5, 1.6), pp.z + rand(-7, 7), rand(-0.05, 0.05), rand(-0.03, 0.02), rand(-0.05, 0.05), rand(2.5, 4.5), rand(0.005, 0.011), 0.8, 0.76, 0.66, 0.16);
    for (const p of pools) if (p.s < p.target) { p.s += dt * 0.35; p.m.scale.set(p.s, p.s, 1); }
    for (const s of shells) {
      if (s.life <= 0) continue; s.life -= dt; if (s.life <= 0) { s.m.visible = false; continue; }
      if (s.m.position.y > 0.012 || s.v.y > 0) { s.v.y -= 12 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += s.rot.x * dt; s.m.rotation.z += s.rot.z * dt; if (s.m.position.y <= 0.012) { s.m.position.y = 0.012; if (!s.hit) { s.hit = true; G.audio.shell(s.kind); } if (Math.abs(s.v.y) > 1) { s.v.y *= -0.35; s.v.x *= 0.5; s.v.z *= 0.5; } else { s.v.set(0, 0, 0); s.m.rotation.set(Math.PI / 2, 0, rand(0, 6)); } } if (L && L.solidWorld(s.m.position.x, s.m.position.z)) { s.m.position.x -= s.v.x * dt; s.m.position.z -= s.v.z * dt; s.v.x *= -0.3; s.v.z *= -0.3; } }
    }
    for (const l of limbs) {
      if (l.life <= 0) continue; l.life -= dt; if (l.life <= 0) { l.g.visible = false; continue; }
      const p = l.g.position; if (l.life < 1.5) p.y -= dt * 0.08;
      if (l.drip > 0 && Math.random() < dt * 14) { l.drip -= dt * (l.rest ? 3 : 0.4); drops.spawn(p.x, p.y + 0.03, p.z, rand(-0.3, 0.3), l.rest ? rand(0.3, 1) : 0, rand(-0.3, 0.3), 0.5, 0.03, 0.24, 0.004, 0.004, 0.95, 8, 0, 0, 1); }
      if (l.rest) continue;
      l.v.y -= 13 * dt; p.addScaledVector(l.v, dt); l.g.rotation.x += l.rot.x * dt; l.g.rotation.y += l.rot.y * dt; l.g.rotation.z += l.rot.z * dt;
      if (L && L.solidWorld(p.x, p.z)) { p.x -= l.v.x * dt; p.z -= l.v.z * dt; l.v.x *= -0.35; l.v.z *= -0.35; this.decal('blood' + (1 + Math.floor(rand(3))), p.x, Math.max(0.2, p.y), p.z, -Math.sign(l.v.x) * (Math.abs(l.v.x) > Math.abs(l.v.z) ? 1 : 0), 0, -Math.sign(l.v.z) * (Math.abs(l.v.x) > Math.abs(l.v.z) ? 0 : 1), rand(0.3, 0.6)); }
      if (p.y <= l.r) {
        p.y = l.r; this.decal('blood' + (1 + Math.floor(rand(3))), p.x, 0.008, p.z, 0, 1, 0, rand(0.35, 0.8));
        if (Math.abs(l.v.y) > 2.2) { l.v.y *= -0.32; l.v.x *= 0.55; l.v.z *= 0.55; l.rot.multiplyScalar(0.5); }
        else { l.rest = true; l.v.set(0, 0, 0); this.dust(p.x, p.z, 0.5); if (l.kind === 'head') l.g.rotation.set(rand(-0.5, 0.5) + Math.PI / 2 * pick([0, 1, -1]), rand(6), rand(-0.5, 0.5)); else l.g.rotation.set(Math.PI / 2, 0, rand(6)); pools.length < 40 && this.pool(p.x, p.z, 0.45); }
      }
    }
    for (const g of gibs) {
      if (g.life <= 0) continue; g.life -= dt; if (g.life <= 0) { g.m.visible = false; continue; }
      if (g.life < 1) g.m.scale.multiplyScalar(1 - dt * 2);
      if (g.m.position.y > 0.06 || g.v.y > 0) {
        g.v.y -= 13 * dt; g.m.position.addScaledVector(g.v, dt); g.m.rotation.x += g.rot.x * dt; g.m.rotation.y += g.rot.y * dt;
        if (Math.random() < 0.3) drops.spawn(g.m.position.x, g.m.position.y, g.m.position.z, 0, 0, 0, 0.5, 0.03, 0.24, 0.004, 0.004, 0.95, 8, 0, 0, 1);
        if (L && L.solidWorld(g.m.position.x, g.m.position.z)) { g.m.position.x -= g.v.x * dt; g.m.position.z -= g.v.z * dt; g.v.x *= -0.3; g.v.z *= -0.3; }
        if (g.m.position.y <= 0.06) { g.m.position.y = 0.06; if (Math.abs(g.v.y) > 2) { g.v.y *= -0.3; g.v.x *= 0.5; g.v.z *= 0.5; this.decal('blood' + (1 + Math.floor(rand(3))), g.m.position.x, 0.008, g.m.position.z, 0, 1, 0, rand(0.3, 0.7)); } else g.v.set(0, 0, 0); }
      }
    }
    for (const t of tracers) { if (t.life <= 0) continue; t.life -= dt; t.m.material.opacity = Math.max(0, t.life / 0.055) * 0.55; if (t.life <= 0) t.m.visible = false; }
    if (muzzleL.intensity > 0) { muzzleL.userData.t -= dt; if (muzzleL.userData.t <= 0) muzzleL.intensity = 0; }
    if (boomL.intensity > 0) { boomL.userData.t -= dt; const q = Math.max(0, boomL.userData.t / 0.6); boomL.intensity = (boomL.userData.pk || 900) * q * q; }
    // Feuerbälle: quellen auf, steigen, kühlen von Weißgelb über Orange zu dunkler Glut ab
    for (const b of balls) {
      if (b.life <= 0) continue; b.life -= dt; if (b.life <= 0) { b.sp.visible = false; continue; }
      const q = 1 - b.life / b.max, e = 1 - (1 - q) * (1 - q), s = b.s0 + (b.s1 - b.s0) * e, c = b.sp.material.color, h = b.hot * (1 - q);
      b.sp.scale.set(s, s, 1); b.sp.position.addScaledVector(b.v, dt); b.v.multiplyScalar(1 - dt * 1.5);
      c.setRGB(0.45 + 2.9 * h * h, 0.1 + 1.5 * h * h * h, 0.02 + 0.55 * Math.pow(h, 5)); // Kern knapp über Weiß, damit die Struktur der Flammen sichtbar bleibt b.sp.material.opacity = q < 0.08 ? q / 0.08 : Math.pow(1 - q, 0.8);
    }
    for (const r of rings) { if (r.life <= 0) continue; r.life -= dt; if (r.life <= 0) { r.m.visible = false; continue; } const q = 1 - r.life / 0.45, s = r.r * (0.12 + 0.88 * Math.sqrt(q)); r.m.scale.set(s, 1, s); r.m.material.opacity = (1 - q) * 0.75; }
    // Trümmer: fliegen, prallen ab, bleiben liegen; manche ziehen eine Rauchfahne
    for (const d of debris) {
      if (d.life <= 0) continue; d.life -= dt; if (d.life <= 0) { d.m.visible = false; continue; } if (d.life < 1) d.m.scale.setScalar(d.s * d.life); if (d.rest) continue;
      const p = d.m.position; d.v.y -= 16 * dt; p.addScaledVector(d.v, dt); d.m.rotation.x += d.rot.x * dt; d.m.rotation.y += d.rot.y * dt; d.m.rotation.z += d.rot.z * dt;
      if (d.trail > 0) { d.trail -= dt; if (Math.random() < dt * 40) lit.spawn(p.x, p.y, p.z, rand(-0.2, 0.2), rand(0.1, 0.5), rand(-0.2, 0.2), rand(0.5, 1.1), rand(0.08, 0.16), 0.2, 0.19, 0.18, 0.4, -0.2, 1, 0.5); if (Math.random() < dt * 25) add.spawn(p.x, p.y, p.z, 0, 0, 0, 0.18, 0.05, 3, 1.2, 0.3, 1, 0, 0); }
      if (L && L.solidWorld(p.x, p.z)) { p.x -= d.v.x * dt; p.z -= d.v.z * dt; d.v.x *= -0.35; d.v.z *= -0.35; }
      if (L && L.theme.ceil && p.y > L.H - d.s) { p.y = L.H - d.s; d.v.y = -Math.abs(d.v.y) * 0.3; }
      if (p.y <= d.s * 0.4) { p.y = d.s * 0.4; if (Math.abs(d.v.y) > 2) { d.v.y *= -0.3; d.v.x *= 0.55; d.v.z *= 0.55; d.rot.multiplyScalar(0.5); if (Math.random() < 0.5) lit.spawn(p.x, 0.05, p.z, rand(-0.5, 0.5), rand(0.2, 0.7), rand(-0.5, 0.5), 0.6, 0.14, 0.4, 0.37, 0.33, 0.3, -0.1, 2, 0.6); } else { d.rest = true; d.v.set(0, 0, 0); } }
    }
    // Nachbrand am Explosionsort: Flammenzungen, Glut und eine Rauchsäule, die langsam versiegt
    for (let i = burns.length - 1; i >= 0; i--) {
      const b = burns[i]; b.t -= dt; if (b.t <= 0) { if (b.m) b.m.visible = false; burns.splice(i, 1); continue; }
      if (b.m) { const u = b.m.material.uniforms.uK, aim = b.k * Math.min(1, b.t / 2.2) * Math.min(1, (4.5 * b.k - b.t) / 0.35 + 0.15); u.value += (aim - u.value) * Math.min(1, dt * 8); } // schlägt hoch und sinkt dann in sich zusammen
      b.e -= dt; if (b.e > 0) continue; b.e = b.m ? 0.11 : 0.045; const f = Math.min(1, b.t / 2.5);
      for (let j = 0; j < 2; j++) add.spawn(b.x + rand(-0.9, 0.9) * b.k, b.y + rand(0, 0.15), b.z + rand(-0.9, 0.9) * b.k, rand(-0.2, 0.2), rand(0.8, 2.1) * f, rand(-0.2, 0.2), rand(0.25, 0.5), rand(0.16, 0.34) * f, 3, rand(0.9, 1.5), 0.2, 0.8, -1, 1, 1.5);
      lit.spawn(b.x + rand(-0.6, 0.6), b.y + 0.5, b.z + rand(-0.6, 0.6), rand(-0.3, 0.3), rand(1.4, 2.6), rand(-0.3, 0.3), rand(2, 3.6), rand(0.5, 0.9) * b.k, 0.09, 0.085, 0.08, 0.5 * f, -0.3, 0.7, 1.1);
      if (Math.random() < 0.3) this.ember(V.set(b.x + rand(-0.8, 0.8), b.y + 0.2, b.z + rand(-0.8, 0.8)));
    }
    if (rain) {
      const n = rainPos.length / 6;
      for (let i = 0; i < n; i++) {
        const j = i * 6; rainPos[j + 1] -= 24 * dt; rainPos[j] -= 2.5 * dt;
        if (rainPos[j + 1] < 0) { rainPos[j] = pp.x + rand(-15, 15); rainPos[j + 1] = rand(8, 13); rainPos[j + 2] = pp.z + rand(-15, 15); if (i % 9 === 0) lit.spawn(rainPos[j], 0.05, rainPos[j + 2], 0, 0.3, 0, 0.18, 0.07, 0.5, 0.55, 0.6, 0.25); }
        rainPos[j + 3] = rainPos[j] + 0.06; rainPos[j + 4] = rainPos[j + 1] + 0.55; rainPos[j + 5] = rainPos[j + 2];
      }
      rain.geometry.attributes.position.needsUpdate = true;
    }
  },
};
