// The rubbish module's rules, with no guide in them (README.md says each rule, who decided it and when).
// What goes out and when, for the Home widget and the page. The rule (Yohann, 13 Nov 2026): "let's only show what they need to
// take out on this evening, which means that it will be collected in the next morning." A guide with a bin that goes out
// every evening (a kind collected on all seven days) always has something; a guide without one has evenings with nothing, and then
// the widget and the page say "Nothing tonight" and no more: the week list on the page shows the days to come.
// Pure, so it is tested without a guide (engine/scripts/garbage-plan.test.mjs).
// now: a Date. on(day): the fractions collected on that weekday (0 = Sunday). collectMin: the collection hour in minutes
// from midnight, not a number when the guide gives none.
// Returns { mode, day, list, collectedToday }. mode 'now': before this morning's collection, when it has something (its bins
// are still to go out); else 'tonight', for tomorrow's collection, list empty on an evening with nothing to take out.
// day: the collection weekday in hand. collectedToday: what was collected this morning, until 20:00 (bins to bring back in).
export function planOf(now, on, collectMin) {
  const mins = now.getHours() * 60 + now.getMinutes(), today = now.getDay();
  if (mins < collectMin && on(today).length) return { mode: 'now', day: today, list: on(today), collectedToday: [] };
  const tomorrow = (today + 1) % 7;
  return { mode: 'tonight', day: tomorrow, list: on(tomorrow), collectedToday: mins < 20 * 60 ? on(today) : [] };
}
// The collection hour as a guide says it: "06:00" is "6:00", and "6 h" in French ("6 h 30"); '' when the guide has none.
export function hourText(time, lang) {
  const m = String(time || '').match(/^(\d{1,2}):(\d{2})$/); if (!m) return '';
  return lang === 'fr' ? `${+m[1]} h${m[2] === '00' ? '' : ' ' + m[2]}` : `${+m[1]}:${m[2]}`;
}
// A kind with no collection day: does the guide say where it goes, so that "Any time" is true? Yes in a house with street
// containers only (the page's lead says so), when a container the host listed takes it (one with nothing ticked takes
// everything), or when the guide's map has its spot (a glass container). Else the guide says nothing of when: "Any time"
// with nowhere to take it is not real information (README.md, rule 10).
export function anyTime(id, { containersOnly = false, containers = [], spot = false } = {}) {
  return !!(containersOnly || spot || containers.some(c => !(c.takes || []).length || c.takes.includes(id)));
}

const DAY = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
// The guide's file, read once into what the rules use (data.js): each kind with its collection weekdays (d, 0 = Sunday),
// whether it is kept in the house (inside: it never goes out, so it has no day, rule 18) and whether it goes out every
// evening (daily: collected on all seven mornings, rule 5, for any kind and any number of them); the guide's daily kinds;
// whether the house has street containers only (rule 7: no kind that leaves the house has a day); whether every kind
// collected at the house is a daily one (rule 17: the week is then one line); the paragraph on the recycling centre.
export function readGarbage(g) {
  const kinds = ((g && g.fractions) || []).map(f => {
    const inside = !!f.inside, d = inside ? [] : (f.days || []).map(x => DAY[x]).filter(x => x != null);
    return { ...f, inside, d, daily: d.length === 7 };
  });
  const out = kinds.filter(f => !f.inside), collected = out.filter(f => f.d.length);
  return { kinds, daily: kinds.filter(f => f.daily), containersOnly: out.length > 0 && !collected.length,
    allDaily: collected.length > 0 && collected.every(f => f.daily), centre: (g && g.centre) || null };
}
// The places of the guide's map that rubbish holds (its items, as the guide reads them: content.js SPOTS, with raw, the
// item's own id): a place whose id is a kind's is that kind's spot (its card's "On the map", and "Any time", rule 10); a
// place tied to no kind (a recycling centre) is a row with its hours at the end of the page (rule 19). A point that is a
// listed container's own pin (the generator puts one on the map for each) is said by "Where the containers are" already.
export function placesOf(spots, kinds, containers = []) {
  const ids = new Set(kinds.map(f => f.id)), at = x => (Number.isFinite(x.lat) && Number.isFinite(x.lng) && (x.lat || x.lng) ? x.lat + ',' + x.lng : '');
  const pins = new Set(containers.map(at).filter(Boolean));
  return { spot: id => spots.find(s => s.raw === id && !s.nomap) || null, rows: spots.filter(s => !ids.has(s.raw) && !(at(s) && pins.has(at(s)))) };
}
// A kind's name inside a sentence: its first letter small, except in German (nouns keep theirs) and in a name that starts
// with an acronym ("WC rolls").
export const inSentence = (s, lang) => !s || lang === 'de' || /^.\p{Lu}/u.test(s) ? s || '' : s.charAt(0).toLocaleLowerCase(lang) + s.slice(1);
// The daily kinds in words that need no article and no gender (rule 16): grouped by their bin, a named bin with the kinds
// it takes ("red bin (sanitary textiles)"), else the kind's own name ("Nappies"). note: for "Every evening: ..."; only: for
// a row of the week with nothing else ("red bin only"). binName(f): the bin's name in the guide's language, '' when none.
// A guide may also say a bin with its article (binThe(f): "the red bin", rule 20): then onlyThe says it so ("solo el cubo
// rojo"), and, when every daily bin has one, said holds one full sentence's subject per bin ("The red bin (sanitary
// textiles)") for "... goes out every evening."; null otherwise.
export function dailyWords(daily, { binName, binThe = () => '', name, lang }) {
  const groups = [];
  for (const f of daily) { const b = binName(f), g = b && groups.find(x => x.bin === b); if (g) g.kinds.push(f); else groups.push({ bin: b, the: (b && binThe(f)) || '', kinds: [f] }); }
  const kinds = g => g.kinds.map(f => inSentence(name(f), lang)).join(', ');
  return { note: groups.map(g => g.bin ? `${g.bin} (${kinds(g)})` : name(g.kinds[0])).join(', '),
    only: groups.map(g => g.bin || name(g.kinds[0])).join(', '),
    onlyThe: groups.map(g => g.the || g.bin || name(g.kinds[0])).join(', '),
    said: groups.length && groups.every(g => g.the) ? groups.map(g => `${g.the.charAt(0).toLocaleUpperCase(lang)}${g.the.slice(1)} (${kinds(g)})`) : null };
}
