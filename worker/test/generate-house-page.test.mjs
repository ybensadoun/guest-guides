// The generator (engine/scripts/generate-site.py) writes the house page (content/house-page.json;
// engine/src/modules/house/README.md): what the place offers by group, the host's own words in the group they were added
// in (answers.amenIn), an amenity named as the listing names it (the kinds of the list), no words that sell a booking,
// and every photo, each in its room, with a small copy of each for the photo tour.
// Made-up answers and a one-pixel picture; the site folder is removed after.   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const photo = (label, room) => ({ kind: 'photo', room, label, dataUrl: PNG });
let n = 0;
function generate(answers, uploads = [photo('Living room', 'Living room')]) {
  const src = mkdtempSync(join(tmpdir(), 'gen-hp-')), slug = `zz-test-housepage-${process.pid}-${++n}`, site = resolve(ROOT, 'sites', slug);
  try {
    mkdirSync(join(src, 'uploads'));
    uploads.forEach((u, i) => writeFileSync(join(src, 'uploads', `u${String(i).padStart(3, '0')}.json`), JSON.stringify(u)));
    writeFileSync(join(src, 'host.json'), JSON.stringify({ answers: { placeName: 'Test house', town: 'El Vendrell', languages: ['en', 'es', 'de'], sourceLang: 'en', ...answers } }));
    const r = spawnSync('python3', ['engine/scripts/generate-site.py', src, '--slug', slug, '--lat', '41.2186', '--lng', '1.535'], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, (r.stderr || '').slice(-600));
    const page = JSON.parse(readFileSync(join(site, 'content/house-page.json'), 'utf8')), i18n = JSON.parse(readFileSync(join(site, 'i18n/en.json'), 'utf8'));
    const ls = d => existsSync(join(site, d)) ? readdirSync(join(site, d)).filter(f => f.endsWith('.jpg')).sort() : [];
    return { page, i18n, group: en => (page.amenities || []).find(g => g.t.en === en), files: ls('public/guide'), small: ls('public/guide/s') };
  } finally { rmSync(site, { recursive: true, force: true }); rmSync(src, { recursive: true, force: true }); }
}
const names = g => (g ? g.items.map(i => i.en) : []);

test('the host\'s own words are listed in the group they were added in, the others under "Also"', () => {
  const g = generate({ amenities: ['hair_dryer', 'Bathrobes', 'pool', 'Trampoline', 'Towels'], amenIn: { Bathrobes: 'bathroom', Gone: 'kitchen' } });
  assert.deepEqual(names(g.group('Bathroom')), ['Hair dryer', 'Towels', 'Bathrobes']);   // "Towels" is the list's own item, the host's words after the list's
  assert.deepEqual(names(g.group('Also')), ['Trampoline']);
  assert.equal(g.group('Kitchen and dining'), undefined);   // a group kept for words no longer in the guide lists nothing
});

test('a group the list does not have, or answers with no groups: the host\'s own words stay under "Also"', () => {
  assert.deepEqual(names(generate({ amenities: ['pool', 'Bathrobes'], amenIn: { Bathrobes: 'cellar' } }).group('Also')), ['Bathrobes']);
  assert.deepEqual(names(generate({ amenities: ['pool', 'Bathrobes'] }).group('Also')), ['Bathrobes']);
});

test('an amenity is named as the listing names it: a gas hob stays a gas hob, in every language of the guide', () => {
  const g = generate({ amenities: ['hob_gas', 'bbq_charcoal'], listingAmenities: ['Stainless steel gas stove', 'BBQ grill: charcoal'] });
  assert.deepEqual(g.group('Kitchen and dining').items, [{ en: 'Gas hob', es: 'Cocina de gas', de: 'Gasherd' }]);
  assert.deepEqual(names(g.group('Outdoor')), ['Charcoal barbecue']);
  assert.equal(g.page.highlights.find(h => h.icon === 'flame').t.en, 'BBQ grill');   // the listing's own words, as before: it says more
});

test('no words that sell a booking: a listing that is not Airbnb gets its own words for the reviews and the photos only', () => {
  const g = generate({ listingUrl: 'https://www.booking.com/hotel/es/test-house.html' });
  assert.ok(!('bookAirbnb' in g.i18n) && !('bookAirbnbLead' in g.i18n)); assert.equal(g.i18n.allPhotosAirbnb, 'All photos on Booking.com');
});

// Yohann, 27 Nov 2026: "when extracting the fotos, it seems that it only extrated one photo per room, not all".
test('every photo, each in its room: the photo tour holds them all in the host\'s order, the gallery too, the first of each room first', () => {
  const ups = [...Array.from({ length: 6 }, () => photo('Living room 1', 'Living room')), photo('Kitchen', 'Kitchen'), ...Array.from({ length: 30 }, (_, i) => photo('Bedroom ' + (1 + i % 3), 'Bedroom')), photo('Back garden', 'Garden'), photo('Back garden', 'Garden')];
  const g = generate({ rooms: [{ n: 'Kitchen', c: 'Kitchen' }, { n: 'Living room 1', c: 'Living room' }, { n: 'Bedroom 1', c: 'Bedroom' }, { n: 'Bedroom 2', c: 'Bedroom' }, { n: 'Bedroom 3', c: 'Bedroom' }, { n: 'Back garden', c: 'Garden' }] }, ups);
  assert.deepEqual(g.page.tour.map(r => r.room.en + ' ' + r.photos.length), ['Kitchen 1', 'Living room 1 6', 'Bedroom 1 10', 'Bedroom 2 10', 'Bedroom 3 10', 'Back garden 2']);
  assert.equal(g.page.photos.length, 39); assert.equal(new Set(g.page.photos).size, 39);
  assert.deepEqual(g.page.photos.slice(0, 6), g.page.tour.map(r => r.photos[0]));
});

test('a small copy of every room photo, beside the large one, and the page says so', () => {
  const g = generate({}, [photo('Living room', 'Living room'), photo('Living room', 'Living room'), photo('Kitchen', 'Kitchen')]);
  assert.deepEqual(g.files, ['kitchen-1.jpg', 'living-1.jpg', 'living-2.jpg']); assert.deepEqual(g.small, g.files);
  assert.equal(g.page.small, 'guide/s/');
});
