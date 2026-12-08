// A place's one line on what it is known for (why, 8 Dec 2026): written by Claude in the same read of the place's own site
// (worker/place-facts.mjs), kept in place_facts (worker/place-store.mjs), passed to the build (worker/host-places.mjs) and to
// the editor's job (worker/place-job.mjs), and made the place's description by the generator when the host wrote no comment
// (engine/scripts/generate-site.py). No network: Claude, Overture, GeoNames, Google and the database are stand-ins.
// The generator's test needs python3 with Pillow and NumPy, as the worker does.   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { placeFacts, cleanWhy, NET, WHY_LANGS } from '../place-facts.mjs';
import { mergeFacts, FACTS } from '../place-store.mjs';
import { hostPlaces, filledOf } from '../host-places.mjs';
import { placeFactsJob, factsFound } from '../place-job.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
process.env.GEONAMES_CACHE = mkdtempSync(join(tmpdir(), 'geonames-none-'));
process.env.GEONAMES_URL = 'http://127.0.0.1:9/';
globalThis.fetch = async () => { throw new Error('no network in tests'); };
NET.lookup = async () => [{ address: '93.184.216.34', family: 4 }];
const C = (...c) => String.fromCharCode(...c), EM = C(0x2014), EN = C(0x2013);

const WHY = { en: 'Grilled fish and rice dishes on a terrace over the harbour', es: 'Pescado a la brasa y arroces en una terraza sobre el puerto',
  fr: 'Poisson grillé et riz sur une terrasse au-dessus du port', ca: 'Peix a la brasa i arrossos en una terrassa sobre el port',
  de: 'Gegrillter Fisch und Reisgerichte auf einer Terrasse über dem Hafen', nl: 'Gegrilde vis en rijstgerechten op een terras boven de haven' };
const H = [{ days: ['tue', 'wed'], open: '13:00', close: '16:00' }];
const d1 = new Date('2026-12-01T09:00:00Z'), d2 = new Date('2026-12-08T09:00:00Z');

test('cleanWhy: six non-empty lines of at most 140 characters, no em-dash, no dash between clauses, no break, no address', () => {
  assert.deepEqual(cleanWhy(WHY), WHY);
  assert.deepEqual(cleanWhy({ ...WHY, en: '  ' + WHY.en + ' ', it: 'ignored' }), WHY);   // trimmed; a seventh language is left out
  assert.deepEqual(WHY_LANGS, ['en', 'es', 'fr', 'ca', 'de', 'nl']);
  for (const bad of [null, undefined, 'a line', ['a'], 42, {}]) assert.equal(cleanWhy(bad), null);
  const { nl, ...five } = WHY; assert.equal(cleanWhy(five), null);   // all six or nothing
  assert.equal(cleanWhy({ ...WHY, de: '' }), null);
  assert.equal(cleanWhy({ ...WHY, de: 42 }), null);
  assert.equal(cleanWhy({ ...WHY, fr: 'x'.repeat(141) }), null);
  assert.ok(cleanWhy({ ...WHY, fr: 'x'.repeat(140) }));
  assert.equal(cleanWhy({ ...WHY, en: `Fish ${EM} and rice` }), null);
  assert.equal(cleanWhy({ ...WHY, en: `Fish${EM}rice` }), null);
  assert.equal(cleanWhy({ ...WHY, en: `Fish ${EN} and rice` }), null);
  assert.ok(cleanWhy({ ...WHY, en: `Set menu for 2${EN}4 people` }));   // an en-dash between numbers is a range
  assert.equal(cleanWhy({ ...WHY, en: 'Fish\nand rice' }), null);
  assert.equal(cleanWhy({ ...WHY, en: 'See https://bar.example for more' }), null);
  assert.equal(cleanWhy({ ...WHY, en: 'Book on www.bar-x.example' }), null);
  assert.equal(cleanWhy({ ...WHY, ca: 'Reserva a barx.cat' }), null);
  assert.ok(cleanWhy({ ...WHY, en: 'Tapas. Also a garden' }));   // a full stop and a space is a sentence, not an address
});

// Claude, as the chain asks it: the match, then the place's site (answers given in order for the site reads).
const claude = (sites, asked = []) => { let n = 0; return async (prompt, o) => { asked.push([o.what, prompt]);
  return o.what === 'place match' ? '{"venue": true, "entry": null, "sure": false, "name": null}' : JSON.stringify(sites[Math.min(n++, sites.length - 1)]); }; };
const SITE = { website: 'https://bar-x.example/', about: true, phone: null, hours: H, price: '20-30', book: null };

test('placeFacts: the same site read gives why, checked; no read, no why', async () => {
  const asked = [];
  const r = await placeFacts({ name: 'Bar X', town: 'Calafell', list: 'eat' }, [], claude([{ ...SITE, why: WHY }], asked));
  assert.deepEqual(r.why, WHY);
  assert.deepEqual(asked.map(a => a[0]), ['place match', 'site facts']);   // no call of its own
  assert.match(asked[1][1], /"why": one short line/); assert.match(asked[1][1], /en, es, fr, ca, de, nl/);
  assert.ok(!asked[1][1].includes(EM), 'the prompt has no em-dash');
  // Not in the shape: dropped.
  const bad = await placeFacts({ name: 'Bar X', list: 'eat' }, [], claude([{ ...SITE, why: { ...WHY, en: `A ${EM} B` } }]));
  assert.equal(bad.why, null); assert.deepEqual(bad.schedule, undefined); assert.deepEqual(bad.hours, H);
  assert.equal((await placeFacts({ name: 'Bar X', list: 'eat' }, [], claude([{ ...SITE, why: null }]))).why, null);
  // Not a venue (a beach): nothing read, no why.
  const beach = await placeFacts({ name: 'Platja Llarga', list: 'todo' }, [], async (p, o) => o.what === 'place match' ? '{"venue": false, "entry": null, "sure": false, "name": null}' : JSON.stringify({ ...SITE, why: WHY }));
  assert.equal(beach.venue, false); assert.equal(beach.why, null);
  // Only the match asked: no site read, no why.
  const light = await placeFacts({ name: 'Bar X', list: 'eat' }, [], claude([{ ...SITE, why: WHY }]), { matchOnly: true });
  assert.equal(light.why, null);
  // The second read, with more effort: its why when the first had none, else the first's.
  const thin = { ...SITE, hours: null, price: null };
  const two = await placeFacts({ name: 'Bar X', list: 'eat' }, [], claude([{ ...thin, why: null }]), { again: claude([{ ...thin, why: WHY }]) });
  assert.equal(two.tries, 2); assert.deepEqual(two.why, WHY);
  const keep = await placeFacts({ name: 'Bar X', list: 'eat' }, [], claude([{ ...thin, why: WHY }]), { again: claude([{ ...thin, why: 'not an object' }]) });
  assert.equal(keep.tries, 2); assert.deepEqual(keep.why, WHY);
});

const look = o => ({ entry: null, venue: true, phone: null, phoneFrom: null, website: null, websiteFrom: null, facebook: null, instagram: null,
  town: null, category: null, name: null, ourKind: null, hours: null, price: null, book: null, season: null, why: null, page: null, usd: 0.02, ...o });

test('mergeFacts: why kept whole in facts with the site as its source; a later look without one keeps it, a new one replaces it', () => {
  assert.ok(FACTS.includes('why'));
  const a = mergeFacts(null, { name: 'Bar X', list: 'eat' }, look({ why: WHY, page: 'https://bar-x.example/' }), { now: d1 });
  assert.deepEqual(a.facts.why, WHY); assert.deepEqual(a.sources.why, { from: 'site', at: '2026-12-01', page: 'https://bar-x.example/' });
  assert.equal(a.venue, true);
  const b = mergeFacts(a, { name: 'Bar X', list: 'eat' }, look({ price: '15', page: 'https://bar-x.example/carta' }), { now: d2 });
  assert.deepEqual(b.facts.why, WHY); assert.deepEqual(b.sources.why, a.sources.why);
  const W2 = { ...WHY, en: 'Rice dishes by the sea' };
  const c = mergeFacts(b, { name: 'Bar X', list: 'eat' }, look({ why: W2, page: 'https://bar-x.example/' }), { now: d2 });
  assert.deepEqual(c.facts.why, W2); assert.equal(c.sources.why.at, '2026-12-08');
  // A row that only has why is a venue: one odd "not a venue" does not turn it into a beach.
  const d = mergeFacts({ facts: { why: WHY }, sources: { why: a.sources.why }, venue: true }, { name: 'Bar X' }, look({ venue: false }), { now: d2 });
  assert.equal(d.venue, true);
  assert.deepEqual(JSON.parse(JSON.stringify(c)).facts.why, W2);   // a plain object, as the jsonb column keeps it
});

test('filledOf: description from the row\'s why', () => {
  const src = { why: { from: 'site', at: '2026-12-01', page: 'https://bar-x.example/' }, phone: { from: 'overture', at: '2026-11-20' } };
  assert.deepEqual(filledOf(['phone', 'description'], src, 'eat'), { at: '2026-12-01', from: { phone: 'overture', description: 'site' }, page: 'https://bar-x.example/' });
  assert.deepEqual(filledOf(['phone'], src, 'eat'), { at: '2026-11-20', from: { phone: 'overture' } });
});

// The build's chain with a store and no Claude: what is kept fills the entry.
const GID1 = 'G1aaaaaaaaaa', GID2 = 'G2aaaaaaaaaa', GID3 = 'G3aaaaaaaaaa', house = { lat: 41.2, lng: 1.5 };
const rowOf = (facts, sources) => ({ tried_at: new Date().toISOString(), venue: true, facts: { lat: 41.21, lng: 1.51, ...facts }, sources: { lat: { from: 'overture', at: '2026-12-01' }, lng: { from: 'overture', at: '2026-12-01' }, ...sources } });
const WS = { from: 'site', at: '2026-12-01', page: 'https://bar-x.example/' };
const store = rows => ({ get: async gids => Object.fromEntries(gids.filter(g => rows[g]).map(g => [g, rows[g]])), save: async () => { throw new Error('nothing saved'); } });
const locate = { byId: async id => ({ gid: id, lat: 41.21, lng: 1.51 }), byWords: async w => ({ gid: { 'bar x': GID1, 'can pep': GID2, 'castell': GID3 }[w], lat: 41.21, lng: 1.51 }) };
const never = () => { throw new Error('not asked'); };

test('hostPlaces: why passed along; description named as filled only when the host wrote no comment', async () => {
  const rows = { [GID1]: rowOf({ why: WHY, phone: '977 00 00 00' }, { why: WS, phone: { from: 'overture', at: '2026-11-20' } }),
    [GID2]: rowOf({ why: WHY }, { why: WS }), [GID3]: rowOf({ phone: '977 11 11 11' }, { phone: { from: 'overture', at: '2026-11-20' } }) };
  const geo = await hostPlaces({ rows: [{ p: 'bar x', list: 'eat' }, { p: 'can pep', list: 'eat', c: 'Sunday lunch' }, { p: 'castell', list: 'todo' }], house },
    { store: store(rows), locate, near: never, gaz: never });
  assert.deepEqual(geo['bar x'].why, WHY);
  assert.deepEqual(geo['bar x'].filled, { at: '2026-12-01', from: { phone: 'overture', description: 'site' }, page: 'https://bar-x.example/' });
  // The host's comment wins: the line still goes along (the generator decides), but it is not named as filled.
  assert.deepEqual(geo['can pep'].why, WHY); assert.equal(geo['can pep'].filled, undefined);
  // No line kept: none, never one made up from the kind or the distance.
  assert.equal(geo.castell.why, undefined); assert.deepEqual(geo.castell.filled, { at: '2026-11-20', from: { phone: 'overture' } });
  // A line kept before this check that is not in the shape is not passed on.
  const odd = await hostPlaces({ rows: [{ p: 'bar x', list: 'eat' }], house }, { store: store({ [GID1]: rowOf({ why: { en: 'only English' } }, { why: WS }) }), locate, near: never, gaz: never });
  assert.equal(odd['bar x'].why, undefined); assert.equal(odd['bar x'].filled, undefined);
});

test('place-facts job: its result carries why and filled.from.description', async () => {
  const GID = 'Gloc4nda0000aa', today = new Date().toISOString().slice(0, 10);
  const g = { answers: { town: 'El Vendrell' }, content: { files: { house } }, draft: { content: { files: { house, restaurants: { items: [{ id: 'custom-1', name: { en: 'la locanda' }, gid: GID, lat: 41.21, lng: 1.51, pos: { from: 'google', at: today } }] } } } } };
  const rest = async path => path.startsWith('/rest/v1/guide_jobs') ? [] : path.startsWith('/rest/v1/guides') ? [g] : never();
  const rows = {}, st = { get: async gids => Object.fromEntries(gids.filter(x => rows[x]).map(x => [x, rows[x]])),
    save: async (gid, place, res, opts) => { const r = { gid, ...mergeFacts(rows[gid] || null, place, res, opts) }; rows[gid] = r; return r; } };
  const record = { id: 'ov1', name: 'La Locanda', kind: 'restaurant', metres: 12, lat: 41.2102, lng: 1.5102, phones: [], websites: [], socials: [] };
  const near = async (h, pins) => ({ release: 'r1', towns: {}, pins: Object.fromEntries(pins.map(p => [p.id, [record]])) });
  const ask = async (prompt, o) => o.what === 'place match' ? '{"venue": true, "entry": 1, "sure": true, "name": "La Locanda", "kind": "fork"}'
    : JSON.stringify({ website: 'https://locanda.example/', about: true, phone: null, hours: null, price: null, book: null, why: WHY });
  const done = [], go = about => placeFactsJob({ id: 'job-' + about, guide_id: 'guide-1', params: { item: 'custom-1', list: 'eat', gid: GID, words: 'la locanda', about } },
    async b => { if (b.status) done.push(b); }, { rest, store: st, ask, near, gaz: async () => ({ fetched: null, pins: {} }), log: () => {}, meter: { usd: 0 } });
  const r = await go('');
  assert.deepEqual(r.entry.why, WHY); assert.equal(r.entry.filled.from.description, 'site'); assert.equal(r.entry.filled.page, 'https://locanda.example/');
  assert.deepEqual(done[0].result.entry.why, WHY);
  // With the host's comment: the line comes back, not named as filled.
  const c = await go('the pizzas');
  assert.deepEqual(c.entry.why, WHY); assert.equal((c.entry.filled.from || {}).description, undefined);
  // A line alone is something found.
  assert.equal(factsFound({ pos: { from: 'google' }, why: WHY }), true);
  assert.equal(factsFound({ pos: { from: 'google' } }), false);
});

test('generator: no comment, the place\'s line is its description, marked; a comment or the research\'s description wins', () => {
  const src = mkdtempSync(join(tmpdir(), 'gen-why-')), research = join(src, 'research'), slug = 'zz-test-why-' + process.pid, site = resolve(ROOT, 'sites', slug);
  mkdirSync(research);
  const F = { at: '2026-12-01', from: { phone: 'overture', description: 'site' }, page: 'https://bar-x.example/' };
  writeFileSync(join(src, 'host.json'), JSON.stringify({ answers: { placeName: 'Test house', town: 'Calafell', languages: ['en', 'es'],
    favEat: [{ p: 'bar x' }, { p: 'can pep', c: 'Sunday lunch' }, { p: 'cal nen' }], favDo: [{ p: 'castell' }, { p: 'museu del mar' }, { p: 'les coves' }] } }));
  writeFileSync(join(src, 'geocode.json'), JSON.stringify({
    'bar x': { name: 'Bar X', lat: 41.21, lng: 1.51, km: 2, gid: 'G1aaaaaaaaaa', phone: '977 00 00 00', why: WHY, filled: F },
    'can pep': { name: 'Can Pep', lat: 41.22, lng: 1.52, km: 3, gid: 'G2aaaaaaaaaa', why: WHY, filled: { at: '2026-12-01', from: { description: 'site' }, page: 'https://pep.example/' } },
    'cal nen': { name: 'Cal Nen', lat: 41.22, lng: 1.52, km: 3, gid: 'G4aaaaaaaaaa', why: { en: 'only English' } },
    castell: { name: 'Castell', lat: 41.23, lng: 1.53, km: 4, gid: 'G3aaaaaaaaaa', kind: 'castle', why: WHY, filled: { at: '2026-12-01', from: { kind: 'claude', description: 'site' }, page: 'https://castell.example/' } },
    'museu del mar': { name: 'Museu del Mar', lat: 41.24, lng: 1.54, km: 5, gid: 'G5aaaaaaaaaa', why: WHY, filled: { at: '2026-12-01', from: { description: 'site' }, page: 'https://museu.example/' } },
    'les coves': { name: 'Les Coves', lat: 41.25, lng: 1.55, km: 6, gid: 'G6aaaaaaaaaa', why: WHY, filled: { at: '2026-12-02', from: { description: 'site' }, page: 'https://coves.example/' } } }));
  // The research found the museum (with a description of its own) and the caves (with none).
  writeFileSync(join(research, 'todo.json'), JSON.stringify({ _doc: 'research', items: [
    { id: 'museu-del-mar', name: { en: 'Museu del Mar' }, gid: 'G5aaaaaaaaaa', description: { en: 'Boats and fishing history', es: 'Barcos e historia de la pesca' }, lat: 41.24, lng: 1.54, km_from_house: 5, town: 'Calafell', tags: [], flags: [], gmaps: 'https://www.google.com/maps/search/?api=1&query=Museu%20del%20Mar' },
    { id: 'les-coves', name: { en: 'Les Coves' }, gid: 'G6aaaaaaaaaa', lat: 41.25, lng: 1.55, km_from_house: 6, town: 'Calafell', tags: [], flags: [], gmaps: 'https://www.google.com/maps/search/?api=1&query=Les%20Coves' }] }));
  try {
    const r = spawnSync('python3', ['engine/scripts/generate-site.py', src, '--slug', slug, '--lat', '41.2', '--lng', '1.5', '--research', research], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, (r.stderr || '').slice(-400));
    const eatDoc = JSON.parse(readFileSync(join(site, 'content/restaurants.json'), 'utf8')), todoDoc = JSON.parse(readFileSync(join(site, 'content/todo.json'), 'utf8'));
    const by = (a, n) => a.find(x => x.name.en === n), eat = eatDoc.items, todo = todoDoc.items;
    // No comment: the line, in the guide's languages only, marked as from the site.
    assert.deepEqual(by(eat, 'Bar X').description, { en: WHY.en, es: WHY.es });
    assert.deepEqual(by(eat, 'Bar X').filled, F);
    // The host's comment wins and is never marked.
    assert.equal(by(eat, 'Can Pep').description.en, 'Sunday lunch'); assert.equal(by(eat, 'Can Pep').filled, undefined);
    // A line not in every language of the guide: no description.
    assert.equal(by(eat, 'Cal Nen').description, undefined);
    assert.deepEqual(by(todo, 'Castell').description, { en: WHY.en, es: WHY.es });
    assert.deepEqual(by(todo, 'Castell').filled, { at: '2026-12-01', from: { kind: 'claude', description: 'site' }, page: 'https://castell.example/' });
    // Found by the research too: its own description stays, the line is not marked.
    const museum = by(todo, 'Museu del Mar');
    assert.equal(museum.description.en, 'Boats and fishing history'); assert.equal(museum.hostPick, true);
    assert.ok(!(((museum.filled || {}).from || {}).description));
    // Found by the research with no description: the line, marked.
    const caves = by(todo, 'Les Coves');
    assert.deepEqual(caves.description, { en: WHY.en, es: WHY.es }); assert.deepEqual(caves.filled, { at: '2026-12-02', from: { description: 'site' }, page: 'https://coves.example/' });
    // The lines are never sent to translation; the host's comment is.
    const untr = JSON.parse(readFileSync(join(site, 'docs/untranslated.json'), 'utf8'));
    assert.ok(!untr.includes(WHY.en) && !untr.includes(WHY.es)); assert.ok(untr.includes('Sunday lunch'));
    assert.match(eatDoc._doc, /description: the host's comment, else/); assert.match(todoDoc._doc, /description: the host's comment, else/);
  } finally { rmSync(site, { recursive: true, force: true }); rmSync(src, { recursive: true, force: true }); }
});
