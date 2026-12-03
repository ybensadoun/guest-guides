// The highlights module's rules, with no guide in them (README.md says each rule, who decided it and when): whether a card
// shows on Home today (its season), which icon it takes, and its live status. Pure: data.js binds them to the guide (the
// card's rows of hours read by content.js slots, handed in as slotsOf), and engine/scripts/highlights-plan.test.mjs tests
// them. Only schedule.js is used (hours, statuses, seasons: season.js).
import { statusLabel, closedStatus, seasonStatus, hiddenNow } from '../../schedule.js';

// A card is read as a place (its rows of hours, its season, its tags): closed for the season and opening in more than 30
// days, it is left out of Home and of the list it sits on top of; its page still opens.
export const shownOn = (q, slotsOf, now = new Date()) => !hiddenNow({ ...q, s: slotsOf(q.schedule) }, now);

// The icon a card takes: its "icon" (taxi, train, bus, food, shop, pizza), else its id or the id's first part ("taxi-2"),
// among the icons known; else the shop's.
export const iconKey = (q, known) => [q.icon, q.id, String(q.id || '').split('-')[0]].find(k => k && known[k]) || 'shop';

// The card's live status ({ cls, text, sub }), or null for none. A card with opening hours: open now, else closed with when
// it opens. A season of ours and no hours: only "Closed" and when it opens, out of season, as on its page and in the lists;
// nothing in season, nor for a card with neither.
export function statusOf(q, slotsOf, now) {
  const m = { s: slotsOf(q.schedule), season: q.season };
  if (!m.s.length) return seasonStatus(m, now);
  return statusLabel(m, now) || closedStatus(m, now);
}

// The card a list shows first (README rules 9, 10 and 13; 3 Dec 2026): the card that a section of the host's lists (kind
// "spots": Eat and drink, Things to do, Nightlife) names as its "highlight" in sections.json. One fact said once: it is drawn
// on top of that list's page, it is the green pin of that list's small map, and it is a point of the guide's map under that
// section. Nothing is known by a card's id: whichever card a section names is treated the same way.
export const firstOn = (sec, cards) => (sec && sec.kind === 'spots' && sec.status === 'live' && sec.highlight && (cards || []).find(q => q.id === sec.highlight)) || null;

// Its icon on the guide's map, which draws places with the lists' icons (engine/src/ui.js ITEM_ICON): the card's own icon
// (iconKey) by the lists' name for the same drawing (the shop's cup is the lists' "mug", a place to eat their "fork"), else
// the same name (pizza, bus, train); one the lists do not have (todo, nightlife, taxi) is drawn with the section's icon.
export const MAP_ICON = { shop: 'mug', food: 'fork' };
export const mapIconOf = key => MAP_ICON[key] || key;

// Its distance from the house on the lists and the map, in km: what the card holds ("km_from_house", as every place of a
// list), else the rule its own page follows (page.js): under 0.8 km in a straight line a short walk, written 0.1 km (the
// least a list writes; its page says "short walk" instead), else by road, the straight line x 1.3, in whole km. The house's
// position is the guide's own (offset on purpose), never corrected.
export const NEAR_KM = 0.8;
export function cardKm(q, house, hav) {
  const held = q.km_from_house;
  if (held != null && held !== '' && Number.isFinite(+held)) return +held;
  if (!house || typeof house.lat !== 'number' || typeof house.lng !== 'number') return null;
  const raw = hav(house.lat, house.lng, q.lat, q.lng);
  return raw < NEAR_KM ? 0.1 : Math.max(1, Math.round(raw * 1.3));
}

// The points of the guide's map that the cards shown first make, one per list that names a card with a position (not 0, 0;
// not run out: nomap), in the order of sections.json. Named by the card's own name, in the card's own town else the house's
// place (house.name), in a group of its own on the map beside that town (the slug "<town>-bar", the name the first one had,
// kept so that a link to it stays), green, with the card's hours, words and price. known: the cards' icons (icons.js), for
// iconKey. The same shape as the lists' places (places/plan.js readSpots).
export function firstPoints(sections, cards, { house, slots, slug, hav, known }) {
  return (sections || []).flatMap(sec => {
    const q = firstOn(sec, cards);
    if (!q || !q.lat || q.nomap) return [];
    const town = typeof q.town === 'string' && q.town ? q.town : house.name;
    return [{
      id: 'quick-' + q.id, kind: 'spot', section: sec.id, cat: sec.color || sec.id, icon: mapIconOf(iconKey(q, known)), tone: 'green',
      name: q.name, type: q.kind, town, km: cardKm(q, house, hav), lat: q.lat, lng: q.lng, gid: q.gid,
      description: q.what, hours: q.hours, price: q.price, priceNote: q.priceNote, gmaps: q.gmaps, phone: q.phone || undefined, flags: [], tags: [], season: q.season,
      groupKey: town, groupSlug: slug(town) + '-bar', s: slots(q.schedule)
    }];
  });
}
