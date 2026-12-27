// Gescannte Modelle von Poly Haven (CC0) laden, vereinfachen und als kleine GLB-Dateien nach web/assets legen.
// Aufruf: node tools/polyhaven.mjs <Arbeitsordner> [Name …]   – ohne Namen werden alle Modelle der Liste gebaut.
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; import { execFileSync } from 'child_process';
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, dedup, prune, textureCompress, flatten, join } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer'; import sharp from 'sharp';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), work = path.resolve(process.argv[2] || 'polyhaven'), UA = 'asset-research-script/1.0';
//  Zielname      Poly-Haven-Name             Dreiecke  Texturgröße
const LIST = {
  p_crate1:   ['wooden_crate_01',          1800, 512], p_crate2:  ['wooden_crate_02',          1600, 512], p_barrel:  ['barrel_03',       1473, 512],
  p_bin:      ['metal_trash_can',          3500, 512], p_barrier: ['concrete_road_barrier_02', 2200, 512], p_bag:     ['trashbag',        1800, 512],
  p_box:      ['cardboard_box_01',         1600, 512], p_stump:   ['tree_stump_01',            2600, 512], p_rock:    ['rock_07',         1800, 512],
  p_fern:     ['fern_02',                  3200, 512], p_shrub:   ['shrub_03',                 5000, 512], p_log: ['dead_tree_trunk', 4500, 512],
  // die Tannen entstehen aus dem dichten Scan fir_tree_01 als Baumbilder: tools/baumbild.py und tools/baumbild.mjs
};
const get = (url, file) => { if (!fs.existsSync(file)) execFileSync('curl', ['-s', '-L', '--fail', '--max-time', '600', '-A', UA, '-o', file, url]); };
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS); await MeshoptSimplifier.ready;
for (const [name, [asset, tris, tex]] of Object.entries(LIST)) {
  if (process.argv.length > 3 && !process.argv.slice(3).includes(name)) continue;
  const dir = path.join(work, asset); fs.mkdirSync(path.join(dir, 'textures'), { recursive: true });
  get('https://api.polyhaven.com/files/' + asset, path.join(dir, 'files.json'));
  const g = JSON.parse(fs.readFileSync(path.join(dir, 'files.json'), 'utf8')).gltf['1k'].gltf, main = path.join(dir, asset + '.gltf');
  get(g.url, main); for (const [rel, f] of Object.entries(g.include || {})) { if (rel.includes('..') || path.isAbsolute(rel)) throw new Error('unerwarteter Pfad ' + rel); get(f.url, path.join(dir, rel)); }
  const doc = await io.read(main), r0 = doc.getRoot();
  const count = () => r0.listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((k, p) => k + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0), 0), before = count();
  await doc.transform(dedup(), flatten(), join(), weld());
  let ratio = Math.min(1, tris / before); if (ratio < 0.98) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.02, lockBorder: false }));
  if (count() > tris * 1.3) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: tris / count(), error: 0.08 })); // zweiter, gröberer Durchgang für sehr dichte Scans
  await doc.transform(prune(), textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [tex, tex], quality: 82, slots: /^(baseColor|normal|metallicRoughness|occlusion)/ }));
  for (const t of r0.listTextures()) if (t.getMimeType() === 'image/png') { const img = sharp(Buffer.from(t.getImage())), meta = await img.metadata(); t.setImage(new Uint8Array(await img.resize(Math.min(tex, meta.width), Math.min(tex, meta.height)).webp({ quality: 84 }).toBuffer())).setMimeType('image/webp'); }
  if (r0.listTextures().some(t => t.getMimeType() === 'image/webp')) { const { EXTTextureWebP } = await import('@gltf-transform/extensions'); doc.createExtension(EXTTextureWebP).setRequired(true); }
  const out = path.join(root, 'web', 'assets', name + '.glb'); await io.write(out, doc);
  console.log(`${name.padEnd(11)} ${asset.padEnd(26)} ${Math.round(before)} → ${Math.round(count())} Dreiecke, ${(fs.statSync(out).size / 1024).toFixed(0)} KB, Materialien: ${r0.listMaterials().map(m => m.getName() + ':' + m.getAlphaMode()).join(', ')}`);
}
