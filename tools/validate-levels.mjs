// Prüft die Karten: gleiche Zeilenlängen, geschlossener Rand, Erreichbarkeit in der vorgesehenen Reihenfolge.
import { LEVELS } from '../web/js/levels.js';

let bad = 0;
for (const L of LEVELS) {
  const m = L.map, H = m.length, W = m[0].length;
  m.forEach((row, r) => { if (row.length !== W) { console.log(`${L.id}: Zeile ${r} hat ${row.length} statt ${W}`); bad++; } });
  const at = (r, c) => (m[r] && m[r][c]) || '#';
  let start = null; const items = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = at(r, c);
    if ((r === 0 || c === 0 || r === H - 1 || c === W - 1) && ch !== '#' && ch !== '%') { console.log(`${L.id}: Rand offen bei ${r},${c}`); bad++; }
    if (ch === 'P') start = [r, c];
    if ('xyEaSMAXhmfg+nB'.includes(ch)) items.push([r, c, ch]);
    if ('DRU'.includes(ch)) {
      const ns = '#%'.includes(at(r - 1, c)) && '#%'.includes(at(r + 1, c));
      const ew = '#%'.includes(at(r, c - 1)) && '#%'.includes(at(r, c + 1));
      if (!ns && !ew) { console.log(`${L.id}: Tür ohne Wandpaar bei ${r},${c}`); bad++; }
    }
  }
  const reach = (keys) => {
    const seen = new Set([start.join()]), q = [start];
    while (q.length) {
      const [r, c] = q.shift();
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nr = r + dr, nc = c + dc, ch = at(nr, nc);
        if (ch === '#' || ch === '%') continue;
        if (ch === 'R' && !keys.includes('x')) continue;
        if (ch === 'U' && !keys.includes('y')) continue;
        const k = nr + ',' + nc; if (!seen.has(k)) { seen.add(k); q.push([nr, nc]); }
      }
    }
    return seen;
  };
  const has = (set, ch) => items.filter(i => i[2] === ch).every(i => set.has(i[0] + ',' + i[1]));
  const s0 = reach([]), keys = [];
  const hasX = items.some(i => i[2] === 'x'), hasY = items.some(i => i[2] === 'y');
  if (hasX) { if (!has(s0, 'x')) { console.log(`${L.id}: rote Karte nicht erreichbar`); bad++; } keys.push('x'); }
  if (has(s0, 'E')) console.log(`${L.id}: HINWEIS Ausgang ohne Schlüssel erreichbar`);
  const s1 = reach(keys);
  if (hasY) { if (!has(s1, 'y')) { console.log(`${L.id}: blaue Karte nicht erreichbar`); bad++; } if (has(s0, 'y')) console.log(`${L.id}: HINWEIS blaue Karte ohne rote erreichbar`); keys.push('y'); }
  const s2 = reach(keys);
  for (const [r, c, ch] of items) if (!s2.has(r + ',' + c)) { console.log(`${L.id}: ${ch} bei ${r},${c} nicht erreichbar`); bad++; }
  let floor = 0; for (const row of m) for (const ch of row) if (ch !== '#' && ch !== '%') floor++;
  if (s2.size !== floor) { console.log(`${L.id}: ${floor - s2.size} Bodenzellen unerreichbar`); }
  const en = m.join('').split('').filter(c => 'zrsbB'.includes(c)).length;
  console.log(`${L.id}: ${W}x${H}, ${en} Gegner, ok`);
}
process.exit(bad ? 1 : 0);
