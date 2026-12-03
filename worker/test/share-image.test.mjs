// The picture a shared link shows (3 Dec 2026, the audit's gap 8; engine/src/modules/look/README.md rule 15): what the
// editor writes in site.shareImage (the cover's file, the logo's, or a picture the host uploaded, guide/u-<...>.jpg) is the
// og:image the link-preview edge function gives a messaging app's robot, from the guide's own storage; a guide with none
// shows its logo, as before. The function is run here with a faked database: nothing reaches the network.
//   node --test 'worker/test/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SITE = join(resolve(dirname(fileURLToPath(import.meta.url)), '../..'), 'onboarding-site');
const mod = await import(pathToFileURL(join(SITE, 'netlify/edge-functions/guide-preview.js')).href);
const BASE = 'https://store.test/guide-assets/abc/';
const PAGE = '<title>Guest guide</title><meta name="description" content=""><meta property="og:title" content=""><meta property="og:description" content=""><meta property="og:image" content="">';

async function imageFor(site) {
  const was = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ content: { site: { name: 'Casa', description: 'd', ...site }, assetBase: BASE } }));
  try {
    const res = await mod.default(new Request('https://hellohouse.guide/casa-test', { headers: { 'user-agent': 'WhatsApp/2.0' } }), { next: async () => new Response(PAGE, { headers: { 'content-type': 'text/html' } }) });
    return ((await res.text()).match(/<meta property="og:image" content="([^"]*)">/) || [])[1];
  } finally { globalThis.fetch = was; }
}

test('the link\'s picture: the cover, the logo or the host\'s own upload, from the guide\'s storage; none: the logo', async () => {
  assert.equal(await imageFor({ shareImage: 'house.jpg', logo: 'logo-head.png' }), BASE + 'house.jpg');
  assert.equal(await imageFor({ shareImage: 'logo-x.png', logo: 'logo-x.png' }), BASE + 'logo-x.png');
  assert.equal(await imageFor({ shareImage: 'guide/u-mx811jtvxmq.jpg', logo: 'logo-head.png' }), BASE + 'guide/u-mx811jtvxmq.jpg');
  assert.equal(await imageFor({ logo: 'logo-y.png' }), BASE + 'logo-y.png');
  assert.equal(await imageFor({ shareImage: 'https://elsewhere.test/a.jpg' }), 'https://elsewhere.test/a.jpg');
});
