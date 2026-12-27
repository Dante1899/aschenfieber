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
// Bewegungsprobe: Bildfolgen von Gang (Seitenansicht, Kamera fährt mit), Treffer und Tod als Kontaktbogen.
await page.evaluate(() => {
  const g = window.__game, G = g.G; window.__mv = { e: null, v: 0, last: G.time };
  const tick = () => { const m = window.__mv, dt = G.time - m.last; m.last = G.time; if (m.e && m.v && !m.e.dead) { const p = G.player, sx = Math.sin(m.e.yaw) * m.v * dt, sz = Math.cos(m.e.yaw) * m.v * dt; m.e.pos.x += sx; m.e.pos.z += sz; p.pos.x += sx; p.pos.z += sz; } requestAnimationFrame(tick); }; tick();
});
const stage = (type, turn, v, dist = 3.3) => page.evaluate(([type, turn, v, dist]) => {
  const g = window.__game, G = g.G, p = G.player; if (G.mode !== 'play') g.beginPlay(); g.En.clear(); G.level.hemi.intensity = 2.6; p.hp = 1e6; G.wScene.visible = false; G.diff = { ...G.diff, speed: 0 };
  p.pos.set(12.5 * 3, 0, 2.5 * 3); p.yaw = Math.PI; p.pitch = -0.12;
  const e = g.En.spawn(type, p.pos.x - Math.sin(p.yaw) * dist, p.pos.z - Math.cos(p.yaw) * dist, { active: false }); e.yaw = p.yaw + turn; e.root.rotation.y = e.yaw; e.checkT = 1e9; e.pose.limp = 0;
  window.__mv.e = e; window.__mv.v = v; return true;
}, [type, turn, v, dist]);
const strip = async (name, n, step, clip = { x: 400, y: 110, width: 480, height: 520 }) => {
  const shots = []; const t0 = await page.evaluate(() => window.__game.G.time);
  for (let i = 0; i < n; i++) { await page.waitForFunction((t) => window.__game.G.time >= t, t0 + i * step, { timeout: 120000 }); shots.push((await page.screenshot({ clip })).toString('base64')); }
  const sheet = await browser.newPage({ viewport: { width: 4 * 300, height: Math.ceil(n / 4) * 326 } });
  await sheet.setContent(`<body style="margin:0;background:#000;display:grid;grid-template-columns:repeat(4,300px)">${shots.map(s => `<img width="300" src="data:image/png;base64,${s}">`).join('')}</body>`);
  await sheet.screenshot({ path: `${out}/${name}.png` }); await sheet.close(); console.log('Bogen', name);
};
const slow = (k) => page.evaluate((k) => { window.__game.G.slowmo = k; }, k);
const hit = (dmg, zone, src) => page.evaluate(([dmg, zone, src]) => { const g = window.__game, G = g.G, e = window.__mv.e, p = G.player; window.__mv.v = 0; const d = { x: e.pos.x - p.pos.x, y: 0, z: e.pos.z - p.pos.z }, l = Math.hypot(d.x, d.z); d.x /= l; d.z /= l; const pt = e.pos.clone(); pt.y = zone === 'head' ? e.headY : zone === 'leg' ? 0.5 : 1.25; pt.x += 0.12; g.En.damage(e, dmg, zone, d, pt, src); }, [dmg, zone, src]);
console.log('Modelle', await page.evaluate(async () => { await window.__game.loadModels(); return window.__game.modelCount(); }));
const big = { x: 240, y: 20, width: 800, height: 680 };
await stage('shambler', 0, 0, 2.3); await page.evaluate(() => { window.__game.G.player.pitch = -0.2; }); await page.waitForTimeout(2500); await page.screenshot({ path: `${out}/s-front.png`, clip: big });
await stage('shambler', Math.PI / 2, 1.1, 2.6); await page.waitForTimeout(2500); await slow(0.3); await strip('s-walk', 8, 0.16); await slow(1);
console.log(await page.evaluate(() => { const e = window.__mv.e; return JSON.stringify({ sk: !!e.sk, name: e.sk && e.sk.T.name, la: e.LA, lb: e.LB, ak: e.AK, hipY: e.hipY, headY: e.headY }); }));
await browser.close(); server.close();
