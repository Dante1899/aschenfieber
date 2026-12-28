// Desktop-Hülle (Electron) für Windows und macOS: zeigt das fertig gebaute Spiel aus dem Ordner Game in einem eigenen Fenster.
// Das Spiel läuft darin wie im Browser (Mausfang über die Pointer-Lock-Schnittstelle), ohne Netzzugriff.
const { app, BrowserWindow, Menu, protocol, session, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const GAME = path.join(__dirname, 'Game');
const START = 'spiel://aschenfieber/index.html';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary' };
const windowed = process.argv.includes('--fenster');

// Eigenes Schema statt file://: fester Ursprung (Spielstand bleibt erhalten, auch wenn der Ordner verschoben wird)
// und kein Zugriff auf andere Dateien des Rechners.
protocol.registerSchemesAsPrivileged([{ scheme: 'spiel', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); // Ton ohne vorherigen Klick
app.commandLine.appendSwitch('force_high_performance_gpu');                  // Notebooks: die schnelle Grafikkarte nehmen
// Die Laufzeit soll von sich aus nichts aus dem Netz holen (Komponenten-Aktualisierung, Hintergrunddienste)
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-features', 'OptimizationHints,MediaRouter,AutofillServerCommunication');

let win = null;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(start);
  app.on('window-all-closed', () => app.quit());
}

// Vollbild umschalten; die Taste kann über zwei Wege gemeldet werden, darum kurz entprellt
let fullAt = 0;
function toggleFull() { const t = Date.now(); if (!win || t - fullAt < 400) return; fullAt = t; win.setFullScreen(!win.isFullScreen()); }

function start() {
  Menu.setApplicationMenu(null); // keine Menükürzel: Strg+W oder Strg+R dürfen im Spiel nichts auslösen
  // Die Rechtschreibprüfung würde ihr Wörterbuch aus dem Netz nachladen – abschalten
  try { session.defaultSession.setSpellCheckerEnabled(false); session.defaultSession.setSpellCheckerLanguages([]); } catch (e) { /* nicht auf jedem System vorhanden */ }

  protocol.handle('spiel', async (req) => {
    try {
      let rel = decodeURIComponent(new URL(req.url).pathname);
      if (rel === '/' || rel === '') rel = '/index.html';
      const file = path.normalize(path.join(GAME, rel));
      if (file !== GAME && !file.startsWith(GAME + path.sep)) return new Response('', { status: 403 });
      const data = await fs.promises.readFile(file);
      return new Response(data, { headers: { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' } });
    } catch (e) { return new Response('', { status: 404 }); }
  });

  // Nur was das Spiel braucht: Mausfang und Vollbild. Alles andere (Kamera, Mikrofon, Standort …) wird abgelehnt.
  const allowed = new Set(['pointerLock', 'fullscreen', 'keyboardLock']);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(allowed.has(perm)));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => allowed.has(perm));
  // Kein Netz: Anfragen außerhalb des eigenen Schemas werden abgebrochen.
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(spiel|devtools|blob|data):/.test(d.url) }));

  win = new BrowserWindow({
    width: 1280, height: 720, minWidth: 960, minHeight: 540, fullscreen: !windowed, show: false,
    backgroundColor: '#000000', title: 'Aschenfieber', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: true },
  });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
  win.on('page-title-updated', (e) => e.preventDefault());

  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e, url) => { if (!url.startsWith('spiel://aschenfieber/')) e.preventDefault(); });
  // F11 oder Alt+Eingabe: Vollbild an/aus
  wc.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;
    if (input.key === 'F11' || (input.key === 'Enter' && input.alt)) { e.preventDefault(); toggleFull(); }
    // macOS: Befehl+Q beendet, Ctrl+Befehl+F schaltet das Vollbild (es gibt keine Menüleiste, die das sonst übernähme)
    if (process.platform === 'darwin' && input.meta && String(input.key).toLowerCase() === 'q') { e.preventDefault(); app.quit(); }
    if (process.platform === 'darwin' && input.meta && input.control && String(input.key).toLowerCase() === 'f') { e.preventDefault(); toggleFull(); }
  });
  // Beim Wechsel in ein anderes Programm pausieren
  win.on('blur', () => { wc.executeJavaScript('window.__nativePause && window.__nativePause()', true).catch(() => {}); });

  ipcMain.on('beenden', (e) => { if (win && e.sender === wc) app.quit(); });
  ipcMain.on('vollbild', (e) => { if (win && e.sender === wc) toggleFull(); });

  win.loadURL(START);
}
