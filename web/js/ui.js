// HUD und Menüs (HTML über dem 3D-Bild).
import { G, DIFFS, clamp, store } from './state.js';
import { LEVELS, ENDING } from './levels.js';
import { Audio } from './audio.js';

const $ = (id) => document.getElementById(id);
let toastBox, crossEls, last = {}, hitT = 0, dirs = [];
const set = (key, el, val) => { if (last[key] !== val) { last[key] = val; el.textContent = val; } };

export const UI = {
  handlers: {},
  init(handlers) {
    this.handlers = handlers; toastBox = $('toasts'); crossEls = [...$('cross').querySelectorAll('i')];
    document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { Audio.init(); Audio.ui(); handlers[b.dataset.go] && handlers[b.dataset.go](b); }));
    // Schwierigkeit
    const dl = $('diffs');
    for (const [k, d] of Object.entries(DIFFS)) { const b = document.createElement('button'); b.className = 'diff'; b.dataset.k = k; b.innerHTML = `<b>${d.name}</b><span>${d.desc}</span>`; b.addEventListener('click', () => { Audio.init(); Audio.ui(); this.setDiff(k); }); dl.appendChild(b); }
    this.setDiff(store('diff') || 'normal');
    // Einstellungen
    const s = G.settings, bind = (id, key, fmt, apply) => { const el = $(id), out = $(id + '-v'); el.value = s[key]; const upd = () => { s[key] = el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' ? el.value : +el.value; if (out) out.textContent = fmt ? fmt(s[key]) : s[key]; store('settings', s); apply && apply(s[key]); }; if (el.type === 'checkbox') el.checked = !!s[key]; el.addEventListener('input', upd); el.addEventListener('change', upd); if (out) out.textContent = fmt ? fmt(s[key]) : s[key]; };
    bind('set-sens', 'sens', v => v.toFixed(2) + '×'); bind('set-vol', 'volume', v => Math.round(v * 100) + ' %', v => Audio.setVolume(v)); bind('set-fov', 'fov', v => v + '°');
    $('set-test').addEventListener('click', () => { Audio.test(); $('set-test-hint').hidden = false; setTimeout(() => { $('set-test-v').textContent = Audio.state() === 'running' ? 'läuft' : 'gesperrt'; }, 400); });
    bind('set-inv', 'invertY'); bind('set-tp', 'tp', null, () => handlers.view()); bind('set-cine', 'cine'); bind('set-fps', 'fps'); bind('set-q', 'quality', null, () => handlers.quality());
    this.chapters();
  },
  setDiff(k) { G.diffKey = k; store('diff', k); document.querySelectorAll('.diff').forEach(b => b.classList.toggle('sel', b.dataset.k === k)); },
  chapters() {
    const box = $('chapters'), prog = store('progress') || 0; box.innerHTML = '';
    LEVELS.forEach((L, i) => { const b = document.createElement('button'); b.className = 'chap'; b.disabled = i > prog && !L.open; b.innerHTML = `<i>${L.chapter}</i><b>${L.title}</b>`; b.addEventListener('click', () => { Audio.init(); Audio.ui(); this.handlers.start(i); }); box.appendChild(b); });
    $('btn-continue').hidden = prog === 0; $('btn-continue').textContent = prog > 0 ? `Fortsetzen: ${LEVELS[Math.min(prog, LEVELS.length - 1)].title}` : 'Fortsetzen';
  },
  show(name) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === 's-' + name));
    document.body.dataset.screen = name || 'none';
    const s = name && $('s-' + name); if (s) { const f = s.querySelector('[autofocus], button:not([disabled])'); if (f && !G.touch) f.focus({ preventScroll: true }); }
  },
  brief(L) { $('b-chap').textContent = L.chapter; $('b-title').textContent = L.title; $('b-sub').textContent = L.sub; $('b-text').textContent = L.brief; $('b-diff').textContent = 'Schwierigkeit: ' + DIFFS[G.diffKey].name; $('b-tod').hidden = !L.tod; document.querySelectorAll('.tod').forEach(b => b.classList.toggle('sel', b.dataset.tod === (G.settings.tod || 'day'))); },
  note(n) { $('n-title').textContent = n.title; $('n-text').textContent = n.text; },
  done(L, S, rank, lastLevel) {
    $('d-title').textContent = `${L.chapter} abgeschlossen`; const acc = S.shots ? Math.round(S.hits / S.shots * 100) : 0, m = Math.floor(S.time / 60), s = Math.floor(S.time % 60);
    $('d-stats').innerHTML = [['Zeit', `${m}:${String(s).padStart(2, '0')}`], ['Getötete Gegner', S.kills], ['Kopftreffer', S.headshots], ['Trefferquote', acc + ' %'], ['Erlittener Schaden', Math.round(S.damage)], ['Tode', S.deaths]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
    $('d-rank').textContent = rank; $('d-next').textContent = lastLevel ? 'Zum Ende' : 'Nächstes Kapitel';
  },
  ending() { $('e-text').textContent = ENDING; $('e-diff').textContent = 'Abgeschlossen auf: ' + DIFFS[G.diffKey].name; },

  // Radar in der Bildecke: Blickrichtung zeigt nach oben. Gelbe Marke = nächstes Ziel (am Rand als Pfeil, wenn es weiter weg ist als die Reichweite),
  // rote Punkte = wache Gegner, N = Norden; darunter Name und Entfernung des Ziels und der eigene Standort in Metern.
  // pts: [[rechts, voraus, Art]] in Metern relativ zum Spieler; goal: { u, v, d, label } oder null
  radar(yaw, pts, goal, px, pz) {
    const cv = $('radar-cv'); if (!cv) return; const c = cv.getContext('2d'), W = cv.width, R = W / 2 - 6, RANGE = 34, k = R / RANGE; c.clearRect(0, 0, W, W); c.save(); c.translate(W / 2, W / 2);
    c.beginPath(); c.arc(0, 0, R, 0, 6.2832); c.fillStyle = 'rgba(8, 12, 12, 0.62)'; c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(230, 223, 208, 0.5)'; c.stroke();
    c.lineWidth = 1; c.strokeStyle = 'rgba(230, 223, 208, 0.16)'; for (const f of [1 / 3, 2 / 3]) { c.beginPath(); c.arc(0, 0, R * f, 0, 6.2832); c.stroke(); } c.beginPath(); c.moveTo(-R, 0); c.lineTo(R, 0); c.moveTo(0, -R); c.lineTo(0, R); c.stroke();
    // Sichtkegel und Norden (Norden = kleinere z-Werte der Karte)
    c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6); c.closePath(); c.fillStyle = 'rgba(230, 223, 208, 0.07)'; c.fill();
    { const nx = -Math.sin(yaw), ny = -Math.cos(yaw); c.fillStyle = 'rgba(230, 223, 208, 0.85)'; c.font = '600 20px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('N', nx * (R - 15), ny * (R - 15)); }
    for (const [u, v, kind] of pts) { const d = Math.hypot(u, v); if (d > RANGE) continue; c.beginPath(); c.arc(u * k, -v * k, kind === 2 ? 7 : 5, 0, 6.2832); c.fillStyle = kind === 2 ? '#ff7a2a' : '#ff3434'; c.fill(); }
    if (goal) { const d = Math.hypot(goal.u, goal.v) || 1, far = d > RANGE - 2, gx = goal.u / d, gy = -goal.v / d, pulse = 0.75 + 0.25 * Math.sin(performance.now() / 180); c.fillStyle = '#ffd84a'; c.strokeStyle = 'rgba(0, 0, 0, 0.7)'; c.lineWidth = 2;
      if (far) { const a = Math.atan2(gy, gx); c.save(); c.translate(gx * (R - 4), gy * (R - 4)); c.rotate(a); c.beginPath(); c.moveTo(12, 0); c.lineTo(-10, -10); c.lineTo(-4, 0); c.lineTo(-10, 10); c.closePath(); c.fill(); c.stroke(); c.restore(); }
      else { c.save(); c.translate(goal.u * k, -goal.v * k); c.rotate(Math.PI / 4); c.globalAlpha = pulse; c.fillRect(-7, -7, 14, 14); c.globalAlpha = 1; c.strokeRect(-7, -7, 14, 14); c.restore(); } }
    c.beginPath(); c.moveTo(0, -11); c.lineTo(8, 9); c.lineTo(0, 4); c.lineTo(-8, 9); c.closePath(); c.fillStyle = '#e6dfd0'; c.fill(); c.restore();
    const gt = goal ? `${goal.label} · ${Math.round(goal.d)} m` : '', pt = `X ${Math.round(px)} · Y ${Math.round(pz)}`; if (last.rg !== gt) { last.rg = gt; $('radar-goal').textContent = gt; } if (last.rp !== pt) { last.rp = pt; $('radar-pos').textContent = pt; }
  },

  // Zeile unter dem Ziel: Stand der Aufgaben; Balken oben in der Mitte: laufender Vorgang (Schieber, Stellung halten, Flucht)
  objTask(text, flash) { const e = $('obj-task'); if (!e) return; if (last.ot !== text) { last.ot = text; e.textContent = text; e.hidden = !text; } if (flash && text) { const o = $('objective'); o.classList.remove('flash'); void o.offsetWidth; o.classList.add('flash'); } },
  task(bar) { const e = $('taskbar'); if (!e) return; if (!bar) { if (last.tb) { last.tb = null; e.classList.remove('on'); } return; } if (!last.tb) e.classList.add('on'); if (last.tb !== bar[0]) { last.tb = bar[0]; $('taskbar-text').textContent = bar[0]; } $('taskbar-fill').style.width = Math.round(Math.max(0, Math.min(1, bar[1])) * 100) + '%'; e.classList.toggle('warn', !!bar[2]); },

  toast(msg, kind = '') {
    const d = document.createElement('div'); d.className = 'toast ' + kind; d.textContent = msg; toastBox.appendChild(d);
    while (toastBox.children.length > 4) toastBox.firstChild.remove(); setTimeout(() => d.classList.add('out'), 2600); setTimeout(() => d.remove(), 3100);
  },
  objective(text, flash) { $('obj-text').textContent = text; if (flash) { const o = $('objective'); o.classList.remove('flash'); void o.offsetWidth; o.classList.add('flash'); } },
  grenades(n) { const e = $('gren'); if (!e) return; set('gren', $('gren-n'), String(n)); e.classList.toggle('none', n <= 0); },
  weapon(W) {
    const d = W.defs[W.cur], s = W.state[W.cur];
    set('wname', $('wname'), d.name); set('mag', $('mag'), d.melee ? '—' : String(s.mag)); set('res', $('res'), d.melee ? '' : '/ ' + s.reserve);
    $('mag').classList.toggle('low', !d.melee && s.mag <= Math.ceil(d.mag * 0.25));
    const key = W.owned().join() + W.cur; if (last.slots !== key) { last.slots = key; $('slots').innerHTML = W.order.map(id => W.state[id].owned ? `<span class="${id === W.cur ? 'cur' : ''}"><i>${W.defs[id].slot}</i>${W.defs[id].short}</span>` : '').join(''); }
  },
  cross(spread, hidden) {
    const c = $('cross'); if (last.ch !== hidden) { last.ch = hidden; c.classList.toggle('hide', hidden); }
    const px = Math.round(clamp(spread * innerHeight * 0.75, 4, 80)); if (last.cp !== px) { last.cp = px; c.style.setProperty('--g', px + 'px'); }
  },
  // Blut spritzt aufs Visier, wenn es ganz nah zerfetzt wird; läuft kurz herab und verblasst
  splat(n = 3) {
    const g = $('gore'); if (!g || g.childElementCount > 14) return;
    for (let i = 0; i < n; i++) { const d = document.createElement('i'), sz = 6 + Math.random() * 16; d.style.cssText = `left:${Math.random() * 96 - 4}%;top:${Math.random() * 90 - 6}%;width:${sz}vmin;height:${sz * (0.8 + Math.random() * 0.9)}vmin;transform:rotate(${Math.random() * 360}deg);animation-duration:${2.6 + Math.random() * 2.4}s`; g.appendChild(d); d.addEventListener('animationend', () => d.remove()); }
  },
  hit(head, kill) { const h = $('hitm'); h.className = 'on' + (kill ? ' kill' : head ? ' head' : ''); hitT = 0.16; },
  damageDir(rel) { const d = document.createElement('i'); d.style.transform = `rotate(${-rel}rad)`; $('dmgdir').appendChild(d); dirs.push({ d, t: 1 }); },
  // Leistungsanzeige oben rechts (Einstellung „Bildrate anzeigen“)
  perf(text) { const e = $('perf'); e.hidden = !text; if (text) e.textContent = text; },
  // Marke für eine Waffe in der Nähe: Lage in Prozent des Bildes, Entfernung in Metern
  mark(label, x, y, dist, edge) { const m = $('wmark'); if (!label) { if (last.mark) { last.mark = null; m.classList.remove('on'); } return; }
    if (!last.mark) m.classList.add('on'); const text = `${label} · ${dist} m`; if (last.mark !== text) { last.mark = text; $('wmark-text').textContent = text; }
    m.style.left = x.toFixed(1) + '%'; m.style.top = y.toFixed(1) + '%'; m.classList.toggle('edge', !!edge); },
  prompt(label) { const p = $('prompt'); if (last.prompt !== label) { last.prompt = label; p.classList.toggle('on', !!label); if (label) $('prompt-text').textContent = label; document.body.classList.toggle('can-interact', !!label); } },
  boss(on, name) { $('boss').classList.toggle('on', !!on); if (name) $('boss-name').textContent = name; if (on) this.bossHp(1); },
  bossHp(f) { $('boss-bar').style.transform = `scaleX(${f})`; },
  frame(dt) {
    const p = G.player; if (!p) return;
    const hp = Math.ceil(p.hp); if (last.hp !== hp) { last.hp = hp; $('hpnum').textContent = hp; $('hpbar').style.transform = `scaleX(${hp / 100})`; $('health').classList.toggle('low', hp < 35); }
    set('med', $('med'), String(p.medkits)); const st = Math.round(p.stamina); if (last.st !== st) { last.st = st; $('stam').style.transform = `scaleX(${st / 100})`; $('stamwrap').classList.toggle('on', st < 99); }
    const k = [...p.keys].join(); if (last.keys !== k) { last.keys = k; $('keys').innerHTML = [...p.keys].map(c => `<i class="k${c}"></i>`).join(''); }
    if (hitT > 0) { hitT -= dt; if (hitT <= 0) $('hitm').className = ''; }
    for (let i = dirs.length - 1; i >= 0; i--) { const o = dirs[i]; o.t -= dt * 0.9; o.d.style.opacity = Math.max(0, o.t); if (o.t <= 0) { o.d.remove(); dirs.splice(i, 1); } }
  },
  loading(on, text) { $('loading').classList.toggle('on', on); if (text) $('loading-text').textContent = text; },
};
