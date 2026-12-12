/* ---------- Once the guide exists: the same steps edit the guide itself ----------
   A guide built from the answers, or imported like Ca La Kimberly, opens in the same pages as the onboarding
   (groups, tiles, rail, bottom bar), but each step shows and changes the guide's own content and look.
   Changes save as a draft (guides.draft) that guests never see: Preview shows it to the host, "Publish changes"
   makes it live. Plan and rules: docs/plan-single-editor.md */
const CM = { on: false, fd: false, g: null, live: null, lang: 'en', timer: null, marks: null, saving: null, again: false, open: new Set(), chg: new Set(), kpick: new Set(), kq: new Map(), kidsHand: new Set(), rubHouse: new Set(), rubAdd: false, hgAdd: false, cgAdd: false, olOpen: new Set(), snOpen: null, hpOpen: false, hpSay: '', plOpen: new Set(), hrAdd: false };
const ED_LANGS = { en: 'English', es: 'Español', fr: 'Français', ca: 'Català', de: 'Deutsch', nl: 'Nederlands' };
const ED_DAYS = [['mon', 'Mo'], ['tue', 'Tu'], ['wed', 'We'], ['thu', 'Th'], ['fri', 'Fr'], ['sat', 'Sa'], ['sun', 'Su']];
const ED_FONTS = [['jost', 'Jost'], ['inter', 'Inter'], ['cormorant-garamond', 'Cormorant Garamond'], ['dm-sans', 'DM Sans'], ['dm-serif-display', 'DM Serif Display', [400]], ['fraunces', 'Fraunces'], ['geist', 'Geist'], ['instrument-serif', 'Instrument Serif', [400]], ['nunito', 'Nunito'], ['outfit', 'Outfit'], ['space-grotesk', 'Space Grotesk'], ['bricolage-grotesque', 'Bricolage Grotesque']];
// The five roles of a colour world (engine/src/worlds.js), as "Fine-tune each colour" offers them: role, its token, its name.
const ED_ROLES = [['deep', '--blue', 'Main colour'], ['strong', '--red', 'Emergencies'], ['fresh', '--green', 'Open now'], ['light', '--yellow', 'Light tiles'], ['warm', '--orange', 'Warm tiles']];
const ED_SEC = { transport: ['Getting around', 'Taxis, train stations and bus stops.'], house: ['The house page', 'Photos, rooms and what the house offers.'], garbage: ['Rubbish and recycling', 'Which bin goes out tonight.'], message: ['House guide', 'How everything works, room by room.'], emergency: ['Emergency contacts', '112, health, police, town services.'], markets: ['Local markets', 'Street, covered and flea markets, with what is on today.'], restaurants: ['Eat and drink', 'Restaurants, cafés and bars you send friends to.'], todo: ['Attractions', 'Museums, parks, activities and sights nearby.'], nightlife: ['Nightlife', 'Late bars, clubs and live music you recommend.'], events: ['Local events', 'Festivals, fairs and traditions during the stay.'], reviews: ['Ratings and reviews', 'Your listing rating and reviews.'], map: ['Map', 'Every place in the guide on one map.'] };

const edIs18 = o => !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length > 0 && Object.keys(o).every(k => k in ED_LANGS);
const edPath = s => s.split('/').map(k => /^\d+$/.test(k) ? +k : k);
const edGet = (o, p) => p.reduce((a, k) => a == null ? a : a[k], o);
function edSet(o, p, val) { let a = o; for (let i = 0; i < p.length - 1; i++) { if (a[p[i]] == null) a[p[i]] = typeof p[i + 1] === 'number' ? [] : {}; a = a[p[i]]; } a[p[p.length - 1]] = val; }
const edShown = o => { const x = o && (o[CM.lang] != null ? o[CM.lang] : o.en); return x == null ? '' : x; };
// A suggestion not in the guide yet is read by the host, not by guests: in the maker's language where the suggestion holds
// it (a guide written in English and looked at in Catalan, Yohann, 21 Nov 2026), else as the guide's own texts are shown.
const edShownUI = o => o && typeof o === 'object' && typeof o[UIL] === 'string' && o[UIL].trim() ? o[UIL] : edShown(o);
const edC = () => CM.g.content;
const edF = () => edC().files = edC().files || {};
const edLangs = () => ((edC().site || {}).languages || ['en']).filter(l => l in ED_LANGS);
const edImg = n => /^https?:/.test(n) ? n : (edC().assetBase || '') + n;
const cmClone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
const cmCanon = x => Array.isArray(x) ? x.map(cmCanon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, cmCanon(x[k])])) : x;
const cmSame = (a, b) => JSON.stringify(cmCanon(a)) === JSON.stringify(cmCanon(b));
const cmW = () => ({ content: CM.g.content, theme: CM.g.theme });
// What guests see, to tell a change: a place's "Is it still open?" note (look, lkHTML) is the host's answer to us, never a
// change to publish (the draft still keeps it: cmSave compares the whole; the monthly check reads ok in either copy).
const cmNoLook = x => Array.isArray(x) ? x.map(cmNoLook) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([k, v]) => !(k === 'look' && v && Array.isArray(v.why))).map(([k, v]) => [k, cmNoLook(v)])) : x;
const cmSameShown = (a, b) => cmSame(cmNoLook(a), cmNoLook(b));
const cmChanged = m => cmPathsOf(m).some(p => { const q = edPath(p); return !cmSameShown(edGet(cmW(), q), edGet(CM.live, q)); });
const cmDirty = () => !cmSameShown(cmW(), CM.live);
const cmLive = () => CM.g.status === 'published';
const cmOnSec = id => ((edC().site || {}).modules || {})[id] !== false;
const cmSecRow = (c, id) => ((((c.files || {}).sections || {}).sections) || []).find(x => x.id === id);   // a section's row in the guide, if it has one
const cmLiveUrl = () => { const n = (edC().site || {}).netlify; return n && n.project ? `https://${n.project}.netlify.app` : `${location.origin}/${CM.g.slug}`; };
const cmPreviewUrl = () => `${location.origin}/${encodeURIComponent(CM.g.slug)}?preview`;
const cmId = p => 'c_' + p.replace(/[^a-zA-Z0-9]+/g, '_');
const cmCount = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const aAn = w => (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w;
const cmLen = p => (edGet(edC(), edPath(p)) || []).length;

/* --- The steps once the guide exists: same groups, colours and shapes as the onboarding steps --- */
const CSTEPS = [
  { id: 'guide', group: 'basics', title: 'Name and languages', sub: 'What guests see', icon: 'tag', tc: 'var(--sun)', ti: '#1b1407', sh: 'var(--tomato)', shape: 'half', lang: true,
    lead: 'The name on the guide and on guests’ phones, what a shared link shows and the languages.',
    paths: ['content/site/name', 'content/site/description', 'content/site/shareDescription', 'content/site/shareImage', 'content/site/languages', 'content/files/house/name', 'content/files/house/listing', 'content/files/house/lat', 'content/files/house/lng'], body: c => cmGuide(c) },   // the house's point at the bottom (hpHTML)
  // lang: a section's name for guests is renamed in the language being edited (8 Dec 2026, snHTML).
  { id: 'sections', group: 'basics', title: 'Guide sections', sub: 'What goes in', icon: 'grid', tc: 'var(--ink)', ti: '#fff', sh: 'var(--sky)', shape: 'square', lang: true,
    lead: 'A section you switch off disappears from the guide, its page and the map. Its step here goes too, until you switch it back on.',
    paths: ['content/site/modules'], body: c => cmSections(c) },
  { id: 'housepage', group: 'house', sec: 'house', when: c => !!(c.files || {})['house-page'], title: 'The house page', sub: 'Photos, rooms, amenities', icon: 'cam', tc: 'var(--sky)', ti: '#fff', sh: 'var(--sun)', shape: 'quarter', lang: true,
    lead: 'What guests see about the house itself: the summary, highlights, beds, amenities and photos by room.',
    paths: ['content/files/house-page'], body: c => cmHousePage(c) },
  { id: 'howto', group: 'house', sec: 'message', when: c => !!(c.files || {}).message, title: 'House guide', sub: c => cmCount((((c.files || {}).message || {}).blocks || []).length, 'part', 'parts'), icon: 'tool', tc: 'var(--clay)', ti: '#fff', sh: 'var(--ink)', shape: 'bar', lang: true,
    lead: 'How everything works, one part per room or topic. Open a part to change its lines and photos.',
    paths: ['content/files/message', 'content/files/house/checkin', 'content/files/house/checkout'], body: c => cmHouseGuide(c) },
  { id: 'wifi', group: 'house', title: 'Wi-Fi', sub: 'Name and password', icon: 'wifi', tc: 'var(--pine)', ti: '#fff', sh: 'var(--tomato)', shape: 'half', lang: true,
    lead: 'Guests join with one tap: the guide makes the QR code from the name and password.',
    paths: ['content/private/wifi'], body: c => cmWifi(c) },
  // Always in the editor (22 Nov 2026): a host who skipped the question in the builder has no rubbish file, and answers it here.
  { id: 'rubbish', group: 'practical', sec: 'garbage', when: c => !!(c.files || {}).garbage, absent: c => !(c.files || {}).garbage, title: 'Rubbish', sub: c => (c.files || {}).garbage ? 'Bins and days' : 'Not in your guide yet', icon: 'bin', tc: 'var(--sky)', ti: '#fff', sh: 'var(--sun)', shape: 'circle', lang: true,
    lead: 'Which bin goes out on which evening, the containers guests can use, and how to sort.',
    paths: ['content/files/garbage'], body: c => cmRubbish(c) },
  { id: 'contacts', group: 'practical', sec: 'emergency', title: 'Contacts', sub: 'Emergency and services', icon: 'phone', tc: 'var(--tomato)', ti: '#fff', sh: 'var(--ink)', shape: 'tri', lang: true,
    lead: 'Numbers and places guests may need: emergencies, health, police, town services.',
    paths: ['content/files/emergency'], body: c => cmContacts(c) },
  { id: 'transport', group: 'practical', sec: 'transport', title: 'Getting around', sub: c => cmTrSub(c), icon: 'train', tc: 'var(--pine)', ti: '#fff', sh: 'var(--sun)', shape: 'circle', lang: true,
    lead: 'Taxis, train stations and bus stops, on their own page in the guide. Show it as a tile on the home page too if you like.',
    paths: ['content/files/transport'], body: c => cmTransport(c) },
  { id: 'todo', group: 'area', sec: 'todo', title: 'Attractions', sub: c => cmCount(cmLen('files/todo/items'), 'place', 'places'), icon: 'compass', tc: 'var(--pine)', ti: '#fff', sh: 'var(--sun)', shape: 'circle', lang: true,
    lead: 'Places guests go to visit or to do something: museums, castles, theme parks, karting, beaches, nature. Restaurants and bars go in Eat and drink. Open a place to change its words, links, position and opening hours.',
    paths: ['content/files/todo'], body: () => (CM.fd ? fdAreaHTML() + fdDeckHTML() : '') + cmPlaces('files/todo/items', 'place') },   // a first draft: Your area and the research's cards first (fdDeckHTML)
  // Eat and drink: always a step, also in a guide built with no restaurant (22 Nov 2026; `absent`, as Rubbish's step): its
  // section is made with its first named place (cmListsLive), never an empty tile for guests.
  { id: 'restaurants', group: 'area', sec: 'restaurants', absent: c => !cmSecRow(c, 'restaurants'), title: 'Eat and drink', sub: c => cmCount(cmLen('files/restaurants/items'), 'place', 'places'), icon: 'heart', tc: 'var(--tomato)', ti: '#fff', sh: 'var(--sun)', shape: 'half', lang: true,
    lead: 'Restaurants, cafés, bakeries and bars you send friends to, with a few words from you: what to order, when to go. Late bars and clubs go in Nightlife.',
    paths: ['content/files/restaurants'], body: () => pdDeckHTML('eat') + cmPlaces('files/restaurants/items', 'place') + dlsPart() },   // restaurants to swipe, opt-in (pdDeckHTML); food delivery apps under the list (dlsPart)
  // Nightlife: optional (Guide sections), the host's own list; its section is made with the first place (cmNightEnsure)
  { id: 'nightlife', group: 'area', sec: 'nightlife', when: c => ((c.site || {}).modules || {}).nightlife === true || !!(c.files || {}).nightlife, title: 'Nightlife', sub: c => cmCount(cmLen('files/nightlife/items'), 'place', 'places'), icon: 'moon', tc: 'var(--ink)', ti: '#fff', sh: 'var(--sun)', shape: 'half', lang: true,
    lead: 'Late bars, cocktail bars, clubs and live music: where you send friends for the evening and the night, with a few words from you.',
    paths: ['content/files/nightlife'], body: () => pdDeckHTML('night') + cmPlaces('files/nightlife/items', 'place') },   // bars to swipe, opt-in (pdDeckHTML; Yohann, 8 Dec 2026)
  // A first draft has no markets yet, and the generator switches their section off until it has some: the step is listed all
  // the same (unless the host switched markets off in the builder), with its honest line (cmFdLine), as the build adds them.
  { id: 'markets', group: 'area', sec: 'markets', absent: c => CM.fd && !cmOnSec('markets') && secOn('markets'), title: 'Local markets', sub: c => cmCount(cmLen('files/markets/markets'), 'market', 'markets'), icon: 'bag', tc: 'var(--clay)', ti: '#fff', sh: 'var(--pine)', shape: 'circle', lang: true,
    lead: 'Weekly street markets, covered food markets, flea and antiques markets nearby. The guide shows which ones are on today from the days and hours here.',
    paths: ['content/files/markets'], body: () => cmPlaces('files/markets/markets', 'market') },
  { id: 'events', group: 'area', sec: 'events', title: 'Local events', sub: c => cmCount(cmLen('files/events/items'), 'event', 'events'), icon: 'kite', tc: 'var(--plum)', ti: '#fff', sh: 'var(--sun)', shape: 'circle', lang: true,
    lead: 'Festivals, fairs, concerts and local traditions, with their dates. Guests see the ones during their stay.',
    paths: ['content/files/events'], body: () => cmPlaces('files/events/items', 'event') },
  // The look and Home page come last, in a group of their own, just before the last page (Yohann, 8 Dec 2026, on Home page:
  // "this should probably be the last step. Once you're done with everything and you've uploaded everything, then you
  // decide on the look and feel."). For a first draft and a built guide alike (CM_GROUPS).
  { id: 'look', group: 'last', title: 'The look', sub: 'Logo, cover, colours', icon: 'eye', tc: 'var(--tomato)', sh: 'var(--ink)', shape: 'tri',
    lead: 'Three steps: your logo, the cover picture and the colours. Preview shows the result before guests see it.',
    paths: ['theme', 'content/site/theme', 'content/site/logo', 'content/site/icons', 'content/files/house/cover', 'content/files/house/photo', 'content/files/house/photoPos'], body: c => cmLook(c) },
  // Home page (15 Nov 2026, "The board"): the guide's Home as a board to arrange (board.js); every guide has one, so the
  // step no longer waits for the cards' module ("quick") to be on.
  { id: 'tiles', group: 'last', title: 'Home page', sub: c => (c.files || {}).home ? 'Your own arrangement' : 'Arranged for you', icon: 'star', tc: 'var(--sun)', ti: '#1b1407', sh: 'var(--sky)', shape: 'square', lang: true,
    lead: 'What guests see first. It is arranged for you: change only what you want.',
    paths: ['content/files/quick', 'content/files/home'], body: () => hbStepHTML() }
];
// The groups of the list, in their order (src.html GROUPS, the builder's), then the last one of the editor's own.
const CM_GROUPS = [...GROUPS, ['last', 'Final touches']];
// A step whose section does not exist yet in this guide (its `absent`: the host skipped it in the builder) is listed all the
// same, whatever its switch says, so that it can be answered here; it has no page for the phone to show yet (cmScreen).
// A step of a section the house's plan does not include is not listed, as for a section switched off; nor is Home page
// where arranging Home is not in the plan (plans.js; with the plans off, every step as before).
const cmPlanStep = m => (!m.sec || planSection(m.sec)) && (m.id !== 'tiles' || planHas('homeArrange'));
const cmSteps = () => CSTEPS.filter(m => cmPlanStep(m) && ((m.absent && m.absent(edC())) || ((!m.sec || cmOnSec(m.sec)) && (!m.when || m.when(edC())))));
const cmSub = m => typeof m.sub === 'function' ? m.sub(edC()) : m.sub;

/* --- Fields, in the onboarding's own markup (.f, .chips, .btn) --- */
function cf(label, path, obj, o = {}) {
  const isI = edIs18(obj) || (o.i18n && (obj == null || (typeof obj === 'object' && !Array.isArray(obj)))), num = o.type === 'number';
  const val = isI ? edShown(obj || {}) : (obj == null ? '' : obj), id = cmId(path);
  const a = `id="${id}" data-p="${esc(path)}" data-t="${isI ? 'i18n' : num ? 'num' : 'str'}"${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}${/\/name$/.test(path) ? ' data-nodict' : ''}${o.attrs || ''}`;   // attrs: more of the field's own attributes (Rubbish: data-rubbin, data-i18nfill); a name is never dictated, even one long enough to be a text box (dictate.js)
  const inp = o.long ? `<textarea ${a} rows="${o.rows || 3}">${esc(val)}</textarea>` : `<input type="${o.type || 'text'}"${num ? ' step="any" inputmode="decimal"' : ''}${o.type === 'url' ? ' inputmode="url"' : ''} ${a} value="${esc(val)}">`;
  return `<div class="f${o.half ? '' : ' full'}"><label for="${id}">${esc(label)}${o.mark || ''}</label>${o.hint ? `<p class="hint">${esc(o.hint)}</p>` : ''}${inp}${o.after || ''}</div>`;   // mark, after: markup of ours beside the label and under the field (a place's line from its site, plWhy)
}
// An on/off setting: a switch with its state written next to it, so it is clear whether it is on.
const cSwitch = (attrs, label, on, hint = '') => `<div class="cm-swrow"><button type="button" class="cm-switch" role="switch" aria-checked="${!!on}" ${attrs}><span class="cm-sw-track" aria-hidden="true"><span class="cm-sw-knob"></span></span><span class="cm-sw-label">${esc(label)}</span><span class="cm-sw-state" aria-hidden="true">${on ? 'On' : 'Off'}</span></button>${hint ? `<p class="hint">${esc(hint)}</p>` : ''}</div>`;
const cDays = (path, days) => ED_DAYS.map(([d, l]) => `<button class="chip" type="button" data-daytog="${esc(path)}" data-d="${d}" aria-pressed="${(days || []).includes(d)}"><span>${l}</span></button>`).join('');
function cSchedule(path, arr, season = false, weeks = false, own = '') {   // season: each row says whether it is only part of the year (places, markets); weeks: and which weeks of the month (markets); own: what stands above the Add button while there is no row (a place's own season, plSeason)
  return `<div class="f full"><span class="lab">Opening days and hours</span><div class="cm-sch">${(arr || []).map((r, k) => `<div class="cm-sr"><div class="cm-dayrow"><div class="chips" role="group" aria-label="Days">${cDays(`${path}/${k}`, r.days)}</div><button class="cm-x" type="button" data-cdel="${path}/${k}" data-now="1" aria-label="Remove these hours">×</button></div>
    <div class="cm-times"><input type="time" aria-label="Opens" data-p="${path}/${k}/open" data-t="str" value="${esc(r.open || '')}"><span>to</span><input type="time" aria-label="Closes" data-p="${path}/${k}/close" data-t="str" value="${esc(r.close || '')}"></div>
    ${season ? plSeason(`${path}/${k}`, r, weeks) : r.from || r.to ? `<p class="hint">Only from ${esc(r.from || '?')} to ${esc(r.to || '?')} (month-day).</p>` : ''}</div>`).join('')}
    ${(arr || []).length ? '' : own}<button class="btn small" type="button" data-addsch="${path}">+ Add opening hours</button></div></div>`;
}
function cDates(path, arr) {
  return `<div class="f full"><span class="lab">Dates</span><div class="cm-sch">${(arr || []).map((r, k) => `<div class="cm-sr"><div class="cm-dates"><label><span class="hint">Starts</span><input type="date" data-p="${path}/${k}/start" data-t="str" value="${esc(r.start || '')}"></label><label><span class="hint">Ends</span><input type="date" data-p="${path}/${k}/end" data-t="str" value="${esc(r.end || '')}"></label></div>
    <span class="hint">Start and end time, if you know them</span><div class="cm-times"><input type="time" aria-label="Starts at" data-p="${path}/${k}/time" data-t="str" value="${esc(r.time || '')}"><span>to</span><input type="time" aria-label="Ends at" data-p="${path}/${k}/until" data-t="str" value="${esc(r.until || '')}"></div>
    <div class="cm-dayrow"><select aria-label="Confirmed or expected" data-p="${path}/${k}/status" data-t="str"><option value="expected"${r.status !== 'confirmed' ? ' selected' : ''}>Expected</option><option value="confirmed"${r.status === 'confirmed' ? ' selected' : ''}>Confirmed</option></select><button class="cm-x" type="button" data-cdel="${path}/${k}" data-now="1" aria-label="Remove these dates">×</button></div></div>`).join('')}
    <button class="btn small" type="button" data-adddate="${path}">+ Add dates</button></div></div>`;
}
// o.move: [[value, name], ...], the places a line can move to (the house guide's other parts): each line gets a "Move to" menu.
function cLines(path, arr, add, o = {}) {
  const mv = j => o.move && o.move.length ? `<label class="cm-mv" title="Move to another part"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h11M11 3l4 4-4 4"/><path d="M20 17H9M13 13l-4 4 4 4"/></svg><select data-lmove="${path}/${j}" aria-label="Move line ${j + 1} to another part"><option value="" selected disabled>Move to</option>${o.move.map(([v, n]) => `<option value="${esc(String(v))}" translate="no">${esc(n)}</option>`).join('')}</select></label>` : '';
  const del = j => `<button class="cm-x" type="button" data-cdel="${path}/${j}" data-now="1" aria-label="Delete line ${j + 1}">×</button>`;
  return `<div class="cm-lines">${(arr || []).map((it, j) => `<div class="cm-line"><textarea id="${cmId(path + '/' + j)}" data-p="${path}/${j}" data-t="i18n" rows="2" aria-label="Line ${j + 1}">${esc(edShown(it))}</textarea>${mv(j) ? `<div class="cm-ltools">${del(j)}${mv(j)}</div>` : del(j)}</div>`).join('')}</div>
    <button class="btn small cm-add" type="button" data-add="${path}">+ ${esc(add)}</button>`;
}
function cPhotos(path, arr) {
  return `${(arr || []).length ? `<div class="thumbs">${arr.map((n, i) => `<div class="thumb"><img src="${esc(edImg(n))}" alt="" loading="lazy"><div class="cm-phb"><button class="btn small" type="button" data-phmove="${path}/${i}" data-dir="-1" aria-label="Move earlier">‹</button><button class="btn small" type="button" data-phmove="${path}/${i}" data-dir="1" aria-label="Move later">›</button></div><button class="x" type="button" data-cdel="${path}/${i}" data-now="1" aria-label="Remove photo ${i + 1}">×</button></div>`).join('')}</div>` : ''}
    <label class="btn small cm-file"><input class="sr" type="file" accept="image/*" multiple data-phadd="${path}">+ Add photos</label>`;
}
function cCard(p, title, meta, inner, order, lead = '', note = '', after = '') {   // after: HTML under the meta line (a station's line badges, cStation); no other card passes it   // note: quiet lines under the row's meta, one or a list, each words or { t: words, c: class } (a place hidden from guests for the season; is it still open, lkNote)   // lead: what goes before the name in the row (a place's kind)   // order: [this card's place, how many there are], for a list the host can put in order
  const mv = order ? `<div class="cm-ord"><button type="button" data-cardmove="${esc(p)}" data-dir="-1" aria-label="Move ${esc(title)} up"${order[0] ? '' : ' disabled'}>↑</button><button type="button" data-cardmove="${esc(p)}" data-dir="1" aria-label="Move ${esc(title)} down"${order[0] < order[1] - 1 ? '' : ' disabled'}>↓</button></div>` : '';
  return `<details class="cmi" data-open="${esc(p)}"${CM.open.has(p) ? ' open' : ''}><summary>${lead}<span><b>${esc(title)}</b>${meta ? `<small>${esc(meta)}</small>` : ''}${after}${[].concat(note || []).filter(Boolean).map(x => `<small class="pl-hid${x.c ? ' ' + x.c : ''}">${esc(x.t || x)}</small>`).join('')}</span>${mv}<i class="chev" aria-hidden="true"></i></summary><div class="cmb">${inner}</div></details>`;
}

/* --- One place, contact or tile: its texts, links, position, hours or dates --- */
const C_SKIP = new Set(['id', 'from', 'icon', 'tone', 'group', 'category', 'cat', 'tags', 'flags', 'gid', 'checked', 'utility', 'always', 'wiki', 'hoursSource', 'topPick', 'rating', 'setMenus', 'sources', 'dates', 'schedule', 'lat', 'lng', 'km_from_house', 'wide', 'verify', 'alt', 'trains', 'bins', 'link', 'qr', 'stalls_approx', 'pos', 'filled', 'season', 'look']);   // filled: where a place's facts came from, said under "Filled in for you", never a field; season: a place's own part of the year (plSeason); look: the monthly check's note (lkHTML)
const C_STR = ['town', 'place', 'phone', 'web', 'url', 'map', 'gmaps', 'venue', 'address', 'comarca', 'price'];
const C_LONG = ['description', 'what', 'examples', 'priceNote', 'hours', 'occasional_when'];
const C_LBL = { name: 'Name', name_local: 'Name in the local language', title: 'Title on its page', sub: 'Line under the name', type: 'Type', kind: 'Kind', what: 'What guests need to know', description: 'Description', hours: 'Opening hours, in words', occasional_when: 'When it runs', town: 'Town', place: 'Where exactly', venue: 'Where exactly', address: 'Address', comarca: 'County', phone: 'Phone', url: 'Official website', web: 'Website', gmaps: 'Google Maps link', map: 'Map link', price: 'Price (€)', priceNote: 'About the price', taxiName: 'Taxi name', taxiSub: 'Line under the taxi' };
const C_ORDER = ['name', 'name_local', 'title', 'sub', 'type', 'kind', 'what', 'description', 'hours', 'occasional_when', 'town', 'place', 'venue', 'address', 'comarca', 'phone', 'url', 'web', 'gmaps', 'map', 'price', 'priceNote'];
const cLabel = k => C_LBL[k] || k.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, x => x.toUpperCase());
const cName = it => edShown(it.name) || edShown(it.title) || edShown(it.where) || (it.id && !String(it.id).startsWith('custom-') ? it.id : 'New');
function cItem(base, it, i, what) {
  if (PL_SEC[base]) return cPlace(base, it, i);
  if (what === 'contact') return cContact(base, it, i);
  if (base === MK_PATH) return cMarket(base, it, i);
  const p = `${base}/${i}`, ord = k => { const n = C_ORDER.indexOf(k); return n < 0 ? 99 : n; };
  const keys = Object.keys(it).filter(k => !C_SKIP.has(k) && !k.startsWith('_') && (edIs18(it[k]) || (C_STR.includes(k) && typeof it[k] === 'string'))).sort((a, b) => ord(a) - ord(b));
  const km = cKm(it);
  const meta = [typeof it.town === 'string' ? it.town : '', km, (it.flags || []).includes('check') ? 'check before going' : '', it.auto ? 'added automatically' : ''].filter(Boolean).join(' · ');
  const { find, pin, first } = cWhere(p, it);
  const check = Array.isArray(it.flags) || what !== 'contact' ? cSwitch(`data-cflag="${p}" data-f="check"`, 'Check before going', (it.flags || []).includes('check'), 'Tells guests to check the hours or the dates before they go.') : '';
  const ev = base === EV_PATH, kr = ev ? evKind(p, it) : '';   // an event's kind: one line right under its name
  return cCard(p, cName(it), meta, `<div class="grid">${first ? find : ''}${keys.includes('name') ? '' : kr}${keys.map(k => cf(cLabel(k), `${p}/${k}`, it[k], cOpt(it, k)) + (k === 'name' ? kr : '')).join('')}
    ${'stalls_approx' in it ? cf('Stalls (about)', `${p}/stalls_approx`, it.stalls_approx, { type: 'number', half: true }) : ''}${first ? '' : find}${pin}
    ${'schedule' in it || base.includes('markets') ? cSchedule(`${p}/schedule`, it.schedule) : ''}${'dates' in it || base.includes('events') ? cDates(`${p}/dates`, it.dates) : ''}${ev ? evMarks(p, it) : ''}</div>
    ${what === 'contact' ? '' : check}${base === 'files/restaurants/items' ? cPin(p, it) : ''}<div><button class="btn small danger" type="button" data-cdel="${p}">Delete this ${esc(what)}</button></div>`, null, ev ? evTile(it.type) : '');
}
// An event's marks, after its dates (8 Dec 2026; Yohann, 29 Oct 2026: "add the same filters to Local events (kids
// especially, and dogs), and let hosts tag their own places with them in the editor"): the two filters the Local events page
// offers (engine modules/events/plan.js EV_FEATS), in the engine's own words as a place's marks (plMark). "Great for kids"
// is pressed for the tag kidsfun, the older tag kids or the kind kids; switched on it writes kidsfun, switched off it takes
// both tags away. An event of the kind kids stays pressed: the kind already says it is for children, so a tap changes
// nothing unless a tag is there too (then the tag goes). Click: data-cevtag.
const EV_MARKS = ['kidsfun', 'dogs'];
const evKidsTag = it => ['kidsfun', 'kids'].some(k => (it.tags || []).includes(k));
const evMarkOn = (it, k) => (k === 'kidsfun' ? evKidsTag(it) || it.type === 'kids' : (it.tags || []).includes(k));
const evMarks = (p, it) => `<div class="f full"><span class="lab">Marks</span><div class="chips pl-marks">${EV_MARKS.map(k => `<button class="chip" type="button" data-cevtag="${p}" data-m="${k}" aria-pressed="${evMarkOn(it, k)}"><span translate="no">${esc(plMark(['t', k]))}</span></button>`).join('')}</div></div>`;
const cKm = it => it.km_from_house != null && it.km_from_house !== '' ? numUI(it.km_from_house) + ' km' : '';   // the decimal sign of the maker's language (numUI, start.js)
const cOpt = (it, k) => ({ long: C_LONG.includes(k) || String(edIs18(it[k]) ? edShown(it[k]) : it[k]).length > 32, type: ['url', 'web', 'gmaps', 'map'].includes(k) ? 'url' : k === 'phone' ? 'tel' : 'text' });
// "Find it on Google" and "Or move the pin"; first: a place with no pin yet starts with the search.
function cWhere(p, it) {
  const km = cKm(it), said = (CM.gfind || {})[p], has = typeof it.lat === 'number';
  // What was found: Google's name and address, from this session's memory, with Google Maps beside them (data-glive: the phone
  // shows no map meanwhile, gLiveSync in start.js). Nothing of it is in the guide.
  // A town picked from our list (cmTownPick): what it is, credited to GeoNames, ours (no data-glive: nothing of Google's).
  const saidHTML = said && said.town ? twAt({ town: said.town.n, kind: said.town.kind, province: said.town.prov, lat: said.town.lat, lng: said.town.lng })
    : said && typeof said === 'object' ? `<p class="hint" data-glive>${esc(`Found: ${[said.name, said.where].filter(Boolean).join(', ') || said.words}, ${said.km} km from the house. Not the right one? Search again, or paste its Google Maps link below.`)} <a href="${esc(gmLink(said.words, said.gid))}" target="_blank" rel="noopener" translate="no">Google Maps</a></p>`
    : `<p class="hint">${esc(said || (it.nomap ? 'Not on the map yet: pick it from the list to get its pin and distance.' : 'Pick it from the list to update its pin and distance.'))}</p>`;
  const tw = PL_SEC[p.replace(/\/\d+$/, '')] === 'todo';   // Things to do: our towns come first in the list (twNow in start.js)
  const find = has ? `<div class="f full"><label for="${cmId(p + '/gs')}">${tw ? 'Find it: a town, or a place on Google' : 'Find it on Google'}</label><input id="${cmId(p + '/gs')}" type="text" ${psAttrs(cmId(p + '/sug'))} data-gsp="${p}" placeholder="Start typing the name"><div class="pl-sug" id="${cmId(p + '/sug')}" role="listbox" aria-label="${tw ? 'Towns, and places on Google' : 'Places on Google'}" hidden></div>${saidHTML}</div>` : '';
  const pin = has ? `<div class="f full"><label for="${cmId(p + '/gm')}">Or move the pin: paste a Google Maps link</label><p class="hint">${it.lat && !it.nomap ? `Now at ${(+it.lat).toFixed(4)}, ${(+it.lng).toFixed(4)}${km ? `, ${km} from the house` : ''}.` : 'No position yet.'} Use the long link from the browser bar: it holds the position.</p><input id="${cmId(p + '/gm')}" type="text" inputmode="url" data-gm="${p}" placeholder="https://www.google.com/maps/…"></div>` : '';
  return { find, pin, first: !!(it.nomap || said) };   // a place with no pin yet starts here: finding it fills in the rest
}
/* --- A place in Eat and drink, Nightlife or Attractions (Yohann, 11 Nov 2026): the host gives the least possible, everything
   else is filled in and shown to look at once, never a form to complete. So an opened place starts with what only the host
   knows (name, comment, favourite), then a quiet summary of what was filled in, and the form behind "Change". The kinds,
   groups and the guide's own words come from engine/src (ENG_KINDS, ENG_GROUPS, ENG_T, pasted by build.py). --- */
const PL_SEC = { 'files/restaurants/items': 'eat', 'files/nightlife/items': 'eat', 'files/todo/items': 'todo' };
// The marks a host can switch on, by list: tags (t) and the one flag (f) that is a choice, "Book ahead".
const PL_MARKS = { eat: [['t', 'dogs'], ['t', 'veggie'], ['t', 'glutenfree'], ['t', 'terrace'], ['t', 'seaview'], ['f', 'book']], todo: [['t', 'kidsfun'], ['t', 'dogs'], ['t', 'free'], ['t', 'rainy'], ['f', 'book']] };
const PL_DONE = new Set(['name', 'description', 'type', 'town', 'place', 'address', 'comarca', 'phone', 'url', 'price', 'priceNote', 'hours']);   // the card's own fields; what is left keeps the generic list, at the end
// The guide's default colour for each tone of groups.json (engine app.css), and one colour for every place to eat.
const PL_TONE = { red: '#D52B1E', blue: '#1D4FA0', orange: '#EC6A1C', purple: '#6E4A7E', green: '#0E7C46', wine: '#8E1B4A' }, PL_FOOD = 'var(--tomato)';
I.clock = svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>');
I.globe = svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>');
I.euro = svg('<path d="M17 6.5A6.5 6.5 0 1 0 17 17.5"/><path d="M4 10.5h9M4 13.5h9"/>');
I.book = svg('<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h13v-4"/>');
// A place's optional fields (3 Dec 2026, the audit's gap 6): a quiet "+" while the place has none (the Home cards' way,
// QF_MORE), a field once it has one; emptied, the key goes (plOptGone), so guests never get an empty line or a dead button.
// wiki: a page to read more, pasted as a web address (http or https, else not written: plWiki). Guests see "Wikipedia" for
// one of Wikipedia's pages, else "Read more" (engine/src/modules/places/README.md rule 33). Ca La Kimberly's towns hold
// words to look up instead: shown as they are, kept until the host pastes an address or empties the field.
const PL_MORE = [['hours', 'Opening hours, in words'], ['priceNote', 'About the price'], ['wiki', 'Wikipedia page']];
const plUrlOk = s => { const x = String(s || '').trim(); if (!/^https?:\/\//i.test(x)) return false; try { return !!new URL(x).hostname; } catch (e) { return false; } };
function plOptGone(t) {
  const q = edPath(t.dataset.p), k = q[q.length - 1], it = edGet(edC(), q.slice(0, -1)), o = it && it[k];
  if (o && typeof o === 'object' && Object.values(o).every(v => !String(v || '').trim())) { delete it[k]; CM.plOpen.delete(t.dataset.p); }
}
function plWiki(t) {
  const p = t.dataset.cwiki, it = edGet(edC(), edPath(p)), v = t.value.trim(), f = t.closest('.f'), bad = !!v && !plUrlOk(v);
  if (f) { const h = f.querySelector('.pl-wbad'); if (h) h.hidden = !bad; t.setAttribute('aria-invalid', String(bad)); }
  if (!it || bad) return;   // not a web address: nothing written, the field says why
  if (v) it.wiki = v; else { delete it.wiki; CM.plOpen.delete(p + '/wiki'); }
  cmQueue();
}
function plWikiField(p, it) {
  const id = cmId(p + '/wiki'), v = typeof it.wiki === 'string' ? it.wiki : '', words = !!v.trim() && !plUrlOk(v);
  return `<div class="f full"><label for="${id}">Wikipedia page</label><p class="hint">${words ? 'Guests get the Wikipedia article for these words, in their own language. Paste a web address to link a page of your choice.' : 'Paste its web address. Guests see a Wikipedia button, or Read more for another page.'}</p>
    <input type="url" inputmode="url" id="${id}" data-cwiki="${esc(p)}" placeholder="https://" value="${esc(v)}" translate="no"><p class="hint err pl-wbad" hidden>Paste a web address that starts with https://</p></div>`;
}
// The engine's words in the maker's language (French spaces as the guide's typo() puts them).
function engT(k, p) {
  let x = (ENG_T[UIL] || {})[k] || ENG_T.en[k] || k; if (p != null) x = x.split('{p}').join(p);
  return UIL === 'fr' ? x.replace(/(\d) (€|%)/g, '$1 $2').replace(/ ([?!;])/g, ' $1').replace(/ :/g, ' :') : x;
}
const plSec = p => PL_SEC[p.replace(/\/\d+$/, '')];
const plKind = (sec, icon) => (ENG_KINDS[sec] || {})[icon];
const plKindName = (sec, icon, l) => { const k = plKind(sec, icon); return k ? k.name[l] || k.name.en : ''; };
// The row and the summary say the place's own line under the name, else its kind, in the language being edited.
const plType = (sec, it) => (edIs18(it.type) ? edShown(it.type) : typeof it.type === 'string' ? it.type : '').trim() || plKindName(sec, it.icon, CM.lang);
const plColour = (sec, it) => sec === 'eat' ? PL_FOOD : PL_TONE[ENG_GROUPS.groups[it.group || (plKind('todo', it.icon) || {}).group]] || 'var(--pine)';
// A kind's tile (places, markets, events): the guide's icon on its colour, an empty outline for no kind; ink: a dark icon on a light colour.
const kTile = (svg, kc, small, ink) => svg ? `<i class="pl-ic${small ? ' s' : ''}" style="--kc:${kc}${ink ? ';color:#121212' : ''}" aria-hidden="true">${svg}</i>` : `<i class="pl-ic none${small ? ' s' : ''}" aria-hidden="true"></i>`;
const plTile = (sec, it, small) => kTile(it.icon && ENG_ICON[it.icon], plColour(sec, it), small);
// Dates and days in the maker's language, never written by hand (docs/TYPOGRAPHY.md).
const plLoc = () => UIL === 'en' ? 'en-GB' : UIL;
const plDay = d => new Intl.DateTimeFormat(plLoc(), { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 1 + ED_DAYS.findIndex(x => x[0] === d))));   // 1 Jan 2024 was a Monday
const plDate = md => { const [m, d] = String(md || '').split('-').map(Number); return m && d ? new Intl.DateTimeFormat(plLoc(), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, m - 1, d))) : '?'; };
const plMonth = m => new Intl.DateTimeFormat(plLoc(), { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, m - 1, 1)));
// Days as runs: "Tue-Sat", "Mon Wed", or "Every day".
function plDays(days) {
  const ix = ED_DAYS.map(x => x[0]).filter(d => (days || []).includes(d)).map(d => ED_DAYS.findIndex(x => x[0] === d));
  if (ix.length === 7) return '<span>Every day</span>';
  const runs = []; for (const i of ix) { const r = runs[runs.length - 1]; if (r && r[1] === i - 1) r[1] = i; else runs.push([i, i]); }
  return `<span translate="no">${esc(runs.map(([a, b]) => b - a >= 2 ? `${plDay(ED_DAYS[a][0])}-${plDay(ED_DAYS[b][0])}` : ED_DAYS.slice(a, b + 1).map(x => plDay(x[0])).join(' ')).join(' '))}</span>`;
}
// A market held one week of the month, in the guide's own words: "2nd Sun of the month", "Last Sun of the month" (engine
// i18n nth, nth1 to nth4 and nthLast through the engine's nthKey; a capital first, as the guide's hoursText puts one).
const plNth = r => { const n = r.week_of_month, w = engT(nthKey(n)), d = ED_DAYS.map(x => x[0]).filter(x => (r.days || []).includes(x)).map(plDay).join(' '),
  x = engT('nth').split('{nth}').join(w === nthKey(n) ? n + '.' : w).split('{day}').join(d);
  return `<span translate="no">${esc(x.charAt(0).toUpperCase() + x.slice(1))}</span>`; };
// One line per group of days (and season, and week of the month): "Tue-Sat 13:00-16:00, 20:00-23:30".
function plHours(sch) {
  const g = new Map();
  for (const r of sch || []) { if (!(r.days || []).length) continue; const k = [(r.days || []).join(), r.from || '', r.to || '', r.week_of_month || ''].join('|'); if (!g.has(k)) g.set(k, { r, t: [] }); g.get(k).t.push(`${r.open || ''}${r.close ? '-' + r.close : ''}`); }
  return [...g.values()].map(({ r, t }) => `<span class="pl-hl">${r.week_of_month ? plNth(r) : plDays(r.days)} ${t.filter(Boolean).map(x => `<span class="pl-nw">${esc(x)}</span>`).join(', ')}${r.from || r.to ? ` <small>${esc(`from ${plDate(r.from)} to ${plDate(r.to)}`)}</small>` : ''}</span>`);
}
const plHost = u => { try { return new URL(/^https?:/.test(u) ? u : 'https://' + u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
const plMarks = (sec, it) => PL_MARKS[sec].filter(([t, k]) => (t === 't' ? it.tags || [] : it.flags || []).includes(k));
const plMark = ([t, k]) => engT(t === 't' ? 't_' + k : 'f_' + k);
// "Filled in for you": what the place has, one line each, only the lines with a value (two columns where there is room).
// "Change" sits on the title row; while the form is open the lines go, since the form under it shows the same things.
// The same panel for a market (mkFound): plPanel around its lines, each one plLine.
const plLine = (ic, html, c = "") => `<div class="pl-l${c}"><i aria-hidden="true">${ic}</i><div>${html}</div></div>`;
function plPanel(p, body) {
  const open = CM.chg.has(p), btn = `<button class="pl-link pl-chg" type="button" data-cchg="${p}" aria-expanded="${open}">${open ? 'Done' : 'Change'}</button>`;
  return `<div class="cm-found pl-found"><div class="pl-hd"><b class="pl-h">Filled in for you</b>${btn}</div>${body}</div>`;
}
function plFound(p, sec, it) {
  const line = plLine;
  const out = [], kind = it.icon && ENG_ICON[it.icon], K = plKind(sec, it.icon), say = (x, o) => `<p class="pl-note${o ? ' pl-clip" translate="no' : ''}">${esc(x)}</p>`;   // the guide's own notes: two lines at most here, whole in the form
  if (kind || plType(sec, it)) out.push(`<div class="pl-l pl-lk">${plTile(sec, it, true)}<div translate="no">${esc(plType(sec, it))}</div></div>`);
  const hrs = it.always ? ['<span>Open 24 hours</span>'] : plHours(it.schedule), note = edShown(it.hours || {}), facts = [it.price, (it.setMenus || []).length, it.phone, it.url, plMarks(sec, it).length, note, edShown(it.priceNote || {})].some(x => x && String(x).trim());
  // A season and no hours: its own ("Open from 1 Jun to 30 Sept") or the one assumed from its kind ("A summer place: expected
  // open June to September", with one tap to say it is open all year), the day guests see it again while it is hidden, then
  // (with a Google id) that guests get the hours from Google's line.
  const S = !it.always && !hrs.length ? plSeasonOf(it) : null, sr = S && S.ranges[0], back = S ? plBack(it) : null;
  const sHead = !S ? '' : S.confirmed ? `Open from ${plDate(sr.from)} to ${plDate(sr.to)}` : `A ${S.kind} place: expected open ${plMonthOf(sr.from)} to ${plMonthOf(sr.to)}.`;
  const wide = (ic, html) => plLine(ic, html, ' pl-lw');   // the hours and prices take the panel's width: a row of hours and its dates on one line
  if (S) out.push(wide(I.clock, `<span class="pl-hl">${esc(sHead)}</span>${back ? say(`Shown to guests from ${plDateOf(back)}.`) : ''}${it.gid ? say('Guests see Google’s own line for the hours.') : ''}${note ? say(note, 1) : ''}${S.confirmed ? '' : `<button class="pl-more pl-ally" type="button" data-callyear="${p}">Open all year</button>`}`));
  else if (hrs.length || note) out.push(wide(I.clock, hrs.join('') + (note ? say(note, 1) : '')));
  else if ((kind || facts) && (!K || K.hours !== false)) out.push(wide(I.clock, say(it.gid ? 'No opening hours found. Guests see Google’s own line saying whether it is open.' : 'No opening hours found.')));
  const price = [it.price ? engT('perPerson', it.price) : '', ...(it.setMenus || []).filter(m => m && m.price).map(m => engT('sm_' + m.kind, m.price))].filter(Boolean), pn = edShown(it.priceNote || {});
  if (price.length || pn) out.push(wide(I.euro, (price.length ? `<span translate="no">${esc(price.join(' · '))}</span>` : '') + (pn ? say(pn, 1) : '')));
  if (it.phone) out.push(line(I.phone, `<a href="tel:${esc(String(it.phone).replace(/[^\d+]/g, ''))}" translate="no">${esc(it.phone)}</a>`));
  if (it.url) out.push(line(I.globe, `<a href="${esc(/^https?:/.test(it.url) ? it.url : 'https://' + it.url)}" target="_blank" rel="noopener" translate="no">${esc(plHost(it.url))}</a>`));
  if (typeof it.wiki === 'string' && it.wiki.trim()) { const w = it.wiki.trim(), u = plUrlOk(w); out.push(line(I.book, u ? `<a href="${esc(w)}" target="_blank" rel="noopener" translate="no">${esc(/(^|\.)wikipedia\.org$/i.test(plHost(w)) ? 'Wikipedia' : plHost(w))}</a>` : `<span translate="no">Wikipedia · ${esc(w)}</span>`)); }
  const mk = plMarks(sec, it); if (mk.length) out.push(line(I.tag, `<span class="pl-mks">${mk.map(m => `<span class="pl-mk" translate="no">${esc(plMark(m))}</span>`).join('')}</span>`, " pl-lm"));
  const open = CM.chg.has(p);
  // Its facts being looked up (job place-facts, below): one calm line in place of the lines, the form open or not. Then, at
  // the foot of the lines: where they came from, the search that did not work, or "Look for its details".
  const j = it.id ? CM.pf[it.id] : null, none = j && j.status === 'done' && !(j.result || {}).entry, failed = j && j.status === 'failed';
  const empty = none ? `<p class="pl-note">Nothing found for this place. Guests still get the map pin and the Google Maps button.</p>${String(edShown(it.name || {})).trim() ? pfWebHTML(p) : ''}`
    : failed ? '' : plWhyOn(it) ? '<p class="pl-note">Nothing else found for this place. Guests still get the map pin and the Google Maps button.</p>'   // only its line from its site, in Your comment above
    : '<p class="pl-note">Nothing found for this place yet. Guests still get the map pin and the Google Maps button.</p>';
  const foot = failed ? `<p class="pl-foot pl-note"><span>The search did not work.</span>${j.message ? ` <span>${esc(j.message)}</span>` : ''} <button class="pl-more" type="button" data-pfagain="${p}">Try again</button></p>`
    : plFrom(it) || (pfCan(it, j) ? `<p class="pl-foot"><button class="pl-more" type="button" data-pflook="${p}">Look for its details</button></p>` : '');
  const body = pfBusy(j) ? pfWaitHTML(it.id) : open ? '' : `<div class="pl-ls">${out.length ? out.join('') : empty}${foot}</div>`;
  return plPanel(p, body);
}
// Where the facts still shown came from (filled, from the worker: the build, Find more or a lookup here), one quiet line:
// "From locanda.es and an open directory, 10 Nov 2026." The place's own site is said by its name, as a link to the page
// read; Overture is "an open directory"; a kind Claude guessed from the name alone says nothing. A fact the host changed is
// theirs and left out (plMine). The sentence is put together here, in the maker's language (its template and words from
// i18n/ui.json, Intl for the list and the date), so the line is not translated again on its way (translate="no").
const PF_HAS = { kind: it => !!it.icon, phone: it => !!it.phone, url: it => !!it.url, schedule: it => !it.always && (it.schedule || []).some(r => (r.days || []).length), season: it => !it.always && !(it.schedule || []).length && !!plOwnSeason(it), price: it => !!it.price, book: it => (it.flags || []).includes('book') };   // a line from its site (description) is not said here: the hint under Your comment says where it came from (plWhy)
function plFrom(it) {
  const f = it.filled; if (!f || !f.from || typeof f.from !== 'object') return '';
  const src = new Set(Object.entries(f.from).filter(([k]) => PF_HAS[k] && PF_HAS[k](it)).map(([, v]) => v)), parts = [];
  if (src.has('site')) { const u = /^https?:\/\//.test(f.page || '') ? f.page : it.url ? (/^https?:/.test(it.url) ? it.url : 'https://' + it.url) : ''; if (u) parts.push({ t: plHost(u), u }); }
  if (src.has('overture')) parts.push({ t: tr('an open directory') });
  if (src.has('search')) parts.push({ t: tr('a web search') });
  if (!parts.length) return '';
  let k = 0;
  const list = new Intl.ListFormat(plLoc(), { type: 'conjunction' }).formatToParts(parts.map(x => x.t)).map(x => { if (x.type !== 'element') return esc(x.value); const q = parts[k++];
    return q.u ? `<a href="${esc(q.u)}" target="_blank" rel="noopener">${esc(q.t)}</a>` : esc(q.t); }).join('');
  const d = /^\d{4}-\d\d-\d\d$/.test(f.at || '') ? new Intl.DateTimeFormat(plLoc(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(f.at + 'T00:00:00Z')) : '';
  // ‹a› and ‹d› are filled here: a {gap} would make the sentence a pattern that any text starting with "From" would match.
  return `<p class="pl-src" translate="no">${esc(tr(d ? 'From ‹a›, ‹d›.' : 'From ‹a›.')).split('‹a›').join(list).split('‹d›').join(esc(d))}</p>`;
}
// A fact the host changes by hand (kind, phone, website, the hours or Open 24 hours, the price, Book ahead) is theirs: its
// source leaves filled, and filled goes with the last one. p: any path inside the place.
function plMine(p, k) {
  const m = String(p || '').match(/^files\/(?:restaurants|nightlife|todo)\/items\/\d+/); if (!m) return;
  const it = edGet(edC(), edPath(m[0])), f = it && it.filled; if (!f || !f.from || !(k in f.from)) return;
  delete f.from[k]; if (!Object.keys(f.from).length) { if (f.readAt) delete f.from; else delete it.filled; }   // readAt: when the worker last read its site (worker/reread-places.mjs), kept
}
// A place's reason when the host wrote none (places README rule 34): the line its own website gave (the build, or a lookup
// here, pfApply), marked as the builder marks Claude's words (preMark's look and sentence) with a quiet hint under the field,
// until the host types in it or empties it, in any language (edEdit: plMine 'description'). Hosts never see Claude's name.
const plWhyOn = it => !!(it && it.filled && it.filled.from && it.filled.from.description);
const plWhy = it => plWhyOn(it) ? { mark: ' <span class="frm sug pl-why">Suggested for you: please check</span>',
  after: '<p class="hint pl-why">Written from the place’s own website. Change it to your own words, or empty it.</p>' } : {};
// A place's words in the language being edited, as its comment field shows them (a plain string: one language for all).
const plHasWords = d => typeof d === 'string' ? !!d.trim() : !!String(edShown(d || {})).trim();
const plAnyWords = d => typeof d === 'string' ? !!d.trim() : !!d && typeof d === 'object' && Object.values(d).some(v => typeof v === 'string' && v.trim());
// At the top of a list of places, beside lkList: how many have no line yet in this language, one quiet line, never a "Needs
// you" and never holding back Publish. Tapped: the first one's card opens with its comment in view (data-cwhygo).
function whyList(path) {
  if (!PL_SEC[path]) return '';
  const arr = edGet(edC(), edPath(path)) || [], miss = arr.map((it, i) => [it, i]).filter(([it]) => it && !plHasWords(it.description)); if (!miss.length) return '';
  const n = miss.length, s = n === 1 ? 'One place has no line yet on why you recommend it. One sentence helps guests choose.' : `${n} places have no line yet on why you recommend them. One sentence helps guests choose.`;
  return `<p class="cm-lkl cm-why"><button class="cm-whygo" type="button" data-cwhygo="${esc(`${path}/${miss[0][1]}`)}">${esc(s)}</button></p>`;
}
// A place's own season (it.season { from, to }, MM-DD), meaningful while it has no rows of hours: the guide then says "Closed,
// Opens 1 Jun" out of season and Google's line gives the hours. The first row of hours added takes it (from/to on the row)
// and it goes; the last row removed gives it back when every row removed carried that same season (plSeasonBack).
const plOwnSeason = it => it && it.season && it.season.from && it.season.to ? it.season : null;
// The guide's own rule for a place's season, pasted from engine/src/season.js: its hours' seasons, its own, or the one assumed
// from its kind (kinds.json "season") or its tag "summer"; out of it and opening in more than 30 days, it is hidden from guests.
const PL_SK = seasonKinds(ENG_KINDS);
const plSeasonOf = it => seasonOf(it, PL_SK);
const plBack = it => backOn(it, PL_SK, new Date());   // the day a place hidden today comes back for guests, or null
const plMonthOf = md => new Intl.DateTimeFormat(plLoc(), { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, +String(md).slice(0, 2) - 1, 1)));
const plDateOf = d => new Intl.DateTimeFormat(plLoc(), { day: 'numeric', month: 'short' }).format(d).replace(/ /g, '\u00a0');   // "2 May" never split over two lines
// The row's quiet note while a place is hidden from guests: "Hidden from guests until 2 May: closed for the season".
const plHidNote = it => { const b = plBack(it); return b ? `Hidden from guests until ${plDateOf(b)}: closed for the season` : ''; };
/* --- "Is it still open?" (12 Nov 2026): the monthly check (worker/check-guides.mjs, lookOf) leaves a note of ours on a place
   of the host's lists or a market whose own website no longer answers, or that our open directory no longer lists: look:
   { at, why: ['site'] and/or ['directory'], ok? }. It never changes what guests see, so nothing here does either: the host
   looks with their own eyes (Google Maps, a new tab) and says "It is still open" (ok: today; the check keeps it while the
   reasons stay those the host saw), or removes the place with the card's own delete. Until then the row says so in one
   quiet line and the step is under "Needs you" (CM_NEEDS), without stopping Publish. A new place or a copy never takes the
   note (edNewItem, cmFindPut, the Home tile copy in cmPin); look is ours, never a field (C_SKIP), never translated. --- */
const lkOpen = it => !!(it && it.look && typeof it.look === 'object' && Array.isArray(it.look.why) && it.look.why.length && !it.look.ok);
const lkWhy = it => { const w = it.look.why; return w.includes('site') && w.includes('directory') ? 'both' : w.includes('site') ? 'site' : 'directory'; };
const LK_ROW = { site: 'Is it still open? Its website no longer answers.', directory: 'Is it still open? Our open directory no longer lists it.', both: 'Is it still open? Its website no longer answers and our open directory dropped it.' };
const LK_SAY = { site: 'Its website has not answered since {x}.', directory: 'Our open directory has not listed it since {x}.', both: 'Since {x}, its website has not answered and our open directory has not listed it.' };
const lkNote = it => lkOpen(it) ? LK_ROW[lkWhy(it)] : '';
const lkRow = it => lkOpen(it) ? { t: lkNote(it), c: 'pl-lkn' } : '';   // the row's line: gone while the card is open, its block says it all
// The day it was first seen, in the maker's language ("1 Dec"; with its year when not this one), never split over two lines.
const lkDate = at => { const d = new Date(String(at || '') + 'T00:00:00Z'); if (isNaN(d)) return '';
  return new Intl.DateTimeFormat(plLoc(), { day: 'numeric', month: 'short', ...(d.getUTCFullYear() !== new Date().getUTCFullYear() ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(d).replace(/ /g, '\u00a0'); };
// Where the host looks: Google Maps by the place's Google id, else its own map link, else a search by its name and town.
const lkMap = it => { const n = String(edShown(it.name || {})).trim(), own = [it.gmaps, it.map].find(u => typeof u === 'string' && /^https?:\/\//.test(u));
  return it.gid ? gmLink(n, it.gid) : own || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([n, typeof it.town === 'string' ? it.town : ''].filter(Boolean).join(' '))}`; };
// At the top of a step, so the host finds them in a long list: "2 places to look at: Casinet and Quijote Beach", each name
// opening its card and scrolling it into view (data-clookgo). Gone once each is answered. The names are the guide's, the
// list's words the maker's (Intl), so that part is not translated again on its way.
function lkList(path, what) {
  const hits = (edGet(edC(), edPath(path)) || []).map((it, i) => [it, i]).filter(([it]) => lkOpen(it)); if (!hits.length) return '';
  const mk = what === 'market', n = hits.length, head = n === 1 ? (mk ? 'One market to look at:' : 'One place to look at:') : `${n} ${mk ? 'markets' : 'places'} to look at:`;
  let k = 0;
  const list = new Intl.ListFormat(plLoc(), { type: 'conjunction' }).formatToParts(hits.map(([it]) => String(cName(it)))).map(x => { if (x.type !== 'element') return esc(x.value); const [, i] = hits[k++];
    return `<button class="cm-lkgo" type="button" data-clookgo="${esc(`${path}/${i}`)}">${esc(x.value)}</button>`; }).join('');
  return `<p class="cm-lkl"><b>${esc(head)}</b> <span translate="no">${list}</span></p>`;
}
// At the top of the card: the question, the reason with its day, the map, and the two answers (one surface, the panel's family).
function lkHTML(p, it) {
  if (!lkOpen(it)) return '';
  const k = lkWhy(it), d = lkDate(it.look.at);
  return `<section class="cm-found pl-look" aria-label="Is it still open?"><b class="pl-h">Is it still open?</b>
    <p class="pl-lks">${esc(d ? LK_SAY[k].split('{x}').join(d) : LK_ROW[k].replace(/^Is it still open\? /, ''))} <a href="${esc(lkMap(it))}" target="_blank" rel="noopener">Look at it on Google Maps</a></p>
    <div class="pl-lka"><button class="btn small primary" type="button" data-clookok="${esc(p)}">It is still open</button><button class="btn small" type="button" data-cdel="${esc(p)}">Remove it from my guide</button></div></section>`;
}
const plRowsSeason = rows => { const k = [...new Set((rows || []).map(r => r && r.from && r.to ? r.from + '|' + r.to : ''))]; return k.length === 1 && k[0] ? k[0] : ''; };
function plSeasonBack(it, gone, left = (it.schedule || []).length) { const k = plRowsSeason(gone); if (k && !left && !plOwnSeason(it)) { const [from, to] = k.split('|'); it.season = { from, to }; } }
// "Open all year" (the tag allyear, the research's own word and a guest's "All year" mark): never hidden by an assumed season.
function plAllYear(it, on) { const tg = (it.tags || []).filter(x => x !== 'allyear' && !(on && x === 'summer')); if (on) tg.push('allyear'); it.tags = tg; }
const PL_GONE = new Map();   // a place (its id) -> the rows of hours removed one by one in this visit, until the last goes
// "Only part of the year" on a row of opening hours: two dates on one line, each a day and a month (from and to, MM-DD).
// weeks (markets): "Which weeks" on the same line, in the values engine/src/weeks.js understands and names (week_of_month
// 1 to 4, and -1 for the last one of the month; any other value a market already has is kept and offered as it is).
function plSeason(rp, r, weeks = false) {
  const on = !!(r.from || r.to), sel = (end, md) => { const [m, d] = String(md || '').split('-').map(Number);
    return `<select data-cseas="${rp}" data-end="${end}" data-part="d" aria-label="Day">${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}"${i + 1 === d ? ' selected' : ''}>${i + 1}</option>`).join('')}</select><select data-cseas="${rp}" data-end="${end}" data-part="m" aria-label="Month" translate="no">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}"${i + 1 === m ? ' selected' : ''}>${esc(plMonth(i + 1))}</option>`).join('')}</select>`; };
  const chip = `<button class="chip" type="button" data-cseason="${rp}" aria-pressed="${on}"><span>Only part of the year</span></button>`;
  return `<div class="pl-part">${weeks ? `<div class="pl-when">${chip}${plWeeks(rp, r)}</div>` : chip}${on ? `<div class="pl-season"><span>Between</span>${sel('from', r.from)}<span>and</span>${sel('to', r.to)}</div>` : ''}</div>`;
}
const PL_WEEKS = [[0, 'Every week'], [1, '1st week of the month'], [2, '2nd week of the month'], [3, '3rd week of the month'], [4, '4th week of the month'], [-1, 'Last week of the month']];
function plWeeks(rp, r) {
  const n = +r.week_of_month || 0, o = PL_WEEKS.some(x => x[0] === n) ? PL_WEEKS : [...PL_WEEKS, [n, `Week ${n} of the month`]];
  return `<select class="pl-wk" data-cweek="${rp}" aria-label="Which weeks">${o.map(([v, l]) => `<option value="${v || ''}"${v === n ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
}
// The grid of kinds, behind a kind's "Change" (places, markets, events): groups of tiles, each with a heading or none.
// A tile: { k, tile, name, on, no, kw } (no: the name is already in the maker's language, never translated on its way).
// More than 12 tiles (events, attractions; not eating places or markets): a search field above them (Yohann, 11 Nov 2026).
// kw: the words a tile is found by, folded (kFold): its name in every language we have for it, and for events other words
// (EV_WORDS). Typing hides what does not match, and a heading with nothing left, without redrawing (kFilter): the field
// keeps its focus and the grid its width. The words typed live in CM.kq while the grid is open, so a redraw keeps them.
const kFold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const kHit = (kw, q) => !q || (' ' + kw).includes(' ' + q);   // at the start of a word: "con" finds concert, not "icon"
function kGrid(p, groups) {
  const gs = groups.filter(g => g.tiles.length), find = gs.reduce((n, g) => n + g.tiles.length, 0) > 12, q = find ? kFold(CM.kq.get(p)) : '';
  const hit = x => !find || kHit(x.kw, q), any = gs.some(g => g.tiles.some(hit));
  const tile = x => `<button class="pl-k" type="button" data-ckind="${p}" data-k="${x.k}" aria-pressed="${x.on}"${find ? ` data-kw="${esc(x.kw)}"` : ''}${hit(x) ? '' : ' hidden'}>${x.tile}<span${x.no ? ' translate="no"' : ''}>${esc(x.name)}</span></button>`;
  const field = find ? `<input type="text" class="pl-kq" id="${cmId(p + '/kq')}" data-ckq="${p}" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Search a kind" aria-label="Search a kind" value="${esc(CM.kq.get(p) || '')}"><p class="pl-note pl-knone" aria-live="polite"${any ? ' hidden' : ''}>No kind matches. Try another word.</p>` : '';
  return `<div class="pl-kinds-w" role="group" aria-label="Kind">${field}${gs.map(g => { const h = g.tiles.some(hit) ? '' : ' hidden';
    return `${g.head ? `<p class="pl-kg" translate="no"${h}>${esc(g.head)}</p>` : ''}<div class="pl-kinds"${h}>${g.tiles.map(tile).join('')}</div>`; }).join('')}</div>`;
}
function kFilter(t) {
  const p = t.dataset.ckq, w = t.closest('.pl-kinds-w'), q = kFold(t.value); if (!w) return;
  if (t.value.trim()) CM.kq.set(p, t.value); else CM.kq.delete(p);
  let n = 0;
  w.querySelectorAll('.pl-kinds').forEach(g => { let m = 0;
    g.querySelectorAll('.pl-k').forEach(b => { const on = kHit(b.dataset.kw || '', q); b.hidden = !on; m += on; });
    g.hidden = !m; const h = g.previousElementSibling; if (h && h.classList.contains('pl-kg')) h.hidden = !m; n += m; });
  const none = w.querySelector('.pl-knone'); if (none) none.hidden = n > 0;
}
// The grid closed (picked, Change again, the place deleted): its search goes with it.
const kClose = p => { CM.kpick.delete(p); CM.kq.delete(p); };
// "Kind <tile> <name> Change", and the grid under it while it is open.
const kRow = (p, tile, name, grid) => `<div class="f full"><div class="pl-kindrow"><span class="lab">Kind</span>${tile}${name}<button class="pl-link" type="button" data-ckinds="${p}" aria-expanded="${CM.kpick.has(p)}">Change</button></div>${CM.kpick.has(p) ? grid() : ''}</div>`;
function plKinds(p, sec, it) {
  const tile = ([k, x]) => ({ k, tile: plTile(sec, { icon: k, group: x.group }), name: x.name[UIL] || x.name.en, on: it.icon === k, no: true, kw: kFold(Object.values(x.name).join(' ')) });
  const all = Object.entries(ENG_KINDS[sec]);
  return kGrid(p, sec === 'eat' ? [{ tiles: all.map(tile) }] : Object.keys(ENG_GROUPS.groups).map(g => ({ head: engT('g_' + g), tiles: all.filter(([, x]) => x.group === g).map(tile) })));
}
function plForm(p, sec, it, rest, where) {
  const sm = it.setMenus || [], [pf, pt] = String(it.price || '').split('-').map(x => x.trim());
  const smOpt = (k, cur) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(ENG_T.en['ff_' + k] ? engT('ff_' + k) : engT('sm_' + k).replace(/\s*(€\s*\{p\}|\{p\}\s*€)\s*/g, ' ').trim())}</option>`;
  const hasOwn = k => k in it || CM.plOpen.has(`${p}/${k}`), more = PL_MORE.filter(([k]) => !hasOwn(k));   // plOpen: a "+" just pressed, the field ready before anything is typed
  return `<div class="pl-form grid">
    ${kRow(p, plTile(sec, it, true), `<span class="pl-kn" translate="no">${esc(plKindName(sec, it.icon, UIL))}</span>`, () => plKinds(p, sec, it))}
    ${cf('Line under the name', `${p}/type`, it.type, { i18n: true, long: false })}
    <div class="f full"><span class="lab">Marks</span><div class="chips pl-marks">${PL_MARKS[sec].map(m => { const [t, k] = m, on = (t === 't' ? it.tags || [] : it.flags || []).includes(k); return `<button class="chip" type="button" ${t === 't' ? `data-ctag="${p}" data-m="${k}"` : `data-cflag="${p}" data-f="${k}"`} aria-pressed="${on}"><span translate="no">${esc(plMark(m))}</span></button>`; }).join('')}</div></div>
    <div class="f full"><span class="lab">Price per person</span><div class="pl-price"><span>From</span><input type="number" step="any" min="0" inputmode="decimal" id="${cmId(p + '/pf')}" data-cprice="${p}" data-end="from" aria-label="From" value="${esc(pf || '')}"><span>to</span><input type="number" step="any" min="0" inputmode="decimal" id="${cmId(p + '/pt')}" data-cprice="${p}" data-end="to" aria-label="to" value="${esc(pt || '')}"><span>€</span></div></div>
    ${hasOwn('priceNote') ? cf('About the price', `${p}/priceNote`, it.priceNote, { i18n: true, long: true, rows: 2, attrs: ' data-i18nfill data-plopt' }) : ''}
    ${sec === 'eat' ? `<div class="f full"><span class="lab">Set menus</span>${sm.map((m, k) => `<div class="pl-sm"><select id="${cmId(`${p}/setMenus/${k}/kind`)}" data-p="${p}/setMenus/${k}/kind" data-t="str" aria-label="Set menus" translate="no">${[...new Set(['menuDia', 'tasting', m.kind])].filter(Boolean).map(x => smOpt(x, m.kind)).join('')}</select><input type="text" inputmode="decimal" id="${cmId(`${p}/setMenus/${k}/price`)}" data-p="${p}/setMenus/${k}/price" data-t="str" aria-label="Price (€)" placeholder="12-15" value="${esc(m.price || '')}"><button class="cm-x" type="button" data-csmdel="${p}/setMenus/${k}" aria-label="Remove this set menu">×</button></div>`).join('')}<button class="btn small pl-add" type="button" data-csmadd="${p}">+ Add a set menu</button></div>` : ''}
    ${cf('Phone', `${p}/phone`, it.phone, { type: 'tel', half: true })}${cf('Official website', `${p}/url`, it.url, { type: 'url', half: true })}
    <div class="full">${cSwitch(`data-calways="${p}"`, 'Open 24 hours', !!it.always)}</div>
    ${it.always ? '' : cSchedule(`${p}/schedule`, it.schedule, true, false, plSeason(`${p}/season`, plOwnSeason(it) || (plSeasonOf(it) || { ranges: [{}] }).ranges[0]))}
    ${hasOwn('hours') ? cf('Opening hours, in words', `${p}/hours`, it.hours, { i18n: true, long: true, rows: 2, attrs: ' data-i18nfill data-plopt' }) : ''}
    ${hasOwn('wiki') ? plWikiField(p, it) : ''}
    ${more.length ? `<div class="f full"><span class="lab">Add</span><div class="qf-more">${more.map(([k, n]) => `<button class="btn small" type="button" data-pladd="${p}" data-k="${k}"><span aria-hidden="true">+ </span>${esc(n)}</button>`).join('')}</div></div>` : ''}
    <div class="full">${cSwitch(`data-cflag="${p}" data-f="check"`, 'Check before going', (it.flags || []).includes('check'), 'Tells guests to check the hours or the dates before they go.')}</div>
    <div class="f full pl-sub"><span class="lab">Where it is</span></div>
    ${['town', 'place', 'address', 'comarca'].filter(k => hasOwn(k) && (edIs18(it[k]) || typeof it[k] === 'string')).map(k => cf(cLabel(k), `${p}/${k}`, it[k], { ...cOpt(it, k), half: true })).join('')}
    ${where}${rest.map(k => cf(cLabel(k), `${p}/${k}`, it[k], cOpt(it, k))).join('')}</div>`;
}
function cPlace(base, it, i) {
  const p = `${base}/${i}`, sec = PL_SEC[base], ord = k => { const n = C_ORDER.indexOf(k); return n < 0 ? 99 : n; };
  const rest = Object.keys(it).filter(k => !C_SKIP.has(k) && !PL_DONE.has(k) && !k.startsWith('_') && (edIs18(it[k]) || (C_STR.includes(k) && typeof it[k] === 'string'))).sort((a, b) => ord(a) - ord(b));
  const ty = plType(sec, it), town = typeof it.town === 'string' ? it.town : '';   // a line that already names the town does not get it twice
  const meta = [ty, town && !ty.toLowerCase().includes(town.toLowerCase()) ? town : '', cKm(it).replace(' ', '\u00a0'), (it.flags || []).includes('check') ? 'check before going' : '', it.auto ? 'added automatically' : ''].filter(Boolean).join(' · ');
  const { find, pin, first } = cWhere(p, it), nameless = !String(edShown(it.name || {})).trim() && !!it.gid;   // found on Google, no name yet: asked for
  return cCard(p, nameless ? 'No name yet' : cName(it), meta, `${lkHTML(p, it)}<div class="grid">${first ? find : ''}${cf('Name', `${p}/name`, it.name, { i18n: true, ...(nameless ? { ph: 'Now type its name' } : {}) })}${cf('Your comment', `${p}/description`, it.description, { long: true, i18n: true, ...plWhy(it) })}</div>
    ${cSwitch(`data-cfav="${p}"`, 'Our favourite', !!it.topPick, 'Guests see it marked Unmissable. Keep it for two or three places.')}
    ${plFound(p, sec, it)}${CM.chg.has(p) ? plForm(p, sec, it, rest, (first ? '' : find) + pin) : ''}
    ${base === 'files/restaurants/items' ? cPin(p, it) : ''}<div><button class="btn small danger" type="button" data-cdel="${p}">Delete this place</button></div>`, null, plTile(sec, it), [lkRow(it), plHidNote(it)]);
}
// A kind picked: its icon; its name as the line under the name unless the host wrote their own; for Attractions its quick
// filter (and tone) and "Great for kids" when the kind is for kids (taken off again only if the host did not set it here).
function plPick(p, k) {
  const it = edGet(edC(), edPath(p)), sec = plSec(p), was = plKind(sec, it && it.icon), nk = plKind(sec, k); if (!it || !nk) return;
  const ty = it.type, own = edIs18(ty) ? Object.entries(ty) : typeof ty === 'string' ? [['en', ty]] : [];
  if (own.every(([, s]) => !String(s || '').trim()) || (was && own.every(([l, s]) => !s || s === (was.name[l] || was.name.en)))) it.type = Object.fromEntries(edLangs().map(l => [l, nk.name[l] || nk.name.en]));
  it.icon = k;
  if (sec === 'todo') {
    it.group = nk.group; if ('tone' in it && ENG_GROUPS.groups[nk.group]) it.tone = ENG_GROUPS.groups[nk.group];
    const tg = [...(it.tags || [])];
    if (nk.kids && !tg.includes('kidsfun')) tg.push('kidsfun');
    else if (!nk.kids && was && was.kids && !CM.kidsHand.has(p)) { const j = tg.indexOf('kidsfun'); if (j >= 0) tg.splice(j, 1); }
    it.tags = tg;
  }
  kClose(p);
}
// Price per person from two numbers: "20-25", "20" when only one is given, none when both are empty.
function plPrice(t) {
  const it = edGet(edC(), edPath(t.dataset.cprice)), box = t.closest('.pl-price'), v = e => (box.querySelector(`[data-end="${e}"]`).value || '').trim(), a = v('from'), b = v('to');
  const s = a && b ? (a === b ? a : `${a}-${b}`) : a || b; if (s) it.price = s; else delete it.price;
  plMine(t.dataset.cprice, 'price'); cmQueue();
}
function plSeasonSet(t) {
  let r = edGet(edC(), edPath(t.dataset.cseas)); const end = t.dataset.end;
  // A place's assumed season (no season of its own yet): a date changed makes it the place's own, from the assumed dates.
  if (!r && /\/season$/.test(t.dataset.cseas)) { const it = edGet(edC(), edPath(t.dataset.cseas).slice(0, -1)), S = it && plSeasonOf(it); if (S) r = it.season = { ...S.ranges[0] }; }
  if (!r) return;
  const md = String(r[end] || (end === 'from' ? '06-01' : '09-30')).split('-').map(Number);
  md[t.dataset.part === 'm' ? 0 : 1] = +t.value;
  md[1] = Math.min(md[1], [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][md[0] - 1]);
  r[end] = md.map(x => String(x).padStart(2, '0')).join('-');
  plMine(t.dataset.cseas, /\/season$/.test(t.dataset.cseas) ? 'season' : 'schedule'); cmQueue(); render();
}
/* --- A market (Yohann, 11 Nov 2026): the place card's shape. The row starts with the kind's tile (the guide's icon, engine
   CAT_ICON, pasted by build.py as ENG_CAT; one colour for every market: the engine colours markets by kind, so none of its
   colours is "the markets'"), the host's words first (Name, Description), then "Filled in for you" and the form behind
   Change: the kind, what it sells, the hours with their season and week of the month, the marks, where it is. --- */
const MK_PATH = 'files/markets/markets', MK_COL = 'var(--pine)';
// What a market sells (tags, the guide's words t_<tag>): food first, then goods, then old things. A tag not in the list stays.
const MK_TAGS = ['fruitveg', 'meat', 'fish', 'cheese', 'deli', 'food', 'tapas', 'clothes', 'shoes', 'home', 'plants', 'toys', 'crafts', 'secondhand', 'antiques', 'books'];
// The engine's warnings a market can carry (engine/src/flags.json, words f_<flag>), said in the panel; holidays and check are switches.
const MK_FLAGS = ['holidays', 'check', 'octmay', 'older', 'closest', 'tiny'];
I.alert = svg('<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.3" r=".6" fill="currentColor"/>');
const mkTile = (cat, small) => kTile(ENG_CAT[cat], MK_COL, small);
const mkKind = cat => ENG_CAT[cat] ? engT('cat_' + cat) : String(cat || '');
function mkFound(p, it) {
  const out = [], n = +it.stalls_approx, st = n > 0 ? engT('stalls').split('{n}').join(n) : '';
  if (it.category) out.push(`<div class="pl-l pl-lk">${mkTile(it.category, true)}<div translate="no">${esc(mkKind(it.category))}${st ? `<span class="pl-qty"> · <span class="pl-nw">${esc(st)}</span></span>` : ''}</div></div>`);
  const hrs = plHours(it.schedule), when = edShown(it.occasional_when || {}).trim();
  out.push(plLine(I.clock, hrs.length ? hrs.join('') + (when ? `<p class="pl-note pl-clip" translate="no">${esc(when)}</p>` : '') : when ? `<span class="pl-hl" translate="no">${esc(when)}</span>` : '<p class="pl-note">No days or hours yet.</p>', ' pl-lw'));
  const chips = ks => `<span class="pl-mks">${ks.map(x => `<span class="pl-mk" translate="no">${esc(x)}</span>`).join('')}</span>`;
  const tg = (it.tags || []).filter(t => MK_TAGS.includes(t)), fl = MK_FLAGS.filter(f => (it.flags || []).includes(f));
  if (tg.length) out.push(plLine(I.bag, chips(tg.map(t => engT('t_' + t))), ' pl-lm'));
  if (fl.length) out.push(plLine(I.alert, chips(fl.map(f => engT('f_' + f))), ' pl-lm'));
  return plPanel(p, CM.chg.has(p) ? '' : `<div class="pl-ls">${out.join('')}</div>`);
}
function mkForm(p, it, where) {
  const on = (k, f) => (it[k] || []).includes(f);
  return `<div class="pl-form grid">
    ${kRow(p, mkTile(it.category, true), `<span class="pl-kn" translate="no">${esc(mkKind(it.category))}</span>`, () => kGrid(p, [{ tiles: Object.keys(ENG_CAT).map(k => ({ k, tile: mkTile(k), name: mkKind(k), on: it.category === k, no: true })) }]))}
    <div class="f full"><span class="lab">What it sells</span><div class="chips pl-marks pl-sells">${MK_TAGS.map(k => `<button class="chip" type="button" data-ctag="${p}" data-m="${k}" aria-pressed="${on('tags', k)}"><span translate="no">${esc(engT('t_' + k))}</span></button>`).join('')}</div></div>
    ${cSchedule(`${p}/schedule`, it.schedule, true, true)}
    ${'occasional_when' in it ? cf('When it runs', `${p}/occasional_when`, it.occasional_when, { long: true, rows: 2 }) : ''}
    <div class="full pl-sws">${cSwitch(`data-cflag="${p}" data-f="holidays"`, 'Not held on public holidays', on('flags', 'holidays'))}${cSwitch(`data-cflag="${p}" data-f="check"`, 'Check before going', on('flags', 'check'), 'Tells guests to check the hours or the dates before they go.')}</div>
    ${cf('Stalls (about)', `${p}/stalls_approx`, it.stalls_approx || null, { type: 'number', half: true })}
    <div class="f full pl-sub"><span class="lab">Where it is</span></div>
    ${where}</div>`;
}
function cMarket(base, it, i) {
  const p = `${base}/${i}`, ord = k => { const n = C_ORDER.indexOf(k); return n < 0 ? 99 : n; }, WH = ['town', 'place', 'venue', 'address', 'comarca'], LK = ['gmaps', 'map'];
  const shown = k => !C_SKIP.has(k) && !k.startsWith('_') && (edIs18(it[k]) || (C_STR.includes(k) && typeof it[k] === 'string'));
  const rest = Object.keys(it).filter(k => shown(k) && !['name', 'description', 'occasional_when', ...WH, ...LK].includes(k)).sort((a, b) => ord(a) - ord(b));
  const meta = [typeof it.town === 'string' ? it.town : '', cKm(it).replace(' ', '\u00a0'), (it.flags || []).includes('check') ? 'check before going' : '', it.auto ? 'added automatically' : ''].filter(Boolean).join(' · ');   // "27 km" never split
  const { find, pin, first } = cWhere(p, it), field = (k, o = {}) => cf(cLabel(k), `${p}/${k}`, it[k], { ...cOpt(it, k), ...o });
  const where = WH.filter(shown).map(k => field(k, { half: true })).join('') + LK.filter(shown).map(k => field(k)).join('') + (first ? '' : find) + pin + rest.map(k => field(k)).join('');
  return cCard(p, cName(it), meta, `${lkHTML(p, it)}<div class="grid">${first ? find : ''}${cf('Name', `${p}/name`, it.name, { i18n: true, long: cOpt(it, 'name').long, rows: 2 })}${cf('Description', `${p}/description`, it.description, { long: true, i18n: true })}</div>
    ${mkFound(p, it)}${CM.chg.has(p) ? mkForm(p, it, where) : ''}
    <div><button class="btn small danger" type="button" data-cdel="${p}">Delete this market</button></div>`, null, mkTile(it.category), lkRow(it));
}
// A kind picked for a market: its category, also one of the file's (the Markets page filters by them, as in edNewItem).
function mkPick(p, k) {
  const it = edGet(edC(), edPath(p)); if (!it || !ENG_CAT[k]) return;
  it.category = k; const fl = edGet(edC(), edPath(p).slice(0, -2));
  if (fl) { fl.categories = fl.categories || []; if (!fl.categories.includes(k)) fl.categories.push(k); }
  kClose(p);
}
/* --- An event's kind (type): its tile in the row and one line under its name, with the grid of the eighteen kinds behind Change.
   Icons and colours are the guide's (engine modules/events/kinds.js EVENT_ICON, EVENT_TONE, pasted as ENG_EV_ICON, ENG_EV_TONE); the
   engine has no names for them, so these are the maker's (i18n/ui.json). --- */
// In the order hosts most often need them (Yohann, 11 Nov 2026); what belongs to one region (human towers: Catalonia) comes last.
// Eight more kinds the same day: sports to flowers. The keys are the guide's (engine section.js) and the worker's research.
const EV_KINDS = [['festa', 'Local festival'], ['music', 'Music'], ['food', 'Food and wine'], ['fair', 'Fair'], ['tradition', 'Tradition'], ['sports', 'Sports'], ['theatre', 'Theatre and dance'], ['art', 'Art and exhibitions'], ['kids', 'For kids'], ['parade', 'Parade'], ['carnival', 'Carnival'], ['christmas', 'Christmas'], ['religious', 'Religious celebration'], ['fireworks', 'Fireworks'], ['flowers', 'Flowers and gardens'], ['historical', 'History'], ['film', 'Film'], ['castells', 'Human towers']];
// Other words a host may type in the grid's search to find a kind, in the maker's four languages: the words a host of that
// language would use, not translations of each other. Its names (EV_KINDS and their translations in ui.json) count too.
const EV_WORDS = {
  festa: { en: 'town festival, feast, party, fiesta, festivities, patron saint festival', ca: 'festa major, festes, festa, revetlla, ball de festa major', es: 'fiesta, fiestas, fiestas patronales, verbena, fiesta mayor', fr: 'fête, fête du village, fête patronale, festivités, bal' },
  music: { en: 'concert, festival, band, orchestra, jazz, choir, gig, live music, opera', ca: 'concert, festival, banda, orquestra, jazz, coral, cobla, havaneres', es: 'concierto, festival, banda, orquesta, jazz, coro, flamenco, habaneras', fr: 'concert, festival, groupe, orchestre, jazz, chorale, opéra' },
  food: { en: 'wine, harvest, tasting, gastronomy, grape harvest, cava, olive oil, calçotada', ca: 'vi, verema, tast, gastronomia, cava, oli, calçotada, vermut', es: 'vino, vendimia, degustación, cata, gastronomía, cava, aceite, calçotada, tapas', fr: 'vin, vendanges, dégustation, gastronomie, cava, huile d’olive, terroir' },
  fair: { en: 'market, crafts, trade fair, craft fair', ca: 'mercat, artesania, fira, mostra', es: 'mercado, mercadillo, artesanía, feria, muestra', fr: 'marché, artisanat, foire, salon, brocante' },
  tradition: { en: 'folklore, dances, giants, sardana, folk', ca: 'folklore, gegants, capgrossos, sardanes, ball de bastons, cultura popular', es: 'folclore, bailes, gigantes, cabezudos, sardanas, cultura popular', fr: 'folklore, danses, géants, sardane, traditions populaires' },
  sports: { en: 'race, run, marathon, cycling, football, regatta, match, triathlon, tournament', ca: 'cursa, marató, ciclisme, futbol, regata, partit, torneig, bicicleta', es: 'carrera, maratón, ciclismo, fútbol, regata, partido, torneo, bici', fr: 'course, marathon, cyclisme, football, régate, match, tournoi, vélo' },
  theatre: { en: 'dance, play, show, circus, ballet, comedy', ca: 'teatre, dansa, obra, espectacle, circ, ballet', es: 'teatro, danza, obra, espectáculo, circo, ballet', fr: 'théâtre, danse, pièce, spectacle, cirque, ballet' },
  art: { en: 'exhibition, museum, gallery, photography, painting, sculpture', ca: 'exposició, museu, galeria, fotografia, pintura, escultura', es: 'exposición, museo, galería, fotografía, pintura, escultura', fr: 'exposition, musée, galerie, photographie, peinture, sculpture, vernissage' },
  kids: { en: 'family, children, puppets, games', ca: 'família, nens, infants, canalla, titelles, jocs', es: 'familia, niños, infantil, títeres, marionetas, juegos', fr: 'famille, enfants, marionnettes, jeux, jeune public' },
  christmas: { en: 'Three Kings, nativity, crib, New Year, Santa', ca: 'Nadal, Reis, cavalcada de Reis, pessebre, pessebre vivent, Cap d’Any, tió', es: 'Navidad, Reyes, cabalgata de Reyes, belén, belén viviente, Nochevieja, Año Nuevo', fr: 'Noël, Rois mages, crèche, crèche vivante, Nouvel An, réveillon' },
  religious: { en: 'procession, pilgrimage, Easter, Holy Week, patron saint, mass', ca: 'processó, romeria, aplec, Setmana Santa, Pasqua, patró, missa', es: 'procesión, romería, Semana Santa, Pascua, patrón, patrona, misa, Virgen', fr: 'procession, pèlerinage, Pâques, Semaine sainte, saint patron, pardon, messe' },
  fireworks: { en: 'fire run, bonfire, correfoc, fire, pyrotechnics', ca: 'focs, correfoc, foguera, revetlla de Sant Joan, piromusical', es: 'fuegos, correfoc, hoguera, pirotecnia, mascletà, San Juan', fr: 'feu d’artifice, feux, correfoc, feu de la Saint-Jean, pyrotechnie' },
  flowers: { en: 'garden, blossom, flower show, spring, roses', ca: 'jardí, flors, floració, primavera, roses, temps de flors', es: 'jardín, flores, floración, primavera, rosas', fr: 'jardin, fleurs, floraison, printemps, roses' },
  historical: { en: 'medieval, Roman, re-enactment, history, heritage', ca: 'medieval, romà, recreació, història, patrimoni', es: 'medieval, romano, recreación, historia, patrimonio', fr: 'médiéval, romain, reconstitution, histoire, patrimoine' },
  film: { en: 'cinema, open-air cinema, movie, screening, film festival', ca: 'cinema, cinema a la fresca, pel·lícula, projecció', es: 'cine, cine de verano, cine al aire libre, película, proyección', fr: 'cinéma, cinéma en plein air, séance, projection' },
  parade: { en: 'cavalcade, floats, march', ca: 'cercavila, cavalcada, carrosses, desfilada, rua', es: 'cabalgata, carrozas, desfile, pasacalles', fr: 'cavalcade, chars, défilé, corso' },
  carnival: { en: 'masks, costumes, fancy dress, Mardi Gras', ca: 'carnestoltes, disfresses, màscares, rua', es: 'carnaval, disfraces, máscaras, comparsas', fr: 'carnaval, déguisements, masques, Mardi gras' },
  castells: { en: 'castellers, towers, human tower', ca: 'castellers, colla, diada castellera, pilars', es: 'castellers, torres humanas, castillos humanos', fr: 'castellers, tours humaines, pyramides humaines' }
};
const evKw = (k, n) => kFold([n, ...['ca', 'es', 'fr'].map(l => (UI_T[n] || {})[l] || ''), ...Object.values(EV_WORDS[k] || {})].join(' '));
const EV_HEX = { ...PL_TONE, taxi: '#F5C400' };
function evColour(ty) {
  const v = ENG_EV_TONE[ty] || '', m = v.match(/^var\(--tone-(\w+)\)$/), bg = m ? EV_HEX[m[1]] : v === 'var(--ink)' ? '#121212' : 'var(--pine)';
  const rgb = /^#[0-9a-f]{6}$/i.test(bg) ? [1, 3, 5].map(i => parseInt(bg.slice(i, i + 2), 16)) : null;
  return { bg, ink: !!rgb && edContrast([255, 255, 255], rgb) < 3 };   // the fair's yellow: a dark icon, as the guide does on its taxi
}
const evTile = (ty, small) => { const c = evColour(ty); return kTile(typeof ty === 'string' && ENG_EV_ICON[ty], c.bg, small, c.ink); };
function evKind(p, it) {
  const ty = typeof it.type === 'string' ? it.type : '', nm = (EV_KINDS.find(x => x[0] === ty) || [])[1];
  return kRow(p, evTile(ty, true), `<span class="pl-kn"${nm ? '' : ' translate="no"'}>${esc(nm || ty)}</span>`, () => kGrid(p, [{ tiles: EV_KINDS.map(([k, n]) => ({ k, tile: evTile(k), name: n, on: ty === k, kw: evKw(k, n) })) }]));
}
function evPick(p, k) { const it = edGet(edC(), edPath(p)); if (!it || !EV_KINDS.some(x => x[0] === k)) return; it.type = k; kClose(p); }
const kPick = p => p.startsWith(MK_PATH + '/') ? mkPick : p.startsWith(EV_PATH + '/') ? evPick : plPick;
// A place pinned to the home page becomes a card there (one tap, its own page), a copy of the place that the host can
// reword in Home page: "from" remembers which place it came from. From Eat and drink, or from Home page's "Add to your
// home page" (board.js) for Things to do and Nightlife too, each with its list's icon (engine highlights/icons.js).
const cPinned = it => ((((edC().files || {}).quick || {}).items) || []).some(q => q.from && q.from === it.id);
function cPin(p, it) {
  return cSwitch(`data-cpin="${p}"`, 'Show on the home page', cPinned(it), 'A card on the home page, one tap away, like the bar next door. You can move it and change its words in Home page.');
}
const PIN_AS = { 'files/restaurants/items': ['food', 'food'], 'files/todo/items': ['todo', 'todo'], 'files/nightlife/items': ['night', 'nightlife'] };
function cmPin(p) {
  const it = edGet(edC(), edPath(p)); if (!it) return;
  const [pre, icon] = PIN_AS[p.replace(/\/\d+$/, '')] || PIN_AS['files/restaurants/items'];
  const f = edF(), q = f.quick = f.quick || { items: [] }; q.items = q.items || [];
  const i = q.items.findIndex(x => x.from === it.id);
  if (i >= 0) { q.items.splice(i, 1); return; }
  // The line under the name: the host's own comment when there is one, shortened to what fits the card (Yohann, 8 Dec
  // 2026, his point 17: "I'm just selecting a text that I'm going to put on the home screen"), else the place's kind.
  const sub = qfComment(it) || (it.type && edShown(it.type) ? cmClone(it.type) : null);
  q.items.push({ id: pre + '-' + it.id, icon, from: it.id, ...qfFacts(it), ...(sub ? { sub } : {}) });
  const s = edC().site = edC().site || {}; s.modules = { ...(s.modules || {}), quick: true };
  qfSeen(q.items[q.items.length - 1]);
}
// What a card of a listed place copies from the place (its name, title, kind, words, where it is, its hours and prices),
// and no hours of Google's (hoursSource "google", from an older check): those may not be kept. Its line and icon are Home's own.
function qfFacts(it) {
  const pick = k => it[k] != null ? { [k]: cmClone(it[k]) } : {}, type = it.type && edShown(it.type) ? { kind: cmClone(it.type) } : {};
  return { name: cmClone(it.name), ...type, title: cmClone(it.name), what: cmClone(it.description || {}),
    ...pick('phone'), ...pick('lat'), ...pick('lng'), ...pick('pos'), ...pick('gmaps'), ...(it.hoursSource === 'google' ? {} : pick('schedule')), ...pick('hours'), ...pick('price'), ...pick('priceNote') };
}
const QF_FACT_KEYS = ['name', 'kind', 'title', 'what', 'phone', 'lat', 'lng', 'pos', 'gmaps', 'schedule', 'hours', 'price', 'priceNote'];
// The host's comment on a place in a few words for the card: its first sentence, cut at a word under 60 letters. A line
// found on the place's own website (plWhyOn) is not the host's: the kind is said instead.
const QF_LINE_MAX = 60;
const qfShort = x => { let t = String(x || '').split('\n').map(y => y.trim()).filter(Boolean)[0] || ''; const m = t.match(/^(.+?[.!?])(\s|$)/); if (m) t = m[1];
  if (t.length > QF_LINE_MAX) { const cut = t.slice(0, QF_LINE_MAX - 1), at = cut.lastIndexOf(' '); t = (at > 20 ? cut.slice(0, at) : cut).replace(/[\s,;:.\-]+$/, '') + '…'; }
  return t.replace(/\.$/, ''); };
function qfComment(it) {
  const d = it.description; if (!plHasWords(d) || plWhyOn(it)) return null;
  return edIs18(d) ? Object.fromEntries(Object.entries(d).map(([l, x]) => [l, qfShort(x)])) : Object.fromEntries(edLangs().map(l => [l, qfShort(d)]));
}
// The card follows its place: what the host changes in the place's own card (in Eat and drink, Attractions, Nightlife) is
// copied to the card on Home at the next save, the card's line and icon kept. A place nobody touched leaves its card as it is
// (CM.qfSeen: each place as it was when this session first saw it).
const QF_LISTS = ['files/restaurants/items', 'files/todo/items', 'files/nightlife/items'];
const QF_STEP = { 'files/restaurants/items': ['restaurants', 'Edit this place in Eat and drink'], 'files/todo/items': ['todo', 'Edit this place in Attractions'], 'files/nightlife/items': ['nightlife', 'Edit this place in Nightlife'] };
function qfSource(q) {
  if (!q || !q.from) return null;
  for (const base of QF_LISTS) { const arr = edGet(edC(), edPath(base)) || [], i = arr.findIndex(x => x && x.id === q.from); if (i >= 0 && edShown(arr[i].name)) return { base, i, it: arr[i] }; }
  return null;
}
const qfKey = it => JSON.stringify(qfFacts(it));
function qfSeen(q) { const src = qfSource(q); if (src) (CM.qfSeen = CM.qfSeen || {})[q.from] = qfKey(src.it); }
const qfSeenAll = () => { CM.qfSeen = {}; for (const q of ((((edC().files || {}).quick || {}).items) || [])) qfSeen(q); };
function qfSync() {
  for (const q of ((((edC().files || {}).quick || {}).items) || [])) {
    const src = qfSource(q); if (!src) continue;
    const seen = CM.qfSeen = CM.qfSeen || {}, now = qfKey(src.it);
    if (!(q.from in seen)) { seen[q.from] = now; continue; }
    if (seen[q.from] === now) continue;
    seen[q.from] = now;
    for (const k of QF_FACT_KEYS) delete q[k];
    Object.assign(q, qfFacts(src.it));
  }
}
// A new entry starts blank (Yohann, 10 Nov 2026): it takes the first entry's shape (which fields, so its card asks for the
// same things) and none of its values. No icon, quick filter (group), colour (tone), marks (tags) or width: a new attraction
// used to copy the first one's (a water park, "fun", "kidsfun") and nothing in the editor changes them. An event's type
// only picks its colour and icon, and the guide has a default for both: left out. A market needs a category (the Markets
// page filters by it and the content check refuses one without): one neutral default per list, never the first market's.
const ED_NEW_DEFAULT = { 'files/markets/markets': { category: 'street' } };
function edNewItem(arr, path) {
  // A contact: its own fields, whatever the first of its group holds (112 has no address) and in a group still empty.
  if (/^files\/emergency\/groups\/\d+\/items$/.test(path || '')) { const e = () => Object.fromEntries(edLangs().map(l => [l, ''])); return { id: 'custom-' + Date.now().toString(36), name: e(), what: e(), phone: '', address: '', web: '', schedule: [] }; }
  const clone = arr && arr[0] ? cmClone(arr[0]) : { name: { en: '' }, description: { en: '' }, lat: 0, lng: 0 };
  const h = edF().house || {};
  const clear = o => { for (const k of Object.keys(o)) { const x = o[k]; if (['icon', 'group', 'tone', 'category', 'type', 'wide'].includes(k) && !edIs18(x)) { delete o[k]; continue; } if (edIs18(x)) o[k] = Object.fromEntries(Object.keys(x).map(l => [l, ''])); else if (typeof x === 'string') o[k] = ''; else if (Array.isArray(x)) o[k] = []; else if (typeof x === 'number' && k !== 'lat' && k !== 'lng') o[k] = 0; else if (typeof x === 'boolean') delete o[k]; } return o; };   // switches too: a new event is not "added automatically" because the first one was
  const n = clear(clone); n.id = 'custom-' + Date.now().toString(36);
  if ('lat' in n) { n.lat = h.lat || 0; n.lng = h.lng || 0; n.km_from_house = null; n.nomap = true; }   // no position yet: never "0 km", never a pin at the house
  for (const k of ['verify', 'always', 'gid', 'pos', 'checked', 'hoursSource', 'rating', 'topPick', 'wiki', 'sources', 'setMenus', 'filled', 'look']) delete n[k];   // look: the first place's "Is it still open?" is not the new one's
  if (PL_SEC[path]) for (const k of ['hours', 'priceNote']) delete n[k];   // a place's optional fields: a "+" each (plForm, PL_MORE), never the first place's empty ones
  Object.assign(n, cmClone(ED_NEW_DEFAULT[path] || {}));
  const fl = path && n.category ? edGet(edC(), edPath(path).slice(0, -1)) : null;   // the market's category is one of the file's, as in cmFindAdd
  if (fl) { fl.categories = fl.categories || []; if (!fl.categories.includes(n.category)) fl.categories.push(n.category); }
  return n;
}
const edKm = (a, b, c, d) => { const R = 6371, r = x => x * Math.PI / 180, dl = r(c - a), dg = r(d - b), x = Math.sin(dl / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(dg / 2) ** 2; return Math.round(2 * R * Math.asin(Math.sqrt(x))); };
function edUpdateKm(ip) { const it = edGet(edC(), ip), h = edF().house || {}; if (!it || !h.lat || !it.lat) return; if ('km_from_house' in it) it.km_from_house = edKm(h.lat, h.lng, it.lat, it.lng); if ('km' in it) it.km = edKm(h.lat, h.lng, it.lat, it.lng); }
// "Find it on Google": the place picked from what Google suggests as the host types (psPick in start.js), read by its id
// (/api/places?id=). Google's terms: only its id is kept for good, and its position for 30 days (pos: from and the day, so
// the monthly run renews it), with the distance and the Google Maps link made from them. The name stays the host's: a place
// that has one keeps it (only the pin moves); a place with none takes the words typed that name it (placeNameFrom, the
// builder's rule: "La Locanda dei Sapori El Vendrell" gives "La Locanda dei Sapori"), and when they do not ("restaurant La
// Bisbal del Penedès") its Name field is left empty and asked for, the place found said just above it. Its facts are looked
// up at once all the same: with no name, the lookup names it from our directory if the host has not meanwhile.
// Google's name is said for this session only (CM.gfind, cItem).
const gPos = () => ({ from: 'google', at: new Date().toISOString().slice(0, 10) });
async function cmFindById(p, id, s = {}, typed = '') {
  const it = edGet(edC(), edPath(p)), h = edF().house || {};
  if (plSec(p) && it) { const dup = cmDupOf(cmSecOf(p), it, { gid: id }); if (dup) { const el = document.getElementById(cmId(p + '/gs')); if (el) el.value = ''; return cmRefuse(el, dup); } }   // the same place twice: refused, the search stays (cmDupOf)
  CM.gfind = CM.gfind || {}; CM.gfind[p] = 'Looking it up…'; render();
  try {
    const d = await fetch(`/api/places?id=${encodeURIComponent(id)}&lat=${h.lat}&lng=${h.lng}`).then(r => r.json());
    const f = d.ok && d.place;
    if (!f) { CM.gfind[p] = d.ok ? 'Not found on Google. Paste its Google Maps link below.' : d.message || 'Google could not be reached.'; return render(); }
    const own = psWords(placeNameFrom(typed, s));
    if (!edShown(it.name || {}) && own) it.name = L6(own);
    const words = edShown(it.name || {});
    if (!words) CM.askName = p;   // the Name field is focused after this render, with its placeholder
    Object.assign(it, { gid: f.id, lat: f.lat, lng: f.lng, pos: gPos(), km_from_house: f.km, gmaps: gmLink(words, f.id) }); delete it.nomap;
    CM.gfind[p] = { name: s.name || '', where: s.where || '', km: f.km, gid: f.id, words };
    cmQueue(); render();
    if (CM.askName === p) setTimeout(() => { const x = document.getElementById(cmId(p + '/name')); if (x) { x.focus({ preventScroll: true }); x.scrollIntoView({ block: 'center' }); } }, 0);   // centred: the bottom bar would cover it at the foot of a phone
  } catch (e) { CM.gfind[p] = 'Google could not be reached. Try again.'; return render(); }
  if (plSec(p)) pfStart(p);   // a place to eat, a night out or an attraction: its facts are looked up at once
}
// A town picked from our own list in Things to do (twPick in start.js, towns.js): the host's own choice, as in the builder.
// An empty name takes the town's; a new place (or one already a town) takes its kind, town or city, for the icon and the
// line under the name (plPick); GeoNames' position, ours to keep (no pos, no date), the distance by road, a Google Maps
// link that searches for it by name. No Google id and no request to Google, and no lookup of its facts: a town has no
// door, phone or hours of its own (kinds.json hours: false), so it shows no hours and is never hidden for a season.
function cmTownPick(p, t) {
  const it = edGet(edC(), edPath(p)), h = edF().house || {}; if (!it) return;
  if (!String(edShown(it.name || {})).trim()) it.name = L6(t.n);
  if (it.nomap || !it.icon || it.icon === 'town' || it.icon === 'city') plPick(p, t.kind);
  Object.assign(it, { lat: t.lat, lng: t.lng, km_from_house: twKm(h, t), town: t.n, gmaps: twMaps(t) });
  for (const k of ['gid', 'pos', 'nomap']) delete it[k];
  CM.gfind = CM.gfind || {}; CM.gfind[p] = { town: t };
  cmQueue(); render();
}
/* --- A place's facts, looked up for it (job place-facts, worker/place-job.mjs; the places work, Piece C, 11 Nov 2026) ---
   A place picked on Google in the editor has a pin and nothing else: the worker gives it what the first build gives a
   host's place (kind, phone, website, hours, price, book ahead, a position of ours), through the same chain. The job is
   queued right after the pick, or with "Look for its details" on a place built before this existed; one at a time per
   place. While it runs the panel says so; the host may close the card, change step or reload: the job is found again by
   its place (params.item, as Find more is found again). Its result fills only what the place does not have, once (this
   device remembers which results it used, cmpf:<job>), through the normal change path. Nothing found: the host may paste
   the place's website, and it is looked up again with it. */
CM.pf = {};
const pfBusy = j => !!j && (j.status === 'queued' || j.status === 'running');
const pfUrl = v => { try { const x = new URL(/^https?:\/\//i.test(v) ? v : 'https://' + v); return /^https?:$/.test(x.protocol) && /\.[a-z]{2,}$/i.test(x.hostname) && !/\s/.test(v) ? x.href : null; } catch (e) { return null; } };
const pfSeen = id => { try { return !!localStorage.getItem('cmpf:' + id); } catch (e) { return false; } };
const pfMark = id => { try { localStorage.setItem('cmpf:' + id, '1'); } catch (e) { /* storage blocked: applied once in this visit */ } };
// The place's path now from its id (the host may have moved or deleted it meanwhile).
function pfPath(id) { for (const base of Object.keys(PL_SEC)) { const i = (edGet(edC(), edPath(base)) || []).findIndex(x => x && x.id === id); if (i >= 0) return `${base}/${i}`; } return null; }
// "Look for its details": a place on Google with no hours, phone or website and nothing filled, and no lookup of its own yet.
const pfCan = (it, j) => CM.pfLoaded === true && !j && !!it.gid && !!it.id && !it.filled && !it.always && !(it.schedule || []).length && !it.phone && !it.url;
function pfWaitHTML(id) {
  const p = progOf(CM.pf[id], 'facts') || { pct: 2 };
  return `<div class="pl-wait" data-prog="pf:${esc(id)}"><p class="pl-note">Looking for its website and hours…</p><div class="cm-prog" role="progressbar" aria-label="Looking for its website and hours" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p.pct)}"><i style="width:${p.pct.toFixed(1)}%"></i></div><p class="cm-progt" hidden translate="no"></p></div>`;   // the bar's own words stay unsaid: the line says it
}
const pfWebHTML = p => `<div class="f full pl-web"><label for="${cmId(p + '/pfweb')}">Know its website? Paste it and we read its hours.</label><input id="${cmId(p + '/pfweb')}" type="url" inputmode="url" autocomplete="off" data-pfweb="${esc(p)}" placeholder="https://"></div>`;
// The jobs of the last week, the latest for each place: one still running is followed again, one done is used (once).
function pfLoad() {
  if (CM.pfLoaded === true) return Promise.resolve();
  return CM.pfLoading = CM.pfLoading || (async () => {
    try {
      await ensureFresh();
      const since = new Date(Date.now() - 7 * 864e5).toISOString();
      const r = await sb(`/rest/v1/guide_jobs?select=id,status,message,result,params,created_at&guide_id=eq.${CM.g.id}&kind=eq.place-facts&created_at=gt.${encodeURIComponent(since)}&order=created_at.desc&limit=200`);
      for (const x of r || []) { const q = x.params || {}, id = q.item; if (!id || CM.pf[id]) continue;
        CM.pf[id] = { id: x.id, status: x.status, message: x.message, result: x.result, words: q.words || '', gid: q.gid || '', website: q.website || '', deck: !!q.deck, since: Date.parse(x.created_at) || Date.now() }; }
    } catch (e) { /* not found: each place shows as it is */ }
    CM.pfLoaded = true; CM.pfLoading = null;
    let used = false;
    for (const [id, j] of Object.entries(CM.pf)) { if (pfBusy(j)) pfPoll(id); else { if (pfApply(id)) used = true; if (pfUnnamed(id)) used = true; } }
    if (used) { cmQueue(); render(); } else for (const id of Object.keys(CM.pf)) pfRefresh(id);
    for (const el of document.querySelectorAll('.edz .pl-found')) { const d = el.closest('details.cmi'), q = d && d.dataset.open, it = q && edGet(edC(), edPath(q)); if (it && pfCan(it, null)) el.outerHTML = plFound(q, plSec(q), it); }   // "Look for its details" once we know none is running
  })();
}
async function pfStart(p, website = '', deck = false) {   // deck: kept from the restaurants or bars to swipe (pdDecide); a place it cannot name then waits for its name (pfUnnamed)
  if (CM.pfLoaded !== true) await pfLoad();   // one may be running for it already (another tab, before a reload)
  const it = edGet(edC(), edPath(p)), sec = plSec(p), words = it ? String(edShown(it.name || {})).trim() : '';
  if (!it || !sec || !it.id || !it.gid || pfBusy(CM.pf[it.id])) return;   // no name: looked up by its id, named from our directory (worker/place-job.mjs)
  const j = CM.pf[it.id] = { status: 'queued', since: Date.now(), words, gid: it.gid, website, deck: !!deck };
  pfRefresh(it.id);
  try {
    await cmSave(); await ensureFresh();   // the worker reads the pin from the draft
    const r = await sb('/rest/v1/guide_jobs', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { guide_id: CM.g.id, kind: 'place-facts',
      params: { item: it.id, list: sec, gid: it.gid, words, about: plWhyOn(it) ? '' : String(edShown(it.description || {})).trim().slice(0, 600), ...(website ? { website } : {}), ...(deck ? { deck: true } : {}) } } });
    j.id = r && r[0] && r[0].id; if (!j.id) throw new Error('Could not start');
    pfPoll(it.id);
  } catch (e) { if (CM.pf[it.id] === j) { j.status = 'failed'; j.message = ''; if (pfUnnamed(it.id)) { cmQueue(); render(); } else pfRefresh(it.id); } }
}
async function pfPoll(id) {
  const j = CM.pf[id]; if (!j || !j.id || j.polling) return; j.polling = true;
  for (let i = 0; i < 150 && CM.pf[id] === j; i++) {
    await new Promise(r => setTimeout(r, i < 15 ? 2000 : 5000));
    try {
      await ensureFresh();
      const st = ((await sb('/rest/v1/guide_jobs?select=status,message,result&id=eq.' + j.id)) || [])[0]; if (!st) continue;
      progSet(j, st);
      if (st.status === 'done') { j.result = st.result; const a = pfApply(id), u = pfUnnamed(id); if (a || u) { cmQueue(); render(); } else pfRefresh(id); break; }
      if (st.status === 'failed') { if (pfUnnamed(id)) { cmQueue(); render(); } else pfRefresh(id); break; }
    } catch (e) { /* offline for a moment: asked again */ }
  }
  j.polling = false;
}
// The panel of that place only (the rest of the step as it is: a field being typed in keeps its focus).
function pfRefresh(id) {
  const p = pfPath(id), el = p && document.querySelector(`details.cmi[data-open="${p}"] .pl-found`);
  if (el) el.outerHTML = plFound(p, plSec(p), edGet(edC(), edPath(p)));
}
// A result used once: only what the place does not have. Its kind as a pick would set it, its town, our position in place
// of Google's (with the entry's pos, Google's still, the pick's stays), our spelling of the name while it is still the
// words that were sent, then where the facts taken came from. Returns whether the place changed.
function pfApply(id) {
  const j = CM.pf[id]; if (!j || j.status !== 'done' || j.applied) return false;
  j.applied = true;
  if (!j.id || pfSeen(j.id)) return false;
  pfMark(j.id);
  const e = (j.result || {}).entry, p = pfPath(id), it = p && edGet(edC(), edPath(p)), sec = p && plSec(p);
  if (!e || !it) return false;
  if (e.gid && it.gid !== e.gid) { setTimeout(() => pfStart(p), 0); return false; }   // picked again meanwhile: looked up again for the new one
  const took = [], none = v => v == null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length);
  if (!it.icon && e.kind && plKind(sec, e.kind)) { plPick(p, e.kind); took.push('kind'); }
  for (const k of ['phone', 'url', 'price']) if (none(it[k]) && typeof e[k] === 'string' && e[k].trim()) { it[k] = e[k]; took.push(k); }
  if (none(it.schedule) && !it.always && Array.isArray(e.schedule) && e.schedule.length) { it.schedule = cmClone(e.schedule); took.push('schedule'); }
  else if (none(it.schedule) && !it.always && !plOwnSeason(it) && plOwnSeason(e)) { it.season = { from: e.season.from, to: e.season.to }; took.push('season'); }
  if (e.book === true && !(it.flags || []).includes('book')) { it.flags = [...(it.flags || []), 'book']; took.push('book'); }
  // Its line from its own site (entry.why, places README rule 34): only for a place with no words of the host's in any
  // language, and only when the line is there in every language of the guide; marked until the host touches it (plWhy).
  const why = e.why && typeof e.why === 'object' ? e.why : null, wl = edLangs();
  if (why && !plAnyWords(it.description) && wl.length && wl.every(l => typeof why[l] === 'string' && why[l].trim())) { it.description = Object.fromEntries(wl.map(l => [l, why[l].trim()])); took.push('description'); }
  if (typeof e.town === 'string' && e.town && (it.town == null || (typeof it.town === 'string' && !it.town.trim()))) it.town = e.town;
  if (!e.pos && typeof e.lat === 'number' && typeof e.lng === 'number') { it.lat = e.lat; it.lng = e.lng; if (e.km != null) it.km_from_house = e.km; else edUpdateKm(edPath(p)); delete it.pos; delete it.nomap; }
  if (typeof e.name === 'string' && e.name.trim() && j.words && edShown(it.name || {}) === j.words) {
    if (edIs18(it.name)) { for (const l of Object.keys(it.name)) if (it.name[l] === j.words) it.name[l] = e.name; } else it.name = e.name; }
  else if (typeof e.name === 'string' && e.name.trim() && !j.words && !String(edShown(it.name || {})).trim()) { it.name = L6(e.name.trim()); if (it.gid) it.gmaps = gmLink(e.name.trim(), it.gid); if (CM.askName === p) CM.askName = null; }   // looked up with no name, still none: our directory's
  const ef = e.filled || {}, from = Object.fromEntries(Object.entries(ef.from || {}).filter(([k]) => took.includes(k)));
  if (took.includes('description') && !from.description) from.description = 'site';   // the line is always the site's: marked, whatever the job said
  if (Object.keys(from).length) { const o = it.filled && it.filled.from ? it.filled : null, web = Object.values(from).some(v => v === 'site' || v === 'search');
    it.filled = { at: [o && o.at, ef.at].filter(Boolean).sort().pop(), from: { ...(o ? o.from : {}), ...from }, ...(web && ef.page ? { page: ef.page } : o && o.page ? { page: o.page } : {}), ...(it.filled && it.filled.readAt ? { readAt: it.filled.readAt } : {}) }; }
  return true;
}
function edParseMaps(url) {
  const m = url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || url.match(/[?&](?:q|query|ll)=(-?\d+\.\d+),(-?\d+\.\d+)/);
  return m ? { lat: +m[1], lng: +m[2] } : null;
}

/* --- Step bodies --- */
function cmGuide(c) {
  const s = c.site || {}, h = (c.files || {}).house || {}, langs = edLangs(), lmax = planLimit('languages'), lfull = lmax !== null && langs.length >= lmax;   // the plan's number of languages (plans.js): no more to tick
  return `<div class="grid">${cf('Guide name', 'site/name', s.name, { hint: 'The title of the guide, and the app name on guests’ phones.' })}${CM.fd ? edSlugHTML() : ''}${cf('House name on the cover', 'files/house/name', h.name)}${CM.fd ? fdPlaceHTML() : ''}
    ${cf('Text under the link when you share it', s.shareDescription != null ? 'site/shareDescription' : 'site/description', s.shareDescription != null ? s.shareDescription : s.description, { long: true, rows: 2 })}
    ${shHTML(c)}
    ${'listing' in h || !(c.files || {})['house-page'] ? cf('Your listing link', 'files/house/listing', h.listing || '', { type: 'url' }) : ''}</div>
    <div class="f full"><span class="lab">Languages</span><p class="hint">The guide opens in the guest’s phone language when it can. The first one is the main language.</p>
    <div class="chips">${Object.entries(ED_LANGS).map(([k, n]) => { const on = langs.includes(k), miss = on ? edMissing(k) : 0; return `<label class="chip"><input type="checkbox" data-clang="${k}"${on ? ' checked' : ''}${k === langs[0] || (lfull && !on) ? ' disabled' : ''}><span>${n}${k === langs[0] ? ' (main)' : ''}${miss ? ` · ${miss} to translate` : ''}</span></label>`; }).join('')}</div>${lfull ? '<p class="hint plan-not">More languages are not included in your plan.</p>' : ''}
    ${CM.fd ? '<p class="hint">Finishing your guide translates it into the languages you tick.</p></div>' : `${laBusy() ? `<p class="hint" id="laLine" role="status">${esc(laLine())}</p>` : ''}<div class="cm-row"><button class="btn small" type="button" data-translate${laBusy() || CM.trJob && (CM.trJob.status === 'queued' || CM.trJob.status === 'running') ? ' disabled' : ''}>Translate missing texts</button><span class="hint" id="edJob">${esc(CM.trDone || '')}</span></div>
    ${CM.trJob && (CM.trJob.status === 'queued' || CM.trJob.status === 'running') ? progBar('tr', 'Translation') : ''}
    <p class="hint">Usually takes a few minutes. Until a text is translated, guests see it in the main language. The translations arrive as changes you preview and publish.</p></div>`}`;
}
// The picture a shared link shows (3 Dec 2026, the audit's gap 8; engine/src/modules/look/README.md rule 15): site.shareImage,
// read by the build (engine/site.config.js, og:image) and, for a guide of the maker, by the link-preview edge function
// (netlify/edge-functions/guide-preview.js), both falling back to the logo. Here, beside the text under the link, so that the
// card shows the whole link as a chat app does (picture, name, text, address) and follows the typing. The choice: the cover
// photo, the logo, or a picture of the host's (the editor's upload); what the guide has is shown picked, so a guide written by
// hand keeps its own picture until the host picks another. A cover or logo that changes takes the link's picture with it when
// the link showed that cover or logo (shFollow).
const shImg = (c = edC()) => { const s = c.site || {}; return s.shareImage || s.logo || ''; };
function shKind(c = edC()) { const s = c.site || {}, h = (c.files || {}).house || {}, img = shImg(c); return !img ? '' : h.photo && img === h.photo ? 'cover' : s.logo && img === s.logo ? 'logo' : 'own'; }
function shHTML(c) {
  const s = c.site || {}, h = (c.files || {}).house || {}, k = shKind(c), own = k === 'own' ? shImg(c) : CM.shOwn || '';
  const opt = (id, src, name) => `<button type="button" class="cm-shopt" data-share="${id}" aria-pressed="${k === id}"><img src="${esc(edImg(src))}" alt="" loading="lazy"><span>${esc(name)}</span></button>`;
  const opts = [h.photo ? opt('cover', h.photo, 'Cover photo') : '', s.logo ? opt('logo', s.logo, 'Logo') : '', own ? opt('own', own, 'Your picture') : ''].join('');
  return `<div class="f full cm-share"><span class="lab" id="l_share">Picture when you share the link</span>
    <div class="cm-shopts" role="group" aria-labelledby="l_share">${opts}<label class="btn small cm-file"><input class="sr" type="file" accept="image/*" data-phset="site/shareImage" data-kind="share">Upload a picture</label></div>
    <p class="hint">How a messaging app shows your link:</p><div id="cmShCard">${shCardHTML(c)}</div></div>`;
}
function shCardHTML(c = edC()) {
  const s = c.site || {}, img = shImg(c), text = s.shareDescription != null ? s.shareDescription : s.description || '';
  return `<div class="cm-shcard" translate="no">${img ? `<img src="${esc(edImg(img))}" alt="">` : ''}<div><b>${esc(s.name || '')}</b>${text ? `<span>${esc(text)}</span>` : ''}<small>${esc(cmLiveUrl().replace(/^https?:\/\//, ''))}</small></div></div>`;
}
const shCardSync = () => { const e = document.getElementById('cmShCard'); if (e) e.innerHTML = shCardHTML(); };
function shPick(id) {
  const c = edC(), s = c.site = c.site || {}, h = (c.files || {}).house || {}, was = shKind(c);
  if (was === 'own' && id !== 'own') CM.shOwn = shImg(c);
  const to = id === 'cover' ? h.photo : id === 'logo' ? s.logo : CM.shOwn;
  if (to) s.shareImage = to;
}
// A cover or a logo replaced (from: the file it was): the link showing it shows the new one; a logo removed (to empty): the
// link shows the cover photo when there is one, else keeps its picture (the build's file stays in the guide's storage).
function shFollow(from, to) {
  const s = edC().site || {}, h = (edC().files || {}).house || {};
  if (!from || s.shareImage !== from) return;
  if (to) s.shareImage = to; else if (h.photo && h.photo !== from) s.shareImage = h.photo;
}
// The web address of a first draft (Name and languages, only there: a built guide keeps its address): seen and changed while it
// is a draft, by the builder's own rule (runtime.js slugNoteHTML: the database says whether it is free, slug_check, with up to
// three free ones near it; at least 3 letters, no dash at the end). A free one is saved to the row at once, and the phone and
// Preview follow it; a taken one is refused and the address stays as it was.
const ED_SLUG = { typed: null, for: '', free: null, options: [], timer: 0 };
const edSlugNow = () => ED_SLUG.typed != null ? ED_SLUG.typed : CM.g.slug || '';
function edSlugNoteHTML() {
  const s = edSlugNow(), pr = !s ? 'Choose an address' : s.length < 3 ? 'At least 3 letters' : /-$/.test(s) ? 'Cannot end with a dash' : '';
  if (pr) return `<p class="hint err">${esc(pr)}</p>`;
  if (s === ED_SLUG.for && ED_SLUG.free === false) return `<p class="hint err">${ED_SLUG.options.length ? 'Already taken. These are free:' : 'Already taken. Try another one.'}</p>${ED_SLUG.options.length ? `<div class="slugopts">${ED_SLUG.options.map(o => `<button class="slugopt" type="button" data-cslugopt="${esc(o)}">${esc(o)}</button>`).join('')}</div>` : ''}`;
  if (s !== CM.g.slug) return '<p class="hint">Checking that it is free…</p>';
  return `<p class="hint okc">Your guests will open ${esc(GUIDES_AT)}/${esc(s)}</p>`;
}
const edSlugHTML = () => `<div class="f full"><label for="c_slug">Web address of your guide</label><p class="hint">The first part is ours, the last part is yours. Short and easy to type works best.</p>
  <div class="slugbox"><span>${esc(GUIDES_AT)}/</span><input id="c_slug" data-cslug type="text" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(edSlugNow())}" placeholder="villa-mar" maxlength="40"></div><div id="cmSlugNote" aria-live="polite">${edSlugNoteHTML()}</div></div>`;
const edSlugDraw = () => { const e = document.getElementById('cmSlugNote'); if (e) e.innerHTML = edSlugNoteHTML(); };
function edSlugInput(t) {
  const c = cleanSlug(t.value); if (c !== t.value) { const p0 = t.selectionStart; t.value = c; try { t.setSelectionRange(p0, p0); } catch (e) {} }
  ED_SLUG.typed = c; edSlugDraw(); clearTimeout(ED_SLUG.timer); ED_SLUG.timer = setTimeout(edSlugTry, 400);
}
async function edSlugTry() {
  clearTimeout(ED_SLUG.timer);
  const s = ED_SLUG.typed; if (s == null || s === CM.g.slug || s.length < 3 || /-$/.test(s)) return edSlugDraw();
  try {
    await ensureFresh();
    const r = await sb('/rest/v1/rpc/slug_check', { method: 'POST', token: SB.key, body: { p_wanted: s, p_town: cleanSlug(v('town')).replace(/-+$/, '') || null, p_guide: CM.g.id } });
    if (ED_SLUG.typed !== s) return;
    Object.assign(ED_SLUG, { for: s, free: !!(r && r.free), options: (r && r.options) || [] });
    if (!ED_SLUG.free) return edSlugDraw();
    await sb('/rest/v1/guides?id=eq.' + CM.g.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { slug: s } });
  } catch (e) {
    if (ED_SLUG.typed !== s) return;
    if (e.status === 409) Object.assign(ED_SLUG, { for: s, free: false, options: [] });   // taken a moment ago (the unique index)
    else setSave('err', 'Not saved: ' + niceError(e));
    return edSlugDraw();
  }
  if (ED_SLUG.typed !== s) return;
  CM.g.slug = GUIDE.slug = A.slug = s; A._slugTouched = true; ED_SLUG.typed = null; queueSave();   // the answers say it too (account.js acctPush)
  const f = document.getElementById('cmPhoneFrame'); if (f) f.remove();   // the phone loads the guide at its new address
  render();
}
const edCssVar = (css, name) => { const m = css.match(new RegExp(name + '\\s*:\\s*([^;}]+)')); return m ? m[1].trim() : ''; };
const edBlockOf = css => { const m = css.match(/\/\* editor:start \*\/([\s\S]*?)\/\* editor:end \*\//); return m ? m[1] : ''; };
const edCoverPhoto = h => !!h.photo && h.cover !== 'themed';
// The guide's credits say "the cover illustration was made with AI" while site.theme.coverMade is "ai" (engine/src/views/
// credits.js). The worker's cover-art job names its drawings covers/art-<time>.jpg, so the mark follows the cover's file:
// set when that drawing becomes the cover, gone when another cover is chosen (a photo, an upload, the drawn cover).
const edArt = path => /(^|\/)covers\/art-[\w-]+\.jpg$/.test(String(path || ''));
function edCoverMade(path) {
  const s = edC().site = edC().site || {}, th = s.theme = s.theme || {};
  if (edArt(path)) th.coverMade = 'ai'; else delete th.coverMade;
}
// Which part of the cover photo shows (3 Dec 2026, the audit's gap 8; engine/src/modules/look/README.md rule 16): the point
// guests' Home centres the photo on (content/files/house photoPos, "x% y%", the engine's object-position; none: the
// engine's 50% 60%). The whole photo with the point on it; a tap or a drag puts the point there, the arrow keys move it by
// 5 (Shift: 1); beside it the photo in the shape of Home's welcome card, as guests see it. Nothing is written until the host
// moves the point.
const CROP_DEF = [50, 60];
function cropOf(h) { const m = String(h.photoPos || '').match(/^\s*(-?\d+(?:\.\d+)?)%\s+(-?\d+(?:\.\d+)?)%\s*$/); return m ? [+m[1], +m[2]] : CROP_DEF; }
function cropHTML(h) {
  const [x, y] = cropOf(h), src = esc(edImg(h.photo));
  return `<div class="cm-crop"><span class="lab" id="l_crop">Which part of the photo shows</span><p class="hint">Tap the photo where its centre should be, or drag the point.</p>
    <div class="cm-cropw"><div class="cm-croppic" data-crop><img src="${src}" alt="" draggable="false"><button type="button" class="cm-cropdot" data-cropdot aria-label="Centre of the photo: the arrow keys move it" style="left:${x}%;top:${y}%"></button></div>
    <figure class="cm-cropres"><div><img src="${src}" alt="" style="object-position:${x}% ${y}%"></div><figcaption class="hint">On your home page</figcaption></figure></div></div>`;
}
function cropSet(x, y) {
  const r = v => Math.round(Math.min(100, Math.max(0, v))), pos = `${r(x)}% ${r(y)}%`, h = edF().house = edF().house || {};
  if (h.photoPos === pos) return;
  h.photoPos = pos;
  const d = document.querySelector('[data-cropdot]'), im = document.querySelector('.cm-cropres img');
  if (d) { d.style.left = r(x) + '%'; d.style.top = r(y) + '%'; }
  if (im) im.style.objectPosition = pos;
  cmQueue();
}
const cropAt = (box, e) => { const b = box.querySelector('img').getBoundingClientRect(); return [(e.clientX - b.left) / b.width * 100, (e.clientY - b.top) / b.height * 100]; };
document.addEventListener('pointerdown', e => {
  const box = CM.on && e.target.closest && e.target.closest('[data-crop]'); if (!box) return;
  e.preventDefault(); const dot = box.querySelector('[data-cropdot]'); if (dot) dot.focus({ preventScroll: true });
  cropSet(...cropAt(box, e));
  const mv = ev => cropSet(...cropAt(box, ev)), up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});
document.addEventListener('keydown', e => {
  if (!CM.on || !e.target.dataset || e.target.dataset.cropdot === undefined) return;
  const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!k) return;
  e.preventDefault(); const [x, y] = cropOf(edF().house || {}), n = e.shiftKey ? 1 : 5; cropSet(x + k[0] * n, y + k[1] * n);
});
// The look, in three steps: logo, cover picture (one of the guide's photos, an upload, drawn from the colours, or an
// artistic version of a photo), colours (a row of small phones, one per colour world, as in the builder: theme.world).
// Fine-tuning a colour and the fonts are optional, folded away.
// Under the colours, one quiet line (Yohann, 27 Nov 2026, from his meeting with hosts: "tip to change the style every once
// in a while - example xmas could be"): the look can change for a season, and guests see it at the next Publish. Only
// here, where a guide exists: the builder's The look stays one screen and its host has no guide to restyle yet.
// The cover row (8 Dec 2026, Yohann on the builder's: "we shouldn't change the order"; the editor had the same faults: the
// cover now was put first, so a tap moved the photo tapped to the front, and a cover that was not one of the guide's photos,
// an upload or an artwork, was gone from the row once another was picked; it showed 6, then "Show all"). Now the builder's
// row (start.js coverStripHTML), in a fixed order: the host's own upload, every artwork (the editor's and the builder's,
// newest first), the cover the guide was built with, then the house page's photos and the welcome's, in their order.
// Where it is kept: theme.covers ({ own, arts, first }: paths in the guide's storage), written only when the host changes the
// cover or an artwork is drawn, so opening the step changes nothing.
const edCovers = () => { const th = CM.g.theme = CM.g.theme || {}; return th.covers && typeof th.covers === 'object' ? th.covers : {}; };
const edCoversSet = o => { const th = CM.g.theme = CM.g.theme || {}; th.covers = { ...edCovers(), ...o }; };
const edRel = p => { const g = CM.g && CM.g.id ? CM.g.id + '/' : ''; return g && String(p || '').startsWith(g) ? String(p).slice(g.length) : ''; };
function edCoverArts() {
  const own = (edCovers().arts || []).filter(x => typeof x === 'string' && x), b = (Array.isArray(A.coverArts) && A._house === CM.g.id ? A.coverArts : []).map(a => a && edRel(a.path)).filter(Boolean);
  return [...new Set([...own, ...b])];
}
function edCoverOwn() { const o = edCovers().own; return typeof o === 'string' && o ? o : ''; }
function edCoverFirst(h) { const f = edCovers().first; if (typeof f === 'string' && f) return f; const p = h.photo || ''; return p && !edArt(p) && !edCoverArts().includes(p) && p !== edCoverOwn() ? p : ''; }
// Before the cover changes: the cover the guide was built with is remembered, so it keeps its place in the row.
function edCoverRemember() { const h = edF().house || {}; if (!edCovers().first) { const f = edCoverFirst(h); if (f) edCoversSet({ first: f }); } }
const cmPhotos = c => { const f = c.files || {}, h = f.house || {}, out = [], add = x => { if (typeof x === 'string' && x && !out.includes(x)) out.push(x); };
  const drawn = planHas('coverDrawn'), own = edCoverOwn(), arts = drawn ? edCoverArts() : [];   // a drawing is not offered where the plan has none (plans.js; guests get the photo back: engine/src/plans.js)
  add(own); arts.forEach(add); add(edCoverFirst(h)); ((f['house-page'] || {}).photos || []).forEach(add); (((f.message || {}).blocks) || []).forEach(b => (b.photos || []).forEach(add)); if (drawn || !(edArt(h.photo) || edCoverArts().includes(h.photo))) add(h.photo);
  return out.map(p => ({ src: edImg(p), on: edCoverPhoto(h) && h.photo === p, attrs: `data-coverpic="${esc(p)}"`, label: p === own ? 'Use your own picture as the cover' : arts.includes(p) ? 'Use this artwork as the cover' : 'Use this photo as the cover',
    ...(p === own ? { x: 'data-edcoverdel="own"', xlabel: 'Remove your picture' } : arts.includes(p) ? { tag: 'Artwork', x: `data-edcoverdel="${esc(p)}"`, xlabel: 'Remove this artwork' } : {}) })); };
// An artwork drawn in the editor: in the row at once, the newest first.
function edArtKeep(res) { if (!res || !res.path) return; edCoversSet({ arts: [res.path, ...edCoverArts().filter(x => x !== res.path)] }); cmQueue(); }
// The x on the host's own picture or an artwork: out of the row; when it was the cover, the cover the guide was built with
// (else the first photo, else the drawn cover) takes its place.
function edCoverDel(what) {
  const h = edF().house = edF().house || {}, was = what === 'own' ? edCoverOwn() : what;
  edCoverRemember();
  if (what === 'own') edCoversSet({ own: '' }); else edCoversSet({ arts: edCoverArts().filter(x => x !== what) });
  if (h.photo === was) {
    const next = edCoverFirst(h) !== was && edCoverFirst(h) || ((edC().files['house-page'] || {}).photos || [])[0] || '';
    shFollow(was, next);
    if (next) { h.photo = next; h.cover = 'photo'; } else h.cover = 'themed';
    edCoverMade(next); cmQueue(); render(); return edWorldFollow('cover');
  }
  cmQueue(); render();
}
function cmLook(c) {
  const th = CM.g.theme, css = th.css || '', blk = edBlockOf(css), h = (c.files || {}).house || {}, s = c.site || {};
  const fam = n => { const x = (edCssVar(blk, n) || edCssVar(css, n)).match(/"([^"]+)"/); return x ? x[1] : ''; };
  const dispSel = (ED_FONTS.find(f => f[1] === fam('--display')) || [])[0] || '', bodySel = (ED_FONTS.find(f => f[1] === fam('--font')) || [])[0] || '';
  const pics = cmPhotos(c), busy = !!CM.artJob, n = i => `<span class="cm-n">${i}</span>`, tok = worldTok(edWorldNow(c));
  const fonts = (name, kind, sel) => `<div class="cm-fontlist" role="radiogroup" aria-label="${kind === 'display' ? 'Font for titles' : 'Font for text'}">${[['', 'Its own'], ...ED_FONTS].map(([id, nm]) => `<label class="chip"><input type="radio" name="${name}" data-design="${kind}" value="${id}"${sel === id ? ' checked' : ''}><span${id ? ` style="font-family:'${nm}',system-ui"` : ''}>${esc(nm)}</span></label>`).join('')}</div>`;
  edFontsLoad();
  return `<div class="f full"><span class="lab">${n(1)}Your logo</span><p class="hint">Optional. It shows on the welcome card and becomes the icon on guests’ phones. Without one, the guide shows no logo.</p><div class="cm-row cm-logo">${s.logo ? `<img src="${esc(edImg(s.logo))}" alt="Your logo">` : ''}<label class="btn small cm-file"><input class="sr" type="file" accept="image/*" data-phset="site/logo" data-kind="logo">${s.logo ? 'Change the logo' : 'Add a logo'}</label>${s.logo ? '<button class="btn small" type="button" data-logodel>Remove</button>' : ''}</div></div>
    <div class="f full"><span class="lab" id="l_cover">${n(2)}Cover picture</span><p class="hint">Pick one of your photos, upload a picture, or let us draw an artistic version of your cover photo.</p>
      ${coverStripHTML({ labelId: 'l_cover', up: 'data-phset="files/house/photo"', drawn: { attrs: 'data-cover="themed"', on: !edCoverPhoto(h), style: lookPalVars(worldPal(edWorldNow(c))) }, items: pics })}
      ${edCoverPhoto(h) ? cropHTML(h) : ''}
      ${h.photo ? `<div class="cm-art"><div class="cm-arthd"><img src="${esc(edImg(h.photo))}" alt=""><span><b>An artistic version of this photo</b><small>“Do it for me” makes an artistic rendering of the house, in the photo’s own colours.</small></span></div>
        ${planHas('coverDrawn') ? `<div class="cm-row"><button class="btn small primary" type="button" data-art="auto"${busy ? ' disabled' : ''}>Do it for me</button><button class="btn small" type="button" data-art="words"${busy ? ' disabled' : ''}>With my own words</button></div>` : planNote()}
        ${!planHas('coverDrawn') ? '' : CM.artWords != null ? `<div class="f full"><label for="c_artw">How should it look?</label><textarea id="c_artw" rows="2" placeholder="A watercolour in soft blues, like an old travel poster">${esc(CM.artWords)}</textarea><div class="cm-row"><button class="btn small primary" type="button" data-art="draw"${busy ? ' disabled' : ''}>Draw it</button></div></div>` : ''}
        ${busy ? progBar('art', 'Drawing your cover') : ''}
        ${CM.artRes ? `<figure class="cm-artres"><img src="${esc(CM.artRes.url)}" alt="Your artistic cover"><figcaption class="cm-row"><button class="btn small primary" type="button" data-artuse>Use this cover</button><button class="btn small" type="button" data-art="again"${busy ? ' disabled' : ''}>Try again</button></figcaption></figure>` : ''}
        ${CM.artErr ? `<p class="hint cm-err">${esc(CM.artErr)}</p>` : ''}</div>` : ''}</div>
    <div class="f full" id="cm_worlds"><span class="lab" id="l_world">${n(3)}Colours</span><p class="hint">Each has its own colours and title font. Tap one to see your guide in it.</p>
      ${edWorldsRow(c)}
      <p class="hint cm-season">Tip: change the look whenever you like, for a season or a holiday such as Christmas. Guests see it as soon as you publish.</p>
      <details class="cm-more" data-open="look-colours"${CM.open.has('look-colours') ? ' open' : ''}><summary>Fine-tune each colour</summary><div class="cm-colors">${ED_ROLES.map(([r, v, l]) => `<label class="f"><span class="hint">${l}</span><input type="color" data-design="role" data-role="${r}" value="${tok[v].toLowerCase()}"></label>`).join('')}</div></details></div>
    <details class="cm-more" data-open="look-fonts"${CM.open.has('look-fonts') ? ' open' : ''}><summary>Fonts <small>Optional: each set of colours comes with its own</small></summary>
      <span class="lab">Titles</span>${fonts('cfd', 'display', dispSel)}<span class="lab">Text</span>${fonts('cfb', 'body', bodySel)}</details>`;
}
// The guide's colour world: its own (theme.world, else what its build named, site.theme.world), else Bauhaus.
function edWorldNow(c = edC()) { const th = CM.g.theme || {}, w = th.world || ((c.site || {}).theme || {}).world; return WK.worldOf(w) ? w : 'bauhaus'; }
// The phone selected when the step opens: the picture the colours came from (theme.worldFrom), else the guide's world (a
// world with colours of its own: the world it is made from), else, for a guide with no world yet, Bauhaus (or the picture
// an older "Colours: from my cover / logo" named). An old layout its row may still name (theme.preset) is not read.
function edWorldSel(c = edC()) {
  const th = CM.g.theme || {}, st = (c.site || {}).theme || {}, w = th.world || st.world;
  if (planHas('coloursFromPhoto') && (th.worldFrom === 'cover' || th.worldFrom === 'logo') && edPicOf(th.worldFrom)) return th.worldFrom;
  if (WK.worldOf(w)) return worldBase(w);
  if (planHas('coloursFromPhoto') && (th.colorsFrom === 'cover' || th.colorsFrom === 'logo') && edPicOf(th.colorsFrom) && edPicWorldNow(th.colorsFrom) !== null) return th.colorsFrom;
  return 'bauhaus';
}
// The guide's pictures a world can come from: its cover photo and its logo (the draft's).
function edPicOf(kind) { const c = edC(), p = kind === 'logo' ? (c.site || {}).logo : kind === 'cover' ? ((c.files || {}).house || {}).photo : ''; return p ? { key: 'ed:' + p, src: edImg(p) } : null; }
const edPicWorld = kind => { const pic = edPicOf(kind); return pic ? picEntry(pic.key, pic.src).p : Promise.resolve(null); };
const edPicWorldNow = kind => { const pic = edPicOf(kind); return pic ? picEntry(pic.key, pic.src).w : null; };
// The row: the guide's own cover on top of each phone (the drawn cover: the world's main colour). The picture the guide's
// colours came from shows the guide's colours themselves (a fine-tuned colour included).
function edWorldsRow(c = edC()) {
  const th = CM.g.theme || {}, h = (c.files || {}).house || {}, pics = {};
  if (planHas('coloursFromPhoto')) for (const k of ['cover', 'logo']) if (edPicOf(k)) pics[k] = th.worldFrom === k && WK.worldOf(th.world) && typeof th.world === 'object' ? th.world : edPicWorldNow(k);
  return worldRowHTML({ sel: edWorldSel(c), cover: edCoverPhoto(h) ? edImg(h.photo) : '', pics, wait: edWorldNow(c) });
}
// A picture's colours arrived: the row shows them (only the row: nothing else on the step moves).
function edWorldArrived() { if (route() === 'look') wpsSwap(edWorldsRow()); }
// A phone picked: the guide takes that world, without the colours an older layout or "from my picture" wrote into its
// css; its paper and main colour go to the phone's theme colours (site.theme).
// The fonts picked by hand in Fonts stay.
async function edWorldPick(id) {
  if (id === 'cover' || id === 'logo') { const w = await edPicWorld(id); return w ? edWorldApply(w, id) : edWorldApply('bauhaus'); }
  if (isWorldId(id)) edWorldApply(id);
}
function edWorldApply(w, from) {
  const th = CM.g.theme = CM.g.theme || {}, site = edC().site = edC().site || {}, t = worldTok(w);
  th.world = w; if (from) th.worldFrom = from; else delete th.worldFrom;
  delete th.preset; delete th.colorsFrom;
  th.css = (th.css || '').replace(ED_COLOR_VARS, '');
  site.theme = { ...(site.theme || {}), world: w, paper: t['--paper'], manifestBackground: t['--paper'], manifestTheme: t['--blue'] }; delete site.theme.preset;
  cmQueue(); render(); setTimeout(() => wpsInView(true));
}
// The cover picture or the logo changed while the guide's colours come from it: read again from the new picture.
async function edWorldFollow(kind) {
  if ((CM.g.theme || {}).worldFrom !== kind) return;
  const w = edPicOf(kind) ? await edPicWorld(kind) : null;
  if (!w && edPicOf(kind)) return render();   // a picture that cannot be read: the colours the host had stay (8 Dec 2026; before, Bauhaus)
  edWorldApply(w || 'bauhaus', w ? kind : undefined);
}
// The fonts' names in their own typeface: one stylesheet for the list, loaded once.
function edFontsLoad() {
  if (document.getElementById('edFonts')) return;
  const l = document.createElement('link'); l.id = 'edFonts'; l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?' + ED_FONTS.map(f => 'family=' + f[1].replace(/ /g, '+')).join('&') + '&display=swap'; document.head.appendChild(l);
}
/* --- Artistic cover: the guide builder redraws one of the host's photos (job "cover-art"); the host keeps it or not --- */
async function artStart(source, prompt, gid = CM.g && CM.g.id) {
  if (!planJob('cover-art')) return;   // not in the house's plan (plans.js; the worker refuses it too)
  CM.artJob = { status: 'queued', since: Date.now() }; CM.artErr = ''; CM.artRes = null; CM.artLast = prompt || null; CM.artSrc = source; render();
  try {
    await ensureFresh();
    const r = await sb('/rest/v1/guide_jobs', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { guide_id: gid, kind: 'cover-art', params: { source, prompt: prompt || null } } });
    CM.artJob.id = r && r[0] && r[0].id; setTimeout(artPoll, 2000);
  } catch (e) { CM.artJob = null; CM.artErr = 'The drawing could not start: ' + niceError(e); render(); }
}
async function artPoll() {
  const j = CM.artJob; if (!j || !j.id) return;
  try {
    const r = (await sb('/rest/v1/guide_jobs?select=status,message,result&id=eq.' + j.id))[0];
    if (r) progSet(j, r);
    if (r && r.status === 'done') { CM.artRes = r.result; CM.artJob = null; if (CM.on) edArtKeep(r.result); else obArtKeep(r.result, CM.artSrc); return render(); }   // every artwork made stays in the cover row (start.js coverStripHTML)
    if (r && r.status === 'failed') { CM.artErr = r.message || 'The drawing did not work. Try again.'; CM.artJob = null; return render(); }
  } catch (e) { /* asked again below */ }
  setTimeout(artPoll, 2500);
}
function cmSections(c) {
  const ids = [...((((c.files || {}).sections || {}).sections) || []).map(x => x.id)];
  // The cards on the home page are not a section to switch (21 Nov 2026): one is added and removed on the board, in Home page.
  if (!ids.includes('transport')) ids.splice(Math.max(0, ids.indexOf('emergency') + 1) || ids.length, 0, 'transport');   // Getting around: switched on, its step appears
  if ((c.files || {}).reviews && !ids.includes('reviews')) ids.push('reviews');
  const night = ids.includes('nightlife'); if (!night) ids.splice(ids.includes('todo') ? ids.indexOf('todo') + 1 : ids.length, 0, 'nightlife');   // Nightlife: optional, off until switched on
  if (!ids.includes('map')) ids.push('map');
  const m = (c.site || {}).modules || {}, onNow = id => id === 'nightlife' && !night ? m[id] === true : m[id] !== false;
  // A section the house's plan does not include (plans.js): its row stays, off and not to be switched, with the one line.
  return `<div class="mods">${ids.map(id => { const out = !planSection(id), [n, d] = ED_SEC[id] || [id, ''], box = `<label class="mod${out ? ' plan-out' : ''}"><input type="checkbox" data-cmod="${esc(id)}"${!out && onNow(id) ? ' checked' : ''}${out ? ' disabled' : ''}><div class="box"><span class="tick" aria-hidden="true">✓</span><div><b>${esc(n)}</b><small>${out ? PLAN_NOT : esc(d)}</small></div></div></label>`, sn = out ? '' : snHTML(c, id, onNow(id));
    return sn ? `<div class="cm-mod${CM.snOpen === id ? ' open' : ''}">${box}${sn}</div>` : box; }).join('')}</div>`;
}
/* --- A section's name for guests (8 Dec 2026, the backlog's "Rename a section for guests": "so a host can call Attractions
   'Beaches and coves' if they like"). A section's name is the engine's word of its row's labelKey (views/home.js the tile,
   views/section.js the page's title, transport/page.js, a house guide part's button, the header once the title scrolls
   away), which a guide's own i18n overrides (content.i18n.<lang>.<key>, engine/src/i18n.js): the host's name goes there, so
   the engine needs nothing new. With it, the short word Home's tile takes when the engine has one (<labelKey>Tile:
   Emergencies, contacts/plan.js tileLabelKey), so tile and page say the same.
   - Where: each row of Guide sections that is on and has a guest name, a quiet "Rename" under it; it opens one field in the
     row (no dialog), holding the name guests see in the language being edited. Saved by Enter or by leaving the field.
   - One language at a time: only the language being edited gets the name; the others keep the engine's until the host
     switches the language above and renames there too (unlike edEdit's texts, which follow into languages with the same
     words: a section's usual name differs in every language). Empty, or the usual name typed again: the key goes (never an
     empty string saved), as does "Use the usual name".
   - Limits, so that nothing overlaps on a guest's phone: at most 24 characters (maxlength, spaces collapsed, trimmed; an
     input holds no line break); and each word no wider than a half tile's title line at 360 px in the widest colour world:
     126 px at 19.5 px, measured in the built guide on 8 Dec 2026 in the six worlds, the widest world's letters up to 21.3
     px for each em of highlights/fit.js's widths (HLFIT.widest, Jost's): 126 / 21.5 = 5.86 em, about ten letters. A word
     wider is refused with a line that says so, and nothing is saved.
   - Not in a first draft (CM.fd): its finishing merge gives every language a key one language holds (worker/finish-merge.mjs).
   - The maker's own names stay the maker's (rail, step titles, the board); the row says the guest name when it is the host's.
   Rules: onboarding-site/README.md, "A section's name for guests". --- */
const SN_MAX = 24, SN_EM = 126 / 21.5;
const snKeys = r => r && r.labelKey && SN_W.en[r.labelKey] ? [r.labelKey, ...(SN_W.en[r.labelKey + 'Tile'] ? [r.labelKey + 'Tile'] : [])] : [];
const snUsual = (k, l) => (SN_W[l] || {})[k] || SN_W.en[k] || '';
const snOwn = (k, l) => { const x = ((edC().i18n || {})[l] || {})[k]; return typeof x === 'string' && x.trim() ? x : ''; };
const snNorm = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, SN_MAX).trim();
const snWide = v => HLFIT.widest(v) > SN_EM;
const snPaths = () => ((((edC().files || {}).sections || {}).sections) || []).flatMap(r => snKeys(r)).flatMap(k => Object.keys(ED_LANGS).map(l => `content/i18n/${l}/${k}`));
function snHTML(c, id, on) {
  const keys = snKeys(cmSecRow(c, id)); if (CM.fd || !on || !keys.length) return '';
  const k = keys[0], own = snOwn(k, CM.lang), fid = 'c_sn_' + id;
  if (CM.snOpen !== id) return `<div class="cm-sn">${own ? `<span class="cm-snnow"><span>Guests see</span> <b translate="no">${esc(own)}</b></span>` : ''}<button class="cm-snb" type="button" data-snopen="${esc(id)}">Rename</button></div>`;
  return `<div class="cm-sn open"><div class="f full"><label for="${fid}">Name on the guide</label><input type="text" id="${fid}" data-sn="${esc(id)}" value="${esc(own || snUsual(k, CM.lang))}" maxlength="${SN_MAX}" translate="no" autocomplete="off" enterkeyhint="done">
    <p class="hint err cm-snerr" role="alert"${snWide(own) ? '' : ' hidden'}>A word this long does not fit on guests’ phones. Use a shorter word.</p>${edLangs().length > 1 ? '<p class="hint">Other languages keep their usual name. Switch the language above to rename them too.</p>' : ''}</div>
    ${own ? `<button class="cm-snb" type="button" data-snusual="${esc(id)}">Use the usual name</button>` : ''}</div>`;
}
// The name typed, in the language being edited, into the guide's i18n: every key of the section, or none of them.
function snSet(keys, v) {
  const l = CM.lang, usual = !v || v === snUsual(keys[0], l), C = edC();
  if (usual) { const o = (C.i18n || {})[l]; if (!o || !keys.some(k => k in o)) return; for (const k of keys) delete o[k]; if (!Object.keys(o).length) delete C.i18n[l]; }
  else { const I = C.i18n = C.i18n || {}, o = I[l] = I[l] || {}; if (keys.every(k => o[k] === v)) return; for (const k of keys) o[k] = v; }
  cmQueue();
}
// Typing: only says whether a word is too wide (nothing saved until Enter or leaving the field).
const snType = t => { const e = t.parentElement.querySelector('.cm-snerr'); if (e) e.hidden = !snWide(snNorm(t.value)); };
function snSave(t, close) {
  const id = t.dataset.sn, keys = snKeys(cmSecRow(edC(), id)); if (!keys.length) return;
  const v = snNorm(t.value); snType(t); if (snWide(v)) return;   // refused: the line says why, the guide keeps its name
  t.value = v || snUsual(keys[0], CM.lang); snSet(keys, v);
  if (close) { CM.snOpen = null; render(); const b = document.querySelector(`[data-snopen="${CSS.escape(id)}"]`); if (b) b.focus(); }
}
/* --- The guide's own lines (3 Dec 2026, the audit's gap 5, Yohann: "Move to the gaps"): a guide's i18n may hold its own
   words for a few of the engine's lines (content.i18n.<lang>.<key>, over engine/src/i18n, as engine/src/i18n.js reads them).
   Two of them are the host's to write here, each in its own step, optional, one quiet "+" until it holds something:
   - the line under a section's title (<labelKey>Lead, views/section.js sectionFrame), in the step of that section, for the
     kinds whose page sectionFrame draws with no line of their own (a list of places, Local events, the house guide); its key
     is the guide's own section row's labelKey, never a section's id or a guide's name;
   - the big map's name, read aloud by a screen reader and shown nowhere (mapLabel, modules/map/view.js), in Name and
     languages: the map has no step of its own, and it is a name like the guide's and the house's.
   Typed: as edEdit writes a text, into the language being edited and every language still holding the same words or none.
   Emptied: the key leaves every language where it was those words, so guests get the engine's line back (never an empty
   one). The engine's line, in the language being edited, is the field's placeholder (OL_W, pasted by build.py; translate="no":
   the guide's words, never put into the maker's language). Rules: engine/src/modules/README.md, "A guide's own lines". --- */
const OL_KINDS = new Set(['spots', 'events', 'info']);
function olKeyOf(m) {
  if (m.id === 'guide') return cmOnSec('map') ? 'mapLabel' : '';
  const r = m.sec && cmSecRow(edC(), m.sec);
  return r && OL_KINDS.has(r.kind) && r.labelKey ? r.labelKey + 'Lead' : '';
}
const cmPathsOf = m => { const k = olKeyOf(m); return m.id === 'sections' ? [...m.paths, ...snPaths()] : k ? [...m.paths, ...Object.keys(ED_LANGS).map(l => `content/i18n/${l}/${k}`)] : m.paths; };   // Guide sections: the names given to sections (snHTML)
const olOwn = (k, l) => { const x = ((edC().i18n || {})[l] || {})[k]; return typeof x === 'string' ? x : ''; };
const olEng = k => ((OL_W[CM.lang] || {})[k]) || OL_W.en[k] || '';
function olHTML(m) {
  const k = olKeyOf(m); if (!k) return '';
  const map = k === 'mapLabel', id = 'c_ol_' + k;
  if (!CM.olOpen.has(k) && !edLangs().some(l => olOwn(k, l).trim())) return `<div class="cm-ol"><button class="btn small" type="button" data-oladd="${esc(k)}"><span aria-hidden="true">+ </span>${map ? 'A name for the map' : 'Your own line under the title'}</button></div>`;
  return `<div class="f full cm-ol"><label for="${id}">${map ? 'Name of the map, read aloud' : 'Line under the page title'}</label><p class="hint">${map ? 'Guests who use a screen reader hear it on the big map. It is not shown on the page. Leave it empty and they hear the name in grey.' : 'Leave it empty and guests see the line in grey.'}</p>
    <textarea id="${id}" data-ol="${esc(k)}" rows="2" translate="no" placeholder="${esc(olEng(k))}">${esc(olOwn(k, CM.lang))}</textarea></div>`;
}
function olEdit(t) {
  const k = t.dataset.ol, val = t.value, I = edC().i18n = edC().i18n || {}, shown = olOwn(k, CM.lang), keep = val.trim() !== '';
  for (const l of new Set([CM.lang, ...edLangs()])) {
    const o = I[l] || (keep ? (I[l] = {}) : null); if (!o) continue;
    if (l !== CM.lang && !(olOwn(k, l) === shown || olOwn(k, l) === '')) continue;   // a language with words of its own keeps them
    if (keep) o[k] = val; else delete o[k];
  }
  if (!keep) CM.olOpen.delete(k);   // emptied: the "+" again on the next drawing of the step
  cmQueue();
}
function cmHousePage(c) {
  const hp = c.files['house-page'], P = 'files/house-page';
  return `${CM.fd ? fdReviewsHTML() : rrHTML(hp)}<div class="grid">${cf('Summary', P + '/summary', hp.summary, { i18n: true })}${cf('Description', P + '/description', hp.description, { long: true, rows: 6, i18n: true })}
    ${cf('Rating (stars)', P + '/rating/stars', (hp.rating || {}).stars, { type: 'number', half: true })}${cf('Number of reviews', P + '/rating/count', (hp.rating || {}).count, { type: 'number', half: true })}
    ${cf('Listing link', P + '/url', hp.url, { type: 'url' })}${cf('Listing photos link', P + '/photosUrl', hp.photosUrl, { type: 'url' })}</div>
    <h3 class="cm-h">Highlights</h3><div class="cm-list">${(hp.highlights || []).map((h, i) => { const q = `${P}/highlights/${i}`, lab = cmId(q + '/iconlab');
      return cCard(q, edShown(h.t) || 'New highlight', edShown(h.s), `<div class="grid">${cf('Highlight', `${q}/t`, h.t, { i18n: true })}${cf('Detail', `${q}/s`, h.s, { i18n: true, long: true, rows: 2 })}</div>
        <div class="f full"><span class="lab" id="${lab}">Icon</span>${cIconPick(q + '/icon', ENG_FACT_ICON, h.icon, hgTone('blue'), FACT_NAME, lab)}<p class="hint">${ENG_FACT_ICON[h.icon] ? 'Tap it again to show the words alone.' : 'No icon: guests see the words alone.'}</p></div>
        <div><button class="btn small danger" type="button" data-cdel="${q}">Delete this highlight</button></div>`, null, hpDot(h)); }).join('')}</div>
    <button class="btn small cm-add" type="button" data-addit="${P}/highlights">+ Add a highlight</button>
    ${hp.beds ? `<h3 class="cm-h">Beds</h3>${cLines(P + '/beds', hp.beds, 'Add a bed')}` : ''}
    <h3 class="cm-h">Amenities</h3><div class="cm-list">${(hp.amenities || []).map((g, i) => cCard(`${P}/amenities/${i}`, edShown(g.t), cmCount((g.items || []).length, 'item', 'items'), `<div class="grid">${cf('Group title', `${P}/amenities/${i}/t`, g.t, { i18n: true })}</div>${cLines(`${P}/amenities/${i}/items`, g.items, 'Add an item')}`)).join('')}</div>
    <div class="f full cm-amfind"><label class="lab" for="cmAmQ">Add an amenity</label><input type="search" id="cmAmQ" autocomplete="off" placeholder="Dishwasher, cot, sea view…"><p class="hint">It goes into its group, in every language of the guide.</p><div class="am-res" id="cmAmRes" aria-live="polite"></div></div>
    <h3 class="cm-h">Photos</h3>${cPhotos(P + '/photos', hp.photos)}
    <h3 class="cm-h">Photos by room</h3>${(hp.tour || []).length ? `<div class="cm-list">${hp.tour.map((r, i) => { const n = (r.photos || []).length;
      return cCard(`${P}/tour/${i}`, edShown(r.room) || 'New room', cmCount(n, 'photo', 'photos'), `<div class="grid">${cf('Room name', `${P}/tour/${i}/room`, r.room, { i18n: true, attrs: ' data-i18nfill' })}</div>${hrSays(c, hp, r)}${cPhotos(`${P}/tour/${i}/photos`, r.photos)}
        <div><button class="btn small danger" type="button" data-cdel="${P}/tour/${i}">Delete this room</button></div>`, [i, hp.tour.length], '', { t: 'Guests do not see this room yet: add a photo.', c: n ? 'hg-ok' : '' }); }).join('')}</div>` : ''}
    <button class="btn small cm-add" type="button" data-hraddopen aria-expanded="${!!CM.hrAdd}" aria-controls="hrAdd">+ Add a room</button>${CM.hrAdd ? hrAddHTML(hp.tour || []) : ''}`;
}
// What the guide already says of a room (Yohann, 8 Dec 2026, his point 9; the builder's roomSays in start.js): the beds the
// house page lists for it and the things of its part in the house guide (its line under the title and "Also in ..."), in
// the language being edited. A quiet line under the room's name, absent when the guide says nothing of it. Changed where
// they live: the beds here, the things in House guide.
function hrSays(c, hp, r) {
  const nm = edShown(r.room || {}).trim(); if (!nm) return '';
  const k = HGR.kindOf({ c: catOf(nm) }), b = ((((c.files || {}).message || {}).blocks) || []).find(x => x && x.id === k);
  const beds = (hp.beds || []).map(x => String(edIs18(x) ? edShown(x) : x || '')).map(l => l.match(/^([^:]+):\s*(.+)$/)).filter(m => m && HGR.bare(m[1]) === HGR.bare(nm)).map(m => m[2]);
  const things = b ? [edShown(b.sub || {}), String(edShown(b.body || {})).replace(/^[^:]*:\s*/, '').replace(/\.\s*$/, '')].map(x => String(x || '').trim()).filter(Boolean).join(', ') : '';
  const said = [...beds, things].filter(Boolean).join(' · ');
  return said ? `<p class="rm-says hr-says"><span>Your guide already says:</span> <span translate="no">${esc(said)}</span></p>` : '';
}
// The house page's facts (3 Dec 2026, the audit's gap 7): each its icon from the guide's one table (engine/src/modules/house/
// icons.js FACT_ICON, pasted by build.py as ENG_FACT_ICON), drawn on the guide's blue as the page draws it; the icon picked
// again goes, and the fact shows its words alone (house/README.md rule 23).
const FACT_NAME = { pool: 'Pool', flame: 'Barbecue', desk: 'Workspace', view: 'View' };
const hpDot = h => { const c = hgTone('blue'), svg = ENG_FACT_ICON[h.icon]; return svg ? `<span class="hg-dot" style="--cc:${c.bg};--ci:${c.fg}" aria-hidden="true">${svg}</span>` : '<span class="hg-dot hp-none" aria-hidden="true"></span>'; };
// "+ Add a room" (house/README.md rule 24): the builder's names for rooms (HR_ROOMS, the generator's words in six languages),
// numbered when the guide has that room already ("Bedroom 4", as the builder numbers them), then one the host names. A room
// is { room, photos } as the generator writes it; guests see it once it has a photo.
function hrName(tour, x) {
  const L0 = edLangs()[0] || 'en', b = x.t[L0] || x.t.en, rx = new RegExp('^' + b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?: (\\d+))?$', 'i');
  const ns = tour.map(r => String(((r && r.room) || {})[L0] || '').trim().match(rx)).filter(Boolean).map(m => +(m[1] || 1));
  return ns.length ? Math.max(...ns) + 1 : 0;
}
function hrAddHTML(tour) {
  const say = (x, n) => `${x.t[UIL] || x.t.en}${n ? ' ' + n : ''}`;
  return `<div class="rb-add" id="hrAdd"><p class="hint">Tap a room to add it with its name in every language. Then add its photos.</p><div class="rb-ready">${HR_ROOMS.map((x, i) => `<button class="rb-k hr-k" type="button" data-hradd="${i}"><b translate="no">${esc(say(x, hrName(tour, x)))}</b></button>`).join('')}
    <button class="rb-k rb-own hr-k" type="button" data-hradd=""><b>Another room</b><small>You type its name.</small></button></div></div>`;
}
function hrAddRoom(k) {
  const hp = (edF() || {})['house-page']; if (!hp) return;
  const tour = hp.tour = Array.isArray(hp.tour) ? hp.tour : [], x = k === '' ? null : HR_ROOMS[+k]; if (k !== '' && !x) return;
  const n = x ? hrName(tour, x) : 0, room = Object.fromEntries(edLangs().map(l => [l, x ? `${x.t[l] || x.t.en}${n ? ' ' + n : ''}` : '']));
  tour.push({ room, photos: [] });
  const P = `files/house-page/tour/${tour.length - 1}`; CM.open.add(P); CM.hrAdd = false; cmQueue(); render();
  setTimeout(() => { const c = document.querySelector(`details.cmi[data-open="${P}"]`); if (!c) return; c.scrollIntoView({ block: 'start' }); const f = x ? c.querySelector('.cm-file') : document.getElementById(cmId(P + '/room')); if (f) f.focus({ preventScroll: true }); }, 0);
}
// Amenities from the builder's list (engine/src/amenities.json), already named in every language: into the group of the
// same name (Ca La Kimberly's own groups too), or a new group at its place in the list's order.
const cmAmHas = (hp, x) => (hp.amenities || []).some(g => (g.items || []).some(i => Object.values(x.t).includes(edShown(i))));
function cmAmSearch() {
  const box = document.getElementById('cmAmRes'), inp = document.getElementById('cmAmQ'), hp = (edF() || {})['house-page']; if (!box || !inp || !hp) return;
  const q = amFold(inp.value); if (q.length < 2) { box.innerHTML = ''; return; }
  const hits = AMENS.items.filter(x => !amOld(x) && !cmAmHas(hp, x) && [...Object.values(x.t), ...(x.k ? x.k.split(',') : [])].some(w => amFold(w).includes(q))).slice(0, 10);
  box.innerHTML = hits.length ? hits.map(x => `<button class="btn small" type="button" data-amput="${esc(x.id)}" translate="no">+ ${esc(amT(x.t))}</button>`).join('') : '<p class="hint">Not in the list: add it as a line in one of the groups above.</p>';
}
function cmAmPut(id) {
  const x = AM_BY[id], hp = (edF() || {})['house-page']; if (!x || !hp || cmAmHas(hp, x)) return;
  const L = o => Object.fromEntries(edLangs().map(l => [l, o.t[l] || o.t.en])), G = AMENS.groups.find(g => g.id === x.g), list = hp.amenities = hp.amenities || [];
  let gi = list.findIndex(g => Object.values(G.t).includes(edShown(g.t)));
  if (gi < 0) { const order = AMENS.groups.map(g => g.id), at = list.findIndex(g => order.indexOf((AMENS.groups.find(o => Object.values(o.t).includes(edShown(g.t))) || {}).id) > order.indexOf(G.id)); gi = at < 0 ? list.length : at; list.splice(gi, 0, { t: L(G), items: [] }); }
  list[gi].items.push(L(x)); CM.open.add(`files/house-page/amenities/${gi}`);
}
// A list item out of the house page: its line leaves its group, as the line's own × does (a group left empty stays).
function cmAmDrop(id) {
  const x = AM_BY[id], hp = (edF() || {})['house-page']; if (!x || !hp) return;
  for (const g of hp.amenities || []) if (Array.isArray(g.items)) g.items = g.items.filter(i => !Object.values(x.t).includes(edShown(i)));
}
/* --- Read my listing again (backlog 8, 8 Dec 2026: first slice; texts, counts, times and rules are not re-read yet) ---
   At the top of the house page of a built guide (never a first draft), when it has a listing link: /api/listing's first
   stage ('page', no paid service) reads the listing again, and what differs from the guide is offered, one row each, for
   the host to tick: the rating (ticked), the photos no read has brought before (ticked; none offered when the answers hold
   no listingPhotos, since we could not tell new from old), list amenities the guide lacks (ticked), list amenities the
   listing no longer has (not ticked: the host may have added them). Lines of the host's own are never touched, nor the
   texts. "Update my guide" writes the ticked rows into the draft; each photo is copied into the guide's storage as the
   editor's own upload does, into the room its caption names, else the gallery. Every photo offered is then remembered in
   the house page's `listed` (its file name), the ones turned down too, so the next read offers it no more; one that could
   not be copied is not, and is said. The card's state is in memory only: leaving the step brings the idle card back. */
const RR = { st: '', msg: '', d: null, tick: {}, n: 0, busy: false };
const RR_IDLE = 'This checks the rating, the photos and what the place offers. Your texts stay as you wrote them.';
const rrUrl = hp => { const u = cleanLink((hp && hp.url) || ((edF() || {}).house || {}).listing || ''); return u && !linkProblem(u) ? u : ''; };
const rrBare = s => String(s || '').split(/[?#]/)[0], rrFile = s => rrBare(s).split('/').pop();
const rrSide = r => r.count ? `${numUI(r.stars, 2)} (${r.count === 1 ? '1 review' : r.count + ' reviews'})` : numUI(r.stars, 2);
// What the listing says that the guide does not: null when nothing.
function rrDiff(d, hp) {
  const x = {}, ans = (typeof GUIDE !== 'undefined' && GUIDE && GUIDE.answers) || {}, r = d.rating || {}, old = hp.rating || {};
  if (+r.avg > 0 && (+old.stars !== +r.avg || (r.count != null && +old.count !== +r.count))) x.rating = { from: old.stars ? { stars: +old.stars, count: +old.count || 0 } : null, to: { stars: +r.avg, count: +r.count || 0 } };
  if (Array.isArray(ans.listingPhotos) && Array.isArray(d.photos)) {
    const known = new Set(ans.listingPhotos.map(rrFile)), listed = new Set(Array.isArray(hp.listed) ? hp.listed : []), seen = new Set();   // by file name: the same picture may come under another folder of the listing site's picture server
    const ph = d.photos.map((s, i) => ({ src: rrBare(s), cap: String((d.photoCaps || [])[i] || ''), kind: String((d.photoRooms || [])[i] || '') }))
      .filter(p => p.src && !known.has(rrFile(p.src)) && !listed.has(rrFile(p.src)) && !seen.has(rrFile(p.src)) && seen.add(rrFile(p.src))).slice(0, 20);
    if (ph.length) x.photos = ph;
  }
  const ids = amenFromListing(d).filter(id => AM_BY[id]), on = new Set(ids);
  const add = ids.filter(id => !amOld(AM_BY[id]) && !cmAmHas(hp, AM_BY[id]));
  const drop = (d.amenityItems || []).length ? AMENS.items.filter(a => !amOld(a) && !on.has(a.id) && cmAmHas(hp, a)).map(a => a.id) : [];
  if (add.length) x.add = add;
  if (drop.length) x.drop = drop;
  return Object.keys(x).length ? x : null;
}
function rrInner(hp) {
  const act = RR.st === 'busy' ? '<span class="rr-busy"><span class="spin dark" aria-hidden="true"></span><span>Reading your listing…</span></span>' : '<button class="btn small" type="button" data-rr="go">Read my listing again</button>';
  if (RR.st !== 'diff') return `<b class="rr-h">Changed something on your listing?</b><div class="rr-act">${act}</div><p class="hint">${esc(RR.msg || RR_IDLE)}</p>`;
  const x = RR.d, names = ids => `<span translate="no">${esc(ids.map(id => amT(AM_BY[id].t)).join(', '))}</span>`;
  const row = (k, words, more = '') => `<label class="rr-row"><input type="checkbox" data-rrt="${k}"${RR.tick[k] ? ' checked' : ''}><span>${words}</span></label>${more}`;
  return `<b class="rr-h">Changed something on your listing?</b><div class="rr-rows">
    ${x.rating ? row('rating', esc(x.rating.from ? `Rating: ${rrSide(x.rating.from)} → ${rrSide(x.rating.to)}` : `Rating: ${rrSide(x.rating.to)}`)) : ''}
    ${x.photos ? row('photos', esc(x.photos.length === 1 ? '1 new photo' : `${x.photos.length} new photos`), `<div class="rr-thumbs">${x.photos.map(p => `<img src="${esc(p.src)}?im_w=240" alt="" loading="lazy" width="56" height="56">`).join('')}</div>`) : ''}
    ${x.add ? row('add', `<span>New on your listing:</span> ${names(x.add)}`) : ''}
    ${x.drop ? row('drop', `<span>No longer on your listing:</span> ${names(x.drop)}`) : ''}</div>
    <div class="cm-row"><button class="btn small primary" type="button" data-rr="apply"${RR.busy ? ' disabled' : ''}>Update my guide</button><button class="btn small" type="button" data-rr="no"${RR.busy ? ' disabled' : ''}>Not now</button></div>`;
}
const rrHTML = hp => CM.on && !CM.fd && rrUrl(hp) ? `<div class="cm-found rr" id="rrCard" aria-live="polite">${rrInner(hp)}</div>` : '';
function rrDraw() { const el = document.getElementById('rrCard'), hp = (edF() || {})['house-page']; if (el && hp) el.innerHTML = rrInner(hp); }
const rrIdle = (msg = '') => { RR.n++; Object.assign(RR, { st: '', msg, d: null, tick: {} }); };
async function rrRead() {
  const hp = (edF() || {})['house-page'], url = rrUrl(hp); if (!url || RR.st === 'busy' || RR.busy) return;
  const my = ++RR.n; Object.assign(RR, { st: 'busy', msg: '', d: null }); rrDraw();
  let d = null;
  try { d = await Promise.race([listingAsk({ url, stage: 'page' }), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 30000))]); } catch (e) { d = null; }
  if (my !== RR.n) return;   // the host left the step meanwhile
  if (!d || !d.ok) { RR.st = ''; RR.msg = d && d.need === 'link' ? 'This link no longer opens your listing. Check the listing link below.' : 'We could not read your listing this time. Try again in a moment.'; return rrDraw(); }
  const x = rrDiff(d, (edF() || {})['house-page'] || {});
  if (!x) { RR.st = ''; RR.msg = 'Your guide already has what your listing says.'; return rrDraw(); }
  Object.assign(RR, { st: 'diff', d: x, tick: { rating: !!x.rating, photos: !!x.photos, add: !!x.add, drop: false } }); rrDraw();
}
// The room a listing photo belongs to: the room of the house page named as its caption (or its kind of room), in any language.
const rrRoom = (tour, p) => tour.findIndex(r => [p.cap, p.kind !== 'Other' ? p.kind : ''].some(w => w && Object.values((r && r.room) || {}).some(n => sameRoom(n, w))));
async function rrApply() {
  const x = RR.d, t = { ...RR.tick }; if (!x || RR.busy) return;
  const H = () => (edF() || {})['house-page'] || {};
  RR.busy = true; rrDraw();
  if (t.rating && x.rating) H().rating = { ...(H().rating || {}), stars: x.rating.to.stars, ...(x.rating.to.count ? { count: x.rating.to.count } : {}) };
  if (t.add && x.add) x.add.forEach(cmAmPut);
  if (t.drop && x.drop) x.drop.forEach(cmAmDrop);
  let failed = 0;
  if (x.photos) {
    const done = [];
    if (t.photos) {
      setSave('busy', 'Copying your photos…');
      for (const p of x.photos) {
        try {
          const name = await edUpload(await edLoad(p.src + '?im_w=1200'), 'photo'), hp = H(), tour = Array.isArray(hp.tour) ? hp.tour : [], i = rrRoom(tour, p);
          if (i >= 0) (tour[i].photos = Array.isArray(tour[i].photos) ? tour[i].photos : []).push(name); else (hp.photos = Array.isArray(hp.photos) ? hp.photos : []).push(name);
          done.push(rrFile(p.src));
        } catch (e) { failed++; }   // not copied: not remembered either, so the next read offers it again
      }
    } else done.push(...x.photos.map(p => rrFile(p.src)));   // turned down: never offered again
    const hp = H(); hp.listed = [...new Set([...(Array.isArray(hp.listed) ? hp.listed : []), ...done])];
  }
  RR.busy = false; rrIdle(failed ? (failed === 1 ? '1 photo could not be copied. Try again later.' : `${failed} photos could not be copied. Try again later.`) : '');
  cmQueue(); render(); toast('Updated. Publish your changes when you are ready.');
}
document.addEventListener('click', e => { const b = CM.on && e.target.closest && e.target.closest('[data-rr]'); if (!b) return;
  if (b.dataset.rr === 'go') rrRead(); else if (b.dataset.rr === 'apply') rrApply(); else if (b.dataset.rr === 'no' && !RR.busy) { rrIdle(); rrDraw(); } });
document.addEventListener('change', e => { const t = e.target; if (CM.on && t.dataset && t.dataset.rrt) RR.tick[t.dataset.rrt] = t.checked; });
addEventListener('hashchange', () => { if (location.hash.split('?')[0] !== '#housepage' && !RR.busy) rrIdle(); });   // another step: the idle card when the host comes back
document.addEventListener('input', e => { if (e.target.id === 'cmAmQ') cmAmSearch(); });
// The house guide (engine/src/modules/info/README.md): the times of the stay, then its parts. The two times live once, in
// the house's facts: Home shows the check-out time and the Check-out part starts with both (rule 14), so no line of the
// part repeats them. Guests see a part only once it has words (rule 11; INFO.partShown is the guide's own rule, pasted by
// build.py): a part they do not see says so on its row. A host makes here everything a house guide can have (rules 20 to
// 24, 3 Dec 2026): a part added from the known ones (HG_PARTS, the generator's own table and words) or named, deleted, its
// icon and colour, a few sentences, its lines (each can move to another part), its photos, its buttons to other pages.
const HG = 'files/message/blocks';
const ICON_NAME = { sofa: 'Sofa', desk: 'Desk', washer: 'Washing machine', home: 'House', wifi: 'Wi-Fi', bed: 'Bed', kitchen: 'Kitchen', trash: 'Bin', drop: 'Drop', thermo: 'Thermometer', pool: 'Pool', flame: 'Flame', box: 'Box', key: 'Key', car: 'Car' };
const TONE_NAME = { blue: 'Blue', green: 'Green', red: 'Red', orange: 'Orange', yellow: 'Yellow', wine: 'Wine', ink: 'Dark' };
// A tone's colour in the guide's colour world (INFO.toneOf names its token; app.css may give it as another, ENG_TONE_VAR),
// and the colour of an icon on it, as the guide draws it (app.css .dot: white; on the warm colour, --on-warm).
function hgTone(k) {
  const tok = worldTok(edWorldNow()); let n = INFO.toneOf(k).slice(4, -1);
  for (let i = 0; i < 3 && !tok[n] && ENG_TONE_VAR[n]; i++) n = ENG_TONE_VAR[n];
  return { bg: tok[n] || '#888', fg: k === 'orange' ? tok['--on-warm'] || '#fff' : '#fff' };
}
// An icon to pick, drawn as the guide draws it on its colour: the house guide's parts today; shared, so that another
// module's card (the house page's highlights) can offer its own icons the same way. The click writes the icon's key at
// path (data-icopick); col: { bg, fg }, the colour it is drawn on; names: each icon's name for a screen reader and a tooltip.
function cIconPick(path, icons, cur, col, names, labelId) {
  return `<div class="cm-icons" role="group" aria-labelledby="${labelId}">${Object.entries(icons).map(([k, svg]) => `<button class="cm-ico" type="button" data-icopick="${esc(path)}" data-v="${esc(k)}" aria-pressed="${cur === k}" aria-label="${esc(names[k] || k)}" title="${esc(names[k] || k)}" style="--cc:${col.bg};--ci:${col.fg}">${svg}</button>`).join('')}</div>`;
}
// Swatches of the tones a part may take (INFO.TONES), in the guide's colour world.
const cTonePick = (path, cur, labelId) => `<div class="rb-cols" role="group" aria-labelledby="${labelId}">${INFO.TONES.map(k => `<button class="rb-col" type="button" data-tonepick="${esc(path)}" data-v="${k}" aria-pressed="${cur === k}" style="--sw:${hgTone(k).bg}" title="${esc(TONE_NAME[k])}"><span class="sr">${esc(TONE_NAME[k])}</span></button>`).join('')}</div>`;
const hgDot = b => { const c = hgTone(b.tone); return `<span class="hg-dot" style="--cc:${c.bg};--ci:${c.fg}" aria-hidden="true">${ENG_GUIDE_ICON[b.icon] || ''}</span>`; };
// A section guests can be sent to from a part: live and switched on (README.md, rule 23).
const hgSecOn = id => { const r = cmSecRow(edC(), id); return !!r && r.status === 'live' && cmOnSec(id); };
const hgShown = (b, h) => INFO.partShown(b, h, hgSecOn);
// A part's buttons: one chip per page of the guide guests can open (its name as guests read it, never the house guide
// itself), then the directions to the house. A button to a page switched off since stays ticked, and is said hidden.
function hgLinksHTML(P, b) {
  const ls = b.links || [], has = id => ls.some(l => INFO.sectionOf(l) === id), lab = cmId(P + '/linkslab');
  const secs = (((edC().files || {}).sections || {}).sections || []).filter(r => r.id !== 'message' && (hgSecOn(r.id) || has(r.id))), off = secs.some(r => has(r.id) && !hgSecOn(r.id));
  return `<div class="f full"><span class="lab" id="${lab}">Buttons to other pages</span><p class="hint">Guests tap a button to open that page of the guide. Directions opens the way to the house in Google Maps.</p>
    <div class="chips" role="group" aria-labelledby="${lab}">${secs.map(r => `<button class="chip" type="button" data-hglink="${P}" data-sec="${esc(r.id)}" aria-pressed="${has(r.id)}"><span translate="no">${esc(r.labelKey ? engT(r.labelKey) : r.id)}</span></button>`).join('')}<button class="chip" type="button" data-hglink="${P}" data-sec="" aria-pressed="${ls.some(l => !!l.dir)}"><span translate="no">${esc(engT('directions'))}</span></button></div>
    ${off ? '<p class="hint">Guests do not see a button to a page that is switched off.</p>' : ''}</div>`;
}
// The other parts a line can move to, by their titles.
const hgMoveTo = (blocks, i) => blocks.map((x, k) => [k, edShown(x.title) || x.id]).filter(([k]) => k !== i);
// A part's summary line: its lines and photos, and whether it has a text and buttons.
function hgMeta(b, h) {
  const n = (b.links || []).length, lines = INFO.partItems(b, h).filter(x => String(edShown(x) || (typeof x === 'string' ? x : '')).trim()).length;
  return [cmCount(lines, 'line', 'lines'), cmCount((b.photos || []).length, 'photo', 'photos'), ...(String(edShown(b.body || {})).trim() ? ['text'] : []), ...(n ? [cmCount(n, 'button', 'buttons')] : [])].join(' · ');
}
function cmHouseGuide(c) {
  const h = (c.files || {}).house || {}, blocks = ((c.files || {}).message || {}).blocks || [];
  return `<div class="grid">${cf('Check-in time', 'files/house/checkin', h.checkin || '', { type: 'time', half: true })}${cf('Check-out time', 'files/house/checkout', h.checkout || '', { type: 'time', half: true })}</div>
    <p class="hint">Guests read these two times on the home page and at the top of the Check-out part. Change them here only.</p>
    ${CM.fd ? fdKnownHTML(c) + howTipsHTML() + (c.files['house-page'] ? '' : fdReviewsHTML()) : ''}
    <h3 class="cm-h">Parts of the house guide</h3><p class="hint">To add a tip, such as how the heating or the TV works, open its room and use “Add a line”.</p><p class="hint">Guests see a part once it has some text, a line or a button. Photos alone are not enough.</p><div class="cm-list">${blocks.map((b, i) => { const P = `${HG}/${i}`;
      return cCard(P, edShown(b.title) || 'New part', hgMeta(b, h),
        `<div class="grid">${cf('Title', P + '/title', b.title, { i18n: true, attrs: ' data-i18nfill' })}${cf('Line under the title', P + '/sub', b.sub, { i18n: true, ph: 'TV, games, heating' })}</div>
        <div class="f full"><span class="lab" id="${cmId(P + '/iconlab')}">Icon</span>${cIconPick(P + '/icon', ENG_GUIDE_ICON, b.icon, hgTone(b.tone), ICON_NAME, cmId(P + '/iconlab'))}</div>
        <div class="f full"><span class="lab" id="${cmId(P + '/tonelab')}">Colour</span>${cTonePick(P + '/tone', b.tone, cmId(P + '/tonelab'))}</div>
        <div class="f full"><span class="lab">Photos</span>${cPhotos(P + '/photos', b.photos)}</div>
        ${cf('A few sentences (optional)', P + '/body', b.body, { i18n: true, long: true, rows: 3, attrs: ' data-i18nfill', hint: 'Shown above the lines. A blank line starts a new paragraph.' })}
        <div class="f full"><span class="lab">What guests need to know</span>${INFO.stayTimes(b, h).length ? `<p class="hint">The check-in and check-out times come first, by themselves.</p>` : ''}${cLines(P + '/items', b.items, 'Add a line', { move: hgMoveTo(blocks, i) })}</div>
        ${hgLinksHTML(P, b)}
        <div><button class="btn small danger" type="button" data-cdel="${P}">Delete this part</button></div>`, [i, blocks.length],
        hgDot(b), { t: 'Guests do not see this part yet: add some text, a line or a button.', c: hgShown(b, h) ? 'hg-ok' : '' }); }).join('')}</div>
    <button class="btn small cm-add" type="button" data-hgaddopen aria-expanded="${!!CM.hgAdd}" aria-controls="hgAdd">+ Add a part</button>${CM.hgAdd ? hgAddHTML(blocks) : ''}`;
}
// The known parts this guide does not have yet, each its icon in its colour and its title in the maker's language, then
// "Something else".
function hgAddHTML(blocks) {
  const have = new Set(blocks.map(b => b.id)), say = o => (o && (o[UIL] || o.en)) || '';
  return `<div class="rb-add" id="hgAdd"><p class="hint">Tap a part to add it with its title in every language. You can change it after.</p><div class="rb-ready hg-ready">${HG_PARTS.parts.filter(x => !have.has(x.id)).map(x => `<button class="rb-k hg-k" type="button" data-hgadd="${x.id}">${hgDot(x)}<b translate="no">${esc(say(x.title))}</b></button>`).join('')}
    <button class="rb-k rb-own hg-k" type="button" data-hgadd="">${hgDot(HG_PARTS.own)}<span><b>Something else</b><small>You type its title.</small></span></button></div></div>`;
}
// A part added: a known one with its icon, colour and title in the guide's languages, or one the host names (id part-<n>).
// Getting here goes first and the rest before the Check-out part, as the generator orders them. It opens, its first line
// (or its title, for a part the host names) ready to type.
function hgAddPart(id) {
  const msg = edF().message = edF().message || {}, a = msg.blocks = msg.blocks || [], ids = new Set(a.map(b => b.id)), x = id ? HG_PARTS.parts.find(p => p.id === id) : null;
  if (id && (!x || ids.has(id))) return;
  let k = id; if (!k) { let n = 1; while (ids.has('part-' + n)) n++; k = 'part-' + n; }
  const at = k === 'arrival' ? 0 : k !== 'checkout' && ids.has('checkout') ? a.findIndex(b => b.id === 'checkout') : a.length;
  a.splice(at, 0, { id: k, icon: (x || HG_PARTS.own).icon, tone: (x || HG_PARTS.own).tone, title: L6(x ? x.title : ''), items: [L6('')] });
  hgShiftOpen(at, 1); const P = `${HG}/${at}`; CM.open.add(P); CM.hgAdd = false; cmQueue(); render();
  setTimeout(() => { const c = document.querySelector(`details.cmi[data-open="${P}"]`); if (!c) return; c.scrollIntoView({ block: 'start' }); const f = document.getElementById(cmId(P + (x ? '/items/0' : '/title'))); if (f) f.focus({ preventScroll: true }); }, 0);
}
// The parts' open cards follow them when one is put in before them.
function hgShiftOpen(at, by) {
  const rx = new RegExp('^' + HG + '/(\\d+)(/.*)?$');
  CM.open = new Set([...CM.open].map(k => { const m = k.match(rx); return m && +m[1] >= at ? `${HG}/${+m[1] + by}${m[2] || ''}` : k; }));
}
// A line moved to another part, with all its languages, at the end of that part's lines; that part opens.
function hgMoveLine(p, to) {
  const q = edPath(p), j = q[q.length - 1], from = edGet(edC(), q.slice(0, -1)), dest = (edGet(edC(), edPath(HG)) || [])[+to];
  if (!Array.isArray(from) || !dest || from === dest.items || j >= from.length) return;
  const [it] = from.splice(j, 1); (dest.items = dest.items || []).push(it);
  CM.open.add(`${HG}/${+to}`); cmQueue(); render(); toast(`Moved to ${edShown(dest.title) || dest.id}.`);
}
// A button to a page of the guide (sec: its id), or the directions to the house (sec ''), added or taken off.
function hgLinkToggle(P, sec) {
  const b = edGet(edC(), edPath(P)); if (!b) return;
  const ls = b.links || [], i = ls.findIndex(l => sec ? INFO.sectionOf(l) === sec : !!l.dir);
  if (i >= 0) ls.splice(i, 1);
  else if (sec) { const r = cmSecRow(edC(), sec); ls.push({ labelKey: (r && r.labelKey) || sec, href: '#s/' + sec }); }
  else ls.push({ labelKey: 'directions', dir: true });
  if (ls.length) b.links = ls; else delete b.links;
}
// The note leaves a part's row, or comes back, as the host types: the step is not drawn again while typing.
function hgMark(path) {
  const m = path.match(/^files\/message\/blocks\/\d+/), n = m && document.querySelector(`details.cmi[data-open="${m[0]}"] summary .pl-hid`);
  if (n) n.classList.toggle('hg-ok', hgShown(edGet(edC(), edPath(m[0])), (edC().files || {}).house || {}));
}
// The step Wi-Fi: the network's name and the password at once, in the order a host reads them on the router, with nothing
// to press first. Other networks share the password; a note for guests ("Best inside the house") only matters once there
// are several. Guests get the Wi-Fi fact and its sheet once there is a password and a named network (the guide's own
// rule: engine/src/modules/house/plan.js wifiShown), so a half-typed Wi-Fi never reaches them.
function cmWifi(c) {
  const w = (c.private || {}).wifi || {}, nets = (w.networks || []).length ? w.networks : [{}], W = 'private/wifi', many = nets.length > 1;
  const note = (n, i, half) => cf('Note for guests', `${W}/networks/${i}/label`, n.label, { i18n: true, half, ph: 'Best inside the house' });
  return `<div class="grid">${cf('Network name', `${W}/networks/0/ssid`, nets[0].ssid, { half: true })}${cf('Password', `${W}/password`, w.password, { half: true })}${many ? note(nets[0], 0, false) : ''}</div>
    <p class="hint">Guests see it in the guide, so use your guest network if you have one.</p>
    <p class="hint">To check it, open the preview, tap Wi-Fi and scan the code with your phone.</p>
    ${nets.slice(1).map((n, k) => `<div class="cm-sub"><div class="grid">${cf('Network name', `${W}/networks/${k + 1}/ssid`, n.ssid, { half: true })}${note(n, k + 1, true)}</div>
      <div><button class="btn small danger" type="button" data-cdel="${W}/networks/${k + 1}">Remove this network</button></div></div>`).join('')}
    ${many ? '<p class="hint">Every network here uses this password.</p>' : ''}
    <button class="btn small cm-add" type="button" data-addnet>+ Add a network</button>`;
}
// The five kinds the builder asks about (src.html, rubbishPlan) and the generator writes, in its order.
const ED_BINS = [['organic', 'Organic'], ['packaging', 'Packaging'], ['paper', 'Paper'], ['glass', 'Glass'], ['rest', 'General waste']];
// How rubbish is collected, as the builder asks it (src.html, rubbishMode). The words are the answer's own, kept as they are.
const RUB_MODES = ['Shared containers in the street', 'Bins collected at the house', 'A mix of both'];
const rubAtHouse = m => /house|mix/i.test(m || '');
// The file, its section row (first among the house's sections, as the generator puts it) and its switch, made with the
// host's first answer here, for a guide built without one (the question skipped in the builder). The file is the one the
// generator writes for that answer with no day ticked (engine/scripts/generate-site.py, the rubbish block), from the same
// default texts (engine/scripts/garbage-defaults.json, pasted by build.py as RUB_DEFAULTS), in the guide's languages.
function cmRubEnsure(mode) {
  const f = edF(); if (f.garbage || !RUB_MODES.includes(mode)) return f.garbage;
  const D = RUB_DEFAULTS, pick = o => Object.fromEntries(edLangs().map(l => [l, o[l] || o.en])), cont = /container|mix/i.test(mode) && !rubAtHouse(mode);
  f.garbage = { _doc: 'Made in the editor from what the host said about rubbish. Not researched. fractions: the kinds, each with its collection mornings (days; all seven: it goes out every evening), inside (kept in the house: never goes out, its bin is where), bin (a key of bins, the names the host typed), color (one of the palette of engine/src/modules/garbage/colors.js). containers: the host\'s street containers. items: places on the guide\'s map; one whose id is a kind\'s is that kind\'s, any other is a row with its hours at the end of the page (a recycling centre). centre: a paragraph on the recycling centre, nothing shown while empty. Rules: engine/src/modules/garbage/README.md.',
    mode, collectionTime: '', bins: {},
    fractions: ED_BINS.map(([id]) => ({ id, bin: 'street', days: [], name: pick(D.names[id]), examples: pick(D.examples_street[id] || D.examples[id]) })),
    steps: (cont ? D.steps_containers : D.steps_home).map(pick), missed: pick(cont ? D.missed_containers : D.missed_home), containers: [], items: [] };
  const ss = (f.sections = f.sections || { sections: [] }).sections = f.sections.sections || [];
  if (!ss.some(x => x.id === 'garbage')) { const at = ss.findIndex(x => x.id === 'message'), hs = ss.findIndex(x => x.id === 'house'); ss.splice(at >= 0 ? at : hs + 1, 0, { id: 'garbage', group: 'house', kind: 'garbage', labelKey: 'garbage', status: 'live', color: 'glass', mapLabelKey: 'glassChip' }); }
  const site = edC().site = edC().site || {}; site.modules = { ...(site.modules || {}), garbage: true };
  return f.garbage;
}
// Bins collected at the house, and no day ticked yet: the guide would tell guests to use the street containers.
const rubNoDays = g => !!g && rubAtHouse(g.mode) && !(g.fractions || []).some(x => (x.days || []).length);
// A place's pin on the map (start.js, pinMapHTML), in place of the Google Maps link field (1 Dec 2026): the pin is kept as the
// place's lat and lng; a link pasted before stays until a pin is put, and gives its position when it holds one.
const cmRubPinOf = ct => !ct ? null : pinOk(+ct.lat, +ct.lng) && ct.lat != null ? { lat: +ct.lat, lng: +ct.lng } : pinOfLink(ct.map);
function cmRubPin(j) {
  const at = () => (((edF().garbage || {}).containers) || [])[j], h = () => edF().house || {};
  return pinMapHTML('rb' + j, { get: () => cmRubPinOf(at()), near: () => (pinOk(+h().lat, +h().lng) ? { lat: +h().lat, lng: +h().lng } : null), link: () => !cmRubPinOf(at()) && /^https?:/.test((at() || {}).map || ''),
    put: pin => { const ct = at(); if (!ct) return; if (pin) { ct.lat = pin.lat; ct.lng = pin.lng; } else { delete ct.lat; delete ct.lng; } delete ct.map; cmQueue(); render(); } });
}
/* --- Rubbish in one shape (3 Dec 2026, engine/src/modules/garbage/README.md rules 16 to 19): a host makes here everything a
   rubbish page can have. Each kind: its name, how it leaves the house (collected, a street container, kept in the house),
   its days ("Every day": it goes out every evening), its bin's name (kinds may share a bin) or where in the house it is
   kept, its bin's colour (the guide's palette, RUB_COLORS), what goes in it. Kinds are added from a short list of ready
   ones (RUB_DEFAULTS.ready, the generator's own texts) or typed, and deleted. Places (a recycling centre): a name, a few
   words, a pin, opening hours, the one kind it takes. --- */
const RUB_HOW = [['house', 'Collected at the house'], ['street', 'Taken to a container in the street'], ['inside', 'Kept in the house']];
const RUB_COLOR_NAME = { brown: 'Brown', yellow: 'Yellow', blue: 'Blue', green: 'Green', grey: 'Grey', black: 'Black', red: 'Red', orange: 'Orange' };
// How a kind leaves the house: kept in it; collected (a day ticked, or the host just chose it, or no day ticked anywhere yet in
// a guide collected at the house); else a street container, as guests are told (a kind with no day).
const rubHow = (g, f, P) => f.inside ? 'inside' : (f.days || []).length || CM.rubHouse.has(P) || rubNoDays(g) ? 'house' : 'street';
const rubUsers = (g, k) => (g.fractions || []).filter(x => x.bin === k);
// The key a kind's bin name is typed into: its own bin when the guide names it, else a new one (made at the first letter
// typed, rubBinUse), never another kind's.
function rubKey(g, f) {
  const B = g.bins || {}; if (f.bin && B[f.bin]) return f.bin;
  let k = (f.inside ? 'in-' : 'bin-') + String(f.id).replace(/[^a-z0-9-]/gi, '').toLowerCase(), n = 1;
  while (B[k + (n > 1 ? '-' + n : '')] || (g.fractions || []).some(x => x !== f && x.bin === k + (n > 1 ? '-' + n : ''))) n++;
  return k + (n > 1 ? '-' + n : '');
}
// The first letter typed into a bin's name: the bin exists (empty in every language of the guide, so the typing fills them
// all as any field does, edEdit) and the kind goes in it.
function rubBinUse(t) {
  const f = edGet(edC(), edPath(t.dataset.rubbin)), g = edF().garbage, k = t.dataset.p.split('/').pop(); if (!f || !g) return;
  g.bins = g.bins || {}; if (!g.bins[k]) g.bins[k] = L6(''); f.bin = k;
}
// A bin typed with its article ("the small brown bin") is kept the three ways the guide says a bin (the guide's own rule,
// engine/src/modules/garbage/words.js, rubbish rule 20): its name alone (bins), with its article (binsThe) and where a kind
// goes (binsIn), so guests read full sentences ("in the small brown bin", "The red bin goes out every evening."). Typed
// with no article, the guide keeps to the name. Each is written as any typed text (edEdit: the language being edited, and
// the languages not translated yet). Never for a place in the house ("in the kitchen").
function rubBinWords(t) {
  const f = edGet(edC(), edPath(t.dataset.rubbin)), g = edF().garbage, k = t.dataset.p.split('/').pop(), o = g && (g.bins || {})[k];
  if (!f || !o || f.inside) return;
  const typed = t.value, w = RUB_WORDS.binForms(typed, CM.lang);
  for (const l of Object.keys(o)) if (o[l] === typed) o[l] = w.name;
  for (const [map, val] of [['binsThe', w.the], ['binsIn', w.in]]) {
    const M = g[map] = g[map] || {}, x = M[k] = M[k] || L6(''), shown = edShown(x);
    for (const l of Object.keys(x)) if (l === CM.lang || x[l] === shown || x[l] === '') x[l] = val;
    if (!Object.values(x).some(Boolean)) delete M[k];
    if (!Object.keys(M).length) delete g[map];
  }
  cmQueue();
}
// A kind's summary line: how it leaves the house, or its days.
function rubMeta(g, f, P) {
  const how = rubHow(g, f, P), d = f.days || [];
  return how === 'inside' ? 'Kept in the house' : how === 'street' ? 'Taken to a container in the street' : d.length === 7 ? 'Every day' : d.length ? d.map(x => (ED_DAYS.find(y => y[0] === x) || [0, x])[1]).join(' ') : 'No collection day yet';
}
function rubKindCard(g, f, i) {
  const P = `files/garbage/fractions/${i}`, how = rubHow(g, f, P), key = rubKey(g, f), B = g.bins || {};
  const same = Object.keys(B).filter(k => k !== f.bin && edShown(B[k]) && rubUsers(g, k).length && rubUsers(g, k).every(x => !!x.inside === (how === 'inside')));
  const others = f.bin && B[f.bin] ? rubUsers(g, f.bin).filter(x => x !== f) : [];
  const daily = (f.days || []).length === 7, col = RUB_COLORS.colorName(f);
  const the = how !== 'inside' && (g.binsThe || {})[key];   // typed with its article: shown as typed
  const binField = `${cf(how === 'inside' ? 'Where in the house' : 'The bin’s name (optional)', `files/garbage/bins/${key}`, the && edShown(the) ? the : B[key], { i18n: true, ph: how === 'inside' ? 'in the kitchen' : 'the small brown bin', hint: how === 'inside' ? '' : 'With its article, guests read it in full sentences.', attrs: ` data-rubbin="${P}"` })}
      ${others.length ? `<div class="full rb-shared"><p class="hint"><span>Shared with:</span> <span translate="no">${esc(others.map(x => edShown(x.name) || x.id).join(', '))}</span></p><p class="hint">A new name changes it for all of them.</p><div><button class="btn small" type="button" data-rubown="${P}">Give it a bin of its own</button></div></div>` : ''}
      ${same.length ? `<div class="f full"><span class="lab" id="${cmId(P + '/samelab')}">${how === 'inside' ? 'Or kept with another kind' : 'Or in the same bin as another kind'}</span><div class="chips" role="group" aria-labelledby="${cmId(P + '/samelab')}">${same.map(k => `<button class="chip" type="button" data-rubsame="${P}" data-bin="${esc(k)}"><span translate="no">${esc(edShown(B[k]))}</span></button>`).join('')}</div></div>` : ''}`;
  const inner = `<div class="grid">${cf('Name', P + '/name', f.name, { i18n: true, ph: 'Nappies' })}
    <div class="f full"><span class="lab" id="${cmId(P + '/howlab')}">How it leaves the house</span><div class="chips rb-how" role="group" aria-labelledby="${cmId(P + '/howlab')}">${RUB_HOW.map(([k, l]) => `<button class="chip" type="button" data-rubhow="${P}" data-how="${k}" aria-pressed="${how === k}"><span>${l}</span></button>`).join('')}</div></div>
    ${how === 'house' ? `<div class="f full"><span class="lab" id="${cmId(P + '/dayslab')}">Collection days</span><div class="chips" role="group" aria-labelledby="${cmId(P + '/dayslab')}">${cDays(P, f.days)}<button class="chip rb-every" type="button" data-rubevery="${P}" aria-pressed="${daily}"><span>Every day</span></button></div>
      <p class="hint">${daily ? 'It goes out every evening: guests see it with tonight’s bins every day.' : 'Tick the mornings it is collected. Guests are told to put it out the evening before.'}</p></div>` : ''}
    ${how === 'street' ? '<p class="hint full">Guests take it to the street containers you list below, any time.</p>' : ''}
    ${binField}
    ${how === 'inside' ? '' : `<div class="f full"><span class="lab" id="${cmId(P + '/collab')}">The bin’s colour</span><div class="rb-cols" role="group" aria-labelledby="${cmId(P + '/collab')}">${Object.entries(RUB_COLORS.BIN_COLORS).map(([k, h]) => `<button class="rb-col" type="button" data-rubcol="${P}" data-c="${k}" aria-pressed="${col === k}" style="--sw:${h}"><span class="sr">${RUB_COLOR_NAME[k]}</span></button>`).join('')}</div><p class="hint">Guests see the bin in this colour.</p></div>`}
    ${cf('What goes in it', P + '/examples', f.examples, { i18n: true, long: true, rows: 2 })}</div>
    <div><button class="btn small danger" type="button" data-cdel="${P}">Delete this kind</button></div>`;
  return cCard(P, edShown(f.name) || 'New kind', rubMeta(g, f, P), inner, null, `<span class="rb-dot${how === 'inside' ? ' in' : ''}" style="--sw:${how === 'inside' ? 'transparent' : RUB_COLORS.BIN_COLORS[col]}" aria-hidden="true"></span>`);
}
// The ready kinds not in the guide yet, in the maker's language, and "Something else".
function rubAddHTML(g) {
  const have = new Set((g.fractions || []).map(f => f.id)), D = RUB_DEFAULTS, say = o => (o && (o[UIL] || o.en)) || '';
  const ready = D.ready.filter(id => !have.has(id));
  return `<div class="rb-add" id="rbAdd"><p class="hint">Tap a kind to add it with its usual words. You can change them after.</p><div class="rb-ready">${ready.map(id => `<button class="rb-k" type="button" data-rubadd="${id}"><b translate="no">${esc(say(D.names[id]))}</b><small translate="no">${esc(say(D.examples[id]))}</small></button>`).join('')}
    <button class="rb-k rb-own" type="button" data-rubadd=""><b>Something else</b><small>You type its name and what goes in it.</small></button></div></div>`;
}
// The places of the guide's map that rubbish holds and the host can edit: a recycling centre, a kind's own spot. A point that
// is a container's own pin (the generator puts one on the map for each) is edited with its containers, above.
const rubAt = x => (pinOk(+x.lat, +x.lng) && x.lat != null ? (+x.lat).toFixed(6) + ',' + (+x.lng).toFixed(6) : '');
const rubPlaces = g => { const pins = new Set((g.containers || []).map(rubAt).filter(Boolean)); return (g.items || []).map((it, k) => [it, k]).filter(([it]) => !(rubAt(it) && pins.has(rubAt(it)))); };
function rubPlacePin(k) {
  const at = () => (((edF().garbage || {}).items) || [])[k], h = () => edF().house || {};
  return pinMapHTML('rp' + k, { get: () => { const it = at(); return it && pinOk(+it.lat, +it.lng) && it.lat != null ? { lat: +it.lat, lng: +it.lng } : null; }, near: () => (pinOk(+h().lat, +h().lng) ? { lat: +h().lat, lng: +h().lng } : null), link: () => false, tap: 'Tap the map where this place is.',
    put: pin => { const it = at(); if (!it) return; if (pin) { it.lat = pin.lat; it.lng = pin.lng; delete it.nomap; edUpdateKm(['files', 'garbage', 'items', k]); } else { delete it.lat; delete it.lng; it.nomap = true; it.km_from_house = null; } cmQueue(); render(); } });
}
function rubPlaceCard(g, it, k) {
  const P = `files/garbage/items/${k}`, kinds = g.fractions || [], mine = kinds.find(f => f.id === it.id);
  const taken = new Set((g.items || []).filter(x => x !== it).map(x => x.id));
  const meta = !rubAt(it) ? 'No pin yet' : mine ? edShown(mine.name) : '';   // its name says what it is
  return cCard(P, edShown(it.name) || 'New place', meta, `<div class="grid">${cf('Name', P + '/name', it.name, { i18n: true })}${cf('A few words for guests', P + '/description', it.description, { i18n: true, long: true, rows: 2, ph: 'What to bring here, and when.' })}
    <div class="f full"><span class="lab">Where it is</span>${rubPlacePin(k) || '<p class="hint">The map needs the house’s position, from the first step.</p>'}</div>
    ${cSchedule(P + '/schedule', it.schedule)}
    <div class="f full"><span class="lab" id="${cmId(P + '/kindlab')}">The one kind it takes (optional)</span><p class="hint">Its card then has a button to this place on the map.</p><div class="chips" role="group" aria-labelledby="${cmId(P + '/kindlab')}"><button class="chip" type="button" data-rubpk="${k}" data-id="" aria-pressed="${!mine}"><span>Everything, or many kinds</span></button>${kinds.filter(f => !f.inside).map(f => `<button class="chip" type="button" data-rubpk="${k}" data-id="${esc(f.id)}" aria-pressed="${it.id === f.id}"${taken.has(f.id) ? ' disabled' : ''}><span translate="no">${esc(edShown(f.name) || f.id)}</span></button>`).join('')}</div></div></div>
    <div><button class="btn small danger" type="button" data-cdel="${P}">Delete this place</button></div>`);
}
// A new place: the recycling centre's name (RUB_DEFAULTS.centre_name) in the guide's languages, no pin yet, a utility of the
// guide's map (content.js: a place of a section that is not a list of places). Its id ties it to no kind.
function rubNewPlace(g) {
  const ids = new Set((g.items || []).map(x => x.id)); let n = 1; while (ids.has('place-' + n)) n++;
  return { id: 'place-' + n, name: L6(RUB_DEFAULTS.centre_name), description: L6(''), town: typeof A.town === 'string' ? A.town : '', km_from_house: null, cat: 'deixalleria', icon: 'bin', tags: [], flags: [], schedule: [], nomap: true };
}
// A kind added: a ready one with its usual words in the guide's languages (RUB_DEFAULTS), or "Something else" with its name
// to type. In a guide collected at the house it starts there, its days to tick; its card opens.
function rubAddKind(id) {
  const g = edF().garbage; if (!g) return;
  const a = g.fractions = g.fractions || [], D = RUB_DEFAULTS, ids = new Set(a.map(f => f.id));
  let k = id; if (!k) { let n = 1; while (ids.has('own-' + n)) n++; k = 'own-' + n; } else if (ids.has(k) || !D.names[k]) return;
  a.push({ id: k, bin: '', days: [], name: id ? L6(D.names[k]) : L6(''), examples: id ? L6(D.examples[k]) : L6('') });
  const P = 'files/garbage/fractions/' + (a.length - 1);
  if (a.some(f => (f.days || []).length) || rubAtHouse(g.mode)) CM.rubHouse.add(P);
  CM.open.add(P); CM.rubAdd = false; cmQueue(); render();
  setTimeout(() => { const c = document.querySelector(`details.cmi[data-open="${P}"]`); if (!c) return; c.scrollIntoView({ block: 'start' }); const x = id ? c.querySelector('summary') : document.getElementById(cmId(P + '/name')); if (x) x.focus({ preventScroll: true }); }, 0);
}
// How a kind leaves the house, chosen: collected (its days next), a street container (no day), kept in the house (no day,
// its bin is where it is kept). Its bin's name goes when it moves into or out of the house: a bin is not a room.
function rubHowSet(P, how) {
  const f = edGet(edC(), edPath(P)); if (!f) return;
  if (!!f.inside !== (how === 'inside')) f.bin = '';
  if (how === 'inside') f.inside = true; else delete f.inside;
  if (how !== 'house') { f.days = []; CM.rubHouse.delete(P); } else CM.rubHouse.add(P);
}
// A kind deleted: no container takes it any more, and a place that was its own is a place tied to no kind.
function rubKindGone(f) {
  const g = edF().garbage; if (!g || !f) return;
  for (const ct of g.containers || []) if ((ct.takes || []).includes(f.id)) ct.takes = ct.takes.filter(x => x !== f.id);
  const it = (g.items || []).find(x => x.id === f.id); if (it) { it.id = rubNewPlace(g).id; delete it.type; }
}
function cmRubbish(c) {
  if (!(c.files || {}).garbage) return `<div class="note"><div>Your guide has no Rubbish page yet. Only you know how it works at the house: answer this one question and the page is added, with its tile on the home page. Guests see it once you publish.</div></div>
    <div class="f full"><span class="lab" id="rubModeLab">How is rubbish collected where you are?</span><div class="chips" role="group" aria-labelledby="rubModeLab">${RUB_MODES.map(m => `<button class="chip" type="button" data-rubmode="${esc(m)}" aria-pressed="false"><span>${esc(m)}</span></button>`).join('')}</div></div>`;
  const g = c.files.garbage, G = 'files/garbage', kinds = g.fractions || [], places = rubPlaces(g), cpath = G + '/centre';
  return `${rubNoDays(g) ? '<div class="note"><div>Tick the days each bin is collected, below. Until then, the guide tells guests to take everything to the street containers.</div></div>' : ''}<div class="grid">${cf('Bins out by (time on collection morning)', G + '/collectionTime', g.collectionTime || '', { type: 'time', half: true, hint: 'Guests are told to put each bin out the evening before.' })}</div>
    <h3 class="cm-h">What goes where</h3>${kinds.length ? `<div class="cm-list">${kinds.map((f, i) => rubKindCard(g, f, i)).join('')}</div>` : '<p class="hint">No kind of rubbish yet: add the ones guests sort at the house.</p>'}
    <button class="btn small cm-add" type="button" data-rubaddopen aria-expanded="${!!CM.rubAdd}" aria-controls="rbAdd">+ Add a kind of rubbish</button>${CM.rubAdd ? rubAddHTML(g) : ''}
    <h3 class="cm-h">Containers guests can use</h3><div class="cm-list">${(g.containers || []).map((ct, j) => { const P = `${G}/containers/${j}`, named = id => { const f = kinds.find(x => x.id === id); return f ? edShown(f.name) || id : (ED_BINS.find(b => b[0] === id) || [0, id])[1]; };
      return cCard(P, edShown(ct.where) || 'Containers ' + (j + 1), (ct.takes || []).map(named).join(', '), `<div class="grid">${cf('Where they are', P + '/where', ct.where, { i18n: true, long: true, rows: 2 })}<div class="f full">${cmRubPin(j)}</div>
        <div class="f full"><span class="lab">What they take</span><div class="chips">${kinds.filter(f => !f.inside).map(f => `<button class="chip" type="button" data-ctake="${j}" data-id="${esc(f.id)}" aria-pressed="${(ct.takes || []).includes(f.id)}"><span translate="no">${esc(edShown(f.name) || f.id)}</span></button>`).join('')}</div></div></div>
        <div><button class="btn small danger" type="button" data-cdel="${P}">Delete these containers</button></div>`); }).join('')}</div>
    <button class="btn small cm-add" type="button" data-addcont>+ Add containers</button>
    <h3 class="cm-h">Recycling centre and other places</h3><p class="hint">Where guests take what has no bin at the house. Each place shows with its opening hours at the end of the page, and on the guide’s map once it has a pin.</p>
    ${places.length ? `<div class="cm-list">${places.map(([it, k]) => rubPlaceCard(g, it, k)).join('')}</div>` : ''}
    <button class="btn small cm-add" type="button" data-rubplace>+ Add a recycling centre or another place</button>
    ${(g.steps || []).length ? `<h3 class="cm-h">How to sort</h3>${cLines(G + '/steps', g.steps, 'Add a step')}` : ''}
    <div class="grid">${g.missed ? cf('If a collection is missed', G + '/missed', g.missed, { long: true }) : ''}${cf('Recycling centre', cpath, edGet(edC(), edPath(cpath)), { i18n: true, long: true, attrs: ' data-i18nfill', hint: 'A few words on what to take there and how far it is. Guests see nothing while it is empty.' })}</div>`;
}
// A guide with no contacts yet (its research found none, or the page was switched off) still has this step: Emergencies
// is never left empty or "Coming soon" (engine/src/modules/contacts/README.md, rule 10). One button brings what needs no
// search, the module's own minimum (CONTACTS_MIN, pasted from engine/src/modules/contacts/minimum.json by build.py: 112,
// and the Health group for the hospital and the pharmacy), in the guide's languages, and puts the page live.
function cmContactsEnsure() {
  const f = edF(), ls = edLangs(), own = x => Array.isArray(x) ? x.map(own) : !x || typeof x !== 'object' ? x : edIs18(x) ? Object.fromEntries(ls.map(l => [l, x[l] || x.en || ''])) : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, own(v)]));
  if (!((f.emergency || {}).groups || []).length) f.emergency = { ...(f.emergency || {}), groups: own(cmClone(CONTACTS_MIN.groups)) };
  const ss = (f.sections = f.sections || { sections: [] }).sections = f.sections.sections || [], row = ss.find(x => x.id === 'emergency');
  if (row) row.status = 'live';
  else { const at = Math.max(ss.findIndex(x => x.id === 'garbage'), ss.findIndex(x => x.id === 'message')); ss.splice(at < 0 ? ss.length : at + 1, 0, { id: 'emergency', group: 'house', kind: 'contacts', labelKey: 'emergency', status: 'live' }); }
  const site = edC().site = edC().site || {}; site.modules = { ...(site.modules || {}), emergency: true };
}
/* --- Contacts' groups (3 Dec 2026, the audit's gap 3; engine/src/modules/contacts/README.md rules 12 to 15): add a group,
   known (Emergencies, Health, Police, Town, the guide's own words c_<id> and its order of urgency, CG pasted from plan.js by
   build.py) or of the host's own ("Something else", a heading typed); rename one (its own title, six languages; emptied, the
   guide's word comes back); move it; delete it with its contacts, one confirmation, never the last group with contacts. --- */
const CGP = 'files/emergency/groups';
// A word of the guide in a guide's language (CG_W: the groups' headings, the words a contact's link may carry), else English.
const cgW = (k, l) => ((CG_W[l] || {})[k]) || CG_W.en[k] || '';
const cgWord = (id, l) => cgW(CG.groupKey(id), l);
// What a known group is for, under its name in "+ Add a group".
const CG_WHAT = { urgent: 'Emergency number, hospital, poison line', health: 'Pharmacy, health centre, doctor', police: 'Theft, lost papers, a breakdown', town: 'Town hall, power cuts, lost property' };
// A group may go while another one is left, and one with contacts only while another group still holds some: guests always
// find a number here (rule 10).
const cgCanDelete = (groups, gi) => groups.length > 1 && (!((groups[gi] || {}).items || []).length || groups.some((x, j) => j !== gi && x && (x.items || []).length));
function cgHTML(g, gi, groups) {
  const P = `${CGP}/${gi}`, word = cgWord(g.id, CM.lang), own = g.title != null && typeof g.title === 'object' ? edShown(g.title) : typeof g.title === 'string' ? g.title : '';
  const val = String(own).trim() ? own : word, n = groups.length, items = g.items || [];
  const mv = n > 1 ? `<div class="cm-ord"><button type="button" data-cgmove="${gi}" data-dir="-1" aria-label="Move this group up"${gi ? '' : ' disabled'}>↑</button><button type="button" data-cgmove="${gi}" data-dir="1" aria-label="Move this group down"${gi < n - 1 ? '' : ' disabled'}>↓</button></div>` : '';
  const hint = String(own).trim() && word ? `<p class="hint">${esc(`Empty it to go back to ${word}.`)}</p>` : val ? '' : '<p class="hint">No heading: guests see these contacts without one.</p>';
  return `<section class="cg" data-cg="${gi}"><div class="cg-top"><div class="f"><label for="${cmId(P + '/title')}">Group heading</label><input type="text" id="${cmId(P + '/title')}" data-p="${P}/title" data-t="i18n" data-i18nfill data-cgtitle value="${esc(val)}" placeholder="Heading guests see" autocomplete="off"></div>${mv}</div>${hint}
    ${items.length ? `<div class="cm-list">${items.map((it, i) => cItem(`${P}/items`, it, i, 'contact')).join('')}</div>` : '<p class="hint">No contact yet: guests do not see this group until it has one.</p>'}
    <div class="cg-act"><button class="btn small cm-add" type="button" data-addit="${P}/items">+ Add a contact</button>${cgCanDelete(groups, gi) ? `<button class="btn small danger" type="button" data-cdel="${P}" data-say="Sure? Its contacts go too. Tap again">Delete this group</button>` : ''}</div>
    ${cgCanDelete(groups, gi) || !items.length ? '' : '<p class="hint">This group stays: it holds the last contacts, and guests always find a number here.</p>'}</section>`;
}
// The known groups this guide does not have yet, most urgent first, each with its heading in the maker's language, then
// "Something else".
function cgAddHTML(groups) {
  const have = new Set(groups.map(g => CG.groupKey(g && g.id)));
  return `<div class="rb-add" id="cgAdd"><p class="hint">Tap a group to add it with its heading in every language. You can change it after.</p><div class="rb-ready">${CG.GROUPS.filter(id => !have.has('c_' + id)).map(id => `<button class="rb-k cg-k" type="button" data-cgadd="${id}"><b translate="no">${esc(cgWord(id, UIL))}</b><small>${esc(CG_WHAT[id] || '')}</small></button>`).join('')}
    <button class="rb-k rb-own cg-k" type="button" data-cgadd=""><b>Something else</b><small>You type its heading.</small></button></div></div>`;
}
// A group added where the order of urgency puts it (CG.groupAt), open on its first contact: a known one with the guide's
// heading (no title of its own), or one the host names (id group-<n>, its title typed first).
function cgAdd(id) {
  const f = edF(), e = f.emergency = f.emergency || {}, a = e.groups = e.groups || [];
  if (id && (!CG.GROUPS.includes(id) || a.some(g => CG.groupKey(g && g.id) === 'c_' + id))) return;
  let k = id; if (!k) { let n = 1; while (a.some(g => g && g.id === 'group-' + n)) n++; k = 'group-' + n; }
  const at = CG.groupAt(a, k), g = { id: k, items: [] };
  if (!id) g.title = L6('');
  g.items.push(edNewItem(g.items, `${CGP}/${at}/items`));
  a.splice(at, 0, g); cgShiftOpen(at, 1);
  const P = `${CGP}/${at}`; CM.open.add(P + '/items/0'); CM.cgAdd = false; cmQueue(); render();
  setTimeout(() => { const s = document.querySelector(`.cg[data-cg="${at}"]`); if (!s) return; s.scrollIntoView({ block: 'start' }); const x = document.getElementById(cmId(P + (id ? '/items/0/name' : '/title'))); if (x) x.focus({ preventScroll: true }); }, 0);
}
// The open cards follow their group when one is put in before them, or when two groups change places.
function cgShiftOpen(at, by) {
  const rx = /^files\/emergency\/groups\/(\d+)(\/.*)?$/;
  CM.open = new Set([...CM.open].map(x => { const m = x.match(rx); return m && +m[1] >= at ? `${CGP}/${+m[1] + by}${m[2] || ''}` : x; }));
}
function cgMove(gi, dir) {
  const a = ((edF().emergency || {}).groups) || [], j = gi + dir; if (j < 0 || j >= a.length) return;
  [a[gi], a[j]] = [a[j], a[gi]];
  const rx = /^files\/emergency\/groups\/(\d+)(\/.*)?$/;
  CM.open = new Set([...CM.open].map(x => { const m = x.match(rx); return !m ? x : +m[1] === gi ? `${CGP}/${j}${m[2] || ''}` : +m[1] === j ? `${CGP}/${gi}${m[2] || ''}` : x; }));
}
function cmContacts(c) {
  const groups = ((c.files || {}).emergency || {}).groups || [];
  if (!groups.length) return '<div class="note"><div>This guide has no contacts yet.</div></div><div><button class="btn small primary cm-add" type="button" data-cmcontacts="1">+ Add the emergency number (112)</button></div>';
  return (CM.fd ? cmFdLine('contacts') : '') + '<p class="hint">Public services only, never your own number.</p>' + groups.map((g, gi) => cgHTML(g || {}, gi, groups)).join('')
    + `<button class="btn small cm-add" type="button" data-cgaddopen aria-expanded="${!!CM.cgAdd}" aria-controls="cgAdd">+ Add a group</button>${CM.cgAdd ? cgAddHTML(groups) : ''}`;
}
// A contact's card (rule 14): its name, what guests need to know, address, phone, website, the "Open 24 hours" switch (on:
// the hours are hidden and kept, guests read Open 24 h) or its hours, and one other link, a web address and its words (a
// word of the guide, as Ca La Kimberly's, shown in the language being edited, or the host's own in six languages). Other
// texts a research left are shown as the shared card shows them. verify stays ours, never a field.
function cContact(base, it, i) {
  const p = `${base}/${i}`, ord = k => { const n = C_ORDER.indexOf(k); return n < 0 ? 99 : n; }, mine = ['name', 'what', 'address', 'phone', 'web', 'map'];
  const rest = Object.keys(it).filter(k => !mine.includes(k) && !C_SKIP.has(k) && !k.startsWith('_') && (edIs18(it[k]) || (C_STR.includes(k) && typeof it[k] === 'string'))).sort((a, b) => ord(a) - ord(b));
  const meta = [typeof it.town === 'string' ? it.town : '', cKm(it), it.auto ? 'added automatically' : ''].filter(Boolean).join(' · ');
  const { find, pin, first } = cWhere(p, it), str = x => (x == null || typeof x === 'object' ? '' : String(x));
  const always = it.always === true || it.always === 'true';
  const L = it.link && typeof it.link === 'object' ? it.link : {}, lw = typeof L.label === 'string' ? cgW(L.label, CM.lang) || L.label : L.label && typeof L.label === 'object' ? edShown(L.label) : '';
  const url = str(L.url).trim(), wid = cmId(p + '/link/label');
  const linkSay = url && !String(lw).trim() ? 'Guests see this link once it has its words.' : String(lw).trim() && !/^https?:\/\//i.test(url) ? 'Guests see this link once it has a web address starting with https://.' : '';
  return cCard(p, cName(it), meta, `<div class="grid">${first ? find : ''}
    ${cf('Name', `${p}/name`, it.name, { i18n: true, attrs: ' data-i18nfill' })}
    ${cf('What guests need to know', `${p}/what`, it.what, { i18n: true, long: true, rows: 3, attrs: ' data-i18nfill' })}
    ${cf('Address', `${p}/address`, str(it.address), cOpt(it, 'address'))}
    ${cf('Phone', `${p}/phone`, str(it.phone), { type: 'tel' })}
    ${cf('Website', `${p}/web`, str(it.web), { type: 'url', ph: 'https://' })}
    ${'map' in it ? cf('Map link', `${p}/map`, str(it.map), { type: 'url' }) : ''}
    ${rest.map(k => cf(cLabel(k), `${p}/${k}`, it[k], cOpt(it, k))).join('')}${first ? '' : find}${pin}
    <div class="full">${cSwitch(`data-calways="${p}"`, 'Open 24 hours', always, always ? 'Guests read Open 24 h instead of opening hours.' : '')}</div>
    ${always ? '' : cSchedule(`${p}/schedule`, Array.isArray(it.schedule) ? it.schedule : [])}
    <div class="f full"><span class="lab">Another link</span><p class="hint">A page guests may need, like the pharmacies on duty. It shows beside Website.</p>
      <div class="grid">${cf('Web address', `${p}/link/url`, url, { type: 'url', ph: 'https://' })}<div class="f full"><label for="${wid}">Its words</label><input type="text" id="${wid}" data-p="${p}/link/label" data-t="i18n" data-i18nfill value="${esc(lw)}" placeholder="Pharmacies on duty" autocomplete="off"></div></div>
      ${linkSay ? `<p class="hint">${esc(linkSay)}</p>` : ''}</div></div>
    <div><button class="btn small danger" type="button" data-cdel="${p}">Delete this contact</button></div>`);
}
// A card of the host's own words on the home page (Home page, "Another place", board.js).
// Taxis, stations and bus stops are in Getting around; a place from a list is pinned with cmPin.
// A pizza or delivery card (3 Dec 2026): Ca La Kimberly's pizzeria that delivers, with the guide's pizza icon.
const ED_TILES = [['food', 'Add a bar or restaurant', 'Restaurant', { phone: '', lat: 0, lng: 0, gmaps: '' }], ['shop', 'Add a shop', 'Shop', { phone: '', lat: 0, lng: 0, gmaps: '' }], ['pizza', 'Add a pizza or delivery place', 'Pizza delivery', { phone: '', lat: 0, lng: 0, gmaps: '' }]];
function edAddTile(icon) {
  const f = edF(), q = f.quick = f.quick || { items: [] }; q.items = q.items || [];
  const [, , kind, extra] = ED_TILES.find(t => t[0] === icon), L = x => Object.fromEntries(edLangs().map(l => [l, x]));
  q.items.push({ id: `${icon}-${Date.now().toString(36)}`, icon, name: L(kind), sub: L(''), title: L(''), kind: L(kind), what: L(''), ...cmClone(extra) });
  CM.open.add('files/quick/items/' + (q.items.length - 1));
}
/* --- A card of the home page (files/quick/items; engine/src/modules/highlights, README rules 4, 9, 10, 13 and 14), 3 Dec
   2026: what guests read on the card and on its page, its icon, where it is, and whether a list shows it first. It holds
   every field of Ca La Kimberly's two cards; a field a card does not have yet is a small "+" button, out of the way. --- */
const QF = 'files/quick/items';
// The icons a host may pick: the cards' own drawings of places (ENG_QI, pasted from the engine). Taxis, trains and buses are
// Getting around's.
const QF_ICONS = ['food', 'shop', 'pizza', 'todo', 'nightlife'];
const QF_ICON_NAME = { food: 'Bar or restaurant', shop: 'Shop', pizza: 'Pizza or delivery', todo: 'Something to do', nightlife: 'Nightlife' };
// The list a card may be shown first in, by its icon, and the switch's words.
const QF_LIST = { food: 'restaurants', shop: 'restaurants', pizza: 'restaurants', todo: 'todo', nightlife: 'nightlife' };
const QF_FIRST = { restaurants: 'Show it first in Eat and drink', todo: 'Show it first in Attractions', nightlife: 'Show it first in Nightlife' };
// The optional fields, offered as "+" buttons while the card has none: [key, button, its empty value].
const QF_MORE = [['web', 'Website', () => ''], ['hours', 'Opening hours, in words', () => L6('')], ['price', 'Price (€)', () => ''], ['priceNote', 'About the price', () => L6('')], ['alt', 'Other numbers', () => [{ name: L6(''), phone: '' }]]];
// The card's icon on its colour, as the guide draws it (app.css .qcall .qi, by the card's id: ENG_TILE.card), in the guide's
// colour world.
function qfCol(it) { const C = hbTok(), [bg, fg] = ENG_TILE.card[it.id] || ENG_TILE.card._; return { bg: C.v(`var(${bg})`), fg: fg ? C.v(`var(${fg})`) : '#fff' }; }
const qfDot = it => { const c = qfCol(it); return `<span class="hg-dot" style="--cc:${c.bg};--ci:${c.fg}" aria-hidden="true">${ENG_QI.svg(ENG_QI.key(it))}</span>`; };
// A list of the host's places that guests see: live and switched on.
const qfListOn = id => { const r = cmSecRow(edC(), id); return !!r && r.kind === 'spots' && r.status === 'live' && cmOnSec(id); };
const qfPlaced = it => typeof it.lat === 'number' && typeof it.lng === 'number' && !(it.lat === 0 && it.lng === 0) && !it.nomap;
// "Show it first in ...": the list of the card's icon, while that list is live and the card has a position; and any list that
// names it already, so that it can be switched off. One card per list (the section's "highlight").
function qfFirstHTML(p, it) {
  const rows = (((edF().sections || {}).sections) || []), named = rows.filter(r => r.highlight === it.id && QF_FIRST[r.id]).map(r => r.id);
  const ids = [...new Set([QF_LIST[ENG_QI.key(it)], ...named])].filter(id => id && (named.includes(id) || (qfPlaced(it) && qfListOn(id))));
  const items = ((edF().quick || {}).items) || [];
  return ids.map(id => { const r = cmSecRow(edC(), id), on = r.highlight === it.id, other = !on && items.some(q => q.id === r.highlight);
    return `<div class="full">${cSwitch(`data-qfirst="${p}" data-sec="${id}"`, QF_FIRST[id], on, other ? 'Another card is shown first there now. Switching this on puts this one in its place.' : 'Guests see it on top of that page and as a green pin on its maps.')}</div>`; }).join('');
}
function qfFirst(p, id) {
  const it = edGet(edC(), edPath(p)), r = cmSecRow(edC(), id); if (!it || !r) return;
  if (r.highlight === it.id) delete r.highlight; else r.highlight = it.id;
}
// A list that names a card no longer there shows none first. Run before every save (board.js hbTidy).
function qfTidy() {
  qfSync();
  const ids = new Set(((((edC().files || {}).quick || {}).items) || []).map(q => q.id));
  for (const r of ((((edC().files || {}).sections || {}).sections) || [])) if (r && r.highlight && !ids.has(r.highlight)) delete r.highlight;
}
// A card of Home's fields, drawn in its tile's panel in the step Home page (board.js hbPanel): the one card of a place on Home
// (Yohann, 8 Dec 2026, his points 19 and 20: "Once the place is added, looks like you can't resize it to make it half or a
// full width"; "Why not just add it where it's going to be so that we don't have these jumps up and down?"). Its size, its
// position and Remove are the panel's own; until then a second card of the same place stood in a list under the step.
// i: the card's place in files/quick/items. A place of the host's lists gets only what is Home's own (qfListedFields).
// Under the panel's title, as the card's row in a list said it: how far it is, the lists that show it first.
const qfMeta = it => [cKm(it), ...(((edF().sections || {}).sections) || []).filter(r => r.highlight === it.id && QF_FIRST[r.id]).map(r => `shown first in ${(ED_SEC[r.id] || [])[0] || (CSTEPS.find(m => m.sec === r.id) || {}).title || r.id}`)].filter(Boolean).join(' · ');
function qfFields(i) {
  const it = ((((edC().files || {}).quick || {}).items) || [])[i]; if (!it) return '';
  const src = qfSource(it), p = `${QF}/${i}`;
  return `<div class="hb-card" data-qcard="${esc(p)}">${src ? qfListedFields(p, it, src) : qfOwnFields(p, it)}</div>`;
}
// "Another place", a card of the host's own words: every field (highlights rule 15).
function qfOwnFields(p, it) {
  const str = x => (x == null || typeof x === 'object' ? '' : String(x)), has = k => k in it, lab = cmId(p + '/iconlab');
  const { find, pin } = cWhere(p, it), key = ENG_QI.key(it), icons = Object.fromEntries(QF_ICONS.map(k => [k, ENG_QI.svg(k)]));
  const where = 'lat' in it ? find + pin : '';
  const alt = has('alt') ? `<div class="f full"><span class="lab">Other numbers</span>${(it.alt || []).map((a, j) => `<div class="cm-dayrow"><div class="grid" style="flex:1">${cf('Name', `${p}/alt/${j}/name`, a.name, { i18n: true, half: true })}${cf('Phone', `${p}/alt/${j}/phone`, a.phone || '', { type: 'tel', half: true })}</div><button class="cm-x" type="button" data-cdel="${p}/alt/${j}" data-now="1" aria-label="Remove this number">×</button></div>`).join('')}
      <button class="btn small cm-add" type="button" data-addalt="${p}/alt">+ Add another number</button></div>` : '';
  const more = QF_MORE.filter(([k]) => !has(k));
  return `<div class="grid">
    ${cf('Name', `${p}/name`, it.name, { i18n: true, attrs: ' data-i18nfill' })}
    ${cf('Line under the name', `${p}/sub`, it.sub, { i18n: true, long: true, rows: 2, hint: 'On the card. A new line starts where you press Enter.' })}
    <div class="f full"><span class="lab" id="${lab}">Icon</span>${cIconPick(p + '/icon', icons, key, qfCol(it), QF_ICON_NAME, lab)}</div>
    ${cf('Title on its page', `${p}/title`, it.title, { i18n: true })}
    ${cf('Kind', `${p}/kind`, it.kind, { i18n: true })}
    ${cf('What guests need to know', `${p}/what`, it.what, { i18n: true, long: true, rows: 3, attrs: ' data-i18nfill' })}
    ${cf('Phone', `${p}/phone`, str(it.phone), { type: 'tel' })}
    ${has('web') ? cf('Website', `${p}/web`, str(it.web), { type: 'url', ph: 'https://' }) : ''}
    ${where}${'map' in it ? cf('Map link', `${p}/map`, str(it.map), { type: 'url' }) : ''}${'gmaps' in it && str(it.gmaps) ? cf('Google Maps link', `${p}/gmaps`, str(it.gmaps), { type: 'url' }) : ''}
    ${qfFirstHTML(p, it)}
    ${has('hours') ? cf('Opening hours, in words', `${p}/hours`, it.hours, { i18n: true, long: true, rows: 2 }) : ''}
    ${cSchedule(`${p}/schedule`, Array.isArray(it.schedule) ? it.schedule : [])}
    ${has('price') ? cf('Price (€)', `${p}/price`, str(it.price), { half: true, ph: '5-10' }) : ''}${has('priceNote') ? cf('About the price', `${p}/priceNote`, it.priceNote, { i18n: true, long: true, rows: 2 }) : ''}
    ${alt}
    ${more.length ? `<div class="f full"><span class="lab">Add</span><div class="qf-more">${more.map(([k, n]) => `<button class="btn small" type="button" data-qfadd="${p}" data-k="${k}"><span aria-hidden="true">+ </span>${esc(n)}</button>`).join('')}</div></div>` : ''}</div>`;
}
// A card for a place already in one of the host's lists (Yohann, 8 Dec 2026, his point 17: "There is way too much
// information here. I mean, I'm just selecting a place that I had already selected where the hours and everything should
// already be done. And I'm just selecting a text that I'm going to put on the home screen."): only what is Home's own, the
// line under the name (and the icon, which the card on Home shows), with the place's name as the panel's title and one
// quiet link to the place's own card in its list. Its hours, kind, words and position are the place's, edited there and
// copied to the card at the next save (qfSync): the card keeps the shape it always had (engine/src/modules/highlights).
// "Show it first in ..." is a list's choice: shown only while it is on, to switch it off.
function qfListedFields(p, it, src) {
  const lab = cmId(p + '/iconlab'), key = ENG_QI.key(it), icons = Object.fromEntries(QF_ICONS.map(k => [k, ENG_QI.svg(k)]));
  const firstOn = (((edF().sections || {}).sections) || []).filter(r => r.highlight === it.id && QF_FIRST[r.id]);
  const [step, go] = QF_STEP[src.base] || QF_STEP['files/restaurants/items'];
  const first = firstOn.map(r => `<div class="full">${cSwitch(`data-qfirst="${p}" data-sec="${r.id}"`, QF_FIRST[r.id], true, 'Guests see it on top of that page and as a green pin on its maps.')}</div>`).join('');
  return `<div class="grid">
    ${cf('Line under the name', `${p}/sub`, it.sub, { i18n: true, long: true, rows: 2, hint: 'On the card on your home page. A new line starts where you press Enter.' })}
    <div class="f full"><span class="lab" id="${lab}">Icon</span>${cIconPick(p + '/icon', icons, key, qfCol(it), QF_ICON_NAME, lab)}</div>
    ${first}
    <p class="full qf-go"><a class="hb-link" href="#${step}" data-qfgo="${src.base}/${src.i}">${esc(go)}</a></p></div>`;
}
// The link to the place's own card: its step opens with the card open and in view.
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('[data-qfgo]'); if (!a || !CM.on) return;
  const path = a.dataset.qfgo; CM.open.add(path);
  let n = 0; const look = () => { const c = document.querySelector(`details.cmi[data-open="${CSS.escape(path)}"]`);
    if (c) { c.open = true; c.scrollIntoView({ block: 'start' }); const sm = c.querySelector('summary'); if (sm) sm.focus({ preventScroll: true }); return; }
    if (++n < 60) requestAnimationFrame(look); };
  requestAnimationFrame(look);
});
function cmPlaces(path, what) {
  const arr = edGet(edC(), edPath(path)) || [], fdl = CM.fd && CM_FD_LINE[path] ? cmFdLine(path) : '', items = arr.map((it, i) => cItem(path, it, i, what)).join('');
  const full = planRoom(path) === 0, find = FIND_OF[path] && planJob(FIND_OF[path][0]);   // the plan's number of places is reached; the search for more is in the plan (plans.js)
  if (PL_SEC[path] && CM.pfLoaded !== true) pfLoad();   // lookups of a place's facts still running, or done while away
  return `${path === MK_PATH ? heldNote() : ''}${lkList(path, what)}${whyList(path)}${PL_SEC[path] ? cmUnnamed(path) : ''}${find && !(CM.fd && path === FD_TODO) ? cmFindHTML(path) : ''}${arr.length > 8 ? `<div class="f full"><label for="c_filter">Find ${esc(aAn(what))}</label><input id="c_filter" type="text" enterkeyhint="search" autocomplete="off" data-cfilter placeholder="Name or town"></div>` : ''}
    ${fdl}${items || !fdl ? `<div class="cm-list">${items || `<p class="hint">${PL_SEC[path] ? 'Nothing here yet. Guests see this part of the guide once it holds a place.' : 'Nothing here yet.'}</p>`}</div>` : ''}
    <div><button class="btn small primary" type="button" data-addit="${path}"${full ? ' disabled' : ''}>+ Add ${esc(aAn(what))}</button></div>${full ? '<p class="hint plan-not">More places are not included in your plan.</p>' : ''}
    <p class="hint">A new ${esc(what)} has no pin yet: find it on Google, or paste its Google Maps link. The distance from the house follows the pin.</p>`;
}

// The same place twice (places README rule 38; Yohann, 8 Dec 2026, after adding L'Obrador twice: "If it's the same place,
// it should not be allowed"). The builder's one rule (start.js plSameAs, plDupWords) on the guide's lists: in the same list
// (its places and those waiting for a name), and between Eat and drink and Nightlife (Eat and drink keeps it). Refused where
// the host adds it: a place picked on Google (cmFindById), a name typed (cmNameDup), a place waiting for a name named
// (cmUnname), a card of a deck kept (pdTaken), a suggestion added (cmFindPut). skip: the entry being changed.
const cmPlEntry = (p, it) => it && { gid: it.gid, names: [...(edIs18(it.name) ? Object.values(it.name) : [it.name]), it.name_local, p && typeof (CM.gfind || {})[p] === 'object' ? CM.gfind[p].name : '', it.gid ? gKnown(String(it.gid)) : ''] };
const cmPlEntries = (sec, skip) => { const f = edF()[sec] || {};
  return [...(f.items || []).map((it, j) => it !== skip && cmPlEntry(`files/${sec}/items/${j}`, it)), ...(f.unnamed || []).map(it => it !== skip && cmPlEntry('', it))].filter(Boolean); };
function cmDupOf(sec, skip, o) { const other = PL_OTHER[sec]; return plDupWords(o, cmPlEntries(sec, skip), other ? cmPlEntries(other, null) : null, PL_LIST_NAME[other]); }
const cmSecOf = p => (String(p).match(/^files\/([^/]+)\//) || [])[1] || '';
// Refused: said for a moment under the field the host is in, which keeps the focus (the builder's plRefuse).
function cmRefuse(el, words) {
  const f = el && el.closest('.f'), row = el && !f && el.closest('.cm-unr'), at = f ? el : row; if (!at) return toast(words);
  (f || row.parentNode).querySelectorAll('.pl-dupe').forEach(x => x.remove());
  const n = document.createElement('p'); n.className = 'hint pl-dupe'; n.setAttribute('role', 'status'); n.textContent = words; at.after(n);
  el.focus({ preventScroll: true });
  setTimeout(() => n.remove(), 4000);
}
// A name typed in a place's card, when the host leaves the field: the same name already in the list (or in the other of
// Eat and drink and Nightlife) is not kept.
function cmNameDup(t) {
  const q = t.dataset.p.replace(/\/name$/, ''), it = edGet(edC(), edPath(q)), v = t.value.trim(); if (!it || !v) return false;
  const dup = cmDupOf(cmSecOf(q), it, { gid: it.gid, name: v }); if (!dup) return false;
  t.value = ''; edEdit(t); cmRefuse(t, dup);
  return true;
}

// What only the build fills, in a first draft (account.js fdStart: no research, no markets, no events, Emergencies with 112
// alone): one honest line where that content will be, instead of a list that looks empty or broken. What the host adds by
// hand stays theirs, as in any guide.
// One shape for the three (8 Dec 2026, the walk's "Finish repeats what the steps said"): the Finish step says once what
// finishing adds, each of these steps only what it gets, short, where its list would be.
const CM_FD_LINE = { 'files/markets/markets': 'Added when you finish: the markets near your house, with their days and hours.',
  'files/events/items': 'Added when you finish: the local events during your guests’ stays.',
  contacts: 'Added when you finish: the emergency services near your house. 112 is in it already.' };
const cmFdLine = k => `<p class="cm-fdl">${esc(CM_FD_LINE[k])}</p>`;

/* --- A first draft: what the builder has and the editor lacked (2 Dec 2026, stage 1 of "the phone is the final guide").
   A host on a first draft never sees the builder's steps, so six of its parts are here, each only on a first draft (CM.fd;
   dropping that condition later opens it to every guide) and each the builder's own code and words: the Attractions deck
   with the research's cards, Your area, the ready-made tips, arrival (local tips too until 8 Dec 2026), the reviews, the town and region.
   What the host does is written twice, in one handler, so the two never part: into the draft (CM.g.content, saved by
   cmQueue like every change of the editor, the phone showing it) and into the answers (A, saved by queueSave to the row's
   answers, account.js acctPush), which the build at Finish still reads until it learns to merge. --- */
// 1. The deck. The research is queued at save and takes minutes; its things to do become the builder's cards (start.js
// researchCards, swipeInner, swDecide) at the head of Attractions, with the builder's waiting card until they come. Nothing is
// searched for it: the research's own job is followed (start.js areaWatch), and the deck asks Google for nothing the builder's
// deck does not (a card's live photo and whether it is closed, swLiveAsk). A yes is the builder's swipe in the answers and
// the research's place in the draft (cmPutIn, marked hostPick as the build marks a kept card); a no is kept in the answers as
// in the builder (the card does not come back, the build leaves it out) and writes nothing to the guide. Undo takes the yes
// back from both; a kept place deleted from the list below is turned down in the answers too (fdDeckForget).
const FD_TODO = 'files/todo/items';
const fdKeyOf = it => 'r:' + plainName(swKey(it));   // a researched card's id (start.js researchCards)
const fdResearchItem = id => (((AREA.full || {}).todo || {}).items || []).find(it => fdKeyOf(it) === id);
const fdDeckShown = () => !!A._researchJob && (swWaiting() || researchCards().length > 0);
// While the research runs and no card has come yet, no deck: no count, no tall waiting card, one quiet line in its place
// (Yohann, 12 Nov 2026: nothing waits for the host, thinking states hidden as much as possible; seen on the walk of
// 8 Dec 2026: "All 0 seen · 0 recommended" over an empty card). The step does not say "Needs you" for it (CM_NEEDS.todo:
// only cards left to look at). The cards take the line's place by themselves (fdDeckSettled).
const fdDeckWaitOnly = () => fdDeckShown() && !researchCards().length;
const fdDeckState = () => !fdDeckShown() ? '' : fdDeckWaitOnly() ? 'wait' : 'deck';
function fdDeckHTML() {
  if (!fdDeckShown() || !planJob('find-todo') || planRoom(FD_TODO) === 0) return '';   // found places: in the plan, and room for one more (plans.js)
  if (fdDeckWaitOnly()) return `<p class="cm-fdl fd-wait" role="status">We are looking for places near your house. They appear here as soon as they are found.</p>`;
  swCat('todo');
  return `<section class="cm-sub fd-deck" aria-labelledby="fdDeckH"><b id="fdDeckH">Found near you</b><p class="hint">Museums, parks, karting, sights. Swipe right on the ones you recommend.</p>
    <div class="full sw" id="swipe">${swipeInner()}</div><p class="sr" id="swSay" aria-live="polite" translate="no"></p></section>`;
}
function fdDeckPut(id, d) {
  if (d !== 'yes') return;
  const it = fdResearchItem(id); if (!it) return;
  const list = edGet(edC(), edPath(FD_TODO)) || [];
  if (list.some(x => fdKeyOf(x) === id || cmSamePlace(x, it))) return;
  if (planRoom(FD_TODO) === 0) return toast('More places are not included in your plan.');
  const n = cmPutIn(edC(), FD_TODO, it); n.hostPick = true;
  if (!n.id || edGet(edC(), edPath(FD_TODO)).some(x => x !== n && x.id === n.id)) n.id = String(swKey(it)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'place';   // as the build names a found place (generate-site.py)
  cmQueue();
}
function fdDeckDrop(id) {
  const a = edGet(edC(), edPath(FD_TODO)), s = swipes()[id] || {}; if (!Array.isArray(a)) return;
  const i = a.findIndex(x => fdKeyOf(x) === id || (s.gid && x.gid && String(x.gid) === String(s.gid))); if (i < 0) return;
  a.splice(i, 1); for (const k of [...CM.open]) if (k.startsWith(`${FD_TODO}/${i}`)) CM.open.delete(k);
  cmQueue();
}
function fdDeckForget(it) {
  let n = 0; const key = fdKeyOf(it);
  for (const s of Object.values(swipes())) if (s && isOurs(s.id) && s.d === 'yes' && (s.id === key || (it.gid && s.gid && String(s.gid) === String(it.gid)))) { s.d = 'no'; n++; }
  if (n) queueSave();
}
// The research answered (start.js moreRefresh): the steps' marks follow, and the deck comes or goes as a whole.
function fdDeckSettled() { refreshNav(); const now = document.getElementById('swipe') ? 'deck' : document.querySelector('.edz .fd-wait') ? 'wait' : ''; if (route() === 'todo' && now !== fdDeckState()) render(); }
// 2. Your area (the builder's step, its fields and words): at the head of Attractions, folded to one line that says what it
// holds, since all it changes at once is that deck (the distance cuts the research's cards, start.js researchCards; no new
// search). The answers keep the three, as the builder does; the distance is also the draft's reach (site.area.radiusKm, the
// generator's table, start.js reachNow), which Find more and the events read.
function fdAreaSay() {
  const r = v('radius'), say = [r ? r + ' by car' : '', ...(Array.isArray(A.interests) ? A.interests : [])].filter(Boolean);
  return say.map(x => `<span>${esc(x)}</span>`).join('<span aria-hidden="true"> · </span>');
}
function fdAreaHTML() {
  return `<details class="cm-more fd-area" data-open="fd-area"${CM.open.has('fd-area') ? ' open' : ''}><summary><span>Your area</span> <small id="fdAreaSay">${fdAreaSay()}</small></summary>
    <p class="hint">${esc((MODULES.find(m => m.id === 'area') || {}).lead || '')}</p><div class="grid">${field('radius')}${field('interests')}${field('guests')}</div></details>`;
}
function fdAreaApply() {
  const s = edC().site = edC().site || {}, km = reachNow();
  if ((s.area || {}).radiusKm !== km) { s.area = { ...(s.area || {}), radiusKm: km }; cmQueue(); }
  const say = document.getElementById('fdAreaSay'); if (say) say.innerHTML = fdAreaSay();
  refreshSwipe(); refreshNav();
}
// Where distances are measured from (4 Dec 2026, engine/src/modules/house/README.md rule 25): the house's approximate point
// (content/files/house lat, lng), moved by the host on the pin map (start.js pinMapHTML), in every guide, at the bottom of
// Name and languages (a step every guide has). Folded to a quiet "+" until opened or moved. Its anchor: the answers' point (the listing's,
// or the host's own from "Where is your house?" when there was no listing link), else the published guide's; a point more than 1 km from it is refused with one sentence under the map, since what the
// build measured from the point (km_from_house, the stations, the area's research) stays true only that close. Written
// rounded to 5 decimals; "Put it back" writes the anchor as it is, so a guide built from it shows no change.
const HP_CAP_KM = 1;
const hpKm = (a, b) => { const r = x => x * Math.PI / 180, x = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2; return 2 * 6371 * Math.asin(Math.sqrt(x)); };
function hpAnchor() {
  if (pinOk(+A.lat, +A.lng) && !(A.pos && A.pos.from === 'google')) return { lat: +A.lat, lng: +A.lng, from: A.pos && A.pos.from === 'host' ? 'host' : 'listing' };   // Google's town point is not the listing's: the build put the house elsewhere (its town in GeoNames). 'host': placed on "Where is your house?" (start.js placeHTML), no listing
  const h = (((CM.live || {}).content || {}).files || {}).house || {};
  return pinOk(+h.lat, +h.lng) ? { lat: +h.lat, lng: +h.lng, from: 'guide' } : null;
}
const hpNow = () => { const h = edF().house || {}; return pinOk(+h.lat, +h.lng) ? { lat: +h.lat, lng: +h.lng } : null; };
const hpMoved = () => { const a = hpAnchor(), n = hpNow(); return !!a && !!n && hpKm(a, n) > 0.002; };   // within 2 m: the same point, its digits aside
const hpDir = () => ((((edC().files || {}).message || {}).blocks) || []).some(b => (b.links || []).some(l => l && l.dir));
function hpHTML() {
  const a = hpAnchor(); if (!a || !hpNow()) return '';
  if (!CM.hpOpen && !hpMoved()) return `<div class="cm-ol cm-hp"><button class="btn small" type="button" data-hpadd="1"><span aria-hidden="true">+ </span>Where distances are measured from</button></div>`;
  return `<div class="f full cm-hp"><span class="lab" id="l_hp" tabindex="-1">Where distances are measured from</span>
    <p class="hint"><span>Guests never see a pin on your house. The guide’s map is centred on this point, marked with a small target, and distances are measured from it.</span>${hpDir() ? ' <span>The directions button in your house guide leads here too.</span>' : ''} <span>${a.from === 'listing' ? 'It comes from your listing.' : a.from === 'host' ? 'It is the point you placed.' : 'It is the point your guide was built with.'} If it sits too exactly on your house, move it a little: up to 1 km.</span></p>
    ${pinMapHTML('hp', { get: hpNow, near: hpAnchor, link: () => false, keep: true, zoom: 13, say: () => CM.hpSay || '', put: hpPut })}
    ${hpMoved() ? '<div><button class="btn small" type="button" data-hpback="1">Put it back</button></div>' : ''}</div>`;
}
function hpPut(pin) {
  const a = hpAnchor(); if (!pin || !a) return;
  if (hpKm(a, pin) > HP_CAP_KM) {   // said in place, so the line under the map (aria-live) is read out; the point stays
    CM.hpSay = 'That is more than 1 km from where the point started, so it stays where it was.';
    const say = document.querySelector('[data-pinmap="hp"] .pinmap-say'); if (say) say.textContent = CM.hpSay; else render(); return;
  }
  const r5 = x => +(+x).toFixed(5), h = edF().house = edF().house || {};
  CM.hpSay = ''; h.lat = r5(pin.lat); h.lng = r5(pin.lng); delete h.pos; cmQueue(); render();   // the host's own point now, ours to keep: no longer Google's to renew (worker/renew-positions.mjs)
}
function hpBack() {
  const a = hpAnchor(), h = edF().house = edF().house || {}; if (!a) return;
  const was = ((((CM.live || {}).content || {}).files || {}).house || {}).pos;
  CM.hpSay = ''; h.lat = a.lat; h.lng = a.lng; if (a.from === 'guide' && was) h.pos = JSON.parse(JSON.stringify(was)); else delete h.pos; cmQueue(); render();
  const x = document.getElementById('l_hp'); if (x) x.focus({ preventScroll: true });
}
// 3. The ready-made tips (start.js howTipsHTML, the builder's list and words): in the House guide. A tick is the builder's
// (answers.howTips, start.js) and the tip in the draft, in every language of the guide as tips.json holds it, in the part of
// its room as the build puts it (generate-site.py), else in "Good to know"; an untick takes it out of both.
function fdTipSync(id, on) {
  const tp = INFO_TIPS.find(x => x.id === id), F = edF(); if (!tp || !F.message) return;
  const L = Object.fromEntries(edLangs().map(l => [l, tp.t[l] || tp.t.en])), same = x => !!x && typeof x === 'object' && edLangs().every(l => x[l] === L[l]);
  const blocks = F.message.blocks = F.message.blocks || [];
  for (const b of blocks) if (Array.isArray(b.items)) b.items = b.items.filter(x => !same(x));
  if (on) { const b = blocks.find(x => x.id === tp.room) || blocks.find(x => x.id === 'other'); if (b) (b.items = b.items || []).push(L); }
  cmQueue(); render();
  const box = document.querySelector(`[data-howtip="${CSS.escape(id)}"]`); if (box) box.focus({ preventScroll: true });
}
// 4. Arrival when the listing gave none (the builder's Only you know, its label and hint): a field while the house guide has
// no part Getting here. Typing makes the part (as the build makes it, generate-site.py: Getting here first), one line a
// line; the part is then edited like any other. Local tips are no longer asked of a new host (Yohann, 8 Dec 2026: "I'm
// confused about the section. I don't really understand what it does."): no field for them (FD_ASK); a draft that has the
// part keeps it, edited or deleted with the other parts. The answers follow the draft's two parts whatever changes them
// (fdAnswersSync, at every save), so the build at Finish reads what the draft says.
const fdWords = s => Object.fromEntries(edLangs().map(l => [l, l === 'en' ? s : ((UI_T[s] || {})[l] || s)]));   // the build's English title, in the maker's words until Finish translates it
const FD_KNOWN = { arrival: ['arrival', 'car', 'blue', 'Getting here'], localTips: ['tips', 'home', 'green', 'Local tips'] }, FD_ASK = ['arrival'];
function fdKnownHTML(c) {
  const bl = ((c.files || {}).message || {}).blocks || [], ks = FD_ASK.filter(k => !bl.some(b => b.id === FD_KNOWN[k][0]));
  if (!ks.length) return '';
  return `<div class="cm-sub fd-known"><b>Only you know</b>${ks.map(k => { const q = Q[k] || {}, hint = k === 'arrival' ? KNOWN_HINT.arrival : q.hint;
    return `<div class="f full"><label for="fd_${k}">${esc(q.label)}</label>${hint ? `<p class="hint">${esc(hint)}</p>` : ''}<textarea id="fd_${k}" data-fdk="${k}" rows="3" placeholder="${esc(q.ph || '')}">${esc(v(k))}</textarea></div>`; }).join('')}</div>`;
}
function fdKnownInput(t) {
  const k = t.dataset.fdk, [id, icon, tone, title] = FD_KNOWN[k] || [], F = edF(); if (!id || !F.message) return;
  const lines = String(t.value).split('\n').map(s => s.trim()).filter(Boolean), bl = F.message.blocks = F.message.blocks || [];
  A[k] = t.value; queueSave();
  let i = bl.findIndex(b => b.id === id);
  if (!lines.length) { if (i >= 0 && !(bl[i].photos || []).length) bl.splice(i, 1); else if (i >= 0) delete bl[i].items; return cmQueue(); }
  if (i < 0) { const b = { id, icon, tone, title: fdWords(title) };
    if (id === 'arrival') { bl.unshift(b); i = 0; } else { const at = bl.findIndex(x => x.id === 'rules' || x.id === 'checkout'); i = at < 0 ? bl.length : at; bl.splice(i, 0, b); } }
  bl[i].items = lines.map(L6); cmQueue();
}
function fdAnswersSync() {
  const bl = ((edC().files || {}).message || {}).blocks; if (!Array.isArray(bl)) return;
  const tidy = x => String(x || '').split('\n').map(s => s.trim()).filter(Boolean).join('\n'); let ch = false;
  for (const [k, [id]] of Object.entries(FD_KNOWN)) { const b = bl.find(x => x.id === id), t = b ? tidy((b.items || []).map(edShown).join('\n')) : ''; if (tidy(A[k]) !== t) { A[k] = t; ch = true; } }
  if (ch) queueSave();
}
// 5. Ratings and reviews (the builder's optional section and its words): on the house page (in the House guide when the guide
// has none). On: the answers' switch (modules.reviews, as the builder's Guide sections writes it) and the guide's reviews file
// as the build writes it (generate-site.py: live, the listing's rating and count, its link, no quotes); off: both go.
const fdListingSrc = u => (/airbnb/i.test(u) ? 'Airbnb' : /booking\.com/i.test(u) ? 'Booking.com' : /vrbo/i.test(u) ? 'Vrbo' : '');   // the build's three names (generate-site.py LISTING_SRC)
function fdReviewsHTML() {
  if (!A.listingUrl && !A.ratingAvg) return '';
  return `<div class="cm-sub fd-rev">${cSwitch('data-fdrev="1"', 'Ratings and reviews', secOn('reviews'), 'Guests see your rating and your latest reviews as they are on your listing, with a link to read the rest. We do not choose or edit them.')}</div>`;
}
function fdReviewsSet(on) {
  A.modules = { ...Object.fromEntries(SECTIONS.map(s => [s.id, secOn(s.id)])), reviews: on }; queueSave();
  const s = edC().site = edC().site || {}, F = edF(), hp = F['house-page'] || {}, url = hp.url || cleanLink(A.listingUrl || ''), num = x => { const n = parseFloat(String(x || '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
  s.modules = { ...(s.modules || {}), reviews: on };
  if (on) F.reviews = { _doc: 'Ratings and reviews. Live from the listing, never curated by hand. rating and count: a snapshot from onboarding. quotes: the listing latest reviews as they are, [{name, date: YYYY-MM, text, lang}]. updated: YYYY-MM-DD last read, or null.',
    mode: 'live', rating: num(A.ratingAvg), count: Math.trunc(num(A.ratingCount) || 0) || null, source: fdListingSrc(url) || 'the listing', url, quotes: [], updated: null };
  else delete F.reviews;
  cmQueue(); render();
}
// 6. The town and the region (the builder's two fields and words, filled from the listing or the house's position, with their
// mark): in Name and languages. They are the answers' (town, region) and the line under the guide's name in every language
// (i18n brandSub, as the build writes it: the two joined by a comma).
const fdPlaceLab = (k, l) => `<label for="fd_${k}">${esc(l)}${A._pre && A._pre[k] ? preMark(k) : ''}</label>`;
const fdPlaceHTML = () => `<div class="f">${fdPlaceLab('town', 'Town or village')}<input id="fd_town" type="text" data-fdplace="town" value="${esc(v('town'))}" placeholder="Where the place is" autocomplete="off"></div>
  <div class="f">${fdPlaceLab('region', 'Region and country')}<input id="fd_region" type="text" data-fdplace="region" value="${esc(v('region'))}" placeholder="Region, country" autocomplete="off"></div>`;
function fdPlaceInput(t) {
  const k = t.dataset.fdplace; A[k] = t.value; if (A._pre && A._pre[k]) { const p = { ...A._pre }; delete p[k]; A._pre = p; } queueSave();
  const lab = document.querySelector(`label[for="fd_${k}"]`); if (lab) lab.querySelectorAll('.frm').forEach(x => x.remove());   // the host's own words now: the listing's mark goes
  const sub = [v('town'), v('region')].map(x => String(x).trim()).filter(Boolean).join(', '), I = edC().i18n = edC().i18n || {};
  for (const l of edLangs()) I[l] = { ...(I[l] || {}), brandSub: sub };
  cmQueue();
}
// Places the build could not name (generate-site.py, "unnamed" beside the file's items: picked on Google or kept in the deck,
// no words of the host that name them, none in our directory). Never shown to guests, never published nameless: each one
// waits here, first in its step and under "Needs you", with what is known of it (matched on Google Maps by its id, the
// distance, the host's comment) and a Name field. A name moves it into the list, open, and its facts are looked up.
const unPath = path => path.replace(/\/items$/, '/unnamed');
const cmUnnamedOf = (c, path) => { const f = (c.files || {})[path.split('/')[1]] || {}; return Array.isArray(f.unnamed) ? f.unnamed : []; };
function cmUnnamed(path) {
  const arr = cmUnnamedOf(edC(), path), base = unPath(path); if (!arr.length) return '';
  return `<section class="cm-unn" aria-label="Waiting for a name"><b>Waiting for a name</b><p class="hint">Our open directory has no name for ${arr.length > 1 ? 'these places' : 'this place'}. Guests see ${arr.length > 1 ? 'each one' : 'it'} once you name it.</p>
    ${arr.map((it, i) => { const q = `${base}/${i}`, c = edShown(it.description || {}), km = cKm(it), gn = it.gid ? gKnown(String(it.gid)) : '';   // gn: Google's own name when this visit has it in memory (a card of the deck), said, never kept (places README rule 28)
      return `<div class="cm-unr"><p class="cm-unl"><span aria-hidden="true">✓</span> Matched on <a href="${esc(it.gid ? gmLink('', it.gid) : it.gmaps || '')}" target="_blank" rel="noopener" translate="no">Google Maps</a>${gn ? `<span class="pl-nw" translate="no"> · ${esc(gn)}</span>` : ''}${km ? `<span class="pl-nw" translate="no"> · ${esc(km)}</span>` : ''}${c ? `<span class="cm-unc" translate="no">${esc(c)}</span>` : ''}</p>
        <input type="text" id="${cmId(q + '/n')}" data-unname="${esc(q)}" placeholder="Type its name" aria-label="Name of this place" autocomplete="off" enterkeyhint="done"><button class="cm-x" type="button" data-cdel="${esc(q)}" data-now="1" aria-label="Delete this place">×</button></div>`; }).join('')}</section>`;
}
function cmUnname(t) {
  const v = t.value.trim(), q = t.dataset.unname, ip = edPath(q), a = edGet(edC(), ip.slice(0, -1)), it = a && a[ip[ip.length - 1]]; if (!v || !it) return;
  { const dup = cmDupOf(cmSecOf(q), it, { gid: it.gid, name: v }); if (dup) { t.value = ''; return cmRefuse(t, dup); } }   // the same place twice (cmDupOf)
  a.splice(ip[ip.length - 1], 1);
  const f = edGet(edC(), ip.slice(0, -2)); if (f && !a.length) delete f.unnamed;
  const items = f.items = f.items || [], p = `${ip.slice(0, -2).join('/')}/items/${items.length}`;
  it.name = L6(v); if (it.gid) it.gmaps = gmLink(v, it.gid); if (!it.id || items.some(x => x.id === it.id)) it.id = 'custom-' + Date.now().toString(36);
  items.push(it); CM.open.add(p); cmQueue(); render();
  if (!it.filled) pfStart(p);
}
// A restaurant kept from the deck below (eatDecide) has no name of ours: Google's is never kept. Its lookup (pfStart, deck)
// names it from our directory; when the lookup is over (done or failed) and it still has none, it moves to "Waiting for a
// name" above, as the build puts a place nobody could name, unless the host is typing in its card. Returns whether it moved.
// The paths after it in its list move up one: what this session remembers by path follows (CM.gfind, CM.open).
function pfUnnamed(id) {
  const j = CM.pf[id]; if (!j || !j.deck || pfBusy(j)) return false;
  const p = pfPath(id), it = p && edGet(edC(), edPath(p)); if (!it || !it.gid || !cmNoName(it)) return false;
  const a = document.activeElement; if (a && a.closest && a.closest(`details.cmi[data-open="${CSS.escape(p)}"]`)) return false;
  const ip = edPath(p), list = edGet(edC(), ip.slice(0, -1)), f = edGet(edC(), ip.slice(0, -2)), i = ip[ip.length - 1];
  list.splice(i, 1); (f.unnamed = f.unnamed || []).push(it); cmPathsGone(p);
  return true;
}
// An entry at path p left its list: what the session keeps by path for the entries after it moves up one (the Google place
// said under a row, CM.gfind; the cards open, CM.open); its own goes.
function cmPathsGone(p) {
  const m = p.match(/^(.*)\/(\d+)$/); if (!m) return; const base = m[1], at = +m[2];
  const move = k => { const r = k.slice(base.length + 1).match(/^(\d+)(.*)$/); if (!k.startsWith(base + '/') || !r) return k; const n = +r[1]; return n === at ? null : n > at ? `${base}/${n - 1}${r[2]}` : k; };
  if (CM.gfind) CM.gfind = Object.fromEntries(Object.entries(CM.gfind).map(([k, v]) => [move(k), v]).filter(([k]) => k));
  const open = [...CM.open].map(move).filter(Boolean); CM.open.clear(); for (const k of open) CM.open.add(k);
}

/* --- Places to swipe: restaurants in Eat and drink (Yohann, 30 Oct 2026: "Eat and drink: optional pre-loaded swipe for
   hosts who do not want to pick by hand: yes"; built 8 Dec 2026), and bars in Nightlife (Yohann, 8 Dec 2026, after his
   test: "In both the nightlives and the food and drinks [...] we could potentially have a place that says, suggest me some
   places, and then it starts acting like the [...] swiping"; places README rule 35). One deck for the two lists (PD_KINDS:
   only the list, the search's kind, the words and the step's colour differ). Above the step's list, one quiet line and a
   button: nothing is asked of Google until it is pressed, and the host's own list stays the way to add places. Pressed: the
   Attractions deck (start.js swipeInner, swDecide, loadPlaces; SW.cat 'eat' or 'night') with Google's well-rated places
   within 8 km of the guide's house (/api/places?cat=eat or cat=night, one Nearby Search), shown live from memory (SW.mem)
   and never saved, without the places the guide holds already in Eat and drink or Nightlife (by Google id, or by name for a
   place with no id: cmDupOf's rule) or the host turned down on this device. A yes is "Find it on Google" for a place with no
   name (cmFindById): a new place with Google's id, position (30 days) and distance, no name of Google's, its lookup started
   at once (pfStart), which names it from our directory, else it waits for its name; the card is not opened and the focus
   stays on the deck. A no is kept on this device only (PD_KINDS[k].no, ids only, per guide); nothing is written to the
   guide. Undo takes back the last decision; a yes undone removes the place it added unless the host has changed it since.
   Seen to the end: one quiet line, and the deck closes. On a first draft as on a built guide (a place added by hand writes
   nothing to the answers there either). The Nightlife step exists only when the host switched the section on. --- */
const PD_KINDS = {
  eat: { sec: 'restaurants', path: 'files/restaurants/items', no: 'porta-eatno-v1', icon: 'fork', colour: 'var(--tomato)',
    ask: 'Not sure what to add? See well-rated restaurants near the house and keep the ones you would send a friend to.',
    button: 'Show restaurants near the house', title: 'Restaurants near the house' },
  night: { sec: 'nightlife', path: 'files/nightlife/items', no: 'porta-nightno-v1', icon: 'beachbar', colour: 'var(--ink)',
    ask: 'Not sure what to add? See well-rated bars near the house and keep the ones you would send a friend to.',
    button: 'Show bars near the house', title: 'Bars near the house' } };
// In memory for the visit, per list and per guide: the deck opened, its decisions (id: 'yes' | 'no'), the place each yes
// added, the last one, the ones turned down on this device.
const PD = {};
const pdIs = k => !!PD_KINDS[k];
function pdOf(k) {
  const g = (CM.g || {}).id || '', d = PD[k];
  if (d && d.gid === g) return d;
  const n = PD[k] = { gid: g, open: false, done: new Map(), added: new Map(), last: null, no: new Set() }; delete SW.lists[k];
  try { const o = JSON.parse(localStorage.getItem(PD_KINDS[k].no) || '{}'), a = o && o[g]; if (Array.isArray(a)) n.no = new Set(a.map(String)); } catch (e) { /* no storage: turned down for this visit only */ }
  return n;
}
function pdNoSave(k) {
  const D = pdOf(k), key = PD_KINDS[k].no;
  try { let o = {}; try { o = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { o = {}; }
    if (D.no.size) o[D.gid] = [...D.no]; else delete o[D.gid]; localStorage.setItem(key, JSON.stringify(o)); } catch (e) { /* no storage: this visit only */ }
}
// Where the places are looked for: the guide's house (the point distances are measured from), else nothing is offered.
const eatHouse = () => { const h = edF().house || {}; return pinOk(+h.lat, +h.lng) ? { lat: +h.lat, lng: +h.lng } : null; };
// A card the guide holds already, in Eat and drink or Nightlife: the same Google id, or the same name for a place with no id.
const pdTaken = p => { const e = [...cmPlEntries('restaurants', null), ...cmPlEntries('nightlife', null)], o = { gid: p.id, name: p.name }; return e.some(x => plSameAs(o, x)); };
// The deck: Google's list in its order, without what the guide holds or the host turned down, except what was decided in
// this visit (so the count goes on and Undo brings a card back). null while it loads.
function pdList(k) {
  const L = SW.lists[k], D = pdOf(k); if (!L) return L;
  return L.filter(p => D.done.has(p.id) || (!D.no.has(String(p.id)) && !pdTaken(p)));
}
const pdDecided = k => Object.fromEntries([...pdOf(k).done].map(([id, d]) => [id, { id, d }]));
function pdDeckHTML(k) {
  const D = pdOf(k), K = PD_KINDS[k];
  if (window.__placesOff || !eatHouse() || planRoom(K.path) === 0) return '';   // no room for one more place in the plan (plans.js)
  const intro = `<div class="pd-ask ${k}-ask" style="--pdc:${K.colour}"><p>${esc(K.ask)}</p><button class="btn small" type="button" data-eatdeck="${k}">${esc(K.button)}</button></div>`;
  if (!D.open) return intro;
  swCat(k);
  const list = pdList(k);
  if (list && !list.some(p => !D.done.has(p.id))) return pdEndHTML(k);   // seen to the end, or nothing to show: closed
  return `<section class="cm-sub pd-deck ${k}-deck" style="--pdc:${K.colour}" id="${k}Deck" tabindex="-1" aria-labelledby="${k}DeckH"><b id="${k}DeckH">${esc(K.title)}</b><p class="hint">Swipe right on the ones you would send a friend to. Only those go in your guide.</p>
    <div class="full sw sw-${k}" id="swipe">${swipeInner()}</div><p class="sr" id="swSay" aria-live="polite" translate="no"></p></section>`;
}
function pdEndHTML(k) {
  const D = pdOf(k), undo = D.last && D.done.has(D.last) ? ' <button type="button" class="sw-undo" data-swlast="1">Undo</button>' : '';
  return `<p class="cm-fdl pd-end ${k}-end" style="--pdc:${PD_KINDS[k].colour}" id="${k}Deck" tabindex="-1"><span>That is all we found near the house. Add any other place by hand below.</span>${undo}</p>`;
}
// A decision on a card (start.js swDecide). p: the card as loaded (id, lat, lng, km), from memory: no request for a yes.
function pdDecide(k, id, d, p) {
  const D = pdOf(k), K = PD_KINDS[k];
  D.done.set(id, d); D.last = id;
  if (d !== 'yes') { D.no.add(String(id)); pdNoSave(k); return; }
  if (planRoom(K.path) === 0) { D.done.delete(id); return toast('More places are not included in your plan.'); }
  if (k === 'eat' && !cmSecRow(edC(), 'restaurants')) cmEatOn();   // as "+ Add a place" (data-addit)
  if (k === 'night') cmNightEnsure();
  let a = edGet(edC(), edPath(K.path)); if (!Array.isArray(a)) { edSet(edC(), edPath(K.path), []); a = edGet(edC(), edPath(K.path)); }
  const n = edNewItem(a, K.path), km = Math.max(1, Math.round(+p.km || 0));   // by road, as /api/places?id= gives it (1.3 times the line, whole km)
  Object.assign(n, { gid: p.id, lat: p.lat, lng: p.lng, pos: gPos(), km_from_house: km, gmaps: gmLink('', p.id) }); delete n.nomap;
  a.push(n);
  const q = `${K.path}/${a.length - 1}`;
  D.added.set(id, { item: n.id, was: eatMine(n) });
  CM.gfind = CM.gfind || {}; CM.gfind[q] = { name: p.name || '', where: p.address || '', km, gid: p.id, words: '' };   // Google's name, said under the field for this visit only (cWhere)
  cmQueue();
  pfStart(q, '', true);
}
// What the host may have changed in a kept place: all but what its lookup fills (pfApply) and what the editor sets itself.
const EAT_FILLS = ['id', 'name', 'icon', 'type', 'phone', 'url', 'price', 'schedule', 'season', 'flags', 'town', 'lat', 'lng', 'km_from_house', 'pos', 'nomap', 'gmaps', 'filled'];
const eatMine = it => { const c = cmClone(it); for (const k of EAT_FILLS) delete c[k]; return JSON.stringify(c); };
function pdUndo(k) {
  const D = pdOf(k), sec = PD_KINDS[k].sec, id = D.last; if (!id || !D.done.has(id)) return;
  if (D.done.get(id) === 'yes') {
    const a = D.added.get(id), f = edF()[sec] || {};
    for (const key of ['items', 'unnamed']) { const L = f[key] || [], i = a ? L.findIndex(x => x && x.id === a.item) : -1; if (i < 0) continue;
      const p = `files/${sec}/${key}/${i}`;
      if (eatMine(L[i]) !== a.was || [...CM.open].some(o => o === p || o.startsWith(p + '/'))) { toast('This place has changed since you kept it. Delete it from the list below if you no longer want it.'); return; }   // the host's own words or an opened card: theirs now
      L.splice(i, 1); if (key === 'unnamed' && !L.length) delete f.unnamed; cmPathsGone(p); cmQueue(); break; }
    D.added.delete(id);
  } else { D.no.delete(String(id)); pdNoSave(k); }
  D.done.delete(id); D.last = null; render();
  const c = document.querySelector('#swipe .sw-card'); if (c) c.focus({ preventScroll: true });
}

/* --- Getting around: taxis, then stations and stops, on their own page (content/transport.json, section kind "transport") ---
   Its "tile" puts a one-tap tile on Home (the engine adds it after the other cards of Home). Positions come from a Google Maps link. */
I.train = svg('<rect x="5.5" y="3" width="13" height="13" rx="3"/><path d="M5.5 10h13"/><circle cx="9" cy="13" r=".9" fill="currentColor"/><circle cx="15" cy="13" r=".9" fill="currentColor"/><path d="M8.5 16l-2 4.5M15.5 16l2 4.5M7.5 19h9"/>');
I.taxi = svg('<path d="M5 11l1.6-4.2A2 2 0 0 1 8.5 5.5h7a2 2 0 0 1 1.9 1.3L19 11"/><rect x="3" y="11" width="18" height="6" rx="2"/><path d="M6 17v2M18 17v2M9 3h6"/><circle cx="7.5" cy="14" r="1" fill="currentColor"/><circle cx="16.5" cy="14" r="1" fill="currentColor"/>');   // the guide's own taxi (engine/src/modules/highlights/icons.js)
I.star = svg('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>');
const GA = { en: 'Getting around', es: 'Cómo moverse', fr: 'Se déplacer', ca: "Com moure's", de: 'Unterwegs', nl: 'Vervoer' };
const L6 = x => Object.fromEntries(edLangs().map(l => [l, typeof x === 'object' ? (x[l] || x.en || '') : x]));
function cmTrSub(c) {
  const T = (c.files || {}).transport || {}, n = (T.taxis || []).length, m = (T.stations || []).length;
  return n || m ? [n ? cmCount(n, 'taxi', 'taxis') : '', m ? cmCount(m, 'station or stop', 'stations and stops') : ''].filter(Boolean).join(', ') : 'Taxis, trains, buses';
}
// A list with at least one named entry is live (22 Nov 2026): a place or an event added by hand ("+ Add", edNewItem) used to
// stay behind "Coming soon" when the build had written its section as "soon" (a guide whose host kept no card), and a guide
// built with no restaurant had no Eat and drink to add to. Run on every change (cmQueue) and before Publish: the section's
// row goes live with the first entry that has a name, and a list with no row gets one at its place in the guide's order,
// when its switch is on (adding a place by hand switches it on: the Add button; a list the host switched off is never
// forced back). Never the other way: an empty or unnamed list changes nothing, so guests never get an empty tile from here.
const LIST_ROW = { restaurants: { kind: 'spots', labelKey: 'barsRestaurants', color: 'restaurants' }, todo: { kind: 'spots', labelKey: 'whatToDo', color: 'todo' }, nightlife: { kind: 'spots', labelKey: 'nightlife', color: 'nightlife' }, events: { kind: 'events', labelKey: 'events', color: 'events' } };   // as FIND_SECTION and cmNightEnsure write them
const LIST_ORDER = ['markets', 'restaurants', 'todo', 'nightlife', 'events'];
function cmListsLive(c) {
  const F = c && c.files; if (!F) return;
  for (const id of Object.keys(LIST_ROW)) {
    const items = (F[id] || {}).items; if (!Array.isArray(items) || !items.some(it => it && !cmNoName(it))) continue;
    const ss = (F.sections = F.sections || { sections: [] }).sections = F.sections.sections || [], row = ss.find(x => x.id === id);
    if (row) { if (row.status !== 'live') row.status = 'live'; continue; }
    if (((c.site || {}).modules || {})[id] !== true) continue;   // no section yet and not switched on: not ours to make
    const at = LIST_ORDER.indexOf(id), has = x => ss.findIndex(r => r.id === x);
    const prev = LIST_ORDER.slice(0, at).reverse().map(has).find(i => i >= 0), next = LIST_ORDER.slice(at + 1).map(has).find(i => i >= 0);
    ss.splice(prev != null ? prev + 1 : next != null ? next : ss.length, 0, { id, group: 'area', ...LIST_ROW[id], status: 'live' });
  }
}
// Eat and drink in a guide built with none: adding a place by hand switches it on; its section's row comes with the first
// place that has a name (cmListsLive).
function cmEatOn() { const site = edC().site = edC().site || {}; site.modules = { ...(site.modules || {}), restaurants: true }; }
// Nightlife: the file, its section row (after Attractions) and its switch, made with the first place.
function cmNightEnsure() {
  const f = edF(); f.nightlife = f.nightlife || { items: [] };
  const ss = (f.sections = f.sections || { sections: [] }).sections = f.sections.sections || [];
  if (!ss.some(x => x.id === 'nightlife')) { const at = ss.findIndex(x => x.id === 'todo'); ss.splice(at < 0 ? ss.length : at + 1, 0, { id: 'nightlife', group: 'area', kind: 'spots', labelKey: 'nightlife', status: 'live', color: 'nightlife' }); }
  const site = edC().site = edC().site || {}; site.modules = { ...(site.modules || {}), nightlife: true };
}
// The file, its section row and its switch, made the first time something is added (a guide built without one).
function cmTrEnsure() {
  const f = edF(); f.transport = f.transport || { taxis: [], stations: [], tile: null };
  const ss = (f.sections = f.sections || { sections: [] }).sections = f.sections.sections || [];
  if (!ss.some(x => x.id === 'transport')) { const at = ss.findIndex(x => x.id === 'emergency'); ss.splice(at < 0 ? ss.length : at + 1, 0, { id: 'transport', kind: 'transport', group: 'house', status: 'live', labelKey: 'gettingAround' }); }
  const site = edC().site = edC().site || {}; site.modules = { ...(site.modules || {}), transport: true };
  return f.transport;
}
const cmMode = s => s.mode === 'bus' ? 'bus stop' : ['metro', 'tram'].includes(s.mode) ? 'stop' : 'station';
const SP_MODES = ['bus', 'metro', 'tram'];   // the Public transport part's stops (16 Nov 2026); a train stays in Trains
const spWord = m => ({ bus: 'Bus', metro: 'Metro', tram: 'Tram' })[m] || 'Train';
function cTaxi(p, x) {
  return cCard(p, edShown(x.name) || 'New taxi', [x.phone, x.always ? 'open 24 h' : ''].filter(Boolean).join(' · '), `${txsFrom(x)}<div class="grid">${cf('Name', p + '/name', x.name, { i18n: true, half: true })}${cf('Phone', p + '/phone', x.phone || '', { type: 'tel', half: true })}
    ${cf('Line under the name', p + '/sub', x.sub, { i18n: true, ph: 'Home pickup in about 30 min' })}${cf('What guests need to know', p + '/what', x.what, { i18n: true, long: true })}</div>
    ${cSwitch(`data-cbool="${p}/always"`, 'Open 24 h', !!x.always)}
    <div class="f full"><span class="lab">Other numbers</span>${(x.alt || []).map((a, j) => `<div class="cm-dayrow"><div class="grid" style="flex:1">${cf('Name', `${p}/alt/${j}/name`, a.name, { i18n: true, half: true })}${cf('Phone', `${p}/alt/${j}/phone`, a.phone || '', { type: 'tel', half: true })}</div><button class="cm-x" type="button" data-cdel="${p}/alt/${j}" data-now="1" aria-label="Remove this number">×</button></div>`).join('')}
      <button class="btn small cm-add" type="button" data-addalt="${p}/alt">+ Add another number</button></div>
    <div><button class="btn small danger" type="button" data-cdel="${p}">Delete this taxi</button></div>`);
}
function cStation(p, s) {
  const placed = typeof s.lat === 'number' && !(s.lat === 0 && s.lng === 0), L = (CM.lines || {})[s.id] || {}, auto = s.auto || {}, more = p + '/more';
  const badges = (s.badges || []).filter(b => b.t).map(b => `<span class="cm-badge" style="background:${esc(b.c || '#1D4FA0')};color:${b.ink ? '#121212' : '#fff'}">${esc(b.t)}</span>`).join('');
  const to = (s.to || []).filter(d => edShown(d.dest)).map(d => `<li><b>${esc(edShown(d.dest))}</b>${d.time ? ' ' + esc(d.time) : ''}${edShown(d.note) ? ' · ' + esc(edShown(d.note)) : ''}</li>`).join('');
  const ours = !!s.src && s.src.from === 'renfe';   // from our file of Renfe's timetables: nothing to look up, nothing to refresh
  const stopOf = !!s.src && !!s.src.by;           // a stop from our file of Spain's stops (metro, tram, bus): its lines, how often, read-only
  const FQ = ['A few a day', 'A few a day', 'About every hour', 'About every half hour', 'Every 15 min or more often'];
  const found = stopOf ? `<div class="cm-found"><div class="cm-row cm-foundh"><b>Lines and how often</b></div>
      <p class="hint cm-spsrc">${esc(`From ${spsSourceName(s)}'s open timetables, ${trsDate(s.src.at)}.`)}</p>
      <ul class="cm-splines">${(s.lines || []).map(l => `<li>${l.t ? trsBadge({ t: l.t, c: l.c || 'var(--pine)', ink: l.ink }) + ' ' : ''}<span class="cm-spn" translate="no">${esc(l.n)}</span> <small>${esc(FQ[Math.min(4, Math.max(1, +l.f || 1))])}</small></li>`).join('')}</ul>
      <p class="hint cm-trfacts">${s.km ? `<span>${esc(s.walk ? `${s.walk} min on foot from the house.` : `${Math.round(s.km)} km from the house, about ${s.min || cmMin(Math.round(s.km))} min by car.`)}</span> ` : ''}${s.link ? `<a href="${esc(s.link)}" target="_blank" rel="noopener">Timetable</a>` : ''}</p></div>`
    : ours ? `<div class="cm-found"><div class="cm-row cm-foundh"><b>Lines and where they go</b></div>
      <p class="hint">${esc(`From Renfe's timetables, data of ${trsDate(s.src.at)}. Usual times by direct train.`)}${s.brands && s.brands.at ? ` <span class="cm-brandsat">${esc(`iryo and Ouigo: checked on ${trsDate(s.brands.at)}.`)}</span>` : ''}</p>
      ${badges ? `<div class="cm-badges">${badges}</div>` : ''}${to ? `<ul class="cm-to">${to}</ul>` : ''}
      <p class="hint cm-trfacts">${s.km ? `<span>${esc(s.walk ? `${s.walk} min on foot from the house.` : `${s.km} km from the house, about ${s.min || cmMin(s.km)} min by car.`)}</span> ` : ''}${s.link ? `<a href="${esc(s.link)}" target="_blank" rel="noopener">Timetable</a>` : ''}</p></div>`
    : `<div class="cm-found"><div class="cm-row cm-foundh"><b>Lines and where they go</b><button class="btn small" type="button" data-trlines="${esc(s.id)}"${L.busy || !placed ? ' disabled' : ''}>${L.busy ? 'Looking…' : badges ? 'Refresh the lines' : 'Find the lines'}</button></div>
      <p class="hint" id="cmLines-${esc(s.id)}" role="status">${esc(L.msg || (!placed ? 'Set its pin first (below), then we look up its lines.' : auto.checked ? `Found on the web${auto.operator ? ' (' + auto.operator + ')' : ''}, checked ${auto.checked}. Refresh any time.` : badges ? 'Refresh to look them up again.' : 'We look up the lines through it and where they go. Nothing to type.'))}</p>
      ${badges ? `<div class="cm-badges">${badges}</div>` : ''}${to ? `<ul class="cm-to">${to}</ul>` : ''}</div>`;
  const rowBadges = (s.badges || []).filter(b => String(b.t || '').trim()).map(trsBadge).join('');   // the lines in their colours in the closed row (the coordinator's review, 16 Nov 2026)
  return cCard(p, edShown(s.name) || 'New ' + cmMode(s), [spWord(s.mode), s.walk ? s.walk + ' min on foot' : s.min ? s.min + ' min by car' : '', placed ? '' : 'no pin yet'].filter(Boolean).join(' · '), `${found}
    <div class="grid">${cf('In a few words', p + '/tag', s.tag, { i18n: true, half: true, ph: 'Reliable, slow' })}${s.walk ? cf('Minutes on foot from the house', p + '/walk', s.walk, { type: 'number', half: true }) : cf('Minutes by car from the house', p + '/min', s.min, { type: 'number', half: true })}
    ${cf('What guests need to know', p + '/what', s.what, { i18n: true, long: true, ph: 'What only you know: is it reliable, is there internet on the way, where to park, which ticket to buy' })}</div>
    ${stopOf ? `<details class="cm-more" data-open="${esc(more)}"${CM.open.has(more) ? ' open' : ''}><summary>Change the name or the timetable link</summary><div class="grid">
    ${cf('Name', p + '/name', s.name, { i18n: true, half: true })}${cf('Timetable link', p + '/link', s.link || '', { type: 'url', half: true })}</div></details>`
    : `<details class="cm-more" data-open="${esc(more)}"${CM.open.has(more) ? ' open' : ''}><summary>Change the name, the pin, the lines or the times by hand</summary><div class="grid">
    <div class="f"><label for="${cmId(p + '/mode')}">Kind</label><select id="${cmId(p + '/mode')}" data-p="${p}/mode" data-t="str"><option value="train"${!SP_MODES.includes(s.mode) ? ' selected' : ''}>Train station</option><option value="metro"${s.mode === 'metro' ? ' selected' : ''}>Metro</option><option value="tram"${s.mode === 'tram' ? ' selected' : ''}>Tram</option><option value="bus"${s.mode === 'bus' ? ' selected' : ''}>Bus stop</option></select></div>
    ${cf('Name', p + '/name', s.name, { i18n: true, half: true })}${cf('Timetable link', p + '/link', s.link || '', { type: 'url', half: true })}${cf('Google Maps link', p + '/gmaps', s.gmaps || '', { type: 'url', half: true })}
    <div class="f full"><label for="${cmId(p + '/gm')}">Move the pin: paste a Google Maps link</label><p class="hint">${placed ? `Now at ${(+s.lat).toFixed(4)}, ${(+s.lng).toFixed(4)}${s.km ? `, ${s.km} km from the house` : ''}.` : 'It shows in the guide once its pin is set.'} Use the long link from the browser bar: it holds the position.</p><input id="${cmId(p + '/gm')}" type="text" inputmode="url" data-gm="${p}" placeholder="https://www.google.com/maps/…"></div></div>
    <div class="f full"><span class="lab">Lines</span><p class="hint">Short names in the line's colour, like R4.</p>${(s.badges || []).map((b, j) => `<div class="cm-dayrow"><input type="text" data-p="${p}/badges/${j}/t" data-t="str" value="${esc(b.t || '')}" aria-label="Line name" placeholder="R4"><input type="color" class="cm-lc" data-p="${p}/badges/${j}/c" data-t="str" value="${esc(/^#[0-9a-f]{6}$/i.test(b.c || '') ? b.c : '#1D4FA0')}" aria-label="Line colour"><button class="cm-x" type="button" data-cdel="${p}/badges/${j}" data-now="1" aria-label="Remove this line">×</button></div>`).join('')}
      <button class="btn small cm-add" type="button" data-addbadge="${p}/badges">+ Add a line</button></div>
    <div class="f full"><span class="lab">Journey times</span>${(s.to || []).map((d, j) => `<div class="cm-sub"><div class="grid">${cf('To', `${p}/to/${j}/dest`, d.dest, { i18n: true, half: true, ph: 'Barcelona' })}${cf('Time', `${p}/to/${j}/time`, d.time || '', { half: true, ph: '1 h 30' })}${cf('Note', `${p}/to/${j}/note`, d.note, { i18n: true, ph: '1 change' })}</div><div><button class="btn small danger" type="button" data-cdel="${p}/to/${j}" data-now="1">Remove this destination</button></div></div>`).join('')}
      <button class="btn small cm-add" type="button" data-addto="${p}/to">+ Add a destination</button></div>
    </details>`}
    <div><button class="btn small danger" type="button" data-cdel="${p}">Delete this ${cmMode(s)}</button></div>`, null, '', '', rowBadges ? `<span class="cm-cbadges" translate="no">${rowBadges}</span>` : '');
}
// Stations and stops (29 Oct 2026, Yohann: "the host only adds added-value data"): the host gives a name or a Google Maps
// link; Google gives the place, and the guide worker looks up the lines through it and the main places they reach (job
// "find-transport", worker/guide-worker.mjs transportJob), in the guide's languages. "Refresh the lines" asks again. The host
// writes only what only they know; everything we found stays editable under "by hand".
const cmStopWord = /station|estaci|gare|bahnhof|stazione|halt|stop|parada|arr[eê]t|\bbus\b|tren|train|metro|tram/i;
// cmMin (minutes by car from the house, a first guess the host can change) is engine/src/modules/transport/pick.js's, pasted by build.py.
async function cmStopAdd(btn) {
  const mode = btn && btn.dataset.stopadd === 'bus' ? 'bus' : 'train', v = ((document.getElementById('c_stopq_' + mode) || {}).value || '').trim(), h = edF().house || {};
  CM.stopMode = mode;
  if (!v) { CM.stopMsg = 'Type its name, or paste its Google Maps link.'; return render(); }
  CM.stopMsg = 'Looking it up on Google…'; if (btn) btn.disabled = true; render();
  try {
    const link = /^https?:\/\//.test(v), pos = link ? edParseMaps(v) : null;
    const named = link ? decodeURIComponent((v.match(/\/place\/([^/@?]+)/) || [])[1] || '').replace(/\+/g, ' ') : v;
    // Google gives the id and the position only (dated: kept 30 days, renewed by the monthly run); the name is the host's.
    let place = null;
    if (named && h.lat) {
      const q = cmStopWord.test(named) ? named : `${named} ${mode === 'bus' ? 'bus stop' : 'train station'}`;
      const d = await (await fetch(`/api/places?q=${encodeURIComponent(q)}&lat=${h.lat}&lng=${h.lng}`)).json();
      place = d && d.place;
      if (place && pos && edKm(pos.lat, pos.lng, place.lat, place.lng) > 1) place = null;   // the link wins over a namesake elsewhere
    }
    if (!place && pos) place = { lat: pos.lat, lng: pos.lng, km: h.lat ? edKm(h.lat, h.lng, pos.lat, pos.lng) : 0 };
    if (!place) throw new Error(link ? 'This link has no place in it. Use the long link from the browser bar, or type the name.' : 'Not found on Google. Try its full name, or paste its Google Maps link.');
    const name = psWords(named);
    if (!name) throw new Error('Found the spot, but not its name. Type its name instead.');
    const T = cmTrEnsure(), id = mode + '-' + Date.now().toString(36), g = place.id ? { gid: place.id, pos: gPos() } : {};
    (T.stations = T.stations || []).push({ id, mode, name: L6(name), lat: place.lat, lng: place.lng, km: place.km || 0, ...g, min: cmMin(place.km), tag: L6(''), what: L6(''), link: '', gmaps: place.id ? gmLink(name, place.id) : (link ? v : ''), badges: [], to: [] });
    CM.open.add('files/transport/stations/' + (T.stations.length - 1));
    CM.stopMsg = ''; cmQueue(); render(); cmLines(id);
  } catch (e) { CM.stopMsg = /fetch/i.test(e.message) ? 'Google could not be reached. Try again.' : e.message; render(); }
}
async function cmLines(id) {
  CM.lines = CM.lines || {};
  const s = ((edF().transport || {}).stations || []).find(x => x.id === id); if (!s || (CM.lines[id] || {}).busy) return;
  const st = CM.lines[id] = { busy: true, msg: 'Looking up the lines through it and where they go. About a minute.' }; render();
  const end = msg => { st.busy = false; st.msg = msg; render(); };
  try {
    await cmSave();
    const j = await sb('/rest/v1/guide_jobs', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { guide_id: CM.g.id, kind: 'find-transport', langs: edLangs(), params: { id, mode: s.mode, name: edShown(s.name), lat: s.lat, lng: s.lng } } });
    const jid = j && j[0] && j[0].id; if (!jid) throw new Error('Could not start');
    for (let i = 0; i < 150; i++) {
      await new Promise(r => setTimeout(r, 4000)); await ensureFresh();
      const r = await sb('/rest/v1/guide_jobs?select=status,message,result&id=eq.' + jid), x = r && r[0]; if (!x) continue;
      if (x.status === 'failed') return end('Did not work: ' + (x.message || 'try again later'));
      if (x.status === 'done') { const n = cmLinesApply(x.result || {}); if (n) cmQueue(); return end(n ? `Found ${cmCount(n, 'line', 'lines')}${(x.result.to || []).length ? ' and ' + cmCount(x.result.to.length, 'destination', 'destinations') : ''}. Check them, add your own words, then publish.` : (x.message || 'No lines found on the web. Add them by hand below.')); }
      if (x.message && x.message !== st.msg) { st.msg = x.message; const el = document.getElementById('cmLines-' + id); if (el) el.textContent = x.message; }
    }
    end('Still looking. Press Refresh in a while.');
  } catch (e) { end('Did not work: ' + niceError(e)); }
}
// What the worker found goes into this open copy too (it also saved it in the draft), so nothing typed meanwhile is lost.
function cmLinesApply(r) {
  const s = ((edF().transport || {}).stations || []).find(x => x.id === r.id); if (!s) return 0;
  if (Array.isArray(r.badges)) s.badges = r.badges;
  if (Array.isArray(r.to)) s.to = r.to;
  if (r.link && (!s.link || s.link === (s.auto || {}).link)) { s.link = r.link; s.linkKey = 'timetable'; }   // never over the host's own link
  const ls = edLangs(), nm = s.name || {};
  if (r.name && ls.every(l => (nm[l] || '') === (nm[ls[0]] || ''))) s.name = { ...nm, ...r.name };   // still the one name Google gave: now in each language
  s.auto = { checked: r.checked, operator: r.operator || '', link: r.link || '', sources: r.sources || [] };
  return (r.badges || []).length;
}
// The step, mode by mode (Yohann, 16 Nov 2026: "you would go like from mode to mode. So like taxi [...] Then you would move
// into trains, and then here you'd just be able to type a train station, and by default it would add it [...] Then we
// could do the same thing with bus stops"): Taxi, then Trains (typed from our file of Spain's stations, trsLoad and trsPick
// below; "Not in the list?" opens the old way, a name or a Google Maps link and the worker's lookup), then Bus stops (the
// old way). Each kind under its heading with one line on what goes there. Nothing of an older guide is rewritten.
function cmStopBox(mode) {
  const train = mode === 'train', q = 'c_stopq_' + mode;
  return `<div class="cm-find cm-stopadd"><b>${train ? 'Add another station' : 'Add a bus stop'}</b><p class="hint">Its name, or its Google Maps link. We find it on the map, then look up its lines and where they go.</p>
      <div class="cm-row"><input id="${q}" type="text" enterkeyhint="go" placeholder="Name or Google Maps link" aria-label="Its name, or its Google Maps link"><button class="btn small primary" type="button" data-stopadd="${mode}">Add</button></div>
      ${CM.stopMsg && (CM.stopMode || 'train') === mode ? `<p class="hint" role="status">${esc(CM.stopMsg)}</p>` : ''}</div>`;
}
function cmTransport(c) {
  const T = (c.files || {}).transport, P = 'files/transport', S = (T && T.stations) || [];
  const rows = mode => S.map((x, i) => [x, i]).filter(([x]) => SP_MODES.includes(x.mode) === (mode === 'bus')).map(([x, i]) => cStation(`${P}/stations/${i}`, x)).join('');
  trsLoad();   // our file of Spain's stations, once, in the background: there before the host types
  txsAsk();    // the taxis of our open directory near the house, once, in the background
  axsAsk();    // the ride apps that work near the house, once, in the background
  spsLoad();   // our file of Spain's stops, the cells around the house, once, in the background
  const trains = rows('train'), buses = rows('bus');
  const top = T ? `${cSwitch('data-trtile', 'Show as a tile on the home page', !!T.tile, 'Getting around always has its own page. As a card it also sits on your home page, one tap away: move it in Home page.')}
    ${T.tile ? `<div class="grid">${cf('Tile title', P + '/tile/name', T.tile.name, { i18n: true, half: true, ph: 'Taxi & train' })}${cf('Line under it', P + '/tile/sub', T.tile.sub, { i18n: true, half: true, ph: 'Taxi in 30 min, 3 stations' })}</div>` : ''}
    <div class="grid">${cf('Line under the page title', P + '/lead', T.lead, { i18n: true, ph: 'Three ways to get around without a car.' })}</div>` : '';
  return `${top}
    <h3 class="cm-h">Taxi</h3><p class="hint cm-hl">The taxis you would call yourself, with their numbers.</p>
    <div class="cm-list">${((T && T.taxis) || []).map((x, i) => cTaxi(`${P}/taxis/${i}`, x)).join('') || '<p class="hint">No taxi yet.</p>'}</div>
    <div id="c_txnear">${txsNearHTML()}</div>
    <div class="cm-row"><button class="btn small" type="button" data-tradd="taxi">+ Add a taxi</button></div>
    <div id="c_axapps">${axsHTML()}</div>
    <h3 class="cm-h">Trains</h3><p class="hint cm-hl">${partOn('transport/trains') ? 'The train stations guests can use. Type one: its lines and journey times come with it.' : 'The train stations guests can use.'}</p>
    <div class="cm-list">${trains || `<div id="c_trnear">${trsNearHTML()}</div>`}</div>
    ${!partOn('transport/trains') ? cmStopBox('train') : `<div class="cm-trfind"><label for="c_trq">Type a train station</label>
      <input id="c_trq" type="text" data-trq role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="c_trsug" autocomplete="off" enterkeyhint="search" placeholder="${esc(trsExample())}">
      <div class="pl-sug" id="c_trsug" role="listbox" aria-label="Train stations" hidden></div>
      <p class="hint" id="c_trmsg" role="status">${TRS.failed ? esc('The list of stations could not be loaded. Use “Not in the list?” below.') : ''}</p>
      <button class="pl-link cm-trold" type="button" data-trold aria-expanded="${!!CM.trOld}">Not in the list?</button></div>
    ${CM.trOld ? cmStopBox('train') : ''}`}
    <h3 class="cm-h">Public transport</h3><p class="hint cm-hl">Metro, tram and bus stops guests can use near the house.</p>
    <div class="cm-list">${buses || '<p class="hint">No stop yet.</p>'}</div>
    ${!partOn('transport/stops') ? cmStopBox('bus') : `<div id="c_spnear">${spsNearHTML()}</div>
    <div class="cm-trfind"><label for="c_spq">Type a stop or station</label>
      <input id="c_spq" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="c_spsug" autocomplete="off" enterkeyhint="search" placeholder="Its name">
      <div class="pl-sug" id="c_spsug" role="listbox" aria-label="Stops and stations" hidden></div>
      <p class="hint" id="c_spmsg" role="status">${SPS.failed ? esc('The list of stations could not be loaded. Use “Not in the list?” below.') : ''}</p>
      <button class="pl-link cm-trold" type="button" data-spold aria-expanded="${!!CM.spOld}">Not in the list?</button></div>
    ${CM.spOld ? cmStopBox('bus') : ''}`}`;
}
/* --- Taxis near the house (16 Nov 2026, engine/src/modules/transport/README.md, "The taxis found"): when the step opens
   and the house has a position, the worker is asked once for the taxis of our open directory around it (job
   find-transport, params { what: 'taxis' }: free, nothing written into the guide). No waiting state. When it answers,
   "Near your house" under the guide's taxis, in the stations' look; each one a button that adds it at once, opened, as
   the generator writes one (taxis.js txEntry: its name, town and number, credited to the directory, no words of the
   host's). A taxi the guide has (same number) is not offered. Nothing found, no position, or the job failing: nothing. */
const TXS = { asked: false, list: [] };
const txsHave = () => ((edF().transport || {}).taxis || []).flatMap(t => [t.phone, ...((t.alt || []).map(a => a.phone))]).filter(Boolean);
const txsNear = () => { const have = new Set(txsHave().map(txKey)); return TXS.list.filter(t => !have.has(txKey(t.phone))).slice(0, 4); };
function txsNearHTML() {
  const L = TXS.shown = txsNear(); if (!L.length) return '';
  return `<section class="cm-trnear cm-txnear" aria-label="Near your house"><b class="cm-trnh">Near your house</b><p class="hint">From an open directory. Pick one to add it.</p>
    <div class="pl-sug cm-nearl">${L.map((t, i) => `<button type="button" class="pl-tw cm-trs" data-txnear="${i}">${kTile(I.taxi, 'var(--tomato)', true)}<span><b translate="no">${esc(txName(t.name))}</b><small translate="no">${esc(t.town)}<span class="cm-trkm">${t.km}\u00a0km</span><span class="cm-trkm">${esc(txPhone(t.phone))}</span></small></span></button>`).join('')}</div></section>`;
}
async function txsAsk() {
  const h = edF().house || {}; if (TXS.asked || !CM.g || !tpPlaced(h)) return; TXS.asked = true;
  try {
    await ensureFresh();
    const j = await sb('/rest/v1/guide_jobs', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { guide_id: CM.g.id, kind: 'find-transport', langs: edLangs(), params: { what: 'taxis' } } });
    const jid = j && j[0] && j[0].id; if (!jid) return;
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, i ? 4000 : 2000)); await ensureFresh();
      const r = await sb('/rest/v1/guide_jobs?select=status,result&id=eq.' + jid), x = r && r[0]; if (!x) continue;
      if (x.status === 'failed') return;
      if (x.status === 'done') { TXS.list = Array.isArray((x.result || {}).taxis) ? x.result.taxis : []; const b = document.getElementById('c_txnear'); if (b) b.innerHTML = txsNearHTML(); return; }
    }
  } catch (e) { /* nothing said: the host types their own */ }
}
function txsPick(i) {
  const t = (TXS.shown || [])[i]; if (!t) return;
  const T = cmTrEnsure(); (T.taxis = T.taxis || []).push(txEntry(t, edLangs(), { at: new Date().toISOString().slice(0, 10) }));
  CM.open.add('files/transport/taxis/' + (T.taxis.length - 1)); cmQueue(); render();
}
/* --- Ride apps (16 Nov 2026, engine/src/modules/transport/README.md, "The ride apps"): one switch per app (Uber, Cabify,
   Bolt, Freenow). The step asks once which work near the house (job find-transport, params { what: 'apps' }, from our shared record;
   no waiting state); one that does and is off says so quietly. On writes the app into the guide's apps, off removes it;
   the host may switch on any of them (they know their town better than our record). */
const AXS = { asked: false, near: [] };
function axsHTML() {
  const T = edF().transport || {}, on = new Set((T.apps || []).map(a => a.id)), near = new Set(AXS.near.map(a => a.id));
  const shown = partOn('transport/apps') ? AX_APPS : AX_APPS.filter(a => on.has(a.id)); if (!shown.length) return '';   // where the part is off: only the apps the guide already has, to take out (launch.js)
  return `<div class="cm-axapps"><b class="cm-axh">Ride apps</b><p class="hint">Apps guests can book a ride with: they get a button that opens the app.</p>
    ${shown.map(a => cSwitch(`data-axapp="${esc(a.id)}"`, a.name, on.has(a.id), near.has(a.id) && !on.has(a.id) ? 'works near your house' : '')).join('')}</div>`;
}
async function axsAsk() {
  const h = edF().house || {}; if (AXS.asked || !CM.g || !tpPlaced(h) || !partOn('transport/apps')) return; AXS.asked = true;
  try {
    await ensureFresh();
    const j = await sb('/rest/v1/guide_jobs', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { guide_id: CM.g.id, kind: 'find-transport', langs: edLangs(), params: { what: 'apps' } } });
    const jid = j && j[0] && j[0].id; if (!jid) return;
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, i ? 4000 : 2000)); await ensureFresh();
      const r = await sb('/rest/v1/guide_jobs?select=status,result&id=eq.' + jid), x = r && r[0]; if (!x) continue;
      if (x.status === 'failed') return;
      if (x.status === 'done') { AXS.near = Array.isArray((x.result || {}).apps) ? x.result.apps : []; const b = document.getElementById('c_axapps'); if (b) b.innerHTML = axsHTML(); return; }
    }
  } catch (e) { /* nothing said: the switches stay as they are */ }
}
function axsToggle(id) {
  const a = AX_APPS.find(x => x.id === id); if (!a) return;
  const T = cmTrEnsure(), cur = T.apps || [];
  if (cur.some(x => x.id === id)) T.apps = cur.filter(x => x.id !== id);
  else { const found = AXS.near.find(x => x.id === id); T.apps = AX_APPS.filter(x => x.id === id || cur.some(c => c.id === x.id)).map(x => cur.find(c => c.id === x.id) || axEntry(found || x, new Date().toISOString().slice(0, 10))); }
  if (!T.apps.length) delete T.apps;
}
/* --- Food delivery apps (8 Dec 2026, engine/src/modules/places/README.md, rule 36; Yohann, 10 Nov 2026: "Food delivery
   apps, the same way"): under Eat and drink's list, one switch per app (Glovo, Uber Eats, Just Eat), as the ride apps' in
   Getting around. Only where the launch desk's part restaurants/delivery is on for the house (partOn; on in no country
   today): off, no part and no job, unless the guide already holds some, which are shown to take out. The step asks once
   which deliver near the house (job find-transport, params { what: 'delivery' }, from our shared record; no waiting state);
   one that does and is off says so quietly. On writes the app into files/restaurants/delivery (places/delivery.js dlEntry),
   off removes it; the host may switch on any of them. Nothing found or the job failing: the switches, plain. */
const DLS = { asked: false, near: [] };
function dlsPart() { dlsAsk(); return `<div id="c_dlapps">${dlsHTML()}</div>`; }
function dlsHTML() {
  const R = edF().restaurants || {}, on = new Set((R.delivery || []).map(a => a.id)), near = new Set(DLS.near.map(a => a.id));
  const shown = partOn('restaurants/delivery') ? DL_APPS : DL_APPS.filter(a => on.has(a.id)); if (!shown.length) return '';
  return `<div class="cm-axapps cm-dlapps"><b class="cm-axh">Food delivery</b><p class="hint">Guests see a button that opens the app. Switch on only the ones that deliver to your house.</p>
    ${shown.map(a => cSwitch(`data-dlapp="${esc(a.id)}"`, a.name, on.has(a.id), near.has(a.id) && !on.has(a.id) ? 'delivers near your house' : '')).join('')}</div>`;
}
async function dlsAsk() {
  const h = edF().house || {}; if (DLS.asked || !CM.g || !tpPlaced(h) || !partOn('restaurants/delivery') || !planJob('find-transport')) return; DLS.asked = true;   // (the search is a job of the worker: not where the house's plan leaves it out, plans.js)
  try {
    await ensureFresh();
    const j = await sb('/rest/v1/guide_jobs', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { guide_id: CM.g.id, kind: 'find-transport', langs: edLangs(), params: { what: 'delivery' } } });
    const jid = j && j[0] && j[0].id; if (!jid) return;
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, i ? 4000 : 2000)); await ensureFresh();
      const r = await sb('/rest/v1/guide_jobs?select=status,result&id=eq.' + jid), x = r && r[0]; if (!x) continue;
      if (x.status === 'failed') return;
      if (x.status === 'done') { DLS.near = Array.isArray((x.result || {}).apps) ? x.result.apps : []; const b = document.getElementById('c_dlapps'); if (b) b.innerHTML = dlsHTML(); return; }
    }
  } catch (e) { /* nothing said: the switches stay as they are */ }
}
function dlsToggle(id) {
  const a = DL_APPS.find(x => x.id === id); if (!a) return;
  const f = edF(), R = f.restaurants = f.restaurants || { items: [] }, cur = R.delivery || [];
  if (cur.some(x => x.id === id)) R.delivery = cur.filter(x => x.id !== id);
  else { const found = DLS.near.find(x => x.id === id); R.delivery = DL_APPS.filter(x => x.id === id || cur.some(c => c.id === x.id)).map(x => cur.find(c => c.id === x.id) || dlEntry(found ? { ...found, at: (found.src || {}).at } : x, new Date().toISOString().slice(0, 10))); }   // found: the date of its search
  if (!R.delivery.length) delete R.delivery;
}
/* --- Public transport (16 Nov 2026, engine/src/modules/transport/README.md, "Public transport found"): metro, tram and bus
   stops from our file of Spain's stops (at STOPS_BASE, build.py: our storage; index.json, then the 4 cells around the house it lists,
   loaded once when the step opens, no waiting state). "Near your house" (stops.js spNear: by distance, whatever the kind),
   "Type a stop or station" (spFind: metro, then tram, then bus; one the guide has is listed and said so); a pick is added
   at once, opened, as the generator writes one (spEntry). Nothing loaded: no "Near your house", and the field says so. */
const SPS = { asked: false, index: null, stops: [], failed: false, near: [], list: [], on: -1 };
// Our file of stops around a house: its index and the stops of the 4 cells around it (stops.js spCells). One fetch for the
// editor (spsLoad) and for the builder's Getting around step (start.js tfLoad, 1 Dec 2026); it throws when the index is not there.
async function spsFetch(h) {
  const ix = await fetch(STOPS_BASE() + 'index.json').then(r => r.ok ? r.json() : null);   // STOPS_BASE: build.py, one setting
  if (!ix || !ix.cells) throw new Error('no index');
  const cells = spCells(h).filter(c => ix.cells[c]);
  const got = await Promise.all(cells.map(c => fetch(STOPS_BASE() + c + '.json').then(r => r.ok ? r.json() : { stops: [] }).catch(() => ({ stops: [] }))));
  return { index: ix, stops: got.flatMap(g => g.stops || []) };
}
async function spsLoad() {
  const h = edF().house || {}; if (SPS.asked || !tpPlaced(h) || !partOn('transport/stops')) return; SPS.asked = true;   // our stops are for the countries this part is on in (launch.js)
  try { const r = await spsFetch(h); SPS.index = r.index; SPS.stops = r.stops; } catch (e) { SPS.failed = true; const m = document.getElementById('c_spmsg'); if (m) m.textContent = 'The list of stations could not be loaded. Use “Not in the list?” below.'; return; }
  const b = document.getElementById('c_spnear'); if (b) b.innerHTML = spsNearHTML();
  const el = document.getElementById('c_spq'); if (el && el.value.trim()) spsType(el);
}
const spsHave = () => trsStations().map(x => x.id);
const spsSourceName = s => (((SPS.index || {}).sources || []).find(x => x.id === s.src.from) || {}).name || s.src.by;
const spsIcon = k => kTile(ENG_ICON[k === 'rail' ? 'train' : k] || ENG_ICON.bus, 'var(--pine)', true);
const spsRow = (x, attrs, extra = '') => `<button type="button" class="pl-tw cm-trs" ${attrs}>${spsIcon(x.st.k)}<span><b translate="no">${esc(x.st.n)}</b><small translate="no">${(x.st.lines || []).filter(l => l.t).slice(0, 8).map(l => trsBadge({ t: l.t, c: l.c || 'var(--pine)', ink: l.ink })).join('')}${x.walk != null ? `<span class="cm-trkm">${x.walk <= 25 ? tr(`${x.walk} min on foot`) : x.km + '\u00a0km'}</span>` : ''}${extra}</small></span></button>`;
function spsNearHTML() {
  const h = edF().house || {}, L = SPS.near = SPS.stops.length ? spNear(h, SPS.stops, { have: spsHave() }) : [];
  if (!L.length) return '';
  return `<section class="cm-trnear cm-spnear" aria-label="Near your house"><b class="cm-trnh">Near your house</b><p class="hint">From open timetables. Tap one to add it.</p>
    <div class="pl-sug cm-nearl">${L.map((x, i) => spsRow(x, `data-spnear="${i}"`)).join('')}</div></section>`;
}
function spsType(el) {
  SPS.list = SPS.stops.length ? spFind(el.value, edF().house || {}, SPS.stops, { have: spsHave() }) : []; SPS.on = -1;
  const box = document.getElementById('c_spsug'); if (!box) return;
  box.innerHTML = SPS.list.map((x, i) => spsRow(x, `role="option" id="c_spsug_${i}" data-spi="${i}" aria-selected="${i === SPS.on}"${x.has ? ' aria-disabled="true"' : ''}`, x.has ? `<span class="cm-sphas">${esc(tr('Already in your guide.'))}</span>` : '')).join('');
  box.hidden = !SPS.list.length; el.setAttribute('aria-expanded', String(!!SPS.list.length));
  const m = document.getElementById('c_spmsg'); if (m && !SPS.failed) m.textContent = el.value.trim().length >= 2 && SPS.stops.length && !SPS.list.length ? 'No stop by that name near the house.' : '';
}
function spsPick(x) {
  if (!x || x.has || !SPS.index) return;
  const T = cmTrEnsure(), e = spEntry(x.st, edF().house || {}, (SPS.index.sources || [])[x.st.s], edLangs());
  (T.stations = T.stations || []).push(e); CM.open.add('files/transport/stations/' + (T.stations.length - 1));
  SPS.list = []; cmQueue(); render();
}
document.addEventListener('input', e => { if (CM.on && e.target && e.target.id === 'c_spq') spsType(e.target); });
document.addEventListener('mousedown', e => { if (e.target.closest && e.target.closest('#c_spsug')) e.preventDefault(); });
document.addEventListener('keydown', e => {
  if (!CM.on || !e.target || e.target.id !== 'c_spq') return; const n = SPS.list.length;
  if (e.key === 'Escape' && n) { e.preventDefault(); SPS.list = []; spsType({ value: '', setAttribute() {} }); }
  else if (e.key === 'Enter') { e.preventDefault(); if (n) spsPick(SPS.list[SPS.on >= 0 ? SPS.on : SPS.list.findIndex(x => !x.has)]); }
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) { e.preventDefault(); SPS.on = (SPS.on + (e.key === 'ArrowDown' ? 1 : n)) % n; document.querySelectorAll('#c_spsug [data-spi]').forEach((b, i) => b.setAttribute('aria-selected', String(i === SPS.on))); }
});
// Where a taxi from our directory came from, in the place's quiet source line ("From an open directory, 16 Nov 2026.").
function txsFrom(x) {
  if (!x || !x.src || x.src.from !== 'overture') return '';
  const d = /^\d{4}-\d\d-\d\d$/.test(x.src.at || '') ? new Intl.DateTimeFormat(plLoc(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(x.src.at + 'T00:00:00Z')) : '';
  return `<p class="pl-src cm-txsrc" translate="no">${esc(tr(d ? 'From ‹a›, ‹d›.' : 'From ‹a›.')).split('‹a›').join(esc(tr('an open directory'))).split('‹d›').join(esc(d))}</p>`;
}
/* --- Trains from our own file (16 Nov 2026): onboarding-site/stations-es.json, Spain's stations with their lines and usual
   journey times from Renfe's open timetables (src/stations.py), loaded once when the step opens (as towns-es.json is in
   start.js), matched in memory by the module's own rule (engine/src/modules/transport/pick.js tpFind, pasted by build.py):
   accents and capitals aside, the nearest to the house first. A station picked is added at once, opened, as the generator
   writes one (stationEntry): its lines, journey times, timetable link, distance and minutes by car, credited to Renfe
   (src), no network call, no waiting. The host's words stay theirs (tag, what). A station already in the guide is not
   offered again (tpHave). If the file does not load, "Not in the list?" is the way, as before. */
const TRS = { data: null, asked: null, failed: false, list: [], on: -1, near: [] };
function trsLoad() {
  if (TRS.asked || !partOn('transport/trains')) return;   // our stations file is for the countries this part is on in (launch.js)
  TRS.asked = fetch('/stations-es.json').then(r => r.ok ? r.json() : null).then(d => {
    TRS.data = d && Array.isArray(d.stations) && Array.isArray(d.cities) ? d : null;
    if (!TRS.data) { TRS.failed = true; const m = document.getElementById('c_trmsg'); if (m) m.textContent = 'The list of stations could not be loaded. Use “Not in the list?” below.'; return; }
    const el = document.getElementById('c_trq'); if (el) el.placeholder = trsExample();
    const nb = document.getElementById('c_trnear'); if (nb) nb.innerHTML = trsNearHTML();   // near the house: shown now, no full redraw
    if (el && (el.value.trim() || document.activeElement === el)) trsType(el);   // typed (or the field focused) before the file came: shown now
  }).catch(() => { TRS.failed = true; });
}
// Never an empty form (the coordinator's review, 16 Nov 2026): the module's rule picks the stations for the house
// (pick.js tpNear: those the guide does not have yet, each with its role). With no train station in the guide they sit
// under "Near your house" in place of the empty line; with one, they are the list when the field has the focus and is
// empty. No position, no file, nothing found: nothing shown. The field's example is the station nearest to the house.
const trsStations = () => (edF().transport || {}).stations || [];
// A date of our data in the maker's language ("16 Nov 2026"), never split over two lines.
const trsDate = d => /^\d{4}-\d\d-\d\d$/.test(d || '') ? new Intl.DateTimeFormat(plLoc(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z')).replace(/ /g, '\u00a0') : '?';
const trsHasTrain = () => trsStations().some(x => !SP_MODES.includes(x.mode));
const trsNear = () => TRS.data ? tpNear(edF().house || {}, TRS.data, trsStations()) : [];
const trsBadge = b => `<i class="cm-badge" style="background:${esc(b.c || '#1D4FA0')};color:${b.ink ? '#121212' : '#fff'}">${esc(b.t)}</i>`;
const trsRole = x => { const r = x.role && tpTagOf(x.st, x.role); return r ? `<span class="cm-trrole" translate="no">${esc(TP_TAG[r][UIL] || TP_TAG[r].en)}</span>` : ''; };
const trsRow = (x, attrs) => `<button type="button" class="pl-tw cm-trs" ${attrs}>${kTile(ENG_ICON.train, 'var(--pine)', true)}<span><b translate="no">${esc(x.st.name)}</b><small translate="no">${(x.st.lines || []).map(trsBadge).join('')}${x.walk ? `<span class="cm-trkm">${tr(`${x.walk} min on foot`)}</span>` : x.km != null ? `<span class="cm-trkm">${x.km}\u00a0km</span>` : ''}${trsRole(x)}</small></span></button>`;
function trsExample() { const n = TRS.data && tpNearest(edF().house || {}, TRS.data); return n ? `Its name, like ${n.name}` : 'Its name'; }
function trsNearHTML() {
  const L = TRS.near = trsNear();
  if (!L.length) return '<p class="hint">No train station yet.</p>';
  return `<section class="cm-trnear" aria-label="Near your house"><b class="cm-trnh">Near your house</b><p class="hint">From Renfe's timetables. Pick one to add it.</p>
    <div class="pl-sug cm-nearl">${L.map((x, i) => trsRow(x, `data-trnear="${i}"`)).join('')}<span class="pl-gm" aria-hidden="true" translate="no">Renfe</span></div></section>`;
}
function trsType(el) {
  const v = el.value.trim();
  TRS.list = !TRS.data ? [] : !v ? (trsHasTrain() ? trsNear() : []) : tpFind(TRS.data, el.value, edF().house || {}, tpHave(TRS.data, trsStations())); TRS.on = -1; trsDraw();
  const m = document.getElementById('c_trmsg'); if (!m || !TRS.data) return;
  m.textContent = el.value.trim().length < 2 || TRS.list.length ? '' : tpFind(TRS.data, el.value, edF().house || {}, [], 1).length ? 'Already in your guide.' : 'No Renfe station by that name.';   // in English: the page's table translates what reaches the screen
}
function trsDraw() {
  const el = document.getElementById('c_trq'), box = document.getElementById('c_trsug'); if (!el || !box) return;
  const L = TRS.list;
  box.innerHTML = L.map((x, i) => trsRow(x, `role="option" id="c_trsug_${i}" data-tri="${i}" aria-selected="${i === TRS.on}"`)).join('')
    + (L.length ? '<span class="pl-gm" aria-hidden="true" translate="no">Renfe</span>' : '');
  box.hidden = !L.length; el.setAttribute('aria-expanded', String(!!L.length));
  if (TRS.on >= 0) el.setAttribute('aria-activedescendant', `c_trsug_${TRS.on}`); else el.removeAttribute('aria-activedescendant');
}
function trsPick(i, from) {   // from: the list (TRS.list) or "Near your house" (TRS.near); a station near the house keeps its role's words as its verdict
  const x = (from || TRS.list)[i]; if (!x || !TRS.data) return;
  const T = cmTrEnsure(), e = stationEntry(x.st, edF().house || {}, x.role || null, TRS.data, edLangs());
  (T.stations = T.stations || []).push(e); CM.open.add('files/transport/stations/' + (T.stations.length - 1));
  TRS.list = []; TRS.on = -1; cmQueue(); render();
  if (x.st.hs) trsBrands(e.id);
}
/* iryo and Ouigo (16 Nov 2026, engine/src/modules/transport/README.md rules 25 to 29): Renfe's files do not hold these two
   companies. A station with high speed trains just added asks the worker, once, which of them stop there (job
   find-transport, params { what: 'brands', id }; worker/rail-brands.mjs keeps one shared record for every guide). Nothing
   waits and nothing is shown while it runs: no "Looking", no spinner, no disabled button. When it answers, the badges go
   on the station in the open copy and its card is drawn again where it stands (opened stays opened, a field being typed
   in keeps its text and focus); when it fails, nothing is said and nothing changes. */
async function trsBrands(id) {
  if (!partOn('transport/brands')) return;   // launch.js
  CM.brands = CM.brands || new Set(); if (CM.brands.has(id)) return; CM.brands.add(id);
  try {
    await cmSave();
    const j = await sb('/rest/v1/guide_jobs', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { guide_id: CM.g.id, kind: 'find-transport', langs: edLangs(), params: { what: 'brands', id } } });
    const jid = j && j[0] && j[0].id; if (!jid) return;
    for (let i = 0; i < 150; i++) {
      await new Promise(r => setTimeout(r, 4000)); await ensureFresh();
      const r = await sb('/rest/v1/guide_jobs?select=status,result&id=eq.' + jid), x = r && r[0]; if (!x) continue;
      if (x.status === 'failed') return;
      if (x.status === 'done') return trsBrandsApply((x.result || {}).stations || {});
    }
  } catch (e) { /* nothing said: the station keeps Renfe's lines */ }
}
function trsBrandsApply(got) {
  const S = trsStations(); let n = 0;
  for (const [id, v] of Object.entries(got)) {
    const i = S.findIndex(x => x.id === id), s = S[i]; if (!s || !v || !Array.isArray(v.badges)) continue;
    if (JSON.stringify(s.badges) === JSON.stringify(v.badges) && JSON.stringify(s.brands) === JSON.stringify(v.brands)) continue;
    s.badges = v.badges; if (v.brands) s.brands = v.brands; n++;
    const p = 'files/transport/stations/' + i, el = document.querySelector(`details.cmi[data-open="${p}"]`); if (!el) continue;
    const ae = document.activeElement, fid = ae && el.contains(ae) ? ae.id : '', sel = fid ? ae.selectionStart : null;
    el.outerHTML = cStation(p, s);
    if (fid) { const f = document.getElementById(fid); if (f) { f.focus({ preventScroll: true }); try { if (sel != null) f.setSelectionRange(sel, sel); } catch (e) {} } }
  }
  if (n) cmQueue();
}
document.addEventListener('input', e => { if (CM.on && e.target && e.target.id === 'c_trq') trsType(e.target); });
document.addEventListener('focusin', e => { if (CM.on && e.target && e.target.id === 'c_trq') { trsLoad(); if (!e.target.value.trim()) trsType(e.target); } });
document.addEventListener('focusout', e => { if (CM.on && e.target && e.target.id === 'c_trq') setTimeout(() => { if (document.activeElement && document.activeElement.id === 'c_trq') return; if (!e.target.value.trim() && TRS.list.length) { TRS.list = []; TRS.on = -1; trsDraw(); } }, 200); });
document.addEventListener('mousedown', e => { if (e.target.closest && e.target.closest('#c_trsug')) e.preventDefault(); });   // the field keeps the focus, so the list stays for the click
document.addEventListener('keydown', e => {
  if (!CM.on || !e.target || e.target.id !== 'c_trq') return; const n = TRS.list.length;
  if (e.key === 'Escape' && n) { e.preventDefault(); e.stopPropagation(); TRS.list = []; TRS.on = -1; trsDraw(); }
  else if (e.key === 'Enter') { e.preventDefault(); if (n) trsPick(TRS.on >= 0 ? TRS.on : 0); }
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) { e.preventDefault(); TRS.on = (TRS.on + (e.key === 'ArrowDown' ? 1 : n)) % n; trsDraw(); }
});
function cmTrAdd(kind) {
  const T = cmTrEnsure(), id = kind + '-' + Date.now().toString(36);
  if (kind === 'taxi') { (T.taxis = T.taxis || []).push({ id, name: L6(''), sub: L6(''), phone: '', what: L6('') }); CM.open.add('files/transport/taxis/' + (T.taxis.length - 1)); }
  else { (T.stations = T.stations || []).push({ id, mode: kind, name: L6(''), lat: 0, lng: 0, km: 0, min: 0, tag: L6(''), what: L6(''), link: '', badges: [], to: [] }); CM.open.add('files/transport/stations/' + (T.stations.length - 1)); }
}
function cmTrTile() {
  const T = cmTrEnsure();
  if (T.tile) { CM.trTile = T.tile; T.tile = null; return; }   // remembered, so switching it back on keeps its words
  T.tile = CM.trTile || { name: L6(GA), sub: L6(((T.taxis || [])[0] || {}).sub || '') };
}

/* --- Progress bars for everything that takes a while: searches, translations, a guide being built ---
   The worker says which step it is on (the job's message). Inside a step the bar moves with time, slowing down as it
   nears the step's end, so it never stops and never runs past the step; a count ("3 of 8") moves it by item. One ticker
   updates every bar on the page each second. Steps: [pattern, from %, to %, usual seconds (per item for a count)]. */
const PROG_STEPS = {
  places: [[/Searching the web/, 4, 70, 210], [/Checking on Google: (\d+) of (\d+)/, 70, 85, 2], [/Translating/, 85, 98, 60]],
  events: [[/Searching the web/, 4, 85, 240], [/Translating/, 85, 98, 60]],
  translate: [[/Translating (\d+) of (\d+)/, 5, 97, 45]],
  art: [[/Reading your photo/, 3, 8, 8], [/Drawing your cover/, 8, 94, 70], [/Saving your cover/, 94, 99, 5]],
  facts: [[/Looking for its website/, 4, 45, 12], [/Reading its website/, 45, 97, 20]],   // a place's facts (place-facts): about 20 s
  // A guide's build has its own steps and clock (progBuild): [step, usual seconds, does it run for this guide?], in the
  // worker's order (worker/guide-worker.mjs, build). Measured on the server on 11 Nov 2026, a guide in six languages: the
  // contacts found in 85 s (Researching: emergency, which ran at that build), translation 600 s for five languages beyond
  // the guide's own (120 s each), the generator a few seconds, saving 13 s. The host's places took a second there (their
  // facts were already kept); a place never seen is read from its website in about 15 s (the editor's lookup, 11 Nov). The research runs at the build only when it was not done while the host answered.
  build: [[/Reading your answers/, 5], [/Finding your favourite places/, () => Math.min(180, 15 * buildPlaces()), () => buildPlaces() > 0], [/Finishing the research/, 120, () => false],
    [/Researching: markets/, 180, () => !(AREA.full || {}).markets], [/Researching: todo/, 180, () => !(AREA.full || {}).todo], [/Researching: emergency/, 85, () => !(AREA.quick || {}).emergency],
    // Translating (8 Dec 2026): the host's language only (Yohann, 7 Dec 2026: the other languages come after the build,
    // worker/translate-after.mjs), 90 s whatever the guide's languages; a guess, to be measured on the first real build. A
    // first draft being finished (A._fd) still translates every language in its build: 120 s a language as measured.
    [/Building the guide/, 10], [/Translating/, () => A._fd ? 120 * Math.max(1, buildLangs().length) : 90, () => !A._fd || buildLangs().length > 0], [/Saving the guide/, 15]]
};
// What the build works from: the languages beyond the guide's own (the worker translates into those, and into its own for
// texts in another language), and the host's places it looks up (worker placesOf: their lists and the cards they kept).
const BUILD_LANGS = ['en', 'es', 'fr', 'ca', 'de', 'nl'];
const buildSrc = () => BUILD_LANGS.includes(A.sourceLang) ? A.sourceLang : 'en';
const buildLangs = () => [...new Set((A.languages || []).filter(l => BUILD_LANGS.includes(l) && l !== buildSrc()))];
const buildPlaces = () => ['favEat', 'favNight', 'favDo'].reduce((n, k) => n + placeRows(k).length, 0) + Object.values(A.swipes || {}).filter(x => x && x.d === 'yes').length;
const progSecs = x => typeof x[1] === 'function' ? x[1]() : x[1], progRuns = x => !x[2] || x[2]();
// "about 9 min left" only while a step is within its usual time; past it, no number that could be wrong (Yohann, 11 Nov
// 2026: "less than a minute left" stayed on screen for ten minutes of translation).
const progLeft = s => s >= 90 ? `about ${Math.round(s / 60)}\u00a0min left` : s >= 45 ? 'about a minute left' : 'less than a minute left';
// A time once said is a promise (Yohann, 25 Nov 2026: "quedan unos 2 min" stayed for many minutes of translation): the
// job keeps the end the bar has announced, the soonest one, and counts down to it; a new estimate never shows a bigger
// number. Once that end has passed, the line says it is taking a little longer than usual, and no number, until the end.
const PROG_LATE = 'taking a little longer than usual';
function progWhen(j, left, say = progLeft) {
  const now = Date.now();
  if (j.late) return null;
  if (left != null && left > 0) { const end = now + left * 1000; j.until = j.until == null ? end : Math.min(j.until, end); }
  if (j.until == null) return null;
  const rest = (j.until - now) / 1000;
  if (rest <= 0) { j.late = true; return null; }
  return say(rest);
}
// The bar follows time: the share of the build's time spent since this page has followed it, out of that plus the time
// left (the rest of this step and the steps still to run). A step past its usual time keeps a little time left, so the bar
// slows down near the end instead of stopping or filling up.
function progBuild(j) {
  const now = Date.now(), S = PROG_STEPS.build, k = S.findIndex(x => x[0].test(j.message || ''));
  const total = S.filter(progRuns).reduce((a, x) => a + progSecs(x), 0);
  if (j.status === 'queued' || k < 0 && /^(Starting|Waiting)/.test(j.message || '')) {
    const wait = now - (j.since || now);
    return { pct: Math.max(j.shown || 0, 2), left: null, k: -1, words: 'Waiting for its turn',
      text: wait > 120000 ? 'Still waiting to start. Our service may be busy or paused: it starts by itself as soon as it can.' : `Waiting for its turn · then about ${Math.max(1, Math.round(total / 60))}\u00a0min` };
  }
  const words = ({ 'Researching: markets': 'Looking for markets', 'Researching: todo': 'Looking for things to do', 'Researching: emergency': 'Finding emergency numbers', 'Researching: events': 'Finding events', 'Translating': A._fd ? 'Translating into your languages' : 'Writing it in your language', 'Finding your favourite places': 'Looking up the places you recommend' })[j.message] || String(j.message || '').replace(/ · .*$/, '').replace(/^Starting again$/, 'Starting');
  if (k < 0) return { pct: Math.max(j.shown || 0, 3), text: words, left: null, k, words };
  if (j.startAt == null) j.startAt = j.phaseAt || now;
  const u = progSecs(S[k]), t = (now - (j.phaseAt || now)) / 1000, over = t - u, later = S.slice(k + 1).filter(progRuns).reduce((a, x) => a + progSecs(x), 0);
  const left = (over > 0 ? Math.max(10, u / 10) : u - t) + later, spent = (now - j.startAt) / 1000;
  const pct = j.shown = Math.min(99, Math.max(j.shown || 0, 3 + 96 * spent / (spent + left)));
  const said = progWhen(j, over <= 0 ? left : null);
  const when = j.late ? PROG_LATE : said != null && over <= 0 ? said : over < Math.max(60, u / 2) ? (later < 60 ? 'almost there' : 'a little longer than usual') : 'taking longer than usual';
  return { pct, text: `${words} · ${when}`, left: j.late || over > 0 || said == null ? null : (j.until - now) / 1000, k, words };
}
const progEase = (t, tau) => 1 - Math.exp(-Math.max(0, t) / tau);
// A job's place on the bar and the time left, from its step and how long it has been in it.
function progOf(j, kind) {
  if (!j) return null;
  if (kind === 'build') return progBuild(j);
  const steps = PROG_STEPS[kind] || PROG_STEPS.events, now = Date.now();
  if (j.status === 'queued' || !j.message || /^Starting|^Waiting/.test(j.message)) {
    const wait = now - (j.since || now);
    return { pct: Math.max(j.shown || 0, 2), text: wait > 120000 ? 'Still waiting to start. Our service may be busy or paused: it starts by itself as soon as it can.' : 'Waiting to start…', left: null };
  }
  const k = steps.findIndex(x => x[0].test(j.message));
  let pct = j.shown || 4, left = null;
  if (k >= 0) {
    const [re, from, to, secs] = steps[k], t = (now - (j.phaseAt || j.since || now)) / 1000, m = j.message.match(re), later = steps.slice(k + 1).reduce((a, x) => a + x[3], 0);
    if (m && m[2]) { const i = Math.max(1, +m[1]), n = Math.max(i, +m[2]), per = secs; pct = from + (to - from) * ((i - 1 + progEase(t, per)) / n); left = (n - i + 1) * per - t + later; }
    else { pct = from + (to - from) * progEase(t, secs / 2); left = secs - t + later; }
    // A job that starts at a later step has its own scale from there: the bar starts near empty, not half full (Yohann,
    // 11 Nov 2026, about a build; builds now follow time, progBuild).
    if (j.k0 == null) j.k0 = k;
    const f0 = steps[j.k0][1]; if (j.k0 > 0 && k >= j.k0) pct = 3 + (pct - f0) * 96 / (99 - f0);
  }
  pct = Math.min(99, Math.max(j.shown || 0, pct)); j.shown = pct;   // never goes back
  const words = ({ 'Researching: markets': 'Looking for markets', 'Researching: todo': 'Looking for things to do', 'Researching: emergency': 'Finding emergency numbers', 'Researching: events': 'Finding events', 'Translating': 'Translating into your languages' })[j.message] || j.message.replace(/ · .*$/, '').replace(/^Starting again$/, 'Starting');
  const said = left == null && !j.until ? null : progWhen(j, left, r => r > 75 ? `about ${Math.ceil(r / 60)} min left` : 'less than a minute left');
  return { pct, text: words + (j.late ? ' · ' + PROG_LATE : said == null ? '' : ' · ' + said), left: j.late ? null : left };
}
// The bar itself; its key says which job it follows (see progJob).
const progBar = (key, label, dark) => { const p = progOf(progJob(key), progKind(key)) || { pct: 2, text: '' };
  return `<div class="cm-progw${dark ? ' dark' : ''}" data-prog="${key}"><div class="cm-prog" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p.pct)}"><i style="width:${p.pct.toFixed(1)}%"></i></div><p class="hint cm-progt">${esc(p.text)}</p></div>`; };
const progJob = key => key === 'auto' ? CM.evJob : key === 'tr' ? CM.trJob : key === 'art' ? CM.artJob : key === 'build' ? window.__buildJob : key.startsWith('pf:') ? (CM.pf || {})[key.slice(3)] : (CM.find || {})[key];
const progKind = key => key === 'tr' ? 'translate' : key === 'build' ? 'build' : key === 'art' ? 'art' : key.startsWith('pf:') ? 'facts' : key === 'find-todo' || key === 'find-markets' ? 'places' : 'events';
// A job's new state from the database: a new step restarts the clock of that step.
function progSet(j, st) { if (st.message !== j.message || st.status !== j.status) j.phaseAt = Date.now(); j.status = st.status; j.message = st.message; }
setInterval(() => document.querySelectorAll('[data-prog]').forEach(el => {
  const p = progOf(progJob(el.dataset.prog), progKind(el.dataset.prog)); if (!p) return;
  const bar = el.querySelector('.cm-prog'), i = el.querySelector('.cm-prog i'), t = el.querySelector('.cm-progt');
  i.style.width = p.pct.toFixed(1) + '%'; bar.setAttribute('aria-valuenow', Math.round(p.pct)); if (t.textContent !== p.text) t.textContent = p.text;
}), 1000);

/* --- Find more: the guide builder searches the web near the house; the host keeps or skips each suggestion ---
   The search runs as a job (worker/guide-worker.mjs, findJob): a few minutes, then the suggestions wait in the job's
   result for 14 days. Kept ones go into the draft like any change. Which ones were looked at is remembered in this browser. */
const FIND_OF = { 'files/todo/items': ['find-todo', 'things to do'], 'files/markets/markets': ['find-markets', 'markets'], 'files/events/items': ['find-events', 'events'] };
const FIND_SECTION = { todo: { kind: 'spots', color: 'todo', labelKey: 'whatToDo' }, markets: { kind: 'markets', labelKey: 'markets' }, events: { kind: 'events', color: 'events', labelKey: 'events' } };
CM.find = {};
const findSeen = id => { try { return new Set(JSON.parse(localStorage.getItem('cmfind:' + id) || '[]')); } catch (e) { return new Set(); } };
const findMark = (id, ids) => { try { const s = findSeen(id); ids.forEach(x => s.add(x)); localStorage.setItem('cmfind:' + id, JSON.stringify([...s])); } catch (e) { /* storage blocked: the card simply moves on */ } CM.findSkip = new Set([...(CM.findSkip || []), ...ids]); };
// Already in the guide, maybe under another name ("Living Nativity of Canyelles" added by the automatic search as
// "Pessebre vivent de Canyelles"): a shared real word in any language (not the town), and close by.
// Small words and words for a kind of place ("museum", "castle", "beach"...) say nothing about which one it is.
const CM_STOP = new Set(('the and of de del dels la les el els los las le du des et with near from von der die das het een van '
  + 'fair fira feria foire markt market mercat mercado marche festival festa fiesta fete fest feest museum museu museo musee castle castell castillo chateau burg kasteel '
  + 'church esglesia iglesia eglise kirche kerk beach platja playa plage strand park parc parque garden jardi jardin garten tuin tower torre tour turm toren '
  + 'house casa maison haus huis walk route ruta cami camino path sentier weg wandeling village poble pueblo dorf dorp town ciutat ciudad ville stadt stad old vella vieja vieille altstadt oude '
  + 'human towers tower castells castell castellers castellera colla colles diada diades torres tours chateaux humains humaines humanas humanos menschenturme menschenturm menselijke torens toren pilar pilars pilares '
  + 'day dia dag tag jour night nit noche nuit nacht sant santa san saint sankt sint major mayor summer winter christmas nadal navidad').split(' '));
const cmWords = it => { const town = String(it.town || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return new Set([it.name_local, ...Object.values(it.name || {})].join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u00ad]/g, '').split(/[^a-z0-9]+/).filter(w => w.length > 2 && !CM_STOP.has(w) && !town.split(/[^a-z0-9]+/).includes(w))); };
const cmNear = (a, b) => typeof a.lat !== 'number' || typeof b.lat !== 'number' || edKm(a.lat, a.lng, b.lat, b.lng) <= 2;
const cmSamePlace = (a, b) => { if (a.gid && b.gid && String(a.gid) === String(b.gid)) return true;   // the same Google id: the same place, whatever its two names (1 Dec 2026)
  const w = cmWords(a); return cmNear(a, b) && [...cmWords(b)].some(x => w.has(x)); };
// The suggestions worth showing (not in the guide), and those still to look at.
function cmFindPool(kind, path) {
  const f = CM.find[kind]; if (!f || f.status !== 'done') return [];
  const list = edGet(edC(), edPath(path)) || [], have = new Set(list.map(x => x.id)), seen = findSeen(f.id), skip = CM.findSkip || new Set();
  return (f.items || []).filter(it => (seen.has(it.id) || skip.has(it.id) || !have.has(it.id)) && !list.some(x => x.id !== it.id && cmSamePlace(x, it) && !seen.has(it.id)));
}
function cmFindItems(kind, path) {
  const f = CM.find[kind], list = edGet(edC(), edPath(path)) || [], seen = f && f.id ? findSeen(f.id) : new Set();
  return cmFindPool(kind, path).filter(it => !seen.has(it.id) && !(CM.findSkip || new Set()).has(it.id) && !list.some(x => x.id === it.id));
}
function cmFindHTML(path) {
  const kind = FIND_OF[path][0];
  if (!CM.find[kind]) cmFindLoad(kind);
  return `<div class="cm-find" id="cmFind" data-fpath="${path}">${cmFindInner(path)}</div>`;
}
/* --- Is a suggestion still open? (Yohann, 12 Nov 2026) Google's terms let us keep a place's id and nothing else it says, so
   its status is no longer asked by the worker and stored with the research (worker/research-check.mjs): it is asked here,
   live, when a host looks at a suggestion that has a Google id (the editor's Find more cards, the ready screen's cards in
   runtime.js; the deck asks it with the card's photo, start.js swLiveAsk), shown with "Google Maps" beside it, and used at
   once. A place Google says is permanently closed cannot be added: its accept button looks unavailable but still answers,
   with a toast; the host who knows better adds it by its name, in their own words. Temporarily closed is only shown, and no
   mark of ours comes from it. OPEN holds the answers for this session only, in memory, by Google id: 'wait' while asked,
   { closed: 'permanent' | 'temporary' | null }, or 'fail' (no key, offline, no answer). Never in the answers, a draft,
   this device's storage or the database. A failed ask never blocks a host: the accept goes through. --- */
const OPEN = {}, OPEN_P = {}, OPEN_WAIT = 4000;   // the longest an accept waits for Google before it goes through
const OPEN_SAY = { permanent: 'Permanently closed', temporary: 'Temporarily closed' }, OPEN_NO = 'Permanently closed on Google Maps: it cannot be added.';
// Asked once per id per session (again after a failure only when the host accepts: again).
function openAsk(gid, again = false) {
  if (!gid) return Promise.resolve(null);
  const s = OPEN[gid];
  if (s && typeof s === 'object') return Promise.resolve(s);
  if (OPEN_P[gid]) return OPEN_P[gid];
  if (s === 'fail' && !again) return Promise.resolve(null);
  OPEN[gid] = 'wait';
  return OPEN_P[gid] = fetch('/api/places?open=' + encodeURIComponent(gid), { signal: AbortSignal.timeout(9000) }).then(r => r.json())
    .then(d => d && d.ok ? { closed: d.closed === 'permanent' || d.closed === 'temporary' ? d.closed : null } : 'fail').catch(() => 'fail')
    .then(x => { OPEN[gid] = x; delete OPEN_P[gid]; if (x !== 'fail' && x.closed) openShow(gid); return x === 'fail' ? null : x; });
}
const openOf = gid => { const s = gid && OPEN[gid]; return s && typeof s === 'object' ? s.closed : null; };
// The answer came while its card is on screen: only a closed place changes the card (an open one shows nothing, so the card
// never moves for it). The focus stays on the same button.
function openShow(gid) {
  const on = [...document.querySelectorAll('.cm-fcard')].filter(c => c.dataset.gid === gid); if (!on.length) return;
  const a = document.activeElement, keep = a && a.closest && a.closest('.cm-fcard') ? ['cfadd', 'cfskip', 'rdadd', 'rdskip'].find(k => a.dataset[k] !== undefined) : null;
  for (const c of on) {
    if (c.closest('#bcards') && typeof readyCard === 'function') document.getElementById('bcards').innerHTML = readyCard();
    else if (c.closest('#cmFind')) cmFindRefresh();
  }
  if (keep) { const b = document.querySelector(`.cm-fcard[data-gid="${CSS.escape(gid)}"] [data-${keep}]`); if (b) b.focus({ preventScroll: true }); }
}
// Before a suggestion goes in: true when it may. Not known yet: asked first, the button busy (and no second tap), at most
// OPEN_WAIT; then a permanently closed one is refused with a toast, anything else (or no answer) goes in.
async function openGate(it, btn) {
  if (!it || !it.gid) return true;
  if (OPEN[it.gid] === undefined || OPEN[it.gid] === 'wait' || OPEN[it.gid] === 'fail') {
    if (btn) { if (btn.getAttribute('aria-busy') === 'true') return false; btn.setAttribute('aria-busy', 'true'); btn.disabled = true; }
    await Promise.race([openAsk(it.gid, true), new Promise(r => setTimeout(r, OPEN_WAIT))]);
    if (btn) { btn.removeAttribute('aria-busy'); btn.disabled = false; }
  }
  if (openOf(it.gid) === 'permanent') { toast(OPEN_NO); openShow(it.gid); return false; }
  return true;
}
// The line on the card, above the buttons: Google's word with "Google Maps" beside it (as the deck writes it under a card's
// rating), and for a permanently closed place what the host can do instead.
const openLine = (it, closed) => !closed ? '' : `<p class="cm-fclosed ${closed}"><b>${OPEN_SAY[closed]}</b> · <a href="${esc(it.gmaps || gmLink(edShown(it.name) || it.name_local, it.gid))}" target="_blank" rel="noopener" translate="no">Google Maps</a></p>`
  + (closed === 'permanent' ? '<p class="hint">It cannot be added. If you know it is open, add it yourself by its name.</p>' : '');
const cmDays = sch => (sch || []).map(r => `${(r.days || []).map(d => (ED_DAYS.find(x => x[0] === d) || [0, d])[1]).join(' ')} ${r.open || ''}${r.close ? '-' + r.close : ''}`).join(', ');
// o (the ready screen, runtime.js): its own words and buttons (data-rdadd, data-rdskip, data-rdstop), and why the place
// was suggested, from what the research says of it (kids, free, dogs: the guide's own marks, in the maker's language).
// A suggestion with a Google id shows whether Google says it is closed (openLine, asked as the card is drawn); one without
// keeps the research's own note that it was not found on Google (older results' "On Google" or "Temporarily closed on
// Google" are never shown: the status is only ever live).
function cmFindCard(it, i, n, o) {
  const today = new Date().toISOString().slice(0, 10), b = o ? 'rd' : 'cf';
  if (it.gid) openAsk(it.gid);
  const closed = it.gid ? openOf(it.gid) : null, gone = closed === 'permanent';
  // Its kind in the maker's language: the suggestion's own words when it holds them in it, else the kind's name from the
  // guide's list (kinds.json, by its icon), else its words in the guide's language.
  const kind = edIs18(it.type) ? (String(it.type[UIL] || '').trim() || (UIL !== CM.lang && plKindName('todo', it.icon, UIL)) || edShown(it.type)) : '';
  const sub = [kind, typeof it.town === 'string' && it.town && !kind.toLowerCase().includes(it.town.toLowerCase()) ? it.town : '', it.km_from_house != null && it.km_from_house !== '' ? numUI(it.km_from_house) + ' km from the house' : ''].filter(Boolean).join(' · ');
  const when = (it.dates || []).filter(d => (d.end || d.start) >= today).map(d => `${d.start}${d.end && d.end !== d.start ? ' to ' + d.end : ''}, ${d.status === 'confirmed' ? 'confirmed' : 'expected'}`).join('; ');
  const hours = it.always ? 'Open any time' : cmDays(it.schedule);
  const why = o ? [['kidsfun', 't_kidsfun'], ['free', 't_free'], ['dogs', 't_dogs']].filter(([x]) => [...(it.tags || []), ...(it.flags || [])].includes(x) || (x === 'kidsfun' && it.kids)).map(([, w]) => engT(w)) : [];
  return `<article class="cm-fcard"${it.gid ? ` data-gid="${esc(it.gid)}"` : ''}><small>${o ? `Found near you · ${i} of ${n}` : `Suggestion ${i} of ${n}`}</small><h3>${esc(edShownUI(it.name))}</h3>${sub ? `<p class="cm-fsub">${esc(sub)}</p>` : ''}
    <p>${esc(edShownUI(it.description))}</p>${why.length ? `<p class="cm-fwhy" translate="no">${why.map(w => `<span>${esc(w)}</span>`).join('')}</p>` : ''}
    ${when ? `<p class="hint"><b>Dates:</b> ${esc(when)}</p>` : ''}${hours ? `<p class="hint"><b>Hours:</b> ${esc(hours)}</p>` : ''}${!it.gid && /^Not found on Google/.test(it._google || '') ? `<p class="hint">${esc(it._google)}</p>` : ''}
    <p class="cm-flinks">${it.gmaps ? `<a href="${esc(it.gmaps)}" target="_blank" rel="noopener">See it on Google Maps</a>` : ''}${it.url ? `<a href="${esc(it.url)}" target="_blank" rel="noopener">Official page</a>` : ''}</p>
    ${openLine(it, closed)}
    <div class="cm-fbtns"><button class="btn small${gone ? ' primary' : ''}" type="button" data-${b}skip="${esc(it.id)}">${o ? 'Skip' : 'Not for us'}</button><button class="btn small${gone ? '' : ' primary'}" type="button" data-${b}add="${esc(it.id)}"${gone ? ' aria-disabled="true"' : ''}>${o ? 'Keep' : 'Add to my guide'}</button></div>
    ${!o || n - i > 0 ? `<button class="cm-fstop" type="button" data-${b}stop>Skip the rest</button>` : ''}</article>`;
}
const CM_TAKES = 'A search usually takes 3 to 6 minutes. You can keep editing, or come back later: the results wait here.';
function cmFindInner(path) {
  if (path === 'files/events/items') return cmEventsInner();   // events: one search, automatic or with cards (below)
  const [kind, what] = FIND_OF[path], f = CM.find[kind] || {};
  if (f.status === 'loading') return '<p class="hint">…</p>';
  if (f.status === 'queued' || f.status === 'running') return `<div class="cm-fhead"><b>Looking for more ${esc(what)}</b></div>${progBar(kind, 'Search for ' + what)}<p class="hint">${esc(CM_TAKES)}</p>`;
  const left = cmFindItems(kind, path), all = cmFindPool(kind, path).length;
  if (left[1] && left[1].gid) openAsk(left[1].gid);   // the next card's answer is ready when it comes up
  if (left.length) return cmFindCard(left[0], all - left.length + 1, all);
  const note = f.status === 'failed' ? `<p class="hint err">The search did not work: ${esc(f.message || 'try again later')}</p>` : f.status === 'done' ? `<p class="hint">${all ? 'You have looked at every suggestion from the last search.' : 'The last search found nothing new nearby.'}</p>` : '';
  return `<div class="cm-fhead"><b>Looking for more ${esc(what)}?</b></div><p class="hint">We search the web around the house for ${esc(what)} that are not in your guide yet, check each one on Google and translate it. It takes a few minutes, then you keep or skip each one.</p>${note}<div><button class="btn small sun" type="button" data-cfind="${path}">Find more ${esc(what)}</button></div>`;
}
function cmFindRefresh() { const el = document.getElementById('cmFind'); if (el) el.innerHTML = cmFindInner(el.dataset.fpath); }
async function cmFindLoad(kind) {
  CM.find[kind] = { status: 'loading' };
  try {
    await ensureFresh();
    // The markets a build held back (result.held, cmHeld below) are never this search's suggestions: the last few jobs are
    // read and the held one is passed over.
    const since = new Date(Date.now() - 14 * 864e5).toISOString();
    const r = await sb(`/rest/v1/guide_jobs?select=id,status,message,result,created_at&guide_id=eq.${CM.g.id}&kind=eq.${kind}&created_at=gt.${encodeURIComponent(since)}&order=created_at.desc&limit=5`), j = (r || []).find(x => !(x.result || {}).held) || null;   // the latest that is not a held job (told apart here, not by a filter on the job's result)
    CM.find[kind] = j ? { id: j.id, status: j.status, message: j.message, items: (j.result || {}).items || [], since: Date.parse(j.created_at) } : { status: 'none' };
    if (j && (j.status === 'queued' || j.status === 'running')) cmFindPoll(kind);
  } catch (e) { CM.find[kind] = { status: 'none' }; }
  cmFindRefresh();
}
async function cmFindStart(path) {
  const kind = FIND_OF[path][0];
  CM.find[kind] = { status: 'queued', since: Date.now() }; cmFindRefresh();
  try {
    await cmSave(); await ensureFresh();
    const j = await sb('/rest/v1/guide_jobs', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { guide_id: CM.g.id, kind, langs: edLangs() } });
    const id = j && j[0] && j[0].id; if (!id) throw new Error('Could not start');
    CM.find[kind] = { id, status: 'queued', since: Date.now() }; cmFindRefresh(); cmFindPoll(kind);
  } catch (e) { CM.find[kind] = { status: 'failed', message: niceError(e) }; cmFindRefresh(); }
}
async function cmFindPoll(kind) {
  const f = CM.find[kind]; if (!f || f.polling) return; f.polling = true;
  for (let i = 0; i < 360 && CM.find[kind] === f; i++) {
    await new Promise(r => setTimeout(r, 5000));
    try {
      await ensureFresh();
      const r = await sb('/rest/v1/guide_jobs?select=status,message,result&id=eq.' + f.id), st = r && r[0]; if (!st) continue;
      const was = f.status; progSet(f, st);
      if (st.status === 'done') { f.items = (st.result || {}).items || []; if (f.items.length) toast(`${f.items.length} suggestions ready`); }
      if (st.status !== was || st.status === 'done' || st.status === 'failed') cmFindRefresh();   // the bar follows by itself
      if (st.status === 'done' || st.status === 'failed') break;
    } catch (e) { /* offline for a moment: try again */ }
  }
  f.polling = false;
}
// A suggestion into the guide's draft, marked as looked at: the editor's Find more cards (cmFindAdd) and the cards on the
// ready screen (runtime.js). Returns the new entry.
function cmFindPut(path, sid) {
  const kind = FIND_OF[path][0], f = CM.find[kind], it = f && (f.items || []).find(x => x.id === sid); if (!it) return null;
  if (PL_SEC[path]) { const dup = cmDupOf(cmSecOf(path), null, { gid: it.gid, name: edShown(it.name || {}) || it.name_local }); if (dup) { toast(dup); return null; } }   // the same place twice (cmDupOf)
  if (planRoom(path) === 0) { toast('More places are not included in your plan.'); return null; }
  const n = cmPutIn(edC(), path, it);
  findMark(f.id, [sid]); return n;
}
// A found place into a guide's content c: the draft the editor holds (cmFindPut), or a copy of the live guide and of the
// draft (the markets the build held back, cmHeld). Its section made live and switched on, so it shows; o.keepOff: a section
// the host switched off stays off. Returns the new entry.
function cmPutIn(c, path, it, o = {}) {
  const n = cmClone(it);
  // An older result's "check" that came from Google saying it was temporarily closed is not ours to keep (its status is only
  // ever live now), nor the date Google was asked.
  if (/^Temporarily closed/.test(n._google || '') && Array.isArray(n.flags)) n.flags = n.flags.filter(x => x !== 'check');
  delete n._google; delete n._card; delete n.look; delete n.checked;   // a suggestion is new to the guide: no note of the monthly check
  let a = edGet(c, edPath(path)); if (!Array.isArray(a)) { edSet(c, edPath(path), []); a = edGet(c, edPath(path)); }
  a.push(n);
  const F = c.files = c.files || {}, sec = path.split('/')[1], fl = F[sec];
  if (sec === 'markets' && n.category) { fl.categories = fl.categories || []; if (!fl.categories.includes(n.category)) fl.categories.push(n.category); }
  // The section must exist and be live in the guide for the new place to show (a guide built without events had none).
  const ss = (F.sections = F.sections || { sections: [] }).sections = F.sections.sections || [];
  const row = ss.find(x => x.id === sec); if (!row) ss.push({ id: sec, ...FIND_SECTION[sec], group: 'area', status: 'live' }); else if (row.status !== 'live') row.status = 'live';
  const site = c.site = c.site || {}; if (!(o.keepOff && (site.modules || {})[sec] === false)) site.modules = { ...(site.modules || {}), [sec]: true };
  return n;
}
function cmFindAdd(path, sid) { const n = cmFindPut(path, sid); if (!n) return; cmQueue(); render(); toast(`Added: ${edShown(n.name)}. Preview, then publish.`); }
// Add to my guide: Google asked first when its answer is not known (openGate); nothing added twice, nor after a Skip made
// while it was asked.
async function cmFindAccept(btn, path, sid) {
  const f = CM.find[FIND_OF[path][0]], it = f && (f.items || []).find(x => x.id === sid); if (!it) return;
  if (!(await openGate(it, btn)) || findSeen(f.id).has(sid) || (CM.findSkip || new Set()).has(sid)) return;
  cmFindAdd(path, sid);
}

/* --- The markets the build lists for the maker (Yohann, 13 Nov 2026; in the guide from the build since 22 Nov 2026) ---
   For an account billed in Europe, Google's "permanently closed" may only be shown to a person looking at the guide, never
   used by a job. So the build lists every market with a Google id in a find-markets job of its own (result.held), which
   the guide's markets file names (files.markets.held: the job's id; worker/guide-worker.mjs holdBack). When the maker opens
   on the guide (the ready screen, or the editor whenever the host comes back, on any step), it asks Google about each one
   by itself, no tap (openAsk, at most OPEN_WAIT each, all at once), then makes one write to the live guide, and to the
   draft when there is one, without publishing the draft or changing the guide's status.
   Since 22 Nov 2026 (result.inGuide) those markets are in the guide from the build, so that a guide never waits for its
   host to have all its markets (Yohann: "we should be accurate enough so that the host doesn't need to do this"): the
   write only takes out one Google calls permanently closed, and the host is told once, by name, with "Google Maps" beside
   Google's word; nothing is said while Google is asked or when nothing is closed, and a failed write says nothing either
   (the next load tries again). Open, temporarily closed, no answer or a failed ask: the market stays, guests are told
   nothing. A job of 13 to 22 Nov (no inGuide) held its markets outside the guide: the write puts in all but the
   permanently closed ones, says how many, and a failed write offers Try again on the ready screen.
   The same write sets files.markets.heldDone to the job's id, so the job is handled once on any device: a market the host
   deletes later never comes back. Nothing of Google's answer is kept anywhere (not in the guide, the draft, the job or
   this device). Find more never shows such a job as its own suggestions (cmFindLoad). --- */
const HELD = { job: '', st: '', slow: false, told: false, added: 0, gone: [], out: false };   // st: ask, done, err, none (nothing to do); out: its markets were in the guide (inGuide), the closed ones were taken out
const heldKeys = it => [it.name_local, ...(edIs18(it.name) ? Object.values(it.name) : [it.name])].map(plainName).filter(Boolean);
// The held markets into a guide's content c (a copy of the live guide, the draft): those whose id or plain name the guide
// already has are skipped, and the job is marked handled. drop: the ids to take out of the guide (the permanently closed
// ones of a job whose markets are in it). Returns the markets added.
function heldPut(c, jid, add, drop = []) {
  const F = c.files = c.files || {}, mk = F.markets = F.markets || { categories: [], markets: [] };
  const list = mk.markets = (Array.isArray(mk.markets) ? mk.markets : []).filter(x => !drop.includes(x && x.id));
  const ids = new Set(list.map(x => x.id)), names = new Set(list.flatMap(heldKeys)), out = [];
  for (const it of add) { const k = heldKeys(it); if (ids.has(it.id) || k.some(x => names.has(x))) continue;
    out.push(cmPutIn(c, MK_PATH, it, { keepOff: true })); ids.add(it.id); k.forEach(x => names.add(x)); }
  mk.heldDone = jid;
  return out;
}
// The one write: the live guide plus the markets, and the draft plus the markets when the host has unpublished changes (as
// cmSave decides it: no difference left, no draft). Taken in turn with the editor's saves and publishing (CM.saving), and
// only while the guide still names this job and has not handled it (a new build, or another device first): then null.
// drop: the ids taken out. Returns the markets added (none for a job whose markets are in the guide).
async function heldWrite(jid, add, drop = []) {
  if (CM.fd && fdBuilding()) return null;   // a first draft being finished: nothing is written to its row
  while (CM.saving) await CM.saving;
  let n = null;
  CM.saving = (async () => {
    const live = cmClone(CM.live.content), draft = cmClone(CM.g.content), put = heldPut(live, jid, add, drop); heldPut(draft, jid, add, drop);
    const dirty = !cmSame({ content: draft, theme: CM.g.theme }, { content: live, theme: CM.live.theme }), d = dirty ? { content: draft, theme: CM.g.theme, savedAt: new Date().toISOString() } : null;
    await ensureFresh();
    const q = 'content->files->markets->>', r = await sb(`/rest/v1/guides?id=eq.${CM.g.id}&${q}held=eq.${encodeURIComponent(jid)}&${q}heldDone=is.null&select=id`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: { content: live, draft: d } });
    if (!r || !r[0]) return;
    CM.live = { content: live, theme: CM.live.theme }; GUIDE.content = live; GUIDE.draft = d;
    heldPut(CM.g.content, jid, add, drop);   // what the editor holds: the same markets (an edit made meanwhile stays, and saves as usual)
    n = put;
  })();
  try { await CM.saving; } finally { CM.saving = null; }
  if (CM.again) { CM.again = false; cmSave(); }
  return n;
}
async function cmHeld(again = false) {
  const mk = (((CM.live || {}).content || {}).files || {}).markets || {}, jid = typeof mk.held === 'string' ? mk.held : '';
  if (!CM.on || !jid || mk.heldDone === jid || (HELD.job === jid && HELD.st && !(again && HELD.st === 'err'))) return;
  Object.assign(HELD, { job: jid, st: 'ask', slow: false, told: false, added: 0, gone: [], out: false }); heldDraw();
  let t = 0;
  try {
    await ensureFresh();
    const r = await sb(`/rest/v1/guide_jobs?select=id,result&id=eq.${encodeURIComponent(jid)}&guide_id=eq.${CM.g.id}`), j = r && r[0], items = j && j.result && j.result.held === true && Array.isArray(j.result.items) ? j.result.items : null;
    if (!items) { HELD.st = 'none'; return; }
    HELD.out = j.result.inGuide === true;   // its markets are in the guide already: nothing to add, nothing to say while asking
    t = setTimeout(() => { if (HELD.st === 'ask' && HELD.job === jid) { HELD.slow = true; heldDraw(); } }, 600);   // a wait shown only when it is one
    const said = await Promise.all(items.map(it => it.gid ? Promise.race([openAsk(it.gid), new Promise(ok => setTimeout(ok, OPEN_WAIT))]).then(() => openOf(it.gid)) : null));
    const shut = items.filter((it, i) => said[i] === 'permanent'), have = new Set(((mk.markets || [])).map(x => x && x.id));
    const n = HELD.out ? await heldWrite(jid, [], shut.map(it => it.id)) : await heldWrite(jid, items.filter(it => !shut.includes(it)));
    if (n == null) { HELD.st = 'none'; return; }
    // Named to the host: the closed ones left out, or, of a job whose markets were in the guide, those really taken out of it.
    Object.assign(HELD, { st: 'done', added: n.length, gone: shut.filter(it => !HELD.out || have.has(it.id)).map(it => String(it.name_local || edShown(it.name) || '').trim()).filter(Boolean) });
  } catch (e) { HELD.st = 'err'; }
  finally { clearTimeout(t); if (HELD.job === jid) heldDraw(); }
}
// What the host reads: how many went in, then the ones left out by name, with Google's word and "Google Maps" in one
// sentence, and what they can do. here: on the Local markets step itself.
const heldAdded = () => HELD.added === 1 ? '1 market added to your guide.' : `${HELD.added} markets added to your guide.`;
const heldGone = () => !HELD.gone.length ? '' : `${HELD.out ? 'Taken out' : 'Left out'}: ${HELD.gone.join(', ')}. ${HELD.gone.length === 1 ? 'It is' : 'They are'} permanently closed on Google\u00a0Maps.`;   // "Google Maps" never split from Google's word
const heldHint = here => `If you know ${HELD.gone.length === 1 ? 'it' : 'one'} still runs, add it by its name ${here ? 'below' : 'in Local markets'}.`;
const heldLines = here => [HELD.added ? `<p class="hd-n">${esc(heldAdded())}</p>` : '', HELD.gone.length ? `<p class="hd-g"><span>${esc(heldGone())}</span> <span>${esc(heldHint(here))}</span></p>` : ''].join('');
// The ready screen (runtime.js readyHTML, #bheld): a quiet line, "Adding your markets…" only past 600 ms, Try again on a failure.
function heldReadyHTML() {
  if (HELD.out && HELD.st !== 'done') return '';   // its markets are in the guide: no wait to say, no failure to mend
  if (HELD.st === 'ask') return HELD.slow ? '<p class="hd-n">Adding your markets…</p>' : '';
  if (HELD.st === 'err') return '<p class="berr">Your markets are not in your guide yet.</p><button class="btn small bopen" type="button" data-heldretry>Try again</button>';
  return HELD.st === 'done' ? heldLines(false) : '';
}
// At the top of Local markets, for this session.
const heldNote = () => HELD.st === 'done' && (HELD.added || HELD.gone.length) ? `<div class="cm-held" id="cmHeld" role="status">${heldLines(true)}</div>` : '';
// Drawn where it shows; once done, the editor (not the ready screen) says it in a toast, and the steps follow.
function heldDraw() {
  const b = document.getElementById('bheld'); if (b) b.innerHTML = heldReadyHTML();
  if (HELD.st !== 'done') return;
  if (!HELD.told) { HELD.told = true; if (!b && (HELD.added || HELD.gone.length)) toast(HELD.added ? heldAdded() : heldGone()); }
  const a = document.activeElement, typing = a && a.closest && a.closest('.edz input, .edz textarea, .edz select');
  if (CM.on && route() === 'markets' && !typing) render(); else if (CM.on && document.querySelector('.edz')) cmMarks();
  if (typeof cmPhoneRefresh === 'function') cmPhoneRefresh();
}
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-heldretry]'); if (b) { b.disabled = true; cmHeld(true); } });

/* --- Automatic events (files/events/auto): the worker searches the next three months every month and adds what it finds
   straight into the guide (worker/guide-worker.mjs, refreshEvents). The settings save at once, in the live guide and the
   draft alike (set_events_auto), since they steer the search and are not something guests see. --- */
const evAuto = () => (((edC().files || {}).events || {}).auto) || {};
// Events have one search. Its switch decides where the results go: on, straight into the guide (now with "Search now",
// and every month); off, as cards to keep or skip (the same cards as Find more). The topics count either way.
const EV_PATH = 'files/events/items';
const cmEvFind = () => (CM.find || {})['find-events'] || {};
// How far events reach (the worker's EV_REACH): by car, small events within 10 km and the main ones up to the guide's
// radius; in a city, small ones within 2 km and the main ones within 8 km.
const cmEvReach = () => { const city = evAuto().reach === 'city'; return { city, far: city ? 8 : ((edC().site || {}).area || {}).radiusKm || 30 }; };
const cmEvBusy = () => (!!CM.evJob && (CM.evJob.status === 'queued' || CM.evJob.status === 'running')) || cmEvFind().status === 'queued' || cmEvFind().status === 'running';
function cmEventsInner() {
  const a = evAuto(), on = !!a.on, f = cmEvFind(), busy = cmEvBusy();
  const left = on ? [] : cmFindItems('find-events', EV_PATH), all = on ? 0 : cmFindPool('find-events', EV_PATH).length;
  const topics = (k, ph) => `<div class="chips">${(a[k] || []).map((x, i) => `<span class="chip cm-topic"><span>${esc(x)}<button type="button" data-evdel="${k}" data-i="${i}" aria-label="Remove ${esc(x)}">×</button></span></span>`).join('')}</div>
    <div class="cm-dayrow"><input type="text" id="c_ev_${k}" data-evin="${k}" placeholder="${esc(ph)}" aria-label="${k === 'skip' ? 'A topic to skip' : 'A topic to look for'}" enterkeyhint="done"><button class="btn small" type="button" data-evadd="${k}">Add</button></div>`;
  if (!CM.evLoaded) setTimeout(cmEvLoad, 0);
  return `<div class="cm-fhead"><b>Finding events</b></div>
    <p class="hint">We look for events in the next three months around the house: the area's own traditions, festivals and fairs, plus the topics below.</p>
    <div class="f full"><span class="lab" id="l_evreach">How guests get around</span><div class="chips" role="group" aria-labelledby="l_evreach"><button class="chip" type="button" data-evreach="car" aria-pressed="${!cmEvReach().city}"><span>By car</span></button><button class="chip" type="button" data-evreach="city" aria-pressed="${cmEvReach().city}"><span>In a city</span></button></div>
      <p class="hint">${cmEvReach().city ? 'On foot, by bike or metro: small local events within 2 km of the house, only the main ones further away, up to 8 km.' : `Small local events within 10 km of the house, only the main ones further away, up to ${cmEvReach().far} km.`}</p></div>
    ${cSwitch('data-evauto', 'Keep events up to date', on, on ? 'On: we search every month and new events go straight into your guide, with “expected” dates until confirmed. Events you add yourself are never changed; one you delete never comes back.' : 'Off: you search when you like, and keep or skip each event we find.')}
    <div class="f full"><span class="lab">Topics to skip</span><p class="hint">In any language. We never add events about these.</p>${topics('skip', 'bullfighting, nightclubs…')}</div>
    <div class="f full"><span class="lab">Things to look for</span><p class="hint">In any language. Each one gets its own search, on top of the area's usual festivals, fairs and traditions. Up to three.</p>${topics('want', 'jazz, wine, kids…')}</div>
    ${busy ? progBar(CM.evJob && (CM.evJob.status === 'queued' || CM.evJob.status === 'running') ? 'auto' : 'find-events', 'Search for events') : ''}
    ${!busy && left.length ? cmFindCard(left[0], all - left.length + 1, all) : ''}
    <div class="cm-row"><span class="hint" id="cmEvState">${esc(cmEvStateText())}</span><button class="btn small${on ? '' : ' sun'}" type="button" id="cmEvRun" data-evrun${busy ? ' disabled' : ''}>Search now</button></div>
    <p class="hint">These settings apply at once: they are not part of the changes you publish.</p>`;
}
const cmEvStateText = () => {
  const a = evAuto(), j = CM.evJob, f = cmEvFind();
  if (cmEvBusy()) return CM_TAKES;
  if (j && j.status === 'failed') return 'The search did not work: ' + (j.message || 'try again later');
  if (a.on) return a.last ? `Last search: ${a.last}${a.lastAdded != null ? `, ${a.lastAdded} added` : ''}.` : 'First search not run yet.';
  if (f.status === 'failed') return 'The search did not work: ' + (f.message || 'try again later');
  if (f.status === 'done') return (f.items || []).length ? (cmFindItems('find-events', EV_PATH).length ? '' : 'You have looked at every event from the last search.') : 'The last search found nothing new nearby.';
  return '';
};
function cmEvRefresh() { const el = document.getElementById('cmEvState'); if (el) el.textContent = cmEvStateText(); const b = document.getElementById('cmEvRun'); if (b) b.disabled = cmEvBusy(); }
async function cmEvAutoSet(patch) {
  const a = { ...evAuto(), ...patch };
  for (const c of [CM.g.content, CM.live.content]) { const f = c.files = c.files || {}; f.events = f.events || { items: [] }; f.events.auto = cmClone(a); }   // both copies: not a change to publish
  render();
  try { await ensureFresh(); await sb('/rest/v1/rpc/set_events_auto', { method: 'POST', body: { p_guide: CM.g.id, p_auto: a } }); setSave('ok', cmSaveText()); }
  catch (e) { setSave('err', 'Not saved: ' + niceError(e)); }
}
function cmEvTopic(k) {
  const el = document.getElementById('c_ev_' + k), add = String(el && el.value || '').split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
  if (!add.length) return;
  const cur = evAuto()[k] || [];
  cmEvAutoSet({ [k]: [...cur, ...add.filter(x => !cur.some(c => c.toLowerCase() === x.toLowerCase()))] });
  setTimeout(() => { const i = document.getElementById('c_ev_' + k); if (i) i.focus(); }, 0);
}
// "Search now", and the first search when the switch goes on: the worker adds what it finds to both copies; this one reloads them.
async function cmEvRun() {
  CM.evJob = { status: 'queued', since: Date.now() }; render();
  try {
    await cmSave(); await ensureFresh();
    const j = await sb('/rest/v1/guide_jobs', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { guide_id: CM.g.id, kind: 'auto-events', langs: edLangs() } });
    const id = j && j[0] && j[0].id; if (!id) throw new Error('Could not start');
    CM.evJob = { id, status: 'queued', since: Date.now() }; render(); cmEvPoll(CM.evJob);
  } catch (e) { CM.evJob = { status: 'failed', message: niceError(e) }; cmEvRefresh(); }
}
// A search started earlier (another tab, before a reload) is followed again when the Events step opens.
async function cmEvLoad() {
  CM.evJob = CM.evJob || null; CM.evLoaded = true;
  try {
    await ensureFresh();
    const since = new Date(Date.now() - 2 * 36e5).toISOString();
    const r = await sb(`/rest/v1/guide_jobs?select=id,status,message,created_at&guide_id=eq.${CM.g.id}&kind=eq.auto-events&status=in.(queued,running)&created_at=gt.${encodeURIComponent(since)}&order=created_at.desc&limit=1`), j = r && r[0];
    if (j && !CM.evJob) { CM.evJob = { id: j.id, status: j.status, message: j.message, since: Date.parse(j.created_at) }; render(); cmEvPoll(CM.evJob); }
  } catch (e) { /* no connection: the state shows the last search */ }
}
async function cmEvPoll(job) {
  for (let i = 0; i < 360 && CM.evJob === job; i++) {
    await new Promise(r => setTimeout(r, 5000));
    try {
      await ensureFresh();
      const r = await sb('/rest/v1/guide_jobs?select=status,message&id=eq.' + job.id), st = r && r[0]; if (!st) continue;
      progSet(job, st);
      if (st.status === 'done') {
        const g = (await sb('/rest/v1/guides?select=content,draft&id=eq.' + CM.g.id))[0], work = g.draft && g.draft.content ? g.draft.content : g.content;
        for (const [mine, theirs] of [[CM.live.content, g.content], [CM.g.content, work]]) { mine.files.events = cmClone(theirs.files.events); mine.files.sections = cmClone(theirs.files.sections); mine.site.modules = cmClone(theirs.site.modules); }   // separate copies: the working one is edited
        CM.evJob = null; toast(st.message || 'Events updated'); render(); return;
      }
      if (st.status === 'failed') { render(); return; } cmEvRefresh();
    } catch (e) { /* offline for a moment: try again */ }
  }
}
document.addEventListener('keydown', e => { const t = e.target; if (CM.on && e.key === 'Enter' && t.dataset && t.dataset.evin) { e.preventDefault(); cmEvTopic(t.dataset.evin); } });
// A kind grid's search: Enter picks the only tile left, Escape clears the field.
document.addEventListener('keydown', e => {
  const t = e.target; if (!CM.on || !t.dataset || t.dataset.ckq === undefined) return;
  if (e.key === 'Escape' && t.value) { e.preventDefault(); e.stopPropagation(); t.value = ''; kFilter(t); return; }
  if (e.key !== 'Enter') return;
  e.preventDefault(); const left = [...t.closest('.pl-kinds-w').querySelectorAll('.pl-k:not([hidden])')]; if (left.length === 1) left[0].click();
});

/* --- Pages: overview, one step, publish --- */
function cmTile(m) {
  const ch = cmChanged(m);
  return `<a class="tile" href="#${m.id}" data-shape="${m.shape}" style="${tileVars(m)}">${ch ? '<span class="pill chk">Changed</span>' : ''}<span class="ic">${I[m.icon] || ''}</span><b>${esc(m.title)}</b><small>${esc(cmSub(m))}</small></a>`;
}
// A first draft: "Changed" still means changed since the guide was made (CM.live is the first draft as the worker wrote it,
// the host's changes are in the row's draft); nothing says Live or Published, since nothing is or can be yet.
const cmPillText = (ch, m) => ch ? 'Changed' : m && cmNeeds(m) ? 'Needs you' : CM.fd ? 'Not finished yet' : cmLive() ? 'Live' : 'Not published yet';
const cmFootText = () => CM.fd ? 'Changes save as you type. Only you can see your guide until it is finished.' : cmDirty() ? 'Saved as a draft. Guests see it once you publish.' : 'Changes save as you type, as a draft only you see until you publish.';
// hint: false in Guide sections, where a name is given to one language only (snHTML says so under its field).
function cmLangBar(langs, hint = true) {
  return `<div class="cm-langbar"><div class="cm-lang"><label for="c_lang">You are editing in</label><select id="c_lang" data-cmlang translate="no">${langs.map(l => `<option value="${l}"${CM.lang === l ? ' selected' : ''}>${ED_LANGS[l]}</option>`).join('')}</select></div>
    ${hint ? '<p class="hint cm-langhint">A text you change here changes in the other languages too while they still had the same words. Translated texts stay as they are.</p>' : ''}</div>`;
}
function cmStepHTML(m) {
  const ch = cmChanged(m), langs = edLangs();
  return `<div class="split has-phone">${railHTML(m.id)}<div class="col">
    <section class="mhead" style="${tileVars(m)}"><div class="row1"><span class="pill ${ch ? 'chk' : cmNeeds(m) ? 'new' : 'done'}" id="cmPill">${esc(cmPillText(ch, m))}</span></div><h1>${esc(m.title)}</h1><p>${esc(m.lead)}</p></section>
    <section class="card">${m.lang && langs.length > 1 && !(m.id === 'sections' && CM.fd) ? cmLangBar(langs, m.id !== 'sections') : ''}<div class="edz">${m.id === 'guide' ? m.body(edC()) + olHTML(m) + hpHTML() : olHTML(m) + m.body(edC())}</div>
      <div class="foot"><p class="todo" id="cmFoot">${esc(cmFootText())}</p><div class="row"><a class="btn small" href="${esc(cmPreviewUrl())}" target="_blank" rel="noopener" data-cpreview>${I.eye}Preview</a><a class="btn small primary" href="#publish" id="cmGoPub"${cmDirty() && !CM.fd ? '' : ' hidden'}>Review and publish</a></div></div></section></div>${cmPhoneHTML(m.id)}</div>`;
}
function cmPublishHTML() {
  const ch = cmSteps().filter(cmChanged), dirty = cmDirty(), url = cmLiveUrl(), miss = cmNameless(edC());
  return `<div class="split has-phone">${railHTML('publish')}<div class="col">
    <section class="mhead" style="--tc:var(--ink);--ti:var(--paper);--sh:var(--sun)"><h1>${cmLive() ? 'Publish changes' : 'Publish your guide'}</h1>
      <p>${dirty ? 'Look at your changes in the preview, then publish: guests see them straight away.' : cmLive() ? 'Nothing is waiting: guests see the guide as it is here.' : 'Your guide is ready. Publish it to share it with your guests.'}</p></section>
    ${miss.length ? `<section class="card"><div class="note"><div>Give these a name before you publish, or delete them.</div></div><div class="sum">${miss.map(({ m, n }) => `<a href="#${m.id}" style="--tc:${m.tc}"><span class="sw"></span><span><b>${esc(m.title)}</b><p>${n === 1 ? '1 entry with no name' : `${n} entries with no name`}</p></span><span class="pill new" style="position:static">Needs you</span></a>`).join('')}</div></section>` : ''}
    <section class="card">
      ${ch.length ? `<div class="sum">${ch.map(m => `<a href="#${m.id}" style="--tc:${m.tc}"><span class="sw"></span><span><b>${esc(m.title)}</b><p>${esc(cmSub(m))}</p></span><span class="pill chk" style="position:static">Changed</span></a>`).join('')}</div>` : dirty ? '<p class="hint">Translations and other small changes are waiting.</p>' : ''}
      <div class="cm-urlrow"><p class="hint">${cmLive() ? 'Guests open' : 'Once it is published, guests open'} <a href="${esc(url)}" target="_blank" rel="noopener" style="white-space:nowrap">${esc(url.replace(/^https?:\/\//, ''))}</a></p>${copyBtn(url)}</div>
      <div class="foot"><div class="row"><a class="btn" href="${esc(cmPreviewUrl())}" target="_blank" rel="noopener" data-cpreview>${I.eye}Preview</a>${dirty || !cmLive() ? `<button class="btn primary" type="button" data-cpublish>${I.send}${cmLive() ? 'Publish changes' : 'Publish my guide'}</button>` : ''}</div>
        ${dirty ? `<div class="cm-row"><button class="btn small" type="button" data-cdiscard>Undo all changes</button><p class="hint">Goes back to the guide guests see now.</p></div>` : ''}</div></section>
    ${cmLive() ? `<section class="card"><div class="cm-row"><button class="btn small" type="button" data-cunpublish>Unpublish</button><p class="hint">Takes the guide offline: guests can no longer open it. Nothing is deleted, and you can publish it again any time.</p></div></section>` : ''}</div>${cmPhoneHTML('publish')}</div>`;
}
// A first draft's last page (account.js fdStart, every new house since 8 Dec 2026): in Publish's place, one main action, Finish my guide
// (cmFinish), what finishing adds and about how long it takes. Entries with words but no name are listed first, as on Publish.
function cmFinishHTML() {
  const url = `${location.origin}/${CM.g.slug}`, dirty = cmDirty(), miss = cmNameless(edC());
  return `<div class="split has-phone">${railHTML('publish')}<div class="col">
    <section class="mhead" style="--tc:var(--ink);--ti:var(--paper);--sh:var(--sun)"><h1>Finish my guide</h1>
      <p>This is your guide as it is now, with its look and its home page. Only you can see it until it is finished.</p></section>
    ${miss.length ? `<section class="card"><div class="note"><div>Give these a name before you finish, or delete them.</div></div><div class="sum">${miss.map(({ m, n }) => `<a href="#${m.id}" style="--tc:${m.tc}"><span class="sw"></span><span><b>${esc(m.title)}</b><p>${n === 1 ? '1 entry with no name' : `${n} entries with no name`}</p></span><span class="pill new" style="position:static">Needs you</span></a>`).join('')}</div></section>` : ''}
    <section class="card">
      <div class="cm-urlrow"><p class="hint">Once it is finished, guests open <a href="${esc(url)}" target="_blank" rel="noopener" style="white-space:nowrap">${esc(url.replace(/^https?:\/\//, ''))}</a></p></div>
      ${A.consent ? '' : `<label class="cm-consent"><input type="checkbox" data-check="consent"><span>${CONSENT_TEXT}</span></label>`}
      <div class="foot cm-fin"><div class="row"><a class="btn" href="${esc(cmPreviewUrl())}" target="_blank" rel="noopener" data-cpreview>${I.eye}Preview</a><button class="btn primary" type="button" id="cmFinish" data-cfinish aria-describedby="cmFinAdds cmFinTime">${I.send}Finish my guide</button></div>
        <p class="hint err" id="cmFinMsg" role="alert"${CM.finSay ? '' : ' hidden'}>${esc(CM.finSay || '')}</p>
        <p class="hint" id="cmFinAdds">Finishing adds the markets, the events, the emergency contacts and your guests’ languages.</p>
        <p class="hint" id="cmFinTime">It takes about ${cmFinMins()} minutes. You can leave this page and come back: your guide will be here.</p>
        ${dirty ? `<div class="cm-row"><button class="btn small" type="button" data-cdiscard>Undo all changes</button><p class="hint">Goes back to your guide as it was first made.</p></div>` : ''}</div></section></div>${cmPhoneHTML('publish')}</div>`;
}
// About how long finishing takes, in whole minutes: the build's usual steps (PROG_STEPS.build, as its bar counts them) with the
// languages ticked here, which the answers take at Finish (cmFinish).
function cmFinMins() {
  const S = PROG_STEPS.build, tr = S.find(x => x[0].source === 'Translating'), more = edLangs().filter(l => BUILD_LANGS.includes(l) && l !== buildSrc()).length;
  return Math.max(2, Math.round((S.filter(x => x !== tr && progRuns(x)).reduce((a, x) => a + progSecs(x), 0) + 120 * more) / 60));   // 120 s a language, as Translating counts it
}
/* Finish my guide (stage 1 of the first draft, every new house since 8 Dec 2026): the consent if it is missing; Publish's tidy and its refusal
   of an entry with words but no name (cmNamelessText, the same message); the draft saved; the answers given the guide's
   languages and web address; then the build queued by the builder's own function (account.js acctQueueBuild, which sends the
   photos, the answers with their mark _fd and status queued). The build merges this draft into the full guide (worker/
   guide-worker.mjs). The host then sees today's build screen and ready screen (runtime.js buildState, readyHTML); on a failure
   the row comes back a draft, its draft untouched, and the build screen says so calmly with one way back here. */
async function cmFinish(btn) {
  if (!CM.fd || CM.finBusy) return;
  const say = t => { CM.finSay = t; const e = document.getElementById('cmFinMsg'); if (e) { e.textContent = t; e.hidden = !t; } };
  say('');
  if (!A.consent) { say('Tick this box to go on.'); const c = document.querySelector('.cm-consent input'); if (c) c.focus(); return; }
  CM.finBusy = true; if (btn) btn.disabled = true;
  try {
    clearTimeout(CM.timer); while (CM.saving) await CM.saving;
    if (cmTidy(CM.g.content)) CM.open.clear();   // empty entries never go in (and leave the draft too)
    cmListsLive(CM.g.content); hbTidy();
    const miss = cmNameless(CM.g.content);
    if (miss.length) { cmQueue(); toast(cmNamelessText(miss)); render(); return; }
    await cmSave(); if (CM.saveErr) throw CM.saveErr;
    A.languages = [...edLangs()]; delete A._langAuto;   // the guide's languages, as the chips have them
    A.slug = CM.g.slug; A._slugTouched = true; A._sentAt = new Date().toISOString(); flush();
    const st = await acctQueueBuild({ finish: true });
    if (st !== 'queued' && st !== 'generating') throw new Error('Something went wrong. Try again.');
    CM.g.status = st; CM.finFail = false; window.__buildJob = null; Object.assign(RD, { st: '', err: '', step: '', added: [] });
    if (route() === 'building') render(); else location.hash = 'building';   // today's build screen (runtime.js)
  } catch (e) { say('Not finished: ' + niceError(e)); }
  finally { CM.finBusy = false; const b = document.getElementById('cmFinish'); if (b) b.disabled = false; }
}
const cmIsPage = r => r === 'publish' || cmSteps().some(m => m.id === r);
/* The phone next to every step (from 1240 px wide), as in the builder. Here it is the guide itself: the shared viewer with
   the changes not published yet (/<slug>?preview), on the screen the step changes; it reloads after each saved change,
   where it was. Yohann, 29 Oct 2026: "we should always see the preview". */
const cmScreen = r => { const m = cmSteps().find(x => x.id === r); return !m || !m.sec || m.sec === 'quick' || (m.absent && m.absent(edC())) ? 'home' : m.sec === 'markets' ? 'markets' : 's/' + m.sec; };
const cmPhoneHTML = r => `<aside class="side-phone" aria-label="Your guide, as guests will see it"><div class="phone"><div class="phone-scr" id="cmPhone" data-screen="${esc(cmScreen(r))}"><p class="phone-msg" id="cmPhoneMsg" hidden></p></div></div><p>Your guide with your changes, as guests will see it</p></aside>`;
function cmPhoneOn() {
  const s = document.getElementById('cmPhone'); if (!s) return;
  const msg = document.getElementById('cmPhoneMsg'), say = t => { msg.textContent = t; msg.hidden = !t; };
  if (!CM.g.slug) return say('Your guide shows here once it has a web address.');
  if (!matchMedia('(min-width:1240px)').matches) return;   // the phone is hidden on narrower screens: nothing loads
  let f = s.querySelector('iframe');
  if (!f) {
    if (CM.phoneScr !== s.dataset.screen) { CM.phoneScr = s.dataset.screen; CM.phoneY = 0; }
    f = document.createElement('iframe'); f.id = 'cmPhoneFrame'; f.title = 'Your guide, as guests will see it';
    f.addEventListener('load', () => {
      say(navigator.onLine ? '' : 'No connection: your guide shows here again once you are online.');
      if (typeof hbPhoneSeen === 'function') hbPhoneSeen(f);   // the arranger moves the real tiles in this phone (board.js)
      try { const w = f.contentWindow, y = CM.phoneY || 0; if (w.location.hash !== '#' + f.dataset.shown) w.location.replace(f.src.split('#')[0] + '#' + f.dataset.shown);   // the screen asked while it was loading (gLiveSync)
        w.addEventListener('scroll', () => { CM.phoneY = w.scrollY; }, { passive: true }); if (y) setTimeout(() => w.scrollTo(0, y), 600); } catch (e) { /* another origin: no scroll memory */ }
    });
    f.dataset.shown = gLiveNow() ? 'home' : s.dataset.screen;   // Google's content on screen: no map beside it (start.js gLiveSync)
    s.prepend(f); f.src = cmPreviewUrl() + '#' + f.dataset.shown;
  }
  phoneWatch(f);
}
function cmPhoneRefresh() {
  const kept = typeof hbPhoneKeeps === 'function' && hbPhoneKeeps() ? HBP.f : null;   // the arranger's guide already shows this change (board.js)
  for (const id of ['cmPhoneFrame', 'hbInlFrame']) { const f = document.getElementById(id); if (!f || f === kept) continue; try { f.contentWindow.location.reload(); } catch (e) { f.src = f.src; } }
}
addEventListener('resize', () => { if (CM.on) cmPhoneOn(); });
function cmPageHTML(r) { const m = cmSteps().find(x => x.id === r); return m ? cmStepHTML(m) : CM.fd ? cmFinishHTML() : cmPublishHTML(); }
// No overview page: the editor opens on the step the host was on last time in this guide (remembered on this device), else the first.
const CM_LAST = 'porta-editor-step-v1';
// A first draft: the first step that needs the host, never The look or Home page while another step needs the host too (they
// come last, 8 Dec 2026: CM_GROUPS).
function cmStart() { let id = ''; try { id = (JSON.parse(localStorage.getItem(CM_LAST) || '{}') || {})[CM.g.id] || ''; } catch (e) {} const o = CM.fd ? cmOrder() : [];
  const need = o.filter(cmNeeds); return cmIsPage(id) ? id : ((CM.fd && (need.find(m => m.group !== 'last') || need[0] || o[0])) || cmSteps()[0] || { id: 'publish' }).id; }
function cmRemember(r) { try { const o = JSON.parse(localStorage.getItem(CM_LAST) || '{}') || {}; if (o[CM.g.id] !== r) { o[CM.g.id] = r; localStorage.setItem(CM_LAST, JSON.stringify(o)); } } catch (e) {} }
// Rail and bottom bar (nav.js asks for these while CM.on)
// What only the host can tell us and the guide still lacks: listed first, as "Needs you" (docs/plan-fast-builder.md).
// For a guide that exists this is the Wi-Fi, and Rubbish when the host has not said how it is collected (22 Nov 2026).
// A step with an entry that has words but no name needs the host too: Publish waits for it (cmNameless).
const CM_NEEDS = { wifi: c => { const w = (c.private || {}).wifi || {}; return !w.password || !(w.networks || []).some(n => n.ssid); } ,
  rubbish: c => !(c.files || {}).garbage || rubNoDays(c.files.garbage) };   // not answered yet, or bins at the house with no day ticked
for (const id of ['todo', 'restaurants', 'nightlife', 'markets', 'events', 'tiles', 'contacts', 'transport', 'housepage']) CM_NEEDS[id] = c => cmNameless(c, id).length > 0 || cmUnnamedOf(c, `files/${id}/items`).length > 0 || cmLooks(c, id).length > 0;   // places waiting for a name (cmUnnamed) and places asked "Is it still open?" (lkHTML) too, without stopping Publish: guests do not see the first and still see the second
// A first draft: Attractions needs the host while the research's cards wait for them (the deck, fdDeckHTML).
{ const own = CM_NEEDS.todo; CM_NEEDS.todo = c => own(c) || (CM.fd && !!A._researchJob && moreLeft() > 0); }
// The places of a step that the monthly check asks about and the host has not answered yet.
const CM_LOOK = { todo: ['todo', 'items'], restaurants: ['restaurants', 'items'], nightlife: ['nightlife', 'items'], markets: ['markets', 'markets'] };
const cmLooks = (c, id) => { const k = CM_LOOK[id], a = k && (((c.files || {})[k[0]] || {})[k[1]]); return Array.isArray(a) ? a.filter(lkOpen) : []; };
const cmNeeds = m => !!(CM_NEEDS[m.id] && CM_NEEDS[m.id](edC()));
// The steps in the order the list shows them: what needs the host first, then each group. The bottom bar's count, Back and
// Next follow this same order, so "6 of 15" is the sixth row of the list.
const cmOrder = () => { const need = cmSteps().filter(cmNeeds); return [...need, ...CM_GROUPS.flatMap(([g]) => cmSteps().filter(m => m.group === g && !need.includes(m)))]; };
function cmStepList(cur) {
  const item = m => { const ch = cmChanged(m); return `<a class="si s-${ch ? 'chk' : 'new'}" href="#${m.id}"${m.id === cur ? ' aria-current="step"' : ''} style="--tc:${m.tc}"><span class="sic">${ch ? STATUS_ICON.chk : I[m.icon] || ''}</span><span class="st">${esc(m.title)}</span><span class="sl">${ch ? 'Changed' : cmNeeds(m) ? 'Needs you' : ''}</span></a>`; };
  const need = cmSteps().filter(cmNeeds);
  const dirty = cmDirty();
  const url = cmLiveUrl();
  return `<div class="si-guide"><b>${esc((edC().site || {}).name || CM.g.slug)}</b><small>${CM.fd ? 'Not finished yet: only you can see it' : cmLive() ? `Live: <a href="${esc(url)}" target="_blank" rel="noopener">${esc(url.replace(/^https?:\/\//, ''))}</a>` : 'Not published yet'}</small></div>
    ${need.length ? `<p class="sg">Needs you</p>${need.map(item).join('')}` : ''}
    ${CM_GROUPS.map(([g, gt]) => { const ms = cmSteps().filter(m => m.group === g && !cmNeeds(m)); return ms.length ? `<p class="sg">${gt}</p>${ms.map(item).join('')}` : ''; }).join('')}
    <p class="sg">Finish</p><a class="si s-${CM.fd ? 'new' : dirty ? 'chk' : 'done'} send" href="#publish"${cur === 'publish' ? ' aria-current="step"' : ''}><span class="sic">${I.send}</span><span class="st">${CM.fd ? 'Finish my guide' : 'Publish changes'}</span><span class="sl">${CM.fd ? '' : dirty ? 'Waiting' : cmLive() ? 'Live' : ''}</span></a>`;
}
function cmNavbar(cur) {
  const order = [...cmOrder().map(m => m.id), 'publish'], i = order.indexOf(cur), prev = order[i - 1], next = order[i + 1];
  const t = id => id === 'publish' ? (CM.fd ? 'Finish my guide' : 'Publish changes') : (cmSteps().find(m => m.id === id) || {}).title;
  return `<div class="nbin">
    ${prev ? `<a class="nb ghost" href="#${prev}" aria-label="Back to ${esc(t(prev))}">${BACK}<span class="hide-s">${esc(t(prev))}</span></a>` : '<span></span>'}
    <button class="nb count" type="button" id="openSteps" aria-haspopup="dialog"><b>${i + 1}</b> of ${order.length}<i class="chev" aria-hidden="true"></i></button>
    ${next ? `<a class="nb primary" href="#${next}"><span>Next</span>${ARROW}</a>` : CM.fd ? '<span></span>' : cmDirty() || !cmLive() ? `<button class="nb primary" type="button" data-cpublish><span>Publish</span>${CHECK}</button>` : '<span></span>'}</div>`;
}
// While typing: only the "Changed" marks move, the page stays as it is.
function cmMarks() {
  clearTimeout(CM.marks);
  CM.marks = setTimeout(() => {
    refreshNav();
    const m = cmSteps().find(x => x.id === route()), p = document.getElementById('cmPill');
    if (m && p) { const ch = cmChanged(m); p.className = 'pill ' + (ch ? 'chk' : cmNeeds(m) ? 'new' : 'done'); p.textContent = cmPillText(ch, m); }
    const f = document.getElementById('cmFoot'); if (f) f.textContent = cmFootText();
    const g = document.getElementById('cmGoPub'); if (g) g.hidden = !cmDirty() || CM.fd;
  }, 250);
}

/* --- Saving the draft, publishing, undoing --- */
const cmSaveText = () => CM.fd ? 'Saved, only you can see it' : cmDirty() ? (cmLive() ? 'Live, latest changes not published yet' : 'Draft saved, not live yet') : cmLive() ? 'Everything is live' : 'Saved, not published';
function cmQueue() { cmListsLive(edC()); hbTidy(); if (CM.fd) fdAnswersSync(); setSave('busy', 'Saving…'); clearTimeout(CM.timer); CM.timer = setTimeout(cmSave, 900); cmMarks(); }
async function cmSave() {
  clearTimeout(CM.timer); CM.timer = null;
  if (CM.fd && fdBuilding()) return;   // a first draft being finished: nothing is written to its row (account.js)
  if (CM.saving) { CM.again = true; return CM.saving; }
  CM.saving = (async () => {
    const dirty = !cmSame(cmW(), CM.live);   // the whole draft, notes included: a host's "It is still open" is kept even with nothing to publish
    try { await ensureFresh(); await sb('/rest/v1/guides?id=eq.' + CM.g.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { draft: dirty ? { content: CM.g.content, theme: CM.g.theme, savedAt: new Date().toISOString() } : null } }); CM.saveErr = null; clearTimeout(CM.retry); setSave('ok', cmSaveText()); }
    catch (e) { CM.saveErr = e; setSave('err', 'Not saved: ' + niceError(e)); clearTimeout(CM.retry); CM.retry = setTimeout(cmSaveAgain, 20000); return; }
    cmPhoneRefresh();
  })();
  try { await CM.saving; } finally { CM.saving = null; }
  if (CM.again) { CM.again = false; return cmSave(); }
}
// A save that failed is tried again by itself, every 20 s and as soon as the connection is back, and closing the page
// while a change is not saved asks first: before, the change was lost with the tab (7 Dec 2026).
function cmSaveAgain() { if (CM.on && CM.saveErr && !CM.saving) cmSave(); }
addEventListener('online', cmSaveAgain);
addEventListener('beforeunload', e => { if (CM.on && CM.saveErr) { e.preventDefault(); e.returnValue = ''; } });
/* --- Publish never sends an empty thing (Yohann, 10 Nov 2026) ---
   The Add buttons put an empty entry in at once; one never filled in reached guests (30 Oct: an empty train line and an
   empty station in Ca La Kimberly). Before Publish, cmTidy takes out of the content what is still as its Add button made
   it, or means nothing without its main field. Something a host typed is never dropped: a place with words but no name
   stops Publish instead and says where (cmNameless, listed on the Publish page and under "Needs you"). */
const edBlank = x => x == null || x === 0 || (typeof x === 'string' ? !x.trim() : Array.isArray(x) ? x.every(edBlank) : typeof x === 'object' ? Object.values(x).every(edBlank) : false);
// The rows inside an entry, and when one is empty
const CM_ROWS = {
  badges: b => edBlank(b.t),
  setMenus: m => edBlank(m.price),                                      // a set menu with no price ("Menú del día €")                                            // a station's line with no name ("R4"): its colour alone says nothing
  to: d => edBlank(d.dest) && edBlank(d.time),                          // a journey time with no destination and no time
  alt: a => edBlank(a.phone),                                           // a taxi's other number with no phone
  schedule: r => !(r.days || []).length && (edBlank(r.open) && edBlank(r.close) || r.open === '09:00' && r.close === '14:00'),   // opening hours with no day, and no time or the times Add puts in
  dates: d => edBlank(d.start)                                          // dates with no start
};
// The entries a host adds one by one, by step: places, markets, events, nightlife, the cards of Home page, contacts, taxis, stations
// and stops, house page highlights.
const cmEntries = c => { const f = c.files || {}, T = f.transport || {};
  return [['todo', (f.todo || {}).items], ['restaurants', (f.restaurants || {}).items], ['nightlife', (f.nightlife || {}).items], ['markets', (f.markets || {}).markets], ['events', (f.events || {}).items], ['tiles', (f.quick || {}).items],
    ...((f.emergency || {}).groups || []).map(g => ['contacts', g.items]), ['transport', T.taxis], ['transport', T.stations], ['housepage', (f['house-page'] || {}).highlights]].filter(x => Array.isArray(x[1])); };
// Untouched: nothing typed (what the editor puts in by itself does not count: id, icon, kind, category, distance, flags,
// switches) and no pin of its own (none yet, 0,0 or the house's). A new Home tile is named after its kind ("Restaurant")
// until the host names it.
const CM_BY_ITSELF = new Set(['id', 'icon', 'kind', 'mode', 'category', 'flags', 'tags', 'lat', 'lng', 'km_from_house', 'km', 'min', 'nomap']);
function cmUntouched(it, h) {
  const pin = !it.nomap && typeof it.lat === 'number' && typeof it.lng === 'number' && !(it.lat === 0 && it.lng === 0) && !(it.lat === h.lat && it.lng === h.lng);
  return !pin && Object.entries(it).every(([k, v]) => CM_BY_ITSELF.has(k) || typeof v === 'boolean' || (k === 'name' && it.kind && cmSame(v, it.kind))
    || edBlank(CM_ROWS[k] && Array.isArray(v) ? v.filter(r => !CM_ROWS[k](r)) : v));
}
const cmNoName = it => edBlank(it.name) && edBlank(it.title) && edBlank(it.t);
function cmTidy(c) {
  const f = c.files || {}, h = f.house || {}; let n = 0;
  const drop = (a, empty) => { if (Array.isArray(a)) for (let i = a.length - 1; i >= 0; i--) if (empty(a[i])) { a.splice(i, 1); n++; } };
  for (const [w, a] of cmEntries(c)) for (const it of a) {   // rows inside entries first
    const rows = ['todo', 'restaurants', 'nightlife'].includes(w) && Array.isArray(it.schedule) && it.schedule.length ? [...it.schedule] : null;
    for (const k of Object.keys(CM_ROWS)) drop(it[k], CM_ROWS[k]);
    if (rows && !it.schedule.length) plSeasonBack(it, rows);   // only rows nobody filled in: a season one of them carried stays the place's
  }
  for (const b of (f.message || {}).blocks || []) drop(b.items, edBlank);                 // a line of text empty in every language: house guide,
  for (const b of (f.message || {}).blocks || []) if (b.items && INFO.partItems(b, h).length !== b.items.length) { n += b.items.length - INFO.partItems(b, h).length; b.items = INFO.partItems(b, h); }   // a time kept a second time as a sentence (guides built before 22 Nov 2026): the field says it
  drop((f.garbage || {}).steps, edBlank); drop((f['house-page'] || {}).beds, edBlank);    // how to sort, beds,
  for (const g of (f['house-page'] || {}).amenities || []) drop(g.items, edBlank);        // amenities
  drop((f.garbage || {}).containers, ct => edBlank(ct.where) && edBlank(ct.takes) && edBlank(ct.map));   // containers: no "where", nothing ticked, no link
  drop(((c.private || {}).wifi || {}).networks, w => edBlank(w.ssid));                   // a Wi-Fi network with no name
  for (const [, a] of cmEntries(c)) drop(a, it => cmUntouched(it, h));                   // entries nobody filled in
  return n;
}
// What stops Publish: entries with words but no name, by step (only steps the editor shows, so the host can get there).
function cmNameless(c, only) {
  const h = (c.files || {}).house || {}, on = new Set(cmSteps().map(m => m.id)), out = new Map();
  for (const [id, a] of cmEntries(c)) if (on.has(id) && (!only || id === only)) for (const it of a) if (cmNoName(it) && !cmUntouched(it, h)) out.set(id, (out.get(id) || 0) + 1);
  return [...out].map(([id, n]) => ({ m: cmSteps().find(x => x.id === id), n }));
}
const cmNamelessText = miss => { const n = miss.reduce((s, x) => s + x.n, 0);
  return miss.length > 1 ? `Not published: ${n} entries have no name. Name them or delete them.` : n === 1 ? `Not published: 1 entry in ${miss[0].m.title} has no name. Name it or delete it.` : `Not published: ${n} entries in ${miss[0].m.title} have no name. Name them or delete them.`; };
// Publish's work, with no words on screen (the ready screen in runtime.js says its own): the draft tidied, checked for
// entries with no name (an error that names them, e.miss), then copied into the guide. o.keep: the guide stays published
// or not as it is (the ready screen adds the places a host kept; it never publishes a guide held back for review).
async function cmPublishNow(o = {}) {
  if (CM.fd) throw new Error('A guide made this way is finished from its last page, Finish my guide.');   // a first draft is never published: it is finished (cmFinish)
  clearTimeout(CM.timer); while (CM.saving) await CM.saving;
  if (cmTidy(CM.g.content)) CM.open.clear();   // empty entries never go live (and leave the draft too)
  cmListsLive(CM.g.content);   // a list with a named entry is live
  hbTidy();   // nor does a place on Home that has gone with them (board.js)
  const miss = cmNameless(CM.g.content);
  if (miss.length) { cmQueue(); throw Object.assign(new Error(cmNamelessText(miss)), { miss }); }
  await ensureFresh();
  const body = { content: CM.g.content, theme: CM.g.theme, draft: null }; if (!cmLive() && !o.keep) body.status = 'published';
  const r = await sb('/rest/v1/guides?id=eq.' + CM.g.id + '&select=status', { method: 'PATCH', headers: { Prefer: 'return=representation' }, body });
  if (r && r[0]) CM.g.status = GUIDE.status = r[0].status;
  CM.live = { content: cmClone(CM.g.content), theme: cmClone(CM.g.theme) }; GUIDE.content = CM.live.content;
  if (window.__acctHouses) window.__acctHouses();
  setSave('ok', cmSaveText());
}
async function cmPublish(btn) {
  if (CM.fd) return;   // a first draft: Finish my guide instead (cmFinish)
  if (btn) btn.disabled = true;
  try { await cmPublishNow(); toast(cmLive() ? 'Published. Guests see it now.' : 'Saved, but not published. Try again.'); render(); }
  catch (e) { if (btn) btn.disabled = false; if (e.miss) { toast(e.message); render(); } else toast('Not published: ' + niceError(e)); }
}
// Unpublish: the guide goes offline (status "ready": built, not public); its content and any draft stay as they are.
async function cmUnpublish(btn) {
  if (btn.dataset.sure !== '1') { btn.dataset.sure = '1'; btn.textContent = 'Sure? Tap again to take it offline'; return; }
  btn.disabled = true;
  try {
    await ensureFresh();
    const r = await sb('/rest/v1/guides?id=eq.' + CM.g.id + '&select=status', { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: { status: 'ready' } });
    if (r && r[0]) CM.g.status = GUIDE.status = r[0].status;
    if (window.__acctHouses) window.__acctHouses();
    setSave('ok', cmSaveText()); toast(cmLive() ? 'Still published. Try again.' : 'Unpublished: guests can no longer open it.'); render();
  } catch (e) { toast('Not unpublished: ' + niceError(e)); btn.disabled = false; }
}
async function cmDiscard(btn) {
  if (btn.dataset.sure !== '1') { btn.dataset.sure = '1'; btn.textContent = 'Sure? Tap again to undo everything'; return; }
  clearTimeout(CM.timer); while (CM.saving) await CM.saving;
  CM.g.content = cmClone(CM.live.content); CM.g.theme = cmClone(CM.live.theme); CM.open.clear(); qfSeenAll();
  await cmSave(); toast('Back to the guide guests see'); render();
}
// Preview opens the draft in the guide itself. A save still waiting goes first (the tab opens at once, so it is never blocked).
function cmPreview(e, a) {
  if (!CM.timer && !CM.saving) return;
  e.preventDefault();
  const w = window.open('', '_blank');
  cmSave().then(() => { if (w) w.location.href = a.href; else location.href = a.href; });
}

/* --- Photos and logo: straight to the guide's storage, used by the draft until published --- */
async function edUpload(file, kind) {
  const bmp = await createImageBitmap(file), max = kind === 'logo' ? 512 : 1600, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  const png = kind === 'logo', blob = await new Promise(r => cv.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.85));
  return edPut(blob, (png ? 'logo-' : 'guide/u-') + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) + (png ? '.png' : '.jpg'));
}
async function edPut(blob, name) {
  await ensureFresh();
  const r = await fetch(`${SB.url}/storage/v1/object/guide-assets/${CM.g.id}/${name}`, { method: 'POST', headers: { apikey: SB.key, Authorization: 'Bearer ' + AUTH.access_token, 'Content-Type': blob.type, 'x-upsert': 'true' }, body: blob });
  if (!r.ok) throw new Error('The photo could not be uploaded');
  return name;
}
/* --- The logo: on the welcome card and, as icons, on guests' phones and browser tabs (site.icons, read by the viewer).
   No logo: none is shown; the icons then come from the house photo. --- */
const edLoad = src => src instanceof Blob ? createImageBitmap(src) : new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => rej(new Error('The image could not be read')); i.src = src; });
async function edIconsFrom(src, fit) {   // fit: 'contain' for a logo (never cut), 'cover' for a photo
  const im = await edLoad(src), w = im.width, h = im.height, stamp = Date.now().toString(36), out = {};
  for (const [k, n] of [['favicon', 64], ['apple', 180], ['i192', 192], ['i512', 512], ['maskable', 512]]) {
    const cv = document.createElement('canvas'); cv.width = cv.height = n; const x = cv.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, n, n);
    const box = k === 'maskable' ? n * 0.8 : n, k2 = fit === 'cover' ? Math.max(box / w, box / h) : Math.min(box / w, box / h);
    x.drawImage(im, (n - w * k2) / 2, (n - h * k2) / 2, w * k2, h * k2);
    out[k] = await edPut(await new Promise(r => cv.toBlob(r, 'image/png')), `icons/${stamp}-${k}.png`);
  }
  return out;
}
async function edLogoRemove() {
  const s = edC().site, h = (edC().files || {}).house || {};
  shFollow(s.logo, ''); delete s.logo; delete s.icons; cmQueue(); render();
  edWorldFollow('logo');   // the guide's colours came from the logo: back to Bauhaus
  if (h.photo) { try { s.icons = await edIconsFrom(edImg(h.photo), 'cover'); cmQueue(); } catch (e) { /* the build's icons stay */ } }
}
// Contrast of two colours (WCAG 2), for the fair's icon on its tone (cmBadge).
const edLum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const edContrast = (a, b) => { const [x, y] = [edLum(a), edLum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// The colours an older layout or "from my picture" wrote into the theme's css: every colour token (the generated ones and
// the editor's) comes out when a colour world is picked, so the world's colours show; fonts stay.
const ED_COLOR_VARS = /--(paper|white|ink|muted|faint|line|red|blue|yellow|orange|green|accent|k-sky|med-[a-z]+|ru-[a-z]+|sf-[a-z]+(?:-d)?)\s*:\s*[^;}]+;?/g;
async function edPhotoInput(t) {
  const files = [...t.files]; if (!files.length) return;
  setSave('busy', files.length > 1 ? `Uploading ${files.length} photos…` : 'Uploading…');
  try {
    for (const f of files) {
      const name = await edUpload(f, t.dataset.kind);
      if (t.dataset.phset === 'files/house/photo') edCoverRemember();   // the cover the guide was built with keeps its place in the row
      if (t.dataset.phadd) { const p = edPath(t.dataset.phadd); let a = edGet(edC(), p); if (!Array.isArray(a)) { edSet(edC(), p, []); a = edGet(edC(), p); } a.push(name); }
      else { const was = edGet(edC(), edPath(t.dataset.phset)); edSet(edC(), edPath(t.dataset.phset), name); if (t.dataset.phset === 'files/house/photo' || t.dataset.phset === 'site/logo') shFollow(was, name); if (t.dataset.phset === 'files/house/photo') { edCoversSet({ own: name }); edSet(edC(), ['files', 'house', 'cover'], 'photo'); edCoverMade(name); edWorldFollow('cover'); } }
      if (t.dataset.phset === 'site/logo') { setSave('busy', 'Making the icons for phones…'); edC().site.icons = await edIconsFrom(f, 'contain'); edWorldFollow('logo'); }
    }
    cmQueue(); render();
  } catch (e) { setSave('err', 'Not uploaded: ' + (e.message || 'try again')); }
}

/* --- Translations: the guide builder translates the draft; the texts also come back here, into this open copy --- */
function edMissing(l) {
  let n = 0;
  const walk = x => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (edIs18(x)) { if (!x[l] && Object.values(x).some(Boolean)) n++; } else Object.values(x).forEach(walk); } };
  walk(edC().files || {}); return n;
}
function cmApplyTranslations(map) {
  const main = edLangs()[0]; let n = 0;
  const walk = x => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (edIs18(x)) { const t = map[x[main]]; if (t) for (const [l, s] of Object.entries(t)) if (!x[l] && s) { x[l] = s; n++; } } else Object.values(x).forEach(walk); } };
  walk(edC().files || {}); return n;
}
async function cmTranslate() {
  const langs = edLangs().filter(l => edMissing(l) > 0);
  const end = msg => { CM.trJob = null; CM.trDone = msg; render(); };
  if (laBusy()) return end('Your other languages are being added.');   // the build's own job: never a second one beside it
  if (!langs.length) return end('Everything is already translated.');
  if (CM.trJob) return;
  CM.trDone = ''; CM.trJob = { status: 'queued', since: Date.now() }; render();
  try {
    await cmSave();
    const j = await sb('/rest/v1/guide_jobs', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { guide_id: CM.g.id, kind: 'translate', langs } });
    const id = j && j[0] && j[0].id; if (!id) throw new Error('Could not start');
    const job = CM.trJob;
    for (let i = 0; i < 450; i++) {
      await new Promise(r => setTimeout(r, 4000));
      await ensureFresh();
      const r = await sb('/rest/v1/guide_jobs?select=status,message,result&id=eq.' + id), st = r && r[0];
      if (!st) continue;
      progSet(job, st);
      if (st.status === 'failed') return end('Did not work: ' + (st.message || 'try again later'));
      if (st.status === 'done') { const n = cmApplyTranslations(st.result || {}); if (n) cmQueue(); return end(n ? `${cmCount(n, 'text', 'texts')} translated. Preview, then publish.` : (st.message || 'Done.')); }
    }
    end('Still waiting. Check again in a while.');
  } catch (e) { end('Did not work: ' + niceError(e)); }
}
/* --- The other languages after a build (Yohann, 7 Dec 2026: the guide is built in the host's language, "then we are going
   to go and fix it and add the other languages"; 8 Dec 2026). The worker publishes the guide in the host's language, every
   other language showing the host's words, then its translate job (params.from 'build', worker/translate-after.mjs) fills
   them into the live guide and the draft. This editor may hold a copy loaded before that: it asks for the job (only for a
   guide built in the last 3 days), watches it every 10 s while it is queued or running, and once done fills its result into
   its own copies with the worker's rule (laFill), so a later save or Publish never takes the translations back. If its
   live copy changed by that, the editor had written the old one over the worker's (a Publish meanwhile): it writes the
   guide back once, saying nothing. While the job runs, one quiet line (Name and languages, the ready screen) and no second
   translation of its own. --- */
const LA = { id: '', st: '', langs: [], done: new Set(), timer: 0 };
const LA_DAYS = 3, LA_EVERY = 10000, LA_FIXED = new Set(['appName', 'houseName', 'brandSub']);   // the generator's own words, never translated (translate-after.mjs I18N_FIXED)
// The worker's fill rule (worker/translate-after.mjs fillContent; keep both the same): a text whose source words are a key of
// the map takes the translation in each language where it is missing, empty or still those source words; the source
// language, a real translation and a text the host changed are left alone. content.i18n: per language, key by key.
function laFill(c, map, src, langs) {
  if (!c || !map || typeof map !== 'object') return 0;
  const want = (langs || []).filter(l => l !== src && l in ED_LANGS), D = c.i18n, S = D && D[src]; let n = 0;
  // The same words: letters and digits (the build repairs punctuation after the generator, each copy by its own language's rules: translate-after.mjs sameWords).
  const W = x => String(x ?? '').normalize('NFC').toLowerCase().replace(/ŀ/g, 'l').replace(/[^\p{L}\p{N}]+/gu, ''), by = new Map();
  for (const [k, v] of Object.entries(map)) { const w = W(k); if (w && !by.has(w)) by.set(w, v); }
  const of = x => typeof x === 'string' && by.get(W(x));
  const put = (o, k, s, t) => { if (typeof t === 'string' && t.trim() && t !== o[k] && (o[k] == null || o[k] === '' || W(o[k]) === W(s))) { o[k] = t; n++; } };
  const walk = x => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (edIs18(x)) { const s = x[src], t = of(s); if (t) for (const l of want) put(x, l, s, t[l]); } else Object.values(x).forEach(walk); } };
  walk(c.files || {});
  if (S && typeof S === 'object') for (const [k, s] of Object.entries(S)) { const t = !LA_FIXED.has(k) && of(s); if (t) for (const l of want) if (D[l] && typeof D[l] === 'object') put(D[l], k, s, t[l]); }
  return n;
}
const laHas = (c, langs) => { const have = ((c || {}).site || {}).languages; return Array.isArray(have) ? (langs || []).filter(l => have.includes(l)) : (langs || []); };
const laBusy = () => CM.on && !!CM.g && LA.id === CM.g.id && (LA.st === 'queued' || LA.st === 'running');
const laLine = () => laBusy() && LA.langs.length ? `Adding your other languages: ${blList(LA.langs.map(blLang))}. A few minutes.` : '';
async function laLook() {
  clearTimeout(LA.timer);
  const g = CM.g, fin = Date.parse((GUIDE || {}).finished_at || '');
  if (!CM.on || CM.fd || !g || !fin || Date.now() - fin > LA_DAYS * 864e5) { if (LA.st) { LA.st = ''; laDraw(); } return; }
  if (LA.id !== g.id) Object.assign(LA, { id: g.id, st: '', langs: [], done: new Set() });
  let rows = null;
  try { await ensureFresh(); rows = await sb(`/rest/v1/guide_jobs?select=id,kind,status,langs,params,result,created_at&guide_id=eq.${g.id}&kind=eq.translate&params->>from=eq.build&created_at=gte.${encodeURIComponent(new Date(fin - 6e4).toISOString())}&order=created_at.desc&limit=5`); }
  catch (e) { rows = null; }
  if (!CM.on || !CM.g || LA.id !== CM.g.id) return;   // another house meanwhile: its own look
  if (!Array.isArray(rows)) { if (laBusy()) LA.timer = setTimeout(laLook, LA_EVERY); return; }   // not read: asked again only while watching
  rows = rows.filter(j => j && j.kind === 'translate' && (j.params || {}).from === 'build');
  const top = rows[0], was = LA.st, wait = top && Date.parse((top.params || {}).wait || '') > Date.now();
  LA.st = !top ? '' : top.status === 'queued' && wait ? 'wait' : top.status; LA.langs = top && Array.isArray(top.langs) ? top.langs : [];   // a retry told to wait hours is not "a few minutes"
  const fresh = rows.filter(j => j.status === 'done' && j.result && typeof j.result === 'object' && !LA.done.has(j.id)).reverse();
  fresh.forEach(j => LA.done.add(j.id));
  const n = fresh.length ? laApply(fresh) : 0;
  if (laBusy() || (!top && Date.now() - fin < 12e4)) LA.timer = setTimeout(laLook, LA_EVERY);   // just built: the worker queues its job a moment after the save
  if (LA.st !== was || n) laDraw(n > 0);
}
// The jobs' maps into both loaded copies, oldest first; the guide written back once when its live copy changed.
function laApply(jobs) {
  let a = 0, b = 0;
  for (const j of jobs) { const src = (j.params || {}).src || edLangs()[0], langs = j.langs || [];
    a += laFill(CM.g.content, j.result, src, laHas(CM.g.content, langs)); b += laFill(CM.live.content, j.result, src, laHas(CM.live.content, langs)); }
  if (b) laHeal();
  return a + b;
}
// The one write, taken in turn with the editor's saves (CM.saving) as heldWrite does: the live guide, and the draft as cmSave
// decides it (none when nothing differs). Not written: the next look (a reload) heals it, nothing said.
async function laHeal() {
  if (CM.fd) return;
  while (CM.saving) await CM.saving;
  CM.saving = (async () => {
    const dirty = !cmSame(cmW(), CM.live);
    try { await ensureFresh(); await sb('/rest/v1/guides?id=eq.' + CM.g.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { content: CM.live.content, draft: dirty ? { content: CM.g.content, theme: CM.g.theme, savedAt: new Date().toISOString() } : null } }); GUIDE.content = CM.live.content; }
    catch (e) { /* below: nothing said */ }
  })();
  try { await CM.saving; } finally { CM.saving = null; }
  if (CM.again) { CM.again = false; cmSave(); }
  if (typeof cmPhoneRefresh === 'function') cmPhoneRefresh();
}
// The ready screen (runtime.js readyHTML, #blang) and Name and languages: drawn where they show, never while the host types.
const laReadyHTML = () => { const s = laLine(); return s ? `<p class="hd-n">${esc(s)}</p>` : ''; };
function laDraw(filled = false) {
  const b = document.getElementById('blang'); if (b) b.innerHTML = laReadyHTML();
  if (!laBusy() && CM.trDone === 'Your other languages are being added.') CM.trDone = '';   // said while it ran (cmTranslate): no longer true
  if (!CM.on || !document.querySelector('.edz')) return;
  const a = document.activeElement, typing = a && a.closest && a.closest('.edz input, .edz textarea, .edz select');
  if (route() === 'guide' && !typing) render(); else cmMarks();
  if (filled && typeof cmPhoneRefresh === 'function') cmPhoneRefresh();
}

/* --- Typing, ticking, adding, removing --- */
function edEdit(t) {
  const c = edC(), p = edPath(t.dataset.p), val = t.value, kind = t.dataset.t;
  if (kind === 'i18n') {
    let o = edGet(c, p); if (!o || typeof o !== 'object') { o = {}; edSet(c, p, o); }
    const shown = edShown(o);
    for (const l of Object.keys(o)) if (l !== CM.lang && (o[l] === shown || o[l] === '')) o[l] = val;
    o[CM.lang] = val;
  } else if (kind === 'num') edSet(c, p, val === '' ? 0 : Number(val));
  else edSet(c, p, val);
  const own = t.dataset.p.match(/^files\/(?:restaurants|nightlife|todo)\/items\/\d+\/(phone|url|schedule|description)(\/|$)/); if (own) plMine(t.dataset.p, own[1]);   // typed by the host: theirs
  if (own && own[1] === 'description') { const f = t.closest('.f'); if (f) f.querySelectorAll('.pl-why').forEach(x => x.remove()); }   // its line from the site, touched: the mark and its hint go at once (plWhy)
  if (p[0] === 'private' && p[1] === 'wifi') cmWifiQr();
  if (p[1] === 'message') hgMark(t.dataset.p);
  if (p[p.length - 1] === 'c' && p[p.length - 3] === 'badges' && /^#[0-9a-f]{6}$/i.test(val)) { const n = parseInt(val.slice(1), 16), lum = (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; edGet(c, p.slice(0, -1)).ink = lum > 0.62; }
  cmQueue();
}
// The QR code is made when the guide is built. A new name or password drops it (the guide then draws one itself);
// typing the published ones back brings it back, so nothing shows as changed.
function cmWifiQr() {
  const w = (edC().private || {}).wifi, lw = ((CM.live.content.private || {}).wifi) || {};
  if (w) (w.networks || []).forEach((n, i) => { const l = (lw.networks || [])[i]; if (l && l.qr && l.ssid === n.ssid && lw.password === w.password) n.qr = l.qr; else delete n.qr; });
}
// The editor's own tokens live in one block at the end of the theme CSS (editor:start ... editor:end).
const edVarsOf = css => { const decl = {}; for (const m of edBlockOf(css).matchAll(/(--[a-z-]+)\s*:\s*([^;}]+)/g)) decl[m[1]] = m[2].trim(); return decl; };
function edWriteVars(th, vars) {
  const css = th.css || '', decl = { ...edVarsOf(css), ...vars };
  const block = `/* editor:start */\n:root{${Object.entries(decl).map(([k, x]) => `${k}:${x}`).join(';')}}\n/* editor:end */`;
  th.css = /\/\* editor:start \*\//.test(css) ? css.replace(/\/\* editor:start \*\/[\s\S]*?\/\* editor:end \*\//, block) : css + '\n' + block;
}
function edApplyDesign(kind, el) {
  const th = CM.g.theme = CM.g.theme || {}, site = edC().site = edC().site || {};
  // A colour fine-tuned: into the world itself ({ base, ...its own roles }), never a raw token, so the contrast rule applies to it
  if (kind === 'role') { const w = edWorldNow(); return edWorldApply({ ...(isWorldId(w) ? { base: w } : w), [el.dataset.role]: el.value.toUpperCase() }, th.worldFrom); }
  if ((kind === 'display' || kind === 'body') && !el.value) {   // the world's own font: no token, no extra font files
    const v = kind === 'display' ? '--display' : '--font';
    th.css = (th.css || '').replace(new RegExp(v + '\\s*:\\s*[^;}]+;?', 'g'), '');
    const keep = ['--display', '--font'].map(x => (edCssVar(th.css, x).match(/"([^"]+)"/) || [])[1]).filter(Boolean), fs = [];
    for (const nm of keep) { const f = ED_FONTS.find(x => x[1] === nm); if (f) for (const w of (f[2] || [400, 500, 600, 700])) fs.push(`${f[0]}/${w}.css`); }
    if (fs.length) { th.fonts = fs; site.theme = { ...(site.theme || {}), fonts: fs }; } else { delete th.fonts; if (site.theme) delete site.theme.fonts; }
    return cmQueue();
  }
  if (kind !== 'display' && kind !== 'body') return;
  const decl = edVarsOf(th.css || ''), f = ED_FONTS.find(x => x[0] === el.value), disp = kind === 'display';
  decl[disp ? '--display' : '--font'] = `"${f[1]}",${/serif|fraunces|cormorant|instrument/i.test(f[0]) && !/sans/i.test(f[0]) ? 'Georgia,serif' : 'system-ui,sans-serif'}`;
  const d = ED_FONTS.find(x => x[1] === ((decl['--display'] || '').match(/"([^"]+)"/) || [])[1]) || ED_FONTS[0], b = ED_FONTS.find(x => x[1] === ((decl['--font'] || '').match(/"([^"]+)"/) || [])[1]) || d;
  const fonts = []; for (const x of [d, b]) for (const w of (x[2] || [400, 500, 600, 700])) { const s = `${x[0]}/${w}.css`; if (!fonts.includes(s)) fonts.push(s); }
  th.fonts = fonts; site.theme = { ...(site.theme || {}), fonts };
  edWriteVars(th, decl);
  cmQueue();
}
const inEd = t => CM.on && t.closest && t.closest('.edz');
document.addEventListener('input', e => {
  const t = e.target; if (!inEd(t)) return;
  if (t.dataset.cslug !== undefined) return edSlugInput(t);   // a first draft's web address
  if (t.dataset.fdk) return fdKnownInput(t);   // a first draft: arrival, into the house guide and the answers
  if (t.dataset.fdplace) return fdPlaceInput(t);
  if (t.dataset.ol) return olEdit(t);
  if (t.dataset.sn) return snType(t);   // a section's name for guests: saved by Enter or leaving the field (snSave)
  if (t.dataset.cwiki) return plWiki(t);   // a place's page to read more: written only as a web address   // a guide's own line (olHTML)   // a first draft: the town or the region
  if (t.dataset.cprice) return plPrice(t);
  if (t.dataset.ckq !== undefined) return kFilter(t);   // a kind grid's search: filters in place, nothing saved, no redraw
  if (t.dataset.rubbin) { rubBinUse(t); edEdit(t); return rubBinWords(t); }   // a kind's bin named: the bin exists, the kind goes in it, and a bin typed with its article is kept in the guide's three ways
  if (t.dataset.cgtitle !== undefined && !t.value.trim()) { const g = edGet(edC(), edPath(t.dataset.p).slice(0, -1)); if (g) delete g.title; return cmQueue(); }   // a group's heading emptied: the guide's word comes back (Contacts, rule 12)
  if (t.dataset.i18nfill !== undefined && t.dataset.p) { const q = edPath(t.dataset.p), o = edGet(edC(), q); if (!o || typeof o !== 'object') edSet(edC(), q, L6('')); }   // a text the guide does not have yet: one for every language, as the typing fills them
  if (t.dataset.plopt !== undefined) { edEdit(t); return plOptGone(t); }   // a place's hours or price in words: emptied, the key goes
  if (t.dataset.p && /^site\/(name|shareDescription|description)$/.test(t.dataset.p)) { edEdit(t); return shCardSync(); }   // the shared link's card follows the typing
  if (t.dataset.p) return edEdit(t);
  if (t.dataset.cfilter !== undefined) { const q = t.value.toLowerCase().trim(); t.closest('.edz').querySelectorAll('details.cmi').forEach(d => { d.hidden = !!q && !d.querySelector('summary').textContent.toLowerCase().includes(q); }); }
});
document.addEventListener('change', e => {
  const t = e.target; if (!CM.on || !t.dataset) return;
  if (t.dataset.cmlang !== undefined) { CM.lang = t.value; return render(); }
  if (!inEd(t)) return;
  // A first draft: the builder's own handlers wrote the answers (runtime.js, start.js); the draft follows once they are done.
  if (CM.fd && t.dataset.howtip !== undefined) { const id = t.dataset.howtip, on = t.checked; return setTimeout(() => fdTipSync(id, on)); }
  if (CM.fd && (t.dataset.radio === 'radius' || t.dataset.multi === 'interests' || t.dataset.multi === 'guests')) return setTimeout(fdAreaApply);
  if (t.dataset.sn) return snSave(t, false);   // a section's name for guests, the field left (snHTML)
  if (t.dataset.lmove) { if (t.value !== '') hgMoveLine(t.dataset.lmove, t.value); return; }   // a house guide line moved to another part
  if (t.dataset.cseas) return plSeasonSet(t);
  if (t.dataset.cweek) { const r = edGet(edC(), edPath(t.dataset.cweek)); if (!r) return; if (+t.value) r.week_of_month = +t.value; else delete r.week_of_month; return cmQueue(); }   // a market's "Which weeks"
  if (t.dataset.p && /^files\/(restaurants|nightlife|todo)\/items\/\d+\/name$/.test(t.dataset.p) && cmNameDup(t)) return;   // the same place twice: refused (cmDupOf)
  if (t.dataset.unname) return cmUnname(t);   // a place waiting for a name, named
  if (t.dataset.pfweb) {   // nothing found, and the host knows its website: it is theirs, and read for the hours
    const v = t.value.trim(), u = pfUrl(v), it = edGet(edC(), edPath(t.dataset.pfweb)); if (!v || !it) return;
    if (!u) return toast('That does not look like a web address.');
    it.url = u; cmQueue(); return pfStart(t.dataset.pfweb, u);
  }
  if (t.dataset.gm) {   // a pasted Google Maps link: the pin moves when it holds a position, and the link becomes the place's map button
    const ip = edPath(t.dataset.gm), it = edGet(edC(), ip), pos = edParseMaps(t.value), url = t.value.trim();
    if (pos) { it.lat = pos.lat; it.lng = pos.lng; delete it.nomap; edUpdateKm(ip); }
    if (/^https?:\/\//.test(url)) it['map' in it && !('gmaps' in it) ? 'map' : 'gmaps'] = url;
    if (pos || /^https?:\/\//.test(url)) { cmQueue(); render(); if (!pos) toast('Link saved. To move the pin, paste the long link from the browser bar.'); }
  }
  else if (t.dataset.cmod) { const s = edC().site = edC().site || {}; s.modules = { ...(s.modules || {}), [t.dataset.cmod]: !!t.checked }; cmQueue(); render(); }
  else if (t.name === 'world' && t.closest('#cm_worlds')) edWorldPick(t.value);
  else if (t.dataset.design) edApplyDesign(t.dataset.design, t);
  else if (t.dataset.phadd !== undefined || t.dataset.phset !== undefined) edPhotoInput(t);
  else if (t.dataset.clang) { const s = edC().site = edC().site || {}; s.languages = [...(s.languages || ['en'])]; const l = t.dataset.clang, i = s.languages.indexOf(l); if (t.checked && i < 0) s.languages.push(l); else if (!t.checked && i > 0) s.languages.splice(i, 1); if (CM.fd) { A.languages = [...s.languages]; delete A._langAuto; queueSave(); } cmQueue(); render(); }   // a first draft: the answers the build reads say the same
});
addEventListener('porta-lang', () => { if (CM.on) render(); });   // kinds, marks, days and months are written in the maker's language
document.addEventListener('toggle', e => { const d = e.target; if (CM.on && d.matches && d.matches('details.cmi,details.cm-more[data-open]')) d.open ? CM.open.add(d.dataset.open) : CM.open.delete(d.dataset.open); }, true);
document.addEventListener('keydown', e => { if (CM.on && e.key === 'Enter' && e.target && /^c_stopq_(train|bus)$/.test(e.target.id)) { e.preventDefault(); cmStopAdd(document.querySelector(`[data-stopadd="${e.target.id.slice(8)}"]`)); }
  if (CM.on && e.key === 'Enter' && e.target && e.target.dataset && e.target.dataset.pfweb) { e.preventDefault(); e.target.blur(); }
  if (CM.on && e.target && e.target.dataset && e.target.dataset.sn && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); if (e.key === 'Enter') return snSave(e.target, true); const id = e.target.dataset.sn; CM.snOpen = null; render(); const b = document.querySelector(`[data-snopen="${CSS.escape(id)}"]`); if (b) b.focus(); } });   // a section's name: Enter saves, Escape closes unsaved   // the pasted website: Enter reads it
document.addEventListener('click', e => {
  if (!CM.on) return;
  const t = e.target.closest && e.target.closest('button,a[data-cpreview]'); if (!t) return;
  const d = t.dataset, arr = p => { let a = edGet(edC(), edPath(p)); if (!Array.isArray(a)) { edSet(edC(), edPath(p), []); a = edGet(edC(), edPath(p)); } return a; };
  // In Home page a card's fields sit in its tile's panel beside the guide being arranged: the step is drawn again around it
  // (board.js hbStepAgain), the guide not loaded again and the page not moved.
  const done = () => { cmQueue(); if (route() === 'tiles' && typeof hbStepAgain === 'function') hbStepAgain(); else render(); };
  if (d.cpreview !== undefined) return cmPreview(e, t);
  if (d.logodel !== undefined) return edLogoRemove();
  if (d.share) { shPick(d.share); return done(); }   // the picture a shared link shows (shHTML)
  if (d.cpublish !== undefined) return cmPublish(t);
  if (d.cunpublish !== undefined) return cmUnpublish(t);
  if (d.cdiscard !== undefined) return cmDiscard(t);
  if (d.cfinish !== undefined) return cmFinish(t);
  if (!t.closest('.edz')) return;
  if (d.fdrev) return fdReviewsSet(!secOn('reviews'));   // a first draft: ratings and reviews on or off
  if (d.cslugopt) { ED_SLUG.typed = d.cslugopt; const i = document.getElementById('c_slug'); if (i) i.value = d.cslugopt; edSlugDraw(); return edSlugTry(); }   // a free address offered
  // A place's fact changed by hand (its kind, the hours or Open 24 hours, Book ahead) is the host's: no source said for it.
  { const own = d.ckind ? [d.ckind, 'kind'] : d.cflag && d.f === 'book' ? [d.cflag, 'book'] : d.cseason && /\/season$/.test(d.cseason) ? [d.cseason, 'season'] : d.callyear ? [d.callyear, 'season'] : d.calways || d.daytog || d.cseason || d.addsch ? [d.calways || d.daytog || d.cseason || d.addsch, 'schedule']
      : d.cdel && /\/schedule\/\d+$/.test(d.cdel) ? [d.cdel, 'schedule'] : null; if (own) plMine(...own); }
  if (d.clookgo) { const q = d.clookgo; CM.open.add(q); render();   // its card, open, at the top of the screen
    const c = document.querySelector(`details.cmi[data-open="${CSS.escape(q)}"]`); if (c) c.scrollIntoView({ block: 'start' }); return; }
  if (d.cwhygo) { const q = d.cwhygo; CM.open.add(q); render();   // the first place with no line (whyList): its card open, its comment in view
    const x = document.getElementById(cmId(q + '/description')); if (x) { x.focus({ preventScroll: true }); x.scrollIntoView({ block: 'center' }); } return; }
  if (d.clookok) { const it = edGet(edC(), edPath(d.clookok)); if (it && it.look) it.look = { ...it.look, ok: new Date().toISOString().slice(0, 10) }; return done(); }   // "It is still open": the day, as the check writes its own (UTC)
  if (d.pflook) return pfStart(d.pflook);
  if (d.pfagain) { const it = edGet(edC(), edPath(d.pfagain)), j = it && CM.pf[it.id]; return pfStart(d.pfagain, (j && j.website) || ''); }
  if (d.cover) { edSet(edC(), ['files', 'house', 'cover'], d.cover); edCoverMade(d.cover === 'photo' ? ((edC().files || {}).house || {}).photo : ''); return done(); }
  if (d.edcoverdel) return edCoverDel(d.edcoverdel);
  if (d.coverpic) { edCoverRemember(); shFollow(((edC().files || {}).house || {}).photo, d.coverpic); edSet(edC(), ['files', 'house', 'photo'], d.coverpic); edSet(edC(), ['files', 'house', 'cover'], 'photo'); edCoverMade(d.coverpic); done(); return edWorldFollow('cover'); }
  if (d.art) {
    const src = edImg(((edC().files || {}).house || {}).photo || '');
    if (d.art === 'words') { CM.artWords = CM.artWords || ''; render(); setTimeout(() => { const x = document.getElementById('c_artw'); if (x) x.focus(); }, 0); return; }
    if (d.art === 'draw') { const w = (document.getElementById('c_artw') || {}).value || ''; CM.artWords = w; return w.trim() ? artStart(src, w.trim()) : toast('Say how it should look first.'); }
    return artStart(src, d.art === 'again' ? CM.artLast : null);
  }
  if (d.artuse !== undefined && CM.artRes) { edCoverRemember(); edArtKeep(CM.artRes); shFollow(((edC().files || {}).house || {}).photo, CM.artRes.path); edSet(edC(), ['files', 'house', 'photo'], CM.artRes.path); edSet(edC(), ['files', 'house', 'cover'], 'photo'); edCoverMade(CM.artRes.path); CM.artRes = null; toast('Your new cover is set. Preview to see it.'); done(); return edWorldFollow('cover'); }
  if (d.daytog && /^files\/garbage\/fractions\/\d+$/.test(d.daytog)) CM.rubHouse.add(d.daytog);   // a kind's days: it stays collected at the house, even with none ticked
  if (d.daytog) { const o = edGet(edC(), edPath(d.daytog)); if (o) { const s = new Set(o.days || []); s.has(d.d) ? s.delete(d.d) : s.add(d.d); o.days = ED_DAYS.map(x => x[0]).filter(x => s.has(x)); done(); } return; }
  if (d.cflag) { const it = edGet(edC(), edPath(d.cflag)); if (it) { const s = new Set(it.flags || []); s.has(d.f) ? s.delete(d.f) : s.add(d.f); it.flags = [...s]; done(); } return; }
  // A place (cPlace): favourite, the form behind Change, its kind, marks, set menus, open 24 hours, part of the year.
  if (d.cfav) { const it = edGet(edC(), edPath(d.cfav)); if (it) { if (it.topPick) delete it.topPick; else it.topPick = true; done(); } return; }
  if (d.cchg) { CM.chg.has(d.cchg) ? CM.chg.delete(d.cchg) : CM.chg.add(d.cchg); return render(); }
  if (d.ckinds) { const p = d.ckinds, open = !CM.kpick.has(p); if (open) CM.kpick.add(p); else kClose(p); render();
    // On a desktop the search has the focus at once; on a touch screen it would raise the keyboard over the tiles.
    if (open && matchMedia('(pointer:fine)').matches) setTimeout(() => { const q = document.getElementById(cmId(p + '/kq')); if (q) q.focus({ preventScroll: true }); }, 0);
    return; }
  if (d.ckind) { kPick(d.ckind)(d.ckind, d.k); return done(); }   // a place's, a market's or an event's kind
  // An event's marks (evMarks): kids on writes kidsfun, off takes kidsfun and the older kids away; the kind kids alone: nothing to take away.
  if (d.cevtag) { const it = edGet(edC(), edPath(d.cevtag)); if (it) { const tg = [...(it.tags || [])];
    if (d.m === 'kidsfun') { if (evKidsTag(it)) it.tags = tg.filter(x => x !== 'kidsfun' && x !== 'kids'); else if (it.type !== 'kids') it.tags = [...tg, 'kidsfun']; else return; }
    else { const j = tg.indexOf(d.m); j >= 0 ? tg.splice(j, 1) : tg.push(d.m); it.tags = tg; }
    done(); } return; }
  if (d.ctag) { const it = edGet(edC(), edPath(d.ctag)); if (it) { const tg = [...(it.tags || [])], j = tg.indexOf(d.m); j >= 0 ? tg.splice(j, 1) : tg.push(d.m); it.tags = tg; if (d.m === 'kidsfun') CM.kidsHand.add(d.ctag); done(); } return; }
  if (d.csmadd) { const it = edGet(edC(), edPath(d.csmadd)); if (it) { (it.setMenus = it.setMenus || []).push({ kind: 'menuDia', price: '' }); done(); const x = document.getElementById(cmId(`${d.csmadd}/setMenus/${it.setMenus.length - 1}/price`)); if (x) x.focus(); } return; }
  if (d.csmdel) { const q = edPath(d.csmdel), it = edGet(edC(), q.slice(0, -2)); if (it && Array.isArray(it.setMenus)) { it.setMenus.splice(q[q.length - 1], 1); if (!it.setMenus.length) delete it.setMenus; done(); } return; }
  if (d.calways) { const it = edGet(edC(), edPath(d.calways)); if (it) { if (it.always) delete it.always; else it.always = true; done(); } return; }   // the hours stay, only hidden
  // A place's own season (no rows of hours): on, June to September as on a row; off, it goes.
  // Off: its own season goes, and if its kind would still assume one, the place is open all year (the tag allyear). On: that
  // assumption back, else June to September as on a row.
  if (d.cseason && /\/season$/.test(d.cseason)) { const it = edGet(edC(), edPath(d.cseason).slice(0, -1)); if (it) {
    if (plSeasonOf(it)) { delete it.season; if (plSeasonOf(it)) plAllYear(it, true); }
    else { plAllYear(it, false); if (!plSeasonOf(it)) it.season = { from: '06-01', to: '09-30' }; }
    done(); } return; }
  if (d.callyear) { const it = edGet(edC(), edPath(d.callyear)); if (it) { delete it.season; plAllYear(it, true); done(); } return; }
  if (d.cseason) { const r = edGet(edC(), edPath(d.cseason)); if (r) { if (r.from || r.to) { delete r.from; delete r.to; } else { r.from = '06-01'; r.to = '09-30'; } done(); } return; }
  if (d.addsch) { const a = arr(d.addsch), it = edGet(edC(), edPath(d.addsch).slice(0, -1)), ss = !a.length && plOwnSeason(it);
    a.push({ days: [], open: '09:00', close: '14:00', ...(ss ? { from: ss.from, to: ss.to } : {}) });   // the first row takes the place's season
    if (ss) { delete it.season; plMine(d.addsch, 'season'); }
    return done(); }
  if (d.adddate) { arr(d.adddate).push({ start: '', end: '', status: 'expected' }); return done(); }
  if (d.translate !== undefined) return cmTranslate();
  if (d.cardmove) { e.preventDefault();   // the arrows sit in the card's title: they must not open it
    const p = edPath(d.cardmove), i = p[p.length - 1], a = edGet(edC(), p.slice(0, -1)), j = i + Number(d.dir); if (!Array.isArray(a) || j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]]; const there = d.cardmove.replace(/\d+$/, j), was = CM.open.has(d.cardmove), other = CM.open.has(there);
    was ? CM.open.add(there) : CM.open.delete(there); other ? CM.open.add(d.cardmove) : CM.open.delete(d.cardmove); return done(); }
  if (d.phmove) { const p = edPath(d.phmove), i = p[p.length - 1], a = edGet(edC(), p.slice(0, -1)), j = i + Number(d.dir); if (Array.isArray(a) && j >= 0 && j < a.length) { [a[i], a[j]] = [a[j], a[i]]; done(); } return; }
  if (d.addtile) { edAddTile(d.addtile); return done(); }
  if (d.cpin) { cmPin(d.cpin); return done(); }
  if (d.qfirst) { qfFirst(d.qfirst, d.sec); return done(); }   // a card shown first in a list (qfOwnFields)
  if (d.hpadd) { CM.hpOpen = true; render(); const x = document.getElementById('l_hp'); if (x) x.focus(); return; }   // the house's point: its map (hpHTML)
  if (d.hpback) return hpBack();
  if (d.snopen) { CM.snOpen = d.snopen; render(); const x = document.getElementById('c_sn_' + d.snopen); if (x) { x.focus(); x.select(); } return; }   // a section's name for guests: its field (snHTML)
  if (d.snusual) { const id = d.snusual; snSet(snKeys(cmSecRow(edC(), id)), ''); CM.snOpen = null; render(); const b = document.querySelector(`[data-snopen="${CSS.escape(id)}"]`); if (b) b.focus(); return; }
  if (d.oladd) { CM.olOpen.add(d.oladd); render(); const x = document.getElementById('c_ol_' + d.oladd); if (x) x.focus(); return; }   // a guide's own line: its field, ready to type (olHTML)
  if (d.pladd) { CM.plOpen.add(`${d.pladd}/${d.k}`); render(); const x = document.getElementById(cmId(`${d.pladd}/${d.k}`)); if (x) x.focus(); return; }   // a place's optional field (plForm, PL_MORE)
  if (d.qfadd) { const it = edGet(edC(), edPath(d.qfadd)), m = QF_MORE.find(x => x[0] === d.k); if (it && m && !(d.k in it)) { it[d.k] = m[2](); done(); const x = document.getElementById(cmId(d.qfadd + '/' + (d.k === 'alt' ? 'alt/0/name' : d.k))); if (x) x.focus(); } return; }   // an optional field of a card (qfOwnFields)
  if (d.evreach !== undefined) { if ((evAuto().reach === 'city') !== (d.evreach === 'city')) cmEvAutoSet({ reach: d.evreach === 'city' ? 'city' : 'car' }); return; }
  if (d.evauto !== undefined) { const on = !evAuto().on; cmEvAutoSet({ on, skip: evAuto().skip || [], want: evAuto().want || [] }).then(() => { if (on && !evAuto().last) cmEvRun(); }); return; }
  if (d.evadd) return cmEvTopic(d.evadd);
  if (d.evdel) { const k = d.evdel, cur = [...(evAuto()[k] || [])]; cur.splice(+d.i, 1); return cmEvAutoSet({ [k]: cur }); }
  if (d.evrun !== undefined) return cmEvBusy() ? undefined : evAuto().on ? cmEvRun() : cmFindStart(EV_PATH);
  if (d.tradd) { cmTrAdd(d.tradd); return done(); }
  if (d.stopadd !== undefined) return cmStopAdd(t);
  if (d.tri !== undefined) return trsPick(+d.tri);
  if (d.trnear !== undefined) return trsPick(+d.trnear, TRS.near || []);
  if (d.txnear !== undefined) return txsPick(+d.txnear);
  if (d.trold !== undefined) { CM.trOld = !CM.trOld; render(); if (CM.trOld) { const q = document.getElementById('c_stopq_train'); if (q) q.focus(); } return; }
  if (d.trlines) return cmLines(d.trlines);
  if (d.trtile !== undefined) { cmTrTile(); return done(); }
  if (d.axapp !== undefined) { axsToggle(d.axapp); return done(); }
  if (d.dlapp !== undefined) { dlsToggle(d.dlapp); return done(); }
  if (d.spnear !== undefined) return spsPick(SPS.near[+d.spnear]);
  if (d.spi !== undefined) return spsPick(SPS.list[+d.spi]);
  if (d.spold !== undefined) { CM.spOld = !CM.spOld; render(); if (CM.spOld) { const q = document.getElementById('c_stopq_bus'); if (q) q.focus(); } return; }
  if (d.cbool) { const q = edPath(d.cbool), o = edGet(edC(), q.slice(0, -1)); if (o) { o[q[q.length - 1]] = !o[q[q.length - 1]]; done(); } return; }
  if (d.addalt) { arr(d.addalt).push({ name: L6(''), phone: '' }); return done(); }
  if (d.addbadge) { arr(d.addbadge).push({ t: '', c: '#1D4FA0' }); return done(); }
  if (d.addto) { arr(d.addto).push({ dest: L6(''), time: '', note: L6('') }); return done(); }
  if (d.cfind) return cmFindStart(d.cfind);
  if (d.cfadd) return cmFindAccept(t, t.closest('[data-fpath]').dataset.fpath, d.cfadd);
  if (d.cfskip) { const f = CM.find[FIND_OF[t.closest('[data-fpath]').dataset.fpath][0]]; findMark(f.id, [d.cfskip]); return cmFindRefresh(); }
  if (d.cfstop !== undefined) { const path = t.closest('[data-fpath]').dataset.fpath, kind = FIND_OF[path][0]; findMark(CM.find[kind].id, cmFindItems(kind, path).map(x => x.id)); return cmFindRefresh(); }
  if (d.rubmode) { cmRubEnsure(d.rubmode); return done(); }
  if (d.addcont !== undefined) { const g = edF().garbage; if (g) { (g.containers = g.containers || []).push({ where: Object.fromEntries(edLangs().map(l => [l, ''])), takes: [] }); CM.open.add('files/garbage/containers/' + (g.containers.length - 1)); done(); } return; }
  if (d.ctake !== undefined) { const ct = ((edF().garbage || {}).containers || [])[+d.ctake]; if (ct) { const s = ct.takes || []; ct.takes = s.includes(d.id) ? s.filter(x => x !== d.id) : [...s, d.id]; done(); } return; }
  if (d.rubaddopen !== undefined) { CM.rubAdd = !CM.rubAdd; render(); if (CM.rubAdd) setTimeout(() => { const x = document.querySelector('#rbAdd .rb-k'); if (x) x.focus(); }, 0); return; }
  if (d.rubadd !== undefined) return rubAddKind(d.rubadd);
  if (d.rubhow) { rubHowSet(d.rubhow, d.how); return done(); }
  if (d.rubevery) { const f = edGet(edC(), edPath(d.rubevery)); if (f) { f.days = (f.days || []).length === 7 ? [] : ED_DAYS.map(x => x[0]); CM.rubHouse.add(d.rubevery); done(); } return; }
  if (d.rubcol) { const f = edGet(edC(), edPath(d.rubcol)); if (f) { if (f.color === d.c) delete f.color; else f.color = d.c; done(); } return; }
  if (d.rubsame) { const f = edGet(edC(), edPath(d.rubsame)); if (f) { f.bin = d.bin; done(); } return; }
  if (d.rubown) { const f = edGet(edC(), edPath(d.rubown)); if (f) { f.bin = ''; done(); setTimeout(() => { const x = document.querySelector(`[data-rubbin="${d.rubown}"]`); if (x) x.focus(); }, 0); } return; }
  if (d.rubplace !== undefined) { const g = edF().garbage; if (g) { const a = g.items = g.items || []; a.push(rubNewPlace(g)); CM.open.add('files/garbage/items/' + (a.length - 1)); done(); } return; }
  if (d.rubpk !== undefined) { const g = edF().garbage, it = g && (g.items || [])[+d.rubpk]; if (it) { const f = (g.fractions || []).find(x => x.id === d.id);
    if (f && !(g.items || []).some(x => x !== it && x.id === f.id)) { it.id = f.id; it.type = cmClone(f.name); } else if (!f) { if ((g.fractions || []).some(x => x.id === it.id)) it.id = rubNewPlace(g).id; delete it.type; } done(); } return; }
  if (d.amput) { cmAmPut(d.amput); return done(); }
  if (d.cmcontacts) { cmContactsEnsure(); return done(); }   // Contacts with nothing in it: 112 and the page live
  if (d.eatdeck) { const k = pdIs(d.eatdeck) ? d.eatdeck : 'eat'; pdOf(k).open = true; render(); const x = document.getElementById(k + 'Deck'); if (x) x.focus({ preventScroll: true }); return; }   // restaurants or bars to swipe: the deck opens, Google asked now (pdDeckHTML)
  if (d.addit) { if (planRoom(d.addit) === 0) return; if (d.addit === 'files/nightlife/items') cmNightEnsure(); if (d.addit === 'files/restaurants/items' && !cmSecRow(edC(), 'restaurants')) cmEatOn(); const a = arr(d.addit); a.push(edNewItem(a, d.addit)); CM.open.add(d.addit + '/' + (a.length - 1)); return done(); }
  if (d.hgaddopen !== undefined) { CM.hgAdd = !CM.hgAdd; render(); if (CM.hgAdd) setTimeout(() => { const x = document.querySelector('#hgAdd .hg-k'); if (x) x.focus(); }, 0); return; }
  if (d.hgadd !== undefined) return hgAddPart(d.hgadd);
  if (d.hraddopen !== undefined) { CM.hrAdd = !CM.hrAdd; render(); if (CM.hrAdd) setTimeout(() => { const x = document.querySelector('#hrAdd .hr-k'); if (x) x.focus(); }, 0); return; }   // the house page: "+ Add a room"
  if (d.hradd !== undefined) return hrAddRoom(d.hradd);
  if (d.cgaddopen !== undefined) { CM.cgAdd = !CM.cgAdd; render(); if (CM.cgAdd) setTimeout(() => { const x = document.querySelector('#cgAdd .cg-k'); if (x) x.focus(); }, 0); return; }   // Contacts: "+ Add a group"
  if (d.cgadd !== undefined) return cgAdd(d.cgadd);
  if (d.cgmove) { cgMove(+d.cgmove, Number(d.dir)); return done(); }
  if (d.hglink) { hgLinkToggle(d.hglink, d.sec); return done(); }
  if (d.icopick) { const q = edPath(d.icopick); if (/^files\/house-page\/highlights\/\d+\/icon$/.test(d.icopick) && edGet(edC(), q) === d.v) delete edGet(edC(), q.slice(0, -1)).icon; else edSet(edC(), q, d.v); return done(); }   // an icon picked (cIconPick); a fact's, picked again, goes   // an icon picked (cIconPick)
  if (d.tonepick) { edSet(edC(), edPath(d.tonepick), d.v); return done(); }   // a colour picked (cTonePick)
  if (d.addnet !== undefined) { const pr = edC().private = edC().private || {}, w = pr.wifi = pr.wifi || { password: '', networks: [] }, blank = () => ({ ssid: '', label: Object.fromEntries(edLangs().map(l => [l, ''])) });   // the first network's fields show before anything is typed: it gets its place, then the new one
    w.networks = w.networks || []; if (!w.networks.length) w.networks.push(blank()); w.networks.push(blank()); return done(); }
  if (d.add) { const o = {}; for (const l of edLangs()) o[l] = ''; arr(d.add).push(o); done(); setTimeout(() => { const x = document.getElementById(cmId(d.add + '/' + (arr(d.add).length - 1))); if (x) x.focus(); }, 0); return; }
  if (d.cdel) {
    if (/^files\/emergency\/groups\/\d+$/.test(d.cdel) && !cgCanDelete(((edF().emergency || {}).groups) || [], +d.cdel.split('/').pop())) return;   // never the last group with contacts (rule 10)
    if (!d.now && d.sure !== '1') { const was = t.textContent; d.sure = '1'; t.textContent = d.say || 'Sure? Tap again'; setTimeout(() => { if (t.isConnected) { delete t.dataset.sure; t.textContent = was; } }, 4000); return; }   // say: the confirmation's own words (a group goes with its contacts)
    const p = edPath(d.cdel), a = edGet(edC(), p.slice(0, -1));
    if (/^files\/emergency\/groups\/\d+$/.test(d.cdel) && Array.isArray(a)) { const gi = p[p.length - 1]; a.splice(gi, 1); CM.open = new Set([...CM.open].filter(x => x !== d.cdel && !x.startsWith(d.cdel + '/'))); cgShiftOpen(gi + 1, -1); return done(); }   // a group with its contacts; the open cards after it follow
    if (/^files\/garbage\/fractions\/\d+$/.test(d.cdel)) { rubKindGone(edGet(edC(), p)); CM.rubHouse.clear(); }   // a kind deleted: no container takes it, its place is a place of its own
    const ev = d.cdel.startsWith('files/events/items/') && p.length === 4 && a && a[p[3]];
    if (ev && ev.auto) cmEvAutoSet({ removed: [...(evAuto().removed || []), { name: (ev.name || {}).en || edShown(ev.name), at: new Date().toISOString().slice(0, 10) }] });
    // A place's last row of hours removed: its season comes back to the place when every row removed carried the same one.
    const pl = /^files\/(?:restaurants|nightlife|todo)\/items\/\d+\/schedule\/\d+$/.test(d.cdel) && edGet(edC(), p.slice(0, -2));
    if (pl && Array.isArray(a) && a[p[p.length - 1]]) { const key = pl.id || d.cdel, gone = [...(PL_GONE.get(key) || []), a[p[p.length - 1]]];
      if (a.length > 1) PL_GONE.set(key, gone); else { PL_GONE.delete(key); plSeasonBack(pl, gone, 0); } }
    const fdGone = CM.fd && /^files\/todo\/items\/\d+$/.test(d.cdel) && Array.isArray(a) && a[p[p.length - 1]];   // a first draft: a kept card is turned down in the answers too
    if (fdGone) fdDeckForget(fdGone);
    if (Array.isArray(a)) { a.splice(p[p.length - 1], 1); for (const S of [CM.open, CM.chg, CM.kpick]) for (const k of [...S]) if (k.startsWith(d.cdel)) S.delete(k); for (const k of [...CM.kq.keys()]) if (k.startsWith(d.cdel)) CM.kq.delete(k); if (p[0] === 'private') cmWifiQr(); done(); }
  }
});

/* --- Start: a guide that exists opens here instead of the questions --- */
const CM_OPENED_ON = decodeURIComponent(location.hash.slice(1));
const CM_OPENED_STEP = new URLSearchParams(location.search).get('step') || '';   // kept here: cmInit rewrites the address to #<step> before readyLanding looks (8 Dec 2026)
// A first draft (account.js fdStart, every new house since 8 Dec 2026): a row still status draft whose content the worker's first-draft
// job wrote, marked in its answers (_fd). It opens here too, CM.fd: nothing in it is published or can be yet (cmFinishHTML).
const cmFirstDraft = g => !!g && g.status === 'draft' && !!(A._house === g.id ? A._fd : (g.answers || {})._fd);
function cmInit() {
  const g = GUIDE, fd = cmFirstDraft(g);
  if (!g || !g.content || !g.content.site || !(fd || g.origin === 'imported' || ['ready', 'approved', 'published'].includes(g.status))) return;
  CM.fd = fd;
  const d = g.draft && g.draft.content ? g.draft : null;
  CM.live = { content: g.content, theme: g.theme || {} };
  CM.g = { id: g.id, slug: g.slug, status: g.status, origin: g.origin, content: cmClone(d ? d.content : g.content), theme: cmClone(d ? d.theme || {} : g.theme || {}) };
  CM.lang = [A.sourceLang, 'en'].find(l => l && edLangs().includes(l)) || edLangs()[0];   // the language the guide was written in (answers.sourceLang), else English as before
  qfSeenAll();   // each listed place as it is now: a card on Home follows its place once the host changes it (qfSync)
  CM.on = true;
  if (!fd && A._fd && A._house === g.id) { delete A._fd; queueSave(); }   // a first draft finished: built, a guide like any other (nothing pushed: acctPush)
  const step = new URLSearchParams(location.search).get('step') || CM_OPENED_ON;   // the page's first draw is the builder's, which may send an address it does not know elsewhere
  if (step && cmIsPage(step)) history.replaceState(null, '', location.pathname + '#' + step);
  cmHeld();   // markets the build held back: asked and added by themselves, the editor never waits for them
  setTimeout(laLook);   // the build's other languages (laLook): after the first paint, never waited for
  if (fd && A._researchJob) setTimeout(areaWatch);   // a first draft: the research's cards for the Attractions deck (fdDeckHTML)
}
(function () {
  const st = document.createElement('style');
  st.textContent = `.edz{display:flex;flex-direction:column;gap:18px;min-width:0}
.edz .lab{font-weight:700;font-size:15px}
.cm-h{font-size:22px;margin-top:8px}
.cm-list{display:flex;flex-direction:column;gap:8px}
.cmi{background:var(--sunk);border-radius:var(--r-s);border:1.5px solid var(--line)}
.cmi[open]{background:var(--surface);border-color:var(--ink)}
.cmi>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;min-height:54px}
.cmi>summary::-webkit-details-marker{display:none}
.cmi>summary span{display:flex;flex-direction:column;min-width:0}
.cmi>summary b{overflow-wrap:break-word}
.cmi>summary small{color:var(--muted);font-size:13px}
.cmi>summary .rb-dot{flex:none;width:16px;height:16px;border-radius:50%;background:var(--sw);border:1.5px solid rgba(0,0,0,.18);margin-right:-2px}
.cmi>summary .rb-dot.in{border:2px dashed var(--muted)}
.cmi>summary .rb-dot+span{flex:1}
.rb-cols{display:flex;flex-wrap:wrap;gap:10px}
.rb-col{width:40px;height:40px;border-radius:50%;background:var(--sw);border:1.5px solid rgba(0,0,0,.18);cursor:pointer;padding:0}
.rb-col[aria-pressed="true"]{box-shadow:0 0 0 3px var(--surface),0 0 0 5px var(--ink)}
.rb-col:focus-visible{outline:3px solid var(--sky);outline-offset:4px}
.rb-add{display:flex;flex-direction:column;gap:8px;margin-top:-6px}
.rb-ready{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px}
.rb-k{display:flex;flex-direction:column;gap:3px;text-align:left;padding:10px 12px;min-height:48px;border:1.5px solid var(--line);border-radius:var(--r-s);background:var(--surface);color:var(--ink);font:inherit;cursor:pointer;min-width:0}
.rb-k b{font-size:15px;overflow-wrap:break-word}
.rb-k small{color:var(--muted);font-size:13px;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.rb-k:hover,.rb-k:focus-visible{border-color:var(--ink)}
.rb-k.rb-own{border-style:dashed}
.cg{display:flex;flex-direction:column;gap:10px;padding-top:16px;border-top:1.5px solid var(--line)}
.cg-top{display:flex;align-items:flex-end;gap:10px}
.cg-top>.f{flex:1;min-width:0}
.cg-top input{font-size:19px;font-weight:700}
.cg-act{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}
.hg-ready{grid-template-columns:repeat(auto-fill,minmax(190px,1fr))}
.rb-k.hg-k{flex-direction:row;align-items:center;gap:10px}
.hg-k>span:not(.hg-dot){display:flex;flex-direction:column;gap:2px;min-width:0}
.hg-dot,.cmi>summary .hg-dot{flex:none;width:32px;height:32px;border-radius:8px;background:var(--cc);color:var(--ci,#fff);display:grid;place-items:center}
.hg-dot svg{width:19px;height:19px;stroke-width:2.2}
.hg-dot.hp-none,.cmi>summary .hg-dot.hp-none{background:none;border:1.5px dashed var(--line)}   /* a house page fact with no icon: its words alone */
.cmi>summary .hg-dot+span{flex:1}
.cm-icons{display:flex;flex-wrap:wrap;gap:8px}
.qf-more{display:flex;flex-wrap:wrap;gap:8px}   /* a card's optional fields not there yet (qfOwnFields) */
.cm-ico{width:44px;height:44px;border-radius:10px;border:0;background:var(--cc);color:var(--ci,#fff);display:grid;place-items:center;cursor:pointer;padding:0}
.cm-ico svg{width:22px;height:22px;stroke-width:2.2}
.cm-ico[aria-pressed="true"]{box-shadow:0 0 0 3px var(--surface),0 0 0 5px var(--ink)}
.cm-ico:focus-visible{outline:3px solid var(--sky);outline-offset:4px}
.cm-ltools{display:flex;flex-direction:column;gap:6px}
.cm-line:has(.cm-ltools) textarea{min-height:86px}
.cm-mv{position:relative;width:40px;height:40px;border-radius:50%;border:1.5px solid var(--line);background:var(--surface);color:var(--ink);display:grid;place-items:center;cursor:pointer}
.cm-mv svg{width:18px;height:18px}
.cm-mv select{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;font-size:16px;padding:0;border:0}
.cm-mv:focus-within{outline:3px solid var(--sky);outline-offset:2px}
.cm-ord{display:flex;gap:4px;margin-left:auto;flex:none}
.cm-ord button{width:40px;height:40px;border-radius:50%;border:0;background:var(--surface);color:var(--ink);font-size:18px;line-height:1;cursor:pointer}
.cmi[open] .cm-ord button{background:var(--sunk)}
.cm-ord button:disabled{opacity:.35;cursor:default}
.cmi>summary .chev{flex:none;width:9px;height:9px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg);margin:0 4px 4px}
.cmi[open]>summary .chev{transform:rotate(-135deg);margin:4px 4px 0}
.cmb{display:flex;flex-direction:column;gap:16px;padding:4px 14px 16px}
@media (max-width:420px){.cmb{padding:4px 10px 14px}.cm-sch{padding:10px!important}}
.cm-lines{display:flex;flex-direction:column;gap:8px}
.cm-line{display:grid;grid-template-columns:minmax(0,1fr) 40px;gap:8px;align-items:start}
.cm-line textarea{min-height:56px}
.cm-x{width:40px;height:40px;flex:none;border-radius:50%;border:1.5px solid var(--line);background:var(--surface);cursor:pointer;font-size:20px;line-height:1;color:var(--ink)}
.cm-add,.cm-file{align-self:flex-start}
.cm-file{cursor:pointer;position:relative}
.edz button.chip{border:0;background:none;padding:0;font:inherit;color:inherit;cursor:pointer}
.edz button.chip:disabled{opacity:.45;cursor:not-allowed}
.edz button.chip[aria-pressed=true] span{background:var(--night,var(--ink));border-color:var(--night,var(--ink));color:#fff}
.edz button.chip:focus-visible span{outline:3px solid var(--focus);outline-offset:2px}
.cm-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.cm-row input,.cm-row select{width:auto;flex:1 1 130px;min-width:0}
.cm-dayrow{display:flex;gap:8px;align-items:flex-start;justify-content:space-between}
.cm-sch .chips{gap:6px}
.cm-sch .chip span{padding:6px 11px;font-size:14px}
.cm-dayrow select{width:auto;flex:1;min-width:0}
.cm-dayrow input[type=text]{flex:1;min-width:0}
.cm-dayrow input.cm-lc{width:56px;height:46px;flex:none;padding:2px;border-radius:var(--r-s);border:1.5px solid var(--line);background:none;cursor:pointer}
.cm-times{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:8px;align-items:center}
.cm-times input{min-width:0;padding-inline:8px}
.cm-dates{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.cm-dates label{display:flex;flex-direction:column;gap:2px;min-width:0}
.cm-dates input{min-width:0}
.edz input[type=date]{width:100%;background:var(--sunk);border:1.5px solid var(--line);border-radius:var(--r-s);padding:11px 12px;font-size:16px}
.edz input[type=date]:focus{border-color:var(--ink);outline:none;background:var(--surface)}
.cm-sch{display:flex;flex-direction:column;gap:12px;padding:12px;border-radius:var(--r-s);background:var(--sunk)}
.cm-sr{display:flex;flex-direction:column;gap:8px;padding-bottom:12px;border-bottom:1px solid var(--line)}
.cm-sch .btn{align-self:flex-start}
.cm-sub{display:flex;flex-direction:column;gap:12px;padding:14px;border-radius:var(--r-s);background:var(--sunk)}
.pd-ask{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;padding:12px 14px;border-radius:var(--r-s);background:var(--sunk);box-shadow:inset 3px 0 0 var(--pdc,var(--tomato))}   /* restaurants or bars to swipe, offered (pdDeckHTML): the step's colour (--pdc, PD_KINDS) */
.pd-ask p{margin:0;flex:1 1 240px;font-size:15px;line-height:1.45;color:var(--muted)}
.pd-ask .btn{flex:none;max-width:100%;min-height:44px}
.pd-deck{box-shadow:inset 3px 0 0 var(--pdc,var(--tomato))}.pd-deck:focus,.pd-end:focus{outline:none}
.pd-deck .sw-ph.sw-kind{background-color:var(--pdc,var(--tomato));color:rgba(255,255,255,.82)}   /* a restaurant or a bar with no photo: the step's colour, not the attractions' */
.cm-fdl.pd-end{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;box-shadow:inset 3px 0 0 var(--pdc,var(--tomato))}
.edz .sw-btns{grid-template-columns:minmax(max-content,1fr) minmax(max-content,1.3fr)}.edz .sw-btns button{white-space:nowrap}   /* the editor's decks at 360 px: "Not for us" on one line (each button at least its words' width) */
.pl-dupe{color:var(--ink);font-weight:700;margin:4px 0 0}   /* the same place twice, refused (cmRefuse): the builder's .pl-at.dup */
.btn.danger{border-color:var(--danger);color:var(--danger)}
.thumb .cm-phb{display:flex;gap:4px;padding:4px}
.thumb .cm-phb .btn{flex:1;padding:0;min-height:32px;font-size:18px}
.cm-colors{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:12px}
.cm-colors input[type=color]{width:100%;height:44px;padding:2px;border-radius:var(--r-s);border:1.5px solid var(--line);background:none;cursor:pointer}
.cm-lang{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.cm-lang label{font-weight:700;font-size:15px}
.cm-lang select{width:auto;flex:1 1 160px;max-width:260px}
/* "You are editing in": the select and what it means, ruled off from the step. From 900 px on one row, the hint beside the
   select, so the block is no taller than the select */
.cm-langbar{display:flex;flex-direction:column;gap:6px;padding-bottom:18px;border-bottom:1.5px solid var(--line)}
.cm-langbar .cm-langhint{margin:0}
/* Guide sections: a section's name for guests under its row (8 Dec 2026, snHTML). Quiet: a text button, 44 px tall to tap;
   open, the row takes the whole width so the field and its lines are not squeezed into a column */
.cm-mod{display:flex;flex-direction:column;gap:2px;min-width:0}
.cm-mod>.mod{flex:1}
.mod.plan-out .box{opacity:.6}.mod.plan-out input{cursor:default}   /* a section the house's plan does not include (plans.js) */
.cm-mod.open{grid-column:1/-1}
.cm-sn{display:flex;align-items:center;gap:0 10px;flex-wrap:wrap;padding:0 2px 0 14px}
.cm-sn.open{flex-direction:column;align-items:stretch;gap:4px;padding:8px 0 0}
.cm-snnow{flex:1 1 150px;min-width:0;font-size:13.5px;line-height:1.35;color:var(--muted);padding:6px 0}
.cm-snnow b{color:var(--ink);font-weight:600}
.cm-snb{min-height:44px;margin-left:auto;padding:0 6px;border:0;background:none;color:var(--ink);font:inherit;font-size:14px;font-weight:600;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.cm-sn.open .cm-snb{align-self:flex-start;margin-left:0;padding:0 6px 0 0}
.cm-sn .hint{margin:0}
@media (min-width:900px){.cm-langbar{flex-direction:row;align-items:center;gap:20px;padding-bottom:14px}.cm-langbar .cm-lang{flex:none;flex-wrap:nowrap}.cm-langbar .cm-lang select{width:140px;flex:none}.cm-langbar .cm-langhint{flex:1;min-width:0;font-size:13px;line-height:1.45}}
.cm-cover{display:flex;flex-direction:column;gap:10px}
.cm-cover img{width:100%;max-width:420px;aspect-ratio:16/10;object-fit:cover;border-radius:14px;display:block}
.cm-cover img.off{opacity:.35;filter:grayscale(1)}
.cm-logo img{width:88px;height:88px;object-fit:contain;background:#fff;border-radius:14px;border:1px solid var(--line)}
.cm-n{display:inline-grid;place-items:center;width:24px;height:24px;margin-right:8px;border-radius:50%;background:var(--ink);color:var(--paper);font-size:13px;vertical-align:1px}
.btn[aria-pressed=true]{background:var(--ink);color:var(--paper)}
.cm-crop{margin-top:16px}   /* which part of the cover shows (cropHTML) */
.cm-cropw{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start;margin-top:8px}
@media (max-width:560px){.cm-cropw{grid-template-columns:minmax(0,1fr)}}
.cm-croppic{position:relative;justify-self:start;width:fit-content;max-width:100%;cursor:crosshair;touch-action:none;user-select:none;-webkit-user-select:none;line-height:0}
.cm-croppic img{width:auto;height:auto;max-width:100%;max-height:240px;min-width:120px;display:block;border-radius:10px}   /* the photo at its own shape: the point is a share of it */
.cm-cropdot{position:absolute;width:26px;height:26px;margin:-13px 0 0 -13px;padding:0;border-radius:50%;border:3px solid #fff;background:rgba(18,18,18,.35);box-shadow:0 0 0 2px #121212,0 2px 6px rgba(0,0,0,.4);cursor:grab}
.cm-cropdot:focus-visible{outline:3px solid var(--focus);outline-offset:3px}
.cm-cropres{margin:0}
.cm-cropres > div{aspect-ratio:328/155;border-radius:12px;overflow:hidden;background:var(--sunk)}
.cm-cropres img{width:100%;height:100%;object-fit:cover;display:block}
.cm-cropres figcaption{margin-top:6px}
.cm-shopts{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:6px}   /* the picture a shared link shows (shHTML) */
.cm-shopt{display:inline-flex;align-items:center;gap:8px;padding:5px 12px 5px 5px;border:1px solid var(--line);border-radius:12px;background:#fff;font:inherit;font-size:14px;font-weight:600;color:var(--ink);cursor:pointer;white-space:nowrap}
.cm-shopt img{width:36px;height:36px;border-radius:8px;object-fit:cover;display:block;background:var(--sunk)}
.cm-shopt[aria-pressed=true]{outline:3px solid var(--ink);outline-offset:1px}
.cm-shopt:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.cm-shcard{display:flex;max-width:420px;border-radius:12px;overflow:hidden;background:#E7F5E9;border:1px solid #cfe5d3;margin-top:4px}
.cm-shcard img{width:96px;min-height:96px;object-fit:cover;flex:none;display:block}
.cm-shcard > div{display:flex;flex-direction:column;gap:2px;padding:9px 12px;min-width:0;font-size:13px;line-height:1.35;color:#121212}
.cm-shcard b{font-size:14px}
.cm-shcard span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.cm-shcard small{color:#55605a;overflow-wrap:break-word}
.cm-art{display:flex;flex-direction:column;gap:12px;margin-top:14px;padding:14px;border-radius:var(--r-s);background:var(--sunk)}
.cm-arthd{display:flex;gap:12px;align-items:center}
.cm-arthd img{flex:none;width:64px;height:48px;object-fit:cover;border-radius:8px}
.cm-arthd span{display:flex;flex-direction:column;gap:2px;min-width:0}
.cm-arthd small{color:var(--muted);font-size:13.5px}
.cm-artres{margin:0;display:flex;flex-direction:column;gap:10px}
.cm-artres img{width:100%;max-width:480px;aspect-ratio:3/2;object-fit:cover;border-radius:14px;display:block}
.cm-err{color:var(--danger)}
.cm-more{border-top:1.5px solid var(--line);padding-top:12px}
.cm-found{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:var(--r-s);background:var(--sunk);margin-bottom:14px}
.cm-foundh{justify-content:space-between}.cm-foundh b{flex:1 1 auto}
.cm-found .hint{margin:0}
.rr-act{min-height:44px;display:flex;align-items:center}   /* Read my listing again (rrHTML): the button and "Reading your listing…" take one height */
.rr-busy{display:inline-flex;align-items:center;gap:8px;font-size:14px;font-weight:600}
.rr-rows{display:flex;flex-direction:column;gap:8px}
.rr-row{display:flex;gap:12px;align-items:flex-start;min-height:30px;font-size:15px;line-height:1.4;cursor:pointer}
@media (max-width:700px){.rr-row{min-height:44px}}   /* a finger's room on a phone */
.rr-row input{flex:none;width:22px;height:22px;margin:1px 0 0;cursor:pointer}
.rr-row > span{min-width:0;overflow-wrap:break-word;hyphens:none}
.rr-thumbs{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 4px 34px}
.rr-thumbs img{width:56px;height:56px;object-fit:cover;border-radius:8px;background:var(--line);display:block}
.cm-badges{display:flex;flex-wrap:wrap;gap:6px}
.cm-badge{font-weight:700;font-size:13px;line-height:1.2;padding:3px 9px;border-radius:6px}
.cm-to{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:2px}
.cm-stopadd .cm-row input{flex:3 1 180px}
.cm-hl{margin:-4px 0 0}
.cm-trfind{display:flex;flex-direction:column;gap:6px}
.cm-trfind label{font-weight:700}
.cm-trfind .hint:empty{display:none}
.cm-trfind .cm-trold{align-self:flex-start;margin-left:0;padding:8px 0;min-height:44px;font-weight:600;color:var(--muted)}
.cm-trs small{display:flex;flex-wrap:wrap;align-items:center;gap:4px 5px;margin-top:4px}
.cm-trs .cm-badge{display:inline-block;font-style:normal;font-size:12px;padding:2px 6px;border-radius:5px}
.cm-trs .cm-trkm{margin-left:2px;white-space:nowrap}
.cm-trs .cm-trrole{white-space:nowrap;font-weight:600;color:var(--ink)}
.cm-brandsat{white-space:normal}
.cm-txnear{margin:4px 0 2px}
.cm-txsrc{margin:0 0 12px}
.cm-axapps{display:flex;flex-direction:column;gap:8px;margin-top:6px}
.cm-axapps .hint{margin:0}
.cm-axh{font-size:16px}
.cm-splines{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px}
.cm-splines li{line-height:1.35}
.cm-splines small{color:var(--muted);white-space:nowrap}
.cm-splines .cm-badge{display:inline-block;font-style:normal;font-size:12px;padding:2px 6px;border-radius:5px}
.cm-sphas{white-space:nowrap;color:var(--muted)}
.cm-spsrc{margin:0}
.cm-trs .cm-trrole::before{content:'· ';font-weight:400;color:var(--muted)}
.cm-trnear{display:flex;flex-direction:column;gap:6px}
.cm-trnh{font-size:16px}
.cm-trnear .hint{margin:0}
.cm-nearl{margin-top:2px}
.cmi>summary .cm-cbadges{display:flex;flex-direction:row;flex-wrap:wrap;align-items:center;gap:4px;margin-top:5px}
.cm-cbadges .cm-badge{display:inline-block;font-style:normal;font-size:12px;padding:2px 6px;border-radius:5px;white-space:nowrap}
.cm-trfacts{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline}
.cm-more>summary{cursor:pointer;font-weight:700;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;min-height:32px}
.cm-more>summary small{font-weight:500;color:var(--muted);font-size:13.5px}
.cm-more[open]>summary{margin-bottom:12px}
.cm-more .lab{display:block;margin:12px 0 8px}
.cm-fontlist{display:flex;flex-wrap:wrap;gap:8px}
.cm-fontlist .chip span{font-size:16px;font-weight:500}
.si-guide{display:flex;flex-direction:column;gap:2px;padding:6px 10px 10px;margin-bottom:4px;border-bottom:1.5px solid var(--line)}
.si-guide b{font-size:16px;line-height:1.25;overflow-wrap:anywhere}
.si-guide small{font-size:13px;color:var(--muted);overflow-wrap:anywhere}
.si-guide a{color:inherit}
.foot .btn svg{width:16px;height:16px}
.cm-find{display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:var(--r-s);background:var(--sunk);box-shadow:inset 3px 0 0 var(--sun)}
.cm-fhead{display:flex;gap:10px;align-items:center}
.cm-fhead b{font-size:16px}
.cm-fcard{display:flex;flex-direction:column;gap:8px}
.cm-fcard small{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.cm-fcard h3{font-size:24px}
.cm-fcard p{margin:0}
.cm-fsub{color:var(--muted);font-size:14px}
.cm-flinks{display:flex;gap:16px;flex-wrap:wrap;font-size:14px;font-weight:600}
.cm-fbtns{display:grid;grid-template-columns:1fr 1.4fr;gap:10px;margin-top:4px}
.cm-fbtns .btn[aria-disabled="true"]{pointer-events:auto;cursor:default;opacity:.5}
.cm-fbtns .btn[aria-busy="true"]{cursor:progress;opacity:.6}
.cm-fclosed{font-size:14px}
.cm-fclosed.permanent b{color:var(--danger)}
.cm-fclosed a{font-weight:600}
.cm-progw{display:flex;flex-direction:column;gap:6px;width:100%;max-width:520px}
.cm-prog{height:10px;border-radius:99px;background:var(--line);overflow:hidden}
.cm-prog i{display:block;height:100%;width:0;border-radius:99px;background:var(--sun);transition:width 1s linear}
.cm-progw.dark .cm-prog{background:rgba(255,255,255,.2)}
.cm-progw.dark .cm-progt{color:inherit;opacity:.85}
/* The building screen (runtime.js buildState): one dark card. The line that changes (.btick) keeps the room of two lines, so
   nothing moves when it does; it fades (none when the device asks for less motion). From 900 px the build's steps sit
   beside the bar, left of the lit doorway. On a phone the doorway sits bottom right: the words near the bottom stop before
   it, and the last one keeps the doorway's height so the changing line, full width, always stays above it. */
#bstate{display:flex;flex-direction:column;gap:12px;align-items:flex-start}
.bwrap{display:grid;gap:18px}
.bgrid{display:grid;gap:12px;width:100%}
.bmain{display:flex;flex-direction:column;gap:12px;min-width:0}
.bmain .cm-progw{max-width:none}
.hero p.btick{display:grid;max-width:none;min-height:2.9em;margin:2px 0 0;font-size:17px;line-height:1.45;font-weight:500;color:var(--lamp2);opacity:1}
.btick span{grid-area:1/1;opacity:0;transition:opacity .3s ease}
.btick span.on{opacity:1;transition-delay:.35s}   /* the old line has gone before the new one shows: never two in one place (25 Nov 2026) */
.hero p.bclose{font-size:14px;opacity:.72}
.bside{display:none}
.bsteps{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}
.bsteps li{display:grid;grid-template-columns:22px minmax(0,1fr);gap:10px;align-items:start;font-size:15px;line-height:1.35;opacity:.6}
.bsteps li.done{opacity:.85}
.bsteps li.now{opacity:1;font-weight:600;color:var(--lamp2)}
.bsteps i{width:22px;height:22px;border-radius:50%;box-shadow:inset 0 0 0 2px rgba(244,241,234,.4);display:grid;place-items:center}
.bsteps li.done i{background:var(--lamp);box-shadow:none;color:#2A1A04}
.bsteps li.done i svg{width:13px;height:13px;stroke-width:3}
.bsteps li.now i{box-shadow:inset 0 0 0 2px var(--lamp)}
.bsteps li.now i::after{content:"";width:8px;height:8px;border-radius:50%;background:var(--lamp)}
.hero p.burl{font-size:14px;opacity:.7;overflow-wrap:anywhere}
/* The guide's address and Copy link beside it (runtime.js copyBtn), on the ready screen and on Publish changes */
.burlrow,.cm-urlrow{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px}
.burlrow .burl,.cm-urlrow .hint{margin:0;min-width:0}
.hero .cplink{background:none;border-color:rgba(244,241,234,.55);color:#F4F1EA}
.cplink{flex:none}
.hero p.berr{color:#FFD0C2;opacity:1}
.hero .row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.bopen{background:none;border-color:rgba(244,241,234,.55);color:#F4F1EA}
.bhome{display:grid;gap:2px;max-width:420px;margin-top:18px;padding:12px 16px;border-radius:16px;border:1.5px solid rgba(244,241,234,.4);color:#F4F1EA;text-decoration:none;line-height:1.35}   /* the ready screen's second way on: Home page (runtime.js readyHTML) */
.bhome b{font-size:16px;font-weight:700}
.bhome span{font-size:14px;opacity:.78}
.bhome:hover{border-color:rgba(244,241,234,.8)}
.bhome:focus-visible{outline:2px solid #F4F1EA;outline-offset:2px}
.bwait i{width:40%!important;animation:bwait 1.4s ease-in-out infinite alternate}
@keyframes bwait{from{margin-left:0}to{margin-left:60%}}
.bcards{gap:14px}
.bfrow{display:flex;flex-wrap:wrap;gap:10px;padding:0 4px}
.bcards .bask{margin:0;font-size:16px;font-weight:600;padding-bottom:14px;border-bottom:1.5px solid var(--line)}
.cm-fwhy{display:flex;flex-wrap:wrap;gap:6px}
.cm-fwhy span{font-size:13px;font-weight:600;padding:3px 10px;border-radius:999px;background:var(--sunk);color:var(--ink)}
@media (min-width:900px){
  .bgrid{grid-template-columns:minmax(0,1fr) minmax(0,230px);gap:48px;padding-right:150px;box-sizing:border-box}
  .bside{display:flex;flex-direction:column;gap:14px;padding-top:8px}
  .bwrap.two{grid-template-columns:minmax(0,5fr) minmax(0,6fr);align-items:stretch}
  .bwrap.two .bhero{padding-bottom:200px}
}
@media (max-width:620px){#bstate > :not(.bgrid),.bmain > p:not(.btick){max-width:calc(100% - 76px)}.hero p.bclose{min-height:80px}.bwrap.two .bmore{display:none}}
@media (prefers-reduced-motion:reduce){.btick span{transition:none}.bwait i{animation:none;width:100%!important;opacity:.6}}
@media (prefers-reduced-motion:reduce){.cm-prog i{transition:none}}
.cm-swrow{display:flex;flex-direction:column;gap:6px}
.cm-switch{display:flex;align-items:center;gap:12px;width:100%;min-height:52px;padding:10px 14px;border-radius:var(--r-s);border:1.5px solid var(--line);background:var(--surface);color:var(--ink);font:inherit;font-weight:600;text-align:left;cursor:pointer}
.cm-switch:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.cm-sw-track{flex:none;position:relative;width:46px;height:28px;border-radius:999px;background:var(--line)}
.cm-sw-knob{position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3)}
.cm-switch[aria-checked=true] .cm-sw-track{background:var(--ok)}
.cm-switch[aria-checked=true] .cm-sw-knob{left:21px}
.cm-sw-label{flex:1;min-width:0}
.cm-sw-state{flex:none;font-size:13px;font-weight:700;color:var(--muted)}
.cm-switch[aria-checked=true] .cm-sw-state{color:var(--ok)}
.cm-topic span{gap:4px;padding-right:6px}
.cm-topic button{border:0;background:none;font:inherit;font-size:17px;line-height:1;padding:0 4px;cursor:pointer;color:inherit}
.cm-fstop{align-self:center;border:0;background:none;font:inherit;font-size:14px;color:var(--muted);text-decoration:underline;cursor:pointer;padding:6px}
/* A place (cPlace): the kind's tile, the summary filled in for the host, the form behind Change */
.pl-ic{flex:none;width:40px;height:40px;border-radius:12px;background:var(--kc,var(--pine));color:#fff;display:grid;place-items:center;font-style:normal}
.pl-ic svg{width:24px;height:24px}
.pl-ic.s{width:28px;height:28px;border-radius:8px}.pl-ic.s svg{width:18px;height:18px}
.pl-ic.none{background:none;box-shadow:inset 0 0 0 1.5px var(--line)}
.cmi>summary .pl-ic{margin-right:-2px}
.cmi>summary .pl-ic+span{flex:1}
.pl-found{gap:6px;margin:0;padding:8px 14px 14px}
.pl-found:not(:has(.pl-ls)){padding-bottom:8px}
.pl-hd{display:flex;align-items:center;justify-content:space-between;gap:10px}
.pl-h{font-size:15px}
.pl-ls{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:7px 24px}   /* two columns on a wide screen, one on a phone */
.pl-ls>.pl-lk,.pl-ls>.pl-lm,.pl-ls>.pl-note{grid-column:1/-1}
.pl-clip{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.pl-l{display:grid;grid-template-columns:28px minmax(0,1fr);gap:10px;align-items:start;font-size:15px;line-height:1.35}
.pl-l>i{display:grid;place-items:center;height:21px;color:var(--muted);font-style:normal}
.pl-l>i svg{width:18px;height:18px}
.pl-l.pl-lk{align-items:center;font-weight:600}
.pl-l a{color:inherit;overflow-wrap:anywhere}
.pl-hl{display:block}.pl-nw{white-space:nowrap}
.pl-hl small{color:var(--muted);font-size:13.5px;white-space:nowrap}   /* "from 13 Jun to 12 Jul" in one piece, on the line of its hours when there is room */
.pl-ls>.pl-lw{grid-column:1/-1}   /* hours and prices across the panel; the phone and the website share the row under them */
.pl-note{margin:0;color:var(--muted);font-size:13.5px}
.pl-mks{display:flex;flex-wrap:wrap;gap:4px 6px}
.pl-mk{font-size:13.5px;font-weight:600;line-height:1.3;padding:1px 9px;border-radius:999px;background:var(--surface);border:1px solid var(--line)}
.pl-found .pl-chg{margin-right:-4px}
.pl-chg,.pl-add{min-height:40px}
.pl-form{gap:16px 20px}
.pl-kindrow{display:flex;align-items:center;gap:10px;min-height:40px;flex-wrap:wrap}
.pl-kn{font-weight:600}
.pl-link{border:0;background:none;font:inherit;font-weight:700;color:var(--ink);text-decoration:underline;cursor:pointer;padding:8px 4px;min-height:40px;margin-left:auto}
.pl-kinds-w{display:flex;flex-direction:column;gap:8px;margin-top:6px}
.pl-kinds{display:grid;grid-template-columns:repeat(auto-fill,104px);gap:8px}
@media (max-width:480px){.pl-kinds-w{margin-inline:-4px}.pl-kinds{grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}}   /* three across at 360 px: "Montagne et" still on one line */
.pl-kg{margin:6px 0 0;font-size:13.5px;font-weight:700;color:var(--muted)}
.pl-kinds-w>.pl-kq{margin-bottom:2px}   /* the kinds' search (kGrid): the maker's own field, right above the tiles */
@media (max-width:480px){.pl-kinds-w>.pl-kq,.pl-kinds-w>.pl-knone{width:auto;margin-inline:4px}}   /* in line with the card's fields, not with the wider grid */
.pl-knone{margin:2px 0 0}
.pl-k{display:flex;flex-direction:column;align-items:center;gap:6px;min-width:0;min-height:96px;padding:10px 2px 8px;border-radius:12px;border:1.5px solid var(--line);background:var(--surface);color:var(--ink);font:inherit;cursor:pointer}
.pl-k span{font-size:13.5px;font-weight:500;line-height:1.25;text-align:center;overflow-wrap:normal;word-break:normal;hyphens:manual}
.pl-k[aria-pressed=true]{border-color:var(--ink);box-shadow:inset 0 0 0 1.5px var(--ink)}
.pl-k:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.pl-marks .chip span,.pl-part .chip span{min-height:40px}
.pl-price{display:flex;align-items:center;gap:8px}
.pl-price input{width:84px;flex:none;padding-inline:10px}
.pl-sm{display:grid;grid-template-columns:minmax(0,1fr) 70px 40px;gap:6px;align-items:center;margin-bottom:8px}
.pl-sm select{padding-inline:8px 4px;max-width:320px}
.pl-sm input{padding-inline:8px}
.pl-add{align-self:flex-start}
.pl-part{display:flex;flex-direction:column;align-items:flex-start;gap:8px}
.pl-season{display:flex;align-items:center;gap:3px;max-width:100%}
.pl-season select{width:auto;flex:none;min-height:40px;padding:6px 5px;-webkit-appearance:none;appearance:none;text-align:center;background:var(--surface)}
.pl-season span{font-size:15px;font-weight:500}
.pl-form .cm-sch{padding:0!important;background:none}   /* one surface: the hours are not a box inside the card */
.pl-sub{margin-top:4px;padding-top:14px;border-top:1px solid var(--line)}
.pl-form .cm-times{max-width:360px}   /* two times, not two long empty fields on a wide screen */
/* Where the facts came from, and a lookup of them (pfWaitHTML, plFrom): quiet lines at the foot of the panel, never a box */
.pl-ls>.pl-src,.pl-ls>.pl-foot,.pl-ls>.pl-web{grid-column:1/-1}
.pl-src{margin:1px 0 0;color:var(--muted);font-size:13px;line-height:1.4}
.pl-src a{color:inherit;text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere}
.cm-unn{display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:var(--r-s);background:var(--sunk);box-shadow:inset 3px 0 0 var(--warn)}   /* places waiting for a name (cmUnnamed) */
.cm-unn>b{font-size:16px}.cm-unn>.hint{margin:-4px 0 0}
.cm-unr{display:grid;grid-template-columns:minmax(0,1fr) 40px;gap:6px 8px;align-items:center;padding-top:10px;border-top:1px solid var(--line)}
.cm-unl{grid-column:1/-1;margin:0;font-size:14px;line-height:1.4;color:var(--muted)}
.cm-unl a{color:inherit;white-space:nowrap}
.cm-unc{display:block;color:var(--ink);overflow-wrap:anywhere}
.pl-foot{margin:0;display:flex;flex-wrap:wrap;align-items:center;column-gap:6px}
.pl-more{border:0;background:none;font:inherit;font-size:13.5px;font-weight:600;color:var(--ink);text-decoration:underline;text-underline-offset:2px;cursor:pointer;padding:0;min-height:32px}
.pl-wait{display:flex;flex-direction:column;gap:8px;padding:4px 0 2px}
.pl-wait .cm-prog{height:4px;max-width:240px}
.pl-web{margin-top:4px}
.pl-web input{max-width:420px}
/* A market (cMarket) and an event's kind (evKind): the place card's pieces, and these */
.pl-qty{font-weight:500;color:var(--muted)}
.pl-when{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.pl-wk{width:auto;flex:0 1 auto;min-width:0;max-width:100%;min-height:40px;padding:6px 10px;font-size:15px;font-weight:600;background:var(--surface)}
.pl-sws{display:flex;flex-direction:column;gap:10px}
.pl-sells{gap:6px}.pl-sells .chip span{padding:6px 12px;font-size:14px}   /* sixteen chips: as few rows as the width allows */
.pl-kindrow:has([data-ckinds^="files/markets/"]) .pl-kn{flex:1 1 0;min-width:0}   /* "Antiques and crafts" wraps, Change stays on the row */
.cmi textarea[data-p^="files/markets/"]{field-sizing:content;min-height:0}   /* a market's name and description: as tall as their words */
/* A place out of season (season.js): the row's quiet note while guests do not see it; "Open all year" under the season line */
.cmi>summary small.pl-hid{color:var(--muted);font-style:italic}.pl-hid.hg-ok{display:none}
/* "Is it still open?" (lkHTML): a calm question at the top of the card, the panel's own surface, no warning colour */
.pl-look{gap:6px;padding:12px 14px 14px}
.pl-lks{margin:0;font-size:14.5px;line-height:1.45}
.pl-lks a{color:inherit;font-weight:600;text-underline-offset:2px;white-space:nowrap}
.pl-lka{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
.pl-lka .btn{min-height:40px}
.cmi[open]>summary small.pl-lkn{display:none}
/* The places asked about, named at the top of the step (lkList): one line, lighter than "Waiting for a name", no box */
.cm-lkl{margin:0;padding:2px 0 2px 12px;box-shadow:inset 3px 0 0 var(--line);font-size:15px;line-height:1.6;overflow-wrap:normal;word-break:normal}
.cm-lkl>b{font-weight:700;margin-right:2px}
.cm-whygo{display:inline;border:0;background:none;padding:0;font:inherit;color:inherit;text-align:left;cursor:pointer;text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:3px;overflow-wrap:normal;word-break:normal}   /* the places with no line (whyList): the whole sentence opens the first one, a quiet underline */
.f>label .frm.pl-why{font-weight:700;white-space:nowrap}
/* The markets the build held back (cmHeld): the same quiet line as above, at the top of Local markets; on the ready screen,
   lines of the dark card's own family */
.cm-held{display:flex;flex-direction:column;gap:4px;margin:0;padding:2px 0 2px 12px;box-shadow:inset 3px 0 0 var(--line);font-size:15px;line-height:1.5}
.cm-held p{margin:0}.cm-held .hd-n{font-weight:700}
#bheld,#blang{display:flex;flex-direction:column;align-items:flex-start;gap:8px;max-width:620px}
#bheld:empty,#blang:empty{display:none}
.hero #bheld p,.hero #blang p{margin:0;font-size:15.5px;line-height:1.5}
.hero #bheld .hd-n{font-weight:600}
.hero #blang .hd-n{opacity:.85}
.hero #bheld .hd-g{opacity:.85}
.cm-fdl{margin:0;padding:2px 0 2px 12px;box-shadow:inset 3px 0 0 var(--line);font-size:15px;line-height:1.5;color:var(--muted)}   /* a first draft: what finishing adds there (cmFdLine) */
#cmSlugNote{display:flex;flex-direction:column;gap:8px}#cmSlugNote p{overflow-wrap:anywhere}
.cm-fin .hint{margin:0}
.cm-fin .hint.err{color:var(--danger);font-weight:600}
.cm-consent{display:flex;gap:12px;align-items:flex-start;min-height:44px;font-size:15px;line-height:1.4;cursor:pointer}   /* Finish my guide: the consent when it is missing */
.cm-consent input{flex:none;width:22px;height:22px;margin:1px 0 0;cursor:pointer}
.cm-consent span{min-width:0;overflow-wrap:break-word;hyphens:none}
.bhero .bfail{margin-top:6px}   /* a first draft not finished: one way back (runtime.js buildState) */
.cm-lkgo{display:inline;border:0;background:none;padding:0;font:inherit;font-weight:600;color:var(--ink);text-decoration:underline;text-underline-offset:2px;cursor:pointer;text-align:left}
.cmi{scroll-margin-top:16px}
.pl-l .pl-ally{display:block;margin-top:2px}`;
  document.head.appendChild(st);
})();
