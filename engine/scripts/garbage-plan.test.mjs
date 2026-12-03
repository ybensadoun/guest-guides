// The rubbish module's rules (engine/src/modules/garbage/plan.js): what goes out and when. Pure, no guide needed.
//   node --test 'engine/scripts/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planOf, hourText, anyTime, readGarbage, placesOf, dailyWords, inSentence } from '../src/modules/garbage/plan.js';
import { colorOf, BIN_COLORS } from '../src/modules/garbage/colors.js';

// A guide the maker built: organic collected on Monday and Thursday, packaging on Tuesday, paper on Wednesday, no daily bin.
const DAYS = { 1: ['organic'], 2: ['packaging'], 3: ['paper'], 4: ['organic'] }, on = d => DAYS[d] || [];
// A guide with a bin that goes out every evening, as Ca La Kimberly's red bin.
const DAILY = d => [...(DAYS[d] || []), 'sanitary'];
const at = (day, h, m = 0) => new Date(2026, 10, 8 + day, h, m);   // 8 Nov 2026 is a Sunday: day 0 = Sunday ... 6 = Saturday

test('planOf: an evening shows what is collected the next morning, and only that', () => {
  assert.deepEqual(planOf(at(0, 18, 45), on, NaN), { mode: 'tonight', day: 1, list: ['organic'], collectedToday: [] });   // Sunday evening: Monday's organic
  assert.deepEqual(planOf(at(5, 18, 45), on, NaN), { mode: 'tonight', day: 6, list: [], collectedToday: [] });            // Friday evening: nothing on Saturday, so nothing tonight
  assert.deepEqual(planOf(at(6, 21, 0), on, 360), { mode: 'tonight', day: 0, list: [], collectedToday: [] });             // Saturday evening: nothing on Sunday; Monday's bins are not shown yet
});

test('planOf: before this morning\'s collection its bins are still to go out; with nothing this morning it is already this evening\'s plan', () => {
  assert.deepEqual(planOf(at(1, 5, 0), on, 360), { mode: 'now', day: 1, list: ['organic'], collectedToday: [] });          // Monday 5:00, collection from 6:00
  assert.deepEqual(planOf(at(0, 5, 0), on, 360), { mode: 'tonight', day: 1, list: ['organic'], collectedToday: [] });      // Sunday 5:00: nothing this morning, Monday's organic goes out tonight
  assert.deepEqual(planOf(at(5, 5, 0), on, 360), { mode: 'tonight', day: 6, list: [], collectedToday: [] });               // Friday 5:00: nothing this morning, nothing tonight
  assert.equal(planOf(at(1, 5, 0), on, NaN).mode, 'tonight');                                                              // no collection hour in the guide: no "before the collection"
});

test('planOf: the bins collected this morning are named until 20:00, to bring back in', () => {
  assert.deepEqual(planOf(at(1, 9, 0), on, 360).collectedToday, ['organic']); assert.deepEqual(planOf(at(1, 20, 0), on, 360).collectedToday, []);
});

test('planOf: a guide with a daily bin never has an empty evening or morning', () => {
  for (let d = 0; d < 7; d++) for (const h of [5, 12, 21]) { const p = planOf(at(d, h), DAILY, 360); assert.ok(p.list.includes('sanitary'), d + ' ' + h); assert.equal(p.mode, h < 6 ? 'now' : 'tonight'); }
});

test('hourText: the guide\'s own hour, in French as French writes it, nothing when the guide has none', () => {
  assert.equal(hourText('06:00', 'en'), '6:00'); assert.equal(hourText('06:00', 'fr'), '6 h'); assert.equal(hourText('07:30', 'fr'), '7 h 30');
  assert.equal(hourText('7:30', 'de'), '7:30'); assert.equal(hourText('', 'en'), ''); assert.equal(hourText(undefined, 'fr'), ''); assert.equal(hourText('soon', 'en'), '');
});

test('anyTime: a kind with no day says "Any time" only when the guide says where it goes', () => {
  const glassOnly = [{ takes: ['glass'] }];
  assert.equal(anyTime('rest', { containers: glassOnly }), false);                 // collected at the door, no day ticked, no container for it: nothing to say
  assert.equal(anyTime('glass', { containers: glassOnly }), true);                 // the host's container takes it
  assert.equal(anyTime('rest', { containers: [{ takes: [] }] }), true);            // a container with nothing ticked takes everything
  assert.equal(anyTime('rest', { containers: [{}] }), true);
  assert.equal(anyTime('glass', { spot: true }), true);                            // its point on the guide's map (Ca La Kimberly's glass container)
  assert.equal(anyTime('paper', { containersOnly: true }), true);                  // street containers only: the page's lead says where
  assert.equal(anyTime('rest'), false);
});

// ---- Rubbish in one shape (3 Dec 2026): the rules read the data, never a kind's id ----
const L6 = s => ({ en: s, es: s, fr: s, ca: s, de: s, nl: s });
const kind = (id, days, more = {}) => ({ id, bin: '', days, name: L6(id), examples: L6('x'), ...more });
const ALL = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

test('readGarbage: a bin that goes out every evening is any kind collected on all seven days, whatever its id', () => {
  const r = readGarbage({ fractions: [kind('organic', ['mon']), kind('nappies', ALL), kind('oil', ALL)] });
  assert.deepEqual(r.daily.map(f => f.id), ['nappies', 'oil']);
  assert.equal(r.kinds.find(f => f.id === 'organic').daily, false);
  assert.equal(r.allDaily, false);
  assert.equal(readGarbage({ fractions: [kind('sanitary', ['mon', 'tue'])] }).daily.length, 0);   // the id alone makes nothing daily
});

test('readGarbage: every kind collected at the house goes out every evening: the week is one line (allDaily)', () => {
  assert.equal(readGarbage({ fractions: [kind('rest', ALL), kind('glass', []), kind('oil', [], { inside: true })] }).allDaily, true);
  assert.equal(readGarbage({ fractions: [kind('rest', ALL), kind('paper', ['wed'])] }).allDaily, false);
  assert.equal(readGarbage({ fractions: [kind('glass', [])] }).allDaily, false);   // nothing collected: street containers only
});

test('readGarbage: a kind kept in the house never goes out: no day, not daily, and it does not stop "street containers only"', () => {
  const r = readGarbage({ fractions: [kind('glass', []), kind('oil', ALL, { inside: true })] });
  const oil = r.kinds.find(f => f.id === 'oil');
  assert.deepEqual(oil.d, []); assert.equal(oil.daily, false); assert.equal(oil.inside, true);
  assert.equal(r.containersOnly, true);
  assert.equal(readGarbage({ fractions: [kind('oil', [], { inside: true })] }).containersOnly, false);   // nothing leaves the house: no street containers to speak of
});

test('Ca La Kimberly\'s file is in the one shape: a kind kept in the house says inside, the recycling centre is centre, no bridge', () => {
  const g = JSON.parse(readFileSync(new URL('../../sites/ca-la-kimberly/content/garbage.json', import.meta.url), 'utf8'));
  assert.equal('deixalleria' in g, false);
  const R = readGarbage(g);
  assert.deepEqual(R.kinds.filter(f => f.inside).map(f => f.id), ['kitchen']);
  assert.deepEqual(R.daily.map(f => f.id), ['sanitary']);
  assert.ok(R.centre && R.centre.en);
  // A kind's bin is only a name: one called "kitchen" that does not say inside is not kept in the house.
  assert.equal(readGarbage({ fractions: [{ ...kind('x', []), bin: 'kitchen' }] }).kinds[0].inside, false);
});

test('placesOf: a place whose id is a kind\'s is that kind\'s spot; a place tied to no kind is a row; a container\'s own pin is neither', () => {
  const kinds = [kind('glass', []), kind('oil', [])];
  const spots = [{ raw: 'glass', lat: 41.1, lng: 1.1 }, { raw: 'oil', lat: 41.2, lng: 1.2, nomap: true }, { raw: 'centre-1', lat: 41.3, lng: 1.3 }, { raw: 'centre-2', nomap: true }, { raw: 'containers-1', lat: 41.4, lng: 1.4 }];
  const p = placesOf(spots, kinds, [{ where: L6('lane'), takes: [], lat: 41.4, lng: 1.4 }]);
  assert.equal(p.spot('glass').raw, 'glass');
  assert.equal(p.spot('oil'), null);   // no position: no "On the map"
  assert.equal(p.spot('paper'), null);
  assert.deepEqual(p.rows.map(s => s.raw), ['centre-1', 'centre-2']);
});

test('dailyWords: no article, no gender: the bin\'s name with its kinds, else the kind\'s name', () => {
  const red = { ...kind('sanitary', ALL), bin: 'red', name: { en: 'Sanitary textiles', de: 'Hygieneartikel' } };
  const nap = { ...kind('nappies', ALL), name: { en: 'Nappies', de: 'Windeln' } };
  const bins = { red: { en: 'red bin', de: 'rote Tonne' } };
  const say = (list, lang) => { const { note, only } = dailyWords(list, { binName: f => (bins[f.bin] || {})[lang] || '', name: f => f.name[lang], lang }); return { note, only }; };
  assert.deepEqual(say([red], 'en'), { note: 'red bin (sanitary textiles)', only: 'red bin' });
  assert.deepEqual(say([red], 'de'), { note: 'rote Tonne (Hygieneartikel)', only: 'rote Tonne' });
  assert.deepEqual(say([nap], 'en'), { note: 'Nappies', only: 'Nappies' });
  assert.deepEqual(say([red, nap], 'en'), { note: 'red bin (sanitary textiles), Nappies', only: 'red bin, Nappies' });
  assert.deepEqual(say([red, { ...nap, bin: 'red' }], 'en'), { note: 'red bin (sanitary textiles, nappies)', only: 'red bin' });   // two kinds in one bin: the bin once
  assert.equal(inSentence('WC rolls', 'en'), 'WC rolls'); assert.equal(inSentence('Glas', 'de'), 'Glas'); assert.equal(inSentence('Orgànica', 'ca'), 'orgànica');
});

test('colorOf: a kind\'s own colour from the palette, else its id\'s, else grey', () => {
  assert.equal(colorOf({ id: 'oil', color: 'orange' }), BIN_COLORS.orange);
  assert.equal(colorOf({ id: 'organic' }), 'var(--w-organic)');
  assert.equal(colorOf({ id: 'organic', color: 'blue' }), BIN_COLORS.blue);
  assert.equal(colorOf({ id: 'oil' }), BIN_COLORS.grey);
  assert.equal(colorOf({ id: 'oil', color: 'violet' }), BIN_COLORS.grey);   // not one of the palette's
  for (const h of Object.values(BIN_COLORS)) assert.match(h, /^#[0-9A-F]{6}$/);
});

// Rule 20: a bin said with its article, where the guide has the words.
test('dailyWords with the bins\' articles: a full sentence\'s subject per bin, and "only" with the article; without, the plain words', async () => {
  const daily = [{ id: 'sanitary', bin: 'red' }], name = () => 'Sanitary textiles';
  const plain = dailyWords(daily, { binName: () => 'red bin', name, lang: 'en' });
  assert.equal(plain.said, null); assert.equal(plain.onlyThe, 'red bin'); assert.equal(plain.note, 'red bin (sanitary textiles)');
  const w = dailyWords(daily, { binName: () => 'cubo rojo', binThe: () => 'el cubo rojo', name: () => 'Textiles sanitarios', lang: 'es' });
  assert.deepEqual(w.said, ['El cubo rojo (textiles sanitarios)']); assert.equal(w.onlyThe, 'el cubo rojo'); assert.equal(w.only, 'cubo rojo');
  // Two daily bins, one without its article: no half sentence, the plain line for both.
  const two = dailyWords([{ id: 'a', bin: 'x' }, { id: 'b', bin: 'y' }], { binName: f => f.bin, binThe: f => f.bin === 'x' ? 'the x' : '', name: f => f.id, lang: 'en' });
  assert.equal(two.said, null); assert.equal(two.onlyThe, 'the x, y');
});

test('binForms: a bin typed with its article gives the name, the article form and where a kind goes, in six languages; Ca La Kimberly\'s own words come out of it', async () => {
  const { binForms } = await import('../src/modules/garbage/words.js');
  assert.deepEqual(binForms('the small brown bin', 'en'), { name: 'small brown bin', the: 'the small brown bin', in: 'in the small brown bin' });
  assert.deepEqual(binForms('red bin', 'en'), { name: 'red bin', the: '', in: '' });   // no article: the name only
  assert.deepEqual(binForms('  The   red bin ', 'en'), { name: 'red bin', the: 'the red bin', in: 'in the red bin' });
  assert.deepEqual(binForms("l'ancienne poubelle", 'fr'), { name: 'ancienne poubelle', the: "l'ancienne poubelle", in: "dans l'ancienne poubelle" });
  assert.equal(binForms('la galleda groga', 'ca').in, 'a la galleda groga'); assert.equal(binForms('els cubells', 'ca').in, 'als cubells');
  assert.deepEqual(binForms('der gelbe Sack', 'de'), { name: 'gelber Sack', the: 'der gelbe Sack', in: 'in den gelben Sack' });
  assert.equal(binForms('das kleine Fass', 'de').name, 'kleines Fass');
  assert.deepEqual(binForms('the', 'en'), { name: 'the', the: '', in: '' }); assert.deepEqual(binForms('', 'en'), { name: '', the: '', in: '' });
  // Ca La Kimberly's file, written by hand before the rule: every bin said in a sentence is what the rule makes of the bin with its article.
  const g = JSON.parse(readFileSync(new URL('../../sites/ca-la-kimberly/content/garbage.json', import.meta.url), 'utf8'));
  const art = { en: 'the', es: 'el', fr: 'le', ca: 'el', de: 'die', nl: 'de' };
  for (const [k, said] of Object.entries(g.binsIn)) for (const l of Object.keys(art)) {
    const w = binForms(`${art[l]} ${g.bins[k][l]}`, l);
    assert.equal(w.in, said[l], `${k} ${l}`); assert.equal(w.name, g.bins[k][l]);
    if (g.binsThe[k]) assert.equal(w.the, g.binsThe[k][l]);
  }
  // Every bin a collected kind of Ca La Kimberly goes out in has its sentence, and the daily one its article.
  for (const f of g.fractions.filter(f => !f.inside && f.days.length)) assert.ok(g.binsIn[f.bin], f.id);
  assert.ok(g.binsThe.red);
});
