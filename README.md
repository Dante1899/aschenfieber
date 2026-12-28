# Aschenfieber

Survival-Horror-Shooter aus der Ich-Perspektive (ab 18) für Windows, macOS, iOS und iPadOS.

## Mac: herunterladen und starten

**[⬇ Aschenfieber für Mac mit M-Prozessor (Apple Silicon)](https://github.com/henryupmeyer-cloud/aschenfieber/raw/main/downloads/Aschenfieber-Mac-AppleSilicon.zip)** (ZIP, 198 MB) ·
**[⬇ für ältere Macs mit Intel-Prozessor](https://github.com/henryupmeyer-cloud/aschenfieber/raw/main/downloads/Aschenfieber-Mac-Intel.zip)** (ZIP, 202 MB) · macOS 13 oder neuer

Welcher Mac? Apfel-Menü → *Über diesen Mac*: steht dort „Chip: Apple M…“, die erste Datei nehmen, bei „Prozessor: Intel“ die zweite.

1. **Herunterladen** und die ZIP-Datei doppelklicken; es entsteht ein Ordner mit `Aschenfieber.app`.
2. `Aschenfieber.app` in den Ordner **Programme** ziehen.
3. **Einmal freigeben:** Die App ist nicht von Apple signiert, macOS meldet deshalb „Aschenfieber ist beschädigt“ oder
   „kann nicht geöffnet werden“. Sie ist nicht beschädigt. Das Programm *Terminal* öffnen, diese Zeile eingeben und die Eingabetaste drücken:

   ```
   xattr -cr /Applications/Aschenfieber.app
   ```
4. **Starten:** `Aschenfieber.app` doppelklicken.

Beenden mit Befehl + Q oder im Hauptmenü *Spiel beenden*, Vollbild an/aus mit Ctrl + Befehl + F.
Dieses Paket wurde unter Linux gebaut und **auf keinem Mac gestartet**; wer es ausprobiert, möge Fehler melden.
Die bisherige Mac-Fassung zum Selbstbauen mit Xcode gibt es weiterhin, siehe [INSTALLATION.md](INSTALLATION.md#mac).

## Windows: herunterladen und starten

**[⬇ Aschenfieber für Windows herunterladen](https://github.com/henryupmeyer-cloud/aschenfieber/raw/main/downloads/Aschenfieber-Windows-x64.zip)** (ZIP, 222 MB, Windows 10 und 11, 64 Bit)

1. **Herunterladen:** auf den Link oben klicken. Meldet der Browser „selten heruntergeladen“, im Download-Menü *Behalten* wählen.
2. **Entpacken:** im Ordner *Downloads* Rechtsklick auf `Aschenfieber-Windows-x64.zip` → *Alle extrahieren…* → *Extrahieren*.
   Nicht direkt aus der ZIP-Datei starten, sonst findet das Spiel seine Dateien nicht.
3. **Starten:** im entpackten Ordner `Aschenfieber-win32-x64` die Datei `Aschenfieber.exe` doppelklicken.
4. **Warnung beim ersten Start:** Windows meldet „Der Computer wurde durch Windows geschützt“, weil das Programm nicht signiert ist.
   Auf *Weitere Informationen* klicken, dann auf *Trotzdem ausführen*.

Eine Installation, Administratorrechte oder Internet beim Spielen sind nicht nötig.

| | |
|---|---|
| Vollbild an/aus | F11 oder Alt + Eingabe |
| Beenden | im Hauptmenü *Spiel beenden* |
| Spielstand | `%APPDATA%\Aschenfieber` – bleibt bei einer neuen Fassung erhalten |
| Entfernen | den Programmordner löschen |

Das Spiel zeigt drastische Gewalt und ist **nur für Erwachsene (ab 18)**.
Das Paket wurde unter Linux gebaut und automatisiert geprüft; unter Windows selbst ist es noch nicht erprobt.

**Mac, iPhone, iPad** und alles Weitere (Steuerung, Hilfe bei Ruckeln oder fehlendem Ton): [Anleitung zum Herunterladen und Installieren](INSTALLATION.md)

---

Sechs Kapitel, vier Schwierigkeitsgrade, sechs Waffen, fünf Gegnertypen samt Endgegner.
Kapitel 1 spielt im Freien auf dem Aschaffenburger Schlossplatz – wahlweise bei Tag, in der Abenddämmerung oder in einer Regennacht.
Dort liegen vier Waffen: eine Schrotflinte wenige Schritte vom Start, Maschinenpistole und Sturmgewehr auf dem Weg über den Platz,
eine zweite Schrotflinte vor dem Sanitätszelt. Jede steht unter einer Lichtsäule; eine Marke im Bild zeigt Richtung und Entfernung der nächsten, die noch fehlt.
Danach geht es ins Sanatorium Kaltenbrunn: Ostflügel, Kanäle, Labor und Garten mit dem Endgegner.
Kapitel 6 ist im Kapitelmenü von Anfang an wählbar (die übrigen Kapitel werden der Reihe nach freigespielt).
Kapitel 6 führt über das Gelände eines Eisenwerks in Laufach im Spessart: von der Hauptstraße durch den Werkshof, über den Bach und
am Formkastenlager unter der Kranbahn vorbei zum Bahndamm. Auch hier ist die Tageszeit wählbar.

**Aufgaben.** Jedes Kapitel verlangt mehr als eine Schlüsselkarte; solange eine Aufgabe offen ist, bleibt der Ausgang (oder das Tor) gesperrt:

| Kapitel | Aufgabe |
|---|---|
| 1 Schlossplatz | Signalfackel im Schlosshof zünden und den Landeplatz 45 Sekunden im markierten Kreis halten, während Wellen angreifen. Außerhalb des Kreises läuft die Zeit nicht. |
| 2 Ostflügel | Zwei Sicherungen suchen und im Sicherungskasten hinter der roten Tür einsetzen, damit das Gitter am Treppenhaus Strom hat. |
| 3 Kanäle | Drei Schieber der Zuläufe von Hand schließen. Jeder braucht einige Sekunden, in denen man daneben stehen bleiben muss; wer weggeht, unterbricht. |
| 4 Sektor 7 | Flucht gegen die Uhr: Wer die blaue Karte nimmt, löst die Dekontamination aus und hat 75 Sekunden bis zum Lastenaufzug. Danach strömt Giftgas ein. |
| 5 Garten | Vier Brutnester in Park und Friedhof zerschießen oder sprengen. Aus manchen kriecht noch etwas heraus. Erst dann geht das Kapellentor auf. |
| 6 Eisenwerk | Drei Dieselkanister auf dem Werksgelände suchen und das Notstromaggregat am Tor betanken; ohne Strom fährt das Tor am Bach nicht. |

Schlüsselkarten, die man trägt, stehen als farbige Marken unter dem Ziel und der Aufgabenzeile. Stationen, Schieber und die Signalfackel bedient man mit der Taste *Benutzen*. Unter dem Ziel oben links steht der Stand (zum Beispiel „1/3“),
ein Balken oben in der Mitte zeigt laufende Vorgänge und ablaufende Zeit. Die Aufgaben stehen je Kapitel im Feld `tasks` in `web/js/levels.js`;
die fünf Arten (einsammeln und einsetzen, Schieber, Nester, Stellung halten, Flucht) lassen sich dort frei kombinieren.

**Radar.** Oben rechts sitzt ein rundes Radar, die Blickrichtung zeigt nach oben. Die gelbe Marke ist das nächste Ziel (Karte, Tor, Sicherung, Schieber,
Nest, Signal, Ausgang); liegt es weiter als 34 Meter entfernt, steht am Rand ein Pfeil in seine Richtung. Rote Punkte sind wache Gegner, große orange Punkte
Kolosse und die Endgegnerin, das N zeigt nach Norden. Darunter stehen Name und Entfernung des Ziels und der eigene Standort in Metern.

**Springen.** Niedrige Hindernisse bis etwa 1,15 Meter Höhe (Kisten, Betonsperren, Tische, Fässer, Schieber, Bänke) lassen sich überspringen oder betreten;
vom Boden aus halten sie weiter auf. Fahrzeuge, Bäume und alles Höhere bleiben Hindernisse.

**Wunden.** Auch Pistole und Maschinenpistole reißen jetzt sichtbare Wunden: ein ausgerissener Krater mit einem Ring aus rohem Fleisch und sternförmigen Rissen,
auf der Rückseite die größere Austrittswunde, dazu Blutspritzer an der Wand dahinter und herausgerissene Fetzen. Ein Teil der Treffer geht als Loch durch
den Körper (Pistole etwa jeder dritte Rumpftreffer, Sturmgewehr und Revolver immer). Arme und Beine reißen bei kleinen Kalibern früher ab als zuvor.

**Treffer sind zu hören.** Jeder Treffer löst einen Laut aus: leichte Treffer ein Stöhnen oder kurzes Aufjaulen, schwere (Sturmgewehr, Revolver, Schrot,
Kopftreffer) einen Schrei; Koloss und Endgegnerin knurren oder brüllen. Der Laut setzt einen Augenblick nach dem Knall ein und ist lauter als zuvor.
Es sind dieselben Aufnahmen wie für die übrigen Stimmen, in anderer Tonhöhe abgespielt. Nicht angehört (die Entwicklungsumgebung hat keinen Ton).

**Blaulicht.** Streifenwagen und Rettungswagen tragen einen flachen Lichtbalken mit zwei Hälften, die im Doppelblitz abwechselnd aufleuchten, und werfen
dabei blaues Licht auf Straße, Fassaden und Figuren. Brennt ein Wagen aus, erlischt der Balken.

Das Spiel ist in Webtechnik geschrieben (Three.js/WebGL, WebAudio) und läuft

- direkt im Browser (Ordner `web/`), und
- als native App: Eine schlanke SwiftUI-Hülle (`apple/`) zeigt das Spiel in einer `WKWebView`
  und ergänzt Mausfang (macOS), Haptik (iOS) und Pause beim Verlassen der App.

Raumaufbau, Licht und Ton entstehen im Code. Aus Dateien kommen (`web/assets/`, zusammen rund 33 MB):

- die Körper der Gegner, die Spielfigur der Schulteransicht und die sechs Waffen: Figuren aus Microsoft Rocketbox
  (MIT), die Gegner zu Untoten umgemalt, und
  Waffen aus der Sammlung fc-weapons (CC0 und CC BY 4.0);
- die Oberflächen: 22 Fotomaterialien (Farbe, Normalen, Rauheit) für Wände, Böden, Decken, Dächer und Holz in
  allen Kapiteln sowie zwei Himmelsaufnahmen, alle von Poly Haven (CC0), in `web/assets/tex/`. Für die Stufen
  *Hoch* und *Ultra* liegen acht davon zusätzlich in 2048 Pixeln vor (`_d2`, `_n2`), fünf haben eine Höhenkarte
  (`_h`) für die Relieftiefe von Pflaster, Sandstein, Ziegel und Bruchstein.

Urheber, Lizenzen und Änderungen stehen in `web/assets/LIZENZEN.md` und im Spiel unter *Quellen und Lizenzen*.
Diese Angaben müssen mit dem Spiel weitergegeben werden. Fehlt eine Datei, nimmt das Spiel dafür die berechnete
Ersatzfigur, -waffe oder -oberfläche.

## App in Xcode bauen

Voraussetzung: Xcode 15 oder neuer (iOS 16+, macOS 13+).

1. `apple/Aschenfieber.xcodeproj` öffnen.
2. Unter *Signing & Capabilities* das eigene Team wählen und die Bundle-ID `com.example.aschenfieber` anpassen.
3. Als Ziel „My Mac“, ein iPhone oder ein iPad wählen und starten.

Lässt sich das Projekt nicht öffnen: `brew install xcodegen`, dann in `apple/` den Befehl `xcodegen` ausführen.
Er erzeugt das Projekt aus `apple/project.yml` neu.

Die App lädt `apple/Aschenfieber/Game/index.html`. Diese Datei wird aus `web/` erzeugt und muss nach jeder
Änderung am Spiel neu gebaut werden:

```
npm install
node tools/build.mjs
```

Der Bau legt vier Dateien in `apple/Aschenfieber/Game/`: `index.html` (das Spiel), `assets.js` (Figuren, Waffen, Texturen, Töne und Musik,
eingebettet, rund 60 MB), `assets2.js` (gescannte Gegenstände und Bäume, rund 50 MB) und `LIZENZEN.md`. Es sind zwei Asset-Dateien,
weil GitHub keine Datei über 100 MB annimmt. Der Ordner ist im Xcode-Projekt als Ganzes eingebunden.

**Stand:** Die Swift-Hülle und das Xcode-Projekt wurden ohne Mac geschrieben und in der Entwicklungsumgebung nie kompiliert.
Nach Rückmeldung läuft das Projekt auf einem Mac; iPhone und iPad sind ungeprüft.

## Windows-Fassung bauen

Für Windows steckt das Spiel in einer Electron-Hülle (`windows/app`): ein Programmordner mit `Aschenfieber.exe`,
der das fertig gebaute Spiel in einem eigenen Fenster zeigt. Der Bau läuft auf macOS, Linux und Windows.

```
npm install
node tools/build.mjs             baut das Spiel (dieselben Dateien wie für die Apple-App)
node tools/build-windows.mjs     → dist/Aschenfieber-win32-x64/  und  dist/Aschenfieber-Windows-x64.zip
node tools/build-windows.mjs mac → dist/Aschenfieber-Mac-AppleSilicon.zip   (mac-intel: Aschenfieber-Mac-Intel.zip; nicht signiert)
```

- Weitergeben: das ZIP verschicken oder hochladen; entpacken, `Aschenfieber.exe` starten. Eine Installation ist nicht nötig.
  Das fertige ZIP liegt unter `downloads/` im Repository. Weil es größer ist als GitHubs Grenze von 100 MB je Datei, wird es über
  Git LFS geführt (`.gitattributes`); nach einem neuen Bau `dist/Aschenfieber-Windows-x64.zip` nach `downloads/` kopieren und übertragen.
  Wer das Repository klont und die Datei braucht, benötigt `git lfs`.
- Das Programm ist **nicht signiert**. Windows zeigt beim ersten Start die SmartScreen-Warnung
  („Weitere Informationen“ → „Trotzdem ausführen“). Ohne Warnung geht es nur mit einem gekauften Signatur-Zertifikat.
- Start im Vollbild; F11 oder Alt+Eingabe schaltet um, `Aschenfieber.exe --fenster` startet im Fenster.
  Im Hauptmenü gibt es in dieser Fassung die Taste „Spiel beenden“.
- Die Hülle lädt nur die eigenen Dateien (Schema `spiel://`), lehnt alle Netzanfragen ab und gibt dem Spiel
  keinen Zugriff auf den Rechner. Der Spielstand liegt unter `%APPDATA%\Aschenfieber`.
- Die Laufzeit (Electron, MIT-Lizenz, mit Chromium) bringt ihre Lizenztexte im Programmordner mit.

**Stand:** Die Windows-Fassung wurde unter Linux gebaut und **noch nie unter Windows gestartet**. Geprüft ist dieselbe
Hülle als Linux-Bau (`node tools/build-windows.mjs linux`, dann `xvfb-run -a node tools/test-desktop.mjs <Programm>`):
Laden, Kapitelstart, Vollbild-Taste, Beenden, Erhalt des Spielstands, kein Netzzugriff.

## Im Browser spielen

```
cd web && python3 -m http.server 8000
```

Dann `http://localhost:8000` öffnen. (Direktes Öffnen der Datei geht nicht, weil der Browser Module nur über HTTP lädt.)

## Steuerung

| Aktion | Tastatur/Maus | Touch | Gamepad |
|---|---|---|---|
| Bewegen | W A S D | linker Stick | linker Stick |
| Umsehen | Maus | rechte Bildschirmhälfte wischen | rechter Stick |
| Schießen | linke Maustaste | Feuer-Taste | RT |
| Springen | Leertaste | Sprung-Taste | Y |
| Ansicht wechseln (Ego / Schulter) | C | Sicht-Taste | Ansicht-Taste (View/Select) |
| Handgranate werfen | G | Granate-Taste | Steuerkreuz rechts |
| Zielen | rechte Maustaste | Ziel-Taste | LT |
| Nachladen | R | Taste | X |
| Waffe wechseln | 1–6, Mausrad, Tab | Taste | LB / RB |
| Messer | V | über Waffenwechsel | R3 |
| Benutzen | E | Taste | A |
| Verbandskasten | Q oder H | Taste | B |
| Sprinten | Umschalt | Stick ganz nach vorn | L3 |
| Lampe | F | Taste | Steuerkreuz oben |
| Pause | Esc oder P | Taste | Start |

Die genaue Belegung steht im Spiel unter *Steuerung*.

## Aufbau

```
windows/app/          Windows-Hülle (Electron): main.js öffnet das Fenster, preload.js verbindet Spiel und Hülle
web/index.html        Oberfläche: Menüs, HUD, Touch-Bedienung
web/js/main.js        Ablauf, Rendern, Nachbearbeitung (Bloom, Tonwerte, Filmkorn)
web/js/levels.js      Die sechs Kapitel als Textkarten, Ziele, Aufgaben, Notizen
web/js/tasks.js       Aufgaben über die Schlüsselkarten hinaus: Sicherungen und Diesel, Schieber, Brutnester, Stellung halten, Flucht gegen die Uhr
web/js/laufachgeo.js  Kapitel 6: Raster, Bodenarten, Gebäude und Bäume des Werksgeländes in Laufach (erzeugt von tools/laufach.py)
web/js/level.js       Baut aus einer Karte die Welt: Geometrie, Licht, Tageszeit und Himmel, Türen, Kollision, Wegfindung
web/js/dressing.js    Ausstattung: Rohre, Möbel, Müll, Tiere; am Schlossplatz Fassaden mit Fensterlaibungen, Dächer, Türme, Graben, Fahrzeuge
web/js/anatomy.js     Bewegungsgerüst und Ersatzkörper der Gegner, Wunden, Stümpfe, Durchschusslöcher
web/js/skinned.js     Figuren aus Dateien: das Gerüst führt deren Knochen, Löcher und Stümpfe am echten Körper; Gang, Lauf und Stand
                      kommen aus Bewegungsaufnahmen und werden mit den berechneten Reaktionen gemischt
web/js/mocap.js       Die Bewegungsaufnahmen, umgerechnet auf das Gerüst (erzeugt von tools/mocap.mjs)
web/js/enemies.js     Gegner: Verhalten, Gang, Trefferzonen, abgetrennte Glieder, Kriechen, Zerreißen, Leichen
web/js/weapons.js     Waffen (Modelle aus Dateien, Hände, Ersatzmodelle), Schussmechanik, Rückstoß, Nachladen
web/js/player.js      Bewegung, Sprung, Lampe, Schaden, Kamera (Ego und über die Schulter)
web/js/avatar.js      Spielfigur der Schulteransicht: Schrittfolge, Arme greifen die Waffe, Zusammenbruch
web/js/grenade.js     Handgranate: Modell, Wurf, Flugbahn mit Abprallen, Zeitzünder
web/js/fx.js          Partikel (Rauch und Staub mit Wolkenformen, weich in die Szene geblendet), Flammen und Explosionen als Bildfolgen, Blut, Einschüsse, Hülsen, Regen
web/js/audio.js       Ton: spielt die Aufnahmen aus snd.pack ab (Schüsse, Explosionen, Stimmen, Schritte, Einschläge), mischt berechnete
                      Schichten dazu und blendet die Musikstücke aus mus/ ineinander; ohne Aufnahmen läuft alles berechnet.
                      Wände dämpfen, was dahinter klingt; der Hall richtet sich nach dem freien Raum um den Spieler; je Kapitel
                      läuft eine aufgenommene Umgebung als Schleife
web/js/soundtest.js   Klangtest im Hauptmenü: jeder Klang und jedes Musikstück einzeln zum Anhören
web/js/reflect.js     Spiegelnder Boden: nasses Pflaster mit Pfützen, glatte Fliesen (Qualität Hoch und Ultra)
web/js/props.js       Gescannte Gegenstände und Pflanzen (p_*.glb) laden und aufstellen
web/js/textures.js    Oberflächen: lädt die Fotomaterialien, berechnet Ersatz und alle übrigen Texturen
web/js/input.js       Tastatur, Maus, Touch, Gamepad, Brücke zur App
web/assets/           Figuren, Waffen und gescannte Gegenstände als GLB, Fotomaterialien und Himmel in tex/, Tonaufnahmen in snd.pack,
                      Musik und Umgebungsaufnahmen in mus/, dazu LIZENZEN.md
web/vendor/           Three.js r170 mit den benötigten Zusätzen (unverändert)
apple/                Xcode-Projekt und Swift-Hülle
tools/                Bau- und Prüfskripte
```

## Prüfen

```
node tools/validate-levels.mjs   Karten: geschlossen, Schlüssel und Ausgang erreichbar
node tools/logic.mjs             Spielablauf von Kapitel 1 bis zum Abspann (--dist prüft den App-Bau)
node tools/test.mjs 0            Rauchtest mit Bildschirmfotos (Kapitel 0–4, --touch für Touch-Bedienung)
node tools/audio.mjs             Ton: kommt in Menü, Spiel, nach Pause und Neuversuch ein Signal an?
node tools/mix.mjs               Abmischung: Pegel jedes einzelnen Klangs
node tools/klangtest.mjs         Klangtest im Menü: jede Schaltfläche, jedes Musikstück
node tools/leistung.mjs          Leistungsregelung: Bildpunkt-Obergrenze, Zurücknehmen und Wiederanheben der Auflösung, Bildraten-Anzeige
node tools/spiegel.mjs [Ordner]  Spiegelnder Boden auf Stufe Hoch: gebaut, gefüllt, fehlerfrei (der Ablauftest läuft ohne Spiegelschicht,
                                 weil der Software-Renderer der Prüfumgebung sie nur sehr langsam zeichnet; REFL=1 schaltet sie dort ein)
node tools/test-desktop.mjs <Programm>   Desktop-Hülle an einem Linux-Bau (siehe „Windows-Fassung bauen“)
node tools/zombies.mjs           Gegner in einer Reihe, zum Begutachten der Modelle
node tools/head.mjs              Kopfmodell im Studiolicht (vorn, Halbprofil, Profil)
node tools/face.mjs              Porträts eines Gegners im Spiel
node tools/light.mjs             Lichtprobe unter einer Deckenlampe (Schatten, Lichtkegel, Verschattung)
node tools/motion.mjs            Bewegungsprobe: Bildfolgen von Gang, Lauf, Treffer, Tod und Durchschüssen in Zeitlupe
node tools/guns.mjs              Waffen in Hüft- und Zielhaltung
node tools/figures.mjs           Nahaufnahmen der Figuren: Durchschuss, Kopfschuss, abgetrennte Glieder, alle Typen
node tools/model.mjs doctor      Eine Figur im Studiolicht (vorn, schräg, hinten, Gesicht)
node tools/scenery.mjs 0 6       Ansichten eines Kapitels (0–5); TOD=day|dusk|night wählt am Schlossplatz die Tageszeit, Q=low|medium|high|ultra die Bildqualität
```

Die Modelle neu aufbereiten (lädt die Vorlagen von GitHub, braucht Python 3 mit Pillow und numpy):

```
python3 tools/sndpack.py               Tonpaket snd.pack aus den Quellaufnahmen (SND_SRC, FIREARM zeigen auf die Ordner)
python3 tools/musik.py                 Musikstücke zuschneiden und angleichen (MUS_SRC zeigt auf die Originale von incompetech.com)
node tools/polyhaven.mjs <Ordner>      Scans von Poly Haven laden, vereinfachen, als p_*.glb ablegen
node tools/mocap.mjs <Ordner> [BVH]    Bewegungsaufnahmen (Rocketbox als GLB, CMU als BVH) auf das Gerüst der Gegner umrechnen → web/js/mocap.js
python3 -I tools/ambiente.py <Ordner…> Umgebungsaufnahmen und ferne Ereignisse (Freesound, CC0) aufbereiten → web/assets/mus/amb_*.mp3, ev_*.mp3
python3 tools/baumbild.py … / node tools/baumbild.mjs …   Tannen: Bilder aus dem dichten Scan, dann als gekreuzte Flächen
node tools/assets/build.mjs            alles; oder: figures, guns, einzelne Namen wie nurse oder w_pistol
node tools/assets/side.mjs             Seitenansicht der Waffen mit Maßraster (zum Ausrichten von Griff und Visier)
node tools/assets/inspect.mjs x.glb    Aufbau einer GLB-Datei
```

Die Skripte brauchen Playwright mit Chromium.

## Bekannte Grenzen

- **Ton:** Schüsse, Explosionen, Stimmen, Schritte, Einschläge, Türen, Tiere, Regen und Wind sind echte Aufnahmen
  (gemeinfrei oder CC0, Quellen in `web/assets/LIZENZEN.md`), rund 200 kurze Klänge in `web/assets/snd.pack` (2 MB).
  Sie werden beim ersten Tastendruck geladen und dekodiert; bis dahin – und falls das Paket fehlt – spielt die berechnete
  Fassung. Die Schüsse sind Aufnahmen echter Waffen derselben Art (9-mm-Pistole, 9-mm-Maschinenpistole, AR-15,
  Pumpflinten Kaliber 12, Revolver .38 Special), je eine Aufnahme aus der Nähe und eine aus mittlerer Entfernung mit dem
  Echo im Freien; genau das abgebildete Modell ist es nicht, und der Revolver wird tiefer gespielt als aufgenommen.
  Die Begleitmusik ist eingespielt (Kevin MacLeod, CC BY 4.0 – Namensnennung Pflicht, sie steht unter „Mitwirkende“):
  je Schauplatz ein ruhiges Stück, bei Gefahr blendet das Kampfstück ein, im Endkampf ein eigenes. Fehlen die Dateien in
  `web/assets/mus/`, spielt die berechnete Begleitung. Unter allem liegt je Schauplatz eine Umgebungsaufnahme (Schlossplatz:
  je eine für Tag, Dämmerung und Nacht); alle 20 bis 50 Sekunden kommt ein Ereignis aus der Ferne dazu (Sirene, Windböe,
  Grollen, Glasbruch, Hundegebell, Donner), in Innenräumen gedämpft. Wände dämpfen Geräuschquellen, große Räume hallen länger. Der Klangtest im Hauptmenü spielt jeden Klang und jedes Stück einzeln. Pegel misst `node tools/mix.mjs`; wie es klingt,
  lässt sich in der Entwicklungsumgebung nicht anhören.
- **Spiegelungen:** Auf den Stufen Hoch und Ultra spiegelt der Boden: nasses Pflaster mit Pfützen und Regenringen (Schlossplatz
  bei Dämmerung und Nacht, Wald, Kanal), Fliesen und Metallböden matt glänzend. Dafür wird die Szene ein zweites Mal in halber
  (Ultra: 0,7-facher) Auflösung gezeichnet – das kostet spürbar Rechenzeit und ist deshalb auf Mittel und Niedrig aus
  (Touch-Geräte starten auf Mittel). Wasser im Burggraben und im Kanal spiegelt weiterhin nur den Himmel. Auf echter
  Grafikhardware ist der Aufwand nicht gemessen. Ohne echte Schatten (Stufe Niedrig) liegt unter jeder Figur ein weicher Fleck.
- **Gescannte Gegenstände:** Kisten, Fässer, Mülltonnen, Müllsäcke, Kartons, Betonsperren, Baumstümpfe, Stämme, Steine und
  Farne sind vereinfachte Scans von Poly Haven, ebenso Einrichtung in Sanatorium, Labor und Kanal (Rollstuhl, Bettgestell,
  Krücken, Stahlregal, Schreibtisch mit Mikroskop und Laborglas, Schubladenschrank, Wagen, Sackkarre, Stromerzeuger,
  Gasflasche, Feuerlöscher) und Pflanzen (Jungtannen, Brennnesseln, Unkraut). Am Schlossplatz stehen drei gescannte Baumarten. Die Tannen im Wald sind Bilder eines Scans auf zwei gekreuzten Flächen: aus der
  Entfernung echt, von direkt darunter als Flächen erkennbar. Fehlt eine Datei, baut das Spiel den alten Ersatz.
- **Sterben der Gegner:** Es gibt sechs Abläufe (Umfallen, Zusammensacken, auf die Knie und vornüber, Pirouette,
  Rückwärtstaumeln, Salto bei schweren Treffern aus der Nähe), dazu Zerreißen und Kriechen. Aufgenommen (CMU-Bewegungsdatenbank) sind
  mehrere schleppende Gangarten, drei Schläge, das Taumeln nach schweren Treffern und ein Sturz nach hinten; alles andere sind berechnete
  Bewegungen des Gerüsts. Es gibt keine Ragdoll-Physik: Leichen fallen nicht über Kanten
  und stützen sich nicht an Wänden ab.
- **Tiere:** Die Ratten sind ein gescanntes Modell (Poly Haven, CC0) in vier Fellhelligkeiten; es ist eine starre Figur
  ohne Beinbewegung, die beim Laufen leicht hüpft. Die laufende und stehende Katze ist ein Modell mit Skelett und
  aufgenommener Schrittfolge (Quaternius, CC0): die Vorlage ist ein kantiges Modell ohne Textur, sie wird beim Bau
  geglättet (`tools/katze.mjs`) und im Spiel mit Fell in vier Mustern, weißer Brust und Pfoten sowie Augen versehen.
  Aus der Nähe bleibt sie eine vereinfachte Figur (glatte Formen, keine Schnurrhaare, keine Mimik), und für die Flucht
  gibt es keine eigene Laufbewegung: die Schrittfolge wird nur schneller abgespielt. In Ruhe setzt sich die Katze hin;
  dafür dient eine gescannte Katzenstatue von Poly Haven, deren Stein durch Fell in der Farbe des Tiers ersetzt ist
  (die Augen sind geschlossen, die Katze döst). Der Wechsel zwischen beiden Figuren geschieht ohne Übergang. Fuchs und
  Rehe im Garten, Tauben, kreisende Vögel und Fledermäuse sind berechnete Figuren. Die Tiere flüchten vor Lärm
  und Explosionen und sind verwundbar.
- **Flammen und Explosionen:** Brände (Wracks, in Brand geschossene Wagen, Nachbrand einer Explosion) zeigen Bildfolgen
  aus einer Feuersimulation (CC0, siehe Lizenzliste) auf Flächen, die sich zur Kamera drehen; jede Fläche läuft mit eigenem
  Versatz und Tempo. Der Feuerball einer Explosion ist ebenfalls eine solche Bildfolge (aufquellen, zerreißen, schwarzer
  Rauch). Über Bränden im Freien steigt eine Rauchsäule aus simulierten Rauchballen auf, die wächst, abtreibt und sich
  auflöst; auch die Rauch- und Staubwölkchen der Teilchen tragen jetzt diese Rauchformen. Ein explodierter Wagen brennt
  aus: Lack, Scheiben, Leuchten und Kennzeichen verschwinden, es bleibt die verkohlte Karosserie, und das Feuer sinkt in
  einer halben Minute zu einem Schwelbrand herab (die Form der Karosserie bleibt unverbeult, Reifen und Räder bleiben
  stehen). Über den zwei nächsten Bränden flimmert die Luft. Es sind Bilder, kein berechnetes Feuer: die Flammen greifen
  nicht auf andere Gegenstände über, werfen kein eigenes Schattenspiel über das Flackerlicht hinaus und wiederholen sich
  nach rund drei Sekunden. Kerzen haben eine berechnete, ruhige Flamme. Sehr helle Glanzpunkte werden begrenzt, damit
  ein Explosionsblitz direkt an glänzendem Lack keinen Farbfehler im Bild erzeugt.
- **Aufgewirbelter Staub:** Schritte (deutlich erst im Sprint), Absprung und Landung, Schritte und Stürze der Gegner,
  aufschlagende Glieder, abprallende Granaten und der Mündungsknall dicht über dem Boden wirbeln Staub auf. Menge und
  Farbe richten sich nach dem Untergrund (viel auf Erde und Pflaster, wenig auf feuchtem Beton und Laborboden); im Wasser
  spritzt es stattdessen, bei Regen bleibt der Staub fast liegen. Der Staub sind Teilchen ohne Schatten und ohne Wind.
- **Handgranaten und Filmeffekte:** Die Granate (Taste G) hat einen Zeitzünder von 2,6 s ab dem Wurf, prallt von Wänden,
  Boden, Decke, Gegenständen und Gegnern ab und wirkt im Umkreis von 7,5 m; hinter einer Wand kommt nur ein Fünftel an.
  Sie lässt sich nicht „abkochen“ und zeigt keine Wurfbahn an. Fässer, Kisten und Fahrzeuge reagieren auf die Druckwelle;
  ein brennender Wagen explodiert nach 7 bis 11 Sekunden und steht danach als ausgebranntes Wrack da.
  Die Filmeffekte (Lichtstrahlen und Linsenreflexe bei Tag und Dämmerung, Lichtstreifen an hellen Stellen, Bewegungsunschärfe
  bei Schwenks, Zeitlupe nach großen Explosionen) lassen sich in den Einstellungen abschalten; dann bleibt auch der Blitz
  einer Explosion schwach. Bei niedriger Bildqualität sind sie aus. Druckwelle und Lichtstrahlen sind Bildschirmeffekte,
  keine berechnete Lichtausbreitung. Geprüft im Testbrowser ohne Grafikkarte; die Kosten auf echten Geräten sind nicht gemessen.
  Die Lichtstrahlen der tief stehenden Abendsonne werden mit 40 statt 24 Abtastschritten und einem gleichmäßigen Versatzmuster gerechnet
  und sind in der Dämmerung schwächer eingestellt als zuvor: durch Laub und Zäune hindurch zeigten sie ein unruhiges, gekräuseltes Muster.
  In Standbildern des Testbrowsers war dieses Muster nur schwach zu erkennen; ob es auf einem echten Bildschirm ganz verschwunden ist, ist nicht geprüft.
- **Schritte in Sektor 7:** Der Laborboden klang bei jedem Schritt nach Blech, weil unter den Schritt ein tiefer gestimmter Metalleinschlag gemischt war.
  Der ist entfernt; es bleibt ein trockener Schritt auf hartem Boden. Nicht angehört (die Entwicklungsumgebung hat keinen Ton).
- **Zäune im Eisenwerk:** Zwischen den Hallen standen an 72 Stellen gesperrte Felder ohne sichtbare Absperrung, die wie offene Durchgänge aussahen.
  Dort steht jetzt der Werkszaun. Auf dem Schlossplatz gibt es 22 ähnliche Stellen zwischen Häusern; sie sind noch offen.
- Der Schlossplatz ist nach den kennzeichnenden Merkmalen von Schloss Johannisburg aus dem Gedächtnis gebaut
  (roter Sandstein, Ecktürme mit welscher Haube, Zwerchhäuser, Steinkreuzfenster, trockener Graben mit Brücke),
  Fensterzahl und Portal frei gestaltet. Lage und Größe des Schlosses, der Graben und die gesamte Bebauung ringsum
  (rund 315 Gebäude im Umkreis von 330 m, darunter Stadthalle, Gerichte, Jesuitenkirche, St. Agatha) folgen dagegen dem
  amtlichen 3D-Gebäudemodell der Bayerischen Vermessungsverwaltung (LoD2, CC BY 4.0): echte Grundrisse, Wandhöhen und
  Dachformen. Nicht aus den Daten stammen Fenster, Türen, Läden, Farben und Materialien; sie sind je Haus erfunden,
  Ladenschilder ebenso. Das Gelände ist eingeebnet, Straßenverlauf, Bäume und Brunnen sind frei gesetzt.
  `tools/geodaten.py` erzeugt daraus `web/js/citygeo.js` (Spielfeldraster und Gebäude); die Felder für Gegner,
  Fahrzeuge und Fundstücke stehen in `tools/geodaten-felder.json`.
  Auf dem Platz stehen 31 Befallene in Gruppen (dazu Hinterhalt und Schlosshof); im Freien bemerken sie den Spieler
  aus 26 m statt 17 m, und weiter als 95 m entfernte Schläfer werden nicht gezeichnet.
- Das Werksgelände in Kapitel 6 steht an einem echten Ort (Laufach, Hauptstraße). Aus amtlichen Daten der Bayerischen
  Vermessungsverwaltung (CC BY 4.0) stammen: Grundrisse, Wandhöhen und Dachformen von rund 440 Gebäuden (LoD2), dazu aus
  den Luftbildern (DOP20) die Bodenart je Feld (Asphalt, Beton, Schotter, Gras), der Lauf des Bachs, die Farbe jeder
  Dachfläche und rund 400 Baumstandorte. Lage und Maße der Kranbahn sind aus dem Luftbild abgegriffen.
  Nicht aus den Daten stammen die Fassaden: Welche Halle Trapezblech trägt und welche Ziegel, wo Lichtbänder, Rolltore
  und Türen sitzen, ist nach Dachfarbe und Gebäudeart geschätzt und je Wand ausgewürfelt. Fotos vom Boden aus lagen
  nicht vor. Hof-Inventar (Rohrstapel, Gitterboxen, Mulden, Formkästen, Paletten), Zäune und Tore sind frei gesetzt,
  das Gelände ist eingeebnet. Die Handlung ist erfunden; Firmenname und Firmenzeichen kommen im Spiel nicht vor.
  `tools/laufach.py` erzeugt `web/js/laufachgeo.js`; Gegner, Fundstücke und Inventar stehen in `tools/laufach-felder.json`.
- Die Fotomaterialien zeigen echte Oberflächen, stammen aber nicht vom Schloss selbst; der Sandstein ist eine
  umgefärbte Aufnahme. Ausstattungsteile (Möbel, Laternen) haben weiterhin berechnete Oberflächen.
- Die Fahrzeuge sind im Code geformte Karosserien (Limousine, Kombi, Kastenwagen) ohne Vorbild einer Marke,
  keine Modelle aus Dateien. Ein frei verwendbares, realistisches Automodell war nicht zu finden (die freien
  Modelle sind Spielzeugstil oder zeigen Markenfahrzeuge mit ungeklärten Rechten). Deshalb sind sie berechnet:
  verrundete Karosserie mit Radlaufkanten, getönte durchsichtige Scheiben mit Innenraum (Sitze, Kopfstützen,
  Armaturenbrett, Lenkrad), Räder mit Speichenfelge und Bremsscheibe, gezeichnete Scheinwerfer und Rückleuchten,
  deutsche Kennzeichen mit erfundenen Nummern. Der Lack ist Metallic mit Flocken unter Klarlack; in Blech und
  Scheiben spiegelt sich ein Rundumbild des Levels, das beim Laden einmal über einem Fahrzeug nahe dem Start
  aufgenommen wird. Die Spiegelung ist also für alle Fahrzeuge dieselbe und folgt weder dem Standort des
  einzelnen Wagens noch bewegten Dingen. Aus der Nähe bleiben die Fahrzeuge einfacher als ein gescanntes Modell.

- Schulteransicht: Die Kamera steht rechts hinter der Figur und weicht Wänden, Decke und Boden aus; ganz an der
  Wand rückt sie so nah heran, dass die Figur ausgeblendet wird. Geschossen wird dorthin, wo das Fadenkreuz steht;
  der Schuss beginnt auf Höhe der Figur. Die Bewegung der Figur ist berechnet (Schrittfolge, Arme an der Waffe),
  keine aufgezeichnete Animation: Hände und Finger liegen nur ungefähr am Griff.
- Einschüsse: Fahrzeuge werden an ihrer echten Karosserie getroffen (Loch im Blech, Sprung in der Scheibe), Kisten
  an ihren Flächen, Tonnen und Türen an ihrer Oberfläche. Übrige Ausstattung (Marktstände, Absperrungen, Möbel) hat
  weiterhin eine runde Trefferhülle; Löcher können dort knapp vor der Oberfläche sitzen. Ein Wagen qualmt ab
  etwa der Hälfte des Schadens und brennt nach rund 13 Pistolentreffern, 10 Gewehrtreffern, einer Revolvertrommel
  oder drei Schrotladungen; er explodiert nicht.
- Alle Klänge sind berechnet, keine Aufnahmen. Schüsse, Nachladen und die Stimmen der Befallenen sind aus mehreren
  Schichten aufgebaut, erreichen aber nicht die Qualität echter Aufnahmen.
- Ton auf iPhone und iPad: Das Spiel meldet sich als Wiedergabe an, damit es auch bei aktivem Stummschalter
  klingt. Auf einem echten Gerät ist das nicht geprüft. Unter *Einstellungen → Ton prüfen* gibt es einen Testton.
- Bildrate und Schärfe: Das Bild wird immer in der Auflösung des Bildschirms ausgegeben. Die Szene selbst wird mit
  begrenzter Bildpunktzahl gerechnet (Niedrig 2,6 · Mittel 4,2 · Hoch 6,2 · Ultra 12,5 Millionen) und im letzten Schritt
  bikubisch hochgerechnet und nachgeschärft. Eine Regelung misst die Bildzeit: unter etwa 54 Bildern je Sekunde nimmt sie
  die Rechenauflösung zurück (bis 55 %, Ultra 60 %) und schaltet dazwischen die Spiegelung ab; herauf geht es erst nach
  10 flüssigen Sekunden, nach einem gescheiterten Versuch doppelt so lange. Das Ergebnis wird je Bildschirm gemerkt.
  Schattenbilder von Sonne/Mond und Lampen werden abwechselnd erneuert (Ultra: jedes Bild). *Einstellungen → Bildrate anzeigen*
  zeigt Bilder je Sekunde, das längste Bild und beide Auflösungen. Auf echter Hardware ist das nicht gemessen – die
  Prüfumgebung hat keine Grafikkarte; `tools/leistung.mjs` prüft nur die Regelung mit vorgegebenen Bildzeiten.
- Bildqualität: *Ultra* rendert in voller Bildschirmauflösung (bis 3-fach, auf gewöhnlichen Bildschirmen 1,5-fach
  überabgetastet) mit Kantenglättung und Verschattung in voller Auflösung; es ist für Rechner mit eigener
  Grafikkarte gedacht. 2K-Texturen und Relieftiefe gibt es auf *Hoch* und *Ultra* (auf Touch-Geräten 2K nur auf *Ultra*).
  Umgebungsverschattung läuft auf *Hoch* und *Ultra*; Schatten von Deckenlampen auf *Mittel* (eine Lampe)
  und *Hoch* (zwei); Lichtkegel auf *Mittel* und *Hoch*. Wie flüssig *Hoch* auf echten Geräten läuft, ist ungeprüft.
- Getestet nur in Chromium ohne Grafikkarte. Safari, iPhone, iPad und echte Leistung sind ungeprüft.
- Die Figuren sind handmodellierte Spielfiguren (rund 8 000 Dreiecke), keine Fotoscans; die Hände der
  Spielfigur und der Endgegner sind weiterhin berechnet. Die Bewegungen stammen aus dem Spiel, nicht aus
  aufgezeichneten Bewegungsdaten, und die Finger der Gegner greifen nicht um ihre Waffen.
- Der Revolver ist ein langläufiges Fantasiemodell im Stil alter Perkussionsrevolver, kein Nachbau eines .44 Magnum.
- Lizenzen: Die Angaben zu den Waffen stammen aus der Herkunftsliste der Sammlung fc-weapons; die Seiten der
  Urheber waren beim Einbau nicht erreichbar. Vor einer Veröffentlichung dort nachsehen.
