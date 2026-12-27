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
// Porträts: ein Gegner mittig, von vorn, im Halbprofil und im Profil
const portrait = (type, turn, dist = 0.8) => page.evaluate(([type, turn, dist]) => {
  const g = window.__game, G = g.G, p = G.player; if (G.mode !== 'play') g.beginPlay(); g.En.clear(); G.level.hemi.intensity = 2.4; p.hp = 1e6; G.wScene.visible = false;
  p.pos.set(11.5 * 3, 0, 2.5 * 3); p.yaw = Math.PI; p.pitch = 0; G.diff = { ...G.diff, speed: 0 };
  const e = g.En.spawn(type, p.pos.x - Math.sin(p.yaw) * dist, p.pos.z - Math.cos(p.yaw) * dist, { active: false }); e.yaw = p.yaw + turn; e.checkT = 1e9; e.root.rotation.y = e.yaw;
  Object.assign(e.pose, { hunch: 0, tilt: 0, head: 0, nod: -0.12, twist: 0 }); p.eye = undefined;
}, [type, turn, dist]);
let i = 0;
for (const [type, turn, dist] of [['shambler', 0, 0.75], ['shambler', 0.7, 0.75], ['shambler', 1.57, 0.75], ['runner', 0.3, 0.75], ['shambler', 0, 1.6]]) {
  await portrait(type, turn, dist); await page.waitForTimeout(1300); await page.screenshot({ path: `${out}/p-${i++}.png`, clip: dist < 1 ? { x: 340, y: 60, width: 600, height: 600 } : { x: 240, y: 0, width: 800, height: 720 } });
}
await browser.close(); server.close();
