// Which ride apps work near a house (README.md beside this file, "The ride apps"): one rule in one place, for the worker
// (worker/ride-apps.mjs), the generator (engine/scripts/apps-of.mjs) and the maker (pasted by onboarding-site/src/build.py,
// the import and export words taken out). Pure: no DOM. Every name starts with ax. apps: the list of apps.json.
// rows: the shared record, table ride_apps: [{ app, cities: [{ name, lat, lng }], checked_at, tried_at }].
// The rule itself (a city of the app's within a distance) is shared with the food delivery apps of Eat and drink:
// engine/src/apps-near.js. Tested in engine/scripts/transport-apps.test.mjs.
import { tpPlaced } from './pick.js';
import { anNear, anEntry } from '../../apps-near.js';

export const AX_KM = 12;   // km in a straight line from one of the app's cities' centres (the design, 16 Nov 2026)
// The apps that work near the house, in apps.json's order: [{ id, name, link, at }] (at: the date of the app's last
// sure search). A row with no sure search yet says nothing.
export const axNear = (house, rows, apps) => tpPlaced(house) ? anNear(house, rows, apps, AX_KM) : [];
// An app as content/transport.json holds it (its name is not translated).
export const axEntry = anEntry;
