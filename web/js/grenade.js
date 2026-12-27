// Handgranaten: Splittergranate mit Zeitzünder. Sie fliegt im Bogen, prallt von Wänden, Boden, Decke und Gegenständen ab,
// rollt aus und zündet nach Ablauf des Zünders. Die Wirkung selbst (Schaden, Kettenreaktionen) rechnet Level.blast.
import * as THREE from 'three';
import { G, rand, clamp } from './state.js';
import { FX } from './fx.js';
import { Audio } from './audio.js';

export const GRENADE = { name: 'Splitterhandgranate', fuse: 2.6, radius: 7.5, dmg: 460, self: 90, max: 6, start: 2, speed: 16.5, lift: 3.4, r: 0.045 };

// Kugeliger Splitterkörper mit Zünderkopf, Sicherungsbügel und Abzugsring (Maße einer üblichen Splitterhandgranate, etwa 6,4 cm)
export function grenadeMesh(lever = true) {
  const g = new THREE.Group(), body = new THREE.MeshStandardMaterial({ color: 0x3d4a2c, roughness: 0.62, metalness: 0.25 }), steel = new THREE.MeshStandardMaterial({ color: 0x8d9296, roughness: 0.35, metalness: 0.9 }), dark = new THREE.MeshStandardMaterial({ color: 0x23272a, roughness: 0.5, metalness: 0.7 });
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.032, 18, 14), body); b.scale.set(1, 1.08, 1); g.add(b);
  const seam = new THREE.Mesh(new THREE.TorusGeometry(0.0322, 0.0012, 6, 24), dark); seam.rotation.x = Math.PI / 2; g.add(seam);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.014, 12), dark); neck.position.y = 0.038; g.add(neck);
  const fuze = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0095, 0.022, 10), steel); fuze.position.y = 0.054; g.add(fuze);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.008, 0.014), steel); cap.position.set(0, 0.066, 0); g.add(cap);
  if (lever) { // Sicherungsbügel liegt am Körper an, Ring mit Splint seitlich
    const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.0018, 0.03), steel); l1.position.set(0, 0.066, 0.012); g.add(l1);
    const l2 = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.062, 0.0018), steel); l2.position.set(0, 0.036, 0.034); l2.rotation.x = -0.2; g.add(l2);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0012, 6, 16), steel); ring.position.set(0.02, 0.06, 0); ring.rotation.y = Math.PI / 2; g.add(ring);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

const D = new THREE.Vector3(), N = new THREE.Vector3(), P = new THREE.Vector3();

export const Grenades = {
  n: GRENADE.start, live: [], pool: [],
  init(scene) { this.scene = scene; this.pool.length = 0; for (let i = 0; i < 4; i++) { const m = grenadeMesh(false); m.visible = false; scene.add(m); this.pool.push(m); } },
  reset() { for (const g of this.live) g.m.visible = false; this.live.length = 0; },
  add(n) { const b = this.n; this.n = Math.min(GRENADE.max, this.n + n); G.ui && G.ui.grenades(this.n); return this.n - b; },
  // Wurf aus der Hand: Ort, Blickrichtung, Geschwindigkeit des Werfers. Der Zünder läuft ab dem Loslassen.
  throwFrom(o, dir, vel) {
    if (this.n <= 0) return null; const m = this.pool.find(m => !m.visible) || this.pool[0]; this.n--; G.ui && G.ui.grenades(this.n);
    const g = { m, p: m.position, v: new THREE.Vector3().copy(dir).multiplyScalar(GRENADE.speed), fuse: GRENADE.fuse, rest: false, smoke: 0, spin: new THREE.Vector3(rand(-12, 12), rand(-6, 6), rand(-12, 12)), hits: 0 };
    g.v.y += GRENADE.lift; if (vel) { g.v.x += vel.x * 0.6; g.v.z += vel.z * 0.6; }
    m.position.copy(o); m.rotation.set(rand(6), rand(6), rand(6)); m.visible = true; this.live.push(g); G.stats.grenades = (G.stats.grenades || 0) + 1; return g;
  },
  update(dt) {
    const L = G.level; if (!L) return;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const g = this.live[i]; g.fuse -= dt;
      if (g.fuse <= 0) { g.m.visible = false; this.live.splice(i, 1); P.copy(g.p); P.y = Math.max(P.y, 0.25); L.blast(P, { r: GRENADE.radius, dmg: GRENADE.dmg, self: GRENADE.self, src: 'grenade' }); continue; }
      // dünne Rauchfahne des Zünders
      g.smoke -= dt; if (g.smoke <= 0) { g.smoke = 0.05; FX.fuse(g.p); }
      if (g.rest) continue;
      // Flug in kleinen Schritten, damit die Granate bei hohem Tempo nicht durch dünne Türen schlägt
      const steps = 3, h = dt / steps;
      for (let s = 0; s < steps && !g.rest; s++) {
        g.floor = false; g.v.y -= 15.5 * h; const len = g.v.length() * h; if (len < 1e-6) break; D.copy(g.v).normalize();
        const hit = L.raycast(g.p, D, len + GRENADE.r, true);
        if (hit && hit.t <= len + GRENADE.r) {
          N.set(hit.nx, hit.ny, hit.nz); g.p.addScaledVector(D, Math.max(0, hit.t - GRENADE.r)); const vn = g.v.dot(N), sp = g.v.length();
          if (vn < 0) { g.v.addScaledVector(N, -(1 + 0.42) * vn); const ny = Math.abs(N.y) > 0.7; g.v.x *= ny ? 0.72 : 0.8; g.v.z *= ny ? 0.72 : 0.8; if (!ny) g.v.y *= 0.9; g.spin.multiplyScalar(0.6); }
          if (sp > 2.2) { Audio.bounce(g.p, clamp(sp / 12, 0.25, 1)); G.en.noise(g.p.x, g.p.z, 4); g.hits++; if (N.y > 0.7) FX.dust(g.p.x, g.p.z, clamp(sp / 14, 0.2, 0.7), g.v.x * 0.08, g.v.z * 0.08, g.p.y); }
          if (Math.abs(N.y) > 0.7 && N.y > 0 && Math.abs(g.v.y) < 1.1) { g.v.y = 0; g.floor = true; if (Math.hypot(g.v.x, g.v.z) < 0.5) { g.rest = true; g.v.set(0, 0, 0); } }
        } else g.p.addScaledVector(D, len);
        if (g.p.y < GRENADE.r && !L.isPit(Math.floor(g.p.x / 3), Math.floor(g.p.z / 3))) { g.p.y = GRENADE.r; g.floor = true; if (g.v.y < 0) g.v.y *= -0.4; g.v.x *= 0.8; g.v.z *= 0.8; } // Sicherung, falls ein Schritt knapp unter den Boden gerät
        // Gegner: die Granate prallt am Körper ab und fällt zu Boden
        for (const e of G.enemies) { if (e.dead) continue; const dx = g.p.x - e.pos.x, dz = g.p.z - e.pos.z, d = Math.hypot(dx, dz), rr = (e.r || 0.4) + GRENADE.r; if (d < rr && g.p.y < 1.9 * (e.T ? e.T.scale || 1 : 1)) { const nx = dx / (d || 1), nz = dz / (d || 1), vn = g.v.x * nx + g.v.z * nz; g.p.x = e.pos.x + nx * rr; g.p.z = e.pos.z + nz * rr; if (vn < 0) { g.v.x -= 1.3 * vn * nx; g.v.z -= 1.3 * vn * nz; g.v.x *= 0.35; g.v.z *= 0.35; } break; } }
      }
      // am Boden ausrollen
      if (g.floor && Math.abs(g.v.y) < 0.6) { const f = Math.max(0, 1 - dt * 2.6); g.v.x *= f; g.v.z *= f; if (Math.hypot(g.v.x, g.v.z) < 0.25) { g.rest = true; g.v.set(0, 0, 0); } }
      const k = g.rest ? 0 : clamp(g.v.length() / 10, 0.15, 1); g.m.rotation.x += g.spin.x * dt * k; g.m.rotation.y += g.spin.y * dt * k; g.m.rotation.z += g.spin.z * dt * k;
    }
  },
};
