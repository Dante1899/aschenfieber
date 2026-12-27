// Hilfsskript: Maße der Figur im unverformten Zustand (Ausdehnung der Eckpunkte je Achse).   node tools/assets/axis.mjs <datei.glb>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f);
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const a = p.getAttribute('POSITION'); console.log(f.split('/').pop(), m.getName(), p.getMaterial().getName(), 'min', a.getMin([]).map(v => +v.toFixed(2)), 'max', a.getMax([]).map(v => +v.toFixed(2))); }
}
