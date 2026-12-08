// The host's language first, the other languages after the build (Yohann, 7 Dec 2026; worker/translate-after.mjs, 8 Dec
// 2026): the pairs the job carries, the fill of a guide's content and draft, what is left and when it is asked again, and
// the worker's few lines that use them (read as text: importing guide-worker.mjs starts it). No network, nothing paid.
//   node --test worker/test/translate-after.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pairsOf, laterRow, askedOf, mapOf, leftOver, fillContent, langsOf, retryOf, waiting, WAITS } from '../translate-after.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const clone = x => JSON.parse(JSON.stringify(x));
// A guide as stage 1 leaves it: Spanish source, every other language a copy of the Spanish words.
const built = () => ({
  site: { languages: ['es', 'en', 'de'] },
  files: {
    message: { blocks: [{ title: { es: 'Llegada', en: 'Llegada', de: 'Llegada' }, items: [{ es: 'Sigue el camino de tierra', en: 'Sigue el camino de tierra', de: 'Sigue el camino de tierra' }] }] },
    house: { name: { es: 'Can Prova', en: 'Can Prova', de: 'Can Prova' }, rules: [{ es: 'No fumar', en: 'No smoking', de: 'Nicht rauchen' }] },
    todo: { items: [{ id: 'x', description: { es: 'Un castillo', en: 'Un castillo', de: '' } }] }
  },
  i18n: { es: { appName: 'Can Prova', houseName: 'Can Prova', brandSub: 'Calafell', welcome: 'Bienvenidos' }, en: { appName: 'Can Prova', houseName: 'Can Prova', brandSub: 'Calafell', welcome: 'Bienvenidos' }, de: { appName: 'Can Prova', houseName: 'Can Prova', brandSub: 'Calafell', welcome: 'Bienvenidos' } }
});
const MAP = {
  'Llegada': { en: 'Arrival', de: 'Ankunft' },
  'Sigue el camino de tierra': { en: 'Follow the dirt track', de: 'Folge dem Feldweg' },
  'No fumar': { en: 'NO', de: 'NEIN' },               // a real translation is there: never replaced
  'Un castillo': { en: 'A castle', de: 'Eine Burg' },
  'Bienvenidos': { en: 'Welcome', de: 'Willkommen' },
  'Can Prova': { en: 'Can Prova', de: 'Can Prova' },   // a name, the same in every language
  'Calafell': { en: 'Calafell town', de: 'Calafell Stadt' }
};

test('pairs: what the guide shows in the source language beside the original text, no empty side, no duplicate', () => {
  const need = ['Llegada', 'Follow the track', '', '  ', 'Llegada', 'Sin respuesta', 'Mismo'];
  const map1 = { 'Follow the track': { es: 'Sigue el camino de tierra' }, 'Llegada': { es: 'Llegada' }, 'Mismo': { es: 'Sigue el camino de tierra' } };
  assert.deepEqual(pairsOf(need, map1, 'es'), [['Llegada', 'Llegada'], ['Sigue el camino de tierra', 'Follow the track'], ['Sin respuesta', 'Sin respuesta']]);
  assert.deepEqual(pairsOf([], {}, 'es'), []); assert.deepEqual(pairsOf(null, null, 'es'), []);
});

test('the job\'s row: only the other languages, nothing when there are none or nothing to translate', () => {
  const texts = [['Llegada', 'Llegada']];
  assert.deepEqual(laterRow('g1', { src: 'es', langs: ['en', 'es', 'de', 'it', 'en'], texts }), { guide_id: 'g1', kind: 'translate', langs: ['en', 'de'], params: { from: 'build', src: 'es', texts, tries: 0 } });
  assert.equal(laterRow('g1', { src: 'es', langs: ['es'], texts }), null);
  assert.equal(laterRow('g1', { src: 'es', langs: ['en'], texts: [] }), null);
});

test('fill: copies of the source words take the translation, in files and content.i18n; the source, real translations and fixed names stay', () => {
  const c = built(), n = fillContent(c, MAP, 'es', ['en', 'de']);
  const b = c.files.message.blocks[0];
  assert.deepEqual(b.title, { es: 'Llegada', en: 'Arrival', de: 'Ankunft' });
  assert.deepEqual(b.items[0], { es: 'Sigue el camino de tierra', en: 'Follow the dirt track', de: 'Folge dem Feldweg' });
  assert.deepEqual(c.files.house.rules[0], { es: 'No fumar', en: 'No smoking', de: 'Nicht rauchen' });   // a real translation left alone
  assert.deepEqual(c.files.todo.items[0].description, { es: 'Un castillo', en: 'A castle', de: 'Eine Burg' });   // an empty one filled too
  assert.deepEqual(c.files.house.name, { es: 'Can Prova', en: 'Can Prova', de: 'Can Prova' });   // identical in every language: nothing changes, nothing counted
  assert.equal(c.i18n.en.welcome, 'Welcome'); assert.equal(c.i18n.de.welcome, 'Willkommen'); assert.equal(c.i18n.es.welcome, 'Bienvenidos');
  for (const l of ['en', 'de']) { assert.equal(c.i18n[l].brandSub, 'Calafell'); assert.equal(c.i18n[l].appName, 'Can Prova'); }   // the generator never translates these
  assert.equal(n, 8);
  assert.equal(fillContent(c, MAP, 'es', ['en', 'de']), 0, 'a second fill changes nothing');
});

test('fill: a text the host changed meanwhile is left alone, in every language', () => {
  const c = built(); c.files.message.blocks[0].items[0] = { es: 'Sigue el camino nuevo', en: 'Sigue el camino nuevo', de: 'Sigue el camino nuevo' };
  c.i18n.en.welcome = 'Hello there';   // the host wrote their own English welcome
  fillContent(c, MAP, 'es', ['en', 'de']);
  assert.deepEqual(c.files.message.blocks[0].items[0], { es: 'Sigue el camino nuevo', en: 'Sigue el camino nuevo', de: 'Sigue el camino nuevo' });
  assert.equal(c.i18n.en.welcome, 'Hello there'); assert.equal(c.i18n.de.welcome, 'Willkommen');
});

test('fill: only the languages asked and the copy has; a draft is filled the same way; an empty map does nothing', () => {
  const live = built(), draft = clone(built());
  draft.files.message.blocks[0].title.en = 'Getting here';   // the host's own English in the draft
  assert.deepEqual(langsOf(live, ['en', 'de', 'fr']), ['en', 'de']);
  fillContent(live, MAP, 'es', ['en']); fillContent(draft, MAP, 'es', langsOf(draft, ['en', 'de']));
  assert.equal(live.files.message.blocks[0].title.de, 'Llegada', 'German not asked');
  assert.deepEqual(draft.files.message.blocks[0].title, { es: 'Llegada', en: 'Getting here', de: 'Ankunft' });
  const c = built(), before = clone(c);
  assert.equal(fillContent(c, {}, 'es', ['en', 'de']), 0); assert.deepEqual(c, before);
  assert.equal(fillContent(null, MAP, 'es', ['en']), 0);
});

test('the answer by original becomes the map by shown; what is missing in a language is left over', () => {
  const pairs = [['Sigue el camino de tierra', 'Follow the track'], ['Llegada', 'Llegada'], ['Sin respuesta', 'Sin respuesta']];
  const tr = { 'Follow the track': { en: 'Follow the dirt track', de: 'Folge dem Feldweg' }, 'Llegada': { en: 'Arrival', de: ' ' } };
  assert.deepEqual(mapOf(pairs, tr, ['en', 'de']), { 'Sigue el camino de tierra': { en: 'Follow the dirt track', de: 'Folge dem Feldweg' }, 'Llegada': { en: 'Arrival' } });
  assert.deepEqual(leftOver(pairs, tr, ['en', 'de']), [['Llegada', 'Llegada'], ['Sin respuesta', 'Sin respuesta']]);
  assert.deepEqual(leftOver(pairs, {}, ['en']), pairs);
  assert.deepEqual(mapOf(pairs, {}, ['en']), {});
});

test('retries: 30 minutes later, then 24 hours later, then none; a waiting job is passed over until its time', () => {
  const now = Date.parse('2026-12-08T10:00:00Z'), left = [['Llegada', 'Llegada']];
  const j0 = { guide_id: 'g1', langs: ['en', 'de'], params: { from: 'build', src: 'es', texts: [...left, ['a', 'b']], tries: 0 } };
  const r1 = retryOf(j0, left, now);
  assert.deepEqual(r1, { guide_id: 'g1', kind: 'translate', langs: ['en', 'de'], params: { from: 'build', src: 'es', texts: left, tries: 1, wait: new Date(now + 30 * 60e3).toISOString() } });
  const r2 = retryOf({ ...j0, params: r1.params }, left, now);
  assert.equal(r2.params.tries, 2); assert.equal(r2.params.wait, new Date(now + 24 * 3600e3).toISOString()); assert.equal(WAITS[1], 24 * 3600e3);
  assert.equal(retryOf({ ...j0, params: r2.params }, left, now), null, 'after the last try: told, not asked again');
  assert.equal(retryOf(j0, [], now), null, 'nothing left: no retry');
  assert.equal(waiting(r1, now), true); assert.equal(waiting(r1, now + 31 * 60e3), false);
  assert.equal(waiting({ params: {} }, now), false); assert.equal(waiting({ params: null }, now), false); assert.equal(waiting({}, now), false);
});

test('the worker: stage 1 in the source language only (a first draft being finished as before), the job queued after the save, the job mode, the wait, the alert kind', () => {
  const src = readFileSync(join(ROOT, 'worker/guide-worker.mjs'), 'utf8'), lines = src.split('\n');
  const at = re => { const i = lines.findIndex(l => re.test(l)); assert.ok(i >= 0, 'not in the worker: ' + re); return i; };
  at(/const map = await translate\(need, FD \? \[srcLang, \.\.\.langs\] : \[srcLang\], srcLang\);/);
  at(/if \(!FD\) later = \{ src: srcLang, langs, texts: pairsOf\(need, map, srcLang\) \};/);
  const save = at(/^ {2}if \(FD\) await finishSave\(FD, body, \{ rest \}\); else await patch\(id, body\);/), row = at(/^ {2}const lr = later && laterRow\(id, later\);/), post = at(/^ {2}if \(lr\) await rest\('\/rest\/v1\/guide_jobs'/), thin = at(/^ {2}if \(thin\.length\) problem\('build_thin'/);
  assert.ok(save < row && row + 1 === post && post < thin, 'queued only after the save, and a failure to queue reaches build_thin');
  assert.match(lines[post], /e => thin\.push\(/);
  at(/if \(\(j\.params \|\| \{\}\)\.from === 'build'\) return laterJob\(j, jp\);/);
  at(/if \(waiting\(j\)\) continue;/);
  assert.match(src, /problem\('languages_left'/);
  assert.ok(readFileSync(join(ROOT, 'worker/alert.mjs'), 'utf8').includes("languages_left: '"));
  assert.doesNotMatch(readFileSync(join(ROOT, 'worker/translate-after.mjs'), 'utf8'), /\brest\(|fetch\(|from '\.\/guide-worker\.mjs'/, 'the pure parts reach nothing');
});

test('a copy whose punctuation the build repaired is still a copy, and still filled', async () => {
  const { fillContent } = await import('../translate-after.mjs');
  const c = { files: { a: { t: { es: '¿Dónde está la llave? En la caja, junto a la puerta', de: 'Dónde está la llave? En la caja, junto a la puerta', fr: 'Où est la clé ?' } } }, i18n: {} };
  const map = { 'Dónde está la llave? En la caja — junto a la puerta': { de: 'Wo ist der Schlüssel? Im Kasten neben der Tür', fr: 'Autre' } };
  assert.equal(fillContent(c, map, 'es', ['de', 'fr']), 1);
  assert.equal(c.files.a.t.de, 'Wo ist der Schlüssel? Im Kasten neben der Tür');
  assert.equal(c.files.a.t.fr, 'Où est la clé ?');   // a real translation stays
});

// The source language is tidied at the build (worker/translate.mjs, 8 Dec 2026: Yohann's "SLOW, BUT RELIABLE and with 5G
// all along"): stage 2 translates the tidied words the guide shows, and they still find every copy, the shouted one too.
test('stage 2 asks the tidied words; the fill finds a copy whether it holds the tidied text or the shouted original', () => {
  const shout = 'SLOW, BUT RELIABLE and with 5G all along', tidy = 'Slow, but reliable and with 5G all along';
  const need = [shout, 'fastest and most comfortable, but can be pricey'];
  const stage1 = { [shout]: { es: tidy }, 'fastest and most comfortable, but can be pricey': { es: 'Fastest and most comfortable, but can be pricey' } };
  const pairs = pairsOf(need, stage1, 'es');
  assert.deepEqual(pairs, [[tidy, shout], ['Fastest and most comfortable, but can be pricey', 'fastest and most comfortable, but can be pricey']]);
  assert.deepEqual(askedOf(pairs), [tidy, 'Fastest and most comfortable, but can be pricey']);
  assert.deepEqual(askedOf([[tidy, shout], [tidy, 'other'], ['', 'x'], 'broken']), [tidy]);
  const tr = { [tidy]: { en: 'Slow but reliable, with 5G all the way', de: 'Langsam, aber zuverlässig, mit 5G auf der ganzen Strecke' } };
  const map = mapOf(pairs, tr, ['en', 'de']);
  assert.deepEqual(map[tidy], tr[tidy]);
  assert.deepEqual(leftOver(pairs, tr, ['en', 'de']).map(p => p[0]), ['Fastest and most comfortable, but can be pricey']);
  // The guide as stage 1 left it (every language a copy of the tidied words), and one copy still shouted (a guide built before).
  const c = { site: { languages: ['es', 'en', 'de'] }, files: { t: { a: { es: tidy, en: tidy, de: shout } } }, i18n: {} };
  assert.equal(fillContent(c, map, 'es', ['en', 'de']), 2);
  assert.deepEqual(c.files.t.a, { es: tidy, en: tr[tidy].en, de: tr[tidy].de });
  // A job queued before 8 Dec 2026 whose answer comes back by the original: still read.
  assert.deepEqual(mapOf(pairs, { [shout]: { en: 'X' } }, ['en']), { [tidy]: { en: 'X' } });
});

test('the worker: stage 2 translates what the guide shows (the tidied words), not the originals', () => {
  const src = readFileSync(join(ROOT, 'worker/guide-worker.mjs'), 'utf8');
  assert.match(src, /const shown = askedOf\(pairs\);\n\s*const tr = shown\.length && langs\.length \? await translate\(shown, langs, src,/);
});
