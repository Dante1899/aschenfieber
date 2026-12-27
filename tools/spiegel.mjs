// Prüft die Spiegelschicht des Bodens auf Stufe Hoch: wird gebaut, zeichnet ein Bild, keine Fehler. Legt Fotos ab.
// Aufruf: node tools/spiegel.mjs [Zielordner für Bilder]   (Kapitel 1 bei Nacht und das Sanatorium)
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web'), out = process.argv[2] || '';
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); }).listen(0);
await new Promise(r => server.on('listening', r));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 960, height: 540 } }); await page.addInitScript(() => { window.__fixedRes = true; }); const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
let fails = 0; const ok = (name, good, info = '') => { console.log((good ? 'OK   ' : 'FEHL ') + name + (info ? '  ' + info : '')); if (!good) fails++; };
await page.goto(`http://localhost:${server.address().port}/index.html`); await page.waitForFunction(() => window.__game && window.__game.G.level, null, { timeout: 240000 });
await page.evaluate(() => { const e = document.getElementById('set-q'); e.value = 'high'; e.dispatchEvent(new Event('change', { bubbles: true })); window.__game.G.settings.tod = 'night'; });
for (const [lv, name] of [[0, 'Schlossplatz bei Nacht'], [1, 'Sanatorium']]) {
  await page.evaluate((lv) => window.__game.startGame(lv, true), lv); await page.waitForFunction(() => window.__game.G.mode === 'brief', null, { timeout: 240000 });
  const r = await page.evaluate(async () => { const g = window.__game, G = g.G; await g.loadModels(); await g.Weapons.loadModels(); await g.loadProps(); g.beginPlay(); for (const e of G.enemies) e.checkT = 1e9; G.player.pitch = -0.15;
    await new Promise(r => setTimeout(r, 3000)); const m = G.level.refl; if (!m) return { built: false };
    const rt = m.getRenderTarget(), w = rt.width, h = rt.height, half = rt.texture.type === 1016, raw = half ? new Uint16Array(4 * 64 * 36) : new Uint8Array(4 * 64 * 36), px = new Float32Array(raw.length); G.renderer.readRenderTargetPixels(rt, Math.floor(w / 2) - 32, Math.floor(h / 2) - 18, 64, 36, raw); const hf = (v) => { const e = (v >> 10) & 31, m = v & 1023; return e === 0 ? m / 1024 * 6.1e-5 : Math.pow(2, e - 15) * (1 + m / 1024); }; for (let i = 0; i < raw.length; i++) px[i] = half ? hf(raw[i]) : raw[i] / 255; let sum = 0, max = 0; for (let i = 0; i < px.length; i += 4) { const v = px[i] + px[i + 1] + px[i + 2]; sum += v; max = Math.max(max, v); }
    return { built: true, size: [w, h], mean: +(sum / (px.length / 4)).toFixed(4), max: +max.toFixed(3), props: g.propCount() }; });
  ok(`${name}: Spiegelschicht gebaut und mit Bild gefüllt`, r.built && r.max > 0.001 && errs.length === 0, JSON.stringify(r) + (errs.length ? ' – ' + errs.slice(0, 2).join(' | ') : ''));
  if (out) await page.screenshot({ path: path.join(out, `spiegel-${lv}.png`) });
}
await b.close(); server.close(); console.log(fails ? `${fails} Prüfung(en) fehlgeschlagen` : 'Spiegelung: alle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
