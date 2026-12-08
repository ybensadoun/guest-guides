// A list of the host's places (Eat and drink, Things to do, Nightlife; README.md, "Its look"): the highlight the section
// shows on top, a small map of the list, the quick-filter groups, the time and feature filters in one group, the small
// switch of distance, then the rows. Route #s/<id>, as every section's page (views/section.js asks the module, modules/index.js).
// Same pattern as Markets: an overview map, then rows ranked by distance (from the house or from you). A place with no
// hours of ours shows Google's card when its row opens (gcard: true, engine/src/gcard.js).
import { t } from '../../i18n.js';
import { esc, ICON, row, optRow, BAG } from '../../ui.js';
import { st } from '../../state.js';
import { sorted, sortRow } from '../../lists.js';
import { anyPinned } from '../../geo.js';
import { overviewMap } from '../map/index.js';
import { sectionFrame } from '../../views/section.js';
import { pageCard, mapPin } from '../highlights/index.js';
import { GROUPS, placesOf, pinsOf } from './data.js';
import { FEATS, listOf, listPlan } from './plan.js';
import { dlShown } from './delivery.js';

export function page(V, sec) {
  const prevF = V.dataset.secf;
  const id = sec.id;
  // A place closed for the season and opening in more than 30 days is not shown (plan.js shownNow): the counts, the
  // chips, the filters and the overview map follow, since they all start from this list.
  const all = placesOf(id);
  // Quick filters when items have a "group" (What to do: Kids & fun, Beach, Sights & towns); time filters when some place
  // has hours; feature filters, by the list's kind, when some place has one (plan.js listOf, listPlan).
  const now0 = new Date();
  const P = listPlan(all, { kind: listOf(sec), labelled: GROUPS, sgroup: st.sgroup[id], openf: st.openf[id], featf: st.featf[id] }, sorted, now0);
  const { groups, gsel, timed, ofsel, byGroup, feats, fsel, byFeat, nNow, nLater, list: l, k3 } = P;
  // The time and feature filters, one quiet group (README rules 8 and 12): "Open now" and "Opens later today" only when
  // they hold a place, then the features. A chosen filter is tapped again to clear it, so there is no "Any time".
  const tchips = timed ? [['now', 'f_openNow', nNow, 'green'], ['later', 'f_openLater', nLater, 'blue']].filter(([, , n]) => n).map(([k, key, n, c]) => `<button class="gchip" data-openf="${k}" data-sec="${id}" aria-pressed="${k === ofsel}" style="--cc:var(--${c})">${esc(t(key))}<span class="n">${n}</span></button>`) : [];
  const fchips = feats.map(k => `<button class="gchip" data-featf="${k}" data-sec="${id}" aria-pressed="${fsel.includes(k)}">${esc(t('ff_' + k))}<span class="n">${byGroup.filter(FEATS[k]).length}</span></button>`);
  const filters = tchips.length || fchips.length ? `<div class="gchips fchips" role="group">${tchips.join('')}${fchips.join('')}</div>` : '';
  const toneOf = g => GROUPS[g] || all.find(s => s.group === g)?.tone;
  const gchips = groups.length > 1 ? `<div class="gchips" role="group">${['all', ...groups].map(g => `<button class="gchip" data-sgroup="${g}" data-sec="${id}" aria-pressed="${g === gsel}"${g !== 'all' && toneOf(g) ? ` style="--cc:var(--tone-${toneOf(g)})"` : ''}>${esc(t('g_' + g))}<span class="n">${g === 'all' ? all.length : all.filter(s => s.group === g).length}</span></button>`).join('')}</div>` : '';
  V.dataset.secf = gsel + '|' + ofsel;
  const now = new Date();
  // The card the list shows first ("highlight" in sections.json), e.g. the bar next door: on top of the page, and its green
  // pin on the list's small map (modules/highlights, README rule 13).
  const hl = pageCard(sec.highlight);
  // The small map and the choice of distance only when some place of the list has a pin (README rule 31): a list of places
  // with no position (the maker's sample guide's) shows neither an empty map nor a switch that changes nothing.
  const first = mapPin(sec.highlight);   // the card the list shows first, its green pin (modules/highlights, README rule 13)
  const pinned = anyPinned(all) || first.length > 0;
  // Food delivery apps (README rule 36): Eat and drink only, after the highlight and before the map, the filters and the
  // list; a quiet heading and one row per app in Getting around's look for its ride apps (ui.js optRow), a bag (food
  // brought to the door, not a phone: it read as a call) in the section's colour. A guide without them: nothing, the page as before.
  const dl = dlShown(listOf(sec), sec.data);
  const cc = `var(--c-${sec.color || sec.id})`;   // the section's colour, as its rows' (ui.js catStyle)
  const dlv = dl.length ? `<div class="mlist dlv"><h3 class="mgh">${esc(t('deliveryH'))}</h3>${dl.map(a => optRow(BAG.replace('<svg ', '<svg width="22" height="22" '), cc, String(a.name), [t('deliverySub')], '',
    `<div class="actions"><a class="btn primary" href="${esc(a.link)}" target="_blank" rel="noopener">${esc(t('openApp', { name: a.name }))}</a></div>`)).join('')}</div>` : '';
  const body = all.length ? `${hl}${dlv}${pinned ? `<a class="pl-map secmap" href="#map" data-mapcat="${esc(all[0].cat)}" aria-label="${esc(t('openMap'))}"><div id="secmap"></div><span class="pl-map-cta">${ICON.pin}${esc(t('openMap'))}</span></a>` : ''}
      ${gchips}${filters}${anyPinned(all) ? sortRow({ small: true }) : ''}
      ${l.length ? `<div class="mlist">${l.map((m, i) => (i === k3 ? `<h3 class="mgh">${esc(t('f_noHours'))}</h3>` : '') + row(m, { date: now, live: true, gcard: true, words: true })).join('')}</div>` : `<p class="empty">${esc(t('f_noneOpen'))}</p>`}` : `${dlv}<div class="empty">${esc(t('soon'))}</div>`;
  // The list's map: kept as is when only the status refreshes (the same list, the same filters), redrawn otherwise.
  const oldMap = V.dataset.sec === id ? V.querySelector('#secmap') : null;
  sectionFrame(V, sec, body);
  const box = V.querySelector('#secmap');
  if (box && oldMap && prevF === V.dataset.secf) box.replaceWith(oldMap);
  else if (box) { const gs = (V.dataset.secf || '').split('|')[0];
    overviewMap(box, pinsOf(id, gs).concat(first)); }
}
