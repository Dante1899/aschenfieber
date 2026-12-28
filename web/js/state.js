// Gemeinsamer Spielzustand und kleine Helfer. Alle Module greifen über G aufeinander zu,
// damit es keine zirkulären Importe gibt.
export const CELL = 3;
export const PIT = 4.6; // Tiefe des Schlossgrabens // Kantenlänge einer Kartenzelle in Metern

export const G = {
  renderer: null, scene: null, camera: null, wScene: null, wCamera: null,
  level: null, player: null, enemies: [], projectiles: [],
  time: 0, mode: 'boot', diffKey: 'normal', diff: null, levelIndex: 0,
  settings: { sens: 1, volume: 0.8, quality: 'auto', invertY: false, fov: 74, tod: 'day', tp: false, cine: true, fps: false },
  q: null,            // aktive Qualitätsstufe
  touch: false,       // Touch-Steuerung aktiv
  stats: null,
  shake: 0,
  tension: 0,         // 0..1 – steuert Musik
  fx: null, audio: null, ui: null, weapons: null, en: null, post: null,
};

export const DIFFS = {
  easy:      { name: 'Rekrut',       desc: 'Schwächere Gegner, reichlich Munition.',        hp: 0.7, dmg: 0.5, speed: 0.92, ammo: 1.5,  count: 0.75, drop: 0.4 },
  normal:    { name: 'Veteran',      desc: 'Die vorgesehene Erfahrung.',                    hp: 1.0, dmg: 1.0, speed: 1.0,  ammo: 1.0,  count: 1.0,  drop: 0.28 },
  hard:      { name: 'Überlebender', desc: 'Zähe Gegner, knappe Munition.',                 hp: 1.3, dmg: 1.5, speed: 1.08, ammo: 0.8,  count: 1.35, drop: 0.2 },
  nightmare: { name: 'Albtraum',     desc: 'Mehr Gegner, tödliche Treffer, kaum Vorräte.',  hp: 1.6, dmg: 2.2, speed: 1.16, ammo: 0.65, count: 1.7,  drop: 0.14 },
};

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

export function store(key, val) {
  try {
    if (val === undefined) { const s = localStorage.getItem('aschenfieber.' + key); return s ? JSON.parse(s) : null; }
    localStorage.setItem('aschenfieber.' + key, JSON.stringify(val));
  } catch (e) { /* Speicher nicht verfügbar – Spiel läuft trotzdem */ }
  return null;
}

// Blaulicht: Doppelblitz, linke und rechte Hälfte des Balkens im Wechsel. i = Fahrzeuggruppe * 2 + Seite; die zwei Gruppen blitzen verschieden schnell,
// damit zwei Einsatzwagen nicht im Gleichtakt laufen.
export const beacon = (t, i) => { const u = (t * (i > 1 ? 1.37 : 1.6) + (i & 1) * 0.5) % 1; return u < 0.1 || (u > 0.2 && u < 0.3); };
