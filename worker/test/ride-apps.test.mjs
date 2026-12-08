// Ride apps looked up on request (worker/ride-apps.mjs): the answer read, the cities placed by our gazetteer, the shared
// record renewed only when old, the editor's job. A fake Claude, a fake database, a fake town reader: no network.
//   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APPS, DELIVERY, appsPrompt, readApps, refreshApps, appsJob, appsNear } from '../ride-apps.mjs';

globalThis.fetch = async () => { throw new Error('no network in tests'); };
const NOW = new Date('2026-11-16T12:00:00Z'), ago = n => new Date(+NOW - n * 864e5).toISOString();
const SURE = { uber: { sure: true, cities: [{ name: 'Madrid', lat: 40.42, lng: -3.70 }, { name: 'Barcelona', lat: 41.39, lng: 2.17 }, { name: 'Nowhere', lat: 10, lng: 10 }], sources: ['https://www.uber.com/es/es/cities/'] },
  cabify: { sure: true, cities: [{ name: 'Madrid', lat: 40.42, lng: -3.7 }], sources: ['https://cabify.com/es'] }, bolt: { sure: false } };
// Our gazetteer: Madrid and Barcelona only, at their own positions.
const GAZ = { Madrid: { lat: 40.4165, lng: -3.70256 }, Barcelona: { lat: 41.38879, lng: 2.15899 } };
const place = async cities => cities.filter(c => GAZ[c.name]).map(c => ({ name: c.name, ...GAZ[c.name] }));
function fakeDb(rows = [], guide = null) {
  const R = rows.map(r => ({ ...r })), calls = [];
  const rest = async (path, o = {}) => { calls.push([o.method || 'GET', path, o.body]);
    if (path.startsWith('/rest/v1/ride_apps')) { if ((o.method || 'GET') === 'GET') return R.map(r => ({ ...r })); const i = R.findIndex(r => r.app === o.body.app); if (i < 0) R.push({ cities: [], sources: [], checked_at: null, ...o.body }); else R[i] = { ...R[i], ...o.body }; return null; }
    if (path.startsWith('/rest/v1/guides')) return [guide];
    throw new Error('not expected: ' + path); };
  return { rest, R, calls };
}

test('appsPrompt: every app, Spain, their own pages first, JSON only', () => {
  const p = appsPrompt();
  assert.ok(APPS.every(a => p.includes(`"${a.id}"`))); assert.match(p, /cities of Spain/); assert.match(p, /own pages first/); assert.match(p, /Return only JSON/);
});

test('readApps: sure, at least 2 cities with a position, a source', () => {
  const r = readApps(SURE);
  assert.equal(r.uber.sure, true); assert.equal(r.uber.cities.length, 3);
  assert.deepEqual(r.cabify, { sure: false, why: '1 cities' }); assert.deepEqual(r.bolt, { sure: false, why: 'not sure' });
  assert.deepEqual(readApps({ uber: { ...SURE.uber, sources: ['uber.com'] } }).uber, { sure: false, why: 'no source' });
});

test('refreshApps: one question, the cities placed by GeoNames (one dropped), a sure answer saved, the others only tried', async () => {
  const db = fakeDb(), asked = [];
  const r = await refreshApps({ rest: db.rest, ask: async p => { asked.push(p); return SURE; }, place, now: NOW });
  assert.equal(asked.length, 1); assert.deepEqual(r.changed, ['uber']);
  const uber = db.R.find(x => x.app === 'uber');
  assert.deepEqual(uber.cities, [{ name: 'Madrid', ...GAZ.Madrid }, { name: 'Barcelona', ...GAZ.Barcelona }]); assert.equal(uber.checked_at, NOW.toISOString());
  assert.deepEqual(db.calls.filter(c => c[0] === 'POST').map(c => Object.keys(c[2]).sort().join(',')), ['app,checked_at,cities,sources,tried_at,usd', 'app,tried_at,usd', 'app,tried_at,usd', 'app,tried_at,usd']);
});

test('refreshApps: fresh rows, nothing asked; tried lately, not again; no ask (budget spent), the kept rows; never throws', async () => {
  const fresh = APPS.map(a => ({ app: a.id, cities: [], checked_at: ago(3), tried_at: ago(3) }));
  { const db = fakeDb(fresh), asked = []; const r = await refreshApps({ rest: db.rest, ask: async p => { asked.push(p); return SURE; }, place, now: NOW }); assert.equal(asked.length, 0); assert.equal(r.rows.length, APPS.length); }
  { const db = fakeDb(APPS.map(a => ({ app: a.id, checked_at: ago(40), tried_at: ago(2) }))), asked = []; await refreshApps({ rest: db.rest, ask: async p => { asked.push(p); return SURE; }, place, now: NOW }); assert.equal(asked.length, 0); }
  { const db = fakeDb(); const r = await refreshApps({ rest: db.rest, ask: null, place, now: NOW }); assert.equal(r.asked, false); }
  { const db = fakeDb(); const r = await refreshApps({ rest: db.rest, ask: async () => { throw new Error('Searches are paused for today.'); }, place, now: NOW }); assert.deepEqual(r.changed, []); assert.ok(db.R.every(x => x.checked_at === null)); }
  { const r = await refreshApps({ rest: async () => { throw new Error('down'); }, ask: async () => SURE, place, now: NOW }); assert.deepEqual(r.rows, []); }
});

test('appsJob: the apps near the guide\'s house, nothing written into the guide', async () => {
  const rows = [{ app: 'uber', cities: [{ name: 'Barcelona', ...GAZ.Barcelona }], checked_at: ago(2), tried_at: ago(2) }, { app: 'cabify', cities: [{ name: 'Madrid', ...GAZ.Madrid }], checked_at: ago(2), tried_at: ago(2) }, { app: 'bolt', cities: [], checked_at: null, tried_at: ago(2) }, { app: 'freenow', cities: [], checked_at: null, tried_at: ago(2) }];
  const db = fakeDb(rows, { content: { files: { house: { lat: 41.40, lng: 2.17 } } }, draft: null }), msgs = [], done = [];
  await appsJob({ id: 'j', guide_id: 'g', params: { what: 'apps' } }, async b => { if (b.message) msgs.push(b.message); if (b.status) done.push(b); }, { rest: db.rest, ask: async () => SURE, place, now: NOW });
  assert.deepEqual(done[0].result.apps, [{ id: 'uber', name: 'Uber', link: 'https://www.uber.com/', src: { from: 'search', at: ago(2).slice(0, 10) } }]);
  assert.deepEqual(msgs, ['Checking ride apps', '1 ride app near the house']);
  assert.ok(!db.calls.some(c => c[0] === 'PATCH'));
  assert.deepEqual(appsNear({ lat: 0, lng: 0 }, rows), []);
});

// Food delivery apps (kind 'delivery', engine/src/modules/places/README.md rule 36): the same machine, its own list,
// question and distance (4 km), in the same table beside the ride apps' rows.
const DSURE = { glovo: { sure: true, cities: [{ name: 'Barcelona', lat: 41.39, lng: 2.17 }, { name: 'Madrid', lat: 40.42, lng: -3.7 }], sources: ['https://glovoapp.com/es/es/map/'] }, ubereats: { sure: false }, justeat: { sure: true, cities: [{ name: 'Madrid', lat: 40.42, lng: -3.7 }, { name: 'Barcelona', lat: 41.39, lng: 2.17 }], sources: ['https://www.just-eat.es/'] } };
const RIDE_ROWS = () => APPS.map(a => ({ app: a.id, cities: [{ name: 'Barcelona', ...GAZ.Barcelona }], sources: ['https://x.example/'], checked_at: ago(3), tried_at: ago(3) }));

test('delivery: its own question (food, cities and towns, own pages first), its three apps, read by its own list', () => {
  const p = appsPrompt('delivery');
  assert.ok(DELIVERY.every(a => p.includes(`"${a.id}"`))); assert.ok(!APPS.some(a => p.includes(`"${a.id}"`)));
  assert.match(p, /cities and towns of Spain/); assert.match(p, /delivers food today/); assert.match(p, /own pages first/); assert.match(p, /Return only JSON/);
  const r = readApps(DSURE, 'delivery'); assert.deepEqual(Object.keys(r), ['glovo', 'ubereats', 'justeat']); assert.equal(r.glovo.sure, true); assert.equal(r.ubereats.sure, false);
  assert.ok(!appsPrompt().includes('glovo'));   // the ride apps' question is unchanged
});

test('delivery: rows saved beside the ride apps\' in the same store; the rides\' fresh rows do not stop it, nor make it ask for them', async () => {
  const db = fakeDb(RIDE_ROWS()), asked = [];
  const r = await refreshApps({ rest: db.rest, ask: async p => { asked.push(p); return DSURE; }, place, now: NOW, kind: 'delivery' });
  assert.equal(asked.length, 1); assert.match(asked[0], /food/); assert.deepEqual(r.changed.sort(), ['glovo', 'justeat']);
  assert.deepEqual(db.R.map(x => x.app).sort(), [...APPS.map(a => a.id), ...DELIVERY.map(a => a.id)].sort());
  assert.ok(db.R.filter(x => APPS.some(a => a.id === x.app)).every(x => x.checked_at === ago(3)));   // the ride apps' rows untouched
  // Fresh now: asked again neither for delivery nor, with fresh rows, for rides.
  const again = []; await refreshApps({ rest: db.rest, ask: async p => { again.push(p); return DSURE; }, place, now: NOW, kind: 'delivery' });
  await refreshApps({ rest: db.rest, ask: async p => { again.push(p); return SURE; }, place, now: NOW });
  assert.equal(again.length, 0);
  // Renewed after 30 days (7 after an unsure search), as the ride apps.
  const old = DELIVERY.map(a => ({ app: a.id, cities: [], checked_at: ago(31), tried_at: ago(31) })), db2 = fakeDb([...RIDE_ROWS(), ...old]), a2 = [];
  await refreshApps({ rest: db2.rest, ask: async p => { a2.push(p); return DSURE; }, place, now: NOW, kind: 'delivery' }); assert.equal(a2.length, 1);
  const unsure = DELIVERY.map(a => ({ app: a.id, cities: [], checked_at: null, tried_at: ago(3) })), db3 = fakeDb(unsure), a3 = [];
  await refreshApps({ rest: db3.rest, ask: async p => { a3.push(p); return DSURE; }, place, now: NOW, kind: 'delivery' }); assert.equal(a3.length, 0);
});

test('delivery: the 4 km rule, not the ride apps\' 12 km', () => {
  const rows = [{ app: 'glovo', cities: [{ name: 'Barcelona', ...GAZ.Barcelona }], checked_at: ago(2) }, { app: 'uber', cities: [{ name: 'Barcelona', ...GAZ.Barcelona }], checked_at: ago(2) }];
  const near = { lat: GAZ.Barcelona.lat + 0.02, lng: GAZ.Barcelona.lng }, mid = { lat: GAZ.Barcelona.lat + 0.07, lng: GAZ.Barcelona.lng };   // about 2 km, about 8 km
  assert.deepEqual(appsNear(near, rows, 'delivery').map(a => a.id), ['glovo']);
  assert.deepEqual(appsNear(mid, rows, 'delivery'), []); assert.deepEqual(appsNear(mid, rows).map(a => a.id), ['uber']);
  assert.deepEqual(appsNear(near, rows, 'delivery')[0], { id: 'glovo', name: 'Glovo', link: 'https://glovoapp.com/', src: { from: 'search', at: ago(2).slice(0, 10) } });
});

test('delivery: a save the table refuses is used for the request, held, logged once, and not asked again', async () => {
  // The table as it is today: its check knows only the ride apps' ids, so every delivery row is refused.
  const R = RIDE_ROWS(), logs = [], asked = [];
  const rest = async (path, o = {}) => { if (path.startsWith('/rest/v1/ride_apps')) { if ((o.method || 'GET') === 'GET') return R.map(r => ({ ...r })); if (!APPS.some(a => a.id === o.body.app)) throw new Error('new row violates check constraint "ride_apps_app_check"'); return null; }
    if (path.startsWith('/rest/v1/guides')) return [{ content: { files: { house: { lat: GAZ.Barcelona.lat + 0.01, lng: GAZ.Barcelona.lng } } }, draft: null }]; throw new Error('not expected ' + path); };
  const later = new Date(+NOW + 3600e3);
  const done = [];
  await appsJob({ id: 'j', guide_id: 'g', params: { what: 'delivery' } }, async b => { if (b.status) done.push(b); }, { rest, ask: async p => { asked.push(p); return DSURE; }, place, now: later, log: (...a) => logs.push(a.join(' ')), kind: 'delivery' });
  assert.deepEqual(done[0].result.apps.map(a => a.id), ['glovo', 'justeat']);   // the answer used for this request
  assert.equal(asked.length, 1);
  const again = await refreshApps({ rest, ask: async p => { asked.push(p); return DSURE; }, place, now: new Date(+later + 864e5), log: (...a) => logs.push(a.join(' ')), kind: 'delivery' });
  assert.equal(asked.length, 1); assert.deepEqual(appsNear({ lat: GAZ.Barcelona.lat, lng: GAZ.Barcelona.lng }, again.rows, 'delivery').map(a => a.id), ['glovo', 'justeat']);
  assert.equal(logs.filter(l => /not saved/.test(l)).length, 1);
  await refreshApps({ rest, ask: async p => { asked.push(p); return DSURE; }, place, now: new Date(+later + 8 * 864e5), log: () => {}, kind: 'delivery' });
  assert.equal(asked.length, 2);   // held 7 days, then asked again
});

test('delivery job: the part off, nothing asked, nothing read of the record, no app', async () => {
  const db = fakeDb(RIDE_ROWS(), { content: { files: { house: { lat: 41.40, lng: 2.17 } } }, draft: null }), asked = [], done = [];
  await appsJob({ id: 'j', guide_id: 'g', params: { what: 'delivery' } }, async b => { if (b.status) done.push(b); }, { rest: db.rest, ask: async p => { asked.push(p); return DSURE; }, place, now: NOW, kind: 'delivery', on: async () => false });
  assert.deepEqual(done[0].result, { apps: [] }); assert.equal(asked.length, 0); assert.ok(!db.calls.some(c => c[1].startsWith('/rest/v1/ride_apps')));
  assert.ok(!/Claude|search/i.test(done[0].message));
});
