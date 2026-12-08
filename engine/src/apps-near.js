// Which apps serve a house, from a shared record of the cities each app serves: one rule for the ride apps of Getting around
// (modules/transport/apps.js, 12 km) and the food delivery apps of Eat and drink (modules/places/delivery.js, 4 km), each
// with its own list and its own distance; moved here from transport/apps.js on 8 Dec 2026 so that the two modules share
// it without one importing the other. Pure: no DOM; one import, hav.js (the straight line). Pasted into the maker by
// onboarding-site/src/build.py (the import and export words taken out). Every name starts with an.
// rows: the shared record, table ride_apps: [{ app, cities: [{ name, lat, lng }], checked_at, tried_at }].
// apps: a module's list of apps [{ id, name, link }]. Tested in engine/scripts/transport-apps.test.mjs and
// engine/scripts/places-delivery.test.mjs.
import { hav } from './hav.js';

const anDay = x => { const d = x ? new Date(x) : null; return d && !isNaN(d) ? d.toISOString().slice(0, 10) : ''; };
const anNum = v => v != null && v !== '' && Number.isFinite(+v);
// The apps whose record has a city within km of the house in a straight line, in the list's order: [{ id, name, link, at }]
// (at: the date of the app's last sure search). A row with no sure search yet says nothing; a house with no position, none.
export function anNear(house, rows, apps, km) {
  if (!house || !anNum(house.lat) || !anNum(house.lng) || !Array.isArray(apps)) return [];
  const rowOf = id => (rows || []).find(x => x && x.app === id);
  return apps.filter(a => { const r = rowOf(a.id); return r && r.checked_at && (r.cities || []).some(c => c && anNum(c.lat) && anNum(c.lng) && hav(+house.lat, +house.lng, +c.lat, +c.lng) <= km); })
    .map(a => ({ id: a.id, name: a.name, link: a.link, at: anDay((rowOf(a.id) || {}).checked_at) }));
}
// An app as a guide holds it (its name is not translated): content/transport.json apps, content/restaurants.json delivery.
export const anEntry = (a, at = '') => ({ id: a.id, name: a.name, link: a.link, src: { from: 'search', at: a.at || at } });
