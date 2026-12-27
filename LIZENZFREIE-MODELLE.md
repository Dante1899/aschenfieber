# Lizenzfreie Modelle für realistischere Grafik

Stand: 25.12.2026. Diese Liste nennt frei nutzbare 3D-Modelle, Texturen, Lichtumgebungen
und Bewegungsdaten, mit denen Aschenfieber deutlich realistischer aussehen kann als mit
den vollständig berechneten Modellen. Eingebaut sind inzwischen die Rocketbox-Figuren und die
sechs Waffen aus fc-weapons (siehe `web/assets/LIZENZEN.md`); alles Übrige ist noch offen.

## Wie gut ist das geprüft?

- **Selbst geprüft** (Lizenzdatei gelesen, Datei abrufbar): Microsoft Rocketbox,
  fc-weapons (Lizenz und Herkunftsliste), die HDRI-Pfade bei three.js und im Kubric-Speicher.
- **Nur über Suchtreffer geprüft**, weil die Seiten von hier aus nicht erreichbar sind:
  Poly Haven, ambientCG, Sketchfab, Quaternius, Adobe Mixamo, Fab.
  Vor einer Veröffentlichung bitte die Lizenzseite jeweils selbst öffnen.
- Bei den Waffen stammt die Lizenzangabe aus der Herkunftsliste des Sammel-Repos,
  nicht von den Sketchfab-Seiten der Urheber.

## Empfohlene Auswahl

| Zweck | Modell | Lizenz | Größe | Bezug |
|---|---|---|---|---|
| Zombie-Körper | Microsoft Rocketbox: `Medical_Male_01`, `Medical_Male_02`, `Medical_Female_01` und ein `Male_Adult_*`; für Koloss und Endgegner vergrößert | MIT (Hinweis muss in den Abspann) | je 0,55 MB FBX plus Texturen 2048² | https://github.com/microsoft/Microsoft-Rocketbox |
| Schlurfender Gang | Rocketbox-Animationen `walk_injured`, `walk_bruised`, `walk_drunk`, `idle_drunk` | MIT | klein | gleiches Repo, `Assets/Animations` |
| Angriff, Treffer, Tod | Quaternius Universal Animation Library 1 und 2 | CC0 | 13 + 9,7 MB | https://quaternius.itch.io (Handdownload) |
| Pistole | Poly Haven „Service Pistol“ | CC0 | 2,9 MB | https://polyhaven.com/a/service_pistol, fertig als GLB in https://github.com/zees-games/fc-weapons |
| Schrotflinte | Remington 870 von 8sianDude | CC BY 4.0 | 1,9 MB | fc-weapons, `pump_shotgun.glb` |
| Maschinenpistole | MP5 von Rotuma | CC BY 4.0 | 4,2 MB | fc-weapons, `smg.glb` |
| Sturmgewehr | AK-47 von Lamoot (oder „Classic M4“ von SpatialNeglect, CC BY 4.0) | CC0 | 2,9 MB | fc-weapons, `rifle.glb` / `carbine.glb` |
| Revolver | „.666 Cal Revolver“ von Mateusz Woliński, wirkt überzeichnet | CC BY 4.0 | 2,3 MB | fc-weapons, `revolver.glb` |
| Messer | Kampfmesser aus fc-weapons | laut Repo CC0 | 7,5 MB, verkleinern | fc-weapons, `combat_knife.glb` |
| Hände und Arme | aus Rocketbox `Military_Male_03` ausschneiden (Handschuhe, drei Fingerglieder) | MIT | etwa 0,65 MB | Rocketbox |
| Einrichtung | Poly Haven: `Barrel_01`, `old_military_crate`, `modular_industrial_pipes_01`, `worn_metal_rack`, `drawer_cabinet`, `mounted_fluorescent_lights`, `wheelchair_01`, `dead_tree_trunk`, `boulder_01` | CC0 | 1.000–40.000 Dreiecke | https://polyhaven.com/models (Handdownload) |
| Oberflächen | ambientCG: Putz und `Tiles074` (Sanatorium), `Bricks059`, `Concrete034` (Kanal), `Metal032`, `Metal009` (Labor), `Ground054`, `Rock030` (Wald) | CC0 | 1K-JPG | https://ambientcg.com (Handdownload) |
| Lichtumgebung innen | Poly Haven `hospital_room` | CC0 | 14,6 MB (4K), auf 1K verkleinern | https://polyhaven.com/a/hospital_room |
| Lichtumgebung Wald | Poly Haven `moonless_golf` | CC0 | 1,7 MB (1K) | liegt bei three.js r170 unter `examples/textures/equirectangular` |

## Was man wissen muss

- **Kein fertiger realistischer Zombie unter CC0 gefunden.** Die Rocketbox-Figuren sind
  normale Menschen in Klinikkleidung. Blässe, Wunden und Blut müssen in die Texturen
  gemalt oder im Shader ergänzt werden.
- **Rocketbox-Figuren sind Spielqualität, keine Fotoscans.** Sie sind klar realistischer
  als die jetzigen Körper, aber kein Kinobild.
- **CC BY 4.0** verlangt je Modell eine Namensnennung im Abspann: Titel, Urheber, Link,
  Lizenz und was geändert wurde.
- **Kein Hospitalbett, keine Liege und kein Spind** bei Poly Haven gefunden. Für eine Liege
  gibt es bei Sketchfab „Stretcher“ unter CC BY (nicht selbst geprüft).
- **Handyfähigkeit:** Zombies höchstens 15.000–20.000 Dreiecke mit 1K-Texturen, Waffen 1K,
  Einrichtung 512–1K, Lichtumgebung 1K. Die Dateien oben müssen dafür verkleinert werden.
- **Paketgröße:** Mit diesen Modellen wächst das Spiel von unter 1 MB auf grob 30–60 MB.

## Besser meiden

- **Adobe Mixamo:** für Spiele kostenlos nutzbar, aber die Rohdateien dürfen nicht
  weitergegeben werden. Bei einer Webversion sind die Dateien abrufbar; das ist eine Grauzone.
- **Fab / Quixel Megascans, Unity Asset Store, CGTrader-Gratisdateien:** im Spiel nutzbar,
  aber keine Weitergabe als Datei; teils an eine Engine gebunden.
- **Bandai-Namco-Bewegungsdaten:** CC BY-NC, also nicht kommerziell.
- **Sketchfab „Free Standard“:** ist keine Creative-Commons-Lizenz.

## Tonaufnahmen

Seit der Ton-Überarbeitung nutzt das Spiel echte Aufnahmen für Schüsse, Explosionen, Stimmen, Schritte, Einschläge, Türen,
Tiere, Regen und Wind – alle gemeinfrei oder CC0 (Wikimedia Commons/PDsounds.org, Kenney, OpenGameArt, Freesound).
Die vollständige Liste mit Quelle je Klang steht in `web/assets/LIZENZEN.md`, das Bauskript in `tools/sndpack.py`.
Nicht verwendet wurden Aufnahmen unter CC BY-SA oder mit Einschränkung auf nichtkommerzielle Nutzung.

## Stand nach der Runde „Klang und Spiegelungen“

- **Schusswaffen:** „The Free Firearm Sound Library“ (Ylmir, OpenGameArt, CC0) – echte Waffen, nah und entfernt aufgenommen. Eingebaut.
- **Musik:** Kevin MacLeod, incompetech.com (CC BY 4.0, Namensnennung Pflicht). Sechs Stücke eingebaut, Zuschnitt mit `tools/musik.py`.
- **Gescannte Gegenstände und Bäume:** Poly Haven (CC0). 13 Modelle und drei Tannen eingebaut (`tools/polyhaven.mjs`, `tools/baumbild.py`).

## Bewegungsdaten für die Figuren (geprüft, noch nicht eingebaut)

- **Microsoft Rocketbox, Ordner `Assets/Animations`** (MIT wie die Figuren): 471 Bewegungen als FBX auf genau dem Skelett
  unserer Figuren – kein Umrechnen nötig. Brauchbar für Befallene: `walk_drunk`, `walk_bruised`, `walk_injured`, `run_injured`,
  `idle_drunk`, Husten, Anlaufen/Anhalten, Drehungen. Es fehlen: Stürzen, Sterben, Aufstehen, Kriechen, Angriff.
  Abruf einzeln über raw.githubusercontent.com, Umwandlung mit dem vorhandenen FBX2glTF (ein Gang rund 100–180 KB).
- **CMU Motion Capture Database** (BVH-Umsetzung von B. Hahne, frei auch für kommerzielle Nutzung): echte Aufnahmen von
  Zombie-Gang (104_41–43, 120_22), Torkeln, Hinken, Stürzen (90_16, 90_18), Aufstehen (140_01–09), Kriechen (111_03), Greifen.
  Anderes Skelett – muss umgerechnet werden (mittlerer bis hoher Aufwand).
- **Quaternius Universal Animation Library** (CC0): Zombie-Gang, Treffer, Tod, Schläge; von Hand animiert, anderes Skelett.
- Nicht geeignet: Ubisoft LAFAN1 (CC BY-NC-ND), Mixamo (Adobe-Bedingungen).
