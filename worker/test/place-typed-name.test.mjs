// The name guests see for a place the host picked from Google's suggestions, and the same place listed once (Yohann,
// 8 Dec 2026: he typed "Obrador" and picked "L'Obrador", guests saw "Obrador"; he added L'Obrador twice and the guide
// showed it twice: "If it's the same place, it should not be allowed"). engine/src/modules/places/README.md, rules 37
// and 38. No network: Google, Overture and Claude are stand-ins; the generator runs on made-up answers.
//   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { sameName, mergeFacts } from '../place-store.mjs';
import { hostPlaces, placesOf } from '../host-places.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
process.env.GEONAMES_CACHE = mkdtempSync(join(tmpdir(), 'geonames-none-'));   // nothing here may reach GeoNames
process.env.GEONAMES_URL = 'http://127.0.0.1:9/';
const noGaz = async () => ({ fetched: null, pins: {} });
const house = { lat: 41.2, lng: 1.5 };
const fresh = new Date(Date.now() - 86400000).toISOString();
const at = { Gobr: { gid: 'Gobrador0001', lat: 41.21, lng: 1.51 }, Graco: { gid: 'Graco0000002', lat: 41.22, lng: 1.52 }, Gpep: { gid: 'Gcanpep00003', lat: 41.23, lng: 1.53 }, Gnew: { gid: 'Gnewone00004', lat: 41.24, lng: 1.54 } };
const locate = { byId: async id => Object.values(at).find(l => l.gid === id) || null,
  byWords: async w => ({ obrador: at.Gobr, 'raco de la pedra': at.Graco, 'can pep nou': at.Gpep })[w.toLowerCase()] || null };
// Our directory's names, kept in place_facts and looked at lately: nothing is asked.
const kept = () => ({
  Gobrador0001: { gid: 'Gobrador0001', tried_at: fresh, facts: { name: "L'Obrador", lat: 41.2101, lng: 1.5101 }, sources: { kind_eat: { from: 'claude', at: '2026-12-01', none: true } } },
  Graco0000002: { gid: 'Graco0000002', tried_at: fresh, facts: { name: 'El Racó de la Pedra', lat: 41.2201, lng: 1.5201 }, sources: { kind_eat: { from: 'claude', at: '2026-12-01', none: true } } },
  Gcanpep00003: { gid: 'Gcanpep00003', tried_at: fresh, facts: { name: 'Can Pep', lat: 41.2301, lng: 1.5301 }, sources: { kind_eat: { from: 'claude', at: '2026-12-01', none: true } } } });
const store = rows => ({ get: async gids => Object.fromEntries(gids.filter(g => rows[g]).map(g => [g, rows[g]])), save: async (gid, place, res, opts) => ({ gid, ...mergeFacts(rows[gid] || null, place, res, opts) }) });
const never = () => { throw new Error('not asked'); };

test('sameName: the same name apart from accents, apostrophes, capitals and a leading article', () => {
  assert.equal(sameName('Obrador', "L'Obrador"), true);
  assert.equal(sameName('obrador', 'L’Obrador'), true);
  assert.equal(sameName('Raco de la Pedra', 'El Racó de la Pedra'), true);
  assert.equal(sameName('cafe del mar', 'Café del Mar'), true);
  assert.equal(sameName('Es Trenc', 'Trenc'), true);
  assert.equal(sameName('Can Pep Nou', 'Can Pep'), false);
  assert.equal(sameName('Raco de la Pi', 'El Racó de la Pedra'), false);
  assert.equal(sameName('', ''), false); assert.equal(sameName(null, 'x'), false);
});

test('placesOf: a picked row keeps the words the host typed (q), only when there are some', () => {
  const { rows, cards } = placesOf({ favEat: [{ p: '', gid: 'Gobrador0001', q: ' Obrador ', c: 'Bread' }, { p: '', gid: 'Graco0000002', q: '' }, { p: 'Can Pep', gid: 'Gcanpep00003', q: 'can' }] });
  assert.deepEqual(cards, [{ id: 'Gobrador0001', list: 'eat', c: 'Bread', q: 'Obrador' }, { id: 'Graco0000002', list: 'eat' }]);
  assert.deepEqual(rows, [{ p: 'Can Pep', gid: 'Gcanpep00003', list: 'eat' }]);   // the host's own name wins: q is not needed
});

test('hostPlaces: the host\'s name, else our directory\'s, else the typed words tidied, else waiting; our spelling when it is the same name', async () => {
  const geo = await hostPlaces({ rows: [{ p: 'Obrador', gid: 'Gobrador0001', list: 'eat' }, { p: 'raco de la pedra', list: 'eat' }, { p: 'can pep nou', list: 'eat' }],
    cards: [{ id: 'Graco0000002', list: 'eat', q: 'raco de la pi' }, { id: 'Gnewone00004', list: 'eat', q: 'raco de la pi' }, { id: 'Gnewone00004', list: 'todo' }], house },
    { store: store(kept()), locate, near: never, gaz: never });
  assert.equal(geo.Obrador.name, "L'Obrador");                       // same name as our directory's: its spelling
  assert.equal(geo['raco de la pedra'].name, 'El Racó de la Pedra');
  assert.equal(geo['can pep nou'].name, 'Can Pep Nou');               // other words: the host's, tidied, as before
  assert.equal(geo['gid:Graco0000002'].name, 'El Racó de la Pedra');  // a picked row: our directory's name over the typed words
  assert.equal(geo['gid:Gnewone00004'].name, 'Raco de la Pi');        // none of ours: the typed words, tidied
  assert.equal(geo['gid:Gnewone00004'].noname, undefined);
  // Without typed words and no name of ours: it waits for the host, as before.
  const w = await hostPlaces({ cards: [{ id: 'Gnewone00004', list: 'eat' }], house }, { store: store(kept()), locate, near: never, gaz: never });
  assert.equal(w['gid:Gnewone00004'].noname, true);
});

test('hostPlaces: no Google key, or a place Google does not find: a picked row is named by its typed words, with no position', async () => {
  assert.deepEqual(await hostPlaces({ cards: [{ id: 'Gnewone00004', list: 'eat', q: "l'obrador" }, { id: 'Gx', list: 'eat' }], house }, {}), { 'gid:Gnewone00004': { name: "L'Obrador" } });
  const g = await hostPlaces({ cards: [{ id: 'Gunknown0005', list: 'eat', q: 'bar del port' }], house }, { locate, near: never, gaz: never, log: () => {} });
  assert.deepEqual(g, { 'gid:Gunknown0005': { name: 'Bar del Port' } });
});

// The generator: one place once per list, the first comment that is not empty kept; a place in two lists stays in both.
let n = 0;
function generate(answers, geocode) {
  const src = mkdtempSync(join(tmpdir(), 'gen-twice-')), slug = `zz-test-twice-${process.pid}-${++n}`, site = resolve(ROOT, 'sites', slug);
  try {
    mkdirSync(join(src, 'uploads'));
    writeFileSync(join(src, 'host.json'), JSON.stringify({ answers: { placeName: 'Test house', town: 'Vilainventada', languages: ['en', 'es'], modules: { nightlife: true }, ...answers } }));
    writeFileSync(join(src, 'geocode.json'), JSON.stringify(geocode));
    const r = spawnSync('python3', ['engine/scripts/generate-site.py', src, '--slug', slug, '--lat', '41.2', '--lng', '1.5'], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, (r.stderr || '').slice(-400));
    const read = f => existsSync(join(site, `content/${f}.json`)) ? JSON.parse(readFileSync(join(site, `content/${f}.json`), 'utf8')) : null;
    return { eat: read('restaurants'), night: read('nightlife'), todo: read('todo') };
  } finally { rmSync(site, { recursive: true, force: true }); rmSync(src, { recursive: true, force: true }); }
}
const pin = (name, gid, k) => ({ name, lat: 41.2 + k / 100, lng: 1.5, km: k, town: 'Vilainventada', ...(gid ? { gid } : {}) });

test('generator: the same place twice in a list is one item, with the first comment; a place in Eat and drink and in Nightlife stays in both', () => {
  const g = generate({
    favEat: [{ p: '', gid: 'Gobrador0001', q: 'Obrador' }, { p: '', gid: 'Gobrador0001', q: 'Obrador', c: 'The best bread' }, { p: 'Bar Pepe', c: 'Tapas' }, { p: 'bar pepe', c: 'Other words' }, { p: 'Can Pep' }],
    favNight: [{ p: '', gid: 'Gobrador0001', c: 'Late drinks' }, { p: 'Club Y' }, { p: 'Club Y' }],
    favDo: [{ p: '', gid: 'Gmuseum00005' }, { p: '', gid: 'Gmuseum00005', c: 'On a rainy day' }, { p: 'museu inventat', c: 'Twice by name' }] },
    { 'gid:Gobrador0001': pin("L'Obrador", 'Gobrador0001', 1), 'Bar Pepe': pin('Bar Pepe', null, 2), 'bar pepe': pin('Bar Pepe', null, 2), 'Can Pep': pin('Can Pep', 'Gcanpep00003', 3),
      'Club Y': pin('Club Y', 'Gclub0000006', 4), 'gid:Gmuseum00005': pin('Museu Inventat', 'Gmuseum00005', 5), 'museu inventat': pin('Museu Inventat', null, 5) });
  assert.deepEqual(g.eat.items.map(x => x.name.en), ["L'Obrador", 'Bar Pepe', 'Can Pep']);
  assert.equal(g.eat.items[0].description.en, 'The best bread');   // the first comment that is not empty
  assert.equal(g.eat.items[1].description.en, 'Tapas');            // the first one, not the second
  assert.deepEqual(g.night.items.map(x => x.name.en), ["L'Obrador", 'Club Y']);  // in both lists on purpose: it stays in both
  assert.equal(g.night.items[0].description.en, 'Late drinks');
  assert.deepEqual(g.todo.items.map(x => x.name.en), ['Museu Inventat']);
  assert.equal(g.todo.items[0].description.en, 'On a rainy day');
});

test('generator: two places with the same name and two Google ids stay two; old answers (no q) are named as before', () => {
  const g = generate({ favEat: [{ p: 'Bar Central', gid: 'Gcentral0001' }, { p: 'bar central calafell', gid: 'Gcentral0002' }, { p: '', gid: 'Gnoname00003' }] },
    { 'Bar Central': pin('Bar Central', 'Gcentral0001', 1), 'bar central calafell': pin('Bar Central', 'Gcentral0002', 2), 'gid:Gnoname00003': { noname: true, lat: 41.25, lng: 1.5, km: 3, gid: 'Gnoname00003' } });
  assert.equal(g.eat.items.length, 2);
  assert.deepEqual(g.eat.unnamed.map(x => x.gid), ['Gnoname00003']);
});
