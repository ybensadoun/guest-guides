#!/usr/bin/env node
// The monthly run on the server (docs/plan-worker-on-server.md, "The monthly check in the cloud"), started by the timer
// guide-worker-monthly (worker/systemd) on the 1st at 9:00: the check of every published guide with our own sources
// (worker/check-guides.mjs: its website, our open directory; Google and Claude are not asked), its notes applied; automatic
// events for every guide that has them on; Find more searches queued for Ca La Kimberly (the running worker does them, their
// suggestions wait 14 days in the editor's Find more panels); Spain's public transport stops remade and published
// (worker/transit.mjs, last, never holding up the rest); then one report, saved in the database (events, kind
// monthly_report, for the cloud routine) and emailed to Yohann through Resend.
//   node worker/monthly.mjs                       the whole run
//   node worker/monthly.mjs --dry-run             the checks without writing, nothing queued, nothing saved; no email unless --email
//   node worker/monthly.mjs --steps check,find    only some steps (check, events, find, transit); --email sends the report even in a dry run
//   node worker/monthly.mjs --dry-run --steps find --email   a test of the email that asks Google and Claude nothing
// Settings (the worker's env file): RESEND_API_KEY and REPORT_EMAIL (no email without them), REPORT_FROM (default Resend's own
// sender, which only delivers to the Resend account's address), MONTHLY_USD (the Claude day limit for this run's events
// search, default 30), MONTHLY_FIND (the addresses of the guides that get Find more searches, with commas; none set: no
// guide gets them. The code names no guide).
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { planOfGuide } from './plans.mjs';   // does the house's plan include this paid work (the one table, engine/src/plans.json)
import { problem } from './alert.mjs';   // a step that stopped in a real run is told to the owner (worker/alert.mjs, timer_failed)

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '..');
// An option it does not know stops it before anything runs: a run with no option is the whole run, Claude included.
const KNOWN = new Set(['--dry-run', '--email', '--steps']), odd = process.argv.slice(2).filter((x, i, all) => x.startsWith('-') ? !KNOWN.has(x) : all[i - 1] !== '--steps');
if (odd.length) { console.error(`Unknown option: ${odd.join(' ')}\nnode worker/monthly.mjs [--dry-run] [--steps check,events,find] [--email]`); process.exit(2); }
const env = { ...process.env };
for (const f of [resolve(HERE, '.env.local'), resolve(ROOT, '.env')]) if (existsSync(f))
  for (const l of readFileSync(f, 'utf8').split('\n')) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^['"]|['"]$/g, ''); }
const URL_ = (env.SUPABASE_URL || 'https://dmoxszfwulolqkgxtxcp.supabase.co').replace(/\/$/, ''), KEY = env.SUPABASE_SERVICE_KEY;
if (!KEY) { console.error('Missing SUPABASE_SERVICE_KEY.'); process.exit(1); }
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const DRY = process.argv.includes('--dry-run'), EMAIL = !DRY || process.argv.includes('--email');
const STEPS = arg('--steps', 'check,events,find,transit').split(',');
const FIND_FOR = (env.MONTHLY_FIND || '').split(',').map(s => s.trim()).filter(Boolean);
const today = new Date().toISOString().slice(0, 10), log = (...a) => console.log(new Date().toLocaleString('sv-SE'), ...a);

// One of the existing scripts, its whole output kept for the report.
function step(file, args, extraEnv = {}) {
  log('running', file, args.join(' '));
  const r = spawnSync('node', [resolve(HERE, file), ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 3 * 3600e3, env: { ...process.env, ...extraEnv } });
  const out = [(r.stdout || '').trim(), (r.stderr || '').trim()].filter(Boolean).join('\n');
  return { ok: r.status === 0 && !r.error, out: out || (r.error ? r.error.message : ''), status: r.status };
}
const parts = [], sum = { humans: 0, sites: 0, claudeUsd: 0, added: 0, queued: [] }, broke = [];   // broke: the steps that stopped with an error

if (STEPS.includes('check')) {
  const r = step('check-guides.mjs', DRY ? [] : ['--apply']);
  if (!r.ok) broke.push(`the check of the guides (code ${r.status})`);
  for (const m of r.out.matchAll(/, (\d+) for a human/g)) sum.humans += +m[1];
  sum.sites = +((r.out.match(/(\d+) website\(s\) opened in all/) || [])[1] || 0);
  parts.push(`1. Our own check of every published guide: its website, our open directory. Google is not asked; a note for the host on a place, never a change guests see${DRY ? ' (dry run: nothing written)' : ', notes applied'}${r.ok ? '' : ` (it stopped with an error, code ${r.status})`}\n${r.out}`);
}
if (STEPS.includes('events')) {
  const r = step('guide-worker.mjs', ['--refresh-events', ...(DRY ? [] : ['--apply'])], { RESEARCH_USD_PER_DAY: env.MONTHLY_USD || '30', RESEARCH_BUDGET: 'monthly' });
  if (!r.ok) broke.push(`automatic events (code ${r.status})`);
  for (const m of r.out.matchAll(/claude api, .*?about ([\d.]+) USD \(/g)) sum.claudeUsd += +m[1];
  sum.added = (r.out.match(/^\s+\+ /gm) || []).length;   // refresh-events prints one "  + " line per event it adds
  parts.push(`2. Automatic events, next three months${DRY ? ' (dry run: nothing written)' : ''}${r.ok ? '' : ` (it stopped with an error, code ${r.status})`}\n${r.out}`);
}
if (STEPS.includes('find')) {
  const lines = [];
  for (const slug of FIND_FOR) {
    const g = (await (await fetch(`${URL_}/rest/v1/guides?select=id,content->site->languages&slug=eq.${encodeURIComponent(slug)}`, { headers: H })).json())[0];
    if (!g) { lines.push(`${slug}: no such guide`); continue; }
    const plan = await planOfGuide(async p => { const r = await fetch(URL_ + p, { headers: H }); if (!r.ok) throw new Error('http ' + r.status); return r.json(); }, g.id);
    for (const kind of ['find-todo', 'find-markets']) {
      if (!plan.job(kind)) { lines.push(`${slug}: ${kind} is not in the house's plan`); continue; }   // plans.mjs
      if (DRY) { lines.push(`${slug}: ${kind} would be queued`); continue; }
      const r = await fetch(`${URL_}/rest/v1/guide_jobs`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ guide_id: g.id, kind, langs: g.languages || ['en'] }) });
      lines.push(`${slug}: ${kind} ${r.ok ? 'queued' : 'NOT queued (' + r.status + ')'}`); if (r.ok) sum.queued.push(`${slug} ${kind}`);
    }
  }
  if (!FIND_FOR.length) lines.push('No guide is set to get them (MONTHLY_FIND in the worker\'s settings).');
  parts.push(`3. New places: Find more searches (things to do, markets). The worker runs them in the next minutes; their suggestions wait 14 days in the editor (Things to do > Find more, Markets > Find more), to keep or skip.\n${lines.join('\n')}`);
}
// 4. Spain's public transport stops (worker/transit.mjs): the access point's changed files, the stops remade, published to our
// storage. Last, in its own try, with a ceiling of 40 minutes: it never fails or delays the rest of the run.
if (STEPS.includes('transit')) {
  let lines;
  try {
    const { refreshTransit, reportLines, makeStorage } = await import('./transit.mjs');
    const deadline = Date.now() + 40 * 60e3;
    const r = await Promise.race([refreshTransit({ log, env, dry: DRY, storage: DRY ? null : makeStorage({ url: URL_, key: KEY }), deadline }), new Promise(res => setTimeout(() => res(null), 41 * 60e3).unref())]);
    lines = r ? reportLines(r) : ['Public transport stops: not finished within 40 minutes; what is served stays.'];
  } catch (e) { lines = ['Public transport stops: did not run (' + e.message + '); what is served stays.']; }
  parts.push(`4. Public transport stops (metro, tram, bus) for the guides: Spain's open timetables, remade and published to our storage${DRY ? ' (dry run: nothing published)' : ''}\n${lines.join('\n')}`);
}
// 5. What the emails to hosts did in the last 30 days (worker/nudge.mjs): read only, every run.
{
  let lines;
  try { lines = await (await import('./nudge.mjs')).monthlyLines(env); } catch (e) { lines = ['Could not read them (' + e.message + ').']; }
  parts.push(`5. Emails to hosts, last 30 days (welcome, three reminders, live, share; test emails not counted)\n${lines.join('\n')}`);
}
const head = `Monthly check, ${today}${DRY ? ' (dry run)' : ''}\n${sum.humans} line(s) for a human, ${sum.added} automatic event(s) added, ${sum.sites} website(s) opened, no Google request in this run (Find more, queued, locates its suggestions on Google in the worker), Claude about ${sum.claudeUsd.toFixed(2)} USD for the events search.`;
const text = `${head}\n\n${parts.join('\n\n')}\n`;
console.log('\n' + text);

if (!DRY) {
  const r = await fetch(`${URL_}/rest/v1/events`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ kind: 'monthly_report', data: { date: today, text, ...sum } }) });
  log(r.ok ? 'report saved in the database (events, kind monthly_report)' : 'report NOT saved: ' + r.status + ' ' + (await r.text()).slice(0, 200));
}
if (EMAIL && env.RESEND_API_KEY && env.REPORT_EMAIL) {
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.REPORT_FROM || 'Hello House Guide <onboarding@resend.dev>', to: [env.REPORT_EMAIL], subject: `${DRY ? '[test] ' : ''}Monthly check ${today}: ${sum.humans} for you, ${sum.added} events added`, text }) });
  const d = await r.json().catch(() => ({}));   // Resend's own words go to the log only
  log(r.ok ? 'report emailed' : `report NOT emailed: ${r.status} ${String(d.message || d.name || '').slice(0, 200)}`);
} else if (EMAIL) log('no email: RESEND_API_KEY or REPORT_EMAIL is not set');
// The report says it too, but a step that stopped is also a problem of its own (the report may not have gone out).
if (!DRY && broke.length) await problem('timer_failed', `monthly.mjs: ${broke.join(', ')} stopped with an error; the monthly report has the details`);
