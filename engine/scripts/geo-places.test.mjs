// A place with no position (engine/src/geo.js findable, anyPinned; modules/places/README.md rule 31, modules/markets/README.md
// rule 21; 2 Dec 2026, for the maker's sample guide): Directions and Google Maps only for a place a guest can be led to, the
// small map and the choice of distance only for a list with a pin. geo.js reads the guest's position (state.js) and the
// language (i18n.js), which only Vite can load: small stand-ins take their place. Nothing is written.
//   node --test engine/scripts/geo-places.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const STUB = { './state.js': 'export const st = { me: null };', './i18n.js': 'export const lang = "en";' };
const url = spec => 'data:text/javascript,' + encodeURIComponent(STUB[spec]);
registerHooks({ resolve: (spec, ctx, next) => (/\/engine\/src\/geo\.js$/.test(ctx.parentURL || '') && STUB[spec] ? { url: url(spec), shortCircuit: true } : next(spec, ctx)) });
const { findable, anyPinned, gDir, gSearch } = await import('../src/geo.js');

const name = { en: 'The bakery on the square' };

test('findable: a place with a pin, a Google id, a link or a town can be led to; a name alone cannot', () => {
  assert.equal(findable({ name, lat: 41.2, lng: 1.5 }), true);                       // Ca La Kimberly's places: a position
  assert.equal(findable({ name, nomap: true, gid: 'ChIJ123' }), true);                // a position past its 30 days: by its id
  assert.equal(findable({ name, nomap: true, gmaps: 'https://www.google.com/maps/search/?api=1&query=x' }), true);   // the maker's own places
  assert.equal(findable({ name, nomap: true, town: 'Calafell' }), true);              // by name and town
  assert.equal(findable({ name, nomap: true }), false);                               // the sample guide's
  assert.equal(findable({ name, nomap: true, town: '' }), false);
});

test('the links themselves are unchanged for a place that can be found', () => {
  assert.match(gDir({ name, lat: 41.2, lng: 1.5 }), /destination=41\.2,1\.5$/);
  assert.match(gDir({ name, nomap: true, town: 'Calafell' }), /destination=The%20bakery%20on%20the%20square%2C%20Calafell$/);
  assert.match(gSearch({ name, nomap: true, gid: 'ChIJ123' }), /query_place_id=ChIJ123$/);
});

test('anyPinned: a list with one place that has a pin has its map; a list of places with none, or an empty list, has none', () => {
  assert.equal(anyPinned([{ nomap: true }, { lat: 1, lng: 2 }]), true);
  assert.equal(anyPinned([{ nomap: true }, { nomap: true }]), false);
  assert.equal(anyPinned([]), false);
});
