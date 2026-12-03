// The rubbish page: tonight's bins, how it works at the house, the containers, the week, what goes where, a missed day
// (README.md, "The page").
import { t, tx } from '../../i18n.js';
import { GARBAGE, FRACTIONS, plan, collectedOn, binName, binIn, mainOf, DAILY, CONTAINERS_ONLY, ALL_DAILY, CENTRE, PLACES, dailySaid, colorOf, collectHour } from './data.js';
import { anyTime } from './plan.js';
import { dayName, cap } from '../../schedule.js';
import { esc, ICON, row } from '../../ui.js';
import { miniMap } from '../map/index.js';

// The bins that go out every evening (README.md, rule 5) are stated once instead of repeated everywhere; the line's bin is
// the first daily kind's colour.
const pill = f => `<span class="gpill"><i class="gdot" style="background:${colorOf(f)}"></i>${esc(tx(f.name))}</span>`;
// With the bins' own articles (rule 20), a full sentence per bin: "The red bin (sanitary textiles) goes out every evening."
const dailyLine = () => { const w = dailySaid();
  return `<p class="gred" style="--wc:${colorOf(DAILY[0])}"><span class="gbin sm"></span>${esc(w.said ? w.said.map(s => t('gDailyGoes', { bin: s })).join(' ') : t('gDailyNote', { bins: w.note }))}</p>`; };
// Under a bin's picture, where the kind goes: the guide's own words when it has them ("in the small brown bin", rule 20),
// else the bin's name and no more (rule 16: no article, no gender); ", every evening" for a daily one. A bin the guide gives
// no name says only what goes in it (rule 8).
const putItem = f => { const said = binIn(f) || cap(binName(f));
  return `<li style="--wc:${colorOf(f)}"><span class="gbin"></span>
  <span><b>${esc(tx(f.name))}</b>${said ? `<small>${esc(f.daily ? t('gBinDaily', { bin: said }) : said)}</small>` : ''}</span></li>`; };

// The line under a kind's name: its days, or "Any time" for a kind with no day when the guide says where it goes (there).
function header(f, there) {
  if (f.inside) return cap(binName(f));   // kept in the house: where (rule 18), never a day
  if (!f.d.length) return there ? t('gAnyTime') : '';
  if (f.d.length === 7) return t('gEveryDay');
  return f.d.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(x => cap(dayName(x, 'short'))).join(', ');
}

export function page(V) {
  const now = new Date();
  const p = plan(now);
  const main = mainOf(p.list);
  const spot = PLACES.spot;
  const back = mainOf(p.collectedToday);

  // Only what goes out this evening (13 Nov 2026): with nothing to take out (never so with a daily bin), the header says
  // so and no more; the week below shows the days to come.
  const out = [...main, ...DAILY];
  const hero = `<section class="ghero${out.length ? '' : ' none'}">
    <div class="ghero-hd"><b>${esc(out.length ? t(p.mode === 'now' ? 'gNow' : 'gTonight', { time: collectHour() }) : t('gNoneTonight'))}</b>
      ${out.length ? `<span class="sub2">${esc(t('gForMorning', { day: dayName(p.day) }))}</span>` : ''}</div>
    ${out.length ? `<ul class="gput">${out.map(putItem).join('')}</ul>` : ''}
    ${back.length ? `<p class="gnote">${esc(t('gBringBack', { list: back.map(f => tx(f.name)).join(', ') }))}</p>` : ''}
  </section>`;

  const steps = `<section class="gsec"><h3 class="section-h">${esc(t('gHow'))}</h3>
    <ol class="gsteps">${GARBAGE.steps.map(s => `<li>${esc(tx(s))}</li>`).join('')}</ol></section>`;

  // Containers guests can use (from the host): where they are, what each takes, a map link when there is one.
  const maps = c => c.map || (c.lat != null ? `https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}` : '');
  const cont = (GARBAGE.containers || []).filter(c => tx(c.where) || maps(c));   // what they take with no place to find them says nothing
  // A place with a pin (the host's, placed on the maker's map, or read from a long Google Maps link at the build) shows it
  // on a small map, the look of the lists' maps; a tap opens the pin in the guest's maps app. A link with no position
  // known keeps its button; neither, and the card is the host's words and the kinds, with no map and no hole.
  const pinned = c => Number.isFinite(c.lat) && Number.isFinite(c.lng) && !!(c.lat || c.lng);
  const containers = cont.length ? `<section class="gsec"><h3 class="section-h">${esc(t('gWhere'))}</h3>
    <div class="list">${cont.map((c, i) => `<article class="card gcont">
      ${tx(c.where) ? `<div class="note">${esc(tx(c.where))}</div>` : ''}
      ${(c.takes || []).length ? `<div class="gpills">${(c.takes || []).map(id => FRACTIONS.find(f => f.id === id)).filter(Boolean).map(pill).join('')}</div>` : ''}
      ${pinned(c) ? `<a class="pl-map gcmap" href="${esc(maps(c))}" target="_blank" rel="noopener" aria-label="${esc(t('openInMaps'))}"><div data-gcmap="${i}"></div><span class="pl-map-cta">${ICON.pin}${esc(t('openMap'))}</span></a>`
        : maps(c) ? `<div class="actions"><a class="btn" href="${esc(maps(c))}" target="_blank" rel="noopener">${ICON.pin}${esc(t('openMap'))}</a></div>` : ''}
    </article>`).join('')}</div></section>` : '';

  // Rows: the evening you put out, then the morning it is collected.
  // Every kind collected at the house goes out every evening: the one line says it all, no seven equal rows (rule 17).
  const order = [1, 2, 3, 4, 5, 6, 0];
  const week = `<section class="gsec"><h3 class="section-h">${esc(t('gWeek'))}</h3><p class="lead">${esc(collectHour() ? t('gWeekLead', { time: String(GARBAGE.collectionTime || '').replace(/^0(\d)/, '$1') }) : t('gWeekLeadNoTime'))}</p>
    ${DAILY.length ? dailyLine() : ''}
    ${ALL_DAILY ? '' : `<div class="gweek">${order.map(d => {
      const ev = (d + 6) % 7;
      const isNext = d === p.day;
      const list = mainOf(collectedOn(d));
      return `<div class="grow${isNext ? ' next' : ''}">
        <div class="gwhen"><b>${esc(t('gEvening', { day: cap(dayName(ev)) }))}</b><small>${esc(t('gMorningOf', { day: dayName(d) }))}</small>${isNext ? `<span class="gtag">${esc(t(p.mode === 'now' ? 'today' : 'gTonightTag'))}</span>` : ''}</div>
        <div class="gpills">${list.length ? list.map(pill).join('') : `<span class="sub2">${esc(cap(DAILY.length ? t('gDailyOnly', { bins: dailySaid().only, the: dailySaid().onlyThe }) : t('gNothingDay')))}</span>`}</div></div>`;
    }).join('')}</div>`}</section>`;

  const what = `<section class="gsec"><h3 class="section-h">${esc(t('gWhat'))}</h3>
    <div class="list">${FRACTIONS.map(f => { const there = spot(f.id), when = header(f, anyTime(f.id, { containersOnly: CONTAINERS_ONLY, containers: cont, spot: !!there }));
      // A kind kept in the house has no bin to draw: its line says where it is kept (rule 18).
      return `<article class="card" style="--cc:${colorOf(f)}">
      <div class="hd">${!f.inside ? `<span class="gbin" style="--wc:${colorOf(f)}"></span>` : ''}<div class="hdt"><h3>${esc(tx(f.name))}</h3>${when ? `<span class="sub2">${esc(when)}</span>` : ''}</div></div>
      ${!f.inside && binName(f) ? `<div class="where">${esc(cap(binName(f)))}</div>` : ''}
      <div class="note">${esc(tx(f.examples))}</div>
      ${there ? `<div class="actions"><a class="btn" href="#map/m/${encodeURIComponent(there.id)}">${ICON.pin}${esc(t('onMap'))}</a></div>` : ''}
    </article>`; }).join('')}</div></section>`;

  const missed = `<section class="gsec"><h3 class="section-h">${esc(t('gMissed'))}</h3>
    <p class="note" style="margin:0">${esc(tx(GARBAGE.missed))}</p>
    ${tx(CENTRE) ? `<p class="note" style="margin:0">${esc(tx(CENTRE))}</p>` : ''}
    ${PLACES.rows.length ? `<div class="mlist">${PLACES.rows.map(x => row(x, { date: now, live: true })).join('')}</div>` : ''}</section>`;

  V.innerHTML = `<div class="wrap gpage" style="gap:22px">
    <div><h2 class="title">${esc(t('garbage'))}</h2><p class="lead">${esc(t(CONTAINERS_ONLY ? 'gLeadContainers' : 'gLead'))}</p></div>
    ${CONTAINERS_ONLY ? '' : hero}${steps}${containers}${CONTAINERS_ONLY ? '' : week}${what}${missed}</div>`;
  cont.forEach((c, i) => { if (pinned(c)) miniMap(V.querySelector(`[data-gcmap="${i}"]`), c.lng, c.lat, true); });   // close up: guests walk there
}
