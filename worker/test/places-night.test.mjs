// The maker's places function, its list for the editor's Nightlife deck (?cat=night, 8 Dec 2026; places README rule 35):
// the same Nearby Search as the restaurants (?cat=eat), the same field mask, the same bar (4.3 and 40 reviews), the same
// radius limits, asked by the place's primary type so that no restaurant comes. Google is a stand-in here: nothing is asked
// of anyone.   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';

const realFetch = globalThis.fetch, hadKey = process.env.GOOGLE_MAPS_API_KEY;
const PLACES = [
  { id: 'n1', displayName: { text: 'Bar Bo' }, rating: 4.6, userRatingCount: 200, location: { latitude: 41.2, longitude: 1.5 }, primaryTypeDisplayName: { text: 'Bar' } },
  { id: 'n2', displayName: { text: 'Few Reviews' }, rating: 4.9, userRatingCount: 12, location: { latitude: 41.2, longitude: 1.5 } },
  { id: 'n3', displayName: { text: 'Low Rating' }, rating: 4.0, userRatingCount: 500, location: { latitude: 41.2, longitude: 1.5 } },
  { id: 'n4', displayName: { text: 'Closed Club' }, rating: 4.8, userRatingCount: 300, businessStatus: 'CLOSED_PERMANENTLY', location: { latitude: 41.2, longitude: 1.5 } }];
const withGoogle = async run => {
  const asked = []; process.env.GOOGLE_MAPS_API_KEY = 'test-key';
  globalThis.fetch = async (url, o = {}) => { asked.push({ url: String(url), mask: (o.headers || {})['X-Goog-FieldMask'], body: JSON.parse(o.body || '{}') }); return new Response(JSON.stringify({ places: PLACES }), { status: 200 }); };
  try { const { default: places } = await import('../../onboarding-site/netlify/functions/places.mjs'); return await run(places, asked); }
  finally { globalThis.fetch = realFetch; if (hadKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY; else process.env.GOOGLE_MAPS_API_KEY = hadKey; }
};
const ask = (places, q) => places(new Request('https://maker.test/api/places?' + q));

test('?cat=night: one Nearby Search by primary type (bars, clubs, live music, never a restaurant), the restaurants\' mask and bar', async () => {
  await withGoogle(async (places, asked) => {
    const j = await (await ask(places, 'cat=night&lat=41.2&lng=1.5&radius=8000&lang=fr')).json();
    assert.equal(asked.length, 1);
    const b = asked[0].body;
    assert.equal(asked[0].url, 'https://places.googleapis.com/v1/places:searchNearby');
    assert.ok(Array.isArray(b.includedPrimaryTypes) && !('includedTypes' in b));
    for (const t of ['bar', 'cocktail_bar', 'night_club', 'live_music_venue']) assert.ok(b.includedPrimaryTypes.includes(t), t);
    assert.ok(!b.includedPrimaryTypes.some(t => /restaurant/.test(t)));
    assert.equal(b.maxResultCount, 20); assert.equal(b.languageCode, 'fr'); assert.equal(b.locationRestriction.circle.radius, 8000);
    assert.deepEqual(j.places.map(p => p.id), ['n1']);   // 4.3 and 40 reviews at least, nothing permanently closed
    await ask(places, 'cat=eat&lat=41.2&lng=1.5&radius=8000&lang=fr');
    assert.deepEqual(asked[1].body.includedTypes, ['restaurant']);   // the restaurants unchanged
  });
});
test('?cat=night: the same field mask as the restaurants, and the radius kept within the same limits', async () => {
  await withGoogle(async (places, asked) => {
    await ask(places, 'cat=night&lat=41.2&lng=1.5&radius=999999'); await ask(places, 'cat=eat&lat=41.2&lng=1.5&radius=999999');
    assert.equal(asked[0].mask, asked[1].mask);
    assert.equal(asked[0].body.locationRestriction.circle.radius, 30000);
    assert.equal(asked[1].body.locationRestriction.circle.radius, 30000);
  });
});
