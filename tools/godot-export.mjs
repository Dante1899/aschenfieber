// Exportiert ein Kapitel des Originals (Geometrie, Materialien, Texturen) als GLB und die Spieldaten als JSON für die Godot-Fassung.
// Aufruf: node tools/godot-export.mjs <kapitel> <zielordner> [day|dusk|night]
import { createRequire } from 'module'; import { fileURLToPath } from 'url';
import http from 'http'; import fs from 'fs'; import path from 'path';
const here = path.dirname(fileURLToPath(import.meta.url)), base = fs.existsSync(path.join(here, '..', 'web')) ? path.join(here, '..') : '/home/user/aschenfieber';
const { chromium } = createRequire(path.join(base, 'tools', 'x.mjs'))('playwright');
const root = path.join(base, 'web'), nm = path.join(base, 'node_modules', 'three', 'examples', 'jsm');
const level = +(process.argv[2] || 0), out = path.resolve(process.argv[3] || 'godot/level'), tod = process.argv[4] || 'day'; fs.mkdirSync(out, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { const u = decodeURIComponent(req.url.split('?')[0]), p = u.startsWith('/nm/') ? path.join(nm, u.slice(4)) : path.join(root, u); fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); }).listen(0);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 640, height: 360 } }); await page.addInitScript(() => { window.__fixedRes = true; window.__noRefl = true; });
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
await page.goto(`http://localhost:${server.address().port}/index.html`); await page.waitForFunction(() => window.__game && window.__game.G.level, null, { timeout: 180000 });
await page.evaluate((t) => { const e = document.getElementById('set-q'); e.value = 'high'; e.dispatchEvent(new Event('change', { bubbles: true })); window.__game.G.settings.tod = t; }, tod);
await page.evaluate((i) => window.__game.startGame(i, true), level); await page.waitForFunction(() => window.__game.G.mode === 'brief', null, { timeout: 240000 });
const name = `kapitel${level}`, file = path.join(out, name + '.glb'), fd = fs.openSync(file, 'w');
await page.exposeFunction('__chunk', (b64) => { fs.writeSync(fd, Buffer.from(b64, 'base64')); });
const meta = await page.evaluate(async () => {
  const THREE = await import('three'), { GLTFExporter } = await import('/nm/exporters/GLTFExporter.js');
  const g = window.__game, G = g.G, L = G.level; g.En.clear();
  const stat = { meshes: 0, hidden: 0, inst: 0, tris: 0 }, mats = new Set();
  L.group.updateMatrixWorld(true);
  L.group.traverse(o => {
    if (!o.visible) return; const m = o.material, one = m && !Array.isArray(m) ? m : null;
    const bad = o.isPoints || o.isSprite || o.isLine || o.isLight || o.isSkinnedMesh || (o.isMesh && (!one || !(one.isMeshStandardMaterial || one.isMeshBasicMaterial) || one.blending === THREE.AdditiveBlending || o.isReflector));
    if (bad) { o.visible = false; stat.hidden++; return; }
    if (o.isMesh) { stat.meshes++; if (o.isInstancedMesh) stat.inst++; const ix = o.geometry.index; stat.tris += (ix ? ix.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); mats.add(one);
      if (!o.name) o.name = (one.name || one.type) + '_' + stat.meshes; }
  });
  // Berechnete Texturen (Zahlenfelder) in Zeichenflächen umwandeln, damit der Exporter sie schreiben kann
  const toCanvas = (t) => { const im = t.image; if (!im || !im.data || im.__cv) return; const w = im.width, h = im.height, n = w * h, d = im.data, ch = Math.round(d.length / n), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const id = new ImageData(w, h), o = id.data, f = d instanceof Float32Array || d instanceof Uint16Array ? 0 : 1; for (let i = 0; i < n; i++) { const r = d[i * ch], g2 = ch > 1 ? d[i * ch + 1] : r, b2 = ch > 2 ? d[i * ch + 2] : r, a = ch > 3 ? d[i * ch + 3] : 255; o[i * 4] = f ? r : r * 255; o[i * 4 + 1] = f ? g2 : g2 * 255; o[i * 4 + 2] = f ? b2 : b2 * 255; o[i * 4 + 3] = f ? a : 255; }
    cv.getContext('2d').putImageData(id, 0, 0); t.image = cv; t.flipY = false; };
  for (const m of mats) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap']) if (m[k]) toCanvas(m[k]);
  // Deckende Texturen als JPEG, alles mit Durchsicht als PNG
  for (const m of mats) { const alpha = m.transparent || m.alphaTest > 0; for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) { const t = m[k]; if (t && !(alpha && k === 'map')) { t.userData = t.userData || {}; if (!t.userData.keepPng) t.userData.mimeType = 'image/jpeg'; } else if (t) { t.userData = t.userData || {}; t.userData.keepPng = true; delete t.userData.mimeType; } } }
  const buf = await new Promise((res, rej) => new GLTFExporter().parse(L.group, res, rej, { binary: true, onlyVisible: true, maxTextureSize: 2048 }));
  const u8 = new Uint8Array(buf), step = 3 * 1024 * 1024; for (let i = 0; i < u8.length; i += step) { let s = ''; const part = u8.subarray(i, i + step); for (let j = 0; j < part.length; j += 0x8000) s += String.fromCharCode.apply(null, part.subarray(j, j + 0x8000)); await window.__chunk(btoa(s)); }
  const T = L.theme, col = (c) => { const k = new THREE.Color(c); return [+k.r.toFixed(4), +k.g.toFixed(4), +k.b.toFixed(4)]; };
  return { stat, bytes: u8.length, cell: 3, H: L.H, rows: L.def.map, start: [G.player.pos.x, G.player.pos.z, G.player.yaw],
    theme: { fog: col(T.fog), fogD: T.fogD, sunDir: T.sunDir || null, sunCol: T.sunCol !== undefined ? col(T.sunCol) : null, sunI: T.sunI || 0, day: !!T.day, dusk: !!T.dusk, ceil: !!T.ceil, hemi: T.hemi ? [col(T.hemi[0]), col(T.hemi[1]), T.hemi[2]] : null },
    lamps: L.lamps.map(l => ({ p: [+l.x.toFixed(2), +l.y.toFixed(2), +l.z.toFixed(2)], c: col(l.color), i: l.base, flicker: !!l.flicker })),
    cars: (L.cars || []).map(c => ({ p: [+c.x.toFixed(2), +c.z.toFixed(2)], burn: !!c.burn })) };
});
fs.closeSync(fd); fs.writeFileSync(path.join(out, name + '.json'), JSON.stringify(meta));
console.log(JSON.stringify({ ...meta, rows: meta.rows.length, lamps: meta.lamps.length, cars: meta.cars.length }), 'Fehler:', JSON.stringify(errs.slice(0, 4))); await b.close(); server.close();
