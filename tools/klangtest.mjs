// Prüft den Klangtest im Hauptmenü: öffnen, jede Schaltfläche drücken, Musikproben anspielen, zurück ins Menü.
// Aufruf: node tools/klangtest.mjs [Bilddatei]
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web'), types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); }).listen(0);
await new Promise(r => server.on('listening', r));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
let fails = 0; const ok = (name, good, info = '') => { console.log((good ? 'OK   ' : 'FEHL ') + name + (info ? '  ' + info : '')); if (!good) fails++; };
await page.goto(`http://localhost:${server.address().port}/index.html`);
await page.waitForFunction(() => window.__game && window.__game.G.level, null, { timeout: 240000 });
await page.click('[data-go="age"]');
await page.waitForFunction(() => window.__game.Audio.samples().state >= 2, null, { timeout: 120000 });
const menu = await page.evaluate(async () => { const A = window.__game.Audio; for (let i = 0; i < 150 && !A.music().playing.includes('mu_menu'); i++) await new Promise(r => setTimeout(r, 100)); return A.music(); });
ok('Menü spielt das aufgenommene Stück', menu.playing.includes('mu_menu'), JSON.stringify(menu));
await page.click('[data-go="sounds"]'); await page.waitForTimeout(300);
const n = await page.evaluate(() => ({ chips: document.querySelectorAll('#snd-list .chip').length, heads: [...document.querySelectorAll('#snd-list h3')].map(h => h.textContent), state: document.getElementById('snd-state').textContent, on: document.getElementById('s-sounds').classList.contains('on') }));
ok('Klangtest öffnet sich und zeigt alle Gruppen', n.on && n.chips > 250 && n.heads.length >= 18, `${n.chips} Schaltflächen, ${n.heads.length} Gruppen – ${n.state}`);
if (process.argv[2]) await page.screenshot({ path: process.argv[2] });
// alle Schaltflächen außer den Musikproben, in Schüben
const pressed = await page.evaluate(async () => { const c = [...document.querySelectorAll('#snd-list .chip')].filter(b => !/Bent and|Unseen|Ossuary|Zombie Chase|Death and|Berechnete|Menümusik/.test(b.textContent)); for (let i = 0; i < c.length; i++) { c[i].click(); if (i % 25 === 24) await new Promise(r => setTimeout(r, 400)); } await new Promise(r => setTimeout(r, 1500)); return c.length; });
ok('Jede Schaltfläche spielt ohne Fehler', pressed > 250 && errs.length === 0, `${pressed} gedrückt` + (errs.length ? ' – ' + errs.slice(0, 3).join(' | ') : ''));
const mus = await page.evaluate(async () => { const A = window.__game.Audio, out = {}, wait = (t) => new Promise(r => setTimeout(r, t)), chip = (re) => [...document.querySelectorAll('#snd-list .chip')].find(b => re.test(b.textContent));
  for (const [key, re, want] of [['stadt', /Bent and/, 'mu_city'], ['innen', /Unseen/, 'mu_inside'], ['wild', /Ossuary/, 'mu_wild'], ['kampf', /Zombie Chase/, 'mu_fight'], ['boss', /Death and/, 'mu_boss']]) { chip(re).click(); for (let i = 0; i < 150 && !A.music().playing.includes(want); i++) await wait(100); out[key] = A.music().playing.includes(want); }
  chip(/Berechnete/).click(); await wait(600); out.score = A.music().playing.length === 0; return out; });
ok('Musikproben: jedes Stück lässt sich anspielen', Object.values(mus).every(Boolean) && errs.length === 0, JSON.stringify(mus) + (errs.length ? ' – ' + errs.slice(0, 3).join(' | ') : ''));
await page.click('[data-go="sndback"]');
const back = await page.evaluate(async () => { const A = window.__game.Audio; for (let i = 0; i < 100 && !A.music().playing.includes('mu_menu'); i++) await new Promise(r => setTimeout(r, 100)); return { menu: document.getElementById('s-menu').classList.contains('on'), m: A.music() }; });
ok('Zurück: Hauptmenü mit Menümusik', back.menu && back.m.playing.includes('mu_menu'), JSON.stringify(back.m));
await browser.close(); server.close();
console.log(fails ? `${fails} Prüfung(en) fehlgeschlagen` : 'Klangtest: alle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
