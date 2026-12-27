// Klangtest im Hauptmenü: jeder Klang einzeln zum Anhören – so wie er im Spiel gemischt wird und jede Aufnahme für sich.
import { Audio } from './audio.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const P = () => Audio.front(2.5);
// „Wie im Spiel“: Überschrift, dann [Beschriftung, Aktion]
const GAME = [
  ['Schüsse', [['Pistole', () => Audio.shot('pistol')], ['Maschinenpistole', () => Audio.shot('smg')], ['Sturmgewehr', () => Audio.shot('rifle')], ['Schrotflinte', () => Audio.shot('shotgun')], ['Revolver', () => Audio.shot('magnum')],
    ['Ort: im Freien', () => { Audio.open = true; Audio.setReverb(2.6, 0.2); }], ['Ort: Innenraum', () => { Audio.open = false; Audio.setReverb(1.6, 0.3); }], ['Leer', () => Audio.dry_()], ['Hülse fällt', () => Audio.shell('pistol')], ['Messer', () => Audio.swing()]]],
  ['Nachladen', [['Magazin wechseln', async () => { Audio.click('magout'); await wait(500); Audio.click('magin'); await wait(450); Audio.click('rack'); }], ['Schrotflinte repetieren', async () => { Audio.click('pump1'); await wait(280); Audio.click('pump2'); }],
    ['Patrone einschieben', () => Audio.click('shell')], ['Trommel', () => Audio.click('cyl')]]],
  ['Explosion und Granate', [['Explosion', () => Audio.explosion(Audio.front(7), 1)], ['Wagen explodiert', () => Audio.explosion(Audio.front(9), 1.3)], ['Splint ziehen', () => Audio.pin()], ['Granate prallt auf', () => Audio.bounce(P(), 1)], ['Donner', () => Audio.thunder()]]],
  ['Schritte', [['Fliesen', () => Audio.step('tile', false)], ['Beton', () => Audio.step('concrete', false)], ['Metall', () => Audio.step('metal', false)], ['Erde', () => Audio.step('dirt', false)], ['Wasser', () => Audio.step('water', false)],
    ['Rennen', async () => { for (let i = 0; i < 6; i++) { Audio.step('concrete', true); await wait(290); } }], ['Zombie geht', async () => { for (let i = 0; i < 5; i++) { Audio.estep(P(), false, 'tile'); await wait(520); } }]]],
  ['Stimmen der Befallenen', [['Stöhnen', 'moan'], ['Ächzen', 'groan'], ['Knurren', 'growl'], ['Bemerkt dich', 'alert'], ['Kreischen', 'shriek'], ['Brüllen', 'roar'], ['Endgegner', 'boss'], ['Sterben', 'die'], ['Röcheln', 'gurgle'], ['Schmerz', 'pain'], ['Biss', 'bite'], ['Spucken', 'spit']]
    .map(([l, k]) => [l, () => Audio.voice(P(), k)])],
  ['Treffer', [['Fleisch', 'flesh'], ['Metall', 'metal'], ['Blech', 'car'], ['Glas', 'glass'], ['Holz', 'wood'], ['Stein', 'stone']].map(([l, k]) => [l, () => Audio.impact(P(), k)])
    .concat([['Kopfschuss', () => Audio.headshot()], ['Blut spritzt', () => Audio.splat(P())], ['Selbst getroffen', () => Audio.hurt()], ['Tür', () => Audio.door(P(), false)], ['Schwere Tür', () => Audio.door(P(), true)]])],
  ['Tiere', [['Krähe', () => Audio.caw(P())], ['Vögel', () => Audio.chirp(P())], ['Tauben fliegen auf', () => Audio.clatter(P())], ['Eule', () => Audio.owl(P())], ['Katze', () => Audio.hiss(P())], ['Fledermaus', () => Audio.batsq(P())]]],
  ['Musik (Kevin MacLeod)', [['Stadt: Bent and Broken', () => Audio.demo('city')], ['Innenräume: Unseen Presence', () => Audio.demo('inside')], ['Kanal und Wald: Ossuary 6', () => Audio.demo('wild')], ['Kampf: Zombie Chase', () => Audio.demo('fight')], ['Endkampf: Death and Axes', () => Audio.demo('boss')], ['Berechnete Begleitung', () => Audio.demo('score')], ['Schock-Akzent', () => Audio.stinger()], ['Menümusik: Zombie Hoodoo', () => Audio.demo('off')]]],
];
// Einzelne Aufnahmen nach Namensanfang gruppiert
const RAW = [['Schüsse', /^gs_/], ['Schuss-Nachhall', /^gt_/], ['Explosionen', /^(ex_|fw_|crash_)/], ['Stimmen: Knurren und Stöhnen', /^(zg_|zm_|zo_)/], ['Stimmen: Brüllen', /^zr_/], ['Stimmen: Grunzen und Keuchen', /^(pg_|ga_)/], ['Schritte', /^fs_/],
  ['Einschläge', /^(im_|sq_|slam_)/], ['Waffengriffe und Hülsen', /^(rl_|mclick|mlatch|casing_|knife_|swish_)/], ['Türen', /^(door_|creak_)/], ['Umgebung', /^(wind_|rain_|crickets_|fire_|thunder_|drip_|twig_|splash_)/],
  ['Tiere', /^(bird_|crow_|owl_|cat_|flap_|dog_)/], ['Musik', /^(mu_|sting_|drum_)/]];
let built = 0;
function chip(label, fn) { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = label; b.addEventListener('click', () => { Audio.init(); try { fn(); } catch (e) { console.error(e); } }); return b; }
function block(box, title, items) { if (!items.length) return; const h = document.createElement('h3'); h.textContent = title; const row = document.createElement('div'); row.className = 'chips'; for (const [l, f] of items) row.appendChild(chip(l, f)); box.appendChild(h); box.appendChild(row); }
export function openSoundTest() {
  Audio.init(); const names = Audio.names(), box = $('snd-list'); $('snd-state').textContent = names.length ? `${names.length} Aufnahmen geladen.` : 'Die Aufnahmen werden noch geladen – bitte kurz warten und den Klangtest erneut öffnen. Bis dahin spielen die berechneten Klänge.';
  if (built === names.length + 1) return; built = names.length + 1; box.innerHTML = '';
  const t = document.createElement('p'); t.className = 'fine'; t.textContent = 'Wie im Spiel: so, wie die Klänge dort gemischt werden. Manche wechseln bei jedem Druck die Aufnahme.'; box.appendChild(t);
  for (const [title, items] of GAME) block(box, title, items);
  if (names.length) { const t2 = document.createElement('p'); t2.className = 'fine'; t2.textContent = 'Einzelne Aufnahmen: jede für sich und unverändert. Der Name steht auf der Schaltfläche – so lässt sich genau sagen, welche nicht passt.'; box.appendChild(t2);
    const rest = new Set(names); for (const [title, re] of RAW) { const g = names.filter((n) => re.test(n)); g.forEach((n) => rest.delete(n)); block(box, title, g.map((n) => [n, () => Audio.play(n)])); }
    block(box, 'Sonstige', [...rest].map((n) => [n, () => Audio.play(n)])); }
}
export function closeSoundTest() { Audio.demo('off'); }
