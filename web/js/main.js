// Einstieg: Renderer, Nachbearbeitung, Spielablauf, Hauptschleife.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { G, DIFFS, clamp, damp, store } from './state.js';
import { LEVELS } from './levels.js';
import { Level } from './level.js';
import { Player, FLASH } from './player.js';
import { Weapons } from './weapons.js';
import { En } from './enemies.js';
import { Avatar } from './avatar.js';
import { loadModels, modelCount } from './skinned.js';
import { loadProps, propCount, prop } from './props.js';
import { FX } from './fx.js';
import { Grenades } from './grenade.js';
import { Audio } from './audio.js';
import { openSoundTest, closeSoundTest } from './soundtest.js';
import { UI } from './ui.js';
import { loadPhotos, photoCount, syncPhotos } from './textures.js';
import { I, initInput, pollInput, consume, requestLock, releaseLock, resetInput, isNative, nativeMsg } from './input.js';

// px: Obergrenze der berechneten Bildpunkte. Ein 5K-Bildschirm hat 14,7 Millionen, das eingebaute Display eines 14-Zoll-MacBook Pro 5,9 Millionen;
// ohne Grenze rechnet dieselbe Stufe am externen Bildschirm das Zweieinhalbfache und ruckelt.
const QUALITY = {
  low:    { name: 'low', pr: 1, shadows: false, shadowSize: 512, bloom: false, tex: 256, texBig: false, particles: 0.5, decals: 50, lights: 3, corpses: 5, aniso: 2, hrtf: false, ao: false, px: 2.6e6 },
  medium: { name: 'medium', pr: 1.5, shadows: true, shadowSize: 1024, bloom: true, tex: 512, texBig: false, particles: 0.8, decals: 90, lights: 4, corpses: 8, aniso: 4, hrtf: false, ao: false, px: 4.2e6, tree: 'p_tree2' },
  high:   { name: 'high', pr: 2, shadows: true, shadowSize: 2048, bloom: true, tex: 512, texBig: true, particles: 1, decals: 140, lights: 6, corpses: 12, aniso: 16, hrtf: true, ao: true, hires: true, parallax: true, refl: 0.5, px: 6.2e6, tree: 'p_tree' },
  // Ultra: volle Bildschirmauflösung bis 3-fach, auf gewöhnlichen Bildschirmen 1,5-fach überabgetastet, immer mit Kantenglättung, Verschattung in voller Auflösung, schärfere Lampenschatten
  ultra:  { name: 'ultra', pr: 3, ss: 1.5, msaa: true, dynMin: 0.6, px: 12.5e6, shadowEvery: true, aoScale: 1, shadows: true, shadowSize: 4096, bloom: true, tex: 512, texBig: true, particles: 1.2, decals: 200, lights: 8, corpses: 16, aniso: 16, hrtf: true, ao: true, hires: true, parallax: true, refl: 0.7, tree: 'p_tree' },
};

// Abschließender Bildeffekt: Farbsäume, Tonemapping, Vignette, Filmkorn, Treffer- und Säureschleier
const FinalShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uDamage: { value: 0 }, uLow: { value: 0 }, uAcid: { value: 0 }, uHeal: { value: 0 }, uFade: { value: 1 }, uExposure: { value: 1.25 }, uVig: { value: 1 }, uRes: { value: new THREE.Vector2(1, 1) }, uSrc: { value: new THREE.Vector2(1, 1) }, uUp: { value: 0 }, uSharp: { value: 0.55 },
    uWave: { value: new THREE.Vector4(0.5, 0.5, 0, 0) }, uAspect: { value: 1.78 }, uBlast: { value: 0 }, uFlash: { value: 0 }, uSun: { value: new THREE.Vector3(0.5, 0.5, 0) }, uSunCol: { value: new THREE.Color(1, 0.9, 0.7) }, uSunT: { value: 1 }, uFlare: { value: 0 }, uStreak: { value: 0 }, uThr: { value: 1.3 }, uMotion: { value: new THREE.Vector2(0, 0) }, uCine: { value: 1 }, uHeat: { value: [new THREE.Vector4(), new THREE.Vector4()] } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uDamage, uLow, uAcid, uHeal, uFade, uExposure, uVig, uUp, uSharp; uniform vec2 uRes, uSrc; varying vec2 vUv;
    uniform vec4 uWave; uniform float uAspect, uBlast, uFlash, uSunT, uFlare, uStreak, uThr, uCine; uniform vec3 uSun, uSunCol; uniform vec2 uMotion; uniform vec4 uHeat[2];
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
    // Hochrechnen auf die Auflösung des Bildschirms: bikubisch (Catmull-Rom) mit fünf Abfragen statt der weichen linearen Mischung
    vec3 cubic(vec2 uv){
      vec2 sp = uv * uSrc, tc = floor(sp - 0.5) + 0.5, f = sp - tc;
      vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
      vec2 w12 = w1 + w2, t0 = (tc - 1.0) / uSrc, t3 = (tc + 2.0) / uSrc, t12 = (tc + w2 / w12) / uSrc;
      vec3 c = texture2D(tDiffuse, vec2(t12.x, t0.y)).rgb * (w12.x * w0.y) + texture2D(tDiffuse, vec2(t0.x, t12.y)).rgb * (w0.x * w12.y) + texture2D(tDiffuse, t12).rgb * (w12.x * w12.y) + texture2D(tDiffuse, vec2(t3.x, t12.y)).rgb * (w3.x * w12.y) + texture2D(tDiffuse, vec2(t12.x, t3.y)).rgb * (w12.x * w3.y);
      return c / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y);
    }
    void main(){
      vec2 uv = vUv, asp = vec2(uAspect, 1.0);
      // Druckwelle einer Explosion: ein Ring, der das Bild dahinter wie heiße Luft bricht
      if (uWave.w > 0.001) { vec2 d = (uv - uWave.xy) * asp; float l = length(d), e = (l - uWave.z) / (0.05 + uWave.z * 0.12); uv += d / max(l, 1e-4) / asp * uWave.w * exp(-e * e) * 0.05; }
      // Hitzeflimmern: über einem Brand wabert das Bild in einer aufsteigenden Säule (xy Fußpunkt, z Größe des Brands im Bild, w Stärke)
      for (int i = 0; i < 2; i++) { vec4 h = uHeat[i]; if (h.w > 0.001) { vec2 q = (uv - h.xy) * asp / h.z; float m = exp(-(q.x * q.x * 1.4 + (q.y - 1.2) * (q.y - 1.2) * 0.5)) * h.w, ph = uTime * 6.0; q *= 15.0;
        uv += m * h.z * 0.013 * vec2(sin(q.y * 2.3 - ph * 1.4 + sin(q.x * 1.7 + ph * 0.6) * 1.8), 0.6 * cos(q.y * 1.9 - ph + cos(q.x * 2.1) * 1.5)) / asp; } }
      vec2 c = uv - 0.5; float r2 = dot(c,c);
      vec2 wob = uAcid * 0.006 * vec2(sin(vUv.y*30.0+uTime*6.0), cos(vUv.x*26.0+uTime*5.0)); uv += wob; wob = vec2(0.0);
      float ab = (0.006 + uDamage*0.03 + uAcid*0.02 + uBlast*0.045) * r2;
      // Die Szene wird mit so vielen Bildpunkten gerechnet, wie die Grafikkarte flüssig schafft (uSrc), und hier auf die Auflösung des Bildschirms gebracht:
      // bikubisch hochgerechnet, auf den Wertebereich der Nachbarn begrenzt (keine Säume um Lampen), dann nachgeschärft.
      vec2 px = 1.0 / uSrc; vec3 mid = texture2D(tDiffuse, uv).rgb;
      vec3 n1 = texture2D(tDiffuse, uv + vec2(px.x, 0.0)).rgb, n2 = texture2D(tDiffuse, uv - vec2(px.x, 0.0)).rgb, n3 = texture2D(tDiffuse, uv + vec2(0.0, px.y)).rgb, n4 = texture2D(tDiffuse, uv - vec2(0.0, px.y)).rgb;
      vec3 lo = min(mid, min(min(n1, n2), min(n3, n4))), hi = max(mid, max(max(n1, n2), max(n3, n4)));
      vec3 col = uUp > 0.5 ? clamp(cubic(uv), lo, hi) : mid;
      col = clamp(col + clamp(col - (n1 + n2 + n3 + n4) * 0.25, -0.14, 0.14) * uSharp, lo * 0.85, hi * 1.15 + 0.02);
      // Farbsäume zum Bildrand hin: Rot und Blau leicht versetzt
      col.r += texture2D(tDiffuse, uv + c*ab).r - mid.r; col.b += texture2D(tDiffuse, uv - c*ab).b - mid.b; col = max(col, 0.0);
      // Erschütterung: das Bild verwischt kurz strahlenförmig
      if (uBlast > 0.01) { vec3 acc = col; for (int i = 1; i <= 6; i++) acc += texture2D(tDiffuse, uv - c * (float(i) * 0.013 * uBlast)).rgb; col = mix(col, acc / 7.0, min(1.0, uBlast * 1.5)); }
      if (uCine > 0.5) {
        // Bewegungsunschärfe bei schnellen Schwenks
        float ml = length(uMotion); if (ml > 0.002) { vec3 acc = col; for (int i = 1; i <= 4; i++) { float f = float(i) * 0.25; acc += texture2D(tDiffuse, uv + uMotion * f).rgb + texture2D(tDiffuse, uv - uMotion * f).rgb; } col = mix(col, acc / 9.0, smoothstep(0.002, 0.009, ml)); }
        // Waagerechte Lichtstreifen an sehr hellen Stellen (Mündungsfeuer, Flammen, Lampen), wie bei einem anamorphen Objektiv
        if (uStreak > 0.001) { vec3 st = vec3(0.0); float w = 0.0; for (int i = 1; i <= 7; i++) { float o = float(i) * float(i) * 0.0034, k = 1.0 - float(i) / 8.0; st += (max(texture2D(tDiffuse, uv + vec2(o, 0.0)).rgb - uThr, 0.0) + max(texture2D(tDiffuse, uv - vec2(o, 0.0)).rgb - uThr, 0.0)) * k; w += 2.0 * k; } col += min(st / w, vec3(4.0)) * uStreak * vec3(0.7, 0.9, 1.3); }
        // Lichtstrahlen: helle Stellen nahe der Sonne strahlen zum Betrachter hin aus; Baumkronen und Dachkanten werfen Schattenstreifen hinein. Die Abtastung ist je Bildpunkt versetzt, damit keine Stufen entstehen
        if (uSun.z > 0.001) { float jit = fract(52.9829189 * fract(dot(floor(vUv * uRes), vec2(0.06711056, 0.00583715)))); vec2 stp = (uSun.xy - uv) / 40.0 * 0.94, p = uv + stp * (jit - 0.5); vec3 acc = vec3(0.0); float dec = 1.0; for (int i = 0; i < 40; i++) { p += stp; vec3 s = texture2D(tDiffuse, p).rgb; float l = dot(s, vec3(0.3, 0.59, 0.11)); acc += min(s, vec3(6.0)) * smoothstep(uSunT, uSunT * 1.8, l) * smoothstep(0.46, 0.0, length((p - uSun.xy) * asp)) * dec; dec *= 0.979; } col += acc / 40.0 * uSun.z * uSunCol; }
        // Linsenreflexe gegenüber der Lichtquelle, nur wenn sie selbst im Bild zu sehen ist
        if (uFlare > 0.001) { vec2 g = 0.5 - uSun.xy; float f = 0.0, sv = smoothstep(uSunT * 1.6, uSunT * 3.2, dot(texture2D(tDiffuse, clamp(uSun.xy, 0.0, 1.0)).rgb, vec3(0.3, 0.59, 0.11))); f += smoothstep(0.09, 0.0, length((uv - (0.5 + g * 0.45)) * asp)) * 0.5; f += smoothstep(0.045, 0.0, length((uv - (0.5 + g * 0.8)) * asp)) * 0.8; f += smoothstep(0.16, 0.06, length((uv - (0.5 + g * 1.5)) * asp)) * 0.22; f += smoothstep(0.03, 0.0, length((uv - (0.5 - g * 0.35)) * asp)) * 0.7; col += uSunCol * f * uFlare * sv * 0.16; }
      }
      col += uFlash * vec3(1.6, 1.3, 0.9) * (1.1 - r2 * 1.6);
      // Überlauf abfangen: ein Glanzpunkt direkt an einer Explosion kann den Wertebereich sprengen (unendlich oder ungültig) und würde sonst als Farbfehler erscheinen
      col = vec3(col.r >= 0.0 ? min(col.r, 60.0) : (col.r < 0.0 ? 0.0 : 60.0), col.g >= 0.0 ? min(col.g, 60.0) : (col.g < 0.0 ? 0.0 : 60.0), col.b >= 0.0 ? min(col.b, 60.0) : (col.b < 0.0 ? 0.0 : 60.0)); // ungültige Werte gelten als sehr hell
      col = aces(col * uExposure);
      float l = dot(col, vec3(0.299,0.587,0.114));
      col = mix(col, vec3(l), 0.12 + uLow*0.55);
      col *= mix(vec3(0.93,1.0,1.06), vec3(1.05,1.0,0.93), smoothstep(0.0,0.7,l));
      col *= mix(1.0 - 0.78 * uVig, 1.0, smoothstep(0.85, 0.12, r2*1.9));
      float pulse = 0.5 + 0.5*sin(uTime*5.0);
      float edge = smoothstep(0.03, 0.42, r2);
      col *= 1.0 - 0.35 * min(uDamage, 1.0) * edge;
      col = mix(col, vec3(0.3,0.0,0.0), clamp(min(uDamage, 1.0)*(0.05+edge*0.7) + uLow*edge*(0.3+0.25*pulse), 0.0, 0.7));
      col = mix(col, vec3(0.35,0.6,0.05), uAcid*(0.2+edge*0.6));
      col += vec3(0.1,0.3,0.14) * uHeal * edge;
      float n = fract(sin(dot(vUv*uRes + mod(uTime,10.0)*61.0, vec2(12.9898,78.233))) * 43758.5453);
      col = pow(max(col,0.0), vec3(1.0/2.2));
      col += (n-0.5) * 0.035;
      gl_FragColor = vec4(col * uFade, 1.0);
    }`,
};

let renderer, scene, camera, composer, bloom, gtao, finalPass, worldPass, weaponPass, player, canvas;
// Leistungsregelung: misst die echte Bildzeit und nimmt erst die Auflösung, dann die Spiegelung zurück, bis 60 Bilder je Sekunde gehalten werden
const FWD = new THREE.Vector3();
const PERF = { hist: [], acc: 0, n: 0, worst: 0, t: 0, quiet: 2, wait: 10, since: 0, upAt: -99, reflOff: false, key: '', fps: 0, max: 0, showT: 0, w: 0, h: 0, dpr: 0 };
let last = 0, dyn = 1, fade = 0, fadeTarget = 1, snapshot = null, menuT = 0, needsRender = true, pendingNext = null;

function pickQuality() { const s = G.settings.quality; return QUALITY[s] || (G.touch ? QUALITY.medium : QUALITY.high); }

function resize() {
  const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight), dpr = devicePixelRatio || 1;
  const key = `${G.q.name}:${w}x${h}@${dpr}`; if (key !== PERF.key) { PERF.key = key; const m = (store('perf') || {})[key]; dyn = m ? clamp(m.d, G.q.dynMin || 0.55, 1) : 1; PERF.reflOff = !!(m && m.r); PERF.wait = 10; PERF.quiet = 2; PERF.acc = PERF.n = PERF.t = 0; } // je Bildschirm gemerkt: was dort zuletzt flüssig lief
  // Ausgabe in der Auflösung des Bildschirms (höchstens 16 Millionen Bildpunkte), Szene in der Rechenauflösung: Obergrenze der Stufe mal Regelung
  const out = Math.min(Math.max(dpr, G.q.ss || 1), G.q.pr, Math.sqrt(16e6 / (w * h))), pr = Math.max(0.5, Math.min(out, Math.sqrt((G.q.px || 1e9) / (w * h))) * dyn);
  PERF.w = Math.round(w * pr); PERF.h = Math.round(h * pr); PERF.ow = Math.floor(w * out); PERF.oh = Math.floor(h * out); PERF.dpr = dpr; G.renderSize = [PERF.w, PERF.h];
  if (renderer.getPixelRatio() !== out || canvas.width !== PERF.ow || canvas.height !== PERF.oh) { renderer.setPixelRatio(out); renderer.setSize(w, h, false); } // nur bei echter Änderung: das Neuanlegen des Ausgabebilds kostet selbst einen Aussetzer
  composer.setPixelRatio(pr); composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix(); G.wCamera.aspect = w / h; G.wCamera.updateProjectionMatrix();
  const U = finalPass.uniforms, k = pr / out; U.uRes.value.set(w * out, h * out); U.uSrc.value.set(Math.round(w * pr), Math.round(h * pr)); U.uUp.value = k < 0.985 ? 1 : 0; U.uSharp.value = 0.55 + Math.min(0.5, (1 - k) * 1.1); needsRender = true;
}

const msaa = () => (G.q.msaa || (G.q.name === 'high' && Math.min(devicePixelRatio || 1, G.q.pr) < 2) ? 4 : 0); // Kantenglättung der Zwischenbilder

// Ansicht wechseln: Ego oder über die Schulter. Die Einstellung wird gemerkt.
function setView(tp) { G.tp = G.settings.tp = !!tp; store('settings', G.settings); const el = document.getElementById('set-tp'); if (el) el.checked = G.tp; if (player) player.camD = undefined; }
function applyQuality() {
  G.q = pickQuality(); renderer.shadowMap.enabled = G.q.shadows; bloom.enabled = G.q.bloom; gtao.enabled = G.q.ao;
  Avatar.shadows(); if (player) { player.applyQuality(); if (G.level) player.flash.castShadow = player.wantShadow && !G.level.theme.moon; }
  scene.traverse(o => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) m.needsUpdate = true; } });
  const smp = msaa(); for (const rt of [composer.renderTarget1, composer.renderTarget2]) if (rt.samples !== smp) { rt.samples = smp; rt.dispose(); }
  syncPhotos(); PERF.key = ''; resize();
}

function boot() {
  canvas = document.getElementById('c');
  G.touch = (matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0) || /[?&]touch=1/.test(location.search);
  document.body.classList.toggle('touch', G.touch); document.body.classList.toggle('native', isNative());
  if (window.__desktop) { // Desktop-App (Windows): Beenden-Taste zeigen, Vollbild-Hinweis in der Steuerung
    const ex = document.getElementById('btn-exit'), hk = document.getElementById('h-keys'), dl = document.getElementById('dl-keys'); if (ex) ex.hidden = false; if (hk) hk.textContent = 'Tastatur und Maus';
    if (dl && !dl.dataset.desk) { dl.dataset.desk = '1'; dl.insertAdjacentHTML('beforeend', '<dt>F11</dt><dd>Vollbild an / aus</dd><dt>Alt + F4</dt><dd>Spiel beenden</dd>'); } }
  Object.assign(G.settings, store('settings') || {}); G.tp = !!G.settings.tp; G.avatar = Avatar;
  // Tageszeit für Außenkapitel: Auswahl im Einsatzbriefing, das Kapitel wird sofort neu aufgebaut
  document.querySelectorAll('.tod').forEach(b => b.addEventListener('click', () => { if (G.mode !== 'brief' || G.settings.tod === b.dataset.tod) return; G.settings.tod = b.dataset.tod; store('settings', G.settings); loadLevel(G.levelIndex); UI.brief(LEVELS[G.levelIndex]); }));
  G.q = pickQuality(); G.diff = DIFFS[G.diffKey];
  renderer = G.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.shadowMap.enabled = G.q.shadows; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = true;
  scene = G.scene = new THREE.Scene(); camera = G.camera = new THREE.PerspectiveCamera(G.settings.fov, 1, 0.08, 220); camera.rotation.order = 'YXZ'; scene.add(camera);
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environment = env; G.envRoom = env; pm.dispose();
  G.fx = FX; G.audio = Audio; G.ui = UI; G.weapons = Weapons; G.en = En;
  Weapons.init(); G.wScene.environment = env; G.wScene.environmentIntensity = 0.16;
  FX.init(scene); Grenades.init(scene);
  player = G.player = new Player();

  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: msaa() });
  composer = new EffectComposer(renderer, rt);
  worldPass = new RenderPass(scene, camera); weaponPass = new RenderPass(G.wScene, G.wCamera); weaponPass.clear = false; weaponPass.clearDepth = true;
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.6, 0.92); bloom.enabled = G.q.bloom;
  // Überstrahlen: Eingangswerte begrenzen. Ein einzelner übergelaufener Bildpunkt würde beim Weichzeichnen sonst einen ganzen Farbkanal im Bild auslöschen.
  { const hp = bloom.materialHighPassFilter, a = 'vec4 texel = texture2D( tDiffuse, vUv );'; if (hp && hp.fragmentShader.includes(a)) { hp.fragmentShader = hp.fragmentShader.replace(a, a + ' texel.rgb = vec3(texel.r >= 0.0 ? min(texel.r, 40.0) : (texel.r < 0.0 ? 0.0 : 40.0), texel.g >= 0.0 ? min(texel.g, 40.0) : (texel.g < 0.0 ? 0.0 : 40.0), texel.b >= 0.0 ? min(texel.b, 40.0) : (texel.b < 0.0 ? 0.0 : 40.0));'); hp.needsUpdate = true; } }
  finalPass = G.final = new ShaderPass(FinalShader);
  // Umgebungsverschattung: dunkelt Ecken, Fugen und Kontaktstellen ab. Durchsichtiges (Lichtkegel, Blutflecken, Leuchtpunkte) zählt nicht mit.
  gtao = new GTAOPass(scene, camera, 4, 4, undefined, { radius: 0.5, distanceExponent: 1.2, thickness: 1, scale: 1.15, samples: 10 }); gtao.enabled = G.q.ao; gtao.blendIntensity = 0.9;
  const fullSize = gtao.setSize.bind(gtao); gtao.setSize = (w, h) => { const k = G.q.aoScale || 0.6; fullSize(Math.ceil(w * k), Math.ceil(h * k)); }; // weich genug für geringere Auflösung, spart Rechenzeit
  const hideSolid = gtao.overrideVisibility.bind(gtao);
  gtao.overrideVisibility = () => { hideSolid(); scene.traverse(o => { const m = o.material; if (o.isSprite || (m && !Array.isArray(m) && ((m.transparent && !m.depthWrite) || m.alphaTest > 0))) o.visible = false; }); }; // ausgestanzte Flächen (Laub, Gras, Zäune) zählten sonst als volle Rechtecke und würfen dunkle Höfe
  composer.addPass(worldPass); composer.addPass(gtao); composer.addPass(weaponPass); composer.addPass(bloom); composer.addPass(finalPass);
  G.post = finalPass.uniforms; G.gtao = gtao;

  UI.init({
    age: () => { UI.show('menu'); fadeTarget = 1; Audio.startAmbient('menu'); },
    newgame: () => startGame(0, true), continue: () => startGame(Math.min(store('progress') || 0, LEVELS.length - 1), true), start: (i) => startGame(i, true),
    settings: () => UI.show('settings'), controls: () => UI.show('controls'), credits: () => UI.show('credits'), sounds: () => { openSoundTest(); UI.show('sounds'); }, sndback: () => { closeSoundTest(); UI.show('menu'); }, back: () => UI.show(G.level && G.mode === 'pause' ? 'pause' : 'menu'),
    begin: () => beginPlay(), resume: () => resume(), retry: () => retry(), next: () => nextLevel(), quit: () => toMenu(), closenote: () => resume(), pset: () => UI.show('settings'), pctl: () => UI.show('controls'),
    quality: () => applyQuality(), view: () => setView(G.settings.tp), exit: () => { if (window.__desktop) window.__desktop.quit(); },
  });
  initInput(canvas, pause);
  addEventListener('resize', resize); if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
  resize();
  UI.show('age');
  // Kulisse fürs Hauptmenü im Hintergrund aufbauen, damit der erste Bildaufbau nicht blockiert
  setTimeout(() => { buildMenuScene(); UI.loading(false); }, 60);
  requestAnimationFrame(loop);
  loadModels(); Weapons.loadModels(); loadPhotos(); loadProps(); // Figuren, Waffen und Fotomaterialien schon im Menü laden
  window.__game = { perf: { P: PERF, feed: (raw) => govern(raw, true), get dyn() { return dyn; }, pace },  G, startGame, beginPlay, En, Weapons, Avatar, setView, Audio, Grenades, FX, loadModels, modelCount, loadPhotos, photoCount, loadProps, propCount, prop }; // für Tests
}

function clearLevel() { En.clear(); FX.reset(); Grenades.reset(); G.bt = 0; if (G.level) { G.level.dispose(); G.level = null; } UI.boss(false); UI.prompt(null); UI.mark(null); }

function buildMenuScene() {
  clearLevel(); G.diff = DIFFS[G.diffKey]; G.level = new Level(LEVELS.find(l => l.id === 'sanatorium') || LEVELS[0]); // Hintergrund des Hauptmenüs: Flur im Sanatorium
  player.resetRun(); player.place(G.level.start.x + 4.5, G.level.start.z + 3, -1.1); player.flash.castShadow = player.wantShadow; player.flash.intensity = FLASH;
  camera.position.set(player.pos.x, 1.5, player.pos.z); G.mode = 'menu'; menuT = 0; fade = 0; fadeTarget = 1;
}

function startGame(index, fresh) {
  Audio.init(); Audio.resume(); releaseLock(); G.diff = DIFFS[G.diffKey]; G.levelIndex = index; UI.loading(true, LEVELS[index].title);
  if (fresh) {
    player.fresh(); Weapons.reset();
    // Wer bei einem späteren Kapitel einsteigt, bekommt die bis dahin üblichen Waffen
    const kit = index > 0 ? ['shotgun', 'smg', 'rifle'] : []; // alle drei liegen im ersten Kapitel
    for (const id of kit) { const s = Weapons.state[id]; s.owned = true; s.reserve = Math.round(Weapons.defs[id].start * G.diff.ammo); }
    if (index > 0) { Weapons.state.pistol.reserve = 45; player.medkits = 2; }
    G.stats = null;
  }
  G.mode = 'loading';
  whenReady(() => { loadLevel(index); UI.brief(LEVELS[index]); UI.loading(false); UI.show('brief'); G.mode = 'brief'; });
}
// Erst wenn die Figuren geladen sind (höchstens 25 s warten; ohne sie erscheinen die berechneten Körper)
function whenReady(fn) { Promise.race([Promise.all([loadModels(), Weapons.loadModels(), loadPhotos(), loadProps()]), new Promise(r => setTimeout(r, 25000))]).then(() => setTimeout(fn, 50)); }

function loadLevel(index) {
  clearLevel(); const def = LEVELS[index]; G.levelIndex = index;
  const deaths = G.stats && G.stats.level === index ? G.stats.deaths : 0;
  G.stats = { level: index, kills: 0, shots: 0, hits: 0, headshots: 0, damage: 0, time: 0, deaths };
  const L = G.level = new Level(def); L.populate();
  player.resetRun(); player.place(L.start.x, L.start.z, def.face); player.flash.castShadow = player.wantShadow && !L.theme.moon; player.flash.intensity = FLASH;
  camera.fov = G.settings.fov; camera.updateProjectionMatrix();
  FX.setRain(!!L.theme.rain); Audio.setReverb(L.theme.reverb[0], L.theme.reverb[1]); Audio.open = !L.theme.ceil; // unter freiem Himmel hallen Schüsse anders
  // Tageslicht: keine Taschenlampe, kaum Randabdunklung, Überstrahlen erst bei wirklich hellen Flächen
  const day = !!L.theme.day, dusk = !!L.theme.dusk; if (day) { player.flashOn = false; player.flash.intensity = 0; }
  bloom.strength = day ? 0.26 : 0.55; bloom.threshold = day ? 1.2 : 0.92; finalPass.uniforms.uVig.value = day ? 0.38 : dusk ? 0.7 : 1; finalPass.uniforms.uExposure.value = day ? 1.08 : 1.25;
  G.wScene.environment = scene.environment;
  L.updateFlow(player.pos.x, player.pos.z); G.tension = 0; G.time = 0; G.shake = 0;
  snapshot = { w: Weapons.snapshot(), hp: player.hp, med: player.medkits };
  UI.objective(L.objective); L.tasks.refresh(false); UI.task(null); Weapons.show(); UI.frame(0); resetInput();
  player.update(0.016); needsRender = true; fade = 0; fadeTarget = 1; prewarm();
}

function beginPlay() { Audio.init(); Audio.resume(); UI.show(null); G.mode = 'play'; requestLock(); Audio.startAmbient(G.level.theme.city && !G.level.theme.rain ? 'cityday' : G.level.def.theme); last = performance.now() / 1000; UI.objective(G.level.objective, true); }
function pause() { if (G.mode !== 'play') return; G.mode = 'pause'; releaseLock(); UI.show('pause'); Audio.suspend(); needsRender = true; }
function resume() { if (G.mode !== 'pause' && G.mode !== 'note') return; UI.show(null); G.mode = 'play'; Audio.resume(); requestLock(); resetInput(); last = performance.now() / 1000; }
function retry() {
  Audio.resume(); Weapons.restore(snapshot.w); player.hp = Math.max(snapshot.hp, 60); player.medkits = Math.max(snapshot.med, 1);
  UI.loading(true, 'Neuer Versuch'); G.mode = 'loading'; UI.show(null);
  whenReady(() => { loadLevel(G.levelIndex); UI.loading(false); beginPlay(); });
}
function completeLevel() {
  const S = G.stats, i = G.levelIndex, lastLevel = i === LEVELS.length - 1; G.mode = 'done'; releaseLock(); Audio.stopAmbient(); Audio.pickup('weapon');
  store('progress', Math.max(store('progress') || 0, Math.min(i + 1, LEVELS.length - 1)));
  const acc = S.shots ? S.hits / S.shots : 0, score = acc * 40 + clamp(S.headshots / Math.max(1, S.kills), 0, 1) * 25 + clamp(1 - S.damage / 250, 0, 1) * 25 + (S.deaths === 0 ? 10 : 0);
  UI.done(LEVELS[i], S, score > 72 ? 'S' : score > 56 ? 'A' : score > 40 ? 'B' : 'C', lastLevel); UI.show('done'); pendingNext = lastLevel ? 'end' : i + 1;
}
function nextLevel() {
  if (pendingNext === 'end') { UI.ending(); UI.show('end'); G.mode = 'end'; return; }
  G.levelIndex = pendingNext; UI.loading(true, LEVELS[pendingNext].title); G.mode = 'loading'; UI.show(null);
  whenReady(() => { loadLevel(pendingNext); UI.brief(LEVELS[pendingNext]); UI.loading(false); UI.show('brief'); G.mode = 'brief'; });
}
function toMenu() { Audio.resume(); Audio.stopAmbient(); releaseLock(); UI.chapters(); UI.loading(true, 'Hauptmenü'); setTimeout(() => { buildMenuScene(); UI.loading(false); UI.show('menu'); Audio.startAmbient('menu'); }, 50); }

// Bildeffekte je Bild: Druckwelle, Blitz, Erschütterung, Sonnenstrahlen, Linsenreflexe, Bewegungsunschärfe
const CV = new THREE.Vector3(), CD = new THREE.Vector3(); let cYaw = 0, cPitch = 0, sunVis = 0, sunT = 0;
function cineFx(U, L, dt) {
  const play = G.mode === 'play', on = G.settings.cine !== false, asp = camera.aspect, tanF = Math.tan(camera.fov * Math.PI / 360);
  U.uAspect.value = asp; U.uCine.value = on && G.q.name !== 'low' ? 1 : 0;
  // Druckwelle: Mittelpunkt und Radius auf den Bildschirm umrechnen
  const w = G.wave, W = U.uWave.value; W.w = 0;
  if (w && play) { w.t += dt; const T = 0.75; if (w.t >= T) G.wave = null; else { CV.copy(w.p).project(camera); const dist = Math.max(1.5, camera.position.distanceTo(w.p)), behind = CV.z > 1; W.set(behind ? 0.5 : CV.x * 0.5 + 0.5, behind ? 0.5 : CV.y * 0.5 + 0.5, (24 * w.t) / dist / tanF * 0.5, (behind && dist > 9 ? 0 : w.k) * (1 - w.t / T)); } }
  // Hitzeflimmern über den zwei nächsten sichtbaren Bränden
  const H = U.uHeat.value; H[0].w = H[1].w = 0;
  if (play && G.q.name !== 'low') { const hs = FX.heat().map(h => [Math.hypot(h[0] - camera.position.x, h[1] - camera.position.y, h[2] - camera.position.z), h]).filter(e => e[0] < 45).sort((a, b) => a[0] - b[0]); let n = 0;
    for (const [dist, h] of hs) { if (n > 1) break; CV.set(h[0], h[1], h[2]).project(camera); if (CV.z > 1 || Math.abs(CV.x) > 1.4 || Math.abs(CV.y) > 1.6 || (L && !L.los(h[0], h[2], camera.position.x, camera.position.z))) continue;
      H[n++].set(CV.x * 0.5 + 0.5, CV.y * 0.5 + 0.5, h[3] / Math.max(dist, 1.2) / tanF * 0.5, h[4] * clamp(1.4 - dist / 40, 0, 1)); } }
  G.flashFx = (G.flashFx || 0) * Math.exp(-dt * 9); G.blastFx = (G.blastFx || 0) * Math.exp(-dt * 3.2);
  U.uFlash.value = play ? G.flashFx * (on ? 1 : 0.3) : 0; U.uBlast.value = play ? G.blastFx : 0; // ohne Filmeffekte nur ein schwacher Blitz
  // Schwenkgeschwindigkeit der Kamera → Bewegungsunschärfe
  camera.getWorldDirection(CD); const yaw = Math.atan2(-CD.x, -CD.z), pitch = Math.asin(clamp(CD.y, -1, 1)); let dy = yaw - cYaw; if (dy > Math.PI) dy -= 2 * Math.PI; else if (dy < -Math.PI) dy += 2 * Math.PI; const dp = pitch - cPitch; cYaw = yaw; cPitch = pitch;
  const M = U.uMotion.value; if (play && dt < 0.05) { M.set(dy / (2 * Math.atan(tanF * asp)) * 0.45, -dp / (2 * Math.atan(tanF)) * 0.45); const ml = M.length(); if (ml > 0.02) M.multiplyScalar(0.02 / ml); } else M.set(0, 0);
  // Sonne oder Mond: Lage im Bild für Lichtstrahlen; Linsenreflexe nur bei freier Sicht
  const S = U.uSun.value; let rays = 0, flare = 0;
  if (L && L.sunDir && !L.theme.ceil && on) {
    const T = L.theme, day = !!T.day, dusk = !!T.dusk; CV.copy(camera.position).addScaledVector(L.sunDir, 100).project(camera); // innerhalb der Sichtweite der Kamera, sonst gilt der Punkt als verdeckt
    if (CV.z < 1) { const sx = CV.x * 0.5 + 0.5, sy = CV.y * 0.5 + 0.5, edge = Math.max(Math.abs(CV.x), Math.abs(CV.y)), fade = 1 - clamp((edge - 0.85) / 0.5, 0, 1); S.x = sx; S.y = sy;
      sunT -= dt; if (sunT <= 0) { sunT = 0.12; sunVis = L.raycast(camera.position, L.sunDir, 300) ? 0 : 1; }
      rays = fade * (day ? 0.34 : dusk ? 0.6 : 0); flare = fade * sunVis * (day ? 0.9 : dusk ? 1 : 0); // nachts steht der Mond als Bild am Himmel, nicht in Richtung des Lichts
      U.uSunT.value = day ? 1.15 : dusk ? 0.42 : 0.3; U.uSunCol.value.setRGB(...(day ? [1, 0.93, 0.8] : dusk ? [1, 0.62, 0.34] : [0.6, 0.7, 1])); }
  }
  S.z = damp(S.z, rays, 6, dt); U.uFlare.value = damp(U.uFlare.value, flare, 5, dt);
  U.uStreak.value = on ? (L && L.theme.day ? 0.1 : 0.3) : 0; U.uThr.value = bloom.threshold + 0.35;
}

// Gleichmäßige Bildzeiten: die gemeldeten Zeitstempel schwanken um ein, zwei Millisekunden, obwohl der Bildschirm im festen Takt zeigt.
// Liegt eine Bildzeit nah an einem Vielfachen des üblichen Takts, wird genau dieses Vielfache gerechnet – Bewegungen laufen dann ohne Zittern.
function pace(raw) {
  const h = PERF.hist; if (!(raw > 0) || raw > 0.25) return raw; h.push(raw); if (h.length > 15) h.shift(); if (h.length < 9) return raw;
  const s = h.slice().sort((a, b) => a - b), med = s[s.length >> 1], k = Math.round(raw / med); return k >= 1 && k <= 3 && Math.abs(raw - k * med) < 0.22 * med ? k * med : raw;
}
// Alle anderthalb Sekunden: Ist das Bild zu langsam, sofort so weit zurücknehmen, wie die Messung verlangt. Wieder herauf geht es erst nach einer Wartezeit,
// die sich verdoppelt, wenn der Versuch scheitert – sonst pendelt die Auflösung, und jede Umstellung kostet selbst einen Aussetzer.
function govern(raw, test) {
  const P = PERF, L = G.level; if (globalThis.__fixedRes && !test) return; if (L && L.refl) L.refl.visible = !P.reflOff; // __fixedRes: Schalter der Prüfwerkzeuge, deren Software-Renderer sonst sofort heruntergeregelt würde
  if (!(raw > 0) || raw > 0.25) { P.acc = P.n = P.t = P.worst = 0; return; } if (P.quiet > 0) { P.quiet -= raw; return; }
  P.acc += raw; P.n++; P.t += raw; P.since += raw; if (raw > P.worst) P.worst = raw; if (P.t < 1.5) return;
  const avg = P.acc / P.n, dmin = G.q.dynMin || 0.55, goal = 1 / 60; P.fps = 1 / avg; P.max = P.worst; P.acc = P.n = P.t = P.worst = 0;
  if ((devicePixelRatio || 1) !== P.dpr) { resize(); return; } // Fenster auf einen anderen Bildschirm gezogen
  const hasRefl = !!(L && L.refl); let nd = dyn, nr = P.reflOff;
  if (avg > 1 / 54) { // zu langsam
    if (dyn > 0.8 + 1e-3 || (dyn > dmin + 1e-3 && (P.reflOff || !hasRefl))) nd = Math.max(dyn > 0.8 + 1e-3 && hasRefl && !P.reflOff ? 0.8 : dmin, Math.min(dyn - 0.08, dyn * Math.sqrt(goal / avg) * 0.97));
    else if (hasRefl && !P.reflOff) nr = true;
    if (nd !== dyn || nr !== P.reflOff) { if (P.since - P.upAt < 8) P.wait = Math.min(240, P.wait * 2); } P.good = 0;
  } else if (avg < 1 / 58 && (P.good = (P.good || 0) + 1.5) > P.wait && (dyn < 1 || P.reflOff)) { // Luft nach oben: vorsichtig einen Schritt zurück
    if (P.reflOff && dyn >= 0.8 - 1e-3) nr = false; else nd = Math.min(1, dyn + 0.08); P.upAt = P.since; P.good = 0;
  }
  if (nd !== dyn || nr !== P.reflOff) { const res = nd !== dyn; dyn = nd; P.reflOff = nr; const m = store('perf') || {}; m[P.key] = { d: +dyn.toFixed(2), r: nr ? 1 : 0 }; store('perf', m); if (res) resize(); P.quiet = 0.6; }
}
// Shader und Texturen schon beim Laden an die Grafikkarte geben, damit das erste Auftauchen im Spiel keinen Aussetzer kostet
function prewarm() {
  try {
    const seen = new Set(); scene.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) for (const k in m) { const t = m[k]; if (t && t.isTexture && t.image && !seen.has(t)) { seen.add(t); if (!t.isRenderTargetTexture && !t.isCompressedTexture) renderer.initTexture(t); } } });
    renderer.setRenderTarget(composer.renderTarget1); renderer.compile(scene, camera); renderer.setRenderTarget(null); // im Zwischenbild der Bildkette: dort gelten andere Ausgabe-Einstellungen als auf dem Bildschirm
  } catch (e) { renderer.setRenderTarget(null); }
}
function loop(tms) {
  requestAnimationFrame(loop);
  const now = tms / 1000, raw = now - last; let dt = Math.min(0.05, Math.max(0.001, pace(raw))); last = now;
  if (G.slowmo) dt *= G.slowmo; // Zeitlupe, nur für die Bewegungsprobe (tools/motion.mjs)
  const rdt = dt; // Echtzeit, für Bildeffekte
  // Kurze Zeitlupe nach großen Explosionen: weich hinein und wieder heraus
  if (G.bt > 0 && G.mode === 'play') { const T = 1.15, f = Math.min(1, (T - G.bt) / 0.07, G.bt / 0.3); dt *= 1 - 0.68 * Math.max(0, f); G.bt -= rdt; }
  const U = finalPass.uniforms, L = G.level;
  if (G.mode === 'play') {
    G.time += dt; G.stats.time += dt; pollInput(dt);
    if (consume('pause')) { pause(); return; }
    if (consume('view')) { setView(!G.tp); UI.toast(G.tp ? 'Schulteransicht' : 'Ego-Ansicht'); }
    player.update(dt); Weapons.update(dt); Grenades.update(dt); Avatar.update(dt); L.update(dt); En.update(dt); FX.update(dt, camera, player.flashOn);
    const it = player.dead ? null : L.interactable(); UI.prompt(it ? it.label : null);
    if (consume('interact') && it) {
      if (it.kind === 'note') { it.n.read = true; UI.note(L.def.notes[it.n.i] || L.def.notes[0]); G.mode = 'note'; releaseLock(); UI.show('note'); Audio.pickup('ammo'); }
      else if (it.kind === 'exit') { completeLevel(); return; }
      else if (it.kind === 'task') it.run();
      else { UI.toast(it.msg || 'Erst muss Probandin Null sterben.', 'warn'); Audio.deny(); }
    }
    const f = camera.getWorldDirection(FWD); Audio.listener(camera.position, f.x, f.y, f.z); Audio.update(dt, player.hp, G.bossFight);
    UI.frame(dt);
    if (player.dead && player.deadT > 2.1) { G.stats.deaths++; G.mode = 'dead'; releaseLock(); Audio.stopAmbient(); UI.show('dead'); }
    U.uDamage.value = player.hurtT; U.uLow.value = damp(U.uLow.value, player.hp < 35 ? 1 - player.hp / 35 : 0, 4, dt); U.uAcid.value = player.acidT; U.uHeal.value = player.healFx;
    needsRender = true;
  } else if (G.mode === 'menu' && L) {
    // Ruhige Kamerafahrt durch den ersten Flur als Menühintergrund
    menuT += dt; G.time += dt; const y = -1.1 + Math.sin(menuT * 0.11) * 0.5;
    camera.position.set(player.pos.x + Math.sin(menuT * 0.07) * 0.8, 1.5 + Math.sin(menuT * 0.5) * 0.02, player.pos.z); camera.rotation.set(Math.sin(menuT * 0.17) * 0.06 - 0.02, y, 0, 'YXZ');
    L.updateLamps(dt, camera.position.x, camera.position.z); FX.update(dt, camera, true);
    U.uDamage.value = 0; U.uLow.value = 0; U.uAcid.value = 0; U.uHeal.value = 0; needsRender = true;
  }
  if (!needsRender || !L) return;
  needsRender = false;
  fade = damp(fade, fadeTarget, 2.5, dt); if (Math.abs(fade - fadeTarget) > 0.01) needsRender = true;
  U.uTime.value = now; U.uFade.value = fade; cineFx(U, L, rdt);
  weaponPass.enabled = G.mode !== 'menu' && !player.dead && !G.tp; if (Avatar.e && (G.mode === 'menu' || !G.tp)) Avatar.e.root.visible = false; // im Hauptmenü und in der Ego-Ansicht keine Figur
  composer.render(dt);
  if (G.mode === 'play') govern(raw);
  if (G.settings.fps) { PERF.showT -= rdt; if (PERF.showT <= 0) { PERF.showT = 0.5; UI.perf(`${Math.round(PERF.fps || 1 / raw)} B/s · längstes Bild ${Math.round((PERF.max || raw) * 1000)} ms · gerechnet ${PERF.w}×${PERF.h}, gezeigt ${PERF.ow}×${PERF.oh} · ${G.q.name}${L.refl ? (PERF.reflOff ? ' · Spiegelung aus' : ' · Spiegelung an') : ''}`); } } else if (PERF.showT !== -1) { PERF.showT = -1; UI.perf(null); }
}

// Fortschritt über einen Seitenneuaufbau hinweg erhalten (z. B. wenn die Seite neu veröffentlicht wird)
try { if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(() => ({ progress: store('progress') || 0, diff: G.diffKey })); } catch (e) { /* nicht verfügbar */ }

if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot); else boot();
