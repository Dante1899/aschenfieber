# Aschenfieber – Fassung für die Godot-Engine (Vorschau)

Dieser Ordner ist ein **eigener, getrennter Zweig der Entwicklung**. Das Original (Ordner `web/`, `apple/`,
`windows/`) bleibt unverändert spielbar; hier entsteht daneben eine Fassung auf einer echten Spiele-Engine.

**Stand:** begehbare Vorschau des ersten Kapitels (Schlossplatz bei Tag). Noch **kein** Spiel: keine Gegner,
keine Waffen, kein Ton. Es geht um den Vergleich der Bildqualität.

![Vergleich: Original und Godot-Vorschau](bilder/vergleich.jpg)

Oben links das Original, daneben derselbe Standpunkt in Godot. Ehrliche Einordnung: Die Inhalte (Gebäude, Bäume,
Texturen) sind dieselben, deshalb sieht das Bild ähnlich aus. Neu sind echte weiche Schatten über den ganzen Platz,
indirektes Licht und Dunst mit Lichtstreuung. Der eigentliche Gewinn kommt erst mit Inhalten, die das Original
technisch nicht tragen kann: ausmodellierte Bäume, vier Mal so feine Texturen, viele Lichter mit Schatten, Innenräume
mit zurückgeworfenem Licht.

## Was ist Godot?

Godot ist eine freie, quelloffene Spiele-Engine (MIT-Lizenz, keine Gebühren, keine Umsatzbeteiligung). Sie rechnet
das Bild direkt auf der Grafikkarte des Geräts (Metal auf dem Mac, Direct3D/Vulkan unter Windows) statt in einer
eingebetteten Browser-Ansicht und bringt mit, was dem Original fehlt: indirektes Licht in Echtzeit (Licht, das von
Wänden und Boden zurückgeworfen wird), Lichtstrahlen im Dunst, Spiegelungen im Bildraum, weiche Schatten mit
mehreren Stufen, zeitliche Kantenglättung und eine Physik- und Animationsumgebung.

## Starten

1. Godot **4.6 oder neuer** laden: https://godotengine.org/download (Standardfassung, nicht „.NET“).
2. Das Projekt holen – am einfachsten als fertiges Paket (39 MB), entpacken genügt:
   https://github.com/henryupmeyer-cloud/aschenfieber/raw/claude/aschenfieber-godot/downloads/Aschenfieber-Godot-Vorschau.zip
   (Wer stattdessen das Repository klont, braucht `git lfs`, sonst fehlt die Kapiteldatei.)
3. Godot öffnen → **Importieren** → die Datei `godot/project.godot` wählen → **Importieren & Bearbeiten**.
   Der erste Import dauert einige Minuten (Texturen werden umgerechnet).
4. **F5** startet die Vorschau (auf dem Mac: ⌘B).

Im Browser lässt sich diese Fassung nicht sinnvoll testen: Godot kann dort nur seinen einfachen Bildrechner nutzen, ohne
indirektes Licht, Dunst und Spiegelungen – also genau ohne das, worum es hier geht.

| Taste | Wirkung |
| --- | --- |
| W A S D | gehen |
| Maus | umsehen |
| Leertaste | springen |
| Umschalt | rennen |
| F1 | Bildrate anzeigen |
| Esc | Maus freigeben |
| F8 | beenden |

## Woher kommt die Welt?

`tools/godot-export.mjs` startet das Original in einem unsichtbaren Browser, lässt es das Kapitel bauen und schreibt
Geometrie, Materialien und Texturen als `level/kapitel0.glb` sowie die Spieldaten (Karte, Start, Licht) als
`level/kapitel0.json`. So bleibt eine Quelle für beide Fassungen:

```
node tools/godot-export.mjs 0 godot/level day
```

## Geprüft und nicht geprüft

- Geprüft: Import und Bildberechnung mit Godot 4.6.2 unter Linux mit einem Software-Grafiktreiber (langsam, aber
  dieselben Bilder). Daraus stammen die Vergleichsbilder.
- **Nicht** geprüft: Lauf auf einem Mac, unter Windows oder auf iPhone/iPad; Bildrate auf echter Grafikkarte.

## Lizenzen

Godot Engine: MIT. Himmelsaufnahme `sky/sky_day_4k.hdr`: „Kloofendal 48d Partly Cloudy (Pure Sky)“ von Poly Haven,
CC0. Alle übrigen Inhalte wie im Original, siehe `web/assets/LIZENZEN.md`.
