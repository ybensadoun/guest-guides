// The plans: the one question, "does this house have this feature?" (Yohann, 11 Dec 2026: "that's easy to do, that not
// everything is hard-coded"; rules: PLANS-README.md beside this file). Pure: no imports, no DOM, no clock of its own. It is
// given the table (plans.json beside this file, T below) and the house as the database says it (public.house_plan(),
// worker/plans.sql): { on, plan, how, until }. Used as it is by the guide (viewer.js), the maker (pasted by
// onboarding-site/src/build.py as PLN) and the worker (worker/plans.mjs). Never write a second copy of these rules, and
// never name a plan anywhere else: ask plHas(T, house, '<key>') or plLimit(T, house, '<key>').
//   on     the plans apply to this house: the owner's master switch is on, or the house is one of his test houses.
//          Not on (or no house at all, as in a guide built from a folder): the house has everything.
//   plan   the id of its plan in the table; none, or one the table does not know: the free plan (the table's first).
//   until  when the plan ends (a date the Date object reads); past it, the free plan, with no job to run at that hour.
//   how    how the house got its plan: trial, paid, or gift. A gift (a house free for good, PLANS.md reading 12) is on
//          the highest plan of the table that day (its last), whatever `plan` says.

export const plIds = T => ((T && T.plans) || []).map(p => p.id);
export const plPlan = (T, id) => ((T && T.plans) || []).find(p => p.id === id) || null;
export const plFeature = (T, key) => ((T && T.features) || []).find(f => f.key === key) || null;

// The plan a house is on now: an id of the table, or null when the plans do not apply to it (it has everything).
export function plOf(T, house, now = new Date()) {
  const h = house || {}, ids = plIds(T);
  if (!h.on || !ids.length) return null;
  if (h.how === 'gift') return ids[ids.length - 1];
  const until = h.until ? new Date(h.until) : null, live = !until || (!isNaN(until) && until > now);
  return live && ids.includes(h.plan) ? h.plan : ids[0];
}

// A feature's value on a plan: true (included, no limit), false (not included) or a number (up to that many). A feature
// the table does not name is never cut: the rule only takes away what it is sure of (a test reads every key the code
// asks about and fails on one the table does not have: engine/scripts/plans.test.mjs).
export function plValue(T, id, key) {
  const f = plFeature(T, key); if (!f || !id) return true;
  const v = (f.in || {})[id];
  return v === true || (typeof v === 'number' && v >= 0) ? v : false;
}
export const plHas = (T, house, key, now) => { const v = plValue(T, plOf(T, house, now), key); return v === true || v > 0; };
// The limit: null for none, else a number (0 when the feature is not included).
export const plLimit = (T, house, key, now) => { const v = plValue(T, plOf(T, house, now), key); return v === true ? null : v === false ? 0 : v; };
// One of the worker's paid jobs: run unless the table ties it to features and the house has none of them.
export function plJob(T, house, kind, now) {
  const fs = ((T && T.features) || []).filter(f => (f.jobs || []).includes(kind));
  return !fs.length || fs.some(f => plHas(T, house, f.key, now));
}
// One of the guide's sections: in the plan unless the table ties it to a feature the house does not have.
export function plSection(T, house, sec, now) {
  return !((T && T.features) || []).some(f => (f.sections || []).includes(sec) && !plHas(T, house, f.key, now));
}
// How many more places one of the guide's lists may take (the maker asks before adding one): null for no limit, else a
// number, 0 when it is full. The lists of one feature share its limit, as plShow counts them: a list whose section is
// switched off takes none of it.
export function plRoom(T, house, content, list, now) {
  const id = plOf(T, house, now), c = content || {}, mods = (c.site || {}).modules || {}, files = c.files || {};
  let room = null;
  for (const f of (T && T.features) || []) {
    if (!(f.lists || []).includes(list)) continue;
    const v = plValue(T, id, f.key); if (v === true) continue;
    const used = f.lists.reduce((n, l) => n + (l !== list && (mods[l] === false || !plSection(T, house, l, now)) ? 0 : ((files[l] || {}).items || []).length), 0);
    const left = Math.max(0, (v === false ? 0 : v) - used);
    room = room === null ? left : Math.min(room, left);
  }
  return room;
}
// For one house, the questions with the house already in hand.
export function plFor(T, house, now) {
  const id = plOf(T, house, now);
  return { id, all: !id, has: k => plHas(T, house, k, now), limit: k => plLimit(T, house, k, now), job: k => plJob(T, house, k, now),
    section: s => plSection(T, house, s, now), room: (c, l) => plRoom(T, house, c, l, now) };
}
// A plan asked for one visit (?plan=<id> in a guide's address, how the owner looks at a guide in each plan): the house
// as if it were on that plan, but only when that takes away: a plan above the house's own, or one the table does not
// know, is ignored and the house stays as it is.
export function plAsked(T, house, asked, now) {
  const ids = plIds(T), i = ids.indexOf(asked); if (i < 0) return house;
  const own = plOf(T, house, now);
  return own === null || i <= ids.indexOf(own) ? { on: true, plan: asked } : house;
}
// The plans as the payment rules read them (onboarding-site/pay/rules.js): cheapest first, the free one first, cents with VAT.
export const plPay = T => ((T && T.plans) || []).map(p => ({ id: p.id, price: p.price, ...(p.volume ? { volume: { ...p.volume } } : {}), ...(p.trial ? { trial: true } : {}) }));

// What a guide loses when a feature is not in its plan and the table's own words (sections, lists) do not say it: one
// entry per feature key, never per plan. c: the guide's content (a copy, changed here), th: its theme (a copy), n: the
// feature's limit (0 when it is not included).
const ART = /(^|\/)covers\/art-[\w-]+\.jpg$/;   // a drawing of the cover-art job (worker/guide-worker.mjs coverArtJob)
const baseWorld = w => (w && typeof w === 'object' ? (typeof w.base === 'string' ? w.base : undefined) : w);
const EFFECTS = {
  // Home as it comes: the host's own arrangement (content/home.json) is not read.
  homeArrange(c) { if (c.files.home) { c.files = { ...c.files }; delete c.files.home; } },
  // Colours from the host's picture ({ base, deep, ... }): the ready-made world they started from.
  coloursFromPhoto(c, th) {
    if (th.world && typeof th.world === 'object') { th.world = baseWorld(th.world); delete th.worldFrom; }
    const st = c.site.theme; if (st && st.world && typeof st.world === 'object') c.site.theme = { ...st, world: baseWorld(st.world) };
  },
  // The cover drawn from the house: the host's own photo comes back (the upload, else the cover the guide was built
  // with, else the first photo of the house page); with no photo at all, the cover drawn from the colours.
  coverDrawn(c, th) {
    const h = c.files.house, st = c.site.theme || {};
    if (!h || !(ART.test(String(h.photo || '')) || (st.coverMade === 'ai' && h.photo))) return;
    const cv = th.covers && typeof th.covers === 'object' ? th.covers : {}, page = (c.files['house-page'] || {}).photos || [];
    const photo = [cv.own, cv.first, ...page].find(p => typeof p === 'string' && p && !ART.test(p) && p !== h.photo);
    const nh = { ...h }; if (photo) nh.photo = photo; else nh.cover = 'themed';
    delete nh.photoPos;   // the point belonged to the drawing
    c.files = { ...c.files, house: nh };
    const { coverMade, ...rest } = st; c.site.theme = rest;
    if (c.site.shareImage === h.photo) { if (photo) c.site.shareImage = photo; else delete c.site.shareImage; }
  },
  // The languages kept: the one the host built the guide in first (site.hostLang, when the guide says it), then the
  // guide's own order.
  languages(c, th, n) {
    const all = Array.isArray(c.site.languages) ? c.site.languages : [];
    if (all.length <= n) return;
    const first = all.includes(c.site.hostLang) ? [c.site.hostLang] : [];
    c.site.languages = [...first, ...all.filter(l => l !== first[0])].slice(0, Math.max(1, n));
  }
};
export const plEffects = Object.keys(EFFECTS);

// The guide as its plan shows it: row is { content, theme } as the database keeps it (the whole guide, whatever its
// plan); what comes back holds only what the plan includes, and row itself is never changed. A house the plans do not
// apply to gets its row back as it is. Used wherever a guide is shown: to guests, and in the maker's phone.
export function plShow(T, house, row, now) {
  const id = plOf(T, house, now);
  if (!id || !row || !row.content || !row.content.site) return row;
  const c = { ...row.content, site: { ...row.content.site }, files: { ...(row.content.files || {}) } }, th = { ...(row.theme || {}) };
  const mods = { ...(c.site.modules || {}) };
  // Sections that are not shown without their feature: switched off as a host's own switch does (tile, page, map pins).
  for (const f of T.features || []) { const v = plValue(T, id, f.key); if (!(v === true || v > 0)) for (const s of f.sections || []) mods[s] = false; }
  for (const f of T.features || []) {
    const v = plValue(T, id, f.key), n = v === true ? null : v === false ? 0 : v;
    // Lists of places with a limit: the first ones stay, list after list in the table's order; a list that is not
    // shown takes none of the limit and is left as it is.
    if (f.lists && n !== null) { let left = n;
      for (const l of f.lists) { const file = c.files[l]; if (mods[l] === false || !file || !Array.isArray(file.items)) continue;
        if (file.items.length > left) c.files[l] = { ...file, items: file.items.slice(0, left) };
        left = Math.max(0, left - file.items.length); } }
    if (EFFECTS[f.key] && v !== true) EFFECTS[f.key](c, th, n);
  }
  c.site.modules = mods;
  return { ...row, content: c, theme: th };
}

// Is the table well made? The list of what is wrong, empty when nothing is (the tests and the maker's build stop on any).
export function plCheck(T) {
  const bad = [], ids = plIds(T), ok = v => v === true || v === false || (Number.isInteger(v) && v >= 0);
  if (!ids.length) bad.push('no plan');
  if (new Set(ids).size !== ids.length) bad.push('a plan id is there twice');
  for (const p of (T && T.plans) || []) {
    if (!/^[a-z][a-z0-9-]{0,30}$/.test(p.id || '')) bad.push(`plan id not as expected: ${p.id}`);
    if (!p.name) bad.push(`${p.id}: no name`);
    if (!Number.isInteger(p.price) || p.price < 0) bad.push(`${p.id}: price is not a whole number of cents`);
    if (p.volume && !(Number.isInteger(p.volume.from) && p.volume.from > 1 && Number.isInteger(p.volume.price) && p.volume.price >= 0 && p.volume.price <= p.price)) bad.push(`${p.id}: volume price not as expected`);
  }
  for (let i = 1; i < ((T && T.plans) || []).length; i++) if (T.plans[i].price < T.plans[i - 1].price) bad.push('plans are not cheapest first');
  if (T && T.plans && T.plans.length && T.plans[0].price !== 0) bad.push('the first plan is not free');
  if (T && T.plans && T.plans.some(p => p.trial) && !(Number.isInteger(T.trialDays) && T.trialDays > 0)) bad.push('trialDays missing');
  const keys = ((T && T.features) || []).map(f => f.key);
  if (new Set(keys).size !== keys.length) bad.push('a feature key is there twice');
  for (const f of (T && T.features) || []) {
    if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(f.key || '')) bad.push(`feature key not as expected: ${f.key}`);
    if (!f.name) bad.push(`${f.key}: no name`);
    const got = Object.keys(f.in || {});
    if (got.length !== ids.length || ids.some(id => !got.includes(id))) bad.push(`${f.key}: \`in\` must name every plan once`);
    for (const id of got) if (!ok(f.in[id])) bad.push(`${f.key}: ${id} is not true, false or a whole number`);
    for (const k of ['sections', 'lists', 'jobs']) if (k in f && !(Array.isArray(f[k]) && f[k].length && f[k].every(x => typeof x === 'string' && x))) bad.push(`${f.key}: ${k} is not a list of names`);
    if (f.lists && !got.some(id => typeof f.in[id] === 'number')) bad.push(`${f.key}: lists without a number on any plan`);
  }
  return bad;
}
