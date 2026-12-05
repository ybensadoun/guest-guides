// The house module's rules (engine/src/modules/house/plan.js, README.md beside it): what the place offers shown first, the
// slim bar's line and its coming in, the reviews quoted, the Wi-Fi as a QR code reads it and a network's label. Written
// from the guide's behaviour on 14 Nov 2026 (views/section.js and views/home.js before the module). Pure: nothing stands
// in, nothing is written; the Wi-Fi values here are made up.   node --test engine/scripts/house-plan.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { keyAmenities, shortSummary, longWords, latestQuotes, barK, wifiPayload, wifiShown, netLabel, qrCaption, smallOf, factsWide, roomsShown } from '../src/modules/house/plan.js';
import { refUrl } from './reference-site.mjs';

const tx = v => (v && typeof v === 'object' ? v.en : v || '');
const item = en => ({ en, es: en + ' (es)' });
const groups = [{ t: item('Outside'), items: [item('Private pool, heated'), item('Garden')] }, { t: item('Inside'), items: [item('Wifi'), item('Washing machine'), item('Iron'), item('Air conditioning')] }];

test('keyAmenities: no amenFirst: the eight known by their English name, in that order, those the page has', () => {
  const { all, key } = keyAmenities({ amenities: groups }, tx);
  assert.equal(all.length, 6);
  assert.deepEqual(key.map(tx), ['Private pool, heated', 'Air conditioning', 'Wifi', 'Washing machine']);
});

test('keyAmenities: amenFirst: the most asked for still in the list first, then the rest, the first amenFirst of them', () => {
  const h = { amenities: groups, amenFirst: 3, amenTop: [item('Iron'), item('Sauna'), item('Garden')] };
  assert.deepEqual(keyAmenities(h, tx).key.map(tx), ['Iron', 'Garden', 'Private pool, heated']);
  assert.deepEqual(keyAmenities({ amenities: groups, amenFirst: 10 }, tx).key.map(tx), ['Private pool, heated', 'Garden', 'Wifi', 'Washing machine', 'Iron', 'Air conditioning']);
});

test('keyAmenities: Ca La Kimberly\'s house page (no amenFirst): eight of its 66', () => {
  const h = JSON.parse(readFileSync(refUrl('content/house-page.json'), 'utf8'));
  const { all, key } = keyAmenities(h, tx);
  assert.equal(all.length, 66);
  assert.deepEqual(key.map(i => tx(i).split(/[ ,(]/)[0]), ['Private', 'Air', 'Wifi', 'Dedicated', 'Smart', 'Fully', 'Charcoal', 'Washing']);
});

test('shortSummary: the second, the third and the last part', () => {
  assert.equal(shortSummary('Entire home · 8 guests · 4 bedrooms · 6 beds · 2 bathrooms'), '8 guests · 4 bedrooms · 2 bathrooms');
  assert.equal(shortSummary('Entire home · 8 guests'), '8 guests · 8 guests');
  assert.equal(shortSummary('Entire home'), 'Entire home');
});

test('longWords: a word longer than 14 letters', () => {
  assert.equal(longWords('Pool 3.5 × 7 m'), false);
  assert.equal(longWords('Klimaanlagensystem'), true);
  assert.equal(longWords('fourteenletter'), false);
});

test('latestQuotes: with a text, newest first, three at most', () => {
  const q = [{ date: '2026-03', text: 'a' }, { date: '2026-09', text: 'b' }, { date: '2026-10', text: '' }, { text: 'c' }, { date: '2026-06', text: 'd' }, { date: '2026-01', text: 'e' }];
  assert.deepEqual(latestQuotes(q).map(x => x.text), ['b', 'd', 'a']);
  assert.deepEqual(latestQuotes(undefined), []);
});

test('barK: in over the 90 px under 150 px', () => {
  assert.equal(barK(200), 0); assert.equal(barK(150), 0); assert.equal(barK(105), 0.5); assert.equal(barK(60), 1); assert.equal(barK(-40), 1);
});

test('wifiPayload: WPA, with \\ ; , : and " escaped', () => {
  assert.equal(wifiPayload('Casa Test', 'pass word'), 'WIFI:T:WPA;S:Casa Test;P:pass word;;');
  assert.equal(wifiPayload('a;b,c:d', 'x"y\\z'), 'WIFI:T:WPA;S:a\\;b\\,c\\:d;P:x\\"y\\\\z;;');
  assert.equal(wifiPayload(undefined, ''), 'WIFI:T:WPA;S:;P:;;');
});

test('wifiShown: only with a password and a named network, and only the named networks', () => {
  assert.equal(wifiShown(undefined), null); assert.equal(wifiShown({ password: '', networks: [] }), null);
  assert.equal(wifiShown({ password: 'p', networks: [{ ssid: ' ' }] }), null); assert.equal(wifiShown({ password: ' ', networks: [{ ssid: 'Casa Test' }] }), null);
  assert.deepEqual(wifiShown({ password: 'p', networks: [{ ssid: 'Casa Test' }, { ssid: '' }, null] }), { password: 'p', networks: [{ ssid: 'Casa Test' }] });
});

test('qrCaption: the place a label names before a colon when there are several networks, else the network name', () => {
  assert.equal(qrCaption(true, 'Casa Test', 'House: best inside'), 'Casa Test'); assert.equal(qrCaption(false, 'Casa Test', 'House: best inside'), 'House');
  assert.equal(qrCaption(false, 'Casa Test', 'Best inside the house'), 'Casa Test'); assert.equal(qrCaption(false, 'Casa Test', undefined), 'Casa Test'); assert.equal(qrCaption(false, 'Casa Test', ': x'), 'Casa Test');
});

test('netLabel: none for one network labelled only Wi-Fi', () => {
  assert.equal(netLabel(true, 'Wi-Fi'), ''); assert.equal(netLabel(true, ' wifi '), ''); assert.equal(netLabel(false, 'Wi-Fi'), 'Wi-Fi');
  assert.equal(netLabel(true, 'Upstairs'), 'Upstairs'); assert.equal(netLabel(true, undefined), undefined);
});

test('smallOf: a room photo of a page with small copies shows guide/s/<name>, in a folder or at a full address; any other photo as it is', () => {
  assert.equal(smallOf('guide/living-1.jpg', 'guide/s/'), 'guide/s/living-1.jpg');
  assert.equal(smallOf('https://x.example/storage/v1/object/public/guide-assets/abc/guide/bedrooms-12.jpg', 'guide/s/'), 'https://x.example/storage/v1/object/public/guide-assets/abc/guide/s/bedrooms-12.jpg');
  assert.equal(smallOf('guide/living-1.jpg', undefined), 'guide/living-1.jpg');   // an older guide: no small copies were made
  assert.equal(smallOf('https://x.example/guide-assets/abc/host/own-photo.jpg', 'guide/s/'), 'https://x.example/guide-assets/abc/host/own-photo.jpg');   // added in the editor
  assert.equal(smallOf('house.jpg', 'guide/s/'), 'house.jpg'); assert.equal(smallOf('guide/s/living-1.jpg', 'guide/s/'), 'guide/s/living-1.jpg');
});

test('the facts\' grid never has an empty cell: a fact alone in its row takes the whole row (rule 23)', () => {
  const F = false, T = true;
  assert.deepEqual(factsWide([F, F, F, F]), [F, F, F, F]);   // Ca La Kimberly's four: as before
  assert.deepEqual(factsWide([]), []);
  assert.deepEqual(factsWide([F]), [T]);
  assert.deepEqual(factsWide([F, F, F]), [F, F, T]);   // the maker's usual three: the third across
  assert.deepEqual(factsWide([F, T, F, F]), [T, T, F, F]);   // a long one after one short: that one across too
  assert.deepEqual(factsWide([F, F, T, F]), [F, F, T, T]);
  assert.deepEqual(factsWide([T, T]), [T, T]);
  // Every row full: count the cells.
  for (const l of [[F, F, F, F, F], [T, F, F, T, F], [F, T, F, T, F, F, F]]) { let col = 0, holes = 0; factsWide(l).forEach(w => { if (w) { if (col) holes++; col = 0; } else col = 1 - col; }); assert.equal(holes + col, 0, JSON.stringify(l)); }
});

test('the photo tour shows the rooms with a photo, in their order (rule 24)', () => {
  const r = (n, photos) => ({ room: { en: n }, photos });
  assert.deepEqual(roomsShown([r('Kitchen', ['a.jpg']), r('Bedroom 4', []), r('Attic', undefined), null, r('Pool', ['b.jpg', 'c.jpg'])]).map(x => x.room.en), ['Kitchen', 'Pool']);
  assert.deepEqual(roomsShown(undefined), []); assert.deepEqual(roomsShown([]), []);
});
