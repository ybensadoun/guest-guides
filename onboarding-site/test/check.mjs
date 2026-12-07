#!/usr/bin/env node
// The builder and the editor as a host sees them, without signing in and without writing anything: the built page
// (onboarding-site/index.html) opens with a fake session, and every database call is answered here from guides read once
// at the start (Wi-Fi left out, nothing kept on disk). Checks the rules that matter and takes screenshots into
// onboarding-site/test/shots/ (git-ignored).
//   node onboarding-site/test/check.mjs [editor slug] [builder slug]    defaults ca-la-kimberly, home-in-tordera
// The builder is shown as a host just after their listing was read: the builder slug's answers, with what only the host
// knows (Wi-Fi, rubbish, phone, arrival) and every Done and seen step taken out. Build the page first (src: python3 build.py).
// Needs Playwright (npm i --no-save playwright) and the two guides it shows: read with SUPABASE_SERVICE_KEY
// (worker/.env.local or the environment) and kept as a copy on this computer (~/.cache/guest-guides/check-rows.json, the
// owner's eyes only, never in git), so that a copy of the repo without the key (a module conversation's worktree, 16 Nov
// 2026: the key is never copied or linked) runs the same checks from that copy. CHECK_NO_KEY=1 tries that path.
//
// The checks are in groups (groupList() below) that share nothing but the two guides read at the start and the built page:
// each group runs in a process of its own, with its own browser, and several run at once.
//   JOBS=n         groups at once (default 4)
//   ONLY=a,b       these groups only
//   LIST=1         the groups, with their number of checks and time in the last run (shots/check-times.json)
//   CHECK_LIVE=1   each result printed as it comes (to stderr), with its group
//   CHECK_HTML=f   another built page instead of onboarding-site/index.html (to try the checks on a page broken on purpose)
//   CHECK_DEBUG=1  says where a wait for the page to settle ran into its limit
// The output: each group's results when it ends, then one line with the totals and the time; exit code 1 on any FAIL, a group
// that stops early (an error, a crash, its time limit) being one.
// Workers are processes, not contexts of one browser: a crash or an unhandled rejection in one group (a fake answer sent
// after its context closed) ends that group only and is reported, the others' results stay; each has a browser of its own.
import { createRequire } from 'node:module';
import { deflateSync } from 'node:zlib';
import { execSync, fork } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, chmodSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '../..'), SHOTS = join(HERE, 'shots'), TIMES = join(SHOTS, 'check-times.json');
const env = { ...process.env }, ef = join(ROOT, 'worker/.env.local'), CHILD = process.env.CHECK_CHILD || '';
if (env.LIST) {   // the groups, nothing run
  let t = {}; try { t = JSON.parse(readFileSync(TIMES, 'utf8')); } catch (e) { /* no run yet */ }
  for (const g of Object.keys(groupList())) console.log(`${g.padEnd(18)} ${t[g] ? `${String(t[g].checks).padStart(3)} checks, ${(t[g].ms / 1000).toFixed(0).padStart(3)} s (${t[g].at})` : 'not run yet'}`);
  process.exit(0);
}
if (!CHILD && existsSync(ef)) for (const l of readFileSync(ef, 'utf8').split('\n')) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^['"]|['"]$/g, ''); }
if (env.CHECK_NO_KEY) delete env.SUPABASE_SERVICE_KEY;
const KEPT = join(homedir(), '.cache/guest-guides/check-rows.json');
let kept = null; if (!CHILD && !env.SUPABASE_SERVICE_KEY) { try { kept = JSON.parse(readFileSync(KEPT, 'utf8')); } catch (e) { /* none kept */ }
  if (!kept) { console.error('No SUPABASE_SERVICE_KEY here (worker/.env.local) and no kept copy of the guides: run the check once in the main checkout, which keeps one in ' + KEPT + '.'); process.exit(1); }
  console.log(`no key here: the guides are read from the copy kept on ${kept.at} (${Object.keys(kept.rows).join(', ')})`); }
const { chromium } = createRequire(join(ROOT, 'package.json'))('playwright');
// A guide's address, as the site tells it (onboarding-site/guide-path.js, the one rule; netlify.toml sends /<slug> to the
// shared viewer since 2 Dec 2026): what the checks answer with a guide, never with the maker.
await import(pathToFileURL(join(ROOT, 'onboarding-site/guide-path.js')).href);
const atGuide = path => !!globalThis.GUIDE_PATH.slugOf(path);
// The first page's phone: the sample guide in the shared viewer at /sample (a reserved name, so no guide's address).
const atSample = path => path === '/sample';
const SB = 'https://dmoxszfwulolqkgxtxcp.supabase.co', HTML = readFileSync(env.CHECK_HTML ? resolve(env.CHECK_HTML) : join(ROOT, 'onboarding-site/index.html'), 'utf8');
const TOWNS = readFileSync(join(ROOT, 'onboarding-site/towns-es.json'), 'utf8');   // the towns the maker offers (GeoNames), served as the site serves it
const STATIONS = readFileSync(join(ROOT, 'onboarding-site/stations-es.json'), 'utf8');   // Spain's train stations (Renfe's timetables), the same
const row = async slug => { if (kept) { if (!kept.rows[slug]) { console.error(`No kept copy of ${slug}: run the check with it once in the main checkout.`); process.exit(1); } return kept.rows[slug]; }
  return (await (await fetch(`${SB}/rest/v1/guides?select=id,owner,answers,status,slug,origin,content,theme,draft&slug=eq.${encodeURIComponent(slug)}`, { headers: { apikey: env.SUPABASE_SERVICE_KEY, Authorization: 'Bearer ' + env.SUPABASE_SERVICE_KEY } })).json())[0]; };
// The two guides: read once by the runner, handed to each group's process in memory. With the key they are also kept as a
// copy outside the repo (see the top), merged with what is kept so that other slugs stay.
const SLUGS = [process.argv[2] || 'ca-la-kimberly', process.argv[3] || 'home-in-tordera'];
const { E, B0 } = CHILD ? await new Promise(r => process.once('message', r)) : { E: await row(SLUGS[0]), B0: await row(SLUGS[1]) };
if (!CHILD && !kept && E && B0) { try { let old = {}; try { old = JSON.parse(readFileSync(KEPT, 'utf8')).rows || {}; } catch (e) { /* first copy */ }
  mkdirSync(dirname(KEPT), { recursive: true }); writeFileSync(KEPT, JSON.stringify({ at: new Date().toISOString().slice(0, 10), rows: { ...old, [SLUGS[0]]: E, [SLUGS[1]]: B0 } }), { mode: 0o600 }); chmodSync(KEPT, 0o600); } catch (e) { /* the copy is a convenience: the run goes on */ } }
if (!E || !B0) { console.error('Guide not found.'); process.exit(1); }
E.draft = null; if (E.content.private) E.content.private = {};
// The language the editor shows the editor guide in: the one its host wrote it in (answers.sourceLang), else English, else
// its first (editor.js cmInit, CM.lang). A guide the maker built is often written in Spanish; one made by hand has none.
const EL = [(E.answers || {}).sourceLang, 'en'].find(l => l && (E.content.site.languages || ['en']).includes(l)) || (E.content.site.languages || ['en'])[0];
// The address the editor gives the editor guide (editor.js cmLiveUrl): its own Netlify site when it has one, else the
// maker's address and its slug (the maker is http://editor.test here, https://hellohouse.guide live).
const E_LIVE = (n => n && n.project ? `https://${n.project}.netlify.app` : `http://editor.test/${E.slug}`)((E.content.site || {}).netlify);
// The engine's lists the editor names things with, read here rather than copied: kinds of places, the amenities' groups,
// and the generator's words for a House guide part added from "+ Add a part" (onboarding-site/src/build.py, HG_PARTS).
const ENG_KINDS = JSON.parse(readFileSync(join(ROOT, 'engine/src/kinds.json'), 'utf8'));
const AMEN = JSON.parse(readFileSync(join(ROOT, 'engine/src/amenities.json'), 'utf8'));
const HG_TITLE = id => { const p = JSON.parse(readFileSync(join(ROOT, 'engine/scripts/house-guide-parts.json'), 'utf8')).parts.find(x => x.id === id);
  return p ? JSON.parse(readFileSync(join(ROOT, 'engine/scripts/generator-words.json'), 'utf8')).lines[p.title] : null; };
// The builder's host: listing read, nothing else answered, done or seen yet (no colour world picked either: the guide the
// answers come from has one since 14 Nov 2026).
const a = { ...B0.answers, _done: { listing: true }, _seen: [], _savedAt: Date.now(), _acct: B0.owner };
for (const k of ['_sentAt', '_last', 'wifiName', 'wifiPassword', 'wifiNote', 'rubbishMode', 'hostPhone', 'arrival', 'swipes', 'favDo', 'favourites', 'world', 'worldOwn', 'worldSrc', 'colorsFrom']) delete a[k];
const B = { id: B0.id, owner: B0.owner, answers: a, status: 'draft', slug: B0.slug, origin: null, content: {}, theme: {}, draft: null };
const N = { id: B0.id, owner: B0.owner, answers: { _savedAt: Date.now(), _acct: B0.owner }, status: 'draft', slug: null, origin: null, content: {}, theme: {}, draft: null };
const photos = (B0.answers._remote || []).map(u => u.src).filter(Boolean).slice(0, 12), A0 = B0.answers;
const PAGE = { ok: true, stage: 'page', site: 'airbnb', source: 'page', title: 'Home in ' + (A0.town || 'town'), pageTitle: (A0.placeName || 'Test house') + ' - Houses for Rent - Airbnb', cover: photos[0], photos, photoRooms: photos.map(() => null), photoCaps: photos.map(() => ''), rating: { avg: 4.9, count: 31 }, lat: A0.lat, lng: A0.lng, src: { text: 'listing text', title: 'x', photos } };
const WRITE = { ok: true, source: 'page', site: 'airbnb', draft: { placeName: A0.placeName, town: A0.town, region: A0.region, propertyType: A0.propertyType, bedrooms: A0.bedrooms, checkIn: A0.checkIn || '16:00', checkOut: A0.checkOut || '11:00', houseRules: A0.houseRules, amenities: A0.amenities, tagline: A0.tagline, welcome: A0.welcome, toConfirm: ['Your Wi-Fi'] }, amenityItems: [{ c: '7', t: 'Piscina descubierta privada' }, { c: '33', t: 'Lavadora' }, { c: 'sv12', t: 'Vistas a la montaña' }, { c: '', t: 'Trampolín' }], photos, cover: photos[0], lat: A0.lat, lng: A0.lng, report: { assistant: 'ok' } };
const listing = (route, body) => setTimeout(() => json(route, body.stage === 'page' ? PAGE : WRITE), body.stage === 'page' ? 400 : 1500);
// A Spanish listing whose writer said no to every section (seen 4 Nov 2026): the sections stay on, the rooms get their English names.
const capsEs = photos.map((x, i) => i < 2 ? 'Salón' : i < 4 ? 'Dormitorio 1' : '');
const PAGE_ES = { ...PAGE, photoCaps: capsEs }, WRITE_ES = { ...WRITE, photoCaps: capsEs, draft: { ...WRITE.draft, roomNames: { 'Salón': 'Living room', 'Dormitorio 1': 'Bedroom 1' }, sections: { wifi: false, rubbish: false, markets: false, eat: false, todo: false, events: false } } };
const listingEs = (route, body) => setTimeout(() => json(route, body.stage === 'page' ? PAGE_ES : WRITE_ES), body.stage === 'page' ? 400 : 1500);
// What this device keeps of the answers (porta-onboarding-v1), as Google's terms are checked against it.
const stored = p => p.evaluate(() => { try { return (JSON.parse(localStorage.getItem('porta-onboarding-v1') || '{}') || {}).A || {}; } catch (e) { return {}; } });
const inPhone = (p, fn) => p.evaluate(fn => { const d = document.getElementById('phoneFrame') && document.getElementById('phoneFrame').contentDocument; return d ? new Function('d', 'return (' + fn + ')(d)')(d) : null; }, fn.toString());
mkdirSync(SHOTS, { recursive: true });
// Each result goes to the runner as it comes (it prints them when the group ends, or at once with CHECK_LIVE=1).
const results = [], ok = (name, pass, more = '') => { const l = `${pass ? 'PASS' : 'FAIL'}  ${name}${more ? '  (' + more + ')' : ''}`; results.push(l); if (process.send) process.send({ t: 'r', l }); else if (env.CHECK_LIVE) console.error(l); };
// A 4x4 picture in four colours (blue, red, yellow, green), for the colour checks; pngOf(C) the same in other colours.
const pngOf = C => { const W = 4, rows = [];
  for (let y = 0; y < W; y++) { rows.push(0); for (let x = 0; x < W; x++) rows.push(...C[(x >> 1) + 2 * (y >> 1)]); }
  const T = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
  const crc = b => { let r = -1; for (const x of b) r = T[(r ^ x) & 255] ^ (r >>> 8); return (r ^ -1) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.from(rows))), chunk('IEND', Buffer.alloc(0))]); };
const PNG4 = pngOf([[29, 79, 160], [213, 43, 30], [245, 196, 0], [14, 124, 70]]);
const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
// The shared viewer in the first page's phone (account.js acPhoneLoad, /<slug>?embed): a fake guide page, never the live
// site. answer: 'shown' (the viewer says the guide is there), 'none' (it is not: not published, offline), 'silent' (nothing).
const fakeGuide = (route, answer = 'shown') => route.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><body style="margin:0;font:18px sans-serif;background:#dfe8f0"><div id="view" style="padding:60px 24px">The guide itself</div><div style="height:3000px"></div>${answer === 'silent' ? '' : `<script>parent.postMessage({ guideEmbed: '${answer}' }, location.origin)</script>`}` });
// The database on a web address: what slug_check answers (the real function is checked against real rows, not here).
const slugAnswer = (route, b, taken) => { const free = !taken.has(b.p_wanted); return json(route, { free, options: free ? [] : [b.p_town ? `${b.p_wanted}-${b.p_town}` : `${b.p_wanted}-2`, `${b.p_wanted}-3`, `${b.p_wanted}-4`] }); };
const plainKey = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');   // start.js plainName: a researched card's id is 'r:' + this
const cmpSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const slugOf = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

async function open(browser, G, w, h, stored = {}, listing = null, more = {}) {   // more: other options of the context (a touch screen: hasTouch)
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...more }); ctx.taken = new Set();
  await ctx.addInitScript(([g, stored]) => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    localStorage.setItem('porta-auth-v1', JSON.stringify({ access_token: 'test', refresh_token: 'test', expires_at: Math.floor(Date.now() / 1000) + 86400, user: { id: g.owner, email: 'test@example.org' } }));
    for (const [k, v] of Object.entries(stored)) localStorage.setItem(k, v);
  }, [G, stored]);
  await ctx.route('**/*', route => {
    const req = route.request(), u = new URL(req.url());
    if (u.host === 'editor.test' && u.pathname === '/api/listing' && listing) return listing(route, JSON.parse(req.postData() || '{}'));
    if (u.host === 'editor.test' && atSample(u.pathname)) return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body>The sample guide</body>' });
    if (u.host === 'editor.test' && atGuide(u.pathname)) { ctx.viewer = (ctx.viewer || 0) + 1; return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><body style="margin:0;font:18px sans-serif"><div id="view" style="padding:24px">The guide itself</div><div style="height:3000px"></div>' }); }
    if (u.host === 'editor.test' && req.method() === 'POST' && u.pathname === '/' && ctx.formsDown) return route.fulfill({ status: 500, body: '' });
    if (u.host === 'editor.test' && u.pathname === '/stations-es.json') { ctx.stations = (ctx.stations || 0) + 1; return ctx.stationsDown ? route.fulfill({ status: 503, body: '' }) : route.fulfill({ status: 200, contentType: 'application/json', body: STATIONS }); }
    if (u.host === 'editor.test' && u.pathname === '/towns-es.json') { ctx.towns = (ctx.towns || 0) + 1; return ctx.townsDown ? route.fulfill({ status: 503, body: '' }) : route.fulfill({ status: 200, contentType: 'application/json', body: TOWNS }); }
    if (u.host === 'editor.test') return u.pathname.startsWith('/api/') ? json(route, { ok: false }) : route.fulfill({ status: 200, contentType: 'text/html', body: HTML });
    if (u.origin !== SB) return route.continue();   // fonts, public pictures
    if (u.pathname.startsWith('/auth/v1/user')) return json(route, { id: G.owner, email: 'test@example.org' });
    if (u.pathname === '/rest/v1/rpc/slug_check') return slugAnswer(route, JSON.parse(req.postData() || '{}'), ctx.taken);
    if (u.pathname.startsWith('/rest/v1/guides') && req.method() === 'GET')
      return json(route, /select=id(%2C|,)slug/.test(u.search) ? [{ id: G.id, slug: G.slug, status: G.status, origin: G.origin, name: ((G.content || {}).site || {}).name }] : [G]);
    return json(route, u.pathname.startsWith('/auth/') ? {} : []);   // saving, jobs: accepted, kept nowhere
  });
  const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
  return { ctx, p, errors };
}
const ready = p => p.waitForSelector('.mhead h1', { timeout: 15000 }).catch(() => {});
// ---- Waiting for the page, not for the clock ----
// Every page counts what it still has to do after an action: its timeouts (by their delay), its fetches in flight, its CSS
// animations and transitions with an end, and the same in its frames of this origin (IDLE, an init script in every context).
// settle(p, n) stands where the checks waited n ms: it returns once nothing the page started is due within n ms of being
// set, nothing is in flight, nothing finite is moving, and every interval of n ms or less that was running has run once
// more, for three looks in a row (about 50 ms); so at least everything a pause of n ms let happen has happened (a debounced
// save, its PATCH, a redraw 60 ms later, a card sliding out, the next tick of a 1 s clock), and under load it waits longer
// instead of looking too early. Timers set for later than n (a toast that hides after 2.5 s, the 6 s poll of a job) do not
// count: a pause of n ms would not have seen them either; nor does a timer the page sets again after the same one (same
// code, same delay) already ran during this wait: a poll every 2 s is waited for once, not forever. A page that never
// settles (something that keeps going) is let go after max(2n, n + 1.5 s) (CHECK_DEBUG=1 says where). A page whose timers are not ours to count (Playwright's clock
// installed) gets the plain pause.
const IDLE = () => {
  if (window.__idleBusy && window.setTimeout.counted) return;   // again on a page whose timers someone replaced since: count theirs
  const pend = new Map(), ran = new Map(), ivs = new Map(), st = window.setTimeout, si = window.setInterval, ct = window.clearTimeout, ci = window.clearInterval, f0 = window.fetch; let inFlight = 0;
  const counted = function (fn, ms, ...args) { const d = Math.max(0, +ms || 0), key = String(fn).slice(0, 300) + '|' + d;
    const id = st.call(window, function () { pend.delete(id); ran.set(key, performance.now()); return typeof fn === 'function' ? fn.apply(this, args) : (0, eval)(String(fn)); }, ms); pend.set(id, { d, key }); return id; };
  counted.counted = true; window.setTimeout = counted;
  window.setInterval = function (fn, ms, ...args) { const r = { ms: Math.max(0, +ms || 0), n: 0 }, id = si.call(window, function () { r.n++; return typeof fn === 'function' ? fn.apply(this, args) : (0, eval)(String(fn)); }, ms); ivs.set(id, r); return id; };
  window.clearTimeout = id => { pend.delete(id); ivs.delete(id); return ct.call(window, id); };
  window.clearInterval = id => { pend.delete(id); ivs.delete(id); return ci.call(window, id); };
  window.__idleIvs = n => new Map([...ivs].filter(([, r]) => r.ms <= n).map(([id, r]) => [id, r.n]));
  // A fetch counts until its body is read (json, text...), or 250 ms after its answer when nobody reads it.
  if (f0) window.fetch = function (...a) { inFlight++; let on = true; const end = () => { if (on) { on = false; inFlight--; } }; const r = f0.apply(this, a);
    r.then(res => { for (const m of ['json', 'text', 'arrayBuffer', 'blob', 'formData']) { const f = res[m]; if (typeof f === 'function') res[m] = function () { const q = f.apply(this, arguments); q.then(end, end); return q; }; } st.call(window, end, 250); }, end); return r; };
  window.__idleBusy = (n, net = true, t0 = Infinity) => {
    if (window.setTimeout !== counted) return null;   // someone else's timers (Playwright's clock): not countable
    if (document.readyState !== 'complete') return 'loading';   // a page still loading (after a reload) has not started yet
    if (net && inFlight > 0) return 'fetch';
    for (const { d, key } of pend.values()) if (d <= n && !((ran.get(key) || -1) >= t0)) return 'timer ' + d;
    // a progress bar moves every second (never still): its transitions do not count
    for (const a of document.getAnimations()) { if (a.playState !== 'running' || !a.effect || (a.effect.target && a.effect.target.closest && a.effect.target.closest('[role="progressbar"]'))) continue; const t = a.effect.getComputedTiming(); if (isFinite(t.endTime) && t.endTime - (t.localTime || 0) <= n + 50) return 'animation'; }
    for (const fr of document.querySelectorAll('iframe')) { try { const w = fr.contentWindow, d = fr.contentDocument; if (!d || d.readyState !== 'complete') return 'frame loading'; const b = w.__idleBusy && w.__idleBusy(n, net, t0 - performance.now() + w.performance.now()); if (b) return 'frame ' + b; } catch (e) { /* another origin */ } }
    return '';
  };
  window.__idle = (n, cap, net) => new Promise(res => { const t0 = performance.now(), was = window.__idleIvs(n); let calm = 0, why = '';
    const look = () => { let b = window.__idleBusy(n, net, t0); if (b === '') for (const [id, k] of was) if (ivs.has(id) && ivs.get(id).n === k) { b = 'interval ' + ivs.get(id).ms; break; }
      if (b === null) return res(null); if (b) { calm = 0; why = b; } else calm++;
      if (calm >= 3) return res(true); if (performance.now() - t0 > cap) return res(why || 'busy'); st.call(window, look, 16); };
    look(); });
};
// { net: false }: fetches in flight do not count (a fake Google that never answers, on purpose).
const settle = async (p, n = 300, { net = true } = {}) => {
  const cap = Math.max(2 * n, n + 1500);
  for (let k = 0; k < 4; k++) {
    try {
      const r = await p.evaluate(([n, cap, net]) => window.__idle ? window.__idle(n, cap, net) : null, [n, cap, net]);
      if (r === null) { if (env.CHECK_DEBUG) console.error(`settle(${n}): the plain pause (timers not countable) at ${(new Error().stack.split('\n')[2] || '').trim()}`); return p.waitForTimeout(n); }   // not countable here: the plain pause, as before
      if (r !== true && env.CHECK_DEBUG) console.error(`settle(${n}) still busy after ${cap} ms (${r}) at ${(new Error().stack.split('\n')[2] || '').trim()}`);
      return;
    } catch (e) { if (!/destroyed|navigat|Target closed/i.test(e.message) || p.isClosed()) throw e; await p.waitForLoadState('load').catch(() => {}); }   // the page moved on: wait on the new one
  }
};
// The text of an element as the page is now, d when there is none: where its absence is an answer, after a settle (textContent
// would wait 30 s for an element that is rightly not there).
const textNow = (p, sel, d = '') => p.$eval(sel, e => e.textContent).catch(() => d);
// The page reloading itself (after an account is made or a house deleted): the load of the new page, asked before the tap.
const nextLoad = p => p.waitForEvent('load', { timeout: 10000 }).catch(() => {});
// Node's side of a wait (a route that was called, a save that came): fn() true within ms, looked at every 25 ms.
const until = async (fn, ms = 10000) => { const t0 = Date.now(); while (!(await fn())) { if (Date.now() - t0 > ms) return false; await new Promise(r => setTimeout(r, 25)); } return true; };
// A step: the hash set, its hashchange drawn (render() is synchronous), and what that drawing started done.
const go = async (p, hash) => { await p.evaluate(x => new Promise(r => { if (location.hash === x || location.hash === '#' + x) return r(); addEventListener('hashchange', () => r(), { once: true }); location.hash = x; }), hash); await settle(p, 250); };
// Text in a step header that its shape (.mhead::before) covers.
const underShape = p => p.evaluate(() => {
  const head = document.querySelector('.mhead'); if (!head) return [];
  const s = getComputedStyle(head, '::before'), hb = head.getBoundingClientRect(), w = parseFloat(s.width), h = parseFloat(s.height);
  const x1 = hb.right - parseFloat(s.right) - w, y1 = s.top !== 'auto' ? hb.top + parseFloat(s.top) : hb.bottom - parseFloat(s.bottom) - h;
  return [...head.querySelectorAll('h1, p, .pill')].filter(el => { const rg = document.createRange(); rg.selectNodeContents(el);
    return [...rg.getClientRects()].some(c => c.left < x1 + w - 1 && c.right > x1 + 1 && c.top < y1 + h - 1 && c.bottom > y1 + 1); }).map(el => el.tagName);
});
const barOverlaps = p => p.$$eval('#navbar .nbin > *', els => { const b = els.map(e => e.getBoundingClientRect()).filter(r => r.width > 0).map(r => [r.left, r.right]);
  return b.some((x, i) => b.slice(i + 1).some(y => x[1] > y[0] && y[1] > x[0])); });
const barText = p => p.$eval('#navbar', el => el.innerText.replace(/\s+/g, ' ').trim()).catch(() => '');
const everyPage = async (p, tag) => { const pages = [...new Set(await p.$$eval('.rail a.si', as => as.map(x => x.getAttribute('href'))))], bad = [];
  for (const h of pages) { await go(p, h); const c = await underShape(p); if (c.length) bad.push(`${h}: header ${c.join(', ')}`); if (await barOverlaps(p)) bad.push(`${h}: bottom bar`); }
  ok(`${tag}: nothing overlaps on any of the ${pages.length} pages`, !bad.length, bad.join('; ')); };
// A suggestion's card (the editor's Find more, the ready screen's, the deck's with its buttons): its lines and buttons touch
// nothing, no word is wider than its line, no sideways scroll. '' when clear.
const cardClear = (p, sel) => p.evaluate(sel => {
  const card = document.querySelector(sel); if (!card) return 'no card';
  const deck = card.matches('.sw-card'), blocks = [...card.querySelectorAll(deck ? '.sw-on > *, .sw-ic, .sw-tx > p' : ':scope > small, :scope > h3, :scope > p, .cm-fbtns > button, .cm-fstop'), ...(deck ? document.querySelectorAll('.sw-btns > button') : [])]
    .map(e => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width > 0 && r.height > 0);
  const hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1;
  for (const [i, [e, r]] of blocks.entries()) for (const [f, q] of blocks.slice(i + 1)) if (!e.contains(f) && !f.contains(e) && hit(r, q)) return `overlap: ${e.className || e.tagName} / ${f.className || f.tagName}`;
  const cut = blocks.map(([e]) => e).filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible' || e.getBoundingClientRect().right > card.getBoundingClientRect().right + 1 && !deck);
  if (cut.length) return 'wider than its line: ' + cut.map(e => e.textContent.trim().slice(0, 30)).join(' | ');
  return document.documentElement.scrollWidth > innerWidth ? 'sideways scroll' : '';
}, sel);
// /api/places?open= as the stand-in answers it: by the suggestion's Google id, after ms; every ask counted.
const OPEN_ANS = { 'g-perm': { ok: true, closed: 'permanent' }, 'g-temp': { ok: true, closed: 'temporary' }, 'g-open': { ok: true, closed: null }, 'g-fail': { ok: false, message: 'Places are not set up yet.' } };
// ms[id]: how long the answer takes, or a promise the check resolves when it wants the answer to come.
const openAnswer = (route, asked, ms = {}) => { const id = new URL(route.request().url()).searchParams.get('open'), w = ms[id]; asked.push(id);
  (w && w.then ? w : new Promise(r => setTimeout(r, w || 0))).then(() => json(route, OPEN_ANS[id.replace(/^g-(ed|rd)-/, 'g-')] || { ok: false }).catch(() => {})); };
const OPEN_NO = 'Permanently closed on Google Maps: it cannot be added.';
const count = (a, x) => a.filter(y => y === x).length;

// One browser per process (launch() in a group's process, or for the walk).
let browser = null;
// Every sentence the maker shows that its translation table (src/i18n/ui.json) does not have: shots/i18n-missing.json.
const MISSING = new Map();
const launch = async () => {
  browser = await chromium.launch();
  const nc = browser.newContext.bind(browser);
  browser.newContext = async (...x) => { const c = await nc(...x); await c.exposeBinding('__i18nReport', (_, s, where) => { if (!MISSING.has(s)) MISSING.set(s, where); });
    await c.addInitScript(IDLE);
    if (env.CHECK_LANG) await c.addInitScript(l => { try { localStorage.setItem('porta-lang-v1', l); } catch (e) {} }, env.CHECK_LANG);   // CHECK_LANG=fr: the maker in French (texts the checks look for stay English, so some fail)
    return c; };
};

// ======== The groups. Each runs alone in its process; between them, only the constants above and the helpers below. ========
function groupList() {
  return { 'first-page': gFirstPage, 'no-account': gNoAccount, 'gate': gGate, 'research-deck': gResearchDeck, 'deck-steady': gDeckSteady, 'build-ready': gBuildReady, 'web-address': gWebAddress,
    'houses': gHouses, 'builder': gBuilder, 'rooms-offers': gRoomsOffers, 'nearby': gNearby, 'wow': gWow, 'editor': gEditor, 'editor-names': gEditorNames,
    'place-card': gPlaceCard, 'place-season': gPlaceSeason, 'still-open': gStillOpen, 'place-facts': gPlaceFacts, 'market-event': gMarketEvent,
    'event-kinds': gEventKinds, 'editor-cards': gEditorCards, 'find-closed': gFindClosed, 'held-markets': gHeldMarkets, 'nightlife-colours': gNightlifeColours, 'look-worlds': gLookWorlds, 'layout': gLayout, 'home-phone': gHomePhone, 'towns': gTowns, 'area-sea': gAreaSea, 'home-page': gHomePage, 'trains': gTrains, 'taxis': gTaxis, 'stops': gStops, 'rubbish': gRubbish, 'house-guide-parts': gHouseGuideParts, 'contacts-groups': gContactsGroups, 'home-cards': gHomeCards, 'own-lines': gOwnLines, 'place-fields': gPlaceFields, 'house-rooms': gHouseRooms, 'brand-bits': gBrandBits, 'house-point': gHousePoint, 'host-test': gHostTest, 'known-split': gKnownSplit, 'first-draft': gFirstDraft, 'fd-pieces': gFdPieces, 'fd-finish': gFdFinish, 'guide-address': gGuideAddress, 'google-button': gGoogleButton };
}

  // Inside a navy start card (sel): nothing touches anything (the eyebrow, title and text by their words, the panel, the moon
  // with its crescent, the door with its leaf; the glow does not count), the moon at least 4 px from the title, no
  // placeholder wider than its field, no word wider than its line. A list of problems, empty when clear.
  const startClear = (p, sel) => p.evaluate(sel => {
    const card = document.querySelector(sel); if (!card) return ['no card ' + sel];
    const words = e => { if (!e) return []; const g = document.createRange(); g.selectNodeContents(e); return [...g.getClientRects()].filter(r => r.width > 0); };
    const box = e => e ? [e.getBoundingClientRect()] : [];
    const moon = card.querySelector('.st-moon'), mr = moon && moon.getBoundingClientRect();
    const moonBox = mr ? [new DOMRect(mr.left - 11, mr.top, mr.width + 11, mr.height + 7)] : [];   // its crescent is a shadow 10 px left, 6 px down
    const parts = [['eyebrow', words(card.querySelector('.st-tx small'))], ['title', words(card.querySelector('.st-tx h1'))], ['text', words(card.querySelector('.st-tx p'))], ['points', [...card.querySelectorAll('.ac-pts li')].flatMap(li => [...words(li.querySelector('span')), ...box(li.querySelector('svg'))])],
      ['panel', box(card.querySelector('.st-form'))], ['moon', moonBox], ['door', [...box(card.querySelector('.st-door')), ...box(card.querySelector('.st-door i'))]],
      ['link', words(card.querySelector('.ac-steps button'))], ['phone', box(card.querySelector('.ac-phone .phone'))], ['caption', words(card.querySelector('.ac-phone figcaption'))]];
    const hit = (a, b, m = 0) => a.right + m > b.left && b.right + m > a.left && a.bottom + m > b.top && b.bottom + m > a.top;
    const out = [];
    for (const [i, [n, rs]] of parts.entries()) for (const [m, qs] of parts.slice(i + 1)) if (rs.some(r => qs.some(q => hit(r, q, (n === 'title' || m === 'title') && (n === 'moon' || m === 'moon') ? 4 : -1)))) out.push(`${n} touches ${m}`);
    const cb = card.getBoundingClientRect();
    for (const [n, rs] of parts) if (n !== 'door' && rs.some(r => r.right > cb.right + 1 || r.left < cb.left - 1 || (n !== 'phone' && r.bottom > cb.bottom + 1))) out.push(`${n} out of the card`);
    const cv = document.createElement('canvas').getContext('2d');
    for (const i of card.querySelectorAll('input[placeholder]')) { const s = getComputedStyle(i); cv.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const room = i.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), need = cv.measureText(i.placeholder).width;
      if (need > room + 0.5) out.push(`placeholder "${i.placeholder}" ${Math.round(need)} px in ${Math.round(room)} px`);
      if (parseFloat(s.fontSize) < 16) out.push(`field font ${s.fontSize}`); }
    for (const e of card.querySelectorAll('h1, p, small, label:not(.sr), button, a')) if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') out.push('cut: ' + e.textContent.trim().slice(0, 30));
    if (document.documentElement.scrollWidth > innerWidth || (document.getElementById('acct') || { scrollWidth: 0 }).scrollWidth > innerWidth) out.push('sideways scroll');
    return out;
  }, sel);
  // The maker's look outside the example: no Jost, no 2 px black outline (the old look's), the app's serif for titles;
  // buttons and fields at least 44 px tall on a phone.
  const makerLook = (p, phone) => p.evaluate(phone => {
    const out = [], root = document.getElementById('acct'); if (!root) return ['no #acct'];
    for (const e of root.querySelectorAll('*')) {
      if (e.closest('.ac-stand, svg, iframe') || !e.getClientRects().length) continue;
      const s = getComputedStyle(e), tag = e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ')[0] : '');
      if (/jost/i.test(s.fontFamily) && e.childNodes.length && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())) out.push('Jost: ' + tag);
      for (const side of ['Top', 'Right', 'Bottom', 'Left']) if (parseFloat(s['border' + side + 'Width']) >= 2 && /^rgb\((0, 0, 0|18, 18, 18)\)$/.test(s['border' + side + 'Color'])) { out.push('black outline: ' + tag); break; }
      if (phone && e.matches('button, input, select, .lpick') && !e.closest('.lpick') && !(e.matches('input[type=checkbox]') && e.closest('label') && e.closest('label').getBoundingClientRect().height >= 44) && e.getBoundingClientRect().height < 44 && getComputedStyle(e).visibility !== 'hidden') out.push(`under 44 px: ${tag} ${Math.round(e.getBoundingClientRect().height)}`);
    }
    for (const h of root.querySelectorAll('.st-tx h1, .ac-refs h2, .ac-ref h3, .ac-sheet h2')) { const s = getComputedStyle(h); if (!/Gloock/.test(s.fontFamily) || s.fontWeight !== '400') out.push('title not in the serif: ' + h.textContent.slice(0, 20)); }
    for (const e of root.querySelectorAll('.st-tx p, .ac-card label, .ac-card input, .ac-refs p, .ac-foot, .ac-steps button')) if (!/Onest/.test(getComputedStyle(e).fontFamily)) out.push('text not in the app font: ' + e.tagName);
    return [...new Set(out)];
  }, phone);
  const PN_LOC = { id: 'g-loc', name: 'Restaurant La Locanda dei Sapori', where: 'Carrer de Mar, El Vendrell, Spain', km: 9 }, PN_SOC = { id: 'g-soc', name: 'Restaurant la Societat', where: 'Carrer Major, La Múnia, Spain', km: 18 };
  const pnPlaces = route => { const q = new URL(route.request().url()).searchParams, t = q.get('suggest') || '';
    return json(route, q.get('id') ? { ok: true, place: { id: q.get('id'), lat: q.get('id') === 'g-soc' ? 41.33 : 41.19, lng: q.get('id') === 'g-soc' ? 1.6 : 1.53, km: q.get('id') === 'g-soc' ? 18 : 9 } }
      : t ? { ok: true, places: /locanda/i.test(t) ? [PN_LOC] : /bisbal|societat/i.test(t) ? [PN_SOC] : [PN_LOC, PN_SOC] } : { ok: true, enabled: true }); };
  // What in a row (or a card) touches something else, sticks out of it, and a page wider than the screen.
  const rowClash = (p, sel, parts) => p.evaluate(([sel, parts]) => { const r0 = document.querySelector(sel); if (!r0) return ['no row'];
    const cr = r0.getBoundingClientRect(), els = parts.flatMap(x => [...r0.querySelectorAll(x)]).filter(e => e.getClientRects().length && getComputedStyle(e).display !== 'none'), r = els.map(e => e.getBoundingClientRect()), bad = [];
    const nm = e => (e.getAttribute('placeholder') || e.textContent || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 24);
    els.forEach((e, i) => { if (r[i].right > cr.right + 0.5 || r[i].left < cr.left - 0.5) bad.push('outside: ' + nm(e)); });
    for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
      const a = r[i], b = r[j]; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) bad.push(`${nm(els[i])} / ${nm(els[j])}`); }
    if (document.documentElement.scrollWidth > innerWidth) bad.push('sideways scroll');
    return bad; }, [sel, parts]);
  // A placeholder shorter than its field (not cut).
  const phFits = (p, sel) => p.$eval(sel, e => { const c = document.createElement('canvas').getContext('2d'), s = getComputedStyle(e); c.font = s.font; return c.measureText(e.placeholder).width <= e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); }).catch(() => false);

async function gFirstPage() {
  // ---- Signed out: the first page (Yohann, 21 Nov 2026: one screen, one job): in the navy card the words, the box with the
  // link alone and one quiet link, beside a phone with a real guide (the fake viewer here); Log in in the header; the guides
  // made with the maker and the data note at the foot. frame: what the fake viewer answers ('shown', 'none', 'silent'). ----
  const signedOut = async (w, h, googleOn, lang, frame = 'shown') => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } }), seen = []; ctx.frames = [];
    if (lang) await ctx.addInitScript(l => { try { localStorage.setItem('porta-lang-v1', l); } catch (e) {} }, lang);
    // the phone at the moment the field first appears (not after the waits below, when the guide may be there already)
    await ctx.addInitScript(() => { if (window.top !== window) return; new MutationObserver((_, o) => { if (!document.getElementById('acUrl')) return; o.disconnect();
      window.__first = { stand: !!document.querySelector('#acct .ac-phone .ac-stand'), on: !!document.querySelector('#acct .ac-phone.on'), field: true }; }).observe(document, { childList: true, subtree: true }); });
    await ctx.route('**/*', route => { const u = new URL(route.request().url());
      if (u.host === 'editor.test' && (atGuide(u.pathname) || atSample(u.pathname))) { ctx.frames.push(u.pathname + u.search); return fakeGuide(route, frame); }
      if (u.host === 'editor.test' && u.pathname.startsWith('/g-app/sample/')) return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
      if (u.host === 'editor.test' && u.pathname === '/api/listing') return;   // the listing being read: it never answers here
      if (u.host === 'editor.test') return route.fulfill({ status: 200, contentType: 'text/html', body: HTML });
      if (u.origin === SB && u.pathname === '/auth/v1/settings') return json(route, { external: { google: googleOn, email: true } });
      if (u.origin === SB && u.pathname === '/auth/v1/authorize') { seen.push(u.toString()); return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Google</p>' }); }
      if (u.origin === SB) return json(route, []);
      return route.continue(); });
    const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto('http://editor.test/'); await p.waitForSelector('#acct .ac-card', { timeout: 15000 }).catch(() => {});
    const first = await p.evaluate(() => ({ ...(window.__first || {}), hist: history.length }));   // the phone at once: the drawn example, with the field
    await settle(p, 400);
    return { ctx, p, errors, seen, first };
  };
  // The drawn example is scaled to the phone, and hidden once the guide is there: measured at its own size, shown, for the
  // time of the measure.
  const unscaled = (p, fn) => p.evaluate(async fn => { const st = document.querySelector('#acct .ac-stand'); if (!st) return ['no stand-in']; const t = st.style.transform; st.style.transform = 'none'; st.style.display = 'block';   // hidden once the guide is shown
    try { return new Function('st', 'return (' + fn + ')(st)')(st); } finally { st.style.transform = t; st.style.display = ''; } }, fn.toString());
  const tileClash = p => unscaled(p, st => [...st.querySelectorAll('.ex-tile')].flatMap(el => { const s = getComputedStyle(el, '::before'), b = el.getBoundingClientRect();
    const w = parseFloat(s.width) + parseFloat(s.borderLeftWidth) + parseFloat(s.borderRightWidth), h = parseFloat(s.height) + parseFloat(s.borderTopWidth) + parseFloat(s.borderBottomWidth);
    const x2 = b.right - parseFloat(s.right), x1 = x2 - w, y1 = b.top + parseFloat(s.top), y2 = y1 + h;
    const boxes = t => { if (t.matches('svg, .ex-ar, .ex-pill')) return [t.getBoundingClientRect()]; const g = document.createRange(); g.selectNodeContents(t); return [...g.getClientRects()]; };   // text: the words, not the line
    return [...el.querySelectorAll('b, small, .ex-ic svg, .ex-ar, .ex-tag, .ex-pill')].filter(t => boxes(t).some(r => r.left < x2 - 1 && r.right > x1 + 1 && r.top < y2 - 1 && r.bottom > y1 + 1)).map(t => el.querySelector('b').textContent + ': ' + t.tagName); }));
  const R = (p, s) => p.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; }, s);
  const near = (a, b) => !!a && !!b && ['l', 't', 'w', 'h'].every(k => Math.abs(a[k] - b[k]) < 1.5);
  for (const [w, h, tag] of [[360, 780, '360 px'], [1280, 860, 'desktop']]) {
    const { ctx, p, errors, first } = await signedOut(w, h, false);
    ok(`signed out, ${tag}: the page in the maker's look (the navy card), asking for the listing link, not an account; Log in in the header`, !!(await p.$('#acct .ac2 > .start #acUrl')) && !(await p.$('#acct #acEmail')) && !!(await p.$('#acct .ac-top [data-m="login"]')) && !(await p.$('#acct .ac-hero, #acct .ac-art, #acct .st-door, #acct .st-moon')));
    ok(`signed out, ${tag}: no Google button while Google is off`, !(await p.$('#acGoogle')));
    ok(`signed out, ${tag}: no sideways scroll`, (await p.evaluate(() => document.getElementById('acct').scrollWidth - window.innerWidth)) <= 0);
    ok(`signed out, ${tag}: the phone shows the drawn example at once, with the field, before the guide`, first.stand && first.field && !first.on, JSON.stringify(first));
    const clash = await tileClash(p); ok(`signed out, ${tag}: no tile text under its corner shape in the phone's example`, !clash.length, clash.join('; '));
    const ex = await unscaled(p, st => ({ tiles: st.querySelectorAll('.ex-tile').length, cards: st.querySelectorAll('.ex-card').length, text: st.innerText.replace(/\s+/g, ' '),
      wide: [...st.querySelectorAll('b, small, .ex-tx > span, .ex-pill')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').length }));
    ok(`signed out, ${tag}: the phone's stand-in is the sample guide's Home (The Garden House, its three tiles at the house, tonight's bin), nothing around the house`, ex.tiles === 3 && ex.cards === 0 && /The Garden House/i.test(ex.text) && /Tonight/i.test(ex.text) && !/Kimberly|Casa Sol|Pizzeria/i.test(ex.text), `${ex.tiles} tiles, ${ex.cards} cards: ${ex.text.slice(0, 120)}`);
    ok(`signed out, ${tag}: no word wider than its box in the example`, !ex.wide, ex.wide + ' too wide');
    const fr = await p.evaluate(() => { const f = document.querySelector('#acct .ac-phone iframe'); return { on: !!document.querySelector('#acct .ac-phone.on'), src: f && f.getAttribute('src'), cap: document.querySelector('#acct .ac-phone figcaption').textContent, w: f && f.getBoundingClientRect().width, scr: document.querySelector('#acct .phone-scr').clientWidth, stand: !!document.querySelector('#acct .ac-stand') && getComputedStyle(document.querySelector('#acct .ac-stand')).display !== 'none' }; });
    ok(`signed out, ${tag}: the sample guide replaces the stand-in once the viewer says it is there (in a frame at the phone's width, its caption)`, fr.on && !fr.stand && fr.src === '/sample?embed&lang=en' && Math.abs(fr.w - fr.scr) < 1.5 && fr.cap === 'A sample guide. Tap around.', JSON.stringify(fr));
    const focus = await p.evaluate(() => (document.activeElement || {}).id || '');
    ok(`signed out, ${tag}: ${w >= 900 ? 'the field has the focus' : 'no keyboard opened (the field not focused)'}`, w >= 900 ? focus === 'acUrl' : focus !== 'acUrl', focus);
    ok(`signed out, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await p.screenshot({ path: join(SHOTS, `signed-out-${tag.replace(' ', '')}.png`), fullPage: false });
    await ctx.close();
  }
  // ---- The first page and Log in at 360 and 1280 px, in English, French and Catalan ----
  // The words of the first page (Yohann, 2 Dec 2026: fewer guest messages, the selling point), in the maker's four languages.
  const WORDS = {
    en: ['Answer far fewer guest messages.', 'Wi-Fi, check-in, where to eat: all in the guide.', 'Written for you from your listing.', 'In your guests’ language.'],
    es: ['Muchos menos mensajes.', 'Wi-Fi, llegada, dónde comer: todo en la guía.', 'Escrita para ti a partir de tu anuncio.', 'En el idioma de tus huéspedes.'],
    fr: ['Bien moins de messages.', 'Wi-Fi, arrivée, restos\u00a0: tout y est.', 'Écrit d’après votre annonce.', 'Dans la langue de vos voyageurs.'],
    ca: ['Molts menys missatges.', 'Wifi, arribada, on menjar: tot és a la guia.', 'Escrita per a tu a partir del teu anunci.', 'En la llengua dels teus hostes.'] };
  for (const lang of ['en', 'fr', 'ca', 'es']) for (const [w, h] of [[360, 780], [1280, 860]]) {
    const tag = `${lang}, ${w} px`, { ctx, p, errors } = await signedOut(w, h, true, lang);
    await p.evaluate(() => document.fonts.ready); await settle(p, 300);
    const said = await p.evaluate(() => { const h1 = document.querySelector('#acct .ac-start h1'), lh = parseFloat(getComputedStyle(h1).lineHeight) || parseFloat(getComputedStyle(h1).fontSize);
      return { title: h1.textContent.trim(), lines: Math.round(h1.getBoundingClientRect().height / lh), points: [...document.querySelectorAll('#acct .ac-pts li')].map(li => li.textContent.trim()),
        ticks: [...document.querySelectorAll('#acct .ac-pts li')].every(li => !!li.querySelector('svg')), kimberly: /kimberly/i.test(document.getElementById('acct').innerText) }; });
    ok(`first page, ${tag}: the title says fewer guest messages, on at most two lines`, said.title === WORDS[lang][0] && said.lines <= 2, JSON.stringify({ title: said.title, lines: said.lines }));
    ok(`first page, ${tag}: the three selling points under it, each with its tick`, JSON.stringify(said.points) === JSON.stringify(WORDS[lang].slice(1)) && said.ticks, said.points.join(' | '));
    ok(`first page, ${tag}: nothing on the page names Ca La Kimberly`, !said.kimberly);
    let c = await startClear(p, '#acct .start');
    ok(`first page, ${tag}: in the navy card nothing overlaps or is cut (words, box, quiet link, phone, caption), every placeholder fits`, !c.length, c.join('; '));
    let l = await makerLook(p, w < 600);
    ok(`first page, ${tag}: the maker's look outside the phone (no Jost, no black outline, the serif and Onest${w < 600 ? ', 44 px targets' : ''})`, !l.length, l.join('; '));
    const box = await p.evaluate(() => { const card = document.querySelector('#acct .st-form'), vis = e => e.getBoundingClientRect().height > 1 && !e.classList.contains('sr');
      const shown = [...card.children].filter(vis).flatMap(e => e.tagName === 'FORM' ? [...e.children].filter(vis) : [e]).map(e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.classList.contains('go') ? '.go' : e.classList.contains('ac-note') ? '.note' : ''));
      const last = card.querySelector('.ac-note').getBoundingClientRect(), cb = card.getBoundingClientRect();
      return { shown: shown.join(' '), room: Math.round(cb.bottom - last.bottom), label: !!card.querySelector('label.sr[for="acUrl"]') }; });
    ok(`first page, ${tag}: the box holds only the field, the button and one line (the label kept for screen readers), no room left under it`, box.shown === 'input#acUrl button.go p.note' && box.room <= 22 && box.label, JSON.stringify(box));
    const head = await p.evaluate(() => { const b = document.querySelector('#acct .ac-top .ac-login'), t = document.querySelector('#acct .ac-top').getBoundingClientRect(), d = document.querySelector('#acct .ac-top .door');
      const r = b.getBoundingClientRect(), lp = document.querySelector('#acct .ac-top .lpick').getBoundingClientRect(), br = document.querySelector('#acct .ac-top .brand').getBoundingClientRect();
      return { login: getComputedStyle(b).display !== 'none' && r.right <= t.right + 1 && r.left >= lp.right && r.top >= t.top - 1 && r.bottom <= t.bottom + 1 && r.height >= (innerWidth < 600 ? 44 : 40), apart: lp.left >= br.right, door: !!d && getComputedStyle(d).backgroundColor === 'rgb(20, 35, 58)' }; });
    ok(`first page, ${tag}: the app's header (navy door), Log in at its right beside the language, nothing touching`, head.login && head.apart && head.door, JSON.stringify(head));
    const go = await p.evaluate(() => { const b = document.querySelector('#acct .go'), r = b.getBoundingClientRect(); const first = r.top >= 0 && r.bottom <= innerHeight;
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { first, free: !!at && b.contains(at), orange: getComputedStyle(b).backgroundColor }; });
    ok(`first page, ${tag}: the main button in the first screen, nothing over it, orange as the start page's`, go.first && go.free && go.orange === 'rgb(243, 181, 91)', JSON.stringify(go));
    const place = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), ph = r('#acct .ac-phone .phone'), main = r('#acct .ac-main'), card = r('#acct .ac-start'), link = r('#acct .ac-steps');
      return { beside: ph.left >= main.right + 24 && ph.top >= card.top + 16 && ph.bottom <= card.bottom - 16 && ph.right <= card.right - 16, under: ph.top >= link.bottom && ph.top < innerHeight - 40 && ph.left >= card.left + 16 && ph.right <= card.right - 16, w: Math.round(ph.width), top: Math.round(ph.top) }; });
    ok(`first page, ${tag}: the phone ${w >= 900 ? 'beside the box, inside the card' : 'under the quiet link, its top in the first screen'}`, w >= 900 ? place.beside : place.under, JSON.stringify(place));
    ok(`first page, ${tag}: the phone's sample guide in the maker's language`, ctx.frames.length === 1 && ctx.frames[0] === `/sample?embed&lang=${lang}`, ctx.frames.join(', '));
    if (lang !== 'en') await p.screenshot({ path: join(SHOTS, `first-${lang}-${w}.png`) });
    // Log in: only the card's left side changes; the card, the phone (the same frame, not loaded again) stay where they were
    const top0 = await p.evaluate(() => { document.querySelector('#acct .ac-phone').dataset.kept = '1'; return document.querySelector('#acct .start').getBoundingClientRect().top + document.getElementById('acct').scrollTop; }), ph0 = await R(p, '#acct .ac-phone .phone');
    await p.click('#acct .ac-top [data-m="login"]'); await settle(p, 250);
    const top1 = await p.evaluate(() => document.querySelector('#acct .start').getBoundingClientRect().top + document.getElementById('acct').scrollTop), ph1 = await R(p, '#acct .ac-phone .phone');
    // wide, the language takes Log in's place at the right edge; on a phone Log in's room is kept, so the logo wraps as before
    const hidden = await p.evaluate(() => { const t = document.querySelector('#acct .ac-top').getBoundingClientRect(), l = document.querySelector('#acct .ac-top .lpick').getBoundingClientRect(), b = document.querySelector('#acct .ac-login'), s = getComputedStyle(b);
      return innerWidth < 600 ? s.visibility === 'hidden' : s.display === 'none' && Math.abs(t.right - l.right) < 2 && t.height < 60; });
    const kept = await p.evaluate(() => !!document.querySelector('#acct .ac-phone[data-kept="1"].on iframe'));
    ok(`log in, ${tag}: the same frame, the card where it was, the phone kept as it was (not loaded again), no Log in in the header${w < 600 ? ' (its room kept)' : ', the language at its right edge'}`, !!(await p.$('#acct .start #acEmail')) && !!(await p.$('#acct .start #acGoogle')) && Math.abs(top0 - top1) < 1 && hidden && kept && (w < 900 || near(ph0, ph1)) && ctx.frames.length === 1, `card top ${top0} then ${top1}, phone kept ${kept}, frames ${ctx.frames.length}`);
    c = await startClear(p, '#acct .start');
    ok(`log in, ${tag}: in the navy card nothing overlaps, every placeholder fits`, !c.length, c.join('; '));
    l = await makerLook(p, w < 600);
    ok(`log in, ${tag}: the maker's look (Google's button outlined in ink, no black outline, no Jost)`, !l.length && (await p.evaluate(() => getComputedStyle(document.getElementById('acGoogle')).borderTopColor)) === 'rgb(22, 32, 46)', l.join('; '));
    await p.screenshot({ path: join(SHOTS, `first-login-${lang}-${w}.png`) });
    ok(`first page and log in, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // The start page signed in shares the navy card: the same rules on a phone and wide, in English and French.
  for (const lang of ['en', 'fr']) for (const [w, h] of [[360, 780], [1280, 860]]) {
    const { ctx, p } = await open(browser, N, w, h, { 'porta-lang-v1': lang });
    await p.goto('http://editor.test/'); await p.waitForSelector('#st_url', { timeout: 15000 }).catch(() => {}); await p.evaluate(() => document.fonts.ready); await settle(p, 300);
    const c = await startClear(p, '#main > .start');
    ok(`start page signed in, ${lang}, ${w} px: nothing overlaps in the navy card (the moon clear of the title, the door beside or under the form), every placeholder fits`, !c.length, c.join('; '));
    await ctx.close();
  }
  { const { ctx, p, errors, seen } = await signedOut(360, 780, true);
    ok('signed out: the first page has no Google button (no account asked yet)', !(await p.$('#acGoogle')));
    await p.click('#acct [data-m="login"]:visible'); await settle(p, 200);
    ok('signed out: with Google on, Log in offers "Continue with Google"', !!(await p.$('#acGoogle')));
    await p.screenshot({ path: join(SHOTS, 'signed-out-google-360.png') });
    await p.click('#acGoogle'); await settle(p, 800);
    const to = seen[0] ? new URL(seen[0]) : null;
    ok('signed out: Google button goes to Supabase Google sign-in and back to this site', !!to && to.searchParams.get('provider') === 'google' && to.searchParams.get('redirect_to') === 'http://editor.test/', seen[0] || 'no call');
    ok('signed out with Google: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // ---- The phone's guide: loaded only near the screen, the example kept when the guide is not there or says nothing ----
  { const { ctx, p, errors } = await signedOut(360, 440, false);
    const before = ctx.frames.length;
    await p.evaluate(() => document.querySelector('#acct .ac-phone').scrollIntoView({ block: 'center' }));
    const on = await p.waitForSelector('#acct .ac-phone.on iframe', { timeout: 6000 }).then(() => true, () => false);
    ok('phone, 360 x 440: the guide is loaded only once the phone comes near the screen', before === 0 && ctx.frames.length === 1 && on, `frames ${before} then ${ctx.frames.length}`);
    ok('phone, 360 x 440: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  for (const [answer, wait] of [['none', 0], ['silent', 8600]]) {
    const { ctx, p, errors } = await signedOut(1280, 860, false, 'en', answer);
    if (wait) await p.waitForTimeout(wait);
    const st = await p.evaluate(() => ({ on: !!document.querySelector('#acct .ac-phone.on'), frame: !!document.querySelector('#acct .ac-phone iframe'), stand: getComputedStyle(document.querySelector('#acct .ac-stand')).display !== 'none', cap: document.querySelector('#acct .ac-phone figcaption').textContent }));
    ok(`phone: when the viewer ${answer === 'none' ? 'says the guide is not there' : 'says nothing for 8 s'}, the frame goes and the example stays`, ctx.frames.length === 1 && !st.on && !st.frame && st.stand && st.cap === 'An example guide.', JSON.stringify(st));
    ok(`phone, viewer ${answer}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // ---- The quiet link, and the button with a link: on as before, the phone where the example was ----
  { const { ctx, p } = await signedOut(1280, 860, false);
    await p.click('#acSteps'); await settle(p, 400);
    ok('"No listing link? Fill it in step by step": the account first, over the first page (no step opened; the rest in the group gate)', !!(await p.$('#acct .ac-over #acConsent')) && !!(await p.$('#acct .ac2 #acUrl')) && (await p.evaluate(() => location.hash)) === '');
    await ctx.close(); }
  for (const [w, h] of [[1280, 860], [360, 780]]) {
    const { ctx, p, errors, first } = await signedOut(w, h, false), h0 = await p.evaluate(() => history.length), ph0 = await R(p, '#acct .ac-phone .phone');
    ok(`${w} px: the phone's guide adds nothing to the page's history`, h0 === first.hist && !!(await p.$('#acct .ac-phone.on iframe')), `${first.hist} then ${h0}`);
    await p.fill('#acUrl', 'https://www.airbnb.com/rooms/12345678'); await p.click('#acct .go'); await settle(p, 600, { net: false });
    const after = await p.evaluate(() => ({ hash: location.hash, acct: !!document.getElementById('acct'), url: (JSON.parse(localStorage.getItem('porta-onboarding-v1') || '{}').A || {}).listingUrl, reading: /Opening your listing/.test((document.getElementById('yoursTx') || {}).textContent || '') }));
    const ph1 = await R(p, '.yours .phone');
    ok(`${w} px: the button with a link goes on as before (the first page gone, the listing being read, the link kept)`, after.hash === '#yours' && !after.acct && after.url === 'https://www.airbnb.com/rooms/12345678' && after.reading, JSON.stringify(after));
    if (w >= 900) ok(`${w} px: the host's guide builds in the phone where the example was, the same size (nothing jumps)`, near(ph0, ph1), JSON.stringify({ ph0, ph1 }));
    ok(`${w} px, after the button: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // ---- The page's foot: the data note alone (2 Dec 2026: no guide of a real house on the first page) ----
  for (const [w, h] of [[360, 780], [1280, 860]]) {
    const { ctx, p, errors } = await signedOut(w, h, false);
    const one = await p.evaluate(() => { const foot = document.querySelector('#acct .ac-foot'), box = document.querySelector('#acct .st-form');
      return { refs: !!document.querySelector('#acct .ac-refs'), foot: !!foot && !box.contains(foot) && !!foot.querySelector('a[href="/privacy/"]'), out: [...document.querySelectorAll('#acct a[target="_blank"]')].map(a => a.getAttribute('href')).filter(x => x !== '/privacy/') }; });
    ok(`foot, ${w} px: no list of real guides, the data note under the card, no link out but the privacy page`, !one.refs && one.foot && !one.out.length, JSON.stringify(one));
    ok(`foot, ${w} px: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // ---- The shared viewer itself in the phone (engine/src/viewer.js ?embed, the built g-app/ with a fake Google key in its
  // page): it calls nothing a guest's visit would (no Google script, no open-now line), Home and every list page opened. The
  // same guide opened as a guest, without ?embed, is the control: there Google's script is asked for. Every outside call is
  // answered here (the guide from the kept copy, a blank picture, an empty font sheet), nothing reaches the network. ----
  const GAPP = join(ROOT, 'onboarding-site/g-app'), MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.txt': 'text/plain' };
  const viewerRun = async embed => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } }), hosts = new Set(), google = [], db = [];
    await ctx.route('**/*', route => { const u = new URL(route.request().url());
      let inGuide = false; try { const fp = new URL(route.request().frame().url()).pathname; inGuide = atGuide(fp) || atSample(fp); } catch (e) { /* a worker's request */ }
      if (inGuide) hosts.add(u.host);   // what the guide asks for, not the maker's own page
      if (/maps\.googleapis|maps\.gstatic|maps\.google|places\.googleapis/.test(u.host)) { google.push(u.host + u.pathname); return route.abort(); }
      if (u.host === 'editor.test' && (atGuide(u.pathname) || atSample(u.pathname))) return route.fulfill({ status: 200, contentType: 'text/html', body: readFileSync(join(GAPP, 'viewer.html'), 'utf8').replace('__GOOGLE_MAPS_BROWSER_KEY__', 'AIzaFAKEfakeFAKEfakeFAKEfakeFAKEfake123') });
      if (u.host === 'editor.test' && u.pathname.startsWith('/g-app/')) { const f = join(ROOT, 'onboarding-site', u.pathname); return existsSync(f) ? route.fulfill({ status: 200, contentType: MIME[(f.match(/\.\w+$/) || [''])[0]] || 'application/octet-stream', body: readFileSync(f) }) : route.fulfill({ status: 404, body: '' }); }
      if (inGuide && u.origin === SB) db.push(u.pathname);   // the phone's guide asking the database: never for the sample
      if (u.host === 'editor.test') return route.fulfill({ status: 200, contentType: 'text/html', body: HTML });
      if (u.origin === SB && u.pathname === '/rest/v1/rpc/get_published_guide') return json(route, { content: E.content, theme: E.theme });
      if (u.origin === SB && u.pathname === '/auth/v1/settings') return json(route, { external: { google: false } });
      if (u.origin === SB && u.pathname.startsWith('/storage/')) return route.fulfill({ status: 200, contentType: 'image/png', body: PNG4 });
      if (u.origin === SB) return json(route, []);
      if (u.host === 'cdn.jsdelivr.net') return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
      return route.abort(); });
    const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    let fr = null;
    if (embed) { await p.goto('http://editor.test/'); await p.waitForSelector('#acct .ac-phone.on iframe', { timeout: 15000 }).catch(() => {}); fr = p.frames().find(f => f !== p.mainFrame() && atSample(new URL(f.url()).pathname)); }
    else { await p.goto('http://editor.test/ca-la-kimberly'); await p.waitForSelector('#view a[href^="#s/"]', { timeout: 15000 }).catch(() => {}); fr = p.mainFrame(); }
    const links = fr ? await fr.evaluate(() => [...new Set([...document.querySelectorAll('a[href^="#s/"]')].map(a => a.getAttribute('href')))]).catch(() => []) : [];
    let slots = 0;   // Google's card asks for its script when a row with a slot opens (gcard.js watchRows): every such row opened
    for (const h of links) { await fr.evaluate(h => { location.hash = h; }, h).catch(() => {}); await p.waitForTimeout(250);
      slots += await fr.evaluate(() => { const s = document.querySelectorAll('#view [data-gcard]'); document.querySelectorAll('#view details.mrow').forEach(d => { if (d.querySelector('[data-gcard]')) d.open = true; }); return s.length; }).catch(() => 0); await p.waitForTimeout(150); }
    // The sample's places have no position (places/README.md rule 31): on its lists, its Markets page and its house page, every
    // row opened, no distance, no small map, no choice of distance, no button that leads nowhere (Directions, Google Maps, On
    // the map); the house page has its photos.
    const pages = [];
    if (embed && fr) for (const h of ['#s/restaurants', '#s/todo', '#markets', '#s/house']) {
      await fr.evaluate(h => { location.hash = h; }, h).catch(() => {}); await p.waitForTimeout(300);
      if (h === '#markets') { await fr.click('[data-mk="all"]').catch(() => {}); await p.waitForTimeout(300); }   // All: every market, whatever the day
      pages.push(await fr.evaluate(h => { document.querySelectorAll('#view details.mrow').forEach(d => { d.open = true; });
        const v = document.querySelector('#view'), txt = v ? v.innerText : '';
        return { h, rows: v ? v.querySelectorAll('details.mrow').length : 0, km: /\d\s*km\b/.test(txt), map: !!(v && v.querySelector('.secmap, #secmap, #mkmap')), sort: !!(v && v.querySelector('[data-sort]')),
          go: v ? [...v.querySelectorAll('.actions a')].map(a => a.textContent.trim()) : [], photos: v ? v.querySelectorAll('img').length : 0 }; }, h).catch(e => ({ h, error: String(e) }))); }
    await p.waitForTimeout(800);
    const meta = fr ? await fr.evaluate(() => !!document.querySelector('meta[name="gmaps-key"]')).catch(() => null) : null;
    // the sample's Home, then its Wi-Fi sheet (its made-up network: the sample keeps its Wi-Fi, a real guide's never shows)
    let home = '', wifi = '';
    if (embed && fr) { await fr.evaluate(() => { location.hash = '#home'; }).catch(() => {}); await p.waitForTimeout(400);
      home = await fr.evaluate(() => document.body.innerText).catch(() => '');
      await fr.click('#wifiBtn').catch(() => {}); await p.waitForTimeout(400);
      wifi = await fr.evaluate(() => (document.querySelector('.wsheet') || {}).innerText || '').catch(() => ''); }
    await ctx.close();
    return { shown: !!fr, links: links.length, slots, google, hosts: [...hosts].sort(), meta, errors, db, home, wifi, pages };
  };
  { const on = await viewerRun(true), off = await viewerRun(false);
    ok('the sample guide in the phone (/sample?embed): Home and every page opened, no Google script and no Google call, the key taken out of its page', on.shown && on.links >= 3 && !on.slots && !on.google.length && on.meta === false, JSON.stringify({ links: on.links, slots: on.slots, google: on.google }));
    ok('a guide opened as a guest (no ?embed), the control: its rows hold Google\'s card, and opening them asks for Google\'s script', off.links > 3 && off.slots > 0 && off.google.length > 0 && off.meta === true, JSON.stringify({ links: off.links, slots: off.slots, google: off.google.slice(0, 3) }));
    ok('the sample guide in the phone: read from its file, no request to the database; it calls out to nothing but this site and the fonts\' CDN', !on.db.length && on.hosts.includes('editor.test') && on.hosts.every(h => ['editor.test', 'cdn.jsdelivr.net'].includes(h)), JSON.stringify({ hosts: on.hosts, db: on.db }));
    ok('the sample guide in the phone: The Garden House, its rubbish, house guide, emergencies, markets, places to eat and things to do, What\'s on, nothing naming a place or Ca La Kimberly', /THE GARDEN HOUSE/i.test(on.home) && /Tonight|Before \d/i.test(on.home) && /House guide/.test(on.home) && /Emergencies/.test(on.home) && /Markets/.test(on.home) && /places to eat/i.test(on.home) && /What to do/i.test(on.home) && /What.s on/i.test(on.home) && !/Kimberly|Tarragona|Catalonia|Catalunya|Spain|Barcelona|Vendrell|Bisbal/i.test(on.home) && !/\d\s*km\b/.test(on.home), on.home.replace(/\s+/g, ' ').slice(0, 200));
    { const lists = on.pages.filter(x => x.h !== '#s/house'), house = on.pages.find(x => x.h === '#s/house') || {};
      ok('the sample guide in the phone: its lists and markets, every row opened, show no distance, no small map, no choice of distance and no button that leads nowhere', lists.length === 3 && lists.every(x => x.rows >= 2 && !x.km && !x.map && !x.sort && !x.go.length), JSON.stringify(on.pages));
      ok('the sample guide in the phone: "See the house" opens the house page with its photos', house.photos >= 5, JSON.stringify(house)); }
    ok('the sample guide in the phone: its Wi-Fi sheet opens with its made-up network', /GardenHouse-Guests/.test(on.wifi) && /sample-password/.test(on.wifi), on.wifi.replace(/\s+/g, ' ').slice(0, 120));
    ok('the viewer in the phone: no page errors', !on.errors.length, on.errors.join(' | ')); }
}
  // ---- The link and the wow without an account, then the account before any step (docs/plan-fast-builder.md, step 7, changed 23 Nov 2026) ----
  const JOB_ID = '00000000-0000-0000-0000-00000000f011', AREA_ID = '00000000-0000-0000-0000-0000000a4ea1', AREA_MARKETS = JSON.parse(readFileSync(join(ROOT, 'worker/examples/markets.json'), 'utf8')), AREA_TODO = JSON.parse(readFileSync(join(ROOT, 'worker/examples/todo.json'), 'utf8'));
  // The sheet puts the cursor in the email box just after it opens: type once it has, or the password lands there.
  // Since 23 Nov 2026 the sheet starts with the consent tick, and with Google on the email fields open behind one line.
  const signUp = async p => { await p.waitForSelector('#acct .ac-sheet #acConsent'); await p.check('#acConsent'); if (await p.isVisible('#acMail')) await p.click('#acMail');
    await p.waitForFunction(() => (document.activeElement || {}).id === 'acEmail'); await p.fill('#acEmail', 'visitor@example.org'); await p.fill('#acPw', 'a-good-password'); await p.click('#acct .go'); };
  // The visitor signs up from "This is your guide" (its button), and is back on the first step.
  const signUpNow = async p => { const reloaded = nextLoad(p); await p.click('#yoursTx button[data-acctnow]'); await signUp(p); await reloaded; await p.waitForSelector('.mhead h1', { timeout: 10000 }).catch(() => {}); };
  const visitor = async (w, h, existing, taken = []) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } }), rows = {}, calls = [], uid = '00000000-0000-0000-0000-0000000070aa'; ctx.taken = new Set(taken);
    if (existing) rows[existing.id] = { ...existing, owner: uid };
    await ctx.route('**/*', route => { const req = route.request(), u = new URL(req.url());
      if (u.host === 'editor.test' && u.pathname === '/api/listing') return listing(route, JSON.parse(req.postData() || '{}'));
      if (u.host === 'editor.test' && (atGuide(u.pathname) || atSample(u.pathname))) return fakeGuide(route);
      if (u.host === 'editor.test') return u.pathname.startsWith('/api/') ? json(route, { ok: false }) : route.fulfill({ status: 200, contentType: 'text/html', body: HTML });
      if (u.origin !== SB) return route.continue();
      if (u.pathname === '/auth/v1/settings') return json(route, { external: { google: true, email: true } });
      if (u.pathname === '/auth/v1/signup' || u.pathname === '/auth/v1/token') { calls.push(u.pathname.split('/').pop()); return json(route, { access_token: 'tk', refresh_token: 'rt', expires_in: 3600, user: { id: uid, email: 'visitor@example.org' } }); }
      if (u.pathname.startsWith('/auth/v1/user')) return json(route, { id: uid, email: 'visitor@example.org' });
      // the research from the link (step 8): started for the listing's point, found at once here
      if (u.pathname === '/rest/v1/rpc/start_area_research') { calls.push('research ' + JSON.parse(req.postData() || '{}').p_lat); return json(route, { ok: true, id: AREA_ID, status: 'queued' }); }
      if (u.pathname === '/rest/v1/rpc/area_research_status') return json(route, { status: 'done', result: { markets: AREA_MARKETS, todo: AREA_TODO } });
      if (u.pathname === '/rest/v1/rpc/slug_check') return slugAnswer(route, JSON.parse(req.postData() || '{}'), ctx.taken);
      if (u.pathname.startsWith('/rest/v1/guide_jobs')) { if (req.method() === 'POST') { const b = JSON.parse(req.postData() || '{}'); calls.push('job ' + b.kind + ' ' + ((b.params || {}).lat || '')); return json(route, [{ id: JOB_ID, status: 'queued' }]); } return json(route, [{ status: 'running' }]); }
      if (u.pathname.startsWith('/rest/v1/guides')) {
        const id = (u.search.match(/id=eq\.([0-9a-f-]+)/) || [])[1];
        if (req.method() === 'POST') { const b = JSON.parse(req.postData() || '{}'), r = { id: '00000000-0000-0000-0000-00000000710' + Object.keys(rows).length, owner: uid, answers: b.answers || {}, status: 'draft', slug: null, origin: null, content: null, theme: null, draft: null }; rows[r.id] = r; calls.push('new house'); return json(route, [r]); }
        if (req.method() === 'PATCH') { const b = JSON.parse(req.postData() || '{}'); if (b.slug && ctx.taken.has(b.slug)) return route.fulfill({ status: 409, contentType: 'application/json', body: '{"message":"duplicate key"}' }); if (rows[id]) Object.assign(rows[id], b); return json(route, rows[id] ? [rows[id]] : []); }
        if (/select=id(%2C|,)slug/.test(u.search)) return json(route, Object.values(rows).map(r => ({ id: r.id, slug: r.slug, status: r.status })));
        return json(route, rows[id] ? [rows[id]] : []);
      }
      return json(route, u.pathname.startsWith('/auth/') ? {} : []); });
    const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto('http://editor.test/'); await p.waitForSelector('#acUrl', { timeout: 15000 }).catch(() => {});
    await p.fill('#acUrl', 'https://www.airbnb.com/rooms/12345678'); await p.click('#acct .go');
    await p.waitForFunction(() => /Your guide is written/.test((document.getElementById('yoursTx') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
    return { ctx, p, errors, rows, calls };
  };
async function gNoAccount() {
  { const { ctx, p, errors, rows, calls } = await visitor(360, 780);
    ok('research from the link: it starts once the listing is read, for the listing\'s point, with no account', calls.includes('research ' + A0.lat), calls.join(', '));
    await inPhone(p, d => { const b = d.querySelector('[data-pv="todo"]'); b && b.click(); return 1; }); await settle(p, 500);
    const td = AREA_TODO.items[0].name.en;
    ok('research from the link: a place the host has not chosen stays out of the phone', !((await inPhone(p, d => d.body.textContent)) || '').includes(td), td);
    ok('no account yet: the link opens the wow at once, the first page is gone, the top bar offers Log in', (await p.evaluate(() => location.hash)) === '#yours' && !(await p.$('#acct')) && !!(await p.$('.loginTop')) && !(await p.$('.logoutTop')));
    await go(p, '#known'); await settle(p, 400);
    ok('no account yet: a step\'s address comes back to the house in the phone, nothing sent anywhere', (await p.evaluate(() => location.hash)) === '#yours' && !(await p.$('[data-k="wifiName"]')) && !calls.some(c => !c.startsWith('research')), calls.join(', '));
    await p.click('#yoursTx button[data-acctnow]'); await p.waitForSelector('#acct.only #acConsent', { timeout: 3000 }).catch(() => {});
    ok('Save my guide: the account card alone, over the page, with Google', /Save your guide/.test(await p.textContent('#acct.only .ac-card h2').catch(() => '')) && !!(await p.$('#acct.only #acGoogle')) && !(await p.$('#acct.only .start, #acct.only .ac-top')));
    await p.screenshot({ path: join(SHOTS, 'save-sheet-360.png') });
    await p.click('#acMail'); await settle(p, 200);
    // the sheet in the app's look (12 Nov 2026): white, no outline, the serif title, the app's fields and navy button; it fits a
    // phone, and a phone too short for it scrolls inside the sheet to the button
    const sheetLook = () => p.evaluate(() => { const sh = document.querySelector('#acct .ac-sheet'), r = sh.getBoundingClientRect(), go = sh.querySelector('.go'), g = go.getBoundingClientRect();
      const pw = getComputedStyle(document.getElementById('acPw')), h2 = getComputedStyle(sh.querySelector('h2')), ss = getComputedStyle(sh), gb = getComputedStyle(document.getElementById('acGoogle')), x = sh.querySelector('.ac-x').getBoundingClientRect();
      return { fits: r.top >= 0 && r.bottom <= innerHeight + 0.5 && r.left >= 0 && r.right <= innerWidth, goIn: g.top >= r.top && g.bottom <= r.bottom, scrolls: ss.overflowY === 'auto' && sh.scrollHeight > sh.clientHeight + 1,
        sheet: ss.backgroundColor === 'rgb(255, 255, 255)' && parseFloat(ss.borderTopWidth) === 0 && ss.borderTopLeftRadius === '20px' && ss.boxShadow !== 'none',
        title: /Gloock/.test(h2.fontFamily) && h2.fontWeight === '400', field: /Onest/.test(pw.fontFamily) && pw.borderTopLeftRadius === '12px' && [1, 1.5].includes(parseFloat(pw.borderTopWidth)) && pw.backgroundColor === 'rgb(246, 244, 240)' && pw.borderTopColor === 'rgb(222, 218, 210)',
        button: getComputedStyle(go).backgroundColor === 'rgb(20, 35, 58)' && /Onest/.test(getComputedStyle(go).fontFamily), google: gb.borderTopColor === 'rgb(22, 32, 46)' && gb.backgroundColor === 'rgb(255, 255, 255)', close: x.width >= 44 && x.height >= 44 }; });
    const sl = await sheetLook(), slBad = Object.entries(sl).filter(([k, v]) => !v && !['scrolls', 'goIn'].includes(k)).map(([k]) => k), slLook = await makerLook(p, true);
    ok('Save my guide, 360 x 780, the email open: the sheet fits, white with no outline, the serif title, the app\'s fields, navy button and outlined Google button', !slBad.length && !slLook.length, [...slBad, ...slLook].join('; '));
    await p.setViewportSize({ width: 360, height: 520 }); await settle(p, 200);
    const tall = await sheetLook();
    await p.evaluate(() => document.querySelector('#acct .ac-sheet .go').scrollIntoView({ block: 'nearest' })); await settle(p, 100);
    const reach = await p.evaluate(() => { const b = document.querySelector('#acct .ac-sheet .go'), q = b.getBoundingClientRect(), at = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return !!at && b.contains(at); });
    ok('Save my guide, a phone too short for it (360 x 520): the sheet stays on screen and scrolls inside to its button', tall.fits && tall.scrolls && reach, JSON.stringify({ fits: tall.fits, scrolls: tall.scrolls, reach }));
    await p.setViewportSize({ width: 360, height: 780 }); await settle(p, 200);
    await p.keyboard.press('Escape'); await settle(p, 200);
    ok('Save my guide: Escape closes it, nothing lost', !(await p.$('#acct')) && (await p.evaluate(() => location.hash)) === '#yours');
    await signUpNow(p); await settle(p, 1500);
    await go(p, '#onlyyou'); await p.fill('[data-k="wifiName"]', 'Visitor wifi'); await settle(p, 2500);
    const h = Object.values(rows)[0] || { answers: {} };
    ok('after the account: the answers from this device are the account\'s house, the first step, and what is typed then goes to it', Object.keys(rows).length === 1 && h.answers.wifiName === 'Visitor wifi' && h.answers._research === AREA_ID && h.answers.listingUrl === 'https://www.airbnb.com/rooms/12345678' && !!(await p.$('.logoutTop')) && /Saved to your account/.test(await p.textContent('#saveState').catch(() => '')), calls.join(', '));
    ok('after the account: the full research of the area starts in the background, for the house\'s point, and travels with the answers', calls.includes('job research ' + A0.lat) && h.answers._researchJob === JOB_ID, calls.join(', '));
    ok('the house\'s position from the listing is kept as ours, with no date (no pos)', +h.answers.lat === +A0.lat && !('pos' in h.answers), JSON.stringify({ lat: h.answers.lat, pos: h.answers.pos }));
    ok('the account after the wow: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}
  // ---- The account right after the wow (Yohann, 23 Nov 2026): the link free, the house in the phone, "Save my guide" opens
  // "Save your guide" (the consent tick first, Google, the email behind one line); no step without an account. ----
  // A visitor of their own (no session): the database here keeps what the page writes (rows), the calls it makes (calls),
  // Google's sign-in comes straight back as a new account (the harness's fake return). seed: this device's answers before.
  const gateCtx = async (w, h, lang, seed = null) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } }), rows = {}, calls = [], uid = '00000000-0000-0000-0000-0000000070ab'; ctx.taken = new Set();
    await ctx.addInitScript(([lang, seed]) => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); if (lang) localStorage.setItem('porta-lang-v1', lang); if (seed) localStorage.setItem('porta-onboarding-v1', seed); }, [lang, seed]);
    // what the page said to come back to, as it was when it left (for Google, or the reload after the account)
    await ctx.addInitScript(() => addEventListener('pagehide', () => { try { const r = sessionStorage.getItem('porta-return'); if (r != null) localStorage.setItem('chk-return', r); } catch (e) {} }));
    await ctx.route('**/*', route => { const req = route.request(), u = new URL(req.url());
      if (u.host === 'editor.test' && u.pathname === '/api/listing') return listing(route, JSON.parse(req.postData() || '{}'));
      if (u.host === 'editor.test' && (atGuide(u.pathname) || atSample(u.pathname))) return fakeGuide(route);
      if (u.host === 'editor.test' && req.method() === 'POST' && u.pathname === '/') { calls.push('form ' + (new URLSearchParams(req.postData() || '').get('form-name') || 'file')); return route.fulfill({ status: 200, body: '' }); }
      if (u.host === 'editor.test') return u.pathname.startsWith('/api/') ? json(route, { ok: false }) : route.fulfill({ status: 200, contentType: 'text/html', body: HTML });
      if (u.origin !== SB) return route.continue();
      if (u.pathname === '/auth/v1/settings') return json(route, { external: { google: true, email: true } });
      if (u.pathname === '/auth/v1/authorize') { calls.push('google ' + u.searchParams.get('provider')); return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Google</p><script>setTimeout(() => location.replace("http://editor.test/#access_token=tk&expires_in=3600&refresh_token=rt&token_type=bearer&provider_token=g1"), 200)</script>' }); }
      if (u.pathname === '/auth/v1/signup' || u.pathname === '/auth/v1/token') { calls.push(u.pathname.split('/').pop()); return json(route, { access_token: 'tk', refresh_token: 'rt', expires_in: 3600, user: { id: uid, email: 'visitor@example.org' } }); }
      if (u.pathname.startsWith('/auth/v1/user')) return json(route, { id: uid, email: 'visitor@example.org', created_at: new Date().toISOString() });
      if (u.pathname === '/rest/v1/rpc/start_area_research') return json(route, { ok: true, id: AREA_ID, status: 'queued' });
      if (u.pathname === '/rest/v1/rpc/area_research_status') return json(route, { status: 'done', result: { markets: AREA_MARKETS, todo: AREA_TODO } });
      if (u.pathname === '/rest/v1/rpc/slug_check') return slugAnswer(route, JSON.parse(req.postData() || '{}'), ctx.taken);
      if (u.pathname.startsWith('/rest/v1/guide_jobs')) { if (req.method() === 'POST') { calls.push('job ' + JSON.parse(req.postData() || '{}').kind); return json(route, [{ id: JOB_ID, status: 'queued' }]); } return json(route, [{ status: 'running' }]); }
      if (u.pathname.startsWith('/rest/v1/guides')) {
        const id = (u.search.match(/id=eq\.([0-9a-f-]+)/) || [])[1];
        if (req.method() === 'POST') { const b = JSON.parse(req.postData() || '{}'), r = { id: '00000000-0000-0000-0000-00000000720' + Object.keys(rows).length, owner: uid, answers: b.answers || {}, status: 'draft', slug: null, origin: null, content: null, theme: null, draft: null }; rows[r.id] = r; calls.push('new house'); return json(route, [r]); }
        if (req.method() === 'PATCH') { const b = JSON.parse(req.postData() || '{}'); if (rows[id]) Object.assign(rows[id], b); return json(route, rows[id] ? [rows[id]] : []); }
        if (/select=id(%2C|,)slug/.test(u.search)) return json(route, Object.values(rows).map(r => ({ id: r.id, slug: r.slug, status: r.status })));
        return json(route, rows[id] ? [rows[id]] : []);
      }
      return json(route, u.pathname.startsWith('/auth/') ? {} : []); });
    const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    return { ctx, p, errors, rows, calls };
  };
  // The link pasted on the first page; back once the guide is written (the sheet's button is there, in any language).
  const paste = async p => {
    await p.goto('http://editor.test/'); await p.waitForSelector('#acUrl', { timeout: 15000 }).catch(() => {});
    await p.fill('#acUrl', 'https://www.airbnb.com/rooms/12345678'); await p.click('#acct .go');
    await p.waitForSelector('#yoursTx span.btn[aria-disabled="true"]', { timeout: 5000 }).catch(() => {});
    const writing = await rectOf(p, '#yoursTx .btn');
    await p.waitForSelector('#yoursTx button[data-acctnow="signup"]', { timeout: 8000 }).catch(() => {});
    await p.evaluate(() => document.fonts.ready); await settle(p, 2600);   // the tiles pop in one after another
    return writing;
  };
  const gateLog = async p => { await settle(p, 500); return ((await stored(p))._log || []).filter(x => x.e === 'gate').map(x => x.m); };   // saved on the device 400 ms after
  // The sheet: its parts one under the other, nothing touching or cut, no word wider than its line, inside the screen; the
  // main button (Google, or Create my account) in the first screen of the sheet without scrolling it.
  const sheetClear = p => p.evaluate(() => {
    const sh = document.querySelector('#acct .ac-sheet'); if (!sh) return { bad: ['no sheet'] };
    const card = sh.querySelector('.ac-card'), vis = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
    const parts = [...card.querySelectorAll(':scope > *, :scope > form > *'), sh.querySelector('.ac-x')].filter(e => vis(e) && e.tagName !== 'FORM' && !(e.classList.contains('acmsg') && !e.textContent.trim()));
    const words = e => { const g = document.createRange(); g.selectNodeContents(e); return [...g.getClientRects()].filter(r => r.width > 0); };
    const boxes = e => /^(H2|P|LABEL|DIV)$/.test(e.tagName) ? words(e) : [e.getBoundingClientRect()];
    const name = e => (e.id || e.className || e.tagName).toString().split(' ')[0];
    const bad = [], hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1;
    parts.forEach((e, i) => parts.slice(i + 1).forEach(f => { if (!e.contains(f) && !f.contains(e) && boxes(e).some(a => boxes(f).some(b => hit(a, b)))) bad.push(`${name(e)} touches ${name(f)}`); }));
    const cr = card.getBoundingClientRect();
    for (const e of parts) if (e !== sh.querySelector('.ac-x') && boxes(e).some(r => r.left < cr.left - 0.5 || r.right > cr.right + 0.5)) bad.push('outside: ' + name(e));
    for (const e of sh.querySelectorAll('h2, p, label, span, button, a, input')) if (vis(e) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') bad.push('cut: ' + e.textContent.trim().slice(0, 30));
    // no word broken mid-word: every line of the sheet's text ends at a space, a dash or the end of its block
    for (const e of sh.querySelectorAll('h2, p.lead, .ac-consent span, .acmsg, .ac-mail, .alt, p.small')) { if (!vis(e)) continue;
      const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n;
      while ((n = tw.nextNode())) { const t = n.data; for (let k = 1; k < t.length; k++) { if (/\s/.test(t[k - 1]) || /\s/.test(t[k])) continue;
        const a = document.createRange(); a.setStart(n, k - 1); a.setEnd(n, k); const b = document.createRange(); b.setStart(n, k); b.setEnd(n, k + 1);
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); if (ra.width && rb.width && rb.top > ra.bottom - 2) { bad.push('broken word: ' + t.slice(Math.max(0, k - 8), k + 8)); break; } } } }
    const sr = sh.getBoundingClientRect(); if (sr.top < -0.5 || sr.bottom > innerHeight + 0.5 || sr.left < -0.5 || sr.right > innerWidth + 0.5) bad.push('sheet off the screen');
    if (document.documentElement.scrollWidth > innerWidth || document.getElementById('acct').scrollWidth > innerWidth) bad.push('sideways scroll');
    const main = [...sh.querySelectorAll('#acGoogle, .go')].find(vis), m = main && main.getBoundingClientRect();
    return { bad: [...new Set(bad)], mainIn: !!m && m.top >= sr.top && m.bottom <= Math.min(sr.bottom, innerHeight), top: Math.round(sr.top), height: Math.round(sr.height) };
  });
  // "This is your guide": the words, the button and the phone apart, nothing wider than its line, no sideways scroll.
  const yoursClear = p => p.evaluate(() => {
    const tx = document.getElementById('yoursTx'), ph = document.querySelector('.yours-ph .phone'); if (!tx || !ph) return ['no screen'];
    const parts = [...tx.children, ph, document.querySelector('.yours-cap')].filter(e => e && e.getClientRects().length), bad = [];
    const hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1;
    parts.forEach((e, i) => parts.slice(i + 1).forEach(f => { if (hit(e.getBoundingClientRect(), f.getBoundingClientRect())) bad.push(`${e.className || e.tagName} touches ${f.className || f.tagName}`); }));
    for (const e of tx.querySelectorAll('*')) if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible' && !e.closest('svg')) bad.push('cut: ' + e.textContent.trim().slice(0, 30));
    if (document.documentElement.scrollWidth > innerWidth) bad.push('sideways scroll');
    return bad;
  });
  const rectOf = (p, s) => p.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; }, s);
  const nearR = (a, b) => !!a && !!b && ['l', 't', 'w', 'h'].every(k => Math.abs(a[k] - b[k]) < 1.5);
  const GATE_SHOTS = env.GATE_SHOTS || join(SHOTS, 'gate');
  const shotG = (p, name) => p.screenshot({ path: join(GATE_SHOTS, name + '.png') });
async function gGate() {
  mkdirSync(GATE_SHOTS, { recursive: true });
  for (const lang of ['en', 'fr', 'ca']) for (const [w, h] of [[360, 780], [1280, 860]]) {
    const tag = `${lang}, ${w} px`, pic = lang !== 'ca' ? n => shotG(p, `${n}-${lang}-${w}`) : async () => {};
    const { ctx, p, errors, rows, calls } = await gateCtx(w, h, lang);
    const writing = await paste(p), btn = await rectOf(p, '#yoursTx .btn');
    // its place: the last row of the words, as the waiting button (the words above it grow once the guide is written), its size
    const last = await p.evaluate(() => { const b = document.querySelector('#yoursTx .btn'); return !!b && b.parentElement.classList.contains('row') && b.parentElement === document.getElementById('yoursTx').lastElementChild && b.classList.contains('primary'); });
    ok(`gate, ${tag}: after the link the house is in the phone and the button is "Save my guide", in the waiting button's place, the same size`, !!(await p.$('#yoursTx button[data-acctnow="signup"][data-to="#guide"]')) && !(await p.$('#yoursTx a[href="#guide"]')) && !!(await inPhone(p, d => d.querySelector('.pv-name h1'))) && last && !!writing && !!btn && Math.abs(writing.l - btn.l) < 1.5 && Math.abs(writing.w - btn.w) < 1.5 && Math.abs(writing.h - btn.h) < 1.5, JSON.stringify({ writing, btn }));
    if (lang === 'en') ok(`gate, ${tag}: its words are "Save my guide"`, /^Save my guide/.test((await p.textContent('#yoursTx .btn')).trim()));
    if (w < 900) ok(`gate, ${tag}: the button is on screen without scrolling`, btn && btn.t >= 0 && btn.b <= h, JSON.stringify(btn));
    let c = await yoursClear(p); ok(`gate, ${tag}: "This is your guide" has nothing overlapping or cut, no sideways scroll`, !c.length, c.join('; '));
    // Under the phone, a plain disclaimer (Yohann, 1 Dec 2026): first, in bold, a preview and not the finished guide; then what the finished guide adds
    { const cap = await p.evaluate(() => { const e = document.querySelector('.yours-cap'), b = e && e.querySelector('b'); return e ? { b: b ? b.textContent.trim() : '', bold: b ? +getComputedStyle(b).fontWeight >= 600 : false, first: b ? b.getBoundingClientRect().top <= e.querySelector('span').getBoundingClientRect().top : false, t: e.textContent } : null; });
      const PV = { en: 'A preview, not your finished guide', fr: 'Un aperçu, pas votre guide final', ca: 'Una vista prèvia, no la teva guia final' };
      ok(`gate, ${tag}: under the phone it says first, in bold, that this is a preview, not the finished guide; never AI or Claude`, !!cap && cap.b === PV[lang] && cap.bold && cap.first && !/Claude|\bAI\b|\bIA\b/.test(cap.t), JSON.stringify(cap)); }
    await pic('1-after-link');
    await inPhone(p, d => { const b = d.querySelector('.pv-sec'); b && b.click(); return 1; }); await settle(p, 400);
    ok(`gate, ${tag}: the phone is still the visitor's to tap (a tile opens its screen)`, !!(await inPhone(p, d => d.querySelector('.pv-page'))));
    // the sheet
    await p.click('#yoursTx button[data-acctnow]'); await p.waitForSelector('#acct.only .ac-sheet', { timeout: 3000 }).catch(() => {});
    const st = await p.evaluate(() => { const v = s => { const e = document.querySelector(s); return !!e && !!e.getClientRects().length; }, order = [...document.querySelectorAll('#acct .ac-card > *')].filter(e => e.getClientRects().length).map(e => e.id || e.className.split(' ')[0] || e.tagName);
      return { tick: v('#acConsent') && !document.getElementById('acConsent').checked, google: v('#acGoogle'), mail: v('#acMail'), form: v('#acForm'), login: !!document.querySelector('#acct .alt [data-m="login"]'), order: order.join(' '), focus: (document.activeElement || {}).id || '' }; });
    ok(`gate, ${tag}: the button opens "Save your guide": the tick first and not ticked, Google, "or use your email", the fields closed, Log in`, st.tick && st.google && st.mail && !st.form && st.login && /^acHead lead ac-consent acTick acGoogle acMail/.test(st.order), JSON.stringify(st));
    if (lang === 'en') ok(`gate, ${tag}: the title and its one sentence (free, kept in the account, from any device), the tick with Review and send's sentence`, (await p.textContent('#acHead')) === 'Save your guide' && (await p.textContent('#acct .lead')) === 'It’s free: your guide is kept in your account, and you can come back to it from any device.' && (await p.textContent('#acct .ac-consent span')) === 'I own these photos and texts or may use them, and I understand the guide is visible to anyone who has its link.' && (await p.textContent('#acMail')) === 'or use your email');
    ok(`gate, ${tag}: the sheet shown at the gate is counted once in the maker's log`, cmpSame(await gateLog(p), ['yours']), JSON.stringify(await gateLog(p)));
    let s = await sheetClear(p);
    ok(`gate, ${tag}: the sheet fits, nothing overlaps or is cut, no word broken, Google in it without scrolling`, !s.bad.length && s.mainIn, s.bad.join('; '));
    const look = await makerLook(p, w < 600); ok(`gate, ${tag}: the sheet in the maker's look${w < 600 ? ', every target 44 px' : ''}`, !look.length, look.join('; '));
    await pic('2-sheet');
    // without the tick, neither button goes on
    await p.click('#acGoogle'); await settle(p, 300);
    const g0 = await p.evaluate(() => ({ line: document.getElementById('acTick').textContent, focus: (document.activeElement || {}).id, url: location.host }));
    ok(`gate, ${tag}: Google without the tick: nowhere, one line under the tick, the focus on it`, !calls.some(x => x.startsWith('google')) && !!g0.line && g0.focus === 'acConsent' && g0.url === 'editor.test', JSON.stringify(g0));
    if (lang === 'en') ok(`gate, ${tag}: the line says what to do`, g0.line === 'Tick this box to go on.', g0.line);
    s = await sheetClear(p); ok(`gate, ${tag}: with the line shown, nothing overlaps, no word broken`, !s.bad.length, s.bad.join('; '));
    await pic('3-no-tick');
    const top0 = s.top; await p.click('#acMail'); await settle(p, 300);
    const mo = await p.evaluate(() => ({ form: !!document.getElementById('acForm').getClientRects().length, mail: !!document.getElementById('acMail').getClientRects().length, focus: (document.activeElement || {}).id, hash: location.hash }));
    s = await sheetClear(p);
    const roomFor = h - 16 - s.height;   // where the top can stay: where it was, if the sheet still fits under it
    ok(`gate, ${tag}: "or use your email" opens the fields in place (the line gone, the email focused, no page change), the sheet's top moved only as far as it must (${top0} then ${s.top})`, mo.form && !mo.mail && mo.focus === 'acEmail' && mo.hash === '#yours' && s.top === Math.max(16, Math.min(top0, roomFor)), JSON.stringify({ ...mo, top0, top: s.top, h: s.height }));
    ok(`gate, ${tag}: the email fields open, nothing overlaps or is cut`, !s.bad.length, s.bad.join('; '));
    await pic('4-email-open');
    await p.fill('#acEmail', 'visitor@example.org'); await p.fill('#acPw', 'a-good-password'); await p.click('#acct .go'); await settle(p, 300);
    ok(`gate, ${tag}: Create my account without the tick: no account, the line, the focus on the tick`, !calls.includes('signup') && (await p.evaluate(() => (document.activeElement || {}).id)) === 'acConsent' && !!(await p.textContent('#acTick')));
    // closing it leaves the screen as it was
    await p.keyboard.press('Escape'); await settle(p, 200);
    ok(`gate, ${tag}: closing the sheet leaves "This is your guide", the phone still there`, !(await p.$('#acct')) && (await p.evaluate(() => location.hash)) === '#yours' && !!(await p.$('#phoneFrame')));
    // no step without an account: its address brings the house back
    for (const step of ['#known', '#send', '#guide']) { await go(p, step); await settle(p, 300);
      ok(`gate, ${tag}: ${step} with no account comes back to the house in the phone, no step drawn`, (await p.evaluate(() => location.hash)) === '#yours' && !(await p.$('.mhead')) && !!(await p.$('#phoneFrame')) && !!(await p.$('#yoursTx button[data-acctnow]'))); }
    await p.goBack().catch(() => {}); await settle(p, 300);
    ok(`gate, ${tag}: the back button does not open a step either`, !(await p.$('.mhead')) && !(await p.$('[data-k]')), await p.evaluate(() => location.hash));
    if (await p.evaluate(() => location.hash) !== '#yours') { await go(p, '#yours'); await settle(p, 300); }
    // the account: lands on the first step, with the toast; the house made once, with the answers and the consent
    const reloaded = nextLoad(p); await p.click('#yoursTx button[data-acctnow]'); await p.waitForSelector('#acct .ac-sheet #acConsent');
    await p.check('#acConsent'); await p.click('#acMail'); await p.fill('#acEmail', 'visitor@example.org'); await p.fill('#acPw', 'a-good-password'); await p.click('#acct .go');
    await reloaded; await p.waitForSelector('.mhead h1', { timeout: 10000 }).catch(() => {}); await settle(p, 900);
    const after = await p.evaluate(() => ({ hash: location.hash, toast: !document.getElementById('toast').hidden && document.getElementById('toast').textContent, out: !!document.querySelector('.logoutTop'), field: !!document.querySelector('[data-k="guideName"]') }));
    const hs = Object.values(rows), a1 = (hs[0] || {}).answers || {};
    ok(`gate, ${tag}: signed up by email, the first step (name and languages) with "Your guide is saved to your account."`, after.hash === '#guide' && !!after.toast && after.out && after.field && (lang !== 'en' || after.toast === 'Your guide is saved to your account.'), JSON.stringify(after));
    ok(`gate, ${tag}: the guide's row made once, with this device's answers and the consent`, calls.filter(x => x === 'new house').length === 1 && hs.length === 1 && a1.listingUrl === 'https://www.airbnb.com/rooms/12345678' && a1.consent === true && !!a1._draftAt, `${calls.join(', ')} / consent ${a1.consent}`);
    ok(`gate, ${tag}: the full research starts with the account, the sign-up counted (form signup)`, calls.includes('job research') && calls.includes('form signup'), calls.join(', '));
    await pic('5-first-step-toast');
    await go(p, '#send'); await settle(p, 400);
    ok(`gate, ${tag}: Review and send arrives ticked, with Send`, await p.isChecked('[data-check="consent"]').catch(() => false) && !!(await p.$('#send')) && !(await p.$('[data-acctnow]')));
    ok(`gate, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // ---- Google: it leaves with the first step as the way back, and comes back there ----
  for (const [w, h] of [[360, 780], [1280, 860]]) {
    const { ctx, p, errors, rows, calls } = await gateCtx(w, h, 'en');
    await paste(p); await p.click('#yoursTx button[data-acctnow]'); await p.waitForSelector('#acct .ac-sheet #acConsent');
    await p.check('#acConsent'); const back = nextLoad(p); await p.click('#acGoogle');
    await p.waitForURL(/supabase\.co/, { timeout: 5000 }).catch(() => {});
    const leftFor = await p.evaluate(() => location.href).catch(() => '');
    await back; await p.waitForURL(/editor\.test/, { timeout: 8000 }).catch(() => {}); await p.waitForSelector('.mhead h1', { timeout: 10000 }).catch(() => {}); await settle(p, 900);
    const ret = await p.evaluate(() => ({ was: localStorage.getItem('chk-return'), hash: location.hash, toast: document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent }));
    ok(`Google, ${w} px: with the tick, the button leaves for Google with the first step as the way back (porta-return = #guide)`, /provider=google/.test(leftFor) && calls.includes('google google') && ret.was === '#guide', `${leftFor.slice(0, 60)} / ${ret.was}`);
    ok(`Google, ${w} px: back from Google, the first step with the toast; the house made once with the answers and the consent`, ret.hash === '#guide' && ret.toast === 'Your guide is saved to your account.' && Object.keys(rows).length === 1 && Object.values(rows)[0].answers.consent === true && Object.values(rows)[0].answers.listingUrl === 'https://www.airbnb.com/rooms/12345678', JSON.stringify(ret));
    ok(`Google, ${w} px: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // ---- No listing link: the sheet at once over the first page; closing it leaves the page; signed in, step by step ----
  for (const lang of ['en', 'fr', 'ca']) for (const [w, h] of [[360, 780], [1280, 860]]) {
    const tag = `${lang}, ${w} px`, { ctx, p, errors, rows, calls } = await gateCtx(w, h, lang);
    await p.goto('http://editor.test/'); await p.waitForSelector('#acSteps', { timeout: 15000 }).catch(() => {}); await p.evaluate(() => document.fonts.ready); await settle(p, 400);
    await p.click('#acSteps'); await p.waitForSelector('#acct .ac-over .ac-sheet', { timeout: 3000 }).catch(() => {});
    const o = await p.evaluate(() => ({ over: !!document.querySelector('#acct:not(.only) > .ac-over .ac-sheet #acConsent'), page: !!document.querySelector('#acct .ac2 #acUrl'), hash: location.hash, lead: (document.querySelector('#acct .ac-over .lead') || {}).textContent }));
    ok(`no link, ${tag}: the sheet at once, over the first page (which stays under it), no step opened`, o.over && o.page && o.hash === '' && !(await p.$('.mhead')), JSON.stringify(o));
    if (lang === 'en') ok(`no link, ${tag}: its lead says why in one line`, o.lead === 'With no listing link there is nothing to show yet: create your free account, then fill in your guide step by step.', o.lead);
    const s = await sheetClear(p); ok(`no link, ${tag}: the sheet fits, nothing overlaps or is cut, no word broken, Google in it without scrolling`, !s.bad.length && s.mainIn, s.bad.join('; '));
    ok(`no link, ${tag}: counted in the maker's log`, cmpSame(await gateLog(p), ['steps']), JSON.stringify(await gateLog(p)));
    if (lang !== 'ca') await shotG(p, `6-no-link-${lang}-${w}`);
    await p.click('#acct .ac-over .ac-x'); await settle(p, 200);
    ok(`no link, ${tag}: closing it leaves the first page as it was`, !(await p.$('#acct .ac-over')) && !!(await p.$('#acct .ac2 #acUrl')) && (await p.evaluate(() => location.hash)) === '' && (await p.evaluate(() => getComputedStyle(document.getElementById('acct')).display)) !== 'none');
    if (lang === 'en') {
      const reloaded = nextLoad(p); await p.click('#acSteps'); await p.waitForSelector('#acct .ac-over #acConsent');
      await p.check('#acConsent'); await p.click('#acMail'); await p.fill('#acEmail', 'visitor@example.org'); await p.fill('#acPw', 'a-good-password'); await p.click('#acct .ac-over .go');
      await reloaded; await p.waitForSelector('.mhead h1', { timeout: 10000 }).catch(() => {}); await settle(p, 900);
      const a = await stored(p);
      ok(`no link, ${tag}: signed up, Load your listing, step by step, with the toast; one house`, (await p.evaluate(() => location.hash)) === '#listing' && a._skipStart === true && !(await p.$('#acct')) && Object.keys(rows).length === 1 && Object.values(rows)[0].answers.consent === true && /saved to your account/.test(await textNow(p, '#toast')), `${await p.evaluate(() => location.hash)} ${calls.join(', ')}`);
    }
    ok(`no link, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // ---- A device that started before (answers, no account): gated, its answers kept, and they go to the account ----
  { const old = { sid: 'old-device', A: { ...B.answers, listingUrl: 'https://www.airbnb.com/rooms/12345678', _draftAt: '2026-11-20T10:00:00.000Z', wifiName: 'Old device wifi', _savedAt: Date.now() - 864e5 } };
    delete old.A._acct;
    const { ctx, p, errors, rows } = await gateCtx(360, 780, 'en', JSON.stringify(old));
    await p.goto('http://editor.test/#known'); await p.waitForSelector('#yoursTx', { timeout: 15000 }).catch(() => {}); await settle(p, 1500);
    const g = { ...(await p.evaluate(() => ({ hash: location.hash, step: !!document.querySelector('.mhead'), first: !!document.getElementById('acUrl'), btn: !!document.querySelector('#yoursTx button[data-acctnow]') }))), house: await inPhone(p, d => ((d.querySelector('.pv-name h1') || {}).textContent || '').trim()) };
    ok('older device, no account: a step\'s address brings the house in the phone and "Save my guide", no step, no first page', g.hash === '#yours' && !g.step && !g.first && g.btn && !!g.house, JSON.stringify(g));
    ok('older device: its answers are kept on the device', (await stored(p)).wifiName === 'Old device wifi');
    const reloaded = nextLoad(p); await p.click('#yoursTx button[data-acctnow]'); await p.waitForSelector('#acct .ac-sheet #acConsent');
    await p.check('#acConsent'); await p.click('#acMail'); await p.fill('#acEmail', 'visitor@example.org'); await p.fill('#acPw', 'a-good-password'); await p.click('#acct .go');
    await reloaded; await p.waitForSelector('.mhead h1', { timeout: 10000 }).catch(() => {}); await settle(p, 900);
    const r = Object.values(rows);
    ok('older device: signed up, its answers are the account\'s house, on the first step', r.length === 1 && r[0].answers.wifiName === 'Old device wifi' && r[0].answers.consent === true && (await p.evaluate(() => location.hash)) === '#guide', JSON.stringify({ n: r.length, wifi: r[0] && r[0].answers.wifiName }));
    ok('older device: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  { const old = { sid: 'old-steps', A: { _skipStart: true, wifiName: 'Typed by hand', _savedAt: Date.now() - 864e5 } };   // step by step, no listing: no house to show
    const { ctx, p, errors } = await gateCtx(1280, 860, 'en', JSON.stringify(old));
    await p.goto('http://editor.test/#known'); await p.waitForSelector('#st_url', { timeout: 15000 }).catch(() => {}); await settle(p, 500);
    ok('older device with no house: a step\'s address brings the page that asks for the link, never a step or a blank page', (await p.evaluate(() => location.hash)) === '#start' && !(await p.$('.mhead')) && !!(await p.$('#st_url')) && (await stored(p)).wifiName === 'Typed by hand');
    await p.click('#skipStart'); await p.waitForSelector('#acct.only .ac-sheet #acConsent', { timeout: 3000 }).catch(() => {});
    ok('older device with no house: "Or fill it in step by step" asks for the account first, saying why', !!(await p.$('#acct.only #acConsent')) && /no listing link/.test(await textNow(p, '#acct .lead')));
    await p.click('#acct .ac-x'); await settle(p, 200);
    ok('older device with no house: closed, the same page', (await p.evaluate(() => location.hash)) === '#start' && !!(await p.$('#st_url')) && !(await p.$('#acct')));
    ok('older device with no house: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // ---- The sheet on a small phone (360 x 640): Google in the first screen, in the three languages ----
  for (const lang of ['en', 'fr', 'ca']) {
    const { ctx, p, errors } = await gateCtx(360, 640, lang);
    await paste(p); await p.click('#yoursTx button[data-acctnow]'); await p.waitForSelector('#acct .ac-sheet #acGoogle'); await settle(p, 300);
    const s = await sheetClear(p);
    ok(`360 x 640, ${lang}: the whole sheet on screen, Google in it without scrolling, nothing overlaps or is cut`, !s.bad.length && s.mainIn, `${s.bad.join('; ')} top ${s.top}, height ${s.height}`);
    if (lang !== 'ca') await shotG(p, `7-sheet-${lang}-360x640`);
    ok(`360 x 640, ${lang}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
}
  // ---- Cards after sign-up (Yohann, 30 Oct 2026): what the research found goes in the guide only if the host keeps it ----
  // The research's items carry Google's id when the worker's check found them (part 3d): the first has a photo on Google, the
  // second none (only a rating, which the card must not show then), the others no id. Their picture is asked live, once.
  const TODO_G = { ...AREA_TODO, items: AREA_TODO.items.map((it, i) => i < 2 ? { ...it, gid: 'g-res' + i } : it) };
  const CARD_PHOTO = photos[1] || photos[0] || '/api/photo?name=res-0', CARD = { 'g-res0': { ok: true, photo: CARD_PHOTO, photoBy: [{ name: 'Bea Test', uri: 'https://maps.google.com/maps/contrib/456' }], rating: 4.7, reviews: 321 }, 'g-res1': { ok: true, photo: null, photoBy: [], rating: 4.2, reviews: 50 } };
  const cardAnswer = (r, asked, wait = 900) => { const id = new URL(r.request().url()).searchParams.get('card'); asked.push(id); setTimeout(() => json(r, CARD[id] || { ok: false }).catch(() => {}), id === 'g-res0' ? wait : 0); };
async function gResearchDeck() {
  { const items = TODO_G.items, en = i => items[i].name.en, added = en(items.length - 1), G = { ...B, answers: { ...B.answers, radius: '1 hour', _researchJob: JOB_ID, swipes: {}, favDo: [{ p: added, c: '' }] } };   // 1 hour: every researched card within reach (the distance cut has its own check)
    const { ctx, p, errors } = await open(browser, G, 360, 780); let job = { status: 'running', result: null };
    const asked = [], saved = [];
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => json(r, [job]));
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), r => { if (r.request().method() === 'PATCH') saved.push(r.request().postData() || ''); return r.fallback(); });
    await ctx.route('**/api/places**', r => new URL(r.request().url()).searchParams.get('card') ? cardAnswer(r, asked) : json(r, new URL(r.request().url()).searchParams.get('probe') ? { ok: true, enabled: true } : { ok: true, lat: A0.lat, lng: A0.lng, places: [{ id: 'g-twin', name: en(0), rating: 4.6, reviews: 90, type: 'Castle', maps: 'https://maps.google.com/?q=1', lat: A0.lat, lng: A0.lng, km: 3, photo: null }, { id: 'g-other', name: 'Otro Lugar Test', rating: 4.5, reviews: 80, type: 'Park', maps: 'https://maps.google.com/?q=2', lat: A0.lat, lng: A0.lng, km: 4, photo: null }] }));
    await p.goto('http://editor.test/#send'); await ready(p);
    await p.waitForFunction(() => /looking for more places/.test((document.getElementById('rvMore') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
    ok('cards after sign-up: while the research runs, Review says so and Send stays open', /looking for more places/.test(await p.textContent('#rvMore')) && !!(await p.$('#send')));
    job = { status: 'running', result: { todo: TODO_G } };
    await p.waitForFunction(() => /more places to look at/.test((document.getElementById('rvMore') || {}).textContent || ''), null, { timeout: 9000 }).catch(() => {});
    const more = n => `${n} more places to look at`;
    ok('cards after sign-up: as soon as things to do are found, before the rest of the research, Review counts them, without a place the host already added', (await p.textContent('#rvMore')).includes(more(items.length - 1)), await p.textContent('#rvMore'));
    await p.screenshot({ path: join(SHOTS, 'cards-review-360.png') });
    await p.click('#rvMore a'); await p.waitForSelector('.sw-card', { timeout: 5000 }).catch(() => {});
    ok('cards after sign-up: the deck opens with the researched places', (await p.textContent('.sw-card h3').catch(() => '')) === en(0), await p.textContent('.sw-card h3').catch(() => ''));
    ok('cards after sign-up: a card without a Google rating shows no empty star', !/★ \?/.test(await p.textContent('.sw-card')));
    ok('cards after sign-up: "Google Maps" is written on a card with no rating', await p.isVisible('.sw-card .sw-on a:has-text("Google Maps")'));
    ok('cards after sign-up: while its picture is on its way, a researched card shows its kind\'s icon on the guide\'s colour, no letter and no rating', !!(await p.$('.sw-card .sw-kind .sw-ic[data-kind="castle"] svg')) && !(await p.$('.sw-card .sw-ph > span:not(.sw-ic):not(.sw-stamp)')) && !/★/.test(await p.textContent('.sw-card')));
    await p.waitForSelector('.sw-card .sw-ph[style*="background-image"]', { timeout: 4000 }).catch(() => {});
    { const t = (await p.textContent('.sw-card .sw-on').catch(() => '')).replace(/\s+/g, ' ');
      ok('cards after sign-up: a researched card with a Google id asks /api/places?card= once, for it and the next card, and shows the photo, its author, the rating and "Google Maps", under its own name',
        asked.join() === 'g-res0,g-res1' && (await p.getAttribute('.sw-card .sw-ph', 'style')).includes(CARD_PHOTO) && (await p.textContent('.sw-card .sw-by').catch(() => '')).replace(/\s+/g, ' ').trim() === 'Photo: Bea Test'
        && (await p.getAttribute('.sw-card .sw-by a', 'href').catch(() => '')) === 'https://maps.google.com/maps/contrib/456' && /★ 4\.7 \(321 reviews\)/.test(t) && await p.isVisible('.sw-card .sw-on a:has-text("Google Maps")') && (await p.textContent('.sw-card h3')) === en(0) && !(await p.$('.sw-card .sw-ic')), `${asked.join()} | ${t}`); }
    await p.screenshot({ path: join(SHOTS, 'cards-deck-360.png') });
    await p.click('[data-sw="yes"]'); await settle(p, 450);
    ok('cards after sign-up: a researched card with no photo on Google shows its kind\'s icon, no rating and no author (even with a rating from Google)', (await p.textContent('.sw-card h3')) === en(1) && !!(await p.$('.sw-card .sw-ic[data-kind="mountain"] svg')) && !/★/.test(await p.textContent('.sw-card')) && !(await p.$('.sw-card .sw-by')));
    ok('cards after sign-up: the icon card, nothing overlaps (the icon, the name, the rating line), no sideways scroll', await p.evaluate(() => { const r = s => { const e = document.querySelector('.sw-card ' + s); return e && e.getBoundingClientRect(); }, ic = r('.sw-ic'), on = r('.sw-on'), ph = r('.sw-ph');
      return !!ic && !!on && ic.bottom <= on.top && ic.top >= ph.top && on.bottom <= ph.bottom && document.documentElement.scrollWidth <= innerWidth; }));
    await p.screenshot({ path: join(SHOTS, 'cards-deck-icon-360.png') });
    { const A = await stored(p), x = (A.swipes || {})['r:' + plainKey(en(0))] || {}, all = JSON.stringify(A) + saved.join('');
      ok('cards after sign-up: a swipe on a researched card saves its own name, kind, link, position, distance and the id Google located it by, nothing else of Google\'s (no photo, rating, reviews or author), on the device or in the account',
        x.d === 'yes' && x.name === en(0) && Object.keys(x).every(k => ['id', 'd', 'cat', 'name', 'type', 'maps', 'lat', 'lng', 'km', 'c', 'gid'].includes(k)) && !/Bea Test|contrib\/456|photoBy/.test(all) && !/"rating":4\.7|"reviews":321/.test(all) && saved.length > 0, JSON.stringify(x)); }
    await p.click('[data-sw="no"]'); await settle(p, 450);
    const names = [], left = items.length - 3;
    while (names.length < left) { names.push(await p.textContent('.sw-card h3')); await p.click('[data-sw="no"]'); await settle(p, 450); }
    ok('cards after sign-up: the Google card the research also found shows once, the others follow', (await p.textContent('.sw-card h3').catch(() => '')) === 'Otro Lugar Test' && !names.includes(en(0)) && !names.includes(added), names.join(', '));
    ok('cards after sign-up: through the whole deck, each Google id was asked once, and a card with no id never', asked.join() === 'g-res0,g-res1', asked.join());
    { const picks = await p.textContent('.sw-picks').catch(() => '');
      ok('cards after sign-up: Your picks shows the researched pick by its own name, without Google\'s rating or author', picks.includes(en(0)) && !/★|4\.7|Bea Test/.test(picks), picks.replace(/\s+/g, ' ').slice(0, 120)); }
    await inPhone(p, d => { const b = d.querySelector('[data-pv="todo"]'); b && b.click(); return 1; }); await settle(p, 500);
    const phone = (await inPhone(p, d => d.body.textContent)) || '';
    ok('cards after sign-up: what the host keeps lands in the phone, what they skip does not', phone.includes(en(0)) && !phone.includes(en(1)), en(0));
    ok('cards after sign-up: the phone shows the researched pick without Google\'s rating, photo or author', !/★|4\.7|Bea Test/.test(phone) && !(await inPhone(p, `d => [...d.querySelectorAll('img')].some(i => i.src.includes(${JSON.stringify(CARD_PHOTO.split('?')[0])}))`)));
    ok('cards after sign-up: no "Host\u2019s pick" label in the phone', !/Host.s pick/.test(phone));
    await go(p, '#send'); await settle(p, 300);
    ok('cards after sign-up: all seen, Review says nothing more', !(await p.textContent('#rvMore')).trim(), await p.textContent('#rvMore'));
    ok('cards after sign-up: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // The same researched cards at 360 px in French: one with Google's photo, its author and rating, one with its kind's icon.
  { const items = TODO_G.items, G = { ...B, answers: { ...B.answers, radius: '1 hour', _researchJob: JOB_ID, swipes: {}, favDo: [] } };
    const { ctx, p, errors } = await open(browser, G, 360, 780), asked = [];
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => json(r, [{ status: 'done', result: { todo: TODO_G } }]));
    await ctx.route('**/api/places**', r => new URL(r.request().url()).searchParams.get('card') ? cardAnswer(r, asked, 0) : json(r, new URL(r.request().url()).searchParams.get('probe') ? { ok: true, enabled: true } : { ok: true, lat: A0.lat, lng: A0.lng, places: [] }));
    await p.goto('http://editor.test/?lang=fr#nearby'); await ready(p);
    await p.waitForSelector('.sw-card .sw-ph[style*="background-image"]', { timeout: 8000 }).catch(() => {});
    const clear = () => p.evaluate(() => { const card = document.querySelector('.sw-card'); if (!card) return 'no card';
      const words = [...card.querySelectorAll('.sw-on h3, .sw-on small, .sw-on p, .sw-ic')].map(e => e.getBoundingClientRect()), hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1;
      const wide = [...card.querySelectorAll('.sw-on h3, .sw-on small, .sw-on p')].filter(e => e.scrollWidth > e.clientWidth + 1).length;
      return words.some((a, i) => words.slice(i + 1).some(b => hit(a, b))) ? 'overlap' : wide ? 'a word wider than its line' : document.documentElement.scrollWidth > innerWidth ? 'sideways scroll' : ''; });
    const t1 = (await p.textContent('.sw-card .sw-by').catch(() => '')).trim(), c1 = await clear();
    ok('researched cards, 360 px in French: the photo card says "Photo : Bea Test", touching nothing', (await p.textContent('.sw-card h3').catch(() => '')) === (items[0].name.fr || items[0].name.en) && /^Photo\s:\s*Bea Test$/.test(t1) && !c1, `${t1} ${c1}`);
    await p.locator('.sw-card').scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SHOTS, 'cards-photo-fr-360.png') });
    await p.click('[data-sw="no"]'); await settle(p, 450);
    const c2 = await clear();
    ok('researched cards, 360 px in French: the icon card, touching nothing', !!(await p.$('.sw-card .sw-ic svg')) && !c2, c2);
    await p.locator('.sw-card').scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SHOTS, 'cards-icon-fr-360.png') });
    ok('researched cards in French: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // A host working in Catalan (21 Nov 2026): the research writes in English only, so a researched card says its kind by the
  // guide's own list (kinds.json) with its town, its distance with a comma; Google's cards are asked in Catalan, their
  // rating and count written as Catalan writes numbers; the wait's words come late and say nothing of "best-rated".
  { const items = TODO_G.items.map((it, i) => ({ ...it, name: { en: it.name.en }, type: { en: it.type.en }, description: { en: (it.description || {}).en || '' }, ...(i === 0 ? { km_from_house: 7.4, town: 'Querol' } : {}) }));
    const G = { ...B, answers: { ...B.answers, radius: '1 hour', _researchJob: JOB_ID, swipes: {}, favDo: [] } };
    const { ctx, p, errors } = await open(browser, G, 360, 780), asked = [], langs = []; let hold = true;
    let job = { status: 'running', result: { todo: { ...TODO_G, items } } };
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => json(r, [job]));
    await ctx.route('**/api/places**', async r => { const q = new URL(r.request().url()).searchParams; if (q.get('card')) return cardAnswer(r, asked, 0); if (q.get('probe')) return json(r, { ok: true, enabled: true });
      langs.push(q.get('lang')); while (hold) await new Promise(x => setTimeout(x, 100));
      return json(r, { ok: true, lat: A0.lat, lng: A0.lng, places: [{ id: 'g-ca', name: 'Lloc de Prova', rating: 4.6, reviews: 1204, type: 'Parc', maps: 'https://maps.google.com/?q=3', lat: A0.lat, lng: A0.lng, km: 3.25, photo: null }] }); });
    await p.goto('http://editor.test/?lang=ca#nearby'); await ready(p); await p.waitForSelector('.sw-wait', { timeout: 8000 }).catch(() => {});
    const wait = await p.evaluate(() => { const e = document.querySelector('.sw-wait'); return e ? { words: e.textContent.trim(), delay: getComputedStyle(e).animationDelay } : null; });
    ok('deck in Catalan: the wait says "Buscant llocs a prop teu…", shown only after 0.7 s, nothing of "best-rated"', !!wait && wait.words === 'Buscant llocs a prop teu…' && wait.delay === '0.7s' && !/best-rated|valorats/.test(HTML), JSON.stringify(wait));
    hold = false; await p.waitForSelector('.sw-card', { timeout: 8000 }).catch(() => {}); await settle(p, 300);
    const line = () => p.textContent('.sw-card .sw-on small').catch(() => '');
    ok('deck in Catalan: a researched card says its kind in Catalan with its town, the distance with a comma', (await line()) === 'Castell, Querol · 7,4 km', await line());
    ok('deck in Catalan: Google\'s cards are asked in the maker\'s language', langs.join() === 'ca', langs.join());
    await p.locator('.sw-card').scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SHOTS, 'cards-ca-360.png') });
    // Its words in Catalan come from the research a little later (one translation, worker/card-words.mjs): the card in hand
    // takes them in place, its name and its buttons where they were.
    { const at = () => p.evaluate(() => { const r = s => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().top) : -1; }; return [r('.sw-card'), r('.sw-btns')].join(); }), before = await at(), DESC = 'Les ruïnes d’un castell del segle X.', NAME_CA = 'Castell de Querol, ruïnes medievals';
      const pid = await p.getAttribute('.sw-card', 'data-pid');
      job = { status: 'running', result: { todo: { ...TODO_G, items: items.map((it, i) => i ? it : { ...it, name: { ...it.name, ca: NAME_CA }, type: { ...it.type, ca: 'Ruïnes de castell, Querol' }, description: { ...it.description, ca: DESC } }) } } };
      await p.waitForFunction(d => ((document.querySelector('.sw-card .sw-sum') || {}).textContent || '') === d, DESC, { timeout: 12000 }).catch(() => {});
      ok('deck in Catalan: the words the research translated come into the card in hand (its name, its description, its kind in words), the same card, nothing moved',
        (await p.textContent('.sw-card .sw-sum').catch(() => '')) === DESC && (await line()) === 'Ruïnes de castell, Querol · 7,4 km' && (await p.textContent('.sw-card h3')) === NAME_CA && (await p.getAttribute('.sw-card', 'data-pid')) === pid && pid === 'r:' + plainKey(items[0].name.en) && (await at()) === before, `${await line()} | ${await p.textContent('.sw-card .sw-sum').catch(() => '')} | ${before} -> ${await at()}`);
      await p.locator('.sw-card').scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SHOTS, 'cards-ca-words-360.png') }); }
    for (let i = 0; i < items.length; i++) { await p.click('[data-sw="' + (i ? 'no' : 'yes') + '"]'); await settle(p, 450); }
    // The name the host reads is Catalan; the place is still known by the research's own English name (the card's id, the
    // swipe's saved name), so its decision holds and the build finds it.
    { const A = await stored(p), x = (A.swipes || {})['r:' + plainKey(items[0].name.en)] || {}, picks = (await p.textContent('.sw-picks').catch(() => '')) || '';
      ok('deck in Catalan: a kept place is shown by its Catalan name in "Els teus escollits", and saved by the research\'s own name', /Castell de Querol, ruïnes medievals/.test(picks) && !picks.includes(items[0].name.en) && x.d === 'yes' && x.name === items[0].name.en, `${picks.replace(/\s+/g, ' ').slice(0, 90)} | ${JSON.stringify(x).slice(0, 120)}`); }
    const g = (await p.textContent('.sw-card .sw-on').catch(() => '')).replace(/\s+/g, ' ');
    ok('deck in Catalan: Google\'s card, "★ 4,6 (1.204 ressenyes)" and "3,3 km"', (await p.textContent('.sw-card h3').catch(() => '')) === 'Lloc de Prova' && /★ 4,6 \(1\.204 ressenyes\)/.test(g) && /Parc · 3,3 km/.test(g), g.slice(0, 140));
    await inPhone(p, d => { const b = d.querySelector('[data-pv="todo"]'); b && b.click(); return 1; }); await settle(p, 500);
    const phone = ((await inPhone(p, d => d.body.textContent)) || '').replace(/\s+/g, ' ');
    ok('deck in Catalan: the phone shows the pick with its name and kind in Catalan and "7,4 km"', /Castell de Querol, ruïnes medievalsRuïnes de castell, Querol · 7,4 km/.test(phone.replace(/\s*(Ruïnes de castell)/, '$1')) && !phone.includes(items[0].name.en), phone.slice(-200));
    ok('deck in Catalan: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // One place is one card (Yohann's meeting with hosts, 27 Nov 2026: a museum "shown twice in the 'what to do'"). Google's
  // list names it in the host's language, the research in English: two names, one Google id. Invented data, in Spanish.
  // A: the research comes while Google's card of it is in hand. B: the host kept Google's card first. C: they skipped it.
  for (const how of ['A', 'B', 'C']) {
    const items = TODO_G.items.map(it => ({ ...it, name: { en: it.name.en }, type: { en: it.type.en }, description: { en: (it.description || {}).en || '' } }));   // items[0] has the id g-res0
    const G = { ...B, answers: { ...B.answers, radius: '1 hour', _researchJob: JOB_ID, swipes: {}, favDo: [] } }, tag = `one place, one card (${how})`;
    const { ctx, p, errors } = await open(browser, G, how === 'A' ? 1280 : 360, how === 'A' ? 860 : 780); let job = { status: 'running', result: null, created_at: new Date().toISOString() };
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => json(r, [job]));
    await ctx.route('**/api/places**', r => { const q = new URL(r.request().url()).searchParams; return q.get('card') ? cardAnswer(r, [], 0) : json(r, q.get('probe') ? { ok: true, enabled: true } : { ok: true, lat: A0.lat, lng: A0.lng,
      places: [{ id: 'g-res0', name: 'Museo del Violonchelista Inventado', rating: 4.6, reviews: 90, type: 'Museo', maps: 'https://maps.google.com/?q=8', lat: A0.lat, lng: A0.lng, km: 7, photo: null },
        { id: 'g-otro', name: 'Otro Lugar de Prueba', rating: 4.2, reviews: 30, type: 'Parque', maps: 'https://maps.google.com/?q=9', lat: A0.lat, lng: A0.lng, km: 4, photo: null }] }); });
    await p.goto('http://editor.test/?lang=es#nearby'); await ready(p); await p.waitForSelector('.sw-card', { timeout: 8000 }).catch(() => {});
    const first = await p.textContent('.sw-card h3').catch(() => '');
    if (how !== 'A') { await p.click(`[data-sw="${how === 'B' ? 'yes' : 'no'}"]`); await settle(p, 450); }
    job = { status: 'done', result: { todo: { ...TODO_G, items } }, created_at: job.created_at };
    await p.waitForFunction(n => new RegExp(' de ' + n + '(\\D|$)').test((document.querySelector('.sw-count') || {}).textContent || ''), items.length + 1, { timeout: 12000 }).catch(() => {});
    await settle(p, 300);
    const count = ((await p.textContent('.sw-count').catch(() => '')) || '').replace(/\s+/g, ' ');
    // Through the whole deck: every name shown from here on.
    const seen = [];
    for (let i = 0; i < items.length + 3; i++) { const h = await p.textContent('.sw-card h3', { timeout: 1500 }).catch(() => null); if (!h) break; seen.push(h); await p.click('[data-sw="no"]'); await settle(p, 420); }
    const all = how === 'A' ? seen : [first, ...seen], museum = all.filter(n => n === 'Museo del Violonchelista Inventado' || n === items[0].name.en);
    ok(`${tag}: Google's card came first, in the host's language`, first === 'Museo del Violonchelista Inventado', first);
    ok(`${tag}: the deck holds ${items.length + 1} places, the museum once (${how === 'A' ? 'the research\'s card took the place of Google\'s' : 'the research\'s card of it never comes'})`,
      new RegExp(' de ' + (items.length + 1) + '(\\D|$)').test(count) && museum.length === 1 && museum[0] === (how === 'A' ? items[0].name.en : 'Museo del Violonchelista Inventado') && new Set(all).size === all.length && all.length === items.length + 1, `${count} | ${all.join(', ')}`);
    if (how === 'B') { const picks = await p.$$eval('.sw-picks .sw-pick', xs => xs.map(x => x.querySelector('span').textContent.trim()));
      await inPhone(p, d => { const b = d.querySelector('[data-pv="todo"]'); b && b.click(); return 1; }); await settle(p, 500);
      const phone = ((await inPhone(p, d => d.body.textContent)) || ''), inPh = (phone.match(/Violonchelista|Querol Castle/g) || []).length;
      ok(`${tag}: kept once: one row in "Tus elegidos" and one in the phone`, picks.length === 1 && /Museo del Violonchelista Inventado/.test(picks[0]) && inPh === 1, `${picks.join(' | ')} / phone ${inPh}`); }
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  // The deck's end while the research is still running (Yohann, 25 Nov 2026): a waiting card, not an end card. No tick, the
  // maker's sign turning, more places on their way, the time left, and that the host can go on; the cards take its place by
  // themselves; the tick and "that is all" only when nothing more is coming. In Spanish, at both widths.
  for (const [w, h] of [[360, 780], [1280, 860]]) {
    const G = { ...B, answers: { ...B.answers, radius: '1 hour', _researchJob: JOB_ID, swipes: {}, favDo: [] } }, ago = sec => new Date(Date.now() - sec * 1000).toISOString();
    const { ctx, p, errors } = await open(browser, G, w, h), tag = `deck waiting, ${w} px in Spanish`; let job = { status: 'running', result: null, created_at: ago(70) };
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => json(r, [job]));
    await ctx.route('**/api/places**', r => { const q = new URL(r.request().url()).searchParams; return q.get('card') ? cardAnswer(r, [], 0) : json(r, q.get('probe') ? { ok: true, enabled: true } : { ok: true, lat: A0.lat, lng: A0.lng, places: [{ id: 'g-only', name: 'Lugar de Prueba', rating: 4.4, reviews: 60, type: 'Parque', maps: 'https://maps.google.com/?q=5', lat: A0.lat, lng: A0.lng, km: 3, photo: null }] }); });
    await p.goto('http://editor.test/?lang=es#nearby'); await ready(p); await p.waitForSelector('.sw-card', { timeout: 8000 }).catch(() => {});
    const top = s => p.evaluate(q => { const e = document.querySelector(q); return e ? Math.round(e.getBoundingClientRect().top + scrollY) : -1; }, s);
    const cardTop = await top('.sw-deck'), picksTop0 = await top('.pl-rows, .sw-picks, #swipe ~ *');
    await p.click('[data-sw="yes"]'); await p.waitForSelector('.sw-more', { timeout: 5000 }).catch(() => {}); await settle(p, 400);
    const at = () => p.evaluate(() => { const m = document.querySelector('.sw-more'); if (!m) return null; const sp = m.querySelector('.sw-endic .spin');
      return { tick: !!m.querySelector('.sw-endic svg'), sign: !!sp && getComputedStyle(sp).animationName !== 'none', title: (m.querySelector('b') || {}).textContent || '', left: (m.querySelector('.sw-left') || {}).textContent || '',
        words: m.textContent, role: m.getAttribute('role'), fits: m.scrollHeight <= m.clientHeight + 1 && [...m.children].every(c => c.scrollWidth <= m.clientWidth), wide: document.documentElement.scrollWidth - innerWidth }; });
    const a1 = await at();
    ok(`${tag}: no card left and the research still running: no tick, the maker's sign turning, "Llegan más sitios.", nothing of "Esto es todo"`, !!a1 && !a1.tick && a1.sign && a1.title === 'Llegan más sitios.' && !/Esto es todo/.test(a1.words) && a1.role === 'status', JSON.stringify(a1));
    ok(`${tag}: the time left from when the research began ("Quedan unos 3 min."), and that the host can go on`, !!a1 && a1.left === 'Quedan unos 3 min.' && /Puedes seguir con el paso siguiente: te esperarán aquí\./.test(a1.words), a1 && a1.left);
    ok(`${tag}: the waiting card takes the card's place, its words fit in it, no sideways scroll`, !!a1 && (await top('.sw-more')) === cardTop && a1.fits && a1.wide <= 0, `${cardTop} -> ${await top('.sw-more')} ${JSON.stringify(a1 && [a1.fits, a1.wide])}`);
    await p.locator('.sw-more').scrollIntoViewIfNeeded().catch(() => {}); await p.screenshot({ path: join(SHOTS, `deck-waiting-es-${w}.png`) });
    // The step's status meanwhile (1 Dec 2026): never "Hecho" while more places are on their way, and Review and send does
    // not list it as left to do.
    { const st = await p.evaluate(() => ({ pill: ((document.querySelector('.mhead .pill') || {}).textContent || '').trim(), rail: ((document.querySelector('.rail a.si[href="#nearby"] .sl') || {}).textContent || '').trim() }));
      ok(`${tag}: meanwhile the step reads "Buscando", never "Hecho", in its header${w > 900 ? ' and the list of steps' : ''}`, st.pill === 'Buscando' && (w < 900 || st.rail === 'Buscando'), JSON.stringify(st));
      await go(p, '#send'); await settle(p, 300);
      const rv = await p.$$eval('.rv-open:not(.rv-nn) a', as => as.map(a => a.getAttribute('href'))).catch(() => []);
      ok(`${tag}: Review and send does not list Attractions as left to do while it searches`, !rv.includes('#nearby'), rv.join(' '));
      await go(p, '#nearby'); await p.waitForSelector('.sw-more', { timeout: 5000 }).catch(() => {}); await settle(p, 300); }
    // Past its usual time: no number, and only the line changes (the sign is not drawn again).
    await p.evaluate(() => { document.querySelector('.sw-more .spin').dataset.same = '1'; }); job = { ...job, created_at: ago(300) };
    await p.waitForFunction(() => ((document.querySelector('.sw-more .sw-left') || {}).textContent || '') === 'Ya casi están.', null, { timeout: 12000 }).catch(() => {});
    const a2 = await at();
    ok(`${tag}: past its usual time the line says "Ya casi están." with no number, in place`, !!a2 && a2.left === 'Ya casi están.' && (await p.evaluate(() => (document.querySelector('.sw-more .spin') || { dataset: {} }).dataset.same)) === '1' && (await top('.sw-more')) === cardTop, a2 && a2.left);
    // The things to do come: the cards take the waiting card's place by themselves.
    job = { status: 'running', result: { todo: TODO_G }, created_at: job.created_at };
    await p.waitForSelector('.sw-card', { timeout: 12000 }).catch(() => {}); await settle(p, 300);
    ok(`${tag}: when the things to do come, the first card takes the waiting card's place by itself`, (await p.textContent('.sw-card h3').catch(() => '')) === TODO_G.items[0].name.en && !(await p.$('.sw-more')) && (await top('.sw-deck')) === cardTop, await p.textContent('.sw-card h3').catch(() => 'no card'));
    // Every card seen while the research goes on with the markets: nothing more comes for this step, so it is the end.
    for (let i = 0; i < TODO_G.items.length; i++) { await p.click('[data-sw="no"]'); await settle(p, 420); }
    const end = await p.evaluate(() => { const m = document.querySelector('.sw-end'); return m ? { more: m.classList.contains('sw-more'), tick: !!m.querySelector('.sw-endic svg'), words: m.textContent } : null; });
    ok(`${tag}: all seen and nothing more to come: the tick and "Esto es todo", no waiting`, !!end && !end.more && end.tick && /Esto es todo/.test(end.words) && /¿Falta alguno\?/.test(end.words), JSON.stringify(end));
    await p.locator('.sw-end').scrollIntoViewIfNeeded().catch(() => {}); await p.screenshot({ path: join(SHOTS, `deck-end-es-${w}.png`) });
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  // The research needs nothing from the host (12 Nov 2026): it searched a reach of its own, and Your area's distance acts on
  // what it found at once, with no new search. A researched card beyond the host's distance is not in the deck; widened in
  // Your area, it comes in. A card with no distance stays.
  { const noKm = { ...AREA_TODO.items[4] }; delete noKm.km_from_house;
    const items = [{ ...AREA_TODO.items[0], km_from_house: 7 }, { ...AREA_TODO.items[3], km_from_house: 41 }, noKm];
    const near = items[0].name.en, far = items[1].name.en, none = items[2].name.en, G = { ...B, answers: { ...B.answers, radius: '15 min', _researchJob: JOB_ID, swipes: {}, favDo: [] } };
    const { ctx, p, errors } = await open(browser, G, 360, 780), asked = [], queued = [];
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => { if (r.request().method() === 'POST') queued.push(r.request().postData()); return json(r, [{ status: 'done', result: { todo: { ...AREA_TODO, items } } }]); });
    await ctx.route('**/api/places**', r => { const q = new URL(r.request().url()).searchParams; if (!q.get('probe') && !q.get('card')) asked.push(q.get('radius')); return json(r, q.get('probe') ? { ok: true, enabled: true } : q.get('card') ? { ok: false } : { ok: true, lat: A0.lat, lng: A0.lng, places: [] }); });
    await p.goto('http://editor.test/#nearby'); await ready(p);
    await p.waitForSelector('.sw-card', { timeout: 8000 }).catch(() => {});
    const deckNames = async () => { const out = []; for (let i = 0; i < 6; i++) { const h = await textNow(p, '.sw-card h3', null); if (!h) break; out.push(h); await p.click('[data-sw="no"]'); await settle(p, 450); } return out; };
    const n15 = await p.textContent('.sw-count').catch(() => '');
    const at15 = await deckNames();
    ok('Your area, 15 min: a researched card beyond the distance is not in the deck; one within it and one with no distance are', at15.includes(near) && at15.includes(none) && !at15.includes(far) && /of 2\b/.test(n15), `${at15.join(', ')} | ${n15}`);
    const before = asked.length;
    await go(p, '#area'); await p.click('[data-radio="radius"][value="45 min"]', { force: true }); await settle(p, 200);
    await go(p, '#nearby'); await p.waitForSelector('.sw-card', { timeout: 6000 }).catch(() => {});
    const top = await p.textContent('.sw-card h3').catch(() => '');
    ok('Your area, widened to 45 min: the farther card comes in at once, with nothing the host decided lost and no research asked again', top === far && Object.keys((await stored(p)).swipes || {}).length === 2 && !queued.length, `${top} | ${queued.length} research job(s) queued | Google's deck asked ${asked.length - before} more time(s), as before for a change of Your area`);
    await go(p, '#area'); await p.click('[data-radio="radius"][value="15 min"]', { force: true }); await settle(p, 200);
    await go(p, '#nearby'); await settle(p, 500);
    ok('Your area, back to 15 min: the farther card leaves the deck again', !/Poblet/.test(await p.textContent('#swipe').catch(() => '')) && (await textNow(p, '.sw-card h3')) !== far, (await p.textContent('#swipe').catch(() => '')).replace(/\s+/g, ' ').slice(0, 120));
    ok('Your area cut: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // The town from the research (12 Nov 2026): the municipality the house lies in (GeoNames), filled when the host and the
  // listing gave none, with the province as the region, marked where it came from (A._pre, About the place); a town
  // already given is left alone.
  for (const [given, w, h] of [['', 360, 780], ['', 1280, 860], ['Vilagran de Prova', 360, 780]]) {
    const G = { ...B, answers: { ...B.answers, town: given, region: '', _researchJob: JOB_ID, _seen: [], _done: {} } }, tag = `${w} px${given ? ', town given' : ''}`;
    const { ctx, p, errors } = await open(browser, G, w, h);
    let job = { status: 'running', result: null }, polled = 0;
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => { if (r.request().method() === 'GET') polled++; return json(r, [job]); });
    await p.goto('http://editor.test/#place'); await ready(p); await settle(p, 400);   // About the place: the town's field
    const req = () => p.evaluate(() => { const f = document.getElementById('f_town'), b = f && f.closest('.f') && f.closest('.f').querySelector('.req'); return b ? b.className : 'none'; });
    const was = await req();
    job = { status: 'running', result: { place: { town: 'Vilaprova del Test', province: 'Tarragona', source: 'geonames', fetched: '2026-11-10' } } };
    { const n = polled; await until(() => polled > n, 15000); }   // the builder looks at the research every 6 s (its look is not reachable from here): wait for that look
    await settle(p, 400);
    const A = await stored(p), town = await p.inputValue('#f_town').catch(() => ''), region = await p.inputValue('#f_region').catch(() => ''), hint = await p.evaluate(() => ['f_town', 'f_region'].map(id => { const f = document.getElementById(id); const x = f && f.closest('.f').querySelector('label .frm'); return x ? x.textContent : ''; }).join(' | '));
    if (!given) {
      ok(`town from the research, ${tag}: the empty town and region are filled with the municipality and its province, the needed mark clears, GeoNames named beside both labels and no hint under them`,
        town === 'Vilaprova del Test' && region === 'Tarragona' && A.town === 'Vilaprova del Test' && A.region === 'Tarragona' && (A._pre || {}).town === 'place' && /\bok\b/.test(await req()) && !/\bok\b/.test(was) && /GeoNames.*\|.*GeoNames/.test(hint) && !(await p.locator('.f:has(#f_town) .hint').count()), JSON.stringify({ town, region, was, now: await req(), hint }));
      const clear = await p.evaluate(() => { const t = document.getElementById('f_town'); if (!t) return false; const f = t.closest('.f'), els = [...f.children].map(e => e.getBoundingClientRect()).filter(r => r.height);
        const hit = els.some((a, i) => els.slice(i + 1).some(b => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1));
        return !hit && document.documentElement.scrollWidth <= innerWidth && [...f.querySelectorAll('.hint,label')].every(e => e.scrollWidth <= e.clientWidth + 1) && [...document.querySelectorAll('label .frm')].every(e => { const r = e.getBoundingClientRect(), l = e.closest('label').getBoundingClientRect(); return r.left >= l.left - 1 && r.right <= l.right + 1 && r.height < 30; }); });
      ok(`town from the research, ${tag}: its line and the field touch nothing, no sideways scroll`, clear);
      await p.locator('#f_town').scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SHOTS, `town-from-research-${w}.png`) });
      await p.fill('#f_town', 'Vilaprova'); await settle(p, 700);
      ok(`town from the research, ${tag}: once the host changes it, it is theirs (no mark)`, !((await stored(p))._pre || {}).town && (await stored(p)).town === 'Vilaprova');
    } else ok(`town from the research, ${tag}: a town already given is left alone, the region too`, town === given && A.town === given && !A.region && !(A._pre || {}).town && !/GeoNames/.test(hint), JSON.stringify({ town, region }));
    ok(`town from the research, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  // The new words of Your area, at both widths: whole, touching nothing.
  for (const [w, h] of [[1280, 860], [360, 780]]) {
    const { ctx, p, errors } = await open(browser, B, w, h);
    await p.goto('http://editor.test/#area'); await ready(p); await settle(p, 400);
    const lead = await p.textContent('.mhead p').catch(() => '');
    const c = await p.evaluate(() => { const hd = document.querySelector('.mhead'); if (!hd) return 'no head'; const els = [...hd.querySelectorAll('h1, p, .pill')].map(e => e.getBoundingClientRect()).filter(r => r.height);
      const hit = els.some((a, i) => els.slice(i + 1).some(b => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1));
      return hit ? 'overlap' : [...hd.querySelectorAll('h1, p')].some(e => e.scrollWidth > e.clientWidth + 1) ? 'a word wider than its line' : document.documentElement.scrollWidth > innerWidth ? 'sideways scroll' : ''; });
    ok(`Your area, ${w} px: the new words, whole, touching nothing`, lead.trim() === 'This steers what comes next: the places you swipe, and how far the markets and events in your guide reach.' && !c, `${lead} ${c}`);
    await p.screenshot({ path: join(SHOTS, `area-lead-${w}.png`) });
    ok(`Your area, ${w} px: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  // A researched card Google says is closed (12 Nov 2026): asked live with its photo (?card=), never kept. Permanently closed:
  // the line with "Google Maps", what to do instead, Recommend unavailable (a tap, a swipe or the arrow key keep nothing and
  // say why), Not for us the main button. Temporarily closed: only the line, and a yes keeps it, with nothing of Google's.
  for (const [w, h, lang] of [[360, 780, 'en'], [1280, 860, 'en'], [360, 780, 'fr']]) {
    const items = AREA_TODO.items.slice(0, 3).map((it, i) => i < 2 ? { ...it, gid: ['g-dk-perm', 'g-dk-temp'][i] } : it), en = i => items[i].name.en, tag = `${w} px${lang === 'en' ? '' : ' in French'}`;
    const G = { ...B, answers: { ...B.answers, radius: '1 hour', _researchJob: JOB_ID, swipes: {}, favDo: [] } };
    const { ctx, p, errors } = await open(browser, G, w, h), asked = [], opened = [];
    const LIVE = { 'g-dk-perm': { ok: true, photo: null, photoBy: [], rating: 4.4, reviews: 60, closed: 'permanent' }, 'g-dk-temp': { ok: true, photo: CARD_PHOTO, photoBy: [{ name: 'Bea Test', uri: 'https://maps.google.com/maps/contrib/456' }], rating: 4.5, reviews: 70, closed: 'temporary' } };
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => json(r, [{ status: 'done', result: { todo: { ...AREA_TODO, items } } }]));
    await ctx.route('**/api/places**', r => { const q = new URL(r.request().url()).searchParams; if (q.get('open')) { opened.push(q.get('open')); return json(r, { ok: false }); }
      if (q.get('card')) { asked.push(q.get('card')); return json(r, LIVE[q.get('card')] || { ok: false }); }
      return json(r, q.get('probe') ? { ok: true, enabled: true } : { ok: true, lat: A0.lat, lng: A0.lng, places: [] }); });
    await p.goto(`http://editor.test/${lang === 'en' ? '' : '?lang=' + lang}#nearby`); await ready(p);
    await p.waitForSelector('.sw-card .sw-closed', { timeout: 8000 }).catch(() => {}); await settle(p, 300);
    await p.locator('.sw-card').scrollIntoViewIfNeeded().catch(() => {});
    const c1 = await cardClear(p, '.sw-card');
    ok(`deck, ${tag}: a permanently closed card says so with "Google Maps" beside it, Recommend looks unavailable, Not for us is the main button, nothing touches`,
      !!(await p.$('.sw-card .sw-on .sw-closed.permanent')) && !!(await p.$('.sw-card .sw-on p a[translate="no"]:has-text("Google Maps")')) && !!(await p.$('.sw-card .sw-tx .sw-gone')) && !!(await p.$('.sw-btns.gone [data-sw="yes"][aria-disabled="true"]')) && !c1
      && (lang !== 'en' || /^Permanently closed$/.test((await p.textContent('.sw-card .sw-closed')).trim()) && /It cannot be added\. If you know it is open, add it yourself by its name\./.test(await p.textContent('.sw-card .sw-tx'))), c1);
    const deckShot = async name => { await p.evaluate(() => { const c = document.querySelector('.sw-count'); if (c) window.scrollBy(0, c.getBoundingClientRect().top - 12); }); await settle(p, 150); await p.screenshot({ path: join(SHOTS, name) }); };
    await deckShot(`closed-deck-permanent-${lang === 'en' ? '' : lang + '-'}${w}.png`);
    if (lang === 'en') {
      const kept = async () => Object.keys((await stored(p)).swipes || {});
      const tappable = await p.$eval('[data-sw="yes"]', b => getComputedStyle(b).pointerEvents !== 'none').catch(() => false);
      await p.click('[data-sw="yes"]', { force: true }); await settle(p, 500);   // aria-disabled: Playwright would wait for it, a finger does not
      const t1 = await p.textContent('#toast').catch(() => '');
      await p.focus('.sw-card'); await p.keyboard.press('ArrowRight'); await settle(p, 500);
      const box = await p.$eval('.sw-card .sw-ph', e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + 30]; });
      await p.mouse.move(box[0], box[1]); await p.mouse.down(); await p.mouse.move(box[0] + 60, box[1], { steps: 4 }); await p.mouse.move(box[0] + 160, box[1], { steps: 4 }); await p.mouse.up(); await settle(p, 600);
      const tf = await p.$eval('.sw-card', e => e.style.transform || '').catch(() => 'gone');
      ok(`deck, ${tag}: Recommend, the arrow key and a swipe to the right keep nothing: the card comes back, a toast says why`, tappable && t1 === OPEN_NO && (await p.textContent('.sw-card h3')) === en(0) && !(await kept()).length && (tf === '' || tf === 'none'), `${t1} | ${tf} | ${(await kept()).join()}`);
      await p.click('[data-sw="no"]'); await settle(p, 450);
      await p.waitForSelector('.sw-card .sw-ph[style*="background-image"]', { timeout: 4000 }).catch(() => {});
    } else { await p.click('[data-sw="no"]'); await settle(p, 450); await p.waitForSelector('.sw-card .sw-closed.temporary', { timeout: 4000 }).catch(() => {}); }
    await p.locator('.sw-card').scrollIntoViewIfNeeded().catch(() => {});
    const c2 = await cardClear(p, '.sw-card');
    ok(`deck, ${tag}: a temporarily closed card shows its line with "Google Maps" over its photo, Recommend as usual, nothing touches`,
      !!(await p.$('.sw-card .sw-on .sw-closed.temporary')) && !(await p.$('.sw-card .sw-gone')) && !(await p.$('.sw-btns.gone')) && !(await p.$('[data-sw="yes"][aria-disabled]')) && !c2 && (lang !== 'en' || (await p.textContent('.sw-card h3')) === en(1) && /Temporarily closed · ★ 4\.5 \(70 reviews\) · Google Maps/.test((await p.textContent('.sw-card .sw-on p')).replace(/\s+/g, ' '))), c2);
    await deckShot(`closed-deck-temporary-${lang === 'en' ? '' : lang + '-'}${w}.png`);
    if (lang === 'en') {
      await p.click('[data-sw="yes"]'); await settle(p, 500);
      const A = await stored(p), x = (A.swipes || {})['r:' + plainKey(en(1))] || {};
      ok(`deck, ${tag}: a temporarily closed card is kept, with nothing of Google's but its id (no status, no rating, no photo)`, x.d === 'yes' && Object.keys(x).every(k => ['id', 'd', 'cat', 'name', 'type', 'maps', 'lat', 'lng', 'km', 'c', 'gid'].includes(k)) && !/closed|temporar|permanent|Bea Test|"rating"/i.test(JSON.stringify(A.swipes)), JSON.stringify(x));
      ok(`deck, ${tag}: an open card (no id) has no line`, (await p.textContent('.sw-card h3')) === en(2) && !(await p.$('.sw-card .sw-closed')) && !(await p.$('.sw-btns.gone')));
      ok(`deck, ${tag}: the status came with the card's own ask, once per id, and ?open= was never asked`, asked.join() === 'g-dk-perm,g-dk-temp' && !opened.length, `${asked.join()} / ${opened.join()}`);
    }
    ok(`deck closed, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  // A house whose listing gave no position: the deck searches its town on Google, whose position may be kept 30 days only,
  // so it is saved with its date (pos), for the build to look for the town in GeoNames.
  { const ans = { ...B.answers }; delete ans.lat; delete ans.lng; delete ans.pos; delete ans._research; delete ans._researchJob;
    const { ctx, p, errors } = await open(browser, { ...B, answers: ans }, 1280, 860), q = [];
    await ctx.route('**/api/places**', r => { const u = new URL(r.request().url()).searchParams; if (!u.get('probe')) q.push(u.toString()); return json(r, u.get('probe') ? { ok: true, enabled: true } : { ok: true, lat: 41.5, lng: 1.7, places: [] }); });
    await p.goto('http://editor.test/#nearby'); await ready(p); await settle(p, 1500);
    const A = await stored(p), today = new Date().toISOString().slice(0, 10);
    ok('a house with no position from its listing: the deck searches the town and keeps Google\'s position with its date', q.some(x => /town=/.test(x) && !/lat=/.test(x)) && A.lat === 41.5 && A.lng === 1.7 && JSON.stringify(A.pos) === JSON.stringify({ from: 'google', at: today }), JSON.stringify({ lat: A.lat, pos: A.pos, q: q[0] }));
    ok('a house with no position from its listing: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}
  // ---- The deck holds still (fault 3 of the acceptance test, 12 Nov 2026): every card has one height, so the two buttons
  // never move under the hand, whatever the card holds (no words, one line, two lines cut after a whole word, Google's live
  // picture and author line coming late, a drag); the end of the deck takes the card's and the buttons' place. Cards the
  // research finds while the deck is open never replace the card in hand: they come right after it, the count's total grows
  // in place and its line says how many came for a few seconds, said once to a screen reader; decisions stay. ----
  const STEADY_LONG = 'A long beach of fine sand with shallow water for small children, a wooden boardwalk, two summer kiosks and a lifeguard from June to September.';
  const STEADY_G = [['gs-a', 'Platja Test', ''], ['gs-b', 'Cala Test', 'A quiet cove under the pines.'], ['gs-c', 'Platja Llarga Test', STEADY_LONG], ['gs-d', 'Ermita Test', ''], ['gs-e', 'Mirador Test', 'A view over the bay.']]
    .map(([id, name, summary], i) => ({ id, name, type: 'Beach', rating: 4.5, reviews: 100 + i, maps: 'https://maps.google.com/?q=' + id, lat: A0.lat, lng: A0.lng, km: 2 + i, photo: photos[i] || '/api/photo?name=' + id, photoBy: i === 0 ? [{ name: 'Ana Test', uri: 'https://maps.google.com/maps/contrib/123' }] : [], ...(summary ? { summary } : {}) }));
  // Where the deck's parts are on the page (not on the screen: the page may scroll).
  const steadyGeom = p => p.evaluate(() => { const q = s => document.querySelector(s), r = s => { const e = q(s); if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top + scrollY, bottom: b.bottom + scrollY, height: b.height }; };
    const tx = q('.sw-card .sw-tx'), sum = q('.sw-card .sw-tx .sw-sum');
    return { yes: r('[data-sw="yes"]'), no: r('[data-sw="no"]'), card: r('.sw-card'), ph: r('.sw-card .sw-ph'), row: r('.sw-count'), slot: r('.sw-slot'), picks: r('.sw-picks'), btns: r('.sw-btns'),
      tx: tx ? { height: tx.getBoundingClientRect().height, text: tx.textContent.trim() } : null, sum: sum ? { text: sum.textContent, full: sum.dataset.full || '', lines: Math.round(sum.getBoundingClientRect().height / parseFloat(getComputedStyle(sum).lineHeight)) } : null,
      name: (q('.sw-card h3') || {}).textContent || '', count: ((q('.sw-count') || {}).textContent || '').replace(/\s+/g, ' ').trim(), news: document.querySelectorAll('.sw-count .sw-new').length,
      kind: !!q('.sw-card .sw-kind'), by: !!q('.sw-card .sw-by'), photo: /background-image/.test((q('.sw-card .sw-ph') || { getAttribute: () => '' }).getAttribute('style') || '') }; });
  const near1 = (a, b) => a != null && b != null && Math.abs(a - b) <= 1;
  // A description cut after a whole word: what shows is the start of the full text up to a space, then "…"; never wider than two lines.
  const wholeWords = s => !!s && (s.text === s.full || (s.text.endsWith('…') && s.full.startsWith(s.text.slice(0, -1)) && /^[\s,;:.·]/.test(s.full.slice(s.text.length - 1)))) && s.lines <= 2;
async function gDeckSteady() {
  const one = async (w, h, lang) => {
    const tag = `${w} px${lang === 'en' ? '' : ' in French'}`, sfx = `${w}${lang === 'en' ? '' : '-' + lang}`;
    const items = AREA_TODO.items.map((it, i) => i === 0 ? { ...it, gid: 'gs-r0' } : it), en = i => lang === 'fr' ? items[i].name.fr || items[i].name.en : items[i].name.en;
    const G = { ...B, answers: { ...B.answers, radius: '1 hour', _researchJob: JOB_ID, swipes: {}, favDo: [] } };
    const { ctx, p, errors } = await open(browser, G, w, h); let job = { status: 'running', result: null }, letPhoto; const photoGo = new Promise(r => { letPhoto = r; });
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => json(r, [job]));
    await ctx.route('**/api/places**', r => { const q = new URL(r.request().url()).searchParams;
      if (q.get('card')) return photoGo.then(() => json(r, q.get('card') === 'gs-r0' ? { ok: true, photo: CARD_PHOTO, photoBy: [{ name: 'Bea Test', uri: 'https://maps.google.com/maps/contrib/456' }], rating: 4.7, reviews: 321 } : { ok: false }).catch(() => {}));
      return json(r, q.get('probe') ? { ok: true, enabled: true } : { ok: true, lat: A0.lat, lng: A0.lng, places: STEADY_G }); });
    await p.goto(`http://editor.test/${lang === 'en' ? '' : '?lang=' + lang}#nearby`); await ready(p);
    await p.waitForSelector('.sw-card', { timeout: 8000 }).catch(() => {}); await settle(p, 500);
    const shot = async name => { await p.evaluate(() => { const c = document.querySelector('.sw-count'); if (c) window.scrollBy(0, c.getBoundingClientRect().top - 12); });
      await p.evaluate(() => { const m = /url\(["']?([^"')]+)/.exec((document.querySelector('.sw-card .sw-ph') || { style: {} }).style.backgroundImage || ''); return m && new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = m[1]; setTimeout(r, 4000); }); });   // the photo drawn in the picture
      await settle(p, 150); await p.screenshot({ path: join(SHOTS, name) }); };
    const g0 = await steadyGeom(p), c0 = await cardClear(p, '.sw-card');
    ok(`deck holds still, ${tag}: a card with no words is all photo (no band under it), touching nothing`, g0.name === 'Platja Test' && !g0.tx && near1(g0.ph.bottom, g0.card.bottom) && !c0, `${g0.name} ${JSON.stringify(g0.tx)} ${c0}`);
    await shot(`deck-steady-no-words-${sfx}.png`);
    await p.click('[data-sw="yes"]'); await settle(p, 450);
    const g1 = await steadyGeom(p), c1 = await cardClear(p, '.sw-card');
    ok(`deck holds still, ${tag}: a card with one line of words, the photo shorter by the band, touching nothing`, g1.name === 'Cala Test' && !!g1.sum && g1.sum.lines === 1 && near1(g1.ph.bottom + g1.tx.height, g1.card.bottom) && !c1, `${g1.name} ${JSON.stringify(g1.sum)} ${c1}`);
    await shot(`deck-steady-one-line-${sfx}.png`);
    await p.click('[data-sw="no"]'); await settle(p, 450);
    const g2 = await steadyGeom(p), c2 = await cardClear(p, '.sw-card');
    ok(`deck holds still, ${tag}: a longer description shows two lines, cut after a whole word with "…", touching nothing`, g2.name === 'Platja Llarga Test' && g2.sum.lines === 2 && g2.sum.text.endsWith('…') && wholeWords(g2.sum) && !c2, `${JSON.stringify(g2.sum)} ${c2}`);
    await shot(`deck-steady-two-lines-${sfx}.png`);
    ok(`deck holds still, ${tag}: no words, one line, two lines: the card the same height, the two buttons at the same place`, near1(g0.card.height, g1.card.height) && near1(g1.card.height, g2.card.height) && near1(g0.yes.top, g1.yes.top) && near1(g1.yes.top, g2.yes.top) && near1(g0.no.top, g2.no.top),
      [g0, g1, g2].map(g => `card ${g.card.height.toFixed(1)} buttons ${g.yes.top.toFixed(1)}`).join(' / '));
    // The research's cards arrive while Google's third card is in hand.
    await p.evaluate(() => { window.__says = []; const s = document.getElementById('swSay'); if (s) new MutationObserver(() => { if (s.textContent.trim()) window.__says.push(s.textContent.trim()); }).observe(s, { childList: true, characterData: true, subtree: true }); });
    const before = g2.count, total0 = +(before.match(/(\d+)\s+(?:of|sur)\s+(\d+)/) || [])[2];
    job = { status: 'running', result: { todo: { ...AREA_TODO, items } } };
    await p.waitForSelector('.sw-count .sw-new', { timeout: 10000 }).catch(() => {}); await settle(p, 300);
    const g3 = await steadyGeom(p), n = items.length, total1 = +(g3.count.match(/(\d+)\s+(?:of|sur)\s+(\d+)/) || [])[2];
    const said = lang === 'fr' ? `${n} nouveaux lieux` : `${n} more places found`, A3 = (await stored(p)).swipes || {};
    ok(`deck holds still, ${tag}: when the research's cards arrive, the card in hand stays on top`, g3.name === 'Platja Llarga Test', g3.name);
    ok(`deck holds still, ${tag}: the count's total grows in place and its line says how many came, once`, total1 === total0 + n && g3.news === 1 && g3.count.includes(said) && /^3\s+(of|sur)\s/.test(g3.count), `${before} -> ${g3.count}`);
    ok(`deck holds still, ${tag}: decisions made before the arrival are kept`, (A3['gs-a'] || {}).d === 'yes' && (A3['gs-b'] || {}).d === 'no' && !A3['gs-c'], JSON.stringify(A3));
    ok(`deck holds still, ${tag}: the arrival moves nothing (the count's line keeps its height, the buttons their place), no toast says it again`, near1(g3.row.height, g2.row.height) && near1(g3.yes.top, g2.yes.top) && near1(g3.card.height, g2.card.height) && !/more places|nouveaux lieux|autres lieux/.test(await textNow(p, '#toast')), `row ${g2.row.height}->${g3.row.height}, buttons ${g2.yes.top}->${g3.yes.top}`);
    const rc = await rowClash(p, '.sw-count', ['.sw-new', '.sw-undo', ':scope > span > span']);
    ok(`deck holds still, ${tag}: the count's line with what came, touching nothing, on one line`, !rc.length && g3.row.height < 30, `${rc.join('; ')} ${g3.row.height}`);
    await shot(`deck-arrival-${sfx}.png`);
    // The next card is the research's (its live picture held back until the check lets it come).
    await p.click('[data-sw="no"]'); await settle(p, 450);
    const g4 = await steadyGeom(p);
    ok(`deck holds still, ${tag}: the next card is the research's first, its kind's icon while its picture is on its way, the buttons at the same place`, g4.name === en(0) && g4.kind && !g4.photo && near1(g4.yes.top, g2.yes.top) && near1(g4.card.height, g2.card.height) && wholeWords(g4.sum) && !(await cardClear(p, '.sw-card')), `${g4.name} kind ${g4.kind} buttons ${g4.yes.top}`);
    letPhoto(); await p.waitForSelector('.sw-card .sw-by', { timeout: 5000 }).catch(() => {}); await settle(p, 300);
    const g5 = await steadyGeom(p);
    ok(`deck holds still, ${tag}: its picture, rating and "Photo:" line come, and nothing moves`, g5.name === en(0) && g5.photo && g5.by && near1(g5.yes.top, g4.yes.top) && near1(g5.card.height, g4.card.height) && near1(g5.ph.height, g4.ph.height) && !(await cardClear(p, '.sw-card')), `photo ${g5.photo} by ${g5.by} buttons ${g4.yes.top}->${g5.yes.top}`);
    // A drag to the right recommends it; the next card's buttons in the same place.
    { const [x, y] = await p.$eval('.sw-card', e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + 60]; });
      await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(x + 160 * i / 8, y); await p.waitForTimeout(16); } await p.mouse.up(); await settle(p, 450); }
    const g6 = await steadyGeom(p), A6 = (await stored(p)).swipes || {};
    ok(`deck holds still, ${tag}: a drag to the right still recommends the card, the next comes up with the buttons at the same place`, (A6['r:' + plainKey(items[0].name.en)] || {}).d === 'yes' && g6.name === en(1) && near1(g6.yes.top, g2.yes.top), `${g6.name} ${Object.keys(A6).join()}`);
    // The line goes back to the plain count after a few seconds; the arrival was said once.
    await p.waitForFunction(() => !document.querySelector('.sw-count .sw-new'), null, { timeout: 9000 }).catch(() => {}); await settle(p, 200);
    const says = await p.evaluate(() => window.__says), live = await p.getAttribute('#swSay', 'aria-live').catch(() => '');
    const g7 = await steadyGeom(p);
    ok(`deck holds still, ${tag}: after a few seconds the line is the plain count again, at the same height`, /(2 recommended|2 recommandés)/.test(g7.count) && near1(g7.row.height, g2.row.height) && near1(g7.yes.top, g2.yes.top), g7.count);
    ok(`deck holds still, ${tag}: the arrival is said once to a screen reader, politely`, live === 'polite' && says.length === 1 && says[0].startsWith(lang === 'fr' ? `${n} nouveaux lieux près de chez vous` : `${n} more places found near you`), `${live} ${JSON.stringify(says)}`);
    // To the end: the end of the deck takes the card's and the buttons' place, so nothing under it moves; Undo brings the card back where it was.
    let last = null;
    for (let k = 0; k < 20 && await p.$('.sw-card'); k++) { last = await steadyGeom(p); await p.click('[data-sw="no"]'); await settle(p, 450); }
    const g8 = await steadyGeom(p);
    ok(`deck holds still, ${tag}: at the end, "That's all" takes the card's and the buttons' place: nothing under it moves`, !!g8.slot && !!last && near1(g8.slot.top, last.card.top) && near1(g8.slot.bottom, last.btns.bottom) && near1(g8.picks.top, last.picks.top) && !(await rowClash(p, '.sw-slot', ['b', 'span'])).length,
      g8.slot && last ? `end ${g8.slot.top.toFixed(1)}-${g8.slot.bottom.toFixed(1)}, card and buttons ${last.card.top.toFixed(1)}-${last.btns.bottom.toFixed(1)}, picks ${last.picks.top.toFixed(1)}->${g8.picks.top.toFixed(1)}` : 'no end');
    await shot(`deck-end-${sfx}.png`);
    await p.click('[data-swlast]'); await settle(p, 300);
    const g9 = await steadyGeom(p);
    ok(`deck holds still, ${tag}: Undo brings the last card back, the buttons where they were`, !!g9.yes && near1(g9.yes.top, g2.yes.top) && near1(g9.picks.top, g8.picks.top), g9.yes ? `${g9.yes.top}` : 'no card');
    ok(`deck holds still, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  };
  // A deck already finished when the research's cards come: they open it again, the line says how many came.
  const finished = async () => {
    const G = { ...B, answers: { ...B.answers, radius: '1 hour', _researchJob: JOB_ID, swipes: {}, favDo: [] } };
    const { ctx, p, errors } = await open(browser, G, 360, 780); let job = { status: 'running', result: null };
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => json(r, [job]));
    await ctx.route('**/api/places**', r => { const q = new URL(r.request().url()).searchParams; return json(r, q.get('card') ? { ok: false } : q.get('probe') ? { ok: true, enabled: true } : { ok: true, lat: A0.lat, lng: A0.lng, places: STEADY_G.slice(0, 1) }); });
    await p.goto('http://editor.test/#nearby'); await ready(p); await p.waitForSelector('.sw-card', { timeout: 8000 }).catch(() => {}); await settle(p, 300);
    await p.click('[data-sw="no"]'); await settle(p, 1200);
    const end = !!(await p.$('.sw-end')) && !(await p.$('.sw-card'));
    job = { status: 'done', result: { todo: AREA_TODO } };
    await p.waitForSelector('.sw-card', { timeout: 10000 }).catch(() => {}); await settle(p, 300);
    const g = await steadyGeom(p);
    ok('deck holds still, finished deck: the research\'s cards open it again, first card the research\'s, the line says how many came', end && g.name === AREA_TODO.items[0].name.en && g.news === 1 && g.count.includes(`${AREA_TODO.items.length} more places found`) && /^2 of 6\b/.test(g.count), `${end} ${g.name} | ${g.count}`);
    ok('deck holds still, finished deck: no page errors', !errors.length, errors.join(' | '));
    await ctx.close();
  };
  await Promise.all([one(1280, 860, 'en'), one(360, 780, 'en'), one(1280, 860, 'fr'), one(360, 780, 'fr'), finished()]);
}
  // ---- The build screen (Yohann, 12 Nov 2026): a line under the bar that changes and says what goes into this guide; the
  // time left true for the languages chosen; when it is ready, the places the research found first, then the guide ----
  // Anything in the dark card that its lit doorway (.bhero::before) touches, and the doorway's own box.
  const heroClear = p => p.evaluate(() => {
    const h = document.querySelector('.bhero'); if (!h) return ['no card'];
    const s = getComputedStyle(h, '::before'), hb = h.getBoundingClientRect(), w = parseFloat(s.width), ht = parseFloat(s.height);
    const x1 = hb.right - parseFloat(s.right) - w, y1 = hb.bottom - parseFloat(s.bottom) - ht;
    const hit = r => r.width > 0 && r.left < x1 + w - 1 && r.right > x1 + 1 && r.top < y1 + ht - 1 && r.bottom > y1 + 1;
    return [...h.querySelectorAll('h1, p, li, small, a, button, .cm-prog')].filter(el => getComputedStyle(el).visibility !== 'hidden' && !el.closest('.sr') && !el.classList.contains('sr')).filter(el => {
      if (el.matches('a, button, .cm-prog')) return hit(el.getBoundingClientRect());
      const rg = document.createRange(); rg.selectNodeContents(el); return [...rg.getClientRects()].some(hit); }).map(el => el.tagName + '.' + (el.className || '') + ' ' + el.textContent.trim().slice(0, 30));
  });
  const wide = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const now = new Date().toISOString(), SIX = ['en', 'es', 'fr', 'ca', 'de', 'nl'];
  const building = (langs, msg = 'Translating') => ({ ...B, status: 'generating', message: msg, slug: 'test-build', answers: { ...B.answers, slug: 'test-build', languages: langs, sourceLang: 'en', _sentAt: now } });
async function gBuildReady() {
  for (const [w, h] of [[360, 780], [1280, 860]]) for (const lang of ['en', 'fr']) {
    const { ctx, p, errors } = await open(browser, building(SIX), w, h, { 'porta-lang-v1': lang }), tag = `build screen, ${w} px, ${lang}`;
    await p.goto('http://editor.test/#building'); await p.waitForSelector('#bstate .btick', { timeout: 15000 }).catch(() => {}); await settle(p, 1200);
    const at = () => p.evaluate(() => { const t = document.querySelector('#bstate .btick'), c = document.querySelector('#bstate .bclose'); return { line: ((t && t.querySelector('.on')) || {}).textContent || '', top: c ? Math.round(c.getBoundingClientRect().top) : -1, hidden: t && t.getAttribute('aria-hidden'), say: (document.getElementById('bsay') || {}).getAttribute ? document.getElementById('bsay').getAttribute('role') : '' }; });
    const a1 = await at(); await p.screenshot({ path: join(SHOTS, `build-line-a-${w}${lang === 'en' ? '' : '-' + lang}.png`) });
    // The line changes every 6.5 s: wait for the change itself (at most 9 s), then for its fade.
    await p.waitForFunction(old => ((document.querySelector('#bstate .btick .on') || {}).textContent || '') !== old, a1.line, { timeout: 9000 }).catch(() => {});
    await settle(p, 1200); const a2 = await at(); await p.screenshot({ path: join(SHOTS, `build-line-b-${w}${lang === 'en' ? '' : '-' + lang}.png`) });
    ok(`${tag}: a line under the bar says what goes into the guide, and changes`, !!a1.line.trim() && !!a2.line.trim() && a1.line !== a2.line, `${a1.line} / ${a2.line}`);
    ok(`${tag}: the line keeps its room (nothing under it moves), hidden from screen readers, the step read politely`, a1.top === a2.top && a1.hidden === 'true' && a1.say === 'status', JSON.stringify([a1.top, a2.top, a1.hidden, a1.say]));
    // Every line this guide can show, in its box: two lines at most, no word wider than the box.
    const bad = await p.evaluate(async () => { const t = document.querySelector('#bstate .btick'), sp = document.createElement('span'), out = [], lh = parseFloat(getComputedStyle(t).lineHeight);
      t.appendChild(sp);   // a third, invisible half of the line: what the screen shows stays as it is
      for (const x of window.__buildLines()) { sp.textContent = x; await new Promise(r => setTimeout(r, 0));
        if (sp.getBoundingClientRect().height > lh * 2 + 2 || sp.scrollWidth > t.clientWidth + 1) out.push(sp.textContent); }
      sp.remove(); return out; });
    const n = await p.evaluate(() => window.__buildLines().length);
    ok(`${tag}: each of the ${n} lines fits in two lines, no word cut`, n >= 12 && !bad.length, bad.join(' | '));
    const clear = await heroClear(p), x = await wide(p);
    ok(`${tag}: nothing touches the doorway, no sideways scroll, no page errors`, !clear.length && x <= 0 && !errors.length, [...clear, x > 0 ? x + ' px too wide' : '', ...errors].filter(Boolean).join(' | '));
    if (w === 1280) ok(`${tag}: the build's steps beside the bar, the languages step on`, /6/.test(await p.textContent('.bsteps li.now').catch(() => '')) && await p.isVisible('.bside'), await p.textContent('.bsteps li.now').catch(() => 'none'));
    await ctx.close(); }
  // The time left: translation takes about 2 minutes a language beyond the guide's own (measured 11 Nov 2026), and past its
  // usual time the screen never says a number it cannot keep.
  for (const [langs, want] of [[['en'], /about 2 min left/], [SIX, /about 10 min left/]]) {
    const { ctx, p, errors } = await open(browser, building(langs), 360, 780);
    await p.goto('http://editor.test/#building'); await p.waitForSelector('#bstate .cm-progt', { timeout: 15000 }).catch(() => {});
    const time = async ago => { await p.evaluate(s => { const j = window.__buildJob; j.phaseAt = Date.now() - s * 1000; j.startAt = j.phaseAt - 60000; j.shown = 0; }, ago); await settle(p, 1300); return p.textContent('#bstate .cm-progt'); };
    const t0 = await time(0), t1 = langs.length > 1 ? await time(700) : '', t2 = langs.length > 1 ? await time(1000) : '';
    if (langs.length > 1) { await time(700); await p.screenshot({ path: join(SHOTS, 'build-late-360.png') }); }
    ok(`build screen, time left with ${langs.length} language${langs.length > 1 ? 's' : ''}: ${want.source.replace('\\u00a0', ' ')} while translating`, want.test(t0), t0);
    if (langs.length > 1) ok('build screen, time left: past its usual time "almost there", then "taking longer than usual", never a number', /almost there/.test(t1) && /taking longer than usual/.test(t2) && !/min|minute/.test(t1 + t2), `${t1} / ${t2}`);
    ok(`build screen, time left with ${langs.length} language${langs.length > 1 ? 's' : ''}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  { const { ctx, p } = await open(browser, building(SIX), 1280, 860);
    await p.goto('http://editor.test/#building'); await p.waitForSelector('#bstate .cm-progt', { timeout: 15000 }).catch(() => {}); await settle(p, 1300);
    await p.screenshot({ path: join(SHOTS, 'build-translating-1280.png') }); await p.setViewportSize({ width: 360, height: 780 }); await settle(p, 300);
    await p.screenshot({ path: join(SHOTS, 'build-translating-360.png') });
    await p.evaluate(() => { const j = window.__buildJob; j.phaseAt = Date.now() - 700000; }); await p.setViewportSize({ width: 1280, height: 860 }); await settle(p, 1300);
    await p.screenshot({ path: join(SHOTS, 'build-late-1280.png') });
    await ctx.close(); }
  // Ready: the places the build found and the host has not looked at come first, on this screen; the kept ones are published
  // into the guide without the editor; then "Open my guide" is the main button. Nothing found: "Open my guide" at once.
  const FOUND = [{ id: 'rd-castle', name: { en: 'Ready Test Castle' }, type: { en: 'Castle' }, town: 'Testville', lat: A0.lat + 0.05, lng: A0.lng, km_from_house: 6, description: { en: 'A castle on a hill, with a short walk up and a view of the vineyards.' }, tags: ['kidsfun'], _google: 'On Google' },
    { id: 'rd-cave', name: { en: 'Ready Test Cellar' }, type: { en: 'Winery' }, town: 'Othertown', lat: A0.lat - 0.05, lng: A0.lng, km_from_house: 9, description: { en: 'A family wine cellar with visits and tastings.' } }];
  const readyCtx = async (w, h, found, watched) => {
    const built = { ...E, status: 'published', finished_at: now, draft: null, answers: { ...E.answers, slug: E.slug, _sentAt: now }, content: { ...E.content, files: { ...E.content.files, todo: { ...E.content.files.todo, items: (E.content.files.todo.items || []).filter(x => !String(x.id).startsWith('rd-')) } } } };
    const G = watched ? { ...built, status: 'generating', message: 'Saving the guide', content: null } : built, o = await open(browser, G, w, h); o.patches = []; let polled = false;
    await o.ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => json(r, /kind=eq.find-todo/.test(new URL(r.request().url()).search) && found.length ? [{ id: 'job-ready', status: 'done', message: found.length + ' things to do found', created_at: now, result: { items: found } }] : []));
    await o.ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), r => { const req = r.request(), q = new URL(req.url()).search;
      if (req.method() === 'PATCH') { const b = JSON.parse(req.postData() || '{}'); o.patches.push(b); if ('content' in b) { built.content = b.content; built.draft = null; return json(r, [{ status: built.status }]); } if (b.draft !== undefined) built.draft = b.draft; return r.fulfill({ status: 204, body: '' }); }
      if (/select=status/.test(q)) { polled = true; return json(r, [{ status: 'published', slug: built.slug, message: null, finished_at: now }]); }
      if (/select=id(%2C|,)answers/.test(q)) return json(r, [watched && !polled ? G : built]);
      return r.fallback(); });
    return o; };
  // The maker in Catalan on a guide written in English (21 Nov 2026): a found place reads in Catalan where it holds
  // Catalan, its distance with a comma; one that holds none says its kind by the guide's own list, its words as the guide's.
  { const CA = [{ ...FOUND[0], name: { en: 'Ready Test Castle', ca: 'Castell de Prova' }, type: { en: 'Castle, Testville', ca: 'Castell, Testville' }, km_from_house: 10.6, description: { en: FOUND[0].description.en, ca: 'Un castell dalt d’un turó, amb vistes a les vinyes.' } },
      { ...FOUND[1], icon: 'wine', km_from_house: 9 }];
    const { ctx, p, errors } = await readyCtx(360, 780, CA, false);
    await p.goto('http://editor.test/?lang=ca#building'); await p.waitForSelector('#bcards .cm-fcard', { timeout: 20000 }).catch(() => {}); await settle(p, 500);
    const c1 = (await p.textContent('#bcards .cm-fcard').catch(() => '')).replace(/\s+/g, ' ');
    ok('ready screen in Catalan, a guide written in English: the found place reads in Catalan, the town once, "a 10,6 km de la casa"', /Castell de Prova/.test(c1) && /Castell, Testville · a 10,6 km de la casa/.test(c1) && /Un castell dalt/.test(c1) && !/A castle on a hill|Testville · Testville|10\.6/.test(c1), c1.slice(0, 220));
    await p.screenshot({ path: join(SHOTS, 'ready-found-ca-360.png'), fullPage: true });
    await p.click('[data-rdskip]'); await settle(p, 800);
    const c2 = (await p.textContent('#bcards .cm-fcard').catch(() => '')).replace(/\s+/g, ' ');
    ok('ready screen in Catalan: a place that holds no Catalan says its kind in Catalan (the guide\'s list), its description as the guide holds it', /Celler · Othertown · a 9 km de la casa/.test(c2) && /A family wine cellar/.test(c2), c2.slice(0, 220));
    ok('ready screen in Catalan: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  for (const [w, h] of [[360, 780], [1280, 860]]) {
    { const { ctx, p, errors } = await readyCtx(w, h, [], false);
      await p.goto('http://editor.test/#building'); await p.waitForSelector('#bstate .go-next', { timeout: 15000 }).catch(() => {}); await settle(p, 600);
      ok(`ready screen, ${w} px, nothing found: "Open my guide" is the main button, no card`, /Open my guide/.test(await p.textContent('#bstate .go-next').catch(() => '')) && !(await p.isVisible('#bcards')));
      const clear = await heroClear(p); ok(`ready screen, ${w} px, nothing found: nothing touches the doorway, no sideways scroll, no page errors`, !clear.length && (await wide(p)) <= 0 && !errors.length, [...clear, ...errors].join(' | '));
      await p.screenshot({ path: join(SHOTS, `ready-none-${w}.png`), fullPage: true });
      await p.goto('http://editor.test/'); await ready(p);
      ok(`ready screen, ${w} px, nothing found: coming back opens the editor as before`, (await p.evaluate(() => location.hash)) !== '#building' && !!(await p.$('.edz')), await p.evaluate(() => location.hash));
      await ctx.close(); }
    const o = await readyCtx(w, h, FOUND, true), { ctx, p, errors } = o;
    await p.goto('http://editor.test/#building'); await p.waitForSelector('#bcards .cm-fcard', { timeout: 20000 }).catch(() => {}); await settle(p, 400);
    const card = await p.textContent('#bcards').catch(() => '');
    ok(`ready screen, ${w} px, 2 found while the host watched the build: the first card, "1 of 2", the question above it`, /Ready Test Castle/.test(card) && /1 of 2/.test(card) && /only those go in/.test(card) && !!(await p.$('[data-rdadd]')) && !!(await p.$('[data-rdskip]')), card.slice(0, 160));
    ok(`ready screen, ${w} px, 2 found: "Open my guide" is there but not the main button`, !(await p.$('#bstate .go-next')) && !!(await p.$('#bstate .bopen')));
    const clear = await heroClear(p); ok(`ready screen, ${w} px, 2 found: nothing touches the doorway, no sideways scroll`, !clear.length && (await wide(p)) <= 0, clear.join(' | '));
    await p.screenshot({ path: join(SHOTS, `ready-found-${w}.png`), fullPage: true });
    await p.click('[data-rdadd]'); await settle(p, 1500);
    ok(`ready screen, ${w} px: Keep shows the next card, "2 of 2", and saves the kept place in the draft`, /2 of 2/.test(await p.textContent('#bcards').catch(() => '')) && JSON.stringify(o.patches.map(b => b.draft)).includes('rd-castle'), o.patches.length + ' saves');
    if (w === 360) { await p.goto('http://editor.test/'); await p.waitForSelector('#bcards .cm-fcard', { timeout: 15000 }).catch(() => {});
      ok('ready screen: a host who leaves and comes back finds the card not looked at yet', (await p.evaluate(() => location.hash)) === '#building' && /Ready Test Cellar/.test(await p.textContent('#bcards').catch(() => '')) && /2 of 2/.test(await p.textContent('#bcards').catch(() => '')), await p.evaluate(() => location.hash)); }
    await p.click('[data-rdskip]'); await p.waitForSelector('#bstate .go-next', { timeout: 10000 }).catch(() => {}); await settle(p, 400);
    const pub = o.patches.find(b => 'content' in b), items = pub ? ((pub.content.files || {}).todo || {}).items || [] : [];
    ok(`ready screen, ${w} px: after the last card the kept place is published, the skipped one is not, the guide stays published`, !!pub && items.some(x => x.id === 'rd-castle') && !items.some(x => x.id === 'rd-cave') && pub.draft === null && !('status' in pub), pub ? Object.keys(pub).join(',') : 'no publish');
    ok(`ready screen, ${w} px: then "Open my guide" is the main button, with the place kept named`, /Open my guide/.test(await p.textContent('#bstate .go-next').catch(() => '')) && /Ready Test Castle is in your guide now/.test(await p.textContent('#bstate')) && !(await p.isVisible('#bcards')));
    ok(`ready screen, ${w} px: both cards are remembered as looked at`, (await p.evaluate(() => JSON.parse(localStorage.getItem('cmfind:job-ready') || '[]'))).sort().join() === 'rd-castle,rd-cave');
    const clear2 = await heroClear(p); ok(`ready screen, ${w} px, after the cards: nothing touches the doorway, no sideways scroll, no page errors`, !clear2.length && (await wide(p)) <= 0 && !errors.length, [...clear2, ...errors].join(' | '));
    await p.screenshot({ path: join(SHOTS, `ready-after-${w}.png`), fullPage: true });
    await ctx.close(); }
  // The ready screen's cards ask Google live whether a place is closed (?open=, 12 Nov 2026), once per id, never kept. Older
  // results' notes ("On Google", "Temporarily closed on Google") are never shown, and their "check" never goes in.
  const FOUND_CL = [{ id: 'rd-perm', gid: 'g-rd-perm', name: { en: 'Closed Test Mill' }, type: { en: 'Mill' }, town: 'Testville', lat: A0.lat + 0.03, lng: A0.lng, km_from_house: 4, description: { en: 'An old mill by the river, with a short walk along the water.' } },
    { id: 'rd-temp', gid: 'g-rd-temp', name: { en: 'Winter Test Beach Bar' }, type: { en: 'Beach' }, town: 'Testville', lat: A0.lat + 0.04, lng: A0.lng, km_from_house: 5, description: { en: 'A cove with a summer kiosk.' }, flags: ['check'], _google: 'Temporarily closed on Google (off-season?)', checked: '2026-10-01' },
    { id: 'rd-open', gid: 'g-rd-open', name: { en: 'Open Test Tower' }, type: { en: 'Tower' }, town: 'Othertown', lat: A0.lat - 0.04, lng: A0.lng, km_from_house: 7, description: { en: 'A watchtower with a view.' }, _google: 'On Google', checked: '2026-10-01' }];
  const itemIn = (patches, id) => { for (const b of patches.slice().reverse()) { const c = b.draft ? b.draft.content : b.content, it = c && (((c.files || {}).todo || {}).items || []).find(x => x.id === id); if (it) return it; } return null; };
  for (const [w, h, lang] of [[360, 780, 'en'], [1280, 860, 'en'], [360, 780, 'fr']]) {
    const tag = `${w} px${lang === 'en' ? '' : ' in French'}`, o = await readyCtx(w, h, FOUND_CL, true), { ctx, p, errors } = o, asked = [];
    await ctx.route('**/api/places**', r => new URL(r.request().url()).searchParams.get('open') ? openAnswer(r, asked) : json(r, { ok: false }));
    await p.goto(`http://editor.test/${lang === 'en' ? '' : '?lang=' + lang}#building`); await p.waitForSelector('#bcards .cm-fclosed', { timeout: 20000 }).catch(() => {}); await settle(p, 400);
    await p.locator('#bcards').scrollIntoViewIfNeeded().catch(() => {});
    const c1 = await cardClear(p, '#bcards .cm-fcard'), h1 = await heroClear(p);
    ok(`ready, closed, ${tag}: a permanently closed place says so with "Google Maps" beside it and what to do; Keep looks unavailable, Skip is the main button; nothing touches`,
      !!(await p.$('#bcards .cm-fclosed.permanent a[translate="no"]:has-text("Google Maps")')) && !!(await p.$('#bcards [data-rdadd][aria-disabled="true"]')) && !!(await p.$('#bcards [data-rdskip].primary')) && !c1 && !h1.length
      && (lang !== 'en' || /Permanently closed · Google Maps/.test((await p.textContent('#bcards .cm-fclosed')).replace(/\s+/g, ' ')) && /It cannot be added\. If you know it is open, add it yourself by its name\./.test(await p.textContent('#bcards'))), [c1, ...h1].join(' | '));
    await p.screenshot({ path: join(SHOTS, `closed-ready-permanent-${lang === 'en' ? '' : lang + '-'}${w}.png`) });
    if (lang === 'en') {
      const tappable = await p.$eval('[data-rdadd]', b => getComputedStyle(b).pointerEvents !== 'none').catch(() => false);
      await p.click('[data-rdadd]', { force: true }); await settle(p, 800);
      ok(`ready, closed, ${tag}: Keep on it adds nothing, says why, and the card stays`, tappable && (await p.textContent('#toast').catch(() => '')) === OPEN_NO && !JSON.stringify(o.patches).includes('rd-perm') && /1 of 3/.test(await p.textContent('#bcards')), await p.textContent('#toast').catch(() => ''));
    }
    await p.click('[data-rdskip]'); await p.waitForSelector('#bcards .cm-fclosed.temporary', { timeout: 5000 }).catch(() => {}); await settle(p, 300);
    const c2 = await cardClear(p, '#bcards .cm-fcard');
    ok(`ready, closed, ${tag}: a temporarily closed place shows only its line (no old note), Keep as usual; nothing touches`, !!(await p.$('#bcards .cm-fclosed.temporary a:has-text("Google Maps")')) && !(await p.$('#bcards [data-rdadd][aria-disabled]')) && !!(await p.$('#bcards [data-rdadd].primary')) && !/off-season|closed on Google/.test(await p.textContent('#bcards')) && !c2
      && (lang !== 'en' || /Temporarily closed · Google Maps/.test((await p.textContent('#bcards .cm-fclosed')).replace(/\s+/g, ' '))), c2);
    await p.screenshot({ path: join(SHOTS, `closed-ready-temporary-${lang === 'en' ? '' : lang + '-'}${w}.png`) });
    if (lang === 'en') {
      await p.click('[data-rdadd]'); await p.waitForSelector('#bcards h3:has-text("Open Test Tower")', { timeout: 6000 }).catch(() => {}); await settle(p, 1500);
      const t = itemIn(o.patches, 'rd-temp');
      ok(`ready, closed, ${tag}: the temporarily closed place is kept with no "check" of ours, no note and no date`, !!t && !(t.flags || []).includes('check') && !('_google' in t) && !('checked' in t) && t.gid === 'g-rd-temp', JSON.stringify(t));
      const c3 = await cardClear(p, '#bcards .cm-fcard');
      ok(`ready, closed, ${tag}: an open place has no line and no old "On Google" note`, !(await p.$('#bcards .cm-fclosed')) && !/On Google/.test(await p.textContent('#bcards')) && !!(await p.$('#bcards [data-rdadd].primary')) && !c3, c3);
      await p.screenshot({ path: join(SHOTS, `closed-ready-open-${w}.png`) });
      await p.click('[data-rdadd]'); await p.waitForSelector('#bstate .go-next', { timeout: 10000 }).catch(() => {}); await settle(p, 400);
      const pub = o.patches.find(b => 'content' in b), items = pub ? ((pub.content.files || {}).todo || {}).items || [] : [];
      ok(`ready, closed, ${tag}: published with the two kept, never the closed one`, items.some(x => x.id === 'rd-temp') && items.some(x => x.id === 'rd-open') && !items.some(x => x.id === 'rd-perm'), items.map(x => x.id).join());
      ok(`ready, closed, ${tag}: each id asked once, nothing of the answer kept on this device`, ['g-rd-perm', 'g-rd-temp', 'g-rd-open'].every(x => count(asked, x) === 1) && !/"closed":"(permanent|temporary)"/.test(await p.evaluate(() => JSON.stringify({ ...localStorage }))), asked.join());
    }
    ok(`ready, closed, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  // ---- Send: the guide is built from the account, so the copy to Netlify Forms can never stop it ----
  for (const [tag, down] of [['with a picture already in the account', false], ['with Netlify Forms failing', true]]) {
    const G = { ...B, slug: 'test-send', answers: { ...B.answers, slug: 'test-send', consent: true, _savedAt: Date.now(), _uploads: [{ kind: 'cover', path: B.id + '/host/abc.jpg', room: '', name: 'cover.jpg' }] } };
    const { ctx, p, errors } = await open(browser, G, 1280, 860); ctx.formsDown = down;
    let queued = 0; p.on('request', r => { if (r.method() === 'PATCH' && /"status":"queued"/.test(r.postData() || '')) queued++; });
    await p.goto('http://editor.test/#send'); await p.waitForSelector('#send', { timeout: 15000 }).catch(() => {}); await settle(p, 900);
    await p.click('#send'); await settle(p, 1500);
    ok(`Send ${tag}: the guide starts building`, queued === 1 && (await p.evaluate(() => location.hash)) === '#building', await textNow(p, '#sendState'));
    ok(`Send ${tag}: no button under the progress while it is being built`, !(await p.$('#bfoot a')) && !!(await p.$('#bfoot')), await p.$eval('#bfoot', e => e.innerText).catch(() => 'no #bfoot'));
    ok(`Send ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
}
async function gWebAddress() {
  // ---- The web address: is it free? A name that is taken moves by itself; an address the host typed stays theirs to change ----
  { const name = slugOf(A0.placeName), moved = `${name}-${slugOf(A0.town)}`, note = () => p.textContent('#slugNote').catch(() => '');
    const { ctx, p, errors, rows } = await visitor(360, 780, null, [name, 'casa-cogida']);
    await signUpNow(p); await go(p, '#send'); await settle(p, 700);
    ok('web address: a taken name moves to a free one by itself, no error, and says why', (await p.inputValue('#f_slug')) === moved && (await note()).includes(`${name} was taken, so we chose this one`) && !(await p.$('.slugopt')), await p.inputValue('#f_slug').catch(() => ''));
    ok('web address: it shows where guests really open it, the site and the name (no /g/ since 2 Dec 2026)', (await note()).includes(`editor.test/${moved}`) && !(await note()).includes('/g/'), await note());
    await p.fill('#f_slug', 'casa-cogida'); ok('web address: "Checking" while the database answers', /Checking/.test(await note()), await note());
    await settle(p, 700);
    const opts = await p.$$eval('.slugopt', els => els.map(e => e.textContent));
    ok('web address: a typed address that is taken says so, with three free ones to tap', /Already taken/.test(await note()) && opts.length === 3 && opts[0] === `casa-cogida-${slugOf(A0.town)}`, opts.join(', '));
    ok('web address: Review and send waits for a free address', /A free web address/.test(await p.textContent('.foot .todo').catch(() => '')));
    const wide = await p.evaluate(() => [...document.querySelectorAll('.slugopt, #slugNote p, .slugbox')].filter(e => e.getBoundingClientRect().right > innerWidth).length + Math.max(0, document.documentElement.scrollWidth - innerWidth));
    ok('web address, 360 px: the suggestions fit, no sideways scroll', !wide, wide + ' too wide');
    await p.locator('#slugNote').scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SHOTS, 'slug-taken-360.png') });
    await p.fill('#f_slug', 'casa-cogida-'); await settle(p, 100);
    ok('web address: a dash at the end still says so, no question to the database', /Cannot end with a dash/.test(await note()));
    await p.fill('#f_slug', 'casa-cogida'); await settle(p, 700); await p.click('.slugopt >> nth=1'); await settle(p, 150);
    ok('web address: tapping a suggestion uses it', (await p.inputValue('#f_slug')) === 'casa-cogida-3' && (await note()).includes('editor.test/casa-cogida-3') && !/A free web address/.test(await p.textContent('.foot .todo').catch(() => '')), await note());
    await go(p, '#guide'); await settle(p, 100);
    ok('web address: the same field in Name and languages', (await p.inputValue('#f_slug').catch(() => '')) === 'casa-cogida-3');
    await go(p, '#send'); await settle(p, 3000);
    const h = Object.values(rows)[0] || {};
    ok('web address: it goes to the account with the guide', h.slug === 'casa-cogida-3', h.slug);
    await p.fill('#f_slug', 'casa-cogida'); await settle(p, 700);
    const refused = await p.evaluate(() => window.__acctQueueBuild().then(() => 'queued', e => e.message));
    ok('web address: Publish refuses a taken one and says where to fix it; the guide keeps its address', /Choose one of the free ones above/.test(refused) && h.status === 'draft' && h.slug === 'casa-cogida-3', refused);
    await p.click('.slugopt >> nth=0'); await settle(p, 150);
    const sent = await p.evaluate(() => window.__acctQueueBuild().then(() => 'queued', e => e.message));
    ok('web address: with a free one, Publish goes on', sent === 'queued' && h.status === 'queued' && h.slug === `casa-cogida-${slugOf(A0.town)}`, `${sent}, ${h.slug}`);
    ok('web address: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  { const { ctx, p, errors, rows } = await visitor(360, 780);   // someone takes it between the check and the account
    await settle(p, 700);
    const first = (await stored(p)).slug; ctx.taken.add(first);
    await signUpNow(p); await settle(p, 5000);
    const h = Object.values(rows)[0] || {};
    ok('web address: taken a moment before the account, it still moves by itself', h.slug === `${first}-${slugOf(A0.town)}`, `${first} -> ${h.slug}`);
    ok('web address, the moment before: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  { const existing = { id: '00000000-0000-0000-0000-0000000072ee', answers: { placeName: 'My published house', _savedAt: 1 }, status: 'published', slug: 'my-house', origin: null, content: null, theme: null, draft: null };
    const { ctx, p, errors, rows } = await visitor(1280, 860, existing);
    await p.click('.loginTop'); await p.waitForSelector('#acct.only #acEmail', { timeout: 3000 }).catch(() => {});
    const reloaded = nextLoad(p); await p.fill('#acEmail', 'visitor@example.org'); await p.fill('#acPw', 'whatever'); await p.click('#acct .go');
    await reloaded; await settle(p, 2500);
    ok('Log in after building without an account: a new house with those answers, the account\'s own house untouched', Object.keys(rows).length === 2 && rows[existing.id].answers.placeName === 'My published house' && Object.values(rows).some(r => r.id !== existing.id && r.answers.listingUrl === 'https://www.airbnb.com/rooms/12345678'));
    ok('Log in after building: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // Back from Google, brand-new account: signed in, no gate, straight to "paste your link".
  { const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } }), rows = {}, uid = '00000000-0000-0000-0000-00000000600d';
    await ctx.route('**/*', route => { const req = route.request(), u = new URL(req.url());
      if (u.host === 'editor.test') return u.pathname.startsWith('/api/') ? json(route, { ok: false }) : route.fulfill({ status: 200, contentType: 'text/html', body: HTML });
      if (u.origin === SB && u.pathname.startsWith('/auth/v1/user')) return json(route, { id: uid, email: 'new@example.org', created_at: new Date().toISOString() });
      if (u.origin === SB && u.pathname.startsWith('/rest/v1/guides')) {
        if (req.method() === 'POST') { const r = { id: '00000000-0000-0000-0000-0000000060aa', owner: uid, answers: {}, status: 'draft', slug: null, origin: null, content: null, theme: null, draft: null }; rows[r.id] = r; return json(route, [r]); }
        if (/select=id(%2C|,)slug/.test(u.search)) return json(route, Object.values(rows).map(r => ({ id: r.id, slug: r.slug, status: r.status })));
        const id = (u.search.match(/id=eq\.([0-9a-f-]+)/) || [])[1]; return json(route, rows[id] ? [rows[id]] : []);
      }
      if (u.origin === SB) return json(route, u.pathname.startsWith('/auth/') ? {} : []);
      return route.continue(); });
    const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto('http://editor.test/#access_token=test-token&expires_in=3600&refresh_token=r1&token_type=bearer&provider_token=g1');
    await p.waitForSelector('#st_url', { timeout: 15000 }).catch(() => {});
    ok('back from Google (new account): signed in, on "paste your link"', !(await p.$('#acct')) && !!(await p.$('#st_url')), await p.evaluate(() => location.hash || '(no hash)'));
    ok('back from Google: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}
async function gHouses() {
  // Add a house from the Ca La Kimberly account: the same start as a new account.
  { const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } }), rows = { [E.id]: E };
    await ctx.addInitScript(g => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); localStorage.setItem('porta-auth-v1', JSON.stringify({ access_token: 't', refresh_token: 't', expires_at: Math.floor(Date.now() / 1000) + 86400, user: { id: g.owner } })); }, E);
    await ctx.route('**/*', route => { const req = route.request(), u = new URL(req.url());
      if (u.host === 'editor.test') return u.pathname.startsWith('/api/') ? json(route, { ok: false }) : route.fulfill({ status: 200, contentType: 'text/html', body: HTML });
      if (u.origin === SB && u.pathname.startsWith('/auth/v1/user')) return json(route, { id: E.owner });
      if (u.origin === SB && u.pathname.startsWith('/rest/v1/guides')) {
        if (req.method() === 'POST') { const r = { id: '00000000-0000-0000-0000-0000000000ad', owner: E.owner, answers: {}, status: 'draft', slug: null, origin: null, content: null, theme: null, draft: null }; rows[r.id] = r; return json(route, [r]); }
        if (req.method() !== 'GET') return json(route, []);
        if (/select=id(%2C|,)slug/.test(u.search)) return json(route, Object.values(rows).map(r => ({ id: r.id, slug: r.slug, status: r.status, origin: r.origin, name: ((r.content || {}).site || {}).name })));
        const id = (u.search.match(/id=eq\.([0-9a-f-]+)/) || [])[1]; return json(route, rows[id] ? [rows[id]] : []);
      }
      if (u.origin === SB) return json(route, u.pathname.startsWith('/auth/') ? {} : []);
      return route.continue(); });
    const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto('http://editor.test/'); await ready(p);
    await p.click('#acctbar .houses > summary'); await p.click('#acctbar [data-addhouse]').catch(() => {});
    await p.waitForSelector('#st_url', { timeout: 15000 }).catch(() => {});
    ok('Add a house (Ca La Kimberly account): the same "paste your link" start as a new account', !!(await p.$('#st_url')) && !(await p.$('.mhead')));
    const menu = await p.$eval('#acctbar .houses > summary', e => e.textContent.trim()).catch(() => '');
    ok('Add a house: the houses menu now shows the new house', !!menu && !/Ca La Kimberly/.test(menu), menu);
    ok('Add a house: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // Deleting: a published house (type its address), the open house (the next one opens), then the whole account.
  { const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } }), calls = [];
    const draft = n => ({ id: `00000000-0000-0000-0000-0000000000d${n}`, owner: E.owner, answers: { placeName: `Test house ${n}` }, status: 'draft', slug: null, origin: null, content: null, theme: null, draft: null });
    const rows = { [draft(1).id]: draft(1), [E.id]: E, [draft(2).id]: draft(2) };
    await ctx.addInitScript(g => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); localStorage.setItem('porta-auth-v1', JSON.stringify({ access_token: 't', refresh_token: 't', expires_at: Math.floor(Date.now() / 1000) + 86400, user: { id: g.owner, email: 'host@example.org' } })); }, E);
    await ctx.route('**/*', route => { const req = route.request(), u = new URL(req.url());
      if (u.host === 'editor.test') return u.pathname.startsWith('/api/') ? json(route, { ok: false }) : route.fulfill({ status: 200, contentType: 'text/html', body: HTML });
      if (u.origin === SB && u.pathname === '/rest/v1/rpc/delete_my_account') { calls.push('delete account'); for (const k of Object.keys(rows)) delete rows[k]; return route.fulfill({ status: 204, body: '' }); }
      if (u.origin === SB && u.pathname.startsWith('/auth/v1/user')) return json(route, { id: E.owner, email: 'host@example.org' });
      if (u.origin === SB && u.pathname.startsWith('/rest/v1/guides')) {
        const id = (u.search.match(/id=eq\.([0-9a-f-]+)/) || [])[1];
        if (req.method() === 'DELETE') { const r = rows[id]; delete rows[id]; calls.push('delete ' + id); return json(route, r ? [r] : []); }
        if (req.method() === 'POST') { const r = { ...draft(9), answers: {} }; rows[r.id] = r; return json(route, [r]); }
        if (req.method() !== 'GET') return json(route, []);
        if (/select=id(%2C|,)slug/.test(u.search)) return json(route, Object.values(rows).map(r => ({ id: r.id, slug: r.slug, status: r.status, origin: r.origin, name: ((r.content || {}).site || {}).name, place: r.answers && r.answers.placeName })));
        return json(route, rows[id] ? [rows[id]] : []);
      }
      if (u.origin === SB) return json(route, u.pathname.startsWith('/auth/') ? {} : []);
      return route.continue(); });
    const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    const menu = async () => { await p.click('#acctbar .houses > summary'); await settle(p, 150); };
    const current = () => p.$eval('#acctbar [data-house][aria-current=true]', e => e.dataset.house).catch(() => '');
    await p.goto('http://editor.test/'); await p.waitForSelector('#acctbar .houses', { timeout: 15000 }).catch(() => {});
    await menu();
    const rowsClash = await p.$$eval('#acctbar .hrow', rs => rs.filter(r => { const [a, b] = [...r.children].map(x => x.getBoundingClientRect()); return a.right > b.left + 1 || b.right > innerWidth; }).length);
    ok('houses menu, 360 px: each house has its delete button, nothing overlaps', (await p.$$('#acctbar .hdel')).length === 3 && !rowsClash && !!(await p.$('#acctbar [data-delacct]')));
    await p.screenshot({ path: join(SHOTS, 'delete-menu-360.png') });
    // The menu closes like any menu: Escape, or a click outside it.
    await p.keyboard.press('Escape'); await settle(p, 100);
    const escClosed = !(await p.$('#acctbar .houses[open]'));
    await menu(); await p.mouse.click(300, 600); await settle(p, 100);
    ok('houses menu: Escape closes it, and so does a click outside it', escClosed && !(await p.$('#acctbar .houses[open]')));
    await menu();
    // A published house: the box asks to type its web address.
    await p.click(`#acctbar [data-delhouse="${E.id}"]`); await p.waitForSelector('.acdel', { timeout: 3000 }).catch(() => {});
    const yes = () => p.$eval('.acdel [data-yes]', b => !b.disabled).catch(() => null);
    const offAtFirst = (await yes()) === false; await p.fill('#acdelIn', 'wrong'); const offWrong = (await yes()) === false;
    ok('delete a published house: "Delete" stays off until its web address is typed', offAtFirst && offWrong && /not found/.test(await p.textContent('.acdel').catch(() => '')));
    ok('delete box, 360 px: fits the screen, no sideways scroll', (await p.evaluate(() => { const b = document.querySelector('.acdel .box').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; })));
    await p.screenshot({ path: join(SHOTS, 'delete-published-360.png') });
    await p.fill('#acdelIn', E.slug); await p.click('.acdel [data-yes]'); await settle(p, 600);
    ok('delete a published house: deleted, gone from the menu, the open house stays', calls.includes('delete ' + E.id) && !rows[E.id] && (await current()) === draft(1).id && !(await p.$(`#acctbar [data-house="${E.id}"]`)), calls.join(', '));
    // Cancel keeps it.
    await menu(); await p.click(`#acctbar [data-delhouse="${draft(2).id}"]`); await p.click('.acdel [data-no]'); await settle(p, 200);
    ok('delete, then Cancel: nothing deleted', !!rows[draft(2).id] && !(await p.$('.acdel')));
    // The open house: deleted, the next house opens.
    const reloaded = nextLoad(p); await menu(); await p.click(`#acctbar [data-delhouse="${draft(1).id}"]`); await p.click('.acdel [data-yes]');
    await reloaded; await p.waitForSelector('#acctbar .houses', { timeout: 15000 }).catch(() => {}); await settle(p, 400);
    await menu();
    ok('delete the open house: the next house opens', !rows[draft(1).id] && (await current()) === draft(2).id, await current());
    // The account: type the email, then the sign-in page says it is deleted.
    await p.click('#acctbar [data-delacct]'); await p.waitForSelector('.acdel #acdelIn', { timeout: 3000 }).catch(() => {});
    const reloaded2 = nextLoad(p); await p.fill('#acdelIn', 'host@example.org'); await p.click('.acdel [data-yes]');
    await reloaded2; await p.waitForSelector('#acct .ac-card', { timeout: 15000 }).catch(() => {}); await settle(p, 300);
    const msg = await p.$eval('#acMsg', e => [e.textContent, e.className]).catch(() => ['', '']);
    ok('delete my account: done, signed out, the sign-in page says so', calls.includes('delete account') && /account is deleted/.test(msg[0]) && /ok/.test(msg[1]) && !(await p.evaluate(() => localStorage.getItem('porta-auth-v1'))), msg[0]);
    await p.screenshot({ path: join(SHOTS, 'delete-account-done-360.png') });
    ok('deleting: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}
async function gBuilder() {
  // ---- Nothing over a step's text after a chip is pressed, nor under the short message (Sunday walk, 22 Nov 2026: at 1024 px
  // a "Done" pill sat on the sentence at the end of Your area; the message now takes the step count's place in the bar) ----
  const covered = p => p.evaluate(() => {   // visible text covered by the message, or (at the end of the page) the foot by the bar; '' when clear
    const end = Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 2;
    const words = e => { const g = document.createRange(); g.selectNodeContents(e); return [...g.getClientRects()].filter(r => r.width > 0 && r.height > 0); };
    const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const toastEl = document.getElementById('toast'), tr = toastEl && !toastEl.hidden ? [toastEl.getBoundingClientRect()] : [];
    const bar = document.getElementById('navbar'), br = bar ? [bar.getBoundingClientRect()] : [];
    const out = [];
    for (const e of document.querySelectorAll('#main .col p, #main .col h1, #main .col .lab, #main .col label.chip span, #navbar .nb:not(.count)')) {
      if (getComputedStyle(e).visibility === 'hidden') continue;
      for (const r of words(e)) { if (tr.some(t => hit(t, r))) { out.push('message on: ' + e.textContent.trim().slice(0, 40)); break; } if (end && !bar.contains(e) && e.closest('.foot') && br.some(b => hit(b, r))) { out.push('bar on: ' + e.textContent.trim().slice(0, 40)); break; } }
    }
    return out.join(' | ');
  });
  for (const w of [1024, 1280]) { const { ctx, p, errors } = await open(browser, B, w, 700);
    await p.goto('http://editor.test/#look'); await ready(p); await go(p, '#look'); await settle(p, 300);
    // "Done, next" on The look says "Done" and opens Your area: the message shows there for a few seconds (the walk's case).
    const btn = await p.$('#navbar [data-donenext]'), bar0 = await barText(p);
    if (btn) { await btn.click(); await settle(p, 250); }
    const shown = await p.$eval('#toast', e => !e.hidden && e.textContent).catch(() => '');
    const dbg = shown === 'Done' && (await p.evaluate(() => location.hash)) === '#area' ? '' : `${bar0} / ${await p.evaluate(() => location.hash)} / ${await p.$eval('#toast', e => e.outerHTML).catch(e => e.message)}`;
    for (const at of ['top', 'end']) { if (at === 'end') { await p.evaluate(() => window.scrollTo(0, 1e6)); await settle(p, 100); }
      ok(`builder, ${w} px: the "Done" message sits in the bar, over nothing of the step (${at} of the page)`, shown === 'Done' && (await covered(p)) === '', `${shown} ${await covered(p)} ${dbg}`); }
    ok(`builder, ${w} px: the message takes the step count's place`, await p.$eval('#openSteps', e => getComputedStyle(e).visibility === 'hidden').catch(() => false));
    await p.screenshot({ path: join(SHOTS, `area-foot-${w}-message.png`) });
    await p.waitForFunction(() => document.getElementById('toast').hidden, null, { timeout: 8000 }).catch(() => {});
    ok(`builder, ${w} px: the count comes back after`, await p.$eval('#openSteps', e => getComputedStyle(e).visibility === 'visible').catch(() => false));
    // A chip pressed: nothing on the sentence at the step's end.
    await p.locator('label.chip:has([data-multi="interests"])').nth(1).click(); await settle(p, 400);
    await p.evaluate(() => window.scrollTo(0, 1e6)); await settle(p, 200);
    ok(`builder, ${w} px: Your area after a chip is pressed, nothing on the sentence at its end`, (await covered(p)) === '', await covered(p));
    await p.screenshot({ path: join(SHOTS, `area-foot-${w}.png`) });
    ok(`builder, ${w} px: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  // ---- Name and languages: only the host's own language is ticked for a new guide (Yohann, 1 Dec 2026: "Only the host's own"; 27 Nov), the maker's language;
  // the host adds the others; no Italian, no Portuguese; one always stays. Before 1 Dec 2026 the six were ticked (22 Nov 2026). ----
  // Hosts using the maker in Catalan (1024 px), English, Spanish (1280 px) and French (360 px), the words checked in their language.
  const SAYS = { en: ['Your guide is written in English. Add the languages your guests read.', 'Welcome line'], ca: ['La teva guia està escrita en català. Afegeix els idiomes que llegeixen els teus hostes.', 'Frase de benvinguda'],
    es: ['Tu guía está escrita en español. Añade los idiomas que leen tus huéspedes.', 'Frase de bienvenida'], fr: ['Votre guide est écrit en français. Ajoutez les langues que lisent vos voyageurs.', 'Phrase d’accueil'] };
  for (const [w, lang] of [[1024, 'ca'], [360, 'en'], [1280, 'es'], [360, 'fr']]) { const a = { ...B.answers, sourceLang: lang, tagline: 'An old welcome line, still read without error' }; delete a.languages; delete a._langAuto;
    const { ctx, p, errors } = await open(browser, { ...B, answers: a }, w, 800, { 'porta-lang-v1': lang });
    await p.goto('http://editor.test/#guide'); await ready(p); await go(p, '#guide');
    const chips = await p.$$eval('input[data-multi="languages"]', els => els.map(e => [e.value, e.checked]));
    ok(`builder, ${w} px, ${lang}: Name and languages offers the six languages, only the maker's language (${lang}) ticked`, chips.map(c => c[0]).join() === 'en,es,fr,ca,de,nl' && chips.filter(c => c[1]).map(c => c[0]).join() === lang, JSON.stringify(chips));
    ok(`builder, ${w} px, ${lang}: no Italian or Portuguese`, !(await p.$('input[data-multi="languages"][value="it"], input[data-multi="languages"][value="pt"]')));
    await p.fill('[data-k="guideName"]', 'Casa de prova'); await settle(p, 700);   // anything saved carries the languages with it
    const saved = () => p.evaluate(() => { try { return JSON.parse(localStorage.getItem('porta-onboarding-v1')).A.languages; } catch (e) { return null; } });
    ok(`builder, ${w} px, ${lang}: the guide's one language is the host's own (${lang})`, ((await saved()) || []).join() === lang, JSON.stringify(await saved()));
    const card = await p.textContent('.card').catch(() => '');
    ok(`builder, ${w} px, ${lang}: the step says in one line the guide's language and invites to add the guests' languages`, card.includes(SAYS[lang][0]) && !/Claude|\bAI\b|\bIA\b/.test(card), card.slice(0, 300));
    ok(`builder, ${w} px, ${lang}: no welcome line is asked for (guests never saw it), an old one read without error`, !(await p.$('[data-k="tagline"]')) && !card.includes(SAYS[lang][1]));
    if (w === 1024) await p.screenshot({ path: join(SHOTS, 'name-and-languages-1024.png'), fullPage: true });
    // A ticked language looks ticked (Yohann, 1 Dec 2026: a host read the filled chips as off): filled, a tick inside; unticked: an outline, no mark
    const chipLook = () => p.$$eval('input[data-multi="languages"]', els => els.map(e => { const s = e.nextElementSibling, c = getComputedStyle(s), b = getComputedStyle(s, '::before'), lab = e.closest('label').getBoundingClientRect(), r = s.getBoundingClientRect();
      return { on: e.checked, fill: c.backgroundColor, tick: b.content !== 'none' && b.content !== 'normal' && parseFloat(b.height) > 0, inside: r.left >= lab.left - 1 && r.right <= lab.right + 1, r: [r.left, r.top, r.right, r.bottom] }; }));
    const add = lang === 'nl' ? 'de' : 'nl';
    { await p.locator(`label.chip:has(input[data-multi="languages"][value="${add}"])`).click(); await settle(p, 700);
      const L = await chipLook(), on = L.filter(x => x.on), off = L.filter(x => !x.on), clear = x => /rgba\(0, 0, 0, 0\)|transparent/.test(x.fill);
      const hit = L.some((a, i) => L.slice(i + 1).some(b => a.r[2] > b.r[0] + 1 && b.r[2] > a.r[0] + 1 && a.r[3] > b.r[1] + 1 && b.r[3] > a.r[1] + 1));
      ok(`builder, ${w} px, ${lang}: a ticked language is filled with a tick inside, an unticked one an outline with no mark, no chip on another`, on.length === 2 && off.length === 4 && on.every(x => x.tick && !clear(x) && x.inside) && off.every(x => !x.tick && clear(x)) && !hit, JSON.stringify(L));
      ok(`builder, ${w} px, ${lang}: a host adds a language: saved after their own`, ((await saved()) || []).join() === lang + ',' + add, JSON.stringify(await saved()));
      if (w === 1280) await p.screenshot({ path: join(SHOTS, 'name-and-languages-es-1280.png'), fullPage: true });
      await p.locator(`label.chip:has(input[data-multi="languages"][value="${add}"])`).click(); await settle(p, 150); }
    await p.locator(`label.chip:has(input[data-multi="languages"][value="${lang}"])`).click(); await settle(p, 700);
    const left = await p.$$eval('input[data-multi="languages"]:checked', els => els.map(e => e.value));
    ok(`builder, ${w} px, ${lang}: one language always stays (the last one cannot be unticked)`, left.join() === lang && ((await saved()) || []).join() === lang, `${left.join()} saved ${JSON.stringify(await saved())}`);
    ok(`builder, ${w} px, ${lang}: languages, no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  // The maker's language switched: before the host touches the chips the default follows it; once touched, their choice stays.
  { const a = { ...B.answers, sourceLang: 'es' }; delete a.languages; delete a._langAuto;
    const { ctx, p, errors } = await open(browser, { ...B, answers: a }, 1280, 860, { 'porta-lang-v1': 'es' });
    await p.goto('http://editor.test/#guide'); await ready(p); await go(p, '#guide');
    const ticked = () => p.$$eval('input[data-multi="languages"]:checked', els => els.map(e => e.value).join());
    const saved = () => p.evaluate(() => { try { return (JSON.parse(localStorage.getItem('porta-onboarding-v1')).A.languages || []).join(); } catch (e) { return null; } });
    const before = await ticked();
    await p.locator('header.top select[data-uilang]').first().selectOption('fr'); await settle(p, 700);
    ok('languages: the maker switched from Spanish to French before the chips are touched, the default follows (es -> fr), on screen and saved', before === 'es' && (await ticked()) === 'fr' && (await saved()) === 'fr', `${before} -> ${await ticked()}, saved ${await saved()}`);
    ok('languages: the line above the chips names French, in French', ((await p.textContent('.f:has(input[data-multi="languages"]) .hint').catch(() => '')) || '').includes('Votre guide est écrit en français.'));
    await p.locator('label.chip:has(input[data-multi="languages"][value="de"])').click(); await settle(p, 700);
    await p.locator('header.top select[data-uilang]').first().selectOption('ca'); await settle(p, 700);
    ok('languages: once the host ticked one, switching the maker (fr -> ca) keeps their choice', (await ticked()) === 'fr,de' && (await saved()) === 'fr,de', `${await ticked()}, saved ${await saved()}`);
    ok('languages: switching, no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // Answers that already have their languages keep them (a draft begun before 1 Dec 2026 with the six).
  { const a = { ...B.answers, sourceLang: 'es', languages: ['es', 'en', 'fr', 'ca', 'de', 'nl'] }; delete a._langAuto;
    const { ctx, p, errors } = await open(browser, { ...B, answers: a }, 1280, 860, { 'porta-lang-v1': 'fr' });
    await p.goto('http://editor.test/#guide'); await ready(p); await go(p, '#guide');
    ok('languages: a draft with its six languages keeps them, whatever the maker\'s language', (await p.$$eval('input[data-multi="languages"]:checked', els => els.length)) === 6);
    ok('languages: a kept draft, no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // A guide in one language passes Review and send: nothing asks for more languages.
  { const a = { ...B.answers, sourceLang: 'es', languages: ['es'], consent: true }; delete a._langAuto;
    const { ctx, p, errors } = await open(browser, { ...B, answers: a }, 1280, 860, { 'porta-lang-v1': 'en' });
    await p.goto('http://editor.test/#send'); await ready(p); await go(p, '#send'); await settle(p, 500);
    const todo = await p.textContent('.foot .todo').catch(() => '');
    ok('languages: one language ticked, Review and send asks for no language', todo !== null && !/language/i.test(todo), todo);
    ok('languages: one language, Review and send, no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // ---- The builder, just after the listing was read ----
  { const { ctx, p, errors } = await open(browser, B, 360, 780);
    await p.goto('http://editor.test/'); await ready(p);
    ok('builder: opens on the first step that needs the host (name and languages), no overview', (await p.evaluate(() => location.hash)) === '#guide' && !(await p.$('.hero')), await p.evaluate(() => location.hash));
    await go(p, '#look'); await settle(p, 300);
    ok('builder: The look is one screen: cover, colours, logo and what goes in the guide, the colours already picked (From your cover; Bauhaus if its picture cannot be read: look-worlds checks which, with pictures of its own)',
      (await p.$$eval('.lk-card .lk-row b[id], .lk-card .lk-row .lk-hd b', els => [...new Set(els.map(e => e.textContent))].join(' | '))) === 'Cover picture | Colours | Your logo | What goes in your guide' && ['cover', 'bauhaus'].includes(await p.$eval('#lk_worlds input:checked', e => e.value).catch(() => '')),
      await p.$$eval('.lk-card .lk-hd b', els => els.map(e => e.textContent).join(' | ')));
    const pinned = async () => p.$eval('.look-page .side-phone', e => { const r = e.getBoundingClientRect(); return getComputedStyle(e).display !== 'none' && r.top >= -1 && r.bottom > 150; }).catch(() => false);
    const pinnedTop = await pinned();
    await p.$eval('.lk-logo', e => e.scrollIntoView({ block: 'center' })); await settle(p, 200);
    ok('builder, 360 px: the phone shows above the choices, and stays in view while they scroll', pinnedTop && await pinned());
    await p.evaluate(() => window.scrollTo(0, 0));
    ok('builder, 360 px: The look has no sideways scroll', (await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
    ok('builder: The look asks for Done (its defaults are confirmed)', /Done, next/.test(await barText(p)), await barText(p));
    await p.screenshot({ path: join(SHOTS, 'builder-look-360.png') });
    await p.click('#openSteps'); await p.waitForSelector('.sheet .si-guide', { timeout: 3000 }).catch(() => {});
    const groups = await p.$$eval('.sheet .sg', els => els.map(e => e.textContent.trim()));
    ok('builder: step list has "Needs you", then what we filled in, to review ("Filled in for you · 6 to review")', /^Needs you/.test(groups[0] || '') && /^Filled in for you( · \d+ to review)?$/.test(groups[1] || ''), groups.join(' | '));
    const readyLabels = await p.$$eval('.sheet .si', els => els.map(e => [e.querySelector('.st')?.textContent, e.querySelector('.sl')?.textContent]));
    await p.screenshot({ path: join(SHOTS, 'builder-steps-360.png') });
    await p.click('.sheet-x');
    // What only the host knows, in three steps (Yohann, 25 Nov 2026): Rubbish, Getting around, Only you know.
    await go(p, '#onlyyou');
    const parts = await p.$$eval('.kn-part h2', els => els.map(e => e.textContent).join(' | '));
    const railSt = await p.$$eval('.rail a.si .st', els => els.map(e => e.textContent));
    ok('builder: "Only you know" holds Wi-Fi, arrival and the local tips, and none of them is a step of its own', parts === 'Wi-Fi | Arrival and parking | Local tips'
      && !railSt.some(t => /^(Wi-Fi|Arrival and parking|Local tips|Contacts|Your style)$/.test(t)), parts);
    ok('builder: no host phone, first name or backup contact is asked for', !(await p.$('[data-k="hostPhone"], [data-k="hostName"], [data-k="backupContact"]')));
    ok('builder: an empty "Only you know" offers Later, not Done', /Later/.test(await barText(p)) && !/Done/.test(await barText(p)), await barText(p));
    await go(p, '#rubbish');
    ok('builder: Rubbish is a step of its own that asks how it is collected before anything else', (await p.textContent('.mhead h1')) === 'Garbage and recycling' && (await p.$$eval('.rubbish-page .card .f', els => els.length)) === 1);
    ok('builder: an empty Rubbish offers Later, not Done', /Later/.test(await barText(p)) && !/Done/.test(await barText(p)), await barText(p));
    await go(p, '#transport');
    ok('builder: Getting around is a step of its own with the taxi', (await p.textContent('.mhead h1')) === 'Getting around' && !!(await p.$('.transport-page [data-k="taxi"]')));
    await go(p, '#onlyyou');
    await p.fill('[data-k="wifiName"]', 'Test network').catch(() => {}); await p.fill('[data-k="wifiPassword"]', 'test-password').catch(() => {}); await settle(p, 600);
    ok('builder: an answered part is ticked and counted, the step still offers Later', !!(await p.$('#kn_wifi .kn-ok')) && /1 of 3 done/.test(await p.textContent('.rail a.si[href="#onlyyou"]')) && /Later/.test(await barText(p)));
    await p.fill('[data-k="arrival"]', 'Park under the pine tree.'); await settle(p, 600);
    ok('builder: Wi-Fi and arrival answered, the step is done and offers Next (the local tips are optional)', /Next/.test(await barText(p)) && !/Later/.test(await barText(p)) && (await p.$$eval('.kn-ok', els => els.length)) === 2, await barText(p));
    ok('builder, 360 px: "Only you know" has no sideways scroll', (await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
    await p.screenshot({ path: join(SHOTS, 'known-360.png'), fullPage: true });
    await go(p, '#rubbish');
    await p.click('input[name="rubbishMode"][value="Bins collected at the house"]', { force: true }); await settle(p, 500);
    ok('builder: choosing how rubbish is collected keeps the choice, opens its questions, and the step is done', (await p.$eval('input[name="rubbishMode"]:checked', e => e.value).catch(() => '')) === 'Bins collected at the house' && (await p.$$eval('.rubbish-page .card .f', els => els.length)) > 2
      && /Done/.test(await p.textContent('.rail a.si[href="#rubbish"]')), await p.textContent('.rail a.si[href="#rubbish"]'));
    ok('builder, 360 px: Rubbish has no sideways scroll', (await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
    await go(p, '#stay');
    const stay = await barText(p);
    ok('builder: a filled-in step needs no Done, offers Next', /Next/.test(stay) && !/Done/.test(stay), stay);
    const st = readyLabels.find(([t]) => /Check-in/.test(t || ''));
    ok('builder: a filled-in step not looked at yet says Review, not finished', !!st && st[1] === 'Review', st ? st.join(': ') : 'no Check-in step');
    // The whole path: Needs you, then every filled-in step in order, then Review, one Next at a time.
    await go(p, '#onlyyou');
    ok('builder: once looked at, it says Checked', /Checked/.test(await p.textContent('.rail a.si[href="#stay"]').catch(() => '')));
    const path = []; for (let i = 0; i < 16; i++) { const a = await p.$('#navbar a.nb.primary'); if (!a) break; const h = await a.getAttribute('href'); path.push(h); await go(p, h); if (h === '#send') break; }
    const filled = await p.$$eval('.rail a.si', els => els.map(e => e.getAttribute('href')));
    ok('builder: after the last "Needs you" step comes the first filled-in step, not Review', path[0] === filled[filled.indexOf('#onlyyou') + 1] && path[0] !== '#send', path.join(' '));
    ok('builder: Next goes through every filled-in step, then to Review', path[path.length - 1] === '#send' && path.length === filled.length - filled.indexOf('#onlyyou') - 1, path.join(' '));
    ok('builder: Review has no survey, email or notes, and nothing asks for feedback', !(await p.$('.survey, [data-k="email"], [data-k="notes"], .sum')) && !(await p.$('.notebox')), '');
    ok('builder: Review shows the web address and what is still worth a look', !!(await p.$('#f_slug')) && !!(await p.$('.rv-open a')));
    ok('builder, 360 px: Review has no sideways scroll', (await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
    await p.screenshot({ path: join(SHOTS, 'review-360.png'), fullPage: true });
    await go(p, '#nearby');
    ok('builder: Attractions has one way to add a place, as rows, and no second box', !!(await p.$('#pl_favDo .pl-row input')) && !(await p.$('[data-k="favourites"]')));
    await go(p, '#favourites');
    ok('builder: Eat and drink holds places only: no "would not recommend" box, no local tips (they are in Only you know)', !(await p.$('[data-k="avoidPlaces"]')) && !(await p.$('[data-k="localTips"]')) && /Guests see exactly this list/.test(await p.textContent('.mhead').catch(() => '')));
    await go(p, '#guide');
    ok('builder: no welcome line is asked for (22 Nov 2026: guests never saw it), and "Who usually stays" moved to Your area', !(await p.$('[data-k="tagline"]')) && !(await p.$('[data-multi="guests"]')));
    await p.screenshot({ path: join(SHOTS, 'guide-step-360.png'), fullPage: true });
    await p.screenshot({ path: join(SHOTS, 'builder-ready-step-360.png') });
    await everyPage(p, 'builder');
    ok('builder: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // ---- A place picked on Google shows its own name on every screen before the build, asked live, nothing kept (Yohann, 1 Dec
  // 2026: six rows that each said "Un lloc que has guardat"). A fake Google: /api/places?name=<id> answers by the id. ----
  { const NAMES = { 'g-eat': 'Local social Can Gordei', 'g-do': 'Cala Fonda', 'g-kept': 'Castell de Tamarit', 'g-named': 'NEVER ASKED' };
    const answers = { ...B.answers, favEat: [{ p: '', c: 'El millor arròs', gid: 'g-eat' }, { p: 'Bar Pepe', c: '', gid: 'g-named' }], favDo: [{ p: '', c: '', gid: 'g-do' }], swipes: { 'g-kept': { id: 'g-kept', d: 'yes', cat: 'todo', c: 'Una cala meravellosa' } } };
    const fake = (ctx, asked, o = {}) => ctx.route('**/api/places**', r => { const q = new URL(r.request().url()).searchParams, id = q.get('name');
      if (id) { asked.push(`${id}:${q.get('lang')}`); return json(r, o.silent ? { ok: false, message: 'Could not reach Google right now.' } : { ok: true, name: NAMES[id] || 'Place ' + id }); }
      return json(r, q.get('probe') ? { ok: true, enabled: true } : { ok: true, lat: A0.lat, lng: A0.lng, places: [] }); });
    for (const [w, h, lang, kept, matched] of [[1280, 860, 'ca', 'Un lloc que has guardat', 'Trobat a'], [360, 780, 'es', 'Un sitio que has guardado', 'Encontrado en']]) {
      const { ctx, p, errors } = await open(browser, { ...B, answers }, w, h, { 'porta-lang-v1': lang }), asked = [], tag = `a picked place's name, ${w} px, ${lang}`; await fake(ctx, asked);
      await p.goto('http://editor.test/#favourites'); await ready(p); await settle(p, 250);
      const line = () => p.$$eval('#pl_favEat .pl-at.ok', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
      const before = await line();
      ok(`${tag}: while Google's answer is on its way, the row says what it said before`, before.length === 2 && before.every(t => t.startsWith(`✓ ${matched} Google Maps`)) && !asked.length, before.join(' | '));
      await settle(p, 2200);
      const after = await line(), field = await p.inputValue('#pl_favEat .pl-row input').catch(() => 'x');
      ok(`${tag}: then the line under the field says the place's own name, beside "Google Maps"; the field stays the host's (empty)`, /^✓ Local social Can Gordei Google Maps/.test(after[0] || '') && after[1].startsWith(`✓ ${matched} Google Maps`) && field === '', `${after.join(' | ')} | field "${field}"`);
      if (w >= 1000) { const ph = (await inPhone(p, d => d.body.textContent)) || '';
        ok(`${tag}: the phone lists it by that name with the host's comment and "Google Maps", and the host's own "Bar Pepe" as before`, /Local social Can Gordei/.test(ph) && /El millor arròs/.test(ph) && /Google Maps/.test(ph) && /Bar Pepe/.test(ph), ph.replace(/\s+/g, ' ').slice(0, 200)); }
      await p.screenshot({ path: join(SHOTS, `place-name-live-${w}-${lang}.png`), fullPage: w < 1000 });
      await go(p, '#nearby'); await p.waitForSelector('.sw-picks', { timeout: 5000 }).catch(() => {}); await settle(p, 2300);
      const picks = (await p.textContent('.sw-picks').catch(() => '')) || '', links = await p.$$eval('.sw-pick a', els => els.map(a => a.textContent + ' ' + a.href));
      ok(`${tag}: Your picks names the kept place, with "Google Maps" by its id, no longer "${kept}"`, /Castell de Tamarit/.test(picks) && !picks.includes(kept) && links.some(l => /^Google Maps .*query_place_id=g-kept/.test(l)), picks.replace(/\s+/g, ' ').slice(0, 160));
      await p.screenshot({ path: join(SHOTS, `place-name-live-picks-${w}-${lang}.png`), fullPage: w < 1000 });
      await go(p, '#favourites'); await settle(p, 1700); await go(p, '#nearby'); await settle(p, 1700);
      const ids = asked.map(x => x.split(':')[0]).sort();
      ok(`${tag}: one question per place for the visit, in the maker's language, none for the place the host named`, ids.join() === 'g-do,g-eat,g-kept' && asked.every(x => x.endsWith(':' + lang)), asked.join(' '));
      await settle(p, 1300);
      { const A = await stored(p), all = JSON.stringify({ ...A, _log: undefined }), n = (A._log || []).filter(x => x.e === 'gname').length;
        ok(`${tag}: nothing of Google's is saved (no name in the answers), and the questions are counted in the maker's own log`, !/Gordei|Cala Fonda|Tamarit/.test(JSON.stringify(A)) && !/gname/.test(all) && n === 3, `${n} in the log`); }
      ok(`${tag}: no page wider than the screen, no page errors`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) && !errors.length, errors.join(' | '));
      await ctx.close(); }
    // The full-page preview before the build (his photo): the list of things to do names the places.
    { const { ctx, p, errors } = await open(browser, { ...B, answers }, 1280, 860, { 'porta-lang-v1': 'ca' }), asked = []; await fake(ctx, asked);
      await p.goto('http://editor.test/#nearby'); await ready(p); await settle(p, 1500);   // the house's answers reach this device first, as for a host who was in the builder
      await p.goto('http://editor.test/?preview'); await settle(p, 900);
      await p.click('[data-pv="todo"]').catch(() => {}); await settle(p, 2600);
      const body = ((await p.textContent('body').catch(() => '')) || '').replace(/\s+/g, ' ');
      ok('a picked place\'s name, the full-page preview in Catalan: things to do are named (the kept card, the picked row), each with "Google Maps", none says "Un lloc que has guardat"', /Castell de Tamarit/.test(body) && /Cala Fonda/.test(body) && /Una cala meravellosa/.test(body) && !/Un lloc que has guardat/.test(body) && (body.match(/Google Maps/g) || []).length >= 2, body.slice(0, 200));
      await p.screenshot({ path: join(SHOTS, 'place-name-live-preview-1280-ca.png'), fullPage: true });
      ok('a picked place\'s name, the full-page preview: no page errors', !errors.length, errors.join(' | '));
      await ctx.close(); }
    // Google does not answer: every row says what it said before, and it is asked once, never again in the visit.
    { const { ctx, p, errors } = await open(browser, { ...B, answers }, 1280, 860), asked = []; await fake(ctx, asked, { silent: true });
      await p.goto('http://editor.test/#nearby'); await ready(p); await p.waitForSelector('.sw-picks', { timeout: 5000 }).catch(() => {}); await settle(p, 2300);
      const picks = (await p.textContent('.sw-picks').catch(() => '')) || '';
      await go(p, '#favourites'); await settle(p, 1700); const at = await p.$$eval('#pl_favEat .pl-at.ok', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
      await go(p, '#nearby'); await settle(p, 1700);
      ok('a picked place\'s name, no answer from Google: "A place you kept" and "Matched on" as before, asked once per place and not again', /A place you kept/.test(picks) && at[0].startsWith('✓ Matched on Google Maps') && asked.map(x => x.split(':')[0]).sort().join() === 'g-do,g-eat,g-kept' && !errors.length, `${asked.join(' ')} | ${at[0]}`);
      await ctx.close(); }
    // The cap: 45 picked rows with no name, 40 questions in the visit.
    { const many = { ...B.answers, favEat: Array.from({ length: 45 }, (_, i) => ({ p: '', c: '', gid: 'g-many-' + i })), favDo: [], swipes: {} };
      const { ctx, p, errors } = await open(browser, { ...B, answers: many }, 1280, 860), asked = []; await fake(ctx, asked);
      await p.goto('http://editor.test/#favourites'); await ready(p); await settle(p, 3000);
      ok('a picked place\'s name, the cap: at most 40 questions in a visit', asked.length === 40 && new Set(asked).size === 40 && !errors.length, String(asked.length));
      await ctx.close(); }
  }
  // ---- A name left half typed is never kept (Yohann's test of 25 Nov 2026, desktop): "Local Social Can Gor", picked as Local
  // social Can Gordei, stayed in the field and in the phone. The words typed do not name the place: the field asks for the
  // name, the place found is said under it (a number with its unit) and shown in the phone, and nothing of Google's is saved. ----
  { const found = [{ id: 'g-gordei', name: 'Local social Can Gordei', where: 'Avinguda de Can Gordei, Can Gordei, Spain', km: 1 }];
    const { ctx, p, errors } = await open(browser, B, 1280, 860);
    await ctx.route('**/api/places**', r => { const q = new URL(r.request().url()).searchParams; return json(r, q.get('probe') ? { ok: true, enabled: true } : { ok: true, places: found }); });
    await p.goto('http://editor.test/#favourites'); await ready(p);
    await p.click('[data-pladd="favEat"]'); await settle(p, 150);
    const row = '#pl_favEat .pl-row:last-child', field = row + ' input', list = row + ' .pl-sug button';
    await p.locator(field).pressSequentially('Local Social Can Gor', { delay: 25 });
    await p.waitForSelector(list, { timeout: 3000 }).catch(() => {});
    ok('half-typed name: the list says the distance with its unit held to the number', /1 km/.test(await p.textContent(list).catch(() => '')), await p.textContent(list).catch(() => ''));
    await p.click(list); await settle(p, 1400);
    const at = await p.textContent(row + ' .pl-at.ok').catch(() => '');
    ok('half-typed name: the field no longer keeps "Local Social Can Gor"; it asks for the name, with the place found under it', (await p.inputValue(field)) === '' && /Local social Can Gordei · Avinguda de Can Gordei/.test(at) && /1 km/.test(at) && /Google Maps/.test(at), `${await p.inputValue(field)} | ${at}`);
    const phone = await p.evaluate(() => { const f = document.getElementById('phoneFrame'); return f && f.contentDocument ? f.contentDocument.body.innerText : ''; });
    ok('half-typed name: the phone lists the place by its own name, not the half-typed words', /Local social Can Gordei/.test(phone) && !/Can Gor(?!dei)/.test(phone), phone.replace(/\s+/g, ' ').slice(0, 160));
    { const A = await stored(p), r = (A.favEat || []).find(x => x.gid === 'g-gordei') || {}, all = JSON.stringify(A);
      ok('half-typed name: only Google\'s id is saved, no name of Google\'s and no half-typed one', r.gid === 'g-gordei' && !String(r.p || '').trim() && !/Gordei|Can Gor/.test(all), JSON.stringify(r)); }
    await p.screenshot({ path: join(SHOTS, 'place-half-typed-1280.png') });
    await p.locator(field).pressSequentially('Local social Can Gordei', { delay: 15 }); await settle(p, 1400);
    { const A = await stored(p), r = (A.favEat || []).find(x => x.gid === 'g-gordei') || {};
      ok('half-typed name: the name the host then types is the place\'s, and the pick stays', r.p === 'Local social Can Gordei' && !!(await p.$(row + ' .pl-at.ok')), JSON.stringify(r)); }
    ok('half-typed name: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // ---- A place's name, looked up as the host types (Yohann, 30 Oct 2026): the host sees which place it is, the row keeps Google's id ----
  { const found = [{ id: 'g-ull', name: 'Restaurant Ull de Llebre', where: 'Carrer Santa Cristina, La Bisbal del Penedès, Spain', km: 3 }, { id: 'g-long', name: 'Restaurant amb un nom molt llarg per provar la pantalla petita de tres-cents seixanta', where: 'Avinguda del Mediterrani amb un nom molt llarg, Vilafranca del Penedès, Spain', km: 30 }];
    const { ctx, p, errors } = await open(browser, B, 360, 780), asked = [];
    await ctx.route('**/api/places**', r => { const q = new URL(r.request().url()).searchParams, t = q.get('suggest'); if (t) asked.push(t); return json(r, q.get('probe') ? { ok: true, enabled: true } : { ok: true, places: t === 'nowhere' ? [] : found }); });
    await p.goto('http://editor.test/#favourites'); await ready(p);
    await p.click('[data-pladd="favEat"]'); await settle(p, 150);
    const row = '#pl_favEat .pl-row:last-child', field = row + ' input', list = row + ' .pl-sug button', hidden = async sel => !(await p.isVisible(sel));
    await p.locator(field).pressSequentially('llul de llebre', { delay: 30 });
    await p.waitForSelector(list, { timeout: 3000 }).catch(() => {});
    ok('place lookup: the name field looks like the comment under it', (await p.$eval(field, e => getComputedStyle(e).borderRadius)) === (await p.$eval(row + ' textarea', e => getComputedStyle(e).borderRadius)));
    ok('place lookup: as the host types, Google\'s places show under the field, with where they are', (await p.$$(list)).length === 2 && /La Bisbal del Penedès, Spain · 3\u00a0km/.test(await p.textContent(row + ' .pl-sug').catch(() => '')));
    ok('place lookup: a burst of typing is one request', asked.length === 1 && asked[0] === 'llul de llebre', asked.join(' | '));
    const box = await p.evaluate(sel => { const r = document.querySelector(sel), b = x => r.querySelector(x).getBoundingClientRect(); return { list: b('.pl-sug').bottom, comment: b('textarea').top, fits: [...r.querySelectorAll('.pl-sug button')].every(x => x.scrollWidth <= x.clientWidth), page: document.documentElement.scrollWidth - innerWidth }; }, row);
    ok('place lookup, 360 px: the list pushes the comment down, covers nothing, and long names fit', box.list <= box.comment && box.fits && box.page <= 0, JSON.stringify(box));
    ok('place lookup: "Google Maps" is written at the foot of Google\'s list', await p.isVisible(row + ' .pl-sug .pl-gm') && (await p.textContent(row + ' .pl-sug .pl-gm')) === 'Google Maps');
    await p.locator(row).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SHOTS, 'place-lookup-360.png') });
    await p.click(list); await settle(p, 150);
    ok('place lookup: a tap keeps the host\'s words (with capitals), says which place it is with Google Maps, and moves on to the comment', (await p.inputValue(field)) === 'Llul de Llebre' && /Restaurant Ull de Llebre · Carrer Santa Cristina, La Bisbal/.test(await p.textContent(row + ' .pl-at.ok').catch(() => '')) && (await p.textContent(row + ' .pl-at a').catch(() => '')) === 'Google Maps' && /query=Llul%20de%20Llebre&query_place_id=g-ull/.test(await p.getAttribute(row + ' .pl-at a', 'href').catch(() => '')) && (await p.evaluate(() => document.activeElement.tagName)) === 'TEXTAREA' && await hidden(row + ' .pl-sug'));
    await settle(p, 1200);
    { const A = await stored(p), r = (A.favEat || []).find(x => x.gid === 'g-ull') || {}, all = JSON.stringify(A);
      ok('place lookup: a picked suggestion saves the host\'s words and Google\'s id, no name, address or distance of Google\'s', r.p === 'Llul de Llebre' && Object.keys(r).every(k => ['p', 'c', 'gid'].includes(k)) && !/Restaurant Ull de Llebre|Carrer Santa Cristina/.test(all), JSON.stringify(r)); }
    await p.locator(row).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SHOTS, 'place-picked-360.png') });
    await go(p, '#nearby'); await go(p, '#favourites');
    ok('place lookup: the row keeps the place it picked', !!(await p.$(row + ' .pl-at.ok')));
    await p.click(field); await p.keyboard.press('End'); await p.keyboard.type('x'); await settle(p, 100);
    ok('place lookup: another name is no longer the place picked, and nothing nags while typing', !(await p.$(row + ' .pl-at.ok')) && await hidden(row + ' .pl-at.miss'));
    await p.waitForSelector(list, { timeout: 3000 }).catch(() => {});
    await p.keyboard.press('Escape'); await settle(p, 100);
    ok('place lookup: Escape closes the list and stays on the page', await hidden(row + ' .pl-sug') && (await p.evaluate(() => location.hash)) === '#favourites');
    await p.click(row + ' textarea'); await settle(p, 300);
    ok('place lookup: a name that was not picked says so once the host moves on, and what it means', /may have no map pin/.test(await p.textContent(row + ' .pl-at.miss').catch(() => '')) && await p.isVisible(row + ' .pl-at.miss'));
    await p.click(field); await p.waitForSelector(list, { timeout: 3000 }).catch(() => {});
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await settle(p, 150);
    ok('place lookup: the list works with the keyboard, and a name left unpicked offers it again on coming back', (await p.inputValue(field)) === 'Llul de Llebrex' && !!(await p.$(row + ' .pl-at.ok')));
    const before = asked.length; await p.fill(field, 'https://maps.app.goo.gl/abc123'); await settle(p, 500);
    ok('place lookup: a link is kept as it is: no search, no list, no warning', asked.length === before && await hidden(row + ' .pl-sug') && !(await p.$(row + ' .pl-at.ok')) && !(await p.$(row + ' .pl-at.miss')));
    await p.fill(field, 'nowhere'); await settle(p, 500); await p.click(row + ' textarea'); await settle(p, 300);
    ok('place lookup: nothing found on Google: no empty list, the name stays and says what it means', await hidden(row + ' .pl-sug') && (await p.inputValue(field)) === 'nowhere' && await p.isVisible(row + ' .pl-at.miss'));
    ok('place lookup: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // A row picked in an earlier session (nothing of Google's in memory), and one saved before 10 Nov 2026 with Google's address
  // in it (at): both say they are matched, with Google Maps, and show nothing of what was saved of Google's.
  { const G = { ...B, answers: { ...B.answers, favEat: [{ p: 'Ull de Llebre', c: '', gid: 'g-ull' }, { p: 'Restaurant Old Pick', c: '', gid: 'g-old', at: 'Carrer Vell, Old Town, Spain', km: 4 }] } };
    const { ctx, p, errors } = await open(browser, G, 360, 780);
    await ctx.route('**/api/places**', r => json(r, { ok: true, enabled: true, places: [] }));
    await p.goto('http://editor.test/#favourites'); await ready(p); await settle(p, 300);
    const at = await p.$$eval('#pl_favEat .pl-at.ok', els => els.map(e => ({ t: e.textContent.replace(/\s+/g, ' ').trim(), a: (e.querySelector('a') || {}).href || '' })));
    ok('place lookup, after a reload: a picked row says it is matched, with Google Maps by its id, and an older row shows nothing of Google\'s address', at.length === 2 && at.every(x => x.t === '✓ Matched on Google Maps') && /query_place_id=g-ull/.test(at[0].a) && /query_place_id=g-old/.test(at[1].a), JSON.stringify(at));
    await p.locator('#pl_favEat .pl-row >> nth=1').scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SHOTS, 'place-matched-360.png') });
    ok('place lookup, after a reload: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // ---- The name a pick keeps (11 Nov 2026, found on the live maker: "La Locanda dei Sapori El Vendrell" became the name, town
  // included, and "restaurant La Bisbal del Penedès", picked as Restaurant la Societat, its name). Only the typed words that
  // name the place are kept (placename.js); a search phrase keeps none, and the empty field asks for the name, the place found
  // said under it. Left empty, Review says so. At 1280 px (phone beside) and 360 px. ----
  for (const [w, h, tag] of [[1280, 860, '1280 px'], [360, 780, '360 px']]) {
    const { ctx, p, errors } = await open(browser, B, w, h);
    await ctx.route('**/api/places**', pnPlaces);
    await p.goto('http://editor.test/#favourites'); await ready(p);
    const rows = '#pl_favEat .pl-row', field = n => `${rows}:nth-child(${n}) input`, at = n => `${rows}:nth-child(${n}) .pl-at`;
    const pick = async (n, words) => { await p.locator(field(n)).click(); await p.locator(field(n)).fill(''); await p.locator(field(n)).pressSequentially(words, { delay: 15 });
      await p.waitForSelector(`${rows}:nth-child(${n}) .pl-sug button`, { timeout: 3000 }).catch(() => {}); await settle(p, 150); await p.click(`${rows}:nth-child(${n}) .pl-sug button`); await settle(p, 250); };
    await p.click('[data-pladd="favEat"]'); await settle(p, 150);
    const n1 = await p.$$eval(rows, r => r.length);
    await pick(n1, 'La Locanda dei Sapori El Vendrell');
    ok(`name of a pick, builder, ${tag}: the name typed with its town keeps the name, as typed, and the town goes`, (await p.inputValue(field(n1))) === 'La Locanda dei Sapori' && /Restaurant La Locanda dei Sapori · Carrer de Mar, El Vendrell, Spain · 9\u00a0km/.test(await p.textContent(at(n1)).catch(() => '')), await p.inputValue(field(n1)));
    await p.$eval(`${rows}:nth-child(${n1})`, e => e.scrollIntoView({ block: 'center' })); await settle(p, 600); await p.screenshot({ path: join(SHOTS, `builder-name-kept-${w}.png`) });
    await p.click('[data-pladd="favEat"]'); await settle(p, 150);
    const n2 = n1 + 1; await pick(n2, 'restaurant La Bisbal del Penedès');
    const asked = await p.evaluate(([f, a]) => { const i = document.querySelector(f), l = document.querySelector(a); return { value: i.value, focused: document.activeElement === i, ph: i.placeholder, line: l && l.textContent.replace(/\s+/g, ' ').trim(), seen: !!l && l.getBoundingClientRect().bottom <= innerHeight && l.getBoundingClientRect().top >= 0, below: !!l && l.getBoundingClientRect().top >= i.getBoundingClientRect().bottom }; }, [field(n2), at(n2)]);
    ok(`name of a pick, builder, ${tag}: a search phrase is not kept: the field is empty, focused, says what to do, and the place found stays in view under it`, asked.value === '' && asked.focused && asked.ph === 'Now type its name' && /Restaurant la Societat · Carrer Major, La Múnia, Spain · 18 km Google Maps/.test(asked.line || '') && asked.seen && asked.below, JSON.stringify(asked));
    ok(`name of a pick, builder, ${tag}: nothing in the row overlaps, nothing sticks out, the placeholder is whole`, !(await rowClash(p, `${rows}:nth-child(${n2})`, ['input', '.pl-at', 'textarea', '.x', '.pl-sug:not([hidden])'])).length && await phFits(p, field(n2)), (await rowClash(p, `${rows}:nth-child(${n2})`, ['input', '.pl-at', 'textarea', '.x'])).join('; '));
    await p.$eval(`${rows}:nth-child(${n2})`, e => e.scrollIntoView({ block: 'center' })); await settle(p, 600); await p.screenshot({ path: join(SHOTS, `builder-name-asked-${w}.png`) });
    await settle(p, 1200);
    { const A = await stored(p), r1 = (A.favEat || []).find(x => x.gid === 'g-loc') || {}, r2 = (A.favEat || []).find(x => x.gid === 'g-soc') || {}, all = JSON.stringify(A);
      ok(`name of a pick, builder, ${tag}: the rows keep the host's name or none, and Google's id; never the search phrase, never Google's name`, r1.p === 'La Locanda dei Sapori' && r2.p === '' && !/Bisbal del Pened|Restaurant la Societat|Restaurant La Locanda|Carrer/.test(all), JSON.stringify([r1, r2])); }
    await p.click(`${rows}:nth-child(${n2}) textarea`); await settle(p, 250);
    ok(`name of a pick, builder, ${tag}: left empty, the row says so under the place found, once the host moves on`, /No name yet: type it, or we look it up in an open directory\./.test(await p.textContent(at(n2)).catch(() => '')) && await p.isVisible(`${at(n2)} .pl-nn`));
    await go(p, '#send'); await settle(p, 300);
    const rv = await p.$$eval('.rv-nn', els => els.map(e => ({ t: e.textContent.replace(/\s+/g, ' ').trim(), links: [...e.querySelectorAll('a')].map(a => a.getAttribute('href')) }))).catch(() => []);
    ok(`name of a pick, builder, ${tag}: Review lists the places with no name, in one sentence, with a link to their step`, rv.length === 1 && /^Places we will name for you\s*You picked these on the map without typing a name: we find their names when we build your guide, and any we cannot find waits in your editor\./.test(rv[0].t) && !/open directory/.test(rv[0].t) && rv[0].links.join() === '#favourites', JSON.stringify(rv));
    ok(`name of a pick, builder, ${tag}: Review, nothing overlaps`, !(await rowClash(p, '.rv-nn', ['b', '.hint', 'a'])).length, (await rowClash(p, '.rv-nn', ['b', '.hint', 'a'])).join('; '));
    await p.$eval('.rv-nn', e => e.scrollIntoView({ block: 'center' })).catch(() => {}); await settle(p, 300); await p.screenshot({ path: join(SHOTS, `review-nameless-${w}.png`) });
    await go(p, '#favourites'); await settle(p, 250);
    await p.locator(field(n2)).click(); await p.locator(field(n2)).pressSequentially('Cal Societat', { delay: 15 }); await p.keyboard.press('Escape'); await settle(p, 1300);
    { const A = await stored(p), r2 = (A.favEat || []).find(x => x.p === 'Cal Societat') || {};
      ok(`name of a pick, builder, ${tag}: the name typed when asked keeps the place picked`, r2.gid === 'g-soc' && !!(await p.$(`${at(n2)}.ok`)), JSON.stringify(r2)); }
    ok(`name of a pick, builder, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
}
// Beaches from the house's position (12 Nov 2026, acceptance test fault 7): the listing ticks only the interests its own
// words name, and the guide's research gives the nearest beach (GeoNames, place.sea, km by road). Within 25 km Beaches is
// ticked in Your area, beside what the listing gave or alone, whichever arrives first, marked where it came from; never
// once the host changed the chips; nothing at 40 km. At 1280 px and 360 px, and in French at 360 px.
async function gAreaSea() {
  const SEA_PLACE = km => ({ town: 'Vilaprova del Test', province: 'Tarragona', sea: { km, name: 'Platja de Prova' }, source: 'geonames', fetched: '2026-11-12' });
  const LISTED = ['Culture and history', 'Wellness'];
  const seaPage = async (w, h, answers, job, lang = 'en') => {
    const G = { ...B, answers: { ...B.answers, _researchJob: JOB_ID, _seen: [], _done: { listing: true }, _interestsHost: undefined, _seaAuto: undefined, ...answers } };
    const s = await open(browser, G, w, h); s.job = job; s.polled = 0;
    await s.ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => { if (r.request().method() === 'GET') s.polled++; return json(r, [s.job]); });
    await s.p.goto(`http://editor.test/${lang === 'en' ? '' : '?lang=' + lang}#area`); await ready(s.p); await settle(s.p, 400);
    s.next = async j => { s.job = j; const n = s.polled; await until(() => s.polled > n, 15000); await settle(s.p, 400); };   // the builder looks at the research every 6 s
    return s;
  };
  const marks = p => p.$$eval('#l_interests .frm', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim())).catch(() => []);
  const ticked = p => p.$$eval('input[data-multi="interests"]:checked', els => els.map(e => e.value)).catch(() => []);
  // The chips' label and its marks, the chips: touching nothing, inside the field, each mark on one line, no sideways scroll.
  const areaClear = p => p.evaluate(() => {
    const lab = document.getElementById('l_interests'); if (!lab) return ['no label'];
    const f = lab.closest('.f'), fr = f.getBoundingClientRect(), out = [];
    const words = e => { const g = document.createRange(); g.selectNodeContents(e); return [...g.getClientRects()].filter(r => r.width > 0); };
    const own = [...lab.childNodes].filter(n => n.nodeType === 3 && n.data.trim()).flatMap(n => { const g = document.createRange(); g.selectNodeContents(n); return [...g.getClientRects()]; });
    const parts = [['label', own], ...[...lab.querySelectorAll('.frm, .req')].map(e => [e.textContent.trim().slice(0, 20), [...e.getClientRects()]]), ...[...f.querySelectorAll('.chip span')].map(e => ['chip ' + e.textContent.trim(), [e.getBoundingClientRect()]])];
    const hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1;
    for (const [i, [n, rs]] of parts.entries()) for (const [m, qs] of parts.slice(i + 1)) if (rs.some(r => qs.some(q => hit(r, q)))) out.push(`${n} touches ${m}`);
    for (const [n, rs] of parts) if (rs.some(r => r.right > fr.right + 1 || r.left < fr.left - 1)) out.push(`${n} out of its field`);
    for (const e of lab.querySelectorAll('.frm')) if (e.getClientRects().length !== 1) out.push('a mark over two lines: ' + e.textContent.trim().slice(0, 30));
    if (words(lab).some(r => r.right > fr.right + 1)) out.push('a word wider than its line');
    if (document.documentElement.scrollWidth > innerWidth) out.push('sideways scroll');
    return out;
  });
  const SEA_EN = 'Beaches: from the house’s position · GeoNames';
  // 1. The listing gave other interests; the research's place comes while Your area is open: Beaches joins them in place.
  for (const [w, h, lang] of [[1280, 860, 'en'], [360, 780, 'en'], [360, 780, 'fr']]) {
    const tag = `${w} px${lang === 'en' ? '' : ' in French'}`;
    const { ctx, p, errors, next } = await seaPage(w, h, { interests: LISTED, _pre: { ...(B.answers._pre || {}), interests: 'area' } }, { status: 'running', result: { place: { town: 'Vilaprova del Test', province: 'Tarragona', source: 'geonames' } } }, lang);
    await p.locator('#l_interests').scrollIntoViewIfNeeded();
    await p.focus('input[data-multi="guests"]');
    const at = () => p.evaluate(() => ({ y: scrollY, focus: (document.activeElement || {}).dataset && document.activeElement.dataset.multi + ':' + document.activeElement.value, head: document.querySelector('.mhead').getBoundingClientRect().top,
      label: document.getElementById('l_interests').getBoundingClientRect().top, chips: [...document.querySelectorAll('input[data-multi="interests"]')].map(e => { const r = e.closest('.chip').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }),
      below: document.querySelector('[data-multi="guests"]').closest('.f').getBoundingClientRect().top }));
    const before = await at(), m0 = await marks(p);
    await next({ status: 'running', result: { place: SEA_PLACE(10) } });
    const A = await stored(p), after = await at(), m1 = await marks(p);
    ok(`sea, ${tag}: the research's place with a beach 10 km away ticks Beaches beside the listing's interests, in the page and in the answers`,
      (await ticked(p)).sort().join() === [...LISTED, 'Beaches'].sort().join() && [...A.interests].sort().join() === [...LISTED, 'Beaches'].sort().join() && A._seaAuto === true && (A._pre || {}).interests === 'area', JSON.stringify({ i: A.interests, t: await ticked(p) }));
    ok(`sea, ${tag}: the mark says the listing gave some and the house's position Beaches, with GeoNames`,
      m0.length === 1 && m1.length === 2 && (lang === 'en' ? m0[0] === 'From your listing' && m1[0] === 'From your listing' && m1[1] === SEA_EN : /annonce/.test(m1[0]) && /^Plages\s?: de la position de la maison · GeoNames$/.test(m1[1])), JSON.stringify({ m0, m1 }));
    // The new mark goes into the label, as the town's does: when the label's line is full it takes a line of its own, and
    // what is under the label moves down by that one line, all together (nothing reflows, nothing jumps sideways).
    const dy = after.below - before.below;
    ok(`sea, ${tag}: in place: no scroll, the focus stays, nothing above the chips moves, the chips keep their order and places across, and what is under the label moves down together by at most the mark's one line`,
      before.y === after.y && before.focus === after.focus && before.head === after.head && before.label === after.label && dy >= 0 && dy <= 32
      && before.chips.every((c, i) => c[0] === after.chips[i][0] && Math.abs(after.chips[i][1] - c[1] - dy) <= 1), JSON.stringify({ dy, before, after }));
    const c = await areaClear(p);
    ok(`sea, ${tag}: the label, its marks and the chips touch nothing, nothing wider than the screen`, !c.length, c.join('; '));
    await p.evaluate(() => document.getElementById('l_interests').scrollIntoView({ block: 'center' })); await settle(p, 100);
    await p.screenshot({ path: join(SHOTS, `area-sea-${w}${lang === 'en' ? '' : '-' + lang}.png`) });
    // The host unticks Beaches: theirs from then on, whatever the research says next.
    await p.click('label.chip:has(input[data-multi="interests"][value="Beaches"])'); await settle(p, 300);
    await next({ status: 'running', result: { place: SEA_PLACE(8) } });
    const A2 = await stored(p);
    await go(p, '#look'); await go(p, '#area');   // the marks stay under the host's finger while they tap (as before), and are gone the next time the step is drawn
    ok(`sea, ${tag}: once the host unticks Beaches, a later answer of the research ticks nothing, and the mark is gone`, !A2.interests.includes('Beaches') && !(await ticked(p)).includes('Beaches') && A2._interestsHost === true && !A2._seaAuto && !(A2._pre || {}).interests && !(await marks(p)).length, JSON.stringify({ i: A2.interests, m: await marks(p) }));
    ok(`sea, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  for (const [w, h] of [[1280, 860], [360, 780]]) {
    // 2. The listing gave no interests: Beaches alone, marked as the position's only.
    { const { ctx, p, errors } = await seaPage(w, h, { interests: [], _pre: { ...(B.answers._pre || {}), interests: undefined } }, { status: 'done', result: { place: SEA_PLACE(10) } });
      const A = await stored(p), m = await marks(p);
      ok(`sea, ${w} px: no interests from the listing, the beach 10 km away ticks Beaches alone, marked as the position's, not the listing's`, cmpSame(A.interests, ['Beaches']) && cmpSame(await ticked(p), ['Beaches']) && cmpSame(m, [SEA_EN]), JSON.stringify({ i: A.interests, m }));
      const c = await areaClear(p); ok(`sea, ${w} px: Beaches alone, its mark touches nothing`, !c.length, c.join('; '));
      await p.locator('#l_interests').scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SHOTS, `area-sea-alone-${w}.png`) });
      ok(`sea, ${w} px, alone: no page errors`, !errors.length, errors.join(' | '));
      await ctx.close(); }
    // 3. The sea 40 km away: nothing ticked, the listing's mark as it was.
    { const { ctx, p, errors } = await seaPage(w, h, { interests: LISTED, _pre: { ...(B.answers._pre || {}), interests: 'area' } }, { status: 'done', result: { place: SEA_PLACE(40) } });
      const A = await stored(p), m = await marks(p);
      ok(`sea, ${w} px: a beach 40 km away ticks nothing, the mark stays the listing's`, cmpSame(A.interests, LISTED) && !(await ticked(p)).includes('Beaches') && cmpSame(m, ['From your listing']) && !A._seaAuto, JSON.stringify({ i: A.interests, m }));
      ok(`sea, ${w} px, 40 km: no page errors`, !errors.length, errors.join(' | '));
      await ctx.close(); }
    // 4. The host changed a chip before the place came: nothing is touched.
    { const { ctx, p, errors, next } = await seaPage(w, h, { interests: LISTED, _pre: { ...(B.answers._pre || {}), interests: 'area' } }, { status: 'running', result: null });
      await p.click('label.chip:has(input[data-multi="interests"][value="Sports"])'); await settle(p, 300);
      await next({ status: 'running', result: { place: SEA_PLACE(10) } });
      const A = await stored(p);
      await go(p, '#look'); await go(p, '#area');
      ok(`sea, ${w} px: the host ticked Sports before the research's place came: Beaches is not added, no mark`, cmpSame([...A.interests].sort(), [...LISTED, 'Sports'].sort()) && !(await ticked(p)).includes('Beaches') && !(await marks(p)).length && A._interestsHost === true, JSON.stringify(A.interests));
      ok(`sea, ${w} px, host's chips: no page errors`, !errors.length, errors.join(' | '));
      await ctx.close(); }
    // 5. A new host: the research's place comes while the listing is still being written, the listing's interests after it.
    { let wrote = 0, seaAt = 0;
      const W2 = { ...WRITE, draft: { ...WRITE.draft, interests: LISTED } };
      const late = (route, body) => setTimeout(() => { if (body.stage !== 'page') wrote = Date.now(); json(route, body.stage === 'page' ? PAGE : W2); }, body.stage === 'page' ? 400 : 3500);
      const { ctx, p, errors } = await open(browser, N, w, h, {}, late);
      await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => r.request().method() === 'POST' ? json(r, [{ id: JOB_ID, status: 'queued' }]) : json(r, [{ status: 'running', result: { place: SEA_PLACE(10) } }]));
      await p.goto('http://editor.test/'); await p.waitForSelector('#st_url', { timeout: 15000 });
      await p.fill('#st_url', 'https://www.airbnb.com/rooms/12345678'); await p.click('#startGo');
      await until(async () => { const i = (await stored(p)).interests || []; if (i.includes('Beaches') && !seaAt) seaAt = Date.now(); return !!seaAt; }, 8000);
      await p.waitForFunction(() => /Your guide is written/.test((document.getElementById('yoursTx') || {}).textContent || ''), null, { timeout: 10000 }).catch(() => {});
      await settle(p, 600);
      const A = await stored(p);
      ok(`sea, ${w} px: a new host: Beaches ticked from the position before the listing is written, kept when the listing's interests come after`, !!seaAt && !!wrote && seaAt < wrote && cmpSame([...A.interests].sort(), [...LISTED, 'Beaches'].sort()) && A._seaAuto === true, JSON.stringify({ i: A.interests, first: seaAt && wrote ? seaAt - wrote : null }));
      await go(p, '#area');
      const m = await marks(p);
      ok(`sea, ${w} px: a new host: Your area marks the listing's and the position's`, cmpSame(m, ['From your listing', SEA_EN]) && (await ticked(p)).includes('Beaches'), JSON.stringify(m));
      ok(`sea, ${w} px, new host: no page errors`, !errors.length, errors.join(' | '));
      await ctx.close(); }
  }
}
// ---- Towns as things to do (fault 2 of the acceptance test, 12 Nov 2026): a host typing "Barcelona" was offered the airport
// and a company. Our towns (towns-es.json, GeoNames) show first, from memory, before Google answers and when it fails; Google's
// rows come under them without moving them; a town picked is the host's own place with GeoNames' position, its kind, and no
// request to Google. Builder (Attractions) and editor (Things to do), at 1280 px and 360 px, and the list in French.
// Getting around, mode by mode (16 Nov 2026): Taxi, Trains, Bus stops. Trains: "Type a train station" offers our file of
// Spain's stations (Renfe's timetables, stations-es.json) as the host types, the nearest first, accents and capitals aside;
// a pick adds the station at once, opened, with its lines and journey times, credited to Renfe, without any request;
// a station already in the guide is not offered again; "Not in the list?" opens the old way; bus stops keep the old way.
// Nothing in a box of rows (or the closed cards) overlaps, sticks out, is cut, or breaks a word; no sideways scroll.
const boxClear = (p, rowSel, parts) => p.evaluate(([rowSel, parts]) => { const out = [];
  const hit = (a, c) => Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1;
  for (const row of document.querySelectorAll(rowSel)) { const rr = row.getBoundingClientRect(), ps = [...row.querySelectorAll(parts)].filter(e => e.getClientRects().length).map(e => [e, e.getBoundingClientRect()]);
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) if (!ps[i][0].contains(ps[j][0]) && !ps[j][0].contains(ps[i][0]) && hit(ps[i][1], ps[j][1])) out.push(`${ps[i][0].textContent.slice(0, 20)} / ${ps[j][0].textContent.slice(0, 20)}`);
    for (const [e, r] of ps) { if (r.right > rr.right + 0.5 || r.left < rr.left - 0.5) out.push('outside: ' + e.textContent.slice(0, 24)); if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') out.push('cut: ' + e.textContent.slice(0, 24));
      const t = e.firstChild && e.firstChild.nodeType === 3 ? e.firstChild : null;
      if (t) for (const m of t.data.matchAll(/[\p{L}\p{N}'’·-]{3,}/gu)) { const g = document.createRange(); g.setStart(t, m.index); g.setEnd(t, m.index + m[0].length); if (g.getClientRects().length > 1) out.push('word broken: ' + m[0]); } } }
  if (document.documentElement.scrollWidth > innerWidth) out.push('sideways scroll');
  return out; }, [rowSel, parts]);

async function gTrains() {
  // The guide without its stations (its taxi kept), so that each one can be added; its house is Ca La Kimberly's.
  const c0 = JSON.parse(JSON.stringify(E.content)); c0.files.transport.stations = [];
  const G0 = { ...E, content: c0 };
  const sugNow = p => p.evaluate(() => { const b = document.getElementById('c_trsug'); if (!b || b.hidden) return [];
    return [...b.querySelectorAll('button')].map(e => ({ n: (e.querySelector('b') || {}).textContent, badges: [...e.querySelectorAll('.cm-badge')].map(x => x.textContent), km: (e.querySelector('.cm-trkm') || {}).textContent || '', icon: !!e.querySelector('.pl-ic svg') })); });
  // Nothing in the list overlaps, is cut or wider than its row, no word broken over two lines, no sideways scroll.
  const sugClear = p => p.evaluate(() => { const b = document.getElementById('c_trsug'), out = []; if (!b) return ['no list']; const br = b.getBoundingClientRect();
    const hit = (a, c) => Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1;
    for (const btn of b.querySelectorAll('button')) { const parts = [...btn.querySelectorAll('.pl-ic, b, .cm-badge, .cm-trkm')].map(e => [e, e.getBoundingClientRect()]);
      for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) if (!parts[i][0].contains(parts[j][0]) && hit(parts[i][1], parts[j][1])) out.push(`${parts[i][0].textContent.slice(0, 20)} / ${parts[j][0].textContent.slice(0, 20)}`);
      for (const [e, r] of parts) { if (r.right > br.right + 0.5 || r.left < br.left - 0.5) out.push('outside: ' + e.textContent.slice(0, 24));
        const t = e.firstChild && e.firstChild.nodeType === 3 ? e.firstChild : null;
        if (t) for (const m of e.textContent.matchAll(/[\p{L}\p{N}'’·-]{4,}/gu)) { const g = document.createRange(); g.setStart(t, m.index); g.setEnd(t, m.index + m[0].length); if (g.getClientRects().length > 1) out.push('word broken: ' + m[0]); } } }
    if (document.documentElement.scrollWidth > innerWidth) out.push('sideways scroll');
    return out; });
  // The step's own parts: nothing touches anything, nothing outside the step, no sideways scroll.
  const stepClear = p => rowClash(p, '.cm-body, main', ['h3.cm-h', '.cm-hl', '.cm-trfind label', '#c_trq', '.cm-trold', '.cm-stopadd input', '.cm-stopadd button', '.cm-found .cm-badge', '.cm-found b', '.cm-trfacts span', '.cm-trfacts a']);
  const stationsSaved = saved => { let st = null; for (const b of saved) { try { st = JSON.parse(b).draft.content.files.transport.stations || st; } catch (e) { /* another save */ } } return st; };
  const openCard = p => p.evaluate(() => { const c = [...document.querySelectorAll('details.cmi[open]')].pop(); return c ? { head: c.querySelector('summary').textContent.replace(/\s+/g, ' ').trim(), text: c.textContent.replace(/\s+/g, ' '), badges: [...c.querySelectorAll('.cm-found .cm-badge')].map(x => x.textContent), refresh: !!c.querySelector('[data-trlines]'), tag: !!c.querySelector('[data-p$="/tag"]'), what: !!c.querySelector('[data-p$="/what"]'), link: (c.querySelector('.cm-trfacts a') || {}).href || '' } : null; });

  for (const [w, h, tag, lang] of [[1280, 860, '1280 px', 'en'], [360, 780, '360 px', 'en'], [1280, 860, '1280 px, French', 'fr'], [360, 780, '360 px, French', 'fr']]) {
    const fr = lang === 'fr', { ctx, p, errors } = await open(browser, G0, w, h, fr ? { 'porta-lang-v1': 'fr' } : {}), saved = [], asked = [];
    p.on('request', r => { const u = r.url(); if (r.method() === 'PATCH' && /\/rest\/v1\/guides/.test(u)) saved.push(r.postData()); if (/\/api\/places|guide_jobs/.test(u)) asked.push(u); });
    await p.goto('http://editor.test/#transport'); await ready(p); await settle(p, 400);
    const heads = await p.$$eval('h3.cm-h', e => e.map(x => x.textContent.trim()));
    ok(`trains, ${tag}: the step goes mode by mode, each under its heading with a line on what goes there`, cmpSame(heads.slice(-3), fr ? ['Taxi', 'Trains', 'Transports publics'] : ['Taxi', 'Trains', 'Public transport']) && (await p.$$('.cm-hl')).length === 3, JSON.stringify(heads));
    ok(`trains, ${tag}: our file of stations is loaded once, when the step opens`, ctx.stations === 1, String(ctx.stations));
    ok(`trains, ${tag}: the old way is hidden behind "Not in the list?"; public transport has its own field and no select`, !(await p.$('#c_stopq_train')) && !(await p.$('#c_stopq_bus')) && !!(await p.$('#c_spq')) && !(await p.$('#c_stopmode, select#c_stopmode')) && !!(await p.$('[data-trold]')));
    if (!fr) { await p.locator('.cm-trfind:has(#c_trq)').scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SHOTS, `trains-empty-${w}.png`) }); }
    // Typing: accents and capitals aside, the nearest first, with its lines and distance, and nothing asked of anyone.
    asked.length = 0; await p.click('#c_trq');
    for (const [typed, first] of [['vendr', 'El Vendrell'], ['SANT VIC', 'Sant Vicenç de Calders'], ['camp de t', 'Camp de Tarragona'], ['sant vicenc de c', 'Sant Vicenç de Calders']]) {
      await p.fill('#c_trq', ''); await p.locator('#c_trq').pressSequentially(typed, { delay: 15 }); await settle(p, 150, { net: false });
      const l = await sugNow(p);
      ok(`trains, ${tag}: "${typed}" offers ${first} first, with its lines and its distance`, l.length && l[0].n === first && l[0].badges.length > 0 && /^\d+\s?km$/.test(l[0].km.replace(/ /, ' ')) && l[0].icon, JSON.stringify(l.slice(0, 2)));
    }
    { await p.fill('#c_trq', ''); await p.locator('#c_trq').pressSequentially('vendr', { delay: 15 }); await settle(p, 150, { net: false });
      const l = await sugNow(p); ok(`trains, ${tag}: El Vendrell's line is R4, about 9 km away`, !!l[0] && cmpSame(l[0].badges, ['R4']) && /^9\s?km$/.test(l[0].km.replace(/ /, ' ')), JSON.stringify(l[0]));
      ok(`trains, ${tag}: nothing in the list overlaps, is cut, or breaks a word`, !(await sugClear(p)).length, (await sugClear(p)).join('; ')); }
    await p.locator('#c_trq').scrollIntoViewIfNeeded(); await settle(p, 150); await p.screenshot({ path: join(SHOTS, `trains-typing-${lang}-${w}.png`) });
    // Picking: with the keyboard on a desktop, a tap on a phone.
    if (w > 900) await p.keyboard.press('Enter'); else await p.click('#c_trsug button');
    await settle(p, 1300);
    const card = await openCard(p), st = (stationsSaved(saved) || [])[0];
    ok(`trains, ${tag}: picking adds El Vendrell at once, opened, with its line and journey time`, !!card && /Vendrell/.test(card.head) && cmpSame(card.badges, ['R4']) && /Barcelona Sants 1 h 25/.test(card.text) && (fr ? /Des horaires de Renfe, données du 16 nov\. 2026/ : /From Renfe's timetables, data of 16 Nov 2026/).test(card.text), card && card.text.slice(0, 160));
    ok(`trains, ${tag}: its distance, minutes by car and timetable link are there, and no "Refresh the lines"`, !!card && (fr ? /À 9.km de la maison, environ 11.min en voiture/ : /9 km from the house, about 11 min by car/).test(card.text) && /rodalies\.gencat\.cat/.test(card.link) && !card.refresh && card.tag && card.what, card && card.text.slice(0, 300));
    ok(`trains, ${tag}: it is saved as the generator writes it: Renfe's id, its lines, credited to Renfe, no Google id, no verdict yet`, !!st && st.id === 'st72201' && st.mode === 'train' && st.src && st.src.from === 'renfe' && /^\d{4}-\d\d-\d\d$/.test(st.src.at) && !st.gid && !st.pos && cmpSame(st.badges, [{ t: 'R4', c: '#F7A30D', ink: true }]) && Object.values(st.tag).every(x => x === '') && st.km === 9 && st.min === 11, JSON.stringify(st && { id: st.id, src: st.src, badges: st.badges, tag: st.tag }));
    ok(`trains, ${tag}: no request to Google or the worker while typing and picking`, !asked.length, asked.join(' '));
    if (!fr) { await p.locator('details.cmi[open]').last().scrollIntoViewIfNeeded(); await settle(p, 150); await p.screenshot({ path: join(SHOTS, `trains-added-${w}.png`) }); }
    // Not offered twice.
    await p.click('#c_trq'); await p.fill('#c_trq', ''); await p.locator('#c_trq').pressSequentially('vendr', { delay: 15 }); await settle(p, 150, { net: false });
    { const l = await sugNow(p), msg = await textNow(p, '#c_trmsg');
      ok(`trains, ${tag}: a station already in the guide is not offered again, and the field says so`, !l.some(x => x.n === 'El Vendrell') && (fr ? /Déjà dans votre guide/ : /Already in your guide/).test(msg), JSON.stringify(l) + ' ' + msg); }
    // The two others: three stations.
    for (const typed of ['sant vic', 'camp de t']) { await p.fill('#c_trq', ''); await p.locator('#c_trq').pressSequentially(typed, { delay: 15 }); await settle(p, 150, { net: false }); await p.click('#c_trsug button'); await settle(p, 1300); await p.click('#c_trq'); }
    { const S = stationsSaved(saved) || [];
      ok(`trains, ${tag}: three stations, each from the file, Camp de Tarragona with its high speed trains and Renfe's timetable`, cmpSame(S.map(x => x.id), ['st72201', 'st71600', 'st04104']) && S[2].badges.some(b => b.t === 'AVE') && S[2].link === 'https://www.renfe.com/', JSON.stringify(S.map(x => x.id))); }
    await p.keyboard.press('Escape');
    ok(`trains, ${tag}: nothing in the step overlaps, nothing sticks out, no sideways scroll`, !(await stepClear(p)).length, (await stepClear(p)).join('; '));
    if (!fr) { await p.evaluate(() => document.querySelectorAll('details.cmi[open]').forEach(d => { d.open = false; d.dataset.shut = '1'; })); await settle(p, 200);
      await p.evaluate(() => { const h = [...document.querySelectorAll('h3.cm-h')].find(x => x.textContent.trim() === 'Trains'); if (h) h.scrollIntoView({ block: 'start' }); scrollBy(0, -20); }); await settle(p, 150);
      await p.screenshot({ path: join(SHOTS, `trains-three-${w}.png`) });
      await p.evaluate(() => document.querySelectorAll('details.cmi[data-shut]').forEach(d => { d.open = true; delete d.dataset.shut; })); await settle(p, 200); }   // a closed card keeps its boxes in Chrome: open again for the checks below
    else await p.screenshot({ path: join(SHOTS, `trains-three-fr-${w}.png`), fullPage: true });
    // "Not in the list?" opens the old way for a station Renfe does not run.
    await p.click('[data-trold]'); await settle(p, 200);
    ok(`trains, ${tag}: "Not in the list?" opens the old way (a name or a Google Maps link), for a train station`, !!(await p.$('#c_stopq_train')) && !!(await p.$('[data-stopadd="train"]')) && (await p.evaluate(() => document.activeElement && document.activeElement.id)) === 'c_stopq_train');
    ok(`trains, ${tag}: with the old way open, nothing overlaps`, !(await stepClear(p)).length, (await stepClear(p)).join('; '));
    ok(`trains, ${tag}: the stations file was loaded once in all`, ctx.stations === 1, String(ctx.stations));
    ok(`trains, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // Never an empty form (the coordinator's review, 16 Nov 2026): with no train station, the rule's stations wait under "Near
  // your house", each with its role's words, a tap adding it with those words as its verdict; with one, the others are the
  // list when the field is focused and empty. The field's example is the nearest station. Closed rows show coloured badges.
  const M2 = join(SHOTS, 'maker2'); mkdirSync(M2, { recursive: true });
  const nearNow = (p, sel) => p.evaluate(sel => [...document.querySelectorAll(sel + ' button')].map(e => ({ n: (e.querySelector('b') || {}).textContent, badges: e.querySelectorAll('.cm-badge').length, km: (e.querySelector('.cm-trkm') || {}).textContent || '', role: (e.querySelector('.cm-trrole') || {}).textContent || '' })), sel);
  const ROLE = { en: ['Closest', 'Faster', 'High speed'], fr: ['La plus proche', 'Plus rapide', 'Grande vitesse'] };
  for (const [w, h, tag, lang] of [[1280, 860, '1280 px', 'en'], [360, 780, '360 px', 'en'], [1280, 860, '1280 px, French', 'fr'], [360, 780, '360 px, French', 'fr']]) {
    const fr = lang === 'fr', { ctx, p, errors } = await open(browser, G0, w, h, fr ? { 'porta-lang-v1': 'fr' } : {}), saved = [], asked = [];
    p.on('request', r => { const u = r.url(); if (r.method() === 'PATCH' && /\/rest\/v1\/guides/.test(u)) saved.push(r.postData()); if (/\/api\/places\?(?!probe)|guide_jobs/.test(u) && !/"what":"(taxis|apps)"/.test(r.postData() || '') && !/id=eq\.(job-taxis|undefined)/.test(u)) asked.push(u); });
    await p.goto('http://editor.test/#transport'); await ready(p); await settle(p, 400);
    const near = await nearNow(p, '#c_trnear .cm-nearl');
    ok(`near your house, ${tag}: with no train station, the rule's three stations are offered without typing, with their lines, distance and role`, cmpSame(near.map(x => x.n), ['El Vendrell', 'Sant Vicenç de Calders', 'Camp de Tarragona']) && cmpSame(near.map(x => x.role), ROLE[lang]) && near.every(x => x.badges > 0 && /^\d+\s?km$/.test(x.km.replace(/ /, ' '))) && /Near your house|Près de chez vous/.test(await textNow(p, '.cm-trnh')), JSON.stringify(near));
    ok(`near your house, ${tag}: the field's example is the nearest station`, (await p.getAttribute('#c_trq', 'placeholder')) === (fr ? 'Son nom, comme El Vendrell' : 'Its name, like El Vendrell'), await p.getAttribute('#c_trq', 'placeholder'));
    ok(`near your house, ${tag}: nothing in the block overlaps, is cut, or breaks a word`, !(await boxClear(p, '#c_trnear .cm-nearl button', '.pl-ic, b, .cm-badge, .cm-trkm, .cm-trrole')).length && !(await boxClear(p, '.cm-trnear', '.cm-trnh, .hint, .cm-nearl')).length, (await boxClear(p, '#c_trnear .cm-nearl button', '.pl-ic, b, .cm-badge, .cm-trkm, .cm-trrole')).join('; '));
    await p.locator('#c_trnear').scrollIntoViewIfNeeded(); await settle(p, 150); await p.screenshot({ path: join(M2, `near-${lang}-${w}.png`) });
    await p.click('#c_trnear [data-trnear="0"]'); await settle(p, 1300);
    { const S = stationsSaved(saved) || [];
      ok(`near your house, ${tag}: a tap adds El Vendrell at once, with its role's words as its verdict, and asks no one`, S.length === 1 && S[0].id === 'st72201' && S[0].tag.en === 'Closest' && S[0].tag.fr === 'La plus proche' && S[0].src.from === 'renfe' && !asked.length && !(await p.$('#c_trnear .cm-trnear')), JSON.stringify(S.map(x => [x.id, x.tag && x.tag.en])) + asked.join(' ')); }
    // The guide has a station now: the others are the list when the field is focused and empty.
    await p.click('#c_trq'); await settle(p, 300, { net: false });
    const l = await sugNow(p), roles = await nearNow(p, '#c_trsug');
    ok(`near your house, ${tag}: the field focused and empty lists the two others, with their roles`, cmpSame(l.map(x => x.n), ['Sant Vicenç de Calders', 'Camp de Tarragona']) && cmpSame(roles.map(x => x.role), ROLE[lang].slice(1)), JSON.stringify(roles));
    ok(`near your house, ${tag}: nothing in that list overlaps, is cut, or breaks a word`, !(await sugClear(p)).length && !(await boxClear(p, '#c_trsug button', '.pl-ic, b, .cm-badge, .cm-trkm, .cm-trrole')).length, (await boxClear(p, '#c_trsug button', '.pl-ic, b, .cm-badge, .cm-trkm, .cm-trrole')).join('; '));
    await p.locator('#c_trq').scrollIntoViewIfNeeded(); await settle(p, 150); await p.screenshot({ path: join(M2, `focused-empty-${lang}-${w}.png`) });
    if (w > 900) await p.keyboard.press('Enter'); else await p.click('#c_trsug button'); await settle(p, 1300);
    { const S = stationsSaved(saved) || []; ok(`near your house, ${tag}: picked from that list, Sant Vicenç keeps "Faster" as its verdict`, S.length === 2 && S[1].id === 'st71600' && S[1].tag.en === 'Faster', JSON.stringify(S.map(x => [x.id, x.tag && x.tag.en]))); }
    // The closed rows: the lines as coloured badges, wrapping cleanly.
    await p.evaluate(() => document.querySelectorAll('details.cmi[open]').forEach(d => { d.open = false; })); await settle(p, 200);
    // The station cards by where they write (a word of the summary is in the guide's own language, Spanish for some).
    const rows = await p.evaluate(() => [...document.querySelectorAll('details.cmi[data-open^="files/transport/stations/"]')].map(d => ({ n: d.querySelector('summary b').textContent, badges: [...d.querySelectorAll('summary .cm-cbadges .cm-badge')].map(b => [b.textContent, getComputedStyle(b).backgroundColor, Math.round(b.getBoundingClientRect().width)]), meta: (d.querySelector('summary small') || {}).textContent })));
    ok(`closed rows, ${tag}: each station shows its lines as coloured badges, not as text`, rows.length === 2 && rows[1].badges.length === 7 && rows[1].badges.every(b => b[1] !== 'rgba(0, 0, 0, 0)' && b[2] < 90) && new Set(rows[1].badges.map(b => b[2])).size > 1 && !/R2 Sud|R15/.test(rows[1].meta || ''), JSON.stringify(rows));
    ok(`closed rows, ${tag}: nothing in a closed row overlaps, sticks out, is cut, or breaks a word`, !(await boxClear(p, 'details.cmi:not([open]) > summary', 'b, small, .cm-badge, .chev')).length, (await boxClear(p, 'details.cmi:not([open]) > summary', 'b, small, .cm-badge, .chev')).join('; '));
    if (!fr) { await p.evaluate(() => { if (document.activeElement) document.activeElement.blur(); const h = [...document.querySelectorAll('h3.cm-h')].find(x => x.textContent.trim() === 'Trains'); if (h) h.scrollIntoView({ block: 'start' }); scrollBy(0, -20); }); await settle(p, 400); await p.screenshot({ path: join(M2, `closed-rows-${w}.png`) }); }
    ok(`near your house, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // Ca La Kimberly's stations written by hand: their closed rows show their badges too, cleanly.
  for (const [w, h] of [[1280, 860], [360, 780]]) {
    const { ctx, p, errors } = await open(browser, E, w, h);
    await p.goto('http://editor.test/#transport'); await ready(p); await settle(p, 400);
    const n = await p.$$eval('details.cmi:not([open]) > summary .cm-cbadges .cm-badge', e => e.filter(b => b.getBoundingClientRect().width < 140).length);   // each badge as wide as its words, never a bar across the row
    ok(`closed rows, Ca La Kimberly, ${w} px: its hand-written stations show their 14 badges, nothing overlapping or cut`, n === 14 && !(await boxClear(p, 'details.cmi:not([open]) > summary', 'b, small, .cm-badge, .chev')).length, `${n} ${(await boxClear(p, 'details.cmi:not([open]) > summary', 'b, small, .cm-badge, .chev')).join('; ')}`);
    await p.evaluate(() => { const h = [...document.querySelectorAll('h3.cm-h')].find(x => x.textContent.trim() === 'Trains'); if (h) h.scrollIntoView({ block: 'start' }); scrollBy(0, -20); }); await settle(p, 150); await p.screenshot({ path: join(M2, `closed-rows-clk-${w}.png`) });
    ok(`closed rows, Ca La Kimberly, ${w} px: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // No position, or a house outside Spain: nothing offered, the empty line stays, the example is plain.
  for (const [lat, lng, what] of [[0, 0, 'no house position'], [48.8566, 2.3522, 'a house in Paris']]) {
    const c1 = JSON.parse(JSON.stringify(c0)); c1.files.house = { ...c1.files.house, lat, lng };
    const { ctx, p, errors } = await open(browser, { ...E, content: c1 }, 360, 780);
    await p.goto('http://editor.test/#transport'); await ready(p); await settle(p, 400); await p.click('#c_trq'); await settle(p, 300, { net: false });
    ok(`near your house, ${what}: nothing offered, "No train station yet." stays, the example is "Its name"`, !(await p.$('.cm-trnear')) && /No train station yet/.test(await textNow(p, '#c_trnear')) && (await p.getAttribute('#c_trq', 'placeholder')) === 'Its name' && !(await sugNow(p)).length && !errors.length, (await p.getAttribute('#c_trq', 'placeholder')) + errors.join(' | '));
    await ctx.close();
  }
  // iryo and Ouigo (16 Nov 2026): a high speed station added queues the worker's check once, silently; its answer puts the
  // two companies' badges on the station where it stands; El Vendrell (no high speed) queues nothing; a failure says nothing.
  const BR = join(SHOTS, 'brands'); mkdirSync(BR, { recursive: true });
  const fakeJobs = (ctx, state) => ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), route => { const req = route.request();
    if (req.method() === 'POST') { const b = JSON.parse(req.postData() || '{}'); if (['taxis', 'apps'].includes((b.params || {}).what)) return json(route, [{ id: 'job-taxis' }]); state.posted.push(b); return json(route, [{ id: 'job-br-' + state.posted.length }]); }   // the step's taxis job: gTaxis
    if (/id=eq\.job-taxis/.test(req.url())) return json(route, [{ status: 'done', result: { taxis: [] } }]);
    state.polled++;
    if (state.mode === 'failed') return json(route, [{ status: 'failed', message: 'Something went wrong', result: null }]);
    if (!state.release) return json(route, [{ status: 'running', message: 'Checking other train companies', result: null }]);
    return json(route, [{ status: 'done', message: '2 companies checked', result: { stations: { st04104: { badges: [{ t: 'AVE', c: '#001F4C', ink: false }, { t: 'Euromed', c: '#5B2C83', ink: false }, { t: 'Avant', c: '#5B2C83', ink: false }, { t: 'Intercity', c: '#5B2C83', ink: false }, { t: 'iryo', c: '#E20613', ink: false, by: 'brand' }, { t: 'Ouigo', c: '#E50A70', ink: false, by: 'brand' }], brands: { at: '2026-11-16' } } } } }]); });
  const campCard = p => p.evaluate(() => { const d = [...document.querySelectorAll('details.cmi')].find(x => /Camp de Tarragona/.test(x.querySelector('summary').textContent)); if (!d) return null;
    const col = e => getComputedStyle(e).backgroundColor;
    return { open: d.open, text: d.textContent.replace(/\s+/g, ' '), row: [...d.querySelectorAll('summary .cm-cbadges .cm-badge')].map(b => [b.textContent, col(b)]), inside: [...d.querySelectorAll('.cm-found .cm-badge')].map(b => [b.textContent, col(b)]),
      busy: !!d.querySelector('button[disabled], .spin, .spinner, [aria-busy="true"]') || /Looking|Checking|Cherch|Comprov|Buscando|Recherche/i.test(d.textContent) }; });
  const IRYO = ['iryo', 'rgb(226, 6, 19)'], OUIGO = ['Ouigo', 'rgb(229, 10, 112)'];
  for (const [w, h, tag, lang] of [[1280, 860, '1280 px', 'en'], [360, 780, '360 px', 'en'], [1280, 860, '1280 px, French', 'fr'], [360, 780, '360 px, French', 'fr']]) {
    const fr = lang === 'fr', { ctx, p, errors } = await open(browser, G0, w, h, fr ? { 'porta-lang-v1': 'fr' } : {}), state = { posted: [], polled: 0, release: false, mode: 'done' };
    await fakeJobs(ctx, state);
    await p.goto('http://editor.test/#transport'); await ready(p); await settle(p, 400);
    await p.click('#c_trq'); await p.locator('#c_trq').pressSequentially('camp de t', { delay: 15 }); await settle(p, 150, { net: false });
    if (w > 900) await p.keyboard.press('Enter'); else await p.click('#c_trsug button');
    await settle(p, 1300);
    const c0 = await campCard(p);
    ok(`iryo and Ouigo, ${tag}: adding Camp de Tarragona queues the check once, with the right params`, state.posted.length === 1 && state.posted[0].kind === 'find-transport' && cmpSame(state.posted[0].params, { what: 'brands', id: 'st04104' }), JSON.stringify(state.posted));
    ok(`iryo and Ouigo, ${tag}: no waiting state while it runs (no "Looking", no spinner, no disabled button)`, !!c0 && c0.open && !c0.busy && !c0.inside.some(b => /iryo|Ouigo/.test(b[0])) && !(await p.$('.cm-trs [disabled], #c_trq[disabled]')), JSON.stringify(c0 && { busy: c0.busy, inside: c0.inside }));
    await p.locator('details.cmi[open]').last().scrollIntoViewIfNeeded(); await settle(p, 150); await p.screenshot({ path: join(BR, `added-${lang}-${w}.png`) });
    // The host types in the card while it runs: the answer must keep the text and the focus.
    const what = 'details.cmi[open] textarea';
    await p.locator(what).first().click(); await p.keyboard.type('Book ahead');
    state.release = true;
    await p.waitForFunction(() => [...document.querySelectorAll('details.cmi .cm-found .cm-badge')].some(b => b.textContent === 'Ouigo'), null, { timeout: 15000 }).catch(() => {});
    await settle(p, 300, { net: false });
    const c1 = await campCard(p), focus = await p.evaluate(() => { const a = document.activeElement; return a ? { tag: a.tagName, value: a.value, inCard: !!a.closest('details.cmi[open]') } : null; });
    ok(`iryo and Ouigo, ${tag}: the answer puts iryo and Ouigo on the opened card in their colours, with the date of the check`, !!c1 && c1.open && cmpSame(c1.inside.slice(-2), [IRYO, OUIGO]) && (fr ? /iryo et Ouigo.:.vérifié le 16.nov\. 2026/ : /iryo and Ouigo: checked on 16.Nov 2026/).test(c1.text), JSON.stringify(c1 && { inside: c1.inside, text: c1.text.slice(0, 260) }));
    ok(`iryo and Ouigo, ${tag}: a field being typed in keeps its text and its focus`, !!focus && focus.tag === 'TEXTAREA' && /Book ahead/.test(focus.value) && focus.inCard, JSON.stringify(focus));
    ok(`iryo and Ouigo, ${tag}: nothing in the opened card overlaps or is cut`, !(await boxClear(p, 'details.cmi[open] .cm-found', 'b, .hint, .cm-badge, .cm-to li, .cm-trfacts span, .cm-trfacts a')).length, (await boxClear(p, 'details.cmi[open] .cm-found', 'b, .hint, .cm-badge, .cm-to li, .cm-trfacts span, .cm-trfacts a')).join('; '));
    await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.locator('details.cmi[open] .cm-found').last().scrollIntoViewIfNeeded(); await settle(p, 150); await p.screenshot({ path: join(BR, `opened-${lang}-${w}.png`) });
    // El Vendrell, no high speed: nothing queued.
    await p.click('#c_trq'); await p.fill('#c_trq', ''); await p.locator('#c_trq').pressSequentially('vendr', { delay: 15 }); await settle(p, 150, { net: false }); await p.click('#c_trsug button'); await settle(p, 1300);
    ok(`iryo and Ouigo, ${tag}: adding El Vendrell (no high speed) queues nothing`, state.posted.length === 1, JSON.stringify(state.posted.map(x => x.params)));
    await p.evaluate(() => { document.querySelectorAll('details.cmi[open]').forEach(d => { d.open = false; }); if (document.activeElement) document.activeElement.blur(); }); await settle(p, 300);
    const c2 = await campCard(p);
    ok(`iryo and Ouigo, ${tag}: the closed row shows iryo and Ouigo in their colours, nothing overlapping or cut`, !!c2 && cmpSame(c2.row.slice(-2), [IRYO, OUIGO]) && !(await boxClear(p, 'details.cmi:not([open]) > summary', 'b, small, .cm-badge, .chev')).length, JSON.stringify(c2 && c2.row) + (await boxClear(p, 'details.cmi:not([open]) > summary', 'b, small, .cm-badge, .chev')).join('; '));
    await p.evaluate(() => { const h = [...document.querySelectorAll('h3.cm-h')].find(x => x.textContent.trim() === 'Trains'); if (h) h.scrollIntoView({ block: 'start' }); scrollBy(0, -20); }); await settle(p, 200); await p.screenshot({ path: join(BR, `closed-${lang}-${w}.png`) });
    ok(`iryo and Ouigo, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // The check failing: nothing said, nothing changed.
  { const { ctx, p, errors } = await open(browser, G0, 360, 780), state = { posted: [], polled: 0, release: true, mode: 'failed' };
    await fakeJobs(ctx, state);
    await p.goto('http://editor.test/#transport'); await ready(p); await settle(p, 400);
    await p.click('#c_trq'); await p.locator('#c_trq').pressSequentially('camp de t', { delay: 15 }); await settle(p, 150, { net: false }); await p.click('#c_trsug button'); await settle(p, 1300);
    const before = await campCard(p);
    for (let i = 0; i < 30 && !state.polled; i++) await new Promise(r => setTimeout(r, 300));
    await settle(p, 600, { net: false });
    const after = await campCard(p);
    ok('iryo and Ouigo: a failed check changes nothing and says nothing', state.polled >= 1 && !!after && cmpSame(after.inside, before.inside) && !/iryo|Ouigo|wrong|failed|Did not work/i.test(after.text) && !errors.length, `${state.polled} ${JSON.stringify(after && after.inside)} ${errors.join(' | ')}`);
    await ctx.close(); }
  // Ca La Kimberly as it is: its stations written by hand keep their "Refresh the lines", and El Vendrell, already there
  // under another id, is not offered again.
  { const { ctx, p, errors } = await open(browser, E, 360, 780);
    await p.goto('http://editor.test/#transport'); await ready(p); await settle(p, 400);
    await p.click('#c_trq'); await p.locator('#c_trq').pressSequentially('vendr', { delay: 15 }); await settle(p, 300, { net: false });
    const l = await sugNow(p), msg = await textNow(p, '#c_trmsg');
    ok('trains, a guide with stations written by hand: El Vendrell is not offered again', !l.some(x => x.n === 'El Vendrell') && /Already in your guide/.test(msg), JSON.stringify(l) + ' ' + msg);
    ok('trains, a guide with stations written by hand: they keep "Refresh the lines"', (await p.$$('[data-trlines]')).length === 3);
    ok('trains, a guide with stations written by hand: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // The file not loading: the field says so, and "Not in the list?" still works.
  { const { ctx, p, errors } = await open(browser, G0, 360, 780); ctx.stationsDown = true;
    await p.goto('http://editor.test/#transport'); await ready(p); await settle(p, 400);
    await p.click('#c_trq'); await p.locator('#c_trq').pressSequentially('vendr', { delay: 15 }); await settle(p, 300);
    const msg = await textNow(p, '#c_trmsg');
    ok('trains, the stations file failing to load: no list, the field says to use "Not in the list?", no error', !(await sugNow(p)).length && /could not be loaded/.test(msg) && !errors.length, msg + errors.join(' | '));
    await ctx.close(); }
}

// Taxis found for the host (16 Nov 2026): the builder's "Taxis near your house" from the research of the area (the nearest
// ticked, with the mark of what we filled in; untick, tick another, the typed one beside it; nothing before the research;
// the ticks kept in the answers) and the editor's "Near your house" for taxis (one tap adds one, opened, with its source
// line; the guide's own number not offered; the job failing shows nothing). Made-up taxis and numbers around each house.
async function gTaxis() {
  const TX_DIR = join(SHOTS, 'taxis'); mkdirSync(TX_DIR, { recursive: true });
  const JID = '00000000-0000-0000-0000-0000000ta711';
  const around = (h, km, i, more = {}) => ({ id: 'tx-rec-' + i, name: `Taxi Prova ${i}`, phone: `+34 900 000 0${String(i).padStart(2, '0')}`, town: 'Provaville', lat: +h.lat + km * 0.008993, lng: +h.lng, km: Math.round(km * 1.3), web: '', ...more });
  // The research's taxis for a house: five within 15 km (out of order), one past it, one a second listing of the nearest.
  const FAKE = h => [around(h, 6, 3), around(h, 2, 1), around(h, 9, 4), around(h, 4, 2), around(h, 12, 5), around(h, 18, 6), around(h, 3, 7, { phone: '+34 900 000 001' })];
  const AX_FOUND = [{ id: 'uber', name: 'Uber', link: 'https://www.uber.com/', src: { from: 'search', at: '2026-11-15' } }, { id: 'cabify', name: 'Cabify', link: 'https://cabify.com/', src: { from: 'search', at: '2026-11-15' } }];
  const rows = p => p.evaluate(() => [...document.querySelectorAll('#txf .tx-row')].map(r => ({ n: r.querySelector('b').textContent, l: r.querySelector('small').textContent, on: r.querySelector('input').checked })));
  // ---- The builder ----
  for (const [w, h, tag, lang] of [[1280, 860, '1280 px', 'en'], [360, 780, '360 px', 'en'], [1280, 860, '1280 px, French', 'fr'], [360, 780, '360 px, French', 'fr']]) {
    const fr = lang === 'fr', ans = { ...B.answers, _researchJob: JID, taxi: '' }; delete ans.taxis; delete ans._taxisTouched;
    const { ctx, p, errors } = await open(browser, { ...B, answers: ans }, w, h, fr ? { 'porta-lang-v1': 'fr' } : {}); let job = { status: 'running', result: null };
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => r.request().method() === 'POST' ? json(r, [{ id: JID, status: 'queued' }]) : json(r, [job]));
    await p.goto('http://editor.test/#transport'); await ready(p); await settle(p, 400);
    ok(`taxis, builder, ${tag}: before the research answers, the taxi field alone as before, nothing waiting`, !(await p.$('#txf')) && !!(await p.$('#f_taxi')) && !/looking|cherch|buscando|buscant/i.test(await textNow(p, '#f_taxi', '')) && !(Array.isArray((await stored(p)).taxis)));
    job = { status: 'running', result: { taxis: FAKE(A0), apps: AX_FOUND } };
    await p.waitForSelector('#txf', { timeout: 15000 }).catch(() => {}); await settle(p, 1300, { net: false });
    const r1 = await rows(p), A1 = await stored(p);
    ok(`taxis, builder, ${tag}: "Taxis near your house" comes by itself, 4 rows nearest first, one per number, none past 15 km`, cmpSame(r1.map(x => x.n), ['Taxi Prova 1', 'Taxi Prova 2', 'Taxi Prova 3', 'Taxi Prova 4']) && r1.every(x => /Provaville · \d+.km/.test(x.l)), JSON.stringify(r1));
    ok(`taxis, builder, ${tag}: the nearest is ticked for the host, marked as filled in for them, and kept in the answers at once`, r1[0].on && r1.slice(1).every(x => !x.on) && !!(await p.$('#l_txf .frm.sug')) && Array.isArray(A1.taxis) && A1.taxis.length === 1 && A1.taxis[0].id === 'tx-rec-1' && A1.taxis[0].phone, JSON.stringify(A1.taxis));
    ok(`taxis, builder, ${tag}: the field is now for another taxi`, fr ? /Un autre taxi/.test(await textNow(p, 'label[for="f_taxi"]')) : /Another taxi: name and number/.test(await textNow(p, 'label[for="f_taxi"]')), await textNow(p, 'label[for="f_taxi"]'));
    ok(`taxis, builder, ${tag}: nothing in the list overlaps, sticks out, is cut, or breaks a word`, !(await boxClear(p, '#txf .tx-row', 'input, b, small')).length, (await boxClear(p, '#txf .tx-row', 'input, b, small')).join('; '));
    await p.locator('#txf').scrollIntoViewIfNeeded(); await settle(p, 150); await p.screenshot({ path: join(TX_DIR, `builder-${lang}-${w}.png`) });
    // The ride apps under the taxis: all ticked for the host, marked, kept as ids at once; one unticked.
    { const ar = await p.evaluate(() => [...document.querySelectorAll('#axf .tx-row')].map(r => ({ n: r.querySelector('b').textContent, on: r.querySelector('input').checked })));
      ok(`ride apps, builder, ${tag}: "Ride apps that work near you" under the taxis, each ticked for the host, marked, kept at once`, cmpSame(ar, [{ n: 'Uber', on: true }, { n: 'Cabify', on: true }]) && !!(await p.$('#l_axf .frm.sug')) && cmpSame((await stored(p)).apps, ['uber', 'cabify']) && (await p.evaluate(() => { const a = document.getElementById('axf'), f = document.getElementById('f_taxi'); return !!a && !!f && (f.compareDocumentPosition(a) & 4) > 0; })), JSON.stringify(ar));
      ok(`ride apps, builder, ${tag}: nothing in it overlaps or is cut`, !(await boxClear(p, '#axf .tx-row', 'input, b, small')).length, (await boxClear(p, '#axf .tx-row', 'input, b, small')).join('; '));
      await p.locator('#axf').scrollIntoViewIfNeeded(); await settle(p, 150); await p.screenshot({ path: join(TX_DIR, `apps-builder-${lang}-${w}.png`) });
      await p.click('#axf .tx-row:nth-child(2) input'); await settle(p, 1300);
      ok(`ride apps, builder, ${tag}: unticked, Cabify leaves the answers and the mark goes`, cmpSame((await stored(p)).apps, ['uber']) && !(await p.$('#l_axf .frm'))); }
    await p.click('#txf .tx-row:nth-child(1) input'); await settle(p, 1300);
    ok(`taxis, builder, ${tag}: unticked, none is kept, and the mark goes`, cmpSame((await stored(p)).taxis, []) && !(await p.$('#l_txf .frm')), JSON.stringify((await stored(p)).taxis));
    await p.click('#txf .tx-row:nth-child(3) input'); await settle(p, 1300);
    ok(`taxis, builder, ${tag}: another one ticked is kept`, cmpSame(((await stored(p)).taxis || []).map(t => t.id), ['tx-rec-3']));
    await p.fill('#f_taxi', 'Taxi Mine 900 000 099'); await p.keyboard.press('Tab'); await settle(p, 1300);
    { const A2 = await stored(p); ok(`taxis, builder, ${tag}: the host's own taxi typed beside it, both kept`, A2.taxi === 'Taxi Mine 900 000 099' && cmpSame((A2.taxis || []).map(t => t.id), ['tx-rec-3']), JSON.stringify({ taxi: A2.taxi, taxis: (A2.taxis || []).map(t => t.id) })); }
    if (w > 900) { await settle(p, 500);   // the phone beside Getting around shows its page (1 Dec 2026; the Emergencies page until then)
      const ph = ((await inPhone(p, d => d.body.textContent)) || '').replace(/\s+/g, ' ');
      ok(`taxis, builder, ${tag}: the phone shows Getting around's page with the ticked taxi and the typed one`, /Taxi\s*Taxi Prova 3/.test(ph) && /Taxi Mine/.test(ph) && !!(await inPhone(p, d => !!d.querySelector('.pv-back'))), ph.slice(0, 200)); }
    // Back to the step: the ticks as the host left them.
    await p.goto('http://editor.test/#home'); await settle(p, 300); await p.goto('http://editor.test/#transport'); await settle(p, 500);
    { const r3 = await rows(p); ok(`taxis, builder, ${tag}: coming back, the ticks are as the host left them, without the mark`, cmpSame(r3.map(x => x.on), [false, false, true, false]) && !(await p.$('#l_txf .frm')), JSON.stringify(r3)); }
    ok(`taxis, builder, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // The research found none: the field alone, and nothing kept.
  { const ans = { ...B.answers, _researchJob: JID, taxi: '' }; delete ans.taxis;
    const { ctx, p, errors } = await open(browser, { ...B, answers: ans }, 360, 780);
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => json(r, [{ status: 'done', result: { taxis: [] } }]));
    await p.goto('http://editor.test/#transport'); await ready(p); await settle(p, 1500);
    ok('taxis, builder: none found, the field alone as before, nothing kept', !(await p.$('#txf')) && !Array.isArray((await stored(p)).taxis) && !errors.length);
    await ctx.close(); }
  // ---- The editor ----
  const mine = ((E.content.files.transport || {}).taxis || [])[0] || {}, H = E.content.files.house;
  const EF = () => [around(H, 3, 11), { ...around(H, 1, 10), phone: mine.phone || '+34 900 000 010' }, around(H, 5, 12), around(H, 8, 13)];
  for (const [w, h, tag, lang] of [[1280, 860, '1280 px', 'en'], [360, 780, '360 px', 'en'], [1280, 860, '1280 px, French', 'fr'], [360, 780, '360 px, French', 'fr']]) {
    const fr = lang === 'fr', { ctx, p, errors } = await open(browser, E, w, h, fr ? { 'porta-lang-v1': 'fr' } : {}), st = { posted: [], apps: [], release: false }, saved = [];
    p.on('request', r => { if (r.method() === 'PATCH' && /\/rest\/v1\/guides/.test(r.url())) saved.push(r.postData()); });
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => { if (r.request().method() === 'POST') { const b = JSON.parse(r.request().postData() || '{}'); if ((b.params || {}).what === 'apps') { st.apps.push(b); return json(r, [{ id: 'job-ax-1' }]); } st.posted.push(b); return json(r, [{ id: 'job-tx-1' }]); }
      if (/id=eq\.job-ax-1/.test(r.request().url())) return json(r, [{ status: 'done', message: '1 ride app near the house', result: { apps: [AX_FOUND[0]] } }]);
      return json(r, [st.release ? { status: 'done', message: '3 taxis found', result: { taxis: EF() } } : { status: 'running', message: 'Looking for taxis near the house', result: null }]); });
    await p.goto('http://editor.test/#transport'); await ready(p); await settle(p, 600);
    ok(`taxis, editor, ${tag}: the step asks once for the taxis near the house, with nothing shown while it runs`, st.posted.length === 1 && cmpSame(st.posted[0].params, { what: 'taxis' }) && st.posted[0].kind === 'find-transport' && !(await textNow(p, '#c_txnear')).trim() && !/Looking for taxis|Cherch|Buscando/.test(await p.innerText('body')), JSON.stringify(st.posted));
    st.release = true;
    await p.waitForSelector('#c_txnear .cm-txnear', { timeout: 12000 }).catch(() => {}); await settle(p, 200, { net: false });
    const near = await p.evaluate(() => [...document.querySelectorAll('#c_txnear button')].map(b => ({ n: b.querySelector('b').textContent, l: b.querySelector('small').textContent })));
    ok(`taxis, editor, ${tag}: "Near your house" lists the directory's taxis, not the one the guide has (same number)`, cmpSame(near.map(x => x.n), ['Taxi Prova 11', 'Taxi Prova 12', 'Taxi Prova 13']) && near.every(x => /Provaville\s*\d+.km/.test(x.l)) && /Near your house|Près de chez vous/.test(await textNow(p, '#c_txnear .cm-trnh')), JSON.stringify(near));
    ok(`taxis, editor, ${tag}: nothing in it overlaps, sticks out, is cut, or breaks a word`, !(await boxClear(p, '#c_txnear button', '.pl-ic, b, small, .cm-trkm')).length, (await boxClear(p, '#c_txnear button', '.pl-ic, b, small, .cm-trkm')).join('; '));
    await p.locator('#c_txnear').scrollIntoViewIfNeeded(); await settle(p, 150); await p.screenshot({ path: join(TX_DIR, `editor-near-${lang}-${w}.png`) });
    await p.click('#c_txnear button'); await settle(p, 1300);
    const card = await p.evaluate(() => { const d = [...document.querySelectorAll('details.cmi[open]')].find(x => /Taxi Prova 11/.test(x.querySelector('summary').textContent)); return d ? { head: d.querySelector('summary').textContent.replace(/\s+/g, ' ').trim(), src: (d.querySelector('.cm-txsrc') || {}).textContent || '', name: (d.querySelector('input[data-p$="/name/en"], input[data-p*="/name"]') || {}).value } : null; });
    let saved1 = null; for (const b of saved) { try { saved1 = JSON.parse(b).draft.content.files.transport.taxis.find(t => /Taxi Prova 11/.test(t.name.en)) || saved1; } catch (e) { /* another save */ } }
    ok(`taxis, editor, ${tag}: one tap adds it, opened, its number written as the guide's, with where it came from`, !!card && /900 00 00 11/.test(card.head) && (fr ? /D’après un annuaire ouvert|un annuaire ouvert/ : /From an open directory, \d+/).test(card.src) && !!saved1 && saved1.src && saved1.src.from === 'overture' && saved1.src.id === 'tx-rec-11' && saved1.phone === '900 00 00 11' && Object.values(saved1.what).every(x => x === ''), JSON.stringify({ card, saved: saved1 && { phone: saved1.phone, src: saved1.src } }));
    ok(`taxis, editor, ${tag}: it is no longer offered`, !(await p.evaluate(() => [...document.querySelectorAll('#c_txnear button b')].some(b => b.textContent === 'Taxi Prova 11'))));
    ok(`taxis, editor, ${tag}: the opened taxi overlaps nothing`, !(await boxClear(p, 'details.cmi[open] .cmb', '.cm-txsrc, label, input, textarea')).length, (await boxClear(p, 'details.cmi[open] .cmb', '.cm-txsrc, label, input, textarea')).join('; '));
    await p.locator('details.cmi[open]').first().scrollIntoViewIfNeeded(); await settle(p, 150); await p.screenshot({ path: join(TX_DIR, `editor-opened-${lang}-${w}.png`) });
    // The ride apps: a switch for each; the one that works near the house says so; on writes it, off removes it.
    await p.waitForFunction(() => /works near your house|fonctionne près de chez vous/.test((document.getElementById('c_axapps') || {}).textContent || ''), null, { timeout: 10000 }).catch(() => {});
    const sw = await p.evaluate(() => [...document.querySelectorAll('#c_axapps [data-axapp]')].map(b => ({ id: b.dataset.axapp, on: b.getAttribute('aria-checked') === 'true', note: ((b.closest('.cm-swrow') || {}).querySelector ? (b.closest('.cm-swrow').querySelector('.hint') || {}).textContent : '') || '' })));
    ok(`ride apps, editor, ${tag}: four switches, the step asked once, Uber says it works near the house`, st.apps.length === 1 && cmpSame(sw.map(x => [x.id, x.on]), [['uber', false], ['cabify', false], ['bolt', false], ['freenow', false]]) && /works near your house|fonctionne près de chez vous/.test(sw[0].note) && !sw[1].note, JSON.stringify(sw));
    ok(`ride apps, editor, ${tag}: nothing in the switches overlaps or is cut`, !(await boxClear(p, '#c_axapps .cm-swrow', '.cm-sw-track, .cm-sw-label, .cm-sw-state, .hint')).length, (await boxClear(p, '#c_axapps .cm-swrow', '.cm-sw-track, .cm-sw-label, .cm-sw-state, .hint')).join('; '));
    await p.locator('#c_axapps').scrollIntoViewIfNeeded(); await settle(p, 150); await p.screenshot({ path: join(TX_DIR, `apps-editor-${lang}-${w}.png`) });
    await p.click('[data-axapp="cabify"]'); await settle(p, 1300);
    const appsSaved = () => { let a = null; for (const b of saved) { try { const t = JSON.parse(b).draft.content.files.transport; a = t.apps || []; } catch (e) { /* another save */ } } return a; };
    ok(`ride apps, editor, ${tag}: switched on, Cabify is written into the guide's apps`, cmpSame((appsSaved() || []).map(a => [a.id, a.link, a.src && a.src.from]), [['cabify', 'https://cabify.com/', 'search']]) && (await p.getAttribute('[data-axapp="cabify"]', 'aria-checked')) === 'true', JSON.stringify(appsSaved()));
    await p.click('[data-axapp="cabify"]'); await settle(p, 1300);
    ok(`ride apps, editor, ${tag}: switched off, it is removed`, cmpSame(appsSaved(), []), JSON.stringify(appsSaved()));
    ok(`taxis, editor, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // The job failing: nothing shown, nothing said.
  { const { ctx, p, errors } = await open(browser, E, 360, 780); let polled = 0;
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => { if (r.request().method() === 'POST') return json(r, [{ id: 'job-tx-2' }]); polled++; return json(r, [{ status: 'failed', message: 'The guide does not know where the house is.' }]); });
    await p.goto('http://editor.test/#transport'); await ready(p);
    for (let i = 0; i < 30 && !polled; i++) await new Promise(r => setTimeout(r, 300));
    await settle(p, 600, { net: false });
    ok('taxis, editor: the job failing shows nothing and says nothing', polled >= 1 && !(await textNow(p, '#c_txnear')).trim() && !/does not know where/.test(await p.innerText('body')) && !errors.length, `${polled} ${errors.join(' | ')}`);
    await ctx.close(); }
}

// Public transport (16 Nov 2026): metro, tram and bus stops from our file of Spain's stops, served here from small fakes
// around the guide's house: "Near your house" by distance, the typed list ranked metro then tram then bus, a pick added and
// opened with its lines, one already in the guide said so, nothing loaded.
async function gStops() {
  const SP_DIR = join(SHOTS, 'stops'); mkdirSync(SP_DIR, { recursive: true });
  const H = E.content.files.house, cellOf = (la, ln) => `${Math.floor(la * 4)}_${Math.floor(ln * 4)}`;
  const at = (km, id, n, k, lines, dLng = 0) => ({ id: 'fake:' + id, n, k, lat: +(H.lat + km / 1.3 * 0.008993).toFixed(5), lng: +(H.lng + dLng).toFixed(5), s: 0, lines });
  const STOPS = [at(0.2, 'b1', 'Carrer de Prova (bus)', 'bus', [{ t: 'e1', n: 'Prova - Tarragona', f: 2 }, { n: 'Prova - Vilanova i la Geltrú per la costa', f: 4 }, { t: 'L3', n: 'Urbà', c: '#E2001A', ink: false, f: 1 }]),
    at(0.25, 'b2', 'Carrer de Prova (bus)', 'bus', [{ t: 'e1', n: 'Prova - Tarragona', f: 2 }], 0.0005),
    at(0.5, 'm1', 'Prova Metro', 'metro', [{ t: 'L1', n: 'Hospital - Fondo', c: '#E2001A', ink: false, f: 4 }]),
    at(0.8, 't1', 'Plaça de Prova', 'tram', [{ t: 'T1', n: 'Francesc Macià - Bon Viatge', c: '#00A39A', ink: false, f: 3 }]),
    at(6, 'far', 'Prova Llunyana', 'bus', [{ n: 'Far away', f: 1 }])];
  const cells = {}; for (const st of STOPS) (cells[cellOf(st.lat, st.lng)] = cells[cellOf(st.lat, st.lng)] || []).push(st);
  const INDEX = { cell: 0.25, sources: [{ id: 'fake', name: 'Generalitat Prova', credit: 'Generalitat Prova. Departament', licence: 'L', url: 'https://example.org/', link: 'https://example.org/timetables', updated: '2026-10-30', day: '2026-11-03' }],
    cells: Object.fromEntries(Object.entries(cells).map(([c, l]) => [c, l.length])) };
  // our storage's address (build.py STOPS_BASE), served from fakes
  const serve = (ctx, down = false) => ctx.route(u => u.origin === SB && u.pathname.startsWith('/storage/v1/object/public/transit/stops-es/'), r => { ctx.cells = (ctx.cells || 0) + 1; if (down) return r.fulfill({ status: 503, body: '' });
    const name = new URL(r.request().url()).pathname.split('/').pop(); return name === 'index.json' ? json(r, INDEX) : json(r, { stops: cells[name.replace('.json', '')] || [] }); });
  const sugNow = (p, box) => p.evaluate(box => [...document.querySelectorAll(box + ' button')].map(b => ({ n: (b.querySelector('b') || {}).textContent, has: b.getAttribute('aria-disabled') === 'true', small: (b.querySelector('small') || {}).textContent || '' })), box);
  for (const [w, h, tag, lang] of [[1280, 860, '1280 px', 'en'], [360, 780, '360 px', 'en'], [1280, 860, '1280 px, French', 'fr'], [360, 780, '360 px, French', 'fr']]) {
    const fr = lang === 'fr', { ctx, p, errors } = await open(browser, E, w, h, fr ? { 'porta-lang-v1': 'fr' } : {}), saved = [];
    await serve(ctx);
    p.on('request', r => { if (r.method() === 'PATCH' && /\/rest\/v1\/guides/.test(r.url())) saved.push(r.postData()); });
    await p.goto('http://editor.test/#transport'); await ready(p); await settle(p, 600);
    const heads = await p.$$eval('h3.cm-h', e => e.map(x => x.textContent.trim()));
    ok(`stops, ${tag}: the part "Public transport" comes after Trains`, heads.indexOf(fr ? 'Transports publics' : 'Public transport') === heads.indexOf('Trains') + 1, JSON.stringify(heads));
    await p.waitForSelector('#c_spnear .cm-spnear', { timeout: 8000 }).catch(() => {}); await settle(p, 200, { net: false });
    const near = await sugNow(p, '#c_spnear');
    ok(`stops, ${tag}: "Near your house" by distance whatever the kind, the other side of the street and the far one left out`, cmpSame(near.map(x => x.n), ['Carrer de Prova (bus)', 'Prova Metro', 'Plaça de Prova']) && /\d+\s?min/.test(near[0].small), JSON.stringify(near));
    ok(`stops, ${tag}: nothing in it overlaps, sticks out, is cut, or breaks a word`, !(await boxClear(p, '#c_spnear button', '.pl-ic, b, .cm-badge, .cm-trkm')).length, (await boxClear(p, '#c_spnear button', '.pl-ic, b, .cm-badge, .cm-trkm')).join('; '));
    await p.locator('#c_spnear').scrollIntoViewIfNeeded(); await settle(p, 150); await p.screenshot({ path: join(SP_DIR, `near-${lang}-${w}.png`) });
    await p.click('#c_spq'); await p.locator('#c_spq').pressSequentially('PROVÁ', { delay: 15 }); await settle(p, 200, { net: false });
    const typed = await sugNow(p, '#c_spsug');
    ok(`stops, ${tag}: typed, accents and capitals aside: metro first, then tram, then bus (a bus stop whose name starts with it first)`, cmpSame(typed.map(x => x.n), ['Prova Metro', 'Plaça de Prova', 'Prova Llunyana', 'Carrer de Prova (bus)', 'Carrer de Prova (bus)']), JSON.stringify(typed.map(x => x.n)));
    ok(`stops, ${tag}: the typed list overlaps nothing`, !(await boxClear(p, '#c_spsug button', '.pl-ic, b, .cm-badge, .cm-trkm')).length, (await boxClear(p, '#c_spsug button', '.pl-ic, b, .cm-badge, .cm-trkm')).join('; '));
    await p.locator('#c_spq').scrollIntoViewIfNeeded(); await settle(p, 150); await p.screenshot({ path: join(SP_DIR, `typed-${lang}-${w}.png`) });
    if (w > 900) await p.keyboard.press('Enter'); else await p.click('#c_spsug button');
    await settle(p, 1300);
    const card = await p.evaluate(() => { const d = [...document.querySelectorAll('details.cmi[open]')].find(x => /Prova Metro/.test(x.querySelector('summary').textContent)); return d ? { head: d.querySelector('summary').textContent.replace(/\s+/g, ' '), lines: [...d.querySelectorAll('.cm-splines li')].map(l => l.textContent.replace(/\s+/g, ' ').trim()), src: (d.querySelector('.cm-spsrc') || {}).textContent || '', badges: d.querySelectorAll('summary .cm-badge').length } : null; });
    let st = null; for (const b of saved) { try { st = JSON.parse(b).draft.content.files.transport.stations.find(x => x.id === 'spfake-m1') || st; } catch (e) { /* another save */ } }
    ok(`stops, ${tag}: picked, the metro stop is added at once, opened, with its lines, how often and its source`, !!card && card.lines.length === 1 && (fr ? /Toutes les 15 min ou moins/ : /Every 15 min or more often/).test(card.lines[0]) && (fr ? /Generalitat Prova/ : /From Generalitat Prova's open timetables/).test(card.src) && card.badges === 1 && !!st && st.mode === 'metro' && st.walk > 0 && st.src.from === 'fake' && st.src.by === 'Generalitat Prova. Departament' && st.lines.length === 1, JSON.stringify({ card, st: st && { mode: st.mode, walk: st.walk, src: st.src } }));
    ok(`stops, ${tag}: the opened stop overlaps nothing`, !(await boxClear(p, 'details.cmi[open] .cm-found', 'b, .hint, .cm-badge, .cm-splines li')).length, (await boxClear(p, 'details.cmi[open] .cm-found', 'b, .hint, .cm-badge, .cm-splines li')).join('; '));
    await p.locator('details.cmi[open] .cm-found').last().scrollIntoViewIfNeeded(); await settle(p, 150); await p.screenshot({ path: join(SP_DIR, `opened-${lang}-${w}.png`) });
    await p.click('#c_spq'); await p.fill('#c_spq', ''); await p.locator('#c_spq').pressSequentially('prova metro', { delay: 15 }); await settle(p, 200, { net: false });
    { const again = await sugNow(p, '#c_spsug'); ok(`stops, ${tag}: a stop already in the guide is listed and says so`, again.length === 1 && again[0].has && (fr ? /Déjà dans votre guide/ : /Already in your guide/).test(again[0].small), JSON.stringify(again)); }
    ok(`stops, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  { const { ctx, p, errors } = await open(browser, E, 360, 780); await serve(ctx, true);
    await p.goto('http://editor.test/#transport'); await ready(p); await settle(p, 800);
    await p.click('#c_spq'); await p.locator('#c_spq').pressSequentially('prova', { delay: 15 }); await settle(p, 300);
    ok('stops: nothing loaded, no "Near your house", the field says so, no error', !(await p.$('#c_spnear .cm-spnear')) && /could not be loaded/.test(await textNow(p, '#c_spmsg')) && !errors.length && ctx.cells >= 1, await textNow(p, '#c_spmsg') + ' ' + errors.join(' | '));
    await ctx.close(); }
  // ---- The builder's step Getting around: the train stations and the stops found, before the build (1 Dec 2026) ----
  // The same rules as the build's (pick.js stationsFor on the real stations file, stops.js spPick on fake stops around the
  // builder's house), each a row with its tick and the host's own tip; a host who touches nothing writes no answer.
  { const near = (km, id, n, k, lines) => ({ id: 'fake:' + id, n, k, lat: +(+A0.lat + km / 1.3 * 0.008993).toFixed(5), lng: +(+A0.lng).toFixed(5), s: 0, lines });
    const BS = [near(0.2, 'bb1', 'Carrer de Prova (bus)', 'bus', [{ t: 'e1', n: 'Prova - Girona', f: 2 }, { t: 'L3', n: 'Urbà', c: '#E2001A', ink: false, f: 1 }]), near(0.6, 'bm1', 'Prova Metro', 'metro', [{ t: 'L1', n: 'Hospital - Fondo', c: '#E2001A', ink: false, f: 4 }])];
    const bcells = {}; for (const st of BS) (bcells[cellOf(st.lat, st.lng)] = bcells[cellOf(st.lat, st.lng)] || []).push(st);
    const BINDEX = { ...INDEX, cells: Object.fromEntries(Object.entries(bcells).map(([c, l]) => [c, l.length])) };
    const serveB = ctx => ctx.route(u => u.origin === SB && u.pathname.startsWith('/storage/v1/object/public/transit/stops-es/'), r => { const name = new URL(r.request().url()).pathname.split('/').pop(); return name === 'index.json' ? json(r, BINDEX) : json(r, { stops: bcells[name.replace('.json', '')] || [] }); });
    const tfRows = p => p.evaluate(() => [...document.querySelectorAll('#tf_box .tf-row')].map(r => ({ id: r.querySelector('input[data-tfb]').dataset.tfb, n: r.querySelector('b').textContent, line: r.querySelector('small').textContent, badges: r.querySelectorAll('.tf-badges i').length, on: r.querySelector('input[data-tfb]').checked, tip: !!r.querySelector('.tf-tip') })));
    for (const [w, h, tag, lang] of [[1280, 860, '1280 px, Spanish', 'es'], [360, 780, '360 px, Spanish', 'es'], [1280, 860, '1280 px, French', 'fr'], [360, 780, '360 px, French', 'fr']]) {
      const ans = { ...B.answers }; delete ans.transit;
      const { ctx, p, errors } = await open(browser, { ...B, answers: ans }, w, h, { 'porta-lang-v1': lang }); await serveB(ctx);
      await p.goto('http://editor.test/#transport'); await ready(p); await p.waitForSelector('#tf_box .tf-row', { timeout: 15000 }).catch(() => {}); await settle(p, 900);
      const r1 = await tfRows(p), trains = r1.filter(x => /^st/.test(x.id)), stops = r1.filter(x => /^sp/.test(x.id));
      ok(`stops, builder, ${tag}: the train stations found are shown before the build, each with its lines, ticked, with a field for the host's tip`, trains.length >= 1 && trains.every(x => x.on && x.tip && x.badges >= 1 && /min/.test(x.line)), JSON.stringify(r1));
      ok(`stops, builder, ${tag}: the nearest stops too, as the build picks them (the metro and the bus)`, cmpSame(stops.map(x => x.n).sort(), ['Carrer de Prova (bus)', 'Prova Metro']) && stops.every(x => x.on && x.tip), JSON.stringify(stops));
      ok(`stops, builder, ${tag}: marked as filled in for the host, the line "added when we build" gone, and nothing written into the answers yet`, (await p.$$('#tf_box .frm.sug')).length === 2 && !(await p.$('#tf_box .kn-foot')) && !('transit' in (await stored(p))), JSON.stringify((await stored(p)).transit));
      ok(`stops, builder, ${tag}: nothing in the lists overlaps, sticks out, is cut, or breaks a word`, !(await boxClear(p, '#tf_box .tf-row', 'input, b, small, .tf-tip')).length, (await boxClear(p, '#tf_box .tf-row', 'input, b, small, .tf-tip')).join('; '));
      await p.locator('#tf_box').scrollIntoViewIfNeeded(); await settle(p, 200); await p.screenshot({ path: join(SP_DIR, `builder-found-${lang}-${w}.png`), fullPage: w === 360 });
      // The host's tip on the first station, and the last stop left out.
      await p.fill(`#tf_box .tf-tip[data-tftip="${trains[0].id}"]`, 'Fiable, lento'); await settle(p, 1300);
      const last = r1[r1.length - 1]; await p.click(`#tf_box input[data-tfb="${last.id}"]`); await settle(p, 1300);
      const A2 = await stored(p), r2 = await tfRows(p);
      ok(`stops, builder, ${tag}: the tip and the unticked stop are kept in the answers, as the build reads them`, cmpSame(A2.transit, { off: [last.id], tips: { [trains[0].id]: 'Fiable, lento' } }), JSON.stringify(A2.transit));
      ok(`stops, builder, ${tag}: the unticked row loses its tip field, the others keep theirs and the typed tip, and the mark goes`, r2.find(x => x.id === last.id).on === false && !r2.find(x => x.id === last.id).tip && r2.filter(x => x.id !== last.id).every(x => x.on && x.tip) && (await p.inputValue(`#tf_box .tf-tip[data-tftip="${trains[0].id}"]`)) === 'Fiable, lento' && !(await p.$('#tf_box .frm.sug')), JSON.stringify(r2));
      if (w === 1280) { await settle(p, 900); const ph = await inPhone(p, d => d.body.innerText);
        ok(`stops, builder, ${tag}: the phone's Getting around page shows the kept ones with the host's tip, not the one left out, and no line about "when you send"`, !!ph && ph.includes(trains[0].n) && ph.includes('Fiable, lento') && !ph.includes(last.n) && !/When you send your guide, we add the train|Cuando envíes|Quand vous envoyez/.test(ph), String(ph).slice(0, 400)); }
      await p.locator('#tf_box').scrollIntoViewIfNeeded(); await settle(p, 200); await p.screenshot({ path: join(SP_DIR, `builder-tip-${lang}-${w}.png`), fullPage: w === 360 });
      ok(`stops, builder, ${tag}: no page errors`, !errors.length, errors.join(' | '));
      await ctx.close();
    }
    // The files not answering: the line stays, no list, no error.
    { const { ctx, p, errors } = await open(browser, B, 1280, 860); ctx.stationsDown = true; await p.goto('http://editor.test/#transport'); await ready(p); await settle(p, 1500);
      ok('stops, builder: nothing loaded, the line "added for you when we build" stays, no list, no error', !(await p.$('#tf_box .tf-row')) && /added for you when we build/.test(await textNow(p, '#tf_box .kn-foot', '')) && !errors.length, (await textNow(p, '#tf_box', '')) + errors.join(' | '));
      await ctx.close(); } }
}

async function gTowns() {
  const GOOGLE = [{ id: 'g-air', name: 'Josep Tarradellas Barcelona-El Prat Airport', where: 'El Prat de Llobregat, Barcelona, Spain', km: 41 }, { id: 'g-co', name: 'Barcelona Logistics Company SL', where: 'Carrer de la Indústria, Vilafranca del Penedès, Spain', km: 30 }];
  // The fake Google: suggestions held until the check lets them go (or failing), every request counted by kind.
  const fakeGoogle = (ctx, o = {}) => { const asked = { suggest: [], id: [], other: 0 }; let let_go = null; const held = new Promise(r => { let_go = r; });
    ctx.route('**/api/places**', r => { const q = new URL(r.request().url()).searchParams;
      if (q.get('probe')) return json(r, o.off ? { ok: false } : { ok: true, enabled: true });
      if (q.get('id')) { asked.id.push(q.get('id')); return json(r, { ok: true, place: { id: q.get('id'), lat: 41.3, lng: 2.08, km: 41 } }); }
      if (q.get('suggest')) { asked.suggest.push(q.get('suggest')); if (o.fail) return r.fulfill({ status: 500, body: '' }); return (o.hold ? held : Promise.resolve()).then(() => json(r, { ok: true, places: GOOGLE }).catch(() => {})); }
      asked.other++; return json(r, { ok: true, lat: A0.lat, lng: A0.lng, places: [] }); });
    return { asked, letGo: () => let_go() }; };
  // The open list: its rows in order (town or Google, name, line), the credits, and where the first row is.
  const listNow = (p, box) => p.evaluate(box => { const b = document.querySelector(box); if (!b || b.hidden) return null;
    return { rows: [...b.children].map(e => e.matches('button') ? { k: e.classList.contains('pl-tw') ? 'town' : 'google', n: (e.querySelector('b') || {}).textContent, l: (e.querySelector('small') || {}).textContent, icon: !!e.querySelector('.pl-ic svg') } : { k: 'credit', n: e.textContent }),
      top: b.querySelector('button') ? Math.round(b.querySelector('button').getBoundingClientRect().top) : null }; }, box);
  // Nothing in the list overlaps, nothing is cut or wider than its row, no word broken, no sideways scroll.
  const listClear = (p, box) => p.evaluate(box => { const b = document.querySelector(box); if (!b) return ['no list']; const out = [], br = b.getBoundingClientRect();
    const hit = (a, c) => Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1;
    for (const btn of b.querySelectorAll('button')) { const parts = [...btn.querySelectorAll('.pl-ic, b, small')].map(e => [e, e.getBoundingClientRect()]);
      for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) if (!parts[i][0].contains(parts[j][0]) && hit(parts[i][1], parts[j][1])) out.push(`${parts[i][0].textContent.slice(0, 20)} / ${parts[j][0].textContent.slice(0, 20)}`);
      for (const [e, r] of parts) { if (r.right > br.right + 0.5 || r.left < br.left - 0.5) out.push('outside: ' + e.textContent.slice(0, 24)); if (e.scrollWidth > e.clientWidth + 1 && e.tagName !== 'I') out.push('cut: ' + e.textContent.slice(0, 24));
        // a word broken over two lines: a word's first and last letters on different lines
        if (e.tagName !== 'I') for (const m of e.textContent.matchAll(/[\p{L}\p{N}'’·-]{4,}/gu)) { const t = e.firstChild && e.firstChild.nodeType === 3 ? e.firstChild : null; if (!t) break; const g = document.createRange(); g.setStart(t, m.index); g.setEnd(t, m.index + m[0].length); if (g.getClientRects().length > 1) out.push('word broken: ' + m[0]); } } }
    if (document.documentElement.scrollWidth > innerWidth) out.push('sideways scroll');
    return out; }, box);

  // ---- The builder: Attractions, "Missing one? Add it below" ----
  for (const [w, h, tag] of [[1280, 860, '1280 px'], [360, 780, '360 px']]) {
    const { ctx, p, errors } = await open(browser, B, w, h), g = fakeGoogle(ctx, { hold: true });
    await p.goto('http://editor.test/#nearby'); await ready(p); await settle(p, 400);
    const row = '#pl_favDo .pl-row:last-child', field = row + ' input', box = row + ' .pl-sug';
    ok(`towns, builder, ${tag}: the list of towns is not loaded with the page`, !ctx.towns, String(ctx.towns));
    await p.click(field); await settle(p, 300);
    ok(`towns, builder, ${tag}: it is loaded once, in the background, when the field gets focus`, ctx.towns === 1, String(ctx.towns));
    await p.locator(field).pressSequentially('Barc', { delay: 25 }); await settle(p, 150, { net: false });
    const before = await listNow(p, box);
    ok(`towns, builder, ${tag}: "Barc" offers Barcelona first, with its line, before Google answers`, !!before && before.rows[0].k === 'town' && before.rows[0].n === 'Barcelona' && /^City · Barcelona province · \d+ km$/.test(before.rows[0].l) && before.rows[0].icon && !before.rows.some(r => r.k === 'google'), JSON.stringify(before));
    ok(`towns, builder, ${tag}: at most 3 towns, "GeoNames" under them`, !!before && before.rows.filter(r => r.k === 'town').length <= 3 && before.rows.some(r => r.k === 'credit' && r.n === 'GeoNames'), JSON.stringify(before && before.rows.map(r => r.n)));
    g.letGo(); await p.waitForSelector(box + ' button:not(.pl-tw)', { timeout: 3000 }).catch(() => {}); await settle(p, 150);
    const after = await listNow(p, box), kinds = after ? after.rows.map(r => r.k).join(' ') : '';
    ok(`towns, builder, ${tag}: Google's rows come under the towns without moving them, with "Google Maps" at the foot`, !!after && after.top === before.top && after.rows[0].n === 'Barcelona' && /^(town )+credit (google )+credit$/.test(kinds) && after.rows[after.rows.length - 1].n === 'Google Maps', `${before && before.top} > ${after && after.top}: ${kinds}`);
    ok(`towns, builder, ${tag}: nothing in the list overlaps, is cut, or breaks a word`, !(await listClear(p, box)).length, (await listClear(p, box)).join('; '));
    await p.locator(row).scrollIntoViewIfNeeded(); await settle(p, 200); await p.screenshot({ path: join(SHOTS, `towns-builder-list-${w}.png`) });
    // Picked with the keyboard (desktop) or a tap (phone).
    if (w > 900) { await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); } else await p.click(box + ' button.pl-tw');
    await settle(p, 1300);
    const A = await stored(p), r = (A.favDo || []).find(x => x.p === 'Barcelona') || {};
    ok(`towns, builder, ${tag}: picking it adds Barcelona as the host's place, with GeoNames' position, the city kind and no Google id`, r.kind === 'city' && r.town === 'Barcelona' && r.province === 'Barcelona' && r.pos && r.pos.from === 'geonames' && !('at' in r.pos) && Math.abs(r.lat - 41.3888) < 0.001 && Math.abs(r.lng - 2.159) < 0.001 && !r.gid, JSON.stringify(r));
    ok(`towns, builder, ${tag}: no request to Google for it (no id read, no new search)`, !g.asked.id.length && g.asked.suggest.length === 1, JSON.stringify(g.asked));
    const at = await textNow(p, row + ' .pl-at');
    ok(`towns, builder, ${tag}: the row says what it is, credited to GeoNames, and nothing about Google`, /^✓ City · Barcelona province · \d+ km GeoNames$/.test(at.replace(/\s+/g, ' ').trim().replace(/ (\d+) km/, ' $1 km')) && !(await p.$(row + ' .pl-at.miss')) && (await p.inputValue(field)) === 'Barcelona' && (await p.evaluate(() => document.activeElement.tagName)) === 'TEXTAREA', at);
    ok(`towns, builder, ${tag}: the row overlaps nothing`, !(await rowClash(p, row, ['input', '.pl-at', 'textarea', '.x'])).length, (await rowClash(p, row, ['input', '.pl-at', 'textarea', '.x'])).join('; '));
    await p.locator(row).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SHOTS, `towns-builder-picked-${w}.png`) });
    if (w > 900) {
      await inPhone(p, d => { const b = d.querySelector('[data-pv="todo"]'); b && b.click(); return 1; }); await settle(p, 500);
      const ph = ((await inPhone(p, d => d.body.textContent)) || '').replace(/\s+/g, ' ');
      ok(`towns, builder, ${tag}: the phone shows Barcelona in Things to do, as a city with its province and distance`, /Barcelona\s*City · Barcelona province · \d+.km/.test(ph), ph.slice(0, 200));
    }
    // The name is the host's to change: still with the town's name in it, it stays the town; another name drops it.
    await p.click(field); await p.keyboard.press('End'); await p.keyboard.type(' old town'); await p.keyboard.press('Escape'); await settle(p, 1300);
    { const r2 = ((await stored(p)).favDo || []).find(x => x.p === 'Barcelona old town') || {}; ok(`towns, builder, ${tag}: renamed "Barcelona old town", it keeps its pin`, r2.pos && r2.pos.from === 'geonames' && r2.lat === r.lat, JSON.stringify(r2)); }
    await p.fill(field, 'Somewhere else'); await p.keyboard.press('Escape'); await settle(p, 1300);
    { const r3 = ((await stored(p)).favDo || []).find(x => x.p === 'Somewhere else') || {}; ok(`towns, builder, ${tag}: another name is no longer the town`, !r3.pos && !('lat' in r3) && !r3.kind, JSON.stringify(r3)); }
    // "bisbal" finds la Bisbal del Penedès; Google failing: the towns all the same.
    await p.fill(field, ''); await p.locator(field).pressSequentially('bisbal', { delay: 20 }); await settle(p, 150, { net: false });
    { const l = await listNow(p, box); ok(`towns, builder, ${tag}: "bisbal" finds la Bisbal del Penedès`, !!l && l.rows.some(x => x.k === 'town' && x.n === 'la Bisbal del Penedès' && /Tarragona province/.test(x.l)), JSON.stringify(l && l.rows)); }
    await p.keyboard.press('Escape');
    ok(`towns, builder, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  // Google failing, or not set up at all: the towns still come, alone, with their credit and no "Google Maps".
  for (const [o, tag] of [[{ fail: true }, 'Google fails'], [{ off: true }, 'Google not set up']]) {
    const { ctx, p, errors } = await open(browser, B, 360, 780), g = fakeGoogle(ctx, o);
    await p.goto('http://editor.test/#nearby'); await ready(p); await settle(p, 400);
    const row = '#pl_favDo .pl-row:last-child', box = row + ' .pl-sug';
    await p.click(row + ' input'); await settle(p, 300); await p.locator(row + ' input').pressSequentially('Barc', { delay: 25 }); await settle(p, 800);
    const l = await listNow(p, box);
    ok(`towns, builder, ${tag}: "Barc" still offers Barcelona first, credited to GeoNames, and no "Google Maps"`, !!l && l.rows[0].n === 'Barcelona' && l.rows.every(r => r.k !== 'google') && l.rows.some(r => r.n === 'GeoNames') && !l.rows.some(r => r.n === 'Google Maps'), JSON.stringify(l) + ' ' + JSON.stringify(g.asked));
    ok(`towns, builder, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  // The list of towns not loading: everything as before (Google's rows only, no error). Not in Eat and drink.
  { const { ctx, p, errors } = await open(browser, B, 360, 780); ctx.townsDown = true; fakeGoogle(ctx);
    await p.goto('http://editor.test/#nearby'); await ready(p); await settle(p, 400);
    const row = '#pl_favDo .pl-row:last-child', box = row + ' .pl-sug';
    await p.click(row + ' input'); await settle(p, 300); await p.locator(row + ' input').pressSequentially('Barc', { delay: 25 }); await p.waitForSelector(box + ' button', { timeout: 3000 }).catch(() => {}); await settle(p, 200);
    const l = await listNow(p, box);
    ok('towns, builder: the list of towns failing to load, Google\'s rows show as before, with no error', ctx.towns === 1 && !!l && l.rows.length && l.rows.every(r => r.k !== 'town' && r.n !== 'GeoNames') && !errors.length, JSON.stringify(l) + errors.join(' | '));
    await ctx.close(); }
  { const { ctx, p, errors } = await open(browser, B, 360, 780); fakeGoogle(ctx);
    await p.goto('http://editor.test/#favourites'); await ready(p); await settle(p, 400);
    await p.click('[data-pladd="favEat"]'); await settle(p, 150);
    const row = '#pl_favEat .pl-row:last-child', box = row + ' .pl-sug';
    await p.click(row + ' input'); await settle(p, 300); await p.locator(row + ' input').pressSequentially('Barc', { delay: 25 }); await p.waitForSelector(box + ' button', { timeout: 3000 }).catch(() => {}); await settle(p, 200);
    const l = await listNow(p, box);
    ok('towns, builder: Eat and drink offers no towns and does not load them', !ctx.towns && !!l && l.rows.every(r => r.k !== 'town'), `${ctx.towns} ${JSON.stringify(l)}`);
    ok('towns, builder, Eat and drink: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // The list in French at 360 px: the town's line in French, nothing overlaps; a long name wraps between words.
  { const { ctx, p, errors } = await open(browser, B, 360, 780, { 'porta-lang-v1': 'fr' }), g = fakeGoogle(ctx);
    await p.goto('http://editor.test/#nearby'); await ready(p); await settle(p, 400);
    const row = '#pl_favDo .pl-row:last-child', field = row + ' input', box = row + ' .pl-sug';
    await p.click(field); await settle(p, 300); await p.locator(field).pressSequentially('Barc', { delay: 25 }); await p.waitForSelector(box + ' button:not(.pl-tw)', { timeout: 3000 }).catch(() => {}); await settle(p, 200);
    const l = await listNow(p, box);
    ok('towns, builder, French, 360 px: the town\'s line in French', !!l && l.rows[0].n === 'Barcelona' && /^Grande ville · province de Barcelona · \d+ km$/.test(l.rows[0].l), JSON.stringify(l && l.rows[0]));
    ok('towns, builder, French, 360 px: nothing in the list overlaps, is cut, or breaks a word', !(await listClear(p, box)).length, (await listClear(p, box)).join('; '));
    await p.locator(row).scrollIntoViewIfNeeded(); await settle(p, 200); await p.screenshot({ path: join(SHOTS, 'towns-builder-list-fr-360.png') });
    await p.fill(field, ''); await p.locator(field).pressSequentially("l'hospitalet de llob", { delay: 15 }); await settle(p, 900);
    const l2 = await listNow(p, box);
    ok('towns, builder, French, 360 px: "L\'Hospitalet de Llobregat" whole, its line too, nothing overlaps or breaks a word', !!l2 && l2.rows[0].n === "L'Hospitalet de Llobregat" && !(await listClear(p, box)).length, JSON.stringify(l2 && l2.rows[0]) + (await listClear(p, box)).join('; '));
    await p.fill(field, ''); await p.locator(field).pressSequentially('sant carles de la', { delay: 15 }); await settle(p, 900);
    const l3 = await listNow(p, box);
    ok('towns, builder, French, 360 px: "Sant Carles de la Ràpita" whole, nothing overlaps or breaks a word', !!l3 && l3.rows.some(r => r.n === 'Sant Carles de la Ràpita') && !(await listClear(p, box)).length, JSON.stringify(l3 && l3.rows.map(r => r.n)) + (await listClear(p, box)).join('; '));
    await p.locator(row).scrollIntoViewIfNeeded(); await settle(p, 200); await p.screenshot({ path: join(SHOTS, 'towns-builder-long-fr-360.png') });
    ok('towns, builder, French: no page errors', !errors.length && g.asked.id.length === 0, errors.join(' | '));
    await ctx.close(); }

  // ---- The editor: a new place in Things to do ----
  for (const [w, h, tag] of [[1280, 860, '1280 px'], [360, 780, '360 px']]) {
    const { ctx, p, errors } = await open(browser, E, w, h), g = fakeGoogle(ctx, { hold: true }), saved = [], jobs = [];
    p.on('request', r => { if (r.method() === 'PATCH' && /\/rest\/v1\/guides/.test(r.url())) saved.push(r.postData()); if (r.method() === 'POST' && /guide_jobs/.test(r.url())) jobs.push(r.postData()); });
    await p.goto('http://editor.test/#todo'); await ready(p); await settle(p, 400);
    ok(`towns, editor, ${tag}: the list of towns is not loaded with the page`, !ctx.towns);
    await p.click('[data-addit="files/todo/items"]'); await settle(p, 300);
    const card = 'details.cmi[open]:has([data-gsp])', field = card + ' [data-gsp]', box = card + ' .pl-sug';
    await p.click(field); await settle(p, 300);
    await p.locator(field).pressSequentially('Barc', { delay: 25 }); await settle(p, 150, { net: false });
    const before = await listNow(p, box);
    ok(`towns, editor, ${tag}: the towns are loaded on focus, and "Barc" offers Barcelona first, with its line, before Google answers`, ctx.towns === 1 && !!before && before.rows[0].n === 'Barcelona' && /^City · Barcelona province · \d+ km$/.test(before.rows[0].l) && !before.rows.some(r => r.k === 'google'), `${ctx.towns} ${JSON.stringify(before)}`);
    g.letGo(); await p.waitForSelector(box + ' button:not(.pl-tw)', { timeout: 3000 }).catch(() => {}); await settle(p, 150);
    const after = await listNow(p, box);
    ok(`towns, editor, ${tag}: Google's rows come under the towns without moving them`, !!after && after.top === before.top && after.rows[0].n === 'Barcelona' && after.rows.some(r => r.k === 'google') && after.rows[after.rows.length - 1].n === 'Google Maps', `${before && before.top} > ${after && after.top}`);
    ok(`towns, editor, ${tag}: nothing in the list overlaps, is cut, or breaks a word`, !(await listClear(p, box)).length, (await listClear(p, box)).join('; '));
    await p.locator(box).scrollIntoViewIfNeeded(); await settle(p, 200); await p.screenshot({ path: join(SHOTS, `towns-editor-list-${w}.png`) });
    await p.click(box + ' button.pl-tw'); await settle(p, 2500);
    const got = await p.evaluate(() => { const d = document.querySelector('details.cmi[open]:has([data-gsp])'); return d ? { head: d.querySelector('summary').textContent.replace(/\s+/g, ' ').trim(), icon: !!d.querySelector('summary .pl-ic svg'), at: (d.querySelector('.pl-at.ok') || {}).textContent, name: (d.querySelector('input[data-p$="/name"]') || {}).value, glive: !!d.querySelector('[data-glive]') } : null; });
    ok(`towns, editor, ${tag}: picking it names the new place Barcelona, with the city's tile, its kind and distance, credited to GeoNames`, !!got && got.name === 'Barcelona' && got.icon && got.head.includes(ENG_KINDS.todo.city.name[EL]) && /\d+\s?km/.test(got.head) && /City · Barcelona province · \d+.km GeoNames/.test((got.at || '').replace(/\s+/g, ' ')) && !got.glive, JSON.stringify(got));
    { let it = null; try { const c = JSON.parse(saved[saved.length - 1] || '{}').draft.content; it = c.files.todo.items.find(x => /^custom-/.test(x.id) && x.name && (x.name.en || Object.values(x.name)[0]) === 'Barcelona'); } catch (e) { /* not saved */ }   // the new place, not the guide's own Barcelona
      ok(`towns, editor, ${tag}: the draft keeps GeoNames' position (no date), the city kind, the distance, and no Google id`, !!it && Math.abs(it.lat - 41.3888) < 0.001 && it.icon === 'city' && it.group === 'sights' && it.town === 'Barcelona' && typeof it.km_from_house === 'number' && it.km_from_house > 0 && !it.gid && !it.pos && !it.nomap && /query=Barcelona%2C%20Barcelona$/.test(it.gmaps || ''), JSON.stringify(it)); }
    ok(`towns, editor, ${tag}: no request to Google for it, and no lookup of its facts`, !g.asked.id.length && g.asked.suggest.length === 1 && !jobs.some(j => /place-facts/.test(j || '')), JSON.stringify(g.asked) + ' ' + jobs.join(' | '));
    if (w > 900) {
      await go(p, '#publish'); await settle(p, 300); const n0 = saved.length;
      await p.click('[data-cpublish]').catch(() => {}); await settle(p, 1500);
      let it = null; try { const c = JSON.parse(saved.slice(n0).find(x => /"content"/.test(x) && !/"draft":\{/.test(x)) || '{}').content; it = c.files.todo.items.find(x => /^custom-/.test(x.id) && x.icon === 'city' && x.town === 'Barcelona'); } catch (e) { /* not published */ }
      ok(`towns, editor, ${tag}: Publish changes takes the town as it is in the draft`, !!it && !it.gid && !it.pos && Math.abs(it.lat - 41.3888) < 0.001, JSON.stringify(it));
    } else {
      await p.locator('details.cmi[open] .pl-at.ok').scrollIntoViewIfNeeded().catch(() => {}); await p.screenshot({ path: join(SHOTS, 'towns-editor-picked-360.png') });
    }
    // Eat and drink in the editor: no towns there.
    await go(p, '#restaurants'); await settle(p, 300); await p.click('[data-addit="files/restaurants/items"]'); await settle(p, 300);
    await p.locator('details.cmi[open]:has([data-gsp]) [data-gsp]').pressSequentially('Barc', { delay: 25 }); await p.waitForSelector('details.cmi[open]:has([data-gsp]) .pl-sug button', { timeout: 3000 }).catch(() => {}); await settle(p, 200);
    { const l = await listNow(p, 'details.cmi[open]:has([data-gsp]) .pl-sug'); ok(`towns, editor, ${tag}: Eat and drink offers no towns`, !!l && l.rows.every(r => r.k !== 'town'), JSON.stringify(l)); }
    ok(`towns, editor, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
}
async function gRoomsOffers() {
  // ---- Rooms and photos: each room its own card, as guests see it, in the host's order; the phone follows (Yohann, 30 Oct 2026) ----
  { const rooms = [['Salón', 'Living room'], ['Salón', 'Living room'], ['Cocina completa', 'Kitchen'], ['Dormitorio 1', 'Bedroom'], ['Dormitorio 2', 'Bedroom'], ['Zona para hacer la colada muy larga', 'Laundry'], ['Piscina', 'Pool']];
    const G = { ...B, answers: { ...B.answers, rooms: undefined, welcome: 'A bright house with a pool.', sleeping: 'Bedroom 1: king bed\nBedroom 2: double bed',
      _remote: [...rooms, ['', '']].map(([roomLabel, room], i) => { const src = `https://a0.muscache.com/im/pictures/room-test-${i}.jpg`; return { id: 'rp' + i, kind: 'photo', remote: true, src, url: src + '?im_w=720', name: roomLabel || 'Listing photo ' + i, room, roomLabel }; }) } };
    const { ctx, p, errors } = await open(browser, G, 360, 780);
    await p.goto('http://editor.test/'); await ready(p); await go(p, '#photos'); await p.waitForSelector('.rm .thumb', { timeout: 5000 }).catch(() => {});
    const names = () => p.$$eval('.rm [data-rmname]', els => els.map(e => e.value)), wide = () => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    const inGuide = () => inPhone(p, `d => [...d.querySelectorAll('.pv-card h3')].map(h => h.textContent)`);
    const n0 = await names();
    ok('rooms: one card per room, in the order of the listing, the two photos of a room together', n0.join() === 'Salón,Cocina completa,Dormitorio 1,Dormitorio 2,Zona para hacer la colada muy larga,Piscina' && (await p.$$('.rm[data-rmi="0"] .thumb')).length === 2, n0.join());
    ok('rooms: a photo with no room waits in its own card, and nothing is lost', /Not in a room yet/.test(await p.textContent('#roomsBox')) && (await p.$$('.rm:not([data-rmi]) .thumb')).length === 1);
    ok('rooms: nothing wider than the screen at 360 px', !(await wide()));
    await p.screenshot({ path: join(SHOTS, 'rooms-360.png'), fullPage: true });
    await settle(p, 500);
    ok('rooms: the phone shows the house page, the rooms in the same order', ((await inGuide()) || []).slice(0, 2).join() === 'Salón,Cocina completa', ((await inGuide()) || []).join());
    ok('rooms: the first room cannot go further up, the last further down', await p.$eval('.rm[data-rmi="0"] [data-dir="-1"]', e => e.disabled) && await p.$eval('.rm[data-rmi="5"] [data-dir="1"]', e => e.disabled));
    await p.click('.rm[data-rmi="5"] [data-dir="-1"]'); await settle(p, 100);
    await p.keyboard.press('Enter'); await settle(p, 100); await p.keyboard.press('Enter'); await settle(p, 100); await p.keyboard.press('Enter'); await settle(p, 100); await p.keyboard.press('Enter'); await settle(p, 600);
    const n1 = await names(), a1 = () => p.evaluate(() => JSON.parse(localStorage.getItem('porta-onboarding-v1')).A.rooms.map(r => r.n));
    ok('rooms: the arrow moves a room, and keeps moving it with the keyboard', n1[0] === 'Piscina' && n1[1] === 'Salón', n1.join());
    ok('rooms: the phone follows at once', ((await inGuide()) || [])[0] === 'Piscina', ((await inGuide()) || []).join());
    await settle(p, 700);
    ok('rooms: the order is kept for the build', (await a1())[0] === 'Piscina', (await a1()).join());
    await p.fill('.rm[data-rmi="1"] [data-rmname]', 'Living room'); await p.keyboard.press('Tab'); await settle(p, 150);
    ok('rooms: a new name goes with its photos', (await p.$$('.rm[data-rmi="1"] .thumb')).length === 2 && (await names())[1] === 'Living room', (await names()).join());
    await p.fill('.rm[data-rmi="2"] [data-rmname]', 'Piscina'); await p.keyboard.press('Tab'); await settle(p, 150);
    ok('rooms: two rooms cannot share a name', (await names())[2] === 'Cocina completa', (await names()).join());
    await p.fill('.rm[data-rmi="2"] textarea', 'Coffee capsules are in the top drawer'); await settle(p, 600);
    ok('rooms: what the host wrote in a room stays with the room', (await p.evaluate(() => JSON.parse(localStorage.getItem('porta-onboarding-v1')).A.rooms.find(r => r.n === 'Cocina completa').t)) === 'Coffee capsules are in the top drawer');
    await p.fill('#rmNew', 'Wine cellar'); await p.press('#rmNew', 'Enter'); await settle(p, 150);
    const last = '.rm[data-rmi="6"]';
    ok('rooms: a host can add a room, empty, ready for photos', (await names())[6] === 'Wine cellar' && !!(await p.$(last + ' .rm-add input')) && !!(await p.$(last + ' .rm-del')));
    await p.click(last + ' .rm-del'); await settle(p, 150);
    ok('rooms: an empty room can be removed; a room with photos has no such button', (await names()).length === 6 && !(await p.$('.rm[data-rmi="0"] .rm-del')));
    await p.click('.rm[data-rmi="0"] .thumb img'); await p.waitForSelector('#lb select', { timeout: 2000 }).catch(() => {});
    await p.screenshot({ path: join(SHOTS, 'rooms-photo-360.png') });
    await p.selectOption('#lb select', 'Dormitorio 1'); await settle(p, 200); await p.click('#lb .lbx'); await settle(p, 200);
    ok('rooms: moving the only photo of a room to another leaves the room there, empty, in its place', (await names())[0] === 'Piscina' && !(await p.$$('.rm[data-rmi="0"] .thumb')).length && (await p.$$('.rm[data-rmi="3"] .thumb')).length === 2, (await names()).join());
    await p.setInputFiles('.rm[data-rmi="0"] .rm-add input', { name: 'pool.png', mimeType: 'image/png', buffer: PNG4 }); await p.waitForFunction(() => document.querySelectorAll('.rm[data-rmi="0"] .thumb:not(.pending)').length === 1, null, { timeout: 4000 }).catch(() => {});
    ok('rooms: a photo added to a room lands in that room', (await p.$$('.rm[data-rmi="0"] .thumb:not(.pending)')).length === 1);
    ok('rooms: nothing wider than the screen after all that', !(await wide()));
    ok('rooms: no page errors', !errors.length, errors.join(' | '));
    await ctx.close();
    const wide2 = await open(browser, G, 1280, 860);
    await wide2.p.goto('http://editor.test/'); await ready(wide2.p); await go(wide2.p, '#photos'); await wide2.p.waitForSelector('.rm .thumb', { timeout: 5000 }).catch(() => {}); await settle(wide2.p, 600);
    ok('rooms, desktop: the phone beside the cards shows the house page', ((await inPhone(wide2.p, `d => [...d.querySelectorAll('.pv-card h3')].map(h => h.textContent)`)) || [])[0] === 'Salón');
    await wide2.p.screenshot({ path: join(SHOTS, 'rooms-1280.png') });
    await wide2.ctx.close();
    // A product guide's house page in the editor: what the build writes, with the parts Ca La Kimberly has and it does not.
    const made = { ...E, content: { ...E.content, files: { ...E.content.files, 'house-page': { summary: { en: 'Villa · 8 guests' }, photos: ['house.jpg'], highlights: [{ icon: 'pool', t: { en: 'Pool' } }], beds: [], tour: [{ room: { en: 'Kitchen' }, photos: ['guide/kitchen-1.jpg'] }, { room: { en: 'Pool' }, photos: ['guide/pool-1.jpg'] }], amenities: [{ t: { en: 'What this place offers' }, items: [{ en: 'Pool' }] }], amenFirst: 8 } } } };
    const ed = await open(browser, made, 360, 780);
    await ed.p.goto('http://editor.test/'); await ready(ed.p); await go(ed.p, '#housepage'); await settle(ed.p, 300);
    ok('editor: the house page a build writes opens, with its rooms in order', (await ed.p.$$('[data-cardmove="files/house-page/tour/1"]')).length === 2 && !ed.errors.length, ed.errors.join(' | '));
    await ed.p.fill('#cmAmQ', 'dish'); await settle(ed.p, 150); await ed.p.click('[data-amput="dishwasher"]'); await settle(ed.p, 300);
    ok('editor: an amenity from the list goes into its group, already in every language', (await ed.p.$$eval('.cmi summary b', els => els.map(e => e.textContent))).includes(AMEN.groups.find(g => g.id === 'kitchen').t[EL]) && !ed.errors.length, ed.errors.join(' | '));
    await ed.p.fill('#cmAmQ', 'dish'); await settle(ed.p, 150);
    ok('editor: an amenity already in the guide is not offered again', !(await ed.p.$('[data-amput="dishwasher"]')));
    await ed.ctx.close(); }
  // ---- Every photo of the listing, each in its room (Yohann, 27 Nov 2026, after a house with 37 photos in 20 rooms had come
  // out with 16, one a room: "it seems that it only extrated one photo per room, not all"). A house read in those days has 16:
  // read again, it gets the others; a photo the host took out stays out; the host's own photos are counted apart. ----
  { const tour = [['Salón 1', 'Living room', 6], ['Cocina completa', 'Kitchen', 1], ['Dormitorio 1', 'Bedroom', 2], ...Array.from({ length: 7 }, (_, i) => ['Dormitorio ' + (i + 2), 'Bedroom', 1]), ['Baño completo 1', 'Bathroom', 1], ['Patio trasero', 'Garden', 5], ['Patio', 'Terrace', 2], ['Exterior', 'Outside', 2], ['Fotos adicionales', 'Other', 11]];
    const all = tour.flatMap(([cap, room, k]) => Array.from({ length: k }, (_, j) => ({ src: `https://a0.muscache.com/im/pictures/every-${cap.replace(/\W/g, '')}-${j}.jpg`, cap, room })));
    const old = tour.map(([cap]) => all.find(x => x.cap === cap));   // the read of those days: one photo a room, 16 of them
    const G = { ...B, answers: { ...B.answers, rooms: undefined, listingPhotos: old.map(x => x.src), _remote: old.map((x, i) => ({ id: 'ev' + i, kind: 'photo', remote: true, src: x.src, url: x.src + '?im_w=720', name: x.cap, room: x.room, roomLabel: x.cap })) } };
    const read = { photos: all.map(x => x.src), photoCaps: all.map(x => x.cap), photoRooms: all.map(x => x.room) };
    const again = (route, body) => setTimeout(() => json(route, body.stage === 'page' ? { ...PAGE, ...read, src: { text: 'listing text', title: 'x', photos: read.photos } } : { ...WRITE, ...read }), body.stage === 'page' ? 300 : 900);
    const { ctx, p, errors } = await open(browser, G, 1280, 860, {}, again);
    await p.goto('http://editor.test/'); await ready(p); await go(p, '#photos'); await p.waitForSelector('.rm .thumb', { timeout: 5000 }).catch(() => {});
    const inRooms = () => p.$$eval('.rm[data-rmi]', els => Object.fromEntries(els.map(e => [e.querySelector('[data-rmname]').value, e.querySelectorAll('.thumb:not(.pending)').length])));
    const r0 = await inRooms();
    ok('every photo: a house read in those days has one photo a room', Object.keys(r0).length === tour.length && Object.values(r0).every(n => n === 1), JSON.stringify(r0));
    await p.click('.rm[data-rmi="1"] .thumb [data-del]'); await settle(p, 500);   // the host takes the kitchen's photo out
    await go(p, '#listing'); await p.click('#loadListing'); await p.waitForSelector('#loadListing', { timeout: 8000 }).catch(() => {}); await settle(p, 600);   // read again: the page, then the writing
    await go(p, '#photos'); await p.waitForSelector('.rm .thumb', { timeout: 5000 }).catch(() => {}); await settle(p, 300);
    const r1 = await inRooms(), total = Object.values(r1).reduce((a, b) => a + b, 0);
    ok('every photo: read again, every room has all its photos (6 in the first living room, 11 additional ones), none twice', r1['Salón 1'] === 6 && r1['Dormitorio 1'] === 2 && r1['Patio trasero'] === 5 && r1['Fotos adicionales'] === 11 && total === all.length - 1, JSON.stringify(r1) + ' ' + total);
    ok('every photo: the one the host took out stays out', !r1['Cocina completa'], JSON.stringify(r1['Cocina completa'] || 0));
    await p.setInputFiles('.rm[data-rmi="0"] .rm-add input', { name: 'own.png', mimeType: 'image/png', buffer: PNG4 });
    await p.waitForFunction(() => document.querySelectorAll('.rm[data-rmi="0"] .thumb:not(.pending)').length === 7, null, { timeout: 5000 }).catch(() => {});
    ok('every photo: the host still adds photos of their own (theirs are counted apart from the listing\'s)', (await inRooms())['Salón 1'] === 7 && !/Up to 16 here/.test(await p.textContent('body')), JSON.stringify((await inRooms())['Salón 1']));
    ok('every photo, 1280 px: the page is not wider than the screen', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    await p.$eval('.rm[data-rmi="0"]', e => e.scrollIntoView({ block: 'start' })); await settle(p, 300);
    await p.screenshot({ path: join(SHOTS, 'rooms-every-photo-1280.png') });
    ok('every photo: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // ---- What the place offers: the most asked for, a search, every group, the host's own (Yohann, 2 Nov 2026: its own step, as Airbnb does) ----
  { const G = { ...B, answers: { ...B.answers, amenities: ['Pool', 'BBQ', 'Washing machine', 'Cot or high chair'] } };
    const { ctx, p, errors } = await open(browser, G, 360, 780);
    await p.goto('http://editor.test/'); await ready(p); await go(p, '#offers'); await p.waitForSelector('#amQ', { timeout: 5000 }).catch(() => {});
    const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('porta-onboarding-v1')).A.amenities), wide = () => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    const ticked = () => p.$$eval('.am [data-amen]:checked', els => [...new Set(els.map(e => e.dataset.amen))]);
    ok('amenities: its own step, after Rooms and photos', !!(await p.$('#amQ')) && /What the place offers/.test(await p.textContent('main')));
    ok('amenities: old answers are ticked in the new list', (await ticked()).sort().join() === 'bbq,pool,washer', (await ticked()).join());
    ok('amenities: an old choice the list no longer offers stays, as the host\'s own', /Cot or high chair/.test(await p.textContent('.am-own')));
    for (const w of ['Lavadora en el alojamiento (Gratis)', 'Admite mascotas', 'Televisión de alta definición de 50 pulgadas', 'Free dryer – In unit', 'Lave-linge']) { await p.fill('#amOwn', w); await p.press('#amOwn', 'Enter'); await settle(p, 300); }
    await settle(p, 600);   // the save waits 400 ms after the last change
    const s1 = await saved(), own1 = await p.textContent('.am-own');
    ok('amenities: a listing\'s own words in any language are matched to the list, nothing twice', ['pets', 'tv', 'dryer'].every(x => s1.includes(x)) && s1.filter(x => x === 'washer').length === 1 && !/lavadora|mascotas|pulgadas|dryer|lave/i.test(own1), JSON.stringify(s1));
    await p.fill('#amQ', 'dish'); await settle(p, 150);
    ok('amenities: typing finds it', (await p.$$eval('#amRes [data-amen]', els => els.map(e => e.dataset.amen))).includes('dishwasher'));
    await p.check('#amRes [data-amen="dishwasher"]'); await settle(p, 700);
    ok('amenities: ticking from the search keeps it, and the group counts it', (await saved()).includes('dishwasher') && /1 ticked/.test(await p.textContent('[data-amc="kitchen"]')), JSON.stringify(await saved()));
    await p.fill('#amQ', 'lavavaj'); await settle(p, 150);
    ok('amenities: the search knows the other languages too', (await p.$$eval('#amRes [data-amen]', els => els.map(e => e.dataset.amen))).join() === 'dishwasher');
    await p.fill('#amQ', 'trampoline'); await settle(p, 150);
    await p.click('#amRes [data-amadd]'); await settle(p, 400);
    ok('amenities: something not in the list can be added as written', /trampoline/.test(await p.textContent('.am-own')) && (await saved()).includes('trampoline'), JSON.stringify(await saved()));
    await p.fill('#amOwn', 'jacuzzi'); await p.press('#amOwn', 'Enter'); await settle(p, 400);
    ok('amenities: typed words the list knows become the list\'s own item', (await saved()).includes('hot_tub') && !/jacuzzi/i.test(await p.textContent('.am-own')), JSON.stringify(await saved()));
    await p.click('.am-own [data-amdel="trampoline"]'); await settle(p, 400);
    ok('amenities: the host\'s own can be removed', !(await saved()).includes('trampoline'));
    await p.click('.am-g:has([data-amc="outdoor"]) summary'); await settle(p, 150);
    await p.uncheck('.am-g [data-amen="bbq"]'); await settle(p, 600);
    ok('amenities: unticking in a group unticks it everywhere', !(await saved()).includes('bbq') && !(await p.$eval('.chips [data-amen="bbq"]', e => e.checked)));
    // The host's own words inside a group (Yohann, 27 Nov 2026: "in the 'bathroom' it showed 'beach towels' and I just want 'towel'").
    const inG = (g, w) => p.evaluate(([g, w]) => { const A = JSON.parse(localStorage.getItem('porta-onboarding-v1')).A, d = document.querySelector(`.am-g[data-amg="${g}"]`); return { has: (A.amenities || []).includes(w), g: (A.amenIn || {})[w] || '', chip: [...d.querySelectorAll('.am-x')].some(e => e.textContent.includes(w)), open: d.open, count: d.querySelector('[data-amc]').textContent, yours: !!document.querySelector('.am-own') && document.querySelector('.am-own').textContent.includes(w), focus: document.activeElement === d.querySelector('[data-amnew]') }; }, [g, w]);
    await p.click('.am-g[data-amg="bathroom"] summary'); await settle(p, 150);
    ok('amenities: plain towels are in the list, under Bathroom', !!(await p.$('.am-g[data-amg="bathroom"] [data-amen="towels"]')));
    await p.fill('[data-amnew="bathroom"]', 'Bathrobes'); await p.press('[data-amnew="bathroom"]', 'Enter'); await settle(p, 700);
    const g1 = await inG('bathroom', 'Bathrobes');
    ok('amenities: words typed inside a group are kept there, ticked, the group still open and counting them', g1.has && g1.g === 'bathroom' && g1.chip && g1.open && /^1 /.test(g1.count) && !g1.yours, JSON.stringify(g1));
    ok('amenities: the field is ready for the next one', g1.focus && (await p.inputValue('[data-amnew="bathroom"]')) === '');
    await p.fill('[data-amnew="bathroom"]', 'Hammock'); await p.click('[data-amnewadd="bathroom"]'); await settle(p, 700);
    ok('amenities: words the list knows are ticked where the list has them, and the host is told', (await saved()).includes('hammock') && !(await inG('bathroom', 'Hammock')).chip && /Hammock is in the list: ticked/.test(await p.textContent('body')), JSON.stringify(await saved()));
    await p.uncheck('.am-g [data-amen="hammock"]'); await settle(p, 600);
    await p.click('.am-g[data-amg="bathroom"] [data-amdel="Bathrobes"]'); await settle(p, 700);
    const g2 = await inG('bathroom', 'Bathrobes');
    ok('amenities: taken out again, its group is forgotten and the group stays open', !g2.has && !g2.g && !g2.chip && g2.open, JSON.stringify(g2));
    ok('amenities: nothing wider than the screen at 360 px', !(await wide()));
    await p.screenshot({ path: join(SHOTS, 'amenities-360.png'), fullPage: true });
    await settle(p, 400);
    const offers = await inPhone(p, `d => { const h = [...d.querySelectorAll('.pv-card h3')].find(x => x.textContent === 'What this place offers'); return h ? [...h.nextElementSibling.children].map(li => li.textContent).join(', ') : ''; }`);
    ok('amenities: the phone shows them on the house page, the most asked for first', /^Pool, Hot tub/.test(offers || ''), offers);
    ok('amenities: How things work no longer asks for them', await (async () => { await go(p, '#howto'); await settle(p, 200); return !(await p.$('#amQ')); })());
    // How things work (engine/src/modules/info/README.md, rule 16): nothing in a listing fills it, so its foot never says
    // "Filled in from your listing" while it is empty, and it asks for no file that would not reach the guide.
    { const foot0 = await p.textContent('.card .foot .todo').catch(() => ''), empty = !(await p.inputValue('[data-k="howTos"]').catch(() => 'x'));
      ok('How things work: empty, its foot says only the host knows this, never "Filled in from your listing"', empty && /Only you know this: a listing does not say it/.test(foot0) && !/Filled in/.test(foot0), foot0);
      ok('How things work: no "Manuals or labels" to send (they never reached the guide)', !(await p.$('[data-file="manual"]')) && !/Manuals or labels/.test(await p.textContent('.card')));
      // Rule 18: ready-made tips to tick, those that fit this house (a pool, a hot tub, a washing machine; no air
      // conditioning, no barbecue), most useful first, none ticked for the host. A tick shows the tip in the phone, in
      // its room; another tick takes it out. Seven fit, so all are shown and there is no "more".
      const tips = () => p.$$eval('#how_tips [data-howtip]', xs => xs.map(x => [x.dataset.howtip, x.checked, x.closest('label').textContent.trim()]));
      const tp0 = await tips();
      ok('How things work: the ready-made tips that fit the house, most useful first, none ticked, none for a thing it does not have', tp0.map(x => x[0]).join() === 'pool_kids,wipes,windows,lights,pool_glass,hot_tub,washer' && tp0.every(x => !x[1])
        && tp0[0][2] === 'Children must never be at the pool without an adult.' && !(await p.$('[data-howmore]')), JSON.stringify(tp0.map(x => x[0])));
      ok('How things work: the tips come first, then the host\'s own lines with their line starts', await p.evaluate(() => { const a = document.getElementById('how_tips'), b = document.getElementById('how_asks'), c = document.getElementById('f_howTos');
        return !!(a && b && c) && !!(a.compareDocumentPosition(b) & 4) && !!(b.compareDocumentPosition(c) & 4) && /Your own tips/.test(document.querySelector('label[for="f_howTos"]').textContent); }));
      await p.check('[data-howtip="pool_kids"]'); await p.check('[data-howtip="wipes"]'); await settle(p, 1500);
      const ph1 = (await inPhone(p, `d => d.body.innerText`).catch(() => '')) || '';
      ok('How things work: two taps, and the phone\'s house guide shows both tips, each in its room (Pool, Bathrooms)', /Pool\s*Children must never be at the pool without an adult\./.test(ph1) && /Bathrooms\s*Only toilet paper goes in the toilet/.test(ph1), ph1.replace(/\s+/g, ' ').slice(-260));
      await p.screenshot({ path: join(SHOTS, 'builder-howto-tips-360.png'), fullPage: true });
      await p.uncheck('[data-howtip="wipes"]'); await settle(p, 1500);
      const ph2 = (await inPhone(p, `d => d.body.innerText`).catch(() => '')) || '';
      ok('How things work: a tip unticked leaves the phone; the other stays', !/Only toilet paper/.test(ph2) && /Children must never be at the pool/.test(ph2));
      await go(p, '#stay'); await settle(p, 200); await go(p, '#howto'); await settle(p, 300);
      ok('How things work: the tick is kept when the host comes back to the step', (await tips()).filter(x => x[1]).map(x => x[0]).join() === 'pool_kids');
      await p.uncheck('[data-howtip="pool_kids"]'); await settle(p, 400);
      // Rule 17: the things this house has that guests ask about (it has a pool, a hot tub, a TV, a washing machine, a
      // dryer and a dishwasher by now, no heating and no barbecue), most asked first, as line starts above the text. A
      // tap starts a line and leaves the cursor at its end; the offer then leaves.
      const asks = () => p.$$eval('#how_asks:not([hidden]) [data-howask]', bs => bs.map(b => [b.dataset.howask, b.textContent.trim()]));
      const a0 = await asks(), ids0 = a0.map(x => x[0]).join();
      ok('How things work: the house\'s own things are offered as line starts, most asked first, and nothing it does not have', ids0 === 'pool,hot_tub,tv,washer,dryer,dishwasher' && a0.map(x => x[1]).join('|') === '+ Pool|+ Hot tub|+ TV|+ Washing machine|+ Tumble dryer|+ Dishwasher', JSON.stringify(a0));
      await p.screenshot({ path: join(SHOTS, 'builder-howto-asks-360.png'), fullPage: true });
      await p.click('[data-howask="pool"]'); await settle(p, 200);
      const t1 = await p.evaluate(() => { const t = document.getElementById('f_howTos'); return { v: t.value, focus: document.activeElement === t, at: t.selectionStart }; });
      ok('How things work: a tap starts the line "Pool: " and leaves the cursor at its end; that offer leaves', t1.v === 'Pool: ' && t1.focus && t1.at === 6 && (await asks()).map(x => x[0]).join() === 'hot_tub,tv,washer,dryer,dishwasher', JSON.stringify(t1));
      await p.keyboard.type('the cover key hangs by the door'); await p.click('[data-howask="washer"]'); await settle(p, 200);
      const t2 = await p.inputValue('#f_howTos');
      ok('How things work: the next tap starts a new line under what was written', t2 === 'Pool: the cover key hangs by the door\nWashing machine: ' && (await asks()).map(x => x[0]).join() === 'hot_tub,tv,dryer,dishwasher', JSON.stringify(t2));
      await p.keyboard.type('x'); await settle(p, 900);
      const hp = await inPhone(p, `d => d.body.textContent`).catch(() => '');
      await p.keyboard.press('Backspace'); await settle(p, 900);
      const hp2 = await inPhone(p, `d => d.body.textContent`).catch(() => '');
      ok('How things work: a line nobody finished ("Washing machine: ") is not saved as a tip a guest would read', /Pool: the cover key hangs by the door/.test(await p.evaluate(() => JSON.stringify(typeof A === 'undefined' ? document.getElementById('f_howTos').value : A.howTos))) && !/Washing machine:\s*(\||$)/.test(hp2 || ''), (hp2 || '').slice(0, 80));
      ok('How things work: nothing overlaps, the page is not wider than the screen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await p.fill('[data-k="howTos"]', ''); await settle(p, 200);
      ok('How things work: emptied, every offer is back', (await asks()).length === a0.length);
      await p.fill('[data-k="howTos"]', 'The heating is set on the thermostat by the front door'); await settle(p, 300); await go(p, '#stay'); await settle(p, 200); await go(p, '#howto'); await settle(p, 200);
      const foot1 = await p.textContent('.card .foot .todo').catch(() => '');
      ok('How things work: once the host has written a line, the foot no longer says only they know it, and still not "Filled in"', /^Optional\. Anything you add here saves as you type\./.test(foot1.trim()), foot1);
      await go(p, '#stay'); await settle(p, 200);
      ok('Check-in and rules, filled from the listing, still says so', /Filled in from your listing/.test(await p.textContent('.card .foot .todo').catch(() => ''))); }
    ok('amenities: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // What the place offers on a desktop, in Spanish: a kind the listing named is ticked under its own name (Yohann, 27 Nov
  // 2026: Airbnb's "Cocina de gas" had come out as "Placa de cocina"), and the host adds words of their own inside a group.
  for (const [w, h] of [[1280, 860], [360, 780]]) { const G = { ...B, answers: { ...B.answers, amenities: ['hob_gas', 'pool', 'essentials'], howTos: '' } };
    const { ctx, p, errors } = await open(browser, G, w, h, { 'porta-lang-v1': 'es' });
    await p.goto('http://editor.test/#offers'); await ready(p); await p.waitForSelector('#amQ', { timeout: 5000 }).catch(() => {}); await settle(p, 400);
    await p.click('.am-g[data-amg="kitchen"] summary'); await p.click('.am-g[data-amg="bathroom"] summary'); await settle(p, 200);
    ok(`amenities, ${w} px, Spanish: the gas hob is ticked as "Cocina de gas", the plain hob is not`, (await p.$eval('[data-amen="hob_gas"]', e => e.checked && e.nextElementSibling.textContent)) === 'Cocina de gas' && !(await p.$eval('[data-amen="hob"]', e => e.checked)));
    ok(`amenities, ${w} px, Spanish: the field inside a group speaks the host's language`, (await p.getAttribute('[data-amnew="bathroom"]', 'placeholder')) === '¿Algo más?' && (await p.getAttribute('[data-amnew="bathroom"]', 'aria-label')) === 'Añade algo más a Baño', await p.getAttribute('[data-amnew="bathroom"]', 'aria-label'));
    await p.fill('[data-amnew="bathroom"]', 'Albornoces'); await p.press('[data-amnew="bathroom"]', 'Enter'); await settle(p, 700);
    await p.fill('[data-amnew="bathroom"]', 'Un neceser de bienvenida con jabones artesanos de la zona'); await p.press('[data-amnew="bathroom"]', 'Enter'); await settle(p, 700);
    const box = await p.evaluate(() => { const d = document.querySelector('.am-g[data-amg="bathroom"]'), r = d.getBoundingClientRect(), bad = [...d.querySelectorAll('.am-x, .am-new, .am-new input, .am-new button, .chip')].filter(e => { const b = e.getBoundingClientRect(); return b.left < r.left - 1 || b.right > r.right + 1; }).length; return { own: [...d.querySelectorAll('.am-x')].length, count: d.querySelector('[data-amc]').textContent, bad, wide: document.documentElement.scrollWidth > innerWidth }; });
    ok(`amenities, ${w} px, Spanish: two of the host's own in Baño, counted with the ticked ones, nothing outside its group or wider than the screen`, box.own === 2 && /^3 /.test(box.count) && !box.bad && !box.wide, JSON.stringify(box));
    await p.$eval('.am-g[data-amg="bathroom"]', e => e.scrollIntoView({ block: 'center' })); await settle(p, 200);
    await p.screenshot({ path: join(SHOTS, `amenities-own-${w}-es.png`) });
    ok(`amenities, ${w} px, Spanish: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  // The same step on a desktop, in French: the offers are named in the host's language, beside the phone, nothing overlaps.
  { const G = { ...B, answers: { ...B.answers, amenities: ['Pool', 'BBQ', 'Washing machine', 'Heating', 'Air conditioning'], howTos: '' } };
    const { ctx, p, errors } = await open(browser, G, 1280, 860, { 'porta-lang-v1': 'fr' });
    await p.goto('http://editor.test/#howto'); await ready(p); await settle(p, 400);
    const fr = await p.$$eval('#how_asks:not([hidden]) [data-howask]', bs => bs.map(b => b.textContent.trim()));
    // Rule 18 on a desktop, in French: nine tips fit (pool, barbecue, washing machine, heating, air conditioning), the
    // first six are shown and the rest waits behind one button; the tips are in the host's language.
    const tf = () => p.$$eval('#how_tips [data-howtip]', xs => xs.map(x => [x.dataset.howtip, x.closest('label').textContent.trim()]));
    const tf0 = await tf(), more = (await p.textContent('[data-howmore]').catch(() => '')) || '';
    ok('How things work, desktop, French: six ready-made tips in French, then "3 conseils de plus"', tf0.map(x => x[0]).join() === 'ac,pool_kids,wipes,windows,bbq,heating' && tf0[0][1] === 'Éteignez la climatisation en sortant et gardez les fenêtres fermées quand elle fonctionne.' && more.trim() === '3 conseils de plus', JSON.stringify([tf0.map(x => x[0]), more]));
    await p.screenshot({ path: join(SHOTS, 'builder-howto-tips-1280-fr.png'), fullPage: true });
    await p.click('[data-howmore]'); await settle(p, 200);
    ok('How things work, desktop: the button shows the other three and leaves', (await tf()).map(x => x[0]).join() === 'ac,pool_kids,wipes,windows,bbq,heating,lights,pool_glass,washer' && !(await p.$('[data-howmore]')));
    await p.check('[data-howtip="ac"]'); await p.check('[data-howtip="bbq"]'); await p.check('[data-howtip="heating"]'); await p.check('[data-howtip="washer"]'); await settle(p, 1500);
    const pf = (await inPhone(p, `d => d.body.innerText`).catch(() => '')) || '';
    ok('How things work, desktop: four taps and the phone\'s house guide has four tips, in the guide\'s language, with nothing typed', /Éteignez la climatisation/.test(pf) && /Ne laissez jamais le barbecue/.test(pf) && /Baissez le chauffage/.test(pf) && /Laissez la porte du lave-linge/.test(pf), pf.replace(/\s+/g, ' ').slice(0, 260));
    ok('How things work, desktop, French: the house\'s things in the host\'s language, most asked first', fr.join('|') === '+ Chauffage|+ Climatisation|+ Piscine|+ Lave-linge|+ Barbecue', fr.join('|'));
    await p.click('[data-howask="heating"]'); await settle(p, 200); await p.keyboard.type('le thermostat est près de la porte'); await settle(p, 300);
    ok('How things work, desktop, French: the line starts with the thing\'s French name', (await p.inputValue('#f_howTos')) === 'Chauffage: le thermostat est près de la porte');
    ok('How things work, desktop: the page is not wider than the screen, the phone is beside the step', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && !!document.querySelector('.side-phone')));
    await p.click('[data-howask="pool"]'); await settle(p, 1500);   // a second line, started and not finished
    const ph = await inPhone(p, `d => d.body.innerText`).catch(() => "");
    ok('How things work, desktop: the phone shows the finished line and not the one only started ("Piscine: ")', /Chauffage:?\s*le thermostat est près de la porte/.test(ph || '') && !/Piscine/.test(ph || ''), (ph || '').replace(/\s+/g, ' ').slice(0, 160));
    await p.screenshot({ path: join(SHOTS, 'builder-howto-asks-1280-fr.png') });
    ok('How things work, desktop: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}
async function gNearby() {
  // ---- Places nearby: one card at a time, dragged with a finger or the arrow keys; each yes lands in the phone ----
  // The first card's photo has an author (Google's authorAttributions, as /api/places passes them on), the second's none.
  { const places = ['Cala Test', 'Castell Test', 'Camí Test', 'Jardins Test'].map((name, i) => ({ id: 'tp' + i, name, rating: 4.5, reviews: 200, type: 'Beach', maps: 'https://maps.google.com/?q=' + i, summary: 'A test place.', lat: A0.lat, lng: A0.lng, km: 2 + i, photo: photos[i] || (i < 2 ? '/api/photo?name=test-' + i : null),
      photoBy: i === 0 ? [{ name: 'Ana Test', uri: 'https://maps.google.com/maps/contrib/123' }] : [] }));
    const deck = async (w, h, lang) => { const o = await open(browser, B, w, h);
      await o.ctx.route('**/api/places**', r => json(r, new URL(r.request().url()).searchParams.get('probe') ? { ok: true, enabled: true } : { ok: true, lat: A0.lat, lng: A0.lng, places }));
      await o.p.goto('http://editor.test/' + (lang ? '?lang=' + lang : '')); await ready(o.p); await go(o.p, '#nearby'); await o.p.waitForSelector('.sw-card', { timeout: 5000 }).catch(() => {}); return o; };
    // The author's line sits on the photo, on a line of its own: it touches neither the name, the rating line, the buttons nor the photo's edges.
    const byClear = q => q.evaluate(() => { const b = document.querySelector('.sw-card .sw-by'), ph = document.querySelector('.sw-card .sw-ph'); if (!b || !ph) return false;
      const B = b.getBoundingClientRect(), P = ph.getBoundingClientRect(), hit = (a, c) => a.right > c.left + 1 && c.right > a.left + 1 && a.bottom > c.top + 1 && c.bottom > a.top + 1;
      const others = [...document.querySelectorAll('.sw-card .sw-on h3, .sw-card .sw-on small, .sw-card .sw-on p:not(.sw-by), .sw-btns')].map(e => e.getBoundingClientRect());
      return B.top >= P.top && B.bottom <= P.bottom && B.left >= P.left && B.right <= P.right && !others.some(r => hit(B, r)); });
    const { ctx, p, errors } = await deck(1280, 860);
    const top = () => p.$eval('.sw-card h3', e => e.textContent).catch(() => null);
    const drag = async dx => { const [x, y] = await p.$eval('.sw-card', e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + 80]; });
      await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(x + dx * i / 8, y); await p.waitForTimeout(16); } await p.mouse.up(); await settle(p, 450); };
    await drag(40);
    ok('Places nearby: "Google Maps" is written on the card', await p.isVisible('.sw-card .sw-on a:has-text("Google Maps")'));
    ok('Places nearby: a photo by someone Google names says so on the card, the name a link to their page', (await p.textContent('.sw-card .sw-by').catch(() => '')).replace(/\s+/g, ' ').trim() === 'Photo: Ana Test' && (await p.getAttribute('.sw-card .sw-by a', 'href').catch(() => '')) === 'https://maps.google.com/maps/contrib/123' && (await p.getAttribute('.sw-card .sw-by a', 'target').catch(() => '')) === '_blank');
    ok('Places nearby: the photo\'s author on its own line, over the photo, touching nothing', await byClear(p));
    ok('Places nearby: the phone beside Google\'s card has no map', await inPhone(p, d => !d.querySelector('canvas, .maplibregl-map, iframe')));
    ok('Places nearby: a short drag puts the card back', (await top()) === 'Cala Test' && (await p.$eval('.sw-card', e => e.style.transform)) === '' && /0 recommended/.test(await p.textContent('.sw-count')));
    await drag(160);
    ok('Places nearby: dragging right recommends it, the next card comes up', (await top()) === 'Castell Test' && /1 recommended/.test(await p.textContent('.sw-count')), (await p.textContent('.sw-count')).trim());
    ok('Places nearby: a card whose photo has no author shows no author line', !(await p.$('.sw-card .sw-by')));
    await drag(-160);
    ok('Places nearby: dragging left skips it', (await top()) === 'Camí Test' && /1 recommended/.test(await p.textContent('.sw-count')));
    await p.focus('.sw-card'); await p.keyboard.press('ArrowRight'); await settle(p, 450);
    ok('Places nearby: the arrow keys work, and the next card keeps the focus', (await top()) === 'Jardins Test' && await p.evaluate(() => document.activeElement.classList.contains('sw-card')));
    await p.click('[data-swlast]'); await settle(p, 300);
    ok('Places nearby: Undo brings the last card back', (await top()) === 'Camí Test' && /1 recommended/.test(await p.textContent('.sw-count')));
    await p.fill('[data-swc="tp0"]', 'Go at sunset'); await settle(p, 1200);
    { const S = (await stored(p)).swipes || {}, v = Object.values(S);
      ok('Places nearby: a swipe saves only the id, yes or no, the list and the host\'s comment', v.length === 2 && v.every(x => Object.keys(x).every(k => ['id', 'd', 'cat', 'c'].includes(k))) && S.tp0.d === 'yes' && S.tp0.c === 'Go at sunset' && S.tp1.d === 'no' && !('c' in S.tp1), JSON.stringify(S));
      ok('Places nearby: Your picks shows the kept card from the live deck, with Google Maps', /Cala Test/.test(await p.textContent('.sw-picks')) && (await p.textContent('.sw-pick a').catch(() => '')) === 'Google Maps'); }
    await settle(p, 600);
    const inGuide = await inPhone(p, d => d.body.textContent);
    ok('Places nearby: a recommended place is in the phone, as the host\'s pick', /Cala Test/.test(inGuide || '') && !/Castell Test/.test(inGuide || ''));
    ok('Places nearby, desktop: the card and its buttons above the bottom bar', await p.evaluate(() => document.querySelector('.sw-btns').getBoundingClientRect().bottom <= document.getElementById('navbar').getBoundingClientRect().top));
    const path = await p.$$eval('.rail a.si', as => as.map(a => a.querySelector('.st').textContent));
    ok('builder: Eat and drink is on the path, right after Attractions (hand-picked, never searched)', path.indexOf('Eat and drink') === path.indexOf('Attractions') + 1 && path.indexOf('Eat and drink') < path.indexOf('Only you know'), path.slice(0, 5).join(' > '));
    ok('builder: each Around you step says what goes in it (Attractions: museums; Eat and drink: restaurants, cafés)', /museums/i.test(await p.textContent('.mhead').catch(() => '')) && (await (async () => { await go(p, '#favourites'); return /restaurants, cafés/i.test(await p.textContent('.mhead p').catch(() => '')); })()));
    await go(p, '#look'); await settle(p, 300);
    const nb = await p.$('[data-sec="nightlife"]');
    ok('builder: Nightlife is a section of its own, off at first', !!nb && !(await nb.isChecked()));
    await p.$eval('[data-sec="nightlife"]', e => e.closest('label').scrollIntoView({ block: 'center' })); await p.click('[data-sec="nightlife"]', { force: true }); await settle(p, 400);   // in the middle: just into view, it is under the fixed bottom bar
    const path2 = await p.$$eval('.rail a.si', as => as.map(a => a.querySelector('.st').textContent));
    ok('builder: switched on, Nightlife is on the path right after Eat and drink', path2.indexOf('Nightlife') === path2.indexOf('Eat and drink') + 1, path2.slice(0, 7).join(' > '));
    ok('builder: the path is the listing, the name and languages, The look, Your area, then the places', path2.slice(0, 6).join(' > ') === 'Load your listing > Name and languages > The look > Your area > Attractions > Eat and drink', path2.slice(0, 6).join(' > '));
    ok('builder: Guide sections and Your area are no longer under "Filled in for you"', !path2.includes('Guide sections') && path2.indexOf('Your area') < path2.indexOf('Only you know'));
    const stepOff = async id => { await p.$eval(`[data-sec="${id}"]`, e => e.closest('label').scrollIntoView({ block: 'center' })); const y = await p.evaluate(() => scrollY); await p.click(`[data-sec="${id}"]`, { force: true }); await settle(p, 500); return Math.abs((await p.evaluate(() => scrollY)) - y) < 2; };
    const steps = () => p.$$eval('.rail a.si', as => as.map(a => a.querySelector('.st').textContent)), tiles = () => inPhone(p, d => [...d.querySelectorAll('.pv-sec b')].map(e => e.textContent).join(' | '));
    ok('builder: the phone Home has what the guide has, the two groups of tiles, and no tile for Wi-Fi or check-out', /Our favourite places to eat/.test(await tiles()) && !/Wi-Fi|Check-in/.test(await tiles()) && /At the house.*Around the house/.test(((await inPhone(p, d => d.body.textContent)) || '').replace(/\s+/g, ' ')), await tiles());
    ok('builder: the phone has no description under the cover, as in the guide, and always the Wi-Fi', !(await inPhone(p, d => !!d.querySelector('.pv-welcome'))) && /Wifi/.test(await inPhone(p, d => d.querySelector('.pv-facts').textContent)));
    await p.screenshot({ path: join(SHOTS, 'look-sections.png') });
    const stays = await stepOff('eat');
    ok('builder: switching Eat and drink off takes it off the steps and the phone, and the page stays where it is', !(await steps()).includes('Eat and drink') && !/Our favourite places to eat/.test(await tiles()) && stays, (await steps()).slice(0, 8).join(' > '));
    await stepOff('eat');
    ok('builder: switched back on, it comes back in its place', (await steps()).indexOf('Eat and drink') === (await steps()).indexOf('Attractions') + 1);
    await stepOff('todo');
    ok('builder: Attractions goes the same way', !(await steps()).includes('Attractions') && !/Attractions|Things to do|What to do/.test(await tiles()), await tiles());
    await stepOff('todo');
    ok('builder: Check-out and the welcome page cannot be switched off, so they are not offered', !(await p.$('[data-sec="checkout"]')) && !(await p.$('[data-sec="welcome"]')));
    { const asked = []; await ctx.route('**/api/places**', r => { const q = new URL(r.request().url()).searchParams; if (!q.get('probe')) asked.push(`${q.get('radius')} ${q.get('want')}`); return json(r, q.get('probe') ? { ok: true, enabled: true } : { ok: true, lat: A0.lat, lng: A0.lng, places }); });
      await go(p, '#area'); await settle(p, 300);
      ok('Your area: it says what it steers, before the places', /the places you swipe, and how far the markets and events in your guide reach/.test(await p.textContent('.mhead p').catch(() => '')));
      await p.click('[data-radio="radius"][value="1 hour"]', { force: true }); await p.$$eval('[data-multi="guests"]', els => { const f = els.find(e => e.value === 'Families with kids'); if (!f.checked) f.click(); });
      await go(p, '#nearby'); await settle(p, 600);
      ok('Your area: the deck follows the distance and who the guests are', asked.some(a => a.startsWith('30000 ') && /Families with kids/.test(a)), asked.join(' / ')); }
    ok('Places nearby: no page errors', !errors.length, errors.join(' | '));
    await ctx.close();
    const m = await deck(360, 780);
    ok('Places nearby, 360 px: the whole card and its buttons on screen, above the bottom bar, no sideways scroll', await m.p.evaluate(() => document.querySelector('.sw-btns').getBoundingClientRect().bottom <= document.getElementById('navbar').getBoundingClientRect().top && document.documentElement.scrollWidth <= innerWidth));
    await m.p.screenshot({ path: join(SHOTS, 'nearby-360.png') });
    await m.ctx.close();
    { const f = await deck(360, 780, 'fr');
      ok('Places nearby, 360 px in French: "Photo : Ana Test" on the photo, touching nothing, no sideways scroll', /^Photo\s:\s*Ana Test$/.test((await f.p.textContent('.sw-card .sw-by').catch(() => '')).trim()) && await byClear(f.p) && await f.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), (await f.p.textContent('.sw-card .sw-by').catch(() => '')).trim());
      await f.p.locator('.sw-card').scrollIntoViewIfNeeded(); await f.p.screenshot({ path: join(SHOTS, 'deck-author-fr-360.png') });
      await f.ctx.close(); }
    // Kept cards from an earlier session, one in the old shape with Google's name and rating in it, and a deck that no
    // longer has them: a kept place with Google Maps by its id, never the name that was saved.
    const K = { ...B, answers: { ...B.answers, swipes: { 'g-kept': { id: 'g-kept', d: 'yes', cat: 'todo', name: 'Old Google Name', rating: 4.6, reviews: 90, c: 'Our favourite' } } } };
    const k = await open(browser, K, 1280, 860);
    await k.ctx.route('**/api/places**', r => json(r, new URL(r.request().url()).searchParams.get('probe') ? { ok: true, enabled: true } : { ok: true, lat: A0.lat, lng: A0.lng, places }));
    await k.p.goto('http://editor.test/#nearby'); await ready(k.p); await k.p.waitForSelector('.sw-picks', { timeout: 5000 }).catch(() => {}); await settle(k.p, 600);
    const pick = await k.p.textContent('.sw-picks').catch(() => ''), href = await k.p.getAttribute('.sw-pick a', 'href').catch(() => '');
    await inPhone(k.p, d => { const b = d.querySelector('[data-pv="todo"]'); b && b.click(); return 1; }); await settle(k.p, 500);
    const ph = (await inPhone(k.p, d => d.body.textContent)) || '';
    ok('Places nearby, a card kept earlier and not in the deck: "A place you kept" with Google Maps by its id, in the picks and the phone, never the saved name', /A place you kept/.test(pick) && /query_place_id=g-kept/.test(href || '') && /A place you kept/.test(ph) && /Our favourite/.test(ph) && !/Old Google Name|4\.6/.test(pick + ph), pick.replace(/\s+/g, ' ').slice(0, 120));
    ok('Places nearby, a card kept earlier: no page errors', !k.errors.length, k.errors.join(' | '));
    await k.ctx.close(); }
  // ---- A second device, signed in, opened straight at a step (backlog 48): the account's answers come in, and the
  // device's near empty ones (only the step it opened) never go over them ----
  { const { ctx, p, errors } = await open(browser, B, 360, 780);
    const pushed = []; await ctx.route(SB + '/rest/v1/guides**', r => { if (r.request().method() === 'PATCH') pushed.push(r.request().postData() || ''); return r.fallback(); });
    await p.goto('http://editor.test/#photos'); await ready(p); await settle(p, 2500);
    const here = await p.evaluate(() => (JSON.parse(localStorage.getItem('porta-onboarding-v1') || '{}').A || {}));
    const empty = pushed.filter(b => { try { return !(JSON.parse(b).answers || {}).placeName; } catch (e) { return false; } });
    ok('second device opened at a step: the account\'s answers come in, nothing near empty is saved over them', here.placeName === B.answers.placeName && !empty.length, `${here.placeName} / ${empty.length} of ${pushed.length} saves without the answers`);
    ok('second device: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}
async function gWow() {
  // ---- The wow: a new host pastes their link ----
  { const { ctx, p, errors } = await open(browser, N, 360, 780, {}, listingEs);
    await p.goto('http://editor.test/'); await p.waitForSelector('#st_url', { timeout: 15000 });
    await p.fill('#st_url', 'Check out this home on Airbnb! https://www.airbnb.com/slink/Ab12Cd34'); await p.click('#startGo');   // what a phone's share button copies
    await settle(p, 150, { net: false });   // not the listing's answers: what shows while Claude writes is checked below
    ok('wow: the link opens "This is your guide" at once', (await p.evaluate(() => location.hash)) === '#yours' && !!(await p.$('#phoneFrame')), await p.evaluate(() => location.hash));
    await p.waitForFunction(() => /Writing/.test((document.getElementById('yoursTx') || {}).textContent || ''), null, { timeout: 5000 }).catch(() => {});
    const early = await inPhone(p, d => ({ cover: !!(d.querySelector('.pv-cover') || {}).style && /url\(/.test(d.querySelector('.pv-cover').style.backgroundImage), name: (d.querySelector('.pv-name h1') || {}).textContent }));
    ok('wow: a few seconds in, the phone shows the house photo and name (before Claude)', early && early.cover && early.name === (A0.placeName || 'Test house'), JSON.stringify(early));
    ok('wow: "Make it yours" waits while Claude writes', !!(await p.$('#yoursTx [aria-disabled="true"]')));
    await p.screenshot({ path: join(SHOTS, 'wow-writing-360.png') });
    await p.waitForFunction(() => /Your guide is written/.test((document.getElementById('yoursTx') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
    await settle(p, 2600);   // the tiles pop in one after another
    const tiles = await inPhone(p, d => d.querySelectorAll('.pv-sec').length);
    ok('wow: Claude done, the guide is written and its sections are in the phone', /Your guide is written/.test(await p.textContent('#yoursTx')) && tiles >= 3, `${tiles} sections`);
    ok('wow: a warm message that says what is left to do', /We’ve prefilled your guide from your listing! You now just need to .* to make it yours\./.test(await p.textContent('#yoursTx')), await p.textContent('#yoursTx'));
    ok('wow: 360 px, no sideways scroll', (await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0);
    const cta = await p.$eval('#yoursTx a.btn.primary', e => { const r = e.getBoundingClientRect(); return r.bottom <= innerHeight && r.top >= 0; }).catch(() => false);
    ok('wow: on a phone, Make it yours is on screen without scrolling', cta);
    await p.screenshot({ path: join(SHOTS, 'wow-done-360.png') });
    await inPhone(p, d => { const b = d.querySelector('.pv-sec'); b && b.click(); return 1; }); await settle(p, 400);
    ok('wow: tapping a tile opens that screen in the phone', !!(await inPhone(p, d => d.querySelector('.pv-page'))));
    await p.click('#yoursTx a.btn.primary'); await settle(p, 400);
    ok('wow: "Make it yours" opens the name and web address', (await p.evaluate(() => location.hash)) === '#guide', await p.evaluate(() => location.hash));
    await settle(p, 800);
    const am = await p.evaluate(() => JSON.parse(localStorage.getItem('porta-onboarding-v1')).A.amenities);
    ok('wow: every amenity of the listing, by Airbnb\'s codes, and one it does not know kept as the listing says it', JSON.stringify(am) === JSON.stringify(['pool', 'washer', 'mountain_view', 'Trampolín']), JSON.stringify(am));
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('porta-onboarding-v1')).A);
    ok('wow: the link from a phone\'s share button is kept as the link alone', saved.listingUrl === 'https://www.airbnb.com/slink/Ab12Cd34', saved.listingUrl);
    ok('wow: the listing never switches a section off, even when its writer said no to all of them', !Object.entries(saved.modules || {}).some(([k, on]) => on === false && k !== 'nightlife'), JSON.stringify(saved.modules));
    await go(p, '#photos'); await settle(p, 500);
    const rooms = await p.$$eval('[data-rmname]', els => els.map(e => e.value));
    ok('wow: rooms named from Spanish captions get their English names once the listing is written', rooms.includes('Living room') && rooms.includes('Bedroom 1') && !rooms.some(r => /Salón|Dormitorio/.test(r)), rooms.join(', '));
    ok('wow: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  { const { ctx, p, errors } = await open(browser, N, 1280, 860, {}, listing);
    await p.goto('http://editor.test/'); await p.waitForSelector('#st_url', { timeout: 15000 });
    await p.fill('#st_url', 'https://www.airbnb.com/rooms/12345678'); await p.click('#startGo');
    await p.waitForFunction(() => /Your guide is written/.test((document.getElementById('yoursTx') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
    await settle(p, 2600); await p.screenshot({ path: join(SHOTS, 'wow-desktop.png') });
    await go(p, '#onlyyou'); await settle(p, 300);
    ok('desktop: the phone sits next to the step', await p.$eval('.side-phone', e => getComputedStyle(e).display !== 'none').catch(() => false));
    { const cap = await p.evaluate(() => { const e = document.querySelector('.side-phone .ph-cap'); if (!e) return null; const lh = parseFloat(getComputedStyle(e).lineHeight) || 18, rs = [...e.children].map(x => x.getBoundingClientRect());
        return { b: (e.querySelector('b') || {}).textContent, lines: [...e.children].reduce((n, x) => n + Math.round(x.getBoundingClientRect().height / (parseFloat(getComputedStyle(x).lineHeight) || lh)), 0), apart: rs.length < 2 || rs[0].bottom <= rs[1].top + 0.5 }; });
      ok('desktop: under the phone beside the step, "A preview, not your finished guide" in bold first, at most three lines, nothing on another', !!cap && cap.b === 'A preview, not your finished guide' && cap.lines <= 3 && cap.apart, JSON.stringify(cap)); }
    await p.fill('[data-k="wifiName"]', 'Casa Test Wifi'); await p.fill('[data-k="wifiPassword"]', 'pass-1234'); await settle(p, 900);
    const shown = await inPhone(p, d => d.body.textContent);
    ok('desktop: typing the Wi-Fi updates the phone', /Casa Test Wifi/.test(shown || ''), (shown || '').slice(0, 60));
    await p.fill('[data-k="localTips"]', 'The market is quietest before ten.'); await settle(p, 900);
    ok('desktop: the phone shows the part being filled in (Local tips: the tips as typed)', /Local tips/.test((await inPhone(p, d => (d.querySelector('.pv-page h2') || {}).textContent)) || '') && /quietest before ten/.test((await inPhone(p, d => d.body.textContent)) || ''));
    await p.screenshot({ path: join(SHOTS, 'step-with-phone-desktop.png') });
    const arrows = () => inPhone(p, d => { const a = d.querySelector('.pv-sec .ar'); return a ? getComputedStyle(a).display !== 'none' : null; });
    await go(p, '#look'); await settle(p, 700);   // The look shows the guide's home in the phone
    await p.waitForFunction(() => { try { return !!JSON.parse(localStorage.getItem('porta-onboarding-v1')).A.worldOwn; } catch (e) { return false; } }, null, { timeout: 6000 }).catch(() => {});   // the cover picture read
    await settle(p, 300);
    const start = await stored(p);
    ok('desktop: no colours picked, the phone shows the cover picture\'s (From your cover picked and stored, colour tiles with arrows)', (await arrows()) === true && start.world === 'cover' && !!start.worldOwn && (await p.$eval('#lk_worlds input:checked', e => e.value).catch(() => '')) === 'cover', `${start.world} ${JSON.stringify(start.worldOwn)}`);
    await p.screenshot({ path: join(SHOTS, 'look-start-desktop.png') });
    ok('desktop: the phone draws the guide at a phone\'s width (390 px), scaled into the frame', await p.$eval('#phoneFrame', f => f.offsetWidth === 390 && /scale\(0\.\d+\)/.test(f.style.transform)).catch(() => false));
    const clash = await inPhone(p, d => [...d.querySelectorAll('.pv-sec')].flatMap(el => { const s = getComputedStyle(el, '::before'), b = el.getBoundingClientRect(), n = x => parseFloat(x) || 0;
      const bb = s.boxSizing === 'border-box', w = n(s.width) + (bb ? 0 : n(s.borderLeftWidth) + n(s.borderRightWidth)), h = n(s.height) + (bb ? 0 : n(s.borderTopWidth) + n(s.borderBottomWidth)), x2 = b.right - n(s.right), x1 = x2 - w, y1 = b.top + n(s.top), y2 = y1 + h;
      const boxes = t => { if (t.matches('.ic, .ar')) return [t.getBoundingClientRect()]; const g = d.createRange(); g.selectNodeContents(t); return [...g.getClientRects()]; };
      return [...el.querySelectorAll('b, small, .ic svg, .ar')].filter(t => boxes(t).some(r => r.left < x2 - 1 && r.right > x1 + 1 && r.top < y2 - 1 && r.bottom > y1 + 1)).map(t => el.querySelector('b').textContent); }));
    ok('desktop: in the phone, no tile text under its corner shape', Array.isArray(clash) && clash.length === 0 && !!(await inPhone(p, d => d.querySelectorAll('.pv-sec').length)), (clash || []).join('; '));
    const logoEnd = await p.$eval('.lk-logo', e => e.getBoundingClientRect().bottom), barTop = await p.$eval('#navbar', e => e.getBoundingClientRect().top);
    ok('desktop: The look fits on one screen, its three choices above the bottom bar', logoEnd <= barTop, `logo row ends at ${Math.round(logoEnd)}, bar at ${Math.round(barTop)}`);
    const tile = () => inPhone(p, d => getComputedStyle(d.querySelector('.pv-sec[data-k="emergency"]')).backgroundColor);   // Emergencies: the world's red, as in the guide
    const own = await tile();
    await p.click('#lk_world_country', { force: true }); await settle(p, 700);
    const country = await tile();
    ok('desktop: picking Country changes the phone at once, the same tiles in its colours', (await arrows()) === true && own !== country && country === 'rgb(163, 71, 43)', `${own} -> ${country}`);
    await p.click('#lk_world_cover', { force: true }); await settle(p, 1500);
    const cover = await tile();
    ok('desktop: back to From your cover, the tiles in the phone take the picture\'s colours again', !!cover && cover === own && cover !== country, `${country} -> ${cover}`);
    await p.click('#lk_drawn'); await settle(p, 900);
    ok('desktop: the drawn cover shows in the phone at once', !!(await inPhone(p, d => d.querySelector('.pv-cover.pv-art svg'))) && (await p.$eval('#lk_drawn', e => e.getAttribute('aria-pressed'))) === 'true');
    ok('desktop wow: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  { const slug = B.answers.slug || 'my-house';   // "Preview my guide" saves the answers on the device first, then opens /?preview (the guide's address is the guide's)
    const { ctx, p, errors } = await open(browser, B, 360, 780, { 'porta-onboarding-v1': JSON.stringify({ sid: 'test', A: { ...B.answers, slug } }) });
    await p.goto('http://editor.test/?preview'); await p.waitForSelector('.pv-shell', { timeout: 15000 }).catch(() => {});
    ok('full-page preview (Preview my guide) still opens', !!(await p.$('.pv-shell .pv-in')) && !/Get in touch with Yohann/.test(await p.textContent('body')));
    ok('full-page preview: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}
async function gEditor() {
  // The editor's step House guide as it stands: its parts, their fields "Line under the title", the rows that say guests do not see them, whether "+ Add a part" offers a Check-out part (3 Dec 2026: one list of known parts, the group house-guide-parts).
  const hg = q => q.evaluate(() => ({ cards: document.querySelectorAll('details.cmi[data-open^="files/message/blocks/"]').length, subs: document.querySelectorAll('[data-p^="files/message/blocks/"][data-p$="/sub"]').length,
    hidden: [...document.querySelectorAll('details.cmi[data-open^="files/message/blocks/"] summary .pl-hid:not(.hg-ok)')].map(e => e.textContent), add: !!document.querySelector('#hgAdd [data-hgadd="checkout"]') }));
  const hgList = async q => { if (!(await q.$('#hgAdd'))) { await q.click('[data-hgaddopen]'); await settle(q, 200); } return hg(q); };
  // ---- The editor ----
  { const { ctx, p, errors } = await open(browser, E, 360, 780);
    await p.goto('http://editor.test/'); await ready(p);
    ok('editor: opens straight on a step (no overview)', !!(await p.$('.mhead h1')) && !(await p.$('.hero')), `${await p.evaluate(() => location.hash)}`);
    await p.screenshot({ path: join(SHOTS, 'editor-open-360.png') });
    await go(p, '#home');
    ok('editor: the old #home address opens a step', !(await p.$('.hero')) && !!(await p.$('.mhead h1')));
    await p.click('#openSteps'); await p.waitForSelector('.sheet .si-guide', { timeout: 3000 }).catch(() => {});
    ok('editor: step list starts with the guide', !!(await p.$('.sheet .si-guide')) && !(await p.$$eval('.sheet .si', els => els.some(e => /Overview/.test(e.textContent)))));
    const eg = await p.$$eval('.sheet .sg', els => els.map(e => e.textContent.trim())), first = await p.$eval('.sheet .sg + a.si .st', e => e.textContent).catch(() => '');
    ok('editor: Wi-Fi missing (the test copy has none) is listed first, under "Needs you"', eg[0] === 'Needs you' && first === 'Wi-Fi', `${eg[0]}: ${first}`);
    await p.screenshot({ path: join(SHOTS, 'editor-steps-360.png') });
    await p.click('.sheet-x');
    await everyPage(p, 'editor');
    await go(p, '#housepage'); await settle(p, 200);
    const tourNames = () => p.$$eval('[data-open^="files/house-page/tour/"] > summary b', els => els.map(e => e.textContent)), up = n => `[data-cardmove="files/house-page/tour/${n}"][data-dir="-1"]`, down = n => `[data-cardmove="files/house-page/tour/${n}"][data-dir="1"]`, t0 = await tourNames();
    ok('editor: the rooms of the house page have arrows; the first cannot go up', t0.length > 2 && await p.$eval(up(0), e => e.disabled) && !(await p.$eval(down(0), e => e.disabled)), t0.slice(0, 3).join());
    await p.$eval(down(0), e => e.scrollIntoView({ block: 'center' })); await p.screenshot({ path: join(SHOTS, 'editor-rooms-360.png') });
    await p.click(down(0)); await settle(p, 200);
    const t1 = await tourNames();
    ok('editor: an arrow moves the room and does not open it', t1[0] === t0[1] && t1[1] === t0[0] && !(await p.$('details[data-open^="files/house-page/tour/"][open]')), t1.slice(0, 3).join());
    await p.click(up(1)); await settle(p, 200);
    await go(p, '#howto'); await settle(p, 200);
    ok('editor: the parts of the house guide can be put in order too', !!(await p.$('[data-cardmove="files/message/blocks/1"][data-dir="-1"]')));
    // The house guide's parts (engine/src/modules/info/README.md, rules 11 and 12): every part can have a line under its
    // title; on the reference guide no part is hidden from guests and there is a Check-out part, so none is offered.
    const h0 = await hgList(p);
    ok('editor: House guide: the two times of the stay are fields, check-in and check-out, and one line says where guests read them', !!(await p.$('[data-p="files/house/checkin"][type="time"]')) && !!(await p.$('[data-p="files/house/checkout"][type="time"]'))
      && /Guests read these two times on the home page and at the top of the Check-out part/.test(await p.textContent('.edz')));
    ok('editor: House guide: every part can have a line under its title; the reference guide hides no part and has its Check-out part, so "+ Add a part" does not offer one', h0.cards > 2 && h0.subs === h0.cards && !h0.hidden.length && !h0.add, JSON.stringify(h0));
    ok('editor: no page errors (phone)', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // A guide as the maker builds one: a part with photos and no words, and no Check-out part (rules 11 and 12), at both widths.
  for (const [w, h] of [[360, 780], [1280, 860]]) { const c1 = JSON.parse(JSON.stringify(E.content)), bl = c1.files.message.blocks;
    Object.assign(bl[0], { items: [] }); delete bl[0].body; delete bl[0].links; bl.splice(bl.findIndex(x => x.id === 'checkout'), 1);
    const { ctx, p, errors } = await open(browser, { ...E, content: c1, draft: null }, w, h, { 'porta-editor-step-v1': JSON.stringify({ [E.id]: 'howto' }) });
    await p.goto('http://editor.test/'); await p.waitForSelector('.edz .cm-h', { timeout: 15000 }).catch(() => {});
    const h1 = await hgList(p);
    ok(`editor ${w}: House guide: a part with photos and no words says guests do not see it; with no Check-out part, "+ Add a part" offers one`, h1.hidden.length === 1 && /Guests do not see this part yet/.test(h1.hidden[0]) && h1.add, JSON.stringify(h1));
    await p.screenshot({ path: join(SHOTS, `editor-houseguide-${w}.png`) });
    await p.click('[data-hgadd="checkout"]'); await settle(p, 250);
    const h2 = await p.evaluate(() => { const c = [...document.querySelectorAll('details.cmi[data-open^="files/message/blocks/"]')].pop(), a = document.activeElement;
      return { title: c.querySelector('summary b').textContent, open: c.open, note: (c.querySelector('summary .pl-hid:not(.hg-ok)') || {}).textContent || '', focus: a && a.dataset ? a.dataset.p || '' : '', add: !!document.querySelector('#hgAdd [data-hgadd="checkout"]') }; });
    ok(`editor ${w}: House guide: the Check-out part added from "+ Add a part": once, at the end, its title the generator's, open, its first line ready to type; the house has a check-out time, so guests see the part at once (rule 14)`, h2.title === HG_TITLE('checkout')[EL] && h2.open && !h2.note && /\/items\/0$/.test(h2.focus) && !h2.add && (await hg(p)).cards === h1.cards + 1, JSON.stringify(h2));
    await p.keyboard.type('Leave the keys on the table.'); await settle(p, 300);
    const h3 = await hg(p);
    ok(`editor ${w}: House guide: with a line typed in the new part, still only the part with no words says guests do not see it`, h3.hidden.length === 1, JSON.stringify(h3.hidden));
    // No check-out time: the new part has no words until a line is typed, and its note follows the typing.
    await p.fill('[data-p="files/house/checkout"]', ''); await settle(p, 300);
    await p.fill('[data-p="files/message/blocks/9/items/0"]', ''); await settle(p, 300);
    const noTime = (await hg(p)).hidden.length;
    await p.fill('[data-p="files/message/blocks/9/items/0"]', 'Leave the keys on the table.'); await settle(p, 300);
    ok(`editor ${w}: House guide: with no check-out time, an empty Check-out part says guests do not see it, until a line is typed`, noTime === 2 && (await hg(p)).hidden.length === 1, String(noTime));
    ok(`editor ${w}: House guide: nothing overlaps, the page is not wider than the screen`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await p.screenshot({ path: join(SHOTS, `editor-houseguide-added-${w}.png`) });
    ok(`editor ${w}: House guide: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  { const { ctx, p } = await open(browser, E, 360, 780, { 'porta-editor-step-v1': JSON.stringify({ [E.id]: 'look' }) });
    await p.goto('http://editor.test/'); await ready(p);
    ok('editor: reopens on the step left last time', (await p.evaluate(() => location.hash)) === '#look');
    await ctx.close(); }
  { const { ctx, p, errors } = await open(browser, E, 1280, 860);
    await ctx.route(u => u.pathname === '/api/places', route => { const q = new URL(route.request().url()).searchParams;
      return json(route, q.get('id') ? { ok: true, place: { id: 'g-ull', lat: 41.28, lng: 1.48, km: 3 } } : q.get('suggest') ? { ok: true, places: [{ id: 'g-ull', name: 'Restaurant Ull de Llebre', where: 'La Bisbal del Penedès, Spain', km: 3 }] } : { ok: true, enabled: true }); });
    await p.goto('http://editor.test/#guide'); await ready(p); await settle(p, 500);
    const src = () => p.$eval('#cmPhoneFrame', f => f.getAttribute('src')).catch(() => '');
    ok('editor, desktop: the phone sits next to the step and shows the guide itself, with the changes', await p.$eval('.side-phone', e => getComputedStyle(e).display !== 'none').catch(() => false) && /^https?:\/\/[^/]+\/[^/?]+\?preview#home$/.test(await src()), await src());
    const sec = await p.evaluate(() => ['todo', 'rubbish', 'contacts', 'transport', 'events'].find(id => document.querySelector(`.rail a.si[href="#${id}"]`)));
    await go(p, '#' + sec); await settle(p, 400);
    ok('editor, desktop: a section step shows that section in the phone', new RegExp('#s/').test(await src()), `${sec}: ${await src()}`);
    const lay = await p.evaluate(() => { const a = document.querySelector('.split .col').getBoundingClientRect(), b = document.querySelector('.side-phone').getBoundingClientRect(); return a.right <= b.left && b.right <= innerWidth; });
    ok('editor, desktop: the step and the phone do not overlap', lay);
    await p.screenshot({ path: join(SHOTS, 'editor-phone-desktop.png') });
    const before = ctx.viewer || 0; await go(p, '#guide'); await settle(p, 400);
    const loads = ctx.viewer || 0, field = await p.$('.edz input[type="text"], .edz textarea');
    if (field) { await field.fill(((await field.inputValue()) || '') + ' '); await settle(p, 2200); }
    ok('editor, desktop: a saved change reloads the phone', !!field && (ctx.viewer || 0) > loads, `${before} -> ${loads} -> ${ctx.viewer}`);
    // Google's suggestions on screen: the phone shows the guide's Home (no map), and goes back to the step's screen after.
    await go(p, '#restaurants'); await settle(p, 500);
    const hash = () => p.$eval('#cmPhoneFrame', f => f.contentWindow.location.hash).catch(() => '');
    const own = await hash();
    await p.click('[data-addit="files/restaurants/items"]'); await settle(p, 400);
    const gsp = 'details.cmi[open] [data-gsp]'; await p.locator(gsp).pressSequentially('ull de', { delay: 20 }); await p.waitForSelector('details.cmi[open] .pl-sug button', { timeout: 3000 }).catch(() => {}); await settle(p, 600);   // the phone may still be loading after the new card
    const listing = await hash();
    await p.click('details.cmi[open] .pl-sug button'); await settle(p, 800);
    const found = await hash();
    await p.click('details.cmi[open] > summary'); await settle(p, 400);
    ok('editor, desktop: while Google\'s list or the place found is on screen, the phone shows Home (no map), then the step\'s screen again', /^#s\//.test(own) && listing === '#home' && found === '#home' && (await hash()) === own, [own, listing, found, await hash()].join(' > '));
    ok('editor, desktop phone: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // The editor finds a place the same way: the host picks it as they type, and the place takes Google's id and position (dated)
  // and the distance; its name is the host's words. /api/places?id= answers only { id, lat, lng, km } (Google's terms).
  { const { ctx, p, errors } = await open(browser, E, 360, 780), read = [], saved = [];
    p.on('request', r => { if (r.method() === 'PATCH' && /\/rest\/v1\/guides/.test(r.url())) saved.push(r.postData()); });
    await ctx.route(u => u.pathname === '/api/places', route => { const q = new URL(route.request().url()).searchParams; if (q.get('id')) read.push(q.get('id'));
      return json(route, q.get('id') ? { ok: true, place: { id: 'g-ull', lat: 41.28, lng: 1.48, km: 3 } } : q.get('suggest') ? { ok: true, places: [{ id: 'g-ull', name: 'Restaurant Ull de Llebre', where: 'La Bisbal del Penedès, Spain', km: 3 }] } : { ok: true, enabled: true }); });
    await p.goto('http://editor.test/#restaurants'); await ready(p); await settle(p, 300);
    await p.click('[data-addit="files/restaurants/items"]'); await settle(p, 250);
    const card = 'details.cmi[open]:has([data-gsp])', field = card + ' [data-gsp]';
    ok('editor, finding a place: one search field, no second button', !!(await p.$(field)) && !(await p.$('[data-gfind]')));
    ok('editor, finding a place: a new place starts with it, above the name it will fill in', await p.evaluate(sel => { const f = document.querySelector(sel), n = f.closest('details').querySelector('input[data-p$="/name"]'); return !!n && f.getBoundingClientRect().top < n.getBoundingClientRect().top; }, field));
    await p.locator(field).pressSequentially('llul de llebre', { delay: 20 });
    await p.waitForSelector(card + ' .pl-sug button', { timeout: 3000 }).catch(() => {});
    await p.locator(card + ' .pl-sug').scrollIntoViewIfNeeded().catch(() => {}); await p.screenshot({ path: join(SHOTS, 'editor-place-lookup-360.png') });
    await p.click(card + ' .pl-sug button').catch(() => {});
    await p.waitForFunction(() => [...document.querySelectorAll('details.cmi')].some(d => /Llul de Llebre/.test(d.querySelector('summary').textContent)), null, { timeout: 5000 }).catch(() => {});
    const got = await p.evaluate(() => { const d = [...document.querySelectorAll('details.cmi')].find(x => /Llul de Llebre/.test(x.querySelector('summary').textContent)); return d ? { head: d.querySelector('summary').textContent, text: d.textContent, link: (d.querySelector('[data-glive] a') || {}).textContent, name: d.querySelector('input[data-p$="/name"]') && d.querySelector('input[data-p$="/name"]').value } : {}; });
    ok('editor, finding a place: the pick is read by its id, fills the empty name with the host\'s words and the distance, and no town of Google\'s', read[0] === 'g-ull' && got.name === 'Llul de Llebre' && /3\skm/.test(got.head || '') && !/La Bisbal/.test(got.head || ''), JSON.stringify({ read, ...got, text: undefined }));
    await p.locator('details.cmi[open] [data-glive]').scrollIntoViewIfNeeded().catch(() => {}); await p.screenshot({ path: join(SHOTS, 'editor-place-found-360.png') });
    ok('editor, finding a place: it says what it found on Google, with Google Maps beside it, so the host can tell', /Found: Restaurant Ull de Llebre, La Bisbal del Penedès, Spain, 3 km from the house/.test(got.text || '') && got.link === 'Google Maps');
    await settle(p, 2500);
    { let it = null; try { const c = JSON.parse(saved[saved.length - 1] || '{}').draft.content; it = c.files.restaurants.items.find(x => x.gid === 'g-ull'); } catch (e) { /* not saved */ }
      const day = new Date().toISOString().slice(0, 10), en = it && (typeof it.name === 'object' ? it.name.en || Object.values(it.name)[0] : it.name);
      ok('editor, finding a place: the guide keeps Google\'s id, its dated position, the distance and a Google Maps link by the id, and no name, town, kind or hours of Google\'s', !!it && en === 'Llul de Llebre' && it.lat === 41.28 && it.pos && it.pos.from === 'google' && it.pos.at === day && it.km_from_house === 3 && /query=Llul%20de%20Llebre&query_place_id=g-ull/.test(it.gmaps || '') && !it.town && !(it.schedule || []).length && !(it.type && Object.values(it.type).some(Boolean)) && !JSON.stringify(it).includes('Restaurant Ull de Llebre'), JSON.stringify(it)); }
    ok('editor, finding a place, 360 px: no sideways scroll', (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
    ok('editor, finding a place: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}
async function gEditorNames() {
  // The editor's "Find it on Google", the same rule (cmFindById): a new place keeps the typed words that name it; a search
  // phrase leaves the Name empty, focused and asking, under the place found; its lookup is sent no words (our directory names
  // it) and Publish stops while it has none. A place that has a name only moves its pin. At 1280 px and 360 px.
  for (const [w, h, tag] of [[1280, 860, '1280 px'], [360, 780, '360 px']]) {
    const { ctx, p, errors } = await open(browser, E, w, h), jobs = [], saved = [];
    p.on('request', r => { if (r.method() === 'PATCH' && /\/rest\/v1\/guides/.test(r.url())) saved.push(r.postData()); });
    await ctx.route(u => u.pathname === '/api/places', pnPlaces);
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), route => { const req = route.request(); if (req.method() === 'POST') { jobs.push(JSON.parse(req.postData() || '{}')); return json(route, [{ id: 'job-pn-' + jobs.length }]); } return json(route, []); });
    await p.goto('http://editor.test/#restaurants'); await ready(p); await settle(p, 300);
    const pickIn = async (card, words) => { const f = card + ' [data-gsp]'; await p.locator(f).click(); await p.locator(f).pressSequentially(words, { delay: 15 });
      await p.waitForSelector(card + ' .pl-sug button', { timeout: 3000 }).catch(() => {}); await settle(p, 150); await p.click(card + ' .pl-sug button').catch(() => {}); await settle(p, 900); };
    await p.click('[data-addit="files/restaurants/items"]'); await settle(p, 300);
    const n = await p.$$eval('details.cmi[data-open^="files/restaurants/items/"]', d => d.length), P1 = `files/restaurants/items/${n - 1}`, C1 = `details.cmi[data-open="${P1}"]`;
    await pickIn(C1, 'restaurant La Bisbal del Penedès');
    const st = await p.evaluate(c => { const d = document.querySelector(c), i = d && d.querySelector('input[data-p$="/name"]'), f = d && d.querySelector('[data-glive]');
      return d ? { head: d.querySelector('summary').textContent.replace(/\s+/g, ' ').trim(), value: i && i.value, focused: document.activeElement === i, ph: i && i.placeholder, found: f && f.textContent.replace(/\s+/g, ' ').trim(), above: !!f && !!i && f.getBoundingClientRect().bottom <= i.getBoundingClientRect().top, inView: !!f && f.getBoundingClientRect().top >= 0 && i.getBoundingClientRect().bottom <= innerHeight } : {}; }, C1);
    ok(`name of a pick, editor, ${tag}: a search phrase is not kept: the Name is empty, focused and asks, the place found just above it, in view`, st.value === '' && st.focused && st.ph === 'Now type its name' && /^Found: Restaurant la Societat, Carrer Major, La Múnia, Spain, 18 km from the house/.test(st.found || '') && st.above && st.inView && /^No name yet/.test(st.head || ''), JSON.stringify(st));
    ok(`name of a pick, editor, ${tag}: nothing in the card overlaps, the placeholder is whole`, !(await rowClash(p, C1 + ' .cmb', ['label', 'input', '.hint', 'textarea', 'button', 'a'])).length && await phFits(p, C1 + ' input[data-p$="/name"]'), (await rowClash(p, C1 + ' .cmb', ['label', 'input', '.hint', 'textarea', 'button', 'a'])).join('; '));
    await p.screenshot({ path: join(SHOTS, `editor-name-asked-${w}.png`) });   // as the pick left it: the Name centred, the place found above
    await settle(p, 1500);
    const j1 = jobs.find(j => j.kind === 'place-facts' && j.params && j.params.gid === 'g-soc');
    ok(`name of a pick, editor, ${tag}: its lookup is sent no words (our directory names it), never the search phrase`, !!j1 && !('words' in j1.params && j1.params.words) && !/Bisbal/.test(JSON.stringify(j1)), JSON.stringify(j1 && j1.params));
    { let it = null; for (const b of saved.slice().reverse()) { try { it = JSON.parse(b).draft.content.files.restaurants.items.find(x => x.gid === 'g-soc'); if (it) break; } catch (e) { /* another save */ } }
      ok(`name of a pick, editor, ${tag}: the place keeps Google's id and pin, no name, nothing of the search phrase or Google's name`, !!it && it.lat === 41.33 && !Object.values(it.name || {}).some(Boolean) && !/Bisbal|Societat/.test(JSON.stringify(it)), JSON.stringify(it && { name: it.name, gmaps: it.gmaps })); }
    await p.click('[data-addit="files/restaurants/items"]'); await settle(p, 300);
    const P2 = `files/restaurants/items/${n}`, C2 = `details.cmi[data-open="${P2}"]`;
    await pickIn(C2, 'La Locanda dei Sapori El Vendrell');
    const v2 = await p.$eval(C2 + ' input[data-p$="/name"]', e => e.value).catch(() => null);
    ok(`name of a pick, editor, ${tag}: the name typed with its town keeps the name, and its lookup is given that name`, v2 === 'La Locanda dei Sapori' && /^La Locanda dei Sapori/.test(await p.textContent(C2 + ' summary').catch(() => '')), String(v2));
    await p.$eval(C2 + ' [data-glive]', e => e.scrollIntoView({ block: 'center' })).catch(() => {}); await settle(p, 300); await p.screenshot({ path: join(SHOTS, `editor-name-kept-${w}.png`) });
    await settle(p, 1500);
    const j2 = jobs.find(j => j.kind === 'place-facts' && j.params && j.params.gid === 'g-loc');
    ok(`name of a pick, editor, ${tag}: the lookup of the named place is given the host's name, not the words typed`, !!j2 && j2.params.words === 'La Locanda dei Sapori', JSON.stringify(j2 && j2.params));
    // A place that has a name: Find it on Google moves its pin, its name stays.
    const ri = E.content.files.restaurants.items.findIndex(x => typeof x.lat === 'number' && x.name && (x.name.en || '').trim()), R = `files/restaurants/items/${ri}`, CR = `details.cmi[data-open="${R}"]`, was = E.content.files.restaurants.items[ri].name.en;
    await p.$eval(CR + ' > summary', e => e.scrollIntoView({ block: 'center' })); await p.click(CR + ' > summary'); await settle(p, 300);
    await p.click(CR + ' [data-cchg]'); await settle(p, 250);   // a place with a pin has its search in the form, behind Change
    await pickIn(CR, 'restaurant La Bisbal del Penedès');
    const v3 = await p.$eval(CR + ' input[data-p$="/name"]', e => e.value).catch(() => null);
    ok(`name of a pick, editor, ${tag}: on a place that has a name, a pick only moves the pin`, v3 === was && /Now at 41\.3300, 1\.6000/.test(await p.textContent(CR).catch(() => '')), `${v3} / ${was}`);
    await go(p, '#publish'); await p.click('.card [data-cpublish]').catch(() => {}); await settle(p, 500);
    ok(`name of a pick, editor, ${tag}: Publish stops while it has no name, and says where`, /Not published: 1 entry in Eat and drink has no name\. Name it or delete it\./.test(await p.textContent('#toast').catch(() => '')), await p.textContent('#toast').catch(() => ''));
    ok(`name of a pick, editor, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  // A place the build could not name (generate-site.py "unnamed": no words of the host, none in our directory): never shown to
  // guests, it waits first in its step, under "Needs you", with a Name field; a name moves it into the list.
  for (const [w, h, tag] of [[1280, 860, '1280 px'], [360, 780, '360 px']]) {
    const c2 = JSON.parse(JSON.stringify(E.content)), hs = c2.files.house || {};
    c2.files.todo.unnamed = [{ id: 'place-g-view', gid: 'g-view', lat: (hs.lat || 41.2) + 0.1, lng: (hs.lng || 1.5) + 0.05, km_from_house: 19, town: '', tags: [], flags: [], hostPick: true, pos: { from: 'google', at: new Date().toISOString().slice(0, 10) },
      gmaps: 'https://www.google.com/maps/search/?api=1&query=41.3%2C1.55&query_place_id=g-view', description: Object.fromEntries((c2.site.languages || ['en']).map(l => [l, 'The view at sunset, worth the climb.'])) }];
    const { ctx, p, errors } = await open(browser, { ...E, content: c2 }, w, h), saved = [];
    p.on('request', r => { if (r.method() === 'PATCH' && /\/rest\/v1\/guides/.test(r.url())) saved.push(r.postData()); });
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), route => json(route, route.request().method() === 'POST' ? [{ id: 'job-un-1' }] : []));
    await p.goto('http://editor.test/#todo'); await ready(p); await settle(p, 400);
    const un = await p.evaluate(() => { const s = document.querySelector('.cm-unn'), first = document.querySelector('.edz .cm-unn, .edz details.cmi'); return s ? { t: s.textContent.replace(/\s+/g, ' ').trim(), first: first === s, link: (s.querySelector('a') || {}).href || '' } : null; });
    const rail = w >= 900 ? await p.$$eval('.rail p.sg, .rail a.si .st', els => els.map(e => (e.matches('.sg') ? '#' : '') + e.textContent.trim())).catch(() => []) : null, ni = rail ? rail.indexOf('#Needs you') : -1, nx = rail ? rail.findIndex((x, i) => i > ni && x[0] === '#') : -1;
    ok(`a place with no name, editor, ${tag}: it waits first in its step, says why in one sentence, with Google Maps by its id and the host's comment`, !!un && un.first && /^Waiting for a name\s*Our open directory has no name for this place\. Guests see it once you name it\.\s*✓ Matched on Google Maps · 19 km/.test(un.t) && /The view at sunset/.test(un.t) && /query_place_id=g-view/.test(un.link), JSON.stringify(un));
    if (rail) ok(`a place with no name, editor, ${tag}: Attractions is under "Needs you"`, ni >= 0 && rail.slice(ni, nx < 0 ? undefined : nx).includes('Attractions'), rail.slice(0, 6).join(' > '));
    ok(`a place with no name, editor, ${tag}: nothing in it overlaps, the placeholder is whole`, !(await rowClash(p, '.cm-unn', ['b', '.hint', '.cm-unl', 'input', 'button'])).length && await phFits(p, '.cm-unn input'), (await rowClash(p, '.cm-unn', ['b', '.hint', '.cm-unl', 'input', 'button'])).join('; '));
    await p.$eval('.cm-unn', e => e.scrollIntoView({ block: 'center' })); await settle(p, 300); await p.screenshot({ path: join(SHOTS, `editor-unnamed-${w}.png`) });
    await p.fill('.cm-unn input', 'Mirador del Montmell'); await p.press('.cm-unn input', 'Enter'); await settle(p, 1500);
    const moved = await p.evaluate(() => ({ box: !!document.querySelector('.cm-unn'), card: [...document.querySelectorAll('details.cmi')].some(d => d.open && /Mirador del Montmell/.test(d.querySelector('summary').textContent)) }));
    let it = null, left = null; for (const b of saved.slice().reverse()) { try { const t = JSON.parse(b).draft.content.files.todo; it = t.items.find(x => x.gid === 'g-view'); left = t.unnamed; if (it) break; } catch (e) { /* another save */ } }
    ok(`a place with no name, editor, ${tag}: a name moves it into the list, open, with its pin and comment`, !moved.box && moved.card && !!it && it.name.en === 'Mirador del Montmell' && it.km_from_house === 19 && /sunset/.test(it.description.en) && !left, JSON.stringify({ moved, name: it && it.name, left }));
    ok(`a place with no name, editor, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  // Getting around: the host types a station's name; Google places it, the worker finds its lines (mocked here), the card shows them.
  { const { ctx, p, errors } = await open(browser, E, 360, 780), jobs = [];
    const saved = []; p.on('request', r => { if (r.method() === 'PATCH' && /\/rest\/v1\/guides/.test(r.url())) saved.push(r.postData()); });
    await ctx.route(u => u.pathname === '/api/places', route => json(route, { ok: true, place: { id: 'g-calafell', lat: 41.19, lng: 1.57, km: 9 } }));
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), route => { const req = route.request();
      if (req.method() === 'POST') { const b = JSON.parse(req.postData() || '{}'); if (['taxis', 'apps'].includes((b.params || {}).what)) return json(route, [{ id: 'job-taxis' }]); jobs.push(b); return json(route, [{ id: 'job-tr-1' }]); }   // the step's own taxis job (gTaxis checks it) set aside
      if (/id=eq\.job-taxis/.test(req.url())) return json(route, [{ status: 'done', result: { taxis: [] } }]);
      return json(route, [{ status: 'done', message: '1 line, 1 destination', result: { id: (jobs[0] || {}).params && jobs[0].params.id, badges: [{ t: 'R2 Sud', c: '#00A651', ink: false }], to: [{ dest: { en: 'Barcelona Sants' }, time: '50 min', note: { en: 'direct' } }], link: 'https://example.org/timetable', operator: 'Rodalies', checked: '2026-10-29' } }]); });
    await p.goto('http://editor.test/#transport'); await ready(p); await settle(p, 300);
    ok('Getting around: a station Renfe does not run, the old way behind "Not in the list?": a name or a Google Maps link', !(await p.$('#c_stopq_train')) && !(await p.$('[data-tradd="train"]')) && !(await p.click('[data-trold]')) && !!(await p.$('#c_stopq_train')));
    await p.fill('#c_stopq_train', 'Calafell'); await p.click('[data-stopadd="train"]');
    await p.waitForFunction(() => [...document.querySelectorAll('details.cmi')].some(d => /Calafell/.test(d.querySelector('summary').textContent) && /Found 1 line/.test(d.textContent)), null, { timeout: 15000 }).catch(() => {});
    const job = jobs[0] || {}, card = await p.evaluate(() => { const c = [...document.querySelectorAll('details.cmi')].find(d => /Calafell/.test(d.querySelector('summary').textContent)); return c ? { open: c.open, text: c.textContent.replace(/\s+/g, ' '), tag: !!c.querySelector('[data-p$="/tag"]'), what: !!c.querySelector('[data-p$="/what"]') } : null; });
    ok('Getting around: Google places it under the name the host typed, and the lines are looked up for it', job.kind === 'find-transport' && (job.params || {}).name === 'Calafell' && !!card, JSON.stringify(job.params || {}));
    { let st = null; for (const b of saved) { try { st = JSON.parse(b).draft.content.files.transport.stations.find(x => x.gid === 'g-calafell') || st; } catch (e) { /* another save */ } }
      ok('Getting around: the station keeps Google\'s id and its dated position, and a Google Maps link by the id', !!st && st.name.en === 'Calafell' && st.pos && st.pos.from === 'google' && /query_place_id=g-calafell/.test(st.gmaps || '') && st.km === 9, JSON.stringify(st)); }
    ok('Getting around: the card shows the lines and where they go, the host only adds their words', !!card && /R2 Sud/.test(card.text) && /Barcelona Sants 50 min/.test(card.text) && /Refresh the lines/.test(card.text) && card.tag && card.what, card && card.text.slice(0, 120));
    ok('Getting around, 360 px: no sideways scroll', (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
    await p.screenshot({ path: join(SHOTS, 'transport-360.png'), fullPage: true });
    ok('Getting around: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}
  // The opened place card in Eat and drink, Nightlife and Attractions (11 Nov 2026, Yohann: "never a form to complete"): the
  // kind's tile in the row, the host's own words first (name, comment, Our favourite), "Filled in for you" to look at, and the
  // form behind Change. Markets have the same card, events their kind (below).
function placeKit() {
  const items = s => E.content.files[s].items, ri = items('restaurants').findIndex(x => x.id === 'locanda'), ti = items('todo').findIndex(x => x.id === 'aqualeon'), tn = items('todo').length;
    const RP = `files/restaurants/items/${ri}`, TP = `files/todo/items/${ti}`, NP = `files/todo/items/${tn}`, card = x => `details.cmi[data-open="${x}"]`;
    // A tag the card does not offer, to see it kept ("tapas" on La Locanda).
    const c2 = JSON.parse(JSON.stringify(E.content)); c2.files.restaurants.items[ri].tags = [...(c2.files.restaurants.items[ri].tags || []), 'tapas'];
    const G = { ...E, content: c2 }, L0 = c2.files.restaurants.items[ri];
    // Anything in the opened card that touches something else (a label, a field, a button, a line of the summary), or that
    // sticks out of the card, and the page wider than the screen.
    const clash = (p, sel) => p.evaluate(sel => {
      const c = document.querySelector(sel); if (!c) return ['no card'];
      const cr = c.getBoundingClientRect(), bad = [];
      const els = [...c.querySelectorAll('label, .lab, input, textarea, select, button, .hint, .pl-note, .pl-hl, .pl-mk, .pl-ic, .pl-l > div, .pl-k span, .pl-kg, summary b, summary small, .pl-season > span, .pl-price > span, .cm-times > span, .pl-h')].filter(e => e.getClientRects().length && !e.closest('[hidden]'));
      const r = els.map(e => e.getBoundingClientRect()), nm = e => (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 28);
      els.forEach((e, i) => { if (r[i].right > cr.right + 0.5 || r[i].left < cr.left - 0.5) bad.push('outside: ' + nm(e)); });
      for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
        const a = r[i], b = r[j]; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) bad.push(`${nm(els[i])} / ${nm(els[j])}`); }
      if (document.documentElement.scrollWidth > innerWidth) bad.push('sideways scroll');
      return bad.slice(0, 4); }, sel);
    const NO_BAR = '#navbar{visibility:hidden}';   // a whole card in one picture: the bottom bar would sit on it
    const height = (p, sel) => p.$eval(sel, e => Math.round(e.getBoundingClientRect().height)).catch(() => 0);
    const kindsOk = (p, sel) => p.evaluate(sel => { const ks = [...document.querySelectorAll(sel + ' .pl-k')], cv = document.createElement('canvas').getContext('2d');
      const bad = ks.map(k => k.querySelector('span')).filter(s => { cv.font = getComputedStyle(s).font; const lines = Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight));
        return lines > 2 || s.scrollWidth > s.clientWidth + 1 || s.textContent.split(/\s+/).some(w => cv.measureText(w).width > s.clientWidth + 0.5) || parseFloat(getComputedStyle(s).fontSize) < 13.5; }).map(s => s.textContent);
      const xs = new Set(ks.slice(0, 6).map(k => Math.round(k.getBoundingClientRect().left)));
      return { n: ks.length, heads: [...document.querySelectorAll(sel + ' .pl-kg')].map(h => h.textContent), across: ks.length ? ks.findIndex(k => Math.round(k.getBoundingClientRect().top) > Math.round(ks[0].getBoundingClientRect().top)) : 0, cols: xs.size, bad, tall: Math.min(...ks.map(k => k.getBoundingClientRect().height)) }; }, sel);
    const run = async (w, h, stored = {}, G1 = G) => { const o = await open(browser, G1, w, h, stored); o.saved = [];
      await o.ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { if (route.request().method() !== 'PATCH') return route.fallback(); o.saved.push(route.request().postData() || ''); return route.fulfill({ status: 204, body: '' }); });
      // The place as last saved in the draft (each change is saved within a second).
      // A change back to what is live saves no draft (draft: null): the place is then the live one.
      o.item = async path => { await settle(o.p, 1300); for (const b of o.saved.slice().reverse()) { try { const j = JSON.parse(b); if (!('draft' in j)) continue; const c = j.draft ? j.draft.content : G1.content; return path.split('/').reduce((a, k) => a == null ? a : a[/^\d+$/.test(k) ? +k : k], c); } catch (e) { /* not a draft */ } } return null; };
      return o; };
  return { items, ri, ti, tn, RP, TP, NP, card, c2, G, L0, clash, NO_BAR, height, kindsOk, run };
}
async function gPlaceCard() {
  const { items, ri, ti, tn, RP, TP, NP, card, c2, G, L0, clash, NO_BAR, height, kindsOk, run } = placeKit();
    { const { ctx, p, errors, item } = await run(360, 780);
      await p.goto('http://editor.test/#restaurants'); await ready(p); await settle(p, 300);
      const rows = await p.$$eval('.edz details.cmi > summary', ss => ss.map(s => ({ tile: !!s.querySelector('i.pl-ic'), svg: !!s.querySelector('i.pl-ic svg'), meta: (s.querySelector('small') || {}).textContent || '' })));
      const lr = rows[ri] || {};
      ok('place card: every row of Eat and drink starts with its kind\'s tile, drawn with the guide\'s icon when it has a kind', rows.length > 3 && rows.every(r => r.tile) && rows.filter(r => r.svg).length === items('restaurants').filter(x => x.icon).length, `${rows.filter(r => r.svg).length} of ${rows.length}`);
      ok('place card: the row says kind · town · km, and never the town twice', lr.meta.replace(/\u00a0/g, ' ') === [L0.type[EL], L0.type[EL].toLowerCase().includes(L0.town.toLowerCase()) ? '' : L0.town, L0.km_from_house + ' km'].filter(Boolean).join(' · '), lr.meta);
      await p.$eval(card(RP), e => e.scrollIntoView({ block: 'start' })); await p.evaluate(() => scrollBy(0, -10)); await p.screenshot({ path: join(SHOTS, 'place-card-closed-list-360.png') });
      await p.click(card(RP) + ' > summary'); await settle(p, 300);
      const order = await p.evaluate(sel => { const c = document.querySelector(sel), y = s => { const e = c.querySelector(s); return e ? e.getBoundingClientRect().top : -1; };
        return [y(`[data-p$="/name"]`), y(`[data-p$="/description"]`), y('[data-cfav]'), y('.pl-found')]; }, card(RP));
      ok('place card: Name, Your comment, Our favourite, then "Filled in for you", in that order', order.every(x => x > 0) && order.every((x, i) => !i || x > order[i - 1]) && /Your comment/.test(await p.textContent(card(RP) + ' label[for$="_description"]').catch(() => '')), order.map(Math.round).join(' < '));
      const panel = (await p.textContent(card(RP) + ' .pl-found').catch(() => '')).replace(/\s+/g, ' ');
      ok('place card, La Locanda: the panel has the kind, the hours by days, the price, the phone, the website, the marks, the note on the price and Change', ['Filled in for you', L0.type[EL], 'Tue-Sat 13:00-16:00, 20:00-23:30', '€20-25 per person', L0.phone, 'facebook.com', 'Vegetarian options', 'Book ahead', String((L0.priceNote || {})[EL] || '').replace(/\s+/g, ' ').split(' ').slice(0, 3).join(' ') || 'no note on the price', 'Change'].every(x => panel.includes(x)) && !panel.includes('tapas') && !/Our favourite/.test(panel), panel.slice(0, 200));
      const pnH = await height(p, card(RP) + ' .pl-found'), h1 = await height(p, card(RP));
      ok(`place card, 360 px: the opened card with Change closed is about one and a half screens (${h1} px, its panel ${pnH} px)`, h1 > 0 && h1 <= 1250, `${h1} px`);
      ok('place card, 360 px, Change closed: nothing overlaps, nothing sticks out, no sideways scroll', !(await clash(p, card(RP))).length, (await clash(p, card(RP))).join('; '));
      await p.locator(card(RP)).screenshot({ path: join(SHOTS, 'place-card-360.png'), style: NO_BAR });
      // Our favourite: topPick set and deleted
      await p.click(card(RP) + ' [data-cfav]'); const f1 = await item(RP); await p.click(card(RP) + ' [data-cfav]'); const f2 = await item(RP);
      ok('place card: Our favourite deletes topPick, and sets it again', f1 && !('topPick' in f1) && f2 && f2.topPick === true, `${f1 && f1.topPick} -> ${f2 && f2.topPick}`);
      // Change opens the form in place, stays open across a re-render, and closes
      await p.click(card(RP) + ' [data-cchg]'); await settle(p, 200);
      ok('place card: Change opens the form under the panel and becomes Done', !!(await p.$(card(RP) + ' .pl-form')) && (await p.textContent(card(RP) + ' [data-cchg]')).trim() === 'Done' && await p.evaluate(sel => { const c = document.querySelector(sel); return c.querySelector('.pl-found').getBoundingClientRect().bottom <= c.querySelector('.pl-form').getBoundingClientRect().top; }, card(RP)));
      // Marks: a tag chip and the flag "Book ahead"; a tag the card does not offer stays
      await p.click(card(RP) + ' [data-ctag][data-m="dogs"]'); const m1 = await item(RP);
      ok('place card: a mark chip adds its tag, keeps the others (also one it does not offer), and the form stays open across the redraw', !!m1 && ['veggie', 'tapas', 'dogs'].every(t => (m1.tags || []).includes(t)) && !!(await p.$(card(RP) + ' .pl-form')) && (await p.getAttribute(card(RP) + ' [data-ctag][data-m="dogs"]', 'aria-pressed')) === 'true', JSON.stringify(m1 && m1.tags));
      await p.click(card(RP) + ' [data-ctag][data-m="dogs"]'); await p.click(card(RP) + ' [data-cflag][data-f="book"].chip'); const m2 = await item(RP);
      ok('place card: tapped again the tag goes; "Book ahead" is the flag book', !!m2 && !(m2.tags || []).includes('dogs') && (m2.tags || []).includes('tapas') && !(m2.flags || []).includes('book'), JSON.stringify([m2 && m2.tags, m2 && m2.flags]));
      await p.click(card(RP) + ' [data-cflag][data-f="book"].chip'); await settle(p, 100);
      // Price per person
      const pf = card(RP) + ' [data-cprice][data-end="from"]', pt = card(RP) + ' [data-cprice][data-end="to"]';
      await p.fill(pf, '18'); await p.fill(pt, '30'); const pr1 = (await item(RP) || {}).price;
      await p.fill(pt, ''); const pr2 = (await item(RP) || {}).price; await p.fill(pf, ''); const pr3 = await item(RP);
      ok('place card: price from and to write "18-30", "18" with one, nothing with none', pr1 === '18-30' && pr2 === '18' && !!pr3 && !('price' in pr3), `${pr1}, ${pr2}, ${pr3 && pr3.price}`);
      await p.fill(pf, '20'); await p.fill(pt, '25'); await settle(p, 100);
      // Set menus
      await p.click(card(RP) + ' [data-csmadd]'); await settle(p, 200);
      const smP = card(RP) + ` [data-p="${RP}/setMenus/0/price"]`, smK = card(RP) + ` select[data-p="${RP}/setMenus/0/kind"]`;
      await p.fill(smP, '12-15'); await p.selectOption(smK, 'tasting'); const s1 = await item(RP);
      const smLine = await p.evaluate(sel => { const r = document.querySelector(sel + ' .pl-sm'), m = [...r.children].map(e => { const x = e.getBoundingClientRect(); return x.top + x.height / 2; }); return m.length === 3 && Math.max(...m) - Math.min(...m) < 2; }, card(RP));
      await p.click(card(RP) + ` [data-csmdel="${RP}/setMenus/0"]`); const s2 = await item(RP);
      ok('place card: a set menu added (Tasting menu, 12-15) on one line, then removed takes the property away', !!s1 && JSON.stringify(s1.setMenus) === '[{"kind":"tasting","price":"12-15"}]' && smLine && !!s2 && !('setMenus' in s2), JSON.stringify([s1 && s1.setMenus, s2 && s2.setMenus]));
      // Open 24 hours: the rows hidden, not deleted
      await p.click(card(RP) + ' [data-calways]'); const a1 = await item(RP); const rowsHidden = !(await p.$(card(RP) + ' .cm-sch'));
      await p.click(card(RP) + ' [data-calways]'); const a2 = await item(RP);
      ok('place card: Open 24 hours sets always and hides the hours, which stay; off again it goes', !!a1 && a1.always === true && (a1.schedule || []).length === 2 && rowsHidden && !!a2 && !('always' in a2) && !!(await p.$(card(RP) + ' .cm-sch')), `${a1 && a1.always}, ${a1 && (a1.schedule || []).length} rows`);
      // Only part of the year, on the first row of hours
      await p.click(card(RP) + ` [data-cseason="${RP}/schedule/0"]`); const se1 = await item(RP + '/schedule/0');
      await p.selectOption(card(RP) + ` [data-cseas="${RP}/schedule/0"][data-end="to"][data-part="m"]`, '10'); await p.selectOption(card(RP) + ` [data-cseas="${RP}/schedule/0"][data-end="from"][data-part="d"]`, '15'); const se2 = await item(RP + '/schedule/0');
      const oneLine = await p.evaluate(sel => { const s = document.querySelector(sel + ' .pl-season'); if (!s) return false; const mids = [...s.children].map(c => { const r = c.getBoundingClientRect(); return Math.round(r.top + r.height / 2); }); return s.children.length === 6 && Math.max(...mids) - Math.min(...mids) <= 2 && s.scrollWidth <= s.clientWidth; }, card(RP));
      ok('place card, 360 px: "Only part of the year" shows both dates on one line and writes from and to (06-01 to 09-30, then 06-15 to 10-30)', !!se1 && se1.from === '06-01' && se1.to === '09-30' && !!se2 && se2.from === '06-15' && se2.to === '10-30' && oneLine, JSON.stringify([se1, se2].map(x => x && [x.from, x.to])));
      // the panel's lines show while the form is closed: closed to read them, then open again
      await p.click(card(RP) + ' [data-cchg]'); const seasonSaid = await p.textContent(card(RP) + ' .pl-found').catch(() => ''); await p.click(card(RP) + ' [data-cchg]');
      ok('place card: the panel prints the season in words', /from 15 Jun to 30 Oct/.test(seasonSaid));
      await p.click(card(RP) + ` [data-cseason="${RP}/schedule/0"]`); const se3 = await item(RP + '/schedule/0');
      ok('place card: switched off, the season goes from the row', !!se3 && !('from' in se3) && !('to' in se3));
      const h2 = await height(p, card(RP));
      ok(`place card, 360 px, Change open: nothing overlaps, nothing sticks out (${h2} px)`, !(await clash(p, card(RP))).length, (await clash(p, card(RP))).join('; '));
      await p.locator(card(RP)).screenshot({ path: join(SHOTS, 'place-card-change-360.png'), style: NO_BAR });
      // The kind picker for a place to eat: 12 kinds, three across
      await p.click(card(RP) + ` [data-ckinds]`); await settle(p, 200);
      const ke = await kindsOk(p, card(RP));
      ok('place card, kind picker (Eat and drink): the 12 kinds, three across at 360 px, names on at most two lines, no word cut, tiles 40 px or more', ke.n === 12 && ke.across === 3 && !ke.bad.length && ke.tall >= 40 && !ke.heads.length, JSON.stringify(ke));
      ok('place card, kind picker open: nothing overlaps', !(await clash(p, card(RP))).length, (await clash(p, card(RP))).join('; '));
      await p.$eval(card(RP) + ' .pl-kindrow', e => e.scrollIntoView({ block: 'start' })); await p.evaluate(() => scrollBy(0, -12)); await p.screenshot({ path: join(SHOTS, 'place-card-kinds-eat-360.png') });
      await p.click(card(RP) + ' [data-ckind][data-k="fish"]'); const k1 = await item(RP);
      ok('place card: a kind picked sets the icon, keeps the host\'s own line under the name, and closes the grid', !!k1 && k1.icon === 'fish' && cmpSame(k1.type, L0.type) && !(await p.$(card(RP) + ' .pl-k')), `${k1 && k1.icon}: ${k1 && k1.type && k1.type.en}`);
      await p.click(card(RP) + ' [data-cchg]'); await settle(p, 200);
      ok('place card: Done closes the form', !(await p.$(card(RP) + ' .pl-form')) && (await p.textContent(card(RP) + ' [data-cchg]')).trim() === 'Change');
      ok('place card (restaurants): no page errors', !errors.length, errors.join(' | '));
      await ctx.close(); }
    // Attractions: the panel of a rich place, the 21 kinds under their five groups, the line under the name and Great for kids
    { const { ctx, p, errors, item } = await run(360, 780);
      await p.goto('http://editor.test/#todo'); await ready(p); await settle(p, 300);
      const A1 = items('todo')[ti];
      await p.click(card(TP) + ' > summary'); await settle(p, 200);
      const panel = (await p.textContent(card(TP) + ' .pl-found').catch(() => '')).replace(/\s+/g, ' '), hl = await p.$$eval(card(TP) + ' .pl-hl', e => e.length);
      ok('place card, Aqualeon: the panel has its kind, one line per season of hours with its dates, the phone, the website by its name, Great for kids', panel.includes(A1.type[EL]) && hl === 3 && /Every day 11:00-18:00 from 13 Jun to 12 Jul/.test(panel) && panel.includes('aqualeon.es') && panel.includes('Great for kids') && !/https?:/.test(panel), `${hl} lines: ${panel.slice(0, 160)}`);
      const wine = items('todo').findIndex(x => x.icon === 'wine' && !(x.schedule || []).length && !x.always && !x.hours), WP = `files/todo/items/${wine}`;
      if (wine >= 0) { await p.click(card(WP) + ' > summary'); await settle(p, 200);
        const wt = (await p.textContent(card(WP) + ' .pl-found').catch(() => '')).replace(/\s+/g, ' '), wc = await p.$eval(card(WP) + ' summary .pl-ic', e => e.style.getPropertyValue('--kc')).catch(() => '');
        ok('place card, a winery: its tile in the wine group\'s colour, and with no hours of ours, the panel says so', wc.toUpperCase() === '#8E1B4A' && /No opening hours found\./.test(wt), `${wc}: ${wt.slice(0, 140)}`); }
      // A new place: empty panel, "Find it on Google" first whatever the state of Change
      await p.$eval('[data-addit="files/todo/items"]', e => e.scrollIntoView({ block: 'center' })); await p.click('[data-addit="files/todo/items"]'); await settle(p, 300);
      const nt = (await p.textContent(card(NP) + ' .pl-found').catch(() => '')).replace(/\s+/g, ' ');
      const firstFind = () => p.evaluate(sel => { const c = document.querySelector(sel), f = c.querySelectorAll('[data-gsp]'), n = c.querySelector('[data-p$="/name"]'); return f.length === 1 && f[0].getBoundingClientRect().top < n.getBoundingClientRect().top; }, card(NP));
      ok('place card, a new place: the panel says nothing was found yet, with Change; "Find it on Google" comes first, above Name', /Nothing found for this place yet\. Guests still get the map pin and the Google Maps button\./.test(nt) && /Change/.test(nt) && await firstFind(), nt);
      await p.locator(card(NP)).screenshot({ path: join(SHOTS, 'place-card-empty-360.png'), style: NO_BAR });
      await p.click(card(NP) + ' [data-cchg]'); await settle(p, 200);
      ok('place card, a new place with the form open: still one "Find it on Google", at the top', await firstFind());
      await p.click(card(NP) + ' [data-ckinds]'); await settle(p, 200);
      const kt = await kindsOk(p, card(NP));
      ok('place card, kind picker (Attractions): the 21 kinds under the five groups, as the guide names its filters, three across, no name cut', kt.n === 21 && JSON.stringify(kt.heads) === JSON.stringify(['Activities', 'Beaches', 'Sights & towns', 'Nature & walks', 'Wine & cava']) && kt.across === 3 && !kt.bad.length, JSON.stringify(kt));
      ok('place card, kind picker (Attractions), 360 px: nothing overlaps', !(await clash(p, card(NP))).length, (await clash(p, card(NP))).join('; '));
      await p.$eval(card(NP) + ' .pl-kindrow', e => e.scrollIntoView({ block: 'start' })); await p.evaluate(() => scrollBy(0, -12)); await p.screenshot({ path: join(SHOTS, 'place-card-kinds-todo-360.png') });
      await p.click(card(NP) + ' [data-ckind][data-k="waterpark"]'); const n1 = await item(NP);
      await p.click(card(NP) + ' [data-ckinds]'); await p.click(card(NP) + ' [data-ckind][data-k="castle"]'); const n2 = await item(NP);
      ok('place card: a kind picked on a new place gives its name as the line under the name, its group, and Great for kids for a kids\' kind; another kind replaces them', !!n1 && n1.icon === 'waterpark' && (n1.type || {}).en === 'Water park' && n1.group === 'fun' && (n1.tags || []).includes('kidsfun') && !!n2 && n2.icon === 'castle' && (n2.type || {}).en === 'Castle' && n2.group === 'sights' && !(n2.tags || []).includes('kidsfun'), JSON.stringify([n1, n2].map(x => x && [x.icon, (x.type || {}).en, x.group, x.tags])));
      await p.click(card(NP) + ' [data-ckinds]'); await p.click(card(NP) + ' [data-ckind][data-k="waterpark"]'); await settle(p, 150);
      await p.click(card(NP) + ' [data-ctag][data-m="kidsfun"]'); await p.click(card(NP) + ' [data-ctag][data-m="kidsfun"]'); await settle(p, 150);
      await p.click(card(NP) + ' [data-ckinds]'); await p.click(card(NP) + ' [data-ckind][data-k="castle"]'); const n3 = await item(NP);
      ok('place card: Great for kids set by hand stays when the kind changes', !!n3 && n3.icon === 'castle' && (n3.tags || []).includes('kidsfun'), JSON.stringify(n3 && n3.tags));
      await p.click(card(TP) + ' [data-cchg]'); await p.click(card(TP) + ' [data-ckinds]'); await p.click(card(TP) + ' [data-ckind][data-k="themepark"]'); const t1 = await item(TP);
      ok('place card: on Aqualeon a new kind keeps the host\'s line under the name ("Water park, Albinyana")', !!t1 && t1.icon === 'themepark' && cmpSame(t1.type, A1.type) && t1.group === 'fun', `${t1 && t1.icon}: ${t1 && t1.type && t1.type.en}`);
      ok('place card (Attractions): no page errors', !errors.length, errors.join(' | '));
      await ctx.close(); }
    // Editing in German and French, and the maker itself in French: the opened card closed and open, nothing overlapping.
    for (const [lang, maker] of [['de', 'en'], ['fr', 'en'], [null, 'fr']]) {
      const { ctx, p, errors } = await run(360, 780, { 'porta-lang-v1': maker }), tag = maker === 'fr' ? 'the maker in French' : `editing in ${lang}`;
      await p.goto('http://editor.test/#restaurants'); await ready(p); await settle(p, 300);
      if (lang) { await p.selectOption('#c_lang', lang).catch(() => {}); await settle(p, 300); }
      await p.click(card(RP) + ' > summary'); await settle(p, 200);
      const b1 = await clash(p, card(RP));
      if (maker === 'fr') await p.locator(card(RP)).screenshot({ path: join(SHOTS, 'place-card-fr-360.png'), style: NO_BAR });
      await p.click(card(RP) + ' [data-cchg]'); await p.click(card(RP) + ` [data-cseason="${RP}/schedule/0"]`); await p.click(card(RP) + ' [data-csmadd]'); await settle(p, 300);
      const b2 = await clash(p, card(RP));
      // The set menu's name is not cut: the select's text fits inside it
      const cut = await p.$eval(card(RP) + ' .pl-sm select', s => { const cv = document.createElement('canvas').getContext('2d'), cs = getComputedStyle(s); cv.font = cs.font; return cv.measureText(s.options[s.selectedIndex].text).width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 18 > s.clientWidth; }).catch(() => true);
      await p.click(card(RP) + ' [data-ckinds]'); await settle(p, 200); const b3 = await clash(p, card(RP)), k = await kindsOk(p, card(RP));
      ok(`place card, 360 px, ${tag}: nothing overlaps with Change closed, open (with a season and a set menu) and with the kinds; no name cut`, !b1.length && !b2.length && !b3.length && !cut && !k.bad.length, [...b1, ...b2, ...b3, cut ? 'set menu cut' : '', ...k.bad].filter(Boolean).join('; '));
      if (maker === 'fr') { const kindsFr = await p.textContent(card(RP) + ' .pl-kinds'), marksFr = await p.textContent(card(RP) + ' .pl-marks'); await p.click(card(RP) + ' [data-cchg]'); const panelFr = await p.textContent(card(RP) + ' .pl-found'); await p.click(card(RP) + ' [data-cchg]');
        ok('place card, the maker in French: the panel, the kinds and the marks are in French', /Rempli pour vous/.test(panelFr) && /Poisson et fruits de mer/.test(kindsFr) && /Options végétariennes/.test(marksFr) && /20-25 € par personne/.test(panelFr)); }
      ok(`place card, ${tag}: no page errors`, !errors.length, errors.join(' | '));
      await ctx.close(); }
    // Desktop, with the guide in the phone beside the editor
    { const { ctx, p, errors, item } = await run(1280, 860);
      await p.goto('http://editor.test/#restaurants'); await ready(p); await settle(p, 600);
      const beside = () => p.evaluate(() => { const a = document.querySelector('.split .col').getBoundingClientRect(), b = document.querySelector('.side-phone').getBoundingClientRect(); return getComputedStyle(document.querySelector('.side-phone')).display !== 'none' && a.right <= b.left && b.right <= innerWidth; });
      await p.click(card(RP) + ' > summary'); await settle(p, 300);
      const d1 = await height(p, card(RP)), c1 = await clash(p, card(RP));
      await p.locator(card(RP)).screenshot({ path: join(SHOTS, 'place-card-desktop.png'), style: NO_BAR });
      await p.click(card(RP) + ' [data-cchg]'); await settle(p, 300);
      const d2 = await height(p, card(RP)), c2 = await clash(p, card(RP)), half = await p.evaluate(sel => { const c = document.querySelector(sel), a = c.querySelector('[data-p$="/phone"]').getBoundingClientRect(), b = c.querySelector('[data-p$="/url"]').getBoundingClientRect(); return Math.abs(a.top - b.top) < 2 && a.right < b.left; }, card(RP));
      await p.locator(card(RP)).screenshot({ path: join(SHOTS, 'place-card-change-desktop.png'), style: NO_BAR });
      ok(`place card, desktop: nothing overlaps or sticks out with Change closed (${d1} px) and open (${d2} px), phone and website side by side, the phone preview beside the editor`, !c1.length && !c2.length && half && await beside(), [...c1, ...c2].join('; '));
      await go(p, '#todo'); await settle(p, 500);
      await p.click(card(TP) + ' > summary'); await p.click(card(TP) + ' [data-cchg]'); await p.click(card(TP) + ' [data-ckinds]'); await settle(p, 300);
      const kd = await kindsOk(p, card(TP)), c3 = await clash(p, card(TP));
      ok('place card, desktop: the kind picker shows more than three tiles a row, at their own size, nothing overlapping', kd.n === 21 && kd.cols > 3 && !kd.bad.length && !c3.length && await beside(), JSON.stringify({ ...kd, c3 }));
      await p.$eval(card(TP) + ' .pl-kindrow', e => e.scrollIntoView({ block: 'start' })); await p.evaluate(() => scrollBy(0, -12)); await p.screenshot({ path: join(SHOTS, 'place-card-kinds-todo-desktop.png') });
      await settle(p, 1500); const loads = ctx.viewer || 0;
      await p.click(card(TP) + ' [data-ckind][data-k="kart"]'); const k1 = await item(TP); await settle(p, 1200);
      ok('place card, desktop: a new kind is saved and the phone beside the editor reloads with it', !!k1 && k1.icon === 'kart' && (ctx.viewer || 0) > loads && await beside(), `${loads} -> ${ctx.viewer}`);
      ok('place card, desktop: no page errors', !errors.length, errors.join(' | '));
      await ctx.close(); }
}
async function gPlaceSeason() {
  const { items, ri, ti, tn, RP, TP, NP, card, c2, G, L0, clash, NO_BAR, height, kindsOk, run } = placeKit();
    // A place's own season (11 Nov 2026, "It's closed for the season, let's make it clear in the list"): a place with no rows of
    // hours gets "Only part of the year" in its hours, written to the place (season); the first row of hours added takes it,
    // the last one removed gives it back; the panel says it in one line. At 360 px and on the desktop beside the phone.
    // The place is made a plain restaurant here (kind fork), so no season is assumed for it: the assumed one is checked below.
    { const si = items('restaurants').findIndex(x => !(x.schedule || []).length && !x.always), SP = `files/restaurants/items/${si}`;
      const cF = JSON.parse(JSON.stringify(c2)); if (si >= 0) cF.files.restaurants.items[si].icon = 'fork'; const GF = { ...G, content: cF };
      for (const [w, h, tag] of [[360, 780, '360'], [1280, 860, 'desktop']]) {
        const { ctx, p, errors, item } = await run(w, h, {}, GF);
        await p.goto('http://editor.test/#restaurants'); await ready(p); await settle(p, 400);
        if (si < 0 || !(await p.$(card(SP)))) { ok(`place season, ${tag}: a place with no hours to try`, false); await ctx.close(); continue; }
        await p.click(card(SP) + ' > summary'); await p.click(card(SP) + ' [data-cchg]'); await settle(p, 250);
        const chip = card(SP) + ` [data-cseason="${SP}/season"]`, sch = card(SP) + ' .cm-sch';
        const place = await p.evaluate(([sel, c]) => { const s = document.querySelector(sel), ch = document.querySelector(c), add = s && s.querySelector('[data-addsch]'); if (!ch || !add) return null;
          return { inHours: s.contains(ch), above: ch.getBoundingClientRect().bottom <= add.getBoundingClientRect().top, off: ch.getAttribute('aria-pressed') }; }, [sch, chip]);
        ok(`place season, ${tag}: a place with no hours has "Only part of the year" in its hours, above Add opening hours, off`, !!place && place.inHours && place.above && place.off === 'false', JSON.stringify(place));
        const shotHours = async name => { await p.$eval(sch, e => e.closest('.f').scrollIntoView({ block: 'center' })); await settle(p, 150); await p.screenshot({ path: join(SHOTS, name) }); };
        await shotHours(`place-season-off-${tag}.png`);
        await p.click(chip); const s1 = await item(SP);
        const line = await p.evaluate(sel => { const s = document.querySelector(sel + ' .pl-season'); if (!s) return false; const mids = [...s.children].map(c => { const r = c.getBoundingClientRect(); return Math.round(r.top + r.height / 2); }); return s.children.length === 6 && Math.max(...mids) - Math.min(...mids) <= 2; }, sch);
        ok(`place season, ${tag}: on, it writes the place's season (06-01 to 09-30) and shows both dates on one line`, !!s1 && JSON.stringify(s1.season) === '{"from":"06-01","to":"09-30"}' && !(s1.schedule || []).length && line, JSON.stringify(s1 && s1.season));
        await p.selectOption(card(SP) + ` [data-cseas="${SP}/season"][data-end="from"][data-part="m"]`, '5'); const s2 = await item(SP);
        ok(`place season, ${tag}: a month picked changes it (05-01), no source said for it`, !!s2 && !!s2.season && s2.season.from === '05-01' && !(s2.filled && s2.filled.from && 'season' in s2.filled.from), JSON.stringify(s2 && [s2.season, s2.filled]));
        const c1 = await clash(p, card(SP));
        ok(`place season, ${tag}: on, nothing overlaps or sticks out`, !c1.length, c1.join('; '));
        await shotHours(`place-season-on-${tag}.png`);
        // The panel: the season in one line, then that guests see Google's line for the hours.
        await p.click(card(SP) + ' [data-cchg]'); await settle(p, 200); const said = (await p.textContent(card(SP) + ' .pl-found').catch(() => '')).replace(/\s+/g, ' ');
        ok(`place season, ${tag}: the panel says "Open from 1 May to 30 Sep" and, with a Google id, that guests see Google's line`, /Open from 1 May to 30 Sept?/.test(said) && (!(s2 || {}).gid || /Guests see Google’s own line for the hours\./.test(said)), said.slice(0, 160));
        const c2 = await clash(p, card(SP));
        ok(`place season, ${tag}: the panel, nothing overlaps or sticks out`, !c2.length, c2.join('; '));
        await p.locator(card(SP)).screenshot({ path: join(SHOTS, `place-season-panel-${tag}.png`), style: NO_BAR });
        await p.click(card(SP) + ' [data-cchg]'); await settle(p, 200);
        // The first row of hours takes the season; the last one removed gives it back.
        await p.click(card(SP) + ` [data-addsch="${SP}/schedule"]`); const s3 = await item(SP);
        ok(`place season, ${tag}: the first row of hours added takes the season and the place's goes`, !!s3 && !s3.season && (s3.schedule || []).length === 1 && s3.schedule[0].from === '05-01' && s3.schedule[0].to === '09-30', JSON.stringify(s3 && [s3.season, s3.schedule]));
        await p.click(card(SP) + ` [data-cdel="${SP}/schedule/0"]`); const s4 = await item(SP);
        ok(`place season, ${tag}: the last row removed gives the season back to the place`, !!s4 && JSON.stringify(s4.season) === '{"from":"05-01","to":"09-30"}' && !(s4.schedule || []).length, JSON.stringify(s4 && [s4.season, s4.schedule]));
        await p.click(chip); const s5 = await item(SP);
        ok(`place season, ${tag}: off, the season goes`, !!s5 && !('season' in s5), JSON.stringify(s5 && s5.season));
        ok(`place season, ${tag}: no page errors`, !errors.length, errors.join(' | '));
        await ctx.close(); }
    }
    // A season assumed from the kind (11 Nov 2026, part two): a beach bar with no hours and no season of its own is a summer place,
    // hidden from guests out of season until 30 days before 1 June. On 12 Nov its row says so, its panel says the assumed
    // season and when guests see it again, "Open all year" in one tap stops it (the tag allyear), and a date changed in the form
    // (pre-filled with the assumed dates) makes the season its own. At 360 px and on the desktop beside the phone.
    { const ai = items('restaurants').findIndex(x => x.icon === 'beachbar' && !(x.schedule || []).length && !x.always && !x.season && !(x.tags || []).includes('allyear')), AP = `files/restaurants/items/${ai}`;
      const NOV12 = new Date('2026-11-12T10:00:00');
      for (const [w, h, tag] of [[360, 780, '360'], [1280, 860, 'desktop']]) {
        const o = await run(w, h), { ctx, p, errors, item } = o;
        await p.clock.install({ time: NOV12 });
        await p.goto('http://editor.test/#restaurants'); await ready(p); await p.evaluate(IDLE); await settle(p, 400);   // the clock's timers replaced ours: count the clock's
        if (ai < 0 || !(await p.$(card(AP)))) { ok(`assumed season, ${tag}: a beach bar with no hours to try`, false); await ctx.close(); continue; }
        const note = (await p.textContent(card(AP) + ' > summary .pl-hid').catch(() => '')).replace(/\u00a0/g, ' ').trim();   // the date is held together by no-break spaces
        ok(`assumed season, ${tag}: on 12 Nov the row says "Hidden from guests until 2 May: closed for the season"; a place open all year (La Locanda) has no note`, note === 'Hidden from guests until 2 May: closed for the season' && !(await p.$(card(RP) + ' > summary .pl-hid')), note);
        const rowOk = await p.evaluate(sel => { const s = document.querySelector(sel + ' > summary'), r = s.getBoundingClientRect(), n = s.querySelector('.pl-hid'); if (!n) return false; const b = n.getBoundingClientRect(); return b.right <= r.right + 0.5 && document.documentElement.scrollWidth <= innerWidth; }, card(AP));
        ok(`assumed season, ${tag}: the note sits inside its row, no sideways scroll`, rowOk);
        await p.$eval(card(AP), e => e.scrollIntoView({ block: 'center' })); await p.screenshot({ path: join(SHOTS, `season-hidden-row-${tag}.png`) });
        await p.click(card(AP) + ' > summary'); await settle(p, 250);
        const said = (await p.textContent(card(AP) + ' .pl-found').catch(() => '')).replace(/\s+/g, ' ');
        ok(`assumed season, ${tag}: the panel says "A summer place: expected open June to September.", "Shown to guests from 2 May." and offers "Open all year"`, /A summer place: expected open June to September\./.test(said) && /Shown to guests from 2 May\./.test(said) && !!(await p.$(card(AP) + ` [data-callyear="${AP}"]`)), said.slice(0, 200));
        const c1 = await clash(p, card(AP));
        ok(`assumed season, ${tag}: the panel, nothing overlaps or sticks out`, !c1.length, c1.join('; '));
        await p.locator(card(AP)).screenshot({ path: join(SHOTS, `season-assumed-panel-${tag}.png`), style: NO_BAR });
        // The form: the season pre-filled with the assumed dates, nothing written until a date is changed.
        await p.click(card(AP) + ' [data-cchg]'); await settle(p, 250);
        const chip = card(AP) + ` [data-cseason="${AP}/season"]`, sel = (end, part) => card(AP) + ` [data-cseas="${AP}/season"][data-end="${end}"][data-part="${part}"]`;
        const pre = { on: await p.getAttribute(chip, 'aria-pressed').catch(() => null), fm: await p.$eval(sel('from', 'm'), e => e.value).catch(() => ''), td: await p.$eval(sel('to', 'd'), e => e.value).catch(() => ''), tm: await p.$eval(sel('to', 'm'), e => e.value).catch(() => '') };
        ok(`assumed season, ${tag}: Change shows "Only part of the year" on, pre-filled 1 June to 30 September`, pre.on === 'true' && pre.fm === '6' && pre.td === '30' && pre.tm === '9', JSON.stringify(pre));
        const c2b = await clash(p, card(AP));
        ok(`assumed season, ${tag}: the form, nothing overlaps or sticks out`, !c2b.length, c2b.join('; '));
        await p.$eval(card(AP) + ' .cm-sch', e => e.closest('.f').scrollIntoView({ block: 'center' })); await settle(p, 150); await p.screenshot({ path: join(SHOTS, `season-assumed-form-${tag}.png`) });
        await p.selectOption(sel('from', 'm'), '5'); const a1 = await item(AP);
        ok(`assumed season, ${tag}: a date changed makes it the place's own season (05-01 to 09-30)`, !!a1 && JSON.stringify(a1.season) === '{"from":"05-01","to":"09-30"}', JSON.stringify(a1 && a1.season));
        await p.click(chip); const a2 = await item(AP);
        ok(`assumed season, ${tag}: "Only part of the year" off: its season goes and it is open all year (allyear), the row's note goes`, !!a2 && !a2.season && (a2.tags || []).includes('allyear') && !(await p.$(card(AP) + ' > summary .pl-hid')), JSON.stringify(a2 && [a2.season, a2.tags]));
        await p.click(chip); const a3 = await item(AP);
        ok(`assumed season, ${tag}: on again, the assumption is back (no allyear, no season of its own)`, !!a3 && !a3.season && !(a3.tags || []).includes('allyear') && (await p.getAttribute(chip, 'aria-pressed')) === 'true', JSON.stringify(a3 && [a3.season, a3.tags]));
        // One tap in the panel: "Open all year".
        await p.click(card(AP) + ' [data-cchg]'); await settle(p, 200);
        await p.click(card(AP) + ` [data-callyear="${AP}"]`); const a4 = await item(AP);
        const after = (await p.textContent(card(AP) + ' .pl-found').catch(() => '')).replace(/\s+/g, ' ');
        ok(`assumed season, ${tag}: "Open all year" in the panel sets allyear and sticks: no assumed line, no note, never hidden`, !!a4 && (a4.tags || []).includes('allyear') && !/A summer place/.test(after) && !(await p.$(card(AP) + ' > summary .pl-hid')), JSON.stringify(a4 && a4.tags));
        ok(`assumed season, ${tag}: no page errors`, !errors.length, errors.join(' | '));
        await ctx.close(); }
    }
}
async function gStillOpen() {
  const { items, ri, ti, tn, RP, TP, NP, card, c2, G, L0, clash, NO_BAR, height, kindsOk, run } = placeKit();
    // "Is it still open?" (12 Nov 2026): the monthly check's note on a place, look { at, why, ok? } (worker/check-guides.mjs).
    // The row says so in one quiet line; the card asks at the top, with the reason, the day, Google Maps and two answers; the
    // step is under "Needs you" and Publish is not stopped. "It is still open" writes ok (today) and everything goes at once;
    // "Remove it from my guide" is the card's own delete; a place with ok says nothing; a new place never takes the note.
    { const R = items('restaurants'), ris = R.map((x, i) => i).filter(i => String((R[i].name || {}).en || '').trim()).slice(0, 4);
      const LK = [['site', ['site'], 'Is it still open? Its website no longer answers.', /^Is it still open\?\s*Its website has not answered since 1 Nov( 2026)?\.\s*Look at it on Google Maps\s*It is still open\s*Remove it from my guide$/],
        ['directory', ['directory'], 'Is it still open? Our open directory no longer lists it.', /^Is it still open\?\s*Our open directory has not listed it since 1 Nov( 2026)?\.\s*Look at it on Google Maps\s*It is still open\s*Remove it from my guide$/],
        ['both', ['site', 'directory'], 'Is it still open? Its website no longer answers and our open directory dropped it.', /^Is it still open\?\s*Since 1 Nov( 2026)?, its website has not answered and our open directory has not listed it\.\s*Look at it on Google Maps\s*It is still open\s*Remove it from my guide$/]];
      const c2 = JSON.parse(JSON.stringify(E.content)), f2 = c2.files;
      for (const [s, k] of [['restaurants', 'items'], ['nightlife', 'items'], ['todo', 'items'], ['markets', 'markets']]) for (const it of (f2[s] || {})[k] || []) delete it.look;   // only this check's notes
      LK.forEach(([, why], k) => { f2.restaurants.items[ris[k]].look = { at: '2026-11-01', why }; });
      f2.restaurants.items[ris[3]].look = { at: '2026-10-01', why: ['site'], ok: '2026-10-03' };   // looked at by the host: nothing shown
      const mk0 = ((f2.markets || {}).markets || [])[0]; if (mk0) mk0.look = { at: '2026-11-01', why: ['site'] };
      const G2 = { ...E, content: c2 }, P = k => `files/restaurants/items/${ris[k]}`, MP = 'files/markets/markets/0', today = () => new Date().toISOString().slice(0, 10);
      const rowNote = (p, x) => p.$$eval(card(x) + ' > summary .pl-hid', ns => ns.map(n => n.textContent.replace(/[\u00a0\u202f]/g, ' ').trim())).catch(() => []);
      // The rail (or, on a phone, the same list in the steps sheet): the steps under "Needs you".
      const needs = async p => { let l = await p.$$eval('.rail p.sg, .rail a.si .st', els => els.map(e => (e.matches('.sg') ? '#' : '') + e.textContent.trim())).catch(() => []);
        if (!l.length) { await p.click('#openSteps').catch(() => {}); await settle(p, 300); l = await p.$$eval('[role="dialog"] p.sg, [role="dialog"] a.si .st', els => els.map(e => (e.matches('.sg') ? '#' : '') + e.textContent.trim())).catch(() => []); await p.click('.sheet .sheet-x').catch(() => {}); await settle(p, 200); }
        const i = l.indexOf('#Needs you'), j = l.findIndex((x, n) => n > i && x[0] === '#'); return i < 0 ? [] : l.slice(i + 1, j < 0 ? undefined : j); };
      // The step list (rail, or the steps sheet on a phone): each step's name and what it says on the right ("Changed", "Waiting").
      const states = async p => { const rd = sel => p.$$eval(sel, as => as.map(a => [(a.querySelector('.st') || {}).textContent || '', ((a.querySelector('.sl') || {}).textContent || '').trim()])).catch(() => []);
        let l = await rd('.rail a.si'); if (!l.length) { await p.click('#openSteps').catch(() => {}); await settle(p, 300); l = await rd('[role="dialog"] a.si'); await p.click('.sheet .sheet-x').catch(() => {}); await settle(p, 200); }
        return Object.fromEntries(l); };
      // The line at the top of the step: its words, its names, the first thing in the step, no word wider than its line.
      const topLine = p => p.evaluate(() => { const l = document.querySelector('.edz .cm-lkl'); if (!l) return null;
        const first = l === document.querySelector('.edz .cm-lkl, .edz .cm-unn, .edz details.cmi'), cv = document.createElement('canvas').getContext('2d'); cv.font = getComputedStyle(l).font;
        const wide = l.textContent.split(/\s+/).filter(w => cv.measureText(w).width > l.clientWidth - 12);
        return { t: l.textContent.replace(/[\s\u00a0\u202f]+/g, ' ').trim(), names: [...l.querySelectorAll('[data-clookgo]')].map(b => b.dataset.clookgo), first, wide, side: document.documentElement.scrollWidth > innerWidth }; });
      // The block: its parts side by side or under each other, never on top of each other, inside the card, no sideways scroll.
      const lkClash = (p, sel) => p.evaluate(sel => { const b = document.querySelector(sel + ' .pl-look'); if (!b) return ['no block'];
        const cr = document.querySelector(sel).getBoundingClientRect(), els = [...b.querySelectorAll('b, .pl-lks, .pl-lks a, button')], r = els.map(e => e.getBoundingClientRect()), bad = [];
        els.forEach((e, i) => { if (r[i].right > cr.right + 0.5 || r[i].left < cr.left - 0.5) bad.push('outside: ' + e.textContent.trim().slice(0, 24)); });
        for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { if (els[i].contains(els[j]) || els[j].contains(els[i])) continue; const a = r[i], c = r[j];
          if (Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1) bad.push(els[i].textContent.trim().slice(0, 20) + ' / ' + els[j].textContent.trim().slice(0, 20)); }
        if (document.documentElement.scrollWidth > innerWidth) bad.push('sideways scroll'); return bad; }, sel);
      for (const [w, h] of [[1280, 860], [360, 780]]) {
        const { ctx, p, errors, item, saved } = await run(w, h, {}, G2), tag = w + ' px';
        await p.goto('http://editor.test/#restaurants'); await ready(p); await settle(p, 400);
        const rows = []; for (const k of [0, 1, 2]) rows.push(await rowNote(p, P(k)));
        ok(`still open, ${tag}: each noted row says one quiet line, by its reason (website, directory, both)`, LK.every(([, , t], k) => rows[k].includes(t)), JSON.stringify(rows));
        ok(`still open, ${tag}: a place the host already looked at (ok) says nothing`, !(await rowNote(p, P(3))).some(t => /still open/.test(t)));
        const inRow = await p.evaluate(sels => sels.every(sel => { const s = document.querySelector(sel + ' > summary'), n = s && [...s.querySelectorAll('.pl-hid')].find(x => /still open/.test(x.textContent)); if (!n) return false;
          const r = s.getBoundingClientRect(), b = n.getBoundingClientRect(), t = s.querySelector('b').getBoundingClientRect(); return b.right <= r.right + 0.5 && b.top >= t.bottom - 0.5; }) && document.documentElement.scrollWidth <= innerWidth, [0, 1, 2].map(k => card(P(k))));
        ok(`still open, ${tag}: the line sits inside its row, under the name, no sideways scroll`, inRow);
        const n1 = await needs(p);
        ok(`still open, ${tag}: Eat and drink is under "Needs you"`, n1.includes('Eat and drink') && (await p.textContent('#cmPill').catch(() => '')).trim() === 'Needs you', n1.join(' > '));
        await p.$eval(card(P(0)), e => e.scrollIntoView({ block: 'start' })); await p.evaluate(() => scrollBy(0, -80)); await settle(p, 200);
        await p.screenshot({ path: join(SHOTS, `still-open-rows-${w}.png`) });
        // At the top of the step, the noted places by name; a name opens its card at the top of the screen.
        const tl = await topLine(p), nm = k => R[ris[k]].name.en;
        ok(`still open, ${tag}: the step starts with one line naming the places to look at, each a link to its card; no word cut, no sideways scroll`, !!tl && tl.first && tl.t === `3 places to look at: ${nm(0)}, ${nm(1)} and ${nm(2)}` && cmpSame(tl.names, [P(0), P(1), P(2)]) && !tl.wide.length && !tl.side, JSON.stringify(tl));
        await p.$eval('.edz .cm-lkl', e => e.scrollIntoView({ block: 'center' })); await settle(p, 150); await p.screenshot({ path: join(SHOTS, `still-open-top-${w}.png`) });
        await p.click(`.cm-lkl [data-clookgo="${P(2)}"]`); await settle(p, 300);
        const went = await p.$eval(card(P(2)), d => ({ open: d.open, top: Math.round(d.getBoundingClientRect().top), block: !!d.querySelector('.pl-look') })).catch(() => null);
        ok(`still open, ${tag}: a name in the line opens that place's card, its question first, at the top of the screen`, !!went && went.open && went.block && went.top >= 0 && went.top < 120, JSON.stringify(went));
        // Each card, opened: the block first, the question, the reason with its day, Google Maps (by the place's id) in a new tab.
        for (const [k, [why, , , rx]] of LK.entries()) {
          if (!(await p.$eval(card(P(k)), d => d.open))) { await p.click(card(P(k)) + ' > summary'); await settle(p, 250); }
          const bl = await p.evaluate(sel => { const c = document.querySelector(sel), b = c.querySelector('.pl-look'), a = b && b.querySelector('a'); const rl = c.querySelector('summary .pl-lkn'); return b ? { t: b.textContent.replace(/[\s\u00a0]+/g, ' ').trim(), first: c.querySelector('.cmb').firstElementChild === b, href: a.href, blank: a.target === '_blank', rowLine: !!rl && !!rl.getClientRects().length } : null; }, card(P(k)));
          const it = R[ris[k]], href = it.gid ? `query_place_id=${encodeURIComponent(it.gid)}` : 'google.com/maps';
          ok(`still open, ${tag}, ${why}: the card starts with the question, the reason and its day, Google Maps in a new tab, the two answers; the row's line is not said twice while it is open`, !!bl && bl.first && rx.test(bl.t) && bl.href.includes(href) && bl.blank && !bl.rowLine, JSON.stringify(bl));
          const c1 = [...await lkClash(p, card(P(k))), ...await clash(p, card(P(k)))];
          ok(`still open, ${tag}, ${why}: nothing in the card overlaps or sticks out, no sideways scroll`, !c1.length, c1.join('; '));
          if (why === 'both') await p.locator(card(P(k))).screenshot({ path: join(SHOTS, `still-open-card-${w}.png`), style: NO_BAR });
        }
        await p.click(card(P(3)) + ' > summary'); await settle(p, 200);
        ok(`still open, ${tag}: the card of a place with ok has no block`, !(await p.$(card(P(3)) + ' .pl-look')) && !!(await p.$(card(P(3)) + ' .pl-found')));
        // Publish goes through with the notes unanswered (guests still see the places); an edited place keeps its note.
        await p.click(card(P(1)) + ` [data-cfav="${P(1)}"]`); const e1 = await item(P(1));
        await go(p, '#publish'); await p.click('.card [data-cpublish]').catch(() => {}); await settle(p, 800);
        const pub = saved.map(b => { try { return JSON.parse(b); } catch (e) { return null; } }).filter(j => j && j.content).pop(), pr = pub && pub.content.files.restaurants.items;
        ok(`still open, ${tag}: Publish is not stopped by a note, and the notes go live unanswered (the engine ignores them)`, /Published/.test(await p.textContent('#toast').catch(() => '')) && !!pr && [0, 1, 2].every(k => pr[ris[k]].look && !pr[ris[k]].look.ok), await p.textContent('#toast').catch(() => ''));
        ok(`still open, ${tag}: an edited place keeps its note`, !!e1 && !!e1.topPick !== !!R[ris[1]].topPick && cmpSame(e1.look, { at: '2026-11-01', why: ['directory'] }), JSON.stringify(e1 && e1.look));
        await go(p, '#restaurants'); await settle(p, 300);
        // "It is still open": ok is today, the block and the row's line go at once, the card stays open.
        if (!(await p.$(card(P(0)) + ' .pl-look'))) { await p.click(card(P(0)) + ' > summary'); await settle(p, 200); }
        await p.click(card(P(0)) + ` [data-clookok="${P(0)}"]`); const o1 = await item(P(0));
        ok(`still open, ${tag}: "It is still open" writes look.ok with today's date, keeps the note's day and reason`, !!o1 && cmpSame(o1.look, { at: '2026-11-01', why: ['site'], ok: today() }), JSON.stringify(o1 && o1.look));
        ok(`still open, ${tag}: then the block and the row's line go at once, the card stays open`, !(await p.$(card(P(0)) + ' .pl-look')) && !(await rowNote(p, P(0))).some(t => /still open/.test(t)) && await p.$eval(card(P(0)), d => d.open).catch(() => false));
        // The host answered a question; nothing guests see changed: no "Changed", nothing waiting to publish (the draft keeps ok, above).
        const st1 = await states(p), pill1 = (await p.textContent('#cmPill').catch(() => '')).trim(), goPub = await p.$eval('#cmGoPub', e => !e.hidden).catch(() => false), tl2 = await topLine(p);
        ok(`still open, ${tag}: after "It is still open" the step does not say Changed and Publish changes does not wait`, st1['Eat and drink'] !== 'Changed' && st1['Publish changes'] !== 'Waiting' && pill1 !== 'Changed' && !goPub, JSON.stringify({ eat: st1['Eat and drink'], pub: st1['Publish changes'], pill1, goPub }));
        ok(`still open, ${tag}: the line at the top now names the two places left`, !!tl2 && tl2.t === `2 places to look at: ${nm(1)} and ${nm(2)}`, JSON.stringify(tl2));
        await p.evaluate(() => scrollTo(0, 0)); await settle(p, 150); await p.screenshot({ path: join(SHOTS, `still-open-after-${w}.png`) });
        if (!(await p.$(card(P(1)) + ' .pl-look'))) { await p.click(card(P(1)) + ' > summary'); await settle(p, 200); }
        await p.click(card(P(1)) + ` [data-clookok="${P(1)}"]`); await settle(p, 300);
        const n2 = await needs(p);
        ok(`still open, ${tag}: one note left, Eat and drink still needs the host`, n2.includes('Eat and drink'), n2.join(' > '));
        // "Remove it from my guide": the card's own delete, with its "Sure? Tap again".
        const gone = R[ris[2]].id, rm = card(P(2)) + ` .pl-look [data-cdel="${P(2)}"]`;
        if (!(await p.$(rm))) { await p.click(card(P(2)) + ' > summary'); await settle(p, 200); }
        await p.click(rm); const sure = (await p.textContent(rm).catch(() => '')).trim(); await p.click(rm); const a1 = await item('files/restaurants/items');
        ok(`still open, ${tag}: "Remove it from my guide" asks "Sure? Tap again", then removes the place`, sure === 'Sure? Tap again' && Array.isArray(a1) && a1.length === R.length - 1 && !a1.some(x => x.id === gone), `${sure}, ${a1 && a1.length} of ${R.length}`);
        const n3 = await needs(p);
        ok(`still open, ${tag}: every note answered, Eat and drink no longer needs the host`, !n3.includes('Eat and drink'), n3.join(' > '));
        ok(`still open, ${tag}: every note answered, the line at the top goes`, !(await topLine(p)));
        // A later change, published: the host's answers go live with it.
        if (!(await p.$eval(card(P(1)), d => d.open).catch(() => false))) { await p.click(card(P(1)) + ' > summary'); await settle(p, 200); }
        await p.click(card(P(1)) + ` [data-cfav="${P(1)}"]`); await settle(p, 1300); await go(p, '#publish'); await p.click('.card [data-cpublish]').catch(() => {}); await settle(p, 800);
        const pub2 = saved.map(b => { try { return JSON.parse(b); } catch (e) { return null; } }).filter(j => j && j.content).pop(), pr2 = pub2 && pub2.content.files.restaurants.items;
        ok(`still open, ${tag}: publishing another change later carries the answers (look.ok) along`, pub2 !== pub && !!pr2 && [0, 1].every(k => pr2[ris[k]].look && pr2[ris[k]].look.ok === today()), JSON.stringify(pr2 && [0, 1].map(k => pr2[ris[k]].look)));
        await go(p, '#restaurants'); await settle(p, 300);
        // A new place takes the first one's shape, never its note (the first place carries one, answered).
        await p.click('[data-addit="files/restaurants/items"]'); const a2 = await item('files/restaurants/items');
        ok(`still open, ${tag}: a new place added after does not carry look`, Array.isArray(a2) && a2.length === a1.length + 1 && !('look' in a2[a2.length - 1]) && (ris[0] !== 0 || !!a2[0].look), JSON.stringify(a2 && a2[a2.length - 1].look));
        // A market: the same line and block.
        if (mk0) { await go(p, '#markets'); await settle(p, 300);
          const mr = await rowNote(p, MP); await p.click(card(MP) + ' > summary'); await settle(p, 250);
          const mb = (await p.textContent(card(MP) + ' .pl-look').catch(() => '')).replace(/[\s\u00a0]+/g, ' '), mc = await lkClash(p, card(MP)), n4 = await needs(p);
          ok(`still open, ${tag}: a market noted says the same line and block, and Local markets is under "Needs you"`, mr.includes(LK[0][2]) && /Its website has not answered since 1 Nov/.test(mb) && !mc.length && n4.includes('Local markets'), JSON.stringify({ mr, mc, n4 })); }
        ok(`still open, ${tag}: no page errors`, !errors.length, errors.join(' | '));
        await ctx.close(); }
      // The maker in French, 360 px: the line, the block, nothing overlapping, nothing cut.
      { const { ctx, p, errors } = await run(360, 780, { 'porta-lang-v1': 'fr' }, G2);
        await p.goto('http://editor.test/#restaurants'); await ready(p); await settle(p, 400);
        const fr = await rowNote(p, P(2)), tfr = await topLine(p);
        ok('still open, the maker in French, 360 px: the line at the top in French, no word cut', !!tfr && tfr.t === `3 lieux à vérifier : ${R[ris[0]].name.en}, ${R[ris[1]].name.en} et ${R[ris[2]].name.en}` && !tfr.wide.length && !tfr.side, JSON.stringify(tfr));
        await p.$eval('.edz .cm-lkl', e => e.scrollIntoView({ block: 'center' })); await settle(p, 150); await p.screenshot({ path: join(SHOTS, 'still-open-top-fr-360.png') });
        await p.$eval(card(P(0)), e => e.scrollIntoView({ block: 'start' })); await p.evaluate(() => scrollBy(0, -80)); await settle(p, 200);
        await p.screenshot({ path: join(SHOTS, 'still-open-rows-fr-360.png') });
        await p.click(card(P(2)) + ' > summary'); await settle(p, 250);
        const fb = (await p.textContent(card(P(2)) + ' .pl-look').catch(() => '')).replace(/[\s\u00a0\u202f]+/g, ' ').trim(), c1 = [...await lkClash(p, card(P(2))), ...await clash(p, card(P(2)))];
        await p.locator(card(P(2))).screenshot({ path: join(SHOTS, 'still-open-card-fr-360.png'), style: NO_BAR });
        ok('still open, the maker in French, 360 px: the line and the block in French, nothing overlaps', fr.includes('Est-il encore ouvert ? Son site ne répond plus et notre annuaire ouvert l’a retiré.') && /^Est-il encore ouvert \? Depuis le 1 nov\.( 2026)?, son site ne répond plus et notre annuaire ouvert ne le répertorie plus\. Le voir sur Google Maps Il est toujours ouvert\s*Le retirer de mon guide$/.test(fb) && !c1.length, JSON.stringify({ fr, fb, c1 }));
        ok('still open, the maker in French: no page errors', !errors.length, errors.join(' | '));
        await ctx.close(); }
    }
}
async function gPlaceFacts() {
  const { items, ri, ti, tn, RP, TP, NP, card, c2, G, L0, clash, NO_BAR, height, kindsOk, run } = placeKit();
    // A place's facts, looked up in the editor (job place-facts, 11 Nov 2026): picked on Google, the place gets one job; its
    // panel says it is looking (through a re-render, another step and a reload), then fills only what is empty, once, and says
    // in one quiet line where the facts came from. Nothing found: the host may paste its website; a failure offers Try again.
    // The database is played here: the guide (its draft as last saved, so a reload finds the new place), the jobs, Google.
    { const PF_AT = '2026-11-10', PF_H = [{ days: ['tue', 'wed', 'thu', 'fri', 'sat'], open: '13:00', close: '16:00' }], today = new Date().toISOString().slice(0, 10);
      const ENTRY = more => ({ name: 'La Locanda Nòva', lat: 41.2102, lng: 1.5102, km: 4, town: 'Calafell', gid: 'gPlaceNova01', kind: 'pizza', phone: '977 66 16 25', url: 'https://locanda-nova.example/', schedule: PF_H, price: '20-30', book: true,
        filled: { at: PF_AT, from: { kind: 'site', phone: 'overture', url: 'search', schedule: 'site', price: 'site', book: 'site' }, page: 'https://locanda-nova.example/horari' }, ...more });
      const pfRun = async (w, h, G0 = E, stored = {}) => {
        const o = await open(browser, { ...G0, draft: null }, w, h, stored); o.jobs = []; o.posts = []; o.draft = null;
        await o.ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { const req = route.request();
          if (req.method() === 'PATCH') { try { const j = JSON.parse(req.postData() || '{}'); if ('draft' in j) o.draft = j.draft; } catch (e) { /* not a save */ } return route.fulfill({ status: 204, body: '' }); }
          if (req.method() === 'GET' && !/select=id(%2C|,)slug/.test(new URL(req.url()).search)) return json(route, [{ ...G0, draft: o.draft }]);
          return route.fallback(); });
        await o.ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), route => { const req = route.request(), q = new URL(req.url()).searchParams;
          if (req.method() === 'POST') { const b = JSON.parse(req.postData() || '{}'), j = { id: 'pf-' + (o.posts.length + 1), status: 'queued', message: null, result: null, params: b.params, created_at: new Date().toISOString() };
            o.posts.push(b); if (b.kind === 'place-facts') o.jobs.push(j); return json(route, [j]); }
          const id = (q.get('id') || '').replace(/^eq\./, '');
          if (id) return json(route, o.jobs.filter(j => j.id === id));
          return json(route, q.get('kind') === 'eq.place-facts' ? o.jobs.slice().reverse() : []); });
        await o.ctx.route(u => u.pathname === '/api/places', route => { const q = new URL(route.request().url()).searchParams;
          return json(route, q.get('id') ? { ok: true, place: { id: q.get('id'), lat: 41.2111, lng: 1.5111, km: 3 } } : q.get('suggest') ? { ok: true, places: [{ id: 'gPlaceNova01', name: 'Pizzeria La Locanda Nova', where: 'Calafell, Spain', km: 3 }] } : { ok: true, enabled: true }); });
        // The place as last saved, by its id (each change is saved within a second).
        o.item = async (id, file = 'restaurants') => { await settle(o.p, 1300); const c = o.draft ? o.draft.content : G0.content; return (((c.files || {})[file] || {}).items || []).find(x => x.id === id) || null; };
        o.job = (i, st) => Object.assign(o.jobs[i], st);
        o.panel = sel => o.p.textContent(sel + ' .pl-found').then(t => t.replace(/\s+/g, ' ').trim()).catch(() => '');
        // A new place in Eat and drink, picked on Google from what the host types: its path.
        o.pick = async () => { const { p } = o, n = (await p.$$('[data-open^="files/restaurants/items/"]')).length, NP = `files/restaurants/items/${n}`;
          await p.$eval('[data-addit="files/restaurants/items"]', e => e.scrollIntoView({ block: 'center' })); await p.click('[data-addit="files/restaurants/items"]'); await settle(p, 300);
          await p.locator(card(NP) + ' [data-gsp]').pressSequentially('la locanda nova', { delay: 15 }); await p.waitForSelector(card(NP) + ' .pl-sug button', { timeout: 3000 }).catch(() => {});
          await p.click(card(NP) + ' .pl-sug button'); await settle(p, 1600); return NP; };
        o.wait = (sel, re, ms = 9000) => o.p.waitForFunction(([s, r]) => new RegExp(r).test(((document.querySelector(s) || {}).textContent || '').replace(/\s+/g, ' ')), [sel + ' .pl-found', re.source], { timeout: ms }).catch(() => {});
        o.wide = () => o.p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        o.beside = () => o.p.evaluate(() => { const a = document.querySelector('.split .col').getBoundingClientRect(), b = document.querySelector('.side-phone').getBoundingClientRect(); return getComputedStyle(document.querySelector('.side-phone')).display !== 'none' && a.right <= b.left && b.right <= innerWidth; });
        return o; };
      const LOOKING = /Looking for its website and hours…/, FOUND_LINE = 'From locanda-nova.example, an open directory and a web search, 10 Nov 2026.';
      for (const [w, h, tag] of [[360, 780, '360'], [1280, 860, 'desktop']]) {
        const o = await pfRun(w, h), { p, errors } = o, wide = w > 400;
        await p.goto('http://editor.test/#restaurants'); await ready(p); await settle(p, 400);
        const NP = await o.pick(), q = (o.posts[0] || {}).params || {}, ID = q.item;
        await o.wait(card(NP), LOOKING, 4000);
        if (!wide) ok('place facts: a place picked on Google queues one place-facts job with its id, list, Google id and the host\'s words', o.posts.length === 1 && o.posts[0].kind === 'place-facts' && /^custom-/.test(ID || '') && q.list === 'eat' && q.gid === 'gPlaceNova01' && q.words === 'La Locanda Nova' && q.about === '' && !('website' in q), JSON.stringify(o.posts));
        o.job(0, { status: 'running', message: 'Looking for its website' }); await settle(p, 2600);
        const t1 = await o.panel(card(NP)), c1 = await clash(p, card(NP));
        ok(`place facts, ${tag}: while it runs, the panel's lines are one calm line, "Looking for its website and hours…", nothing overlapping, no sideways scroll`, LOOKING.test(t1) && !(await p.$(card(NP) + ' .pl-ls')) && !!(await p.$(card(NP) + ' .pl-wait .cm-prog')) && !c1.length && (await o.wide()) <= 0 && (!wide || await o.beside()), [t1.slice(0, 90), ...c1].join('; '));
        await p.locator(card(NP)).screenshot({ path: join(SHOTS, `place-facts-looking-${tag}.png`), style: NO_BAR });
        if (!wide) {
          // Picked again while it runs: still one job for the place.
          await p.locator(card(NP) + ' [data-gsp]').pressSequentially('la locanda nova', { delay: 15 }); await p.waitForSelector(card(NP) + ' .pl-sug button', { timeout: 3000 }).catch(() => {});
          await p.click(card(NP) + ' .pl-sug button').catch(() => {}); await settle(p, 1500);
          ok('place facts: never two jobs for one place (picked again while it runs)', o.posts.length === 1, `${o.posts.length} jobs`);
          // A re-render (closed and opened), another step and back, a reload: the same line, the job found again by its place.
          await p.click(card(NP) + ' > summary'); await p.click(card(NP) + ' > summary'); await settle(p, 200); const r1 = LOOKING.test(await o.panel(card(NP)));
          await go(p, '#todo'); await go(p, '#restaurants'); await settle(p, 300); const r2 = LOOKING.test(await o.panel(card(NP)));
          await p.reload(); await ready(p); await settle(p, 800); await p.click(card(NP) + ' > summary').catch(() => {}); await o.wait(card(NP), LOOKING, 4000); const r3 = LOOKING.test(await o.panel(card(NP)));
          ok('place facts: the "looking" line survives a re-render, another step and a reload (the job is found again by its place)', r1 && r2 && r3 && o.posts.length === 1, `${r1} ${r2} ${r3}, ${o.posts.length} jobs`);
        }
        const before = await height(p, card(NP));
        o.job(0, { status: 'done', message: 'Details found', result: { item: ID, entry: ENTRY() } });
        await o.wait(card(NP), /From locanda-nova/); await settle(p, 300);
        const t2 = await o.panel(card(NP)), src = await p.$eval(card(NP) + ' .pl-src', e => ({ t: e.textContent.replace(/\s+/g, ' ').trim(), a: (e.querySelector('a') || {}).href, lines: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)), last: e === e.parentElement.lastElementChild })).catch(() => ({}));
        const it = await o.item(ID), c2 = await clash(p, card(NP));
        ok(`place facts, ${tag}: the result shows its facts and, at the foot, "${FOUND_LINE}", the site linked to the page read, on one line when there is room`, src.t === FOUND_LINE && src.a === 'https://locanda-nova.example/horari' && src.last && (src.lines === 1 || !wide) && /Tue-Sat 13:00-16:00/.test(t2) && /977 66 16 25/.test(t2) && !c2.length && (await o.wide()) <= 0 && (!wide || await o.beside()), [src.t, src.lines, ...c2].join('; '));
        await p.locator(card(NP)).screenshot({ path: join(SHOTS, `place-facts-found-${tag}.png`), style: NO_BAR });
        if (!wide) {
          ok('place facts: the result fills the empty place (kind, phone, website, hours, price, Book ahead, town), our position replaces Google\'s and drops pos, our spelling of the name, and where each fact came from',
            !!it && it.icon === 'pizza' && (it.type || {}).en === 'Pizza' && it.phone === '977 66 16 25' && it.url === 'https://locanda-nova.example/' && JSON.stringify(it.schedule) === JSON.stringify(PF_H) && it.price === '20-30' && (it.flags || []).includes('book') && it.town === 'Calafell'
            && it.lat === 41.2102 && it.lng === 1.5102 && it.km_from_house === 4 && !('pos' in it) && it.gid === 'gPlaceNova01' && Object.values(it.name).every(x => x === 'La Locanda Nòva') && JSON.stringify(it.filled) === JSON.stringify(ENTRY().filled), JSON.stringify(it));
          ok(`place facts: the panel's own change of height only (${before} px with the line, ${await height(p, card(NP))} px with the facts)`, before > 0);
          // Applied once: the host empties the phone, reloads; the result is not used again, and the phone's source is gone from the line.
          await p.click(card(NP) + ' [data-cchg]'); await p.fill(card(NP) + ` [data-p="${NP}/phone"]`, ''); await p.click(card(NP) + ' [data-cchg]'); await settle(p, 1500);
          await p.reload(); await ready(p); await settle(p, 2500); await p.click(card(NP) + ' > summary').catch(() => {}); await settle(p, 300);
          const it2 = await o.item(ID), t3 = await p.textContent(card(NP) + ' .pl-src').catch(() => '');
          ok('place facts: a result is used once (after a reload the emptied phone stays empty), and the line no longer names the directory', !!it2 && !it2.phone && !('phone' in ((it2.filled || {}).from || {})) && t3.trim() === 'From locanda-nova.example and a web search, 10 Nov 2026.' && o.posts.length === 1, `${it2 && it2.phone} | ${t3}`);
        }
        // Nothing found: said so, with the field for its website (and nothing else to fill in).
        const N2 = await o.pick(), i2 = o.jobs.length - 1, ID2 = o.jobs[i2].params.item;
        o.job(i2, { status: 'done', message: 'Nothing found', result: { item: ID2, entry: null } });
        await o.wait(card(N2), /Nothing found for this place\. Guests/); await settle(p, 200);
        const t4 = await o.panel(card(N2)), c4 = await clash(p, card(N2));
        ok(`place facts, ${tag}: nothing found says so ("Guests still get the map pin and the Google Maps button.") with "Know its website? Paste it and we read its hours.", nothing overlapping`, /Nothing found for this place\. Guests still get the map pin and the Google Maps button\./.test(t4) && !/yet\./.test(t4) && /Know its website\? Paste it and we read its hours\./.test(t4) && !!(await p.$(card(N2) + ' [data-pfweb]')) && !c4.length && (await o.wide()) <= 0 && (!wide || await o.beside()), [t4.slice(0, 120), ...c4].join('; '));
        await p.locator(card(N2)).screenshot({ path: join(SHOTS, `place-facts-none-${tag}.png`), style: NO_BAR });
        if (!wide) {
          await p.fill(card(N2) + ' [data-pfweb]', 'not a web address'); await p.press(card(N2) + ' [data-pfweb]', 'Enter'); await settle(p, 600); const n0 = o.posts.length;
          await p.fill(card(N2) + ' [data-pfweb]', 'locanda-nova.example'); await p.press(card(N2) + ' [data-pfweb]', 'Enter'); await o.wait(card(N2), LOOKING, 4000);
          await until(() => o.posts.length > n0, 4000); await settle(p, 300);   // the line can show before its job reaches the database
          const j3 = o.posts[o.posts.length - 1] || {}, it3 = await o.item(ID2);
          ok('place facts: a pasted website is written as the place\'s and looked up again with it (a typo is refused)', n0 === 2 && o.posts.length === 3 && (j3.params || {}).website === 'https://locanda-nova.example/' && (j3.params || {}).item === ID2 && !!it3 && it3.url === 'https://locanda-nova.example/' && !it3.filled, JSON.stringify([n0, j3.params, it3 && it3.url]));
          o.job(o.jobs.length - 1, { status: 'failed', message: 'You have looked up a lot of places today. Try again tomorrow.' });
          await o.wait(card(N2), /The search did not work\./);
          const t5 = await o.panel(card(N2));
          { const n = o.posts.length; await p.click(card(N2) + ' [data-pfagain]').catch(() => {}); await o.wait(card(N2), LOOKING, 4000); await until(() => o.posts.length > n, 4000); await settle(p, 300); }
          ok('place facts: a failed lookup says "The search did not work." with why, and Try again starts it again with the same website', /The search did not work\. You have looked up a lot of places today\. Try again tomorrow\. Try again/.test(t5) && o.posts.length === 4 && (o.posts[3].params || {}).website === 'https://locanda-nova.example/', `${t5.slice(0, 140)} | ${o.posts.length}`);
        }
        ok(`place facts, ${tag}: no page errors`, !errors.length, errors.join(' | '));
        await o.ctx.close(); }
      // The host changes the name or a fact while it runs; Google's position kept when the entry has none of ours.
      { const o = await pfRun(360, 780), { p, errors } = o;
        await p.goto('http://editor.test/#restaurants'); await ready(p); await settle(p, 400);
        const NP = await o.pick(), ID = o.jobs[0].params.item;
        await p.fill(card(NP) + ` [data-p="${NP}/name"]`, 'Locanda di Marco'); await p.click(card(NP) + ' [data-cchg]'); await p.fill(card(NP) + ` [data-p="${NP}/phone"]`, '600 00 00 00'); await settle(p, 1200);
        o.job(0, { status: 'done', message: 'Details found', result: { item: ID, entry: ENTRY({ lat: 41.3, lng: 1.6, pos: { from: 'google', at: today }, filled: { at: PF_AT, from: { phone: 'overture', schedule: 'site' }, page: 'https://locanda-nova.example/horari' } }) } });
        let it = null; await until(async () => (it = await o.item(ID)) && it.filled, 12000);   // the result, once used and saved (the editor looks every 2 s)
        ok('place facts: a result keeps a name and a phone the host changed meanwhile, fills the rest, and keeps the pick\'s position when the entry has only Google\'s',
          !!it && Object.values(it.name).every(x => x === 'Locanda di Marco') && it.phone === '600 00 00 00' && JSON.stringify(it.schedule) === JSON.stringify(PF_H) && it.lat === 41.2111 && it.pos && it.pos.from === 'google' && JSON.stringify(it.filled) === JSON.stringify({ at: PF_AT, from: { schedule: 'site' }, page: 'https://locanda-nova.example/horari' }), JSON.stringify(it));
        ok('place facts (changed meanwhile): no page errors', !errors.length, errors.join(' | '));
        await o.ctx.close(); }
      // The source line for each kind of source, a hand change taking a fact off it, and "Look for its details" on a place built
      // before lookups existed (a Google id and no facts). Never a field of its own.
      { const c3 = JSON.parse(JSON.stringify(E.content)), R3 = c3.files.restaurants.items, at = id => R3.findIndex(x => x.id === id), P3 = id => `files/restaurants/items/${at(id)}`;
        Object.assign(R3[at('locanda')], { phone: '977 66 16 25', schedule: PF_H, always: undefined, filled: { at: PF_AT, from: { phone: 'overture', schedule: 'site', kind: 'claude' }, page: 'https://locanda.es/horari' } });
        Object.assign(R3[at('obrador')], { phone: '977 00 00 01', filled: { at: PF_AT, from: { phone: 'overture' } } });
        Object.assign(R3[at('casinet')], { url: 'https://casinet.example/', filled: { at: '2026-11-03', from: { url: 'search' } } });
        Object.assign(R3[at('ulldellebre')], { icon: 'pot', filled: { at: PF_AT, from: { kind: 'claude' } } });
        const Q = R3[at('quijote')]; for (const k of ['phone', 'url', 'schedule', 'hours', 'always', 'filled']) delete Q[k]; Q.gid = 'gQuijote0001';
        const G3 = { ...E, content: c3 };
        for (const [maker, lines] of [['en', ['From locanda.es and an open directory, 10 Nov 2026.', 'From an open directory, 10 Nov 2026.', 'From a web search, 3 Nov 2026.']], ['fr', ['D’après locanda.es et un annuaire ouvert, 10 nov. 2026.', 'D’après un annuaire ouvert, 10 nov. 2026.', 'D’après une recherche sur le web, 3 nov. 2026.']]]) {
          const o = await pfRun(360, 780, G3, { 'porta-lang-v1': maker }), { p, errors } = o, said = [];
          await p.goto('http://editor.test/#restaurants'); await ready(p); await settle(p, 400);
          for (const id of ['locanda', 'obrador', 'casinet', 'ulldellebre']) { await p.click(card(P3(id)) + ' > summary'); await settle(p, 150); said.push((await textNow(p, card(P3(id)) + ' .pl-src')).replace(/\s+/g, ' ').trim()); }
          ok(`place facts, the maker in ${maker === 'en' ? 'English' : 'French'}: the source line says the site's name and an open directory, a directory alone, a web search, and nothing for a kind Claude guessed; the date in the maker's language`, JSON.stringify(said) === JSON.stringify([...lines, '']), JSON.stringify(said));
          if (maker === 'en') {
            await p.locator(card(P3('locanda'))).screenshot({ path: join(SHOTS, 'place-facts-source-360.png'), style: NO_BAR });
            const L = P3('locanda');
            ok('place facts: filled is never a field of the form', !(await p.$(`${card(L)} [data-p="${L}/filled"]`)) && !/filled/i.test(await p.$$eval(card(L) + ' label, ' + card(L) + ' .lab', ls => ls.map(l => l.textContent).join(' ')).catch(() => '')));
            await p.click(card(L) + ' [data-cchg]'); await p.fill(card(L) + ` [data-p="${L}/phone"]`, '977 66 16 26'); await p.click(card(L) + ' [data-cchg]'); await settle(p, 200);
            const s1 = (await p.textContent(card(L) + ' .pl-src').catch(() => '')).trim(), f1 = (await o.item('locanda')).filled;
            await p.click(card(L) + ' [data-cchg]'); await p.click(card(L) + ` [data-daytog="${L}/schedule/0"][data-d="mon"]`); await p.click(card(L) + ' [data-cchg]'); await settle(p, 200);
            const s2 = await p.$(card(L) + ' .pl-src'), f2 = (await o.item('locanda')).filled;
            ok('place facts: a fact changed by hand leaves the line (the phone: only the site is said), and the last one said takes filled with it (a kind Claude guessed stays, unsaid)', s1 === 'From locanda.es, 10 Nov 2026.' && !!f1 && !('phone' in f1.from) && 'schedule' in f1.from && !s2 && !!f2 && JSON.stringify(f2.from) === '{"kind":"claude"}', JSON.stringify([s1, f1, f2]));
            await p.click(card(P3('ulldellebre')) + ' [data-cchg]'); await p.click(card(P3('ulldellebre')) + ' [data-ckinds]'); await p.click(card(P3('ulldellebre')) + ' [data-ckind][data-k="fish"]'); const u1 = await o.item('ulldellebre');
            ok('place facts: the kind picked by hand is the host\'s, and filled goes with the last fact it said', !!u1 && u1.icon === 'fish' && !('filled' in u1), JSON.stringify(u1 && u1.filled));
            // An older place with a Google id and no facts: "Look for its details" queues one job for it.
            const QP = P3('quijote'); await p.click(card(QP) + ' > summary'); await settle(p, 200);
            const has = !!(await p.$(card(QP) + ' [data-pflook]')), c5 = await clash(p, card(QP));
            await p.click(card(QP) + ' [data-pflook]').catch(() => {}); await o.wait(card(QP), LOOKING, 4000); await until(() => o.posts.length > 0, 4000); await settle(p, 300);
            const j = o.posts[0] || {};
            ok('place facts: a place with a Google id and no hours, phone, website or filled offers "Look for its details", which queues one job for it', has && !c5.length && o.posts.length === 1 && j.kind === 'place-facts' && (j.params || {}).item === 'quijote' && (j.params || {}).gid === 'gQuijote0001' && !(await p.$(card(QP) + ' [data-pflook]')), JSON.stringify(j.params || {}));
            ok('place facts: places that have facts, or a lookup, never offer it', !(await p.$(card(L) + ' [data-pflook]')) && !(await p.$(card(P3('obrador')) + ' [data-pflook]')));
          }
          ok(`place facts (source lines, ${maker}): no page errors`, !errors.length, errors.join(' | '));
          await o.ctx.close(); } }
    }
}
async function gMarketEvent() {
  const { items, ri, ti, tn, RP, TP, NP, card, c2, G, L0, clash, NO_BAR, height, kindsOk, run } = placeKit();
    // A market (11 Nov 2026): the place card's shape. The kind's tile in the row, Name and Description first, "Filled in for
    // you" (kind and stalls, the days with their week of the month, what it sells, its marks) and the form behind Change: the
    // kind as tiles, what it sells as chips, the hours with "Only part of the year" and "Which weeks", the two switches, stalls,
    // where it is. An event keeps its card, with its kind's tile in the row and one line "Kind" under its name.
    { const MK = E.content.files.markets.markets, EV = E.content.files.events.items;
      const mi = Math.max(0, MK.findIndex(x => x.id === 'vilafranca-art')), MP = `files/markets/markets/${mi}`, M0 = MK[mi], NM = `files/markets/markets/${MK.length}`;
      const fi = Math.max(0, EV.findIndex(x => x.type === 'fair')), FP = `files/events/items/${fi}`, NE = `files/events/items/${EV.length}`;
      // A tag the card does not offer, to see it kept ("vintage" on the market).
      const c4 = JSON.parse(JSON.stringify(E.content)); c4.files.markets.markets[mi].tags = [...(c4.files.markets.markets[mi].tags || []), 'vintage'];
      const G4 = { ...E, content: c4 };
      // The page of the last commit, for the heights and the event card before
      let before = null; try { before = execSync('git show HEAD:onboarding-site/index.html', { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { /* no git here */ }
      const asBefore = async (w, h, fn) => { const { ctx, p } = await open(browser, E, w, h); await ctx.route(u => u.host === 'editor.test' && !u.pathname.startsWith('/api/') && !atGuide(u.pathname), r => r.fulfill({ status: 200, contentType: 'text/html', body: before })); const x = await fn(p); await ctx.close(); return x; };
      const marketH = async p => { await p.goto('http://editor.test/#markets'); await ready(p); await p.click(card(MP) + ' > summary').catch(() => {}); await settle(p, 250); return height(p, card(MP)); };
      const evCard = async p => { await p.goto('http://editor.test/#events'); await ready(p); await settle(p, 300); await p.click(card(FP) + ' > summary').catch(() => {}); await settle(p, 250);
        return p.evaluate(sel => { const c = document.querySelector(sel); if (!c) return { card: 'none', find: 'none' }; const x = c.cloneNode(true); x.querySelectorAll('summary > i.pl-ic').forEach(e => e.remove()); const k = x.querySelector('.pl-kindrow'); if (k) k.parentElement.remove();
          return { card: x.outerHTML, find: (document.getElementById('cmFind') || {}).outerHTML || 'none' }; }, card(FP)); };
      const was = before ? { h360: await asBefore(360, 780, marketH), h1280: await asBefore(1280, 860, marketH), ev: await asBefore(360, 780, evCard) } : {};
      const tiles = (p, step) => p.$$eval('.edz details.cmi > summary', ss => ss.map(s => { const i = s.querySelector('i.pl-ic'); return { tile: !!i, svg: !!(i && i.querySelector('svg')), kc: i ? i.style.getPropertyValue('--kc') : '', ink: i ? getComputedStyle(i).color : '', html: i ? i.innerHTML : '' }; }));
      const chipRows = (p, sel) => p.$$eval(sel + ' .pl-sells .chip', cs => { const t = new Set(cs.map(c => Math.round(c.getBoundingClientRect().top))); const b = cs.map(c => c.querySelector('span').getBoundingClientRect()); return { n: cs.length, rows: t.size, low: Math.min(...b.map(r => r.height)) }; });
      const weeksAt = (p, sel) => p.evaluate(sel => { const c = document.querySelector(sel + ' [data-cseason]'), s = document.querySelector(sel + ' [data-cweek]'); if (!c || !s) return null; const a = c.getBoundingClientRect(), b = s.getBoundingClientRect();
        return { same: Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < 2, under: b.top >= a.bottom - 1 && b.top - a.bottom < 12, h: Math.round(b.height), fits: s.scrollWidth <= s.clientWidth + 1 }; }, sel);
      { const { ctx, p, errors, item } = await run(360, 780, {}, G4);
        await p.goto('http://editor.test/#markets'); await ready(p); await settle(p, 300);
        const rows = await tiles(p);
        ok('market card: every row of Local markets starts with its kind\'s tile, the guide\'s icon in one colour', rows.length === MK.length && rows.every(r => r.tile) && rows.filter(r => r.svg).length === MK.filter(x => ['covered', 'street', 'flea', 'antiques', 'events'].includes(x.category)).length && rows.every(r => !r.svg || r.kc === 'var(--pine)'), `${rows.filter(r => r.svg).length} of ${rows.length}`);
        await p.click(card(MP) + ' > summary'); await settle(p, 300);
        const order = await p.evaluate(sel => { const c = document.querySelector(sel), y = s => { const e = c.querySelector(s); return e ? e.getBoundingClientRect().top : -1; }; return [y('[data-p$="/name"]'), y('[data-p$="/description"]'), y('.pl-found')]; }, card(MP));
        ok('market card: Name, Description, then "Filled in for you", and no "Our favourite"', order.every(x => x > 0) && order[0] < order[1] && order[1] < order[2] && !(await p.$(card(MP) + ' [data-cfav]')) && /Description/.test(await p.textContent(card(MP) + ' label[for$="_description"]').catch(() => '')), order.map(Math.round).join(' < '));
        const panel = (await p.textContent(card(MP) + ' .pl-found').catch(() => '')).replace(/\s+/g, ' ');
        ok('market card, Vilafranca crafts market: the panel has the kind and its stalls, "2nd Sun of the month 10:00-14:00", what it sells, "October to May only" and Change, no source line', ['Filled in for you', 'Antiques and crafts', '~50 stalls', '2nd Sun of the month 10:00-14:00', 'Crafts', 'Antiques', 'October to May only', 'Change'].every(x => panel.includes(x)) && !panel.includes('vintage') && !(await p.$(card(MP) + ' .pl-src')), panel.slice(0, 220));
        const h1 = await height(p, card(MP));
        ok(`market card, 360 px: opened with Change closed it is ${h1} px (${was.h360 || '?'} px in the last commit), nothing overlaps, no sideways scroll`, h1 > 0 && h1 <= 900 && !(await clash(p, card(MP))).length, (await clash(p, card(MP))).join('; '));
        await p.locator(card(MP)).screenshot({ path: join(SHOTS, 'market-card-360.png'), style: NO_BAR });
        await p.click(card(MP) + ' [data-cchg]'); await settle(p, 200);
        ok('market card: Change opens the form under the panel (its lines fold away) and becomes Done', !!(await p.$(card(MP) + ' .pl-form')) && !(await p.$(card(MP) + ' .pl-ls')) && (await p.textContent(card(MP) + ' [data-cchg]')).trim() === 'Done');
        const labels = await p.$$eval(card(MP) + ' .pl-form .lab, ' + card(MP) + ' .pl-form label, ' + card(MP) + ' .pl-form .cm-sw-label', ls => ls.map(l => l.textContent.trim()));
        const want = ['Kind', 'What it sells', 'Opening days and hours', 'Not held on public holidays', 'Check before going', 'Stalls (about)', 'Where it is', 'Town', 'Where exactly', 'County'], at = want.map(x => labels.indexOf(x));
        ok('market card: the form has the kind, what it sells, the hours, the two switches, stalls, then where it is, in that order', at.every(x => x >= 0) && at.every((x, i) => !i || x > at[i - 1]), labels.join(' | '));
        const cr = await chipRows(p, card(MP)), wk = await weeksAt(p, card(MP));
        ok(`market card, 360 px: the 16 chips of what it sells wrap in ${cr.rows} rows, 40 px tall; "Which weeks" sits beside or just under "Only part of the year", whole`, cr.n === 16 && cr.low >= 40 && !!wk && (wk.same || wk.under) && wk.h >= 40 && wk.fits, JSON.stringify([cr, wk]));
        ok('market card, 360 px, Change open: nothing overlaps, nothing sticks out', !(await clash(p, card(MP))).length, (await clash(p, card(MP))).join('; '));
        await p.locator(card(MP)).screenshot({ path: join(SHOTS, 'market-card-change-360.png'), style: NO_BAR });
        // What it sells: a chip adds its tag and keeps the others (one it does not offer too); again, it goes
        await p.click(card(MP) + ' [data-ctag][data-m="books"]'); const t1 = await item(MP);
        await p.click(card(MP) + ' [data-ctag][data-m="books"]'); const t2 = await item(MP);
        ok('market card: a chip of what it sells adds its tag, keeps the others and one it does not offer, and goes again', !!t1 && ['crafts', 'antiques', 'vintage', 'books'].every(x => (t1.tags || []).includes(x)) && !!t2 && !(t2.tags || []).includes('books') && ['crafts', 'antiques', 'vintage'].every(x => (t2.tags || []).includes(x)), JSON.stringify([t1 && t1.tags, t2 && t2.tags]));
        // Which weeks
        await p.selectOption(card(MP) + ` [data-cweek="${MP}/schedule/0"]`, '3'); const w1 = await item(MP + '/schedule/0');
        await p.selectOption(card(MP) + ` [data-cweek="${MP}/schedule/0"]`, ''); const w2 = await item(MP + '/schedule/0');
        await p.selectOption(card(MP) + ` [data-cweek="${MP}/schedule/0"]`, String(M0.schedule[0].week_of_month || '')); await settle(p, 100);
        const wopts = await p.$$eval(card(MP) + ` [data-cweek="${MP}/schedule/0"] option`, os => os.map(o => o.value));
        ok('market card: "Which weeks" writes week_of_month (3), "Every week" deletes it; it offers every week, the 1st to 4th and the last', !!w1 && w1.week_of_month === 3 && !!w2 && !('week_of_month' in w2) && cmpSame(wopts, ['', '1', '2', '3', '4', '-1']), JSON.stringify([w1, w2, wopts]));
        // The 4th and the last (11 Nov 2026): -1 is kept as it is (engine/src/weeks.js), and the panel says it in the guide's words
        await p.selectOption(card(MP) + ` [data-cweek="${MP}/schedule/0"]`, '4'); const w4 = await item(MP + '/schedule/0');
        await p.selectOption(card(MP) + ` [data-cweek="${MP}/schedule/0"]`, '-1'); const wl = await item(MP + '/schedule/0'), wkl = await weeksAt(p, card(MP));
        ok('market card, 360 px: "4th week of the month" writes 4, "Last week of the month" writes -1 and shows whole, nothing overlaps', !!w4 && w4.week_of_month === 4 && !!wl && wl.week_of_month === -1 && !!wkl && wkl.fits && (await p.$eval(card(MP) + ` [data-cweek="${MP}/schedule/0"]`, s => s.selectedOptions[0].textContent)) === 'Last week of the month' && !(await clash(p, card(MP))).length, JSON.stringify([w4, wl, wkl]));
        await p.locator(card(MP)).screenshot({ path: join(SHOTS, 'market-card-last-week-360.png'), style: NO_BAR });
        await p.click(card(MP) + ' [data-cchg]'); await settle(p, 200);
        const pl = (await p.textContent(card(MP) + ' .pl-found').catch(() => '')).replace(/\s+/g, ' ');
        ok('market card, 360 px: with the last week chosen the panel says "Last Sun of the month 10:00-14:00", nothing overlaps', pl.includes('Last Sun of the month 10:00-14:00') && !(await clash(p, card(MP))).length, pl);
        await p.locator(card(MP)).screenshot({ path: join(SHOTS, 'market-card-last-week-panel-360.png'), style: NO_BAR });
        await p.click(card(MP) + ' [data-cchg]'); await settle(p, 200);
        await p.selectOption(card(MP) + ` [data-cweek="${MP}/schedule/0"]`, String(M0.schedule[0].week_of_month || '')); await settle(p, 100);
        // Not held on public holidays
        await p.click(card(MP) + ' [data-cflag][data-f="holidays"]'); const f1 = await item(MP);
        await p.click(card(MP) + ' [data-cflag][data-f="holidays"]'); const f2 = await item(MP);
        ok('market card: "Not held on public holidays" sets the flag holidays and takes it off, other flags kept', !!f1 && (f1.flags || []).includes('holidays') && (f1.flags || []).includes('octmay') && !!f2 && !(f2.flags || []).includes('holidays') && (f2.flags || []).includes('octmay'), JSON.stringify([f1 && f1.flags, f2 && f2.flags]));
        // The kind: five tiles, three across; a pick writes category and changes the row's tile
        await p.click(card(MP) + ' [data-ckinds]'); await settle(p, 200);
        const kn = await kindsOk(p, card(MP));
        ok('market card, kind picker: the 5 kinds, three across at 360 px, names on at most two lines, no word cut', kn.n === 5 && kn.across === 3 && !kn.bad.length && kn.tall >= 40, JSON.stringify(kn));
        ok('market card, kind picker open, 360 px: nothing overlaps', !(await clash(p, card(MP))).length, (await clash(p, card(MP))).join('; '));
        const rt0 = (await tiles(p))[mi].html;
        await p.click(card(MP) + ' [data-ckind][data-k="flea"]'); const k1 = await item(MP), rt1 = (await tiles(p))[mi].html;
        ok('market card: a kind picked writes category, closes the grid and changes the row\'s tile', !!k1 && k1.category === 'flea' && !(await p.$(card(MP) + ' .pl-k')) && rt0 !== rt1, k1 && k1.category);
        await p.click(card(MP) + ' [data-ckinds]'); await p.click(card(MP) + ` [data-ckind][data-k="${M0.category}"]`); await settle(p, 100);
        await p.click(card(MP) + ' [data-cchg]'); await settle(p, 200);
        // A new market: street, as today, with the panel
        await p.$eval('[data-addit="files/markets/markets"]', e => e.scrollIntoView({ block: 'center' })); await p.click('[data-addit="files/markets/markets"]'); await settle(p, 300);
        const nm = await item(NM), nr = (await tiles(p))[MK.length] || {};
        ok('market card: a new market starts as today (category street, no tags of the first one) and shows the panel with its tile', !!nm && nm.category === 'street' && !(nm.tags || []).length && /^custom-/.test(nm.id || '') && !!(await p.$(card(NM) + ' .pl-found')) && nr.svg && /No days or hours yet\./.test(await p.textContent(card(NM) + ' .pl-found').catch(() => '')), JSON.stringify(nm).slice(0, 160));
        ok('market card (360 px): no page errors', !errors.length, errors.join(' | '));
        await ctx.close(); }
      // The maker in French: the panel and the kinds in the guide's own words, nothing overlapping
      { const { ctx, p, errors } = await run(360, 780, { 'porta-lang-v1': 'fr' }, G4);
        await p.goto('http://editor.test/#markets'); await ready(p); await settle(p, 300);
        await p.click(card(MP) + ' > summary'); await settle(p, 250);
        const panel = (await p.textContent(card(MP) + ' .pl-found').catch(() => '')).replace(/\s+/g, ' '), b1 = await clash(p, card(MP));
        await p.click(card(MP) + ' [data-cchg]'); await settle(p, 200); const b2 = await clash(p, card(MP)), wopt = await p.textContent(card(MP) + ` [data-cweek="${MP}/schedule/0"] option:checked`).catch(() => '');
        await p.click(card(MP) + ' [data-ckinds]'); await settle(p, 200); const b3 = await clash(p, card(MP)), kn = await kindsOk(p, card(MP)), sells = await p.textContent(card(MP) + ' .pl-sells').catch(() => '');
        ok('market card, the maker in French: the panel ("Rempli pour vous", "Antiquités et artisanat", "2e dim. du mois 10:00-14:00", "~50 étals"), what it sells and "Which weeks" in French', /Rempli pour vous/.test(panel) && /Antiquités et artisanat/.test(panel) && /2e dim\. du mois 10:00-14:00/.test(panel) && /~50 étals/.test(panel) && /octobre à mai/.test(panel) && /Fruits et légumes/.test(sells) && wopt.trim() === '2e semaine du mois', `${panel.slice(0, 200)} | ${wopt}`);
        ok('market card, 360 px, the maker in French: nothing overlaps with Change closed, open and with the kinds; no kind name cut', !b1.length && !b2.length && !b3.length && !kn.bad.length, [...b1, ...b2, ...b3, ...kn.bad].join('; '));
        ok('market card (French): no page errors', !errors.length, errors.join(' | '));
        await ctx.close(); }
      // Events: the kind's tile in the row, "Kind" under the name, the eighteen kinds; the rest of the card and Finding events as before
      { const { ctx, p, errors, item } = await run(360, 780);
        await p.goto('http://editor.test/#events'); await ready(p); await settle(p, 300);
        const KN = ['castells', 'festa', 'carnival', 'parade', 'food', 'fair', 'film', 'music', 'historical', 'tradition', 'sports', 'theatre', 'art', 'fireworks', 'religious', 'christmas', 'kids', 'flowers'], rows = await tiles(p);
        ok('event card: every row starts with its kind\'s tile, in its colour (the fair\'s yellow with a dark icon)', rows.length === EV.length && rows.every(r => r.tile) && rows.filter(r => r.svg).length === EV.filter(x => KN.includes(x.type)).length && rows[fi].kc.toUpperCase() === '#F5C400' && rows[fi].ink === 'rgb(18, 18, 18)', `${rows.filter(r => r.svg).length} of ${rows.length}, ${rows[fi] && rows[fi].kc}`);
        const now = await evCard(p);
        ok('event card: apart from the kind, the opened card and the "Finding events" panel are the same markup as in the last commit', !before || (now.card === was.ev.card && now.find === was.ev.find && now.card.length > 1000), before ? `${now.card.length} / ${was.ev.card.length}` : 'no git');
        const pos = await p.evaluate(sel => { const c = document.querySelector(sel), k = c.querySelector('.pl-kindrow'), n = c.querySelector('[data-p$="/name"]'), f = [...c.querySelectorAll('.grid > .f')]; const i = f.findIndex(x => x.contains(k)); return { after: !!k && !!n && i > 0 && f[i - 1].contains(n), text: k ? k.innerText.replace(/\s+/g, ' ').trim() : '' }; }, card(FP));
        ok('event card: right under Name, one line "Kind" with the kind\'s icon, its name and Change', pos.after && pos.text === 'Kind Fair Change', JSON.stringify(pos));
        await p.click(card(FP) + ' [data-ckinds]'); await settle(p, 200);
        const kn = await kindsOk(p, card(FP));
        ok('event card, kind picker: the 18 kinds, three across at 360 px, no name cut, nothing overlaps', kn.n === 18 && kn.across === 3 && !kn.bad.length && kn.tall >= 40 && !(await clash(p, card(FP))).length, JSON.stringify(kn));
        await p.$eval(card(FP) + ' .pl-kindrow', e => e.scrollIntoView({ block: 'start' })); await p.evaluate(() => scrollBy(0, -80)); await p.screenshot({ path: join(SHOTS, 'event-card-kinds-360.png') });
        await p.click(card(FP) + ' [data-ckind][data-k="music"]'); const e1 = await item(FP), r1 = (await tiles(p))[fi];
        ok('event card: a kind picked writes type, closes the grid and changes the row\'s tile (music, in wine)', !!e1 && e1.type === 'music' && !(await p.$(card(FP) + ' .pl-k')) && r1.html !== rows[fi].html && r1.kc.toUpperCase() === '#8E1B4A', `${e1 && e1.type}, ${r1 && r1.kc}`);
        await p.$eval('[data-addit="files/events/items"]', e => e.scrollIntoView({ block: 'center' })); await p.click('[data-addit="files/events/items"]'); await settle(p, 300);
        const ne = await item(NE), nr = (await tiles(p))[EV.length] || {};
        ok('event card: a new event starts as today (no type, so an empty tile), with its kind line', !!ne && !('type' in ne) && /^custom-/.test(ne.id || '') && nr.tile && !nr.svg && !!(await p.$(card(NE) + ' .pl-kindrow')), JSON.stringify(ne).slice(0, 160));
        ok('event card (360 px): no page errors', !errors.length, errors.join(' | '));
        await ctx.close(); }
      // Desktop, with the guide in the phone beside the editor
      { const { ctx, p, errors } = await run(1280, 860, {}, G4);
        const beside = () => p.evaluate(() => { const a = document.querySelector('.split .col').getBoundingClientRect(), b = document.querySelector('.side-phone').getBoundingClientRect(); return getComputedStyle(document.querySelector('.side-phone')).display !== 'none' && a.right <= b.left && b.right <= innerWidth; });
        await p.goto('http://editor.test/#markets'); await ready(p); await settle(p, 600);
        await p.$eval('.cm-list', e => e.scrollIntoView({ block: 'start' })); await p.evaluate(() => scrollBy(0, -20)); await p.screenshot({ path: join(SHOTS, 'markets-list-desktop.png') });
        await p.click(card(MP) + ' > summary'); await settle(p, 300);
        const d1 = await height(p, card(MP)), c1 = await clash(p, card(MP));
        await p.locator(card(MP)).screenshot({ path: join(SHOTS, 'market-card-desktop.png'), style: NO_BAR });
        await p.click(card(MP) + ' [data-cchg]'); await settle(p, 300);
        const d2 = await height(p, card(MP)), c2 = await clash(p, card(MP)), cr = await chipRows(p, card(MP)), wk = await weeksAt(p, card(MP));
        await p.locator(card(MP)).screenshot({ path: join(SHOTS, 'market-card-change-desktop.png'), style: NO_BAR });
        // A fixed bound, not "shorter than the last commit": once the new card is committed the two are the same.
        ok(`market card, desktop: ${d1} px with Change closed (${was.h1280 || '?'} px in the last commit) and ${d2} px open, nothing overlaps or sticks out, the phone preview beside the editor`, d1 > 0 && d1 <= 700 && !c1.length && !c2.length && await beside(), [...c1, ...c2].join('; '));
        ok(`market card, desktop: what it sells in ${cr.rows} full rows at most 3, "Which weeks" on the line of "Only part of the year"`, cr.n === 16 && cr.rows <= 3 && !!wk && wk.same && wk.fits, JSON.stringify([cr, wk]));
        await p.selectOption(card(MP) + ` [data-cweek="${MP}/schedule/0"]`, '-1'); await settle(p, 100);
        const wkl = await weeksAt(p, card(MP)), cl = await clash(p, card(MP));
        await p.locator(card(MP)).screenshot({ path: join(SHOTS, 'market-card-last-week-desktop.png'), style: NO_BAR });
        ok('market card, desktop: "Last week of the month" chosen sits whole on the line of "Only part of the year", nothing overlaps', !!wkl && wkl.same && wkl.fits && !cl.length, JSON.stringify([wkl, cl]));
        await p.click(card(MP) + ' [data-cchg]'); await settle(p, 200);
        const pld = (await p.textContent(card(MP) + ' .pl-found').catch(() => '')).replace(/\s+/g, ' ');
        ok('market card, desktop: the panel says "Last Sun of the month 10:00-14:00"', pld.includes('Last Sun of the month 10:00-14:00'), pld);
        await p.locator(card(MP)).screenshot({ path: join(SHOTS, 'market-card-last-week-panel-desktop.png'), style: NO_BAR });
        await p.click(card(MP) + ' [data-cchg]'); await settle(p, 200);
        await p.selectOption(card(MP) + ` [data-cweek="${MP}/schedule/0"]`, String(M0.schedule[0].week_of_month || '')); await settle(p, 100);
        await p.click(card(MP) + ' [data-ckinds]'); await settle(p, 200);
        const kd = await kindsOk(p, card(MP)), c3 = await clash(p, card(MP));
        ok('market card, desktop: the five kinds on one row, nothing overlapping', kd.n === 5 && kd.cols === 5 && kd.across <= 0 && !kd.bad.length && !c3.length, JSON.stringify({ ...kd, c3 }));
        await go(p, '#events'); await settle(p, 500);
        await p.click(card(FP) + ' > summary'); await p.click(card(FP) + ' [data-ckinds]'); await settle(p, 300);
        const ke = await kindsOk(p, card(FP)), c4 = await clash(p, card(FP));
        await p.$eval(card(FP) + ' .pl-kindrow', e => e.scrollIntoView({ block: 'start' })); await p.evaluate(() => scrollBy(0, -80)); await p.screenshot({ path: join(SHOTS, 'event-card-kinds-desktop.png') });
        ok('event card, desktop: the eighteen kinds more than three a row, nothing overlapping, no sideways scroll, the phone beside', ke.n === 18 && ke.cols > 3 && !ke.bad.length && !c4.length && (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0 && await beside(), JSON.stringify({ ...ke, c4 }));
        ok('market and event cards, desktop: no page errors', !errors.length, errors.join(' | '));
        await ctx.close(); } }
}
async function gEventKinds() {
  // The kinds of event (11 Nov 2026): eighteen, human towers last, and a search above every grid of more than 12 kinds (events,
  // attractions; not eating places or markets). Typing hides what does not match without redrawing the card; Enter picks the
  // only kind left, Escape clears; nothing kept once the grid closes. Then one sheet of the eighteen icons as they are used.
  { const EV = E.content.files.events.items, fi = Math.max(0, EV.findIndex(x => x.type === 'fair')), FP = `files/events/items/${fi}`;
    const ti = E.content.files.todo.items.findIndex(x => x.id === 'aqualeon'), TP = `files/todo/items/${ti}`;
    const ri = E.content.files.restaurants.items.findIndex(x => x.id === 'locanda'), RP = `files/restaurants/items/${ri}`;
    const MKS = E.content.files.markets.markets, MP = `files/markets/markets/${Math.max(0, MKS.findIndex(x => x.id === 'vilafranca-art'))}`;
    const card = x => `details.cmi[data-open="${x}"]`, NO_BAR = '#navbar{visibility:hidden}';
    const ORDER = ['festa', 'music', 'food', 'fair', 'tradition', 'sports', 'theatre', 'art', 'kids', 'parade', 'carnival', 'christmas', 'religious', 'fireworks', 'flowers', 'historical', 'film', 'castells'];
    const NAMES = ['Local festival', 'Music', 'Food and wine', 'Fair', 'Tradition', 'Sports', 'Theatre and dance', 'Art and exhibitions', 'For kids', 'Parade', 'Carnival', 'Christmas', 'Religious celebration', 'Fireworks', 'Flowers and gardens', 'History', 'Film', 'Human towers'];
    const NEW = new Set(['sports', 'theatre', 'art', 'fireworks', 'religious', 'christmas', 'kids', 'flowers']);
    const run = async (w, h, stored = {}) => { const o = await open(browser, E, w, h, stored); o.saved = [];
      await o.ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { if (route.request().method() !== 'PATCH') return route.fallback(); o.saved.push(route.request().postData() || ''); return route.fulfill({ status: 204, body: '' }); });
      o.item = async path => { await settle(o.p, 1300); for (const b of o.saved.slice().reverse()) { try { const j = JSON.parse(b); if (!j.draft) continue; return path.split('/').reduce((a, k) => a == null ? a : a[/^\d+$/.test(k) ? +k : k], j.draft.content); } catch (e) { /* not a draft */ } } return null; };
      return o; };
    // What the grid shows: the kinds left, the headings left, the line for no match, the field (and whether it has the focus).
    const grid = (p, sel) => p.evaluate(sel => { const c = document.querySelector(sel), w = c && c.querySelector('.pl-kinds-w'); if (!w) return null; const q = w.querySelector('.pl-kq'), on = e => !!e.getClientRects().length;
      return { keys: [...w.querySelectorAll('.pl-k')].filter(on).map(b => b.dataset.k), names: [...w.querySelectorAll('.pl-k')].filter(on).map(b => b.querySelector('span').textContent.trim()), heads: [...w.querySelectorAll('.pl-kg')].filter(on).map(h => h.textContent.trim()), allHeads: w.querySelectorAll('.pl-kg').length,
        none: !!w.querySelector('.pl-knone') && on(w.querySelector('.pl-knone')), noneText: (w.querySelector('.pl-knone') || {}).textContent || '', field: !!q, value: q ? q.value : null, focus: !!q && document.activeElement === q, ph: q ? q.placeholder : '', h: q ? Math.round(q.getBoundingClientRect().height) : 0, width: Math.round(w.getBoundingClientRect().width) }; }, sel);
    // Anything in the kind field that touches something else or sticks out of the card, and the page wider than the screen.
    const clash = (p, sel) => p.evaluate(sel => { const c = document.querySelector(sel); if (!c) return ['no card']; const cr = c.getBoundingClientRect(), bad = [];
      const els = [...c.querySelectorAll('.pl-kindrow > *, .pl-kq, .pl-knone, .pl-kg, .pl-k, .pl-k span, .lab, input, textarea, button')].filter(e => e.getClientRects().length);
      const r = els.map(e => e.getBoundingClientRect()), nm = e => (e.getAttribute('placeholder') || e.getAttribute('aria-label') || e.textContent || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 28);
      els.forEach((e, i) => { if (r[i].right > cr.right + 0.5 || r[i].left < cr.left - 0.5) bad.push('outside: ' + nm(e)); });
      for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
        const a = r[i], b = r[j]; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) bad.push(`${nm(els[i])} / ${nm(els[j])}`); }
      const w = c.querySelector('.pl-kinds-w'); if (w) for (const s of w.querySelectorAll('.pl-k span')) if (s.getClientRects().length && s.scrollWidth > s.clientWidth + 1) bad.push('cut: ' + s.textContent);
      if (document.documentElement.scrollWidth > innerWidth) bad.push('sideways scroll');
      return bad.slice(0, 4); }, sel);
    const field = sel => sel + ' .pl-kq';
    const typeIn = async (p, sel, text) => { await p.fill(field(sel), ''); await p.type(field(sel), text, { delay: 15 }); await settle(p, 120); };
    const rowTile = (p, i) => p.$$eval('.edz details.cmi > summary', (ss, i) => { const t = ss[i] && ss[i].querySelector('i.pl-ic'); return t ? { html: t.innerHTML, kc: t.style.getPropertyValue('--kc') } : null; }, i);
    for (const [w, h, tag] of [[360, 780, '360 px'], [1280, 860, 'desktop']]) {
      const { ctx, p, errors, item } = await run(w, h), shot = n => join(SHOTS, `${n}-${w === 360 ? '360' : 'desktop'}.png`);
      await p.goto('http://editor.test/#events'); await ready(p); await settle(p, 400);
      await p.click(card(FP) + ' > summary'); await settle(p, 250);
      const tile0 = await rowTile(p, fi);
      await p.click(card(FP) + ' [data-ckinds]'); await settle(p, 250);
      const g0 = await grid(p, card(FP)), c0 = await clash(p, card(FP));
      ok(`event kinds, ${tag}: the eighteen kinds in the hosts' order, human towers last, and the search above them, its field ${g0 && g0.h} px`, !!g0 && cmpSame(g0.keys, ORDER) && cmpSame(g0.names, NAMES) && g0.field && g0.value === '' && g0.ph === 'Search a kind' && g0.h >= 40 && !g0.none, JSON.stringify(g0).slice(0, 300));
      ok(`event kinds, ${tag}: the search has the focus as the grid opens (a mouse and a keyboard here, no touch screen)`, !!g0 && g0.focus);
      ok(`event kinds, ${tag}, grid open and nothing typed: nothing overlaps, no name cut, no sideways scroll`, !c0.length, c0.join('; '));
      await p.locator(card(FP) + ' .f:has(.pl-kindrow)').screenshot({ path: shot('event-kinds'), style: NO_BAR });
      // Typing: the same field, with the focus, in the same card (nothing redrawn), the grid as wide as before
      const before = await p.$(field(card(FP))); await p.$eval(card(FP), c => { c.__kept = 1; });
      await typeIn(p, card(FP), 'concert'); const g1 = await grid(p, card(FP));
      const same = await p.evaluate(([el, sel]) => el === document.querySelector(sel + ' .pl-kq') && document.activeElement === el && document.querySelector(sel).__kept === 1, [before, card(FP)]);
      ok(`event kinds, ${tag}: "concert" leaves Music; the field is the same element, keeps the focus, and the card is not redrawn`, !!g1 && cmpSame(g1.keys, ['music']) && same && g1.width === g0.width, JSON.stringify(g1 && g1.keys));
      await typeIn(p, card(FP), 'CONCÉRT'); const g2 = await grid(p, card(FP));
      await typeIn(p, card(FP), 'Procesión'); const g2b = await grid(p, card(FP));
      ok(`event kinds, ${tag}: case and accents do not matter ("CONCÉRT", "Procesión")`, !!g2 && cmpSame(g2.keys, ['music']) && !!g2b && cmpSame(g2b.keys, ['religious']), JSON.stringify([g2 && g2.keys, g2b && g2b.keys]));
      await typeIn(p, card(FP), 'con'); const g3 = await grid(p, card(FP)), c3 = await clash(p, card(FP));
      ok(`event kinds, ${tag}, filtered by "con" (${g3 && g3.keys.join(', ')}): nothing overlaps, no sideways scroll, the grid keeps its width`, !!g3 && g3.keys.includes('music') && g3.keys.length < 18 && !c3.length && g3.width === g0.width, c3.join('; '));
      await p.locator(card(FP) + ' .f:has(.pl-kindrow)').screenshot({ path: shot('event-kinds-search'), style: NO_BAR });
      await typeIn(p, card(FP), 'xyzzy'); const g4 = await grid(p, card(FP)), c4 = await clash(p, card(FP));
      ok(`event kinds, ${tag}: no match hides every tile and says so in one line, nothing overlapping`, !!g4 && !g4.keys.length && g4.none && g4.noneText.trim() === 'No kind matches. Try another word.' && !c4.length, JSON.stringify(g4).slice(0, 200) + ' ' + c4.join('; '));
      await p.keyboard.press('Escape'); await settle(p, 100); const g5 = await grid(p, card(FP));
      ok(`event kinds, ${tag}: Escape clears the field and the eighteen come back`, !!g5 && g5.value === '' && g5.keys.length === 18 && !g5.none && g5.focus, JSON.stringify(g5 && [g5.value, g5.keys.length]));
      await typeIn(p, card(FP), 'f'); await p.keyboard.press('Enter'); await settle(p, 150); const g6 = await grid(p, card(FP));
      ok(`event kinds, ${tag}: Enter with several kinds left picks none`, !!g6 && g6.keys.length > 1 && g6.value === 'f', JSON.stringify(g6 && g6.keys));
      // Closed with Change and opened again: the words are gone
      await p.click(card(FP) + ' [data-ckinds]'); await settle(p, 150); await p.click(card(FP) + ' [data-ckinds]'); await settle(p, 200); const g7 = await grid(p, card(FP));
      ok(`event kinds, ${tag}: the search is not kept once the grid closes`, !!g7 && g7.value === '' && g7.keys.length === 18, JSON.stringify(g7 && g7.value));
      // Enter with one kind left picks it: a new kind is written and the row's tile changes (sports, in red)
      await typeIn(p, card(FP), w === 360 ? 'marathon' : 'regata'); await p.keyboard.press('Enter'); const e1 = await item(FP), t1 = await rowTile(p, fi);
      ok(`event kinds, ${tag}: Enter with one kind left picks it: type "sports", the grid closes and the row's tile changes to the new icon in red`, !!e1 && e1.type === 'sports' && !(await p.$(card(FP) + ' .pl-k')) && !!t1 && t1.html !== tile0.html && t1.kc.toUpperCase() === '#D52B1E' && /Sports/.test(await p.textContent(card(FP) + ' .pl-kindrow')), `${e1 && e1.type}, ${t1 && t1.kc}`);
      if (w === 360) {
        // A tap on a new kind writes it too (For kids, in red)
        await p.click(card(FP) + ' [data-ckinds]'); await settle(p, 200); await p.click(card(FP) + ' [data-ckind][data-k="kids"]'); const e2 = await item(FP), t2 = await rowTile(p, fi);
        ok('event kinds: a tap on a new kind writes it and the row\'s tile changes (For kids, in wine)', !!e2 && e2.type === 'kids' && !!t2 && t2.html !== t1.html && t2.kc.toUpperCase() === '#8E1B4A', `${e2 && e2.type}, ${t2 && t2.kc}`);
      }
      // Eating places and markets: no search; attractions: a search that hides the headings with nothing left
      await go(p, '#restaurants'); await settle(p, 400); await p.click(card(RP) + ' > summary'); await p.click(card(RP) + ' [data-cchg]'); await p.click(card(RP) + ' [data-ckinds]'); await settle(p, 250);
      const gr = await grid(p, card(RP));
      await go(p, '#markets'); await settle(p, 400); await p.click(card(MP) + ' > summary'); await p.click(card(MP) + ' [data-cchg]'); await p.click(card(MP) + ' [data-ckinds]'); await settle(p, 250);
      const gm = await grid(p, card(MP));
      ok(`kind grids, ${tag}: eating places (12 kinds) and markets (5) have no search`, !!gr && gr.keys.length === 12 && !gr.field && !!gm && gm.keys.length === 5 && !gm.field, JSON.stringify([gr && gr.field, gm && gm.field]));
      await go(p, '#todo'); await settle(p, 400); await p.click(card(TP) + ' > summary'); await p.click(card(TP) + ' [data-cchg]'); await p.click(card(TP) + ' [data-ckinds]'); await settle(p, 250);
      const ga = await grid(p, card(TP)), ca = await clash(p, card(TP));
      await typeIn(p, card(TP), 'plage'); const gb = await grid(p, card(TP)), cb = await clash(p, card(TP));
      ok(`attraction kinds, ${tag}: the search above the 21 kinds; "plage" leaves the beach kinds and hides the other groups' headings`, !!ga && ga.field && ga.keys.length === 21 && ga.heads.length === ga.allHeads && !!gb && cmpSame([...gb.keys].sort(), ['beach', 'beachbar']) && gb.heads.length === 1 && gb.allHeads > 1, JSON.stringify(gb && [gb.keys, gb.heads]));
      ok(`attraction kinds, ${tag}: nothing overlaps or sticks out, empty and filtered`, !ca.length && !cb.length, [...ca, ...cb].join('; '));
      if (w > 360) await p.locator(card(TP) + ' .f:has(.pl-kindrow)').screenshot({ path: join(SHOTS, 'todo-kinds-search-desktop.png'), style: NO_BAR });
      ok(`event kinds, ${tag}: no page errors`, !errors.length, errors.join(' | '));
      await ctx.close(); }
    // The maker in Spanish: the new names in Spanish, "procesión" leaves the religious kind
    { const { ctx, p, errors } = await run(360, 780, { 'porta-lang-v1': 'es' });
      await p.goto('http://editor.test/#events'); await ready(p); await settle(p, 400);
      await p.click(card(FP) + ' > summary'); await p.click(card(FP) + ' [data-ckinds]'); await settle(p, 300);
      const g0 = await grid(p, card(FP)), c0 = await clash(p, card(FP));
      await typeIn(p, card(FP), 'procesión'); const g1 = await grid(p, card(FP));
      await typeIn(p, card(FP), 'cabalgata'); const g2 = await grid(p, card(FP));
      ok('event kinds, the maker in Spanish: the names and the field in Spanish, nothing overlapping; "procesión" leaves "Celebración religiosa"; "cabalgata" the parade and Christmas', !!g0 && g0.names.includes('Celebración religiosa') && g0.names.includes('Para niños') && g0.ph === 'Busca un tipo' && !c0.length && !!g1 && cmpSame(g1.keys, ['religious']) && cmpSame(g1.names, ['Celebración religiosa']) && !!g2 && cmpSame(g2.keys, ['parade', 'christmas']), JSON.stringify([g1 && g1.names, g2 && g2.keys, c0]));
      ok('event kinds (Spanish): no page errors', !errors.length, errors.join(' | '));
      await ctx.close(); }
    // One sheet of the eighteen icons as they are used: 18 px in the maker's 28 px tile (a row), 24 px in its 40 px tile (the
    // grid), and in the guide's row dot with the guide's own rules (engine app.css .dot, .events .mrow .dot svg); new ones marked.
    { const { ctx, p } = await run(1280, 860); await p.goto('http://editor.test/#events'); await ready(p); await settle(p, 300);
      await p.click(card(FP) + ' > summary'); await p.click(card(FP) + ' [data-ckinds]'); await settle(p, 250);   // the maker's own tiles, as its grid draws them
      const sec = readFileSync(join(ROOT, 'engine/src/modules/events/kinds.js'), 'utf8'), GI = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
      const icon = Object.fromEntries([...sec.slice(sec.indexOf('const EVENT_ICON = {')).split('\n};')[0].matchAll(/^\s+([a-z]+): GI\('(.*)'\),?$/gm)].map(m => [m[1], GI(m[2])]));
      const tone = Object.fromEntries([...sec.match(/\nconst EVENT_TONE = \{([^\n]*)\};/)[1].matchAll(/([a-z]+): '([^']+)'/g)].map(m => [m[1], m[2]]));
      const css = readFileSync(join(ROOT, 'engine/src/styles/app.css'), 'utf8'), rule = sel => { const i = css.indexOf('\n' + sel + '{'); return i < 0 ? '' : css.slice(i + 1, css.indexOf('}', i) + 1); };
      const vars = [...css.matchAll(/--(red|blue|yellow|orange|green|ink|tone-[a-z]+):([^;}]+)/g)].map(m => `--${m[1]}:${m[2]}`).join(';');
      const guide = [rule('.dot'), rule('.events .mrow .dot svg')].join('\n');
      ok('icon sheet: the guide\'s own rules for an event\'s dot are found in the engine', /\.dot\{width:\d+px/.test(guide) && /\.events \.mrow \.dot svg\{width:\d+px/.test(guide), guide);
      await p.evaluate(([vars, guide, NEW, icon, tone, sel]) => {
        const kinds = [...document.querySelectorAll(sel + ' .pl-k')].map(b => [b.dataset.k, b.querySelector('span').textContent.trim(), b.querySelector('i.pl-ic').outerHTML]);
        const small = h => h.replace('class="pl-ic"', 'class="pl-ic s"');
        const sec = document.createElement('section'); sec.className = 'sheet-ev';
        const st = document.createElement('style'); st.textContent = `.sheet-ev{position:fixed;inset:0;z-index:999;overflow:auto;background:#fff;padding:24px 28px;font:15px/1.3 system-ui,sans-serif;color:#121212}
          .sheet-ev .gv{${vars}}.sheet-ev h1{font-size:20px;margin:0 0 4px}.sheet-ev p{margin:0 0 18px;color:#4A4A4A;font-size:13.5px}
          .sheet-ev .gr{display:grid;grid-template-columns:repeat(6,1fr);gap:22px 12px}.sheet-ev .c{display:flex;flex-direction:column;align-items:center;gap:8px}
          .sheet-ev .t{display:flex;align-items:center;gap:12px}.sheet-ev .n{font-size:13.5px;font-weight:600;text-align:center}.sheet-ev .n i{display:inline-block;width:7px;height:7px;border-radius:50%;background:#D52B1E;margin-right:5px;vertical-align:2px}
          .sheet-ev .k{font-size:11.5px;color:#6E6A63}.sheet-ev .gv .events{display:contents}${guide.replace(/(^|\n)\./g, '$1.sheet-ev .gv .')}`;
        const cell = ([k, n, t]) => `<div class="c"><div class="t">${small(t)}${t}<span class="gv"><span class="events"><span class="mrow" style="display:contents"><span class="dot" style="--cc:${tone[k]}">${icon[k]}</span></span></span></span></div><div class="n" translate="no">${NEW.includes(k) ? '<i></i>' : ''}${n}</div><div class="k" translate="no">${k}</div></div>`;
        sec.innerHTML = `<h1 translate="no">The eighteen kinds of event</h1><p translate="no">Each: the maker's row tile (18 px in 28 px), the maker's grid tile (24 px in 40 px), the guide's row dot (its own CSS). A red dot: new on 11 Nov 2026.</p><div class="gr">${kinds.map(cell).join('')}</div>`;
        document.body.append(st, sec); }, [vars, guide, [...NEW], icon, tone, card(FP)]);
      await settle(p, 200);
      const box = await p.$eval('.sheet-ev', s => { const g = s.querySelector('.gr').getBoundingClientRect(); return { n: s.querySelectorAll('.c').length, h: Math.ceil(g.bottom + 24), svgs: s.querySelectorAll('.c svg').length }; });
      await p.setViewportSize({ width: 1280, height: Math.max(400, box.h) }); await settle(p, 100);
      await p.screenshot({ path: join(SHOTS, 'event-icons-sheet.png'), clip: { x: 0, y: 0, width: 1280, height: box.h } });
      ok('icon sheet: the eighteen kinds, each drawn three times (event-icons-sheet.png)', box.n === 18 && box.svgs === 54, JSON.stringify(box));
      await ctx.close(); }
  }
}
async function gEditorCards() {
  // The editor never publishes an empty thing (10 Nov 2026). A new place starts blank (no icon, quick filter or marks of the
  // first one). On Publish, what nobody filled in is dropped (a line with no name on a station, a station with nothing in
  // it, a new place left as it came); a place with words but no name stops Publish and says where.
  { const L = x => Object.fromEntries(E.content.site.languages.map(l => [l, x])), c2 = JSON.parse(JSON.stringify(E.content)), T2 = c2.files.transport;
    const real = s => (s.badges || []).filter(b => String(b.t || '').trim()).length, st0 = T2.stations[0], lines0 = real(st0), n0 = T2.stations.length;
    st0.badges = [...(st0.badges || []), { t: '', c: '#1D4FA0' }];
    T2.stations.push({ id: 'train-empty', mode: 'train', name: L(''), lat: 0, lng: 0, km: 0, min: 0, tag: L(''), what: L(''), link: '', badges: [], to: [] });
    const run = async () => { const o = await open(browser, { ...E, draft: { content: c2, theme: E.theme } }, 360, 780); o.saved = [];
      await o.ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { const req = route.request(); if (req.method() !== 'PATCH') return route.fallback(); o.saved.push(req.postData() || ''); return json(route, [{ status: 'published' }]); });
      await o.p.goto('http://editor.test/#todo'); await ready(o.p); await settle(o.p, 300);
      await o.p.$eval('[data-addit="files/todo/items"]', e => e.scrollIntoView({ block: 'center' })); await o.p.click('[data-addit="files/todo/items"]'); await settle(o.p, 1600); return o; };
    const lastDraft = saved => { for (const b of saved.slice().reverse()) { try { const j = JSON.parse(b); if (j.draft && j.draft.content) return j.draft.content; } catch (e) { /* not a save */ } } return null; };
    const published = saved => { for (const b of saved) { try { const j = JSON.parse(b); if (j.content && j.draft === null) return j.content; } catch (e) { /* not JSON */ } } return null; };
    { const { ctx, p, errors, saved } = await run();
      const it = ((((lastDraft(saved) || {}).files || {}).todo || {}).items || []).slice(-1)[0] || {};
      ok('editor: a new place in Attractions starts blank (no icon, quick filter or marks of the first place)', /^custom-/.test(it.id || '') && !('icon' in it) && !('group' in it) && !('tone' in it) && !(it.tags || []).length, JSON.stringify(it).slice(0, 160));
      await go(p, '#publish'); await p.click('.card [data-cpublish]'); await settle(p, 1500);
      const pub = published(saved), T = ((pub || {}).files || {}).transport || {}, s0 = (T.stations || []).find(x => x.id === st0.id) || {};
      ok('editor, Publish: an empty line on a station, an empty station and a new place left untouched are not sent', !!pub && !(T.stations || []).some(x => x.id === 'train-empty') && (T.stations || []).length <= n0 && real(s0) === lines0 && (s0.badges || []).length === lines0 && !(((pub.files || {}).todo || {}).items || []).some(x => /^custom-/.test(x.id || '')), pub ? `${(T.stations || []).length} stations, ${(s0.badges || []).length} lines` : 'nothing published');
      ok('editor, Publish: afterwards nothing shows as waiting (the draft lost them too)', !(await p.$('[data-cdiscard]')) && !(await p.$('.card [data-cpublish]')));
      ok('editor, Publish (empty entries): no page errors', !errors.length, errors.join(' | '));
      await ctx.close(); }
    { const { ctx, p, errors, saved } = await run();
      const box = '[data-p^="files/todo/items/"][data-p$="/description"]', all = await p.$$(box);
      if (all.length) { await all[all.length - 1].fill('A walk we love, but we forgot its name.'); await settle(p, 1500); }
      await go(p, '#publish'); await p.click('.card [data-cpublish]'); await settle(p, 400);
      const said = await p.textContent('#toast').catch(() => ''), sum = await p.$$eval('.sum a[href="#todo"]', as => as.map(a => a.textContent.replace(/\s+/g, ' ').trim())).catch(() => []);
      await settle(p, 1200);
      ok('editor, Publish: a place with a description but no name stops it, and says where', !published(saved) && /Not published: 1 entry in Attractions has no name\. Name it or delete it\./.test(said || ''), said);
      ok('editor, Publish: the page lists it with a link to Attractions', sum.some(t => /Attractions/.test(t) && /1 entry with no name/.test(t)), sum.join(' | '));
      const rail = await p.$$eval('.rail p.sg, .rail a.si .st', els => els.map(e => (e.matches('.sg') ? '#' : '') + e.textContent.trim())).catch(() => []), ni = rail.indexOf('#Needs you'), nx = rail.findIndex((x, i) => i > ni && x[0] === '#');
      ok('editor, Publish: Attractions is under "Needs you" while the place has no name', ni >= 0 && rail.slice(ni, nx < 0 ? undefined : nx).includes('Attractions'), rail.slice(0, 6).join(' > '));
      await p.screenshot({ path: join(SHOTS, 'editor-publish-noname-360.png'), fullPage: true });
      ok('editor, Publish (no name): no page errors', !errors.length, errors.join(' | '));
      await ctx.close(); } }
  // A guide whose host kept no place: Attractions is empty, the research waits there as cards, and the first one kept makes the section live.
  { const files = { ...E.content.files, todo: { ...E.content.files.todo, items: [] }, sections: { ...E.content.files.sections, sections: E.content.files.sections.sections.map(x => x.id === 'todo' ? { ...x, status: 'soon' } : x) } };
    // A host back in the editor, not just after a build: a guide the maker built in the last 14 days (answers._sentAt) opens
    // on the ready screen instead (runtime.js readyLanding, checked in build-ready), so its build time is left out here.
    const { _sentAt, ...notJustBuilt } = E.answers || {};
    const { ctx, p, errors } = await open(browser, { ...E, answers: notJustBuilt, draft: null, content: { ...E.content, files } }, 360, 780); const saved = [];
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => json(r, [{ id: 'job-cards', status: 'done', message: '1 things to do found', created_at: new Date().toISOString(), result: { items: [{ id: 'cards-castle', name: { en: 'Cards Castle', es: 'Castillo Cartas' }, type: { en: 'Castle' }, town: 'Testville', lat: A0.lat, lng: A0.lng, km_from_house: 3, description: { en: 'A castle for the test.' }, _google: 'On Google' }] } }]));
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { if (route.request().method() !== 'PATCH') return route.fallback(); saved.push(route.request().postData() || ''); return route.fulfill({ status: 204, body: '' }); });
    await p.goto('http://editor.test/?step=todo'); await ready(p); await p.waitForSelector('.cm-fcard', { timeout: 6000 }).catch(() => {});
    ok('editor: the finished screen\'s link opens Attractions, where the places the research found wait as cards', (await p.evaluate(() => location.hash)) === '#todo' && (await p.textContent('.cm-fcard h3').catch(() => '')) === 'Cards Castle', await p.evaluate(() => location.hash));
    await p.screenshot({ path: join(SHOTS, 'cards-editor-360.png') });
    await p.click('[data-cfadd]'); await settle(p, 2600);
    const after = saved.join(' ');
    ok('editor: a card kept goes in the guide and makes the section live, as a draft', /Cards Castle/.test(after) && /"id":"todo"[^}]*"status":"live"/.test(after), after.slice(0, 120));
    ok('editor, cards: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}
async function gFindClosed() {
  // The editor's Find more cards ask Google live whether a suggestion is closed (?open=, 12 Nov 2026): permanently closed
  // cannot be added (the button answers with a toast), temporarily closed only shows its line, an open one is unchanged, and
  // a failed ask (no key) lets Add through. Older results' notes are never shown, and their "check" never goes in.
  const ED_CL = [{ id: 'ed-perm', gid: 'g-ed-perm', name: { en: 'Molino Ribera' }, type: { en: 'Mill' }, town: 'Testville', lat: A0.lat + 0.03, lng: A0.lng, km_from_house: 3, description: { en: 'An old mill by the river.' }, _google: 'On Google' },
    { id: 'ed-temp', gid: 'g-ed-temp', name: { en: 'Kiosko Playa' }, type: { en: 'Beach' }, town: 'Testville', lat: A0.lat + 0.06, lng: A0.lng, km_from_house: 4, description: { en: 'A cove with a summer kiosk.' }, flags: ['check'], _google: 'Temporarily closed on Google (off-season?)', checked: '2026-10-01' },
    { id: 'ed-open', gid: 'g-ed-open', name: { en: 'Torre Mirador' }, type: { en: 'Tower' }, town: 'Othertown', lat: A0.lat - 0.03, lng: A0.lng, km_from_house: 6, description: { en: 'A watchtower with a view.' }, _google: 'On Google', checked: '2026-10-01' },
    { id: 'ed-fail', gid: 'g-ed-fail', name: { en: 'Ermita Colina' }, type: { en: 'Chapel' }, town: 'Othertown', lat: A0.lat - 0.06, lng: A0.lng, km_from_house: 7, description: { en: 'A chapel on a hill.' } },
    { id: 'ed-none', name: { en: 'Rincon Escondido' }, type: { en: 'Beach' }, town: 'Othertown', lat: A0.lat - 0.09, lng: A0.lng, km_from_house: 8, description: { en: 'A cove only locals know.' }, _google: 'Not found on Google: the web source is the only proof' }];
  const edFind = async (w, h, lang, list, ms = {}) => {
    const files = { ...E.content.files, todo: { ...E.content.files.todo, items: [] }, sections: { ...E.content.files.sections, sections: E.content.files.sections.sections.map(x => x.id === 'todo' ? { ...x, status: 'soon' } : x) } };
    // Not just after a build (answers._sentAt left out), as in gEditorCards: the editor's Find more, not the ready screen.
    const { _sentAt, ...notJustBuilt } = E.answers || {};
    const o = await open(browser, { ...E, answers: notJustBuilt, draft: null, content: { ...E.content, files } }, w, h); o.saved = []; o.asked = [];
    await o.ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => json(r, [{ id: 'job-closed-' + w + lang + list.length, status: 'done', message: list.length + ' things to do found', created_at: new Date().toISOString(), result: { items: list } }]));
    await o.ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { if (route.request().method() !== 'PATCH') return route.fallback(); o.saved.push(route.request().postData() || ''); return route.fulfill({ status: 204, body: '' }); });
    await o.ctx.route(u => u.pathname === '/api/places', r => new URL(r.request().url()).searchParams.get('open') ? openAnswer(r, o.asked, ms) : json(r, { ok: false }));
    await o.p.goto(`http://editor.test/?${lang === 'en' ? '' : 'lang=' + lang + '&'}step=todo`); await ready(o.p); await o.p.waitForSelector('.cm-fcard', { timeout: 8000 }).catch(() => {});
    return o; };
  const savedItem = (saved, id) => { for (const b of saved.slice().reverse()) { try { const j = JSON.parse(b), c = (j.draft || {}).content || j.content || {}, it = (((c.files || {}).todo || {}).items || []).find(x => x.id === id); if (it) return it; } catch (e) { /* not a save */ } } return null; };
  const edShot = async (p, name) => { await p.locator('.cm-find').scrollIntoViewIfNeeded().catch(() => {}); await p.evaluate(() => { const c = document.querySelector('.cm-find'); if (c) window.scrollBy(0, c.getBoundingClientRect().top - 90); }); await settle(p, 150); await p.screenshot({ path: join(SHOTS, name) }); };
  for (const [w, h, lang] of [[360, 780, 'en'], [1280, 860, 'en'], [360, 780, 'fr']]) {
    const tag = `${w} px${lang === 'en' ? '' : ' in French'}`, { ctx, p, errors, saved, asked } = await edFind(w, h, lang, ED_CL);
    await p.waitForSelector('.cm-fcard .cm-fclosed', { timeout: 6000 }).catch(() => {}); await settle(p, 200);
    const c1 = await cardClear(p, '.cm-fcard');
    ok(`editor, closed, ${tag}: a permanently closed suggestion says so with "Google Maps" beside it and what to do; Add looks unavailable, Not for us is the main button; no old note; nothing touches`,
      !!(await p.$('.cm-fcard .cm-fclosed.permanent a[translate="no"]:has-text("Google Maps")')) && !!(await p.$('.cm-fcard [data-cfadd][aria-disabled="true"]')) && !!(await p.$('.cm-fcard [data-cfskip].primary')) && !/On Google/.test(await p.textContent('.cm-fcard')) && !c1
      && (lang !== 'en' || /Permanently closed · Google Maps/.test((await p.textContent('.cm-fcard .cm-fclosed')).replace(/\s+/g, ' ')) && /It cannot be added\. If you know it is open, add it yourself by its name\./.test(await p.textContent('.cm-fcard'))), c1);
    await edShot(p, `closed-editor-permanent-${lang === 'en' ? '' : lang + '-'}${w}.png`);
    if (lang === 'en') {
      const tappable = await p.$eval('[data-cfadd]', b => getComputedStyle(b).pointerEvents !== 'none').catch(() => false);
      await p.click('[data-cfadd]', { force: true }); await settle(p, 2600);
      ok(`editor, closed, ${tag}: Add on it adds nothing, says why, and the card stays`, tappable && (await p.textContent('#toast').catch(() => '')) === OPEN_NO && !saved.join('').includes('ed-perm') && /Suggestion 1 of 5/.test(await p.textContent('.cm-fcard')), await p.textContent('#toast').catch(() => ''));
    }
    await p.click('[data-cfskip]'); await p.waitForSelector('.cm-fcard .cm-fclosed.temporary', { timeout: 5000 }).catch(() => {}); await settle(p, 200);
    const c2 = await cardClear(p, '.cm-fcard');
    ok(`editor, closed, ${tag}: Not for us works, and a temporarily closed suggestion shows only its line (no old note), Add as usual; nothing touches`,
      !!(await p.$('.cm-fcard .cm-fclosed.temporary a:has-text("Google Maps")')) && !(await p.$('.cm-fcard [data-cfadd][aria-disabled]')) && !!(await p.$('.cm-fcard [data-cfadd].primary')) && !/off-season|closed on Google/.test(await p.textContent('.cm-fcard')) && !c2
      && (lang !== 'en' || /Temporarily closed · Google Maps/.test((await p.textContent('.cm-fcard .cm-fclosed')).replace(/\s+/g, ' ')) && /Suggestion 2 of 5/.test(await p.textContent('.cm-fcard'))), c2);
    await edShot(p, `closed-editor-temporary-${lang === 'en' ? '' : lang + '-'}${w}.png`);
    if (lang === 'en') {
      await p.click('[data-cfadd]'); await p.waitForSelector('.cm-fcard h3:has-text("Torre Mirador")', { timeout: 6000 }).catch(() => {}); await settle(p, 2600);
      const t = savedItem(saved, 'ed-temp');
      ok(`editor, closed, ${tag}: the temporarily closed suggestion goes in with no "check" of ours, no note and no date`, !!t && !(t.flags || []).includes('check') && !('_google' in t) && !('checked' in t) && t.gid === 'g-ed-temp', JSON.stringify(t));
      const c3 = await cardClear(p, '.cm-fcard');
      ok(`editor, closed, ${tag}: an open suggestion has no line and no old "On Google" note, as before`, !(await p.$('.cm-fcard .cm-fclosed')) && !/On Google/.test(await p.textContent('.cm-fcard')) && !!(await p.$('.cm-fcard [data-cfadd].primary')) && !c3, c3);
      await edShot(p, `closed-editor-open-${w}.png`);
      await p.click('[data-cfadd]'); await p.waitForSelector('.cm-fcard h3:has-text("Ermita Colina")', { timeout: 6000 }).catch(() => {}); await settle(p, 400);
      ok(`editor, closed, ${tag}: a suggestion whose ask failed (no key) shows no line`, !(await p.$('.cm-fcard .cm-fclosed')) && !(await p.$('.cm-fcard [data-cfadd][aria-disabled]')));
      await p.click('[data-cfadd]'); await p.waitForSelector('.cm-fcard h3:has-text("Rincon Escondido")', { timeout: 8000 }).catch(() => {}); await settle(p, 2600);
      ok(`editor, closed, ${tag}: and Add lets it through (asked once more, then added)`, !!savedItem(saved, 'ed-fail') && count(asked, 'g-ed-fail') === 2, asked.join());
      ok(`editor, closed, ${tag}: a suggestion with no Google id keeps its "Not found on Google" note and asks nothing`, /Not found on Google: the web source is the only proof/.test(await p.textContent('.cm-fcard')) && !(await p.$('.cm-fcard .cm-fclosed')));
      ok(`editor, closed, ${tag}: each id asked once (the failed one again at Add), nothing of the answers kept on this device or in a save`, ['g-ed-perm', 'g-ed-temp', 'g-ed-open'].every(x => count(asked, x) === 1)
        && !/"closed":"(permanent|temporary)"|Permanently closed|Temporarily closed/.test(saved.join('') + await p.evaluate(() => JSON.stringify({ ...localStorage }))), asked.join());
    }
    ok(`editor, closed, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  // Add tapped before Google answered: the button is busy (no second add), then refused when Google says permanently closed;
  // and when Google does not answer within 4 seconds, the suggestion goes in.
  { const SLOW = [{ ...ED_CL[0], id: 'ed-slow', gid: 'g-ed-perm' }, { ...ED_CL[2], id: 'ed-hang', gid: 'g-ed-hang' }];
    // Google's answer for the first card waits until the check lets it go (it used to come 2 s after the card showed, which
    // under load could be before the tap); the second's never comes while the page is open.
    let answer; const held = new Promise(r => { answer = r; });
    const { ctx, p, errors, saved, asked } = await edFind(360, 780, 'en', SLOW, { 'g-ed-perm': held, 'g-ed-hang': 20000 });
    await until(() => asked.includes('g-ed-perm'), 5000);
    await p.click('[data-cfadd]'); const busy = await p.getAttribute('[data-cfadd]', 'aria-busy').catch(() => null);
    await p.click('[data-cfadd]', { force: true, timeout: 500 }).catch(() => {});   // a second tap while it is busy
    answer();
    await p.waitForSelector('.cm-fcard .cm-fclosed.permanent', { timeout: 5000 }).catch(() => {}); await settle(p, 400, { net: false });   // the next card's ask may be open already
    ok('editor, closed: Add tapped before Google answered shows it is busy, then refuses a permanently closed one, added nothing', busy === 'true' && (await p.textContent('#toast').catch(() => '')) === OPEN_NO && !saved.join('').includes('ed-slow'), `${busy} | ${await p.textContent('#toast').catch(() => '')}`);
    await p.click('[data-cfskip]'); await p.waitForSelector('.cm-fcard h3:has-text("Torre Mirador")', { timeout: 5000 }).catch(() => {});
    const t0 = Date.now(); await p.click('[data-cfadd]');
    await p.waitForFunction(() => !document.querySelector('[data-cfadd="ed-hang"]'), null, { timeout: 9000 }).catch(() => {}); const took = Date.now() - t0;
    const items = () => { for (const x of saved.slice().reverse()) { try { const c = (JSON.parse(x).draft || {}).content; if (c) return ((c.files || {}).todo || {}).items || []; } catch (e) { /* not a save */ } } return []; };
    await until(() => items().some(x => x.id === 'ed-hang'), 6000); await settle(p, 2600, { net: false });   // its ask to Google is still open, on purpose
    const last = items();
    ok('editor, closed: Google not answering within 4 seconds lets Add through, once', took >= 3500 && took < 8000 && last.filter(x => x.id === 'ed-hang').length === 1, `${took} ms, ${last.map(x => x.id).join()}`);
    ok('editor, closed (slow Google): no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}
async function gHeldMarkets() {
  // The markets the build held back (13 Nov 2026, editor.js cmHeld): the guide's markets file names a find-markets job with
  // result.held; when the maker opens on the guide (the ready screen, the editor) it asks Google about each one by itself
  // and, in one write, puts into the live guide (and the draft, when there is one) all but the permanently closed ones, with
  // heldDone set. Nothing of Google's answer is kept; the closed one is named to the host with "Google Maps"; a second load
  // asks nothing; Find more never shows the held ones.
  const JID = 'job-held-1', mk0 = E.content.files.markets || { markets: [] }, first = (mk0.markets || [])[0];
  const HM = (id, gid, name, km) => ({ id, gid, name_local: name, name: { en: name }, description: { en: 'A weekly market in the square, with fruit, cheese and bread from nearby farms.' }, category: 'street', lat: A0.lat + km / 111, lng: A0.lng, km_from_house: km, schedule: [{ days: ['sat'], open: '08:00', close: '14:00' }] });
  const ITEMS = [HM('hm-perm', 'g-hm-perm', 'Mercat del Molí Vell', 3), HM('hm-temp', 'g-hm-temp', 'Mercat de la Platja', 4), HM('hm-fail', 'g-hm-fail', 'Mercat de Sant Pere', 5),
    HM('hm-open', 'g-hm-open', 'Mercat de la Plaça Nova', 6), ...(first ? [{ ...structuredClone(first), id: 'hm-dup', gid: 'g-hm-dup' }] : [])];
  const SLOW = HM('hm-slow', 'g-hm-slow', 'Fira de Can Riera', 7);
  const ANS = { 'g-hm-perm': { ok: true, closed: 'permanent' }, 'g-hm-temp': { ok: true, closed: 'temporary' }, 'g-hm-fail': { ok: false, message: 'Places are not set up yet.' }, 'g-hm-open': { ok: true, closed: null }, 'g-hm-dup': { ok: true, closed: null } };
  const FIND = { id: 'job-find-m', status: 'done', message: '1 markets found', created_at: now, result: { kind: 'find-markets', items: [HM('fm-new', 'g-fm-new', 'Mercat Nou de Prova', 8)] } };
  // The guide as the database holds it (G, changed by the write the maker makes), its held job, Google's stand-in.
  const ctxOf = async (w, h, lang, o = {}) => {
    // o.inGuide: a job of a build since 22 Nov 2026, whose markets are in the guide already (result.inGuide); o.allOpen: Google calls none closed.
    const content = structuredClone(E.content), items = (o.slow ? [...ITEMS, SLOW] : ITEMS).filter(i => !o.inGuide || i.id !== 'hm-dup'); if (!o.none) content.files.markets = { ...content.files.markets, held: JID };
    if (o.inGuide) content.files.markets.markets = [...(content.files.markets.markets || []), ...structuredClone(items)];
    const G = { ...E, status: 'published', finished_at: now, answers: { ...E.answers, slug: E.slug, _sentAt: now }, content, draft: null };
    if (o.draft) { const d = structuredClone(content); d.site.name = E.content.site.name + ' (draft)'; G.draft = { content: d, theme: E.theme, savedAt: now }; }
    const x = await open(browser, G, w, h, { 'porta-lang-v1': lang }); Object.assign(x, { G, asked: [], patches: [], jobsAsked: [], down: !!o.down });
    await x.ctx.route(u => u.pathname.startsWith('/rest/v1/guide_jobs'), r => { const q = decodeURIComponent(new URL(r.request().url()).search); x.jobsAsked.push(r.request().method() + ' ' + q);
      if (r.request().method() !== 'GET') return json(r, []);
      if (q.includes('id=eq.' + JID)) return json(r, [{ id: JID, result: { kind: 'find-markets', held: true, ...(o.inGuide ? { inGuide: true } : {}), items, categories: ['street'] } }]);
      if (/kind=eq\.find-markets/.test(q)) return json(r, [{ id: JID, status: 'done', message: 'held', created_at: now, result: { kind: 'find-markets', held: true, ...(o.inGuide ? { inGuide: true } : {}), items } }, FIND]);   // the held job is the latest of its kind, the host's own search behind it
      return json(r, []); });
    await x.ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), r => { const req = r.request(); if (req.method() !== 'PATCH') return r.fallback();
      const q = decodeURIComponent(new URL(req.url()).search), b = JSON.parse(req.postData() || '{}'); x.patches.push({ q, b });
      if (!('content' in b)) { if ('draft' in b) G.draft = b.draft; return r.fulfill({ status: 204, body: '' }); }
      if (x.down) return r.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"down"}' });
      const m = (G.content.files || {}).markets || {};   // the database's filter: this job, not handled yet
      if (q.includes(`content->files->markets->>held=eq.${JID}`) && q.includes('content->files->markets->>heldDone=is.null') && m.held === JID && !m.heldDone) { G.content = b.content; if ('draft' in b) G.draft = b.draft; return json(r, [{ id: G.id }]); }
      return json(r, []); });
    await x.ctx.route(u => u.pathname === '/api/places', r => { const id = new URL(r.request().url()).searchParams.get('open'); if (!id) return json(r, { ok: false }); x.asked.push(id);
      if (id === 'g-hm-slow') return setTimeout(() => json(r, { ok: true, closed: 'permanent' }).catch(() => {}), 20000);   // Google never answers in time: it goes in
      if (o.allOpen && id === 'g-hm-perm') return json(r, { ok: true, closed: null });
      return json(r, ANS[id] || { ok: false }); });
    return x; };
  const writes = x => x.patches.filter(z => 'content' in z.b);
  const ids = c => (((c || {}).files || {}).markets || {}).markets?.map(m => m.id) || [];
  // The lines: they touch nothing, no word is cut or broken across two lines, the page is not wider than the screen.
  const linesClear = (p, sel) => p.evaluate(sel => {
    const box = document.querySelector(sel); if (!box) return ['no ' + sel];
    const out = [], blocks = [...box.parentElement.children].filter(e => e.getClientRects().length).map(e => [e, e.getBoundingClientRect()]);
    const hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1;
    for (const [i, [e, r]] of blocks.entries()) for (const [f, q] of blocks.slice(i + 1)) if (hit(r, q)) out.push(`overlap: ${e.id || e.className || e.tagName} / ${f.id || f.className || f.tagName}`);
    for (const e of box.querySelectorAll('p, span, button')) if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push('cut: ' + e.textContent.trim().slice(0, 30));
    const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) for (const m of n.data.matchAll(/[^\s\-\u2010]+/g)) { const g = document.createRange(); g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length);
      const lines = new Set([...g.getClientRects()].filter(r => r.width > 0).map(r => Math.round(r.top))); if (lines.size > 1) out.push('broken word: ' + m[0]); }
    if (document.documentElement.scrollWidth > innerWidth) out.push('sideways scroll');
    return out; }, sel);
  const NAMES = ITEMS.concat(SLOW).map(i => i.name_local).filter(n => n !== (first || {}).name_local);
  // ---- The ready screen, right after the build: the lines under the title, one write, the closed one named ----
  for (const [w, h, lang] of [[1280, 860, 'en'], [360, 780, 'en'], [1280, 860, 'fr'], [360, 780, 'fr']]) {
    const tag = `held markets, ready screen, ${w} px, ${lang}`, slow = w === 1280 && lang === 'en', x = await ctxOf(w, h, lang, { slow }), { ctx, p, errors } = x;
    await p.goto(`http://editor.test/${lang === 'en' ? '' : '?lang=' + lang}#building`); await p.waitForSelector('#bstate h1', { timeout: 15000 }).catch(() => {});
    if (slow) { await p.waitForSelector('#bheld .hd-n', { timeout: 6000 }).catch(() => {});   // Google takes its time: the wait is said, the guide can be opened meanwhile
      ok(`${tag}: while Google is asked (past 600 ms), a quiet "Adding your markets…", and "Open my guide" is already there, nothing written yet`, (await textNow(p, '#bheld')) === 'Adding your markets…' && /Open my guide/.test(await textNow(p, '#bstate .go-next')) && !writes(x).length, await textNow(p, '#bheld')); }
    await p.waitForSelector('#bheld .hd-g', { timeout: slow ? 12000 : 8000 }).catch(() => {}); await settle(p, 400, { net: false });
    const wr = writes(x), c = wr[0] && wr[0].b.content, got = ids(c), lines = await p.textContent('#bheld').catch(() => '');
    const want = ['hm-temp', 'hm-fail', 'hm-open', ...(slow ? ['hm-slow'] : [])];
    ok(`${tag}: the open, temporarily closed and failing ones${slow ? ' and the one Google did not answer in time' : ''} go into the live guide with the marker, in one write; the guide stays published, no draft`,
      wr.length === 1 && want.every(id => got.includes(id)) && c.files.markets.heldDone === JID && c.files.markets.held === JID && !('status' in wr[0].b) && wr[0].b.draft === null
      && wr[0].q.includes(`content->files->markets->>held=eq.${JID}`) && wr[0].q.includes('heldDone=is.null'), `${wr.length} write(s): ${got.filter(i => i.startsWith('hm-')).join()}`);
    ok(`${tag}: the permanently closed one is in no write, nor one the guide already had (by name)`, !x.patches.some(z => JSON.stringify(z.b).includes('hm-perm')) && !got.includes('hm-dup') && (!first || got.filter(i => i === first.id).length === 1), got.filter(i => i.startsWith('hm-')).join());
    ok(`${tag}: nothing of Google's answer is kept (no write, no job, nothing on this device)`, !/permanent|temporary|"closed"/.test(JSON.stringify(x.patches.map(z => z.b)) + await p.evaluate(() => JSON.stringify({ ...localStorage })))
      && !x.jobsAsked.some(j => !j.startsWith('GET')), x.jobsAsked.filter(j => !j.startsWith('GET')).join());
    const n = want.length;
    ok(`${tag}: "${n} markets added to your guide." and the closed one named, with "Google Maps" beside Google's word, and what to do`, lang === 'en'
      ? lines.includes(`${n} markets added to your guide.`) && lines.includes('Left out: Mercat del Molí Vell. It is permanently closed on Google\u00a0Maps.') && lines.includes('If you know it still runs, add it by its name in Local markets.')
      : lines.includes(`${n} marchés ajoutés à votre guide.`) && lines.includes('Non ajouté : Mercat del Molí Vell. Il est fermé définitivement selon Google\u00a0Maps.') && /Marchés\.$/.test(lines.trim()), lines);
    ok(`${tag}: "Open my guide" is there, never waiting`, /Open my guide|Ouvrir/.test(await textNow(p, '#bstate .go-next')), await textNow(p, '#bstate .go-next', 'none'));
    if (slow) ok(`${tag}: Google not answering in time holds nothing back (it went in long before its answer), each id asked once`, ['g-hm-perm', 'g-hm-temp', 'g-hm-fail', 'g-hm-open', 'g-hm-slow'].every(i => count(x.asked, i) === 1), x.asked.join());
    const clear = [...await heroClear(p), ...await linesClear(p, '#bheld')];
    ok(`${tag}: the lines touch nothing (the doorway included), no word cut or broken, no sideways scroll, no page errors`, !clear.length && (await wide(p)) <= 0 && !errors.length, [...clear, ...errors].join(' | '));
    await p.screenshot({ path: join(SHOTS, `held-ready-${lang}-${w}.png`), fullPage: true });
    if (w === 360 && lang === 'en') {   // the same guide again: the marker is set, so nothing is asked, written or said
      const asked = x.asked.length, pn = x.patches.length;
      await p.goto('http://editor.test/#building'); await p.waitForSelector('#bstate .go-next', { timeout: 15000 }).catch(() => {}); await settle(p, 1200);
      ok('held markets, a second load with the marker set: nothing asked, nothing written, nothing said', x.asked.length === asked && x.patches.length === pn && !(await textNow(p, '#bheld')).trim() && !(await p.$('#cmHeld')), `${x.asked.length - asked} asked, ${x.patches.length - pn} written`);
    }
    await ctx.close(); }
  // ---- The editor, when the host comes back later with unpublished changes: the toast, the note on Local markets, the draft ----
  for (const [w, h] of [[1280, 860], [360, 780]]) {
    const tag = `held markets, editor with a draft, ${w} px`, x = await ctxOf(w, h, 'en', { draft: true }), { ctx, p, errors } = x;
    await p.goto('http://editor.test/?step=markets'); await ready(p); await p.waitForSelector('#cmHeld', { timeout: 8000 }).catch(() => {}); await settle(p, 400);
    const toastAt = await textNow(p, '#toast'), wr = writes(x), b = wr[0] && wr[0].b;
    ok(`${tag}: one write; the live guide gets the markets and the marker, not the host's other unpublished change; the draft keeps it and gets the markets too; no status`,
      wr.length === 1 && b.content.site.name === E.content.site.name && ids(b.content).includes('hm-open') && b.content.files.markets.heldDone === JID
      && b.draft && b.draft.content.site.name === E.content.site.name + ' (draft)' && ids(b.draft.content).includes('hm-open') && b.draft.content.files.markets.heldDone === JID && !ids(b.draft.content).includes('hm-perm') && !('status' in b), wr.length + ' write(s)');
    ok(`${tag}: a toast says it, and the note at the top of Local markets names the closed one with "Google Maps"`, toastAt === '3 markets added to your guide.'
      && /3 markets added to your guide\./.test(await textNow(p, '#cmHeld')) && /Left out: Mercat del Molí Vell\. It is permanently closed on Google Maps\. If you know it still runs, add it by its name below\./.test((await textNow(p, '#cmHeld')).replace(/\s+/g, ' '))
      && await p.$eval('#cmHeld', e => e.parentElement.firstElementChild === e).catch(() => false), toastAt);
    ok(`${tag}: the added markets are in the step's list, the closed one is not`, await p.evaluate(() => { const t = [...document.querySelectorAll('.cm-list .cmi > summary')].map(e => e.textContent).join('|');
      return ['Mercat de la Platja', 'Mercat de Sant Pere', 'Mercat de la Plaça Nova'].every(n => t.includes(n)) && !t.includes('Mercat del Molí Vell'); }));
    const fq = x.jobsAsked.find(j => /kind=eq\.find-markets/.test(j)) || '', card = await textNow(p, '.cm-find');
    ok(`${tag}: Find more never lists the held markets as suggestions (it passes over the held job and shows the host's own search)`, /limit=5/.test(fq) && /Mercat Nou de Prova/.test(card) && !NAMES.some(n => card.includes(n)), card.slice(0, 80));
    const clear = await linesClear(p, '#cmHeld');
    ok(`${tag}: the note touches nothing, no word cut or broken, no sideways scroll, no page errors`, !clear.length && !errors.length, [...clear, ...errors].join(' | '));
    await p.evaluate(() => { const e = document.getElementById('cmHeld'); if (e) window.scrollBy(0, e.getBoundingClientRect().top - 110); }); await settle(p, 150);
    await p.screenshot({ path: join(SHOTS, `held-editor-en-${w}.png`) });
    await ctx.close(); }
  // ---- The write fails: nothing marked, a quiet line with Try again; it works the second time ----
  { const x = await ctxOf(360, 780, 'en', { down: true }), { ctx, p, errors } = x;
    await p.goto('http://editor.test/#building'); await p.waitForSelector('#bheld [data-heldretry]', { timeout: 10000 }).catch(() => {}); await settle(p, 300);
    const said = await textNow(p, '#bheld'), marked = !!x.G.content.files.markets.heldDone;
    await p.screenshot({ path: join(SHOTS, 'held-ready-failed-360.png'), fullPage: true });
    x.down = false; await p.click('[data-heldretry]').catch(() => {}); await p.waitForSelector('#bheld .hd-g', { timeout: 8000 }).catch(() => {}); await settle(p, 300);
    ok('held markets, the write fails: nothing marked, "not in your guide yet" with Try again; Try again writes them, Google not asked twice', /Your markets are not in your guide yet\.\s*Try again/.test(said) && !marked
      && x.G.content.files.markets.heldDone === JID && ids(x.G.content).includes('hm-open') && count(x.asked, 'g-hm-perm') === 1 && !errors.length, `${said} | ${x.asked.join()}`);
    const clear = [...await heroClear(p), ...await linesClear(p, '#bheld')]; ok('held markets, after Try again: the lines touch nothing, no sideways scroll', !clear.length, clear.join(' | '));
    await ctx.close(); }
  // ---- Since 22 Nov 2026 the build leaves the markets in the guide (result.inGuide): the maker only takes a closed one out ----
  const once = (c, id) => ids(c).filter(i => i === id).length === 1, STAY = ['hm-temp', 'hm-fail', 'hm-open'];
  for (const [w, h, lang] of [[1280, 860, 'en'], [360, 780, 'en'], [360, 780, 'fr']]) {
    const tag = `markets in the guide from the build, ready screen, ${w} px, ${lang}`, slow = w === 1280, x = await ctxOf(w, h, lang, { inGuide: true, slow }), { ctx, p, errors } = x;
    await p.goto(`http://editor.test/${lang === 'en' ? '' : '?lang=' + lang}#building`); await p.waitForSelector('#bstate h1', { timeout: 15000 }).catch(() => {});
    if (slow) { await settle(p, 1500, { net: false });   // Google takes its time: nothing is said meanwhile, the markets are in the guide
      ok(`${tag}: while Google is asked nothing is said (no "Adding your markets…"), "Open my guide" is there, nothing written yet`, !(await textNow(p, '#bheld')).trim() && /Open my guide/.test(await textNow(p, '#bstate .go-next')) && !writes(x).length, await textNow(p, '#bheld')); }
    await p.waitForSelector('#bheld .hd-g', { timeout: slow ? 12000 : 8000 }).catch(() => {}); await settle(p, 400, { net: false });
    const wr = writes(x), c = wr[0] && wr[0].b.content, lines = await p.textContent('#bheld').catch(() => '');
    ok(`${tag}: one write takes the permanently closed market out of the live guide and sets the marker; every other market stays, once${slow ? ', the one Google did not answer in time too' : ''}; the guide stays published, no draft`,
      wr.length === 1 && c && !ids(c).includes('hm-perm') && [...STAY, ...(slow ? ['hm-slow'] : [])].every(id => once(c, id)) && ids(c).length === ids(x.G.content).length && c.files.markets.heldDone === JID && c.files.markets.held === JID
      && (mk0.markets || []).every(m => once(c, m.id)) && !('status' in wr[0].b) && wr[0].b.draft === null && wr[0].q.includes(`content->files->markets->>held=eq.${JID}`) && wr[0].q.includes('heldDone=is.null'), `${wr.length} write(s): ${c ? ids(c).filter(i => i.startsWith('hm-')).join() : ''}`);
    ok(`${tag}: nothing of Google's answer is kept (no write, no job, nothing on this device)`, !/permanent|temporary|"closed"/.test(JSON.stringify(x.patches.map(z => z.b)) + await p.evaluate(() => JSON.stringify({ ...localStorage })))
      && !x.jobsAsked.some(j => !j.startsWith('GET')), x.jobsAsked.filter(j => !j.startsWith('GET')).join());
    ok(`${tag}: no "added" line; the closed one named as taken out, with "Google Maps" beside Google's word, and what to do`, !/added to your guide|ajouté/.test(lines) && (lang === 'en'
      ? lines.includes('Taken out: Mercat del Molí Vell. It is permanently closed on Google Maps.') && lines.includes('If you know it still runs, add it by its name in Local markets.')
      : /Retiré du guide\s: Mercat del Molí Vell\. Il est fermé définitivement selon Google\sMaps\./.test(lines) && /Marchés\.$/.test(lines.trim())), lines);
    const clear = [...await heroClear(p), ...await linesClear(p, '#bheld')];
    ok(`${tag}: the lines touch nothing (the doorway included), no word cut or broken, no sideways scroll, no page errors`, !clear.length && (await wide(p)) <= 0 && !errors.length, [...clear, ...errors].join(' | '));
    await p.screenshot({ path: join(SHOTS, `held-in-guide-ready-${lang}-${w}.png`), fullPage: true });
    if (w === 360 && lang === 'en') {   // the same guide again: the marker is set, so nothing is asked, written or said
      const asked = x.asked.length, pn = x.patches.length;
      await p.reload(); await p.waitForSelector('#bstate .go-next', { timeout: 15000 }).catch(() => {}); await settle(p, 1200);
      ok('markets in the guide from the build, a second load with the marker set: nothing asked, nothing written, nothing said', x.asked.length === asked && x.patches.length === pn && !(await textNow(p, '#bheld')).trim(), `${x.asked.length - asked} asked, ${x.patches.length - pn} written`);
    }
    await ctx.close(); }
  for (const [w, h] of [[1280, 860], [360, 780]]) {   // the editor, later, with unpublished changes
    const tag = `markets in the guide from the build, editor with a draft, ${w} px`, x = await ctxOf(w, h, 'en', { inGuide: true, draft: true }), { ctx, p, errors } = x;
    await p.goto('http://editor.test/?step=markets'); await ready(p); await p.waitForSelector('#cmHeld', { timeout: 8000 }).catch(() => {}); await settle(p, 400);
    const toastAt = await textNow(p, '#toast'), wr = writes(x), b = wr[0] && wr[0].b, note = (await textNow(p, '#cmHeld')).replace(/\s+/g, ' ');
    ok(`${tag}: one write; the closed market leaves the live guide and the draft, the others stay in both, the host's other unpublished change stays in the draft only; no status`,
      wr.length === 1 && b.content.site.name === E.content.site.name && !ids(b.content).includes('hm-perm') && STAY.every(id => once(b.content, id)) && b.content.files.markets.heldDone === JID
      && b.draft && b.draft.content.site.name === E.content.site.name + ' (draft)' && !ids(b.draft.content).includes('hm-perm') && STAY.every(id => once(b.draft.content, id)) && b.draft.content.files.markets.heldDone === JID && !('status' in b), wr.length + ' write(s)');
    ok(`${tag}: a toast says it, and the note at the top of Local markets names it with "Google Maps"; no "added" line`, toastAt === 'Taken out: Mercat del Molí Vell. It is permanently closed on Google Maps.'
      && /^Taken out: Mercat del Molí Vell\. It is permanently closed on Google Maps\. If you know it still runs, add it by its name below\.$/.test(note.trim()), `${toastAt} | ${note}`);
    ok(`${tag}: the step's list keeps the other markets and no longer has the closed one`, await p.evaluate(() => { const t = [...document.querySelectorAll('.cm-list .cmi > summary')].map(e => e.textContent).join('|');
      return ['Mercat de la Platja', 'Mercat de Sant Pere', 'Mercat de la Plaça Nova'].every(n => t.includes(n)) && !t.includes('Mercat del Molí Vell'); }));
    const clear = await linesClear(p, '#cmHeld');
    ok(`${tag}: the note touches nothing, no word cut or broken, no sideways scroll, no page errors`, !clear.length && !errors.length, [...clear, ...errors].join(' | '));
    await p.evaluate(() => { const e = document.getElementById('cmHeld'); if (e) window.scrollBy(0, e.getBoundingClientRect().top - 110); }); await settle(p, 150);
    await p.screenshot({ path: join(SHOTS, `held-in-guide-editor-en-${w}.png`) });
    await ctx.close(); }
  { const x = await ctxOf(360, 780, 'en', { inGuide: true, allOpen: true }), { ctx, p, errors } = x;   // Google calls none closed: the host sees nothing at all
    await p.goto('http://editor.test/#building'); await p.waitForSelector('#bstate .go-next', { timeout: 15000 }).catch(() => {}); await settle(p, 2500);
    const wr = writes(x), c = wr[0] && wr[0].b.content, said = (await textNow(p, '#bheld')).trim();
    await p.goto('http://editor.test/?step=markets'); await ready(p); await settle(p, 1000);
    ok('markets in the guide from the build, none closed: one write that only sets the marker, every market still there, and nothing shown on the ready screen or in the editor', wr.length === 1 && c && ids(c).length === ids(x.G.content).length && ['hm-perm', ...STAY].every(id => once(c, id)) && c.files.markets.heldDone === JID
      && !said && !(await p.$('#cmHeld')) && writes(x).length === 1 && !errors.length, `${wr.length} write(s), said "${said}"`);
    await ctx.close(); }
  { const x = await ctxOf(360, 780, 'en', { inGuide: true, down: true }), { ctx, p, errors } = x;   // the write fails: the markets are in the guide, so nothing to mend in front of the host
    await p.goto('http://editor.test/#building'); await p.waitForSelector('#bstate .go-next', { timeout: 15000 }).catch(() => {}); await settle(p, 2500);
    const said = (await textNow(p, '#bheld')).trim(), marked = !!x.G.content.files.markets.heldDone;
    x.down = false; await p.reload(); await p.waitForSelector('#bheld .hd-g', { timeout: 10000 }).catch(() => {}); await settle(p, 300);
    ok('markets in the guide from the build, the write fails: nothing marked, nothing said, no Try again; the next load does it', !said && !marked && !ids(x.G.content).includes('hm-perm') && x.G.content.files.markets.heldDone === JID && /Taken out: Mercat del Molí Vell/.test(await textNow(p, '#bheld')) && !errors.length, `said "${said}"`);
    await ctx.close(); }
  // ---- No held job: nothing asked, nothing written, nothing shown ----
  { const x = await ctxOf(360, 780, 'en', { none: true }), { ctx, p, errors } = x;
    await p.goto('http://editor.test/#building'); await p.waitForSelector('#bstate .go-next', { timeout: 15000 }).catch(() => {}); await settle(p, 1200);
    const ready1 = !(await textNow(p, '#bheld')).trim();
    await p.goto('http://editor.test/?step=markets'); await ready(p); await settle(p, 1200);
    ok('held markets, none held: nothing asked, nothing written, nothing shown on the ready screen or in the editor', ready1 && !x.asked.some(i => i.startsWith('g-hm-')) && !writes(x).length && !(await p.$('#cmHeld')) && !x.jobsAsked.some(j => j.includes('id=eq.' + JID)) && !errors.length, `${x.asked.join() || 'nothing'} asked, ${writes(x).length} written`);
    await ctx.close(); }
}
// Rubbish in the editor (22 Nov 2026): a guide built without a rubbish page (the question skipped in the builder) has the
// step all the same, with the builder's one question; the first answer makes the file, its section and its switch.
async function gRubbish() {
  const RB_DIR = join(SHOTS, 'rubbish'); mkdirSync(RB_DIR, { recursive: true });
  const strip = c => { if (!c) return c; const x = JSON.parse(JSON.stringify(c)); delete (x.files || {}).garbage; delete (x.files || {}).home;
    if ((x.files || {}).sections) x.files.sections.sections = (x.files.sections.sections || []).filter(r => r.id !== 'garbage');
    x.site = { ...x.site, modules: { ...(x.site || {}).modules, garbage: false } }; return x; };
  const BARE = { ...E, content: strip(E.content), draft: E.draft ? { ...E.draft, content: strip(E.draft.content) } : E.draft };
  const lastSave = saved => { for (const b of saved.slice().reverse()) { try { const j = JSON.parse(b), c = (j.draft || {}).content || j.content; if (c && c.files) return c; } catch (e) { /* not a save */ } } return null; };
  const rail = p => p.evaluate(() => { const out = { need: [], all: [] }; let need = false; for (const e of document.querySelectorAll('.rail .sg, .rail a.si')) { if (e.matches('.sg')) { need = /Needs you/.test(e.textContent); continue; } const n = e.querySelector('.st').textContent; out.all.push(n); if (need) out.need.push(n); } return out; });
  for (const [w, h] of [[1280, 860], [360, 780]]) {
    const { ctx, p, errors } = await open(browser, BARE, w, h), tag = `rubbish, no page yet, ${w}`;
    const saved = []; await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { if (route.request().method() !== 'PATCH') return route.fallback(); saved.push(route.request().postData() || ''); return route.fulfill({ status: 204, body: '' }); });
    await p.goto('http://editor.test/#sections'); await ready(p); await settle(p, 400);
    ok(`${tag}: Guide sections offers no Rubbish switch while the guide has none (nothing behind it)`, !(await p.$('[data-cmod="garbage"]')));
    if (w === 1280) { const r = await rail(p); ok(`${tag}: the Rubbish step is in the list all the same, under "Needs you"`, r.all.includes('Rubbish') && r.need.includes('Rubbish'), r.need.join(', ')); }
    await go(p, '#rubbish'); await settle(p, 400);
    const empty = await p.evaluate(() => ({ modes: [...document.querySelectorAll('[data-rubmode]')].map(e => e.textContent.trim()), fields: document.querySelectorAll('.card input, .card textarea, .card select').length - document.querySelectorAll('.card .cm-langbar select, .card [data-edlang]').length,
      note: (document.querySelector('.card .note') || {}).textContent || '', pill: (document.getElementById('cmPill') || {}).textContent, wide: document.documentElement.scrollWidth > innerWidth }));
    ok(`${tag}: the step asks the builder's one question, three answers, and says the page is not in the guide yet`, cmpSame(empty.modes, ['Shared containers in the street', 'Bins collected at the house', 'A mix of both']) && /no Rubbish page yet/.test(empty.note) && empty.pill === 'Needs you', JSON.stringify(empty));
    ok(`${tag}: nothing wider than the screen`, !empty.wide);
    await p.screenshot({ path: join(RB_DIR, `empty-${w}.png`) });
    await p.click('[data-rubmode="Bins collected at the house"]'); await settle(p, 2500);
    const c = lastSave(saved) || {}, g = (c.files || {}).garbage || {}, ids = (((c.files || {}).sections || {}).sections || []).map(x => x.id), langs = (c.site || {}).languages || [];
    ok(`${tag}: the answer makes the rubbish file: the five kinds with no day yet, the house's four steps, in every language of the guide`, g.mode === 'Bins collected at the house' && cmpSame((g.fractions || []).map(f => f.id + ':' + f.days.length), ['organic:0', 'packaging:0', 'paper:0', 'glass:0', 'rest:0'])
      && (g.steps || []).length === 4 && langs.length > 1 && langs.every(l => g.steps[0][l] && g.missed[l] && g.fractions[1].name[l]) && langs.filter(l => l !== 'en').every(l => g.steps[1][l] !== g.steps[1].en), JSON.stringify({ mode: g.mode, langs, step: g.steps && g.steps[1] }).slice(0, 400));
    // The same file as the generator writes for that answer with no day ticked: the default texts themselves (garbage-defaults.json).
    const GD = JSON.parse(readFileSync(join(ROOT, 'engine/scripts/garbage-defaults.json'), 'utf8')), pick = o => Object.fromEntries(langs.map(l => [l, o[l] || o.en]));
    ok(`${tag}: its texts are the generator's defaults, word for word (the house's steps and missed day, each kind's name, the street wording for a kind with no day)`, cmpSame(g.steps, GD.steps_home.map(pick)) && cmpSame(g.missed, pick(GD.missed_home))
      && (g.fractions || []).every(f => cmpSame(f.name, pick(GD.names[f.id])) && cmpSame(f.examples, pick(GD.examples_street[f.id] || GD.examples[f.id])) && f.bin === 'street') && g.collectionTime === '' && cmpSame(g.bins, {}) && cmpSame(g.containers, []));
    ok(`${tag}: and its section, right before the house guide, switched on`, ids.includes('garbage') && ids.indexOf('garbage') === ids.indexOf('message') - 1 && ((c.site || {}).modules || {}).garbage === true, ids.join(', '));
    const after = await p.evaluate(() => ({ modes: document.querySelectorAll('[data-rubmode]').length, cards: document.querySelectorAll('details.cmi[data-open^="files/garbage/fractions/"]').length, note: (document.querySelector('.card .note') || {}).textContent || '', wide: document.documentElement.scrollWidth > innerWidth }));
    ok(`${tag}: the step is now the usual one (five kinds to open), with one line asking for the days`, after.modes === 0 && after.cards === 5 && /Tick the days each bin is collected/.test(after.note) && !after.wide, JSON.stringify(after));
    await p.screenshot({ path: join(RB_DIR, `answered-${w}.png`) });
    await p.$eval('details.cmi[data-open="files/garbage/fractions/0"] summary', e => { e.scrollIntoView({ block: 'center' }); e.click(); }); await settle(p, 300);
    await p.click('details.cmi[data-open="files/garbage/fractions/0"] [data-daytog][data-d="mon"]'); await settle(p, 2500);
    const c2 = lastSave(saved) || {}, noteGone = await p.evaluate(() => ![...document.querySelectorAll('.card .note')].some(e => /Tick the days each bin is collected/.test(e.textContent)));
    ok(`${tag}: a day ticked is kept, and the line asking for days goes`, cmpSame((((c2.files || {}).garbage || {}).fractions || [{}])[0].days, ['mon']) && noteGone);
    if (w === 1280) { const r = await rail(p); ok(`${tag}: Rubbish no longer needs the host`, r.all.includes('Rubbish') && !r.need.includes('Rubbish'), r.need.join(', ')); }
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // The builder's places with containers (25 Nov 2026): a place is removed with the same cross as a place to eat (.pl-row .x),
  // at the top right beside the first field; no "Remove this place" button; the last place empties instead of going.
  for (const [w, h] of [[1280, 860], [360, 780]]) {
    const { ctx, p, errors } = await open(browser, B, w, h), tag = `rubbish, builder, containers, ${w}`;
    await p.goto('http://editor.test/'); await ready(p); await go(p, '#rubbish'); await settle(p, 400);
    await p.click('input[name="rubbishMode"][value="A mix of both"]', { force: true }); await settle(p, 500);
    await p.fill('.ct-row textarea', 'At the end of the lane'); await p.click('[data-ctadd]'); await settle(p, 400);
    await p.fill('.ct-row:nth-child(2) textarea', 'By the roundabout'); await settle(p, 300);
    const m = await p.evaluate(() => { const rows = [...document.querySelectorAll('.ct-row')], hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1;
      return { rows: rows.length, same: rows.every(r => r.matches('.pl-row')), old: document.querySelectorAll('.ct-row .btn[data-ctrm]').length, wide: document.documentElement.scrollWidth > innerWidth,
        x: rows.map(r => { const x = r.querySelector('button.x'), t = r.querySelector('textarea'); if (!x) return null; const X = x.getBoundingClientRect(), T = t.getBoundingClientRect(); return { label: x.getAttribute('aria-label'), size: Math.round(X.width) + 'x' + Math.round(X.height), beside: X.left >= T.right - 1 && Math.abs(X.top - T.top) < 2 }; }),
        overlap: rows.some(r => { const k = [...r.children].filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect()); return k.some((a, i) => k.some((b, j) => j > i && hit(a, b))); }) }; });
    const eat = await p.evaluate(() => { const x = document.querySelector('.pl-row:not(.ct-row) .x'); return x ? Math.round(x.getBoundingClientRect().width) + 'x' + Math.round(x.getBoundingClientRect().height) : null; });
    ok(`${tag}: each place has the places' cross at the top right, beside its first field, named "Remove place n"; no other remove button`, m.rows === 2 && m.same && !m.old && m.x.every((x, i) => x && x.label === `Remove place ${i + 1}` && x.size === '36x36' && x.beside) && (!eat || eat === '36x36'), JSON.stringify(m));
    ok(`${tag}: nothing overlaps in a place, nothing wider than the screen`, !m.overlap && !m.wide);
    if (w === 360) await (await p.$('#ct_rubbishSpots')).screenshot({ path: join(RB_DIR, `builder-containers-${w}.png`) });
    await p.focus('.ct-row:nth-child(1) .x'); await p.keyboard.press('Enter'); await settle(p, 400);
    const one = await p.$$eval('.ct-row textarea', els => els.map(e => e.value));
    await p.click('.ct-row .x'); await settle(p, 400);
    const none = await p.$$eval('.ct-row textarea', els => els.map(e => e.value));
    ok(`${tag}: the cross removes its place, by keyboard too; on the last place it empties it`, cmpSame(one, ['By the roundabout']) && cmpSame(none, ['']), JSON.stringify([one, none]));
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // Where the containers are, pointed on a map (1 Dec 2026): no Google link to paste; a tap puts the pin, the pin can be
  // dragged, placed by keyboard, removed; a link pasted before is its pin when it holds a position, else it is kept until a
  // pin is put. The map's files are the shared viewer's (g-app/vendor, served here from the repo); OpenFreeMap is answered
  // here with an empty style, so nothing leaves this computer.
  const GAPP_DIR = join(ROOT, 'onboarding-site/g-app');
  const mapsOn = async ctx => { await ctx.route(u => u.host === 'editor.test' && u.pathname.startsWith('/g-app/vendor/'), r => { const f = new URL(r.request().url()).pathname; return r.fulfill({ status: 200, contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: readFileSync(join(GAPP_DIR, f.replace('/g-app/', ''))) }); });
    await ctx.route(u => u.host === 'tiles.openfreemap.org', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#dfe6e0' } }] }) })); };
  const spots = p => p.evaluate(() => { try { return ((JSON.parse(localStorage.getItem('porta-onboarding-v1') || '{}').A || {}).rubbishSpots || []).map(x => ({ lat: x.lat, lng: x.lng, m: x.m })); } catch (e) { return []; } });
  const pinState = (p, sel) => p.evaluate(sel => { const r = document.querySelector(sel), pm = r && r.querySelector('.pinmap'), hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1;
    const kids = r ? [...r.children].filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect()) : [], cv = pm && pm.querySelector('canvas'), mid = pm && pm.querySelector('[data-pinmid]');
    return { link: !!(r && r.querySelector('input[type=url]')), map: !!(pm && !pm.hidden && cv && cv.getBoundingClientRect().height > 100), name: cv && cv.getAttribute('aria-label'), credit: !!(pm && pm.querySelector('.maplibregl-ctrl-attrib')), marker: pm ? pm.querySelectorAll('.maplibregl-marker').length : 0,
      say: pm ? pm.querySelector('.pinmap-say').textContent : '', off: !!(pm && pm.querySelector('[data-pinoff]')), midShown: !!mid && mid.getBoundingClientRect().width > 2, made: document.querySelectorAll('.pinmap-el').length,
      overlap: kids.some((a, i) => kids.some((b, j) => j > i && hit(a, b))), wide: document.documentElement.scrollWidth > innerWidth }; }, sel);
  for (const [w, h] of [[1280, 860], [360, 780]]) {
    const { ctx, p, errors } = await open(browser, B, w, h), tag = `rubbish, builder, the pin on a map, ${w}`; await mapsOn(ctx);
    await p.goto('http://editor.test/'); await ready(p); await go(p, '#rubbish'); await settle(p, 400);
    await p.click('input[name="rubbishMode"][value="A mix of both"]', { force: true }); await settle(p, 2000);
    const a0 = await pinState(p, '.ct-row');
    ok(`${tag}: a place has a map to point on, no Google link field; it says to tap it and has no pin yet`, !a0.link && a0.map && a0.credit && !a0.marker && /Tap the map where the containers are/.test(a0.say) && !a0.off, JSON.stringify(a0));
    ok(`${tag}: the map has a name and takes the keyboard; the button for it shows only when the keyboard reaches it`, /arrow keys/.test(a0.name || '') && !a0.midShown, JSON.stringify([a0.name, a0.midShown]));
    const box = await p.$('.ct-row .pinmap-box'); await box.scrollIntoViewIfNeeded(); const bb = await box.boundingBox();
    await p.mouse.click(bb.x + bb.width * 0.3, bb.y + bb.height * 0.4); await settle(p, 800);
    const a1 = await pinState(p, '.ct-row'), s1 = await spots(p), near = x => x && typeof x.lat === 'number' && Math.abs(x.lat - B.answers.lat) < 0.03 && Math.abs(x.lng - B.answers.lng) < 0.03;
    ok(`${tag}: a tap puts the pin there: kept in the answers as the containers' position, near the house, with no link`, a1.marker === 1 && /The pin is placed/.test(a1.say) && a1.off && s1.length === 1 && near(s1[0]) && !s1[0].m && (s1[0].lat !== B.answers.lat || s1[0].lng !== B.answers.lng), JSON.stringify([a1.say, s1]));
    await p.click('.ct-row .chip[data-id="glass"]'); await settle(p, 500);
    const a2 = await pinState(p, '.ct-row');
    ok(`${tag}: the page redrawn (a kind ticked), the same one map is back in its place with its pin`, a2.map && a2.marker === 1 && a2.made === 1, JSON.stringify(a2));
    ok(`${tag}: nothing overlaps in the place, nothing wider than the screen`, !a2.overlap && !a2.wide);
    if (w === 360) await (await p.$('.ct-row')).screenshot({ path: join(RB_DIR, `builder-pin-${w}.png`) });
    await p.focus('.ct-row .maplibregl-canvas'); for (let i = 0; i < 3; i++) { await p.keyboard.press('ArrowRight'); await settle(p, 350); }
    await p.focus('.ct-row [data-pinmid]'); const shown = (await pinState(p, '.ct-row')).midShown; await p.keyboard.press('Enter'); await settle(p, 800);
    const s2 = await spots(p);
    ok(`${tag}: by keyboard: the arrows move the map, "Put the pin in the middle of the map" (shown once reached) puts it there`, shown && s2.length === 1 && near(s2[0]) && s2[0].lng > s1[0].lng + 0.0005, JSON.stringify([shown, s1, s2]));
    await p.click('.ct-row [data-pinoff]'); await settle(p, 600);
    const a3 = await pinState(p, '.ct-row'), s3 = await spots(p);
    ok(`${tag}: "Remove the pin" takes it away, the words stay`, !a3.marker && !a3.off && s3.length === 1 && s3[0].lat == null && /Tap the map/.test(a3.say), JSON.stringify([a3.say, s3]));
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // Links pasted before the map: a long one is shown as its pin; a short one (no position in it) is kept and said, until a pin is put.
  { const old = { ...B, answers: { ...B.answers, rubbishMode: 'A mix of both', rubbishSpots: [{ w: 'Long link', m: `https://www.google.com/maps/@${B.answers.lat + 0.004},${B.answers.lng + 0.004},17z`, t: [] }, { w: 'Short link', m: 'https://maps.app.goo.gl/abc', t: [] }] } };
    const { ctx, p, errors } = await open(browser, old, 1280, 860); await mapsOn(ctx);
    await p.goto('http://editor.test/'); await ready(p); await go(p, '#rubbish'); await settle(p, 2500);
    const l0 = await pinState(p, '.ct-row:nth-child(1)'), l1 = await pinState(p, '.ct-row:nth-child(2)');
    ok('rubbish, builder, links pasted before: a long link is shown as its pin; a short one is kept and said, with no pin', l0.map && l0.marker === 1 && /The pin is placed/.test(l0.say) && l1.map && !l1.marker && /A Google Maps link is kept/.test(l1.say), JSON.stringify([l0.say, l0.marker, l1.say, l1.marker]));
    const box = await p.$('.ct-row:nth-child(2) .pinmap-box'); await box.scrollIntoViewIfNeeded(); const bb = await box.boundingBox();
    await p.mouse.click(bb.x + bb.width * 0.5, bb.y + bb.height * 0.5); await settle(p, 800);
    const s = await spots(p);
    ok('rubbish, builder, links pasted before: a pin put on the map takes the short link\'s place; the other place keeps its link', s.length === 2 && typeof s[1].lat === 'number' && !s[1].m && /^https:\/\/www\.google\.com\/maps\/@/.test(s[0].m) && s[0].lat == null, JSON.stringify(s));
    ok('rubbish, builder, links pasted before: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // No position known for the house: no map (nowhere to open it), the words say where, as before. The map's files not
  // reachable: no map either, and no error.
  { const ans = { ...B.answers }; delete ans.lat; delete ans.lng; delete ans.pos;
    const { ctx, p, errors } = await open(browser, { ...B, answers: ans }, 1280, 860); await mapsOn(ctx);
    await p.goto('http://editor.test/'); await ready(p); await go(p, '#rubbish'); await settle(p, 400);
    await p.click('input[name="rubbishMode"][value="A mix of both"]', { force: true }); await settle(p, 1200);
    const n = await p.evaluate(() => ({ pinmap: document.querySelectorAll('.ct-row .pinmap').length, words: !!document.querySelector('.ct-row textarea'), link: !!document.querySelector('.ct-row input[type=url]') }));
    ok('rubbish, builder, no position known for the house: no map, the words still say where, no link field', !n.pinmap && n.words && !n.link && !errors.length, JSON.stringify(n) + errors.join(' | '));
    await ctx.close(); }
  { const { ctx, p, errors } = await open(browser, B, 1280, 860);   // the map's files are not served here
    await p.goto('http://editor.test/'); await ready(p); await go(p, '#rubbish'); await settle(p, 400);
    await p.click('input[name="rubbishMode"][value="A mix of both"]', { force: true }); await settle(p, 2000);
    const n = await p.evaluate(() => ({ shown: [...document.querySelectorAll('.ct-row .pinmap')].filter(e => e.getClientRects().length).length, words: !!document.querySelector('.ct-row textarea') }));
    ok('rubbish, builder, the map cannot be loaded: nothing is shown for it, the words still say where, no page error', !n.shown && n.words && !errors.length, JSON.stringify(n) + errors.join(' | '));
    await ctx.close(); }
  // The editor's containers card: the same map in place of its Google Maps link field; a closed card loads no map.
  { const withC = JSON.parse(JSON.stringify(E)), hl = (((E.content || {}).files || {}).house || {});
    for (const c of [withC.content, (withC.draft || {}).content]) if (c && c.files && c.files.garbage) c.files.garbage.containers = [{ where: { en: 'Old place, long link' }, takes: ['glass'], map: `https://www.google.com/maps/@${hl.lat + 0.004},${hl.lng + 0.004},17z` }, { where: { en: 'Old place, short link' }, takes: [], map: 'https://maps.app.goo.gl/abc' }];
    for (const [w, h] of [[1280, 860], [360, 780]]) {
      const { ctx, p, errors } = await open(browser, withC, w, h), tag = `rubbish, editor, the pin on a map, ${w}`; await mapsOn(ctx);
      const saved = []; await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { if (route.request().method() !== 'PATCH') return route.fallback(); saved.push(route.request().postData() || ''); return route.fulfill({ status: 204, body: '' }); });
      await p.goto('http://editor.test/#rubbish'); await ready(p); await settle(p, 800);
      const C = j => `details.cmi[data-open="files/garbage/containers/${j}"]`;
      ok(`${tag}: closed cards load no map`, (await p.evaluate(() => document.querySelectorAll('.pinmap-el').length)) === 0);
      for (const j of [0, 1]) { await p.$eval(`${C(j)} summary`, e => { e.scrollIntoView({ block: 'center' }); e.click(); }); await settle(p, 1500); }
      const e0 = await pinState(p, C(0)), e1 = await pinState(p, C(1));
      ok(`${tag}: an opened card has the map, no Google Maps link field; a long link pasted before is its pin, a short one is kept and said`, !e0.link && e0.map && e0.marker === 1 && !e1.link && e1.map && !e1.marker && /A Google Maps link is kept/.test(e1.say), JSON.stringify([e0, e1]));
      const box = await p.$(`${C(1)} .pinmap-box`); await box.scrollIntoViewIfNeeded(); const bb = await box.boundingBox();
      await p.mouse.click(bb.x + bb.width * 0.4, bb.y + bb.height * 0.5); await settle(p, 2500);
      const cs = (lastSave(saved) || { files: { garbage: {} } }).files.garbage.containers || [], e2 = await pinState(p, C(1));
      ok(`${tag}: a tap puts the pin: saved in the draft as the place's position, near the house, its old link gone; the other place untouched`, cs.length === 2 && typeof cs[1].lat === 'number' && Math.abs(cs[1].lat - hl.lat) < 0.03 && Math.abs(cs[1].lng - hl.lng) < 0.03 && cs[1].map === undefined && /^https/.test(cs[0].map || '') && e2.marker === 1, JSON.stringify(cs.map(c => [c.lat, c.lng, c.map])));
      ok(`${tag}: nothing wider than the screen, no page errors`, !e2.wide && !errors.length, errors.join(' | '));
      if (w === 360) await (await p.$(C(1))).screenshot({ path: join(RB_DIR, `editor-pin-${w}.png`) });
      await ctx.close();
    } }
  // A guide that has its rubbish page: the step as it was, no question, not under "Needs you".
  { const { ctx, p, errors } = await open(browser, E, 1280, 860);
    await p.goto('http://editor.test/#rubbish'); await ready(p); await settle(p, 400);
    const st = await p.evaluate(() => ({ modes: document.querySelectorAll('[data-rubmode]').length, cards: document.querySelectorAll('details.cmi[data-open^="files/garbage/fractions/"]').length, pill: (document.getElementById('cmPill') || {}).textContent, note: [...document.querySelectorAll('.card .note')].some(e => /Tick the days|no Rubbish page yet/.test(e.textContent)) }));
    const r = await rail(p);
    ok('rubbish, a guide with its page: the step is as it was (its kinds, no question, no note, not under "Needs you")', st.modes === 0 && st.cards > 0 && !st.note && st.pill !== 'Needs you' && !r.need.includes('Rubbish'), JSON.stringify(st));
    ok('rubbish, a guide with its page: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // Rubbish in one shape (3 Dec 2026, engine/src/modules/garbage/README.md rules 16 to 19): a host makes in the editor
  // everything a rubbish page can have. A guide as the generator writes it (five kinds, bins with no names, a container),
  // then: a ready kind added and ticked Every day, its bin named and coloured; a kind kept in the house; a recycling centre
  // with its pin and hours; a kind deleted. The draft saved is read back, and the phone shows it (the shared viewer itself,
  // g-app, fed the saved draft). Nothing overlaps at 360 px in French and Catalan (the maker's languages), nor on the
  // guest's page in German and French. Pictures in shots/rubbish-shape/.
  { const SH = join(SHOTS, 'rubbish-shape'); mkdirSync(SH, { recursive: true });
    const GD = JSON.parse(readFileSync(join(ROOT, 'engine/scripts/garbage-defaults.json'), 'utf8')), L = ['en', 'es', 'fr', 'ca', 'de', 'nl'], six = o => Object.fromEntries(L.map(l => [l, o[l] || o.en]));
    const DAYS = { organic: ['mon', 'thu'], packaging: ['tue'], paper: ['wed'], rest: ['fri'] };
    // The generator's file for a house collected at the door (engine/scripts/generate-site.py, the rubbish block), with one container.
    const GEN = { _doc: 'Generated from what the host said about rubbish.', collectionTime: '07:00', bins: {},
      fractions: ['organic', 'packaging', 'paper', 'glass', 'rest'].map(id => ({ id, bin: DAYS[id] ? (id === 'organic' ? 'brown' : 'grey') : 'street', days: DAYS[id] || [], name: six(GD.names[id]), examples: six(DAYS[id] ? GD.examples[id] : GD.examples_street[id] || GD.examples[id]) })),
      steps: GD.steps_home.map(six), missed: six(GD.missed_home), containers: [{ where: six({ en: 'At the end of the lane' }), takes: ['glass', 'rest'] }], items: [] };
    const shaped = JSON.parse(JSON.stringify(E)); shaped.content.files.garbage = GEN;
    // Written in English: the bins below are typed in English, and the editor edits a guide in the language its host wrote
    // it in (answers.sourceLang), where the article rule of that language applies.
    shaped.answers = { ...shaped.answers, sourceLang: 'en' };
    const K = i => `details.cmi[data-open="files/garbage/fractions/${i}"]`, PL = k => `details.cmi[data-open="files/garbage/items/${k}"]`;
    const openCard = async (p, sel) => { await p.$eval(`${sel} summary`, e => { e.scrollIntoView({ block: 'center' }); if (!e.parentElement.open) e.click(); }); await settle(p, 400); };
    const clear = p => p.evaluate(() => { const hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1, bad = [];
      for (const box of document.querySelectorAll('.edz details.cmi[open] .cmb, .edz details.cmi > summary, .edz .rb-ready, .edz .rb-cols, .edz .chips')) {
        const kids = [...box.children].filter(e => e.getClientRects().length && getComputedStyle(e).position !== 'absolute').map(e => [e, e.getBoundingClientRect()]);
        for (const [i, [e, r]] of kids.entries()) for (const [f, q] of kids.slice(i + 1)) if (hit(r, q)) bad.push(`${e.className || e.tagName} / ${f.className || f.tagName}`);
        for (const [e, r] of kids) if (r.right > box.getBoundingClientRect().right + 1) bad.push('out: ' + (e.className || e.tagName)); }
      for (const e of document.querySelectorAll('.edz .rb-k b, .edz .chip span, .edz label, .edz .cm-h')) if (e.scrollWidth > e.clientWidth + 1) bad.push('cut: ' + e.textContent.slice(0, 30));
      return { bad, wide: document.documentElement.scrollWidth > innerWidth }; });
    for (const [w, h, lang] of [[1280, 860, 'en'], [360, 780, 'fr'], [360, 780, 'ca']]) {
      const { ctx, p, errors } = await open(browser, shaped, w, h, { 'porta-lang-v1': lang }), tag = `rubbish, one shape, ${w} ${lang}`; await mapsOn(ctx);
      const saved = []; let last = null;
      await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { const q = route.request();
        if (q.method() === 'PATCH') { saved.push(q.postData() || ''); try { const j = JSON.parse(q.postData() || '{}'); if (j.draft && j.draft.content) last = j.draft; } catch (e) { /* not a draft */ } return route.fulfill({ status: 204, body: '' }); }
        if (q.method() === 'GET' && /select=content%2Ctheme%2Cstatus%2Cdraft|select=content,theme,status,draft/.test(new URL(q.url()).search)) return json(route, [{ content: shaped.content, theme: shaped.theme, status: shaped.status, draft: last }]);   // the viewer's ?preview
        return route.fallback(); });
      // The phone: the shared viewer as built (g-app), its files from the repo.
      await ctx.route(u => u.host === 'editor.test' && (atGuide(u.pathname) || u.pathname.startsWith('/g-app/')), route => { const u = new URL(route.request().url());
        if (atGuide(u.pathname)) return route.fulfill({ status: 200, contentType: 'text/html', body: readFileSync(join(GAPP_DIR, 'viewer.html'), 'utf8').replace('__GOOGLE_MAPS_BROWSER_KEY__', '') });
        const f = join(ROOT, 'onboarding-site', u.pathname); return existsSync(f) ? route.fulfill({ status: 200, contentType: ({ '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' })[(f.match(/\.\w+$/) || [''])[0]] || 'application/octet-stream', body: readFileSync(f) }) : route.fulfill({ status: 404, body: '' }); });
      await p.goto(`http://editor.test/?lang=${lang}#rubbish`); await ready(p); await settle(p, 800);
      const G = () => (last || { content: shaped.content }).content.files.garbage;
      // The list of ready kinds.
      await p.click('[data-rubaddopen]'); await settle(p, 300);
      const list = await p.$$eval('#rbAdd [data-rubadd]', els => els.map(e => e.dataset.rubadd));
      ok(`${tag}: "+ Add a kind of rubbish" offers the ready kinds not in the guide, then "Something else"`, cmpSame(list, ['sanitary', 'oil', 'batteries', 'textiles', 'garden', 'bulky', '']), list.join());
      const c0 = await clear(p); ok(`${tag}: the list of kinds: nothing overlaps, no word cut, nothing wider than the screen`, !c0.bad.length && !c0.wide, c0.bad.join(' | '));
      await (await p.$('#rbAdd')).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SH, `editor-add-list-${w}-${lang}.png`) });
      // A ready kind, every day, its bin named and coloured.
      await p.click('[data-rubadd="sanitary"]'); await settle(p, 400);
      await p.click(`${K(5)} [data-rubevery]`); await settle(p, 300);
      await p.fill(`${K(5)} [data-rubbin]`, w === 1280 ? 'the red bin' : lang === 'fr' ? 'bac rouge' : 'cubell vermell'); await settle(p, 300);   // 1280: typed with its article (rule 20); 360: without
      await p.click(`${K(5)} [data-rubcol][data-c="red"]`); await settle(p, 2500);
      let g = G(), san = g.fractions[5] || {};
      ok(`${tag}: a ready kind added with its usual words in every language of the guide, ticked Every day, its bin named in every language and red`, san.id === 'sanitary' && san.days.length === 7 && san.color === 'red' && cmpSame(san.name, six(GD.names.sanitary)) && !!san.bin && L.every(l => (g.bins[san.bin] || {})[l]),
        JSON.stringify({ id: san.id, days: san.days, color: san.color, bin: san.bin, name: g.bins[san.bin] }));
      { const b = san.bin, The = (g.binsThe || {})[b], In = (g.binsIn || {})[b];
        ok(`${tag}: a bin typed with its article is kept three ways (its name, "the red bin", "in the red bin") and the field still shows what was typed; typed with no article, only the name`,
          w === 1280 ? (g.bins[b] || {}).en === 'red bin' && (The || {}).en === 'the red bin' && (In || {}).en === 'in the red bin' && await p.$eval(`${K(5)} [data-rubbin]`, x => x.value) === 'the red bin' : !The && !In && !!(g.bins[b] || {}).en,
          JSON.stringify({ name: g.bins[b], the: The, in: In })); }
      const hint = await textNow(p, `${K(5)} .cmb`);
      ok(`${tag}: its card says it goes out every evening, its row says Every day`, /goes out every evening|sort tous les soirs|treu cada vespre/i.test(hint) && /Every day|Tous les jours|Cada dia/.test(await textNow(p, `${K(5)} summary`)), hint.slice(0, 200));
      const c1 = await clear(p); ok(`${tag}: an open kind: nothing overlaps, no word cut, nothing wider than the screen`, !c1.bad.length && !c1.wide, c1.bad.join(' | '));
      await (await p.$(K(5))).screenshot({ path: join(SH, `editor-kind-${w}-${lang}.png`) });
      // A kind kept in the house.
      await p.click('[data-rubaddopen]'); await settle(p, 300); await p.click('[data-rubadd="oil"]'); await settle(p, 400);
      await p.click(`${K(6)} [data-rubhow][data-how="inside"]`); await settle(p, 300);
      await p.fill(`${K(6)} [data-rubbin]`, 'in the kitchen'); await settle(p, 2500);
      g = G(); const oil = g.fractions[6] || {};
      ok(`${tag}: a kind kept in the house: inside, no day, where it is kept as its bin's name; no colour to pick`, oil.inside === true && !oil.days.length && (g.bins[oil.bin] || {}).en === 'in the kitchen' && !(await p.$(`${K(6)} [data-rubcol]`)), JSON.stringify(oil).slice(0, 200));
      // A recycling centre, its pin and its hours.
      await p.click('[data-rubplace]'); await settle(p, 1500);
      const box = await p.$(`${PL(0)} .pinmap-box`); await box.scrollIntoViewIfNeeded(); const bb = await box.boundingBox();
      await p.mouse.click(bb.x + bb.width * 0.6, bb.y + bb.height * 0.4); await settle(p, 800);
      await p.click(`${PL(0)} [data-addsch]`); await settle(p, 300);
      await p.click(`${PL(0)} [data-daytog$="/schedule/0"][data-d="sat"]`); await settle(p, 2500);
      g = G(); const it = (g.items || [])[0] || {};
      ok(`${tag}: a recycling centre: its name in every language, its pin near the house (no "no map" mark), its hours`, cmpSame(it.name, six(GD.centre_name)) && typeof it.lat === 'number' && Math.abs(it.lat - shaped.content.files.house.lat) < 0.03 && !it.nomap && cmpSame((it.schedule || [])[0], { days: ['sat'], open: '09:00', close: '14:00' }) && it.cat === 'deixalleria',
        JSON.stringify(it).slice(0, 300));
      const c2 = await clear(p); ok(`${tag}: an open place: nothing overlaps, no word cut, nothing wider than the screen`, !c2.bad.length && !c2.wide, c2.bad.join(' | '));
      await (await p.$(PL(0))).screenshot({ path: join(SH, `editor-place-${w}-${lang}.png`) });
      // A kind deleted: gone, and the container no longer takes it.
      await openCard(p, K(4)); await p.click(`${K(4)} [data-cdel]`); await p.click(`${K(4)} [data-cdel]`); await settle(p, 2500);
      g = G();
      ok(`${tag}: a kind deleted: gone from the kinds, and the container that took it takes only the rest`, !g.fractions.some(f => f.id === 'rest') && cmpSame(g.containers[0].takes, ['glass']), JSON.stringify(g.containers[0].takes));
      ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
      if (w === 1280) {   // the phone: the guest's page made from the draft
        await settle(p, 2500); const fr = p.frames().find(f => f !== p.mainFrame() && atGuide(new URL(f.url()).pathname));
        if (fr) await fr.waitForSelector('.gpage', { timeout: 15000 }).catch(() => {});
        const t = fr ? await fr.evaluate(() => (document.querySelector('.gpage') || {}).innerText || '').catch(() => '') : '';
        ok(`${tag}: the phone shows it: the daily bin said once in a full sentence, its article typed ("The red bin (nappies and sanitary items) goes out every evening."), the oil "In the kitchen", the recycling centre with its hours`, /The red bin \(nappies and sanitary items\) goes out every evening\./.test(t) && /Used cooking oil\s*\n\s*In the kitchen/.test(t) && /Recycling centre/.test(t) && !/General waste/.test(t), t.replace(/\s+/g, ' ').slice(0, 300));
        await p.screenshot({ path: join(SH, `editor-phone-${w}.png`) });
      }
      await ctx.close();
    }
    // The guest's page of a guide made so (the last draft's shape), in German and French at 360 px: nothing overlaps.
    { const { ctx, p, errors } = await open(browser, shaped, 360, 780);
      const made = JSON.parse(JSON.stringify(shaped.content)), gg = made.files.garbage;
      gg.fractions.push({ id: 'sanitary', bin: 'b1', days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], color: 'red', name: six(GD.names.sanitary), examples: six(GD.examples.sanitary) }, { id: 'oil', bin: 'in1', inside: true, days: [], name: six(GD.names.oil), examples: six(GD.examples.oil) });
      gg.bins = { b1: { en: 'red bin', es: 'cubo rojo', fr: 'bac rouge', ca: 'cubell vermell', de: 'rote Tonne', nl: 'rode bak' }, in1: { en: 'in the kitchen', es: 'en la cocina', fr: 'dans la cuisine', ca: 'a la cuina', de: 'in der Küche', nl: 'in de keuken' } };
      gg.items = [{ id: 'place-1', name: six(GD.centre_name), description: six({ en: 'Big things and anything else.' }), town: '', km_from_house: 3, cat: 'deixalleria', icon: 'bin', tags: [], flags: [], schedule: [{ days: ['sat'], open: '09:00', close: '14:00' }], lat: shaped.content.files.house.lat + 0.01, lng: shaped.content.files.house.lng }];
      gg.centre = six({ en: 'For anything else, the recycling centre is about 3 km away.' });
      await ctx.route(u => u.host === 'editor.test' && (atGuide(u.pathname) || u.pathname.startsWith('/g-app/')), route => { const u = new URL(route.request().url());
        if (atGuide(u.pathname)) return route.fulfill({ status: 200, contentType: 'text/html', body: readFileSync(join(GAPP_DIR, 'viewer.html'), 'utf8').replace('__GOOGLE_MAPS_BROWSER_KEY__', '') });
        const f = join(ROOT, 'onboarding-site', u.pathname); return existsSync(f) ? route.fulfill({ status: 200, contentType: ({ '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' })[(f.match(/\.\w+$/) || [''])[0]] || 'application/octet-stream', body: readFileSync(f) }) : route.fulfill({ status: 404, body: '' }); });
      await ctx.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/guides'), route => json(route, [{ content: made, theme: shaped.theme, status: 'published' }]));
      for (const lang of ['de', 'fr']) {
        await p.goto(`http://editor.test/${shaped.slug}?lang=${lang}#s/garbage`); await p.waitForSelector('.gpage', { timeout: 15000 }).catch(() => {}); await settle(p, 800);
        const m = await p.evaluate(() => { const hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1, bad = [];
          for (const box of document.querySelectorAll('.gpage section, .gpage .card, .gpage .grow, .gpage .mrow summary')) { const kids = [...box.children].filter(e => e.getClientRects().length).map(e => [e, e.getBoundingClientRect()]);
            for (const [i, [e, r]] of kids.entries()) for (const [f, q] of kids.slice(i + 1)) if (hit(r, q)) bad.push(`${e.className || e.tagName} / ${f.className || f.tagName}`); }
          return { bad, wide: document.documentElement.scrollWidth > innerWidth, text: document.querySelector('.gpage').innerText }; });
        const want = lang === 'de' ? /Jeden Abend: rote Tonne \(Windeln und Hygieneartikel\)/ : /Tous les soirs\s:\sbac rouge \(couches et protections hygiéniques\)/;
        ok(`rubbish, one shape, the guest's page in ${lang}, 360: the daily bin said once in words with no article, the oil kept in the kitchen, the centre's row; nothing overlaps or runs wider`, want.test(m.text) && /(In der Küche|Dans la cuisine)/.test(m.text) && /(Wertstoffhof|Déchetterie)/.test(m.text) && !m.bad.length && !m.wide, (m.bad.join(' | ') || '') + ' ' + m.text.replace(/\s+/g, ' ').slice(0, 200));
        await p.screenshot({ path: join(SH, `guest-maker-shaped-page-${lang}.png`), fullPage: true });
      }
      ok('rubbish, one shape, the guest\'s page: no page errors', !errors.length, errors.join(' | '));
      await ctx.close(); }
  }
}
// The house guide's parts in the editor (3 Dec 2026, engine/src/modules/info/README.md rules 20 to 24): a host makes here
// everything Ca La Kimberly's hand-written house guide has. On the reference guide: "+ Add a part" offers the known parts it
// does not have (engine/scripts/house-guide-parts.json, titles from generator-words.json), then "Something else"; a part
// added with its six titles before Check-out, open, its first line ready to type; a part named by the host; its icon and
// colour; a few sentences; buttons to other pages and the directions, added and taken off; a line moved with its six
// languages; a part deleted after one confirmation; the hint and a row's note when a part has only a paragraph or only a
// button. The draft saved is read back. Nothing overlaps at 1280 px in English and at 360 px in French and Catalan. Then
// a guest's page made so, in German at 360 px, and a button to a section switched off: no dead button. Pictures in
// shots/house-guide-parts/.
async function gHouseGuideParts() {
  const SH = join(SHOTS, 'house-guide-parts'); mkdirSync(SH, { recursive: true });
  const GAPP_DIR = join(ROOT, 'onboarding-site/g-app'), L = ['en', 'es', 'fr', 'ca', 'de', 'nl'], six = o => Object.fromEntries(L.map(l => [l, o[l] || o.en]));
  const PARTS = JSON.parse(readFileSync(join(ROOT, 'engine/scripts/house-guide-parts.json'), 'utf8')), GW = JSON.parse(readFileSync(join(ROOT, 'engine/scripts/generator-words.json'), 'utf8')).lines;
  const base = JSON.parse(JSON.stringify(E)); base.draft = null;
  const B0s = base.content.files.message.blocks, ids0 = B0s.map(b => b.id);
  const HG = i => `details.cmi[data-open="files/message/blocks/${i}"]`;
  // The pictures of the guide's storage: a small picture of our own, nothing asked of the storage.
  const noPics = ctx => ctx.route(u => u.host !== 'editor.test' && /\.(jpe?g|png|webp)$/i.test(u.pathname), r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG4 }));
  const viewerOn = ctx => ctx.route(u => u.host === 'editor.test' && (atGuide(u.pathname) || u.pathname.startsWith('/g-app/')), route => { const u = new URL(route.request().url());
    if (atGuide(u.pathname)) return route.fulfill({ status: 200, contentType: 'text/html', body: readFileSync(join(GAPP_DIR, 'viewer.html'), 'utf8').replace('__GOOGLE_MAPS_BROWSER_KEY__', '') });
    const f = join(ROOT, 'onboarding-site', u.pathname); return existsSync(f) ? route.fulfill({ status: 200, contentType: ({ '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' })[(f.match(/\.\w+$/) || [''])[0]] || 'application/octet-stream', body: readFileSync(f) }) : route.fulfill({ status: 404, body: '' }); });
  const openCard = async (p, sel) => { await p.$eval(`${sel} > summary`, e => { e.scrollIntoView({ block: 'center' }); if (!e.parentElement.open) e.click(); }); await settle(p, 300); };
  // Nothing overlaps in the step: the open cards, the rows, the add list, the icons, the swatches, the chips, a line's tools.
  const clear = p => p.evaluate(() => { const hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1, bad = [];
    for (const box of document.querySelectorAll('.edz details.cmi[open] .cmb, .edz details.cmi > summary, .edz .hg-ready, .edz .hg-k, .edz .cm-icons, .edz .rb-cols, .edz .chips, .edz .cm-line, .edz .cm-ltools')) {
      const kids = [...box.children].filter(e => e.getClientRects().length && getComputedStyle(e).position !== 'absolute').map(e => [e, e.getBoundingClientRect()]);
      for (const [i, [e, r]] of kids.entries()) for (const [f, q] of kids.slice(i + 1)) if (hit(r, q)) bad.push(`${e.className || e.tagName} / ${f.className || f.tagName}`);
      for (const [e, r] of kids) if (r.right > box.getBoundingClientRect().right + 1) bad.push('out: ' + (e.className || e.tagName)); }
    for (const e of document.querySelectorAll('.edz .hg-k b, .edz .hg-k small, .edz .chip span, .edz label, .edz .lab, .edz .cm-h, .edz .cmi > summary b')) if (e.scrollWidth > e.clientWidth + 1) bad.push('cut: ' + e.textContent.slice(0, 30));
    return { bad, wide: document.documentElement.scrollWidth > innerWidth }; });
  const note = (p, i) => p.$eval(`${HG(i)} > summary`, s => { const n = s.querySelector('.pl-hid'); return !!n && !n.classList.contains('hg-ok') && getComputedStyle(n).display !== 'none'; }).catch(() => null);
  for (const [w, h, lang] of [[1280, 860, 'en'], [360, 780, 'fr'], [360, 780, 'ca']]) {
    const { ctx, p, errors } = await open(browser, base, w, h, { 'porta-lang-v1': lang }), tag = `house guide, parts, ${w} ${lang}`; await noPics(ctx);
    let last = null;
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { const q = route.request();
      if (q.method() === 'PATCH') { try { const j = JSON.parse(q.postData() || '{}'); if (j.draft && j.draft.content) last = j.draft; } catch (e) { /* not a draft */ } return route.fulfill({ status: 204, body: '' }); }
      return route.fallback(); });
    await p.goto(`http://editor.test/?lang=${lang}#howto`); await ready(p); await settle(p, 800);
    const M = () => (last || { content: base.content }).content.files.message.blocks;
    // The list: the known parts the guide does not have, in the table's order, then "Something else".
    ok(`${tag}: one button "+ Add a part", no Check-out button of its own`, !!(await p.$('[data-hgaddopen]')) && !(await p.$('[data-hgcheckout]')));
    await p.click('[data-hgaddopen]'); await settle(p, 300);
    const list = await p.$$eval('#hgAdd [data-hgadd]', els => els.map(e => [e.dataset.hgadd, e.textContent.trim(), !!e.querySelector('.hg-dot svg')]));
    const want = PARTS.parts.filter(x => !ids0.includes(x.id)).map(x => x.id);
    ok(`${tag}: "+ Add a part" offers the known parts the guide does not have, each with its icon and its title in the maker's language, then "Something else"`, cmpSame(list.map(x => x[0]), [...want, '']) && list.every(x => x[2])
      && list.slice(0, -1).every(([id, t]) => t === (GW[PARTS.parts.find(x => x.id === id).title] || {})[lang]), JSON.stringify(list.map(x => x.slice(0, 2))));
    const c0 = await clear(p); ok(`${tag}: the list of parts: nothing overlaps, no word cut, nothing wider than the screen`, !c0.bad.length && !c0.wide, c0.bad.join(' | '));
    await (await p.$('#hgAdd')).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SH, `editor-add-list-${w}-${lang}.png`) });
    // A known part: before the Check-out part, open, its six titles from the generator's table, its first line ready to type.
    const co = ids0.indexOf('checkout');
    await p.click('[data-hgadd="tips"]'); await settle(p, 400);
    const f1 = await p.evaluate(() => (document.activeElement || {}).dataset ? document.activeElement.dataset.p || '' : '');
    await p.keyboard.type('The bakery on the square opens at 7:00.'); await settle(p, 2500);
    let m = M(), tp = m[co] || {};
    ok(`${tag}: a known part added before Check-out: its id, icon and tone from the table, its title in the six languages from the generator's words, open, its first line ready to type`, tp.id === 'tips' && tp.icon === 'home' && tp.tone === 'green' && cmpSame(tp.title, six(GW['Local tips'])) && m[co + 1].id === 'checkout'
      && f1 === `files/message/blocks/${co}/items/0` && (tp.items[0] || {}).en === 'The bakery on the square opens at 7:00.' && await p.$eval(HG(co), d => d.open), JSON.stringify({ id: tp.id, icon: tp.icon, tone: tp.tone, f1, title: tp.title }));
    ok(`${tag}: a part added leaves the list`, !(await p.$('#hgAdd')) && await (async () => { await p.click('[data-hgaddopen]'); await settle(p, 200); const l = await p.$$eval('#hgAdd [data-hgadd]', els => els.map(e => e.dataset.hgadd)); await p.click('[data-hgaddopen]'); await settle(p, 200); return !l.includes('tips'); })());
    // "Something else": a part the host names, its title field first.
    await p.click('[data-hgaddopen]'); await settle(p, 300); await p.click('[data-hgadd=""]'); await settle(p, 400);
    const at = co + 1, f2 = await p.evaluate(() => (document.activeElement || {}).dataset ? document.activeElement.dataset.p || '' : '');
    const named = w === 1280 ? 'Garden games' : lang === 'fr' ? 'Jeux du jardin' : 'Jocs del jardí';
    await p.keyboard.type(named); await settle(p, 300);
    ok(`${tag}: "Something else": a part of its own (id part-1, the neutral icon and colour), before Check-out, its title ready to type; its row says guests do not see it yet`, f2 === `files/message/blocks/${at}/title` && await note(p, at) === true, f2);
    // Its icon and colour, from the pickers, written to the data and drawn on its row.
    await p.click(`${HG(at)} [data-icopick][data-v="flame"]`); await settle(p, 300);
    await p.click(`${HG(at)} [data-tonepick][data-v="wine"]`); await settle(p, 300);
    const picks = await p.evaluate(sel => { const c = document.querySelector(sel); return { icons: c.querySelectorAll('[data-icopick] svg').length, pressed: c.querySelector('[data-icopick][aria-pressed="true"]').dataset.v, tones: [...c.querySelectorAll('[data-tonepick]')].map(e => e.dataset.v), dot: !!c.querySelector('summary .hg-dot svg') }; }, HG(at));
    ok(`${tag}: the icon picker draws the fifteen icons of the guide, the swatches the seven tones; the row shows the part's icon in its colour`, picks.icons === 15 && picks.pressed === 'flame' && cmpSame(picks.tones, ['blue', 'green', 'red', 'orange', 'yellow', 'wine', 'ink']) && picks.dot, JSON.stringify(picks));
    // A few sentences: the part shows once it has them, its row's note leaves as the host types.
    await p.fill(`${HG(at)} [data-p="files/message/blocks/${at}/body"]`, 'Boules, a hammock and a ping-pong table.\n\nPut them back in the shed.'); await settle(p, 300);
    const noteBody = await note(p, at);
    await p.screenshot({ path: join(SH, `editor-part-card-${w}-${lang}.png`), fullPage: false });
    await (await p.$(HG(at))).screenshot({ path: join(SH, `editor-part-card-full-${w}-${lang}.png`) });
    const c1 = await clear(p); ok(`${tag}: a part's card with its pickers, text, lines and buttons: nothing overlaps, no word cut, nothing wider than the screen`, !c1.bad.length && !c1.wide, c1.bad.join(' | '));
    // Buttons: Rubbish and the directions ticked, Rubbish taken off again; then the paragraph emptied: a button alone shows the part.
    await p.click(`${HG(at)} [data-hglink][data-sec="garbage"]`); await settle(p, 300);
    await p.click(`${HG(at)} [data-hglink][data-sec=""]`); await settle(p, 300);
    await settle(p, 2300); m = M(); const own = m[at] || {};
    ok(`${tag}: the part named, its icon and colour, its paragraph and its two buttons written to the data`, own.id === 'part-1' && own.title.en === named && L.every(l => own.title[l] === named) && own.icon === 'flame' && own.tone === 'wine'
      && /ping-pong table\.\n\nPut them back/.test(own.body.en) && L.every(l => own.body[l] === own.body.en) && cmpSame(own.links, [{ labelKey: 'garbage', href: '#s/garbage' }, { labelKey: 'directions', dir: true }]), JSON.stringify(own).slice(0, 400));
    await p.click(`${HG(at)} [data-hglink][data-sec="garbage"]`); await settle(p, 300);
    await p.fill(`${HG(at)} [data-p="files/message/blocks/${at}/body"]`, ''); await settle(p, 300);
    const noteBtn = await note(p, at);
    await p.click(`${HG(at)} [data-hglink][data-sec=""]`); await settle(p, 2500);
    const noteNone = await note(p, at); m = M();
    ok(`${tag}: the row's note: gone with only a paragraph, gone with only a button, back with neither; a button taken off leaves no empty list`, noteBody === false && noteBtn === false && noteNone === true && !('links' in m[at]), JSON.stringify({ noteBody, noteBtn, noteNone, links: m[at].links }));
    ok(`${tag}: the hint says the whole rule: some text, a line or a button`, /some text, a line or a button|du texte, une ligne ou un bouton|text, una línia o un botó/.test(await p.textContent('.edz')));
    // A line moved from the kitchen to the new part, with its six languages, at the end.
    const ki = ids0.indexOf('kitchen'), line = JSON.parse(JSON.stringify(B0s[ki].items[0])), n0 = B0s[ki].items.length;
    await openCard(p, HG(ki));
    const opts = await p.$$eval(`${HG(ki)} select[data-lmove="files/message/blocks/${ki}/items/0"] option`, os => os.map(o => [o.value, o.textContent]));
    await (await p.$(`${HG(ki)} .cm-line`)).scrollIntoViewIfNeeded();
    await p.screenshot({ path: join(SH, `editor-move-${w}-${lang}.png`) });
    await p.selectOption(`${HG(ki)} select[data-lmove="files/message/blocks/${ki}/items/0"]`, String(at)); await settle(p, 2500);
    m = M();
    ok(`${tag}: "Move to" lists the other parts by their titles; a line moves with its six languages to the end of that part, and that part opens`, opts[0][0] === '' && opts.length === m.length && !opts.some(o => o[0] === String(ki)) && opts.some(o => o[1] === named)
      && cmpSame(m[at].items[m[at].items.length - 1], line) && m[ki].items.length === n0 - 1 && !cmpSame(m[ki].items[0], line) && await p.$eval(HG(at), d => d.open), JSON.stringify(opts.slice(0, 4)));
    const c2 = await clear(p); ok(`${tag}: after the move: nothing overlaps, nothing wider than the screen`, !c2.bad.length && !c2.wide, c2.bad.join(' | '));
    // A part deleted, after one confirmation.
    const before = M().length;
    await openCard(p, HG(at)); await p.click(`${HG(at)} .cmb > div > [data-cdel="files/message/blocks/${at}"]`); await settle(p, 300);
    const asked = await p.$eval(`${HG(at)} [data-cdel="files/message/blocks/${at}"]`, e => e.textContent).catch(() => '');
    const still = (await p.$$('details.cmi[data-open^="files/message/blocks/"]')).length;
    await p.click(`${HG(at)} [data-cdel="files/message/blocks/${at}"]`); await settle(p, 2500);
    m = M();
    ok(`${tag}: "Delete this part" asks once, then the part is gone, the others kept`, /Sure|Vraiment|Segur/i.test(asked) && still === before && m.length === before - 1 && !m.some(b => b.id === 'part-1') && m.some(b => b.id === 'tips'), asked);
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // The guest's page of a part made so, in German at 360 px: its photos, its paragraphs, its lines, a button; and a button to a
  // section switched off is not drawn (rule 23): a part with only that button is not shown.
  { const { ctx, p, errors } = await open(browser, base, 360, 780); await noPics(ctx); await viewerOn(ctx);
    const made = JSON.parse(JSON.stringify(base.content)), bl = made.files.message.blocks, co = bl.findIndex(b => b.id === 'checkout'), pics = (bl.find(b => (b.photos || []).length) || {}).photos || [];
    bl.splice(co, 0, { id: 'part-1', icon: 'flame', tone: 'wine', title: six({ en: 'Garden games', de: 'Gartenspiele' }), photos: pics.slice(0, 2), body: six({ en: 'Boules and a hammock.\n\nPut them back.', de: 'Boule-Kugeln und eine Hängematte.\n\nBitte danach zurück in den Schuppen.' }),
      items: [six({ en: 'The balls are in the shed.', de: 'Die Kugeln sind im Schuppen.' }), six({ en: 'The hammock comes in when it rains.', de: 'Bei Regen die Hängematte reinholen.' })], links: [{ labelKey: 'markets', href: '#s/markets' }, { labelKey: 'directions', dir: true }] },
      { id: 'part-2', icon: 'box', tone: 'ink', title: six({ en: 'Only a button' }), items: [six({ en: '' })], links: [{ labelKey: 'garbage', href: '#s/garbage' }] });
    let served = made; await ctx.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/guides'), route => json(route, [{ content: served, theme: base.theme, status: 'published' }]));
    let visit = 0; const look = async () => { await p.goto(`http://editor.test/${base.slug}?lang=de&v=${++visit}#s/message`); await p.waitForSelector('.gpage', { timeout: 15000 }).catch(() => {}); await settle(p, 800);
      await p.$eval('.mrow[data-id="part-1"] summary', s => s.click()).catch(() => {}); await settle(p, 400);
      return p.evaluate(() => { const r = document.querySelector('.mrow[data-id="part-1"]'), hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1, bad = [];
        for (const box of [...document.querySelectorAll('.gpage .mrow summary, .gpage .mbody, .gpage .actions')]) { const kids = [...box.children].filter(e => e.getClientRects().length).map(e => [e, e.getBoundingClientRect()]);
          for (const [i, [e, x]] of kids.entries()) for (const [f, q] of kids.slice(i + 1)) if (hit(x, q)) bad.push(`${e.className || e.tagName} / ${f.className || f.tagName}`); }
        return { has: !!r, text: r ? r.innerText : '', order: r ? [...r.querySelector('.mbody').children].map(e => e.className || e.tagName) : [], btns: r ? [...r.querySelectorAll('.actions a')].map(a => a.getAttribute('href').slice(0, 12)) : [], two: !!document.querySelector('.mrow[data-id="part-2"]'), kitchen: [...document.querySelectorAll('.mrow[data-id="kitchen"] .actions a')].map(a => a.getAttribute('href')), bad, wide: document.documentElement.scrollWidth > innerWidth }; }); };
    let g = await look();
    ok('house guide, parts, the guest\'s page in de, 360: a part made in the editor shows its photos, its two paragraphs, its lines, then its buttons; the part with only a button shows; nothing overlaps or runs wider',
      g.has && cmpSame(g.order, ['gphotos zg', 'note', 'note', 'glist', 'actions']) && /Gartenspiele/.test(g.text) && /Bitte danach zurück/.test(g.text) && /Bei Regen/.test(g.text) && cmpSame(g.btns, ['#s/markets', 'https://www.']) && g.two && !g.bad.length && !g.wide, JSON.stringify({ order: g.order, btns: g.btns, two: g.two, bad: g.bad }));
    await (await p.$('.mrow[data-id="part-1"]')).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SH, 'guest-part-de-360.png') });
    await p.screenshot({ path: join(SH, 'guest-page-de-360.png'), fullPage: true });
    served = JSON.parse(JSON.stringify(made)); served.site.modules = { ...(served.site.modules || {}), garbage: false };
    g = await look();
    ok('house guide, parts, the guest\'s page: Rubbish switched off, its buttons are not drawn (the kitchen\'s, a part with only that button is not shown); the other buttons stay', !g.two && !g.kitchen.includes('#s/garbage') && cmpSame(g.btns, ['#s/markets', 'https://www.']), JSON.stringify({ two: g.two, kitchen: g.kitchen, btns: g.btns }));
    ok('house guide, parts, the guest\'s page: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}
// Contacts' groups in the editor (3 Dec 2026, engine/src/modules/contacts/README.md rules 12 to 15, the audit's gap 3): a
// host makes here everything Ca La Kimberly's hand-written Emergencies page has. On the reference guide: each group's heading
// is a field with the guide's word; a group deleted with its contacts after one confirmation that says so; "+ Add a group"
// offers the known groups the guide does not have, then "Something else"; a known group goes where the order of urgency puts
// it, open on its first contact; a group of the host's own, its heading typed in the six languages; a heading renamed, then
// emptied (the guide's word back); a group moved; a contact's "Open 24 hours" switch hides and brings back its hours; its
// other link, a web address and its words (Ca La Kimberly's, a word of the guide, shown in the language edited; the host's
// own in six languages). The last group with contacts cannot go. The draft saved is read back. Nothing overlaps at 1280 px
// in English and at 360 px in French and Catalan. Then a guest's page with a host-made group in German at 360 px, and links
// that are no web address: nothing blanks the page. Pictures in shots/contacts-groups/.
async function gContactsGroups() {
  const SH = join(SHOTS, 'contacts-groups'); mkdirSync(SH, { recursive: true });
  const GAPP_DIR = join(ROOT, 'onboarding-site/g-app'), L = ['en', 'es', 'fr', 'ca', 'de', 'nl'], six = o => Object.fromEntries(L.map(l => [l, o[l] || o.en]));
  const W = Object.fromEntries(L.map(l => [l, JSON.parse(readFileSync(join(ROOT, `engine/src/i18n/${l}.json`), 'utf8'))]));
  const base = JSON.parse(JSON.stringify(E)); base.draft = null;
  const G0 = base.content.files.emergency.groups, ids0 = G0.map(g => g.id);
  const GS = i => `.cg[data-cg="${i}"]`, CARD = (gi, i) => `details.cmi[data-open="files/emergency/groups/${gi}/items/${i}"]`;
  const viewerOn = ctx => ctx.route(u => u.host === 'editor.test' && (atGuide(u.pathname) || u.pathname.startsWith('/g-app/')), route => { const u = new URL(route.request().url());
    if (atGuide(u.pathname)) return route.fulfill({ status: 200, contentType: 'text/html', body: readFileSync(join(GAPP_DIR, 'viewer.html'), 'utf8').replace('__GOOGLE_MAPS_BROWSER_KEY__', '') });
    const f = join(ROOT, 'onboarding-site', u.pathname); return existsSync(f) ? route.fulfill({ status: 200, contentType: ({ '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' })[(f.match(/\.\w+$/) || [''])[0]] || 'application/octet-stream', body: readFileSync(f) }) : route.fulfill({ status: 404, body: '' }); });
  const noPics = ctx => ctx.route(u => u.host !== 'editor.test' && /\.(jpe?g|png|webp)$/i.test(u.pathname), r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG4 }));
  const openCard = async (p, sel) => { await p.$eval(`${sel} > summary`, e => { e.scrollIntoView({ block: 'center' }); if (!e.parentElement.open) e.click(); }); await settle(p, 300); };
  const focused = p => p.evaluate(() => (document.activeElement || {}).dataset ? document.activeElement.dataset.p || '' : '');
  // Nothing overlaps in the step: the groups' tops and buttons, the open cards, the rows, the add list, a switch, the link fields.
  const clear = p => p.evaluate(() => { const hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1, bad = [];
    for (const box of document.querySelectorAll('.edz .cg, .edz .cg-top, .edz .cg-act, .edz details.cmi[open] .cmb, .edz details.cmi[open] .cmb .grid, .edz details.cmi > summary, .edz .rb-ready, .edz .rb-k, .edz .cm-swrow, .edz .chips, .edz .cm-times')) {
      const kids = [...box.children].filter(e => e.getClientRects().length && getComputedStyle(e).position !== 'absolute').map(e => [e, e.getBoundingClientRect()]);
      for (const [i, [e, r]] of kids.entries()) for (const [f, q] of kids.slice(i + 1)) if (hit(r, q)) bad.push(`${e.className || e.tagName} / ${f.className || f.tagName}`);
      for (const [e, r] of kids) if (r.right > box.getBoundingClientRect().right + 1) bad.push('out: ' + (e.className || e.tagName)); }
    for (const e of document.querySelectorAll('.edz .rb-k b, .edz .rb-k small, .edz .chip span, .edz label, .edz .lab, .edz .cm-sw-label, .edz .cmi > summary b, .edz .cg-act .btn')) if (e.scrollWidth > e.clientWidth + 1) bad.push('cut: ' + e.textContent.slice(0, 30));
    return { bad, wide: document.documentElement.scrollWidth > innerWidth }; });
  for (const [w, h, lang] of [[1280, 860, 'en'], [360, 780, 'fr'], [360, 780, 'ca']]) {
    const { ctx, p, errors } = await open(browser, base, w, h, { 'porta-lang-v1': lang }), tag = `contacts, groups, ${w} ${lang}`; await noPics(ctx);
    let last = null;
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { const q = route.request();
      if (q.method() === 'PATCH') { try { const j = JSON.parse(q.postData() || '{}'); if (j.draft && j.draft.content) last = j.draft; else if ('draft' in j && !j.draft) last = null; } catch (e) { /* not a draft */ } return route.fulfill({ status: 204, body: '' }); }
      return route.fallback(); });
    await p.goto(`http://editor.test/?lang=${lang}#contacts`); await ready(p); await settle(p, 800);
    const M = () => (last || { content: base.content }).content.files.emergency.groups;
    const el = [base.answers && base.answers.sourceLang, 'en'].find(x => x && (base.content.site.languages || ['en']).includes(x)) || (base.content.site.languages || ['en'])[0], word = id => W[el]['c_' + id];
    // Each group's heading is a field with the guide's word in the language edited; the hint never to add the host's number.
    const heads = await p.$$eval('.cg [data-cgtitle]', els => els.map(e => e.value));
    ok(`${tag}: one field per group, its heading the guide's word in the language edited (${el}), in the file's order`, cmpSame(heads, ids0.map(word)), JSON.stringify(heads));
    ok(`${tag}: the step says public services only, never the host's own number`, /never your own number|jamais votre propre numéro|mai el teu número/.test(await p.textContent('.edz')));
    // The reference guide's pharmacy: its other link, a word of the guide (dutyPharmacies), shown in the language edited.
    const hi = ids0.indexOf('health'), ph = G0[hi].items.findIndex(x => x.id === 'pharmacy');
    await openCard(p, CARD(hi, ph));
    const lk = await p.evaluate(s => { const c = document.querySelector(s); return { url: c.querySelector('[data-p$="/link/url"]').value, words: c.querySelector('[data-p$="/link/label"]').value, sw: c.querySelector('[data-calways]').getAttribute('aria-checked'), hours: !!c.querySelector('[data-addsch]') }; }, CARD(hi, ph));
    ok(`${tag}: a contact's card: its other link's web address and words (Ca La Kimberly's word of the guide, in ${el}), the 24 hours switch off and its hours shown`, lk.url === G0[hi].items[ph].link.url && lk.words === W[el].dutyPharmacies && lk.sw === 'false' && lk.hours, JSON.stringify(lk));
    const fields = await p.$$eval(`${CARD(hi, ph)} [data-p]`, els => [...new Set(els.map(e => e.dataset.p.split('/').slice(6).join('/').replace(/\/\d+(\/|$)/g, '/n$1')))]);
    ok(`${tag}: a contact's card has a field for each of Ca La Kimberly's: name, what, address, phone, web, hours, link`, ['name', 'what', 'address', 'phone', 'web', 'schedule/n/open', 'schedule/n/close', 'link/url', 'link/label'].every(k => fields.includes(k)) && !fields.some(k => /verify/.test(k)), fields.join());
    // The 24 hours switch: on, the hours are hidden (kept in the file), guests read Open 24 h; off, they come back.
    await p.click(`${CARD(hi, ph)} [data-calways]`); await settle(p, 300);
    const on = await p.evaluate(s => { const c = document.querySelector(s); return { sw: c.querySelector('[data-calways]').getAttribute('aria-checked'), hours: !!c.querySelector('[data-addsch]') }; }, CARD(hi, ph));
    await (await p.$(`${CARD(hi, ph)} [data-calways]`)).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SH, `editor-contact-24h-${w}-${lang}.png`) });
    await settle(p, 2300); const a24 = M()[hi].items[ph];
    await p.click(`${CARD(hi, ph)} [data-calways]`); await settle(p, 2500); const b24 = M()[hi].items[ph];
    const off = await p.evaluate(s => !!document.querySelector(s).querySelector('[data-addsch]'), CARD(hi, ph));
    ok(`${tag}: "Open 24 hours" on: always true, the hours hidden and kept; off: always gone, the hours back`, on.sw === 'true' && !on.hours && a24.always === true && cmpSame(a24.schedule, G0[hi].items[ph].schedule) && !('always' in b24) && off && cmpSame(b24.schedule, G0[hi].items[ph].schedule), JSON.stringify({ on, a24: [a24.always, a24.schedule], b24: [b24.always, b24.schedule], off }));
    await p.$eval(`${CARD(hi, ph)} > summary`, e => e.click()); await settle(p, 200);
    // A group deleted with its contacts, after one confirmation that says so.
    const pi = ids0.indexOf('police');
    await p.$eval(`${GS(pi)} .cg-act [data-cdel]`, e => e.scrollIntoView({ block: 'center' }));
    await p.screenshot({ path: join(SH, `editor-group-${w}-${lang}.png`) });
    await p.click(`${GS(pi)} .cg-act [data-cdel="files/emergency/groups/${pi}"]`); await settle(p, 300);
    const asked = await p.$eval(`${GS(pi)} .cg-act [data-cdel]`, e => e.textContent).catch(() => '');
    await p.click(`${GS(pi)} .cg-act [data-cdel="files/emergency/groups/${pi}"]`); await settle(p, 2500);
    let m = M();
    ok(`${tag}: "Delete this group" asks once, saying its contacts go too, then the group is gone with its contacts, the others kept`, /contacts go too|contacts partent aussi|contactes també/.test(asked) && cmpSame(m.map(g => g.id), ids0.filter(x => x !== 'police')), asked + ' ' + m.map(g => g.id));
    // "+ Add a group": the known groups the guide does not have, most urgent first, by their headings in the maker's language, then "Something else".
    await p.click('[data-cgaddopen]'); await settle(p, 300);
    const list = await p.$$eval('#cgAdd [data-cgadd]', els => els.map(e => [e.dataset.cgadd, e.querySelector('b').textContent.trim()]));
    ok(`${tag}: "+ Add a group" offers the known group the guide does not have, its heading in the maker's language, then "Something else"`, cmpSame(list.map(x => x[0]), ['police', '']) && list[0][1] === W[lang].c_police, JSON.stringify(list));
    const c0 = await clear(p); ok(`${tag}: the list of groups: nothing overlaps, no word cut, nothing wider than the screen`, !c0.bad.length && !c0.wide, c0.bad.join(' | '));
    await (await p.$('#cgAdd')).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SH, `editor-add-list-${w}-${lang}.png`) });
    // A known group: where the order of urgency puts it (before Town), no title of its own, open on its first contact, its name ready to type.
    await p.click('[data-cgadd="police"]'); await settle(p, 400);
    const at = ids0.filter(x => x !== 'police').indexOf('town'), f1 = await focused(p);
    await p.keyboard.type('Guardia Civil'); await settle(p, 2500);
    m = M(); const gp = m[at] || {};
    ok(`${tag}: a known group added before Town (most urgent first), no title of its own, open on its first contact, its name ready to type`, gp.id === 'police' && !('title' in gp) && m[at + 1].id === 'town' && f1 === `files/emergency/groups/${at}/items/0/name`
      && L.every(l => (gp.items[0].name || {})[l] === 'Guardia Civil') && await p.$eval(CARD(at, 0), d => d.open) && await p.$eval(`${GS(at)} [data-cgtitle]`, e => e.value) === word('police'), JSON.stringify({ ids: m.map(g => g.id), f1, gp: { ...gp, items: gp.items.length } }));
    ok(`${tag}: a group added leaves the list`, await (async () => { await p.click('[data-cgaddopen]'); await settle(p, 200); const l = await p.$$eval('#cgAdd [data-cgadd]', els => els.map(e => e.dataset.cgadd)); await p.click('[data-cgaddopen]'); await settle(p, 200); return cmpSame(l, ['']); })());
    // Its contact: open 24 hours, and a link of the host's own (a web address and its words, six languages).
    await p.click(`${CARD(at, 0)} [data-calways]`); await settle(p, 300);
    await p.fill(`${CARD(at, 0)} [data-p="files/emergency/groups/${at}/items/0/link/url"]`, 'https://www.guardiacivil.es/es/servicios/denuncia/'); await settle(p, 200);
    const noWords = await p.$eval(CARD(at, 0), c => c.textContent).catch(() => '');
    await p.fill(`${CARD(at, 0)} [data-p="files/emergency/groups/${at}/items/0/link/label"]`, 'Report online'); await settle(p, 2500);
    m = M(); const c1 = m[at].items[0];
    ok(`${tag}: a new contact: Open 24 hours, its other link's web address and its own words in the six languages`, c1.always === true && c1.link.url === 'https://www.guardiacivil.es/es/servicios/denuncia/' && L.every(l => c1.link.label[l] === 'Report online'), JSON.stringify(c1.link));
    await p.$eval(`${CARD(at, 0)} [data-p$="/link/label"]`, e => e.scrollIntoView({ block: 'center' }));
    await p.screenshot({ path: join(SH, `editor-contact-link-${w}-${lang}.png`) });
    await (await p.$(CARD(at, 0))).screenshot({ path: join(SH, `editor-contact-card-full-${w}-${lang}.png`) });
    const c2 = await clear(p); ok(`${tag}: a contact's card with its switch and link fields: nothing overlaps, no word cut, nothing wider than the screen`, !c2.bad.length && !c2.wide, c2.bad.join(' | '));
    // "Something else": a group of the host's own at the end, its heading typed first, in the six languages.
    await p.click('[data-cgaddopen]'); await settle(p, 300); await p.click('[data-cgadd=""]'); await settle(p, 400);
    const own = M().length === m.length ? m.length : m.length, f2 = await focused(p);
    const named = w === 1280 ? 'Boats and the harbour' : lang === 'fr' ? 'Bateaux et port' : 'Barques i port';
    await p.keyboard.type(named); await settle(p, 2500); m = M();
    ok(`${tag}: "Something else": a group of its own (id group-1) at the end, its heading ready to type and written in the six languages, its first contact open`, f2 === `files/emergency/groups/${own}/title` && m[own].id === 'group-1' && L.every(l => m[own].title[l] === named) && m[own].items.length === 1 && await p.$eval(CARD(own, 0), d => d.open), f2 + ' ' + JSON.stringify(m.map(g => g.id)));
    // A known group renamed: its own title in the six languages; emptied: the title goes, the guide's word is back.
    await p.fill(`${GS(hi)} [data-cgtitle]`, 'Doctors and pharmacy'); await settle(p, 2500); m = M();
    const ren = cmpSame(m[hi].title, six({ en: 'Doctors and pharmacy' }));
    await p.fill(`${GS(hi)} [data-cgtitle]`, ''); await settle(p, 2500); m = M();
    ok(`${tag}: a known group renamed: its own title in the six languages; emptied: no title, the guide's word back`, ren && m[hi].id === 'health' && !('title' in m[hi]), JSON.stringify(m[hi].title));
    // A group moved down, then back up; its open card follows it.
    const ids1 = m.map(g => g.id);
    await p.click(`${GS(0)} [data-cgmove="0"][data-dir="1"]`); await settle(p, 2500); m = M();
    const down = cmpSame(m.map(g => g.id), [ids1[1], ids1[0], ...ids1.slice(2)]);
    await p.click(`${GS(1)} [data-cgmove="1"][data-dir="-1"]`); await settle(p, 2500); m = M();
    ok(`${tag}: a group moved down, then up again`, down && cmpSame(m.map(g => g.id), ids1) && await p.$eval(`${GS(0)} [data-cgmove][data-dir="-1"]`, e => e.disabled), JSON.stringify(m.map(g => g.id)));
    const c3 = await clear(p); ok(`${tag}: after it all: nothing overlaps, nothing wider than the screen`, !c3.bad.length && !c3.wide, c3.bad.join(' | '));
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // The last group with contacts cannot go (rule 10): 112 alone and an empty Health group, as the minimum gives them.
  { const g2 = JSON.parse(JSON.stringify(base)), urgent = G0.find(g => g.id === 'urgent');
    g2.content.files.emergency.groups = [{ id: 'urgent', items: [urgent.items[0]] }, { id: 'health', items: [] }];
    const { ctx, p, errors } = await open(browser, g2, 1280, 860, { 'porta-lang-v1': 'en' }); await noPics(ctx);
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => route.request().method() === 'PATCH' ? route.fulfill({ status: 204, body: '' }) : route.fallback());
    await p.goto('http://editor.test/?lang=en#contacts'); await ready(p); await settle(p, 800);
    const s = await p.evaluate(() => [...document.querySelectorAll('.cg')].map(c => ({ del: !!c.querySelector('.cg-act [data-cdel]'), text: c.innerText })));
    ok('contacts, groups: the last group with contacts has no delete button and says why; the empty group can go, and says guests do not see it', !s[0].del && /This group stays/.test(s[0].text) && s[1].del && /guests do not see this group/.test(s[1].text), JSON.stringify(s.map(x => x.del)));
    await p.screenshot({ path: join(SH, 'editor-last-group-1280-en.png'), fullPage: true });
    ok('contacts, groups, last group: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // The guest's page in German at 360 px: a host-made group (its own heading, a contact open 24 h, a contact with hours, a
  // link with the host's words); links that are no web address and a link with no words are not drawn, a group with no named
  // contact is not shown, and the page stays.
  { const { ctx, p, errors } = await open(browser, base, 360, 780); await noPics(ctx); await viewerOn(ctx);
    const made = JSON.parse(JSON.stringify(base.content)), gr = made.files.emergency.groups;
    gr.push({ id: 'group-1', title: six({ en: 'Boats and the harbour', de: 'Boote und Hafen' }), items: [
      { id: 'c1', phone: '900202202', always: true, name: six({ en: 'Sea rescue', de: 'Seenotrettung' }), what: six({ en: 'Someone in trouble at sea.', de: 'Jemand ist auf See in Not.' }), link: { url: 'https://www.salvamentomaritimo.es/', label: six({ en: 'Safety at sea', de: 'Sicherheit auf See' }) } },
      { id: 'c2', phone: '977 00 00 00', address: 'Port, Torredembarra', name: six({ en: 'Harbour office', de: 'Hafenbüro' }), what: six({ en: 'Moorings and lost things on the quay.', de: 'Liegeplätze und Fundsachen am Kai.' }), schedule: [{ days: ['mon', 'tue', 'wed', 'thu', 'fri'], open: '09:00', close: '14:00' }],
        link: { url: 'www.no-scheme.es', label: six({ en: 'Not a web address' }) } },
      { id: 'c3', name: six({ en: 'Boat hire', de: 'Bootsverleih' }), what: six({ en: 'Small boats by the hour.', de: 'Kleine Boote stundenweise.' }), link: { url: '', label: 'dutyPharmacies' } },
      { id: 'c4', name: six({ en: 'Diving club', de: 'Tauchclub' }), link: { url: 'https://example.org/', label: six({ en: '' }) } }] });
    gr.push({ id: 'group-2', title: six({ en: 'Nothing yet', de: 'Noch nichts' }), items: [{ id: 'c5', name: six({ en: '' }) }] });
    await ctx.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/guides'), route => json(route, [{ content: made, theme: base.theme, status: 'published' }]));
    await p.goto(`http://editor.test/${base.slug}?lang=de#s/emergency`); await p.waitForSelector('.cgroup', { timeout: 15000 }).catch(() => {}); await settle(p, 800);
    const g = await p.evaluate(() => { const s = document.querySelector('.cgroup[data-g="group-1"]'), hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1, bad = [];
      for (const box of document.querySelectorAll('.cgroup .crow, .cgroup .ctx, .cgroup .clinks')) { const kids = [...box.children].filter(e => e.getClientRects().length).map(e => [e, e.getBoundingClientRect()]);
        for (const [i, [e, x]] of kids.entries()) for (const [f, q] of kids.slice(i + 1)) if (hit(x, q)) bad.push(`${e.className || e.tagName} / ${f.className || f.tagName}`); }
      return { groups: [...document.querySelectorAll('.cgroup')].map(x => x.dataset.g), head: s ? (s.querySelector('.section-h') || {}).textContent : null,
        rows: s ? [...s.querySelectorAll('.crow')].map(r => ({ name: r.querySelector('b').textContent, st: (r.querySelector('.chours .st') || {}).textContent || '', when: !!r.querySelector('.chours .when'), links: [...r.querySelectorAll('.clinks a')].map(a => [a.textContent, a.getAttribute('href')]) })) : [],
        bad, wide: document.documentElement.scrollWidth > innerWidth }; });
    const r = Object.fromEntries(g.rows.map(x => [x.name, x]));
    ok('contacts, groups, the guest\'s page in de, 360: the host\'s group under its own heading, after the guide\'s groups; a group with no named contact is not shown',
      g.head === 'Boote und Hafen' && cmpSame(g.groups, [...ids0, 'group-1']), JSON.stringify({ head: g.head, groups: g.groups }));
    ok('contacts, groups, the guest\'s page: a contact open 24 h reads the guide\'s word, its link the host\'s words; a contact with hours shows its week',
      r.Seenotrettung && r.Seenotrettung.st === W.de.open24 && cmpSame(r.Seenotrettung.links, [['Sicherheit auf See', 'https://www.salvamentomaritimo.es/']]) && r['Hafenbüro'] && r['Hafenbüro'].when && !!r['Hafenbüro'].st, JSON.stringify(g.rows));
    ok('contacts, groups, the guest\'s page: a link that is no web address, an empty one and one with no words are not drawn; their contacts stay (rule 11)',
      r['Hafenbüro'] && !r['Hafenbüro'].links.some(x => /no-scheme/.test(x[1])) && r.Bootsverleih && !r.Bootsverleih.links.length && r.Tauchclub && !r.Tauchclub.links.length, JSON.stringify(g.rows.map(x => x.links)));
    ok('contacts, groups, the guest\'s page: nothing overlaps, nothing wider than the screen', !g.bad.length && !g.wide, g.bad.join(' | '));
    await (await p.$('.cgroup[data-g="group-1"]')).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SH, 'guest-group-de-360.png') });
    await p.screenshot({ path: join(SH, 'guest-page-de-360.png'), fullPage: true });
    ok('contacts, groups, the guest\'s page: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}
// What only the host knows, in three steps (Yohann, 25 Nov 2026, testing the builder in Spanish: "one for garbage, and then
// another one for the rest, and then we should have a transportation section"; one step "Only you know" from 29 Oct to 1 Dec
// 2026): Rubbish, Getting around, Only you know, in that order after Eat and drink, each with its own address, status, place
// in the counter, Next and Back, and the phone showing its page; the local tips moved from Eat and drink to Only you know
// (same answer); an old draft with the one step done, an old address (#known); Review and send. Spanish and French, 1280
// and 360 px. Pictures in shots/known-split/ (and SPLIT_SHOTS, when set).
async function gKnownSplit() {
  const DIR = join(SHOTS, 'known-split'); mkdirSync(DIR, { recursive: true });
  const shot = async (p, name, o = {}) => { await p.screenshot({ path: join(DIR, name), ...o }); if (env.SPLIT_SHOTS) { mkdirSync(env.SPLIT_SHOTS, { recursive: true }); await p.screenshot({ path: join(env.SPLIT_SHOTS, name), ...o }); } };
  const clean = (more = {}) => { const a = { ...B.answers, taxi: '', localTips: '', ...more }; for (const k of ['taxis', 'apps', '_taxisTouched', '_appsTouched', 'rubbishSpots', 'rubbishPlan', 'rubbishTime', 'rubbishNotes']) if (!(k in more)) delete a[k]; return { ...B, answers: a }; };
  const T = { es: { rub: 'Basura y reciclaje', tr: 'Cómo moverse', only: 'Lo que solo tú sabes', done: 'Hecho', later: 'Más tarde' }, fr: { rub: 'Poubelles et tri', tr: 'Se déplacer', only: 'Ce que vous seul savez', done: 'Terminé', later: 'Plus tard' } };
  const steps = async (p, w) => { if (w > 900) return p.$$eval('.rail a.si', els => els.map(e => ({ h: e.getAttribute('href'), t: e.querySelector('.st').textContent, l: e.querySelector('.sl').textContent })));
    await p.click('#openSteps'); await p.waitForSelector('.sheet .si', { timeout: 3000 }).catch(() => {});
    const r = await p.$$eval('.sheet a.si', els => els.map(e => ({ h: e.getAttribute('href'), t: e.querySelector('.st').textContent, l: e.querySelector('.sl').textContent }))); await p.click('.sheet-x'); await settle(p, 150); return r; };
  const bar = p => p.evaluate(() => ({ n: +((document.querySelector('#openSteps b') || {}).textContent || 0), of: ((document.getElementById('openSteps') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    back: (document.querySelector('#navbar a.nb.ghost') || { getAttribute: () => null }).getAttribute('href'), next: (document.querySelector('#navbar .nbin > :last-child') || { getAttribute: () => null }).getAttribute('href') }));
  const phoneH = p => inPhone(p, d => ((d.querySelector('.pv-page h2') || {}).textContent || '').trim());
  const clear = (p, sel) => boxClear(p, sel, 'h1, h2, p, .lab, .hint, .chip span, .pill, b, small');
  for (const [w, h, lang] of [[1280, 860, 'es'], [360, 780, 'es'], [1280, 860, 'fr'], [360, 780, 'fr']]) {
    const t = T[lang], tag = `three steps, ${lang}, ${w} px`;
    const { ctx, p, errors } = await open(browser, clean(), w, h, { 'porta-lang-v1': lang });
    // An old address: the first of the three that needs the host.
    await p.goto('http://editor.test/#known'); await ready(p); await settle(p, 500);
    ok(`${tag}: the old address #known lands on Rubbish, the first of the three that needs the host`, (await p.evaluate(() => location.hash)) === '#rubbish' && (await textNow(p, '.mhead h1')) === t.rub, await p.evaluate(() => location.hash));
    const L = await steps(p, w), hs = L.map(x => x.h), i = hs.indexOf('#rubbish');
    ok(`${tag}: the three in order after Eat and drink, with their own names, under "Needs you"`, i > 0 && hs[i - 1] === '#favourites' && hs[i + 1] === '#transport' && hs[i + 2] === '#onlyyou' && L[i].t === t.rub && L[i + 1].t === t.tr && L[i + 2].t === t.only && !hs.includes('#known'), L.slice(i - 1, i + 3).map(x => x.h + ' ' + x.t + ' ' + x.l).join(' | '));
    ok(`${tag}: each has its own status (Rubbish seen and empty: "${t.later}"; the other two not opened yet)`, L[i].l === t.later && L[i + 1].l !== t.done && L[i + 2].l !== t.done && L[i + 1].l !== '' && L[i + 2].l !== '', L.slice(i, i + 3).map(x => x.l).join(' | '));
    // Next and Back across the three, and the counter.
    const b1 = await bar(p);
    ok(`${tag}: Rubbish is step ${i + 1} of ${L.length} in the counter (Review and send the last), Back to Eat and drink, Later to Getting around`, b1.n === i + 1 && b1.back === '#favourites' && b1.next === '#transport' && new RegExp(`\\b${L.length}$`).test(b1.of), JSON.stringify(b1));
    ok(`${tag}: Rubbish asks how it is collected, and nothing overlaps or breaks a word`, (await p.$$eval('.rubbish-page .card .f', els => els.length)) === 1 && !(await clear(p, '.rubbish-page .col')).length, (await clear(p, '.rubbish-page .col')).join('; '));
    if (w > 900) ok(`${tag}: the phone beside Rubbish shows the rubbish page`, (await phoneH(p)) === t.rub, await phoneH(p));
    await shot(p, `rubbish-${lang}-${w}.png`, { fullPage: w < 900 });
    if (w > 900 && lang === 'es') await shot(p, `rail-${lang}-${w}.png`, { clip: await p.$eval('.rail', e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }) });
    await p.click('#navbar .nbin > :last-child'); await settle(p, 400);
    const b2 = await bar(p);
    ok(`${tag}: Getting around comes next, step ${i + 2}, Back to Rubbish, on to Only you know`, (await p.evaluate(() => location.hash)) === '#transport' && b2.n === i + 2 && b2.back === '#rubbish' && b2.next === '#onlyyou' && (await textNow(p, '.mhead h1')) === t.tr, JSON.stringify(b2));
    ok(`${tag}: Getting around holds the taxi, and nothing overlaps or breaks a word`, !!(await p.$('.transport-page [data-k="taxi"]')) && !(await clear(p, '.transport-page .col')).length, (await clear(p, '.transport-page .col')).join('; '));
    if (w > 900) ok(`${tag}: the phone beside Getting around shows its page`, (await phoneH(p)) === t.tr, await phoneH(p));
    await shot(p, `transport-${lang}-${w}.png`, { fullPage: w < 900 });
    await p.click('#navbar .nbin > :last-child'); await settle(p, 400);
    const b3 = await bar(p);
    ok(`${tag}: Only you know comes last of the three, step ${i + 3}, Back to Getting around`, (await p.evaluate(() => location.hash)) === '#onlyyou' && b3.n === i + 3 && b3.back === '#transport' && (await textNow(p, '.mhead h1')) === t.only, JSON.stringify(b3));
    await p.goBack(); await settle(p, 400);
    ok(`${tag}: the browser's back button goes back to Getting around`, (await p.evaluate(() => location.hash)) === '#transport');
    await p.goForward(); await settle(p, 400);
    if (w > 900) ok(`${tag}: the phone beside Only you know shows the Wi-Fi`, !!(await inPhone(p, d => !!d.querySelector('.wsheet'))));
    // The local tips: last part of Only you know, the same answer as before.
    const parts = await p.$$eval('.kn-part', els => els.map(e => e.dataset.part));
    ok(`${tag}: Only you know holds Wi-Fi, arrival and the local tips, the tips last`, cmpSame(parts, ['wifi', 'arrival', 'tips']), parts.join(' '));
    await p.fill('[data-k="localTips"]', 'Le marché est plus calme avant 10 h.'); await settle(p, 1300);
    ok(`${tag}: the local tips typed in Only you know are the same answer (localTips)`, (await stored(p)).localTips === 'Le marché est plus calme avant 10 h.');
    if (w > 900) ok(`${tag}: the phone shows the tips as typed`, /plus calme avant 10/.test((await inPhone(p, d => d.body.textContent)) || ''));
    ok(`${tag}: nothing in Only you know overlaps or breaks a word`, !(await clear(p, '.known-page .col')).length, (await clear(p, '.known-page .col')).join('; '));
    await shot(p, `onlyyou-${lang}-${w}.png`, { fullPage: w < 900 });
    await go(p, '#favourites'); await settle(p, 300);
    ok(`${tag}: Eat and drink holds places only, no local tips field`, !(await p.$('[data-k="localTips"]')) && !!(await p.$('[data-pladd="favEat"]')));
    await shot(p, `favourites-${lang}-${w}.png`, { fullPage: w < 900 });
    // Review and send: the two still empty are listed by their own names; the old step is nowhere.
    await go(p, '#send'); await settle(p, 400);
    const rv = await p.$$eval('.rv-open:not(.rv-nn) a', as => as.map(a => [a.getAttribute('href'), a.textContent]));
    ok(`${tag}: Review and send lists Rubbish and Getting around by their names, not Only you know's old step`, rv.some(([x, y]) => x === '#rubbish' && y === t.rub) && rv.some(([x, y]) => x === '#transport' && y === t.tr) && !rv.some(([x]) => x === '#known'), rv.map(x => x.join(' ')).join(' | '));
    await shot(p, `send-${lang}-${w}.png`, { fullPage: w < 900 });
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // An old draft with the one step marked done: the three are done, and #known then lands on Rubbish.
  { const { ctx, p, errors } = await open(browser, clean({ _done: { listing: true, known: true }, _seen: ['known'], _last: 'known' }), 1280, 860);
    await p.goto('http://editor.test/#known'); await ready(p); await settle(p, 500);
    const L = await steps(p, 1280), st = id => (L.find(x => x.h === id) || {}).l;
    ok('three steps, an old draft with "Only you know" done: the three read Done', st('#rubbish') === 'Done' && st('#transport') === 'Done' && st('#onlyyou') === 'Done', ['#rubbish', '#transport', '#onlyyou'].map(st).join(' | '));
    ok('three steps, an old draft with all three done: #known lands on Rubbish', (await p.evaluate(() => location.hash)) === '#rubbish');
    const A1 = await stored(p);
    ok('three steps, an old draft: kept as the three steps, the old one gone, nothing else changed', A1._done && A1._done.rubbish && A1._done.transport && A1._done.onlyyou && !('known' in A1._done) && !(A1._seen || []).includes('known'), JSON.stringify({ done: A1._done, seen: A1._seen }));
    ok('three steps, an old draft: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // An old draft partly done (the one step seen, the Wi-Fi given, rubbish answered): each of the three by what it holds;
  // #known lands on the first that still needs the host (Getting around).
  { const { ctx, p, errors } = await open(browser, clean({ _seen: ['known'], wifiName: 'Old wifi', wifiPassword: 'old-pass', rubbishMode: 'Shared containers in the street' }), 1280, 860);
    await p.goto('http://editor.test/#known'); await ready(p); await settle(p, 500);
    const L = await steps(p, 1280), st = id => (L.find(x => x.h === id) || {}).l;
    ok('three steps, an old draft partly done: Rubbish Done, Getting around Later, Only you know 1 of 3 done', st('#rubbish') === 'Done' && st('#transport') === 'Later' && st('#onlyyou') === '1 of 3 done', ['#rubbish', '#transport', '#onlyyou'].map(st).join(' | '));
    ok('three steps, an old draft partly done: #known lands on Getting around, the first that needs the host', (await p.evaluate(() => location.hash)) === '#transport', await p.evaluate(() => location.hash));
    const A1 = await stored(p);
    ok('three steps, an old draft partly done: the answers keep their keys', A1.wifiName === 'Old wifi' && A1.rubbishMode === 'Shared containers in the street');
    ok('three steps, an old draft partly done: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}
async function gNightlifeColours() {
  // A list with a named entry is live, and Eat and drink can be added in the editor (22 Nov 2026, editor.js cmListsLive).
  const lastSecs = saved => { for (const b of saved.slice().reverse()) { try { const j = JSON.parse(b), c = (j.draft || {}).content || j.content; if (c && c.files && c.files.sections) return c; } catch (e) { /* not a save */ } } return null; };
  const patches = async (ctx, saved) => ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { if (route.request().method() !== 'PATCH') return route.fallback(); saved.push(route.request().postData() || ''); return route.fulfill({ status: 204, body: '' }); });
  // Attractions written "soon" by the build (a host who kept no card): a place added by hand, once named, makes it live.
  { const files = { ...E.content.files, todo: { ...E.content.files.todo, items: [] }, sections: { ...E.content.files.sections, sections: E.content.files.sections.sections.map(x => x.id === 'todo' ? { ...x, status: 'soon' } : x) } };
    const { ctx, p, errors } = await open(browser, { ...E, draft: null, content: { ...E.content, files } }, 1280, 860); const saved = []; await patches(ctx, saved);
    await p.goto('http://editor.test/#todo'); await ready(p); await settle(p, 400);
    ok('editor, an empty list: it says when guests will see it', /Guests see this part of the guide once it holds a place/.test(await p.textContent('.cm-list').catch(() => '')));
    await p.click('[data-addit="files/todo/items"]'); await settle(p, 1700);
    const c0 = lastSecs(saved), st = c => ((c.files.sections.sections.find(x => x.id === 'todo') || {}).status);
    ok('editor, added by hand: a place with no name yet leaves Attractions as it was ("soon")', !!c0 && st(c0) === 'soon' && c0.files.todo.items.length === 1, c0 ? st(c0) : 'no save');
    const field = 'details.cmi[open] [data-p$="/name"]'; await p.click(field); await p.locator(field).pressSequentially('Castell de Prova', { delay: 12 }); await p.keyboard.press('Tab'); await settle(p, 1900);
    const c1 = lastSecs(saved);
    ok('editor, added by hand: once it has a name, Attractions is live for guests', !!c1 && st(c1) === 'live' && /Castell de Prova/.test(JSON.stringify(c1.files.todo.items[0].name)), c1 ? `${st(c1)} ${JSON.stringify(c1.files.todo.items[0].name)}` : 'no save');
    ok('editor, added by hand: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // A guide built with no restaurant: no file, no section, the switch off. Eat and drink is a step all the same; its section
  // comes with its first named place, at its place in the guide's order, never before.
  { const files = { ...E.content.files, sections: { ...E.content.files.sections, sections: E.content.files.sections.sections.filter(x => x.id !== 'restaurants') } }; delete files.restaurants;
    const G = { ...E, draft: null, content: { ...E.content, files, site: { ...E.content.site, modules: { ...E.content.site.modules, restaurants: false } } } };
    for (const [w, h] of [[1280, 860], [360, 780]]) {
      const { ctx, p, errors } = await open(browser, G, w, h); const saved = []; await patches(ctx, saved);
      await p.goto('http://editor.test/#sections'); await ready(p); await settle(p, 400);
      ok(`editor, no restaurant yet (${w} px): Guide sections does not list Eat and drink (no switch with nothing behind it)`, !(await p.$('[data-cmod="restaurants"]')) && !!(await p.$('[data-cmod="todo"]')));
      await go(p, '#restaurants'); await settle(p, 400);
      ok(`editor, no restaurant yet (${w} px): Eat and drink is a step, empty, with its Add button`, (await p.evaluate(() => location.hash)) === '#restaurants' && !!(await p.$('[data-addit="files/restaurants/items"]')) && /Guests see this part of the guide once it holds a place/.test(await p.textContent('.cm-list').catch(() => '')));
      await p.screenshot({ path: join(SHOTS, `editor-eat-empty-${w}.png`) });
      ok(`editor, no restaurant yet (${w} px): nothing overlaps, no page wider than the screen`, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
      if (w === 1280) {
        await p.$eval('[data-addit="files/restaurants/items"]', e => e.scrollIntoView({ block: 'center' })); await p.click('[data-addit="files/restaurants/items"]'); await settle(p, 1700);
        const c0 = lastSecs(saved), ids = c => c.files.sections.sections.map(x => x.id);
        ok('editor, no restaurant yet: adding a place switches Eat and drink on, and with no name yet it makes no section (guests get no empty tile)', !!c0 && !ids(c0).includes('restaurants') && c0.site.modules.restaurants === true, c0 ? ids(c0).join(', ') + ' ' + c0.site.modules.restaurants : 'no save');
        const field = 'details.cmi[open] [data-p$="/name"]'; await p.click(field); await p.locator(field).pressSequentially('Bar de Prova', { delay: 12 }); await p.keyboard.press('Tab'); await settle(p, 1900);
        const c1 = lastSecs(saved), row = c1 && c1.files.sections.sections.find(x => x.id === 'restaurants'), i1 = c1 ? ids(c1) : [];
        ok('editor, no restaurant yet: its first named place makes the section, live, switched on, before Attractions', !!row && row.status === 'live' && row.kind === 'spots' && row.labelKey === 'barsRestaurants' && c1.site.modules.restaurants === true && i1.indexOf('restaurants') === i1.indexOf('todo') - 1 && c1.files.restaurants.items.length === 1, JSON.stringify(row) + ' ' + i1.join(', '));
        await go(p, '#sections'); await settle(p, 400); const box = await p.$('[data-cmod="restaurants"]');
        ok('editor, no restaurant yet: once its section exists, Guide sections lists Eat and drink, on', !!box && (await box.isChecked()));
      }
      ok(`editor, no restaurant yet (${w} px): no page errors`, !errors.length, errors.join(' | '));
      await ctx.close(); } }
  // Local events written "soon" (a guide built with no events research): an event added by hand, once named, makes it live.
  { const files = { ...E.content.files, events: { ...E.content.files.events, items: [] }, sections: { ...E.content.files.sections, sections: E.content.files.sections.sections.map(x => x.id === 'events' ? { ...x, status: 'soon' } : x) } };
    const { ctx, p, errors } = await open(browser, { ...E, draft: null, content: { ...E.content, files } }, 1280, 860); const saved = []; await patches(ctx, saved);
    await p.goto('http://editor.test/#events'); await ready(p); await settle(p, 400);
    await p.$eval('[data-addit="files/events/items"]', e => e.scrollIntoView({ block: 'center' })); await p.click('[data-addit="files/events/items"]'); await settle(p, 1700);
    const st = c => c && ((c.files.sections.sections.find(x => x.id === 'events') || {}).status), c0 = lastSecs(saved);
    const field = 'details.cmi[open] [data-p$="/name"]'; await p.click(field); await p.locator(field).pressSequentially('Festa de Prova', { delay: 12 }); await p.keyboard.press('Tab'); await settle(p, 1900);
    ok('editor, added by hand: an event with no name leaves Local events "soon"; named, it is live', st(c0) === 'soon' && st(lastSecs(saved)) === 'live', `${st(c0)} > ${st(lastSecs(saved))}`);
    ok('editor, an event added by hand: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // A host who switched Eat and drink off keeps it off: named places in the file and no section's row are not turned
  // into a section by another change in the editor.
  { const files = { ...E.content.files, sections: { ...E.content.files.sections, sections: E.content.files.sections.sections.filter(x => x.id !== 'restaurants') } };
    const G = { ...E, draft: null, content: { ...E.content, files, site: { ...E.content.site, modules: { ...E.content.site.modules, restaurants: false, nightlife: false } } } };
    const { ctx, p, errors } = await open(browser, G, 1280, 860); const saved = []; await patches(ctx, saved);
    await p.goto('http://editor.test/#sections'); await ready(p); await settle(p, 400);
    await p.$eval('[data-cmod="nightlife"]', e => e.closest('label').scrollIntoView({ block: 'center' })); await p.click('[data-cmod="nightlife"]', { force: true }); await settle(p, 1700);
    const c = lastSecs(saved);
    ok('editor: a list that is switched off is never made a section by another change (its places stay, no row, still off)', !!c && !c.files.sections.sections.some(x => x.id === 'restaurants') && c.site.modules.restaurants === false && c.site.modules.nightlife === true && c.files.restaurants.items.length > 0, c ? JSON.stringify(c.site.modules) : 'no save');
    ok('editor, a switched-off list: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // Nightlife (29 Oct 2026): optional and off in Ca La Kimberly; switched on in Guide sections, its first place makes its
  // section, right after Attractions.
  { const off = { ...E, content: { ...E.content, site: { ...E.content.site, modules: { ...E.content.site.modules, nightlife: false } } } };   // whatever the live guide has switched on today
    const { ctx, p, errors } = await open(browser, off, 1280, 860);
    const saved = []; await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { if (route.request().method() !== 'PATCH') return route.fallback(); saved.push(route.request().postData() || ''); return route.fulfill({ status: 204, body: '' }); });
    await p.goto('http://editor.test/#sections'); await ready(p); await settle(p, 400);
    const rail = () => p.$$eval('.rail a.si .st', els => els.map(e => e.textContent));
    const box = await p.$('[data-cmod="nightlife"]');
    ok('editor: Nightlife is in Guide sections, off for Ca La Kimberly, and not among its steps', !!box && !(await box.isChecked()) && !(await rail()).includes('Nightlife'));
    await p.$eval('[data-cmod="nightlife"]', e => e.closest('label').scrollIntoView({ block: 'center' })); await p.click('[data-cmod="nightlife"]', { force: true }); await settle(p, 500);
    const r = await rail();
    ok('editor: switched on, the Nightlife step comes right after Eat and drink (as in the builder)', r.indexOf('Nightlife') === r.indexOf('Eat and drink') + 1, r.join(' > '));
    await go(p, '#nightlife'); await p.$eval('[data-addit="files/nightlife/items"]', e => e.scrollIntoView({ block: 'center' })).catch(() => {}); await p.click('[data-addit="files/nightlife/items"]').catch(() => {}); await settle(p, 3000);
    let ids = []; for (const b of saved.slice().reverse()) { try { const j = JSON.parse(b), c = (j.draft || {}).content || j.content || {}; ids = (((c.files || {}).sections || {}).sections || []).map(x => x.id); if (ids.length) break; } catch (e) { /* not a save */ } }
    ok('editor: the first place makes the Nightlife section, right after Attractions (things to do)', ids.indexOf('nightlife') === ids.indexOf('todo') + 1 && ids.indexOf('todo') >= 0, ids.join(', '));
    ok('editor, Nightlife: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // The look, Colours: Bauhaus is chosen until another is picked, and the chosen one stays highlighted; a picture's world.
  { const { ctx, p, errors } = await open(browser, E, 360, 780);
    await ctx.route(/\.(jpe?g|png|webp)(\?.*)?$/i, route => route.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: PNG4 }));
    const saved = []; await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { if (route.request().method() !== 'PATCH') return route.fallback(); saved.push(route.request().postData() || ''); return route.fulfill({ status: 204, body: '' }); });
    await p.goto('http://editor.test/#look'); await ready(p); await settle(p, 300);
    const pressed = () => p.$eval('#cm_worlds input:checked', e => e.value).catch(() => '');
    const first = await pressed();
    await p.click('#lk_world_cover', { force: true }); await settle(p, 1200);
    const second = await pressed();
    await p.click('#lk_world_bauhaus', { force: true }); await settle(p, 1200);
    const third = await pressed();
    ok('editor, Colours: Bauhaus is selected at first, the picked one after, and back', first === 'bauhaus' && second === 'cover' && third === 'bauhaus', `${first} -> ${second} -> ${third}`);
    await p.click('#lk_world_cover', { force: true }); await settle(p, 1800); await p.screenshot({ path: join(SHOTS, 'editor-colours-360.png') });
    const last = (() => { try { return JSON.parse(saved[saved.length - 1] || '{}').draft.theme; } catch (e) { return {}; } })();
    ok('editor, Colours: the picture\'s colours are a world of the engine\'s ({ base, roles as #RRGGBB }), from the cover', !!last.world && typeof last.world === 'object' && /^(bauhaus|sea|country|tropical|night|stone)$/.test(last.world.base) && Object.entries(last.world).every(([k, v]) => k === 'base' || /^#[0-9A-F]{6}$/.test(v)) && last.worldFrom === 'cover', JSON.stringify(last.world));
    ok('editor, Colours: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  { const { ctx, p } = await open(browser, E, 360, 780);
    await p.goto('http://editor.test/#guide'); await ready(p); await settle(p, 400);
    ok('editor, 360 px: no phone is loaded (it is hidden on small screens)', !(await p.$('#cmPhoneFrame')) && !(ctx.viewer || 0));
    await ctx.close(); }
}
// The look, Colours (proposal 4, part 4, 14 Nov 2026): one row of small phones, one per colour world, in the builder and the
// editor; a tap picks, the phone shows it. A picture's world is read by the engine's own rule (picture-world.js).
// A new guide starts in its cover picture's colours (17 Nov 2026), a guide already sent keeps what it has.
async function gLookWorlds() {
  const WORLDS = ['bauhaus', 'sea', 'country', 'tropical', 'night', 'stone'], HEX = /^#[0-9A-F]{6}$/;
  const PAPER = { bauhaus: 'rgb(243, 238, 227)', sea: 'rgb(243, 241, 234)', country: 'rgb(241, 234, 219)', tropical: 'rgb(251, 243, 228)', night: 'rgb(239, 237, 244)', stone: 'rgb(242, 240, 235)' };   // each world's page colour (engine/src/worlds.js)
  const TEAL = pngOf([[0, 128, 128], [0, 128, 128], [0, 128, 128], [240, 200, 60]]);
  const coverKey = String(B.answers.coverUrl || '').split('?')[0], other = (B.answers.listingPhotos || []).map(x => String(x).split('?')[0]).find(x => x && x !== coverKey);
  // Pictures: the listing's cover in four colours, any other photo teal; broken: not a picture (it cannot be read: the same
  // answer as a picture without CORS, which a faked answer here does not reproduce, Chromium reading it all the same).
  const pictures = (ctx, broken = false, body = u => u.includes(coverKey) ? PNG4 : TEAL) => ctx.route(/\.(jpe?g|png|webp)(\?.*)?$/i, route => { const u = route.request().url();
    return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: broken ? Buffer.from('89504e470d0a1a0a', 'hex') : body(u) }); });
  const row = p => p.$$eval('.wps input[name="world"]', els => els.map(e => e.value)).catch(() => []);
  const checked = p => p.$eval('.wps input:checked', e => e.value).catch(() => '');
  const paper = p => inPhone(p, d => getComputedStyle(d.querySelector('.pv')).backgroundColor);
  // Nothing in the row overlaps, every label within its phone's width, no word broken across lines, "Welcome" whole.
  const rowClear = p => p.evaluate(() => {
    const out = [], R = e => e.getBoundingClientRect(), ph = [...document.querySelectorAll('.wps .wp')]; if (!ph.length) return ['no row'];
    for (let i = 0; i < ph.length; i++) for (let j = i + 1; j < ph.length; j++) { const a = R(ph[i]), b = R(ph[j]); if (a.right > b.left + 0.5 && b.right > a.left + 0.5 && a.bottom > b.top + 0.5 && b.bottom > a.top + 0.5) out.push(`phones ${i} and ${j} overlap`); }
    for (const w of ph) {
      const b = w.querySelector('b'), box = R(w), name = b.textContent, t = b.firstChild, g = document.createRange();
      g.selectNodeContents(b); for (const r of g.getClientRects()) if (r.left < box.left - 0.5 || r.right > box.right + 0.5) out.push(`"${name}" wider than its phone`);
      if (R(b).top < R(w.querySelector('.wp-ph')).bottom - 0.5) out.push(`"${name}" under its phone`);
      if (t && t.nodeType === 3) for (const m of t.data.matchAll(/\S+/g)) { g.setStart(t, m.index); g.setEnd(t, m.index + m[0].length); const lines = new Set([...g.getClientRects()].map(r => Math.round(r.top))); if (lines.size > 1) out.push(`"${m[0]}" broken across lines`); }
      const nm = w.querySelector('.wp-nm'); if (nm.scrollWidth > nm.clientWidth + 1) out.push(`"${nm.textContent}" cut in ${name}`);
    }
    return out;
  });
  // ---- Builder: 1280 and 360 px, in English and in French ----
  for (const [w, h] of [[1280, 860], [360, 780]]) for (const lang of ['en', 'fr']) {
    const tag = `look-worlds, builder, ${w} px, ${lang}`;
    const { ctx, p, errors } = await open(browser, B, w, h, { 'porta-lang-v1': lang }); await pictures(ctx);
    await p.goto('http://editor.test/#look'); await ready(p); await settle(p, 900);
    await p.evaluate(() => document.fonts.ready);
    const r0 = await row(p);
    const a0 = await stored(p);
    ok(`${tag}: one row of 7 phones, From your cover first, then the six worlds in order; nobody picked, From your cover is selected`, r0.join() === ['cover', ...WORLDS].join() && await checked(p) === 'cover', `${r0.join()} | ${await checked(p)}`);
    ok(`${tag}: that start is stored as a pick (world "cover", the picture's world, the picture) and the phone shows it (its world's paper)`, a0.world === 'cover' && !!a0.worldOwn && WORLDS.includes(a0.worldOwn.base) && a0.worldSrc === coverKey && (await paper(p)) === PAPER[a0.worldOwn.base], `${a0.world} ${JSON.stringify(a0.worldOwn)} ${a0.worldSrc} ${await paper(p)}`);
    const clear = await rowClear(p);
    ok(`${tag}: nothing in the row overlaps, no label cut or broken mid-word`, !clear.length, clear.join('; '));
    if (w === 360) {
      const sx = await p.evaluate(() => { const r = document.querySelector('.wps'); return { row: r.scrollWidth > r.clientWidth + 20, page: document.documentElement.scrollWidth - innerWidth }; });
      ok(`${tag}: the row slides sideways, the page does not`, sx.row && sx.page <= 0, JSON.stringify(sx));
    }
    await p.$eval('#lk_worlds', e => e.scrollIntoView({ block: 'center' })); await settle(p, 200);
    await p.screenshot({ path: join(SHOTS, `look-worlds-builder-${lang}-${w}.png`) });
    const y0 = await p.evaluate(() => scrollY);
    await p.click('#lk_world_sea', { force: true }); await settle(p, 900);
    const a1 = await stored(p), y1 = await p.evaluate(() => scrollY);
    ok(`${tag}: picking Sea stores world "sea", the phone's paper becomes Sea's (#F3F1EA), the page does not jump`, a1.world === 'sea' && !a1.worldOwn && (await paper(p)) === 'rgb(243, 241, 234)' && await checked(p) === 'sea' && Math.abs(y1 - y0) <= 2, `${a1.world}, ${await paper(p)}, ${y0} -> ${y1}`);
    if (w === 360) {
      await p.focus('#lk_world_sea'); for (let i = 0; i < 4; i++) { await p.keyboard.press('ArrowRight'); await settle(p, 400); }
      const k = await stored(p), seen = await p.evaluate(() => { const r = document.querySelector('.wps').getBoundingClientRect(), x = document.querySelector('.wps input:checked').closest('.wp').getBoundingClientRect(); return x.left >= r.left - 1 && x.right <= r.right + 1; });
      ok(`${tag}: the arrow keys move through the phones (a radio group), the picked one stays in view in the sliding row, the focus stays on it`, k.world === 'stone' && seen && (await p.evaluate(() => document.activeElement && document.activeElement.id)) === 'lk_world_stone', `${k.world}, in view ${seen}`);
    }
    await p.click('#lk_world_cover', { force: true }); await settle(p, 1200);
    const a2 = await stored(p);
    ok(`${tag}: picking From your cover stores the picture's world ({ base, roles as #RRGGBB }) and the picture it came from`, a2.world === 'cover' && !!a2.worldOwn && WORLDS.includes(a2.worldOwn.base) && Object.entries(a2.worldOwn).every(([k, v]) => k === 'base' || (['deep', 'strong', 'fresh', 'light', 'warm'].includes(k) && HEX.test(v))) && a2.worldSrc === coverKey && await checked(p) === 'cover', JSON.stringify(a2.worldOwn) + ' ' + a2.worldSrc);
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    if (w === 1280 && lang === 'en' && other) {
      await p.click(`[data-obcover="${other}"]`, { force: true }); await settle(p, 1500);
      const a3 = await stored(p);
      ok('look-worlds, builder: another cover picture, its colours are read again (From your cover stays picked)', a3.world === 'cover' && a3.worldSrc === other && JSON.stringify(a3.worldOwn) !== JSON.stringify(a2.worldOwn) && await checked(p) === 'cover', JSON.stringify(a3.worldOwn));
      await p.click(`[data-obcover="${coverKey}"]`, { force: true }); await settle(p, 1500);
      const a4 = await stored(p);
      ok('look-worlds, builder: back to the first cover picture (read before on this page), its colours are the answer again', a4.world === 'cover' && a4.worldSrc === coverKey && JSON.stringify(a4.worldOwn) === JSON.stringify(a2.worldOwn), `${a4.worldSrc} ${JSON.stringify(a4.worldOwn)}`);
      await p.setInputFiles('[data-file="logo"]', { name: 'logo.png', mimeType: 'image/png', buffer: TEAL }); await settle(p, 1500);
      const r8 = await row(p);
      ok('look-worlds, builder: with a logo, 8 phones: From your cover, From your logo, then the six worlds', r8.join() === ['cover', 'logo', ...WORLDS].join(), r8.join());
      const clear8 = await rowClear(p);
      ok('look-worlds, builder, 1280 px: 8 phones, nothing overlaps, no label cut', !clear8.length, clear8.join('; '));
      await p.screenshot({ path: join(SHOTS, 'look-worlds-builder-logo-1280.png') });
    }
    await ctx.close();
  }
  // No picture at all: the six worlds only, each phone's cover in its own main colour.
  { const G = { ...B, answers: { ...B.answers } }; delete G.answers.coverUrl; delete G.answers.coverChoice;
    const { ctx, p, errors } = await open(browser, G, 1280, 860); await pictures(ctx);
    await p.goto('http://editor.test/#look'); await ready(p); await settle(p, 700);
    const r = await row(p), cv = await p.$$eval('.wps .wp-cv', els => els.map(e => getComputedStyle(e).backgroundImage));
    ok('look-worlds, builder, no picture: 6 phones, the six worlds, Bauhaus selected and nothing stored, no picture on their covers', r.join() === WORLDS.join() && await checked(p) === 'bauhaus' && !(await stored(p)).world && cv.every(x => x === 'none'), r.join());
    ok('look-worlds, builder, no picture: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // A cover of one colour (a white house under a blue sky, 24 Nov 2026): "From your cover" is the picture's blue with
  // quiet colours beside it, not a copy of one of the six worlds' phones (engine/src/picture-world.js, ALONE).
  { const SKY = pngOf([[76, 137, 202], [76, 137, 202], [76, 137, 202], [250, 250, 250]]);
    for (const [w, h] of [[1280, 860], [360, 780]]) {
      const { ctx, p, errors } = await open(browser, B, w, h); await pictures(ctx, false, () => SKY);
      await p.goto('http://editor.test/#look'); await ready(p); await settle(p, 1500);
      const a = await stored(p), own = a.worldOwn || {};
      const phone = id => p.$eval(`#lk_world_${id} + .wp-ph`, e => ['--deep', '--light', '--warm', '--fresh'].map(k => e.style.getPropertyValue(k)).join(' ')).catch(() => '');
      const mine = await phone('cover'), six = await Promise.all(WORLDS.map(phone));
      ok(`look-worlds, builder, ${w} px, a cover of one colour: From your cover is picked, with the picture's blue and quiet colours of its own beside it`, a.world === 'cover' && WORLDS.includes(own.base) && [own.deep, own.light, own.warm, own.fresh].every(c => HEX.test(c || '')), JSON.stringify(own));
      ok(`look-worlds, builder, ${w} px, a cover of one colour: its small phone is none of the six worlds' phones, and shares no tile colour with the world it is made on`, !!mine && !six.includes(mine) && (six[WORLDS.indexOf(own.base)] || '').split(' ').every((c, i) => c !== mine.split(' ')[i]), `${mine} | ${six.join(' | ')}`);
      const clear = await rowClear(p);
      ok(`look-worlds, builder, ${w} px, a cover of one colour: nothing in the row overlaps`, !clear.length, clear.join('; '));
      await p.$eval('#lk_worlds', e => e.scrollIntoView({ block: 'center' })); await settle(p, 300);
      await p.screenshot({ path: join(SHOTS, `look-worlds-one-colour-${w}.png`) });
      ok(`look-worlds, builder, ${w} px, a cover of one colour: no page errors`, !errors.length, errors.join(' | '));
      await ctx.close(); } }
  // A picture that cannot be read (no CORS): From your cover is gone and the colours fall back to Bauhaus.
  { const G = { ...B, answers: { ...B.answers, world: 'cover', worldOwn: undefined, worldSrc: undefined } };
    const { ctx, p, errors } = await open(browser, G, 1280, 860); await pictures(ctx, true);
    await p.goto('http://editor.test/#look'); await ready(p); await settle(p, 1500);
    const a = await stored(p), r = await row(p);
    ok('look-worlds, builder: a cover that cannot be read falls back to Bauhaus (stored), and its phone is not offered', a.world === 'bauhaus' && !a.worldOwn && await checked(p) === 'bauhaus' && !r.includes('cover') && (await paper(p)) === 'rgb(243, 238, 227)', `${a.world} ${r.join()}`);
    ok('look-worlds, builder, unreadable picture: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // Nobody picked and the cover cannot be read: Bauhaus, and nothing stored, so another cover can still give its colours.
  { const { ctx, p, errors } = await open(browser, B, 1280, 860); await pictures(ctx, true);
    await p.goto('http://editor.test/#look'); await ready(p); await settle(p, 1500);
    const a = await stored(p), r = await row(p);
    ok('look-worlds, builder: nobody picked and the cover cannot be read: Bauhaus, its phone not offered, nothing stored', !a.world && !a.worldOwn && await checked(p) === 'bauhaus' && !r.includes('cover') && (await paper(p)) === PAPER.bauhaus, `${a.world} ${r.join()}`);
    ok('look-worlds, builder, nobody picked, unreadable picture: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // A guide already sent whose answers name no world (built before the worlds): it stays in Bauhaus, as its guests know it.
  { const G = { ...B, answers: { ...B.answers, _sentAt: '2026-11-01T10:00:00.000Z' } };
    const { ctx, p, errors } = await open(browser, G, 1280, 860); await pictures(ctx);
    await p.goto('http://editor.test/#look'); await ready(p); await settle(p, 1500);
    const a = await stored(p), r = await row(p);
    ok('look-worlds, builder: answers already sent with no world keep Bauhaus (From your cover offered, not picked, nothing stored)', !a.world && !a.worldOwn && await checked(p) === 'bauhaus' && r[0] === 'cover' && (await paper(p)) === PAPER.bauhaus, `${a.world} ${await checked(p)} ${r.join()}`);
    ok('look-worlds, builder, answers already sent: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // Old answers ("Colours: From my cover picture", a layout): moved to the cover's phone, once; the layout no longer read.
  { const G = { ...B, answers: { ...B.answers, colorsFrom: 'From my cover picture', mood: 'rural' } }; delete G.answers.world;
    const { ctx, p, errors } = await open(browser, G, 1280, 860); await pictures(ctx);
    await p.goto('http://editor.test/#look'); await ready(p); await settle(p, 1500);
    const a = await stored(p);
    ok('look-worlds, builder: old answers with colorsFrom (the cover) are moved to world "cover", its colours read; the old layout is not used', a.world === 'cover' && !!a.worldOwn && a.worldSrc === coverKey && await checked(p) === 'cover' && !!(await inPhone(p, d => d.querySelector('.pv-sec .ar'))), JSON.stringify({ world: a.world, own: a.worldOwn }));
    ok('look-worlds, builder, old answers: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // ---- Editor: 1280 and 360 px, in English and in French ----
  const saves = ctx => { const out = []; ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { if (route.request().method() !== 'PATCH') return route.fallback(); out.push(route.request().postData() || ''); return route.fulfill({ status: 204, body: '' }); }); return out; };
  const draft = list => { for (const b of list.slice().reverse()) { try { const d = JSON.parse(b).draft; if (d) return d; } catch (e) { /* not a save */ } } return null; };
  const OLD = '\n/* editor:start */\n:root{--paper:#FFFFFF;--blue:#123456;--display:"Fraunces",Georgia,serif}\n/* editor:end */';
  for (const [w, h] of [[1280, 860], [360, 780]]) for (const lang of ['en', 'fr']) {
    const tag = `look-worlds, editor, ${w} px, ${lang}`, G = { ...E, theme: { ...(E.theme || {}), css: ((E.theme || {}).css || '') + OLD } }; delete G.theme.world; delete G.theme.worldFrom;
    const { ctx, p, errors } = await open(browser, G, w, h, { 'porta-lang-v1': lang }); await pictures(ctx); const saved = saves(ctx);
    await p.goto('http://editor.test/#look'); await ready(p); await settle(p, 1200);
    const r = await row(p), want = ['cover', ...((G.content.site || {}).logo ? ['logo'] : []), ...WORLDS];
    ok(`${tag}: the same row (${want.length} phones: From your cover${want.includes('logo') ? ', From your logo' : ''}, then the six worlds), Bauhaus selected for a guide with no world`, r.join() === want.join() && await checked(p) === 'bauhaus', r.join());
    const clear = await rowClear(p);
    ok(`${tag}: nothing in the row overlaps, no label cut or broken mid-word`, !clear.length, clear.join('; '));
    if (w === 360) { const sx = await p.evaluate(() => { const r = document.querySelector('.wps'); return { row: r.scrollWidth > r.clientWidth + 20, page: document.documentElement.scrollWidth - innerWidth }; });
      ok(`${tag}: the row slides sideways, the page does not`, sx.row && sx.page <= 0, JSON.stringify(sx)); }
    await p.$eval('#cm_worlds', e => e.scrollIntoView({ block: 'center' })); await settle(p, 200);
    // The tip under the colours (27 Nov 2026): one quiet line, in the host's language, between the row and "Fine-tune", on nothing.
    const tip = await p.evaluate(() => { const t = document.querySelector('#cm_worlds .cm-season'), R = e => e.getBoundingClientRect(); if (!t) return null;
      const a = R(t), row = R(document.querySelector('#cm_worlds .wps')), more = R(document.querySelector('#cm_worlds details.cm-more')), cs = getComputedStyle(t);
      return { text: t.textContent, between: a.top >= row.bottom - 0.5 && a.bottom <= more.top + 0.5, inside: a.left >= 0 && a.right <= innerWidth + 0.5, quiet: cs.fontWeight < 600 && !t.querySelector('button, a, input'), lines: Math.round(a.height / parseFloat(cs.lineHeight)), n: document.querySelectorAll('.cm-season').length }; });
    ok(`${tag}: under the colours, one quiet line says the look can change for a season and guests see it at the next publish`, !!tip && tip.n === 1 && tip.between && tip.inside && tip.quiet && tip.lines <= (w === 360 ? 5 : 2) && (lang === 'fr' ? /^Astuce\s: changez le style .*Noël\. .*publiez\.$/ : /^Tip: change the look .*Christmas\. .*publish\.$/).test(tip.text), JSON.stringify(tip));
    await p.screenshot({ path: join(SHOTS, `look-worlds-editor-${lang}-${w}.png`) });
    await p.click('#lk_world_sea', { force: true }); await settle(p, 1500);
    const d = draft(saved) || {}, th = d.theme || {}, st = ((d.content || {}).site || {}).theme || {};
    ok(`${tag}: picking Sea writes the draft's theme.world "sea", no preset, Sea's paper in site.theme, and clears the colour tokens from the css (fonts stay)`,
      th.world === 'sea' && !('preset' in th) && !th.worldFrom && !('colorsFrom' in th) && !('preset' in st) && st.world === 'sea' && st.paper === '#F3F1EA' && st.manifestBackground === '#F3F1EA' && st.manifestTheme === '#0E5A7A'
      && !/--(paper|blue)\s*:/.test(th.css || '') && /--display\s*:\s*"Fraunces"/.test(th.css || '') && await checked(p) === 'sea', JSON.stringify({ world: th.world, preset: th.preset, st }));
    if (w === 1280 && lang === 'en') {
      await p.click('[data-open="look-colours"] > summary'); await settle(p, 300);
      const roles = await p.$$eval('[data-design="role"]', els => els.map(e => [e.dataset.role, e.value]));
      ok('look-worlds, editor: Fine-tune each colour holds the five roles, each with the world\'s colour', roles.map(x => x[0]).join() === 'deep,strong,fresh,light,warm' && roles[0][1] === '#0e5a7a', JSON.stringify(roles));
      await p.$eval('[data-role="deep"]', e => { e.value = '#aa2200'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await settle(p, 1500);
      const t2 = (draft(saved) || {}).theme || {};
      ok('look-worlds, editor: a fine-tuned colour goes into the world ({ base: "sea", deep }), never into the css; Sea stays selected', JSON.stringify(t2.world) === JSON.stringify({ base: 'sea', deep: '#AA2200' }) && !/--blue\s*:/.test(t2.css || '') && await checked(p) === 'sea', JSON.stringify(t2.world));
      await p.click('#lk_world_cover', { force: true }); await settle(p, 1500);
      const t3 = (draft(saved) || {}).theme || {};
      ok('look-worlds, editor: From your cover writes the picture\'s world ({ base, roles as #RRGGBB }) and worldFrom "cover"', !!t3.world && typeof t3.world === 'object' && WORLDS.includes(t3.world.base) && Object.entries(t3.world).every(([k, v]) => k === 'base' || HEX.test(v)) && t3.worldFrom === 'cover' && await checked(p) === 'cover', JSON.stringify(t3.world));
      const pic = await p.$eval('[data-coverpic]:not([aria-pressed="true"])', b => b.dataset.coverpic).catch(() => '');
      if (pic) { await ctx.unroute(/\.(jpe?g|png|webp)(\?.*)?$/i); await pictures(ctx, false, () => PNG4);
        await p.click(`[data-coverpic="${pic}"]`); await settle(p, 1800);
        const t4 = (draft(saved) || {}).theme || {};
        ok('look-worlds, editor: another cover picture, the colours from the cover are read again', t4.worldFrom === 'cover' && JSON.stringify(t4.world) !== JSON.stringify(t3.world) && !!t4.world && typeof t4.world === 'object' && WORLDS.includes(t4.world.base), JSON.stringify(t4.world)); }
    }
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // The labels and "Welcome" with 8 phones at 1280 px (the narrowest they get, 67 px) in French, Catalan and Spanish.
  for (const lang of ['fr', 'ca', 'es']) {
    const { ctx, p } = await open(browser, B, 1280, 860, { 'porta-lang-v1': lang }); await pictures(ctx);
    await p.goto('http://editor.test/#look'); await ready(p); await settle(p, 700);
    await p.setInputFiles('[data-file="logo"]', { name: 'logo.png', mimeType: 'image/png', buffer: TEAL }); await settle(p, 1200); await p.evaluate(() => document.fonts.ready);
    const n = (await row(p)).length, clear = await rowClear(p);
    ok(`look-worlds, builder, 1280 px, ${lang}: 8 phones, every label and "Welcome" fit, no word broken`, n === 8 && !clear.length, `${n} phones; ${clear.join('; ')}`);
    if (lang === 'fr') await p.screenshot({ path: join(SHOTS, 'look-worlds-builder-logo-fr-1280.png') });
    await ctx.close(); }
  // A guide whose row still names an old layout (removed on 14 Nov 2026): shown as any guide with no world, Bauhaus
  // selected and no line about it; a pick writes the world and drops the old preset, in the theme and in site.theme.
  { const G = { ...E, theme: { ...(E.theme || {}), preset: 'soft' }, content: { ...E.content, site: { ...E.content.site, theme: { ...(E.content.site.theme || {}), preset: 'soft' } } } }; delete G.theme.world; delete G.theme.worldFrom; delete G.content.site.theme.world;
    const { ctx, p, errors } = await open(browser, G, 1280, 860); await pictures(ctx); const saved = saves(ctx);
    await p.goto('http://editor.test/#look'); await ready(p); await settle(p, 900);
    const text = await p.$eval('#cm_worlds', e => e.textContent).catch(() => '');
    ok('look-worlds, editor: a guide whose row names an old layout shows Bauhaus selected, and no line about an older layout', await checked(p) === 'bauhaus' && !/layout/i.test(text) && !(await p.$('#cm_worlds .wp-old')), `${await checked(p)} | ${text.slice(0, 160)}`);
    await p.click('#lk_world_country', { force: true }); await settle(p, 1500);
    const d = draft(saved) || {}, th = d.theme || {}, st = ((d.content || {}).site || {}).theme || {};
    ok('look-worlds, editor, old layout: picking Country writes theme.world "country" and no preset, in the theme or in site.theme', th.world === 'country' && st.world === 'country' && !('preset' in th) && !('preset' in st) && await checked(p) === 'country', JSON.stringify({ th: { world: th.world, preset: th.preset }, st }));
    ok('look-worlds, editor, old layout: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}
async function gLayout() {
  for (const [G, tag] of [[B, 'builder'], [E, 'editor']]) {
    const { ctx, p, errors } = await open(browser, G, 1280, 860);
    await p.goto('http://editor.test/'); await ready(p);
    ok(`${tag}, desktop: the rail starts with the guide`, !!(await p.$('.rail .si-guide')));
    await p.screenshot({ path: join(SHOTS, `${tag}-desktop.png`) });
    await everyPage(p, `${tag}, desktop`);
    ok(`${tag}, desktop: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // ---- The wide layout (design review at 1280 x 860, 12 Nov 2026): the step list, the bar, the header, Copy link ----
  // A step name is never cut: no ellipsis, no word split over two lines, its status on its first line (rail at 1280, the
  // Steps sheet at 360), in English and French, builder and editor.
  const namesWhole = p => p.evaluate(() => [...document.querySelectorAll('.rail a.si, .sheet a.si')].filter(a => a.offsetParent).flatMap(a => {
    const st = a.querySelector('.st'), sl = a.querySelector('.sl'), cs = getComputedStyle(st), bad = [];
    if (st.scrollWidth > st.clientWidth + 1 || cs.textOverflow === 'ellipsis' && cs.overflow !== 'visible') bad.push('cut');
    const t = st.firstChild; if (t && t.nodeType === 3) for (const m of t.data.matchAll(/\S+/g)) { const r = document.createRange(); r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length); if ([...r.getClientRects()].filter(x => x.width > 0).length > 1) bad.push('split ' + m[0]); }
    if (sl && sl.textContent.trim() && Math.abs(sl.getBoundingClientRect().top - st.getBoundingClientRect().top) > 4) bad.push('status not on the first line');
    return bad.map(x => `${st.textContent.trim()}: ${x}`); }));
  for (const [G, tag] of [[B, 'builder'], [E, 'editor']]) for (const lang of ['en', 'fr']) for (const [w, h] of [[1280, 860], [360, 780]]) {
    const { ctx, p } = await open(browser, G, w, h, { 'porta-lang-v1': lang });
    await p.goto('http://editor.test/'); await ready(p); await p.waitForSelector(w > 900 ? '.rail a.si' : '#openSteps', { timeout: 15000 }).catch(() => {});
    if (tag === 'editor') { await go(p, '#guide'); await p.fill('#c_site_name', 'Ca La Kimberly '); await settle(p, 600); }   // "Changed" beside the name, the longest row
    if (w < 900) { await p.click('#openSteps'); await p.waitForSelector('.sheet .si', { timeout: 3000 }).catch(() => {}); }
    const bad = await namesWhole(p), n = await p.$$eval('.rail a.si, .sheet a.si', els => els.filter(e => e.offsetParent).length);
    ok(`${tag}, ${w} px, ${lang}: no step name cut or split mid-word, each status on its name's first line (${n} rows)`, n > 8 && !bad.length, bad.join('; '));
    if (w > 900) { const sg = await p.$$eval('.rail .sg', els => els.filter(e => e.getClientRects().length > 1 || e.getBoundingClientRect().height > parseFloat(getComputedStyle(e).lineHeight) * 1.5).map(e => e.textContent.trim()));
      ok(`${tag}, ${w} px, ${lang}: every group heading of the step list on one line`, n > 8 && !sg.length, sg.join('; ')); }
    await ctx.close(); }
  // The step list is never under the bottom bar: it scrolls in the room above it, its last step reachable, the current one in view.
  for (const [G, tag, last] of [[B, 'builder', '#send'], [E, 'editor', '#publish']]) {
    const { ctx, p } = await open(browser, G, 1280, 860);
    await p.goto('http://editor.test/'); await ready(p); await settle(p, 300);
    const railBar = () => p.evaluate(() => { const r = document.querySelector('.rail').getBoundingClientRect(), b = document.getElementById('navbar').getBoundingClientRect(); return { bottom: Math.round(r.bottom), bar: Math.round(b.top) }; });
    const top0 = await railBar(); await p.evaluate(() => window.scrollTo(0, 400)); await settle(p, 200); const top1 = await railBar();
    await p.$eval('.rail', r => { r.scrollTop = r.scrollHeight; }); await settle(p, 200);
    const lastIn = await p.evaluate(sel => { const a = document.querySelector(`.rail a.si[href="${sel}"]`), r = a.getBoundingClientRect(), b = document.getElementById('navbar').getBoundingClientRect(), q = document.querySelector('.rail').getBoundingClientRect(); return r.bottom <= b.top && r.bottom <= q.bottom + 1 && r.top >= q.top - 1; }, last);
    await go(p, last); await settle(p, 300);
    const curIn = await p.evaluate(() => { const a = document.querySelector('.rail [aria-current]'), r = a.getBoundingClientRect(), q = document.querySelector('.rail').getBoundingClientRect(); return r.top >= q.top - 1 && r.bottom <= q.bottom + 1; });
    const long = await p.$eval('.rail', r => r.scrollHeight > r.clientHeight + 4 ? (r.classList.contains('more-up') || r.classList.contains('more-down') ? 'fade' : 'no fade') : 'fits');
    ok(`${tag}, 1280 x 860: the step list ends above the bottom bar, at the top of the page and scrolled, its last step reachable and the current step in view`, top0.bottom <= top0.bar && top1.bottom <= top1.bar && lastIn && curIn && long !== 'no fade', `${JSON.stringify(top0)} ${JSON.stringify(top1)} last ${lastIn} current ${curIn} ${long}`);
    await ctx.close(); }
  // The bar follows the list as it is shown: its count, Back and Next (the editor with Wi-Fi first, under Needs you).
  for (const [G, tag] of [[B, 'builder'], [E, 'editor']]) {
    const { ctx, p } = await open(browser, G, 1280, 860);
    await p.goto('http://editor.test/'); await ready(p);
    const order = [...new Set(await p.$$eval('.rail a.si', as => as.map(a => a.getAttribute('href'))))], bad = [];
    if (tag === 'editor') ok('editor: Wi-Fi is the first step of the list, under Needs you', order[0] === '#wifi' && /^Needs you/.test(await p.textContent('.rail .sg').catch(() => '')), order.slice(0, 3).join(' '));
    for (const [i, h] of order.entries()) {
      await go(p, h);
      const bar = await p.evaluate(() => ({ n: +(document.querySelector('#openSteps b') || {}).textContent, of: (document.getElementById('openSteps') || {}).textContent, back: (document.querySelector('#navbar .nb.ghost') || { getAttribute: () => null }).getAttribute('href'), next: (document.querySelector('#navbar a.nb.primary, #navbar a.nb:not(.ghost)') || { getAttribute: () => null }).getAttribute('href') }));
      if (bar.n !== i + 1 || !new RegExp(`of ${order.length}`).test(bar.of || '') || bar.back !== (order[i - 1] || null) || (bar.next && bar.next !== order[i + 1])) bad.push(`${h}: ${bar.n} (${bar.of}), back ${bar.back}, next ${bar.next}`);
    }
    ok(`${tag}: on each of the ${order.length} steps the bar's count, Back and Next follow the list's order`, !bad.length, bad.slice(0, 4).join('; '));
    await ctx.close(); }
  // The bar's three parts on the step's column, the header in one row, Review and send with the phone, Copy link.
  for (const [G, tag, steps] of [[B, 'builder', ['#guide', '#look', '#place', '#send']], [E, 'editor', ['#wifi', '#housepage', '#publish']]]) {
    const { ctx, p } = await open(browser, G, 1280, 860);
    await p.addInitScript(() => { window.__copied = []; const o = DataTransfer.prototype.setData; DataTransfer.prototype.setData = function (t, v) { window.__copied.push(v); return o.call(this, t, v); }; });
    await p.goto('http://editor.test/'); await ready(p);
    const head = await p.evaluate(() => { const h = document.querySelector('header.top'), els = [...h.querySelectorAll('.brand, .houses > summary, .save, .lpick, .logoutTop, .loginTop')].filter(e => e.getClientRects().length), mid = e => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
      return { n: els.length, h: Math.round(h.getBoundingClientRect().height), spread: Math.round(Math.max(...els.map(mid)) - Math.min(...els.map(mid))), order: els.map(e => e.className.split(' ')[0] || e.tagName).join(' ') }; });
    ok(`${tag}, 1280 px: the header is one row (logo, houses, save state, language, Log out)`, head.n === 5 && head.h < 64 && head.spread <= 4, JSON.stringify(head));
    const bad = [];
    for (const h of steps) {
      await go(p, h); await settle(p, 300);
      const m = await p.evaluate(() => { const c = document.querySelector('.mhead').getBoundingClientRect(), b = document.querySelector('#navbar .nbin > :first-child').getBoundingClientRect(), n = document.querySelector('#navbar .nbin > :last-child').getBoundingClientRect(), k = document.getElementById('openSteps').getBoundingClientRect();
        return { col: [Math.round(c.left), Math.round(c.right)], back: Math.round(b.left), next: Math.round(n.right), mid: Math.round((k.left + k.right) / 2 - (c.left + c.right) / 2) }; });
      if (Math.abs(m.back - m.col[0]) > 2 || Math.abs(m.next - m.col[1]) > 2 || Math.abs(m.mid) > 2) bad.push(`${h}: ${JSON.stringify(m)}`);
    }
    ok(`${tag}, 1280 px: the bottom bar lines up with the step's column (Back at its left edge, the count in its middle, Next at its right edge)`, !bad.length, bad.join('; '));
    if (tag === 'builder') {
      await go(p, '#send'); await settle(p, 500);
      const ph = await p.evaluate(() => { const s = document.querySelector('.side-phone'), c = document.querySelector('.split .col'); return !!s && getComputedStyle(s).display !== 'none' && !!document.getElementById('phoneFrame') && c.getBoundingClientRect().right <= s.getBoundingClientRect().left; });
      ok('builder, 1280 px: Review and send keeps the three columns, the phone beside it', ph);
    } else {
      await go(p, '#publish'); await settle(p, 300);
      const want = await p.$eval('[data-copylink]', b => b.dataset.copylink).catch(() => '');
      await p.click('[data-copylink]').catch(() => {}); await settle(p, 200);
      const got = await p.evaluate(() => window.__copied.slice(-1)[0] || ''), said = await p.textContent('[data-copylink]').catch(() => '');
      await settle(p, 2200); const after = await p.textContent('[data-copylink]').catch(() => '');
      ok('editor, Publish changes: Copy link copies the guide\'s full address, says Copied, then Copy link again', want === E_LIVE && got === want && /Copied/.test(said) && /Copy link/.test(after), `${want} -> ${got}, "${said}" then "${after}"`);
    }
    await ctx.close(); }
  for (const lang of ['de', 'fr']) {
    const { ctx, p } = await open(browser, E, 360, 780);
    await p.goto('http://editor.test/#guide'); await ready(p);
    const sel = await p.$('#c_lang'); if (sel) { await sel.selectOption(lang); await settle(p, 300); }
    const extra = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(`editor, 360 px, editing in ${lang}: no sideways scroll`, extra <= 0, extra > 0 ? `${extra} px too wide` : '');
    await p.screenshot({ path: join(SHOTS, `editor-guide-${lang}-360.png`) });
    await ctx.close();
  }
}
// ---- The cards of the home page (3 Dec 2026, the audit's gap 4; engine/src/modules/highlights/README.md rules 4, 9, 10, 13
// and 14): in the step Home page, Ca La Kimberly's two cards have a field for every one of theirs; the bar is shown first in
// Eat and drink and its switch says so; the pizzeria's switch moves it there and back (one card per list), its icon picker
// changes its icon; "Another place" offers a pizza or delivery card, with the pizza icon, no switch until it has a position,
// and its optional fields as "+" buttons; a card deleted takes its list's "first" with it. Nothing overlaps at 1280 px in
// English and at 360 px in French and Catalan. Then a guest's pages in German at 360 px of a guide whose host shows a pizza
// card first in Eat and drink: on top of the list, its green pin on the list's map, its own page. Saves are answered here
// and kept in memory: nothing reaches the database. Pictures in shots/home-cards/.
async function gHomeCards() {
  const SH = join(SHOTS, 'home-cards'); mkdirSync(SH, { recursive: true });
  const GAPP_DIR = join(ROOT, 'onboarding-site/g-app'), L = ['en', 'es', 'fr', 'ca', 'de', 'nl'], six = o => Object.fromEntries(L.map(l => [l, o[l] || o.en]));
  // The cards' drawings (engine/src/modules/highlights/icons.js QI), read as text (its plan.js reads schedule.js, which only
  // Vite loads): a drawing is known by its first path's "d".
  const qiSrc = readFileSync(join(ROOT, 'engine/src/modules/highlights/icons.js'), 'utf8'), dOf = k => ((qiSrc.match(new RegExp(`\\n {2}${k}: '<path d="([^"]+)"`)) || [])[1] || '');
  const pizzaPath = dOf('pizza'), mugOfShop = dOf('shop'), D = 'e => ((e.querySelector("svg path") || { getAttribute: () => "" }).getAttribute("d") || "")';
  const base = JSON.parse(JSON.stringify(E)); base.draft = null;
  const Q0 = base.content.files.quick.items, iShop = Q0.findIndex(q => q.id === 'shop'), iPizza = Q0.findIndex(q => q.id === 'pizza');
  const eat0 = base.content.files.sections.sections.find(s => s.id === 'restaurants');
  const C = i => `details.cmi[data-open="files/quick/items/${i}"]`;
  const viewerOn = ctx => ctx.route(u => u.host === 'editor.test' && (atGuide(u.pathname) || u.pathname.startsWith('/g-app/')), route => { const u = new URL(route.request().url());
    if (atGuide(u.pathname)) return route.fulfill({ status: 200, contentType: 'text/html', body: readFileSync(join(GAPP_DIR, 'viewer.html'), 'utf8').replace('__GOOGLE_MAPS_BROWSER_KEY__', '') });
    const f = join(ROOT, 'onboarding-site', u.pathname); return existsSync(f) ? route.fulfill({ status: 200, contentType: ({ '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' })[(f.match(/\.\w+$/) || [''])[0]] || 'application/octet-stream', body: readFileSync(f) }) : route.fulfill({ status: 404, body: '' }); });
  const noPics = ctx => ctx.route(u => u.host !== 'editor.test' && /\.(jpe?g|png|webp)$/i.test(u.pathname), r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG4 }));
  const openCard = async (p, sel) => { await p.$eval(`${sel} > summary`, e => { e.scrollIntoView({ block: 'center' }); if (!e.parentElement.open) e.click(); }); await settle(p, 300); };
  const clear = p => p.evaluate(() => { const hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1, bad = [];
    for (const box of document.querySelectorAll('.edz details.cmi[open] .cmb, .edz details.cmi[open] .cmb .grid, .edz details.cmi > summary, .edz .cm-swrow, .edz .cm-icons, .edz .qf-more, .edz .hb-pick, .edz .hb-opts, .edz .chips, .edz .cm-times')) {
      const kids = [...box.children].filter(e => e.getClientRects().length && getComputedStyle(e).position !== 'absolute').map(e => [e, e.getBoundingClientRect()]);
      for (const [i, [e, r]] of kids.entries()) for (const [f, q] of kids.slice(i + 1)) if (hit(r, q)) bad.push(`${e.className || e.tagName} / ${f.className || f.tagName}`);
      for (const [e, r] of kids) if (r.right > box.getBoundingClientRect().right + 1) bad.push('out: ' + (e.className || e.tagName)); }
    for (const e of document.querySelectorAll('.edz label, .edz .lab, .edz .cm-sw-label, .edz .cmi > summary b, .edz .qf-more .btn, .edz .hb-pick .btn, .edz .hb-opt b')) if (e.scrollWidth > e.clientWidth + 1) bad.push('cut: ' + e.textContent.slice(0, 30));
    return { bad, wide: document.documentElement.scrollWidth > innerWidth }; });
  const sw = (p, i) => p.$$eval(`${C(i)} [data-qfirst]`, els => els.map(e => [e.dataset.sec, e.getAttribute('aria-checked'), (e.closest('.cm-swrow').querySelector('.hint') || {}).textContent || '']));
  for (const [w, h, lang] of [[1280, 860, 'en'], [360, 780, 'fr'], [360, 780, 'ca']]) {
    const { ctx, p, errors } = await open(browser, base, w, h, { 'porta-lang-v1': lang }), tag = `home cards, ${w} ${lang}`; await noPics(ctx);
    let last = null;
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { const q = route.request();
      if (q.method() === 'PATCH') { try { const j = JSON.parse(q.postData() || '{}'); if (j.draft && j.draft.content) last = j.draft; else if ('draft' in j && !j.draft) last = null; } catch (e) { /* not a draft */ } return route.fulfill({ status: 204, body: '' }); }
      return route.fallback(); });
    await p.goto(`http://editor.test/?lang=${lang}#tiles`); await ready(p); await settle(p, 900);
    const F = () => (last || { content: base.content }).content.files, eatNow = () => F().sections.sections.find(s => s.id === 'restaurants');
    // Ca La Kimberly's cards: a field for each of their fields (the position as Find it and the pin; hours as rows), the icon
    // drawn in the row; the bar is shown first in Eat and drink (its row says so, its switch is on).
    await openCard(p, C(iShop)); await openCard(p, C(iPizza));
    const fieldsOf = i => p.$$eval(`${C(i)} [data-p], ${C(i)} [data-gsp], ${C(i)} [data-gm]`, els => [...new Set(els.map(e => e.dataset.gsp || e.dataset.gm ? 'lat' : e.dataset.p.split('/').slice(4).join('/').replace(/\/\d+(\/|$)/g, '/n$1')))]);
    const want = q => Object.keys(q).filter(k => !['id', 'lng', 'wide', 'verify', 'icon', 'from'].includes(k)).map(k => k === 'schedule' ? 'schedule/n/open' : k === 'alt' ? 'alt/n/phone' : k);
    for (const i of [iShop, iPizza]) { const f = await fieldsOf(i), miss = want(Q0[i]).filter(k => !f.includes(k));
      ok(`${tag}: ${Q0[i].id}'s card has a field for every one of its fields (${want(Q0[i]).join(', ')})`, !miss.length, 'missing: ' + miss.join() + ' / ' + f.join()); }
    const rowIcon = await p.$eval(`${C(iPizza)} > summary .hg-dot`, new Function('return ' + D)()).catch(() => '');
    ok(`${tag}: a card's row shows its icon as the guide draws it (the pizzeria's pizza)`, !!pizzaPath && rowIcon === pizzaPath, rowIcon.slice(0, 60));
    const s0 = await sw(p, iShop), s1 = await sw(p, iPizza), meta0 = await p.$eval(`${C(iShop)} > summary small`, e => e.textContent).catch(() => '');
    ok(`${tag}: the bar is shown first in Eat and drink: its switch on, its row says so`, cmpSame(s0.map(x => x.slice(0, 2)), [['restaurants', 'true']]) && /Eat and drink|Manger et boire|Menjar i beure/.test(meta0), JSON.stringify(s0) + ' ' + meta0);
    ok(`${tag}: the pizzeria (a position, the pizza icon) has the switch, off, and says another card is shown first there now`, cmpSame(s1.map(x => x.slice(0, 2)), [['restaurants', 'false']]) && /Another card|Une autre fiche|una altra targeta/.test(s1[0][2]), JSON.stringify(s1));
    const shopFields = await p.$$eval(`${C(iShop)} [data-qfadd]`, els => els.map(e => e.dataset.k));
    ok(`${tag}: a field the card does not have is a "+" button (the bar: website, other numbers)`, cmpSame(shopFields, ['web', 'alt']), shopFields.join());
    await (await p.$(`${C(iPizza)} [data-qfirst]`)).scrollIntoViewIfNeeded();
    if (w === 1280 || lang === 'fr' || lang === 'ca') await (await p.$(C(iPizza))).screenshot({ path: join(SH, `editor-card-${w}-${lang}.png`) });
    const c0 = await clear(p); ok(`${tag}: the two cards open: nothing overlaps, no word cut, nothing wider than the screen`, !c0.bad.length && !c0.wide, c0.bad.join(' | '));
    // The pizzeria shown first: Eat and drink names it, the bar's switch goes off; off again: none; the bar back.
    await p.click(`${C(iPizza)} [data-qfirst="files/quick/items/${iPizza}"]`); await settle(p, 2500);
    const a = eatNow().highlight, sa = await sw(p, iShop);
    await p.click(`${C(iPizza)} [data-qfirst="files/quick/items/${iPizza}"]`); await settle(p, 2500);
    const b = eatNow(); await p.click(`${C(iShop)} [data-qfirst="files/quick/items/${iShop}"]`); await settle(p, 2500);
    ok(`${tag}: switched on for the pizzeria, Eat and drink shows it first and the bar's switch is off; off, none; on for the bar, back as it was`, a === 'pizza' && sa[0][1] === 'false' && !('highlight' in b) && eatNow().highlight === 'shop' && cmpSame({ ...eatNow() }, { ...eat0 }), JSON.stringify({ a, b, now: eatNow() }));
    // The icon picker: the cards' own icons, the pizzeria's pressed; another picked is written on the card, then back.
    const ic = await p.$$eval(`${C(iPizza)} [data-icopick]`, els => els.map(e => [e.dataset.v, e.getAttribute('aria-pressed')]));
    ok(`${tag}: the icon picker offers the cards' own icons, the pizzeria's pressed`, cmpSame(ic.map(x => x[0]), ['food', 'shop', 'pizza', 'todo', 'nightlife']) && cmpSame(ic.filter(x => x[1] === 'true').map(x => x[0]), ['pizza']), JSON.stringify(ic));
    await p.click(`${C(iPizza)} [data-icopick][data-v="food"]`); await settle(p, 2500); const ia = F().quick.items[iPizza].icon;
    await p.click(`${C(iPizza)} [data-icopick][data-v="pizza"]`); await settle(p, 2500);
    ok(`${tag}: an icon picked is the card's own ("food"), then the pizza again`, ia === 'food' && F().quick.items[iPizza].icon === 'pizza', JSON.stringify([ia, F().quick.items[iPizza].icon]));
    // "Another place": a pizza or delivery card, with the pizza icon, open, with no switch until it has a position, its
    // optional fields as "+" buttons; one added ("Other numbers") is a field, its first name ready to type.
    await p.$eval('[data-hbadd="own"]', e => e.scrollIntoView({ block: 'center' })); await p.click('[data-hbadd="own"]'); await settle(p, 400);
    const own = await p.$$eval('[data-hbown]', els => els.map(e => e.dataset.hbown));
    ok(`${tag}: "Another place" offers a bar or restaurant, a shop, and a pizza or delivery place`, cmpSame(own, ['food', 'shop', 'pizza']), own.join());
    await (await p.$('.hb-addp')).scrollIntoViewIfNeeded(); await (await p.$('.hb-addp')).screenshot({ path: join(SH, `editor-add-list-${w}-${lang}.png`) });
    const c1 = await clear(p); ok(`${tag}: the add list: nothing overlaps, no word cut, nothing wider than the screen`, !c1.bad.length && !c1.wide, c1.bad.join(' | '));
    await p.click('[data-hbown="pizza"]'); await settle(p, 2500);
    const items = F().quick.items, ni = items.length - 1, nq = items[ni];
    await openCard(p, C(ni));
    const nsw = await sw(p, ni), nmore = await p.$$eval(`${C(ni)} [data-qfadd]`, els => els.map(e => e.dataset.k)), nIcon = await p.$eval(`${C(ni)} > summary .hg-dot`, new Function('return ' + D)()).catch(() => '');
    ok(`${tag}: a pizza or delivery card is added with the pizza icon, open, no switch until it has a position, its optional fields as "+" buttons`,
      items.length === Q0.length + 1 && nq.icon === 'pizza' && /^pizza-/.test(nq.id) && nIcon === pizzaPath && !nsw.length && cmpSame(nmore, ['web', 'hours', 'price', 'priceNote', 'alt']), JSON.stringify({ nq: { id: nq.id, icon: nq.icon }, nsw, nmore }));
    await p.click(`${C(ni)} [data-qfadd][data-k="alt"]`); await settle(p, 2500);
    const fa = await p.evaluate(() => (document.activeElement || {}).dataset ? document.activeElement.dataset.p || '' : '');
    ok(`${tag}: "+ Other numbers" makes the field, its first name ready to type`, Array.isArray(F().quick.items[ni].alt) && F().quick.items[ni].alt.length === 1 && fa === `files/quick/items/${ni}/alt/0/name` && !(await p.$(`${C(ni)} [data-qfadd][data-k="alt"]`)), fa);
    const c2 = await clear(p); ok(`${tag}: a new card open: nothing overlaps, no word cut, nothing wider than the screen`, !c2.bad.length && !c2.wide, c2.bad.join(' | '));
    if (w === 1280) {
      // A card shown first, then deleted: its list shows none first (editor.js qfTidy), the other lists untouched.
      await p.click(`${C(iPizza)} [data-qfirst="files/quick/items/${iPizza}"]`); await settle(p, 2500); const was = eatNow().highlight;
      const del = `${C(iPizza)} [data-cdel="files/quick/items/${iPizza}"]`; await p.click(del); await settle(p, 300); await p.click(del); await settle(p, 2500);
      ok(`${tag}: the card shown first deleted: Eat and drink shows none first, the bar stays`, was === 'pizza' && !('highlight' in eatNow()) && F().quick.items.some(q => q.id === 'shop') && !F().quick.items.some(q => q.id === 'pizza'), JSON.stringify(eatNow()));
    }
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // A guest's pages in German at 360 px: a guide whose host made a pizza card and shows it first in Eat and drink (no other
  // card): on top of the list, wide, with the pizza icon; its green pin on the list's small map; its own page.
  { const { ctx, p, errors } = await open(browser, base, 360, 780); await noPics(ctx); await viewerOn(ctx);
    const made = JSON.parse(JSON.stringify(base.content)), P0 = Q0[iPizza];
    made.files.quick.items = [{ id: 'pizza-mz1', icon: 'pizza', name: six({ en: 'Pizza delivery', de: 'Pizza-Lieferung' }), sub: six({ en: 'Forn de la Plaça\nAbout 30 min', de: 'Forn de la Plaça\nEtwa 30 Min.' }), title: six({ en: 'Forn de la Plaça' }),
      kind: six({ en: 'Pizzeria', de: 'Pizzeria' }), what: six({ en: 'Wood-fired pizzas, delivered to the house.', de: 'Holzofenpizza, ans Haus geliefert.' }), phone: '977 00 00 00', lat: P0.lat, lng: P0.lng, schedule: P0.schedule }];
    made.files.sections.sections.find(s => s.id === 'restaurants').highlight = 'pizza-mz1';
    await ctx.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/guides'), route => json(route, [{ content: made, theme: base.theme, status: 'published' }]));
    await p.goto(`http://editor.test/${base.slug}?lang=de#s/restaurants`); await p.waitForSelector('.mlist', { timeout: 15000 }).catch(() => {}); await settle(p, 800);
    await p.waitForSelector('#secmap .mk .pin', { timeout: 8000 }).catch(() => {}); await settle(p, 1500);
    const g = await p.evaluate(() => { const d = e => ((e && e.querySelector('svg path')) || { getAttribute: () => '' }).getAttribute('d') || '', v = document.querySelector('#view') || document.body, top = v.querySelector('.qcalls .qcall');
      const pins = [...document.querySelectorAll('#secmap .mk .pin')].filter(x => /--cc:\s*var\(--green\)/.test(x.getAttribute('style') || ''));
      return { top: top ? { q: top.dataset.q, href: top.getAttribute('href'), wide: top.classList.contains('wide'), name: (top.querySelector('b') || {}).textContent, icon: d(top.querySelector('.qi')), first: !!(top.closest('.qcalls') && !top.closest('.qcalls').previousElementSibling) } : null,
        green: pins.map(d), wide: document.documentElement.scrollWidth > innerWidth }; });
    ok('home cards, the guest\'s Eat and drink in de, 360: the host\'s pizza card on top of the list, wide, with the pizza icon, opening its page',
      g.top && g.top.q === 'pizza-mz1' && g.top.href === '#p/pizza-mz1' && g.top.wide && g.top.name === 'Pizza-Lieferung' && g.top.icon === pizzaPath && !g.wide, JSON.stringify(g.top));
    ok('home cards, the guest\'s Eat and drink: the card\'s green pin on the list\'s map, with its own icon (not the shop\'s)', g.green.length === 1 && g.green[0] === pizzaPath && g.green[0] !== mugOfShop, JSON.stringify(g.green.map(x => x.slice(0, 40))));
    await p.screenshot({ path: join(SH, 'guest-eat-360-de.png'), fullPage: true });
    await p.goto(`http://editor.test/${base.slug}?lang=de#p/pizza-mz1`); await p.waitForSelector('.place .pl-head', { timeout: 15000 }).catch(() => {}); await settle(p, 1500);
    const pg = await p.evaluate(() => ({ title: (document.querySelector('.place .title') || {}).textContent, icon: ((document.querySelector('.place .pl-head .qi svg path')) || { getAttribute: () => '' }).getAttribute('d') || '', call: !!document.querySelector('.place .ccall'), wide: document.documentElement.scrollWidth > innerWidth }));
    ok('home cards, the card\'s own page in de, 360: its title, the pizza icon, Call; nothing wider than the screen', pg.title === 'Forn de la Plaça' && pg.icon === pizzaPath && pg.call && !pg.wide, JSON.stringify(pg));
    await p.screenshot({ path: join(SH, 'guest-card-page-360-de.png'), fullPage: true });
    ok('home cards, the guest\'s pages: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}

// ---- A guide's own lines (3 Dec 2026, the audit's gap 5; editor.js olHTML, engine/src/modules/README.md "A guide's own
// lines"): the line under a section's title in Eat and drink, Attractions, Local events and House guide, the map's name read
// aloud in Name and languages. Ca La Kimberly's own lines are in their fields; a guide with none has one quiet "+" per step,
// which opens the field with the engine's line as its placeholder (in the language being edited); a line typed goes into
// every language of the guide still without words of its own, emptied it leaves them (the engine's line back, never an empty
// one), and a language with its own words keeps them. Nothing overlaps at 1280 px in English and at 360 px in French and
// Catalan. Then a guest's pages in German at 360 px of a guide whose i18n holds the lines: shown where Ca La Kimberly shows
// its own; without them, the engine's. Saves are answered here and kept in memory: nothing reaches the database. Pictures in
// shots/own-lines/.
async function gOwnLines() {
  const SH = join(SHOTS, 'own-lines'); mkdirSync(SH, { recursive: true });
  const GAPP_DIR = join(ROOT, 'onboarding-site/g-app'), L = ['en', 'es', 'fr', 'ca', 'de', 'nl'];
  const ENG = Object.fromEntries(L.map(l => [l, JSON.parse(readFileSync(join(ROOT, `engine/src/i18n/${l}.json`), 'utf8'))]));
  const STEPS = [['restaurants', 'barsRestaurantsLead'], ['todo', 'whatToDoLead'], ['events', 'eventsLead'], ['howto', 'houseGuideLead'], ['guide', 'mapLabel']];
  const base = JSON.parse(JSON.stringify(E)); base.draft = null;
  const bare = JSON.parse(JSON.stringify(base)); for (const l of L) for (const [, k] of STEPS) delete (bare.content.i18n[l] || {})[k];
  const viewerOn = ctx => ctx.route(u => u.host === 'editor.test' && (atGuide(u.pathname) || u.pathname.startsWith('/g-app/')), route => { const u = new URL(route.request().url());
    if (atGuide(u.pathname)) return route.fulfill({ status: 200, contentType: 'text/html', body: readFileSync(join(GAPP_DIR, 'viewer.html'), 'utf8').replace('__GOOGLE_MAPS_BROWSER_KEY__', '') });
    const f = join(ROOT, 'onboarding-site', u.pathname); return existsSync(f) ? route.fulfill({ status: 200, contentType: ({ '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' })[(f.match(/\.\w+$/) || [''])[0]] || 'application/octet-stream', body: readFileSync(f) }) : route.fulfill({ status: 404, body: '' }); });
  const noPics = ctx => ctx.route(u => u.host !== 'editor.test' && /\.(jpe?g|png|webp)$/i.test(u.pathname), r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG4 }));
  const ol = p => p.evaluate(() => { const b = document.querySelector('.edz .cm-ol'); if (!b) return null; const f = b.querySelector('[data-ol]'), a = b.querySelector('[data-oladd]');
    return { field: f ? { k: f.dataset.ol, v: f.value, ph: f.placeholder, focus: document.activeElement === f } : null, add: a ? a.dataset.oladd : null, label: (b.querySelector('label') || {}).textContent || '', btn: a ? a.textContent : '' }; });
  const clear = p => p.evaluate(() => { const hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1, bad = [], box = document.querySelector('.edz .cm-ol');
    if (!box) return { bad: ['no own line'], wide: false };
    const kids = [...box.children].filter(e => e.getClientRects().length).map(e => [e, e.getBoundingClientRect()]), br = box.getBoundingClientRect(), nx = box.nextElementSibling, pv = box.previousElementSibling;
    for (const [i, [e, r]] of kids.entries()) { for (const [f, q] of kids.slice(i + 1)) if (hit(r, q)) bad.push(`${e.className || e.tagName} / ${f.className || f.tagName}`); if (r.right > br.right + 1 || r.left < br.left - 1) bad.push('out: ' + (e.className || e.tagName)); }
    for (const s of [nx, pv]) if (s && s.getClientRects().length && hit(br, s.getBoundingClientRect())) bad.push('touches ' + (s.className || s.tagName));
    for (const e of box.querySelectorAll('label, .btn, .hint')) if (e.scrollWidth > e.clientWidth + 1) bad.push('cut: ' + e.textContent.slice(0, 30));
    for (const e of box.querySelectorAll('.btn')) { const rg = document.createRange(); rg.selectNodeContents(e.lastChild); const tops = [...rg.getClientRects()].map(r => r.top); if (tops.length && Math.max(...tops) - Math.min(...tops) > 4) bad.push('two lines: ' + e.textContent); }
    return { bad, wide: document.documentElement.scrollWidth > innerWidth }; });
  for (const [w, h, lang] of [[1280, 860, 'en'], [360, 780, 'fr'], [360, 780, 'ca']]) {
    const tag = `own lines, ${w} ${lang}`;
    // Ca La Kimberly as it is: its own lines in their fields, the engine's as placeholders; House guide (no line of its own): the "+".
    { const { ctx, p, errors } = await open(browser, base, w, h, { 'porta-lang-v1': lang }); await noPics(ctx);
      let last = null;
      await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { const q = route.request();
        if (q.method() === 'PATCH') { try { const j = JSON.parse(q.postData() || '{}'); if (j.draft && j.draft.content) last = j.draft; } catch (e) { /* not a draft */ } return route.fulfill({ status: 204, body: '' }); }
        return route.fallback(); });
      await p.goto(`http://editor.test/?lang=${lang}#restaurants`); await ready(p); await settle(p, 900);
      const EL = await p.$eval('#c_lang', e => e.value).catch(() => 'en'), I = base.content.i18n;
      for (const [step, k] of STEPS) { await go(p, '#' + step); const o = await ol(p), own = (I[EL] || {})[k];
        ok(`${tag}: ${step} ${own ? `shows the guide's own ${k} in its field, the engine's as placeholder` : `has no ${k} of its own: one "+" button, no field`}`,
          o && (own ? o.field && o.field.k === k && o.field.v === own && o.field.ph === ENG[EL][k] && !o.add : !o.field && o.add === k), JSON.stringify(o)); }
      await go(p, '#restaurants'); await p.$eval('.edz .cm-ol', e => e.scrollIntoView({ block: 'center' }));
      if (w === 1280 || lang !== 'en') await p.screenshot({ path: join(SH, `editor-eat-ca-la-kimberly-${w}-${lang}.png`) });
      const c0 = await clear(p); ok(`${tag}: Eat and drink with its own line: nothing overlaps, no word cut, nothing wider than the screen`, !c0.bad.length && !c0.wide, c0.bad.join(' | '));
      if (w === 1280) {   // emptied in the language being edited: that language gets the engine's line back, the others keep their own words
        await p.fill('[data-ol="barsRestaurantsLead"]', ''); await settle(p, 2500);
        const now = (last || { content: base.content }).content.i18n, kept = L.filter(l => l !== EL).every(l => now[l].barsRestaurantsLead === I[l].barsRestaurantsLead);
        ok(`${tag}: Ca La Kimberly's line emptied in ${EL}: gone from ${EL}, every other language keeps its own words`, !('barsRestaurantsLead' in now[EL]) && kept, JSON.stringify(L.map(l => [l, now[l].barsRestaurantsLead])));
      }
      ok(`${tag}: no page errors (Ca La Kimberly)`, !errors.length, errors.join(' | '));
      await ctx.close(); }
    // A guide with none: the "+" in each step; opened, typed, emptied.
    { const { ctx, p, errors } = await open(browser, bare, w, h, { 'porta-lang-v1': lang }); await noPics(ctx);
      let last = null;
      await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { const q = route.request();
        if (q.method() === 'PATCH') { try { const j = JSON.parse(q.postData() || '{}'); if (j.draft && j.draft.content) last = j.draft; else if ('draft' in j && !j.draft) last = null; } catch (e) { /* not a draft */ } return route.fulfill({ status: 204, body: '' }); }
        return route.fallback(); });
      await p.goto(`http://editor.test/?lang=${lang}#guide`); await ready(p); await settle(p, 900);
      const EL = await p.$eval('#c_lang', e => e.value).catch(() => 'en'), I = () => (last || { content: bare.content }).content.i18n || {};
      const adds = []; for (const [step, k] of STEPS) { await go(p, '#' + step); const o = await ol(p); adds.push([step, o && !o.field && o.add === k ? 'ok' : JSON.stringify(o)]); }
      ok(`${tag}: a guide with no own lines: one "+" in each of Eat and drink, Attractions, Local events, House guide, Name and languages`, adds.every(x => x[1] === 'ok'), JSON.stringify(adds.filter(x => x[1] !== 'ok')));
      await go(p, '#guide'); await p.$eval('.edz .cm-ol', e => e.scrollIntoView({ block: 'center' }));
      const cg = await clear(p); ok(`${tag}: Name and languages, the map's "+": nothing overlaps, no word cut`, !cg.bad.length && !cg.wide, cg.bad.join(' | '));
      await go(p, '#restaurants'); await p.$eval('.edz .cm-ol', e => e.scrollIntoView({ block: 'center' }));
      if (w === 1280 || lang !== 'en') await (await p.$('.edz .cm-ol')).screenshot({ path: join(SH, `editor-plus-${w}-${lang}.png`) });
      const c1 = await clear(p); ok(`${tag}: the "+" in Eat and drink: nothing overlaps, no word cut, nothing wider than the screen`, !c1.bad.length && !c1.wide, c1.bad.join(' | '));
      await p.click('[data-oladd="barsRestaurantsLead"]'); await settle(p, 300);
      const o1 = await ol(p);
      ok(`${tag}: "+" opens the field, ready to type, the engine's line in the language being edited as its placeholder`, o1 && o1.field && o1.field.focus && o1.field.v === '' && o1.field.ph === ENG[EL].barsRestaurantsLead && !o1.add, JSON.stringify(o1));
      const typed = 'Tried and loved, all within a short drive.';
      await p.fill('[data-ol="barsRestaurantsLead"]', typed); await settle(p, 2500);
      const langs = (bare.content.site.languages || L), all = langs.map(l => (I()[l] || {}).barsRestaurantsLead);
      ok(`${tag}: a line typed is the guide's own in every one of its languages (none had words of its own), the rest of its i18n untouched`, all.every(x => x === typed) && langs.every(l => cmpSame({ ...(I()[l] || {}), barsRestaurantsLead: undefined }, { ...(bare.content.i18n[l] || {}), barsRestaurantsLead: undefined })), JSON.stringify(all));
      const pill = await p.$eval('#cmPill', e => e.className).catch(() => '');
      ok(`${tag}: the step says Changed`, /\bchk\b/.test(pill), pill);
      await (await p.$('.edz .cm-ol')).screenshot({ path: join(SH, `editor-field-${w}-${lang}.png`) });
      const c2 = await clear(p); ok(`${tag}: the field with a line: nothing overlaps, no word cut, nothing wider than the screen`, !c2.bad.length && !c2.wide, c2.bad.join(' | '));
      await p.fill('[data-ol="barsRestaurantsLead"]', ''); await settle(p, 2500);
      const gone = langs.filter(l => 'barsRestaurantsLead' in (I()[l] || {}));
      ok(`${tag}: emptied, the line leaves every language (guests get the engine's line back, never an empty one)`, !gone.length && langs.every(l => cmpSame(I()[l] || {}, bare.content.i18n[l] || {})), gone.join());
      await go(p, '#todo'); await go(p, '#restaurants'); const o2 = await ol(p);
      ok(`${tag}: back on the step, the emptied line is the "+" again`, o2 && !o2.field && o2.add === 'barsRestaurantsLead', JSON.stringify(o2));
      if (w === 1280) {
        // The map's name in Name and languages; a language with its own words keeps them when another is emptied.
        await go(p, '#guide'); await p.click('[data-oladd="mapLabel"]'); await settle(p, 300);
        const om = await ol(p); ok(`${tag}: Name and languages: the map's name opens with the engine's as placeholder`, om && om.field && om.field.k === 'mapLabel' && om.field.ph === ENG[EL].mapLabel, JSON.stringify(om));
        await p.fill('[data-ol="mapLabel"]', 'Map of places around the test house'); await settle(p, 2500);
        await (await p.$('.edz .cm-ol')).screenshot({ path: join(SH, `editor-map-name-${w}-${lang}.png`) });
        const other = langs.find(l => l !== EL);
        await p.selectOption('#c_lang', other); await settle(p, 600);
        await p.fill('[data-ol="mapLabel"]', 'Own words in another language'); await settle(p, 2500);
        const both = langs.map(l => (I()[l] || {}).mapLabel), ph = await p.$eval('[data-ol="mapLabel"]', e => e.placeholder);
        await p.selectOption('#c_lang', EL); await settle(p, 600);
        await p.fill('[data-ol="mapLabel"]', ''); await settle(p, 2500);
        const after = langs.filter(l => 'mapLabel' in (I()[l] || {}));
        ok(`${tag}: typed in another language (its placeholder the engine's in that language), every language follows while it still had the same words, as every text of the editor; emptied, none is left`, both.every(x => x === 'Own words in another language') && ph === ENG[other].mapLabel && !after.length, JSON.stringify({ both, ph, after }));
      }
      ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
      await ctx.close(); }
  }
  // A guest's pages in German at 360 px: a guide whose i18n holds the lines shows them where Ca La Kimberly shows its own
  // (under the titles of Eat and drink, Things to do, Local events, the house guide; the big map's name); without them, the engine's.
  const OWN = { barsRestaurantsLead: 'Unsere Lieblinge, alle nah am Haus.', whatToDoLead: 'Ausflüge und Strände, höchstens eine Stunde entfernt.', eventsLead: 'Feste und Märkte rund um das Testhaus.', houseGuideLead: 'Alles über das Testhaus.', mapLabel: 'Karte der Orte rund um das Testhaus' };
  for (const [name, c, want] of [['with its own lines', (() => { const x = JSON.parse(JSON.stringify(bare.content)); x.i18n.de = { ...(x.i18n.de || {}), ...OWN }; return x; })(), OWN], ['with none', bare.content, Object.fromEntries(Object.keys(OWN).map(k => [k, ENG.de[k]]))]]) {
    const { ctx, p, errors } = await open(browser, base, 360, 780); await noPics(ctx); await viewerOn(ctx);
    await ctx.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/guides'), route => json(route, [{ content: c, theme: base.theme, status: 'published' }]));
    const got = {};
    for (const [route, k] of [['#s/restaurants', 'barsRestaurantsLead'], ['#s/todo', 'whatToDoLead'], ['#s/events', 'eventsLead'], ['#s/message', 'houseGuideLead']]) {
      await p.goto(`http://editor.test/${base.slug}?lang=de${route}`); await p.waitForSelector('#view h2.title', { timeout: 15000 }).catch(() => {}); await settle(p, 600);
      got[k] = await p.$eval('#view .wrap > div > .lead', e => e.textContent).catch(() => null);
      if (k === 'barsRestaurantsLead' && name === 'with its own lines') await p.screenshot({ path: join(SH, 'guest-eat-own-line-360-de.png') });
    }
    await p.goto(`http://editor.test/${base.slug}?lang=de#map`); await p.waitForSelector('#mapgl[aria-label]', { timeout: 15000 }).catch(() => {}); await settle(p, 600);
    got.mapLabel = await p.$eval('#mapgl', e => e.getAttribute('aria-label')).catch(() => null);
    ok(`own lines, a guest's pages in de at 360, a guide ${name}: ${name === 'with none' ? 'the engine\'s lines' : 'its own lines'} under the titles and as the map's name`, cmpSame(got, want), JSON.stringify(got));
    ok(`own lines, a guest's pages (${name}): no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
}

// ---- A place's small fields (3 Dec 2026, the audit's gap 6; editor.js PL_MORE, plOptGone, plWiki; engine/src/modules/places/
// README.md rule 33): on every place of Attractions, Eat and drink and Nightlife, "Opening hours, in words", "About the price"
// and a Wikipedia page are a quiet "+" until the place has them, a field once it has; a "+" opens the field ready to type; a
// text typed goes into every language, emptied the key goes; a page that is not a web address is not written and the field
// says why; a web address is. Ca La Kimberly's places show their own (a town's words to look up, kept). A new place has the
// three "+". Nothing overlaps at 1280 px in English and at 360 px in French and Catalan. Then a guest's Things to do in German
// at 360 px with a place holding the three fields, drawn as Ca La Kimberly's are, a page of Wikipedia named Wikipedia and
// another page "Mehr erfahren". Saves are answered here and kept in memory: nothing reaches the database. Pictures in
// shots/place-fields/.
async function gPlaceFields() {
  const SH = join(SHOTS, 'place-fields'); mkdirSync(SH, { recursive: true });
  const GAPP_DIR = join(ROOT, 'onboarding-site/g-app'), L = ['en', 'es', 'fr', 'ca', 'de', 'nl'], six = o => Object.fromEntries(L.map(l => [l, o[l] || o.en]));
  const base = JSON.parse(JSON.stringify(E)); base.draft = null;
  const T0 = base.content.files.todo.items, ib = T0.findIndex(x => x.id === 'bowling'), ia = T0.findIndex(x => x.id === 'altafulla');
  const BP = `files/todo/items/${ib}`, AP = `files/todo/items/${ia}`, C = p => `details.cmi[data-open="${p}"]`;
  const viewerOn = ctx => ctx.route(u => u.host === 'editor.test' && (atGuide(u.pathname) || u.pathname.startsWith('/g-app/')), route => { const u = new URL(route.request().url());
    if (atGuide(u.pathname)) return route.fulfill({ status: 200, contentType: 'text/html', body: readFileSync(join(GAPP_DIR, 'viewer.html'), 'utf8').replace('__GOOGLE_MAPS_BROWSER_KEY__', '') });
    const f = join(ROOT, 'onboarding-site', u.pathname); return existsSync(f) ? route.fulfill({ status: 200, contentType: ({ '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' })[(f.match(/\.\w+$/) || [''])[0]] || 'application/octet-stream', body: readFileSync(f) }) : route.fulfill({ status: 404, body: '' }); });
  const noPics = ctx => ctx.route(u => u.host !== 'editor.test' && /\.(jpe?g|png|webp)$/i.test(u.pathname), r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG4 }));
  const clear = (p, sel) => p.evaluate(sel => { const hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1, bad = [], c = document.querySelector(sel);
    if (!c) return { bad: ['no card'], wide: false };
    for (const box of [c, ...c.querySelectorAll('.cmb, .grid, .pl-form, .f, .qf-more, .pl-found, .pl-ls')]) {
      const kids = [...box.children].filter(e => e.getClientRects().length && !e.hidden && getComputedStyle(e).position !== 'absolute').map(e => [e, e.getBoundingClientRect()]);
      for (const [i, [e, r]] of kids.entries()) for (const [f, q] of kids.slice(i + 1)) if (hit(r, q)) bad.push(`${e.className || e.tagName} / ${f.className || f.tagName}`);
      for (const [e, r] of kids) if (r.right > box.getBoundingClientRect().right + 1) bad.push('out: ' + (e.className || e.tagName)); }
    for (const e of c.querySelectorAll('label, .lab, .qf-more .btn, summary b')) if (e.scrollWidth > e.clientWidth + 1) bad.push('cut: ' + e.textContent.slice(0, 30));
    for (const e of c.querySelectorAll('.qf-more .btn')) { const rg = document.createRange(); rg.selectNodeContents(e.lastChild); const tops = [...rg.getClientRects()].map(r => r.top); if (tops.length && Math.max(...tops) - Math.min(...tops) > 4) bad.push('two lines: ' + e.textContent); }
    return { bad, wide: document.documentElement.scrollWidth > innerWidth }; }, sel);
  const openChange = async (p, path) => { await p.$eval(`${C(path)} > summary`, e => { e.scrollIntoView({ block: 'center' }); if (!e.parentElement.open) e.click(); }); await settle(p, 300);
    if (!(await p.$(`${C(path)} .pl-form`))) { await p.click(`${C(path)} [data-cchg="${path}"]`); await settle(p, 300); } };
  const adds = (p, path) => p.$$eval(`${C(path)} [data-pladd]`, els => els.map(e => e.dataset.k));
  const focused = p => p.evaluate(() => { const a = document.activeElement || {}; return (a.dataset && (a.dataset.p || a.dataset.cwiki)) || ''; });
  for (const [w, h, lang] of [[1280, 860, 'en'], [360, 780, 'fr'], [360, 780, 'ca']]) {
    const { ctx, p, errors } = await open(browser, base, w, h, { 'porta-lang-v1': lang }), tag = `place fields, ${w} ${lang}`; await noPics(ctx);
    let last = null;
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { const q = route.request();
      if (q.method() === 'PATCH') { try { const j = JSON.parse(q.postData() || '{}'); if (j.draft && j.draft.content) last = j.draft; else if ('draft' in j && !j.draft) last = null; } catch (e) { /* not a draft */ } return route.fulfill({ status: 204, body: '' }); }
      return route.fallback(); });
    await p.goto(`http://editor.test/?lang=${lang}#todo`); await ready(p); await settle(p, 900);
    const B = () => (last || { content: base.content }).content.files.todo.items[ib], langs = base.content.site.languages || L;
    // Ca La Kimberly's Altafulla: its words to look up in the Wikipedia field, said as such; the two other fields as "+".
    await openChange(p, AP);
    const al = await p.evaluate(sel => { const f = document.querySelector(sel + ' [data-cwiki]'); return f ? { v: f.value, hint: f.closest('.f').querySelector('.hint').textContent } : null; }, C(AP));
    ok(`${tag}: Altafulla's Wikipedia words are in their field, said to give the article in the guest's language; its other two fields are "+"`, al && al.v === T0[ia].wiki && /article|l’article|l'article|l’article de la Viquip/.test(al.hint) && cmpSame(await adds(p, AP), ['hours', 'priceNote']), JSON.stringify(al));
    // A place with none of the three: three quiet "+", on one line each, nothing overlaps.
    await openChange(p, BP);
    ok(`${tag}: a place with none of them (the bowling) has the three as "+" buttons and no empty field`, cmpSame(await adds(p, BP), ['hours', 'priceNote', 'wiki']) && !(await p.$(`${C(BP)} [data-p="${BP}/hours"], ${C(BP)} [data-cwiki]`)));
    await (await p.$(`${C(BP)} .qf-more`)).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SH, `editor-plus-${w}-${lang}.png`) });
    const c0 = await clear(p, C(BP)); ok(`${tag}: the place's form with the "+" buttons: nothing overlaps, no word cut, a button on one line, nothing wider than the screen`, !c0.bad.length && !c0.wide, c0.bad.join(' | '));
    // "+ Opening hours, in words": the field, ready to type; typed, in every language of the guide.
    await p.click(`${C(BP)} [data-pladd][data-k="hours"]`); await settle(p, 300);
    const f1 = await focused(p); const hrs = 'Bookings for groups only on Mondays.';
    await p.keyboard.type(hrs); await settle(p, 2500);
    ok(`${tag}: "+ Opening hours, in words" opens its field ready to type; the words go into every language of the guide; its "+" is gone`, f1 === `${BP}/hours` && langs.every(l => (B().hours || {})[l] === hrs) && !(await adds(p, BP)).includes('hours'), JSON.stringify({ f1, hours: B().hours }));
    await p.click(`${C(BP)} [data-pladd][data-k="priceNote"]`); await settle(p, 300);
    const f2 = await focused(p); const pn = 'About 8 € a game, shoes included.';
    await p.keyboard.type(pn); await settle(p, 2500);
    ok(`${tag}: "+ About the price" the same`, f2 === `${BP}/priceNote` && langs.every(l => (B().priceNote || {})[l] === pn), JSON.stringify({ f2, pn: B().priceNote }));
    // The Wikipedia page: words that are no web address are not written, the field says why; an address is.
    await p.click(`${C(BP)} [data-pladd][data-k="wiki"]`); await settle(p, 300);
    const f3 = await focused(p); await p.keyboard.type('El Vendrell'); await settle(p, 2500);
    const bad = await p.$eval(`${C(BP)} .pl-wbad`, e => !e.hidden && e.getClientRects().length > 0).catch(() => false), w1 = B().wiki;
    await p.screenshot({ path: join(SH, `editor-wiki-not-an-address-${w}-${lang}.png`) });
    const url = 'https://es.wikipedia.org/wiki/El_Vendrell';
    await p.fill(`${C(BP)} [data-cwiki]`, url); await settle(p, 2500);
    const good = await p.$eval(`${C(BP)} .pl-wbad`, e => e.hidden).catch(() => false);
    ok(`${tag}: "+ Wikipedia page": words that are no web address are not written and the field says so; an address is written as it is`, f3 === BP && bad && w1 === undefined && B().wiki === url && good, JSON.stringify({ f3, bad, w1, now: B().wiki }));
    await (await p.$(`${C(BP)} [data-cwiki]`)).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SH, `editor-fields-${w}-${lang}.png`) });
    if (w === 1280 || lang === 'fr' || lang === 'ca') await p.locator(C(BP)).screenshot({ path: join(SH, `editor-card-${w}-${lang}.png`), style: '#navbar{visibility:hidden}' });
    const c1 = await clear(p, C(BP)); ok(`${tag}: the three fields filled: nothing overlaps, no word cut, nothing wider than the screen`, !c1.bad.length && !c1.wide, c1.bad.join(' | '));
    // Emptied: the keys go; back on the step, the "+" again.
    await p.fill(`${C(BP)} [data-p="${BP}/hours"]`, ''); await p.fill(`${C(BP)} [data-cwiki]`, ''); await p.fill(`${C(BP)} [data-p="${BP}/priceNote"]`, ''); await settle(p, 2500);
    const gone = ['hours', 'priceNote', 'wiki'].filter(k => k in B());
    await go(p, '#restaurants'); await go(p, '#todo'); await openChange(p, BP);
    ok(`${tag}: emptied, the three keys leave the place (guests never get an empty line or a dead button), and the "+" are back`, !gone.length && cmpSame(await adds(p, BP), ['hours', 'priceNote', 'wiki']), gone.join());
    if (w === 1280) {   // a new place: the three "+"
      await p.click('[data-addit="files/todo/items"]'); await settle(p, 600);
      const np = `files/todo/items/${T0.length}`; await openChange(p, np);
      ok(`${tag}: a new place has the three "+" too`, cmpSame(await adds(p, np), ['hours', 'priceNote', 'wiki']));
    }
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // A guest's Things to do in German at 360 px: the bowling with the three fields (a page of Wikipedia) and the karting with a
  // page that is not Wikipedia's: the opened rows show the hours in words and the price note as Ca La Kimberly's places do,
  // the buttons "Wikipedia" and "Mehr erfahren"; Altafulla keeps its search in German.
  { const { ctx, p, errors } = await open(browser, base, 360, 780); await noPics(ctx); await viewerOn(ctx);
    const made = JSON.parse(JSON.stringify(base.content)), T = made.files.todo.items, ik = T.findIndex(x => x.id === 'karting-vendrell');
    Object.assign(T[ib], { hours: six({ en: 'Groups only on Mondays.', de: 'Montags nur für Gruppen.' }), priceNote: six({ en: 'About 8 € a game.', de: 'Etwa 8 € pro Spiel.' }), wiki: 'https://de.wikipedia.org/wiki/Bowling' });
    T[ik].wiki = 'https://www.example.org/karting';
    await ctx.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/guides'), route => json(route, [{ content: made, theme: base.theme, status: 'published' }]));
    await p.goto(`http://editor.test/${base.slug}?lang=de#s/todo`); await p.waitForSelector('.mlist', { timeout: 15000 }).catch(() => {}); await settle(p, 800);
    const row = id => p.evaluate(async id => { const r = document.querySelector(`details.mrow[data-id="todo-${id}"]`); if (!r) return null; if (!r.open) r.querySelector('summary').click(); await new Promise(x => setTimeout(x, 300));
      return { hn: [...r.querySelectorAll('.mbody > .hnote:not(.pnote)')].map(e => e.textContent), pn: [...r.querySelectorAll('.pnote')].map(e => e.textContent), btns: [...r.querySelectorAll('.actions a')].map(a => [a.textContent.trim(), a.getAttribute('href')]),
        order: [...r.querySelector('.mbody').children].map(e => e.className.split(' ')[0] || e.tagName) }; }, id);
    const b = await row('bowling'), k = await row('karting-vendrell'), a = await row('altafulla');
    ok('place fields, a guest\'s Things to do in de, 360: the place shows its hours in words, then its comment, then the price note, and a Wikipedia button to the page pasted',
      b && cmpSame(b.hn, ['Montags nur für Gruppen.']) && b.pn.length === 1 && /^Etwa 8\s€ pro Spiel\.$/.test(b.pn[0]) && b.btns.some(([t, u]) => t === 'Wikipedia' && u === 'https://de.wikipedia.org/wiki/Bowling') && b.order.indexOf('hnote') < b.order.indexOf('note'), JSON.stringify(b));
    ok('place fields, the guest\'s side: a page that is not Wikipedia\'s is "Mehr erfahren"; Altafulla\'s words still search Wikipedia in German',
      k && k.btns.some(([t, u]) => t === 'Mehr erfahren' && u === 'https://www.example.org/karting') && a && a.btns.some(([t, u]) => t === 'Wikipedia' && u === 'https://de.wikipedia.org/w/index.php?search=Altafulla&go=Go'), JSON.stringify({ k: k && k.btns, a: a && a.btns }));
    await (await p.$('details.mrow[data-id="todo-bowling"]')).scrollIntoViewIfNeeded(); await (await p.$('details.mrow[data-id="todo-bowling"]')).screenshot({ path: join(SH, 'guest-place-360-de.png') });
    ok('place fields, the guest\'s page: nothing wider than the screen, no page errors', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) && !errors.length, errors.join(' | '));
    await ctx.close(); }
}

// ---- The house page's facts and rooms (3 Dec 2026, the audit's gap 7; editor.js cmHousePage, hrAddRoom; engine/src/modules/
// house/README.md rules 23 and 24): a fact's icon from the guide's one table (the four, Ca La Kimberly's pressed), another
// picked is written, picked again it goes; "+ Add a room" offers the builder's room names in the maker's language, numbered
// after the guide's own ("Bedroom 4"), then "Another room"; a room added is { room in every language, photos: [] }, open, its
// row saying guests do not see it yet; a photo added with the editor's control; a room deleted after one confirmation. Nothing
// overlaps at 1280 px in English and at 360 px in French and Catalan. Then a guest's house page in German at 360 px: a new
// room with a photo shows, one with none leaves no heading; a fact's chosen icon is drawn, one with none has no circle; three
// facts leave no hole. Saves are answered here and kept in memory. Pictures in shots/house-rooms/.
async function gHouseRooms() {
  const SH = join(SHOTS, 'house-rooms'); mkdirSync(SH, { recursive: true });
  const GAPP_DIR = join(ROOT, 'onboarding-site/g-app'), L = ['en', 'es', 'fr', 'ca', 'de', 'nl'], six = o => Object.fromEntries(L.map(l => [l, o[l] || o.en]));
  const GW = JSON.parse(readFileSync(join(ROOT, 'engine/scripts/generator-words.json'), 'utf8')), NUM = GW.numbered;
  const icSrc = readFileSync(join(ROOT, 'engine/src/modules/house/icons.js'), 'utf8'), ICONS = [...icSrc.matchAll(/\n {2}(\w+): /g)].map(m => m[1]);
  const base = JSON.parse(JSON.stringify(E)); base.draft = null;
  const HP0 = base.content.files['house-page'], P = 'files/house-page', C = p => `details.cmi[data-open="${p}"]`;
  const viewerOn = ctx => ctx.route(u => u.host === 'editor.test' && (atGuide(u.pathname) || u.pathname.startsWith('/g-app/')), route => { const u = new URL(route.request().url());
    if (atGuide(u.pathname)) return route.fulfill({ status: 200, contentType: 'text/html', body: readFileSync(join(GAPP_DIR, 'viewer.html'), 'utf8').replace('__GOOGLE_MAPS_BROWSER_KEY__', '') });
    const f = join(ROOT, 'onboarding-site', u.pathname); return existsSync(f) ? route.fulfill({ status: 200, contentType: ({ '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' })[(f.match(/\.\w+$/) || [''])[0]] || 'application/octet-stream', body: readFileSync(f) }) : route.fulfill({ status: 404, body: '' }); });
  const noPics = ctx => ctx.route(u => u.host !== 'editor.test' && /\.(jpe?g|png|webp)$/i.test(u.pathname), r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG4 }));
  const openCard = async (p, sel) => { await p.$eval(`${sel} > summary`, e => { e.scrollIntoView({ block: 'center' }); if (!e.parentElement.open) e.click(); }); await settle(p, 300); };
  const clear = p => p.evaluate(() => { const hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1, bad = [];
    for (const box of document.querySelectorAll('.edz details.cmi[open] .cmb, .edz details.cmi > summary, .edz .rb-ready, .edz .cm-icons, .edz .thumbs')) {
      const kids = [...box.children].filter(e => e.getClientRects().length && getComputedStyle(e).position !== 'absolute').map(e => [e, e.getBoundingClientRect()]);
      for (const [i, [e, r]] of kids.entries()) for (const [f, q] of kids.slice(i + 1)) if (hit(r, q)) bad.push(`${e.className || e.tagName} / ${f.className || f.tagName}`);
      for (const [e, r] of kids) if (r.right > box.getBoundingClientRect().right + 1) bad.push('out: ' + (e.className || e.tagName)); }
    for (const e of document.querySelectorAll('.edz .rb-k b, .edz .rb-k small, .edz label, .edz .lab, .edz .cm-h, .edz .cmi > summary b, .edz .cm-add')) if (e.scrollWidth > e.clientWidth + 1) bad.push('cut: ' + e.textContent.slice(0, 30));
    for (const e of document.querySelectorAll('.edz [data-hraddopen], .edz [data-cdel^="files/house-page/tour/"]')) { const rg = document.createRange(); rg.selectNodeContents(e); const tops = [...rg.getClientRects()].map(r => r.top); if (tops.length && Math.max(...tops) - Math.min(...tops) > 4) bad.push('two lines: ' + e.textContent); }
    return { bad, wide: document.documentElement.scrollWidth > innerWidth }; });
  for (const [w, h, lang] of [[1280, 860, 'en'], [360, 780, 'fr'], [360, 780, 'ca']]) {
    const { ctx, p, errors } = await open(browser, base, w, h, { 'porta-lang-v1': lang }), tag = `house rooms, ${w} ${lang}`; await noPics(ctx);
    let last = null;
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { const q = route.request();
      if (q.method() === 'PATCH') { try { const j = JSON.parse(q.postData() || '{}'); if (j.draft && j.draft.content) last = j.draft; else if ('draft' in j && !j.draft) last = null; } catch (e) { /* not a draft */ } return route.fulfill({ status: 204, body: '' }); }
      return route.fallback(); });
    await p.goto(`http://editor.test/?lang=${lang}#housepage`); await ready(p); await settle(p, 900);
    const HP = () => (last || { content: base.content }).content.files['house-page'], langs = base.content.site.languages || L, L0 = langs[0];
    // The facts: each row shows its icon; the picker offers the table's icons, the fact's own pressed.
    const H0 = `${P}/highlights/0`; await openCard(p, C(H0));
    const ic = await p.$$eval(`${C(H0)} [data-icopick]`, els => els.map(e => [e.dataset.v, e.getAttribute('aria-pressed'), !!e.querySelector('svg')]));
    const rowDots = await p.$$eval(`details.cmi[data-open^="${P}/highlights/"] > summary`, ss => ss.map(s => !!s.querySelector('.hg-dot svg')));
    ok(`${tag}: a fact's icon picker offers the guide's table (${ICONS.join(', ')}), Ca La Kimberly's own pressed; each fact's row shows its icon`, cmpSame(ic.map(x => x[0]), ICONS) && ic.every(x => x[2]) && cmpSame(ic.filter(x => x[1] === 'true').map(x => x[0]), [HP0.highlights[0].icon]) && rowDots.length === HP0.highlights.length && rowDots.every(Boolean), JSON.stringify({ ic, rowDots }));
    const other = ICONS.find(k => k !== HP0.highlights[0].icon);
    await p.click(`${C(H0)} [data-icopick][data-v="${other}"]`); await settle(p, 2500); const i1 = HP().highlights[0].icon;
    await p.click(`${C(H0)} [data-icopick][data-v="${other}"]`); await settle(p, 2500); const i2 = 'icon' in HP().highlights[0];
    const noneDot = await p.$eval(`${C(H0)} > summary .hg-dot`, e => e.classList.contains('hp-none') && !e.querySelector('svg')).catch(() => false);
    await p.click(`${C(H0)} [data-icopick][data-v="${HP0.highlights[0].icon}"]`); await settle(p, 2500);
    ok(`${tag}: another icon picked is the fact's; picked again it goes (its row an empty outline), then its own back`, i1 === other && !i2 && noneDot && HP().highlights[0].icon === HP0.highlights[0].icon, JSON.stringify({ i1, i2, noneDot }));
    await (await p.$(`${C(H0)} .cm-icons`)).scrollIntoViewIfNeeded(); if (w === 1280 || lang !== 'en') await p.screenshot({ path: join(SH, `editor-fact-icon-${w}-${lang}.png`) });
    const c0 = await clear(p); ok(`${tag}: a fact open with its icons: nothing overlaps, no word cut, nothing wider than the screen`, !c0.bad.length && !c0.wide, c0.bad.join(' | '));
    // "+ Add a room": the builder's names in the maker's language, a bedroom after Ca La Kimberly's three as "Bedroom 4".
    const n0 = (HP0.tour || []).length;
    await p.$eval('[data-hraddopen]', e => e.scrollIntoView({ block: 'center' })); await p.click('[data-hraddopen]'); await settle(p, 300);
    const list = await p.$$eval('#hrAdd [data-hradd]', els => els.map(e => [e.dataset.hradd, e.querySelector('b').textContent.trim()]));
    const nth = b => { const rx = new RegExp('^' + GW.lines[b][L0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?: (\\d+))?$', 'i'), ns = (HP0.tour || []).map(r => String((r.room || {})[L0] || '').match(rx)).filter(Boolean).map(m => +(m[1] || 1)); return ns.length ? Math.max(...ns) + 1 : 0; };
    const want = NUM.map(b => `${GW.lines[b][lang] || GW.lines[b].en}${nth(b) ? ' ' + nth(b) : ''}`);
    ok(`${tag}: "+ Add a room" offers the builder's rooms in the maker's language, numbered after the guide's own (${want[2]}), then "Another room"`, cmpSame(list.map(x => x[1]), [...want, list[list.length - 1][1]]) && list[list.length - 1][0] === '' && nth('Bedroom') > 1, JSON.stringify(list));
    await (await p.$('#hrAdd')).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SH, `editor-add-list-${w}-${lang}.png`) });
    const c1 = await clear(p); ok(`${tag}: the list of rooms: nothing overlaps, no word cut, the button on one line, nothing wider than the screen`, !c1.bad.length && !c1.wide, c1.bad.join(' | '));
    const bi = NUM.indexOf('Bedroom'); await p.click(`#hrAdd [data-hradd="${bi}"]`); await settle(p, 2500);
    let T = HP().tour || [], R = T[T.length - 1] || {}, RP = `${P}/tour/${T.length - 1}`;
    const note = await p.$eval(`${C(RP)} > summary .pl-hid`, e => !e.classList.contains('hg-ok') && getComputedStyle(e).display !== 'none').catch(() => null);
    ok(`${tag}: a bedroom added: "${GW.lines.Bedroom[L0]} ${nth('Bedroom')}" in every language of the guide, no photo yet, at the end, open; its row says guests do not see it yet`,
      T.length === n0 + 1 && langs.every(l => R.room[l] === `${GW.lines.Bedroom[l]} ${nth('Bedroom')}`) && cmpSame(R.photos, []) && await p.$eval(C(RP), d => d.open) && note === true, JSON.stringify({ R, note }));
    // Its photo, with the editor's own control (the upload answered here); the row's note goes.
    await p.setInputFiles(`${C(RP)} input[data-phadd="${RP}/photos"]`, { name: 'room.png', mimeType: 'image/png', buffer: PNG4 }); await settle(p, 2500);
    T = HP().tour; const ph = (T[T.length - 1].photos || []);
    const note2 = await p.$eval(`${C(RP)} > summary .pl-hid`, e => e.classList.contains('hg-ok')).catch(() => null);
    ok(`${tag}: a photo added with the editor's control is the room's; its row no longer says guests do not see it`, ph.length === 1 && /^guide\/u-.+\.jpg$/.test(ph[0]) && note2 === true, JSON.stringify({ ph, note2 }));
    // "Another room": its name field ready to type, typed in every language.
    await p.$eval('[data-hraddopen]', e => e.scrollIntoView({ block: 'center' })); await p.click('[data-hraddopen]'); await settle(p, 300); await p.click('#hrAdd [data-hradd=""]'); await settle(p, 400);
    const f = await p.evaluate(() => (document.activeElement || {}).dataset ? document.activeElement.dataset.p || '' : ''); const named = 'Games room';
    await p.keyboard.type(named); await settle(p, 2500); T = HP().tour; const R2 = T[T.length - 1], RP2 = `${P}/tour/${T.length - 1}`;
    ok(`${tag}: "Another room": a room of the host's, its name ready to type and written in every language`, f === `${RP2}/room` && langs.every(l => R2.room[l] === named) && cmpSame(R2.photos, []), JSON.stringify({ f, R2 }));
    await p.locator(C(RP2)).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SH, `editor-room-${w}-${lang}.png`) });
    if (w === 1280 || lang !== 'en') await p.locator(C(RP)).screenshot({ path: join(SH, `editor-room-card-${w}-${lang}.png`), style: '#navbar{visibility:hidden}' });
    const c2 = await clear(p); ok(`${tag}: the new rooms open: nothing overlaps, no word cut, nothing wider than the screen`, !c2.bad.length && !c2.wide, c2.bad.join(' | '));
    // Deleted after one confirmation.
    const del = `${C(RP2)} [data-cdel="${RP2}"]`; await p.click(del); await settle(p, 300); const asked = await p.$eval(del, e => e.textContent).catch(() => '');
    const still = HP().tour.length; await p.click(del); await settle(p, 2500);
    ok(`${tag}: "Delete this room" asks once, then the room is gone, the others kept`, /Sure|Vraiment|Segur/i.test(asked) && still === n0 + 2 && HP().tour.length === n0 + 1 && HP().tour[n0].room[L0] === R.room[L0], asked);
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // A guest's house page in German at 360 px: three facts (one with no icon, one with the view's), a new room with a photo and
  // one with none.
  { const { ctx, p, errors } = await open(browser, base, 360, 780); await noPics(ctx); await viewerOn(ctx);
    const made = JSON.parse(JSON.stringify(base.content)), hp = made.files['house-page'], pic = (hp.tour || [])[0].photos[0];
    hp.highlights = [{ ...hp.highlights[0] }, { icon: 'view', t: six({ en: 'Sea views', de: 'Meerblick' }) }, { t: six({ en: 'Free parking', de: 'Kostenloses Parken' }), s: six({ en: 'In the street', de: 'Auf der Straße' }) }];
    hp.tour = [...hp.tour, { room: six({ en: 'Bedroom 4', de: 'Schlafzimmer 4' }), photos: [pic] }, { room: six({ en: 'Games room', de: 'Spielzimmer' }), photos: [] }];
    await ctx.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/guides'), route => json(route, [{ content: made, theme: base.theme, status: 'published' }]));
    await p.goto(`http://editor.test/${base.slug}?lang=de#s/house`); await p.waitForSelector('.hhl', { timeout: 15000 }).catch(() => {}); await settle(p, 1200);
    const g = await p.evaluate(() => { const hl = [...document.querySelectorAll('.hhl > div')], b = hl.map(e => e.getBoundingClientRect()), box = document.querySelector('.hhl').getBoundingClientRect();
      const rows = [...new Set(b.map(r => Math.round(r.top)))].map(t => b.filter(r => Math.round(r.top) === t));
      return { dots: hl.map(e => { const d = e.querySelector('.dot path'); return d ? d.getAttribute('d').slice(0, 12) : null; }), full: rows.every(r => Math.abs(r.reduce((s, x) => s + x.width, 0) + (r.length - 1) * 10 - box.width) < 2),
        rooms: [...document.querySelectorAll('.tour h4')].map(e => e.textContent), empty: [...document.querySelectorAll('.tour .gphotos')].filter(e => !e.children.length).length, wide: document.documentElement.scrollWidth > innerWidth }; });
    const viewD = (icSrc.match(/view: GI\('<path d="([^"]{12})/) || [])[1];
    ok('house rooms, a guest\'s house page in de, 360: three facts fill their rows (no hole), the view\'s icon drawn, a fact with no icon has no circle', g.full && g.dots.length === 3 && !!g.dots[0] && g.dots[1] === viewD && g.dots[2] === null && !g.wide, JSON.stringify(g));
    ok('house rooms, the guest\'s photo tour: the new room with a photo shows under its name, the room with none leaves no heading and no empty row', g.rooms.includes('Schlafzimmer 4') && !g.rooms.includes('Spielzimmer') && g.empty === 0, JSON.stringify(g.rooms.slice(-3)));
    await (await p.$('.hhl')).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SH, 'guest-facts-360-de.png') });
    await p.screenshot({ path: join(SH, 'guest-house-360-de.png'), fullPage: true });
    ok('house rooms, the guest\'s page: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}

// ---- Brand bits (3 Dec 2026, the audit's gap 8; editor.js shHTML, shPick, shFollow, cropHTML, cropSet; engine/src/modules/look/
// README.md rules 15 and 16): in Name and languages, the picture a shared link shows (the cover photo, the logo, the guide's
// own picture pressed as Ca La Kimberly has one), picked, undone, an upload of the host's, the card following the name as it
// is typed; a cover that changes takes the link's picture with it when the link showed the cover. In The look, the point of
// the cover photo: a tap, the arrow keys (5, Shift 1) and a drag write photoPos "x% y%", the welcome card's shape beside it
// follows, the keys bring it back; none while the cover is drawn. At 1280 px in English and 360 px in French and Catalan:
// nothing overlaps, no word cut, a button's words on one line. Then a guest's Home in German at 360 px: the cover centred on
// the point written, the guide's name as written. Saves are answered here and kept in memory. Pictures in shots/brand-bits/.
async function gBrandBits() {
  const SH = join(SHOTS, 'brand-bits'); mkdirSync(SH, { recursive: true });
  const GAPP_DIR = join(ROOT, 'onboarding-site/g-app');
  const base = JSON.parse(JSON.stringify(E)); base.draft = null;
  const S0 = base.content.site, H0 = base.content.files.house;
  const viewerOn = ctx => ctx.route(u => u.host === 'editor.test' && (atGuide(u.pathname) || u.pathname.startsWith('/g-app/')), route => { const u = new URL(route.request().url());
    if (atGuide(u.pathname)) return route.fulfill({ status: 200, contentType: 'text/html', body: readFileSync(join(GAPP_DIR, 'viewer.html'), 'utf8').replace('__GOOGLE_MAPS_BROWSER_KEY__', '') });
    const f = join(ROOT, 'onboarding-site', u.pathname); return existsSync(f) ? route.fulfill({ status: 200, contentType: ({ '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' })[(f.match(/\.\w+$/) || [''])[0]] || 'application/octet-stream', body: readFileSync(f) }) : route.fulfill({ status: 404, body: '' }); });
  const noPics = ctx => ctx.route(u => u.host !== 'editor.test' && /\.(jpe?g|png|webp)$/i.test(u.pathname), r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG4 }));
  const clear = (p, sel) => p.evaluate(sel => { const hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1, bad = [];
    for (const box of document.querySelectorAll(sel)) {
      const kids = [...box.querySelectorAll(':scope > *, :scope > * > *')].filter(e => e.getClientRects().length && getComputedStyle(e).position !== 'absolute').map(e => [e, e.getBoundingClientRect()]);
      for (const [i, [e, r]] of kids.entries()) for (const [f, q] of kids.slice(i + 1)) if (!e.contains(f) && !f.contains(e) && hit(r, q)) bad.push(`${e.className || e.tagName} / ${f.className || f.tagName}`);
      for (const [e, r] of kids) if (r.right > box.getBoundingClientRect().right + 1) bad.push('out: ' + (e.className || e.tagName)); }
    for (const e of document.querySelectorAll(`${sel} .lab, ${sel} b, ${sel} button, ${sel} label`)) if (e.scrollWidth > e.clientWidth + 1) bad.push('cut: ' + e.textContent.slice(0, 30));
    for (const e of document.querySelectorAll(`${sel} .cm-shopt, ${sel} .cm-file`)) { const rg = document.createRange(); rg.selectNodeContents(e); const tops = [...rg.getClientRects()].filter(r => r.width > 0).map(r => Math.round(r.top + r.height / 2)); if (tops.length && Math.max(...tops) - Math.min(...tops) > 4) bad.push('two lines: ' + e.textContent.trim()); }
    return { bad, wide: document.documentElement.scrollWidth > innerWidth }; }, sel);
  const T_SHARE = { en: 'Picture when you share the link', fr: 'Image quand vous partagez le lien', ca: 'Imatge quan comparteixes l’enllaç' };
  for (const [w, h, lang] of [[1280, 860, 'en'], [360, 780, 'fr'], [360, 780, 'ca']]) {
    const { ctx, p, errors } = await open(browser, base, w, h, { 'porta-lang-v1': lang }), tag = `brand bits, ${w} ${lang}`; await noPics(ctx);
    let last = null;
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { const q = route.request();
      if (q.method() === 'PATCH') { try { const j = JSON.parse(q.postData() || '{}'); if (j.draft && j.draft.content) last = j.draft; else if ('draft' in j && !j.draft) last = null; } catch (e) { /* not a draft */ } return route.fulfill({ status: 204, body: '' }); }
      return route.fallback(); });
    const C = () => (last || { content: base.content }).content, site = () => C().site, house = () => C().files.house;
    // 1. The link's picture, in Name and languages.
    await p.goto(`http://editor.test/?lang=${lang}#guide`); await ready(p); await settle(p, 900);
    const sh = () => p.evaluate(() => ({ lab: (document.querySelector('#l_share') || {}).textContent || '', opts: [...document.querySelectorAll('[data-share]')].map(b => [b.dataset.share, b.getAttribute('aria-pressed'), (b.querySelector('img') || {}).src || '']),
      card: (() => { const c = document.querySelector('#cmShCard .cm-shcard'); return c ? { img: (c.querySelector('img') || {}).src || '', name: (c.querySelector('b') || {}).textContent || '', text: (c.querySelector('span') || {}).textContent || '', at: (c.querySelector('small') || {}).textContent || '' } : null; })() }));
    let s = await sh();
    ok(`${tag}: "${T_SHARE[lang]}" offers the cover photo, the logo and the guide's own picture (${S0.shareImage}) pressed; the card shows that picture, the name, the text under the link and the address`,
      s.lab === T_SHARE[lang] && cmpSame(s.opts.map(o => o[0]), ['cover', 'logo', 'own']) && cmpSame(s.opts.map(o => o[1]), ['false', 'false', 'true']) && s.opts[0][2].endsWith('/' + H0.photo) && s.opts[1][2].endsWith('/' + S0.logo) && s.opts[2][2].endsWith('/' + S0.shareImage)
      && !!s.card && s.card.img.endsWith('/' + S0.shareImage) && s.card.name === S0.name && s.card.text === (S0.shareDescription != null ? S0.shareDescription : S0.description) && s.card.at === E_LIVE.replace(/^https?:\/\//, '') && !last, JSON.stringify(s));
    await (await p.$('.cm-share')).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SH, `editor-share-${w}-${lang}.png`) });
    if (w === 360) await p.locator('.cm-share').screenshot({ path: join(SH, `editor-share-block-${w}-${lang}.png`) });
    let c0 = await clear(p, '.cm-share'); ok(`${tag}: the link's picture and its card: nothing overlaps, no word cut, each button on one line, nothing wider than the screen`, !c0.bad.length && !c0.wide, c0.bad.join(' | '));
    await p.click('[data-share="cover"]'); await settle(p, 2500); s = await sh();
    const toCover = site().shareImage;
    await p.click('[data-share="own"]'); await settle(p, 2500); const back = site().shareImage, s2 = await sh();
    ok(`${tag}: the cover picked is the link's picture (site.shareImage = the cover's file, the card shows it), the own picture still offered; picked again, it is back`,
      toCover === H0.photo && s.card.img.endsWith('/' + H0.photo) && cmpSame(s.opts.map(o => o[1]), ['true', 'false', 'false']) && back === S0.shareImage && s2.card.img.endsWith('/' + S0.shareImage), JSON.stringify({ toCover, back }));
    await p.click('[data-share="logo"]'); await settle(p, 2500); const toLogo = site().shareImage;
    await p.click('[data-share="own"]'); await settle(p, 2500);
    ok(`${tag}: the logo picked is the link's picture, and undone`, toLogo === S0.logo && site().shareImage === S0.shareImage, toLogo);
    if (lang === 'en') {
      // The card follows the name as it is typed; the name typed back, nothing else written.
      await p.fill('#' + 'c_site_name', S0.name + ' Test'); await settle(p, 400); const typed = (await sh()).card.name;
      await p.fill('#c_site_name', S0.name); await settle(p, 2500);
      ok(`${tag}: the card's name follows the guide's name as it is typed`, typed === S0.name + ' Test' && site().name === S0.name, typed);
      // A cover that changes takes the link with it when the link showed the cover; not otherwise.
      await p.click('[data-share="cover"]'); await settle(p, 2500);
      await p.goto(`http://editor.test/?lang=${lang}#look`); await ready(p); await settle(p, 900);
      const other = await p.$$eval('[data-coverpic]', bs => bs.map(b => b.dataset.coverpic)).then(a => a.find(x => x !== H0.photo));
      await p.click(`[data-coverpic="${other}"]`); await settle(p, 2500); const followed = site().shareImage;
      await p.click(`[data-coverpic="${H0.photo}"]`); await settle(p, 2500); const followedBack = site().shareImage;
      await p.goto(`http://editor.test/?lang=${lang}#guide`); await ready(p); await settle(p, 900);
      await p.click('[data-share="own"]').catch(() => {}); await settle(p, 2500); const ownAfter = site().shareImage;
      ok(`${tag}: with the link showing the cover, another cover photo is the link's picture too, and the first one back; the own picture is still offered after the step was left`, !!other && followed === other && followedBack === H0.photo && house().photo === H0.photo && ownAfter === S0.shareImage, JSON.stringify({ other, followed, followedBack, ownAfter }));
    }
    // An upload of the host's: into the guide's storage (answered here), the link's picture, pressed.
    await p.setInputFiles('input[data-phset="site/shareImage"]', { name: 'share.png', mimeType: 'image/png', buffer: PNG4 }); await settle(p, 2500);
    const up = site().shareImage, s3 = await sh();
    ok(`${tag}: a picture uploaded with the editor's control is the link's picture (guide/u-….jpg), "Your picture" pressed, the card shows it`, /^guide\/u-.+\.jpg$/.test(up) && cmpSame(s3.opts.find(o => o[0] === 'own').slice(1, 2), ['true']) && s3.card.img.endsWith('/' + up), JSON.stringify({ up, opts: s3.opts }));
    c0 = await clear(p, '.cm-share'); ok(`${tag}: after the upload: nothing overlaps, no word cut, nothing wider than the screen`, !c0.bad.length && !c0.wide, c0.bad.join(' | '));
    // 2. The cover's point, in The look.
    await p.goto(`http://editor.test/?lang=${lang}#look`); await ready(p); await settle(p, 900);
    const cr = () => p.evaluate(() => { const d = document.querySelector('[data-cropdot]'), im = document.querySelector('.cm-cropres img'), box = document.querySelector('.cm-cropres > div');
      return d ? { left: d.style.left, top: d.style.top, pos: im.style.objectPosition, ratio: box ? +(box.getBoundingClientRect().width / box.getBoundingClientRect().height).toFixed(2) : 0, lab: (document.querySelector('#l_crop') || {}).textContent || '' } : null; });
    let k = await cr();
    ok(`${tag}: the cover's point shows where the guide has it (${H0.photoPos}), the photo beside in the welcome card's shape, nothing written`, !!k && `${k.left} ${k.top}` === H0.photoPos && k.pos === H0.photoPos && k.ratio > 2 && k.ratio < 2.3 && house().photoPos === H0.photoPos, JSON.stringify(k));
    await (await p.$('.cm-crop')).scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SH, `editor-crop-${w}-${lang}.png`) });
    if (w === 360) await p.locator('.cm-crop').screenshot({ path: join(SH, `editor-crop-block-${w}-${lang}.png`) });
    let c1 = await clear(p, '.cm-crop'); ok(`${tag}: the cover's point: nothing overlaps, no word cut, nothing wider than the screen`, !c1.bad.length && !c1.wide, c1.bad.join(' | '));
    const pic = await p.$eval('.cm-croppic img', e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    await p.mouse.click(pic.x + pic.w * 0.25, pic.y + pic.h * 0.8); await settle(p, 2500);
    const tap = house().photoPos; k = await cr();
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('Shift+ArrowUp'); await settle(p, 2500); const keys = house().photoPos;
    await p.mouse.move(pic.x + pic.w * 0.5, pic.y + pic.h * 0.5); await p.mouse.down(); await p.mouse.move(pic.x + pic.w * 0.7, pic.y + pic.h * 0.3, { steps: 5 }); await p.mouse.up(); await settle(p, 2500); const drag = house().photoPos;
    ok(`${tag}: a tap writes the point (photoPos "25% 80%", the dot and the card follow, the dot focused), the arrow keys move it (5, Shift 1), a drag puts it where it is let go`,
      tap === '25% 80%' && k.left === '25%' && k.top === '80%' && k.pos === '25% 80%' && keys === '30% 79%' && drag === '70% 30%', JSON.stringify({ tap, keys, drag, k }));
    // Undone with the keys alone: back to the guide's own point.
    await p.focus('[data-cropdot]'); const [gx, gy] = H0.photoPos.match(/\d+/g).map(Number);
    for (let x = 70; x !== gx;) { const d = gx - x, st = Math.abs(d) >= 5 ? 5 : 1; await p.keyboard.press((st === 1 ? 'Shift+' : '') + (d > 0 ? 'ArrowRight' : 'ArrowLeft')); x += Math.sign(d) * st; }
    for (let y = 30; y !== gy;) { const d = gy - y, st = Math.abs(d) >= 5 ? 5 : 1; await p.keyboard.press((st === 1 ? 'Shift+' : '') + (d > 0 ? 'ArrowDown' : 'ArrowUp')); y += Math.sign(d) * st; }
    await settle(p, 2500);
    ok(`${tag}: with the keys alone the point goes back to the guide's own (${H0.photoPos})`, house().photoPos === H0.photoPos, house().photoPos);
    if (lang === 'en') {
      await p.click('[data-cover="themed"]'); await settle(p, 2500); const none = !(await p.$('.cm-crop'));
      await p.click(`[data-coverpic="${H0.photo}"]`); await settle(p, 2500);
      ok(`${tag}: with the cover drawn from the colours there is no point to set; the photo back, it is there again`, none && !!(await p.$('.cm-crop')) && house().cover === 'photo', String(none));
    }
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // A guest's Home in German at 360 px: the cover centred on the point written, the guide's name as written.
  { const { ctx, p, errors } = await open(browser, base, 360, 780); await noPics(ctx); await viewerOn(ctx);
    const made = JSON.parse(JSON.stringify(base.content)); made.files.house.photoPos = '20% 80%'; made.files.house.cover = 'photo'; made.site.name = 'Casa Prueba'; made.site.shareImage = 'guide/u-test.jpg';
    await ctx.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/guides'), route => json(route, [{ content: made, theme: base.theme, status: 'published' }]));
    await p.goto(`http://editor.test/${base.slug}?lang=de`); await p.waitForSelector('.hc-ph img', { timeout: 15000 }).catch(() => {}); await settle(p, 1200);
    const g = await p.evaluate(() => { const im = document.querySelector('.hc-ph img'); return { pos: im ? getComputedStyle(im).objectPosition : '', name: (document.querySelector('.hc-nm b') || {}).textContent || '', wide: document.documentElement.scrollWidth > innerWidth }; });
    ok('brand bits, a guest\'s Home in de, 360: the cover centred on the point written (20% 80%), the guide\'s name as written', g.pos === '20% 80%' && g.name === 'Casa Prueba' && !g.wide, JSON.stringify(g));
    await p.screenshot({ path: join(SH, 'guest-home-360-de.png') });
    ok('brand bits, the guest\'s Home: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}

// ---- The house's point (4 Dec 2026; editor.js hpHTML, hpPut, hpBack; engine/src/modules/house/README.md rule 25): in
// Name and languages, "Where distances are measured from" folded to a quiet "+" that loads no map; opened, the pin map on the guide's
// point, with no "Remove the pin"; a tap inside 1 km moves the point (the draft holds the two numbers rounded to 5 decimals,
// the step says Changed), a tap or a drag beyond 1 km is refused with one sentence under the map and the point stays, "Put it
// back" writes the anchor (the answers' point) again. Invented coordinates only (41.5, 1.5): the guide's own are replaced
// before anything opens. The map's files are the shared viewer's (g-app/vendor, from the repo), OpenFreeMap answered here
// with an empty style; saves answered here and kept in memory. At 1280 and 360 px in English and French: nothing overlaps,
// no word cut, nothing wider than the screen. Pictures in shots/house-point/.
async function gHousePoint() {
  const SH = join(SHOTS, 'house-point'); mkdirSync(SH, { recursive: true });
  const GAPP_DIR = join(ROOT, 'onboarding-site/g-app'), AT = { lat: 41.5, lng: 1.5 };
  const base = JSON.parse(JSON.stringify(E)); base.draft = null;
  base.answers = { ...(base.answers || {}), lat: AT.lat, lng: AT.lng }; Object.assign(base.content.files.house, AT);
  const mapsOn = async ctx => { await ctx.route(u => u.host === 'editor.test' && u.pathname.startsWith('/g-app/vendor/'), r => { const f = new URL(r.request().url()).pathname; return r.fulfill({ status: 200, contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: readFileSync(join(GAPP_DIR, f.replace('/g-app/', ''))) }); });
    await ctx.route(u => u.host === 'tiles.openfreemap.org', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#dfe6e0' } }] }) })); };
  const noPics = ctx => ctx.route(u => u.host !== 'editor.test' && /\.(jpe?g|png|webp)$/i.test(u.pathname), r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG4 }));
  const km = (a, b) => { const r = x => x * Math.PI / 180, x = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2; return 2 * 6371 * Math.asin(Math.sqrt(x)); };
  const r5 = x => +(+x).toFixed(5);
  const T = { en: { add: 'Where distances are measured from', say: 'That is more than 1 km from where the point started, so it stays where it was.', back: 'Put it back', placed: 'The pin is placed. Drag it, or tap the map, to move it.' },
    fr: { add: 'D’où sont mesurées les distances', say: 'C’est à plus de 1 km de l’endroit où le point était au départ : il reste où il était.', back: 'Le remettre à sa place', placed: 'Le repère est placé. Faites-le glisser, ou touchez la carte, pour le déplacer.' } };
  const st = p => p.evaluate(() => { const b = document.querySelector('.edz .cm-hp'), pm = b && b.querySelector('.pinmap'), cv = pm && pm.querySelector('canvas');
    return { box: !!b, add: !!(b && b.querySelector('[data-hpadd]')), btn: b && b.querySelector('[data-hpadd]') ? b.querySelector('[data-hpadd]').textContent.replace(/^\+\s*/, '') : '', lab: (b && b.querySelector('.lab') || {}).textContent || '',
      map: !!(cv && cv.getBoundingClientRect().height > 100), made: document.querySelectorAll('.cm-hp .pinmap-el').length, marker: pm ? pm.querySelectorAll('.maplibregl-marker').length : 0, off: !!(pm && pm.querySelector('[data-pinoff]')),
      say: pm ? pm.querySelector('.pinmap-say').textContent : '', live: pm ? pm.querySelector('.pinmap-say').getAttribute('aria-live') : '', back: (b && b.querySelector('[data-hpback]') || {}).textContent || '', pill: (document.getElementById('cmPill') || {}).className || '' }; });
  const clear = p => p.evaluate(() => { const hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1, bad = [], box = document.querySelector('.edz .cm-hp');
    if (!box) return { bad: ['no control'], wide: false };
    const br = box.getBoundingClientRect(), blocks = [...box.querySelectorAll(':scope > *, .pinmap > *')].filter(e => e.getClientRects().length && getComputedStyle(e).display !== 'inline' && getComputedStyle(e).position !== 'absolute' && !e.classList.contains('pinmap') && e.getBoundingClientRect().height > 0).map(e => [e, e.getBoundingClientRect()]);
    for (const [i, [e, r]] of blocks.entries()) { for (const [f, q] of blocks.slice(i + 1)) if (!e.contains(f) && !f.contains(e) && hit(r, q)) bad.push(`${e.className || e.tagName} / ${f.className || f.tagName}`); if (r.right > br.right + 1 || r.left < br.left - 1) bad.push('out: ' + (e.className || e.tagName)); }
    for (const s of [box.nextElementSibling, box.previousElementSibling]) if (s && s.getClientRects().length && hit(br, s.getBoundingClientRect())) bad.push('touches ' + (s.className || s.tagName));
    for (const e of box.querySelectorAll('.lab, .btn:not([data-pinmid]), .hint')) if (e.scrollWidth > e.clientWidth + 1) bad.push('cut: ' + e.textContent.slice(0, 30));
    for (const e of box.querySelectorAll('.btn:not([data-pinmid])')) { const rg = document.createRange(); rg.selectNodeContents(e); const tops = [...rg.getClientRects()].filter(r => r.width > 0).map(r => Math.round(r.top + r.height / 2)); if (tops.length && Math.max(...tops) - Math.min(...tops) > 4) bad.push('two lines: ' + e.textContent); }
    // no word split over two lines in the words
    for (const e of box.querySelectorAll('.lab, .hint, .btn')) { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) for (const m of n.data.matchAll(/\S+/g)) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); const ls = new Set([...r.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))); if (ls.size > 1) bad.push('word split: ' + m[0]); } }
    return { bad, wide: document.documentElement.scrollWidth > innerWidth }; });
  // The map opens on the guide's point at zoom 13 and a tap does not move it (cooperative gestures): a point of its box is
  // read in Web Mercator (MapLibre's world: 512 px a tile), and a point of the map is found on the screen the same way.
  const Z = 13, WS = 512 * 2 ** Z, mx = lng => (lng + 180) / 360 * WS, my = lat => (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2 * WS;
  const unx = x => x / WS * 360 - 180, uny = y => (2 * Math.atan(Math.exp(Math.PI * (1 - 2 * y / WS))) - Math.PI / 2) * 180 / Math.PI;
  const mapBox = p => p.$eval('.cm-hp .pinmap-el', e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const at = async (p, fx, fy) => { const b = await mapBox(p), dx = b.w * (fx - 0.5), dy = b.h * (fy - 0.5); return { sx: b.x + b.w * fx, sy: b.y + b.h * fy, lat: uny(my(AT.lat) + dy), lng: unx(mx(AT.lng) + dx) }; };
  const onScreen = async (p, q) => { const b = await mapBox(p); return { x: b.x + b.w / 2 + mx(q.lng) - mx(AT.lng), y: b.y + b.h / 2 + my(q.lat) - my(AT.lat) }; };
  // Where the pin stands: the bottom centre of its drawing, less the few pixels between that and its point (TIP, measured on
  // the guide's point when the map opens: its shadow), read back the same way.
  let TIP = { x: 0, y: 0 };
  const pinPx = async p => { const b = await mapBox(p), r = await p.$eval('.cm-hp .maplibregl-marker', e => { const q = e.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.bottom }; }).catch(() => null);
    return r && { x: r.x - (b.x + b.w / 2), y: r.y - (b.y + b.h / 2) }; };
  const markerAt = async p => { const r = await pinPx(p); return r && { lat: uny(my(AT.lat) + r.y - TIP.y), lng: unx(mx(AT.lng) + r.x - TIP.x) }; };
  const dec5 = x => Math.abs(x * 1e5 - Math.round(x * 1e5)) < 1e-6;
  for (const [w, h, lang] of [[1280, 860, 'en'], [360, 780, 'fr'], [1280, 860, 'fr'], [360, 780, 'en']]) {
    const { ctx, p, errors } = await open(browser, base, w, h, { 'porta-lang-v1': lang }), tag = `house point, ${w} ${lang}`; await noPics(ctx); await mapsOn(ctx);
    let last = null;
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { const q = route.request();
      if (q.method() === 'PATCH') { try { const j = JSON.parse(q.postData() || '{}'); if (j.draft && j.draft.content) last = j.draft; else if ('draft' in j && !j.draft) last = null; } catch (e) { /* not a draft */ } return route.fulfill({ status: 204, body: '' }); }
      return route.fallback(); });
    const H = () => (last || { content: base.content }).content.files.house;
    await p.goto(`http://editor.test/?lang=${lang}#guide`); await ready(p); await settle(p, 900);
    let s = await st(p);
    ok(`${tag}: Name and languages has a quiet "+ ${T[lang].add}" and no map loaded yet`, s.box && s.add && s.btn === T[lang].add && !s.made, JSON.stringify(s));
    await p.$eval('.edz .cm-hp', e => e.scrollIntoView({ block: 'center' })); await p.screenshot({ path: join(SH, `editor-closed-${w}-${lang}.png`) });
    let c = await clear(p); ok(`${tag}: closed: nothing overlaps, no word cut, nothing wider than the screen`, !c.bad.length && !c.wide, c.bad.join(' | '));
    await p.click('[data-hpadd]'); await p.waitForSelector('.cm-hp .pinmap canvas', { timeout: 15000 }).catch(() => {}); await settle(p, 1500);
    s = await st(p);
    ok(`${tag}: opened: its title, the map with the point's pin, the usual line (aria-live), no "Remove the pin", no "${T[lang].back}" yet, the label focused`, s.lab === T[lang].add && s.map && s.marker === 1 && s.say === T[lang].placed && s.live === 'polite' && !s.off && !s.back
      && await p.evaluate(() => document.activeElement && document.activeElement.id === 'l_hp'), JSON.stringify(s));
    const t0 = await pinPx(p); ok(`${tag}: the pin is on the guide's point, in the middle of the map (its point at most 12 px above the bottom of its drawing)`, !!t0 && Math.abs(t0.x) < 1.5 && t0.y >= 0 && t0.y <= 12, JSON.stringify(t0));
    if (t0) TIP = t0;
    await p.$eval('.edz .cm-hp', e => e.scrollIntoView({ block: 'center' })); await settle(p, 300);
    await p.screenshot({ path: join(SH, `editor-open-${w}-${lang}.png`) }); if (w === 360) await p.locator('.edz .cm-hp').screenshot({ path: join(SH, `editor-open-block-${w}-${lang}.png`) });
    c = await clear(p); ok(`${tag}: opened: nothing overlaps, no word cut, nothing wider than the screen`, !c.bad.length && !c.wide, c.bad.join(' | '));
    // A tap inside 1 km: the point there, rounded to 5 decimals, in the draft; the step says Changed; "Put it back" comes.
    const near = await at(p, 0.62, 0.42); ok(`${tag}: (the tap chosen is inside 1 km: ${km(near, AT).toFixed(2)} km)`, km(near, AT) < 0.9 && km(near, AT) > 0.05);
    await p.mouse.click(near.sx, near.sy); await settle(p, 2500);
    const h1 = H(); s = await st(p);
    const mk1 = await markerAt(p);
    ok(`${tag}: a tap inside 1 km moves the point there (within 2 px): the draft holds lat and lng rounded to 5 decimals, the pin follows`, km(h1, near) < 0.015 && dec5(h1.lat) && dec5(h1.lng) && s.marker === 1 && !!mk1 && km(mk1, h1) < 0.015,
      JSON.stringify({ h1: [h1.lat, h1.lng], want: [r5(near.lat), r5(near.lng)], pin: mk1 && [r5(mk1.lat), r5(mk1.lng)] }));
    ok(`${tag}: the step is marked Changed and "${T[lang].back}" shows`, /\bchk\b/.test(s.pill) && s.back === T[lang].back && await p.$eval('#cmGoPub', e => !e.hidden).catch(() => false), JSON.stringify(s));
    await p.$eval('.edz .cm-hp', e => e.scrollIntoView({ block: 'center' })); await settle(p, 300); await p.screenshot({ path: join(SH, `editor-moved-${w}-${lang}.png`) });
    c = await clear(p); ok(`${tag}: moved: nothing overlaps, no word cut, nothing wider than the screen`, !c.bad.length && !c.wide, c.bad.join(' | '));
    // A tap beyond 1 km: refused, one sentence under the map, the point stays.
    const far = await at(p, 0.03, 0.06); ok(`${tag}: (the tap chosen is beyond 1 km from the anchor: ${km(far, AT).toFixed(2)} km)`, km(far, AT) > 1.05);
    await p.mouse.click(far.sx, far.sy); await settle(p, 2500);
    const h2 = H(); s = await st(p);
    ok(`${tag}: a tap beyond 1 km is refused with one sentence under the map; the point and its pin stay`, h2.lat === h1.lat && h2.lng === h1.lng && s.say === T[lang].say && km(await markerAt(p), h1) < 0.015, JSON.stringify({ say: s.say }));
    await p.$eval('.edz .cm-hp', e => e.scrollIntoView({ block: 'center' })); await settle(p, 300); await p.screenshot({ path: join(SH, `editor-refused-${w}-${lang}.png`) });
    if (w === 360) await p.locator('.edz .cm-hp').screenshot({ path: join(SH, `editor-refused-block-${w}-${lang}.png`) });
    c = await clear(p); ok(`${tag}: refused: nothing overlaps, no word cut, nothing wider than the screen`, !c.bad.length && !c.wide, c.bad.join(' | '));
    if (w === 1280) {   // a drag beyond 1 km: refused too, the pin goes back to the point
      const from = await onScreen(p, h1), to = await at(p, 0.02, 0.95);
      await p.mouse.move(from.x, from.y - 12); await p.mouse.down(); await p.mouse.move(to.sx, to.sy, { steps: 8 }); await p.mouse.up(); await settle(p, 2500);
      const h3 = H(), mk = await markerAt(p);
      ok(`${tag}: a drag beyond 1 km (${km(to, AT).toFixed(2)} km) is refused: the point stays and the pin goes back to it`, km(to, AT) > 1.05 && h3.lat === h1.lat && h3.lng === h1.lng && !!mk && km(mk, h1) < 0.015, JSON.stringify({ mk, h3: [h3.lat, h3.lng] }));
    }
    // Put it back: the anchor again, the button goes, the step no longer changed.
    await p.click('[data-hpback]'); await settle(p, 2500);
    const h4 = H(); s = await st(p);
    ok(`${tag}: "${T[lang].back}" writes the answers' point again; the button goes, the refusal too, the step is no longer Changed`, h4.lat === AT.lat && h4.lng === AT.lng && !s.back && s.say === T[lang].placed && !/\bchk\b/.test(s.pill) && km(await markerAt(p), AT) < 0.015, JSON.stringify({ s, h4: [h4.lat, h4.lng] }));
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
}

// ---- Home page, the phone is the board (7 Dec 2026; onboarding-site/src/board.js "The phone is the board", rules in
// engine/src/modules/README.md "The arranger (maker)"): at 1280 px the guide itself, as built (g-app, fed the saved draft),
// sits in the phone beside the step, and the host moves its real tiles there. In English and French. Saves are answered
// here and kept in memory: nothing reaches the database. Pictures in shots/home-phone/.
async function gHomePhone() {
  const SH = join(SHOTS, 'home-phone'); mkdirSync(SH, { recursive: true });
  const GAPP_DIR = join(ROOT, 'onboarding-site/g-app'), base = JSON.parse(JSON.stringify(E)); base.draft = null;
  const order = (c, g) => (((c.files || {}).home || {})[g] || []).map(x => (x.kind === 'map' ? 'map' : `${x.kind}:${x.id}`));
  const T_HINT = { en: 'Your home page is in the phone on the right. Drag a tile there to move it, click one to choose how it looks.', fr: 'Votre page d’accueil est dans le téléphone à droite. Faites-y glisser une vignette pour la déplacer, cliquez sur une vignette pour choisir son apparence.' };
  // From 1240 px the editor's phone beside the step is the board; narrower, and on a phone, the guide's Home is inside the step.
  for (const [W, H, lang, touch] of [[1280, 900, 'en', 0], [1280, 900, 'fr', 0], [800, 900, 'en', 0], [360, 740, 'fr', 1]]) {
    const inl = W < 1240, small = W <= 700;
    const { ctx, p, errors } = await open(browser, base, W, H, { 'porta-lang-v1': lang }, null, touch ? { hasTouch: true, isMobile: true } : {}), tag = `home-phone, ${W} px, ${lang}`;
    await ctx.route(u => u.host !== 'editor.test' && /\.(jpe?g|png|webp)$/i.test(u.pathname), r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG4 }));
    const saved = []; let last = null, loads = 0;
    await ctx.route(u => u.pathname.startsWith('/rest/v1/guides'), route => { const q = route.request();
      if (q.method() === 'PATCH') { saved.push(q.postData() || ''); try { const j = JSON.parse(q.postData() || '{}'); if ('draft' in j) last = j.draft; } catch (e) { /* not a draft */ } return route.fulfill({ status: 204, body: '' }); }
      if (q.method() === 'GET' && /select=content%2Ctheme%2Cstatus%2Cdraft|select=content,theme,status,draft/.test(new URL(q.url()).search)) return json(route, [{ content: base.content, theme: base.theme, status: base.status, draft: last }]);   // the viewer's ?preview
      return route.fallback(); });
    await ctx.route(u => u.host === 'editor.test' && (atGuide(u.pathname) || u.pathname.startsWith('/g-app/')), route => { const u = new URL(route.request().url());
      if (atGuide(u.pathname)) { loads++; return route.fulfill({ status: 200, contentType: 'text/html', body: readFileSync(join(GAPP_DIR, 'viewer.html'), 'utf8').replace('__GOOGLE_MAPS_BROWSER_KEY__', '') }); }
      const f = join(ROOT, 'onboarding-site', u.pathname); return existsSync(f) ? route.fulfill({ status: 200, contentType: ({ '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' })[(f.match(/\.\w+$/) || [''])[0]] || 'application/octet-stream', body: readFileSync(f) }) : route.fulfill({ status: 404, body: '' }); });
    const now = () => (last || { content: base.content }).content;
    const wired = () => p.waitForFunction(id => { const f = document.getElementById(id); try { return !!f && f.contentDocument.documentElement.classList.contains('hb-arr') && !!f.contentDocument.querySelector('#view .gt'); } catch (e) { return false; } }, inl ? 'hbInlFrame' : 'cmPhoneFrame', { timeout: 20000 }).then(() => true, () => false);
    const fr = () => p.frame({ url: /editor\.test\/[^?#]+\?preview/ });
    const sel = k => (k === 'map' ? '#view > .wrap:not(.hb-ghost) .gt[data-k="map"]' : k.startsWith('highlight:') ? `#view > .wrap:not(.hb-ghost) .qcall[data-q="${k.slice(10)}"]` : `#view > .wrap:not(.hb-ghost) .gt[data-k="${k.slice(8)}"]`);
    // Home in the phone, as drawn: each group's things, in order ("key:size"), the groups in the order drawn.
    const shown = () => fr().evaluate(() => { const key = e => e.classList.contains('qcall') ? 'highlight:' + e.dataset.q : e.dataset.k === 'map' ? 'map' : 'section:' + e.dataset.k, out = [];
      for (const e of document.querySelectorAll('#view > .wrap:not(.hb-ghost) > *')) { if (e.matches('h2.sh')) out.push([]); else if (e.matches('.ggrid, .qcalls') && out.length) out[out.length - 1].push(...[...e.children].map(t => key(t) + ':' + (t.className.match(/\bs-(half|wide|tall)\b/) || [])[1])); }
      return out.filter(g => g.length); });
    const keys = L => L.map(x => x.replace(/:(half|wide|tall)$/, ''));
    const mid = async k => { const b = await fr().locator(sel(k)).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };
    await p.goto('http://editor.test/#tiles'); await ready(p); const on = await wired(); await settle(p, 500); await p.evaluate(() => document.fonts.ready);
    if (inl) {
      // ---- The guide's Home inside the step (below 1240 px): whole, never scrolling by itself.
      const st0 = await p.evaluate(() => { const h = document.getElementById('hbInl'), f = document.getElementById('hbInlFrame'); if (!h || !f) return { none: true }; const d = f.contentDocument, w = f.contentWindow, hb = h.getBoundingClientRect(), fb = f.getBoundingClientRect(), cut = q => { const e = d.querySelector(q); return e ? Math.round(e.getBoundingClientRect().height) : -1; };
        return { plan: !!document.querySelector('.hb-plan'), side: !!document.getElementById('cmPhoneFrame'), cls: d.documentElement.className, scrolls: d.documentElement.scrollHeight > w.innerHeight + 1, fits: Math.abs(fb.height - hb.height) < 8 && fb.width <= hb.width + 1, hero: cut('#view > .wrap > .sthero'), wo: cut('#view > .wrap > .whatson'), foot: cut('#view > .wrap > .hfoot'), w: Math.round(hb.width), h: Math.round(hb.height) }; });
      ok(`${tag}: the guide's own Home is inside the step, whole (it never scrolls by itself), with the welcome card and What's on cut short; no plan of boxes, no side phone`, on && !st0.none && !st0.plan && !st0.side && /\bhb-inl\b/.test(st0.cls) && !st0.scrolls && st0.fits && st0.hero > 0 && st0.hero <= 150 && st0.wo <= 150 && st0.foot <= 0, JSON.stringify(st0));
      if (!on) { ok(`${tag}: no page errors`, !errors.length, errors.join(' | ')); await ctx.close(); continue; }
      let a = await shown();
      ok(`${tag}: Home's two groups with their tiles, nothing saved`, a.length === 2 && a.every(g => g.length > 0) && !saved.length, JSON.stringify(a));
      await p.screenshot({ path: join(SH, `inline-open-${W}-${lang}.png`), fullPage: true });
      const pics = await p.$$eval('.hb-addp .hb-opt', els => els.map(e => { const m = e.querySelector('.hb-mini.one .mt'); return !!m && getComputedStyle(m).backgroundColor !== 'rgba(0, 0, 0, 0)' && m.getBoundingClientRect().width > 20; }));
      ok(`${tag}: each choice under "Add to your home page" is a small picture of what it adds`, pics.length > 0 && pics.every(Boolean), JSON.stringify(pics));
      const cdp = await ctx.newCDPSession(p), T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x: Math.round(x), y: Math.round(y) }] });
      const center = async k => { await fr().evaluate(q => document.querySelector(q).scrollIntoView({ block: 'center' }), sel(k)); await settle(p, 250, { net: false }); };
      const tap = async k => { await center(k); const m = await mid(k); if (touch) { await T('touchStart', m.x, m.y); await p.waitForTimeout(40); await T('touchEnd'); } else await p.mouse.click(m.x, m.y); await settle(p, 500); };
      const pan = small ? '.hb-dock' : '.hb-side .hb-pan.sel', pre = small ? 'hbd' : 'hbs';
      const same = () => p.evaluate(() => { const f = document.getElementById('hbInlFrame'); if (!f) return false; if (f.__mark) return true; f.__mark = 1; return 'marked'; });
      await same();
      const vis = keys(a[1]), secs = vis.filter(k => k.startsWith('section:')), k1 = secs[0], k2 = secs[1], l0 = loads;
      // A tap chooses a tile: ringed in the guide, its panel beside it (its bar above the step bar on a phone), nothing opens.
      await tap(k1);
      const st1 = await p.evaluate(([q, pn]) => { const f = document.getElementById('hbInlFrame'), d = f.contentDocument, t = d.querySelector(q), k = f.getBoundingClientRect().width / f.offsetWidth, fb = f.getBoundingClientRect(), r = t.getBoundingClientRect(), b = document.querySelector(pn), br = b && b.getClientRects().length ? b.getBoundingClientRect() : null;
        return { hash: f.contentWindow.location.hash, ring: t.classList.contains('hb-sel'), panel: !!br, top: Math.round(fb.top + r.top * k), bottom: Math.round(fb.top + r.bottom * k), bar: br ? Math.round(br.top) : -1, vh: innerHeight }; }, [sel(k1), pan]);
      ok(`${tag}: a tap on a tile chooses it (ring, its ${small ? 'bar above the step bar, the tile in view above it' : 'panel beside the guide'}) and opens nothing`, st1.ring && /^#?(home)?$/.test(st1.hash) && st1.panel && st1.top >= 0 && (small ? st1.bottom <= st1.bar : st1.bottom <= st1.vh) && !saved.length && loads === l0, JSON.stringify(st1));
      await p.screenshot({ path: join(SH, `inline-selected-${W}-${lang}.png`) });
      // A drag (a long press first under a finger): the tile follows, the others make room; dropped, the order is saved and
      // the guide is neither loaded again nor made again.
      await center(k1); const A = await mid(k1), Z = await mid(k2);
      if (touch) { await T('touchStart', A.x, A.y); await p.waitForTimeout(420); for (let i = 1; i <= 10; i++) { await T('touchMove', A.x + (Z.x - A.x) * i / 10, A.y + (Z.y - A.y) * i / 10); await p.waitForTimeout(30); } }
      else { await p.mouse.move(A.x, A.y); await p.mouse.down(); await p.mouse.move(A.x + 12, A.y + 8, { steps: 3 }); await p.mouse.move(Z.x, Z.y, { steps: 12 }); }
      await settle(p, 250, { net: false });
      const midway = await fr().evaluate(q => ({ ghost: !!document.querySelector('#view > .hb-ghost'), slot: !!document.querySelector(q + '.hb-ph'), n: document.querySelectorAll('#view > .wrap:not(.hb-ghost) .gt, #view > .wrap:not(.hb-ghost) .qcall').length }), sel(k1));
      await p.screenshot({ path: join(SH, `inline-drag-${W}-${lang}.png`) });
      if (touch) await T('touchEnd'); else await p.mouse.up(); await settle(p, 1500);
      const o1 = order(now(), 'area'), exp = vis.filter(k => k !== k1); exp.splice(vis.indexOf(k2), 0, k1); a = await shown();
      ok(`${tag}: ${touch ? 'a long press lifts a tile and the finger' : 'a drag'} puts it in the place of another: a copy follows, a dashed slot marks its place, nothing is lost on the way`, midway.ghost && midway.slot && midway.n === a.flat().length, JSON.stringify(midway));
      ok(`${tag}: dropped, the order is saved in files.home and the guide shows it, neither loaded nor made again`, cmpSame(o1.filter(k => exp.includes(k)), exp) && cmpSame(keys(a[1]), exp) && loads === l0 && (await same()) === true && !(await fr().$('#view > .hb-ghost')), `${o1.join(' ')} / ${exp.join(' ')}; loads ${l0} -> ${loads}`);
      await p.screenshot({ path: join(SH, `inline-dropped-${W}-${lang}.png`) });
      if (touch) {
        // A quick swipe over the guide scrolls the maker's page and moves nothing; a tile held near the step bar makes the page scroll.
        await center(k2); const U = await mid(k2), n1 = saved.length, y2 = await p.evaluate(() => scrollY), low = await p.evaluate(() => { const nb = document.getElementById('navbar'), r = nb && !nb.hidden ? nb.getBoundingClientRect() : null; return (r && r.height ? r.top : innerHeight) - 20; });
        await T('touchStart', U.x, U.y); await p.waitForTimeout(420); for (let i = 1; i <= 6; i++) { await T('touchMove', U.x, U.y + (low - U.y) * i / 6); await p.waitForTimeout(30); } await p.waitForTimeout(700);
        const y3 = await p.evaluate(() => scrollY); await T('touchCancel'); await settle(p, 900);
        ok(`${tag}: a tile held near the step bar makes the page scroll; let go by the phone itself (a call, a gesture), nothing is saved`, y3 > y2 + 30 && saved.length === n1 && cmpSame(await shown(), a) && !(await fr().$('#view > .hb-ghost')), `scroll ${y2} -> ${y3}; saved ${n1} -> ${saved.length}`);
        // (the swipe last: its fling goes on for a moment, and a touch during a fling is the browser's)
        await center(k2); const S = await mid(k2), y0 = await p.evaluate(() => scrollY);
        await T('touchStart', S.x, S.y + 100); for (let i = 1; i <= 8; i++) { await T('touchMove', S.x, S.y + 100 - i * 30); await p.waitForTimeout(16); } await T('touchEnd'); await settle(p, 600);
        const y1 = await p.evaluate(() => scrollY);
        ok(`${tag}: a quick swipe over the guide scrolls the page and moves nothing`, y1 > y0 + 40 && saved.length === n1 && !(await fr().$('#view > .hb-ghost')), `scroll ${y0} -> ${y1}`);
      } else {
        const n0 = saved.length; await center(k1); const B = await mid(k2), Y = await mid(k1);
        await p.mouse.move(B.x, B.y); await p.mouse.down(); await p.mouse.move(B.x + 10, B.y + 10, { steps: 3 }); await p.mouse.move(Y.x, Y.y, { steps: 8 }); await p.keyboard.press('Escape'); await p.mouse.up(); await settle(p, 1300);
        ok(`${tag}: Escape while dragging puts the tile back, nothing saved`, saved.length === n0 && cmpSame(await shown(), a), `${n0} -> ${saved.length}`);
      }
      // Another look, from the panel or the bar.
      await tap(k2);
      const looks = await p.$$eval(`${pan} [data-hbsize]`, els => els.map(e => [e.dataset.hbsize, e.getAttribute('aria-pressed')])), other = (looks.find(x => x[1] !== 'true') || [])[0];
      if (other) { await p.click(`#${pre}_${other}`); await settle(p, 1500); a = await shown();
        ok(`${tag}: another look chosen is drawn in the guide at once, saved, the guide neither loaded nor made again`, a[1].some(x => x === `${k2}:${other}` || x.startsWith(k2 + ':')) && ((((now().files || {}).home || {}).area || []).find(x => `section:${x.id}` === k2) || {}).size === other && loads === l0 && (await same()) === true, `${a[1].join(' ')}; wanted ${other}; loads ${loads}`); }
      await p.screenshot({ path: join(SH, `inline-look-${W}-${lang}.png`) });
      // A section's tile taken off (the minus on the tile, or Remove in the phone's bar); it waits under Add and comes back.
      const off = keys((await shown())[0]).slice(-1)[0], offId = off.slice(8);
      await tap(off);
      const line = await p.$eval(`${pan} .hb-offl`, e => e.textContent.trim()).catch(() => ''), badge = !!(await fr().$('.hb-minus'));
      await p.screenshot({ path: join(SH, `inline-minus-${W}-${lang}.png`) });
      const l1 = loads; if (small) await p.click('.hb-dock [data-hbdel]'); else await fr().locator('.hb-minus').click(); await settle(p, 3000); await wired(); await settle(p, 400);
      ok(`${tag}: a section's tile is taken off (${small ? 'Remove in its bar' : 'the minus on the tile'}): one line says guests lose the section, it is switched off in the saved draft and the guide shows Home without it`, !!line && badge && ((now().site || {}).modules || {})[offId] === false && !keys((await shown()).flat()).includes(off) && loads > l1, JSON.stringify({ off, line, badge, mod: ((now().site || {}).modules || {})[offId], loads: [l1, loads] }));
      if (small) { const tb = await p.$('.hb-toadd button'); await p.evaluate(() => scrollTo(0, 0)); if (tb) await tb.click(); await settle(p, 900);
        const at = await p.evaluate(() => { const e = document.querySelector('.hb-addp'); return e ? Math.round(e.getBoundingClientRect().top) : -1; });
        ok(`${tag}: on a phone, "Add to your home page" under the hint goes to what can be added, below the guide`, !!tb && at >= 0 && at < H - 120, `top ${at}`); }
      const back = await p.$(`[data-hbadd="on:${offId}"]`);
      await p.screenshot({ path: join(SH, `inline-off-${W}-${lang}.png`), fullPage: true });
      if (back) { await p.click(`[data-hbadd="on:${offId}"]`); await settle(p, 3000); await wired(); await settle(p, 400); }
      ok(`${tag}: the section taken off waits under "Add to your home page"; one tap brings it back, chosen`, !!back && ((now().site || {}).modules || {})[offId] === true && keys((await shown()).flat()).includes(off) && !!(await p.$(pan)), JSON.stringify({ back: !!back, mod: ((now().site || {}).modules || {})[offId] }));
      const clear = await p.evaluate(() => { const out = [], hit = (x, y) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1;
        for (const box of document.querySelectorAll('.hb-side .hb-pan, .hb-dock')) { const els = [...box.querySelectorAll('h3, p, button, a, .hb-l, .hb-mini.one')].filter(e => e.getClientRects().length), rs = els.map(e => e.getBoundingClientRect());
          els.forEach((e, i) => els.slice(i + 1).forEach((f, j) => { if (!e.contains(f) && !f.contains(e) && hit(rs[i], rs[i + 1 + j])) out.push(`${e.textContent.trim().slice(0, 20)} / ${f.textContent.trim().slice(0, 20)}`); })); }
        const h = document.getElementById('hbInl'), sd = document.querySelector('.hb-side'); if (h && sd && hit(h.getBoundingClientRect(), sd.getBoundingClientRect())) out.push('the guide over its panels');
        if (document.documentElement.scrollWidth > innerWidth) out.push('page wider than the screen'); return out; });
      ok(`${tag}: around the guide nothing overlaps and the page is not wider than the screen`, !clear.length, clear.join('; '));
      ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
      await ctx.close(); continue;
    }
    ok(`${tag}: the guide itself is in the phone, ready to be arranged, and the plan of boxes is not drawn`, on && !(await p.$('.hb-plan')) && !!(await p.$('.hb.on-phone')), await p.evaluate(() => { const f = document.getElementById('cmPhoneFrame'); let x = {}; try { const w = f.contentWindow, d = w.document; x = { href: w.location.href, rs: d.readyState, arr: w.__arranges, fn: typeof w.__homeArrange, wrap: !!d.querySelector('#view > .wrap'), home: d.body.classList.contains('is-home'), cls: d.documentElement.className, txt: d.body.innerText.slice(0, 80) }; } catch (e) { x = { err: String(e) }; } return JSON.stringify({ w: innerWidth, f: !!f, plan: !!document.querySelector('.hb-plan'), ...x }); }).catch(e => String(e)));
    if (!on) { ok(`${tag}: no page errors`, !errors.length, errors.join(' | ')); await ctx.close(); continue; }
    ok(`${tag}: the hint says where the home page is`, (await p.$eval('.hb-hint', e => e.textContent.trim()).catch(() => '')) === T_HINT[lang]);
    let a = await shown();
    ok(`${tag}: the phone shows Home's two groups with their tiles, nothing saved`, a.length === 2 && a.every(g => g.length > 0) && !saved.length, JSON.stringify(a));
    await p.screenshot({ path: join(SH, `open-${lang}.png`) });
    // A click chooses a tile: the phone stays on Home, the tile is ringed, its panel shows beside it.
    const vis = keys(a[1]), secs = vis.filter(k => k.startsWith('section:')), k1 = secs[0], k2 = secs[1], l0 = loads;
    await fr().locator(sel(k1)).click(); await settle(p, 400);
    const st1 = await fr().evaluate(s => ({ hash: location.hash, ring: !!document.querySelector(s + '.hb-sel'), dim: getComputedStyle(document.querySelector('#view > .wrap > .whatson')).opacity }), sel(k1));
    ok(`${tag}: a click on a tile in the phone chooses it (ring, its panel beside the phone) and opens nothing; the welcome card and What's on are dimmed`, st1.ring && /^#?(home)?$/.test(st1.hash) && +st1.dim < 0.6 && !!(await p.$('.hb-side .hb-pan.sel')) && !saved.length, JSON.stringify(st1));
    await p.screenshot({ path: join(SH, `selected-${lang}.png`) });
    // A drag: the tile follows the pointer, its place is a dashed slot, the others make room; dropped, the order is saved
    // and the phone is not loaded again.
    const center = async k => { await fr().evaluate(q => document.querySelector(q).scrollIntoView({ block: 'center' }), sel(k)); await settle(p, 200, { net: false }); };
    await center(k1); const A = await mid(k1), Z = await mid(k2);
    await p.mouse.move(A.x, A.y); await p.mouse.down(); await p.mouse.move(A.x + 12, A.y + 8, { steps: 3 }); await p.mouse.move(Z.x, Z.y, { steps: 12 }); await settle(p, 200, { net: false });
    const midway = await fr().evaluate(s => ({ ghost: !!document.querySelector('#view > .hb-ghost'), slot: !!document.querySelector(s + '.hb-ph'), n: document.querySelectorAll('#view > .wrap:not(.hb-ghost) .gt, #view > .wrap:not(.hb-ghost) .qcall').length }), sel(k1));
    await p.screenshot({ path: join(SH, `drag-${lang}.png`) });
    await p.mouse.up(); await settle(p, 1500);
    const o1 = order(now(), 'area'), exp = vis.filter(k => k !== k1); exp.splice(vis.indexOf(k2), 0, k1);
    a = await shown();
    ok(`${tag}: a tile dragged onto another takes its place: a copy follows the pointer, a dashed slot marks its place, nothing is lost on the way`, midway.ghost && midway.slot && midway.n === a.flat().length, JSON.stringify(midway));
    ok(`${tag}: dropped, the order is saved in files.home and the phone shows it without loading the guide again`, cmpSame(o1.filter(k => exp.includes(k)), exp) && cmpSame(keys(a[1]), exp) && loads === l0 && !(await fr().$('#view > .hb-ghost')), `${o1.join(' ')} / ${exp.join(' ')}; loads ${l0} -> ${loads}`);
    await p.screenshot({ path: join(SH, `dropped-${lang}.png`) });
    // Escape while dragging: nothing changes.
    await center(k1); const n0 = saved.length, B = await mid(k2), Y = await mid(k1);
    await p.mouse.move(B.x, B.y); await p.mouse.down(); await p.mouse.move(B.x + 10, B.y + 10, { steps: 3 }); await p.mouse.move(Y.x, Y.y, { steps: 8 }); await p.keyboard.press('Escape'); await p.mouse.up(); await settle(p, 1300);
    ok(`${tag}: Escape while dragging puts the tile back, nothing saved`, saved.length === n0 && cmpSame(await shown(), a), `${n0} -> ${saved.length}`);
    // Another look from the panel: the tile in the phone takes it, the guide is not loaded again.
    await fr().locator(sel(k2)).click(); await settle(p, 400);
    const looks = await p.$$eval('.hb-side .hb-pan.sel [data-hbsize]', els => els.map(e => [e.dataset.hbsize, e.getAttribute('aria-pressed')]));
    const other = (looks.find(x => x[1] !== 'true') || [])[0];
    if (other) { await p.click(`#hbs_${other}`); await settle(p, 1500); a = await shown();
      ok(`${tag}: another look chosen in the panel is drawn in the phone at once, saved, without loading the guide again`, a[1].some(x => x.startsWith(k2 + ':')) && ((((now().files || {}).home || {}).area || []).find(x => `section:${x.id}` === k2) || {}).size === other && loads === l0, `${a[1].join(' ')}; wanted ${other}; loads ${loads}`); }
    await p.screenshot({ path: join(SH, `look-${lang}.png`) });
    // The forms are small pictures of the tile itself, one per form it is offered in.
    const minis = await p.$$eval('.hb-side .hb-pan.sel [data-hbsize]', els => els.map(e => { const m = e.querySelector('.hb-mini .mt'); return !!m && getComputedStyle(m).backgroundColor !== 'rgba(0, 0, 0, 0)'; }));
    ok(`${tag}: each form of the chosen tile is a small picture of it in its own colour`, minis.length === looks.length && minis.length > 1 && minis.every(Boolean), JSON.stringify(minis));
    // The minus on the chosen tile: a section's tile taken off switches the section off; it waits under Add and comes back.
    const off = keys((await shown())[0]).slice(-1)[0], offId = off.slice(8);
    await fr().locator(sel(off)).click(); await settle(p, 400);
    const line = await p.$eval('.hb-side .hb-pan.sel .hb-offl', e => e.textContent.trim()).catch(() => ''), badge = await fr().$('.hb-minus');
    await p.screenshot({ path: join(SH, `minus-${lang}.png`) });
    const l1 = loads; if (badge) await fr().locator('.hb-minus').click(); await settle(p, 3000); await wired(); await settle(p, 400);
    ok(`${tag}: the minus on the chosen tile takes a section off Home: one line says guests lose the section, it is switched off in the saved draft, and the phone shows the guide without it`, !!line && !!badge && ((now().site || {}).modules || {})[offId] === false && !keys((await shown()).flat()).includes(off) && loads > l1, JSON.stringify({ off, line, mod: ((now().site || {}).modules || {})[offId], loads: [l1, loads] }));
    const back = await p.$(`[data-hbadd="on:${offId}"]`);
    await p.screenshot({ path: join(SH, `off-${lang}.png`), fullPage: true });
    if (back) { await p.click(`[data-hbadd="on:${offId}"]`); await settle(p, 3000); await wired(); await settle(p, 400); }
    ok(`${tag}: the section taken off waits under "Add to your home page"; one tap brings it back, chosen`, !!back && ((now().site || {}).modules || {})[offId] === true && keys((await shown()).flat()).includes(off) && !!(await p.$('.hb-side .hb-pan.sel')), JSON.stringify({ back: !!back, mod: ((now().site || {}).modules || {})[offId] }));
    const clear = await p.evaluate(() => { const out = [], hit = (x, y) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1;
      for (const box of document.querySelectorAll('.hb-side .hb-pan')) { const els = [...box.querySelectorAll('h3, p, button, a, .hb-l')].filter(e => e.getClientRects().length), rs = els.map(e => e.getBoundingClientRect());
        els.forEach((e, i) => els.slice(i + 1).forEach((f, j) => { if (!e.contains(f) && !f.contains(e) && hit(rs[i], rs[i + 1 + j])) out.push(`${e.textContent.trim().slice(0, 20)} / ${f.textContent.trim().slice(0, 20)}`); })); }
      if (document.documentElement.scrollWidth > innerWidth) out.push('page wider than the screen'); return out; });
    ok(`${tag}: beside the phone nothing overlaps and the page is not wider than the screen`, !clear.length, clear.join('; '));
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
}

// ---- Home page (the step "tiles", 15 Nov 2026): the board of the guide's Home (onboarding-site/src/board.js; its rules in
// engine/src/modules/README.md, "The arranger (maker)"). The board is checked against the engine's own frame, imported here
// from engine/src (frame.js, the modules' offers, season.js), on the guide as engine/src/content.js reads it. At 1280 and
// 360 px, in English and French; a mouse drag at 1280, a finger (emulated touch) at 360. Saves are answered here and kept
// in memory: nothing reaches the database.
async function gHomePage() {
  const ES = join(ROOT, 'engine/src'), imp = f => import(pathToFileURL(join(ES, f)).href);
  const FRM = await imp('modules/frame.js'), { OFFERS } = await imp('modules/offers.js'), { seasonKinds, hiddenOn } = await imp('season.js'), { longForHalf } = await imp('modules/highlights/fit.js');
  const SK = seasonKinds(JSON.parse(readFileSync(join(ES, 'kinds.json'), 'utf8')));
  // The guide as the frame sees it (content.js: modules switched off and markets with none found disappear, Getting around's
  // card when transport has a "tile", the cards shown today; views/home.js frameGuide). all: every card, seasons aside (check()).
  // long: a word of the card too wide for a half card (highlights/fit.js), here in any of its languages (the board reads
  // the language being edited; the only long card of these checks is the one they rename).
  const longOf = x => [...new Set([...Object.keys(x.name || {}), ...Object.keys(x.sub || {})])].some(l => longForHalf((x.name || {})[l], (x.sub || {})[l]));
  const guideOf = (c, all = false) => {
    const f = c.files || {}, mods = (c.site || {}).modules || {}, on = id => mods[id] !== false && !(id === 'markets' && !((f.markets || {}).markets || []).length);
    const secs = ((f.sections || {}).sections || []).filter(s => on(s.id)), tr = secs.find(s => s.kind === 'transport' && s.status === 'live'), T = tr && f[tr.file || tr.id];
    const quick = on('quick') ? (f.quick || {}).items || [] : [];
    return { sections: secs.map(({ id, kind, group, status }) => ({ id, kind, group, status })), map: on('map'), transportCard: T && T.tile ? tr.id : null, offers: OFFERS,
      highlights: [...quick.filter(q => all || !hiddenOn(q, SK, new Date())).map(q => ({ id: q.id, wide: !!q.wide, long: longOf(q) })), ...(T && T.tile ? [{ id: tr.id, wide: !!T.tile.wide, long: longOf(T.tile) }] : [])] };
  };
  const drawnOf = R => Object.fromEntries(['house', 'area'].map(g => [g, R[g].map(r => `${r.type}[${r.items.map(x => FRM.keyOf(x) + ':' + x.size).join(' ')}]`).join(' ')]));
  const want = c => drawnOf(FRM.resolve((c.files || {}).home || null, guideOf(c)));
  const board = p => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.hb-plan .hb-grp')].map(g => [g.dataset.g, [...g.querySelectorAll(':scope > .hb-grid')]
    .map(r => `${r.classList.contains('hl') ? 'highlights' : 'tiles'}[${[...r.querySelectorAll('[data-hbk]')].map(t => t.dataset.hbk + ':' + (t.className.match(/\bs-(half|wide|tall)\b/) || [])[1]).join(' ')}]`).join(' ')])));
  const order = (c, g) => (((c.files || {}).home || {})[g] || []).map(x => (x.kind === 'map' ? 'map' : `${x.kind}:${x.id}`));
  // What on the board, its panel or its bar touches something else, sticks out, splits a word or leaves the screen.
  const hbClear = p => p.evaluate(() => {
    const out = [], shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const hit = (a, b, m = 1) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > m && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > m;
    const nm = e => (e.textContent || e.getAttribute('aria-label') || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 30);
    const split = e => { const bad = [], w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) for (const m of n.data.matchAll(/\S+/g)) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); if ([...r.getClientRects()].filter(x => x.width > 0).length > 1) bad.push(m[0]); } return bad; };
    const tiles = [...document.querySelectorAll('.hb-plan [data-hbk]')].filter(shown), tr = tiles.map(t => t.getBoundingClientRect());
    tiles.forEach((t, i) => tiles.slice(i + 1).forEach((u, j) => { if (hit(tr[i], tr[i + 1 + j])) out.push(`tiles overlap: ${nm(t)} / ${nm(u)}`); }));
    tiles.forEach((t, i) => {
      const r = tr[i], n = t.querySelector('.hb-n'), g = document.createRange(); g.selectNodeContents(n); const words = [...g.getClientRects()].filter(x => x.width > 0);
      if (words.some(x => x.left < r.left - 0.5 || x.right > r.right + 0.5 || x.top < r.top - 0.5 || x.bottom > r.bottom + 0.5)) out.push('name out of its tile: ' + nm(t));
      const ic = t.querySelector(':scope > svg, .hb-q'); if (ic && words.some(x => hit(x, ic.getBoundingClientRect()))) out.push('name on its icon: ' + nm(t));
      if (!t.classList.contains('card')) { const wide = t.classList.contains('s-wide'), cy = (r.top + r.bottom) / 2, sh = wide ? { left: r.right - 19, right: r.right, top: cy - 19, bottom: cy + 19 } : { left: r.right - 25, right: r.right, top: r.top, bottom: r.top + 25 };
        if (words.some(x => hit(x, sh))) out.push('name under its corner shape: ' + nm(t)); }
      for (const w of split(n)) out.push(`word split: ${w} (${nm(t)})`);
    });
    for (const box of [...document.querySelectorAll('.hb-side .hb-pan, .hb-dock, .hb-side > p')].filter(shown)) {
      const b = box.getBoundingClientRect(), els = [...box.querySelectorAll('h3, p, button, a, b, small, input, .hb-l, .hb-mini.one')].filter(shown), rs = els.map(e => e.getBoundingClientRect());
      els.forEach((e, i) => { if (rs[i].left < b.left - 0.5 || rs[i].right > b.right + 0.5) out.push('out of its panel: ' + nm(e));
        if (e.matches('button, a, b, h3') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push('wider than its box: ' + nm(e));
        for (const w of split(e)) if (!e.querySelector('button, a, b, small, span:not(.sh)')) out.push(`word split: ${w} (${nm(e)})`); });
      els.forEach((e, i) => els.slice(i + 1).forEach((f, j) => { if (!e.contains(f) && !f.contains(e) && hit(rs[i], rs[i + 1 + j])) out.push(`overlap: ${nm(e)} / ${nm(f)}`); }));
    }
    const dock = document.querySelector('.hb-dock'), nb = document.getElementById('navbar');
    if (shown(dock)) { const d = dock.getBoundingClientRect(), n = nb && !nb.hidden ? nb.getBoundingClientRect() : null;
      if (d.left < 0 || d.right > innerWidth || d.top < 0 || (n && n.height && d.bottom > n.top + 0.5)) out.push(`the bar is not inside the screen above the step bar (${Math.round(d.top)}-${Math.round(d.bottom)}, step bar at ${n ? Math.round(n.top) : '-'})`); }
    if (document.documentElement.scrollWidth > innerWidth) out.push('page wider than the screen');
    return [...new Set(out)];
  });
  const T_LONE = { en: 'Shown wide for now: it is alone in its row.', fr: 'Affichée en large pour l’instant : elle est seule sur sa ligne.' };
  const T_LONG = { en: 'Shown wide: one of its words is too long for half the width.', fr: 'Affichée en large\u00a0: un de ses mots est trop long pour une demi-largeur.' };
  const T_BINS = { en: 'Always wide: it shows tonight’s bins.', fr: 'Toujours large : elle montre les poubelles de ce soir.' };
  const T_TITLE = { en: 'Home page', fr: 'Page d’accueil' };
  for (const [w, h] of [[1280, 900], [360, 780]]) for (const lang of ['en', 'fr']) {
    const tag = `home-page, ${w} px, ${lang}`, phone = w < 700, side = phone ? '.hb-dock' : '.hb-side .hb-pan.sel', pre = phone ? '#hbd' : '#hbs';
    const o = await open(browser, E, w, h, { 'porta-lang-v1': lang }, null, phone ? { hasTouch: true, isMobile: true } : {}), { ctx, p, errors } = o;
    // Saves answered here (204), kept in memory; every call to the database is counted, and each must be one answered here.
    const saved = [], sb = { seen: 0, ours: 0 };
    p.on('request', r => { if (new URL(r.url()).origin === SB) sb.seen++; });
    await ctx.route(u => u.origin === SB, route => { sb.ours++; if (route.request().method() !== 'PATCH') return route.fallback(); saved.push(route.request().postData() || ''); return route.fulfill({ status: 204, body: '' }); });
    const last = () => { for (const b of saved.slice().reverse()) { try { const j = JSON.parse(b); if ('draft' in j) return j.draft; } catch (e) { /* not a save */ } } return undefined; };
    const now = () => { const d = last(); return d ? d.content : E.content; };   // the draft as saved last (no draft: the live guide)
    const sel = k => p.click(`.hb-plan [data-hbk="${k}"]`).then(() => settle(p, 300));
    const pick = async size => { await p.click(`${pre}_${size}`); await settle(p, 1300); };
    const sideText = s => p.$eval(`${side} ${s}`, e => e.textContent.trim()).catch(() => '');
    await p.goto('http://editor.test/#tiles'); await ready(p); await settle(p, 600); await p.evaluate(() => document.fonts.ready);
    const head = await p.$eval('.mhead h1', e => e.textContent.trim()).catch(() => '');
    ok(`${tag}: the step is called ${T_TITLE[lang]}, opened without writing anything`, head === T_TITLE[lang] && !saved.length, `"${head}", ${saved.length} saves`);
    let b = await board(p), wnt = want(E.content);
    ok(`${tag}: the board is the frame's own Home for the guide (same things, same order, same sizes, same runs)`, JSON.stringify(b) === JSON.stringify(wnt), JSON.stringify(b) + ' / ' + JSON.stringify(wnt));
    const ends = await p.$$eval('.hb-plan > *', els => els.map(e => e.className.split(' ')[0]));
    ok(`${tag}: two locked ends, the welcome card first and What's on last, around the two groups`, ends[0] === 'hb-fix' && ends[ends.length - 1] === 'hb-fix' && ends.filter(x => x === 'hb-grp').length === 2, ends.join(' '));
    let c = await hbClear(p);
    ok(`${tag}, nothing selected: nothing overlaps, no word split or wider than its box, nothing wider than the screen`, !c.length, c.join('; '));
    if (!phone) { const lay = await p.evaluate(() => { const pl = document.querySelector('.hb-plan').getBoundingClientRect(), f = document.querySelector('.hb-side > *'), s = f.getBoundingClientRect(); return { gap: Math.round(s.top - pl.top), first: f.classList.contains('hb-addp') || !!f.querySelector('.hb-addp'), hints: [...document.querySelectorAll('.hb-hint, .hb-side > p')].filter(e => e.getClientRects().length).length, plan: Math.round(pl.width) }; });
      // The hint above the board says how to move and resize: it is not said a second time beside it (16 Nov 2026).
      ok(`${tag}: the board on the left (about 300 px), the right column starts at once with Add to your home page, the hint said once`, lay.gap < 30 && lay.first && lay.hints === 1 && lay.plan >= 280 && lay.plan <= 320, JSON.stringify(lay)); }
    await p.screenshot({ path: join(SHOTS, `home-page-${lang}-${w}.png`) });
    // A tap selects: the panel (desktop) or the bar above the step bar (phone), with the sizes the frame offers.
    await sel('section:markets');
    const pan = await p.evaluate(([side, phone]) => { const e = document.querySelector(side), t = document.querySelector('.hb-plan [data-hbk="section:markets"]'), d = document.querySelector('.hb-dock');
      const r = t.getBoundingClientRect(), dr = d && d.getBoundingClientRect();
      return { shown: !!e && e.getClientRects().length > 0, sizes: [...e.querySelectorAll('[data-hbsize]')].map(x => x.dataset.hbsize + (x.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(' '), pressed: t.getAttribute('aria-pressed'),
        other: phone ? !!document.querySelector('.hb-side .hb-pan.sel') && document.querySelector('.hb-side .hb-pan.sel').getClientRects().length > 0 : !!d && d.getClientRects().length > 0,
        above: !phone || (r.top >= 0 && r.bottom <= dr.top + 0.5) }; }, [side, phone]);
    ok(`${tag}: a tap on Markets shows its ${phone ? 'bar (and not the side panel)' : 'panel (and no bar)'}: half, wide and tall, tall pressed${phone ? ', the tile above the bar' : ''}`, pan.shown && !pan.other && pan.sizes === 'half wide tall*' && pan.pressed === 'true' && pan.above, JSON.stringify(pan));
    c = await hbClear(p); ok(`${tag}, Markets selected: nothing overlaps, no word split, ${phone ? 'the bar inside the screen above the step bar' : 'nothing wider than the screen'}`, !c.length, c.join('; '));
    await p.screenshot({ path: join(SHOTS, `home-page-${lang}-${w}-markets.png`) });
    // A size: the first change writes the whole arrangement, the board flows again, the frame's check passes.
    await pick('half');
    let d = now(), hm = (d.files || {}).home;
    ok(`${tag}: Half writes files.home (house and area, every thing placed, Markets half), which passes the frame's check()`, !!hm && Array.isArray(hm.house) && Array.isArray(hm.area) && (hm.area.find(x => x.id === 'markets') || {}).size === 'half'
      && !FRM.check(hm, guideOf(d, true)).length && order(d, 'area').length === hm.area.length, JSON.stringify(hm) + ' ' + JSON.stringify(hm ? FRM.check(hm, guideOf(d, true)) : []));
    const P0 = FRM.placements(null, guideOf(E.content, true));
    ok(`${tag}: what was not touched keeps the default's own sizes (the house group as the default has it)`, !!hm && JSON.stringify(hm.house.map(x => x.id + ':' + x.size)) === JSON.stringify(P0.house.map(x => x.id + ':' + x.size)), JSON.stringify(hm && hm.house));
    b = await board(p); ok(`${tag}: after Half the board is again the frame's Home for the new arrangement`, JSON.stringify(b) === JSON.stringify(want(d)), JSON.stringify(b) + ' / ' + JSON.stringify(want(d)));
    // A lone half is shown wide, with its line; the switch keeps the host's pick.
    await sel('section:message'); await pick('wide'); await sel('section:emergency');
    const lone = await p.evaluate(([side]) => ({ cls: document.querySelector('.hb-plan [data-hbk="section:emergency"]').className, pressed: [...document.querySelectorAll(`${side} [data-hbsize][aria-pressed="true"]`)].map(x => x.dataset.hbsize).join(), why: (document.querySelector(`${side} .hb-why`) || {}).textContent || '' }), [side]);
    ok(`${tag}: with House guide wide, Emergencies alone in its row is shown wide, its switch keeps Half, one line says why`, /\bs-wide\b/.test(lone.cls) && lone.pressed === 'half' && lone.why === T_LONE[lang], JSON.stringify(lone));
    c = await hbClear(p); ok(`${tag}, a tile shown wide with its line: nothing overlaps, no word split`, !c.length, c.join('; '));
    // Earlier and Later: one place within its group, said for screen readers.
    await p.click(phone ? '#hbdEarlier' : '#hbEarlier'); await settle(p, 1300); d = now();
    const live = await p.$eval('#hbLive', e => e.textContent).catch(() => '');
    ok(`${tag}: Earlier moves Emergencies before House guide, in the file and on the board, and the move is said ("${live}")`, order(d, 'house').join() === 'section:garbage,section:emergency,section:message' && JSON.stringify(await board(p)) === JSON.stringify(want(d))
      && (lang === 'en' ? live === 'Emergency contacts is now before House guide.' : /est maintenant avant/.test(live)), order(d, 'house').join());
    await p.click(phone ? '#hbdLater' : '#hbLater'); await settle(p, 1300); d = now();
    ok(`${tag}: Later moves it back`, order(d, 'house').join() === 'section:garbage,section:message,section:emergency', order(d, 'house').join());
    await sel('section:garbage');
    const bins = await p.evaluate(([side]) => ({ one: ((document.querySelector(`${side} .hb-one`) || {}).textContent || '').trim(), sizes: document.querySelectorAll(`${side} [data-hbsize]`).length, earlier: !!document.querySelector(`${side} [data-hbmove="-1"]:disabled`) }), [side]);
    ok(`${tag}: Rubbish says its one size instead of a switch ("${bins.one}"), and Earlier is off at the top of its group`, bins.one === T_BINS[lang] && !bins.sizes && bins.earlier, JSON.stringify(bins));
    if (lang === 'en') await p.screenshot({ path: join(SHOTS, `home-page-${w}-rubbish.png`) });
    // Outside the board and its bar, a tap lets go of the tile.
    await p.click('.hb-hint'); await settle(p, 200);
    ok(`${tag}: a tap outside the board and its bar lets go of the tile`, !(await p.$('.hb-plan .hb-t.sel')) && !(await p.$('.hb-dock')));
    if (!phone) {
      // A mouse drag: after a few pixels, the other tiles make room; dropped, the order is the guide's.
      const box = async k => { await p.$eval(`.hb-plan [data-hbk="${k}"]`, e => e.scrollIntoView({ block: 'center' })); const r = await p.$eval(`.hb-plan [data-hbk="${k}"]`, e => { const q = e.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; }); return r; };
      const drag = async (a, z, fin = 'up') => { const A = await box(a), Z = await p.$eval(`.hb-plan [data-hbk="${z}"]`, e => { const q = e.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
        await p.mouse.move(A.x, A.y); await p.mouse.down(); await p.mouse.move(A.x + 4, A.y + 3); await p.mouse.move(A.x + 10, A.y + 8, { steps: 3 });
        await p.mouse.move(Z.x, Z.y, { steps: 12 }); await settle(p, 100);
        const mid = await p.evaluate(() => ({ ghost: !!document.querySelector('.hb-ghost'), slot: !!document.querySelector('.hb-plan .hb-ph') }));
        if (fin === 'esc') await p.keyboard.press('Escape');
        await p.mouse.up(); await settle(p, 1300); return mid; };
      const before = order(now(), 'area'), n0 = saved.length;
      const mid = await drag('section:todo', 'section:markets'); d = now();
      const after = order(d, 'area'), ti = after.indexOf('section:todo'), mi = after.indexOf('section:markets');
      ok(`${tag}: a mouse drag of Attractions onto Markets lifts it (a ghost, its slot) and drops it before Markets; the board is the frame's Home`, mid.ghost && mid.slot && ti >= 0 && ti < mi && ti !== before.indexOf('section:todo') && saved.length > n0 && JSON.stringify(await board(p)) === JSON.stringify(want(d)), `${before.join()} -> ${after.join()} ${JSON.stringify(mid)}`);
      await p.screenshot({ path: join(SHOTS, `home-page-${lang}-1280-dragged.png`) });
      let n1 = saved.length, h0 = JSON.stringify((now().files || {}).home);
      await drag('section:message', 'map'); d = now();
      ok(`${tag}: dropped in the other group, the drag is cancelled: nothing moves, nothing is written`, saved.length === n1 && JSON.stringify((d.files || {}).home) === h0 && !(await p.$('.hb-ghost')), `${saved.length - n1} saves`);
      n1 = saved.length;
      await drag('section:restaurants', 'section:todo', 'esc'); d = now();
      ok(`${tag}: Escape during a drag cancels it: nothing moves, nothing is written`, saved.length === n1 && JSON.stringify((d.files || {}).home) === h0 && !(await p.$('.hb-ghost')), `${saved.length - n1} saves`);
      const sel0 = await p.$('.hb-plan .hb-t.sel');
      ok(`${tag}: a drag is not a tap: no tile is selected after it`, !sel0);
    } else {
      // A finger: a long press (300 ms) lifts the tile and it moves with the finger; a quick swipe scrolls the page.
      const cdp = await ctx.newCDPSession(p), T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y) }] });
      const ctr = k => p.$eval(`.hb-plan [data-hbk="${k}"]`, e => { const q = e.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
      await p.$eval('.hb-plan [data-hbk="section:markets"]', e => e.scrollIntoView({ block: 'center' })); await settle(p, 200);
      const before = order(now(), 'area'), A = await ctr('section:todo'), Z = await ctr('section:markets'), n0 = saved.length;
      await T('touchStart', A.x, A.y); await p.waitForTimeout(450);
      const lifted = await p.evaluate(() => !!document.querySelector('.hb-ghost'));
      for (let i = 1; i <= 12; i++) { await T('touchMove', A.x + (Z.x - A.x) * i / 12, A.y + (Z.y - A.y) * i / 12); await p.waitForTimeout(25); }
      await T('touchEnd'); await settle(p, 1300); d = now();
      const after = order(d, 'area');
      ok(`${tag}: a long press lifts Attractions and the finger drops it before Markets; the board is the frame's Home`, lifted && saved.length > n0 && after.indexOf('section:todo') >= 0 && after.indexOf('section:todo') < after.indexOf('section:markets') && JSON.stringify(await board(p)) === JSON.stringify(want(d)), `${before.join()} -> ${after.join()}, lifted ${lifted}`);
      await p.$eval('.hb-plan [data-hbk="section:garbage"]', e => e.scrollIntoView({ block: 'start' })); await settle(p, 200);
      const y0 = await p.evaluate(() => scrollY), S = await ctr('section:garbage'), h0 = JSON.stringify((now().files || {}).home), n1 = saved.length;
      await T('touchStart', S.x, S.y + 120); for (let i = 1; i <= 8; i++) { await T('touchMove', S.x, S.y + 120 - i * 30); await p.waitForTimeout(16); } await T('touchEnd'); await settle(p, 600);
      const y1 = await p.evaluate(() => scrollY);
      ok(`${tag}: a quick swipe over the tiles scrolls the page and moves nothing`, y1 > y0 + 40 && saved.length === n1 && JSON.stringify((now().files || {}).home) === h0 && !(await p.$('.hb-ghost')), `scroll ${y0} -> ${y1}`);
    }
    // Add to your home page: Local events, a place to eat (searched), a place in none of the lists.
    await p.click('[data-hbadd="events"]'); await settle(p, 1300); d = now();
    const evSec = (((d.files || {}).sections || {}).sections || []).find(s => s.kind === 'events');
    ok(`${tag}: Add, Local events: its tile comes on the board, wide and selected, written in files.home`, !!evSec && order(d, 'area').includes('section:' + evSec.id) && await p.$eval(`.hb-plan [data-hbk="section:${evSec.id}"]`, e => e.classList.contains('s-wide') && e.getAttribute('aria-pressed') === 'true').catch(() => false) && !FRM.check(d.files.home, guideOf(d, true)).length);
    const rest = (((d.files || {}).restaurants || {}).items || []), quick0 = ((d.files || {}).quick || {}).items || [];
    const free = rest.find(r => r.name && (r.name.en || '').length > 3 && !quick0.some(q => q.from === r.id));
    await p.click('[data-hbadd="restaurants"]'); await settle(p, 300);
    await p.fill('#hbQ', (free.name[lang] || free.name.en).slice(0, 4)); await settle(p, 200);
    const hits = await p.$$eval('#hbPl [data-hbpin]', els => els.map(e => e.dataset.hbpin));
    await p.click(`#hbPl [data-hbpin="files/restaurants/items/${rest.indexOf(free)}"]`); await settle(p, 1300); d = now();
    const pinned = (((d.files || {}).quick || {}).items || []).find(q => q.from === free.id);
    ok(`${tag}: Add, A place to eat: the search finds it, a tap puts it on the board as a card, selected (its words from the place)`, hits.length >= 1 && !!pinned && await p.$eval(`.hb-plan [data-hbk="highlight:${pinned.id}"]`, e => e.getAttribute('aria-pressed') === 'true').catch(() => false) && JSON.stringify(await board(p)) === JSON.stringify(want(d)), `${hits.length} found; ${pinned && pinned.id}`);
    if (lang === 'en') await p.screenshot({ path: join(SHOTS, `home-page-${w}-added.png`) });
    await p.click('[data-hbadd="own"]'); await settle(p, 300); await p.click('[data-hbown="shop"]'); await settle(p, 1300); d = now();
    const own = (((d.files || {}).quick || {}).items || []).find(q => /^shop-/.test(q.id) && !q.from);
    const ownOpen = own ? await p.$(`details.cmi[open][data-open="files/quick/items/${d.files.quick.items.indexOf(own)}"]`) : null;
    ok(`${tag}: Add, a shop not in the lists: a card of your own words comes on the board, selected, its card open to fill in below`, !!own && !!ownOpen && await p.$eval(`.hb-plan [data-hbk="highlight:${own.id}"]`, e => e.getAttribute('aria-pressed') === 'true').catch(() => false) && JSON.stringify(await board(p)) === JSON.stringify(want(d)));
    c = await hbClear(p); ok(`${tag}, a card selected: nothing overlaps, no word split${phone ? ', the bar inside the screen' : ''}`, !c.length, c.join('; '));
    // Remove from the home page: the card of your own words after "Sure? Tap again", the pinned place at once (it stays in
    // Eat and drink), Local events out of the arrangement.
    const del = phone ? '.hb-dock [data-hbdel]' : '.hb-side .hb-pan.sel [data-hbdel]';
    await p.click(del); await settle(p, 200); const asked = !!(await p.$(`.hb-plan [data-hbk="highlight:${own.id}"]`)); await p.click(del); await settle(p, 1300); d = now();
    ok(`${tag}: Remove, a card of your own words: asks once more, then it leaves the board and the guide`, asked && !(await p.$(`.hb-plan [data-hbk="highlight:${own.id}"]`)) && !(((d.files || {}).quick || {}).items || []).some(q => q.id === own.id));
    await sel('highlight:' + pinned.id); await p.click(del); await settle(p, 1300); d = now();
    ok(`${tag}: Remove, a pinned place: off the board at once, still in Eat and drink`, !(await p.$(`.hb-plan [data-hbk="highlight:${pinned.id}"]`)) && !(((d.files || {}).quick || {}).items || []).some(q => q.from === free.id) && ((d.files.restaurants || {}).items || []).some(r => r.id === free.id) && !FRM.check(d.files.home, guideOf(d, true)).length);
    await sel('section:' + evSec.id); await p.click(del); await settle(p, 1300); d = now();
    ok(`${tag}: Remove, Local events: out of files.home and off the board, which passes the check`, !order(d, 'area').includes('section:' + evSec.id) && !(await p.$(`.hb-plan [data-hbk="section:${evSec.id}"]`)) && !FRM.check(d.files.home, guideOf(d, true)).length);
    // No word is cut in two on Home (21 Nov 2026): a card with a word too long for half the width is long by the engine's
    // own rule (highlights/fit.js, pasted as HLFIT), the frame draws it wide whatever was picked, and one line says why.
    // own rule (highlights/fit.js, pasted as HLFIT), the frame draws it wide whatever was picked, and one line says why.
    // The pizza card, half beside Getting around's, gets a long word as its name.
    const pz = (now().files.quick.items || []).findIndex(q => q.id === 'pizza'), pzKey = 'highlight:pizza';
    if (pz >= 0) {
      await sel(pzKey); const was = await p.$eval(`.hb-plan [data-hbk="${pzKey}"]`, e => (e.className.match(/\bs-(half|wide)\b/) || [])[1]);
      await p.click(phone ? '.hb-dock [data-hbwords]' : '.hb-side .hb-pan.sel [data-hbwords]'); await settle(p, 300);
      await p.fill(`[data-p="files/quick/items/${pz}/name"]`, 'Lebensmittelgeschäft'); await p.keyboard.press('Tab'); await settle(p, 1300); d = now();
      await sel(pzKey);
      const cls = await p.$eval(`.hb-plan [data-hbk="${pzKey}"]`, e => e.className), why = await sideText('.hb-why'), pressed = await p.$eval(`${pre}_half`, e => e.getAttribute('aria-pressed')).catch(() => '');
      c = await hbClear(p);
      ok(`${tag}: a card whose name has a word too long for half the width is shown wide, its switch keeps Half, one line says why, and the board is the frame's Home`, was === 'half' && /\bs-wide\b/.test(cls) && pressed === 'true' && why === T_LONG[lang] && JSON.stringify(await board(p)) === JSON.stringify(want(d)) && !c.length, JSON.stringify({ was, cls, pressed, why, c }));
    } else ok(`${tag}: a card whose name has a word too long for half the width is shown wide`, false, 'no pizza card in this guide');
    // Back to the arrangement we suggest: after one confirmation, files.home goes (the cards stay).
    await p.click('#hbReset'); await settle(p, 200); const still = !!(now().files || {}).home; await p.click('#hbReset'); await settle(p, 1300); d = now();
    ok(`${tag}: Back to the arrangement we suggest asks once more, then removes files.home; the board is the default again`, still && !(d.files || {}).home && !(await p.$('#hbReset')) && JSON.stringify(await board(p)) === JSON.stringify(want(d)), JSON.stringify((d.files || {}).home || null));
    // Guide sections (21 Nov 2026): the cards are no longer a section to switch; the sections and the map still are.
    await p.goto('http://editor.test/#sections'); await settle(p, 600);
    const mods = await p.$$eval('.mods [data-cmod]', els => els.map(e => e.dataset.cmod));
    ok(`${tag}: Guide sections has no switch for the cards on the home page, and still one for each section and the map`, !mods.includes('quick') && mods.includes('map') && mods.includes('garbage') && mods.includes('transport') && mods.length >= 8, mods.join(' '));
    // A guide that had the cards switched off there (until 21 Nov 2026) keeps them hidden: the board has none, the step
    // says so, and "Show them again" brings them back.
    {
      const E2 = { ...E, content: { ...E.content, site: { ...E.content.site, modules: { ...((E.content.site || {}).modules || {}), quick: false } } } };
      const o2 = await open(browser, E2, w, h, { 'porta-lang-v1': lang }, null, phone ? { hasTouch: true, isMobile: true } : {}), q = o2.p; let on2;
      await o2.ctx.route(u => u.origin === SB, route => { if (route.request().method() !== 'PATCH') return route.fallback(); try { const j = JSON.parse(route.request().postData() || '{}'); if (j.draft) on2 = ((j.draft.content.site || {}).modules || {}).quick; } catch (e) { /* not a save */ } return route.fulfill({ status: 204, body: '' }); });
      await q.goto('http://editor.test/#tiles'); await ready(q); await settle(q, 600); await q.evaluate(() => document.fonts.ready);
      // Getting around's card is not one of them: it stays on the board.
      const tr2 = (E2.content.files.sections.sections.find(s => s.kind === 'transport') || {}).id, mine = `.hb-plan .hb-t.card:not([data-hbk="highlight:${tr2}"])`;
      const hid = { line: !!(await q.$('.hb-off [data-hbshow]')), cards: (await q.$$(mine)).length, list: (await q.$$('details.cmi[data-open^="files/quick/items/"]')).length };
      const c2 = await hbClear(q);
      if (hid.line && lang === 'en') { await q.$eval('.hb-off', e => e.scrollIntoView({ block: 'center' })); await q.screenshot({ path: join(SHOTS, `home-page-${w}-hidden.png`) }); }
      if (hid.line) { await q.click('.hb-off [data-hbshow]'); await settle(q, 1300); }
      const back = { line: !!(await q.$('.hb-off')), cards: (await q.$$(mine)).length, on: on2 };
      ok(`${tag}: cards switched off in an older guide: the board has none, one line says they are hidden, nothing overlaps; "Show them again" brings them back`, hid.line && hid.cards === 0 && hid.list >= 1 && !c2.length && !back.line && back.cards >= 1 && back.on === true, JSON.stringify({ hid, back, c2 }));
      ok(`${tag}, cards switched off: no page errors`, !o2.errors.length, o2.errors.join(' | '));
      await o2.ctx.close();
    }
    ok(`${tag}: every call to the database was answered here, none reached it (${sb.seen} calls, ${saved.length} saves kept in memory)`, sb.seen > 0 && sb.seen === sb.ours, `${sb.seen} seen, ${sb.ours} answered`);
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
}
// ======== Running ========
// WALK=1: no checks, only a picture of every screen a host meets, for a design review (walk.mjs, into shots/walk/), in this process.
// WALK_FILE=<path>: another module run with the same harness instead (a design draft pictured in the real page, before it is built).
if (env.WALK) { await launch(); try { await (await import(env.WALK_FILE || './walk.mjs')).default({ browser, open, ready, go, json, fakeGuide, inPhone, E, B, N, A0, photos, PAGE, WRITE, HTML, SB, HERE }); } finally { await browser.close(); } process.exit(0); }
async function gHostTest() {
  // ---- What Yohann saw testing the maker in Spanish on 25 Nov 2026, one check per fault (pictures in shots/host-test/) ----
  const HT = join(SHOTS, 'host-test'); mkdirSync(HT, { recursive: true });
  const RUB = { ...B, answers: { ...B.answers, rubbishMode: 'A mix of both', rubbishSpots: [{ w: 'Right next to the local social. On Sundays it is full.', m: '', t: ['glass', 'packaging'] }], rubbishPlan: { organic: ['mon', 'wed'], packaging: ['tue', 'thu'] } } };
  // 1. The phone's notch: the page's title, back button and language button start below it, every phone size, four languages.
  const notchClash = p => p.evaluate(() => {
    const f = document.getElementById('phoneFrame'), d = f && f.contentDocument; if (!d) return ['no phone'];
    const ph = f.closest('.phone'), n = getComputedStyle(ph, '::before'), pr = ph.getBoundingClientRect(), k = pr.width / ph.offsetWidth;
    const nb = pr.top + (parseFloat(n.top) + parseFloat(n.height)) * k, nl = pr.left + (ph.offsetWidth / 2 - parseFloat(n.width) / 2) * k, nr = nl + parseFloat(n.width) * k;
    const fr = f.getBoundingClientRect(), fk = fr.width / 390, out = [];
    const el = d.querySelectorAll('.pv-page h2.title, .pv-back, .pv-lang'); if (!d.querySelector('.pv-page h2.title')) return ['no page title'];
    for (const e of el) { const rg = d.createRange(); rg.selectNodeContents(e); const rs = e.matches('h2') ? [...rg.getClientRects()] : [e.getBoundingClientRect()];
      for (const r of rs) { const top = fr.top + r.top * fk, l = fr.left + r.left * fk, rt = fr.left + r.right * fk; if (top < nb - 0.5 && rt > nl && l < nr) { out.push(`${e.className || e.tagName} ${Math.round(top)} < ${Math.round(nb)}`); break; } } }
    const t = d.querySelector('.pv-page h2.title').getBoundingClientRect(), b = d.querySelector('.pv-back').getBoundingClientRect(), g = d.querySelector('.pv-lang').getBoundingClientRect();
    if (t.left < b.right - 1 || t.right > g.left + 1 && t.top < g.bottom) { const rg = d.createRange(); rg.selectNodeContents(d.querySelector('.pv-page h2.title'));
      if ([...rg.getClientRects()].some(r => (r.left < b.right - 1 && r.top < b.bottom) || (r.right > g.left + 1 && r.top < g.bottom))) out.push('title under a button'); }
    return out; });
  const toPage = async (p, scr) => { await p.evaluate(s => { const d = document.getElementById('phoneFrame').contentDocument, b = d.querySelector(`[data-pv="${s}"]`) || d.querySelector('[data-pv]:not([data-pv="home"])'); if (b) b.click(); }, scr); await settle(p, 400); };
  for (const lang of ['es', 'fr', 'ca', 'en']) {
    for (const [w, h, hash] of [[1280, 860, '#favourites'], [1280, 860, '#yours'], [360, 780, '#yours'], [360, 780, '#look']]) {
      const { ctx, p, errors } = await open(browser, B, w, h, { 'porta-lang-v1': lang }); await p.goto('http://editor.test/' + hash); await p.waitForSelector('#phoneFrame', { timeout: 15000 }).catch(() => {}); await settle(p, 600);
      if (hash !== '#favourites') await toPage(p, 'eat');
      // a long title on three lines: the worst case of a page's header
      if (lang === 'es') await inPhone(p, d => { const t = d.querySelector('.pv-page h2.title'); if (t) t.textContent = 'Nuestros favoritos para comer y beber cerca de la casa'; });
      const bad = await notchClash(p);
      ok(`host test, the phone's notch (${lang}, ${w} px, ${hash}): the page's title and buttons start below it`, !bad.length, bad.join(' | '));
      if (lang === 'es') await p.screenshot({ path: join(HT, `1-notch-${hash.slice(1)}-${w}.png`) });
      ok(`host test, the phone's notch (${lang}, ${w} px, ${hash}): no page errors`, !errors.length, errors.join(' | '));
      await ctx.close();
    }
  }
  // 2. A textarea's grey example is in the maker's language, lines included.
  { const { ctx, p } = await open(browser, B, 1280, 860, { 'porta-lang-v1': 'es' }); await p.goto('http://editor.test/#howto'); await ready(p); await settle(p, 400);
    const ph = await p.$$eval('textarea[placeholder]', es => es.map(e => e.placeholder));
    ok('host test, placeholders: the How things work example is in Spanish, line by line', ph.some(x => /productos de limpieza/.test(x) && /pilas de repuesto/.test(x)) && !ph.some(x => /Cleaning products|Spare batteries/.test(x)), ph.join(' / ').slice(0, 300));
    await p.screenshot({ path: join(HT, '2-placeholder-howto-1280.png') });
    // 5. An optional step passed with Next gets the tick and "Revisado"; Review and send does not list it.
    const before = await p.$eval('.rail a.si[href="#howto"]', e => e.className + ' ' + e.textContent.trim()).catch(() => '');
    const nx = await p.$('#navbar [data-passed="howto"]'); if (nx) await nx.click(); await settle(p, 400);
    const after = await p.$eval('.rail a.si[href="#howto"]', e => ({ done: e.classList.contains('s-done'), label: e.querySelector('.sl').textContent.trim() })).catch(() => ({}));
    ok('host test, an optional step passed with Next: the tick and "Revisado" in the list', !!nx && after.done && after.label === 'Revisado', `${before} -> ${JSON.stringify(after)}`);
    await p.screenshot({ path: join(HT, '5-passed-with-next-1280.png') });
    await go(p, '#send'); const open1 = await p.$$eval('.rv-open:not(.rv-nn) a', as => as.map(a => a.getAttribute('href'))).catch(() => []);
    ok('host test, an optional step passed with Next: Review and send does not list it', !open1.includes('#howto'), open1.join(', '));
    // 6. The step counter: the two digits of 11 sit together.
    const order = await p.evaluate(() => [...document.querySelectorAll('.rail a.si')].map(a => a.getAttribute('href')));
    await go(p, order[10] || order[order.length - 2]);
    // tabular digits give each "1" the width of a "0": the two of 11 stood apart. The number is as wide as its digits drawn plainly.
    const dig = await p.$eval('#openSteps b', b => { const s = getComputedStyle(b), c = document.createElement('canvas').getContext('2d'); c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      return { text: b.textContent, w: +b.getBoundingClientRect().width.toFixed(1), plain: +c.measureText(b.textContent).width.toFixed(1), num: s.fontVariantNumeric }; }).catch(e => ({ err: e.message }));
    ok('host test, the step counter: "11" with no gap between its digits (no tabular digits)', dig.text === '11' && !/tabular/.test(dig.num) && dig.w <= dig.plain + 0.6, JSON.stringify(dig));
    await p.screenshot({ path: join(HT, '6-step-count-1280.png'), clip: { x: 0, y: 860 - 80, width: 1280, height: 80 } });
    await ctx.close(); }
  // 3 and 4. The build screen: never two lines in one place while one changes into the next; a time once passed is no number.
  const now = new Date().toISOString(), BLD = { ...B, status: 'generating', message: 'Translating', slug: 'test-build', answers: { ...B.answers, slug: 'test-build', languages: ['en', 'es', 'fr', 'ca', 'de', 'nl'], sourceLang: 'es', _sentAt: now } };
  for (const [w, h] of [[1280, 860], [360, 780]]) {
    const { ctx, p, errors } = await open(browser, BLD, w, h, { 'porta-lang-v1': 'es' }); await p.goto('http://editor.test/#building'); await p.waitForSelector('#bstate .btick', { timeout: 15000 }).catch(() => {}); await settle(p, 800);
    const both = await p.evaluate(() => new Promise(res => { const t0 = performance.now(); let n = 0, two = 0, seen = new Set(); const look = () => { const s = [...document.querySelectorAll('#bstate .btick span')].map(e => +getComputedStyle(e).opacity); n++; if (s.filter(x => x > 0.02).length > 1) two++; seen.add(document.querySelector('#bstate .btick .on').textContent); if (performance.now() - t0 < 15000) requestAnimationFrame(look); else res({ n, two, lines: seen.size }); }; look(); }));
    ok(`host test, the build screen at ${w} px: while the line changes, never two sentences shown in one place`, both.lines > 1 && both.two === 0, JSON.stringify(both));
    await p.screenshot({ path: join(HT, `3-build-line-${w}.png`) });
    if (w === 1280) {
      const t0 = await p.textContent('#bstate .cm-progt');
      await p.evaluate(() => { window.__buildJob.until = Date.now() - 1; }); await settle(p, 1300);
      const t1 = await p.textContent('#bstate .cm-progt');
      await p.evaluate(() => { window.__buildJob.phaseAt = Date.now(); }); await settle(p, 1300);   // a new estimate after it: still no number
      const t2 = await p.textContent('#bstate .cm-progt');
      ok('host test, the time left: once the time it gave has passed, "tardando un poco más de lo normal" and no number, even after a new estimate', /\d/.test(t0) && /un poco más de lo normal/.test(t1) && /un poco más de lo normal/.test(t2) && !/\d/.test(t1 + t2), `${t0} / ${t1} / ${t2}`);
      await p.screenshot({ path: join(HT, '4-time-passed-1280.png') });
    }
    ok(`host test, the build screen at ${w} px: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
  // 7. The phone's rubbish page in the maker's language: kinds and days translated, a kind's name whole, the host's words as typed.
  for (const [w, h] of [[1280, 860], [360, 780]]) {
    const { ctx, p, errors } = await open(browser, RUB, w, h, { 'porta-lang-v1': 'es' }); await p.goto('http://editor.test/' + (w === 1280 ? '#listing' : '#yours')); await p.waitForSelector('#phoneFrame', { timeout: 15000 }).catch(() => {}); await settle(p, 600);
    await toPage(p, 'rubbish');
    const rows = await inPhone(p, d => [...d.querySelectorAll('.pv-row')].map(r => ({ b: (r.querySelector('b') || {}).textContent || '', all: r.textContent })));
    const txt = (rows || []).map(r => r.all).join(' | ');
    ok(`host test, the phone's rubbish page at ${w} px: kinds and days in Spanish, no English left`, (rows || []).length >= 3 && !/Containers|Packaging|Glass|Organic|\bTue\b|\bThu\b|\bMon\b|\bWed\b/.test(txt) && /Vidrio|vidrio/.test(txt) && /Mar/.test(txt), txt.slice(0, 300));
    ok(`host test, the phone's rubbish page at ${w} px: a kind's name is whole in its title, the host's words as typed under it`, (rows || []).some(r => /\(.*,.*\)/.test(r.b) && /Right next to the local social\. On Sundays it is full\./.test(r.all.replace(r.b, ''))), JSON.stringify(rows).slice(0, 300));
    await p.screenshot({ path: join(HT, `7-rubbish-phone-${w}.png`) });
    ok(`host test, the phone's rubbish page at ${w} px: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close(); }
}

// ---- The first draft, behind its test switch (2 Dec 2026, account.js fdStart; worker/first-draft.mjs makes it) ----
// The database here keeps the rows the page writes and plays the worker's job: each look at the job moves it one message on
// (FD_STEPS), and at done the row gets the guide the job writes: the editor's guide (E) as the generator makes it with no
// research, in the one language of the answers, no markets file and markets off, no events file, Emergencies with 112 alone.
const FD_JOB = '00000000-0000-0000-0000-0000000fd001', FD_UID = '00000000-0000-0000-0000-0000000070fd';
const FD_STEPS = { done: [['queued', null], ['running', 'Setting up your guide'], ['running', 'Copying your photos'], ['running', 'Writing your guide'], ['done', 'Your guide is ready to look at']],
  failed: [['queued', null], ['running', 'Setting up your guide'], ['failed', 'Your guide could not be set up just now']], silent: [['queued', null]] };
const fdContent = lang => {
  const c = JSON.parse(JSON.stringify(E.content)), f = c.files = c.files || {};
  c.site.languages = [lang]; delete f.markets; delete f.events; c.private = {};
  c.site.modules = { ...(c.site.modules || {}), markets: false, events: true };
  for (const r of ((f.sections || {}).sections || [])) if (r.id === 'markets' || r.id === 'events') r.status = 'soon';
  const g = ((f.emergency || {}).groups || [])[0]; f.emergency = { ...(f.emergency || {}), groups: g ? [{ ...g, items: (g.items || []).slice(0, 1) }] : [] };
  return c;
};
const FD_PICS = env.FD_PICS || join(SHOTS, 'first-draft');
const fdCtx = async (w, h, lang, o = {}) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } }), rows = {}, calls = [], jobs = [], patches = [], views = [];
  ctx.taken = new Set(o.taken || []); ctx.hold = 0;
  if (o.row) rows[o.row.id] = { ...o.row, owner: FD_UID };
  const job = { status: 'queued', message: null, created_at: null, guide: null, n: 0, steps: FD_STEPS[o.job || 'done'] };
  const step = () => { if (ctx.hold && job.n >= ctx.hold) return; job.n = Math.min(job.n + 1, job.steps.length - 1); [job.status, job.message] = job.steps[job.n];
    if (job.status === 'done' && rows[job.guide] && !(rows[job.guide].content || {}).site) Object.assign(rows[job.guide], { content: fdContent(lang), theme: JSON.parse(JSON.stringify(E.theme || {})) }); };
  const session = o.session ? JSON.stringify({ access_token: 'tk', refresh_token: 'rt', expires_at: Math.floor(Date.now() / 1000) + 86400, user: { id: FD_UID, email: 'visitor@example.org' } }) : null;
  await ctx.addInitScript(([lang, seed, session]) => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); if (lang) localStorage.setItem('porta-lang-v1', lang); if (seed) localStorage.setItem('porta-onboarding-v1', seed); if (session) localStorage.setItem('porta-auth-v1', session); }, [lang, o.seed || null, session]);
  await ctx.route('**/*', route => { const req = route.request(), u = new URL(req.url());
    if (u.host === 'editor.test' && u.pathname === '/api/listing') return listing(route, JSON.parse(req.postData() || '{}'));
    if (u.host === 'editor.test' && atSample(u.pathname)) return fakeGuide(route);
    if (u.host === 'editor.test' && atGuide(u.pathname)) { views.push(u.pathname + u.search); return fakeGuide(route); }
    if (u.host === 'editor.test' && req.method() === 'POST' && u.pathname === '/') { calls.push('form ' + (new URLSearchParams(req.postData() || '').get('form-name') || 'file')); return route.fulfill({ status: 200, body: '' }); }
    if (u.host === 'editor.test') return u.pathname.startsWith('/api/') ? json(route, { ok: false }) : route.fulfill({ status: 200, contentType: 'text/html', body: HTML });
    if (u.origin !== SB) return route.continue();
    if (u.pathname === '/auth/v1/settings') return json(route, { external: { google: true, email: true } });
    if (u.pathname === '/auth/v1/signup' || u.pathname === '/auth/v1/token') { calls.push(u.pathname.split('/').pop()); return json(route, { access_token: 'tk', refresh_token: 'rt', expires_in: 3600, user: { id: FD_UID, email: 'visitor@example.org' } }); }
    if (u.pathname.startsWith('/auth/v1/user')) return json(route, { id: FD_UID, email: 'visitor@example.org', created_at: new Date().toISOString() });
    if (u.pathname === '/rest/v1/rpc/start_area_research') return json(route, { ok: true, id: AREA_ID, status: 'queued' });
    if (u.pathname === '/rest/v1/rpc/area_research_status') return json(route, { status: 'done', result: { markets: AREA_MARKETS, todo: AREA_TODO } });
    if (u.pathname === '/rest/v1/rpc/slug_check') return slugAnswer(route, JSON.parse(req.postData() || '{}'), ctx.taken);
    if (u.pathname.startsWith('/rest/v1/guide_jobs')) {
      if (req.method() === 'POST') { const b = JSON.parse(req.postData() || '{}'); calls.push('job ' + b.kind);
        if (b.kind !== 'first-draft') return json(route, [{ id: JOB_ID, status: 'queued' }]);
        const g = rows[b.guide_id] || {}; jobs.push({ body: b, slug: g.slug, fd: (g.answers || {})._fd });
        Object.assign(job, { guide: b.guide_id, created_at: new Date(Date.now() - (o.oldJob || 0)).toISOString() }); return json(route, [{ id: FD_JOB, status: 'queued' }]); }
      if (u.search.includes('kind=eq.first-draft')) return json(route, job.created_at ? [{ id: FD_JOB, status: job.status, message: job.message, created_at: job.created_at }] : []);
      if (u.search.includes('id=eq.' + FD_JOB)) { calls.push('look'); step(); return json(route, [{ status: job.status, message: job.message }]); }
      if (u.search.includes('id=eq.' + JOB_ID)) { calls.push('research look'); return json(route, [ctx.research || { status: 'running' }]); }   // the area's research: running until a check sets ctx.research
      return json(route, []);
    }
    if (u.pathname.startsWith('/rest/v1/guides')) {
      const id = (u.search.match(/id=eq\.([0-9a-f-]+)/) || [])[1];
      if (req.method() === 'POST') { const b = JSON.parse(req.postData() || '{}'), r = { id: '00000000-0000-0000-0000-0000000fd10' + Object.keys(rows).length, owner: FD_UID, answers: b.answers || {}, status: 'draft', slug: null, origin: null, content: {}, theme: {}, draft: null }; rows[r.id] = r; calls.push('new house'); return json(route, [r]); }
      if (req.method() === 'PATCH') { const b = JSON.parse(req.postData() || '{}'); patches.push(b); if ('status' in b) calls.push('status ' + b.status);
        if (b.slug && ctx.taken.has(b.slug)) return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ message: 'duplicate key value violates unique constraint' }) });
        if (rows[id]) Object.assign(rows[id], b); return json(route, rows[id] ? [rows[id]] : []); }
      if (/select=id(%2C|,)slug/.test(u.search)) return json(route, Object.values(rows).map(r => ({ id: r.id, slug: r.slug, status: r.status })));
      return json(route, rows[id] ? [JSON.parse(JSON.stringify(rows[id]))] : []);
    }
    return json(route, u.pathname.startsWith('/auth/') ? {} : []); });
  const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
  return { ctx, p, errors, rows, calls, jobs, patches, views, job };
};
// The link on the first page (q: the address's own query), the guide written, then Save my guide and an account by email.
const fdSave = async (p, q = '') => {
  await p.goto('http://editor.test/' + q); await p.waitForSelector('#acUrl', { timeout: 15000 }).catch(() => {});
  await p.fill('#acUrl', 'https://www.airbnb.com/rooms/12345678'); await p.click('#acct .go');
  await p.waitForSelector('#yoursTx button[data-acctnow="signup"]', { timeout: 8000 }).catch(() => {}); await settle(p, 1200);
  const reloaded = nextLoad(p); await p.click('#yoursTx button[data-acctnow]'); await signUp(p); await reloaded;
  await p.waitForSelector('#yoursTx, .mhead h1', { timeout: 10000 }).catch(() => {});
};
// Every line the wait shows, as it comes (a page's own record, read later).
const fdLines = p => p.evaluate(() => { window.__fdSeen = []; const look = () => { const e = document.querySelector('#yoursTx .yours-st span:last-child'), t = e && e.textContent.trim(); if (t && window.__fdSeen[window.__fdSeen.length - 1] !== t) window.__fdSeen.push(t); };
  look(); new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true }); });
// The editor is on when its step pill is there (cmStepHTML); on a first draft when its Finish row is the one with nothing waiting and no Publish.
const fdState = p => p.evaluate(() => ({ hash: location.hash, on: !!document.getElementById('cmPill') || !!document.getElementById('cmFinish'), fd: !!document.querySelector('.rail a.si.send.s-new') && !document.querySelector('[data-cpublish]'), line: ((document.querySelector('#yoursTx .yours-st') || {}).textContent || '').trim(), step: !!document.querySelector('.mhead h1'), builder: !!document.querySelector('[data-k="guideName"]'), mark: (JSON.parse(localStorage.getItem('porta-onboarding-v1') || '{}').A || {})._fd }));
const FD_SAY = { en: { set: 'Setting up your guide…', copy: 'Copying your photos…', write: 'Writing your guide…' }, es: { set: 'Preparando tu guía…', copy: 'Copiando tus fotos…', write: 'Escribiendo tu guía…' }, fr: { set: 'Préparation de votre guide…', copy: 'Copie de vos photos…', write: 'Rédaction de votre guide…' } };
async function gFirstDraft() {
  mkdirSync(FD_PICS, { recursive: true });
  // ---- With the switch: from the link to the editor on the first draft ----
  for (const [lang, w, h] of [['en', 1280, 860], ['es', 1280, 860], ['es', 360, 780], ['fr', 1280, 860], ['fr', 360, 780]]) {
    const tag = `${lang}, ${w} px`, pic = lang === 'es' ? n => p.screenshot({ path: join(FD_PICS, `${lang}-${w}-${n}.png`), fullPage: w < 900 }) : async () => {}, S = FD_SAY[lang];
    const { ctx, p, errors, rows, calls, jobs, patches, views } = await fdCtx(w, h, lang);
    await fdSave(p, '?firstdraft=1'); await fdLines(p);
    const s0 = await fdState(p);
    ok(`first draft, ${tag}: once saved, the host stays on "This is your guide" with the house in the phone, one line saying the guide is being set up, no step`, s0.hash === '#yours' && !s0.step && s0.line === S.set && !!(await p.$('#phoneFrame')) && !!(await p.$('#yoursTx .btn[aria-disabled="true"]')), JSON.stringify(s0));
    const c = await yoursClear(p); ok(`first draft, ${tag}: the wait has nothing overlapping or cut, no sideways scroll`, !c.length, c.join('; '));
    await pic('1-wait');
    ok(`first draft, ${tag}: the job is inserted once, for this guide and of kind first-draft, after the row has its web address and the mark`, jobs.length === 1 && cmpSame(Object.keys(jobs[0].body).sort(), ['guide_id', 'kind']) && jobs[0].body.kind === 'first-draft' && !!rows[jobs[0].body.guide_id] && !!jobs[0].slug && jobs[0].fd === 1 && calls.filter(x => x === 'new house').length === 1, JSON.stringify(jobs));
    await p.waitForSelector('.mhead h1', { timeout: 20000 }).catch(() => {}); await settle(p, 900);
    const seen = await p.evaluate(() => window.__fdSeen || []);
    ok(`first draft, ${tag}: the line follows the job's messages in the maker's language, no percentage`, seen.includes(S.set) && seen.includes(S.copy) && seen.includes(S.write) && !seen.some(x => /%|\d/.test(x)), seen.join(' | '));
    const row = rows[jobs[0] && jobs[0].body.guide_id] || {}, s1 = await fdState(p);
    ok(`first draft, ${tag}: done, the editor opens on the draft, on the first step that needs the host (Wi-Fi)`, s1.on && s1.fd && s1.hash === '#wifi' && s1.step, JSON.stringify(s1));
    if (w >= 1240) { const src = await p.$eval('#cmPhoneFrame', f => f.getAttribute('src')).catch(() => '');
      ok(`first draft, ${tag}: the phone is the real guide, the viewer at the guide's address with its draft`, src.includes(`/${row.slug}?preview`) && views.some(v => v === `/${row.slug}?preview`), src); }
    ok(`first draft, ${tag}: the research of the area starts as today`, calls.includes('job research'), calls.join(', '));
    await pic('2-first-step');
    const words = await p.evaluate(() => [document.querySelector('.rail nav, #navbar') && document.querySelector('.rail nav').innerText, document.getElementById('navbar').innerText, document.getElementById('saveState').innerText, (document.getElementById('cmPill') || {}).textContent].join(' | '));
    if (lang === 'en') ok(`first draft, ${tag}: the list says the guide is not finished yet; never Live, Published or Publish changes`, /Not finished yet: only you can see it/.test(words) && /Finish my guide/.test(words) && !/\bLive\b|Publish|Everything is live/.test(words), words.replace(/\s+/g, ' ').slice(0, 400));
    ok(`first draft, ${tag}: no Publish button anywhere on the step`, !(await p.$('[data-cpublish]')) && !(await p.isVisible('#cmGoPub').catch(() => false)));
    // a change goes to the row's draft
    await go(p, '#guide'); await p.fill('[data-p="site/name"]', 'Casa de prueba'); await settle(p, 1600);
    ok(`first draft, ${tag}: a change is saved to the row's draft, the guide stays a draft`, patches.some(b => b.draft && b.draft.content && b.draft.content.site.name === 'Casa de prueba') && row.status === 'draft' && !calls.some(x => x.startsWith('status')), JSON.stringify(patches.map(b => Object.keys(b))));
    // the web address: shown, a taken one refused, a free one saved and followed by the phone
    const slug0 = row.slug; ctx.taken.add('taken-place');
    ok(`first draft, ${tag}: Name and languages shows the web address`, (await p.$eval('#c_slug', i => i.value).catch(() => '')) === slug0, slug0);
    await p.fill('#c_slug', 'taken-place'); await settle(p, 900);
    const tk = await textNow(p, '#cmSlugNote');
    ok(`first draft, ${tag}: a taken address is refused, with free ones to tap, and the row keeps its own`, row.slug === slug0 && !patches.some(b => b.slug === 'taken-place') && !!(await p.$('#cmSlugNote [data-cslugopt]')) && (lang !== 'en' || /Already taken/.test(tk)), tk);
    await p.fill('#c_slug', 'my-new-place'); await settle(p, 1500);
    ok(`first draft, ${tag}: a free address is saved to the row and the answers`, row.slug === 'my-new-place' && (row.answers || {}).slug === 'my-new-place' || (row.slug === 'my-new-place' && await until(() => (rows[row.id].answers || {}).slug === 'my-new-place', 3000)), `${row.slug} / ${(row.answers || {}).slug}`);
    if (w >= 1240) ok(`first draft, ${tag}: the phone follows the new address`, (await p.$eval('#cmPhoneFrame', f => f.getAttribute('src')).catch(() => '')).includes('/my-new-place?preview') && !(await p.$eval('#cmPhoneFrame', f => f.getAttribute('src')).catch(() => '')).includes('/g/'));
    let cl = await rowClash(p, '#c_slug', []); cl = await p.evaluate(() => { const b = document.querySelector('.slugbox'), n = document.getElementById('cmSlugNote'); if (!b || !n) return ['no field']; const r = b.getBoundingClientRect(), q = n.getBoundingClientRect(); return [...(r.bottom > q.top + 1 ? ['note under the field'] : []), ...(document.documentElement.scrollWidth > innerWidth ? ['sideways scroll'] : [])]; });
    ok(`first draft, ${tag}: the address field and its note apart, no sideways scroll`, !cl.length, cl.join('; '));
    // Home page, Markets, Events, Contacts, Finish
    await go(p, '#tiles'); await settle(p, 600); await pic('3-home-page');
    ok(`first draft, ${tag}: the Home page board is there to arrange`, !!(await p.$('.edz')) && (await p.$$('.edz [data-hb], .edz .hb-tile, .edz [draggable], .edz button')).length > 2);
    for (const [id, re] of [['markets', 'markets'], ['events', 'events'], ['contacts', '112']]) {
      await go(p, '#' + id); await settle(p, 400);
      const l = await p.evaluate(() => { const e = document.querySelector('.edz .cm-fdl'); return { line: e ? e.textContent : '', empty: [...document.querySelectorAll('.edz .cm-list .hint')].some(x => /Nothing here yet|Rien|Aún no hay|Encara no hi ha/i.test(x.textContent)) }; });
      ok(`first draft, ${tag}: ${id} shows one honest line about what finishing adds, no empty list`, (await p.$$('.edz .cm-fdl')).length === 1 && !l.empty && (lang !== 'en' || new RegExp(re).test(l.line)), JSON.stringify(l));
      if (id === 'markets') await pic('4-markets');
    }
    await go(p, '#publish'); await settle(p, 400); await pic('5-finish');
    const fin = await p.evaluate(() => { const b = document.getElementById('cmFinish'); return { h1: document.querySelector('.mhead h1').textContent, dis: !b || b.disabled, adds: (document.getElementById('cmFinAdds') || {}).textContent, time: (document.getElementById('cmFinTime') || {}).textContent, pub: !!document.querySelector('[data-cpublish], [data-cunpublish]'), mains: document.querySelectorAll('.col .btn.primary').length }; });
    ok(`first draft, ${tag}: the last page has one main action, Finish my guide, ready to press, with what finishing adds and about how long it takes; no Publish or Unpublish (pressing it: group fd-finish)`, !fin.dis && !fin.pub && fin.mains === 1 && !!fin.adds && /\d/.test(fin.time || '') && (lang !== 'en' || (fin.h1 === 'Finish my guide' && /markets, the events, the emergency contacts and your guests’ languages/.test(fin.adds) && /^It takes about \d+ minutes\. You can leave this page and come back/.test(fin.time))), JSON.stringify(fin));
    ok(`first draft, ${tag}: nothing queued or built while the host edits`, !calls.some(x => x.startsWith('status')) && calls.filter(x => x.startsWith('job ')).every(x => x === 'job research' || x === 'job first-draft') && row.status === 'draft', calls.join(', '));
    if (lang !== 'en') await everyPage(p, `first draft, ${tag}`);
    ok(`first draft, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // ---- A reload in the middle: the job is found again by its guide, and the editor opens when it is done ----
  { const { ctx, p, errors, rows, calls, jobs } = await fdCtx(1280, 860, 'en'); ctx.hold = 2;
    await fdSave(p, '?firstdraft=1'); await until(() => calls.filter(x => x === 'look').length >= 3, 10000); await settle(p, 300);
    const before = await fdState(p); await p.reload(); await p.waitForSelector('#yoursTx', { timeout: 10000 }).catch(() => {}); await settle(p, 600);
    const mid = await fdState(p);
    ok('first draft, a reload in the middle: back on the wait, its line where the job is, the job not inserted again', before.line === 'Copying your photos…' && mid.hash === '#yours' && mid.line === 'Copying your photos…' && jobs.length === 1 && !mid.step, JSON.stringify({ before: before.line, mid }));
    ctx.hold = 0; await p.waitForSelector('.mhead h1', { timeout: 15000 }).catch(() => {}); await settle(p, 600);
    const end = await fdState(p);
    ok('first draft, a reload in the middle: it carries on to the editor on the draft', end.on && end.fd && end.hash === '#wifi' && jobs.length === 1 && Object.values(rows)[0].status === 'draft', JSON.stringify(end));
    ok('first draft, a reload in the middle: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // ---- The job fails, or says nothing for 45 s: today's steps, the mark gone (also in the account) ----
  for (const how of ['failed', 'silent']) {
    const { p, ctx, errors, rows, jobs } = await fdCtx(1280, 860, 'en', { job: how });
    await fdSave(p, '?firstdraft=1');
    await p.waitForSelector('[data-k="guideName"]', { timeout: how === 'silent' ? 60000 : 15000 }).catch(() => {}); await settle(p, 300);
    await until(() => !('_fd' in ((Object.values(rows)[0] || {}).answers || {})), 5000); await settle(p, 500);   // the mark leaves the device first, then the account
    const s = await fdState(p), r = Object.values(rows)[0] || {};
    ok(`first draft, the job ${how === 'failed' ? 'fails' : 'says nothing for 45 s'}: nothing alarming, today's first step, the mark gone here and in the account`, s.hash === '#guide' && s.builder && !s.on && !s.mark && !('_fd' in ((Object.values(rows)[0] || {}).answers || {})) && jobs.length === 1 && r.status === 'draft' && !/could not|failed/i.test(await p.evaluate(() => document.body.innerText)), JSON.stringify(s));
    ok(`first draft, the job ${how}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // ---- No switch, or an existing house: never a job; today's path ----
  { const { p, ctx, errors, rows, calls } = await fdCtx(1280, 860, 'en');
    await fdSave(p); await p.waitForSelector('.mhead h1', { timeout: 10000 }).catch(() => {}); await settle(p, 2000);
    const s = await fdState(p);
    ok('first draft, a host without the switch: no job, no mark, the first step as today', !calls.includes('job first-draft') && !calls.includes('look') && s.hash === '#guide' && s.builder && !s.on && !s.mark && !('_fd' in ((Object.values(rows)[0] || {}).answers || {})), `${calls.join(', ')} ${JSON.stringify(s)}`);
    ok('first draft, a host without the switch: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  { const row = { id: '00000000-0000-0000-0000-0000000fd0e1', status: 'draft', slug: 'an-old-house', origin: null, content: {}, theme: {}, draft: null, answers: { ...B.answers, _acct: FD_UID, _savedAt: Date.now() } };
    const { p, ctx, errors, calls } = await fdCtx(1280, 860, 'en', { row, session: true });
    await p.goto('http://editor.test/?firstdraft=1'); await p.waitForSelector('.mhead h1', { timeout: 15000 }).catch(() => {}); await settle(p, 2000);
    const s = await fdState(p);
    ok('first draft, an existing house with the switch on: no job, no new house, today\'s steps', !calls.includes('job first-draft') && !calls.includes('new house') && s.builder && !s.on && !s.mark, `${calls.join(', ')} ${JSON.stringify(s)}`);
    const sw = await p.evaluate(() => localStorage.getItem('porta-firstdraft-v1'));
    ok('first draft, the switch: kept for this browser once the page was opened with ?firstdraft=1', sw === '1', String(sw));
    await p.goto('http://editor.test/?firstdraft=0'); await settle(p, 800);
    ok('first draft, the switch: ?firstdraft=0 turns it off again', (await p.evaluate(() => localStorage.getItem('porta-firstdraft-v1'))) === null);
    ok('first draft, an existing house: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}

// ---- A first draft: what the builder has and the editor lacked (2 Dec 2026, editor.js fdDeckHTML and the five after it) ----
// The research's cards in Attractions (waiting, then the cards when the job is done), a yes and a no, Your area cutting the
// deck with no request, the ready-made tips, arrival and local tips, reviews, the town; each in the draft AND the answers.
const FD_PIECES = env.FD_PIECES || join(SHOTS, 'fd-pieces');
// Lines, labels, fields and buttons inside sel touch nothing else, no word is wider than its box, no sideways scroll.
const fdClear = (p, sel) => p.evaluate(sel => {
  const box = document.querySelector(sel); if (!box) return 'not there';
  const els = [...box.querySelectorAll('summary > span, summary > small, label, .lab, p, b, input:not([type=radio]):not([type=checkbox]), textarea, button, .chip, .tx-row')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; });
  const R = els.map(e => e.getBoundingClientRect()), hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1;
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) if (!els[i].contains(els[j]) && !els[j].contains(els[i]) && hit(R[i], R[j])) return `overlap: ${els[i].tagName}.${els[i].className} "${els[i].textContent.trim().slice(0, 25)}" / ${els[j].tagName}.${els[j].className} "${els[j].textContent.trim().slice(0, 25)}"`;
  const cut = els.filter(e => !/INPUT|TEXTAREA/.test(e.tagName) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible');
  if (cut.length) return 'cut: ' + cut.map(e => e.textContent.trim().slice(0, 30)).join(' | ');
  return document.documentElement.scrollWidth > innerWidth ? 'sideways scroll' : '';
}, sel);
// The deck's length, from its count line ("2 of 4 · 1 recommended", "All 2 seen · …", in any of the maker's languages).
const deckLen = p => p.$eval('.fd-deck .sw-count', e => { const n = (e.textContent.split('·')[0].match(/\d+/g) || []).map(Number); return n.length ? n[n.length - 1] : -1; }).catch(() => -1);
const cardItem = async p => { const nm = await p.$eval('.fd-deck .sw-card h3', e => e.textContent.trim()).catch(() => ''); return AREA_TODO.items.find(it => Object.values(it.name || {}).includes(nm)) || null; };
async function gFdPieces() {
  mkdirSync(FD_PIECES, { recursive: true });
  for (const [lang, w, h] of [['es', 1280, 860], ['es', 360, 780], ['fr', 1280, 860], ['fr', 360, 780]]) {
    const tag = `first draft pieces, ${lang}, ${w} px`, pic = async (n, sel) => { if (lang !== 'es') return;
      if (sel && w >= 900) { await p.$eval(sel, e => e.scrollIntoView({ block: 'start' })).catch(() => {}); await settle(p, 200); }
      await p.screenshot({ path: join(FD_PIECES, `${n}-${w}.png`), fullPage: w < 900 }); };
    const { ctx, p, errors, rows, calls, patches } = await fdCtx(w, h, lang), reqs = [];
    p.on('request', r => { const u = r.url(); if (/\/api\/places|start_area_research|area_research_status/.test(u) || (/guide_jobs/.test(u) && r.method() === 'POST')) reqs.push(r.method() + ' ' + u); });
    await fdSave(p, '?firstdraft=1'); await p.waitForSelector('.mhead h1', { timeout: 20000 }).catch(() => {}); await settle(p, 900);
    const row = Object.values(rows)[0] || {}, D = () => ((row.draft || {}).content || {}), Ans = () => row.answers || {}, F = () => D().files || {};
    ok(`${tag}: the editor is on the first draft, with the area's research queued`, (await fdState(p)).fd && (row.answers || {})._researchJob === JOB_ID);
    // 1. the deck: waiting while the research runs, its cards once it is done
    await go(p, '#todo'); await settle(p, 600);
    const w0 = await p.evaluate(() => ({ deck: !!document.querySelector('.fd-deck #swipe'), wait: !!document.querySelector('.fd-deck .sw-more'), cards: document.querySelectorAll('.fd-deck .sw-card').length, find: !!document.querySelector('[data-cfind], .cm-find') }));
    ok(`${tag}: Attractions, while the research runs: the deck with the builder's waiting card, no card, no Find more`, w0.deck && w0.wait && !w0.cards && !w0.find, JSON.stringify(w0));
    await pic('1-deck-waiting', '.fd-deck');
    const before = reqs.length;
    ctx.research = { status: 'done', result: { todo: AREA_TODO }, created_at: new Date().toISOString() };
    await p.waitForSelector('.fd-deck .sw-card', { timeout: 15000 }).catch(() => {}); await settle(p, 600);
    const names = await deckLen(p), inReach = AREA_TODO.items.filter(it => it.km_from_house <= 30).length;
    ok(`${tag}: the research done, its cards come into the deck, those within the distance (30 min: ${inReach}), no waiting card`, names === inReach && !!(await p.$('.fd-deck .sw-card')) && !(await p.$('.fd-deck .sw-more')), String(names));
    const cc = await cardClear(p, '.fd-deck .sw-card'); ok(`${tag}: the deck's card and its buttons: nothing overlapping or cut`, !cc, cc);
    await pic('2-deck-cards', '.fd-deck');
    // a yes: the place in the draft (kept by the host) and the swipe in the answers
    const pid = await p.$eval('.fd-deck .sw-card', e => e.dataset.pid), item = await cardItem(p) || {};
    const n0 = (F().todo || {}).items ? F().todo.items.length : 0;
    await p.click('.sw-btns [data-sw="yes"]'); await settle(p, 1500);
    await until(() => ((Ans().swipes || {})[pid] || {}).d === 'yes' && ((F().todo || {}).items || []).length === n0 + 1, 6000);
    const kept = ((F().todo || {}).items || []).find(x => x.hostPick && JSON.stringify(x.name) === JSON.stringify(item.name));
    ok(`${tag}: a yes puts the place in the draft (its name, kept by the host) and the swipe in the answers`, !!kept && ((Ans().swipes || {})[pid] || {}).d === 'yes', `${pid} ${JSON.stringify(kept || null).slice(0, 120)} ${JSON.stringify((Ans().swipes || {})[pid] || null)}`);
    ok(`${tag}: the kept place is in the step's list at once`, (await p.evaluate(() => document.querySelector('.edz').innerText)).match(new RegExp(Object.values(item.name || { x: '\u0000' }).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'))));
    // a no: in the answers as the builder keeps it, nothing written to the guide
    await p.waitForSelector('.fd-deck .sw-card', { timeout: 4000 }).catch(() => {});
    const pid2 = await p.$eval('.fd-deck .sw-card', e => e.dataset.pid).catch(() => ''), item2 = await cardItem(p) || {}, n1 = ((F().todo || {}).items || []).length;
    await p.click('.sw-btns [data-sw="no"]').catch(() => {}); await settle(p, 1500); await until(() => ((Ans().swipes || {})[pid2] || {}).d === 'no', 5000);
    ok(`${tag}: a no is kept in the answers and writes nothing to the draft`, !!pid2 && ((Ans().swipes || {})[pid2] || {}).d === 'no' && ((F().todo || {}).items || []).length === n1 && pid2 !== pid, `${pid2} ${n1}`);
    // 2. Your area: the distance cuts the deck at once, no request
    await p.click('.fd-area > summary'); await settle(p, 300);
    const r0 = reqs.length;
    await p.click('label.chip:has(input[data-radio="radius"][value="15 min"])'); await settle(p, 1200);
    const near = await deckLen(p), r15 = AREA_TODO.items.filter(it => it.km_from_house <= 15 || it === item || it === item2).length;   // a card decided stays in the deck whatever the distance (start.js researchCards)
    await p.click('label.chip:has(input[data-radio="radius"][value="1 hour"])'); await settle(p, 1200);
    const far = await deckLen(p);
    await until(() => ((D().site || {}).area || {}).radiusKm === 60 && Ans().radius === '1 hour', 4000);
    ok(`${tag}: Your area: 15 min leaves the ${r15} nearest or decided, 1 hour all ${AREA_TODO.items.length}, at once and with no request`, near === r15 && far === AREA_TODO.items.length && reqs.length === r0, `${near} / ${far}; ${reqs.slice(r0).join(', ')}`);
    ok(`${tag}: Your area: the distance in the answers and in the draft's reach`, Ans().radius === '1 hour' && ((D().site || {}).area || {}).radiusKm === 60, `${Ans().radius} ${JSON.stringify((D().site || {}).area)}`);
    const say0 = await textNow(p, '#fdAreaSay'), ints = await p.$$eval('input[data-multi="interests"]', els => els.map(e => e.value));
    if (ints.length) { const want = ints.find(x => !(Ans().interests || []).includes(x)); if (want) { await p.click(`label:has(input[data-multi="interests"][value="${want}"])`); await settle(p, 1200);
      await until(() => (Ans().interests || []).includes(want), 4000);
      ok(`${tag}: Your area: an interest ticked is in the answers and in the line that sums the area up, no request`, (Ans().interests || []).includes(want) && (await textNow(p, '#fdAreaSay')) !== say0 && (await textNow(p, '#fdAreaSay')).length > say0.length && reqs.length === r0, `${JSON.stringify(Ans().interests)} | ${say0} -> ${await textNow(p, '#fdAreaSay')}`); } }
    ok(`${tag}: no new search for the whole deck and Your area (only the research's look)`, reqs.slice(before).every(x => /places\?open=/.test(x)), reqs.slice(before).join(', '));
    const ca = await fdClear(p, '.fd-area'); ok(`${tag}: Your area, open: nothing overlapping or cut`, !ca, ca);
    await pic('3-your-area', '.fd-area');
    // 3. the ready-made tips in the House guide
    await go(p, '#howto'); await settle(p, 600);
    const tip = await p.$eval('.how-tips [data-howtip]', e => ({ id: e.dataset.howtip, text: e.closest('label').textContent.trim() })).catch(() => null);
    const tipIn = () => { const t = tip && JSON.parse(JSON.stringify(rows[row.id].draft || {})); return !!t && ((((t.content || {}).files || {}).message || {}).blocks || []).some(b => (b.items || []).some(x => x && Object.values(x).some(s => String(s).trim() === tip.text))); };
    if (tip) { await p.click(`.how-tips label:has([data-howtip="${tip.id}"])`); await settle(p, 1500); await until(() => (Ans().howTips || []).includes(tip.id) && tipIn(), 5000); }
    ok(`${tag}: a ticked ready-made tip is in the draft's House guide and in answers.howTips`, !!tip && (Ans().howTips || []).includes(tip.id) && tipIn(), JSON.stringify(tip));
    if (tip) { await p.click(`.how-tips label:has([data-howtip="${tip.id}"])`); await settle(p, 1500); await until(() => !(Ans().howTips || []).includes(tip.id) && !tipIn(), 5000);
      ok(`${tag}: untick it and it leaves both`, !(Ans().howTips || []).includes(tip.id) && !tipIn());
      await p.click(`.how-tips label:has([data-howtip="${tip.id}"])`); await settle(p, 1500); }
    const ct = await fdClear(p, '.how-tips'); ok(`${tag}: the ready-made tips: nothing overlapping or cut`, !ct, ct);
    await pic('4-tips', '.how-tips');
    // 4. arrival and local tips when the listing gave none
    const has = await p.evaluate(() => [!!document.getElementById('fd_arrival'), !!document.getElementById('fd_localTips')]);
    ok(`${tag}: the House guide asks for arrival and local tips (the listing gave none)`, has[0] && has[1], JSON.stringify(has));
    const ck = await fdClear(p, '.fd-known'); ok(`${tag}: arrival and local tips: nothing overlapping or cut`, !ck, ck);
    await pic('5-arrival', '.fd-known');
    await p.fill('#fd_arrival', 'Park in front of the gate.\nThe key is in the box.'); await p.fill('#fd_localTips', 'Bread at the corner bakery.'); await settle(p, 1600);
    await until(() => Ans().arrival === 'Park in front of the gate.\nThe key is in the box.' && ((F().message || {}).blocks || [])[0] && F().message.blocks[0].id === 'arrival', 5000);
    const bl = (F().message || {}).blocks || [], ai = bl.findIndex(b => b.id === 'arrival'), ti = bl.findIndex(b => b.id === 'tips'), ri = bl.findIndex(b => b.id === 'rules');
    ok(`${tag}: arrival typed: Getting here first in the draft's House guide, one line a line, and in answers.arrival`, ai === 0 && (bl[0].items || []).length === 2 && (bl[0].items[0] || {})[lang] === 'Park in front of the gate.' && Ans().arrival === 'Park in front of the gate.\nThe key is in the box.', JSON.stringify(bl[0]).slice(0, 200));
    ok(`${tag}: local tips typed: their own part before the rules in the draft, and in answers.localTips`, ti > 0 && (ri < 0 || ti < ri) && Ans().localTips === 'Bread at the corner bakery.', `${ti} ${ri} ${JSON.stringify(Ans().localTips)}`);
    // 5. reviews on the house page
    await go(p, '#housepage'); await settle(p, 600);
    const r1 = await p.$eval('[data-fdrev]', e => e.getAttribute('aria-checked')).catch(() => null);
    await p.click('[data-fdrev]'); await settle(p, 1500); await until(() => (Ans().modules || {}).reviews === !(r1 === 'true') && ((D().site || {}).modules || {}).reviews === !(r1 === 'true'), 5000);
    const off = r1 === 'true';
    ok(`${tag}: reviews switched ${off ? 'off' : 'on'}: in the answers' sections and the draft's`, (Ans().modules || {}).reviews === !off && ((D().site || {}).modules || {}).reviews === !off && (off ? !F().reviews : (F().reviews || {}).mode === 'live'), `${r1} ${JSON.stringify((Ans().modules || {}).reviews)} ${JSON.stringify(F().reviews || null).slice(0, 80)}`);
    await p.click('[data-fdrev]'); await settle(p, 1500); await until(() => (Ans().modules || {}).reviews === off, 5000);
    const rv = F().reviews || {};
    ok(`${tag}: reviews ${off ? 'on' : 'off'} again: ${off ? 'the reviews file as the build writes it (live, the listing\'s rating and link, no quotes)' : 'gone'}`, (Ans().modules || {}).reviews === off && (!off || (rv.mode === 'live' && rv.rating === 4.9 && Array.isArray(rv.quotes) && !rv.quotes.length && !!rv.url)), JSON.stringify(rv).slice(0, 200));
    const cr = await fdClear(p, '.fd-rev'); ok(`${tag}: reviews: nothing overlapping or cut`, !cr, cr);
    await pic('6-reviews', '.fd-rev');
    // 6. the town and the region in Name and languages
    await go(p, '#guide'); await settle(p, 600);
    const t0 = await p.evaluate(() => [document.getElementById('fd_town').value, document.getElementById('fd_region').value]).catch(() => []);
    ok(`${tag}: Name and languages shows the town and the region from the listing`, t0[0] === A0.town && t0[1] === A0.region, JSON.stringify(t0));
    await p.fill('#fd_town', 'Querol'); await settle(p, 1600); await until(() => ((D().i18n || {})[lang] || {}).brandSub === `Querol, ${A0.region}` && Ans().town === 'Querol', 5000);
    ok(`${tag}: a town typed: in the answers and under the guide's name in the draft (town, region), the listing's mark gone from it`, !(await p.$('label[for="fd_town"] .frm')) && Ans().town === 'Querol' && ((D().i18n || {})[lang] || {}).brandSub === `Querol, ${A0.region}`, `${Ans().town} | ${JSON.stringify((D().i18n || {})[lang] && D().i18n[lang].brandSub)}`);
    const cg = await fdClear(p, '.edz .grid'); ok(`${tag}: Name and languages with the town: nothing overlapping or cut`, !cg, cg);
    await pic('7-town', '#fd_town');
    ok(`${tag}: the guide stays a draft, nothing built or queued`, row.status === 'draft' && !calls.some(x => x.startsWith('status')) && calls.filter(x => x.startsWith('job ')).every(x => x === 'job research' || x === 'job first-draft'), calls.filter(x => x !== 'look' && x !== 'research look').join(', '));
    await everyPage(p, tag);
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // ---- The switch off: an editor with a research job shows none of the six ----
  { const G = { ...E, answers: { ...E.answers, _researchJob: JOB_ID } }, { ctx, p, errors } = await open(browser, G, 1280, 860);
    const seen = [];
    for (const h of ['#todo', '#howto', '#housepage', '#guide']) { await p.goto('http://editor.test/' + h); await p.waitForSelector('.mhead h1', { timeout: 15000 }).catch(() => {}); await settle(p, 600);
      seen.push(...await p.evaluate(h => ['.fd-deck', '.fd-area', '.fd-known', '.fd-rev', '#fd_town', '.how-tips'].filter(s => document.querySelector(s)).map(s => h + ' ' + s), h)); }
    ok('first draft pieces, the switch off: the editor shows none of them (no deck, Your area, tips, arrival, reviews switch, town)', !seen.length, seen.join(', '));
    ok('first draft pieces, the switch off: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}

// ---- Finish my guide on a first draft (2 Dec 2026, editor.js cmFinish; the worker merges the draft, worker/guide-worker.mjs) ----
// The database here plays the worker by hand, as the contract says it: the row queued by the maker, generating, then either
// back to a draft with its draft untouched and the message, or built (a status of a build, the merged guide in every language
// ticked, no draft, the answers without _fd). Each run: the chips, a place with no name, a failure, Finish again, success.
const FD_FIN = env.FD_FINISH || join(SHOTS, 'fd-finish'), FD_FAIL_MSG = 'Your guide could not be finished just now. Your changes are kept.';
const FD_KEPT = { es: 'Tus cambios se conservan', fr: 'Vos modifications sont conservées', en: 'Your changes are kept' };
// The build screen: its title, bar, line and the line under them apart, no sideways scroll.
const buildClear = p => p.evaluate(() => {
  const els = [...document.querySelectorAll('#bstate h1, #bstate .cm-progw, #bstate .btick, #bstate .bclose, #bstate > p, #bstate .go-next, #bstate .bsteps li')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  const R = els.map(e => e.getBoundingClientRect()), hit = (a, b) => a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1;
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) if (!els[i].contains(els[j]) && !els[j].contains(els[i]) && hit(R[i], R[j])) return `overlap: ${els[i].className || els[i].tagName} / ${els[j].className || els[j].tagName}`;
  return !els.length ? 'nothing drawn' : document.documentElement.scrollWidth > innerWidth ? 'sideways scroll' : '';
});
async function gFdFinish() {
  mkdirSync(FD_FIN, { recursive: true });
  for (const [lang, w, h] of [['es', 1280, 860], ['es', 360, 780], ['fr', 1280, 860], ['fr', 360, 780]]) {
    const tag = `finish, ${lang}, ${w} px`, pic = async (n, sel) => { if (lang !== 'es') return;
      if (sel && w >= 900) { await p.$eval(sel, e => e.scrollIntoView({ block: 'center' })).catch(() => {}); await settle(p, 200); }
      await p.screenshot({ path: join(FD_FIN, `${n}-${w}.png`), fullPage: w < 900 }); };
    const { ctx, p, errors, rows, calls, patches } = await fdCtx(w, h, lang);
    await fdSave(p, '?firstdraft=1'); await p.waitForSelector('.mhead h1', { timeout: 20000 }).catch(() => {}); await settle(p, 900);
    const row = Object.values(rows)[0] || {}, D = () => ((row.draft || {}).content || row.content || {});   // no draft: nothing differs from the first draft
    ok(`${tag}: the editor is on the first draft, marked`, (await fdState(p)).fd && (row.answers || {})._fd === 1);
    // the chips: the draft's languages and the answers' the same
    const other = lang === 'es' ? 'en' : 'de';
    await go(p, '#guide'); await settle(p, 400);
    await p.click(`label.chip:has(input[data-clang="${other}"])`); await settle(p, 1800);
    await until(() => ((row.answers || {}).languages || []).includes(other) && ((D().site || {}).languages || []).includes(other), 5000);
    ok(`${tag}: a language ticked: in the draft and in the answers the build reads, the same list`, cmpSame((row.answers || {}).languages, (D().site || {}).languages) && ((row.answers || {}).languages || []).includes(other), `${JSON.stringify((row.answers || {}).languages)} / ${JSON.stringify((D().site || {}).languages)}`);
    await p.click(`label.chip:has(input[data-clang="${other}"])`); await settle(p, 1800);
    await until(() => !((row.answers || {}).languages || []).includes(other), 5000);
    ok(`${tag}: untick it and it leaves both`, cmpSame((row.answers || {}).languages, (D().site || {}).languages) && !((row.answers || {}).languages || []).includes(other), `${JSON.stringify((row.answers || {}).languages)} / ${JSON.stringify((D().site || {}).languages)}`);
    await p.click(`label.chip:has(input[data-clang="${other}"])`); await settle(p, 1800);
    await p.fill('[data-p="site/name"]', 'Casa acabada'); await settle(p, 1600);
    // a place with words but no name: Finish stops, today's message, the page names the step
    await go(p, '#restaurants'); await settle(p, 400);
    const ri = await p.$$eval('details.cmi[data-open^="files/restaurants/items/"]', ds => ds.filter(d => /^files\/restaurants\/items\/\d+$/.test(d.dataset.open)).length), RC = `details.cmi[data-open="files/restaurants/items/${ri}"]`;
    await p.click('[data-addit="files/restaurants/items"]'); await settle(p, 400);
    await p.fill(RC + ' textarea[data-p$="/description"]', 'Lovely terrace'); await settle(p, 1500);
    await go(p, '#publish'); await settle(p, 400);
    await p.click('#cmFinish'); await settle(p, 1200);
    const toast0 = await textNow(p, '#toast'), named = await p.$$eval('.col .sum a[href="#restaurants"]', as => as.length).catch(() => 0);
    ok(`${tag}: a place with words but no name stops Finish with Publish's message, and the page names its step; nothing queued`, !calls.some(x => x.startsWith('status')) && named === 1 && toast0.length > 10 && (await p.evaluate(() => location.hash)) === '#publish' && !(await p.$eval('#cmFinish', b => b.disabled).catch(() => true)), `${toast0} | ${named} | ${calls.filter(x => x.startsWith('status')).join(', ')}`);
    await go(p, '#restaurants'); await settle(p, 400);
    if (!(await p.$(RC + '[open]'))) { await p.click(RC + ' > summary').catch(() => {}); await settle(p, 300); }
    await p.fill(RC + ' input[data-p$="/name"]', 'Bar del Port'); await settle(p, 1500);
    await go(p, '#publish'); await settle(p, 600);
    const cf = await fdClear(p, '.cm-fin'); ok(`${tag}: the Finish area: nothing overlapping or cut`, !cf, cf);
    await p.waitForSelector('#toast', { state: 'hidden', timeout: 8000 }).catch(() => {});   // the stop's toast gone: the area as the host finds it
    await pic('1-finish', '.cm-fin');
    // Finish: one build queued, with the guide's web address and languages, after the draft and the answers are saved
    const n1 = patches.length;
    await p.click('#cmFinish'); await p.waitForSelector('#bstate .cm-progw', { timeout: 8000 }).catch(() => {}); await settle(p, 800);
    const q = patches.slice(n1), qi = q.findIndex(b => b.status === 'queued'), ans = q.slice(0, Math.max(0, qi)).reverse().find(b => b.answers);
    ok(`${tag}: Finish queues one build: the answers sent first with the guide's web address, its languages and the mark, then status queued`, calls.filter(x => x === 'status queued').length === 1 && qi >= 0 && !!ans && ans.answers.slug === row.slug && cmpSame(ans.answers.languages, (D().site || {}).languages) && ans.answers._fd === 1 && row.status === 'queued' && (D().site || {}).name === 'Casa acabada', `${calls.filter(x => x.startsWith('status')).join(', ')} ${JSON.stringify(ans && { slug: ans.answers.slug, langs: ans.answers.languages, fd: ans.answers._fd })} ${row.slug}`);
    ok(`${tag}: then today's build screen`, (await p.evaluate(() => location.hash)) === '#building' && !!(await p.$('#bstate .cm-progw')) && !!(await p.$('#bstate .bclose')));
    // nothing written while it builds, even when the page has something to save
    const nq = patches.length; Object.assign(row, { status: 'generating', message: 'Building the guide' });
    await p.evaluate(() => { const o = JSON.parse(localStorage.getItem('porta-onboarding-v1') || '{}'); window.dispatchEvent(new Event('pagehide')); return o; });   // the page saves what it holds (runtime.js pagehide: flush, then the account)
    await new Promise(r => setTimeout(r, 5500)); await settle(p, 600);
    ok(`${tag}: nothing is written to the row while it is queued or building (no answers, no draft)`, patches.length === nq, JSON.stringify(patches.slice(nq).map(b => Object.keys(b))));
    const bc = await buildClear(p); ok(`${tag}: the build screen: nothing overlapping, no sideways scroll`, !bc, bc);
    await pic('2-build');
    // a failure: back to a draft, its draft untouched; a calm line in the maker's language, one way back
    const d0 = JSON.stringify(row.draft); Object.assign(row, { status: 'draft', message: FD_FAIL_MSG });
    await p.waitForSelector('#bstate [data-fdback]', { timeout: 12000 }).catch(() => {}); await settle(p, 600);
    const f = await p.evaluate(() => ({ text: document.getElementById('bwrap').innerText, acts: document.querySelectorAll('#bwrap button, #bwrap a.btn, #bwrap a.go-next, #bfoot a, #bfoot button').length, bar: !!document.querySelector('#bstate .cm-progw') }));
    ok(`${tag}: a failure: the calm message in the maker's language, one button back, never the builder's "did not work"; the draft untouched`, f.text.includes(FD_KEPT[lang]) && f.acts === 1 && !f.bar && !/did not work|No ha funcionado|n’a pas fonctionné|failed/i.test(f.text) && JSON.stringify(row.draft) === d0, JSON.stringify(f).slice(0, 300));
    const fc = await buildClear(p); ok(`${tag}: the failure: nothing overlapping, no sideways scroll`, !fc, fc);
    await pic('4-failure');
    await p.click('#bstate [data-fdback]'); await p.waitForSelector('#cmFinish', { timeout: 8000 }).catch(() => {}); await settle(p, 600);
    ok(`${tag}: the button goes back to the Finish page, still a first draft, Finish ready again`, (await p.evaluate(() => location.hash)) === '#publish' && (await fdState(p)).fd && !(await p.$eval('#cmFinish', b => b.disabled).catch(() => true)));
    // Finish again, then built
    await p.click('#cmFinish'); await p.waitForSelector('#bstate .cm-progw', { timeout: 8000 }).catch(() => {}); await settle(p, 800);
    ok(`${tag}: Finish again queues the build again`, calls.filter(x => x === 'status queued').length === 2 && row.status === 'queued', calls.filter(x => x.startsWith('status')).join(', '));
    const langs = (D().site || {}).languages, built = JSON.parse(JSON.stringify(E.content)); built.site.languages = langs; built.site.name = 'Casa acabada';
    const done = { ...row.answers }; delete done._fd; const nb = patches.length;
    Object.assign(row, { status: 'ready', message: null, content: built, theme: JSON.parse(JSON.stringify(E.theme || {})), draft: null, answers: done, finished_at: new Date().toISOString() });
    await p.waitForSelector('#bstate a.go-next', { timeout: 15000 }).catch(() => {}); await settle(p, 1200);
    const s = await p.evaluate(() => ({ mark: (JSON.parse(localStorage.getItem('porta-onboarding-v1') || '{}').A || {})._fd, link: (document.querySelector('#bstate a.go-next') || { getAttribute: () => '' }).getAttribute('href'), h1: (document.querySelector('#bstate h1') || {}).textContent }));
    ok(`${tag}: built: the ready screen with Open my guide at its address; the mark gone on this device and in the row`, !s.mark && s.link === `/${row.slug}` && !('_fd' in row.answers), JSON.stringify(s));
    const rc = await buildClear(p); ok(`${tag}: the ready screen: nothing overlapping, no sideways scroll`, !rc, rc);
    await pic('3-ready');
    await go(p, '#guide'); await p.waitForSelector('.mhead h1', { timeout: 8000 }).catch(() => {}); await settle(p, 1500);
    const e = await p.evaluate(() => ({ on: !!document.getElementById('cmPill'), fdBits: [...document.querySelectorAll('#c_slug, .fd-area, .fd-deck, #cmFinish, .cm-fdl, #fd_town')].length, rail: (document.querySelector('.rail') || document.body).innerText }));
    ok(`${tag}: the editor opens on it as on any built guide: no first-draft piece, no "Not finished yet"`, e.on && !e.fdBits && !/Aún sin terminar|Pas encore terminé|Not finished yet/.test(e.rail) && !(await fdState(p)).fd, JSON.stringify(e).slice(0, 300));
    ok(`${tag}: after the build the answers are never sent again (the mark cannot come back)`, !patches.slice(nb).some(b => b.answers), JSON.stringify(patches.slice(nb).map(b => Object.keys(b))));
    ok(`${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // ---- The switch off: a built guide has no Finish, and its language chips write the draft only, as today ----
  { const { ctx, p, errors } = await open(browser, E, 1280, 860), sent = [];
    p.on('request', r => { if (r.method() === 'PATCH' && /\/rest\/v1\/guides/.test(r.url())) sent.push(r.postData() || ''); });
    await p.goto('http://editor.test/#publish'); await ready(p); await settle(p, 600);
    const pg = await p.evaluate(() => ({ fin: !!document.querySelector('#cmFinish, #cmFinTime, [data-cfinish]'), pub: !!document.querySelector('[data-cpublish]') || /Publish/.test(document.querySelector('.mhead h1').textContent) }));
    ok('finish, the switch off: a built guide\'s last page is Publish as today, no Finish', !pg.fin && pg.pub, JSON.stringify(pg));
    await go(p, '#guide'); await settle(p, 400);
    const chip = await p.$$eval('input[data-clang]:not(:disabled)', is => (is[is.length - 1] || { dataset: {} }).dataset.clang || '').catch(() => '');   // the last one, ticked or not: either way a change of languages
    if (chip) { await p.click(`label.chip:has(input[data-clang="${chip}"])`); await settle(p, 1800); }
    ok('finish, the switch off: a language ticked or unticked saves the draft only, never the answers', !!chip && sent.some(b => b.includes('"draft"')) && !sent.some(b => b.includes('"answers"')), `${chip} ${sent.map(b => b.slice(0, 40)).join(' | ')}`);
    ok('finish, the switch off: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
}

// ---- A guide's own address, hellohouse.guide/<slug> (2 Dec 2026; /g/<slug> before) ----
// The site as Netlify serves it (onboarding-site/netlify.toml, mirrored by a small server on this computer: a file that exists
// first, /g/<name> forwarded to /<name>, any other single segment the shared viewer, nothing else), with the real viewer
// (g-app/), the real service worker (g-sw.js, guide-path.js) and the real maker. 127.0.0.1, so the browser lets a service
// worker run. Its own browser, which can reach nothing but this computer (a request the checks do not answer, the service
// worker's own included, finds no host); the database's answers are the kept guide's, as everywhere here.
// ---- Google's own button in the sign-in sheet (6 Dec 2026; src/account.js, "Google's own button"). Google's script is
// faked here, never a real call; ?gsi=1 stands for hellohouse.guide, the one address Google's console allows. ----
async function gGoogleButton() {
  const { createHash } = await import('node:crypto');
  const UID = '00000000-0000-0000-0000-0000000090aa', SESSION = { access_token: 'tk', refresh_token: 'rt', expires_in: 3600, user: { id: UID, email: 'host@example.org', created_at: '2026-01-01T00:00:00Z' } };
  const GSI = `window.google = { accounts: { id: {
    initialize(c) { window.__gsi = { cfg: { client_id: c.client_id, nonce: c.nonce, ux_mode: c.ux_mode }, cb: c.callback }; },
    renderButton(el, o) { window.__gsi.opt = { width: o.width, locale: o.locale, text: o.text };
      el.innerHTML = '<div class="fake-gsi" role="button" tabindex="0" translate="no" style="box-sizing:border-box;height:40px;width:' + o.width + 'px;border:1px solid #747775;border-radius:20px;font:500 14px sans-serif;display:flex;align-items:center;justify-content:center;background:#fff;color:#1f1f1f">Google</div><div class="fake-gsi-2" style="height:44px;width:' + o.width + 'px"></div>';   // Google draws its real button under the plain one for a moment
      el.firstChild.onclick = () => window.__gsi.cb({ credential: 'fake.id.token' }); } } } };`;
  // The test address is plain http, where a browser gives a page no crypto.subtle (hellohouse.guide is https): the hash
  // is made here for it.
  const SUBTLE = () => { if (crypto.subtle) return; Object.defineProperty(crypto, 'subtle', { configurable: true, value: { digest: async (_, buf) => Uint8Array.from(await window.__sha256([...new Uint8Array(buf)])).buffer } }); };
  const subtle = ctx => ctx.exposeFunction('__sha256', bytes => [...createHash('sha256').update(Buffer.from(bytes)).digest()]);
  const fakeGoogle = (route, script) => script === 'ok' ? route.fulfill({ status: 200, contentType: 'text/javascript', body: GSI }) : route.abort();
  const idToken = u => u.origin === SB && u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'id_token';
  const open = async (w, h, { script = 'ok', token = 'ok', lang } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } }), seen = { authorize: [], token: [], google: 0 };
    if (lang) await ctx.addInitScript(l => { try { localStorage.setItem('porta-lang-v1', l); } catch (e) {} }, lang);
    await subtle(ctx); await ctx.addInitScript(SUBTLE);
    await ctx.route('**/*', route => { const req = route.request(), u = new URL(req.url());
      if (u.host === 'accounts.google.com') { seen.google++; return fakeGoogle(route, script); }
      if (u.host === 'editor.test' && (atGuide(u.pathname) || atSample(u.pathname))) return fakeGuide(route);
      if (u.host === 'editor.test' && u.pathname.startsWith('/g-app/sample/')) return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
      if (u.host === 'editor.test') return u.pathname.startsWith('/api/') ? json(route, { ok: false }) : route.fulfill({ status: 200, contentType: 'text/html', body: HTML });
      if (u.origin !== SB) return route.continue();
      if (u.pathname === '/auth/v1/settings') return json(route, { external: { google: true, email: true } });
      if (u.pathname === '/auth/v1/authorize') { seen.authorize.push(u.toString()); return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Google</p>' }); }
      if (idToken(u)) { seen.token.push(JSON.parse(req.postData() || '{}')); return token === 'ok' ? json(route, SESSION) : route.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"invalid request","error_description":"Bad ID token"}' }); }
      if (u.pathname.startsWith('/auth/v1/user')) return json(route, SESSION.user);
      return json(route, u.pathname.startsWith('/auth/') ? {} : []); });
    const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto('http://editor.test/?gsi=1'); await p.waitForSelector('#acct .ac-card', { timeout: 15000 }).catch(() => {}); await settle(p, 300);
    return { ctx, p, errors, seen };
  };
  // What the sheet holds where Google's button goes: the box, Google's button in it, ours, the veil, the card's height.
  const look = p => p.evaluate(() => { const R = e => { if (!e || getComputedStyle(e).display === 'none' || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
    const g = window.__gsi || {}, card = document.querySelector('#acct .ac-card:has(#acGoogle)');
    const next = document.querySelector('#acMail:not([hidden]), #acct .or');
    return { cfg: g.cfg || null, opt: g.opt || null, box: R(document.getElementById('acGsi')), fake: R(document.querySelector('#acGsi .fake-gsi')), ours: R(document.getElementById('acGoogle')), veil: R(document.getElementById('acGsiVeil')),
      card: card ? card.getBoundingClientRect().height : 0, next: R(next), wide: document.documentElement.scrollWidth > innerWidth, search: location.search }; });
  const inside = (a, b) => !!a && !!b && a.l >= b.l - 0.5 && a.r <= b.r + 0.5 && a.t >= b.t - 0.5 && a.b <= b.b + 0.5;
  const kept = {};
  for (const [w, h, tag] of [[360, 780, '360 px'], [1280, 860, 'desktop']]) for (const lang of ['en', 'fr']) {
    const { ctx, p, errors, seen } = await open(w, h, { lang }), t = `${tag}, ${lang}`;
    ok(`Google's button, ${t}: the first page asks Google for nothing (no account asked yet)`, seen.google === 0 && !(await p.$('#acGsi')));
    await p.click('#acct [data-m="login"]:visible'); await p.waitForSelector('#acGsi .fake-gsi', { timeout: 6000 }).catch(() => {}); await settle(p, 200);
    const st = await look(p); kept[t] = st;
    ok(`Google's button, ${t}: Log in shows Google's own button in its box, ours hidden, no veil (no tick is asked to log in)`, !!st.fake && inside(st.fake, st.box) && !st.ours && !st.veil, JSON.stringify({ fake: st.fake, box: st.box, ours: st.ours, veil: st.veil, search: st.search }));
    ok(`Google's button, ${t}: Google is given our client, the hash of a number used once, the maker's language and a width that fits (400 px at most)`,
      !!st.cfg && /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(st.cfg.client_id) && /^[0-9a-f]{64}$/.test(st.cfg.nonce || '') && st.cfg.ux_mode === 'popup' && !!st.opt && st.opt.locale === lang && st.opt.width <= 400 && st.opt.width <= st.box.w + 0.5 && st.opt.text === 'continue_with', JSON.stringify({ cfg: st.cfg, opt: st.opt }));
    ok(`Google's button, ${t}: the box is as tall as our button (52 px) even while Google draws two buttons one under the other, clear of the line under it, the page no wider than the screen`, !!st.box && Math.abs(st.box.h - 52) < 1 && !!st.next && st.next.t >= st.box.b - 0.5 && !st.wide, JSON.stringify({ box: st.box, next: st.next, wide: st.wide }));
    if (lang === 'en' || w === 360) await p.screenshot({ path: join(SHOTS, `google-button-login-${lang}-${w}.png`) });
    await p.click('#acGsi .fake-gsi'); await p.waitForFunction(() => !document.getElementById('acGsi'), null, { timeout: 6000 }).catch(() => {}); await settle(p, 400);
    const sent = seen.token[0] || {};
    ok(`Google's button, ${t}: a press signs in on this page: Google's token and the number itself go to our database, no trip to its address`,
      seen.token.length === 1 && sent.provider === 'google' && sent.id_token === 'fake.id.token' && !!sent.nonce && createHash('sha256').update(sent.nonce).digest('hex') === st.cfg.nonce && !seen.authorize.length && !(await p.$('#acGsi')) && !!(await p.$('.logoutTop')),
      JSON.stringify({ token: seen.token.length, authorize: seen.authorize.length, logout: !!(await p.$('.logoutTop')) }));
    ok(`Google's button, ${t}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // Google's script does not come (blocked, offline): our button, where Google's would have been, and its own way.
  for (const [w, h, tag] of [[360, 780, '360 px'], [1280, 860, 'desktop']]) {
    const { ctx, p, errors, seen } = await open(w, h, { script: 'blocked', lang: 'en' }), was = kept[`${tag}, en`] || {};
    await p.click('#acct [data-m="login"]:visible'); await p.waitForSelector('#acGoogle:visible', { timeout: 8000 }).catch(() => {}); await settle(p, 200);
    const st = await look(p);
    ok(`Google's button, ${tag}: Google's script not there, our button takes its place: the same top, the same card height, nothing moved`, !!st.ours && !st.box && !!was.box && Math.abs(st.ours.t - was.box.t) < 1 && Math.abs(st.ours.h - was.box.h) < 1 && Math.abs(st.card - was.card) < 1, JSON.stringify({ ours: st.ours, box: was.box, card: [st.card, was.card] }));
    await p.click('#acGoogle'); await settle(p, 800);
    const to = seen.authorize[0] ? new URL(seen.authorize[0]) : null;
    ok(`Google's button, ${tag}: our button goes its own way (our database's sign-in, back to this site)`, !!to && to.searchParams.get('provider') === 'google' && to.searchParams.get('redirect_to') === 'http://editor.test/' && !seen.token.length, seen.authorize[0] || 'no call');
    ok(`Google's button, ${tag}, script not there: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // Our database refuses Google's token: the host is not left there, our button's way at once.
  { const { ctx, p, errors, seen } = await open(360, 780, { token: 'refuse', lang: 'en' });
    await p.click('#acct [data-m="login"]:visible'); await p.waitForSelector('#acGsi .fake-gsi', { timeout: 6000 }).catch(() => {}); await settle(p, 200);
    await p.click('#acGsi .fake-gsi'); await settle(p, 1000);
    ok('Google\'s button: the token refused by our database, the host goes on by our button\'s way at once', seen.token.length === 1 && seen.authorize.length === 1 && new URL(seen.authorize[0]).searchParams.get('provider') === 'google', JSON.stringify({ token: seen.token.length, authorize: seen.authorize }));
    ok('Google\'s button, token refused: no page errors', !errors.length, errors.join(' | '));
    await ctx.close(); }
  // Signing up ("Save your guide"): the consent tick first. Without it a veil over Google's button takes the press.
  for (const [w, h, tag] of [[360, 780, '360 px'], [1280, 860, 'desktop']]) {
    const { ctx, p, errors } = await visitor(w, h), tok = [];
    await ctx.route(u => u.host === 'accounts.google.com', route => fakeGoogle(route, 'ok'));
    await ctx.route(idToken, route => { tok.push(JSON.parse(route.request().postData() || '{}')); return json(route, SESSION); });
    await subtle(ctx); await p.evaluate(SUBTLE);
    await p.evaluate(() => history.replaceState(history.state, '', '?gsi=1' + location.hash));
    await p.click('#yoursTx button[data-acctnow]'); await p.waitForSelector('#acct.only #acGsi .fake-gsi', { timeout: 6000 }).catch(() => {}); await settle(p, 300);
    const st = await look(p);
    ok(`Google's button, sign up, ${tag}: Google's own button under the tick, the veil over all of it while the tick is missing, ours hidden`, !!st.fake && !!st.veil && inside(st.fake, st.veil) && !st.ours && !(await p.isChecked('#acConsent')), JSON.stringify({ fake: st.fake, veil: st.veil, ours: st.ours, search: st.search }));
    await p.screenshot({ path: join(SHOTS, `google-button-signup-${w}.png`) });
    await p.mouse.click((st.fake.l + st.fake.r) / 2, (st.fake.t + st.fake.b) / 2); await settle(p, 300);
    ok(`Google's button, sign up, ${tag}: a press without the tick says so under the tick, nothing is sent`, /Tick this box/.test(await p.textContent('#acTick').catch(() => '')) && !tok.length, await p.textContent('#acTick').catch(() => ''));
    await p.check('#acConsent'); await settle(p, 150);
    const st2 = await look(p);
    ok(`Google's button, sign up, ${tag}: the tick takes the veil away, nothing moves`, !st2.veil && !!st2.fake && Math.abs(st2.fake.t - st.fake.t) < 1, JSON.stringify({ veil: st2.veil, top: [st.fake.t, st2.fake && st2.fake.t] }));
    await p.mouse.click((st2.fake.l + st2.fake.r) / 2, (st2.fake.t + st2.fake.b) / 2); await p.waitForFunction(() => !document.querySelector('#acct.only'), null, { timeout: 8000 }).catch(() => {}); await settle(p, 400);
    ok(`Google's button, sign up, ${tag}: then a press signs in on this page and the sheet is gone`, tok.length === 1 && tok[0].provider === 'google' && !(await p.$('#acct.only #acGsi')), JSON.stringify({ sent: tok.length }));
    ok(`Google's button, sign up, ${tag}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // Anywhere but hellohouse.guide (a test copy, a preview): our button, Google's script never asked for.
  { const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } }); let google = 0;
    await ctx.route('**/*', route => { const u = new URL(route.request().url());
      if (u.host === 'accounts.google.com') { google++; return route.abort(); }
      if (u.host === 'editor.test' && (atGuide(u.pathname) || atSample(u.pathname))) return fakeGuide(route);
      if (u.host === 'editor.test') return route.fulfill({ status: 200, contentType: 'text/html', body: HTML });
      if (u.origin !== SB) return route.continue();
      if (u.pathname === '/auth/v1/settings') return json(route, { external: { google: true, email: true } });
      return json(route, u.pathname.startsWith('/auth/') ? {} : []); });
    const p = await ctx.newPage(); await p.goto('http://editor.test/'); await p.waitForSelector('#acct .ac-card', { timeout: 15000 }).catch(() => {}); await settle(p, 300);
    await p.click('#acct [data-m="login"]:visible'); await settle(p, 500);
    ok('Google\'s button: on another address than hellohouse.guide, our button and no call to Google', !!(await p.$('#acGoogle:visible')) && !(await p.$('#acGsi')) && google === 0, 'calls to Google: ' + google);
    await ctx.close(); }
}
async function gGuideAddress() {
  const { createServer } = await import('node:http');
  const SITE = join(ROOT, 'onboarding-site'), TYPE = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.txt': 'text/plain', '.png': 'image/png', '.svg': 'image/svg+xml' };
  const VIEWER = readFileSync(join(SITE, 'g-app/viewer.html'), 'utf8').replace('__GOOGLE_MAPS_BROWSER_KEY__', '');
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x'), send = (code, type, body, h = {}) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-cache', ...h }); res.end(body); };
    let path = ''; try { path = decodeURIComponent(u.pathname); } catch (e) { return send(400, 'text/plain', ''); }
    if (path.includes('..')) return send(404, 'text/plain', '');
    let f = join(SITE, path); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (f === join(SITE, 'index.html')) return send(200, 'text/html', HTML);
    if (existsSync(f) && statSync(f).isFile()) return send(200, TYPE[(f.match(/\.\w+$/) || [''])[0]] || 'application/octet-stream', f.endsWith('viewer.html') ? VIEWER : readFileSync(f));
    const old = u.pathname.match(/^\/g\/([^/]+)/); if (old) return send(301, 'text/plain', '', { location: '/' + old[1] + u.search });
    if (/^\/[^/]+\/?$/.test(u.pathname)) return send(200, 'text/html', VIEWER);
    send(404, 'text/plain', 'Not found');
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const O = `http://127.0.0.1:${srv.address().port}`;
  const own = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] });
  const wire = async c => { await c.route(u => u.origin === SB, route => { const u = new URL(route.request().url());
    if (u.pathname === '/rest/v1/rpc/get_published_guide') return json(route, JSON.parse(route.request().postData() || '{}').p_slug === E.slug ? { content: E.content, theme: E.theme } : null);
    if (u.pathname.startsWith('/storage/')) return route.fulfill({ status: 200, contentType: 'image/png', body: PNG4 });
    if (u.pathname === '/auth/v1/settings') return json(route, { external: { google: false, email: true } });
    return json(route, []); });
    await c.route(u => u.hostname === 'cdn.jsdelivr.net', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' })); };
  const ctx = await own.newContext({ viewport: { width: 360, height: 780 } }); await wire(ctx);
  const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
  const drawn = q => q.waitForSelector('#view a[href^="#s/"]', { timeout: 15000 }).then(() => true).catch(() => false);
  const said = q => q.evaluate(() => (document.querySelector('#view h2') || {}).textContent || '').catch(() => '');
  try {
    await p.goto(O + '/' + E.slug); const home = await drawn(p);
    ok(`guide address: ${E.slug} opens at /${E.slug}, the shared viewer drawing it`, home && new URL(p.url()).pathname === '/' + E.slug, p.url());
    // Its worker: one, its scope the guide's own address; the copies asked for a moment later (the viewer's keep, 2.5 s).
    let scopes = []; for (let i = 0; i < 40 && !scopes.length; i++) { await p.waitForTimeout(200); scopes = await p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).filter(r => r.active).map(r => r.scope)); }
    ok('guide address: the service worker is registered for this guide only (scope /<slug>, never /)', scopes.length === 1 && scopes[0] === `${O}/${E.slug}`, scopes.join(', '));
    const man = await p.evaluate(async () => { const l = document.querySelector('link[rel="manifest"]'); return l ? await (await fetch(l.href)).json() : null; });
    ok('guide address: the install manifest starts at the guide\'s address and keeps to it', !!man && man.start_url === `${O}/${E.slug}` && man.scope === `${O}/${E.slug}`, JSON.stringify(man && { s: man.start_url, sc: man.scope }));
    await p.waitForTimeout(3500);
    const again = await p.reload(); await drawn(p);
    ok('guide address: the guide\'s page, opened again, is answered by its worker', !!again && again.fromServiceWorker(), again ? again.url() : 'no response');
    // The maker, in the same browser that now holds the guide's worker: not in its scope, nothing of it goes through it.
    for (const path of ['/', '/index.html', '/?preview', '/privacy/', '/?step=look#look']) {
      const m = await ctx.newPage(), through = []; m.on('response', r => { if (r.fromServiceWorker()) through.push(r.url()); });
      await m.goto(O + path); await m.waitForTimeout(1200);
      const ctl = await m.evaluate(async () => ({ controller: !!navigator.serviceWorker.controller, reg: !!(await navigator.serviceWorker.getRegistration(location.href)) }));
      ok(`guide address: ${path} is untouched by the guide's worker (no controller, no registration, no request through it)`, !ctl.controller && !ctl.reg && !through.length, JSON.stringify({ ...ctl, through: through.slice(0, 3) }));
      await m.close();
    }
    { const m = await ctx.newPage(); await m.goto(O + '/'); await m.waitForSelector('#acUrl, .mhead h1', { timeout: 15000 }).catch(() => {});
      ok('guide address: the maker still opens at /', !!(await m.$('#acUrl, .mhead h1')) && !(await m.$('#view a[href^="#s/"]')), await m.title()); await m.close(); }
    // The old address forwards, question and all; the viewer opens the guide there.
    { const m = await ctx.newPage(); await m.goto(O + `/g/${E.slug}?lang=fr`); const d = await drawn(m);
      ok('guide address: the old /g/<slug>?lang=fr arrives at /<slug>?lang=fr with the guide', d && new URL(m.url()).pathname === '/' + E.slug && new URL(m.url()).search === '?lang=fr', m.url()); await m.close(); }
    // Names that are no guide: the viewer's own page, never the maker (its old preview at /<name> is gone).
    for (const [path, want] of [['/login?lang=en', /not live yet/], ['/my-house?lang=en', /not live yet/], ['/robots.txt', /Guide not found/], ['/ab', /Guide not found/]]) {
      const m = await ctx.newPage(); await m.goto(O + path); await m.waitForFunction(() => /\S/.test((document.querySelector('#notLive h1, #view h2') || {}).textContent || ''), null, { timeout: 10000 }).catch(() => {});
      const t = await m.evaluate(() => (document.querySelector('#notLive h1, #view h2') || {}).textContent || '').catch(() => ''), maker = !!(await m.$('#acUrl, .mhead, .pv-shell'));
      ok(`guide address: ${path} is the viewer's "${String(want).slice(1, -1)}", not the maker nor its old preview`, want.test(t) && !maker, t || '(nothing)'); await m.close();
    }
    // The page of a guide that is not live (engine/src/not-live.js, 6 Dec 2026): the product's look, the owner's way in, the
    // sample guide in a phone, one button to make a guide; in the guides' six languages, nothing broken or overlapping.
    for (const [w, h] of [[360, 780], [1280, 860]]) for (const lang of ['en', 'de', 'fr', 'es', 'ca', 'nl']) {
      const c2 = await own.newContext({ viewport: { width: w, height: h } }); await wire(c2);
      const m = await c2.newPage(), errs = []; m.on('pageerror', e => errs.push(e.message));
      await m.goto(O + `/my-house?lang=${lang}`); await m.waitForSelector('#notLive h1', { timeout: 10000 }).catch(() => {}); await m.evaluate(() => document.fonts.ready); await m.waitForTimeout(600);
      const st = await m.evaluate(() => { const root = document.getElementById('notLive'); if (!root) return null;
        const vis = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
        const parts = [...root.querySelectorAll('.nl-brand, .nl-tag, h1, .nl-lead, .nl-mine, .nl-show h2, .nl-phone, .nl-note, .nl-make p, .nl-make .nl-btn')].filter(vis), r = parts.map(e => e.getBoundingClientRect()), bad = [];
        for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (Math.min(r[i].right, r[j].right) - Math.max(r[i].left, r[j].left) > 1 && Math.min(r[i].bottom, r[j].bottom) - Math.max(r[i].top, r[j].top) > 1) bad.push(parts[i].className + ' / ' + parts[j].className);
        // a word wider than its line, or broken with a hyphen the text does not have
        for (const e of root.querySelectorAll('h1, h2, p, b, a, span')) { if (!vis(e) || e.children.length) continue; if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') bad.push('too wide: ' + e.textContent.slice(0, 24)); if (getComputedStyle(e).hyphens === 'auto') bad.push('hyphens on: ' + e.textContent.slice(0, 24)); }
        const mine = root.querySelector('.nl-mine a'), make = root.querySelector('.nl-make a'), fr = root.querySelector('iframe'), brand = root.querySelector('.nl-brand');
        return { bad, wide: root.scrollWidth > innerWidth + 1, h1: root.querySelector('h1').textContent, serif: /Gloock/.test(getComputedStyle(root.querySelector('h1')).fontFamily),
          mine: mine && mine.getAttribute('href'), mineH: mine && mine.getBoundingClientRect().height, make: make && make.getAttribute('href'), frame: fr && fr.getAttribute('src'), brand: brand && brand.getAttribute('href'),
          lang: document.documentElement.lang, frameW: fr && fr.offsetWidth, fits: fr && Math.abs(fr.getBoundingClientRect().width - root.querySelector('.nl-scr').clientWidth) < 1.5 && Math.abs(fr.getBoundingClientRect().height - root.querySelector('.nl-scr').clientHeight) < 1.5 }; });
      ok(`not live, ${lang}, ${w} px: the product's page in ${lang}, its title in the serif, nothing overlaps, no word too wide or broken, the page no wider than the screen`, !!st && st.lang === lang && st.serif && !st.bad.length && !st.wide && st.h1.length > 8, JSON.stringify(st && { bad: st.bad, wide: st.wide, h1: st.h1, lang: st.lang }));
      ok(`not live, ${lang}, ${w} px: the owner's way in opens Log in on the maker (/?login), a button of 52 px; the sample guide in the phone in ${lang}, drawn 390 px wide and scaled to the frame; one button to make a guide; the logo goes home`, !!st && st.mine === '/?login' && st.mineH >= 52 && st.frame === `/sample?embed&lang=${lang}` && st.frameW === 390 && st.fits && st.make === '/' && st.brand === '/', JSON.stringify(st && { mine: st.mine, mineH: st.mineH, frame: st.frame, frameW: st.frameW, fits: st.fits, make: st.make }));
      if (w === 360 || lang === 'en') await m.screenshot({ path: join(SHOTS, `not-live-${lang}-${w}.png`), fullPage: true });
      if (lang === 'en') { const f = m.frames().find(x => /\/sample\?embed/.test(x.url())); const shown = f ? await f.waitForSelector('#view a[href^="#s/"], #view .tile, #view a', { timeout: 15000 }).then(() => true).catch(() => false) : false;
        ok(`not live, ${w} px: the phone holds the sample guide, drawn`, shown, f ? f.url() : 'no frame');
        ok(`not live, ${w} px: no page errors`, !errs.length, errs.join(' | ')); }
      await c2.close();
    }
    // The sample does not come (its file refused): the phone goes, the words and both buttons stay, nothing empty.
    { const c2 = await own.newContext({ viewport: { width: 360, height: 780 } }); await wire(c2); await c2.route(u => /\/g-app\/sample\/guide\.json$/.test(u.pathname), r => r.fulfill({ status: 500, body: '' }));
      const m = await c2.newPage(); await m.goto(O + '/my-house?lang=en'); await m.waitForSelector('#notLive .nl-card.plain', { timeout: 12000 }).catch(() => {});
      const st = await m.evaluate(() => { const r = document.getElementById('notLive'); return r && { plain: !!r.querySelector('.nl-card.plain'), phone: !!(r.querySelector('.nl-phone') || {}).offsetHeight, frame: !!r.querySelector('iframe'), h1: !!r.querySelector('h1').offsetHeight, btns: [...r.querySelectorAll('.nl-btn')].filter(b => b.offsetHeight).length }; });
      ok('not live: when the sample does not come the phone goes and the page stays whole (title, Log in, Make my guide)', !!st && st.plain && !st.phone && !st.frame && st.h1 && st.btns === 2, JSON.stringify(st)); await c2.close(); }
    // The maker opened with ?login (the owner's way in from that page): Log in at once, not the first page.
    { const m = await ctx.newPage(); await m.goto(O + '/?login&lang=en'); await m.waitForSelector('#acct #acEmail, #acUrl', { timeout: 15000 }).catch(() => {}); await m.waitForTimeout(400);
      ok('not live: /?login opens the maker on Log in (the email and password, no listing link asked)', !!(await m.$('#acct #acEmail')) && !(await m.$('#acct #acUrl')) && /Welcome back/.test(await m.textContent('#acct').catch(() => '')), (await m.textContent('#acct h1, #acct h2').catch(() => '')) || '(nothing)'); await m.close(); }
    // A phone that holds the worker of before (scope /g/): it updates to this one, which takes itself off; the guide's stays.
    { const m = await ctx.newPage(); await m.goto(O + '/privacy/');
      const reg = await m.evaluate(() => navigator.serviceWorker.register('/g-sw.js', { scope: '/g/' }).then(r => r.scope, e => 'error ' + e)); await m.waitForTimeout(2000);
      const sc = await m.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(r => r.scope));
      ok('guide address: a worker with the old scope /g/ takes itself off; the guide\'s own stays', reg === `${O}/g/` && !sc.some(x => x.endsWith('/g/')) && sc.includes(`${O}/${E.slug}`), `${reg}; now ${sc.join(', ')}`); await m.close(); }
    { const r = await p.request.get(O + '/a/b'); ok('guide address: two segments that are no file: not found (no catch-all to the maker)', r.status() === 404, String(r.status())); }
    // Offline: the guide opens from its worker and the copy kept on the phone.
    await ctx.setOffline(true); await p.reload().catch(() => {}); const off = await drawn(p);
    ok('guide address: offline, the guide still opens at /<slug>', off && new URL(p.url()).pathname === '/' + E.slug, await said(p));
    await ctx.setOffline(false);
    ok('guide address: no page errors', !errors.length, errors.join(' | '));
  } finally { await ctx.close(); await own.close(); srv.close(); }
}

if (CHILD) {
  // One group, in a process of its own: its results go to the runner as they come; an error in it is a FAIL, never a silent end.
  const fn = groupList()[CHILD], t0 = Date.now();
  await launch();
  try { await fn(); } catch (e) { ok(`${CHILD}: the group ran to its end`, false, String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); }
  await browser.close().catch(() => {});
  process.send({ t: 'done', ms: Date.now() - t0, missing: [...MISSING] }, () => process.exit(0));
} else {
  const all = groupList(), only = (env.ONLY || '').split(',').map(x => x.trim()).filter(Boolean), unknown = only.filter(x => !all[x]);
  if (unknown.length) { console.error(`No group ${unknown.join(', ')}. The groups: ${Object.keys(all).join(', ')}`); process.exit(2); }
  const JOBS = Math.max(1, +env.JOBS || 4), LIMIT = (+env.CHECK_GROUP_TIMEOUT || 600) * 1000;
  let times = {}; try { times = JSON.parse(readFileSync(TIMES, 'utf8')); } catch (e) { /* first run */ }
  // The longest first (as last measured), so the last group to start is a short one.
  const todo = (only.length ? only : Object.keys(all)).sort((a, b) => ((times[b] || {}).ms || 6e4) - ((times[a] || {}).ms || 6e4));
  const t0 = Date.now(), done = {}, missing = new Map();
  const runOne = name => new Promise(res => {
    const g = { name, lines: [], err: '', end: false, ms: 0 }, t1 = Date.now();
    const c = fork(fileURLToPath(import.meta.url), process.argv.slice(2), { env: { ...process.env, CHECK_CHILD: name }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    c.stdout.on('data', d => { g.err += d; }); c.stderr.on('data', d => { g.err += d; if (env.CHECK_DEBUG) process.stderr.write(String(d).replace(/^(?=.)/gm, `[${name}] `)); });
    c.on('message', m => { if (m.t === 'r') { g.lines.push(m.l); if (env.CHECK_LIVE) console.error(`[${name}] ${m.l}`); } else if (m.t === 'done') { g.end = true; g.ms = m.ms; for (const [s, w] of m.missing) if (!missing.has(s)) missing.set(s, w); } });
    const timer = setTimeout(() => { g.late = true; c.kill('SIGKILL'); }, LIMIT);
    c.on('exit', (code, sig) => {
      clearTimeout(timer); g.ms = g.ms || Date.now() - t1;
      if (!g.end) g.lines.push(`FAIL  ${name}: the group stopped before its end (${g.late ? `over its ${LIMIT / 1000} s` : sig || 'exit code ' + code})  (${g.err.trim().split('\n').slice(-6).join(' | ').slice(0, 900)})`);
      const pass = g.lines.filter(l => l.startsWith('PASS')).length;
      console.log(`\n-- ${name}: ${pass} of ${g.lines.length} passed, ${(g.ms / 1000).toFixed(1)} s\n${g.lines.join('\n')}`);
      done[name] = g; res(); });
    c.send({ E, B0 });
  });
  const queue = [...todo]; await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, async () => { while (queue.length) await runOne(queue.shift()); }));
  const lines = todo.flatMap(n => done[n].lines), fails = lines.filter(l => !l.startsWith('PASS'));
  for (const n of todo) if (done[n].end) times[n] = { checks: done[n].lines.length, ms: done[n].ms, at: new Date().toLocaleString('sv').slice(0, 16) };
  writeFileSync(TIMES, JSON.stringify(times, null, 1));
  // The full list only from a full run (a run of a few groups would leave out what the others saw).
  if (!only.length) writeFileSync(join(SHOTS, `i18n-missing${env.CHECK_LANG ? '-' + env.CHECK_LANG : ''}.json`), JSON.stringify(Object.fromEntries([...missing].sort()), null, 1));
  if (missing.size) console.log(`\n${missing.size} sentences shown that src/i18n/ui.json does not have${only.length ? ' (in these groups; the file is written by a full run)' : ': shots/i18n-missing.json'}`);
  if (fails.length) console.log(`\nThe failures again:\n${fails.join('\n')}`);
  const s = Math.round((Date.now() - t0) / 1000);
  console.log(`\n${lines.length} checks: ${lines.length - fails.length} PASS, ${fails.length} FAIL; ${todo.length} groups, ${JOBS} at once, ${Math.floor(s / 60)} min ${s % 60} s`);
  process.exit(fails.length ? 1 : 0);
}
