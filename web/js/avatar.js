// Spielfigur der Schulteransicht: eine unversehrte Figur aus Datei (hero.glb) auf eigenem Bewegungsgerüst.
// Beine: Schrittfolge aus dem zurückgelegten Weg, in Laufrichtung gedreht. Arme: zwei Gelenke je Arm, die Hände
// greifen Griff und Vorderschaft. Die Waffe selbst zeigt immer genau dorthin, wohin das Fadenkreuz zeigt.
import * as THREE from 'three';
import { G, clamp, damp, lerp, smooth } from './state.js';
import { attachSkin, updateSkin, hasModel } from './skinned.js';
import { Weapons, GUN } from './weapons.js';

const V = new THREE.Vector3(), N = new THREE.Vector3(), PP = new THREE.Vector3(), EL = new THREE.Vector3(), UA = new THREE.Vector3(), FA = new THREE.Vector3();
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), GR = new THREE.Vector3(), LH = new THREE.Vector3(), C = new THREE.Vector3(), O = new THREE.Vector3();
const QT = new THREE.Quaternion(), QS = new THREE.Quaternion(), QE = new THREE.Quaternion(), QA = new THREE.Quaternion(), QI = new THREE.Quaternion(), QB = new THREE.Quaternion(), M = new THREE.Matrix4(), XA = new THREE.Vector3(1, 0, 0), YA = new THREE.Vector3(0, 1, 0);
const SH = [new THREE.Vector3(), new THREE.Vector3()], IK = [0, 0], TAU = Math.PI * 2;
const LONG = { shotgun: 1, smg: 1, rifle: 1 }, TWL = 1.1;
// Finger: Knochenname ohne Seite → Beugung um die Querachse des Knochens (Bogenmaß)
const CURL = { Finger0: 0.25, Finger01: 0.35, Finger02: 0.3, Finger1: 0.75, Finger11: 1.0, Finger12: 0.7, Finger2: 0.9, Finger21: 1.1, Finger22: 0.8, Finger3: 0.95, Finger31: 1.1, Finger32: 0.8, Finger4: 1.0, Finger41: 1.1, Finger42: 0.8 };

function legIK(fx, D, out, LA, LB) {
  const d = clamp(Math.hypot(fx, D), 0.2, LA + LB - 0.002);
  out[0] = -(Math.atan2(fx, Math.max(D, 0.05)) + Math.acos(clamp((LA * LA + d * d - LB * LB) / (2 * LA * d), -1, 1)));
  out[1] = Math.PI - Math.acos(clamp((LA * LA + LB * LB - d * d) / (2 * LA * LB), -1, 1)); return out;
}

export const Avatar = {
  e: null, guns: {}, gid: null, gm: null, ph: 0, amt: 0, hy: 0, back: 1, airT: 0, shotT: 0, sprT: 0, shots: 0, lean: 0, blade: 0, ready: false,

  build() {
    const root = new THREE.Group(); root.rotation.order = 'YXZ'; const body = new THREE.Group(); root.add(body);
    const hips = new THREE.Group(); hips.position.y = 0.92; body.add(hips); const torso = new THREE.Group(); torso.rotation.order = 'YXZ'; hips.add(torso);
    const neck = new THREE.Group(); neck.position.set(0, 0.588, -0.008); torso.add(neck); const arms = [], legs = [];
    for (const s of [-1, 1]) { // s = -1: rechte Seite der Figur (sie blickt nach +z)
      const shd = new THREE.Group(); shd.position.set(s * 0.192, 0.494, 0); torso.add(shd); const el = new THREE.Group(); el.position.y = -0.3; shd.add(el); arms.push({ s, shd, el, lost: false, extra: false });
      const lg = new THREE.Group(); lg.position.set(s * 0.092, 0, 0); hips.add(lg); const kn = new THREE.Group(); kn.position.y = -0.46; lg.add(kn); const foot = new THREE.Group(); foot.position.y = -0.415; kn.add(foot); legs.push({ s, lg, kn, foot });
    }
    const e = { type: 'hero', root, body, hips, torso, neck, arms, legs, weapon: null, dead: false, atk: 0, doom: 0, ph: 0 };
    if (!attachSkin(e, 'hero')) return false;
    const B = (n) => e.sk.obj.getObjectByName('Bip01_' + n); this.bS = [B('R_UpperArm'), B('L_UpperArm')]; this.hip0 = e.hipY;
    // Finger um den Griff schließen: einmal gebeugt, danach bleiben sie so
    // Die Beugeachse jedes Fingerglieds ergibt sich aus der Ruhehaltung (Handfläche unten): quer zum Finger, in der Waagerechten.
    e.sk.obj.updateMatrixWorld(true); const curl = [];
    for (const side of ['L', 'R']) for (const k in CURL) {
      const b = B(side + '_' + k), c = b && b.children.find(o => o.isBone); if (!b || !c) { if (b) curl.push([b, null, CURL[k]]); continue; }
      b.getWorldPosition(V); c.getWorldPosition(N).sub(V).normalize(); const ax = new THREE.Vector3().crossVectors(N, Y.set(0, -1, 0)).normalize().applyQuaternion(b.getWorldQuaternion(QS).invert()); curl.push([b, ax, CURL[k]]);
    }
    let lastAx = null; for (const [b, ax, a] of curl) { const x = ax || lastAx; if (x) b.quaternion.multiply(QA.setFromAxisAngle(x, a)); lastAx = x; }
    this.gun = new THREE.Group(); this.gun.rotation.order = 'YXZ'; body.add(this.gun);
    this.e = e; root.visible = false; G.scene.add(root); this.shadows(); return true;
  },
  shadows() { if (!this.e) return; const sh = !!G.q.shadows; this.e.root.traverse(o => { if (o.isMesh) { o.castShadow = sh; o.receiveShadow = true; } }); },
  // Waffe der Figur: dieselben Modelle wie in der Ego-Ansicht, der Griff liegt im Ursprung der Gruppe, der Lauf zeigt nach +z
  useGun(id) {
    if (this.gid === id && (this.gm || !Weapons.glb[id])) return; if (this.gm) this.gm.visible = false; this.gid = id; let m = this.guns[id];
    if (!m && Weapons.glb[id]) {
      const c = GUN[id], k = c.scale || 1, src = Weapons.glb[id].clone(), sh = !!G.q.shadows; m = new THREE.Group();
      src.traverse(o => { if (!o.isMesh) return; o.castShadow = sh; o.frustumCulled = false; const t = c.tint && c.tint[o.material.name]; if (t) { o.material = o.material.clone(); o.material.color.multiplyScalar(t); } });
      src.updateMatrixWorld(true); const zMin = new THREE.Box3().setFromObject(src).min.z; src.scale.setScalar(k);
      const up = 0.045; // die Hand greift den Griff ein Stück unter dem Lauf
      if (c.grip) { src.position.set(0, -c.grip[0] * k + up, -c.grip[1] * k); m.userData.muzzle = new THREE.Vector3(0, (c.bore - c.grip[0]) * k + up, -(zMin - c.grip[1]) * k); if (c.lh) m.userData.lh = new THREE.Vector3(-c.lh[0] * k, (c.lh[1] - c.grip[0]) * k + up - 0.05, -(c.lh[2] - c.grip[1]) * k * 0.85); }
      else { src.rotation.x = 1.15; m.userData.muzzle = new THREE.Vector3(0, 0.05, 0.2); }
      const turn = new THREE.Group(); turn.rotation.y = Math.PI; turn.add(src); m.add(turn); this.gun.add(m); this.guns[id] = m;
    }
    this.gm = m || null; if (m) m.visible = true;
  },
  // Zwei-Gelenk-Arm: Schulter sh, Ziel tg, Ellbogen zeigt Richtung pole (alles im Raum des Körpers). dT = Drehung des Rumpfs.
  arm(a, sh, tg, pole, la, lb, tw) {
    N.copy(tg).sub(sh); const dist = N.length(), d = clamp(dist, 0.14, la + lb - 0.004); N.multiplyScalar(1 / Math.max(dist, 1e-4));
    const x = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(Math.max(1e-6, la * la - x * x));
    PP.copy(pole).addScaledVector(N, -pole.dot(N)); if (PP.lengthSq() < 1e-6) PP.set(0, -1, 0).addScaledVector(N, N.y); PP.normalize();
    EL.copy(N).multiplyScalar(x).addScaledVector(PP, h); UA.copy(EL).normalize(); FA.copy(N).multiplyScalar(d).sub(EL).normalize();
    X.crossVectors(UA, FA).normalize().negate(); // Achse des Ellbogens
    Y.copy(UA).negate(); Z.crossVectors(X, Y); QS.setFromRotationMatrix(M.makeBasis(X, Y, Z));
    Y.copy(FA).negate(); Z.crossVectors(X, Y); QE.setFromRotationMatrix(M.makeBasis(X, Y, Z));
    if (tw) QE.multiply(QB.setFromAxisAngle(YA, tw)); // Unterarm um die eigene Achse drehen: Handfläche nach oben oder unten
    a.shd.quaternion.copy(QI).multiply(QS); a.el.quaternion.copy(QS).invert().multiply(QE);
  },
  muzzle(out) { const m = this.gm; if (!this.e || !m) return out.set(G.player.pos.x, 1.3 + G.player.y, G.player.pos.z); return this.gun.localToWorld(out.copy(m.userData.muzzle)); },
  port(out) { const m = this.gm; if (!this.e || !m) return out.set(G.player.pos.x, 1.3 + G.player.y, G.player.pos.z); return this.gun.localToWorld(out.set(-0.03, 0.06, 0.05)); },

  update(dt) {
    const pl = G.player, W = G.weapons;
    if (!G.tp || G.mode === 'menu' || !(this.e || (hasModel('hero') && this.build()))) { if (this.e) this.e.root.visible = false; this.ready = false; return; }
    const e = this.e, id = W.cur, d = W.defs[id], T = e.sk.T, t = G.time; this.ready = true;
    e.root.visible = pl.camD === undefined || pl.camD > 0.7 || pl.dead; e.root.position.set(pl.pos.x, pl.y, pl.pos.z); e.root.rotation.y = pl.yaw + Math.PI;
    this.useGun(id);
    if (pl.dead) { this.die(dt); return; }
    // ---------- Beine ----------
    const sy = Math.sin(pl.yaw), cy = Math.cos(pl.yaw), vf = -(pl.vel.x * sy + pl.vel.z * cy), vr = pl.vel.x * cy - pl.vel.z * sy, sp = Math.hypot(vf, vr);
    let ang = sp > 0.3 ? Math.atan2(-vr, vf) : 0, back = 1; if (Math.abs(ang) > 1.75) { ang -= Math.sign(ang) * Math.PI; back = -1; }
    this.hy = damp(this.hy, clamp(ang, -1.05, 1.05) * clamp(sp / 1.5, 0, 1), 9, dt); this.back = damp(this.back, back, 12, dt);
    const run = clamp((sp - 2.6) / 3, 0, 1), air = pl.air ? 1 : 0; this.amt = damp(this.amt, clamp(sp / 1.2, 0, 1), 10, dt); this.airT = damp(this.airT, air, 14, dt);
    const stride = lerp(1.35, 2.45, run), duty = lerp(0.6, 0.42, run), A = Math.min(duty * stride * 0.5, 0.4), H = lerp(0.09, 0.24, run); if (!pl.air) this.ph = (this.ph + sp * dt / stride) % 1;
    const p2 = this.ph * TAU, hipY = this.hip0 - 0.035 - (0.02 + run * 0.045) * this.amt - pl.land * 0.14 + Math.cos(p2 * 2) * 0.02 * this.amt * (1 + run) + Math.sin(t * 1.5) * 0.003;
    for (let i = 0; i < 2; i++) {
      const l = e.legs[i], p = (this.ph + i * 0.5) % 1; let fx, lift, toe;
      if (p < duty) { const u = p / duty; fx = lerp(A, -A, u); lift = 0; toe = u > 0.7 ? (u - 0.7) * 1.4 : u < 0.15 ? -(0.15 - u) * 1.2 : 0; }
      else { const u = (p - duty) / (1 - duty); fx = lerp(-A, A, u * u * (3 - 2 * u)); lift = Math.sin(u * Math.PI) * H; toe = (1 - u) * (1 - u) * 0.5 - u * 0.15; }
      fx *= this.amt * this.back; lift *= this.amt; toe *= this.amt * this.back;
      fx = lerp(fx, i ? -0.16 : 0.14, this.airT); lift = lerp(lift, (i ? 0.12 : 0.26) + clamp(pl.vy * 0.02, -0.08, 0.08), this.airT); toe = lerp(toe, 0.5, this.airT);
      legIK(fx, hipY - e.AK - lift, IK, e.LA, e.LB); l.lg.rotation.x = IK[0]; l.lg.rotation.z = l.s * 0.035; l.kn.rotation.x = IK[1]; l.foot.rotation.x = -(IK[0] + IK[1]) + toe;
    }
    // ---------- Rumpf: Becken dreht in Laufrichtung, Oberkörper bleibt auf dem Ziel ----------
    const pitch = pl.pitch + pl.recoil, aim = W.aimT;
    e.hips.position.set(Math.sin(p2) * 0.018 * this.amt, hipY, 0); e.hips.rotation.set(0, this.hy + Math.sin(p2) * 0.1 * this.amt * this.back, Math.sin(p2) * 0.03 * this.amt);
    this.lean = damp(this.lean, 0.06 + run * 0.17 * this.back + aim * 0.07 + this.airT * 0.08, 8, dt); this.blade = damp(this.blade, LONG[id] ? 0.42 : 0, 8, dt); // Langwaffen: linke Schulter vor
    e.torso.rotation.set(this.lean - pitch * 0.22 + pl.hurtT * 0.12 + Math.sin(t * 1.5) * 0.008, -e.hips.rotation.y - Math.sin(p2) * 0.06 * this.amt - this.blade, -e.hips.rotation.z * 0.6);
    e.neck.rotation.set(-this.lean * 0.7 - pitch * 0.4, Math.sin(p2) * 0.04 * this.amt + this.blade * 0.9, 0);
    // ---------- Arme und Waffe ----------
    if (G.stats.shots !== this.shots) { this.shots = G.stats.shots; this.shotT = 1; } this.shotT = Math.max(0, this.shotT - dt * 0.7);
    this.sprT = damp(this.sprT, pl.sprinting && this.shotT <= 0 ? 1 : 0, 9, dt);
    updateSkin(e); e.root.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) e.body.worldToLocal(this.bS[i].getWorldPosition(SH[i]));
    C.copy(SH[0]).add(SH[1]).multiplyScalar(0.5); QT.multiplyQuaternions(e.hips.quaternion, e.torso.quaternion); QI.copy(QT).invert();
    const rdy = Math.max(aim, smooth(0, 0.3, this.shotT)), long = LONG[id], gun = this.gun, la = T.upper, lb = T.fore + 0.075;
    let lower = 0; if (W.sw > 0) lower = W.swPhase === 0 ? Math.min(1, W.sw) : 1 - Math.min(1, W.sw);
    let rt = 0, feed = 0; if (W.rel > 0) { if (d.shell) { rt = Math.min(1, W.rel * 4); feed = Math.sin(clamp(W.shellT / d.shell, 0, 1) * Math.PI); } else { rt = Math.sin(clamp(W.rel, 0, 1) * Math.PI); feed = smooth(0.1, 0.28, W.rel) * (1 - smooth(0.5, 0.7, W.rel)); } }
    const kick = clamp(W.kickR * (d.kick || 0.02) * 1.4, 0, 0.1), sw = W.swing > 0 ? Math.sin(Math.min(W.swing, 1) * Math.PI) : 0, sr = this.sprT * (1 - rt);
    QA.setFromAxisAngle(XA, -pitch); // Drehung in die Zielrichtung
    if (d.melee) { GR.copy(SH[0]).add(V.set(0.05 + sw * 0.34, -0.3 + sw * 0.16 + sr * 0.04, 0.02)); V.set(0, 0, 0.24 + sw * 0.22).applyQuaternion(QA); GR.add(V); gun.rotation.set(-pitch - 0.2 + sw * 0.5, sw * 1.2, sw * 0.9); }
    else if (long) {
      GR.copy(SH[0]).add(V.set(lerp(0.075, 0.065, rdy) + sr * 0.1, lerp(-0.2, -0.085, rdy) - lower * 0.16 - sr * 0.05 - rt * 0.03, lerp(0.03, 0, rdy)));
      V.set(0, 0, lerp(0.3, 0.33, rdy) - kick).applyQuaternion(QA); GR.add(V); gun.rotation.set(-pitch - kick * 2.2 + lower * 0.7 - sr * 0.55 - rt * 0.25, sr * 0.85 + rt * 0.25, rt * 0.5);
    } else {
      GR.copy(C).add(V.set(-0.05 + sr * 0.02, lerp(-0.13, -0.01, rdy) - lower * 0.2 - sr * 0.16 - rt * 0.02, 0));
      V.set(0, 0, lerp(0.36, 0.5, rdy) - kick * 1.2 - sr * 0.12 - rt * 0.1).applyQuaternion(QA); GR.add(V); gun.rotation.set(-pitch - kick * 4 + lower * 0.8 + sr * 0.7 - rt * 0.5, rt * 0.3, rt * 0.4);
    }
    gun.position.copy(GR); gun.updateMatrix();
    // rechte Hand am Griff, linke am Vorderschaft, beim Nachladen an Magazin und Gürtel
    this.arm(e.arms[0], SH[0], GR, V.set(long ? -0.75 : -0.5, long ? -0.6 : -0.85, -0.25), la, lb);
    const m = this.gm;
    if (d.melee || !m) LH.copy(SH[1]).add(V.set(-0.06, -0.3, 0.24 - sw * 0.1));
    else if (m.userData.lh) LH.copy(m.userData.lh).applyMatrix4(gun.matrix);
    else LH.set(0.03, -0.04, 0.012).applyMatrix4(gun.matrix);
    if (feed > 0 && !d.melee) { V.copy(SH[1]).add(O.set(-0.02, -0.42, 0.13)); if (d.shell) { O.set(0.02, -0.07, 0.06).applyMatrix4(gun.matrix); V.lerp(O, feed); LH.copy(V); } else LH.lerp(V, feed); }
    // Granatenwurf: die linke Hand holt hinter dem Kopf aus und schwingt nach vorn
    const thr = W.gT > 0; if (thr) { const p = W.gT, a = smooth(0, 0.34, p), b = smooth(0.34, 0.6, p), c = smooth(0.72, 1, p); V.copy(SH[1]).add(O.set(0.16 - 0.22 * b, 0.24 - 0.06 * b, -0.2 + 0.78 * b)); LH.lerp(V, a * (1 - c)); }
    this.arm(e.arms[1], SH[1], LH, V.set(0.5, -0.85, -0.15), la, lb, long && !feed && !thr ? TWL : 0);
    updateSkin(e); gun.updateMatrixWorld(true);
  },
  // Zusammenbruch: die Figur kippt nach vorn und bleibt liegen
  die(dt) {
    const e = this.e, g = this.gun;
    this.hip0d = damp(this.hip0d === undefined || G.player.deadT < 0.05 ? e.hips.position.y : this.hip0d, 0.13, 5, dt); e.hips.position.set(0, this.hip0d, 0);
    e.hips.rotation.x = damp(e.hips.rotation.x, 1.5, 5, dt); e.hips.rotation.y = damp(e.hips.rotation.y, 0.15, 4, dt); e.torso.rotation.x = damp(e.torso.rotation.x, 0.05, 6, dt); e.torso.rotation.y = damp(e.torso.rotation.y, 0.2, 4, dt); e.neck.rotation.x = damp(e.neck.rotation.x, 0.3, 6, dt); e.neck.rotation.y = damp(e.neck.rotation.y, 0.7, 4, dt);
    for (const l of e.legs) { l.lg.rotation.x = damp(l.lg.rotation.x, 0.12, 6, dt); l.lg.rotation.z = damp(l.lg.rotation.z, l.s * 0.14, 5, dt); l.kn.rotation.x = damp(l.kn.rotation.x, l.s > 0 ? 0.5 : 0.1, 6, dt); l.foot.rotation.x = damp(l.foot.rotation.x, 0.9, 6, dt); }
    for (const a of e.arms) { a.shd.quaternion.slerp(QA.setFromEuler(O_EUL.set(a.s > 0 ? -2.6 : -0.6, 0, a.s * 0.5)), 1 - Math.exp(-6 * dt)); a.el.quaternion.slerp(QE.setFromAxisAngle(XA, -0.6), 1 - Math.exp(-6 * dt)); }
    g.position.y = damp(g.position.y, 0.04, 6, dt); g.rotation.x = damp(g.rotation.x, 0, 6, dt); g.rotation.z = damp(g.rotation.z, 1.5, 6, dt);
    updateSkin(e); g.updateMatrixWorld(true);
  },
};
const O_EUL = new THREE.Euler();
