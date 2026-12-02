// The language a guide opens in from the phone's languages (engine/src/lang-pick.js, its table engine/src/lang-table.js made
// from Unicode CLDR by engine/scripts/lang-table.mjs).   node --test 'engine/scripts/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { pickLang } from '../src/lang-pick.js';
import { LANG_TABLE } from '../src/lang-table.js';
import { makeTable } from './lang-table.mjs';

const SIX = ['en', 'es', 'fr', 'ca', 'de', 'nl'];
test('the first of the phone\'s languages the guide offers, the country ignored', () => {
  assert.equal(pickLang(['ca-ES', 'es-ES', 'en'], SIX), 'ca');
  assert.equal(pickLang(['pt-BR', 'fr-FR'], SIX), 'fr');
  assert.equal(pickLang(['es-MX'], ['en', 'es']), 'es');
  assert.equal(pickLang(['es-419'], ['en', 'es']), 'es');
  assert.equal(pickLang(['ca_ES'], ['ca', 'es']), 'ca', 'Catalan phone, Catalan guide: Catalan');
});
test('a language the phone itself lists comes before any fallback', () => {
  assert.equal(pickLang(['ca', 'en-GB'], ['en', 'es']), 'en');
  assert.equal(pickLang(['eu-FR', 'es'], ['fr', 'es']), 'es');
});
// Yohann's own examples, 2 Dec 2026.
test('Catalan phone, no Catalan: Spanish, also when the guide has French too', () => {
  assert.equal(pickLang(['ca-ES'], ['en', 'es', 'fr']), 'es');
  assert.equal(pickLang(['ca-ES'], ['fr', 'es']), 'es');
  assert.equal(pickLang(['ca'], ['fr', 'es']), 'es', 'no country on the phone: the close language');
  assert.equal(pickLang(['gl'], SIX), 'es');
  assert.equal(pickLang(['eu-ES', 'it'], ['es', 'en']), 'es');
});
test('Basque on a French phone: French; with no French in the guide, Spanish before English', () => {
  assert.equal(pickLang(['eu-FR'], SIX), 'fr');
  assert.equal(pickLang(['eu-FR'], ['en', 'es']), 'es');
});
test('Arabic on a Moroccan phone: French; Urdu on an Indian phone: English', () => {
  assert.equal(pickLang(['ar-MA'], SIX), 'fr');
  assert.equal(pickLang(['ar-MA'], ['en', 'es']), 'en');
  assert.equal(pickLang(['ur-IN'], SIX), 'en');
  assert.equal(pickLang(['ur'], ['es', 'en', 'fr']), 'en');
});
test('the most used language of the country wins', () => {
  assert.equal(pickLang(['ca-AD'], ['fr', 'es']), 'es', 'Andorra: Spanish is more used than French');
  assert.equal(pickLang(['it-CH'], ['fr', 'de', 'en']), 'de', 'Switzerland: German before French');
  assert.equal(pickLang(['ca-GB'], ['fr', 'es']), 'es', 'a Catalan phone set to the UK keeps the close language, not the UK\'s second one');
  assert.equal(pickLang(['br-FR'], ['en', 'fr']), 'fr');
  assert.equal(pickLang(['fy-NL'], ['en', 'nl']), 'nl');
  assert.equal(pickLang(['lb'], ['fr', 'de', 'en']), 'de');
});
test('nothing fits: English; no English: the guide\'s first language', () => {
  assert.equal(pickLang(['ja'], SIX), 'en');
  assert.equal(pickLang(['ja-JP'], ['es', 'fr']), 'es');
  assert.equal(pickLang(undefined, ['fr']), 'fr');
  assert.equal(pickLang([''], ['fr', 'en']), 'en');
});

test('the table names every language of the engine and nothing else', () => {
  const engine = readdirSync(new URL('../src/i18n/', import.meta.url)).filter(f => /^[a-z]{2}\.json$/.test(f)).map(f => f.slice(0, 2)).sort();
  assert.deepEqual(LANG_TABLE.langs, engine, 'a language was added or removed: run node engine/scripts/lang-table.mjs');
  const named = new Set([...Object.values(LANG_TABLE.close), ...Object.values(LANG_TABLE.regions)].flatMap(s => s.split(/[,|]/)).filter(Boolean));
  for (const l of named) assert.ok(engine.includes(l), l);
  assert.equal(LANG_TABLE.reach[0], 'en');
});

// Made-up files in the shape of cldr-json 49's (supplemental.languageMatching['written-new'].languageMatch rows with
// _desired, _supported, _distance, _oneway; supplemental.territoryInfo.<CC> with _population and languagePopulation).
test('the table from CLDR\'s files: main and other languages by share, close languages by distance', () => {
  const matching = { supplemental: { version: { _cldrVersion: '49' }, languageMatching: { 'written-new': { paradigmLocales: {}, matchVariables: {}, languageMatch: [
    { _desired: 'ca', _distance: 20, _oneway: true, _supported: 'es' },
    { _desired: 'rn', _distance: 35, _oneway: true, _supported: 'en' },
    { _desired: 'rn', _distance: 30, _oneway: true, _supported: 'fr' },
    { _desired: 'am-Ethi', _distance: 10, _oneway: true, _supported: 'en-Latn' },
    { _desired: '*', _distance: 80, _supported: '*' },
    { _desired: 'nb', _distance: 1, _supported: 'no' },
    { _desired: 'xx', _distance: 5, _supported: 'fr' },
  ] } } } };
  const territories = { supplemental: { version: { _cldrVersion: '49' }, territoryInfo: {
    MA: { _population: '1000', languagePopulation: { ar: { _populationPercent: '62', _officialStatus: 'official' }, en: { _populationPercent: '14' }, es: { _populationPercent: '0.065' }, fr: { _populationPercent: '36', _officialStatus: 'de_facto_official' } } },
    ES: { _population: '2000', languagePopulation: { ca: { _populationPercent: '17', _officialStatus: 'official_regional' }, en: { _populationPercent: '24' }, es: { _populationPercent: '99', _officialStatus: 'official' } } },
    NL: { _population: '10', languagePopulation: { en: { _populationPercent: '90' }, nl: { _populationPercent: '100', _officialStatus: 'official' } } },
    '001': { _population: '9', languagePopulation: { en: { _populationPercent: '100' } } },
    AQ: { _population: '0' },
  } } };
  const t = makeTable(matching, territories, ['es', 'en', 'fr', 'ca', 'nl']);
  assert.equal(t.cldr, '49');
  assert.deepEqual(t.langs, ['ca', 'en', 'es', 'fr', 'nl']);
  assert.deepEqual(t.regions, { MA: 'fr|en', ES: 'es|en,ca', NL: 'nl,en|' });
  assert.deepEqual(t.close, { ca: 'es', rn: 'fr,en', xx: 'fr' });
  assert.deepEqual(t.reach, ['es', 'en', 'fr', 'ca', 'nl']);
});
