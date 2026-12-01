// Places by their names (shared: the worker imports it through worker/places.mjs, the maker's page gets it pasted by
// onboarding-site/src/build.py as PSORT). No imports, nothing but text in and an answer out.
// The sort of place a name says it is, by the word it carries: "Platja del Roc de Sant Gaietà" is a beach, "El Roc de Sant
// Gaietà" says none. Two names that share their own words but not their sort are two places: the beach, the viewpoint,
// the hotel or the bar named after a village is not the village (22 Nov 2026: a host kept the village "El Roc de Sant
// Gaietà" in the deck and the guide got "Platja del Roc de Sant Gaietà", kind Beach, because "platja" was read as a
// word that says nothing). In the languages a record or a name comes in: Catalan, Spanish, English, French.
// list 'eat': a place to eat is often kept without its "Restaurant" or "Bar", so that sort is not looked at.
export const SORTS = {
  beach: 'platja platges playa playas beach beaches plage plages', view: 'mirador miradors miradores viewpoint lookout belvedere',
  eat: 'restaurant restaurante restaurants bar cafe cafeteria braseria pizzeria xiringuito chiringuito', stay: 'hotel hostal hostel camping apartaments apartamentos apartments resort alberg albergue',
  port: 'port puerto harbour harbor marina', station: 'estacio estacion station gare', park: 'parc parque park', museum: 'museu museo museum musee' };
const SORT_OF = new Map(Object.entries(SORTS).flatMap(([k, v]) => v.split(' ').map(w => [w, k])));
export const sortsOf = (name, list) => new Set(String(name || '').replace(/\u00ad/g, '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).map(w => SORT_OF.get(w)).filter(k => k && !(k === 'eat' && list === 'eat')));
// The same sort: the same words of that kind on both sides (none on both is the same). only: the sorts looked at.
export const sameSort = (a, b, list, only = null) => { const x = sortsOf(a, list), y = sortsOf(b, list), ks = only || Object.keys(SORTS); return ks.every(k => x.has(k) === y.has(k)); };

// A name's own words: what is left without the small words and the words that say a sort ("Pau Casals" of "Museu Pau
// Casals" and of "Pau Casals Museum").
const SMALL = new Set('el la els les lo los las le l d de del dels des du the of i y et and a en al'.split(' '));
export const ownWords = name => String(name || '').replace(/\u00ad/g, '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(w => w && !SMALL.has(w) && !SORT_OF.has(w));
// Two names of one place, whatever language each is in: the same own words, in any order, and the same sort (1 Dec 2026:
// Google's card "Museo Pau Casals" and the research's "Pau Casals Museum" were two cards of the maker's deck). A name
// with no word of its own is never the same as another.
export const sameNames = (a, b, list) => { const x = ownWords(a), y = ownWords(b); return x.length > 0 && x.length === y.length && x.every(w => y.includes(w)) && sameSort(a, b, list); };
