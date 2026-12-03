// The Emergencies module's rules (engine/src/modules/contacts/plan.js, README.md beside it): a group's word, an address's
// map link, the tile's short label, a number as the page writes it. Written from the guide's behaviour on 14 Nov 2026
// (views/section.js and views/home.js before the module). Pure.   node --test engine/scripts/contacts-plan.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { groupKey, mapsSearch, tileLabelKey, phoneShown, contactHours, wordOf, linkOf, groupTitle, linkWords, GROUPS, groupAt } from '../src/modules/contacts/plan.js';
import { daysList } from '../src/days.js';

test('groupKey: c_<id>, health for a hospital, a pharmacy, a clinic or a medical centre', () => {
  assert.equal(groupKey('urgent'), 'c_urgent');
  for (const id of ['hospital', 'pharmacy', 'clinic', 'medical', 'health']) assert.equal(groupKey(id), 'c_health');
  assert.equal(groupKey('vet'), 'c_vet');
});

test('groupKey: every group of the local guides has a word in English', () => {
  const en = JSON.parse(readFileSync(new URL('../src/i18n/en.json', import.meta.url), 'utf8'));
  let read = 0;
  for (const s of ['ca-la-kimberly', 'demo-casa-llimona', 'home-in-querol-test', 'torre-de-campos']) {
    const at = new URL(`../../sites/${s}/content/emergency.json`, import.meta.url);
    if (!existsSync(at)) continue;   // torre-de-campos is a local test site, not in git: a worktree or a fresh clone has none
    const f = JSON.parse(readFileSync(at, 'utf8')); read++;
    for (const g of f.groups) assert.ok(en[groupKey(g.id)], `${s}: ${g.id}`);
  }
  assert.ok(read >= 1, 'no guide read');
});

test('mapsSearch: a Google Maps search for the address', () => {
  assert.equal(mapsSearch('Carrer Major 1, Vila & Co'), 'https://www.google.com/maps/search/?api=1&query=Carrer%20Major%201%2C%20Vila%20%26%20Co');
});

test('tileLabelKey: the short label by the section\'s id, else the section\'s own', () => {
  assert.equal(tileLabelKey({ id: 'emergency', labelKey: 'emergency' }), 'emergencyTile');
  assert.equal(tileLabelKey({ id: 'help', labelKey: 'help' }), 'help');
});

test('phoneShown: a number in one piece is grouped, one written with spaces and a short one stay', () => {
  assert.equal(phoneShown('977257914'), '977 25 79 14');
  assert.equal(phoneShown('+34977257914'), '977 25 79 14');
  assert.equal(phoneShown('608835327'), '608 83 53 27');
  assert.equal(phoneShown('977-688-550'), '977 68 85 50');
  for (const n of ['112', '061', '900 878 212', '91 562 04 20', '977 25 79 14', '+33100000004']) assert.equal(phoneShown(n), n);
  assert.equal(phoneShown(' 977688724 '), '977 68 87 24');
  assert.equal(phoneShown(undefined), '');
});

test('phoneShown: every number Ca La Kimberly holds is shown as it is written', () => {
  const f = JSON.parse(readFileSync(new URL('../../sites/ca-la-kimberly/content/emergency.json', import.meta.url), 'utf8'));
  const all = f.groups.flatMap(g => g.items).map(it => it.phone).filter(Boolean);
  assert.ok(all.length >= 8);
  for (const n of all) assert.equal(phoneShown(n), n);
});

// The shapes a guide built on 22 Nov 2026 held (its Emergencies page went blank: "e.days.map is not a function").
test('contactHours: days written as words are read, a row that cannot be read is left out, never an error', () => {
  const row = (days, open = '09:00', close = '14:00') => ({ days, open, close });
  assert.deepEqual(contactHours([row('mon-fri')]), [row(['mon', 'tue', 'wed', 'thu', 'fri'])]);
  assert.deepEqual(contactHours([row('sat')]), [row(['sat'])]);
  assert.deepEqual(contactHours([row('mon'), row('wed', '15:00', '20:00')]), [row(['mon']), row(['wed'], '15:00', '20:00')]);
  assert.deepEqual(contactHours([row('Mon-Sat', '9:30', '13.30')]), [row(['mon', 'tue', 'wed', 'thu', 'fri', 'sat'], '09:30', '13:30')]);
  assert.deepEqual(contactHours([row('daily', '00:00', '24:00')]).map(r => r.days.length), [7]);
  assert.deepEqual(contactHours([row('Monday and Wednesday')]), [row(['mon', 'wed'])]);
  assert.deepEqual(contactHours([row('fri-mon')]).map(r => r.days), [['mon', 'fri', 'sat', 'sun']]);
  // what cannot be read: that row only
  assert.deepEqual(contactHours([row('weekdays'), row('sat')]), [row(['sat'])]);
  assert.deepEqual(contactHours([row('mon', 'morning', '14:00'), row(['tue'], '09:00', '')]), []);
  for (const bad of [undefined, null, '', 'mon-fri 9-14', 7, {}, [null], ['mon'], [{}], [{ days: null }], [{ days: 5, open: 9, close: 14 }], [{ days: ['mon', 'xyz'], open: '09:00', close: '14:00' }]]) assert.deepEqual(contactHours(bad), []);
});

test('contactHours: every schedule Ca La Kimberly holds is read as it is written', () => {
  const f = JSON.parse(readFileSync(new URL('../../sites/ca-la-kimberly/content/emergency.json', import.meta.url), 'utf8'));
  const all = f.groups.flatMap(g => g.items).filter(it => it.schedule);
  assert.ok(all.length >= 3);
  for (const it of all) assert.deepEqual(contactHours(it.schedule), it.schedule);
});

test('daysList: a list, a range, a single day, words; else null', () => {
  assert.deepEqual(daysList(['wed', 'mon']), ['mon', 'wed']);
  assert.deepEqual(daysList('Tue-Sun'), ['tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
  assert.deepEqual(daysList('thursday'), ['thu']);
  for (const bad of ['', null, undefined, 'weekdays', 'mon-xyz', 12, {}]) assert.equal(daysList(bad), null);
});

test('wordOf, linkOf: a string or the guide\'s languages; a web address or nothing', () => {
  const tx = o => o.en || '';
  assert.equal(wordOf({ en: 'Pharmacy' }, tx), 'Pharmacy'); assert.equal(wordOf(' Pharmacy ', tx), 'Pharmacy');
  for (const bad of [undefined, null, 5, '']) assert.equal(wordOf(bad, tx), '');
  assert.equal(linkOf(' https://example.org/a '), 'https://example.org/a');
  for (const bad of [undefined, null, 5, {}, 'javascript:alert(1)', 'example.org']) assert.equal(linkOf(bad), '');
});

// A group's heading and a contact's other link (README.md rules 12 and 13, 3 Dec 2026). t returns the key when the guide has
// no word for it, as engine/src/i18n.js does; tx reads the guest's language, here French, else English.
const W = { c_urgent: 'Urgences', c_health: 'Santé', dutyPharmacies: 'Pharmacies de garde', reportOnline: 'Porter plainte en ligne' };
const tt = k => W[k] ?? k, txx = o => (o ? o.fr || o.en || '' : '');

test('groupTitle: its own title first, else the guide\'s word, else none', () => {
  assert.equal(groupTitle({ id: 'health', items: [] }, tt, txx), 'Santé');
  assert.equal(groupTitle({ id: 'pharmacy' }, tt, txx), 'Santé');
  assert.equal(groupTitle({ id: 'health', title: { en: 'Doctors', fr: 'Médecins' } }, tt, txx), 'Médecins');
  assert.equal(groupTitle({ id: 'group-1', title: { en: 'Boats', fr: '' } }, tt, txx), 'Boats');
  assert.equal(groupTitle({ id: 'group-1', title: '  Boats ' }, tt, txx), 'Boats');
  // emptied by the host: the guide's word comes back; a group of its own with no title has no heading
  assert.equal(groupTitle({ id: 'urgent', title: { en: '', fr: '' } }, tt, txx), 'Urgences');
  assert.equal(groupTitle({ id: 'group-2', title: { en: '', fr: '' } }, tt, txx), '');
  assert.equal(groupTitle({ id: 'vet' }, tt, txx), '');
  for (const bad of [null, undefined, {}, { title: 4 }, { title: ['x'] }, { id: 'urgent', title: null }]) assert.doesNotThrow(() => groupTitle(bad, tt, txx));
  assert.equal(groupTitle({ id: 'urgent', title: null }, tt, txx), 'Urgences');
});

test('linkWords: a word of the guide or the host\'s own words, and a web address; anything else is no link', () => {
  assert.deepEqual(linkWords({ url: 'https://www.coft.cat/x', label: 'dutyPharmacies' }, tt, txx), { url: 'https://www.coft.cat/x', words: 'Pharmacies de garde' });
  assert.deepEqual(linkWords({ url: ' https://a.es ', label: { en: 'Book a doctor', fr: 'Prendre rendez-vous' } }, tt, txx), { url: 'https://a.es', words: 'Prendre rendez-vous' });
  assert.deepEqual(linkWords({ url: 'https://a.es', label: { en: 'Book a doctor', fr: '' } }, tt, txx), { url: 'https://a.es', words: 'Book a doctor' });
  // a label the guide has no word for is shown as written (as before 3 Dec 2026)
  assert.deepEqual(linkWords({ url: 'https://a.es', label: 'Plan' }, tt, txx), { url: 'https://a.es', words: 'Plan' });
  for (const l of [{ url: '', label: 'dutyPharmacies' }, { url: 'www.a.es', label: 'reportOnline' }, { url: 'javascript:alert(1)', label: 'x' }, { url: 'https://a.es', label: '' },
    { url: 'https://a.es', label: { en: '', fr: '' } }, { url: 'https://a.es' }, { label: 'x' }, { url: 5, label: 'x' }, { url: 'https://a.es', label: 7 }, 'https://a.es', null, undefined, []])
    assert.equal(linkWords(l, tt, txx), null, JSON.stringify(l));
});

test('linkWords and groupTitle: every link and group of the local guides is read as before', () => {
  for (const s of ['ca-la-kimberly', 'demo-casa-llimona', 'home-in-querol-test']) {
    const at = new URL(`../../sites/${s}/content/emergency.json`, import.meta.url);
    if (!existsSync(at)) continue;
    const f = JSON.parse(readFileSync(at, 'utf8'));
    for (const g of f.groups) {
      const k = groupKey(g.id), was = tt(k) === k ? '' : tt(k);
      assert.equal(groupTitle(g, tt, txx), was, `${s}: ${g.id}`);
      for (const it of g.items || []) if (it.link) assert.equal(linkWords(it.link, tt, txx)?.words, tt(it.link.label), `${s}: ${it.id}`);
    }
  }
});

test('GROUPS: the known groups, most urgent first, each with a word in the six languages', () => {
  assert.deepEqual(GROUPS, ['urgent', 'health', 'police', 'town']);
  for (const l of ['en', 'es', 'fr', 'ca', 'de', 'nl']) {
    const w = JSON.parse(readFileSync(new URL(`../src/i18n/${l}.json`, import.meta.url), 'utf8'));
    for (const id of GROUPS) assert.ok(w['c_' + id], `${l}: c_${id}`);
  }
});

test('groupAt: a known group before the first less urgent one, a group of its own at the end', () => {
  const G = ids => ids.map(id => ({ id, items: [] }));
  assert.equal(groupAt(G(['urgent', 'police', 'town']), 'health'), 1);
  assert.equal(groupAt(G(['health', 'town']), 'urgent'), 0);
  assert.equal(groupAt(G(['urgent', 'health']), 'town'), 2);
  assert.equal(groupAt(G(['urgent', 'town', 'group-1']), 'police'), 1);
  assert.equal(groupAt(G(['urgent', 'group-1', 'town']), 'police'), 1);   // a known group goes before a group of the host's own
  assert.equal(groupAt(G(['urgent', 'pharmacy', 'town']), 'police'), 2);   // a pharmacy is a Health group
  assert.equal(groupAt(G(['urgent', 'town']), 'group-2'), 2);
  assert.equal(groupAt([], 'health'), 0);
  assert.equal(groupAt(null, 'health'), 0);
  assert.equal(groupAt([null, { id: 'urgent' }], 'urgent'), 0);
});
