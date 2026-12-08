/* ---------- Dictation on every text box (Yohann, 8 Dec 2026: "we didn't add the voice dictation for all of the text fields,
   which would make it a lot easier to fill") ----------
   The browser's own speech recognition (SpeechRecognition, webkitSpeechRecognition): where the browser has none, nothing
   is shown at all. One piece on its own, by event delegation: every textarea of the builder and the editor (cards and
   dialogs too, and those drawn later) gets a microphone button in its bottom right corner, inside the field's box, and the
   field a padding on its right so that typed text never runs under it. Single-line fields get it only when they hold a
   sentence of the host's (DZ_LINE: a comment on a place, a tip on a station, a line under a name), never a name, a link,
   a time, a number, a search or the listing link.
   Tap: it listens (the button pressed, aria-pressed, "Dictate" / "Stop dictating"); words appear live at the caret, the
   words not yet sure replaced as they firm up, a space added where needed, a capital at the start of an empty field or a
   new sentence. Tap again, Escape, leaving the field or the recognition ending stops it. One field listens at a time.
   Every change fires the field's own input event (and change when it stops), so autosave and the phone preview behave as
   when typing. The language is the one the host writes in: the language being edited for a text of the guide in the
   editor (CM.lang), else the maker's (UIL). Microphone refused: one quiet line under the field, no dialog. Nothing heard:
   it just stops. Checks: group `dictation` (onboarding-site/test/check.mjs), with a fake recognition. */
const DZ_SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
// The full tags the recognition is asked for, by the languages of the maker and of a guide.
const DZ_TAG = { en: 'en-GB', es: 'es-ES', fr: 'fr-FR', ca: 'ca-ES', de: 'de-DE', nl: 'nl-NL' };
// Single-line fields that hold a sentence of the host's: the comment on a place kept in the swipe game, the tip on a
// station, and in the editor a line under a name, a description, a note of hours or price written on one line.
const DZ_LINE = 'input[data-swc], input.tf-tip, input[data-p$="/sub"], input[data-p$="/taxiSub"], input[data-p$="/what"], input[data-p$="/description"], input[data-p$="/hours"], input[data-p$="/priceNote"], input[data-p$="/summary"]';
const DZ_SEL = 'textarea, ' + DZ_LINE;
const DZ_MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>';
const DZ = { on: null };   // the one session listening: { f: field, b: button, rec, pre, post, done, mid, v0 }
const dzOk = f => f && f.isConnected && !f.disabled && !f.readOnly && !f.hasAttribute('data-nodict') && (f.nodeName === 'TEXTAREA' || f.type === 'text');
function dzLang(f) {
  const ed = typeof CM !== 'undefined' && CM.on && f.dataset && (f.dataset.t === 'i18n' || f.dataset.ol !== undefined || f.dataset.fdk !== undefined) && CM.lang;
  const l = ed && DZ_TAG[ed] ? ed : typeof UIL === 'string' ? UIL : 'en';
  return DZ_TAG[l] || DZ_TAG.en;
}
// The button beside its field (its next sibling: out of the flow, nothing around it moves), placed on the field's bottom
// right corner by measure, inside the field's parent (made a positioned box when it is not one).
function dzAttach(f) {
  if (f.__dz && f.__dz.isConnected) return dzPlace(f);
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'dz-b' + (f.nodeName === 'TEXTAREA' ? '' : ' line'); b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', 'Dictate'); b.title = 'Dictate';
  b.innerHTML = DZ_MIC; b.__dzf = f; f.__dz = b; f.classList.add('dz-f');
  const host = f.parentElement; if (host && getComputedStyle(host).position === 'static') host.classList.add('dz-host');
  f.insertAdjacentElement('afterend', b);
  if (DZ_RO) { DZ_RO.observe(f); if (host) DZ_RO.observe(host); }
  dzPlace(f);
}
function dzPlace(f) {
  const b = f.__dz; if (!b) return;
  const shown = !!f.getClientRects().length && getComputedStyle(f).visibility !== 'hidden';
  b.hidden = !shown; const host = b.offsetParent; if (!shown || !host) return;
  const r = f.getBoundingClientRect(), h = host.getBoundingClientRect(), w = b.offsetWidth, bh = b.offsetHeight, line = f.nodeName !== 'TEXTAREA';
  const right = line ? 4 : 8, bottom = line ? Math.max(0, (r.height - bh) / 2) : 6;   // a line's button in its middle; a box's clear of its resize corner
  b.style.left = Math.round(r.right - h.left - host.clientLeft + host.scrollLeft - w - right) + 'px';
  b.style.top = Math.round(r.bottom - h.top - host.clientTop + host.scrollTop - bh - bottom) + 'px';
}
const DZ_RO = DZ_SR && typeof ResizeObserver === 'function' ? new ResizeObserver(es => { for (const e of es) { const t = e.target; if (t.__dz) dzPlace(t); else t.querySelectorAll(':scope > .dz-f').forEach(dzPlace); } }) : null;
let dzQueued = false;
function dzScan() {
  dzQueued = false;
  for (const f of document.querySelectorAll(DZ_SEL)) if (dzOk(f)) dzAttach(f);
  for (const b of document.querySelectorAll('.dz-b')) if (!b.__dzf || !b.__dzf.isConnected || b.previousElementSibling !== b.__dzf) { if (b.__dzf) { b.__dzf.__dz = null; b.__dzf.classList.remove('dz-f'); } b.remove(); }
  if (DZ.on && !DZ.on.f.isConnected) dzStop();
}
const dzSoon = () => { if (!dzQueued) { dzQueued = true; requestAnimationFrame(dzScan); } };
// The words, as the field holds them now: what was there before the caret, a space, the sure words, the words not yet sure, a
// space, what was after. A capital at the start of an empty field or of a new sentence.
function dzWrite(s) {
  const f = s.f, said = [s.done, s.mid].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  if (!said && !s.wrote) return;
  let t = said;
  if (t && (!s.pre.trim() || /[.!?¿¡]\s*$|\n\s*$/.test(s.pre))) t = t.charAt(0).toLocaleUpperCase(s.lang) + t.slice(1);
  const a = t && s.pre && !/[\s(«“¿¡]$/.test(s.pre) ? ' ' : '', z = t && s.post && !/^[\s.,;:!?)»”]/.test(s.post) ? ' ' : '';
  const v = s.pre + a + t + z + s.post;
  if (v === f.value) return;
  f.value = v; s.wrote = true; s.mine = v;
  const at = (s.pre + a + t).length; try { f.setSelectionRange(at, at); } catch (e) { /* a field that has no caret */ }
  f.dispatchEvent(new Event('input', { bubbles: true }));
}
function dzStart(f) {
  if (DZ.on) dzStop();
  const b = f.__dz; if (!b) return;
  if (document.activeElement !== f) { f.focus({ preventScroll: true }); try { const n = f.value.length; f.setSelectionRange(n, n); } catch (e) { /* no caret */ } }
  const a = f.selectionStart ?? f.value.length, z = f.selectionEnd ?? a;
  const rec = new DZ_SR(), s = DZ.on = { f, b, rec, pre: f.value.slice(0, a), post: f.value.slice(z), done: '', mid: '', v0: f.value, lang: dzLang(f), wrote: false, mine: f.value, base: 0, res: null };
  rec.lang = s.lang; rec.continuous = true; rec.interimResults = true;
  rec.onresult = e => {
    if (DZ.on !== s) return;
    let done = '', mid = ''; s.res = e.results;
    for (let i = s.base; i < e.results.length; i++) { const r = e.results[i], x = String((r[0] || {}).transcript || '').trim(); if (!x) continue; if (r.isFinal) done += (done ? ' ' : '') + x; else mid += (mid ? ' ' : '') + x; }
    s.done = done; s.mid = mid; dzWrite(s);
  };
  rec.onerror = e => { if (DZ.on !== s) return; if (e && /not-allowed|service-not-allowed/.test(e.error)) dzRefused(f, true); dzStop(); };
  rec.onend = () => { if (DZ.on === s) dzStop(); };
  dzRefused(f, false);
  b.setAttribute('aria-pressed', 'true'); b.setAttribute('aria-label', 'Stop dictating'); b.title = 'Stop dictating'; b.classList.add('on');
  try { rec.start(); } catch (e) { dzStop(); }
}
function dzStop() {
  const s = DZ.on; if (!s) return;
  DZ.on = null;
  try { s.rec.onresult = s.rec.onerror = s.rec.onend = null; s.rec.stop(); } catch (e) { /* already stopped */ }
  if (s.mid) { s.done = [s.done, s.mid].filter(Boolean).join(' '); s.mid = ''; }   // what was heard last stays as heard
  if (s.f.isConnected) { dzWrite(s); if (s.f.value !== s.v0) s.f.dispatchEvent(new Event('change', { bubbles: true })); }
  if (s.b.isConnected) { s.b.setAttribute('aria-pressed', 'false'); s.b.setAttribute('aria-label', 'Dictate'); s.b.title = 'Dictate'; s.b.classList.remove('on'); }
}
// Microphone refused: one short quiet line under the field, gone at the next try.
function dzRefused(f, on) {
  const b = f.__dz, x = b && b.nextElementSibling && b.nextElementSibling.classList.contains('dz-no') ? b.nextElementSibling : null;
  if (!on) { if (x) x.remove(); return; }
  if (x || !b) return;
  const p = document.createElement('p'); p.className = 'hint dz-no'; p.setAttribute('role', 'status'); p.textContent = 'Allow the microphone in your browser to dictate.';
  b.insertAdjacentElement('afterend', p); dzPlace(f);
}
if (DZ_SR) {
  const st = document.createElement('style');
  st.textContent = `.dz-host{position:relative}
.dz-f{--dz:36px}
textarea.dz-f{padding-right:calc(var(--dz) + 16px)!important}
input.dz-f{padding-right:calc(var(--dz) + 10px)!important}
.dz-b{position:absolute;left:0;top:0;z-index:1;width:var(--dz,36px);height:var(--dz,36px);display:grid;place-items:center;padding:0;margin:0;border:0;border-radius:50%;background:transparent;color:var(--muted,#5b6472);cursor:pointer;-webkit-tap-highlight-color:transparent}
.dz-b svg{width:20px;height:20px}
.dz-b:hover{background:color-mix(in srgb,currentColor 10%,transparent);color:var(--ink,#121212)}
.dz-b:focus-visible{outline:2px solid var(--ink,#121212);outline-offset:1px}
.dz-b.on{background:var(--tomato,#D52B1E);color:#fff}
.dz-b[hidden]{display:none}
.dz-no{margin:6px 0 0}
@media (pointer:coarse),(max-width:520px){.dz-f{--dz:44px}.dz-b{--dz:44px}}`;
  document.head.appendChild(st);
  const dzOurs = n => n.nodeType !== 1 || n.classList.contains('dz-b') || n.classList.contains('dz-no');
  new MutationObserver(recs => { if (recs.some(r => [...r.addedNodes].some(n => !dzOurs(n)) || [...r.removedNodes].some(n => n.nodeType === 1))) dzSoon(); }).observe(document.documentElement, { childList: true, subtree: true });
  addEventListener('resize', () => document.querySelectorAll('.dz-f').forEach(dzPlace));
  document.addEventListener('toggle', dzSoon, true);   // a card opened: its fields are seen now
  // The button keeps the focus in its field (a tap would otherwise leave it, which stops the listening).
  document.addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('.dz-b')) e.preventDefault(); }, true);
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.dz-b'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const f = b.__dzf; if (!dzOk(f)) return;
    if (DZ.on && DZ.on.f === f) { dzStop(); f.focus({ preventScroll: true }); } else dzStart(f);
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && DZ.on && (e.target === DZ.on.f || e.target === DZ.on.b)) { e.preventDefault(); e.stopPropagation(); dzStop(); } }, true);
  // Leaving the field stops it (its own button excepted: the keyboard's way to stop it).
  document.addEventListener('focusout', e => { const s = DZ.on; if (s && e.target === s.f && e.relatedTarget !== s.b) dzStop(); }, true);
  // The host typing while it listens: what is in the field is theirs, the next words go where the caret is.
  document.addEventListener('input', e => { const s = DZ.on; if (!s || e.target !== s.f || s.f.value === s.mine) return;
    const a = s.f.selectionStart ?? s.f.value.length; s.pre = s.f.value.slice(0, a); s.post = s.f.value.slice(s.f.selectionEnd ?? a); s.done = s.mid = ''; s.mine = s.f.value;
    s.base = s.res ? s.res.length : 0; }, true);   // the words heard so far are in the field as it stands: never written again
  dzSoon();
}
