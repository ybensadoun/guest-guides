// The research's brief and how far what it finds reaches (worker/guide-worker.mjs): pure, so the tests read it
// (worker/test/research-brief.test.mjs) without starting the worker.
//
// The area research starts as soon as the house's position is known, before the host has said anything (Yohann, 12 Nov
// 2026: everything filled by the time the host reaches each step). So it needs nothing from the host: it names the
// municipality the house lies in (GeoNames, worker/place-facts.mjs municipalityAt), searches a fixed reach for every kind
// of guest, and the host's answers in "Your area" act on what it found without a new search: the deck shows only the
// cards within the host's distance (onboarding-site/src/start.js), and the build leaves out the markets and events
// beyond it (inReach, eventsInReach). Find more, asked later by the host, keeps the host's distance and interests.
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hav } from './places.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

// The builder's distance answer in km (generate-site.py's site.area.radiusKm: the same table, 30 when none), or a number of km.
export const KM_OF = { '15 min': 15, '30 min': 30, '45 min': 45, '1 hour': 60 };
export const reachKm = radius => KM_OF[radius] || (+radius > 0 ? +radius : 30);

export function example(name, n = 2) {
  const f = resolve(HERE, 'examples', name + '.json'); if (!existsSync(f)) return '{}';
  const j = JSON.parse(readFileSync(f, 'utf8'));
  // Lists of records (markets, rows of hours) are cut to their first n; a list of plain values (a row's days, tags) stays
  // whole, so that a market hall's Monday to Saturday reads as it is (3 Dec 2026).
  const cut = x => Array.isArray(x) ? (x.every(v => v === null || typeof v !== 'object') ? x : x.slice(0, n).map(cut)) : (x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, cut(v)])) : x);
  return JSON.stringify(cut(j), null, 1);
}

const plain = x => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
// Where the house is, in words. A.place (municipalityAt): the municipality and its province from GeoNames, the hamlet or
// housing estate when the nearest place is not the municipality itself, and the town the host or the listing gave when it
// differs, and the nearest beach when GeoNames has one within 60 km by road (A.place.sea), so the research knows the sea
// is near. Without it, the host's town and region as before.
// GeoNames has no borders: the municipality is the nearest place's, a guess near an edge (13 Nov 2026: a house of la Bisbal
// del Penedès got Albinyana, whose village stands 600 m nearer). So, with the next municipalities around the point
// (A.place.others): the one the host or the listing names is taken as the house's; else, when the second is nearly as
// close as the first (less than twice as far, or less than 1 km further), none is claimed and the brief names them all,
// with how far the nearest place of each is.
export function placeWords(A) {
  const m0 = A.place, given = String(A.town || '').trim();
  if (!m0 || !m0.town) return { line: `${A.placeName || 'the house'}, ${given}${A.region ? ', ' + A.region : ''}`, first: '' };
  const kmOf = x => typeof x === 'number' ? Math.max(0.1, Math.round(x / 100) / 10) : null;
  const around = [{ town: m0.town, metres: m0.metres }, ...(Array.isArray(m0.others) ? m0.others : [])].filter(x => x && x.town);
  const theirs = given ? around.find(x => plain(x.town) === plain(given)) : null;
  const m = theirs && plain(theirs.town) !== plain(m0.town) ? { ...m0, town: theirs.town, near: null } : m0;   // the nearest place is the neighbour's: not named as a hamlet of this one
  const two = around.length > 1 && typeof around[0].metres === 'number' && typeof around[1].metres === 'number';
  const unsure = !theirs && two && !(around[1].metres >= 2 * around[0].metres && around[1].metres - around[0].metres >= 1000);
  const tail = `${m.sea && m.sea.km > 0 && m.sea.name ? `. The nearest beach is about ${m.sea.km} km away by road (${m.sea.name})` : ''}`;
  if (unsure) {
    const names = around.map(x => `${x.town}${kmOf(x.metres) != null ? ` (its nearest village about ${kmOf(x.metres)} km from the point)` : ''}`);
    const list = names.length > 2 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names.join(' and ');
    const other = given && !around.some(x => plain(x.town) === plain(given)) ? given : null;
    return { line: `${A.placeName || 'the house'}, near the edge of several municipalities, ${list}${m.province ? `, in the province of ${m.province}` : ''}${A.region ? ', ' + A.region : ''}: which of them the house belongs to is not known`
      + `${other ? `. The host or the listing names the place ${other}` : ''}` + tail,
      first: `\nSearch these municipalities first, all of them (${around.map(x => x.town).join(', ')}), then the nearest villages and towns, nearest first.` };
  }
  const near = m.near && plain(m.near) !== plain(m.town) ? m.near : null;
  const km = kmOf(m.metres);
  const other = given && plain(given) !== plain(m.town) && plain(given) !== plain(near) ? given : null;
  return { line: `${A.placeName || 'the house'}, in the municipality of ${m.town}${m.province ? ` (province of ${m.province})` : ''}${A.region ? ', ' + A.region : ''}`
    + `${near ? `, close to ${near} (a village, hamlet or housing estate of it${km != null ? `, about ${km} km from the point` : ''})` : ''}`
    + `${other ? `. The host or the listing names the town ${other}` : ''}` + tail,
    first: `\nSearch the house's own municipality first, then the nearest villages and towns, nearest first.` };
}
export const whereLine = A => placeWords(A).line;

// early: the area research that starts before the host has answered (the guide's research job, the visitor's quick one):
// no distance and no interests of the host, the municipality first. Otherwise (Find more, the events of the monthly run,
// the build's own research when the early one did not come) the host's distance and interests, as before.
export function researchPrompt(kind, A, rules, { early = false } = {}) {
  const km = reachKm(A.radius);   // the builder's answer, or the guide's radius in km
  const reach = early ? (A.city ? ' Guests get around on foot, by bike or by public transport.' : '')
    : ` ${A.city ? `Guests get around on foot, by bike or by public transport, up to ${km} km.` : `Guests drive up to ${km} km.`} The host likes: ${[A.interests, A.feelWords, A.tone].flat().filter(Boolean).join('; ') || 'no preference given'}.`;
  const where = placeWords(A), first = where.first;
  return `You research one module of a guest guide for a holiday home. Place: ${where.line}. Approximate point: ${A.lat}, ${A.lng}.${reach}${first}
Use web search. Only include things you confirmed exist from a web source. Never invent names, addresses, phone numbers, hours or distances. When unsure, leave the field out or set "verify": true. Write every text in English, as {"en": "..."}. No em-dashes.
${rules}
Answer with ONE JSON object and nothing else. It must follow the shape of this example (only its first items are shown):
${example(kind)}`;
}

// Hours and the Google Maps link, for every place (markets and things to do).
export const HOURS_RULE = 'For each place: "name_local" is its name exactly as Google Maps lists it (in the local language, e.g. "Jardí Botànic Marimurtra"), so the guide\'s Google Maps button opens its listing. Put "gmaps" only if a source gives the place\'s own Google Maps link. Opening hours: look for them on the official website first (the venue, the operator, the town hall or its tourist office), then in recent local press, and write them as "schedule", a list of rows shaped exactly {"days":["tue","wed"],"open":"10:00","close":"14:00"} (days as mon..sun, times HH:MM, plus "from" and "to" as MM-DD for a season), with "url" set to that official page. A place held on one week of the month (the first Sunday, the third Saturday, the last Sunday) is a row too, with "week_of_month": 1, 2, 3 or 4 counted from the start of the month, or -1 for the last, e.g. {"days":["sun"],"open":"10:00","close":"14:00","week_of_month":1}; one row for each week it is held. Opening that is neither weekly nor on a week of the month (a yearly date, guided tours, dates announced each time) goes in "hours" as words, not in "schedule". Use the flag "check" only when no official or recent source gives the days and hours, or sources disagree. A place open to everyone at any time (beach, viewpoint, old town, path, ruin) gets "always": true and no "check".';
// The markets of one town are several (3 Dec 2026, the audit's gap 9: a maker-built guide near la Bisbal del Penedès had 22
// markets where Ca La Kimberly has 44; it had El Vendrell's market hall but neither of Vilafranca's two). So the research
// goes town by town and lists each market of a town as its own entry. Tried once on that guide, 4 Dec 2026 (Find more,
// 0.88 USD): both of Vilafranca's halls came out, each on the town's own page.
export const TOWN_MARKETS = 'Go town by town. For each town, list its market hall if it has one (a permanent municipal market building, category "covered", usually open Monday to Saturday, with its real hours as rows) AND every other market of that town, each as its own entry: the weekly street market (one entry per market, with each of its days as rows), flea, antiques, craft and farmers\' markets. A town often has several markets: a market hall and a street market on the same day are two entries, never one. Check each market on the town hall\'s own page or the market\'s own page and put that page in "url".';
export const MARKETS_SHAPE = 'Same shape as the example: {"categories":[...],"markets":[...]} with schedule days as mon..sun. Every market MUST have numeric lat and lng: use the exact spot if a source gives it, otherwise the centre of the town or the market square from Wikipedia or OpenStreetMap, and add "verify": true when approximate. Its "category" must be one of: covered, street, flea, antiques, events (a market hall is covered, a craft market antiques, a farmers\' market street). ' + HOURS_RULE;
export const MARKETS_RULE = 'Find the local markets within the radius, nearest first (market halls, weekly street markets, flea, antiques, craft and farmers\' markets, fairs). ' + TOWN_MARKETS + ' ' + MARKETS_SHAPE;
// The quick search at the listing link (guide-worker.mjs runArea): the few nearest, for the wow and the phone; the full
// research finds the rest. A town's market hall counts as one of them (3 Dec 2026).
export const QUICK_MARKETS = 'Find only the 5 markets nearest the house, whatever their distance: in a city they may all be a few streets away, in the countryside 10 to 20 km. A town\'s market hall (category "covered", usually Monday to Saturday) counts as one of them, and a market hall and a street market of the same town are two entries, never one. Give their days and hours, checked on the town hall\'s own page or the market\'s own page, with that page in "url". ' + MARKETS_SHAPE;
const TODO_SHAPE = 'No markets (they have their own section) and no restaurants, cafés or bars (the host\'s own list). Same shape: {"items":[...]} with lat, lng, km_from_house, an icon and group as in the example. ' + HOURS_RULE;
export const TODO_RULE = 'Find 8 to 12 things to do within the radius that fit the host\'s taste: sights, nature, fun, culture. ' + TODO_SHAPE;
// The contacts a guest may need (guide-worker.mjs research, the quick search at the link). Until 3 Dec 2026 only two groups
// (urgent, health): a maker-built guide near la Bisbal del Penedès had no police, no town hall, no power cut line and no
// vet where Ca La Kimberly has them (the audit's gap 9). Now the four groups the engine knows (engine/src/modules/contacts/
// plan.js GROUPS), in the shape its page draws (README.md rules 12 to 15: "always" for 24 h, "link" {url, label} with a
// word of the guide). Real or nothing: an item no official source gives is left out. Spain's poison line needs no search:
// the generator adds it (engine/scripts/contacts-national.json).
export const EMERGENCY_RULE = 'Find the contacts a guest may need, in four groups with only these ids, most urgent first. "urgent": the national emergency number 112, the regional health advice line, the nearest hospital with an emergency department, and a vet with 24 h emergencies only when the clinic\'s own website says it takes emergencies at any hour. "health": the nearest pharmacy with its opening hours (with the area\'s on-duty pharmacy service, if there is one, as its "link" {"url": "...", "label": "dutyPharmacies"}) and the nearest health centre. "police": the police station that serves the house\'s town, with its name, its address and its phone from an official page (the force\'s own or the town hall\'s); where the force has an online page to report a theft or a loss, put it as the station\'s "link" {"url": "...", "label": "reportOnline"}. "town": the town hall of the house\'s municipality, with its phone and opening hours from its own official site, and the power distributor\'s fault line only when the distributor\'s own website says which company runs that municipality\'s network. Each contact has "id", "name" and "what" (what it is and when to use it), "phone" as dialled, "address" when it has one, "web" set to the official page its phone and hours come from, and either "schedule", rows shaped exactly {"days":["mon","tue","wed","thu","fri"],"open":"09:00","close":"14:00"}, or "always": true when it is open 24 hours. When no official source gives a contact, leave it out: never a guess, never a private person\'s number, never the host\'s. A group with no contact is left out. Same shape: {"groups":[{"id":"urgent","items":[...]}, ...]}.';

// The early research's own reach, the same for every host: wide enough for the farthest distance a host can choose
// (1 hour, 60 km); the build and the deck cut it to the host's distance. In a city (A.city), guests walk, bike or take
// the metro: the reach stays a city's.
export function earlyRules(A) {
  return A.city ? {
    markets: 'Find the markets within reach on foot, by bike or by public transport, nearest first: every market within about 3 km of the house (market halls, street markets, flea, antiques, craft and farmers\' markets), and up to 10 km only the notable ones (large or well known markets, big flea or antiques markets). ' + TOWN_MARKETS + ' In a city, go district by district the same way. Always at least the 4 nearest markets, at most 40 in all, nearest first. ' + MARKETS_SHAPE,
    todo: 'Find 10 to 14 things to do of every kind, never narrowed to one taste: sights, nature and parks, beaches when the sea is within reach, fun for families, culture, wine and food to discover. Most within about 5 km of the house, plus a few worth the trip by public transport, up to 15 km. ' + TODO_SHAPE,
  } : {
    markets: 'Find the markets around the house, nearest first: every market of every town and village within about 30 km by road (market halls, weekly street markets, flea, antiques, craft and farmers\' markets), and between 30 and 60 km only the notable ones (large or well known markets, the market halls of the bigger towns, big flea or antiques markets). ' + TOWN_MARKETS + ' Always at least the 4 nearest markets, at most 40 in all, nearest first. ' + MARKETS_SHAPE,
    todo: 'Find 10 to 14 things to do of every kind, never narrowed to one taste: sights, nature, beaches when the sea is within reach, fun for families, culture, wine and food to discover (wineries, producers to visit). Most within about 30 km by road, plus a few worth a longer drive, up to 60 km. ' + TODO_SHAPE,
  };
}

// How far events reach. Where guests drive: every event within 10 km of the house however small (hyper-local), and
// further out, up to the guide's radius, only the ones people travel to. In a city, where guests walk, bike or take the
// metro: small ones within 2 km (about 10 minutes by bike), the main ones within 8 km (about 30 minutes).
export const EV_REACH = { car: { near: 10 }, city: { near: 2, far: 8 } }, EV_MAIN = ['regional', 'major'];
// The early research's events: by car the main ones up to 60 km (the farthest a host can choose), cut at the build.
export const EV_EARLY = { near: 10, far: 60 };
// An event fits when it is close to the house, whatever its size, or within reach and one of the area's main ones.
// Unknown size or distance: kept (never removed on a guess).
export const evFits = (e, R) => typeof e.km_from_house !== 'number' || (e.km_from_house <= R.far && (e.km_from_house <= R.near || !e.scale || EV_MAIN.includes(e.scale)));

// A place's distance by road from the house, as the build and the maker write it (worker/host-places.mjs): about 1.3
// times the straight line. A place with no position: its own km_from_house; neither: null.
const num = x => typeof x === 'number' && Number.isFinite(x);
export const roadKm = (house, it) => house && num(+house.lat) && num(+house.lng) && it && num(it.lat) && num(it.lng) ? hav(+house.lat, +house.lng, it.lat, it.lng) * 1.3
  : it && num(it.km_from_house) ? it.km_from_house : null;
// The markets a guide shows: those within the host's distance (radius: the builder's answer), and always the `keep`
// nearest (product rule: at least 4 markets, nearest first), even farther. A market with no distance at all stays.
// Returns { markets, dropped } (the list in its own order).
export function inReach(markets, house, radius, keep = 4) {
  const list = Array.isArray(markets) ? markets : [], max = reachKm(radius);
  const at = list.map((m, i) => ({ m, i, km: roadKm(house, m) }));
  const nearest = new Set(at.filter(x => x.km != null).sort((a, b) => a.km - b.km || a.i - b.i).slice(0, keep).map(x => x.i));
  const kept = at.filter(x => x.km == null || x.km <= max || nearest.has(x.i)).map(x => x.m);
  return { markets: kept, dropped: list.length - kept.length };
}
// The events a guide starts with: as the monthly run keeps them (evFits), up to the host's distance. city: the city reach.
export function eventsInReach(items, radius, { city = false } = {}) {
  const list = Array.isArray(items) ? items : [], R = city ? EV_REACH.city : { near: EV_REACH.car.near, far: reachKm(radius) };
  const kept = list.filter(e => evFits(e, R));
  return { items: kept, dropped: list.length - kept.length };
}
// The markets a build lists for the host's maker (Yohann, 13 Nov 2026; since 22 Nov 2026 they stay in the guide): for an
// account billed in Europe, Google's "permanently closed" may only be shown to a person looking at the guide, never used
// by a job. So the build lists every market that has a Google id (gid) in a find-markets job of its own (result.held), and
// the host's maker asks Google about each one live, by itself, and takes a permanently closed one out of the guide
// (onboarding-site/src/editor.js, cmHeld). file: the built content/markets.json. Returns { file, held, categories }: the
// file without the listed markets (what a guide kept from 13 to 22 Nov, while they waited outside it; the build no longer
// uses it), the listed markets as they were, and their categories. Nothing listed: the same file.
export function holdMarkets(file) {
  const o = file && typeof file === 'object' ? file : {}, list = Array.isArray(o.markets) ? o.markets : [];
  const held = list.filter(m => m && m.gid), markets = list.filter(m => !(m && m.gid));
  if (!held.length) return { file: o, held: [], categories: [] };
  const cats = Array.isArray(o.categories) ? o.categories : [], of = l => cats.filter(c => l.some(m => m.category === c));
  return { file: { ...o, markets, ...(Array.isArray(o.categories) ? { categories: of(markets) } : {}) }, held,
    categories: [...new Set([...of(held), ...held.map(m => m.category).filter(Boolean)])] };
}
// What the build does with them since 22 Nov 2026: listed(file) is the job's result for the host's maker (null when no
// market has a Google id), inGuide saying that the markets it lists are in the guide, so the maker only ever takes one
// out; named(file, jid) is the guide's markets file as it is published: every market, and the job's id.
export function listed(file) {
  const h = holdMarkets(file);
  return h.held.length ? { kind: 'find-markets', held: true, inGuide: true, items: h.held, categories: h.categories } : null;
}
export const named = (file, jid) => ({ ...file, held: jid });
