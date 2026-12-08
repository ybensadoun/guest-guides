// The emails to hosts (worker/nudge.mjs): which house gets which email when, at which hour of the host's own time, never
// twice, what they did, and the words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepsLeft, due, plan, compose, tzOf, localHour, activeHour, results, STEPS, LANGS } from '../nudge.mjs';

const H = 3600e3, DAY = 24 * H, T0 = Date.parse('2026-12-04T09:00:00Z');   // 10:00 in Madrid
const iso = t => new Date(t).toISOString();
const house = (o = {}) => ({ id: 'g1', owner: 'u1', slug: 'casa-sol', status: 'draft', created_at: iso(T0), updated_at: iso(T0), answers: { guideName: 'Casa Sol', _draftAt: 1 }, ...o });
const sent = o => new Map(Object.entries(o));
const none = sent({});

test('steps left: done marks and answers both count', () => {
  assert.deepEqual(stepsLeft({}).map(s => s.id), STEPS.map(s => s[0]));
  const a = { _draftAt: 1, _seen: ['guide'], slug: 'x', _done: { look: true }, interests: ['food'], swipes: { a: 1 }, favEat: ['Bar'], rubbishMode: 'door', taxis: [1], wifiName: 'w', wifiPassword: 'p', arrival: 'Key box' };
  assert.deepEqual(stepsLeft(a), []);
  assert.deepEqual(stepsLeft({ ...a, favEat: [] }).map(s => s.id), ['favourites']);
  assert.deepEqual(stepsLeft({ ...a, favEat: [], _done: { look: true, favourites: true } }), []);
});

test('the sequence: welcome at once, r1 the next day, r2 two days later, r3 three and a half after', () => {
  const g = house();
  assert.equal(due(g, T0 + 0.1 * H, none), 'welcome', 'welcome even while the host is at it');
  assert.equal(due(g, T0 + 2 * H, sent({ welcome: T0 })), null, 'the host is at it (3 hours)');
  assert.equal(due(g, T0 + 20 * H, sent({ welcome: T0 })), 'r1');
  assert.equal(due(g, T0 + 2 * DAY, sent({ welcome: T0, r1: T0 + DAY })), null, 'r2 waits 2 days after r1');
  assert.equal(due(g, T0 + 3.1 * DAY, sent({ welcome: T0, r1: T0 + DAY })), 'r2');
  assert.equal(due(g, T0 + 5 * DAY, sent({ r1: T0 + DAY, r2: T0 + 3 * DAY })), null);
  assert.equal(due(g, T0 + 6.6 * DAY, sent({ r1: T0 + DAY, r2: T0 + 3 * DAY })), 'r3');
  assert.equal(due(g, T0 + 9 * DAY, sent({ r1: 1, r2: 2, r3: 3 })), null, 'nothing after r3');
  assert.equal(due(g, T0 + 5 * DAY, sent({ welcome: T0 })), null, 'r1 too late after 4 days');
  assert.equal(due(g, T0 + 3 * DAY, none), 'r1', 'a welcome missed (2 days) does not hold up r1');
});

test('nothing for a house sent, unpublished, or made before the emails started', () => {
  assert.equal(due(house({ answers: { _sentAt: iso(T0) } }), T0 + DAY, none), null);
  assert.equal(due(house({ status: 'queued' }), T0 + DAY, none), null);
  assert.equal(due(house({ status: 'ready' }), T0 + DAY, none), null, 'unpublished by its owner');
  assert.equal(due(house({ created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' }), T0, none), null);
});

test('live at once after the first publish, share five days later', () => {
  const g = house({ status: 'published', finished_at: iso(T0), updated_at: iso(T0) });
  assert.equal(due(g, T0 + 0.1 * DAY, none), 'live');
  assert.equal(due(g, T0 + 4 * DAY, none), null, 'live too late');
  assert.equal(due(g, T0 + 3 * DAY, sent({ live: T0 })), null);
  assert.equal(due(g, T0 + 5 * DAY, sent({ live: T0 })), 'share');
  assert.equal(due(g, T0 + 6 * DAY, sent({ live: T0, share: T0 + 5 * DAY })), null);
  assert.equal(due({ ...g, created_at: iso(T0 - 60 * DAY) }, T0 + 0.1 * DAY, none, 0), null, 'an old guide published again');
});

test('the host\'s hour: welcome and live 8:00 to 21:00, the others at the hour they worked on it', () => {
  const users = [{ id: 'u1', email: 'a@example.com' }];
  const at = (g, now, events = []) => plan({ users, guides: [g], events, stop: new Set(), now, test: true }).map(x => x.type);
  const madrid = house();
  assert.deepEqual(at(madrid, T0 + 0.5 * H), ['welcome'], '10:30 in Madrid');
  assert.deepEqual(at(house({ created_at: iso(T0 + 12 * H), updated_at: iso(T0 + 12 * H) }), T0 + 12.5 * H), [], '22:30 in Madrid: welcome waits');
  assert.deepEqual(at(house({ created_at: iso(T0 + 12 * H), updated_at: iso(T0 + 12 * H) }), T0 + 22.5 * H), ['welcome'], '8:30 the next morning');
  const ev = [{ guide_id: 'g1', user_id: 'u1', data: { type: 'welcome', test: true }, created_at: iso(T0) }];
  assert.equal(activeHour(madrid), 10);
  assert.deepEqual(at(madrid, T0 + DAY - 1.5 * H, ev), [], '8:30 next day: before the host\'s hour');
  assert.deepEqual(at(madrid, T0 + DAY + 0.5 * H, ev), ['r1'], '10:30 next day, the hour they worked on it');
  assert.deepEqual(at(madrid, T0 + DAY + 2.5 * H, ev), [], '12:30: the window is two hours');
  const night = house({ updated_at: iso(T0 + 13 * H) });   // worked at 23:00
  assert.equal(activeHour(night), 19, 'late hours kept to 19:00');
  assert.equal(activeHour(house({ updated_at: iso(T0 - 7 * H) })), 8, 'early hours kept to 8:00');
  const ny = house({ answers: { guideName: 'Casa Sol', _draftAt: 1, _tz: 'America/New_York' } });
  assert.equal(activeHour(ny), 8, '4:00 in New York, kept to 8:00');
  assert.deepEqual(at(ny, T0 + DAY + 0.5 * H, ev), [], '5:30 in New York');
  assert.deepEqual(at(ny, T0 + DAY + 4 * H, ev), ['r1'], '9:00 in New York');
  assert.equal(tzOf({ lat: 28.1, lng: -15.4 }), 'Atlantic/Canary');
  assert.equal(tzOf({ _tz: 'Not/AZone' }), 'Europe/Madrid', 'a zone the server does not know');
  assert.equal(localHour('Europe/Madrid', T0), 10);
});

test('plan: one email per account a day, stops, reminders stopped alone, the mode of what was sent', () => {
  const users = [{ id: 'u1', email: 'a@example.com' }, { id: 'u2', email: 'b@example.com' }];
  const now = T0 + 0.5 * H;
  const guides = [house(), house({ id: 'g2', updated_at: iso(T0 + 0.2 * H) }), house({ id: 'g3', owner: 'u2' })];
  let p = plan({ users, guides, events: [], stop: new Set(), now, test: true });
  assert.deepEqual(p.map(x => [x.user.id, x.guide.id]), [['u1', 'g2'], ['u2', 'g3']], 'most recently touched house first');
  p = plan({ users, guides, events: [], stop: new Set(['u2']), now, test: true });
  assert.deepEqual(p.map(x => x.user.id), ['u1']);
  const ev = [{ guide_id: 'g3', user_id: 'u2', data: { type: 'welcome', test: true }, created_at: iso(now - H) }];
  assert.deepEqual(plan({ users, guides, events: ev, stop: new Set(), now, test: true }).map(x => x.user.id), ['u1']);
  assert.deepEqual(plan({ users, guides, events: ev, stop: new Set(), now, test: false }).map(x => x.user.id), ['u1', 'u2'], 'a test email does not count as a real one');
  const ev1 = [{ guide_id: 'g1', user_id: 'u1', data: { type: 'welcome', test: true }, created_at: iso(T0) }];
  const r1 = { users, guides: [house()], events: ev1, stop: new Set(), now: T0 + DAY + 0.5 * H, test: true };
  assert.deepEqual(plan(r1).map(x => x.type), ['r1']);
  assert.deepEqual(plan({ ...r1, stopRem: new Set(['u1']) }), [], 'reminders stopped');
  const pub = house({ status: 'published', finished_at: iso(T0), updated_at: iso(T0) });
  assert.deepEqual(plan({ ...r1, guides: [pub], events: [], now, stopRem: new Set(['u1']) }).map(x => x.type), ['live'], 'live still goes');
});

test('results: button pressed within 48 hours, published within 7 days, test emails left out', () => {
  const ev = [
    { guide_id: 'g1', data: { type: 'r1' }, created_at: iso(T0) },
    { guide_id: 'g2', data: { type: 'r1' }, created_at: iso(T0) },
    { guide_id: 'g2', data: { type: 'r1', test: true }, created_at: iso(T0) },
  ];
  const guides = [
    house({ status: 'published', finished_at: iso(T0 + 2 * DAY), answers: { _mail: [{ e: 'r1', t: T0 + H }] } }),
    house({ id: 'g2', answers: { _mail: [{ e: 'r1', t: T0 + 3 * DAY }] } }),
  ];
  assert.deepEqual(results({ events: ev, guides, now: T0 + 8 * DAY }), { r1: { sent: 2, clicked: 1, published: 1 } });
});

test('the words: every language, every email, no em-dash, no gaps, French spaces', async () => {
  const all5 = { _done: Object.fromEntries(STEPS.map(s => [s[0], true])) };
  const kinds = [['welcome', {}], ['welcome', { _dev: 'phone' }], ['r1', {}], ['r1', all5], ['r2', {}], ['r2', all5], ['r3', {}], ['r3', all5], ['live', {}], ['share', {}]];
  const unsub = k => `https://m.example/unsubscribe/?t=x&k=${k}`;
  for (const l of LANGS) for (const [type, extra] of kinds) {
    const m = await compose(type, house({ answers: { guideName: 'Casa Sol', sourceLang: l, ...extra } }), { maker: 'https://m.example', unsub, qr: false });
    const all = m.subject + m.text + m.html;
    assert.equal(m.lang, l);
    assert.ok(!/—/.test(all), `${l} ${type}: em-dash`);
    assert.ok(!/\{\w+\}/.test(all), `${l} ${type}: a gap left: ${all.match(/\{\w+\}/)}`);
    assert.ok(m.text.includes('Casa Sol') && m.text.includes(unsub('all')), `${l} ${type}: house or stop link`);
    assert.equal(m.text.includes(unsub('reminders')), ['r1', 'r2', 'r3', 'share'].includes(type), `${l} ${type}: reminders link only on reminders`);
    assert.ok(!/pay|pago|pagament|paiement/i.test(all), `${l} ${type}: nothing about payment`);
    if (l === 'fr') assert.ok(!/[^  ][:?!;]/.test(m.subject + m.text.replace(/Hello! Here is our guide.*/, '').replace(/https?:\/\/\S+/g, '')), `fr ${type}: a French space missing`);
  }
  const es = await compose('r1', house({ answers: { sourceLang: 'es' } }), { maker: 'm', unsub });
  assert.match(es.text, /Cómo moverse/);
  assert.match((await compose('r1', house({ answers: { sourceLang: 'de' } }), { maker: 'm', unsub })).subject, /^your house: \d+ steps/, 'another language: English');
  const live = await compose('live', house({ answers: { sourceLang: 'fr' } }), { maker: 'https://m', unsub });
  assert.match(live.text, /https:\/\/m\/casa-sol\b/); assert.ok(!/\/g\//.test(live.text), 'the guide at /<slug>, no /g/');
  assert.match(live.text, /Here is our guide/, 'the guest message in English too');
  assert.equal(live.attach[0].filename, 'casa-sol-qr.gif');
  assert.ok(live.attach[0].content.length > 1000, 'the QR code');
  const r2 = await compose('r2', house({ answers: { guideName: 'Casa Sol', _draftAt: 1, _seen: ['guide'], slug: 'x', _done: { look: true }, interests: ['x'], swipes: { a: 1 } } }), { maker: 'm', unsub });
  assert.match(r2.text, /bars and restaurants/, 'r2 is about the step they stopped at');
  const r3 = await compose('r3', house(), { maker: 'https://m', unsub });
  assert.ok(!/Yohann/.test(r3.text + r3.html), 'no person\'s name');
  assert.equal(r3.fromName, undefined, 'every email comes from the brand alone');
  assert.match(r3.text, /https:\/\/m\/\?lang=en&e=r3/, 'buttons carry the email type');
  for (const type of ['welcome', 'r1', 'live', 'share']) {   // the logo: the maker's own picture at the maker's address, beside the name
    const m = await compose(type, house({ answers: { guideName: 'Casa Sol' } }), { maker: 'https://m.example', unsub, qr: false });
    assert.ok(m.html.includes('<img src="https://m.example/img/mark-email-60x81.png" width="20" height="27" alt="" style="display:block;border:0">'), `${type}: the logo`);
    assert.ok(!/border-radius:10px 10px 3px 3px/.test(m.html), `${type}: no drawn door left`);
  }
});
