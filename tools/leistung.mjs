// Prüft die Leistungsregelung: Bildpunkt-Obergrenze, Zurücknehmen und vorsichtiges Wiederanheben der Auflösung, geglättete Bildzeiten,
// Bildraten-Anzeige, Vorladen ohne Fehler. Die Regelung wird mit vorgegebenen Bildzeiten gefüttert; echte Bildraten misst das Werkzeug nicht.
// Aufruf: node tools/leistung.mjs
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); }).listen(0);
await new Promise(r => server.on('listening', r));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 960, height: 540 } }); await page.addInitScript(() => { window.__fixedRes = true; });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
let fails = 0; const ok = (name, good, info = '') => { console.log((good ? 'OK   ' : 'FEHL ') + name + (info ? '  ' + info : '')); if (!good) fails++; };
await page.goto(`http://localhost:${server.address().port}/index.html`); await page.waitForFunction(() => window.__game && window.__game.G.level, null, { timeout: 240000 });
await page.evaluate(() => { const e = document.getElementById('set-q'); e.value = 'high'; e.dispatchEvent(new Event('change', { bubbles: true })); window.__game.G.settings.tod = 'night'; });
await page.evaluate(() => window.__game.startGame(0, true)); await page.waitForFunction(() => window.__game.G.mode === 'brief', null, { timeout: 240000 });
const r = await page.evaluate(async () => { const g = window.__game, G = g.G, pf = g.perf, P = pf.P, wait = (t) => new Promise(r => setTimeout(r, t)), out = {};
  await g.loadModels(); g.beginPlay(); for (const e of G.enemies) e.checkT = 1e9; await wait(1500);
  const feed = (ms, secs) => { for (let t = 0; t < secs; t += ms / 1000) pf.feed(ms / 1000); };
  out.refl = !!G.level.refl; out.d0 = pf.dyn; out.moon = { auto: G.level.moon.shadow.autoUpdate, map: !!G.level.moon.shadow.map };
  feed(30, 4.2); out.d1 = pf.dyn; out.r1 = P.reflOff;            // erste Messung zu langsam: Auflösung auf 80 %
  feed(30, 2.2); out.d2 = pf.dyn; out.r2 = P.reflOff;            // weiter zu langsam: Spiegelung aus
  feed(30, 8); out.d3 = pf.dyn; out.vis = G.level.refl.visible;  // dann bis zur Untergrenze
  feed(16.6, 8); out.d4 = pf.dyn;                                // flüssig, aber Wartezeit noch nicht um
  feed(16.6, 5); out.d5 = pf.dyn; out.w5 = P.wait;               // nach der Wartezeit ein Schritt herauf
  feed(30, 3); out.d6 = pf.dyn; out.w6 = P.wait;                 // Versuch gescheitert: zurück, Wartezeit verdoppelt
  feed(16.6, 15); out.d7 = pf.dyn;                               // 15 s reichen jetzt nicht mehr
  out.saved = JSON.parse(localStorage.getItem('aschenfieber.perf') || 'null');
  const js = [16.2, 17.1, 16.7, 16.9, 16.4, 16.6, 17.3, 16.1, 16.8, 16.7, 16.5, 17.0, 16.6, 16.9, 16.3, 16.8]; for (const v of js) pf.pace(v / 1000);
  out.pace = [16.1, 17.3, 16.7, 33.6, 25, 50.2].map(v => +(pf.pace(v / 1000) * 1000).toFixed(2));
  const cb = document.getElementById('set-fps'); cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); await wait(2500); out.perf = document.getElementById('perf').textContent; out.hidden = document.getElementById('perf').hidden;
  cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true })); await wait(800); out.hidden2 = document.getElementById('perf').hidden; return out; });
ok('Vorladen und Spielstart ohne Fehler, Schattenbild im Wechseltakt', errs.length === 0 && r.moon.auto === false && r.moon.map, JSON.stringify(r.moon) + (errs.length ? ' – ' + errs.slice(0, 2).join(' | ') : ''));
ok('Zu langsam: erst Auflösung auf 80 %, dann Spiegelung aus, dann bis zur Untergrenze', r.refl && r.d0 === 1 && Math.abs(r.d1 - 0.8) < 0.01 && !r.r1 && r.r2 && Math.abs(r.d2 - 0.8) < 0.01 && Math.abs(r.d3 - 0.55) < 0.01 && r.vis === false, JSON.stringify({ d0: r.d0, d1: r.d1, d2: r.d2, d3: r.d3, r2: r.r2 }));
ok('Wieder herauf erst nach der Wartezeit, nach gescheitertem Versuch doppelt so lange', r.d4 === r.d3 && r.d5 > r.d4 && Math.abs(r.d6 - r.d3) < 0.01 && r.w6 === 2 * r.w5 && r.d7 === r.d6, JSON.stringify({ d4: r.d4, d5: r.d5, d6: r.d6, w5: r.w5, w6: r.w6, d7: r.d7 }));
ok('Ergebnis wird je Bildschirm gemerkt', !!r.saved && Object.keys(r.saved).some(k => k.startsWith('high:960x540@')), JSON.stringify(r.saved));
ok('Bildzeiten: Schwankungen geglättet, doppelte Bildzeit als Vielfaches, Ausreißer unverändert', r.pace[0] === r.pace[1] && r.pace[1] === r.pace[2] && Math.abs(r.pace[3] - 2 * r.pace[0]) < 0.01 && r.pace[4] === 25 && Math.abs(r.pace[5] - 3 * r.pace[0]) < 0.6, JSON.stringify(r.pace));
ok('Bildraten-Anzeige lässt sich ein- und ausschalten', !r.hidden && /B\/s · längstes Bild \d+ ms · gerechnet \d+×\d+, gezeigt 960×540 · high/.test(r.perf) && r.hidden2, r.perf);
// Obergrenze der Bildpunkte: großer Bildschirm auf Stufe Niedrig (schnell genug für den Software-Renderer)
await page.evaluate(() => { const e = document.getElementById('set-q'); e.value = 'low'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await page.setViewportSize({ width: 2400, height: 1350 }); await page.waitForTimeout(1500);
const c = await page.evaluate(() => { const g = window.__game, P = g.perf.P, cv = document.getElementById('c'), U = g.G.final.uniforms; return { w: P.w, h: P.h, cw: cv.width, ch: cv.height, up: U.uUp.value, sharp: +U.uSharp.value.toFixed(2), src: [U.uSrc.value.x, U.uSrc.value.y] }; });
ok('Bildpunkt-Obergrenze: 2400×1350 wird mit höchstens 2,6 Millionen Bildpunkten gerechnet und geschärft auf volle Größe gebracht', c.w * c.h <= 2.62e6 && c.w * c.h > 2.5e6 && c.cw === 2400 && c.ch === 1350 && c.up === 1 && c.sharp > 0.55 && c.src[0] === c.w, JSON.stringify(c));
await b.close(); server.close(); console.log(fails ? `${fails} Prüfung(en) fehlgeschlagen` : 'Leistung: alle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
