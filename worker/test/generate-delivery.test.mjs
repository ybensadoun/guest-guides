// The generator (engine/scripts/generate-site.py) writes Eat and drink's food delivery apps (engine/src/modules/places/
// README.md rule 36, through engine/scripts/apps-of.mjs with kind "delivery") into content/restaurants.json: the host's
// approved ids (answers.delivery) when present, even empty; else those found near the house (answers._deliveryFound);
// only where the launch desk's part restaurants/delivery is on (on in no country today). Made-up answers; the site folder
// is removed after.   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ON = { country: 'ES', launch: { countries: [{ country: 'ES', state: 'open' }], switches: [{ module: 'restaurants', part: 'delivery', country: 'ES', is_on: true }] } };
const FOUND = [{ id: 'justeat', name: 'Just Eat', link: 'https://www.just-eat.es/', src: { from: 'search', at: '2026-12-01' } }, { id: 'glovo', name: 'Glovo', link: 'https://glovoapp.com/', src: { from: 'search', at: '2026-12-01' } }];
let n = 0;
function generate(answers, launch = ON) {
  const src = mkdtempSync(join(tmpdir(), 'gen-dl-')), slug = `zz-test-delivery-${process.pid}-${++n}`, site = resolve(ROOT, 'sites', slug);
  try {
    mkdirSync(join(src, 'uploads'));
    writeFileSync(join(src, 'host.json'), JSON.stringify({ answers: { placeName: 'Test house', town: 'El Vendrell', languages: ['en', 'de'], favEat: [{ p: 'Bar Prova', c: 'Our bar.' }], ...answers } }));
    if (launch) writeFileSync(join(src, 'launch.json'), JSON.stringify(launch));
    const r = spawnSync('python3', ['engine/scripts/generate-site.py', src, '--slug', slug, '--lat', '41.2186', '--lng', '1.535'], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, (r.stderr || '').slice(-600));
    const f = join(site, 'content/restaurants.json');
    return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
  } finally { rmSync(site, { recursive: true, force: true }); rmSync(src, { recursive: true, force: true }); }
}

test('delivery: found ones by themselves, in the list\'s order, with their date; the file says what they are', () => {
  const R = generate({ _deliveryFound: FOUND });
  assert.deepEqual(R.delivery, [{ id: 'glovo', name: 'Glovo', link: 'https://glovoapp.com/', src: { from: 'search', at: '2026-12-01' } }, { id: 'justeat', name: 'Just Eat', link: 'https://www.just-eat.es/', src: { from: 'search', at: '2026-12-01' } }]);
  assert.match(R._doc, /delivery \(Eat and drink only/); assert.equal(R.items.length, 1);
});
test('delivery: the host\'s choice wins; an empty list means none', () => {
  assert.deepEqual(generate({ _deliveryFound: FOUND, delivery: ['ubereats'] }).delivery.map(a => a.id), ['ubereats']);
  const R = generate({ _deliveryFound: FOUND, delivery: [] }); assert.ok(!('delivery' in R)); assert.doesNotMatch(R._doc, /delivery \(Eat and drink/);
});
test('delivery: the part off (as today, no switch; or no country known), nothing written; no place of the host\'s, no file', () => {
  assert.ok(!('delivery' in generate({ _deliveryFound: FOUND, delivery: ['glovo'] }, { country: 'ES', launch: null })));
  assert.ok(!('delivery' in generate({ _deliveryFound: FOUND, delivery: ['glovo'] }, null)));
  assert.equal(generate({ _deliveryFound: FOUND, favEat: [] }), null);
});
