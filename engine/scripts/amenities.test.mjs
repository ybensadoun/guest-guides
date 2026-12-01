// The amenity list (engine/src/amenities.json) and how a listing's words reach it in the builder
// (onboarding-site/src/amen.js, its pure top, run here on the real list). An amenity is named as the listing names it
// (Yohann, 27 Nov 2026: Airbnb said "Cocina de gas", the maker "Placa de cocina"): the kinds of an item ("of", "rx").
// Pure: nothing is fetched, nothing is written.   node --test engine/scripts/amenities.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const AMENS = JSON.parse(readFileSync(new URL('engine/src/amenities.json', root), 'utf8'));
const by = Object.fromEntries(AMENS.items.map(x => [x.id, x]));
const src = readFileSync(new URL('onboarding-site/src/amen.js', root), 'utf8').split('\nconst amCount')[0];
const M = new Function('AMENS', 'A', 'UIL', src + '\nreturn { amenMatch, amenFromListing, amenBase };')(AMENS, {}, 'es');
const read = (c, t) => M.amenFromListing({ amenityItems: [{ c, t }] })[0];

test('the list: no id twice, every item in a group and named in the six languages, no Airbnb code on two items', () => {
  assert.equal(new Set(AMENS.items.map(x => x.id)).size, AMENS.items.length);
  const codes = AMENS.items.flatMap(x => x.ab || []); assert.equal(new Set(codes).size, codes.length);
  for (const x of AMENS.items) { assert.ok(AMENS.groups.some(g => g.id === x.g), x.id); for (const l of ['en', 'es', 'fr', 'ca', 'de', 'nl']) assert.ok(x.t[l], `${x.id} ${l}`); }
});

test('a kind: of an item of the list that is no kind itself, in its group, with words that tell it and no code of its own', () => {
  const kinds = AMENS.items.filter(x => x.of); assert.ok(kinds.length >= 5);
  for (const x of kinds) { assert.ok(by[x.of] && !by[x.of].of, x.id); assert.equal(x.g, by[x.of].g, x.id); assert.ok(x.rx && new RegExp(x.rx), x.id); assert.ok(!x.ab, x.id); }
});

test('a listing that says which kind it has is named as it says, by Airbnb\'s code in any language', () => {
  assert.equal(read('96', 'Cocina de gas de acero inoxidable de Other'), 'hob_gas'); assert.equal(by.hob_gas.t.es, 'Cocina de gas');
  assert.equal(read('96', 'Stainless steel gas cooker'), 'hob_gas'); assert.equal(read('96', 'Gasherd'), 'hob_gas');
  assert.equal(read('96', 'Cocina eléctrica'), 'hob_electric'); assert.equal(read('96', 'Plaque à induction'), 'hob_induction');
  assert.equal(read('99', 'Barbacoa: carbón'), 'bbq_charcoal'); assert.equal(read('99', 'BBQ grill: gas'), 'bbq_gas');
});

test('a listing that names no kind, or two, keeps the item itself', () => {
  assert.equal(read('96', 'Fogones'), 'hob'); assert.equal(read('99', 'Barbacoa'), 'bbq'); assert.equal(read('99', 'BBQ grill: charcoal, gas'), 'bbq');
  assert.equal(read('7', 'Piscina descubierta privada: disponible según la temporada'), 'pool');
});

test('the same by its words alone, with a brand or a material around them', () => {
  for (const t of ['Gas stove', 'Stainless steel gas stove', 'Cocina de gas', 'Cuisinière à gaz']) assert.equal(M.amenMatch(t), 'hob_gas', t);
  assert.equal(M.amenMatch('Bosch stainless steel induction stove'), 'hob_induction'); assert.equal(M.amenMatch('Stove'), 'hob');
  assert.equal(M.amenMatch('Cocina'), 'kitchen'); assert.equal(M.amenMatch('Gas'), ''); assert.equal(M.amenMatch('Free washer – In unit'), 'washer');
  assert.equal(M.amenBase('hob_gas'), 'hob'); assert.equal(M.amenBase('pool'), 'pool');
});

// Yohann, 27 Nov 2026: "in the 'bathroom' it showed 'beach towels' and I just want 'towel'".
test('plain towels are an item of their own', () => {
  for (const t of ['Towels', 'towel', 'Toallas', 'Tovalloles']) assert.equal(M.amenMatch(t), 'towels', t);
  assert.equal(by.towels.g, 'bathroom'); assert.equal(read('40', 'Servicios básicos'), 'essentials'); assert.equal(M.amenMatch('Beach towels'), 'beach_towels');
});
