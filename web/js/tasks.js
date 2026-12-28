// Aufgaben eines Kapitels, die über Schlüsselkarten hinausgehen. Jede Aufgabe steht in der Kapitelbeschreibung (levels.js, Feld "tasks"):
//   collect  Teile einsammeln (Sicherungen, Dieselkanister) und an einer Station einsetzen
//   valves   mehrere Schieber von Hand schließen; das dauert einige Sekunden, in denen man stehen bleiben muss
//   nests    Brutnester zerschießen oder sprengen
//   hold     ein Signal zünden und einen Platz halten, bis die Zeit um ist; währenddessen kommen Wellen
//   escape   Flucht gegen die Uhr: nach Ablauf strömt Gas ein
// Gemeinsame Angaben: after (Auslöser, ab dem die Aufgabe gilt; ohne Angabe von Beginn an), text (Zeile unter dem Ziel),
// lock (Meldung am gesperrten Ausgang), gate (verschlossene Tore bleiben zu, bis die Aufgabe erledigt ist), late (das Radar zeigt erst Karte und Tor).
// Solange eine Aufgabe offen ist, bleibt der Ausgang gesperrt (außer bei escape). Das Radar zeigt auf das jeweils nächste Ziel.
import * as THREE from 'three';
import { G, CELL, rand, pick } from './state.js';
import { FX } from './fx.js';
import { Audio } from './audio.js';

const ITEM = {
  fuse: { one: 'Sicherung', many: 'Sicherungen', station: 'Sicherungskasten', use: 'Sicherungen einsetzen', done: 'Der Strom ist wieder da.', col: 0xffb040, short: 'Sicherung' },
  fuel: { one: 'Dieselkanister', many: 'Dieselkanister', station: 'Notstromaggregat', use: 'Aggregat betanken und starten', done: 'Das Notstromaggregat läuft.', col: 0xff6a3a, short: 'Kanister' },
};
const std = (o) => new THREE.MeshStandardMaterial(o), V = new THREE.Vector3();
const at = (cell) => ({ x: (cell[0] + 0.5) * CELL, z: (cell[1] + 0.5) * CELL });
const dist = (a, p) => Math.hypot(a.x - p.pos.x, a.z - p.pos.z);

export class Tasks {
  constructor(L, defs) {
    this.L = L; this.list = []; this.msgT = 0;
    for (const d of defs || []) { const t = { d, type: d.type, on: !d.after, done: false, n: 0, total: 0 }; this.list.push(t); this['mk_' + d.type](t); }
  }
  // ---------- Bausteine ----------
  mesh(geo, m, x, y, z, parent, shadow = true) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = shadow && !!G.q.shadows; o.receiveShadow = true; (parent || this.L.group).add(o); this.L.geos.push(geo); return o; }
  box(w, h, d, m, x, y, z, parent, shadow) { return this.mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, parent, shadow); }
  cyl(r0, r1, h, m, x, y, z, parent, seg = 12) { return this.mesh(new THREE.CylinderGeometry(r0, r1, h, seg), m, x, y, z, parent); }
  group(p, yaw = 0) { const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = yaw; this.L.group.add(g); return g; }
  beam(col, parent, y0 = 0.7, h = 5) { const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }); return this.mesh(new THREE.CylinderGeometry(0.03, 0.08, h, 10, 1, true), m, 0, y0 + h / 2, 0, parent, false); }
  lamp(parent, x, y, z) { const m = std({ color: 0x220404, emissive: 0xff2a14, emissiveIntensity: 2.4 }); this.mesh(new THREE.SphereGeometry(0.045, 10, 8), m, x, y, z, parent, false); return m; }

  mk_collect(t) {
    const L = this.L, d = t.d, I = ITEM[d.item]; t.total = d.items.length; t.items = [];
    for (const cell of d.items) {
      const p = at(cell), grp = this.group(p, rand(6));
      if (d.item === 'fuse') { // Schraubsicherung: Porzellankörper mit Messingkappen, schwebt wie die Schlüsselkarten in Griffhöhe
        const g = new THREE.Group(); g.position.y = 0.95; g.rotation.z = 0.5; grp.add(g);
        this.cyl(0.05, 0.05, 0.2, std({ color: 0xe8e2d2, roughness: 0.35, emissive: 0x6a5a40, emissiveIntensity: 0.35 }), 0, 0, 0, g, 14);
        for (const s of [-1, 1]) this.cyl(0.056, 0.056, 0.05, std({ color: 0xc09a3a, metalness: 0.9, roughness: 0.3 }), 0, s * 0.11, 0, g, 14);
        this.cyl(0.02, 0.02, 0.03, std({ color: 0xff7a20, emissive: 0xff7a20, emissiveIntensity: 2 }), 0, 0.15, 0, g, 8);
        grp.add(L.glow(I.col, 0, 0.98, 0, 1.2, 0.34)); this.beam(I.col, grp, 1.2);
      } else { // Kanister: steht am Boden, rot, mit Griff und Ausgießer
        const red = std({ color: 0x8e1c12, roughness: 0.5, metalness: 0.2 });
        this.box(0.34, 0.44, 0.15, red, 0, 0.22, 0, grp); this.box(0.2, 0.035, 0.06, red, 0.02, 0.5, 0, grp); for (const s of [-0.08, 0.12]) this.box(0.03, 0.06, 0.05, red, s, 0.47, 0, grp);
        this.cyl(0.03, 0.03, 0.07, std({ color: 0x1b1b1b, roughness: 0.6 }), -0.13, 0.475, 0, grp, 10); this.box(0.2, 0.2, 0.004, std({ color: 0xd8c030, roughness: 0.7 }), 0, 0.24, 0.078, grp, false);
        grp.add(L.glow(I.col, 0, 0.45, 0, 1.1, 0.3)); this.beam(I.col, grp, 0.6);
      }
      const it = { ch: '?', x: p.x, z: p.z, grp, spin: d.item === 'fuse', taken: false, label: I.one, t: rand(6), task: () => this.took(t) }; L.pickups.push(it); t.items.push(it);
    }
    const p = at(d.station), g = this.group(p, d.yaw || 0); t.st = p;
    if (d.item === 'fuse') { // Sicherungskasten auf einem Ständer
      const gray = std({ color: 0x5b6460, roughness: 0.55, metalness: 0.5 });
      this.box(0.09, 1.0, 0.09, gray, 0, 0.5, 0, g); this.box(0.62, 0.78, 0.2, gray, 0, 1.25, 0, g); this.box(0.54, 0.7, 0.012, std({ color: 0x6d7772, roughness: 0.45, metalness: 0.5 }), 0, 1.25, 0.105, g, false);
      this.box(0.22, 0.1, 0.01, std({ color: 0xe0c020, roughness: 0.6 }), 0, 1.47, 0.113, g, false); this.box(0.03, 0.12, 0.03, std({ color: 0x111111 }), 0.22, 1.25, 0.12, g, false);
      t.lampM = this.lamp(g, -0.2, 1.72, 0.06); L.props.push({ kind: 'post', x: p.x, z: p.z, r: 0.4, h: 1.7, solid: true });
    } else { // Notstromaggregat: gelber Kasten auf Kufen mit Auspuff und Schalttafel
      const yel = std({ color: 0xa88a1e, roughness: 0.6, metalness: 0.3 }), dark = std({ color: 0x1d1f1e, roughness: 0.7, metalness: 0.4 });
      for (const s of [-0.28, 0.28]) this.box(1.4, 0.08, 0.1, dark, 0, 0.04, s, g); this.box(1.3, 0.72, 0.7, yel, 0, 0.46, 0, g); this.box(0.5, 0.4, 0.02, dark, -0.3, 0.5, 0.355, g, false); this.box(0.36, 0.3, 0.02, std({ color: 0x2f3432, roughness: 0.4, metalness: 0.6 }), 0.35, 0.52, 0.355, g, false);
      this.cyl(0.045, 0.045, 0.5, dark, 0.5, 1.05, -0.2, g, 10); this.cyl(0.07, 0.07, 0.1, std({ color: 0x8e1c12, roughness: 0.5 }), -0.4, 0.87, 0.1, g, 12);
      t.lampM = this.lamp(g, 0.35, 0.6, 0.37); L.props.push({ kind: 'table', x: p.x, z: p.z, r: 0.78, h: 0.85, solid: true });
    }
    t.stG = g;
  }
  mk_valves(t) {
    const L = this.L; t.v = []; t.total = t.d.at.length;
    for (const cell of t.d.at) {
      const p = at(cell), g = this.group(p, rand(6)), pipe = std({ color: 0x2f4a3c, roughness: 0.6, metalness: 0.5 }), red = std({ color: 0x9a1a10, roughness: 0.45, metalness: 0.4, emissive: 0x400800, emissiveIntensity: 0.6 });
      this.cyl(0.1, 0.1, 0.9, pipe, 0, 0.45, 0, g, 14); this.cyl(0.17, 0.17, 0.05, pipe, 0, 0.9, 0, g, 14); this.cyl(0.19, 0.22, 0.06, pipe, 0, 0.03, 0, g, 14); this.cyl(0.03, 0.03, 0.22, std({ color: 0x8a8f8c, metalness: 0.8, roughness: 0.35 }), 0, 1.02, 0, g, 8);
      const wheel = new THREE.Group(); wheel.position.y = 1.12; g.add(wheel); const tor = this.mesh(new THREE.TorusGeometry(0.24, 0.028, 8, 22), red, 0, 0, 0, wheel); tor.rotation.x = Math.PI / 2;
      for (let i = 0; i < 3; i++) { const sp = this.box(0.47, 0.03, 0.035, red, 0, 0, 0, wheel); sp.rotation.y = i * Math.PI / 3; }
      const halo = L.glow(0xff5a30, 0, 1.15, 0, 1.1, 0.3); g.add(halo); const beam = this.beam(0xff5a30, g, 1.4, 4);
      L.props.push({ kind: 'post', x: p.x, z: p.z, r: 0.3, h: 1.2, solid: true }); t.v.push({ x: p.x, z: p.z, wheel, halo, beam, p: 0, turn: false, done: false });
    }
  }
  mk_nests(t) {
    const L = this.L; t.nests = []; t.total = t.d.at.length;
    for (const cell of t.d.at) {
      const p = at(cell), g = this.group(p, rand(6)), m = std({ color: 0x30090c, roughness: 0.18, metalness: 0.05, emissive: 0x4a0803, emissiveIntensity: 0.2 }), skin = std({ color: 0x1c0c10, roughness: 0.4 }), meshes = [];
      const blob = (r, x, y, z, mm) => { const geo = new THREE.SphereGeometry(r, 22, 16), P = geo.attributes.position; for (let i = 0; i < P.count; i++) { V.fromBufferAttribute(P, i); const k = 1 + 0.1 * Math.sin(V.x * 7 / r + x * 7) * Math.sin(V.y * 8 / r + 1.7) + 0.07 * Math.sin(V.z * 11 / r + z * 5) + 0.035 * Math.sin(V.x * 23 / r) * Math.sin(V.z * 19 / r + V.y * 17 / r); P.setXYZ(i, V.x * k, V.y * k * 0.92, V.z * k); } geo.computeVertexNormals(); { const N = geo.attributes.normal, w = 23; for (let j = 0; j <= 16; j++) { const a = j * w, b = a + 22; V.set(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, V.x, V.y, V.z); N.setXYZ(b, V.x, V.y, V.z); } } const o = this.mesh(geo, mm, x, y, z, g); meshes.push(o); return o; };
      blob(0.62, 0, 0.5, 0, m); for (let i = 0; i < 6; i++) { const a = i * 1.05 + rand(0.4), r = rand(0.22, 0.38), dd = rand(0.45, 0.75); blob(r, Math.sin(a) * dd, r * 0.75 + rand(0.35) * (i & 1), Math.cos(a) * dd, i % 3 ? m : skin); }
      for (let i = 0; i < 7; i++) { const a = i * 0.9 + rand(0.3), len = rand(0.9, 1.7), o = this.mesh(new THREE.ConeGeometry(0.11, len, 6), skin, Math.sin(a) * (0.5 + len / 2), 0.035, Math.cos(a) * (0.5 + len / 2), g, false); o.rotation.set(Math.PI / 2, a, 0, 'YXZ'); o.scale.set(1, 1, 0.35); meshes.push(o); }
      const halo = L.glow(0xff3018, 0, 0.7, 0, 2.2, 0.1); g.add(halo); meshes.push(halo);
      const n = { x: p.x, z: p.z, m, halo, ph: rand(6), dead: false }, prop = { kind: 'nest', x: p.x, z: p.z, r: 0.8, h: 1.25, solid: true, hp: 230, meshes, onDead: () => this.nestDead(t, n) }; n.prop = prop; L.props.push(prop); t.nests.push(n);
    }
  }
  mk_hold(t) {
    const L = this.L, d = t.d, p = at(d.at), g = this.group(p), R = d.radius || 8, dark = std({ color: 0x232526, roughness: 0.6, metalness: 0.5 }); t.zone = { x: p.x, z: p.z, R }; t.left = d.time; t.run = false; t.wave = 1.5; t.wn = 0; t.total = 1;
    for (let i = 0; i < 3; i++) { const a = i * 2.094, leg = this.cyl(0.015, 0.015, 0.62, dark, Math.sin(a) * 0.14, 0.28, Math.cos(a) * 0.14, g, 6); leg.rotation.set(Math.cos(a) * 0.45, 0, -Math.sin(a) * 0.45); }
    this.cyl(0.035, 0.035, 0.34, std({ color: 0xb02012, roughness: 0.5 }), 0, 0.7, 0, g, 10); t.tipM = std({ color: 0x331008, emissive: 0xff3a18, emissiveIntensity: 0.4 }); this.cyl(0.03, 0.02, 0.06, t.tipM, 0, 0.9, 0, g, 8);
    t.halo = L.glow(0xff3a20, 0, 0.95, 0, 1.0, 0.25); g.add(t.halo); t.beam = this.beam(0xff5a30, g, 1.1, 6);
    t.ringM = new THREE.MeshBasicMaterial({ color: 0xff4020, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); const ring = this.mesh(new THREE.RingGeometry(R - 0.16, R, 72), t.ringM, 0, 0.05, 0, g, false); ring.rotation.x = -Math.PI / 2; ring.receiveShadow = false;
    t.light = { x: p.x, y: 1.3, z: p.z, color: 0xff3a20, base: 0, flicker: false, red: false, em: { emissiveIntensity: 0 }, v: 1, ph: rand(10), dark: 0, cone: null, sk: 0 }; // die Fackel leuchtet erst, wenn sie gezündet ist
    L.props.push({ kind: 'post', x: p.x, z: p.z, r: 0.22, h: 0.95, solid: true });
  }
  mk_escape(t) { t.left = t.d.time; t.gas = 0; t.total = 1; }

  // ---------- Ablauf ----------
  fire(name) { let any = false; for (const t of this.list) if (!t.on && t.d.after === name) { t.on = true; any = true; if (t.type === 'escape') { Audio.stinger(); G.ui.toast(t.d.text, 'warn'); G.tension = 1; } } if (any) this.refresh(true); }
  took(t) { const I = ITEM[t.d.item]; t.n++; G.ui.toast(`${I.one} gefunden (${t.n}/${t.total})`, 'key'); Audio.pickup('key'); this.refresh(true); }
  finish(t, msg) { t.done = true; if (msg) G.ui.toast(msg, 'key'); Audio.pickup('weapon'); this.refresh(true); if (t.d.fire) this.L.trigger(t.d.fire); }
  nestDead(t, n) {
    if (n.dead) return; n.dead = true; t.n++; const L = this.L; V.set(n.x, 0.7, n.z);
    FX.blood(V, { x: 0, y: 1, z: 0 }, 40, 1.6); FX.gibs(V, 16, 7, null, 1.3); FX.pool(n.x, n.z, 3.2); Audio.impact(V, 'flesh'); Audio.voice(V, 'die'); G.shake = Math.max(G.shake || 0, 0.5);
    if (Math.random() < 0.7) L.queue.push({ t: 0.5, type: Math.random() < 0.5 ? 'runner' : 'shambler', x: n.x, z: n.z }); // aus dem aufgeplatzten Nest kriecht etwas heraus
    if (t.n >= t.total) this.finish(t, t.d.done || 'Alle Nester sind zerstört.'); else { G.ui.toast(`Nest zerstört (${t.n}/${t.total})`, 'key'); this.refresh(true); }
  }
  // Welle beim Halten: Felder im Umkreis, von denen ein Weg zum Spieler führt, bevorzugt außer Sicht
  wave(t) {
    const L = this.L, z = t.zone, pl = G.player, cand = [], c0 = Math.floor(z.x / CELL), r0 = Math.floor(z.z / CELL), alive = G.enemies.reduce((n, e) => n + (e.dead ? 0 : 1), 0); if (alive > 11) return;
    for (let r = r0 - 9; r <= r0 + 9; r++) for (let c = c0 - 9; c <= c0 + 9; c++) { if (L.navBlocked(c, r) || L.flowAt(c, r) < 0) continue; const x = (c + 0.5) * CELL, zz = (r + 0.5) * CELL, dd = Math.hypot(x - z.x, zz - z.z); if (dd < z.R + 3 || dd > 27 || Math.hypot(x - pl.pos.x, zz - pl.pos.z) < 9) continue; cand.push([x, zz, L.los(x, zz, pl.pos.x, pl.pos.z) ? 1 : 0]); }
    if (!cand.length) return; const hidden = cand.filter(k => !k[2]), pool = hidden.length > 2 ? hidden : cand, n = 2 + (G.diff.count > 1 ? 1 : 0) + (t.wn > 3 ? 1 : 0), TY = ['shambler', 'runner', 'shambler', 'runner', 'runner', 'spitter'];
    for (let i = 0; i < n; i++) { const k = pick(pool); L.queue.push({ t: 0.3 + i * 0.6, type: G.diff.count < 1 ? pick(['shambler', 'shambler', 'runner']) : TY[(t.wn + i) % TY.length], x: k[0] + rand(-0.6, 0.6), z: k[1] + rand(-0.6, 0.6) }); }
    t.wn++;
  }
  update(dt, pl) {
    const tm = G.time; let bar = null; this.msgT -= dt;
    for (const t of this.list) {
      if (t.type === 'nests') { for (const n of t.nests) if (!n.dead) { const k = 0.5 + 0.5 * Math.sin(tm * 2.6 + n.ph); n.m.emissiveIntensity = 0.12 + 0.5 * k * k; n.halo.material.opacity = 0.04 + 0.1 * k; } continue; }
      if (t.type === 'collect' && t.lampM && t.done !== t.lampDone) { t.lampDone = t.done; if (t.done) { t.lampM.emissive.set(0x30ff60); t.lampM.color.set(0x042208); } }
      if (t.done) continue;
      if (t.type === 'valves') for (const v of t.v) {
        if (v.done || !v.turn) continue;
        if (dist(v, pl) > 2.3 || pl.dead) { v.turn = false; continue; } // weggegangen: der Schieber bleibt, wo er ist
        v.p += dt / 3.4; v.wheel.rotation.y -= dt * 3.6; bar = ['Schieber wird geschlossen', v.p, false];
        if (v.p >= 1) { v.done = true; v.turn = false; v.halo.visible = v.beam.visible = false; t.n++; Audio.door(v, true); if (t.n >= t.total) this.finish(t, t.d.done || 'Alle Schieber sind geschlossen.'); else { G.ui.toast(`Schieber geschlossen (${t.n}/${t.total})`, 'key'); this.refresh(true); } }
      }
      if (t.type === 'hold') {
        const z = t.zone, k = 0.5 + 0.5 * Math.sin(tm * 5); t.ringM.opacity = t.on ? (t.run ? 0.5 + 0.3 * k : 0.22) : 0; t.beam.visible = t.halo.visible = t.on;
        if (!t.run) continue;
        t.light.base = 60 + 30 * Math.sin(tm * 23) * Math.sin(tm * 7.1); t.halo.material.opacity = 0.6 + 0.3 * k; t.halo.scale.setScalar(2.4 + 0.5 * k);
        const inside = dist(z, pl) < z.R; if (inside) t.left -= dt; else if (this.msgT <= 0) { this.msgT = 4; G.ui.toast(t.d.back || 'Zurück in den Kreis!', 'warn'); }
        t.wave -= dt; if (t.wave <= 0) { t.wave = t.d.gap || 7; this.wave(t); }
        bar = [`${t.d.hold} · ${Math.max(0, Math.ceil(t.left))} s`, 1 - t.left / t.d.time, !inside];
        if (t.left <= 0) { t.run = false; t.ringM.color.set(0x30ff60); t.ringM.opacity = 0.4; t.light.color = 0x30ff60; t.light.base = 30; this.finish(t, t.d.done); bar = null; }
      }
      if (t.type === 'escape' && t.on) {
        t.left -= dt;
        if (t.left > 0) bar = [`${t.d.text} · ${Math.ceil(t.left)} s`, t.left / t.d.time, t.left < 20];
        else { bar = [t.d.gas || 'Giftgas! Raus hier!', 0, true]; t.gas += dt; if (t.gas > 0.5) { t.gas = 0; pl.hurt(8, null, false, true); } }
      }
    }
    G.ui.task && G.ui.task(bar);
  }
  // Ziel für die Interaktionstaste (E): Station, Schieber oder Signal in Reichweite
  interactable(pl) {
    for (const t of this.list) {
      if (t.done) continue;
      if (t.type === 'collect' && dist(t.st, pl) < 2.4) { const I = ITEM[t.d.item], ok = t.n >= t.total; return { kind: 'task', label: ok ? I.use : `${I.station}: ${t.n}/${t.total} ${I.many}`, run: () => { if (ok) this.finish(t, t.d.done || I.done); else { G.ui.toast(`Es fehlen noch ${t.total - t.n} ${I.many}.`, 'warn'); Audio.deny(); } } }; }
      if (t.type === 'valves') for (const v of t.v) if (!v.done && !v.turn && dist(v, pl) < 2.1) return { kind: 'task', label: 'Schieber schließen', run: () => { v.turn = true; Audio.door(v, true); } };
      if (t.type === 'hold' && t.on && !t.run && dist(t.zone, pl) < 2.4) return { kind: 'task', label: t.d.start || 'Signal zünden', run: () => { t.run = true; this.L.lamps.push(t.light); t.tipM.emissiveIntensity = 6; Audio.stinger(); G.ui.toast(t.d.hold, 'warn'); G.tension = 1; this.refresh(true); } };
    }
    return null;
  }
  // Offene Aufgabe, die den Ausgang sperrt (oder mit gate = true die verschlossenen Tore)
  lock(gate) { for (const t of this.list) if (!t.done && t.type !== 'escape' && (!gate || t.d.gate)) return t.d.lock || 'Hier geht es noch nicht weiter.'; return null; }
  // Nächstes Ziel fürs Radar. phase 0: lose Teile und alles, was vor Karte und Tor erledigt werden kann; phase 1: was hinter dem Tor liegt (late)
  goal(pl, phase) {
    let best = null, bd = 1e9; const put = (o, label) => { const d = dist(o, pl); if (d < bd) { bd = d; best = { x: o.x, z: o.z, label }; } };
    for (const t of this.list) {
      if (t.done || !t.on || t.type === 'escape') continue; const mine = (t.d.late ? 1 : 0) === phase;
      if (t.type === 'collect') { const I = ITEM[t.d.item]; if (phase === 0) for (const it of t.items) if (!it.taken) put(it, I.short); if (mine && t.n >= t.total) put(t.st, I.station); }
      else if (!mine) continue;
      else if (t.type === 'valves') { for (const v of t.v) if (!v.done) put(v, 'Schieber'); }
      else if (t.type === 'nests') { for (const n of t.nests) if (!n.dead) put(n, 'Nest'); }
      else if (t.type === 'hold') put(t.zone, t.run ? 'Stellung' : 'Signal');
    }
    return best;
  }
  // Zeile unter dem Ziel: Stand der laufenden Aufgaben
  status() {
    const out = [];
    for (const t of this.list) {
      if (t.done || !t.on) continue;
      if (t.type === 'collect') out.push(t.n >= t.total ? `${ITEM[t.d.item].station}: ${ITEM[t.d.item].use}` : `${t.d.text} (${t.n}/${t.total})`);
      else if (t.type === 'valves' || t.type === 'nests') out.push(`${t.d.text} (${t.n}/${t.total})`);
      else if (t.type === 'hold') out.push(t.run ? t.d.hold : t.d.text);
    }
    return out.join(' · ');
  }
  refresh(flash) { G.ui.objTask && G.ui.objTask(this.status(), flash); }
  // Für Tests: alle Aufgaben als erledigt setzen
  finishAll() { for (const t of this.list) { t.on = true; t.done = true; } this.refresh(false); }
}
