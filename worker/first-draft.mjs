#!/usr/bin/env node
// The first draft of a guide (stage 1 of "the phone is the final guide", approved by Yohann on 2 Dec 2026): about a minute
// after a host saves, a real guide made by the generator from what the listing and the host's answers give, with no
// research and no translation, kept as a private draft the host then works on with the real viewer as the phone. "Finish
// my guide" adds the research and the translation later (not here). The worker runs it as the job first-draft (below,
// firstDraftJob in its own lane, makeDraftLane); nothing queues that job yet (the maker will, behind a switch).
//
// What a first draft holds: what the host and the listing gave (name, texts, rooms and photos, house guide, Wi-Fi, The
// look), plus what is free today and needs no Claude and no Google:
//  - the train stations (Renfe's open files) and the metro, tram and bus stops (our own stops), written by the generator;
//  - the taxis of our open directory (Overture, worker/place-facts.mjs overtureTaxis, the engine's txPick), waited for 10 s
//    at most (the build waits up to 120 s): none after that, the host's own taxi still written;
//  - the ride apps from the kept record (table ride_apps, read only: never renewed here, Claude is not asked), and the food
//    delivery apps the same way, only where the launch desk's part restaurants/delivery is on (on in no country today);
//  - iryo and Ouigo on high speed stations from the kept record (table rail_brands, read only), 10 s at most;
//  - the towns the host picked from our own list (no Google, no Claude), and Emergencies with the module's minimum (112).
// What it leaves out: markets, events, emergency contacts beyond 112, the places the research finds, the host's typed
// places located on Google (they stay in the guide with no pin and no facts, as a build without a Google key does), the
// translation into the guide's other languages, the markets listed for the host's maker (holdBack: no markets).
// Nothing paid can be reached from here: no Claude client and no Google key are ever made or read in this file, every
// ask is null, and the root .env (the Google key) is never read.
//
// firstDraft(g, deps): the function; it never writes the guide's row (the caller decides: a later step writes content and
// theme only while the row is still a draft with no content).
// Command line, for measuring (writes nothing to the database, ever):
//   node worker/first-draft.mjs --slug <slug> --time [--photos <n>] [--upload-scratch]
// --photos <n>: the answers carry exactly n listing photos, the listing's own addresses repeated in order, each in its room.
// --upload-scratch: the images go to guide-assets/_timing/<random>/..., timed, and every object put there is removed at the
// end, also on failure. Without it the upload is skipped. Settings: SUPABASE_SERVICE_KEY (and SUPABASE_URL) in the
// environment or worker/.env.local; never printed.
import { readFileSync, existsSync, mkdirSync, writeFileSync, readdirSync, statSync, rmSync } from 'node:fs';
import { resolve, dirname, join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { townPoint, overtureTaxis } from './place-facts.mjs';
import { placesOf, ownEntries } from './host-places.mjs';
import { countryOf, readLaunch, launchFor } from './launch.mjs';
import { refreshApps, appsNear } from './ride-apps.mjs';
import { refreshBrands, applyToFiles, brandsList, hsStations } from './rail-brands.mjs';
import { repairSite } from '../engine/scripts/host-text.mjs';
import { txPick } from '../engine/src/modules/transport/taxis.js';
import { argOf } from './args.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '..');
export const UPLOAD_AT_ONCE = 6;      // images sent to our storage side by side
export const PHOTOS_AT_ONCE = 8;      // listing photos fetched side by side (the generator's own pool)
export const WAIT_MS = 10000;         // taxis, ride apps, iryo and Ouigo: a first draft waits this long at most for each
export const IMAGE_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.gif': 'image/gif', '.ico': 'image/x-icon' };
const LANGS = ['en', 'es', 'fr', 'ca', 'de', 'nl'];
const MUSCACHE = 'https://a0.muscache.com/';
const within = (p, ms, dflt) => Promise.race([p, new Promise(r => setTimeout(() => r(dflt), ms).unref())]);
const secs = t0 => +((Date.now() - t0) / 1000).toFixed(2);

// A child process without holding the worker (the worker's own runAsync, with a non-zero exit made an error as its run()).
export function runAsync(cmd, args, o = {}) {
  return new Promise((res, rej) => {
    const ch = spawn(cmd, args, { cwd: o.cwd || ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: o.env || process.env });
    let out = '', err = '';
    ch.stdout.on('data', d => { out += d; }); ch.stderr.on('data', d => { err += d; });
    const t = setTimeout(() => ch.kill('SIGTERM'), o.timeout || 600000);
    ch.on('error', e => { clearTimeout(t); rej(new Error(`${cmd} failed: ${e.message}`)); });
    ch.on('close', code => { clearTimeout(t); res({ status: code, stdout: out, stderr: err }); });
  });
}
const must = async (run, cmd, args, o) => {
  const r = await run(cmd, args, o);
  if (r.status !== 0) throw new Error(`${cmd} ${args.slice(0, 2).join(' ')} exited ${r.status}: ${(r.stderr || r.stdout || '').trim().split('\n').slice(-6).join(' | ')}`.slice(0, 600));
  return r;
};

// The generator's arguments, exactly as build() in worker/guide-worker.mjs makes them, and never --research nor
// --translations (worker/test/first-draft.test.mjs compares this with the worker's own line, read as text).
export const generatorArgs = (job, tmp, A, srcLang) => ['engine/scripts/generate-site.py', join(job, 'src'), '--slug', tmp, '--lat', String(A.lat), '--lng', String(A.lng), '--src', srcLang];

// The answers with exactly n listing photos: the listing's own (answers._remote, the builder's shape) repeated in order,
// each copy keeping its room, its label and its name. n under what the listing has: the first n.
export function withPhotos(answers, n) {
  const A = { ...(answers || {}) }, have = (A._remote || []).filter(u => u && u.src && String(u.src).startsWith(MUSCACHE));
  if (!have.length) throw new Error('This guide has no listing photos to repeat.');
  A._remote = Array.from({ length: Math.max(0, n | 0) }, (_, i) => { const u = have[i % have.length]; return { ...u, ...(u.id ? { id: `${u.id}-${i}` } : {}) }; });
  return A;
}

// items through fn, at most k at a time; returns the results in order.
export async function pool(items, k, fn) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(k, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } }));
  return out;
}

// The images of a built site's public/ folder, as build()'s upload picks them: every file but vendor/, images only.
export function imagesOf(localRoot) {
  const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? (f === 'vendor' ? [] : walk(p)) : [p]; });
  return (existsSync(localRoot) ? walk(localRoot) : []).filter(p => IMAGE_TYPES[extname(p).toLowerCase()])
    .map(p => ({ file: p, rel: relative(localRoot, p).split('\\').join('/'), type: IMAGE_TYPES[extname(p).toLowerCase()] }));
}

// Sent UPLOAD_AT_ONCE at a time. put(key, body, type) resolves { ok, status } or throws; a failure is tried once more,
// then reported in failed (never dropped in silence). onPut(key) for each object that arrived.
export async function uploadImages(localRoot, { put, prefix, atOnce = UPLOAD_AT_ONCE, onPut = () => {}, pause = 1000 }) {
  const list = imagesOf(localRoot), failed = []; let uploaded = 0, busy = 0, most = 0;
  const once = async (key, body, type) => { try { const r = await put(key, body, type); return r && r.ok ? null : `${r ? r.status : 'no answer'}`; } catch (e) { return e.message; } };
  await pool(list, atOnce, async ({ file, rel, type }) => {
    busy++; most = Math.max(most, busy);
    try {
      const key = prefix + rel, body = readFileSync(file);
      let why = await once(key, body, type);
      if (why) { await new Promise(r => setTimeout(r, pause)); why = await once(key, body, type); }
      if (why) failed.push({ rel, why }); else { uploaded++; onPut(key); }
    } finally { busy--; }
  });
  return { images: list.length, uploaded, failed, mostAtOnce: most };
}

// iryo and Ouigo from the kept record only (build()'s brandsOnSite with no Claude), WAIT_MS at most, never failing.
async function brandsFromRecord(siteDir, rest, log, waitMs = WAIT_MS) {
  const f = join(siteDir, 'content/transport.json'); if (!existsSync(f)) return false;
  let late = false, done = false;
  const work = (async () => {
    const T = JSON.parse(readFileSync(f, 'utf8')), hs = hsStations(), ids = new Set(hs.map(s => s.id));
    if (!(T.stations || []).some(s => s && s.src && s.src.from === 'renfe' && ids.has(String(s.id).slice(2)))) return;
    const r = await refreshBrands({ rest, ask: null, hs, log });
    const a = applyToFiles({ transport: T }, r.rows, brandsList(), { hsIds: ids });
    if (a.changed && !late) { writeFileSync(f, JSON.stringify(a.files.transport, null, 1)); done = true; }
  })().catch(e => log('  iryo and Ouigo not checked:', e.message));
  await within(work, waitMs, null); late = true;
  return done;
}

// A listing photo, as the generator fetches it (same address and header), 20 s at most. Free: Airbnb's photo server.
const fetchListingPhoto = async url => {
  const r = await fetch(url + '?im_w=1200', { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${r.status}`); return Buffer.from(await r.arrayBuffer());
};

/* The first draft of one guide. g: the guide's row ({ id, slug, answers }). deps (all optional but rest):
   rest(path, o)      our database, read only here (the launch desk, the ride apps' and the rail brands' records)
   run(cmd, args, o)  a child process, resolving { status, stdout, stderr } (default: runAsync, never spawnSync)
   getOwn(path)       one of the host's own images in our storage, a Buffer (default: none downloaded)
   fetchPhoto(url)    a listing photo, a Buffer (default: Airbnb's photo server, as the generator)
   taxis(pos)         the taxis of our open directory around the house (default: overtureTaxis then txPick, at most 6)
   town(name, at)     the house's town in GeoNames (default: townPoint), for a house whose position is Google's
   put(key, body, type)  sends one image to the bucket guide-assets; none: the upload is skipped
   prefix             where the images go in the bucket (default '<guide id>/', as build())
   assetBase          the address the row's images are read from (default: our storage's public guide-assets/<id>/)
   onPut(key)         each object that arrived; root, jobsDir: where the site and the job folders are made, waitMs: in
                      place of WAIT_MS, pause: before an upload's second try (tests)
   onStep(name)       told where it is, 'photos' then 'writing' (the generator onwards), never awaited
   The draft is in ONE language, the answers' own (sourceLang, else English), whatever languages they tick.
   Returns { content, theme, timings: { part: seconds }, counts, skipped }. Writes no row. */
export async function firstDraft(g, deps = {}) {
  const t00 = Date.now(), waitMs = deps.waitMs || WAIT_MS, log = deps.log || (() => {}), rest = deps.rest, run = deps.run || runAsync, root = deps.root || ROOT;
  const step = s => { try { if (deps.onStep) deps.onStep(s); } catch (e) {} };   // where it is: 'photos', then 'writing' (never awaited: no timing changes)
  if (typeof rest !== 'function') throw new Error('firstDraft needs rest (read only)');
  const A = { ...(g.answers || {}) }, id = g.id;
  if (!g.slug) throw new Error('This guide has no web address yet.');
  if (!id) throw new Error('This guide has no id.');
  if (!A.lat || !A.lng) throw new Error('We do not know where the house is yet. Add its location in the first step.');
  const timings = {}, counts = {}, skipped = [];
  const tag = id.slice(0, 8) + '-' + randomBytes(3).toString('hex');
  const tmp = 'fd-' + tag, siteDir = resolve(root, 'sites', tmp), job = resolve(deps.jobsDir || join(HERE, 'jobs'), 'first-draft-' + tag);
  try {
    let t = Date.now();
    if (A.pos && A.pos.from === 'google') {
      const p = await (deps.town || ((n, at) => townPoint(n, at, { log: (...a) => log(' ', ...a) })))(A.town, { lat: +A.lat, lng: +A.lng });
      if (p) { A.lat = p.lat; A.lng = p.lng; delete A.pos; }
      timings.town = secs(t);
    }
    mkdirSync(join(job, 'src'), { recursive: true });
    step('photos');
    const remote = (A._remote || []).filter(u => u && u.src && String(u.src).startsWith(MUSCACHE));
    const own = (A._uploads || []).filter(u => u && typeof u.path === 'string' && (u.path.startsWith(id + '/host/') || u.path.startsWith(id + '/covers/')) && /^[\w./-]+\.jpg$/.test(u.path));
    counts.listingPhotos = remote.length; counts.ownImages = own.length;
    // Side by side, each timed on its own: the taxis, the launch desk then the ride apps, the photos.
    const taxisPart = (async () => { const t0 = Date.now();
      const find = deps.taxis || (async p => txPick(await overtureTaxis(p, { python: process.env.OVERTURE_PYTHON || 'python3', log: (...a) => log(' ', ...a) }), p, { max: 6, have: [] }));
      let late = false; const r = await within(Promise.resolve().then(() => find({ lat: +A.lat, lng: +A.lng })).catch(e => { log('  taxis not looked up:', e.message); return []; }), waitMs, null).then(x => { if (x === null) late = true; return x || []; });
      if (late) skipped.push(`taxis: not there after ${waitMs / 1000} s, none in the draft`);
      timings.taxis = secs(t0); return r; })();
    const launchPart = (async () => { const t0 = Date.now(); const LA = launchFor(await readLaunch(rest), countryOf(A)); timings.launch = secs(t0);
      let apps = [];
      if (LA.on('transport/apps')) { const t1 = Date.now();
        apps = await within(refreshApps({ rest, ask: null, log }).then(r => appsNear({ lat: +A.lat, lng: +A.lng }, r.rows)).catch(e => { log('  ride apps not looked up:', e.message); return []; }), waitMs, []);
        timings.apps = secs(t1); }
      let delivery = [];
      if (LA.on('restaurants/delivery')) { const t1 = Date.now();
        delivery = await within(refreshApps({ rest, ask: null, log, kind: 'delivery' }).then(r => appsNear({ lat: +A.lat, lng: +A.lng }, r.rows, 'delivery')).catch(e => { log('  delivery apps not looked up:', e.message); return []; }), waitMs, []);
        timings.delivery = secs(t1); }
      return { LA, apps, delivery }; })();
    const photosPart = (async () => { const t0 = Date.now(); let fetched = 0, ownGot = 0;
      if (remote.length) { mkdirSync(join(job, 'src/listing_photos'), { recursive: true });
        const get = deps.fetchPhoto || fetchListingPhoto;
        // Saved as the generator's local copies (src/listing_photos/NN.jpg, in the same order): it reads them instead of
        // downloading, so this part is the photos' time and the generator's is the rest. One not fetched here is tried
        // again by the generator, as in a build.
        await pool(remote, PHOTOS_AT_ONCE, async (u, i) => { try { writeFileSync(join(job, 'src/listing_photos', String(i).padStart(2, '0') + '.jpg'), await get(u.src)); fetched++; } catch (e) { log('  listing photo not fetched:', u.src, e.message); } }); }
      if (own.length) { mkdirSync(join(job, 'src/uploads'), { recursive: true }); mkdirSync(join(job, 'src/assets'), { recursive: true }); }
      for (const [i, u] of own.entries()) {
        let buf = null; try { buf = deps.getOwn ? await deps.getOwn(u.path) : null; } catch (e) { log('  host image not downloaded:', u.path, e.message); }
        if (!buf) continue;
        const aid = 'host-' + String(i).padStart(2, '0');
        writeFileSync(join(job, 'src/assets', aid + '.jpg'), buf);
        writeFileSync(join(job, 'src/uploads', aid + '.json'), JSON.stringify({ kind: u.kind, assetId: aid, room: u.room || '', label: u.label || '', name: u.name || '', ...(/\/covers\/art-[\w-]+\.jpg$/.test(u.path) ? { made: 'ai' } : {}) }));
        ownGot++;
      }
      counts.photosFetched = fetched; counts.ownImagesGot = ownGot; timings.photos = secs(t0); })();
    const [taxisFound, { LA, apps, delivery }] = await Promise.all([taxisPart, launchPart, photosPart]);
    A._taxisFound = taxisFound; A._appsFound = apps; counts.taxis = taxisFound.length; counts.apps = apps.length;
    A._deliveryFound = delivery; counts.delivery = delivery.length;
    // One language only (2 Dec 2026): the answers' own (sourceLang), whatever languages they tick. The translation into the
    // others is made when the host finishes the guide (a later step), so the generator is handed that one language here.
    const srcLang = LANGS.includes(A.sourceLang) ? A.sourceLang : 'en';
    A.languages = [srcLang];
    writeFileSync(join(job, 'src/launch.json'), LA.file());
    const clean = { ...A }; delete clean._remote; delete clean._uploads;
    writeFileSync(join(job, 'src/host.json'), JSON.stringify({ answers: clean }));
    writeFileSync(join(job, 'src/listing_photos.json'), JSON.stringify(remote.map(u => ({ url: u.src, room: u.room || '', label: u.roomLabel || '', caption: u.name || '' }))));
    // The host's places: only the towns picked from our own list (no Google, no Claude). Typed places and kept cards are
    // left to "Finish my guide": the generator writes them with no pin, as a build without a Google key does.
    const { rows, cards, own: towns } = placesOf(A);
    if (towns.length) writeFileSync(join(job, 'src/geocode.json'), JSON.stringify(ownEntries(towns, { lat: +A.lat, lng: +A.lng })));
    counts.townsPicked = towns.length; counts.placesNotLocated = rows.length + cards.length;
    if (rows.length + cards.length) skipped.push(`${rows.length + cards.length} host place(s) not located (Google is not asked in a first draft)`);
    step('writing'); t = Date.now();
    await must(run, 'python3', generatorArgs(job, tmp, A, srcLang), { cwd: root });
    timings.generator = secs(t);
    if (LA.on('transport/brands')) { t = Date.now(); await brandsFromRecord(siteDir, rest, log, waitMs); timings.brands = secs(t); }
    t = Date.now();
    try { const fixed = repairSite(siteDir, srcLang); if (fixed.length) log('  host text repaired:', fixed.join(', ')); } catch (e) { log('  host text not repaired:', e.message); }
    const checked = await run('node', ['engine/scripts/run.js', 'check', tmp, '--host'], { cwd: root });
    if (checked.status !== 0) throw new Error('The guide did not pass its checks: ' + ((checked.stdout || '') + (checked.stderr || '')).trim().split('\n').slice(-3).join(' | '));
    timings.check = secs(t);
    t = Date.now();
    const base = (process.env.SUPABASE_URL || 'https://dmoxszfwulolqkgxtxcp.supabase.co').replace(/\/$/, '');
    const assetBase = deps.assetBase || `${base}/storage/v1/object/public/guide-assets/${id}/`;
    const row = JSON.parse((await must(run, 'node', ['engine/scripts/guide-to-row.mjs', tmp, assetBase], { cwd: root })).stdout);
    row.content.site.slug = g.slug; row.content.site.storageKey = g.slug;
    timings.row = secs(t);
    const files = (row.content && row.content.files) || {};
    counts.stations = (((files.transport || {}).stations) || []).length;
    t = Date.now();
    if (deps.put) {
      const u = await uploadImages(resolve(siteDir, 'public'), { put: deps.put, prefix: deps.prefix || id + '/', onPut: deps.onPut, pause: deps.pause });
      counts.images = u.images; counts.uploaded = u.uploaded; counts.uploadFailed = u.failed.length; counts.uploadMostAtOnce = u.mostAtOnce;
      timings.upload = secs(t);
      if (u.failed.length) { const e = new Error(`${u.failed.length} image(s) not uploaded after a second try: ` + u.failed.slice(0, 5).map(f => `${f.rel} (${f.why})`).join(', ')); e.failed = u.failed; e.timings = timings; e.counts = counts; throw e; }
    } else { counts.images = imagesOf(resolve(siteDir, 'public')).length; skipped.push('upload: not asked'); }
    timings.total = secs(t00);
    return { content: row.content, theme: row.theme, timings, counts, skipped };
  } finally {
    rmSync(job, { recursive: true, force: true }); rmSync(siteDir, { recursive: true, force: true });
  }
}

/* ---------- The worker's job first-draft (2 Dec 2026) ----------
   The worker (its loop only: an import, one lane, the stop) calls these; this file never imports the worker. Nothing paid:
   no Claude client and no Google key here, and the child processes (generator, check, row) get an environment with every
   variable named like a key, a token, a secret or a password taken out, so not even a script could reach a paid service. */
export const FIRST_DRAFT = 'first-draft';
export const FIRST_DRAFT_AT_ONCE = 2;
export const DRAFT_FAILED = 'Your guide could not be set up just now';
const STEP_SAYS = { photos: 'Copying your photos', writing: 'Writing your guide' };
const secretName = n => /KEY|TOKEN|SECRET|PASSWORD/.test(n);
export const childEnv = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k]) => !secretName(k)));
const runFree = (cmd, args, o = {}) => runAsync(cmd, args, { ...o, env: childEnv() });

// Our storage, as build() sends and reads it: put an image to guide-assets (upsert), get one of the host's own images.
// fetchImpl: the worker's fetchRetry (a dropped connection tried again).
export function storageFor({ url, key, fetchImpl = fetch }) {
  const H = { apikey: key, Authorization: 'Bearer ' + key };
  return {
    put: (k, body, type) => fetchImpl(`${url}/storage/v1/object/guide-assets/${k}`, { method: 'POST', headers: { ...H, 'Content-Type': type, 'x-upsert': 'true' }, body }),
    getOwn: async p => { const r = await fetchImpl(`${url}/storage/v1/object/guide-assets/${p}`, { headers: H }); if (!r.ok) throw new Error(`${r.status}`); return Buffer.from(await r.arrayBuffer()); },
  };
}

/* One first-draft job. j: { id, guide_id }; jp(body): the job's row patched (never throws). deps: rest (the worker's),
   put, getOwn (storageFor), log; draft (firstDraft, or a fake in tests), run (default: the child processes without keys),
   and anything else firstDraft takes. The guide's row is written once, content and theme only, and only while it is still
   a draft with no content, that is no site in it (both in the request's own filter). Ends done, or failed with DRAFT_FAILED; never throws. */
// A house with no content yet: the database keeps an empty object there, never null (the column's default), and a guide's
// content always has its site. The same question in the request's own filter, so nothing written meanwhile is overwritten.
export const hasContent = c => !!(c && typeof c === 'object' && c.site);
export const NO_CONTENT = 'content-%3Esite=is.null';   // content->site is null: true for {} and for null
export async function firstDraftJob(j, jp, deps = {}) {
  const { rest, log = () => {}, draft = firstDraft, ...more } = deps, now = () => new Date().toISOString();
  let said = Promise.resolve();
  const sayStep = s => { if (STEP_SAYS[s]) said = said.then(() => jp({ message: STEP_SAYS[s] })).catch(() => {}); };
  try {
    const g = ((await rest('/rest/v1/guides?select=id,slug,status,answers,content&id=eq.' + j.guide_id)) || [])[0];
    const why = !g ? 'This guide is no longer there' : g.status !== 'draft' ? `This guide is ${g.status}, not a draft` : hasContent(g.content) ? 'This guide already has its content' : '';
    if (why) { log(`  first draft not made: ${why}`); return await jp({ status: 'done', message: why + ': nothing written', result: { timings: {}, counts: {}, skipped: [why] }, finished_at: now() }); }
    const r = await draft({ id: g.id, slug: g.slug, answers: g.answers }, { run: runFree, ...more, rest, log, onStep: sayStep });
    const won = await rest(`/rest/v1/guides?id=eq.${g.id}&status=eq.draft&${NO_CONTENT}&select=id`, { method: 'PATCH', body: { content: r.content, theme: r.theme }, headers: { Prefer: 'return=representation' } });
    const wrote = Array.isArray(won) && won.length > 0, skipped = [...(r.skipped || [])];
    if (!wrote) skipped.push('guide: no longer a draft without content when it was written, nothing written');
    log(`  first draft of ${g.slug}: ${wrote ? 'written' : 'NOT written (the guide changed meanwhile)'}, ${r.timings && r.timings.total} s`);
    await said;
    await jp({ status: 'done', message: wrote ? 'Your guide is ready to look at' : 'Your guide had changed meanwhile: this first draft was not written', result: { timings: r.timings, counts: r.counts, skipped }, finished_at: now() });
  } catch (e) {
    log('  first draft FAILED:', e.message);
    await said;
    await jp({ status: 'failed', message: DRAFT_FAILED, finished_at: now() });
  }
}

/* The worker's lane for first drafts: its own slots (max, FIRST_DRAFT_AT_ONCE by default), apart from the three shared
   ones, so a first draft never waits behind a research, a translation or a build. tick() takes queued first-draft jobs,
   claims each the way the other jobs are claimed (queued to running, only where still queued: a claim lost to another
   worker runs nothing) and starts handle(j, jp). Nothing new is taken once stopping() is true; running holds the work
   that is going on, which the worker waits for before it exits, as for its other jobs. */
export function makeDraftLane({ rest, handle, max = FIRST_DRAFT_AT_ONCE, stopping = () => false, log = () => {} }) {
  const running = new Map(); let claiming = 0;
  const full = () => running.size + claiming >= max;
  async function tick() {
    if (stopping() || full()) return;
    const jobs = await rest(`/rest/v1/guide_jobs?select=id,guide_id,kind,params&status=eq.queued&kind=eq.${FIRST_DRAFT}&order=created_at.asc&limit=10`);
    for (const j of jobs || []) {
      if (stopping() || full()) break;
      if (j.kind !== FIRST_DRAFT || running.has(j.id) || [...running.values()].some(r => r.guide === j.guide_id)) continue;
      claiming++;
      let won = null;
      try { won = await rest('/rest/v1/guide_jobs?id=eq.' + j.id + '&status=eq.queued', { method: 'PATCH', body: { status: 'running', message: 'Setting up your guide' }, headers: { Prefer: 'return=representation' } }); }
      catch (e) { log('  first draft not claimed:', e.message); }
      finally { claiming--; }
      if (!won || !won[0]) continue;
      log('first draft, job', String(j.id).slice(0, 8));
      const jp = b => rest('/rest/v1/guide_jobs?id=eq.' + j.id, { method: 'PATCH', body: b, headers: { Prefer: 'return=minimal' } }).catch(() => {});
      const work = (async () => {
        try { await handle(j, jp); }
        catch (e) { log('  first draft FAILED:', e.message); await jp({ status: 'failed', message: DRAFT_FAILED, finished_at: new Date().toISOString() }); }
      })();
      running.set(j.id, { guide: j.guide_id, kind: FIRST_DRAFT, work });
      work.finally(() => running.delete(j.id));
    }
  }
  return { tick, running };
}

/* ---------- Command line: measuring only ---------- */
// Our database, read only: any other method fails before it is sent (the --time mode writes nothing, ever).
export function readOnlyRest(url, key, fetchImpl = fetch) {
  const H = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
  return async (path, o = {}) => {
    if ((o.method || 'GET') !== 'GET') throw new Error(`first-draft --time writes nothing: ${o.method} ${path.split('?')[0]} refused`);
    const r = await fetchImpl(url + path, { headers: { ...H, ...(o.headers || {}) } });
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = t; }
    if (!r.ok) throw new Error(`GET ${path.split('?')[0]} -> ${r.status}`);
    return j;
  };
}
// The scratch folder of the bucket: put records every key sent, removeAll takes them all away (100 a request).
export function scratchStore(url, key, fetchImpl = fetch) {
  const H = { apikey: key, Authorization: 'Bearer ' + key }, put = [];
  return {
    put,
    // Every key is noted before it is sent: one whose answer was lost may still have arrived, and is removed too.
    send: async (k, body, type) => { if (!put.includes(k)) put.push(k); return fetchImpl(`${url}/storage/v1/object/guide-assets/${k}`, { method: 'POST', headers: { ...H, 'Content-Type': type, 'x-upsert': 'true' }, body }); },
    async removeAll() {
      let removed = 0; const errors = [];
      for (let i = 0; i < put.length; i += 100) {
        try { const r = await fetchImpl(`${url}/storage/v1/object/guide-assets`, { method: 'DELETE', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: put.slice(i, i + 100) }) });
          const j = await r.json().catch(() => null); if (!r.ok) errors.push(`${r.status}`); else removed += Array.isArray(j) ? j.length : 0; }
        catch (e) { errors.push(e.message); }
      }
      return { removed, errors };
    },
  };
}

export async function cli(argv, { env = process.env, out = console.log, fetchImpl = fetch, draft = firstDraft } = {}) {
  const known = new Set(['--slug', '--time', '--photos', '--upload-scratch']);
  for (const a of argv) if (a.startsWith('--') && !known.has(a)) throw new Error(`Unknown option ${a}. Usage: node worker/first-draft.mjs --slug <slug> --time [--photos <n>] [--upload-scratch]`);
  const av = ['', ...argv], slug = argOf(av, '--slug'), nArg = argOf(av, '--photos'), scratch = argv.includes('--upload-scratch');   // argOf reads a process.argv: nothing at 0
  if (!slug || !argv.includes('--time')) throw new Error('Usage: node worker/first-draft.mjs --slug <slug> --time [--photos <n>] [--upload-scratch]');
  if (argv.includes('--photos') && !/^\d+$/.test(nArg)) throw new Error('--photos needs a number');
  const url = (env.SUPABASE_URL || 'https://dmoxszfwulolqkgxtxcp.supabase.co').replace(/\/$/, ''), key = env.SUPABASE_SERVICE_KEY;
  if (!key) throw new Error('Missing SUPABASE_SERVICE_KEY (worker/.env.local or the environment).');
  const rest = readOnlyRest(url, key, fetchImpl);
  const g = ((await rest(`/rest/v1/guides?select=id,slug,answers&slug=eq.${encodeURIComponent(slug)}`)) || [])[0];
  if (!g) throw new Error(`No guide with the address ${slug}.`);
  if (nArg) g.answers = withPhotos(g.answers, +nArg);
  const getOwn = async p => { const r = await fetchImpl(`${url}/storage/v1/object/guide-assets/${p}`, { headers: { apikey: key, Authorization: 'Bearer ' + key } }); if (!r.ok) throw new Error(`${r.status}`); return Buffer.from(await r.arrayBuffer()); };
  const store = scratch ? scratchStore(url, key, fetchImpl) : null, prefix = `_timing/${randomBytes(6).toString('hex')}/`;
  let res = null, failure = null;
  try {
    res = await draft(g, { rest, getOwn, log: (...a) => out(a.join(' ')), ...(store ? { put: store.send, prefix } : {}) });
  } catch (e) { failure = e; }
  finally {
    if (store) { const r = await store.removeAll(); out(`scratch ${prefix}: ${store.put.length} put, ${r.removed} removed${r.errors.length ? ', errors: ' + r.errors.join(', ') : ''}`); }
  }
  const T = res ? res.timings : (failure && failure.timings) || {}, C = res ? res.counts : (failure && failure.counts) || {};
  out(`first draft of ${slug}${nArg ? ` with ${nArg} listing photos` : ''}${scratch ? '' : ' (upload skipped: add --upload-scratch to time it)'}`);
  for (const [k, v] of Object.entries(T)) if (k !== 'total') out(`  ${k.padEnd(10)} ${v.toFixed(2)} s`);
  if ('total' in T) out(`  ${'total'.padEnd(10)} ${T.total.toFixed(2)} s (the parts before the generator run side by side)`);
  out('  counts: ' + Object.entries(C).map(([k, v]) => `${k} ${v}`).join(', '));
  if (res) for (const s of res.skipped) out('  not in the draft: ' + s);
  if (failure) throw failure;
  return res;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = { ...process.env }, envFile = resolve(HERE, '.env.local');
  // Only the database's address and key are taken from the file (never printed); nothing else of it is read into memory.
  if (existsSync(envFile)) for (const l of readFileSync(envFile, 'utf8').split('\n')) { const m = l.match(/^\s*(SUPABASE_SERVICE_KEY|SUPABASE_URL)\s*=\s*(.*?)\s*$/); if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^['"]|['"]$/g, ''); }
  if (env.SUPABASE_URL) process.env.SUPABASE_URL = env.SUPABASE_URL;
  cli(process.argv.slice(2), { env }).then(() => process.exit(0), e => { console.error('first draft failed:', e.message); process.exit(1); });
}
