// The reminder emails (worker/nudge.mjs): which house gets which email on which day, never twice, and the words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepsLeft, due, plan, compose, STEPS, LANGS } from '../nudge.mjs';

const DAY = 864e5, T0 = Date.parse('2026-12-01T10:00:00Z');
const iso = t => new Date(t).toISOString();
const house = (o = {}) => ({ id: 'g1', owner: 'u1', slug: 'casa-sol', status: 'draft', created_at: iso(T0), updated_at: iso(T0), answers: { guideName: 'Casa Sol', _draftAt: 1 }, ...o });
const none = new Set();

test('steps left: done marks and answers both count', () => {
  assert.deepEqual(stepsLeft({}).map(s => s.id), STEPS.map(s => s[0]));
  const a = { _draftAt: 1, _seen: ['guide'], slug: 'x', _done: { look: true }, interests: ['food'], swipes: { a: 1 }, favEat: ['Bar'], rubbishMode: 'door', taxis: [1], wifiName: 'w', wifiPassword: 'p', arrival: 'Key box' };
  assert.deepEqual(stepsLeft(a), []);
  assert.deepEqual(stepsLeft({ ...a, favEat: [] }).map(s => s.id), ['favourites']);
  assert.deepEqual(stepsLeft({ ...a, favEat: [], _done: { look: true, favourites: true } }), []);
});

test('reminders on day 1, 3 and 7, each once, none too late', () => {
  const g = house();
  assert.equal(due(g, T0 + 0.5 * DAY, none), null);
  assert.equal(due(g, T0 + 1.2 * DAY, none), 'r1');
  assert.equal(due(g, T0 + 1.2 * DAY, new Set(['r1'])), null);
  assert.equal(due(g, T0 + 3.1 * DAY, new Set(['r1'])), 'r2');
  assert.equal(due(g, T0 + 7.1 * DAY, new Set(['r1', 'r2'])), 'r3');
  assert.equal(due(g, T0 + 7.1 * DAY, new Set(['r1', 'r2', 'r3'])), null);
  assert.equal(due(g, T0 + 9.5 * DAY, none), null, 'past its day by more than 2 days');
  assert.equal(due(g, T0 + 4 * DAY, new Set(['r2'])), null, 'never an older one after a newer one');
});

test('no reminder while the host is at it, once sent, or for a house made before the job', () => {
  assert.equal(due(house({ updated_at: iso(T0 + 1.1 * DAY) }), T0 + 1.2 * DAY, none), null);
  assert.equal(due(house({ answers: { _sentAt: iso(T0) } }), T0 + 1.2 * DAY, none), null);
  assert.equal(due(house({ status: 'queued' }), T0 + 1.2 * DAY, none), null);
  assert.equal(due(house({ status: 'ready' }), T0 + 1.2 * DAY, none), null, 'unpublished by its owner');
  assert.equal(due(house({ created_at: iso(T0 - 30 * DAY), updated_at: iso(T0 - 29 * DAY) }), T0, none), null);
});

test('live: once, just after the first publish, only for a new house', () => {
  const g = house({ status: 'published', finished_at: iso(T0), updated_at: iso(T0) });
  assert.equal(due(g, T0 + 0.1 * DAY, none), 'live');
  assert.equal(due(g, T0 + 0.1 * DAY, new Set(['live'])), null);
  assert.equal(due(g, T0 + 4 * DAY, none), null);
  assert.equal(due({ ...g, created_at: iso(T0 - 60 * DAY) }, T0 + 0.1 * DAY, none), null, 'an old guide published again');
});

test('plan: one email per account a day, stops, the mode of what was sent', () => {
  const users = [{ id: 'u1', email: 'a@example.com' }, { id: 'u2', email: 'b@example.com' }];
  const guides = [house(), house({ id: 'g2', updated_at: iso(T0 + 0.1 * DAY) }), house({ id: 'g3', owner: 'u2' })];
  const now = T0 + 1.2 * DAY;
  let p = plan({ users, guides, events: [], stop: new Set(), now, test: true });
  assert.deepEqual(p.map(x => [x.user.id, x.guide.id]), [['u1', 'g2'], ['u2', 'g3']], 'most recently touched house first');
  p = plan({ users, guides, events: [], stop: new Set(['u2']), now, test: true });
  assert.deepEqual(p.map(x => x.user.id), ['u1']);
  const ev = [{ guide_id: 'g3', user_id: 'u2', data: { type: 'r1', test: true }, created_at: iso(T0 + 1.1 * DAY) }];
  assert.deepEqual(plan({ users, guides, events: ev, stop: new Set(), now, test: true }).map(x => x.user.id), ['u1']);
  assert.deepEqual(plan({ users, guides, events: ev, stop: new Set(), now, test: false }).map(x => x.user.id), ['u1', 'u2'], 'a test email does not count as a real one');
});

test('the words: every language, no em-dash, French spaces, step names translated', () => {
  const kinds = [['r1', {}], ['r1', { _done: Object.fromEntries(STEPS.map(s => [s[0], true])) }], ['r2', {}], ['r2', { _done: Object.fromEntries(STEPS.map(s => [s[0], true])) }], ['r3', {}], ['r3', { _done: Object.fromEntries(STEPS.map(s => [s[0], true])) }], ['live', {}]];
  for (const l of LANGS) for (const [type, extra] of kinds) {
    const m = compose(type, house({ answers: { guideName: 'Casa Sol', sourceLang: l, ...extra } }), { maker: 'https://m.example', unsub: 'https://m.example/unsubscribe/?t=x' });
    const all = m.subject + m.text + m.html;
    assert.equal(m.lang, l);
    assert.ok(!/—/.test(all), `${l} ${type}: em-dash`);
    assert.ok(!/\{\w+\}/.test(all), `${l} ${type}: a gap left: ${all.match(/\{\w+\}/)}`);
    assert.ok(m.text.includes('Casa Sol') && m.text.includes('https://m.example/unsubscribe/?t=x'));
    if (l === 'fr') assert.ok(!/[^  ][:?!;]/.test(m.subject + m.text.replace(/https?:\/\/\S+/g, '')), `fr ${type}: a French space missing`);
  }
  assert.match(compose('r1', house({ answers: { sourceLang: 'es' } }), { maker: 'm', unsub: 'u' }).text, /Cómo moverse/);
  assert.match(compose('r1', house({ answers: { sourceLang: 'de' } }), { maker: 'm', unsub: 'u' }).subject, /^your house: \d+ steps/, 'another language: English');
  assert.match(compose('live', house({ answers: { sourceLang: 'en' } }), { maker: 'https://m', unsub: 'u' }).text, /https:\/\/m\/g\/casa-sol/);
});
