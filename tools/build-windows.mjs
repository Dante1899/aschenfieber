// Baut die Windows-Fassung: packt das fertige Spiel (apple/Aschenfieber/Game) mit der Electron-Hülle aus windows/app
// zu einem Programmordner mit Aschenfieber.exe und legt ihn als ZIP ab. Läuft auf macOS, Linux und Windows.
//   node tools/build.mjs            zuerst: baut das Spiel selbst
//   node tools/build-windows.mjs    → dist/Aschenfieber-win32-x64/  und  dist/Aschenfieber-Windows-x64.zip
//   node tools/build-windows.mjs linux   baut dieselbe Hülle für Linux (zum Testen)
import { packager } from '@electron/packager';
import { execFileSync } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path'; import { fileURLToPath } from 'url';
const ELECTRON = '45.8.2'; // feste Version: jeder Bau ergibt dieselbe Laufzeit
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), game = path.join(root, 'apple/Aschenfieber/Game'), shell = path.join(root, 'windows/app');
const platform = process.argv[2] === 'linux' ? 'linux' : 'win32', out = process.env.OUT || path.join(root, 'dist');
if (!fs.existsSync(path.join(game, 'index.html'))) { console.error('Game/index.html fehlt – bitte zuerst  node tools/build.mjs  ausführen.'); process.exit(1); }
const pkg = JSON.parse(fs.readFileSync(path.join(shell, 'package.json'), 'utf8'));
// Zwischenordner: Hülle und Spiel zusammen, so wie sie später im Programm liegen
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'aschenfieber-win-'));
for (const f of ['package.json', 'main.js', 'preload.js']) fs.copyFileSync(path.join(shell, f), path.join(stage, f));
fs.cpSync(game, path.join(stage, 'Game'), { recursive: true });
const [dir] = await packager({
  dir: stage, out, name: pkg.productName, platform, arch: 'x64', electronVersion: ELECTRON, overwrite: true, prune: false, asar: false, quiet: true,
  appVersion: pkg.version, appCopyright: 'Aschenfieber', icon: path.join(root, 'windows/icon.ico'),
  win32metadata: { CompanyName: 'Aschenfieber', ProductName: pkg.productName, FileDescription: pkg.productName, InternalName: pkg.productName, OriginalFilename: pkg.productName + '.exe' },
});
fs.rmSync(stage, { recursive: true, force: true });
// Sprachdateien der Laufzeit: nur Deutsch und Englisch behalten (spart rund 40 MB)
const loc = path.join(dir, 'locales'); let cut = 0;
if (fs.existsSync(loc)) for (const f of fs.readdirSync(loc)) if (!/^(de|en-US|en-GB)\.pak/.test(f)) { fs.rmSync(path.join(loc, f)); cut++; }
fs.copyFileSync(path.join(game, 'LIZENZEN.md'), path.join(dir, 'LIZENZEN-Spielinhalte.md'));
if (platform === 'win32') fs.writeFileSync(path.join(dir, 'LIESMICH.txt'), [
  'ASCHENFIEBER  –  Windows-Fassung (64 Bit), ab 18 Jahren', '',
  'Starten: Aschenfieber.exe doppelt anklicken. Den Ordner vorher vollständig entpacken.', '',
  'Beim ersten Start meldet Windows unter Umständen "Der Computer wurde durch Windows geschützt",',
  'weil das Programm nicht signiert ist. Dann auf "Weitere Informationen" und "Trotzdem ausführen" klicken.', '',
  'F11 oder Alt+Eingabe   Vollbild an / aus', 'Esc                    Pause', 'Alt+F4                 Beenden (oder "Spiel beenden" im Hauptmenü)', '',
  'Start im Fenster:      Aschenfieber.exe --fenster', 'Spielstand:            %APPDATA%\\Aschenfieber', '',
  'Lizenzen der Spielinhalte: LIZENZEN-Spielinhalte.md', 'Lizenzen der Laufzeit (Electron, Chromium): LICENSE, LICENSES.chromium.html', ''].join('\r\n'));
const size = (p) => fs.statSync(p).isDirectory() ? fs.readdirSync(p).reduce((s, f) => s + size(path.join(p, f)), 0) : fs.statSync(p).size;
console.log(`OK  ${path.relative(root, dir)}  ${(size(dir) / 1048576).toFixed(0)} MB  (Electron ${ELECTRON}, ${cut} Sprachdateien entfernt)`);
if (platform === 'win32') {
  const zip = path.join(out, 'Aschenfieber-Windows-x64.zip'); fs.rmSync(zip, { force: true });
  try { execFileSync('zip', ['-qr', '-X', zip, path.basename(dir)], { cwd: out }); console.log(`OK  ${path.relative(root, zip)}  ${(fs.statSync(zip).size / 1048576).toFixed(0)} MB`); }
  catch (e) { console.log('Hinweis: das Programm "zip" fehlt – bitte den Ordner von Hand als ZIP packen.'); }
}
