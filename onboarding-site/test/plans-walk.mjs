// The plans, seen and checked: the maker and the guide as each plan of the one table shows them (engine/src/plans.json,
// rules in engine/src/PLANS-README.md), and as they are with the plans off. Run through check.mjs, which hands over its
// harness (a fake session, every database call answered here, nothing written anywhere, the real database never asked):
//   WALK=1 WALK_FILE=./plans-walk.mjs node onboarding-site/test/check.mjs
// - The maker (the editor on the kept copy of the sample guide) at 1280 px and 360 px, in French: the list of steps, Guide
//   sections, Name and languages, Attractions, The look. The house's plan is what the fake database says with its row
//   (house_plan), as worker/plans.sql gives it.
// - The guide (the shared viewer as built, onboarding-site/g-app/, with the fake database's get_published_guide) at
//   360 px, in German and French: Home, and what the plan leaves out.
// No plan is named here: the table's plans in their order, each row read for what it says. What must hold is derived from
// the table, so moving a feature to another plan needs no change here.
// Pictures in onboarding-site/test/shots/plans/ (git-ignored), index.txt says what each shows. Exit code 1 on any FAIL.
import { mkdirSync, readFileSync, writeFileSync, readdirSync, unlinkSync, existsSync } from 'node:fs';
import { join, resolve, extname } from 'node:path';
import { pathToFileURL } from 'node:url';

export default async function plansWalk(H) {
  const { browser, open, ready, go, json, E, SB, HERE } = H;
  const ROOT = resolve(HERE, '../..'), DIR = join(HERE, 'shots', 'plans');
  const T = JSON.parse(readFileSync(join(ROOT, 'engine/src/plans.json'), 'utf8'));
  const { plIds, plValue, plShow, plSection, plLimit, plHas } = await import(pathToFileURL(join(ROOT, 'engine/src/plans.js')).href);
  mkdirSync(DIR, { recursive: true }); for (const f of readdirSync(DIR)) if (/\.(png|txt)$/.test(f)) unlinkSync(join(DIR, f));
  const ids = plIds(T), STATES = [['off', null], ...ids.map((id, i) => [`plan${i + 1}-${id}`, { on: true, plan: id, how: null, until: null }])];
  const index = [], res = []; let fails = 0;
  const ok = (name, pass, more = '') => { res.push(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass || !more ? '' : '  [' + more + ']'}`); if (!pass) fails++; };
  const settle = async (p, n = 500) => { await p.evaluate(() => document.fonts.ready).catch(() => {}); await p.waitForTimeout(n); };
  const shot = async (p, name, what, full = false) => { await settle(p, 250); await p.screenshot({ path: join(DIR, name + '.png'), fullPage: full }); index.push(`${name}.png  ${what}`); };
  // Nothing overlaps, no word wider than its line, the page no wider than the screen (the maker's column and the guide).
  const LAYOUT = () => {
    const out = [], W = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > W + 1) out.push(`page ${document.documentElement.scrollWidth} px wide on a ${W} px screen`);
    for (const e of document.querySelectorAll('.plan-not, .mod.plan-out .box, [data-addit], .chips .chip')) { const r = e.getBoundingClientRect(); if (!r.width) continue;
      if (r.right > W + 1 || r.left < -1) out.push(`${e.className || e.tagName} leaves the screen`);
      if (e.scrollWidth > e.clientWidth + 1) out.push(`${e.className || e.tagName}: a word wider than its line`); }
    return out;
  };

  // A full guide to cut: the sample guide with everything a plan may take away (a Home of its own, colours from its
  // picture, a drawn cover with the photo to go back to, six languages, Nightlife on with a place, places in every list).
  const full = (() => {
    const g = JSON.parse(JSON.stringify(E)), c = g.content, f = c.files, LANGS = ['en', 'es', 'fr', 'ca', 'de', 'nl'];
    // A place more: a copy of one of the guide's own (every field a real place has), under another id and name, with no Google id.
    const place = (like, id, n) => { const x = JSON.parse(JSON.stringify(like)); x.id = id; x.name = Object.fromEntries(LANGS.map(l => [l, n])); x.hostPick = true; delete x.gid; delete x.gmaps; return x; };
    c.site.languages = LANGS;
    c.site.modules = { ...(c.site.modules || {}), nightlife: true };
    const eat = (f.restaurants && f.restaurants.items) || [], one = eat[0] || f.todo.items[0];
    if (!(f.nightlife && (f.nightlife.items || []).length)) f.nightlife = { items: [place(one, 'late-bar', 'The late bar')] };
    if (!f.sections.sections.some(s => s.id === 'nightlife')) { const i = f.sections.sections.findIndex(s => s.id === 'todo');   // as the maker makes it (editor.js cmNightEnsure)
      f.sections.sections.splice(i < 0 ? f.sections.sections.length : i + 1, 0, { id: 'nightlife', group: 'area', kind: 'spots', labelKey: 'nightlife', status: 'live', color: 'nightlife' }); }
    for (const l of ['restaurants', 'todo']) { f[l] = f[l] || { items: [] }; f[l].items = f[l].items || []; const like = f[l].items[0] || one; while (f[l].items.length < 7) f[l].items.push(place(like, `${l}-x${f[l].items.length}`, `Another place ${f[l].items.length + 1}`)); }
    g.theme = { ...(g.theme || {}), world: { base: 'sea', deep: '#2D5476' }, worldFrom: 'cover' };
    g.draft = null;
    return g;
  })();
  const SECS = full.content.files.sections.sections.map(s => s.id);

  // ---- The maker ----
  const SEC_OF = { todo: 'todo', restaurants: 'restaurants', nightlife: 'nightlife', markets: 'markets', events: 'events', transport: 'transport' };   // a step's section (editor.js CSTEPS)
  const STEPS = [['guide', 'Name and languages'], ['sections', 'Guide sections'], ['todo', 'Attractions'], ['look', 'The look']];
  for (const [tag, house] of STATES) for (const [w, h] of [[1280, 860], [360, 780]]) {
    const G = { ...full, ...(house ? { house_plan: house } : {}) }, t = `maker, ${tag}, ${w} px`;
    const { ctx, p, errors } = await open(browser, G, w, h);
    await p.goto('http://editor.test/?lang=fr#guide'); await ready(p); await settle(p, 800);
    // The list of steps: a section the plan leaves out has no step; Home page only where arranging Home is in the plan.
    if (w === 360) { await p.click('#openSteps').catch(() => {}); await settle(p, 400); }
    const steps = (await p.evaluate(() => [...document.querySelectorAll(innerWidth < 700 ? '.sheet a.si' : '.rail a.si')].map(a => (a.getAttribute('href') || '').slice(1)))).map(id => ({ id, sec: SEC_OF[id] || '' }));
    if (w === 360) { await shot(p, `maker-${tag}-steps-${w}`, `The maker's list of steps, ${tag}, in French`); await p.click('.sheet-x').catch(() => {}); await settle(p, 300); }
    ok(`${t}: the editor is open`, steps.length > 3, JSON.stringify(steps));
    if (steps.length <= 3) { await ctx.close(); continue; }
    const want = s => plSection(T, house, s), stepSecs = steps.map(s => s.sec).filter(Boolean);
    ok(`${t}: no step for a section the plan leaves out (${SECS.filter(s => !want(s)).join(', ') || 'none'})`, stepSecs.every(want), stepSecs.filter(s => !want(s)).join());
    ok(`${t}: the steps of the sections the plan has are all there`, ['todo', 'restaurants', 'markets', 'events', 'transport', 'nightlife'].filter(want).every(s => stepSecs.includes(s)), stepSecs.join());
    ok(`${t}: Home page is a step only where arranging Home is in the plan`, steps.some(s => s.id === 'tiles') === plHas(T, house, 'homeArrange'));
    for (const [id, name] of STEPS) {
      if (!steps.some(s => s.id === id)) continue;
      await go(p, '#' + id); await settle(p, 500);
      const lay = await p.evaluate(LAYOUT); ok(`${t}, ${name}: nothing leaves the screen or its line`, !lay.length, lay.join(' | '));
      if (id === 'guide') {
        const n = plLimit(T, house, 'languages'), L = await p.evaluate(() => ({ ticked: document.querySelectorAll('[data-clang]:checked').length, free: document.querySelectorAll('[data-clang]:not(:checked):not(:disabled)').length, note: !!document.querySelector('.plan-not') }));
        ok(`${t}, ${name}: ${n === null ? 'any language can be ticked, no line about the plan' : `no language more to tick past ${n}, and the line says so`}`, n === null ? !L.note : (L.ticked < n ? L.free > 0 && !L.note : L.free === 0 && L.note), JSON.stringify(L));
      }
      if (id === 'sections') {
        const rows = await p.evaluate(() => [...document.querySelectorAll('[data-cmod]')].map(e => ({ id: e.dataset.cmod, off: e.disabled, on: e.checked, out: e.closest('.mod').classList.contains('plan-out') })));
        ok(`${t}, ${name}: a section the plan leaves out is a row that cannot be switched, the others as ever`, rows.length > 5 && rows.every(r => want(r.id) ? !r.off && !r.out : r.off && r.out && !r.on), JSON.stringify(rows.filter(r => want(r.id) ? r.off || r.out : !(r.off && r.out && !r.on))));
      }
      if (id === 'todo') {
        const room = (await import(pathToFileURL(join(ROOT, 'engine/src/plans.js')).href)).plRoom(T, house, full.content, 'todo'), A = await p.evaluate(() => { const b = document.querySelector('[data-addit="files/todo/items"]'); return { add: !!b, off: !!b && b.disabled, note: !!document.querySelector('.plan-not') }; });
        ok(`${t}, ${name}: ${room === 0 ? 'the list is full for this plan: no place more, and the line says so' : 'a place can be added'}`, A.add && (room === 0 ? A.off && A.note : !A.off && !A.note), JSON.stringify({ room, ...A }));
      }
      if (id === 'look') {
        const K = await p.evaluate(() => ({ art: !!document.querySelector('[data-art="auto"]'), artBox: !!document.querySelector('.cm-art'), pic: [...document.querySelectorAll('.wps input')].some(e => e.value === 'cover' || e.value === 'logo'), worlds: document.querySelectorAll('.wps input').length }));
        ok(`${t}, ${name}: the artistic cover ${plHas(T, house, 'coverDrawn') ? 'is offered' : 'is not offered'}`, !K.artBox || K.art === plHas(T, house, 'coverDrawn'), JSON.stringify(K));
        ok(`${t}, ${name}: colours from the picture ${plHas(T, house, 'coloursFromPhoto') ? 'may be offered' : 'are not offered'}, the ready-made colours are`, K.worlds >= 6 && (plHas(T, house, 'coloursFromPhoto') || !K.pic), JSON.stringify(K));
      }
      await p.evaluate(() => scrollTo(0, 0)); await shot(p, `maker-${tag}-${id}-${w}`, `The maker, ${name}, ${tag}, ${w} px, in French`, true);
    }
    ok(`${t}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---- The guide ----
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.woff2': 'font/woff2', '.webp': 'image/webp' };
  const SITE = join(ROOT, 'onboarding-site'), VIEWER = readFileSync(join(SITE, 'g-app/viewer.html'), 'utf8');
  let baseTiles = [];
  for (const [tag, house] of STATES) for (const lang of ['de', 'fr']) {
    const t = `guide, ${tag}, ${lang}`, ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block' });
    await ctx.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.origin === SB && u.pathname.startsWith('/storage/')) return route.continue();   // the guide's public pictures
      if (u.origin === SB) return u.pathname === '/rest/v1/rpc/get_published_guide' ? json(route, { content: full.content, theme: full.theme, ...(house ? { plan: { on: house.on, plan: house.plan, how: house.how } } : {}) }) : json(route, []);
      if (u.host !== 'editor.test') return /fonts\.g|supabase\.co\/storage/.test(u.href) ? route.continue() : route.abort();   // fonts and the guide's public pictures; no map tiles, no counting
      const file = join(SITE, decodeURIComponent(u.pathname));
      if (/^\/g-app\//.test(u.pathname) && existsSync(file)) return route.fulfill({ status: 200, contentType: MIME[extname(file)] || 'application/octet-stream', body: readFileSync(file) });
      if (u.pathname === '/' + full.slug) return route.fulfill({ status: 200, contentType: 'text/html', body: VIEWER });
      return route.fulfill({ status: 404, body: '' });
    });
    const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(`http://editor.test/${full.slug}?lang=${lang}`); await p.waitForSelector('#view .gt, #view .wrap', { timeout: 20000 }).catch(() => {}); await settle(p, 1200);
    const want = plShow(T, house, { content: full.content, theme: full.theme }), wc = want.content, wm = wc.site.modules || {};
    const G = await p.evaluate(() => { const g = window.__GUIDE__ || {}; return { tiles: [...document.querySelectorAll('#view .gt[data-k]')].map(e => e.dataset.k), langs: (g.site || {}).languages || [], mods: (g.site || {}).modules || {},
      lists: Object.fromEntries(['restaurants', 'todo', 'nightlife'].map(l => [l, (((g.files || {})[l] || {}).items || []).length])), home: !!(g.files || {}).home, wide: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 }; });
    const out = SECS.filter(s => wm[s] === false);
    ok(`${t}: the guide opens`, G.tiles.length > 2, JSON.stringify(G.tiles));
    ok(`${t}: no tile on Home for what the plan leaves out (${out.join(', ') || 'nothing'})`, !G.tiles.some(k => out.includes(k)), G.tiles.join());
    if (!house) baseTiles = G.tiles;
    ok(`${t}: Home's tiles are those of the whole guide but the ones the plan leaves out`, JSON.stringify(G.tiles) === JSON.stringify(baseTiles.filter(k => !out.includes(k))), `${G.tiles.join()} / whole: ${baseTiles.join()}`);
    ok(`${t}: its languages are the plan's (${wc.site.languages.join(', ')})`, JSON.stringify(G.langs) === JSON.stringify(wc.site.languages), G.langs.join());
    ok(`${t}: its lists of places hold what the plan allows`, ['restaurants', 'todo', 'nightlife'].every(l => G.lists[l] === ((wc.files[l] || {}).items || []).length), JSON.stringify(G.lists));
    ok(`${t}: the page is no wider than the screen`, !G.wide);
    if (!house) ok(`${t}: with the plans off the guide is the whole guide`, JSON.stringify(wc) === JSON.stringify(full.content) && G.lists.todo === full.content.files.todo.items.length && G.langs.length === 6);
    await shot(p, `guide-${tag}-home-${lang}`, `The guide's Home, ${tag}, 360 px, ${lang}`, true);
    if (wm.todo !== false) { await p.evaluate(() => { location.hash = '#s/todo'; }); await settle(p, 900); await shot(p, `guide-${tag}-todo-${lang}`, `The guide's Things to do, ${tag}, 360 px, ${lang}`, true); }
    ok(`${t}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }

  writeFileSync(join(DIR, 'index.txt'), index.join('\n') + '\n');
  console.log(res.join('\n'));
  console.log(`\nplans: ${res.length - fails} passed, ${fails} FAILED; ${index.length} pictures in ${DIR}`);
  if (fails) process.exitCode = 1;
}
