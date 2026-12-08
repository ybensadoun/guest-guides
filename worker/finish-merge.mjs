// "Finish my guide" on a first draft (2 Dec 2026, worker/first-draft.mjs, the plan's steps 1 to 5): the build runs as for
// any guide (research, generator, translation, checks), then its result (NEW) is merged with what the host made of the
// first draft (HOST: the row's draft, else its content) against the first draft itself (BASE: the row's content), so the
// host's edits are kept and everything the host did not touch comes from the build. The worker calls finishOf, finishMerge
// and finishSave from build(); this file never imports the worker, every dependency is passed in.
//   merge(base, host, fresh, opts)        pure: { content, theme, translate: [{ path, text, langs, set }], notes }
//   applyTranslations(merged, list, map)  the translations of the changed texts into the merged copy: { filled, missing }
//   rowToSite(siteDir, content, theme)    a merged row written back as a site folder (for the content check and guide-to-row)
//   finishOf(g, A, deps)                  null for every guide that is not a first draft (no request at all without _fd)
//   finishMerge(FD, row, deps)            merge, translate, write, repair, check, row: { content, theme }
//   finishSave(FD, body, deps)            the one write: only while still generating, the draft as it was merged, no _fd
// The rules (who decided each and when) are in worker/README.md, "Finish my guide".
import { readFileSync, writeFileSync, existsSync, readdirSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { check as checkHome } from '../engine/src/modules/frame.js';
import { OFFERS } from '../engine/src/modules/offers.js';

export const LANGS = ['en', 'es', 'fr', 'ca', 'de', 'nl'];
export const FINISH_FAILED = 'Your guide could not be finished just now. Your changes are kept.';
// The editor's step The look (onboarding-site/src/editor.js, its paths): these move together, from the host when they
// changed any of them, else from the build. Never split: the world, the paper and the icons mirror each other.
export const LOOK = ['theme', 'content/site/theme', 'content/site/logo', 'content/site/icons', 'content/files/house/cover', 'content/files/house/photo'];
// Lists whose entries are told apart by their id (then a Google id, then a plain name); every other list is taken whole.
const ID_LISTS = new Set(['restaurants/items', 'restaurants/unnamed', 'restaurants/delivery', 'nightlife/items', 'nightlife/unnamed', 'todo/items', 'todo/unnamed',
  'markets/markets', 'events/items', 'emergency/groups', 'emergency/groups/*/items', 'transport/stations', 'transport/taxis', 'transport/apps',
  'garbage/fractions', 'garbage/items', 'message/blocks', 'quick/items', 'sections/sections'].map(p => 'files/' + p));
const PLACE_LISTS = new Set(['restaurants', 'nightlife', 'todo']);
const PLACES_OF = { restaurants: 'favEat', nightlife: 'favNight', todo: 'favDo' };

const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
export const isText = x => isObj(x) && Object.keys(x).length > 0 && Object.keys(x).every(k => LANGS.includes(k)) && Object.values(x).every(v => typeof v === 'string');
const canon = x => Array.isArray(x) ? x.map(canon) : isObj(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, canon(x[k])])) : x;
export const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
const full = s => typeof s === 'string' && s.trim() !== '';
// The generator's plain() and its id of a place (engine/scripts/generate-site.py host_items), for the join below.
export const plain = x => String(x || '').toLowerCase().normalize('NFD').replace(/[^\x00-\x7f]/g, '').replace(/[^a-z0-9]+/g, '');
export const genId = nm => String(nm || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'place';
const getPath = (o, p) => p.split('/').reduce((a, k) => a == null ? undefined : a[k], o);
function setPath(o, p, v) {
  const ks = p.split('/'); let a = o;
  for (const k of ks.slice(0, -1)) { if (!isObj(a[k])) { if (v === undefined) return; a[k] = {}; } a = a[k]; }
  if (v === undefined) delete a[ks[ks.length - 1]]; else a[ks[ks.length - 1]] = clone(v);
}

// The guide's languages: the source first, then the others the engine has, each once; none at all: the six (the generator's rule).
export function langsOf(list, S) {
  const l = [...new Set((Array.isArray(list) ? list : []).filter(x => LANGS.includes(x)))];
  return l.length ? [S, ...l.filter(x => x !== S)] : [S, ...LANGS.filter(x => x !== S)];
}

/* ---------- The merge ---------- */
// base, host, fresh: { content, theme }. opts: sourceLang (S), langs (L), tr (the build's translations.json, source text to
// languages), untranslated (the generator's docs/untranslated.json: a text there is a copy in the other languages, never a
// translation), alias ({ restaurants: { <the build's id>: <the first draft's id> }, ... }: a typed place named by our
// directory at the build). The general rule, m(b, h, n), undefined meaning absent:
//  1. h the same as b: n (absent if n is absent). So merge(x, x, n) is exactly n.
//  2. b present, h absent: the host removed it, it stays out.
//  3. b absent, h present, n absent: the host added it: h.
//  4. b absent, h and n present (both added): objects by the union of their keys, lists by id, a scalar n when equal else h.
//  5. b and h present, h changed: objects key by key, lists by id or h whole, a scalar h; n absent: h (the build no longer
//     makes it, the host's work is kept).
// A text (an object whose keys are all languages) is never compared as a scalar: see textOf.
export function merge(base, host, fresh, opts = {}) {
  const S = LANGS.includes(opts.sourceLang) ? opts.sourceLang : 'en', L = langsOf(opts.langs, S);
  if (same(base, host)) return { content: clone(fresh.content), theme: clone(fresh.theme), translate: [], notes: [] };
  const notes = [], translate = [], tr = opts.tr || {}, untr = new Set(opts.untranslated || []), alias = opts.alias || {};
  // The build's translations, by their source words: the translations.json it asked for, then every text of the build
  // whose other languages are real translations (not the generator's copies of the source).
  const mem = new Map();
  for (const [k, v] of Object.entries(tr)) if (isObj(v)) mem.set(k, v);
  const walkMem = x => { if (Array.isArray(x)) x.forEach(walkMem); else if (isText(x)) { if (full(x[S]) && !untr.has(x[S]) && !mem.has(x[S])) mem.set(x[S], x); } else if (isObj(x)) Object.values(x).forEach(walkMem); };
  walkMem(fresh.content && fresh.content.files); walkMem(i18nTexts(fresh.content && fresh.content.i18n));
  const ctx = { S, L, mem, translate, notes, alias };
  const hc = host.content || {}, bc = base.content || {}, nc = fresh.content || {};
  const content = {};
  for (const k of new Set([...Object.keys(bc), ...Object.keys(hc), ...Object.keys(nc)])) {
    if (k === 'i18n') continue;
    if (k === 'assetBase') { if (nc.assetBase !== undefined) content.assetBase = nc.assetBase; continue; }
    const v = m(bc[k], hc[k], nc[k], [k], ctx); if (v !== undefined) content[k] = v;
  }
  // The guide's own strings (appName, houseName, brandSub, welcome, the listing's words): per key, as a text across languages.
  const ti = m(i18nTexts(bc.i18n), i18nTexts(hc.i18n), i18nTexts(nc.i18n), ['i18n'], ctx) || {};
  content.i18n = Object.fromEntries(L.map(l => [l, Object.fromEntries(Object.entries(ti).filter(([, t]) => isObj(t)).map(([k, t]) => [k, t[l] ?? t[S] ?? Object.values(t)[0]]))]));
  for (const t of translate) if (t.i18n) { const k = t.i18n, own = t.set; t.set = (l, v) => { own(l, v); (content.i18n[l] = content.i18n[l] || {})[k] = v; }; }
  const files = content.files = isObj(content.files) ? content.files : {};
  // The look as one group.
  const W = { content, theme: m(base.theme, host.theme, fresh.theme, ['theme'], ctx) };
  const lookHost = LOOK.some(p => !same(getPath(host, p), getPath(base, p)));
  for (const p of LOOK) setPath(W, p, getPath(lookHost ? host : fresh, p));
  // The languages, the build's asset address.
  if (isObj(content.site)) content.site.languages = L;
  // Home's arrangement: the host's when they made one (the build never writes one), then placements the guide no longer
  // has are left out, by the frame's own check, since the content check refuses them.
  if (hc.files && hc.files.home !== undefined) files.home = clone(hc.files.home); else if (nc.files && nc.files.home !== undefined) files.home = clone(nc.files.home); else delete files.home;
  if (files.home) pruneHome(content, notes);
  // Markets: the categories of the merged markets, the build's order first.
  const mk = files.markets;
  if (isObj(mk) && Array.isArray(mk.markets) && !same((hc.files || {}).markets, (bc.files || {}).markets)) {
    const used = new Set(mk.markets.map(x => x && x.category).filter(Boolean));
    mk.categories = [...new Set([...(((nc.files || {}).markets || {}).categories || []), ...((((hc.files || {}).markets) || {}).categories || []), ...used])].filter(c => used.has(c));
  }
  // Every text in every language of the guide (never an empty text: the generator's own rule), until translated.
  const fill = x => { if (Array.isArray(x)) x.forEach(fill); else if (isText(x)) { const s = x[S] ?? x.en ?? Object.values(x)[0]; for (const l of L) if (typeof x[l] !== 'string') x[l] = s; } else if (isObj(x)) Object.values(x).forEach(fill); };
  fill(files);
  // A photo's file name is the generator's count within its kind of room: a listing photo that failed once shifts the names
  // after it, so a host's own list of photos may point at other pictures (the plan's risk 7). Said, not changed.
  const pics = c => [...new Set(JSON.stringify((c || {}).files || {}).match(/guide\/[\w./-]+\.jpg/g) || [])].sort();
  if (!same(pics(bc), pics(nc)) && !same(pics(hc), pics(bc))) notes.push('photos: the first draft and the build name their photos differently, and the host changed photo lists: look at the house page and the house guide');
  return { content, theme: W.theme, translate, notes };
}

// {lang: {key: words}} as {key: {lang: words}} (strings only, as the generator writes them).
function i18nTexts(i) {
  if (!isObj(i)) return undefined;
  const out = {};
  for (const [l, o] of Object.entries(i)) if (LANGS.includes(l) && isObj(o)) for (const [k, v] of Object.entries(o)) if (typeof v === 'string') (out[k] = out[k] || {})[l] = v;
  return out;
}

const shape = path => path.map(k => typeof k === 'number' ? '*' : k).join('/');
function m(b, h, n, path, ctx) {
  const bU = b === undefined, hU = h === undefined, nU = n === undefined;
  if (!bU && !hU && same(b, h)) return clone(n);                       // 1
  if (hU) return bU ? clone(n) : undefined;                             // 1 (all absent but n), 2
  if (isText(h) || (isText(b) && isText(n))) return isText(h) ? textOf(isText(b) ? b : undefined, h, isText(n) ? n : undefined, path, ctx) : clone(h);
  if (nU) return withTexts(b, h, path, ctx);                            // 3, and 5 when the build no longer makes it
  if (Array.isArray(h) && Array.isArray(n) && (bU || Array.isArray(b))) {
    if (ID_LISTS.has(shape(path)) && identified(h) && identified(n) && (bU || identified(b))) return mergeList(bU ? [] : b, h, n, path, ctx);
    return withTexts(b, h, path, ctx);                                  // any other list: the host's, whole
  }
  if (isObj(h) && isObj(n) && (bU || isObj(b))) {                       // 4 and 5: key by key
    const out = {}, bo = bU ? {} : b;
    for (const k of new Set([...Object.keys(bo), ...Object.keys(h), ...Object.keys(n)])) {
      const v = m(bU ? undefined : bo[k], h[k], n[k], [...path, k], ctx); if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (bU && same(h, n)) return clone(n);                                // 4, a scalar both made the same
  return withTexts(b, h, path, ctx);                                    // a scalar or a change of shape: the host's
}
// The host's value as it is, each text in it through the text rule (against the first draft's at the same place).
function withTexts(b, h, path, ctx) {
  if (isText(h)) return textOf(isText(b) ? b : undefined, h, undefined, path, ctx);
  if (Array.isArray(h)) return h.map((x, i) => withTexts(Array.isArray(b) ? b[i] : undefined, x, [...path, i], ctx));
  if (isObj(h)) return Object.fromEntries(Object.entries(h).map(([k, v]) => [k, withTexts(isObj(b) ? b[k] : undefined, v, [...path, k], ctx)]));
  return clone(h);
}
// A text. The host did not change its source words: the build's (with any language the host wrote themselves). Changed or
// added: the host's source words, and in each other language the host's own words where they wrote some, else the build's
// translation of exactly those words, else it is listed to translate (the source words stand in until then). A language
// that only kept the first draft's words while the source changed is stale and goes.
function textOf(b, h, n, path, ctx) {
  const { S, L } = ctx, src = typeof h[S] === 'string' ? h[S] : (h.en ?? Object.values(h).find(full) ?? '');
  const typed = l => full(h[l]) && h[l] !== h[S] && !(b && b[l] === h[l]);
  if (b && n && h[S] === b[S]) {
    const out = clone(n);
    for (const l of L) if (l !== S && typed(l)) out[l] = h[l];
    return out;
  }
  const out = { [S]: src }, mem = ctx.mem.get(src), need = [];
  for (const l of L) {
    if (l === S) continue;
    if (typed(l)) out[l] = h[l];
    else if (!full(src)) out[l] = src;
    else if (mem && full(mem[l])) out[l] = mem[l];
    else { out[l] = src; need.push(l); }
  }
  if (need.length) ctx.translate.push({ path: path.join('/'), text: src, langs: need, set: (l, v) => { out[l] = v; }, ...(path[0] === 'i18n' ? { i18n: path[1] } : {}) });
  return out;
}

// A list whose entries have an identity: each entry is matched across the three by id, then Google id, then plain name.
const nameOf = x => x && (x.name_local || (isObj(x.name) ? (x.name.en ?? Object.values(x.name)[0]) : x.name) || (isObj(x.title) ? Object.values(x.title)[0] : ''));
const hasId = x => isObj(x) && (x.id != null || x.gid != null || !!plain(nameOf(x)));
const identified = a => a.every(hasId);
function mergeList(B, H, N, path, ctx) {
  const file = path[1], al = PLACE_LISTS.has(file) ? ctx.alias[file] || {} : {};
  const idN = x => x.id != null ? (al[x.id] ?? x.id) : undefined;
  const match = (a, list, used, idf = x => x.id) => {
    let i = a.id != null ? list.findIndex((x, j) => !used.has(j) && idf(x) != null && String(idf(x)) === String(a.id)) : -1;
    if (i < 0 && a.gid != null) i = list.findIndex((x, j) => !used.has(j) && x.gid != null && String(x.gid) === String(a.gid));
    if (i < 0 && a.id == null && a.gid == null) i = list.findIndex((x, j) => !used.has(j) && x.id == null && x.gid == null && plain(nameOf(x)) === plain(nameOf(a)));
    return i;
  };
  const dedupe = (list, side) => { const seen = new Set(), out = [];
    for (const x of list) { const k = x.id != null ? 'id:' + x.id : x.gid != null ? 'gid:' + x.gid : 'name:' + plain(nameOf(x));
      if (seen.has(k)) { ctx.notes.push(`${path.join('/')}: ${side} lists ${k} twice, the first kept`); continue; } seen.add(k); out.push(x); }
    return out; };
  H = dedupe(H, 'the host'); N = dedupe(N, 'the build');
  const usedB = new Set(), usedN = new Set(), pairs = H.map(h => { const bi = match(h, B, usedB); if (bi >= 0) usedB.add(bi); const ni = match(h, N, usedN, idN); if (ni >= 0) usedN.add(ni); return { h, bi, ni }; });
  // A place the host typed has no pin in the first draft and the build's name for it (our directory's), so another id: the
  // generator's own twin rule (one plain name inside the other, five letters at least) joins the two.
  if (PLACE_LISTS.has(file)) for (const p of pairs) {
    if (p.ni >= 0 || p.bi < 0 || B[p.bi].gid != null) continue;
    const k = plain(nameOf(B[p.bi])); if (k.length < 5) continue;
    const ni = N.findIndex((x, j) => !usedN.has(j) && match(x, B, new Set(), y => y.id) < 0 && (k.includes(plain(nameOf(x))) || plain(nameOf(x)).includes(k)) && plain(nameOf(x)).length >= 5);
    if (ni >= 0) { usedN.add(ni); p.ni = ni; }
  }
  const out = [];   // { v, ni }
  for (const [i, { h, bi, ni }] of pairs.entries()) {
    const b = bi >= 0 ? B[bi] : undefined, n = ni >= 0 ? N[ni] : undefined, at = [...path, i];
    if (b && !n && same(h, b)) continue;                                 // the build no longer has it and the host did not touch it
    const v = m(b, h, n, at, ctx); if (v !== undefined) out.push({ v, ni });
  }
  // The build's entries the host never had: in, where the build puts them (after the nearest earlier one of the build that is
  // in the list, else before the nearest later one, else at the end). One the first draft had and the host removed: out.
  // A typed place the host removed, which the build names otherwise, stays out by the same twin rule (one build entry each).
  const gone = PLACE_LISTS.has(file) ? B.map((x, j) => j).filter(j => !usedB.has(j) && B[j].gid == null && plain(nameOf(B[j])).length >= 5
    && match(B[j], N, new Set(), idN) < 0) : [];
  const twinGone = n => { const k = plain(nameOf(n)); if (k.length < 5) return false;
    const j = gone.findIndex(g => { const b = plain(nameOf(B[g])); return b.includes(k) || k.includes(b); }); if (j < 0) return false; gone.splice(j, 1); return true; };
  N.forEach((n, ni) => {
    if (usedN.has(ni) || match(n, B, new Set(), y => y.id) >= 0 || (idN(n) !== n.id && B.some(x => x.id === idN(n))) || twinGone(n)) return;
    const v = clone(n), before = out.map(o => o.ni).reduce((best, x, k) => x >= 0 && x < ni && (best < 0 || x > out[best].ni) ? k : best, -1);
    if (before >= 0) { out.splice(before + 1, 0, { v, ni }); return; }
    const after = out.findIndex(o => o.ni > ni);
    if (after >= 0) out.splice(after, 0, { v, ni }); else out.push({ v, ni });
  });
  return out.map(o => o.v);
}

// Home's placements the merged guide still has, checked one by one with the frame's own rule (as engine/scripts/check-content.js does).
function pruneHome(content, notes) {
  const site = content.site || {}, F = content.files || {}, on = id => ((site.modules || {})[id]) !== false;
  const nMarkets = on('markets') && F.markets ? (F.markets.markets || []).length : 0;
  const secs = ((F.sections || {}).sections || []).filter(s => on(s.id) && !(s.id === 'markets' && !nMarkets));
  const tr = secs.find(s => s.kind === 'transport' && s.status === 'live'), trTile = tr && F[tr.file || tr.id] && F[tr.file || tr.id].tile;
  const quick = on('quick') && F.quick ? F.quick.items || [] : [];
  const guide = { sections: secs.map(({ id, kind, group, status }) => ({ id, kind, group, status })), map: on('map'), transportCard: trTile ? tr.id : null, offers: OFFERS,
    highlights: [...quick.map(q => ({ id: q.id, wide: !!q.wide })), ...(trTile ? [{ id: tr.id, wide: !!trTile.wide }] : [])] };
  const H = F.home; if (!isObj(H)) return;
  const kept = { ...H, house: [], area: [] };
  for (const g of ['house', 'area']) for (const p of Array.isArray(H[g]) ? H[g] : []) {
    const before = checkHome(kept, guide).length; kept[g].push(p);
    if (checkHome(kept, guide).length > before) { kept[g].pop(); notes.push(`home: ${p && p.kind} "${p && (p.id || '')}" left out, the guide no longer has it`); }
  }
  F.home = kept;
}

// The translations of the listed texts, into the merged copy: only the languages each one waits for. missing: what did not come back.
export function applyTranslations(merged, list, map) {
  let filled = 0; const missing = [];
  for (const t of list || []) for (const l of t.langs) {
    const v = ((map || {})[t.text] || {})[l];
    if (full(v)) { t.set(l, v); filled++; } else missing.push({ path: t.path, lang: l });
  }
  return { filled, missing };
}

/* ---------- The site folder ---------- */
// A merged row written back as the site's folder, so the real content check and guide-to-row read it: content/, i18n/,
// private/ (each file the merge dropped removed), site.json (keeping the build's onboarding, which the row never holds)
// and theme.css. Images (public/) are the build's, untouched.
export function rowToSite(siteDir, content, theme) {
  const dir = (d, obj) => {
    const p = join(siteDir, d); mkdirSync(p, { recursive: true });
    for (const f of readdirSync(p)) if (f.endsWith('.json') && !f.startsWith('.') && !(f.slice(0, -5) in obj)) rmSync(join(p, f));
    for (const [k, v] of Object.entries(obj)) writeFileSync(join(p, k + '.json'), JSON.stringify(v, null, 1) + '\n');
  };
  dir('content', content.files || {}); dir('i18n', content.i18n || {}); dir('private', content.private || {});
  const sf = join(siteDir, 'site.json'), old = existsSync(sf) ? JSON.parse(readFileSync(sf, 'utf8')) : {};
  writeFileSync(sf, JSON.stringify({ ...content.site, ...(old.onboarding ? { onboarding: old.onboarding } : {}) }, null, 2));
  writeFileSync(join(siteDir, 'theme.css'), (theme && typeof theme.css === 'string') ? theme.css : '');
}

/* ---------- The worker's three calls ---------- */
const readJson = (f, d) => { try { return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : d; } catch (e) { return d; } };

// The build of a guide that is a first draft (answers._fd, written by the maker) and was never built (no guide_built event): its
// row read once, the languages it is finished in set on the answers before the generator reads them. Anything else: null,
// and a guide with no _fd makes no request at all. g.fdFinish is set before the first wait, so a failure from here on leaves
// the guide a draft (the worker's tick), and taken off again when it turns out not to be one.
export async function finishOf(g, A, { rest, log = () => {} } = {}) {
  if (!A || !A._fd) return null;
  g.fdFinish = true;
  // Built before: the build's own event (guide_built) says so. finished_at cannot: the database empties it each time an
  // owner queues a build. A read that fails here leaves the guide to fail as any build does, never put back to draft:
  // a live guide that carried the mark by mistake must not be taken offline.
  let row, built;
  try {
    row = ((await rest(`/rest/v1/guides?select=content,theme,draft,updated_at,finished_at&id=eq.${g.id}`)) || [])[0];
    built = row && ((await rest(`/rest/v1/events?select=id&guide_id=eq.${g.id}&kind=eq.guide_built&limit=1`)) || []).length > 0;
  } catch (e) { g.fdFinish = false; throw e; }
  if (!row || !isObj(row.content) || !row.content.site || row.finished_at || built) {
    g.fdFinish = false; log(`  marked as a first draft but ${!row ? 'not found' : row.finished_at || built ? 'built before' : 'with no content'}: built as any guide`); return null;
  }
  const S = LANGS.includes(A.sourceLang) ? A.sourceLang : 'en';
  const base = { content: row.content, theme: row.theme || {} };
  const draft = row.draft && isObj(row.draft.content) ? row.draft : null, host = draft ? { content: draft.content, theme: draft.theme || {} } : base;
  const hl = (host.content.site || {}).languages, bl = (base.content.site || {}).languages;
  const L = langsOf(!same(hl, bl) ? hl : A.languages, S);
  A.languages = L;
  return { id: g.id, S, L, base, host, draft: draft ? { content: draft.content, theme: draft.theme || {} } : null, answers: A };
}

// The build's id for a place the host typed, mapped to the first draft's (which had only the typed words): from the job's
// own geocode.json, as the generator names each one.
export function aliasesOf(A, geo) {
  const out = {};
  for (const [file, key] of Object.entries(PLACES_OF)) {
    const raw = A && A[key], rows = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[,\n]+/).map(p => ({ p })) : [];
    for (const r of rows) {
      const p = isObj(r) && typeof r.p === 'string' ? r.p.trim() : ''; if (!p || p.startsWith('gid:') || p.startsWith('http')) continue;
      const g = (geo || {})[p]; if (!g || !full(g.name)) continue;
      const from = genId(g.name.trim()), to = genId(p);
      if (from !== to) (out[file] = out[file] || {})[from] = to;
    }
  }
  return out;
}

// After the build's own row (row: guide-to-row's { content, theme }): the merge, the changed texts translated, the merged
// guide written back, repaired, checked and made a row again. deps: siteDir, job (the job folder: translations.json,
// src/geocode.json), tmp (the site's name for the scripts), slug, assetBase, run (async or not, { status, stdout, stderr }),
// translate(texts, langs, src) (null: nothing can be translated), repairSite, log. Throws when a changed text did not come
// back in every language, so a guide is never finished half translated.
export async function finishMerge(FD, row, deps) {
  const { siteDir, job, tmp, slug, assetBase = '', run, translate = null, repairSite = null, log = () => {} } = deps;
  const tr = readJson(join(job, 'translations.json'), {}), untranslated = readJson(join(siteDir, 'docs/untranslated.json'), []);
  const alias = aliasesOf(FD.answers, readJson(join(job, 'src/geocode.json'), {}));
  const M = merge(FD.base, FD.host, { content: row.content, theme: row.theme }, { sourceLang: FD.S, langs: FD.L, tr, untranslated, alias });
  for (const n of M.notes) log('  finish: ' + n);
  if (M.translate.length) {
    if (typeof translate !== 'function') throw new Error(`${M.translate.length} text(s) the host changed need a translation, and translating is off`);
    const texts = [...new Set(M.translate.map(t => t.text))], langs = [...new Set(M.translate.flatMap(t => t.langs))];
    const map = await translate(texts, langs, FD.S);
    const { filled, missing } = applyTranslations(M, M.translate, map);
    if (missing.length) throw new Error(`${missing.length} translation(s) of the host's changed texts did not come back (${missing.slice(0, 3).map(x => x.path + ' ' + x.lang).join(', ')})`);
    log(`  finish: ${texts.length} text(s) the host changed, ${filled} translation(s)`);
  }
  rowToSite(siteDir, M.content, M.theme);
  if (repairSite) try { const fixed = repairSite(siteDir, FD.S); if (fixed.length) log('  host text repaired:', fixed.join(', ')); } catch (e) { log('  host text not repaired:', e.message); }
  const checked = await run('node', ['engine/scripts/run.js', 'check', tmp, '--host'], { allowFail: true });
  if (checked.status !== 0) throw new Error('The finished guide did not pass its checks: ' + ((checked.stdout || '') + (checked.stderr || '')).trim().split('\n').slice(-3).join(' | '));
  const out = JSON.parse((await run('node', ['engine/scripts/guide-to-row.mjs', tmp, assetBase])).stdout);
  out.content.site.slug = slug; out.content.site.storageKey = slug;
  return { content: out.content, theme: { ...M.theme, css: out.theme.css } };
}

// The one write of a finished first draft: the build's body (content, theme, draft null, status, message, finished_at)
// with the answers as they are now, less the mark _fd. Only while the guide is still being built and nothing wrote it
// since it was read (updated_at), and only when its draft is still the one merged: a draft changed during the build is
// never overwritten (it throws, and the worker leaves the guide a draft with the host's changes). Up to 3 tries.
export async function finishSave(FD, body, { rest, tries = 3 } = {}) {
  for (let i = 1; i <= tries; i++) {
    const now = ((await rest(`/rest/v1/guides?select=draft,answers,status,updated_at&id=eq.${FD.id}`)) || [])[0];
    if (!now) throw new Error('This guide is no longer there: nothing written.');
    const d = now.draft && isObj(now.draft.content) ? { content: now.draft.content, theme: now.draft.theme || {} } : null;
    if (!same(d, FD.draft)) throw new Error('The draft changed while the guide was being finished: nothing written.');
    if (now.status !== 'generating') throw new Error(`This guide is ${now.status} now, not being built: nothing written.`);
    const answers = { ...(now.answers || {}) }; delete answers._fd;
    const saved = await rest(`/rest/v1/guides?id=eq.${FD.id}&status=eq.generating&updated_at=eq.${encodeURIComponent(now.updated_at)}&select=id`, { method: 'PATCH', body: { ...body, answers }, headers: { Prefer: 'return=representation' } });
    if (Array.isArray(saved) && saved.length) return { tries: i };
  }
  throw new Error('The guide kept changing while it was saved: nothing written.');
}
