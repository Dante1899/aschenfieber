# Aschenfieber herunterladen und installieren

Aschenfieber ist ein Survival-Horror-Shooter aus der Ich-Perspektive. Das Spiel zeigt drastische Gewalt und ist **nur für Erwachsene (ab 18)**.

| System | Fertiges Paket | Weg |
|---|---|---|
| Windows 10 / 11 (64 Bit) | ja | ZIP herunterladen, entpacken, starten – siehe [Windows](#windows) |
| macOS 13 oder neuer | ja (nicht signiert, auf keinem Mac erprobt) | ZIP herunterladen, einmal freigeben, starten – oder selbst bauen mit Xcode; siehe [Mac](#mac) |
| iPhone / iPad (iOS 16 oder neuer) | nein | selbst bauen mit Xcode – siehe [iPhone und iPad](#iphone-und-ipad) |

## Windows

**Voraussetzungen:** Windows 10 oder 11 (64 Bit), eine Grafikkarte mit aktuellem Treiber, rund 700 MB freier Speicher.
Eine Installation, Administratorrechte oder eine Internetverbindung beim Spielen sind nicht nötig.

1. **Herunterladen:** [Aschenfieber-Windows-x64.zip](https://github.com/henryupmeyer-cloud/aschenfieber/raw/main/downloads/Aschenfieber-Windows-x64.zip) (rund 222 MB).
   Die Datei liegt im Ordner [`downloads/`](downloads) des Projekts; dort führt die Schaltfläche *Download raw file* zum selben Ziel.
2. **Entpacken:** Rechtsklick auf die ZIP-Datei → *Alle extrahieren…* → Zielordner wählen, zum Beispiel `Dokumente\Spiele`.
   Das Spiel nicht direkt aus der ZIP-Datei starten – es findet dann seine Dateien nicht.
3. **Starten:** Im entpackten Ordner `Aschenfieber-win32-x64` die Datei `Aschenfieber.exe` doppelklicken.
4. **Warnung beim ersten Start:** Das Programm ist nicht signiert. Windows zeigt deshalb „Der Computer wurde durch Windows geschützt“.
   Auf *Weitere Informationen* klicken, dann auf *Trotzdem ausführen*. Das ist nur beim ersten Start nötig.

**Bedienung des Fensters**

- Das Spiel startet im Vollbild. **F11** oder **Alt + Eingabe** schaltet zwischen Vollbild und Fenster um.
- Im Hauptmenü beendet *Spiel beenden* das Programm.
- Start im Fenster: Verknüpfung zu `Aschenfieber.exe` anlegen und am Ende des Ziels ` --fenster` anhängen.

**Spielstand:** liegt unter `%APPDATA%\Aschenfieber` (in die Adresszeile des Explorers eingeben).

**Aktualisieren:** die neue ZIP-Datei herunterladen, den alten Programmordner löschen, den neuen entpacken. Der Spielstand bleibt erhalten.

**Entfernen:** den Programmordner löschen; wer auch den Spielstand entfernen will, zusätzlich den Ordner `%APPDATA%\Aschenfieber`.

## Mac

### Fertiges Paket

- Macs mit M-Prozessor (Apple Silicon): [Aschenfieber-Mac-AppleSilicon.zip](https://github.com/henryupmeyer-cloud/aschenfieber/raw/main/downloads/Aschenfieber-Mac-AppleSilicon.zip) (rund 198 MB)
- ältere Macs mit Intel-Prozessor: [Aschenfieber-Mac-Intel.zip](https://github.com/henryupmeyer-cloud/aschenfieber/raw/main/downloads/Aschenfieber-Mac-Intel.zip) (rund 202 MB)

Welcher Mac es ist, steht im Apfel-Menü unter *Über diesen Mac* („Chip: Apple M…“ oder „Prozessor: Intel“).

1. ZIP-Datei herunterladen und doppelklicken, `Aschenfieber.app` in den Ordner *Programme* ziehen.
2. Die App ist nicht von Apple signiert und nicht notarisiert. macOS meldet beim ersten Start deshalb
   „Aschenfieber ist beschädigt“ oder „kann nicht geöffnet werden“. Einmal im Programm *Terminal* freigeben:

   ```
   xattr -cr /Applications/Aschenfieber.app
   ```

   Der Befehl entfernt nur die Markierung „aus dem Internet geladen“ von dieser einen App.
3. `Aschenfieber.app` doppelklicken. Befehl + Q beendet, Ctrl + Befehl + F schaltet das Vollbild.

Der Spielstand liegt unter `~/Library/Application Support/Aschenfieber`. Dieses Paket ist dieselbe Hülle wie unter Windows
(Electron mit dem fertigen Spiel), nicht die mit Xcode gebaute App. Wer das Spiel ohne Terminal-Schritt weitergeben will,
braucht eine Signatur mit einem Apple-Entwicklerkonto.

### Selbst bauen mit Xcode

Mit Xcode (kostenlos im Mac App Store) entsteht die eigentliche Mac-App:

1. Auf der [Startseite des Projekts](https://github.com/henryupmeyer-cloud/aschenfieber) *Code* → *Download ZIP* wählen und die Datei entpacken.
2. `apple/Aschenfieber.xcodeproj` mit Xcode 15 oder neuer öffnen.
3. Links das Projekt *Aschenfieber* anklicken, unter *Signing & Capabilities* bei *Team* die eigene Apple-ID wählen
   (*Add an Account…*, falls noch keine eingetragen ist) und die Bundle-ID `com.example.aschenfieber` in etwas Eigenes ändern.
4. Oben als Ziel *My Mac* wählen und auf ▶ klicken.

Das fertige Programm liegt danach im Bau-Ordner von Xcode (*Product* → *Show Build Folder in Finder*) und lässt sich in den Ordner *Programme* ziehen.

## iPhone und iPad

Wie beim Mac, nur mit angeschlossenem Gerät:

1. Schritte 1 bis 3 wie oben.
2. iPhone oder iPad per Kabel anschließen und am Gerät dem Computer vertrauen.
3. Auf dem Gerät unter *Einstellungen → Datenschutz & Sicherheit → Entwicklermodus* den Entwicklermodus einschalten.
4. In Xcode oben das Gerät als Ziel wählen und auf ▶ klicken.
5. Beim ersten Start am Gerät unter *Einstellungen → Allgemein → VPN & Geräteverwaltung* dem eigenen Entwicklerprofil vertrauen.

Mit einer kostenlosen Apple-ID läuft die App sieben Tage und muss dann neu aus Xcode gestartet werden; mit einer
Mitgliedschaft im Apple Developer Program ein Jahr.

## Steuerung in Kürze

| Aktion | Tastatur und Maus | Gamepad |
|---|---|---|
| Bewegen / Umsehen | W A S D / Maus | linker / rechter Stick |
| Schießen / Zielen | linke / rechte Maustaste | RT / LT |
| Nachladen | R | X |
| Waffe wechseln | 1–6, Mausrad, Tab | LB / RB |
| Handgranate | G | Steuerkreuz rechts |
| Springen / Sprinten | Leertaste / Umschalt | Y / L3 |
| Benutzen / Verbandskasten | E / Q | A / B |
| Lampe | F | Steuerkreuz oben |
| Ansicht (Ego oder Schulter) | C | Ansicht-Taste |
| Pause | Esc oder P | Start |

Auf iPhone und iPad wird über Tasten auf dem Bildschirm gesteuert. Die vollständige Belegung steht im Spiel unter *Steuerung*.

## Wenn es ruckelt oder unscharf wirkt

- Im Spiel unter *Einstellungen → Grafik* eine Stufe niedriger wählen (*Automatisch* wählt am Computer *Hoch*).
- *Einstellungen → Bildrate anzeigen* einschalten: oben rechts stehen dann Bilder je Sekunde und die berechnete Auflösung.
  Das Spiel senkt die Rechenauflösung von selbst, bis es flüssig läuft, und merkt sich das je Bildschirm.
- Unter Windows den Grafiktreiber aktualisieren. Bei Notebooks mit zwei Grafikkarten in den Windows-Einstellungen unter
  *System → Bildschirm → Grafik* für `Aschenfieber.exe` *Hohe Leistung* wählen.
- Kein Ton: unter *Einstellungen → Ton prüfen* den Testton abspielen; auf iPhone und iPad den Stummschalter ausschalten.

## Stand der Erprobung

Das Windows-Paket wurde unter Linux gebaut und dort automatisiert geprüft (Laden, Kapitelstart, Vollbild, Beenden, Spielstand).
Unter Windows selbst ist es noch nicht erprobt. Die mit Xcode gebaute Mac-Fassung läuft nach Rückmeldung auf einem Mac; das fertige Mac-Paket zum Herunterladen
wurde unter Linux gebaut und auf keinem Mac gestartet (geprüft sind nur Aufbau der App, Prozessorart und die Signaturangaben der Programme). iPhone und iPad sind ungeprüft.
Fehler bitte unter [Issues](https://github.com/henryupmeyer-cloud/aschenfieber/issues) melden.

## Lizenzen

Die Quellen und Lizenzen aller Modelle, Texturen, Tonaufnahmen und Musikstücke stehen in
[`web/assets/LIZENZEN.md`](web/assets/LIZENZEN.md). Die Begleitmusik stammt von Kevin MacLeod (incompetech.com), CC BY 4.0.
