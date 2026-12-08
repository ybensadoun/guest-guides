// Food delivery apps in Eat and drink (engine/src/modules/places/delivery.js, README.md beside it, rule 36). Pure.
//   node --test engine/scripts/places-delivery.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dlNear, dlEntry, dlShown, DL_KM } from '../src/modules/places/delivery.js';

const APPS = JSON.parse(readFileSync(new URL('../src/modules/places/delivery.json', import.meta.url), 'utf8')).apps;
const RIDES = JSON.parse(readFileSync(new URL('../src/modules/transport/apps.json', import.meta.url), 'utf8')).apps;
const at = km => ({ lat: 40 + km * 0.008993, lng: 0 });
const H = at(0), city = (name, km) => ({ name, ...at(km) });

test('delivery.json: Glovo, Uber Eats, Just Eat, each with its own address; no id shared with the ride apps', () => {
  assert.deepEqual(APPS.map(a => a.id), ['glovo', 'ubereats', 'justeat']);
  assert.ok(APPS.every(a => /^https:\/\//.test(a.link) && a.name));
  assert.ok(!APPS.some(a => RIDES.some(r => r.id === a.id)));
});

test('dlNear: within 4 km of one of its cities, in the list\'s order; a row not sure yet says nothing', () => {
  assert.equal(DL_KM, 4);
  const rows = [{ app: 'justeat', cities: [city('A', 3.9)], checked_at: '2026-12-01T00:00:00Z' }, { app: 'glovo', cities: [city('B', 40), city('C', 2)], checked_at: '2026-12-02T00:00:00Z' },
    { app: 'ubereats', cities: [city('D', 4.2)], checked_at: '2026-12-02T00:00:00Z' }, { app: 'uber', cities: [city('E', 1)], checked_at: '2026-12-02T00:00:00Z' }];
  assert.deepEqual(dlNear(H, rows, APPS).map(a => [a.id, a.at]), [['glovo', '2026-12-02'], ['justeat', '2026-12-01']]);
  assert.deepEqual(dlNear(H, [{ app: 'glovo', cities: [city('C', 1)], checked_at: null }], APPS), []);
  assert.deepEqual(dlNear({ lat: 0, lng: 0 }, rows, APPS), []); assert.deepEqual(dlNear({}, rows, APPS), []); assert.deepEqual(dlNear(null, rows, APPS), []); assert.deepEqual(dlNear(H, null, APPS), []);
  // A town 8 km away: the ride apps reach it (12 km), the delivery apps do not.
  const far = [{ app: 'glovo', cities: [city('F', 8)], checked_at: '2026-12-02T00:00:00Z' }];
  assert.deepEqual(dlNear(H, far, APPS), []);
});

test('dlEntry: the app as content/restaurants.json holds it', () => {
  assert.deepEqual(dlEntry({ id: 'glovo', name: 'Glovo', link: 'https://glovoapp.com/', at: '2026-12-02' }), { id: 'glovo', name: 'Glovo', link: 'https://glovoapp.com/', src: { from: 'search', at: '2026-12-02' } });
  assert.deepEqual(dlEntry(APPS[1], '2026-12-08').src, { from: 'search', at: '2026-12-08' });
});

test('dlShown: Eat and drink only, each with a name and a web address', () => {
  const data = { items: [], delivery: [dlEntry(APPS[0]), { id: 'x', name: 'X', link: 'javascript:alert(1)' }, { id: 'y', link: 'https://y.example/' }] };
  assert.deepEqual(dlShown('eat', data).map(a => a.id), ['glovo']);
  assert.deepEqual(dlShown('night', data), []); assert.deepEqual(dlShown('todo', data), []);
  assert.deepEqual(dlShown('eat', { items: [] }), []); assert.deepEqual(dlShown('eat', null), []);
});
