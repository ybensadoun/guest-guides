// We are told when something breaks (worker/alert.mjs): the row always written, the email within its limits (once per
// what and guide in 6 hours, 10 a day, quiet, keys, ALERTS=0), never a throw. And the live check's own part
// (worker/live-check.mjs, liveCheck). Fakes only: fetch itself refuses.   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeAlert, WORDS } from '../alert.mjs';
import { liveCheck } from '../live-check.mjs';

globalThis.fetch = async () => { throw new Error('no network in tests'); };
const KEYS = { RESEND_API_KEY: 'test', REPORT_EMAIL: 'owner@example.test' };
const T0 = Date.parse('2026-12-07T10:00:00Z');

// A fake database that keeps the events rows and answers the alert's read as PostgREST would (emailed, last 24 hours).
function fakes({ env = KEYS, restThrows = false, fetchThrows = false } = {}) {
  const rows = [], mails = [], logs = [];
  let t = T0;
  const rest = async (path, o = {}) => {
    if (restThrows) throw new Error('database down');
    if ((o.method || 'GET') === 'POST') { rows.push({ ...o.body, created_at: new Date(t).toISOString() }); return null; }
    const since = Date.parse(decodeURIComponent(path.match(/created_at=gte\.([^&]+)/)[1]));
    return rows.filter(r => r.kind === 'problem' && r.data.emailed === true && Date.parse(r.created_at) >= since).reverse().map(r => ({ guide_id: r.guide_id, created_at: r.created_at, what: r.data.what }));
  };
  const fetch = async (url, init) => { if (fetchThrows) throw new Error('resend down'); mails.push({ url, ...JSON.parse(init.body) }); return { ok: true, status: 200, json: async () => ({ id: 'x' }) }; };
  const problem = makeAlert({ rest, env, fetch, now: () => t, log: (...a) => logs.push(a.join(' ')) });
  return { problem, rows, mails, logs, later: h => { t += h * 3600e3; } };
}

test('the row is always written, and the email says what happened without personal data', async () => {
  const f = fakes();
  assert.equal(await f.problem('build_failed', 'boom', { guide: 'g1', owner: 'u1', slug: 'casa-sol', more: { step: 'x' } }), true);
  assert.equal(f.rows.length, 1);
  assert.deepEqual(f.rows[0].data, { what: 'build_failed', text: 'boom', slug: 'casa-sol', step: 'x', emailed: true });
  assert.equal(f.rows[0].kind, 'problem'); assert.equal(f.rows[0].guide_id, 'g1'); assert.equal(f.rows[0].user_id, 'u1');
  const m = f.mails[0];
  assert.equal(m.url, 'https://api.resend.com/emails');
  assert.equal(m.subject, `Hello House Guide: ${WORDS.build_failed} (casa-sol)`);
  assert.deepEqual(m.to, ['owner@example.test']);
  assert.match(m.text, /casa-sol/); assert.match(m.text, /boom/); assert.match(m.text, /Madrid/); assert.match(m.text, /ssh guide-worker/);
  assert.doesNotMatch(m.text, /u1/);   // the owner's id stays in the row
  assert.ok(!/\u2014/.test(m.text + m.subject));
  await f.problem('worker_crash', 'x'.repeat(5000));
  assert.equal(f.rows[1].data.text.length, 2000);
  assert.equal(f.mails[1].subject, `Hello House Guide: ${WORDS.worker_crash}`);   // no guide: no address in the subject
});

test('once in 6 hours for the same what and guide, again for another guide, again after 6 hours', async () => {
  const f = fakes();
  await f.problem('build_failed', 'a', { guide: 'g1', slug: 's1' });
  await f.problem('build_failed', 'b', { guide: 'g1', slug: 's1' });
  assert.equal(f.mails.length, 1); assert.equal(f.rows.length, 2); assert.equal(f.rows[1].data.emailed, false);
  await f.problem('build_failed', 'c', { guide: 'g2', slug: 's2' });
  assert.equal(f.mails.length, 2);
  await f.problem('job_failed', 'd', { guide: 'g1' });
  assert.equal(f.mails.length, 3);
  await f.problem('timer_failed', 'e'); await f.problem('timer_failed', 'f');   // both without a guide: the same
  assert.equal(f.mails.length, 4);
  f.later(6.1);
  await f.problem('build_failed', 'g', { guide: 'g1', slug: 's1' });
  assert.equal(f.mails.length, 5);
});

test('at most 10 emails in 24 hours', async () => {
  const f = fakes();
  for (let i = 0; i < 12; i++) await f.problem('build_failed', 'x', { guide: 'g' + i });
  assert.equal(f.mails.length, 10); assert.equal(f.rows.length, 12);
  f.later(24.5);
  await f.problem('build_failed', 'x', { guide: 'g99' });
  assert.equal(f.mails.length, 11);
});

test('quiet, ALERTS=0 or no keys: the row only', async () => {
  const q = fakes();
  await q.problem('requeued', 'x', { guide: 'g1', quiet: true });
  assert.equal(q.mails.length, 0); assert.equal(q.rows[0].data.emailed, false);
  for (const env of [{ ...KEYS, ALERTS: '0' }, { REPORT_EMAIL: 'a@b.test' }, { RESEND_API_KEY: 'k' }, {}]) {
    const f = fakes({ env });
    assert.equal(await f.problem('build_failed', 'x', { guide: 'g1' }), false);
    assert.equal(f.mails.length, 0); assert.equal(f.rows.length, 1); assert.equal(f.rows[0].data.emailed, false);
  }
});

test('never throws: the database or Resend down', async () => {
  const d = fakes({ restThrows: true });
  assert.equal(await d.problem('build_failed', 'x', { guide: 'g1' }), true);   // the earlier ones not read: emailed anyway
  assert.equal(d.mails.length, 1);
  assert.ok(d.logs.some(l => /not recorded/.test(l)));
  const r = fakes({ fetchThrows: true });
  assert.equal(await r.problem('build_failed', 'x', { guide: 'g1' }), false);
  assert.equal(r.rows.length, 1); assert.equal(r.rows[0].data.emailed, false);
  const both = makeAlert({ rest: () => { throw new Error('sync throw'); }, env: KEYS, fetch: () => { throw new Error('sync throw'); } });
  assert.equal(await both('build_failed', null, null), false);
  const none = makeAlert({ env: KEYS });   // no rest at all
  assert.equal(await none('x', 'y'), false);
});

// The live check with a fake site and a fake database.
function site({ maker = { status: 200, body: '<title>Hello House Guide</title>' }, guides = { 'casa-sol': 200 }, stuck = [], listing = { ok: true, title: 'Casa', photos: ['a'] }, restThrows = false, fetchThrows = false } = {}) {
  const asked = [];
  const rest = async path => { asked.push(path); if (restThrows) throw new Error('database down'); if (/status=eq\.published/.test(path)) return Object.keys(guides).map(slug => ({ slug })); if (/status=in\.\(queued,generating\)/.test(path)) return stuck; return []; };
  const fetch = async (url, init = {}) => {
    if (fetchThrows) throw new Error('offline');
    const u = new URL(url), res = (status, body) => ({ status, ok: status === 200, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)), json: async () => body });
    if (u.pathname === '/') return res(maker.status, maker.body);
    if (u.pathname === '/api/listing') { assert.equal(init.method, 'POST'); assert.equal(JSON.parse(init.body).stage, 'page'); return res(200, listing); }
    const slug = decodeURIComponent(u.pathname.slice(1));
    return res(guides[slug] || 404, '');
  };
  return { rest, fetch, asked };
}

test('liveCheck: all well, then each point failing on its own line', async () => {
  const ok = site();
  assert.deepEqual((await liveCheck({ ...ok, listing: 'https://www.airbnb.com/rooms/1', now: () => T0 })).failed, []);
  assert.match(ok.asked[1], /updated_at=lt\.2026-12-07T08:00:00/);   // 2 hours before now
  const bad = site({ maker: { status: 200, body: 'Something else' }, guides: { a: 200, b: 502 }, stuck: [{ slug: 'casa-sol', status: 'generating', updated_at: '2026-12-07T06:00:00Z' }], listing: { ok: true, title: 'Casa', photos: [] } });
  const r = await liveCheck({ ...bad, listing: 'https://www.airbnb.com/rooms/1', now: () => T0 });
  assert.equal(r.failed.length, 4);
  assert.match(r.failed[0], /without the words/); assert.match(r.failed[1], /\/b answered 502/); assert.match(r.failed[2], /casa-sol.*generating/); assert.match(r.failed[3], /0 photo/);
  const noListing = await liveCheck({ ...site() });
  assert.ok(noListing.seen.some(l => /CHECK_LISTING/.test(l)));
});

test('liveCheck never throws: the database and the site out of reach are lines', async () => {
  const r = await liveCheck({ ...site({ restThrows: true, fetchThrows: true }), listing: 'https://www.airbnb.com/rooms/1' });
  assert.equal(r.failed.length, 4);
  assert.ok(r.failed.every(l => /did not answer|could not be read/.test(l)));
});
