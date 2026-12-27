#!/usr/bin/env python3
# Baumbilder aus einem sehr dichten Baum-Scan (Poly Haven „fir_tree_01“, CC0): jeder Baum wird von zwei Seiten als Bild aufgenommen.
# Das Spiel stellt die Bilder als gekreuzte Flächen auf – das Aussehen des Scans mit vier Dreiecken statt Millionen.
# Aufruf: python3 baumbild.py <Ordner mit fir_tree_01.gltf> <Zielordner>   (erzeugt fir1.png … mit zwei Ansichten nebeneinander und maße.json)
import sys, json, os, numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
g = json.load(open(os.path.join(src, 'fir_tree_01.gltf'))); bin_ = np.memmap(os.path.join(src, g['buffers'][0]['uri']), dtype=np.uint8, mode='r')
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
def acc(i):
    a = g['accessors'][i]; bv = g['bufferViews'][a['bufferView']]; dt = np.dtype(CT[a['componentType']]); n = NC[a['type']]; off = bv.get('byteOffset', 0) + a.get('byteOffset', 0); st = bv.get('byteStride', 0)
    if st and st != dt.itemsize * n: return np.lib.stride_tricks.as_strided(np.frombuffer(bin_, dtype=dt, count=n, offset=off), shape=(a['count'], n), strides=(st, dt.itemsize)).copy()
    return np.frombuffer(bin_, dtype=dt, count=a['count'] * n, offset=off).reshape(a['count'], n)
def tex(mi):
    m = g['materials'][mi]; t = m.get('pbrMetallicRoughness', {}).get('baseColorTexture')
    if not t: return None
    im = Image.open(os.path.join(src, g['images'][g['textures'][t['index']]['source']]['uri'])); return np.asarray(im.convert('RGBA'), dtype=np.float32) / 255
TEX = {}; H = 1024; rng = np.random.default_rng(7); sizes = {}
for ti, node in enumerate(g['nodes']):
    if 'mesh' not in node: continue
    prims = g['meshes'][node['mesh']]['primitives']; P = [acc(p['attributes']['POSITION']) for p in prims]
    lo = np.min([p.min(0) for p in P], 0); hi = np.max([p.max(0) for p in P], 0); height = hi[1] - lo[1]; cx, cz = np.median(np.concatenate([p[::50, 0] for p in P])), np.median(np.concatenate([p[::50, 2] for p in P]))
    rad = max(hi[0] - cx, cx - lo[0], hi[2] - cz, cz - lo[2]); W = int(np.ceil(2 * rad / height * H / 2) * 2); px = H / height; sheet = np.zeros((H, W * 2, 4), np.float32)
    for vi, ang in enumerate([0.0, np.pi / 2]):
        right = np.array([np.cos(ang), 0, -np.sin(ang)]); fwd = np.array([np.sin(ang), 0, np.cos(ang)]); cols = []; xs = []; ys = []; ds = []
        for p, pos in zip(prims, P):
            mi = p['material']; idx = acc(p['indices']).reshape(-1, 3).astype(np.int64) if 'indices' in p else np.arange(len(pos)).reshape(-1, 3)
            uv = acc(p['attributes']['TEXCOORD_0']).astype(np.float32) if 'TEXCOORD_0' in p['attributes'] else None; nor = acc(p['attributes']['NORMAL']) if 'NORMAL' in p['attributes'] else None
            if mi not in TEX: TEX[mi] = tex(mi)
            T = TEX[mi]; mask = g['materials'][mi].get('alphaMode') in ('BLEND', 'MASK')
            for s in range(0, len(idx), 400000):
                I = idx[s:s + 400000]; A, B, C = pos[I[:, 0]] - [cx, lo[1], cz], pos[I[:, 1]] - [cx, lo[1], cz], pos[I[:, 2]] - [cx, lo[1], cz]
                sa = np.stack([A @ right, A[:, 1]], 1) * px; sb = np.stack([B @ right, B[:, 1]], 1) * px; sc = np.stack([C @ right, C[:, 1]], 1) * px
                area = 0.5 * np.abs((sb[:, 0] - sa[:, 0]) * (sc[:, 1] - sa[:, 1]) - (sc[:, 0] - sa[:, 0]) * (sb[:, 1] - sa[:, 1])); n = np.clip(np.ceil(area * 2.5), 1, 4000).astype(np.int64)
                rep = np.repeat(np.arange(len(I)), n); u, v = rng.random(len(rep)), rng.random(len(rep)); f = u + v > 1; u[f], v[f] = 1 - u[f], 1 - v[f]; w = 1 - u - v
                q = A[rep] * w[:, None] + B[rep] * u[:, None] + C[rep] * v[:, None]
                if T is not None and uv is not None:
                    t = uv[I[rep, 0]] * w[:, None] + uv[I[rep, 1]] * u[:, None] + uv[I[rep, 2]] * v[:, None]; tx = (np.mod(t[:, 0], 1) * (T.shape[1] - 1)).astype(np.int64); ty = (np.mod(t[:, 1], 1) * (T.shape[0] - 1)).astype(np.int64); c = T[ty, tx]
                else: c = np.tile(np.array([0.25, 0.2, 0.15, 1], np.float32), (len(rep), 1))
                if mask:
                    lum = c[:, :3].max(1); keep = (c[:, 3] > 0.5) if T.shape[2] == 4 and T[..., 3].min() < 0.9 else (lum > 0.06)  # ohne eigenen Alphakanal gilt Schwarz als durchsichtig
                    q, c, rep2 = q[keep], c[keep], rep[keep]
                else: rep2 = rep
                if nor is not None: nn = nor[I[rep2, 0]].astype(np.float32); sh = 0.62 + 0.38 * np.abs(nn @ np.array([0.35, 0.8, 0.48]))
                else: sh = np.ones(len(q), np.float32)
                r = np.hypot(q[:, 0], q[:, 2]); sh = sh * (0.72 + 0.28 * np.clip(r / (rad * 0.6), 0, 1))                       # im Inneren der Krone dunkler
                cols.append((c[:, :3] * sh[:, None]).astype(np.float32)); xs.append((q @ right * px + W / 2).astype(np.int32)); ys.append((H - 1 - q[:, 1] * px).astype(np.int32)); ds.append((q @ fwd).astype(np.float32))
        col = np.concatenate(cols); x = np.concatenate(xs); y = np.concatenate(ys); d = np.concatenate(ds); ok = (x >= 0) & (x < W) & (y >= 0) & (y < H); col, x, y, d = col[ok], x[ok], y[ok], d[ok]
        o = np.argsort(d); img = np.zeros((H, W, 4), np.float32); img[y[o], x[o], :3] = col[o]; img[y[o], x[o], 3] = 1                    # von hinten nach vorn: das Vorderste bleibt stehen
        sheet[:, vi * W:(vi + 1) * W] = img; print('Baum', ti + 1, 'Ansicht', vi, len(d), 'Punkte, Deckung %.0f%%' % (img[..., 3].mean() * 100), flush=True)
    # Farbe in die durchsichtigen Ränder ziehen, damit beim Verkleinern kein dunkler Saum entsteht
    a = sheet[..., 3:4]; mean = (sheet[..., :3] * a).sum((0, 1)) / max(1, a.sum()); sheet[..., :3] = sheet[..., :3] * a + mean * (1 - a)
    Image.fromarray((np.clip(sheet, 0, 1) * 255).astype(np.uint8), 'RGBA').save(os.path.join(out, 'fir%d.png' % (ti + 1))); sizes['fir%d' % (ti + 1)] = {'h': float(height), 'w': float(2 * rad), 'px': [W * 2, H]}
json.dump(sizes, open(os.path.join(out, 'masse.json'), 'w'), indent=1); print(sizes)
