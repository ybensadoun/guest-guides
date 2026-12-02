// The map's widget on Home: the bar that opens the map, with how many places it shows today (README.md, "Its look").
// What Home's tile is made of, for tile(key, label, href, meta, live, cls) in views/home.js: its classes are its own, wide
// and never "t-long", so that the map keeps its 23 px title (../README.md, frame rule 4).
import { t } from '../../i18n.js';
import { mapItems } from '../../content.js';

// No place on the map yet (a guide just made, nothing located): the bar says nothing under its title, never "0 places".
export const widget = (now = new Date()) => { const n = mapItems(now).length; return { label: t('mapTile'), href: '#map', meta: n ? t('nPlaces', { n }) : '', live: false, cls: 'wide s-wide' }; };
