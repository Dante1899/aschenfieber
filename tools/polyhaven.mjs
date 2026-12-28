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
  // Einrichtung für Sanatorium, Labor und Kanal
  p_wheel:    ['wheelchair_01',            7000, 512], p_bed:     ['old_bed_frame',            4500, 512], p_crutch:  ['vintage_crutches_01', 1500, 256],
  p_medbox:   ['medical_box',              1200, 256], p_shelf:   ['steel_frame_shelves_03',   3500, 512], p_desk:    ['metal_office_desk',   2500, 512],
  p_drawer:   ['drawer_cabinet',           3000, 512], p_micro:   ['industrial_microscope',    2500, 256], p_chem:    ['chemistry_set',       6000, 512],
  p_ext:      ['korean_fire_extinguisher_01', 2000, 256], p_cart: ['industrial_storage_cart',  4000, 512], p_truck:   ['hand_truck',          2500, 256],
  p_stool:    ['metal_stool_01',           1800, 256], p_gen:     ['portable_generator',       5000, 512], p_propane: ['propane_tank',        1500, 256],
  p_sign:     ['WetFloorSign_01',           228, 256],
  // Unkraut und Gebüsch für Wald und Stadt
  p_nettle:   ['nettle_plant',             6000, 512], p_weed:    ['weed_plant_02',            4000, 512], p_shrub2:  ['shrub_02',            7000, 512],
  // Laubbaum für den Schlossplatz. Das Laub des Scans besteht aus einzeln modellierten Blättern (Millionen Dreiecke); Vereinfachen zerreißt sie.
  // Stattdessen bleibt nur ein Teil der Blätter stehen, jedes unversehrt und dafür größer: [Anteil, Vergrößerung]
  p_tree:     ['tree_small_02',            9000, 1024, [0.06, 3.2]],   // dichte Krone: aus der Nähe bei hoher Bildqualität
  p_tree2:    ['tree_small_02',            4000, 512,  [0.02, 5.0]],   // leichte Krone: mittlere Entfernung, bei mittlerer Bildqualität auch aus der Nähe
  p_tree3:    ['tree_small_02',            1800, 256,  [0.006, 8.5]],  // sehr leichte Krone für die Ferne
  // zwei weitere Arten für den Platz, je nah und fern; junge Tanne für den Wald
  p_treeb:    ['jacaranda_tree',           7000, 512,  [+(process.env.KB || 0.05), +(process.env.SB || 3.2)]], p_treeb2: ['jacaranda_tree', 2500, 256, [0.012, 6.5]],
  p_treec:    ['island_tree_02',           7000, 512,  [+(process.env.KC || 0.05), +(process.env.SC || 3.2)]], p_treec2: ['island_tree_02', 2500, 256, [0.012, 6.5]],
  p_firs:     ['fir_sapling',              2500, 512,  [+(process.env.KF || 0.035), +(process.env.SF || 3.6)]],
  // Tiere: Wanderratte (Scan) und eine Katzenfigur
  p_rat:      ['street_rat',               3000, 512], p_catst:   ['concrete_cat_statue',      3000, 512],
  // die Tannen entstehen aus dem dichten Scan fir_tree_01 als Baumbilder: tools/baumbild.py und tools/baumbild.mjs
};
const get = (url, file) => { if (!fs.existsSync(file)) execFileSync('curl', ['-s', '-L', '--fail', '--max-time', '600', '-A', UA, '-o', file, url]); };
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS); await MeshoptSimplifier.ready;
// Laub ausdünnen: zusammenhängende Stücke (einzelne Blätter oder Blattbüschel) finden, einen Anteil behalten und um ihren Schwerpunkt vergrößern
function thin(doc, keep, scale) {
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
    if (!/lea[fv]|needle|foliage|twig/i.test(prim.getMaterial().getName())) continue;
    const idx = prim.getIndices().getArray(), pos = prim.getAttribute('POSITION').getArray(), nv = pos.length / 3, par = new Uint32Array(nv); for (let i = 0; i < nv; i++) par[i] = i;
    const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (let i = 0; i < idx.length; i += 3) { const a = find(idx[i]), b = find(idx[i + 1]), c = find(idx[i + 2]); if (b !== a) par[b] = a; if (c !== a) par[find(c)] = a; }
    const cx = new Float64Array(nv), cy = new Float64Array(nv), cz = new Float64Array(nv), cn = new Uint32Array(nv); let comps = 0;
    for (let v = 0; v < nv; v++) { const r = find(v); if (!cn[r]) comps++; cx[r] += pos[v * 3]; cy[r] += pos[v * 3 + 1]; cz[r] += pos[v * 3 + 2]; cn[r]++; }
    const hash = (r) => { let h = Math.imul(r ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const map = new Int32Array(nv).fill(-1); let n2 = 0; for (let v = 0; v < nv; v++) if (hash(find(v)) < keep) map[v] = n2++;
    const outIdx = []; for (let i = 0; i < idx.length; i += 3) if (map[idx[i]] >= 0) outIdx.push(map[idx[i]], map[idx[i + 1]], map[idx[i + 2]]);
    for (const sem of prim.listSemantics()) { const acc = prim.getAttribute(sem), a = acc.getArray(), es = acc.getElementSize(), o = new a.constructor(n2 * es);
      for (let v = 0; v < nv; v++) { const m = map[v]; if (m < 0) continue; for (let k = 0; k < es; k++) o[m * es + k] = a[v * es + k];
        if (sem === 'POSITION') { const r = find(v), c = [cx[r] / cn[r], cy[r] / cn[r], cz[r] / cn[r]]; for (let k = 0; k < 3; k++) o[m * 3 + k] = c[k] + (a[v * 3 + k] - c[k]) * scale; } }
      prim.setAttribute(sem, doc.createAccessor().setType(acc.getType()).setArray(o).setNormalized(acc.getNormalized()).setBuffer(acc.getBuffer())); }
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(outIdx)).setBuffer(prim.getIndices().getBuffer()));
    console.log(`Laub: ${comps} Stücke, behalten ${(keep * 100).toFixed(1)} %, ${idx.length / 3} → ${outIdx.length / 3} Dreiecke`);
  }
}
for (const [name, [asset, tris, tex, leaf]] of Object.entries(LIST)) {
  if (process.argv.length > 3 && !process.argv.slice(3).includes(name)) continue;
  const dir = path.join(work, asset); fs.mkdirSync(path.join(dir, 'textures'), { recursive: true });
  get('https://api.polyhaven.com/files/' + asset, path.join(dir, 'files.json'));
  const g = JSON.parse(fs.readFileSync(path.join(dir, 'files.json'), 'utf8')).gltf['1k'].gltf, main = path.join(dir, asset + '.gltf');
  get(g.url, main); for (const [rel, f] of Object.entries(g.include || {})) { if (rel.includes('..') || path.isAbsolute(rel)) throw new Error('unerwarteter Pfad ' + rel); get(f.url, path.join(dir, rel)); }
  const doc = await io.read(main), r0 = doc.getRoot();
  const count = () => r0.listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((k, p) => k + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0), 0), before = count();
  await doc.transform(dedup(), flatten(), join(), weld());
  if (leaf) thin(doc, leaf[0], leaf[1]);
  if (leaf) { // nur Stamm und Äste vereinfachen; das ausgedünnte Laub bleibt, wie es ist
    const leaves = r0.listMeshes().flatMap(m => m.listPrimitives().map(p => [m, p])).filter(([, p]) => /lea[fv]|needle|foliage|twig/i.test(p.getMaterial().getName())); for (const [m, p] of leaves) m.removePrimitive(p);
    const wood = count(); if (wood > tris) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: tris / wood, error: 0.03, lockBorder: false })); if (count() > tris * 1.3) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: tris / count(), error: 0.1 }));
    for (const [m, p] of leaves) m.addPrimitive(p);
  } else {
  let ratio = Math.min(1, tris / before); if (ratio < 0.98) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.02, lockBorder: false }));
  if (count() > tris * 1.3) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: tris / count(), error: 0.08 }));
  } // zweiter, gröberer Durchgang für sehr dichte Scans
  await doc.transform(prune(), textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [tex, tex], quality: 82, slots: /^(baseColor|normal|metallicRoughness|occlusion)/ }));
  for (const t of r0.listTextures()) if (t.getMimeType() === 'image/png') { const img = sharp(Buffer.from(t.getImage())), meta = await img.metadata(); t.setImage(new Uint8Array(await img.resize(Math.min(tex, meta.width), Math.min(tex, meta.height)).webp({ quality: 84 }).toBuffer())).setMimeType('image/webp'); }
  if (r0.listTextures().some(t => t.getMimeType() === 'image/webp')) { const { EXTTextureWebP } = await import('@gltf-transform/extensions'); doc.createExtension(EXTTextureWebP).setRequired(true); }
  const out = path.join(root, 'web', 'assets', name + '.glb'); await io.write(out, doc);
  console.log(`${name.padEnd(11)} ${asset.padEnd(26)} ${Math.round(before)} → ${Math.round(count())} Dreiecke, ${(fs.statSync(out).size / 1024).toFixed(0)} KB, Materialien: ${r0.listMaterials().map(m => m.getName() + ':' + m.getAlphaMode()).join(', ')}`);
}
