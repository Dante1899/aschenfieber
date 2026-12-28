// Spielfigur: Bewegung, Kamera, Taschenlampe, Gesundheit, Ausdauer.
import * as THREE from 'three';
import { G, clamp, damp, rand, lerp } from './state.js';
import { FX } from './fx.js';
import { I, consume, nativeMsg } from './input.js';
import { Audio } from './audio.js';
import { sprite } from './textures.js';

export const FLASH = 34; // Helligkeit der Taschenlampe

export class Player {
  constructor() {
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.r = 0.36; this.keys = new Set();
    const cam = G.camera;
    this.flash = new THREE.SpotLight(0xfff1d6, FLASH, 46, 0.56, 0.6, 1.35); this.flash.position.set(0.14, -0.14, 0.1); this.flash.target.position.set(0.02, -0.03, -1);
    this.fill = new THREE.PointLight(0xdfe6ff, 0.5, 7, 2);
    // Träger der Lampe: in der Ego-Ansicht deckungsgleich mit der Kamera, in der Schulteransicht vor der Brust der Figur
    this.lamp = new THREE.Group(); this.lamp.rotation.order = 'YXZ'; G.scene.add(this.lamp); this.lamp.add(this.flash, this.flash.target, this.fill);
    this.applyQuality(); this.fresh();
  }
  applyQuality() {
    const q = G.q, f = this.flash;
    if (q.shadows) { f.shadow.mapSize.set(q.shadowSize, q.shadowSize); f.shadow.camera.near = 0.25; f.shadow.camera.far = 40; f.shadow.bias = -0.0025; f.shadow.normalBias = 0.03; f.map = sprite('cookie'); }
    this.wantShadow = !!q.shadows; f.castShadow = this.wantShadow;
  }
  fresh() { this.hp = 100; this.medkits = 1; this.resetRun(); }
  resetRun() {
    this.keys.clear(); this.vel.set(0, 0, 0); this.kx = this.kz = 0; this.pitch = 0; this.stamina = 100; this.stamCd = 0; this.bob = 0; this.y = 0; this.vy = 0; this.land = 0; this.air = false; this.camD = undefined; this.moveAmt = 0; this.recoil = 0; this.recoilYaw = 0;
    this.lookVX = this.lookVY = 0; this.sprinting = false; this.flashOn = true; this.dead = false; this.deadT = 0; this.hurtT = 0; this.acidT = 0; this.stepAcc = 0; this.healFx = 0; this.exhaust = false;
  }
  place(x, z, yaw) { this.pos.set(x, 0, z); this.yaw = yaw; }
  aimBasis(F, R, U) {
    const p = this.pitch + this.recoil, y = this.yaw + this.recoilYaw, cp = Math.cos(p);
    F.set(-Math.sin(y) * cp, Math.sin(p), -Math.cos(y) * cp); R.set(Math.cos(y), 0, -Math.sin(y)); U.crossVectors(R, F);
  }
  // Auge der Figur (Nahkampf) und Ursprung der Schüsse. In der Schulteransicht beginnt der Schuss auf dem Sehstrahl der Kamera,
  // aber erst auf Höhe der Figur: Was zwischen Kamera und Figur steht, wird nicht getroffen, und das Fadenkreuz stimmt trotzdem.
  eye(out) { return G.tp ? out.set(this.pos.x, 1.52 + this.y, this.pos.z) : out.copy(G.camera.position); }
  shotOrigin(out, F) {
    const c = G.camera.position; out.copy(c); if (!G.tp) return out;
    const t = (this.pos.x - c.x) * F.x + (1.45 + this.y - c.y) * F.y + (this.pos.z - c.z) * F.z; if (t <= 0.05) return out;
    const h = G.level.raycast(c, F, t); return out.addScaledVector(F, h ? Math.max(0, h.t - 0.05) : t);
  }
  kick(k) { this.recoil += k; this.recoilYaw += rand(-k, k) * 0.35; }
  push(vx, vz) { this.kx += vx; this.kz += vz; }
  heal(n) { this.hp = Math.min(100, this.hp + n); this.healFx = 1; }
  hurt(d, from, explosion, acid) {
    if (this.dead || G.mode !== 'play') return;
    this.hp -= d; G.stats.damage += d; this.hurtT = Math.min(1, this.hurtT + 0.35 + d / 45); G.shake = Math.max(G.shake, clamp(d / 30, 0.25, 1)); if (acid) this.acidT = 1;
    Audio.hurt(); nativeMsg({ type: 'haptic', style: 'heavy' });
    if (from) G.ui.damageDir(Math.atan2(from.x - this.pos.x, from.z - this.pos.z) - (this.yaw + Math.PI));
    if (this.hp <= 0) { this.hp = 0; this.dead = true; this.deadT = 0; this.dieRoll = rand(-1, 1) > 0 ? 1 : -1; }
  }

  // Aufsetzen nach Sprung oder Fall: Kamera nickt, Schrittgeräusch, Staubkranz
  touch(v, surf) { this.land = clamp(v / 6, 0.25, 1.2); this.stepAcc = 0; Audio.step(surf, true); FX.dustRing(this.pos.x, this.pos.z, clamp(v / 5, 0.4, 1.5)); if (v > 4) G.shake = Math.max(G.shake, 0.16); }
  update(dt) {
    const L = G.level, cam = G.camera;
    if (this.dead) {
      this.deadT += dt; const k = Math.min(1, this.deadT / 0.9), e = k * k;
      this.y = Math.max(0, this.y - 6 * dt); this.hurtT = 1;
      if (G.tp) { this.pitch = damp(this.pitch, -0.42, 3, dt); this.orbit(dt, 0, lerp(1.5, 0.75, e), 0.25, 2.7, 0); this.lamp.position.set(this.pos.x, 0.5, this.pos.z); return; }
      cam.position.set(this.pos.x, lerp(1.66, 0.28, e) + this.y, this.pos.z); cam.rotation.set(this.pitch * (1 - e) - e * 0.2, this.yaw, this.dieRoll * e * 1.25, 'YXZ'); this.lamp.position.copy(cam.position); this.lamp.quaternion.copy(cam.quaternion); return;
    }
    // ---------- Blick ----------
    const inv = G.settings.invertY ? -1 : 1;
    this.yaw -= I.lookX; this.pitch = clamp(this.pitch - I.lookY * inv, -1.45, 1.45);
    this.lookVX = damp(this.lookVX, I.lookX / Math.max(dt, 0.001), 18, dt); this.lookVY = damp(this.lookVY, I.lookY * inv / Math.max(dt, 0.001), 18, dt); I.lookX = I.lookY = 0;
    // ---------- Bewegung ----------
    const moving = Math.hypot(I.mx, I.mz) > 0.1;
    if (this.stamina <= 0) this.exhaust = true; if (this.stamina > 30) this.exhaust = false;
    this.sprinting = I.sprint && I.mz < -0.3 && !this.exhaust && !I.aim;
    let speed = this.sprinting ? 5.9 : I.aim ? 2.1 : 3.7; const water = L.isWater(this.pos.x, this.pos.z); if (water) speed *= 0.72;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), tx = (cy * I.mx + sy * I.mz) * speed, tz = (-sy * I.mx + cy * I.mz) * speed;
    const grip = this.air ? 2.4 : 11; this.vel.x = damp(this.vel.x, tx, grip, dt); this.vel.z = damp(this.vel.z, tz, grip, dt); // in der Luft kaum Lenkung
    L.moveCircle(this.pos, (this.vel.x + this.kx) * dt, (this.vel.z + this.kz) * dt, this.r, this.y); this.kx = damp(this.kx, 0, 6, dt); this.kz = damp(this.kz, 0, 6, dt);
    // ---------- Sprung: Absprung nur vom Boden, kostet Ausdauer; Kisten lassen sich so erklimmen ----------
    const gy = L.groundAt(this.pos.x, this.pos.z, this.y), surf = water ? 'water' : L.stepAt(this.pos.x, this.pos.z);
    // Bei festem Bildtakt endet die Flugbahn rechnerisch genau auf Bodenhöhe: auch dann ist es eine Landung mit Ton, Nicken und Staub
    if (this.y <= gy + 0.001 && this.vy <= 0) { if (this.air && this.vy < -0.5) this.touch(-this.vy, surf); this.y = gy; this.vy = 0; this.air = false; if (consume('jump') && this.stamina > 6) { this.vy = water ? 4.0 : 5.4; this.air = true; this.stamina = Math.max(0, this.stamina - 9); this.stamCd = 0.6; Audio.step(surf, true); FX.dust(this.pos.x, this.pos.z, 0.6, -this.vel.x * 0.12, -this.vel.z * 0.12); } }
    else { this.air = true; I.pressed.jump = false; this.vy -= 13.5 * dt; this.y += this.vy * dt;
      if (this.y <= gy && this.vy < 0) { this.touch(-this.vy, surf); this.y = gy; this.vy = 0; this.air = false; } }
    this.land = damp(this.land, 0, 8, dt);
    const sp = Math.hypot(this.vel.x, this.vel.z); this.moveAmt = damp(this.moveAmt, clamp(sp / 3.7, 0, 1.6), 10, dt);
    if (!this.air) { this.bob += dt * sp * 2.3; this.stepAcc += sp * dt; }
    if (this.stepAcc > (this.sprinting ? 1.75 : 1.4)) { this.stepAcc = 0; Audio.step(water ? 'water' : L.stepAt(this.pos.x, this.pos.z), this.sprinting);
      this.foot = -(this.foot || 1); const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw); FX.dust(this.pos.x + cy * 0.13 * this.foot + sy * 0.15, this.pos.z - sy * 0.13 * this.foot + cy * 0.15, this.sprinting ? 1 : 0.32, -this.vel.x * 0.14, -this.vel.z * 0.14); } // Staub unter dem Fuß, der gerade aufsetzt, nach hinten weggetreten
    if (this.sprinting && moving) { this.stamina = Math.max(0, this.stamina - 17 * dt); this.stamCd = 0.8; } else { this.stamCd -= dt; if (this.stamCd <= 0) this.stamina = Math.min(100, this.stamina + 24 * dt); }
    // ---------- Aktionen ----------
    if (consume('flash')) { this.flashOn = !this.flashOn; Audio.click('cyl'); }
    // Augenanpassung: Was die Lampe aus nächster Nähe trifft (Wand, Gegner), wird gedimmt statt weiß überstrahlt
    const cd = this.lamp.getWorldDirection(this.lookDir || (this.lookDir = new THREE.Vector3())).negate(), hit = L.raycast(this.lamp.position, cd, 6); let near = hit ? hit.t : 6;
    for (const e of G.enemies) { if (e.dead) continue; const ex = e.pos.x - this.pos.x, ez = e.pos.z - this.pos.z, dd = Math.hypot(ex, ez); if (dd - 0.3 < near && ex * cd.x + ez * cd.z > dd * 0.8) near = Math.max(0.3, dd - 0.3); }
    this.adapt = damp(this.adapt === undefined ? 1 : this.adapt, clamp(Math.pow(near / 2.4, 1.1), 0.22, 1), 5, dt);
    this.flash.intensity = damp(this.flash.intensity, this.flashOn ? FLASH * this.adapt * (0.97 + Math.sin(G.time * 40) * 0.015) : 0, 30, dt);
    if (consume('heal')) { if (this.medkits > 0 && this.hp < 100) { this.medkits--; this.heal(60); Audio.pickup('med'); G.ui.toast('Verbandskasten benutzt'); } else if (this.medkits <= 0) { G.ui.toast('Kein Verbandskasten', 'warn'); Audio.deny(); } }
    this.recoil = damp(this.recoil, 0, 8, dt); this.recoilYaw = damp(this.recoilYaw, 0, 8, dt);
    this.hurtT = Math.max(0, this.hurtT - dt * 1.1); this.acidT = Math.max(0, this.acidT - dt * 0.7); this.healFx = Math.max(0, this.healFx - dt * 1.5);
    // ---------- Kamera ----------
    G.shake = damp(G.shake, 0, 5, dt); const sh = G.shake, W = G.weapons, aim = W.aimT, zoom = W.defs[W.cur].zoom;
    const fov = G.settings.fov * lerp(1, G.tp ? lerp(1, zoom, 0.6) : zoom, aim) + (this.sprinting ? 5 : 0); if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = damp(cam.fov, fov, 12, dt); cam.updateProjectionMatrix(); }
    if (G.tp) {
      this.orbit(dt, this.recoil, 1.43 + this.y - this.land * 0.1, lerp(0.56, 0.46, aim), lerp(2.45, 1.45, aim) + (this.sprinting ? 0.25 : 0), sh);
      const p = this.pitch + this.recoil, y = this.yaw + this.recoilYaw; PV.set(this.pos.x, 1.36 + this.y, this.pos.z); DV.set(-Math.sin(y), 0, -Math.cos(y)); const hw = L.raycast(PV, DV, 0.7), fw = hw ? clamp(hw.t - 0.16, 0.05, 0.5) : 0.5; // die Lampe sitzt vor der Figur, aber nie in der Wand
      this.lamp.position.set(PV.x + DV.x * fw + Math.cos(y) * 0.1, PV.y, PV.z + DV.z * fw - Math.sin(y) * 0.1); this.lamp.rotation.set(p, y, 0); return;
    }
    cam.position.set(this.pos.x + rand(-1, 1) * sh * 0.04, 1.66 + this.y - this.land * 0.12 + Math.sin(this.bob * 2) * 0.022 * this.moveAmt * (1 - aim * 0.7) + rand(-1, 1) * sh * 0.04, this.pos.z + rand(-1, 1) * sh * 0.04);
    cam.rotation.set(this.pitch + this.recoil + rand(-1, 1) * sh * 0.012, this.yaw + this.recoilYaw + rand(-1, 1) * sh * 0.012, Math.sin(this.bob) * 0.006 * this.moveAmt - clamp(I.mx, -1, 1) * 0.012 + rand(-1, 1) * sh * 0.02, 'YXZ');
    this.lamp.position.copy(cam.position); this.lamp.quaternion.copy(cam.quaternion);
  }
  // Schulterkamera: erst seitlich neben den Kopf, dann nach hinten; Wände, Decke und Boden schieben sie heran statt sie durchzulassen
  orbit(dt, rec, py, side, back, sh) {
    const L = G.level, cam = G.camera, p = this.pitch + rec, y = this.yaw + this.recoilYaw, cp = Math.cos(p);
    F.set(-Math.sin(y) * cp, Math.sin(p), -Math.cos(y) * cp); R.set(Math.cos(y), 0, -Math.sin(y)); PV.set(this.pos.x, py, this.pos.z);
    if (side > 0) { const h = L.raycast(PV, R, side + 0.28); PV.addScaledVector(R, h ? Math.max(0, h.t - 0.28) : side); }
    DV.copy(F).negate(); DV.y += 0.05; DV.normalize(); const h = L.raycast(PV, DV, back + 0.3), want = h ? Math.max(0.12, h.t - 0.3) : back;
    this.camD = this.camD === undefined || want < this.camD ? want : damp(this.camD, want, 6, dt);
    cam.position.copy(PV).addScaledVector(DV, this.camD); cam.position.y = clamp(cam.position.y, 0.28, L.theme.ceil ? L.theme.H - 0.22 : 60);
    if (sh) { cam.position.x += rand(-1, 1) * sh * 0.04; cam.position.y += rand(-1, 1) * sh * 0.04; cam.position.z += rand(-1, 1) * sh * 0.04; }
    cam.rotation.set(p + rand(-1, 1) * sh * 0.012, y + rand(-1, 1) * sh * 0.012, rand(-1, 1) * sh * 0.02, 'YXZ');
  }
}
const F = new THREE.Vector3(), R = new THREE.Vector3(), PV = new THREE.Vector3(), DV = new THREE.Vector3();
