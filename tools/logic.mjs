// Ablauftest: Zielen, Treffen, Töten, Schlüssel, Türen, Ausgang, Tod, Endgegner, Abspann.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve(process.argv.includes('--dist') ? 'apple/Aschenfieber/Game' : 'web');
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, req.url.split('?')[0]); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
if (!process.env.REFL) await page.addInitScript(() => { window.__noRefl = true; }); // ohne Spiegelschicht: im Software-Renderer sonst mehrfach langsamer; sie hat ihre eigene Prüfung (tools/spiegel.mjs)
let errs = 0; page.on('pageerror', e => { errs++; console.log('[pageerror]', e.stack || e); }); page.on('console', m => { if (m.type() === 'error') { errs++; console.log('[err]', m.text()); } });
await page.goto(`http://localhost:${server.address().port}/index.html`);
const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 180000 });
let fails = 0; const ok = (name, cond, extra = '') => { console.log((cond ? 'OK   ' : 'FAIL ') + name, extra); if (!cond) fails++; };
await wait(() => window.__game && window.__game.G.level);
await page.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.__q = "low"'; document.head.appendChild(s); });
await page.click('[data-go="age"]');
{ const frei = await page.evaluate(() => [...document.querySelectorAll('#chapters .chap')].map(b => !b.disabled)); ok('Kapitelmenü ohne Spielstand: Kapitel 1 und Eisenwerk wählbar, die übrigen gesperrt', frei.join() === 'true,false,false,false,false,true', JSON.stringify(frei)); }
await page.click('[data-go="newgame"]'); await wait(() => window.__game.G.mode === 'brief');
await page.click('[data-go="begin"]'); await wait(() => window.__game.G.mode === 'play');

// Blickrichtung: Maus nach unten = nach unten sehen, Maus nach rechts = nach rechts drehen
const look = await page.evaluate(async () => { const { G } = window.__game, p = G.player, c = document.getElementById('c'); const p0 = p.pitch, y0 = p.yaw; c.dispatchEvent(new MouseEvent('mousemove', { movementX: 100, movementY: 80, bubbles: true })); await new Promise(r => setTimeout(r, 600)); return [p.pitch - p0, p.yaw - y0]; });
ok('Maus: runter = Blick runter, rechts = Drehung rechts', look[0] < -0.05 && look[1] < -0.05, JSON.stringify(look));

// Kopfschuss auf stehenden Gegner
const kill = await page.evaluate(async () => {
  const { G, En, Weapons } = window.__game, p = G.player; En.clear(); p.pitch = 0; p.recoil = 0;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), e = En.spawn('shambler', p.pos.x + fx * 4, p.pos.z + fz * 4, { active: false });
  e.yaw = p.yaw + Math.PI; await new Promise(r => setTimeout(r, 500));
  p.pitch = Math.atan2(e.headY - 1.66, 4 - e.headF); p.recoil = 0; Weapons.bloom = 0; G.player.moveAmt = 0;
  let shots = 0; while (!e.dead && shots < 12) { p.recoil = 0; p.recoilYaw = 0; Weapons.bloom = 0; Weapons.fire(); shots++; }
  return { dead: e.dead, shots, stats: G.stats };
});
ok('Pistole tötet Befallenen per Kopfschuss', kill.dead && kill.shots <= 3 && kill.stats.headshots === 1, JSON.stringify(kill));

// Schrotflinte, Körpertreffer
const sg = await page.evaluate(async () => {
  const { G, En, Weapons } = window.__game, p = G.player; p.pitch = -0.12;
  Weapons.state.shotgun.owned = true; Weapons.state.shotgun.mag = 6; Weapons.cur = 'shotgun'; Weapons.show();
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), e = En.spawn('shambler', p.pos.x + fx * 3, p.pos.z + fz * 3, { active: false });
  // tödlich Getroffene taumeln erst noch ein, zwei Schritte: nach jedem Schuss abwarten, ob er fällt
  let shots = 0; while (!e.dead && shots < 6) { p.recoil = 0; Weapons.bloom = 0; Weapons.cd = 0; Weapons.fire(); shots++; const t0 = G.time; await new Promise(r => { const w = () => (e.dead || G.time > t0 + 1.6 ? r() : setTimeout(w, 50)); w(); }); }
  Weapons.cur = 'pistol'; Weapons.show(); return { dead: e.dead, shots };
});
ok('Schrotflinte tötet auf 3 m mit höchstens 2 Schuss', sg.dead && sg.shots <= 2, JSON.stringify(sg));

// Zerfetzen: Bein ab -> kriecht weiter, Arm ab -> lebt weiter, volle Schrotladung aus der Nähe -> Körper zerplatzt, Leichen lassen sich zerschießen
const gore = await page.evaluate(async () => {
  const { G, En } = window.__game, p = G.player, sp = (d) => { const e = En.spawn('shambler', p.pos.x - Math.sin(p.yaw) * d, p.pos.z - Math.cos(p.yaw) * d, { active: false }); e.yaw = p.yaw; e.checkT = 1e9; return e; };
  const dir = { x: -Math.sin(p.yaw), y: 0, z: -Math.cos(p.yaw) }, at = (e, lx, y) => { const v = e.pos.clone(); v.y = y; v.x += Math.cos(e.yaw) * lx; v.z -= Math.sin(e.yaw) * lx; return v; }, tick = (ms) => new Promise(r => setTimeout(r, ms));
  const a = sp(3); En.damage(a, 40, 'leg', dir, at(a, 0.1, 0.4), 'magnum'); const crawl = a.crawl && !a.dead, legs = a.legs.filter(l => l.cut).length; En.damage(a, 1e5, 'body', dir, at(a, 0, 0.2), 'pistol');
  let b = sp(3); for (let i = 0; i < 20 && b.arms.some(x => x.lost); i++) b = sp(3); // manche Befallene erscheinen schon mit abgerissenem Unterarm: für die Zählung einen unversehrten nehmen
  En.damage(b, 20, 'body', dir, at(b, 0.2, 1.25), 'magnum'); const arm = b.arms.filter(x => x.lost && !x.extra).length, alive = !b.dead; En.damage(b, 1e5, 'head', dir, at(b, 0, 1.6), 'pistol');
  const c = sp(1.8); c.hp = 40; for (let i = 0; i < 9; i++) En.damage(c, 15, 'body', dir, at(c, 0, 1.2), 'shotgun'); await tick(600); const burst = c.dead && !c.root.visible;
  const d = sp(3); En.damage(d, 1e5, 'body', dir, at(d, 0, 1.2), 'pistol'); for (let i = 0; i < 80 && !d.landed; i++) await tick(100); const o = p.pos.clone().setY(1.6), off = d.dieDir * 0.85 * d.T.scale, dd = d.pos.clone().setY(0.16); dd.x += Math.sin(d.yaw) * off; dd.z += Math.cos(d.yaw) * off; dd.sub(o).normalize();
  for (let i = 0; i < 6; i++) En.corpses(o, dd, 30, 36, 'rifle'); const corpse = d.landed && !d.root.visible; En.clear(); return { crawl, legs, arm, alive, burst, corpse, landed: d.landed };
});
ok('Zerfetzen: Bein ab, Gegner kriecht weiter', gore.crawl && gore.legs === 1, JSON.stringify(gore));
ok('Zerfetzen: Arm ab, Gegner lebt weiter', gore.arm === 1 && gore.alive, JSON.stringify(gore));
ok('Zerfetzen: volle Schrotladung zerreißt den Körper', gore.burst, JSON.stringify(gore));
ok('Zerfetzen: Leiche lässt sich zerschießen', gore.corpse, JSON.stringify(gore));
ok('Ausstattung vorhanden', await page.evaluate(() => { const c = window.__game.G.level.dress.counts; return c.parts > 20 && c.rats > 0; }));

// Kapitel 1, Schlossplatz: Ausstattung, Karte am Sanitätszelt löst Hinterhalt aus, Schlosstor öffnet sich, Ausgang im Schlosshof beendet das Kapitel
const tp = (ch) => page.evaluate((ch) => { const { G } = window.__game, L = G.level; for (let r = 0; r < L.h; r++) for (let c = 0; c < L.w; c++) if (L.def.map[r][c] === ch) { G.player.pos.set((c + 0.5) * 3, 0, (r + 0.5) * 3); return true; } return false; }, ch);
ok('Kapitel 1 ist der Schlossplatz', await page.evaluate(() => window.__game.G.level.def.id === 'city'));
await page.evaluate(() => { const W = window.__game.Weapons; W.state.shotgun.owned = false; window.__game.G.player.hp = 1e6; });
const city = await page.evaluate(() => { const L = window.__game.G.level, c = L.dress.counts; return { fires: c.fires, crows: c.crows, puddles: c.puddles, solid: L.circleSolid(L.start.x, L.start.z, 0.3), stuck: L.props.some(p => p.solid && Math.hypot(p.x - L.start.x, p.z - L.start.z) < p.r + 0.4), path: (L.updateFlow(L.start.x, L.start.z), ['x', 'R', 'E'].map(ch => { for (let r = 0; r < L.h; r++) for (let cc = 0; cc < L.w; cc++) if (L.def.map[r][cc] === ch) return L.flowAt(cc, ch === 'R' ? r + 1 : r); return -2; })) }; });
ok('Schlossplatz: Ausstattung, Start frei, Karte und Tor erreichbar', city.fires >= 1 && city.crows > 0 && !city.solid && !city.stuck && city.path[0] >= 0 && city.path[1] >= 0, JSON.stringify(city));
{ const t = await page.evaluate(async () => { const A = window.__game.G.level.dress.animals, tex = (g) => { let n = 0, m = 0; g.traverse(o => { if (o.isMesh && o.visible) { n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; if (o.material.map) m++; } }); return [Math.round(n), m]; }; await new Promise(r => setTimeout(r, 2500));
    const c = A.beasts.find(o => o.kind === 'cat'); return { ratten: A.rats.length, ratte: tex(A.rats[0].g), katzen: A.beasts.filter(o => o.kind === 'cat').length, sitzt: !!(c && c.sitM && c.sitM.visible), teile: c ? c.parts.filter(q => q.visible).length : -1 }; });
  ok('Tiere: Ratten sind gescannte Modelle, eine ruhende Katze sitzt als gescannte Figur', t.ratten > 0 && t.ratte[0] > 1500 && t.ratte[1] > 0 && (t.katzen === 0 || (t.sitzt && t.teile === 0)), JSON.stringify(t)); }
{ const f = await page.evaluate(async () => { const g = window.__game, G = g.G; let fl = 0, mit = 0; G.scene.traverse(o => { const u = o.isMesh && o.material && o.material.uniforms; if (u && u.uFlip && u.uGrid && o.visible) { fl++; if (u.uHas.value === 1 && u.uFlip.value) mit++; } });
    const p = G.player.pos; g.FX.explosion({ x: p.x + 30, y: 0.8, z: p.z + 30 }, 1); await new Promise(r => setTimeout(r, 700)); let boom = 0; G.scene.traverse(o => { const u = o.isMesh && o.visible && o.material && o.material.uniforms; if (u && u.uMir && u.uFlip.value) boom++; }); return { fl, mit, boom, hitze: g.FX.heat().length }; });
  ok('Flammen: Brände und Explosion zeigen die Bildfolgen der Feuersimulation', f.fl >= 2 && f.mit === f.fl && f.boom >= 1 && f.hitze >= 1, JSON.stringify(f)); }
{ const r = await page.evaluate(() => { let col = 0; window.__game.G.scene.traverse(o => { const u = o.isMesh && o.visible && o.material && o.material.uniforms; if (u && u.uDens && u.uDens.value > 0.05) col++; }); return { col }; });
  ok('Rauchsäule über dem brennenden Wrack', r.col >= 1, JSON.stringify(r)); }
// Springen: Leertaste hebt ab, ohne zu schießen; im Sprung lässt sich eine Kiste erklimmen, vom Boden aus nicht
const jump = await page.evaluate(async () => { const g = window.__game, G = g.G, pl = G.player, L = G.level, s0 = G.stats.shots; let top = 0;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }));
  const t0 = performance.now(); let left = false; while (performance.now() - t0 < 15000) { top = Math.max(top, pl.y); if (pl.y > 0.05) left = true; if (left && pl.y === 0 && !pl.air) break; await new Promise(r => setTimeout(r, 30)); }
  const c = L.props.find(p => p.kind === 'crate' && p.solid), a = { x: c.x + 1.3, z: c.z }, b = { x: c.x + 1.3, z: c.z }; for (let i = 0; i < 26; i++) { L.moveCircle(a, -0.05, 0, 0.35, 0); L.moveCircle(b, -0.05, 0, 0.35, c.h); }
  return { top: +top.toFixed(2), y: pl.y, shots: G.stats.shots - s0, vomBoden: +(a.x - c.x).toFixed(2), imSprung: +(b.x - c.x).toFixed(2), stand: [L.groundAt(c.x, c.z, 0), L.groundAt(c.x, c.z, c.h)], h: c.h }; });
ok('Springen: abheben, landen, Kiste nur im Sprung zu erklimmen', jump.top > 0.85 && jump.top < 1.3 && jump.y === 0 && jump.shots === 0 && jump.vomBoden > 0.9 && jump.imSprung < 0.3 && jump.stand[0] === 0 && jump.stand[1] === jump.h, JSON.stringify(jump));
// Aufgewirbelter Staub: Schritte beim Sprint, Landung nach dem Sprung, Schritte und Sturz eines Gegners, Mündungsknall dicht über dem Boden
await page.evaluate(() => { const g = window.__game, F = g.FX, c = window.__dust = { dust: 0, ring: 0, x: g.G.player.pos.x, z: g.G.player.pos.z, yaw: g.G.player.yaw }, d0 = F.dust.bind(F), r0 = F.dustRing.bind(F); F.dust = (...a) => { c.dust++; return d0(...a); }; F.dustRing = (...a) => { c.ring++; return r0(...a); }; for (const e of g.G.enemies) e.checkT = 1e9; });
const gameWait = async (sec) => { const t0 = await page.evaluate(() => window.__game.G.time); await page.waitForFunction(({ t0, sec }) => window.__game.G.time - t0 >= sec, { t0, sec }, { timeout: 120000, polling: 50 }); }; // Spielzeit, nicht Echtzeit: der Testbrowser rechnet große Szenen langsam
await page.keyboard.down('KeyW'); await page.keyboard.down('ShiftLeft'); await gameWait(2.2); const dustRun = await page.evaluate(() => { const c = window.__dust, n = c.dust; c.dust = 0; return n; });
await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft'); await gameWait(0.3);
const dustJump = await page.evaluate(async () => { const g = window.__game, pl = g.G.player, c = window.__dust; pl.stamina = 100; c.ring = 0; const st = { stam: pl.stamina, air0: pl.air, y0: pl.y };
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }));
  const t0 = performance.now(); let left = false, top = 0; while (performance.now() - t0 < 20000) { top = Math.max(top, pl.y); if (pl.air) left = true; if (left && !pl.air) break; await new Promise(r => setTimeout(r, 30)); } st.left = left; st.top = +top.toFixed(2); st.ring = c.ring; return st; });
const dust = await page.evaluate(async (run) => { const g = window.__game, G = g.G, pl = G.player, c = window.__dust, wait = (t) => new Promise(r => setTimeout(r, t)), gwait = async (sec) => { const t0 = G.time; for (let i = 0; i < 2400 && G.time - t0 < sec; i++) await wait(25); }, out = { run: run[0], land: run[1].ring, jump: run[1] }; c.dust = c.ring = 0;
  const V3 = G.camera.position.constructor, e = g.En.spawn('runner', pl.pos.x + 5, pl.pos.z, { active: true }); await gwait(2.2); out.enemy = c.dust; c.ring = 0; g.En.damage(e, 9999, 'body', new V3(1, 0, 0), new V3(e.pos.x, 1, e.pos.z), 'pistol'); for (let i = 0; i < 600 && !c.ring; i++) await wait(50); out.fall = c.ring;
  const p0 = pl.pitch, s = g.Weapons.state.shotgun, own = s.owned, cur = g.Weapons.cur; c.ring = 0; s.owned = true; s.mag = 2; g.Weapons.cur = 'shotgun'; g.Weapons.show(); g.Weapons.sw = 0; pl.pitch = -1.15; await gwait(0.3); g.Weapons.cool = 0; g.Weapons.rel = 0; g.Weapons.fire(); await wait(150); out.muzzle = c.ring;
  s.owned = own; g.Weapons.cur = cur; g.Weapons.show(); g.Weapons.sw = 0; g.Weapons.cool = 0; g.Weapons.pumpT = 0; pl.pitch = p0; pl.pos.x = c.x; pl.pos.z = c.z; pl.yaw = c.yaw; pl.hp = 100; out.floor = G.level.theme.floor; return out; }, [dustRun, dustJump]);
ok('Staub: Sprintschritte, Landung, Gegnerschritte, Sturz und Mündungsknall wirbeln Staub auf', dust.run >= 2 && dust.land >= 1 && dust.enemy >= 2 && dust.fall >= 1 && dust.muzzle >= 1, JSON.stringify(dust));
// Jeder Schuss knallt: mehrere Schrotladungen aus nächster Nähe in denselben Rumpf (zweites Durchschussloch) dürfen den Schusston nicht verschlucken
const knall = await page.evaluate(async () => { const g = window.__game, G = g.G, pl = G.player, W = g.Weapons, A = g.Audio, wait = (t) => new Promise(r => setTimeout(r, t)); let bang = 0; const s0 = A.shot.bind(A); A.shot = (k) => { bang++; return s0(k); };
  const errs = []; const ce = console.error; console.error = (...a) => { errs.push(String(a[0]).slice(0, 120)); ce(...a); };
  const s = W.state.shotgun, own = s.owned, cur = W.cur, p0 = pl.pitch, n0 = G.stats.shots; s.owned = true; W.cur = 'shotgun'; W.show(); W.sw = 0; let holes = 0;
  for (const ty of ['brute', 'runner']) { const e = g.En.spawn(ty, pl.pos.x - Math.sin(pl.yaw) * 1.4, pl.pos.z - Math.cos(pl.yaw) * 1.4, { active: true }); e.checkT = 1e9; e.cd = 1e9; e.hp = 1e6; await wait(250);
    for (let i = 0; i < 4; i++) { s.mag = 6; W.cool = 0; W.pumpT = 0; W.rel = 0; pl.pitch = -0.12 + i * 0.03; pl.hp = 100; W.fire(); await wait(120); } holes += e.sk && e.sk.holes ? e.sk.holes.n : 0; e.hp = 1; g.En.damage(e, 9999, 'head', { x: 0, y: 0, z: -1 }, e.pos, 'pistol'); }
  A.shot = s0; console.error = ce; s.owned = own; W.cur = cur; W.show(); W.sw = 0; W.cool = 0; W.pumpT = 0; pl.pitch = p0; pl.hp = 100; return { shots: G.stats.shots - n0, bang, errs }; });
ok('Schuss: jede Schrotladung aus nächster Nähe knallt, auch beim zweiten Durchschussloch', knall.shots === 8 && knall.bang === 8 && knall.errs.length === 0, JSON.stringify(knall));
// Waffen im ersten Kapitel: eine liegt gleich am Start, weitere am Weg; die Bildschirmmarke zeigt die nächste, die noch fehlt
const waffen = await page.evaluate(async () => { const g = window.__game, G = g.G, L = G.level, W = g.Weapons, pl = G.player, wait = (t) => new Promise(r => setTimeout(r, t)), GUN = { S: 'shotgun', M: 'smg', A: 'rifle', X: 'magnum' };
  const guns = L.pickups.filter(p => GUN[p.ch]), sp = L.spawns.P || L.start || null, out = { n: guns.length, long: guns.filter(p => p.ch === 'S' || p.ch === 'A').length, kinds: [...new Set(guns.map(p => p.ch))].sort().join('') };
  const home = [pl.pos.x, pl.pos.z], st = (L.startPos || { x: 10 * 3 + 1.5, z: 64 * 3 + 1.5 }); out.near = +Math.min(...guns.map(p => Math.hypot(p.x - st.x, p.z - st.z))).toFixed(1); out.solid = guns.filter(p => L.circleSolid(p.x, p.z, 0.3)).length; out.beam = guns.every(p => { let n = 0; p.grp.traverse(o => { if (o.geometry && o.geometry.type === 'CylinderGeometry' && o.material.blending === 2) n++; }); return n >= 2; });
  const own = {}; for (const id of ['shotgun', 'smg', 'rifle']) { own[id] = W.state[id].owned; W.state[id].owned = false; } const taken = guns.map(p => p.taken); for (const p of guns) p.taken = false;
  pl.pos.x = st.x; pl.pos.z = st.z; await wait(400); const el = document.getElementById('wmark'), tx = () => document.getElementById('wmark-text').textContent; out.on = el.classList.contains('on'); out.text = tx();
  W.state.shotgun.owned = true; await wait(400); out.text2 = tx(); W.state.smg.owned = W.state.rifle.owned = true; await wait(400); out.off = !el.classList.contains('on');
  for (const id in own) W.state[id].owned = own[id]; guns.forEach((p, i) => { p.taken = taken[i]; }); pl.pos.x = home[0]; pl.pos.z = home[1]; return out; });
ok('Waffen im ersten Kapitel: vier Fundstellen, eine am Start, Lichtsäule und Bildschirmmarke', waffen.n >= 4 && waffen.long >= 2 && waffen.kinds === 'AMS' && waffen.near < 12 && waffen.solid === 0 && waffen.beam && waffen.on && /Schrotflinte/.test(waffen.text) && waffen.text2 !== waffen.text && waffen.off, JSON.stringify(waffen));
// Tiere auf dem Schlossplatz: Tauben fliegen bei Lärm auf und landen woanders, die Katze flüchtet, Vögel kreisen am Himmel
const tiere = await page.evaluate(async () => { const g = window.__game, G = g.G, D = G.level.dress, A = D.animals, c = D.counts, wait = (t) => new Promise(r => setTimeout(r, t)), out = { pigeons: c.pigeons, beasts: c.beasts, gliders: c.gliders, bats: c.bats };
  const fl = A.flocks[0]; if (fl) { const x0 = fl.x, z0 = fl.z; D.noise(x0 + 1, z0, 6); out.up = fl.st; let top = 0; const T0 = G.time; while (fl.st && G.time - T0 < 14) { top = Math.max(top, ...fl.birds.map(o => o.g.position.y)); await wait(40); } out.top = +top.toFixed(1); out.down = fl.st; out.moved = +Math.hypot(fl.x - x0, fl.z - z0).toFixed(1); out.onGround = fl.birds.every(o => o.g.position.y === 0); }
  const b = A.beasts[0]; if (b) { const x0 = b.x, z0 = b.z, pl = G.player, L = G.level, home = [pl.pos.x, pl.pos.z];
    // Tiere weiter als 60 m entfernt ruhen: der Spieler tritt für die Prüfung auf 20 m heran (aber nicht so nah, dass das Tier schon vor ihm flieht)
    if (Math.hypot(b.x - pl.pos.x, b.z - pl.pos.z) > 45) for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283, x = b.x + Math.sin(a) * 20, z = b.z + Math.cos(a) * 20; if (!L.circleSolid(x, z, 0.6) && !L.isPit(Math.floor(x / 3), Math.floor(z / 3))) { pl.pos.x = x; pl.pos.z = z; break; } }
    await wait(200); D.noise(b.x + 1.5, b.z, 6); out.bolt = b.st; const T0 = G.time; while (G.time - T0 < 1.5) await wait(40); out.ran = +Math.hypot(b.x - x0, b.z - z0).toFixed(1); pl.pos.x = home[0]; pl.pos.z = home[1];
    D.shoot({ x: b.x, y: 5, z: b.z }, { x: 0, y: -1, z: 0 }, 9); out.dead = b.dead; }
  return out; });
ok('Tiere: Tauben fliegen auf und landen woanders, Katze flüchtet und ist verwundbar, Vögel kreisen', tiere.pigeons >= 5 && tiere.gliders >= 2 && tiere.up === 1 && tiere.top > 2 && tiere.down === 0 && tiere.onGround && (tiere.beasts === 0 || (tiere.bolt === 1 && tiere.ran > 1.5 && tiere.dead)), JSON.stringify(tiere));
// Ton: das Paket mit den Aufnahmen ist geladen; jeder Klang und die Musik im Kampf spielen, ohne einen Fehler zu werfen
const ton = await page.evaluate(async () => { const g = window.__game, G = g.G, A = g.Audio, wait = (t) => new Promise(r => setTimeout(r, t)); for (let i = 0; i < 150 && A.samples().state < 2; i++) await wait(200);
  const out = { ...A.samples(), ctx: A.state(), errs: [] }, P = { x: G.player.pos.x + 2, y: 1.5, z: G.player.pos.z }, ce = console.error; console.error = (...a) => { out.errs.push(String(a[0]).slice(0, 120)); ce(...a); };
  try { for (const k of ['pistol', 'smg', 'rifle', 'shotgun', 'magnum']) A.shot(k); for (const k of ['moan', 'groan', 'growl', 'alert', 'shriek', 'roar', 'die', 'gurgle', 'pain', 'bite', 'spit']) A.voice(P, k);
    for (const k of ['flesh', 'metal', 'car', 'glass', 'wood', 'stone']) A.impact(P, k); for (const k of ['tile', 'concrete', 'metal', 'dirt', 'water']) A.step(k, true); for (const k of ['magout', 'magin', 'rack', 'shell', 'pump1', 'pump2', 'cyl']) A.click(k);
    A.explosion(P, 1.3); A.estep(P, true, 'dirt'); A.shell('pistol'); A.door(P, true); A.headshot(); A.splat(P); A.slash(P); A.swing(); A.hurt(); A.thunder(); A.stinger(); A.caw(P); A.flap(P); A.clatter(P); A.chirp(P); A.owl(P); A.hiss(P); A.drip(P); A.crackle(P);
    const t0 = G.tension; for (let i = 0; i < 60; i++) { G.tension = 1; A.update(0.05, 100, i > 30); await wait(20); } G.tension = t0; } catch (e) { out.errs.push('!' + e.message); }
  await wait(300); console.error = ce; return out; });
ok('Ton: Aufnahmen sind geladen, alle Klänge und die Kampfmusik spielen ohne Fehler', ton.state === 2 && ton.n >= 190 && ton.errs.length === 0, JSON.stringify(ton));
// Aufgenommene Musik: das ruhige Stück des Schauplatzes läuft, bei Spannung kommt das Kampfstück dazu, im Endkampf wechselt es
const musik = await page.evaluate(async () => { const g = window.__game, G = g.G, A = g.Audio, wait = (t) => new Promise(r => setTimeout(r, t)), out = { errs: [] }, ce = console.error; console.error = (...a) => { out.errs.push(String(a[0]).slice(0, 120)); ce(...a); };
  const until = async (f) => { for (let i = 0; i < 150 && !f(); i++) await wait(100); return f(); }, t0 = G.tension;
  out.calm = await until(() => { const m = A.music(); return m.calm && m.playing.includes(m.calm); }); out.m0 = A.music();
  const hold = async (ms, boss) => { for (let i = 0; i < ms / 50; i++) { G.tension = 1; A.update(0.05, 100, boss); await wait(50); } };
  await hold(600, false); out.fight = await until(() => { G.tension = 1; return A.music().playing.includes('mu_fight'); });
  const up = A.update; A.update = function (dt, hp) { return up.call(this, dt, hp, true); }; // die Spielschleife meldet in jedem Bild „kein Endkampf“; für die Prüfung wird die Meldung fest auf Endkampf gestellt
  await hold(300, true); out.boss = await until(() => { G.tension = 1; return A.music().playing.includes('mu_boss'); }); out.m1 = A.music();
  A.update = up; A.update(0.05, 100, false); G.tension = t0; await wait(300); console.error = ce; return out; });
ok('Musik: ruhiges Stück läuft, Kampf- und Endkampfstück setzen bei Spannung ein', !!musik.calm && !!musik.fight && !!musik.boss && musik.errs.length === 0, JSON.stringify(musik));
// Raumklang: hinter einer Wand klingt es verdeckt, bei freier Sicht nicht; die Umgebungsaufnahme des Kapitels läuft; die Raumgröße liegt zwischen 0 und 1
const raum = await page.evaluate(async () => { const g = window.__game, G = g.G, A = g.Audio, L = G.level, pl = G.player, wait = (t) => new Promise(r => setTimeout(r, t)), out = { frei: -1, zu: -1, aus: -1 };
  for (let i = 0; i < 100 && !(A.ambience().loaded && A.ambience().room >= 0); i++) await wait(100);
  const cx = Math.floor(pl.pos.x / 3), cz = Math.floor(pl.pos.z / 3);
  for (let r = 2; r < 14 && (out.frei < 0 || out.zu < 0); r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dz)) !== r || L.isWall(cx + dx, cz + dz)) continue;
    const p = { x: (cx + dx) * 3 + 1.5, y: 1.4, z: (cz + dz) * 3 + 1.5 }, see = L.los(p.x, p.z, pl.pos.x, pl.pos.z), oc = A.occlusion(p);
    if (see && out.frei < 0) out.frei = oc; if (!see && out.zu < 0) { out.zu = oc; globalThis.__noOcclusion = true; out.aus = A.occlusion(p); globalThis.__noOcclusion = false; } }
  // Ereignis in der Ferne: die Aufnahmen des Kapitels sind geladen, und auf Zuruf erklingt eines
  for (let i = 0; i < 100 && A.ambience().events < 3; i++) await wait(100);
  const n0 = A.ambience().evN; globalThis.__evNow = true; for (let i = 0; i < 150 && A.ambience().evN === n0; i++) await wait(100);
  return Object.assign(out, A.ambience(), { theme: L.theme.name || '', evNeu: A.ambience().evN - n0 }); });
ok('Raumklang: Wände verdecken Schall, freie Sicht nicht; Umgebungsaufnahme läuft', raum.frei === 0 && raum.zu > 0 && raum.aus === 0 && raum.room >= 0 && raum.room <= 1 && !!raum.on && raum.loaded, JSON.stringify(raum));
ok('Ferne Ereignisse: Aufnahmen geladen, eines erklingt', raum.events >= 3 && raum.evNeu === 1 && !!raum.ev, JSON.stringify({ events: raum.events, neu: raum.evNeu, ev: raum.ev }));
// Sterben: verschiedene Abläufe (Zusammensacken, Knie, Pirouette, Taumeln, Salto, Umfallen); jeder endet am Boden, jeder Befallene gibt einen Laut von sich
const tod = await page.evaluate(async () => { const g = window.__game, G = g.G, pl = G.player, En = g.En, A = g.Audio, wait = (t) => new Promise(r => setTimeout(r, t)), kinds = {}, bad = [], list = []; let voice = 0; const v0 = A.voice.bind(A); A.voice = (p, k) => { if (k === 'die' || k === 'gurgle') voice++; return v0(p, k); };
  const errs = [], ce = console.error; console.error = (...a) => { errs.push(String(a[0]).slice(0, 120)); ce(...a); };
  for (let i = 0; i < 16; i++) { const a = pl.yaw + (i - 7.5) * 0.2, d = 3.5 + (i % 3), e = En.spawn(i % 5 === 4 ? 'runner' : i === 7 ? 'brute' : 'shambler', pl.pos.x - Math.sin(a) * d, pl.pos.z - Math.cos(a) * d, { active: false }); e.checkT = 1e9; e.cd = 1e9; list.push(e); }
  await wait(250); const dir = { x: -Math.sin(pl.yaw), y: 0, z: -Math.cos(pl.yaw) }; list.forEach((e, i) => { e.hp = 1; En.damage(e, 60, ['head', 'leg', 'body', 'head', 'body'][i % 5], dir, e.pos, ['pistol', 'rifle', 'magnum', 'smg'][i % 4]); });
  for (const e of list) kinds[e.dk] = (kinds[e.dk] || 0) + 1;
  const T0 = G.time; while (G.time - T0 < 3.4) { pl.hp = 100; await wait(50); }
  for (const e of list) { const p = e.root.position, r = e.root.rotation; if (![p.x, p.y, p.z, r.x, r.y, r.z].every(Number.isFinite) || p.y < -0.5 || p.y > 0.7 || !e.dead) bad.push(e.dk + ':' + p.y.toFixed(2) + (e.dead ? '' : ' lebt')); }
  A.voice = v0; console.error = ce; return { kinds, bad, voice, n: list.length, errs }; });
ok('Sterben: mehrere Abläufe, jeder endet am Boden, jeder Befallene gibt dabei einen Laut von sich', Object.keys(tod.kinds).length >= 4 && tod.bad.length === 0 && tod.voice >= tod.n && tod.errs.length === 0, JSON.stringify(tod));
// Schulteransicht: Taste C schaltet um, die Kamera steht hinter der Figur, die Figur ist sichtbar, ein Schuss trifft, was im Fadenkreuz steht
const view = await page.evaluate(async () => { const g = window.__game, G = g.G, pl = G.player, En = g.En, W = g.Weapons, A = g.Avatar, tick = (ms) => new Promise(r => setTimeout(r, ms));
  const key = () => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyC', bubbles: true })); };
  const fwd = { x: -Math.sin(pl.yaw), z: -Math.cos(pl.yaw) }, ego = Math.hypot(G.camera.position.x - pl.pos.x, G.camera.position.z - pl.pos.z);
  key(); const t0 = performance.now(); while (performance.now() - t0 < 20000 && !(G.tp && A.ready)) await tick(50); await tick(600);
  const c = G.camera.position, behind = -((c.x - pl.pos.x) * fwd.x + (c.z - pl.pos.z) * fwd.z), on = G.tp, fig = !!(A.e && A.e.root.visible), gun = !!A.gm;
  // Gegner genau auf den Sehstrahl der Kamera stellen und feuern
  pl.pitch = 0; const d = new (c.constructor)(); let free = false; for (let k = 0; k < 12 && !free; k++) { await tick(250); G.camera.getWorldDirection(d); free = !G.level.raycast(c, d, 7) && G.level.los(c.x, c.z, c.x + d.x * 6, c.z + d.z * 6); if (!free) pl.yaw += Math.PI / 6; } // freie Schussbahn suchen
  const x = c.x + d.x * 5.5, z = c.z + d.z * 5.5, e = En.spawn('shambler', x, z, { active: false }); e.checkT = 1e9; await tick(250);
  W.cur = 'pistol'; W.show(); W.sw = 0; W.rel = 0; W.state.pistol.mag = 5; W.cool = 0; const hp = e.hp, h0 = G.stats.hits; W.fire(); const hit = G.stats.hits > h0 || e.hp < hp || e.dead; En.damage(e, 1e5, 'head', d, e.pos.clone(), 'pistol');
  const mz = A.muzzle(new (c.constructor)()), mzd = Math.hypot(mz.x - pl.pos.x, mz.z - pl.pos.z);
  key(); await tick(300); return { ego: +ego.toFixed(2), on, behind: +behind.toFixed(2), fig, gun, hit, mzd: +mzd.toFixed(2), free, camY: +c.y.toFixed(2), off: !G.tp, hidden: !(A.e && A.e.root.visible) }; });
ok('Schulteransicht: Kamera hinter der Figur, Figur mit Waffe sichtbar, Schuss trifft das Fadenkreuz, Rückweg in die Ego-Ansicht', view.ego < 0.1 && view.on && view.behind > 0.8 && view.fig && view.gun && view.hit && view.mzd < 1.3 && view.off && view.hidden, view);
// Beschuss von Fahrzeugen: der Treffer sitzt auf der Karosserie (nicht auf der runden Hülle der Kollision), der Wagen qualmt erst und brennt dann
const shotAt = await page.evaluate(async () => { const g = window.__game, G = g.G, L = G.level, car = L.cars.find(c => !c.burn); if (!car) return { skip: true, cars: L.cars.length };
  const V3 = G.camera.position.constructor, o = new V3(4.6, 1.0, 0.3).applyMatrix4(car.M), d = new V3(car.x - o.x, 0, car.z - o.z).normalize(), ex = L.raycast(o, d, 30, true), co = L.raycast(o, d, 30), lamps = L.lamps.length;
  for (let i = 0; i < 5; i++) L.damageProp(car, 200); const half = car.hp < car.hp0 * 0.55 && !car.burn; for (let i = 0; i < 3; i++) L.damageProp(car, 200);
  return { cars: L.cars.length, surf: ex && ex.surf, t: ex && +ex.t.toFixed(2), tc: co && +co.t.toFixed(2), prop: !!(ex && ex.prop === car), half, burn: car.burn, lamp: L.lamps.length - lamps }; });
ok('Beschuss: Treffer sitzt auf der Karosserie, der Wagen qualmt erst und brennt dann', !shotAt.skip && (shotAt.surf === 'car' || shotAt.surf === 'glass') && shotAt.prop && shotAt.t > shotAt.tc && shotAt.half && shotAt.burn && shotAt.lamp === 1, shotAt);
// Der brennende Wagen geht hoch: Explosion mit Druckwelle, danach kein zweites Mal
const carBoom = await page.evaluate(async () => { const g = window.__game, G = g.G, L = G.level, pl = G.player, car = L.cars.find(c => c.burn && !c.blown); if (!car) return { skip: true };
  const b0 = G.stats.blasts || 0, hp = pl.hp; car.fuel = 0.15; for (let i = 0; i < 200 && !car.blown; i++) await new Promise(r => setTimeout(r, 50)); await new Promise(r => setTimeout(r, 300));
  const res = { blown: car.blown, blasts: (G.stats.blasts || 0) - b0, hurt: Math.round(hp - pl.hp), wave: G.wave !== undefined, wrack: !!car.husk && car.husk.visible && car.parts === null }; pl.hp = 100; pl.hurtT = 0; return res; });
ok('Fahrzeugbrand endet in einer Explosion, der Wagen steht danach als ausgebranntes Wrack da', !carBoom.skip && carBoom.blown && carBoom.blasts === 1 && carBoom.wrack, JSON.stringify(carBoom));
// Handgranate: Taste G wirft, der Vorrat sinkt, die Granate fliegt, bleibt liegen und zündet; Gegner im Umkreis sterben; Aufheben füllt den Vorrat
const gren = await page.evaluate(async () => { const g = window.__game, G = g.G, L = G.level, pl = G.player, Gr = g.Grenades, wait = (t) => new Promise(r => setTimeout(r, t)); for (const e of G.enemies) e.checkT = 1e9;
  let best = 0, bl = 0; for (let i = 0; i < 48; i++) { const a = i / 48 * 6.283, dx = -Math.sin(a), dz = -Math.cos(a); let d = 1; for (; d <= 22; d += 0.5) if (L.solidWorld(pl.pos.x + dx * d, pl.pos.z + dz * d) || !L.los(pl.pos.x, pl.pos.z, pl.pos.x + dx * d, pl.pos.z + dz * d)) break; if (d > bl) { bl = d; best = a; } }
  pl.yaw = best; pl.pitch = -0.05; Gr.n = 2; G.ui.grenades(2); await wait(200); return { lane: bl }; });
await page.keyboard.press('KeyG');
const gren2 = await page.evaluate(async () => { const g = window.__game, G = g.G, L = G.level, pl = G.player, Gr = g.Grenades, wait = (t) => new Promise(r => setTimeout(r, t));
  for (let i = 0; i < 100 && !Gr.live.length; i++) await wait(30); const l = Gr.live[0]; if (!l) return { thrown: false, n: Gr.n, gT: g.Weapons.gT };
  const res = { thrown: true, n: Gr.n, hud: document.getElementById('gren-n').textContent, b0: G.stats.blasts || 0, hp0: pl.hp }; let top = 0;
  for (let i = 0; i < 400 && l.fuse > 0.5; i++) { top = Math.max(top, l.p.y); await wait(20); }
  res.top = +top.toFixed(2); res.dist = +Math.hypot(l.p.x - pl.pos.x, l.p.z - pl.pos.z).toFixed(1); res.y = +l.p.y.toFixed(2);
  const made = []; for (const [dx, dz] of [[1.5, 0], [-1.2, 1.2], [0, -2.2]]) { let x = l.p.x + dx, z = l.p.z + dz; if (L.solidWorld(x, z)) { x = l.p.x; z = l.p.z; } const e = g.En.spawn('shambler', x, z, { active: false }); e.checkT = 1e9; made.push(e); }
  for (let i = 0; i < 300 && Gr.live.length; i++) await wait(20); await wait(250);
  res.live = Gr.live.length; res.blasts = (G.stats.blasts || 0) - res.b0; res.dead = made.filter(e => e.dead).length; res.hurt = Math.round(res.hp0 - pl.hp); pl.hp = 100; pl.hurtT = 0; G.bt = 0;
  const p = L.pickups.find(p => p.ch === '*' && !p.taken); res.pick = !!p; if (p) { L.collect(p); res.after = Gr.n; res.taken = p.taken; } return res; });
ok('Handgranate: Wurf mit G, Flugbahn, Zündung tötet Gegner im Umkreis, Aufheben füllt den Vorrat', gren2.thrown && gren2.n === 1 && gren2.hud === '1' && gren2.top > 1.2 && gren2.dist > 4 && gren2.live === 0 && gren2.blasts === 1 && gren2.dead === 3 && gren2.pick && gren2.after === 2 && gren2.taken, JSON.stringify({ ...gren, ...gren2 }));
await tp('x'); await wait(() => window.__game.G.player.keys.has('x')); await wait(() => window.__game.En.alive() >= 3); // im Testbrowser läuft die Spielzeit langsamer als die Uhr
const amb = await page.evaluate(() => ({ n: window.__game.En.alive(), obj: window.__game.G.level.objective }));
ok('Schlossplatz: Karte aufgenommen, Hinterhalt gestartet', amb.n >= 3 && amb.obj === 'Öffne das Schlosstor', JSON.stringify(amb));
await tp('R'); await page.evaluate(() => { window.__game.G.player.pos.z += 2; }); await wait(() => window.__game.G.level.doors.find(d => d.lock === 'x').open >= 1); ok('Schlosstor geöffnet', true);
await tp('E'); await page.waitForTimeout(800); await page.keyboard.press('KeyE'); await wait(() => window.__game.G.mode === 'done'); ok('Ausgang: Kapitel abgeschlossen', true);
await page.click('[data-go="next"]'); await wait(() => window.__game.G.mode === 'brief');
ok('Kapitel 2 geladen', await page.evaluate(() => window.__game.G.level.def.id === 'sanatorium'));
await page.click('[data-go="begin"]'); await wait(() => window.__game.G.mode === 'play');

// Tod und Neuversuch
await page.evaluate(() => { const p = window.__game.G.player; p.hp = 10; p.hurt(50, { x: p.pos.x + 1, z: p.pos.z }); });
await wait(() => window.__game.G.mode === 'dead'); ok('Tod erkannt', true);
await page.click('#s-dead [data-go="retry"]'); await wait(() => window.__game.G.mode === 'play'); ok('Neuversuch läuft', await page.evaluate(() => window.__game.G.player.hp >= 60));

// Pause und Fortsetzen
await page.keyboard.press('KeyP'); await wait(() => window.__game.G.mode === 'pause'); await page.click('[data-go="resume"]'); await wait(() => window.__game.G.mode === 'play'); ok('Pause und Fortsetzen', true);

// Kapitel 2, Sanatorium: Schlüsselkarte, Hinterhalt, rote Tür, Ausgang
await page.evaluate(() => { window.__game.G.player.hp = 1e6; window.__game.En.clear(); });
await tp('x'); await wait(() => window.__game.G.player.keys.has('x')); await wait(() => window.__game.En.alive() >= 2);
ok('Sanatorium: Karte aufgenommen, Hinterhalt gestartet', true);
await tp('R'); await page.evaluate(() => { window.__game.G.player.pos.z -= 2; });
await wait(() => window.__game.G.level.doors.find(d => d.lock === 'x').open >= 1); ok('Rote Tür geöffnet', true);
await tp('E'); await page.waitForTimeout(800); await page.keyboard.press('KeyE'); await wait(() => window.__game.G.mode === 'done'); await page.click('[data-go="next"]'); await wait(() => window.__game.G.mode === 'brief');
ok('Kapitel 3 geladen', await page.evaluate(() => window.__game.G.level.def.id === 'sewer'));

// Kapitel 5, Garten: Endgegner, Tor, Abspann
await page.evaluate(() => window.__game.startGame(4, true)); await wait(() => window.__game.G.mode === 'brief'); await page.click('[data-go="begin"]'); await wait(() => window.__game.G.mode === 'play');
ok('Kapitel 5 ist der Garten, Einstieg mit Schrotflinte, MP und Sturmgewehr', await page.evaluate(() => { const g = window.__game, s = g.Weapons.state; return g.G.level.def.id === 'garden' && s.shotgun.owned && s.smg.owned && s.rifle.owned && !s.magnum.owned; }));
await page.evaluate(() => { window.__game.G.player.hp = 1e6; });
await tp('E'); await page.waitForTimeout(800); await page.keyboard.press('KeyE'); await page.waitForTimeout(600);
ok('Tor bleibt zu, solange der Endgegner lebt', await page.evaluate(() => window.__game.G.mode === 'play'));
const boss = await page.evaluate(async () => { const { G, En } = window.__game, b = G.level.boss; b.activate(); await new Promise(r => setTimeout(r, 1500)); const st = b.state; En.damage(b, b.hp * 0.4, 'body', { x: 1, y: 0, z: 0 }, b.pos, 'rifle'); await new Promise(r => setTimeout(r, 3000)); const n = En.alive(); En.damage(b, 1e6, 'body', { x: 1, y: 0, z: 0 }, b.pos, 'rifle'); return { st, summoned: n, alive: G.level.bossAlive, left: En.alive() }; });
ok('Endgegner ruft Verstärkung und stirbt', boss.summoned > 1 && !boss.alive && boss.left === 0, JSON.stringify(boss));
await page.waitForTimeout(600); await page.keyboard.press('KeyE'); await wait(() => window.__game.G.mode === 'done'); await page.click('[data-go="next"]'); await wait(() => window.__game.G.mode === 'brief');

// Kapitel 6, Eisenwerk Laufach: vermessenes Gelände mit Bodenarten, Torkarte, Hinterhalt, Tor am Bach, Ausgang, Abspann
ok('Kapitel 6 ist das Eisenwerk', await page.evaluate(() => window.__game.G.level.def.id === 'works'));
await page.click('[data-go="begin"]'); await wait(() => window.__game.G.mode === 'play');
const werk = await page.evaluate(() => { const g = window.__game, L = g.G.level, K = {}, at = {}; L.gk.forEach((row, r) => { for (let c = 0; c < row.length; c++) { K[row[c]] = (K[row[c]] || 0) + 1; if (!at[row[c]] && !L.isWall(c, r)) at[row[c]] = [(c + 0.5) * 3, (r + 0.5) * 3]; } });
  let inst = 0; L.group.traverse((o) => { if (o.isInstancedMesh && o.count > 20) inst += o.count; });
  return { geb: L.def.geo.b.length, arten: Object.keys(K).sort().join(''), gras: at.g ? L.stepAt(...at.g) : '', asphalt: at.a ? L.stepAt(...at.a) : '', hind: L.props.filter(p => p.solid).length, baeume: L.def.geo.trees.length, inst, gegner: g.En.alive(), start: L.objective }; });
ok('Eisenwerk: vermessene Gebäude, fünf Bodenarten, Tritt nach Boden, Hof-Inventar, Kulissenbäume', werk.geb > 300 && werk.arten === 'agksy' && werk.gras === 'dirt' && werk.asphalt === 'concrete' && werk.hind > 150 && werk.inst >= werk.baeume * 0.9 && werk.gegner > 20 && /Torkarte/.test(werk.start), JSON.stringify(werk));
await page.evaluate(() => { window.__game.G.player.hp = 1e6; window.__game.En.clear(); });
await tp('x'); await wait(() => window.__game.G.player.keys.has('x')); await wait(() => window.__game.En.alive() >= 3);
ok('Eisenwerk: Torkarte aufgenommen, Hinterhalt gestartet', await page.evaluate(() => /Tor am Bach/.test(window.__game.G.level.objective)));
await tp('R'); await page.evaluate(() => { window.__game.G.player.pos.z -= 2; }); await wait(() => window.__game.G.level.doors.find(d => d.lock === 'x').open >= 1); ok('Tor am Bach geöffnet', true);
await tp('E'); await page.waitForTimeout(800); await page.keyboard.press('KeyE'); await wait(() => window.__game.G.mode === 'done'); await page.click('[data-go="next"]'); await wait(() => window.__game.G.mode === 'end'); ok('Abspann erreicht', true);
await page.click('#s-end [data-go="quit"]'); await wait(() => window.__game.G.mode === 'menu'); ok('Zurück im Hauptmenü', true);
ok('Keine Laufzeitfehler', errs === 0, String(errs));
console.log(fails ? `${fails} Test(s) fehlgeschlagen` : 'Alle Tests bestanden');
await browser.close(); server.close(); process.exit(fails ? 1 : 0);
