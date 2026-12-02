// "Finish my guide" (worker/finish-merge.mjs): the merge of the build (NEW) with the host's draft (HOST) against the first
// draft (BASE), on rows made by the real code paths: the generator and guide-to-row in a temporary site folder (as
// worker/test/generate-house-guide.test.mjs does), BASE in one language as worker/first-draft.mjs makes it, NEW in three
// with the research examples (worker/examples) and a fake translations file, as build() makes it. HOST is BASE changed by
// copies of the editor's own writes (onboarding-site/src/editor.js, named at each). No network, no database, no Claude.
//   node --test 'worker/test/*.test.mjs'
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, cpSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { merge, applyTranslations, rowToSite, finishMerge, aliasesOf, langsOf, same } from '../finish-merge.mjs';
import { repairSite } from '../../engine/scripts/host-text.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TMP = mkdtempSync(join(tmpdir(), 'finish-')), made = [];
const ENV = { ...process.env, STOPS_DIR: join(TMP, 'no-stops') }; delete ENV.STOPS_BASE;   // no stops file: none, and never the network
const realFetch = globalThis.fetch; globalThis.fetch = async u => { throw new Error('network used: ' + u); };
after(() => { globalThis.fetch = realFetch; for (const s of made) rmSync(resolve(ROOT, 'sites', s), { recursive: true, force: true }); rmSync(TMP, { recursive: true, force: true }); });

const S = 'es', L = ['es', 'en', 'fr'], LAT = '41.2186', LNG = '1.535';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAAABJRU5ErkJggg==';
const ANSWERS = {
  placeName: 'Casa Prova', town: 'El Vendrell', region: 'Catalunya', sourceLang: S, languages: L,
  welcome: 'Una casa tranquila cerca del mar.', tagline: 'Bienvenidos a Casa Prova', arrival: 'Aparca dentro de la puerta.',
  houseRules: 'No fumar dentro\nNada de fiestas', checkIn: '15:00', checkOut: '11:00', amenities: ['ac', 'bbq'],
  listingUrl: 'https://www.airbnb.com/rooms/123', ratingAvg: '4.9', ratingCount: '20',
  favEat: [{ p: 'can joan', c: '' }, { p: 'celler vell', c: '' }], rubbishMode: 'Shared containers in the street',
};
// What our directory names the two typed places at the build (worker/host-places.mjs writes it; the first draft has none).
const GEO = { 'can joan': { name: 'Restaurant Can Joan', gid: 'G-can-joan', lat: 41.22, lng: 1.54, km: 2, town: 'El Vendrell' },
  'celler vell': { name: 'El Celler Vell de Calafell', gid: 'G-celler', lat: 41.2, lng: 1.56, km: 4, town: 'Calafell' } };
let n = 0;
const run = async (cmd, args, o = {}) => {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', env: ENV, timeout: 120000, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 && !o.allowFail) throw new Error(`${cmd} ${args[0]} exited ${r.status}: ${(r.stderr || r.stdout || '').slice(-800)}`);
  return r;
};
const fakeTR = (texts, langs) => Object.fromEntries(texts.map(t => [t, Object.fromEntries(langs.map(l => [l, l === S ? t : `[${l}] ${t}`]))]));
// One guide as the worker makes it: src/ (host.json, an uploaded room photo, geocode.json), the generator (twice with the
// translations, as build() does), guide-to-row. Returns the row, the site's name (kept for finishMerge) and the job folder.
async function guide(answers, { research = false, translate = false, geo = null } = {}) {
  const slug = `zz-test-finish-${process.pid}-${++n}`, job = join(TMP, 'job-' + n), src = join(job, 'src'); made.push(slug);
  mkdirSync(join(src, 'uploads'), { recursive: true });
  writeFileSync(join(src, 'uploads/u0.json'), JSON.stringify({ kind: 'photo', room: 'Living room', label: 'Salón', dataUrl: PNG }));
  writeFileSync(join(src, 'host.json'), JSON.stringify({ answers }));
  if (geo) writeFileSync(join(src, 'geocode.json'), JSON.stringify(geo));
  const gen = ['engine/scripts/generate-site.py', src, '--slug', slug, '--lat', LAT, '--lng', LNG, '--src', S];
  if (research) { const rd = join(job, 'research'); mkdirSync(rd); for (const f of readdirSync(join(ROOT, 'worker/examples'))) cpSync(join(ROOT, 'worker/examples', f), join(rd, f)); gen.push('--research', rd); }
  await run('python3', gen);
  if (translate) {
    const need = JSON.parse(readFileSync(resolve(ROOT, 'sites', slug, 'docs/untranslated.json'), 'utf8'));
    writeFileSync(join(job, 'translations.json'), JSON.stringify(fakeTR(need, L)));
    await run('python3', [...gen, '--translations', join(job, 'translations.json')]);
  }
  const row = JSON.parse((await run('node', ['engine/scripts/guide-to-row.mjs', slug, 'https://storage.example/guide-assets/g1/'])).stdout);
  row.content.site.slug = 'casa-prova'; row.content.site.storageKey = 'casa-prova';
  return { row, slug, job };
}
const C = x => JSON.parse(JSON.stringify(x));
// The editor's own writes (onboarding-site/src/editor.js), copied.
const edText = (o, val, lang = S) => { const shown = o[lang] != null ? o[lang] : o.en ?? ''; for (const l of Object.keys(o)) if (l !== lang && (o[l] === shown || o[l] === '')) o[l] = val; o[lang] = val; };   // edEdit, kind i18n
const L6 = (c, x) => Object.fromEntries(c.site.languages.map(l => [l, x]));   // L6: the same words in every language of the draft

// BASE (the first draft: one language, no research, no translation, no Google) and NEW (the build), made once.
const FX = {};
async function fixtures() {
  if (FX.base) return FX;
  FX.base = (await guide({ ...ANSWERS, languages: [S] })).row;   // first-draft.mjs: A.languages = [srcLang]
  // The answers the build reads: what the editor's first-draft handlers wrote back (fdKnownInput: localTips; fdReviewsSet: modules.reviews).
  FX.answers = { ...ANSWERS, localTips: 'El horno del pueblo abre a las siete', modules: { reviews: true } };
  const g = await guide(FX.answers, { research: true, translate: true, geo: GEO });
  Object.assign(FX, { fresh: g.row, slug: g.slug, job: g.job });
  return FX;
}
// A fresh copy of NEW's site folder for one finishMerge (it writes into it).
function newSite() { const slug = `zz-test-finish-${process.pid}-${++n}`; made.push(slug); cpSync(resolve(ROOT, 'sites', FX.slug), resolve(ROOT, 'sites', slug), { recursive: true }); return slug; }
const deps = (slug, more = {}) => ({ siteDir: resolve(ROOT, 'sites', slug), job: FX.job, tmp: slug, slug: 'casa-prova', assetBase: 'https://storage.example/guide-assets/g1/', run, repairSite,
  translate: async (texts, langs) => fakeTR(texts, langs), ...more });
const FD = (host, draft = true) => ({ id: 'g1', S, L, base: { content: FX.base.content, theme: FX.base.theme }, host, draft: draft ? host : null, answers: FX.answers });

// HOST: the first draft as the host left it.
function hostEdits() {
  const c = C(FX.base.content), th = C(FX.base.theme), F = c.files;
  edText(F['house-page'].description, 'Una casa muy tranquila, a cinco minutos andando del mar.');   // a text the build also has (translated)
  const joan = F.restaurants.items.find(x => x.id === 'can-joan'); joan.description = {}; edText(joan.description, 'El mejor arroz del pueblo.');
  F.restaurants.items = F.restaurants.items.filter(x => x.id !== 'celler-vell');   // the host deleted one
  const rules = F.message.blocks.find(b => b.id === 'rules'); edText(rules.items[0], 'No fumar dentro de casa');   // one line of a list kept whole
  // fdKnownInput: Local tips typed, the part made as the build makes it (its title in the maker's words until Finish)
  const at = F.message.blocks.findIndex(b => b.id === 'rules' || b.id === 'checkout');
  F.message.blocks.splice(at, 0, { id: 'tips', icon: 'home', tone: 'green', title: { es: 'Consejos locales' }, items: [L6(c, 'El horno del pueblo abre a las siete')] });
  c.site.name = 'Casa Prova del Mar';   // edEdit, plain
  // fdReviewsSet(true): the switch and the file as the build writes it
  c.site.modules = { ...c.site.modules, reviews: true };
  F.reviews = { _doc: 'Ratings and reviews. Live from the listing, never curated by hand. rating and count: a snapshot from onboarding. quotes: the listing latest reviews as they are, [{name, date: YYYY-MM, text, lang}]. updated: YYYY-MM-DD last read, or null.', mode: 'live', rating: 4.9, count: 20, source: 'Airbnb', url: 'https://www.airbnb.com/rooms/123', quotes: [], updated: null };
  return { content: c, theme: th };
}

test('merge(x, x, n) is exactly n, for the real rows; a first draft with no draft is the build', async () => {
  await fixtures();
  const B = { content: FX.base.content, theme: FX.base.theme }, Nw = { content: FX.fresh.content, theme: FX.fresh.theme };
  // the rows are what they should be: the first draft in one language with typed places unnamed, the build with research
  assert.deepEqual(B.content.site.languages, [S]); assert.deepEqual(Nw.content.site.languages, L);
  assert.deepEqual(B.content.files.restaurants.items.map(x => x.id), ['can-joan', 'celler-vell']);
  assert.deepEqual(Nw.content.files.restaurants.items.map(x => x.id), ['restaurant-can-joan', 'el-celler-vell-de-calafell']);
  assert.ok(Nw.content.files.markets.markets.length && Nw.content.files.events.items.length && !B.content.files.markets);
  const r = merge(B, C(B), Nw, { sourceLang: S, langs: L });
  assert.deepStrictEqual(r.content, Nw.content); assert.deepStrictEqual(r.theme, Nw.theme);
  assert.deepEqual(r.translate, []); assert.deepEqual(r.notes, []);
  // and the same through finishMerge, with the real check: the row is the build's own
  const slug = newSite(), out = await finishMerge(FD(B, false), FX.fresh, deps(slug));
  assert.deepStrictEqual(out.content, Nw.content); assert.deepStrictEqual(out.theme, Nw.theme);
});

test('the host\'s edits are kept, the build brings the rest, the changed texts are translated, and the merged guide passes the real check', async () => {
  await fixtures();
  const H = hostEdits(), slug = newSite(), asked = [];
  const out = await finishMerge(FD(H), FX.fresh, deps(slug, { translate: async (texts, langs, src) => { asked.push({ texts, langs, src }); return fakeTR(texts, langs); } }));
  const F = out.content.files, NF = FX.fresh.content.files;
  assert.deepEqual(out.content.site.languages, L); assert.equal(out.content.site.name, 'Casa Prova del Mar');
  assert.equal(out.content.site.slug, 'casa-prova'); assert.equal(out.content.assetBase, 'https://storage.example/guide-assets/g1/');
  // a text the build had translated from the old words: the new words, translated, never the old translation (risk 2)
  assert.deepEqual(F['house-page'].description, { es: 'Una casa muy tranquila, a cinco minutos andando del mar.', en: '[en] Una casa muy tranquila, a cinco minutos andando del mar.', fr: '[fr] Una casa muy tranquila, a cinco minutos andando del mar.' });
  // a typed place our directory names at the build (another id): one entry, with the host's words and the build's facts (risk 1)
  assert.equal(F.restaurants.items.length, 1, JSON.stringify(F.restaurants.items.map(x => x.id)));
  const joan = F.restaurants.items[0];
  assert.equal(joan.id, 'restaurant-can-joan'); assert.equal(joan.gid, 'G-can-joan'); assert.equal(joan.nomap, undefined); assert.equal(joan.lat, 41.22);
  assert.deepEqual(joan.description, { es: 'El mejor arroz del pueblo.', en: '[en] El mejor arroz del pueblo.', fr: '[fr] El mejor arroz del pueblo.' });
  // the deleted one stays out, though the build names it otherwise
  assert.ok(!F.restaurants.items.some(x => /celler/.test(x.id)));
  // a list kept whole: the changed line translated, the other one from the build's own translations
  const rules = F.message.blocks.find(b => b.id === 'rules');
  assert.deepEqual(rules.items.map(x => x.en), ['[en] No fumar dentro de casa', '[en] Nada de fiestas']);
  // a part both made (Local tips): the same title in both (the generator's own words, engine/scripts/generator-words.json,
  // 2 Dec 2026), so the build's, in every language, with nothing to translate; its line the build's translation
  const tips = F.message.blocks.find(b => b.id === 'tips');
  assert.deepEqual(tips.title, { es: 'Consejos locales', en: 'Local tips', fr: 'Conseils locaux' });
  assert.deepEqual(tips.items, [{ es: 'El horno del pueblo abre a las siete', en: '[en] El horno del pueblo abre a las siete', fr: '[fr] El horno del pueblo abre a las siete' }]);
  assert.deepEqual(F.message.blocks.map(b => b.id), NF.message.blocks.map(b => b.id), 'the parts in their order, none twice');
  // what the host did not touch is the build's: the researched markets, events and contacts, the translated titles
  for (const f of ['markets', 'events', 'emergency', 'transport', 'garbage', 'sections']) assert.deepStrictEqual(F[f], NF[f], f);
  assert.deepStrictEqual(F.reviews, NF.reviews);
  assert.deepStrictEqual(F.message.blocks.find(b => b.id === 'living'), NF.message.blocks.find(b => b.id === 'living'));
  assert.deepStrictEqual(out.theme, FX.fresh.theme, 'the look untouched by the host: the build\'s');
  for (const l of L) assert.equal(out.content.i18n[l].appName, FX.fresh.content.i18n[l].appName);
  // only the changed texts were asked, once each, into the other languages
  assert.equal(asked.length, 1); assert.deepEqual(asked[0].langs.sort(), ['en', 'fr']); assert.equal(asked[0].src, S);
  assert.deepEqual(asked[0].texts.sort(), ['El mejor arroz del pueblo.', 'No fumar dentro de casa', 'Una casa muy tranquila, a cinco minutos andando del mar.']);
  assert.ok(!JSON.stringify(out).includes('_fd'));
});

test('a changed text whose translation does not come back fails the Finish: none, partly, the translator down (risks 2 and 8)', async () => {
  await fixtures();
  for (const translate of [null, async (texts, langs) => { const m = fakeTR(texts, langs); delete m[texts[0]]; return m; }, async () => { throw new Error('the day\'s budget is spent'); }]) {
    const slug = newSite();
    await assert.rejects(finishMerge(FD(hostEdits()), FX.fresh, deps(slug, { translate })), /translat|budget/);
    // nothing was written back for the scripts: the build's own site folder is as it was
    assert.deepEqual(JSON.parse(readFileSync(resolve(ROOT, 'sites', slug, 'content/restaurants.json'), 'utf8')).items.map(x => x.id), NF().restaurants.items.map(x => x.id));
  }
  // a guide in its source language only needs no translation at all
  const one = merge({ content: FX.base.content, theme: FX.base.theme }, hostEdits(), { content: FX.fresh.content, theme: FX.fresh.theme }, { sourceLang: S, langs: [S] });
  assert.deepEqual(one.translate, []); assert.deepEqual(one.content.site.languages, [S]);
});
const NF = () => FX.fresh.content.files;

test('the text rule: unchanged takes the build\'s, a stale language goes, a language the host wrote stays', () => {
  const site = { name: 'x', languages: ['es'] };
  const B = { content: { site, files: { f: { a: { es: 'viejo', en: 'old' }, b: { es: 'igual' }, c: { es: 'igual', en: 'same' } } } }, theme: {} };
  const Hc = C(B); Hc.content.files.f.a.es = 'nuevo';                     // edEdit with en different: en keeps the old words (stale)
  Hc.content.files.f.c.en = 'the very same';                              // the host wrote English themselves
  const Nn = { content: { site: { ...site, languages: ['es', 'en'] }, files: { f: { a: { es: 'viejo', en: 'old (build)' }, b: { es: 'igual', en: 'same (build)' }, c: { es: 'igual', en: 'same (build)' } } } }, theme: {} };
  const r = merge(B, Hc, Nn, { sourceLang: 'es', langs: ['es', 'en'], tr: { nuevo: { en: 'new' } } });
  assert.deepEqual(r.content.files.f.a, { es: 'nuevo', en: 'new' });     // from the translations the build asked, never 'old'
  assert.deepEqual(r.content.files.f.b, { es: 'igual', en: 'same (build)' });
  assert.deepEqual(r.content.files.f.c, { es: 'igual', en: 'the very same' });
  const r2 = merge(B, Hc, Nn, { sourceLang: 'es', langs: ['es', 'en'] });
  assert.deepEqual(r2.content.files.f.a, { es: 'nuevo', en: 'nuevo' });  // the source words stand in until translated
  assert.deepEqual(r2.translate.map(t => [t.path, t.text, t.langs]), [['files/f/a', 'nuevo', ['en']]]);
  const res = applyTranslations(r2, r2.translate, { nuevo: { en: 'new' } });
  assert.deepEqual(res, { filled: 1, missing: [] }); assert.equal(r2.content.files.f.a.en, 'new');
  // a copy of the source in the build (the generator's untranslated text) is never taken as a translation
  const r3 = merge(B, Hc, { content: { ...Nn.content, files: { f: { ...Nn.content.files.f, z: { es: 'nuevo', en: 'nuevo' } } } }, theme: {} }, { sourceLang: 'es', langs: ['es', 'en'], untranslated: ['nuevo'] });
  assert.deepEqual(r3.translate.map(t => t.text), ['nuevo']);
});

test('lists by id: removed stays out, added comes in at the build\'s place, both added are one; the look moves as one group', () => {
  const T = s => ({ es: s });
  const site = { name: 'x', languages: ['es'], theme: { world: 'sea' }, modules: {} };
  const it = (id, x = {}) => ({ id, name: T(id), ...x });
  const B = { content: { site, files: { house: { name: 'C', cover: 'photo', photo: 'house.jpg' }, markets: { categories: ['street'], markets: [] }, todo: { items: [it('a'), it('b'), it('c')] } } }, theme: { world: 'sea', css: '' } };
  const H = C(B); H.content.files.todo.items = [it('c'), it('a', { description: T('mine') }), it('h')];   // reordered, b removed, h added
  H.content.files.markets.markets = [{ id: 'm1', category: 'flea', name: T('m1'), gid: 'G1' }];        // a market kept from Find more
  const N = { content: { site: { ...site, theme: { world: 'night' } }, files: { house: { name: 'C', cover: 'photo', photo: 'house.jpg' },
    markets: { categories: ['street', 'covered'], markets: [{ id: 'mm', category: 'street', name: T('mm'), gid: 'G1' }, { id: 'm2', category: 'covered', name: T('m2') }] },
    todo: { items: [it('a'), it('n1'), it('b'), it('c'), it('n2')] } } }, theme: { world: 'night', css: '' } };
  const r = merge(B, H, N, { sourceLang: 'es', langs: ['es'] });
  assert.deepEqual(r.content.files.todo.items.map(x => x.id), ['c', 'n2', 'a', 'n1', 'h']);
  assert.deepEqual(r.content.files.todo.items.find(x => x.id === 'a').description, T('mine'));   // n2 after c, its nearest earlier one in the build's order (the frame's rule 8)
  assert.deepEqual(r.content.files.markets.markets.map(x => x.id), ['m1', 'm2'], 'the same market by its Google id is one');
  assert.deepEqual(r.content.files.markets.categories, ['covered', 'flea']);
  assert.equal(r.content.site.theme.world, 'night'); assert.equal(r.theme.world, 'night');   // look untouched: the build's
  const H2 = C(H); H2.theme.world = 'stone'; H2.content.site.theme.world = 'stone';
  const r2 = merge(B, H2, N, { sourceLang: 'es', langs: ['es'] });
  assert.equal(r2.content.site.theme.world, 'stone'); assert.equal(r2.theme.world, 'stone');   // changed: the host's, whole
  assert.deepEqual(langsOf(['de', 'es', 'xx'], 'es'), ['es', 'de']); assert.deepEqual(langsOf([], 'fr'), ['fr', 'en', 'es', 'ca', 'de', 'nl']);
  assert.deepEqual(aliasesOf({ favEat: [{ p: 'can joan' }, { p: 'gid:x' }], favDo: 'castell, platja' }, GEO), { restaurants: { 'restaurant-can-joan': 'can-joan' } });
});

test('Home\'s arrangement: the host\'s, with what the guide no longer has left out; the merged folder passes the real check', async () => {
  await fixtures();
  const H = hostEdits();
  H.content.files.home = { house: [{ kind: 'section', id: 'message' }], area: [{ kind: 'section', id: 'no-such-section' }, { kind: 'map', size: 'wide' }] };
  const slug = newSite(), notes = [];
  const out = await finishMerge(FD(H), FX.fresh, deps(slug, { log: (...a) => notes.push(a.join(' ')) }));
  assert.deepEqual(out.content.files.home.area.map(p => p.id || p.kind), ['map']); assert.deepEqual(out.content.files.home.house, [{ kind: 'section', id: 'message' }]);
  assert.ok(notes.some(l => /no-such-section/.test(l)), notes.join('\n'));
  // rowToSite: the folder holds exactly the merged files (a file the merge dropped is gone), and the build's onboarding
  const M = merge({ content: FX.base.content, theme: FX.base.theme }, H, { content: FX.fresh.content, theme: FX.fresh.theme }, { sourceLang: S, langs: L });
  delete M.content.files.reviews; const s2 = newSite(), dir = resolve(ROOT, 'sites', s2);
  rowToSite(dir, M.content, M.theme);
  assert.deepEqual(readdirSync(join(dir, 'content')).sort(), Object.keys(M.content.files).map(f => f + '.json').sort());
  assert.ok(JSON.parse(readFileSync(join(dir, 'site.json'), 'utf8')).onboarding); assert.ok(existsSync(join(dir, 'private/wifi.json')) === !!M.content.private.wifi);
  assert.equal((await run('node', ['engine/scripts/run.js', 'check', s2, '--host'], { allowFail: true })).status, 0);
  // the check is the real one: the host's arrangement without the pruning is refused
  const bad = C(M.content); bad.files.home = H.content.files.home; rowToSite(dir, bad, M.theme);
  assert.notEqual((await run('node', ['engine/scripts/run.js', 'check', s2, '--host'], { allowFail: true })).status, 0);
  rowToSite(dir, M.content, M.theme);
  assert.ok(same(JSON.parse((await run('node', ['engine/scripts/guide-to-row.mjs', s2, M.content.assetBase])).stdout).content.files, M.content.files));
});
