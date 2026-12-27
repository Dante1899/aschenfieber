// Hilfsskript: Kopfmodell im Studiolicht von vorn, im Halbprofil und im Profil (schneller Blick beim Modellieren).
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve('web'), out = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const html = `<!doctype html><body style="margin:0;background:#111"><script type="importmap">{ "imports": { "three": "./vendor/three.module.min.js", "three/addons/": "./vendor/addons/" } }</script><canvas id="c" width="1400" height="760"></canvas>
<script type="module">
import * as THREE from 'three';
import { G } from './js/state.js';
G.q = { name: 'high', tex: 512, texBig: true, aniso: 4, shadows: false, particles: 1 };
const { buildBody, lib } = await import('./js/anatomy.js');
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true }); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1; r.setScissorTest(true);
const mk = (seed, type, bald) => {
  let s = seed; const old = Math.random; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1b1d20); const b = buildBody(type, 1); Math.random = old; scene.add(b.root);
  if (bald) b.root.traverse(o => { if (o.material && lib().hairMats.includes(o.material)) o.visible = false; });
  scene.add(new THREE.HemisphereLight(0x8a93a0, 0x30271f, 0.9)); const key = new THREE.DirectionalLight(0xfff0dd, 2.6); scene.add(key, key.target);
  b.root.updateMatrixWorld(true); const c = new THREE.Box3().setFromObject(b.head).getCenter(new THREE.Vector3()); return { scene, c, key };
};
const rows = [mk(11, 'shambler', true), mk(4242, 'shambler', false)], cam = new THREE.PerspectiveCamera(22, 350 / 380, 0.05, 10);
rows.forEach((o, j) => [[0, 0.5], [0.75, 0.5], [1.5708, 0.5], [0.3, -0.25]].forEach(([a, la], i) => {
  cam.position.set(o.c.x + Math.sin(a) * 0.95, o.c.y + 0.02, o.c.z + Math.cos(a) * 0.95); cam.lookAt(o.c.x, o.c.y - 0.01, o.c.z);
  o.key.position.set(o.c.x + Math.sin(a + la) * 2, o.c.y + (i === 3 ? 0.1 : 1.4), o.c.z + Math.cos(a + la) * 2); o.key.target.position.copy(o.c); o.key.target.updateMatrixWorld();
  r.setViewport(i * 350, (1 - j) * 380, 350, 380); r.setScissor(i * 350, (1 - j) * 380, 350, 380); r.render(o.scene, cam);
}));
window.__done = true;
</script></body>`;
const server = http.createServer((req, res) => { const u = req.url.split('?')[0]; if (u === '/__head.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); return; } const p = path.join(root, u); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 760 } });
page.on('pageerror', e => console.log('[pageerror]', e.stack || e)); page.on('console', m => { if (m.type() === 'error') console.log('[err]', m.text()); });
await page.goto(`http://localhost:${server.address().port}/__head.html`);
await page.waitForFunction(() => window.__done, null, { timeout: 60000 }); await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/head.png` }); await browser.close(); server.close();
