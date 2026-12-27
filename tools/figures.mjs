// Hilfsskript: Nahaufnahmen der Figuren im Spiel – Durchschuss, Kopfschuss, abgetrennte Glieder, alle Gegnertypen.
//   node tools/figures.mjs [fall,fall,...]   ->  $SHOTS/f-<fall>.png   (ohne Angabe: alle Fälle)
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve('web'), out = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(out, { recursive: true });
const server = http.createServer((req, res) => { const p = path.join(root, req.url.split('?')[0]); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : p.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); res.end(d); }); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', e => console.log('[pageerror]', e.stack || e)); page.on('console', m => { if (m.type() === 'error') console.log('[err]', m.text()); });
await page.goto(`http://localhost:${server.address().port}/index.html`);
await page.waitForFunction(() => window.__game && window.__game.G.level, null, { timeout: 120000 });
await page.evaluate(() => window.__game.startGame(2, true));
await page.waitForFunction(() => window.__game.G.mode === 'brief', null, { timeout: 180000 });
const stage = (type, skin, turn = 0, dist = 1.9, pitch = -0.1) => page.evaluate(([type, skin, turn, dist, pitch]) => {
  const g = window.__game, G = g.G, p = G.player; if (G.mode !== 'play') g.beginPlay(); g.En.clear(); G.level.hemi.intensity = 2.6; p.hp = 1e6; G.wScene.visible = false; G.diff = { ...G.diff, speed: 0 }; G.slowmo = 1;
  p.pos.set(12.5 * 3, 0, 2.5 * 3); p.yaw = Math.PI; p.pitch = pitch;
  const e = g.En.spawn(type, p.pos.x - Math.sin(p.yaw) * dist, p.pos.z - Math.cos(p.yaw) * dist, { active: false, skin }); e.yaw = p.yaw + turn; e.root.rotation.y = e.yaw; e.checkT = 1e9; e.pose.limp = 0; window.__e = e; return !!e.sk;
}, [type, skin, turn, dist, pitch]);
const shoot = (id, pitch) => page.evaluate(([id, pitch]) => { const g = window.__game, W = g.Weapons, p = g.G.player; p.pitch = pitch; p.recoil = 0; W.state[id].owned = true; W.state[id].mag = 6; W.cur = id; W.show(); g.G.wScene.visible = false; W.bloom = 0; W.cool = 0; W.fire(); }, [id, pitch]);
const hit = (dmg, zone, src, side = 0.12, y) => page.evaluate(([dmg, zone, src, side, y]) => { const g = window.__game, G = g.G, e = window.__e, p = G.player; const d = { x: e.pos.x - p.pos.x, y: 0, z: e.pos.z - p.pos.z }, l = Math.hypot(d.x, d.z); d.x /= l; d.z /= l; const pt = e.pos.clone(); pt.y = y || (zone === 'head' ? e.headY : zone === 'leg' ? 0.5 : 1.25); pt.x += side; g.En.damage(e, dmg, zone, d, pt, src); }, [dmg, zone, src, side, y]);
const wait = (ms) => page.waitForTimeout(ms), look = (pitch, yaw = 0) => page.evaluate(([pitch, yaw]) => { const p = window.__game.G.player; p.pitch = pitch; p.yaw = Math.PI + yaw; }, [pitch, yaw]);
const snap = async (name, clip = { x: 340, y: 0, width: 600, height: 720 }) => { await page.screenshot({ path: `${out}/f-${name}.png`, clip }); console.log('Bild', name); };
const freeze = async (ms) => { const t = await page.evaluate(() => window.__game.G.time); await page.waitForFunction((t) => window.__game.G.time >= t, t + ms / 1000, { timeout: 400000 }); await page.evaluate(() => { window.__game.G.slowmo = 0.02; }); await wait(400); }; // Spielzeit laufen lassen (Mündungsfeuer aus), dann fast anhalten
const sure = async (fn) => { await page.evaluate(() => { window.__r = Math.random; Math.random = () => 0.01; }); await fn(); await page.evaluate(() => { Math.random = window.__r; }); }; // Zufall festhalten: Glied reißt sicher ab
// Treffer an einer Stelle im Körperraum des Gegners: lx seitlich (+ = seine linke Seite), y Höhe
const hitAt = (dmg, zone, src, lx, y) => page.evaluate(([dmg, zone, src, lx, y]) => { const g = window.__game, G = g.G, e = window.__e, p = G.player; const d = { x: e.pos.x - p.pos.x, y: 0, z: e.pos.z - p.pos.z }, l = Math.hypot(d.x, d.z); d.x /= l; d.z /= l; const pt = e.pos.clone(); pt.y = y; pt.x += Math.cos(e.yaw) * lx; pt.z -= Math.sin(e.yaw) * lx; return g.En.damage(e, dmg, zone, d, pt, src); }, [dmg, zone, src, lx, y]);
const run = (ms) => page.evaluate(() => { window.__game.G.slowmo = 1; }).then(() => page.evaluate(() => window.__game.G.time)).then(t => page.waitForFunction((t) => window.__game.G.time >= t, t + ms / 1000, { timeout: 400000 }));
const CASES = {
  // Zerfetzen: Glieder reißen am lebenden Gegner ab, Schädeldecke, Oberkörper, Leiche
  async armlive() { await stage('shambler', 'doctor', 0.35, 2.1, -0.12); await wait(1500); await hitAt(20, 'body', 'magnum', 0.2, 1.25); await freeze(330); await snap('armlive', { x: 240, y: 0, width: 800, height: 720 }); await run(1600); await freeze(10); await look(-0.4); await snap('armlive2', { x: 140, y: 0, width: 1000, height: 720 }); },
  async hand() { await stage('shambler', 'scrubs', 0.3, 1.7, -0.25); await wait(1500); await sure(async () => { await hitAt(30, 'body', 'pistol', -0.2, 1.2); await hitAt(30, 'body', 'pistol', -0.2, 1.2); }); await freeze(300); await snap('hand'); },
  async crawl() { await stage('shambler', 'patient', 0.5, 2.6, -0.4); await wait(1500); await hitAt(40, 'leg', 'magnum', 0.1, 0.4); await freeze(300); await snap('crawl0', { x: 140, y: 0, width: 1000, height: 720 }); await run(1500); await freeze(10); await snap('crawl', { x: 140, y: 0, width: 1000, height: 720 }); await page.evaluate(() => { window.__e.yaw += 1.6; window.__e.root.rotation.y = window.__e.yaw; }); await run(300); await freeze(10); await snap('crawl2', { x: 140, y: 0, width: 1000, height: 720 }); },
  async skull() { await stage('shambler', 'nurse', 0.5, 1.5, 0.05); await wait(1500); await page.evaluate(() => { window.__e.hp = 20; }); await sure(() => hit(40, 'head', 'pistol')); await freeze(330); await snap('skull'); },
  async headfly() { await stage('shambler', 'scrubs', 0.3, 1.7, -0.05); await wait(1500); await sure(() => hit(9999, 'head', 'knife')); await freeze(380); await snap('headfly', { x: 140, y: 0, width: 1000, height: 720 }); },
  async torso() { await stage('shambler', 'doctor', 0.2, 3.4, -0.12); await wait(1500); await page.evaluate(() => { window.__e.hp = 40; }); await sure(() => shoot('shotgun', -0.08)); await freeze(330); await look(-0.12); await snap('torso', { x: 140, y: 0, width: 1000, height: 720 }); await run(1500); await freeze(10); await look(-0.3); await snap('torso2', { x: 140, y: 0, width: 1000, height: 720 }); },
  async gib() { await stage('shambler', 'scrubs', 0.2, 2.0, -0.15); await wait(1500); await page.evaluate(() => { window.__e.hp = 40; }); await sure(() => shoot('shotgun', -0.12)); await freeze(300); await look(-0.2); await snap('gib', { x: 140, y: 0, width: 1000, height: 720 }); await run(1800); await freeze(10); await look(-0.5); await snap('gib2', { x: 140, y: 0, width: 1000, height: 720 }); },
  async soak() { await stage('shambler', 'nurse', 0, 1.5); await wait(1500); await page.evaluate(() => { window.__e.hp = window.__e.maxHp = 400; }); for (const [s, y] of [[0.06, 1.3], [-0.08, 1.15], [0.02, 1.0], [0.0, 1.2]]) await hit(70, 'body', 'pistol', s, y); await run(400); await freeze(10); await snap('soak'); },
  async corpsehit() { await stage('shambler', 'scrubs', 0.3, 2.6, -0.5); await wait(1200); await hit(9999, 'body', 'pistol'); await run(3600); await page.evaluate(() => { const g = window.__game, e = window.__e, p = g.G.player; const off = e.dieDir * 0.85 * e.T.scale, o = p.pos.clone().setY(1.6), d = new (o.constructor)(e.pos.x + Math.sin(e.yaw) * off, 0.16, e.pos.z + Math.cos(e.yaw) * off).sub(o).normalize(); for (let i = 0; i < 3; i++) g.En.corpses(o, d, 20, 36, 'rifle'); window.__hit = e.cHp || 0; }); console.log('Leiche getroffen:', await page.evaluate(() => window.__hit)); await freeze(250); await snap('corpsehit', { x: 140, y: 100, width: 1000, height: 620 }); },
  async hole() { await stage('shambler', 'scrubs', 0, 1.5); await wait(1500); await shoot('magnum', -0.2); await freeze(260); await look(-0.2); await snap('hole'); },
  async holeback() { await stage('shambler', 'doctor', Math.PI, 1.5); await wait(1500); await shoot('shotgun', -0.2); await freeze(260); await look(-0.2); await snap('holeback'); },
  async head() { await stage('shambler', 'patient', 0.3, 2.0, 0); await wait(1500); await hit(9999, 'head', 'magnum'); await freeze(420); await snap('head'); },
  async arm() { await stage('shambler', 'nurse', 0.5, 2.0); await wait(1500); await sure(() => hit(9999, 'body', 'magnum')); await freeze(380); await snap('arm'); },
  async leg() { await stage('shambler', 'scrubs', 0.4, 2.4, -0.3); await wait(1500); await sure(() => hit(9999, 'leg', 'magnum')); await freeze(380); await snap('leg'); },
  async runner() { await stage('runner', 'runner', 0.5, 1.9); await wait(1800); await snap('runner'); },
  async spitter() { await stage('spitter', 'spitter', 0.5, 1.9); await wait(1800); await snap('spitter'); },
  async brute() { await stage('brute', 'brute', 0.4, 2.4); await wait(1800); await snap('brute'); },
  async wounds() { await stage('shambler', 'doctor', 0, 1.5); await wait(1500); for (const [s, y] of [[0.08, 1.3], [-0.1, 1.15], [0.02, 1.0]]) await hit(8, 'body', 'pistol', s, y); await hit(8, 'head', 'pistol', 0.02); await wait(500); await snap('wounds'); },
  async pool() { await stage('shambler', 'scrubs', 0, 2.2, -0.5); await wait(1200); await hit(9999, 'body', 'explosion'); await freeze(1500); await snap('pool', { x: 240, y: 200, width: 800, height: 520 }); },
  async corpse() { await stage('shambler', 'nurse', 0.3, 2.4, -0.45); await wait(1200); await hit(9999, 'body', 'pistol'); await freeze(3800); await snap('corpse', { x: 240, y: 200, width: 800, height: 520 }); },
};
for (const c of (process.argv[2] ? process.argv[2].split(',') : Object.keys(CASES))) await CASES[c]();
await browser.close(); server.close();
