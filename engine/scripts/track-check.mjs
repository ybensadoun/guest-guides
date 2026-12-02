// Track check (engine/src/track.js, docs/analytics.md): which parts of a guide are counted, with a FAKED Umami, never a real
// call. Builds the site twice into temporary folders, with a test id and with none, and shows it to a browser under the
// guide's live address (every request is answered from the build or refused here: nothing leaves this computer).
// Umami's script is replaced by a fake that keeps what the guide sends. Checked: one page per part, named by the part and
// never by the guide's address; nothing new when only a filter or a pin changes; the guide's name as the tag; who is not
// counted (the maker's preview, a host's preview, a colour world, a signed-in host, an automated browser, any address that
// is not live, a build with no id); the guide still works when the script cannot load; the credits line, there only when
// something is counted, at 360 px in de and fr.
// Needs Playwright (as ux-check.mjs): node engine/scripts/track-check.mjs <site> [chromium path]
import { createServer } from 'http'; import { spawnSync } from 'child_process';
import { readFileSync, existsSync, statSync, mkdtempSync, rmSync } from 'fs'; import { join, extname, resolve } from 'path'; import { tmpdir } from 'os';
const [site, exe] = process.argv.slice(2);
if (!site) { console.error('Usage: node engine/scripts/track-check.mjs <site> [chromium path]'); process.exit(1); }
const { chromium } = await import('playwright');
const TMP = mkdtempSync(join(tmpdir(), 'track-check-')), ID = 'test-id-not-real', LIVE = 'https://ca-la-kimberly.netlify.app';
const slug = JSON.parse(readFileSync(resolve('sites', site, 'site.json'), 'utf8')).slug;
const build = (name, id) => {
  const out = join(TMP, name), env = { ...process.env, SITE: site };
  delete env.GOOGLE_MAPS_BROWSER_KEY; env.VITE_UMAMI_ID = id;   // empty: a build that counts nothing
  const r = spawnSync('npx', ['vite', 'build', '--config', resolve('engine/vite.config.js'), '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], { stdio: 'inherit', env });
  if (r.status) throw new Error(`build ${name} failed`);
  return out;
};
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const file = (root, url) => { let p = join(root, decodeURIComponent(new URL(url).pathname)); if (!existsSync(p) || statSync(p).isDirectory()) p = join(root, 'index.html'); return { path: p, type: mime[extname(p)] || 'application/octet-stream' }; };
// The fake: what Umami's script gives a page (umami.track with a function for a page view, with a name for an event),
// keeping every call and the attributes it was loaded with.
const FAKE = `(() => { const d = document.currentScript.dataset; const U = window.__umami = { attrs: { ...d }, sent: [] };
  const base = () => ({ website: d.websiteId, hostname: location.hostname, url: location.pathname + location.search + location.hash, title: document.title, referrer: 'https://example.org/from', tag: d.tag });
  window.umami = { track: (a, b) => { const x = typeof a === 'function' ? a(base()) : { ...base(), name: a, data: b }; U.sent.push({ type: x.name ? 'event' : 'page', ...x }); } }; })();`;

let fails = 0;
const ok = (cond, what) => { if (!cond) fails++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`); };
const WITH = build('with', ID), WITHOUT = build('without', '');
const b = await chromium.launch(exe ? { executablePath: exe } : {});
// A browser on the guide: `root` answers the live address, Umami's script is the fake (or cannot load), the rest is refused.
async function open({ root = WITH, path = '/', guest = true, script = 'fake', before = null, lang = 'en', width = 390 } = {}) {
  const ctx = await b.newContext({ viewport: { width, height: 844 }, serviceWorkers: 'block' });
  const seen = { script: 0, other: [] };
  if (guest) await ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); });
  if (before) await ctx.addInitScript(before);
  await ctx.route('**/*', r => {
    const u = r.request().url();
    if (u.startsWith(LIVE + '/') || u.startsWith('http://localhost:')) { const f = file(root, u); return r.fulfill({ path: f.path, contentType: f.type }); }
    if (u === 'https://cloud.umami.is/script.js') { seen.script++; return script === 'fake' ? r.fulfill({ body: FAKE, contentType: 'text/javascript' }) : r.abort(); }
    if (/umami/.test(new URL(u).hostname)) seen.other.push(u);
    return r.abort();
  });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.goto((path.startsWith('http') ? path : LIVE + path) + (path.includes('?') ? '&' : '?') + 'lang=' + lang, { waitUntil: 'load' });
  await p.waitForSelector('#view h2, #view .wrap, #view a', { timeout: 15000 });
  const go = async h => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(250); };
  const sent = () => p.evaluate(() => (window.__umami ? window.__umami.sent : null));
  return { p, ctx, seen, errors, go, sent, attrs: () => p.evaluate(() => (window.__umami ? window.__umami.attrs : null)) };
}

// 1. A guest walks through the guide.
{
  const g = await open(); await g.p.waitForTimeout(300);
  const a = await g.attrs();
  ok(g.seen.script === 1, 'a guest on the live address: Umami\'s script is asked for once');
  ok(a && a.websiteId === ID && a.autoTrack === 'false', 'the script gets the website id and counts nothing on its own');
  ok(a && a.domains === 'hellohouse.guide,ca-la-kimberly.netlify.app', 'only the live addresses are named to Umami');
  ok(a && a.tag === slug, `the guide's name goes along as the tag (${a && a.tag})`);
  let s = await g.sent();
  ok(s.length === 2 && s[0].type === 'page' && s[0].url === '/guide/home' && s[0].title === 'home', 'opening the guide: one page, /guide/home');
  ok(s[0].referrer === 'https://example.org/from', 'the first page keeps where the guest came from');
  ok(s[1].type === 'event' && s[1].name === 'guide-open' && s[1].data.lang === 'en' && s[1].data.installed === false && s[1].url === '/guide/home', 'once a visit: the guide\'s language and whether it is installed, named by the part too');
  const walk = [['#markets', 'markets'], ['#s/emergency', 'emergencies'], ['#s/message', 'house-guide'], ['#s/garbage', 'rubbish'], ['#s/restaurants', 'eat-and-drink'], ['#s/todo', 'things-to-do'], ['#s/events', 'events'], ['#s/transport', 'getting-around'], ['#s/house', 'house-page'], ['#map', 'map'], ['#credits', 'credits'], ['#home', 'home']];
  for (const [h] of walk) await g.go(h);
  s = await g.sent(); const pages = s.filter(x => x.type === 'page').map(x => x.url);
  ok(JSON.stringify(pages) === JSON.stringify(['/guide/home', ...walk.map(w => '/guide/' + w[1])]), `each part opened is one page, named by the part (${pages.length} pages)`);
  ok(s.filter(x => x.type === 'event').length === 1, 'the visit\'s event is sent once, not at each part');
  ok(s.filter(x => x.type === 'page').slice(1).every(x => x.referrer === ''), 'the next pages carry no referrer');
  ok(s.every(x => /^\/guide\/[a-z-]+$/.test(x.url) && x.title === x.url.slice(7)), 'everything sent is /guide/<part>: no address of the guide, no filter, no pin');
  // A filter, a day or a pin is not another part.
  const n = s.length;
  await g.go('#markets'); await g.go('#markets/today'); await g.go('#markets/day/2');
  ok((await g.sent()).length === n + 1, 'Markets, then its days: one page, not three');
  await g.go('#map'); await g.go('#map/g/' + 'x'); await g.go('#map');
  ok((await g.sent()).length === n + 2, 'the map, then a pin: one page');
  ok(g.seen.other.length === 0 && g.errors.length === 0, 'nothing else is asked of Umami, no error on the page');
  await g.ctx.close();
}

// 2. Who is not counted: no script, nothing sent.
const quiet = async (what, o) => { const g = await open(o); await g.go('#markets'); ok(g.seen.script === 0 && (await g.sent()) == null, `not counted: ${what}`); await g.ctx.close(); };
await quiet('the maker\'s phone preview (?embed)', { path: '/?embed' });
await quiet('a host\'s preview (?preview)', { path: '/?preview' });
await quiet('a look at a colour world (?world)', { path: '/?world=sea' });
await quiet('a host signed in on this device', { before: () => { try { localStorage.setItem('porta-auth-v1', '{"access_token":"x"}'); } catch (e) { /* first, blank page */ } } });
await quiet('an automated browser (a check script)', { guest: false });
await quiet('a build with no id', { root: WITHOUT });
{
  const srv = createServer((q, r) => { const f = file(WITH, 'http://x' + q.url); r.setHeader('content-type', f.type); r.end(readFileSync(f.path)); }).listen(0);
  await quiet('an address that is not live (localhost)', { path: `http://localhost:${srv.address().port}/` });
  srv.close();
}

// 3. Umami cannot be reached (offline, blocked): the guide works all the same.
{
  const g = await open({ script: 'none' }); await g.go('#markets');
  ok(g.seen.script === 1 && g.errors.length === 0 && (await g.p.locator('#view h2.title').count()) === 1, 'the script cannot load: the guide opens Markets all the same, no error');
  await g.ctx.close();
}

// 4. The credits page says it, only where something is counted; nothing wider than the screen at 360 px in de and fr.
for (const lang of ['de', 'fr']) {
  const g = await open({ lang, width: 360 }); await g.go('#credits');
  const r = await g.p.evaluate(() => { const a = [...document.querySelectorAll('.credits a')].find(x => x.textContent.trim() === 'Umami'); const p = a && a.closest('p');
    return { there: !!a, href: a && a.href, wide: document.documentElement.scrollWidth > innerWidth + 1, clip: p ? p.scrollWidth > p.clientWidth + 1 : null }; });
  ok(r.there && r.href === 'https://umami.is/' && !r.wide && r.clip === false, `the credits page names Umami, nothing wider than its line (${lang}, 360 px)`);
  await g.ctx.close();
}
{
  const g = await open({ root: WITHOUT }); await g.go('#credits');
  ok(!(await g.p.evaluate(() => [...document.querySelectorAll('.credits a')].some(x => x.textContent.trim() === 'Umami'))), 'a build with no id: no Umami line on the credits page');
  await g.ctx.close();
}

await b.close(); rmSync(TMP, { recursive: true, force: true });
console.log(fails ? `\nTrack check: ${fails} FAILED` : '\nTrack check OK');
process.exit(fails ? 1 : 0);
