// A guide's own lines (3 Dec 2026, Yohann: "Move to the gaps"; engine/src/modules/README.md, "A guide's own lines"):
// every string a guide's i18n holds is either one the maker writes or one no code of the engine draws, so that a guide made
// by the maker can say everything Ca La Kimberly says. And the line under the title of each section the editor offers it for
// has the engine's own words in every language (the field's placeholder, what guests see without one).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REF } from './reference-site.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..'), ES = join(ROOT, 'engine/src'), L = ['en', 'es', 'fr', 'ca', 'de', 'nl'];
const ENG = Object.fromEntries(L.map(l => [l, JSON.parse(readFileSync(join(ES, 'i18n', l + '.json'), 'utf8'))]));
const gen = readFileSync(join(ROOT, 'engine/scripts/generate-site.py'), 'utf8'), editor = readFileSync(join(ROOT, 'onboarding-site/src/editor.js'), 'utf8');
// The sections the generator makes: (id, group, kind, labelKey, ...), and the kinds the editor offers a line under the title for.
const SEC = [...gen.matchAll(/\('(\w+)', '(house|area)', '(\w+)', '(\w+)', \{/g)].map(m => ({ id: m[1], kind: m[3], labelKey: m[4] }));
const KINDS = JSON.parse((editor.match(/const OL_KINDS = new Set\((\[[^\]]*\])\)/) || [])[1].replace(/'/g, '"'));
// What the maker writes into a guide's i18n: the generator's keys (its "o = {...}" and the listing's words), the town and
// region (brandSub), and the own lines (a section's lead, the map's name).
const MAKER = new Set(['appName', 'houseName', 'brandSub', 'welcome', 'housePhotosSub', 'airbnbReviews', 'allPhotosAirbnb', 'mapLabel', ...SEC.filter(s => KINDS.includes(s.kind)).map(s => s.labelKey + 'Lead')]);
const code = (() => { const out = []; const walk = d => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) { if (f !== 'i18n') walk(p); } else if (/\.js$/.test(f)) out.push(readFileSync(p, 'utf8')); } }; walk(ES); return out.join('\n'); })();
const drawn = k => code.includes(`'${k}'`) || code.includes(`"${k}"`) || (/Lead$/.test(k) && code.includes("labelKey + 'Lead'"));

test('the editor offers a line under the title for lists of places, Local events and the house guide', () => {
  assert.deepEqual(KINDS.sort(), ['events', 'info', 'spots']);
  assert.deepEqual(SEC.filter(s => KINDS.includes(s.kind)).map(s => s.id).sort(), ['events', 'message', 'nightlife', 'restaurants', 'todo']);
});

test('each of those lines, and the map\'s name, has the engine\'s words in all six languages', () => {
  for (const k of [...MAKER].filter(k => /Lead$|^mapLabel$/.test(k))) for (const l of L) assert.ok(typeof ENG[l][k] === 'string' && ENG[l][k].trim(), `${k} in ${l}`);
});

test('every string of Ca La Kimberly\'s i18n is written by the maker or drawn by no code of the engine', () => {
  for (const l of L) {
    const own = JSON.parse(readFileSync(join(ROOT, 'sites', REF, 'i18n', l + '.json'), 'utf8'));
    const gap = Object.keys(own).filter(k => !MAKER.has(k) && drawn(k));
    assert.deepEqual(gap, [], `${l}: the engine draws these and the maker cannot write them`);
  }
});

test('noneDay and stayWhere are drawn by no code of the engine (README rule 4: no field for them)', () => {
  for (const k of ['noneDay', 'stayWhere']) assert.equal(drawn(k), false, k);
  assert.equal(drawn('mkNoneDay'), true);
});
