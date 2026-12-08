#!/usr/bin/env node
// We are told when something breaks (7 Dec 2026). Until then a failed build wrote one log line nobody read, while the
// host's screen said "We have been told." Every problem is now a row in the database (events, kind problem) and, within
// limits, an email to the owner through Resend, the same way the monthly report goes (worker/monthly.mjs).
//   makeAlert({ rest, env, fetch, now, log }) -> problem(what, text, info)
//   info: { guide, owner, slug, more, quiet }. guide and owner go in the row's own columns, slug and more in its data.
// problem never throws and never rejects: a broken alert must not break what it reports on. What fails is logged.
// No email (the row only, data.emailed false) when: ALERTS=0; RESEND_API_KEY or REPORT_EMAIL is not set; info.quiet;
// the same what for the same guide (or both without a guide) was emailed in the last 6 hours; or 10 problems were emailed
// in the last 24 hours. When those rows cannot be read, the email goes anyway: better twice than never.
// The email holds no host email address or other personal data: what happened, the guide's address, the time, the
// technical text and where to look.
//   node worker/alert.mjs <what> <text...>     one problem from a shell (worker/server-update.sh), always exits 0
// Tests: worker/test/alert.test.mjs (fakes for the database and Resend).
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Plain words for each kind of problem: the email's subject and its first line.
export const WORDS = {
  build_failed: 'A guide did not build',
  job_failed: 'A job from the editor failed',
  build_thin: 'A guide was built with parts missing',
  languages_left: 'A guide is still missing texts in some of its languages',
  photos_missing: 'Listing photos did not download',
  build_loop: 'A build stopped three times and was given up',
  requeued: 'A build was put back in the queue',
  worker_crash: 'The worker crashed',
  timer_failed: 'A scheduled job failed',
  update_failed: 'The new worker did not pass its check',
  live_check: 'The daily live check found a problem',
};
export const SAME_HOURS = 6, DAY_MAX = 10;

export function makeAlert({ rest, env = {}, fetch: fetchImpl = globalThis.fetch, now = () => Date.now(), log = () => {} } = {}) {
  const iso = h => new Date(now() - h * 3600e3).toISOString();
  // Whether this one may be emailed: the problems emailed in the last 24 hours, newest first (10 are enough to say no).
  async function mayEmail(what, guide) {
    let rows;
    try { rows = await rest(`/rest/v1/events?select=guide_id,created_at,what:data->>what&kind=eq.problem&data->>emailed=eq.true&created_at=gte.${iso(24)}&order=created_at.desc&limit=${DAY_MAX * 2}`); }
    catch (e) { log('  alert: earlier problems not read, emailing anyway:', e && e.message); return true; }
    rows = Array.isArray(rows) ? rows : [];
    if (rows.length >= DAY_MAX) { log(`  alert: ${DAY_MAX} emails in the last 24 hours, this one only recorded`); return false; }
    const since = now() - SAME_HOURS * 3600e3;
    if (rows.some(r => r.what === what && (r.guide_id || null) === (guide || null) && Date.parse(r.created_at) >= since)) { log(`  alert: ${what} already emailed in the last ${SAME_HOURS} hours, this one only recorded`); return false; }
    return true;
  }
  async function email(what, text, slug) {
    const words = WORDS[what] || what;
    const when = new Date(now()).toLocaleString('en-GB', { timeZone: 'Europe/Madrid', dateStyle: 'medium', timeStyle: 'short' });
    const body = [
      `${words}.`,
      `Guide: ${slug || 'none (not about one guide)'}`,
      `When: ${when} (Madrid time)`,
      '',
      'What the worker said:',
      text || '(nothing)',
      '',
      'Where to look: ssh guide-worker, then the worker\'s log: cd /opt/guest-guides && docker compose -f worker/compose.yaml logs --tail 200 worker (a timer\'s own run: journalctl -u <its service>). Every problem is also in the database: events, kind problem.',
    ].join('\n');
    const r = await fetchImpl('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.REPORT_FROM || 'Hello House Guide <onboarding@resend.dev>', to: [env.REPORT_EMAIL], subject: `Hello House Guide: ${words}${slug ? ` (${slug})` : ''}`, text: body }),
      signal: AbortSignal.timeout(15000) });
    if (r && r.ok) return true;
    const d = r && r.json ? await r.json().catch(() => ({})) : {};   // Resend's own words go to the log only
    log(`  alert: NOT emailed: ${r && r.status} ${String(d.message || d.name || '').slice(0, 200)}`);
    return false;
  }
  return async function problem(what, text, info = {}) {
    try {
      info = info || {};
      const w = String(what || 'unknown'), t = String(text ?? '').slice(0, 2000), guide = info.guide || null, slug = info.slug || null;
      let emailed = false;
      if (!info.quiet && env.ALERTS !== '0' && env.RESEND_API_KEY && env.REPORT_EMAIL) {
        try { if (await mayEmail(w, guide)) emailed = await email(w, t, slug); }
        catch (e) { log('  alert: NOT emailed:', e && e.message); }
      }
      try { await rest('/rest/v1/events', { method: 'POST', body: { kind: 'problem', guide_id: guide, user_id: info.owner || null, data: { what: w, text: t, slug, ...(info.more || {}), emailed } }, headers: { Prefer: 'return=minimal' } }); }
      catch (e) { log('  alert: problem not recorded:', e && e.message); }
      return emailed;
    } catch (e) {
      try { log('  alert: did not work:', e && e.message); } catch (e2) { /* nothing left to tell */ }
      return false;
    }
  };
}

// The database for a script that has no rest of its own: the same settings as the worker (SUPABASE_URL, default the
// project's address, and SUPABASE_SERVICE_KEY), read when called. On the server they are in the environment.
export function restFromEnv(env = process.env, fetchImpl = (...a) => globalThis.fetch(...a)) {
  const url = (env.SUPABASE_URL || 'https://dmoxszfwulolqkgxtxcp.supabase.co').replace(/\/$/, ''), key = env.SUPABASE_SERVICE_KEY;
  return async (path, o = {}) => {
    if (!key) throw new Error('SUPABASE_SERVICE_KEY is not set');
    const r = await fetchImpl(url + path, { method: o.method || 'GET', headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', ...(o.headers || {}) },
      body: o.body === undefined ? undefined : (typeof o.body === 'string' ? o.body : JSON.stringify(o.body)), signal: AbortSignal.timeout(15000) });
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = t; }
    if (!r.ok) throw new Error(`${o.method || 'GET'} ${path.split('?')[0]} -> ${r.status} ${typeof j === 'string' ? j : JSON.stringify(j)}`.slice(0, 400));
    return j;
  };
}

// The default alert, for the timer scripts: the environment as it is when called, global fetch, lines on stderr.
const stamp = (...a) => console.error(new Date().toLocaleString('sv-SE'), ...a);
export const problem = (what, text, info) => makeAlert({ rest: restFromEnv(process.env), env: process.env, fetch: (...a) => globalThis.fetch(...a), log: stamp })(what, text, info);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [what, ...words] = process.argv.slice(2);
  try { const sent = await problem(what || 'unknown', words.join(' ')); stamp(`problem ${what || 'unknown'}: ${sent ? 'emailed' : 'not emailed'}`); } catch (e) { /* never a failure for the caller */ }
  process.exit(0);
}
