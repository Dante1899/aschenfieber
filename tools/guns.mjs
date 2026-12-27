// Hilfsskript: zeigt jede Waffe hell ausgeleuchtet in Hüft- und Zielhaltung (zum Abstimmen der Modelle).
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve('web'), out = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, req.url.split('?')[0]); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
page.on('pageerror', e => console.log('[pageerror]', e.stack || e)); page.on('console', m => { if (m.type() === 'error') console.log('[err]', m.text()); });
await page.goto(`http://localhost:${server.address().port}/index.html`);
await page.waitForFunction(() => window.__game && window.__game.G.level, null, { timeout: 120000 });
await page.evaluate(() => window.__game.startGame(0, true));
await page.waitForFunction(() => window.__game.G.mode === 'brief', null, { timeout: 180000 });
await page.evaluate((process_dark) => { const g = window.__game; g.beginPlay(); g.En.clear(); if (!process_dark) g.G.level.hemi.intensity = 3.5; for (const id of g.Weapons.order) { g.Weapons.state[id].owned = true; g.Weapons.state[id].reserve = 90; } }, !!process.env.DARK);
const ids = (process.argv[2] || 'pistol,magnum,shotgun,smg,rifle,knife').split(',');
for (const id of ids) {
  await page.evaluate((id) => { const W = window.__game.Weapons; W.cur = id; W.show(); W.sw = 0; W.rel = 0; W.cool = 0; W.forceAim = 0; }, id);
  await page.waitForTimeout(700); await page.screenshot({ path: `${out}/gun-${id}-hip.png` });
  await page.evaluate(() => { window.__game.Weapons.forceAim = 1; }); await page.waitForTimeout(900); await page.screenshot({ path: `${out}/gun-${id}-ads.png` });
}
await browser.close(); server.close();
