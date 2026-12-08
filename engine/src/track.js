// Which parts of a guide guests open, counted by Umami Cloud (Yohann, 2 Dec 2026: a third party first, and "module-based,
// not URL-based": Markets is Markets in every guide, so we see from which countries people open which part and what they
// open next). Rules and what is sent: docs/analytics.md.
// One "page" per part opened, named by the part (/guide/markets), never by the guide's address; the guide's own name goes
// along as Umami's tag, to count per guide. Umami sets no cookie, keeps nothing on the phone and no network address; its
// data is in the EU (terms and data processing agreement read 2 Dec 2026). Nothing here names a guest.
// This file is the only place that knows Umami: another counter later means changing this file only.
import { SECTIONS, SITE } from './content.js';
import { lang } from './i18n.js';

// Umami's id of the one website of its free plan (public, it is in the page of every site that uses Umami). Market Market
// uses the same one (Yohann, 8 Dec 2026: free, not Pro; the free plan holds one website, 100,000 events a month, kept
// 6 months): in Umami a guide's pages are told apart by their address, hellohouse.guide, and their path, /guide/<part>.
// Empty: no script is loaded and nothing is sent. VITE_UMAMI_ID stands in for the check (engine/scripts/track-check.mjs:
// a test id, or empty for a build that counts nothing).
const WEBSITE = import.meta.env.VITE_UMAMI_ID ?? '75bd4802-5b44-42c4-8cef-2123fd3048b3';
// Only the live addresses count: never localhost, a test copy or a deploy preview. The script is not even asked for elsewhere.
const HOSTS = ['hellohouse.guide'];
const SCRIPT = 'https://cloud.umami.is/script.js';
// The credits page says it only where it is true (views/credits.js): a build with no id counts nothing.
export const COUNTS = !!WEBSITE;

// A part's name, the same in every guide and every language: a section by what it is (its id is the generator's, the
// same in every guide; a section this list does not know is named by its kind), the other screens by their own name.
const NAMES = { house: 'house-page', message: 'house-guide', garbage: 'rubbish', emergency: 'emergencies', transport: 'getting-around',
  markets: 'markets', restaurants: 'eat-and-drink', todo: 'things-to-do', nightlife: 'nightlife', events: 'events' };
const VIEWS = { home: 'home', markets: 'markets', map: 'map', place: 'home-card', more: 'more', credits: 'credits' };
export function partOf(r, sections = SECTIONS) {
  if (r.view !== 'section') return VIEWS[r.view] || 'other';
  const s = sections.find(x => x.id === r.id);
  return !s ? 'other' : NAMES[s.id] || 'other-' + (s.kind || 'info');
}

// Who is not a guest: the maker's phone preview (?embed), a host's preview (?preview), a look at a colour world (?world),
// a host signed in on this device (their session is in this site's storage), a check script or another automated browser.
// Our own devices: Umami's own switch, typed once in the browser's console on each live address:
// localStorage.setItem('umami.disabled', 1).
function counted() {
  if (!WEBSITE || !HOSTS.includes(location.hostname) || navigator.webdriver) return false;
  const q = new URLSearchParams(location.search);
  if (q.has('embed') || q.has('preview') || q.has('world')) return false;
  try { if (localStorage.getItem('porta-auth-v1')) return false; } catch (e) { /* storage blocked: a guest */ }
  return true;
}

// The guide's name: its address hellohouse.guide/<slug> (2 Dec 2026; /g/<slug> in a copy kept from before), else the site's own.
const guide = () => import.meta.env.VITE_GUIDE_SLUG || (location.pathname.match(/^\/(?:g\/)?([^/]+)\/?$/) || [])[1] || SITE.slug || '';
const queue = [];
let on = null, last = '', first = true;
const ready = () => typeof window.umami?.track === 'function';
function flush() { while (queue.length) { try { queue.shift()(); } catch (e) { /* counting never breaks the guide */ } } }
function send(f) {
  if (on == null) {
    on = counted();
    if (on) {
      // The script counts nothing on its own (auto-track off): the guide's address says nothing about the part shown.
      const s = document.createElement('script');
      s.defer = true; s.src = SCRIPT;
      s.dataset.websiteId = WEBSITE; s.dataset.autoTrack = 'false'; s.dataset.domains = HOSTS.join(','); s.dataset.tag = decodeURIComponent(guide()).toLowerCase().slice(0, 50);
      s.addEventListener('load', flush);   // offline or blocked: it never loads, and what waits is dropped with the page
      document.head.appendChild(s);
    }
  }
  if (!on) return;
  queue.push(f);
  if (ready()) flush();
}

// A screen of the guide is shown (main.js, route): one page view when the part changes, not when a filter or a pin does.
export function seen(r) {
  let part;
  try { part = partOf(r); } catch (e) { return; }
  if (part === last) return;
  last = part;
  const start = first; first = false;
  // The first one keeps where the guest came from (another site's address, as the browser gives it); the next ones have none.
  send(() => window.umami.track(p => ({ ...p, url: '/guide/' + part, title: part, referrer: start ? p.referrer : '' })));
  // Once a visit: the guide's language, and whether it was opened from the home screen (installed).
  // Sent as a payload of its own, so it too is named by the part and not by the guide's address.
  if (start) send(() => window.umami.track(p => ({ ...p, url: '/guide/' + part, title: part, referrer: '', name: 'guide-open',
    data: { lang, installed: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true } })));
}
