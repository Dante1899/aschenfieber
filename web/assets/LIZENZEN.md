# Quellen und Lizenzen der Modelle und Oberflächen

Diese Datei gehört zu den Dateien in `web/assets/` (im App-Paket: `Game/`). Sie muss mit dem
Spiel weitergegeben werden: Die MIT-Lizenz verlangt den Abdruck des Lizenztextes, CC BY 4.0 die
Nennung von Urheber, Quelle, Lizenz und Änderungen. Dieselben Angaben stehen im Spiel unter
Hauptmenü → „Quellen und Lizenzen“.

Stand der Prüfung: Die Lizenzdatei von Microsoft Rocketbox und die Lizenz- und Herkunftsliste der
Sammlung fc-weapons wurden gelesen. Die Seiten der einzelnen Urheber (Sketchfab, Poly Haven) waren
von der Entwicklungsumgebung aus nicht erreichbar; die Angaben zu den Waffen stammen deshalb aus der
Herkunftsliste der Sammlung. Vor einer Veröffentlichung im App Store bitte dort selbst nachsehen.

## Figuren

| Datei | Vorlage | Urheber | Lizenz |
|---|---|---|---|
| `scrubs.glb` | Microsoft Rocketbox, `Professions/Medical_Male_04` | Microsoft | MIT |
| `doctor.glb` | Microsoft Rocketbox, `Professions/Medical_Male_01` | Microsoft | MIT |
| `nurse.glb` | Microsoft Rocketbox, `Professions/Medical_Female_01` | Microsoft | MIT |
| `patient.glb` | Microsoft Rocketbox, `Adults/Male_Adult_16` | Microsoft | MIT |
| `runner.glb` | Microsoft Rocketbox, `Professions/Sports_Male_01` | Microsoft | MIT |
| `spitter.glb` | Microsoft Rocketbox, `Professions/Medical_Male_03` | Microsoft | MIT |
| `brute.glb` | Microsoft Rocketbox, `Professions/Wood_Male_01` | Microsoft | MIT |
| `hero.glb` | Microsoft Rocketbox, `Professions/Military_Male_01` (Spielfigur der Schulteransicht) | Microsoft | MIT |

Quelle: https://github.com/microsoft/Microsoft-Rocketbox

Änderungen: von FBX nach glTF gewandelt, Texturen verkleinert und zu Untoten umgemalt (fahle Haut,
Totenflecken, Adern, Wunden, Blut, trübe Augen, verschmutzte Kleidung), einzelne Teile weggelassen
(Mundschutz, Haube). Die Spielfigur `hero.glb` ist nicht umgemalt, ihre Texturen sind nur verkleinert.
Gang, Lauf und Stand der Gegner stammen aus Bewegungsaufnahmen derselben Sammlung (Ordner `Assets/Animations`, ebenfalls
MIT): `m_walk_bruised`, `m_walk_drunk`, `m_walk_slow_01`, `m_walk_neutral`, `m_run_injured`, `m_run_neutral`,
`m_idle_drunk_01`, `m_idle_drunk_02`, `f_walk_injured`, `f_walk_bruised`, `f_walk_drunk`, `f_run_injured`, `f_idle_drunk_01`.
`tools/mocap.mjs` rechnet sie auf das Gerüst des Spiels um, schließt sie zur Schleife und legt sie als `web/js/mocap.js` ab.
Zombie-, Mumien- und Hinkgänge, Schläge der Unbewaffneten, das Stolpern tödlich Getroffener und ein Sturz nach hinten stammen aus der
CMU Graphics Lab Motion Capture Database (http://mocap.cs.cmu.edu), in der BVH-Fassung von Bruce Hahne (cgspeed.com), geladen aus
https://github.com/una-dinosauria/cmu-mocap. Nutzungsbedingung laut Quelle: „This data is free for use in research and commercial
projects worldwide.“ Erbetener Hinweis: The data used in this project was obtained from mocap.cs.cmu.edu. The database was created
with funding from NSF EIA-0196217. Verwendet: 104_41, 20_08, 91_05, 104_03, 77_19 (Gänge), 76_01, 76_05 (Schläge), 22_12 (Stolpern),
90_18 (Sturz). Die übrigen Todesarten, Trefferreaktionen und das Kriechen berechnet weiterhin das Spiel.

## Waffen

Alle Waffendateien stammen aus der Sammlung **fc-weapons** (https://github.com/zees-games/fc-weapons,
MIT-Lizenz, Copyright (c) 2026 Christian Deacon), die die Modelle bereits einheitlich ausgerichtet,
skaliert, in bewegliche Teile zerlegt und mit Visieren versehen hat. Für das Spiel wurden zusätzlich
die Texturen auf 1024 Pixel verkleinert und in WebP gewandelt sowie Leuchttexturen entfernt.

| Datei | Im Spiel | Vorlage | Urheber | Lizenz | Quelle |
|---|---|---|---|---|---|
| `w_pistol.glb` | Pistole P9 | „Service Pistol“ | Mateusz Sadek (Poly Haven) | CC0 1.0 | https://polyhaven.com/a/service_pistol |
| `w_shotgun.glb` | Vorderschaftflinte M12 | „Remington 870 Police Magnum 12 Gauge Shotgun“ | 8sianDude | CC BY 4.0 | https://sketchfab.com/3d-models/remington-870-police-magnum-12-gauge-shotgun-eea11de7e9d24b6683962b8388c319eb |
| `w_smg.glb` | Maschinenpistole MP-K | „MP5 Submachine Gun“ | Rotuma | CC BY 4.0 | https://sketchfab.com/3d-models/mp5-submachine-gun-a73b61932a0e4eecb5db5c63c158aa24 |
| `w_rifle.glb` | Sturmgewehr STG-5 | „Classic M4“ | SpatialNeglect | CC BY 4.0 | https://sketchfab.com/3d-models/classic-m4-31a6d8c46eae4750bcf3458dee2d4b45 |
| `w_magnum.glb` | Revolver | „Monster Hunter's .666 Cal Revolver“ | Mateusz Woliński | CC BY 4.0 | https://sketchfab.com/3d-models/monster-hunters-666-cal-revolver-7c374cf2cf0a434eb6428bef6a6b495b |
| `w_knife.glb` | Kampfmesser | `combat_knife` | TMC (fc-weapons, eigene Arbeit) | CC0 1.0 | https://github.com/zees-games/fc-weapons |

Änderungen laut Herkunftsliste der Sammlung (gekürzt): Schrotflinte – lose Patronen entfernt,
Vorderschaft abgetrennt, Visier ergänzt, Schaft als Nussbaum umgefärbt, Kanten abgenutzt.
Maschinenpistole – in Gehäuse, Magazin und Verschluss zerlegt, Kanten abgenutzt. Sturmgewehr – Optik
und Riemen entfernt, schwarz umgefärbt, Visier ergänzt, zerlegt. Revolver – Rosenkranz entfernt,
Trommel und Hahn abgetrennt, Kanten abgenutzt. Im Spiel wird der Revolver um 12 % vergrößert und das
Magazin der Maschinenpistole abgedunkelt.

CC BY 4.0: https://creativecommons.org/licenses/by/4.0/ – CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/

## Oberflächen und Himmel (Ordner `tex/`)

Alle Fotomaterialien und beide Himmelsaufnahmen stammen von Poly Haven (polyhaven.com) und stehen unter
**CC0 1.0** (gemeinfrei; keine Namensnennung nötig – die Quellen sind hier trotzdem aufgeführt).
Änderungen: auf 1024 bzw. 512 Pixel verkleinert und als JPG gespeichert, einzelne Farben angepasst
(Sandstein zum roten Mainsandstein umgefärbt, Rasen grüner, Wandblech aufgehellt, Laborboden entsättigt,
Holz abgedunkelt); die Himmel sind auf den oberen Bildteil beschnitten und für die Anzeige in den
gewöhnlichen Helligkeitsumfang umgerechnet.

| Datei im Spiel | Vorlage bei Poly Haven |
| --- | --- |
| `sandstone_*` | old_sandstone_02 |
| `cobble_*` | cobblestone_floor_08 |
| `plaster_*` | painted_plaster_wall |
| `rooftile_*` | clay_roof_tiles_03 |
| `slate_*` | roof_slates_03 |
| `planks_*` | weathered_planks |
| `platanus_*` | bark_platanus |
| `lawn_*` | leafy_grass |
| `iplaster_*` | grey_plaster |
| `tiles_*` | floor_tiles_06 |
| `ceiling_*` | ceiling_interior |
| `brick_*` | brick_wall_001 |
| `concrete_*` | dirty_concrete |
| `panel_*` | metal_plate_02 |
| `labfloor_*` | anti_slip_concrete |
| `labceil_*` | concrete_wall_008 |
| `ground_*` | forest_ground_04 |
| `rock_*` | rock_wall_10 |
| `stone_*` | stone_brick_wall_001 |
| `asphalt_*` | asphalt_02 |
| `gravel_*` | gravel_floor_02 |
| `sheet_*` | box_profile_metal_sheet (Farbbild auf neutrales Hellgrau gesetzt, damit jede Halle ihren eigenen Farbton bekommt) |
| `shutter_*` | painted_metal_shutter |
| `wood_*` | wood_table_large |
| `rust_*` | rust_coarse_01 |
| `bark_*` | bark_brown_02 |
| `sky_day` | kloofendal_48d_partly_cloudy_puresky |
| `sky_dusk` | belfast_sunset_puresky |

`_d` = Farbe, `_n` = Normalen, `_r` = Rauheit; `_d2` und `_n2` = dieselben Karten in 2048 Pixeln (für `sandstone`,
`cobble`, `plaster`, `iplaster`, `brick`, `concrete`, `tiles`, `ground`); `_h` = Höhenkarte aus der Displacement-Karte
derselben Vorlage, auf volle Spanne gestreckt (für `sandstone`, `cobble`, `brick`, `stone`, `rock`).

## Flammen, Explosionen und Rauch (Dateien `tex/fx_*.jpg`)

Bildfolgen aus Feuer- und Rauchsimulationen, von Unity Technologies unter **CC0 1.0** veröffentlicht („Free VFX Image Sequences &
Flipbooks“, https://unity.com/blog/engine-platform/free-vfx-image-sequences-flipbooks). Bezogen aus der öffentlichen
Sammlung https://github.com/ezEngine/content (Ordner `ParticleFX/Unity`), deren Begleitdatei dieselbe Lizenz und Quelle
nennt; die Seite von Unity selbst war aus der Bauumgebung nicht abrufbar.

| Datei | Vorlage | Bearbeitung |
|---|---|---|
| `fx_flame.jpg` | Flame03-hollow_16x4 (80 Bilder in 16 × 5) | neu als JPG gespeichert |
| `fx_flame2.jpg` | SmallFlame01_16x4 (64 Bilder in 16 × 4) | Deckkraft in die Farbe eingerechnet, als JPG gespeichert |
| `fx_boom.jpg` | Explosion02HD_5x5 (25 Bilder) | auf 1280 Pixel verkleinert; links Farbe, rechts Deckkraft |
| `fx_smoke.jpg` | WispySmoke03_8x8 (64 Bilder) | Helligkeit und Deckkraft auf volle Spanne gestreckt; links Helligkeit, rechts Deckkraft |

## MIT-Lizenz (Microsoft Rocketbox)

```
MIT License

Copyright (c) 2020 Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## MIT-Lizenz (fc-weapons)

```
MIT License

Copyright (c) 2026 Christian Deacon

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Gebäude am Schlossplatz (Kapitel 1)

Grundrisse, Wandhöhen und Dachformen der Bebauung rund um das Schloss Johannisburg stammen aus dem amtlichen
3D-Gebäudemodell (LoD2) der Bayerischen Vermessungsverwaltung, Kacheln 510_5536, 510_5534, 508_5536 und 508_5534.

- Quelle: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de
- Lizenz: Creative Commons Namensnennung 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/deed.de
- Änderungen: Ausschnitt gewählt, gedreht und auf eine ebene Fläche gesetzt, Wandflächen in Fensterachsen geteilt.
  Fenster, Türen, Läden, Farben und Materialien sind frei gestaltet und nicht Teil der amtlichen Daten.
  Das Schloss selbst ist ein eigenes Modell. Die Umsetzung steht in `tools/geodaten.py`, das Ergebnis in `web/js/citygeo.js`.

## Werksgelände in Laufach (Kapitel 6)

Grundrisse, Wandhöhen und Dachformen der Werkshallen und der Bebauung ringsum stammen aus dem amtlichen
3D-Gebäudemodell (LoD2) der Bayerischen Vermessungsverwaltung, Kacheln 520_5540 und 520_5538. Die Bodenarten
(Asphalt, Beton, Schotter, Gras), der Lauf des Bachs, die Dachfarben und die Standorte der Bäume sind aus den amtlichen
Luftbildern (Digitales Orthophoto DOP20, Kacheln 32520_5540 und 32520_5539) abgeleitet. Die Luftbilder selbst sind im
Spiel nicht enthalten.

- Quelle: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de
- Lizenz: Creative Commons Namensnennung 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/deed.de
- Änderungen: Ausschnitt gewählt und auf eine ebene Fläche gesetzt; Bodenarten und Dachfarben je Feld bzw. Dachfläche
  gemittelt. Fassaden (Trapezblech, Ziegel, Lichtbänder, Rolltore, Türen), Hof-Inventar, Kranbahn, Zäune und Fahrbahn
  sind frei gestaltet und nicht Teil der amtlichen Daten. Die Umsetzung steht in `tools/laufach.py`, das Ergebnis in
  `web/js/laufachgeo.js`.
- Der Ort ist echt, die Handlung frei erfunden. Im Spiel kommen weder Firmenname noch Firmenzeichen vor.

## Tonaufnahmen (Datei `snd.pack`)

Schüsse, Explosionen, Stimmen der Befallenen, Schritte, Einschläge, Türen, Tiere, Regen und Wind sind echte Aufnahmen.
Alle sind gemeinfrei oder stehen unter CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/deed.de); eine Namensnennung
ist nicht vorgeschrieben, sie steht hier trotzdem. Die Begleitmusik steht im nächsten Abschnitt; für sie ist die Namensnennung Pflicht.

- Wikimedia Commons: Die Dateiseiten wurden gelesen. Die Aufnahmen von PDsounds.org tragen dort den Vermerk „PD-author“
  (vom Urheber in die Gemeinfreiheit entlassen), die drei Explosionen den Vermerk „PD-self“.
- Kenney (www.kenney.nl): Sammlungen „Impact Sounds“, „RPG Audio“ und „Sci-fi Sounds“, alle CC0.
- Schusswaffen: „The Free Firearm Sound Library“ von Ylmir (https://opengameart.org/content/the-free-firearm-sound-library), CC0.
  Echte Aufnahmen aus der Nähe und aus mittlerer Entfernung: Walther PPQ (9 mm) für die Pistole, Carl Gustav M45 (9 mm) für die
  Maschinenpistole, AR-15 (5,56 mm) für das Sturmgewehr, Benelli Nova, Winchester Model 12 und Charles Daly (Kaliber 12) für die
  Schrotflinte, Smith & Wesson 642 (.38 Special) und Colt 1911 (.45) für den Revolver.
- OpenGameArt und Freesound: Diese Aufnahmen stammen aus dem npm-Paket `game-sound-effects` 0.2.6
  (https://github.com/ChrisWu132/game-sfx), das jede Datei mit ihrer Herkunft aufführt (`more-sounds.json`).
  Am 27.12.2026 wurde jede Quelle an Ort und Stelle nachgesehen: Alle 32 OpenGameArt-Pakete zeigen auf ihrer Seite
  (https://opengameart.org/content/NAME-DES-PAKETS) die Lizenz CC0, ebenso die 12 Freesound-Klänge (https://freesound.org/s/NUMMER/).
  Ein weiterer Freesound-Klang war dort gelöscht und wurde deshalb aus dem Spiel genommen.
  OpenGameArt-Pakete (Einsteller): 100-cc0-sfx (aijikl); 100-cc0-sfx-2 (geekygnome); 6-short-water-splashes (supergamez2014); 80-cc0-creature-sfx (Chasersgaming); 80-cc0-creture-sfx-2 (Dread Knight); 80-cc0-rpg-sfx (NoirPhantom89); amb-rain-loop-1 (kresiek-the-furry); baby-animals-sounds-pack (MedicineStorm); basic-sound-effects (n4); bird-chirping-sounds (uzairali001); cricket-sounds (uzairali001); crow-caw (Snabisch); dog-sounds (qubodup); fantasy-sound-effects-tinysized-sfx (Jean Liu); fireplace-sound-loop (StarNinjas); forest-bird-sounds (Pompei2); gun-reload-sound-effects (bmaczero); gun-reload-sounds (Joaken); gunshots (LarkPay); horror-hit-soundpack-1 (MedicineStorm); jumpscare-sound (orcblood-finegold); korg-minilogue-sounds (Spring Spring); monster-or-beast-sounds (looneybits); shotgun-reload-sound-effects (zer0sol); skippy-fish-water-sound-collection (elfis hendri); squish-sounds-effects (ezduzziteh); swishes-sound-pack (qubodup); various-sound-effects-0 (Some Weirdo); wind (WolfTech); wind1 (qubodup); zombie-noises-and-moans (Neyuriki); zombies-sound-pack (Dome).
  Freesound: Nr. 180005 (Shocked gasp.wav by GentlemanWalrus), Nr. 198337 (fireworks impact9.wav by schafferdavid), Nr. 259499 (TWO_tones_Water_Drops_clean.wav by Spring_Tide), Nr. 325663 (Sammy's Best - Single Shot 4 by sloppyjoe24), Nr. 337234 (bullet shells - linearly 02.wav by Anthousai), Nr. 337235 (bullet shells - linearly 01.wav by Anthousai), Nr. 341908 (Gasp. by bacruz666), Nr. 349797 (Fireworks27.wav by kingsrow), Nr. 349804 (Fireworks06.wav by kingsrow), Nr. 398734 (owl.wav by Anthousai), Nr. 406091 (Bullet Shells.wav by Yin_Yang_Jake007), Nr. 415153 (Owl Hooting.mp3 by howebzar).
- Änderungen: zugeschnitten, ein- und ausgeblendet, im Pegel angeglichen, als Mono-MP3 gespeichert, Regen/Wind/Feuer zu
  nahtlosen Schleifen überblendet. Im Spiel werden sie in Tonhöhe und Lautstärke verändert und mit berechneten Schichten gemischt.

| Klänge im Paket | Quelle | Lizenz |
|---|---|---|
| `gs_p1–3`, `gt_p1–2` | Free Firearm Sound Library, „Walther PPQ“ (X_39P.wav nah, X_31P.wav entfernt) | CC0 |
| `gs_m1–3`, `gt_m1–3` | Free Firearm Sound Library, „Carl Gustav M45“ (G_31P.wav, G_20P.wav) | CC0 |
| `gs_r1–2`, `gt_r1–2` | Free Firearm Sound Library, „AR-15“ (D_32P.wav, D_24P.wav) | CC0 |
| `gs_s1–6`, `gt_s1–4` | Free Firearm Sound Library, „Nova“, „Model 12“, „CD“ (O_21P, K_22P, H_21P nah; O_17P, K_17P entfernt) | CC0 |
| `gs_g1–2`, `gt_g1–2`, `gs_h1–2` | Free Firearm Sound Library, „Smith & Wesson 642“ (V_27P.wav, V_22P.wav) und „1911“ (A_42P.wav) | CC0 |
| `ex_1` | Wikimedia Commons, Datei „Explosion 10.ogg“ | gemeinfrei (PD-self) |
| `ex_2` | Wikimedia Commons, Datei „Explosions-LS100150.ogg“ | gemeinfrei (PD-self) |
| `ex_3` | Wikimedia Commons, Datei „Explosion-LS100155.ogg“ | gemeinfrei (PD-self) |
| `ex_sub` | Kenney, „Sci-fi Sounds“ | CC0 |
| `fw_1` | Freesound-Klang Nr. 349804 (Datensatz FSD50K) | CC0 |
| `fw_2` | Freesound-Klang Nr. 349797 (Datensatz FSD50K) | CC0 |
| `fw_3` | Freesound-Klang Nr. 325663 (Datensatz FSD50K) | CC0 |
| `fw_4` | Freesound-Klang Nr. 198337 (Datensatz FSD50K) | CC0 |
| `crash_1`, `slam_1` | OpenGameArt-Paket „100-cc0-sfx“, Datei „slam_03.ogg“ | CC0 |
| `crash_2`, `slam_4` | OpenGameArt-Paket „100-cc0-sfx“, Datei „slam_02.ogg“ | CC0 |
| `zg_1–21` | Wikimedia Commons, Datei „Monster growls.ogg“ (von PDsounds.org) | gemeinfrei (PD-author) |
| `zm_1` | Wikimedia Commons, Datei „Zombie moan.ogg“ (von PDsounds.org) | gemeinfrei (PD-author) |
| `zo_1` | OpenGameArt-Paket „zombie-noises-and-moans“, Datei „zombienoise1.ogg“ | CC0 |
| `zr_1` | OpenGameArt-Paket „monster-or-beast-sounds“, Datei „Beast Growl 2.wav“ | CC0 |
| `zo_2` | OpenGameArt-Paket „zombies-sound-pack“, Datei „zombie-17.wav“ | CC0 |
| `zr_2` | OpenGameArt-Paket „monster-or-beast-sounds“, Datei „Beast Growl 3.wav“ | CC0 |
| `zo_3` | OpenGameArt-Paket „zombies-sound-pack“, Datei „zombie-12.wav“ | CC0 |
| `zr_3` | OpenGameArt-Paket „monster-or-beast-sounds“, Datei „Beast Growl 5.wav“ | CC0 |
| `zo_4` | OpenGameArt-Paket „zombies-sound-pack“, Datei „zombie-15.wav“ | CC0 |
| `zr_4` | OpenGameArt-Paket „80-cc0-creture-sfx-2“, Datei „roar_06.ogg“ | CC0 |
| `zo_5` | OpenGameArt-Paket „zombies-sound-pack“, Datei „zombie-10.wav“ | CC0 |
| `zr_5` | OpenGameArt-Paket „80-cc0-rpg-sfx“, Datei „creature_roar_03.ogg“ | CC0 |
| `pg_1–10` | Wikimedia Commons, Datei „Man grunts like pig.ogg“ (von PDsounds.org) | gemeinfrei (PD-author) |
| `ga_1` | Freesound-Klang Nr. 341908 (Datensatz FSD50K) | CC0 |
| `ga_2` | Freesound-Klang Nr. 180005 (Datensatz FSD50K) | CC0 |
| `fs_con0–4`, `fs_wood0–4`, `fs_grass0–4`, `im_metl0–4`, `im_mine0–4`, `im_pm0–4`, `im_ph0–4`, `im_metm0–2`, `im_meth0–2`, `im_gll0–2`, `im_glh0–2`, `im_wood0–2`, `im_soft0–2`, `im_tin0–2` | Kenney, „Impact Sounds“ | CC0 |
| `fs_dirt0–5`, `mclick`, `mlatch`, `knife_d1–3`, `knife_s1–2`, `door_o1–2`, `door_c1–4`, `creak_1–3` | Kenney, „RPG Audio“ | CC0 |
| `sq_1` | OpenGameArt-Paket „squish-sounds-effects“, Datei „squish_05.mp3“ | CC0 |
| `sq_2` | OpenGameArt-Paket „80-cc0-rpg-sfx“, Datei „creature_slime_04.ogg“ | CC0 |
| `slam_2` | OpenGameArt-Paket „100-cc0-sfx“, Datei „slam_07.ogg“ | CC0 |
| `sq_3` | OpenGameArt-Paket „squish-sounds-effects“, Datei „squish_06.mp3“ | CC0 |
| `slam_3` | OpenGameArt-Paket „100-cc0-sfx“, Datei „slam_04.ogg“ | CC0 |
| `sq_4` | OpenGameArt-Paket „squish-sounds-effects“, Datei „squish_01_0.mp3“ | CC0 |
| `sq_5` | OpenGameArt-Paket „squish-sounds-effects“, Datei „squish_03.mp3“ | CC0 |
| `slam_5` | OpenGameArt-Paket „100-cc0-sfx“, Datei „slam_01.ogg“ | CC0 |
| `twig_1` | OpenGameArt-Paket „fantasy-sound-effects-tinysized-sfx“, Datei „wood-twigs-break-01.wav“ | CC0 |
| `twig_2` | OpenGameArt-Paket „fantasy-sound-effects-tinysized-sfx“, Datei „wood-twigs-break-02.wav“ | CC0 |
| `splash_1` | OpenGameArt-Paket „6-short-water-splashes“, Datei „water_splash-04.flac“ | CC0 |
| `splash_2` | OpenGameArt-Paket „100-cc0-sfx“, Datei „splash_01.ogg“ | CC0 |
| `splash_3` | OpenGameArt-Paket „skippy-fish-water-sound-collection“, Datei „waterReentry.wav“ | CC0 |
| `splash_4` | OpenGameArt-Paket „100-cc0-sfx“, Datei „splash_02.ogg“ | CC0 |
| `rl_rack` | OpenGameArt-Paket „shotgun-reload-sound-effects“, Datei „Rack.mp3“ | CC0 |
| `rl_rifle` | OpenGameArt-Paket „gun-reload-sounds“, Datei „assaultriflereload1_0.wav“ | CC0 |
| `rl_clip` | OpenGameArt-Paket „gun-reload-sound-effects“, Datei „clipload2.wav“ | CC0 |
| `rl_cock` | OpenGameArt-Paket „gun-reload-sounds“, Datei „shotguncock_0.wav“ | CC0 |
| `casing_1` | Freesound-Klang Nr. 337234 (Datensatz FSD50K) | CC0 |
| `casing_2` | Freesound-Klang Nr. 337235 (Datensatz FSD50K) | CC0 |
| `casing_3` | Freesound-Klang Nr. 406091 (Datensatz FSD50K) | CC0 |
| `swish_1` | OpenGameArt-Paket „swishes-sound-pack“, Datei „swish-2.wav“ | CC0 |
| `swish_2` | OpenGameArt-Paket „swishes-sound-pack“, Datei „swish-5.wav“ | CC0 |
| `wind_1` | OpenGameArt-Paket „wind1“, Datei „wind2.wav“ | CC0 |
| `wind_2` | OpenGameArt-Paket „wind“, Datei „Wind2.ogg“ | CC0 |
| `rain_1` | OpenGameArt-Paket „amb-rain-loop-1“, Datei „amb_rain_loop_1.ogg“ | CC0 |
| `crickets_1` | OpenGameArt-Paket „cricket-sounds“, Datei „cricketsounds090613.wav“ | CC0 |
| `fire_1` | OpenGameArt-Paket „fireplace-sound-loop“, Datei „fire.wav“ | CC0 |
| `thunder_1` | OpenGameArt-Paket „100-cc0-sfx-2“, Datei „sfx100v2_thunder_01.ogg“ | CC0 |
| `drip_2` | Freesound-Klang Nr. 259499 (Datensatz FSD50K) | CC0 |
| `bird_1` | OpenGameArt-Paket „forest-bird-sounds“, Datei „Forest Birds 2.wav“ | CC0 |
| `bird_2` | OpenGameArt-Paket „forest-bird-sounds“, Datei „Forest Birds 5.wav“ | CC0 |
| `bird_3` | OpenGameArt-Paket „forest-bird-sounds“, Datei „Forest Birds 6.wav“ | CC0 |
| `bird_4` | OpenGameArt-Paket „bird-chirping-sounds“, Datei „birdchirping071414.wav“ | CC0 |
| `crow_1` | OpenGameArt-Paket „crow-caw“, Datei „crow_caw.wav“ | CC0 |
| `dog_1` | OpenGameArt-Paket „dog-sounds“, Datei „Dog Bark 3.wav“ | CC0 |
| `dog_2` | OpenGameArt-Paket „dog-sounds“, Datei „Dog Bark 2.wav“ | CC0 |
| `dog_3` | OpenGameArt-Paket „80-cc0-creature-sfx“, Datei „barking_01.ogg“ | CC0 |
| `owl_1` | Freesound-Klang Nr. 415153 (Datensatz FSD50K) | CC0 |
| `owl_2` | Freesound-Klang Nr. 398734 (Datensatz FSD50K) | CC0 |
| `cat_1` | OpenGameArt-Paket „baby-animals-sounds-pack“, Datei „Meow.ogg“ | CC0 |
| `flap_1` | OpenGameArt-Paket „various-sound-effects-0“, Datei „snd_flap.wav“ | CC0 |
| `sting_1` | OpenGameArt-Paket „horror-hit-soundpack-1“, Datei „Mid 12.wav“ | CC0 |
| `sting_2` | OpenGameArt-Paket „jumpscare-sound“, Datei „jumpscare.wav“ | CC0 |
| `sting_3` | OpenGameArt-Paket „horror-hit-soundpack-1“, Datei „High 20.wav“ | CC0 |
| `sting_4` | OpenGameArt-Paket „horror-hit-soundpack-1“, Datei „Bassy 5.wav“ | CC0 |
| `drum_1` | OpenGameArt-Paket „basic-sound-effects“, Datei „tom1_0.mp3“ | CC0 |
| `drum_2` | OpenGameArt-Paket „basic-sound-effects“, Datei „tom3_0.mp3“ | CC0 |
| `drum_3` | OpenGameArt-Paket „basic-sound-effects“, Datei „tom5_0.mp3“ | CC0 |
| `drum_4` | OpenGameArt-Paket „basic-sound-effects“, Datei „tom6_0.mp3“ | CC0 |
| `drum_5` | OpenGameArt-Paket „korg-minilogue-sounds“, Datei „korgtaiko.wav“ | CC0 |

## Begleitmusik (Ordner `mus/`)

Die Musik stammt von Kevin MacLeod (incompetech.com) und steht unter Creative Commons Namensnennung 4.0
(https://creativecommons.org/licenses/by/4.0/deed.de). Die Namensnennung ist Pflicht: Sie steht im Spiel unter „Mitwirkende“
und muss bei einer Weitergabe erhalten bleiben. Änderungen: gekürzt, tiefe Frequenzen abgesenkt, Lautstärke angeglichen,
als MP3 (32 kHz) gespeichert; im Spiel werden die Stücke überblendet und in Schleife gespielt.

| Datei | Stück | Einsatz |
|---|---|---|
| `mu_menu.mp3` | „Zombie Hoodoo“ | Hauptmenü |
| `mu_city.mp3` | „Bent and Broken“ | Schlossplatz |
| `mu_inside.mp3` | „SCP-x2x (Unseen Presence)“ | Sanatorium, Labor |
| `mu_wild.mp3` | „Ossuary 6 - Air“ | Kanal, Wald |
| `mu_fight.mp3` | „Zombie Chase“ | Kampf |
| `mu_boss.mp3` | „Death and Axes“ | Endkampf |

Vorgeschriebener Wortlaut je Stück: "<Titel>" Kevin MacLeod (incompetech.com), Licensed under Creative Commons: By Attribution 4.0 License,
http://creativecommons.org/licenses/by/4.0/

## Umgebungsaufnahmen und ferne Ereignisse (Dateien `mus/amb_*.mp3`, `mus/ev_*.mp3`)

Von Freesound (https://freesound.org), alle CC0 – keine Namensnennung nötig, hier trotzdem genannt. Jede Lizenz wurde auf der
Seite der Aufnahme geprüft (https://freesound.org/s/NUMMER/). Geladen wurde jeweils die Vorhörfassung (MP3); `tools/ambiente.py`
schneidet einen Ausschnitt heraus, blendet ihn zur Schleife und gleicht den Pegel an.

| Datei | Aufnahme | von | Kapitel |
|---|---|---|---|
| `amb_city.mp3` | Nr. 635920 „Crows and Birds - morning“ | HighPeakEmma | Schlossplatz bei Tag |
| `amb_san.mp3` | Nr. 451924 „room tone large room church basement heavy deep ventilation or furnace hum“ | kyles | Sanatorium |
| `amb_lab.mp3` | Nr. 349688 „070916 Machine room transformer hum 1“ | thaighaudio | Labor |
| `amb_sewer.mp3` | Nr. 870748 „Drips, Giant Cave Drips, Slow“ | CHallSmith | Kanal |
| `amb_forest.mp3` | Nr. 699141 „Night_Breeze_Crickets_Kuipto_Forrest_adelaide_Australia_ambience 01“ | roisin.gleeson | Wald |
| `amb_dusk.mp3` | Nr. 625405 „Evening Crows & Crickets“ | HECKFRICKER | Schlossplatz in der Dämmerung |
| `amb_night.mp3` | Nr. 841087 „wind through the antennas night ambience 2“ | Artiom_Constantinov | Schlossplatz bei Nacht |

Einzelne Ereignisse in der Ferne. Das Spiel spielt alle 20 bis 50 Sekunden eines davon leise und mit viel Hall ab, in den
Innenräumen zusätzlich gedämpft. `tools/ambiente.py` nimmt aus jeder Aufnahme den lautesten Ausschnitt.

| Datei | Aufnahme | von |
|---|---|---|
| `ev_siren.mp3` | Nr. 451068 „siren ambulance european distant echo nice with steps to clean.wav“ | kyles |
| `ev_gust1.mp3` | Nr. 146932 „Wind Gust“ | crashoverride6 |
| `ev_gust2.mp3` | Nr. 555246 „gust-mono.wav“ | hackerb9 |
| `ev_boom1.mp3` | Nr. 784660 „Distant Explosion“ | VanEngelen |
| `ev_boom2.mp3` | Nr. 275196 „distant explosion.wav“ | rcarpo |
| `ev_thunder.mp3` | Nr. 581124 „Distant Thunder 3“ | Fission9 |
| `ev_glass.mp3` | Nr. 333988 „distant falling glass/metal“ | Kostrava |
| `ev_dog1.mp3` | Nr. 849570 „Dog Barking at Night“ | spirit.zip |
| `ev_dog2.mp3` | Nr. 54545 „distant_dog.wav“ | Heigh-hoo |

## Katze (Datei `p_cat.glb`)

Modell mit Skelett und zwei Bewegungen (Gehen, Stehen) aus dem „Animal Pack Vol. 2“ von Quaternius, veröffentlicht unter
CC0 1.0 (gemeinfrei), bezogen über OpenGameArt (`opengameart.org/content/animated-animales-low-poly`). Für das Spiel
verändert: Netz zweimal unterteilt und geglättet, Normalen und Texturkoordinaten neu gerechnet (`tools/katze.mjs`);
Fell, Fellmuster und Augen kommen im Spiel hinzu. Die sitzende Katze ist ein anderes Modell (`p_catst`, siehe unten).

## Gescannte Gegenstände und Pflanzen (Dateien `p_*.glb`)

Von Poly Haven (https://polyhaven.com), alle CC0 – keine Namensnennung nötig. Die Modelle wurden stark vereinfacht und ihre
Texturen verkleinert (`tools/polyhaven.mjs`). Die Tannen sind Bilder des sehr dichten Scans „fir_tree_01“, von zwei Seiten
aufgenommen und als gekreuzte Flächen aufgestellt (`tools/baumbild.py`, `tools/baumbild.mjs`).

| Datei | Modell bei Poly Haven |
|---|---|
| `p_crate1`, `p_crate2` | wooden_crate_01, wooden_crate_02 |
| `p_barrel` | barrel_03 |
| `p_bin` | metal_trash_can |
| `p_barrier` | concrete_road_barrier_02 |
| `p_bag`, `p_box` | trashbag, cardboard_box_01 |
| `p_stump`, `p_log`, `p_rock` | tree_stump_01, dead_tree_trunk, rock_07 |
| `p_fern`, `p_shrub` | fern_02, shrub_03 |
| `p_fir1`, `p_fir2`, `p_fir3` | fir_tree_01 (drei Bäume) |
| `p_tree`, `p_tree2`, `p_tree3` | tree_small_02 (Laubbaum am Schlossplatz; Stamm und Äste vereinfacht, vom Laub bleibt ein Teil der Blätter unversehrt und vergrößert stehen) |
| `p_treeb`, `p_treeb2` | jacaranda_tree (zweite Baumart am Schlossplatz, ebenso ausgedünnt) |
| `p_treec`, `p_treec2` | island_tree_02 (dritte Baumart am Schlossplatz, ebenso ausgedünnt) |
| `p_firs` | fir_sapling (Jungtannen im Wald, ausgedünnt) |
| `p_laub1`, `p_laub2`, `p_laub3` | tree_small_02, jacaranda_tree, island_tree_02: Bilder der drei Laubbäume von zwei Seiten auf gekreuzten Flächen (`tools/laubbild.mjs`), für den Baumbestand rund um das Werk in Kapitel 6 |
| `p_nettle`, `p_weed`, `p_shrub2` | nettle_plant, weed_plant_02, shrub_02 |
| `p_wheel`, `p_bed`, `p_crutch`, `p_medbox` | wheelchair_01, old_bed_frame, vintage_crutches_01, medical_box |
| `p_shelf`, `p_desk`, `p_drawer`, `p_stool` | steel_frame_shelves_03, metal_office_desk, drawer_cabinet, metal_stool_01 |
| `p_micro`, `p_chem`, `p_ext`, `p_sign` | industrial_microscope, chemistry_set, korean_fire_extinguisher_01, WetFloorSign_01 |
| `p_cart`, `p_truck`, `p_gen`, `p_propane` | industrial_storage_cart, hand_truck, portable_generator, propane_tank |
| `p_rat` | street_rat (Wanderratte; alle Ratten im Spiel, in vier Fellhelligkeiten abgetönt) |
| `p_catst` | concrete_cat_statue (Katzenfigur; dient als sitzende Katze: der Stein ist durch Fell in der Farbe des Tiers ersetzt, das Relief der Figur bleibt als Fellstruktur) |
