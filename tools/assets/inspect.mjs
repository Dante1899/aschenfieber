// Hilfsskript: Aufbau einer GLB-Datei ausgeben (Teile, Maße, Dreiecke, Texturen).   node tools/assets/inspect.mjs <datei.glb> ...
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/core';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f), root = doc.getRoot(); let tris = 0;
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3;
  const sc = root.listScenes()[0], b = getBounds(sc);
  console.log(f.split('/').pop(), 'tris', tris, 'bbox', b.min.map(v => +v.toFixed(3)), b.max.map(v => +v.toFixed(3)), 'ext', root.listExtensionsUsed().map(e => e.extensionName).join(','));
  const walk = (n, d) => { const nb = getBounds(n); console.log('  '.repeat(d + 1) + n.getName(), n.getMesh() ? 'M' : '', nb.min.map(v => +v.toFixed(3)).join(','), '|', nb.max.map(v => +v.toFixed(3)).join(',')); if (d < 2) for (const c of n.listChildren()) walk(c, d + 1); };
  for (const n of sc.listChildren()) walk(n, 0);
  console.log('  mats', root.listMaterials().map(m => m.getName() + (m.getAlphaMode() !== 'OPAQUE' ? ':' + m.getAlphaMode() : '')).join(', '), '| tex', root.listTextures().map(t => t.getName() + ' ' + t.getMimeType().split('/')[1] + ' ' + (t.getSize() || []).join('x') + ' ' + Math.round(t.getImage().byteLength / 1024) + 'k').join(', '));
}
