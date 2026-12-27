// Baut aus den Baumbildern (tools/baumbild.py) kleine GLB-Dateien: zwei gekreuzte Flächen je Baum, das Bild mit Durchsicht als WebP.
// Aufruf: node tools/baumbild.mjs <Ordner mit fir1.png … und masse.json>
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
import { Document, NodeIO } from '@gltf-transform/core'; import { EXTTextureWebP } from '@gltf-transform/extensions'; import sharp from 'sharp';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), src = path.resolve(process.argv[2]), sizes = JSON.parse(fs.readFileSync(path.join(src, 'masse.json'), 'utf8'));
for (const [name, S] of Object.entries(sizes)) {
  const doc = new Document(), buf = doc.createBuffer(); doc.createExtension(EXTTextureWebP).setRequired(true);
  const img = await sharp(path.join(src, name + '.png')).webp({ quality: 86, alphaQuality: 90 }).toBuffer();
  const tex = doc.createTexture(name).setImage(new Uint8Array(img)).setMimeType('image/webp');
  const mat = doc.createMaterial('baumbild').setBaseColorTexture(tex).setAlphaMode('MASK').setAlphaCutoff(0.3).setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(false);
  const w = S.w / 2, h = S.h, pos = [], uv = [], nor = [], idx = [];
  // Ansicht 0 steht in der X-Y-Ebene (gesehen von +Z), Ansicht 1 in der Y-Z-Ebene (gesehen von +X); jede Fläche gibt es mit Vorder- und Rückseite, beide mit Blick nach oben beleuchtet
  const quad = (ax, az, u0, u1, flip) => { const b = pos.length / 3; pos.push(-w * ax, 0, -w * az, w * ax, 0, w * az, w * ax, h, w * az, -w * ax, h, -w * az); uv.push(u0, 1, u1, 1, u1, 0, u0, 0); for (let i = 0; i < 4; i++) nor.push(0, 1, 0); idx.push(...(flip ? [b, b + 2, b + 1, b, b + 3, b + 2] : [b, b + 1, b + 2, b, b + 2, b + 3])); };
  quad(1, 0, 0, 0.5, false); quad(1, 0, 0, 0.5, true); quad(0, -1, 0.5, 1, false); quad(0, -1, 0.5, 1, true);
  const prim = doc.createPrimitive().setMaterial(mat).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(idx)).setBuffer(buf))
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buf)).setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(nor)).setBuffer(buf)).setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(uv)).setBuffer(buf));
  doc.createScene().addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  const out = path.join(root, 'web', 'assets', 'p_' + name + '.glb'); await new NodeIO().registerExtensions([EXTTextureWebP]).write(out, doc);
  console.log(name, (fs.statSync(out).size / 1024).toFixed(0) + ' KB', `${S.h.toFixed(1)} m hoch`);
}
