// The Local events page (README.md, "Its look"): the next date of each event, soonest first, under the name of its month;
// one that has already started is under this month (plan.js listedMonth). Past dates drop off; an event of today stays
// for the day, the ended ones after the others (plan.js). Above the list, the filters of Things to do, "Great for kids" and
// "Dog friendly", when some upcoming event has one (plan.js eventFilters, README rule 12; the same chips as the lists of
// places, their taps in main.js). Route #s/<id>, as every section's page (views/section.js asks the module, modules/index.js).
import { esc } from '../../ui.js';
import { t, locale } from '../../i18n.js';
import { st } from '../../state.js';
import { sectionFrame } from '../../views/section.js';
import { upcoming, listedMonth, eventFilters } from './plan.js';
import { eventRow } from './row.js';

export function page(V, sec) {
  const fmt = (d, o) => d.toLocaleDateString(locale(), o);
  const now = new Date();
  const F = eventFilters(upcoming(sec.data?.items, now), st.featf[sec.id]);
  // No filter offered: the page as it was before them, byte for byte.
  const chips = F.feats.length ? `<div class="gchips fchips" role="group">${F.feats.map(k => `<button class="gchip" data-featf="${k}" data-sec="${esc(sec.id)}" aria-pressed="${F.fsel.includes(k)}">${esc(t('ff_' + k))}<span class="n">${F.n[k]}</span></button>`).join('')}</div>` : '';
  let month = '';
  // Both filters on and no event has both: one quiet line, in the events' words (not the places' "Try Any time").
  const body = chips + (F.fsel.length && !F.list.length ? `<p class="empty">${esc(t('evNoneBoth'))}</p>` : `<div class="mlist events">${F.list.map(x => {
      const m = fmt(new Date(listedMonth(x, now) + '-01T00:00:00'), { month: 'long', year: 'numeric' });
      const head = m !== month ? `<h3 class="evm">${esc(m.charAt(0).toUpperCase() + m.slice(1))}</h3>` : '';
      month = m;
      return head + eventRow(x.e, x.o, x);
    }).join('')}</div>`);
  sectionFrame(V, sec, body);
}
