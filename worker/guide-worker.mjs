#!/usr/bin/env node
// Guide worker: runs on Yohann's computer while it is on (interim, see docs/plan-accounts-and-publishing.md), and is
// ready for a small server (docs/plan-worker-on-server.md, worker/Dockerfile).
// Watches the database for guides a host has queued, builds each one and writes the result back.
//   node worker/guide-worker.mjs            keep running, build guides as they arrive
//   node worker/guide-worker.mjs --once     build whatever is queued now, then stop
//   node worker/guide-worker.mjs --find find-todo --slug <slug>   one Find more search, printed, written nowhere
// Settings live in worker/.env.local (never committed) or in the environment. See worker/README.md.
import { readFileSync, existsSync, mkdirSync, writeFileSync, readdirSync, statSync, rmSync } from 'node:fs';
import { resolve, dirname, join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { spawnSync, spawn } from 'node:child_process';
import { hav, nameOf, sameName, locateItem } from './places.mjs';
import { checkResearch } from './research-check.mjs';   // the research's check: Google locates, our own sources fill
import { hostPlaces, placesOf } from './host-places.mjs';   // a host's own places: located by Google, filled from our own table
import { townPoint, municipalityAt, overtureTaxis, gazetteer, featureFor } from './place-facts.mjs';   // the house's town in GeoNames, when its position is Google's; the municipality it lies in
import { researchPrompt, HOURS_RULE, MARKETS_RULE, QUICK_MARKETS, TODO_RULE, EMERGENCY_RULE, earlyRules, EV_REACH, EV_MAIN, EV_EARLY, evFits, inReach, eventsInReach, listed, named } from './research-brief.mjs';   // the research's brief, how far it reaches
import { makeStore, mergeFacts } from './place-store.mjs';
import { makeSweep } from './sweep-photos.mjs';
import { cardWords, applyWords, localNames } from './card-words.mjs';   // a found place's description and kind in the maker's languages (the deck's cards)
import { countryOf, readLaunch, launchFor } from './launch.mjs';   // what is on for a house's country (the launch desk)
import { planOfGuide, NOT_IN_PLAN } from './plans.mjs';   // does the house's plan include this paid work (the one table, engine/src/plans.json)
import { argOf } from './args.mjs';   // an option's value on the command line, '' when it is not given
import { repairSite } from '../engine/scripts/host-text.mjs';   // the host's own words repaired before the content check (dashes, ¿ ¡, l·l, „…“)
import { placeFactsJob } from './place-job.mjs';   // a place added or found in the editor gets its facts (job place-facts)
import { txPick } from '../engine/src/modules/transport/taxis.js';   // the taxis a house is offered, from our open directory (Getting around)
import { normSchedule, normGroups } from './hours-shape.mjs';   // a research's opening hours in the guide's one shape (markets, places, contacts)
import { appsJob, refreshApps, appsNear, appsPrompt, readApps, APPS, DELIVERY } from './ride-apps.mjs';   // Uber, Cabify, Bolt, Freenow (find-transport, what: apps); Glovo, Uber Eats, Just Eat (what: delivery)
import { brandsJob, refreshBrands, applyToFiles, brandsList, hsStations, brandsPrompt, readBrands } from './rail-brands.mjs';   // iryo and Ouigo on high speed stations (find-transport, what: brands)
import { makeTranslate } from './translate.mjs';   // the translation's parts, asked side by side, a cut answer asked again in halves
import { makeDraftLane, firstDraftJob, storageFor } from './first-draft.mjs';   // job first-draft: a guide from the answers, nothing paid, in a lane of its own
import { finishOf, finishMerge, finishSave, FINISH_FAILED } from './finish-merge.mjs';   // "Finish my guide" on a first draft: the build merged with the host's draft
import { gainTags } from './event-tags.mjs';   // an automatic event found again gains "for kids" or "dogs" when a source now says so
import { pairsOf, laterRow, askedOf, mapOf, leftOver, fillContent, langsOf, retryOf, waiting } from './translate-after.mjs';   // the host's language first, the other languages after the build (8 Dec 2026)
import { makeAlert } from './alert.mjs';   // a problem recorded and, within limits, emailed to the owner (we are told when something breaks)

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '..');
const env = { ...process.env };
const envFile = resolve(HERE, '.env.local');
if (existsSync(envFile)) for (const l of readFileSync(envFile, 'utf8').split('\n')) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^['"]|['"]$/g, ''); }
const URL_ = (env.SUPABASE_URL || 'https://dmoxszfwulolqkgxtxcp.supabase.co').replace(/\/$/, '');
const KEY = env.SUPABASE_SERVICE_KEY;
// Google Places key (Guest Guides/.env, git-ignored): Find more locates each suggested place on Google. Without it, suggestions are not located.
const rootEnv = resolve(ROOT, '.env');
if (existsSync(rootEnv)) for (const l of readFileSync(rootEnv, 'utf8').split('\n')) { const m = l.match(/^\s*(GOOGLE_PLACES_KEY)\s*=\s*(.*?)\s*$/); if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^['"]|['"]$/g, ''); }
const AUTO_PUBLISH = env.AUTO_PUBLISH !== '0';          // test phase: a built guide goes live at once. Set AUTO_PUBLISH=0 to review first.
const RESEARCH = env.RESEARCH || 'skip';                 // skip | cli | api  (research and translation with the `claude` command, or with the Claude API)
const RESEARCHING = RESEARCH === 'cli' || RESEARCH === 'api';   // builds research and translate (jobs from the editor always do)
const POLL = Math.max(3, +env.POLL_SECONDS || 10) * 1000;
const ONCE = process.argv.includes('--once');
if (!KEY) { console.error('Missing SUPABASE_SERVICE_KEY. Put it in worker/.env.local (see worker/README.md).'); process.exit(1); }

const log = (...a) => console.log(new Date().toLocaleString('sv-SE'), ...a);   // date and time: the log file spans days
// RESEARCH=api: the Claude API with the worker's own key (worker/claude-api.mjs), for a server. Otherwise the `claude` command.
// A host's places get their facts from a chain of their own (worker/host-places.mjs): Haiku 5.5 at low effort, once more at
// medium for a place that gave nothing, on the same ledger, so the day's limit counts them with the rest.
let claudeApi = null, placeAsk = null, placeAgain = null;
if (RESEARCH === 'api') {
  if (!env.WORKER_ANTHROPIC_KEY) { console.error('RESEARCH=api needs WORKER_ANTHROPIC_KEY, the worker\'s own Claude API key (worker/.env.local or the environment).'); process.exit(1); }
  try { const { makeClaude } = await import('./claude-api.mjs'), ledger = { spentToday: costToday, record: costRecord };
    claudeApi = makeClaude(env, log, ledger);
    const chain = effort => makeClaude({ ...env, RESEARCH_MODEL: 'claude-haiku-5-5', TRANSLATE_MODEL: 'claude-haiku-5-5', RESEARCH_EFFORT: effort, RESEARCH_MAX_SEARCHES: '3' }, log, ledger);
    placeAsk = chain('low'); placeAgain = chain('medium'); }
  catch (e) { console.error('RESEARCH=api needs the Claude SDK once: npm ci --prefix worker (' + e.message.slice(0, 120) + ')'); process.exit(1); }
}
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };
// A dropped connection ("fetch failed") is retried a few times instead of failing the whole guide.
async function fetchRetry(url, init, tries = 4) {
  for (let i = 1; ; i++) {
    try { return await fetch(url, init); }
    catch (e) { if (i >= tries) throw new Error(`${e.message} (${new URL(url).pathname.split('/').slice(0, 4).join('/')}, ${tries} tries)`); await new Promise(r => setTimeout(r, 1500 * i)); }
  }
}
async function rest(path, o = {}) {
  const r = await fetchRetry(URL_ + path, { method: o.method || 'GET', headers: { ...H, ...(o.headers || {}) }, body: o.body === undefined ? undefined : (typeof o.body === 'string' ? o.body : JSON.stringify(o.body)) });
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = t; }
  if (!r.ok) throw new Error(`${o.method || 'GET'} ${path.split('?')[0]} -> ${r.status} ${typeof j === 'string' ? j : JSON.stringify(j)}`.slice(0, 400));
  return j;
}
// What Claude costs, kept in the database (events, kind claude_cost): the day limit (RESEARCH_USD_PER_DAY) adds it up
// before each question, so a restart or an update does not start the day again at zero, and every process counts. Each
// budget counts its own: the worker and one-off commands "daily", the monthly run "monthly" (RESEARCH_BUDGET, set by
// worker/monthly.mjs with its own, higher limit).
async function costToday() {
  const d = new Date(); d.setUTCHours(0, 0, 0, 0);
  const rows = await rest(`/rest/v1/events?select=usd:data->>usd&kind=eq.claude_cost&data->>budget=eq.${env.RESEARCH_BUDGET || 'daily'}&created_at=gte.${d.toISOString()}`);
  return (rows || []).reduce((s, r) => s + (+r.usd || 0), 0);
}
function costRecord(usd, info) { return rest('/rest/v1/events', { method: 'POST', body: { kind: 'claude_cost', data: { budget: env.RESEARCH_BUDGET || 'daily', usd: +usd.toFixed(4), ...info } }, headers: { Prefer: 'return=minimal' } }); }
const patch = (id, body) => rest('/rest/v1/guides?id=eq.' + id, { method: 'PATCH', body, headers: { Prefer: 'return=minimal' } });
const sweepPhotos = makeSweep({ url: URL_, headers: H, rest, fetchRetry, log });   // photos of deleted houses (worker/sweep-photos.mjs)
// The host's screen says "We have been told" when a build fails: problem() makes it true (worker/alert.mjs, the kinds in
// worker/README.md, "When something breaks"). It never throws, so it is called without waiting where nothing depends on it.
const problem = makeAlert({ rest, env, fetch: (...a) => fetch(...a), log });
// A crash is told before the process goes (Docker starts it again); a promise nobody waited for is told and the worker
// goes on. The alert gets 5 seconds at most.
let crashing = false;
const crashTold = (how, e) => Promise.race([problem('worker_crash', `${how}: ${(e && e.stack) || e}`), new Promise(r => setTimeout(r, 5000).unref())]);
process.on('uncaughtException', async e => { log('CRASH, uncaught exception:', (e && e.stack) || e); if (crashing) return; crashing = true; await crashTold('uncaught exception', e); process.exit(1); });
process.on('unhandledRejection', e => { log('unhandled rejection:', (e && e.stack) || e); crashTold('unhandled rejection', e); });
let lastSay = Promise.resolve();   // status messages go out in order, and the final result waits for them
const say = (id, message) => { lastSay = lastSay.then(() => patch(id, { message }).catch(() => {})); };

function run(cmd, args, o = {}) {
  const r = spawnSync(cmd, args, { cwd: o.cwd || ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: o.timeout || 600000, input: o.input });
  if (r.error) throw new Error(`${cmd} failed: ${r.error.message}`);
  if (r.status !== 0 && !o.allowFail) throw new Error(`${cmd} ${args.slice(0, 2).join(' ')} exited ${r.status}: ${(r.stderr || r.stdout || '').trim().split('\n').slice(-6).join(' | ')}`.slice(0, 600));
  return r;
}

// Claude runs (research, translation) go through this one: the worker stays free meanwhile, so several searches
// from the editor run side by side instead of one after another.
function runAsync(cmd, args, o = {}) {
  return new Promise((res, rej) => {
    const ch = spawn(cmd, args, { cwd: o.cwd || ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    ch.stdout.on('data', d => { out += d; }); ch.stderr.on('data', d => { err += d; });
    const t = setTimeout(() => ch.kill('SIGTERM'), o.timeout || 600000);
    ch.on('error', e => { clearTimeout(t); rej(new Error(`${cmd} failed: ${e.message}`)); });
    ch.on('close', code => { clearTimeout(t); res({ status: code, stdout: out, stderr: err }); });
  });
}

/* ---------- Claude research and translation (optional) ---------- */
// One question to Claude, with the web (research) or without (translation): the Claude API when RESEARCH=api, else the
// `claude` command on this computer. Returns the text of the answer.
async function claudeAsk(prompt, { web = false, what = '', meter = null, searches = 0 } = {}) {
  if (claudeApi) return claudeApi(prompt, { web, what, meter, searches });
  const r = await runAsync('claude', web ? ['-p', prompt, '--allowedTools', 'WebSearch,WebFetch', '--max-turns', '40'] : ['-p', prompt], { timeout: web ? 900000 : 600000 });
  return r.stdout || '';
}
async function claudeJson(prompt, what, meter, searches) {
  const out = (await claudeAsk(prompt, { web: true, what, meter, searches })).trim();
  const a = out.indexOf('{'), b = out.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error(`Claude returned no JSON for ${what}`);
  try { return JSON.parse(out.slice(a, b + 1)); } catch (e) { throw new Error(`Claude's JSON for ${what} did not parse`); }
}
// The brief (researchPrompt), its rules and how far the research reaches: worker/research-brief.mjs.
// What research may write: tags, flags and groups the guide knows, places with a position, market categories it has a label for.
function researchTools() {
  const en = JSON.parse(readFileSync(join(ROOT, 'engine/src/i18n/en.json'), 'utf8'));
  const tagsOk = Object.keys(en).filter(k => k.startsWith('t_')).map(k => k.slice(2)), flagsOk = JSON.parse(readFileSync(join(ROOT, 'engine/src/flags.json'), 'utf8')).flags;   // warnings only, not the f_ filter labels
  const groupsOk = JSON.parse(readFileSync(join(ROOT, 'engine/src/groups.json'), 'utf8')).groups;   // quick filters with a label
  // A group without a label would show as "g_culture": map near words to a real group, drop the rest. Tone follows the group.
  const fixGroup = o => { if (typeof o.group !== 'string' || !Array.isArray(o.tags) && !('km_from_house' in o)) return;
    const g = o.group in groupsOk ? o.group : /cultur|museum|histor|heritage|town|village|castle|monument/.test(o.group) ? 'sights' : /natur|park|hike|walk|garden|mountain|outdoor/.test(o.group) ? 'nature' : /beach|coast|sea/.test(o.group) ? 'beach' : /fun|kid|family|sport|activit/.test(o.group) ? 'fun' : /wine|cava|winer/.test(o.group) ? 'wine' : null;
    if (g) { o.group = g; o.tone = groupsOk[g]; } else delete o.group; };
  const keep = (o, k, ok) => { if (Array.isArray(o[k])) o[k] = o[k].filter(x => ok.includes(x)); };
  const clean = (x) => { if (Array.isArray(x)) x.forEach(clean); else if (x && typeof x === 'object') { keep(x, 'tags', tagsOk); keep(x, 'flags', flagsOk); fixGroup(x); Object.values(x).forEach(clean); } return x; };
  const hasPos = x => x && typeof x.lat === 'number' && typeof x.lng === 'number';
  const catsOk = Object.keys(en).filter(k => k.startsWith('cat_')).map(k => k.slice(4));
  const catFix = c => catsOk.includes(c) ? c : (/fair|festival|swap|event/.test(c || '') ? 'events' : /cover|hall|indoor/.test(c || '') ? 'covered' : /flea|second|vintage/.test(c || '') ? 'flea' : /antiq|craft/.test(c || '') ? 'antiques' : 'street');
  // An event's start and end times: HH:MM, or left out ("6.30" and "18h00" are fixed, anything else dropped).
  const hhmm = x => { const m = /^(\d{1,2})[:.h](\d{2})$/.exec(String(x ?? '').trim()); return m && +m[1] < 24 && +m[2] < 60 ? m[1].padStart(2, '0') + ':' + m[2] : null; };
  const located = o => {
    for (const k of ['markets', 'items']) if (Array.isArray(o[k])) o[k] = o[k].filter(hasPos);   // places without coordinates cannot be shown on the map
    for (const it of o.items || []) for (const d of it.dates || []) for (const k of ['time', 'until']) if (k in d) { const v = hhmm(d[k]); if (v) d[k] = v; else delete d[k]; }
    if (Array.isArray(o.markets)) { o.markets.forEach(m => { m.category = catFix(m.category); }); o.categories = catsOk.filter(c => o.markets.some(m => m.category === c)); }
    return o;
  };
  const allowed = `Where an item has "tags", "flags" or "group", use ONLY these values. tags: ${tagsOk.join(', ')}. flags: ${flagsOk.join(', ')}. group: ${Object.keys(groupsOk).join(', ')}. Leave out any that do not fit.`;
  return { clean, located, allowed, normSchedule };
}
// A part already in outDir (areaResearch) is not searched again. id: the guide whose progress message follows the research
// (none for an area or a research job). opt.meter adds up what it costs; opt.parts, opt.rules and opt.searches change which parts
// are searched, in what order, how, and with how many web searches; opt.together asks them side by side (the quick search at the
// listing link: small questions; the big ones stay one after the other, within the API's tokens per minute). opt.onPart(kind)
// runs as soon as a part is written. opt.early: the brief of the research that starts before the host answers (no distance,
// no interests of the host: research-brief.mjs).
async function research(A, outDir, id, opt = {}) {
  mkdirSync(outDir, { recursive: true });
  const { clean, located, allowed, normSchedule } = researchTools();
  const jobs = [
    ['markets', MARKETS_RULE],
    ['todo', TODO_RULE],
    ['emergency', EMERGENCY_RULE],   // the four groups the engine knows (research-brief.mjs, 3 Dec 2026)
  ];
  const list = opt.parts ? opt.parts.map(p => jobs.find(j => j[0] === p)).filter(Boolean) : jobs;
  const one = async ([kind, rules0]) => {
    if (existsSync(join(outDir, kind + '.json'))) return;
    if (id) say(id, `Researching: ${kind}`);
    const rules = (opt.rules || {})[kind] || rules0;
    try { const o = located(clean(await claudeJson(researchPrompt(kind, A, rules + ' ' + allowed, { early: !!opt.early }), kind, opt.meter, (opt.searches || {})[kind]))); for (const k of ['markets', 'items']) (o[k] || []).forEach(normSchedule); normGroups(o); writeFileSync(join(outDir, kind + '.json'), JSON.stringify(o, null, 1)); if (opt.onPart) await opt.onPart(kind); }
    catch (e) { log(`  research ${kind} skipped:`, e.message); if (opt.thin) opt.thin.push(`research ${kind} skipped: ${e.message}`); }   // opt.thin: a build's list for build_thin
  };
  if (opt.together) await Promise.all(list.map(one)); else for (const j of list) await one(j);
}
// Translation by Claude, returned as {"<source text>": {"es": "...", ...}}: worker/translate.mjs splits the texts into parts
// (at most 40 texts and about 6,000 characters each), asks up to TRANSLATE_AT_ONCE (default 4) side by side and asks a cut
// answer again in halves. A text that does not come back stays as it is (Claude down, the day's budget spent): a search or
// a build is never lost for it. onPart(done, all) for progress.
const translateParts = makeTranslate({ ask: claudeAsk, log, atOnce: +env.TRANSLATE_AT_ONCE || 4 });
async function translate(texts, langs, srcLang, onPart, meter = null) { return translateParts(texts, langs, srcLang, onPart, meter); }
// A text in all of a guide's languages is an object like {"en": "...", "es": "..."}: i18nOf lists those inside x, fill adds
// the languages they miss from a translation map (by their text in src) and says how many it added.
const LANGS = ['en', 'es', 'fr', 'ca', 'de', 'nl'];
const isI18 = o => !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length > 0 && Object.keys(o).every(k => LANGS.includes(k));
const i18nOf = x => { const out = [], walk = y => { if (Array.isArray(y)) y.forEach(walk); else if (y && typeof y === 'object') { if (isI18(y)) out.push(y); else Object.values(y).forEach(walk); } }; walk(x); return out; };
const fill = (objs, map, langs, src) => { let n = 0; for (const o of objs) { const t = map[o[src]]; if (t) for (const l of langs) if (!o[l] && t[l]) { o[l] = t[l]; n++; } } return n; };

/* ---------- Build one guide ---------- */
async function upload(guideId, localRoot) {
  const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? (f === 'vendor' ? [] : walk(p)) : [p]; });
  const types = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.gif': 'image/gif', '.ico': 'image/x-icon' };
  let n = 0;
  for (const p of existsSync(localRoot) ? walk(localRoot) : []) {
    const ct = types[extname(p).toLowerCase()]; if (!ct) continue;            // images only: the guide's data lives in the database
    const rel = relative(localRoot, p).split('\\').join('/');
    const r = await fetchRetry(`${URL_}/storage/v1/object/guide-assets/${guideId}/${rel}`, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': ct, 'x-upsert': 'true' }, body: readFileSync(p) });
    if (!r.ok) throw new Error(`Image upload failed for ${rel}: ${r.status}`);
    n++;
  }
  return n;
}

async function build(g) {
  const A = { ...(g.answers || {}) }, id = g.id, tmp = 'w-' + id.slice(0, 8), siteDir = resolve(ROOT, 'sites', tmp), job = resolve(HERE, 'jobs', id);
  const FD = await finishOf(g, A, { rest, log });   // a first draft being finished (answers._fd): null for every other guide, with no request
  if (!g.slug) throw new Error('This guide has no web address yet.');
  if (!A.lat || !A.lng) throw new Error('We do not know where the house is yet. Add its location in the first step.');
  // A house whose listing gave no position has Google's position of its town (the builder's deck searched it), which may be
  // kept 30 days only: pos { from: 'google', at }. Its town in GeoNames, near that point, gives one of ours to keep, before
  // anything is worked out from it; none found, the build goes on with Google's and content/house.json carries pos, so
  // the weekly renewal (worker/renew-positions.mjs) keeps it in time.
  if (A.pos && A.pos.from === 'google') {
    const t = await townPoint(A.town, { lat: +A.lat, lng: +A.lng }, { log: (...a) => log(' ', ...a) });
    if (t) { A.lat = t.lat; A.lng = t.lng; delete A.pos; log(`  the house's position: ${t.name} in GeoNames, ${Math.round(t.metres)} m from Google's (ours to keep)`); }
    else log(`  the house's position: Google's town search of ${A.pos.at || '?'}, no town of that name in GeoNames near it (kept with its date, renewed weekly)`);
  }
  rmSync(job, { recursive: true, force: true }); rmSync(siteDir, { recursive: true, force: true });
  mkdirSync(join(job, 'src'), { recursive: true });
  // The taxis of our open directory around the house (free): the generator writes the host's approved ones, or the nearest
  // when the host never saw them (engine/scripts/taxis-of.mjs). No list on any error: a build never fails for it.
  A._taxisFound = await within(taxisAt({ lat: A.lat, lng: A.lng }), 120000, []);
  // What is on for the house's country (worker/launch.mjs): the generator is handed the same word in launch.json.
  const LA = launchFor(await readLaunch(rest), countryOf(A));
  writeFileSync(join(job, 'src/launch.json'), LA.file());
  A._appsFound = LA.on('transport/apps') ? await appsAt(A, RESEARCHING ? appsAsk({ usd: 0 }) : null) : [];   // the ride apps near the house: the host's approved ones win (engine/scripts/apps-of.mjs)
  A._deliveryFound = LA.on('restaurants/delivery') ? await appsAt(A, RESEARCHING ? deliveryAsk({ usd: 0 }) : null, { usd: 0 }, 'delivery') : [];   // food delivery apps near the house, only where the part is on (on in no country today): the host's approved ones win (apps-of.mjs)
  const remote = (A._remote || []).filter(u => u && u.src && String(u.src).startsWith('https://a0.muscache.com/'));
  const clean = { ...A }; delete clean._remote; delete clean._uploads;
  writeFileSync(join(job, 'src/host.json'), JSON.stringify({ answers: clean }));
  // The host's own images (sent to the guide's storage when they published): into the generator's uploads/ and assets/.
  const own = (A._uploads || []).filter(u => u && typeof u.path === 'string' && (u.path.startsWith(id + '/host/') || u.path.startsWith(id + '/covers/')) && /^[\w./-]+\.jpg$/.test(u.path));
  if (own.length) { mkdirSync(join(job, 'src/uploads'), { recursive: true }); mkdirSync(join(job, 'src/assets'), { recursive: true }); }
  for (const [i, u] of own.entries()) {
    const r = await fetchRetry(`${URL_}/storage/v1/object/guide-assets/${u.path}`, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } }).catch(e => ({ ok: false, status: e.message }));
    if (!r.ok) { log('  host image not downloaded:', u.path, r.status); continue; }
    const aid = 'host-' + String(i).padStart(2, '0');
    writeFileSync(join(job, 'src/assets', aid + '.jpg'), Buffer.from(await r.arrayBuffer()));
    // made: 'ai' for a drawing of the cover-art job (covers/art-<time>.jpg) kept as the cover: the guide's credits say so.
    writeFileSync(join(job, 'src/uploads', aid + '.json'), JSON.stringify({ kind: u.kind, assetId: aid, room: u.room || '', label: u.label || '', name: u.name || '', ...(/\/covers\/art-[\w-]+\.jpg$/.test(u.path) ? { made: 'ai' } : {}) }));
  }
  writeFileSync(join(job, 'src/listing_photos.json'), JSON.stringify(remote.map(u => ({ url: u.src, room: u.room || '', label: u.roomLabel || '', caption: u.name || '' }))));
  // The host's own places (Eat and drink, Nightlife, what they added to Attractions, the cards they kept): Google only
  // locates them (id and position), and their name, town, kind, phone, website and hours come from our own table
  // place_facts or the chain (worker/host-places.mjs), never from Google. src/geocode.json is read by the generator. Not
  // found: the generator says less. Without Claude (RESEARCH not api): what is already kept, nothing asked. A failure never stops the build.
  // A town the host picked from our own list (towns) is written as it is, with our position and kind: no Google, no Claude,
  // so it needs no key either.
  const { rows, cards, own: towns } = placesOf(A);
  if (((rows.length || cards.length) && env.GOOGLE_PLACES_KEY) || towns.length) {
    say(id, 'Finding your favourite places');
    try {
      const geo = await hostPlaces({ rows, cards, own: towns, house: { lat: A.lat, lng: A.lng }, town: A.town || '' },
        { GK: env.GOOGLE_PLACES_KEY, store: makeStore(rest), ask: placeAsk, again: placeAgain, python: env.OVERTURE_PYTHON || 'python3', log: (...a) => log(' ', ...a), nameMatch: env.GOOGLE_NAME_MATCH !== '0' });
      writeFileSync(join(job, 'src/geocode.json'), JSON.stringify(geo));
    } catch (e) { log('  favourite places not looked up:', e.message); }
  }
  const srcLang = ['en', 'es', 'fr', 'ca', 'de', 'nl'].includes(A.sourceLang) ? A.sourceLang : 'en';
  const gen = ['engine/scripts/generate-site.py', join(job, 'src'), '--slug', tmp, '--lat', String(A.lat), '--lng', String(A.lng), '--src', srcLang];

  // What this build had to do without (a research part, translations): told once at its end (build_thin), never to the
  // host, and the build's result stays the same.
  const thin = [], who = { guide: id, owner: g.owner, slug: g.slug };
  let researchDir = null, later = null;   // later: the other languages, for the translate job after the save
  if (RESEARCHING) { researchDir = join(job, 'research'); const quick = await areaResearch(A, researchDir, id); await research(A, researchDir, id, { thin });
    // No events from a research before the build (a guide queued without the maker's page, or its search never came): the
    // first events are found here, once. Never on a rebuild: the monthly run keeps a built guide's events (8 Dec 2026).
    // Built before: the build's own event says so (finished_at cannot, the database empties it when a build is queued;
    // 9 Dec 2026). A read that fails counts as built before: no paid search on a guess.
    if (!existsSync(join(researchDir, 'events.json')) && (A.modules || {}).events !== false) {
      const built = (await rest(`/rest/v1/events?select=id&guide_id=eq.${id}&kind=eq.guide_built&limit=1`).catch(() => [{ id: '?' }])) || [];
      if (!built.length) { say(id, 'Researching: events'); const ev = await firstEvents(A).catch(e => { log('  events search skipped:', e.message); thin.push(`events skipped: ${e.message}`); return null; }); if (ev) writeFileSync(join(researchDir, 'events.json'), JSON.stringify(ev, null, 1)); }
    }
    mergeQuick(researchDir, quick); reachCut(researchDir, A); gen.push('--research', researchDir); }
  say(id, 'Building the guide');
  let out = run('python3', gen).stdout;
  if (RESEARCHING) {
    const need = existsSync(join(siteDir, 'docs/untranslated.json')) ? JSON.parse(readFileSync(join(siteDir, 'docs/untranslated.json'), 'utf8')) : [];
    // No language ticked (an answer set from before 22 Nov 2026): the generator's six, so they are translated too.
    const langs = ((A.languages || []).filter(l => ['en', 'es', 'fr', 'ca', 'de', 'nl'].includes(l)).length ? A.languages : ['en', 'es', 'fr', 'ca', 'de', 'nl']).filter(l => l !== srcLang && ['en', 'es', 'fr', 'ca', 'de', 'nl'].includes(l));
    // Into the guide's own language too: a listing read from airbnb.es is in Spanish, whatever language the guide is in.
    // The host's language first (Yohann, 7 Dec 2026): a guide is built and published in it alone, the other languages are
    // added after it by a translate job (worker/translate-after.mjs, queued once the guide is saved; 8 Dec 2026). A first
    // draft being finished (FD) still translates every language here: its merge needs every changed text in every one.
    if (need.length) { say(id, 'Translating'); const map = await translate(need, FD ? [srcLang, ...langs] : [srcLang], srcLang);
      if (!FD) later = { src: srcLang, langs, texts: pairsOf(need, map, srcLang) };
      // A text that did not come back (Claude down, the day's budget spent, a cut answer) stays as it is: worker/translate.mjs.
      const asked = [...new Set(need)], left = asked.filter(t => !map[t]).length;
      if (left) thin.push(`translation: ${left} of ${asked.length} text(s) left untranslated${left === asked.length ? ' (none came back: skipped)' : ''}`);
      if (Object.keys(map).length) { const tf = join(job, 'translations.json'); writeFileSync(tf, JSON.stringify(map, null, 1)); out = run('python3', [...gen, '--translations', tf]).stdout; } }
  }
  // The listing's photos the generator could not download (engine/scripts/generate-site.py prints a line for each, "listing
  // photo not downloaded: <address> <error>", and the same for the cover): in the log, and told once with their count.
  const lost = String(out || '').split('\n').filter(l => /^(listing photo|cover photo) not downloaded:/.test(l.trim()));
  if (lost.length) {
    for (const l of lost) log(' ', l.trim().slice(0, 300));
    problem('photos_missing', `${lost.length} listing photo(s) did not download and are left out of the guide. ${lost.slice(0, 5).map(l => l.replace(/https?:\/\/\S+/g, '').trim()).join(' | ')}`.slice(0, 2000),
      { ...who, more: { photos: lost.slice(0, 10).map(l => (l.match(/https?:\/\/\S+/) || [''])[0]) } });
  }
  if (LA.on('transport/brands')) await brandsOnSite(siteDir);
  // What a host typed never stops the build (Yohann, 22 Nov 2026): what can be repaired safely is, in the language it is
  // written in (engine/scripts/host-text.mjs), and the check's typography findings on the guide's words are notes for this
  // log (--host), never shown to guests. A broken guide (a missing file, a shape, days and times) still fails.
  try { const fixed = repairSite(siteDir, srcLang); if (fixed.length) log('  host text repaired:', fixed.join(', ')); } catch (e) { log('  host text not repaired:', e.message); }
  const checked = run('node', ['engine/scripts/run.js', 'check', tmp, '--host'], { allowFail: true });
  if (checked.status !== 0) throw new Error('The guide did not pass its checks: ' + ((checked.stdout || '') + (checked.stderr || '')).trim().split('\n').slice(-3).join(' | '));
  const notes = String(checked.stderr || '').split('\n').filter(l => l.trim()); if (notes.length) log('  content notes (not shown to guests):', notes.slice(0, 12).join(' | ').slice(0, 1500));
  say(id, 'Saving the guide');
  await holdBack(siteDir, id);   // the markets with a Google id are listed for the host's maker to look at (below), the last change before the row
  const assetBase = `${URL_}/storage/v1/object/public/guide-assets/${id}/`;
  const row = JSON.parse(run('node', ['engine/scripts/guide-to-row.mjs', tmp, assetBase]).stdout);
  row.content.site.slug = g.slug; row.content.site.storageKey = g.slug;
  if (FD) Object.assign(row, await finishMerge(FD, row, { siteDir, job, tmp, slug: g.slug, assetBase, run, translate: RESEARCHING ? translate : null, repairSite, log }));
  const n = await upload(id, resolve(siteDir, 'public'));
  // What the research found and the host has not said yes or no to stays out of the guide (Yohann, 30 Oct 2026): it waits
  // as cards in the editor, the ones Find more makes, for the host to keep or skip.
  const moreFile = join(siteDir, 'docs/more-places.json'), more = existsSync(moreFile) ? JSON.parse(readFileSync(moreFile, 'utf8')) : [];
  if (more.length) await rest('/rest/v1/guide_jobs', { method: 'POST', body: { guide_id: id, kind: 'find-todo', status: 'done', message: `${more.length} things to do found`, result: { kind: 'find-todo', items: more, categories: [] }, finished_at: new Date().toISOString() }, headers: { Prefer: 'return=minimal' } }).catch(e => log('  cards for the editor not saved:', e.message));
  const status = AUTO_PUBLISH ? 'published' : 'ready';
  await lastSay;
  const body = { content: row.content, theme: row.theme, draft: null, status, message: null, finished_at: new Date().toISOString() };   // a new build replaces any unpublished editor changes
  if (FD) await finishSave(FD, body, { rest }); else await patch(id, body);   // a first draft: the merge holds them, saved only if its draft did not change meanwhile
  const lr = later && laterRow(id, later);   // only once saved (a failed save threw above); not queued: told with build_thin, the guide stays in the host's words
  if (lr) await rest('/rest/v1/guide_jobs', { method: 'POST', body: lr, headers: { Prefer: 'return=minimal' } }).then(() => log(`  other languages (${lr.langs.join(', ')}): ${lr.params.texts.length} texts queued`), e => thin.push(`other languages not queued (${lr.langs.join(', ')}): ${e.message}`));
  rest('/rest/v1/events', { method: 'POST', body: { user_id: g.owner, guide_id: id, kind: 'guide_built', data: { slug: g.slug, images: n, status } }, headers: { Prefer: 'return=minimal' } }).catch(() => {});
  rmSync(siteDir, { recursive: true, force: true });
  log(`  built ${g.slug}: ${n} images, status ${status}`);
  if (thin.length) problem('build_thin', thin.join('\n'), who);
}

// iryo and Ouigo on the generated guide's high speed stations (worker/rail-brands.mjs): the shared record, renewed first
// when it is old (only with research on), then the badges into content/transport.json. Never fails a build nor waits long:
// after 90 seconds the build goes on with the stations as they are, and a search still running then only fills the record.
async function brandsOnSite(siteDir) {
  const f = join(siteDir, 'content/transport.json'); if (!existsSync(f)) return;
  let late = false;
  const work = (async () => {
    const T = JSON.parse(readFileSync(f, 'utf8')), hs = hsStations(), ids = new Set(hs.map(s => s.id));
    if (!(T.stations || []).some(s => s && s.src && s.src.from === 'renfe' && ids.has(String(s.id).slice(2)))) return;
    const meter = { usd: 0 }, r = await refreshBrands({ rest, ask: RESEARCHING ? brandsAsk(meter) : null, hs, meter, log });
    const a = applyToFiles({ transport: T }, r.rows, brandsList(), { hsIds: ids });
    if (a.changed && !late) { writeFileSync(f, JSON.stringify(a.files.transport, null, 1)); log('  iryo and Ouigo: checked on the stations'); }
  })().catch(e => log('  iryo and Ouigo not checked:', e.message));
  await Promise.race([work, new Promise(r => setTimeout(r, 90000).unref())]);
  late = true;
}

// The markets with a Google id, for the host's maker to look at (Yohann, 13 Nov 2026, changed 22 Nov 2026). For an account
// billed in Europe, Google's "permanently closed" may only be shown to a person looking at the guide, never used by a job
// such as this build. From 13 to 22 Nov those markets left the built guide and waited for the host's maker; a guide then
// went live with a quarter of its markets (5 of 21 on 22 Nov) until its host opened the maker, and Yohann asked that a
// host need do nothing ("we should be accurate enough so that the host doesn't need to do this"). So every market stays in
// the built guide, on the research's own sources, and the ones with a Google id are also listed in a find-markets job of
// their own (status done, result.held: true and inGuide: true, the shape Find more's results have), which the guide's
// markets file names (held: the job's id). The host's maker, whenever it opens on the guide, asks Google about each one
// live and by itself, and takes out of the guide one Google calls permanently closed, with heldDone: the job's id
// (onboarding-site/src/editor.js, cmHeld). The job not saved: the guide is as it is, nothing asked later.
async function holdBack(siteDir, id) {
  const f = join(siteDir, 'content/markets.json'); if (!existsSync(f)) return 0;
  const file = JSON.parse(readFileSync(f, 'utf8')), result = listed(file); if (!result) return 0;
  try {
    const j = await rest('/rest/v1/guide_jobs?select=id', { method: 'POST', body: { guide_id: id, kind: 'find-markets', status: 'done', message: `${result.items.length} markets for the host's maker to look at`, result, finished_at: new Date().toISOString() }, headers: { Prefer: 'return=representation' } });
    const jid = j && j[0] && j[0].id; if (!jid) throw new Error('no job id came back');
    writeFileSync(f, JSON.stringify(named(file, jid), null, 1));
    log(`  all ${file.markets.length} market(s) in the guide; ${result.items.length} with a Google id listed for the host's maker to look at (job ${jid})`);
    return result.items.length;
  } catch (e) { log('  markets with a Google id not listed for the host\'s maker, the guide is as built:', e.message); return 0; }
}

/* ---------- Loop ---------- */
async function claim() {
  const rows = await rest('/rest/v1/guides?select=id,slug,owner,answers&status=eq.queued&order=queued_at.asc.nullslast&limit=1');
  if (!rows || !rows[0]) return null;
  const won = await rest('/rest/v1/guides?id=eq.' + rows[0].id + '&status=eq.queued', { method: 'PATCH', body: { status: 'generating', message: 'Reading your answers' }, headers: { Prefer: 'return=representation' } });
  return won && won[0] ? rows[0] : null;
}
async function recover() {   // a guide left "generating" by a crashed run goes back in the queue
  const old = new Date(Date.now() - 30 * 60000).toISOString();
  const left = await rest('/rest/v1/guides?select=id,slug,owner&status=eq.generating&updated_at=lt.' + old).catch(() => []);
  for (const g of left || []) await requeue(g, 'Waiting for its turn', '&updated_at=lt.' + old);
}
// A guide put back in the queue (recover, or the start below) is recorded each time (problem requeued, no email). A guide
// that keeps stopping its build (it crashed the worker three times in a day, say) would otherwise loop for ever and stop
// every other host's build with it: at 3 in the last 24 hours it is set failed, as a failed build is, and we are told
// (build_loop). The count not read: put back as before. `also` narrows the write (recover: still old).
const LOOP_FAILED = 'The build stopped three times. We have been told.';
async function requeue(g, message, also = '') {
  let n = null;
  try { n = ((await rest(`/rest/v1/events?select=id&kind=eq.problem&guide_id=eq.${g.id}&data->>what=eq.requeued&created_at=gte.${new Date(Date.now() - 24 * 3600e3).toISOString()}`)) || []).length; }
  catch (e) { log(`  ${g.slug}: times put back not read (${e.message}), put back as before`); }
  if (n != null && n >= 3) {
    log(`  ${g.slug}: put back ${n} times in 24 hours, set failed`);
    await patch(g.id, { status: 'failed', message: LOOP_FAILED, finished_at: new Date().toISOString() }).catch(e => log(`  ${g.slug}: failed status not written:`, e.message));
    problem('build_loop', `${g.slug} was put back in the queue ${n} times in 24 hours (its build never ended); set failed instead of building it again.`, { guide: g.id, owner: g.owner, slug: g.slug });
    return false;
  }
  const back = await rest(`/rest/v1/guides?id=eq.${g.id}&status=eq.generating${also}`, { method: 'PATCH', body: { status: 'queued', message }, headers: { Prefer: 'return=representation' } }).catch(e => { log(`  ${g.slug}: not put back in the queue:`, e.message); return []; });
  if (!(back || []).length) return false;
  await problem('requeued', `${g.slug} put back in the queue (${message})`, { guide: g.id, owner: g.owner, slug: g.slug, quiet: true });
  return true;
}
/* ---------- Translation jobs from the editor ----------
   The editor saves its changes as a draft (guides.draft) first, so the job translates the draft, or makes one from the
   live guide: new translations are previewed and published like any change. The texts also go back in the job's result,
   for the editor that is still open (it fills them into its own copy, so nothing it saved meanwhile is lost). */
async function translateJob(j, jp) {
  if ((j.params || {}).from === 'build') return laterJob(j, jp);
  const g = (await rest('/rest/v1/guides?select=content,draft&id=eq.' + j.guide_id))[0];
  const c = g.draft && g.draft.content ? g.draft.content : g.content, main = ((c.site || {}).languages || ['en'])[0] || 'en';
  const todo = i18nOf(c.files || {}).filter(o => o[main] && j.langs.some(l => !o[l]));
  const texts = [...new Set(todo.map(o => o[main]))];
  if (!texts.length) return jp({ status: 'done', message: 'Nothing to translate', finished_at: new Date().toISOString() });
  const map = await translate(texts, j.langs, main, (done, all) => jp({ message: `Translating ${done} of ${all}` }));
  const n = fill(todo, map, j.langs, main);
  if (!n) throw new Error(claudeApi ? 'No translations came back. Try again in a few minutes.' : 'No translations came back. Is the claude command set up on this computer?');
  const now = (await rest('/rest/v1/guides?select=content,theme,draft&id=eq.' + j.guide_id))[0];   // merge into the latest copy, not an old one
  const draft = now.draft && now.draft.content ? now.draft : { content: now.content, theme: now.theme };
  fill(i18nOf(draft.content.files || {}), map, j.langs, main);
  await rest('/rest/v1/guides?id=eq.' + j.guide_id, { method: 'PATCH', body: { draft: { ...draft, savedAt: new Date().toISOString() } }, headers: { Prefer: 'return=minimal' } });
  const result = Object.fromEntries(Object.entries(map).map(([k, t]) => [k, Object.fromEntries(j.langs.filter(l => t[l]).map(l => [l, t[l]]))]));
  await jp({ status: 'done', message: n + ' texts translated', result, finished_at: new Date().toISOString() });
}
// The other languages of a guide just built in the host's language (params.from 'build', queued by build(); the rule in
// worker/translate-after.mjs): the texts as the guide shows them in its own language (tidied at the build; before 8 Dec
// 2026 the original texts) translated, filled into the newest content and draft where a language
// still shows the host's words, saved only if nobody saved meanwhile (read again and filled again, 5 tries, as
// refreshEvents). Never makes a draft. The map goes back in the job (result) for the editor that is open. What did not
// come back is asked again 30 minutes later, then 24 hours later (params.wait); after that we are told (languages_left).
async function laterJob(j, jp) {
  const P = j.params || {}, src = P.src || 'en', pairs = (P.texts || []).filter(p => Array.isArray(p) && p[0] && p[1]), langs = j.langs || [];
  const shown = askedOf(pairs);
  const tr = shown.length && langs.length ? await translate(shown, langs, src, (done, all) => jp({ message: `Translating ${done} of ${all}` })) : {};
  const map = mapOf(pairs, tr, langs), left = leftOver(pairs, tr, langs);
  let n = 0;
  for (let tries = 1; Object.keys(map).length; tries++) {
    const now = (await rest(`/rest/v1/guides?select=updated_at,content,draft&id=eq.${j.guide_id}`))[0];
    if (!now || !now.content) break;   // the guide is gone or empty: nothing to fill
    const live = now.content, draft = now.draft && now.draft.content ? now.draft : null;
    const a = fillContent(live, map, src, langsOf(live, langs)), b = draft ? fillContent(draft.content, map, src, langsOf(draft.content, langs)) : 0;
    n = a + b; if (!n) break;
    const body = { ...(a ? { content: live } : {}), ...(b ? { draft: { ...draft, savedAt: new Date().toISOString() } } : {}) };
    const saved = await rest(`/rest/v1/guides?id=eq.${j.guide_id}&updated_at=eq.${encodeURIComponent(now.updated_at)}`, { method: 'PATCH', body, headers: { Prefer: 'return=representation' } });
    if (saved && saved.length) break;
    if (tries >= 5) throw new Error('The guide kept changing while we saved: try again in a moment.');
    await new Promise(r => setTimeout(r, 1500 * tries));
  }
  const next = retryOf(j, left);
  if (next) await rest('/rest/v1/guide_jobs', { method: 'POST', body: next, headers: { Prefer: 'return=minimal' } }).catch(e => problem('languages_left', `${left.length} text(s) not translated into ${langs.join(', ')} and not queued again: ${e.message}`, { guide: j.guide_id, more: { job: j.id } }));
  else if (left.length) problem('languages_left', `${left.length} of ${pairs.length} text(s) still not translated into ${langs.join(', ')} after ${(+P.tries || 0) + 1} tries; guests see the host's words there. First: ${left.slice(0, 5).map(p => p[0].slice(0, 60)).join(' | ')}`, { guide: j.guide_id, more: { job: j.id } });
  log(`  other languages: ${n} value(s) filled, ${left.length} text(s) left${next ? ', asked again at ' + next.params.wait : ''}`);
  await jp({ status: 'done', message: `${n} texts filled${left.length ? `, ${left.length} left${next ? ' (asked again later)' : ''}` : ''}`, result: map, finished_at: new Date().toISOString() });
}

/* ---------- Find more: web research for new things to do, markets or events, returned as suggestions ----------
   From the editor's "Find more" button. Claude searches the web around the house (same rules as a build's research,
   plus the curation rule), each place is located on Google (only its id kept) and filled from our own sources, texts are
   translated into the guide's languages, and the result goes back in the job. Nothing is added to the guide here:
   the host keeps or skips each suggestion in the editor, and what they keep goes into their draft. */
// What every events search returns, and how it looks for them wherever the guide is: the area's own traditions first.
const EVENT_SHAPE = 'Same shape as the example: {"items":[...]}. "type" is one of: castells, festa, carnival, parade, food, fair, film, music, historical, tradition, sports (races, matches, regattas), theatre (theatre and dance), art (exhibitions), fireworks, religious (processions, pilgrimages, patron saints), christmas (Christmas to Three Kings), kids (for children and families), flowers (flowers and gardens). Every event MUST have numeric lat and lng (the venue, or the centre of its town), a "url" (its official page) and "sources" (the pages you used). "name" says which event it is without the town (the guide shows the town under it). "dates": start and end as YYYY-MM-DD; "status" is "confirmed" only when an official source gives that year\'s dates, otherwise "expected" (worked out from earlier years). "scale" says how big it is: "local" (one village, neighbourhood or club, e.g. a colla\'s own diada), "town" (a town\'s own main festival), "regional" (people come from around the area) or "major" (known across the region or the country). Add "time" (when it starts, HH:MM, 24 h) when a source gives it, and "until" (when it ends on its last day) when a source gives that too; otherwise leave them out, never guess. In "tags", put "kidsfun" only when a source says the event is for children or families, and "dogs" only when a source says dogs are welcome; never guess either, and without such a source leave them out. Leave out events whose dates have all passed.';
const LOCAL_EVENTS = 'First work out which kinds of local events this area is known for and where their dates are published, then search there, town by town within the radius: for example castells (human towers) in Catalonia and the colles\' own schedules, Semana Santa processions, ferias, romerías and flamenco in Andalusia, Moros y Cristianos and fallas in the Valencia region, fiestas patronales everywhere; the coordinating body or federation of that tradition, the regional and county tourism agendas, the town halls\' agendas and the local press. Some agenda websites block automated reading: when a page cannot be read, find the same dates on the organisers\' own sites, the town halls\' pages or the local press.';
const FIND = {
  'find-todo': { file: 'todo', key: 'items', what: 'things to do', rule: 'Find 6 to 10 more things to do within the radius: sights, nature, fun, culture, wine. Same shape as the example: {"items":[...]} with lat, lng, an icon and group as in the example. ' + HOURS_RULE },
  'find-markets': { file: 'markets', key: 'markets', what: 'markets', rule: MARKETS_RULE + ' Find up to 8 that are not in the guide yet.' },
  'find-events': { file: 'events', key: 'items', what: 'events', rule: 'Find 6 to 12 local events within the radius with a date in the next three months: festivals, fairs, traditions, music, food. ' + EVENT_SHAPE }
};
const CURATION = 'Pick like a local host would: places and events a guest would not easily find by searching Google themselves (local favourites, hidden gems, things for kids or dogs, the best of each kind nearby). No chains, no supermarkets or groceries, no golf courses. Each one must still exist or still run, confirmed by a source from the last two years. Each "description" says in one or two sentences why it is worth it and when to go.';
const FIND_PER_DAY = 8;   // each search costs Claude time on this computer and a few Google requests
// Each place located on Google: found, it keeps Google's id and the Google Maps link made from it, nothing else of Google's
// (its terms); the nearest are then filled from our own sources (place_facts, the chain), as a host's places are at the build
// (worker/research-check.mjs). Not found, or Google not answering, it stays, marked. Whether it is still open is not asked
// here (12 Nov 2026): the maker asks Google live when the host looks at the suggestion, and one Google says is permanently
// closed cannot be added there. Without the Google key the suggestions are not located; without Claude only facts already
// kept are used.
// progress(i, n, stage) before each one, stage 'locate' or 'fill'.
const LOCATE = env.GOOGLE_PLACES_KEY ? (it, o) => locateItem(env.GOOGLE_PLACES_KEY, it, o) : null;
// The --find dry run writes nowhere: what the chain finds there is merged in memory and not kept in place_facts.
const researchStore = () => { const real = makeStore(rest); return !process.argv.includes('--find') ? real
  : { get: real.get, save: async (gid, place, res, opts) => ({ gid, ...mergeFacts((await real.get([gid]))[gid] || null, place, res, opts) }) }; };
const checkOnGoogle = (items, file, house, progress) => checkResearch(items, file, { locate: LOCATE, house, store: researchStore(), ask: placeAsk, again: placeAgain,
  python: env.OVERTURE_PYTHON || 'python3', log: (...a) => log(' ', ...a), progress });
const slugOf = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'place';
async function findJob(j, jp) {
  const F = FIND[j.kind], since = new Date(Date.now() - 864e5).toISOString();
  const recent = await rest(`/rest/v1/guide_jobs?select=id&guide_id=eq.${j.guide_id}&kind=like.find-*&id=neq.${j.id}&created_at=gt.${encodeURIComponent(since)}`);
  if ((recent || []).length >= FIND_PER_DAY) throw new Error('You have searched a lot today. Try again tomorrow.');
  const g = (await rest('/rest/v1/guides?select=content,draft,answers&id=eq.' + j.guide_id))[0];
  const c = g.draft && g.draft.content ? g.draft.content : g.content, files = c.files || {}, site = c.site || {}, h = files.house || {}, A0 = g.answers || {};
  if (typeof h.lat !== 'number') throw new Error('The guide does not know where the house is.');
  const have = (files[F.file] || {})[F.key] || [];
  const A = { placeName: site.name, town: A0.town || '', region: A0.region || '', lat: h.lat, lng: h.lng, radius: (site.area || {}).radiusKm || 30, interests: A0.interests, feelWords: A0.feelWords, tone: A0.tone };
  const { clean, located, allowed, normSchedule } = researchTools();
  const known = have.map(x => x.name_local || nameOf(x.name)).filter(Boolean);
  await jp({ message: `Searching the web for ${F.what}` });
  const auto = ((files.events || {}).auto) || {};
  const out = j.kind === 'find-events'   // events: the area's own traditions, plus one focused search per topic the host wants
    ? { items: await searchEvents({ ...A, radius: evReach(site, auto).far, city: evReach(site, auto).mode === 'city' }, { exclude: known, want: auto.want || [], skip: auto.skip || [], reach: evReach(site, auto) }) }
    : located(clean(await claudeJson(researchPrompt(F.file, A, `${F.rule} ${CURATION} Already in the guide, so never suggest them again: ${known.join('; ') || 'nothing yet'}. ${allowed}`), F.file)));
  const label = it => ({ displayName: { text: it.name_local || nameOf(it.name) } });
  (out[F.key] || []).forEach(normSchedule);
  let items = (out[F.key] || []).filter(it => !have.some(x => F.file === 'events' ? sameEvent(x, it) : sameName(x, label(it)) && (typeof x.lat !== 'number' || hav(x.lat, x.lng, it.lat, it.lng) < 1.5)));
  const ids = new Set(have.map(x => x.id));
  for (const it of items) {
    let id = slugOf(it.name_local || nameOf(it.name)); while (ids.has(id)) id += '-2'; ids.add(id); it.id = id;
    it.km_from_house = Math.round(hav(h.lat, h.lng, it.lat, it.lng) * 10) / 10;
  }
  if (F.file !== 'events') items = await checkOnGoogle(items, F.file, { lat: h.lat, lng: h.lng }, (i, n, stage) => jp({ message: stage === 'fill' ? `Filling in the details: ${i} of ${n}` : `Checking on Google: ${i} of ${n}` }));
  const langs = (site.languages || ['en']).filter(l => l !== 'en' && LANGS.includes(l)), objs = i18nOf(items);
  const texts = [...new Set(objs.map(o => o.en).filter(Boolean))];
  if (langs.length && texts.length) { await jp({ message: `Translating ${items.length} ${F.what}` }); fill(objs, await translate(texts, langs, 'en'), langs, 'en'); }
  log(`  found ${items.length} ${F.what}`);
  await jp({ status: 'done', message: items.length ? `${items.length} ${F.what} found` : 'Nothing new found', result: { kind: j.kind, items, categories: out.categories || [] }, finished_at: new Date().toISOString() });
}

/* ---------- Automatic events: kept up to date every month, without the host ----------
   A guide whose events file has "auto": {"on": true, "skip": [...], "want": [...], "removed": [...]} gets its events for the
   next three months searched each month (npm run refresh-events, in the monthly task) and right away when the host switches
   it on or presses "Search now" (job auto-events). New events go straight into the live guide, and into the host's draft
   if there is one, marked "auto": true. Events the host added are never changed. An automatic event whose dates have all
   passed is dropped; one the host deleted is listed in "removed" and never added again. Topics to skip and to look for can
   be in any language: Claude reads them as topics, and the skip topics are also checked, in English, on what it found. */
const EV_DAYS = 92;
// How far events reach (EV_REACH, EV_MAIN, evFits: worker/research-brief.mjs, where the build's cut of the first events uses them too).
function evReach(site, auto) { const mode = (auto || {}).reach === 'city' ? 'city' : 'car', r = EV_REACH[mode]; return { mode, near: r.near, far: r.far || ((site || {}).area || {}).radiusKm || 30 }; }
const reachRule = R => `How far: every event within ${R.near} km of the house, however small (a village's or a neighbourhood's own festival, a colla's own diada). Further out, up to ${R.far} km, only the area's main events, the ones people travel to (a town's best-known festival, a regional or national highlight): leave out the small ones there.`;
const dayStr = d => d.toISOString().slice(0, 10);
const windowRule = (now = new Date()) => `Today is ${dayStr(now)}: only events with a date between ${dayStr(now)} and ${dayStr(new Date(now.getTime() + EV_DAYS * 864e5))}.`;
const enText = it => [it.name, it.description, it.type, it.venue, it.town].map(x => x && typeof x === 'object' ? x.en || '' : x || '').join(' ').toLowerCase();
// "bullfighting" also catches "bullfights": each word of a topic matches a word that starts like it.
const hits = (text, topic) => String(topic).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2).every(w => new RegExp('\\b' + w.slice(0, Math.max(4, w.length - 3))).test(text));
async function englishTopics(topics) {
  const map = await translate(topics, ['en'], 'the language they are written in (it may already be English)');
  return topics.map(t => ((map[t] || {}).en || t).toLowerCase());
}
// Two events are the same when their names share a word that says which one it is, in any language, and they are
// close by. Words every event of a kind has ("human towers", "diada", "festival", "fair", "Sant") and the town's name
// do not count: otherwise a new diada in Vilafranca looked like the town's All Saints' human towers.
const EV_STOP = new Set(('the and of in at on for with a an to de del dels la les el els los las le du des et en al von der die das im het een van op '
  + 'human towers tower castells castell castellers castellera colla colles diada diades festival fest festa festes fiesta fiestas fete fetes feest feesten fair fira fires feria ferias foire markt market mercat mercado marche '
  + 'major mayor main big gran grande summer estiu verano ete sommer zomer winter hivern invierno hiver christmas nadal navidad noel weihnachten kerst '
  + 'day dia dag tag jour jornada night nit noche nuit nacht nacht celebration festivities procession parade cavalcada cabalgata sant santa san saint sankt sint '
  // the same words in the guide's other languages: human towers, pillars, fair, festival...
  + 'torres torre tours tour chateaux chateau humains humaines humanas humanos humana humano menschenturme menschenturmen menschenturm menselijke torens toren '
  + 'pilar pilars pilares pilier piliers saule saulen zuil zuilen festividad feestdag feste messe jahrmarkt kermis beurs concurso concours concurs wettbewerb wedstrijd '
  + 'zu bei im am beim au aux em na dans pour para per voor met mit auf').split(' '));
const evWords = it => { const town = String(it.town || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/);
  return new Set([it.name_local, ...Object.values(it.name || {})].join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u00ad]/g, '').split(/[^a-z0-9]+/).filter(w => w.length > 2 && !EV_STOP.has(w) && !town.includes(w))); };
const sameEvent = (a, b) => { if (typeof a.lat === 'number' && typeof b.lat === 'number' && hav(a.lat, a.lng, b.lat, b.lng) > 3) return false; const w = evWords(a); return [...evWords(b)].some(x => w.has(x)); };
// Adds what was found to one copy of the events file (the live guide, or the draft) and says what changed.
function mergeEvents(file, found, today, R, scales = {}) {
  const auto = file.auto || {}, items = file.items = file.items || [], out = { added: [], updated: [], tagged: [], dropped: [], small: [] };
  const removed = (auto.removed || []).map(r => typeof r === 'string' ? { name: r } : r);
  const end = dayStr(new Date(Date.parse(today) + EV_DAYS * 864e5));
  for (const f of found) {
    const same = items.find(x => sameEvent(x, f));
    if (same) {
      if (!same.auto) continue;   // the host's own event: never touched
      const dates = [...(same.dates || []).filter(d => (d.end || d.start) < today || d.start > end), ...(f.dates || [])].sort((a, b) => a.start.localeCompare(b.start));
      const key = ds => JSON.stringify((ds || []).map(d => [d.start, d.end, d.status, d.time, d.until]));   // the database may store a date's keys in another order
      const was = key(same.dates);
      same.dates = dates.filter((d, i) => !dates.slice(0, i).some(e => e.start === d.start));
      for (const k of ['url', 'sources', 'venue']) if (f[k] && !same[k]) same[k] = f[k];
      if (f.scale) same.scale = f.scale;
      if (gainTags(same, f).length) out.tagged.push(nameOf(same.name));   // for kids or dogs, found by a later search: gained, never removed (event-tags.mjs)
      if (key(same.dates) !== was) out.updated.push(nameOf(same.name));
      continue;
    }
    if (removed.some(r => sameEvent({ name: { en: r.name } }, f))) continue;   // deleted by the host once
    const ids = new Set(items.map(x => x.id)); let id = f.id; while (ids.has(id)) id += '-2';
    items.push({ ...f, id, auto: true }); out.added.push(nameOf(f.name));
    out.details = [...(out.details || []), `${nameOf(f.name)} (${f.town || '?'}): ${(f.dates || []).map(d => `${d.start}${d.end && d.end !== d.start ? ' to ' + d.end : ''} ${d.status}`).join(', ')}. Source: ${[f.url, ...(f.sources || [])].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' ')}`];
  }
  for (let i = items.length - 1; i >= 0; i--) { const x = items[i]; if (x.auto && !(x.dates || []).some(d => (d.end || d.start) >= today)) { items.splice(i, 1); out.dropped.push(nameOf(x.name)); } }
  // Automatic events too small to travel to (the host's own events are never touched).
  for (let i = items.length - 1; R && i >= 0; i--) { const x = items[i]; if (!x.auto) continue; if (!x.scale && scales[x.id]) x.scale = scales[x.id]; if (!evFits(x, R)) { items.splice(i, 1); out.small.push(nameOf(x.name)); } }
  return out;
}
// The guide must have a live Events section for them to show (a guide built without events had none, or one "coming soon").
function eventsLive(content) {
  const f = content.files, ss = (f.sections = f.sections || { sections: [] }).sections = f.sections.sections || [];
  const row = ss.find(x => x.id === 'events');
  if (!row) ss.push({ id: 'events', kind: 'events', color: 'events', group: 'area', status: 'live', labelKey: 'events' }); else row.status = 'live';
  content.site = content.site || {}; content.site.modules = { ...(content.site.modules || {}), events: true };
}
// One general search (the area's own traditions) and, side by side, one focused search per topic the host wants
// (up to three): a topic like "Castellers" gets every diada in the window, not a share of ten events. Same event found
// twice: kept once.
async function searchEvents(A, { exclude = [], update = [], want = [], skip = [], reach, meter = null, early = false } = {}) {
  const { clean, located, allowed } = researchTools();
  const R = reach || { near: 10, far: A.radius || 30 }, win = `${windowRule()} ${reachRule(R)}`;
  const skipRule = skip.length ? ` Never include events about: ${skip.join('; ')} (topics, maybe written in another language: leave them out whatever the language of the source).` : '';
  const known = exclude.length ? ` Already in the guide, so never suggest them again: ${exclude.join('; ')}.` : update.length ? ` Include events already in the guide when you find their dates in this window, so the guide can update them: ${update.join('; ')}.` : '';
  const passes = [
    `${FIND['find-events'].rule} ${win} ${LOCAL_EVENTS}${want.length ? ` The host would also like events about: ${want.join('; ')} (topics, maybe written in another language).` : ''}${known}${skipRule}`,
    ...want.slice(0, 3).map(w => `The host specifically wants events about "${w}". It is a topic, maybe written in another language: say it in the local language(s) yourself and search with those words too. Find every event about it with a date in this window (the small ones only close to the house, as below), up to 20, town by town, starting with the closest towns: the schedules of the groups or bodies that organise it, the town halls' agendas, the local press. ${win} ${EVENT_SHAPE} ${LOCAL_EVENTS.split('. ').slice(-1)[0]}${known}${skipRule}`)
  ];
  let failed = null;
  const outs = await Promise.all(passes.map(r => claudeJson(researchPrompt('events', A, `${r} ${CURATION} ${allowed}`, { early }), 'events', meter).then(o => located(clean(o)).items || []).catch(e => { failed = e; log('  an events search did not work:', e.message); return []; })));
  if (failed && outs.every(o => !o.length)) throw failed;
  const all = [];
  for (const it of outs.flat()) {
    if (!EV_MAIN.includes(it.scale) && !['local', 'town'].includes(it.scale)) delete it.scale;
    it.km_from_house = Math.round(hav(A.lat, A.lng, it.lat, it.lng) * 10) / 10;
    if (evFits(it, R) && !all.some(o => sameEvent(o, it))) all.push(it);
  }
  return all;
}
// The size of automatic events saved before sizes existed, asked once for the ones far enough for it to matter.
async function eventScales(items, A) {
  if (!items.length) return {};
  const list = items.map(x => `${x.id}: ${x.name_local || nameOf(x.name)} (${x.town || '?'})`).join('\n');
  const o = await claudeJson(`Local events near ${A.town || 'a holiday home'}${A.region ? ', ' + A.region : ''}. For each one say how big it is: "local" (one village, neighbourhood or club, e.g. a colla's own diada), "town" (a town's own main festival), "regional" (people come from around the area) or "major" (known across the region or the country). Search the web when unsure. Answer with ONE JSON object and nothing else: {"scale": {"<id>": "local"}}.\n${list}`, 'event sizes').catch(e => { log('  event sizes not found:', e.message); return {}; });
  const out = {}; for (const [k, v] of Object.entries(o.scale || {})) if ([...EV_MAIN, 'local', 'town'].includes(v)) out[k] = v;
  return out;
}
async function refreshEvents(g, { apply = true, say = () => {} } = {}) {
  const c = g.content, ev = (c.files || {}).events, auto = ev && ev.auto;
  if (!auto || !auto.on) return null;
  const h = (c.files || {}).house || {}, site = c.site || {}, A0 = g.answers || {}, today = dayStr(new Date());
  if (typeof h.lat !== 'number') throw new Error('The guide does not know where the house is.');
  const skip = (auto.skip || []).filter(Boolean), want = (auto.want || []).filter(Boolean);
  const R = evReach(site, auto);
  const A = { placeName: site.name, town: A0.town || '', region: A0.region || '', lat: h.lat, lng: h.lng, radius: R.far, city: R.mode === 'city', interests: [...(A0.interests || []), ...want], feelWords: A0.feelWords, tone: A0.tone };
  const known = (ev.items || []).map(x => x.name_local || nameOf(x.name)).filter(Boolean);
  say(want.length ? `Searching the web for events, and for ${want.join(', ')}` : 'Searching the web for events');
  const out = { items: await searchEvents(A, { update: known, want, skip, reach: R }) };
  const skipEn = await englishTopics(skip);
  let found = (out.items || []).filter(f => (f.dates || []).some(d => (d.end || d.start) >= today) && !skipEn.some(t => hits(enText(f), t)));
  found = found.filter((f, i) => !found.slice(0, i).some(o => sameEvent(o, f)));   // the same event found twice
  for (const f of found) { f.id = slugOf(f.name_local || nameOf(f.name)); f.km_from_house = Math.round(hav(h.lat, h.lng, f.lat, f.lng) * 10) / 10; }
  const langs = (site.languages || ['en']).filter(l => l !== 'en' && LANGS.includes(l)), objs = i18nOf(found);
  const texts = [...new Set(objs.map(o => o.en).filter(Boolean))];
  if (langs.length && texts.length) { say(`Translating ${found.length} events`); fill(objs, await translate(texts, langs, 'en'), langs, 'en'); }
  const unsized = (ev.items || []).filter(x => x.auto && !x.scale && typeof x.km_from_house === 'number' && x.km_from_house > R.near && !found.some(f => sameEvent(x, f)));
  if (unsized.length) say(`Checking how big ${unsized.length} events are`);
  const scales = await eventScales(unsized, A);
  // Merge into the newest copies and save only if nobody saved meanwhile (the host editing their draft, the monthly check):
  // otherwise read again and merge again, a few times.
  let res = null;
  for (let tries = 1; ; tries++) {
    const now = (await rest(`/rest/v1/guides?select=updated_at,content,draft&id=eq.${g.id}`))[0];
    const live = now.content, draft = now.draft && now.draft.content ? now.draft : null;
    res = mergeEvents(live.files.events = live.files.events || { items: [] }, JSON.parse(JSON.stringify(found)), today, R, scales);
    live.files.events.auto = { ...(live.files.events.auto || auto), last: today, lastAdded: res.added.length };
    if (live.files.events.items.length) eventsLive(live);
    if (draft) { const df = draft.content.files = draft.content.files || {}; df.events = df.events || { items: [] }; mergeEvents(df.events, JSON.parse(JSON.stringify(found)), today, R, scales); df.events.auto = { ...(df.events.auto || auto), last: today, lastAdded: res.added.length }; if (df.events.items.length) eventsLive(draft.content); }
    if (!apply) break;
    const body = { content: live, ...(draft ? { draft: { ...draft, savedAt: new Date().toISOString() } } : {}) };
    const saved = await rest(`/rest/v1/guides?id=eq.${g.id}&updated_at=eq.${encodeURIComponent(now.updated_at)}`, { method: 'PATCH', body, headers: { Prefer: 'return=representation' } });
    if (saved && saved.length) break;
    if (tries >= 5) throw new Error('The guide kept changing while we saved: try again in a moment.');
    await new Promise(r => setTimeout(r, 1500 * tries));
  }
  return { ...res, found: found.length };
}
const evLine = r => [r.added.length ? `added ${r.added.join(', ')}` : '', r.updated.length ? `new dates for ${r.updated.join(', ')}` : '', (r.tagged || []).length ? `now marked for kids or dogs: ${r.tagged.join(', ')}` : '', r.dropped.length ? `past, removed: ${r.dropped.join(', ')}` : '', (r.small || []).length ? `too small to travel to or too far, removed: ${r.small.join(', ')}` : ''].filter(Boolean).join('; ') || 'nothing new';
async function autoEventsJob(j, jp) {
  const g = (await rest('/rest/v1/guides?select=id,content,answers&id=eq.' + j.guide_id))[0];
  const since = new Date(Date.now() - 864e5).toISOString();
  const recent = await rest(`/rest/v1/guide_jobs?select=id&guide_id=eq.${j.guide_id}&kind=in.(find-todo,find-markets,find-events,auto-events)&id=neq.${j.id}&created_at=gt.${encodeURIComponent(since)}`);
  if ((recent || []).length >= FIND_PER_DAY) throw new Error('You have searched a lot today. Try again tomorrow.');
  const r = await refreshEvents(g, { say: m => jp({ message: m }) });
  if (!r) throw new Error('Automatic events are switched off for this guide.');
  log('  events:', evLine(r));
  await jp({ status: 'done', message: r.added.length ? `${r.added.length} events added` : 'Nothing new this time', result: r, finished_at: new Date().toISOString() });
}

/* ---------- Getting around: the lines through a station or stop, and the main places they reach ----------
   From the editor (Getting around > Add a train station or bus stop, or Refresh the lines; job "find-transport", params
   {id, mode, name, lat, lng}). Claude looks them up on the web (the operators' sites and timetables first); the line names
   and colours, the destinations and journey times go into the draft's station, translated into the guide's languages, and
   back in the job for the editor that is still open. The host's own words (tag, what) and a timetable link they set
   themselves are never touched (onboarding-site/src/editor.js cmLinesApply does the same in the open copy). */
const HEX6 = /^#[0-9a-f]{6}$/i;
const lumOf = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
function applyLines(s, r, langs) {
  s.badges = r.badges; s.to = r.to;
  if (r.link && (!s.link || s.link === (s.auto || {}).link)) { s.link = r.link; s.linkKey = 'timetable'; }
  const nm = s.name || {}, first = nm[langs[0]] || '';
  if (r.name && langs.every(l => (nm[l] || '') === first)) s.name = { ...nm, ...r.name };
  s.auto = { checked: r.checked, operator: r.operator, link: r.link, sources: r.sources };
}
// iryo and Ouigo (worker/rail-brands.mjs): the same kind of job with params.what === 'brands', queued by the editor when a
// host adds one of our high speed stations; one search for both companies, kept in rail_brands, at most once in 30 days.
const brandsAsk = meter => prompt => claudeJson(prompt, 'rail-brands', meter);
// The taxis of our open directory around a point (engine/src/modules/transport/taxis.js txPick, at most 6, each with its
// position so that a house sharing a research row sorts them again): free, no Claude; an empty list on any failure.
async function taxisAt(pos, have = []) {
  try { const p = { lat: +pos.lat, lng: +pos.lng }; return txPick(await overtureTaxis(p, { python: env.OVERTURE_PYTHON || 'python3', log: (...a) => log(' ', ...a) }), p, { max: 6, have }); }
  catch (e) { log('  taxis not looked up:', e.message); return []; }
}
// Ride apps (worker/ride-apps.mjs): a city's position from our gazetteer (GeoNames), looked for near the rough point the
// answer gave; one not found there is dropped. The apps near a point: from the shared record, renewed first when it is old
// and ask is given (research on, the visitors' budget not spent); 90 seconds at most, never failing what it is part of.
async function placeCities(cities) {
  const g = await gazetteer('ES', cities.map((c, i) => ({ id: 'c' + i, lat: c.lat, lng: c.lng, names: [c.name] })), { log: (...a) => log(' ', ...a) });
  return cities.map((c, i) => { const f = featureFor((((g && g.pins) || {})['c' + i] || []).filter(x => x && x.cls === 'P')); return f ? { name: c.name, lat: f.lat, lng: f.lng } : null; }).filter(Boolean);
}
const appsAsk = meter => prompt => claudeJson(prompt, 'ride-apps', meter);
const deliveryAsk = meter => prompt => claudeJson(prompt, 'delivery-apps', meter);   // food delivery apps (kind delivery): the same question's price
async function appsAt(pos, ask = null, meter = { usd: 0 }, kind = 'rides') {
  try { return await within(refreshApps({ rest, ask, place: placeCities, meter, log, kind }).then(r => appsNear({ lat: +pos.lat, lng: +pos.lng }, r.rows, kind)), 90000, []); }
  catch (e) { log(`  ${kind === 'delivery' ? 'delivery' : 'ride'} apps not looked up:`, e.message); return []; }
}
const within = (p, ms, dflt) => Promise.race([p, new Promise(r => setTimeout(() => r(dflt), ms).unref())]);
async function transportJob(j, jp, { dry = false } = {}) {
  if ((j.params || {}).what === 'brands') { const meter = { usd: 0 }; return brandsJob(j, jp, { rest, ask: brandsAsk(meter), meter, log }); }
  if ((j.params || {}).what === 'taxis') return taxisJob(j, jp);
  if ((j.params || {}).what === 'apps') { const meter = { usd: 0 }; return appsJob(j, jp, { rest, ask: appsAsk(meter), place: placeCities, meter, log }); }
  // Food delivery apps (Eat and drink): only where the launch desk's part restaurants/delivery is on for the house's country
  // (on in no country today): off, nothing asked and nothing read of the record.
  if ((j.params || {}).what === 'delivery') { const meter = { usd: 0 }; return appsJob(j, jp, { rest, ask: deliveryAsk(meter), place: placeCities, meter, log, kind: 'delivery', on: async h => launchFor(await readLaunch(rest), countryOf(h)).on('restaurants/delivery') }); }
  const P = j.params || {}, since = new Date(Date.now() - 864e5).toISOString();
  const recent = await rest(`/rest/v1/guide_jobs?select=id&guide_id=eq.${j.guide_id}&kind=eq.find-transport&id=neq.${j.id}&created_at=gt.${encodeURIComponent(since)}`);
  if ((recent || []).length >= 20) throw new Error('You have looked up a lot of lines today. Try again tomorrow.');
  const g = (await rest('/rest/v1/guides?select=content,draft,answers&id=eq.' + j.guide_id))[0];
  const c = g.draft && g.draft.content ? g.draft.content : g.content, site = c.site || {}, h = (c.files || {}).house || {}, A0 = g.answers || {};
  const st = (((c.files || {}).transport || {}).stations || []).find(x => x.id === P.id) || {};
  const name = String(P.name || nameOf(st.name) || '').slice(0, 120), mode = (P.mode || st.mode) === 'bus' ? 'bus' : 'train';
  const lat = +P.lat || st.lat, lng = +P.lng || st.lng;
  if (!name || !(typeof lat === 'number' && lat)) throw new Error('The station needs a name and a pin first.');
  const km = typeof h.lat === 'number' ? Math.round(hav(h.lat, h.lng, lat, lng)) : null, where = [A0.town, A0.region].filter(Boolean).join(', ');
  await jp({ message: `Looking up the ${mode === 'bus' ? 'buses' : 'trains'} at ${name}` });
  const out = await claudeJson(`You fill the "Getting around" page of a holiday home's guest guide, for guests without a car.
The ${mode === 'bus' ? 'bus stop' : 'train station'}: "${name}", at ${lat.toFixed(5)}, ${lng.toFixed(5)}${where ? `, near ${where}` : ''}${km != null ? `, ${km} km from the house` : ''}.
Search the web, the operators' own sites and timetables first, then Wikipedia, for:
1. "lines": every line or service that stops here, written as on signs and tickets (for example "R4", "R2 Sud", "AVE", "Avlo", "Alvia", "Euromed", "L1", "Bus 900"), each with its official colour as "#RRGGBB" when the operator uses one, else null.
2. "to": up to 5 places guests will want to reach from here: the nearest big city first, then other cities, the airport, a beach town or a famous sight when one is served. Each {"dest": the place in English, "time": the usual fastest journey like "35 min" or "1 h 30", "note": "direct", "1 change", or ""}. Only places reachable by public transport from this stop.
3. "name": the usual name of this ${mode === 'bus' ? 'stop' : 'station'} in English (for example "El Vendrell station"), "operator": who runs it, "link": the official timetable page (the operator's site), "sources": the pages you used.
Only facts you found on the web: never invent a line, a time or a colour. When a time varies, give the usual one with "about". Return only JSON:
{"name":"","operator":"","link":"","lines":[{"t":"","c":"#RRGGBB"}],"to":[{"dest":"","time":"","note":""}],"sources":[]}`, 'transport');
  const seen = new Set(), badges = [];
  for (const l of Array.isArray(out.lines) ? out.lines : []) {
    const t = String((l && l.t) || '').trim().slice(0, 24); if (!t || seen.has(t.toLowerCase())) continue; seen.add(t.toLowerCase());
    const col = HEX6.test((l && l.c) || '') ? l.c.toUpperCase() : (mode === 'bus' ? '#0E7C46' : '#1D4FA0');
    badges.push({ t, c: col, ink: lumOf(col) > .45 });
    if (badges.length >= 12) break;
  }
  const to = (Array.isArray(out.to) ? out.to : []).map(d => ({ dest: String((d && d.dest) || '').trim().slice(0, 60), time: String((d && d.time) || '').trim().slice(0, 20), note: String((d && d.note) || '').trim().slice(0, 40) })).filter(d => d.dest && d.time).slice(0, 5);
  if (!badges.length && !to.length) return jp({ status: 'done', message: 'No lines found on the web. Add them by hand.', result: { id: P.id, badges: [], to: [] }, finished_at: new Date().toISOString() });
  const langs = (site.languages || ['en']).filter(l => LANGS.includes(l)), other = langs.filter(l => l !== 'en');
  const texts = [...new Set([...to.flatMap(d => [d.dest, d.note]), String(out.name || '').trim()].filter(Boolean))];
  await jp({ message: `Found ${badges.length} line${badges.length === 1 ? '' : 's'}: translating` });
  const map = other.length && texts.length ? await translate(texts, other, 'en') : {};
  const six = x => x ? Object.fromEntries([['en', x], ...other.map(l => [l, ((map[x] || {})[l]) || x])]) : Object.fromEntries([['en', ''], ...other.map(l => [l, ''])]);
  const link = /^https?:\/\//.test(out.link || '') ? String(out.link) : '';
  const result = { id: P.id, badges, to: to.map(d => ({ dest: six(d.dest), time: d.time, note: six(d.note) })), link, name: out.name ? six(String(out.name).trim().slice(0, 80)) : null,
    operator: String(out.operator || '').slice(0, 80), sources: (Array.isArray(out.sources) ? out.sources : []).filter(u => /^https?:\/\//.test(u)).slice(0, 6), checked: new Date().toISOString().slice(0, 10) };
  // Into the newest copy (the editor may have saved meanwhile), and back to the editor that asked.
  const now = (await rest('/rest/v1/guides?select=content,theme,draft&id=eq.' + j.guide_id))[0];
  const draft = now.draft && now.draft.content ? now.draft : { content: now.content, theme: now.theme };
  const s2 = (((draft.content.files || {}).transport || {}).stations || []).find(x => x.id === P.id);
  if (s2 && !dry) { applyLines(s2, result, langs.length ? langs : ['en']); await rest('/rest/v1/guides?id=eq.' + j.guide_id, { method: 'PATCH', body: { draft: { ...draft, savedAt: new Date().toISOString() } }, headers: { Prefer: 'return=minimal' } }); }
  await jp({ status: 'done', message: `${badges.length} line${badges.length === 1 ? '' : 's'}, ${to.length} destination${to.length === 1 ? '' : 's'}`, result, finished_at: new Date().toISOString() });
}

// The editor's "Near your house" for taxis (find-transport, params.what === 'taxis'): the directory's taxis around the
// house, without the numbers the guide already has. Free, no Claude; nothing is written into the guide.
async function taxisJob(j, jp) {
  await jp({ message: 'Looking for taxis near the house' });
  const g = ((await rest('/rest/v1/guides?select=content,draft&id=eq.' + j.guide_id)) || [])[0];
  const c = (g && (g.draft && g.draft.content ? g.draft.content : g.content)) || {}, h = (c.files || {}).house || {};
  if (!(typeof h.lat === 'number' && typeof h.lng === 'number' && (h.lat || h.lng))) throw new Error('The guide does not know where the house is.');
  const have = (((c.files || {}).transport || {}).taxis || []).flatMap(t => [t.phone, ...((t.alt || []).map(a => a.phone))]).filter(Boolean);
  const taxis = await taxisAt(h, have);
  await jp({ status: 'done', message: taxis.length ? `${taxis.length} ${taxis.length === 1 ? 'taxi' : 'taxis'} found` : 'No taxi found near the house', result: { taxis }, finished_at: new Date().toISOString() });
}

/* ---------- Artistic cover: one of the host's photos redrawn (OpenAI image editing, OPENAI_API_KEY in .env.local) ----------
   "Do it for me" asks for Bauhaus-style shapes in the photo's own colours; otherwise the host's own words. The picture
   must be one of this guide's (its storage folder) or its listing's (Airbnb's image server). The result goes to the
   guide's storage; the host sees it and keeps it or tries again. OpenAI retires image models (gpt-image-1 shut down on
   23 Oct 2026): OPENAI_IMAGE_MODEL in .env.local switches to another one without a code change. */
const ART_PER_DAY = 8, ART_MODEL = () => env.OPENAI_IMAGE_MODEL || 'gpt-image-2.5-sunburst';
const artPrompt = words => words
  ? `Redraw this photo of a holiday home for the cover of its guest guide: ${words}. Keep the house and the viewpoint recognisable. No text, no letters, no people.`
  : 'Redraw this photo of a holiday home as a Bauhaus-style artwork for the cover of its guest guide: flat geometric shapes, clean lines, simple bold forms, a little paper texture, like a screen print. Keep the house, the composition and the viewpoint recognisable. Use the colours of the photo itself. No text, no letters, no people.';
async function coverArtJob(j, jp) {
  if (!env.OPENAI_API_KEY) throw new Error('Artistic covers are not switched on yet.');
  const p = j.params || {}, src = String(p.source || ''), words = String(p.prompt || '').trim().slice(0, 600);
  const ours = src.startsWith(`${URL_}/storage/v1/object/public/guide-assets/${j.guide_id}/`), airbnb = /^https:\/\/a0\.muscache\.com\//.test(src);
  if (!ours && !airbnb) throw new Error('This picture cannot be used. Pick one of your photos.');
  const since = new Date(Date.now() - 864e5).toISOString();
  const recent = await rest(`/rest/v1/guide_jobs?select=id&guide_id=eq.${j.guide_id}&kind=eq.cover-art&id=neq.${j.id}&created_at=gt.${encodeURIComponent(since)}`);
  if ((recent || []).length >= ART_PER_DAY) throw new Error('You have made a lot of covers today. Try again tomorrow.');
  await jp({ message: 'Reading your photo' });
  const img = await fetchRetry(src.split('?')[0] + (airbnb ? '?im_w=1440' : ''));
  if (!img.ok) throw new Error('Your photo could not be read.');
  const fd = new FormData();
  fd.append('model', ART_MODEL()); fd.append('image', new Blob([Buffer.from(await img.arrayBuffer())], { type: img.headers.get('content-type') || 'image/jpeg' }), 'photo.jpg');
  fd.append('prompt', artPrompt(words)); fd.append('size', '1536x1024'); fd.append('quality', 'medium'); fd.append('output_format', 'jpeg'); fd.append('output_compression', '85');
  await jp({ message: 'Drawing your cover' });
  const r = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY }, body: fd, signal: AbortSignal.timeout(240000) });
  const d = await r.json().catch(() => ({}));
  // OpenAI's own words (credits, key, verification) are for us, not the host: they go to the log only
  if (!r.ok) {
    const why = (d.error && (d.error.code || d.error.message)) || '', refused = /moderation|safety/i.test(why + ' ' + ((d.error && d.error.message) || ''));
    log('  OpenAI said:', r.status, String((d.error && d.error.message) || why).slice(0, 200));
    throw new Error(refused ? 'That drawing was refused. Try other words.' : [401, 403, 429].includes(r.status) ? 'Artistic covers are paused for now. Try again later.' : 'The drawing did not work. Try again.');
  }
  const b64 = d.data && d.data[0] && d.data[0].b64_json;
  if (!b64) throw new Error('The drawing came back empty. Try again.');
  await jp({ message: 'Saving your cover' });
  const name = `covers/art-${Date.now().toString(36)}.jpg`;
  const up = await fetchRetry(`${URL_}/storage/v1/object/guide-assets/${j.guide_id}/${name}`, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }, body: Buffer.from(b64, 'base64') });
  if (!up.ok) throw new Error('Your cover could not be saved.');
  log('  cover drawn:', name, ART_MODEL(), d.usage ? `${d.usage.input_tokens} tokens in, ${d.usage.output_tokens} out` : '');
  await jp({ status: 'done', message: 'Your artistic cover is ready', result: { path: name, url: `${URL_}/storage/v1/object/public/guide-assets/${j.guide_id}/${name}` }, finished_at: new Date().toISOString() });
}

/* ---------- Research of the area (docs/plan-fast-builder.md, step 8; Yohann, 29 Oct 2026), in two stages:
   1. At the listing link, with or without an account: a quick search, for the wow and the phone (area_research). The few
      markets nearest the house, whatever their distance (a city has them within a few streets, the countryside 10 to
      20 km away), and the emergency services, with fewer web searches. Things to do come from Google in the swipe deck.
      The browser asks the database (start_area_research: one per area, shared for 14 days with the houses its reach covers, with limits per
      visitor, per network address and in all); this worker does it (runArea) within VISITOR_USD_PER_DAY (default 3 USD
      a day, Claude API only), past which it is left to the build. Rows older than 30 days are removed.
   2. Once the guide has an account: the full research in the background (guide job "research", at most one a day per
      guide): all the markets in reach and the things to do, the build's own questions.
   The build uses the full research, adds the markets the quick one found that it does not have, takes the emergency
   services from the quick one, and only searches what is still missing (areaResearch, mergeQuick). ---------- */
const AREA_KINDS = ['markets', 'emergency'], VISITOR_USD = +env.VISITOR_USD_PER_DAY || 3;
// QUICK_MARKETS (research-brief.mjs): the 5 nearest, a town's market hall counted as one of them (3 Dec 2026).
// emergency: 10 web searches, not 6, since 3 Dec 2026: four groups instead of two, and each new item (the police station,
// the town hall, the power distributor of the municipality, a vet open 24 h) needs about one search and one official page.
const QUICK_SEARCHES = { markets: 8, emergency: 10 }, RESEARCH_PER_DAY = 1, UUID = /^[0-9a-f-]{36}$/;
const kmBetween = (a, b, c, d) => { const R = 6371, t = Math.PI / 180, x = (c - a) * t, y = (d - b) * t; const h = Math.sin(x / 2) ** 2 + Math.cos(a * t) * Math.cos(c * t) * Math.sin(y / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
let areaSweep = 0;
async function runArea(only) {
  if (!only && Date.now() - areaSweep > 3600000) { areaSweep = Date.now(); rest('/rest/v1/area_research?created_at=lt.' + new Date(Date.now() - 30 * 86400000).toISOString(), { method: 'DELETE', headers: { Prefer: 'return=minimal' } }).catch(() => {}); }
  const row = ((await rest('/rest/v1/area_research?select=id,lat,lng,town,region&status=eq.queued' + (only ? '&id=eq.' + only : '') + '&order=created_at.asc&limit=1')) || [])[0];
  if (!row) return null;
  const ap = b => rest('/rest/v1/area_research?id=eq.' + row.id, { method: 'PATCH', body: b, headers: { Prefer: 'return=minimal' } }).catch(() => {});
  if (claudeApi) {
    const midnight = new Date(); midnight.setUTCHours(0, 0, 0, 0);
    const spent = ((await rest('/rest/v1/area_research?select=usd&usd=not.is.null&finished_at=gte.' + midnight.toISOString())) || []).reduce((s, r) => s + (+r.usd || 0), 0);
    if (spent >= VISITOR_USD) { log(`area research for ${row.town || row.id.slice(0, 8)} left to the build: about ${spent.toFixed(2)} USD spent today (VISITOR_USD_PER_DAY=${VISITOR_USD})`);
      const [taxis, apps] = await Promise.all([within(taxisAt(row), 60000, []), appsAt(row)]);   // free, no Claude (the visitors' budget is spent: the ride apps as kept)
      await ap({ status: 'limited', message: 'Left to the build: today\'s research for visitors is spent', ...(taxis.length || apps.length ? { result: { ...(taxis.length ? { taxis } : {}), ...(apps.length ? { apps } : {}) } } : {}), finished_at: new Date().toISOString() }); return null; }
  }
  const won = await rest('/rest/v1/area_research?id=eq.' + row.id + '&status=eq.queued', { method: 'PATCH', body: { status: 'running' }, headers: { Prefer: 'return=representation' } });
  if (!won || !won[0]) return;
  log('researching the area of', row.town || `${row.lat}, ${row.lng}`, row.id.slice(0, 8));
  const work = (async () => {
    const dir = join(HERE, 'jobs', 'area-' + row.id), meter = { usd: 0 };
    const taxisP = taxisAt(row);   // free, beside the paid search; written even when that fails
    const appsP = appsAt(row, RESEARCHING ? appsAsk(meter) : null, meter);   // ride apps: free when the record is fresh, else one search on this row's meter
    try {
      rmSync(dir, { recursive: true, force: true });
      // The municipality of the row's point (GeoNames, ours to keep): the brief names it, nothing of the host's is needed.
      const m = await muniSoon({ lat: +row.lat, lng: +row.lng });
      await research({ town: row.town, region: row.region, lat: row.lat, lng: row.lng, ...(m ? { place: m } : {}) }, dir, null, { meter, parts: AREA_KINDS, rules: { markets: QUICK_MARKETS }, searches: QUICK_SEARCHES, together: true, early: true });
      const result = Object.fromEntries(AREA_KINDS.filter(k => existsSync(join(dir, k + '.json'))).map(k => [k, JSON.parse(readFileSync(join(dir, k + '.json'), 'utf8'))]));
      if (!Object.keys(result).length) throw new Error('Nothing came back from the research');
      if (m) result.place = { town: m.town, province: m.province, ...(m.sea ? { sea: m.sea } : {}), source: 'geonames', fetched: m.fetched };   // the row's point is the area's, not exactly the house's: the builder does not fill a town or tick Beaches from it
      const taxis = await taxisP; if (taxis.length) result.taxis = taxis;
      const apps = await appsP; if (apps.length) result.apps = apps;
      const reach = Math.max(0, ...(((result.markets || {}).markets) || []).filter(m => m.lat != null && m.lng != null).map(m => kmBetween(+row.lat, +row.lng, +m.lat, +m.lng)));   // the database shares it within half of this
      await ap({ status: 'done', result, reach_km: reach ? +reach.toFixed(2) : null, usd: claudeApi ? +meter.usd.toFixed(3) : null, message: null, finished_at: new Date().toISOString() });
      log(`  area researched (reach ${reach.toFixed(1)} km): ${Object.keys(result).join(', ')}${claudeApi ? `, about ${meter.usd.toFixed(2)} USD` : ''}`);
    } catch (e) { log('  area research FAILED:', e.message); const taxis = await taxisP, apps = await appsP; await ap({ status: 'failed', message: String(e.message).slice(0, 200), ...(taxis.length || apps.length ? { result: { ...(taxis.length ? { taxis } : {}), ...(apps.length ? { apps } : {}) } } : {}), usd: claudeApi ? +meter.usd.toFixed(3) : null, finished_at: new Date().toISOString() }); }
    finally { rmSync(dir, { recursive: true, force: true }); }
  })();
  RUNNING.set(row.id, { guide: null, kind: 'area', work });
  work.finally(() => RUNNING.delete(row.id));
  return { work };   // in an object: returned as it is, the promise would make the caller wait for the whole research
}
// The municipality a research's point lies in (GeoNames, worker/place-facts.mjs), for its brief: a few tenths of a second
// from the country file kept on disk. When the file is being fetched again (every 30 days, or the first time), the research
// does not wait more than 20 s for it: it goes on without (the download goes on and serves the next one).
const muniSoon = at => new Promise(done => { const t = setTimeout(() => { log('  the municipality not found in time, the research goes on without it'); done(null); }, 20000); t.unref?.();
  municipalityAt(at, { log: (...a) => log(' ', ...a) }).then(m => { clearTimeout(t); done(m); }); });
// The full research of a guide (job "research"), queued by the browser once the guide has an account. The place comes
// with the job (where the host's device had it), else from the answers.
async function researchJob(j, jp) {
  const since = new Date(Date.now() - 86400000).toISOString();
  const recent = await rest(`/rest/v1/guide_jobs?select=id&guide_id=eq.${j.guide_id}&kind=eq.research&status=in.(running,done)&id=neq.${j.id}&created_at=gt.${encodeURIComponent(since)}`);
  if ((recent || []).length >= RESEARCH_PER_DAY) return jp({ status: 'failed', message: 'This area was already researched today.', finished_at: new Date().toISOString() });
  const g = ((await rest('/rest/v1/guides?select=answers&id=eq.' + j.guide_id)) || [])[0] || {}, p = j.params || {};
  const A = { ...(g.answers || {}), ...Object.fromEntries(['lat', 'lng', 'town', 'region'].filter(k => p[k] != null && p[k] !== '').map(k => [k, p[k]])) };
  if (!A.lat || !A.lng) throw new Error('We do not know where the house is yet.');
  const dir = join(HERE, 'jobs', 'research-' + j.id), meter = { usd: 0 };
  try {
    rmSync(dir, { recursive: true, force: true }); await jp({ message: 'Researching your area' });
    // It needs nothing from the host (Yohann, 12 Nov 2026): it starts with the listing's position, before any answer. The
    // municipality the house lies in (GeoNames, ours to keep) goes into the brief, and to the builder at once (start.js
    // fills the town with it when the host and the listing gave none). The host's distance cuts what was found later, in
    // the deck and at the build (research-brief.mjs); their interests stay out of it.
    // The taxis around the house, free (our open directory), for the builder's "Taxis near your house": in the result as
    // soon as they come, beside the paid search, which never waits for them.
    let taxis = [], apps = [], placeNow = null, words = null, wordsP = null, wordsOff = false;
    // The found places' words in the maker's languages (card-words.mjs) are kept here and written into every reading of
    // the result, never into the research's file: the translation runs beside the markets' search and may end at any time.
    const read = () => { const o = { ...Object.fromEntries(['markets', 'todo'].filter(k => existsSync(join(dir, k + '.json'))).map(k => [k, JSON.parse(readFileSync(join(dir, k + '.json'), 'utf8'))])), ...(placeNow ? { place: placeNow } : {}), ...(taxis.length ? { taxis } : {}), ...(apps.length ? { apps } : {}) };
      if (words && o.todo) applyWords(o.todo.items, words); return o; };
    const taxisP = taxisAt(A).then(t => { taxis = t; return t.length ? jp({ result: read() }) : null; }).catch(() => {});
    const appsP = appsAt(A, appsAsk(meter), meter).then(a => { apps = a; return a.length ? jp({ result: read() }) : null; }).catch(() => {});
    const m = await muniSoon({ lat: +A.lat, lng: +A.lng });
    const place = m ? { town: m.town, province: m.province, ...(m.sea ? { sea: m.sea } : {}), source: 'geonames', fetched: m.fetched } : null;   // sea: the nearest beach, for the builder's Beaches
    placeNow = place;
    if (m) { A.place = m; await jp({ result: { place } }); if (taxis.length) await jp({ result: read() }); }
    // Things to do first: as soon as they are checked the host gets them as cards (start.js, researchCards), the rest goes on.
    // One after the other, not side by side: the big questions stay within the API's tokens per minute (see research()).
    await research(A, dir, null, { meter, parts: ['todo', 'markets'], rules: earlyRules(A), early: true, onPart: async kind => {
      if (kind === 'todo') { const f = join(dir, 'todo.json'), o = JSON.parse(readFileSync(f, 'utf8')), ids = new Set();
        for (const it of o.items || []) { let n = slugOf(it.name_local || nameOf(it.name)); while (ids.has(n)) n += '-2'; ids.add(n); it.id = n; }
        o.items = await checkOnGoogle(o.items || [], 'todo', { lat: +A.lat, lng: +A.lng }, () => {});
        localNames(o.items);   // a place's own local name for Spanish, French and Catalan, where no translator is needed (1 Dec 2026)
        writeFileSync(f, JSON.stringify(o, null, 1));
        // Their description and kind in Spanish, French and Catalan (21 Nov 2026): one question to the translator, beside the
        // rest of the research, which never waits for it. The cards go to the host in English at once (below) and again
        // with their words when they come; on any error, past its ceiling or past the day's budget the English stays.
        wordsP = cardWords(o.items, (texts, langs, src) => translate(texts, langs, src, null, meter), { log: m => log('  ' + m) })
          .then(map => { if (wordsOff) return null; words = map || {};   // none came: an empty map, so a name that waited for its words is its local name alone
            if (map) log(`  cards' words: ${Object.keys(map).length} texts in ${['es', 'fr', 'ca'].join(', ')}`); return jp({ result: read() }); }).catch(() => {}); }
      // The markets located too (13 Nov 2026): Google's id only, so a guest who opens a market we hold no hours for gets
      // Google's own live line (engine/src/gcard.js). Nothing is asked about its status and no market is dropped here:
      // for an account billed in Europe Google's "closed" may only be shown to a person, never used by a job.
      if (kind === 'markets') { const f = join(dir, 'markets.json'), o = JSON.parse(readFileSync(f, 'utf8'));
        o.markets = await checkOnGoogle(o.markets || [], 'markets', { lat: +A.lat, lng: +A.lng }, () => {}); writeFileSync(f, JSON.stringify(o, null, 1)); }
      await jp({ result: read() }); } });
    await within(Promise.all([taxisP, appsP]), 90000, null);
    if (wordsP) await within(wordsP, 5000, null);   // long done by now (the markets' search takes minutes); never a real wait
    wordsOff = true;   // words that came later than this are dropped: the result below is the job's last
    const result = read();
    const events = await firstEvents(A, meter).catch(e => { log('  events search skipped:', e.message); return null; });
    if (events) result.events = events;
    if (!Object.keys(result).filter(k => k !== 'place' && k !== 'taxis' && k !== 'apps').length) throw new Error('Nothing came back from the research. Try again later.');
    await jp({ status: 'done', result, message: Object.keys(result).join(', '), finished_at: new Date().toISOString() });
    log(`  guide area researched: ${Object.keys(result).join(', ')}${claudeApi ? `, about ${meter.usd.toFixed(2)} USD` : ''}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
// The first events of a new guide, found with the rest of its research (Yohann, 30 Oct 2026: a new guide opens with events,
// about 0.95 USD). The same search as the monthly run, with the early research's reach (EV_EARLY: the main ones up to
// 60 km, nothing of the host's); the build takes them like the markets, cut to the host's distance (eventsInReach).
async function firstEvents(A, meter = null) {
  const R = A.city ? EV_REACH.city : EV_EARLY, today = dayStr(new Date());
  const found = (await searchEvents({ ...A, radius: R.far }, { reach: R, meter, early: true })).filter(f => (f.dates || []).some(d => (d.end || d.start) >= today));
  for (const f of found) f.id = slugOf(f.name_local || nameOf(f.name));
  const file = { items: [] }; mergeEvents(file, found, today, R);
  return file.items.length ? { items: file.items } : null;
}
// For a build: the full research of this guide and the quick one from its link, when they are for this place (within
// 5 km). Not finished yet: the build waits (up to 15 minutes; the jobs loop takes them within seconds) rather than paying
// twice. Returns the quick research, for mergeQuick after the build's own research.
async function areaResearch(A, dir, id) {
  mkdirSync(dir, { recursive: true });
  const near = r => !r || r.lat == null || !(A.lat && A.lng) || kmBetween(+r.lat, +r.lng, +A.lat, +A.lng) <= 5;
  const settled = async url => { let r = null;
    for (let i = 0; i < 60; i++) { r = ((await rest(url).catch(() => [])) || [])[0]; if (!r || !['queued', 'running'].includes(r.status)) break; if (i === 0) say(id, 'Finishing the research of your area'); await new Promise(ok => setTimeout(ok, 15000)); }
    return r; };
  const used = [];
  const full = await settled(`/rest/v1/guide_jobs?select=status,result,params&guide_id=eq.${id}&kind=eq.research&order=created_at.desc&limit=1`);
  if (full && full.status === 'done' && full.result && near(full.params)) for (const k of ['markets', 'todo', 'events']) if (full.result[k]) { writeFileSync(join(dir, k + '.json'), JSON.stringify(full.result[k], null, 1)); used.push(k); }
  let quick = null;
  if (UUID.test(String(A._research || ''))) {
    const r = await settled('/rest/v1/area_research?select=status,lat,lng,result&id=eq.' + A._research);
    if (r && r.status === 'done' && r.result && near(r)) { quick = r.result; if (quick.emergency && !existsSync(join(dir, 'emergency.json'))) { writeFileSync(join(dir, 'emergency.json'), JSON.stringify(quick.emergency, null, 1)); used.push('emergency'); } }
  }
  if (used.length) log('  research done before the build used:', used.join(', '));
  return quick;
}
// After the build's own research: the markets the quick search found that the full one does not have are added; if the
// build has no markets at all (its search did not work), the nearest ones from the quick search at least. The same market
// found by both is listed once (same-market.mjs, 25 Nov 2026: La Bisbal's Wednesday market came in twice, under two ids
// and two pins): the research's record stays and takes from the quick one only what it lacks.
// (Its import stands here, beside its one use, so that it is no part of the import lines at the top of this file.)
import { joinQuick } from './same-market.mjs';
function mergeQuick(dir, quick) {
  const q = (((quick || {}).markets || {}).markets || []); if (!q.length) return;
  const f = join(dir, 'markets.json');
  if (!existsSync(f)) { writeFileSync(f, JSON.stringify(quick.markets, null, 1)); log('  markets from the quick search only'); return; }
  const r = joinQuick(JSON.parse(readFileSync(f, 'utf8')), q);
  if (!r.added && !r.joined) return;
  writeFileSync(f, JSON.stringify(r.file, null, 1));
  log(`  ${r.added} market(s) from the quick search added${r.joined ? `, ${r.joined} already found by the research (listed once)` : ''}`);
}
// The host's distance ("Your area") on what the research found, which searched a reach of its own: the markets beyond it
// are left out, the 4 nearest always stay; the events as the monthly run keeps them (research-brief.mjs). Things to do need
// no cut: only what the host chose goes in the guide.
function reachCut(dir, A) {
  const house = { lat: +A.lat, lng: +A.lng }, mf = join(dir, 'markets.json'), ef = join(dir, 'events.json');
  if (existsSync(mf)) { const o = JSON.parse(readFileSync(mf, 'utf8')), r = inReach(o.markets, house, A.radius);
    if (r.dropped) { o.markets = r.markets; if (Array.isArray(o.categories)) o.categories = o.categories.filter(c => o.markets.some(m => m.category === c)); writeFileSync(mf, JSON.stringify(o, null, 1)); log(`  ${r.dropped} market(s) beyond the host's distance left out`); } }
  if (existsSync(ef)) { const o = JSON.parse(readFileSync(ef, 'utf8')), r = eventsInReach(o.items, A.radius, { city: !!A.city });
    if (r.dropped) { o.items = r.items; writeFileSync(ef, JSON.stringify(o, null, 1)); log(`  ${r.dropped} event(s) beyond the host's distance left out`); } }
}

// A place the host added or found in the editor (Eat and drink, Nightlife, Attractions): its facts through the build's own
// chain (worker/place-job.mjs), returned in the job for the open editor, which fills only what the place does not have.
// Claude API only (placeAsk), at most 30 a day per guide; the chain's cost goes on the worker's daily budget.
const placeJob = (j, jp) => placeFactsJob(j, jp, { rest, store: makeStore(rest), ask: placeAsk, again: placeAgain, GK: env.GOOGLE_PLACES_KEY || null,
  python: env.OVERTURE_PYTHON || 'python3', log: (...a) => log(' ', ...a) });

// Up to three jobs run side by side (each one mostly waits for Claude). Two jobs that write the same guide (translate,
// automatic events) never run together; searches for suggestions and place facts write nothing to the guide, so they never wait.
const RUNNING = new Map(), MAX_JOBS = 3, WRITES = k => k === 'translate' || k === 'auto-events' || k === 'find-transport';
let STOPPING = false;   // set by SIGTERM: no new jobs or builds
const DRAFTS = makeDraftLane({ rest, max: Math.max(1, +env.FIRST_DRAFT_AT_ONCE || 2), stopping: () => STOPPING, log, handle: (j, jp) => firstDraftJob(j, jp, { rest, log: (...a) => log(' ', ...a), ...storageFor({ url: URL_, key: KEY, fetchImpl: fetchRetry }) }) });
async function runJobs() {
  await DRAFTS.tick().catch(e => log('first drafts:', e.message));   // their own slots, never one of the three below
  if (STOPPING || RUNNING.size >= MAX_JOBS) return;
  // 25 read (10 before 8 Dec 2026): a translate job told to wait (params.wait, a retry of the other languages) is passed
  // over until its time, and the jobs behind it still run.
  const jobs = await rest('/rest/v1/guide_jobs?select=id,guide_id,kind,langs,params&status=eq.queued&kind=neq.first-draft&order=created_at.asc&limit=25');
  for (const j of jobs || []) {
    if (RUNNING.size >= MAX_JOBS) break;
    if (waiting(j)) continue;
    if (WRITES(j.kind) && [...RUNNING.values()].some(r => r.guide === j.guide_id && WRITES(r.kind))) continue;
    const jp = b => rest('/rest/v1/guide_jobs?id=eq.' + j.id, { method: 'PATCH', body: b, headers: { Prefer: 'return=minimal' } }).catch(e => log('  job', j.id.slice(0, 8), 'status not written:', e.message));
    const won = await rest('/rest/v1/guide_jobs?id=eq.' + j.id + '&status=eq.queued', { method: 'PATCH', body: { status: 'running', message: j.kind === 'translate' ? 'Translating' : j.kind === 'cover-art' ? 'Starting the drawing' : j.kind === 'place-facts' ? 'Starting to look' : 'Starting the search' }, headers: { Prefer: 'return=representation' } });
    if (!won || !won[0]) continue;
    log(j.kind === 'translate' ? 'translating' : j.kind === 'cover-art' ? 'drawing' : j.kind === 'place-facts' ? 'looking up a place,' : 'searching', 'job', j.id.slice(0, 8), j.kind === 'translate' ? (j.langs || []).join(',') : j.kind);
    const work = (async () => {
      // Paid work the house's plan does not include is not done (plans.mjs; with the plans off, every job as before).
      if (!(await planOfGuide(rest, j.guide_id)).job(j.kind)) { log('  not in the house\'s plan:', j.kind); return jp({ status: 'failed', message: NOT_IN_PLAN, finished_at: new Date().toISOString() }); }
      try { if (j.kind === 'translate') await translateJob(j, jp); else if (j.kind === 'cover-art') await coverArtJob(j, jp); else if (j.kind === 'auto-events') await autoEventsJob(j, jp); else if (j.kind === 'find-transport') await transportJob(j, jp); else if (j.kind === 'research') await researchJob(j, jp); else if (j.kind === 'place-facts') await placeJob(j, jp); else if (FIND[j.kind]) await findJob(j, jp); else throw new Error('Unknown job: ' + j.kind); }
      catch (e) { log('  job FAILED:', e.message); problem('job_failed', `${j.kind}: ${e.message}`, { guide: j.guide_id, more: { job: j.id, kind: j.kind } }); await jp({ status: 'failed', message: String(e.message).slice(0, 200), finished_at: new Date().toISOString() }); }
    })();
    RUNNING.set(j.id, { guide: j.guide_id, kind: j.kind, work });
    work.finally(() => RUNNING.delete(j.id));
  }
  if (RESEARCHING && !STOPPING && RUNNING.size < MAX_JOBS) await runArea().catch(e => log('area research:', e.message));
}
async function tick() {
  await runJobs().catch(e => log('jobs:', e.message));
  await recover();
  for (let g; !STOPPING && (g = await claim());) {
    log('building', g.slug);
    try { await build(g); }
    catch (e) {
      log('  FAILED:', e.message);
      problem('build_failed', e.message, { guide: g.id, owner: g.owner, slug: g.slug });
      await lastSay;
      await patch(g.id, g.fdFinish ? { status: 'draft', message: FINISH_FAILED } : { status: 'failed', message: String(e.message).slice(0, 300), finished_at: new Date().toISOString() }).catch(e2 => log('  failed status not written:', e2.message));   // a first draft stays one, its draft untouched
      try { rmSync(resolve(ROOT, 'sites', 'w-' + g.id.slice(0, 8)), { recursive: true, force: true }); } catch (e2) {}
    }
  }
}
// npm run refresh-events [-- --slug <slug>] [--apply]: the monthly run of automatic events (scheduled task). Without --apply it
// searches and reports what it would change, writing nothing.
if (process.argv.includes('--refresh-events')) {
  const slug = argOf(process.argv, '--slug'), apply = process.argv.includes('--apply');
  const rows = await rest(`/rest/v1/guides?select=id,slug,content,answers&${slug ? 'slug=eq.' + encodeURIComponent(slug) : 'status=eq.published'}`);
  let on = 0;
  for (const g of rows || []) {
    if (!(g.content && g.content.files && g.content.files.events && (g.content.files.events.auto || {}).on)) { if (slug) console.log(`${g.slug}: automatic events are off.`); continue; }
    if (!(await planOfGuide(rest, g.id)).job('auto-events')) { console.log(`${g.slug}: automatic events are not in the house's plan.`); continue; }   // plans.mjs
    on++;
    try { const r = await refreshEvents(g, { apply }); console.log(`${g.slug}: ${r.found} found in the next three months; ${evLine(r)}${apply ? '' : ' (dry run: nothing written, add --apply)'}`); for (const l of r.details || []) console.log('  + ' + l); }
    catch (e) { console.log(`${g.slug}: did not work: ${e.message}`); }
  }
  // Always a line, so that a run that refreshed nothing cannot look like one that worked (the monthly report of 1 Nov 2026).
  if (!slug) console.log(`${(rows || []).length} published guide(s), ${on} with automatic events on.`); else if (!(rows || []).length) console.log(`No guide ${slug}.`);
  process.exit(0);
}
// node worker/guide-worker.mjs --area-research <id>: that one area research (still queued) now, as the worker does it,
// written to its row. To try it without the queue, next to a running worker (which may take it first).
if (process.argv.includes('--area-research')) {
  const id = process.argv[process.argv.indexOf('--area-research') + 1] || '';
  if (!/^[0-9a-f-]{36}$/.test(id)) { console.error('Use: --area-research <id of a queued area_research row>'); process.exit(1); }
  const started = await runArea(id);
  if (!started) { console.error('No queued area research with that id (or today\'s research for visitors is spent).'); process.exit(1); }
  await started.work; const r = ((await rest('/rest/v1/area_research?select=status,message,usd,result&id=eq.' + id)) || [])[0] || {};
  log(`${r.status}${r.message ? ': ' + r.message : ''}${r.usd != null ? `, about ${(+r.usd).toFixed(2)} USD` : ''}. Parts: ${Object.keys(r.result || {}).join(', ') || 'none'}`);
  process.exit(r.status === 'done' ? 0 : 1);
}
// node worker/guide-worker.mjs --find find-todo|find-markets|find-events --slug <slug>: one "Find more" search for a guide,
// as the editor's button runs it (web search, Google check, translation), printed here and written nowhere. To try a new
// computer or server, or RESEARCH=api, without the queue (and alongside a running worker).
// node worker/guide-worker.mjs --find find-rail-brands: the iryo and Ouigo search, asked once whatever the record's age,
// printed (each company's stations, its sources, whether it was sure, the cost) and written nowhere.
// node worker/guide-worker.mjs --find find-taxis --slug <slug>: the taxis of our open directory around a guide's house, as
// the editor's "Near your house" gets them (free), printed and written nowhere.
// node worker/guide-worker.mjs --find find-ride-apps: the ride apps' search, asked once whatever the record's age, the
// cities placed by our gazetteer, printed (each app's cities, its sources, whether it was sure, the cost), written nowhere.
// node worker/guide-worker.mjs --find find-delivery-apps: the same for the food delivery apps (Glovo, Uber Eats, Just Eat).
if (process.argv.includes('--find') && ['find-ride-apps', 'find-delivery-apps'].includes(process.argv[process.argv.indexOf('--find') + 1])) {
  const meter = { usd: 0 }, kind = process.argv[process.argv.indexOf('--find') + 1] === 'find-delivery-apps' ? 'delivery' : 'rides', LIST = kind === 'delivery' ? DELIVERY : APPS;
  log(`${kind === 'delivery' ? 'Food delivery apps' : 'Ride apps'} (${LIST.map(a => a.name).join(', ')}). Research: ${RESEARCH === 'api' ? 'Claude API' : 'claude command'}. Nothing is written.`);
  const r = await refreshApps({ rest: async p => { if (/ride_apps\?select/.test(p)) return []; throw new Error('the dry run writes nothing'); }, ask: (kind === 'delivery' ? deliveryAsk : appsAsk)(meter), place: placeCities, meter, log, force: true, dry: true, kind });
  if (!r.asked) { log('did not work: nothing was asked'); process.exit(1); }
  for (const a of LIST) {
    const x = r.answer[a.id], raw = ((r.answer && r.answer[a.id]) || {});
    console.log(`\n${a.name}: ${x.sure ? 'sure, ' + x.cities.length + ' cities placed' : 'NOT sure (' + x.why + '), nothing would be kept'}`);
    if (x.sure) console.log('  ' + x.cities.map(c => c.name).join(', ')); console.log('  sources: ' + ((raw.sources) || []).join(', '));
  }
  console.log(`\nabout ${meter.usd.toFixed(2)} USD${RESEARCH === 'api' ? '' : ' (the claude command does not say)'}`);
  process.exit(0);
}
if (process.argv.includes('--find') && process.argv[process.argv.indexOf('--find') + 1] === 'find-taxis') {
  const slug = argOf(process.argv, '--slug');
  if (!slug) { console.error('Use: --find find-taxis --slug <slug>'); process.exit(1); }
  const g = ((await rest(`/rest/v1/guides?select=id,content,draft&slug=eq.${encodeURIComponent(slug)}`)) || [])[0];
  if (!g) { console.error(`No guide ${slug}.`); process.exit(1); }
  const c = g.draft && g.draft.content ? g.draft.content : g.content, h = ((c || {}).files || {}).house || {};
  const have = ((((c || {}).files || {}).transport || {}).taxis || []).map(t => t.phone).filter(Boolean);
  log(`Taxis near ${slug}'s house, from our open directory. Nothing is written.`);
  const t = await taxisAt(h, have);
  for (const x of t) console.log(`  ${x.name}, ${x.town}, ${x.km} km${x.web ? ', has a website' : ''}`);
  console.log(t.length ? `${t.length} taxis (the guide's own numbers left out)` : 'No taxi found near the house');
  process.exit(0);
}
if (process.argv.includes('--find') && process.argv[process.argv.indexOf('--find') + 1] === 'find-rail-brands') {
  const hs = hsStations(), meter = { usd: 0 };
  log(`iryo and Ouigo, ${hs.length} high speed stations. Research: ${RESEARCH === 'api' ? 'Claude API' : 'claude command'}. Nothing is written.`);
  let out = null;
  try { out = await brandsAsk(meter)(brandsPrompt(hs)); } catch (e) { log('did not work:', e.message); process.exit(1); }
  const r = readBrands(out, hs.map(s => s.id)), name = new Map(hs.map(s => [s.id, s.name]));
  for (const k of ['iryo', 'ouigo']) {
    const a = r[k], raw = (out && out[k]) || {};
    console.log(`\n${k}: ${a.sure ? 'sure' : 'NOT sure (' + a.why + '), nothing would be kept'}`);
    for (const s of (a.sure ? a.seen : (Array.isArray(raw.stations) ? raw.stations : []))) console.log(`  ${s.id}  ${name.get(String(s.id)) || '(not one of ours)'}  (the source: ${s.name || '?'})`);
    console.log('  sources: ' + ((a.sure ? a.sources : raw.sources) || []).join(', '));
  }
  console.log(`\nabout ${meter.usd.toFixed(2)} USD${RESEARCH === 'api' ? '' : ' (the claude command does not say)'}`);
  process.exit(0);
}
if (process.argv.includes('--find')) {
  const kind = process.argv[process.argv.indexOf('--find') + 1], slug = argOf(process.argv, '--slug');
  if (!(FIND[kind] || kind === 'find-transport') || !slug) { console.error('Use: --find find-todo|find-markets|find-events --slug <slug>, or --find find-transport --slug <slug> --station <id>'); process.exit(1); }
  const g = (await rest(`/rest/v1/guides?select=id&slug=eq.${encodeURIComponent(slug)}`))[0];
  if (!g) { console.error(`No guide ${slug}.`); process.exit(1); }
  if (kind === 'find-transport') {   // the lines through one station of the guide, as the editor's "Refresh the lines" finds them
    const sid = process.argv[process.argv.indexOf('--station') + 1] || '';
    log(`Getting around, ${slug}, station ${sid}. Research: ${RESEARCH === 'api' ? 'Claude API' : 'claude command'}. Nothing is written.`);
    let res = null;
    try { await transportJob({ id: '00000000-0000-0000-0000-000000000000', guide_id: g.id, kind, params: { id: sid } }, async b => { if (b.message) log(b.message); if (b.result) res = b.result; }, { dry: true }); }
    catch (e) { log('did not work:', e.message); process.exit(1); }
    console.log(JSON.stringify({ lines: res.badges.map(b => `${b.t} ${b.c}${b.ink ? ' (dark text)' : ''}`), to: res.to.map(d => `${d.dest.en} ${d.time}${d.note.en ? ' · ' + d.note.en : ''}`), link: res.link, operator: res.operator, name: res.name, sources: res.sources }, null, 1));
    process.exit(0);
  }
  log(`Find more, ${kind}, ${slug}. Research: ${RESEARCH === 'api' ? 'Claude API' : 'claude command'}. Nothing is written.`);
  let res = null;
  try { await findJob({ id: '00000000-0000-0000-0000-000000000000', guide_id: g.id, kind }, async b => { if (b.message) log(b.message); if (b.result) res = b.result; }); }
  catch (e) { log('did not work:', e.message); process.exit(1); }
  for (const it of res.items) console.log(`  ${nameOf(it.name)}${it.town ? ` (${it.town})` : ''}, ${it.km_from_house} km${it._google ? ': ' + it._google : ''}`);
  const outFile = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : '';   // --out <file>: the whole result, as the editor gets it
  if (outFile) { writeFileSync(outFile, JSON.stringify(res, null, 1)); log('result in', outFile); }
  process.exit(0);
}
// One worker at a time: a second one would put the first one's running jobs back in the queue (below). Since 28 Oct 2026
// the worker starts by itself (worker/autostart.sh), so a copy started by hand stops here.
{ const pidFile = join(tmpdir(), 'guide-worker.pid');
  const other = existsSync(pidFile) ? +readFileSync(pidFile, 'utf8') : 0;
  if (other && other !== process.pid && (spawnSync('ps', ['-o', 'command=', '-p', String(other)], { encoding: 'utf8' }).stdout || '').includes('guide-worker.mjs')) {
    console.error(`Another guide worker is already running (process ${other}). It starts by itself: sh worker/autostart.sh status (or restart).`);
    process.exit(1);
  }
  writeFileSync(pidFile, String(process.pid)); }
log(`Guide worker on. Database ${URL_}. Publish on build: ${AUTO_PUBLISH}. Research: ${RESEARCH}.`);
// A server stops the worker with SIGTERM (an update, a restart): it takes nothing new and finishes what is running (a search
// is paid for), then exits. A second SIGTERM, or Ctrl+C, stops at once: what was running starts again at the next start.
process.on('SIGTERM', () => { if (STOPPING) process.exit(0); STOPPING = true; log(`Stopping: finishing ${RUNNING.size + DRAFTS.running.size} job(s) and any build, taking nothing new.`); });
// HEARTBEAT_URL (optional, a monitoring service's ping address): pinged at most once a minute while the worker can reach
// the database, so we hear when it stops.
let lastBeat = 0;
const beat = () => { if (env.HEARTBEAT_URL && Date.now() - lastBeat > 60000) { lastBeat = Date.now(); fetch(env.HEARTBEAT_URL, { signal: AbortSignal.timeout(10000) }).catch(() => {}); } };
// Jobs still "running" and guides still "generating" belong to a worker that was stopped (only one runs at a time):
// they start again from the beginning, at once (recover() alone would wait 30 minutes).
{ const back = await rest('/rest/v1/guide_jobs?status=eq.running', { method: 'PATCH', body: { status: 'queued', message: 'Starting again' }, headers: { Prefer: 'return=representation' } }).catch(() => []);
  if ((back || []).length) log(`${back.length} job(s) interrupted by the last stop: queued again.`);
  const areas = await rest('/rest/v1/area_research?status=eq.running', { method: 'PATCH', body: { status: 'queued' }, headers: { Prefer: 'return=representation' } }).catch(() => []);
  if ((areas || []).length) log(`${areas.length} area research(es) interrupted by the last stop: queued again.`);
  // Each one through requeue(): counted, and a guide whose build stopped three times in a day is set failed instead.
  const stopped = await rest('/rest/v1/guides?status=eq.generating&select=id,slug,owner').catch(() => []);
  const built = [];
  for (const g of stopped || []) if (await requeue(g, 'Starting again')) built.push(g);
  if (built.length) log(`${built.map(g => g.slug).join(', ')}: build interrupted by the last stop, queued again.`); }
if (ONCE) { await tick(); while (RUNNING.size || DRAFTS.running.size) { await Promise.all([...RUNNING.values(), ...DRAFTS.running.values()].map(r => r.work)); await tick(); } log('done'); }
else {
  const timer = setInterval(() => runJobs().catch(e => log('jobs:', e.message)), POLL);   // jobs from the editor start even while a guide is being built
  // The heartbeat also goes from a timer while a tick is under way: a build of 15 minutes must not look like a dead worker.
  // Only during a tick, so a worker stuck outside one (the database out of reach between ticks) still goes silent.
  let ticking = false;
  setInterval(() => { if (ticking) beat(); }, POLL).unref();
  while (!STOPPING) { ticking = true; try { await tick(); beat(); sweepPhotos().catch(e => log('photos of deleted houses:', e.message)); } catch (e) { log('waiting, could not reach the database:', e.message); } ticking = false; await new Promise(r => setTimeout(r, POLL)); }
  clearInterval(timer);
  await Promise.all([...RUNNING.values(), ...DRAFTS.running.values()].map(r => r.work));
  log('stopped'); process.exit(0);
}
