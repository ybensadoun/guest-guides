/* ---------- What the place offers (amenities): one list for the builder, the listing read and the House page ----------
   AMENS is engine/src/amenities.json (build.py puts it in): groups and items, each named in six languages, with Airbnb's
   own codes. A.amenities holds item ids, plus the host's own words for anything the list does not have. Old answers held
   the builder's former English chips ("BBQ", "Washing machine"): amenIds turns those into ids too.
   The host's own words can be added inside a group (Yohann, 27 Nov 2026: "in the 'bathroom' it showed 'beach towels' and
   I just want 'towel'"): A.amenIn keeps the group of each, { words: group id }, and the House page lists them there. */
const AM_BY = Object.fromEntries(AMENS.items.map(x => [x.id, x]));
const AM_CODE = Object.fromEntries(AMENS.items.flatMap(x => (x.ab || []).map(c => [c, x.id])));
// The kinds of an item ("of" in the list: a gas, an electric and an induction hob are kinds of hob), by the item's id.
const AM_KINDS = {}; for (const x of AMENS.items) if (x.of) (AM_KINDS[x.of] = AM_KINDS[x.of] || []).push(x);
const amFold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
const AM_WORDS = new Map();
for (const x of AMENS.items) for (const w of [...Object.values(x.t), ...(x.k && x.k !== '-' ? x.k.split(',') : [])]) if (!AM_WORDS.has(amFold(w))) AM_WORDS.set(amFold(w), x.id);
const amOld = x => x.k === '-';   // an old builder choice: kept when chosen, never offered
// An amenity is named as the listing names it (Yohann, 27 Nov 2026: Airbnb said "Cocina de gas", the maker "Placa de
// cocina"): when the listing's words say which kind of the item it is, that kind is taken, if they name one kind only.
function amenKind(id, s){
  const f = amFold(s), ks = (AM_KINDS[id] || []).filter(x => new RegExp(x.rx).test(f));
  return ks.length === 1 ? ks[0].id : id;
}
// A listing's words in any of the six languages ("Free washer – In unit", "Lavadora en el alojamiento (Gratis)", "50-inch
// HDTV", "Cocina de gas de acero inoxidable de Bosch") or an old choice ("BBQ") to an item, else ''.
function amenMatch(s){
  const full = amFold(s), head = full.split(/:|\s[–-]\s|\(|,/)[0].trim();
  const loose = head.replace(/^((free|private|shared|indoor|outdoor|in-unit|heated) )+/, '').replace(/^\d+[- ]?inch /, '').replace(/^(.* )?stainless steel /, '').replace(/ (de \d+ pulgadas|en el (alojamiento|edificio)|de acero inoxidable( de .+)?)$/, '');
  for (const w of [full, head, loose]) if (AM_WORDS.has(w)) return amenKind(AM_WORDS.get(w), full);
  return '';
}
const amenBase = id => (AM_BY[id] || {}).of || id;   // the item a kind is a kind of, else the item
const amenIds = list => [...new Set((Array.isArray(list) ? list : []).map(x => AM_BY[x] ? x : amenMatch(x) || String(x || '').trim()).filter(Boolean))];
const amenNow = () => amenIds(A.amenities);
// Names in the maker's language (i18n.js), straight from the list: the page's translator leaves them alone.
const amT = t => t[UIL] || t.en;
const amenName = x => AM_BY[x] ? amT(AM_BY[x].t) : x;
// In the phone, the guide's own language.
const amenGuideName = x => AM_BY[x] ? AM_BY[x].t[A.sourceLang || UIL] || AM_BY[x].t.en : x;
// The first ones guests see on the House page: the most asked for, then the rest in list order.
const amenKey = ids => [...ids.filter(x => (AM_BY[x] || {}).top).sort((a, b) => AM_BY[a].top - AM_BY[b].top), ...ids.filter(x => !(AM_BY[x] || {}).top)];
// From the listing read: every amenity by Airbnb's code when the page gave them (any language), else Claude's picks and
// the listing's own words (the page's language), matched where the list knows them and kept as written where it does not.
function amenFromListing(d){
  const items = Array.isArray(d.amenityItems) ? d.amenityItems : [];
  if (items.length) return amenIds(items.map(i => AM_CODE[i.c] ? amenKind(AM_CODE[i.c], i.t) : amenMatch(i.t) || i.t));
  return amenIds([...((d.draft || {}).amenities || []), ...(Array.isArray(d.amenities) ? d.amenities : [])]);
}

// The host's own words, by the group they were added in ('' for those of "Your own": added there, or before groups took any).
const amOwn = x => !AM_BY[x] || amOld(AM_BY[x]);
const amGroupOf = x => { const g = !AM_BY[x] && A.amenIn && typeof A.amenIn === 'object' ? A.amenIn[x] : ''; return g && AMENS.groups.some(o => o.id === g) ? g : ''; };
const amOwnIn = (now, g) => now.filter(x => amOwn(x) && amGroupOf(x) === g);
const amOwnChip = x => `<span class="am-x"><span translate="no">${esc(amenName(x))}</span><button type="button" data-amdel="${esc(x)}" aria-label="Remove ${esc(amenName(x))}">×</button></span>`;
const AM_OPEN = new Set();   // the groups the host has open: a list drawn again keeps them open
const amCount = (items, on, own = 0) => { const n = items.filter(x => on.has(x.id)).length + own; return n ? `${n} ticked` : ''; };
const amChip = on => x => `<label class="chip"><input type="checkbox" data-amen="${esc(x.id)}"${on.has(x.id) ? ' checked' : ''}><span translate="no">${esc(amT(x.t))}</span></label>`;
function amenHTML(){
  const now = amenNow(), on = new Set(now), own = amOwnIn(now, '');
  const pop = AMENS.items.filter(x => x.top).sort((a, b) => a.top - b.top);
  const groups = AMENS.groups.map(g => ({ g, items: AMENS.items.filter(x => x.g === g.id && !amOld(x)) })).filter(x => x.items.length);
  return `<div class="f full am">
    <label class="lab" for="amQ">Find an amenity</label>
    <input type="search" id="amQ" autocomplete="off" enterkeyhint="search" placeholder="Dishwasher, cot, sea view…">
    <p class="hint" id="amHint">${amHint(now)}</p>
    <div class="am-res" id="amRes" aria-live="polite"></div>
    <h3 class="am-h">Most asked for</h3><div class="chips">${pop.map(amChip(on)).join('')}</div>
    <h3 class="am-h">Everything, by group</h3>
    <div class="am-gs">${groups.map(({ g, items }) => { const mine = amOwnIn(now, g.id); return `<details class="am-g" data-amg="${esc(g.id)}"${AM_OPEN.has(g.id) ? ' open' : ''}><summary><span translate="no">${esc(amT(g.t))}</span><small data-amc="${esc(g.id)}">${amCount(items, on, mine.length)}</small></summary><div class="chips">${items.map(amChip(on)).join('')}${mine.map(amOwnChip).join('')}</div>
      <div class="rm-new am-new"><input type="text" data-amnew="${esc(g.id)}" maxlength="80" placeholder="Something else?" aria-label="Add something else to ${esc(amT(g.t))}"><button class="btn small" type="button" data-amnewadd="${esc(g.id)}">Add</button></div></details>`; }).join('')}</div>
    <h3 class="am-h">Your own</h3>
    ${own.length ? `<div class="chips am-own">${own.map(amOwnChip).join('')}</div>` : ''}
    <div class="rm-new"><input type="text" id="amOwn" maxlength="80" placeholder="Something not in the list" aria-label="Add something not in the list"><button class="btn small" type="button" id="amOwnAdd">Add</button></div>
  </div>`;
}
const amHint = now => `${now.length ? `${now.length} in your guide.` : 'Nothing ticked yet.'} Search, or open a group below.`;
function amenSet(ids){
  if (A._pre && A._pre.amenities) { const p = { ...A._pre }; delete p.amenities; A._pre = p; }   // the host's own choice now, not the listing's
  A.amenities = ids;
  if (A.amenIn && typeof A.amenIn === 'object') { const keep = Object.fromEntries(Object.entries(A.amenIn).filter(([x]) => ids.includes(x))); if (Object.keys(keep).length) A.amenIn = keep; else delete A.amenIn; }   // a group is kept only for words still in the guide
  queueSave(); phoneSoon(); softRefresh();
  const on = new Set(ids);
  document.querySelectorAll('[data-amen]').forEach(c => { c.checked = on.has(c.dataset.amen); });
  document.querySelectorAll('[data-amc]').forEach(s => { s.textContent = amCount(AMENS.items.filter(x => x.g === s.dataset.amc && !amOld(x)), on, amOwnIn(ids, s.dataset.amc).length); });
  const h = document.getElementById('amHint'); if (h) h.textContent = amHint(ids);
}
function amenSearch(){
  const box = document.getElementById('amRes'), inp = document.getElementById('amQ'); if (!box || !inp) return;
  const q = amFold(inp.value), on = new Set(amenNow());
  if (q.length < 2) { box.innerHTML = ''; return; }
  const hits = AMENS.items.filter(x => !amOld(x) && [...Object.values(x.t), ...(x.k ? x.k.split(',') : [])].some(w => amFold(w).includes(q))).slice(0, 12);
  const exact = hits.some(x => Object.values(x.t).some(w => amFold(w) === q));
  box.innerHTML = `${hits.length ? `<div class="chips">${hits.map(amChip(on)).join('')}</div>` : '<p class="hint">Not in the list.</p>'}
    ${exact ? '' : `<button class="btn small" type="button" data-amadd="${esc(inp.value.trim())}">+ Add “${esc(inp.value.trim())}” as you wrote it</button>`}`;
}
// Words typed in "Your own", or inside a group (g): an item the list knows is ticked where the list has it, and the host
// is told when that is another group; anything else is kept as written, in the group it was typed in.
function amenAdd(text, g){
  const t = String(text || '').trim().slice(0, 80); if (!t) return;
  const now = amenNow(), id = amenMatch(t) || t, own = !AM_BY[id];
  if (!now.includes(id)) now.push(id);
  if (own && g) A.amenIn = { ...(A.amenIn && typeof A.amenIn === 'object' ? A.amenIn : {}), [id]: g };
  amenSet(now);
  if (!own && g && AM_BY[id].g !== g && !amOld(AM_BY[id])) toast(`${amenName(id)} is in the list: ticked`);
  if (own || amOld(AM_BY[id])) { const y = scrollY; render(); scrollTo(0, y); }   // the host's own words: the list changes
  if (g) { const again = document.querySelector(`[data-amnew="${g}"]`); if (again) { again.value = ''; again.focus({ preventScroll: true }); } }   // ready for the next one
}
document.addEventListener('input', e => { if (e.target.id === 'amQ') amenSearch(); });
document.addEventListener('change', e => {
  const id = e.target.dataset && e.target.dataset.amen; if (!id) return;
  const now = amenNow().filter(x => x !== id);
  amenSet(e.target.checked ? [...now, id] : now);
});
document.addEventListener('click', e => {
  const add = e.target.closest && e.target.closest('[data-amadd]');
  if (add) { amenAdd(add.dataset.amadd); const q = document.getElementById('amQ'); if (q) { q.value = ''; amenSearch(); } return; }
  const del = e.target.closest && e.target.closest('[data-amdel]');
  if (del) { amenSet(amenNow().filter(x => x !== del.dataset.amdel)); const y = scrollY; render(); scrollTo(0, y); return; }
  if (e.target.closest && e.target.closest('#amOwnAdd')) { const i = document.getElementById('amOwn'); if (i) amenAdd(i.value); return; }
  const inG = e.target.closest && e.target.closest('[data-amnewadd]');
  if (inG) { const i = document.querySelector(`[data-amnew="${inG.dataset.amnewadd}"]`); if (i) amenAdd(i.value, inG.dataset.amnewadd); }
});
document.addEventListener('toggle', e => { const g = e.target.dataset && e.target.dataset.amg; if (g) AM_OPEN[e.target.open ? 'add' : 'delete'](g); }, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.amnew) { e.preventDefault(); return amenAdd(e.target.value, e.target.dataset.amnew); }
  if (e.key !== 'Enter' || !['amOwn', 'amQ'].includes(e.target.id)) return;
  e.preventDefault();
  if (e.target.id === 'amOwn') return amenAdd(e.target.value);
  const first = document.querySelector('#amRes [data-amen]:not(:checked)'); if (first) { first.checked = true; first.dispatchEvent(new Event('change', { bubbles: true })); }
});
