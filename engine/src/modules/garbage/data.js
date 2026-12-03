// The rubbish module's data: the guide's content/garbage.json read once, and what the widget and the page ask of it.
// Collection happens in the morning (from GARBAGE.collectionTime), so guests put bins out the evening before. Between
// midnight and collection time, the bins for this morning are still to go out. The rules themselves: plan.js.
import { GARBAGE as G0, SPOTS } from '../../content.js';
import { tx, lang } from '../../i18n.js';
import { hourText, planOf, readGarbage, placesOf, dailyWords } from './plan.js';
export { colorOf } from './colors.js';
// A site without the rubbish module (or without garbage.json) gets an empty plan.
export const GARBAGE = G0 || { fractions: [], collectionTime: '00:00', bins: {} };
const R = readGarbage(GARBAGE);

// Each kind with its collection weekdays (d), inside (kept in the house) and daily (goes out every evening).
export const FRACTIONS = R.kinds;
const [ch, cm] = String(GARBAGE.collectionTime || '').split(':').map(Number);
const COLLECT_MIN = ch * 60 + cm;   // no time in the guide: not a number, so there is no "before the collection" state and every day reads as its evening
// The collection hour in the guide's words ("6:00", "6 h"), '' when the guide gives none.
export const collectHour = () => hourText(GARBAGE.collectionTime, lang);

export const collectedOn = dow => FRACTIONS.filter(f => f.d.includes(dow));

// { mode: 'now' | 'tonight', day: collection weekday, list: fractions, collectedToday: fractions } (plan.js planOf)
export const plan = (now = new Date()) => planOf(now, collectedOn, COLLECT_MIN);

// The kinds that go out every evening (any kind collected on all seven days, README.md rule 5), and the rest.
export const DAILY = R.daily;
export const isDaily = f => !!f.daily;
export const mainOf = list => list.filter(f => !isDaily(f));
// Villages with shared street containers have no collection days at all: no "tonight" or weekly plan to show.
export const CONTAINERS_ONLY = R.containersOnly;
// Every kind collected at the house goes out every evening: the week is one line, not seven equal rows (rule 17).
export const ALL_DAILY = R.allDaily;
// The paragraph on the recycling centre ({ en, es, ... }), or null.
export const CENTRE = R.centre;
export const binName = f => tx((GARBAGE.bins || {})[f.bin]);   // '' when the guide names no bin (a guide the maker builds)
// A named bin said in a sentence, when the guide has the words (rule 20): "in the small brown bin", "the red bin"; else ''.
export const binIn = f => (binName(f) && tx((GARBAGE.binsIn || {})[f.bin])) || '';
export const binThe = f => (binName(f) && tx((GARBAGE.binsThe || {})[f.bin])) || '';
// The daily kinds in words (plan.js dailyWords): { note, only } with no article and no gender, { onlyThe, said } with the
// bins' own articles where the guide has them.
export const dailySaid = () => dailyWords(DAILY, { binName, binThe, name: f => tx(f.name), lang });
// The rubbish section's places of the guide's map (plan.js placesOf): spot(id), a kind's; rows, the places tied to no kind.
const OWN = SPOTS.filter(s => s.section === 'garbage').map(s => ({ ...s, raw: s.id.slice(s.section.length + 1) }));
export const PLACES = placesOf(OWN, FRACTIONS, GARBAGE.containers || []);
