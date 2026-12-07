#!/usr/bin/env node
// The daily live check from the server (7 Dec 2026, "we are told when something breaks"): what a host or a guest meets
// first still works, looked at from outside, as they would.
//   a. the maker's page (hellohouse.guide) answers 200 and says "Hello House Guide";
//   b. up to 3 published guides answer 200 at hellohouse.guide/<slug>;
//   c. no guide waits in "queued" or "generating" for more than 2 hours (a build or the builder's research that died
//      without a word);
//   d. only when CHECK_LISTING holds a listing's address: the listing function's first stage (stage "page": the page read,
//      no writing assistant, nothing paid; onboarding-site/src/start.js asks it the same way) gives a title and a photo.
// Every point that fails is one line. Dry by default, like the other scripts: it prints what it found. --apply also tells
// the owner when at least one point failed (worker/alert.mjs, live_check, one problem for all the lines).
//   node worker/live-check.mjs            look and print
//   node worker/live-check.mjs --apply    look, print, and tell (the timer guide-worker-livecheck, daily at 7:10)
// Settings from the environment, as the worker's: SUPABASE_URL, SUPABASE_SERVICE_KEY; MAKER_URL (default
// https://hellohouse.guide); CHECK_LISTING (optional). Each request has 10 seconds. It never throws.
// Tests: worker/test/alert.test.mjs (liveCheck with fakes).
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { problem, restFromEnv } from './alert.mjs';

export const STUCK_HOURS = 2, TIMEOUT_MS = 10000;

// The check itself, with what it talks to handed in. Returns { failed: [lines], seen: [lines] }.
export async function liveCheck({ rest, fetch: fetchImpl = globalThis.fetch, base = 'https://hellohouse.guide', listing = '', now = () => Date.now(), timeout = TIMEOUT_MS } = {}) {
  const failed = [], seen = [], root = String(base).replace(/\/$/, '');
  const get = (url, init = {}) => fetchImpl(url, { redirect: 'follow', ...init, signal: AbortSignal.timeout(timeout) });
  const why = e => (e && (e.name === 'TimeoutError' ? `no answer within ${timeout / 1000} s` : e.message)) || String(e);
  // a. The maker's page.
  try { const r = await get(root + '/'), t = r.ok ? await r.text() : '';
    if (r.status !== 200) failed.push(`The maker's page ${root}/ answered ${r.status}.`);
    else if (!t.includes('Hello House Guide')) failed.push(`The maker's page ${root}/ answered, but without the words "Hello House Guide".`);
    else seen.push(`The maker's page answers.`); }
  catch (e) { failed.push(`The maker's page ${root}/ did not answer: ${why(e)}.`); }
  // b. Published guides.
  try {
    const rows = (await rest('/rest/v1/guides?select=slug&status=eq.published&order=updated_at.desc&limit=3')) || [];
    if (!rows.length) seen.push('No published guide to open.');
    for (const { slug } of rows) {
      if (!slug) continue;
      try { const r = await get(`${root}/${encodeURIComponent(slug)}`); await r.text().catch(() => '');
        if (r.status !== 200) failed.push(`The guide ${root}/${slug} answered ${r.status}.`); else seen.push(`The guide ${slug} answers.`); }
      catch (e) { failed.push(`The guide ${root}/${slug} did not answer: ${why(e)}.`); }
    }
  } catch (e) { failed.push(`The published guides could not be read from the database: ${why(e)}.`); }
  // c. Builds that wait too long.
  try {
    const since = new Date(now() - STUCK_HOURS * 3600e3).toISOString();
    const rows = (await rest(`/rest/v1/guides?select=slug,status,updated_at&status=in.(queued,generating)&updated_at=lt.${since}`)) || [];
    for (const g of rows) failed.push(`The guide ${g.slug || '(no address yet)'} has been "${g.status}" since ${g.updated_at}: more than ${STUCK_HOURS} hours.`);
    if (!rows.length) seen.push(`No build waiting more than ${STUCK_HOURS} hours.`);
  } catch (e) { failed.push(`The builds waiting could not be read from the database: ${why(e)}.`); }
  // d. The listing read, its first stage only.
  if (listing) {
    try { const r = await get(root + '/api/listing', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: listing, stage: 'page', lang: 'en' }) });
      const d = await r.json().catch(() => ({}));
      const photos = Array.isArray(d.photos) ? d.photos.length : 0;
      if (r.status !== 200 || !d.ok) failed.push(`Reading the test listing failed: ${r.status} ${String(d.message || d.need || '').slice(0, 160)}`.trim() + '.');
      else if (!d.title || !photos) failed.push(`Reading the test listing gave ${d.title ? 'a title' : 'no title'} and ${photos} photo(s).`);
      else seen.push(`The test listing reads: a title and ${photos} photo(s).`); }
    catch (e) { failed.push(`Reading the test listing did not answer: ${why(e)}.`); }
  } else seen.push('No test listing set (CHECK_LISTING): its reading is not checked.');
  return { failed, seen };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const odd = process.argv.slice(2).filter(x => x !== '--apply');
  if (odd.length) { console.error(`Unknown option: ${odd.join(' ')}\nnode worker/live-check.mjs [--apply]   no option looks and prints; --apply also tells the owner when something failed.`); process.exit(2); }
  const APPLY = process.argv.includes('--apply');
  let code = 0;
  try {
    const { failed, seen } = await liveCheck({ rest: restFromEnv(process.env), base: process.env.MAKER_URL || 'https://hellohouse.guide', listing: (process.env.CHECK_LISTING || '').trim() });
    for (const l of seen) console.log('ok   ' + l);
    for (const l of failed) console.log('FAIL ' + l);
    console.log(`${failed.length} point(s) failed${APPLY ? '' : ' (dry run: nobody told, add --apply)'}.`);
    if (failed.length) { code = 1; if (APPLY) await problem('live_check', failed.join('\n')); }
  } catch (e) { console.log('The live check did not run to its end:', e && e.message); code = 1; }
  process.exit(code);
}
