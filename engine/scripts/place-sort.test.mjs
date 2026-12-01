// Two names of one place (engine/src/place-sort.js), the rule the worker and the maker's deck share.
//   node --test 'engine/scripts/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameNames, ownWords, sameSort, sortsOf } from '../src/place-sort.js';
import * as worker from '../../worker/places.mjs';

test('sameNames: one museum under its Spanish, Catalan and English names; the words in any order', () => {
  assert.equal(sameNames('Museo del Violonchelista Inventado', 'Museu del Violonchelista Inventado', 'todo'), true);
  assert.equal(sameNames('Museo Pau Casals', 'Pau Casals Museum', 'todo'), true);
  assert.equal(sameNames('Museu Pau Casals', 'Pau Casals Museum', 'todo'), true);
  assert.deepEqual(ownWords('Museu de Pau Casals'), ['pau', 'casals']);
});
test('sameNames: not the same when a word of its own differs, when the sort differs, or when a name has no word of its own', () => {
  assert.equal(sameNames('Museo Pau Casals', 'Museo Pau Picasso', 'todo'), false);
  assert.equal(sameNames('Museo Pau Casals', 'Pau Casals', 'todo'), false);   // a museum and something else of that name
  assert.equal(sameNames('El Roc de Sant Gaietà', 'Platja del Roc de Sant Gaietà', 'todo'), false);
  assert.equal(sameNames('Museo', 'Museum', 'todo'), false); assert.equal(sameNames('', '', 'todo'), false);
  assert.equal(sameNames('Can Pep', 'Restaurant Can Pep', 'eat'), true); assert.equal(sameNames('Can Pep', 'Restaurant Can Pep', 'todo'), false);
});
test('one rule: the worker hands on these very functions, it holds no copy', () => {
  assert.equal(worker.sameNames, sameNames); assert.equal(worker.sameSort, sameSort); assert.equal(worker.sortsOf, sortsOf);
});
