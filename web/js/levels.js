// Kapiteldaten. Kartenlegende:
//  # Wand   % zweite Wandart   . Boden   w Wasser   P Start   E Ausgang
//  D Tür    R rote Tür   U blaue Tür   x rote Karte   y blaue Karte
//  z Befallener   r Hetzer   s Speier   b Koloss   B Endgegner
//  1 2 9 Hinterhalt-Spawnpunkte (Gruppen)
//  a Pistolenmunition   h Schrot   m MP-Munition   f Gewehrmunition   g Magnum   + Verbandskasten   * Handgranate
//  S Schrotflinte   M Maschinenpistole   A Sturmgewehr   X Revolver
//  (Waffen stehen auf einem Sockel unter einer Lichtsäule; die nächste, die noch fehlt, zeigt eine Marke im Bild)
//  L Lampe   l flackernde Lampe   e Warnleuchte   n Dokument
//  c Kiste   o Explosivfass   T Tisch/Liege   p Säule   t Baum   q Grabstein
//  Nur Ausstattung (dressing.js): C Auto   V Rettungswagen   W brennendes Wrack   K Betonsperre   G Marktstand   Z Sanitätszelt   F Brunnen   J Turm (im Mauerwerk)

import { CITY_MAP, CITY_GEO } from './citygeo.js';
import { LAUFACH_MAP, LAUFACH_GROUND, LAUFACH_GEO } from './laufachgeo.js';

export const LEVELS = [
  {
    id: 'city', tod: true, theme: 'city', face: 0,
    title: 'Schlossplatz', chapter: 'Kapitel 1', sub: 'Aschaffenburg · Schlossplatz · Tag 1 des Ausbruchs',
    brief: 'In Aschaffenburg ist das Aschenfieber ausgebrochen. Die Kranken werden grau, dann still, dann fallen sie über die Lebenden her. Alle Spuren führen zum Sanatorium Kaltenbrunn im Spessart, und von dort kommt seit Stunden kein Funkspruch mehr. Du gehörst zum Seuchenschutzkommando ASCHE. Der Sammelpunkt vor Schloss Johannisburg ist überrannt: Marktstände, Einsatzwagen, ein Sanitätszelt, niemand mehr am Funk. Dein Hubschrauber nach Kaltenbrunn wartet im Schlosshof, das Schlosstor ist verriegelt. Die Zugangskarte hatte der Einsatzleiter im Sanitätszelt. Du hast eine Pistole und ein Messer.',
    map: CITY_MAP, geo: CITY_GEO, // Raster und Gebäude stammen aus dem amtlichen 3D-Gebäudemodell, siehe tools/geodaten.py
    groups: { 1: ['r', 'z', 'z', 'r', 'z', 'z', 'r'], 2: ['z', 'r', 'z'], 9: ['z', 'z'] },
    triggers: { 'key:x': [1], 'door:R': [2, 9] },
    objectives: { start: 'Finde die Zugangskarte im Sanitätszelt', 'key:x': 'Öffne das Schlosstor', 'door:R': 'Durchquere den Schlosshof zum Hubschrauber' },
    notes: [],
  },
  {
    id: 'sanatorium', theme: 'sanatorium', face: -Math.PI / 2,
    title: 'Ostflügel', chapter: 'Kapitel 2', sub: 'Sanatorium Kaltenbrunn · 02:14 Uhr',
    brief: 'Der Hubschrauber hat es nicht bis zum Landeplatz geschafft. Beim Anflug auf das Sanatorium Kaltenbrunn ist etwas in den Rotor geraten, dann kamen die Bäume. Du bist als Einziger aus dem Wrack gekrochen. Es ist Nacht, das Haus ist dunkel, und hinter den Fenstern bewegt sich etwas. Was du auf dem Schlossplatz gefunden hast, hast du noch bei dir. Finde einen Weg in den Keller.',
    map: [
      '##########################',
      '#P..#.....l.....#a.#.....#',
      '#...D........z..#..#..z.+#',
      '#.L.#......1....#.n#.....#',
      '#####..###D###..#D##..L..#',
      '#+.c#..#.....#..........o#',
      '#...D..#..L.z#..####R#####',
      '#.z.#..#.*...#..#c......##',
      '#####..#h....#..#..L*...##',
      '#......#######..#......E##',
      '#.l...........1z##########',
      '#......####D####.....#x..#',
      '###D####.......#..l..#...#',
      '#.....c#...L...D.....D.L.#',
      '#..L...#.z.....#.....#..a#',
      '#.....S#....c.o#..r..#####',
      '#a.z..1#.......#.....#####',
      '##########################',
    ],
    groups: { 1: ['z', 'z', 'r'] },
    triggers: { 'key:x': [1] },
    objectives: { start: 'Finde die rote Schlüsselkarte', 'key:x': 'Öffne die rote Tür zum Treppenhaus', 'door:R': 'Erreiche das Treppenhaus' },
    notes: [
      { title: 'Stationsbuch, Nachtschicht', text: 'Patient 14 hat seit drei Tagen Fieber. Die Haut wird grau und rissig, wie kalte Asche. Er spricht nicht mehr. Er steht nur am Fenster und atmet.\n\nDr. Halvard sagt, wir sollen die Tür verriegeln und niemandem etwas sagen. Die Schrotflinte des Hausmeisters liegt im Lager im Südwesten. Ich hoffe, wir brauchen sie nicht.' },
    ],
  },
  {
    id: 'sewer', theme: 'sewer', face: -Math.PI / 2,
    title: 'Die Kanäle', chapter: 'Kapitel 3', sub: 'Entwässerungssystem · 03:02 Uhr',
    brief: 'Das Treppenhaus endet in den alten Entwässerungskanälen unter dem Sanatorium. Das Wasser steht knöcheltief und bremst dich. Manche Befallene haben sich verändert: Sie speien ätzenden Schleim. Weich den Geschossen aus.',
    map: [
      '############################',
      '#P.l...#wwwwwwwwwww#..a.+..#',
      '#......D.....l.....D.*.s...#',
      '#..c...#wwwwwwwwwww#.L.....#',
      '###D####ww#######ww####R####',
      '#.....##ww#..M..#ww#.......#',
      '#.z.L.##ww#.....#ww#..o.z..#',
      '#.....##ww##D####ww#...L...#',
      '#h....D.wwwwwwwwwww#..*....#',
      '#######.wwwwwwwwwww#o.....y#',
      '#.....#.....l.....2#########',
      '#.n.L.D.z.......z.......1..#',
      '#.....####D####U####.####..#',
      '#+...a#...1...#....#.#m.#.l#',
      '#######.L.....#.L..#.#..D..#',
      '#x..s.D....s..#..z.#.#+.#..#',
      '#.....#.......#...E#.####.2#',
      '#2.o..#c..r..a#....#......z#',
      '############################',
    ],
    groups: { 1: ['z', 'r', 'z'], 2: ['r', 's', 'z', 'r'] },
    triggers: { 'key:x': [1], 'key:y': [2] },
    objectives: { start: 'Finde die rote Schlüsselkarte', 'key:x': 'Die rote Tür liegt im Nordosten', 'key:y': 'Öffne die blaue Schleuse zum Labor' },
    notes: [
      { title: 'Wartungsprotokoll', text: 'Pumpe 3 ist wieder verstopft. Diesmal war es kein Laub. Es sah aus wie Wurzeln, aber es war warm und hat gezuckt, als ich es herausgezogen habe.\n\nDie Leute vom Labor zahlen gut dafür, dass wir nicht fragen, was sie nachts in die Kanäle kippen. Die Maschinenpistole vom Werkschutz liegt im Pumpenraum in der Mitte. Nur für den Fall.' },
    ],
  },
  {
    id: 'lab', theme: 'lab', face: -Math.PI / 2,
    title: 'Sektor 7', chapter: 'Kapitel 4', sub: 'Forschungslabor · 03:51 Uhr',
    brief: 'Unter dem Sanatorium liegt ein Labor, das auf keinem Plan verzeichnet ist. Hier wurde der Erreger gezüchtet. Die Notstromversorgung läuft, die Sicherheitstüren sind verriegelt. Achte auf die Kolosse: Wenn sie brüllen, stürmen sie los. Weich zur Seite aus.',
    map: [
      '##############################',
      '#P..#...2..e......#....#.....#',
      '#...D.............D..T.#..b..#',
      '#.L.#..pp....pp...#....U.....#',
      '##D##.............#.L..#..L.E#',
      '#...#..pp....pp.z.#....#.....#',
      '#.a.#......e......##D#########',
      '#..z#####D####D####.....#y.o.#',
      '#####.....#......#..l...R....#',
      '#+..D..L..#..T.L.#......#....#',
      '#...#.*...#......#.z....######',
      '#.r.#..T..#.z....###D####....#',
      '#####.....#....A.#......#..1.#',
      '#m..D....z###D####..e...D....#',
      '#..1#####.........#.....#.f.+#',
      '#####x..#....l....#b..T.######',
      '#.2.#...D....*....#.....#f.h.#',
      '#...D.r.#..o..c.s.D.....D....#',
      '##############################',
    ],
    groups: { 1: ['r', 'r', 'z'], 2: ['b', 'r', 's'] },
    triggers: { 'key:x': [1], 'key:y': [2] },
    objectives: { start: 'Finde die rote Schlüsselkarte', 'key:x': 'Hol die blaue Karte hinter der roten Tür', 'key:y': 'Die blaue Tür führt zum Lastenaufzug' },
    notes: [
      { title: 'Dr. Halvard, Tonprotokoll 31', text: 'Der Erreger tötet den Wirt nicht. Er ersetzt ihn. Zelle für Zelle, bis nur noch die Form übrig ist.\n\nProbandin Null ist aus der Kammer ausgebrochen und in die alte Kapelle im Garten gekrochen. Sie wächst noch. Die leuchtenden Geschwüre sind ihre Schwachstelle. Ich habe das Sturmgewehr im Hauptlabor gelassen. Wer das hier hört: Verbrennt alles.' },
    ],
  },
  {
    id: 'garden', theme: 'forest', face: -Math.PI * 0.75,
    title: 'Der Garten', chapter: 'Kapitel 5', sub: 'Klostergarten · 04:40 Uhr',
    brief: 'Der Lastenaufzug bringt dich in den verwilderten Garten hinter dem Sanatorium. Es regnet. Hinter dem Friedhof steht die Ruine der Kapelle, und darin wartet Probandin Null. Die Karte für das Kapellentor liegt irgendwo im Wald. Nimm alles mit, was du findest.',
    map: [
      '##############################',
      '#P...t....t...#..............#',
      '#..........z..#..q.q..q.q.z..#',
      '#.t...t.......#.......b......#',
      '#......c..t...D..q.q..q.q....#',
      '#..t.....r...t#.....l........#',
      '#.....t..a....#..q.q..q.r..+.#',
      '#.l........t..#.s............#',
      '#...t.z.......####..##########',
      '#.........t.....#..#%%%%%%%%%#',
      '#.t..o.....z....#..#%9.....9%#',
      '#...*..t......t.#..#%.p...p.%#',
      '#..1.......1.*..#l.R....B..E%#',
      '#....t..s.....t.#..#%.p...p.%#',
      '#.t.......t.....#..#%9.....9%#',
      '#......z......X.#2a#%%%%%%%%%#',
      '#h..t...l.t...x.#+f###########',
      '##############################',
    ],
    groups: { 1: ['r', 'r', 'b'], 2: ['z', 'r'], 9: ['z', 'r', 'z', 'r'] },
    triggers: { 'key:x': [1], 'door:R': [2], 'boss:70': [9], 'boss:40': [9] },
    objectives: { start: 'Finde die Karte für das Kapellentor', 'key:x': 'Geh durch den Friedhof zur Kapelle', 'door:R': 'Töte Probandin Null', 'boss:dead': 'Verlasse die Kapelle durch das Osttor zum Landeplatz' },
    notes: [],
  },
  {
    // Werksgelände in Laufach: Raster, Gebäude, Bodenarten und Baumbestand stammen aus dem amtlichen 3D-Gebäudemodell und den amtlichen Luftbildern, siehe tools/laufach.py.
    // Der Ort ist echt, die Geschichte erfunden: Das Werk ist nur Schauplatz, mit dem Ausbruch hat es nichts zu tun.
    // open: im Kapitelmenü von Anfang an wählbar
    id: 'works', open: true, tod: true, theme: 'city', face: -Math.PI / 2, over: { door: 'rust', step: 'concrete' },
    title: 'Eisenwerk', chapter: 'Kapitel 6', sub: 'Laufach im Spessart · Hauptstraße · Tag 2 des Ausbruchs',
    brief: 'Der Hubschrauber kommt nicht weit. Über dem Spessart fällt die Treibstoffanzeige, und im Maintal brennt jeder Landeplatz. Der Pilot setzt dich auf der Hauptstraße von Laufach ab und dreht ab, solange er noch kann. Am Bahndamm hinter dem Eisenwerk wartet der letzte Evakuierungszug, und er wartet nicht lange. Die Straßen nach Süden sind gesperrt. Der einzige Weg führt mitten durch das Werk: durch das Haupttor in den Hof, über den Bach und am Schrottplatz entlang zu den Gleisen. Die Frühschicht ist nie nach Hause gegangen. Das Tor am Bach hat der Werkschutz verriegelt, und seine Torkarte liegt irgendwo im Hof.',
    map: LAUFACH_MAP, ground: LAUFACH_GROUND, geo: LAUFACH_GEO,
    groups: { 1: ['r', 'z', 'z', 'r', 'z', 'r'], 2: ['z', 'r', 'z', 'z'], 9: ['r', 'z', 'b'] },
    triggers: { 'key:x': [1], 'door:R': [2, 9] },
    objectives: { start: 'Finde die Torkarte des Werkschutzes im Werkshof', 'key:x': 'Öffne das Tor am Bach im Osten des Hofs', 'door:R': 'Folge dem Weg am Schrottplatz entlang zum Bahndamm' },
    notes: [
      { title: 'Pförtnerbuch, Haupttor', text: '05:40 Uhr. Frühschicht vollzählig eingetroffen. Drei Mann mit Fieber gemeldet, alle drei wollten trotzdem an den Ofen.\n\n07:15 Uhr. Die Polizei sperrt die Hauptstraße in beide Richtungen. Niemand darf hinaus. Im Radio heißt es, in Aschaffenburg sei es schlimmer.\n\n09:30 Uhr. Aus der Gießhalle kommt kein Lärm mehr. Ich habe dort angerufen. Es hat jemand abgenommen und nur geatmet.' },
      { title: 'Zettel am Schlüsselkasten', text: 'An alle vom Werkschutz: Das Tor am Bach bleibt zu, bis die Bundeswehr da ist. Wer hinüber zum Schrottplatz muss, holt sich die rote Torkarte hier und bringt sie wieder zurück.\n\nDas Gewehr aus dem Wachlokal habe ich an die Hauptstraße mitgenommen. Die Schrotflinte liegt beim Pförtner. Geht nicht allein.' },
      { title: 'Aushang der Evakuierungsleitung', text: 'Sammelstelle Laufach. Der letzte Zug Richtung Würzburg hält außerplanmäßig am Bahndamm südlich des Eisenwerks. Zugang nur über das Werksgelände: am Schrottplatz vorbei und die östliche Werksgasse hinunter.\n\nKeine Verletzten mit grauer Haut in den Zug lassen. Wer hustet, bleibt draußen. Es tut uns leid.' },
    ],
  },
];

export const ENDING = 'Am Bahndamm steht der Zug mit laufendem Diesel. Ein Soldat leuchtet dir in die Augen, auf die Hände, auf den Hals, dann winkt er dich durch. Die Tür schlägt zu, und die Hallen des Eisenwerks ziehen am Fenster vorbei.\n\nHinter Laufach steigt die Strecke in den Spessart. Im Westen, über dem Maintal, steht Rauch über den Türmen von Schloss Johannisburg. Im Wagen spricht niemand. Deine Hände sind grau vom Ruß. Du hoffst, dass es Ruß ist.';
