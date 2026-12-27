// Eingabe: Tastatur + Maus (Mac), Touch (iPhone/iPad), Gamepad. Liefert einen einheitlichen Zustand I.
import { G, clamp } from './state.js';

export const I = { mx: 0, mz: 0, lookX: 0, lookY: 0, fire: false, aim: false, sprint: false, pressed: {}, locked: false, pad: false };
export const consume = (n) => { const v = I.pressed[n]; I.pressed[n] = false; return !!v; };
const press = (n) => { I.pressed[n] = true; };

const keys = {};
let canvas = null, mouseFire = false, mouseAim = false, touchFire = false, touchAim = false, padPrev = [];
const native = () => window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.game;
export const isNative = () => !!native();
export function nativeMsg(msg) { try { const n = native(); if (n) n.postMessage(msg); } catch (e) { /* kein Wrapper */ } }

// Joystick / Blick per Touch
const joy = { id: null, x0: 0, y0: 0, dx: 0, dy: 0 }, look = new Map();
let joyBase, joyKnob;

let wantLock = false; // die Sperre kommt verzögert: trifft sie erst im Menü ein, wird sie sofort wieder gelöst
export function requestLock() {
  wantLock = true;
  if (G.touch) return;
  if (isNative()) { nativeMsg({ type: 'capture', on: true }); I.locked = true; return; }
  try { const p = canvas.requestPointerLock && canvas.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => { try { const q = canvas.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch (e) { /* abgelehnt */ } }); } catch (e) { /* abgelehnt */ }
}
export function releaseLock() {
  wantLock = false;
  if (isNative()) { nativeMsg({ type: 'capture', on: false }); I.locked = false; return; }
  if (document.pointerLockElement) document.exitPointerLock();
}

export function initInput(cv, onPause) {
  canvas = cv;
  const KM = { KeyR: 'reload', KeyE: 'interact', KeyF: 'flash', KeyQ: 'heal', KeyH: 'heal', KeyV: 'melee', KeyC: 'view', KeyG: 'grenade', Space: 'jump', Escape: 'pause', KeyP: 'pause', Tab: 'next' };
  addEventListener('keydown', (e) => {
    // Zuerst als behandelt melden, auch die Tastenwiederholungen einer gehaltenen Taste: sonst spielt macOS in der App
    // bei jeder Wiederholung seinen Warnton, also ein Piepen, solange man mit W, A, S oder D läuft
    const field = e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '');
    if (isNative() ? !e.metaKey && !field && (G.mode === 'play' || /^(Key|Digit|Arrow|Shift|Control|Alt)/.test(e.code)) : G.mode === 'play' && ['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) return; keys[e.code] = true;
    if (KM[e.code]) press(KM[e.code]);
    if (e.code.startsWith('Digit')) { const n = +e.code.slice(5); if (n >= 1 && n <= 6) I.pressed.slot = n; }
  });
  addEventListener('keyup', (e) => { keys[e.code] = false; if (isNative() && G.mode === 'play' && !e.metaKey) e.preventDefault(); });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouseFire = mouseAim = false; });

  canvas.addEventListener('mousedown', (e) => {
    if (G.mode !== 'play' || G.touch) return;
    if (!I.locked) { requestLock(); }
    if (e.button === 0) { mouseFire = true; press('fire'); } else if (e.button === 2) mouseAim = true;
  });
  addEventListener('mouseup', (e) => { if (e.button === 0) mouseFire = false; else if (e.button === 2) mouseAim = false; });
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('mousemove', (e) => {
    if (G.mode !== 'play' || G.touch || isNative()) return;
    // Mit Zeigersperre normal; ohne (wenn der Browser sie verweigert) folgt die Sicht der Maus über dem Bild
    if (I.locked || e.target === canvas) { const s = 0.0021 * G.settings.sens; I.lookX += e.movementX * s; I.lookY += e.movementY * s; }
  });
  addEventListener('wheel', (e) => { if (G.mode === 'play') press(e.deltaY > 0 ? 'next' : 'prev'); }, { passive: true });
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === canvas && !wantLock) { document.exitPointerLock(); return; }
    I.locked = document.pointerLockElement === canvas;
    if (!I.locked && G.mode === 'play' && !G.touch && !isNative()) onPause();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode === 'play') onPause(); });

  // Brücke für den nativen macOS-Wrapper: Mausbewegung kommt direkt aus AppKit
  window.__nativeLook = (dx, dy) => { if (G.mode !== 'play') return; const s = 0.0021 * G.settings.sens; I.lookX += dx * s; I.lookY += dy * s; };
  window.__nativePause = () => { if (G.mode === 'play') onPause(); };

  // ---------- Touch ----------
  const layer = document.getElementById('touch'); joyBase = document.getElementById('joy'); joyKnob = document.getElementById('joyknob');
  const acts = new Map(); // touch id -> Aktion
  const act = (name, down) => {
    if (name === 'fire') { touchFire = down; if (down) press('fire'); }
    else if (name === 'aim') { if (down) touchAim = !touchAim; }
    else if (down) press(name);
  };
  layer.addEventListener('touchstart', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      const btn = t.target.closest && t.target.closest('[data-act]');
      if (btn) { const a = btn.dataset.act; acts.set(t.identifier, a); act(a, true); btn.classList.add('on'); if (a === 'fire' || a === 'aim') look.set(t.identifier, { x: t.clientX, y: t.clientY }); continue; }
      if (t.clientX < innerWidth * 0.42 && joy.id === null) {
        joy.id = t.identifier; joy.x0 = t.clientX; joy.y0 = t.clientY; joy.dx = joy.dy = 0;
        joyBase.style.display = 'block'; joyBase.style.left = t.clientX + 'px'; joyBase.style.top = t.clientY + 'px'; joyKnob.style.transform = 'translate(-50%,-50%)';
      } else look.set(t.identifier, { x: t.clientX, y: t.clientY });
    }
  }, { passive: false });
  layer.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === joy.id) {
        let dx = t.clientX - joy.x0, dy = t.clientY - joy.y0; const R = 56, l = Math.hypot(dx, dy); if (l > R) { dx *= R / l; dy *= R / l; }
        joy.dx = dx / R; joy.dy = dy / R; joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      } else if (look.has(t.identifier)) {
        const p = look.get(t.identifier), s = 0.0052 * G.settings.sens * (I.aim ? 0.6 : 1);
        I.lookX += (t.clientX - p.x) * s; I.lookY += (t.clientY - p.y) * s; p.x = t.clientX; p.y = t.clientY;
      }
    }
  }, { passive: false });
  const end = (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === joy.id) { joy.id = null; joy.dx = joy.dy = 0; joyBase.style.display = 'none'; }
      look.delete(t.identifier);
      if (acts.has(t.identifier)) { const a = acts.get(t.identifier); act(a, false); acts.delete(t.identifier); const b = layer.querySelector(`[data-act="${a}"]`); if (b && !(a === 'aim' && touchAim)) b.classList.remove('on'); }
    }
  };
  layer.addEventListener('touchend', end, { passive: false }); layer.addEventListener('touchcancel', end, { passive: false });
}

export function resetInput() { mouseFire = mouseAim = touchFire = touchAim = false; I.lookX = I.lookY = 0; I.pressed = {}; joy.id = null; joy.dx = joy.dy = 0; look.clear(); if (joyBase) joyBase.style.display = 'none'; const b = document.querySelector('[data-act="aim"]'); if (b) b.classList.remove('on'); }

export function pollInput(dt) {
  let mx = 0, mz = 0;
  if (keys.KeyW || keys.ArrowUp) mz -= 1; if (keys.KeyS || keys.ArrowDown) mz += 1; if (keys.KeyA) mx -= 1; if (keys.KeyD) mx += 1;
  if (keys.ArrowLeft) I.lookX -= 2.4 * dt; if (keys.ArrowRight) I.lookX += 2.4 * dt;
  let sprint = !!(keys.ShiftLeft || keys.ShiftRight), fire = mouseFire || touchFire, aim = mouseAim || touchAim;
  if (joy.id !== null) { mx += joy.dx; mz += joy.dy; if (Math.hypot(joy.dx, joy.dy) > 0.93 && joy.dy < -0.5) sprint = true; }

  // Gamepad (Standardbelegung)
  const pads = navigator.getGamepads ? navigator.getGamepads() : []; let gp = null; for (const p of pads) if (p && p.connected && p.mapping === 'standard') { gp = p; break; }
  I.pad = !!gp;
  if (gp) {
    const dz = (v) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84), b = (i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.4));
    mx += dz(gp.axes[0]); mz += dz(gp.axes[1]);
    const lx = dz(gp.axes[2]), ly = dz(gp.axes[3]), s = 2.9 * G.settings.sens * (b(6) ? 0.55 : 1);
    I.lookX += lx * Math.abs(lx) * s * dt; I.lookY += ly * Math.abs(ly) * s * 0.7 * dt;
    if (b(7)) fire = true; if (b(6)) aim = true; if (b(10)) sprint = true;
    const edge = (i, n) => { const d = b(i); if (d && !padPrev[i]) press(n); padPrev[i] = d; };
    edge(7, 'fire'); edge(2, 'reload'); edge(3, 'jump'); edge(5, 'next'); edge(4, 'prev'); edge(0, 'interact'); edge(1, 'heal'); edge(12, 'flash'); edge(9, 'pause'); edge(11, 'melee'); edge(8, 'view'); edge(15, 'grenade');
  }
  const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
  I.mx = mx; I.mz = mz; I.sprint = sprint; I.fire = fire; I.aim = aim;
  I.lookY = clamp(I.lookY, -1.5, 1.5);
}
