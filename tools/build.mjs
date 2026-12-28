// Baut das Spiel zu einer einzigen, offline lauffähigen HTML-Datei für die iOS-/macOS-App:
// alle Module (samt Three.js) werden gebündelt und eingebettet, Netz-Schriften und Import-Map entfernt.
// Die Modelle aus web/assets (Figuren, Waffen) kommen als Game/assets.js daneben, weil eine lokale Seite keine Dateien nachladen darf.
//   node tools/build.mjs            → apple/Aschenfieber/Game/index.html, assets.js, assets2.js, LIZENZEN.md
import { build } from 'esbuild';
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), web = path.join(root, 'web'), out = path.join(root, 'apple/Aschenfieber/Game');
const res = await build({
  entryPoints: [path.join(web, 'js/main.js')], bundle: true, format: 'iife', minify: true, write: false, target: ['safari16'], legalComments: 'none',
  define: { 'import.meta.url': '""' },
  alias: { three: path.join(web, 'vendor/three.module.min.js'), 'three/addons': path.join(web, 'vendor/addons') },
});
const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
let html = fs.readFileSync(path.join(web, 'index.html'), 'utf8');
const strip = (re, what) => { if (!re.test(html)) throw new Error('Nicht gefunden: ' + what); html = html.replace(re, ''); };
strip(/<link rel="preconnect"[^>]*>\n?/, 'preconnect'); strip(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>\n?/, 'Schriften'); strip(/<script type="importmap">[\s\S]*?<\/script>\n?/, 'Import-Map');
const tag = '<script type="module" src="./js/main.js"></script>'; if (!html.includes(tag)) throw new Error('Nicht gefunden: Startskript');
const assets = path.join(web, 'assets'), glb = fs.existsSync(assets) ? fs.readdirSync(assets).filter(f => f.endsWith('.glb')).sort() : [];
const texDir = path.join(assets, 'tex'), tex = fs.existsSync(texDir) ? fs.readdirSync(texDir).filter(f => f.endsWith('.jpg')).sort() : []; // Fotomaterialien
html = html.replace(tag, () => (glb.length ? '<script src="./assets.js"></script>\n<script src="./assets2.js"></script>\n' : '') + '<script>' + js + '</script>');
fs.mkdirSync(out, { recursive: true });
if (glb.length) {
  // Zwei Dateien, damit keine über 100 MB wächst (Grenze bei GitHub): assets2.js trägt die gescannten Gegenstände und Bäume (p_*.glb)
  const p2 = glb.filter(f => f.startsWith('p_')), data2 = 'Object.assign(window.__ASSETS,{' + p2.map(f => JSON.stringify(f.replace(/\.glb$/, '')) + ':"' + fs.readFileSync(path.join(assets, f)).toString('base64') + '"').join(',') + '});\n';
  const data = 'window.__ASSETS={' + glb.filter(f => !f.startsWith('p_')).map(f => JSON.stringify(f.replace(/\.glb$/, '')) + ':"' + fs.readFileSync(path.join(assets, f)).toString('base64') + '"').concat(tex.map(f => JSON.stringify('tex/' + f.replace(/\.jpg$/, '')) + ':"' + fs.readFileSync(path.join(texDir, f)).toString('base64') + '"')).concat(fs.existsSync(path.join(assets, 'mus')) ? fs.readdirSync(path.join(assets, 'mus')).filter(f => f.endsWith('.mp3')).sort().map(f => JSON.stringify('mus/' + f.replace(/\.mp3$/, '')) + ':"' + fs.readFileSync(path.join(assets, 'mus', f)).toString('base64') + '"') : []).concat(fs.existsSync(path.join(assets, 'snd.pack')) ? ['"snd.pack":"' + fs.readFileSync(path.join(assets, 'snd.pack')).toString('base64') + '"'] : []).join(',') + '};\n'; // Tonaufnahmen als ein Paket
  fs.writeFileSync(path.join(out, 'assets.js'), data); fs.writeFileSync(path.join(out, 'assets2.js'), data2); fs.copyFileSync(path.join(assets, 'LIZENZEN.md'), path.join(out, 'LIZENZEN.md'));
  console.log(`OK  ${path.relative(root, path.join(out, 'assets.js'))}  ${(data.length / 1048576).toFixed(1)} MB, assets2.js  ${(data2.length / 1048576).toFixed(1)} MB  (${glb.length} Modelle, ${tex.length} Fotomaterial-Dateien)`);
  for (const d of [data, data2]) if (d.length > 95 * 1048576) throw new Error('Eine Asset-Datei ist größer als 95 MB – GitHub nimmt höchstens 100 MB an.');
} else { for (const f of ['assets.js', 'assets2.js', 'LIZENZEN.md']) fs.rmSync(path.join(out, f), { force: true }); console.log('Hinweis: keine Modelle in web/assets – das Spiel nutzt die berechneten Figuren und Waffen.'); } fs.writeFileSync(path.join(out, 'index.html'), html);
console.log(`OK  ${path.relative(root, path.join(out, 'index.html'))}  ${(html.length / 1024).toFixed(0)} kB`);
