// Hilfsskript: ein aufbereitetes Modell (web/assets/<name>.glb) im Studiolicht ansehen.
//   node tools/model.mjs <name> [zoom]      Ganzkörper von vorn, halb seitlich und von hinten, dazu das Gesicht
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve('web'), out = process.env.SHOTS || '/tmp/shots', name = process.argv[2] || 'scrubs'; fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary' };
const html = `<!doctype html><body style="margin:0;background:#111"><script type="importmap">{ "imports": { "three": "./vendor/three.module.min.js", "three/addons/": "./vendor/addons/" } }</script><canvas id="c" width="1400" height="700"></canvas>
<script type="module">
import * as THREE from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true }); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1; r.setScissorTest(true);
const gltf = await new GLTFLoader().loadAsync('./assets/${name}.glb'), scene = new THREE.Scene(); scene.background = new THREE.Color(0x1b1d20); scene.add(gltf.scene);
scene.add(new THREE.HemisphereLight(0x8a93a0, 0x30271f, 0.9)); const key = new THREE.DirectionalLight(0xfff0dd, 2.6); scene.add(key, key.target);
gltf.scene.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(gltf.scene), c = box.getCenter(new THREE.Vector3()), V = new THREE.Vector3();
let tris = 0; const info = { bones: {}, mats: [] }; gltf.scene.traverse(o => { if (o.isMesh) { tris += o.geometry.index.count / 3; info.mats.push(o.material.name); o.frustumCulled = false; } if (o.isBone && /^Bip01(_Pelvis|_Spine2?|_Neck|_Head|_MJaw|_[LR]_(Clavicle|UpperArm|Forearm|Hand|Thigh|Calf|Foot|Toe0))?$/.test(o.name)) info.bones[o.name.replace(/^Bip01_?/, '') || 'Bip01'] = o.getWorldPosition(V).toArray().map(v => +v.toFixed(3)); });
info.tris = tris; info.box = [box.min.toArray().map(v => +v.toFixed(2)), box.max.toArray().map(v => +v.toFixed(2))]; window.__info = info;
const head = info.bones.Head, cam = new THREE.PerspectiveCamera(22, 350 / 700, 0.05, 20);
[[0, 0], [0.8, 0], [3.14, 0], [0.25, 1]].forEach(([a, face], i) => {
  const t = face ? new THREE.Vector3(head[0], head[1] + 0.08, head[2]) : c, d = face ? 1.1 : 5.2;
  cam.position.set(t.x + Math.sin(a) * d, t.y + 0.02, t.z + Math.cos(a) * d); cam.lookAt(t);
  key.position.set(t.x + Math.sin(a + 0.5) * 2, t.y + 1.4, t.z + Math.cos(a + 0.5) * 2); key.target.position.copy(t); key.target.updateMatrixWorld();
  r.setViewport(i * 350, 0, 350, 700); r.setScissor(i * 350, 0, 350, 700); r.render(scene, cam);
});
window.__done = true;
</script></body>`;
const server = http.createServer((req, res) => { const u = req.url.split('?')[0]; if (u === '/__model.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); return; } const p = path.join(root, u); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 700 } });
page.on('pageerror', e => console.log('[pageerror]', e.stack || e)); page.on('console', m => { if (m.type() === 'error') console.log('[err]', m.text()); });
await page.goto(`http://localhost:${server.address().port}/__model.html`);
await page.waitForFunction(() => window.__done, null, { timeout: 60000 }); await page.waitForTimeout(300);
console.log(JSON.stringify(await page.evaluate(() => window.__info)));
await page.screenshot({ path: `${out}/model-${name}.png` }); await browser.close(); server.close();
