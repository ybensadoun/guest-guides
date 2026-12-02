// The Markets page (README.md, "Its look"): by day (a strip of the next 14 days) or all of them, the filters folded away,
// a small map of the markets listed, then the list. Route #markets (main.js), also #s/<id> as every module's page.
import { t, locale } from '../../i18n.js';
import { MARKETS, CATS, statusNow } from './data.js';
import { WEEKLY, STRIP_DAYS, marketsOn, nextMarketDay } from './plan.js';
import { st, DEFAULT_CATS } from '../../state.js';
import { cap } from '../../schedule.js';
import { esc, row, chips, ICON } from '../../ui.js';
import { sorted, sortRow } from '../../lists.js';   // the order and the choice of distance, shared with the host's lists
import { overviewMap } from '../map/index.js';
import { anyPinned } from '../../geo.js';

const FILTER_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>';

// A list the guest's filters emptied: a visible box, with a one-tap way back to all market types when some are filtered out.
const emptyBox = () => `<div class="emptybox" role="status"><b>${esc(t('noneMatch'))}</b>${st.cats.size < CATS.length ? `<button class="btn" data-resetcats>${esc(t('showAllTypes'))}</button>` : ''}</div>`;
const list = (l, rowOpts, empty = emptyBox) => (l.length ? `<div class="mlist">${l.map(m => row(m, rowOpts(m))).join('')}</div>` : empty());

// A day with no market (README rule 4): the box says so and leads to the next day of the strip that has one, counted with
// the kinds shown ("Tomorrow · 3 markets"). When the only markets held that day are of kinds switched off: with the page's
// own start (the halls left out) it says that only the halls are open and offers them; after the guest's own filters, the
// filters' box above. With no later day to offer and kinds switched off, the way back to every kind.
function emptyDay(now, off, sel, vis) {
  const own = st.cats.size === DEFAULT_CATS.length && DEFAULT_CATS.every(c => st.cats.has(c));
  const hidden = marketsOn(MARKETS, sel, m => !vis(m)).length;
  if (hidden && !own) return emptyBox();
  const nx = nextMarketDay(MARKETS, now, vis, off + 1);
  const day = nx && (nx.off === 1 ? t('tomorrow') : cap(new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric' }).format(nx.date)));
  const next = nx ? `<button class="btn${hidden ? '' : ' primary'}" data-day="${nx.off}">${esc(day)} · ${esc(t(nx.n === 1 ? 'nMarket1' : 'nMarkets', { n: nx.n }))}</button>` : '';
  const all = hidden || (!nx && st.cats.size < CATS.length) ? `<button class="btn${hidden ? ' primary' : ''}" data-resetcats>${esc(t('showAllTypes'))}</button>` : '';
  return `<div class="emptybox" role="status"><b>${esc(t(hidden ? 'mkOnlyHalls' : off === 0 ? 'mkNoneToday' : 'mkNoneDay'))}</b>${all}${next}</div>`;
}

// A compact map of the markets in the list that have a pin; tapping it opens the full map on Markets. None with a pin: no
// map (README rule 21).
const mapBox = l => (l = l.filter(m => !m.nomap), l.length ? `<a class="pl-map secmap mkmapbox" href="#map" data-mapcat="${esc(l[0].cat)}" aria-label="${esc(t('openMap'))}"><div id="mkmap"></div><span class="pl-map-cta">${ICON.pin}${esc(t('openMap'))}</span></a>` : '');

export function page(V) {
  // Keep expanded rows open across re-renders (filters, the 1-minute status refresh).
  const openIds = new Set([...V.querySelectorAll('.mrow[open]')].map(e => e.dataset.id));
  const now = new Date();
  const vis = m => st.cats.has(m.cat);
  let body = '', shown = [], mkey = '';
  if (st.mk === 'days') {
    // Next 14 days as real dates, so monthly markets (2nd Saturday...) only show on their date.
    const DAYS = STRIP_DAYS;
    const dates = Array.from({ length: DAYS }, (_, i) => { const d = new Date(now); d.setDate(d.getDate() + i); return d; });
    const off = Math.min(Math.max(st.dayOff || 0, 0), DAYS - 1);
    const sel = dates[off];
    const rel = i => (i === 0 ? t('today') : i === 1 ? t('tomorrow') : '');
    const short = new Intl.DateTimeFormat(locale(), { weekday: 'short' });
    const count = d => marketsOn(MARKETS, d, vis).length;
    const bar = `<div class="daybar" id="daybar">${dates.map((d, i) => `<button class="dchip ${i === 0 ? 'today' : ''}" data-day="${i}" aria-pressed="${i === off}">
      <span>${esc(cap(short.format(d)))} ${d.getDate()}</span><small>${esc(rel(i) ? rel(i) + ' · ' : '')}${count(d)}</small></button>`).join('')}</div>`;
    const head = (rel(off) ? rel(off) + ' · ' : '') + cap(new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(sel));
    shown = marketsOn(MARKETS, sel, vis); mkey = 'd' + off;
    body = bar + mapBox(shown) + `<h3 class="section-h">${esc(head)}</h3>` +
      // Today's rows say each market's status now ("Finished" once it is over, data.js statusNow); another day's, its hours.
      list(sorted(shown), m => ({ date: off === 0 ? now : sel, live: off === 0, status: off === 0 ? statusNow(m, now) : null, gcard: WEEKLY.has(m.cat) }), () => emptyDay(now, off, sel, vis));
  } else {
    shown = MARKETS.filter(vis); mkey = 'all';
    // gcard: a weekly market we hold no hours for, with a Google id, gets Google's own live line when its row opens
    // (ui.js row, gcard.js), as a place of the host's lists does: Google says there whether it is open, or closed for good.
    body = mapBox(shown) + list(sorted(shown), m => ({ gcard: WEEKLY.has(m.cat) }));
  }
  mkey += '|' + [...st.cats].sort().join(',');
  const oldMap = V.dataset.mkkey === mkey ? V.querySelector('#mkmap') : null;
  // Filters (types and distance basis) live in a fold-out panel so the list starts high on the screen.
  // Badge = how many settings differ from the default (all types except covered, distance from the house).
  const def = new Set(DEFAULT_CATS);
  const changed = CATS.filter(c => st.cats.has(c) !== def.has(c)).length + (st.sort === 'me' ? 1 : 0);
  V.innerHTML = `<div class="wrap" style="gap:14px">
    <h2 class="title">${esc(t('markets'))}</h2>
    <div class="mk-top">
      <div class="pills" role="group">
        <button data-mk="days" aria-pressed="${st.mk === 'days'}">${esc(t('vWeek'))}</button>
        <button data-mk="all" aria-pressed="${st.mk === 'all'}">${esc(t('vAll'))}</button></div>
      <button class="btn filt" data-filt aria-expanded="${!!st.filtOpen}">${FILTER_ICON}${esc(t('filters'))}${changed ? `<span class="nbadge">${changed}</span>` : ''}</button>
    </div>
    <div class="filters" ${st.filtOpen ? '' : 'hidden'}>
      <div class="row">${chips(CATS, st.cats, 'data-cat', c => t('cat_' + c))}</div>
      ${anyPinned(MARKETS) ? sortRow() : ''}
    </div>
    ${body}
    <p class="foot">${esc(t('mkLead'))} ${esc(t('foot'))}</p></div>`;
  V.querySelectorAll('.mrow').forEach(e => { if (openIds.has(e.dataset.id)) e.open = true; });
  // The small map of the markets listed: kept as is when only the status refreshes, redrawn when the day or filters change.
  const box = V.querySelector('#mkmap');
  if (box && oldMap) box.replaceWith(oldMap); else if (box) overviewMap(box, shown.filter(m => !m.nomap));   // a market whose position ran out: no pin
  V.dataset.mkkey = mkey;
  // Keep the selected day visible in the scrolling strip.
  const bar = V.querySelector('#daybar');
  const selChip = bar && bar.querySelector('[aria-pressed="true"]');
  if (selChip) bar.scrollLeft = Math.max(0, selChip.offsetLeft - bar.offsetLeft - (bar.clientWidth - selChip.offsetWidth) / 2);
}
