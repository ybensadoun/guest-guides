// The first draft (worker/first-draft.mjs): the generator with no research and no translation, the photos sent 6 at a time
// with one second try, the timings and counts, the measuring command that writes nothing to the guides table and removes
// every scratch object. Fakes only: no network, no database, and a fake runner that writes a small site in place of the
// generator, except one test (a house placed on a map, at the end) that runs the real generator, free and local.
// The worker itself (worker/guide-worker.mjs) is never imported: its build() line is read as text.
//   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { firstDraft, generatorArgs, withPhotos, uploadImages, readOnlyRest, scratchStore, cli, UPLOAD_AT_ONCE } from '../first-draft.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const KEY = 'sb_secret_FAKEKEY_never_printed_123';
const ID = '0123abcd-0000-4000-8000-000000000001';

// 17 listing photos in four rooms, as the builder keeps them (answers._remote).
const ROOMS = ['living', 'kitchen', 'bedroom', 'pool'];
const remote17 = Array.from({ length: 17 }, (_, i) => ({ id: 'p' + i, kind: 'photo', remote: true, src: `https://a0.muscache.com/im/pictures/x${i}.jpg`, name: 'Photo ' + i, room: ROOMS[i % 4], roomLabel: ROOMS[i % 4] }));
const answers = () => ({ placeName: 'Test house', town: 'Calafell', lat: 41.2, lng: 1.5, languages: ['en', 'es'], sourceLang: 'en', _remote: remote17,
  favEat: [{ p: 'la locanda' }], favDo: [{ p: 'Tarragona', lat: 41.12, lng: 1.25, town: 'Tarragona', kind: 'city', pos: { from: 'geonames' } }] });

// A fake runner: the generator writes a small site with n images; the check passes; guide-to-row prints a row.
function fakeRun(root, { images = 20, calls = [] } = {}) {
  return async (cmd, args, o) => {
    calls.push({ cmd, args: [...args], cwd: o && o.cwd });
    if (args[0] === 'engine/scripts/generate-site.py') {
      const site = join(root, 'sites', args[args.indexOf('--slug') + 1]);
      mkdirSync(join(site, 'content'), { recursive: true }); mkdirSync(join(site, 'public/guide/s'), { recursive: true }); mkdirSync(join(site, 'public/vendor'), { recursive: true });
      writeFileSync(join(site, 'site.json'), JSON.stringify({ name: 'Test house', languages: ['en', 'es'] }));
      writeFileSync(join(site, 'content/transport.json'), JSON.stringify({ stations: [{ id: 'r-1', name: { en: 'Calafell' } }, { id: 's-2', name: { en: 'Stop' } }] }));
      for (let i = 0; i < images; i++) writeFileSync(join(site, 'public/guide', `room-${i}.jpg`), Buffer.from('jpg' + i));
      writeFileSync(join(site, 'public/vendor/skip.png'), 'x'); writeFileSync(join(site, 'public/manifest.json'), '{}');
      return { status: 0, stdout: 'built', stderr: '' };
    }
    if (args[0] === 'engine/scripts/run.js') return { status: 0, stdout: '', stderr: '' };
    if (args[0] === 'engine/scripts/guide-to-row.mjs') {
      const site = join(root, 'sites', args[1]), T = JSON.parse(readFileSync(join(site, 'content/transport.json'), 'utf8'));
      return { status: 0, stdout: JSON.stringify({ content: { site: { name: 'Test house', slug: args[1] }, files: { transport: T }, assetBase: args[2] }, theme: { css: ':root{}', world: 'sea' } }), stderr: '' };
    }
    throw new Error('unexpected command ' + cmd + ' ' + args.join(' '));
  };
}
// A fake database, read only: launch desk, ride apps, rail brands. Any write fails the test.
const fakeRest = (seen = []) => async (path, o = {}) => {
  if ((o.method || 'GET') !== 'GET') throw new Error('the first draft wrote to the database: ' + o.method + ' ' + path);
  seen.push(path); return [];
};
const tmpRoot = () => { const r = mkdtempSync(join(tmpdir(), 'first-draft-')); mkdirSync(join(r, 'sites')); return r; };
// Global fetch replaced while a test runs: any call to it is a network call the first draft must not make.
async function noNetwork(fn) {
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (u) => { calls.push(String(u)); throw new Error('network used: ' + u); };
  try { await fn(); } finally { globalThis.fetch = real; }
  return calls;
}

test('first draft: the generator gets exactly build()\'s arguments, never --research nor --translations', () => {
  // build()'s own line, read from the worker as text (never imported: importing it starts it) and evaluated alone.
  const src = readFileSync(join(ROOT, 'worker/guide-worker.mjs'), 'utf8');
  const line = src.split('\n').find(l => /^\s*const gen = \['engine\/scripts\/generate-site\.py'/.test(l));
  assert.ok(line, 'build()\'s generator line not found');
  const expr = line.trim().replace(/^const gen = /, '').replace(/;$/, '');
  const A = { lat: 41.2, lng: 1.5 }, job = '/x/job', tmp = 'fd-1';
  const theirs = new Function('join', 'job', 'tmp', 'A', 'srcLang', 'return ' + expr)(join, job, tmp, A, 'es');
  assert.deepEqual(generatorArgs(job, tmp, A, 'es'), theirs);
  // build() adds --research only when RESEARCHING and --translations on its second run: the first draft has neither.
  assert.match(src, /gen\.push\('--research', researchDir\)/);
  const mine = readFileSync(join(ROOT, 'worker/first-draft.mjs'), 'utf8');
  assert.doesNotMatch(mine.replace(/^\s*\/\/.*$/gm, '').replace(/never --research nor/g, ''), /'--research'|'--translations'/);
});

test('first draft: nothing paid can be reached (no Claude, no Google, no key read; no network with fakes)', async () => {
  const mine = readFileSync(join(ROOT, 'worker/first-draft.mjs'), 'utf8');
  const code = mine.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  // No Claude client, no Google lookup, no key of theirs, no hostPlaces (it is the one path to Google for a host's places).
  for (const bad of [/claude-api/, /anthropic/i, /WORKER_ANTHROPIC_KEY/, /GOOGLE_PLACES_KEY/, /googleapis/, /locateBy|nameById|locateItem/, /hostPlaces\(/, /\bclaudeJson\b|\bclaudeAsk\b/, /guide-worker\.mjs/, /resolve\(ROOT, '\.env'\)/])
    assert.doesNotMatch(code, bad, 'first-draft.mjs mentions ' + bad);
  // Every ask handed on is null: the kept records only.
  for (const m of code.matchAll(/ask:\s*([^,}\s]+)/g)) assert.equal(m[1], 'null');
  const root = tmpRoot(), calls = [], seen = [];
  try {
    const net = await noNetwork(async () => {
      const r = await firstDraft({ id: ID, slug: 'test-house', answers: answers() }, { root, jobsDir: join(root, 'jobs'), rest: fakeRest(seen), run: fakeRun(root, { calls }),
        fetchPhoto: async () => Buffer.from('photo'), taxis: async () => [{ name: 'Taxi' }], put: async () => ({ ok: true }), pause: 1 });
      assert.ok(r.content);
    });
    assert.deepEqual(net, [], 'the first draft used the network: ' + net.join(', '));
    const gen = calls.find(c => c.args[0] === 'engine/scripts/generate-site.py');
    assert.ok(!gen.args.includes('--research') && !gen.args.includes('--translations'));
    assert.deepEqual(gen.args.slice(2), ['--slug', gen.args[3], '--lat', '41.2', '--lng', '1.5', '--src', 'en']);
    // Read only, and only our own records.
    for (const p of seen) assert.match(p, /^\/rest\/v1\/(launch_countries|module_switches|ride_apps|rail_brands)\?/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('first draft: the job folder holds the answers, the photos as local copies, the towns only; folders removed after', async () => {
  const root = tmpRoot(), jobs = join(root, 'jobs'); let peek = null;
  try {
    const run0 = fakeRun(root);
    const run = async (cmd, args, o) => {
      if (args[0] === 'engine/scripts/generate-site.py') { const src = args[1];
        peek = { host: JSON.parse(readFileSync(join(src, 'host.json'), 'utf8')).answers, photos: readdirSync(join(src, 'listing_photos')).sort(), list: JSON.parse(readFileSync(join(src, 'listing_photos.json'), 'utf8')),
          geo: JSON.parse(readFileSync(join(src, 'geocode.json'), 'utf8')), launch: JSON.parse(readFileSync(join(src, 'launch.json'), 'utf8')) }; }
      return run0(cmd, args, o);
    };
    const r = await firstDraft({ id: ID, slug: 'test-house', answers: answers() }, { root, jobsDir: jobs, rest: fakeRest(), run, fetchPhoto: async u => Buffer.from(u), taxis: async () => [{ name: 'Taxi A' }, { name: 'Taxi B' }] });
    assert.equal(peek.photos.length, 17); assert.equal(peek.photos[0], '00.jpg'); assert.equal(peek.photos[16], '16.jpg');
    assert.deepEqual(peek.list.map(x => x.room), remote17.map(u => u.room));
    assert.equal(peek.host._remote, undefined); assert.deepEqual(peek.host._taxisFound, [{ name: 'Taxi A' }, { name: 'Taxi B' }]);
    assert.deepEqual(Object.keys(peek.geo), ['Tarragona']);   // the town from our list; 'la locanda' is not located
    assert.equal(r.content.site.slug, 'test-house'); assert.equal(r.content.site.storageKey, 'test-house');
    assert.equal(r.content.assetBase.endsWith(`/storage/v1/object/public/guide-assets/${ID}/`), true);
    assert.ok(r.skipped.some(s => /upload: not asked/.test(s))); assert.ok(r.skipped.some(s => /1 host place/.test(s)));
    assert.deepEqual(readdirSync(join(root, 'sites')), []); assert.deepEqual(existsSync(jobs) ? readdirSync(jobs) : [], []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('first draft: photos upload at most 6 at once and all arrive; timings and counts come back', async () => {
  const root = tmpRoot(), got = new Map(); let busy = 0, most = 0;
  try {
    const put = async (key, body, type) => { busy++; most = Math.max(most, busy); await new Promise(r => setTimeout(r, 5 + Math.random() * 10)); busy--; got.set(key, { body: String(body), type }); return { ok: true, status: 200 }; };
    const r = await firstDraft({ id: ID, slug: 'test-house', answers: answers() }, { root, jobsDir: join(root, 'jobs'), rest: fakeRest(), run: fakeRun(root, { images: 25 }), fetchPhoto: async () => Buffer.from('p'), taxis: async () => [], put });
    assert.equal(UPLOAD_AT_ONCE, 6); assert.ok(most <= 6, 'more than 6 at once: ' + most); assert.equal(most, 6);
    assert.equal(got.size, 25); assert.equal(r.counts.uploaded, 25); assert.equal(r.counts.images, 25); assert.equal(r.counts.uploadFailed, 0);
    for (const [k, v] of got) { assert.ok(k.startsWith(ID + '/guide/'), k); assert.equal(v.type, 'image/jpeg'); }   // same paths as build(): <id>/<path in public>, vendor/ and non-images left out
    for (const k of ['photos', 'taxis', 'launch', 'generator', 'check', 'row', 'upload', 'total']) assert.equal(typeof r.timings[k], 'number', 'no timing for ' + k);
    assert.equal(r.counts.listingPhotos, 17); assert.equal(r.counts.photosFetched, 17); assert.equal(r.counts.stations, 2); assert.equal(r.counts.taxis, 0);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('upload: a failure is tried once more, then reported, never dropped', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fd-up-'));
  try {
    mkdirSync(join(dir, 'guide'));
    for (const n of ['a', 'b', 'c', 'd']) writeFileSync(join(dir, 'guide', n + '.jpg'), n);
    const tries = {};
    const put = async key => { tries[key] = (tries[key] || 0) + 1;
      if (key.endsWith('b.jpg') && tries[key] === 1) throw new Error('fetch failed');   // flaky: arrives the second time
      if (key.endsWith('c.jpg')) return { ok: false, status: 503 };                    // down: reported
      return { ok: true, status: 200 }; };
    const arrived = [];
    const u = await uploadImages(dir, { put, prefix: 'g/', onPut: k => arrived.push(k), pause: 1 });
    assert.deepEqual(tries, { 'g/guide/a.jpg': 1, 'g/guide/b.jpg': 2, 'g/guide/c.jpg': 2, 'g/guide/d.jpg': 1 });
    assert.equal(u.uploaded, 3); assert.deepEqual(u.failed, [{ rel: 'guide/c.jpg', why: '503' }]); assert.equal(arrived.length, 3);
    // In the first draft, a photo still missing after its second try stops it with the list (the guide would lack it).
    const root = tmpRoot();
    try {
      await assert.rejects(firstDraft({ id: ID, slug: 'test-house', answers: answers() }, { root, jobsDir: join(root, 'jobs'), rest: fakeRest(), run: fakeRun(root, { images: 3 }), fetchPhoto: async () => Buffer.from('p'), taxis: async () => [],
        put: async k => k.endsWith('room-1.jpg') ? { ok: false, status: 500 } : { ok: true }, pause: 1 }), e => /1 image\(s\) not uploaded after a second try: guide\/room-1\.jpg \(500\)/.test(e.message) && e.failed.length === 1);
      assert.deepEqual(readdirSync(join(root, 'sites')), []);   // folders removed on failure too
    } finally { rmSync(root, { recursive: true, force: true }); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('first draft: taxis that do not come within the wait are left out, the draft goes on', async () => {
  const root = tmpRoot();
  try {
    const r = await firstDraft({ id: ID, slug: 'test-house', answers: answers() }, { root, jobsDir: join(root, 'jobs'), rest: fakeRest(), run: fakeRun(root), fetchPhoto: async () => Buffer.from('p'), taxis: () => new Promise(() => {}), waitMs: 50 });
    assert.equal(r.counts.taxis, 0); assert.ok(r.skipped.some(s => /taxis: not there after 0\.05 s/.test(s)));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('--photos 60 makes 60 from the listing\'s 17, in order, each in its room', () => {
  const A = withPhotos(answers(), 60);
  assert.equal(A._remote.length, 60);
  A._remote.forEach((u, i) => { const o = remote17[i % 17]; assert.equal(u.src, o.src); assert.equal(u.room, o.room); assert.equal(u.roomLabel, o.roomLabel); assert.equal(u.name, o.name); });
  assert.equal(new Set(A._remote.map(u => u.id)).size, 60);
  assert.equal(withPhotos(answers(), 16)._remote.length, 16); assert.deepEqual(withPhotos(answers(), 16)._remote.map(u => u.src), remote17.slice(0, 16).map(u => u.src));
  assert.equal(answers()._remote.length, 17);   // the answers given are not changed
  assert.throws(() => withPhotos({}, 60), /no listing photos/);
});

// A fake of our database and storage behind fetch: GET of the guide, POST of objects, DELETE of the scratch folder.
// Any write to the guides table (or any other table) fails the test.
function fakeServer({ guide, failDelete = false } = {}) {
  const S = { stored: new Set(), deleted: [], log: [], bad: [] };
  S.fetch = async (url, init = {}) => {
    const u = new URL(url), m = init.method || 'GET'; S.log.push(`${m} ${u.pathname}`);
    const h = init.headers || {}; if (h.apikey !== KEY) S.bad.push('no key on ' + u.pathname);
    const json = (x, status = 200) => ({ ok: status < 300, status, text: async () => JSON.stringify(x), json: async () => x, arrayBuffer: async () => new ArrayBuffer(4) });
    if (u.pathname.startsWith('/rest/v1/')) { if (m !== 'GET') { S.bad.push(`${m} ${u.pathname}`); return json({}, 500); } return json(u.pathname === '/rest/v1/guides' ? [guide] : []); }
    if (u.pathname.startsWith('/storage/v1/object/guide-assets/') && m === 'POST') { S.stored.add(u.pathname.slice('/storage/v1/object/guide-assets/'.length)); return json({ Key: 'x' }); }
    if (u.pathname === '/storage/v1/object/guide-assets' && m === 'DELETE') { if (failDelete) return json({ error: 'x' }, 500);
      const p = JSON.parse(init.body).prefixes; const gone = p.filter(k => S.stored.delete(k)); S.deleted.push(...gone); return json(gone.map(name => ({ name }))); }
    if (u.pathname.startsWith('/storage/v1/object/guide-assets/') && m === 'GET') return json({});
    S.bad.push(`${m} ${u.pathname}`); return json({}, 500);
  };
  return S;
}

test('--time writes nothing to the guides table, and the read-only access refuses any write', async () => {
  const rest = readOnlyRest('https://db.example', KEY, async () => { throw new Error('must not be sent'); });
  for (const method of ['PATCH', 'POST', 'DELETE', 'PUT']) await assert.rejects(rest('/rest/v1/guides?id=eq.1', { method, body: {} }), /writes nothing/);
  const S = fakeServer({ guide: { id: ID, slug: 'test-house', answers: answers() } }), lines = [];
  const root = tmpRoot();
  try {
    // The real firstDraft with the fake server: the rest it is handed is the read-only one.
    const draft = (g, d) => firstDraft(g, { ...d, root, jobsDir: join(root, 'jobs'), run: fakeRun(root), fetchPhoto: async () => Buffer.from('p'), taxis: async () => [], pause: 1 });
    const r = await cli(['--slug', 'test-house', '--time', '--photos', '60', '--upload-scratch'], { env: { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_KEY: KEY }, out: l => lines.push(l), fetchImpl: S.fetch, draft });
    assert.deepEqual(S.bad, []);
    assert.ok(!S.log.some(l => /^(PATCH|POST|PUT|DELETE) \/rest\//.test(l)), S.log.join('\n'));
    assert.equal(r.counts.listingPhotos, 60);
    // Every scratch object was under _timing/<random>/ and is gone.
    assert.ok(S.deleted.length > 0); assert.equal(S.stored.size, 0);
    for (const k of S.deleted) assert.match(k, /^_timing\/[0-9a-f]{12}\/guide\//);
    assert.ok(lines.some(l => new RegExp(`scratch _timing/[0-9a-f]{12}/: ${S.deleted.length} put, ${S.deleted.length} removed`).test(l)), lines.join('\n'));
    assert.ok(lines.some(l => /^\s+generator\s+\d+\.\d\d s$/.test(l)) && lines.some(l => /^\s+upload\s+\d+\.\d\d s$/.test(l)) && lines.some(l => /^\s+total\s/.test(l)), lines.join('\n'));
    assert.ok(!lines.join('\n').includes(KEY), 'the key was printed');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('--upload-scratch: every scratch object is removed also when the run throws; the key is never printed', async () => {
  const S = fakeServer({ guide: { id: ID, slug: 'test-house', answers: answers() } }), lines = [];
  const draft = async (g, d) => { for (const n of ['a', 'b', 'c']) await d.put(d.prefix + 'guide/' + n + '.jpg', Buffer.from(n), 'image/jpeg'); throw new Error('the generator fell over (key ' + 'hidden' + ')'); };
  await assert.rejects(cli(['--slug', 'test-house', '--time', '--upload-scratch'], { env: { SUPABASE_SERVICE_KEY: KEY }, out: l => lines.push(l), fetchImpl: S.fetch, draft }), /fell over/);
  assert.equal(S.stored.size, 0); assert.equal(S.deleted.length, 3);
  assert.ok(lines.some(l => /: 3 put, 3 removed$/.test(l)), lines.join('\n'));
  assert.ok(!lines.join('\n').includes(KEY));
  // Removal refused by the storage: said, not hidden.
  const S2 = fakeServer({ guide: { id: ID, slug: 'test-house', answers: answers() }, failDelete: true }), l2 = [];
  await assert.rejects(cli(['--slug', 'test-house', '--time', '--upload-scratch'], { env: { SUPABASE_SERVICE_KEY: KEY }, out: l => l2.push(l), fetchImpl: S2.fetch, draft }));
  assert.ok(l2.some(l => /3 put, 0 removed, errors: 500/.test(l)), l2.join('\n'));
  // Without --upload-scratch nothing is sent to storage and the output says the upload was skipped.
  const S3 = fakeServer({ guide: { id: ID, slug: 'test-house', answers: answers() } }), l3 = [];
  await cli(['--slug', 'test-house', '--time'], { env: { SUPABASE_SERVICE_KEY: KEY }, out: l => l3.push(l), fetchImpl: S3.fetch, draft: async (g, d) => { assert.equal(d.put, undefined); return { timings: { generator: 1, total: 1 }, counts: {}, skipped: ['upload: not asked'] }; } });
  assert.ok(!S3.log.some(l => /^POST|^DELETE/.test(l))); assert.ok(l3.some(l => /upload skipped/.test(l)));
});

test('command line: refuses an unknown option, a missing --time or slug, and no key', async () => {
  const S = fakeServer({ guide: null });
  await assert.rejects(cli(['--slug', 'x', '--time', '--apply'], { env: { SUPABASE_SERVICE_KEY: KEY }, fetchImpl: S.fetch }), /Unknown option --apply/);
  await assert.rejects(cli(['--slug', 'x'], { env: { SUPABASE_SERVICE_KEY: KEY }, fetchImpl: S.fetch }), /Usage/);
  await assert.rejects(cli(['--time'], { env: { SUPABASE_SERVICE_KEY: KEY }, fetchImpl: S.fetch }), /Usage/);
  await assert.rejects(cli(['--slug', 'x', '--time', '--photos'], { env: { SUPABASE_SERVICE_KEY: KEY }, fetchImpl: S.fetch }), /--photos needs a number/);
  await assert.rejects(cli(['--slug', 'x', '--time'], { env: {}, fetchImpl: S.fetch }), e => /Missing SUPABASE_SERVICE_KEY/.test(e.message));
  await assert.rejects(cli(['--slug', 'x', '--time'], { env: { SUPABASE_SERVICE_KEY: KEY }, fetchImpl: S.fetch }), /No guide with the address x/);
});

// Food delivery apps (engine/src/modules/places/README.md rule 36): from the kept record only, and only where the launch
// desk's part restaurants/delivery is on. It is on in no country today: no delivery app, the record not read for them.
test('first draft: food delivery apps only where their part is on, from the kept record, nothing asked', async () => {
  const peekOf = async rest => { const root = tmpRoot(); let host = null;
    try { const run0 = fakeRun(root);
      const run = async (cmd, args, o) => { if (args[0] === 'engine/scripts/generate-site.py') host = JSON.parse(readFileSync(join(args[1], 'host.json'), 'utf8')).answers; return run0(cmd, args, o); };
      const r = await firstDraft({ id: ID, slug: 'test-house', answers: answers() }, { root, jobsDir: join(root, 'jobs'), rest, run, fetchPhoto: async () => Buffer.from('p'), taxis: async () => [] });
      return { host, r }; } finally { rmSync(root, { recursive: true, force: true }); } };
  const ROWS = [{ app: 'glovo', cities: [{ name: 'Calafell', lat: 41.21, lng: 1.51 }], checked_at: '2026-12-01T00:00:00Z', tried_at: '2026-12-01T00:00:00Z' }];
  { const seen = []; const { host, r } = await peekOf(async (path, o = {}) => { if ((o.method || 'GET') !== 'GET') throw new Error('wrote ' + path); seen.push(path); return path.startsWith('/rest/v1/ride_apps') ? ROWS : []; });
    assert.deepEqual(host._deliveryFound, []); assert.equal(r.counts.delivery, 0); assert.equal(seen.filter(p => p.startsWith('/rest/v1/ride_apps')).length, 1); }   // the ride apps' one read only
  { const { host, r } = await peekOf(async (path, o = {}) => { if ((o.method || 'GET') !== 'GET') throw new Error('wrote ' + path);
      if (path.startsWith('/rest/v1/launch_countries')) return [{ country: 'ES', state: 'open' }];
      if (path.startsWith('/rest/v1/module_switches')) return [{ module: 'restaurants', part: 'delivery', country: 'ES', is_on: true }];
      return path.startsWith('/rest/v1/ride_apps') ? ROWS : []; });
    assert.deepEqual(host._deliveryFound.map(a => [a.id, a.src.from]), [['glovo', 'search']]); assert.equal(r.counts.delivery, 1); }
});

// A house with no listing link, placed on a map by its host (9 Dec 2026, onboarding-site/src/start.js placeHTML): its answers
// hold only a name, a town and its province, the host's point, the language and the reach. No listing, no photo, no text.
// The real generator, check and row script run here (free and local, about 2 s; the root's sites/ folder gets a temporary
// site that is removed at the end); the taxis, the database and the network are fakes. The host's point stays as it is
// (only Google's is moved to its town), and the guide is in the answers' one language.
test('first draft: a house placed on a map, with no listing (name, town, point, language only), is made by the real generator', async () => {
  const jobs = mkdtempSync(join(tmpdir(), 'first-draft-placed-')), seen = [];
  const A = { placeName: 'Casa Prova', guideName: 'Casa Prova', town: 'Calafell', region: 'Tarragona', lat: 41.19921, lng: 1.56842, pos: { from: 'host' }, _placedAt: '2026-12-09T10:00:00.000Z',
    sourceLang: 'fr', languages: ['fr'], _langAuto: true, radius: '30 min', slug: 'casa-prova', _skipStart: true, _fd: 1 };
  const before = readdirSync(join(ROOT, 'sites'));
  try {
    let r = null;
    const net = await noNetwork(async () => {
      r = await firstDraft({ id: ID, slug: 'casa-prova', answers: A }, { jobsDir: jobs, rest: fakeRest(seen), taxis: async () => [], town: async () => { throw new Error('the host\'s point was sent to be moved'); } });
    });
    assert.deepEqual(net, [], 'the first draft used the network: ' + net.join(', '));
    const c = r.content, H = c.files.house;
    assert.equal(c.site.name, 'Casa Prova'); assert.equal(c.site.slug, 'casa-prova'); assert.deepEqual(c.site.languages, ['fr']);
    assert.equal(H.lat, 41.19921); assert.equal(H.lng, 1.56842); assert.equal(H.pos, undefined); assert.equal(H.listing, undefined);
    assert.equal(c.i18n.fr.brandSub, 'Calafell, Tarragona');
    assert.ok(Array.isArray(((c.files.sections || {}).sections)) && c.files.sections.sections.length > 0, 'no sections');
    assert.equal(r.counts.listingPhotos, 0); assert.equal(r.counts.ownImages, 0);
    assert.ok(!readdirSync(join(ROOT, 'sites')).some(d => d.startsWith('fd-') && !before.includes(d)), 'a temporary site was left in sites/');   // other test files make their own sites meanwhile
  } finally { rmSync(jobs, { recursive: true, force: true }); }
});
