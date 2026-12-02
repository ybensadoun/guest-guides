// The language a guide opens in from the phone's languages (engine/src/lang-pick.js).   node --test 'engine/scripts/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickLang } from '../src/lang-pick.js';

const SIX = ['en', 'es', 'fr', 'ca', 'de', 'nl'];
test('the first of the phone\'s languages the guide offers, regions ignored', () => {
  assert.equal(pickLang(['ca-ES', 'es-ES', 'en'], SIX), 'ca');
  assert.equal(pickLang(['pt-BR', 'fr-FR'], SIX), 'fr');
  assert.equal(pickLang(['es-MX'], ['en', 'es']), 'es');
});
test('a phone in Catalan, Galician or Basque reads Spanish when the guide has none of its languages', () => {
  assert.equal(pickLang(['ca-ES'], ['en', 'es', 'fr']), 'es');
  assert.equal(pickLang(['gl'], SIX), 'es');
  assert.equal(pickLang(['eu-ES', 'it'], ['es', 'en']), 'es');
});
test('a language the phone itself lists comes before a close one', () => {
  assert.equal(pickLang(['ca', 'en-GB'], ['en', 'es']), 'en');
});
test('no Spanish either: English; no English: the guide\'s first language', () => {
  assert.equal(pickLang(['ca'], ['en', 'fr']), 'en');
  assert.equal(pickLang(['ja'], SIX), 'en');
  assert.equal(pickLang(['ja'], ['es', 'fr']), 'es');
  assert.equal(pickLang(undefined, ['fr']), 'fr');
});
