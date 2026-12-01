// The words of a found place's card in the maker's languages (Yohann, 21 Nov 2026: "Go ahead", on the main conversation's
// question, under one cent a house). The research writes every text in English only (research-brief.mjs) and the build
// translates the guide later, so a host working in Catalan, Spanish or French read the cards of the deck in English until
// then. Here the things to do a research found get their description and their kind in words in Spanish, French and
// Catalan, beside the English, in ONE question to the translator (the worker's own translate(), Haiku, on the research's
// meter and within the day's budget: past it the translator refuses and the English stays).
// It never fails or slows a research: its own try, a ceiling, the English kept on any error.
// Names (Yohann, 1 Dec 2026, a host's laptop in Catalan: "Arc de Berà, Roman triumphal arch", "Platja Llarga (Roda de Barà
// beach)"; "the suggestions should follow the language of the user"): a place keeps its own local name, the research's
// name_local, as Google Maps lists it, and only the words that explain it are said in the host's language. No model ever
// rewrites a proper name: the English name is split by rule into the local name and what follows it (after a comma, in
// brackets, after a dash), and only what follows goes to the translator, in the same one question. English that does not
// begin with the local name ("Pau Casals Museum" for "Museu Pau Casals"), or what follows not translated: the local name
// alone. The English name itself is never changed: the deck and the generator know a found place by it (start.js
// researchCards, generate-site.py en_name).
// What the build does with it: the generator keeps a language a text already holds (localize), so the guide says what the
// host read on the card. Tests: worker/test/card-words.test.mjs (a stand-in translator, no network).
export const CARD_LANGS = ['es', 'fr', 'ca'];   // the maker's languages beside English (onboarding-site/src/i18n.js UI_LANGS)
export const CARD_MAX = 40;                     // translate() asks 40 texts a question: more would be a second call
export const CARD_MS = 60000;                   // the ceiling: past it the cards keep their English

const isWords = o => !!o && typeof o === 'object' && !Array.isArray(o) && typeof o.en === 'string' && !!o.en.trim();
const lacks = o => CARD_LANGS.some(l => !(typeof o[l] === 'string' && o[l].trim()));
// A card's texts: the description first (the kind in words has a stand-in in the maker, the kind's own name).
const wordsOf = items => { const list = Array.isArray(items) ? items.filter(it => it && typeof it === 'object') : [];
  return [...list.map(it => it.description), ...list.map(it => it.type)].filter(o => isWords(o) && lacks(o)); };

// A found place's name in parts: { base: its local name, rest: the English words that explain it ('' when none), shape:
// how the two are joined (',', '()' or '-') }. null when the research gave no English name or no local name.
const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
export function nameParts(it) {
  const en = it && it.name && typeof it.name === 'object' && typeof it.name.en === 'string' ? it.name.en.trim() : '', local = it && typeof it.name_local === 'string' ? it.name_local.trim() : '';
  if (!en || !local || !plain(local)) return null;
  if (plain(en) !== plain(local)) for (const m of en.matchAll(/,\s+|\s+\(|\s+[-\u2013]\s+/g)) {
    if (plain(en.slice(0, m.index)) !== plain(local)) continue;
    const shape = m[0].includes('(') ? '()' : m[0].includes(',') ? ',' : '-', tail = en.slice(m.index + m[0].length).trim(), rest = shape === '()' ? tail.replace(/\)\s*$/, '').trim() : tail;
    if (rest && /[a-z]/i.test(rest)) return { base: local, rest, shape };
  }
  return { base: local, rest: '', shape: '' };   // the same name, or not sure where it ends: the local name alone
}
const lacksName = it => !!it && !!it.name && CARD_LANGS.some(l => !(typeof it.name[l] === 'string' && it.name[l].trim()));
// The names that need no translator, written at once: the local name, in the three languages, beside the English.
export function localNames(items) {
  let n = 0;
  for (const it of Array.isArray(items) ? items : []) { const p = nameParts(it); if (!p || p.rest) continue;
    for (const l of CARD_LANGS) if (!(typeof it.name[l] === 'string' && it.name[l].trim())) { it.name[l] = p.base; n++; } }
  return n;
}
const restsOf = items => (Array.isArray(items) ? items : []).filter(lacksName).map(nameParts).filter(p => p && p.rest).map(p => p.rest);
// The translated words after the local name: lower case to begin with, unless they begin with a word the English also
// had (a proper name kept as it is: "Roda de Berà" stays, "Arc de triomf romà" becomes "arc de triomf romà").
const joined = (p, t) => { const first = plain(t.split(/\s+/)[0]), kept = p.rest.split(/\s+/).some(w => plain(w) === first);
  const words = kept ? t : t.charAt(0).toLowerCase() + t.slice(1);
  return p.shape === '()' ? `${p.base} (${words})` : p.shape === '-' ? `${p.base} - ${words}` : `${p.base}, ${words}`; };

// The English texts to ask for, each once, at most one question's worth: the descriptions, the kinds in words, then the
// words after a local name (left out first when there is no room: such a name is then the local name alone).
export const cardTexts = items => [...new Set([...wordsOf(items).map(o => o.en), ...restsOf(items)])].slice(0, CARD_MAX);

// A translation we may write beside the English: a text, not empty, with no dash the guide's check refuses.
const fit = s => typeof s === 'string' && !!s.trim() && !/[\u2014\u2013]/.test(s);

// The translations into the cards: only a language the text does not hold yet, never the English. A name: its local
// name with the translated words that explain it, or the local name alone when they did not come (an empty map, after a
// translator that failed, gives every such name its local name alone). Returns how many texts were written.
// map: { "<English text>": { es, fr, ca } }, as translate() returns it.
export function applyWords(items, map) {
  let n = 0; if (!map || typeof map !== 'object') return n;
  for (const o of wordsOf(items)) { const t = map[o.en]; if (!t || typeof t !== 'object') continue;
    for (const l of CARD_LANGS) if (!(typeof o[l] === 'string' && o[l].trim()) && fit(t[l])) { o[l] = t[l].trim(); n++; } }
  for (const it of (Array.isArray(items) ? items : []).filter(lacksName)) { const p = nameParts(it); if (!p) continue;
    const t = p.rest && map[p.rest] && typeof map[p.rest] === 'object' ? map[p.rest] : {};
    for (const l of CARD_LANGS) if (!(typeof it.name[l] === 'string' && it.name[l].trim())) { it.name[l] = p.rest && fit(t[l]) ? joined(p, t[l].trim()) : p.base; n++; } }
  return n;
}

// One question to the translator for these items: translate(texts, langs, 'en') -> the map above. Returns the map, or
// null (nothing to ask, the translator failed or refused, or it took longer than ms): never a throw.
export async function cardWords(items, translate, { ms = CARD_MS, log = () => {} } = {}) {
  let t = null;
  try {
    const texts = cardTexts(items); if (!texts.length || typeof translate !== 'function') return null;
    const late = new Promise(done => { t = setTimeout(() => done('late'), ms); t.unref?.(); });
    const ask = Promise.resolve().then(() => translate(texts, CARD_LANGS, 'en')); ask.catch(() => {});   // an answer after the ceiling is dropped, its error too
    const map = await Promise.race([ask, late]);
    if (map === 'late') { log(`cards' words not translated in ${Math.round(ms / 1000)} s: the English stays`); return null; }
    return map && typeof map === 'object' && Object.keys(map).length ? map : null;
  } catch (e) { log("cards' words not translated: " + (e && e.message ? e.message : e)); return null; }
  finally { clearTimeout(t); }
}
