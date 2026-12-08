// Ride apps (Uber, Cabify, Bolt, Freenow) in Getting around (engine/src/modules/transport/README.md, "The ride apps"). Yohann,
// 16 Nov 2026: "you would select apps that work for ride sharing"; "we suggest apps: uber, cabify etc.. and they approve".
// The design, 16 Nov 2026, as rail-brands.mjs: one question for all the apps (the cities of Spain where each offers rides
// today, from the company's own pages first), kept in one shared record (table ride_apps, one row per app, the worker's
// only), renewed on a request only when older than 30 days (7 days after a search that was not sure); a sure answer
// replaces a list, anything else changes nothing. A city's position is GeoNames' (place, the worker's gazetteer), never
// Claude's: Claude's rough point only says where to look, and a city GeoNames does not find there is dropped. Unlike iryo
// and Ouigo, a new list does not rewrite other guides: an app is the host's choice once approved.
// Food delivery apps (Glovo, Uber Eats, Just Eat) in Eat and drink, the same way (engine/src/modules/places/README.md, rule
// 36; Yohann, 10 Nov 2026: "Food delivery apps, the same way"; built 8 Dec 2026): a second kind of the same machine, with
// its own list (places/delivery.json), its own question (the cities and towns where each delivers food today) and its own
// distance (4 km, places/delivery.js), kept in the same table, one row per app id (the ids never meet the ride apps'),
// with the same limits. Every function takes the kind (rides, the default, or delivery); for rides nothing changed.
// Food delivery is a part of the launch desk (restaurants/delivery) on in no country until the table's check accepts its
// ids (worker/README.md): its callers ask only when the part is on. A save the table refuses (a delivery row before that
// change) is used for the request and held in memory for 7 days, so the question is not asked again at every request; the
// failure is logged once (rides: as before, no hold).
// Tested in worker/test/ride-apps.test.mjs with a fake Claude, a fake database and a fake town reader.
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tpBrandsStale, tpPlaced } from '../engine/src/modules/transport/pick.js';
import { axNear, axEntry } from '../engine/src/modules/transport/apps.js';
import { dlNear, dlEntry } from '../engine/src/modules/places/delivery.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const APPS = JSON.parse(readFileSync(resolve(ROOT, 'engine/src/modules/transport/apps.json'), 'utf8')).apps;
export const DELIVERY = JSON.parse(readFileSync(resolve(ROOT, 'engine/src/modules/places/delivery.json'), 'utf8')).apps;
// The two kinds: their list, how the question names them, the near rule and an entry as a guide holds it, the words of the
// log and of the editor's job (hosts may see the job's words: never Claude or a web search), and whether a refused save is
// held in memory (hold). The cost of one question for either kind: one web search answer for the whole list, about the
// price of one station lookup (no measured figure yet; expected like the ride apps' question), at most once in 30 days.
export const KINDS = {
  rides: { list: APPS, near: (h, rows) => axNear(h, rows, APPS).map(a => axEntry(a)), log: 'ride apps', check: 'Checking ride apps', one: 'ride app', many: 'ride apps', none: 'No ride app works near the house', hold: false,
    ask: n => `You check in which cities of Spain ${n} ride and taxi apps offer rides today, for the "Getting around" page of holiday homes' guest guides.`,
    each: 'For each app, list the cities of Spain where it offers rides today.', extra: ' An app that books the town\'s own taxis counts like one with its own drivers.' },
  delivery: { list: DELIVERY, near: (h, rows) => dlNear(h, rows, DELIVERY).map(a => dlEntry(a)), log: 'delivery apps', check: 'Checking delivery apps', one: 'delivery app', many: 'delivery apps', none: 'No delivery app delivers near the house', hold: true,
    ask: n => `You check in which cities and towns of Spain ${n} food delivery apps deliver food today, for the "Eat and drink" page of holiday homes' guest guides.`,
    each: 'For each app, list the cities and towns of Spain where it delivers food today (restaurant meals brought to the door).', extra: '' },
};
const kindOf = k => KINDS[k] || KINDS.rides;
// Rows a refused save left in memory, by kind: { at, rows }, used as the record for 7 days (hold), then asked again.
const HELD = {};
export const MIN_CITIES = 2;
const SELECT = 'app,cities,sources,checked_at,tried_at,usd';
const isUrl = u => { try { return /^https?:$/.test(new URL(String(u)).protocol); } catch (e) { return false; } };
const num = v => typeof v === 'number' && Number.isFinite(v);

export function appsPrompt(kind = 'rides') {
  const K = kindOf(kind), L = K.list;
  return `${K.ask(L.length)}
The apps: ${L.map(a => `"${a.id}": ${a.name}`).join('; ')}.
${K.each} Sources in this order: the company's own pages first (its list of cities, its city pages), then, only to confirm, another recent reliable page.${K.extra} A city that is announced but not served today is not a city of the app. Never a guess. When you cannot confirm an app's list, give "sure": false for it.
For each city give its name and a rough position (lat, lng, two decimals: it only says where to look for the town in our own gazetteer).
Return only JSON:
{${L.map(a => `"${a.id}":{"sure":true,"cities":[{"name":"","lat":0,"lng":0}],"sources":[""]}`).join(',')}}`;
}

// The answer read, app by app: { sure: true, cities: [{ name, lat, lng }] (rough), sources } or { sure: false, why }.
export function readApps(out, kind = 'rides') {
  const res = {};
  for (const { id } of kindOf(kind).list) {
    const a = out && typeof out === 'object' ? out[id] : null, no = why => { res[id] = { sure: false, why }; };
    if (!a || a.sure !== true) { no('not sure'); continue; }
    const cities = (Array.isArray(a.cities) ? a.cities : []).filter(c => c && String(c.name || '').trim() && num(+c.lat) && num(+c.lng)).map(c => ({ name: String(c.name).trim().slice(0, 80), lat: +c.lat, lng: +c.lng }));
    const sources = [...new Set((Array.isArray(a.sources) ? a.sources : []).filter(isUrl).map(String))].slice(0, 8);
    if (!sources.length) { no('no source'); continue; }
    if (cities.length < MIN_CITIES) { no(`${cities.length} cities`); continue; }
    res[id] = { sure: true, cities, sources };
  }
  return res;
}

// The shared rows, renewed when one is stale (or force) with one question, the cities placed by GeoNames (place(cities):
// the same cities with GeoNames' positions, those it could not find left out), then saved. Returns { rows, changed, asked,
// answer, usd }. Never throws. ask null (no research, the visitors' budget spent): nothing asked, the kept rows.
// kind: 'rides' (default) or 'delivery'; rows of the other kind are read with them and left as they are.
export async function refreshApps({ rest, ask, place, now = new Date(), log = () => {}, meter = { usd: 0 }, force = false, dry = false, kind = 'rides' } = {}) {
  const K = kindOf(kind), LIST = K.list, W = K.log;
  let rows = [];
  try { rows = (await rest(`/rest/v1/ride_apps?select=${SELECT}`)) || []; }
  catch (e) { log(`  ${W}: the record could not be read:`, e.message); return { rows: [], changed: [], asked: false }; }
  // A refused save held in memory (K.hold, 7 days): its rows stand for the record where the table has none newer.
  const held = K.hold && HELD[kind] && +new Date(now) - HELD[kind].at < 7 * 864e5 ? HELD[kind] : null;
  if (held) for (const h of held.rows) { const i = rows.findIndex(r => r && r.app === h.app), r = rows[i];
    if (!r) rows.push(h); else if (!(r.checked_at && r.checked_at >= (h.checked_at || ''))) rows[i] = h; }
  const rowOf = id => rows.find(r => r && r.app === id) || null;
  if (!ask || !(force || LIST.some(a => tpBrandsStale(rowOf(a.id), now)))) return { rows, changed: [], asked: false };
  const at = new Date(now).toISOString(), before = meter.usd || 0;
  let out = null;
  try { out = await ask(appsPrompt(kind)); } catch (e) { log(`  ${W} not asked or no answer:`, e.message); }
  const usd = +((meter.usd || 0) - before).toFixed(4), answer = readApps(out, kind), changed = [], next = [];
  let refused = 0;
  for (const { id } of LIST) {
    let a = answer[id];
    if (a.sure) {
      let placed = [];
      try { placed = (await place(a.cities)) || []; } catch (e) { log(`  ${W}: the cities not placed:`, e.message); }
      placed = placed.filter(c => c && c.name && num(c.lat) && num(c.lng));
      a = answer[id] = placed.length >= MIN_CITIES ? { ...a, cities: placed } : { sure: false, why: `${placed.length} cities placed` };
    }
    const old = rowOf(id);
    const row = a.sure ? { app: id, cities: a.cities, sources: a.sources, checked_at: at, tried_at: at, usd } : { ...(old || { app: id, cities: [], sources: [], checked_at: null }), app: id, tried_at: at, usd };
    if (a.sure && JSON.stringify((old && old.checked_at ? old.cities : []).map(c => c.name).sort()) !== JSON.stringify(a.cities.map(c => c.name).sort())) changed.push(id);
    next.push(row);
    if (!dry) {
      try { await rest('/rest/v1/ride_apps?on_conflict=app', { method: 'POST', body: a.sure ? row : { app: id, tried_at: at, usd }, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } }); }
      catch (e) { refused++; if (!K.hold) log(`  ${W}: ${id} not saved:`, e.message); else if (refused === 1 && !HELD[kind]) log(`  ${W}: not saved (${e.message}); the answer is used and held in memory for 7 days, not asked again meanwhile`); }
    }
  }
  if (K.hold && refused) HELD[kind] = { at: +new Date(now), rows: next.map(r => ({ ...r })) };
  else if (K.hold && !dry) delete HELD[kind];
  log(`  ${W}: ${LIST.map(({ id }) => `${id} ${answer[id].sure ? answer[id].cities.length + ' cities' : 'not sure (' + answer[id].why + ')'}`).join(', ')}${usd ? `, about ${usd.toFixed(2)} USD` : ''}${dry ? ' (dry run, nothing written)' : ''}`);
  return { rows: next, changed, asked: true, answer, usd };
}

// The apps that work near a point, as a guide holds them.
export const appsNear = (house, rows, kind = 'rides') => tpPlaced(house) ? kindOf(kind).near(house, rows) : [];

// The editor's job (find-transport, params.what === 'apps', or 'delivery' with kind 'delivery'): the apps near this
// guide's house, in result.apps; nothing written into the guide. Messages hosts may see never name Claude or a web search.
// on(house): whether the kind's part is on for this house (the launch desk); off, nothing asked, nothing read of the record,
// an empty list.
export async function appsJob(j, jp, { rest, ask, place, now = new Date(), log = () => {}, meter = { usd: 0 }, kind = 'rides', on = null } = {}) {
  const K = kindOf(kind);
  await jp({ message: K.check });
  const g = kind === 'rides' ? null : ((await rest('/rest/v1/guides?select=content,draft&id=eq.' + j.guide_id)) || [])[0];
  const pre = g ? (((g.draft && g.draft.content ? g.draft.content : g.content) || {}).files || {}).house || {} : null;
  if (on && !(await on(pre || {}))) { await jp({ status: 'done', message: K.none, result: { apps: [] }, finished_at: new Date().toISOString() }); return []; }
  const r = await refreshApps({ rest, ask, place, now, log, meter, kind });
  const g2 = g || ((await rest('/rest/v1/guides?select=content,draft&id=eq.' + j.guide_id)) || [])[0];
  const c = (g2 && (g2.draft && g2.draft.content ? g2.draft.content : g2.content)) || {}, h = (c.files || {}).house || {};
  const apps = appsNear(h, r.rows, kind);
  await jp({ status: 'done', message: apps.length ? `${apps.length} ${apps.length === 1 ? K.one : K.many} near the house` : K.none, result: { apps }, finished_at: new Date().toISOString() });
  return apps;
}
