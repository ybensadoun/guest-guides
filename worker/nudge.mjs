// Reminder emails to hosts (Yohann, 2 Dec 2026: "as soon as we grab someone's email, if they don't finish the guide, we
// push them to continue it"; BACKLOG item 3). Once a day on the server (timer guide-worker-nudge). Per house:
//   r1, r2, r3   a house saved to an account (the account is made at "Save my guide") and never sent: 1, 3 and 7 days after
//                the house was made, each naming the steps left and with one button back into the maker; never more than three
//   live         the guide was published for the first time (in the last 3 days, a house of the last 30 days): its link
// Nobody gets two emails in one day; a house touched in the last 20 hours gets no reminder that day (the host is at it);
// a reminder whose day is more than 2 days past is skipped (a house older than the job gets nothing); none after a
// house is sent, deleted, or the account said stop (email_prefs, worker/nudge.sql, the unsubscribe page
// onboarding-site/unsubscribe/). The site's owners (table owners) get none. Each email sent is an event (kind
// nudge_email, data { type, test }), so nothing goes twice.
// Test mode until NUDGE_LIVE=1: every email goes to REPORT_EMAIL, its subject saying which host it was for (Resend's own
// sender only delivers to the account's address; hosts need our own domain verified in Resend, then NUDGE_FROM).
//   node worker/nudge.mjs                     dry run: prints who would get what, sends nothing, writes nothing
//   node worker/nudge.mjs --send              sends and records (the timer)
//   node worker/nudge.mjs --preview [lang]    the four emails with a made-up house, to REPORT_EMAIL only (ca, es, fr, en)
// Settings (the worker's env file): RESEND_API_KEY, REPORT_EMAIL, NUDGE_LIVE, NUDGE_FROM (else REPORT_FROM, else Resend's
// own sender), NUDGE_REPLY_TO (where a host's reply lands), MAKER_URL (default https://porta-guides.netlify.app).
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '..');
const DAY = 864e5;
export const LANGS = ['en', 'ca', 'es', 'fr'];   // the maker's languages; a guide in another goes in English
export const SCHEDULE = [['r1', 1], ['r2', 3], ['r3', 7]];   // reminder, days after the house was made
const LATE = 2 * DAY, BUSY = 20 * 3600e3, LIVE_WITHIN = 3 * DAY, LIVE_HOUSE_AGE = 30 * DAY;

// The steps only the host can answer, in the builder's order (FLOW in onboarding-site/src/runtime.js, Nightlife left out:
// off unless switched on), each with the builder's title (translated by onboarding-site/src/i18n/ui.json) and a rough
// "answered" read of the answers, like ANSWERED there. A step marked done (_done) is done.
const has = x => Array.isArray(x) ? x.length > 0 : x && typeof x === 'object' ? Object.keys(x).length > 0 : !!String(x ?? '').trim();
export const STEPS = [
  ['listing', 'Load your listing', a => !!a._draftAt || (!!a._skipStart && has(a.guideName))],
  ['guide', 'Name and languages', a => (a._seen || []).includes('guide') && has(a.slug)],
  ['look', 'The look', () => false],
  ['area', 'Your area', a => has(a.interests)],
  ['nearby', 'Attractions', a => has(a.swipes) || has(a.favDo)],
  ['favourites', 'Eat and drink', a => has(a.favEat)],
  ['rubbish', 'Rubbish', a => has(a.rubbishMode)],
  ['transport', 'Getting around', a => has(a.taxi) || has(a.taxis) || has(a.apps)],
  ['onlyyou', 'Only you know', a => has(a.wifiName) && has(a.wifiPassword) && has(a.arrival)],
];
export function stepsLeft(a = {}) {
  const done = a._done || {};
  return STEPS.filter(([id, , ok]) => !done[id] && !ok(a)).map(([id, title]) => ({ id, title }));
}

const lang = a => LANGS.includes(a.sourceLang) ? a.sourceLang : 'en';
const unsent = g => g.status === 'draft' && !(g.answers || {})._sentAt;

// What one house is due today, or null. sent: the types already sent for this house (in this mode).
export function due(g, now, sent) {
  const made = Date.parse(g.created_at), a = g.answers || {};
  if (g.status === 'published') {
    const at = Date.parse(a._sentAt || g.finished_at || g.updated_at);
    return !sent.has('live') && now - made < LIVE_HOUSE_AGE && now - at < LIVE_WITHIN ? 'live' : null;
  }
  if (!unsent(g) || now - Date.parse(g.updated_at) < BUSY) return null;
  for (const [type, days] of [...SCHEDULE].reverse()) {   // the latest one that is due
    const at = made + days * DAY;
    if (now < at) continue;
    if (sent.has(type) || now - at > LATE) return null;   // already sent, or too late: never one before it after it
    return type;
  }
  return null;
}

// Everyone's emails for today. users: [{ id, email }]; guides: rows; events: [{ guide_id, user_id, data, created_at }];
// stop: Set of user ids who unsubscribed or own the site. One email per account a day: published first, then the house
// most recently touched.
export function plan({ users, guides, events, stop, now, test }) {
  const sentFor = new Map(), today = new Set();
  for (const e of events) {
    if (!!(e.data || {}).test !== !!test) continue;
    if (!sentFor.has(e.guide_id)) sentFor.set(e.guide_id, new Set());
    sentFor.get(e.guide_id).add((e.data || {}).type);
    if (now - Date.parse(e.created_at) < 20 * 3600e3) today.add(e.user_id);
  }
  const byId = new Map(users.map(u => [u.id, u])), out = [];
  const order = [...guides].sort((x, y) => (y.status === 'published') - (x.status === 'published') || Date.parse(y.updated_at) - Date.parse(x.updated_at));
  for (const g of order) {
    const u = byId.get(g.owner);
    if (!u || !u.email || stop.has(u.id) || today.has(u.id)) continue;
    const type = due(g, now, sentFor.get(g.id) || new Set());
    if (!type) continue;
    today.add(u.id);
    out.push({ type, user: u, guide: g });
  }
  return out;
}

// The words. One table, four languages; French with its no-break spaces (U+202F before ? ! ;, U+00A0 before :).
const W = {
  en: {
    r1s: '{house}: {n} steps to finish your guide', r1s0: '{house}: your guide is ready to publish',
    r1: 'Your guide for {house} is saved in your account. {n} steps are left before guests can use it: {list}.\n\nEach takes a minute or two. Everything else is already filled in for you.',
    r1z: 'Your guide for {house} is saved in your account, and everything is filled in. One step left: publish it, then share the link with your guests.',
    r2s: '{house}: your guests\' guide is waiting', r2: 'Your guide for {house} is still a draft. Next: {first}. {n} steps to go, then publish it and send the link to your guests before they arrive.',
    r3s: 'Last reminder: your guide for {house}', r3: 'This is our last reminder. Your draft for {house} stays in your account, so you can finish it whenever you like. Steps left: {list}.',
    r2z: 'Your guide for {house} is still a draft, and everything is filled in. One step left: publish it, then send the link to your guests before they arrive.',
    r3z: 'This is our last reminder. Your guide for {house} is filled in and stays in your account: publish it whenever you like.',
    btn: 'Finish my guide', lives: 'Your guide for {house} is live',
    live: 'Your guide for {house} is online:\n{url}\n\nSend this link to your guests before they arrive, or add it to your check-in message. You can change anything in the maker; guests see your changes once you publish them.',
    lbtn: 'Open my guide',
    foot: 'You get this email because you made a guest guide with Guest Guide Maker.', stop: 'No more emails like this', house: 'your house',
  },
  es: {
    r1s: '{house}: {n} pasos para terminar tu guía', r1s0: '{house}: tu guía está lista para publicar',
    r1: 'Tu guía de {house} está guardada en tu cuenta. Faltan {n} pasos para que tus huéspedes puedan usarla: {list}.\n\nCada uno lleva un minuto o dos. Todo lo demás ya está rellenado.',
    r1z: 'Tu guía de {house} está guardada en tu cuenta y todo está rellenado. Solo falta publicarla y compartir el enlace con tus huéspedes.',
    r2s: '{house}: la guía de tus huéspedes te espera', r2: 'Tu guía de {house} sigue en borrador. Siguiente: {first}. Faltan {n} pasos; luego publícala y envía el enlace a tus huéspedes antes de que lleguen.',
    r3s: 'Último aviso: tu guía de {house}', r3: 'Es nuestro último aviso. Tu borrador de {house} se queda en tu cuenta, así que puedes terminarlo cuando quieras. Pasos que faltan: {list}.',
    r2z: 'Tu guía de {house} sigue en borrador y todo está rellenado. Solo falta publicarla y enviar el enlace a tus huéspedes antes de que lleguen.',
    r3z: 'Es nuestro último aviso. Tu guía de {house} está rellenada y se queda en tu cuenta: publícala cuando quieras.',
    btn: 'Terminar mi guía', lives: '¡Tu guía de {house} ya está publicada!',
    live: 'Tu guía de {house} ya está en línea:\n{url}\n\nEnvía este enlace a tus huéspedes antes de que lleguen o añádelo a tu mensaje de llegada. Puedes cambiar lo que quieras en el editor; tus huéspedes verán los cambios cuando los publiques.',
    lbtn: 'Abrir mi guía',
    foot: 'Recibes este correo porque has creado una guía para huéspedes con Guest Guide Maker.', stop: 'No quiero más correos como este', house: 'tu casa',
  },
  ca: {
    r1s: '{house}: {n} passos per acabar la guia', r1s0: '{house}: la guia ja es pot publicar',
    r1: 'La guia de {house} està desada al teu compte. Falten {n} passos perquè els teus hostes la puguin fer servir: {list}.\n\nCadascun porta un minut o dos. Tota la resta ja està emplenada.',
    r1z: 'La guia de {house} està desada al teu compte i tot està emplenat. Només falta publicar-la i compartir l’enllaç amb els teus hostes.',
    r2s: '{house}: la guia dels teus hostes t’espera', r2: 'La guia de {house} encara és un esborrany. Següent: {first}. Falten {n} passos; després publica-la i envia l’enllaç als teus hostes abans que arribin.',
    r3s: 'Últim avís: la guia de {house}', r3: 'És el nostre últim avís. L’esborrany de {house} es queda al teu compte, així que el pots acabar quan vulguis. Passos que falten: {list}.',
    r2z: 'La guia de {house} encara és un esborrany i tot està emplenat. Només falta publicar-la i enviar l’enllaç als teus hostes abans que arribin.',
    r3z: 'És el nostre últim avís. La guia de {house} està emplenada i es queda al teu compte: publica-la quan vulguis.',
    btn: 'Acabar la meva guia', lives: 'La guia de {house} ja està publicada!',
    live: 'La guia de {house} ja és en línia:\n{url}\n\nEnvia aquest enllaç als teus hostes abans que arribin o afegeix-lo al missatge d’arribada. Pots canviar el que vulguis a l’editor; els hostes veuran els canvis quan els publiquis.',
    lbtn: 'Obrir la meva guia',
    foot: 'Reps aquest correu perquè has creat una guia per a hostes amb Guest Guide Maker.', stop: 'No vull més correus com aquest', house: 'casa teva',
  },
  fr: {
    r1s: '{house} : {n} étapes pour finir votre guide', r1s0: '{house} : votre guide est prêt à publier',
    r1: 'Votre guide pour {house} est enregistré dans votre compte. Il reste {n} étapes avant que vos voyageurs puissent l’utiliser : {list}.\n\nChacune prend une minute ou deux. Tout le reste est déjà rempli pour vous.',
    r1z: 'Votre guide pour {house} est enregistré dans votre compte, et tout est rempli. Il ne reste qu’à le publier, puis à partager le lien avec vos voyageurs.',
    r2s: '{house} : le guide de vos voyageurs vous attend', r2: 'Votre guide pour {house} est encore un brouillon. Prochaine étape : {first}. Encore {n} étapes, puis publiez-le et envoyez le lien à vos voyageurs avant leur arrivée.',
    r3s: 'Dernier rappel : votre guide pour {house}', r3: 'C’est notre dernier rappel. Votre brouillon pour {house} reste dans votre compte ; vous pouvez le finir quand vous voulez. Étapes restantes : {list}.',
    r2z: 'Votre guide pour {house} est encore un brouillon, et tout est rempli. Il ne reste qu’à le publier, puis à envoyer le lien à vos voyageurs avant leur arrivée.',
    r3z: 'C’est notre dernier rappel. Votre guide pour {house} est rempli et reste dans votre compte\u00a0: publiez-le quand vous voulez.',
    btn: 'Finir mon guide', lives: 'Votre guide pour {house} est en ligne !',
    live: 'Votre guide pour {house} est en ligne :\n{url}\n\nEnvoyez ce lien à vos voyageurs avant leur arrivée, ou ajoutez-le à votre message d’arrivée. Vous pouvez tout modifier dans l’éditeur ; vos voyageurs voient vos changements dès que vous les publiez.',
    lbtn: 'Ouvrir mon guide',
    foot: 'Vous recevez cet e-mail parce que vous avez créé un guide pour vos voyageurs avec Guest Guide Maker.', stop: 'Ne plus recevoir ces e-mails', house: 'votre logement',
  },
};
let UI = null;
const tr = (s, l) => {
  if (l === 'en') return s;
  if (!UI) { try { UI = JSON.parse(readFileSync(resolve(ROOT, 'onboarding-site/src/i18n/ui.json'), 'utf8')); } catch { UI = {}; } }
  return ((UI[s] || {})[l]) || s;
};
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => k in v ? v[k] : m);
const escH = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const listOf = (xs, l) => { const and = { en: 'and', es: 'y', ca: 'i', fr: 'et' }[l]; return xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + and + ' ' + xs[xs.length - 1]; };

// One email: { subject, text, html }. maker: the maker's address; unsub: this account's unsubscribe link.
export function compose(type, g, { maker, unsub }) {
  const a = g.answers || {}, l = lang(a), w = W[l];
  const left = stepsLeft(a).map(s => tr(s.title, l));
  const v = { house: String(a.guideName || '').trim() || w.house, n: left.length, list: listOf(left, l), first: left[0] || '', url: `${maker}/g/${g.slug}` };
  let subject, body, btn, link;
  if (type === 'live') { subject = w.lives; body = w.live; btn = w.lbtn; link = v.url; }
  else {
    subject = type === 'r1' ? (left.length ? w.r1s : w.r1s0) : w[type + 's'];
    body = left.length ? w[type] : w[type + 'z'];
    btn = w.btn; link = `${maker}/?lang=${l}`;
  }
  subject = fill(subject, v); body = fill(body, v);
  const col = l === 'fr' ? '\u00a0:' : ':';
  const text = `${body}\n\n${btn}${col} ${link}\n\n--\n${w.foot}\n${w.stop}${col} ${unsub}\n`;
  const paras = body.split('\n\n').map(p => `<p style="margin:0 0 16px">${escH(p).replace(/\n/g, '<br>').replace(escH(v.url), `<a href="${escH(v.url)}" style="color:#14233A">${escH(v.url)}</a>`)}</p>`).join('');
  const html = `<!doctype html><html lang="${l}"><body style="margin:0;padding:24px 16px;background:#F6F1E7;font-family:Helvetica,Arial,sans-serif;color:#14233A">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:14px;padding:28px 24px;font-size:16px;line-height:1.5">${paras}
<p style="margin:24px 0 8px"><a href="${escH(link)}" style="display:inline-block;background:#14233A;color:#fff;text-decoration:none;font-weight:600;padding:14px 22px;border-radius:10px">${escH(btn)}</a></p></div>
<p style="max-width:520px;margin:16px auto 0;font-size:13px;line-height:1.5;color:#5b6472">${escH(w.foot)}<br><a href="${escH(unsub)}" style="color:#5b6472">${escH(w.stop)}</a></p>
</body></html>`;
  return { subject, text, html, lang: l };
}

// --- running it ---
async function main() {
  const env = { ...process.env };
  for (const f of [resolve(HERE, '.env.local'), resolve(ROOT, '.env')]) if (existsSync(f))
    for (const l of readFileSync(f, 'utf8').split('\n')) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^['"]|['"]$/g, ''); }
  const known = new Set(['--send', '--preview']), argv = process.argv.slice(2);
  const odd = argv.filter((x, i) => x.startsWith('-') ? !known.has(x) : argv[i - 1] !== '--preview');
  if (odd.length) { console.error(`Unknown option: ${odd.join(' ')}\nnode worker/nudge.mjs [--send] [--preview [lang]]`); process.exit(2); }
  const SEND = argv.includes('--send'), PREVIEW = argv.includes('--preview');
  const LIVE = env.NUDGE_LIVE === '1', maker = (env.MAKER_URL || 'https://porta-guides.netlify.app').replace(/\/$/, '');
  const URL_ = (env.SUPABASE_URL || 'https://dmoxszfwulolqkgxtxcp.supabase.co').replace(/\/$/, ''), KEY = env.SUPABASE_SERVICE_KEY;
  const log = (...a) => console.log(new Date().toLocaleString('sv-SE'), ...a);
  const from = env.NUDGE_FROM || env.REPORT_FROM || 'Guest Guide Maker <onboarding@resend.dev>';
  async function email(to, m, unsub) {
    if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set');
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: m.subject, text: m.text, html: m.html, ...(env.NUDGE_REPLY_TO ? { reply_to: env.NUDGE_REPLY_TO } : {}), headers: { 'List-Unsubscribe': `<${unsub}>` } }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Resend ${r.status} ${String(d.message || d.name || '').slice(0, 200)}`);
  }

  if (PREVIEW) {
    const l = argv[argv.indexOf('--preview') + 1];
    const langs = LANGS.includes(l) ? [l] : ['en'];
    if (!env.REPORT_EMAIL) { console.error('REPORT_EMAIL is not set.'); process.exit(1); }
    const now = Date.now();
    for (const lg of langs) for (const [type, ans] of [['r1', {}], ['r1', { _done: Object.fromEntries(STEPS.map(s => [s[0], true])) }], ['r2', {}], ['r3', {}], ['live', {}]]) {
      const g = { slug: 'casa-sol', status: 'draft', created_at: new Date(now).toISOString(), answers: { guideName: 'Casa Sol', sourceLang: lg, _draftAt: 1, slug: 'casa-sol', _seen: ['guide'], interests: ['x'], favEat: ['x'], _done: { look: true }, ...ans } };
      const m = compose(type, g, { maker, unsub: `${maker}/unsubscribe/?t=preview&lang=${lg}` });
      await email(env.REPORT_EMAIL, { ...m, subject: `[preview ${lg} ${type}] ${m.subject}` }, `${maker}/unsubscribe/?t=preview`);
      log('preview sent:', lg, type, m.subject);
    }
    return;
  }

  if (!KEY) { console.error('Missing SUPABASE_SERVICE_KEY.'); process.exit(1); }
  const H = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };
  const get = async p => { const r = await fetch(URL_ + p, { headers: H }); if (!r.ok) throw new Error(`${p.split('?')[0]} ${r.status}`); return r.json(); };
  const users = [];
  for (let page = 1; ; page++) { const d = await get(`/auth/v1/admin/users?page=${page}&per_page=500`); users.push(...(d.users || []).map(u => ({ id: u.id, email: u.email }))); if ((d.users || []).length < 500) break; }
  const since = new Date(Date.now() - 40 * DAY).toISOString();
  const guides = await get(`/rest/v1/guides?select=id,owner,slug,status,answers,created_at,updated_at,finished_at&created_at=gte.${since}&status=in.(draft,published)`);
  const events = await get(`/rest/v1/events?select=guide_id,user_id,data,created_at&kind=eq.nudge_email&created_at=gte.${since}`);
  const prefs = await get('/rest/v1/email_prefs?select=user_id,token,unsubscribed_at');
  const owners = await get('/rest/v1/owners?select=user_id');
  const stop = new Set([...prefs.filter(p => p.unsubscribed_at).map(p => p.user_id), ...owners.map(o => o.user_id)]);
  const todo = plan({ users, guides, events, stop, now: Date.now(), test: !LIVE });
  log(`${todo.length} email(s) due${LIVE ? '' : ' (test mode: they go to REPORT_EMAIL)'}${SEND ? '' : ' (dry run: nothing sent)'}`);
  let sent = 0, failed = 0;
  for (const { type, user, guide } of todo) {
    let tok = (prefs.find(p => p.user_id === user.id) || {}).token;
    if (!tok && SEND) {
      const r = await fetch(`${URL_}/rest/v1/email_prefs?on_conflict=user_id`, { method: 'POST', headers: { ...H, Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify({ user_id: user.id }) });
      tok = r.ok ? ((await r.json())[0] || {}).token : null;
      if (!tok) { log('no unsubscribe token, skipped:', guide.slug || guide.id); failed++; continue; }
    }
    const m = compose(type, guide, { maker, unsub: `${maker}/unsubscribe/?t=${tok || 'TOKEN'}&lang=${lang(guide.answers || {})}` });
    const to = LIVE ? user.email : env.REPORT_EMAIL;
    log(`${type} ${m.lang} ${guide.slug || guide.id}: "${m.subject}"`);
    if (!SEND) continue;
    if (!to) { log('REPORT_EMAIL is not set: nothing sent'); break; }
    try {
      await email(to, LIVE ? m : { ...m, subject: `[test, for ${user.email}] ${m.subject}` }, m.text.match(/https?:\/\/\S+unsubscribe\S+/)[0]);
      const r = await fetch(`${URL_}/rest/v1/events`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ kind: 'nudge_email', user_id: user.id, guide_id: guide.id, data: { type, lang: m.lang, ...(LIVE ? {} : { test: true }) } }) });
      if (!r.ok) log('sent but NOT recorded:', r.status);
      sent++;
    } catch (e) { log('NOT sent:', e.message); failed++; }
  }
  log(`done: ${sent} sent, ${failed} failed`);
  if (failed) process.exitCode = 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
