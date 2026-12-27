// Spiegelnder Boden: nasses Pflaster mit Pfützen, glatte Fliesen, feuchter Beton.
// Die Szene wird ein zweites Mal von unten gespiegelt aufgenommen und als dünne, durchsichtige Schicht über den Boden gelegt.
// Flach gesehen spiegelt der Boden stark, von oben kaum (wie echtes Wasser); in Pfützen ist das Bild klar, daneben verwaschen.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { G, CELL } from './state.js';

const SHADER = {
  name: 'NasserBoden',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uTime: { value: 0 }, uPud: { value: 0.5 }, uGloss: { value: 0.4 }, uRain: { value: 0 }, uTile: { value: 0 }, uGain: { value: 1 }, uBlur: { value: 2.4 } },
  vertexShader: /* glsl */`
    uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
    void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vUv = textureMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime, uPud, uGloss, uRain, uTile, uGain, uBlur; varying vec4 vUv; varying vec3 vW;
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
    float fbm(vec2 p) { return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.13 + 7.1) + 0.15 * vnoise(p * 4.7 + 19.3); }
    // Regentropfen: Ringe, die sich in zufälligen Feldern ausbreiten
    float rings(vec2 p, float t) { vec2 c = floor(p), f = fract(p) - 0.5; float h = hash(c), ph = fract(t * (0.6 + h * 0.5) + h * 7.0), d = length(f - (vec2(hash(c + 3.1), hash(c + 9.7)) - 0.5) * 0.5); return sin((d - ph * 0.45) * 60.0) * smoothstep(0.09, 0.0, abs(d - ph * 0.45)) * (1.0 - ph); }
    void main() {
      vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
      float pud = smoothstep(uPud, uPud + 0.1, fbm(vW.xz * 0.33));                       // Pfützen: große, unregelmäßige Flecken
      float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 4.0);
      vec2 wob = vec2(vnoise(vW.xz * 7.0 + 3.0) - 0.5, vnoise(vW.xz * 7.0 + 31.0) - 0.5);  // Unebenheit des Belags
      float seam = uTile > 0.0 ? 1.0 - 0.6 * step(0.94, max(fract(vW.x * uTile), fract(vW.z * uTile))) : 1.0; // Fugen spiegeln nicht
      float rr = uRain > 0.0 ? (rings(vW.xz * 2.2, uTime) + rings(vW.xz * 3.1 + 5.0, uTime + 0.4)) * uRain : 0.0;
      vec2 uv = vUv.xy / vUv.w + wob * mix(0.012 * uBlur, 0.004, pud) + vec2(rr) * 0.012 * pud;
      float lod = mix(uBlur, 0.0, pud);                                                    // außerhalb der Pfützen verwaschen
      vec3 col = texture2D(tDiffuse, uv, lod).rgb;
      float a = mix(uGloss * (0.03 + 0.97 * fres) * seam, 0.3 + 0.64 * fres, pud);
      a *= 1.0 - smoothstep(55.0, 85.0, dist);                                           // in der Ferne ausblenden
      gl_FragColor = vec4(col * uGain, clamp(a, 0.0, 0.94));
    }`,
};

// Je Schauplatz: Pfützenschwelle (kleiner = mehr Pfützen, 9 = keine), Glanz daneben, Regenringe, Fugen je Meter
function look(T) {
  if (T.ceil) return T.step === 'tile' ? { pud: 9, gloss: 0.62, rain: 0, blur: 1.3, tile: T.floorRep ? T.floorRep / CELL * 2 : 0 } : T.step === 'metal' ? { pud: 9, gloss: 0.5, rain: 0, blur: 1.6, tile: 0 } : { pud: 0.56, gloss: 0.3, rain: 0, tile: 0 };
  if (T.rain) return T.city ? { pud: 0.45, gloss: 0.55, rain: 1, tile: 0 } : { pud: 0.55, gloss: 0.12, rain: 1, tile: 0 };
  return null; // trockener Tag: keine Spiegelung, keine Kosten
}

export function buildReflection(level, cells) {
  const q = G.q, T = level.theme, L = look(T); if (!q.refl || !L || !cells.length || globalThis.__noRefl) return null; // __noRefl: Schalter für die Ablaufprüfung im langsamen Software-Renderer
  const pos = new Float32Array(cells.length * 18); let o = 0;
  for (const [c, r] of cells) { const x0 = c * CELL, x1 = x0 + CELL, y0 = -r * CELL, y1 = y0 - CELL; pos.set([x0, y0, 0, x0, y1, 0, x1, y1, 0, x0, y0, 0, x1, y1, 0, x1, y0, 0], o); o += 18; } // liegt in der XY-Ebene und wird flach gelegt
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.computeBoundingSphere();
  const size = G.renderSize || [1280, 720], w = Math.max(256, Math.round(size[0] * q.refl)), h = Math.max(144, Math.round(size[1] * q.refl)); // Rechenauflösung der Szene, nicht die des Bildschirms
  const m = new Reflector(geo, { textureWidth: w, textureHeight: h, clipBias: 0.003, shader: SHADER, multisample: 0 });
  const rt = m.getRenderTarget(); rt.texture.generateMipmaps = true; rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
  m.material.transparent = true; m.material.depthWrite = false; m.material.polygonOffset = true; m.material.polygonOffsetFactor = -2; m.material.polygonOffsetUnits = -2;
  const U = m.material.uniforms; U.uPud.value = L.pud; U.uGloss.value = L.gloss; U.uRain.value = L.rain; U.uTile.value = L.tile; U.uBlur.value = L.blur || 2.4; U.uGain.value = T.day ? 0.8 : 1;
  m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.renderOrder = -5; m.frustumCulled = false; m.updateMatrixWorld();
  const base = m.onBeforeRender;
  m.onBeforeRender = function (renderer, scene, camera) { if (scene !== G.scene || camera !== G.camera) return; U.uTime.value = performance.now() / 1000; base.call(this, renderer, scene, camera); };
  m.userData.free = () => { m.dispose(); geo.dispose(); };
  return m;
}
