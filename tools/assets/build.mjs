// Bereitet die frei lizenzierten Modelle für das Spiel auf: lädt die Originale, wandelt sie nach GLB,
// verkleinert und bearbeitet die Texturen und legt das Ergebnis unter web/assets/ ab.
//   node tools/assets/build.mjs [name ...]      ohne Namen: alle
// Die Originale landen in einem Zwischenspeicher (ASSET_CACHE, Vorgabe .asset-cache) und gehören nicht ins Projekt.
// Quellen und Lizenzen: siehe web/assets/LIZENZEN.md
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
import { NodeIO } from '@gltf-transform/core'; import { EXTTextureWebP, ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { prune, dedup, weld } from '@gltf-transform/functions';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), cache = path.resolve(process.env.ASSET_CACHE || path.join(root, '.asset-cache')), out = path.join(root, 'web/assets');
const require = createRequire(import.meta.url), FBX = path.join(path.dirname(require.resolve('fbx2gltf/package.json')), 'bin/Linux/FBX2glTF');
const RB = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Avatars/';
// Figuren: Ordner bei Rocketbox, Kennung der Texturen, weggelassene Teile, Größe von Körper- und Kopftextur, Optionen für die Bearbeitung
export const AVATARS = {
  scrubs: { dir: 'Professions/Medical_Male_04', id: 'm162', drop: ['protection'], seed: 11 },
  doctor: { dir: 'Professions/Medical_Male_01', seed: 23 },
  nurse: { dir: 'Professions/Medical_Female_01', seed: 37, body: ['cr=0.6', 'cg=0.76', 'cb=0.82', 'dirt=1.4'] },
  patient: { dir: 'Adults/Male_Adult_16', seed: 41 },
  runner: { dir: 'Professions/Sports_Male_01', seed: 53, body: ['blood=0.7'] },
  spitter: { dir: 'Professions/Medical_Male_03', seed: 67, head: ['tr=0.72', 'tg=0.9', 'tb=0.6'], body: ['tr=0.72', 'tg=0.9', 'tb=0.6', 'sr=0.32', 'sg=0.42', 'sb=0.05', 'dirt=1.2'] },
  hero: { dir: 'Professions/Military_Male_01', seed: 5, clean: true, color: { body: 'color_acu', equipment: 'color_acu', helmet: 'color_acu' } }, // die Spielfigur der Schulteransicht: unversehrt, Texturen nur verkleinert
  brute: { dir: 'Professions/Wood_Male_01', seed: 79, head: ['ballX=0.182', 'ballY=0.712', 'mouthY=0.425'], body: ['blood=1.3'] },
};
const get = (url, file) => { if (fs.existsSync(file) && fs.statSync(file).size > 0) return; fs.mkdirSync(path.dirname(file), { recursive: true }); execFileSync('curl', ['-sS', '--fail', '-m', '300', '--retry', '3', '-o', file, url], { stdio: 'inherit' }); };
const py = (...a) => execFileSync('python3', ['-I', path.join(root, 'tools/assets/zombify.py'), ...a.map(String)], { stdio: 'inherit' });

async function avatar(name, A) {
  const base = path.basename(A.dir), dir = path.join(cache, 'rocketbox', base), fbx = path.join(dir, base + '.fbx'), raw = path.join(dir, base + '-raw.glb'), tmp = path.join(dir, 'tex'); fs.mkdirSync(tmp, { recursive: true });
  get(RB + A.dir + '/Export/' + base + '.fbx', fbx);
  if (!fs.existsSync(raw)) execFileSync(FBX, ['--binary', '--input', fbx, '--output', raw.replace(/\.glb$/, '')], { stdio: 'ignore' });
  const io = new NodeIO().registerExtensions([EXTTextureWebP]), doc = await io.read(raw); doc.createExtension(EXTTextureWebP).setRequired(true);
  for (const t of doc.getRoot().listTextures()) t.dispose();
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
    const mat = prim.getMaterial(), mn = mat.getName(), id = mn.slice(0, mn.indexOf('_')), kind = mn.slice(mn.indexOf('_') + 1);
    if ((A.drop || []).includes(kind)) { mesh.removePrimitive(prim); continue; }
    prim.setAttribute('COLOR_0', null);
    const tex = (suffix, mode, size, opts = []) => {
      const src = path.join(dir, `${id}_${kind}_${suffix}.tga`), dst = path.join(tmp, `${name}_${kind}_${suffix}.webp`);
      get(`${RB}${A.dir}/Textures/${id}_${kind}_${suffix}.tga`, src); py(mode, src, dst, size, A.seed + kind.length, ...opts);
      return doc.createTexture(`${name}_${kind}_${suffix}`).setImage(fs.readFileSync(dst)).setMimeType('image/webp');
    };
    const mode = A.clean && kind !== 'opacity' ? 'plain' : kind === 'head' ? 'head' : kind === 'body' ? 'body' : 'opacity', size = kind === 'body' ? 1024 : kind === 'head' ? 1024 : 512;
    mat.setBaseColorTexture(tex((A.color && A.color[kind]) || 'color', mode, size, A.clean ? [] : A[kind] || [])).setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(kind === 'head' ? 0.62 : 0.8).setEmissiveFactor([0, 0, 0]);
    if (kind === 'opacity') mat.setAlphaMode('MASK').setAlphaCutoff(0.45).setDoubleSided(true).setNormalTexture(null);
    else mat.setNormalTexture(tex('normal', 'normal', kind === 'body' ? 1024 : 512)).setAlphaMode('OPAQUE');
    mat.setName(kind);
  }
  await doc.transform(prune(), dedup());
  const file = path.join(out, name + '.glb'); await io.write(file, doc);
  console.log('OK ', name, (fs.statSync(file).size / 1024).toFixed(0) + ' kB', doc.getRoot().listMaterials().map(m => m.getName()).join(','));
}
// Waffen aus der Sammlung fc-weapons (Code MIT; Modelle CC0 oder CC BY 4.0, siehe web/assets/LIZENZEN.md).
// Lauf zeigt nach -Z, Ursprung am Griff, bewegliche Teile sind eigene Knoten, sight_rear/sight_front markieren die Visierlinie.
const FC = 'https://raw.githubusercontent.com/zees-games/fc-weapons/main/addons/fc_weapons/assets/models/';
export const GUNS = { pistol: 'pistol_ph', shotgun: 'pump_shotgun', smg: 'smg', rifle: 'carbine', magnum: 'revolver', knife: 'combat_knife' };
async function gun(id, file) {
  const dir = path.join(cache, 'fc-weapons'), src = path.join(dir, file + '.glb'), tmp = path.join(dir, 'tex'); fs.mkdirSync(tmp, { recursive: true }); get(FC + file + '.glb', src);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(src); doc.createExtension(EXTTextureWebP).setRequired(true);
  for (const m of doc.getRoot().listMaterials()) { m.setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]); m.setOcclusionTexture(null); }
  let i = 0;
  for (const t of doc.getRoot().listTextures()) {
    const normal = t.listParents().some(p => p.propertyType === 'Material' && p.getNormalTexture() === t), ext = t.getMimeType().split('/')[1], a = path.join(tmp, `${id}_${i}.${ext}`), b = path.join(tmp, `${id}_${i++}.webp`);
    fs.writeFileSync(a, t.getImage()); py(normal ? 'normal' : 'plain', a, b, 1024, 0); t.setImage(fs.readFileSync(b)).setMimeType('image/webp');
  }
  await doc.transform(prune(), weld(), dedup());
  const dst = path.join(out, 'w_' + id + '.glb'); await io.write(dst, doc);
  console.log('OK ', 'w_' + id, (fs.statSync(dst).size / 1024).toFixed(0) + ' kB');
}
fs.mkdirSync(out, { recursive: true });
const want = process.argv.slice(2);
for (const [id, file] of Object.entries(GUNS)) if (!want.length || want.includes('w_' + id) || want.includes('guns')) await gun(id, file);
for (const [name, A] of Object.entries(AVATARS)) if (!want.length || want.includes(name) || want.includes('figures')) await avatar(name, A);
