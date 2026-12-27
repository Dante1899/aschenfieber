// Hilfsskript: Rundgang durch ein Kapitel ohne Gegner – Bilder der Ausstattung von mehreren Standpunkten.
//   TOD=day|dusk|night und Q=low|medium|high|ultra wählen Tageszeit und Bildqualität
//   node tools/scenery.mjs <kapitel 0..n> [anzahl] ["spalte,zeile,grad[,neigung];..."]   ->  $SHOTS/s<kapitel>-<nr>.png, dazu die Zählung der Ausstattung
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve('web'), out = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary' };
const server = http.createServer((req, res) => { const p = path.join(root, req.url.split('?')[0]); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); }).listen(0);
const level = +(process.argv[2] || 0), count = +(process.argv[3] || 5);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); let errors = 0; await page.addInitScript(() => { window.__fixedRes = true; }); // Bilder in voller Rechenauflösung, ohne Leistungsregelung
page.on('pageerror', e => { errors++; console.log('[pageerror]', e.stack || e); }); page.on('console', m => { if (m.type() === 'error') { errors++; console.log('[err]', m.text()); } });
await page.goto(`http://localhost:${server.address().port}/index.html`);
await page.waitForFunction(() => window.__game && window.__game.G.level, null, { timeout: 120000 });
await page.evaluate((t) => { if (t) window.__game.G.settings.tod = t; }, process.env.TOD || ''); // Tageszeit für Außenkapitel: TOD=day|dusk|night
if (process.env.Q) await page.evaluate((q) => { const e = document.getElementById('set-q'); e.value = q; e.dispatchEvent(new Event('change', { bubbles: true })); }, process.env.Q); // Bildqualität: Q=low|medium|high|ultra
await page.evaluate((i) => window.__game.startGame(i, true), level);
await page.waitForFunction(() => window.__game.G.mode === 'brief', null, { timeout: 240000 });
const spots = await page.evaluate((count) => {
  const g = window.__game, G = g.G, L = G.level; g.beginPlay(); g.En.clear(); G.player.hp = 1e6; G.wScene.visible = false; L.queue.length = 0; L.fired = new Set(['x']); L.trigger = () => {};
  const open = (c, r) => !L.isWall(c, r) && !'DRU'.includes(L.ch(c, r)), cand = [];
  for (let r = 0; r < L.h; r++) for (let c = 0; c < L.w; c++) { if (!open(c, r)) continue; for (const [dx, dz, yaw] of [[0, -1, 0], [0, 1, Math.PI], [-1, 0, Math.PI / 2], [1, 0, -Math.PI / 2]]) { let n = 0; while (n < 8 && open(c + dx * (n + 1), r + dz * (n + 1))) n++; if (open(c - dx, r - dz)) continue; if (n >= 3) cand.push({ c, r, yaw, n: n + ((c * 7 + r * 13) % 5) * 0.3 }); } }
  cand.sort((a, b) => b.n - a.n); const pick = [];
  for (const k of cand) { if (pick.length >= count) break; if (pick.every(p => Math.hypot(p.c - k.c, p.r - k.r) > 4.5)) pick.push(k); }
  console.log(JSON.stringify(L.dress.counts)); return { pick, counts: L.dress.counts, props: L.props.length };
}, count);
if (process.argv[4]) spots.pick = process.argv[4].split(';').map(t => { const [c, r, deg, pitch] = t.split(',').map(Number); return { c, r, yaw: deg * Math.PI / 180, pitch }; }); // eigene Standpunkte: spalte,zeile,blickwinkel[,neigung];...
console.log('Ausstattung:', JSON.stringify(spots.counts), 'Hindernisse:', spots.props);
let i = 0;
for (const s of spots.pick) {
  const t = await page.evaluate((s) => { const G = window.__game.G, p = G.player; p.pos.set(G.level.cx(s.c), 0, G.level.cx(s.r)); p.yaw = s.yaw; p.pitch = s.pitch === undefined || Number.isNaN(s.pitch) ? -0.06 : s.pitch; return G.time; }, s);
  await page.waitForFunction((t) => window.__game.G.time >= t, t + 0.5, { timeout: 240000 }); await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/s${level}${process.env.TOD ? process.env.TOD[0] : ""}-${++i}.png` }); console.log("Bild", `s${level}${process.env.TOD ? process.env.TOD[0] : ""}-${i}`, s.c, s.r);
}
console.log(errors ? `${errors} Fehler` : 'keine Fehler'); await browser.close(); server.close();
