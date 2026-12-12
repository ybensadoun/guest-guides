// The plans for the worker (worker/plans.mjs): a paid job is done unless the one table (engine/src/plans.json) ties it to
// features the house's plan has none of; no answer from the database never stops work. No plan is named here either: the
// lowest and the highest plan of the table, each job by what its row says.
//   node --test worker/test/plans.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TABLE, NOT_IN_PLAN, readHouse, planFor, planOfGuide } from '../plans.mjs';
import { plIds, plValue } from '../../engine/src/plans.js';

const LOW = plIds(TABLE)[0], HIGH = plIds(TABLE)[plIds(TABLE).length - 1];
const restOf = house => async path => { assert.match(path, /^\/rest\/v1\/guides\?select=house_plan&id=eq\./); return [{ house_plan: house }]; };
const JOBS = [...new Set(TABLE.features.flatMap(f => f.jobs || []))];

test('the plans are off, or the database does not answer: every job is done', async () => {
  for (const rest of [restOf({ on: false, plan: LOW, how: null, until: null }), restOf(null), async () => [], async () => { throw new Error('column guides.house_plan does not exist'); }]) {
    const P = await planOfGuide(rest, 'g1');
    assert.equal(P.all, true);
    for (const k of [...JOBS, 'translate', 'place-facts', 'research']) assert.equal(P.job(k), true, k);
  }
  assert.equal(await readHouse(async () => { throw new Error('no network'); }, 'g1'), null);
});

test('a house on a plan: the jobs of the features it has, and every job the table does not name', async () => {
  const low = await planOfGuide(restOf({ on: true, plan: LOW, how: null, until: null }), 'g1'), high = await planOfGuide(restOf({ on: true, plan: HIGH, how: 'paid', until: null }), 'g1');
  assert.ok(JOBS.length > 0);
  for (const k of JOBS) {
    const fs = TABLE.features.filter(f => (f.jobs || []).includes(k)), inLow = fs.some(f => plValue(TABLE, LOW, f.key) !== false);
    assert.equal(low.job(k), inLow, `${k} on the lowest plan`);
    assert.equal(high.job(k), fs.some(f => plValue(TABLE, HIGH, f.key) !== false), `${k} on the highest plan`);
  }
  for (const k of ['translate', 'place-facts', 'research', 'first-draft']) assert.equal(low.job(k), true, `${k}: not a job of the table`);
  assert.equal((await planOfGuide(restOf({ on: true, plan: HIGH, how: 'paid', until: '2020-01-01T00:00:00Z' }), 'g1')).id, LOW, 'a plan past its end: the free plan');
  assert.equal((await planOfGuide(restOf({ on: true, plan: null, how: 'gift', until: null }), 'g1')).id, HIGH, 'a house free for good: the highest plan');
});

test('moving a job\'s feature to another plan is one change of the table', () => {
  const moved = JSON.parse(JSON.stringify(TABLE)), f = moved.features.find(x => (x.jobs || []).length && x.in[LOW] === false);
  if (!f) return;   // the table gives every job to every plan: nothing to move
  assert.equal(planFor({ on: true, plan: LOW }, TABLE).job(f.jobs[0]), false);
  f.in[LOW] = true;
  assert.equal(planFor({ on: true, plan: LOW }, moved).job(f.jobs[0]), true);
});

test('the worker asks before it works: the job loop, the monthly events, the monthly Find more', () => {
  const w = readFileSync(new URL('../guide-worker.mjs', import.meta.url), 'utf8'), m = readFileSync(new URL('../monthly.mjs', import.meta.url), 'utf8');
  assert.match(w, /if \(!\(await planOfGuide\(rest, j\.guide_id\)\)\.job\(j\.kind\)\)[^\n]*NOT_IN_PLAN[^\n]*\n\s+try \{ if \(j\.kind === 'translate'\)/, 'the job loop asks before any job');
  assert.match(w, /planOfGuide\(rest, g\.id\)\)\.job\('auto-events'\)/, 'the monthly events refresh asks');
  assert.match(m, /plan\.job\(kind\)/, 'the monthly Find more asks');
  assert.ok(NOT_IN_PLAN.length > 0 && !/\u2014/.test(NOT_IN_PLAN));
});
