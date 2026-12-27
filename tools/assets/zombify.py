#!/usr/bin/env python3
"""Macht aus den Texturen einer Rocketbox-Figur die eines Untoten: fahle, fleckige Haut, dunkle Augenhöhlen,
trübe Augen, Blut um den Mund, Schmutz und Blut auf der Kleidung. Aufruf:
  zombify.py <kind> <in.tga> <out.webp> <size> <seed> [key=value ...]
kind: head | body | opacity | normal | plain"""
import sys
import numpy as np
from PIL import Image, ImageFilter

def fbm(size, rng, base=4, octs=5):
    out = np.zeros((size, size), np.float32); amp, tot, f = 1.0, 0.0, base
    for _ in range(octs):
        a = (rng.random((f, f)) * 255).astype(np.uint8)
        out += np.asarray(Image.fromarray(a).resize((size, size), Image.BICUBIC), np.float32) / 255 * amp
        tot += amp; amp *= 0.5; f *= 2
    return out / tot

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def mix(a, b, k):
    return a + (b - a) * k[..., None]

def skin_mask(c):
    r, g, b = c[..., 0], c[..., 1], c[..., 2]; mx = c.max(2); mn = c.min(2); s = (mx - mn) / (mx + 1e-4)
    hue = (g - b) / (r - b + 1e-4)  # 0 = rot, 1 = gelb
    m = smooth(0.1, 0.2, s) * smooth(0.78, 0.64, s) * smooth(0.16, 0.3, mx) * smooth(0.2, 0.32, hue) * smooth(0.85, 0.7, hue) * (r > g) * (g > b)
    im = Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.5))
    return np.asarray(im, np.float32) / 255

def gauss(X, Y, cx, cy, sx, sy):
    return np.exp(-(((X - cx) / sx) ** 2 + ((Y - cy) / sy) ** 2))

def main():
    kind, src, dst, size, seed = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
    opt = dict(a.split('=', 1) for a in sys.argv[6:])
    f = lambda k, d: float(opt.get(k, d))
    im = Image.open(src)
    if kind == 'normal' or kind == 'plain':
        im.convert('RGB').resize((size, size), Image.LANCZOS).save(dst, 'WEBP', quality=88 if kind == 'normal' else 82, method=6); return
    alpha = im.getchannel('A').resize((size, size), Image.LANCZOS) if im.mode == 'RGBA' else None
    c = np.asarray(im.convert('RGB').resize((size, size), Image.LANCZOS), np.float32) / 255
    rng = np.random.default_rng(seed)
    Y, X = np.mgrid[0:size, 0:size].astype(np.float32) / size
    luma = c @ np.array([0.3, 0.59, 0.11], np.float32)
    tint = np.array([f('tr', 0.8), f('tg', 0.86), f('tb', 0.76)], np.float32)
    if kind in ('head', 'body'):
        m = skin_mask(c) * f('pale', 0.78)
        c = mix(c, luma[..., None] * tint * 1.04, m)                                   # fahle Haut
        n1, n2, n3 = fbm(size, rng, 5), fbm(size, rng, 7), fbm(size, rng, 9, 4)
        c = mix(c, c * np.array([0.62, 0.5, 0.64], np.float32), smooth(0.42, 0.78, n1) * 0.55 * m)   # Totenflecken, weich auslaufend
        c = mix(c, c * np.array([0.74, 0.84, 0.58], np.float32), smooth(0.45, 0.8, n2) * 0.45 * m)   # grünliche Fäulnis
        fine = fbm(size, rng, 48, 3)
        c = mix(c, np.array([0.13, 0.035, 0.035], np.float32) + c * 0.25, smooth(0.6, 0.72, n3 * 0.6 + fine * 0.4) * 0.85 * (m > 0.3))  # Schorf: klein und ausgefranst
        veins = np.abs(fbm(size, rng, 14, 3) - 0.5); c = mix(c, c * np.array([0.55, 0.5, 0.72], np.float32), smooth(0.022, 0.004, veins) * 0.45 * m)  # durchscheinende Adern
    if kind == 'head':
        for ex in (f('eyeL', 0.43), f('eyeR', 0.57)):                                    # eingesunkene Augenhöhlen
            d = gauss(X, Y, ex, f('eyeY', 0.277), 0.038, 0.027)
            c = mix(c, c * np.array([0.34, 0.22, 0.3], np.float32), np.clip(d * 0.95, 0, 1))
        my = f('mouthY', 0.405)                                                          # Blut um Mund, Kinn und Hals
        nb = fbm(size, rng, 12, 4); nf = fbm(size, rng, 60, 3)
        ns = np.asarray(Image.fromarray((rng.random((6, 90)) * 255).astype(np.uint8)).resize((size, size), Image.BICUBIC), np.float32) / 255  # senkrechte Rinnsale
        bl = gauss(X, Y, 0.5, my + 0.012, 0.034, 0.02) * 1.25 + gauss(X, Y, 0.5, my + 0.075, 0.04, 0.07) * smooth(0.45, 0.75, ns) * 1.5
        bl = smooth(0.38, 0.7, bl * (0.35 + nb * 0.9 + nf * 0.5))
        c = mix(c, np.array([0.27, 0.012, 0.016], np.float32) * (0.5 + 1.0 * luma[..., None]), bl * 0.88)
        ex, ey, er = f('ballX', 0.262), f('ballY', 0.935), f('ballR', 0.058)               # trübe Augäpfel
        d = np.hypot(X - ex, Y - ey) / er
        milky = np.array([0.74, 0.76, 0.7], np.float32)
        c = mix(c, milky * (0.75 + 0.35 * luma[..., None]), (d < 1) * 0.82)
        c = mix(c, np.array([0.55, 0.1, 0.08], np.float32), smooth(0.62, 1.0, d) * (d < 1.05) * smooth(0.45, 0.6, fbm(size, rng, 40, 2)) * 0.7)
    if kind == 'body':
        cloth = 1 - np.clip(skin_mask(c) * 2, 0, 1)
        c = mix(c, c * np.array([f('cr', 1), f('cg', 1), f('cb', 1)], np.float32), cloth)   # Stoff einfärben
        nd, ns, nw = fbm(size, rng, 6), fbm(size, rng, 8, 4), fbm(size, rng, 3, 3)
        c = mix(c, c * np.array([0.5, 0.44, 0.34], np.float32), smooth(0.4, 0.72, nd) * 0.75 * cloth * f('dirt', 1))   # Dreck
        c *= (0.78 + 0.22 * smooth(0.3, 0.7, nw))[..., None]
        stain = np.array([f('sr', 0.26), f('sg', 0.012), f('sb', 0.015)], np.float32)
        b1 = smooth(0.655, 0.69, ns) * f('blood', 1); b2 = smooth(0.6, 0.72, nd * 0.5 + ns * 0.5) * 0.55 * f('blood', 1)
        c = mix(c, stain * (0.6 + 0.4 * luma[..., None]), np.clip(b1 + b2, 0, 1) * 0.92)     # Blut (oder Säure)
    out = Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8))
    if alpha is not None: out.putalpha(alpha)
    out.save(dst, 'WEBP', quality=84, method=6)

main()
