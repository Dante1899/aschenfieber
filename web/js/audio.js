// Ton (Web Audio): echte Aufnahmen für Schüsse, Explosionen, Stimmen, Schritte und Einschläge, dazu berechnete Schichten,
// Atmosphäre und eine Begleitmusik, die mit der Spannung dichter wird. Ohne Aufnahmen läuft alles berechnet.
import { G, clamp, rand, pick } from './state.js';

let ctx = null, master, dry, wet, conv, conv2 = null, convBig = null, convSmall = null, roomT = 0, musicBus, shotBus, bellBus, noiseBuf, menuTimer = 0, ear = null, earOut = null, earDry = null, earWet = null;
let ambNodes = [], ambTheme = null, ambTimer = 3, nextBeat = 0, step = 0, heartT = 0, padGain = null, mus = null, musE = null, musP = null, rec = null, recTimer = 0, bossNow = false;
const now = () => ctx.currentTime;

function impulse(seconds, tone) {
  const len = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let lp = 0;
    for (let i = 0; i < len; i++) { const t = i / len, n = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.6); lp += (n - lp) * tone; d[i] = lp * (i < 400 ? i / 400 : 1); }
  }
  return b;
}
function curve(k) { const c = new Float32Array(513); for (let i = 0; i < 513; i++) { const x = i / 256 - 1; c[i] = Math.tanh(x * k); } return c; }

function env(param, t, a, peak, d) { param.setValueAtTime(0.0001, t); param.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a); param.exponentialRampToValueAtTime(0.0001, t + a + d); }
function noise(t, dur, o) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = o.type || 'lowpass'; f.Q.value = o.q || 0.7; f.frequency.setValueAtTime(o.f || 1000, t);
  if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
  const g = ctx.createGain(); env(g.gain, t, o.a || 0.002, o.gain || 0.5, dur);
  s.connect(f); f.connect(g); g.connect(o.dest || dry); s.start(t, Math.random() * 1.5); s.stop(t + dur + (o.a || 0) + 0.05);
}
function tone(t, dur, o) {
  const s = ctx.createOscillator(); s.type = o.type || 'sine'; s.frequency.setValueAtTime(o.f || 200, t);
  if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
  const g = ctx.createGain(); env(g.gain, t, o.a || 0.002, o.gain || 0.5, dur);
  let last = s;
  if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; s.connect(f); last = f; }
  last.connect(g); g.connect(o.dest || dry); s.start(t); s.stop(t + dur + (o.a || 0) + 0.05);
}
// Raumklang-Eingang: trocken + Hallanteil
function bus(wetAmt = 0.4, vol = 1) {
  const g = ctx.createGain(); g.gain.value = vol; g.connect(dry);
  const w = ctx.createGain(); w.gain.value = wetAmt; g.connect(w); w.connect(wet); return g;
}
// 3D-positionierte Quelle
function at(pos, vol = 1, wetAmt = 0.5, ref = 2.2, roll = 1.5) {
  const p = ctx.createPanner(); p.panningModel = G.q && G.q.hrtf ? 'HRTF' : 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = 80;
  p.positionX.value = pos.x; p.positionY.value = pos.y === undefined ? 1.4 : pos.y; p.positionZ.value = pos.z;
  // Schallverdeckung: Liegt eine Wand zwischen Quelle und Ohr, kommt der Klang dumpf und leiser an, dafür mit mehr Hall
  // (er erreicht das Ohr über Umwege). Ist nur die direkte Linie versperrt, aber knapp daneben frei, wirkt es halb so stark.
  const oc = occlusion(pos);
  if (oc > 0) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = oc > 0.75 ? 750 : 2000; f.Q.value = 0.3; p.connect(f); f.connect(bus(wetAmt * (1 + 0.6 * oc), vol * 2.2 * (1 - 0.42 * oc))); }
  else p.connect(bus(wetAmt, vol * 2.2));
  return p;
}
const EAR = { x: 0, z: 0, set: false };
function occlusion(pos) {
  const L = G.level; if (!L || !EAR.set || !L.los || globalThis.__noOcclusion) return 0;
  const dx = pos.x - EAR.x, dz = pos.z - EAR.z, d = Math.hypot(dx, dz); if (d < 2.5) return 0;
  if (L.los(pos.x, pos.z, EAR.x, EAR.z)) return 0;
  const nx = -dz / d * 0.9, nz = dx / d * 0.9; // seitlich versetzte Linien: um die Ecke herum ist es nur halb verdeckt
  return L.los(pos.x, pos.z, EAR.x + nx, EAR.z + nz) || L.los(pos.x, pos.z, EAR.x - nx, EAR.z - nz) ? 0.5 : 1;
}

// Schüsse aus Schichten: Knall, Mündungsknall, Eigenklang der Waffe, Druckwelle, Verschluss, Raum.
// crack: Höhe, Lautstärke, Dauer · body: Start-, Endfrequenz, Lautstärke, Dauer · thump: Start-, Endfrequenz, Lautstärke, Dauer
// bark: Mittenfrequenz, Güte, Lautstärke, Dauer · mech: Verzögerung, Frequenz, Lautstärke · tail: Länge des Nachhalls
const SHOTS = {
  pistol:  { crack: [2200, 0.9, 0.05], body: [2600, 320, 0.9, 0.17], thump: [170, 55, 0.9, 0.11], bark: [1150, 1.6, 0.75, 0.08], mech: [0.042, 3600, 0.3], tail: 0.5 },
  smg:     { crack: [2600, 0.8, 0.04], body: [3000, 380, 0.75, 0.13], thump: [190, 70, 0.7, 0.08], bark: [1400, 1.8, 0.65, 0.06], mech: [0.03, 4200, 0.28], tail: 0.4 },
  rifle:   { crack: [3200, 1.0, 0.05], body: [3600, 240, 1.0, 0.24], thump: [150, 45, 1.0, 0.15], bark: [820, 1.4, 0.9, 0.11], mech: [0.036, 3000, 0.32], tail: 0.65 },
  shotgun: { crack: [1500, 0.9, 0.07], body: [1900, 110, 1.25, 0.42], thump: [115, 34, 1.3, 0.3], bark: [420, 1.1, 1.1, 0.2], mech: null, tail: 0.8 },
  magnum:  { crack: [1900, 1.1, 0.06], body: [2400, 140, 1.2, 0.38], thump: [135, 36, 1.35, 0.28], bark: [560, 1.3, 1.1, 0.17], mech: null, tail: 0.85 },
};
// Stimmen der Befallenen. f: Grundton von–bis · d: Dauer von–bis · v: Vokal am Anfang und am Ende · fry: Knarren der Stimmbänder
// br: Hauch · vol: Lautstärke · bend: Tonhöhe in der Mitte und am Ende · dr: Rauigkeit · gurgle: Röcheln
const VOW = { u: [320, 800, 2300], o: [480, 900, 2400], a: [760, 1250, 2600], e: [520, 1800, 2550], ae: [680, 1650, 2450] };
const VOICE = {
  moan:   { f: [66, 98], d: [1.5, 2.8], v: ['o', 'u'], fry: 0.45, br: 0.16, vol: 0.55, bend: [1.12, 0.8], dr: 2 },
  groan:  { f: [72, 108], d: [0.9, 1.7], v: ['a', 'o'], fry: 0.5, br: 0.2, vol: 0.65, bend: [1.1, 0.75], dr: 2.5 },
  growl:  { f: [50, 72], d: [0.7, 1.3], v: ['ae', 'a'], fry: 0.9, br: 0.25, vol: 0.7, bend: [1.05, 0.85], dr: 5 },
  alert:  { f: [105, 150], d: [0.8, 1.15], v: ['a', 'ae'], fry: 0.45, br: 0.3, vol: 0.85, bend: [1.35, 0.9], dr: 5 },
  shriek: { f: [290, 420], d: [0.5, 0.75], v: ['e', 'ae'], fry: 0.2, br: 0.4, vol: 0.85, bend: [1.5, 1.1], dr: 6, size: 1.12 },
  roar:   { f: [42, 56], d: [1.4, 1.8], v: ['a', 'o'], fry: 0.75, br: 0.3, vol: 1.3, bend: [1.15, 0.7], dr: 6, size: 0.82 },
  boss:   { f: [32, 36], d: [2.3, 2.6], v: ['a', 'o'], fry: 0.8, br: 0.3, vol: 1.8, bend: [1.2, 0.6], dr: 6, size: 0.72 },
  die:    { f: [85, 118], d: [0.9, 1.4], v: ['a', 'u'], fry: 0.6, br: 0.3, vol: 0.7, bend: [0.9, 0.45], dr: 3, gurgle: 1 },
  gurgle: { f: [58, 80], d: [0.6, 1.0], v: ['u', 'o'], fry: 0.95, br: 0.5, vol: 0.5, bend: [0.9, 0.5], dr: 3, gurgle: 1 },
  pain:   { f: [115, 165], d: [0.2, 0.34], v: ['ae', 'a'], fry: 0.3, br: 0.3, vol: 0.9, bend: [1.15, 0.8], dr: 4 },
  scream: { f: [210, 300], d: [0.45, 0.7], v: ['ae', 'e'], fry: 0.25, br: 0.4, vol: 1.05, bend: [1.4, 0.85], dr: 6 },
  bite:   { f: [80, 115], d: [0.3, 0.48], v: ['ae', 'a'], fry: 0.8, br: 0.35, vol: 0.75, bend: [1.25, 0.8], dr: 6 },
  spit:   { f: [130, 150], d: [0.33, 0.38], v: ['e', 'o'], fry: 0.3, br: 0.4, vol: 0.65, bend: [1.2, 0.8], dr: 4 },
};
let voices = 0;

// ---------- Aufnahmen ----------
// Echte Aufnahmen (gemeinfrei oder CC0, Quellen in LIZENZEN.md) liegen als ein Paket in assets/snd.pack: Verzeichnis, dahinter die MP3-Daten.
// Fehlt das Paket oder ein einzelner Klang, spielt an seiner Stelle die berechnete Fassung.
const SND = {}, GRP = {}, lastPick = {}; let sndState = 0, lastE = 0;
function addSample(name, b) {
  const d = b.getChannelData(0); let pk = 0; for (let i = 0; i < d.length; i += 3) { const a = Math.abs(d[i]); if (a > pk) pk = a; }
  const th = pk * 0.02; let a = 0, e = d.length - 1; while (a < e && Math.abs(d[a]) < th) a++; while (e > a && Math.abs(d[e]) < th) e--; // Stille abschneiden, die der MP3-Kodierer vorn und hinten anfügt
  SND[name] = { b, off: Math.max(0, a / b.sampleRate - 0.002), end: Math.min(b.duration, e / b.sampleRate + 0.02) };
  const g = name.replace(/\d+$/, ''); (GRP[g] = GRP[g] || []).push(name);
}
function loadPack(done) {
  if (sndState || !ctx) return; sndState = 1;
  const emb = globalThis.__ASSETS && globalThis.__ASSETS['snd.pack']; // in der App liegt das Paket eingebettet vor
  const get = emb ? new Promise((res) => { const b = atob(emb), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); res(u.buffer); })
    : fetch(new URL('../assets/snd.pack', import.meta.url)).then((r) => { if (!r.ok) throw new Error('snd.pack ' + r.status); return r.arrayBuffer(); });
  get.then(async (buf) => {
    const n = new DataView(buf).getUint32(0, true), idx = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n, names = Object.keys(idx); let i = 0;
    const dec = (ab) => new Promise((res) => { try { const pr = ctx.decodeAudioData(ab, res, () => res(null)); if (pr && pr.catch) pr.catch(() => res(null)); } catch (e) { res(null); } });
    const work = async () => { while (i < names.length) { const name = names[i++], o = idx[name], b = await dec(buf.slice(base + o[0], base + o[0] + o[1])); if (b) addSample(name, b); } };
    await Promise.all([work(), work(), work(), work()]); sndState = 2; if (done) done();
  }).catch((e) => { sndState = 3; console.warn('Aufnahmen nicht geladen: ' + (e && e.message)); });
}
// ---- Aufgenommene Begleitmusik (Kevin MacLeod, CC BY 4.0): je Schauplatz ein ruhiges Stück, dazu eines für den Kampf und eines für den Endkampf ----
const TRK = {}, trkWait = {};
const MUSIC = { menu: 'mu_menu', city: 'mu_city', cityday: 'mu_city', sanatorium: 'mu_inside', lab: 'mu_inside', sewer: 'mu_wild', forest: 'mu_wild' };
const CALM_G = 1.6, FIGHT_G = 1.5;
// Aufgenommene Umgebung je Kapitel (tools/ambiente.py): [Datei, Lautstärke]. Die Datei hat 0,5 s Vor- und Nachlauf; wiederholt wird nur das Stück dazwischen.
const AMB = { cityday: ['amb_city', 0.95], citydusk: ['amb_dusk', 0.9], city: ['amb_night', 0.9], sanatorium: ['amb_san', 1.0], lab: ['amb_lab', 0.9], sewer: ['amb_sewer', 0.8], forest: ['amb_forest', 0.55] };
// Ereignisse in der Ferne (tools/ambiente.py): [Datei, Lautstärke, Tiefpass in Hz oder 0]. Draußen frei, drinnen dumpf durch die Mauern.
const EVENTS = { city: [['ev_siren', 0.3, 0], ['ev_gust1', 0.5, 0], ['ev_gust2', 0.5, 0], ['ev_boom1', 0.45, 0], ['ev_boom2', 0.45, 0], ['ev_glass', 0.4, 0], ['ev_dog1', 0.3, 0], ['ev_dog2', 0.3, 0]],
  forest: [['ev_thunder', 0.5, 0], ['ev_gust1', 0.45, 0], ['ev_gust2', 0.45, 0], ['ev_dog2', 0.22, 0], ['ev_boom2', 0.3, 0]],
  sanatorium: [['ev_boom1', 0.35, 420], ['ev_glass', 0.3, 900], ['ev_gust2', 0.3, 600], ['ev_siren', 0.14, 700]], lab: [['ev_boom1', 0.3, 300], ['ev_boom2', 0.3, 300], ['ev_glass', 0.22, 700]], sewer: [['ev_boom2', 0.35, 260], ['ev_glass', 0.25, 800], ['ev_thunder', 0.3, 300]] };
let evT = 30, evLast = '', evList = null;
const AMB_PRE = 0.5;
function loadTrack(name) {
  if (trkWait[name]) return trkWait[name];
  const emb = globalThis.__ASSETS && globalThis.__ASSETS['mus/' + name];
  const get = emb ? Promise.resolve().then(() => { const b = atob(emb), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; })
    : Promise.resolve().then(() => fetch(new URL('../assets/mus/' + name + '.mp3', import.meta.url))).then((r) => { if (!r.ok) throw new Error(name + ' ' + r.status); return r.arrayBuffer(); });
  // Entschlüsselt wird mit 32 kHz: das spart ein Viertel des Speichers, und die Dateien enthalten ohnehin nicht mehr
  return (trkWait[name] = get.then((ab) => new Promise((res) => { let c = ctx; try { const O = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext; c = new O(2, 1, 32000); } catch (e) { c = ctx; }
    try { const pr = c.decodeAudioData(ab, res, () => res(null)); if (pr && pr.catch) pr.catch(() => res(null)); } catch (e) { res(null); } }))
    .then((b) => { if (b) TRK[name] = b; return b; }).catch((e) => { console.warn('Musik nicht geladen: ' + (e && e.message)); return null; }));
}
const layer = (name) => { const g = ctx.createGain(); g.gain.value = 0; g.connect(musicBus); return { name, g, next: 0, srcs: [], idle: 0 }; };
// Eine Spur endlos spielen: jeder Durchlauf blendet am Anfang ein und am Ende aus, der nächste setzt um die Blendzeit früher ein
function spin(L, t) {
  const b = TRK[L.name]; if (!b) return; const X = Math.min(3.5, b.duration / 4); if (t < L.next - X - 1.5) return;
  const ts = Math.max(t + 0.03, L.next - X), src = ctx.createBufferSource(), e = ctx.createGain(), fin = L.next ? X : 0.4;
  src.buffer = b; e.gain.setValueAtTime(0.0001, ts); e.gain.linearRampToValueAtTime(1, ts + fin); e.gain.setValueAtTime(1, ts + b.duration - X); e.gain.linearRampToValueAtTime(0.0001, ts + b.duration);
  src.connect(e); e.connect(L.g); src.start(ts);
  src.onended = () => { try { src.disconnect(); e.disconnect(); } catch (er) { /* schon gelöst */ } const i = L.srcs.indexOf(src); if (i >= 0) L.srcs.splice(i, 1); };
  L.srcs.push(src); L.next = ts + b.duration;
}
function halt(L, t, fade) { L.g.gain.cancelScheduledValues(t); L.g.gain.setTargetAtTime(0, t, fade / 3); for (const x of L.srcs) { try { x.stop(t + fade); } catch (e) { /* lief nicht */ } } L.srcs = []; L.next = 0; }
// Läuft mehrmals je Sekunde, solange eine Kulisse spielt: hält die Spuren am Laufen und mischt ruhig gegen Kampf nach G.tension
function recTick() {
  if (!rec || !ctx || ctx.state !== 'running') return; const t = now(), v = clamp(G.tension || 0, 0, 1), fn = bossNow ? 'mu_boss' : 'mu_fight';
  if (rec.fight && rec.fight.name !== fn) { halt(rec.fight, t, 1); rec.fight.name = fn; loadTrack(fn); }
  if (TRK[rec.calm.name]) {
    if (!rec.on) { rec.on = 1; if (rec.late && ambTheme === 'menu') { Audio.startAmbient('menu'); return; } if (musE) musE.gain.setTargetAtTime(0, t, 0.4); } // die berechnete Begleitung tritt zurück; das Menü baut seine Kulisse ohne die berechneten Flächen neu auf
    spin(rec.calm, t); rec.calm.g.gain.setTargetAtTime(CALM_G * (1 - 0.75 * v), t, 0.9);
  }
  if (rec.fight && TRK[rec.fight.name]) {
    if (v > 0.12) { rec.fight.idle = 0; spin(rec.fight, t); } else if (rec.fight.next) { rec.fight.idle += 0.1; if (rec.fight.idle > 7) halt(rec.fight, t, 1.5); else spin(rec.fight, t); }
    if (rec.fight.next) rec.fight.g.gain.setTargetAtTime(FIGHT_G * Math.min(1, v * 1.3), t, v > rec.v ? 0.3 : 1.3);
  }
  rec.v = v;
}
// Eine Aufnahme aus einer Gruppe wählen, nie zweimal dieselbe hintereinander
const one = (g) => { const a = GRP[g]; if (!a) return null; let n = a[Math.floor(Math.random() * a.length)]; if (a.length > 1 && n === lastPick[g]) n = a[(a.indexOf(n) + 1) % a.length]; lastPick[g] = n; return n; };
const among = (key, list) => { const a = list.filter((n) => SND[n]); if (!a.length) return null; let n = a[Math.floor(Math.random() * a.length)]; if (a.length > 1 && n === lastPick[key]) n = a[(a.indexOf(n) + 1) % a.length]; lastPick[key] = n; return n; };
// Aufnahme abspielen. o: t Zeitpunkt · gain · rate Tonhöhe · rate2 Tonhöhe am Ende · dest · lp/hp Filter · off Einstieg · len Länge · loop
function smp(name, o = {}) {
  const S = name && SND[name]; if (!S) return null; const t = o.t || now(), s = ctx.createBufferSource(), rate = o.rate || 1, gain = o.gain === undefined ? 1 : o.gain, off = S.off + (o.off || 0), full = Math.max(0.02, S.end - off), len = Math.min(o.len || 99, full);
  s.buffer = S.b; s.playbackRate.setValueAtTime(rate, t); if (o.rate2) s.playbackRate.linearRampToValueAtTime(o.rate2, t + len / rate);
  let last = s; for (const [type, f] of [['lowpass', o.lp], ['highpass', o.hp]]) if (f) { const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; last.connect(fl); last = fl; }
  const g = ctx.createGain(); last.connect(g); g.connect(o.dest || dry);
  if (o.loop) { g.gain.value = gain; s.loop = true; s.loopStart = S.off; s.loopEnd = S.end; s.start(t, S.off + Math.random() * (S.end - S.off) * 0.9); return { s, g, dur: 0 }; }
  const real = len / rate;
  if (o.off) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.04); } else g.gain.setValueAtTime(gain, t);
  if (len < full - 0.01) { g.gain.setValueAtTime(gain, t + Math.max(0.05, real - 0.08)); g.gain.linearRampToValueAtTime(0.0001, t + real); }
  s.start(t, off, len); return { s, g, dur: real };
}
// Schüsse aus Aufnahmen der passenden Waffenart (Free Firearm Sound Library): near = dicht an der Mündung aufgenommen (der Knall),
// far = aus mittlerer Entfernung (Körper des Schusses und sein Echo im Freien). rate: Tonhöhe · g: Lautstärke · sub: Anteil des berechneten Druckstoßes
const SHOT_S = {
  pistol:  { near: 'gs_p', far: 'gt_p', rate: 1.0, g: 1.0, sub: 0.5 },                    // Walther PPQ, 9 mm
  smg:     { near: 'gs_m', far: 'gt_m', rate: 1.04, g: 0.9, sub: 0.4, thin: 0.6 },        // Carl Gustav M45, 9 mm
  rifle:   { near: 'gs_r', far: 'gt_r', rate: 1.0, g: 1.05, sub: 0.6 },                   // AR-15/M4, 5,56 mm
  shotgun: { near: 'gs_s', far: 'gt_s', rate: 0.94, g: 1.15, sub: 0.8 },                  // Pumpflinten Kaliber 12
  magnum:  { near: 'gs_g', far: 'gt_g', rate: 0.86, g: 1.15, sub: 0.8, extra: 'gs_h' },   // Revolver .38 Special, darunter eine .45er Pistole, beides tiefer gespielt
};
// Handgriffe an der Waffe: Aufnahme, Tonhöhe, Lautstärke, Verzögerung
const CLICK_S = {
  magout: [['mclick', 1.1, 0.7], ['rl_clip', 1.25, 0.35, 0.06]], magin: [['rl_clip', 0.95, 0.7], ['mlatch', 1.2, 0.4, 0.07]], rack: [['rl_cock', 1.3, 0.6]], shell: [['rl_clip', 0.8, 0.7], ['mclick', 0.8, 0.4, 0.05]],
  pump1: [['rl_rack', 0.9, 0.7]], pump2: [['mlatch', 0.75, 0.6]], cyl: [['mclick', 1.4, 0.6], ['mlatch', 1.3, 0.5, 0.12]], mag: [['mclick', 1, 0.7]],
};
// Einschläge: Gruppe, Tonhöhe, Lautstärke
const IMPACT_S = {
  flesh: [['im_pm', 0.9, 0.9], ['sq_', 1.0, 0.7]], metal: [['im_metl', 1.1, 0.9]], car: [['im_metm', 0.9, 0.9], ['im_tin', 0.8, 0.5]], glass: [['im_gll', 1, 0.9]], wood: [['im_wood', 1, 1]], stone: [['im_mine', 1.1, 0.6]],
};
// Stimmen der Befallenen aus Aufnahmen: Auswahl, Tonhöhe von–bis, Lautstärke, end: Tonhöhe sackt zum Ende ab
const ZL = ['zg_1', 'zg_7', 'zg_8', 'zg_9', 'zg_12', 'zg_13', 'zg_19', 'zg_20'], ZM = ['zg_2', 'zg_5', 'zg_10', 'zg_11', 'zg_14', 'zg_15', 'zg_16', 'zg_17', 'zg_18', 'zg_21'], ZS = ['zg_3', 'zg_4', 'zg_6'];
const VOICE_S = {
  moan:   { n: [...ZL, 'zm_1', 'zo_1'], r: [0.8, 0.98], g: 0.55 },
  groan:  { n: [...ZM, 'zo_2'], r: [0.85, 1.05], g: 0.55 },
  growl:  { n: [...ZS, ...ZM.slice(0, 4), 'zo_3', 'zo_4'], r: [0.7, 0.88], g: 0.55 },
  alert:  { n: ['zo_3', 'zo_4', 'zo_5', 'zr_4', 'zr_5', ...ZS], r: [1.0, 1.2], g: 0.62 },
  shriek: { n: ['zr_4', 'zr_5', 'zo_3'], r: [1.25, 1.5], g: 0.68 },
  roar:   { n: ['zr_1', 'zr_2', 'zr_3'], r: [0.78, 0.92], g: 0.65 },
  boss:   { n: ['zr_1', 'zr_2', 'zr_3'], r: [0.55, 0.66], g: 0.9, dbl: 1 },
  die:    { n: ['zo_1', 'zo_2', ...ZM.slice(4)], r: [0.95, 1.1], g: 0.62, end: 0.62 },
  gurgle: { n: ['pg_1', 'pg_3', 'pg_5', 'pg_7', 'pg_8', 'pg_10'], r: [0.5, 0.62], g: 0.5, end: 0.7 },
  pain:   { n: ['pg_2', 'pg_4', 'pg_6', 'pg_9', 'zo_5'], r: [0.85, 1.1], g: 0.72 },
  scream: { n: ['zr_4', 'zr_5', 'pg_9', 'pg_4', 'zo_3', 'zo_5'], r: [1.0, 1.28], g: 0.85 },
  bite:   { n: ['pg_1', 'pg_3', 'pg_5', 'zr_5', 'zo_4'], r: [0.8, 1.0], g: 0.55 },
  spit:   { n: ['ga_1', 'ga_2', 'pg_2', 'pg_6'], r: [0.8, 1.0], g: 0.55 },
};
// Geräuschkulisse je Schauplatz: Aufnahme, Lautstärke, Tonhöhe (läuft als Schleife)
const BEDS = { city: [['rain_1', 0.11, 1], ['wind_1', 0.07, 0.9]], cityday: [['wind_1', 0.1, 1]], forest: [['rain_1', 0.12, 1], ['wind_2', 0.06, 0.85]], sewer: [['wind_2', 0.05, 0.55]], sanatorium: [['wind_2', 0.045, 0.7]] };

// ---------- Begleitmusik ----------
// Langsame Akkordfolge in Moll: d – B – g – A. b: Bass, p: drei Stimmen der Streicherfläche, m: Tonfolgen für das Klavier (Halbtöne über D2)
const KEYS = { city: 0, cityday: 0, sanatorium: -2, sewer: -3, lab: -1, forest: 2 };
const CH = [
  { b: 0,  p: [12, 19, 27], m: [[31, 36, 39, 38], [27, 31, 36], [36, 38, 39, 43]] },
  { b: -4, p: [12, 20, 27], m: [[36, 39, 32], [32, 36, 39, 36], [39, 36, 32]] },
  { b: -7, p: [12, 20, 29], m: [[29, 32, 36], [36, 32, 29, 31], [32, 36, 41]] },
  { b: -5, p: [11, 19, 26], m: [[38, 35, 31], [31, 35, 38, 41], [35, 38, 31]] },
];
function chord(ch, t0, dur, hz, v) {
  const a = Math.min(2.2, dur * 0.4), end = t0 + dur + 2.6;
  for (const n of ch.p) for (const det of [0.996, 1.004]) { // Streicherfläche: je Ton zwei leicht verstimmte Sägezähne hinter einem Tiefpass
    const o = ctx.createOscillator(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = hz(n) * det; fl.type = 'lowpass'; fl.Q.value = 0.6;
    fl.frequency.setValueAtTime(500, t0); fl.frequency.linearRampToValueAtTime(1100 + 700 * v, t0 + dur * 0.5); fl.frequency.linearRampToValueAtTime(600, end);
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.03, t0 + a); g.gain.setValueAtTime(0.03, t0 + dur); g.gain.linearRampToValueAtTime(0.0001, end);
    o.connect(fl); fl.connect(g); g.connect(musE); o.start(t0); o.stop(end + 0.05); }
  // Bass: Grundton, eine Oktave höher leise mit, damit er auch auf kleinen Lautsprechern zu hören ist
  for (const [k, gn, type] of [[1, 0.09, 'sine'], [2, 0.06, 'triangle']]) { const o = ctx.createOscillator(), g = ctx.createGain(), a2 = Math.min(0.8, dur * 0.3); o.type = type; o.frequency.value = hz(ch.b) * k;
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(gn, t0 + a2); g.gain.setValueAtTime(gn, t0 + Math.max(a2, dur - 0.3)); g.gain.linearRampToValueAtTime(0.0001, t0 + dur + 0.9); o.connect(g); g.connect(musE); o.start(t0); o.stop(t0 + dur + 1); }
}
// Weicher Klavierton: Grundton und zwei Obertöne, die schneller verklingen
function piano(f, t0, g) { for (const [k, a, d] of [[1, 1, 2.8], [2, 0.3, 1.4], [3, 0.1, 0.7]]) tone(t0, d, { f: f * k * (k > 1 ? 1.002 : 1), gain: g * a, a: 0.006, dest: musP }); }

// iPhone und iPad schalten Web-Ton stumm, sobald der Stummschalter an ist. Die Seite meldet sich deshalb
// als Wiedergabe an (wie ein Musikspieler); auf älteren Geräten erzwingt das ein stummes <audio>-Element.
let keepAlive = null, hooked = false, demoTimer = 0; const earPos = { x: 0, y: 1.6, z: 0, fx: 0, fz: -1 };
function unmute() {
  try { if (navigator.audioSession) { if (navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; return; } } catch (e) { /* nicht unterstützt */ }
  if (keepAlive || !/iP(hone|ad|od)/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))) return;
  try {
    const n = 4000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), str = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); str(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
    let bin = ''; for (const c of b) bin += String.fromCharCode(c);
    keepAlive = document.createElement('audio'); keepAlive.loop = true; keepAlive.setAttribute('playsinline', ''); keepAlive.src = 'data:audio/wav;base64,' + btoa(bin);
    const p = keepAlive.play(); if (p && p.catch) p.catch(() => { keepAlive = null; });
  } catch (e) { keepAlive = null; }
}

export const Audio = {
  ready: false, held: false,
  init() {
    unmute();
    if (!hooked) { // Safari hält den Ton nach Anruf, App-Wechsel oder Bildschirmsperre an: bei der nächsten Eingabe wieder starten
      hooked = true; const kick = () => { unmute(); if (!this.held) this.resume(); };
      for (const ev of ['pointerdown', 'touchend', 'keydown']) addEventListener(ev, kick, { capture: true, passive: true });
      document.addEventListener('visibilitychange', () => { if (!document.hidden && !this.held) this.resume(); });
    }
    if (ctx) { if (!this.held) this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC({ latencyHint: 'interactive' });
    master = ctx.createGain(); master.gain.value = G.settings.volume;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.2;
    // „Ohr“: nach nahen Explosionen läuft der Ton kurz über einen Tiefpass; sonst geht er unverändert durch
    ear = ctx.createBiquadFilter(); ear.type = 'lowpass'; ear.frequency.value = 2000; ear.Q.value = 0.5; earOut = comp; earDry = ctx.createGain(); earWet = ctx.createGain(); earWet.gain.value = 0;
    master.connect(earDry); earDry.connect(comp); master.connect(ear); ear.connect(earWet); earWet.connect(comp); const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -2.5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08; comp.connect(lim); lim.connect(ctx.destination);
    dry = ctx.createGain(); dry.connect(master);
    conv = ctx.createConvolver(); conv.buffer = impulse(2.2, 0.35); wet = ctx.createGain(); wet.gain.value = 0.9; conv.connect(master);
    // Raumklang nach Umgebung: großer Hall des Kapitels und ein kurzer, heller Hall enger Räume; update() mischt je nach freier Weite um das Ohr
    convBig = ctx.createGain(); convSmall = ctx.createGain(); convSmall.gain.value = 0; conv2 = ctx.createConvolver(); conv2.buffer = impulse(0.5, 0.75); wet.connect(convBig); convBig.connect(conv); wet.connect(convSmall); convSmall.connect(conv2); conv2.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.46; musicBus.connect(master);
    const ws = ctx.createWaveShaper(); ws.curve = curve(2.6); shotBus = ctx.createGain(); shotBus.connect(ws); ws.connect(bus(0.55, 0.8));
    bellBus = bus(1.1, 1);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.ready = true; this.resume();
    loadPack(() => { if (ambTheme) this.startAmbient(ambTheme); });
  },
  resume() { this.held = false; if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); },
  suspend() { this.held = true; if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); },
  state() { return ctx ? ctx.state : 'aus'; },
  samples() { return { state: sndState, n: Object.keys(SND).length }; }, // 2 = Aufnahmen geladen
  // ---------- Klangtest im Menü ----------
  names() { return Object.keys(SND).sort((a, b) => a.localeCompare(b, 'de', { numeric: true })); },
  play(name) { if (!this.ready) return 0; const r = smp(name, { gain: 0.8, len: 6 }); return r ? r.dur : 0; },   // eine einzelne Aufnahme, unverändert
  front(d = 2.5) { return { x: earPos.x + earPos.fx * d, y: earPos.y, z: earPos.z + earPos.fz * d }; },           // Punkt vor dem Ohr des Spielers
  demo(mode) { // Begleitmusik zum Anhören: 'city' | 'inside' | 'wild' ruhig, 'fight' Kampf, 'boss' Endkampf, 'score' die berechnete Begleitung, 'off' zurück zur Menümusik
    if (demoTimer) { clearInterval(demoTimer); demoTimer = 0; } G.tension = 0; bossNow = false;
    if (!this.ready) return; if (mode === 'off') { this.startAmbient('menu'); return; }
    const hot = mode === 'fight' || mode === 'boss'; this.demoCalm = mode === 'score' ? null : { inside: 'mu_inside', wild: 'mu_wild' }[mode] || 'mu_city';
    G.tension = hot ? 1 : 0; bossNow = mode === 'boss'; if (bossNow) loadTrack('mu_boss'); this.startAmbient('demo');
    demoTimer = setInterval(() => { G.tension = hot ? 1 : 0; this.update(0.05, 100, mode === 'boss'); }, 50);
  },
  // für Prüfungen: wie stark eine Quelle an diesem Ort verdeckt wäre (0, 0.5 oder 1); welche Umgebungsaufnahme läuft und wie offen der Raum ist
  occlusion(pos) { return occlusion(pos); },
  ambience() { return { ev: this.evName || null, evN: this.evCount || 0, events: evList ? evList.filter((e) => TRK[e[0]]).length : 0, on: this.ambOn || null, room: this.room === undefined ? -1 : this.room, loaded: !!(this.ambOn && TRK[this.ambOn]) }; },
  music() { return { tracks: Object.keys(TRK), calm: rec ? rec.calm.name : null, fight: rec && rec.fight ? rec.fight.name : null, playing: rec ? [rec.calm, rec.fight].filter((L) => L && L.next).map((L) => L.name) : [] }; },
  // Testton für die Einstellungen: zwei klare Töne; in der Pause wird der Ton danach wieder angehalten
  test() {
    this.init(); if (!this.ready) return; const h = this.held; this.resume();
    const t = now() + 0.05; tone(t, 0.25, { f: 660, gain: 0.4, dest: master }); tone(t + 0.22, 0.4, { f: 880, gain: 0.4, dest: master });
    if (h) setTimeout(() => { if (G.mode === 'pause') this.suspend(); }, 1100);
  },
  setVolume(v) { if (master) master.gain.setTargetAtTime(v, now(), 0.05); },
  setReverb(seconds, tone = 0.35) { if (conv) conv.buffer = impulse(seconds, tone); },

  listener(pos, fx, fy, fz) {
    earPos.x = pos.x; earPos.y = pos.y; earPos.z = pos.z; earPos.fx = fx; earPos.fz = fz; EAR.x = pos.x; EAR.z = pos.z; EAR.set = true;
    if (!this.ready) return; const l = ctx.listener;
    if (l.positionX) { l.positionX.value = pos.x; l.positionY.value = pos.y; l.positionZ.value = pos.z; l.forwardX.value = fx; l.forwardY.value = fy; l.forwardZ.value = fz; l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0; }
    else { l.setPosition(pos.x, pos.y, pos.z); l.setOrientation(fx, fy, fz, 0, 1, 0); }
  },

  // ---------- Waffen ----------
  shot(kind) {
    if (!this.ready) return; const s = SHOTS[kind], t = now(), d = shotBus, det = rand(0.94, 1.06), v = rand(0.92, 1.05);
    const R = SHOT_S[kind], real = !!(R && GRP[R.near] && GRP[R.far]), k = real ? 0.12 : 1; // mit Aufnahmen bleibt von den berechneten Schichten fast nur der Druckstoß
    if (real) { const r = R.rate * det;
      smp(one(R.near), { t, rate: r, gain: R.g * v, dest: d }); if (R.extra && GRP[R.extra]) smp(one(R.extra), { t, rate: r * 0.9, gain: 0.7 * v, dest: d });
      if (this.open) smp(one(R.far), { t, rate: r, gain: 0.85 * v * (R.thin || 1), dest: d });   // im Freien mit dem aufgenommenen Echo
      else smp(one(R.far), { t, rate: r, gain: 0.8 * v, len: 0.28, dest: d }); }                 // im Raum nur der Anfang, den Hall liefert der Raum
    noise(t, 0.012, { type: 'highpass', f: 900, gain: 1.5 * s.crack[1] * v * k, dest: d, a: 0.0006 });                      // Knall: sehr kurzer, breiter Schlag
    noise(t, s.crack[2], { type: 'highpass', f: s.crack[0] * det, gain: s.crack[1] * v * k, dest: d });
    noise(t, s.body[3], { f: s.body[0] * det, f2: s.body[1], gain: s.body[2] * v * k, dest: d, q: 1.2 });                    // Mündungsknall
    noise(t + 0.002, s.bark[3], { type: 'bandpass', f: s.bark[0] * det, f2: s.bark[0] * 0.6, q: s.bark[1], gain: s.bark[2] * v * k, dest: d }); // Eigenklang
    tone(t, s.thump[3], { f: s.thump[0] * det, f2: s.thump[1], gain: s.thump[2] * (real ? R.sub : 1), dest: d });           // Druckwelle
    tone(t, s.thump[3] * 0.6, { f: s.thump[0] * 2.1 * det, f2: s.thump[1] * 1.6, gain: s.thump[2] * 0.3 * (real ? R.sub : 1), dest: d, type: 'triangle' });
    if (s.mech) { const m = bus(0.15, 1.4); for (const [dt, k2] of [[s.mech[0], 1], [s.mech[0] * 1.9, 0.78]]) { noise(t + dt, 0.014, { type: 'bandpass', f: s.mech[1] * k2 * det, q: 3, gain: s.mech[2], dest: m, a: 0.0008 }); tone(t + dt, 0.03, { f: s.mech[1] * 0.62 * k2, gain: s.mech[2] * 0.22, type: 'triangle', dest: m }); } } // Verschluss läuft zurück und vor
    if (this.open) { // im Freien: Rückwurf von den Fassaden, dann langes Ausrollen (mit Aufnahmen steckt das Echo schon in der Aufnahme)
      if (!real) for (const [dl, g, f] of [[rand(0.1, 0.15), 0.3, 1500], [rand(0.24, 0.33), 0.2, 950], [rand(0.45, 0.62), 0.12, 620]]) noise(t + dl, 0.14 + dl * 0.35, { f, f2: f * 0.3, gain: g * s.body[2], dest: dry, a: 0.012 });
      noise(t + 0.05, s.tail * 2.4, { f: 700, f2: 90, gain: real ? 0.05 : 0.15, dest: wet });
    } else { noise(t + 0.03, s.tail, { f: 900, f2: 180, gain: real ? 0.08 : 0.17, dest: wet }); noise(t + 0.02, 0.09, { type: 'bandpass', f: 600, q: 1, gain: (real ? 0.1 : 0.2) * s.body[2], dest: wet }); } // im Raum: dichter Hall
  },
  dry_() { if (!this.ready) return; const t = now(); noise(t, 0.025, { type: 'bandpass', f: 3200, q: 6, gain: 1.2 }); tone(t, 0.03, { f: 1400, gain: 0.2, type: 'square' }); },
  // Handgriffe an der Waffe: jeder besteht aus Gleiten, Anschlag und kurzem Nachklingen des Metalls
  click(kind = 'mag') {
    if (!this.ready) return; const t = now(), C = CLICK_S[kind], real = !!C && C.every((x) => SND[x[0]]), d = bus(0.22, real ? 0.8 : 2.2);
    if (real) { const m = bus(0.22, 0.6); for (const [n, rate, g, dl] of C) smp(n, { t: t + (dl || 0), rate: rate * rand(0.96, 1.04), gain: g, dest: m }); }
    const tick = (tt, f, g, len = 0.02, q = 4) => noise(tt, len, { type: 'bandpass', f: f * rand(0.95, 1.05), q, gain: g, dest: d, a: 0.0008 });
    const ring = (tt, fs, g, len) => { for (const f of fs) tone(tt, len * rand(0.8, 1.25), { f: f * rand(0.98, 1.02), gain: g / fs.length, dest: d }); };
    const thud = (tt, f, g, len = 0.06) => tone(tt, len, { f, f2: f * 0.55, gain: g, dest: d });
    const scrape = (tt, len, f1, f2, g) => noise(tt, len, { type: 'bandpass', f: f1, f2, q: 1.6, gain: g, dest: d, a: len * 0.3 });
    switch (kind) {
      case 'cloth': noise(t, 0.16, { type: 'bandpass', f: 700, q: 0.8, gain: 0.12, dest: d, a: 0.04 }); break;
      case 'magout': tick(t, 3800, 0.5, 0.012, 6); ring(t, [2650, 4100], 0.1, 0.03); scrape(t + 0.03, 0.11, 1400, 2600, 0.2); thud(t + 0.13, 210, 0.2, 0.05); tick(t + 0.135, 1500, 0.3, 0.02, 2); break; // Halter drücken, Magazin gleitet heraus
      case 'magin': tick(t, 1900, 0.25, 0.015, 3); scrape(t + 0.02, 0.07, 2400, 1300, 0.22); thud(t + 0.09, 170, 0.45, 0.07); tick(t + 0.09, 2600, 0.7, 0.018, 5); ring(t + 0.09, [1850, 3100, 4700], 0.16, 0.05); break; // ansetzen, hochschieben, einrasten
      case 'rack': scrape(t, 0.07, 1800, 3600, 0.3); tick(t + 0.07, 2300, 0.55, 0.016, 4); ring(t + 0.07, [2100, 3300], 0.1, 0.04); scrape(t + 0.1, 0.035, 3800, 2200, 0.3); tick(t + 0.14, 3100, 0.85, 0.02, 4); thud(t + 0.14, 240, 0.35, 0.05); ring(t + 0.14, [2450, 3900, 5600], 0.2, 0.07); break; // Verschluss zurück und vor
      case 'shell': scrape(t, 0.06, 1100, 1900, 0.25); tick(t + 0.065, 1500, 0.55, 0.02, 3); thud(t + 0.065, 190, 0.3, 0.05); ring(t + 0.07, [1300, 2900], 0.08, 0.04); break; // Patrone in die Röhre
      case 'pump1': scrape(t, 0.08, 700, 1500, 0.4); tick(t + 0.08, 1100, 0.8, 0.025, 2.5); thud(t + 0.08, 150, 0.5, 0.07); ring(t + 0.08, [980, 1750, 2900], 0.16, 0.06); break; // Vorderschaft zurück
      case 'pump2': scrape(t, 0.07, 1500, 800, 0.4); tick(t + 0.07, 1500, 0.9, 0.025, 2.5); thud(t + 0.07, 180, 0.55, 0.07); ring(t + 0.07, [1250, 2150, 3400], 0.2, 0.08); break; // vor, verriegelt
      case 'cyl': for (let i = 0; i < 3; i++) tick(t + i * 0.035, 4200 + i * 300, 0.3, 0.008, 7); tick(t + 0.12, 3000, 0.6, 0.014, 5); ring(t + 0.12, [3400, 5200, 7100], 0.14, 0.06); thud(t + 0.12, 260, 0.2, 0.04); break; // Trommel: Rasten, Anschlag
      default: tick(t, 2000, 0.55, 0.03, 5); tone(t, 0.05, { f: 1000, f2: 600, gain: 0.12, type: 'triangle', dest: d });
    }
  },
  shell(kind) {
    if (!this.ready) return;
    if (GRP['casing_']) { smp(one('casing_'), { t: now() + rand(0.3, 0.45), rate: kind === 'rifle' ? rand(0.8, 0.9) : rand(0.95, 1.15), gain: 0.22, len: 1.1, dest: bus(0.4, 1) }); return; }
    const t = now() + rand(0.25, 0.4), d = bus(0.5, 1.6), f = kind === 'shotgun' ? 700 : rand(3400, 4600);
    for (let i = 0; i < 3; i++) tone(t + i * rand(0.07, 0.11), 0.05, { f: f * (1 + i * 0.07), gain: 0.09 / (i + 1), dest: d, type: kind === 'shotgun' ? 'triangle' : 'sine' });
  },
  swing() { if (!this.ready) return; const t = now(); if (GRP['swish_']) smp(one('swish_'), { rate: rand(0.85, 1.05), gain: 0.2 }); noise(t, 0.16, { type: 'bandpass', f: 500, f2: 2400, q: 1.5, gain: 1.6, a: 0.03 }); noise(t + 0.02, 0.1, { type: 'highpass', f: 3500, gain: 0.25, a: 0.03 }); },
  impact(pos, kind) {
    if (!this.ready) return; const t = now(), I = IMPACT_S[kind] || IMPACT_S.stone;
    if (I.every((x) => GRP[x[0]])) { const ps = at(pos, 0.3, 0.5); for (const [g, rate, vol] of I) smp(one(g), { t, rate: rate * rand(0.9, 1.12), gain: vol, dest: ps }); return; }
    const p = at(pos, 0.6, 0.5);
    if (kind === 'flesh') { noise(t, 0.09, { f: 900, f2: 200, gain: 0.7, dest: p, q: 3 }); noise(t + 0.01, 0.12, { type: 'bandpass', f: 400, f2: 1500, q: 4, gain: 0.3, dest: p }); }
    else if (kind === 'metal') { tone(t, 0.14, { f: rand(1800, 3200), gain: 0.25, dest: p, type: 'triangle' }); noise(t, 0.04, { type: 'highpass', f: 3000, gain: 0.4, dest: p }); }
    else if (kind === 'car') { const f = rand(380, 620); noise(t, 0.03, { type: 'bandpass', f: 2400, q: 2, gain: 0.7, dest: p }); tone(t, 0.09, { f: 190, f2: 110, gain: 0.5, dest: p }); for (const k of [1, 2.76, 5.4]) tone(t, rand(0.12, 0.22), { f: f * k, gain: 0.16 / k, dest: p }); } // Blech: dumpfer Schlag, der kurz nachscheppert
    else if (kind === 'glass') { noise(t, 0.05, { type: 'highpass', f: 4500, gain: 0.7, dest: p }); for (let i = 0; i < 6; i++) tone(t + 0.02 + i * rand(0.02, 0.05), rand(0.05, 0.12), { f: rand(3200, 7200), gain: 0.1, dest: p }); } // Glas: Knacken, dann rieselnde Splitter
    else if (kind === 'wood') { noise(t, 0.05, { type: 'bandpass', f: rand(500, 900), q: 2, gain: 0.8, dest: p }); tone(t, 0.07, { f: 240, f2: 130, gain: 0.35, dest: p }); noise(t + 0.01, 0.09, { type: 'bandpass', f: 2600, q: 1, gain: 0.15, dest: p }); }
    else { noise(t, 0.07, { type: 'bandpass', f: rand(900, 1800), q: 1, gain: 0.6, dest: p }); noise(t, 0.2, { f: 500, f2: 150, gain: 0.2, dest: p }); }
  },
  headshot() { if (!this.ready) return; const t = now(); if (GRP['im_ph'] && GRP['sq_']) { smp(one('im_ph'), { rate: rand(0.8, 0.95), gain: 0.6 }); smp(one('sq_'), { t: t + 0.015, rate: rand(0.7, 0.9), gain: 0.55 }); tone(t, 0.12, { f: 220, f2: 60, gain: 0.4 }); return; } noise(t, 0.16, { f: 1400, f2: 160, gain: 0.8, q: 4 }); tone(t, 0.12, { f: 220, f2: 60, gain: 0.5 }); noise(t + 0.02, 0.3, { type: 'bandpass', f: 500, f2: 2200, q: 5, gain: 0.25 }); },
  // Explosion in Schichten: harter Knall, Druckstoß im Bass, grollender Körper, prasselnde Trümmer, Nachhall oder Echo
  explosion(pos, k = 1) {
    if (!this.ready) return; const t = now(), p = at(pos, 0.45 * Math.min(1.3, k), 0.9, 4, 1.1), real = !!(GRP['ex_'] && GRP['fw_']), q = real ? 0.3 : 1;
    if (real) { // Aufnahmen: harter Knall, Körper, dasselbe tiefer als Grollen, Druckstoß
      const r = rand(0.85, 1.0);
      smp(one('fw_'), { t, rate: r * 0.8, gain: 0.85, dest: p }); smp(one('ex_'), { t, rate: r, gain: 0.95, dest: p }); smp(one('ex_'), { t: t + 0.03, rate: r * 0.55, gain: 0.7, lp: 500, dest: p });
      if (SND.ex_sub) smp('ex_sub', { t, rate: 0.8, gain: 0.6, dest: p });
      if (k > 1.1 && GRP['crash_']) smp(one('crash_'), { t: t + 0.06, rate: rand(0.7, 0.9), gain: 0.5, dest: p }); // Blech und Glas fliegen
    }
    noise(t, 0.05, { type: 'highpass', f: 2200, gain: 1.5 * q, a: 0.001, dest: p });             // Knall
    noise(t, 0.12, { type: 'bandpass', f: 900, q: 0.6, gain: 1.3 * q, a: 0.001, dest: p });
    tone(t, 1.1 * k, { f: 110, f2: 22, gain: real ? 1.1 : 1.6, dest: p }); tone(t, 0.5, { f: 58, f2: 30, gain: real ? 0.8 : 1.1, type: 'triangle', dest: p }); // Druckstoß
    noise(t + 0.01, 1.7 * k, { f: 2600, f2: 55, gain: 1.4 * q, dest: p });                        // Körper, der dumpf ausrollt
    noise(t + 0.12, 2.4, { f: 520, f2: 70, gain: 0.45 * q, dest: p });                            // Grollen
    for (let i = 0; i < 9; i++) { const d = 0.25 + Math.random() * 1.5; noise(t + d, 0.05 + Math.random() * 0.07, { type: 'bandpass', f: 1400 + Math.random() * 3600, q: 3, gain: (0.1 + Math.random() * 0.14) * (real ? 0.6 : 1), dest: p }); } // Trümmer prasseln
    if (this.open) { for (const [d, g] of [[0.34, 0.34], [0.62, 0.2], [0.98, 0.11]]) { if (real) smp(one('fw_'), { t: t + d, rate: 0.6, gain: g * 0.9, lp: 1100, dest: p }); else noise(t + d, 0.9, { f: 900, f2: 110, gain: g, a: 0.03, dest: p }); } }   // Echo von den Fassaden
    else noise(t + 0.15, 2.6, { f: 420, f2: 70, gain: 0.34, dest: wet });
  },
  // Die Granate schlägt auf: kurzes, hartes Klacken von Stahl
  bounce(pos, v = 1) {
    if (!this.ready) return; const t = now(), p = at(pos, 0.4 * v, 0.5);
    tone(t, 0.05, { f: 2900 + Math.random() * 500, type: 'triangle', gain: 0.5, a: 0.001, dest: p }); tone(t, 0.09, { f: 1350 + Math.random() * 200, gain: 0.35, a: 0.001, dest: p }); noise(t, 0.03, { type: 'highpass', f: 3000, gain: 0.4, a: 0.001, dest: p }); tone(t, 0.06, { f: 190, f2: 90, gain: 0.5, dest: p });
  },
  // Splint ziehen, Bügel springt ab, Wurf
  pin() {
    if (!this.ready) return; const t = now();
    noise(t, 0.03, { type: 'highpass', f: 4200, gain: 0.22, a: 0.001 }); tone(t + 0.01, 0.07, { f: 3300, f2: 2500, type: 'triangle', gain: 0.12, a: 0.001 });
    tone(t + 0.19, 0.05, { f: 2100, type: 'triangle', gain: 0.16, a: 0.001 }); noise(t + 0.19, 0.025, { type: 'bandpass', f: 2600, q: 2, gain: 0.25, a: 0.001 });
    noise(t + 0.24, 0.22, { type: 'bandpass', f: 700, f2: 300, q: 0.8, gain: 0.16, a: 0.05 });   // Ärmel und Schwung
  },
  // Nach einer nahen Explosion: die Welt klingt dumpf, ein hoher Pfeifton bleibt kurz im Ohr
  deafen(k = 1) {
    if (!this.ready || !ear) return; const t = now(), dur = 1.2 + 3.2 * k;
    ear.frequency.cancelScheduledValues(t); ear.frequency.setValueAtTime(Math.max(380, 2600 - 2200 * k), t + 0.02); ear.frequency.exponentialRampToValueAtTime(9000, t + dur);
    const m = Math.min(1, 0.4 + k * 0.6); for (const [g, a, b] of [[earWet, m, 0], [earDry, 1 - m, 1]]) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(a, t + 0.03); g.gain.setValueAtTime(a, t + dur * 0.35); g.gain.linearRampToValueAtTime(b, t + dur); }
    if (k > 0.45) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = 3900 + Math.random() * 500; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035 * k, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.9); o.connect(g); g.connect(earOut); o.start(t); o.stop(t + dur); }
  },

  // ---------- Spieler ----------
  // Schritt: dumpfer Absatz und kurzes Abrollen der Sohle, nur aus Rauschen und ohne Tonhöhenfahrt – jeder Schritt klingt etwas anders
  step(surface, run) {
    if (!this.ready) return; const t = now(), k = rand(0.86, 1.16), d = bus(0.14, (run ? 2.2 : 1.6) * rand(0.8, 1.1));
    const F = { tile: ['fs_con', 1.12, 240], concrete: ['fs_con', 0.95, 200], metal: ['fs_con', 1.0, 215], dirt: ['fs_grass', 1, 150] }[surface] || ['fs_con', 1, 220];
    if (surface === 'water' && GRP['splash_']) { smp(one('splash_'), { t, rate: rand(1.1, 1.4), gain: 0.17, dest: d }); return; }
    if (surface !== 'water' && GRP[F[0]]) { // Aufnahme eines Schritts, darunter ein kurzer dumpfer Absatz für das Gewicht
      smp(one(F[0]), { t, rate: F[1] * k, gain: 0.25, dest: d }); noise(t, 0.05, { f: F[2] * k, q: 0.5, gain: 0.3, dest: d, a: 0.004 });
      if (surface === 'dirt' && GRP['fs_dirt']) smp(one('fs_dirt'), { t: t + 0.01, rate: k, gain: 0.1, dest: d });
      // Laborboden ('metal') ist ein versiegelter, harter Boden: ein trockener Schritt ohne Blechklang. Der früher mitgespielte, tiefer gestimmte Metalleinschlag klang bei jedem Schritt wie ein Schlag auf Blech.
      return; }
    if (surface === 'water') { noise(t, 0.22, { type: 'bandpass', f: 1300 * k, f2: 500, q: 0.8, gain: 0.3, dest: d, a: 0.02 }); noise(t, 0.1, { f: 400, gain: 0.25, dest: d, a: 0.01 }); return; }
    const S = { tile: [300, 0.8, 2500, 0.1], concrete: [240, 0.9, 1800, 0.075], metal: [330, 0.7, 3100, 0.09], dirt: [190, 0.8, 950, 0.13] }[surface] || [260, 0.85, 1900, 0.08];
    noise(t, 0.05, { f: S[0] * k, q: 0.5, gain: S[1], dest: d, a: 0.004 });                                                  // Absatz
    noise(t + 0.005, 0.028, { type: 'bandpass', f: S[2] * k, q: 0.5, gain: S[3], dest: d, a: 0.003 });                        // Aufsetzen
    noise(t + (run ? 0.065 : 0.1), 0.05, { type: 'bandpass', f: S[2] * 0.55 * k, q: 0.4, gain: S[3] * 0.55, dest: d, a: 0.01 }); // Abrollen
    if (surface === 'metal') { noise(t, 0.06, { type: 'bandpass', f: rand(520, 660), q: 5, gain: 0.07, dest: d, a: 0.003 }); noise(t, 0.04, { type: 'bandpass', f: rand(1340, 1560), q: 6, gain: 0.035, dest: d, a: 0.003 }); } // Blech klirrt kurz mit
    if (surface === 'dirt') noise(t + 0.02, 0.1, { type: 'bandpass', f: 2600, q: 0.5, gain: 0.05, dest: d, a: 0.01 });
  },
  // Schritt eines Befallenen in Hörweite
  estep(pos, heavy, surface) {
    if (!this.ready || !GRP['fs_con']) return; const t = now(); if (t - lastE < 0.07) return; lastE = t;
    const p = at(pos, heavy ? 0.55 : 0.3, 0.3, 1.6, 1.6), g = surface === 'dirt' && GRP['fs_grass'] ? 'fs_grass' : 'fs_con';
    smp(one(g), { t, rate: (heavy ? 0.7 : 0.92) * rand(0.92, 1.1), gain: 1, dest: p }); if (heavy && GRP['slam_']) smp(one('slam_'), { t, rate: 0.8, gain: 0.5, dest: p });
  },
  hurt() { if (!this.ready) return; const t = now(); if (GRP['im_ph']) smp(one('im_ph'), { rate: rand(0.85, 1), gain: 0.4 }); tone(t, 0.22, { f: 180, f2: 95, gain: 0.6, type: 'sawtooth', lp: 900 }); noise(t, 0.14, { type: 'bandpass', f: 800, q: 2, gain: 0.9 }); noise(t, 0.1, { f: 300, gain: 1.2 }); },
  pickup(kind = 'ammo') {
    if (!this.ready) return; const t = now();
    if (kind === 'key') { tone(t, 0.09, { f: 1320, gain: 0.26, type: 'square', lp: 4000 }); tone(t + 0.1, 0.16, { f: 1760, gain: 0.26, type: 'square', lp: 4000 }); }
    else if (kind === 'med') { tone(t, 0.25, { f: 520, f2: 780, gain: 0.32 }); noise(t, 0.3, { type: 'highpass', f: 5000, gain: 0.12, a: 0.05 }); }
    else if (kind === 'weapon') { this.click('rack'); tone(t, 0.3, { f: 196, gain: 0.32, type: 'triangle' }); tone(t + 0.08, 0.3, { f: 294, gain: 0.28, type: 'triangle' }); }
    else { noise(t, 0.05, { type: 'bandpass', f: 2600, q: 4, gain: 1.3 }); tone(t + 0.03, 0.09, { f: 900, gain: 0.26, type: 'triangle' }); }
  },
  ui() { if (!this.ready) return; const t = now(); tone(t, 0.06, { f: 620, gain: 0.3, type: 'triangle' }); tone(t + 0.03, 0.09, { f: 930, gain: 0.16, type: 'triangle' }); },
  deny() { if (!this.ready) return; const t = now(); tone(t, 0.1, { f: 160, gain: 0.34, type: 'square', lp: 1400 }); tone(t + 0.13, 0.14, { f: 120, gain: 0.34, type: 'square', lp: 1400 }); },
  door(pos, heavy) {
    if (!this.ready) return; const t = now(), p = at(pos, 0.8, 0.6);
    if (GRP['creak_'] && GRP['door_o'] && GRP['door_c']) { smp(one('creak_'), { t, rate: heavy ? 0.7 : rand(0.9, 1.1), gain: 0.45, dest: p }); smp(one('door_o'), { t, rate: heavy ? 0.75 : 1, gain: 0.4, dest: p }); smp(one('door_c'), { t: t + 0.85, rate: heavy ? 0.7 : 1, gain: 0.5, dest: p }); if (heavy) tone(t, 0.8, { f: 55, f2: 70, gain: 0.2, dest: p, type: 'sawtooth', lp: 400, a: 0.05 }); return; }
    noise(t, 0.9, { type: 'bandpass', f: heavy ? 180 : 320, f2: heavy ? 420 : 700, q: 2.5, gain: 0.5, dest: p, a: 0.08 });
    tone(t, 0.8, { f: heavy ? 55 : 90, f2: heavy ? 70 : 130, gain: 0.25, dest: p, type: 'sawtooth', lp: 400, a: 0.05 });
    noise(t + 0.85, 0.08, { f: 500, gain: 0.6, dest: p });
  },
  heartbeat() { if (!this.ready) return; const t = now(); tone(t, 0.11, { f: 62, f2: 40, gain: 0.55 }); tone(t + 0.19, 0.13, { f: 54, f2: 36, gain: 0.4 }); tone(t, 0.07, { f: 190, f2: 110, gain: 0.16 }); tone(t + 0.19, 0.08, { f: 170, f2: 100, gain: 0.12 }); },

  // ---------- Kreaturen ----------
  // Stimme eines Befallenen: Stimmbänder (Sägezahn, eine Oktave tiefer ein zweiter), Knarren, Hauch, drei wandernde Formanten
  voice(pos, kind = 'groan', delay = 0) {
    if (!this.ready || (voices >= (kind === 'pain' || kind === 'scream' ? 11 : 7) && kind !== 'boss')) return; const t = now() + delay, P = VOICE[kind] || VOICE.groan; // Schmerzlaute gehen auch im Gedränge nicht unter
    { const V = VOICE_S[kind] || VOICE_S.groan, name = among('v_' + kind, V.n); // Aufnahme einer Stimme, in der Tonhöhe leicht verschoben – jede klingt etwas anders
      if (name) { const rate = rand(V.r[0], V.r[1]), pv = at(pos, P.vol * 0.55, kind === 'boss' ? 1 : 0.5, 4, 1.1), r = smp(name, { t, rate, rate2: V.end ? rate * V.end : 0, gain: V.g, dest: pv });
        if (V.dbl) smp(among('v_boss2', V.n), { t: t + 0.05, rate: rate * 0.75, gain: V.g * 0.7, dest: pv });
        if (kind === 'spit') noise(t + 0.2, 0.2, { type: 'bandpass', f: 2400, f2: 700, q: 2, gain: 0.5, dest: pv });
        voices++; setTimeout(() => { voices--; }, (r.dur + 0.2) * 1000); return; } }
    const f0 = rand(P.f[0], P.f[1]), dur = rand(P.d[0], P.d[1]), sz = (P.size || 1) * rand(0.94, 1.06), p = at(pos, P.vol * 0.55, kind === 'boss' ? 1 : 0.5, 4, 1.1), end = t + dur + 0.12; // deutlich leiser als ein Schuss, dafür weit zu hören
    voices++; setTimeout(() => { voices--; }, (dur + 0.2) * 1000);
    const mid = f0 * P.bend[0] * rand(0.94, 1.06), last = f0 * P.bend[1] * rand(0.9, 1.1), src = ctx.createGain();
    for (const [k, g] of [[1, 1], [0.5, 0.55]]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * k, t); o.frequency.linearRampToValueAtTime(mid * k, t + dur * 0.35); o.frequency.linearRampToValueAtTime(last * k, t + dur);
      const lfo = ctx.createOscillator(); lfo.frequency.value = rand(4.5, 9); const lg = ctx.createGain(); lg.gain.value = f0 * k * 0.06; lfo.connect(lg); lg.connect(o.frequency); // Zittern
      const og = ctx.createGain(); og.gain.value = g; o.connect(og); og.connect(src); o.start(t); lfo.start(t); o.stop(end); lfo.stop(end); }
    const ws = ctx.createWaveShaper(); ws.curve = curve(P.dr); src.connect(ws);
    // Knarren: die Stimme reißt 20- bis 40-mal je Sekunde ab; beim Sterben ein langsames Röcheln
    const am = ctx.createGain(); am.gain.value = 1 - P.fry * 0.55; const fl = ctx.createOscillator(); fl.type = P.gurgle ? 'square' : 'sawtooth'; fl.frequency.setValueAtTime(P.gurgle ? rand(10, 15) : rand(22, 40), t); fl.frequency.linearRampToValueAtTime(P.gurgle ? rand(6, 9) : rand(18, 34), t + dur);
    const fg = ctx.createGain(); fg.gain.value = P.fry * 0.55; fl.connect(fg); fg.connect(am.gain); fl.start(t); fl.stop(end); ws.connect(am);
    const g = ctx.createGain(), a = Math.min(dur * 0.18, 0.25); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + a); g.gain.setValueAtTime(0.5, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const ng = ctx.createGain(); ng.gain.value = P.br; n.connect(ng); ng.connect(g); n.start(t, Math.random()); n.stop(end); am.connect(g);
    const v0 = VOW[P.v[0]], v1 = VOW[P.v[1]];
    for (let i = 0; i < 3; i++) { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 7 - i; b.frequency.setValueAtTime(v0[i] * sz, t); b.frequency.linearRampToValueAtTime(v1[i] * sz * rand(0.92, 1.08), t + dur); const bg = ctx.createGain(); bg.gain.value = [1, 0.7, 0.35][i]; g.connect(b); b.connect(bg); bg.connect(p); }
    const lpf = ctx.createBiquadFilter(); lpf.type = 'lowpass'; lpf.frequency.value = 280 * sz; const lgain = ctx.createGain(); lgain.gain.value = 0.5; g.connect(lpf); lpf.connect(lgain); lgain.connect(p); // Brust
    if (kind === 'spit') noise(t + 0.2, 0.2, { type: 'bandpass', f: 2400, f2: 700, q: 2, gain: 0.5, dest: p });
    if (P.gurgle) noise(t + dur * 0.3, dur * 0.6, { type: 'bandpass', f: 900, f2: 350, q: 3, gain: 0.18, dest: p, a: 0.1 });
  },
  slash(pos) { if (!this.ready) return; if (GRP['knife_s']) { smp(one('knife_s'), { rate: rand(0.9, 1.1), gain: 1, dest: at(pos, 0.9, 0.3) }); return; } const t = now(), p = at(pos, 0.9, 0.3); noise(t, 0.12, { type: 'bandpass', f: 1800, f2: 500, q: 2, gain: 0.6, dest: p }); noise(t, 0.1, { f: 350, gain: 0.6, dest: p }); },
  splat(pos) { if (!this.ready) return; if (GRP['sq_']) { smp(one('sq_'), { rate: rand(0.65, 0.9), gain: 1, dest: at(pos, 0.8, 0.4) }); return; } const t = now(), p = at(pos, 0.7, 0.4); noise(t, 0.2, { type: 'bandpass', f: 700, f2: 250, q: 3, gain: 0.6, dest: p }); },
  // Umgebung: Tropfen, Ratten, Dampf, Funken, Krähen, Ketten
  drip(pos) { if (!this.ready) return; if (GRP['drip_']) { smp(one('drip_'), { off: rand(0.1, 3), len: rand(0.35, 0.8), rate: rand(0.9, 1.2), gain: 0.8, dest: at(pos, 0.5, 0.9) }); return; } const t = now(), p = at(pos, 0.5, 0.9), f = rand(900, 1500); tone(t, 0.05, { f, f2: f * 1.9, gain: 0.22, dest: p }); tone(t + 0.045, 0.09, { f: f * 0.75, f2: f * 0.5, gain: 0.1, dest: p }); },
  squeak(pos) { if (!this.ready) return; const t = now(), p = at(pos, 0.5, 0.4); for (let i = 0; i < 3; i++) tone(t + i * 0.07 + rand(0.02), 0.045, { f: rand(3400, 4600), f2: rand(2600, 3200), gain: 0.14, type: 'triangle', dest: p }); },
  scurry(pos) { if (!this.ready) return; const t = now(), p = at(pos, 0.45, 0.3); for (let i = 0; i < 7; i++) noise(t + i * 0.055, 0.02, { type: 'highpass', f: 3500, gain: 0.16, dest: p }); },
  steam(pos, dur = 1.4) { if (!this.ready) return; const t = now(), p = at(pos, 0.7, 0.5); noise(t, dur, { type: 'bandpass', f: 5200, f2: 2600, q: 0.8, gain: 0.34, a: 0.08, dest: p }); noise(t, dur * 0.8, { type: 'highpass', f: 7000, gain: 0.12, a: 0.05, dest: p }); },
  zap(pos) { if (!this.ready) return; const t = now(), p = at(pos, 0.6, 0.4); for (let i = 0; i < 3; i++) { const o = i * rand(0.03, 0.07); noise(t + o, 0.03, { type: 'highpass', f: 4200, gain: 0.5, dest: p }); tone(t + o, 0.05, { f: 100, gain: 0.2, type: 'sawtooth', lp: 2400, dest: p }); } },
  // Tiere: Taubengurren und Flügelklatschen, Vogelgezwitscher, Fledermaus, Käuzchen, Katzenfauchen, Hufe
  coo(pos) { if (!this.ready) return; const t = now(), p = at(pos, 0.5, 0.3); for (let i = 0; i < 3; i++) tone(t + i * 0.34, i === 1 ? 0.3 : 0.2, { f: rand(430, 470), f2: rand(330, 360), gain: 0.2, type: 'sine', dest: p, a: 0.04 }); },
  clatter(pos) { if (!this.ready) return; if (SND.flap_1) { const pf = at(pos, 0.7, 0.4); for (let i = 0; i < 9; i++) smp('flap_1', { t: now() + i * 0.06 + rand(0.03), rate: rand(1.4, 2.0), gain: 0.45, dest: pf }); return; } const t = now(), p = at(pos, 0.7, 0.4); for (let i = 0; i < 12; i++) noise(t + i * 0.045 + rand(0.02), 0.03, { type: 'bandpass', f: rand(1400, 2600), q: 1.2, gain: 0.3 * (1 - i / 14), dest: p, a: 0.003 }); },
  chirp(pos) { if (!this.ready) return; if (GRP['bird_']) { smp(one('bird_'), { off: rand(0.05, 0.8), len: rand(1.2, 2.4), rate: rand(0.95, 1.1), gain: 0.7, dest: at(pos, 0.5, 0.5) }); return; } const t = now(), p = at(pos, 0.45, 0.5), n = 2 + Math.floor(rand(4)), f0 = rand(2600, 4200); for (let i = 0; i < n; i++) tone(t + i * rand(0.09, 0.13), 0.06, { f: f0 * rand(0.9, 1.25), f2: f0 * rand(0.7, 1.1), gain: 0.1, type: 'sine', dest: p, a: 0.008 }); },
  batsq(pos) { if (!this.ready) return; const t = now(), p = at(pos, 0.3, 0.3); for (let i = 0; i < 4; i++) tone(t + i * 0.035, 0.018, { f: rand(7000, 9000), f2: 5200, gain: 0.07, type: 'sine', dest: p }); },
  owl(pos) { if (!this.ready) return; if (GRP['owl_']) { smp(one('owl_'), { len: 3, gain: 0.8, dest: at(pos, 0.6, 0.8) }); return; } const t = now(), p = at(pos, 0.6, 0.8); [0, 0.5, 0.72].forEach((d, i) => tone(t + d, i ? 0.22 : 0.4, { f: 370, f2: 330, gain: 0.22, type: 'sine', dest: p, a: 0.05 })); },
  hiss(pos) { if (!this.ready) return; if (SND.cat_1) smp('cat_1', { rate: rand(0.95, 1.15), gain: 0.6, dest: at(pos, 0.5, 0.3) }); const t = now(), p = at(pos, 0.5, 0.3); noise(t, 0.35, { type: 'highpass', f: 4200, gain: 0.22, dest: p, a: 0.03 }); },
  hoofs(pos) { if (!this.ready) return; const t = now(), p = at(pos, 0.6, 0.3); for (let i = 0; i < 6; i++) noise(t + i * 0.09 + (i % 2) * 0.03, 0.04, { f: 220, gain: 0.4, dest: p, a: 0.004 }); },
  caw(pos) { if (!this.ready) return; if (SND.crow_1) { const pc = at(pos, 0.9, 0.6); for (let i = 0; i < 2; i++) smp('crow_1', { t: now() + i * rand(0.55, 0.75), rate: rand(0.9, 1.08), gain: 0.5, dest: pc }); return; } const t = now(), p = at(pos, 0.9, 0.6); for (let i = 0; i < 2; i++) { tone(t + i * 0.3, 0.2, { f: rand(620, 700), f2: 430, gain: 0.3, type: 'sawtooth', lp: 2100, dest: p, a: 0.02 }); noise(t + i * 0.3, 0.2, { type: 'bandpass', f: 1500, q: 2.5, gain: 0.3, dest: p, a: 0.02 }); } },
  flap(pos) { if (!this.ready) return; if (SND.flap_1) { const pf = at(pos, 0.7, 0.4); for (let i = 0; i < 4; i++) smp('flap_1', { t: now() + i * 0.13, rate: rand(1.0, 1.3), gain: 0.7, dest: pf }); return; } const t = now(), p = at(pos, 0.7, 0.4); for (let i = 0; i < 5; i++) noise(t + i * 0.11, 0.06, { f: 900, f2: 260, gain: 0.34, dest: p, a: 0.01 }); },
  clink(pos) { if (!this.ready) return; const t = now(), p = at(pos, 0.4, 0.7); for (let i = 0; i < 2; i++) tone(t + i * rand(0.05, 0.12), 0.18, { f: rand(2300, 3900), gain: 0.1, type: 'triangle', dest: p }); },
  ignite(pos) { if (!this.ready) return; const t = now(), p = at(pos, 1.2, 0.6, 4, 1.1); noise(t, 0.9, { f: 180, f2: 1300, gain: 0.8, dest: p, a: 0.12 }); noise(t + 0.25, 1.4, { f: 900, f2: 200, gain: 0.5, dest: p, a: 0.2 }); tone(t, 0.7, { f: 70, f2: 38, gain: 0.7, dest: p, a: 0.05 }); }, // Verpuffung, wenn ein Wagen Feuer fängt
  crackle(pos) { if (!this.ready) return; if (SND.fire_1) { smp('fire_1', { off: rand(0.1, 11), len: rand(0.5, 0.9), rate: rand(0.9, 1.1), gain: 1.0, dest: at(pos, 0.7, 0.3) }); return; } const t = now(), p = at(pos, 0.6, 0.3); for (let i = 0; i < 3; i++) noise(t + rand(0.25), 0.03, { type: 'bandpass', f: rand(900, 3200), q: 2, gain: rand(0.2, 0.5), dest: p }); noise(t, 0.6, { f: 300, f2: 180, gain: 0.12, dest: p, a: 0.2 }); },
  thunder() { if (!this.ready) return; if (SND.thunder_1) { const r = rand(0.7, 0.9); smp('thunder_1', { rate: r, gain: 0.9, dest: wet }); smp('thunder_1', { rate: r, gain: 0.5 }); return; } const t = now(); noise(t, 3.5, { f: 700, f2: 50, gain: 0.9, dest: wet, a: 0.05 }); noise(t, 0.3, { f: 2500, f2: 300, gain: 0.5 }); tone(t, 2, { f: 55, f2: 28, gain: 0.5 }); },
  stinger() {
    if (!this.ready) return; const t = now(); if (GRP['sting_']) smp(one('sting_'), { gain: 1.0, dest: musicBus });
    for (const f of [311, 330, 466, 494, 698]) { const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.06, t + 1.6); fl.type = 'lowpass'; fl.frequency.setValueAtTime(300, t); fl.frequency.exponentialRampToValueAtTime(3800, t + 1.2); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.9); o.connect(fl); fl.connect(g); g.connect(musicBus); g.connect(wet); o.start(t); o.stop(t + 2); }
    tone(t, 1.2, { f: 48, f2: 30, gain: 0.7, dest: musicBus });
  },

  // ---------- Atmosphäre ----------
  startAmbient(theme) {
    if (!this.ready) return; this.stopAmbient(); ambTheme = theme; const t = now();
    const loopNoise = (type, f, q, gain, lfoRate, lfoDepth) => {
      const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(gain, t + 3);
      const l = ctx.createOscillator(); l.frequency.value = lfoRate; const lg = ctx.createGain(); lg.gain.value = lfoDepth; l.connect(lg); lg.connect(fl.frequency);
      s.connect(fl); fl.connect(g); g.connect(master); s.start(t); l.start(t); ambNodes.push(s, l, g);
    };
    const drone = (f, gain, type = 'sawtooth', lp = 180) => {
      for (const det of [0.994, 1.006]) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f * det; const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; const g = ctx.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(gain, t + 4); o.connect(fl); fl.connect(g); g.connect(master); g.connect(wet); o.start(t); ambNodes.push(o, g); }
    };
    // Schwebende Töne im mittleren Bereich: auch auf kleinen Lautsprechern hörbar, anders als der Tiefbass der Dröhnen
    const pad = (freqs, gain) => {
      for (const f of freqs) { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f * rand(0.997, 1.003); const g = ctx.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(gain, t + 5);
        const l = ctx.createOscillator(); l.frequency.value = rand(0.05, 0.14); const lg = ctx.createGain(); lg.gain.value = gain * 0.7; l.connect(lg); lg.connect(g.gain); o.connect(g); g.connect(master); g.connect(wet); o.start(t); l.start(t); ambNodes.push(o, l, g); }
    };
    const real = sndState === 2, nk = real ? 0.35 : 1; // mit Aufnahmen bleibt vom berechneten Rauschen nur ein leiser Grund; Dauertöne spielt in den Kapiteln die Musik
    if (theme === 'city') { loopNoise('bandpass', 2400, 0.4, 0.09 * nk, 0.08, 600); loopNoise('highpass', 6500, 0.5, 0.035 * nk, 0.4, 400); loopNoise('bandpass', 300, 0.7, 0.1 * nk, 0.06, 140); }
    if (theme === 'cityday') { loopNoise('bandpass', 420, 0.6, 0.085 * nk, 0.07, 180); loopNoise('bandpass', 1500, 0.5, 0.03 * nk, 0.11, 500); } // trockener Tag: Wind zwischen den Häusern, kein Regen
    if (theme === 'menu') { drone(55, 0.05); loopNoise('bandpass', 700, 0.6, 0.045, 0.06, 300); if (!TRK.mu_menu) { drone(110, 0.022, 'sawtooth', 420); pad([110, 164.8, 220], 0.04); } }
    if (theme === 'sanatorium') { loopNoise('bandpass', 320, 0.8, 0.1 * (real ? 0.25 : 1), 0.07, 140); loopNoise('bandpass', 950, 0.7, 0.04 * (real ? 0.25 : 1), 0.11, 380); }
    if (theme === 'sewer') { loopNoise('lowpass', 500, 0.5, 0.14 * (real ? 0.6 : 1), 0.05, 150); loopNoise('bandpass', 2400, 3, 0.03, 0.3, 500); }
    if (theme === 'lab') { drone(50, 0.02, 'square', 240); drone(100, 0.014, 'square', 900); loopNoise('highpass', 5200, 0.5, 0.018, 0.2, 300); loopNoise('bandpass', 1300, 0.5, 0.035, 0.09, 300); } // Netzbrummen und Lüftung
    if (theme === 'forest') { loopNoise('bandpass', 2600, 0.4, 0.1 * nk, 0.09, 700); loopNoise('bandpass', 420, 0.9, 0.1 * nk, 0.13, 220); loopNoise('highpass', 6500, 0.5, 0.035 * nk, 0.4, 400); }
    if (real) for (const [n, g, rate] of BEDS[theme] || []) { const r = smp(n, { loop: 1, gain: 0, rate, dest: master }); if (r) { r.g.gain.setValueAtTime(0, t); r.g.gain.linearRampToValueAtTime(g, t + 3); ambNodes.push(r.s, r.g); } } // Regen und Wind als Aufnahme
    if (theme === 'menu') { // langsame Glockenmelodie in Moll, endlos variiert
      const scale = [220, 246.9, 261.6, 329.6, 349.2, 415.3, 440, 523.3]; let i = 0, next = t + 1.2;
      menuTimer = setInterval(() => {
        if (!ctx || ctx.state !== 'running' || ambTheme !== 'menu' || TRK.mu_menu) return; const n = now(); if (next < n) next = n + 0.1; // mit dem aufgenommenen Stück schweigen die Glocken
        while (next < n + 0.6) {
          i = clamp(i + pick([-2, -1, -1, 1, 1, 2, 3, -3]), 0, scale.length - 1); const f = scale[i], long = Math.random() < 0.3;
          tone(next, 2.6, { f, gain: 0.2, a: 0.008, dest: bellBus }); tone(next, 1.2, { f: f * 2.01, gain: 0.05, a: 0.004, dest: bellBus }); tone(next, 0.5, { f: f * 3.02, gain: 0.02, a: 0.003, dest: bellBus });
          if (Math.random() < 0.25) tone(next, 3.4, { f: f * 0.5, gain: 0.12, a: 0.02, dest: bellBus });
          next += long ? 3.2 : pick([0.8, 1.6, 1.6]);
        }
      }, 250);
    }
    // Begleitmusik der Kapitel: eigener Bus mit Hallanteil, das Klavier bekommt mehr Raum
    const key = Math.pow(2, (KEYS[theme] || 0) / 12);
    if (theme !== 'menu') { musE = ctx.createGain(); musE.gain.value = 0; musE.gain.linearRampToValueAtTime(1, t + 2.5); musE.connect(musicBus); const w = ctx.createGain(); w.gain.value = 0.45; musE.connect(w); w.connect(wet);
      musP = ctx.createGain(); musP.connect(musE); const pw = ctx.createGain(); pw.gain.value = 0.8; musP.connect(pw); pw.connect(wet); ambNodes.push(musE, w, musP, pw); mus = { key: KEYS[theme] || 0, bar: Math.floor(rand(4)) - 1, padUntil: 0, rest: 1, ph: null }; }
    // Spannungsfläche aus eng liegenden Tönen, Lautstärke folgt G.tension
    padGain = ctx.createGain(); padGain.gain.value = 0; padGain.connect(musicBus); padGain.connect(wet);
    for (const f of [73.4 * key, 77.8 * key, 110 * key, 155.6 * key]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 500; const g = ctx.createGain(); g.gain.value = 0.05; const l = ctx.createOscillator(); l.frequency.value = rand(0.1, 0.4); const lg = ctx.createGain(); lg.gain.value = 0.03; l.connect(lg); lg.connect(g.gain); o.connect(fl); fl.connect(g); g.connect(padGain); o.start(t); l.start(t); ambNodes.push(o, l, g); }
    ambNodes.push(padGain); nextBeat = t + 0.2; step = 0;
    const calm = theme === 'demo' ? this.demoCalm : MUSIC[theme];
    // Aufgenommene Umgebung: Vögel und Krähen über dem Platz, Lüftung in der Klinik, Maschinenbrummen im Labor, Tropfen im Kanal, Nachtwald
    const amb = AMB[theme === 'city' && G.level && G.level.theme.dusk ? 'citydusk' : theme];
    evList = EVENTS[theme === 'cityday' ? 'city' : theme] || null; evT = rand(14, 30); if (evList) for (const e of evList) loadTrack(e[0]);
    if (amb) loadTrack(amb[0]).then((b) => { if (!b || ambTheme !== theme || !ctx) return; const s = ctx.createBufferSource(), g = ctx.createGain(), t1 = now(); s.buffer = b; s.loop = true; s.loopStart = AMB_PRE; s.loopEnd = b.duration - AMB_PRE;
      g.gain.value = 0; g.gain.linearRampToValueAtTime(amb[1], t1 + 4); s.connect(g); g.connect(master); const w2 = ctx.createGain(); w2.gain.value = 0.25; g.connect(w2); w2.connect(wet); s.start(t1, AMB_PRE + Math.random() * 10); ambNodes.push(s, g, w2); this.ambOn = amb[0]; });
    else this.ambOn = null;
    { const keep = theme === 'menu' ? [calm] : [calm, 'mu_fight', 'mu_boss']; if (amb) keep.push(amb[0]); if (evList) for (const e of evList) keep.push(e[0]); for (const n of Object.keys(TRK)) if (!keep.includes(n)) { delete TRK[n]; delete trkWait[n]; } } // nicht mehr gebrauchte Stücke freigeben: jedes belegt entschlüsselt rund 40 MB
    if (calm) { rec = { calm: layer(calm), fight: theme === 'menu' ? null : layer('mu_fight'), on: 0, v: 0, late: !TRK[calm] }; loadTrack(calm); if (rec.fight) loadTrack('mu_fight'); if (G.bossFight || theme === 'lab') loadTrack('mu_boss');
      recTimer = setInterval(recTick, 100); recTick(); }
  },
  stopAmbient() {
    if (menuTimer) { clearInterval(menuTimer); menuTimer = 0; }
    for (const n of ambNodes) { try { if (n.stop) n.stop(); n.disconnect(); } catch (e) { /* bereits gestoppt */ } }
    if (recTimer) { clearInterval(recTimer); recTimer = 0; }
    if (rec) { const t = now(); for (const L of [rec.calm, rec.fight]) if (L) { halt(L, t, 0.6); const g = L.g; setTimeout(() => { try { g.disconnect(); } catch (e) { /* schon gelöst */ } }, 900); } rec = null; }
    ambNodes = []; padGain = null; ambTheme = null; mus = null; musE = null; musP = null; evList = null;
  },
  update(dt, hp, boss) {
    if (!this.ready || !ambTheme || ctx.state !== 'running') return; const t = now(), ten = G.tension; bossNow = !!boss;
    // Raumklang: freie Weite um das Ohr messen (acht Richtungen auf der Karte) und zwischen kurzem und großem Hall mischen
    // Ereignis in der Ferne: alle 20 bis 50 Sekunden eines, im Kampf seltener, nie zweimal dasselbe hintereinander; es kommt aus wechselnder Richtung und mit viel Hall
    if (evList && ctx && G.mode === 'play') { evT -= dt * (G.tension > 0.5 ? 0.35 : 1); if (globalThis.__evNow) { evT = 0; globalThis.__evNow = false; }
      if (evT <= 0) { evT = rand(20, 50); const ok = evList.filter((e) => TRK[e[0]] && e[0] !== evLast), e = ok.length ? ok[Math.floor(Math.random() * ok.length)] : null;
        if (e) { evLast = e[0]; const s = ctx.createBufferSource(), g = ctx.createGain(), t1 = now(); s.buffer = TRK[e[0]]; s.playbackRate.value = rand(0.92, 1.06); g.gain.value = e[1] * rand(0.7, 1); let n = s;
          if (e[2]) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = e[2]; n.connect(f); n = f; }
          if (ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = rand(-0.8, 0.8); n.connect(pn); n = pn; }
          n.connect(g); g.connect(master); const w2 = ctx.createGain(); w2.gain.value = 0.6; g.connect(w2); w2.connect(wet); s.start(t1); this.evCount = (this.evCount || 0) + 1; this.evName = e[0]; } } }
    roomT -= dt; if (roomT <= 0 && convBig && G.level) { roomT = 0.35; const L = G.level, S = 3; let sum = 0;
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, dx = Math.cos(a), dz = Math.sin(a); let d = 0; while (d < 21 && !L.isWall(Math.floor((EAR.x + dx * (d + 1.5)) / S), Math.floor((EAR.z + dz * (d + 1.5)) / S))) d += 1.5; sum += d; }
      const wide = Math.min(1, Math.max(0, (sum / 8 - 2.2) / 8)); this.room = wide; convBig.gain.setTargetAtTime(0.35 + 0.65 * wide, t, 0.4); convSmall.gain.setTargetAtTime((1 - wide) * (this.open ? 0.5 : 0.9), t, 0.4); }
    const recCalm = !!(rec && TRK[rec.calm.name]), recFight = !!(rec && rec.fight && TRK[rec.fight.name]); // aufgenommene Stücke ersetzen die berechnete Begleitung
    if (padGain) padGain.gain.setTargetAtTime(ten * (recFight ? 0.2 : mus ? 0.6 : 0.9), t, 0.6);
    // Musik im Achteltakt: 32 Achtel je Akkord. Ruhig spielen Fläche, Bass und Klavier; mit der Spannung kommen Puls, Ostinato und Trommeln dazu
    const bpm = boss ? 132 : 108, iv = 60 / bpm / 2, v = clamp(ten, 0, 1), K = 73.42 * Math.pow(2, (mus ? mus.key : 0) / 12), hz = (n) => K * Math.pow(2, n / 12);
    if (nextBeat < t - 0.5) nextBeat = t + 0.05;
    while (nextBeat < t + 0.15) {
      const s = step % 32, s8 = s % 8, tb = nextBeat; let ch = CH[0];
      if (mus && musE && !recCalm) {
        if (s === 0) { mus.bar++; mus.ph = mus.rest || Math.random() < 0.65 ? pick(CH[mus.bar % 4].m) : null; mus.rest = mus.ph ? 0 : 1; }
        ch = CH[((mus.bar % 4) + 4) % 4];
        if (s === 0 || mus.padUntil < tb) { const dur = (32 - s) * iv; mus.padUntil = tb + dur - 0.01; chord(ch, tb, dur, hz, v); }
        if (mus.ph && s >= 4 && s % 4 === 0 && mus.ph[s / 4 - 1] !== undefined) piano(hz(mus.ph[s / 4 - 1]), tb + rand(0.03), 0.2 * (1 - v * 0.5));
      }
      if (v > 0.1 && !recFight) {
        const D = musE || musicBus;
        if (s8 === 0 || s8 === 3 || s8 === 6 || (v > 0.75 && s8 === 5)) { tone(tb, 0.16, { f: 130, f2: 42, gain: 0.42 * v, dest: D }); noise(tb, 0.03, { f: 900, gain: 0.15 * v, dest: D }); } // Puls
        { const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = hz(ch.b + 12 + [0, 0, 12, 0, 0, 7, 0, 12][s8]) * (boss ? 0.5 : 1); fl.type = 'lowpass'; fl.Q.value = 6; fl.frequency.setValueAtTime(300 + 1400 * v, tb); fl.frequency.exponentialRampToValueAtTime(180, tb + iv * 0.9); env(g.gain, tb, 0.004, 0.11 * v, iv * 0.85); o.connect(fl); fl.connect(g); g.connect(D); o.start(tb); o.stop(tb + iv + 0.05); } // Bass-Ostinato auf dem Akkord
        if (v > 0.5) noise(tb, 0.03, { type: 'highpass', f: 7000, gain: (s % 2 ? 0.05 : 0.1) * v, dest: D });
        if (v > 0.7 && (s8 === 2 || s8 === 6)) noise(tb, 0.11, { type: 'bandpass', f: 1900, q: 1.2, gain: 0.2 * v, dest: D });
        if (v > 0.3 && SND.drum_5) { if (s % 16 === 0 || s % 16 === 10) smp('drum_5', { t: tb, gain: 1.0 * v, dest: D }); if (v > 0.6 && s >= 28) smp('drum_' + (s - 27), { t: tb, rate: 0.8, gain: 0.45 * v, dest: D }); } // Trommeln: tiefe Schläge, am Ende des Takts ein Wirbel
        if (v > 0.5 && mus) { const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = hz(ch.p[s % 3] + 12); fl.type = 'lowpass'; fl.frequency.value = 2200; env(g.gain, tb, 0.01, 0.05 * v, iv * 0.6); o.connect(fl); fl.connect(g); g.connect(D); o.start(tb); o.stop(tb + iv + 0.05); } // kurze Streicherstöße
      }
      nextBeat += iv; step++;
    }
    // Zufällige Geräusche der Umgebung
    ambTimer -= dt;
    if (ambTimer <= 0 && ambTheme !== 'demo') {
      ambTimer = rand(2.5, 7); const pl = G.player; if (!pl) return;
      const a = rand(0, 6.28), d = rand(5, 14), pos = { x: pl.pos.x + Math.cos(a) * d, y: 1.5, z: pl.pos.z + Math.sin(a) * d };
      const kind = pick({ sanatorium: ['creak', 'moan', 'bang', 'creak'], sewer: ['drip', 'drip', 'moan', 'bang', 'drip'], lab: ['buzz', 'bang', 'moan', 'buzz'], forest: ['moan', 'creak', 'owl', 'branch'], city: ['siren', 'bell', 'moan', 'bang', 'siren', 'dog'], cityday: ['siren', 'bell', 'moan', 'dog', 'bell', 'bang'] }[ambTheme]);
      const p = at(pos, 0.8, 1);
      if (kind === 'drip' && GRP['drip_']) this.drip(pos);
      else if (kind === 'creak' && GRP['creak_']) smp(one('creak_'), { rate: rand(0.6, 0.95), gain: 0.8, dest: p });
      else if (kind === 'bang' && GRP['door_c']) smp(one('door_c'), { rate: rand(0.5, 0.7), gain: 1.2, lp: 1200, dest: p });
      else if (kind === 'owl' && GRP['owl_']) this.owl(pos);
      else if (kind === 'dog' && GRP['dog_']) smp(one('dog_'), { rate: rand(0.9, 1.05), gain: 1.0, lp: 2200, dest: at({ x: pos.x * 3 - pl.pos.x * 2, y: 2, z: pos.z * 3 - pl.pos.z * 2 }, 0.9, 1.3) });
      else if (kind === 'branch' && GRP['twig_']) smp(one('twig_'), { rate: rand(0.9, 1.1), gain: 0.9, dest: p });
      else if (kind === 'drip') { for (let i = 0; i < 2; i++) tone(t + i * rand(0.2, 0.5), 0.07, { f: rand(1400, 2600), f2: 700, gain: 0.3, dest: p }); }
      else if (kind === 'creak') { tone(t, 0.7, { f: rand(240, 420), f2: rand(140, 300), gain: 0.12, type: 'sawtooth', lp: 1300, dest: p, a: 0.15 }); }
      else if (kind === 'bang') { noise(t, 0.4, { f: 600, f2: 90, gain: 0.7, dest: p }); tone(t, 0.5, { f: rand(70, 120), gain: 0.4, dest: p, type: 'triangle' }); }
      else if (kind === 'buzz') { for (let i = 0; i < 3; i++) tone(t + i * 0.11, 0.07, { f: 100, gain: 0.15, type: 'square', lp: 2400, dest: p }); }
      else if (kind === 'owl') { tone(t, 0.3, { f: 370, gain: 0.12, dest: p, a: 0.05 }); tone(t + 0.45, 0.5, { f: 330, f2: 300, gain: 0.12, dest: p, a: 0.05 }); }
      else if (kind === 'siren') { const far = at({ x: pos.x * 3 - pl.pos.x * 2, y: 3, z: pos.z * 3 - pl.pos.z * 2 }, 0.8, 1.4); for (let i = 0; i < 6; i++) tone(t + i * 0.62, 0.6, { f: i % 2 ? 585 : 440, gain: 0.09, type: 'sawtooth', lp: 1500, dest: far, a: 0.03 }); } // Martinshorn in der Ferne
      else if (kind === 'bell') { const far = at({ x: pos.x * 3 - pl.pos.x * 2, y: 14, z: pos.z * 3 - pl.pos.z * 2 }, 0.9, 1.6); for (let i = 0; i < 3; i++) for (const [m, g] of [[1, 0.16], [2.0, 0.09], [2.4, 0.07], [3.0, 0.04], [4.2, 0.025]]) tone(t + i * 2.3, 2.6, { f: 196 * m, gain: g, dest: far, a: 0.004 }); }
      else if (kind === 'dog') { const far = at(pos, 0.5, 1.2); for (let i = 0; i < 3; i++) { tone(t + i * 0.34, 0.13, { f: rand(380, 460), f2: 250, gain: 0.2, type: 'sawtooth', lp: 1700, dest: far, a: 0.01 }); noise(t + i * 0.34, 0.12, { type: 'bandpass', f: 900, q: 2, gain: 0.2, dest: far }); } }
      else if (kind === 'branch') { noise(t, 0.05, { type: 'bandpass', f: 1800, q: 2, gain: 0.5, dest: p }); }
      else this.voice(pos, 'groan');
    }
    // Herzschlag bei niedriger Gesundheit
    if (hp < 35 && hp > 0) { heartT -= dt; if (heartT <= 0) { heartT = 0.55 + hp / 60; this.heartbeat(); } }
  },
};
