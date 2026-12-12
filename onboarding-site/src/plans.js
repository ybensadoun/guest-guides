/* ---------- The plans in the maker: what the house in hand has ----------
   Yohann, 11 Dec 2026: "if at some point I decide that we had certain functionality for certain payment tier and we
   switch them around [...] that's easy to do, that not everything is hard-coded". One helper for every step:
   planHas('<feature>'), planLimit('<feature>'), planSection('<section>'), planJob('<job>'), planRoom('<list>'), the
   engine's own rule (PLN: engine/src/plans.js with the one table, engine/src/plans.json; pasted by build.py), given the
   house as the database says it (public.house_plan, worker/plans.sql): asked once per house, never waited for. No answer,
   a database that does not know the plans yet, or plans that are off (the owner's master switch): the house has
   everything and the maker is as it was. No plan is named here or anywhere in the maker: a feature's key is asked, the
   table answers. Rules and the list of gates: engine/src/PLANS-README.md.
   The owner's test houses: ?plan=<a plan's id> in the maker's address puts the house in hand on that plan (?plan=none
   takes it off), through the database's set_test_plan, which refuses anybody but the owner. */
const PLAN = { of: new Map(), asked: new Set(), tested: false };
function planHouse() {
  const g = typeof GUIDE !== 'undefined' ? GUIDE : null; if (!g || !g.id) return null;
  if (g.house_plan !== undefined) return g.house_plan;          // came with the house's row
  if (!PLAN.asked.has(g.id)) planAsk(g.id);
  return PLAN.of.get(g.id) || null;                             // not known yet: nothing is cut meanwhile
}
function planAsk(id) {
  PLAN.asked.add(id);
  const test = PLAN.tested ? null : new URLSearchParams(location.search).get('plan'); PLAN.tested = true;   // the address speaks of the house in hand when the page opened, never of the next one picked in the menu
  const got = h => { if (!h || typeof h !== 'object') return; const was = PLN.of(PLAN.of.get(id)); PLAN.of.set(id, h);
    if (PLN.of(h) !== was) { try { render(); } catch (e) { /* the next draw shows it */ } } };
  (async () => {
    try {
      await ensureFresh();
      if (test && /^[a-z][a-z0-9-]{0,30}$/.test(test)) { try { return got(await sb('/rest/v1/rpc/set_test_plan', { method: 'POST', body: { p_guide: id, p_plan: test === 'none' ? null : test } })); } catch (e) { /* not the owner, or a house with a real plan: its own plan, below */ } }
      const r = await sb('/rest/v1/guides?id=eq.' + encodeURIComponent(id) + '&select=house_plan');
      got(r && r[0] && r[0].house_plan);
    } catch (e) { /* no answer: everything */ }
  })();
}
const planHas = key => PLN.has(planHouse(), key);
const planLimit = key => PLN.limit(planHouse(), key);
const planSection = sec => PLN.section(planHouse(), sec);
const planJob = kind => PLN.job(planHouse(), kind);
// How many more places a list of the guide in the editor may take: null for no limit. path: 'files/<list>/items'.
const planRoom = path => { const m = /^files\/([\w-]+)\/items$/.exec(path); return m && typeof CM !== 'undefined' && CM.on ? PLN.room(planHouse(), edC(), m[1]) : null; };
// The one line a host reads where something is not in their plan (no price, no plan's name: those are the price page's).
const PLAN_NOT = 'Not included in your plan.';
const planNote = () => `<p class="hint plan-not">${PLAN_NOT}</p>`;
