// An automatic event found again gains "kidsfun" or "dogs" when a source now says so (worker/event-tags.mjs, 8 Dec 2026):
// never removed, never on the host's own event, nothing else changed. mergeEvents (worker/guide-worker.mjs) is read as text,
// never imported (importing it starts the worker). Nothing runs but the functions.   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gainTags, EV_TAGS } from '../event-tags.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

test('gainTags: the two filters of Things to do, from the engine\'s one list', () => {
  assert.deepEqual(EV_TAGS, ['kidsfun', 'dogs']);
});

test('gainTags: an automatic event gains a missing tag found later, keeps the ones it had, never loses one', () => {
  const ev = { id: 'fair', auto: true, tags: ['free'] };
  assert.deepEqual(gainTags(ev, { tags: ['kidsfun', 'crafts'] }), ['kidsfun']);
  assert.deepEqual(ev.tags, ['free', 'kidsfun']);   // only the two filters' tags: "crafts" is not taken this way
  assert.deepEqual(gainTags(ev, { tags: ['dogs', 'kidsfun'] }), ['dogs']);
  assert.deepEqual(ev.tags, ['free', 'kidsfun', 'dogs']);
  // Found again without them: nothing removed.
  assert.deepEqual(gainTags(ev, { tags: [] }), []); assert.deepEqual(gainTags(ev, {}), []);
  assert.deepEqual(ev.tags, ['free', 'kidsfun', 'dogs']);
  // No tags before: the list is made.
  const bare = { id: 'b', auto: true };
  assert.deepEqual(gainTags(bare, { tags: ['dogs'] }), ['dogs']); assert.deepEqual(bare.tags, ['dogs']);
  // Nothing new: the event is left as it was (no empty list written).
  const none = { id: 'n', auto: true };
  assert.deepEqual(gainTags(none, { tags: ['free'] }), []); assert.ok(!('tags' in none));
});

test('gainTags: the host\'s own event is never touched', () => {
  const own = { id: 'own', tags: ['free'] };
  assert.deepEqual(gainTags(own, { tags: ['kidsfun', 'dogs'] }), []);
  assert.deepEqual(own.tags, ['free']);
  assert.deepEqual(gainTags({ id: 'x', auto: false }, { tags: ['dogs'] }), []);
});

test('mergeEvents: tags gained only on an automatic event found again, after the host\'s own are skipped (read as text)', () => {
  const src = readFileSync(resolve(ROOT, 'worker/guide-worker.mjs'), 'utf8');
  const i = src.indexOf('function mergeEvents('); assert.ok(i >= 0, 'mergeEvents not found');
  const body = src.slice(i, src.indexOf('\n}\n', i));
  const skip = body.indexOf('if (!same.auto) continue;'), gain = body.indexOf('gainTags(same, f)');
  assert.ok(skip > 0 && gain > skip, 'gainTags is called after the host\'s own events are skipped');
  assert.equal(body.split('gainTags(').length - 1, 1, 'called once, on the event found again');
  assert.ok(/import \{ gainTags \} from '\.\/event-tags\.mjs';/.test(src), 'imported from event-tags.mjs');
  // The research is told to give them only from a source, after the kinds the event-kinds test reads.
  const shape = (src.match(/\nconst EVENT_SHAPE = '([^\n]*)';/) || [])[1] || '';
  assert.ok(/"type" is one of: [^.]*\. Every event/.test(shape), 'the kinds span is unchanged');
  assert.ok(/put "kidsfun" only when a source says the event is for children or families, and "dogs" only when a source says dogs are welcome; never guess/.test(shape), 'EVENT_SHAPE: kidsfun and dogs only from a source');
  assert.ok(shape.indexOf('"kidsfun"') > shape.indexOf('Every event'), 'after the kinds span');
});
