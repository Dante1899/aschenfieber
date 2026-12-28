#!/usr/bin/env python3
# Baut das Kapitel „Eisenwerk Laufach“ aus amtlichen Daten der Bayerischen Vermessungsverwaltung:
#   - 3D-Gebäudemodell (LoD2, CityGML): Grundrisse, Wandflächen, Dachflächen der Werkshallen und der Häuser ringsum
#   - Luftbild (DOP20, 20 cm je Pixel): Bodenart je Feld (Asphalt, Beton, Schotter, Gras), Dachfarben, Baumkronen
# Quelle: https://geodaten.bayern.de/opengeodata/ (Lizenz CC BY 4.0), LoD2-Kacheln 520_5540 und 520_5538, DOP20-Kacheln 32520_5540 und 32520_5539.
# Aufruf:  python3 -I tools/laufach.py <kachel.gml> ... <kachel.tif> ... [--plan bild.png]
#          -> schreibt web/js/laufachgeo.js und gibt das Raster aus
import sys, json, math, os, re
import xml.etree.ElementTree as ET
import numpy as np
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS = None
E0, N1 = 520650.0, 5540215.0     # linke obere Ecke des Spielfelds (UTM32, ETRS89); x wächst nach Osten, z nach Süden
W, H, CELL = 96, 97, 3.0
RAND = 130.0                      # so weit über das Spielfeld hinaus stehen Häuser als Kulisse
START = (23, 14)                  # Hauptstraße, westliches Ende
# Begehbarer Umriss in Feldkoordinaten: Hauptstraße im Norden, Bahndamm im Süden, im Westen der Park
STREET = [(0, 19.4), (20, 15), (34.4, 12.5), (50, 11.4), (65, 13), (78, 16.7), (96, 23.3)]     # Mittellinie der Hauptstraße
def street_r(c):
    for (c0, r0), (c1, r1) in zip(STREET, STREET[1:]):
        if c0 <= c <= c1: return r0 + (r1 - r0) * (c - c0) / (c1 - c0)
    return STREET[-1][1]
HULL = [(c, street_r(c) - 2.5) for c in range(21, 95)] + [(94.9, street_r(94.9) - 2.5), (94.9, 92.0), (21, 81.5), (21, 74.5), (26, 74.5), (26, 42.5), (21, 42.5)]
# Der Laufach-Bach: offenes Gerinne zwischen Werkshof und Gießerei, im Westen in den Bäumen
STREAM = [(96, 38.9), (74, 39.6), (56, 40.3), (38, 41.3), (29, 42.5), (25, 44.5), (20, 48), (14, 54), (8, 62), (0, 66)]
BRIDGE = [(c, r) for c in (91, 92, 93) for r in (38, 39, 40)] + [(c, r) for c in (55, 56) for r in (39, 40, 41)]
# Werkszaun: südlich des Bachs (das Tor R steht in der Felderliste), an der Hauptstraße bleibt nur das Haupttor zwischen den Verwaltungsbauten offen
FENCE = [((68, 41), (95, 41)), ((21, 18), (25, 18)), ((38, 18), (41, 18)), ((66, 18), (74, 18)), ((74, 18), (95, 26))]
B_ = '{http://www.opengis.net/citygml/building/1.0}'; G_ = '{http://www.opengis.net/gml}'
XW, ZW = W * CELL, H * CELL

def extract(src):
    res = []
    for ev, el in ET.iterparse(src, events=('end',)):
        if el.tag != B_ + 'Building': continue
        o = {'ground': [], 'wall': [], 'roof': []}
        for kind, tag in (('ground', 'GroundSurface'), ('wall', 'WallSurface'), ('roof', 'RoofSurface')):
            for s in el.iter(B_ + tag):
                for pl in s.iter(G_ + 'posList'):
                    v = [float(t) for t in pl.text.split()]; o[kind].append([[round(v[i] - E0, 2), round(v[i + 1] - N1, 2), round(v[i + 2], 2)] for i in range(0, len(v), 3)])
        pts = [p for poly in o['ground'] for p in poly]
        if pts:
            cx = sum(p[0] for p in pts) / len(pts); cz = -sum(p[1] for p in pts) / len(pts)
            if -RAND < cx < XW + RAND and -RAND < cz < ZW + RAND:
                h = el.find(B_ + 'measuredHeight'); fn = el.find(B_ + 'function'); nm = el.find(G_ + 'name')
                res.append({'id': el.get(G_ + 'id'), 'h': float(h.text) if h is not None else 0, 'fn': fn.text if fn is not None else '', 'name': nm.text if nm is not None else '', **o})
        el.clear()
    return res

args = sys.argv[1:]; plan = None
if '--plan' in args: i = args.index('--plan'); plan = args[i + 1]; del args[i:i + 2]
B = []
for f in args:
    if f.endswith('.gml'): B += extract(f)
# ---------- Luftbild: ein Ausschnitt mit 20 cm je Pixel, der Spielfeld und Kulisse deckt ----------
PX = 5.0; DX0, DZ0 = -RAND, -RAND; DW, DH = int((XW + 2 * RAND) * PX), int((ZW + 2 * RAND) * PX)
dop = Image.new('RGB', (DW, DH)); have = Image.new('L', (DW, DH), 0)
for f in args:
    m = re.search(r'32(\d{3})_(\d{4})\.tif$', f)
    if not m: continue
    te, tn = int(m.group(1)) * 1000.0, int(m.group(2)) * 1000.0; im = Image.open(f); k = im.size[0] / 1000.0
    if abs(k - PX) > 1e-6: raise SystemExit('Luftbild hat nicht 20 cm je Pixel: ' + f)
    ox = int(round((te - E0 - DX0) * PX)); oz = int(round((N1 - (tn + 1000.0) - DZ0) * PX))     # Lage der Kachel im Ausschnitt
    box = (max(0, -ox), max(0, -oz), min(im.size[0], DW - ox), min(im.size[1], DH - oz))
    if box[2] > box[0] and box[3] > box[1]:
        dop.paste(im.crop(box).convert('RGB'), (ox + box[0], oz + box[1])); have.paste(255, (ox + box[0], oz + box[1], ox + box[2], oz + box[3]))
A = np.asarray(dop).astype(np.float32); HV = np.asarray(have) > 0
def px(x, z): return (x - DX0) * PX, (z - DZ0) * PX
def mean_poly(ring):     # mittlere Farbe des Luftbilds in einem Vieleck (Lagekoordinaten); None außerhalb der Kacheln
    pts = [px(x, z) for x, z in ring]; x0 = int(max(0, min(p[0] for p in pts))); z0 = int(max(0, min(p[1] for p in pts))); x1 = int(min(DW, max(p[0] for p in pts) + 1)); z1 = int(min(DH, max(p[1] for p in pts) + 1))
    if x1 - x0 < 2 or z1 - z0 < 2: return None
    mk = Image.new('L', (x1 - x0, z1 - z0), 0); ImageDraw.Draw(mk).polygon([(p[0] - x0, p[1] - z0) for p in pts], fill=255); M = (np.asarray(mk) > 0) & HV[z0:z1, x0:x1]
    if M.sum() < 12: return None
    return A[z0:z1, x0:x1][M].mean(axis=0)
lin = lambda v: round(float((v / 255.0) ** 2.2), 3)

def G2(p): return (p[0], -p[1])
def GV(nx, ny): return (nx, -ny)
def inpoly(x, z, ring):
    ins = False; n = len(ring); j = n - 1
    for i in range(n):
        xi, zi = ring[i]; xj, zj = ring[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi: ins = not ins
        j = i
    return ins
def dseg(x, z, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]; l = dx * dx + dz * dz; t = 0 if l == 0 else max(0, min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)); return math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)
out = []
for b in B:
    if not b['ground']: continue
    nm = b.get('name') or ''; g0 = min(p[2] for poly in b['ground'] for p in poly)
    rings = [[G2(p) for p in poly[:-1]] for poly in b['ground']]
    xs = [p[0] for r in rings for p in r]; zs = [p[1] for r in rings for p in r]
    area = sum(abs(sum(r[i][0] * r[(i + 1) % len(r)][1] - r[(i + 1) % len(r)][0] * r[i][1] for i in range(len(r)))) / 2 for r in rings)
    top = max([p[2] for poly in b['roof'] for p in poly] or [g0 + b['h']]) - g0
    col = mean_poly(max(rings, key=len)); red = col is not None and col[0] > col[1] + 16 and col[0] > col[2] + 22
    fn = b['fn']
    if fn in ('31001_3041', '31001_3040'): kind = 'church'
    elif fn == '31001_1000': kind = 'house'
    elif fn == '31001_2000' or (fn == '31001_9998' and area >= 150): kind = 'shed' if (top < 4.2 and area < 90) else 'brick' if red else 'works'
    elif fn.startswith('5100'): kind = 'wall'
    elif nm or fn.startswith('31001_3'): kind = 'public'
    else: kind = 'shed' if top < 4.6 or area < 70 else 'house'
    out.append({'n': nm, 'k': kind, 'g0': g0, 't': top, 'rings': rings, 'bb': (min(xs), min(zs), max(xs), max(zs)), 'src': b, 'area': area, 'col': col})
def inside_any(x, z, skip=None, minh=0):
    for o in out:
        if o is skip or o['t'] < minh: continue
        bb = o['bb']
        if x < bb[0] or x > bb[2] or z < bb[1] or z > bb[3]: continue
        if any(inpoly(x, z, r) for r in o['rings']): return o
    return None
def near_any(x, z, d):
    for o in out:
        bb = o['bb']
        if x < bb[0] - d or x > bb[2] + d or z < bb[1] - d or z > bb[3] + d: continue
        for r in o['rings']:
            if inpoly(x, z, r) or any(dseg(x, z, r[i], r[(i + 1) % len(r)]) < d for i in range(len(r))): return True
    return False

# ---------- Bodenart je Feld aus dem Luftbild ----------
# a Asphalt, k Beton, y Schotter, g Gras und Gehölz, s Bach; darunter liegt die Kronendichte für die Kulissenbäume
gk = [['a'] * W for _ in range(H)]; canopy = [[0.0] * W for _ in range(H)]
for r in range(H):
    for c in range(W):
        x0, z0 = px(c * CELL, r * CELL); t = A[int(z0):int(z0) + 15, int(x0):int(x0) + 15].reshape(-1, 3); m = t.mean(axis=0); lum = m @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
        green = m[1] - max(m[0], m[2])
        gk[r][c] = 'g' if green > 5 or (green > 1.5 and lum < 95) else 'a' if lum < 138 else 'y' if m[0] - m[2] > 13 else 'k'
        canopy[r][c] = float(((t[:, 1] - np.maximum(t[:, 0], t[:, 2]) > 6) & (t @ np.array([0.299, 0.587, 0.114], dtype=np.float32) < 105)).mean())
for _ in range(2):     # kleine Ausreißer glätten: ein Feld folgt der Mehrheit seiner acht Nachbarn
    g2 = [row[:] for row in gk]
    for r in range(1, H - 1):
        for c in range(1, W - 1):
            cnt = {}
            for dr in (-1, 0, 1):
                for dc in (-1, 0, 1):
                    if dr or dc: cnt[gk[r + dr][c + dc]] = cnt.get(gk[r + dr][c + dc], 0) + 1
            best = max(cnt, key=cnt.get)
            if cnt.get(gk[r][c], 0) <= 1 and cnt[best] >= 5: g2[r][c] = best
    gk = g2
stream = set()
for r in range(H):
    for c in range(W):
        x, z = (c + 0.5), (r + 0.5)
        if min(dseg(x, z, STREAM[i], STREAM[i + 1]) for i in range(len(STREAM) - 1)) < 0.78 and (c, r) not in BRIDGE: stream.add((c, r))
for (c, r) in BRIDGE: gk[r][c] = 'k'
# Hauptstraße: unter der Fahrbahn Asphalt, daneben der Gehweg (die Fahrbahn selbst zeichnet das Spiel als glattes Band über die Mittellinie)
for r in range(H):
    for c in range(W):
        dd = min(dseg(c + 0.5, r + 0.5, STREET[i], STREET[i + 1]) for i in range(len(STREET) - 1))
        if dd < 1.5: gk[r][c] = 'a'
        elif dd < 2.6 and gk[r][c] != 'g': gk[r][c] = 'k'

# ---------- Raster des Spielfelds ----------
g = [['#'] * W for _ in range(H)]
def put(c, r, ch): g[r][c] = ch
fence = set()
for (c0, r0), (c1, r1) in FENCE:
    n = max(abs(c1 - c0), abs(r1 - r0))
    for i in range(n + 1): fence.add((round(c0 + (c1 - c0) * i / n), round(r0 + (r1 - r0) * i / n)))
free = [[False] * W for _ in range(H)]; solidc = [[False] * W for _ in range(H)]
for r in range(H):
    for c in range(W):
        x, z = (c + 0.5) * CELL, (r + 0.5) * CELL
        solidc[r][c] = near_any(x, z, 0.45)
        if inpoly(c + 0.5, r + 0.5, HULL) and not solidc[r][c] and (c, r) not in stream and (c, r) not in fence: free[r][c] = True
ITEMS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'laufach-felder.json'))) if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'laufach-felder.json')) else {}
for ch in 'RDU':     # Tore stehen im Zaun und verbinden beide Seiten
    for c, r in ITEMS.get(ch, []): free[r][c] = True
seen = set(); st = [START]
while st:
    c, r = st.pop()
    if (c, r) in seen or not (0 <= c < W and 0 <= r < H) or not free[r][c]: continue
    seen.add((c, r)); st += [(c + 1, r), (c - 1, r), (c, r + 1), (c, r - 1)]
for (c, r) in seen: put(c, r, '.')
# Felder, durch die eine Hauskante läuft, bleiben Boden: dort gilt die echte Kante, nicht das Rasterfeld
for r in range(H):
    for c in range(W):
        if g[r][c] == '#' and solidc[r][c] and inpoly(c + 0.5, r + 0.5, HULL) and (c, r) not in stream and (c, r) not in fence and any((c + dc, r + dr) in seen for dc in (-1, 0, 1) for dr in (-1, 0, 1)):
            if not all(inside_any((c + a) * CELL, (r + b_) * CELL) for a in (0.02, 0.98) for b_ in (0.02, 0.98)): put(c, r, '.')
for ch, cells in ITEMS.items():
    for c, r in cells:
        if g[r][c] != '.' and ch not in 'RDU': print('WARNUNG: Feld', ch, c, r, 'liegt auf', g[r][c], '(nicht begehbar)')
        put(c, r, ch)
for (c, r) in stream:
    if g[r][c] == '#' and not solidc[r][c]: gk[r][c] = 's'
walk = [((c + 0.5) * CELL, (r + 0.5) * CELL) for (c, r) in seen]

# ---------- Kulissenbäume: wo das Luftbild dichte Kronen zeigt und niemand hinkommt ----------
trees = []
for r in range(-40, H + 40, 2):
    for c in range(-40, W + 40, 2):
        x0, z0 = px(c * CELL, r * CELL); xi, zi = int(x0), int(z0)
        if xi < 0 or zi < 0 or xi + 30 > DW or zi + 30 > DH or not HV[zi + 15, xi + 15]: continue
        t = A[zi:zi + 30, xi:xi + 30].reshape(-1, 3); dens = float(((t[:, 1] - np.maximum(t[:, 0], t[:, 2]) > 6) & (t @ np.array([0.299, 0.587, 0.114], dtype=np.float32) < 105)).mean())
        if dens < 0.55: continue
        h = (c * 7349 + r * 9151) % 1000 / 1000.0; x = (c + 0.4 + 1.2 * h) * CELL; z = (r + 0.4 + 1.2 * ((h * 7.13) % 1)) * CELL
        if near_any(x, z, 2.5) or any(math.hypot(x - wx, z - wz) < 5.0 for wx, wz in walk): continue
        trees.append([round(x, 1), round(z, 1), round(9 + 7 * ((h * 3.7) % 1), 1)])

# ---------- Wände, Giebel, Dächer ----------
def clip_above(poly, y):
    res = []; n = len(poly)
    for i in range(n):
        a = poly[i]; b = poly[(i + 1) % n]; ia = a[1] >= y; ib = b[1] >= y
        if ia: res.append(a)
        if ia != ib: t = (y - a[1]) / (b[1] - a[1]); res.append((a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t))
    return res
R2 = lambda v: round(v, 2)
flat = lambda poly: [R2(v) for p in poly for v in p]
nw = [0, 0, 0]; res = []; kinds = {}
for o in out:
    b = o['src']; g0 = o['g0']; walls = []; plain = []; roofs = []; rc = []
    for poly in b['roof']:
        roofs.append(flat([(G2(p)[0], p[2] - g0, G2(p)[1]) for p in poly[:-1]]))
        m = mean_poly([G2(p) for p in poly[:-1]]) if o['k'] in ('works', 'brick', 'shed') else None
        if m is None: m = o['col'] if o['k'] in ('works', 'brick', 'shed') else None
        rc.append([lin(m[0]), lin(m[1]), lin(m[2])] if m is not None else 0)
    for poly in b['wall']:
        P = poly[:-1]; n = len(P)
        if n < 3: continue
        nx = ny = nz = 0
        for i in range(n):
            a = P[i]; c = P[(i + 1) % n]; nx += (a[1] - c[1]) * (a[2] + c[2]); ny += (a[2] - c[2]) * (a[0] + c[0]); nz += (a[0] - c[0]) * (a[1] + c[1])
        l = math.sqrt(nx * nx + ny * ny + nz * nz)
        if l < 1e-6: continue
        gp = [(G2(p)[0], p[2] - g0, G2(p)[1]) for p in P]
        if abs(nz) / l > 0.25: plain.append(flat(gp)); continue
        hx, hz = GV(nx, ny); hl = math.hypot(hx, hz); hx /= hl; hz /= hl; tx, tz = -hz, hx
        ss = [p[0] * tx + p[2] * tz for p in gp]; ys = [p[1] for p in gp]; s0, s1 = min(ss), max(ss); L = s1 - s0; y0 = min(ys)
        up = [p[1] for p in gp if p[1] > y0 + 0.4]; bot = [p[0] * tx + p[2] * tz for p in gp if p[1] <= y0 + 0.4]
        if not up or L < 0.3: continue
        he = min(up); mid = ((s0 + s1) / 2); off = gp[0][0] * hx + gp[0][2] * hz; mx = tx * mid + hx * off; mz = tz * mid + hz * off
        nb = inside_any(mx + hx * 0.5, mz + hz * 0.5, skip=o)
        if nb and nb['t'] >= max(ys) - 0.6: plain.append(flat(gp)); continue
        rect = y0 < 0.7 and he - y0 >= 2.3 and L >= 1.0 and (max(bot) - min(bot)) > L - 0.35 and not nb and o['k'] not in ('wall',)
        if not rect: plain.append(flat(gp)); continue
        near = False; ns = max(1, round(L / 3)); dmin = 1e9
        for k in range(ns):          # lange Wände: jede Achse einzeln gegen das begehbare Gelände prüfen
            sp = s0 + (k + 0.5) * L / ns; pxx = tx * sp + hx * off; pzz = tz * sp + hz * off; cc = int((pxx + hx * 1.5) / CELL); cr = int((pzz + hz * 1.5) / CELL); bf = bb_ = 1e9
            for r in range(cr - 6, cr + 7):
                for c in range(cc - 6, cc + 7):
                    if (c, r) in seen: bf = min(bf, math.hypot(pxx + hx * 1.5 - (c + 0.5) * CELL, pzz + hz * 1.5 - (r + 0.5) * CELL)); bb_ = min(bb_, math.hypot(pxx - hx * 1.5 - (c + 0.5) * CELL, pzz - hz * 1.5 - (r + 0.5) * CELL))
            dmin = min(dmin, bf)
            if bf < 16 and bf < bb_: near = True; break
        if not near:
            d = min(math.hypot(mx + hx * 1.5 - w[0], mz + hz * 1.5 - w[1]) for w in walk); d2 = min(math.hypot(mx - hx * 1.5 - w[0], mz - hz * 1.5 - w[1]) for w in walk)
        fl = 2 if near else 1 if d < 130 and d < d2 + 1.5 else 0
        if o['k'] == 'shed' and fl == 1: fl = 0
        nw[fl] += 1; walls.append([R2(mx), R2(mz), round(math.atan2(hx, hz), 4), R2(L), R2(max(0, y0)), R2(he), fl])
        if max(ys) - he > 0.35:
            cp = clip_above(gp, he)
            if len(cp) >= 3: plain.append(flat(cp))
    kinds[o['k']] = kinds.get(o['k'], 0) + 1
    res.append({'n': o['n'], 'k': o['k'], 't': R2(o['t']), 'f': [flat(r) for r in o['rings']], 'w': walls, 'p': plain, 'r': roofs, 'rc': rc})
rows = [''.join(r) for r in g]; grows = [''.join(r) for r in gk]
js = '// Erzeugt von tools/laufach.py aus dem LoD2-Gebäudemodell und dem Luftbild DOP20 der Bayerischen Vermessungsverwaltung (www.geodaten.bayern.de, CC BY 4.0). Nicht von Hand ändern.\n'
js += 'export const LAUFACH_MAP = [\n' + ''.join("  '" + r + "',\n" for r in rows) + '];\n'
js += '// Bodenart je Feld: a Asphalt, k Beton, y Schotter, g Gras, s Bach\n'
js += 'export const LAUFACH_GROUND = [\n' + ''.join("  '" + r + "',\n" for r in grows) + '];\n'
js += 'export const LAUFACH_GEO = ' + json.dumps({'b': res, 'trees': trees, 'road': [[round(c * CELL, 1), round(r * CELL, 1)] for c, r in STREET]}, separators=(',', ':'), ensure_ascii=False) + ';\n'
dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'js', 'laufachgeo.js'); open(dst, 'w').write(js)
for i, r in enumerate(rows): print('%2d %s' % (i, r))
print(len(res), 'Gebäude', kinds, '; Wände schlicht/fern/nah', nw, '; begehbare Felder', len(seen), '; Kulissenbäume', len(trees), '; Datei', round(len(js) / 1024), 'kB')
if plan:     # Kontrollbild: Luftbild mit Raster, begehbaren Feldern (grün), Bach (blau), Zaun (rot) und Gegenständen
    S = 6; im = dop.crop((int(-DX0 * PX), int(-DZ0 * PX), int((-DX0 + XW) * PX), int((-DZ0 + ZW) * PX))).resize((int(XW * S), int(ZW * S)), Image.LANCZOS).convert('RGBA'); ov = Image.new('RGBA', im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov); q = CELL * S
    KC = {'a': (60, 60, 70), 'k': (200, 200, 200), 'y': (230, 200, 120), 'g': (40, 200, 60), 's': (40, 120, 255)}
    for r in range(H):
        for c in range(W):
            if g[r][c] != '#': d.rectangle([c * q + 1, r * q + 1, (c + 1) * q - 1, (r + 1) * q - 1], outline=KC[gk[r][c]] + (255,), fill=KC[gk[r][c]] + (70,))
            elif gk[r][c] == 's': d.rectangle([c * q, r * q, (c + 1) * q, (r + 1) * q], fill=(40, 120, 255, 150))
            if (c, r) in fence: d.rectangle([c * q, r * q, (c + 1) * q, (r + 1) * q], fill=(255, 30, 30, 170))
            if g[r][c] not in '#.': d.text((c * q + 5, r * q + 3), g[r][c], fill=(255, 255, 0, 255))
    for x, z, h in trees: d.ellipse([x * S - 6, z * S - 6, x * S + 6, z * S + 6], outline=(0, 90, 0, 255))
    for c in range(0, W + 1, 10): d.text((c * q + 2, 2), str(c), fill=(255, 255, 255, 255))
    for r in range(0, H + 1, 10): d.text((2, r * q + 2), str(r), fill=(255, 255, 255, 255))
    Image.alpha_composite(im, ov).convert('RGB').save(plan, quality=90)
