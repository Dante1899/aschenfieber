// Rauchtest im Headless-Browser: lädt das Spiel, startet Kapitel, schießt, macht Screenshots.
// Aufruf: node tools/test.mjs [level] [--touch]
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'http';
import fs from 'fs';
import path from 'path';

const root = path.resolve(process.argv.includes('--dist') ? 'apple/Aschenfieber/Game' : 'web'), out = process.env.SHOTS || '/tmp/shots';
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
}).listen(0);
const port = server.address().port, level = +(process.argv[2] || 0), touch = process.argv.includes('--touch');

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: touch ? { width: 844, height: 390 } : { width: 1280, height: 720 }, hasTouch: touch, deviceScaleFactor: 1 });
const errors = [];
page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()); console.log('[console.error]', m.text()); } });
page.on('pageerror', e => { errors.push(String(e)); console.log('[pageerror]', e.stack || e); });
await page.goto(`http://localhost:${port}/index.html${touch ? '?touch=1' : ''}`);
await page.waitForFunction(() => window.__game && window.__game.G.level, null, { timeout: 120000 });
const shot = async (name) => { await page.waitForTimeout(400); await page.screenshot({ path: `${out}/${name}.png` }); console.log('shot', name); };
await shot('01-age');
await page.click('[data-go="age"]'); await page.waitForTimeout(1500); await shot('02-menu');
await page.evaluate((i) => window.__game.startGame(i, true), level);
await page.waitForFunction(() => window.__game.G.mode === 'brief', null, { timeout: 180000 }); await shot('03-brief');
await page.evaluate(() => window.__game.beginPlay());
await page.waitForTimeout(2500); await shot('04-play');
// Gegner direkt vor die Kamera stellen und Waffen durchprobieren
const info = await page.evaluate(() => {
  const { G, En, Weapons } = window.__game, p = G.player;
  for (const id of Weapons.order) { Weapons.state[id].owned = true; Weapons.state[id].reserve = 90; }
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  En.spawn('shambler', p.pos.x + fx * 3.2, p.pos.z + fz * 3.2, { active: true });
  En.spawn('runner', p.pos.x + fx * 4.5 + 1, p.pos.z + fz * 4.5, { active: true });
  return { enemies: G.enemies.length, q: G.q.name, mode: G.mode };
});
console.log(info);
await page.waitForTimeout(1200); await shot('05-enemies');
for (const [i, id] of ['pistol', 'shotgun', 'smg', 'rifle', 'magnum', 'knife'].entries()) {
  await page.evaluate((id) => { const W = window.__game.Weapons; W.cur = id; W.show(); W.sw = 0; W.rel = 0; W.cool = 0; }, id);
  await page.waitForTimeout(500);
  await page.mouse.move(640, 360); await page.mouse.down(); await page.waitForTimeout(140); await page.screenshot({ path: `${out}/06-${i}-${id}-fire.png` }); await page.mouse.up();
  await page.waitForTimeout(700); await page.screenshot({ path: `${out}/06-${i}-${id}.png` });
}
const st = await page.evaluate(() => { const { G } = window.__game; return { stats: G.stats, hp: G.player.hp, enemies: G.enemies.map(e => [e.type, Math.round(e.hp), e.dead, e.active]), mode: G.mode, tension: G.tension }; });
console.log(JSON.stringify(st));
await page.waitForTimeout(3000); await shot('07-later');
console.log(errors.length ? `FEHLER: ${errors.length}` : 'keine Fehler');
await browser.close(); server.close();
