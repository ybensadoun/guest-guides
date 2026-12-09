/* ---------- Start: one link, a first version of everything ----------
   The host pastes their listing link (and the town if we cannot read it). The site's assistant writes
   a first version of every step; the host then only reviews. If the link is wrong or unreadable,
   we say exactly what to do instead. */
const LINK_OK = [/^https?:\/\/([a-z]{2,3}\.)?(www\.)?airbnb\.[a-z.]+\/(rooms\/(plus\/)?\d+|h\/[\w-]+|slink\/\w+)/i, /^https?:\/\/(www\.)?abnb\.me\/\S+/i,
  /^https?:\/\/(www\.)?booking\.com\/hotel\/[a-z]{2}\/[\w-]+/i, /^https?:\/\/(www\.)?vrbo\.com\/(\d+|[\w-]+\/\d+)/i];
// What a phone's share button gives ("Check out this home on Airbnb! https://…"), or a link without https://: the link alone.
const cleanLink = u => { u = String(u || '').trim(); const m = u.match(/https?:\/\/[^\s<>"]+/i); if (m) return m[0].replace(/[).,;:!?»"']+$/, '');
  return /^(www\.|[a-z]{2,3}\.)?(airbnb|abnb|booking|vrbo)\.[a-z.]+\//i.test(u) ? 'https://' + u : u; };
const linkProblem = u => { u = cleanLink(u); if (!u) return ''; if (!/^https?:\/\//i.test(u)) return 'Paste the full address, starting with https://'; return LINK_OK.some(rx => rx.test(u)) ? '' : 'This is not a listing page. Open your listing and copy the address from the browser bar: it looks like airbnb.com/rooms/12345678.'; };
const hasSource = () => !!A._draftAt || (!!v('listingUrl') && !linkProblem(v('listingUrl'))) || v('listingText').length > 200;
const START = { busy: false, need: '', msg: '', step: 0 };
const STEPS_MSG = ['Opening your listing…', 'Reading the house, the rules and what it offers…', 'Writing your house guide…', 'Choosing sections for your guests…', 'Almost there…'];
const FUN_MSG = ['Knocking on your listing’s door…', 'Counting the beds (twice, to be safe)…', 'Peeking into every room…', 'Teaching a snail to read your house rules…', 'Sorting the photos, kitchen goes with kitchen…', 'Asking the sofa how many it sleeps…', 'Polishing the welcome text…', 'Checking that the fridge is where it should be…', 'Almost there, tidying the last details…'];
const FUN_ICON = ['🔑', '🛏️', '🚪', '🐌', '📸', '🛋️', '✍️', '🧊', '✨'];
let LOAD = { t0: 0, est: 60, timer: null };
(function(){ if (document.getElementById('llCss')) return; const st = document.createElement('style'); st.id = 'llCss'; st.textContent = `
.llcard{margin-top:6px;padding:18px 16px;border-radius:14px;background:#fff6e5;border:1px solid #f0d9a8;text-align:center}
.llcard .ico{font-size:44px;display:inline-block;animation:llb 1.1s ease-in-out infinite}
.llcard .cnt{font-size:28px;font-weight:700;margin:4px 0}
.llcard .lmsg{min-height:1.4em;margin:6px 0 10px}
.llcard .bar{height:8px;border-radius:99px;background:#f0e2c2;overflow:hidden}
.llcard .bar i{display:block;height:100%;width:0;background:#e8a21c;border-radius:99px;transition:width 1s linear}
.llcard small{display:block;margin-top:8px;opacity:.7}
@keyframes llb{0%,100%{transform:translateY(0) rotate(-6deg)}50%{transform:translateY(-10px) rotate(6deg)}}
@media (prefers-reduced-motion:reduce){.llcard .ico{animation:none}}`; document.head.appendChild(st); })();
function loadCardHTML(){
  return `<div class="llcard" role="status" aria-live="polite"><span class="ico" id="llIco" aria-hidden="true">${FUN_ICON[0]}</span>
    <div class="cnt" id="llCnt">1:00</div><div class="lmsg" id="llMsg">${esc(FUN_MSG[0])}</div>
    <div class="bar"><i id="llBar"></i></div><small>This can take up to a minute. Please keep this page open.</small></div>`;
}
function loadTick(){
  const el = (Date.now() - LOAD.t0) / 1000;
  while (el > LOAD.est - 5) LOAD.est += 30;   // the countdown adapts: if we run past it, it extends
  const left = Math.max(0, Math.ceil(LOAD.est - el)), k = Math.min(FUN_MSG.length - 1, Math.floor(el / 5));
  const c = document.getElementById('llCnt'), m = document.getElementById('llMsg'), b = document.getElementById('llBar'), i = document.getElementById('llIco');
  if (c) c.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
  if (m) m.textContent = el > 60 ? 'Taking a bit longer than usual, still working…' : FUN_MSG[k];
  if (i) i.textContent = FUN_ICON[k % FUN_ICON.length];
  if (b) b.style.width = Math.min(95, el / LOAD.est * 100) + '%';
}
const DRAFT_MAP = { placeName: 'place', propertyType: 'place', town: 'place', region: 'place', sleeps: 'place', sleeping: 'place', bedrooms: 'place', bathrooms: 'place', beds: 'place',
  guideName: 'guide', tagline: 'guide', welcome: 'place', guests: 'area', checkIn: 'stay', checkOut: 'stay', houseRules: 'stay', checkoutTasks: 'stay',
  howTos: 'howto', arrival: 'arrival', interests: 'area', navStyle: 'look', feelWords: 'look' };

// A placeholder cut mid-word reads as broken ("https://www.airbnb.com/roor"): a field whose placeholder, in the maker's
// language, is wider than the field shows its shorter one (data-ph-short, a sentence the table already has, or an address).
// Checked whenever the page changes, the window is resized, the language switched or the fonts come in.
function fitPlaceholders(){
  const cv = fitPlaceholders.cv || (fitPlaceholders.cv = document.createElement('canvas').getContext('2d'));
  for (const i of document.querySelectorAll('input[data-ph-short]')) {
    const long = i.dataset.phLong || (i.dataset.phLong = i.getAttribute('placeholder')), s = getComputedStyle(i);
    const room = i.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); if (room <= 0) continue;
    cv.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const want = cv.measureText(tr(long)).width <= room ? long : i.dataset.phShort, now = i.getAttribute('placeholder');
    if (now !== want && now !== tr(want)) i.setAttribute('placeholder', want);   // the language table translates it as it lands
  }
}
{ let q = 0; const later = () => { if (!q) q = requestAnimationFrame(() => { q = 0; fitPlaceholders(); }); };
  new MutationObserver(later).observe(document.documentElement, { childList: true, subtree: true });
  addEventListener('resize', later); addEventListener('porta-lang', later); document.fonts.ready.then(later); }
function startHTML(){
  const lp = linkProblem(v('listingUrl'));
  return `<section class="start">
    <div class="st-art" aria-hidden="true"><span class="st-door"><i></i></span><span class="st-moon"></span></div>
    <div class="st-tx">
      <small>Hello House Guide</small>
      <h1>Your guest guide, written for you.</h1>
      <p>Paste your listing link. In about a minute we write a first version of your whole guide: the house, the rules, the area. You then only check it and make it yours.</p>
    </div>
    <form class="st-form" id="startForm" novalidate>
      <label for="st_url">Your listing link</label>
      <input id="st_url" data-k="listingUrl" type="url" inputmode="url" autocomplete="off" placeholder="https://www.airbnb.com/rooms/…" data-ph-short="airbnb.com/rooms/…" value="${esc(v('listingUrl'))}">
      <p class="st-hint${lp ? ' bad' : ''}" id="st_urlMsg">${esc(lp || 'Airbnb, Booking.com or Vrbo.')}</p>
      <label for="st_town">Town <span class="opt">if we cannot find it in your listing</span></label>
      <input id="st_town" data-k="town" type="text" autocomplete="off" placeholder="The town or village of your place" data-ph-short="Where the place is" value="${esc(v('town'))}">
      ${START.need === 'text' || v('listingText') ? `<label for="st_text">Your listing text</label>
        <p class="st-hint">On your listing page, select everything from the title down to the house rules, copy, and paste here.</p>
        <textarea id="st_text" data-k="listingText" rows="7" placeholder="Entire home in …">${esc(v('listingText'))}</textarea>` : ''}
      ${START.msg ? `<p class="st-msg ${START.need === 'retry' ? '' : 'warn'}" role="status">${esc(START.msg)}</p>` : ''}
      <button class="btn st-go" type="submit" id="startGo"${START.busy ? ' disabled' : ''}>${START.busy ? `<span class="spin" aria-hidden="true"></span><span id="stStep">${esc(STEPS_MSG[START.step])}</span>` : `Create my first version ${ARROW}`}</button>
      <button class="st-skip" type="button" id="skipStart">Or fill it in step by step</button>
    </form></section>`;
}
// The link, then the wow (docs/plan-fast-builder.md, step 3): "This is your guide" opens at once, the phone shows the
// house as soon as its listing page is read (a few seconds), and fills in when Claude has written the rest.
// Claude writes the guide in the maker's language (i18n.js): that language is the guide's own, the others are translations of it.
// An answer that is not ours (the reading ran past the server's time limit and the host's service answered in its place)
// is told apart from no connection: the host's connection is fine, pressing again usually works.
const listingAsk = async body => { const r = await fetch('/api/listing', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, lang: UIL }) }), t = await r.text(); try { return JSON.parse(t); } catch (e) { throw Object.assign(new Error('listing ' + r.status), { slow: true }); } };
async function createDraft(fromStep){
  const url = cleanLink(v('listingUrl')), text = v('listingText').trim(), town = v('town').trim();
  if (url !== v('listingUrl')) A.listingUrl = url;
  const lp = linkProblem(url);
  if (lp) { START.msg = lp; START.need = 'link'; render(); return; }
  if (!url && text.length < 200) { START.msg = 'Paste your listing link, or the text of your listing.'; START.need = url ? 'text' : 'link'; render(); return; }
  // The first draft (account.js fdAfterRead): whether this house held nothing from the old steps, asked before the read changes it.
  const fdBlankNow = typeof fdBlank === 'function' && fdBlank();
  A.sourceLang = UIL;
  START.busy = true; START.msg = ''; START.step = 0; LOAD.t0 = Date.now(); LOAD.est = 60; log('draft_start', 'start');
  WOW.stage = 'reading'; WOW.name = ''; PHONE.screen = 'home'; PHONE.build = true; location.hash = '#yours'; render();
  const back = (need, msg) => { START.need = need; START.msg = msg; WOW.stage = ''; location.hash = fromStep ? '#listing' : '#start'; };
  try {
    let d = await listingAsk({ url, text, town, stage: 'page' });
    if (!d.ok) { log('draft_fail', d.need || 'error'); return back(d.need || 'text', d.message); }
    if (d.stage === 'page') {   // the page is read: show the house, then let Claude write the rest from what was read
      applyEarly(d); WOW.stage = 'writing'; yoursRefresh(); phoneRender(); researchStart();   // the research of the area starts with the house's position, without waiting for Claude
      d = await listingAsk({ url, text, town, stage: 'write', src: d.src });
      if (!d.ok) { log('draft_fail', d.need || 'error'); return back(d.need || 'retry', d.message); }
    }
    applyDraft(d); log('draft_ok', d.source); classifyPhotos(); researchStart();
    A._done = { ...(A._done || {}), listing: true }; START.need = ''; START.msg = '';
    WOW.stage = 'done';
    // Signed in, a new house: its first draft is asked for now, so the line goes from the writing straight to the guide being
    // set up, never to the old steps' "Make it yours" (account.js fdAfterRead, fdFits).
    if (typeof fdAfterRead === 'function') fdAfterRead(fdBlankNow);
    PHONE.build = true; yoursRefresh(); phoneRender();
  } catch (e) { log('draft_fail', e && e.slow ? 'slow' : 'network'); back('retry', e && e.slow ? 'Reading your listing took too long this time. Press the button again.' : 'We could not reach the assistant. Check your connection and press the button again.'); }
  finally { START.busy = false; queueSave(); if (WOW.stage !== 'done' || route() !== 'yours') render(); }
}
/* ---------- Research of the area (docs/plan-fast-builder.md, step 8), in two stages (worker/README.md):
   - at the link, without an account: a quick search (the nearest markets, the emergency services), for the phone; one
     per area, shared and limited in the database (start_area_research: over the limits, the build does it);
   - once the guide has an account (at once for a host who is signed in): the full research in the background, a job of
     the guide (all the markets in reach, things to do). The build uses both: A._research and A._researchJob travel with
     the answers. What comes back shows in the phone, the full research first. ---------- */
const AREA = { result: null, quick: null, full: null, fullOpen: false, cards: 0, timer: null, tries: 0 };
function researchStart(){
  if (!A.lat || !A.lng) return;
  const g = window.__acctGuide && window.__acctGuide();
  if (AUTH && g && g.status === 'draft') researchJob(g); else if (!AUTH) areaStart();
}
async function areaStart(){
  if (!A._research) {
    try {
      const r = await sb('/rest/v1/rpc/start_area_research', { method: 'POST', token: SB.key, body: { p_visitor: sid, p_lat: +A.lat, p_lng: +A.lng, p_town: v('town') || null, p_region: v('region') || null } });
      if (!r || !r.ok || !r.id) return;
      A._research = r.id; queueSave(); log('research', r.shared ? 'shared' : 'new');
    } catch (e) { return; }   // offline, or the database said no: the build looks it up
  }
  areaWatch();
}
async function researchJob(g){
  if (!A._researchJob) {
    try {
      await ensureFresh();
      const r = await sb('/rest/v1/guide_jobs', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { guide_id: g.id, kind: 'research', params: { lat: +A.lat, lng: +A.lng, town: v('town') || null, region: v('region') || null } } });
      if (!r || !r[0]) return;
      A._researchJob = r[0].id; queueSave(); log('research', 'full');
    } catch (e) { return; }   // the build researches instead
  }
  areaWatch();
}
// Every 6 s for the first 3 minutes (the quick search takes about one), then every 20 s, until both are settled.
async function areaWatch(){
  clearTimeout(AREA.timer); let wait = false;
  // The editor on a first draft (account.js fdOpen): only the full research is followed, for the Attractions deck there
  // (editor.js fdDeckHTML); the quick one and the builder's own screens (town, beaches, taxis, the drawn phone) are not there.
  try {
    if (A._research && !AREA.quick && !CM.fd) { const r = await sb('/rest/v1/rpc/area_research_status', { method: 'POST', token: SB.key, body: { p_id: A._research } });
      if (r && r.status === 'done' && r.result) AREA.quick = r.result; else if (r && ['queued', 'running'].includes(r.status)) wait = true;
      if (r && r.result && Array.isArray(r.result.taxis)) AREA.taxis = r.result.taxis;
      if (r && r.result && Array.isArray(r.result.apps)) AREA.apps = r.result.apps; }   // free: also when the paid part was limited or failed
    if (A._researchJob && AUTH && (!AREA.full || AREA.fullOpen)) { const r = ((await sb('/rest/v1/guide_jobs?select=status,result,created_at&id=eq.' + A._researchJob)) || [])[0];
      if (r && r.result) AREA.full = r.result;   // things to do come first, while the rest goes on
      if (r && r.created_at) AREA.fullAt = r.created_at;   // when it began: the deck's time left (swLeftWords)
      AREA.fullOpen = !!r && ['queued', 'running'].includes(r.status); AREA.fullSeen = true; if (AREA.fullOpen) wait = true; }
  } catch (e) { wait = true; }   // no connection: try again
  const before = JSON.stringify(AREA.result);
  AREA.result = (AREA.quick || AREA.full) ? { ...(AREA.quick || {}), ...(AREA.full || {}) } : null;
  if (!CM.fd) { townFromResearch(); seaFromResearch(); txRefresh(); axRefresh(); if (JSON.stringify(AREA.result) !== before) phoneSoon(); }
  moreRefresh();
  if (wait && ++AREA.tries < 150) AREA.timer = setTimeout(areaWatch, AREA.tries < 30 ? 6000 : 20000);
}
// The research needs nothing from the host (Yohann, 12 Nov 2026): it starts with the house's position and searches a reach
// of its own (worker/research-brief.mjs). The host's answers in Your area act on what it found at once, without a new
// search: the distance (v('radius'), the generator's table) cuts the deck's researched cards and the markets the phone
// shows, as the build cuts the guide's markets and events (the 4 nearest markets always stay).
const RADIUS_KM = { '15 min': 15, '30 min': 30, '45 min': 45, '1 hour': 60 }, reachNow = () => RADIUS_KM[v('radius')] || 30;
const kmNum = x => x != null && x !== '' && Number.isFinite(+x) ? +x : null;
// A number as the maker's language writes it (Yohann, 21 Nov 2026: "10,6 km" in Catalan, Spanish and French, never
// "10.6"): at most d decimals, at least min. For the distances, ratings and counts the maker writes itself; the sentences
// around them still find their translation, whose gaps take a comma or a point (i18n.js UI_GAP). Not for coordinates.
function numUI(x, d = 1, min = 0){
  const n = +x; if (x == null || x === '' || !Number.isFinite(n)) return x == null ? '' : String(x);
  try { return new Intl.NumberFormat(UIL === 'en' ? 'en-GB' : UIL, { maximumFractionDigits: d, minimumFractionDigits: min }).format(n); } catch (e) { return String(x); }
}
// A market's distance by road, as the build writes it: about 1.3 times the line from the house; no position, its own km.
const roadKm = m => { if (typeof m.lat === 'number' && typeof m.lng === 'number' && A.lat && A.lng) { const R = 6371, r = x => x * Math.PI / 180, a = +A.lat, b = +A.lng,
  x = Math.sin(r(m.lat - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(m.lat)) * Math.sin(r(m.lng - b) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)) * 1.3; } return kmNum(m.km_from_house); };
function marketsInReach(list){
  const L = Array.isArray(list) ? list : [], max = reachNow(), at = L.map((m, i) => ({ m, i, km: roadKm(m) }));
  const nearest = new Set(at.filter(x => x.km != null).sort((p, q) => p.km - q.km || p.i - q.i).slice(0, 4).map(x => x.i));
  return at.filter(x => x.km == null || x.km <= max || nearest.has(x.i)).map(x => x.m);
}
// The town the research found (the municipality the house lies in, from GeoNames: worker/place-facts.mjs municipalityAt)
// fills the host's town when neither they nor the listing gave one, and the region with its province when that is empty
// too. Only the guide's own research: the quick one's point is the area's, shared with the houses around it. Not while
// the listing is being read (it may still give a town); a town the listing gives later replaces it (applyDraft).
function townFromResearch(){
  const P = (AREA.full || {}).place; if (!P || !P.town || START.busy || v('town').trim()) return;
  A.town = String(P.town).slice(0, 80); A._townAuto = A.town; A._pre = { ...(A._pre || {}), town: 'place' };
  if (P.province && !v('region').trim()) { A.region = String(P.province).slice(0, 80); A._regionAuto = A.region; A._pre = { ...A._pre, region: 'place' }; }
  queueSave(); log('town', 'research');
  document.querySelectorAll('[data-k="town"],[data-k="region"]').forEach(el => { if (el !== document.activeElement) el.value = v(el.dataset.k); });
  for (const k of ['town', 'region']) { const el = document.getElementById('f_' + k), lab = el && el.closest('.f') && el.closest('.f').querySelector('label');
    if (lab && placeAuto(k) && !lab.querySelector('.frm')) lab.insertAdjacentHTML('beforeend', PLACE_MARK); }
  softRefresh(); refreshSend();
}
// GeoNames is credited where its content shows: a mark beside the town it filled (and the region), where a listing's
// answer says "From your listing" (the field's label, build.py), until the host changes it.
const placeAuto = k => (k === 'town' && !!A._townAuto && A.town === A._townAuto) || (k === 'region' && !!A._regionAuto && A.region === A._regionAuto);
const PLACE_MARK = ' <span class="frm">From the house’s position · GeoNames</span>';
// Beaches from the house's position (12 Nov 2026, acceptance test fault 7): the listing ticks only the interests its own
// words name (listing.mjs), so a house 10 km from the sea whose listing never mentions the beach had no Beaches. The
// guide's own research gives the nearest beach (GeoNames, worker/geonames.py: place.sea, km by road; not the quick
// research's, whose point is the area's): within 25 km, Beaches is ticked, whichever of the research and the listing
// comes first (applyDraft keeps it beside the listing's), and marked where it came from. Never once the host changed the
// chips themselves (A._interestsHost, runtime.js), nor over chips they changed before that mark existed (chips with no
// "From your listing"). The chips and their mark change in place; the deck follows Your area as it does (swWant, SW.key).
const SEA_TICK_KM = 25;
function seaFromResearch(){
  const S = ((AREA.full || {}).place || {}).sea, cur = Array.isArray(A.interests) ? A.interests : [];
  if (!S || !(+S.km > 0 && +S.km <= SEA_TICK_KM) || A._interestsHost || cur.includes('Beaches') || (cur.length && !(A._pre || {}).interests)) return;
  A.interests = [...cur, 'Beaches']; A._seaAuto = true; A._pre = { ...(A._pre || {}), interests: 'area' };
  queueSave(); log('interests', 'position');
  const box = document.querySelector('input[data-multi="interests"][value="Beaches"]'); if (box) box.checked = true;
  const lab = document.getElementById('l_interests'); if (lab) { lab.querySelectorAll('.frm').forEach(x => x.remove()); lab.insertAdjacentHTML('beforeend', preMark('interests')); }
  softRefresh();
}
// The mark beside a prefilled answer's label (build.py puts it in field()): Claude's own words, the house's position
// (GeoNames), or the listing; Your area's interests say which chips the listing gave and that Beaches came from the position.
const FROM_LISTING = ' <span class="frm">From your listing</span>', SEA_MARK = ' <span class="frm">Beaches: from the house’s position · GeoNames</span>';
function preMark(k){
  if (A._basis && A._basis[k] === 'suggested') return ' <span class="frm sug">Suggested for you: please check</span>';
  if (placeAuto(k)) return PLACE_MARK;
  if (k === 'interests' && A._seaAuto && Array.isArray(A.interests) && A.interests.includes('Beaches')) return (A.interests.some(x => x !== 'Beaches') ? FROM_LISTING : '') + SEA_MARK;
  return FROM_LISTING;
}
// What the listing page says, before Claude: its name (for the phone only, Claude writes the real one), its photos,
// cover, rating and position.
function applyEarly(d){
  // The listing's own title (before " - Houses for rent..."), cut at a "|" when long: the host recognises it at once.
  let nm = String(d.pageTitle || '').split(/\s[-–]\s/)[0].trim();
  while (nm.length > 40 && nm.includes(' | ')) nm = nm.slice(0, nm.lastIndexOf(' | ')).trim();
  WOW.name = nm || String(d.title || '').split('·')[0].trim();
  if (d.cover) { A.coverUrl = d.cover; A.listingCover = String(d.cover).split('?')[0]; }   // the listing's own cover: first of the listing's photos in The look's row, whatever the host picks
  if (d.lat && d.lng) { A.lat = d.lat; A.lng = d.lng; delete A.pos; }   // the listing's own point: ours, no date (loadPlaces)
  addListingPhotos(d);
}
// Every photo the read brought (Yohann, 27 Nov 2026: "it only extrated one photo per room, not all"; the reader's PHOTO_MAX,
// onboarding-site/netlify/functions/listing.mjs): the builder keeps a listing photo as its address only, so their number
// costs the host's browser nothing, and they are counted apart from the photos the host adds (UP.photo.max).
const LISTING_PHOTOS = 60;
function addListingPhotos(d){
  if (!Array.isArray(d.photos)) return;
  const before = Array.isArray(A.listingPhotos) ? A.listingPhotos : [];
  A.listingPhotos = d.photos;
  // The listing's own photos become the first photos of the house guide, each with the room we could tell from its caption.
  const have = uploads.filter(u => u.kind === 'photo' && u.remote);
  // Read again (the two stages of one read, "Load my listing again"): only the photos no earlier read had brought are
  // added, so a photo the host took out stays out; a house read when a read brought 16 gets the rest.
  const fresh = have.length ? d.photos.filter(src => !before.includes(src) && !have.some(u => u.src === src)) : d.photos;
  const room = (r, cap) => { const c = ROOMS.includes(r) ? r : ''; return (!c || c === 'Other') && cap ? catOf(cap) : c; }, names = (d.draft || {}).roomNames || {};
  fresh.slice(0, Math.max(0, LISTING_PHOTOS - have.length)).forEach(src => {
    const i = d.photos.indexOf(src), cap = (d.photoCaps || [])[i] || '';
    const label = String(names[cap] || cap);   // the listing's own name for the room, in English when its page is not
    const rec = { id: newId(), kind: 'photo', remote: true, src, name: cap || 'Listing photo ' + (i + 1), room: room((d.photoRooms || [])[i], cap), roomLabel: label.length <= 30 ? label : '', url: src + '?im_w=720', createdAt: new Date(Date.now() + i).toISOString() };
    uploads.push(rec); saveUpload(rec);
  });
  if (have.length) nameListingRooms(d);
}
// The photos come with the page, Claude's English names for their rooms ("Salón": "Living room") a little later: a room still
// named by its caption takes its English name. A room the host renamed or a photo they moved stays as they made it.
function nameListingRooms(d){
  const names = (d.draft || {}).roomNames || {}, caps = d.photoCaps || [], kinds = d.photoRooms || [];
  uploads.filter(u => u.remote && u.kind === 'photo').forEach(u => {
    const i = d.photos.indexOf(u.src), cap = String(caps[i] || ''), label = String(names[cap] || '').trim();
    if (i < 0 || !cap || !(sameRoom(u.roomLabel, cap) || (!u.roomLabel && cap.length > 30))) return;
    if (ROOMS.includes(kinds[i]) && kinds[i] !== 'Other' && (!u.room || u.room === 'Other')) u.room = kinds[i];
    if (label && label.length <= 30 && !sameRoom(label, cap)) {
      const r = Array.isArray(A.rooms) && A.rooms.find(x => sameRoom(x.n, cap));
      if (r && A.rooms.some(x => sameRoom(x.n, label))) { if (!r.t) A.rooms = A.rooms.filter(x => x !== r); } else if (r) r.n = label;
      u.roomLabel = label;
    }
    saveUpload(u);
  });
}
// The wow page. Signed out (Yohann, 23 Nov 2026), its button is "Save my guide": the guide is theirs to look at and tap
// around, and changing anything asks for the account first (account.js acctNow), which then opens the first step.
function yoursHTML(){
  return `<section class="yours"><div class="yours-tx" id="yoursTx">${yoursText()}</div><div class="yours-ph">${phoneHTML()}<p class="yours-cap">${PREVIEW_CAP}</p></div></section>`;
}
const WHAT_LEFT = { look: 'choose the look', nearby: 'pick the things to do', favourites: 'add your favourite places to eat', nightlife: 'add your nightlife spots', rubbish: 'tell us how the rubbish works', transport: 'check the taxis', onlyyou: 'add what only you know' };
function yoursText(){
  const st = WOW.stage || (A._draftAt ? 'done' : ''), name = v('guideName') || v('placeName') || WOW.name;
  const left = flowMods().filter(m => statusOf(m).k !== 'done').map(m => WHAT_LEFT[m.id]).filter(Boolean), std = ['look', 'nearby', 'favourites', 'rubbish', 'transport', 'onlyyou'].map(k => WHAT_LEFT[k]), todo = left.join('|') === std.join('|') ? left.slice(0, -1).join(', ') + ' and ' + left[left.length - 1] : '';   // the one sentence translated in four languages; any other mix of steps left gets the plain line
  const say = { reading: 'Opening your listing…', writing: 'Writing your house guide, the rules and the times…' };
  // The first draft's path (account.js fdOn, every new house since 8 Dec 2026): saved, the guide opens in about a minute and the
  // host makes it theirs in the editor; the old steps' list ("choose the look, pick the things to do...") is not what comes next.
  const fdNext = !AUTH && typeof fdOn === 'function' && fdOn();
  // Saved, with the first draft on its way (account.js fdStart, every new house since 8 Dec 2026): one calm line that follows the job,
  // the button waiting as it does while the listing is written; the editor opens here by itself. First, since a house placed
  // on a map ("Where is your house?", placeHTML below) has no listing read and no stage.
  if (AUTH && fdLine()) return `<small>Your guest guide</small><h1>${esc(name || 'Your guide')}</h1>
    <p class="yours-st" role="status" aria-live="polite"><span class="spin dark" aria-hidden="true"></span><span>${esc(fdLine())}</span></p>
    <p>Your guide opens here in about a minute. Then you make it yours, step by step.</p>
    <div class="row"><span class="btn primary" aria-disabled="true">Make it yours ${ARROW}</span></div>`;
  if (!st) return `<small>Your guest guide</small><h1>Not started yet</h1><p>Paste your listing link first.</p><div class="row"><a class="btn primary" href="#start">Paste my link ${ARROW}</a></div>`;
  return `<small>Your guest guide</small><h1>${esc(name || 'Your guide')}</h1>
    <p class="yours-st" role="status" aria-live="polite">${st === 'done' ? CHECK : '<span class="spin dark" aria-hidden="true"></span>'}<span>${st === 'done' ? 'Your guide is written.' : esc(say[st])}</span></p>
    <p>${st === 'done' ? (fdNext ? 'We’ve prefilled your guide from your listing! Save it: your guide opens in about a minute, then you make it yours, step by step.' : todo ? `We’ve prefilled your guide from your listing! You now just need to ${todo} to make it yours.` : 'Tap around in the phone: this is your first draft.') : 'Your photos and the details of your listing are going into it right now.'}</p>
    <div class="row">${!AUTH ? (st === 'done' ? `<button class="btn primary" type="button" data-acctnow="signup" data-to="#guide" data-gate="yours">Save my guide ${ARROW}</button>` : `<span class="btn primary" aria-disabled="true">Save my guide ${ARROW}</span>`)
      : st === 'done' ? `<a class="btn primary" href="#guide">Make it yours ${ARROW}</a>` : `<span class="btn primary" aria-disabled="true">Make it yours ${ARROW}</span>`}</div>`;
}
const yoursRefresh = () => { const el = document.getElementById('yoursTx'); if (el) el.innerHTML = yoursText(); };
function applyDraft(d){
  const D = d.draft || {}, pre = { ...(A._pre || {}) };
  for (const [k, mod] of Object.entries(DRAFT_MAP)) {
    let val = D[k]; if (val == null || val === '' || (Array.isArray(val) && !val.length)) continue;
    if (k === 'sleeps' || k === 'bedrooms' || k === 'bathrooms' || k === 'beds') val = String(val);
    const empty = Array.isArray(A[k]) ? !A[k].length : !String(A[k] ?? '').trim();
    const auto = (k === 'town' && A._townAuto && A[k] === A._townAuto) || (k === 'region' && A._regionAuto && A[k] === A._regionAuto);   // the research's town: the listing's own wins
    if (k === 'interests') {   // Beaches the research already ticked from the house's position stays beside the listing's (seaFromResearch)
      const own = (A.interests || []).filter(x => !(A._seaAuto && x === 'Beaches'));
      if (A._interestsHost || own.length) continue;
      A.interests = [...new Set([...(Array.isArray(val) ? val : [val]), ...(A._seaAuto && (A.interests || []).includes('Beaches') ? ['Beaches'] : [])])]; if (A.interests.includes('Beaches') && [].concat(val).includes('Beaches')) delete A._seaAuto;
      pre[k] = mod; continue;
    }
    if (!empty && !auto) continue;
    A[k] = val; pre[k] = mod;
  }
  // Every amenity the listing has (all of them, by Airbnb's codes, when its page was read): ticked in What the place offers.
  const am = amenFromListing(d); if (am.length && !amenNow().length) { A.amenities = am; pre.amenities = 'offers'; }
  A._pre = pre;
  // The listing's own equipment list as the page states it (fridge, hair dryer...): the guide sorts it into the rooms.
  if (Array.isArray(d.amenities) && d.amenities.length) A.listingAmenities = d.amenities.slice(0, 120);
  if (D.basis && typeof D.basis === 'object') A._basis = { ...(A._basis || {}), ...D.basis };
  // No section is switched by the listing: every guide starts with Ca La Kimberly's sections, and only the host switches one off.
  if (D.rating && !A.ratingAvg) { A.ratingAvg = String(D.rating); A._pre = { ...(A._pre || {}), ratingAvg: 'reviews' }; if (D.reviewCount) A.ratingCount = String(D.reviewCount); }
  if (Array.isArray(D.toConfirm)) A.toConfirm = D.toConfirm.slice(0, 6);
  if (d.lat && d.lng) { A.lat = d.lat; A.lng = d.lng; delete A.pos; }
  if (d.cover) { A.coverUrl = d.cover; A.listingCover = String(d.cover).split('?')[0]; }
  if (d.report) A._report = d.report;
  addListingPhotos(d);
  if (!A.radius) A.radius = '30 min';
  if (!A._slugTouched && (v('guideName') || v('placeName'))) slugAuto();
  A._draftAt = new Date().toISOString(); A._draftSource = d.source;
}
document.addEventListener('submit', e => { if (e.target.id === 'startForm') { e.preventDefault(); flush(); createDraft(); } });
document.addEventListener('input', e => { if (e.target.id === 'st_url') { const m = document.getElementById('st_urlMsg'); const p = linkProblem(e.target.value); if (m) { m.textContent = p || 'Airbnb, Booking.com or Vrbo.'; m.className = 'st-hint' + (p ? ' bad' : ''); } } });

/* ---------- Swipe: top-rated places near the house ---------- */
// Google's cards are shown live and never kept (Google's terms: a place's id may be kept, not its name, rating, photo or
// address). A swipe saves { id, d, cat, c }: the id, the host's yes or no and their comment. What the screen shows about a
// card (the card, Your picks, the phone) is read by its id from SW.mem, every card loaded in this session, in memory only.
const SW = { cat: 'todo', lists: {}, loading: false, err: '', idx: {}, mem: new Map(), live: new Map(), asking: new Map() };
// Eating and drinking is the host's own list (see "Your places"): the builder suggests things to do only. One more deck,
// opt-in, in the editor's Eat and drink and Nightlife (8 Dec 2026; places README rule 35): SW.cat 'eat' or 'night', Google's
// well-rated restaurants or bars near the house, drawn by this same deck (editor.js pdDeckHTML, pdList, pdDecide). Only
// one deck is on screen at a time: whoever draws one says which (swCat), so SW.cat is always the deck shown.
const SW_CATS = [['todo', 'Attractions']];
const swCat = c => { if (SW.cat !== c) { SW.cat = c; SW.err = ''; } };
const swipes = () => A.swipes || (A.swipes = {});
// What the research found becomes cards too, once there is an account (Yohann, 30 Oct 2026: nothing goes in the guide that
// the host has not seen). First in the deck, without the places the host already decided on or added. A card from Google
// that the research also found shows once, as the research's.
const plainName = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
// One place is one card (Yohann's meeting with hosts, 27 Nov 2026: "the pau casal museum was shown twice in the 'what to
// do'"). Google's list and the research bring the same place under two names once the cards are asked in the host's
// language ("Museo Pau Casals", "Pau Casals Museum"), and names alone did not see it. So: the same Google id first (a
// researched card keeps the id Google located it by); else two names of one place, by the guide's own rule (PSORT, engine/
// src/place-sort.js: the same own words and the same sort), or one name inside the other when they are the same sort (the
// beach named after a village is not the village). A place the host kept, skipped or added never comes back as a card.
const samePlace = (a, b) => { const x = plainName(a), y = plainName(b); if (!x || !y || !PSORT.sameSort(a, b, 'todo')) return false;
  return x === y || (Math.min(x.length, y.length) >= 5 && (x.includes(y) || y.includes(x))) || PSORT.sameNames(a, b, 'todo'); };
// The Google ids the host already decided on in the deck (kept or skipped) or added themselves.
const swTaken = () => new Set([...Object.keys(swipes()).filter(id => !String(id).startsWith('r:')), ...(Array.isArray(A.favDo) ? placeRows('favDo').map(r => r.gid).filter(Boolean) : [])]);
const addedPlaces = () => (Array.isArray(A.favDo) ? placeRows('favDo').map(r => r.p) : String(A.favDo || '').split(/[,\n]+/)).map(x => x.trim()).filter(Boolean);
// The names of the places picked in Attractions' rows as this page knows them (Google's, live; else the host's words), so
// that the research's card of the same place is not offered again.
const pickedNames = () => (Array.isArray(A.favDo) ? placeRows('favDo') : []).filter(r => r.gid && !String(r.p || '').trim()).map(r => gKnown(r.gid) || String(r.q || '').trim()).filter(Boolean);
// Markets have their own section: never a card among the attractions (the same words as /api/places).
const MARKET = /(?<!\p{L})(markets?|mercados?|mercats?|mercadillos?|mercadets?|march[ée]s?|m[äa]rkte?|mercato|mercati|markthal)(?!\p{L})/iu;
const shownText = x => (typeof x === 'string' ? x : (x && (x[UIL] || x.en || Object.values(x)[0])) || '');
// Only the cards within the host's distance (Your area): widened, the farther ones come in at once, with no search. A card
// with no distance stays, and so does one the host already decided on.
// A found place's name. The research's English name is its key, steady whatever language the maker is in and whenever
// its other names arrive: the card's id, the swipe's saved name, and the name the build finds it by. What the host reads
// is its name in their language: the place's own local name, with the words that explain it said in that language
// (worker/card-words.mjs; Yohann, 1 Dec 2026: "the suggestions should follow the language of the user").
const swKey = it => (it.name && typeof it.name === 'object' && typeof it.name.en === 'string' && it.name.en.trim()) || shownText(it.name);
function researchCards(){
  const S = swipes(), chosen = [...Object.values(S).filter(x => !String(x.id).startsWith('r:')).map(x => (SW.mem.get(x.id) || {}).name).filter(Boolean), ...addedPlaces(), ...pickedNames()], max = reachNow(), taken = swTaken();
  const near = it => { const k = kmNum(it.km_from_house); return k == null || k <= max || !!S['r:' + plainName(swKey(it))]; };
  return (((AREA.full || {}).todo || {}).items || []).filter(it => shownText(it.name) && !MARKET.test(shownText(it.name) + ' ' + shownText(it.type)) && !(it.gid && taken.has(String(it.gid))) && !chosen.some(n => samePlace(n, shownText(it.name)) || samePlace(n, swKey(it))) && near(it)).map(it => { const name = shownText(it.name), key = swKey(it);
    return { id: 'r:' + plainName(key), key, name, type: swType(it), km: it.km_from_house, lat: it.lat, lng: it.lng, summary: shownText(it.description),
      maps: it.gmaps || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([it.name_local || key, it.town].filter(Boolean).join(' ')),
      ...(it.gid ? { gid: it.gid } : {}), ...(it.icon ? { icon: it.icon } : {}) }; });
}
// A researched card's kind as the host reads it. The research writes its texts in English only (worker/research-brief.mjs)
// and the build translates them later, so before the build a host working in Catalan, Spanish or French gets the kind's
// own name from the guide's list (engine/src/kinds.json, six languages) by the card's icon; the research's own words when
// it holds them in that language, and its English when the card has no kind we know (Yohann, 21 Nov 2026). The research's
// words name the town with the kind ("Castle ruins, Querol"): the kind's name keeps it ("Castell, Querol").
const swType = it => { const own = it.type && typeof it.type === 'object' ? String(it.type[UIL] || '').trim() : '', kind = UIL !== 'en' && twKindName(it.icon);
  return own || (kind ? [kind, typeof it.town === 'string' ? it.town.trim() : ''].filter(Boolean).join(', ') : shownText(it.type)); };
const moreLeft = () => researchCards().filter(p => !swipes()[p.id]).length;
// A researched card is ours (name, kind, distance, words), but its picture and rating are Google's, shown live (Yohann,
// 10 Nov 2026): asked once per id per session (/api/places?card=) when the card is on top or next, kept in SW.live with
// the deck's memory, never saved. 'wait' while asked; null when the call failed. The same answer says whether Google calls
// the place closed (12 Nov 2026, as the editor's cards: openGate in editor.js): closed, 'permanent' or 'temporary', shown on
// the card with "Google Maps" beside it, and a permanently closed card cannot be kept (swDecide). The photo, its authors and
// the rating only when there is a photo (a card with none shows its kind's icon and no rating).
function swLiveAsk(p){
  if (!p || !isOurs(p.id) || !p.gid || SW.live.has(p.gid)) return;
  SW.live.set(p.gid, 'wait');
  SW.asking.set(p.gid, fetch('/api/places?card=' + encodeURIComponent(p.gid)).then(r => r.json()).catch(() => null).then(d => {
    const closed = d && d.ok && (d.closed === 'permanent' || d.closed === 'temporary') ? d.closed : null;
    SW.live.set(p.gid, d && d.ok ? { ...(d.photo ? { photo: d.photo, photoBy: Array.isArray(d.photoBy) ? d.photoBy : [], rating: d.rating, reviews: d.reviews } : {}), closed } : null);
    SW.asking.delete(p.gid);
    // Only the card on top is drawn again (a next one is drawn when it comes up), and only the card: not the picks, whose
    // comment the host may be typing. A card held by the finger is drawn when it lets go.
    const c = document.querySelector('.sw-card');
    if (!d || !d.ok || !(d.photo || closed) || !c || c.dataset.pid !== p.id) return;
    if (c.dataset.drag || c.dataset.gone) { SW.stale = true; return; }
    swCardRefresh();
  }));
}
function swCardRefresh(count){
  const d = document.querySelector('#swipe .sw-deck'); if (!d) return;
  const keys = d.contains(document.activeElement);
  swSwap(count ? ['.sw-count', '.sw-deck', '.sw-btns'] : ['.sw-deck', '.sw-btns']);   // a closed card's buttons follow it
  if (keys) { const c = document.querySelector('#swipe .sw-card'); if (c) c.focus({ preventScroll: true }); }
}
// The card as drawn: a researched one with Google's live photo and rating when there is a photo (else its kind's icon).
const swLive = p => { const L = isOurs(p.id) && p.gid && SW.live.get(p.gid); return L && typeof L === 'object' ? { ...p, ...L } : p; };
// The guide's own colour for Things to do (the engine's green), as the phone shows it: the chosen world's.
const swKindColour = () => worldPal(worldNow()).acc[3];
const isOurs = id => String(id).startsWith('r:');
// A decision as the screen shows it: the live card (Google's from memory, ours from the research) with the host's comment.
// A Google card not in memory (after a reload, before the deck is loaded again) is a kept place with no name, and its link,
// until Google has said its name again (gName: shown beside "Google Maps", never kept).
// A researched card kept earlier keeps its own saved name.
function swShown(x){
  const p = isOurs(x.id) ? researchCards().find(r => r.id === x.id) || x : SW.mem.get(x.id);
  if (p) return { ...p, c: x.c || '' };
  const late = isOurs(x.id) ? '' : gName(x.id);   // Google's own name by the id, asked once (gName)
  return late ? { id: x.id, name: late, c: x.c || '' } : { id: x.id, c: x.c || '', gone: true };
}
const gmLink = (words, id) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(words || 'place')}&query_place_id=${encodeURIComponent(id)}`;
const swMaps = p => p.maps || (isOurs(p.id) ? '' : gmLink(p.name, p.id));
// Google's cards without the places the research also found (its card is ours and says more) and, while not decided on,
// without the places the host added themselves.
// On a first draft (the editor, CM.fd) the deck holds the research's cards only: Google's own cards could bring nothing but
// their id into the guide, and the editor asks Google for no list.
// The editor's restaurants and bars (SW.cat 'eat', 'night'): Google's list in its own order, without what the guide holds (editor.js pdList).
const swList = () => { if (pdIs(SW.cat)) return pdList(SW.cat); if (CM.fd) return swOrder(researchCards()); const list = SW.lists[SW.cat]; if (!list || SW.cat !== 'todo') return list;
  const cards = researchCards(), S = swipes(), added = Array.isArray(A.favDo) ? placeRows('favDo') : [];
  const twin = p => cards.some(c => (c.gid && String(c.gid) === String(p.id)) || samePlace(c.name, p.name) || samePlace(c.key, p.name)) || (!S[p.id] && added.some(r => (r.gid && String(r.gid) === String(p.id)) || samePlace(r.p, p.name)));
  return swOrder([...cards, ...list.filter(p => !twin(p))]); };
// The picks as shown, each place once: answers saved before 1 Dec 2026 may hold the same place kept twice, as Google's
// card and as the research's (the research's is shown; the build lists it once too, by its Google id).
const swGid = x => x.gid || ((((AREA.full || {}).todo || {}).items || []).find(it => it.gid && 'r:' + plainName(swKey(it)) === x.id) || {}).gid || '';   // a swipe saved before the id was kept: the research's own
const swOnce = list => { const ours = new Set(list.filter(x => isOurs(x.id)).map(swGid).filter(Boolean).map(String)); return list.filter(x => isOurs(x.id) || !ours.has(String(x.id))); };
// The deck's order, kept for the session (fault 3 of the acceptance test, 12 Nov 2026): the first time, the research's cards
// first, then Google's. Cards that come later (the research, a wider Your area) never take the place of the card in hand
// (the first card not decided yet): they go right after it (so the researched ones still come early), or at the end when
// every card was decided (the deck opens again). Cards that come with the deck itself (within the first second it shows,
// SW.openAt) go first, as if they had been there, and are not counted as arrivals. A Google card the research also found gives its place to the research's card, the
// same place. Decisions are kept by id, whatever the order. SW.came counts the new cards not decided yet that came to a
// deck in hand, for the count's line (swArrive).
function swOrder(base){
  const S = swipes(), by = new Map(base.map(p => [p.id, p]));
  if (!SW.seq) { SW.seq = base.map(p => p.id); return base; }
  const fresh = base.filter(p => !SW.seq.includes(p.id));
  const seq = SW.seq.map(id => { if (by.has(id)) return id; const was = SW.mem.get(id), twin = fresh.find(f => isOurs(f.id) && ((f.gid && String(f.gid) === String(id)) || (was && (samePlace(f.name, was.name) || samePlace(f.key, was.name)))));
    if (!twin) return null; fresh.splice(fresh.indexOf(twin), 1); return twin.id; }).filter(Boolean);
  const top = seq.findIndex(id => !S[id]), first = !SW.openAt || Date.now() - SW.openAt < 1000;
  seq.splice(top < 0 ? seq.length : first ? top : top + 1, 0, ...fresh.map(p => p.id));
  if (!first) SW.came = (SW.came || 0) + fresh.filter(p => !S[p.id]).length;
  SW.seq = seq; return seq.map(id => by.get(id));
}
// New cards: the deck takes them (swArrive), Review says so, once. The deck is drawn again only when the research's cards
// changed (not at every look at the research, which redrew the host's comment field under their fingers).
// The deck is waiting for us (Yohann, 25 Nov 2026, on his own test build: a done tick and "that is all" beside "more is
// coming" contradict each other; "shouldn't there be kind of a loading state so we know that you're thinking?"). Since
// every host is signed in from the first step the research starts at once, and a host reaches Attractions while it runs.
// Waiting: the research's job is open and its things to do have not come (they come first, the markets go on after
// them, and then nothing more comes for this step). The one place a thinking state shows: the host is really waiting.
// On a first draft the editor may open before the research was first looked at: it waits until the first answer says otherwise.
const swWaiting = () => !!(AUTH && A._researchJob && (AREA.fullOpen || (CM.fd && !AREA.fullSeen)) && !((AREA.full || {}).todo));
// The time left, from when the research began: things to do took 200 s on 25 Nov 2026 and 220 s on 12 Nov, so 4 minutes
// is their usual time. A number only within it; past it no number that could be wrong (as the build screen, 11 Nov 2026).
// Nothing when the start is not known.
const SW_USUAL = 240;
function swLeftWords(){
  const at = Date.parse(AREA.fullAt || ''); if (!at) return '';
  const left = Math.min(SW_USUAL, SW_USUAL - (Date.now() - at) / 1000);
  return left >= 90 ? `About ${Math.round(left / 60)} min left.` : left >= 30 ? 'About a minute left.' : left > -180 ? 'Almost there.' : 'Taking longer than usual.';
}
// The cards' words in the host's language come a little after the cards (one translation at the research, worker/card-words.mjs,
// 21 Nov 2026): the card in hand takes them in place, at its own height, and nothing else is drawn; held by the finger, when
// it lets go.
function moreRefresh(){
  const cards = researchCards(), sig = JSON.stringify([cards.map(p => p.id), !!AREA.fullOpen, swWaiting()]), wsig = cards.map(p => p.name + '|' + p.type + '|' + p.summary).join('\n');
  { const t = document.querySelector('#swipe .sw-left'), w = t && tr(swLeftWords()); if (t && t.textContent !== w) t.textContent = w; }   // the waiting card's time left, in place (its sign keeps turning)
  if (sig !== SW.rsig) { SW.rsig = sig; SW.wsig = wsig; swArrive(); if (!CM.on) (MODULES.some(m => m.id === route()) ? softRefresh : refreshNav)(); else if (CM.fd) fdDeckSettled(); }   // Attractions' status follows (still searching, then its own; runtime.js statusOf; the editor's list on a first draft, editor.js)
  else if (wsig !== SW.wsig) { SW.wsig = wsig; const c = document.querySelector('#swipe .sw-card'); if (c && !c.dataset.gone) { if (c.dataset.drag) SW.stale = true; else swCardRefresh(); } }
  const el = document.getElementById('rvMore'); if (el) el.innerHTML = moreNote();
  const n = researchCards().length; if (n && !AREA.cards && moreLeft() && !['nearby', 'send', 'building'].includes(route()) && !(CM.fd && route() === 'todo')) toast(`${n} more ${n === 1 ? 'place' : 'places'} in Attractions`); AREA.cards = n;
}
// Cards arriving while the deck is open: the card in hand stays (and a card held by the finger is left alone), the count's
// total changes in place and its line says for a few seconds how many came (SW_SAY ms), said once to a screen reader
// (#swSay, polite). No toast on this step: the line says it where the eye is. A finished deck opens again with them.
const SW_SAY = 5000;
function swArrive(){
  const root = document.getElementById('swipe'); if (!root) return;
  const had = !!(SW.seq && SW.lists[SW.cat]); SW.came = 0;
  const list = swList(), n = had && list ? SW.came : 0;
  if (n) {
    SW.arrived = { n, until: Date.now() + SW_SAY }; clearTimeout(SW.arrT);
    SW.arrT = setTimeout(() => { SW.arrived = null; swSwap(['.sw-count']); const s = document.getElementById('swSay'); if (s) s.textContent = ''; }, SW_SAY);
    const s = document.getElementById('swSay'); if (s) s.textContent = tr(n === 1 ? `${n} more place found near you: it comes next in the deck.` : `${n} more places found near you: they come next in the deck.`);
  }
  const c = root.querySelector('.sw-card');
  if (!c) return refreshSwipe();   // loading, or finished: drawn again
  if (c.dataset.gone) return;   // flying off: the next drawing (swDecide) has them
  if (c.dataset.drag) { SW.stale = true; swSwap(['.sw-count']); return; }   // held: the count now, the deck when it lets go
  swCardRefresh(true);
}
// Parts of the deck drawn again in place (the count's line, the deck, its buttons), nothing else: not the picks, whose
// comment the host may be typing. Parts that come or go (a deck that ends) draw the whole deck again.
function swSwap(parts){
  const root = document.getElementById('swipe'); if (!root) return;
  const t = document.createElement('div'); t.innerHTML = swipeInner();
  const pairs = parts.map(s => [root.querySelector(s), t.querySelector(s)]);
  if (pairs.some(([a, b]) => !a !== !b)) { root.innerHTML = t.innerHTML; swFitSoon(); return; }
  for (const [a, b] of pairs) if (a) a.replaceWith(b);
  swFitSoon();
}
function moreNote(){
  if (!AUTH) return ''; const left = moreLeft();
  if (left) return `<div class="rv-more"><b>${left} more ${left === 1 ? 'place' : 'places'} to look at</b><p>${left === 1 ? 'Our research found it near you. Keep it if you like it: only what you keep goes in your guide.' : 'Our research found them near you. Keep the ones you like: only those go in your guide.'}</p><a class="btn small" href="#nearby">Look at them</a></div>`;
  if (swWaiting()) return `<div class="rv-more"><b>We are looking for more places near you</b><p>It takes a few minutes. Wait for them here, or send now: they will wait for you in your editor.</p></div>`;
  return '';
}
async function loadPlaces(cat){
  if (SW.lists[cat] || SW.loading) return;
  // The editor's restaurants and bars: the guide's house (editor.js eatHouse), 8 km, one Nearby Search; never a town looked up.
  const eat = pdIs(cat), h = eat ? eatHouse() : null;
  if (eat && !h) return;
  SW.loading = true; SW.err = ''; refreshSwipe();
  try {
    const q = eat ? new URLSearchParams({ cat, lat: String(h.lat), lng: String(h.lng), radius: '8000', lang: UIL })
      : new URLSearchParams({ cat, lang: UIL, radius: String(({ '15 min': 6000, '30 min': 15000, '45 min': 25000, '1 hour': 30000 })[v('radius')] || 10000), want: swWant().join('|') });
    if (!eat) { if (A.lat && A.lng) { q.set('lat', A.lat); q.set('lng', A.lng); } else q.set('town', [v('town'), v('region')].filter(Boolean).join(', ')); }
    const r = await fetch('/api/places?' + q); const d = await r.json();
    // No position from the listing: the town was searched on Google, whose position may be kept 30 days only. It is dated
    // (pos, as a place's), so the build looks for the town in our own sources and the weekly renewal keeps it in time.
    if (!d.ok) SW.err = d.message || 'Could not load places.'; else { SW.lists[cat] = d.places; d.places.forEach(p => SW.mem.set(p.id, p)); if (!eat && !A.lat && d.lat) { A.lat = d.lat; A.lng = d.lng; A.pos = { from: 'google', at: new Date().toISOString().slice(0, 10) }; queueSave(); } }
  } catch (e) { SW.err = 'Could not load places. Check your connection.'; }
  finally {
    SW.loading = false;
    // The editor's restaurants or bars with none left to show (all in the guide or turned down here): the deck closes to its line at once.
    if (eat && SW.cat === cat && SW.lists[cat] && !(pdList(cat) || []).length) { render(); const x = document.getElementById(cat + 'Deck'); if (x && document.activeElement === document.body) x.focus({ preventScroll: true }); }
    else refreshSwipe();
  }
}
function swipeHTML(){
  if (window.__placesOff) return `<div class="note full"><div>We cannot search places near you right now. Add the ones you recommend below.</div></div>`;
  if (!v('town') && !A.lat) return `<div class="note full"><div>Add your town in <a href="#listing">Your listing</a> first, so we know where to look.</div></div>`;
  swCat('todo');
  return `<div class="full sw" id="swipe">${swipeInner()}</div><p class="sr" id="swSay" aria-live="polite" translate="no"></p>`;
}
// The deck (docs/plan-fast-builder.md, step 5): one big card at a time, the next ones showing behind it. Drag it right to
// recommend, left to skip (it follows the finger), or use the buttons or the arrow keys. Each yes lands in the phone.
// "(1,204 reviews)" in the maker's language, the count grouped as that language groups it (the sentence is found with the
// plain number, which the translation's gap takes; the grouped one goes in after).
const swReviews = n => tr(`(${+n} reviews)`).replace(String(+n), numUI(n, 0));
const swWant = () => [...(Array.isArray(A.interests) ? A.interests : []), ...(Array.isArray(A.guests) ? A.guests : [])];
function swipeInner(){
  // The editor's restaurants and bars (SW.cat 'eat', 'night'): Your area does not steer them, their decisions are the deck's
  // own (pdDecided: a yes is a place in the list, a no stays on this device), and Undo is theirs (pdOf(k).last).
  const eat = pdIs(SW.cat), K = eat ? PD_KINDS[SW.cat] : null;
  const key = [v('radius'), ...swWant()].join('|'); if (!eat && SW.key !== key) { SW.key = key; SW.lists = Object.fromEntries(Object.entries(SW.lists).filter(([c]) => pdIs(c))); SW.seq = null; SW.openAt = 0; }   // Your area changed: the deck follows, what the host decided stays
  const list = swList(), S = eat ? pdDecided(SW.cat) : swipes(), yes = Object.values(S).filter(x => x.d === 'yes').length;
  const tabs = SW_CATS.length > 1 ? `<div class="sw-tabs" role="tablist">${SW_CATS.map(([k, l]) => `<button type="button" role="tab" data-swcat="${k}" aria-selected="${k === SW.cat}">${l}</button>`).join('')}</div>` : '';
  if (!list) { if (!SW.loading && !SW.err) setTimeout(() => loadPlaces(SW.cat), 0); return tabs + `<p class="sw-count" aria-hidden="true"></p><div class="sw-empty sw-slot">${SW.err ? `<span>${esc(SW.err)}</span>` : '<span class="sw-wait"><span class="spin dark"></span><span>Looking for places near you…</span></span>'}</div>`; }
  const left = list.filter(p => !S[p.id]), seen = list.length - left.length;
  left.slice(0, 2).forEach(swLiveAsk);   // the card on top and the next one
  const p = left[0] && swLive(left[0]), kind = p && (isOurs(p.id) || eat) && !p.photo;   // a researched card with no picture (yet): its kind's icon; a restaurant or a bar with none: the list's icon, in the step's colour
  const kic = p && (eat ? K.icon : p.icon && ENG_ICON[p.icon] ? p.icon : 'todo');
  if (!SW.openAt && !eat) SW.openAt = Date.now();   // when the deck first showed a card or its end (swOrder)
  const closed = p && isOurs(p.id) && p.gid ? p.closed || null : null, gone = closed === 'permanent';   // Google's word, live (swLiveAsk)
  const last = eat ? pdOf(SW.cat).last : SW.last, undo = last && S[last] ? ' <button type="button" class="sw-undo" data-swlast="1">Undo</button>' : '';
  if (eat && !p) return pdEndHTML(SW.cat);   // the restaurants or bars seen: the deck closes to one quiet line (editor.js)
  // Cards that just came (swArrive): for a few seconds the line says how many instead of the picks (shown, not said: #swSay says it once).
  const came = SW.arrived && SW.arrived.until > Date.now() ? SW.arrived.n : 0;
  const count = `<p class="sw-count" role="status">${came ? `<span><span>${p ? `${seen + 1} of ${list.length}` : `All ${list.length} seen`}</span> · <b class="sw-new" aria-hidden="true">${came} more ${came === 1 ? 'place' : 'places'} found</b></span>` : `${p ? `${seen + 1} of ${list.length}` : `All ${list.length} seen`} · ${yes} recommended`}${undo}</p>`;
  const card = p ? `<div class="sw-deck">${left.length > 2 ? '<i class="sw-back b2" aria-hidden="true"></i>' : ''}${left.length > 1 ? '<i class="sw-back" aria-hidden="true"></i>' : ''}
      <article class="sw-card" data-pid="${esc(p.id)}" tabindex="0" aria-label="${esc(p.name)}: arrow right to recommend, arrow left to skip">
        <div class="sw-ph${kind ? ' sw-kind' : ''}" style="${p.photo ? `background-image:url('${esc(p.photo)}')` : kind ? `--kc:${eat ? K.colour : esc(swKindColour())}` : ''}">${p.photo ? '' : kind ? `<div class="sw-icw"><span class="sw-ic" data-kind="${esc(kic)}" aria-hidden="true">${ENG_ICON[kic] || ENG_TODO}</span></div>` : `<span>${esc((p.type || '').slice(0, 1))}</span>`}
          <span class="sw-stamp yes" aria-hidden="true">Recommend</span><span class="sw-stamp no" aria-hidden="true">Not for us</span>
          <div class="sw-on"><small>${esc([p.type, p.km != null ? numUI(p.km) + ' km' : ''].filter(Boolean).join(' · '))}</small><h3>${esc(p.name)}</h3>
            <p>${closed ? `<b class="sw-closed ${closed}">${closed === 'permanent' ? 'Permanently closed' : 'Temporarily closed'}</b> · ` : ''}${p.rating ? `<span class="sw-rt" translate="no"><b>★ ${numUI(p.rating, 1, 1)}</b> ${p.reviews ? esc(swReviews(p.reviews)) : ''}</span> · ` : ''}<a href="${esc(swMaps(p) || gmLink(p.name, p.id))}" target="_blank" rel="noopener" translate="no">Google Maps</a></p>${swBy(p)}</div></div>
        ${p.summary || gone ? `<div class="sw-tx">${gone ? '<p class="sw-gone">It cannot be added. If you know it is open, add it yourself by its name.</p>' : ''}${p.summary ? `<p class="sw-sum" translate="no">${esc(p.summary)}</p>` : ''}</div>` : ''}
      </article></div>
    <div class="sw-btns${gone ? ' gone' : ''}"><button type="button" class="sw-no" data-sw="no">${svg('<path d="M6 6l12 12M18 6L6 18"/>').replace('stroke-width="2.2"', 'stroke-width="2.4" width="16" height="16"')}Not for us</button><button type="button" class="sw-yes" data-sw="yes"${gone ? ' aria-disabled="true"' : ''}>${I.heart.replace('stroke-width="2.2"', 'stroke-width="2.2" width="18" height="18"')}Recommend</button></div>`
    // No card left. While the research's things to do are still to come it is a waiting card, in the card's place: no
    // tick, the maker's sign turning slowly, the time left, and that the host can go on. The cards take its place by
    // themselves when they come (swArrive). The tick and "that is all" only when nothing more is coming.
    : swWaiting() ? `<div class="sw-empty sw-slot sw-end sw-more" role="status"><span class="sw-endic" aria-hidden="true"><span class="spin dark"></span></span><b>More places are on their way.</b><span class="sw-left" translate="no">${esc(tr(swLeftWords()))}</span><span>You can go on to the next step: they will wait for you here.</span></div>`
    : `<div class="sw-empty sw-slot sw-end"><span class="sw-endic" aria-hidden="true">${CHECK}</span><b>That’s all for ${esc(SW_CATS.find(c => c[0] === SW.cat)[1].toLowerCase())}.</b><span>Missing one? Add it below.</span></div>`;
  swFitSoon();
  const picks = CM.fd || eat ? [] : swOnce(Object.values(S).filter(x => x.d === 'yes' && x.cat === SW.cat).map(swShown));   // on a first draft the kept places are the step's own list, under the deck (editor.js)
  return `${tabs}${count}${card}
    ${picks.length ? `<div class="sw-picks"><b>Your picks</b>${picks.map(x => { const nm = x.gone ? 'A place you kept' : x.name, link = swMaps(x);
      return `<div class="sw-pick"><span>${esc(nm)}${link ? ` <small><a href="${esc(link)}" target="_blank" rel="noopener" translate="no">Google Maps</a></small>` : ''}</span>
      <input type="text" data-swc="${esc(x.id)}" value="${esc(x.c || '')}" placeholder="Why you love it, when to go (optional)" aria-label="${x.gone ? 'Comment on this place' : `Comment on ${esc(nm)}`}"><button type="button" class="x" data-swundo="${esc(x.id)}" aria-label="${x.gone ? 'Remove this place' : `Remove ${esc(nm)}`}">×</button></div>`; }).join('')}</div>` : ''}`;
}
// Google's rule for a photo: its authors, when Google names them, shown with it ("Photo: Ana", the name a link to their page).
// In memory only, like the rest of the card: a swipe never keeps them.
const swBy = p => p.photo && (p.photoBy || []).length ? `<p class="sw-by">Photo: ${p.photoBy.map(a => a.uri ? `<a href="${esc(a.uri)}" target="_blank" rel="noopener" translate="no">${esc(a.name)}</a>` : `<span translate="no">${esc(a.name)}</span>`).join(', ')}</p>` : '';
function refreshSwipe(){ const el = document.getElementById('swipe'); if (el) el.innerHTML = swipeInner(); }
// A card's words: two lines at most, cut after a whole word with "…", never inside one (the line-clamp of CSS may cut a
// word to fit its ellipsis). Done once the card is on the page (its width known), and again when the fonts or the width change.
function swFit(){
  for (const p of document.querySelectorAll('#swipe .sw-tx p.sw-sum')) {
    const full = p.dataset.full || (p.dataset.full = p.textContent), fits = () => p.scrollHeight <= p.clientHeight + 1;
    p.textContent = full; if (fits()) continue;
    const w = full.split(/\s+/), cut = k => w.slice(0, k).join(' ').replace(/[\s,;:.·]+$/u, '') + '…';
    let lo = 1, hi = w.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; p.textContent = cut(mid); if (fits()) lo = mid; else hi = mid - 1; }
    p.textContent = cut(lo);
  }
}
const swFitSoon = () => { clearTimeout(SW.fitT); SW.fitT = setTimeout(swFit, 0); };
if (document.fonts && document.fonts.ready) document.fonts.ready.then(swFit);
window.addEventListener('resize', swFitSoon);
// A decision: the card flies off the way it went, the next one comes up (with the focus, for keyboard users), the phone follows.
// A yes on a researched card Google says is permanently closed (12 Nov 2026): the card comes back, a toast says why, nothing
// is saved. Its answer not known yet: asked first (at most OPEN_WAIT, the Recommend button busy), then decided; no answer
// lets the yes through.
const swBackHome = c => { c.style.transition = ''; c.style.transform = ''; c.style.opacity = ''; c.style.setProperty('--yes', 0); c.style.setProperty('--no', 0); };
function swDecide(d, c, asked){
  const id = c && c.dataset.pid, p = id && ((swList() || []).find(x => x.id === id) || SW.mem.get(id)); if (!p || c.dataset.gone) { if (c && !c.dataset.gone) { swBackHome(c); refreshSwipe(); } return; }
  if (d === 'yes' && isOurs(id) && p.gid) {
    const L = SW.live.get(p.gid);
    if (L && L.closed === 'permanent') { swBackHome(c); toast(OPEN_NO); return; }
    if ((L === 'wait' || L === undefined) && !asked) {
      if (c.dataset.busy) return; c.dataset.busy = '1'; swBackHome(c);
      const y = document.querySelector('[data-sw="yes"]'); if (y) { y.setAttribute('aria-busy', 'true'); y.disabled = true; }
      if (L === undefined) swLiveAsk(p);
      Promise.race([SW.asking.get(p.gid), new Promise(r => setTimeout(r, OPEN_WAIT))]).then(() => {
        delete c.dataset.busy; const n = document.querySelector('.sw-card'), y2 = document.querySelector('[data-sw="yes"]');
        if (y2) { y2.removeAttribute('aria-busy'); y2.disabled = false; }
        if (n && n.dataset.pid === id) swDecide(d, n, true);
      });
      return;
    }
  }
  c.dataset.gone = '1';
  // Google's card: its id and the host's decision, nothing of Google's. A researched card is ours: it keeps its name and
  // where it is (the build finds it among the research by that name), not the rating or photo Google gave it.
  // The editor's restaurants and bars: nothing in the answers; a yes is a place in the guide's list, a no stays on this device (editor.js pdDecide).
  const eat = pdIs(SW.cat);
  if (eat) pdDecide(SW.cat, id, d, p);
  else {
    swipes()[id] = { id, d, cat: SW.cat, ...(isOurs(id) ? { name: p.key || p.name, type: p.type, maps: p.maps, lat: p.lat, lng: p.lng, km: p.km, ...(p.gid ? { gid: p.gid } : {}) } : {}) };   // gid: the id Google located it by (ours to keep), so the build and the deck know it from Google's own card
    SW.last = id; log('swipe', d); queueSave();
    if (CM.fd) fdDeckPut(id, d);   // a first draft: a yes goes into the guide's draft at once too (editor.js)
  }
  const dir = d === 'yes' ? 1 : -1, keys = document.activeElement === c;
  c.style.transition = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'none' : ''; c.style.setProperty('--' + d, 1);
  c.style.transform = `translateX(${dir * 130}%) rotate(${dir * 14}deg)`; c.style.opacity = '0';
  // A yes the list below shows, or the last restaurant (the deck closes): the step drawn again; else the deck alone.
  setTimeout(() => { if ((CM.fd || eat) && d === 'yes' || (eat && !(swList() || []).some(x => !pdDecided(SW.cat)[x.id]))) render(); else refreshSwipe(); if (keys) { const n = document.querySelector('.sw-card'); if (n) n.focus({ preventScroll: true }); } }, 240);
  softRefresh(); phoneSoon();
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-swcat]'); if (t) { SW.cat = t.dataset.swcat; refreshSwipe(); loadPlaces(SW.cat); return; }
  const b = e.target.closest('[data-sw]'); if (b) return swDecide(b.dataset.sw, document.querySelector('.sw-card'));
  if (e.target.closest('[data-swlast]') && pdIs(SW.cat)) return pdUndo(SW.cat);   // the editor's restaurants and bars (editor.js)
  if (e.target.closest('[data-swlast]')) { const was = swipes()[SW.last]; if (CM.fd && was && was.d === 'yes') fdDeckDrop(SW.last); delete swipes()[SW.last]; SW.last = null; queueSave(); if (CM.fd && was && was.d === 'yes') render(); else refreshSwipe(); softRefresh(); phoneSoon(); return; }
  const u = e.target.closest('[data-swundo]'); if (u) { const s = swipes(); delete s[u.dataset.swundo]; queueSave(); refreshSwipe(); softRefresh(); phoneSoon(); }
});
document.addEventListener('keydown', e => {
  const c = e.target.closest && e.target.closest('.sw-card'); if (!c || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
  e.preventDefault(); swDecide(e.key === 'ArrowRight' ? 'yes' : 'no', c);
});
// The drag: the card follows the finger and tilts; past 90 px it goes, short of that it comes back. Vertical moves still
// scroll the page (touch-action: pan-y), and the browser then cancels the drag.
document.addEventListener('pointerdown', e => {
  const c = e.target.closest && e.target.closest('.sw-card'); if (!c || e.button > 0 || e.target.closest('a') || c.dataset.gone) return;
  const x0 = e.clientX; let dx = 0, moved = false;
  const move = ev => {
    dx = ev.clientX - x0; if (!moved && Math.abs(dx) < 6) return;
    if (!moved) { moved = true; c.dataset.drag = '1'; try { c.setPointerCapture(e.pointerId); } catch (er) { /* the pointer is gone */ } }
    c.style.transition = 'none'; c.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
    c.style.setProperty('--yes', Math.max(0, Math.min(1, dx / 90))); c.style.setProperty('--no', Math.max(0, Math.min(1, -dx / 90)));
  };
  const up = () => {
    c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up);
    delete c.dataset.drag;
    if (moved && Math.abs(dx) > 90) return swDecide(dx > 0 ? 'yes' : 'no', c);
    c.style.transition = ''; c.style.transform = ''; c.style.setProperty('--yes', 0); c.style.setProperty('--no', 0);
    if (SW.stale) { SW.stale = false; swCardRefresh(); }   // a picture that came while the card was held
  };
  c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
});
document.addEventListener('input', e => { const id = e.target.dataset && e.target.dataset.swc, s = id && swipes()[id]; if (s) { if (e.target.value) s.c = e.target.value; else delete s.c; queueSave(); phoneSoon(); } });


/* ---------- Host lists: places (name or link + comment) and the rubbish plan ---------- */
const DAYS7 = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']];
const BIN_ROWS = [['organic', 'Organic (food scraps)'], ['packaging', 'Packaging (plastic, cans)'], ['paper', 'Paper and cardboard'], ['glass', 'Glass'], ['rest', 'General waste']];
const placeRowsRaw = k => (Array.isArray(A[k]) && A[k].length ? A[k] : [{ p: '', c: '' }]);
// A row counts with a name, or with a place picked on Google and no name yet (its name is asked, else looked up at the build).
const placeRows = k => (Array.isArray(A[k]) ? A[k] : []).filter(r => r && (String(r.p || '').trim() || r.gid));
// A place picked on Google keeps only its id: its own name is Google's, shown and never kept (places README rules 19 and
// 28). gName(id): that name as this page knows it, from the cards and suggestions it has loaded, else asked of Google by
// the id (/api/places?name=, in the maker's language) and held in memory for the visit: never in the answers, the device's
// storage, the account or a log. One question per place and per visit, none for a place that has a name of the host's or
// of ours, at most GN.max a visit, no second try; the questions are counted in the maker's own log (log('gname'): the
// event alone). Asked a moment after the page is drawn, so that a deck loading its cards answers first, for free. While
// the answer is on its way, and if none comes (no key, offline, the cap), a row says what it said before.
const GN = { names: new Map(), asked: new Set(), wait: new Set(), n: 0, max: 40, timer: 0, paint: 0, late: false };
const gKnown = id => { const m = SW.mem.get(id) || PS.seen.get(id); return (m && m.name) || GN.names.get(id) || ''; };
function gName(id){
  id = String(id || ''); if (!id || isOurs(id)) return '';
  const k = gKnown(id); if (k) return k;
  if (!GN.asked.has(id) && !GN.wait.has(id) && !window.__placesOff) { GN.wait.add(id); clearTimeout(GN.timer); GN.timer = setTimeout(gAsk, 1200); }
  return '';
}
function gAsk(){
  for (const id of [...GN.wait]) { GN.wait.delete(id);
    if (gKnown(id) || GN.asked.has(id) || GN.n >= GN.max || window.__placesOff) continue;
    GN.asked.add(id); GN.n++; log('gname');
    fetch('/api/places?' + new URLSearchParams({ name: id, lang: UIL })).then(r => r.json())
      .then(d => { if (d && d.ok && d.name) { GN.names.set(id, String(d.name)); clearTimeout(GN.paint); GN.paint = setTimeout(gPaint, 200); } }).catch(() => {});   // no answer: the row stays as it is
  }
}
// A name has come: the lines under the rows' fields, Your picks (not under a comment being typed: when the host leaves it),
// the phone or the full-page preview.
const gTyping = () => { const a = document.activeElement, sw = document.getElementById('swipe'); return !!(a && sw && sw.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName)); };
function gPaint(){
  document.querySelectorAll('input[data-gs][data-pl]').forEach(el => { const r = placeRowsRaw(el.dataset.pl)[+el.dataset.i]; if (r && r.gid && !twRow(r) && el.parentElement.querySelector('.pl-at')) plShow(el, r); });
  document.querySelectorAll('.pl-picked[data-plrow] .pl-pk').forEach(el => { const [k, i] = el.parentElement.dataset.plrow.split(':'), r = placeRowsRaw(k)[+i]; if (r && r.gid) el.outerHTML = plPickHTML(k, r, +i); });
  if (document.getElementById('swipe')) { if (gTyping()) GN.late = true; else refreshSwipe(); }
  if (document.querySelector('.pv-bar')) renderPreview(); else phoneSoon();
}
document.addEventListener('focusout', () => { if (GN.late) setTimeout(() => { if (GN.late && !gTyping()) { GN.late = false; refreshSwipe(); } }, 0); });
// A list's rows as the phone and the full-page preview show them: a row with the host's own name is a line of theirs
// (rowItems); a row picked on Google with no name of the host's is listed by Google's name, beside "Google Maps", as a
// kept card is (rowPicks), once this page knows it.
// A row picked (8 Dec 2026) keeps { p: '', gid, q, c }: q, the words the host typed that name the place (placename.js), is
// shown only while Google's name is not known on this page (after a reload, before gName answers).
const rowItems = k => placeRows(k).filter(r => String(r.p || '').trim()).map(r => r.p + (r.c ? ': ' + r.c : ''));
const rowPicks = k => placeRows(k).filter(r => !String(r.p || '').trim() && r.gid && !twRow(r) && (gName(r.gid) || String(r.q || '').trim())).map(r => ({ id: r.gid, name: gName(r.gid) || String(r.q).trim(), c: r.c || '' }));
document.addEventListener('input', e => {
  const t = e.target; if (!t.dataset || !t.dataset.pl) return;
  const k = t.dataset.pl, rows = placeRowsRaw(k).map(r => ({ ...r })), r = rows[+t.dataset.i]; r[t.dataset.f] = t.value;
  if (t.dataset.f === 'p') { delete r.gid; delete r.q; delete r.at; delete r.km; if (twRow(r) && !twFold(r.p).includes(twFold(r.town))) twDrop(r); plShow(t, r); }   // another name: no longer the place picked (a town stays while its name is still in the words)
  set(k, rows);
});
document.addEventListener('click', e => {
  const add = e.target.closest('[data-pladd]'); if (add) { const k = add.dataset.pladd; PL.edit = ''; set(k, [...placeRowsRaw(k), { p: '', c: '' }]); render(); return; }
  const rm = e.target.closest('[data-plrm]'); if (rm) { const k = rm.dataset.plrm, rows = placeRowsRaw(k).filter((_, i) => i !== +rm.dataset.i); PL.edit = ''; set(k, rows.length ? rows : [{ p: '', c: '' }]); render(); return; }
  // Change: the row picked becomes a search row again, its field holding the host's own words, the place still kept until
  // they type; left without a word, it is the place picked again.
  const ch = e.target.closest('[data-plchg]'); if (ch) { const [k, i] = ch.dataset.plchg.split(':'); PL.edit = ch.dataset.plchg; plRowSwap(k, +i);
    const el = document.querySelector(`input[data-pl="${k}"][data-i="${i}"]`); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); if (el.value.trim()) psType(el); } }
});
/* ---------- A row of the host's lists: being typed, or a place picked (8 Dec 2026) ----------
   Yohann's test of 8 Dec 2026: "I selected bowling El vendrell, but it's not added to the list"; "How do I know when a place
   that I've added is saved? [...] you are able to click next with the text box still white"; "I ended up adding l'obrador
   twice. If it's the same place, it should not be allowed." Before, a pick whose typed words did not name the place emptied
   the field and asked "Now type its name" (it read as a failure), and a picked row looked like one being typed.
   - A row being typed: the white field, Google's suggestions under it (and our towns), the line under it.
   - A place picked: no field any more. Its name as a title (Google's, shown live from this page's memory, or asked again by
     its id after a reload, gName; never saved), its line (where, how far, "Google Maps"), the mark "Added", the comment
     under it, and a quiet "Change" that brings the field back for that row. Nothing asks the host to type a name: saved is
     { p: '', gid, q, c }, q the words typed that name the place (placename.js, '' when none); the build names it from our
     own directory, else from q, else it waits in the editor for a name. A row saved before with p and gid shows p as its title.
   - The same place twice is refused at once (plDupOf): a pick of a place already in the list (a row, a kept card of the
     Attractions deck) or in the other of Eat and drink and Nightlife; a typed name already in the list, when the host leaves
     the field. The row says so for a moment and stays a search row. */
const PL = { edit: '', said: 0 };
const plPicked = (k, r, i) => !!r && !!r.gid && !twRow(r) && PL.edit !== k + ':' + i;
function plPickHTML(k, r, i){
  const s = PS.seen.get(r.gid), own = String(r.p || '').trim(), late = s || own ? '' : gName(r.gid), name = s ? s.name : late || own || String(r.q || '').trim();
  const where = s ? [s.where, s.km ? numUI(s.km) + '\u00a0km' : ''].filter(Boolean).join(' · ') : '', g = !!(s || late);
  const link = `<a href="${esc(gmLink(own || name || '', r.gid))}" target="_blank" rel="noopener" translate="no">Google Maps</a>`;
  return `<div class="pl-pk"${g ? ' data-glive' : ''}><p class="pl-top"><span class="pl-ok"><span aria-hidden="true">✓</span> Added</span><button type="button" class="pl-chg" data-plchg="${k}:${i}" aria-label="Change place ${i + 1}">Change</button></p>
    ${name ? `<b class="pl-nm" translate="no">${esc(name)}</b>` : '<b class="pl-nm">A place you picked</b>'}<small class="pl-wh">${where ? `<span translate="no">${esc(where)}</span> · ` : ''}${link}</small></div>`;
}
function plRowHTML(k, r, i){
  const ta = `<textarea data-pl="${k}" data-i="${i}" data-f="c" rows="2" placeholder="Your comment: what to order, when to go…" aria-label="Comment on place ${i + 1}">${esc(r.c)}</textarea>`, x = `<button type="button" class="x" data-plrm="${k}" data-i="${i}" aria-label="Remove place ${i + 1}">×</button>`;
  if (plPicked(k, r, i)) return `<div class="pl-row pl-picked" data-plrow="${k}:${i}">${plPickHTML(k, r, i)}${x}${ta}</div>`;
  const val = String(r.p || '').trim() ? r.p : r.gid ? r.q || '' : r.p;
  return `<div class="pl-row" data-plrow="${k}:${i}"><input type="text" data-pl="${k}" data-i="${i}" data-f="p" ${psAttrs(`sug_${k}_${i}`)} value="${esc(val)}" placeholder="Start typing the name" aria-label="Place ${i + 1}"><div class="pl-sug" id="sug_${k}_${i}" role="listbox" aria-label="Places on Google" hidden></div>${plAt(r)}${ta}${x}</div>`;
}
// One row drawn again where it is: the rest of the step stays as it is (a comment being typed elsewhere, the scroll).
function plRowSwap(k, i){ const el = document.querySelector(`[data-plrow="${k}:${i}"]`), r = placeRowsRaw(k)[i]; if (el && r) el.outerHTML = plRowHTML(k, r, i); }
const plFold = x => plainName(x);
// One rule for the builder's rows and the editor's lists (places README rule 38; the editor since 8 Dec 2026): a place o
// ({ gid, name }) is an entry e ({ gid, names }) when both have a Google id and it is the same, or, when one of the two has
// none, when a name of the entry is the same in plain letters (two places of one name with two ids stay two).
const plSameAs = (o, e) => { if (!e) return false; const id = o.gid ? String(o.gid) : '', eid = e.gid ? String(e.gid) : '';
  if (id && eid) return id === eid; const nm = plFold(o.name); return !!nm && (e.names || []).some(x => plFold(x) === nm); };
// The words that refuse it, or '': in its own list, else in the other of Eat and drink and Nightlife (Eat and drink keeps it).
const plDupWords = (o, own, other, otherName) => own.some(e => plSameAs(o, e)) ? 'Already in your list.' : other && other.some(e => plSameAs(o, e)) ? `Already in ${otherName}.` : '';
// The other list of a place to eat or a night out, for both the builder's keys and the editor's sections.
const PL_OTHER = { favEat: 'favNight', favNight: 'favEat', restaurants: 'nightlife', nightlife: 'restaurants' };
const PL_LIST_NAME = { favEat: 'Eat and drink', favNight: 'Nightlife', restaurants: 'Eat and drink', nightlife: 'Nightlife' };
// Is this place (by its Google id, or by its name) already in this list, or in the other of Eat and drink and Nightlife?
// The words to say so, or ''.
function plDupOf(k, i, o){
  const rows = key => Array.isArray(A[key]) ? A[key] : [];
  const entry = r => r && { gid: r.gid, names: [r.p, r.q, r.gid ? gKnown(r.gid) : ''] };
  const S = swipes(), kept = x => x && x.d === 'yes';
  const own = rows(k).map((r, j) => j !== i && entry(r)).filter(Boolean);
  if (k === 'favDo') for (const x of Object.values(S)) if (kept(x) && x.cat === 'todo') own.push({ gid: x.id }, { gid: swGid(x) });
  if (k === 'favEat') for (const x of Object.values(S)) if (kept(x) && ['eat', 'coffee', 'drinks'].includes(x.cat)) own.push({ gid: x.id });
  const other = PL_OTHER[k];
  // A kept card is matched by its id only (as before): a typed name never meets it.
  return plDupWords(o, own.filter(e => e.gid || e.names), other ? rows(other).map(entry).filter(Boolean) : null, PL_LIST_NAME[other]);
}
// Refused: the row says why for a moment, where the host is looking (the line under the field), and stays a search row.
function plRefuse(el, words){
  const row = el.closest('.pl-row'), at = row && row.querySelector('.pl-at'); if (!at) return;
  const n = ++PL.said; at.outerHTML = `<p class="pl-at dup" role="status">${esc(words)}</p>`;
  el.focus();
  setTimeout(() => { if (n !== PL.said) return; const now = el.isConnected && el.closest('.pl-row'), a = now && now.querySelector('.pl-at.dup'), r = placeRowsRaw(el.dataset.pl)[+el.dataset.i]; if (a && r) a.outerHTML = plAt(r); }, 4000);
}
// A typed name already in the list, when the host leaves the field: not kept.
document.addEventListener('change', e => {
  const t = e.target; if (!t.dataset || !t.dataset.pl || t.dataset.f !== 'p' || t.dataset.gsp) return;
  const k = t.dataset.pl, i = +t.dataset.i, r = placeRowsRaw(k)[i]; if (!r || r.gid || twRow(r) || !String(r.p || '').trim() || psIsLink(r.p)) return;
  const dup = plDupOf(k, i, { name: r.p }); if (!dup) return;
  const rows = placeRowsRaw(k).map(x => ({ ...x })); rows[i].p = ''; set(k, rows); t.value = ''; plRefuse(t, dup); softRefresh(); phoneSoon();
});
// Leaving a row opened by Change without a word typed: the place picked again.
document.addEventListener('focusout', e => {
  const t = e.target; if (!PL.edit || !t.dataset || !t.dataset.pl || t.dataset.f !== 'p' || PL.edit !== t.dataset.pl + ':' + t.dataset.i) return;
  setTimeout(() => { if (document.activeElement === t || !PL.edit) return; const [k, i] = PL.edit.split(':'), r = placeRowsRaw(k)[+i]; PL.edit = ''; if (r && r.gid) plRowSwap(k, +i); }, 250);
});

/* ---------- A place's name, looked up on Google as the host types (the host's lists, and the places in the editor) ---------- */
// What Google suggests near the house, listed under the field so nothing is covered. Tapping one says which place it is, so a
// misspelt name still lands on the right one (Yohann, 30 Oct 2026: "llul de llebre" was not found at the build). A row keeps the
// host's own words and the place's Google id, nothing else of Google's (its terms: the id may be kept, not the name or the
// address); the worker locates it by the id and names it from our own sources. Google's name and address are shown for this
// session only, from PS.seen, in memory. A name typed and not picked, or a link, the worker searches as before.
const PS = { el: null, list: [], towns: [], on: -1, timer: 0, turn: 0, seen: new Map() };
// The host's words, with a capital to each word when they typed all in small letters ("ull de llebre": "Ull de Llebre").
const PS_SMALL = new Set('a al d de del dels des du el els en i la las le les los of the y'.split(' '));
const psWords = x => { const t = String(x || '').trim().replace(/\s+/g, ' '); return t !== t.toLowerCase() ? t : t.split(' ').map((w, i) => i && PS_SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(' '); };
const psAttrs = id => `data-gs role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}" autocomplete="off"`;
const psIsLink = x => /^(https?:|www\.)/i.test(String(x || '').trim());
const psHouse = () => (CM.on ? edF().house : A) || {};
function psDraw(){
  const el = PS.el, box = el && document.getElementById(el.getAttribute('aria-controls')); if (!box) return;
  // Our towns first (towns.js, from memory, so they are there before Google answers and stay where they are when it does),
  // "GeoNames" under them; then Google's places with "Google Maps" written at the foot of the list, as its terms ask of
  // content shown from it. One count for the keyboard: the towns, then Google's.
  const T = PS.towns, n = T.length + PS.list.length;
  box.innerHTML = T.map((t, i) => `<button type="button" role="option" class="pl-tw" id="${box.id}_${i}" data-psi="${i}" aria-selected="${i === PS.on}">${twTile(t.kind)}<span><b translate="no">${esc(t.n)}</b><small translate="no">${esc(twLine(t))}</small></span></button>`).join('')
    + (T.length ? '<span class="pl-gm pl-gn" aria-hidden="true" translate="no">GeoNames</span>' : '')
    + PS.list.map((s, j) => { const i = T.length + j; return `<button type="button" role="option" id="${box.id}_${i}" data-psi="${i}" aria-selected="${i === PS.on}"><b>${esc(s.name)}</b><small>${esc([s.where, s.km ? numUI(s.km) + '\u00a0km' : ''].filter(Boolean).join(' · '))}</small></button>`; }).join('')
    + (PS.list.length ? '<span class="pl-gm" aria-hidden="true" translate="no">Google Maps</span>' : '');
  if (PS.list.length) box.dataset.g = '1'; else delete box.dataset.g;   // Google's content on screen (gLiveNow)
  box.hidden = !n; el.setAttribute('aria-expanded', String(!!n));
  if (PS.on >= 0) el.setAttribute('aria-activedescendant', `${box.id}_${PS.on}`); else el.removeAttribute('aria-activedescendant');
  gLiveSync();
}
// Google's content may not sit on screen with a map that is not Google's. The builder's phone is drawn by preview.js and has
// no map; the editor's is the guide itself, whose lists have one. So while Google's suggestions or the place just found
// (data-glive) are in view, the editor's phone shows the guide's Home, which has none, and goes back to the step's screen after.
const gLiveNow = () => [...document.querySelectorAll('.pl-sug[data-g]:not([hidden]),[data-glive]')].some(e => !e.closest('details:not([open])') && (e.checkVisibility ? e.checkVisibility() : e.getClientRects().length > 0));   // a closed card's content keeps its boxes in Chrome
function gLiveSync(){
  const s = document.getElementById('cmPhone'), f = s && s.querySelector('iframe'); if (!f) return;
  const want = gLiveNow() ? 'home' : s.dataset.screen; if (f.dataset.shown === want) return;
  f.dataset.shown = want; try { f.contentWindow.location.replace(f.src.split('#')[0] + '#' + want); } catch (e) { /* gone meanwhile */ }   // the whole address: a bare '#home' would resolve against the builder's page
}
document.addEventListener('toggle', gLiveSync, true);   // a card opened or closed shows or hides what it found
function psClose(){ clearTimeout(PS.timer); PS.turn++; PS.list = []; PS.towns = []; PS.on = -1; psDraw(); PS.el = null; }
async function psAsk(el){
  const turn = ++PS.turn, h = psHouse(), text = el.value.trim(), q = new URLSearchParams({ suggest: h.lat ? text : [text, v('town')].filter(Boolean).join(', ') });
  if (h.lat) { q.set('lat', h.lat); q.set('lng', h.lng); }
  const d = await fetch('/api/places?' + q).then(r => r.json()).catch(() => ({}));   // no answer, no list: the host just goes on typing
  if (turn === PS.turn) { PS.list = d.ok ? d.places || [] : []; if (PS.on >= PS.towns.length) PS.on = -1; psDraw(); }   // a town the keyboard is on stays chosen
}
function psType(el){
  clearTimeout(PS.timer); if (PS.el && PS.el !== el) psClose(); PS.el = el;
  PS.towns = twNow(el); PS.on = -1;   // ours, from memory: at once, also when Google fails or is not set up
  if (el.value.trim().length < 3 || psIsLink(el.value) || window.__placesOff) { PS.turn++; PS.list = []; return psDraw(); }
  psDraw();   // the towns now; Google's rows of the words before stay under them until its answer replaces them
  PS.timer = setTimeout(() => psAsk(el), 300);
}
// A pick keeps of the words typed only those that name the place (placeNameFrom, placename.js), as q: "La Locanda dei Sapori
// El Vendrell" keeps "La Locanda dei Sapori"; a search phrase ("restaurant La Bisbal del Penedès") or a few letters ("bow")
// keep nothing. The row becomes a place picked (plRowHTML): nothing is asked of the host.
function psPick(i){
  const el = PS.el, nt = PS.towns.length;
  if (i < nt) { const t = PS.towns[i]; if (!t) return; psClose(); return twPick(t, el); }
  const s = PS.list[i - nt]; if (!s) return; psClose();
  PS.seen.set(s.id, s);
  if (el.dataset.gsp) return cmFindById(el.dataset.gsp, s.id, s, el.value);
  const k = el.dataset.pl, at = +el.dataset.i, dup = plDupOf(k, at, { gid: s.id });
  if (dup) return plRefuse(el, dup);
  const rows = placeRowsRaw(k).map(r => ({ ...r })), r = rows[at];
  r.p = ''; r.q = psWords(placeNameFrom(el.value, s)); r.gid = s.id; delete r.at; delete r.km; twDrop(r);   // at and km: what rows picked before 10 Nov 2026 kept of Google's
  PL.edit = ''; set(k, rows); log('place', 'picked'); plRowSwap(k, at); softRefresh(); phoneSoon();
  const ta = document.querySelector(`textarea[data-pl="${k}"][data-i="${at}"]`); if (ta) ta.focus({ preventScroll: true });
}
// Under the name: which place it is, with "Google Maps" opening it by its id, or that it is not matched yet (not while typing:
// see theme2.css). Google's name and address while this session remembers the pick; after a reload its name, asked again
// (gName), or that it is matched while the answer is on its way or if none comes.
function plAt(r){
  if (twRow(r)) return twAt(r);
  const none = !String(r.p || '').trim() || psIsLink(r.p) || window.__placesOff;
  if (r.gid) { const s = PS.seen.get(r.gid), late = s || String(r.p || '').trim() ? '' : gName(r.gid), link = `<a href="${esc(gmLink(r.p || late, r.gid))}" target="_blank" rel="noopener" translate="no">Google Maps</a>`;   // late: after a reload, a row with no name of the host's has Google's asked again
    return `<p class="pl-at ok"${s || late ? ' data-glive' : ''}><span aria-hidden="true">✓</span> ${s ? `<span translate="no">${esc([s.name, s.where, s.km ? numUI(s.km) + '\u00a0km' : ''].filter(Boolean).join(' · '))}</span>` : late ? `<span translate="no">${esc(late)}</span>` : 'Matched on'} ${link}</p>`; }
  return `<p class="pl-at${none ? '' : ' miss'}">${none ? '' : 'Not matched on Google. Pick it from the list, or keep it as typed: it may have no map pin.'}</p>`;
}
function plShow(el, r){ el.parentElement.querySelector('.pl-at').outerHTML = plAt(r); }
document.addEventListener('input', e => { if (e.target.dataset && e.target.dataset.gs !== undefined) psType(e.target); });
document.addEventListener('focusin', e => { const t = e.target; if (!t.dataset || t.dataset.gs === undefined) return; if (twOn(t)) twLoad();
  const r = placeRowsRaw(t.dataset.pl)[+t.dataset.i] || {}; if (t.value.trim() && !r.gid && !twRow(r)) psType(t); });
document.addEventListener('focusout', e => { if (e.target === PS.el) setTimeout(() => { if (PS.el && document.activeElement !== PS.el) psClose(); }, 200); });
document.addEventListener('mousedown', e => { if (e.target.closest && e.target.closest('.pl-sug')) e.preventDefault(); });   // the field keeps the focus, so the list stays for the click
document.addEventListener('click', e => { const o = e.target.closest && e.target.closest('[data-psi]'); if (o) psPick(+o.dataset.psi); });
document.addEventListener('keydown', e => {
  if (e.target !== PS.el) return; const n = PS.towns.length + PS.list.length;
  if (e.key === 'Escape' && n) { e.preventDefault(); e.stopPropagation(); PS.turn++; PS.list = []; PS.towns = []; psDraw(); }
  else if (e.key === 'Enter' && PS.on >= 0) { e.preventDefault(); psPick(PS.on); }
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) { e.preventDefault(); PS.on = (PS.on + (e.key === 'ArrowDown' ? 1 : n)) % n; psDraw(); }
});
/* ---------- How things work: what the house has, offered as line starts (engine/src/modules/info/README.md, rule 17).
   Nothing in a listing says how the boiler works, but it says what the house has. The things guests most often get stuck
   on (INFO.HOW_ASKS, the guide's own list) are offered above the text, those this house has: a tap starts a line with the
   thing's name in the host's language ("Heating: ") and the host finishes it. A line nobody finished never reaches the
   guide (INFO.tipSaid). No offer for a house whose list has none of them. ---------- */
// Ready-made tips (rule 18): what is true of most holiday homes and needs nothing only the host knows, those that fit this
// house (INFO.tipsFit over the guide's own list, INFO_TIPS), most useful first, the first six and then the rest. A tick
// puts the tip in the guide (A.howTips: ids), another tick takes it out; none is ticked for the host. Shown in the maker's
// language; the guide holds each in its six. Nothing here is a fact about one house: those are the lines below.
const HOWT = { all: false, first: 6 };
const howTipsOn = () => Array.isArray(A.howTips) ? A.howTips : [];
const howTipsFit = () => INFO.tipsFit(INFO_TIPS, amenNow());
function howTipsHTML(){
  const fit = howTipsFit(); if (!fit.length) return '';
  const on = new Set(howTipsOn()), all = HOWT.all || fit.length <= HOWT.first + 1 || fit.slice(HOWT.first).some(t => on.has(t.id)), show = all ? fit : fit.slice(0, HOWT.first);
  return `<div class="f full how-tips" id="how_tips"><span class="lab" id="l_howtips">Ready-made tips <span class="opt">optional</span></span>
    <p class="hint">True of most homes. Tick the ones you want: they go into your guide as they are, already in your guests’ languages.</p>
    <div class="tx-list" role="group" aria-labelledby="l_howtips">${show.map(t => `<label class="tx-row"><input type="checkbox" data-howtip="${esc(t.id)}"${on.has(t.id) ? ' checked' : ''}><span translate="no">${esc(t.t[UIL] || t.t.en)}</span></label>`).join('')}</div>
    ${show.length < fit.length ? `<button class="how-more" type="button" data-howmore>${fit.length - show.length} more tips</button>` : ''}</div>`;
}
document.addEventListener('change', e => {
  const t = e.target; if (!t.dataset || t.dataset.howtip === undefined) return;
  const on = new Set(howTipsOn()); t.checked ? on.add(t.dataset.howtip) : on.delete(t.dataset.howtip);
  set('howTips', INFO_TIPS.map(x => x.id).filter(id => on.has(id))); log('howto', t.checked ? 'tip' : 'untip'); if (typeof phoneSoon === 'function') phoneSoon();
});
document.addEventListener('click', e => {
  if (!(e.target.closest && e.target.closest('[data-howmore]'))) return;
  HOWT.all = true; const box = document.getElementById('how_tips'); if (box) { box.outerHTML = howTipsHTML(); const first = document.querySelectorAll('#how_tips [data-howtip]')[HOWT.first]; if (first) first.focus(); }
});
// What is written now: the text on the screen when the step is open (it is ahead of the saved answer while typing).
const howText = () => { const ta = document.getElementById('f_howTos'); return String(ta && route() === 'howto' ? ta.value : A.howTos || ''); };
// A kind of a thing (a gas hob, amenities.json "of") is asked as the thing it is a kind of, and named as the house has it.
const howStarted = text => text.split('\n').map(l => l.includes(':') ? amenBase(amenMatch(l.split(':')[0])) : '').filter(Boolean);
const howOffers = text => { const now = amenNow(); return INFO.howAsks(now.map(amenBase), howStarted(text)).map(id => now.find(x => amenBase(x) === id) || id); };
const howAsksInner = ids => ids.map(id => `<button type="button" class="how-ask" data-howask="${esc(id)}"><span translate="no">+ ${esc(amenName(id))}</span></button>`).join('');
function howAsksHTML(){
  const ids = howOffers(String(A.howTos || ''));
  return `<div class="how-asks" id="how_asks"${ids.length ? '' : ' hidden'}><p class="hint">Your house has these, and guests often ask about them. Tap one, then finish the line.</p><div class="chips" role="group" aria-label="Things guests ask about">${howAsksInner(ids)}</div></div>`;
}
// The offers follow the text: one the host has started (by a tap or by typing its name) leaves, the next one comes.
function howAsksRefresh(){ const box = document.getElementById('how_asks'); if (!box) return; const ids = howOffers(howText()); box.hidden = !ids.length; box.querySelector('.chips').innerHTML = howAsksInner(ids); }
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-howask]'); if (!b) return;
  const ta = document.getElementById('f_howTos'); if (!ta) return;
  const cur = ta.value.replace(/\s+$/, ''), next = (cur ? cur + '\n' : '') + amenName(b.dataset.howask) + ': ';
  ta.value = next; set('howTos', next); log('howto', 'ask'); howAsksRefresh(); if (typeof phoneSoon === 'function') phoneSoon();
  ta.focus(); ta.setSelectionRange(next.length, next.length); ta.scrollTop = ta.scrollHeight;
});
document.addEventListener('input', e => { if (e.target.id === 'f_howTos') howAsksRefresh(); });

/* ---------- Taxis near your house (16 Nov 2026, engine/src/modules/transport/README.md, "The taxis found") ----------
   The research of the area brings the taxis of our open directory around its point (free, worker/guide-worker.mjs
   taxisAt). Where the host is asked for the taxi they trust (Getting around, Only you know), they come first: up to 4
   rows, sorted again from this house (a research row may be another house's, close by: txPick in the page, past 15 km
   left out), the nearest ticked for the host with the mark of what we filled in. Yohann, 16 Nov 2026: "Add them by
   themselves", "picks a number if they know [...] and they approve". The ticks are answers.taxis, the full taxis, from
   the moment the list is shown (a host who saw it and left the tick has approved it), and the field is for another one.
   Nothing waits: no list before the research answers, or when it found none; it comes quietly into the step. */
const TXB = { shown: '' };
const txRecords = () => (AREA.result && Array.isArray(AREA.result.taxis) ? AREA.result.taxis : null) || AREA.taxis || [];
const txList = () => A.lat && A.lng ? txPick(txRecords(), { lat: +A.lat, lng: +A.lng }) : [];
function txListHTML(){
  const L = txList(); if (!L.length) return '';
  if (!Array.isArray(A.taxis)) { A.taxis = [L[0]]; queueSave(); log('taxis', 'suggested'); }   // shown: the nearest is the host's until they change it
  const on = new Set(A.taxis.map(t => txKey(t.phone)));
  return `<div class="f full tx-found" id="txf"><span class="lab" id="l_txf">Taxis near your house${A._taxisTouched ? '' : ' <span class="frm sug">Suggested for you: please check</span>'}</span>
    <p class="hint">From an open directory. Tick the ones you would call: guests see them in the guide.</p>
    <div class="tx-list" role="group" aria-labelledby="l_txf">${L.map(t => `<label class="tx-row"><input type="checkbox" data-txb="${esc(t.id)}"${on.has(txKey(t.phone)) ? ' checked' : ''}><span><b translate="no">${esc(txName(t.name))}</b><small translate="no">${esc([t.town, t.km + '\u00a0km', txPhone(t.phone)].filter(Boolean).join(' · '))}</small></span></label>`).join('')}</div></div>`;
}
// The research answered while the step is open: the list comes in above the field, which is relabelled, nothing else moves.
function txRefresh(){
  const f = document.getElementById('f_taxi'); if (!f || document.getElementById('txf')) return;
  const html = txListHTML(); if (!html) return;
  const box = f.closest('.f'); box.insertAdjacentHTML('beforebegin', html);
  const lab = box.querySelector('label'); if (lab && lab.firstChild && lab.firstChild.nodeType === 3) lab.firstChild.data = 'Another taxi: name and number ';
  softRefresh(); phoneSoon();
}
// The taxi the host types as "name and number": read by the rule the generator uses (engine/src/modules/transport/taxis.js
// txTyped, 22 Nov 2026). No number we can read: one quiet line, said when the host leaves the field (never while the name
// is being typed) and gone as soon as a number reads; before, such a taxi was left out of the guide without a word.
function txNote(s){ return String(s || '').trim() && !txTyped(s) ? 'No phone number we can read yet. Add it after the name, so guests can call.' : ''; }   // a declaration: field() may ask before this line has run
function txNoteSet(text){ const n = document.getElementById('tx_note'); if (n) { n.textContent = text; n.hidden = !text; } }
document.addEventListener('change', e => { if (e.target.id === 'f_taxi') txNoteSet(txNote(e.target.value)); });
document.addEventListener('input', e => { if (e.target.id === 'f_taxi' && !txNote(e.target.value)) txNoteSet(''); });
document.addEventListener('change', e => {
  const t = e.target; if (!t.dataset || t.dataset.txb === undefined) return;
  const x = txList().find(z => z.id === t.dataset.txb); if (!x) return;
  const cur = (Array.isArray(A.taxis) ? A.taxis : []).filter(z => txKey(z.phone) !== txKey(x.phone));
  A.taxis = t.checked ? [...cur, x].sort((a, b) => txList().findIndex(z => z.id === a.id) - txList().findIndex(z => z.id === b.id)) : cur;
  A._taxisTouched = true; queueSave(); log('taxis', t.checked ? 'ticked' : 'unticked');
  const m = document.querySelector('#l_txf .frm'); if (m) m.remove();
  softRefresh(); phoneSoon();
});
/* ---------- Ride apps that work near you (16 Nov 2026, engine/src/modules/transport/README.md, "The ride apps") ----------
   The research of the area brings the ride apps (Uber, Cabify, Bolt, Freenow) that work near its point, from our shared record of
   their cities (worker/ride-apps.mjs). Under the taxis, one tick per app, all ticked for the host with the mark of what we
   filled in; the ticks are answers.apps (ids) from the moment they are shown. None near the house: nothing. Yohann, 16 Nov
   2026: "we suggest apps: uber, cabify etc.. and they approve". */
const axRecords = () => ((AREA.result && Array.isArray(AREA.result.apps) ? AREA.result.apps : null) || AREA.apps || []).filter(a => a && AX_APPS.some(x => x.id === a.id));
function axListHTML(){
  const L = partOn('transport/apps') ? axRecords() : []; if (!L.length) return '';   // ride apps where this part is on for the house's country (launch.js)
  if (!Array.isArray(A.apps)) { A.apps = L.map(a => a.id); queueSave(); log('apps', 'suggested'); }
  return `<div class="f full ax-found" id="axf"><span class="lab" id="l_axf">Ride apps that work near you${A._appsTouched ? '' : ' <span class="frm sug">Suggested for you: please check</span>'}</span>
    <div class="tx-list" role="group" aria-labelledby="l_axf">${L.map(a => `<label class="tx-row"><input type="checkbox" data-axb="${esc(a.id)}"${A.apps.includes(a.id) ? ' checked' : ''}><span><b translate="no">${esc(a.name)}</b><small>Book and pay in the app</small></span></label>`).join('')}</div></div>`;
}
function axRefresh(){
  const f = document.getElementById('f_taxi'); if (!f || document.getElementById('axf')) return;
  const html = axListHTML(); if (html) { f.closest('.f').insertAdjacentHTML('afterend', html); softRefresh(); }
}
document.addEventListener('change', e => {
  const t = e.target; if (!t.dataset || t.dataset.axb === undefined) return;
  const cur = new Set(Array.isArray(A.apps) ? A.apps : []); t.checked ? cur.add(t.dataset.axb) : cur.delete(t.dataset.axb);
  A.apps = AX_APPS.map(a => a.id).filter(id => cur.has(id)); A._appsTouched = true; queueSave(); log('apps', t.checked ? 'ticked' : 'unticked');
  const m = document.querySelector('#l_axf .frm'); if (m) m.remove(); softRefresh();
});
/* ---------- Towns as things to do (fault 2 of the acceptance test, 12 Nov 2026) ----------
   A host who types "Barcelona" to add it was offered the airport and a company: Google's suggestions are businesses and
   sights within 50 km. The towns of Spain come from our own list (towns-es.json, GeoNames, written by src/towns.py), loaded
   once in the background the first time a field that adds a thing to do gets focus (never on page load; failing, the list
   is Google's as before), matched in memory (towns.js) and shown first, at once, at most 3. Only where a thing to do is
   added: the builder's Attractions ("Missing one? Add it below", favDo) and the editor's search field of a place in Things
   to do. A town picked is the host's own choice, like a typed place: its name (theirs to change), GeoNames' position, ours
   to keep (pos: { from: 'geonames' }, no date), the town or city kind for its icon, no Google id and no request to Google;
   the build writes it as it is (worker/host-places.mjs, ownEntries). */
const TW = { data: null, asked: null };
const twOn = el => !!el && !!el.dataset && (el.dataset.pl === 'favDo' || (!!el.dataset.gsp && PL_SEC[el.dataset.gsp.replace(/\/\d+$/, '')] === 'todo'));
function twLoad(){
  if (TW.asked) return;
  TW.asked = fetch('/towns-es.json').then(r => r.ok ? r.json() : null).then(d => { TW.data = twPrep(d);
    if (TW.data && PS.el && twOn(PS.el) && document.activeElement === PS.el) { PS.towns = twNow(PS.el); psDraw(); } })   // typed before the file came: shown now
    .catch(() => { /* no towns: Google's list as before */ });
}
const twNow = el => TW.data && twOn(el) && !psIsLink(el.value) ? twFind(TW.data, el.value, psHouse()) : [];
const twRow = r => !!r && !!r.pos && r.pos.from === 'geonames' && typeof r.lat === 'number' && typeof r.lng === 'number';
const twDrop = r => { for (const k of ['lat', 'lng', 'kind', 'town', 'province', 'pos']) delete r[k]; };
// Its kind in the guide's own words (engine/src/kinds.json, "Town or village", "City"), its province, its distance by road.
const twKindName = k => { const x = ((ENG_KINDS || {}).todo || {})[k]; return x ? x.name[UIL] || x.name.en : ''; };
const twLine = t => [twKindName(t.kind), t.prov ? tr(`${t.prov} province`) : '', t.km != null ? numUI(t.km, 0) + '\u00a0km' : ''].filter(Boolean).join(' · ');
const twTile = k => kTile(ENG_ICON[k], plColour('todo', { icon: k }), true);
const twMaps = t => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([t.n, t.prov].filter(Boolean).join(', '));   // a link, no request
// Under the name of a row that is a town: what it is, from the list we credit.
const twOf = r => ({ n: r.town, kind: r.kind, prov: r.province, km: twKm(psHouse(), r) });
const twAt = r => `<p class="pl-at ok"><span aria-hidden="true">✓</span> <span translate="no">${esc(twLine(twOf(r)))}</span> <span class="pl-cr" translate="no">GeoNames</span></p>`;
function twPick(t, el){
  if (el.dataset.gsp) return cmTownPick(el.dataset.gsp, t);
  const k = el.dataset.pl, dup = plDupOf(k, +el.dataset.i, { name: t.n }); if (dup) return plRefuse(el, dup);
  const rows = placeRowsRaw(k).map(r => ({ ...r })), r = rows[+el.dataset.i];
  delete r.gid; delete r.q; delete r.at; delete r.km; twDrop(r);
  Object.assign(r, { p: t.n, lat: t.lat, lng: t.lng, kind: t.kind, town: t.n, ...(t.prov ? { province: t.prov } : {}), pos: { from: 'geonames' } });
  set(k, rows); el.value = t.n; el.placeholder = 'Start typing the name'; plShow(el, r); softRefresh(); phoneSoon(); log('town', 'picked');
  el.closest('.pl-row').querySelector('textarea').focus();
}
document.addEventListener('change', e => {
  const t = e.target; if (!t.dataset || !t.dataset.plan) return;
  const k = t.dataset.plan, cur = { ...(A[k] || {}) }, s = new Set(cur[t.dataset.bin] || []); t.checked ? s.add(t.value) : s.delete(t.value);
  cur[t.dataset.bin] = DAYS7.map(d => d[0]).filter(d => s.has(d)); set(k, cur); softRefresh();
});
// How rubbish is collected decides which questions follow: drawn again once runtime.js has saved the answer (this runs first)
document.addEventListener('change', e => { const t = e.target; if (t.dataset && t.dataset.radio === 'rubbishMode') setTimeout(() => { const y = scrollY; render(); scrollTo(0, y); }); });

/* ---------- Step 1: load the listing ---------- */
function loadListingHTML(){
  const n = uploads.filter(u => u.remote).length, got = !!A._draftAt;
  return `<div class="full ll">
    ${v('town') || START.need === 'text' ? '' : ''}
    <label for="ll_town" class="lab">Town <span class="opt">only if we cannot find it in your listing</span></label>
    <input id="ll_town" data-k="town" type="text" autocomplete="off" placeholder="The town or village of your place" value="${esc(v('town'))}" style="margin-bottom:12px">
    ${START.msg ? `<p class="st-msg ${START.need === 'retry' ? '' : 'warn'}" role="status">${esc(START.msg)}</p>` : ''}
    ${START.busy ? loadCardHTML() : `<button class="btn sun" type="button" id="loadListing">${got ? 'Load it again' : 'Load my listing'}</button>`}
    ${got && !START.busy ? reportHTML() : ''}
    ${WP.link && !START.busy && !got && typeof fdPlaceAsk === 'function' && fdPlaceAsk() ? '<p class="whp-back"><button class="st-skip" type="button" data-wp="map">No link after all? Place your house on a map</button></p>' : ''}
  </div>`;
}
/* ---------- Where is your house? (9 Dec 2026; Yohann: a host with no listing link gets the first draft too, once they
   place the house on a map; a town's centre was turned down, wrong for guests) ----------
   Shown in Load your listing's place to a signed-in host who chose "No listing link?" (account.js fdPlaceAsk: the switch
   on, a new house with nothing from the old steps). Three answers and one button: the name (placeName and guideName, as the
   listing's read writes them), the town picked from our own list of Spain's towns (towns-es.json, GeoNames, towns.js
   twFind; nothing asked of Google), which sets town and region (the province) and opens the map there, and the house's
   point on that map (pinMapHTML, MapLibre with OpenFreeMap; no pin until the host taps). A town typed and not picked opens
   no map. The town picked and the point wait in _placeTown and _placePin (underscore keys, so the house stays blank for
   fdBlank and nothing starts from them: the research starts from lat and lng). "Create my guide" (wpGo) then does what a
   read listing does for a first draft and nothing more: lat and lng from the point (5 decimals, as the editor writes the
   house's point) with pos { from: 'host' } (the worker keeps it as it is; only Google's is moved to its town), _placedAt,
   sourceLang, the web address, the reach, the area's research once, and the first draft through the one rule (fdAfterPlace,
   fdFits): the same wait on "This is your guide", then the editor. Two quiet ways out: "Have a listing link after all?"
   (Load your listing as before, whose read leads to a first draft too; a line there comes back here) and "My town is not
   in the list" (_placeOff: the old steps, from Name and languages). No map to load: one line, and the old steps. */
const WP = { link: false, list: [], on: -1, n: 0 };
const wpName = () => v('guideName').trim() || v('placeName').trim();
const wpTown = () => { const t = A._placeTown; return t && typeof t.lat === 'number' && typeof t.lng === 'number' && t.n ? t : null; };
const wpPin = () => { const p = A._placePin; return p && pinOk(+p.lat, +p.lng) ? { lat: +p.lat, lng: +p.lng } : null; };
// What the button still waits for, said under it; the pin's own line is the one under the map, just above, never said twice.
const wpNeed = () => !wpName() ? 'Give your place a name.' : !wpTown() ? 'Pick your town from the list.' : !wpPin() ? 'pin' : '';
const wpSay = n => n === 'pin' ? '' : n;
const wpOn = () => !WP.link && typeof fdPlaceAsk === 'function' && fdPlaceAsk();
function placeHTML(m){
  const t = wpTown(), need = wpNeed();
  return `<div class="whp"><div class="whp-col">
    <section class="mhead slim" style="${tileVars(m)}"><h1>Where is your house?</h1><p>No listing link? Name your place and show us on a map where it is. Your guide is ready about a minute later.</p></section>
    <section class="card whp-card"><div class="grid">
      <div class="f full"><label for="wp_name">Name of the place</label><p class="hint" id="wp_nameH">Guests see it as the name of your guide.</p>
        <input id="wp_name" type="text" autocomplete="off" maxlength="80" placeholder="Casa Mar" aria-describedby="wp_nameH" value="${esc(wpName())}"></div>
      <div class="f full whp-town"><label for="wp_town" id="l_wptown">Town or village</label>
        <input id="wp_town" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="wp_sug" aria-describedby="wp_townH" autocomplete="off" spellcheck="false" placeholder="Start typing the name" value="${esc(v('town'))}">
        <div class="pl-sug" id="wp_sug" role="listbox" aria-labelledby="l_wptown" hidden></div>
        ${t ? `<p class="pl-at ok" id="wp_townH"><span aria-hidden="true">✓</span> <span translate="no">${esc(twLine({ kind: twKind(t), prov: t.prov, km: null }))}</span> <span class="pl-cr" translate="no">GeoNames</span></p>`
          : '<p class="hint" id="wp_townH">Start typing and pick your town from the list: the map opens on it.</p>'}</div>
      ${t ? `<div class="f full whp-map"><span class="lab" id="l_wp" tabindex="-1">Show it on the map</span><p class="hint"><span>A street away is fine.</span> <span>Guests never see a pin on your house. The guide’s map is centred on this point, marked with a small target, and distances are measured from it.</span></p>
        ${PINMAP.dead ? '<p class="st-msg warn" role="status">The map could not load just now. Reload the page, or fill in your guide step by step.</p>'
          : pinMapHTML('wp' + WP.n, { get: wpPin, near: () => ({ lat: t.lat, lng: t.lng }), link: () => false, keep: true, zoom: 14, tap: 'Tap the map about where your house is.', put: wpPut })}</div>` : ''}
    </div>
    <div class="whp-foot"><button class="btn primary" type="button" id="wpGo"${need ? ' disabled' : ''}>Create my guide ${ARROW}</button>
      <p class="whp-need" id="wpNeed" aria-live="polite">${esc(wpSay(need))}</p>
      <p class="whp-out"><button class="st-skip" type="button" data-wp="link">Have a listing link after all?</button><button class="st-skip" type="button" data-wp="steps">${PINMAP.dead && t ? 'Or fill it in step by step' : 'My town is not in the list'}</button></p></div>
    </section></div>
    <aside class="side-phone" aria-label="A preview of your guide">${phoneHTML()}${wpName() ? `<p class="ph-cap">${PREVIEW_CAP}</p>` : '<p>An example for now: create your guide and it shows here</p>'}</aside></div>`;
}
function wpRefresh(){
  const need = wpNeed(), b = document.getElementById('wpGo'), n = document.getElementById('wpNeed');
  if (b) b.disabled = !!need; if (n && n.textContent !== tr(wpSay(need))) n.textContent = wpSay(need);
}
// The point, as the editor writes the house's point: 5 decimals.
function wpPut(pin){
  if (!pin) return;
  A._placePin = { lat: +(+pin.lat).toFixed(5), lng: +(+pin.lng).toFixed(5) }; queueSave(); log('place', 'pin');
  const say = document.querySelector('[data-pinmap^="wp"] .pinmap-say'); if (say) say.textContent = 'The pin is placed. Drag it, or tap the map, to move it.';
  wpRefresh();
}
// The suggestions: our towns only (towns.js twFind, at most 5), the look of the fields that add a thing to do (.pl-sug).
function wpDraw(){
  const box = document.getElementById('wp_sug'), el = document.getElementById('wp_town'); if (!box || !el) return;
  box.innerHTML = WP.list.map((t, i) => `<button type="button" role="option" class="pl-tw" id="wp_sug_${i}" data-wpi="${i}" aria-selected="${i === WP.on}" tabindex="-1">${twTile(t.kind)}<span><b translate="no">${esc(t.n)}</b><small translate="no">${esc(twLine({ ...t, km: null }))}</small></span></button>`).join('')
    + (WP.list.length ? '<span class="pl-gm pl-gn" aria-hidden="true" translate="no">GeoNames</span>' : '');
  box.hidden = !WP.list.length; el.setAttribute('aria-expanded', String(!!WP.list.length));
  if (WP.on >= 0) el.setAttribute('aria-activedescendant', 'wp_sug_' + WP.on); else el.removeAttribute('aria-activedescendant');
}
function wpFind(){
  const el = document.getElementById('wp_town');
  WP.list = el && TW.data && document.activeElement === el ? twFind(TW.data, el.value, null, 5) : []; WP.on = -1; wpDraw();
}
function wpPick(i){
  const t = WP.list[i]; if (!t) return;
  WP.list = []; WP.on = -1; WP.n++;
  A.town = t.n; A.region = t.prov || ''; A._placeTown = { n: t.n, prov: t.prov || '', lat: t.lat, lng: t.lng, pop: t.pop || 0 }; delete A._placePin;
  queueSave(); log('place', 'town'); render();
  const lab = document.getElementById('l_wp'); if (lab) { lab.focus({ preventScroll: true }); lab.scrollIntoView({ block: 'start', behavior: 'instant' }); }   // the map next, the phone's keyboard closed
}
async function wpGo(){
  const t = wpTown(), pin = wpPin(), name = wpName(); if (!t || !pin || !name) return;
  A.placeName = A.guideName = name; A.town = t.n; A.region = t.prov || A.region || '';
  A.lat = pin.lat; A.lng = pin.lng; A.pos = { from: 'host' };   // the host's own point, ours to keep (never Google's to renew)
  A.sourceLang = UIL; if (!A.radius) A.radius = '30 min';
  if (!A._slugTouched) A.slug = autoSlug();
  A._placedAt = new Date().toISOString(); delete A._placePin; delete A._placeTown;
  log('draft_start', 'placed'); flush();
  researchStart();   // once, here: the full research of the area, as a read listing starts it
  PHONE.screen = 'home'; PHONE.build = true;
  if (typeof fdAfterPlace === 'function' && fdAfterPlace()) return render();   // the wait on "This is your guide", then the editor
  location.hash = '#guide';   // the first draft not possible (another device asked for one, the switch...): the old steps
}
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'wp_name') { A.placeName = A.guideName = t.value; queueSave(); wpRefresh(); phoneSoon();
    const c = document.querySelector('.whp .side-phone > p'); if (c && !!t.value.trim() !== c.classList.contains('ph-cap')) c.outerHTML = t.value.trim() ? `<p class="ph-cap">${PREVIEW_CAP}</p>` : '<p>An example for now: create your guide and it shows here</p>'; return; }
  if (t.id !== 'wp_town') return;
  A.town = t.value;
  const was = wpTown(), same = was && twFold(was.n) === twFold(t.value);
  if (was && !same) { if (A.region === was.prov) A.region = ''; delete A._placeTown; delete A._placePin; queueSave(); render(); }   // another town: its map and pin go
  else queueSave();
  wpFind();
});
document.addEventListener('change', e => { if (e.target.id === 'wp_name' && typeof acctHouses === 'function') acctHouses(); });   // the houses menu says the new name
document.addEventListener('focusin', e => { if (e.target.id !== 'wp_town') return; twLoad(); TW.asked.then(() => { if (document.activeElement === e.target && e.target.value.trim() && !wpTown()) wpFind(); }); });
document.addEventListener('focusout', e => { if (e.target.id === 'wp_town') setTimeout(() => { const el = document.getElementById('wp_town'); if (!el || document.activeElement !== el) { WP.list = []; WP.on = -1; wpDraw(); } }, 200); });
document.addEventListener('keydown', e => {
  if (e.target.id !== 'wp_town') return; const n = WP.list.length;
  if (e.key === 'Escape' && n) { e.preventDefault(); e.stopPropagation(); WP.list = []; WP.on = -1; wpDraw(); }
  else if (e.key === 'Enter') { e.preventDefault(); if (WP.on >= 0) wpPick(WP.on); else if (n === 1) wpPick(0); }
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) { e.preventDefault(); WP.on = (WP.on + (e.key === 'ArrowDown' ? 1 : n)) % n; wpDraw(); }
});
document.addEventListener('click', e => {
  const o = e.target.closest && e.target.closest('[data-wpi]'); if (o) return wpPick(+o.dataset.wpi);
  const b = e.target.closest && e.target.closest('#wpGo, [data-wp]'); if (!b || b.disabled) return;
  if (b.id === 'wpGo') return wpGo();
  if (b.dataset.wp === 'link') { WP.link = true; render(); const f = document.querySelector('[data-k="listingUrl"]'); if (f) f.focus(); }
  else if (b.dataset.wp === 'map') { WP.link = false; render(); const f = document.getElementById('wp_name'); if (f) f.focus(); }
  else if (b.dataset.wp === 'steps') { A._placeOff = 1; delete A._placePin; queueSave(); log('place', 'steps'); location.hash = '#guide'; }
});
(function(){ const st = document.createElement('style'); st.textContent = `
.whp{display:grid;gap:var(--cgap,22px);width:100%;max-width:760px;margin:0 auto;min-width:0}
.whp-col{display:flex;flex-direction:column;gap:18px;min-width:0}
.whp-card .grid{grid-template-columns:minmax(0,1fr)}
.whp-town{position:relative}
.whp-town .pl-sug{margin-top:2px}
.whp-town .pl-at{margin:0}
.whp-map .pinmap-box{height:300px}
.whp-foot{display:flex;flex-direction:column;align-items:flex-start;gap:10px;border-top:1.5px solid var(--line);padding-top:18px}
.whp-foot #wpGo{min-height:48px}
.whp-need{margin:0;min-height:1.4em;color:var(--muted);font-size:14px}
.whp-need:empty{display:none}
.whp-out{display:flex;flex-wrap:wrap;gap:4px 18px;margin:0}
.whp-out .st-skip,.whp-back .st-skip{padding:10px 0;min-height:44px;text-align:left}
.whp-back{margin:10px 0 0}
body:has(#main > .whp){padding-bottom:14px}
@media (max-width:620px){.whp-map .pinmap-box{height:260px}.whp-foot #wpGo{width:100%;justify-content:center}}
@media (min-width:1240px){.whp{max-width:calc(720px + var(--phonew) + var(--cgap));grid-template-columns:minmax(0,1fr) var(--phonew);align-items:start}}`; document.head.appendChild(st); })();
function reportHTML(){
  const R = A._report || {}, f = R.found || {}, n = uploads.filter(u => u.remote).length;
  const warn = R.assistant === 'failed' ? `<p style="margin:8px 0;padding:8px 10px;border-radius:8px;background:#fdecd8;color:#7a3e10"><b>The writing assistant did not answer</b>, so we only filled in what your listing states exactly (no welcome text, no suggestions). You can press “Load it again”.<br><small style="opacity:.8">Technical detail: ${esc(R.code || 'unknown')}</small></p>` : '';
  const VIA = { page: 'We read your listing page.', reader: 'We read your listing page through a page reader, so some details may be missing.', 'page + reader': 'We read your listing page.', text: 'We used the text you pasted: photos cannot come from pasted text.' };
  const row = (ok, yes, no) => `<li style="margin:3px 0"><b style="color:${ok ? '#1f7a4a' : '#a14b1f'}">${ok ? '✓' : '✕'}</b> ${esc(ok ? yes : no)}</li>`;
  return `<div class="note" style="margin-top:12px;display:block"><div><b>Loaded.</b> ${esc(VIA[R.via] || '')} ${warn}Here is what we found and what we did not:
    <ul style="list-style:none;padding:0;margin:8px 0 0">
      ${row(n > 0, `${n} photos${R.roomsFromPage ? ', already sorted by room as on your listing' : ''}`, 'Photos: none came through. Add yours in “Rooms and photos”.')}
      ${row(!!f.counts, 'Bedrooms, bathrooms and beds', 'Bedrooms, bathrooms and beds: not found. Fill them in “About the place”.')}
      ${row(!!f.sleeping, 'Sleeping arrangements', 'Sleeping arrangements: not on your listing page. Add them in “About the place”.')}
      ${row(!!f.times, 'Check-in and check-out times', 'Check-in and check-out times: not found. Add them in “Check-in and rules”.')}
      ${row(!!f.rules, 'House rules', 'House rules: not found. Add them in “Check-in and rules”.')}
      ${row(!!f.amenities, 'What the place offers (amenities)', 'Amenities: not found. Add them in “How things work”.')}
      ${row(!!f.rating, 'Rating and number of reviews', 'Rating: not found (optional).')}
    </ul>The next steps are filled in with this: check them one by one.</div></div>`;
}
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#loadListing'); if (!b || START.busy) return; e.preventDefault(); flush(); createDraft(true); });

// Claude looks at the photos and proposes a room for each one that has none yet. The host confirms.
async function classifyPhotos(){
  const todo = uploads.filter(u => u.remote && !u.room);
  if (!todo.length) return;
  try {
    const r = await fetch('/api/photorooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ photos: todo.map(u => u.src) }) });
    const d = await r.json(); if (!d.ok) return;
    todo.forEach((u, i) => { if (d.rooms[i] && !u.room) { u.room = d.rooms[i]; saveUpload(u); } });
    queueSave(); render();
  } catch (e) { /* the host can tag the rooms by hand */ }
}


/* ---------- Rooms and photos: one card per room, a viewer, and a way to start over ---------- */
function catOf(n){
  n = String(n || '').trim(); if (ROOMS.includes(n)) return n;
  const t = [[/bed|dormit|habitaci|chambre|cambra|schlafzimmer|slaapkamer/i, 'Bedroom'], [/bath|ba[ñn]o|\bbany|salle de bain|shower|toilet|\bwc\b|restroom/i, 'Bathroom'], [/kitchen|cocina|cuina|cuisine|k[üu]che|keuken/i, 'Kitchen'], [/living|lounge|sitting|sal[oó]n|\bsala\b|dining|comedor|menjador|wohnzimmer|woonkamer/i, 'Living room'], [/pool|piscin/i, 'Pool'], [/garden|yard|lawn|jard[ií]/i, 'Garden'], [/terrace|terraza|terrassa|balc[oó]n|patio|porch/i, 'Terrace'], [/office|study|work|despacho/i, 'Office'], [/laundry|utility|colada|lavander/i, 'Laundry'], [/view|vistas?\b/i, 'View'], [/exterior|outside|entrance|facade|fachada|front|parking|garaje|garage/i, 'Outside']].find(x => x[0].test(n));
  return t ? t[1] : 'Other';
}
// A.rooms keeps the order, the names and what the host wrote: [{ n: name, c: kind of room (ROOMS), t: what guests should
// know there }]. A photo belongs to a room by its name (roomLabel). A room no photo is in stays once it is in A.rooms.
const sameRoom = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const photoRoom = u => String(u.roomLabel || u.room || '').trim();
const noRoom = n => !n || n === 'Other';
const photosIn = n => uploads.filter(u => u.kind === 'photo' && sameRoom(photoRoom(u), n));
function roomsNow(){
  const out = (Array.isArray(A.rooms) ? A.rooms : []).filter(r => r && r.n).map(r => ({ ...r }));
  uploads.filter(u => u.kind === 'photo').forEach(u => { const n = photoRoom(u); if (!noRoom(n) && !out.some(r => sameRoom(r.n, n))) out.push({ n, c: u.room && u.room !== 'Other' ? u.room : catOf(n), t: '' }); });
  if (!out.length && !Array.isArray(A.rooms)) {   // no listing to read them from: the usual rooms, to start from
    const num = (k, label) => { const c = parseInt(v(k), 10); return c > 1 && c <= 12 ? Array.from({ length: c }, (_, i) => label + ' ' + (i + 1)) : [label]; };
    ['Living room', 'Kitchen', ...num('bedrooms', 'Bedroom'), ...num('bathrooms', 'Bathroom')].forEach(n => out.push({ n, c: catOf(n), t: '' }));
  }
  return out;
}
const roomsKeep = () => { A.rooms = roomsNow(); };   // before a photo leaves a room: the room stays, with its place in the order
const roomKind = n => (roomsNow().find(r => sameRoom(r.n, n)) || { c: catOf(n) }).c;
function roomChoices(){ return roomsNow().map(r => r.n); }
function setRoom(u, val){ roomsKeep(); u.roomLabel = val; u.room = val ? roomKind(val) : ''; saveUpload(u); queueSave(); }
const roomThumb = u => `<div class="thumb"><img src="${esc(srcOf(u))}" alt="${esc(u.name)}" loading="lazy" data-lbid="${u.id}"><button class="x" type="button" data-del="${u.id}" aria-label="Remove this photo">×</button></div>`;
// What the guide already says of a room on its own (Yohann, 8 Dec 2026, on a room card's empty box: "Not sure how, but could
// we help pre-fill a little bit here?"): its beds as the listing states them (answers.sleeping, the lines that name it) and
// the things the build files in its kind of room (hgrooms.js, the generator's rule, so never said twice in the guide: the
// listing's words are not put in the room's own text, answers.rooms[].t). Under the room's name, quiet; absent when
// nothing is known. The box then asks only for what the host alone knows (ROOM_ASK, by kind of room).
const ROOM_ASK = { kitchen: 'Anything else? Where the coffee is, how the oven works…', living: 'Anything else? Where the remotes are, how the heating works…',
  bedrooms: 'Anything else? Spare blankets, how the shutters work…', bathrooms: 'Anything else? How the hot water works, spare towels…',
  pool: 'Anything else? Pool hours, where the towels are…', outside: 'Anything else? How the barbecue works, the awning…',
  laundry: 'Anything else? Where the detergent is…', office: 'Anything else? The desk, a screen, a printer…', other: 'Anything else? Which key, how the shutters work…' };
const ROOM_SAY_MAX = 8;
const roomBeds = r => lines('sleeping').map(l => l.match(/^([^:]+):\s*(.+)$/)).filter(m => m && (sameRoom(m[1], r.n) || HGR.bare(m[1]) === HGR.bare(r.n))).map(m => m[2]);
function roomSays(r, H){
  const k = HGR.kindOf(r), low = x => x.charAt(0).toLocaleLowerCase(UIL) + x.slice(1);
  const things = ((H.things || {})[k] || []).map(x => amT(x.t)), shown = things.slice(0, ROOM_SAY_MAX).map((x, i) => i ? low(x) : x).join(', ');
  const said = [...roomBeds(r), shown].filter(Boolean).join(' · ');
  if (!said) return '';
  return `<p class="rm-says"><span>Your guide already says:</span> <span translate="no">${esc(said)}</span>${things.length > ROOM_SAY_MAX ? ` <span>${esc(`and ${things.length - ROOM_SAY_MAX} more`)}</span>` : ''}</p>`;
}
const roomsSaid = () => HGR.file({ rooms: roomsNow(), howTos: v('howTos'), listing: A.listingAmenities, lang: UIL });
function roomCard(r, i, all, H){
  const nm = esc(r.n), ph = photosIn(r.n), pend = [...pending.values()].filter(p => p.kind === 'photo' && sameRoom(p.into, r.n));
  return `<section class="rm" data-rmi="${i}" data-drop="photo" data-max="${UP.photo.max}" data-rmto="${nm}">
    <div class="rm-top"><input type="text" value="${nm}" data-rmname="${i}" aria-label="Name of this room">
      <button class="rm-mv" type="button" data-rmmove="${i}" data-dir="-1" aria-label="Move ${nm} up"${i ? '' : ' disabled'}>↑</button>
      <button class="rm-mv" type="button" data-rmmove="${i}" data-dir="1" aria-label="Move ${nm} down"${i < all - 1 ? '' : ' disabled'}>↓</button></div>
    ${roomSays(r, H || roomsSaid())}
    <div class="thumbs rm-ph">${ph.map(roomThumb).join('')}${pend.map(p => `<div class="thumb pending">${p.preview ? `<img src="${p.preview}" alt="">` : ''}</div>`).join('')}
      <label class="rm-add"><input class="sr" type="file" accept="image/*" multiple data-file="photo"><span>+ Add photos</span></label></div>
    <textarea rows="4" data-rmnote="${i}" aria-label="What guests should know in ${nm}" placeholder="${esc(ROOM_ASK[HGR.kindOf(r)] || ROOM_ASK.other)}">${esc(r.t || '')}</textarea>
    ${ph.length || pend.length ? '' : `<button class="rm-del" type="button" data-rmdel="${i}">Remove this room</button>`}
  </section>`;
}
function roomsInner(){
  const list = roomsNow(), loose = uploads.filter(u => u.kind === 'photo' && noRoom(photoRoom(u))), H = roomsSaid();
  return `${list.map((r, i) => roomCard(r, i, list.length, H)).join('')}
    ${loose.length ? `<section class="rm"><h3 class="rm-h">Not in a room yet</h3><p class="hint">Tap a photo to choose its room. Guests still see it with the photos of the house.</p><div class="thumbs rm-ph">${loose.map(roomThumb).join('')}</div></section>` : ''}
    <div class="rm-new"><input type="text" id="rmNew" placeholder="Wine cellar, attic…" aria-label="Name of a new room"><button class="btn small" type="button" id="rmAdd">Add a room</button></div>`;
}
const roomsHTML = () => `<div class="f full"><div class="rm-list" id="roomsBox">${roomsInner()}</div></div>`;
function roomsPut(list){ A.rooms = list; queueSave(); const b = document.getElementById('roomsBox'); if (b) b.innerHTML = roomsInner(); softRefresh(); phoneSoon(); }
function roomAdd(){
  const el = document.getElementById('rmNew'), n = el ? el.value.trim() : '', list = roomsNow(); if (!n) return;
  if (list.some(r => sameRoom(r.n, n))) { toast('You already have a room with that name'); return; }
  roomsPut([...list, { n, c: catOf(n), t: '' }]); const again = document.getElementById('rmNew'); if (again) again.focus();
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-rmmove],[data-rmdel],#rmAdd'); if (!b) return;
  if (b.id === 'rmAdd') return roomAdd();
  const list = roomsNow();
  if (b.dataset.rmdel) { list.splice(+b.dataset.rmdel, 1); return roomsPut(list); }
  const i = +b.dataset.rmmove, j = i + Number(b.dataset.dir); if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]]; roomsPut(list);
  const card = document.querySelector(`[data-rmi="${j}"]`); if (!card) return;
  card.scrollIntoView({ block: 'nearest' });   // the room follows the arrow, so it can go on moving
  const again = card.querySelector(`[data-rmmove][data-dir="${b.dataset.dir}"]`); if (again && !again.disabled) again.focus();
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'rmNew') { e.preventDefault(); roomAdd(); } });
document.addEventListener('input', e => { const i = e.target.dataset && e.target.dataset.rmnote; if (i === undefined) return; const list = roomsNow(); list[+i].t = e.target.value; A.rooms = list; queueSave(); });
document.addEventListener('change', e => {
  const t = e.target, i = t.dataset && t.dataset.rmname; if (i === undefined) return;
  const list = roomsNow(), r = list[+i], n = t.value.trim();
  if (!n || list.some((x, k) => k !== +i && sameRoom(x.n, n))) { t.value = r.n; toast(n ? 'You already have a room with that name' : 'A room needs a name'); return; }
  photosIn(r.n).forEach(u => { u.roomLabel = n; saveUpload(u); });
  r.n = n; if (r.c === 'Other') r.c = catOf(n); roomsPut(list);
});

let LB = null;
function lbList(){ return uploads.filter(u => u.kind === 'photo'); }
function lbShow(i){
  const L = lbList(); if (!L.length) { lbClose(); return; }
  LB = { i: (i + L.length) % L.length }; const u = L[LB.i];
  let el = document.getElementById('lb');
  if (!el) { el = document.createElement('div'); el.id = 'lb'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); document.body.appendChild(el); }
  const big = u.remote ? u.src + '?im_w=1200' : srcOf(u);
  el.innerHTML = `<div class="lbin"><button type="button" class="lbx" data-lb="close" aria-label="Close">×</button>
    <div class="lbimg"><button type="button" class="lbn" data-lb="prev" aria-label="Previous photo">‹</button><img src="${esc(big)}" alt="${esc(u.name)}"><button type="button" class="lbn" data-lb="next" aria-label="Next photo">›</button></div>
    <div class="lbbar"><span>${LB.i + 1} of ${L.length}</span>
    <select data-room="${u.id}" aria-label="Room for this photo"><option value="">No room</option>${roomChoices().map(r => `<option${sameRoom(photoRoom(u), r) ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select>
    <button type="button" class="btn small" data-lb="del">Remove this photo</button></div></div>`;
}
function lbClose(){ const el = document.getElementById('lb'); if (el) el.remove(); LB = null; }
(function(){
  if (document.getElementById('lbCss')) return; const st = document.createElement('style'); st.id = 'lbCss'; st.textContent = `
#lb{position:fixed;inset:0;background:rgba(15,15,15,.88);z-index:9999;display:grid;place-items:center;padding:12px}
#lb .lbin{width:min(920px,100%);max-height:100%;display:flex;flex-direction:column;gap:10px;position:relative}
#lb .lbimg{display:flex;align-items:center;gap:8px;justify-content:center}
#lb img{max-width:100%;max-height:68vh;border-radius:10px;object-fit:contain;flex:1;min-width:0}
#lb .lbn{flex:none;width:44px;height:44px;border-radius:50%;border:0;background:#fff;font-size:26px;cursor:pointer}
#lb .lbx{position:absolute;right:0;top:-4px;width:40px;height:40px;border-radius:50%;border:0;background:#fff;font-size:24px;cursor:pointer;z-index:2}
#lb .lbbar{display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;color:#fff}
#lb .lbbar select{padding:8px 10px;border-radius:8px;font-size:15px;color:#111;background:#fff;border:0}
.thumb img{cursor:zoom-in}
.resetrow{margin-top:18px;padding-top:14px;border-top:1px solid var(--line);text-align:center}
.resetrow p{margin:6px 0 0;font-size:13px;opacity:.7}`; document.head.appendChild(st);
})();
document.addEventListener('click', e => {
  const im = e.target.closest && e.target.closest('.thumb img');
  if (im) { const i = lbList().findIndex(u => u.id === im.dataset.lbid); if (i >= 0) lbShow(i); return; }
  const b = e.target.closest && e.target.closest('[data-lb]');
  if (b && LB) {
    const a = b.dataset.lb, L = lbList();
    if (a === 'close') lbClose(); else if (a === 'prev') lbShow(LB.i - 1); else if (a === 'next') lbShow(LB.i + 1);
    else if (a === 'del') { const u = L[LB.i], x = u && document.querySelector('button[data-del="' + u.id + '"]'); if (x) x.click(); setTimeout(() => lbShow(Math.min(LB ? LB.i : 0, lbList().length - 1)), 150); }
    return;
  }
  if (e.target.id === 'lb') lbClose();
  const r = e.target.closest && e.target.closest('#resetAll,.resetTop');
  if (r) {
    if (!r.dataset.armed) { r.dataset.armed = '1'; r.textContent = 'Click again to erase everything'; setTimeout(() => { if (r.isConnected) { delete r.dataset.armed; r.textContent = 'Start over'; } }, 5000); return; }
    resetAll();
  }
});
document.addEventListener('keydown', e => { if (!LB) return; if (e.key === 'Escape') lbClose(); else if (e.key === 'ArrowLeft') lbShow(LB.i - 1); else if (e.key === 'ArrowRight') lbShow(LB.i + 1); });
document.addEventListener('change', e => { const t = e.target; if (t && t.dataset && t.dataset.room && t.closest('#lb')) setTimeout(render, 0); });
async function resetAll(){
  window.__resetting = true; clearTimeout(saveTimer);
  try { await acctReset(); } catch (e) {}
  try { localStorage.removeItem(KEY); } catch (e) {}
  try { for (const u of await idb.all()) await idb.del(u.id); } catch (e) {}
  try { sessionStorage.clear(); } catch (e) {}
  location.hash = ''; location.reload();
}

/* ---------- Version stamp, tiny, so you can tell which build you are looking at ---------- */
(function(){
  const st = document.createElement('style'); st.textContent = '#ver{text-align:center;font-size:10px;opacity:.45;padding:18px 0 96px;letter-spacing:.02em}'; document.head.appendChild(st);
  // "Start over" is at the end of Review and send (#resetAll): a floating copy sat on top of the step bar.
  const d = document.createElement('div'); d.id = 'ver'; d.textContent = 'Last updated __BUILD__'; document.body.appendChild(d);
})();

/* ---------- The "Places nearby" search needs a Google key on our side. Without it the step keeps only the fields to add places by hand. ---------- */
fetch('/api/places?probe=1').then(r => r.json()).then(d => { if (!d.ok) { window.__placesOff = true; render(); } }).catch(() => {});

/* ---------- One-screen steps (The look, Places nearby): a slim header, the step's own card, the note box, and the phone,
   beside them from 1240 px (in the column's own grid, so it stays in view). Only The look keeps the phone on smaller
   screens, pinned above its choices. ---------- */
function slimStep(m, lead, card, cls){
  const s = statusOf(m);
  return `<div class="split has-phone slim-step ${cls}">${railHTML(m.id)}<div class="col">
    <section class="mhead slim" style="${tileVars(m)}"><div class="row1"><h1>${esc(m.title)}</h1><span class="pill ${s.k}">${s.k === 'done' ? CHECK : ''}${esc(s.label)}</span></div>
      <p>${esc(lead)}</p></section>
    <aside class="side-phone" aria-label="A preview of your guide">${phoneHTML()}<p class="ph-cap">${PREVIEW_CAP}</p></aside>
    ${card}
</div></div>`;
}
const nearbyHTML = m => slimStep(m, 'Museums, parks, karting, sights. Swipe right on the ones you recommend.', `<section class="card nb-card"><div class="grid">${m.fields.map(field).join('')}</div></section>`, 'nearby-page');

/* ---------- What only the host knows, in three steps (Yohann, 25 Nov 2026; one step from 29 Oct to 1 Dec 2026,
   docs/plan-fast-builder.md step 6): Rubbish, Getting around, then Only you know with what is left. Each body is a
   function of its own (rubbishPartHTML, transportPartHTML), the step around it another, so what is asked inside can change
   without touching the step. ---------- */
// Rubbish: how it is collected first; the rest opens once the host has said it (start.js re-draws on that answer).
const rubbishPartHTML = () => `<div class="grid">${MODULES.find(m => m.id === 'rubbish').fields.filter(k => k === 'rubbishMode' || filled('rubbishMode')).map(field).join('')}</div>`;
const rubbishStepHTML = m => slimStep(m, m.lead, `<section class="card kn-card kn-one" data-screen="rubbish">${rubbishPartHTML()}</section>`, 'known-page rubbish-page');
// Getting around: the taxis found near the house (txListHTML), the taxi the host types, the ride apps (axListHTML), all
// drawn by field('taxi').
// Then the train stations and the stops found for the house, already filled in (tfBoxHTML, below).
const transportPartHTML = () => { tfLoad(); return `<div class="grid">${field('taxi')}</div><div id="tf_box" class="tf-box">${tfBoxHTML()}</div>`; };
const transportStepHTML = m => slimStep(m, m.lead, `<section class="card kn-card kn-one" data-screen="transport">${transportPartHTML()}</section>`, 'known-page transport-page');
/* Getting around, the train stations and the stops found, before the build (Yohann, 25 Nov 2026: "The only thing I was
   asked to is the taxi. How do I put in train stations?"; 1 Dec 2026: "I'm giving my own tips about when to use which
   stations [...] since you generate the stations afterwards, we don't actually have that possibility").
   The step shows what the build will write, by the build's own rules pasted into this page (build.py): the train
   stations of pick.js stationsFor on our stations file, the stops of stops.js spPick and spEntry on our file of stops
   (one fetch each with the editor: trsLoad, spsFetch), where those parts are on for the house's country. Each is a row as
   the guide shows it (name, lines in their colours, the walk or the drive), ticked, with one short field for the host's
   own tip on when to use it. Nothing is asked that we can fill, and a host who touches nothing gets the guide as before:
   answers.transit is written only once the host unticks one or types a tip, { off: [ids left out], tips: { id: words } },
   which the generator reads (a tip is shown in place of "Closest", "Faster", "High speed"; translated as any host text).
   Nothing waits: no list before the files answer, the line "added for you when we build" stands until then, and when
   they find nothing or fail it simply stays. */
const TF = { pos: '', raw: null, memo: '', trains: [], stops: [] };
function tfLoad(){
  if (!A.lat || !A.lng) return; const pos = A.lat + ',' + A.lng; if (TF.pos === pos) return;
  TF.pos = pos; TF.raw = null; TF.memo = ''; const h = { lat: +A.lat, lng: +A.lng }, same = () => TF.pos === pos;
  if (partOn('transport/trains')) { trsLoad(); Promise.resolve(TRS.asked).then(() => { if (same()) tfShow(); }).catch(() => {}); }
  if (partOn('transport/stops')) spsFetch(h).then(r => { if (!same()) return; TF.raw = r; tfShow(); }).catch(() => {});
}
// What the build will write for this house, in the language the host reads: [stations], [stops], as the guide holds them.
function tfFound(){
  const memo = [TF.pos, UIL, !!TRS.data, !!TF.raw].join('|'); if (TF.memo === memo) return TF;
  const h = { lat: +A.lat, lng: +A.lng }, ok = !!TF.pos && TF.pos === A.lat + ',' + A.lng;
  TF.trains = ok && TRS.data && partOn('transport/trains') ? stationsFor(h, TRS.data, [UIL]) : [];
  TF.stops = ok && TF.raw && partOn('transport/stops') ? spPick(h, TF.raw.stops).map(x => spEntry(x.st, h, (TF.raw.index.sources || [])[x.st.s], [UIL])) : [];
  TF.memo = memo; return TF;
}
const tfOff = () => new Set(Array.isArray((A.transit || {}).off) ? A.transit.off : []);
const tfTips = () => (A.transit && A.transit.tips && typeof A.transit.tips === 'object' ? A.transit.tips : {});
const tfWord = o => (o && typeof o === 'object' ? o[UIL] || o.en || Object.values(o)[0] || '' : String(o || ''));
// The kept ones, for the phone (preview.js): each with the words the guide will show under its name.
function tfKept(){ const F = tfFound(), off = tfOff(), tips = tfTips(); return [...F.trains, ...F.stops].filter(s => !off.has(s.id)).map(s => ({ ...s, said: String(tips[s.id] || '').trim() || tfWord(s.tag) })); }
const tfMins = s => (s.walk ? tr(`${s.walk} min on foot`) : s.min ? tr(`${s.min} min by car`) : '');
function tfBoxHTML(){
  const F = tfFound(), off = tfOff(), tips = tfTips();
  if (!F.trains.length && !F.stops.length) return partOn('transport/trains') || partOn('transport/stops') ? '<p class="hint kn-foot">The train stations and bus stops near the house are added for you when we build your guide.</p>' : '';
  const row = s => { const on = !off.has(s.id), line = [tfWord(s.tag), tfMins(s)].filter(Boolean).join(' · ');
    return `<div class="tf-row${on ? '' : ' off'}"><label class="tx-row"><input type="checkbox" data-tfb="${esc(s.id)}"${on ? ' checked' : ''}>${kTile(ENG_ICON[s.mode || 'train'] || ENG_ICON.bus, 'var(--pine)', true)}<span><b translate="no">${esc(tfWord(s.name))}</b><small><span class="tf-badges" translate="no">${(s.badges || []).filter(b => String(b.t || '').trim()).slice(0, 10).map(b => trsBadge({ t: b.t, c: b.c || 'var(--pine)', ink: b.ink })).join('')}</span>${line ? `<span translate="no">${esc(line)}</span>` : ''}</small></span></label>
      ${on ? `<div class="tf-tipw"><input type="text" class="tf-tip" data-tftip="${esc(s.id)}" value="${esc(tips[s.id] || '')}" maxlength="60" placeholder="Your tip: when to use it" aria-label="${esc(`Your tip for ${tfWord(s.name)}`)}"></div>` : ''}</div>`; };
  const part = (id, title, hint, L, mark) => L.length ? `<div class="f full tf-found"><span class="lab" id="l_${id}">${title}${A.transit ? '' : ' <span class="frm sug">Suggested for you: please check</span>'}</span>
    <p class="hint">${hint}</p><div class="tx-list tf-list" role="group" aria-labelledby="l_${id}">${L.map(row).join('')}</div>${mark}</div>` : '';
  return part('tft', 'Train stations near your house', 'With their lines, as guests will see them. Untick one to leave it out, and say in a few words when to use it.', F.trains, '<span class="tf-src" translate="no">Renfe</span>')
    + part('tfs', 'Public transport near your house', 'The nearest stops, from open timetables. Untick one to leave it out; your tip is shown beside its name.', F.stops, '');
}
// The files answered while the step is open: the lists take the place of the line, nothing else moves; a field being typed in keeps its text.
function tfShow(){ const box = document.getElementById('tf_box'); if (box && !box.contains(document.activeElement)) box.innerHTML = tfBoxHTML(); phoneSoon(); }
function tfSave(){ const T = A.transit || {}, off = (T.off || []).filter(Boolean), tips = Object.fromEntries(Object.entries(T.tips || {}).filter(([, v]) => String(v || '').trim()));
  A.transit = { off, tips }; queueSave(); phoneSoon(); }   // kept even when empty again: the host has looked ("Suggested" goes), and the build reads an empty one as no change
document.addEventListener('change', e => { const id = e.target.dataset && e.target.dataset.tfb; if (id === undefined) return;
  const off = tfOff(); if (e.target.checked) off.delete(id); else off.add(id);
  A.transit = { ...(A.transit || {}), off: [...off], tips: tfTips() }; tfSave();
  const box = document.getElementById('tf_box'); if (box) box.innerHTML = tfBoxHTML(); });
document.addEventListener('input', e => { const id = e.target.dataset && e.target.dataset.tftip; if (id === undefined) return;
  A.transit = { off: [...tfOff()], tips: { ...tfTips(), [id]: e.target.value } }; tfSave(); });
// Only you know: Wi-Fi and the way in (and the local tips, only for a host who already wrote some: src.html), as parts of one card. Each part is ticked once answered and can
// wait; the phone shows the part being filled in.
const KN = { screen: '' };
const KNOWN_HINT = { wifi: 'Guests see it in the guide and join with one tap, from a QR code. Your guest network is best, if you have one.', arrival: 'For guests who arrive in the dark. No door codes here: send those privately.',
  tips: 'What a guest would not find by searching: when to go, where to park, the best spot for sunset.' };
const knownParts = () => MODULES.filter(p => p.part === 'onlyyou' && (!p.sec || secOn(p.sec)) && (p.id !== 'tips' || filled('localTips'))).map(p => ({ id: p.id, title: p.title, icon: p.icon, hint: KNOWN_HINT[p.id] || p.lead, screen: STEP_SCREEN[p.id] || 'home',
  fields: p.fields.filter(k => k !== 'wifiNote'), done: ANSWERED[p.id] || (() => false) }));
const knTick = p => p.done() ? `<span class="kn-ok">${CHECK}Done</span>` : '';
function knownHTML(m){
  return slimStep(m, m.lead, `<section class="card kn-card">${knownParts().map(p => `<div class="kn-part" data-part="${p.id}" data-screen="${p.screen}">
      <div class="kn-hd"><span class="kn-ic" aria-hidden="true">${I[p.icon] || ''}</span><h2>${esc(p.title)}</h2><span class="kn-tick" id="kn_${p.id}">${knTick(p)}</span></div>
      <p class="hint">${esc(p.hint)}</p><div class="grid">${p.fields.map(field).join('')}</div></div>`).join('')}${secOn('emergency') ? '<p class="hint kn-foot">Emergency numbers are added for you: 112, the nearest hospital and pharmacy.</p>' : ''}</section>`, 'known-page');   // the foot line: what the host need not give (it sat under Getting around until 21 Nov 2026)
}
function knownTicks(){ for (const p of knownParts()) { const el = document.getElementById('kn_' + p.id); if (el) el.innerHTML = knTick(p); } }
// The phone shows the part being filled in: the Wi-Fi card, the way in, the bins, the numbers.
document.addEventListener('focusin', e => {
  const part = e.target.closest && e.target.closest('[data-part]'); if (!part || !document.getElementById('phoneFrame')) return;
  if (KN.screen !== part.dataset.screen) { KN.screen = PHONE.screen = part.dataset.screen; PHONE.build = false; phoneRender(); }
});

/* ---------- The look on one screen (docs/plan-fast-builder.md, step 4) ----------
   The cover, the colours and the logo, each already chosen for the host: one tap changes one, and the phone shows it at
   once. The colours are a row of small phones, one per colour world, the host's own guide in each (proposal 4, 14 Nov
   2026: they replace the layouts and the colour chips). On wide screens the phone sits next to the choices; on smaller ones it stays pinned above them.
   The cover: one of the listing's photos (its own cover by default), the host's own picture, one drawn from the colours,
   or an artistic version of the chosen picture (drawn by the guide builder: the same "cover-art" job and progress bar as
   in the editor, so it needs the account).
   The row is fixed (Yohann, 8 Dec 2026: "the clicking brings the photo that you clicked on to the front [...] we shouldn't
   change the order"; "the artistic rendition disappeared"; "the original even disappeared from the list"): "+ Your own",
   "Drawn", the host's own picture, every artwork made (newest first, A.coverArts), the listing's first cover
   (A.listingCover), then the listing's photos in the listing's order. A tap only selects. The cover is still one upload of
   kind 'cover' (the guide builder takes the first, generate-site.py): the host's own picture not picked waits as kind
   'coverOff' (on this device, and in _uploads once sent: the build reads neither), an artwork not picked is only in
   A.coverArts ({ path, url, source, at }: the guide's storage and our own address). ---------- */
const obArtPaths = () => new Set((Array.isArray(A.coverArts) ? A.coverArts : []).map(a => a && a.path));
const obIsArt = u => !!u && (u.made === 'ai' || (!!u.path && obArtPaths().has(u.path)));
const obCoverUp = () => uploads.find(u => u.kind === 'cover');   // the cover now, when it is a picture of the host's (their own or an artwork)
const obOwnCover = () => uploads.find(u => u.kind === 'cover' && !obIsArt(u));
const obOwnAny = () => obOwnCover() || uploads.find(u => u.kind === 'coverOff');
const obSized = u => u + (u.includes('?') ? '' : '?im_w=480');
// Answers from before the fixed row: the listing's first cover was only A.coverUrl (the cover the host has, the best we
// know), and an artwork in use was only its upload ("Artistic cover.jpg", its file covers/art-<time>.jpg).
function obCoverMigrate(){
  let ch = false; const cur = String(A.coverUrl || '').split('?')[0];
  if (!A.listingCover && /^https:/.test(cur)) { A.listingCover = cur; ch = true; }
  for (const u of uploads.filter(x => x.kind === 'cover' && x.path && (x.made === 'ai' || /\/covers\/art-[\w-]+\.jpg$/.test(x.path)))) {
    u.made = 'ai';
    if (!obArtPaths().has(u.path)) { A.coverArts = [{ path: u.path, url: u.url, source: '', at: u.createdAt || '' }, ...(Array.isArray(A.coverArts) ? A.coverArts : [])]; ch = true; }
  }
  if (ch) queueSave();
}
// The row's pictures after "+ Your own" and "Drawn", each with what a tap does and whether it is the cover now.
function obCoverItems(){
  obCoverMigrate();
  const up = obCoverUp(), drawn = !up && A.coverChoice === 'drawn', cur = String(A.coverUrl || '').split('?')[0], own = obOwnAny(), out = [];
  if (own) out.push({ src: srcOf(own), on: up === own, attrs: `data-obown="${esc(own.id)}"`, label: 'Use your own picture as the cover', x: `data-obowndel="${esc(own.id)}"`, xlabel: 'Remove your picture' });
  for (const a of (Array.isArray(A.coverArts) ? A.coverArts : [])) if (a && a.url) out.push({ src: a.url, on: !!up && up.path === a.path, attrs: `data-obartpick="${esc(a.path)}"`, label: 'Use this artwork as the cover', tag: 'Artwork', x: `data-obartdel="${esc(a.path)}"`, xlabel: 'Remove this artwork' });
  const pics = [...new Set([A.listingCover, ...(A.listingPhotos || []), cur].filter(p => typeof p === 'string' && /^https:/.test(p)).map(p => p.split('?')[0]))];
  for (const p of pics) out.push({ src: obSized(p), on: !up && !drawn && p === cur, attrs: `data-obcover="${esc(p)}"`, label: 'Use this photo as the cover' });
  return out;
}
// The row itself, the same markup in the builder and the editor (cmLook): o.up the file field's attributes, o.drawn the drawn
// cover's ({ attrs, on, style }), o.items the pictures ({ src, on, attrs, label, tag, x, xlabel }). A picture that can be
// removed (the host's own, an artwork) carries its x in a frame of its own; the others are one button each.
function coverStripHTML(o){
  return `<div class="lk-strip" role="group" aria-labelledby="${o.labelId}">
      <label class="lk-pic lk-up"><input class="sr" type="file" accept="image/*" ${o.up}><b aria-hidden="true">+</b><small>Your own</small></label>
      <button type="button" class="lk-pic lk-drawn" id="lk_drawn" ${o.drawn.attrs} aria-pressed="${!!o.drawn.on}" aria-label="A cover drawn from the colours" style="${o.drawn.style}">${PV_ART}<small>Drawn</small></button>
      ${o.items.map((it, i) => { const img = `<img src="${esc(it.src)}" alt="" loading="lazy">`, tag = it.tag ? `<small>${esc(it.tag)}</small>` : '';
        return it.x ? `<span class="lk-pic lk-it"><button type="button" class="lk-sel" id="lk_pic${i}" ${it.attrs} aria-pressed="${!!it.on}" aria-label="${esc(it.label)}">${img}</button>${tag}<button class="lk-x" type="button" ${it.x} aria-label="${esc(it.xlabel)}">×</button></span>`
          : `<button type="button" class="lk-pic" id="lk_pic${i}" ${it.attrs} aria-pressed="${!!it.on}" aria-label="${esc(it.label)}">${img}${tag}</button>`; }).join('')}
    </div>`;
}
// Where the row was slid to stays when the step is drawn again (the editor draws the whole step at each pick), and the
// picture that is the cover is in view when the row first shows.
const COVS = { x: 0, el: null };
document.addEventListener('scroll', e => { if (e.target && e.target.classList && e.target.classList.contains('lk-strip')) COVS.x = e.target.scrollLeft; }, true);
new MutationObserver(() => { const st = document.querySelector('.lk-strip'); if (!st || st === COVS.el) return; COVS.el = st; st.scrollLeft = COVS.x;
  const on = st.querySelector('[aria-pressed="true"]'), r = on && on.getBoundingClientRect(), q = st.getBoundingClientRect();
  if (r && (r.right > q.right || r.left < q.left)) st.scrollLeft += r.left - q.left - 8; COVS.x = st.scrollLeft; }).observe(document.documentElement, { childList: true, subtree: true });
// A tap moves the mark at once, before anything is read or drawn.
function coverMarkNow(b){ const st = b && b.closest('.lk-strip'); if (!st) return; st.querySelectorAll('[aria-pressed]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); }
function lookHTML(m){
  setTimeout(() => { lookPaint(); const x = document.querySelector('.lk-strip [aria-pressed="true"]'); if (x) { const st = x.parentElement, r = x.getBoundingClientRect(), q = st.getBoundingClientRect(); if (r.right > q.right) st.scrollLeft += r.left - q.left - 8; } WPS.x = 0; wpsInView(); });   // the drawn cover's colours, once the phone knows them; the cover and the colours chosen in view
  return slimStep(m, 'Already chosen for you. Tap anything to change it.', `<section class="card lk-card" id="lookCard">${lookCardHTML()}</section>`, 'look-page');
}
const lookSectionsHTML = () => `<div class="lk-row"><div class="lk-hd"><b>What goes in your guide</b></div><p class="hint">Switch off what you do not need: its step here and its tile in the guide go too.</p>${sectionPicker()}</div>`;
const lookCardHTML = () => lookCoverHTML() + lookWorldsHTML() + lookLogoHTML() + lookSectionsHTML()
  + ((A._done || {}).look ? '<div class="row"><button class="btn small" type="button" data-undone="look">Mark as not done</button></div>' : '');
// After a choice: the choices and the phone are drawn again, not the page, so the phone, the photo strip and the focus stay put.
async function lookRefresh(){
  const c = document.getElementById('lookCard'); if (!c) return render();
  const id = document.activeElement && document.activeElement.id, x = c.querySelector('.lk-strip'), sx = x ? x.scrollLeft : 0;
  c.innerHTML = lookCardHTML();
  const y = c.querySelector('.lk-strip'); if (y) y.scrollLeft = sx;
  wpsInView(true);
  if (id) { const el = document.getElementById(id); if (el && el !== document.activeElement) el.focus({ preventScroll: true }); }
  softRefresh(); PHONE.build = false; await phoneRender(); lookPaint();
}
const lookPalVars = p => `--a1:${p.acc[0]};--a2:${p.acc[1]};--a3:${p.acc[2]};--a4:${p.acc[3]};--pp:${p.paper};--pi:${p.ink}`;
async function lookPaint(){ const d = document.querySelector('.lk-drawn'); if (d) d.style.cssText = lookPalVars(await phonePalette()); }
const lookArtOpen = () => !!(CM.artOpen || CM.artJob || CM.artRes || CM.artErr || CM.artWords != null);
function lookCoverHTML(){
  const items = obCoverItems(), up = obCoverUp(), drawn = !up && A.coverChoice === 'drawn', cur = String(A.coverUrl || '').split('?')[0];
  const shown = up ? srcOf(up) : !drawn && cur ? obSized(cur) : '';
  return `<div class="lk-row"><div class="lk-hd"><b id="l_cover">Cover picture</b></div><p class="hint">Use one of your photos as it is, or have a new one drawn from it.</p>
    ${coverStripHTML({ labelId: 'l_cover', up: 'data-obcoverfile="1"', drawn: { attrs: 'data-coverchoice="drawn"', on: drawn, style: lookPalVars(worldPal(worldNow())) }, items })}${shown ?`<div class="lk-artrow"><span>Want something unique? We redraw the photo you picked as an artwork.</span><button class="btn small" type="button" id="lk_art" data-lkart="1" aria-expanded="${lookArtOpen()}">Make it artistic</button></div>` : ''}${shown && lookArtOpen() ? lookArtHTML(shown) : ''}</div>`;
}
function lookArtHTML(shown){
  const g = window.__acctGuide && window.__acctGuide(), busy = !!CM.artJob;
  return `<div class="cm-art"><div class="cm-arthd"><img src="${esc(shown)}" alt=""><span><b>An artistic version of this picture</b><small>“Do it for me” makes an artistic rendering of the house, in the picture’s own colours.</small></span></div>
      ${!g ? '<div class="cm-row"><span class="hint">The drawing is made for your account, so it comes after you save your guide.</span><button class="btn small primary" type="button" data-acctnow="signup">Save my guide</button></div>' : `<div class="cm-row"><button class="btn small primary" type="button" data-obart="auto"${busy ? ' disabled' : ''}>Do it for me</button><button class="btn small" type="button" data-obart="words"${busy ? ' disabled' : ''}>With my own words</button></div>
      ${CM.artWords != null ? `<div class="f full"><label for="ob_artw">How should it look?</label><textarea id="ob_artw" rows="2" placeholder="A watercolour in soft blues, like an old travel poster">${esc(CM.artWords)}</textarea><div class="cm-row"><button class="btn small primary" type="button" data-obart="draw"${busy ? ' disabled' : ''}>Draw it</button></div></div>` : ''}
      ${busy ? progBar('art', 'Drawing your cover') : ''}
      ${CM.artRes ? `<figure class="cm-artres"><img src="${esc(CM.artRes.url)}" alt="Your artistic cover"><figcaption class="cm-row"><button class="btn small primary" type="button" data-obartuse="1">Use this cover</button><button class="btn small" type="button" data-obart="again"${busy ? ' disabled' : ''}>Try again</button></figcaption></figure>` : ''}
      ${CM.artErr ? `<p class="hint cm-err">${esc(CM.artErr)}</p>` : ''}`}</div>`;
}
// Colours: one small phone per colour world, the host's cover on top and the tiles in its colours. "From your cover" and
// "From your logo" come first when there is such a picture (and it can be read); until it is read (a moment, it starts
// as the step is drawn) its phone shows Stone. None picked: From your cover when there is a cover picture, else Bauhaus
// (preview.js worldAsked).
const lookWorldsHTML = () => `<div class="lk-row" id="lk_worlds"><div class="lk-hd"><b id="l_world">Colours</b></div><p class="hint">Each has its own colours and title font. Tap one to see your guide in it.</p>
    ${lookWorldsRow()}</div>`;
function lookWorldsRow(){
  const up = obCoverUp(), cur = String(A.coverUrl || '').split('?')[0], cover = up ? srcOf(up) : A.coverChoice !== 'drawn' && /^https:/.test(cur) ? obSized(cur) : '';
  const pics = {}; for (const k of ['cover', 'logo']) if (picOf(k)) pics[k] = picWorldShown(k);
  return worldRowHTML({ sel: worldSel(), cover, pics });
}
function lookLogoHTML(){
  const logo = uploads.find(u => u.kind === 'logo'), adding = [...pending.values()].some(p => p.kind === 'logo');
  return `<div class="lk-row lk-in"><div class="lk-hd"><b>Your logo</b></div>
    <div class="lk-logo">${logo ? `<img src="${esc(srcOf(logo))}" alt="Your logo"><button class="btn small" type="button" data-del="${logo.id}">Remove</button>`
      : `<span data-drop="logo" data-max="1"><label class="btn small"><input class="sr" type="file" accept="image/*" data-file="logo">${adding ? 'Adding your logo' : 'Add your logo'}</label></span>`}
      <small>Optional. On the welcome card, and the app icon on guests’ phones.</small></div></div>`;
}
async function lookWorldPick(id){
  if (id === 'cover' || id === 'logo') { A.world = id; delete A.worldOwn; delete A.worldSrc; worldStore(); }
  else if (isWorldId(id)) { A.world = id; delete A.worldOwn; delete A.worldSrc; }
  else return;
  queueSave(); await lookRefresh();
  if (id === 'cover' || id === 'logo') { await picWorld(id); if (worldStore()) await lookRefresh(); }
}
// The cover upload leaves the cover (the host's own picture always wins in the guide, generate-site.py): their own picture
// stays in the row (kind 'coverOff'), an artwork stays in A.coverArts. Nothing is deleted.
async function obDropCovers(){
  for (const u of uploads.filter(x => x.kind === 'cover')) {
    if (obIsArt(u)) { try { await idb.del(u.id); } catch (e) { /* gone from memory anyway */ } uploads = uploads.filter(x => x !== u); }
    else { u.kind = 'coverOff'; await saveUpload(u); }
  }
}
// The host's own picture, gone for good (its x, or another of their own taking its place).
async function obForgetOwn(){
  const own = uploads.filter(x => (x.kind === 'cover' && !obIsArt(x)) || x.kind === 'coverOff');
  for (const u of own) { try { await idb.del(u.id); } catch (e) { /* gone from memory anyway */ } }
  uploads = uploads.filter(x => !own.includes(x));
}
// An artwork becomes the cover: one upload of kind 'cover', already in the guide's storage (made: 'ai', for the credits).
async function obArtUse(a){
  await obDropCovers();
  const rec = { id: a.path.split('/').pop().replace(/\.jpg$/, ''), kind: 'cover', name: 'Artistic cover.jpg', room: '', path: a.path, url: a.url, made: 'ai', createdAt: a.at || new Date().toISOString() };
  uploads = uploads.filter(x => x.id !== rec.id); uploads.push(rec); await saveUpload(rec);
}
// Every artwork made is kept in the row the moment it is drawn, newest first (editor.js artPoll asks here in the builder).
function obArtKeep(res, source){
  const g = window.__acctGuide && window.__acctGuide(); if (!g || !res || !res.path || !res.url) return;
  const path = g.id + '/' + res.path, arts = (Array.isArray(A.coverArts) ? A.coverArts : []).filter(a => a && a.path !== path);
  A.coverArts = [{ path, url: res.url, source: String(source || '').split('?')[0], at: new Date().toISOString() }, ...arts]; queueSave();
}
// The cover changed: saved; the colours, when they come from the cover, read from the new picture before the step and the
// phone are drawn again (as lookWorldPick), a moment at most: a picture that takes longer arrives by itself (worldArrived).
async function obCoverChanged(){
  queueSave();
  if (worldAsked() === 'cover' && picOf('cover') && picWorldNow('cover') === undefined) await Promise.race([picWorld('cover'), new Promise(r => setTimeout(r, 900))]);
  worldStore();
  return lookRefresh();
}
// No cover picture of the host's any more: the listing's first cover, else the first photo, else the drawn one.
function obCoverBack(){
  const first = A.listingCover || (A.listingPhotos || [])[0] || '';
  if (first) { A.coverUrl = first; A.coverChoice = 'listing'; } else A.coverChoice = 'drawn';
}
document.addEventListener('change', async e => {
  const t = e.target;
  // A colour world: saved (a picture's with its colours and the picture they came from), then the row and the phone redraw
  if (t.name === 'world' && !CM.on && route() === 'look') return lookWorldPick(t.value);
  if (!t.dataset || !t.dataset.obcoverfile || !t.files.length) return;
  const f = [...t.files]; t.value = ''; await obForgetOwn(); await obDropCovers(); delete A.coverChoice; await addFiles('cover', f, 1); return obCoverChanged();
});
document.addEventListener('click', async e => {
  const b = e.target.closest && e.target.closest('[data-coverchoice],[data-obcover],[data-obown],[data-obowndel],[data-obartpick],[data-obartdel],[data-obart],[data-obartuse],[data-lkart]'); if (!b) return;
  if (b.dataset.lkart) { const open = !lookArtOpen(); CM.artOpen = open; if (!open && !CM.artJob) { CM.artWords = null; CM.artErr = ''; CM.artRes = null; } return lookRefresh(); }
  const art = p => (Array.isArray(A.coverArts) ? A.coverArts : []).find(a => a && a.path === p);
  if (b.dataset.coverchoice) { coverMarkNow(b); await obDropCovers(); A.coverChoice = b.dataset.coverchoice; return obCoverChanged(); }
  if (b.dataset.obcover) { coverMarkNow(b); await obDropCovers(); A.coverUrl = b.dataset.obcover; A.coverChoice = 'listing'; return obCoverChanged(); }
  if (b.dataset.obown) { const own = uploads.find(u => u.id === b.dataset.obown); if (!own) return; coverMarkNow(b); await obDropCovers(); own.kind = 'cover'; await saveUpload(own); delete A.coverChoice; return obCoverChanged(); }
  if (b.dataset.obartpick) { const a = art(b.dataset.obartpick); if (!a) return; coverMarkNow(b); await obArtUse(a); delete A.coverChoice; return obCoverChanged(); }
  if (b.dataset.obowndel) { const was = !!obOwnCover(); await obForgetOwn(); if (was) obCoverBack(); return obCoverChanged(); }
  if (b.dataset.obartdel) {
    const p = b.dataset.obartdel, up = obCoverUp(), was = !!up && up.path === p;
    A.coverArts = (A.coverArts || []).filter(a => a && a.path !== p);
    if (was) { try { await idb.del(up.id); } catch (err) { /* gone from memory anyway */ } uploads = uploads.filter(x => x !== up); obCoverBack(); }
    return obCoverChanged();
  }
  if (b.dataset.obartuse && CM.artRes) {   // the drawing becomes the cover; it is already in the row (obArtKeep)
    const g = window.__acctGuide && window.__acctGuide(); if (!g) return;
    obArtKeep(CM.artRes, CM.artSrc); await obArtUse(art(g.id + '/' + CM.artRes.path)); delete A.coverChoice;
    CM.artRes = null; CM.artOpen = false; toast('Your new cover is set'); return obCoverChanged();
  }
  const k = b.dataset.obart, g = window.__acctGuide && window.__acctGuide(); if (!g) return;
  if (k === 'words') { CM.artWords = CM.artWords || ''; await lookRefresh(); const x = document.getElementById('ob_artw'); if (x) x.focus(); return; }
  let words = null;
  if (k === 'draw') { words = ((document.getElementById('ob_artw') || {}).value || '').trim(); CM.artWords = words; if (!words) return toast('Say how it should look first.'); }
  if (k === 'again') words = CM.artLast;
  // the picture to redraw: the cover now, the host's own (sent to the guide's storage first) or an artwork, or the listing photo
  const own = obCoverUp(), cur = String(A.coverUrl || '').split('?')[0];
  try {
    if (own && !own.path) { CM.artJob = { status: 'queued', since: Date.now() }; render(); await window.__acctSendOne(own); }
    const src = own ? `${SB.url}/storage/v1/object/public/guide-assets/${own.path}` : cur;
    artStart(src, words, g.id);
  } catch (err) { CM.artJob = null; CM.artErr = 'Your picture could not be sent: ' + niceError(err); render(); }
});

/* ---------- A pin on a map (1 Dec 2026): where the containers are, pointed by the host, in the builder and the editor ----------
   Yohann, 27 Nov 2026: "on the container, we ask for a google url. It's a bit complexe. Why not show a map and ask people
   to point it". The map is the guides' own (MapLibre with OpenFreeMap, the files the shared viewer already serves from
   /g-app/vendor/maplibre/; no other map, no Google). pinMapHTML(key, use) gives a place for it; use says where the pin
   is (get), where to open the map with no pin yet (near: around the house, which gets no mark of its own), whether a
   link pasted before is still kept with no position known (link), and takes the pin when it changes (put, null to remove
   it); tap: the line that asks for the pin, for a place that is not containers (a recycling centre, 3 Dec 2026). The page is redrawn at every change, so the map itself lives outside what is redrawn and is put back into its
   place each time (pinMapScan), never made twice. Without a mouse: the map takes the arrow keys, then "Put the pin in
   the middle of the map", a button that shows when the keyboard reaches it (after the map and its zoom buttons) and is
   always there for a screen reader. No position known to open the map at, or no map to load: no map at all, the host's words say
   where. Three options for a point that is never removed (the house's point in the editor, 4 Dec 2026): keep (no "Remove
   the pin"), say (its own line under the map, else the usual one) and zoom (the map's first zoom); a put that does not take
   the pin (it refuses a point) leaves the marker where the pin still is. Without them a map looks and behaves as before. */
const PINMAP = { uses: {}, maps: new Map(), lib: null, dead: false, base: '/g-app/vendor/maplibre/', style: 'https://tiles.openfreemap.org/styles/positron' };
function pinMapHTML(key, use) {
  PINMAP.uses[key] = use;
  const pin = use.get(), near = pin || use.near();
  if (PINMAP.dead || !near) return '';
  return `<div class="pinmap" data-pinmap="${esc(key)}"><div class="pinmap-box"></div>
    <p class="hint pinmap-say" aria-live="polite">${(use.say && use.say()) || (pin ? 'The pin is placed. Drag it, or tap the map, to move it.' : use.link() ? 'A Google Maps link is kept for this place. Tap the map to put a pin instead.' : use.tap || 'Tap the map where the containers are.')}</p>
    <div class="pinmap-btns"><button type="button" class="btn small" data-pinmid="${esc(key)}">Put the pin in the middle of the map</button>${pin && !use.keep ? `<button type="button" class="btn small" data-pinoff="${esc(key)}">Remove the pin</button>` : ''}</div></div>`;
}
const pinRound = p => ({ lat: +(+p.lat).toFixed(6), lng: +(+p.lng).toFixed(6) });
async function pinMapLib() {
  if (PINMAP.lib) return PINMAP.lib;
  if (!document.querySelector('link[data-maplibre]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = PINMAP.base + 'maplibre-gl.css'; l.dataset.maplibre = ''; document.head.appendChild(l); }
  return (PINMAP.lib = await import(PINMAP.base + 'maplibre-gl.mjs'));
}
async function pinMapMake(m, key) {
  let ml; try { ml = await pinMapLib(); } catch (e) { PINMAP.dead = true; document.querySelectorAll('.pinmap').forEach(x => { x.hidden = true; }); if (document.querySelector('.whp-map')) render(); return; }   // Where is your house? says it in words (placeHTML)
  const use = PINMAP.uses[key]; if (!use || !PINMAP.maps.has(key)) return;
  const pin = use.get(), at = pin || use.near(); if (!at) return;
  const map = m.map = new ml.Map({ container: m.el, style: PINMAP.style, center: [at.lng, at.lat], zoom: use.zoom || (pin ? 16 : 15), attributionControl: { compact: false }, cooperativeGestures: true,
    locale: { 'Map.Title': tr('Map: the arrow keys move it'), 'NavigationControl.ZoomIn': tr('Zoom in'), 'NavigationControl.ZoomOut': tr('Zoom out'),
      'CooperativeGesturesHandler.WindowsHelpText': tr('Use Ctrl + scroll to zoom the map'), 'CooperativeGesturesHandler.MacHelpText': tr('Use ⌘ + scroll to zoom the map'), 'CooperativeGesturesHandler.MobileHelpText': tr('Use two fingers to move the map') } });
  map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
  map.on('click', e => { const u = PINMAP.uses[key]; if (u) u.put(pinRound(e.lngLat)); });
  m.ml = ml; pinMapSync(m, key);
}
// The marker follows the answers: placed, moved or taken away; it can be dragged.
function pinMapSync(m, key) {
  const use = PINMAP.uses[key]; if (!m.map || !use) return;
  const pin = use.get(), was = m.at; m.at = pin ? pin.lat + ',' + pin.lng : '';
  if (!pin) { if (m.marker) { m.marker.remove(); m.marker = null; } return; }
  if (m.at === was && m.marker) return;   // the same pin: the host may have moved the map away from it, which is theirs to do
  if (!m.marker) { m.marker = new m.ml.Marker({ draggable: true, color: '#16233b' }).setLngLat([pin.lng, pin.lat]).addTo(m.map);
    m.marker.on('dragend', () => { const u = PINMAP.uses[key], p = m.marker.getLngLat(); if (!u) return; u.put(pinRound(p));
      const q = u.keep && u.get(); if (q) m.marker.setLngLat([q.lng, q.lat]); }); }   // a refused point: the marker back where the pin is
  else m.marker.setLngLat([pin.lng, pin.lat]);
  if (!m.map.getBounds().contains([pin.lng, pin.lat])) m.map.jumpTo({ center: [pin.lng, pin.lat] });   // a pin that is not the one shown (a place removed above this one): shown where it is
}
// After every redraw: each place for a map that is on screen gets its map back (made the first time); a map whose place is
// gone is let go.
function pinMapScan() {
  const seen = new Set();
  document.querySelectorAll('[data-pinmap]').forEach(ph => { const key = ph.dataset.pinmap, box = ph.querySelector('.pinmap-box'); seen.add(key);
    if (PINMAP.dead) { ph.hidden = true; return; }
    if (!box || ph.offsetParent === null || ph.closest('details:not([open])')) return;   // a closed card: made when it opens
    let m = PINMAP.maps.get(key);
    if (!m) { m = { el: document.createElement('div') }; m.el.className = 'pinmap-el'; PINMAP.maps.set(key, m); box.appendChild(m.el); pinMapMake(m, key); return; }
    if (m.el.parentNode !== box) { box.appendChild(m.el); if (m.map) m.map.resize(); }
    pinMapSync(m, key); });
  for (const [k, m] of PINMAP.maps) if (!seen.has(k)) { if (m.map) m.map.remove(); PINMAP.maps.delete(k); delete PINMAP.uses[k]; }
}
new MutationObserver(() => { if (PINMAP.t) return; PINMAP.t = setTimeout(() => { PINMAP.t = 0; pinMapScan(); }, 0); }).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('toggle', () => pinMapScan(), true);
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-pinmid],[data-pinoff]'); if (!b) return;
  const key = b.dataset.pinmid || b.dataset.pinoff, use = PINMAP.uses[key], m = PINMAP.maps.get(key); if (!use) return;
  if (b.dataset.pinoff) return use.put(null);
  if (m && m.map) { const c = m.map.getCenter(); use.put(pinRound({ lat: c.lat, lng: c.lng })); }
});
(function(){ const st = document.createElement('style'); st.textContent = '.pinmap{display:flex;flex-direction:column;gap:8px;min-width:0}.pinmap[hidden]{display:none}.pinmap-box{position:relative;height:240px;border-radius:var(--r-s);overflow:hidden;border:2px solid var(--line);background:var(--surface)}.pinmap-box .pinmap-el{position:absolute;inset:0;width:100%;height:100%}.pinmap-say{margin:0}.pinmap-btns{display:flex;flex-wrap:wrap;gap:8px}.pinmap-btns:not(:has([data-pinoff])):not(:focus-within){height:0;overflow:hidden}.pinmap-btns [data-pinmid]:not(:focus){position:absolute;width:1px;height:1px;min-width:0;padding:0;margin:-1px;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}.pinmap .maplibregl-canvas:focus-visible{outline:3px solid var(--focus);outline-offset:-3px}'; document.head.appendChild(st); })();

/* ---------- Rubbish: the containers guests can use, each with a description, an optional map link and what it takes ---------- */
// A place is one row of the same kind as a place to eat (.pl-row, theme2.css): its cross at the top right, beside the first
// field, removes it (Yohann, 25 Nov 2026: "the same experience as with the restaurant with the cross"); the last one empties.
// Where a place's containers are: the pin the host put on the map (lat and lng on the row, 1 Dec 2026), else the position
// a long Google Maps link pasted before holds (the generator's own reading, coords_of), else nothing.
const pinOfLink = u => { const m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(u || '') || /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(u || '') || /[?&](?:q|query|ll)=(-?\d+\.\d+),(-?\d+\.\d+)/.exec(u || ''); return m ? { lat: +m[1], lng: +m[2] } : null; };
const pinOk = (la, ln) => Number.isFinite(la) && Number.isFinite(ln) && !!(la || ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180;
const ctPin = r => !r ? null : r.lat != null && r.lng != null && pinOk(+r.lat, +r.lng) ? { lat: +r.lat, lng: +r.lng } : pinOfLink(r.m);
// Older answers had one free-text "Where are the containers?": it becomes the first row.
const containerRows = () => Array.isArray(A.rubbishSpots) && A.rubbishSpots.length ? A.rubbishSpots : [{ w: v('rubbishWhere'), m: '', t: [] }];
function containersHTML(k, head, hint){
  const rows = containerRows();
  return `<div class="f full" id="ct_${k}"><span class="lab">${head}</span>${hint ? `<p class="hint">${esc(hint)}</p>` : ''}<div class="ctl">${rows.map((r, i) => `<div class="pl-row ct-row">
    <textarea data-ct="${i}" data-f="w" rows="2" placeholder="Where: at the end of the lane, 100 m left of the gate" aria-label="Where containers ${i + 1} are">${esc(r.w || '')}</textarea><button type="button" class="x" data-ctrm="${i}" aria-label="Remove place ${i + 1}">×</button>
    ${pinMapHTML('ct' + i, { get: () => ctPin(containerRows()[i]), near: () => (A.lat && A.lng ? { lat: +A.lat, lng: +A.lng } : null), link: () => !ctPin(containerRows()[i]) && /^https?:/.test((containerRows()[i] || {}).m || ''),
      put: pin => { const rows = containerRows().map(x => ({ ...x })), x = rows[i]; if (!x) return; if (pin) { x.lat = pin.lat; x.lng = pin.lng; x.m = ''; } else { delete x.lat; delete x.lng; x.m = ''; } set('rubbishSpots', rows); render(); } })}
    <div class="chips" role="group" aria-label="What containers ${i + 1} take">${BIN_ROWS.map(([id, lab]) => `<button type="button" class="chip" data-ctt="${i}" data-id="${id}" aria-pressed="${(r.t || []).includes(id)}"><span>${esc(lab)}</span></button>`).join('')}</div></div>`).join('')}</div>
    <button type="button" class="btn small" data-ctadd="1">+ Add another place with containers</button></div>`;
}
document.addEventListener('input', e => {
  const t = e.target; if (!t.dataset || t.dataset.ct === undefined) return;
  const rows = containerRows().map(r => ({ ...r })); rows[+t.dataset.ct][t.dataset.f] = t.value; set('rubbishSpots', rows);
});
document.addEventListener('click', e => {
  const c = e.target.closest && e.target.closest('[data-ctt],[data-ctadd],[data-ctrm]'); if (!c) return;
  const rows = containerRows().map(r => ({ ...r, t: [...(r.t || [])] }));
  if (c.dataset.ctadd) rows.push({ w: '', m: '', t: [] });
  else if (c.dataset.ctrm !== undefined) rows.splice(+c.dataset.ctrm, 1);
  else { const r = rows[+c.dataset.ctt], id = c.dataset.id; r.t = r.t.includes(id) ? r.t.filter(x => x !== id) : [...r.t, id]; }
  set('rubbishSpots', rows.length ? rows : [{ w: '', m: '', t: [] }]); render();
});
(function(){ const st = document.createElement('style'); st.textContent = '.ctl{display:flex;flex-direction:column;gap:12px;margin-bottom:10px}.ct-row .chips,.ct-row .pinmap{grid-column:1/-1}.ct-row button.chip{border:0;background:none;padding:0;font:inherit;color:inherit;cursor:pointer}.ct-row .chip[aria-pressed=true] span{background:var(--ink);border-color:var(--ink);color:var(--paper)}.ct-row .chip:focus-visible span{outline:3px solid var(--focus);outline-offset:2px}'; document.head.appendChild(st); })();
