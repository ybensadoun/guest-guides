// The guide in the host's language first, the other languages after it (Yohann, 7 Dec 2026: "they're building the
// website in their own language, and then we are going to go and fix it and add the other languages"). 8 Dec 2026.
//   Stage 1, the build (guide-worker.mjs build, not a first draft being finished): the generator's untranslated texts
//   (docs/untranslated.json) are translated into the guide's own language only (a listing's words can be in another one),
//   the guide is generated with that map and published: every other language shows the host's words (the generator's
//   copy of the source text) until stage 2.
//   Stage 2, a translate job { from: 'build' } queued right after the save: the texts as the guide shows them in its own
//   language (stage 1 tidies the host's words there, worker/translate.mjs) translated into the other languages, then
//   filled into the newest content and draft where a language still holds that copy. Until 8 Dec 2026 the ORIGINAL texts
//   were translated: a text the host shouted in capitals was tidied in their language and not in the others.
// Only the pure parts are here (no network, no database): the worker and its tests use them; the editor has the same fill
// rule (onboarding-site/src/editor.js laFill) for its loaded copies. Tests: worker/test/translate-after.test.mjs.
export const LANGS = ['en', 'es', 'fr', 'ca', 'de', 'nl'];
export const TRIES = 2, WAITS = [30 * 60e3, 24 * 3600e3];   // a retry 30 minutes later, the second one past the day's budget
// The site's own words the generator never translates (generate-site.py, the i18n files: the guide's name, the house's
// name, the area): the same in every language before 8 Dec 2026, so never filled, whatever a map holds.
const I18N_FIXED = new Set(['appName', 'houseName', 'brandSub']);

// The pairs [shown, original] the job carries: original is a text of untranslated.json, shown what the guide shows for it
// in the source language (stage 1's translation, else the text itself). An empty side or a pair seen before is dropped;
// two texts shown the same keep the first (the fill finds texts by what is shown).
export function pairsOf(need, map, src) {
  const out = [], seen = new Set();
  for (const t of need || []) {
    const original = typeof t === 'string' ? t.trim() && t : '', tr = (map || {})[t] || {}, shown = typeof tr[src] === 'string' && tr[src].trim() ? tr[src] : original;
    if (!original || !shown || seen.has(shown)) continue;
    seen.add(shown); out.push([shown, original]);
  }
  return out;
}
// The job's row (guide_jobs), or null when there is nothing to add (no other language, nothing untranslated).
export function laterRow(guideId, { src, langs, texts }) {
  const other = [...new Set((langs || []).filter(l => LANGS.includes(l) && l !== src))];
  if (!guideId || !other.length || !(texts || []).length) return null;
  return { guide_id: guideId, kind: 'translate', langs: other, params: { from: 'build', src, texts, tries: 0 } };
}
// The texts stage 2 asks: what the guide shows in its own language (the tidied words), each once (8 Dec 2026).
export const askedOf = pairs => [...new Set((pairs || []).filter(p => Array.isArray(p) && p[0] && p[1]).map(p => p[0]))];
// A pair's translation in the answer: asked by what is shown (8 Dec 2026), else by the original (a job asked before).
const trOf = (tr, [shown, original]) => (tr || {})[shown] || (tr || {})[original];
// The translator's answer turned into the fill's map (by shown): shown -> { lang: translation }.
export function mapOf(pairs, tr, langs) {
  const out = {};
  for (const [shown, original] of pairs || []) {
    const t = trOf(tr, [shown, original]); if (!t) continue;
    const o = {}; for (const l of langs || []) if (typeof t[l] === 'string' && t[l].trim()) o[l] = t[l];
    if (Object.keys(o).length) out[shown] = { ...(out[shown] || {}), ...o };
  }
  return out;
}
// The pairs that did not come back in every language asked.
export const leftOver = (pairs, tr, langs) => (pairs || []).filter(p => { const t = trOf(tr, p); return !t || (langs || []).some(l => !(typeof t[l] === 'string' && t[l].trim())); });

const isI18 = o => !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length > 0 && Object.keys(o).every(k => LANGS.includes(k));
// The fill rule (one rule, the editor's laFill the same): for every text in several languages whose source-language words
// are a key of the map, each language asked takes the translation where it is missing, empty or still the copy of the
// source words. A text the host changed meanwhile no longer matches and stays; a real translation stays; the source
// language is never touched. content.i18n (one dictionary per language): a key of language l is filled when its value is
// the source dictionary's value for that key (or missing). Returns how many values changed.
// Two texts are the same words when their letters and digits are: the build repairs a host's punctuation after the
// generator, each copy by the rules of the language it sits under (engine/scripts/host-text.mjs: a dash to a comma, the
// Spanish opening marks, German quotes, l·l, IJ), so a copy is no longer equal to its source sign for sign.
export const sameWords = s => String(s ?? '').normalize('NFC').toLowerCase().replace(/ŀ/g, 'l').replace(/[^\p{L}\p{N}]+/gu, '');
export function fillContent(content, map, src, langs) {
  if (!content || typeof content !== 'object' || !map || !Object.keys(map).length) return 0;
  const want = (langs || []).filter(l => l !== src && LANGS.includes(l));
  const by = new Map(); for (const [k, v] of Object.entries(map)) { const w = sameWords(k); if (w && !by.has(w)) by.set(w, v); }
  const of = s => typeof s === 'string' && by.get(sameWords(s));
  let n = 0;
  const put = (o, k, s, t) => { if (typeof t === 'string' && t.trim() && t !== o[k] && (o[k] == null || o[k] === '' || sameWords(o[k]) === sameWords(s))) { o[k] = t; n++; } };
  const walk = x => {
    if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === 'object') {
      if (isI18(x)) { const s = x[src], t = of(s); if (t) for (const l of want) put(x, l, s, t[l]); }
      else Object.values(x).forEach(walk);
    }
  };
  walk(content.files || {});
  const D = content.i18n, S = D && D[src];
  if (S && typeof S === 'object') for (const [k, s] of Object.entries(S)) {
    const t = !I18N_FIXED.has(k) && of(s); if (!t) continue;
    for (const l of want) if (D[l] && typeof D[l] === 'object') put(D[l], k, s, t[l]);
  }
  return n;
}
// The languages a copy of the guide has (its site.languages), of those asked.
export const langsOf = (content, langs) => { const have = ((content || {}).site || {}).languages; return Array.isArray(have) ? (langs || []).filter(l => have.includes(l)) : (langs || []); };
// The next try for what did not come back, or null after the last one: the same job with only those pairs, tries + 1,
// and params.wait, the time before which the worker leaves it queued.
export function retryOf(j, left, now = Date.now()) {
  const P = j.params || {}, tries = Math.max(0, +P.tries || 0);
  if (!(left || []).length || tries >= TRIES) return null;
  return { guide_id: j.guide_id, kind: 'translate', langs: j.langs, params: { from: 'build', src: P.src, texts: left, tries: tries + 1, wait: new Date(now + WAITS[tries]).toISOString() } };
}
// A queued job whose params.wait is still to come is left for later (the jobs loop passes over it).
export const waiting = (j, now = Date.now()) => { const w = Date.parse(((j || {}).params || {}).wait || ''); return !isNaN(w) && w > now; };
