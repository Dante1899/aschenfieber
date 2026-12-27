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
await page.evaluate(() => window.__game.startGame(0, true));
await page.waitForFunction(() => window.__game.G.mode === 'brief', null, { timeout: 180000 });
// Lichtprobe: stellt den Spieler vor die nächste Deckenlampe, mit einem Gegner darunter (Schatten, Lichtkegel, Verschattung).
const place = (n, flash) => page.evaluate(([n, flash]) => {
  const g = window.__game, G = g.G, p = G.player, L = G.level; if (G.mode !== 'play') g.beginPlay(); g.En.clear(); p.hp = 1e6; G.diff = { ...G.diff, speed: 0 };
  const lamps = L.lamps.filter(l => !l.red && !l.flicker), l = lamps[n % lamps.length];
  // freie Blickrichtung zur Lampe suchen
  let best = null; for (let a = 0; a < 16; a++) { const an = a / 16 * Math.PI * 2, x = l.x + Math.sin(an) * 4.2, z = l.z + Math.cos(an) * 4.2; if (L.los(x, z, l.x, l.z) && !L.solidWorld(x, z)) { best = [x, z, an]; break; } }
  if (!best) return 'keine freie Sicht';
  p.pos.set(best[0], 0, best[1]); p.yaw = best[2]; p.pitch = -0.02; p.flashOn = flash;
  const e = g.En.spawn('shambler', l.x + 0.3, l.z + 0.2, { active: false }); e.yaw = best[2]; e.root.rotation.y = e.yaw; e.checkT = 1e9;
  return [l.x, l.z, best].join(' ');
}, [n, flash]);
for (const [n, flash, name] of [[0, false, 'l-0-dark'], [0, true, 'l-0-flash'], [2, false, 'l-2-dark'], [2, true, 'l-2-flash']]) {
  console.log(name, await place(n, flash)); await page.waitForTimeout(2500); await page.screenshot({ path: `${out}/${name}.png` });
}
await page.evaluate(() => { window.__game.G.gtao.enabled = false; }); await page.waitForTimeout(800); await page.screenshot({ path: `${out}/l-2-flash-noao.png` });
await browser.close(); server.close();
