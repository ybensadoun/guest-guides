// The shared guide viewer: opens hellohouse.guide/<name>, loads that guide from the database, then starts the normal guide app.
// Same app as a built guide; only the data source differs (see site-data.js).
import './styles/app.css';
import './styles/map.css';
import { WORLDS, worldOf, worldCss } from './worlds.js';
import { plShow, plAsked } from './plans.js';
import PLANS from './plans.json';

// A guide's own address (ca-la-kimberly.netlify.app) is the same viewer built for one guide, served from the root:
// GUIDE_SLUG=<slug> at build time (engine/vite.viewer.config.js). Otherwise the guide comes from the path: /<slug> since
// 2 Dec 2026 (onboarding-site/netlify.toml), or /g/<slug> in a copy kept on a phone from before (the server forwards it).
const FIXED = import.meta.env.VITE_GUIDE_SLUG || '';
const DB = { url: 'https://dmoxszfwulolqkgxtxcp.supabase.co', key: 'sb_publishable_4esKE09oxNusDwlEPNdeWg_sUroV5Kr' };   // public values
const V = () => document.getElementById('view');

// ?embed: the guide inside another page of this same site (the maker's first page shows a real guide in a phone, 21 Nov
// 2026). It is only looked at: it reads no session (the published guide only), shows no Wi-Fi (but the sample's made-up one, below), asks Google nothing (a public
// marketing page: every visitor would cost calls, and Google's content is not ours to show there), keeps nothing (a storage in
// memory stands in for the browser's, no copy for offline use, no service worker, no install manifest), and moves between
// its screens without adding to the page's history (its own back arrow goes back inside it; the browser's back button stays
// the page's). It tells the page holding it whether the guide is shown ({ guideEmbed: 'shown' | 'none' }).
const EMBED = new URLSearchParams(location.search).has('embed') && window.parent !== window;
// In a frame of a page of this same site this guide can show an arrangement of Home being tried (main.js __homeArrange):
// said here at once, before the guide is read, so that the maker's arranger knows what to wait for (board.js).
if (window.parent !== window) window.__arranges = 1;
// /sample?embed: the sample guide of the maker's first page (Yohann, 2 Dec 2026: "Make it super generic"), a made-up house
// with no place in it, read from a file shipped with this viewer (sample/guide.json, made by engine/scripts/sample-guide.mjs),
// never from the database. Its Wi-Fi is made up, so its sheet works. "sample" is a reserved name (onboarding-site/guide-path.js):
// no guide can have it, and opened on its own (not in a frame) it is no guide.
const SAMPLE = 'sample';
const tell = shown => { if (EMBED) try { window.parent.postMessage({ guideEmbed: shown ? 'shown' : 'none' }, location.origin); } catch (e) { /* nothing listens */ } };
if (EMBED) {
  // No paid or third-party call a guest's visit would make: no Google key, so no Google script and no open-now line (gcard.js).
  document.querySelector('meta[name="gmaps-key"]')?.remove();
  const memory = () => { const m = new Map(); return { getItem: k => m.has(String(k)) ? m.get(String(k)) : null, setItem: (k, v) => { m.set(String(k), String(v)); }, removeItem: k => { m.delete(String(k)); }, clear: () => m.clear(), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
  for (const n of ['localStorage', 'sessionStorage']) { try { Object.defineProperty(window, n, { value: memory(), configurable: true }); } catch (e) { /* the browser's own then: only the guide's language would be kept */ } }
  // A screen opened inside: the address replaced, not pushed (Navigation API; without it the browser adds the entries).
  const back = [];
  if (window.navigation) window.navigation.addEventListener('navigate', e => {
    if (e.navigationType !== 'push' || !e.hashChange || !e.cancelable) return;
    e.preventDefault(); back.push(location.hash || '#home'); location.replace(e.destination.url);
  });
  addEventListener('click', e => {
    if (!e.target.closest || !e.target.closest('#backBtn')) return;
    e.preventDefault(); e.stopImmediatePropagation(); location.replace(back.pop() || '#home');
  }, true);
}

function say(title, text) {
  document.title = title;
  const v = V();
  if (v) v.innerHTML = `<div style="padding:40px 20px;max-width:520px;margin:0 auto;text-align:center;hyphens:manual;-webkit-hyphens:manual"><h2 style="margin:0 0 10px">${title}</h2><p style="margin:0;opacity:.75;line-height:1.5">${text}</p></div>`;
}
const notShown = (title, text) => { say(title, text); tell(false); };
// No guide to show at this address (not published yet, taken offline, or mistyped): the product's own page, never a
// dead end (not-live.js). Inside another page (the maker's phone) only the short words: that page shows its own stand-in.
async function notLive() {
  tell(false);
  if (EMBED) return say('This guide is not live yet', 'Its host is still getting it ready.');
  try { const m = await import('./not-live.js'); V().innerHTML = ''; m.notLive({ home: FIXED ? 'https://hellohouse.guide/' : '/', sample: FIXED ? 'https://hellohouse.guide/sample' : '/sample' }); }
  catch (e) { say('This guide is not live yet', 'Its host is still getting it ready. Come back a little later.'); }
}

// ?preview: the host's unpublished changes (guides.draft, saved by the editor), only for the host logged in on this site.
const PREVIEW = new URLSearchParams(location.search).has('preview');
// ?world=<id>: the guide in that colour world (src/worlds.js) for this visit only, how an owner looks at his guide in each
// world on his phone and how the maker's picker shows them. Nothing is stored: the copy kept for offline use is the guide
// as it is, and the address's world is read again on every start (offline too: the service worker answers the guide's
// address with the same page). An unknown id is ignored.
const ASKED = new URLSearchParams(location.search).get('world');
// The house's plan (src/plans.js, the one table src/plans.json): the database says which plan the house is on, with the
// guide (get_published_guide's "plan"; for its host, the row's house_plan), and plShow leaves out what that plan does
// not include, here, before anything is drawn. The copy kept for offline use is the whole guide with its plan, cut
// again at each opening. A house the plans do not apply to (the master switch is off and it is not a test house, or a
// database that does not say) is shown whole.
// ?plan=<id>: the guide as that plan shows it, for this visit only (how the owner looks at a guide in each plan); it can
// only take away: a plan above the house's own is ignored (plAsked).
const ASKED_PLAN = new URLSearchParams(location.search).get('plan');
async function fetchSample() {
  const r = await fetch(import.meta.env.BASE_URL + 'sample/guide.json');
  if (!r.ok) throw new Error('http_' + r.status);
  const j = await r.json();
  if (!j || !j.content || !j.content.site) return null;
  // Its name in the language the frame asks for (the maker's), as the file holds it (site.names).
  const names = j.content.site.names || {}, lang = new URLSearchParams(location.search).get('lang');
  if (names[lang]) j.content.site.name = names[lang];
  return { content: j.content, theme: j.theme, status: 'published', sample: true };
}
async function fetchGuide(slug) {
  if (slug === SAMPLE && !FIXED) return fetchSample();
  let tok = null;
  if (!EMBED) try { tok = (JSON.parse(localStorage.getItem('porta-auth-v1') || 'null') || {}).access_token; } catch (e) { /* storage blocked */ }
  if (tok) {   // the host looking at their own guide: a guide not published yet, or with ?preview the changes not published yet
    try {
      // house_plan: the house's plan, with its row (worker/plans.sql). A database that does not know it yet answers 400:
      // asked again without it, and the guide is shown whole.
      const ask = plan => fetch(`${DB.url}/rest/v1/guides?slug=eq.${encodeURIComponent(slug)}&select=content,theme,status${PREVIEW ? ',draft' : ''}${plan ? ',house_plan' : ''}`, { headers: { apikey: DB.key, Authorization: 'Bearer ' + tok } });
      let r = await ask(true); if (r.status === 400) r = await ask(false);
      if (r.ok) {
        const j = await r.json(), g = j[0];
        if (g) { g.plan = g.house_plan || null; delete g.house_plan; }
        // A draft that differs from the guide only by the monthly check's notes on places (look: the host's answer to us, never
        // shown to guests; the maker's cmNoLook) has no change waiting. Both copies come from jsonb: their keys in the same order.
        const shown = x => JSON.stringify(x, (k, v) => k === 'look' && v && Array.isArray(v.why) ? undefined : v);
        if (g && PREVIEW && g.draft && g.draft.content) return { content: g.draft.content, theme: g.draft.theme || g.theme, status: g.status, plan: g.plan, preview: shown(g.draft.content) === shown(g.content) && shown(g.draft.theme || g.theme) === shown(g.theme) ? 'live' : 'draft' };
        if (g && g.content && g.content.site) return PREVIEW ? { ...g, preview: 'live' } : g;
      }
    } catch (e) { /* fall through to the public copy */ }
  }
  const r = await fetch(`${DB.url}/rest/v1/rpc/get_published_guide`, { method: 'POST', headers: { apikey: DB.key, Authorization: 'Bearer ' + DB.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_slug: slug }) });
  if (!r.ok) throw new Error('http_' + r.status);
  const j = await r.json();
  return j && j.content && j.content.site ? { ...j, status: 'published' } : null;
}

// Images and icons in the content are file names relative to the guide ("house.jpg", "guide/pool.jpg"): point them at the guide's files.
const IMG = /^[\w][\w/.\-]*\.(jpe?g|png|webp|gif|svg|avif)$/i;
function withAssets(x, base) {
  if (typeof x === 'string') return IMG.test(x) ? base + x : x;
  if (Array.isArray(x)) return x.map(i => withAssets(i, base));
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, withAssets(v, base)]));
  return x;
}

// A copy of the last guide seen stays on the phone, so the guide opens without a connection (the service worker keeps the app and the photos).
const CK = s => 'guide-cache:' + s;
function saveCopy(slug, row) { try { localStorage.setItem(CK(slug), JSON.stringify(row)); } catch (e) { /* storage full or blocked */ } }
function loadCopy(slug) { try { return JSON.parse(localStorage.getItem(CK(slug)) || 'null'); } catch (e) { return null; } }
function dropCopy(slug) { try { localStorage.removeItem(CK(slug)); } catch (e) { /* nothing to do */ } }

const ICON_FILE = { favicon: 'favicon.png', apple: 'apple-touch-icon.png', i192: 'icons/icon-192.png', i512: 'icons/icon-512.png', maskable: 'icons/icon-maskable-512.png' };
function goOffline(site, files, base, slug, paper, icons = {}) {
  const icon = k => { const v = icons[k]; return v ? (/^https?:/.test(v) ? v : base + v) : base + ICON_FILE[k]; };
  try {
    const man = { name: site.name, short_name: String(site.name).slice(0, 14), start_url: FIXED ? `${location.origin}/` : `${location.origin}/${slug}`, scope: FIXED ? `${location.origin}/` : `${location.origin}/${slug}`, display: 'standalone', background_color: paper, theme_color: paper,
      icons: [{ src: icon('i192'), sizes: '192x192', type: 'image/png' }, { src: icon('i512'), sizes: '512x512', type: 'image/png' }, { src: icon('maskable'), sizes: '512x512', type: 'image/png', purpose: 'maskable' }] };
    let l = document.querySelector('link[rel="manifest"]'); if (!l) { l = document.createElement('link'); l.rel = 'manifest'; document.head.appendChild(l); }
    l.href = URL.createObjectURL(new Blob([JSON.stringify(man)], { type: 'application/manifest+json' }));
    let ai = document.querySelector('link[rel="apple-touch-icon"]'); if (!ai) { ai = document.createElement('link'); ai.rel = 'apple-touch-icon'; document.head.appendChild(ai); } ai.href = icon('apple');
  } catch (e) { /* the guide works without these */ }
  if (!('serviceWorker' in navigator)) return;
  // One worker per guide, its scope the guide's address (onboarding-site/g-sw.js): the maker at / is never in it. The worker
  // of before 2 Dec 2026 (scope /g/) is taken off; the copies it kept stay, shared with this one.
  if (!FIXED) navigator.serviceWorker.getRegistration('/g/').then(r => r && new URL(r.scope).pathname === '/g/' && r.unregister()).catch(() => {});
  navigator.serviceWorker.register(FIXED ? '/sw.js' : '/g-sw.js', { scope: FIXED ? '/' : '/' + slug }).then(() => navigator.serviceWorker.ready).then(reg => {
    // Ask the worker to keep everything this guide uses: the app files, fonts, and every photo of the guide.
    setTimeout(() => {
      const urls = new Set(performance.getEntriesByType('resource').map(r => r.name));
      const walk = x => { if (typeof x === 'string') { if (x.startsWith(base) && IMG.test(x.slice(base.length))) urls.add(x); } else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') Object.values(x).forEach(walk); };
      walk(site); walk(files);
      urls.add(new URL(import.meta.env.BASE_URL + 'licenses.txt', location.href).href);   // linked from the credits page, so it opens offline too
      const msg = { type: 'keep', urls: [...urls] };
      (reg.active || navigator.serviceWorker.controller) && (reg.active || navigator.serviceWorker.controller).postMessage(msg);
    }, 2500);
  }).catch(() => { /* private mode or blocked: online only */ });
}

(async () => {
  // The guide's name: the path's one segment, a slug's shape (onboarding-site/guide-path.js has the full rule, with the
  // reserved names, which the database never gives a guide). Anything else is not a guide: said here, nothing asked.
  const m = FIXED ? [null, FIXED] : location.pathname.match(/^\/(?:g\/)?([A-Za-z0-9-]+)\/?$/);
  if (!m) return notShown('Guide not found', 'This address is not a guide.');
  const slug = decodeURIComponent(m[1]).toLowerCase();
  if (!FIXED && !/^(?=.{3,40}$)[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return notShown('Guide not found', 'This address is not a guide.');
  if (!FIXED && slug === SAMPLE && !EMBED) return notShown('Guide not found', 'This address is not a guide.');
  say('Loading your guide…', 'One moment.');
  let row;
  try { row = await fetchGuide(slug); if ((row && row.preview) || slug === SAMPLE) { /* a preview, or the sample, is never the copy kept for offline use */ } else if (row) saveCopy(slug, row); else dropCopy(slug); }
  catch (e) { row = loadCopy(slug); if (!row) return notShown('No connection', 'We could not reach the guide. Check your internet and reload the page.'); }
  if (!row) return notLive();

  // What the house's plan includes, and nothing else (plShow; the row kept for offline use above is the whole guide).
  const shown = plShow(PLANS, plAsked(PLANS, row.plan, ASKED_PLAN), row);
  const c = shown.content, th = shown.theme || {};
  const base = c.assetBase || '';
  const site = withAssets(c.site, base), files = withAssets(c.files || {}, base);
  // Its colour world: the address's (?world), else the guide's own (theme.world); an id this viewer does not know is
  // none, and the guide shows in the base look (app.css). An old layout its row may still name (theme.preset: the four
  // were removed on 14 Nov 2026) is ignored.
  const world = worldOf(ASKED) || worldOf(th.world || (site.theme || {}).world);
  // The fonts this guide shows: the world's (else the base look's, Bauhaus's), then the guide's own (loaded from the CDN
  // below, named on the credits page).
  const fonts = [...new Set([...(world || WORLDS.bauhaus).fonts, ...(th.fonts || (site.theme || {}).fonts || [])])];
  window.__GUIDE__ = { site, files, private: EMBED && !row.sample ? {} : c.private || {}, i18n: c.i18n || {}, fonts };
  window.__VENDOR_BASE = import.meta.env.BASE_URL + 'vendor/maplibre/';

  document.title = site.name;
  const setMeta = (sel, v) => { const e = document.querySelector(sel); if (e) e.setAttribute('content', v); };
  setMeta('meta[name="theme-color"]', (site.theme && site.theme.paper) || '#FFFFFF');
  setMeta('meta[name="apple-mobile-web-app-title"]', site.name);
  // No logo: none is shown (never a made-up one). Icons: the set made from the host's logo in the editor (site.icons),
  // else the ones the build made (from the logo, else from the house photo).
  const logo = document.getElementById('viewerLogo'); if (logo && c.site.logo) logo.src = base + c.site.logo;
  const icon = k => { const v = (c.site.icons || {})[k]; return v ? (/^https?:/.test(v) ? v : base + v) : base + ICON_FILE[k]; };
  const ic = document.querySelector('link[rel="icon"]'); if (ic && c.favicon !== false) ic.href = icon('favicon');

  // Fonts come from the CDN (the viewer does not bundle every font): the world's (else the base look's), then this
  // guide's; then the world's tokens, then this guide's own theme.
  for (const f of fonts) {
    const [fam, file] = f.replace(/^@fontsource\//, '').split('/');
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `https://cdn.jsdelivr.net/npm/@fontsource/${fam}@5/${file}`; document.head.appendChild(l);
  }
  if (world) { const s = document.createElement('style'); s.id = 'guideWorld'; s.textContent = worldCss(world); document.head.appendChild(s); }
  if (th.css) { const s = document.createElement('style'); s.id = 'guideTheme'; s.textContent = th.css; document.head.appendChild(s); }

  V().innerHTML = '';
  try { await import('./main.js'); } catch (e) { tell(false); throw e; }
  tell(true);
  // Only the host sees this: a small label floating at the bottom (the top edge holds the back and language buttons).
  // The page gets room at its end, so nothing stays under the label.
  if (row.preview || (row.status && row.status !== 'published')) {
    // A guide not published yet, opened on its own by its host (Yohann, 2 Dec 2026: "a tag or label that shows, like,
    // almost there"): the label says so and is the way back to the maker, where it is finished. Inside the maker's own
    // phone it stays a plain label.
    // A guide never published has nothing live to compare with (a first draft above all): in the maker's phone it says
    // it is a draft, never "no changes waiting" (9 Dec 2026).
    const unpub = !!row.status && row.status !== 'published';
    const finish = !row.preview && window.parent === window && !FIXED;
    const b = document.createElement(finish ? 'a' : 'div');
    b.className = 'pv-label';   // the maker's arranger hides it while tiles are moved in the phone (board.js)
    if (finish) { b.href = '/'; b.style.textDecoration = 'none'; }
    b.textContent = row.preview && !unpub ? (row.preview === 'draft' ? 'Preview: your changes, not live yet' : 'Preview: no changes waiting') : finish ? 'Almost there · Finish your guide' : 'Draft: only you can see this';
    b.style.cssText = `position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:45;max-width:calc(100% - 32px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:600 13px/1 system-ui,sans-serif;padding:9px 14px;border-radius:999px;background:#F2B33D;color:#1b1407;box-shadow:0 4px 14px rgba(0,0,0,.25);pointer-events:none`;
    document.body.appendChild(b); document.body.style.paddingBottom = `calc(${getComputedStyle(document.body).paddingBottom} + 48px)`;
  }
  if (!EMBED) goOffline(site, files, base, slug, (site.theme && site.theme.paper) || '#ffffff', c.site.icons || {});
})();
