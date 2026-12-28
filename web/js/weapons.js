// Waffen: Modelle aus Einzelteilen, Ego-Ansicht mit Händen, Ballistik (Hitscan), Rückstoß, Nachladen, Wechsel.
import * as THREE from 'three';
import { G, clamp, lerp, damp, rand, smooth } from './state.js';
import { mat, sprite } from './textures.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { P as part, mergeParts } from './anatomy.js';
import { FX } from './fx.js';
import { Audio } from './audio.js';
import { I, consume, nativeMsg } from './input.js';
import { En } from './enemies.js';
import { loadGLB } from './skinned.js';
import { Grenades, GRENADE, grenadeMesh } from './grenade.js';

const DEFS = {
  knife:   { name: 'Kampfmesser', short: 'Messer', slot: 1, melee: true, dmg: 60, rate: 0.5, hip: [0.16, -0.14, -0.34], ads: [0.16, -0.14, -0.34], zoom: 1 },
  pistol:  { name: 'P9 · 9×19 mm', short: 'Pistole', slot: 2, mag: 15, dmg: 27, pellets: 1, rate: 0.13, spread: 0.011, kick: 0.02, reload: 1.5, snd: 'pistol', hip: [0.11, -0.115, -0.33], ads: [0, -0.05, -0.3], zoom: 0.82, range: 60, start: 30, flash: 1, noise: 7 },
  shotgun: { name: 'M12 Vorderschaft · Kal. 12', short: 'Schrotflinte', slot: 3, mag: 6, dmg: 15, pellets: 9, rate: 0.95, spread: 0.055, kick: 0.075, shell: 0.5, snd: 'shotgun', hip: [0.13, -0.13, -0.24], ads: [0, -0.041, -0.36], zoom: 0.85, range: 26, start: 12, flash: 1.7, noise: 10 },
  smg:     { name: 'MP-K · 9×19 mm', short: 'MP', slot: 4, mag: 30, dmg: 17, pellets: 1, rate: 0.07, auto: true, spread: 0.022, kick: 0.011, reload: 1.9, snd: 'smg', hip: [0.12, -0.13, -0.27], ads: [0, -0.065, -0.26], zoom: 0.8, range: 50, start: 60, flash: 0.9, noise: 7 },
  rifle:   { name: 'StG-5 · 5,56×45 mm', short: 'Sturmgewehr', slot: 5, mag: 30, dmg: 36, pellets: 1, rate: 0.095, auto: true, spread: 0.012, kick: 0.017, reload: 2.3, snd: 'rifle', pierce: true, hip: [0.12, -0.13, -0.22], ads: [0, -0.069, -0.27], zoom: 0.62, range: 90, start: 60, flash: 1.3, noise: 9 },
  magnum:  { name: 'Revolver · .44 Magnum', short: 'Revolver', slot: 6, mag: 6, dmg: 170, pellets: 1, rate: 0.6, spread: 0.006, kick: 0.09, reload: 2.6, snd: 'magnum', pierce: true, hip: [0.11, -0.115, -0.32], ads: [0, -0.066, -0.3], zoom: 0.78, range: 80, start: 12, flash: 1.8, noise: 10 },
};
const ORDER = ['knife', 'pistol', 'shotgun', 'smg', 'rifle', 'magnum'];

let MATS = null;
function mats() {
  const S = (o) => new THREE.MeshStandardMaterial(o);
  return MATS || (MATS = {
    steel: S({ color: 0x24262a, metalness: 0.75, roughness: 0.4 }), steel2: S({ color: 0x3c3f45, metalness: 0.8, roughness: 0.32 }), bright: S({ color: 0xa8abb2, metalness: 1, roughness: 0.2 }),
    poly: S({ color: 0x141517, metalness: 0.1, roughness: 0.62 }), wood: mat('wood', { color: 0xc09070 }), hole: new THREE.MeshBasicMaterial({ color: 0x000000 }),
    glove: S({ color: 0x1d1e21, roughness: 0.82, vertexColors: true, envMapIntensity: 0.35 }), sleeve: mat('cloth', { color: 0x4d5642, vertexColors: true }), skin: S({ color: 0x8a6a58, roughness: 0.7 }),
  });
}
// Quader mit gebrochenen Kanten: echte Waffenteile haben keine messerscharfen Ecken, und erst die Fase fängt Licht
const B = (w, h, d, m, x, y, z, p, rx = 0) => { const o = new THREE.Mesh(m.isMeshBasicMaterial ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, Math.min(Math.min(w, h, d) * 0.24, 0.0035)), m); o.position.set(x, y, z); o.rotation.x = rx; p.add(o); return o; };
const C = (rBack, rFront, len, m, x, y, z, p, seg = 12) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(rBack, rFront, len, seg), m); o.rotation.x = Math.PI / 2; o.position.set(x, y, z); p.add(o); return o; };
const guard = (M, g, y, z, len = 0.05) => { B(0.01, 0.005, len, M.poly, 0, y, z, g); B(0.01, 0.028, 0.005, M.poly, 0, y + 0.013, z - len / 2, g); B(0.005, 0.02, 0.006, M.steel2, 0, y + 0.015, z + 0.008, g, 0.3); };

// Hände des Spielers: Einsatzhandschuh mit gekrümmten Fingern, Daumen, Knöchelschutz und Stulpe, dazu der Ärmel.
let ARMG = null;
function arm(M, right) {
  if (!ARMG) ARMG = [1, -1].map((s) => {
    const sph = new THREE.SphereGeometry(1, 12, 9), cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 8), box = new THREE.BoxGeometry(1, 1, 1), I = [1, 1, 1], pad = [0.42, 0.42, 0.42], parts = [part(sph, [0.043, 0.0235, 0.058], [0, 0, -0.002])];
    // Finger aus drei Gliedern, die sich um den Griff schließen (phi: Winkel des Glieds, 0 = nach vorn, wächst nach unten und hinten)
    const fseg = (o, r, l, phi) => { const dy = -Math.sin(phi), dz = -Math.cos(phi); parts.push(part(cap(r, l), I, [o[0], o[1] + dy * l / 2, o[2] + dz * l / 2], [Math.PI / 2 - phi, 0, 0])); return [o[0], o[1] + dy * l, o[2] + dz * l]; };
    [-0.0297, -0.0099, 0.0099, 0.0297].forEach((x, i) => { const k = i === 0 || i === 3 ? 0.88 : 1; let o = [x, 0.001, -0.049]; o = fseg(o, 0.0097, 0.03 * k, 0.85); o = fseg(o, 0.0092, 0.023 * k, 2.1); fseg(o, 0.0084, 0.017 * k, 3.15); parts.push(part(box, [0.0165, 0.006, 0.019], [x, 0.0195, -0.04], [0.15, 0, 0], pad), part(box, [0.0185, 0.0012, 0.0012], [x, -0.0105, -0.0715], [0, 0, 0], pad)); });
    parts.push(part(cap(0.0112, 0.034), I, [s * 0.046, -0.002, -0.028], [Math.PI / 2 - 0.25, 0, s * 0.25]), part(cap(0.0098, 0.022), I, [s * 0.042, -0.016, -0.062], [Math.PI / 2 - 0.6, 0, 0]));
    parts.push(part(box, [0.05, 0.006, 0.034], [0, 0.024, 0.004], [0, 0, 0], pad), part(new THREE.CylinderGeometry(0.041, 0.039, 0.045, 14), [1, 1, 0.74], [0, 0, 0.07], [Math.PI / 2, 0, 0]), part(new THREE.CylinderGeometry(0.043, 0.043, 0.012, 14), [1, 1, 0.76], [0, 0, 0.088], [Math.PI / 2, 0, 0], pad));
    const sleeve = mergeParts([part(new THREE.CylinderGeometry(0.06, 0.043, 0.46, 14, 5), [1, 1, 0.88], [0, -0.004, 0.325], [Math.PI / 2, 0, 0]), part(new THREE.CylinderGeometry(0.047, 0.046, 0.03, 14), [1, 1, 0.86], [0, -0.002, 0.108], [Math.PI / 2, 0, 0], [0.7, 0.7, 0.7])]);
    return { glove: mergeParts(parts), sleeve };
  });
  const g = new THREE.Group(), a = ARMG[right ? 1 : 0]; g.add(new THREE.Mesh(a.glove, M.glove), new THREE.Mesh(a.sleeve, M.sleeve)); return g;
}

// Waffenmodelle aus Dateien (Sammlung fc-weapons, CC0 und CC BY 4.0, siehe assets/LIZENZEN.md). Sie ersetzen die berechneten Waffen;
// Hände, Visierbild und Teilebewegungen bleiben. Alle Maße im Modell (Seitenansicht: node tools/assets/side.mjs):
// grip: Mitte des Griffs [y, z], bore: Höhe der Laufachse, sight: Höhe der Visierlinie, lh: Platz der linken Hand,
// parts: bewegliche Teile nach Knotennamen. Fehlt eine Datei, bleibt die berechnete Waffe.
export const GUN = {
  pistol: { grip: [-0.008, -0.012], bore: 0.058, sight: 0.0755, parts: { slide: ['slide', 'rear_notch-1', 'rear_notch1'], mag: ['magazine'] }, tint: { service_pistol: 0.55 } },
  magnum: { grip: [-0.023, 0.016], bore: 0.031, sight: 0.048, scale: 1.12, parts: { cyl: ['cylinder', 'aw_part_r18_cylinder_part_black'] } },
  shotgun: { grip: [-0.067, 0.083], bore: 0.06, sight: 0.088, parts: { pump: ['shotgunpomp'] }, lh: [0, -0.016, -0.37], hip: [0.01, -0.035, -0.1] },
  smg: { grip: [-0.05, 0.02], bore: 0.073, sight: 0.138, parts: { mag: ['magazine'], slide: ['bolt'] }, travel: 0.03, lh: [0, 0.007, -0.245], hip: [0.01, -0.04, -0.1], tint: { Maglow: 0.5 } },
  rifle: { grip: [-0.067, 0.015], bore: 0.0505, sight: 0.1, parts: { mag: ['magazine'], slide: ['bolt'] }, travel: 0.03, lh: [0, 0.009, -0.28], hip: [0.01, -0.03, -0.1] },
  knife: { off: [0, -0.007, 0], rot: [-1.04, 0, 0], tilt: [0.5, 0.5, 0.2], hip: [-0.03, 0.03, 0.02] },
};
const BUILD = {
  knife(M) {
    const g = new THREE.Group(); const sh = new THREE.Shape(); sh.moveTo(0, -0.016); sh.lineTo(0.15, -0.016); sh.lineTo(0.2, 0.01); sh.lineTo(0.16, 0.017); sh.lineTo(0, 0.017); sh.closePath();
    const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.003, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 1 }), M.bright); blade.rotation.y = Math.PI / 2; blade.position.set(-0.0015, 0, -0.045); g.add(blade);
    B(0.014, 0.05, 0.012, M.steel, 0, 0, -0.04, g); B(0.024, 0.03, 0.11, M.poly, 0, 0, 0.02, g); for (let i = 0; i < 4; i++) B(0.026, 0.032, 0.006, M.steel, 0, 0, -0.015 + i * 0.024, g);
    g.userData = { muzzle: [0, 0, -0.2], rh: [0, -0.005, 0.02, 0.5, 0.2, -1.3] }; return g;
  },
  pistol(M) {
    const g = new THREE.Group(), slide = new THREE.Group(), mag = new THREE.Group(); g.add(slide, mag);
    B(0.03, 0.03, 0.2, M.steel, 0, 0.022, -0.085, slide); for (let i = 0; i < 5; i++) B(0.0312, 0.022, 0.004, M.steel2, 0, 0.022, 0.006 - i * 0.009, slide);
    B(0.012, 0.004, 0.045, M.steel2, 0.0092, 0.0355, -0.075, slide); B(0.004, 0.007, 0.008, M.steel2, 0, 0.0405, -0.178, slide);
    B(0.006, 0.007, 0.008, M.steel2, -0.009, 0.0405, 0.008, slide); B(0.006, 0.007, 0.008, M.steel2, 0.009, 0.0405, 0.008, slide);
    C(0.0078, 0.0078, 0.014, M.steel2, 0, 0.022, -0.188, g); C(0.0048, 0.0048, 0.0145, M.hole, 0, 0.022, -0.1885, g);
    B(0.028, 0.022, 0.165, M.poly, 0, -0.003, -0.075, g); B(0.024, 0.012, 0.055, M.poly, 0, -0.018, -0.135, g);
    B(0.03, 0.105, 0.048, M.poly, 0, -0.062, 0.014, g, -0.2); B(0.008, 0.012, 0.008, M.steel2, 0, 0.02, 0.02, g);
    B(0.022, 0.11, 0.034, M.steel2, 0, -0.068, 0.015, mag, -0.2); B(0.031, 0.012, 0.052, M.poly, 0, -0.121, 0.027, mag, -0.2); guard(M, g, -0.043, -0.05);
    g.userData = { muzzle: [0, 0.022, -0.2], eject: [0.03, 0.04, -0.07], slide, mag, travel: 0.042, rh: [0.004, -0.068, 0.02, 0.32, 0.22, -1.35], lh: [-0.03, -0.09, 0.0, 0.85, -0.6, 1.0] }; return g;
  },
  magnum(M) {
    const g = new THREE.Group(), cyl = new THREE.Group(); cyl.position.set(0, 0.02, -0.035); g.add(cyl);
    C(0.0245, 0.0245, 0.048, M.steel2, 0, 0, 0, cyl, 12); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; C(0.006, 0.006, 0.049, M.steel, Math.cos(a) * 0.0235, Math.sin(a) * 0.0235, 0, cyl, 6); }
    B(0.026, 0.014, 0.075, M.steel, 0, 0.05, -0.03, g); B(0.024, 0.05, 0.02, M.steel, 0, 0.015, 0.008, g); B(0.024, 0.02, 0.07, M.steel, 0, -0.012, -0.03, g); B(0.026, 0.055, 0.016, M.steel, 0, 0.022, -0.068, g);
    C(0.0115, 0.0115, 0.165, M.steel, 0, 0.03, -0.158, g); B(0.014, 0.018, 0.14, M.steel, 0, 0.012, -0.145, g); B(0.007, 0.006, 0.16, M.steel2, 0, 0.044, -0.155, g); C(0.0065, 0.0065, 0.01, M.hole, 0, 0.03, -0.2365, g);
    B(0.004, 0.012, 0.016, M.steel2, 0, 0.053, -0.228, g); B(0.008, 0.02, 0.012, M.steel2, 0, 0.055, 0.022, g, -0.5);
    B(0.03, 0.1, 0.044, M.wood, 0, -0.058, 0.032, g, -0.32); B(0.032, 0.03, 0.05, M.wood, 0, -0.1, 0.048, g, -0.32); guard(M, g, -0.04, -0.03, 0.045);
    g.userData = { muzzle: [0, 0.03, -0.25], cyl, rh: [0.004, -0.066, 0.036, 0.32, 0.22, -1.35], lh: [-0.03, -0.09, 0.015, 0.85, -0.6, 1.0] }; return g;
  },
  shotgun(M) {
    const g = new THREE.Group(), pump = new THREE.Group(), rear = new THREE.Group(); g.add(pump, rear);
    B(0.044, 0.06, 0.24, M.steel, 0, 0, -0.05, g); B(0.004, 0.022, 0.07, M.steel2, 0.0215, 0.008, -0.06, g);
    C(0.0125, 0.0125, 0.54, M.steel, 0, 0.016, -0.44, g); C(0.0095, 0.0095, 0.01, M.hole, 0, 0.016, -0.706, g); C(0.013, 0.013, 0.44, M.steel2, 0, -0.013, -0.39, g); C(0.015, 0.015, 0.02, M.steel, 0, -0.013, -0.61, g);
    B(0.006, 0.016, 0.02, M.steel, 0, 0.001, -0.6, g); C(0.004, 0.004, 0.006, M.bright, 0, 0.032, -0.7, g, 6);
    C(0.026, 0.026, 0.17, M.poly, 0, -0.014, -0.33, pump, 10); for (let i = 0; i < 6; i++) C(0.0275, 0.0275, 0.008, M.steel, 0, -0.014, -0.265 - i * 0.026, pump, 10);
    B(0.036, 0.085, 0.05, M.wood, 0, -0.055, 0.075, rear, -0.45); B(0.04, 0.055, 0.1, M.wood, 0, -0.028, 0.11, rear, 0.2); B(0.04, 0.105, 0.22, M.wood, 0, -0.072, 0.26, rear, 0.16); B(0.042, 0.11, 0.015, M.poly, 0, -0.09, 0.375, rear, 0.16); guard(M, g, -0.035, -0.0, 0.06);
    g.userData = { muzzle: [0, 0.016, -0.72], eject: [0.035, 0.01, -0.06], pump, rear, rh: [0.004, -0.06, 0.08, 0.3, 0.2, -1.35], lh: [0, -0.05, -0.33, 0.45, -0.95, 0.25], lhOn: pump }; return g;
  },
  smg(M) {
    const g = new THREE.Group(), mag = new THREE.Group(); g.add(mag);
    B(0.044, 0.064, 0.27, M.steel, 0, 0, -0.1, g); C(0.017, 0.017, 0.09, M.steel2, 0, 0.004, -0.275, g, 10); C(0.0085, 0.0085, 0.05, M.steel, 0, 0.004, -0.34, g); C(0.0052, 0.0052, 0.01, M.hole, 0, 0.004, -0.361, g);
    B(0.02, 0.008, 0.24, M.steel2, 0, 0.036, -0.1, g); B(0.016, 0.02, 0.012, M.steel2, 0, 0.05, 0.005, g); B(0.005, 0.022, 0.008, M.steel2, 0, 0.051, -0.21, g);
    B(0.004, 0.02, 0.055, M.steel2, 0.0215, 0.012, -0.09, g); C(0.006, 0.006, 0.03, M.steel2, -0.03, 0.02, -0.15, g, 6).rotation.set(0, 0, Math.PI / 2);
    B(0.027, 0.18, 0.036, M.steel2, 0, -0.118, -0.13, mag, 0.06); B(0.03, 0.012, 0.04, M.poly, 0, -0.208, -0.124, mag, 0.06);
    B(0.034, 0.095, 0.046, M.poly, 0, -0.072, 0.018, g, -0.25); B(0.03, 0.055, 0.03, M.poly, 0, -0.056, -0.215, g); guard(M, g, -0.045, -0.045);
    B(0.008, 0.012, 0.2, M.steel, 0.02, 0.012, 0.135, g); B(0.008, 0.012, 0.2, M.steel, -0.02, 0.012, 0.135, g); B(0.05, 0.075, 0.012, M.poly, 0, 0.002, 0.238, g);
    g.userData = { muzzle: [0, 0.004, -0.37], eject: [0.035, 0.015, -0.09], mag, rh: [0.004, -0.078, 0.022, 0.3, 0.2, -1.35], lh: [0, -0.07, -0.215, 0.5, -0.9, 0.9] }; return g;
  },
  rifle(M) {
    const g = new THREE.Group(), mag = new THREE.Group(), rear = new THREE.Group(); g.add(mag, rear);
    B(0.044, 0.05, 0.22, M.steel, 0, 0.012, -0.06, g); B(0.04, 0.04, 0.17, M.steel, 0, -0.028, -0.035, g); B(0.003, 0.02, 0.06, M.steel2, 0.0225, 0.014, -0.05, g);
    C(0.029, 0.029, 0.27, M.poly, 0, 0.012, -0.305, g, 8); for (let i = 0; i < 5; i++) B(0.06, 0.006, 0.02, M.steel, 0, 0.012, -0.21 - i * 0.045, g);
    C(0.0092, 0.0092, 0.22, M.steel, 0, 0.012, -0.53, g); C(0.0125, 0.0125, 0.055, M.steel, 0, 0.012, -0.645, g, 8); C(0.0055, 0.0055, 0.01, M.hole, 0, 0.012, -0.669, g);
    B(0.014, 0.05, 0.014, M.steel, 0, 0.04, -0.45, g); B(0.004, 0.018, 0.004, M.steel2, 0, 0.072, -0.45, g);
    B(0.022, 0.008, 0.2, M.steel2, 0, 0.041, -0.06, g); B(0.022, 0.03, 0.014, M.steel2, 0, 0.058, 0.03, g); B(0.004, 0.006, 0.016, M.hole, 0, 0.066, 0.03, g);
    B(0.026, 0.16, 0.056, M.steel2, 0, -0.12, -0.078, mag, 0.2); B(0.028, 0.012, 0.06, M.poly, 0, -0.2, -0.094, mag, 0.2);
    B(0.032, 0.09, 0.042, M.poly, 0, -0.088, 0.048, g, -0.35); guard(M, g, -0.052, -0.005);
    C(0.014, 0.014, 0.2, M.steel, 0, 0.012, 0.145, rear); B(0.04, 0.1, 0.13, M.poly, 0, -0.012, 0.21, rear); B(0.042, 0.11, 0.012, M.poly, 0, -0.016, 0.28, rear); B(0.02, 0.012, 0.03, M.steel2, 0, 0.034, 0.062, g);
    g.userData = { muzzle: [0, 0.012, -0.68], eject: [0.035, 0.02, -0.05], mag, rear, rh: [0.004, -0.092, 0.054, 0.3, 0.2, -1.35], lh: [0, -0.025, -0.3, 0.45, -0.95, 0.25] }; return g;
  },
};

const F = new THREE.Vector3(), R = new THREE.Vector3(), U = new THREE.Vector3(), D = new THREE.Vector3(), O = new THREE.Vector3(), P = new THREE.Vector3(), MZ = new THREE.Vector3(), Nn = new THREE.Vector3();
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

export const Weapons = {
  defs: DEFS, order: ORDER, state: {}, cur: 'pistol', models: {}, next_: null,
  cool: 0, sw: 0, swPhase: 0, rel: 0, relDur: 0, relMarks: null, shellT: 0, pumpT: 0, swing: 0, swingHit: false, slideT: 0, flashT: 0, kickV: 0, kickR: 0, bloom: 0, aimT: 0, swayX: 0, swayY: 0, cylRot: 0, auto: 0, semi: false,

  buildModel(id) { const s = this.glb[id]; if (!s) return BUILD[id](mats()); const g = new THREE.Group(), o = s.clone(), c = GUN[id]; if (c.rot) o.rotation.set(c.rot[0], c.rot[1], c.rot[2]); o.scale.setScalar(c.scale || 1); g.add(o); return g; },
  glb: {},
  // Lädt die Waffenmodelle und setzt sie an die Stelle der berechneten
  loadModels() {
    if (this.loading) return this.loading;
    this.loading = Promise.all(Object.keys(GUN).map(async (id) => { try { this.glb[id] = (await loadGLB('w_' + id)).scene; if (this.models[id]) this.useModel(id); } catch (err) { console.warn('Waffenmodell nicht geladen:', id, err && err.message); } }));
    return this.loading;
  },
  useModel(id) {
    const m = this.models[id], u = m.userData, c = GUN[id], gun = this.glb[id].clone(), box = new THREE.Box3(), ctr = new THREE.Vector3(), k = c.scale || 1;
    const off = c.off || [0, u.rh[1] + 0.006 - c.grip[0] * k, u.rh[2] - 0.006 - c.grip[1] * k]; // Griff des Modells in die rechte Hand legen
    m.traverse(o => { if (o.isMesh) o.visible = false; }); for (const a of u.arms) a.traverse(o => { o.visible = true; });
    const base = new THREE.Group(); base.position.set(off[0], off[1], off[2]); base.scale.setScalar(k); if (c.rot) base.rotation.set(c.rot[0], c.rot[1], c.rot[2]);
    gun.traverse(o => { if (!o.isMesh) return; o.frustumCulled = false; const t = c.tint && c.tint[o.material.name]; if (t) { o.material = o.material.clone(); o.material.color.multiplyScalar(t); } }); gun.updateMatrixWorld(true); // noch nicht eingehängt: Welt- und Modellraum sind gleich
    const zMin = box.setFromObject(gun).min.z;
    for (const key in (c.parts || {})) { // bewegliche Teile hängen an einem Träger, den die Animation verschiebt oder dreht
      const nodes = c.parts[key].map(n => gun.getObjectByName(n)).filter(Boolean); if (!nodes.length) continue;
      const piv = new THREE.Group(), car = new THREE.Group(); box.makeEmpty(); for (const n of nodes) box.expandByObject(n);
      if (key === 'cyl') { box.getCenter(ctr); piv.position.set(ctr.x, ctr.y, 0); }
      gun.add(piv); piv.add(car); piv.updateMatrixWorld(true); for (const n of nodes) car.attach(n);
      if (u.lhOn && u.lhOn === u[key] && c.lh) { const lh = u.arms[1]; car.add(lh); lh.position.set(c.lh[0], c.lh[1], c.lh[2]); u.lhOn = car; } // die linke Hand fährt mit dem Vorderschaft
      u[key] = car;
    }
    base.add(gun); m.add(base); if (c.tilt) m.rotation.set(c.tilt[0], c.tilt[1], c.tilt[2]);
    if (c.lh && u.arms[1] && u.arms[1].parent === m) u.arms[1].position.set(c.lh[0] * k + off[0], c.lh[1] * k + off[1], c.lh[2] * k + off[2]);
    if (c.travel) u.travel = c.travel; u.rear = null;
    if (c.bore !== undefined) { u.muzzle = [off[0], c.bore * k + off[1], zMin * k + off[2]]; DEFS[id].ads = [0, -(c.sight * k + off[1]), c.adsZ || DEFS[id].ads[2]]; }
    if (!u.hip0) { u.hip0 = DEFS[id].hip; const h = c.hip || [-0.01, 0.04, 0.03]; DEFS[id].hip = [u.hip0[0] + h[0], u.hip0[1] + h[1], u.hip0[2] + h[2]]; } // etwas höher und näher halten, damit man die Waffe sieht
  },
  init() {
    const ws = G.wScene = new THREE.Scene(), cam = G.wCamera = new THREE.PerspectiveCamera(50, 1, 0.09, 10); ws.add(cam);
    this.hemi = new THREE.HemisphereLight(0x9fb0c4, 0x241c14, 0.3); this.key = new THREE.DirectionalLight(0xfff0dc, 1); this.key.position.set(-0.6, 1.2, 0.8); this.rim = new THREE.DirectionalLight(0x8fb0e0, 0.4); this.rim.position.set(0.9, 0.3, -1); ws.add(this.hemi, this.key, this.rim);
    this.flashL = new THREE.PointLight(0xffb45a, 0, 3, 2); ws.add(this.flashL);
    this.holder = new THREE.Group(); ws.add(this.holder);
    const M = mats();
    for (const id of ORDER) {
      const m = BUILD[id](M), u = m.userData; m.visible = false; this.holder.add(m); this.models[id] = m;
      const rh = arm(M, true); rh.position.set(u.rh[0], u.rh[1], u.rh[2]); rh.rotation.set(u.rh[3], u.rh[4], u.rh[5]); m.add(rh); u.arms = [rh];
      if (u.lh) { const lh = arm(M, false); lh.position.set(u.lh[0], u.lh[1], u.lh[2]); lh.rotation.set(u.lh[3], u.lh[4], u.lh[5]); (u.lhOn || m).add(lh); u.arms.push(lh); }
      if (this.glb[id]) this.useModel(id);
    }
    const fm = new THREE.MeshBasicMaterial({ map: sprite('flash'), color: new THREE.Color(5, 4, 2.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
    this.flash = new THREE.Group(); const pg = new THREE.PlaneGeometry(1, 1); this.f1 = new THREE.Mesh(pg, fm); this.f2 = new THREE.Mesh(pg, fm); this.f2.rotation.y = Math.PI / 2; this.f3 = new THREE.Mesh(pg, fm); this.f3.rotation.x = Math.PI / 2; this.flash.add(this.f1, this.f2, this.f3); this.flash.visible = false; this.holder.add(this.flash);
    // Wurfhand für die Handgranate: linker Arm, der von unten ausholt und nach vorn schwingt
    this.gHand = new THREE.Group(); const ga = arm(M, false); this.gMesh = grenadeMesh(true); this.gMesh.position.set(0, -0.036, -0.03); this.gMesh.rotation.set(0.2, 0, Math.PI / 2); this.gHand.add(ga, this.gMesh); this.gHand.visible = false; ws.add(this.gHand); this.gT = 0;
    this.reset();
  },
  // Handgranate: Splint ziehen und ausholen; losgelassen wird in der Mitte der Bewegung
  throwGrenade() {
    const pl = G.player; if (this.gT > 0 || pl.dead) return;
    if (Grenades.n <= 0) { Audio.dry_(); G.ui.toast('Keine Handgranaten', 'warn'); return; }
    this.gT = 0.0001; this.gMesh.visible = true; Audio.pin();
  },
  releaseGrenade() {
    const pl = G.player, cam = G.camera; cam.getWorldDirection(F); R.crossVectors(F, U.set(0, 1, 0)).normalize(); pl.eye(O);
    if (G.tp) { O.set(pl.pos.x, 1.5 + pl.y, pl.pos.z).addScaledVector(F, 0.45).addScaledVector(R, -0.2); }
    else { P.copy(O); O.addScaledVector(F, 0.42).addScaledVector(R, -0.2); O.y -= 0.05; D.subVectors(O, P); const len = D.length(); D.normalize(); const w = G.level.raycast(P, D, len + 0.1, true); if (w) O.copy(P).addScaledVector(D, Math.max(0, w.t - 0.12)); } // nicht durch eine Wand hindurch loslassen
    Grenades.throwFrom(O, F, pl.vel); this.gMesh.visible = false; G.en.noise(pl.pos.x, pl.pos.z, 3);
  },
  reset() {
    Grenades.n = Math.max(1, Math.round(GRENADE.start * (G.diff ? Math.min(1.5, G.diff.ammo) : 1))); Grenades.reset(); this.gT = 0; G.ui && G.ui.grenades && G.ui.grenades(Grenades.n);
    for (const id of ORDER) this.state[id] = { owned: id === 'knife' || id === 'pistol', mag: DEFS[id].mag || 0, reserve: id === 'pistol' ? 30 : 0 };
    this.cur = 'pistol'; this.show(); this.cool = this.sw = this.rel = this.swing = 0; this.next_ = null;
  },
  snapshot() { return JSON.stringify({ s: this.state, c: this.cur, g: Grenades.n }); },
  restore(j) { const o = JSON.parse(j); this.state = o.s; this.cur = o.c; if (o.g !== undefined) Grenades.n = o.g; Grenades.reset(); this.gT = 0; G.ui.grenades(Grenades.n); this.show(); this.cool = this.sw = this.rel = this.swing = 0; this.next_ = null; },
  owned() { return ORDER.filter(id => this.state[id].owned); },
  show() { for (const id of ORDER) this.models[id].visible = id === this.cur; G.ui && G.ui.weapon(this); },
  give(id, select) { const s = this.state[id]; if (!s.owned) { s.owned = true; s.mag = DEFS[id].mag; s.reserve += Math.round(DEFS[id].start * G.diff.ammo); if (select) this.switchTo(id); } else s.reserve += DEFS[id].mag; G.ui.weapon(this); },
  addAmmo(id, n) { this.state[id].reserve += n; G.ui.weapon(this); },
  switchTo(id) { if (!this.state[id] || !this.state[id].owned || id === this.cur || this.next_ === id) return; this.next_ = id; this.sw = 0.0001; this.swPhase = 0; this.rel = 0; Audio.click('cloth'); },
  cycle(dir) { const o = this.owned(), i = o.indexOf(this.next_ || this.cur); this.switchTo(o[(i + dir + o.length) % o.length]); },

  startReload() {
    const d = DEFS[this.cur], s = this.state[this.cur]; if (d.melee || this.rel > 0 || this.sw > 0 || s.mag >= d.mag || s.reserve <= 0) return;
    if (d.shell) { this.rel = 0.0001; this.relDur = 1e9; this.shellT = 0.45; this.stopShell = false; }
    else { this.rel = 0.0001; this.relDur = d.reload; this.relMarks = { out: false, inn: false, rack: false }; }
    Audio.click('cloth');
  },

  fire() {
    const id = this.cur, d = DEFS[id], s = this.state[id], pl = G.player, L = G.level, S = G.stats;
    s.mag--; this.cool = d.rate; S.shots++;
    Audio.shot(d.snd); if (d.snd === 'pistol' || d.snd === 'smg' || d.snd === 'rifle') Audio.shell(d.snd); // der Knall zuerst: nichts, was danach bei der Trefferberechnung geschieht, darf ihn verhindern
    pl.aimBasis(F, R, U); pl.shotOrigin(O, F);
    const spread = d.spread * (1 + pl.moveAmt * 1.3 + this.bloom) * lerp(1, d.pellets > 1 ? 0.75 : 0.3, this.aimT);
    // Zielhilfe für Touch und Gamepad: Schuss leicht zum nächsten Gegner im Fadenkreuz ziehen
    if (G.touch || I.pad) {
      let best = 0.07, bd = null; for (const e of G.enemies) { if (e.dead) continue; P.set(e.pos.x, e.headY * 0.82, e.pos.z).sub(O); const dist = P.length(); if (dist > 30) continue; P.multiplyScalar(1 / dist); const a = Math.acos(clamp(P.dot(F), -1, 1)); if (a < best && L.los(O.x, O.z, e.pos.x, e.pos.z)) { best = a; bd = P.clone(); } }
      if (bd) F.lerp(bd, 0.7).normalize();
    }
    if (G.tp && G.avatar.ready) G.avatar.muzzle(MZ); else MZ.copy(O).addScaledVector(F, 0.75).addScaledVector(R, 0.13 * (1 - this.aimT)).addScaledVector(U, -0.1 * (1 - this.aimT * 0.6));
    let any = false, head = false, killed = false, sndDone = false;
    for (let i = 0; i < d.pellets; i++) {
      D.copy(F).addScaledVector(R, gauss() * spread).addScaledVector(U, gauss() * spread).normalize();
      const wall = L.raycast(O, D, d.range, true), maxT = wall ? wall.t : d.range, hits = En.ray(O, D, maxT); let stopped = false, pierced = 0, endT = maxT;
      for (let h = 0; h < hits.length; h++) {
        const hit = hits[h], e = hit.e, zone = hit.zone, t = hit.t; P.copy(O).addScaledVector(D, t);
        const fall = d.pellets > 1 ? clamp(1 - (t - 5) / 18, 0.3, 1) : 1;
        let dead = false; try { dead = En.damage(e, d.dmg * fall, zone, D, P, id); } catch (err) { console.error(err); } // ein Fehler in der Wunddarstellung darf den Schuss nicht abbrechen
        if (dead) killed = true; any = true; if (zone === 'head') head = true;
        if (!d.pierce || ++pierced >= 2) { stopped = true; endT = t; break; }
      }
      if (!stopped && wall) {
        P.set(wall.x, wall.y, wall.z); Nn.set(wall.nx, wall.ny, wall.nz);
        const kind = wall.surf ? wall.surf : wall.prop ? ({ barrel: 'metal', crate: 'wood', tree: 'wood', table: 'metal', post: 'metal', nest: 'dirt' }[wall.prop.kind] || 'stone') : wall.kind === 'door' ? (L.theme.door === 'wood' ? 'wood' : 'metal') : (wall.kind === 'floor' && L.theme.step === 'dirt') ? 'dirt' : L.theme.metal ? 'metal' : 'stone';
        const hole = FX.impact(P, Nn, kind), pr = wall.prop; if (!sndDone) { sndDone = true; Audio.impact(P, kind === 'glass' ? 'glass' : kind === 'car' ? 'car' : kind === 'metal' ? 'metal' : kind === 'wood' ? 'wood' : 'stone'); }
        // Das Loch gehört zum Gegenstand: an der Tür fährt es mit, an Kiste und Tonne verschwindet es mit ihnen
        if (hole) { if (wall.door) wall.door.slab.attach(hole); else if (pr && pr.meshes && pr.hp > 0) { hole.userData.owner = pr; (pr.decals || (pr.decals = [])).push(hole); if (pr.decals.length > 40) pr.decals.shift(); } }
        if (pr) L.damageProp(pr, d.dmg * 1.2);
      }
      En.corpses(O, D, endT, d.dmg, id); L.dress.shoot(O, D, endT);
      if (i < 3 && (d.auto || d.pellets > 1 || Math.random() < 0.6)) { P.copy(O).addScaledVector(D, endT); FX.tracer(MZ, P); }
    }
    if (any) { S.hits++; G.ui.hit(head, killed); }
    pl.kick(d.kick * (1 - this.aimT * 0.25)); this.kickV = 1; this.bloom = Math.min(2.5, this.bloom + (d.auto ? 0.28 : 0.6));
    this.flashT = 0.045; const fs = 0.16 * d.flash; this.f1.scale.set(fs, fs, 1); this.f2.scale.set(fs * 1.7, fs * 0.6, 1); this.f3.scale.set(fs * 0.6, fs * 1.7, 1); this.f1.rotation.z = rand(6.28); this.flash.rotation.z = rand(6.28);
    FX.muzzle(MZ, F, d.flash); { const rr = 1.1 * d.flash, hh = MZ.y; if (hh < rr && hh > -0.5) FX.dustRing(MZ.x + F.x * 0.5, MZ.z + F.z * 0.5, (1 - hh / rr) * d.flash * 0.9); } // der Mündungsknall fegt Staub vom Boden, wenn die Mündung tief genug ist
    En.noise(pl.pos.x, pl.pos.z, d.noise); L.dress.noise(pl.pos.x, pl.pos.z, d.noise); G.shake = Math.max(G.shake, d.kick * 2.2); nativeMsg({ type: 'haptic', style: d.kick > 0.05 ? 'heavy' : 'light' });
    if (id === 'shotgun') { this.pumpT = 0.0001; this.pumpEject = true; } else if (id === 'magnum') { this.cylRot += Math.PI / 3; } else { this.slideT = 1; this.eject(id); }
    if (s.mag === 0 && s.reserve > 0) this.auto = d.rate + 0.25;
    G.ui.weapon(this);
  },
  eject(id) {
    const pl = G.player; pl.aimBasis(F, R, U); if (G.tp && G.avatar.ready) G.avatar.port(P); else P.copy(G.camera.position).addScaledVector(F, 0.45).addScaledVector(R, 0.16 * (1 - this.aimT * 0.7)).addScaledVector(U, -0.1);
    D.copy(R).multiplyScalar(rand(1.8, 2.8)).addScaledVector(U, rand(1.5, 2.6)).addScaledVector(F, rand(-0.5, 0.5)); D.x += pl.vel.x; D.z += pl.vel.z; FX.shell(P, D, id);
  },
  melee() {
    const d = DEFS.knife; this.cool = d.rate; this.swing = 0.0001; this.swingHit = false; Audio.swing();
  },
  meleeHit() {
    const pl = G.player, L = G.level; pl.aimBasis(F, R, U); pl.eye(O); let best = null, bd = 2.3;
    for (const e of G.enemies) { if (e.dead) continue; P.set(e.pos.x - O.x, 0, e.pos.z - O.z); const dist = P.length() - e.r; if (dist > bd) continue; P.normalize(); if (P.x * F.x + P.z * F.z < 0.55) continue; best = e; bd = dist; }
    if (best) { P.set(best.pos.x, Math.min(best.headY, O.y), best.pos.z); const stealth = !best.active; En.damage(best, DEFS.knife.dmg * (stealth ? 4 : 1), F.y > -0.1 && Math.random() < 0.35 ? 'head' : 'body', F, P, 'knife'); G.stats.hits++; G.ui.hit(false, best.dead); G.shake = Math.max(G.shake, 0.15); nativeMsg({ type: 'haptic', style: 'medium' }); return; }
    const w = L.raycast(O, F, 2.1); if (w) { P.set(w.x, w.y, w.z); Nn.set(w.nx, w.ny, w.nz); FX.impact(P, Nn, w.prop && w.prop.kind === 'crate' ? 'wood' : 'stone'); Audio.impact(P, 'stone'); if (w.prop) L.damageProp(w.prop, 40); }
  },

  update(dt) {
    const d = DEFS[this.cur], s = this.state[this.cur], pl = G.player, u = this.models[this.cur].userData;
    this.cool -= dt; this.bloom = Math.max(0, this.bloom - dt * 4.5);
    // ---------- Eingaben ----------
    const slot = I.pressed.slot; if (slot) { I.pressed.slot = 0; this.switchTo(ORDER[slot - 1]); }
    if (consume('next')) this.cycle(1); if (consume('prev')) this.cycle(-1);
    if (consume('melee')) { if (this.cur !== 'knife') this.switchTo('knife'); }
    if (consume('reload')) this.startReload();
    if (consume('grenade')) this.throwGrenade();
    if (this.gT > 0) { const was = this.gT; this.gT += dt / 0.56; if (was < 0.48 && this.gT >= 0.48) this.releaseGrenade(); if (this.gT >= 1) this.gT = 0; }
    { const gh = this.gHand, p = this.gT; gh.visible = p > 0 && !G.tp;
      if (gh.visible) { const a = smooth(0, 0.34, p), b = smooth(0.34, 0.6, p), c = smooth(0.62, 1, p); // ausholen, werfen, absinken
        gh.position.set(lerp(-0.24, -0.26, a) + 0.17 * b, lerp(-0.34, -0.04, a) - 0.03 * b - 0.4 * c, lerp(-0.36, -0.42, a) - 0.2 * b); gh.rotation.set(lerp(0.6, 1.2, a) - 1.1 * b, 0.1 - 0.45 * b, lerp(0, -0.3, a) + 0.3 * b); } }
    const pressed = consume('fire'); if (pressed) this.semi = true; else if (!I.fire) this.semi = false;
    const busy = this.sw > 0 || this.swing > 0 || pl.dead || this.gT > 0;
    if (!busy && (I.fire || pressed) && this.cool <= 0) {
      if (d.melee) this.melee();
      else if (this.rel > 0 && !d.shell) { /* Nachladen läuft */ }
      else if (s.mag > 0 && this.pumpT === 0) { if (d.auto || this.semi) { this.rel = 0; this.semi = false; this.fire(); } }
      else if (s.mag === 0 && this.semi) { this.semi = false; if (s.reserve > 0) this.startReload(); else { Audio.dry_(); this.cool = 0.25; G.ui.toast('Keine Munition', 'warn'); } }
    }
    if (this.auto > 0) { this.auto -= dt; if (this.auto <= 0 && s.mag === 0) this.startReload(); }
    // ---------- Wechsel ----------
    let lower = 0;
    if (this.sw > 0) {
      this.sw += dt / 0.2;
      if (this.swPhase === 0) { lower = Math.min(1, this.sw); if (this.sw >= 1) { this.cur = this.next_; this.next_ = null; this.show(); this.swPhase = 1; this.sw = 0.0001; this.pumpT = 0; this.auto = 0; Audio.click('rack'); } }
      else { lower = 1 - Math.min(1, this.sw); if (this.sw >= 1) { this.sw = 0; if (this.state[this.cur].mag === 0 && this.state[this.cur].reserve > 0) this.startReload(); } }
    }
    // ---------- Nachladen ----------
    let rt = 0, magOff = 0;
    if (this.rel > 0) {
      if (d.shell) {
        rt = Math.min(1, this.rel * 4); this.rel += dt; this.shellT -= dt;
        if (I.fire && s.mag > 0) this.stopShell = true;
        if (this.shellT <= 0) { if (s.mag < d.mag && s.reserve > 0 && !this.stopShell) { s.mag++; s.reserve--; Audio.click('shell'); this.shellT = d.shell; G.ui.weapon(this); } else { this.rel = 0; this.pumpT = 0.0001; this.cool = 0.5; } }
        magOff = Math.sin(clamp(this.shellT / d.shell, 0, 1) * Math.PI) * 0.02;
      } else {
        this.rel += dt / this.relDur; const p = this.rel, m = this.relMarks; rt = Math.sin(clamp(p, 0, 1) * Math.PI);
        if (p > 0.18 && !m.out) { m.out = true; Audio.click(this.cur === 'magnum' ? 'cyl' : 'magout'); }
        if (p > 0.6 && !m.inn) { m.inn = true; Audio.click('magin'); const need = d.mag - s.mag, take = Math.min(need, s.reserve); s.mag += take; s.reserve -= take; G.ui.weapon(this); }
        if (p > 0.84 && !m.rack) { m.rack = true; Audio.click(this.cur === 'magnum' ? 'cyl' : 'rack'); this.slideT = 1; }
        magOff = smooth(0.15, 0.3, p) * (1 - smooth(0.45, 0.62, p));
        if (p >= 1) this.rel = 0;
      }
    }
    // ---------- Teileanimation ----------
    this.slideT = Math.max(0, this.slideT - dt * 14);
    if (u.slide) u.slide.position.z = Math.sin(this.slideT * Math.PI) * (u.travel || 0.03) + (s.mag === 0 && !d.melee && this.rel === 0 ? 0.03 : 0);
    if (u.mag) { u.mag.position.y = -magOff * 0.3; u.mag.visible = !(this.rel > 0 && this.rel > 0.3 && this.rel < 0.46); }
    if (u.cyl) { u.cyl.rotation.z = damp(u.cyl.rotation.z, this.cylRot, 25, dt); u.cyl.position.x = -magOff * 0.035; }
    if (this.pumpT > 0 && !u.pump) this.pumpT = 0;
    if (this.pumpT > 0) { const was = this.pumpT; this.pumpT += dt / 0.55; const p = this.pumpT; if (was < 0.3 && p >= 0.3) { Audio.click('pump1'); if (this.pumpEject) { this.pumpEject = false; this.eject('shotgun'); } } if (was < 0.62 && p >= 0.62) Audio.click('pump2'); u.pump.position.z = smooth(0.2, 0.42, p) * (1 - smooth(0.55, 0.8, p)) * 0.1; if (p >= 1) { this.pumpT = 0; u.pump.position.z = 0; } }
    // ---------- Position der Waffe ----------
    const wantAim = (I.aim || this.forceAim) && !d.melee && this.rel === 0 && this.sw === 0 && !I.sprint ? 1 : 0; this.aimT = damp(this.aimT, wantAim, 14, dt);
    this.kickV = damp(this.kickV, 0, 16, dt); this.kickR = damp(this.kickR, this.kickV, 30, dt);
    this.swayX = damp(this.swayX, clamp(-pl.lookVX * 0.012, -0.03, 0.03), 8, dt); this.swayY = damp(this.swayY, clamp(pl.lookVY * 0.012, -0.03, 0.03), 8, dt);
    const h = this.holder, a = this.aimT, bob = pl.moveAmt * (1 - a * 0.8), kick = this.kickR * (d.kick || 0.02) * (1 - a * 0.4), sprint = pl.sprinting ? 1 : 0;
    this.sprintT = damp(this.sprintT || 0, sprint, 9, dt);
    h.position.set(lerp(d.hip[0], d.ads[0], a) + this.swayX + Math.cos(pl.bob) * 0.007 * bob - this.sprintT * 0.05, lerp(d.hip[1], d.ads[1], a) + this.swayY - Math.abs(Math.sin(pl.bob)) * 0.009 * bob - lower * 0.3 - rt * 0.06 - this.sprintT * 0.04 + Math.sin(G.time * 1.6) * 0.0016, lerp(d.hip[2], d.ads[2], a) + kick * 1.6);
    h.rotation.set(kick * 5 - lower * 0.9 + rt * 0.3 + this.swayY * 2 - this.sprintT * 0.25, this.swayX * 2.5 + this.sprintT * 0.6 + (1 - a) * 0.03, rt * (d.shell ? 0.7 : 0.45) + this.swayX * 1.5);
    if (this.swing > 0) { this.swing += dt / 0.38; const p = this.swing, k = Math.sin(Math.min(p, 1) * Math.PI); h.position.x -= k * 0.26; h.position.y += k * 0.05; h.position.z -= k * 0.16; h.rotation.y += k * 1.1; h.rotation.z += k * 0.9; if (!this.swingHit && p > 0.35) { this.swingHit = true; this.meleeHit(); } if (p >= 1) this.swing = 0; }
    if (u.rear) u.rear.visible = this.aimT < 0.5;
    // Mündungsfeuer
    this.flashT -= dt; const on = this.flashT > 0; this.flash.visible = on; this.flashL.intensity = on ? 6 : 0;
    if (on) { this.flash.position.set(u.muzzle[0], u.muzzle[1], u.muzzle[2] - 0.03); this.flashL.position.copy(h.position).add(this.flash.position); }
    // Licht der Ego-Waffe an die Umgebung anpassen
    const T = G.level ? G.level.theme : null; if (T) { this.hemi.intensity = T.hemi[2] * 0.3 + (pl.flashOn ? 0.5 : 0.08); this.key.intensity = pl.flashOn ? 2.6 : 0.6; this.rim.intensity = pl.flashOn ? 1.2 : 0.4; G.wScene.environmentIntensity = pl.flashOn ? 0.45 : 0.18; if (T.day) { this.hemi.intensity = 1.5; this.key.intensity = 2.4; this.rim.intensity = 0.8; G.wScene.environmentIntensity = 0.75; } else if (T.dusk) { this.hemi.intensity += 0.35; G.wScene.environmentIntensity += 0.15; } } // Metall lebt von Spiegelungen
    const sp = d.melee ? 0 : (d.spread * (1 + pl.moveAmt * 1.3 + this.bloom) * lerp(1, 0.3, a)); G.ui.cross(sp, (a > 0.6 && !G.tp) || this.sw > 0 || d.melee);
  },
};
