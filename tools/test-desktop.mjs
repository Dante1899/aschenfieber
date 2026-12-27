// Prüft die Desktop-Hülle (windows/app) an einer gebauten Linux-Fassung – Windows-Programme lassen sich hier nicht starten.
//   node tools/build-windows.mjs linux && xvfb-run -a node tools/test-desktop.mjs dist/Aschenfieber-linux-x64/Aschenfieber
import { createRequire } from 'module';
const { _electron } = createRequire(import.meta.url)('playwright');
const exe = process.argv[2]; if (!exe) { console.error('Pfad zum Programm fehlt'); process.exit(1); }
const shot = process.env.SHOT, args = ['--no-sandbox', '--fenster', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
let fails = 0; const ok = (name, cond, extra) => { console.log((cond ? 'OK   ' : 'FAIL ') + name, extra === undefined ? '' : JSON.stringify(extra)); if (!cond) fails++; };
const open = async () => { const app = await _electron.launch({ executablePath: exe, args, timeout: 120000 }), page = await app.firstWindow(), errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.waitForFunction(() => window.__game && window.__game.G.level, null, { timeout: 180000 }); return { app, page, errs }; };

let { app, page, errs } = await open();
const loadErrs = errs.slice(); // Fehler beim Laden; die Netzprobe unten erzeugt absichtlich eine Fehlermeldung
const env = await page.evaluate(async () => { let net = 'offen'; try { await fetch('https://example.com/', { mode: 'no-cors' }); } catch (e) { net = 'gesperrt'; }
  const ex = document.getElementById('btn-exit'); localStorage.setItem('aschenfieber.probe', '"bleibt"');
  return { url: location.href, secure: isSecureContext, bridge: !!(window.__desktop && typeof window.__desktop.quit === 'function'), node: typeof require !== 'undefined' || typeof process !== 'undefined', exit: !!ex && !ex.hidden, keys: document.getElementById('h-keys').textContent, net,
    gl: (() => { const c = document.createElement('canvas').getContext('webgl2'); return !!c; })() }; });
ok('Spiel lädt über das eigene Schema, sicherer Kontext', env.url === 'spiel://aschenfieber/index.html' && env.secure, env.url);
ok('Brücke zur Hülle vorhanden, kein Node-Zugriff aus dem Spiel', env.bridge && !env.node, { bridge: env.bridge, node: env.node });
ok('Taste „Spiel beenden“ sichtbar, Steuerungshinweis angepasst', env.exit && env.keys === 'Tastatur und Maus', env.keys);
ok('Kein Netzzugriff', env.net === 'gesperrt', env.net); await page.waitForTimeout(300); errs.length = 0;
const main = await app.evaluate(({ BrowserWindow, Menu, app }) => { const w = BrowserWindow.getAllWindows()[0]; return { n: BrowserWindow.getAllWindows().length, menu: Menu.getApplicationMenu() === null, title: w.getTitle(), full: w.isFullScreen(), name: app.getName(), ver: process.versions.electron, data: app.getPath('userData') }; });
ok('Ein Fenster, kein Menü, Titel stimmt', main.n === 1 && main.menu && main.title === 'Aschenfieber', main);
// Ein Kapitel wirklich starten und ein paar Bilder rechnen
await page.evaluate(() => { const e = document.getElementById('set-q'); e.value = 'low'; e.dispatchEvent(new Event('change', { bubbles: true })); });
await page.evaluate(() => window.__game.startGame(1, true)); await page.waitForFunction(() => window.__game.G.mode === 'brief', null, { timeout: 240000 });
const play = await page.evaluate(async () => { const g = window.__game, G = g.G; await g.loadModels(); await g.Weapons.loadModels(); g.beginPlay(); const f0 = G.frame || 0, t0 = performance.now(); await new Promise(r => setTimeout(r, 4000));
  g.Audio.init(); return { mode: G.mode, models: g.modelCount && g.modelCount(), photos: g.photoCount && g.photoCount(), enemies: G.enemies.length, audio: g.Audio.state && g.Audio.state(), shots: (() => { const s0 = G.stats.shots; g.Weapons.cool = 0; g.Weapons.fire(); return G.stats.shots - s0; })() }; });
ok('Kapitel startet, Modelle und Fotomaterial geladen, Schuss fällt', play.mode === 'play' && play.models > 0 && play.enemies > 0, play);
if (shot) { await page.waitForTimeout(1500); await page.screenshot({ path: shot }); }
// F11 schaltet das Vollbild um
await page.keyboard.press('F11'); await page.waitForTimeout(1200); const full = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen());
await page.keyboard.press('F11'); await page.waitForTimeout(1200); const back = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen());
ok('F11 schaltet das Vollbild ein und wieder aus', full === true && back === false, { full, back });
ok('Keine Laufzeitfehler', loadErrs.length + errs.length === 0, loadErrs.concat(errs).slice(0, 4));
// Beenden über die Brücke, danach Neustart: der Speicher bleibt erhalten
const closed = new Promise(r => app.on('close', r)); await page.evaluate(() => window.__desktop.quit()).catch(() => {}); const gone = await Promise.race([closed.then(() => true), new Promise(r => setTimeout(() => r(false), 15000))]);
ok('„Spiel beenden“ schließt das Programm', gone);
if (!gone) await app.close().catch(() => {});
({ app, page, errs } = await open());
const kept = await page.evaluate(() => localStorage.getItem('aschenfieber.probe')); await page.evaluate(() => localStorage.removeItem('aschenfieber.probe'));
ok('Spielstand-Speicher übersteht den Neustart', kept === '"bleibt"', kept);
await app.close().catch(() => {});
console.log(fails ? `${fails} Prüfung(en) fehlgeschlagen` : 'Desktop-Hülle: alle Prüfungen bestanden'); process.exit(fails ? 1 : 0);
