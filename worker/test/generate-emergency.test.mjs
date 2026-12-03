// The generator (engine/scripts/generate-site.py) never leaves Emergencies empty or "soon"
// (engine/src/modules/contacts/README.md, rule 10): with no researched contacts, or a researched file with no contact in
// it, the guide gets the module's own minimum (engine/src/modules/contacts/minimum.json: 112, and the Health group for the
// host), in the guide's languages, and the section is live; researched contacts are copied as they are; a host who
// switched the page off gets none. Made-up answers, a town centre's position; the site folder is removed after.
//   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const MIN = JSON.parse(readFileSync(join(ROOT, 'engine/src/modules/contacts/minimum.json'), 'utf8'));
let n = 0;
function generate(answers, research) {
  const src = mkdtempSync(join(tmpdir(), 'gen-em-')), res = mkdtempSync(join(tmpdir(), 'gen-em-res-')), slug = `zz-test-emergency-${process.pid}-${++n}`, site = resolve(ROOT, 'sites', slug);
  try {
    mkdirSync(join(src, 'uploads'));
    writeFileSync(join(src, 'host.json'), JSON.stringify({ answers: { placeName: 'Test house', town: 'El Vendrell', languages: ['en', 'de'], ...answers } }));
    for (const [f, d] of Object.entries(research || {})) writeFileSync(join(res, f), JSON.stringify(d));
    const r = spawnSync('python3', ['engine/scripts/generate-site.py', src, '--slug', slug, '--lat', '41.2186', '--lng', '1.535', '--research', res], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, (r.stderr || '').slice(-600));
    const read = f => (existsSync(join(site, f)) ? JSON.parse(readFileSync(join(site, f), 'utf8')) : null);
    return { E: read('content/emergency.json'), sec: read('content/sections.json').sections.find(s => s.id === 'emergency'), site: read('site.json') };
  } finally { for (const d of [site, src, res]) rmSync(d, { recursive: true, force: true }); }
}

const NAT = JSON.parse(readFileSync(join(ROOT, 'engine/scripts/contacts-national.json'), 'utf8'));
const TOXIC = NAT.ES.health[0];

test('no researched contacts: 112 by itself and Spain\'s poison line, in the guide\'s languages, the page live', () => {
  const { E, sec, site } = generate({});
  assert.deepEqual(E.groups.map(g => [g.id, g.items.map(i => i.id)]), [['urgent', ['112']], ['health', ['toxic']]]);
  const tx = E.groups[1].items[0];
  assert.equal(tx.phone, '91 562 04 20'); assert.equal(tx.always, true);
  assert.deepEqual(tx.name, { en: TOXIC.name.en, de: TOXIC.name.de }); assert.deepEqual(tx.what, { en: TOXIC.what.en, de: TOXIC.what.de });
  const it = E.groups[0].items[0], m = MIN.groups[0].items[0];
  assert.equal(it.phone, '112'); assert.equal(it.always, true);
  assert.deepEqual(it.name, { en: m.name.en, de: m.name.de }); assert.deepEqual(it.what, { en: m.what.en, de: m.what.de });
  assert.ok(E._research, 'a later research may replace it');
  assert.equal(sec.status, 'live'); assert.equal(sec.kind, 'contacts'); assert.equal(site.modules.emergency, true);
});

test('a researched file with no contact in it is the same as none', () => {
  const { E, sec } = generate({}, { 'emergency.json': { groups: [] } });
  assert.equal(E.groups[0].items[0].phone, '112'); assert.equal(sec.status, 'live');
});

test('researched contacts are copied as they are, only the poison line added', () => {
  const found = { groups: [{ id: 'health', items: [{ id: 'ph', name: { en: 'Pharmacy (made up)' }, what: { en: 'A made-up pharmacy.' }, phone: '900000001' }] }] };
  const { E, sec } = generate({}, { 'emergency.json': found });
  assert.deepEqual(E.groups.map(g => [g.id, g.items.map(i => i.id)]), [['health', ['ph', 'toxic']]]);
  assert.equal(E.groups[0].items[0].phone, '900000001');
  assert.equal(sec.status, 'live');
});

// The audit's gap 9 (3 Dec 2026): the research asks for the four groups the engine knows. A made-up answer in the shape the
// brief asks (research-brief.mjs EMERGENCY_RULE): the police station with its online report page as its link, the town hall
// with its hours, the power distributor's fault line, a vet open 24 h. Numbers and addresses invented.
const FOUR = { groups: [
  { id: 'urgent', items: [{ id: '112', name: { en: 'Emergencies' }, what: { en: 'Ambulance, police or fire.' }, phone: '112', always: true },
    { id: 'vet', name: { en: 'Emergency vet (made up)' }, what: { en: 'A vet open day and night.' }, phone: '900000002', always: true, address: 'Carrer Inventat 1, Vilaprova', web: 'https://vet.example/urgencies' }] },
  { id: 'health', items: [{ id: 'pharmacy', name: { en: 'Pharmacy (made up)' }, what: { en: 'In the village.' }, phone: '900000003',
    schedule: [{ days: ['mon', 'tue', 'wed', 'thu', 'fri'], open: '09:30', close: '13:30' }], link: { url: 'https://farmacies.example/guardia', label: 'dutyPharmacies' } }] },
  { id: 'police', items: [{ id: 'police', name: { en: 'Police station (made up)' }, what: { en: 'Theft or lost papers.' }, phone: '900000004', address: 'Carrer Fals 2, Vilaprova',
    web: 'https://policia.example/comissaries', link: { url: 'https://policia.example/denuncies', label: 'reportOnline' } }] },
  { id: 'town', items: [{ id: 'ajuntament', name: { en: 'Town hall (made up)' }, what: { en: 'The town hall.' }, phone: '900000005', web: 'https://vilaprova.example/horaris',
    schedule: [{ days: ['mon', 'tue', 'wed', 'thu', 'fri'], open: '09:00', close: '14:00' }] },
    { id: 'power', name: { en: 'Power cut in the street (made up)' }, what: { en: 'The distributor\'s fault line.' }, phone: '900000006', always: true, web: 'https://distribuidora.example/averies' }] }] };

test('a research with police and town groups comes out in the guide\'s shape, the poison line once in Health', () => {
  const { E, sec } = generate({}, { 'emergency.json': FOUR });
  assert.deepEqual(E.groups.map(g => [g.id, g.items.map(i => i.id)]), [['urgent', ['112', 'vet']], ['health', ['pharmacy', 'toxic']], ['police', ['police']], ['town', ['ajuntament', 'power']]]);
  const [, health, police, town] = E.groups;
  assert.deepEqual(police.items[0].link, { url: 'https://policia.example/denuncies', label: 'reportOnline' });   // a word of the guide, untouched
  assert.deepEqual(health.items[0].link, { url: 'https://farmacies.example/guardia', label: 'dutyPharmacies' });
  assert.deepEqual(town.items[0].schedule, [{ days: ['mon', 'tue', 'wed', 'thu', 'fri'], open: '09:00', close: '14:00' }]);
  assert.equal(town.items[1].always, true); assert.equal(E.groups[0].items[1].always, true);
  for (const it of E.groups.flatMap(g => g.items)) { assert.deepEqual(Object.keys(it.name).sort(), ['de', 'en']); assert.deepEqual(Object.keys(it.what).sort(), ['de', 'en']); }
  assert.ok(E._research); assert.equal(sec.status, 'live');
});

test('the poison line is not added twice when the research already has it, whatever group or way of writing the number', () => {
  for (const phone of ['91 562 04 20', '+34 915 620 420', '915620420']) {
    const found = structuredClone(FOUR); found.groups[0].items.push({ id: 'poison', name: { en: 'Poison line' }, what: { en: 'From the research.' }, phone, always: true });
    const { E } = generate({}, { 'emergency.json': found });
    const all = E.groups.flatMap(g => g.items);
    assert.equal(all.filter(i => i.phone.replace(/\D/g, '').endsWith('915620420')).length, 1, phone);
    assert.ok(!all.some(i => i.id === 'toxic'));
  }
});

test('no Health group in the research: one is made for the poison line, after Emergencies', () => {
  const found = { groups: [FOUR.groups[0], FOUR.groups[2]] };
  const { E } = generate({}, { 'emergency.json': found });
  assert.deepEqual(E.groups.map(g => [g.id, g.items.map(i => i.id)]), [['urgent', ['112', 'vet']], ['health', ['toxic']], ['police', ['police']]]);
});

test('the national contacts: Spain\'s poison line only, in six languages, never in the maker\'s minimum, no police number', () => {
  assert.deepEqual(Object.keys(NAT).filter(k => k !== '_doc'), ['ES']);
  assert.deepEqual(Object.keys(NAT.ES), ['health']);
  assert.equal(TOXIC.phone, '91 562 04 20'); assert.equal(TOXIC.always, true); assert.match(TOXIC.web, /^https:\/\/www\.mjusticia\.gob\.es\//);
  for (const k of ['name', 'what']) assert.deepEqual(Object.keys(TOXIC[k]).sort(), ['ca', 'de', 'en', 'es', 'fr', 'nl']);
  assert.match(NAT._doc, /Sources: ES toxic, Servicio de Información Toxicológica/);
  assert.doesNotMatch(JSON.stringify(NAT), /—/);
  assert.ok(!MIN.groups.flatMap(g => g.items).some(i => i.id === 'toxic'));
});

test('a file written by hand (no _research mark) is never touched, the poison line not added', () => {
  const src = mkdtempSync(join(tmpdir(), 'gen-em-')), slug = `zz-test-emergency-${process.pid}-hand`, site = resolve(ROOT, 'sites', slug);
  const hand = { groups: [{ id: 'urgent', items: [{ id: '112', phone: '112', always: true, name: { en: 'Emergencies' }, what: { en: 'Written by hand.' } }] }] };
  try {
    mkdirSync(join(src, 'uploads')); mkdirSync(join(site, 'content'), { recursive: true });
    writeFileSync(join(site, 'content/emergency.json'), JSON.stringify(hand));
    writeFileSync(join(src, 'host.json'), JSON.stringify({ answers: { placeName: 'Test house', town: 'El Vendrell', languages: ['en', 'de'] } }));
    const r = spawnSync('python3', ['engine/scripts/generate-site.py', src, '--slug', slug, '--lat', '41.2186', '--lng', '1.535'], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    if (r.status === 0) assert.deepEqual(JSON.parse(readFileSync(join(site, 'content/emergency.json'), 'utf8')), hand);
    else assert.fail((r.stderr || '').slice(-600));
  } finally { for (const d of [site, src]) rmSync(d, { recursive: true, force: true }); }
});

test('a house outside Spain: no Spanish poison line', () => {
  const src = mkdtempSync(join(tmpdir(), 'gen-em-')), slug = `zz-test-emergency-${process.pid}-fr`, site = resolve(ROOT, 'sites', slug);
  try {
    mkdirSync(join(src, 'uploads'));
    writeFileSync(join(src, 'host.json'), JSON.stringify({ answers: { placeName: 'Test house', town: 'Perpignan', languages: ['en'] } }));
    const r = spawnSync('python3', ['engine/scripts/generate-site.py', src, '--slug', slug, '--lat', '42.6986', '--lng', '2.8956'], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, (r.stderr || '').slice(-600));
    const E = JSON.parse(readFileSync(join(site, 'content/emergency.json'), 'utf8'));
    assert.ok(!E.groups.flatMap(g => g.items).some(i => i.id === 'toxic'));
  } finally { for (const d of [site, src]) rmSync(d, { recursive: true, force: true }); }
});

test('the minimum holds one number, 112, and never a host\'s', () => {
  const phones = MIN.groups.flatMap(g => g.items).map(i => i.phone);
  assert.deepEqual(phones, ['112']);
  for (const it of MIN.groups.flatMap(g => g.items)) for (const k of ['name', 'what']) assert.deepEqual(Object.keys(it[k]).sort(), ['ca', 'de', 'en', 'es', 'fr', 'nl']);
});

test('the host switched Emergencies off: no page, no file', () => {
  const { E, sec, site } = generate({ modules: { emergency: false } });
  assert.equal(E, null); assert.equal(sec, undefined); assert.equal(site.modules.emergency, false);
});
