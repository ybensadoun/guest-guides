// One place is listed once (Yohann's meeting with hosts, 27 Nov 2026: a museum "shown twice in the 'what to do'"): Google's
// card and the research's card of the same place meet by the Google id, whatever their two names. The generator
// (engine/scripts/generate-site.py) on invented data. Needs python3 with Pillow and NumPy, as the worker does.
//   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const found = (name, gid, n) => ({ id: 'f' + n, name: { en: name }, name_local: name, type: { en: 'A made-up place' }, icon: 'palette', group: 'sights', town: 'Vilainventada',
  lat: 41.2 + n / 100, lng: 1.5, km_from_house: 3 + n, description: { en: 'The research\'s own words about ' + name + '.' }, gid, tags: [], flags: [] });

test('generator: a place kept as Google\'s card and found by the research is one item; a card turned down takes its research twin with it; a kept card with no name takes the research\'s', () => {
  const src = mkdtempSync(join(tmpdir(), 'gen-once-')), slug = 'zz-test-once-' + process.pid, site = resolve(ROOT, 'sites', slug);
  writeFileSync(join(src, 'host.json'), JSON.stringify({ answers: { placeName: 'Test house', town: 'Vilainventada', languages: ['en', 'es'],
    swipes: {
      Gmuseum00001: { id: 'Gmuseum00001', d: 'yes', cat: 'todo', c: 'Go on a rainy day' },                       // Google's card of the museum, kept
      'r:inventedcellistmuseum': { id: 'r:inventedcellistmuseum', d: 'yes', cat: 'todo', name: 'Invented Cellist Museum' },   // and the research's card of it, kept too (answers saved before 1 Dec 2026)
      Gtower000002: { id: 'Gtower000002', d: 'no', cat: 'todo' },                                                // Google's card of the tower, turned down
      Gvillage0003: { id: 'Gvillage0003', d: 'yes', cat: 'todo' } } } }));                                       // a card our directory cannot name
  // What the worker's lookup gave: the museum under its Catalan name, the village with no name.
  writeFileSync(join(src, 'geocode.json'), JSON.stringify({
    'gid:Gmuseum00001': { name: 'Museu del Violoncel·lista Inventat', lat: 41.21, lng: 1.5, km: 4, town: 'Vilainventada', gid: 'Gmuseum00001', kind: 'palette' },
    'gid:Gvillage0003': { noname: true, lat: 41.23, lng: 1.5, km: 6, gid: 'Gvillage0003', pos: { from: 'google', at: '2026-12-01' } } }));
  mkdirSync(join(src, 'research'));
  writeFileSync(join(src, 'research/todo.json'), JSON.stringify({ items: [found('Invented Cellist Museum', 'Gmuseum00001', 1), found('Turned Down Tower', 'Gtower000002', 2), found('Invented Rock Village', 'Gvillage0003', 3), found('Another Made-up Place', 'Gother000004', 4)] }));
  try {
    const r = spawnSync('python3', ['engine/scripts/generate-site.py', src, '--slug', slug, '--lat', '41.2', '--lng', '1.5', '--research', join(src, 'research')], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, (r.stderr || '').slice(-400));
    const doc = JSON.parse(readFileSync(join(site, 'content/todo.json'), 'utf8')), items = doc.items, more = JSON.parse(readFileSync(join(site, 'docs/more-places.json'), 'utf8'));
    // The museum: once, the research's item (its name and what it holds) with the host's comment.
    const museum = items.filter(x => x.gid === 'Gmuseum00001');
    assert.equal(museum.length, 1); assert.equal(museum[0].name.en, 'Invented Cellist Museum'); assert.equal(museum[0].description.en, 'Go on a rainy day'); assert.equal(museum[0].hostPick, true);
    assert.equal(items.filter(x => /Violoncel|Cellist/.test(JSON.stringify(x.name))).length, 1);
    // The village nobody could name has the research's name, and does not wait for the host.
    const village = items.filter(x => x.gid === 'Gvillage0003');
    assert.equal(village.length, 1); assert.equal(village[0].name.en, 'Invented Rock Village'); assert.equal(doc.unnamed, undefined);
    assert.deepEqual(items.map(x => x.gid).sort(), ['Gmuseum00001', 'Gvillage0003']);
    // What waits as cards in the editor: only the place the host has not seen. Not the museum again, not the tower they turned down.
    assert.deepEqual(more.map(x => x.name.en), ['Another Made-up Place']);
  } finally { rmSync(site, { recursive: true, force: true }); rmSync(src, { recursive: true, force: true }); }
});
