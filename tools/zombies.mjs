// Hilfsskript: stellt alle Gegnertypen hell beleuchtet in einer Reihe auf (zum Begutachten der Modelle).
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve('web'), out = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, req.url.split('?')[0]); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', e => console.log('[pageerror]', e.stack || e)); page.on('console', m => { if (m.type() === 'error') console.log('[err]', m.text()); });
await page.goto(`http://localhost:${server.address().port}/index.html`);
await page.waitForFunction(() => window.__game && window.__game.G.level, null, { timeout: 120000 });
await page.evaluate(() => window.__game.startGame(2, true));
await page.waitForFunction(() => window.__game.G.mode === 'brief', null, { timeout: 180000 });
const setup = (dist, list, bright, turn = 0) => page.evaluate(([dist, list, bright, turn]) => {
  const g = window.__game, G = g.G, p = G.player; if (G.mode !== 'play') g.beginPlay(); g.En.clear(); G.level.hemi.intensity = bright; p.hp = 1e6;
  // in die große Halle stellen
  p.pos.set(11.5 * 3, 0, 2.5 * 3); p.yaw = Math.PI; p.pitch = -0.05; G.diff = { ...G.diff, speed: 0 };
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  list.forEach((t, i) => { const o = (i - (list.length - 1) / 2) * 1.15; const e = g.En.spawn(t, p.pos.x + fx * dist + rx * o, p.pos.z + fz * dist + rz * o, { active: false }); e.yaw = p.yaw + turn + (i - (list.length - 1) / 2) * 0.12; e.checkT = 1e9; e.root.rotation.y = e.yaw; });
}, [dist, list, bright, turn]);
await setup(3.2, ['shambler', 'shambler', 'shambler', 'runner', 'spitter'], 3); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/z-group.png` });
await setup(1.7, ['shambler', 'shambler'], 3); await page.evaluate(() => { window.__game.G.player.pitch = 0.0; }); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/z-close.png` });
await setup(2.4, ['shambler', 'shambler', 'runner'], 3, Math.PI); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/z-back.png` });
await setup(0.95, ['shambler', 'shambler'], 2.2); await page.evaluate(() => { const g = window.__game; g.G.player.pitch = 0.12; g.Weapons.cur = 'knife'; g.Weapons.show(); }); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/z-face.png` });
for (let i = 0; i < 8; i++) { await setup(1.7, ['shambler', 'shambler', 'brute'], 3); if (await page.evaluate(() => window.__game.G.enemies.filter(e => e.weapon).length >= 2 && new Set(window.__game.G.enemies.filter(e => e.weapon).map(e => e.weapon.kind)).size > 1)) break; }
console.log('Bewaffnung:', await page.evaluate(() => JSON.stringify(window.__game.G.enemies.map(e => [e.type, e.weapon && e.weapon.kind, e.weapon && e.weapon.obj.getWorldPosition(new (e.root.position.constructor)()).toArray().map(v => +v.toFixed(2))]))));
await page.evaluate(() => { for (const e of window.__game.G.enemies) e.active = true; window.__game.G.diff.speed = 0; }); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/z-armed.png` });
await setup(4.5, ['brute', 'shambler'], 3); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/z-brute.png` });
await setup(2.6, ['shambler', 'shambler', 'runner'], 0.9); await page.waitForTimeout(800);
// ein paar Treffer verteilen, damit Einschüsse und Verstümmelung sichtbar werden
await page.evaluate(() => { const g = window.__game, W = g.Weapons, p = g.G.player; W.state.shotgun.owned = true; W.state.shotgun.mag = 6; for (let i = 0; i < 3; i++) { p.recoil = 0; p.pitch = -0.1; W.cur = 'pistol'; W.state.pistol.mag = 15; W.bloom = 0; W.fire(); } p.yaw += 0.35; W.cur = 'shotgun'; W.fire(); W.cur = 'pistol'; W.pumpT = 0; W.show(); p.yaw -= 0.35; });
await page.waitForTimeout(1800); await page.screenshot({ path: `${out}/z-shot.png` });
await browser.close(); server.close();
