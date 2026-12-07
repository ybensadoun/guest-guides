// "Finish my guide", the worker's side (worker/finish-merge.mjs finishOf, finishSave) and the five lines of
// worker/guide-worker.mjs that call it, read as text (never imported: importing it starts the worker). Fakes only: no
// network, no database.
//   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { finishOf, finishSave, FINISH_FAILED } from '../finish-merge.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ID = '0123abcd-0000-4000-8000-000000000001';
// Shapes as the database keeps them: a first draft's content as first-draft.mjs writes it, its draft as the editor saves it.
const CONTENT = { site: { name: 'Casa', languages: ['es'], modules: {} }, files: { house: { name: 'Casa' } }, private: {}, i18n: { es: { appName: 'Casa' } }, assetBase: 'https://x/' };
const DRAFT = { content: { ...CONTENT, site: { ...CONTENT.site, name: 'Casa del Mar' } }, theme: { css: '' }, savedAt: '2026-12-02T10:00:00Z' };
const ROW = { content: CONTENT, theme: { css: '' }, draft: DRAFT, updated_at: '2026-12-02T10:00:01.000001+00:00', finished_at: null };

function db(rows, { patchAnswers = [], events = [] } = {}) {
  const D = { gets: [], patches: [] }; let i = 0;
  D.rest = async (path, o = {}) => {
    if ((o.method || 'GET') === 'GET' && path.startsWith('/rest/v1/events?')) { D.gets.push(path); return events; }   // the build's own record of a guide built before
    if ((o.method || 'GET') === 'GET') { D.gets.push(path); const r = typeof rows === 'function' ? rows(i++) : rows; return r ? [r] : []; }
    D.patches.push({ path, body: o.body, headers: o.headers }); const a = patchAnswers.shift(); return a === undefined ? [{ id: ID }] : a;
  };
  return D;
}

test('a guide that is not a first draft: no request at all, nothing set; one built before or with no content: built as before', async () => {
  for (const answers of [{}, { _fd: 0 }, { languages: ['es', 'en'] }]) {
    const D = db(ROW), g = { id: ID }, A = { ...answers };
    assert.equal(await finishOf(g, A, { rest: D.rest }), null);
    assert.deepEqual(D.gets, []); assert.equal(g.fdFinish, undefined); assert.deepEqual(A, answers);
  }
  for (const row of [{ ...ROW, finished_at: '2026-11-30T10:00:00Z' }, { ...ROW, content: {} }, { ...ROW, content: null }, null]) {
    const D = db(row), g = { id: ID }, A = { _fd: 1, sourceLang: 'es', languages: ['es', 'en'] };
    assert.equal(await finishOf(g, A, { rest: D.rest }), null);
    assert.ok(D.gets.length <= 2); assert.equal(g.fdFinish, false, 'its failure is any guide\'s'); assert.deepEqual(A.languages, ['es', 'en']);
  }
  // Built before, as the database really shows it: finished_at is emptied each time an owner queues a build, the build's
  // own event stays. A live guide that carries the mark by mistake is rebuilt as any guide, never merged, never set to draft.
  { const D = db(ROW, { events: [{ id: 7 }] }), g = { id: ID }, A = { _fd: 1, sourceLang: 'es', languages: ['es', 'en'] };
    assert.equal(await finishOf(g, A, { rest: D.rest }), null);
    assert.equal(D.gets[1], `/rest/v1/events?select=id&guide_id=eq.${ID}&kind=eq.guide_built&limit=1`); assert.equal(g.fdFinish, false); assert.deepEqual(A.languages, ['es', 'en']); }
  // A read that fails: thrown on, and the guide fails as any build does (never put back to draft on a guess).
  { const g = { id: ID }, A = { _fd: 1 }; await assert.rejects(finishOf(g, A, { rest: async () => { throw new Error('no answer'); } }), /no answer/); assert.equal(g.fdFinish, false); }
});

test('a first draft: marked before the first wait, read once, its languages set before the generator reads them', async () => {
  const g = { id: ID }, A = { _fd: 1, sourceLang: 'es', languages: ['en', 'fr'] }; let seen = null;
  const D = db(ROW), rest = async (p, o) => { seen = g.fdFinish; return D.rest(p, o); };
  const FD = await finishOf(g, A, { rest });
  assert.equal(seen, true, 'marked before the first wait');
  assert.equal(D.gets[0], `/rest/v1/guides?select=content,theme,draft,updated_at,finished_at&id=eq.${ID}`);
  assert.deepEqual(A.languages, ['es', 'en', 'fr']); assert.deepEqual(FD.L, ['es', 'en', 'fr']); assert.equal(FD.S, 'es');
  assert.deepEqual(FD.base, { content: CONTENT, theme: { css: '' } }); assert.deepEqual(FD.host, { content: DRAFT.content, theme: DRAFT.theme });
  assert.deepEqual(FD.draft, { content: DRAFT.content, theme: DRAFT.theme });
  // the host's own chips win when they changed them; no draft: the first draft is the host's copy
  const A2 = { _fd: 1, sourceLang: 'es', languages: ['en'] };
  const FD2 = await finishOf({ id: ID }, A2, { rest: db({ ...ROW, draft: { ...DRAFT, content: { ...DRAFT.content, site: { ...DRAFT.content.site, languages: ['es', 'de'] } } } }).rest });
  assert.deepEqual(FD2.L, ['es', 'de']); assert.deepEqual(A2.languages, ['es', 'de']);
  const FD3 = await finishOf({ id: ID }, { _fd: 1 }, { rest: db({ ...ROW, draft: null }).rest });
  assert.equal(FD3.host, FD3.base); assert.equal(FD3.draft, null); assert.deepEqual(FD3.L, ['en', 'es', 'fr', 'ca', 'de', 'nl']);
});

const FD = { id: ID, draft: { content: DRAFT.content, theme: DRAFT.theme } };
const BODY = { content: { site: { name: 'Casa del Mar' } }, theme: { css: '' }, draft: null, status: 'published', message: null, finished_at: '2026-12-02T10:09:00Z' };

test('the save: one PATCH, only while generating and unchanged since read, the answers as they are now without _fd', async () => {
  const now = { draft: { ...DRAFT, savedAt: '2026-12-02T10:05:00Z' }, answers: { _fd: 1, town: 'El Vendrell', languages: ['es', 'en'] }, status: 'generating', updated_at: '2026-12-02T10:08:00.5+00:00' };
  const D = db(now);
  assert.deepEqual(await finishSave(FD, BODY, { rest: D.rest }), { tries: 1 });
  assert.equal(D.patches.length, 1);
  const p = D.patches[0], u = new URL('https://x' + p.path);
  assert.equal(u.searchParams.get('id'), 'eq.' + ID); assert.equal(u.searchParams.get('status'), 'eq.generating');
  assert.equal(u.searchParams.get('updated_at'), 'eq.' + now.updated_at, 'the + of the time zone survives the address');
  assert.equal(p.headers.Prefer, 'return=representation');
  assert.deepEqual(p.body, { ...BODY, answers: { town: 'El Vendrell', languages: ['es', 'en'] } });
  assert.ok(!JSON.stringify(p.body).includes('_fd')); assert.equal(p.body.draft, null);
  // nothing back (written meanwhile): read again and tried again, up to three times
  const D2 = db(now, { patchAnswers: [[], [], [{ id: ID }]] });
  assert.deepEqual(await finishSave(FD, BODY, { rest: D2.rest }), { tries: 3 });
  const D3 = db(now, { patchAnswers: [[], [], []] });
  await assert.rejects(finishSave(FD, BODY, { rest: D3.rest }), /kept changing/); assert.equal(D3.patches.length, 3);
});

test('a draft changed during the build is never overwritten; a guide no longer being built is not written', async () => {
  const changed = { ...DRAFT, content: { ...DRAFT.content, site: { ...DRAFT.content.site, name: 'Casa del Mar Azul' } } };
  for (const draft of [changed, null]) {
    const D = db({ draft, answers: { _fd: 1 }, status: 'generating', updated_at: 't' });
    await assert.rejects(finishSave(FD, BODY, { rest: D.rest }), /draft changed/); assert.deepEqual(D.patches, []);
  }
  // changed on the second read (after a lost race): still never written
  const D2 = db(i => ({ draft: i === 0 ? DRAFT : changed, answers: {}, status: 'generating', updated_at: 't' + i }), { patchAnswers: [[]] });
  await assert.rejects(finishSave(FD, BODY, { rest: D2.rest }), /draft changed/); assert.equal(D2.patches.length, 1);
  for (const status of ['queued', 'draft', 'published']) {
    const D = db({ draft: DRAFT, answers: {}, status, updated_at: 't' });
    await assert.rejects(finishSave(FD, BODY, { rest: D.rest }), new RegExp(status)); assert.deepEqual(D.patches, []);
  }
  // a first draft the host never changed (no draft) is saved
  const D4 = db({ draft: null, answers: { _fd: 1 }, status: 'generating', updated_at: 't' });
  await finishSave({ id: ID, draft: null }, BODY, { rest: D4.rest }); assert.equal(D4.patches.length, 1);
});

test('the worker: five lines, in their places; a guide with no _fd builds and saves as before', () => {
  const src = readFileSync(join(ROOT, 'worker/guide-worker.mjs'), 'utf8'), lines = src.split('\n');
  const at = re => { const i = lines.findIndex(l => re.test(l)); assert.ok(i >= 0, 'not in the worker: ' + re); return i; };
  assert.match(src, /^import \{ finishOf, finishMerge, finishSave, FINISH_FAILED \} from '\.\/finish-merge\.mjs';/m);
  const build = at(/^async function build\(g\) \{/), fo = at(/^ {2}const FD = await finishOf\(g, A, \{ rest, log \}\);/);
  const host = at(/writeFileSync\(join\(job, 'src\/host\.json'\)/), gen = at(/^ {2}let out = run\('python3', gen\)\.stdout;/), langs = at(/const langs = \(\(A\.languages/);
  assert.ok(build < fo && fo === build + 2 && fo < host && host < gen && gen < langs, 'finishOf sets the languages before host.json, the generator and the translation read them');
  const row = at(/^ {2}const row = JSON\.parse\(run\('node', \['engine\/scripts\/guide-to-row\.mjs'/), slug = at(/^ {2}row\.content\.site\.slug = g\.slug;/);
  const fm = at(/^ {2}if \(FD\) Object\.assign\(row, await finishMerge\(FD, row, \{ siteDir, job, tmp, slug: g\.slug, assetBase, run, translate: RESEARCHING \? translate : null, repairSite, log \}\)\);$/);
  const up = at(/^ {2}const n = await upload\(id, resolve\(siteDir, 'public'\)\);/);
  assert.ok(row < slug && slug + 1 === fm && fm + 1 === up, 'the merge and its check come before anything is uploaded');
  const body = at(/^ {2}const body = \{ content: row\.content, theme: row\.theme, draft: null, status, message: null, finished_at: new Date\(\)\.toISOString\(\) \};/);
  const save = at(/^ {2}if \(FD\) await finishSave\(FD, body, \{ rest \}\); else await patch\(id, body\);/);
  assert.equal(save, body + 1);
  assert.equal(lines.filter(l => /await patch\(id, \{ content: row\.content/.test(l)).length, 0, 'the old write is gone: one body, one write');
  // the build's own write for any other guide is exactly the old one: patch(id, body) with the same body
  const fail = at(/^ {6}await patch\(g\.id, g\.fdFinish \? \{ status: 'draft', message: FINISH_FAILED \} : \{ status: 'failed', message: String\(e\.message\)\.slice\(0, 300\), finished_at: new Date\(\)\.toISOString\(\) \}\)\.catch\(e2 => log\('  failed status not written:', e2\.message\)\);/);   // its own failure logged since 7 Dec 2026 (worker/alert.mjs)
  assert.ok(fail > at(/^async function tick\(\) \{/));
  assert.equal(FINISH_FAILED, 'Your guide could not be finished just now. Your changes are kept.');
  // no other line of the worker names the new calls
  assert.equal(lines.filter(l => /finishOf|finishMerge|finishSave|fdFinish|FINISH_FAILED/.test(l)).length, 5);
  assert.doesNotMatch(readFileSync(join(ROOT, 'worker/finish-merge.mjs'), 'utf8'), /from '\.\/guide-worker\.mjs'/, 'finish-merge.mjs never imports the worker');
});
