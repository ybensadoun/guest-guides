// The worker's job first-draft (worker/first-draft.mjs: makeDraftLane, firstDraftJob, storageFor, childEnv) and the few
// lines of worker/guide-worker.mjs that call them, read as text (never imported: importing it starts the worker).
// Fakes only: no network, no database, no generator run.
//   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDraftLane, firstDraftJob, storageFor, childEnv, FIRST_DRAFT, FIRST_DRAFT_AT_ONCE, DRAFT_FAILED } from '../first-draft.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ID = '0123abcd-0000-4000-8000-000000000001';
const tick = () => new Promise(r => setImmediate(r));

// A fake guide_jobs table behind rest: GET lists the queued jobs of the kind asked, PATCH ...&status=eq.queued claims.
function jobsDb(jobs, { stolen = new Set() } = {}) {
  const D = { jobs: jobs.map(j => ({ status: 'queued', ...j })), patches: [], gets: [] };
  D.rest = async (path, o = {}) => {
    const m = o.method || 'GET';
    if (m === 'GET') { D.gets.push(path); const kind = (path.match(/kind=eq\.([\w-]+)/) || [])[1];
      return D.jobs.filter(j => j.status === 'queued' && (!kind || j.kind === kind)).map(j => ({ ...j })); }
    D.patches.push({ path, body: o.body });
    const id = path.match(/id=eq\.([\w-]+)/)[1], j = D.jobs.find(x => x.id === id);
    if (/status=eq\.queued/.test(path)) {
      if (stolen.has(id)) { j.status = 'running'; return []; }   // another worker got there first
      if (j.status !== 'queued') return [];
      Object.assign(j, o.body); return [{ ...j }];
    }
    Object.assign(j, o.body); return null;
  };
  return D;
}

test('lane: at most 2 first drafts at once, never one of the shared three, the next one once a slot frees', async () => {
  assert.equal(FIRST_DRAFT_AT_ONCE, 2);
  const D = jobsDb([1, 2, 3, 4].map(i => ({ id: 'j' + i, guide_id: 'g' + i, kind: FIRST_DRAFT })));
  const gates = {}, started = [];
  const handle = (j, jp) => { started.push(j.id); return new Promise(r => { gates[j.id] = async () => { await jp({ status: 'done' }); r(); }; }); };
  const lane = makeDraftLane({ rest: D.rest, handle });
  await lane.tick(); await lane.tick();
  assert.deepEqual(started, ['j1', 'j2']); assert.equal(lane.running.size, 2);
  assert.equal(D.jobs.filter(j => j.status === 'running').length, 2);
  // Its query asks for first drafts only; the shared loop's (read from the worker) leaves them out.
  assert.ok(D.gets.every(p => /status=eq\.queued&kind=eq\.first-draft/.test(p)), D.gets.join('\n'));
  await gates.j1(); await tick(); await tick();
  await lane.tick();
  assert.deepEqual(started, ['j1', 'j2', 'j3']);
  // Two ticks at once (the loop and the timer) never take more than the slots: a claim on its way counts.
  await gates.j2(); await gates.j3(); await tick(); await tick();
  const D2 = jobsDb([1, 2, 3, 4, 5].map(i => ({ id: 'k' + i, guide_id: 'h' + i, kind: FIRST_DRAFT }))), s2 = [];
  const lane2 = makeDraftLane({ rest: async (p, o) => { await tick(); return D2.rest(p, o); }, handle: j => { s2.push(j.id); return new Promise(() => {}); } });
  await Promise.all([lane2.tick(), lane2.tick(), lane2.tick()]);
  assert.equal(s2.length, 2, 'more than 2 at once: ' + s2.join(','));
  // FIRST_DRAFT_AT_ONCE from the worker's settings
  const D3 = jobsDb([1, 2, 3].map(i => ({ id: 'm' + i, guide_id: 'i' + i, kind: FIRST_DRAFT }))), s3 = [];
  await makeDraftLane({ rest: D3.rest, max: 3, handle: j => { s3.push(j.id); return new Promise(() => {}); } }).tick();
  assert.equal(s3.length, 3);
});

test('lane: a claim lost to another worker runs nothing; nothing new once stopping; two drafts of one guide not side by side', async () => {
  const D = jobsDb([{ id: 'a', guide_id: 'g1', kind: FIRST_DRAFT }, { id: 'b', guide_id: 'g2', kind: FIRST_DRAFT }], { stolen: new Set(['a']) }), ran = [];
  const lane = makeDraftLane({ rest: D.rest, handle: async j => { ran.push(j.id); } });
  await lane.tick();
  assert.deepEqual(ran, ['b']);
  const claim = D.patches.find(p => p.path.includes('id=eq.b'));
  assert.equal(claim.path, '/rest/v1/guide_jobs?id=eq.b&status=eq.queued'); assert.equal(claim.body.status, 'running');
  let stop = false; const ran2 = [];
  const D2 = jobsDb([{ id: 'c', guide_id: 'g3', kind: FIRST_DRAFT }]);
  const lane2 = makeDraftLane({ rest: D2.rest, stopping: () => stop, handle: async j => { ran2.push(j.id); } });
  stop = true; await lane2.tick();
  assert.deepEqual(ran2, []); assert.equal(D2.jobs[0].status, 'queued'); assert.equal(D2.gets.length, 0);
  const D3 = jobsDb([{ id: 'd', guide_id: 'same', kind: FIRST_DRAFT }, { id: 'e', guide_id: 'same', kind: FIRST_DRAFT }]), ran3 = [];
  await makeDraftLane({ rest: D3.rest, handle: j => { ran3.push(j.id); return new Promise(() => {}); } }).tick();
  assert.deepEqual(ran3, ['d']); assert.equal(D3.jobs[1].status, 'queued');
  // A handler that throws still ends its job failed with the plain message.
  const D4 = jobsDb([{ id: 'f', guide_id: 'g4', kind: FIRST_DRAFT }]);
  const lane4 = makeDraftLane({ rest: D4.rest, handle: async () => { throw new Error('boom'); } });
  await lane4.tick(); await Promise.all([...lane4.running.values()].map(r => r.work));
  assert.equal(D4.jobs[0].status, 'failed'); assert.equal(D4.jobs[0].message, DRAFT_FAILED);
});

// A fake guides table and job row for firstDraftJob.
function guideDb(guide, { patchAnswer } = {}) {
  const D = { reads: [], writes: [], job: [] };
  D.rest = async (path, o = {}) => {
    if ((o.method || 'GET') === 'GET') { D.reads.push(path); return path.startsWith('/rest/v1/guides?') && guide ? [guide] : []; }
    D.writes.push({ path, body: o.body, headers: o.headers });
    return patchAnswer !== undefined ? patchAnswer : [{ id: guide.id }];
  };
  D.jp = async b => { D.job.push(b); };
  return D;
}
const fakeDraft = (calls = []) => async (g, d) => { calls.push({ g, d }); d.onStep('photos'); d.onStep('writing');
  return { content: { site: { slug: g.slug } }, theme: { world: 'sea' }, timings: { total: 7.1 }, counts: { images: 16 }, skipped: ['upload: not asked'] }; };
const draftRow = (o = {}) => ({ id: ID, slug: 'test-house', status: 'draft', answers: { lat: 41, lng: 1, sourceLang: 'es', languages: ['es', 'en', 'fr'] }, content: {}, ...o });   // as the database keeps a new house: an empty object, never null

test('job: the PATCH carries exactly content and theme, with both conditions in its address; done with timings and counts', async () => {
  const D = guideDb(draftRow()), calls = [];
  await firstDraftJob({ id: 'j1', guide_id: ID }, D.jp, { rest: D.rest, draft: fakeDraft(calls), put: async () => ({ ok: true }) });
  assert.equal(D.reads[0], `/rest/v1/guides?select=id,slug,status,answers,content&id=eq.${ID}`);
  assert.equal(D.writes.length, 1);
  const w = D.writes[0], u = new URL('https://x' + w.path);
  assert.equal(u.pathname, '/rest/v1/guides');
  assert.equal(u.searchParams.get('id'), 'eq.' + ID); assert.equal(u.searchParams.get('status'), 'eq.draft'); assert.equal(u.searchParams.get('content->site'), 'is.null'); assert.equal(u.searchParams.get('content'), null);
  assert.deepEqual(Object.keys(w.body).sort(), ['content', 'theme']);
  assert.deepEqual(w.body, { content: { site: { slug: 'test-house' } }, theme: { world: 'sea' } });
  // The draft got the worker's rest, its put, the steps; the answers as read.
  assert.equal(calls[0].d.rest, D.rest); assert.equal(typeof calls[0].d.put, 'function'); assert.equal(calls[0].g.answers.sourceLang, 'es');
  assert.deepEqual(D.job.slice(0, 2).map(b => b.message), ['Copying your photos', 'Writing your guide']);
  const end = D.job.at(-1);
  assert.equal(end.status, 'done'); assert.equal(end.message, 'Your guide is ready to look at'); assert.ok(end.finished_at);
  assert.deepEqual(end.result, { timings: { total: 7.1 }, counts: { images: 16 }, skipped: ['upload: not asked'] });
});

test('job: a new house as the database keeps it (content an empty object) and one with null are both written', async () => {
  for (const c of [{}, null]) {
    const D = guideDb(draftRow({ content: c })), calls = [];
    await firstDraftJob({ id: 'j1', guide_id: ID }, D.jp, { rest: D.rest, draft: fakeDraft(calls), put: async () => ({ ok: true }) });
    assert.equal(calls.length, 1, 'the draft is made'); assert.equal(D.writes.length, 1, 'and written once');
  }
});

test('job: a PATCH that changed no row is said in the message', async () => {
  const D = guideDb(draftRow(), { patchAnswer: [] });
  await firstDraftJob({ id: 'j1', guide_id: ID }, D.jp, { rest: D.rest, draft: fakeDraft() });
  const end = D.job.at(-1);
  assert.equal(end.status, 'done'); assert.match(end.message, /changed meanwhile: this first draft was not written/);
  assert.ok(end.result.skipped.some(s => /nothing written/.test(s)));
});

test('job: a row that is not a draft, has content, or is gone is left alone, and the job is done', async () => {
  for (const [row, re] of [[draftRow({ status: 'queued' }), /is queued, not a draft/], [draftRow({ status: 'published' }), /is published, not a draft/],
    [draftRow({ content: { site: {} } }), /already has its content/], [null, /no longer there/]]) {
    const D = guideDb(row); let ran = false;
    await firstDraftJob({ id: 'j1', guide_id: ID }, D.jp, { rest: D.rest, draft: async () => { ran = true; } });
    assert.equal(ran, false); assert.deepEqual(D.writes, []);
    assert.equal(D.job.length, 1); assert.equal(D.job[0].status, 'done'); assert.match(D.job[0].message, re); assert.match(D.job[0].message, /nothing written/);
  }
});

test('job: a failure ends it failed with the plain message and writes nothing to the guide', async () => {
  for (const fail of [async () => { throw new Error('generator fell over at /srv/x'); }, async (g, d) => { d.onStep('photos'); throw new Error('2 image(s) not uploaded'); }]) {
    const D = guideDb(draftRow());
    await firstDraftJob({ id: 'j1', guide_id: ID }, D.jp, { rest: D.rest, draft: fail });
    assert.deepEqual(D.writes, []);
    const end = D.job.at(-1);
    assert.equal(end.status, 'failed'); assert.equal(end.message, DRAFT_FAILED); assert.equal(end.message, 'Your guide could not be set up just now');
  }
  // The guide's write itself failing: failed too, and the job never throws.
  const D = guideDb(draftRow());
  const rest = async (p, o = {}) => { if (o.method === 'PATCH') throw new Error('PATCH /rest/v1/guides -> 500'); return D.rest(p, o); };
  await firstDraftJob({ id: 'j1', guide_id: ID }, D.jp, { rest, draft: fakeDraft() });
  assert.equal(D.job.at(-1).status, 'failed'); assert.equal(D.job.at(-1).message, DRAFT_FAILED);
});

test('job with the real firstDraft: one language, the answers\' own, whatever they tick; no network; the guide written once', async () => {
  const root = mkdtempSync(join(tmpdir(), 'fdj-')); mkdirSync(join(root, 'sites'));
  const seen = [];
  const run = async (cmd, args) => {
    if (args[0] === 'engine/scripts/generate-site.py') {
      seen.push(JSON.parse(readFileSync(join(args[1], 'host.json'), 'utf8')).answers.languages);
      const site = join(root, 'sites', args[args.indexOf('--slug') + 1]); mkdirSync(join(site, 'public/guide'), { recursive: true }); mkdirSync(join(site, 'content'), { recursive: true });
      writeFileSync(join(site, 'public/guide/a.jpg'), 'a'); return { status: 0, stdout: '', stderr: '' };
    }
    if (args[0] === 'engine/scripts/run.js') return { status: 0, stdout: '', stderr: '' };
    if (args[0] === 'engine/scripts/guide-to-row.mjs') return { status: 0, stdout: JSON.stringify({ content: { site: { languages: seen.at(-1) } }, theme: { css: '' } }), stderr: '' };
    throw new Error('unexpected ' + args[0]);
  };
  const real = globalThis.fetch, net = [];
  globalThis.fetch = async u => { net.push(String(u)); throw new Error('network used'); };
  try {
    for (const [answers, want] of [[{ sourceLang: 'es', languages: ['en', 'es', 'fr', 'de'] }, ['es']], [{ sourceLang: 'fr', languages: ['en'] }, ['fr']], [{ languages: ['es', 'nl'] }, ['en']], [{ sourceLang: 'it', languages: ['es'] }, ['en']]]) {
      const D = guideDb(draftRow({ answers: { placeName: 'H', lat: 41.2, lng: 1.5, ...answers } })), put = [];
      await firstDraftJob({ id: 'j1', guide_id: ID }, D.jp, { rest: D.rest, root, jobsDir: join(root, 'jobs'), run, taxis: async () => [], put: async k => { put.push(k); return { ok: true }; }, pause: 1 });
      assert.equal(D.job.at(-1).status, 'done', JSON.stringify(D.job.at(-1)));
      assert.deepEqual(seen.at(-1), want); assert.deepEqual(D.writes[0].body.content.site.languages, want);
      assert.deepEqual(put, [ID + '/guide/a.jpg']); assert.equal(D.writes.length, 1);
      // Every read of the database is a GET (our records); the one write is the guide's row.
      assert.ok(D.reads.every(p => /^\/rest\/v1\/(guides|launch_countries|module_switches|ride_apps|rail_brands)\?/.test(p)), D.reads.join('\n'));
    }
    assert.deepEqual(net, []);
  } finally { globalThis.fetch = real; rmSync(root, { recursive: true, force: true }); }
});

test('nothing paid reachable: the children get no key, the worker hands the lane no Claude and no Google', () => {
  const env = childEnv({ PATH: '/bin', HOME: '/h', WORKER_ANTHROPIC_KEY: 'x', GOOGLE_PLACES_KEY: 'x', SUPABASE_SERVICE_KEY: 'x', OPENAI_API_KEY: 'x', RESEND_API_KEY: 'x', SOME_TOKEN: 'x', DB_PASSWORD: 'x', A_SECRET: 'x', OVERTURE_PYTHON: 'p', STOPS_BASE: 'b', WIFI_JSON: '{}' });
  assert.deepEqual(Object.keys(env).sort(), ['HOME', 'OVERTURE_PYTHON', 'PATH', 'STOPS_BASE', 'WIFI_JSON']);
  // The job's default run is the keyless one (read as text: the default is runFree, built on childEnv).
  const mine = readFileSync(join(ROOT, 'worker/first-draft.mjs'), 'utf8');
  assert.match(mine, /const runFree = \(cmd, args, o = \{\}\) => runAsync\(cmd, args, \{ \.\.\.o, env: childEnv\(\) \}\);/);
  assert.match(mine, /draft\(\{ id: g\.id, slug: g\.slug, answers: g\.answers \}, \{ run: runFree, \.\.\.more, rest, log, onStep: sayStep \}\)/);
  // The worker's lines that make the lane: no Claude, no Google, no ask, no meter, no budget.
  const src = readFileSync(join(ROOT, 'worker/guide-worker.mjs'), 'utf8');
  const lane = src.split('\n').find(l => /^const DRAFTS = makeDraftLane\(/.test(l));
  assert.ok(lane, 'the lane line is not in the worker');
  for (const bad of [/claude/i, /ask/i, /GOOGLE/, /meter/, /usd/i, /cost/i, /placeAsk|placeAgain|appsAsk|brandsAsk/]) assert.doesNotMatch(lane, bad);
  assert.match(lane, /env\.FIRST_DRAFT_AT_ONCE/);
  // The shared loop leaves first drafts to the lane, and the lane goes first, before the three slots are counted.
  assert.match(src, /guide_jobs\?select=id,guide_id,kind,langs,params&status=eq\.queued&kind=neq\.first-draft&/);
  const rj = src.slice(src.indexOf('async function runJobs() {'));
  assert.ok(rj.indexOf('DRAFTS.tick()') < rj.indexOf('RUNNING.size >= MAX_JOBS'));
  assert.doesNotMatch(src, /RUNNING\.set\([^)]*first-draft/);
  // The stop waits for the lane's work as for the others'.
  assert.match(src, /await Promise\.all\(\[\.\.\.RUNNING\.values\(\), \.\.\.DRAFTS\.running\.values\(\)\]\.map\(r => r\.work\)\);\n\s+log\('stopped'\)/);
});

test('storage: put and getOwn as build() sends them', async () => {
  const calls = [];
  const S = storageFor({ url: 'https://db.example', key: 'K', fetchImpl: async (u, i = {}) => { calls.push({ u, i }); return { ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode('img').buffer }; } });
  await S.put(ID + '/guide/a.jpg', Buffer.from('a'), 'image/jpeg');
  assert.equal(calls[0].u, `https://db.example/storage/v1/object/guide-assets/${ID}/guide/a.jpg`);
  assert.equal(calls[0].i.method, 'POST'); assert.equal(calls[0].i.headers['x-upsert'], 'true'); assert.equal(calls[0].i.headers['Content-Type'], 'image/jpeg');
  assert.equal(String(await S.getOwn(ID + '/host/x.jpg')), 'img');
  assert.equal(calls[1].u, `https://db.example/storage/v1/object/guide-assets/${ID}/host/x.jpg`);
});
