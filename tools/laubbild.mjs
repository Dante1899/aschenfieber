// Laubbaum-Bilder für die Kulisse: nimmt die gescannten Bäume des Spiels (p_tree, p_treeb, p_treec) im laufenden Spiel von zwei Seiten auf
// und legt die Bilder mit Durchsicht samt Maßen ab. Daraus baut tools/baumbild.mjs die Dateien p_laub1 … p_laub3 (zwei gekreuzte Flächen je Baum).
// Aufruf: node tools/laubbild.mjs <Zielordner>   danach: node tools/baumbild.mjs <Zielordner>
import { createRequire } from 'module'; import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), { chromium } = require('playwright'), sharp = require('sharp');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web'), out = path.resolve(process.argv[2]); fs.mkdirSync(out, { recursive: true });
const server = http.createServer((req, res) => { const p = path.join(root, decodeURIComponent(req.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); }).listen(0);
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await br.newPage({ viewport: { width: 640, height: 360 } }); await page.addInitScript(() => { window.__fixedRes = true; window.__noRefl = true; });
await page.goto(`http://localhost:${server.address().port}/index.html`); await page.waitForFunction(() => window.__game && window.__game.G.renderer, null, { timeout: 180000 });
await page.evaluate(() => window.__game.loadProps());
const sizes = {};
for (const [name, src] of [['laub1', 'p_tree'], ['laub2', 'p_treeb'], ['laub3', 'p_treec']]) {
  const R = await page.evaluate(async (src) => { const THREE = await import('three'), g = window.__game, rd = g.G.renderer, o = g.prop(src); if (!o) return null;
    const sc = new THREE.Scene(); sc.add(o); o.updateMatrixWorld(true); o.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.material = m.material.clone(); m.material.envMap = null; m.material.envMapIntensity = 0; m.material.side = THREE.DoubleSide; } });
    // weiches Licht von oben: die Krone behält ihre Tiefe, ohne dass eine Sonnenrichtung eingebacken wird
    sc.add(new THREE.HemisphereLight(0xffffff, 0x7c846a, 3.3)); const d = new THREE.DirectionalLight(0xffffff, 0.9); d.position.set(0.3, 1, 0.4); sc.add(d);
    const box = new THREE.Box3().setFromObject(o), h = box.max.y, w = 2 * Math.max(Math.abs(box.min.x), box.max.x, Math.abs(box.min.z), box.max.z), PW = 512, PH = Math.round(512 * Math.min(2, h / w)) & ~1;
    const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h, 0, 0.1, 200), rt = new THREE.WebGLRenderTarget(PW, PH, { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace }), px = new Uint8Array(PW * PH * 4), views = [];
    const keep = [rd.getRenderTarget(), rd.getClearColor(new THREE.Color()), rd.getClearAlpha(), rd.toneMapping]; rd.toneMapping = THREE.NoToneMapping; rd.setClearColor(0x2c3a1c, 0);
    for (const [x, z] of [[0, 60], [60, 0]]) { cam.position.set(x, 0, z); cam.lookAt(0, 0, 0); cam.position.y = 0; cam.rotation.set(0, x ? Math.PI / 2 : 0, 0); cam.updateMatrixWorld(true); rd.setRenderTarget(rt); rd.clear(); rd.render(sc, cam); rd.readRenderTargetPixels(rt, 0, 0, PW, PH, px); views.push(Array.from(px)); }
    rd.setRenderTarget(keep[0]); rd.setClearColor(keep[1], keep[2]); rd.toneMapping = keep[3]; rt.dispose();
    return { w, h, PW, PH, views }; }, src);
  if (!R) { console.log(src, 'fehlt'); continue; }
  // zwei Ansichten nebeneinander; das Bild aus dem Grafikspeicher steht auf dem Kopf
  const { PW, PH } = R, img = Buffer.alloc(PW * 2 * PH * 4); let cover = 0;
  R.views.forEach((v, k) => { for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) { const s = ((PH - 1 - y) * PW + x) * 4, t = (y * PW * 2 + k * PW + x) * 4, a = v[s + 3]; if (a > 40) { img[t] = v[s]; img[t + 1] = v[s + 1]; img[t + 2] = v[s + 2]; img[t + 3] = 255; cover++; } else { img[t] = 44; img[t + 1] = 58; img[t + 2] = 28; img[t + 3] = 0; } } });
  await sharp(img, { raw: { width: PW * 2, height: PH, channels: 4 } }).png().toFile(path.join(out, name + '.png')); sizes[name] = { w: +R.w.toFixed(2), h: +R.h.toFixed(2) };
  console.log(name, src, `${PW * 2}x${PH}`, `Deckung ${(cover / (PW * PH * 2) * 100).toFixed(0)} %`, `${R.w.toFixed(1)} m breit, ${R.h.toFixed(1)} m hoch`);
}
fs.writeFileSync(path.join(out, 'masse.json'), JSON.stringify(sizes)); await br.close(); server.close();
