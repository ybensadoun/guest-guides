// The language button's menu (1 Dec 2026, after Yohann saw a desktop browser's own list open from it: "absolutely awful").
// One menu for every page of every guide, in the guide's look: the round button (#langs, in index.html and viewer.html)
// stays exactly as it was; a tap opens a list under it, one row per language of the guide, each in its own language,
// the current one ticked. It closes on a choice, a tap outside, Escape, Tab and the phone's back gesture: opening adds one
// history entry (so back closes it, as the back arrow equals the gesture) and every other way of closing takes that entry
// away again, so nothing is left behind. Inside a frame (the viewer's ?embed) it adds none: the page's back stays the page's.
// Choosing does what the old select did (main.js passes that function). No transition: it is shown or not.
import { t, lang, LANGS, LANG_NAMES } from './i18n.js';

const TICK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const IN_FRAME = (() => { try { return window.parent !== window; } catch (e) { return true; } })();

export function langMenu(btn, choose) {
  // One language: nothing to choose, no button.
  if (LANGS.length < 2) { btn.hidden = true; return { sync() {} }; }
  const scrim = document.createElement('div');
  scrim.className = 'langscrim'; scrim.hidden = true;
  const menu = document.createElement('div');
  menu.className = 'langmenu'; menu.id = 'langMenu'; menu.setAttribute('role', 'menu'); menu.hidden = true;
  document.body.append(scrim, menu);
  btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-controls', 'langMenu'); btn.setAttribute('aria-expanded', 'false');
  let open = false, pushed = false, waiting = false, pending = null;
  const rows = () => [...menu.querySelectorAll('[role="menuitemradio"]')];

  function sync() {
    btn.setAttribute('aria-label', `${t('langLabel')}, ${LANG_NAMES[lang] || lang.toUpperCase()}`);
    menu.setAttribute('aria-label', t('langLabel'));
    if (open) return;
    menu.innerHTML = LANGS.map(l => `<button type="button" role="menuitemradio" tabindex="-1" lang="${l}" data-l="${l}" aria-checked="${l === lang}"${l === lang ? ' aria-current="true"' : ''}><span>${LANG_NAMES[l] || l.toUpperCase()}</span>${l === lang ? TICK : ''}</button>`).join('');
  }
  // Under the button, its right edge on the button's, kept inside the screen (or the frame).
  function place() {
    const r = btn.getBoundingClientRect(), W = document.documentElement.clientWidth, H = window.innerHeight;
    const top = Math.round(r.bottom + 8);
    menu.style.top = top + 'px';
    menu.style.right = Math.max(8, Math.round(W - r.right)) + 'px';
    menu.style.maxHeight = Math.max(120, H - top - 8) + 'px';
  }
  function show() {
    if (open) return;
    sync(); open = true;
    scrim.hidden = false; menu.hidden = false; place();
    btn.setAttribute('aria-expanded', 'true');
    if (!IN_FRAME) { history.pushState({ ...(history.state || {}), langMenu: 1 }, '', location.href); pushed = true; }
    (rows().find(b => b.dataset.l === lang) || rows()[0]).focus({ preventScroll: true });
    addEventListener('resize', place);
  }
  function hideNow() {
    open = false; scrim.hidden = true; menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    removeEventListener('resize', place);
  }
  const apply = () => { const l = pending; pending = null; if (l && l !== lang) choose(l); };
  // Closed by us (a choice, outside, Escape, Tab): the entry it added goes, then the choice is applied on the entry it was opened on.
  function close(l) {
    if (!open) return;
    pending = l || null;
    hideNow();
    btn.focus({ preventScroll: true });
    if (pushed) { pushed = false; waiting = true; history.back(); } else apply();
  }
  addEventListener('popstate', () => {
    if (pushed) { pushed = false; pending = null; hideNow(); btn.focus({ preventScroll: true }); }   // the back gesture
    else if (waiting) { waiting = false; apply(); }
  });

  btn.addEventListener('click', () => open ? close() : show());
  btn.addEventListener('keydown', e => { if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); show(); } });
  scrim.addEventListener('click', e => { e.preventDefault(); close(); });
  menu.addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (b) { e.preventDefault(); close(b.dataset.l); } });
  menu.addEventListener('keydown', e => {
    const rs = rows(), i = rs.indexOf(document.activeElement);
    const go = j => { e.preventDefault(); rs[(j + rs.length) % rs.length].focus(); };
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(rs.length - 1);
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') close();   // focus is back on the button, so Tab carries on from there
  });
  return { sync };
}
