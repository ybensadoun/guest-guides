// The rubbish page: tonight's bins, how it works at the house, the containers, the week, what goes where, a missed day
// (README.md, "The page").
import { t, tx } from '../../i18n.js';
import { GARBAGE, MAP_ITEMS } from '../../content.js';
import { FRACTIONS, plan, collectedOn, binName, isRed, mainOf, CONTAINERS_ONLY, collectHour } from './data.js';
import { anyTime } from './plan.js';
import { dayName, cap } from '../../schedule.js';
import { esc, ICON, row } from '../../ui.js';
import { miniMap } from '../map/index.js';

// The red bin (sanitary) goes out every evening, so it is stated once instead of repeated everywhere.
const RED = FRACTIONS.find(isRed);
const pill = f => `<span class="gpill"><i class="gdot" style="background:var(--w-${f.id})"></i>${esc(tx(f.name))}</span>`;
const redLine = key => `<p class="gred" style="--wc:var(--w-sanitary)"><span class="gbin sm"></span>${esc(t(key))}</p>`;
// A bin the guide gives no name says only what goes in it: never "in the" with nothing after.
const putItem = f => `<li style="--wc:var(--w-${f.id})"><span class="gbin"></span>
  <span><b>${esc(tx(f.name))}</b>${binName(f) ? `<small>${esc(t(isRed(f) ? 'gInEvery' : 'gIn', { bin: binName(f) }))}</small>` : ''}</span></li>`;

// The line under a kind's name: its days, or "Any time" for a kind with no day when the guide says where it goes (there).
function header(f, there) {
  if (f.bin === 'kitchen') return t('gKitchen');
  if (!f.d.length) return there ? t('gAnyTime') : '';
  if (f.d.length === 7) return t('gEveryDay');
  return f.d.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(x => cap(dayName(x, 'short'))).join(', ');
}

export function page(V) {
  const now = new Date();
  const p = plan(now);
  const main = mainOf(p.list);
  const spot = id => MAP_ITEMS.find(m => m.section === 'garbage' && m.id.endsWith('-' + id));
  const glass = spot('glass'), deix = spot('deixalleria');
  const back = mainOf(p.collectedToday);

  // Only what goes out this evening (13 Nov 2026): with nothing to take out (never so with a daily red bin), the header
  // says so and no more; the week below shows the days to come.
  const out = [...main, ...(RED ? [RED] : [])];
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
  const order = [1, 2, 3, 4, 5, 6, 0];
  const week = `<section class="gsec"><h3 class="section-h">${esc(t('gWeek'))}</h3><p class="lead">${esc(collectHour() ? t('gWeekLead', { time: String(GARBAGE.collectionTime || '').replace(/^0(\d)/, '$1') }) : t('gWeekLeadNoTime'))}</p>
    ${RED ? redLine('gRedNote') : ''}
    <div class="gweek">${order.map(d => {
      const ev = (d + 6) % 7;
      const isNext = d === p.day;
      const list = mainOf(collectedOn(d));
      return `<div class="grow${isNext ? ' next' : ''}">
        <div class="gwhen"><b>${esc(t('gEvening', { day: cap(dayName(ev)) }))}</b><small>${esc(t('gMorningOf', { day: dayName(d) }))}</small>${isNext ? `<span class="gtag">${esc(t(p.mode === 'now' ? 'today' : 'gTonightTag'))}</span>` : ''}</div>
        <div class="gpills">${list.length ? list.map(pill).join('') : `<span class="sub2">${esc(cap(t(RED ? 'gRedOnly' : 'gNothingDay')))}</span>`}</div></div>`;
    }).join('')}</div></section>`;

  const what = `<section class="gsec"><h3 class="section-h">${esc(t('gWhat'))}</h3>
    <div class="list">${FRACTIONS.map(f => { const when = header(f, anyTime(f.id, { containersOnly: CONTAINERS_ONLY, containers: cont, spot: !!spot(f.id) }));
      return `<article class="card" style="--cc:var(--w-${f.id})">
      <div class="hd">${f.bin !== 'kitchen' ? `<span class="gbin" style="--wc:var(--w-${f.id})"></span>` : ''}<div class="hdt"><h3>${esc(tx(f.name))}</h3>${when ? `<span class="sub2">${esc(when)}</span>` : ''}</div></div>
      ${f.bin !== 'kitchen' && binName(f) ? `<div class="where">${esc(cap(binName(f)))}</div>` : ''}
      <div class="note">${esc(tx(f.examples))}</div>
      ${f.id === 'glass' && glass ? `<div class="actions"><a class="btn" href="#map/m/${encodeURIComponent(glass.id)}">${ICON.pin}${esc(t('onMap'))}</a></div>` : ''}
    </article>`; }).join('')}</div></section>`;

  const missed = `<section class="gsec"><h3 class="section-h">${esc(t('gMissed'))}</h3>
    <p class="note" style="margin:0">${esc(tx(GARBAGE.missed))}</p>
    ${GARBAGE.deixalleria ? `<p class="note" style="margin:0">${esc(tx(GARBAGE.deixalleria))}</p>` : ''}
    ${deix ? `<div class="mlist">${row(deix, { date: now, live: true })}</div>` : ''}</section>`;

  V.innerHTML = `<div class="wrap gpage" style="gap:22px">
    <div><h2 class="title">${esc(t('garbage'))}</h2><p class="lead">${esc(t(CONTAINERS_ONLY ? 'gLeadContainers' : 'gLead'))}</p></div>
    ${CONTAINERS_ONLY ? '' : hero}${steps}${containers}${CONTAINERS_ONLY ? '' : week}${what}${missed}</div>`;
  cont.forEach((c, i) => { if (pinned(c)) miniMap(V.querySelector(`[data-gcmap="${i}"]`), c.lng, c.lat, true); });   // close up: guests walk there
}
