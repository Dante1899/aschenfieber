// Brücke zwischen Spiel und Hülle: das Spiel erkennt daran die Desktop-App und kann sie beenden.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('__desktop', {
  quit: () => ipcRenderer.send('beenden'),
  fullscreen: () => ipcRenderer.send('vollbild'),
});
// Zweiter Weg für die Vollbild-Taste, falls die Hülle den Tastendruck nicht schon selbst abgefangen hat
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.key === 'F11' || (e.key === 'Enter' && e.altKey)) { e.preventDefault(); ipcRenderer.send('vollbild'); }
}, true);
