// Gescannte Gegenstände und Pflanzen (Poly Haven, CC0): einmal laden, dann beliebig oft als Kopie aufstellen.
// Fehlt eine Datei, liefert prop() nichts und das Spiel baut den Gegenstand wie bisher aus einfachen Körpern.
import * as THREE from 'three';
import { G } from './state.js';
import { loadGLB } from './skinned.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const NAMES = ['p_crate1', 'p_crate2', 'p_barrel', 'p_bin', 'p_barrier', 'p_bag', 'p_box', 'p_stump', 'p_rock', 'p_fern', 'p_shrub', 'p_log', 'p_fir1', 'p_fir2', 'p_fir3', 'p_tree', 'p_tree2', 'p_tree3', 'p_treeb', 'p_treeb2', 'p_treec', 'p_treec2', 'p_firs', 'p_laub1', 'p_laub2', 'p_laub3',
  'p_wheel', 'p_bed', 'p_crutch', 'p_medbox', 'p_shelf', 'p_desk', 'p_drawer', 'p_micro', 'p_chem', 'p_ext', 'p_cart', 'p_truck', 'p_stool', 'p_gen', 'p_propane', 'p_sign', 'p_nettle', 'p_weed', 'p_shrub2', 'p_rat', 'p_catst'];
const MODELS = {}; let wait = null, CAT = null;
// Katze mit Skelett und Bewegungen (Quaternius, CC0; aufbereitet mit tools/katze.mjs): jede Katze bekommt eine eigene Kopie
export const catModel = () => CAT ? { root: cloneSkinned(CAT.scene), clips: CAT.animations } : null;

export function loadProps() {
  if (!wait) wait = Promise.all([loadGLB('p_cat').then((g) => { CAT = g; }).catch(() => { /* ohne Datei bleibt die berechnete Katze */ })].concat(NAMES.map((n) => loadGLB(n).then((g) => {
    const root = g.scene; root.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const inner = new THREE.Group(); inner.add(root); root.position.set(-mid.x, -box.min.y, -mid.z); // steht mittig auf dem Boden
    if (n.startsWith('p_tree')) { // schief gewachsener Baum: nicht die Mitte der Krone, sondern der Stammfuß steht auf dem Punkt
      const v = new THREE.Vector3(), lim = box.min.y + size.y * 0.03; let sx = 0, sz = 0, k = 0;
      root.traverse((o) => { if (!o.isMesh) return; const pa = o.geometry.attributes.position; for (let i = 0; i < pa.count; i += 3) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); if (v.y < lim) { sx += v.x; sz += v.z; k++; } } });
      if (k) root.position.set(-sx / k, -box.min.y, -sz / k); }
    root.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; const m = o.material; if (m.name === 'baumbild') { m.envMapIntensity = 0.3; } else if (/glass/i.test(m.name)) { m.transparent = true; m.depthWrite = false; m.opacity = Math.max(m.opacity, 0.35); } else if (m.alphaTest > 0 || m.transparent) { m.transparent = false; m.alphaTest = 0.4; m.side = THREE.DoubleSide; m.depthWrite = true; } if (m.map) m.map.anisotropy = 4; } });
    MODELS[n] = { inner, size };
  }).catch(() => { /* Datei fehlt: der berechnete Ersatz bleibt */ }))));
  return wait;
}
export const propCount = () => Object.keys(MODELS).length;
export const hasProp = (name) => !!MODELS[name];
export const propSize = (name) => MODELS[name] ? MODELS[name].size : null; // Maße der Vorlage, unskaliert
// Kopie eines Modells. h: Zielhöhe in Metern; w: Zielbreite (dann wird die Grundfläche unabhängig von der Höhe angepasst); tint: Farbton zum Abdunkeln
export function prop(name, { h, w, fit = false, tint = null } = {}) {
  const M = MODELS[name]; if (!M) return null; const o = M.inner.clone(true), s = M.size, sh = !!G.q.shadows;
  const ky = h ? h / s.y : w ? w / Math.max(s.x, s.z) : 1; let kx = ky, kz = ky; if (w && h) { if (fit) { kx = w / s.x; kz = w / s.z; } else kx = kz = w / Math.max(s.x, s.z); }
  o.scale.set(kx, ky, kz); o.traverse((m) => { if (m.isMesh) { m.castShadow = sh; if (tint) { m.material = m.material.clone(); m.material.color.multiply(new THREE.Color(tint)); } } });
  return o;
}
