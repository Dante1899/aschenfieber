// Tonprüfung: zapft das Signal vor dem Lautsprecher an und misst, ob wirklich etwas ankommt
// (Menüklick, Atmosphäre, Schüsse, nach Pause/Fortsetzen) und ob das Signal sauber bleibt (kein NaN).
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve(process.argv.includes('--dist') ? 'apple/Aschenfieber/Game' : 'web');
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const p = path.join(root, req.url.split('?')[0]); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
let errs = 0; page.on('pageerror', e => { errs++; console.log('[pageerror]', e.stack || e); }); page.on('console', m => { if (m.type() === 'error') { errs++; console.log('[err]', m.text()); } });
await page.addInitScript(() => {
  const orig = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...a) {
    if (dest instanceof AudioDestinationNode && !window.__tap) { const an = this.context.createAnalyser(); an.fftSize = 2048; orig.call(this, an); window.__tap = an; window.__actx = this.context;
      // lückenloser Pegel: jeder Tonblock wird ausgewertet, auch wenn der Testbrowser gerade lange an einem Bild rechnet
      const sp = this.context.createScriptProcessor(2048, 1, 1); window.__blk = 0; sp.onaudioprocess = (e) => { const d = e.inputBuffer.getChannelData(0); let q = 0; for (let i = 0; i < d.length; i++) q += d[i] * d[i]; window.__blk = Math.max(window.__blk, Math.sqrt(q / d.length)); }; orig.call(this, sp); orig.call(sp, dest); }
    return orig.call(this, dest, ...a);
  };
  // Pegel über eine Zeitspanne: Spitzenwert des Effektivwerts, dazu NaN-Zähler
  window.__level = async (ms) => { const an = window.__tap; if (!an) return { state: 'kein Kontext' }; const buf = new Float32Array(an.fftSize), fr = new Float32Array(an.frequencyBinCount), hz = an.context.sampleRate / an.fftSize; let peak = 0, mid = 0, nan = 0; const end = performance.now() + ms; window.__blk = 0;
    while (performance.now() < end) { an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) { if (Number.isNaN(v)) nan++; else s += v * v; } peak = Math.max(peak, Math.sqrt(s / buf.length));
      an.getFloatFrequencyData(fr); let m = 0; for (let i = Math.ceil(250 / hz); i < fr.length; i++) m += Math.pow(10, fr[i] / 10); mid = Math.max(mid, Math.sqrt(m)); await new Promise(r => setTimeout(r, 25)); }
    await new Promise(r => setTimeout(r, 120)); peak = Math.max(peak, window.__blk || 0); // Blöcke, die noch unterwegs waren
    return { state: window.__actx.state, rms: +peak.toFixed(4), mid: +mid.toFixed(4), nan }; };
});
await page.goto(`http://localhost:${server.address().port}/index.html`);
const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 180000 });
let fails = 0; const ok = (name, cond, extra) => { console.log((cond ? 'OK   ' : 'FAIL ') + name, JSON.stringify(extra)); if (!cond) fails++; };
const loud = (r) => r.state === 'running' && r.rms > 0.003 && !r.nan, small = (r) => loud(r) && r.mid > 0.004; // small: auch auf kleinen Lautsprechern hörbar
await wait(() => window.__game && window.__game.G.level);
// Niedrige Bildqualität: der Pegelmesser tastet per Zeitgeber ab und verpasst kurze Schüsse, wenn der Testbrowser an großen Szenen lange rechnet
await page.evaluate(() => { const e = document.getElementById('set-q'); e.value = 'low'; e.dispatchEvent(new Event('change', { bubbles: true })); });
await page.click('[data-go="age"]'); let r = await page.evaluate(() => window.__level(500)); ok('Menüklick ist hörbar', loud(r), r);
r = await page.evaluate(() => window.__level(7000)); ok('Menümusik', small(r), r);
await page.click('[data-go="newgame"]'); await wait(() => window.__game.G.mode === 'brief');
await page.click('[data-go="begin"]'); await wait(() => window.__game.G.mode === 'play');
r = await page.evaluate(() => window.__level(6000)); ok('Atmosphäre im Spiel', small(r), r);
// Ein Schuss zählt erst, wenn die Waffe wirklich gefeuert hat: im großen ersten Kapitel ist sie im Testbrowser erst spät gezogen
const shot = (ms) => page.evaluate(async (ms) => { const g = window.__game, W = g.Weapons, n = () => g.G.stats.shots; let s0 = n();
  for (let i = 0; i < 80 && n() === s0; i++) { W.cool = 0; W.fire(); if (n() === s0) await new Promise(r => setTimeout(r, 150)); }
  await new Promise(r => setTimeout(r, 1500)); s0 = n(); W.cool = 0; const p = window.__level(ms); W.fire(); const res = await p; res.fired = n() > s0; return res; }, ms);
r = await shot(1200); ok('Pistolenschuss', loud(r) && r.fired && r.rms > 0.03, r);
r = await page.evaluate(async () => { const { G, En } = window.__game, p = G.player; En.clear(); const e = En.spawn('shambler', p.pos.x - Math.sin(p.yaw) * 3, p.pos.z - Math.cos(p.yaw) * 3, { active: true }); const l = window.__level(5000); return l; }); ok('Gegner in der Nähe (Stimme, Schritte, Musik)', loud(r), r);
await page.keyboard.press('KeyP'); await wait(() => window.__game.G.mode === 'pause'); await page.waitForTimeout(400);
let q = await page.evaluate(() => window.__level(600)); ok('In der Pause ist es still', q.state === 'suspended', q);
await page.click('[data-go="pset"]'); await page.click('#set-test'); q = await page.evaluate(() => window.__level(700)); ok('Testton in den Einstellungen', loud(q) && q.rms > 0.05, q);
await page.waitForTimeout(900); q = await page.evaluate(() => window.__level(300)); ok('Danach wieder still', q.state === 'suspended', q);
await page.click('#s-settings [data-go="back"]');
await page.click('[data-go="resume"]'); await wait(() => window.__game.G.mode === 'play');
r = await page.evaluate(async () => { const W = window.__game.Weapons; W.cool = 0; const p = window.__level(1500); W.fire(); return p; }); ok('Nach Pause und Fortsetzen', loud(r) && r.rms > 0.03, r);
await page.evaluate(() => { const p = window.__game.G.player; p.hp = 5; p.hurt(50, { x: p.pos.x + 1, z: p.pos.z }); }); await wait(() => window.__game.G.mode === 'dead');
await page.click('#s-dead [data-go="retry"]'); await wait(() => window.__game.G.mode === 'play');
r = await shot(1200); ok('Nach Tod und Neuversuch', loud(r) && r.fired && r.rms > 0.03, r);
ok('Keine Laufzeitfehler', errs === 0, errs);
console.log(fails ? `${fails} Tonprüfung(en) fehlgeschlagen` : 'Ton: alle Prüfungen bestanden');
await browser.close(); server.close(); process.exit(fails ? 1 : 0);
