// Abmischung prüfen: misst im Audio-Thread Spitzen- und Effektivpegel jedes Klangs einzeln.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = '/home/user/aschenfieber/web', types = { '.html': 'text/html', '.js': 'text/javascript', '.pack': 'application/octet-stream' };
const server = http.createServer((req, res) => { const p = path.join(root, req.url.split('?')[0]); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.addInitScript(() => {
  const orig = AudioNode.prototype.connect;
  const code = `class Meter extends AudioWorkletProcessor { constructor() { super(); this.pk = 0; this.sum = 0; this.n = 0; this.port.onmessage = () => { this.port.postMessage({ pk: this.pk, rms: Math.sqrt(this.sum / Math.max(1, this.n)) }); this.pk = 0; this.sum = 0; this.n = 0; }; }
    process(inputs) { const d = inputs[0][0]; if (d) for (let i = 0; i < d.length; i++) { const v = d[i], a = Math.abs(v); if (a > this.pk) this.pk = a; this.sum += v * v; this.n++; } return true; } } registerProcessor('meter', Meter);`;
  AudioNode.prototype.connect = function (dest, ...a) {
    if (dest instanceof AudioDestinationNode && !window.__tap) { window.__tap = true; const c = this.context, src = this;
      c.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'application/javascript' }))).then(() => { const n = new AudioWorkletNode(c, 'meter', { numberOfOutputs: 0 }); orig.call(src, n); window.__meter = n; }); }
    return orig.call(this, dest, ...a); };
  const read = () => new Promise(r => { window.__meter.port.onmessage = (e) => r(e.data); window.__meter.port.postMessage(0); });
  window.__meas = async (ms, fn) => { await read(); fn(); await new Promise(r => setTimeout(r, ms)); const d = await read(); return { peak: +d.pk.toFixed(3), rms: +d.rms.toFixed(4) }; };
});
await page.goto(`http://localhost:${server.address().port}/index.html`);
await page.waitForFunction(() => window.__game && window.__game.G.level, null, { timeout: 120000 });
await page.click('[data-go="age"]'); await page.waitForFunction(() => window.__meter, null, { timeout: 20000 });
const res = await page.evaluate(async () => { const A = window.__game.Audio, out = {}; A.stopAmbient(); await new Promise(r => setTimeout(r, 500));
  for (let i = 0; i < 100 && A.samples().state < 2; i++) await new Promise(r => setTimeout(r, 200)); out.aufnahmen = A.samples(); A.stopAmbient();
  await new Promise(r => setTimeout(r, 3000));
  out.stille = await window.__meas(500, () => {});
  for (const k of ['pistol', 'shotgun', 'rifle', 'smg', 'magnum']) out[k] = await window.__meas(900, () => A.shot(k));
  out.hurt = await window.__meas(500, () => A.hurt()); out.munition = await window.__meas(500, () => A.pickup('ammo')); out.karte = await window.__meas(500, () => A.pickup('key')); out.schritt = await window.__meas(400, () => A.step('tile', false)); out.rennen = await window.__meas(400, () => A.step('tile', true));
  out.ui = await window.__meas(400, () => A.ui()); out.deny = await window.__meas(500, () => A.deny()); out.herz = await window.__meas(600, () => A.heartbeat()); out.kopfschuss = await window.__meas(600, () => A.headshot());
  out.magazin = await window.__meas(500, () => A.click('mag')); out.messer = await window.__meas(500, () => A.swing()); out.leer = await window.__meas(400, () => A.dry_());
  out.stimme = await window.__meas(1500, () => A.voice({ x: 0, y: 1.5, z: 3 }, 'groan')); out.treffer = await window.__meas(500, () => A.impact({ x: 0, y: 1.5, z: 3 }, 'flesh')); out.testton = await window.__meas(900, () => A.test()); out.explosion = await window.__meas(2500, () => A.explosion({ x: 0, y: 1, z: 7 })); out.granate = await window.__meas(500, () => A.bounce({ x: 0, y: 0.1, z: 4 }, 1)); out.splint = await window.__meas(700, () => A.pin());
  const P = { x: 0, y: 1.5, z: 3 };
  for (const k of ['moan', 'growl', 'alert', 'shriek', 'roar', 'die', 'gurgle', 'pain', 'bite']) out['stimme_' + k] = await window.__meas(1800, () => A.voice(P, k));
  for (const k of ['metal', 'car', 'glass', 'wood', 'stone']) out['treffer_' + k] = await window.__meas(450, () => A.impact(P, k));
  for (const k of ['magout', 'magin', 'rack', 'pump1', 'shell', 'cyl']) out['griff_' + k] = await window.__meas(500, () => A.click(k));
  out.schritt_erde = await window.__meas(400, () => A.step('dirt', false)); out.schritt_beton = await window.__meas(400, () => A.step('concrete', true)); out.schritt_metall = await window.__meas(400, () => A.step('metal', false)); out.schritt_wasser = await window.__meas(500, () => A.step('water', false));
  out.gegnerschritt = await window.__meas(400, () => A.estep(P, false, 'tile')); out.huelse = await window.__meas(1500, () => A.shell('pistol')); out.tuer = await window.__meas(1500, () => A.door(P, false)); out.platsch = await window.__meas(500, () => A.splat(P));
  out.donner = await window.__meas(4000, () => A.thunder()); out.schock = await window.__meas(3000, () => A.stinger()); out.kraehe = await window.__meas(1500, () => A.caw(P)); out.vogel = await window.__meas(2500, () => A.chirp(P)); out.feuer = await window.__meas(900, () => A.crackle(P));
  A.open = true; out.pistol_frei = await window.__meas(1200, () => A.shot('pistol')); out.explosion_frei = await window.__meas(3000, () => A.explosion({ x: 0, y: 1, z: 8 }, 1)); A.open = false;
  const G = window.__game.G; A.demo('boss'); for (let i = 0; i < 150 && A.music().tracks.length < 3; i++) await new Promise(r => setTimeout(r, 100)); A.demo('off'); A.stopAmbient(); await new Promise(r => setTimeout(r, 1500)); // Musikstücke vorab laden
  for (const th of ['city', 'cityday', 'forest', 'sewer']) { G.tension = 0; A.startAmbient(th); await new Promise(r => setTimeout(r, 4000)); out['ruhe_' + th] = await window.__meas(9000, () => { for (let i = 0; i < 180; i++) setTimeout(() => A.update(0.05, 100, false), i * 50); }); }
  G.tension = 1; out.kampf_city = await window.__meas(9000, () => { for (let i = 0; i < 180; i++) setTimeout(() => { G.tension = 1; A.update(0.05, 100, false); }, i * 50); }); out.endkampf = await window.__meas(9000, () => { for (let i = 0; i < 180; i++) setTimeout(() => { G.tension = 1; A.update(0.05, 100, true); }, i * 50); }); G.tension = 0; A.stopAmbient(); await new Promise(r => setTimeout(r, 3500));
  A.startAmbient('menu'); out.menu = await window.__meas(8000, () => {}); A.startAmbient('sanatorium'); out.sanatorium = await window.__meas(7000, () => { for (let i = 0; i < 140; i++) setTimeout(() => A.update(0.05, 100, false), i * 50); }); A.startAmbient('lab'); out.labor = await window.__meas(7000, () => { for (let i = 0; i < 140; i++) setTimeout(() => A.update(0.05, 100, false), i * 50); });
  return out; });
for (const [k, v] of Object.entries(res)) console.log(k.padEnd(12), JSON.stringify(v));
await browser.close(); server.close();
