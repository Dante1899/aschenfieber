// Gegner: Körperbau aus Gliedmaßen, prozedurale Animation, KI (Wegfeld + Sichtlinie), Trefferzonen, Tod und Splatter.
import * as THREE from 'three';
import { G, CELL, rand, pick, clamp, lerp, damp, angDiff, smooth } from './state.js';
import { mat } from './textures.js';
import { buildBody, lib, sever, addWound, addHole as holeIn, pustMat, acidMat } from './anatomy.js';
import { attachSkin, updateSkin, skinHead, skinCut, skinWound, skinScars, mocapClip } from './skinned.js';
import { FX } from './fx.js';
import { Audio } from './audio.js';

const TYPES = {
  shambler: { name: 'Befallener', hp: 100, speed: 1.15, turn: 3, dmg: 14, reach: 1.6, r: 0.36, scale: 1, cd: 1.2, atk: 0.55, lean: 0.16, voice: 'groan', head: 2.6 },
  runner:   { name: 'Hetzer', hp: 62, speed: 4.3, turn: 6.5, dmg: 10, reach: 1.55, r: 0.33, scale: 0.95, cd: 0.8, atk: 0.34, lean: 0.5, voice: 'shriek', head: 2.6 },
  spitter:  { name: 'Speier', hp: 85, speed: 1.5, turn: 3.5, dmg: 10, reach: 1.6, r: 0.37, scale: 1.03, cd: 1.3, atk: 0.55, lean: 0.1, voice: 'groan', head: 2.6, spit: 13 },
  brute:    { name: 'Koloss', hp: 520, speed: 1.7, turn: 2.4, dmg: 30, reach: 2.2, r: 0.62, scale: 1.42, cd: 1.5, atk: 0.7, lean: 0.24, voice: 'roar', head: 2.0, charge: 34 },
  boss:     { name: 'Probandin Null', hp: 3000, speed: 2.0, turn: 2.2, dmg: 36, reach: 3.1, r: 1.05, scale: 2.2, cd: 1.7, atk: 0.8, lean: 0.22, voice: 'boss', head: 1.8, charge: 42, spit: 16 },
};
// Farben der abgerissenen Glieder je Figur (Ärmel oder nackter Arm, Hosenbein) und wie stark ein Kaliber Gliedmaßen zusetzt
const CLOTH = { scrubs: [0x8f957f, 0x2f8a5e], doctor: [0xd6d2c2, 0x3a3d44], nurse: [0x8f957f, 0x8fa9b0], patient: [0x8f957f, 0x4a5a70], runner: [0x8f957f, 0x8f957f], spitter: [0xb9c29a, 0x33352f], brute: [0xd2cdbd, 0x4e5f78], none: [0x8f957f, 0x55504a] };
const LIMBW = { magnum: 3, shotgun: 1.7, rifle: 1.5, knife: 1.4, pistol: 1.3, smg: 1.3 };
// Wunden je Kaliber: Radius der Wunde in Metern, Anteil der Rumpftreffer mit Durchschuss und dessen Radius, Anteil der Treffer, die Fleisch herausreißen
const WOUND = { pistol: [0.052, 0.068, 0.3, 0.034, 0.5], smg: [0.046, 0.06, 0.22, 0.03, 0.4], rifle: [0.058, 0.074, 1, 0.046, 0.8], magnum: [0.075, 0.095, 1, 0.075, 1], shotgun: [0.065, 0.085, 0, 0.098, 0.3] };
const V3 = new THREE.Vector3(), UP = { x: 0, y: 1, z: 0 };
const V = new THREE.Vector3(), V2 = new THREE.Vector3(), Zax = new THREE.Vector3(0, 0, 1), dropped = [];
// ---------- Bewegung ----------
// Gang je Typ: Schrittlänge, Anteil der Standphase, Fußhub, Grundbeugung, Kniestreckung am Aufsatz, Hüftschwung, Rumpfneigung zum Standbein, Beckendrehung
// Aufgenommene Gangarten je Gegnertyp (Kürzel siehe tools/mocap.mjs): verletzt, torkelnd, schleppend; die Hetzer rennen verletzt
const MOWALK = { shambler: ['wb_m', 'wd_m', 'ws_m', 'wi_f', 'wd_f', 'zw_1', 'zw_2', 'zw_3', 'lp_1', 'zw_1', 'zw_3'], spitter: ['wd_m', 'wd_f', 'wb_m', 'zw_3'], runner: ['ri_m', 'ri_f'], brute: ['wb_m', 'ws_m', 'zw_5', 'zw_2'] };
const MOATK = ['at_1', 'at_2', 'at_3']; // aufgenommene Schläge für Unbewaffnete
const GAIT = {
  shambler: [0.5, 0.64, 0.05, 0.02, 1, 0.035, 3.0, 0.1], spitter: [0.46, 0.64, 0.04, 0.03, 1, 0.03, 2.5, 0.08], runner: [1.0, 0.42, 0.18, 0.07, 0.5, 0.015, 2, 0.16],
  brute: [0.7, 0.62, 0.08, 0.04, 1, 0.05, 2.2, 0.1], boss: [0.78, 0.62, 0.1, 0.04, 1, 0.05, 2, 0.1],
};
const TAU = Math.PI * 2, LA = 0.46, LB = 0.415, LMAX = LA + LB, ANK = 0.045, IK = [0, 0], SPR = ['p', 'r', 't', 'h', 'k'];
// Bein mit zwei Gelenken: Winkel für Hüfte und Knie, damit der Knöchel fx vor und D unter der Hüfte liegt
function legIK(fx, D, out, LA = 0.46, LB = 0.415) {
  const d = clamp(Math.hypot(fx, D), 0.2, LA + LB - 0.002);
  out[0] = -(Math.atan2(fx, Math.max(D, 0.05)) + Math.acos(clamp((LA * LA + d * d - LB * LB) / (2 * LA * d), -1, 1)));
  out[1] = Math.PI - Math.acos(clamp((LA * LA + LB * LB - d * d) / (2 * LA * LB), -1, 1)); return out;
}

class Enemy {
  constructor(type, x, z, active, skin) {
    const T = TYPES[type], D = G.diff; this.type = type; this.T = T;
    Object.assign(this, buildBody(type, T.scale));
    this.LA = LA; this.LB = LB; this.LM = LMAX; this.AK = ANK; // Beinmaße des Gerüsts; eine Figur aus Datei bringt ihre eigenen mit
    this.pos = this.root.position; this.pos.set(x, 0, z); this.yaw = rand(6.28); this.root.rotation.order = 'YXZ'; this.root.rotation.y = this.yaw;
    // Zustand der Bewegung: Schrittphase aus dem Weg, Federn für Treffer (Rumpf vor/zurück, seitlich, verdreht, Kopf, Einknicken)
    this.gait = GAIT[type]; this.amt = 0; this.stepA = 0; this.px = x; this.pz = z; this.pyaw = this.yaw; this.hipY = 0.92; if (G.q.models !== false) attachSkin(this, skin);
    // Aufgenommene Bewegung: je Figur ein eigener Gang und eine eigene Art zu stehen
    this.mo = this.sk && MOWALK[type] ? { c: pick(this.sk.name === 'nurse' && type === 'shambler' ? ['wi_f', 'wb_f', 'wd_f'] : MOWALK[type]), i: pick(['id_1', 'id_2', 'id_3']), ph: Math.random(), ip: Math.random(), pp: 0, sd: 1, w: 0, a: 0, wa: [0, 0], o: null } : null; this.leanS = T.lean;
    if (this.mo) { const c = mocapClip(this.mo.c), v = c.stride / c.d * T.scale; this.speed *= clamp(1.6 * v / this.speed, 0.6, 1); } // langsame Gangarten bremsen die Figur etwas, statt im Zeitraffer zu laufen
    this.neckS = 0; this.ft = new Float32Array(6); this.bz = this.body.scale.z; this.atkS = 1; this.settle = 0;
    this.fl = { p: 0, pv: 0, r: 0, rv: 0, t: 0, tv: 0, h: 0, hv: 0, k: 0, kv: 0 };
    this.reach = T.reach + (this.weapon ? (this.weapon.kind === 'axe' ? 0.35 : 0.12) : 0); this.wdmg = this.weapon ? (this.weapon.kind === 'axe' ? 1.7 : 1.35) : 1; // Axt und Messer: mehr Reichweite, mehr Schaden
    this.maxHp = this.hp = T.hp * D.hp; this.armHp = clamp(T.hp * 0.42, 28, 70); this.legHp = clamp(T.hp * 0.6, 40, 95); this.bleed = []; this.crawl = false; this.crawlT = 0; this.speed = T.speed * D.speed * rand(0.9, 1.1); this.r = T.r;
    this.state = 'chase'; this.active = false; this.dead = false; this.walk = rand(6); this.atk = 0; this.cd = rand(0.3, 1); this.stag = 0; this.kx = 0; this.kz = 0;
    this.checkT = rand(0.3); this.voiceT = rand(2, 7); this.ph = rand(10); this.spitCd = rand(1, 3); this.chargeCd = rand(2, 5); this.st = 0; this.dieT = 0; this.corpseT = 0; this.fountain = 0; this.hitDone = false;
    // Eigene Haltung: Buckel, Schieflage, hängender Kopf, Hinken, unterschiedlich weit gestreckte Arme
    const slow = type === 'shambler' || type === 'spitter', ps = this.pose = { hunch: rand(0, slow ? 0.18 : 0.08), tilt: rand(-0.1, 0.1), head: rand(-0.28, 0.28), nod: rand(-0.05, slow ? 0.3 : 0.12), twist: rand(-0.15, 0.15), limp: slow && Math.random() < 0.5 ? pick([-1, 1]) : 0, reach: [rand(0.2, 1), rand(0.2, 1)], splay: [rand(0, 0.25), rand(0, 0.25)] };
    if (this.weapon) ps.reach[this.weapon.arm.s > 0 ? 1 : 0] = rand(0.75, 1);
    for (const l of this.legs) if (l.s === ps.limp) l.lg.rotation.z = -l.s * 0.1;
    const ln = T.lean + ps.hunch, up = this.sk ? this.sk.T.headUp - this.hipY : 0.73, h0 = this.sk ? this.hipY : 0.92; this.headY = (h0 + Math.cos(ln) * up) * T.scale * this.hv; this.headF = Math.sin(ln) * up * T.scale; this.moving = 0; this.cx = 0; this.cz = 0;
    if (this.sk) { updateSkin(this); skinScars(this); }
    G.scene.add(this.root); if (active) this.activate(true);
  }
  activate(silent) {
    if (this.active) return; this.active = true; this.root.visible = true; this.blob.visible = true;
    if (!silent) Audio.voice(this.pos, this.type === 'runner' ? 'shriek' : this.type === 'brute' ? 'roar' : this.type === 'boss' ? 'boss' : 'alert');
    if (this.type === 'boss') { G.ui.boss(true, this.T.name); G.shake = Math.max(G.shake, 0.6); }
  }
  headPos(out) { if (this.sk && this.sk.live) return skinHead(this, out); return out.set(this.pos.x + Math.sin(this.yaw) * this.headF, this.headY, this.pos.z + Math.cos(this.yaw) * this.headF); }

  update(dt) {
    const L = G.level, pl = G.player, T = this.T, dx = pl.pos.x - this.pos.x, dz = pl.pos.z - this.pos.z, dist = Math.hypot(dx, dz);
    this.stag = Math.max(0, this.stag - dt); this.cd -= dt; this.moving = 0;
    if (this.doom > 0) { // tödlich getroffen: taumelt noch ein, zwei Schritte nach vorn, dann bricht er zusammen
      this.doom -= dt; this.atk = 0; this.state = 'chase'; const k = 1 - this.doom / this.doom0, sp = Math.min(T.speed * 0.75, 2.4) * (1 - 0.55 * k);
      this.yaw += Math.sin(G.time * 4.5 + this.ph) * 0.8 * dt;
      L.moveCircle(this.pos, (Math.sin(this.yaw) * sp + this.kx) * dt, (Math.cos(this.yaw) * sp + this.kz) * dt, this.r); this.kx = damp(this.kx, 0, 8, dt); this.kz = damp(this.kz, 0, 8, dt);
      if (Math.random() < dt * 16) { V.set(this.pos.x + rand(-0.08, 0.08), rand(1.0, 1.25) * T.scale, this.pos.z + rand(-0.08, 0.08)); FX.spray(V, 1); if (Math.random() < 0.4) FX.decal('blood' + (1 + Math.floor(rand(3))), this.pos.x + rand(-0.2, 0.2), 0.007, this.pos.z + rand(-0.2, 0.2), 0, 1, 0, rand(0.15, 0.4)); }
      this.root.rotation.y = this.yaw; this.animate(dt);
      if (this.doom <= 0) { V.set(this.pos.x, 1.2 * T.scale, this.pos.z); V2.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); En.kill(this, 'body', V2, V, 'doom', 0); }
      return;
    }
    if (!this.active) {
      const off = dist > 95; if (this.root.visible === off) { this.root.visible = !off; this.blob.visible = !off; } if (off) return; // weit entfernte Schläfer werden weder gezeichnet noch bewegt
      this.voiceT -= dt; if (this.voiceT <= 0) { this.voiceT = rand(5, 13); if (dist < 34) Audio.voice(this.pos, Math.random() < 0.75 ? 'moan' : 'groan'); } // auch wer noch nichts bemerkt hat, stöhnt vor sich hin
      this.checkT -= dt;
      if (this.checkT <= 0) {
        this.checkT = 0.3; const f = L.flowAt(Math.floor(this.pos.x / CELL), Math.floor(this.pos.z / CELL));
        const facing = Math.abs(angDiff(this.yaw, Math.atan2(dx, dz))) < 1.9;
        if ((f >= 0 && f <= 2 && dist < 8) || (dist < (L.theme.sight || 17) && (facing || dist < 6) && L.los(this.pos.x, this.pos.z, pl.pos.x, pl.pos.z))) this.activate();
      }
      this.yaw += Math.sin(G.time * 0.3 + this.ph) * 0.15 * dt; this.animate(dt, 0); return;
    }
    this.voiceT -= dt; if (this.voiceT <= 0) { this.voiceT = rand(3.5, 9); Audio.voice(this.pos, T.voice === 'boss' ? 'roar' : T.voice === 'shriek' ? (Math.random() < 0.4 ? 'shriek' : 'growl') : T.voice === 'groan' ? (Math.random() < 0.5 ? 'growl' : 'groan') : T.voice); }
    for (const d of L.doors) if (!d.lock && d.open === 0 && !d.opening && Math.abs(d.x - this.pos.x) < 2.3 && Math.abs(d.z - this.pos.z) < 2.3) L.openDoor(d, false);
    const see = dist < 22 && L.los(this.pos.x, this.pos.z, pl.pos.x, pl.pos.z), toPl = Math.atan2(dx, dz), enr = this.type === 'boss' && this.hp < this.maxHp * 0.35;
    let speed = this.speed * (enr ? 1.35 : 1), want = this.yaw, go = true;
    if (this.crawl) { this.crawlT += dt; speed = Math.min(speed * 0.45, 1.5); if (this.crawlT < 0.75) go = false; } // ohne Bein: zieht sich mit den Armen weiter

    // ---------- Sonderzustände ----------
    if (this.state === 'windup') { // Brüllen vor dem Sturmangriff
      this.st -= dt; want = toPl; go = false; if (this.st <= 0) { this.state = 'charge'; this.st = 2.3; this.yaw = toPl; this.hitDone = false; }
    } else if (this.state === 'charge') {
      this.st -= dt; const sp = (this.type === 'boss' ? 8.2 : 7.4) * G.diff.speed, hit = L.moveCircle(this.pos, Math.sin(this.yaw) * sp * dt, Math.cos(this.yaw) * sp * dt, this.r);
      this.moving = 2.2;
      if (!this.hitDone && dist < this.r + 0.75) { this.hitDone = true; pl.hurt(T.charge * G.diff.dmg, this.pos); pl.push(Math.sin(this.yaw) * 9, Math.cos(this.yaw) * 9); this.state = 'chase'; this.cd = 0.9; Audio.slash(this.pos); }
      else if ((hit & 3) || this.st <= 0) { if (hit & 3) { this.state = 'stun'; this.st = this.type === 'boss' ? 2.4 : 1.6; G.shake = Math.max(G.shake, clamp(1.2 - dist / 14, 0, 0.8)); Audio.impact(this.pos, 'stone'); Audio.explosion({ x: this.pos.x, y: 1, z: this.pos.z }); V.set(this.pos.x + Math.sin(this.yaw), 1.3, this.pos.z + Math.cos(this.yaw)); FX.impact(V, { x: -Math.sin(this.yaw), y: 0.5, z: -Math.cos(this.yaw) }, 'stone'); } else this.state = 'chase'; }
      this.chargeCd = enr ? 4 : rand(6, 9); this.animate(dt, 2.2); this.root.rotation.y = this.yaw; return;
    } else if (this.state === 'stun') { this.st -= dt; go = false; if (this.st <= 0) this.state = 'chase'; }
    else if (this.state === 'spit') {
      this.st -= dt; want = toPl; go = false;
      if (this.st <= 0) { this.state = 'chase'; this.spitCd = this.type === 'boss' ? (enr ? 2.5 : 4.5) : rand(2, 3.2); const n = this.type === 'boss' ? 3 : 1; for (let i = 0; i < n; i++) spit(this, toPl + (i - (n - 1) / 2) * 0.2, dist); Audio.voice(this.pos, 'spit'); }
    } else {
      // ---------- Verfolgen ----------
      this.spitCd -= dt; this.chargeCd -= dt;
      if (see) want = toPl;
      else { // dem Wegfeld zum Spieler folgen
        const c = Math.floor(this.pos.x / CELL), r = Math.floor(this.pos.z / CELL); let best = L.flowAt(c, r), bc = c, br = r; if (best < 0) best = 9999;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          const f = L.flowAt(c + dc, r + dr); if (f < 0 || f >= best) continue;
          if (dc && dr && (L.flowAt(c + dc, r) < 0 || L.flowAt(c, r + dr) < 0)) continue;
          best = f; bc = c + dc; br = r + dr;
        }
        if (best === 9999) go = false; else want = Math.atan2((bc + 0.5) * CELL - this.pos.x, (br + 0.5) * CELL - this.pos.z);
      }
      if (T.spit && see && dist > 3.6 && dist < 18 && this.spitCd <= 0 && this.atk === 0) { this.state = 'spit'; this.st = 0.6; }
      else if (T.charge && see && dist > 5.5 && dist < 16 && this.chargeCd <= 0 && this.atk === 0) { this.state = 'windup'; this.st = this.type === 'boss' ? 1.0 : 0.85; Audio.voice(this.pos, this.type === 'boss' ? 'boss' : 'roar'); }
      if (this.type === 'spitter' && see && dist < 9 && dist > 3.2) go = false; // Speier halten Abstand
      // Nahkampf
      if (this.atk === 0 && dist < this.reach && this.cd <= 0 && Math.abs(angDiff(this.yaw, toPl)) < 0.9) { this.atk = 0.0001; this.hitDone = false; this.atkS = this.weapon ? this.weapon.arm.s : -this.atkS; if (Math.random() < 0.7) Audio.voice(this.pos, this.type === 'runner' ? 'shriek' : this.type === 'brute' || this.type === 'boss' ? 'roar' : 'bite'); }
      if (dist < this.reach * 0.55 + pl.r) go = false;
    }
    if (this.atk > 0) {
      this.atk += dt / (T.atk * (enr ? 0.8 : 1)); speed *= 0.25;
      if (!this.hitDone && this.atk > 0.55) { this.hitDone = true; if (dist < this.reach + 0.4 && Math.abs(angDiff(this.yaw, toPl)) < 1.2) { pl.hurt(T.dmg * this.wdmg * G.diff.dmg, this.pos); Audio.slash(this.pos); if (this.weapon) { Audio.impact(this.pos, 'flesh'); G.shake = Math.max(G.shake, 0.3); } if (this.type === 'brute' || this.type === 'boss') pl.push(Math.sin(this.yaw) * 5, Math.cos(this.yaw) * 5); } if (this.type === 'boss') G.shake = Math.max(G.shake, 0.5); }
      if (this.atk >= 1) { this.atk = 0; this.cd = T.cd * rand(0.8, 1.2) * (enr ? 0.7 : 1); }
    }
    const dy = angDiff(this.yaw, want); this.yaw += clamp(dy, -T.turn * dt, T.turn * dt);
    if (this.stag > 0) speed *= 0.25;
    if (L.isWater(this.pos.x, this.pos.z)) speed *= 0.72;
    let vx = this.kx, vz = this.kz;
    if (go && Math.abs(dy) < 1.3) { vx += Math.sin(this.yaw) * speed; vz += Math.cos(this.yaw) * speed; this.moving = speed / 1.2; }
    this.kx = damp(this.kx, 0, 8, dt); this.kz = damp(this.kz, 0, 8, dt);
    L.moveCircle(this.pos, vx * dt, vz * dt, this.r);
    if ((this.hp < this.maxHp * 0.65 || this.crawl) && Math.random() < dt * (this.crawl ? 5 : this.moving ? 1.6 : 0.5)) { FX.decal('blood' + (1 + Math.floor(rand(3))), this.pos.x + rand(-0.2, 0.2), 0.007, this.pos.z + rand(-0.2, 0.2), 0, 1, 0, rand(0.12, 0.35)); V.set(this.pos.x, 0.9 * this.T.scale, this.pos.z); FX.spray(V, 1); }
    this.root.rotation.y = this.yaw; this.animate(dt, this.moving);
  }

  animate(dt) {
    const T = this.T, ty = this.type, ps = this.pose, t = G.time + this.ph, F = this.fl, gt = this.gait, charge = this.state === 'charge', h = Math.min(dt, 0.033);
    // Federn: Treffer schwingen nach und klingen ab; dazu gelegentliches Zucken
    for (const k of SPR) { const v = k + 'v'; F[v] += (-F[k] * 95 - F[v] * 9) * h; F[k] += F[v] * h; }
    if (this.active && Math.random() < dt * 0.5) { F.hv += rand(-2.4, 2.4); F.tv += rand(-1, 1); }
    // Schrittphase aus dem tatsächlich zurückgelegten Weg: die Füße rutschen nicht über den Boden
    const dx = this.pos.x - this.px, dz = this.pos.z - this.pz, fwd = dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw), turn = Math.abs(angDiff(this.pyaw, this.yaw)), inv = 1 / Math.max(dt, 1e-3);
    this.px = this.pos.x; this.pz = this.pos.z; this.pyaw = this.yaw;
    this.amt = damp(this.amt, clamp(Math.hypot(dx, dz) * inv / (this.speed * 0.85 + 0.01), 0, 1), 9, dt); this.stepA = damp(this.stepA, Math.max(this.amt, clamp(turn * inv * 0.35, 0, 0.45)), 9, dt);
    if (this.crawl) { this.animateCrawl(dt, fwd); return; }
    const A = this.amt, stance = charge ? 0.42 : gt[1], S = gt[0] * (charge ? 1.45 : 1) * (0.3 + 0.7 * A), lift = gt[2] * (charge ? 2 : 1) * this.stepA;
    this.walk += clamp(fwd, -0.3, 0.3) / (S * this.bz / stance) * TAU + Math.min(turn, 0.3) * 1.3;
    const w = this.walk, p0 = (((w / TAU) % 1) + 1) % 1;
    // Ein Fuß setzt auf: Staub, bei Koloss und Endgegner deutlich mehr, im Sturmlauf am meisten
    // Aufgenommene Bewegung: Schrittphase aus dem Weg (die Füße rutschen nicht), Gewicht je nach Lage; Aufsetzen nach der Aufnahme
    const mo = this.mo, busy = this.atk > 0 || this.state === 'windup' || this.state === 'spit' || this.state === 'stun' || charge || this.doom > 0; let stepNow = 0;
    if (mo) { const c = mocapClip(mo.c), hit = clamp(1 - (Math.abs(F.p) + Math.abs(F.r) + Math.abs(F.t) + Math.abs(F.k)) * 2.4, 0.2, 1);
      mo.ph += clamp(fwd, -0.3, 0.3) / (c.stride * T.scale); mo.ip += dt / mocapClip(mo.i).d; mo.a = damp(mo.a, smooth(0.04, 0.45, this.amt), 8, dt);
      mo.w = damp(mo.w, (this.state === 'stun' || charge || this.doom > 0 ? 0 : this.atk > 0 ? 0.55 : 1) * hit, 9, dt);
      for (let i = 0; i < 2; i++) { const rc = ty === 'shambler' || ty === 'spitter' ? ps.reach[i] * (this.active ? 1 : 0) : 0; mo.wa[i] = damp(mo.wa[i], busy ? 0 : mo.w * (1 - 0.8 * rc), 10, dt); }
      if (mo.w > 0.5) { const p1 = ((mo.ph % 1) + 1) % 1, pp = mo.pp; for (const sp of c.steps) if (pp <= p1 ? (sp > pp && sp <= p1) : (sp > pp || sp <= p1)) { mo.sd = -mo.sd; stepNow = mo.sd; } mo.pp = p1; this.si = Math.floor(w / Math.PI); } }
    if (mo) { // einmalige Abläufe: Schlag (Oberkörper), Stolpern nach tödlichem Treffer oder Aufprall
      let o = mo.o; const want = this.atk > 0 && !this.weapon && ty !== 'boss' ? 'atk' : this.doom > 0 ? 'doom' : this.state === 'stun' ? 'stun' : null;
      if (want && (!o || o.kind !== want)) { const id = want === 'atk' ? pick(MOATK) : 'st_1', c = mocapClip(id); o = mo.o = { kind: want, c: id, up: want === 'atk' ? 1 : 0, t: 0, w: 0, pull: 0, mir: want === 'atk' ? (c.arm === 1) !== (this.atkS > 0) : Math.random() < 0.5 }; }
      if (o) { const c = mocapClip(o.c);
        if (o.kind === 'atk' && want === 'atk') { const a = Math.min(this.atk, 1); o.t = a < 0.55 ? a / 0.55 * c.ev : c.ev + (a - 0.55) / 0.45 * (1 - c.ev); o.w = smooth(0, 0.18, a) * (1 - smooth(0.82, 1, a)); }
        else if (o.kind === 'doom' && want === 'doom') { o.t = clamp(1 - this.doom / this.doom0, 0, 1) * 0.8; o.w = damp(o.w, 0.9, 12, dt); }
        else if (o.kind === 'stun' && want === 'stun') { o.t = Math.min(1, o.t + dt / c.d); o.w = damp(o.w, o.t < 0.9 ? 0.9 : 0, 10, dt); }
        else { o.w = damp(o.w, 0, 12, dt); if (o.w < 0.01) mo.o = null; } }
    }
    if (!stepNow && !(mo && mo.w > 0.5)) { const si = Math.floor(w / Math.PI); if (si !== this.si) { if (this.si !== undefined) stepNow = (si & 1) ? 1 : -1; this.si = si; } }
    { if (stepNow) { const sd = stepNow; if (this.stepA > 0.3 && this.root.visible) { const big = ty === 'brute' || ty === 'boss', sy = Math.sin(this.yaw), cy = Math.cos(this.yaw); if (G.player && Math.hypot(G.player.pos.x - this.pos.x, G.player.pos.z - this.pos.z) < 13) Audio.estep(this.pos, big, G.level.theme.step); FX.dust(this.pos.x + cy * 0.14 * sd, this.pos.z - sy * 0.14 * sd, (big ? 1.1 : ty === 'runner' ? 0.7 : 0.3) * (charge ? 1.6 : 1) * this.stepA, -sy * A * 0.3, -cy * A * 0.3); } } }
    const a = this.atk, k = a > 0 ? Math.sin(Math.min(a, 1) * Math.PI) : 0, wu = a > 0 ? smooth(0, 0.35, a) * (1 - smooth(0.4, 0.6, a)) : 0, st = a > 0 ? smooth(0.4, 0.6, a) * (1 - smooth(0.75, 1, a)) : 0; // Ausholen, Zuschlagen
    const wind = this.state === 'windup' || this.state === 'spit' ? 1 : 0, stun = this.state === 'stun' ? 1 : 0, ft = this.ft, dm = this.doom > 0 ? 0.35 + 0.65 * (1 - this.doom / this.doom0) : 0, live = this.active && !dm;
    // Füße setzen: Standphase schiebt den Fuß gerade nach hinten, Schwungphase hebt ihn nach vorn. Die Hüfte hängt am Standbein.
    let top = this.LM; const LM2 = top * top, AK = this.AK;
    for (let i = 0; i < 2; i++) {
      const l = this.legs[i], p = (p0 + (l.s > 0 ? 0.5 : 0)) % 1, lim = l.s === ps.limp, Sl = S * (lim ? 0.6 : 1); let fx, fy = 0, pit = lim ? 0.25 * A : 0;
      if (p < stance) { fx = (0.5 - p / stance) * Sl; top = Math.min(top, Math.sqrt(LM2 - fx * fx * gt[4]) - (lim ? 0.03 * A * Math.sin(p / stance * Math.PI) : 0)); }
      else { const u = (p - stance) / (1 - stance); fx = (u * u * (3 - 2 * u) - 0.5) * Sl; fy = Math.sin(u * Math.PI) * lift * (lim ? 0.15 : 1); pit += (Math.sin(u * Math.PI) * (1 - u) * 1.1 - smooth(0.7, 1, u) * 0.25) * this.stepA; }
      ft[i * 3] = fx; ft[i * 3 + 1] = fy; ft[i * 3 + 2] = pit;
    }
    this.hipY = damp(this.hipY, AK + top - gt[3] - stun * 0.12 - clamp(F.k, 0, 0.25) - k * 0.03 - dm * 0.09, 22, dt);
    for (let i = 0; i < 2; i++) { const l = this.legs[i]; legIK(ft[i * 3], this.hipY - AK - ft[i * 3 + 1], IK, this.LA, this.LB); l.lg.rotation.x = IK[0]; l.kn.rotation.x = IK[1]; l.foot.rotation.x = -(IK[0] + IK[1]) + ft[i * 3 + 2]; }
    // Becken: Gewicht wandert über das Standbein, das Becken dreht mit dem Schritt, die Schultern dagegen
    const swayX = -gt[5] * Math.cos((p0 - stance / 2) * TAU) * this.stepA * (ps.limp ? 1.5 : 1) + Math.sin(t * 0.5) * 0.012 * (1 - A);
    this.hips.position.set(swayX, this.hipY, st * 0.14); this.hips.rotation.y = gt[7] * Math.cos(p0 * TAU) * A;
    let lean = T.lean + ps.hunch + Math.sin(w * 2) * 0.03 * A - this.stag * 0.25 + (ty === 'runner' ? 0.12 * A : 0);
    lean += -wind * 0.35 + stun * 0.7 + (charge ? 0.45 : 0) - 0.18 * wu + 0.5 * st + dm * 0.38;
    this.leanS = damp(this.leanS, lean, 12, dt); this.torso.rotation.x = this.leanS + F.p;
    this.torso.rotation.z = -swayX * gt[6] + Math.sin(t * 0.9) * 0.03 + ps.tilt + F.r; this.torso.rotation.y = -this.hips.rotation.y * 1.6 + ps.twist + F.t + this.atkS * (0.45 * wu - 0.5 * st);
    // Kopf: wach fixiert er den Spieler (gleicht Rumpf und Becken aus), sonst hängt er
    this.neck.rotation.z = ps.head + Math.sin(t * 0.7) * (ty === 'shambler' ? 0.18 : 0.1);
    const look = live && !stun ? 1 : 0, nx = lerp(ps.nod + 0.12, ps.nod * 0.3 - this.leanS * 0.75, look) - wind * 0.6 + Math.sin(t * 1.3) * 0.08 + stun * 0.5 - k * 0.2;
    this.neckS = damp(this.neckS, nx, 6, dt); this.neck.rotation.x = this.neckS + F.h; this.neck.rotation.y = damp(this.neck.rotation.y, -(this.torso.rotation.y + this.hips.rotation.y) * look, 6, dt);
    for (const a of this.arms) {
      if (a.extra) { a.shd.rotation.x = -1.1 + Math.sin(t * 2.3 + a.s) * 0.4; continue; }
      let rx, rz = a.s * 0.08, ex = -0.25;
      const side = a.s > 0 ? 1 : 0, rc = ps.reach[side], sw = Math.sin(w + (a.s > 0 ? 0 : Math.PI));
      if (ty === 'shambler' || ty === 'spitter') { rx = (live ? lerp(-0.3, -1.35, rc) : -0.1) + Math.sin(t * 1.1 + a.s) * 0.14 + sw * 0.12 * A; rz = a.s * (0.06 + ps.splay[side]); ex = (live ? lerp(-0.95, -0.25, rc) : -0.2) + Math.sin(t * 1.7 + a.s * 2) * 0.15; }
      else if (ty === 'runner') { rx = sw * 0.9 * A * (1 - dm) - 0.2; ex = -1.1 + dm * 0.8; }
      else { rx = sw * 0.4 * A - 0.25; rz = a.s * 0.4; ex = -0.5; }
      if (this.atk > 0) { // ein Arm holt weit aus und schlägt durch, der andere greift nach
        const main = a.s === this.atkS, q = main ? 1 : 0.6, m = (wu + st) * q;
        rx = rx * (1 - m) + ((main ? -2.75 : -1.5) * wu + (main ? -0.55 : -1.1) * st) * q; ex = ex * (1 - m) + ((main ? -1.3 : -0.6) * wu - 0.15 * st) * q; rz = rz * (1 - m) + a.s * (main ? 0.3 * wu - 0.45 * st : 0.15 * m);
      }
      if (wind) { rx = -0.4; rz = a.s * 0.9; }
      if (charge) { rx = -1.3; rz = a.s * 0.5; }
      const rate = this.atk > 0 ? 20 : 14; a.shd.rotation.x = damp(a.shd.rotation.x, rx, rate, dt); a.shd.rotation.z = damp(a.shd.rotation.z, rz, 10, dt); a.el.rotation.x = damp(a.el.rotation.x, ex, rate * 0.7, dt);
    }
    if (this.pust.length) { pustMat.emissiveIntensity = 2.4 + Math.sin(G.time * 4) * 1.2; }
  }

  // Kriechen: Der Körper liegt bäuchlings, die Arme greifen abwechselnd nach vorn und ziehen ihn nach, die Beine schleifen.
  animateCrawl(dt, fwd) {
    const F = this.fl, t = G.time + this.ph, ps = this.pose, a = this.atk, st = a > 0 ? Math.sin(Math.min(a, 1) * Math.PI) : 0, live = this.active ? 1 : 0;
    this.walk += clamp(fwd, -0.2, 0.2) / 0.62 * TAU; const w = this.walk;
    { const si = Math.floor(w / Math.PI); if (si !== this.si) { if (this.si !== undefined && this.root.visible) FX.dust(this.pos.x, this.pos.z, 0.3); this.si = si; } } // Kriechen: der Körper schleift durch den Staub
    this.hipY = damp(this.hipY, 0.15, 7, dt); this.hips.position.set(0, this.hipY, 0);
    this.hips.rotation.x = damp(this.hips.rotation.x, 1.32, 7, dt); this.hips.rotation.y = Math.sin(w) * 0.16; this.hips.rotation.z = damp(this.hips.rotation.z, 0, 6, dt);
    this.leanS = damp(this.leanS, -0.36 - 0.22 * live + st * 0.25 + Math.sin(w * 2) * 0.05, 8, dt); this.torso.rotation.x = this.leanS + F.p * 0.5; this.torso.rotation.y = Math.sin(w) * 0.28 + F.t; this.torso.rotation.z = F.r + ps.tilt * 0.5;
    this.neckS = damp(this.neckS, -0.55 - 0.3 * live - st * 0.2 + Math.sin(t * 1.3) * 0.08, 6, dt); this.neck.rotation.x = this.neckS + F.h; this.neck.rotation.z = ps.head * 0.6 + Math.sin(t * 0.7) * 0.12; this.neck.rotation.y = damp(this.neck.rotation.y, -this.torso.rotation.y * 0.7, 6, dt);
    for (let i = 0; i < 2; i++) { const l = this.legs[i]; l.lg.rotation.x = damp(l.lg.rotation.x, 0.22 + Math.sin(w + i * 2.1) * 0.07, 8, dt); l.lg.rotation.z = damp(l.lg.rotation.z, l.s * 0.12, 6, dt); l.kn.rotation.x = damp(l.kn.rotation.x, 0.08, 8, dt); l.foot.rotation.x = damp(l.foot.rotation.x, 0.7, 8, dt); }
    for (const arm of this.arms) {
      if (arm.extra) continue; const ph = w + (arm.s > 0 ? 0 : Math.PI), r = 0.5 + 0.5 * Math.sin(ph), main = a > 0 && arm.s === this.atkS;
      let rx = lerp(-1.2, -2.35, r), ex = lerp(-1.3, -0.15, r), rz = arm.s * 0.28; if (main) { rx = lerp(rx, -2.7 + st * 1.4, 0.9); ex = lerp(ex, -0.2, 0.9); }
      arm.shd.rotation.x = damp(arm.shd.rotation.x, rx, 12, dt); arm.shd.rotation.z = damp(arm.shd.rotation.z, rz, 10, dt); arm.el.rotation.x = damp(arm.el.rotation.x, ex, 12, dt);
    }
  }

  // Tod: erst geben die Knie nach, dann kippt der Körper mit zunehmendem Tempo, federt kurz nach und bleibt schlaff liegen.
  updateDead(dt) {
    const D = this.dp, dir = this.dieDir, sc = this.T.scale, F = this.fl, h = Math.min(dt, 0.033);
    for (const k of SPR) { const v = k + 'v'; F[v] += (-F[k] * 95 - F[v] * 9) * h; F[k] += F[v] * h; }
    { const mo = this.mo, o = mo && mo.o; // aufgenommener Sturz: läuft einmal durch, zieht zum Aufschlag an die Stelle des Gerüsts und gibt am Boden weich an dessen Ruhelage ab
      if (o && o.kind === 'die') { const c = mocapClip(o.c); o.t += dt / c.d; o.pull = smooth(0, c.ev, o.t); o.w = o.t < 1.05 ? damp(o.w, 1, 16, dt) : damp(o.w, 0, 3, dt); if (o.t > 1.05 && o.w < 0.01) mo.o = null; }
      else if (o) mo.o = null; }
    if (this.dieT < 1) this.dieT = Math.min(1, this.dieT + dt / this.dieDur); else this.settle += dt;
    if (this.crawl && this.settle < 1.5) { // ein Kriecher sackt nur noch zusammen
      const D2 = this.dp; this.hipY = damp(this.hipY, 0.11, 6, dt); this.hips.position.y = this.hipY; this.hips.rotation.x = damp(this.hips.rotation.x, 1.5, 6, dt); this.hips.rotation.y = damp(this.hips.rotation.y, D2.ty * 0.4, 4, dt);
      this.leanS = damp(this.leanS, 0.04, 7, dt); this.torso.rotation.x = this.leanS + F.p * 0.4; this.torso.rotation.y = damp(this.torso.rotation.y, D2.ty, 5, dt); this.neckS = damp(this.neckS, 0.25, 7, dt); this.neck.rotation.x = this.neckS + F.h; this.neck.rotation.y = damp(this.neck.rotation.y, D2.ny, 5, dt);
      for (const a of this.arms) { if (a.extra) continue; const j = a.s > 0 ? 1 : 0; a.shd.rotation.x = damp(a.shd.rotation.x, j ? -2.5 : -0.7, 6, dt); a.shd.rotation.z = damp(a.shd.rotation.z, a.s * D2.az[j], 6, dt); a.el.rotation.x = damp(a.el.rotation.x, -0.5, 6, dt); }
      if (this.dieT >= 1 && !this.landed) { this.landed = true; if (this.root.visible) { FX.pool(this.pos.x + Math.sin(this.yaw) * 0.45, this.pos.z + Math.cos(this.yaw) * 0.45, 1.1 * sc); Audio.impact(this.pos, 'flesh'); } }
    } else if (this.settle < 1.5) {
      const tau = this.dieT, dk = this.dk || 'fall', tt = G.time * 1 + this.ph; let b = smooth(0, 0.5, tau), g0 = smooth(0.15, 1, tau), low = 0.52, spin = 0, wob = 0, out = 0, tuck = 0;
      if (dk === 'crumple') { b = smooth(0, 0.42, tau); low = 0.27; g0 = smooth(0.34, 1, tau); }                                               // sackt in sich zusammen
      else if (dk === 'knees') { b = smooth(0, 0.28, tau); low = 0.34; g0 = smooth(0.56, 1, tau); wob = Math.sin(Math.PI * smooth(0.2, 0.62, tau)) * 0.45; } // fällt auf die Knie, schwankt, kippt
      else if (dk === 'spin') { spin = this.dsp * 6.283 * smooth(0, 0.78, tau); g0 = smooth(0.38, 1, tau); out = Math.sin(Math.PI * smooth(0, 0.85, tau)); }   // dreht sich mit ausgebreiteten Armen und fällt aus der Drehung
      else if (dk === 'stagger') { g0 = smooth(0.5, 1, tau); b = smooth(0.42, 0.85, tau); wob = 1 - smooth(0.35, 0.6, tau); out = wob * 0.55;      // taumelt vom Treffer weg, bevor die Beine nachgeben
        if (tau < 0.5) { const v = 1.7 * (1 - tau / 0.5) * sc, nx = this.pos.x + this.kdx * v * dt, nz = this.pos.z + this.kdz * v * dt; if (!G.level.circleSolid(nx, nz, 0.32)) { this.pos.x = nx; this.pos.z = nz; } } }
      else if (dk === 'flip') { tuck = Math.sin(Math.PI * tau); out = tuck * 0.7; }                                                           // der Treffer reißt ihn in einen Überschlag
      const g = g0 * g0, rest = smooth(0.55, 1, tau), bnc = this.settle > 0 ? Math.exp(-this.settle * 8) * Math.abs(Math.sin(this.settle * 13)) : 0;
      this.hipY = lerp(this.h0, low * this.LM / LMAX + this.AK - ANK, b); this.hips.position.set(damp(this.hips.position.x, 0, 6, dt), this.hipY, dir < 0 ? -0.1 * b : 0); this.hips.rotation.y = damp(this.hips.rotation.y, 0, 6, dt);
      for (let i = 0; i < 2; i++) {
        const l = this.legs[i]; legIK(i ? 0.1 : -0.08, this.hipY - this.AK, IK, this.LA, this.LB);
        const up = dir < 0 && l.s === D.up, rl = dir > 0 ? D.lg[i] : up ? -0.75 : -0.05, rk = dir > 0 ? D.kn[i] : up ? 1.3 : 0.1;
        const sw = dk === 'stagger' ? wob * Math.sin(tt * 13 + i * Math.PI) : 0;
        l.lg.rotation.x = damp(l.lg.rotation.x, lerp(lerp(IK[0], rl, rest), -1.25, tuck) + sw * 0.55, 12, dt); l.kn.rotation.x = damp(l.kn.rotation.x, lerp(lerp(IK[1], rk, rest), 1.7, tuck) + Math.max(0, sw) * 0.5, 12, dt);
        l.foot.rotation.x = damp(l.foot.rotation.x, lerp(-(IK[0] + IK[1]), 0.5, rest), 10, dt); l.lg.rotation.z = damp(l.lg.rotation.z, l.s * D.sp[i] * rest, 6, dt);
      }
      this.root.rotation.y = this.yaw + spin;
      if (dk === 'flip') { // Überschlag um die Körpermitte: die Mitte folgt einer Wurfbahn, der Körper dreht sich eineinviertel Mal und landet flach
        const e = smooth(0.02, 0.96, tau), th = dir * ((Math.PI / 2 + 6.283) * e - bnc * 0.07), c = 0.9 * sc, off = c * dir * e - c * Math.sin(th) + dir * this.dtr * e;
        this.root.rotation.x = th; this.root.rotation.z = D.roll * e; this.pos.x = this.bx + Math.sin(this.yaw) * off; this.pos.z = this.bz + Math.cos(this.yaw) * off;
        this.pos.y = Math.max(0, lerp(c, 0.14 * sc, e) + this.dhop * 4 * tau * (1 - tau) - c * Math.cos(th)) + bnc * 0.03 * sc; }
      else { this.root.rotation.x = dir * (g * Math.PI / 2 - bnc * 0.07) + wob * Math.sin(tt * 5) * 0.12 * (dk === 'knees' ? 1 : 0.6); this.root.rotation.z = D.roll * g + wob * Math.sin(tt * 3.7) * 0.1; this.pos.y = (g * 0.14 + bnc * 0.03) * sc; }
      this.leanS = damp(this.leanS, lerp(dir > 0 ? 0.45 : -0.25, D.tx, rest), 8, dt); this.torso.rotation.x = this.leanS + F.p;
      this.torso.rotation.y = damp(this.torso.rotation.y, D.ty * rest + wob * Math.sin(tt * 6) * 0.3, 6, dt); this.torso.rotation.z = damp(this.torso.rotation.z, D.tz * rest + wob * Math.sin(tt * 8) * 0.3, 6, dt);
      this.neckS = damp(this.neckS, lerp(0.5, dir > 0 ? -0.15 : -0.1, rest), 7, dt); this.neck.rotation.x = this.neckS + F.h;
      this.neck.rotation.y = damp(this.neck.rotation.y, D.ny * rest, 6, dt); this.neck.rotation.z = damp(this.neck.rotation.z, D.nz * (0.4 + 0.6 * rest), 6, dt);
      for (let i = 0; i < this.arms.length; i++) { const a = this.arms[i]; if (a.extra) continue; const j = a.s > 0 ? 1 : 0;
        a.shd.rotation.x = damp(a.shd.rotation.x, lerp(lerp(-0.9, D.ax[j], rest), -0.35, out) + wob * Math.sin(tt * 11 + j * 2.1) * 0.7, 8, dt); a.shd.rotation.z = damp(a.shd.rotation.z, a.s * lerp(lerp(0.6, D.az[j], rest), 1.45, out), 8, dt); a.el.rotation.x = damp(a.el.rotation.x, lerp(lerp(-0.6, D.ae[j], rest), -0.15, out), 8, dt); }
      if (tau >= 1 && !this.landed) { // Aufschlag
        this.landed = true; const big = this.type === 'brute' || this.type === 'boss';
        if (this.root.visible) { const o = dir * sc * 0.9; FX.pool(this.pos.x + Math.sin(this.yaw) * o, this.pos.z + Math.cos(this.yaw) * o, 1.2 * sc + (this.headless ? 0.5 : 0)); Audio.impact(this.pos, 'flesh'); Audio.step(G.level.theme.step, true); FX.dustRing(this.pos.x + Math.sin(this.yaw) * o * 0.6, this.pos.z + Math.cos(this.yaw) * o * 0.6, big ? 1.5 : 0.6); // der Körper schlägt auf
          if (big) G.shake = Math.max(G.shake, clamp(0.5 - Math.hypot(this.pos.x - G.player.pos.x, this.pos.z - G.player.pos.z) / 20, 0, 0.4)); }
      }
    }
    if (this.fountain > 0) { this.fountain -= dt; const g0 = smooth(0.15, 1, this.dieT), g = g0 * g0, o = dir * g * this.headY; V.set(this.pos.x + Math.sin(this.yaw) * o, Math.max(0.2, this.headY * (1 - g) * (this.hipY / 0.92) - 0.1), this.pos.z + Math.cos(this.yaw) * o); FX.spray(V, 2); }
    this.corpseT += dt;
    if (this.corpseT > this.ttl) { this.pos.y -= dt * 0.25; if (this.corpseT > this.ttl + 2) return true; }
    return false;
  }
}

function spit(e, ang, dist) {
  const m = new THREE.Mesh(lib().acid, acidMat); e.headPos(m.position); G.scene.add(m);
  const sp = 12, t = clamp(dist / sp, 0.2, 1.6), vy = (1.25 - m.position.y) / t + 0.5 * 9 * t;
  G.projectiles.push({ m, v: new THREE.Vector3(Math.sin(ang) * sp, vy, Math.cos(ang) * sp), life: 4, dmg: e.T.spit * G.diff.dmg });
}

const tmpHits = [];
export const En = {
  TYPES,
  spawn(type, x, z, o = {}) { const e = new Enemy(type, x, z, o.active, o.skin); G.enemies.push(e); return e; },
  clear() { for (const e of G.enemies) G.scene.remove(e.root); G.enemies.length = 0; for (const o of dropped) G.scene.remove(o); dropped.length = 0; for (const p of G.projectiles) G.scene.remove(p.m); G.projectiles.length = 0; },
  alive() { let n = 0; for (const e of G.enemies) if (!e.dead) n++; return n; },

  // Strahl gegen alle lebenden Gegner; liefert Treffer nach Entfernung sortiert
  ray(o, d, max) {
    tmpHits.length = 0; const a = d.x * d.x + d.z * d.z;
    for (const e of G.enemies) {
      if (e.dead) continue; const s = e.T.scale; let best = max, zone = null;
      e.headPos(V); const hr = 0.165 * s * (e.type === 'boss' || e.type === 'brute' ? 0.95 : 1.05);
      { const ox = o.x - V.x, oy = o.y - V.y, oz = o.z - V.z, b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - hr * hr, disc = b * b - c; if (disc >= 0) { const t = -b - Math.sqrt(disc); if (t > 0 && t < best) { best = t; zone = 'head'; } } }
      if (a > 1e-8) {
        const cr = e.crawl, br = (e.type === 'brute' || e.type === 'boss' ? 0.42 : cr ? 0.46 : 0.3) * s, cx = e.pos.x + Math.sin(e.yaw) * e.headF * 0.4, cz = e.pos.z + Math.cos(e.yaw) * e.headF * 0.4;
        const ox = o.x - cx, oz = o.z - cz, b = ox * d.x + oz * d.z, c = ox * ox + oz * oz - br * br, disc = b * b - a * c;
        if (disc >= 0) { const t = (-b - Math.sqrt(disc)) / a, y = o.y + d.y * t; if (t > 0 && t < best && y > 0 && y < (cr ? 0.5 * s : e.headY - 0.08 * s)) { best = t; zone = cr ? 'body' : y < 0.85 * s ? 'leg' : (e.type === 'boss' && y > 1.25 * s ? 'weak' : 'body'); } }
      }
      if (zone) tmpHits.push({ e, t: best, zone });
    }
    return tmpHits.sort((p, q) => p.t - q.t);
  },

  damage(e, dmg, zone, dir, point, src) {
    if (src === 'shotgun') { // Kugeln derselben Ladung zählen; was eine volle Ladung anrichtet, entscheidet sich im nächsten Bild (overkill)
      if (e.pelF !== G.time) { e.pelF = G.time; e.pelA = 0; e.pelR = Math.random(); } e.pelA++;
      e.over = { x: dir.x, z: dir.z, near: Math.hypot(e.pos.x - G.player.pos.x, e.pos.z - G.player.pos.z) };
    }
    if (e.dead) return false; const T = e.T, big = e.type === 'brute' || e.type === 'boss', sc = T.scale, heavy = src === 'shotgun' || src === 'magnum' || src === 'rifle';
    const sy = Math.sin(e.yaw), cy = Math.cos(e.yaw), lxr = ((point.x - e.pos.x) * cy - (point.z - e.pos.z) * sy) / (0.2 * sc);
    // Arm oder Bein getroffen? Gliedmaßen halten nur begrenzt viel aus und reißen dann ab, auch am lebenden Körper.
    let limb = null, isArm = false;
    if (!big && e.root.visible && !e.crawl && src !== 'explosion') {
      if (zone === 'leg') limb = e.legs.find(l => !l.cut && (l.s > 0) === (lxr > 0)) || e.legs.find(l => !l.cut) || null;
      else if (zone === 'body' && Math.abs(lxr) > 0.78 && point.y > 0.82 * sc && point.y < 1.5 * sc) { limb = e.arms.find(a => !a.extra && !a.lost && (a.s > 0) === (lxr > 0)) || null; isArm = !!limb; }
    }
    const mult = zone === 'head' ? T.head : zone === 'leg' ? 0.75 : zone === 'weak' ? 1.7 : isArm ? 0.6 : 1, total = dmg * mult;
    e.hp -= total; if (!e.active) e.activate(true);
    if (e.hole) e.hole.G.value = Math.min(1, e.hole.G.value + Math.min(total, 120) / e.maxHp * 0.8); // je schwerer verletzt, desto blutiger der ganze Körper
    e.stag = Math.max(e.stag, clamp(total / (T.hp * (big ? 1.5 : 0.35)), 0, zone === 'leg' ? 0.6 : 0.45)); const kb = clamp(total / 40, 0, 3.5) * (big ? 0.15 : 1); e.kx += dir.x * kb; e.kz += dir.z * kb;
    { // Der Körper gibt dem Treffer nach: Rumpf schlägt zurück und verdreht sich um die getroffene Seite, der Kopf schnappt, das Bein knickt ein
      const f = dir.x * sy + dir.z * cy, sd = dir.x * cy - dir.z * sy, lx = clamp(lxr, -1, 1), pw = clamp(total / (T.hp * (big ? 1.2 : 0.3)), 0.25, 1.6) * (big ? 0.5 : 1), F = e.fl;
      F.pv += f * pw * 4.4; F.tv += -lx * f * pw * 5; F.rv += -sd * pw * 2.4; F.hv += f * pw * (zone === 'head' ? 7 : 2.5); if (zone === 'leg') F.kv += pw * 1.8;
    }
    if (src !== 'explosion') {
      const W = WOUND[src];
      V2.set(-dir.x, 0.3, -dir.z); FX.blood(point, V2, zone === 'head' ? 22 : 15, 1.0); if (Math.random() < 0.85) FX.wallSplat(point, dir); Audio.impact(point, 'flesh');
      // Jedes Geschoss tritt hinten wieder aus: Blut spritzt in Schussrichtung, und es reißt Fleisch heraus, das hinter dem Körper davonfliegt (schwere Kaliber öfter und mehr)
      if (W && e.root.visible) { V.copy(point).addScaledVector(dir, 0.3); V2.set(dir.x, 0.15, dir.z); if (src !== 'shotgun') FX.blood(V, V2, heavy ? 14 : 9, 1.3);
        if (Math.random() < W[4]) FX.gibs(V, src === 'magnum' ? 3 : src === 'rifle' ? 2 : 1, 2.8, dir, 0.55); }
    }
    // Schwere Kaliber schlagen durch: ein Loch im Rumpf, durch das man hindurchsieht. Schrot erst, wenn mehrere Kugeln derselben Ladung sitzen.
    let holed = false;
    if (zone === 'body' && e.root.visible) {
      const addHole = (e, p, d, r) => (e.sk ? skinWound(e, p, d, 'body', r, true) : holeIn(e, p, d, r));
      const W = WOUND[src]; // auch kleine Kaliber schlagen manchmal glatt durch; trifft ein weiterer Schuss dieselbe Stelle, reißt das Loch weiter auf
      if (W && src !== 'shotgun') holed = Math.random() < W[2] && addHole(e, point, dir, W[3]);
      else if (src === 'shotgun') { if (e.pelT !== G.time) { e.pelT = G.time; e.pelN = 0; } if (++e.pelN === 3) holed = addHole(e, point, dir, 0.098); }
      if (holed) { V.copy(point).addScaledVector(dir, 0.4); V2.set(dir.x, 0.12, dir.z); FX.blood(V, V2, 18, 1.5); FX.wallSplat(point, dir); Audio.splat(point); }
    }
    if (src !== 'explosion' && src !== 'knife' && !holed) this.wound(e, point, zone, src, dir);
    if (zone === 'weak') FX.ember(point);
    if (limb) { limb.dmg = (limb.dmg || 0) + dmg * (LIMBW[src] || 1); if (limb.dmg >= (isArm ? e.armHp : e.legHp)) this.dismember(e, limb, isArm, dir, src, e.hp <= 0); }
    if (e.type === 'boss') G.ui.bossHp(clamp(e.hp / e.maxHp, 0, 1));
    // Getroffen: jeder Treffer ist zu hören. Schwere Treffer (großes Kaliber, Schrot, Kopf) lassen aufschreien, leichte stöhnen oder kurz aufjaulen;
    // Koloss und Endgegnerin knurren oder brüllen. Der Laut setzt einen Augenblick nach dem Schuss ein, damit der Knall ihn nicht verdeckt.
    if (e.hp > 0 && src !== 'doom' && G.time - (e.painAt || -9) > (e.painGap || 0.45)) {
      const big = e.type === 'brute' || e.type === 'boss', hard = dmg >= 30 || zone === 'head' || src === 'shotgun' || src === 'magnum', kind = big ? (hard && Math.random() < 0.5 ? 'roar' : 'growl') : hard ? 'scream' : Math.random() < 0.65 ? 'pain' : 'groan';
      e.painAt = G.time; e.painGap = big ? 1.0 : hard ? 0.7 : 0.45; Audio.voice(e.pos, kind, 0.07);
    }
    if (e.hp <= 0) {
      if (e.doom > 0) { if (G.time === e.doomAt && src === e.doomSrc) return false; this.kill(e, zone, dir, point, src, total); return true; } // schon tödlich getroffen: der nächste Treffer wirft ihn um
      // Tödlicher Rumpftreffer mit schwerem Kaliber: Er taumelt noch ein, zwei Schritte, bevor er zusammenbricht.
      if (zone === 'body' && e.type !== 'boss' && e.root.visible && !e.crawl && (src === 'magnum' || src === 'shotgun' || (src === 'rifle' && e.hole.n > 0))) {
        e.doom = e.doom0 = rand(0.8, 1.25) * (e.type === 'runner' ? 0.6 : 1); e.doomAt = G.time; e.doomSrc = src; e.atk = 0; e.state = 'chase'; Audio.voice(e.pos, 'die'); return true;
      }
      this.kill(e, zone, dir, point, src, total); return true;
    }
    return false;
  },
  kill(e, zone, dir, point, src, total) {
    e.dead = true; e.dieT = 0; e.corpseT = 0; e.ttl = 16; e.atk = 0; e.blob.visible = false; e.settle = 0; e.landed = false; e.h0 = e.hipY;
    e.dieDur = (zone === 'head' ? 0.8 : rand(0.95, 1.2)) * (e.type === 'brute' || e.type === 'boss' ? 1.3 : 1);
    this.dropWeapon(e);
    const fwd = dir.x * Math.sin(e.yaw) + dir.z * Math.cos(e.yaw); e.dieDir = fwd > 0 ? 1 : -1;
    { // Ruhelage: jede Leiche liegt anders
      const face = e.dieDir > 0, r2 = (a, b) => [rand(a, b), rand(a, b)];
      e.dp = { roll: rand(-0.5, 0.5), tx: rand(-0.12, 0.12), ty: rand(-0.3, 0.3), tz: rand(-0.2, 0.2), nz: rand(-0.4, 0.4), ny: pick([-1, 1]) * rand(0.5, 0.95), up: pick([-1, 1]), lg: r2(-0.06, 0.08), kn: r2(0.05, 0.25), sp: r2(0.02, 0.3),
        ax: face ? r2(-2.6, -0.4) : r2(0, 0.15), az: face ? r2(0.2, 0.8) : r2(0.4, 1.3), ae: face ? r2(-1.3, -0.1) : r2(-0.2, 0) };
    }
    const S = G.stats; S.kills++; if (zone === 'head') S.headshots++;
    const gib = zone === 'gib' || src === 'explosion' || e.type === 'boss' || (src === 'shotgun' && total > 110 && e.type !== 'brute'), sc = e.T.scale, heavy = src === 'shotgun' || src === 'magnum' || src === 'rifle';
    const near = Math.hypot(e.pos.x - G.player.pos.x, e.pos.z - G.player.pos.z), col = CLOTH[e.sk ? e.sk.name : 'none'] || CLOTH.none;
    { // Todesart: zusammensacken, auf die Knie fallen, sich um die eigene Achse drehen, rückwärts taumeln oder vom Treffer in einen Salto gerissen werden
      const big = e.type === 'brute' || e.type === 'boss', hv = src === 'shotgun' || src === 'magnum', dl = Math.hypot(dir.x, dir.z) || 1;
      e.kdx = dir.x / dl; e.kdz = dir.z / dl; e.bx = e.pos.x; e.bz = e.pos.z; e.dsp = pick([-1, 1]) * pick([1, 1, 2]); e.dtr = 0; e.dhop = 0;
      e.dk = e.crawl || gib || zone === 'torso' ? 'fall' : big ? pick(['fall', 'knees', 'stagger']) : hv && near < 12 && Math.random() < 0.55 ? 'flip' : zone === 'head' ? pick(['crumple', 'knees', 'spin', 'fall']) : pick(['spin', 'stagger', 'knees', 'crumple', 'fall', src === 'rifle' ? 'flip' : 'spin']);
      if (e.dk === 'flip') { const L = G.level, fx = Math.sin(e.yaw) * e.dieDir, fz = Math.cos(e.yaw) * e.dieDir, tr = rand(0.8, 1.6); e.dieDur = rand(1.0, 1.15); e.dhop = rand(0.5, 0.9) * sc;
        if (!L.circleSolid(e.bx + fx * (tr + 0.9 * sc), e.bz + fz * (tr + 0.9 * sc), 0.3) && !L.circleSolid(e.bx + fx * tr * 0.5, e.bz + fz * tr * 0.5, 0.3)) e.dtr = tr; }
      if (e.mo) e.mo.o = null;
      // Aufgenommener Sturz nach hinten (die Füße fliegen nach vorn weg) statt des berechneten: das Gerüst fällt darunter schlicht um und übernimmt am Boden
      if (e.mo && e.sk && !globalThis.__noMocap && !e.crawl && !gib && zone !== 'torso' && !big && e.dk !== 'flip' && e.dieDir < 0 && Math.random() < (globalThis.__mocapFall === undefined ? 0.45 : globalThis.__mocapFall)) {
        const id = 'fl_b', c = mocapClip(id); e.dk = 'fall'; e.dkm = id; e.dieDur = Math.max(0.45, c.d * c.ev); e.mo.o = { kind: 'die', c: id, up: 0, t: 0, w: 0, pull: 0, mir: Math.random() < 0.5 }; }
      else e.dkm = null;
      if (e.dk === 'flip') {} else if (e.dk !== 'fall') e.dieDur = (e.dk === 'crumple' ? rand(0.9, 1.1) : e.dk === 'knees' ? rand(1.5, 1.8) : e.dk === 'spin' ? rand(1.25, 1.5) : rand(1.6, 1.9)) * (big ? 1.2 : 1);
    }
    if (gib) this.burst(e, dir);
    else if (zone === 'torso') { e.dieDur = 0.85; this.tear(e, dir); }
    else if (zone === 'head') {
      e.headPos(V); e.headless = true; e.head.visible = false;
      if (e.sk && !heavy && src !== 'knife' && Math.random() < 0.55) { skinCut(e, 'skull', 0, null, V); FX.gibs(V, 4, 3.6, dir, 0.6); e.fountain = 0.8; } // nur die Schädeldecke fliegt weg
      else if (src === 'knife' && Math.random() < 0.65) { if (e.sk) skinCut(e, 'head', 0); else e.stump.visible = true; FX.limb('head', V, dir, col[0], sc, 3.5); FX.gibs(V, 2, 3, dir, 0.6); e.fountain = 1.7; } // der Kopf fliegt ab
      else { if (e.sk) skinCut(e, 'head', 0); else e.stump.visible = true; FX.gibs(V, heavy ? 10 : 7, 4.2, dir, 0.85); e.fountain = 1.4; } // der Kopf zerplatzt
      FX.blood(V, { x: dir.x, y: 0.6, z: dir.z }, 32, 1.4); FX.wallSplat(V, dir, 5); Audio.headshot(); if (src !== 'doom') Audio.voice(e.pos, 'gurgle'); if (near < 2.2) G.ui.splat(2);
    }
    else {
      if (src !== 'doom') Audio.voice(e.pos, 'die');
      // Schwere Kaliber reißen Gliedmaßen ab
      if (heavy && e.type !== 'brute' && Math.random() < (src === 'rifle' ? 0.35 : 0.75)) {
        if (zone === 'leg') { const l = pick(e.legs.filter(l => !l.cut)); if (l) this.dismember(e, l, false, dir, src, true); }
        else { const a = pick(e.arms.filter(a => !a.extra && !a.lost)); if (a) this.dismember(e, a, true, dir, src, true); }
      }
    }
    if (e.type === 'boss') { G.level.bossAlive = false; G.ui.boss(false); G.level.trigger('boss:dead'); G.shake = 1.2; Audio.explosion(e.pos); Audio.voice(e.pos, 'boss'); for (const o of G.enemies) if (!o.dead && o !== e) this.damage(o, 9999, 'body', dir, o.pos, 'explosion'); G.ui.toast('Probandin Null ist tot', 'key'); }
    else if (Math.random() < G.diff.drop + (e.type === 'brute' ? 0.5 : 0)) G.level.drop(e.pos.x, e.pos.z, e.type === 'brute');
    let dead = 0; for (const o of G.enemies) if (o.dead) dead++; if (dead > G.q.corpses) { const o = G.enemies.find(o => o.dead && o.corpseT < o.ttl && o !== e); if (o) o.ttl = o.corpseT; }
  },
  // Volle Schrotladung: aus nächster Nähe zerplatzt der Körper, etwas weiter weg reißt der Oberkörper ab
  overkill(e, o) {
    if (!e.root.visible || e.type === 'brute' || e.type === 'boss' || !(e.dead || e.doom > 0)) return; const dir = { x: o.x, y: 0, z: o.z };
    if (e.pelA >= 7 && o.near < 2.8) { if (e.dead) this.burst(e, dir); else this.kill(e, 'gib', dir, e.pos, 'shotgun', 0); }
    else if (e.pelA >= 5 && o.near < 5.5 && e.sk && !e.crawl && !e.torn && !e.landed && e.pelR < 0.7) { if (e.dead) this.tear(e, dir); else this.kill(e, 'torso', dir, e.pos, 'shotgun', 0); }
  },
  // Der Körper zerplatzt: Glieder und Fleisch fliegen, übrig bleibt eine Lache
  burst(e, dir) {
    if (e.mo) e.mo.o = null;
    const boss = e.type === 'boss', near = Math.hypot(e.pos.x - G.player.pos.x, e.pos.z - G.player.pos.z);
    if (!boss && e.root.visible) this.scatter(e, dir, 5.5);
    V.set(e.pos.x, (e.crawl ? 0.3 : e.headY * 0.6), e.pos.z); FX.gibs(V, boss ? 34 : 20, boss ? 9 : 6.5, null, 1.15); if (near < 3) G.ui.splat(5);
    FX.blood(V, UP, 40, 1.6); FX.pool(e.pos.x, e.pos.z, 2.2 * e.T.scale); Audio.headshot(); Audio.splat(e.pos);
    for (let i = 0; i < 4; i++) FX.decal('blood' + (1 + i % 3), e.pos.x + rand(-1.6, 1.6), 0.01, e.pos.z + rand(-1.6, 1.6), 0, 1, 0, rand(0.6, 1.5));
    e.root.visible = false; e.ttl = 0;
  },
  // Der Oberkörper wird weggerissen: Becken und Beine stehen noch einen Augenblick
  tear(e, dir) {
    if (e.mo) e.mo.o = null;
    const sc = e.T.scale, col = CLOTH[e.sk ? e.sk.name : 'none'] || CLOTH.none, had = !e.headless; if (had) e.headPos(V3);
    const st = skinCut(e, 'torso', 0, null, V); e.torn = true; e.headless = true; e.head.visible = false; e.fountain = 0;
    for (const b of e.bleed) if (b.up) b.o.visible = false;
    if (had) FX.limb('head', V3, dir, col[0], sc, 5);
    for (const a of e.arms) { if (a.extra || a.lost) continue; a.lost = true; V3.set(V.x + Math.cos(e.yaw) * a.s * 0.25 * sc, V.y, V.z - Math.sin(e.yaw) * a.s * 0.25 * sc); FX.limb('armU', V3, dir, col[0], sc, 5); }
    FX.gibs(V, 14, 5.5, dir, 1.2); FX.blood(V, { x: dir.x, y: 0.5, z: dir.z }, 46, 1.8); for (let i = 0; i < 3; i++) FX.wallSplat(V, dir, 6);
    e.bleed.push({ o: st, t: 0 }); Audio.headshot(); Audio.splat(e.pos); G.shake = Math.max(G.shake, 0.25); if (Math.hypot(e.pos.x - G.player.pos.x, e.pos.z - G.player.pos.z) < 3.2) G.ui.splat(4);
  },
  dropWeapon(e) { // die Waffe fällt aus der Hand und bleibt liegen
    if (!e.weapon) return; const o = e.weapon.obj; e.weapon = null; G.scene.attach(o); o.position.y = 0.03 * o.scale.y; o.position.x += rand(-0.3, 0.3); o.position.z += rand(-0.3, 0.3); o.rotation.set(0, rand(6.28), Math.PI / 2); o.scale.setScalar(Math.abs(o.scale.y));
    dropped.push(o); if (dropped.length > 24) G.scene.remove(dropped.shift()); Audio.impact(o.position, 'metal'); e.reach = e.T.reach; e.wdmg = 1;
  },
  // Ein Arm oder Bein reißt ab und fliegt davon. Lebt der Gegner noch, kämpft er verstümmelt weiter: ohne Bein kriecht er.
  dismember(e, limb, isArm, dir, src, dying) {
    const sc = e.T.scale, hv = src === 'shotgun' || src === 'magnum', col = CLOTH[e.sk ? e.sk.name : 'none'] || CLOTH.none; let st, lv;
    e.root.updateWorldMatrix(true, true);
    if (isArm) {
      lv = hv ? pick(['shoulder', 'elbow']) : src === 'knife' ? pick(['elbow', 'hand']) : Math.random() < 0.6 ? 'elbow' : 'hand'; limb.lost = true;
      if (e.weapon && e.weapon.arm === limb) this.dropWeapon(e);
      if (e.sk) st = skinCut(e, 'arm', limb.s, lv, V3); else { limb.el.getWorldPosition(V3); limb.el.visible = false; st = sever(limb.shd, -0.31, limb.k * 0.9); }
      FX.limb(lv === 'shoulder' ? 'armU' : 'arm', V3, dir, col[0], sc * (lv === 'hand' ? 0.6 : 1));
      if (!dying && e.arms.every(a => a.extra || a.lost)) { e.wdmg = 0.6; e.reach = e.T.reach - 0.2; } // ohne Arme bleibt nur der Biss
    } else {
      lv = hv && Math.random() < 0.4 ? 'hip' : 'knee'; limb.cut = true;
      if (e.sk) st = skinCut(e, 'leg', limb.s, lv, V3); else { limb.kn.getWorldPosition(V3); st = sever(limb.lg, -0.47, e.lk); }
      limb.kn.visible = false; FX.limb(lv === 'hip' ? 'legU' : 'leg', V3, dir, col[1], sc);
      if (!dying && !e.crawl) { e.crawl = true; e.crawlT = 0; e.atk = 0; e.doom = 0; if (e.state !== 'spit') e.state = 'chase'; e.reach = e.T.reach + 0.25; e.wdmg *= 0.75; e.headY = 0.38 * sc; e.headF = 0.75 * sc; e.kx += dir.x * 1.2; e.kz += dir.z * 1.2; G.stats.crippled = (G.stats.crippled || 0) + 1; }
    }
    FX.gibs(V3, hv ? 5 : 3, 3.4, dir, 0.7); FX.blood(V3, dir, 28, 1.4); FX.wallSplat(V3, dir, 5); Audio.splat(V3); Audio.impact(V3, 'flesh');
    if (st) e.bleed.push({ o: st, t: 0, up: isArm });
    if (!dying) { e.stag = Math.max(e.stag, 0.5); Audio.voice(e.pos, e.type === 'runner' ? 'shriek' : 'alert'); }
    if (Math.hypot(e.pos.x - G.player.pos.x, e.pos.z - G.player.pos.z) < 2.2) G.ui.splat(2);
  },
  // Zerfetzt: Kopf, Arme und Beine fliegen einzeln davon
  scatter(e, dir, power = 5) {
    const sc = e.T.scale, col = CLOTH[e.sk ? e.sk.name : 'none'] || CLOTH.none, lay = e.dead && e.landed, y = (k) => (lay || e.crawl ? 0.25 : k) * sc, sx = Math.cos(e.yaw), sz = -Math.sin(e.yaw), d = dir || UP;
    if (!e.headless) { e.headPos(V3); FX.limb('head', V3, d, col[0], sc, power); }
    for (const a of e.arms) if (!a.extra && !a.lost) { V3.set(e.pos.x + sx * a.s * 0.25 * sc, y(1.3), e.pos.z + sz * a.s * 0.25 * sc); FX.limb(Math.random() < 0.5 ? 'armU' : 'arm', V3, d, col[0], sc, power); }
    for (const l of e.legs) if (!l.cut) { V3.set(e.pos.x + sx * l.s * 0.12 * sc, y(0.5), e.pos.z + sz * l.s * 0.12 * sc); FX.limb(Math.random() < 0.5 ? 'legU' : 'leg', V3, d, col[1], sc, power * 0.8); }
  },
  // Schüsse auf Leichen: Fleisch spritzt, Wunden kommen dazu, und nach genug Treffern zerplatzt der Körper
  corpses(o, d, maxT, dmg, src) {
    const heavy = src === 'shotgun' || src === 'magnum' || src === 'rifle';
    for (const e of G.enemies) {
      if (!e.dead || !e.root.visible || !e.landed || e.corpseT >= e.ttl) continue;
      const sc = e.T.scale, off = (e.crawl ? 0.45 : e.dieDir * 0.85) * sc, cx = e.pos.x + Math.sin(e.yaw) * off, cz = e.pos.z + Math.cos(e.yaw) * off, r = 0.5 * sc;
      const ox = o.x - cx, oy = o.y - 0.16 * sc, oz = o.z - cz, b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - r * r, disc = b * b - c; if (disc < 0) continue;
      const t = -b - Math.sqrt(disc); if (t <= 0 || t > maxT) continue;
      V.copy(o).addScaledVector(d, t + r * 0.6); V.y = Math.max(V.y, 0.1);
      FX.blood(V, UP, 9, 1); if (heavy && Math.random() < 0.6) FX.gibs(V, 1, 2.6, null, 0.6); if (Math.random() < 0.5) FX.decal('blood' + (1 + Math.floor(rand(3))), V.x + rand(-0.4, 0.4), 0.009, V.z + rand(-0.4, 0.4), 0, 1, 0, rand(0.3, 0.7));
      if (e.cT !== G.time) { e.cT = G.time; Audio.impact(V, 'flesh'); }
      if (e.sk) { skinWound(e, V, d, 'body', heavy ? rand(0.05, 0.07) : rand(0.03, 0.045), false); e.hole.G.value = Math.min(1, e.hole.G.value + 0.05); }
      e.cHp = (e.cHp || 0) + dmg * (LIMBW[src] || 1);
      if (e.cHp > 150 && e.type !== 'brute' && e.type !== 'boss') { // die Leiche zerplatzt
        V.set(cx, 0.22, cz); this.scatter(e, null, 4.5); FX.gibs(V, 14, 5, null, 1.1); FX.blood(V, UP, 36, 1.6); FX.pool(cx, cz, 1.8 * sc); Audio.splat(V); Audio.headshot(); e.root.visible = false; e.ttl = 0;
        if (Math.hypot(cx - G.player.pos.x, cz - G.player.pos.z) < 2.4) G.ui.splat(3);
      }
    }
  },
  wound(e, point, zone, src, dir) { const W = WOUND[src] || WOUND.pistol, big = src === 'shotgun' || src === 'magnum'; if (e.sk) skinWound(e, point, dir || V2.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)).negate(), zone === 'weak' ? 'body' : zone, rand(W[0], W[1]) * (zone === 'head' ? 0.75 : zone === 'leg' ? 0.8 : 1), false); else addWound(e, point, zone, big); },
  // Druckwelle: Schaden fällt mit dem Abstand; hinter einer Wand kommt nur ein Bruchteil an. Gibt die Zahl der Getöteten zurück.
  explode(pos, radius, dmg) {
    let kills = 0; const L = G.level;
    for (const e of G.enemies) { if (e.dead) continue; const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z); if (d > radius + e.r) continue; const cover = L && d > 1.2 && !L.los(pos.x, pos.z, e.pos.x, e.pos.z) ? 0.2 : 1;
      V2.set(e.pos.x - pos.x, 0, e.pos.z - pos.z).normalize(); V.set(e.pos.x, 1, e.pos.z); this.damage(e, dmg * cover * clamp(1.15 - d / radius, 0.15, 1), 'body', V2, V, 'explosion'); if (e.dead) kills++; else if (!e.active) e.active = true; }
    return kills;
  },
  noise(x, z, cells) { // Schüsse wecken schlafende Gegner in Hörweite
    const L = G.level;
    for (const e of G.enemies) { if (e.dead || e.active) continue; const f = L.flowAt(Math.floor(e.pos.x / CELL), Math.floor(e.pos.z / CELL)); if ((f >= 0 && f <= cells) || Math.hypot(e.pos.x - x, e.pos.z - z) < cells * 1.4) { e.checkT = rand(0.1, 0.7); e.active = false; setTimeout(() => { if (!e.dead && G.enemies.includes(e)) e.activate(Math.random() < 0.5); }, rand(100, 700)); } }
  },

  update(dt) {
    const pl = G.player, L = G.level; let threat = 0, boss = false;
    for (let i = G.enemies.length - 1; i >= 0; i--) {
      const e = G.enemies[i];
      if (e.over) { const o = e.over; e.over = null; this.overkill(e, o); }
      if (e.bleed.length && e.root.visible) for (const b of e.bleed) { b.t += dt; if (b.t < 10 && b.o.visible && Math.random() < dt * (b.t < 2.5 ? 20 : 4)) { b.o.getWorldPosition(V); FX.spray(V, 1); } }
      if (e.dead) { if (e.updateDead(dt)) { G.scene.remove(e.root); G.enemies.splice(i, 1); } else if (e.sk && e.settle < 1.6) updateSkin(e); continue; }
      e.update(dt); if (e.sk) { updateSkin(e); e.sk.live = true; }
      if (e.active) { const d = Math.hypot(e.pos.x - pl.pos.x, e.pos.z - pl.pos.z); if (d < 24) threat += e.type === 'brute' ? 0.5 : 0.28; if (e.type === 'boss') { boss = true; threat = 1; } }
    }
    // Gegner schieben sich gegenseitig auseinander
    const E = G.enemies;
    for (let i = 0; i < E.length; i++) { const a = E[i]; if (a.dead) continue; for (let j = i + 1; j < E.length; j++) { const b = E[j]; if (b.dead) continue; const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, rr = a.r + b.r, d2 = dx * dx + dz * dz; if (d2 < rr * rr && d2 > 1e-5) { const d = Math.sqrt(d2), p = (rr - d) * 0.5, wa = b.r / rr, wb = a.r / rr; L.moveCircle(a.pos, -dx / d * p * wa * 2, -dz / d * p * wa * 2, a.r); L.moveCircle(b.pos, dx / d * p * wb * 2, dz / d * p * wb * 2, b.r); } } }
    G.tension = damp(G.tension, clamp(threat, 0, 1), threat > G.tension ? 1.5 : 0.35, dt); G.bossFight = boss;
    // Säuregeschosse
    for (let i = G.projectiles.length - 1; i >= 0; i--) {
      const p = G.projectiles[i]; p.life -= dt; p.v.y -= 9 * dt; p.m.position.addScaledVector(p.v, dt); const q = p.m.position; if (Math.random() < 0.7) FX.acidTrail(q);
      let hit = p.life <= 0 || q.y < 0.08 || L.circleSolid(q.x, q.z, 0.1);
      if (!hit) for (const pr of L.props) if (pr.solid && q.y < pr.h && Math.hypot(pr.x - q.x, pr.z - q.z) < pr.r + 0.1) { hit = true; break; }
      if (!hit && Math.hypot(q.x - pl.pos.x, q.z - pl.pos.z) < pl.r + 0.2 && q.y > 0.1 && q.y < 1.95) { hit = true; pl.hurt(p.dmg, q, false, true); }
      if (hit) { FX.acid(q, 12); Audio.splat(q); if (q.y < 0.3) FX.decal('acid', q.x, 0.01, q.z, 0, 1, 0, rand(0.7, 1.2)); G.scene.remove(p.m); G.projectiles.splice(i, 1); }
    }
  },
};
