/* ---------- Navigation between steps ----------
   Desktop: a rail with every step and its status, always visible next to the page.
   Phone: a bottom bar with Back, "3 of 15" (opens the full list) and Done / Next.
   The browser back button works too: every step has its own address (#look, #rubbish…). */
const STATUS_ICON = { pre: '<i class="pre" aria-hidden="true"></i>', done: CHECK, chk: '<i class="half" aria-hidden="true"></i>', new: '<i class="ring" aria-hidden="true"></i>' };
const stepsOrder = () => [...flowMods(), ...readyMods()].map(m => m.id).concat('send');   // the path: what needs the host, then what we filled in, then Review
const titleOf = id => id === 'send' ? 'Review and send' : (MODULES.find(m => m.id === id) || {}).title;
function stepListHTML(cur){
  if (CM.on) return cmStepList(cur);   // once the guide exists, the steps edit the guide (editor.js)
  const mods = visible();
  const item = (m) => { const s = statusOf(m); return `<a class="si s-${s.k}" href="#${m.id}"${m.id === cur ? ' aria-current="step"' : ''} style="--tc:${m.tc}"><span class="sic">${STATUS_ICON[s.k]}</span><span class="st">${esc(m.title)}</span><span class="sl">${esc(s.k === 'new' && !needsYou(m) && s.label === 'Start' ? '' : s.label)}</span></a>`; };
  const miss = sendMissing().length;
  const flow = flowMods(), left = flow.filter(m => statusOf(m).k !== 'done').length, unread = readyMods().filter(m => statusOf(m).k === 'pre').length;
  return `<div class="si-guide"><b>${esc(v('guideName') || v('placeName') || 'Your guide')}</b><small>${A._draftAt ? '<a href="#yours">See your guide</a>' : 'Your listing is not loaded yet'}</small></div>
    <p class="sg">Needs you${left ? ` · ${left} left` : ''}</p>${flow.map(item).join('')}
    <p class="sg">Filled in for you${unread ? ` · ${unread} to review` : ''}</p>${mods.filter(m => !needsYou(m)).map(item).join('')}
    <p class="sg">Finish</p><a class="si s-${miss ? 'new' : 'done'} send" href="#send"${cur === 'send' ? ' aria-current="step"' : ''}><span class="sic">${I.send}</span><span class="st">Review and send</span><span class="sl">${miss ? miss + ' left' : 'Ready'}</span></a>`;
}
function railHTML(cur){ return `<aside class="rail" aria-label="All steps"><nav>${stepListHTML(cur)}</nav></aside>`; }
function navbarHTML(cur){
  if (CM.on) return cmNavbar(cur);
  const order = stepsOrder(), i = order.indexOf(cur), m = MODULES.find(x => x.id === cur);
  const prev = order[i - 1], next = order[i + 1];
  let main = '';
  if (m && !needsYou(m)) main = next ? `<a class="nb primary" href="#${next}" data-passed="${m.id}"><span>Next</span>${ARROW}</a>` : '';   // filled in from the listing: nothing to press
  else if (m) {
    const s = statusOf(m), miss = missingOf(m).length, answered = !ANSWERED[m.id] || ANSWERED[m.id]();
    if (s.k === 'done') main = next ? `<a class="nb primary" href="#${next}"><span>Next</span>${ARROW}</a>` : '';
    else if (!miss && (answered || s.k === 'pre')) main = `<button class="nb primary" type="button" data-donenext="${m.id}"><span>${s.k === 'pre' ? 'Looks right' : 'Done'}${next ? ', next' : ''}</span>${next ? ARROW : CHECK}</button>`;
    else main = next ? `<a class="nb" href="#${next}"><span>${miss ? 'Skip for now' : 'Later'}</span>${ARROW}</a>` : '';   // leaving it for later never marks it done
  }
  return `<div class="nbin">
    ${prev ? `<a class="nb ghost" href="#${prev}" aria-label="Back to ${esc(titleOf(prev))}">${BACK}<span class="hide-s">${esc(titleOf(prev))}</span></a>` : '<span></span>'}
    <button class="nb count" type="button" id="openSteps" aria-haspopup="dialog"><b>${i + 1}</b> of ${order.length}<i class="chev" aria-hidden="true"></i></button>
    ${main || '<span></span>'}</div>`;
}
// A step filled in for the host, passed with Next, has been looked at: it gets the tick and "Checked" even when it is
// empty and optional, so the list reads finished from the top; an empty circle means "not been here yet" (Yohann, 25 Nov 2026).
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('[data-passed]'); if (!a) return;
  const id = a.dataset.passed; if ((A._done || {})[id]) return;
  A._done = { ...(A._done || {}), [id]: true }; log('done', id); queueSave();
});
function refreshNav(){
  const r = route(), nb = document.getElementById('navbar'); if (nb) nb.innerHTML = navbarHTML(r);
  const rail = document.querySelector('.rail nav'); if (rail) { const keep = rail.parentElement.scrollTop; rail.innerHTML = stepListHTML(r); rail.parentElement.scrollTop = keep; fixRail(); }
}
function openSteps(){
  const o = document.createElement('div'); o.className = 'sheet';
  o.innerHTML = `<div class="sheet-card" role="dialog" aria-modal="true" aria-label="All steps"><div class="sheet-h"><b>All steps</b><button type="button" class="sheet-x" aria-label="Close">×</button></div><nav>${stepListHTML(route())}</nav></div>`;
  document.body.appendChild(o); document.body.style.overflow = 'hidden';
  const close = () => { o.remove(); document.body.style.overflow = ''; removeEventListener('hashchange', close); };
  o.addEventListener('click', e => { if (e.target === o || e.target.closest('.sheet-x') || e.target.closest('a')) close(); });
  addEventListener('hashchange', close);
  const c = o.querySelector('[aria-current]'); if (c) c.scrollIntoView({ block: 'center' });
}
function moduleHTML(m){
  if (m.id === 'look') return lookHTML(m);   // one screen of their own (start.js)
  if (m.id === 'nearby') return nearbyHTML(m);
  if (m.id === 'rubbish') return rubbishStepHTML(m);   // the three steps of what only the host knows (start.js)
  if (m.id === 'transport') return transportStepHTML(m);
  if (m.id === 'onlyyou') return knownHTML(m);
  if (m.id === 'listing' && wpOn()) return placeHTML(m);   // no listing link: Where is your house? (start.js), then the first draft
  const s = statusOf(m), miss = missingOf(m);
  return `<div class="split has-phone">${railHTML(m.id)}<div class="col">
    <section class="mhead" style="${tileVars(m)}">
      <div class="row1"><span class="pill ${s.k}">${s.k === 'done' ? CHECK : ''}${esc(s.label)}</span></div>
      <h1>${esc(m.title)}</h1><p>${esc(m.lead)}</p></section>
    <section class="card"><div class="grid">${m.fields.map(field).join('')}</div>
      <div class="foot">
        <p class="todo">${miss.length ? `Still needed: <b>${miss.map(k => esc(NAME(k))).join(', ')}</b>`
          : !needsYou(m) || (m.id === 'guide' && s.k !== 'done') ? (A._draftAt && preKeys(m).length ? 'Filled in from your listing. Change anything that is off: it saves as you type, nothing to press.' : hasContent(m) ? 'Optional. Anything you add here saves as you type.' : 'Optional. Only you know this: a listing does not say it. What you add here saves as you type.')
          : s.k === 'done' ? 'Done. You can still change anything.' : 'Only you know this. Answer it now or later: your guide works without it.'}</p>
        ${(A._done || {})[m.id] && needsYou(m) ? `<div class="row"><button class="btn small" type="button" data-undone="${m.id}">Mark as not done</button></div>` : ''}
      </div></section></div>
    <aside class="side-phone" aria-label="A preview of your guide">${phoneHTML()}${A._draftAt || v('placeName') || v('guideName') ? `<p class="ph-cap">${PREVIEW_CAP}</p>` : '<p>An example for now: load your listing and it becomes your guide</p>'}</aside></div>`;
}
function sendHTML(){
  const miss = sendMissing(), open = visible().filter(m => ['pre', 'new', 'chk'].includes(statusOf(m).k) && !['Optional', 'Searching'].includes(statusOf(m).label));   // Attractions still searching is not the host's to do (runtime.js statusOf)
  // Places picked on Google with no words of the host's that name them (psPick in start.js, q empty, as "bow" for Bowling El
  // Vendrell): the build names them from our own directory, and one it cannot name waits in the editor. A pick whose typed
  // words name it (q) is named for sure, so it is not listed (8 Dec 2026).
  const nameless = [['favEat', 'favourites'], ['favNight', 'nightlife'], ['favDo', 'nearby']].filter(([k]) => (Array.isArray(A[k]) ? A[k] : []).some(r => r && r.gid && !String(r.p || '').trim() && !String(r.q || '').trim()))
    .map(([, id]) => visible().find(m => m.id === id)).filter(Boolean);
  // The same three columns as every step, the phone included: a host about to send sees the first draft of what they send.
  return `<div class="split has-phone">${railHTML('send')}<div class="col">
    <section class="mhead" style="--tc:var(--ink);--ti:var(--paper);--sh:var(--sun)">
      <h1>Review and send</h1><p>We build your guide from your answers. You can change anything afterwards.</p></section>
    <section class="card">
      <div id="rvMore">${moreNote()}</div>
      ${nameless.length ? `<div class="rv-open rv-nn"><b>Places we will name for you</b><p class="hint">You picked these on the map without typing a name: we find their names when we build your guide, and any we cannot find waits in your editor.</p><div class="rv-links">${nameless.map(m => `<a href="#${m.id}">${esc(m.title)}</a>`).join('')}</div></div>` : ''}
      ${open.length ? `<div class="rv-open"><b>Still worth a look</b><div class="rv-links">${open.map(m => `<a href="#${m.id}">${esc(m.title)}</a>`).join('')}</div></div>` : ''}
      <div class="grid">${field('slug')}
        <label class="f full" style="flex-direction:row;gap:10px;align-items:flex-start"><input type="checkbox" data-check="consent"${A.consent ? ' checked' : ''} style="width:20px;height:20px;margin-top:2px;flex:none"><span>${CONSENT_TEXT}</span></label></div>
      <div class="foot">${miss.length ? `<p class="todo">Before sending: <b>${miss.map(esc).join(', ')}</b></p>` : '<p class="todo"></p>'}
        <p id="sendState"></p>
        <div class="row"><button class="btn" type="button" id="openPreview">${I.eye.replace('stroke-width="2.2"','stroke-width="2.2" width="17" height="17"')}Preview my guide</button><button class="btn primary" type="button" id="send"${miss.length ? ' disabled' : ''}>${I.send.replace('stroke-width="2.2"','stroke-width="2.2" width="17" height="17"')}Send to build my guide</button></div></div>
    </section><div class="resetrow"><button class="btn small" type="button" id="resetAll">Start over</button><p>Erases everything on this device and begins again from the first step. Anything you already sent to us stays with us.</p></div></div>
    <aside class="side-phone" aria-label="A preview of your guide">${phoneHTML()}${A._draftAt || v('placeName') || v('guideName') ? `<p class="ph-cap">${PREVIEW_CAP}</p>` : '<p>An example for now: load your listing and it becomes your guide</p>'}</aside></div>`;
}

// Keep the current step visible in the left list, whatever re-drew it.
function fixRail(){
  railFit();
  const rail = document.querySelector('.rail'), cur = rail && rail.querySelector('[aria-current]'); if (!cur) return;
  const rr = rail.getBoundingClientRect(), cr = cur.getBoundingClientRect();
  if (cr.top < rr.top + 8 || cr.bottom > rr.bottom - 8) rail.scrollTop += (cr.top - rr.top) - (rail.clientHeight - cur.clientHeight) / 2;
  railEdges();
}
// The list of steps never goes under the bottom bar: it is as tall as the room between where it starts (under the header,
// or the top of the window once it sticks there) and the bar, and scrolls inside it when it is longer (the editor's 16
// steps at 860 px). Driven by the page's scroll, no transition. A soft fade marks the edge that has more (railEdges).
function railFit(){
  const rail = document.querySelector('.rail'); if (!rail || !rail.offsetParent) return;
  const nb = document.getElementById('navbar'), bar = nb && !nb.hidden ? nb.getBoundingClientRect().top : innerHeight;
  const top = Math.max(rail.getBoundingClientRect().top, parseFloat(getComputedStyle(rail).top) || 0);
  const h = Math.max(160, Math.floor(bar - top - 14)) + 'px'; if (rail.style.maxHeight !== h) rail.style.maxHeight = h;
}
function railEdges(){
  const rail = document.querySelector('.rail'); if (!rail) return;
  rail.classList.toggle('more-up', rail.scrollTop > 2);
  rail.classList.toggle('more-down', rail.scrollTop + rail.clientHeight < rail.scrollHeight - 2);
}
{ let q = 0; const fit = () => { if (q) return; q = requestAnimationFrame(() => { q = 0; railFit(); railEdges(); }); };
  addEventListener('scroll', fit, { passive: true }); addEventListener('resize', fit);
  document.addEventListener('scroll', e => { if (e.target.classList && e.target.classList.contains('rail')) railEdges(); }, { passive: true, capture: true }); }
