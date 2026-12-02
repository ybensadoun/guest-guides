// Guides at hellohouse.guide/<slug> (2 Dec 2026): the one rule that tells a guide's address from the maker's own
// (onboarding-site/guide-path.js), its one list of reserved names and the database's copy of it (worker/slug-reserved.sql),
// the service worker that must touch nothing but a guide (onboarding-site/g-sw.js, run here in a fake worker), the
// link-preview edge function's pattern, and the Netlify rules' order. Nothing reaches the network.
//   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), SITE = join(ROOT, 'onboarding-site');
const read = f => readFileSync(resolve(ROOT, f), 'utf8');
await import(pathToFileURL(join(SITE, 'guide-path.js')).href);
const GP = globalThis.GUIDE_PATH, O = 'https://hellohouse.guide';

// What every address is: a guide's page (the service worker may answer it) or not (it never does).
const GUIDE = ['/ca-la-kimberly', '/ca-la-kimberly/', '/the-green-lodge?lang=de', '/querol?preview', '/querol?world=sea#s/eat',
  '/spanish-villa#map', '/Ca-La-Kimberly', '/ca%2Dla%2Dkimberly', '/abc', '/' + 'a'.repeat(40), '/casa-2', '/2024-loft'];
const NOT = [
  // the maker and its own pages
  '/', '/index.html', '/?step=look', '/#send', '/?preview', '/?firstdraft=1#yours', '/privacy/', '/privacy', '/unsubscribe/?t=x',
  '/unsubscribe', '/modules/', '/modules/index.html', '/modules/console.js',
  // the functions and the site's files
  '/api', '/api/listing', '/api/places?x=1', '/g-app/viewer.html', '/g-app/assets/viewer-abc.js', '/g-app/licenses.txt',
  '/g-sw.js', '/guide-path.js', '/countries.json', '/stations-es.json', '/towns-es.json', '/favicon.png', '/robots.txt',
  '/.netlify/functions/listing', '/.well-known/security.txt',
  // reserved names, whatever case
  '/login', '/admin', '/preview', '/Preview', '/g', '/g/', '/g-app', '/well-known', '/pricing', '/terms', '/account',
  // the old address: Netlify forwards it, the worker leaves it to the network
  '/g/ca-la-kimberly', '/g/ca-la-kimberly/', '/g/ca-la-kimberly?preview',
  // not a slug's shape
  '/ab', '/' + 'a'.repeat(41), '/-casa', '/casa-', '/casa--sol', '/casa_sol', '/casa%20sol', '/casa.sol', '/ca-la-kimberly/s/eat',
  '/ca-la-kimberly/x/', '//ca-la-kimberly', '/%E0%A4%A', '/casa%C3%B1',
  // the maker's phone shows a guide: looked at only, kept nowhere
  '/ca-la-kimberly?embed', '/ca-la-kimberly?embed&lang=fr',
  // the first page's sample guide (engine/src/viewer.js, 2 Dec 2026): a reserved name, never a guide's page
  '/sample', '/sample?embed&lang=en',
];

test('guide-path: a guide\'s page, and everything that is not one', () => {
  for (const p of GUIDE) assert.ok(GP.isGuidePage(O + p, O), `${p} should be a guide's page`);
  for (const p of NOT) assert.ok(!GP.isGuidePage(O + p, O), `${p} should not be a guide's page`);
  assert.ok(!GP.isGuidePage('https://porta-guides.netlify.app/ca-la-kimberly', O), 'another site is never ours');
  assert.ok(!GP.isGuidePage('https://cdn.jsdelivr.net/ca-la-kimberly', O));
  assert.ok(!GP.isGuidePage('not a url at all', 'null'));
  assert.equal(GP.slugOf('/Ca-La-Kimberly/'), 'ca-la-kimberly');
  assert.equal(GP.slugOf('/g/ca-la-kimberly'), '');
});

test('guide-path: the reserved list is slug-shaped, lowercase, once each, and holds what the brief and the old database list named', () => {
  const R = GP.RESERVED, shape = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  assert.equal(new Set(R).size, R.length, 'a name twice');
  for (const w of R) assert.match(w, shape, w);
  const must = ['about', 'admin', 'api', 'app', 'assets', 'feedback', 'g', 'g-app', 'help', 'home', 'index', 'login', 'netlify', 'new', 'porta',
    'preview', 'signup', 'start', 'static', 'thanks', 'www', 'privacy', 'unsubscribe', 'modules', 'terms', 'legal', 'pricing', 'blog', 'account',
    'guide', 'guides', 'hello', 'support', 'contact', 'docs', 'favicon', 'robots', 'sitemap', 'icons', 'img', 'images', 'fonts', 'css', 'js', 'sw',
    'well-known', 'auth', 'editor', 'builder', 'dashboard', 'settings', 'demo', 'test'];
  for (const w of must) assert.ok(R.includes(w), `${w} missing`);
  for (const w of R) assert.equal(GP.slugOf('/' + w), '', `${w} must never be a guide`);
  // Every guide that exists today stays a guide.
  for (const s of ['ca-la-kimberly', 'ca-la-kimberly-pool-house', 'ca-la-kimberly-pool-house-2', 'ca-la-kimberly-pool-house-can-gordei', 'country-villa',
    'home-in-tordera', 'querol', 'spanish-villa', 'the-green-lodge']) assert.equal(GP.slugOf('/' + s), s);
});

test('guide-path: every top-level file and folder the maker\'s site serves has its name reserved', () => {
  const skip = new Set(['node_modules', 'netlify.toml', 'README.md']);
  for (const f of readdirSync(SITE)) {
    if (f.startsWith('.') || skip.has(f)) continue;
    const name = statSync(join(SITE, f)).isDirectory() ? f : f.replace(/\.[^.]+$/, '');
    assert.ok(GP.RESERVED.includes(name), `onboarding-site/${f}: "${name}" is not reserved`);
  }
});

test('the database\'s list (worker/slug-reserved.sql) is the code\'s list', () => {
  const sql = read('worker/slug-reserved.sql'), a = sql.indexOf('-- reserved:start'), b = sql.indexOf('-- reserved:end');
  assert.ok(a > 0 && b > a, 'markers missing');
  const inSql = [...sql.slice(a, b).matchAll(/'([^']*)'/g)].map(m => m[1]);
  assert.deepEqual([...inSql].sort(), [...GP.RESERVED].sort());
  assert.match(sql, /add constraint guides_slug_not_reserved check \(slug is null or not public\.slug_reserved\(slug\)\)/);
});

test('the edge function runs only where a guide can be, and asks the database only for a guide', async () => {
  const mod = await import(pathToFileURL(join(SITE, 'netlify/edge-functions/guide-preview.js')).href);
  const { pattern, excludedPattern } = mod.config, P = new RegExp(pattern), X = new RegExp(excludedPattern);
  const runs = p => P.test(p) && !X.test(p);
  for (const p of GUIDE.map(x => x.split(/[?#]/)[0]).filter(p => p === p.toLowerCase() && !p.includes('%'))) assert.ok(runs(p), `${p}: no preview`);
  for (const p of ['/', '/index.html', '/privacy', '/privacy/', '/unsubscribe/', '/modules/', '/modules/console.js', '/api/listing', '/g-app/viewer.html',
    '/g/ca-la-kimberly', '/g-sw.js', '/countries.json', '/robots.txt']) assert.ok(!runs(p), `${p}: the edge function would run`);
  // A robot on a reserved name: nothing asked of the database. A guest: nothing at all.
  const calls = [], was = globalThis.fetch; globalThis.fetch = async (...a) => { calls.push(a[0]); return new Response('null'); };
  try {
    const bot = { 'user-agent': 'WhatsApp/2.0' }, next = { next: async () => new Response('<title>x</title>') };
    assert.equal(await mod.default(new Request(O + '/login', { headers: bot }), next), undefined);
    assert.equal(await mod.default(new Request(O + '/ca-la-kimberly', { headers: { 'user-agent': 'Mozilla/5.0 (iPhone)' } }), next), undefined);
    assert.equal(calls.length, 0);
    await mod.default(new Request(O + '/ca-la-kimberly?lang=fr', { headers: bot }), next);
    assert.equal(calls.length, 1); assert.match(String(calls[0]), /get_published_guide$/);
  } finally { globalThis.fetch = was; }
});

test('netlify.toml: the old address forwards for good before the guides\' rule; the maker at /; no catch-all to the maker', () => {
  const toml = read('onboarding-site/netlify.toml');
  const rules = [...toml.matchAll(/\[\[redirects\]\]\s+from = "([^"]+)"\s+to = "([^"]+)"\s+status = (\d+)(\s+force = true)?/g)].map(m => ({ from: m[1], to: m[2], status: +m[3], force: !!m[4] }));
  const at = f => rules.findIndex(r => r.from === f);
  assert.equal(rules[0].from, 'https://porta-guides.netlify.app/*');
  assert.deepEqual(rules[at('/g/:slug')], { from: '/g/:slug', to: '/:slug', status: 301, force: false });
  assert.deepEqual(rules[at('/g/:slug/*')], { from: '/g/:slug/*', to: '/:slug', status: 301, force: false });
  assert.deepEqual(rules[at('/:slug')], { from: '/:slug', to: '/g-app/viewer.html', status: 200, force: false });
  assert.ok(at('/g/:slug') < at('/:slug') && at('/g/:slug/*') < at('/:slug') && at('/') < at('/:slug'));
  assert.equal(at('/*'), -1, 'the maker no longer answers every address');
});

// The service worker itself, in a fake worker: what it answers and what it leaves alone.
function fakeWorker(scope, { single = false } = {}) {
  const on = {}, cache = new Map(), clients = new Map();
  let src = read('onboarding-site/g-sw.js'); if (single) src = src.replace('const SINGLE = false;', 'const SINGLE = true;');
  const self = { registration: { scope: O + scope, unregister: async () => { self.gone = true; return true; } }, skipWaiting() {}, clients: { claim: async () => {}, get: async id => clients.get(id) },
    addEventListener: (t, f) => { on[t] = f; } };
  const box = { self, location: new URL(O + '/g-sw.js'), URL, Response: { error: () => 'error' },
    importScripts: p => { assert.equal(p, '/guide-path.js'); vm.runInContext(read('onboarding-site/guide-path.js'), ctx); },
    fetch: async r => ({ ok: true, from: 'network', url: typeof r === 'string' ? r : r.url, clone() { return this; } }),
    caches: { open: async () => ({ match: async r => cache.get(typeof r === 'string' ? r : r.url), put: async (r, v) => { cache.set(typeof r === 'string' ? r : r.url, v); }, add: async () => {} }),
      match: async () => undefined, keys: async () => [], delete: async () => true } };
  const ctx = vm.createContext(box);
  vm.runInContext(src, ctx);
  const fire = async (url, { mode = 'no-cors', method = 'GET', client = null, id = '', resulting = '' } = {}) => {
    let answered = null; if (client) { id = 'c' + clients.size; clients.set(id, { type: 'window', url: O + client }); }
    on.fetch({ request: { url, mode, method }, clientId: id, resultingClientId: resulting, respondWith: p => { answered = p; } });
    return answered ? await answered : null;
  };
  return { on, fire, self, cache };
}

test('g-sw.js: it touches nothing of the maker; it answers a guide\'s pages and the files a guide asks for', async () => {
  const w = fakeWorker('/ca-la-kimberly');
  // Navigations: only a guide's page.
  for (const p of NOT) assert.equal(await w.fire(O + p, { mode: 'navigate' }), null, `navigation to ${p} was answered`);
  for (const p of GUIDE) assert.notEqual(await w.fire(O + p, { mode: 'navigate' }), null, `navigation to ${p} was not answered`);
  // Requests no guide file: never answered, whoever asks (the maker's calls, its data files, other sites).
  for (const u of [O + '/api/listing', O + '/countries.json', O + '/index.html', O + '/', 'https://dmoxszfwulolqkgxtxcp.supabase.co/rest/v1/guides', 'https://dmoxszfwulolqkgxtxcp.supabase.co/auth/v1/user', 'https://maps.googleapis.com/x', 'https://tiles.openfreemap.org/x'])
    for (const client of ['/ca-la-kimberly', '/']) assert.equal(await w.fire(u, { client }), null, `${u} asked by ${client} was answered`);
  // A guide's files, asked by a guide's page: kept, and the second time from the copy.
  const photo = 'https://dmoxszfwulolqkgxtxcp.supabase.co/storage/v1/object/public/guide-assets/x/house.jpg';
  for (const u of [O + '/g-app/assets/viewer-abc.js', photo, 'https://cdn.jsdelivr.net/npm/@fontsource/jost@5/400.css']) {
    assert.equal((await w.fire(u, { client: '/ca-la-kimberly' })).from, 'network');
    assert.ok(w.cache.has(u), `${u} not kept`);
  }
  // The same files asked by a page that is no guide's but sits in the scope (a maker's page whose name starts with the
  // guide's), or by the maker's phone (?embed): straight to the network, nothing kept.
  const w2 = fakeWorker('/pri');
  for (const client of ['/privacy/', '/ca-la-kimberly?embed']) {
    const r = await w2.fire(photo, { client }); assert.equal(r.from, 'network'); assert.ok(!w2.cache.has(photo), `kept for ${client}`);
  }
  assert.equal(await w2.fire(O + '/privacy/', { mode: 'navigate' }), null);
  // The maker's phone opened in the scope: noted as it opens, its requests then never answered at all.
  const w3 = fakeWorker('/ca-la-kimberly');
  assert.equal(await w3.fire(O + '/ca-la-kimberly?embed&lang=en', { mode: 'navigate', resulting: 'phone' }), null);
  for (const u of [photo, O + '/g-app/assets/viewer-abc.js']) assert.equal(await w3.fire(u, { id: 'phone' }), null, `${u} from the maker's phone was answered`);
  assert.equal(w3.cache.size, 0);
  // Not a GET: never.
  assert.equal(await w.fire(O + '/ca-la-kimberly', { mode: 'navigate', method: 'POST' }), null);
});

test('g-sw.js: the worker of before (scope /g/) answers nothing and takes itself off; a guide\'s own address (SINGLE) as before', async () => {
  const old = fakeWorker('/g/');
  assert.equal(await old.fire(O + '/g/ca-la-kimberly', { mode: 'navigate' }), null);
  assert.equal(await old.fire(O + '/g-app/assets/viewer-abc.js', { client: '/g/ca-la-kimberly' }), null);
  let done; old.on.activate({ waitUntil: p => { done = p; } }); await done;
  assert.ok(old.self.gone, 'not unregistered');
  const one = fakeWorker('/', { single: true });
  assert.notEqual(await one.fire(O + '/', { mode: 'navigate' }), null);
  assert.notEqual(await one.fire(O + '/anything', { mode: 'navigate' }), null);
  assert.equal((await one.fire(O + '/licenses.txt', { mode: 'navigate' })).from, 'network');   // a file opened on its own: kept, as before
  assert.ok(one.cache.has(O + '/licenses.txt'));
});
