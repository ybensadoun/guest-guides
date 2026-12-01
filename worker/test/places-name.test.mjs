// The maker's places function, its question ?name=<google id> (onboarding-site/netlify/functions/places.mjs): a picked
// place's own name, asked of Google by the id for the screens before the build, shown and never kept (places README rule
// 28). Google is a stand-in here: nothing is asked of anyone.   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';

const realFetch = globalThis.fetch, hadKey = process.env.GOOGLE_MAPS_API_KEY;
const withGoogle = async (answer, run) => {
  const asked = []; process.env.GOOGLE_MAPS_API_KEY = 'test-key';
  globalThis.fetch = async (url, o = {}) => { asked.push({ url: String(url), mask: (o.headers || {})['X-Goog-FieldMask'], method: o.method || 'GET' }); return answer(); };
  try { const { default: places } = await import('../../onboarding-site/netlify/functions/places.mjs'); return await run(places, asked); }
  finally { globalThis.fetch = realFetch; if (hadKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY; else process.env.GOOGLE_MAPS_API_KEY = hadKey; }
};
const ask = (places, q) => places(new Request('https://maker.test/api/places?' + q));

test('?name: one question for the name alone, in the language asked, answered as { ok, name } and never cached', async () => {
  await withGoogle(() => new Response(JSON.stringify({ displayName: { text: 'Local social Can Gordei', languageCode: 'ca' } }), { status: 200 }), async (places, asked) => {
    const r = await ask(places, 'name=ChIJ-abc_123&lang=ca');
    assert.deepEqual(await r.json(), { ok: true, name: 'Local social Can Gordei' });
    assert.match(r.headers.get('cache-control'), /no-store/);
    assert.equal(asked.length, 1);
    assert.equal(asked[0].url, 'https://places.googleapis.com/v1/places/ChIJ-abc_123?languageCode=ca');
    assert.equal(asked[0].mask, 'displayName');                       // Place Details Pro: the name and nothing else
    assert.equal(asked[0].method, 'GET');
  });
});
test('?name: a language that is not one, no language, a place Google does not know', async () => {
  await withGoogle(() => new Response(JSON.stringify({ displayName: { text: 'Bar Pepe' } }), { status: 200 }), async (places, asked) => {
    await ask(places, 'name=g1&lang=' + encodeURIComponent('ca&key=x')); await ask(places, 'name=g1');
    assert.deepEqual(asked.map(a => a.url.split('?')[1]), ['languageCode=cakey', 'languageCode=en']);   // letters and hyphens only, five at most
  });
  await withGoogle(() => new Response('{}', { status: 404 }), async places => {
    const j = await (await ask(places, 'name=gone')).json();
    assert.equal(j.ok, false); assert.equal(j.name, undefined);
  });
  await withGoogle(() => new Response('{}', { status: 200 }), async places => {
    assert.deepEqual(await (await ask(places, 'name=noname')).json(), { ok: true, name: '' });
  });
});
