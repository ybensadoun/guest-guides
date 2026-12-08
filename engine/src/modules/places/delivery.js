// Food delivery apps in Eat and drink (README.md beside this file, rule 36): which deliver near a house, an app as the guide
// holds it, and the apps the page shows. One rule in one place, for the worker (worker/ride-apps.mjs, its kind delivery),
// the generator (engine/scripts/apps-of.mjs), the maker (pasted by onboarding-site/src/build.py, the import and export
// words taken out) and the page (page.js). Pure: no DOM. Every name starts with dl. apps: the list of delivery.json.
// The rule itself (a city of the app's within a distance) is the ride apps' too: engine/src/apps-near.js.
// Tested in engine/scripts/places-delivery.test.mjs.
import { anNear, anEntry } from '../../apps-near.js';

export const DL_KM = 4;   // km in a straight line from one of the app's cities' centres: delivery does not reach a house in the countryside (main conversation, 8 Dec 2026)
// The apps that deliver near the house, in delivery.json's order: [{ id, name, link, at }]. A row with no sure search yet
// says nothing; a house with no position, none.
export const dlNear = (house, rows, apps) => anNear(house, rows, apps, DL_KM);
// An app as content/restaurants.json holds it, in delivery (its name is not translated).
export const dlEntry = anEntry;
// The apps a list's page shows: Eat and drink only (the list `eat`: never Nightlife or Things to do), each with a name and
// a web address; none, an empty list.
export const dlShown = (kind, data) => kind === 'eat' ? ((data && data.delivery) || []).filter(a => a && a.name && /^https?:\/\//.test(a.link || '')) : [];
