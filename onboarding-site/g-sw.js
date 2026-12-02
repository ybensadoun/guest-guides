// Service worker for guides opened at hellohouse.guide/<name>: the app, fonts and photos stay on the phone, so a guide opens
// without a connection. The guide's own data is kept by the page itself (see engine/src/viewer.js). Bump V to drop all old copies.
// The same worker serves a guide's own address (e.g. ca-la-kimberly.netlify.app/sw.js, scope /): the build sets SINGLE.
// On hellohouse.guide (2 Dec 2026) the maker lives at / and every guide at /<name>, so the viewer registers this worker once
// per guide, with the guide's own address as its scope (/<name>), never /: the maker's page is never in its scope. What a
// guide is, is one rule (guide-path.js, read below); this worker answers only a guide's pages and the files a guide's page
// asks for, and lets everything else go to the network untouched.
const SINGLE = false;
if (!SINGLE) importScripts('/guide-path.js');
const V = 'v1', SHELL = 'g-shell-' + V, FILES = 'g-files-' + V, PAGE = SINGLE ? '/index.html' : '/g-app/viewer.html';
const ours = u => u.origin === location.origin && (SINGLE ? !u.pathname.endsWith('/sw.js') : u.pathname.startsWith('/g-app/'));
// A phone that opened a guide before 2 Dec 2026 holds this worker with the scope /g/: once it updates to this version it
// takes itself off (the old addresses forward to the new ones, which have their own worker); the copies it kept stay, shared.
const OLD = !SINGLE && new URL(self.registration.scope).pathname === '/g/';
self.addEventListener('install', e => { self.skipWaiting(); if (!OLD) e.waitUntil(caches.open(SHELL).then(c => c.add(PAGE)).catch(() => {})); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  if (OLD) { await self.registration.unregister(); return; }
  for (const k of await caches.keys()) if ((!k.endsWith(V) && k.startsWith('g-')) || (SINGLE && k.startsWith('workbox-'))) await caches.delete(k);   // a guide's own address also drops the old static build's caches
  await self.clients.claim();
})()));

const KEEP_HOST = /(^|\.)(cdn\.jsdelivr\.net|supabase\.co)$/;
async function putOk(cache, req, res) { if (res && (res.ok || res.type === 'opaque')) { try { await cache.put(req, res.clone()); } catch (e) { /* quota */ } } return res; }
// Asked by a guide's page (or a worker of one), not by another page that happens to be in this scope (the maker's phone,
// /<slug>?embed; a name of the maker that starts with this guide's: /pri for /privacy/). Such a page is noted when it opens
// (OTHER: its requests are then left alone at once, never answered); if this worker was stopped and started again since, the
// page is asked for (forGuide) and its request goes to the network as it is, nothing kept. Only for the files kept below.
const OTHER = new Set();
async function forGuide(id) {
  if (SINGLE) return true;
  const c = id && await self.clients.get(id);
  return !!c && (c.type !== 'window' || GUIDE_PATH.isGuidePage(c.url, location.origin));
}

self.addEventListener('fetch', e => {
  const req = e.request; if (OLD || req.method !== 'GET') return;
  const u = new URL(req.url);
  // A guide's pages open the app; a file opened on its own (licenses.txt, from the credits page) is that file, kept below.
  if (req.mode === 'navigate' && u.origin === location.origin && (SINGLE ? !/\.(?!html?$)\w+$/i.test(u.pathname) : GUIDE_PATH.isGuidePage(u.href, location.origin))) {
    e.respondWith((async () => {
      try { const r = await fetch(req); if (r.ok) (await caches.open(SHELL)).put(PAGE, r.clone()); return r; }
      catch (err) { return (await caches.match(PAGE)) || Response.error(); }
    })());
    return;
  }
  if (!SINGLE && req.mode === 'navigate') { if (e.resultingClientId) { if (OTHER.size > 500) OTHER.clear(); OTHER.add(e.resultingClientId); } return; }
  if (OTHER.has(e.clientId)) return;
  const same = ours(u);
  const photo = KEEP_HOST.test(u.hostname) && (u.hostname.endsWith('jsdelivr.net') || u.pathname.includes('/storage/v1/object/public/guide-assets/'));
  if (same || photo) {   // in SINGLE also a file opened as a page of its own (licenses.txt)
    e.respondWith((async () => {
      if (!await forGuide(e.clientId)) return fetch(req);
      const cache = await caches.open(FILES), hit = await cache.match(req);
      if (hit) return hit;
      try { return await putOk(cache, req, await fetch(req)); } catch (err) { return hit || Response.error(); }
    })());
  }
});

self.addEventListener('message', e => {
  if (OLD || !e.data || e.data.type !== 'keep') return;
  e.waitUntil((async () => {
    const cache = await caches.open(FILES);
    for (const url of e.data.urls || []) {
      let u; try { u = new URL(url); } catch (err) { continue; }
      const ok = ours(u) || (KEEP_HOST.test(u.hostname) && (u.hostname.endsWith('jsdelivr.net') || u.pathname.includes('/storage/v1/object/public/guide-assets/')));
      if (!ok || await cache.match(url)) continue;
      try { await putOk(cache, url, await fetch(url, { mode: u.origin === location.origin ? 'same-origin' : 'no-cors' })); } catch (err) { /* offline now */ }
    }
  })());
});
