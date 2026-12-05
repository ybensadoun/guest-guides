// The sample guide of the maker's first page (engine/scripts/sample-guide.mjs): it loads in the shape the shared viewer
// expects (engine/src/viewer.js, /sample?embed), in Ca La Kimberly's look, it names no place and holds no position, and the
// copies are in step.
//   node --test engine/scripts/sample-guide.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAME, ASSET_BASE, AROUND } from './sample-guide.mjs';
import { WORLDS, worldOf } from '../src/worlds.js';
import { REF } from './reference-site.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = resolve(ROOT, 'sites/_viewer/public/sample'), BUILT = resolve(ROOT, 'onboarding-site/g-app/sample');
const raw = readFileSync(resolve(SRC, 'guide.json'), 'utf8'), G = JSON.parse(raw), C = G.content;
const LANGS = ['en', 'es', 'fr', 'ca', 'de', 'nl'];
const filesIn = dir => readdirSync(dir, { recursive: true }).map(String).filter(f => /\.\w+$/.test(f)).sort();

test('sample guide: the shape the viewer reads (content.site, files, i18n, private), in Ca La Kimberly\'s world', () => {
  assert.ok(C && C.site && C.files && C.i18n, 'content, site, files, i18n');
  assert.deepEqual(C.site.languages, LANGS);
  assert.equal(C.assetBase, ASSET_BASE);
  assert.equal(C.site.slug, 'sample');
  assert.ok(worldOf(G.theme.world) && WORLDS[G.theme.world], 'a colour world of worlds.js');
  // Ca La Kimberly has no world of its own: the engine's look as it is, which is the world bauhaus (worlds.js BAUHAUS)
  const clk = JSON.parse(readFileSync(resolve(ROOT, 'sites', REF, 'site.json'), 'utf8'));
  assert.equal(clk.theme.world, undefined); assert.equal(G.theme.world, 'bauhaus');
  for (const l of LANGS) assert.ok(C.i18n[l], 'i18n ' + l);
  const secs = C.files.sections.sections;
  assert.deepEqual(secs.map(s => s.id), ['house', 'garbage', 'message', 'emergency', 'markets', 'restaurants', 'todo']);
  for (const s of secs) { assert.equal(s.status, 'live', s.id); assert.ok(C.files[s.file || s.id], 'its file: ' + s.id); assert.equal(C.site.modules[s.id], true, s.id); }
  for (const m of ['nightlife', 'events', 'map', 'transport', 'quick', 'reviews']) assert.ok(!C.site.modules[m], m + ' off');
});

test('sample guide: what a guest sees first (name in six languages, cover, logo, check-out, Wi-Fi, tonight\'s bin, 112, the house page)', () => {
  assert.deepEqual(C.site.names, NAME);
  for (const l of LANGS) assert.ok(NAME[l], 'name in ' + l);
  const h = C.files.house;
  assert.equal(h.cover, 'photo'); assert.equal(h.checkout, '11:00');
  assert.ok(existsSync(resolve(SRC, h.photo)), 'the cover beside it');
  // the cover at Ca La Kimberly's crop; the logo and every photo of the house page beside the file
  assert.equal(h.photoPos, JSON.parse(readFileSync(resolve(ROOT, 'sites', REF, 'content/house.json'), 'utf8')).photoPos);
  assert.ok(existsSync(resolve(SRC, C.site.logo)), 'the logo');
  const hp = C.files['house-page'];
  assert.ok(hp.photos.length >= 5 && hp.tour.length >= 5, 'photos by room');
  for (const f of [...hp.photos, ...hp.tour.flatMap(r => r.photos.map(x => hp.small + x.replace(/^guide\//, '')))]) assert.ok(existsSync(resolve(SRC, f)), f);
  for (const l of LANGS) assert.ok(hp.description[l] && hp.summary[l], 'about the house in ' + l);
  assert.ok(!hp.url && !hp.photosUrl && !hp.rating && !C.files.reviews, 'no listing link, no rating, no reviews');
  const w = C.private.wifi;
  assert.ok(w.networks[0].ssid && w.password, 'a made-up Wi-Fi');
  // a bin every evening, so Home's tile always says Tonight
  const days = new Set(C.files.garbage.fractions.flatMap(f => f.days));
  assert.equal(days.size, 7, [...days].join(','));
  const em = C.files.emergency.groups;
  assert.equal(em[0].items[0].phone, '112');
  assert.ok(em.flatMap(g => g.items).every(i => !i.phone || i.phone === '112'), 'no number but 112');
  for (const i of em.flatMap(g => g.items)) for (const l of LANGS) assert.ok(i.name[l] && i.what[l], `${i.id} in ${l}`);
  for (const b of C.files.message.blocks) for (const it of b.items) for (const l of LANGS) assert.ok(typeof it === 'string' || it[l], `house guide ${b.id} in ${l}`);
});

test('sample guide: it names no place, no business and no real guide; no position, no link out', () => {
  const BANNED = /\b(?:tarragona|catalonia|catalunya|cataluña|catalogne|katalonien|spain|españa|espanya|espagne|spanien|spanje|kimberly|gordei|bisbal|vendrell|penedès|penedes|barcelona|costa|sitges|prades|madrid|renfe|comarca|airbnb|google)\b|\(sample\)/iu;
  const hit = raw.match(BANNED);
  assert.ok(!hit, 'names ' + (hit && hit[0]));
  assert.ok(!('lat' in C.files.house) && !('lng' in C.files.house) && !('country' in C.files.house), 'no position, no country');
  // no position anywhere, no Google id, no link out, no phone but 112
  assert.ok(!/"(?:lat|lng|gid|gmaps|url|photosUrl|listing)"\s*:/.test(raw), 'no position, id or link');
  for (const f of ['markets', 'restaurants', 'todo']) for (const it of C.files[f].markets || C.files[f].items) { assert.equal(it.nomap, true, it.id); assert.equal(it.town, '', it.id); assert.equal(it.km_from_house, null, it.id); }
  assert.ok(!raw.includes(String.fromCharCode(0x2014)), 'no em-dash');
  // no file name says where the pictures come from
  const names = filesIn(SRC);
  assert.ok(!names.some(n => /kimberly|clk|gordei/i.test(n)), names.join(' '));
});

test('sample guide: the shared viewer\'s copy (g-app/sample, made by npm run build-viewer) is the same files', () => {
  const files = filesIn(SRC);
  assert.deepEqual(filesIn(BUILT), files, 'run npm run build-viewer');
  for (const f of files) assert.ok(readFileSync(resolve(BUILT, f)).equals(readFileSync(resolve(SRC, f))), f + ': run npm run build-viewer');
});

test('sample guide: around the house, places in general words, each with its reason, in six languages; a market within any three days', () => {
  assert.ok(AROUND.restaurants.length >= 3 && AROUND.restaurants.length <= 4 && AROUND.todo.length >= 3 && AROUND.todo.length <= 4, 'three or four of each');
  assert.ok(AROUND.markets.length >= 2 && AROUND.markets.length <= 3);
  for (const it of [...C.files.markets.markets, ...C.files.restaurants.items, ...C.files.todo.items])
    for (const l of LANGS) assert.ok(it.name[l] && it.description[l], `${it.id} in ${l}`);
  const days = new Set(C.files.markets.markets.flatMap(m => m.schedule.flatMap(r => r.days)));
  const week = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  for (let i = 0; i < 7; i++) assert.ok([0, 1, 2].some(k => days.has(week[(i + k) % 7])), 'a market within three days of ' + week[i]);
  assert.ok(days.size >= 6, 'a market today on most days: ' + [...days].join(','));
  assert.ok(!C.files.events, 'no Local events: dates would go stale');
});

test('sample guide: the first page\'s stand-in names the house as the sample does (onboarding-site/src/account.js)', () => {
  const js = readFileSync(resolve(ROOT, 'onboarding-site/src/account.js'), 'utf8');
  const m = js.match(/const AC_SAMPLE_NAME = (\{[^}]*\});/);
  assert.ok(m, 'AC_SAMPLE_NAME');
  const names = Function('return ' + m[1])();
  for (const l of ['en', 'es', 'fr', 'ca']) assert.equal(names[l], NAME[l], l);
  assert.ok(!/ca-la-kimberly|Ca La Kimberly'/.test(js.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')), 'no real guide in the first page\'s code');
  // its cover is the sample's own
  const cover = js.match(/AC_COVER = '\/g-app\/sample\/([^']+)'/);
  assert.ok(cover && cover[1] === C.files.house.photo, 'the stand-in shows the sample\'s cover');
});
