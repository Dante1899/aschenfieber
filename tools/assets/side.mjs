// Hilfsskript: Seitenansicht der Waffenmodelle mit Maßraster (2 cm), um Griff, Lauf und Visier auszumessen.
//   node tools/assets/side.mjs [pistol,magnum,...]   ->  $SHOTS/side-<id>.png   (z nach links = Mündung, y nach oben)
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve('web'), out = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(out, { recursive: true });
const server = http.createServer((req, res) => { const p = path.join(root, req.url.split('?')[0]); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : p.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); res.end(d); }); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 700 } });
page.on('pageerror', e => console.log('[pageerror]', e.stack || e));
await page.goto(`http://localhost:${server.address().port}/index.html`);
await page.waitForFunction(() => window.__game && window.__game.G.level, null, { timeout: 120000 });
for (const id of (process.argv[2] || 'pistol,magnum,shotgun,smg,rifle,knife').split(',')) {
  const info = await page.evaluate(async (id) => {
    const THREE = await import('three'), { loadGLB } = await import('./js/skinned.js');
    const gun = (await loadGLB('w_' + id)).scene, sc = new THREE.Scene(); sc.background = new THREE.Color(0x8a9098); sc.add(gun, new THREE.HemisphereLight(0xffffff, 0x666666, 3)); const dl = new THREE.DirectionalLight(0xffffff, 3); dl.position.set(1, 1, 0.3); sc.add(dl);
    const b = new THREE.Box3().setFromObject(gun), W = 1400, H = 700, len = Math.max(b.max.z - b.min.z, (b.max.y - b.min.y) * 2) * 1.12, cz = (b.max.z + b.min.z) / 2, cy = (b.max.y + b.min.y) / 2;
    const cam = new THREE.OrthographicCamera(-len / 2, len / 2, len / 4, -len / 4, 0.01, 10); cam.position.set(2, cy, cz); cam.lookAt(0, cy, cz); // Blick von rechts: -z (Mündung) liegt links
    const grid = new THREE.Group(), mk = (c) => new THREE.LineBasicMaterial({ color: c });
    for (let v = -1; v <= 1.0001; v += 0.02) { const k = Math.round(v * 100), m = mk(k === 0 ? 0xff2020 : k % 10 === 0 ? 0x101010 : 0x5a6068); grid.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-1, v, -2), new THREE.Vector3(-1, v, 2)]), m), new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-1, -2, v), new THREE.Vector3(-1, 2, v)]), m)); }
    sc.add(grid);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.style.cssText = 'position:fixed;left:0;top:0;z-index:99999'; document.body.appendChild(cv); window.__side && window.__side.remove(); window.__side = cv;
    const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true }); r.setSize(W, H, false); r.render(sc, cam); r.dispose();
    return { min: b.min.toArray().map(v => +v.toFixed(3)), max: b.max.toArray().map(v => +v.toFixed(3)) };
  }, id);
  await page.screenshot({ path: `${out}/side-${id}.png` }); console.log(id, JSON.stringify(info));
}
await browser.close(); server.close();
