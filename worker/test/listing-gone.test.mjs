// A listing taken down or made private sends a browser to the site's first page, a search or the sign-in: the listing
// reader must not write a draft from that page (onboarding-site/netlify/functions/listing.mjs, landedElsewhere).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { landedElsewhere } from '../../onboarding-site/netlify/functions/listing.mjs';

test('the listing itself, on the same site or its local one, is the listing', () => {
  assert.equal(landedElsewhere('https://www.airbnb.com/rooms/12345678', 'https://www.airbnb.es/rooms/12345678?locale=es'), false);
  assert.equal(landedElsewhere('https://abnb.me/AbCdEf', 'https://www.airbnb.com/rooms/12345678'), false);
  assert.equal(landedElsewhere('https://www.booking.com/hotel/es/casa.html', 'https://www.booking.com/hotel/es/casa.es.html?aid=1'), false);
  assert.equal(landedElsewhere('https://www.vrbo.com/1234567', 'https://www.vrbo.com/en-gb/p1234567'), false);
});
test('the first page, a search or the sign-in is not the listing', () => {
  assert.equal(landedElsewhere('https://www.airbnb.com/rooms/12345678', 'https://www.airbnb.com/'), true);
  assert.equal(landedElsewhere('https://www.airbnb.com/rooms/12345678', 'https://www.airbnb.com/s/Barcelona/homes'), true);
  assert.equal(landedElsewhere('https://www.airbnb.com/rooms/12345678', 'https://www.airbnb.com/login?redirect_url=%2Frooms%2F12345678'), true);
  assert.equal(landedElsewhere('https://www.booking.com/hotel/es/casa.html', 'https://www.booking.com/searchresults.html?ss=Sitges'), true);
  assert.equal(landedElsewhere('https://www.booking.com/hotel/es/casa.html', 'https://www.booking.com/index.es.html'), true);
});
test('no final address: nothing is refused', () => {
  assert.equal(landedElsewhere('https://www.airbnb.com/rooms/12345678', undefined), false);
  assert.equal(landedElsewhere('https://www.airbnb.com/rooms/12345678', ''), false);
});
