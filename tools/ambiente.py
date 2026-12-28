#!/usr/bin/env python3
"""Umgebungsaufnahmen (Freesound, CC0) zu nahtlosen Schleifen aufbereiten -> web/assets/mus/amb_*.mp3

Aufruf: python3 -I tools/ambiente.py <Ordner mit den geladenen Aufnahmen NUMMER.mp3> [weitere Ordner]
Je Aufnahme: Ausschnitt wählen, Ende in den Anfang überblenden, im Pegel angleichen. Vor und hinter der Schleife liegt
ein kurzer Vor- und Nachlauf mit demselben Klang; das Spiel wiederholt nur das Stück dazwischen (siehe AMB in audio.js),
so bleibt die Schleife auch dann ohne Lücke, wenn der MP3-Decoder am Anfang etwas Stille einfügt.
"""
import os, subprocess, sys
import numpy as np
SR, PRE, FADE = 44100, 0.5, 4.0
# Name im Spiel: (Freesound-Nummer, Beginn in s, Länge der Schleife in s, Pegel in dB, Tiefensperre in Hz)
CLIPS = {'amb_city': ('635920', 4, 44, -31, 90), 'amb_san': ('451924', 5, 36, -34, 35), 'amb_lab': ('349688', 5, 32, -35, 35),
         'amb_sewer': ('870748', 6, 48, -33, 60), 'amb_forest': ('699141', 5, 44, -34, 90),
         'amb_dusk': ('625405', 2, 27, -33, 90), 'amb_night': ('841087', 5, 48, -34, 60)}
# Einzelne Ereignisse in der Ferne: (Freesound-Nummer, Länge in s) – genommen wird der lauteste Ausschnitt dieser Länge
EVENTS = {'ev_siren': ('451068', 10.5), 'ev_gust1': ('146932', 7.2), 'ev_gust2': ('555246', 9.5), 'ev_boom1': ('784660', 8.5), 'ev_boom2': ('275196', 9.5),
          'ev_thunder': ('581124', 7.8), 'ev_glass': ('333988', 9.0), 'ev_dog1': ('849570', 8.0), 'ev_dog2': ('54545', 9.0)}
dirs, out = sys.argv[1:], os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'assets', 'mus')
def find(num):
    for d in dirs:
        f = os.path.join(d, num + '.mp3')
        if os.path.exists(f): return f
    return None
for name, (num, length) in EVENTS.items():
    f = find(num)
    if not f: print(f'{name:11s} Nr. {num} fehlt – ausgelassen'); continue
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-af', 'highpass=f=40', '-f', 's16le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    a = np.frombuffer(raw, dtype=np.int16).astype(np.float32).reshape(-1, 2) / 32768; n = min(len(a), int(length * SR))
    e = np.cumsum(np.concatenate([[0], (a ** 2).sum(axis=1)])); i0 = int(np.argmax(e[n:] - e[:-n])) if len(a) > n else 0  # lautester Ausschnitt
    i0 = max(0, i0 - int(0.4 * SR)) if i0 + n < len(a) else i0; b = a[i0:i0 + n].copy(); fi, fo = int(0.08 * SR), int(min(1.2, length * 0.2) * SR)
    b[:fi] *= np.linspace(0, 1, fi, dtype=np.float32)[:, None]; b[-fo:] *= np.linspace(1, 0, fo, dtype=np.float32)[:, None]; b *= 0.7 / max(1e-6, float(np.abs(b).max()))
    dst = os.path.join(out, name + '.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ac', '2', '-ar', str(SR), '-i', '-', '-c:a', 'libmp3lame', '-b:a', '80k', dst], input=(np.clip(b, -1, 1) * 32767).astype(np.int16).tobytes(), check=True)
    print(f'{name:11s} Nr. {num}  ab {i0 / SR:.1f} s, {n / SR:.1f} s  Pegel {20 * np.log10(max(np.sqrt(np.mean(b ** 2)), 1e-9)):.1f} dB  {os.path.getsize(dst) // 1024} KB')
for name, (num, start, length, level, hp) in CLIPS.items():
    src = find(num)
    if not src: print(f'{name:11s} Nr. {num} fehlt – ausgelassen'); continue
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-af', f'highpass=f={hp}', '-f', 's16le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    a = np.frombuffer(raw, dtype=np.int16).astype(np.float32).reshape(-1, 2) / 32768
    n, x, s0 = int(length * SR), int(FADE * SR), int(start * SR)
    if len(a) < s0 + n + x: raise SystemExit(f'{name}: Aufnahme zu kurz ({len(a) / SR:.1f} s)')
    body = a[s0:s0 + n].copy(); tail = a[s0 + n:s0 + n + x]; u = np.linspace(0, 1, x, dtype=np.float32)[:, None]
    body[:x] = tail * np.cos(u * np.pi / 2) + body[:x] * np.sin(u * np.pi / 2)  # gleiche Leistung über die Blende
    rms = float(np.sqrt(np.mean(body ** 2))); body *= 10 ** (level / 20) / max(rms, 1e-6); peak = float(np.abs(body).max())
    if peak > 0.9: body *= 0.9 / peak
    p = int(PRE * SR); full = np.concatenate([body[-p:], body, body[:p]])
    dst = os.path.join(out, name + '.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ac', '2', '-ar', str(SR), '-i', '-', '-c:a', 'libmp3lame', '-b:a', '96k', dst], input=(np.clip(full, -1, 1) * 32767).astype(np.int16).tobytes(), check=True)
    print(f'{name:11s} Nr. {num}  Schleife {length} s  Pegel {20 * np.log10(max(np.sqrt(np.mean(body ** 2)), 1e-9)):.1f} dB  Spitze {20 * np.log10(max(np.abs(body).max(), 1e-9)):.1f} dB  {os.path.getsize(dst) // 1024} KB')
