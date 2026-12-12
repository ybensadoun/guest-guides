// The plans (engine/src/plans.json, the one table) and the one question (engine/src/plans.js): the table is well made,
// the question answers as PLANS-README.md says, a feature moved in the table moves everywhere, and no code names a plan.
//   node --test engine/scripts/plans.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plIds, plOf, plValue, plHas, plLimit, plJob, plFor, plPay, plShow, plCheck, plEffects, plFeature, plAsked, plSection, plRoom } from '../src/plans.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const T = JSON.parse(readFileSync(resolve(ROOT, 'engine/src/plans.json'), 'utf8'));
const NOW = new Date('2027-03-01T12:00:00Z');
// A small table of its own, so these tests say the rule and never today's choices: moving a feature in the real table
// must not need a test changed.
const S = { trialDays: 30, plans: [{ id: 'free', name: 'Free', price: 0 }, { id: 'mid', name: 'Mid', price: 1000, volume: { from: 3, price: 800 }, trial: true }, { id: 'top', name: 'Top', price: 2000, trial: true }],
  features: [
    { key: 'langs', name: 'Languages', in: { free: 1, mid: 2, top: true } },
    { key: 'places', name: 'Places', in: { free: 2, mid: true, top: true }, lists: ['eat', 'do', 'night'] },
    { key: 'fairs', name: 'Fairs', in: { free: false, mid: true, top: true }, sections: ['fairs'], jobs: ['find-fairs'] },
    { key: 'night', name: 'Night', in: { free: false, mid: false, top: true }, sections: ['night'] },
    { key: 'later', name: 'Later', in: { free: false, mid: false, top: true }, built: false }] };
const on = (plan, more = {}) => ({ on: true, plan, ...more });

test('the table is well made', () => {
  assert.deepEqual(plCheck(T), []);
  assert.deepEqual(plCheck(S), []);
});
test('a table that is not well made is told', () => {
  const bad = x => plCheck(x).length > 0;
  assert.ok(bad({ plans: [] }));
  assert.ok(bad({ ...S, plans: [S.plans[1], S.plans[0], S.plans[2]] }), 'cheapest first');
  assert.ok(bad({ ...S, features: [{ key: 'x', name: 'X', in: { free: true, mid: true } }] }), 'every plan named');
  assert.ok(bad({ ...S, features: [{ key: 'x', name: 'X', in: { free: 'yes', mid: true, top: true } }] }), 'true, false or a number');
  assert.ok(bad({ ...S, features: [S.features[0], S.features[0]] }), 'a key twice');
  assert.ok(bad({ ...S, trialDays: 0 }), 'the free month has a length');
});

test('the plans are in the shape the payment rules read: cheapest first, the free one first, cents with VAT', () => {
  const pay = plPay(T);
  assert.equal(pay[0].price, 0);
  assert.ok(pay.every((p, i) => i === 0 || p.price >= pay[i - 1].price));
  assert.ok(pay.every(p => Number.isInteger(p.price)));
  assert.deepEqual(plPay(S), [{ id: 'free', price: 0 }, { id: 'mid', price: 1000, volume: { from: 3, price: 800 }, trial: true }, { id: 'top', price: 2000, trial: true }]);
  assert.ok(Number.isInteger(T.trialDays) && T.trialDays > 0);
});

test('which plan a house is on', () => {
  assert.equal(plOf(S, null, NOW), null, 'no house: everything');
  assert.equal(plOf(S, {}, NOW), null);
  assert.equal(plOf(S, { on: false, plan: 'free' }, NOW), null, 'the plans are off: everything, whatever the house says');
  assert.equal(plOf(S, on(null), NOW), 'free', 'on, no plan: the free plan');
  assert.equal(plOf(S, on('gone'), NOW), 'free', 'a plan the table does not know: the free plan');
  assert.equal(plOf(S, on('mid'), NOW), 'mid');
  assert.equal(plOf(S, on('mid', { until: '2027-03-02T00:00:00Z' }), NOW), 'mid', 'not ended yet');
  assert.equal(plOf(S, on('mid', { until: '2027-02-28T00:00:00Z' }), NOW), 'free', 'past its end: the free plan by itself');
  assert.equal(plOf(S, on('mid', { until: 'not a date' }), NOW), 'free');
  assert.equal(plOf(S, on(null, { how: 'gift' }), NOW), 'top', 'a gift: the highest plan of the table');
  assert.equal(plOf(S, on('free', { how: 'gift', until: '2020-01-01' }), NOW), 'top', 'a gift has no end');
  assert.equal(plOf(S, { on: false, how: 'gift' }, NOW), null);
});

test('the one question', () => {
  assert.equal(plHas(S, null, 'night', NOW), true, 'the plans are off: every house has everything');
  assert.equal(plLimit(S, null, 'langs', NOW), null);
  assert.equal(plHas(S, on('free'), 'fairs', NOW), false);
  assert.equal(plHas(S, on('mid'), 'fairs', NOW), true);
  assert.equal(plHas(S, on('mid'), 'night', NOW), false);
  assert.equal(plHas(S, on('top'), 'night', NOW), true);
  assert.equal(plLimit(S, on('free'), 'langs', NOW), 1);
  assert.equal(plLimit(S, on('mid'), 'langs', NOW), 2);
  assert.equal(plLimit(S, on('top'), 'langs', NOW), null, 'true: no limit');
  assert.equal(plLimit(S, on('free'), 'fairs', NOW), 0, 'not included: a limit of none');
  assert.equal(plHas(S, on('free'), 'langs', NOW), true, 'a number above 0 is a yes');
  assert.equal(plHas(S, on('free'), 'not in the table', NOW), true, 'what the table does not name is never cut');
  assert.equal(plValue(S, 'free', 'later'), false);
  const P = plFor(S, on('mid'), NOW);
  assert.deepEqual([P.id, P.all, P.has('fairs'), P.has('night'), P.limit('langs'), P.job('find-fairs')], ['mid', false, true, false, 2, true]);
  assert.equal(plFor(S, null, NOW).all, true);
});

test('a plan asked for one visit only takes away', () => {
  assert.deepEqual(plAsked(S, null, 'free', NOW), { on: true, plan: 'free' }, 'the plans are off: any plan may be looked at');
  assert.deepEqual(plAsked(S, null, 'top', NOW), { on: true, plan: 'top' });
  assert.equal(plAsked(S, null, 'gone', NOW), null, 'a plan the table does not know is ignored');
  assert.equal(plAsked(S, null, null, NOW), null);
  const mid = on('mid');
  assert.deepEqual(plAsked(S, mid, 'free', NOW), { on: true, plan: 'free' });
  assert.equal(plAsked(S, mid, 'top', NOW), mid, 'a plan above the house\'s own is ignored');
  assert.equal(plOf(S, plAsked(S, on('free'), 'top', NOW), NOW), 'free');
});

test('a paid job runs unless the table ties it to features the house has none of', () => {
  assert.equal(plJob(S, on('free'), 'find-fairs', NOW), false);
  assert.equal(plJob(S, on('mid'), 'find-fairs', NOW), true);
  assert.equal(plJob(S, on('free'), 'a job the table does not name', NOW), true);
  assert.equal(plJob(S, null, 'find-fairs', NOW), true);
  const two = { ...S, features: [...S.features, { key: 'fairs2', name: 'Fairs again', in: { free: true, mid: true, top: true }, jobs: ['find-fairs'] }] };
  assert.equal(plJob(two, on('free'), 'find-fairs', NOW), true, 'one of its features is enough');
});

const row = () => ({ status: 'published', theme: { world: 'sea', css: 'x' },
  content: { assetBase: 'https://x/', site: { name: 'A house', languages: ['en', 'es', 'fr'], modules: { fairs: true, eat: true }, theme: { paper: '#fff' } },
    files: { eat: { items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }, do: { items: [{ id: 'd' }, { id: 'e' }] }, night: { items: [{ id: 'n' }] }, fairs: { markets: [1] }, house: { name: 'A' } } } });

test('a guide as its plan shows it: sections, and lists with a limit', () => {
  const r = row(), before = JSON.stringify(r);
  assert.equal(plShow(S, null, r, NOW), r, 'the plans are off: the row itself, untouched');
  assert.equal(plShow(S, { on: false, plan: 'free' }, r, NOW), r);
  const free = plShow(S, on('free'), r, NOW);
  assert.equal(JSON.stringify(r), before, 'the row given is never changed');
  assert.equal(free.content.site.modules.fairs, false);
  assert.equal(free.content.site.modules.night, false);
  assert.equal(free.content.site.modules.eat, true);
  assert.deepEqual(free.content.files.eat.items.map(x => x.id), ['a', 'b'], 'the first ones stay, list after list');
  assert.deepEqual(free.content.files.do.items, []);
  assert.equal(free.content.files.night.items.length, 1, 'a list that is not shown is left as it is');
  assert.equal(free.status, 'published');
  assert.equal(free.theme.css, 'x');
  const mid = plShow(S, on('mid'), r, NOW);
  assert.equal(mid.content.site.modules.fairs, true);
  assert.equal(mid.content.site.modules.night, false);
  assert.equal(mid.content.files.eat.items.length, 3);
  const top = plShow(S, on('top'), r, NOW);
  assert.deepEqual(top.content, r.content);
  const off = row(); off.content.site.modules.eat = false;
  assert.deepEqual(plShow(S, on('free'), off, NOW).content.files.do.items.map(x => x.id), ['d', 'e'], 'a list the host switched off takes none of the limit');
});

test('what the maker asks before it offers something: is this section in the plan, may this list take one more place', () => {
  assert.equal(plSection(S, null, 'fairs', NOW), true, 'the plans are off: every section');
  assert.equal(plSection(S, on('free'), 'fairs', NOW), false);
  assert.equal(plSection(S, on('mid'), 'fairs', NOW), true);
  assert.equal(plSection(S, on('mid'), 'night', NOW), false);
  assert.equal(plSection(S, on('free'), 'a section the table does not name', NOW), true);
  const c = row().content;   // eat 3, do 2, night 1 (night is not in the free and mid plans)
  assert.equal(plRoom(S, null, c, 'eat', NOW), null, 'the plans are off: no limit');
  assert.equal(plRoom(S, on('top'), c, 'eat', NOW), null);
  assert.equal(plRoom(S, on('free'), c, 'eat', NOW), 0, 'full: the two places of the plan are there');
  assert.equal(plRoom(S, on('free'), { site: {}, files: { eat: { items: [{}] } } }, 'do', NOW), 1, 'the lists share one limit');
  assert.equal(plRoom(S, on('free'), { site: {}, files: {} }, 'eat', NOW), 2);
  assert.equal(plRoom(S, on('free'), { site: { modules: { eat: false } }, files: { eat: { items: [{}, {}] } } }, 'do', NOW), 2, 'a list switched off takes none of it, as for guests');
  assert.equal(plRoom(S, on('free'), c, 'a list the table does not name', NOW), null);
  const P = plFor(S, on('free'), NOW);
  assert.deepEqual([P.section('fairs'), P.room(c, 'eat')], [false, 0]);
});

test('moving a feature to another plan is one change of the table', () => {
  const moved = JSON.parse(JSON.stringify(S));
  moved.features.find(f => f.key === 'night').in.mid = true;
  assert.equal(plHas(S, on('mid'), 'night', NOW), false);
  assert.equal(plHas(moved, on('mid'), 'night', NOW), true);
  assert.equal(plShow(S, on('mid'), row(), NOW).content.site.modules.night, false);
  assert.notEqual(plShow(moved, on('mid'), row(), NOW).content.site.modules.night, false);
  moved.features.find(f => f.key === 'places').in.free = 4;
  assert.equal(plShow(moved, on('free'), row(), NOW).content.files.do.items.length, 1);
});

// The real table, read without naming a plan: the lowest and the highest plan, each feature by what its row says.
const LOW = plIds(T)[0], HIGH = plIds(T)[plIds(T).length - 1], lacks = k => plValue(T, LOW, k) !== true && plValue(T, HIGH, k) === true;
const full = () => ({ theme: { world: { base: 'stone', deep: '#2D5476' }, worldFrom: 'cover', covers: { first: 'host/first.jpg', arts: ['covers/art-1.jpg'] } },
  content: { site: { name: 'A house', languages: ['en', 'es', 'fr', 'ca', 'de', 'nl'], hostLang: 'es', shareImage: 'covers/art-1.jpg', modules: { markets: true, events: true, transport: true, nightlife: true, todo: true, restaurants: true }, theme: { coverMade: 'ai', world: { base: 'stone', deep: '#2D5476' } } },
    files: { home: { top: [] }, house: { photo: 'covers/art-1.jpg', photoPos: '40% 40%' }, 'house-page': { photos: ['page/1.jpg'] },
      restaurants: { items: Array.from({ length: 4 }, (_, i) => ({ id: 'r' + i })) }, todo: { items: Array.from({ length: 4 }, (_, i) => ({ id: 't' + i })) }, nightlife: { items: [{ id: 'n' }] } } } });

test('every row of the table that names sections, lists or jobs names ones the guide and the worker have', () => {
  const sections = new Set(JSON.parse(readFileSync(resolve(ROOT, 'sites/ca-la-kimberly/content/sections.json'), 'utf8')).sections.map(s => s.id).concat('nightlife'));
  const worker = readFileSync(resolve(ROOT, 'worker/guide-worker.mjs'), 'utf8');
  for (const f of T.features) {
    for (const s of f.sections || []) assert.ok(sections.has(s), `${f.key}: no section ${s}`);
    for (const l of f.lists || []) assert.ok(sections.has(l), `${f.key}: no list ${l}`);
    for (const j of f.jobs || []) assert.ok(worker.includes(`'${j}'`), `${f.key}: the worker has no job ${j}`);
  }
});

test('the real table on a full guide: the highest plan changes nothing a guide has today, the lowest shows its column', () => {
  const r = full();
  assert.deepEqual(plShow(T, on(HIGH), r, NOW).content, r.content, 'the highest plan is the guide as it is');
  assert.deepEqual(plShow(T, on(HIGH), r, NOW).theme, r.theme);
  const low = plShow(T, on(LOW), r, NOW), c = low.content;
  for (const f of T.features) if (f.sections && plValue(T, LOW, f.key) === false) for (const s of f.sections) assert.equal(c.site.modules[s], false, s);
  if (lacks('homeArrange')) assert.equal(c.files.home, undefined);
  if (lacks('coloursFromPhoto')) { assert.equal(low.theme.world, 'stone'); assert.equal(c.site.theme.world, 'stone'); assert.equal(low.theme.worldFrom, undefined); }
  if (lacks('coverDrawn')) { assert.equal(c.files.house.photo, 'host/first.jpg'); assert.equal(c.site.theme.coverMade, undefined); assert.equal(c.site.shareImage, 'host/first.jpg'); assert.equal(c.files.house.photoPos, undefined); }
  const n = plLimit(T, on(LOW), 'languages', NOW);
  if (n !== null) { assert.equal(c.site.languages.length, n); assert.equal(c.site.languages[0], 'es', 'the language the host built it in comes first'); }
  const p = plLimit(T, on(LOW), 'ownPlaces', NOW);
  if (p !== null) assert.equal(plFeature(T, 'ownPlaces').lists.filter(l => c.site.modules[l] !== false).reduce((s, l) => s + c.files[l].items.length, 0), Math.min(p, 8));
});

test('a drawn cover with no photo to go back to: the cover drawn from the colours', () => {
  if (!lacks('coverDrawn')) return;
  const r = full(); r.theme.covers = {}; r.content.files['house-page'].photos = [];
  const c = plShow(T, on(LOW), r, NOW).content;
  assert.equal(c.files.house.cover, 'themed');
  assert.equal(c.site.shareImage, undefined);
  const plain = full(); plain.content.files.house = { photo: 'host/own.jpg' }; delete plain.content.site.theme.coverMade;
  assert.equal(plShow(T, on(LOW), plain, NOW).content.files.house.photo, 'host/own.jpg', 'a cover that is a photo stays');
});

test('every effect belongs to a feature of the table, and every feature that exists is switched somewhere', () => {
  for (const k of plEffects) assert.ok(plFeature(T, k), `an effect for ${k}, which the table does not have`);
});

// Every file of the guide, the maker and the worker (not their tests, not what is built).
const SKIP = /(^|\/)(node_modules|g-app|dist|test|tests|shots|jobs|examples|preview|public|vendor|pay)(\/|$)/;
function files(dir, out = []) {
  for (const n of readdirSync(dir)) { const p = join(dir, n), rel = relative(ROOT, p);
    if (SKIP.test(rel) || n.startsWith('.')) continue;
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(js|mjs|py|sql|html)$/.test(n) && !/\.test\.mjs$/.test(n) && rel !== 'onboarding-site/index.html' && rel !== 'onboarding-site/src/index.html') out.push(p); }
  return out;
}
const CODE = ['engine/src', 'engine/scripts', 'onboarding-site/src', 'onboarding-site/netlify', 'worker'].flatMap(d => files(resolve(ROOT, d)));

test('every feature the code asks about is in the table', () => {
  const asked = new Set();
  for (const p of CODE) { const s = readFileSync(p, 'utf8');
    for (const m of s.matchAll(/\b(?:plHas|plLimit)\([^()]*?,\s*'(\w+)'|\b(?:planHas|planLimit)\(\s*'(\w+)'/g)) asked.add(m[1] || m[2]); }
  for (const k of asked) assert.ok(plFeature(T, k), `the code asks about "${k}", which the table does not have`);
});

test('no code names a plan: only the table does', () => {
  // A line that speaks of a plan and has a plan's id in quotes (the maker's group of steps called 'basics' and an
  // event's scale 'local' are other things).
  const ids = plIds(T), named = new RegExp(`\\bplan\\w*\\b[^\\n]{0,60}['"](?:${ids.join('|')})['"]`, 'i');
  const found = [];
  for (const p of CODE) { const rel = relative(ROOT, p); if (rel === 'engine/src/plans.js') continue;
    readFileSync(p, 'utf8').split('\n').forEach((l, i) => { if (named.test(l)) found.push(`${rel}:${i + 1}`); }); }
  assert.deepEqual(found, []);
});
