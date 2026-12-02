// The sample guide of the maker's first page (engine/scripts/sample-guide.mjs): it loads in the shape the shared viewer
// expects (engine/src/viewer.js, /sample?embed), it names no place, and the copies are in step.
//   node --test engine/scripts/sample-guide.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAME, ASSET_BASE } from './sample-guide.mjs';
import { WORLDS, worldOf } from '../src/worlds.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = resolve(ROOT, 'sites/_viewer/public/sample'), BUILT = resolve(ROOT, 'onboarding-site/g-app/sample');
const raw = readFileSync(resolve(SRC, 'guide.json'), 'utf8'), G = JSON.parse(raw), C = G.content;
const LANGS = ['en', 'es', 'fr', 'ca', 'de', 'nl'];

test('sample guide: the shape the viewer reads (content.site, files, i18n, private; theme with a known world)', () => {
  assert.ok(C && C.site && C.files && C.i18n, 'content, site, files, i18n');
  assert.deepEqual(C.site.languages, LANGS);
  assert.equal(C.assetBase, ASSET_BASE);
  assert.equal(C.site.slug, 'sample');
  assert.ok(worldOf(G.theme.world) && WORLDS[G.theme.world], 'a colour world of worlds.js');
  for (const l of LANGS) assert.ok(C.i18n[l], 'i18n ' + l);
  const secs = C.files.sections.sections;
  assert.deepEqual(secs.map(s => s.id), ['garbage', 'message', 'emergency']);
  for (const s of secs) { assert.equal(s.status, 'live', s.id); assert.ok(C.files[s.id], 'its file: ' + s.id); assert.equal(C.site.modules[s.id], true, s.id); }
  for (const m of ['markets', 'restaurants', 'todo', 'nightlife', 'events', 'map', 'transport', 'house']) assert.ok(!C.site.modules[m], m + ' off');
});

test('sample guide: what a guest sees first (name in six languages, cover, check-out, Wi-Fi, tonight\'s bin, 112)', () => {
  assert.deepEqual(C.site.names, NAME);
  for (const l of LANGS) assert.ok(NAME[l], 'name in ' + l);
  const h = C.files.house;
  assert.equal(h.photo, 'cover.svg'); assert.equal(h.cover, 'photo'); assert.equal(h.checkout, '11:00');
  assert.ok(existsSync(resolve(SRC, h.photo)), 'the cover beside it');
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

test('sample guide: it names no place, no business and no real guide; no position', () => {
  const BANNED = /\b(?:tarragona|catalonia|catalunya|cataluña|catalogne|katalonien|spain|españa|espanya|espagne|spanien|spanje|kimberly|barcelona|costa|sitges|prades|madrid|renfe|comarca|airbnb\.com|google)\b|\(sample\)/iu;
  const hit = raw.match(BANNED);
  assert.ok(!hit, 'names ' + (hit && hit[0]));
  assert.ok(!('lat' in C.files.house) && !('lng' in C.files.house) && !('country' in C.files.house), 'no position, no country');
  assert.ok(!/\u2014/.test(raw), 'no em-dash');
  const svg = readFileSync(resolve(SRC, 'cover.svg'), 'utf8');
  assert.ok(!/<image|href=|<text/i.test(svg), 'the cover is drawn: no picture, no link, no words');
});

test('sample guide: the shared viewer\'s copy (g-app/sample, made by npm run build-viewer) is the same file', () => {
  for (const f of ['guide.json', 'cover.svg']) assert.equal(readFileSync(resolve(BUILT, f), 'utf8'), readFileSync(resolve(SRC, f), 'utf8'), f + ': run npm run build-viewer');
});

test('sample guide: the first page\'s stand-in names the house as the sample does (onboarding-site/src/account.js)', () => {
  const js = readFileSync(resolve(ROOT, 'onboarding-site/src/account.js'), 'utf8');
  const m = js.match(/const AC_SAMPLE_NAME = (\{[^}]*\});/);
  assert.ok(m, 'AC_SAMPLE_NAME');
  const names = Function('return ' + m[1])();
  for (const l of ['en', 'es', 'fr', 'ca']) assert.equal(names[l], NAME[l], l);
  assert.ok(!/ca-la-kimberly|Ca La Kimberly'/.test(js.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')), 'no real guide in the first page\'s code');
});
