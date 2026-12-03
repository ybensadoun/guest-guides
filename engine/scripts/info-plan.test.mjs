// The text pages' rules (engine/src/modules/info/plan.js, README.md beside it): a row's colour, its paragraphs, the
// directions link, which parts guests see. Written from the guide's behaviour on 14 Nov 2026 (views/section.js before the
// module); the parts guests see, 21 Nov 2026; the times of the stay, 22 Nov 2026. Pure.
//   node --test engine/scripts/info-plan.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toneOf, paragraphs, directionsTo, partShown, stayTimes, partItems, isTimeLine, HOW_ASKS, howAsks, tipSaid, tipsFit, TONES, sectionOf, linksOn } from '../src/modules/info/plan.js';

test('toneOf: ink, yellow as the taxi\'s, else the tone of that name', () => {
  assert.equal(toneOf('ink'), 'var(--ink)');
  assert.equal(toneOf('yellow'), 'var(--tone-taxi)');
  assert.equal(toneOf('blue'), 'var(--tone-blue)');
  assert.equal(toneOf(undefined), 'var(--tone-undefined)');   // as built: a row with no tone gets no colour of its own
});

test('paragraphs: one per blank line, spaces in the blank line too', () => {
  assert.deepEqual(paragraphs('One.\n\nTwo.\n  \nThree.'), ['One.', 'Two.', 'Three.']);
  assert.deepEqual(paragraphs('One line\nstill one.'), ['One line\nstill one.']);
});

test('directionsTo: Google Maps directions to a position', () => {
  assert.equal(directionsTo(41.1, 1.5), 'https://www.google.com/maps/dir/?api=1&destination=41.1,1.5');
});

test('partShown: a part needs words of its own, in any language: a text, a line or a button', () => {
  assert.equal(partShown({ id: 'rules', items: [{ en: 'No smoking inside.' }] }), true);
  assert.equal(partShown({ id: 'kitchen', body: { en: '', de: 'Auch in der Küche: Toaster.' } }), true);
  assert.equal(partShown({ id: 'kitchen', links: [{ labelKey: 'garbage', href: '#s/garbage' }] }), true);
  assert.equal(partShown({ id: 'arrival', items: ['Park inside the gate.'] }), true);
});

test('partShown: photos alone, the line under the title alone, or empty lines do not make a part', () => {
  assert.equal(partShown({ id: 'living', photos: ['a.jpg', 'b.jpg'] }), false);
  assert.equal(partShown({ id: 'office', sub: { en: 'Dedicated workspace' } }), false);
  assert.equal(partShown({ id: 'pool', photos: ['p.jpg'], sub: { en: 'Private pool' }, items: [{ en: '  ', de: '' }], body: { en: '' }, links: [] }), false);
  assert.equal(partShown({ id: 'x' }), false);
  assert.equal(partShown(null), false);
});

test('Ca La Kimberly, the reference: every part of its house guide has words, so guests see all ten', () => {
  const blocks = JSON.parse(readFileSync(new URL('../../sites/ca-la-kimberly/content/message.json', import.meta.url), 'utf8')).blocks;
  assert.equal(blocks.length, 10);
  assert.deepEqual(blocks.filter(b => !partShown(b)).map(b => b.id), []);
});

test('stayTimes: the Check-out part starts with the house\'s own times, those it has; no other part does', () => {
  const co = { id: 'checkout' };
  assert.deepEqual(stayTimes(co, { checkin: '15:00', checkout: '11:00' }), [['checkin', '15:00'], ['checkout', '11:00']]);
  assert.deepEqual(stayTimes(co, { checkout: '12:00' }), [['checkout', '12:00']]);
  assert.deepEqual(stayTimes(co, { checkin: '', checkout: '' }), []);
  assert.deepEqual(stayTimes({ id: 'rules' }, { checkout: '12:00' }), []);
  assert.deepEqual(stayTimes(co, undefined), []);
  assert.deepEqual(stayTimes(co, 3), []);   // as a filter's second argument, an index: not a house
});

test('partShown: a Check-out part with a time is shown, with no line of its own; without a time or a line it is not', () => {
  assert.equal(partShown({ id: 'checkout' }, { checkout: '11:00' }), true);
  assert.equal(partShown({ id: 'checkout' }, { checkin: '16:00' }), true);
  assert.equal(partShown({ id: 'checkout' }, {}), false);
  assert.equal(partShown({ id: 'checkout' }), false);
  assert.equal(partShown({ id: 'living', photos: ['a.jpg'] }, { checkout: '11:00' }), false);
});

test('partItems: a guide built before holds the time again as a sentence: not drawn once the field gives that time', () => {
  const old = { id: 'checkout', items: [{ en: 'Check-in from 15:00.', de: 'Check-in ab 15:00 Uhr.' }, { en: 'Check-out by 12:00.', de: 'Check-out bis 12:00 Uhr.' }, { en: 'Lock up at checkout', de: 'Schließ beim Auschecken ab' }] };
  assert.deepEqual(partItems(old, { checkout: '11:00' }).map(i => i.en), ['Check-in from 15:00.', 'Lock up at checkout']);   // the check-in has no field yet: its sentence stays
  assert.deepEqual(partItems(old, { checkin: '16:00', checkout: '11:00' }).map(i => i.en), ['Lock up at checkout']);
  assert.deepEqual(partItems(old, {}).map(i => i.en), ['Check-in from 15:00.', 'Check-out by 12:00.', 'Lock up at checkout']);   // no field: nothing is taken away
  assert.deepEqual(partItems({ id: 'checkout', items: [{ es: 'Check-out by 12:00.' }, 'Check-out by 9:30.', { en: 'Check-out by noon, please.' }] }, { checkout: '11:00' }), [{ en: 'Check-out by noon, please.' }]);
  assert.deepEqual(partItems({ id: 'rules', items: [{ en: 'Check-out by 12:00.' }] }, { checkout: '11:00' }).length, 1);   // only in the Check-out part
  assert.deepEqual(partItems({ id: 'x' }, {}), []);
});

test('Ca La Kimberly: its Check-out part starts with its check-out time, then its nine lines', () => {
  const dir = new URL('../../sites/ca-la-kimberly/content/', import.meta.url), read = f => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
  const co = read('message.json').blocks.find(b => b.id === 'checkout'), house = read('house.json');
  assert.deepEqual(stayTimes(co, house), [['checkout', '12:00']]);
  assert.equal(partItems(co, house).length, 9);
});

test('the words for the two times exist in the six languages, with the time in them', () => {
  for (const l of ['en', 'es', 'fr', 'ca', 'de', 'nl']) { const w = JSON.parse(readFileSync(new URL(`../src/i18n/${l}.json`, import.meta.url), 'utf8'));
    for (const k of ['hgCheckin', 'hgCheckout']) assert.match(w[k] || '', /\{time\}/, `${l} ${k}`); }
});

test('isTimeLine: the generator\'s old sentence for either time, and nothing else', () => {
  assert.equal(isTimeLine({ en: 'Check-in from 15:00.' }), true);
  assert.equal(isTimeLine('Check-out by 9:30.'), true);
  assert.equal(isTimeLine({ en: 'Check-in is from 15:00, the key is in the lockbox.' }), false);
  assert.equal(isTimeLine({ en: 'Lock up at checkout' }), false);
  assert.equal(isTimeLine(null), false);
});

test('HOW_ASKS: every thing a host is offered to explain is a thing of our list, named in the six languages, none twice', () => {
  const items = JSON.parse(readFileSync(new URL('../src/amenities.json', import.meta.url), 'utf8')).items, by = Object.fromEntries(items.map(x => [x.id, x]));
  assert.equal(new Set(HOW_ASKS).size, HOW_ASKS.length);
  for (const id of HOW_ASKS) { assert.ok(by[id], id); for (const l of ['en', 'es', 'fr', 'ca', 'de', 'nl']) assert.ok(by[id].t[l], `${id} ${l}`); }
});

test('howAsks: the house\'s own things, most asked first, without those a line already starts with, at most eight', () => {
  assert.deepEqual(howAsks(['bbq', 'pool', 'washer', 'hangers', 'wifi'], []), ['pool', 'washer', 'bbq']);
  assert.deepEqual(howAsks(['bbq', 'pool', 'washer'], ['pool']), ['washer', 'bbq']);
  assert.deepEqual(howAsks(HOW_ASKS, []), HOW_ASKS.slice(0, 8));
  assert.deepEqual(howAsks(HOW_ASKS, HOW_ASKS.slice(0, 3)), HOW_ASKS.slice(3, 11));   // one started: the next one comes
  assert.deepEqual(howAsks([], []), []); assert.deepEqual(howAsks(undefined, undefined), []);
});

test('tipSaid: a line start nobody finished says nothing; a finished line does', () => {
  assert.equal(tipSaid('Heating:'), false); assert.equal(tipSaid('Chauffage : '), false); assert.equal(tipSaid('  '), false); assert.equal(tipSaid(undefined), false);
  assert.equal(tipSaid('Heating: the thermostat is by the front door'), true); assert.equal(tipSaid('Spare batteries are in the TV unit'), true);
});

// Rule 18: the ready-made tips (tips.json). Their words are checked here because nothing else reads all six languages.
const TIPS = JSON.parse(readFileSync(new URL('../src/modules/info/tips.json', import.meta.url), 'utf8')).tips;
test('tips.json: every tip has an id of its own, a room of the house guide, things our list knows, and its six languages', () => {
  const things = new Set(JSON.parse(readFileSync(new URL('../src/amenities.json', import.meta.url), 'utf8')).items.map(x => x.id));
  const rooms = ['living', 'kitchen', 'bedrooms', 'bathrooms', 'pool', 'outside', 'laundry', 'office', 'other'];
  assert.ok(TIPS.length >= 10); assert.equal(new Set(TIPS.map(t => t.id)).size, TIPS.length);
  for (const t of TIPS) { assert.ok(rooms.includes(t.room), `${t.id}: room ${t.room}`); for (const n of t.needs) assert.ok(things.has(n), `${t.id}: ${n}`);
    assert.deepEqual(Object.keys(t.t).sort(), ['ca', 'de', 'en', 'es', 'fr', 'nl'], t.id); }
});

test('tips.json: the writing rules, in every language: no dash, one sentence that ends, French spaces, Spanish marks, no contact with the hosts', () => {
  for (const t of TIPS) for (const [l, s] of Object.entries(t.t)) { const at = `${t.id} ${l}: ${s}`;
    assert.ok(s.trim() === s && /[.]$/.test(s) && s.length <= 130, at);
    assert.ok(!/[—–]| - |"/.test(s), at);
    if (l === 'fr') assert.ok(!/[^\u00a0\u202f][:;!?]/.test(s), at);                      // a no-break space before : ; ! ?
    if (l === 'es') assert.ok(!/[?!]/.test(s) || /[¿¡]/.test(s), at);
    if (l === 'ca') assert.ok(!/l\.l/.test(s), at);
    if (l === 'nl') assert.ok(!/\bIj/.test(s), at);
    assert.ok(!/contact|call us|ask us|llam|appelez|ruft uns|bel ons|truca/i.test(s), at); }
});

test('tipsFit: a tip with no need fits every house; a pool tip only with a pool; the order is the list\'s', () => {
  const ids = has => tipsFit(TIPS, has).map(t => t.id);
  assert.deepEqual(ids([]), ['wipes', 'windows', 'lights']);
  assert.deepEqual(ids(['pool', 'ac']), ['ac', 'pool_kids', 'wipes', 'windows', 'lights', 'pool_glass']);
  assert.ok(!ids(['bbq']).includes('pool_kids') && ids(['bbq']).includes('bbq'));
  assert.ok(ids(['floor_heating']).includes('heating') && ids(['sun_loungers']).includes('outdoors'));
  assert.deepEqual(tipsFit(undefined, undefined), []);
});

// The parts a host adds and how they look (README.md, rules 20 to 23, 3 Dec 2026).
const ICONS = [...readFileSync(new URL('../src/modules/info/icons.js', import.meta.url), 'utf8').matchAll(/^  (\w+): GI\(/gm)].map(m => m[1]);
const CSS = readFileSync(new URL('../src/styles/app.css', import.meta.url), 'utf8');
test('TONES: each tone a row can take has its colour in app.css and in every colour world; no two the same', () => {
  const worlds = readFileSync(new URL('../src/worlds.js', import.meta.url), 'utf8');
  for (const k of TONES) { const v = toneOf(k).slice(4, -1);
    assert.ok(v === '--ink' || new RegExp(v + ':').test(CSS), `${k}: ${v} not in app.css`);
    assert.ok(['--ink', '--tone-taxi', '--tone-wine'].includes(v) || new RegExp(`${v}:var\\(--(blue|red|green|orange)\\)`).test(CSS) || worlds.includes(`'${v}'`), `${k}: ${v} not a world's colour`); }
  assert.equal(new Set(TONES).size, TONES.length);
  assert.ok(!TONES.includes('purple') && !TONES.includes('pink'), 'purple and pink are ink and green again');
});
test('house-guide-parts.json: every known part has an id of its own, an icon of the fifteen, a tone of TONES, its title in the six languages', () => {
  const P = JSON.parse(readFileSync(new URL('./house-guide-parts.json', import.meta.url), 'utf8')), GW = JSON.parse(readFileSync(new URL('./generator-words.json', import.meta.url), 'utf8')).lines;
  assert.equal(ICONS.length, 15);
  assert.equal(new Set(P.parts.map(x => x.id)).size, P.parts.length);
  for (const x of [...P.parts, P.own]) { assert.ok(ICONS.includes(x.icon), x.icon); assert.ok(TONES.includes(x.tone), x.tone); }
  for (const x of P.parts) for (const l of ['en', 'es', 'fr', 'ca', 'de', 'nl']) assert.ok((GW[x.title] || {})[l], `${x.title} in ${l}`);
  assert.deepEqual(P.parts.find(x => x.id === 'checkout'), { id: 'checkout', icon: 'key', tone: 'ink', title: 'Check-in and check-out' });   // rule 12: Home's Check-out fact opens it
  assert.deepEqual(P.parts.filter(x => x.room).map(x => x.id), ['living', 'kitchen', 'bedrooms', 'bathrooms', 'pool', 'outside', 'laundry', 'office', 'other']);   // the generator's rooms, in its order
});
test('Ca La Kimberly, the reference: its parts are known parts, with the icon and tone the list gives them', () => {
  const P = Object.fromEntries(JSON.parse(readFileSync(new URL('./house-guide-parts.json', import.meta.url), 'utf8')).parts.map(x => [x.id, x]));
  for (const b of JSON.parse(readFileSync(new URL('../../sites/ca-la-kimberly/content/message.json', import.meta.url), 'utf8')).blocks) {
    assert.ok(P[b.id], b.id); assert.equal(b.icon, P[b.id].icon, b.id); assert.equal(b.tone, P[b.id].tone, b.id); }
});
test('linksOn: a button to a section is drawn while that section is live; the directions always; without on, every button', () => {
  const b = { id: 'kitchen', links: [{ labelKey: 'garbage', href: '#s/garbage' }, { labelKey: 'directions', dir: true }, { labelKey: 'markets', href: '#s/markets' }] };
  assert.equal(sectionOf(b.links[0]), 'garbage'); assert.equal(sectionOf(b.links[1]), null); assert.equal(sectionOf({ href: '#map' }), null);
  assert.deepEqual(linksOn(b).map(l => l.labelKey), ['garbage', 'directions', 'markets']);
  assert.deepEqual(linksOn(b, id => id === 'markets').map(l => l.labelKey), ['directions', 'markets']);
  assert.deepEqual(linksOn({ id: 'x' }, () => true), []);
});
test('partShown: a part whose only button goes to a page that is off is not shown; a paragraph alone or a button alone is', () => {
  const dead = { id: 'kitchen', links: [{ labelKey: 'garbage', href: '#s/garbage' }] };
  assert.equal(partShown(dead, {}, () => false), false);
  assert.equal(partShown(dead, {}, () => true), true);
  assert.equal(partShown(dead), true);   // no list of sections given: as before
  assert.equal(partShown({ id: 'part-1', body: { en: 'Two sentences.', fr: '' } }, {}, () => false), true);
  assert.equal(partShown({ id: 'part-1', links: [{ labelKey: 'directions', dir: true }] }, {}, () => false), true);
  assert.equal(partShown({ id: 'part-1', body: { en: ' ', fr: '' }, items: [{ en: '' }], links: [] }, {}), false);
});
