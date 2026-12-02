// The generator's own fixed lines (engine/scripts/generator-words.json; engine/src/modules/info/README.md, rule 19): a
// first draft (one language, nothing translated) says them in the host's language, a guide says them in all its
// languages in our words, a host's own words stay as written, and a translations file never changes a line the table knows.
// Made-up answers and a one-pixel picture; the site folder is removed after.   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const GW = JSON.parse(readFileSync(join(ROOT, 'engine/scripts/generator-words.json'), 'utf8'));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const photo = (label, room) => ({ kind: 'photo', room, label, dataUrl: PNG });
const UPS = [photo('Living room', 'Living room'), photo('Kitchen', 'Kitchen'), photo('Bedroom 1', 'Bedroom'), photo('Bedroom 2', 'Bedroom'),
  photo('Bathroom 1', 'Bathroom'), photo('Pool', 'Pool'), photo('Garden', 'Garden'), photo('Terraza alta', 'Terrace'), { kind: 'arrivalPhoto', dataUrl: PNG }];
// Rich answers: every part of the house guide, rooms named as the builder names them, a taxi, containers, a listing that is not Airbnb.
const RICH = { placeName: 'Casa Prueba', town: 'El Vendrell', region: 'Tarragona', propertyType: 'House', sleeps: '6', bedrooms: '2', beds: '3', bathrooms: '1',
  rooms: [{ n: 'Living room', c: 'Living room', t: 'El sofá se abre' }, { n: 'Kitchen', c: 'Kitchen' }, { n: 'Bedroom 1', c: 'Bedroom', t: 'Cama de matrimonio' },
    { n: 'Bedroom 2', c: 'Bedroom', t: 'Dos camas' }, { n: 'Bathroom 1', c: 'Bathroom' }, { n: 'Pool', c: 'Pool' }, { n: 'Garden', c: 'Garden' },
    { n: 'Terraza alta', c: 'Terrace' }, { n: 'Office', c: 'Office', t: 'Escritorio junto a la ventana' }, { n: 'Laundry', c: 'Laundry', t: 'Detergente en el armario' }],
  howTos: 'La piscina se cubre por la noche\nLlave del trastero en el cajón', arrival: 'Sigue el camino de tierra', localTips: 'El mejor pan, en el horno de la plaza',
  houseRules: 'No fumar dentro', checkoutTasks: 'Deja las llaves en la mesa', checkIn: '16:00', checkOut: '11:00',
  listingUrl: 'https://www.booking.com/hotel/es/casa-prueba.html', ratingAvg: '4.9', ratingCount: '20', modules: { reviews: true },
  listingAmenities: ['Refrigerator', 'Microwave', 'Dishwasher', 'Coffee maker', 'Toaster', 'Hair dryer', 'First aid kit', 'Washer', 'Dedicated workspace'],
  amenities: ['pool', 'hair_dryer', 'Albornoces'], taxi: 'Taxi 977 66 61 11',
  rubbishMode: 'Shared containers in the street', rubbishSpots: [{ w: 'Al final de la calle', t: ['glass'], lat: 41.2, lng: 1.53 }, { w: 'En la plaza', t: ['paper', 'rest'], lat: 41.21, lng: 1.531 }] };
let n = 0;
function generate(answers, { src = 'es', translations } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'gen-words-')), slug = `zz-test-words-${process.pid}-${++n}`, site = resolve(ROOT, 'sites', slug);
  try {
    mkdirSync(join(dir, 'uploads'));
    UPS.forEach((u, i) => writeFileSync(join(dir, 'uploads', `u${String(i).padStart(3, '0')}.json`), JSON.stringify(u)));
    writeFileSync(join(dir, 'host.json'), JSON.stringify({ answers: { ...RICH, sourceLang: src, ...answers } }));
    const more = translations ? ['--translations', join(dir, 'tr.json')] : [];
    if (translations) writeFileSync(join(dir, 'tr.json'), JSON.stringify(translations));
    const r = spawnSync('python3', ['engine/scripts/generate-site.py', dir, '--slug', slug, '--lat', '41.2186', '--lng', '1.535', '--src', src, ...more], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
    assert.equal(r.status, 0, (r.stderr || '').slice(-600));
    const files = {};
    for (const d of ['content', 'i18n']) for (const f of readdirSync(join(site, d))) files[`${d}/${f}`] = JSON.parse(readFileSync(join(site, d, f), 'utf8'));
    files['site.json'] = JSON.parse(readFileSync(join(site, 'site.json'), 'utf8'));
    const untranslated = existsSync(join(site, 'docs/untranslated.json')) ? JSON.parse(readFileSync(join(site, 'docs/untranslated.json'), 'utf8')) : [];
    const blocks = files['content/message.json'].blocks;
    return { files, untranslated, block: id => blocks.find(b => b.id === id), page: files['content/house-page.json'], transport: files['content/transport.json'], garbage: files['content/garbage.json'] };
  } finally { rmSync(site, { recursive: true, force: true }); rmSync(dir, { recursive: true, force: true }); }
}
// Every text guests could read in the files ("_doc" and ids left out).
function texts(x, out = []) {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) x.forEach(v => texts(v, out));
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (!k.startsWith('_') && !['id', 'icon', 'tone', 'bin', 'takes', 'photos', 'small', 'gmaps', 'url', 'link'].includes(k)) texts(v, out);
  return out;
}
const SIX = ['en', 'es', 'fr', 'ca', 'de', 'nl'];

test('a Spanish first draft (one language, no translations) has none of the generator\'s English lines left', () => {
  const g = generate({ languages: ['es'] });
  const english = Object.entries(GW.lines).filter(([, w]) => w.es !== w.en).map(([en]) => en);
  for (const [f, d] of Object.entries(g.files)) for (const t of texts(d)) {
    for (const en of english) assert.ok(t !== en && !t.startsWith(en + ' ') && !t.startsWith(en + ':'), `${f}: "${t}" is the generator's English "${en}"`);
    assert.ok(!/guest guide|All photos|reviews$|use and trust/.test(t), `${f}: "${t}"`);
  }
  assert.deepEqual(['arrival', 'living', 'kitchen', 'bedrooms', 'bathrooms', 'pool', 'outside', 'office', 'laundry', 'other', 'tips', 'rules', 'checkout'].map(id => g.block(id)?.title.es),
    ['Cómo llegar', 'Salón', 'Cocina', 'Habitaciones', 'Baños', 'Piscina', 'Exterior', 'Despacho', 'Lavadero', 'A tener en cuenta', 'Consejos locales', 'Normas de la casa', 'Entrada y salida']);
  assert.deepEqual(g.page.tour.map(r => r.room.es), ['Salón', 'Cocina', 'Habitación 1', 'Habitación 2', 'Baño 1', 'Piscina', 'Jardín', 'Terraza alta']);
  assert.deepEqual(g.block('bedrooms').items.map(i => i.es), ['Habitación 1: Cama de matrimonio', 'Habitación 2: Dos camas']);
  assert.deepEqual(g.transport.taxis[0].what, { es: 'El taxi que usamos y en el que confiamos.' });
  assert.deepEqual(g.garbage.items.map(i => i.name), [{ es: 'Contenedores' }, { es: 'Contenedores' }]);
  assert.deepEqual([g.files['i18n/es.json'].allPhotosAirbnb, g.files['i18n/es.json'].housePhotosSub, g.files['i18n/es.json'].airbnbReviews], ['Todas las fotos en Booking.com', 'Fotos, estancias y descripción', '{n} reseñas']);
  assert.equal(g.files['site.json'].description, 'Casa Prueba, guía para huéspedes de Casa Prueba, El Vendrell: guía de la casa, sitios cercanos, mapa y cómo llegar.');
  for (const en of Object.keys(GW.lines)) assert.ok(!g.untranslated.includes(en), en);   // our own words wait for no translation
  assert.ok(!g.untranslated.some(t => /^(Bedroom|Bathroom) \d/.test(t)));
});

test('a six-language guide with no translations says each known line in its six languages', () => {
  const g = generate({ languages: SIX });
  for (const [id, en] of [['arrival', 'Getting here'], ['living', 'Living room'], ['kitchen', 'Kitchen'], ['bedrooms', 'Bedrooms'], ['other', 'Good to know'], ['tips', 'Local tips'], ['rules', 'House rules'], ['checkout', 'Check-in and check-out']])
    assert.deepEqual(g.block(id).title, GW.lines[en], id);
  assert.deepEqual(g.page.tour[2].room, { en: 'Bedroom 1', es: 'Habitación 1', fr: 'Chambre 1', ca: 'Habitació 1', de: 'Schlafzimmer 1', nl: 'Slaapkamer 1' });
  assert.deepEqual(g.transport.taxis[0].what, GW.lines['The taxi we use and trust.']);
  for (const l of SIX) assert.equal(g.files[`i18n/${l}.json`].allPhotosAirbnb, GW.templates['All photos on {src}'][l].replace('{src}', 'Booking.com'));
  for (const l of SIX) for (const b of g.files['content/message.json'].blocks) assert.ok(!/\s—\s|—/.test(b.title[l]), b.title[l]);
});

test('a host\'s own words stay as written: their lines, a room they named, a thing of their own', () => {
  const g = generate({ languages: ['es', 'en'] });
  assert.deepEqual(g.block('arrival').items, [{ es: 'Sigue el camino de tierra', en: 'Sigue el camino de tierra' }]);   // shown in the host's words until translated
  assert.deepEqual(g.block('bedrooms').items[0], { es: 'Habitación 1: Cama de matrimonio', en: 'Bedroom 1: Cama de matrimonio' });
  assert.deepEqual(g.page.tour[7].room, { es: 'Terraza alta', en: 'Terraza alta' });
  assert.ok(g.page.amenities.some(gr => gr.items.some(i => i.es === 'Albornoces')));
  for (const t of ['Sigue el camino de tierra', 'Cama de matrimonio', 'Terraza alta', 'Albornoces']) assert.ok(g.untranslated.includes(t), t);
});

test('with a translations file, a line the table knows takes the table\'s words; everything else takes the translation', () => {
  const g = generate({ languages: ['es', 'en', 'fr'] }, { translations: {
    'Getting here': { es: 'Llegar', en: 'How to arrive', fr: 'Venir' }, 'Bedroom 1': { en: 'Room one', fr: 'Chambre un' },
    'Sigue el camino de tierra': { en: 'Follow the dirt track', fr: 'Suis le chemin de terre' }, 'Cama de matrimonio': { en: 'Double bed', fr: 'Lit double' } } });
  assert.deepEqual(g.block('arrival').title, { es: 'Cómo llegar', en: 'Getting here', fr: 'Comment venir' });
  assert.deepEqual(g.block('arrival').items, [{ es: 'Sigue el camino de tierra', en: 'Follow the dirt track', fr: 'Suis le chemin de terre' }]);
  assert.deepEqual(g.block('bedrooms').items[0], { es: 'Habitación 1: Cama de matrimonio', en: 'Bedroom 1: Double bed', fr: 'Chambre 1: Lit double' });
  assert.deepEqual(g.page.tour[2].room, { es: 'Habitación 1', en: 'Bedroom 1', fr: 'Chambre 1' });
});

test('a host\'s language outside the six: as before, the English line waits for its translation', () => {
  const g = generate({ languages: ['it'] }, { src: 'it' });
  assert.equal(g.block('arrival').title.it, 'Getting here');
  assert.ok(g.untranslated.includes('Getting here'));
  assert.match(g.files['site.json'].description, /guest guide for Casa Prueba, El Vendrell/);
});
