// The host's own tips in the house guide read by rules, in the six languages (engine/src/modules/info/README.md, rule 25;
// Yohann, 8 Dec 2026, after his test: "a lot of the text is repeated" and "Heating: All rooms ... I would have expected you
// to interpret it and not just put it on the living room"). The generator (engine/scripts/generate-site.py) on made-up
// answers, his four lines and his rooms; the site folder is removed after.   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
let n = 0;
function generate(answers, src = 'en') {
  const dir = mkdtempSync(join(tmpdir(), 'gen-tips-')), slug = `zz-test-housetips-${process.pid}-${++n}`, site = resolve(ROOT, 'sites', slug);
  try {
    mkdirSync(join(dir, 'uploads'));
    writeFileSync(join(dir, 'host.json'), JSON.stringify({ answers: { placeName: 'Test house', town: 'El Vendrell', languages: ['en', 'es', 'fr', 'ca', 'de', 'nl'], ...answers } }));
    const r = spawnSync('python3', ['engine/scripts/generate-site.py', dir, '--slug', slug, '--lat', '41.2186', '--lng', '1.535', '--src', src], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, (r.stderr || '').slice(-600));
    const blocks = JSON.parse(readFileSync(join(site, 'content/message.json'), 'utf8')).blocks;
    const untranslated = JSON.parse(readFileSync(join(site, 'docs/untranslated.json'), 'utf8'));
    return Object.assign(id => blocks.find(b => b.id === id), { blocks, untranslated });
  } finally { rmSync(site, { recursive: true, force: true }); rmSync(dir, { recursive: true, force: true }); }
}
const LISTING = ['Heating', 'Ethernet connection', 'Sound system', 'Board games', 'Refrigerator'];
// His four lines, as he typed them on 8 Dec 2026, and his rooms (the attic is a second living room, so the two share a card).
const HIS = { howTos: 'Heating: All rooms\nHot water:\nTV: Main bedroom, Living room and attic\nElectric hob: Kitchen', listingAmenities: LISTING,
  rooms: [{ n: 'Living room', c: 'Living room', t: 'Spacious and minimalistic' }, { n: 'Kitchen', c: 'Kitchen' }, { n: 'Main bedroom', c: 'Bedroom' }, { n: 'Attic', c: 'Living room', t: 'A reading corner' }] };
// Every thing a card names, closed (sub) and opened (body, items), in English.
const things = b => [...(b.sub ? b.sub.en.split(', ') : []), ...(b.body ? b.body.en.replace(/^[^:]*: /, '').replace(/\.$/, '').split(', ') : []), ...(b.items || []).map(i => i.en)].map(s => s.toLowerCase());

test('his four lines: nothing said twice in the Living room card, TV in each room he named, heating once for the house', () => {
  const g = generate(HIS), living = g('living');
  const said = things(living);
  assert.equal(new Set(said).size, said.length, said.join(' | '));
  assert.ok(!said.some(s => /heating/.test(s)), 'heating is the whole house\'s, not the living room\'s');
  // TV, which he placed, first; the listing's things after it; the sentence holds only what the line under the title does not.
  assert.equal(living.sub.en, 'TV, ethernet connection, sound system');
  assert.equal(living.body.en, 'Also in the living room: board games.');
  assert.match(living.body.fr, /^Dans le salon, il y a aussi : jeux de société\.$/);
  // His room's own note with no "Living room: " in front (the card's title); the attic's keeps its name (it shares the card).
  assert.deepEqual(living.items.map(i => i.en), ['Spacious and minimalistic', 'Attic: A reading corner']);
  // TV in each room he named, as one of the room's things, never as a line.
  assert.equal(g('bedrooms').sub.en, 'TV'); assert.equal(g('bedrooms').items, undefined);
  assert.equal(g('kitchen').sub.en, 'Electric hob, fridge');
  assert.ok(!JSON.stringify(g.blocks).includes('TV: '), 'no line "TV: ..."');
  // Heating once, for the house, in Good to know, in our words in every language, never sent to translation.
  const heat = g.blocks.flatMap(b => (b.items || []).filter(i => /heat/i.test(i.en)).map(i => [b.id, i]));
  assert.equal(heat.length, 1); assert.equal(heat[0][0], 'other');
  assert.deepEqual(heat[0][1], { en: 'Heating in every room', es: 'Calefacción en todas las habitaciones', fr: 'Chauffage dans toutes les pièces', ca: 'Calefacció a totes les habitacions', de: 'Heizung in allen Zimmern', nl: 'Verwarming in alle kamers' });
  assert.ok(!g.untranslated.some(t => /heating|tv|hob|hot water/i.test(t)), g.untranslated.join(' | '));
  assert.ok(!JSON.stringify(g.blocks).includes('Hot water'), 'a line nobody finished stays out');
  // The house's name never goes to translation, so the build's tidy of the host's words (worker/translate.mjs) never touches it.
  assert.ok(!g.untranslated.includes('Test house'));
});

test('a room of its own kind: TV in the three cards; a real tip stays a line, in the room its words name', () => {
  const g = generate({ ...HIS, rooms: HIS.rooms.map(r => r.n === 'Attic' ? { ...r, c: 'Other' } : r) });
  assert.equal(g('living').sub.en, 'TV, ethernet connection, sound system');
  assert.equal(g('bedrooms').sub.en, 'TV');
  assert.equal(g('other').sub.en, 'TV');
  assert.deepEqual(g('living').items.map(i => i.en), ['Spacious and minimalistic']);   // alone in its card: no name in front either
  // A tip: the attic named, then words that are not a room; a sentence that mentions a room is a tip in the thing's room.
  const t = generate({ ...HIS, rooms: HIS.rooms.map(r => r.n === 'Attic' ? { ...r, c: 'Other' } : r), howTos: 'TV: attic, the remote is in the drawer\nTV: the remote is in the kitchen drawer\nSmoke alarm: kitchen drawer' });
  const where = Object.fromEntries(t.blocks.flatMap(b => (b.items || []).map(i => [i.en, b.id])));
  assert.equal(where['TV: attic, the remote is in the drawer'], 'other');            // the attic's card
  assert.equal(where['TV: the remote is in the kitchen drawer'], 'living');          // the TV's room: "kitchen drawer" is not the kitchen
  assert.equal(where['Smoke alarm: kitchen drawer'], 'other');                       // a safety item's place, not the kitchen
});

test('Spanish: the whole house, rooms by their names and by kind words, "y" between them', () => {
  const g = generate({ listingAmenities: ['Calefacción', 'Equipo de sonido', 'Juegos de mesa', 'Conexión ethernet'],
    howTos: 'Calefacción: en toda la casa\nTelevisión: dormitorio principal, salón y ático\nPlaca eléctrica: la cocina',
    rooms: [{ n: 'Salón', c: 'Living room', t: 'Amplio y luminoso' }, { n: 'Cocina', c: 'Kitchen' }, { n: 'Dormitorio principal', c: 'Bedroom' }, { n: 'Ático', c: 'Other' }] }, 'es');
  assert.equal(g('living').sub.es, 'Televisión, equipo de sonido, juegos de mesa');
  assert.equal(g('living').body.es, 'En el salón también hay: conexión por cable.');
  assert.equal(g('bedrooms').sub.es, 'Televisión'); assert.equal(g('other').sub.es, 'Televisión'); assert.equal(g('kitchen').sub.es, 'Cocina eléctrica');
  assert.deepEqual(g('other').items, [{ en: 'Heating in every room', es: 'Calefacción en todas las habitaciones', fr: 'Chauffage dans toutes les pièces', ca: 'Calefacció a totes les habitacions', de: 'Heizung in allen Zimmern', nl: 'Verwarming in alle kamers' }]);
  assert.deepEqual(g('living').items.map(i => i.es), ['Amplio y luminoso']);
});

test('French: "partout", a kind word with "et", and a tip that names a room', () => {
  const g = generate({ listingAmenities: ['Chauffage', 'Système audio'],
    howTos: 'Chauffage : partout\nTélévision : chambre et salon\nLave-linge : grenier, la lessive est sur l’étagère',
    rooms: [{ n: 'Salon', c: 'Living room' }, { n: 'Chambre', c: 'Bedroom' }, { n: 'Grenier', c: 'Other' }] }, 'fr');
  assert.equal(g('other').items[0].fr, 'Chauffage dans toutes les pièces');
  assert.equal(g('living').sub.fr, 'Télévision, système audio');
  assert.equal(g('bedrooms').sub.fr, 'Télévision');
  assert.ok(g('other').items.some(i => i.fr === 'Lave-linge : grenier, la lessive est sur l’étagère'), 'the tip goes to the room it names, not the laundry');
  assert.equal(g('laundry'), undefined);
});
